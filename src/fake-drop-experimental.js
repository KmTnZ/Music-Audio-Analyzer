(() => {
  'use strict';

  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  const quantile = (values, q) => {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const p = clamp(q) * (sorted.length - 1);
    const low = Math.floor(p), high = Math.ceil(p);
    return sorted[low] + (sorted[high] - sorted[low]) * (p - low);
  };
  const ratio = (a, b) => a / Math.max(1e-5, b);
  const round = (value, digits = 3) => Number((Number.isFinite(value) ? value : 0).toFixed(digits));

  const DEFAULT_SETTINGS = Object.freeze({
    confidenceMin: 0.57, attackRmsMin: 1.28, attackFluxMin: 1.45,
    collapseRmsMax: 0.76, collapseLowMax: 0.60, colourShiftMin: 0.16,
    teaseMaxSeconds: 4.0, dedupeDistance: 4.0,
    buildWeight: 0.10, attackWeight: 0.16, collapseWeight: 0.18,
    recoveryWeight: 0.18, partialWeight: 0.10
  });
  function normalizeSettings(input = {}) {
    const ranges = { confidenceMin:[0.35,0.86], attackRmsMin:[1.05,1.8], attackFluxMin:[1.05,2.8], collapseRmsMax:[0.45,0.95], collapseLowMax:[0.3,0.9], colourShiftMin:[0.05,0.4], teaseMaxSeconds:[1.5,6], dedupeDistance:[1,8], buildWeight:[0,0.3], attackWeight:[0,0.3], collapseWeight:[0,0.3], recoveryWeight:[0,0.3], partialWeight:[0,0.3] };
    const result = {};
    for (const [key, fallback] of Object.entries(DEFAULT_SETTINGS)) {
      const value = Number(input[key]);
      const [min, max] = ranges[key];
      result[key] = Number.isFinite(value) ? clamp(value, min, max) : fallback;
    }
    return result;
  }

  // Fine windows preserve the sub-phrase events that 0.8–1.6 s structure bins can blur.
  function makeWindows(frames, duration, step = 0.25) {
    const count = Math.max(1, Math.ceil(duration / step));
    const windows = Array.from({ length: count }, () => ({
      n: 0, rms: 0, low: 0, mid: 0, high: 0, sub: 0, bass: 0,
      lowMid: 0, highMid: 0, air: 0,
      centroid: 0, flatness: 0, rolloff: 0, zcr: 0,
      lowAbs: 0, midAbs: 0, highAbs: 0, bassShare: 0, flux: 0, fluxPeakCount: 0, fluxVariance: 0, chroma: Array(12).fill(0)
    }));

    for (const frame of frames) {
      const time = Number(frame.t);
      if (!Number.isFinite(time) || time < 0 || time >= duration) continue;
      const target = windows[Math.min(count - 1, Math.floor(time / step))];
      const rms = Math.max(0, Number(frame.rms) || 0);
      const low = Math.max(0, Number(frame.low) || 0);
      const mid = Math.max(0, Number(frame.mid) || 0);
      const high = Math.max(0, Number(frame.high) || 0);
      const sub = Math.max(0, Number(frame.sub) || 0);
      const bass = Math.max(0, Number(frame.bass) || 0);
      const lowMid = Math.max(0, Number(frame.lowMid) || 0);
      const highMid = Math.max(0, Number(frame.highMid) || 0);
      const air = Math.max(0, Number(frame.air) || 0);
      const totalPower = sub * sub + bass * bass + lowMid * lowMid +
        (mid * mid) + highMid * highMid + air * air + 1e-8;

      target.n++;
      target.rms += rms;
      target.low += low;
      target.mid += mid;
      target.high += high;
      target.sub += sub;
      target.bass += bass;
      target.lowMid += lowMid;
      target.highMid += highMid;
      target.air += air;
      target.centroid += Math.max(0, Number(frame.centroid) || 0);
      target.flatness += Math.max(0, Number(frame.flatness) || 0);
      target.rolloff += Math.max(0, Number(frame.rolloff) || 0);
      target.zcr += Math.max(0, Number(frame.zcr) || 0);
      target.lowAbs += rms * (low || Math.sqrt(sub * sub + bass * bass));
      target.midAbs += rms * mid;
      target.highAbs += rms * (high || Math.sqrt(highMid * highMid + air * air));
      target.bassShare += (sub * sub + bass * bass) / totalPower;
      target.flux += Math.max(0, Number(frame.flux) || 0);
      if (Array.isArray(frame.chroma) && frame.chroma.length >= 12) {
        for (let c = 0; c < 12; c++) target.chroma[c] += Math.max(0, Number(frame.chroma[c]) || 0);
      }
    }

    // Count local spectral-flux peaks as a lightweight onset-density proxy.
    for (let i = 1; i < frames.length - 1; i++) {
      const frame = frames[i], value = Number(frame.flux) || 0;
      if (value <= 0 || value < (Number(frames[i - 1].flux) || 0) || value <= (Number(frames[i + 1].flux) || 0)) continue;
      const wi = Math.floor(Number(frame.t) / step);
      if (wi >= 0 && wi < windows.length) windows[wi].fluxPeakCount++;
    }

    return windows.map((window, index) => {
      const n = Math.max(1, window.n);
      const result = { t: index * step, n };
      for (const key of ['rms', 'low', 'mid', 'high', 'sub', 'bass', 'lowMid', 'highMid', 'air',
        'centroid', 'flatness', 'rolloff', 'zcr', 'lowAbs', 'midAbs', 'highAbs', 'bassShare', 'flux', 'fluxPeakCount']) {
        result[key] = window[key] / n;
      }
      // A simple composite envelope helps find a brief drop-like gesture without
      // letting raw loudness alone decide whether the gesture is a real Drop.
      result.chroma = window.chroma.map(value => value / n);
      result.teaseActivity = result.rms + 0.28 * result.midAbs +
        0.28 * result.highAbs + 0.05 * result.flux;
      return result;
    });
  }

  function averageWindow(windows, start, end) {
    const selected = windows.slice(Math.max(0, start), Math.min(windows.length, end));
    const keys = ['rms', 'low', 'mid', 'high', 'sub', 'bass', 'lowMid', 'highMid', 'air', 'centroid', 'flatness', 'rolloff', 'zcr', 'lowAbs',
      'midAbs', 'highAbs', 'bassShare', 'flux', 'fluxPeakCount', 'teaseActivity'];
    const result = { count: selected.length };
    for (const key of keys) result[key] = mean(selected.map(item => item[key]));
    result.chroma = Array.from({ length: 12 }, (_, index) => mean(selected.map(item => item.chroma?.[index] || 0)));
    return result;
  }


  // Compare spectral "colour", not just loudness. Normalizing band energy makes
  // a quiet filtered teaser comparable with a louder full Drop.
  function spectralColour(profile) {
    const values = [profile.sub, profile.bass, profile.lowMid, profile.mid, profile.highMid, profile.air]
      .map(value => Math.max(0, Number(value) || 0));
    const total = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0)) || 1;
    return values.map(value => value / total);
  }

  function colourSimilarity(a, b) {
    const x = spectralColour(a), y = spectralColour(b);
    return clamp(x.reduce((sum, value, index) => sum + value * y[index], 0), 0, 1);
  }

  function textureDistance(a, b) {
    const descriptors = [
      ['centroid', 900],
      ['flatness', 0.08],
      ['rolloff', 0.08],
      ['zcr', 0.015]
    ];
    const distances = [];
    for (const [key, floor] of descriptors) {
      const av = Number(a[key]) || 0, bv = Number(b[key]) || 0;
      if (av <= 0 && bv <= 0) continue;
      distances.push(clamp(Math.abs(av - bv) / Math.max(floor, Math.abs(av), Math.abs(bv))));
    }
    return distances.length ? mean(distances) : 0;
  }

  function spectralColourDistance(a, b) {
    const bandDistance = 1 - colourSimilarity(a, b);
    const texture = textureDistance(a, b);
    return texture > 0 ? clamp(0.76 * bandDistance + 0.24 * texture) : bandDistance;
  }

  function chromaDistance(a, b) {
    if (!Array.isArray(a.chroma) || !Array.isArray(b.chroma) ||
        a.chroma.length < 12 || b.chroma.length < 12) return 0;
    const norm = values => {
      const total = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0)) || 1;
      return values.map(value => value / total);
    };
    const x = norm(a.chroma), y = norm(b.chroma);
    return clamp(1 - x.reduce((sum, value, index) => sum + value * y[index], 0));
  }

  function rhythmDistance(a, b) {
    const onsetA = Number(a.fluxPeakCount) || 0;
    const onsetB = Number(b.fluxPeakCount) || 0;
    const onsetContrast = (onsetA || onsetB)
      ? clamp(Math.abs(onsetA - onsetB) / Math.max(1, onsetA, onsetB)) : 0;
    const fluxA = Number(a.flux) || 0, fluxB = Number(b.flux) || 0;
    const fluxContrast = (fluxA || fluxB)
      ? clamp(Math.abs(fluxA - fluxB) / Math.max(1e-4, fluxA, fluxB)) : 0;
    return (onsetContrast * 0.65) + (fluxContrast * 0.35);
  }

  // Combined musical contrast: timbre remains dominant, while harmonic colour
  // and rhythmic activity provide independent supporting dimensions.
  function musicalContrast(a, b) {
    const band = 1 - colourSimilarity(a, b);
    const texture = textureDistance(a, b);
    const harmony = chromaDistance(a, b);
    const rhythm = rhythmDistance(a, b);
    const hasTexture = texture > 0;
    const hasHarmony = harmony > 0;
    const hasRhythm = rhythm > 0;
    let weighted = band * 0.52, weight = 0.52;
    if (hasTexture) { weighted += texture * 0.20; weight += 0.20; }
    if (hasHarmony) { weighted += harmony * 0.13; weight += 0.13; }
    if (hasRhythm) { weighted += rhythm * 0.15; weight += 0.15; }
    return {
      distance: clamp(weighted / weight),
      band, texture, harmony, rhythm
    };
  }

  function laterMotifRecurrence(windows, teaser, fromIndex, step, bpm) {
    const beat = bpm > 0 ? 60 / bpm : 0.4;
    const motifLength = Math.max(4, Math.round(clamp(beat * 4, 1.0, 2.0) / step));
    const hop = Math.max(1, Math.round(beat * 2 / step));
    const end = Math.min(windows.length - motifLength, fromIndex + Math.round(24 / step));
    let maxSimilarity = 0, comparisons = 0, activeVariants = 0, previous = null;
    for (let i = fromIndex; i <= end; i += hop) {
      const sample = averageWindow(windows, i, i + motifLength);
      if (sample.count < motifLength * 0.65) continue;
      // Only compare against later full-band / low-end-active material, not breaks.
      if (sample.lowAbs < teaser.lowAbs * 0.72 || sample.rms < teaser.rms * 0.62) continue;
      const similarity = colourSimilarity(teaser, sample);
      maxSimilarity = Math.max(maxSimilarity, similarity);
      comparisons++;
      if (previous !== null && Math.abs(similarity - previous) > 0.10) activeVariants++;
      previous = similarity;
    }
    return {
      maxSimilarity: round(maxSimilarity, 3),
      comparisons,
      variationChanges: activeVariants,
      recurs: comparisons > 0 && maxSimilarity >= 0.90
    };
  }

  function detect(frames, duration, bpm = 0, rawSettings = {}) {
    const settings = normalizeSettings(rawSettings);
    if (!Array.isArray(frames) || frames.length < 40 || !(duration > 8)) return [];
    const step = 0.25;
    const windows = makeWindows(frames, duration, step);
    if (windows.length < 36) return [];

    const rmsValues = windows.map(item => item.rms);
    const lowValues = windows.map(item => item.lowAbs);
    const fluxValues = windows.map(item => item.flux);
    const bassValues = windows.map(item => item.bassShare);
    const rmsFloor = Math.max(1e-4, quantile(rmsValues, 0.65));
    const lowFloor = Math.max(1e-5, quantile(lowValues, 0.65));
    const fluxFloor = Math.max(1e-5, quantile(fluxValues, 0.65));
    const bassTypical = quantile(bassValues, 0.55);

    // A fakeout is a local pre-drop gesture, not a second full arrangement section.
    // Keep both the teaser and the pullback-to-real-drop interval phrase-bounded.
    const maxTeaseSeconds = Math.min(settings.teaseMaxSeconds, bpm > 0 ? clamp((60 / bpm) * 8, 1.5, settings.teaseMaxSeconds) : 3.5);
    const maxTeaseWindows = Math.round(maxTeaseSeconds / step);
    const maxRealDropDelay = bpm > 0 ? clamp((60 / bpm) * 10, 1.5, 4.5) : 4.0;
    const realSearchWindows = Math.round(maxRealDropDelay / step);
    const candidates = [];

    for (let i = Math.round(5 / step); i < windows.length - Math.round(10 / step); i++) {
      // A buildup is supporting context, not an absolute requirement that would
      // reject a fakeout after a breakdown or a non-linear tension section.
      const earlyBuild = averageWindow(windows, i - Math.round(5 / step), i - Math.round(2.5 / step));
      const lateBuild = averageWindow(windows, i - Math.round(2.5 / step), i - 1);
      const pre = averageWindow(windows, i - Math.round(1.5 / step), i);
      if (!earlyBuild.count || !lateBuild.count || !pre.count) continue;
      const buildRmsRise = ratio(lateBuild.rms, earlyBuild.rms);
      const buildFluxRise = ratio(lateBuild.flux, earlyBuild.flux);
      const buildPresent = buildRmsRise >= 1.055 || buildFluxRise >= 1.16 ||
        (lateBuild.highAbs > earlyBuild.highAbs * 1.12 && lateBuild.flux >= earlyBuild.flux);

      // Measure the first drop-like gesture over a compact attack window.
      const immediatePre = averageWindow(windows, i - 2, i);
      const immediateAttack = averageWindow(windows, i, i + 2);
      const impulseRms = ratio(immediateAttack.rms, immediatePre.rms);
      const impulseHigh = ratio(immediateAttack.highAbs, immediatePre.highAbs);
      const impulseMid = ratio(immediateAttack.midAbs, immediatePre.midAbs);
      const impulseFlux = ratio(immediateAttack.flux, immediatePre.flux);
      const sharpImpulse = impulseRms >= settings.attackRmsMin * 0.95 || impulseFlux >= settings.attackFluxMin * 1.65 ||
        (impulseHigh >= 1.30 && impulseMid >= 1.30);
      if (!sharpImpulse) continue;

      const teaseAttack = averageWindow(windows, i, i + 4);
      if (!teaseAttack.count) continue;
      const attackRms = ratio(teaseAttack.rms, pre.rms);
      const attackHigh = ratio(teaseAttack.highAbs, pre.highAbs);
      const attackMid = ratio(teaseAttack.midAbs, pre.midAbs);
      const attackFlux = ratio(teaseAttack.flux, pre.flux);
      const attackCues = [
        attackRms >= settings.attackRmsMin,
        attackHigh >= 1.25 || attackMid >= 1.30,
        attackFlux >= settings.attackFluxMin
      ].filter(Boolean).length;
      if (attackCues < 2) continue;

      // Find a real pullback after the teaser, not just the ordinary pre-drop break.
      // The teaser itself must first have a measurable attack.
      let collapseIndex = -1, collapseCost = Infinity;
      const collapseFrom = i + 4;
      const collapseTo = Math.min(windows.length - 4, i + maxTeaseWindows);
      for (let j = collapseFrom; j <= collapseTo; j++) {
        const gap = averageWindow(windows, j, j + 3);
        if (gap.count < 2) continue;
        const cost = gap.rms + 0.45 * gap.lowAbs + 0.08 * gap.flux;
        if (cost < collapseCost) {
          collapseCost = cost;
          collapseIndex = j;
        }
      }
      if (collapseIndex < 0) continue;

      const tease = averageWindow(windows, i, collapseIndex);
      const gap = averageWindow(windows, collapseIndex, collapseIndex + 3);
      const teaseDuration = (collapseIndex - i) * step;
      if (!tease.count || !gap.count || teaseDuration < 0.5 || teaseDuration > maxTeaseSeconds) continue;

      const rmsRetreat = ratio(gap.rms, tease.rms);
      const lowRetreat = ratio(gap.lowAbs, tease.lowAbs);
      const fluxRetreat = ratio(gap.flux, tease.flux);
      const collapseCues = [
        rmsRetreat <= settings.collapseRmsMax,
        lowRetreat <= settings.collapseLowMax,
        fluxRetreat <= 0.68
      ].filter(Boolean).length;
      const strongCollapse = rmsRetreat <= Math.min(0.95, settings.collapseRmsMax + 0.08) && lowRetreat <= Math.min(0.9, settings.collapseLowMax + 0.12);
      if (collapseCues < 2 && !strongCollapse) continue;

      // A second, sustained low-end re-entry is required. This is the key safeguard
      // against mistaking a normal pre-drop break or a single real Drop for a fakeout.
      let realDropIndex = -1, realDrop = null, sustained = null;
      for (let j = collapseIndex + 2; j < Math.min(windows.length - 10, collapseIndex + realSearchWindows); j++) {
        const current = averageWindow(windows, j, j + 6);       // 1.5 s
        const follow = averageWindow(windows, j + 6, j + 10);   // next 1.0 s
        if (current.count < 5 || follow.count < 3) continue;
        const lowRecovery = ratio(current.lowAbs, gap.lowAbs);
        const energyRecovery = ratio(current.rms, gap.rms);
        const bassReentry = current.bassShare >= Math.max(0.30, bassTypical * 0.92);
        const fullLowEnd = current.lowAbs >= lowFloor * 0.78 &&
          current.lowAbs >= tease.lowAbs * 0.90;
        const persistent = follow.lowAbs >= current.lowAbs * 0.70 &&
          follow.rms >= current.rms * 0.68;
        if (lowRecovery >= 1.55 && energyRecovery >= 1.32 &&
            bassReentry && fullLowEnd && persistent) {
          // Refine the true-drop boundary to the first fine window where sustained
          // low-end energy actually crosses back in, rather than the start of the
          // wider validation window (which can lead the boundary by ~0.5–1.0 s).
          const onsetThreshold = Math.max(lowFloor * 0.62, gap.lowAbs * 1.8, tease.lowAbs * 0.82);
          let onsetIndex = j;
          for (let k = j; k < Math.min(j + 6, windows.length); k++) {
            if (windows[k].lowAbs >= onsetThreshold &&
                windows[k].bassShare >= Math.max(0.28, bassTypical * 0.82)) {
              onsetIndex = k;
              break;
            }
          }
          const refinedCurrent = averageWindow(windows, onsetIndex, onsetIndex + 6);
          const refinedFollow = averageWindow(windows, onsetIndex + 6, onsetIndex + 10);
          if (refinedCurrent.count >= 5 && refinedFollow.count >= 3 &&
              refinedCurrent.lowAbs >= lowFloor * 0.70 &&
              refinedFollow.lowAbs >= refinedCurrent.lowAbs * 0.70) {
            realDropIndex = onsetIndex;
            realDrop = refinedCurrent;
            sustained = refinedFollow;
            break;
          }
        }
      }
      if (realDropIndex < 0) continue;
      // Never bridge a long breakdown / separate arrangement passage with a fakeout label.
      // If the sustained Drop does not return promptly, this candidate is not a Fake Drop.
      if ((realDropIndex - collapseIndex) * step > maxRealDropDelay + step) continue;

      // Move the tease timestamp to the first abrupt change within the detection
      // window. This avoids placing the fake-drop boundary a few frames before its hit.
      let refinedTeaseIndex = i;
      for (let k = i; k < Math.min(i + 3, collapseIndex); k++) {
        const beforeHit = averageWindow(windows, k - 2, k);
        const hit = windows[k];
        const hitRms = ratio(hit.rms, beforeHit.rms);
        const hitFlux = ratio(hit.flux, beforeHit.flux);
        const hitBands = ratio(hit.highAbs + hit.midAbs, beforeHit.highAbs + beforeHit.midAbs);
        if (hitRms >= 1.20 || hitFlux >= 2.30 || hitBands >= 1.32) {
          refinedTeaseIndex = k;
          break;
        }
      }
      const refinedTease = averageWindow(windows, refinedTeaseIndex, collapseIndex);
      const refinedTeaseDuration = (collapseIndex - refinedTeaseIndex) * step;
      // Compare the teaser with the *front edge* of the real Drop, not its
      // whole-section average: later A/B variations can otherwise dilute the
      // exact contrast that distinguishes a fakeout from the true Drop.
      const realDropFront = averageWindow(
        windows, realDropIndex, Math.min(windows.length, realDropIndex + Math.round(3 / step))
      );
      // Also retain the tail of the immediately preceding breakdown/build-up as
      // local context. This helps locate a genuine change rather than comparing
      // two unrelated sections several bars apart.
      const preDropTail = averageWindow(
        windows, Math.max(0, refinedTeaseIndex - Math.round(3 / step)), refinedTeaseIndex
      );
      const comparisonDrop = realDropFront.count >= 6 ? realDropFront : realDrop;
      const teaseToDropLow = ratio(comparisonDrop.lowAbs, refinedTease.lowAbs);
      const bassDifference = comparisonDrop.bassShare - refinedTease.bassShare;
      const colourSimilarityToReal = colourSimilarity(refinedTease, comparisonDrop);
      const contrast = musicalContrast(refinedTease, comparisonDrop);
      const colourDistance = contrast.distance;
      const preTailContrast = preDropTail.count >= 4
        ? musicalContrast(refinedTease, preDropTail) : { distance: 0 };
      const frontVsTailContrast = preDropTail.count >= 4
        ? musicalContrast(comparisonDrop, preDropTail) : { distance: 0 };
      const preTailColourDistance = preTailContrast.distance;
      const frontVsTailDistance = frontVsTailContrast.distance;
      const teaseIsPartial = teaseToDropLow >= 1.12 || bassDifference >= 0.075;
      // The following Drop-front contrast is the primary cue. A contrast between
      // the pre-drop tail and the Drop front strengthens localization, but is not
      // mandatory because some tracks transition gradually.
      const colourShift = colourDistance >= settings.colourShiftMin ||
        (colourDistance >= settings.colourShiftMin * 0.81 && frontVsTailDistance >= settings.colourShiftMin + 0.02);
      const shortTruncatedHit = refinedTeaseDuration <= 1.75 &&
        collapseCues >= 2 && comparisonDrop.bassShare >= tease.bassShare * 0.96;

      // Track the teaser's spectral identity through later active material. In a
      // multi-variation Drop (A/B/A/B/C...), a teaser motif that returns later is
      // evidence for a genuine Drop variation, not a fakeout. A non-recurring first
      // variation is only a weak supporting cue, never sufficient on its own.
      const recurrence = laterMotifRecurrence(
        windows, refinedTease, realDropIndex + Math.round(2 / step), step, bpm
      );
      const uniqueFirstVariation = recurrence.comparisons >= 3 && !recurrence.recurs;

      // Require a perceptible colour shift OR a clearly truncated short hit.
      // A loudness dip by itself is not enough to split a real Drop into Fake Drop.
      if (!teaseIsPartial && !colourShift && !shortTruncatedHit) continue;
      // Variation recurrence is deliberately not a veto: a Fake Drop can have a
      // similar sound-design motif that returns later. It only adjusts confidence.
      if (!buildPresent && attackCues < 3) continue;

      const buildScore = clamp((Math.max(buildRmsRise - 1, buildFluxRise - 1) - 0.04) / 0.45);
      const attackScore = clamp((attackCues - 1) / 2);
      const collapseScore = clamp((1 - rmsRetreat) * 0.70 + (1 - lowRetreat) * 0.30);
      const recoveryScore = clamp((lowRecoveryRatio(realDrop, gap) - 1.2) / 1.7);
      const partialScore = teaseIsPartial ? 1 : (colourShift ? 0.82 : 0.55);
      const motifScore = uniqueFirstVariation ? 0.035 : 0;
      const variationPenalty = recurrence.recurs ? 0.035 : 0;
      const weightTotal = Math.max(0.01, settings.buildWeight + settings.attackWeight + settings.collapseWeight + settings.recoveryWeight + settings.partialWeight);
      const confidence = clamp(
        0.38 + (settings.buildWeight * buildScore + settings.attackWeight * attackScore +
        settings.collapseWeight * collapseScore + settings.recoveryWeight * recoveryScore +
        settings.partialWeight * partialScore) / weightTotal * 0.48 + motifScore - variationPenalty,
        0.35, 0.86
      );
      if (confidence < settings.confidenceMin) continue;

      const teaseStart = windows[refinedTeaseIndex].t;
      const collapseTime = windows[collapseIndex].t;
      const realDropStart = windows[realDropIndex].t;
      const pattern = teaseIsPartial ? 'filtered_or_partial_tease_then_gap' : 'short_mini_drop_then_gap';
      candidates.push({
        type: 'fake_drop_candidate',
        label: 'Fake Drop → pullback → real Drop',
        time: teaseStart,
        teaseStart,
        teaseEnd: collapseTime,
        collapseTime,
        realDropStart,
        gapDuration: Math.max(0, realDropStart - collapseTime),
        pattern,
        confidence: round(confidence, 2),
        evidence: [
          buildPresent ? '前段存在铺垫 / 张力上升' : '假释放前存在明显的短时攻击',
          '出现短暂的 Drop-like 能量 / 频谱 / 起音变化',
          '假释放后低频与整体能量明显撤回',
          colourShift ? '假释放与真正 Drop 前端的音色 / 频谱存在明显差异' : '短暂释放被快速截断，后续出现更持续的 Drop',
          preDropTail.count >= 4 ? '同时参考了紧邻的 Breakdown / Build-up 后半段，避免脱离局部上下文比较' : '前置上下文不足，主要依据真正 Drop 前端进行比较',
          uniqueFirstVariation ? '前段首个变奏未在后续活跃段落中重复（弱支持证据）' : (recurrence.recurs ? '前段音色特征在后续变奏中再次出现（仅作弱反证，不否定 Fake Drop）' : '后续变奏重复性证据不足，不影响主要音色判断'),
          '随后出现持续的低频与能量重新进入'
        ],
        features: {
          buildRmsRise: round(buildRmsRise, 3),
          buildFluxRise: round(buildFluxRise, 3),
          impulseRmsRatio: round(impulseRms, 3),
          impulseHighRatio: round(impulseHigh, 3),
          impulseMidRatio: round(impulseMid, 3),
          impulseFluxRatio: round(impulseFlux, 3),
          attackRmsRatio: round(attackRms, 3),
          attackHighRatio: round(attackHigh, 3),
          attackMidRatio: round(attackMid, 3),
          attackFluxRatio: round(attackFlux, 3),
          teaseDuration: round(refinedTeaseDuration, 2),
          gapRmsRatio: round(rmsRetreat, 3),
          gapLowEndRatio: round(lowRetreat, 3),
          gapFluxRatio: round(fluxRetreat, 3),
          realDropLowRecovery: round(ratio(realDrop.lowAbs, gap.lowAbs), 3),
          realDropVsTeaseLow: round(teaseToDropLow, 3),
          spectralColourSimilarity: round(colourSimilarityToReal, 3),
          spectralColourDistance: round(colourDistance, 3),
          spectralBandDistance: round(1 - colourSimilarityToReal, 3),
          spectralTextureDistance: round(contrast.texture, 3),
          harmonicChromaDistance: round(contrast.harmony, 3),
          rhythmicActivityDistance: round(contrast.rhythm, 3),
          onsetPeakCountTease: round(refinedTease.fluxPeakCount, 2),
          onsetPeakCountDropFront: round(comparisonDrop.fluxPeakCount, 2),
          dropFrontColourDistance: round(colourDistance, 3),
          preDropTailColourDistance: round(preTailColourDistance, 3),
          dropFrontVsPreTailDistance: round(frontVsTailDistance, 3),
          comparedDropFrontSeconds: round(comparisonDrop.count * step, 2),
          laterMotifSimilarity: recurrence.maxSimilarity,
          laterMotifComparisons: recurrence.comparisons,
          laterVariationChanges: recurrence.variationChanges,
          firstVariationNotRepeated: uniqueFirstVariation,
          realDropBassShare: round(realDrop.bassShare, 3),
          teaseBassShare: round(tease.bassShare, 3),
          realDropSustainRatio: round(ratio(sustained.lowAbs, realDrop.lowAbs), 3)
        }
      });
    }

    // Keep the strongest explanation for an overlapping fakeout sequence.
    candidates.sort((a, b) => b.confidence - a.confidence);
    const chosen = [];
    for (const candidate of candidates) {
      if (chosen.every(existing =>
        Math.abs(existing.teaseStart - candidate.teaseStart) >= settings.dedupeDistance &&
        candidate.teaseStart >= existing.realDropStart - 1.0
      )) chosen.push(candidate);
    }
    return chosen.sort((a, b) => a.teaseStart - b.teaseStart);
  }

  function lowRecoveryRatio(realDrop, gap) {
    return realDrop.lowAbs / Math.max(1e-5, gap.lowAbs);
  }

  function splitSegments(segments, events, duration) {
    if (!Array.isArray(segments) || !segments.length || !events?.length) return segments || [];
    const result = [];

    for (const segment of segments) {
      const cuts = [segment.start, segment.end];
      for (const event of events) {
        for (const time of [event.teaseStart, event.collapseTime, event.realDropStart]) {
          if (time > segment.start + 1e-6 && time < segment.end - 1e-6) cuts.push(time);
        }
      }
      cuts.sort((a, b) => a - b);
      const uniqueCuts = cuts.filter((time, index) => index === 0 || time - cuts[index - 1] > 1e-6);

      for (let i = 0; i < uniqueCuts.length - 1; i++) {
        const start = uniqueCuts[i], end = uniqueCuts[i + 1];
        if (end - start <= 1e-5) continue;
        const middle = (start + end) / 2;
        // Resolve a teaser before considering any overlapping pullback interval.
        // Several fakeouts may converge on one real Drop, so an earlier event's
        // long lead-in must not hide a later teaser.
        const teaser = events.find(event => middle >= event.teaseStart && middle < event.collapseTime);
        const pullback = events.find(event => middle >= event.collapseTime && middle < event.realDropStart);
        let part = { ...segment, start, end };

        if (teaser) {
          part.type = 'fake_drop';
          part.label = 'Fake Drop / drop-tease candidate';
          part.confidence = teaser.confidence;
          part.evidence = [...(segment.evidence || []), '短暂的 Drop-like 假释放，随后发生明显撤回'];
          part.fakeoutPattern = teaser.pattern;
        } else if (pullback) {
          part.type = 'fakeout_gap';
          part.label = 'Fakeout gap / pre-drop break';
          part.confidence = pullback.confidence;
          part.evidence = [...(segment.evidence || []), '假释放后的低频撤回 / 二次蓄力区'];
          part.fakeoutPattern = pullback.pattern;
        } else {
          const followsFakeout = events.find(event => Math.abs(start - event.realDropStart) < 1e-5);
          if (followsFakeout) {
            part.type = 'drop';
            part.label = 'True Drop after fakeout';
            part.confidence = Math.max(Number(segment.confidence) || 0, followsFakeout.confidence);
            part.evidence = [...(segment.evidence || []), '假释放之后出现持续的真实低频回归'];
            part.fakeoutPattern = followsFakeout.pattern;
          }
        }
        result.push(part);
      }
    }

    let cursor = 0;
    for (let i = 0; i < result.length; i++) {
      result[i].start = cursor;
      result[i].end = i === result.length - 1 ? duration : clamp(result[i].end, cursor, duration);
      cursor = result[i].end;
    }
    if (result.length) result[result.length - 1].end = duration;
    return result;
  }

  window.FakeDropExperimental = { detect, splitSegments, DEFAULT_SETTINGS, normalizeSettings };
})();
