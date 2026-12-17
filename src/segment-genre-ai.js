(() => {
  'use strict';

  const MAX_CLIP_SECONDS = 180;
  const SAMPLE_RATE = 16000;
  const GENRE_GUIDANCE = [
    'Electronic / Dance',
    'Bass Music',
    'Dubstep',
    'Riddim',
    'Brostep',
    'Melodic Dubstep',
    'Color Bass',
    'Tearout',
    'Future Bass',
    'Drum & Bass',
    'Jungle',
    'UK Garage / 2-Step',
    'Bass House',
    'Electro House',
    'Progressive House',
    'Tech House',
    'Trance',
    'Hardstyle',
    'Hardcore',
    'Trap / EDM Trap',
    'Glitch Hop',
    'Midtempo Bass',
    'Ambient / Downtempo',
    'Other',
    'Unknown / insufficient evidence'
  ];

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function normalizeEndpoint(value) {
    const raw = String(value || '').trim();
    if (!raw) throw new Error('请填写 MOSS-Music 推理服务地址');
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('服务地址必须使用 HTTP 或 HTTPS');
    if (url.pathname === '/' || !url.pathname) url.pathname = '/v1/chat/completions';
    return url.toString();
  }

  async function encodeWav(buffer, start, end) {
    const sourceRate = buffer.sampleRate;
    const first = clamp(Math.floor(start * sourceRate), 0, buffer.length);
    const last = clamp(Math.ceil(end * sourceRate), first, buffer.length);
    const sourceLength = last - first;
    if (!sourceLength) throw new Error('片段没有可提取的音频样本');
    const duration = sourceLength / sourceRate;
    if (duration > MAX_CLIP_SECONDS) {
      throw new Error('该片段长达 ' + duration.toFixed(1) + ' 秒，超过单次模型请求上限 ' + MAX_CLIP_SECONDS + ' 秒。当前不会擅自二次切分，以免改变原分段语义。');
    }

    const channelData = Array.from({ length: buffer.numberOfChannels || 1 }, (_, index) => buffer.getChannelData(index));
    const outputLength = Math.max(1, Math.floor(duration * SAMPLE_RATE));
    let samples;

    // Prefer the browser's offline audio resampler: unlike linear interpolation,
    // it applies proper sample-rate conversion filtering before reducing to 16 kHz.
    if (typeof OfflineAudioContext !== 'undefined') {
      const offline = new OfflineAudioContext(1, outputLength, SAMPLE_RATE);
      const mono = offline.createBuffer(1, sourceLength, sourceRate);
      const monoData = mono.getChannelData(0);
      for (let i = 0; i < sourceLength; i++) {
        let sum = 0;
        for (const channel of channelData) sum += channel[first + i] || 0;
        monoData[i] = sum / channelData.length;
      }
      const source = offline.createBufferSource();
      source.buffer = mono;
      source.connect(offline.destination);
      source.start(0);
      const rendered = await offline.startRendering();
      samples = rendered.getChannelData(0);
    } else {
      // Compatibility fallback for browsers without OfflineAudioContext.
      samples = new Float32Array(outputLength);
      for (let i = 0; i < outputLength; i++) {
        const position = i * sourceRate / SAMPLE_RATE;
        const left = Math.min(sourceLength - 1, Math.floor(position));
        const right = Math.min(sourceLength - 1, left + 1);
        const fraction = position - left;
        let sum = 0;
        for (const channel of channelData) {
          const x = channel[first + left] || 0;
          const y = channel[first + right] || 0;
          sum += x + (y - x) * fraction;
        }
        samples[i] = sum / channelData.length;
      }
    }

    const pcm = new Int16Array(outputLength);
    for (let i = 0; i < outputLength; i++) {
      const sample = clamp(samples[i] || 0, -1, 1);
      pcm[i] = Math.round(sample * (sample < 0 ? 32768 : 32767));
    }

    const wav = new ArrayBuffer(44 + pcm.length * 2);
    const view = new DataView(wav);
    const write = (offset, text) => { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)); };
    write(0, 'RIFF');
    view.setUint32(4, 36 + pcm.length * 2, true);
    write(8, 'WAVE');
    write(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, SAMPLE_RATE, true);
    view.setUint32(28, SAMPLE_RATE * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    write(36, 'data');
    view.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) view.setInt16(44 + i * 2, pcm[i], true);
    return new Blob([wav], { type: 'audio/wav' });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error('无法读取片段音频'));
      reader.readAsDataURL(blob);
    });
  }

  function parseModelResult(content) {
    const text = String(content || '').trim();
    const cleaned = text.replace(/^\`\`\`(?:json)?\s*/i, '').replace(/\s*\`\`\`$/, '');
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) {
      return {
        primaryGenre: 'Unknown / unstructured response',
        secondaryGenres: [],
        soundCharacteristics: [],
        description: text,
        evidence: [],
        uncertainty: '模型未按要求返回 JSON；原始回答已保留。',
        modelConfidence: null,
        needsReview: true,
        raw: text
      };
    }
    let data;
    try { data = JSON.parse(cleaned.slice(start, end + 1)); }
    catch (_) { throw new Error('模型返回了无法解析的 JSON：' + text.slice(0, 220)); }
    const confidence = data.model_confidence == null ? NaN : Number(data.model_confidence);
    return {
      primaryGenre: String(data.primary_genre || 'Unknown / insufficient evidence').slice(0, 100),
      secondaryGenres: Array.isArray(data.secondary_genres) ? data.secondary_genres.map(String).slice(0, 6) : [],
      soundCharacteristics: Array.isArray(data.sound_characteristics) ? data.sound_characteristics.map(String).slice(0, 8) : [],
      description: String(data.description || '').slice(0, 1600),
      evidence: Array.isArray(data.evidence) ? data.evidence.map(String).slice(0, 8) : [],
      uncertainty: String(data.uncertainty || '').slice(0, 800),
      modelConfidence: Number.isFinite(confidence) ? clamp(confidence, 0, 1) : null,
      needsReview: data.needs_review !== false,
      raw: text
    };
  }

  async function classifyOne({ buffer, segment, index, endpoint, apiKey, model, signal }) {
    const clip = await encodeWav(buffer, Number(segment.start), Number(segment.end));
    const audioDataUrl = await blobToDataUrl(clip);\n    const audioBase64 = audioDataUrl.slice(audioDataUrl.indexOf(',') + 1);
    const prompt = [
      'You are an expert electronic music listening analyst. Classify ONLY the supplied audio clip, not the whole song.',
      'The clip is an already extracted segment from an existing music analysis system. Do not predict, revise, or infer its boundaries.',
      'Identify the most defensible broad genre and, only when supported by audible evidence, a more specific electronic subgenre.',
      'Distinguish genre from sound design descriptors. A heavy bass sound alone does not prove Riddim, Tearout, Brostep, or Color Bass.',
      'Use Unknown / insufficient evidence rather than guessing when the clip is too short, transitional, ambiguous, or lacks defining cues.',
      'You may consider these genre concepts, but do not force a match: ' + GENRE_GUIDANCE.join('; ') + '.',
      'Return ONLY one valid JSON object with this exact schema:',
      '{"primary_genre":"string","secondary_genres":["string"],"sound_characteristics":["string"],"description":"short evidence-grounded explanation","evidence":["audible cue"],"uncertainty":"what cannot be established","model_confidence":0.0,"needs_review":true}',
      'model_confidence is your own subjective confidence, NOT a calibrated probability. Do not claim benchmark calibration.',
      'Segment index: ' + (index + 1) + '. Segment duration: ' + (Number(segment.end) - Number(segment.start)).toFixed(2) + ' seconds.'
    ].join('\n');

    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = 'Bearer ' + apiKey;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify({
        model: model || 'default',
        messages: [{
          role: 'user',
          content: [
            { type: 'input_audio', input_audio: { data: audioBase64, format: 'wav' } },
            { type: 'text', text: prompt }
          ]
        }],
        max_tokens: 700,
        temperature: 0.1,
        separate_reasoning: true
      })
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      throw new Error('模型服务返回 HTTP ' + response.status + (detail ? '：' + detail : ''));
    }
    const payload = await response.json();
    const message = payload?.choices?.[0]?.message;
    if (!message) throw new Error('模型服务没有返回 choices[0].message');
    return parseModelResult(message.content || message.reasoning_content || '');
  }

  async function analyze({ buffer, segments, endpoint, apiKey, model, onProgress }) {
    if (!buffer || !Array.isArray(segments) || !segments.length) throw new Error('缺少已解码音频或有效分段');
    const url = normalizeEndpoint(endpoint);
    const results = [];
    for (let index = 0; index < segments.length; index++) {
      const segment = segments[index];
      if (!Number.isFinite(Number(segment.start)) || !Number.isFinite(Number(segment.end)) ||
          Number(segment.start) < 0 || Number(segment.end) <= Number(segment.start) ||
          Number(segment.end) > buffer.duration + 0.05) {
        results.push({ index: index + 1, status: 'skipped', error: '分段时间范围无效', start: segment.start, end: segment.end });
        continue;
      }
      onProgress?.({ index, total: segments.length, status: 'running', segment });
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 180000);
      try {
        const result = await classifyOne({
          buffer, segment, index, endpoint: url, apiKey, model, signal: controller.signal
        });
        results.push({
          index: index + 1, start: segment.start, end: segment.end,
          status: 'complete', provider: 'MOSS-Music via SGLang OpenAI-compatible API',
          model: model || 'default', analyzedAt: new Date().toISOString(), ...result
        });
      } catch (error) {
        results.push({
          index: index + 1, start: segment.start, end: segment.end,
          status: 'error',
          error: error.name === 'AbortError' ? '模型请求超时（180 秒）' : error.message
        });
      } finally {
        clearTimeout(timeout);
      }
      onProgress?.({ index, total: segments.length, status: 'finished', segment, result: results[results.length - 1] });
    }
    return {
      version: 'segment-genre-ai-1.0',
      provider: 'MOSS-Music via SGLang',
      model: model || 'default',
      endpoint: url,
      generatedAt: new Date().toISOString(),
      results,
      diagnostics: {
        total: segments.length,
        completed: results.filter(item => item.status === 'complete').length,
        failed: results.filter(item => item.status === 'error').length,
        skipped: results.filter(item => item.status === 'skipped').length,
        note: '模型自报 confidence 未经校准；模型结果是辅助判断，不会改变原始分段边界。'
      }
    };
  }

  window.SegmentGenreAI = { analyze, encodeWav, normalizeEndpoint };
})();