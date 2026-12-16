'use strict';
const assert = require('node:assert/strict');
global.window = {};
require('../src/drop-evolution.js');
const engine = global.window.DropEvolution;

function makeFrames(duration, featureAt) {
  const frames = [];
  for (let t = 0; t < duration; t += 0.05) frames.push({ t, ...featureAt(t) });
  return frames;
}
function profile(rms, low, flux = 0.02) {
  const v = Math.sqrt(Math.max(0.01, low));
  return { rms, sub: v * 0.65, bass: v * 0.65, lowMid: 0.18, mid: 0.30,
    highMid: 0.16, air: 0.10, flux, centroid: 1800 };
}

const gradual = makeFrames(90, t => {
  if (t < 20) return profile(0.18, 0.12);
  if (t < 30) { const x = (t - 20) / 10; return profile(0.18 + 0.35 * x, 0.12 + 0.62 * x, 0.02 + 0.03 * x); }
  if (t < 55) return profile(0.62, 0.78, 0.05);
  return profile(0.18, 0.12, 0.02);
});
const gradualResult = engine.analyze(gradual, 90, 150);
assert.equal(gradualResult.entries.length, 1, 'one gradual ramp must not fragment into multiple Drop entries');
assert.ok(Math.abs(gradualResult.entries[0].time - 20) < 3, 'gradual entry should be localized near ramp onset');
assert.equal(gradualResult.fakeouts.length, 0, 'a clean gradual entry must not invent fakeouts');

const chained = makeFrames(80, t => {
  if (t >= 8 && t < 10) return profile(0.75, 0.75, 0.12);
  if (t >= 10 && t < 13) return profile(0.12, 0.08, 0.01);
  if (t >= 15 && t < 17) return profile(0.68, 0.70, 0.11);
  if (t >= 17 && t < 20) return profile(0.10, 0.07, 0.01);
  if (t >= 24 && t < 34) { const x = (t - 24) / 10; return profile(0.16 + 0.36 * x, 0.10 + 0.65 * x, 0.02 + 0.03 * x); }
  if (t >= 34 && t < 55) return profile(0.58, 0.76, 0.05);
  return profile(0.18, 0.12, 0.02);
});
const chainResult = engine.analyze(chained, 80, 150);
assert.equal(chainResult.entries.length, 1, 'the final gradual release should be represented once');
assert.equal(chainResult.fakeouts.length, 2, 'two independent teaser/pullback gestures should be retained');
assert.ok(Math.abs(chainResult.fakeouts[0].teaseStart - 8) < 1, 'first fakeout should be localized');
assert.ok(Math.abs(chainResult.fakeouts[1].teaseStart - 15) < 1, 'second fakeout should remain distinct');
assert.ok(chainResult.fakeouts.every(x => Math.abs(x.realDropStart - chainResult.entries[0].time) < 1e-6),
  'multiple fakeouts may converge on one later true Drop');

const base = [{ start: 0, end: 80, type: 'main', label: 'Main', confidence: 0.5, evidence: [] }];
const refined = engine.refineSegments(base, chainResult, 80);
assert.equal(refined[0].start, 0);
assert.equal(refined.at(-1).end, 80);
for (let i = 1; i < refined.length; i++) assert.equal(refined[i - 1].end, refined[i].start);
assert.ok(refined.some(x => x.type === 'fake_drop'));
assert.ok(refined.some(x => x.type === 'fakeout_gap'));
assert.ok(refined.some(x => x.type === 'drop'));

const laterBreak = [
  { start: 0, end: 40, type: 'main', label: 'Main', confidence: 0.5, evidence: [] },
  { start: 40, end: 60, type: 'break', label: 'Later breakdown', confidence: 0.6, evidence: [] },
  { start: 60, end: 80, type: 'build', label: 'Later build', confidence: 0.6, evidence: [] }
];
const protectedLaterSections = engine.refineSegments(laterBreak, chainResult, 80);
assert.ok(protectedLaterSections.some(x => x.type === 'break' && x.label === 'Later breakdown'),
  'a previous Drop entry must not relabel later breakdown sections as Drop');
assert.ok(protectedLaterSections.some(x => x.type === 'build' && x.label === 'Later build'),
  'a previous Drop entry must not relabel a later Build-up as Drop');

const abrupt = makeFrames(60, t => t < 20 ? profile(0.15, 0.10) : profile(0.72, 0.82, 0.08));
assert.ok(engine.analyze(abrupt, 60, 150).entries.every(x => x.type !== 'gradual_drop_entry_candidate'),
  'a single abrupt step must not be mislabeled as a gradual transition');

