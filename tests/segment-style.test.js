'use strict';

const assert = require('node:assert/strict');

global.window = {};
require('../src/segment-style.js');
const engine = global.window.SegmentStyle;
assert.equal(typeof engine?.analyze, 'function');

const bins = [];
for (let i = 0; i < 30; i++) {
  const dark = i >= 10 && i < 20;
  bins.push({
    t: i,
    rms: dark ? 0.72 : 0.22,
    energy: dark ? 2.9 : 1.6,
    bassRatio: dark ? 0.78 : 0.28,
    subBass: dark ? 0.70 : 0.20,
    bass: dark ? 0.42 : 0.16,
    lowMid: dark ? 0.12 : 0.22,
    midFine: 0.28,
    midRatio: dark ? 0.30 : 0.48,
    highMid: dark ? 0.06 : 0.24,
    air: dark ? 0.02 : 0.19,
    airRatio: dark ? 0.08 : 0.40,
    centroid: dark ? 950 : 3200,
    flux: dark ? 0.025 : 0.008,
    flatness: dark ? 0.18 : 0.06,
    rolloff: dark ? 0.22 : 0.58,
    zcr: dark ? 0.03 : 0.08
  });
}

const kkMajor = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const kkMinor = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const rotate = (profile, tonic) => Array.from({ length: 12 }, (_, pc) => profile[(pc - tonic + 12) % 12]);

const segments = [
  { type: 'build', label: 'Build-up candidate', start: 0, end: 10, features: {} },
  { type: 'drop', label: 'Drop candidate', start: 10, end: 20, features: {} },
  { type: 'break', label: 'Breakdown candidate', start: 20, end: 30, features: {} }
];
const analysis = {
  duration: 30,
  onsetDensity: 2,
  events: [
    { type: 'onset_candidate', time: 1 },
    { type: 'onset_candidate', time: 3 },
    { type: 'onset_candidate', time: 11 },
    { type: 'onset_candidate', time: 13 },
    { type: 'onset_candidate', time: 15 }
  ],
  frames: Array.from({ length: 30 }, (_, i) => ({
    t: i + 0.1,
    chroma: i < 10 ? kkMajor : i < 20 ? rotate(kkMajor, 7) : kkMinor
  }))
};
const result = engine.analyze(segments, { bins }, analysis);
assert.equal(result.segments.length, 3);
assert.equal(result.segments[1].roleType, 'drop');
assert.match(result.segments[1].primaryLabel, /低频主导/);
assert.ok(result.segments[1].tags.includes('低频占比突出'));
assert.ok(result.segments[1].features.bassRatio > result.segments[0].features.bassRatio);
assert.ok(result.segments.every(item => item.features.relativeEnergy >= 0 && item.features.relativeEnergy <= 1));
assert.equal(result.segments[0].tonalProfile.available, true, 'Chroma availability should be explicit');
assert.equal(result.segments[0].tonalProfile.dominantPitchClass, 'C');
assert.equal(result.segments[1].tonalProfile.dominantPitchClass, 'G');
assert.equal(result.segments[0].tonalProfile.estimatedKey.label, 'C Major');
assert.equal(result.segments[1].tonalProfile.estimatedKey.label, 'G Major');
assert.equal(result.segments[2].tonalProfile.estimatedKey.label, 'C Minor');
assert.equal(result.diagnostics.genreClassifier, 'not_run');
assert.ok(result.segments.every(item => item.confidence >= 0 && item.confidence <= 1));

const short = engine.analyze(
  [{ type: 'main', label: 'Short event', start: 0, end: 2 }],
  { bins: bins.slice(0, 2) },
  { duration: 2, events: [] }
);
assert.equal(short.segments[0].confidenceLabel, '有限');
assert.match(short.segments[0].interpretation, /较短/);

console.log('Segment style tests passed');
console.log(JSON.stringify({
  profiles: result.segments.map(item => ({
    role: item.role,
    style: item.primaryLabel,
    tags: item.tags
  })),
  shortSegmentConfidence: short.segments[0].confidenceLabel
}, null, 2));
