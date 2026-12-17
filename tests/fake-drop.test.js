'use strict';

const assert = require('node:assert/strict');

global.window = {};
require('../src/fake-drop.js');
require('../src/fake-drop-experimental.js');
require('../src/edm-structure.js');
global.localStorage = { getItem(key) { return key === 'music-analyzer.experimental-fake-drop.v1' ? 'true' : null; } };

const baselineDetector = global.window.FakeDrop;
const detector = global.window.FakeDropExperimental;
assert.equal(typeof baselineDetector?.detect, 'function', 'the stable baseline detector should remain available');
const structure = global.window.EDMStructure;
assert.equal(typeof detector?.detect, 'function');
assert.equal(typeof structure?.analyze, 'function');

function createTrack(kind) {
  const duration = 70;
  const frames = [];
  for (let t = 0; t < duration; t += 0.05) {
    let feature = {
      rms: 0.15, low: 0.40, mid: 0.40, high: 0.30,
      sub: 0.20, bass: 0.20, lowMid: 0.20, highMid: 0.20,
      air: 0.10, flux: 0.006
    };

    if (t >= 20 && t < 26) {
      const x = (t - 20) / 6;
      feature = {
        rms: 0.15 + x * 0.33, low: 0.40 + x * 0.15,
        mid: 0.40 + x * 0.15, high: 0.30 + x * 0.30,
        sub: 0.20, bass: 0.22, lowMid: 0.20, highMid: 0.20,
        air: 0.10, flux: 0.012 + x * 0.025
      };
    } else if (kind === 'filtered-fake' && t >= 26 && t < 29) {
      feature = {
        rms: 0.70, low: 0.65, mid: 0.80, high: 0.80,
        sub: 0.08, bass: 0.12, lowMid: 0.25, highMid: 0.60,
        air: 0.50, flux: 0.09
      };
    } else if (kind === 'mini-drop-fake' && t >= 26 && t < 27) {
      feature = {
        rms: 0.83, low: 0.90, mid: 0.58, high: 0.62,
        sub: 0.16, bass: 0.26, lowMid: 0.34, highMid: 0.46,
        air: 0.31, flux: 0.10
      };
    } else if ((kind === 'filtered-fake' || kind === 'plain-break') && t >= 29 && t < 30) {
      feature = {
        rms: kind === 'plain-break' ? 0.05 : 0.03,
        low: 0.15, mid: 0.10, high: 0.10,
        sub: 0.01, bass: 0.02, lowMid: 0.05, highMid: 0.05,
        air: 0.03, flux: 0.002
      };
    } else if (kind === 'mini-drop-fake' && t >= 27 && t < 28) {
      feature = {
        rms: 0.03, low: 0.12, mid: 0.10, high: 0.08,
        sub: 0.01, bass: 0.02, lowMid: 0.04, highMid: 0.04,
        air: 0.02, flux: 0.001
      };
    } else if (kind === 'plain-break' && t >= 26 && t < 29) {
      feature = {
        rms: 0.05, low: 0.15, mid: 0.20, high: 0.10,
        sub: 0.02, bass: 0.03, lowMid: 0.05, highMid: 0.05,
        air: 0.03, flux: 0.002
      };
    } else if (kind === 'mini-drop-fake' && t >= 28 && t < 31) {
      const x = (t - 28) / 3;
      feature = {
        rms: 0.08 + x * 0.38, low: 0.25 + x * 0.40,
        mid: 0.30 + x * 0.10, high: 0.25 + x * 0.12,
        sub: 0.05 + x * 0.25, bass: 0.10 + x * 0.25,
        lowMid: 0.15, highMid: 0.20, air: 0.10, flux: 0.01 + x * 0.02
      };
    } else if (t >= 30 && t < 33 && kind !== 'mini-drop-fake') {
      const x = (t - 30) / 3;
      feature = {
        rms: 0.08 + x * 0.38, low: 0.25 + x * 0.40,
        mid: 0.30 + x * 0.10, high: 0.25 + x * 0.12,
        sub: 0.05 + x * 0.25, bass: 0.10 + x * 0.25,
        lowMid: 0.15, highMid: 0.20, air: 0.10, flux: 0.01 + x * 0.02
      };
    } else if ((kind === 'filtered-fake' || kind === 'plain-break') && t >= 33 && t < 60) {
      feature = {
        rms: 0.85, low: 0.90, mid: 0.35, high: 0.30,
        sub: 0.50, bass: 0.50, lowMid: 0.20, highMid: 0.15,
        air: 0.08, flux: 0.06
      };
    } else if (kind === 'mini-drop-fake' && t >= 31 && t < 60) {
      feature = {
        rms: 0.85, low: 0.90, mid: 0.35, high: 0.30,
        sub: 0.50, bass: 0.50, lowMid: 0.20, highMid: 0.15,
        air: 0.08, flux: 0.06
      };
    } else if (t >= 60) {
      feature = {
        rms: 0.12, low: 0.25, mid: 0.30, high: 0.20,
        sub: 0.05, bass: 0.08, lowMid: 0.20, highMid: 0.10,
        air: 0.05, flux: 0.005
      };
    }
    frames.push({ t, ...feature });
  }
  return { duration, bpm: 150, frames };
}