const transientOnly = makeFrames(50, t => {
  if (t >= 12 && t < 13) return profile(0.78, 0.80, 0.14);
  return profile(0.16, 0.12, 0.02);
});
assert.equal(engine.analyze(transientOnly, 50, 150).fakeouts.length, 0,
  'a transient without a later sustained Drop must not be promoted to a fakeout sequence');

const abruptChain = makeFrames(80, t => {
  if (t >= 10 && t < 12) return profile(0.76, 0.78, 0.12);
  if (t >= 12 && t < 15) return profile(0.11, 0.07, 0.01);
  if (t >= 17 && t < 19) return profile(0.70, 0.72, 0.11);
  if (t >= 19 && t < 22) return profile(0.10, 0.06, 0.01);
  if (t >= 24 && t < 56) return profile(0.78, 0.82, 0.06);
  return profile(0.16, 0.12, 0.02);
});
const abruptResult = engine.analyze(abruptChain, 80, 150);
assert.equal(abruptResult.entries.length, 1, 'one sustained abrupt Drop should create one entry');
assert.equal(abruptResult.entries[0].type, 'sustained_drop_entry_candidate');
assert.equal(abruptResult.fakeouts.length, 2, 'multiple fakeouts should link to the same abrupt Drop');
assert.ok(Math.abs(abruptResult.entries[0].time - 24) < 1.5);

const rapidFakeouts = makeFrames(60, t => {
  if (t >= 10 && t < 11) return profile(0.76, 0.78, 0.12);
  if (t >= 11 && t < 13) return profile(0.10, 0.07, 0.01);
  if (t >= 13 && t < 14) return profile(0.70, 0.72, 0.11);
  if (t >= 14 && t < 17) return profile(0.10, 0.06, 0.01);
  if (t >= 24 && t < 50) return profile(0.78, 0.82, 0.06);
  return profile(0.16, 0.12, 0.02);
});
const rapidResult = engine.analyze(rapidFakeouts, 60, 150);
assert.equal(rapidResult.fakeouts.length, 2, 'rapid but separate fakeouts must not be merged into one long gesture');
assert.ok(rapidResult.fakeouts[1].teaseStart - rapidResult.fakeouts[0].teaseStart >= 2);

const repeatedEntries = engine.refineSegments(
  [{ start: 0, end: 80, type: 'main', label: 'Main', confidence: 0.5, evidence: [] }],
  { entries: [
    { time: 20, type: 'sustained_drop_entry_candidate', confidence: 0.66, evidence: ['first sustained return'] },
    { time: 48, type: 'gradual_drop_entry_candidate', confidence: 0.78, evidence: ['later gradual return'] }
  ], fakeouts: [] },
  80
);
const firstDropPart = repeatedEntries.find(x => x.start === 20);
const laterDropPart = repeatedEntries.find(x => x.start === 48);
assert.ok(firstDropPart && laterDropPart, 'each entry in one long macro segment must create its own boundary');
assert.equal(firstDropPart.dropEntryTime, 20, 'the first Drop interval must retain its own entry evidence');
assert.equal(laterDropPart.dropEntryTime, 48, 'the later Drop interval must use the latest entry, not the strongest earlier one');

const separatedSustainedRuns = makeFrames(70, t => {
  if (t >= 10 && t < 16) return profile(0.74, 0.78, 0.08);
  if (t >= 18 && t < 48) return profile(0.78, 0.82, 0.06);
  return profile(0.13, 0.09, 0.01);
});
const separatedRunsResult = engine.analyze(separatedSustainedRuns, 70, 150);
assert.ok(separatedRunsResult.entries.length >= 2,
  'a multi-second pullback must split two sustained low-end runs instead of bridging them into one Drop');

console.log('Drop-evolution regression tests passed');
console.log(JSON.stringify({
  gradualEntry: gradualResult.entries.map(x => ({ time: x.time, confidence: x.confidence })),
  fakeoutSequence: chainResult.fakeouts.map(x => ({ tease: x.teaseStart, collapse: x.collapseTime, trueDrop: x.realDropStart })),
  refinedSegmentTypes: [...new Set(refined.map(x => x.type))],
  repeatedDropEntries: repeatedEntries.map(x => ({ start: x.start, entryTime: x.dropEntryTime }))
}, null, 2));
