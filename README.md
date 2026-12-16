# Music Audio Analyzer

A free, local-first browser analyzer focused on electronic music: Dubstep, Riddim, Color Bass, Melodic Dubstep and related styles.

## Live demo

https://kmtnz.github.io/Music-Audio-Analyzer/

## What it does

- Decodes and analyzes audio locally in the browser. The source audio is not uploaded.
- Draws a waveform, synchronized playback cursor and multi-band energy plots.
- Measures RMS, tempo/onset cues, spectral centroid, spectral flux, spectral flatness, spectral rolloff and zero-crossing rate.
- Extracts six frequency regions: Sub, Bass, Low-mid, Mid, High-mid and Air. Stereo channel energy is retained for RMS while a downmixed signal is used for spectral descriptors.
- Segments the **entire track** into adjacent, non-overlapping intervals from 0 seconds to the exact audio duration.
- Shows candidate Intro, Build-up, Drop, Breakdown, Outro and Main-groove sections with evidence and conservative confidence estimates.
- Detects possible within-Drop spectral switches as separate micro-events.
- Exports analysis data as JSON and a readable TXT report.
- Offers optional DeepSeek text interpretation. Only derived analysis features and the user's prompt are sent to the configured endpoint; the raw audio stays local.

## Structure engine v2.0

The structure pass is a transparent DSP system rather than a claim of pretrained AI classification. It combines:

1. Robust feature aggregation and normalization using median / MAD statistics.
2. A multi-feature self-similarity matrix built from energy, frequency-band balance, spectral shape and onset-related descriptors.
3. Multi-scale Foote-style checkerboard novelty to propose structural boundaries.
4. Sustained-ramp cues for gradual Build-ups, with beat / phrase alignment used only as weak supporting evidence.
5. Non-maximum suppression followed by penalized global change-point dynamic programming. This selects a coherent set of boundaries instead of accepting every local peak.
6. Context-aware interval labeling and a final continuity pass that enforces exact coverage: the first segment starts at 0, each segment ends where the next begins, and the last segment ends at the audio duration.

A high-energy interval is not automatically a Drop. Drop candidates require a combination of relative energy and low-frequency / bass evidence. Likewise, low energy alone is not enough to identify every Breakdown. Labels are hypotheses to be checked by listening. Confidence values represent heuristic evidence strength, not calibrated probabilities.

## Mature algorithm references

- [librosa recurrence matrix](https://librosa.org/doc/latest/generated/librosa.segment.recurrence_matrix.html) — self-similarity / recurrence representations for music structure.
- [librosa Foote recurrence novelty](https://librosa.org/doc/latest/api/generated/librosa.segment.recurrence_novelty.html) and [checkerboard novelty kernel](https://librosa.org/doc/latest/api/generated/librosa.filters.checkerboard_kernel.html) — novelty from local structure in a self-similarity representation.
- [MSAF: Music Structure Analysis Framework](https://github.com/urinieto/msaf) — established framework for music structure segmentation, algorithms, features and evaluation.
- [Essentia.js](https://github.com/MTG/essentia.js) — WebAssembly-based audio analysis for browser environments; a potential optional advanced backend.
- [MERT (ICLR 2024)](https://openreview.net/forum?id=w3YZC8rQd1) — self-supervised music understanding model; a possible future embedding/classification backend, not currently bundled or run by this static app.

The current engine uses interpretable browser-side signal processing and does **not** download or execute MERT / Essentia pretrained weights. This avoids a hidden remote dependency and keeps the basic analyzer free and local-first. A future learned-model path should be optional, size-conscious and evaluated against manually annotated EDM tracks before claiming better accuracy.

## Validation

Run the deterministic synthetic regression tests with Node.js:

```bash
node --check src/app.js
node --check src/edm-structure.js
node tests/edm-structure.test.js
```

The tests cover exact timeline continuity, stable-track false-boundary resistance, and recognition of broad high-/low-energy structural changes. Synthetic tests validate engineering invariants; they do not replace listening tests or evaluation on a manually annotated real-world EDM dataset.

## Run locally

Open `index.html` in a modern browser. No build step, paid hosting or server is required.

## GitHub Pages

The included workflow publishes the static site from `main`. In the repository, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions** once. Subsequent pushes to `main` trigger deployment automatically.
