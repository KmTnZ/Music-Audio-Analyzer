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

## Per-segment style profiling

Each structurally segmented interval now receives its own acoustic style profile. The browser-side profile compares each segment against the current track rather than applying absolute loudness thresholds alone. It summarizes:

- Low-end balance (Sub / Bass), mid-band and upper-band / Air share.
- Spectral brightness (centroid and rolloff), spectral flatness, and short-term spectral motion (flux).
- Track-relative ranks for the descriptors, so a heavily mastered track is not automatically treated as stylistically brighter or heavier.
- Chroma pitch-class concentration and within-segment stability, computed from each audio frame, plus a cautious Krumhansl–Schmuckler / Krumhansl–Kessler 24-key profile hypothesis per segment. The key output includes correlation and top-candidate margin; it is **not** a calibrated probability or verified key/chord/melody transcription.
- Per-segment onset-candidate density and evidence notes, with reduced confidence for very short sections.

The interface presents a separate profile card for every section. The optional DeepSeek request now receives these per-section profiles and is instructed to interpret each part independently while distinguishing measured values from hypotheses. Raw audio remains in the browser; only the structured analysis payload is sent when the user explicitly configures and runs the optional API request.

The tonal hypothesis uses the Krumhansl–Schmuckler approach: correlate the segment's 12-bin pitch-class summary with transposed major/minor key profiles. This follows the tonal-hierarchy template-matching method described by Krumhansl and Kessler; short, noisy, detuned, or percussion-heavy electronic passages can still mislead the estimate. See [Krumhansl, *A key-finding algorithm based on tonal hierarchies*](https://doi.org/10.1093/acprof:oso/9780195148367.003.0004).

The current profiles are interpretable acoustic descriptions (for example, low-end-dominant, bright/high-frequency-extended, noisy/rough-textured, or spectrally stable). They are **not** pretrained microgenre probabilities. The app does not claim that a segment is definitively Riddim, Color Bass, or Melodic Dubstep from bass ratio or brightness alone.

## Pretrained model roadmap and community references

The model choices are deliberately separated by task:

1. **Broad style classification / embeddings:** Essentia's [Discogs-EffNet and MAEST model collection](https://essentia.upf.edu/models.html) provides music embeddings and multi-label style outputs across a large Discogs-derived taxonomy. It is a stronger candidate for learned segment-level style evidence than hand-written rules, but its model and runtime footprint and the license of each individual weight must be reviewed before bundling.
2. **Niche EDM prompt matching:** [LAION-CLAP](https://github.com/LAION-AI/CLAP) can compare an audio embedding with text prompts. A future Riddim / Dubstep / Color Bass prompt bank could produce ranked affinities, but similarity scores must not be presented as calibrated probabilities or ground truth.
3. **Arrangement boundary research:** [MSAF](https://github.com/urinieto/msaf) and [All-In-One](https://github.com/CPJKU/allin1) are useful reference implementations for music-structure analysis. All-In-One's pretrained workflow is a Python/PyTorch-oriented service path, not a drop-in dependency for this zero-build static browser app; it can be evaluated as an optional backend without replacing the local continuous-coverage engine.
4. **Self-supervised representations:** [MERT](https://openreview.net/forum?id=w3YZC8rQd1) is a candidate for richer segment embeddings once model execution and resource requirements are evaluated.

None of these pretrained weights is downloaded or executed by this version. The browser now computes richer segment descriptors and provides a clear integration point for future model scores, without silently adding a large network download, non-local upload, or an unverified license. The next model integration should be benchmarked against human-labelled EDM sections and report per-label precision/recall, calibration, latency, download size, and memory use. Source separation (for example, Demucs) remains deferred: it increases model/runtime cost and should only be added if stem-specific bass, vocal, or harmonic evidence measurably improves segment decisions.

## Validation

Run the deterministic synthetic regression tests with Node.js:

```bash
node --check src/app.js
node --check src/edm-structure.js
node tests/edm-structure.test.js
node tests/segment-style.test.js
```

The tests cover exact timeline continuity, stable-track false-boundary resistance, and recognition of broad high-/low-energy structural changes. Synthetic tests validate engineering invariants; they do not replace listening tests or evaluation on a manually annotated real-world EDM dataset.

## Run locally

Open `index.html` in a modern browser. No build step, paid hosting or server is required.

## GitHub Pages

The included workflow publishes the static site from `main`. In the repository, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions** once. Subsequent pushes to `main` trigger deployment automatically.
