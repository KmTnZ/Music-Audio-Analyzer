'use strict';

const assert = require('node:assert/strict');

global.window = {};
require('../src/drop-evolution.js');
require('../src/edm-structure.js');
const engine = global.window.EDMStructure;
assert.equal(typeof engine?.analyze, 'function', 'structure engine should expose analyze()');

function makeAnalysis(duration, featureAt, bpm = 150) {
  const frames = [];
  for (let t = 0; t < duration; t += 0.05) {
    frames.push({ t, ...featureAt(t) });
  }
  return { duration, bpm, frames };
}

const flat = makeAnalysis(180, () => ({
  rms: 0.24, low: 0.68, mid: 0.48, high: 0.22,
  sub: 0.32, bass: 0.36, lowMid: 0.12, highMid: 0.13, air: 0.07,
  centroid: 1800, flux: 0.012, flatness: 0.08, rolloff: 0.27, zcr: 0.04
}));

const phases = [
  { rms: 0.13, low: 0.27, mid: 0.43, high: 0.37, sub: 0.10, bass: 0.17, lowMid: 0.20, highMid: 0.30, air: 0.23, centroid: 3400, flux: 0.018, flatness: 0.20, rolloff: 0.55, zcr: 0.08 },
  { rms: 0.20, low: 0.40, mid: 0.54, high: 0.39, sub: 0.18, bass: 0.25, lowMid: 0.23, highMid: 0.25, air: 0.09, centroid: 2600, flux: 0.028, flatness: 0.14, rolloff: 0.42, zcr: 0.07 },
  { rms: 0.82, low: 0.88, mid: 0.55, high: 0.42, sub: 0.42, bass: 0.36, lowMid: 0.13, highMid: 0.07, air: 0.02, centroid: 1250, flux: 0.045, flatness: 0.11, rolloff: 0.25, zcr: 0.04 },
  { rms: 0.16, low: 0.22, mid: 0.39, high: 0.27, sub: 0.06, bass: 0.14, lowMid: 0.20, highMid: 0.18, air: 0.12, centroid: 2100, flux: 0.014, flatness: 0.09, rolloff: 0.32, zcr: 0.03 },
  { rms: 0.26, low: 0.45, mid: 0.61, high: 0.42, sub: 0.20, bass: 0.29, lowMid: 0.22, highMid: 0.20, air: 0.09, centroid: 2500, flux: 0.034, flatness: 0.16, rolloff: 0.44, zcr: 0.06 },
  { rms: 0.88, low: 0.90, mid: 0.57, high: 0.46, sub: 0.45, bass: 0.34, lowMid: 0.12, highMid: 0.06, air: 0.03, centroid: 1300, flux: 0.049, flatness: 0.12, rolloff: 0.26, zcr: 0.045 }
];

const edm = makeAnalysis(240, t => {
  const index = t < 27 ? 0 : t < 65 ? 1 : t < 105 ? 2 : t < 145 ? 3 : t < 185 ? 4 : 5;
  const feature = { ...phases[index] };
  if (index === 1) feature.rms += ((t - 27) / 38) * 0.55;
  if (index === 4) feature.rms += ((t - 145) / 40) * 0.55;
  return feature;
});

function verifyCoverage(result, duration) {
  assert.equal(result.diagnostics.continuous, true, 'diagnostics should confirm continuous coverage');
  assert.equal(result.segments.length > 0, true, 'at least one segment should be returned');
  assert.ok(Math.abs(result.segments[0].start) < 1e-8, 'first segment must start at zero');
  assert.ok(Math.abs(result.segments.at(-1).end - duration) < 1e-8, 'last segment must end at duration');
  for (let i = 0; i < result.segments.length; i++) {
    const segment = result.segments[i];
    assert.ok(segment.end > segment.start, 'segments must have positive duration');
    if (i > 0) {
      assert.equal(result.segments[i - 1].end, segment.start, 'adjacent intervals must meet exactly');
    }
  }
  assert.ok(Math.abs(result.diagnostics.coverage - duration) < 1e-3, 'coverage sum should equal duration');
}

const flatResult = engine.analyze(flat);
verifyCoverage(flatResult, flat.duration);
assert.equal(flatResult.segments.length, 1, 'stable audio should not be fragmented by synthetic grid cuts');
assert.equal(flatResult.boundaries.length, 0, 'stable audio should not receive artificial boundaries');

const edmResult = engine.analyze(edm);
verifyCoverage(edmResult, edm.duration);

const abruptDropTrack = makeAnalysis(80, t => t < 24
  ? { rms: 0.12, low: 0.16, mid: 0.28, high: 0.18, sub: 0.015, bass: 0.025, lowMid: 0.12, highMid: 0.12, air: 0.05, centroid: 2400, flux: 0.008, flatness: 0.06, rolloff: 0.20, zcr: 0.02 }
  : { rms: 0.78, low: 0.86, mid: 0.42, high: 0.30, sub: 0.42, bass: 0.38, lowMid: 0.12, highMid: 0.10, air: 0.04, centroid: 1400, flux: 0.045, flatness: 0.08, rolloff: 0.24, zcr: 0.025 });
