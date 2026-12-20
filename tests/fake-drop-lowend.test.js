'use strict';

const assert = require('node:assert/strict');

global.window = {};
let selectedMode = 'legacy';
global.localStorage = {
  getItem(key) {
    if (key === 'music-analyzer.fake-drop-mode.v1') return selectedMode;
    if (key === 'music-analyzer.developer-mode.v1') return 'false';
    if (key === 'music-analyzer.experimental-fake-drop.v1') return 'false';
    return null;
  }
};

require('../src/fake-drop.js');
require('../src/fake-drop-experimental.js');
require('../src/fake-drop-lowend.js');
require('../src/drop-evolution.js');
require('../src/edm-structure.js');

const detector = global.window.FakeDropLowEnd;
const structure = global.window.EDMStructure;
assert.equal(typeof detector?.detect, 'function');
assert.equal(typeof detector?.splitSegments, 'function');

function makeTrack(buildCue = 'energy', teaseKind = 'quiet', includeTrueDrop = true) {
  const duration = 72;
  const frames = [];
  for (let t = 0; t < duration; t += 0.05) {
    let f = {
      rms: 0.16, low: 0.34, mid: 0.30, high: 0.18,
      sub: 0.12, bass: 0.18, lowMid: 0.18, highMid: 0.12, air: 0.05,
      centroid: 1600, flux: 0.008
    };

    if (t >= 20 && t < 26) {
      const x = (t - 20) / 6;
      f = {
        rms: buildCue === 'energy' ? 0.18 + x * 0.34 : 0.20,
        low: 0.34, mid: 0.34, high: 0.20,
        sub: 0.12, bass: 0.18, lowMid: 0.18, highMid: 0.12, air: 0.05,
        centroid: buildCue === 'pitch-up' ? 1200 + x * 3300 :
          buildCue === 'pitch-down' ? 4500 - x * 3300 : 1600,
        flux: buildCue === 'pulse' ? 0.006 + x * 0.070 : 0.008
      };
    } else if (t >= 26 && t < 29) {
      if (teaseKind === 'thin-low-end') {
        f = {
          rms: 0.74, low: 0.24, mid: 0.36, high: 0.22,
          sub: 0.035, bass: 0.070, lowMid: 0.18, highMid: 0.16, air: 0.06,
          centroid: 2300, flux: 0.010
        };
      } else {
        f = {
          rms: 0.25, low: 0.32, mid: 0.28, high: 0.16,
          sub: 0.08, bass: 0.13, lowMid: 0.17, highMid: 0.10, air: 0.04,
          centroid: 1700, flux: 0.006
        };
      }
    } else if (t >= 29 && t < 33) {
      f = {
        rms: 0.11, low: 0.12, mid: 0.11, high: 0.08,
        sub: 0.015, bass: 0.025, lowMid: 0.05, highMid: 0.05, air: 0.02,
        centroid: 1000, flux: 0.002
      };
    } else if (t >= 33 && includeTrueDrop) {
      f = {
        rms: 0.88, low: 0.90, mid: 0.36, high: 0.22,
        sub: 0.62, bass: 0.70, lowMid: 0.30, highMid: 0.14, air: 0.05,
        centroid: 1350, flux: 0.045
      };
    } else if (t >= 33) {
      f = {
        rms: 0.12, low: 0.14, mid: 0.12, high: 0.08,
        sub: 0.02, bass: 0.03, lowMid: 0.06, highMid: 0.04, air: 0.02,
        centroid: 1200, flux: 0.002
      };
    }

    frames.push({ t, ...f });
  }
  return { duration, bpm: 150, frames };
}

const quietTrack = makeTrack('energy', 'quiet');
const quietEvents = detector.detect(quietTrack.frames, quietTrack.duration, quietTrack.bpm);
assert.equal(quietEvents.length, 1, 'a quieter, delicate release after an energy build should be detected without a high-mid impact');
assert.ok(Math.abs(quietEvents[0].teaseStart - 26) < 1.0, 'quiet Fake Drop should start near the post-build release');
assert.ok(Math.abs(quietEvents[0].realDropStart - 33) < 2.0, 'sustained real Drop should be located after the pullback');

const thinTrack = makeTrack('energy', 'thin-low-end');
const thinEvents = detector.detect(thinTrack.frames, thinTrack.duration, thinTrack.bpm);
assert.equal(thinEvents.length, 1, 'a similarly loud but bass-thin release should be detected');
assert.ok(thinEvents[0].features.teaseVsDropLow < 0.84 || thinEvents[0].features.dropVsTeaseLowShare > 0.055,
  'low-end contrast should be visible in the event evidence');

for (const cue of ['pulse', 'pitch-up', 'pitch-down']) {
  const track = makeTrack(cue, 'quiet');
  const events = detector.detect(track.frames, track.duration, track.bpm);
  assert.equal(events.length, 1, 'Build-up should also be recognized from ' + cue + ' progression');
}

const ordinaryBreakWithoutBuild = makeTrack('flat', 'quiet');
assert.equal(detector.detect(ordinaryBreakWithoutBuild.frames, ordinaryBreakWithoutBuild.duration, ordinaryBreakWithoutBuild.bpm).length, 0,
  'a quiet section without a preceding Build-up must not become a Fake Drop');

const noRealReturn = makeTrack('energy', 'quiet', false);
assert.equal(detector.detect(noRealReturn.frames, noRealReturn.duration, noRealReturn.bpm).length, 0,
  'an ordinary breakdown without a later sustained Drop must not become a Fake Drop');

const split = detector.splitSegments(
  [{ start: 0, end: quietTrack.duration, type: 'main', label: 'Main', confidence: 0.5, evidence: [] }],
  quietEvents,
  quietTrack.duration
);
assert.ok(split.some(segment => segment.type === 'fake_drop'));
assert.ok(split.some(segment => segment.type === 'fakeout_gap'));
assert.ok(split.some(segment => segment.type === 'drop'));
assert.equal(split[0].start, 0);
assert.equal(split.at(-1).end, quietTrack.duration);
for (let i = 1; i < split.length; i++) assert.equal(split[i - 1].end, split[i].start);

const offResult = structure.analyze(quietTrack, {}, 'off');
assert.equal(offResult.fakeDrops.length, 0, 'Off mode must suppress every Fake Drop detector');
assert.equal(offResult.dropEvolution.fakeouts.length, 0, 'Off mode must also suppress DropEvolution fakeout chains');
assert.equal(offResult.segments.some(segment => ['fake_drop', 'fakeout_gap'].includes(segment.type)), false,
  'Off mode must not add Fake Drop or fakeout-gap timeline labels');

const lowEndResult = structure.analyze(quietTrack, {}, 'low-end-contrast');
assert.ok(lowEndResult.fakeDrops.length > 0, 'Low-End Contrast mode should feed its events into the main structure result');
assert.ok(lowEndResult.segments.some(segment => segment.type === 'fake_drop'));
assert.equal(lowEndResult.diagnostics.fakeDropMode, 'low-end-contrast');

console.log('Low-End Contrast Fake Drop tests passed');
console.log(JSON.stringify({
  quietRelease: quietEvents[0],
  thinLowEnd: thinEvents[0],
  buildCues: ['energy', 'pulse', 'pitch-up', 'pitch-down'],
  offModeFakeDrops: offResult.fakeDrops.length,
  lowEndModeFakeDrops: lowEndResult.fakeDrops.length
}, null, 2));