(() => {
  'use strict';

  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
  const median = xs => {
    if (!xs.length) return 0;
    const sorted = [...xs].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };
  const quantile = (xs, q) => {
    if (!xs.length) return 0;
    const sorted = [...xs].sort((a, b) => a - b);
    const at = clamp(q) * (sorted.length - 1);
    const lo = Math.floor(at), hi = Math.ceil(at);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
  };
  const round = (value, digits = 3) => Number((Number.isFinite(value) ? value : 0).toFixed(digits));
  const average = (rows, key) => mean(rows.map(row => Number(row[key]) || 0));

  const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

  // Krumhansl-Schmuckler: correlate chroma with all 24 rotated Krumhansl-Kessler key profiles.
  function estimateKey(chroma) {
    if (!Array.isArray(chroma) || chroma.length !== 12 || chroma.every(value => value === 0)) return null;
    const correlation = profile => {
      const xMean = mean(chroma), yMean = mean(profile);
      let numerator = 0, xVariance = 0, yVariance = 0;
      for (let i = 0; i < 12; i++) {
        const x = chroma[i] - xMean, y = profile[i] - yMean;
        numerator += x * y;
        xVariance += x * x;
        yVariance += y * y;
      }
      return numerator / (Math.sqrt(xVariance * yVariance) || 1);
    };
    const candidates = [];
    for (let tonic = 0; tonic < 12; tonic++) {
      for (const [mode, profile] of [['major', KK_MAJOR], ['minor', KK_MINOR]]) {
        const rotated = Array.from({ length: 12 }, (_, pitchClass) =>
          profile[(pitchClass - tonic + 12) % 12]
        );
        candidates.push({ tonic, mode, score: correlation(rotated) });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0], second = candidates[1];
    const margin = best.score - second.score;
    const strength = best.score >= 0.60 && margin >= 0.08 ? '较强'
      : best.score >= 0.40 && margin >= 0.04 ? '中等' : '较弱';
    return {
      label: NOTE_NAMES[best.tonic] + (best.mode === 'major' ? ' Major' : ' Minor'),
      tonic: NOTE_NAMES[best.tonic],
      mode: best.mode,
      correlation: round(best.score, 3),
      margin: round(margin, 3),
      strength,
      method: 'Krumhansl-Schmuckler / Krumhansl-Kessler 24-key profile correlation',
      caveat: '调性候选不是概率；失谐音色、强打击乐、噪声型 Bass 和较短区间都可能造成误判。'
    };
  }

  function percentileRank(value, distribution) {
    if (!distribution.length) return 0.5;
    let below = 0, equal = 0;
    for (const x of distribution) {
      if (x < value) below++;
      else if (x === value) equal++;
    }
    return (below + equal * 0.5) / distribution.length;
  }

  function collectBins(segment, structure, analysis) {
    const bins = Array.isArray(structure?.bins) ? structure.bins : [];
    const selected = bins.filter(bin => Number(bin.t) >= segment.start - 1e-6 &&
      Number(bin.t) < segment.end - 1e-6);
    if (selected.length) return selected;

    const frames = Array.isArray(analysis?.frames) ? analysis.frames : [];
    return frames.filter(frame => Number(frame.t) >= segment.start - 1e-6 &&
      Number(frame.t) < segment.end - 1e-6);
  }

  function profileSegment(segment, index, structure, analysis, baselines) {
    const local = collectBins(segment, structure, analysis);
    const duration = Math.max(0, segment.end - segment.start);
    const sampleCount = local.length;
    const localFrames = (analysis?.frames || []).filter(frame =>
      Number(frame.t) >= segment.start - 1e-6 && Number(frame.t) < segment.end - 1e-6
    );
    const chromaFrames = localFrames.map(frame => frame.chroma).filter(vector =>
      Array.isArray(vector) && vector.length === 12 && vector.every(Number.isFinite)
    );
    const pitchClasses = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
    const chromaMean = Array(12).fill(0);
    for (const vector of chromaFrames) for (let i = 0; i < 12; i++) chromaMean[i] += vector[i];
    if (chromaFrames.length) for (let i = 0; i < 12; i++) chromaMean[i] /= chromaFrames.length;
    const chromaSum = chromaMean.reduce((sum, value) => sum + value, 0);
    if (chromaSum > 0) for (let i = 0; i < 12; i++) chromaMean[i] /= chromaSum;
    const chromaEntropyRaw = -chromaMean.reduce((sum, value) => sum + (value > 0 ? value * Math.log(value) : 0), 0);
    const chromaEntropy = chromaFrames.length ? chromaEntropyRaw / Math.log(12) : 0;
    const chromaConcentration = chromaFrames.length ? clamp(1 - chromaEntropy, 0, 1) : 0;
    const cosine = (a, b) => {
      let dot = 0, aa = 0, bb = 0;
      for (let i = 0; i < 12; i++) { dot += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
      return dot / (Math.sqrt(aa * bb) || 1);
    };
    const chromaStability = chromaFrames.length
      ? mean(chromaFrames.map(vector => cosine(vector, chromaMean))) : 0;
    const dominantPitchClass = chromaFrames.length
      ? pitchClasses[chromaMean.indexOf(Math.max(...chromaMean))] : null;
    const read = (key, fallback = 0) => {
      if (sampleCount && local.some(row => Number.isFinite(Number(row[key])))) {
        return average(local, key);
      }
      return Number(segment.features?.[key] ?? fallback) || 0;
    };

    const features = {
      energy: read('energy', segment.features?.relativeEnergy ?? 0),
      relativeEnergy: 0,
      rms: read('rms'),
      subBass: read('subBass', segment.features?.subBass ?? 0),
      bass: read('bass', segment.features?.bassBand ?? 0),
      lowMid: read('lowMid', segment.features?.lowMidBand ?? 0),
      mid: read('midFine', segment.features?.midBand ?? 0),
      highMid: read('highMid'),
      air: read('air', segment.features?.airBand ?? 0),
      bassRatio: read('bassRatio', segment.features?.bassRatio ?? 0),
      midRatio: read('midRatio'),
      airRatio: read('airRatio'),
      centroid: read('centroid', segment.features?.spectralCentroid ?? 0),
      flux: read('flux', segment.features?.spectralActivity ?? 0),
      flatness: read('flatness', segment.features?.spectralFlatness ?? 0),
      rolloff: read('rolloff', segment.features?.spectralRolloff ?? 0),
      zcr: read('zcr', segment.features?.zeroCrossingRate ?? 0),
      chromaEntropy,
      chromaConcentration,
      chromaStability,
      energyTrend: Number(segment.features?.energyTrend ?? 0) || 0,
      bassTrend: Number(segment.features?.bassTrend ?? 0) || 0
    };

    const rank = key => percentileRank(features[key], baselines[key] || []);
    features.relativeEnergy = rank('energy');
    const bassRank = rank('bassRatio');
    const centroidRank = rank('centroid');
    const airRank = rank('airRatio');
    const flatnessRank = rank('flatness');
    const fluxRank = rank('flux');
    const rolloffRank = rank('rolloff');
    const tags = [];
    const evidence = [];

    if (features.bassRatio >= 0.56 || bassRank >= 0.78) {
      tags.push('低频占比突出');
      evidence.push('Sub / Bass 在本段频谱能量中占比较高');
    } else if (features.midRatio >= 0.48 && bassRank <= 0.42) {
      tags.push('中频层次突出');
      evidence.push('中频比例高于本曲多数区间');
    } else {
      tags.push('频段分布较均衡');
    }

    if (centroidRank >= 0.76 || airRank >= 0.78 || rolloffRank >= 0.78) {
      tags.push('明亮 / 高频延展');
      evidence.push('谱质心、Air 或频谱滚降位置偏高');
    } else if (centroidRank <= 0.24 && airRank <= 0.35) {
      tags.push('暗色 / 低频重心');
      evidence.push('高频延展相对收敛，能量重心偏低');
    } else {
      tags.push('亮度适中');
    }

    if (flatnessRank >= 0.76) {
      tags.push('粗粝 / 噪声感较强');
      evidence.push('谱平坦度高于本曲多数区间');
    } else if (flatnessRank <= 0.28) {
      tags.push('频谱较集中');
      evidence.push('谱平坦度较低，频谱能量更集中');
    } else {
      tags.push('纹理复杂度适中');
    }

    if (fluxRank >= 0.76) {
      tags.push('音色变化活跃');
      evidence.push('频谱通量较高，短时频谱变化明显');
    } else if (fluxRank <= 0.24) {
      tags.push('音色相对稳定');
      evidence.push('频谱通量较低，短时变化较少');
    }

    if (chromaFrames.length >= 3) {
      if (chromaConcentration >= 0.22) {
        tags.push('音高类分布较集中');
        evidence.push('Chroma 音高类能量集中度较高');
      }
      if (chromaStability >= 0.78) {
        tags.push('音高类分布较稳定');
        evidence.push('段内 Chroma 轮廓保持相对稳定');
      } else if (chromaStability <= 0.48) {
        tags.push('音高类分布变化较多');
        evidence.push('段内 Chroma 轮廓随时间变化明显');
      }
    }

    const lowEnd = features.bassRatio >= 0.56 || bassRank >= 0.78;
    const bright = centroidRank >= 0.76 || airRank >= 0.78;
    const noisy = flatnessRank >= 0.76;
    const active = fluxRank >= 0.76;
    let primaryLabel = '均衡型声学纹理';
    if (lowEnd && bright) primaryLabel = '低频主导 · 高频层叠型';
    else if (lowEnd && noisy) primaryLabel = '低频主导 · 粗粝纹理型';
    else if (lowEnd) primaryLabel = '低频主导 · 厚重型';
    else if (bright && noisy) primaryLabel = '明亮 · 高频粗粝型';
    else if (bright) primaryLabel = '明亮 · 高频延展型';
    else if (noisy) primaryLabel = '宽频 · 高噪声纹理型';
    else if (active) primaryLabel = '高动态 · 音色变化型';
    else if (flatnessRank <= 0.28) primaryLabel = '集中 · 相对干净型';

    const onsetEvents = (analysis?.events || []).filter(event =>
      event.type === 'onset_candidate' && event.time >= segment.start && event.time < segment.end
    ).length;
    const localOnsetDensity = duration > 0 ? onsetEvents / duration : 0;
    const trackOnsetDensity = Number(analysis?.onsetDensity) || 0;
    const onsetRelative = trackOnsetDensity > 0 ? localOnsetDensity / trackOnsetDensity : 0;

    const enoughSamples = sampleCount >= 5 && duration >= 5;
    const dataConfidence = clamp((Math.min(sampleCount, 24) / 24) * 0.62 +
      (enoughSamples ? 0.28 : 0.08) + (evidence.length >= 3 ? 0.10 : 0), 0.15, 0.88);
    const confidenceLabel = dataConfidence >= 0.72 ? '较充分' : dataConfidence >= 0.48 ? '一般' : '有限';

    return {
      index: index + 1,
      start: segment.start,
      end: segment.end,
      duration,
      role: segment.label || segment.type || '未分类段落',
      roleType: segment.type || 'unknown',
      primaryLabel,
      tags: tags.slice(0, 4),
      evidence: evidence.slice(0, 5),
      confidence: round(dataConfidence, 2),
      confidenceLabel,
      sampleCount,
      localOnsetDensity: round(localOnsetDensity, 3),
      onsetActivityVsTrack: round(onsetRelative, 2),
      tonalProfile: chromaFrames.length >= 3 ? { available: true, dominantPitchClass, estimatedKey: estimateKey(chromaMean), concentration: round(chromaConcentration, 3), stability: round(chromaStability, 3), note: 'Krumhansl-Schmuckler key-profile hypothesis; not a verified key, chord, or melody transcription.' } : { available: false, note: 'Chroma features unavailable for this segment.' },
      features: Object.fromEntries(Object.entries(features).map(([key, value]) => [key, round(value, 4)])),
      interpretation: enoughSamples
        ? '这是基于本段真实音频帧的声学画像；标签描述音色与频谱特征，不等同于人工确认的子流派。'
        : '本段较短，声学样本有限；画像仅作提示，建议结合试听确认。',
      modelStatus: {
        genreClassifier: 'not_run',
        reason: '当前基础引擎未加载 Discogs-EffNet / MAEST / CLAP 等预训练权重，未输出模型流派概率。',
        missingEvidence: ['key / chord transcription', 'learned audio embedding', 'instrument or stem evidence']
      }
    };
  }

  function analyze(segments, structure, analysis) {
    if (!Array.isArray(segments) || !segments.length) {
      return { version: 'segment-style-1.0', method: 'track-relative acoustic profiling', segments: [], diagnostics: { analyzed: 0 } };
    }

    const allBins = Array.isArray(structure?.bins) ? structure.bins : [];
    const baselines = {};
    const fields = ['energy', 'bassRatio', 'midRatio', 'airRatio', 'centroid', 'flux', 'flatness', 'rolloff'];
    for (const key of fields) baselines[key] = allBins.map(bin => Number(bin[key]) || 0);

    const profiles = segments.map((segment, index) =>
      profileSegment(segment, index, structure, analysis, baselines)
    );

    return {
      version: 'segment-style-1.0',
      method: 'per-segment spectral / energy profiling with track-relative robust ranks',
      segments: profiles,
      diagnostics: {
        analyzed: profiles.length,
        shortSegments: profiles.filter(profile => profile.duration < 5 || profile.sampleCount < 5).length,
        genreClassifier: 'not_run',
        note: 'Descriptive acoustic signatures are not calibrated genre probabilities. Exact microgenre inference requires a licensed and evaluated pretrained embedding/classifier.'
      }
    };
  }

  window.SegmentStyle = { analyze };
})();