const abruptDropResult = engine.analyze(abruptDropTrack);
assert.ok(abruptDropResult.dropEvolution.entries.some(x => x.type === 'sustained_drop_entry_candidate'),
  'the integration should expose a sustained abrupt Drop entry');
assert.ok(abruptDropResult.boundaries.some(x => x.type === 'sustained_drop_entry'),
  'abrupt entries must not be mislabeled as gradual boundaries');
assert.ok(!abruptDropResult.boundaries.some(x => x.type === 'gradual_drop_entry'),
  'an abrupt sustained entry must not emit a gradual-entry boundary');

assert.ok(edmResult.segments.length >= 4, 'changing EDM arrangement should produce multiple sections');
assert.ok(edmResult.segments.some(s => s.type === 'drop'), 'bass-led high-energy sections should be identified as Drop candidates');
assert.ok(edmResult.segments.some(s => s.type === 'break'), 'low-energy sections should be identified as Breakdown candidates');
assert.ok(edmResult.segments.filter(s => s.type === 'build').length >= 2, 'sustained ramps should be identified as Build-up candidates');
assert.ok(edmResult.segments.filter(s => s.type === 'drop').length >= 2, 'repeated bass-led peaks should remain separate Drop candidates');
assert.ok(edmResult.dropEvolution && Array.isArray(edmResult.dropEvolution.entries),
  'the integrated structure result should expose gradual and sustained Drop entry evidence');
assert.equal(edmResult.diagnostics.gradualDropEntryCount,
  edmResult.dropEvolution.entries.filter(x => x.type === 'gradual_drop_entry_candidate').length,
  'gradual-entry diagnostics should count only gradual candidates');
assert.equal(edmResult.diagnostics.sustainedDropEntryCount,
  edmResult.dropEvolution.entries.filter(x => x.type === 'sustained_drop_entry_candidate').length,
  'sustained-entry diagnostics should count only abrupt sustained candidates');

const legacy = makeAnalysis(90, t => ({
  rms: t < 30 ? 0.15 : t < 60 ? 0.75 : 0.2,
  low: t < 30 ? 0.25 : 0.82, mid: 0.45, high: 0.35,
  centroid: 2200, flux: t > 30 && t < 60 ? 0.04 : 0.01
}));
verifyCoverage(engine.analyze(legacy), legacy.duration);

const originalFakeDrop = global.window.FakeDrop;
global.window.FakeDrop = {
  detect() { throw new Error('synthetic Fake Drop failure'); },
  splitSegments(segments) { return segments; }
};
const guardedResult = engine.analyze(edm);
verifyCoverage(guardedResult, edm.duration);
assert.ok(guardedResult.segments.length > 0,
  'a Fake Drop detector error must not erase the full-track segmentation');
assert.match(guardedResult.diagnostics.fakeDropError, /synthetic Fake Drop failure/,
  'the optional refinement failure should remain diagnosable');
global.window.FakeDrop = originalFakeDrop;

// Experimental Fake Drop must require both the developer mode and its own opt-in.
const originalLocalStorage = global.localStorage;
const originalExperimentalDetector = global.window.FakeDropExperimental;
let baseDetectorCalls = 0, experimentalDetectorCalls = 0;
global.window.FakeDrop = {
  detect() { baseDetectorCalls++; return []; },
  splitSegments(segments) { return segments; }
};
global.window.FakeDropExperimental = {
  detect() { experimentalDetectorCalls++; return []; },
  splitSegments(segments) { return segments; }
};
const storedSettings = new Map([
  ['music-analyzer.developer-mode.v1', 'false'],
  ['music-analyzer.experimental-fake-drop.v1', 'true']
]);
global.localStorage = { getItem(key) { return storedSettings.get(key) ?? null; } };
engine.analyze(flat);
assert.equal(baseDetectorCalls, 1, 'experimental Fake Drop must stay off when developer mode is disabled');
assert.equal(experimentalDetectorCalls, 0, 'the experimental detector must not run outside developer mode');
storedSettings.set('music-analyzer.developer-mode.v1', 'true');
engine.analyze(flat);
assert.equal(experimentalDetectorCalls, 1, 'experimental Fake Drop should run after both switches are enabled');
global.localStorage = originalLocalStorage;
global.window.FakeDropExperimental = originalExperimentalDetector;
global.window.FakeDrop = originalFakeDrop;

console.log('EDM structure tests passed');
console.log(JSON.stringify({
  flatSegments: flatResult.segments.length,
  edmSegments: edmResult.segments.length,
  edmTypes: edmResult.segments.map(s => s.type),
  edmCoverage: edmResult.diagnostics.coverage,
  edmDuration: edmResult.diagnostics.duration
}, null, 2));