const filtered = createTrack('filtered-fake');
const filteredEvents = detector.detect(filtered.frames, filtered.duration, filtered.bpm);
assert.equal(filteredEvents.length, 1, 'filtered fakeout should be detected once');
const filteredEvent = filteredEvents[0];
assert.ok(Math.abs(filteredEvent.teaseStart - 26) < 1.0, 'tease should be localized near its actual attack');
assert.ok(Math.abs(filteredEvent.collapseTime - 29) < 0.8, 'pullback should be localized');
assert.ok(Math.abs(filteredEvent.realDropStart - 33) < 1.0, 'real drop should be found after the gap');
assert.equal(filteredEvent.pattern, 'filtered_or_partial_tease_then_gap');

const baseSegments = [{ type: 'build', label: 'Build-up', start: 0, end: 70, confidence: 0.6, features: {} }];
const split = detector.splitSegments(baseSegments, filteredEvents, 70);
assert.ok(split.some(segment => segment.type === 'fake_drop'), 'fake teaser should become its own timeline interval');
assert.ok(split.some(segment => segment.type === 'fakeout_gap'), 'fakeout pullback should become its own timeline interval');
assert.ok(split.some(segment => segment.type === 'drop' && segment.label === 'True Drop after fakeout'), 'real Drop should begin at its own boundary');
assert.equal(split[0].start, 0);
assert.equal(split.at(-1).end, 70);
for (let i = 1; i < split.length; i++) {
  assert.equal(split[i - 1].end, split[i].start, 'fakeout splitting must preserve exact continuity');
}

const mini = createTrack('mini-drop-fake');
const miniEvents = detector.detect(mini.frames, mini.duration, mini.bpm);
assert.equal(miniEvents.length, 1, 'short mini-drop fakeout should also be detected');
assert.ok(['short_mini_drop_then_gap', 'filtered_or_partial_tease_then_gap'].includes(miniEvents[0].pattern),
  'brief high-energy teaser should be classified even when its spectral colour is distinct');

const recurringVariation = createTrack('filtered-fake');
for (const frame of recurringVariation.frames) {
  if (frame.t >= 42 && frame.t < 48) {
    Object.assign(frame, {
      rms: 0.70, low: 0.65, mid: 0.80, high: 0.80,
      sub: 0.08, bass: 0.12, lowMid: 0.25,
      highMid: 0.60, air: 0.50, flux: 0.09
    });
  }
}
const recurringEvents = detector.detect(recurringVariation.frames, recurringVariation.duration, recurringVariation.bpm);
assert.equal(recurringEvents.length, 1,
  'a later recurring variation must not veto a clear teaser-to-real-Drop colour contrast');
assert.ok(recurringEvents[0].features.spectralColourDistance >= 0.16,
  'the primary spectral-colour evidence should remain independently visible');

