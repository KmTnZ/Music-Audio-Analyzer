(() => {
  'use strict';

  const STEP = 0.25;
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  const ratio = (a, b) => a / Math.max(1e-5, b);
  const round = (value, digits = 3) => Number((Number.isFinite(value) ? value : 0).toFixed(digits));

  function makeWindows(frames, duration) {
    const count = Math.max(1, Math.ceil(duration / STEP));
    const bins = Array.from({ length: count }, () => ({
      n: 0, rms: 0, lowBody: 0, subBass: 0, bassShare: 0,
      mid: 0, high: 0, flux: 0, centroid: 0, fluxPeaks: 0
    }));

    for (const frame of frames || []) {
      const time = Number(frame.t);
      if (!Number.isFinite(time) || time < 0 || time >= duration) continue;
      const bin = bins[Math.min(count - 1, Math.floor(time / STEP))];
      const rms = Math.max(0, Number(frame.rms) || 0);
      const sub = Math.max(0, Number(frame.sub) || 0);
      const bass = Math.max(0, Number(frame.bass) || 0);
      const lowMid = Math.max(0, Number(frame.lowMid) || 0);
      const mid = Math.max(0, Number(frame.mid) || 0);
      const highMid = Math.max(0, Number(frame.highMid) || 0);
      const air = Math.max(0, Number(frame.air) || 0);
      const hasFineBands = Number.isFinite(frame.sub) || Number.isFinite(frame.bass) ||
        Number.isFinite(frame.lowMid) || Number.isFinite(frame.highMid) || Number.isFinite(frame.air);
      const lowPower = hasFineBands
        ? sub * sub + bass * bass + 0.55 * lowMid * lowMid
        : Math.max(0, Number(frame.low) || 0) ** 2;
      const totalPower = hasFineBands
        ? sub * sub + bass * bass + lowMid * lowMid + mid * mid + highMid * highMid + air * air
        : Math.max(1e-8, (Number(frame.low) || 0) ** 2 + (Number(frame.mid) || 0) ** 2 + (Number(frame.high) || 0) ** 2);

      bin.n++;
      bin.rms += rms;
      bin.lowBody += rms * Math.sqrt(lowPower);
      bin.subBass += rms * Math.sqrt(sub * sub + bass * bass);
      bin.bassShare += lowPower / Math.max(1e-8, totalPower);
      bin.mid += rms * mid;
      bin.high += rms * Math.sqrt(highMid * highMid + air * air);
      bin.flux += Math.max(0, Number(frame.flux) || 0);
      bin.centroid += Math.max(0, Number(frame.centroid) || 0);
    }

    // A local flux-peak count acts as a pulse-density proxy, in addition to
    // average spectral flux. Neither is treated as a mandatory drop "impact".
    const orderedFrames = (frames || []).filter(frame => Number.isFinite(Number(frame.t))).slice().sort((a, b) => a.t - b.t);
    for (let i = 1; i < orderedFrames.length - 1; i++) {
      const current = Number(orderedFrames[i].flux) || 0;
      const before = Number(orderedFrames[i - 1].flux) || 0;
      const after = Number(orderedFrames[i + 1].flux) || 0;
      if (current > 0 && current >= before && current > after) {
        const index = Math.floor(Number(orderedFrames[i].t) / STEP);
        if (index >= 0 && index < bins.length) bins[index].fluxPeaks++;
      }
    }

    return bins.map((bin, index) => {
      const n = Math.max(1, bin.n);
      return {
        t: index * STEP,
        rms: bin.rms / n,
        lowBody: bin.lowBody / n,
        subBass: bin.subBass / n,
        bassShare: bin.bassShare / n,
        mid: bin.mid / n,
        high: bin.high / n,
        flux: bin.flux / n,
        centroid: bin.centroid / n,
        pulseActivity: bin.flux / n + (bin.fluxPeaks / n) * 0.015
      };
    });
  }

  function average(bins, start, end) {
    const rows = bins.slice(Math.max(0, start), Math.min(bins.length, end));
    const keys = ['rms', 'lowBody', 'subBass', 'bassShare', 'mid', 'high', 'flux', 'centroid', 'pulseActivity'];
    const result = { count: rows.length };
    for (const key of keys) result[key] = mean(rows.map(row => row[key]));
    return result;
  }

  function directionalConsistency(values, direction) {
    if (values.length < 3) return 0;
    let consistent = 0;
    for (let i = 1; i < values.length; i++) {
      const previous = values[i - 1], current = values[i];
      const moved = direction > 0 ? current >= previous * 0.985 : current <= previous * 1.015;
      if (moved) consistent++;
    }
    return consistent / (values.length - 1);
  }

  // Distinguish a gradual Build-up from a single abrupt spectral jump at the
  // release. Stable bins are tolerated, but isolated changes do not count as
  // progressive motion.
  function progressionDensity(values, direction, threshold = 0.004) {
    if (values.length < 3) return 0;
    let progressing = 0;
    for (let i = 1; i < values.length; i++) {
      const previous = Math.max(1e-5, values[i - 1]), current = values[i];
      const moved = direction > 0
        ? current >= previous * (1 + threshold)
        : current <= previous * (1 - threshold);
      if (moved) progressing++;
    }
    return progressing / (values.length - 1);
  }

  function buildEvidence(bins, startIndex) {
    const early = average(bins, startIndex - 24, startIndex - 14);
    const late = average(bins, startIndex - 10, startIndex - 1);
    if (early.count < 8 || late.count < 7) return null;

    const energyRise = ratio(late.rms, early.rms);
    const pulseRise = ratio(late.pulseActivity, early.pulseActivity);
    const centroidOctaves = early.centroid > 0 && late.centroid > 0
      ? Math.abs(Math.log2(ratio(late.centroid, early.centroid))) : 0;

    const energyValues = bins.slice(startIndex - 24, startIndex - 1).map(row => row.rms);
    const pulseValues = bins.slice(startIndex - 24, startIndex - 1).map(row => row.pulseActivity);
    const centroidValues = bins.slice(startIndex - 24, startIndex - 1).map(row => row.centroid);
    const energyDirection = late.rms >= early.rms ? 1 : -1;
    const pulseDirection = late.pulseActivity >= early.pulseActivity ? 1 : -1;
    const centroidDirection = late.centroid >= early.centroid ? 1 : -1;

    const energyConsistency = directionalConsistency(energyValues, energyDirection);
    const pulseConsistency = directionalConsistency(pulseValues, pulseDirection);
    const centroidConsistency = directionalConsistency(centroidValues, centroidDirection);
    const energyProgression = progressionDensity(energyValues, energyDirection, 0.004);
    const pulseProgression = progressionDensity(pulseValues, pulseDirection, 0.004);
    const centroidProgression = progressionDensity(centroidValues, centroidDirection, 0.004);

    const energyScore = clamp((energyRise - 1.04) / 0.42) *
      (0.70 + 0.30 * energyConsistency) * clamp((energyProgression - 0.06) / 0.24);
    const pulseScore = clamp((pulseRise - 1.08) / 0.80) *
      (0.70 + 0.30 * pulseConsistency) * clamp((pulseProgression - 0.06) / 0.24);
    const centroidScore = clamp((centroidOctaves - 0.055) / 0.30) *
      (0.65 + 0.35 * centroidConsistency) * clamp((centroidProgression - 0.06) / 0.24);
    const score = Math.max(energyScore, pulseScore, centroidScore);

    return {
      score, energyRise, pulseRise, centroidOctaves,
      energyScore, pulseScore, centroidScore,
      earlyRms: early.rms, lateRms: late.rms,
      earlyPulse: early.pulseActivity, latePulse: late.pulseActivity,
      earlyCentroid: early.centroid, lateCentroid: late.centroid,
      late
    };
  }

  function findSustainedReturn(bins, start, maxStart, tease, globalMedianRms) {
    const durationBins = Math.round(2.0 / STEP);
    for (let index = start; index <= maxStart; index += 2) {
      const real = average(bins, index, index + durationBins);
      const follow = average(bins, index + durationBins, index + durationBins + Math.round(1.5 / STEP));
      if (real.count < durationBins * 0.75 || follow.count < 4) continue;
      if (real.rms < globalMedianRms * 1.08) continue;
      if (follow.rms < real.rms * 0.58 || follow.lowBody < real.lowBody * 0.52) continue;

      const rmsRise = ratio(real.rms, tease.rms);
      const lowRise = ratio(real.lowBody, tease.lowBody);
      const bassShareRise = real.bassShare - tease.bassShare;
      if (rmsRise < 1.10 && lowRise < 1.16 && bassShareRise < 0.045) continue;

      return { index, real, follow, rmsRise, lowRise, bassShareRise };
    }
    return null;
  }

  function detect(frames, duration, bpm = 0) {
    if (!Array.isArray(frames) || !(duration > 12)) return [];
    const bins = makeWindows(frames, duration);
    if (bins.length < 48) return [];

    // Use a lower-quartile reference instead of the median: in many EDM tracks
    // the true Drop occupies more than half the runtime, so the median may itself
    // be Drop-level loudness and incorrectly reject the later sustained return.
    const globalMedianRms = (() => {
      const values = bins.map(row => row.rms).filter(value => value > 0).sort((a, b) => a - b);
      return values.length ? values[Math.floor(values.length * 0.28)] : 0;
    })();
    const maxLeadSeconds = clamp(bpm > 0 ? (60 / bpm) * 28 : 12, 7, 13);
    const maxLead = Math.round(maxLeadSeconds / STEP);
    const durationOptions = [4, 6, 8, 10, 12, 16, 20].map(value => value * 2);
    const candidates = [];

    for (let startIndex = 24; startIndex < bins.length - 28; startIndex += 2) {
      const build = buildEvidence(bins, startIndex);
      // A single strong build-up cue is sufficient: energy, pulse density, or
      // spectral-centre movement (up OR down). High-mid impact is not required.
      if (!build || build.score < 0.38) continue;

      for (const requestedLength of durationOptions) {
        const endIndex = startIndex + requestedLength;
        if (endIndex + 8 >= bins.length) continue;
        const rawTease = average(bins, startIndex, endIndex);
        if (rawTease.count < requestedLength * 0.75) continue;

        // Refine the beginning to the first real release after the Build-up.
        // This prevents the last rising bars of the build from being swallowed
        // into the Fake Drop interval. A level fall OR a low-end balance fall
        // can establish the transition; high-mid impact is never required.
        let refinedStartIndex = -1;
        for (let probe = startIndex; probe < endIndex - 1; probe += 2) {
          const transition = average(bins, probe, probe + 2);
          const levelRelease = transition.rms <= build.lateRms * 0.92;
          const lowShareRelease = transition.bassShare <= build.late.bassShare - 0.055;
          const lowBodyRelease = transition.lowBody <= build.late.lowBody * 0.88;
          if (levelRelease || lowShareRelease || lowBodyRelease) {
            refinedStartIndex = probe;
            break;
          }
        }
        if (refinedStartIndex < 0) continue;

        const tease = average(bins, refinedStartIndex, endIndex);
        if (tease.count < 4 || tease.rms < globalMedianRms * 0.34) continue;

        const returnEvent = findSustainedReturn(
          bins, endIndex + 2, Math.min(bins.length - 16, endIndex + maxLead),
          tease, globalMedianRms
        );
        if (!returnEvent) continue;

        const real = returnEvent.real;
        const levelRatio = ratio(tease.rms, real.rms);
        const lowRatio = ratio(tease.lowBody, real.lowBody);
        const bassShareGap = real.bassShare - tease.bassShare;
        const relativeToBuild = ratio(tease.rms, build.lateRms);

        // A section that is still rising in level is normally the tail of the Build-up,
        // not the Fake Drop. A quieter release should fall below the recent build peak;
        // a similarly loud release can still qualify through a clear low-end deficit.
        const overallWeaker = relativeToBuild <= 0.96 || (levelRatio <= 0.91 && relativeToBuild <= 1.02);
        const lowEndThinner = lowRatio <= 0.84 || bassShareGap >= 0.055;
        if (!overallWeaker && !lowEndThinner) continue;

        const levelContrast = Math.max(
          clamp((0.99 - levelRatio) / 0.43),
          clamp((0.99 - relativeToBuild) / 0.38)
        );
        const bassContrast = Math.max(
          clamp((0.98 - lowRatio) / 0.48),
          clamp(bassShareGap / 0.20)
        );
        const returnStrength = clamp((returnEvent.rmsRise - 1.04) / 0.75) * 0.55 +
          clamp((returnEvent.lowRise - 1.04) / 1.10) * 0.45;
        const confidence = clamp(
          0.34 + build.score * 0.27 +
          Math.max(levelContrast, bassContrast) * 0.24 +
          returnStrength * 0.15,
          0.35, 0.96
        );
        if (confidence < 0.52) continue;

        const teaseStart = bins[refinedStartIndex].t;
        const collapseTime = bins[endIndex].t;
        const realDropStart = bins[returnEvent.index].t;
        const evidence = [
          'Build-up 递进证据：能量、脉冲密度或频谱重心至少一项持续变化',
          overallWeaker ? '释放段整体能量低于后续持续 Drop，或明显低于 Build-up 尾部' : '释放段整体能量接近后续 Drop，但低频厚度明显不足',
          lowEndThinner ? '释放段低频绝对能量或低频占比弱于后续持续 Drop' : '低频差异较小，主要由整体能量落差支持',
          '后续出现持续的整体能量与低频回归；未要求 Fake Drop 必须先出现中高频冲击'
        ];
        candidates.push({
          type: 'fake_drop_candidate',
          label: 'Fake Drop · Low-End Contrast',
          time: teaseStart,
          teaseStart,
          teaseEnd: collapseTime,
          collapseTime,
          realDropStart,
          gapDuration: Math.max(0, realDropStart - collapseTime),
          pattern: 'build_up_then_weaker_release',
          strategy: 'low-end-contrast',
          confidence: round(confidence, 2),
          evidence,
          features: {
            buildEnergyRise: round(build.energyRise, 3),
            buildPulseRise: round(build.pulseRise, 3),
            buildSpectralCentreShiftOctaves: round(build.centroidOctaves, 3),
            buildEnergyScore: round(build.energyScore, 3),
            buildPulseScore: round(build.pulseScore, 3),
            buildSpectralCentreScore: round(build.centroidScore, 3),
            teaseVsDropRms: round(levelRatio, 3),
            teaseVsBuildRms: round(relativeToBuild, 3),
            teaseVsDropLowBody: round(lowRatio, 3),
            dropVsTeaseLowShare: round(bassShareGap, 3),
            realDropRmsRise: round(returnEvent.rmsRise, 3),
            realDropLowRise: round(returnEvent.lowRise, 3),
            teaseDurationSeconds: round(collapseTime - teaseStart, 2),
            spectralCentreDirection: build.lateCentroid >= build.earlyCentroid ? 'up' : 'down'
          }
        });
      }
    }

    // Keep one strongest explanation for each local gesture; repeated later
    // drops remain independent events.
    candidates.sort((a, b) => b.confidence - a.confidence);
    const selected = [];
    for (const candidate of candidates) {
      const overlaps = selected.some(existing =>
        Math.abs(existing.teaseStart - candidate.teaseStart) < 4.0 ||
        candidate.teaseStart < existing.realDropStart - 0.5
      );
      if (!overlaps) selected.push(candidate);
    }
    return selected.sort((a, b) => a.teaseStart - b.teaseStart);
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
      const unique = cuts.filter((time, index) => !index || time - cuts[index - 1] > 1e-6);
      for (let i = 0; i < unique.length - 1; i++) {
        const start = unique[i], end = unique[i + 1], middle = (start + end) / 2;
        const tease = events.find(event => middle >= event.teaseStart && middle < event.collapseTime);
        const pullback = events.find(event => middle >= event.collapseTime && middle < event.realDropStart);
        const part = { ...segment, start, end };
        if (tease) {
          part.type = 'fake_drop';
          part.label = 'Fake Drop · Low-End Contrast';
          part.confidence = tease.confidence;
          part.evidence = [...(segment.evidence || []), ...tease.evidence];
          part.fakeoutPattern = tease.pattern;
        } else if (pullback) {
          part.type = 'fakeout_gap';
          part.label = 'Fakeout pullback / pre-drop transition';
          part.confidence = pullback.confidence;
          part.evidence = [...(segment.evidence || []), 'Fake Drop 释放后、真实 Drop 进入前的过渡区'];
          part.fakeoutPattern = pullback.pattern;
        } else {
          const follows = events.find(event => Math.abs(start - event.realDropStart) < 1e-5);
          if (follows) {
            part.type = 'drop';
            part.label = 'True Drop after Fake Drop';
            part.confidence = Math.max(Number(segment.confidence) || 0, follows.confidence);
            part.evidence = [...(segment.evidence || []), '后续持续的整体能量与低频回归'];
            part.fakeoutPattern = follows.pattern;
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

  window.FakeDropLowEnd = { detect, splitSegments, makeWindows };
})();