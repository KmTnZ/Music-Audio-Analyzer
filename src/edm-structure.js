(() => {
  'use strict';

  const EPS = 1e-8;
  const FEATURE_KEYS = ['energy', 'subBass', 'bass', 'lowMid', 'mid', 'highMid', 'air', 'centroid', 'flux', 'flatness', 'rolloff', 'zcr'];
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
  const median = values => {
    if (!values.length) return 0;
    const a = [...values].sort((x, y) => x - y);
    const m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };
  const quantile = (values, q) => {
    if (!values.length) return 0;
    const a = [...values].sort((x, y) => x - y);
    const p = clamp(q) * (a.length - 1);
    const lo = Math.floor(p), hi = Math.ceil(p);
    return a[lo] + (a[hi] - a[lo]) * (p - lo);
  };
  const std = values => {
    const m = mean(values);
    return Math.sqrt(mean(values.map(v => (v - m) ** 2)));
  };
  const robustScale = values => {
    const c = median(values);
    const mad = median(values.map(v => Math.abs(v - c))) * 1.4826;
    return Math.max(mad, std(values) * 0.35, Math.abs(c) * 0.02, 1e-5);
  };
  const smooth = (values, radius = 1) => values.map((_, i) => {
    const from = Math.max(0, i - radius), to = Math.min(values.length, i + radius + 1);
    return mean(values.slice(from, to));
  });
  const averageFeature = (rows, key) => mean(rows.map(x => x[key] || 0));

  // Aggregate frame-level descriptors into roughly beat/phrase-readable time bins.
  function aggregate(frames, duration) {
    if (!frames.length || !(duration > 0)) return [];
    const binSeconds = clamp(duration / 420, 0.8, 1.6);
    const count = Math.max(1, Math.ceil(duration / binSeconds));
    const bins = Array.from({ length: count }, () => ({ n: 0, fineN: 0, rms: 0, low: 0, mid: 0, high: 0, sub: 0, bass: 0, lowMid: 0, highMid: 0, air: 0, centroid: 0, flux: 0, flatness: 0, rolloff: 0, zcr: 0 }));

    for (const frame of frames) {
      const time = clamp(Number(frame.t) || 0, 0, Math.max(0, duration - EPS));
      const bin = bins[Math.min(count - 1, Math.floor(time / binSeconds))];
      bin.n++;
      bin.rms += Math.max(0, Number(frame.rms) || 0);
      bin.low += Math.max(0, Number(frame.low) || 0);
      bin.mid += Math.max(0, Number(frame.mid) || 0);
      bin.high += Math.max(0, Number(frame.high) || 0);
      bin.centroid += Math.max(0, Number(frame.centroid) || 0);
      bin.flux += Math.max(0, Number(frame.flux) || 0);
      if (Number.isFinite(frame.sub) && Number.isFinite(frame.bass) && Number.isFinite(frame.lowMid) &&
          Number.isFinite(frame.highMid) && Number.isFinite(frame.air)) {
        bin.fineN++;
        bin.sub += Math.max(0, frame.sub);
        bin.bass += Math.max(0, frame.bass);
        bin.lowMid += Math.max(0, frame.lowMid);
        bin.highMid += Math.max(0, frame.highMid);
        bin.air += Math.max(0, frame.air);
        bin.flatness += Math.max(0, Number(frame.flatness) || 0);
        bin.rolloff += Math.max(0, Number(frame.rolloff) || 0);
        bin.zcr += Math.max(0, Number(frame.zcr) || 0);
      }
    }

    return bins.map((b, i) => {
      const divisor = Math.max(1, b.n);
      const rms = b.rms / divisor;
      const low = b.low / divisor, mid = b.mid / divisor, high = b.high / divisor;
      const fineDivisor = Math.max(1, b.fineN);
      // Legacy input remains supported for imported/test analyses without the fine-band extractor.
      const sub = b.fineN ? b.sub / fineDivisor : low * 0.15;
      const bass = b.fineN ? b.bass / fineDivisor : low * 0.85;
      const lowMid = b.fineN ? b.lowMid / fineDivisor : mid * 0.25;
      const midFine = b.fineN ? b.mid / fineDivisor : mid * 0.75;
      const highMid = b.fineN ? b.highMid / fineDivisor : high * 0.65;
      const air = b.fineN ? b.air / fineDivisor : high * 0.35;
      const fineTotal = sub + bass + lowMid + midFine + highMid + air + EPS;
      const centroid = b.centroid / divisor, flux = b.flux / divisor;
      return {
        index: i,
        t: i * binSeconds,
        end: Math.min(duration, (i + 1) * binSeconds),
        rms,
        low,
        mid,
        high,
        subBass: (sub + bass) / fineTotal,
        bass: bass / fineTotal,
        lowMid: lowMid / fineTotal,
        midFine: midFine / fineTotal,
        highMid: highMid / fineTotal,
        air: air / fineTotal,
        centroid,
        flux,
        flatness: b.fineN ? b.flatness / fineDivisor : 0,
        rolloff: b.fineN ? b.rolloff / fineDivisor : 0,
        zcr: b.fineN ? b.zcr / fineDivisor : 0,
        // Log compression reduces level sensitivity; ratios retain sub/bass/mid/air balance.
        energy: Math.log1p(rms * 24),
        bassRatio: (sub + bass) / fineTotal,
        midRatio: (lowMid + midFine) / fineTotal,
        airRatio: (highMid + air) / fineTotal
      };
    });
  }

  function buildFeatureMatrix(bins) {
    const raw = bins.map(b => [
      b.energy,
      b.subBass,
      b.bass,
      b.lowMid,
      b.midFine,
      b.highMid,
      b.air,
      Math.log1p(b.centroid),
      Math.log1p(b.flux * 30),
      b.flatness,
      b.rolloff,
      b.zcr
    ]);
    const centers = [], scales = [];
    for (let d = 0; d < FEATURE_KEYS.length; d++) {
      const values = raw.map(row => row[d]);
      centers[d] = median(values);
      scales[d] = robustScale(values);
    }
    const normalized = raw.map(row => row.map((v, d) => clamp((v - centers[d]) / scales[d], -4, 4)));
    return { raw, normalized, centers, scales };
  }

  // RBF self-similarity matrix. It is intentionally compact: ~420 bins is only ~176k pairs.
  function buildSelfSimilarity(vectors) {
    const n = vectors.length;
    const matrix = Array.from({ length: n }, () => new Float32Array(n));
    const dims = FEATURE_KEYS.length;
    for (let i = 0; i < n; i++) {
      matrix[i][i] = 1;
      for (let j = i + 1; j < n; j++) {
        let distance = 0;
        for (let d = 0; d < dims; d++) distance += (vectors[i][d] - vectors[j][d]) ** 2;
        const similarity = Math.exp(-0.5 * distance / dims);
        matrix[i][j] = similarity;
        matrix[j][i] = similarity;
      }
    }
    return matrix;
  }

  // Foote-style checkerboard novelty: within-side similarity minus cross-boundary similarity.
  function footeNovelty(matrix, radius) {
    const n = matrix.length;
    const scores = new Array(n).fill(0);
    for (let i = radius; i < n - radius; i++) {
      let left = 0, right = 0, cross = 0, leftCount = 0, rightCount = 0;
      for (let a = i - radius; a < i; a++) {
        for (let b = a + 1; b < i; b++) { left += matrix[a][b]; leftCount++; }
      }
      for (let a = i; a < i + radius; a++) {
        for (let b = a + 1; b < i + radius; b++) { right += matrix[a][b]; rightCount++; }
      }
      for (let a = i - radius; a < i; a++) {
        for (let b = i; b < i + radius; b++) cross += matrix[a][b];
      }
      const within = (left / Math.max(1, leftCount) + right / Math.max(1, rightCount)) / 2;
      scores[i] = within - cross / (radius * radius);
    }
    return scores;
  }

  function robustZ(values) {
    const center = median(values);
    const scale = robustScale(values);
    return values.map(v => clamp((v - center) / scale, -3, 8));
  }

  function localFeatureChange(vectors, radius = 4) {
    const n = vectors.length, result = new Array(n).fill(0), dims = FEATURE_KEYS.length;
    for (let i = radius; i < n - radius; i++) {
      let distance = 0;
      for (let d = 0; d < dims; d++) {
        const before = mean(vectors.slice(i - radius, i).map(row => row[d]));
        const after = mean(vectors.slice(i, i + radius).map(row => row[d]));
        distance += (after - before) ** 2;
      }
      result[i] = Math.sqrt(distance / dims);
    }
    return result;
  }

  function detectBoundaries(bins, vectors, duration, bpm, binSeconds) {
    const n = bins.length;
    if (n < 10) return [];
    const similarity = buildSelfSimilarity(vectors);
    const n3 = robustZ(footeNovelty(similarity, 3));
    const n6 = robustZ(footeNovelty(similarity, 6));
    const n9 = robustZ(footeNovelty(similarity, 9));
    const local = robustZ(localFeatureChange(vectors, 4));
    let combined = n3.map((v, i) => 0.42 * v + 0.34 * n6[i] + 0.16 * n9[i] + 0.08 * local[i]);

    // A sustained ramp is useful evidence for a build-up start, but it cannot create
    // a boundary by itself unless it also survives the same robust peak selection.
    const energy = bins.map(b => b.energy);
    const energyScale = robustScale(energy);
    const rampFlags = new Array(n).fill(false);
    const rampScores = new Array(n).fill(0);
    const rampRadius = 5;
    for (let i = rampRadius; i < n - rampRadius * 3; i++) {
      const before = mean(energy.slice(i - rampRadius, i));
      const middle = mean(energy.slice(i, i + rampRadius));
      const later = mean(energy.slice(i + rampRadius, i + rampRadius * 2));
      const final = mean(energy.slice(i + rampRadius * 2, i + rampRadius * 3));
      const initialRise = (middle - before) / energyScale;
      const sustainedRise = (final - before) / energyScale;
      if (initialRise > 0.25 && sustainedRise > 0.55 && later >= middle * 0.88) {
        combined[i] += Math.min(1.0, sustainedRise * 0.22);
        rampFlags[i] = true;
      }

      // Detect the onset of a gradual ramp by its slope change, not only its eventual peak.
      // This is important for EDM builds where the transition can be smooth rather than abrupt.
      const early = mean(energy.slice(i, i + 8));
      const late = mean(energy.slice(i + 8, i + 16));
      const rampRise = (late - before) / energyScale;
      const rampProgress = (late - early) / energyScale;
      if (rampRise > 0.16 && rampProgress > 0.045) rampScores[i] = rampRise + rampProgress * 1.5;
    }

    combined = smooth(combined, 1);
    const center = median(combined);
    const spread = robustScale(combined);
    const threshold = Math.max(1.25, center + spread * 1.45);
    const rawPeaks = [];
    for (let i = 10; i < n - 10; i++) {
      const score = combined[i];
      if (score < threshold || score < combined[i - 1] || score < combined[i + 1]) continue;
      const phraseSeconds = bpm > 0 ? (60 / bpm) * 32 : 0; // weak 8-bar prior; no synthetic grid cuts
      const nearestPhrase = phraseSeconds > 0 ? Math.round(bins[i].t / phraseSeconds) * phraseSeconds : 0;
      const gridAligned = phraseSeconds > 0 && Math.abs(nearestPhrase - bins[i].t) <= binSeconds * 1.5;
      rawPeaks.push({
        index: i,
        time: bins[i].t,
        score,
        novelty: 0.42 * n3[i] + 0.34 * n6[i] + 0.16 * n9[i],
        localChange: local[i],
        rampStart: rampFlags[i],
        gridAligned,
        strength: clamp((score - threshold) / Math.max(0.45, spread * 1.8), 0, 2.5)
      });
    }

    // Add only the strongest local maxima of sustained ramp evidence. The global DP below
    // decides whether these soft transitions justify an actual section boundary.
    for (let i = 7; i < n - 16; i++) {
      if (rampScores[i] <= 0 || rampScores[i] < rampScores[i - 1] || rampScores[i] < rampScores[i + 1]) continue;
      if (rawPeaks.some(p => Math.abs(p.index - i) < 4)) continue;
      rawPeaks.push({
        index: i,
        time: bins[i].t,
        score: threshold + 0.18 + Math.min(0.55, rampScores[i] * 0.12),
        novelty: 0,
        localChange: local[i],
        rampStart: true,
        gridAligned: false,
        strength: 0.35 + Math.min(0.55, rampScores[i] * 0.12)
      });
    }

    // Adaptive recovery: some real tracks have broad / gradual transitions whose
    // novelty peaks never cross the fixed high-confidence threshold above. When that
    // happens, recover only clearly prominent local maxima from the track's own score
    // distribution; perfectly stable material still produces no synthetic cuts.
    if (!rawPeaks.length) {
      const adaptiveThreshold = Math.max(0.48, center + spread * 0.72, quantile(combined, 0.90));
      const upperEvidence = quantile(combined, 0.96);
      if (upperEvidence >= 0.62) {
        for (let i = 10; i < n - 10; i++) {
          const score = combined[i];
          if (score < adaptiveThreshold || score < combined[i - 1] || score < combined[i + 1]) continue;
          const evidence = Math.max(n3[i], n6[i], n9[i], local[i]);
          if (evidence < 0.45) continue;
          rawPeaks.push({
            index: i,
            time: bins[i].t,
            score,
            novelty: 0.42 * n3[i] + 0.34 * n6[i] + 0.16 * n9[i],
            localChange: local[i],
            rampStart: false,
            gridAligned: false,
            strength: clamp(0.32 + (score - adaptiveThreshold) / Math.max(0.5, spread * 1.5), 0.32, 1.15),
            adaptive: true
          });
        }
      }
    }

    // Non-maximum suppression. Prefer a strong structural change over repeated nearby peaks.
    const minGapSeconds = clamp(bpm > 0 ? (60 / bpm) * 16 : 8, 6, 13);
    const minGapBins = Math.max(3, Math.round(minGapSeconds / binSeconds));
    rawPeaks.sort((a, b) => b.score - a.score);
    const chosen = [];
    for (const candidate of rawPeaks) {
      if (chosen.every(existing => Math.abs(existing.index - candidate.index) >= minGapBins)) chosen.push(candidate);
      if (chosen.length >= 48) break;
    }
    return chosen.sort((a, b) => a.index - b.index).map(candidate => ({
      ...candidate,
      confidence: clamp(0.38 + candidate.strength * 0.12 + (candidate.gridAligned ? 0.025 : 0), 0.35, 0.78)
    }));
  }

  // Penalized global segmentation (change-point dynamic programming).
  // This chooses a coherent set of boundaries rather than accepting every local peak.
  function selectGlobalBoundaries(bins, vectors, candidates, binSeconds) {
    const n = bins.length;
    if (n < 2 || !candidates.length) return [];
    const dims = FEATURE_KEYS.length;
    const prefix = Array.from({ length: dims }, () => new Float64Array(n + 1));
    const prefixSq = Array.from({ length: dims }, () => new Float64Array(n + 1));
    for (let d = 0; d < dims; d++) {
      for (let i = 0; i < n; i++) {
        const v = vectors[i][d];
        prefix[d][i + 1] = prefix[d][i] + v;
        prefixSq[d][i + 1] = prefixSq[d][i] + v * v;
      }
    }
    const intervalCost = (start, end) => {
      const length = end - start;
      if (length <= 1) return 0;
      let total = 0;
      for (let d = 0; d < dims; d++) {
        const sum = prefix[d][end] - prefix[d][start];
        const sq = prefixSq[d][end] - prefixSq[d][start];
        total += Math.max(0, sq - (sum * sum) / length);
      }
      return total / dims;
    };

    const nodes = [{ index: 0, candidate: null }];
    for (const candidate of candidates) {
      if (candidate.index > 0 && candidate.index < n - 1) nodes.push({ index: candidate.index, candidate });
    }
    nodes.push({ index: n, candidate: null });
    nodes.sort((a, b) => a.index - b.index);
    const minBins = Math.max(3, Math.ceil(5.0 / binSeconds));
    const penalty = Math.max(2.4, n * 0.008);
    const dp = new Array(nodes.length).fill(Infinity);
    const previous = new Array(nodes.length).fill(-1);
    dp[0] = 0;

    for (let j = 1; j < nodes.length; j++) {
      for (let i = 0; i < j; i++) {
        const start = nodes[i].index, end = nodes[j].index;
        if (end - start < minBins && !(i === 0 && j === nodes.length - 1)) continue;
        const candidate = nodes[i].candidate;
        const boundaryPenalty = candidate
          ? penalty - Math.min(penalty * 0.32, candidate.strength * 1.5 + (candidate.gridAligned ? 0.25 : 0))
          : 0;
        const cost = dp[i] + intervalCost(start, end) + boundaryPenalty;
        if (cost < dp[j]) { dp[j] = cost; previous[j] = i; }
      }
    }

    const path = [];
    let cursor = nodes.length - 1;
    while (cursor > 0 && previous[cursor] >= 0) {
      path.push(nodes[cursor].index);
      cursor = previous[cursor];
    }
    if (cursor !== 0) return [];
    path.reverse();
    const selectedIndices = path.filter(index => index < n);
    return selectedIndices.map(index => candidates.reduce((best, c) =>
      Math.abs(c.index - index) < Math.abs(best.index - index) ? c : best, candidates[0]));
  }

  function classifyIntervals(bins, selectedBoundaries, duration, bpm, binSeconds) {
    const n = bins.length;
    if (!n || !(duration > 0)) return [];
    const cutIndices = [0, ...selectedBoundaries.map(b => b.index), n]
      .filter((v, i, a) => i === 0 || v > a[i - 1]);
    if (cutIndices[cutIndices.length - 1] !== n) cutIndices.push(n);

    const allEnergy = bins.map(b => b.energy);
    const allBass = bins.map(b => b.bassRatio);
    const allFlux = bins.map(b => b.flux);
    const q20 = quantile(allEnergy, 0.20), q30 = quantile(allEnergy, 0.30);
    const q50 = quantile(allEnergy, 0.50), q55 = quantile(allEnergy, 0.55);
    const q65 = quantile(allEnergy, 0.65), q70 = quantile(allEnergy, 0.70), q80 = quantile(allEnergy, 0.80);
    const bassMedian = quantile(allBass, 0.50), fluxMedian = quantile(allFlux, 0.50);
    const energySpread = Math.max(1e-4, q80 - q20);
    const hasEnergyContrast = (q80 - q20) > Math.max(0.035, Math.abs(q50) * 0.025);
    const drafts = [];

    for (let s = 0; s < cutIndices.length - 1; s++) {
      const startIndex = cutIndices[s], endIndex = cutIndices[s + 1];
      const part = bins.slice(startIndex, endIndex);
      if (!part.length) continue;
      const energy = mean(part.map(b => b.energy));
      const low = mean(part.map(b => b.low));
      const mid = mean(part.map(b => b.mid));
      const high = mean(part.map(b => b.high));
      const bassRatio = mean(part.map(b => b.bassRatio));
      const subBass = mean(part.map(b => b.subBass));
      const bassBand = mean(part.map(b => b.bass));
      const lowMidBand = mean(part.map(b => b.lowMid));
      const airBand = mean(part.map(b => b.air));
      const flatness = mean(part.map(b => b.flatness));
      const rolloff = mean(part.map(b => b.rolloff));
      const zcr = mean(part.map(b => b.zcr));
      const flux = mean(part.map(b => b.flux));
      const centroid = mean(part.map(b => b.centroid));
      const third = Math.max(1, Math.floor(part.length / 3));
      const first = part.slice(0, third), last = part.slice(Math.max(0, part.length - third));
      const trend = (mean(last.map(b => b.energy)) - mean(first.map(b => b.energy))) / energySpread;
      const firstBass = mean(first.map(b => b.bassRatio)), lastBass = mean(last.map(b => b.bassRatio));
      const start = startIndex === 0 ? 0 : bins[startIndex].t;
      const end = endIndex === n ? duration : bins[endIndex].t;
      const isOpening = start < duration * 0.16 && end < duration * 0.42;
      const isEnding = end > duration * 0.84 && start > duration * 0.55;
      const lowEnergy = hasEnergyContrast && energy <= q30 + energySpread * 0.06;
      const highEnergy = hasEnergyContrast && energy >= q65 - energySpread * 0.08;
      const bassLed = bassRatio >= bassMedian || bassRatio >= 0.42;
      // A Drop is a structural event, not merely a globally loud interval.
      // Compare its sustained low-end activation with the immediately preceding
      // local context so an earlier / less loud Drop is not demoted just because
      // a later Drop dominates the track-wide energy percentile.
      const contextBins = bins.slice(Math.max(0, startIndex - Math.max(3, Math.ceil(4 / binSeconds))), startIndex);
      const entryBins = part.slice(0, Math.max(2, Math.ceil(3 / binSeconds)));
      const contextRms = mean(contextBins.map(b => b.rms));
      const contextLow = mean(contextBins.map(b => b.low));
      const contextBass = mean(contextBins.map(b => b.bassRatio));
      const entryRms = mean(entryBins.map(b => b.rms));
      const entryLow = mean(entryBins.map(b => b.low));
      const entryBass = mean(entryBins.map(b => b.bassRatio));
      const sustainedLow = mean(part.map(b => b.low));
      const localLowRise = entryLow / Math.max(1e-5, contextLow);
      const localRmsRise = entryRms / Math.max(1e-5, contextRms);
      const localBassRise = entryBass - contextBass;
      const contextualDrop = contextBins.length >= 2 && part.length >= 4 &&
        localLowRise >= 1.10 && localRmsRise >= 1.04 &&
        (localBassRise >= 0.018 || entryBass >= Math.max(0.34, bassMedian * 0.92)) &&
        sustainedLow >= entryLow * 0.58 &&
        (bassLed || entryBass >= 0.34);
      const previousEnergy = s > 0 ? drafts[s - 1].features.relativeEnergy : null;
      const riseVsPrevious = previousEnergy !== null ? (energy - previousEnergy) / energySpread : 0;
      const features = {
        relativeEnergy: Number(((energy - q20) / energySpread).toFixed(3)),
        bassRatio: Number(bassRatio.toFixed(3)),
        subBass: Number(subBass.toFixed(4)),
        bassBand: Number(bassBand.toFixed(4)),
        lowMidBand: Number(lowMidBand.toFixed(4)),
        lowBand: Number(low.toFixed(4)),
        midBand: Number(mid.toFixed(4)),
        highBand: Number(high.toFixed(4)),
        airBand: Number(airBand.toFixed(4)),
        spectralFlatness: Number(flatness.toFixed(4)),
        spectralRolloff: Number(rolloff.toFixed(4)),
        zeroCrossingRate: Number(zcr.toFixed(4)),
        spectralActivity: Number(flux.toFixed(5)),
        spectralCentroid: Number(centroid.toFixed(1)),
        energyTrend: Number(trend.toFixed(3)),
        bassTrend: Number((lastBass - firstBass).toFixed(3))
      };
      let type = 'main', label = 'Main groove candidate', confidence = 0.40;
      const evidence = [];

      if (isOpening && trend > 0.22) {
        type = 'build'; label = 'Intro → Build-up transition candidate';
        evidence.push('opening position', 'sustained upward energy development');
        confidence = 0.48 + clamp(trend * 0.08, 0, 0.17);
      } else if (isOpening && trend <= 0.22 && energy <= q55) {
        type = 'intro'; label = 'Intro candidate';
        evidence.push('opening position', energy <= q55 ? 'below-median energy' : 'gradual opening development');
        confidence = 0.48 + clamp((q55 - energy) / energySpread, 0, 0.18);
      } else if (isEnding && !highEnergy && (trend < -0.18 || energy <= q55)) {
        type = 'outro'; label = 'Outro candidate';
        evidence.push('ending position', trend < -0.10 ? 'energy release toward the end' : 'reduced relative energy');
        confidence = 0.47 + clamp((-trend) * 0.08, 0, 0.16);
      } else if (contextualDrop) {
        type = 'drop'; label = 'Drop / context-confirmed low-end entry';
        evidence.push('local low-end activation relative to the preceding section',
          'bass-led energy remains sustained after entry',
          highEnergy ? 'also elevated against the full-track energy distribution' : 'not dependent on being among the loudest sections in the full track');
        confidence = 0.54 + clamp((localLowRise - 1) * 0.18, 0, 0.10) +
          clamp(localBassRise * 0.35, 0, 0.06) + (highEnergy ? 0.04 : 0);
      } else if (lowEnergy) {
        type = 'break'; label = 'Breakdown candidate';
        evidence.push('lower-quartile relative energy', bassRatio < bassMedian ? 'reduced bass proportion' : 'low overall energy');
        confidence = 0.48 + clamp((q30 - energy) / energySpread, 0, 0.18);
      } else if (highEnergy && bassLed) {
        type = 'drop'; label = 'Drop / bass-led high-energy candidate';
        evidence.push('upper-range relative energy', 'strong low-frequency share');
        if (flux >= fluxMedian) evidence.push('sustained spectral activity');
        confidence = 0.53 + clamp((energy - q70) / energySpread * 0.12, 0, 0.16);
      } else if (trend > 0.22 && (flux >= fluxMedian || features.bassTrend > 0.025)) {
        type = 'build'; label = 'Build-up candidate';
        evidence.push('rising energy over the interval', flux >= fluxMedian ? 'increasing spectral activity' : 'bass balance is developing');
        confidence = 0.48 + clamp(trend * 0.09, 0, 0.19);
      } else if (trend < -0.35) {
        type = 'break'; label = 'Energy release / transition candidate';
        evidence.push('sustained energy decline');
        confidence = 0.43 + clamp((-trend) * 0.06, 0, 0.15);
      } else if (highEnergy) {
        type = 'energy'; label = 'High Energy candidate';
        evidence.push('upper-range relative energy', 'high energy without a clear bass-led Drop signature');
        if (flux >= fluxMedian) evidence.push('sustained spectral activity');
        confidence = 0.49 + clamp((energy - q65) / energySpread * 0.10, 0, 0.15);
      } else {
        evidence.push('comparatively stable acoustic profile');
      }

      const boundary = selectedBoundaries.find(b => b.index === startIndex);
      if (boundary) {
        evidence.push('multi-scale self-similarity change');
        confidence += boundary.confidence * 0.06;
      }
      if (bpm > 0 && Math.abs((start / (60 / bpm * 32)) - Math.round(start / (60 / bpm * 32))) < 0.025) {
        evidence.push('approximately aligned with an 8-bar phrase grid');
      }
      drafts.push({
        label,
        type,
        start,
        end,
        confidence: clamp(confidence, 0.30, 0.79),
        evidence,
        features,
        _startIndex: startIndex,
        _endIndex: endIndex,
        _riseVsPrevious: riseVsPrevious
      });
    }

    // Context helps distinguish a ramp from an isolated rising-energy patch.
    for (let i = 0; i < drafts.length - 1; i++) {
      const current = drafts[i], next = drafts[i + 1];
      if (next.type === 'drop' && current.type === 'main' && current.features.energyTrend > 0.12) {
        current.type = 'build';
        current.label = 'Build-up → Drop transition candidate';
        current.evidence.push('followed by a bass-led high-energy section');
        current.confidence = clamp(current.confidence + 0.06, 0.30, 0.79);
      }
      if (current.type === 'drop' && next.type === 'drop' &&
          Math.abs(current.features.bassRatio - next.features.bassRatio) > 0.09) {
        next.evidence.push('possible contrasting Drop part');
      }
    }

    return drafts.map(({ _startIndex, _endIndex, _riseVsPrevious, ...segment }) => segment);
  }

  function detectMicroEvents(bins, segments) {
    const events = [];
    if (bins.length < 20) return events;
    const globalEnergy = bins.map(b => b.energy);
    const energyGate = quantile(globalEnergy, 0.55);
    const featureNames = ['bassRatio', 'midRatio', 'airRatio', 'centroid', 'flux', 'flatness', 'rolloff', 'zcr'];
    const scales = Object.fromEntries(featureNames.map(key => [key, robustScale(bins.map(b => b[key]))]));

    for (const segment of segments.filter(s => s.type === 'drop' && s.end - s.start >= 10)) {
      const local = bins.map((b, i) => ({ ...b, index: i })).filter(b => b.t >= segment.start + 3 && b.t <= segment.end - 3);
      if (local.length < 10) continue;
      const scored = [];
      for (let i = 3; i < local.length - 3; i++) {
        const before = local.slice(i - 3, i), after = local.slice(i, i + 3);
        const energy = mean([...before, ...after].map(b => b.energy));
        if (energy < energyGate) continue;
        let distance = 0, bandShift = 0;
        for (const key of featureNames) {
          const delta = Math.abs(averageFeature(after, key) - averageFeature(before, key)) / scales[key];
          distance += delta * delta;
          if (key === 'bassRatio' || key === 'midRatio' || key === 'airRatio') bandShift += delta;
        }
        const score = Math.sqrt(distance / featureNames.length);
        if (bandShift < 0.8 || score < 0.75) continue;
        scored.push({ time: local[i].t, score, bandShift });
      }
      scored.sort((a, b) => b.score - a.score);
      const chosen = [];
      for (const candidate of scored) {
        if (chosen.every(existing => Math.abs(existing.time - candidate.time) >= 7)) chosen.push(candidate);
        if (chosen.length >= 3) break;
      }
      for (const candidate of chosen) {
        events.push({
          time: candidate.time,
          type: 'drop_switch_candidate',
          label: 'Drop 内部频谱 / 音色切换候选',
          confidence: clamp(0.36 + candidate.score * 0.075, 0.36, 0.68),
          evidence: ['持续处于高能量区间', '低 / 中 / 高频比例出现联合变化'],
          features: { novelty: Number(candidate.score.toFixed(3)), bandShift: Number(candidate.bandShift.toFixed(3)) }
        });
      }
    }

    for (let i = 1; i < segments.length; i++) {
      const previous = segments[i - 1], next = segments[i];
      if (previous.type === 'build' && next.type === 'drop') {
        events.push({
          time: next.start,
          type: 'pre_drop_transition',
          label: 'Build-up → Drop 转场候选',
          confidence: clamp(Math.min(previous.confidence, next.confidence) * 0.88, 0.32, 0.68),
          evidence: ['前段呈持续上升或铺垫特征', '后段出现低频主导的高能量状态']
        });
      }
      if (previous.type === 'drop' && next.type === 'drop') {
        const a = bins.filter(b => b.t >= previous.end - 4 && b.t < previous.end);
        const b = bins.filter(x => x.t >= next.start && x.t < next.start + 4);
        if (a.length >= 2 && b.length >= 2) {
          const shift = Math.abs(mean(b.map(x => x.bassRatio)) - mean(a.map(x => x.bassRatio))) +
            Math.abs(mean(b.map(x => x.airRatio)) - mean(a.map(x => x.airRatio)));
          if (shift > 0.12) events.push({
            time: next.start,
            type: 'drop_switch_candidate',
            label: 'Drop A / B 对比切换候选',
            confidence: clamp(0.38 + shift * 0.35, 0.38, 0.66),
            evidence: ['切换前后都呈高能量段落特征', '低频与高频比例出现明显对比']
          });
        }
      }
    }
    return events.sort((a, b) => a.time - b.time);
  }

  function ensureContinuousCoverage(segments, duration) {
    if (!segments.length || !(duration > 0)) return segments;
    let cursor = 0;
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      segment.start = cursor;
      segment.end = i === segments.length - 1 ? duration : clamp(segment.end, cursor, duration);
      cursor = segment.end;
    }
    segments[segments.length - 1].end = duration;
    return segments;
  }

  function hasContinuousCoverage(segments, duration) {
    return Array.isArray(segments) && segments.length > 0 &&
      Math.abs(segments[0].start) < EPS &&
      Math.abs(segments[segments.length - 1].end - duration) < EPS &&
      segments.every((segment, index) =>
        Number.isFinite(segment.start) && Number.isFinite(segment.end) &&
        segment.end > segment.start &&
        (index === 0 || Math.abs(segments[index - 1].end - segment.start) < EPS)
      );
  }

  function analyze(analysis, fakeDropSettings = {}, modeOverride = null) {
    const duration = Math.max(0, Number(analysis.duration) || 0);
    const bins = aggregate(analysis.frames || [], duration);
    if (!bins.length) {
      return { version: 'edm-structure-2.1', method: 'Foote-style self-similarity + global change-point optimization', segments: [], boundaries: [], microEvents: [], bins: [], diagnostics: { continuous: false, coverage: 0 } };
    }
    const binSeconds = bins.length > 1 ? bins[1].t - bins[0].t : duration;
    const { normalized } = buildFeatureMatrix(bins);
    const candidates = detectBoundaries(bins, normalized, duration, Number(analysis.bpm) || 0, binSeconds);
    const selected = selectGlobalBoundaries(bins, normalized, candidates, binSeconds);
    let baseSegments = ensureContinuousCoverage(
      classifyIntervals(bins, selected, duration, Number(analysis.bpm) || 0, binSeconds), duration
    );
    if (!baseSegments.length && duration > 0) {
      baseSegments = [{ start: 0, end: duration, type: 'main', label: 'Main groove fallback', confidence: 0.2, evidence: ['Structure classifier returned no intervals; continuous fallback retained'] }];
    }

    // Fake Drop refinement is explicitly selected as one of three modes.
    // Off mode must suppress both the primary detector and the secondary
    // DropEvolution fakeout pass; ordinary Drop-entry refinement remains active.
    const fakeDropMode = ['off', 'legacy', 'low-end-contrast'].includes(modeOverride)
      ? modeOverride
      : (() => {
          try {
            const saved = localStorage.getItem('music-analyzer.fake-drop-mode.v1');
            return ['off', 'legacy', 'low-end-contrast'].includes(saved) ? saved : 'legacy';
          } catch (_) { return 'legacy'; }
        })();
    let fakeDrops = [], fakeDropError = null;
    let detector = null;
    if (fakeDropMode === 'low-end-contrast') {
      detector = window.FakeDropLowEnd || null;
    } else if (fakeDropMode === 'legacy') {
      try {
        const useExperimental = localStorage.getItem('music-analyzer.developer-mode.v1') === 'true' &&
          localStorage.getItem('music-analyzer.experimental-fake-drop.v1') === 'true';
        detector = useExperimental && window.FakeDropExperimental ? window.FakeDropExperimental : window.FakeDrop;
      } catch (_) {
        detector = window.FakeDrop;
      }
    }
    if (detector) {
      try {
        fakeDrops = detector.detect(analysis.frames || [], duration, Number(analysis.bpm) || 0, fakeDropSettings) || [];
      } catch (error) {
        fakeDropError = error && error.message ? error.message : String(error);
      }
    }

    // DropEvolution still supplies sustained/gradual Drop entries in every mode.
    // Its Fake Drop chain detection is retained only in Legacy mode.
    let dropEvolution = { entries: [], fakeouts: [], bins: [], diagnostics: null };
    if (window.DropEvolution) {
      try {
        dropEvolution = window.DropEvolution.analyze(
          analysis.frames || [], duration, Number(analysis.bpm) || 0,
          { includeFakeouts: fakeDropMode === 'legacy' }
        );
        if (fakeDropMode === 'legacy') {
          for (const event of (dropEvolution.fakeouts || [])) {
            const duplicateIndex = fakeDrops.findIndex(existing =>
              event.teaseStart < existing.collapseTime + 0.5 &&
              existing.teaseStart < event.collapseTime + 0.5
            );
            if (duplicateIndex < 0) fakeDrops.push(event);
            else if ((Number(event.confidence) || 0) > (Number(fakeDrops[duplicateIndex].confidence) || 0)) {
              fakeDrops[duplicateIndex] = event;
            }
          }
          fakeDrops.sort((a, b) => a.teaseStart - b.teaseStart);
        }
      } catch (error) {
        fakeDropError = fakeDropError || (error && error.message ? error.message : String(error));
      }
    }
    if (Number.isFinite(Number(fakeDropSettings.confidenceMin))) {
      fakeDrops = fakeDrops.filter(event => (Number(event.confidence) || 0) >= Number(fakeDropSettings.confidenceMin));
    }
    let segments = baseSegments;
    if (detector && fakeDrops.length) {
      try {
        const refined = detector.splitSegments(baseSegments, fakeDrops, duration);
        if (hasContinuousCoverage(refined, duration)) segments = refined;
        else fakeDropError = fakeDropError || 'Fake Drop refinement returned a non-contiguous timeline; base segmentation retained';
      } catch (error) {
        fakeDropError = error && error.message ? error.message : String(error);
      }
    }
    if (window.DropEvolution && (dropEvolution.entries.length || dropEvolution.fakeouts.length)) {
      try {
        const refined = window.DropEvolution.refineSegments(segments, dropEvolution, duration);
        if (hasContinuousCoverage(refined, duration)) segments = refined;
        else fakeDropError = fakeDropError || 'Drop-evolution refinement returned a non-contiguous timeline; previous segmentation retained';
      } catch (error) {
        fakeDropError = fakeDropError || (error && error.message ? error.message : String(error));
      }
    }
    const boundaries = selected.map(b => ({
      time: b.time,
      index: b.index,
      strength: Number(b.strength.toFixed(3)),
      confidence: Number(b.confidence.toFixed(3)),
      novelty: Number(b.novelty.toFixed(3)),
      localChange: Number(b.localChange.toFixed(3)),
      gridAligned: !!b.gridAligned,
      rampStart: !!b.rampStart
    }));
    for (const event of fakeDrops) {
      boundaries.push(
        { time: event.teaseStart, type: 'fake_drop_start', confidence: event.confidence },
        { time: event.collapseTime, type: 'fakeout_collapse', confidence: event.confidence },
        { time: event.realDropStart, type: 'real_drop_after_fakeout', confidence: event.confidence }
      );
    }
    for (const event of dropEvolution.entries || []) {
      boundaries.push({
        time: event.time,
        type: event.type === 'gradual_drop_entry_candidate' ? 'gradual_drop_entry' : 'sustained_drop_entry',
        confidence: event.confidence
      });
    }
    boundaries.sort((a, b) => a.time - b.time);
    const microEvents = [
      ...detectMicroEvents(bins, baseSegments),
      ...fakeDrops,
      ...(dropEvolution.entries || [])
    ].sort((a, b) => a.time - b.time);
    const continuous = hasContinuousCoverage(segments, duration);

    return {
      version: 'edm-structure-2.3',
      fakeDropMode,
      method: 'multi-scale Foote-style novelty + contextual low-end Drop entry + robust feature normalization + penalized global change-point DP',
      segments,
      boundaries,
      microEvents,
      fakeDrops,
      dropEvolution,
      bins,
      diagnostics: {
        continuous,
        fakeDropMode,
        fakeDropCount: fakeDrops.length,
        gradualDropEntryCount: (dropEvolution.entries || []).filter(x => x.type === 'gradual_drop_entry_candidate').length,
        sustainedDropEntryCount: (dropEvolution.entries || []).filter(x => x.type === 'sustained_drop_entry_candidate').length,
        fakeoutSequenceCount: (dropEvolution.fakeouts || []).length,
        dropEvolutionDiagnostics: dropEvolution.diagnostics,
        fakeDropError,
        coverage: Number((segments.reduce((sum, s) => sum + s.end - s.start, 0)).toFixed(4)),
        duration: Number(duration.toFixed(4)),
        candidateBoundaryCount: candidates.length,
        selectedBoundaryCount: selected.length,
        binSeconds: Number(binSeconds.toFixed(3)),
        note: 'Confidence scores are heuristic evidence strength, not calibrated probabilities or a pretrained-model output.'
      }
    };
  }

  window.EDMStructure = { analyze };
})();