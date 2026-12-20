(() => {
  'use strict';

  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
  const quantile = (xs, q) => {
    if (!xs.length) return 0;
    const sorted = [...xs].sort((a, b) => a - b);
    const p = clamp(q) * (sorted.length - 1), lo = Math.floor(p), hi = Math.ceil(p);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (p - lo);
  };
  const ratio = (a, b) => a / Math.max(1e-5, b);
  const round = (v, n = 3) => Number((Number.isFinite(v) ? v : 0).toFixed(n));

  function aggregate(frames, duration, step = 0.5) {
    const count = Math.max(1, Math.ceil(duration / step));
    const bins = Array.from({ length: count }, () => ({ n: 0, rms: 0, low: 0, bassShare: 0, mid: 0, high: 0, flux: 0, centroid: 0 }));
    for (const f of frames || []) {
      const t = Number(f.t);
      if (!Number.isFinite(t) || t < 0 || t >= duration) continue;
      const b = bins[Math.min(count - 1, Math.floor(t / step))];
      const sub = Math.max(0, Number(f.sub) || 0), bass = Math.max(0, Number(f.bass) || 0);
      const lowMid = Math.max(0, Number(f.lowMid) || 0), mid = Math.max(0, Number(f.mid) || 0);
      const highMid = Math.max(0, Number(f.highMid) || 0), air = Math.max(0, Number(f.air) || 0);
      const total = sub * sub + bass * bass + lowMid * lowMid + mid * mid + highMid * highMid + air * air + 1e-8;
      b.n++;
      b.rms += Math.max(0, Number(f.rms) || 0);
      b.low += Math.sqrt(sub * sub + bass * bass);
      b.bassShare += (sub * sub + bass * bass) / total;
      b.mid += mid;
      b.high += Math.sqrt(highMid * highMid + air * air);
      b.flux += Math.max(0, Number(f.flux) || 0);
      b.centroid += Math.max(0, Number(f.centroid) || 0);
    }
    return bins.map((b, i) => ({
      t: i * step, n: b.n || 1,
      rms: b.rms / Math.max(1, b.n), low: b.low / Math.max(1, b.n),
      bassShare: b.bassShare / Math.max(1, b.n), mid: b.mid / Math.max(1, b.n),
      high: b.high / Math.max(1, b.n), flux: b.flux / Math.max(1, b.n),
      centroid: b.centroid / Math.max(1, b.n)
    }));
  }

  function windowMean(bins, start, end, key) {
    return mean(bins.slice(Math.max(0, start), Math.min(bins.length, end)).map(x => x[key]));
  }

  function slope(values) {
    if (values.length < 3) return 0;
    const xMean = (values.length - 1) / 2, yMean = mean(values);
    let numerator = 0, denominator = 0;
    values.forEach((v, i) => { numerator += (i - xMean) * (v - yMean); denominator += (i - xMean) ** 2; });
    return numerator / Math.max(1e-8, denominator);
  }

  function detectDropEntries(bins, step, bpm) {
    if (bins.length < 28) return [];
    const lowGate = quantile(bins.map(x => x.low), 0.55);
    const rmsGate = quantile(bins.map(x => x.rms), 0.55);
    const rampSeconds = clamp(bpm > 0 ? 60 / bpm * 12 : 5, 3.5, 7.5);
    const ramp = Math.max(6, Math.round(rampSeconds / step));
    const pre = Math.max(4, Math.round(3 / step));
    const hold = Math.max(4, Math.round(2.5 / step));
    const candidates = [];

    for (let i = pre; i + ramp + hold < bins.length; i++) {
      const beforeLow = windowMean(bins, i - pre, i, 'low');
      const beforeRms = windowMean(bins, i - pre, i, 'rms');
      const beforeBass = windowMean(bins, i - pre, i, 'bassShare');
      const rampLowValues = bins.slice(i, i + ramp).map(x => x.low);
      const rampRmsValues = bins.slice(i, i + ramp).map(x => x.rms);
      const afterLow = mean(rampLowValues), afterRms = mean(rampRmsValues);
      const afterBass = windowMean(bins, i, i + ramp, 'bassShare');
      const holdLow = windowMean(bins, i + ramp, i + ramp + hold, 'low');
      const holdRms = windowMean(bins, i + ramp, i + ramp + hold, 'rms');
      const lowRise = ratio(afterLow, beforeLow), rmsRise = ratio(afterRms, beforeRms);
      const bassRise = afterBass - beforeBass;
      const lowSlope = slope(rampLowValues);
      const monotonic = rampLowValues.slice(1).filter((v, k) => v >= rampLowValues[k] * 0.94).length / Math.max(1, rampLowValues.length - 1);
      const tailCount = Math.max(2, Math.floor(ramp / 3));
      const tailRise = mean(rampLowValues.slice(-tailCount)) - mean(rampLowValues.slice(0, tailCount));
      const maxStepRise = rampLowValues.slice(1).reduce((m, v, k) => Math.max(m, ratio(v, rampLowValues[k])), 1);
      const sustained = holdLow >= Math.max(lowGate * 0.72, afterLow * 0.62) && holdRms >= afterRms * 0.62;
      const activation = afterLow >= lowGate * 0.72 && afterRms >= rmsGate * 0.72;
      const gradualEvidence = lowSlope > Math.max(1e-5, beforeLow * 0.012) &&
        monotonic >= 0.68 && tailRise > beforeLow * 0.10 && maxStepRise <= 1.4;
      const multiCue = (lowRise >= 1.22 ? 1 : 0) + (rmsRise >= 1.12 ? 1 : 0) + (bassRise >= 0.055 ? 1 : 0);
      if (!sustained || !activation || multiCue < 2 || !gradualEvidence) continue;

      let onset = i;
      const target = beforeLow + (afterLow - beforeLow) * 0.22;
      for (let k = i; k < i + ramp; k++) {
        if (bins[k].low >= target && bins[k].rms >= beforeRms * 1.04) { onset = k; break; }
      }
      const score = clamp(0.38 + Math.min(0.18, (lowRise - 1) * 0.14) +
        Math.min(0.12, (rmsRise - 1) * 0.16) + Math.min(0.12, bassRise * 0.8) +
        Math.min(0.08, monotonic * 0.08), 0.35, 0.82);
      candidates.push({
        time: bins[onset].t, end: bins[Math.min(bins.length - 1, i + ramp)].t,
        type: 'gradual_drop_entry_candidate', label: '渐进式 Drop 进入候选',
        confidence: round(score, 2),
        evidence: ['低频能量在多个连续时间窗内逐步增强', '低频占比与整体能量共同上升', '进入后仍保持低频与能量，不是单个瞬态峰值'],
        features: { lowRise: round(lowRise), rmsRise: round(rmsRise), bassShareRise: round(bassRise),
          monotonicity: round(monotonic), rampSeconds: round(ramp * step, 2) }
      });
    }

    candidates.sort((a, b) => b.confidence - a.confidence);
    const selected = [];
    for (const c of candidates) {
      if (selected.every(x => Math.abs(x.time - c.time) >= Math.max(8, rampSeconds + 1.5))) selected.push(c);
    }
    return selected.sort((a, b) => a.time - b.time);
  }

  function detectAbruptDropEntries(bins, step) {
    if (bins.length < 24) return [];
    const lowGate = quantile(bins.map(x => x.low), 0.65) * 0.72;
    const rmsGate = quantile(bins.map(x => x.rms), 0.58) * 0.70;
    const bassGate = Math.max(0.28, quantile(bins.map(x => x.bassShare), 0.58) * 0.85);
    const active = bins.map(x => x.low >= lowGate && x.rms >= rmsGate && x.bassShare >= bassGate);
    const maxInactiveGap = 3; // 0.75 s at 250 ms resolution: bridge only brief groove omissions
    const pre = Math.max(5, Math.round(3 / step));
    const transition = Math.max(4, Math.round(2 / step));
    const candidates = [];
    let start = -1, lastActive = -1, activeCount = 0;

    const finishRun = () => {
      if (start < 0) return;
      const runLength = (lastActive - start + 1) * step;
      if (runLength >= 5 && activeCount >= 7 && start >= pre) {
        const beforeLow = windowMean(bins, start - pre, start, 'low');
        const beforeRms = windowMean(bins, start - pre, start, 'rms');
        const beforeBass = windowMean(bins, start - pre, start, 'bassShare');
        const earlyEnd = Math.min(lastActive + 1, start + transition);
        const earlyLow = windowMean(bins, start, earlyEnd, 'low');
        const earlyRms = windowMean(bins, start, earlyEnd, 'rms');
        const earlyBass = windowMean(bins, start, earlyEnd, 'bassShare');
        const sustainStart = Math.min(earlyEnd, lastActive);
        const sustainLow = windowMean(bins, sustainStart, lastActive + 1, 'low');
        const sustainRms = windowMean(bins, sustainStart, lastActive + 1, 'rms');
        const lowRise = ratio(earlyLow, beforeLow), rmsRise = ratio(earlyRms, beforeRms);
        const bassRise = earlyBass - beforeBass;
        const persistent = sustainLow >= earlyLow * 0.62 && sustainRms >= earlyRms * 0.62;
        if (persistent && lowRise >= 1.18 && rmsRise >= 1.10 && bassRise >= 0.035) {
          let onset = start;
          for (let k = Math.max(0, start - 2); k < Math.min(start + 3, bins.length); k++) {
            if (bins[k].low >= beforeLow * 1.35 && bins[k].bassShare >= beforeBass + 0.07) { onset = k; break; }
          }
          const confidence = clamp(0.43 + Math.min(0.15, (lowRise - 1) * 0.12) +
            Math.min(0.12, (rmsRise - 1) * 0.15) + Math.min(0.12, bassRise * 0.75) + 0.06, 0.40, 0.82);
          candidates.push({
            time: bins[onset].t, end: bins[lastActive].t,
            type: 'sustained_drop_entry_candidate', label: '持续低频回归 / Drop 进入候选',
            confidence: round(confidence, 2),
            evidence: ['低频与整体能量在短时间内共同回归', 'Bass 占比达到本曲较高区间', '该低频状态持续多个时间窗，不是单次 Kick 瞬态'],
            features: { lowRise: round(lowRise), rmsRise: round(rmsRise), bassShareRise: round(bassRise), sustainedSeconds: round(runLength, 2) }
          });
        }
      }
      start = -1; lastActive = -1; activeCount = 0;
    };

    for (let i = 0; i < bins.length; i++) {
      if (active[i]) {
        if (start < 0) start = i;
        lastActive = i;
        activeCount++;
      } else if (start >= 0 && i - lastActive > maxInactiveGap) {
        finishRun();
      }
    }
    finishRun();
    return candidates;
  }

  function mergeDropEntries(gradual, abrupt) {
    const all = [...gradual, ...abrupt].sort((a, b) => b.confidence - a.confidence);
    const selected = [];
    for (const event of all) {
      const overlap = selected.find(x => Math.abs(x.time - event.time) < 6);
      if (!overlap) selected.push(event);
      else if (event.type === 'gradual_drop_entry_candidate' && overlap.type !== event.type) {
        selected.splice(selected.indexOf(overlap), 1, event);
      }
    }
    return selected.sort((a, b) => a.time - b.time);
  }

  function detectFakeoutChains(bins, entries, step, bpm) {
    if (!entries.length || bins.length < 20) return [];
    const results = [];
    const maxLead = Math.min(24, Math.max(14, bpm > 0 ? 60 / bpm * 64 : 20));
    const preN = Math.max(6, Math.round(4.5 / step));
    const attackN = Math.max(2, Math.round(1 / step));
    const collapseN = Math.max(2, Math.round(1 / step));

    for (const entry of entries) {
      const entryIndex = Math.round(entry.time / step);
      const earliest = Math.max(preN, entryIndex - Math.ceil(maxLead / step));
      const candidates = [];
      for (let i = earliest; i < entryIndex - 2; i++) {
        const beforeRms = windowMean(bins, i - preN, i, 'rms');
        const beforeLow = windowMean(bins, i - preN, i, 'low');
        const beforeFlux = windowMean(bins, i - preN, i, 'flux');
        const attackRms = windowMean(bins, i, i + attackN, 'rms');
        const attackLow = windowMean(bins, i, i + attackN, 'low');
        const attackFlux = windowMean(bins, i, i + attackN, 'flux');
        const activity = b => b.rms + 0.55 * b.low + 0.08 * b.flux;
        const baselineActivity = windowMean(bins, i - preN, i, 'rms') +
          0.55 * windowMean(bins, i - preN, i, 'low') +
          0.08 * windowMean(bins, i - preN, i, 'flux');
        if (activity(bins[i]) <= activity(bins[i - 1]) ||
            activity(bins[i]) < activity(bins[Math.min(bins.length - 1, i + 1)]) ||
            activity(bins[i]) < baselineActivity * 1.15) continue;
        const cues = [ratio(attackRms, beforeRms) >= 1.16, ratio(attackLow, beforeLow) >= 1.18,
          ratio(attackFlux, beforeFlux) >= 1.28].filter(Boolean).length;
        if (cues < 2 || attackRms < quantile(bins.map(x => x.rms), 0.42)) continue;

        let collapse = -1;
        const maxCollapse = Math.min(entryIndex - 2, i + Math.round(4.5 / step));
        for (let j = i + attackN; j <= maxCollapse; j++) {
          const gapRms = windowMean(bins, j, j + collapseN, 'rms');
          const gapLow = windowMean(bins, j, j + collapseN, 'low');
          if (ratio(gapRms, attackRms) <= 0.82 && ratio(gapLow, attackLow) <= 0.78) {
            collapse = j;
            break;
          }
        }
        if (collapse < 0) continue;
        const gapRms = windowMean(bins, collapse, collapse + collapseN, 'rms');
        const gapLow = windowMean(bins, collapse, collapse + collapseN, 'low');
        const rmsRetreat = ratio(gapRms, attackRms), lowRetreat = ratio(gapLow, attackLow);
        const collapseCues = [rmsRetreat <= 0.82, lowRetreat <= 0.78].filter(Boolean).length;
        if (collapseCues < 2) continue;
        const distance = entry.time - bins[collapse].t;
        if (distance < 0.5 || distance > maxLead) continue;
        if (entries.some(other => other.time > bins[collapse].t && other.time < entry.time)) continue;
        const confidence = clamp(0.42 + 0.08 * cues + 0.08 * collapseCues +
          Math.min(0.12, (1 - rmsRetreat) * 0.18 + (1 - lowRetreat) * 0.18), 0.42, 0.78);
        candidates.push({
          type: 'fake_drop_sequence_candidate', label: 'Fake Drop 序列候选', time: bins[i].t,
          teaseStart: bins[i].t, teaseEnd: bins[collapse].t, collapseTime: bins[collapse].t,
          realDropStart: entry.time, gapDuration: round(distance, 2), confidence: round(confidence, 2),
          pattern: 'multi_stage_tease_pullback_then_drop',
          evidence: ['出现独立的短时释放 / Drop-like 攻击', '释放后低频与整体能量均明显撤回', '后续才进入持续的渐进式低频释放'],
          features: { attackRmsRatio: round(ratio(attackRms, beforeRms)), attackLowRatio: round(ratio(attackLow, beforeLow)),
            attackFluxRatio: round(ratio(attackFlux, beforeFlux)), gapRmsRatio: round(rmsRetreat), gapLowRatio: round(lowRetreat),
            leadToDropSeconds: round(entry.time - bins[i].t, 2) }
        });
      }
      candidates.sort((a, b) => b.confidence - a.confidence);
      const chosen = [];
      for (const c of candidates) {
        const overlapsExistingGesture = chosen.some(x =>
          !(c.teaseStart >= x.teaseEnd + 0.5 || x.teaseStart >= c.teaseEnd + 0.5));
        if (!overlapsExistingGesture) chosen.push(c);
      }
      results.push(...chosen);
    }
    results.sort((a, b) => a.teaseStart - b.teaseStart);
    return results.filter((event, index) => index === 0 ||
      event.teaseStart - results[index - 1].teaseStart >= 0.75);
  }

  function refineSegments(segments, evolution, duration) {
    if (!Array.isArray(segments) || !segments.length || !evolution) return segments || [];
    const entries = evolution.entries || [], fakeouts = evolution.fakeouts || [];
    if (!entries.length && !fakeouts.length) return segments;
    const output = [];
    for (const segment of segments) {
      const cuts = [segment.start, segment.end];
      for (const event of fakeouts) for (const t of [event.teaseStart, event.collapseTime, event.realDropStart]) {
        if (t > segment.start + 1e-6 && t < segment.end - 1e-6) cuts.push(t);
      }
      for (const event of entries) if (event.time > segment.start + 1e-6 && event.time < segment.end - 1e-6) cuts.push(event.time);
      cuts.sort((a, b) => a - b);
      const unique = cuts.filter((t, i) => !i || t - cuts[i - 1] > 1e-6);
      for (let i = 0; i < unique.length - 1; i++) {
        const start = unique[i], end = unique[i + 1], mid = (start + end) / 2;
        const tease = fakeouts.find(x => mid >= x.teaseStart && mid < x.collapseTime);
        const gap = fakeouts.find(x => mid >= x.collapseTime && mid < x.realDropStart);
        // Resolve the latest entry that has actually begun at this sub-interval.
        // Choosing the highest-confidence entry once per base segment can silently
        // discard later Drops when the macro segmenter returns one long Main interval.
        const entry = entries.filter(x =>
          x.time >= segment.start - 1e-6 &&
          x.time < segment.end - 1e-6 &&
          x.time <= mid + 1e-6
        ).sort((a, b) => b.time - a.time)[0];
        const part = { ...segment, start, end };
        if (tease) {
          part.type = 'fake_drop'; part.label = 'Fake Drop / drop-tease candidate';
          part.confidence = tease.confidence; part.fakeoutPattern = tease.pattern;
          part.evidence = [...(segment.evidence || []), ...tease.evidence];
        } else if (gap) {
          part.type = 'fakeout_gap'; part.label = 'Fakeout pullback / re-build';
          part.confidence = gap.confidence; part.fakeoutPattern = gap.pattern;
          part.evidence = [...(segment.evidence || []), '假释放后的低频撤回区'];
        } else if (entry && entry.confidence >= 0.58 && mid >= entry.time &&
          (segment.type === 'build' || segment.type === 'main' || segment.type === 'break')) {
          part.type = 'drop'; part.label = entry.type === 'gradual_drop_entry_candidate' ? 'Drop · gradual low-end entry' : 'Drop · sustained low-end re-entry';
          part.confidence = Math.max(Number(segment.confidence) || 0, entry.confidence);
          part.dropEntryTime = entry.time;
          part.dropEntryType = entry.type;
          part.evidence = [...(segment.evidence || []), ...entry.evidence];
        }
        output.push(part);
      }
    }
    let cursor = 0;
    for (let i = 0; i < output.length; i++) {
      output[i].start = cursor;
      output[i].end = i === output.length - 1 ? duration : Math.max(cursor, Math.min(duration, output[i].end));
      cursor = output[i].end;
    }
    if (output.length) output[output.length - 1].end = duration;
    return output;
  }

  function analyze(frames, duration, bpm = 0, options = {}) {
    if (!Array.isArray(frames) || !(duration > 8)) return { entries: [], fakeouts: [], bins: [] };
    const step = 0.25;
    const bins = aggregate(frames, duration, step);
    const gradualEntries = detectDropEntries(bins, step, bpm);
    const abruptEntries = detectAbruptDropEntries(bins, step);
    const entries = mergeDropEntries(gradualEntries, abruptEntries);
    const fakeouts = options.includeFakeouts === false ? [] : detectFakeoutChains(bins, entries, step, bpm);
    return {
      method: 'multi-resolution low-end trajectory + persistence + sequential tease/pullback matching',
      entries, fakeouts, bins,
      diagnostics: { windowSeconds: step, entryCount: entries.length, gradualEntryCount: gradualEntries.length, abruptEntryCount: abruptEntries.length, fakeoutSequenceCount: fakeouts.length,
        note: 'Heuristic candidates; scores are evidence strength, not calibrated probabilities. Confirm by listening.' }
    };
  }

  window.DropEvolution = { analyze, refineSegments };
})();