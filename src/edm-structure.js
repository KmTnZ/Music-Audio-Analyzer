(() => {
  'use strict';
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const median = values => {
    if (!values.length) return 0;
    const a = [...values].sort((x, y) => x - y);
    const m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };
  const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
  const std = values => {
    const m = mean(values);
    return Math.sqrt(mean(values.map(v => (v - m) ** 2)));
  };
  const quantile = (values, q) => {
    if (!values.length) return 0;
    const a = [...values].sort((x, y) => x - y);
    return a[Math.min(a.length - 1, Math.floor((a.length - 1) * q))];
  };

  function aggregate(frames, duration) {
    const binSeconds = clamp(duration / 360, 0.75, 2.0);
    const count = Math.max(1, Math.ceil(duration / binSeconds));
    const bins = Array.from({ length: count }, () => ({
      n: 0, rms: 0, low: 0, mid: 0, high: 0, centroid: 0, flux: 0
    }));
    for (const f of frames) {
      const b = bins[Math.min(count - 1, Math.floor(f.t / binSeconds))];
      b.n++;
      b.rms += f.rms || 0;
      b.low += f.low || 0;
      b.mid += f.mid || 0;
      b.high += f.high || 0;
      b.centroid += f.centroid || 0;
      b.flux += f.flux || 0;
    }
    return bins.map((b, i) => ({
      t: i * binSeconds,
      end: Math.min(duration, (i + 1) * binSeconds),
      rms: b.rms / Math.max(1, b.n),
      low: b.low / Math.max(1, b.n),
      mid: b.mid / Math.max(1, b.n),
      high: b.high / Math.max(1, b.n),
      centroid: b.centroid / Math.max(1, b.n),
      flux: b.flux / Math.max(1, b.n)
    }));
  }

  function smooth(values, radius = 2) {
    return values.map((_, i) => {
      const slice = values.slice(Math.max(0, i - radius), Math.min(values.length, i + radius + 1));
      return mean(slice);
    });
  }

  function detectBoundaries(bins, duration, bpm) {
    if (bins.length < 8) return [];
    const keys = ['rms', 'low', 'mid', 'high', 'centroid', 'flux'];
    const scales = {};
    for (const key of keys) {
      const values = bins.map(b => b[key]);
      scales[key] = Math.max(1e-8, std(values));
    }
    const novelty = bins.map((b, i) => {
      if (i < 3 || i >= bins.length - 3) return 0;
      let score = 0;
      for (const key of keys) {
        const before = mean(bins.slice(i - 3, i).map(x => x[key]));
        const after = mean(bins.slice(i, i + 3).map(x => x[key]));
        score += Math.abs(after - before) / scales[key];
      }
      return score / keys.length;
    });
    const smoothNovelty = smooth(novelty, 1);
    const center = median(smoothNovelty);
    const deviations = smoothNovelty.map(v => Math.abs(v - center));
    const threshold = center + Math.max(0.55, 2.1 * median(deviations));
    const minGap = clamp(bpm > 0 ? 60 / bpm * 8 : 5, 4, 12);
    const candidates = [];
    for (let i = 4; i < bins.length - 4; i++) {
      const v = smoothNovelty[i];
      if (v < threshold || v < smoothNovelty[i - 1] || v < smoothNovelty[i + 1]) continue;
      const time = bins[i].t;
      if (candidates.length && time - candidates[candidates.length - 1].time < minGap) {
        if (v > candidates[candidates.length - 1].score) candidates[candidates.length - 1] = { time, score: v };
      } else {
        candidates.push({ time, score: v });
      }
    }
    // EDM arrangements often repeat in 4/8/16-bar phrases. Beat-grid proximity is
    // used only as a weak tie-breaker, never as a hard boundary requirement.
    if (bpm > 0) {
      const beat = 60 / bpm;
      for (const c of candidates) {
        const nearest = Math.round(c.time / beat) * beat;
        if (Math.abs(nearest - c.time) < 0.18) c.gridAligned = true;
      }
    }
    // Detect the beginning of a sustained energy ramp separately from its peak.
    const energyValues = bins.map(b => b.rms);
    const energyScale = Math.max(1e-7, std(energyValues));
    const rampWindow = 5;
    for (let i = rampWindow; i < bins.length - rampWindow * 2; i++) {
      const before = mean(energyValues.slice(i - rampWindow, i));
      const after = mean(energyValues.slice(i, i + rampWindow));
      const later = mean(energyValues.slice(i + rampWindow, i + rampWindow * 2));
      const rise = (after - before) / energyScale;
      const sustained = (later - before) / energyScale;
      if (rise > 0.2 && sustained > 0.34 && later >= after * 0.92) {
        const time = bins[i].t;
        if (!candidates.some(c => Math.abs(c.time - time) < 12)) {
          candidates.push({ time, score: threshold + rise * 0.25, gridAligned: false, rampStart: true });
        }
      }
    }
    candidates.sort((a, b) => a.time - b.time);
    if (candidates.length < 2 && bpm > 0) {
      const phraseSeconds = (60 / bpm) * 32; // provisional 8-bar phrase grid; not a detected downbeat
      for (let t = phraseSeconds; t < duration - 3; t += phraseSeconds) {
        if (!candidates.some(c => Math.abs(c.time - t) < 3)) {
          candidates.push({ time: t, score: threshold, gridAligned: true, gridFallback: true });
        }
      }
    }
    return candidates.map(c => ({
      time: c.time,
      strength: c.gridFallback ? 0.08 : clamp((c.score - threshold) / Math.max(0.1, threshold), 0, 1),
      gridAligned: !!c.gridAligned,
      gridFallback: !!c.gridFallback
    }));
  }

  function classifyIntervals(bins, boundaries, duration, bpm) {
    const cuts = [0, ...boundaries.map(b => b.time), duration]
      .sort((a, b) => a - b)
      .filter((v, i, a) => i === 0 || v - a[i - 1] >= 3.5);
    if (cuts[cuts.length - 1] !== duration) cuts.push(duration);
    const allEnergy = bins.map(b => b.rms);
    const q20 = quantile(allEnergy, 0.2);
    const q50 = quantile(allEnergy, 0.5);
    const q75 = quantile(allEnergy, 0.75);
    const q90 = quantile(allEnergy, 0.9);
    const energySpread = Math.max(1e-7, q90 - q20);
    const result = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      const start = cuts[i], end = cuts[i + 1];
      if (end - start < 2.5) continue;
      const part = bins.filter(b => b.t >= start && b.t < end);
      if (!part.length) continue;
      const energy = mean(part.map(b => b.rms));
      const low = mean(part.map(b => b.low));
      const mid = mean(part.map(b => b.mid));
      const high = mean(part.map(b => b.high));
      const flux = mean(part.map(b => b.flux));
      const first = part.slice(0, Math.max(1, Math.floor(part.length / 3)));
      const last = part.slice(Math.max(0, Math.floor(part.length * 2 / 3)));
      const trend = (mean(last.map(b => b.rms)) - mean(first.map(b => b.rms))) / energySpread;
      const localBoundaries = boundaries.filter(b => Math.abs(b.time - start) < 0.5);
      const novelty = localBoundaries[0]?.strength || 0;
      const opening = start < duration * 0.12;
      const ending = end > duration * 0.88;
      let label = 'Arrangement section';
      let type = 'build';
      let evidence = [];
      let confidence = 0.38;

      if (opening && energy <= q50) {
        label = 'Intro candidate'; type = 'intro'; evidence.push('opening position', 'moderate/low energy'); confidence = 0.55;
      } else if (ending && energy <= q75) {
        label = 'Outro candidate'; type = 'outro'; evidence.push('ending position', 'energy release'); confidence = 0.52;
      } else if (energySpread > Math.max(1e-6, q50 * 0.08) && energy <= q20 + energySpread * 0.12) {
        label = 'Breakdown candidate'; type = 'break'; evidence.push('low relative energy'); confidence = 0.57;
      } else if (trend > 0.28 && flux > quantile(bins.map(b => b.flux), 0.45)) {
        label = 'Build-up candidate'; type = 'build'; evidence.push('rising energy', 'increased spectral activity'); confidence = 0.55;
      } else if (energySpread > Math.max(1e-6, q50 * 0.08) && energy >= q75 && (low >= mean(bins.map(b => b.low)) || mid >= mean(bins.map(b => b.mid)))) {
        label = 'Drop / high-energy section candidate'; type = 'drop';
        evidence.push('high relative energy', low >= mean(bins.map(b => b.low)) ? 'strong low-band activity' : 'strong mid-band activity');
        confidence = 0.58;
      } else if (trend < -0.4) {
        label = 'Energy release / transition'; type = 'break'; evidence.push('falling energy'); confidence = 0.48;
      } else {
        evidence.push('mixed energy and spectral profile');
      }
      if (novelty > 0.25) { evidence.push('strong local feature change'); confidence += 0.07; }
      if (bpm > 0 && Math.abs((start * bpm / 60) - Math.round(start * bpm / 60)) < 0.12) {
        evidence.push('approximately beat-grid aligned');
      }
      result.push({
        label, type, start, end,
        confidence: clamp(confidence, 0.25, 0.78),
        evidence,
        features: {
          relativeEnergy: Number(energy.toFixed(5)),
          lowBand: Number(low.toFixed(4)),
          midBand: Number(mid.toFixed(4)),
          highBand: Number(high.toFixed(4)),
          spectralActivity: Number(flux.toFixed(5)),
          energyTrend: Number(trend.toFixed(3))
        }
      });
    }
    return result;
  }


  function detectMicroEvents(bins, segments, bpm) {
    const events = [];
    if (bins.length < 18) return events;
    const energy = bins.map(b => b.rms);
    const q55 = quantile(energy, 0.55);
    const q75 = quantile(energy, 0.75);
    const featureKeys = ['low', 'mid', 'high', 'centroid', 'flux'];
    for (const segment of segments.filter(s => s.type === 'drop')) {
      const local = bins.filter(b => b.t >= segment.start + 4 && b.t <= segment.end - 4);
      if (local.length < 10) continue;
      const scored = [];
      for (let i = 3; i < local.length - 3; i++) {
        const before = local.slice(i - 3, i);
        const after = local.slice(i, i + 3);
        const localEnergy = mean([...before, ...after].map(b => b.rms));
        if (localEnergy < q55) continue;
        let score = 0;
        let bandShift = 0;
        for (const key of featureKeys) {
          const x = mean(before.map(b => b[key]));
          const y = mean(after.map(b => b[key]));
          const scale = Math.max(1e-5, std(local.map(b => b[key])));
          const delta = Math.abs(y - x) / scale;
          score += delta;
          if (['low', 'mid', 'high'].includes(key)) bandShift += delta;
        }
        score /= featureKeys.length;
        if (bandShift < 0.9 || score < 0.85) continue;
        scored.push({ time: local[i].t, score, bandShift, energy: localEnergy });
      }
      scored.sort((x, y) => y.score - x.score);
      const chosen = [];
      for (const c of scored) {
        if (chosen.every(x => Math.abs(x.time - c.time) >= 7)) chosen.push(c);
        if (chosen.length >= 3) break;
      }
      for (const c of chosen) {
        events.push({
          time: c.time,
          type: 'drop_switch_candidate',
          label: 'Drop 内部切换候选',
          confidence: clamp(0.35 + c.score * 0.12, 0.35, 0.68),
          evidence: ['高能量状态仍在持续', '低/中/高频分布出现变化'],
          features: { novelty: Number(c.score.toFixed(3)), bandShift: Number(c.bandShift.toFixed(3)) }
        });
      }
    }

    for (let i = 1; i < segments.length; i++) {
      const prev = segments[i - 1], next = segments[i];
      if (prev.type === 'drop' && next.type === 'drop') {
        const before = bins.filter(b => b.t >= prev.end - 4 && b.t < prev.end);
        const after = bins.filter(b => b.t >= next.start && b.t < next.start + 4);
        if (before.length >= 2 && after.length >= 2) {
          let score = 0, bandShift = 0;
          for (const key of featureKeys) {
            const delta = Math.abs(mean(after.map(b => b[key])) - mean(before.map(b => b[key]))) /
              Math.max(1e-5, std(bins.map(b => b[key])));
            score += delta;
            if (['low', 'mid', 'high'].includes(key)) bandShift += delta;
          }
          score /= featureKeys.length;
          if (bandShift > 0.85 && score > 0.65) {
            events.push({
              time: next.start, type: 'drop_switch_candidate',
              label: 'Drop A/B 音色切换候选',
              confidence: clamp(0.38 + score * 0.1, 0.38, 0.68),
              evidence: ['切换前后均属于高能量段', '频带能量分布发生明显变化'],
              features: { novelty: Number(score.toFixed(3)), bandShift: Number(bandShift.toFixed(3)) }
            });
          }
        }
      }
    }
    for (let i = 1; i < segments.length; i++) {
      const prev = segments[i - 1], next = segments[i];
      if (next.type === 'drop' && prev.type === 'build') {
        events.push({
          time: next.start, type: 'pre_drop_transition',
          label: 'Build-up → Drop 转场候选',
          confidence: clamp(Math.min(prev.confidence, next.confidence) * 0.9, 0.3, 0.65),
          evidence: ['前段呈上升趋势候选', '后段进入高能量候选']
        });
      }
    }
    return events.sort((x, y) => x.time - y.time);
  }

  function analyze(analysis) {
    const bins = aggregate(analysis.frames || [], analysis.duration || 0);
    const boundaries = detectBoundaries(bins, analysis.duration || 0, analysis.bpm || 0);
    const segments = classifyIntervals(bins, boundaries, analysis.duration || 0, analysis.bpm || 0);
    const microEvents = detectMicroEvents(bins, segments, analysis.bpm || 0);
    return {
      version: 'edm-structure-1.1',
      method: 'multi-feature novelty + adaptive interval classification',
      segments,
      boundaries,
      microEvents,
      bins
    };
  }

  window.EDMStructure = { analyze };
})();