const textureOnly = createTrack('filtered-fake');
for (const frame of textureOnly.frames) {
  if (frame.t >= 26 && frame.t < 29) {
    Object.assign(frame, {
      rms: 0.83, low: 0.90, mid: 0.35, high: 0.30,
      sub: 0.50, bass: 0.50, lowMid: 0.20, highMid: 0.15,
      air: 0.08, flux: 0.10,
      centroid: 7200, flatness: 0.62, rolloff: 0.92, zcr: 0.18,
      chroma: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    });
    frame.flux = (Math.round((frame.t - 26) / 0.25) % 2 === 0) ? 0.18 : 0.015;
  }
  if (frame.t >= 29 && frame.t < 30) {
    Object.assign(frame, {
      centroid: 500, flatness: 0.01, rolloff: 0.05, zcr: 0.005
    });
  }
  if (frame.t >= 33 && frame.t < 60) {
    Object.assign(frame, {
      centroid: 1500, flatness: 0.04, rolloff: 0.24, zcr: 0.025,
      chroma: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0]
    });
    frame.flux = 0.025;
  }
}
const textureEvents = detector.detect(textureOnly.frames, textureOnly.duration, textureOnly.bpm);
assert.equal(textureEvents.length, 1,
  'spectral texture contrast should detect a fakeout even when band balance is similar');
assert.ok(textureEvents[0].features.spectralTextureDistance > 0.4,
  'centroid, flatness, rolloff and zero-crossing contrast should be recorded');
assert.ok(textureEvents[0].features.harmonicChromaDistance > 0.4,
  'harmonic chroma contrast should be included in the comparison');
assert.ok(textureEvents[0].features.rhythmicActivityDistance > 0,
  'rhythmic activity contrast should be included in the comparison');

const plainBreak = createTrack('plain-break');
assert.equal(detector.detect(plainBreak.frames, plainBreak.duration, plainBreak.bpm).length, 0,
  'ordinary pre-drop break without a preceding drop-like attack must not be called a fakeout');

const separatedBreak = createTrack('filtered-fake');
for (const frame of separatedBreak.frames) {
  if (frame.t >= 30 && frame.t < 45) {
    Object.assign(frame, {
      rms: 0.025, low: 0.08, mid: 0.06, high: 0.05,
      sub: 0.005, bass: 0.01, lowMid: 0.02, highMid: 0.02,
      air: 0.01, flux: 0.001
    });
  }
}
assert.equal(detector.detect(separatedBreak.frames, separatedBreak.duration, separatedBreak.bpm).length, 0,
  'a fake-like hit followed by a long breakdown must not be linked to a later Drop');

async function runStructureIntegrationTests(){
const structureResult = await structure.analyze(filtered);
assert.equal(structureResult.diagnostics.continuous, true);
assert.equal(structureResult.fakeDrops.length, 1);
assert.ok(structureResult.segments.some(segment => segment.type === 'fake_drop'));
assert.ok(structureResult.segments.some(segment => segment.type === 'fakeout_gap'));
assert.ok(structureResult.boundaries.some(boundary => boundary.type === 'real_drop_after_fakeout'));

const chainedFakeoutSegments = detector.splitSegments(
  [{ start: 0, end: 50, type: 'build', label: 'Build-up', confidence: 0.6, evidence: [] }],
  [
    { teaseStart: 10, collapseTime: 12, realDropStart: 30, confidence: 0.7, pattern: 'first' },
    { teaseStart: 20, collapseTime: 22, realDropStart: 30, confidence: 0.75, pattern: 'second' }
  ],
  50
);
assert.ok(chainedFakeoutSegments.some(s => s.start === 10 && s.end === 12 && s.type === 'fake_drop'),
  'the first teaser must remain a Fake Drop');
assert.ok(chainedFakeoutSegments.some(s => s.start === 20 && s.end === 22 && s.type === 'fake_drop'),
  'a later teaser must not be swallowed by the earlier event pullback');
assert.ok(chainedFakeoutSegments.some(s => s.start === 12 && s.end === 20 && s.type === 'fakeout_gap'),
  'the interval between two teasers should remain a pullback');

console.log('Fake-drop regression tests passed');
console.log(JSON.stringify({
  filteredFakeout: {
    teaseStart: filteredEvent.teaseStart,
    collapseTime: filteredEvent.collapseTime,
    realDropStart: filteredEvent.realDropStart,
    confidence: filteredEvent.confidence
  },
  miniDropPattern: miniEvents[0]?.pattern,
  falsePositiveBreakEvents: 0,
  splitSections: split.map(segment => ({ type: segment.type, start: segment.start, end: segment.end }))
}, null, 2));
}
runStructureIntegrationTests().catch(error=>{console.error(error);process.exitCode=1});
