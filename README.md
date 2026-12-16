# Music Audio Analyzer

A free, local-first browser analyzer focused on electronic music: Dubstep, Riddim, Color Bass, Melodic Dubstep and related styles.

## Live demo

https://kmtnz.github.io/Music-Audio-Analyzer/

## What it does

- Decodes and analyzes audio locally in the browser. The source audio is not uploaded.
- Stores uploaded audio files in a browser-local IndexedDB **Audio Library**. Files can be selected again, deleted individually or cleared as a collection; uploads are analyzed automatically after decoding.
- Draws a waveform, synchronized playback cursor and multi-band energy plots.
- Measures RMS, tempo/onset cues, spectral centroid, spectral flux, spectral flatness, spectral rolloff and zero-crossing rate.
- Extracts six frequency regions: Sub, Bass, Low-mid, Mid, High-mid and Air. Stereo channel energy is retained for RMS while a downmixed signal is used for spectral descriptors.
- Segments the **entire track** into adjacent, non-overlapping intervals from 0 seconds to the exact audio duration.
- Shows candidate Intro, Build-up, Drop, Breakdown, Outro and Main-groove sections with evidence and conservative confidence estimates.
- Detects possible within-Drop spectral switches as separate micro-events.
- Detects candidate Fake Drop / fakeout sequences and splits the timeline into a short tease, pullback gap, and later sustained real Drop.
- Exports analysis data as JSON and a readable TXT report.
- Offers optional DeepSeek text interpretation. Only derived analysis features and the user's prompt are sent to the configured endpoint; the raw audio stays local.

## Local Audio Library

The Audio Library stores the original audio Blob in IndexedDB on the current browser and device. Selecting an uploaded file from the Library reloads it into the analyzer and runs the analysis again locally. Each upload is added automatically; entries can be loaded, deleted individually, or cleared together. Small analysis metadata (duration, BPM, segment count and analysis timestamp) is stored with each entry, while large frame arrays are recomputed when a track is loaded.

This is browser-local storage, not cloud sync: the Library is not shared between devices or browsers, and clearing site data / browser storage can remove its contents. Storage quota and browser eviction policies still apply. If saving a file fails, the current upload can still be analyzed in the workspace and the app reports the storage failure.

## Structure engine v2.0

The structure pass is a transparent DSP system rather than a claim of pretrained AI classification. It combines:

1. Robust feature aggregation and normalization using median / MAD statistics.
2. A multi-feature self-similarity matrix built from energy, frequency-band balance, spectral shape and onset-related descriptors.
3. Multi-scale Foote-style checkerboard novelty to propose structural boundaries.
4. Sustained-ramp cues for gradual Build-ups, with beat / phrase alignment used only as weak supporting evidence.
5. Non-maximum suppression followed by penalized global change-point dynamic programming. This selects a coherent set of boundaries instead of accepting every local peak.
6. Context-aware interval labeling and a final continuity pass that enforces exact coverage: the first segment starts at 0, each segment ends where the next begins, and the last segment ends at the audio duration.

A high-energy interval is not automatically a Drop. Drop candidates require a combination of relative energy and low-frequency / bass evidence. Likewise, low energy alone is not enough to identify every Breakdown. Labels are hypotheses to be checked by listening. Confidence values represent heuristic evidence strength, not calibrated probabilities.

## Fake Drop / fakeout detection

The dedicated fakeout pass uses 0.25-second analysis windows so a brief teaser is not averaged away by the coarser whole-track structure bins. It looks for a **sequence**, not a single loudness threshold:

1. A buildup / tension context or another short lead-in.
2. A sharp, drop-like attack supported by at least two cues (RMS, mid/high-band energy, spectral flux).
3. A short-lived teaser followed by a clear energy and/or low-end pullback.
4. A later, persistent re-entry of low-frequency energy and bass balance, confirming where the real Drop begins.

When the sequence is supported, the timeline receives three adjacent intervals: `fake_drop` (the teaser), `fakeout_gap` (the pullback / pre-drop break), and `drop` (the sustained real Drop). The detector compares the teaser against the **first ~3 seconds of the true Drop**, rather than relying on the average of the entire Drop, and also samples the immediately preceding Breakdown / Build-up tail as local context. Its multi-feature contrast includes normalized sub, bass, low-mid, mid, high-mid and air-band balance; spectral centroid, flatness, rolloff and zero-crossing rate; 12-bin chroma (harmonic pitch-class profile); and rhythmic activity proxies from spectral-flux peaks and flux level. Timbre remains dominant, while harmonic and rhythmic differences provide independent supporting evidence. This is the primary Fake Drop distinction: the teaser can be loud, but if its timbral balance / texture is meaningfully different from the sustained Drop and the sequence contains a real pullback, it can still be classified without requiring a complex A/B/C variation pattern. Later variation recurrence is a secondary cue only: a first teaser-like variation that does not recur adds weak support, while recurrence can slightly reduce confidence, but it never vetoes otherwise strong spectral-colour evidence. The teaser is limited to a short phrase-scale window, and the pullback-to-real-Drop delay is capped at roughly ten beats (with a 4.5-second hard ceiling). If the sustained Drop does not return within that local window, the candidate is rejected instead of labelling an intervening Breakdown as part of a fakeout. This preserves the full-track invariant: no gaps or overlapping intervals are introduced.

The distinction from an ordinary **pre-drop break** is deliberate. A pre-drop break can be a brief interruption near the end of a buildup, without a preceding drop-like false landing. The detector therefore requires a distinct attack before the pullback. A short mini-drop that is cut off can also qualify when a more sustained Drop follows. A longer first bass re-entry that continues developing rather than withdrawing is not automatically labelled a fakeout; it may be a staged / two-stage drop.

The detector is an interpretable heuristic, not a pretrained Fake Drop classifier. Its confidence is evidence strength, not a calibrated probability. It should be checked against real Dubstep / Riddim / Color Bass examples; very short, heavily distorted, tempo-changing, or unusually mixed passages may remain ambiguous.

Research and community references informing this pass:

- [Grosz et al. (2025), *An outline of the narrative grammar of electronic dance music*](https://doi.org/10.1177/10298649251321709) — distinguishes the punctual drop from the sustained core section and describes a pre-drop break as a separate transition.
- [Zehren, Alunno & Bientinesi (2024), *Interpretability of Methods for Switch Point Detection in Electronic Dance Music*](https://www.mdpi.com/2624-6120/5/4/36) — studies interactions among energy novelty, timbre, drum-onset activity and harmony rather than relying on amplitude alone.
- [Yadati et al. (2014), *Detecting Drops in Electronic Dance Music*](https://archives.ismir.net/ismir2014/2014_ISMIR_Proceedings.pdf) — uses a two-stage candidate-boundary and content-classification approach with spectrogram, MFCC and rhythm evidence.
- [Fakeout Drop production overview (Dec 11, 2026)](https://djjeffdesantis.com/fakeout-drop/) — describes the practical build → fake → gap → real-drop pattern and the contrast between a filtered / low-end-reduced tease and the full low-end return. This is a producer tutorial, not a peer-reviewed detector.
- [MZehren / Automix](https://github.com/MZehren/Automix) — an open-source DJ cue-in analysis project referenced by the 2024 switch-point study. Its older Python / Madmom-based setup is not imported into this browser app; only its task framing and feature rationale are used as references.

## Mature algorithm references

- [librosa recurrence matrix](https://librosa.org/doc/latest/generated/librosa.segment.recurrence_matrix.html) — self-similarity / recurrence representations for music structure.
- [librosa Foote recurrence novelty](https://librosa.org/doc/latest/api/generated/librosa.segment.recurrence_novelty.html) and [checkerboard novelty kernel](https://librosa.org/doc/latest/api/generated/librosa.filters.checkerboard_kernel.html) — novelty from local structure in a self-similarity representation.
- [MSAF: Music Structure Analysis Framework](https://github.com/urinieto/msaf) — established framework for music structure segmentation, algorithms, features and evaluation.
- [Essentia.js](https://github.com/MTG/essentia.js) — WebAssembly-based audio analysis for browser environments; a potential optional advanced backend.
- [MERT (ICLR 2024)](https://openreview.net/forum?id=w3YZC8rQd1) — self-supervised music understanding model; a possible future embedding/classification backend, not currently bundled or run by this static app.

The current engine uses interpretable browser-side signal processing and does **not** download or execute MERT / Essentia pretrained weights. This avoids a hidden remote dependency and keeps the basic analyzer free and local-first. A future learned-model path should be optional, size-conscious and evaluated against manually annotated EDM tracks before claiming better accuracy.

## Gradual Drop and multi-stage Fakeout analysis

The Drop pipeline now has a dedicated trajectory pass in `src/drop-evolution.js`, separate from the macro-level self-similarity segmenter and the original short-hit Fake Drop detector.

- **Gradual and abrupt entry:** 0.25-second analysis windows track RMS, Sub/Bass energy, bass share and spectral activity. Gradual entries need a multi-window upward trajectory; abrupt entries need a sustained active run with brief internal bass omissions bridged. Both require persistent low-end/energy, so one loud transient is not enough.
- **Multi-stage Fakeout:** short release gestures are evaluated independently from the later true Drop. Multiple teaser → pullback events can point to the same eventual Drop, with a wider phrase-aware search horizon.
- **Timeline integration:** candidate events split the existing full-track intervals without intentionally creating gaps or overlaps. Later Breakdown and Build-up intervals are protected from being relabelled merely because an earlier Drop was found.
- **Evidence transparency:** scores are heuristic evidence strength, not calibrated probabilities. The app still requires listening and manually annotated tracks to establish real-world precision and recall.

This separation follows an important distinction in EDM analysis: a Drop is often the transition where the bassline / bass drum is reintroduced, while the following Core is the sustained main-groove section. The 2025 *An outline of the narrative grammar of electronic dance music* also distinguishes Intro/Breakdown, Buildup, Core, Outro/Cut and the pre-drop break. The detector therefore treats the build, pre-drop interruption, Drop entry and sustained post-entry section as related but non-identical evidence.

Research references:
- [Yadati et al., “Detecting Drops in Electronic Dance Music” (ISMIR 2014)](https://archives.ismir.net/ismir2014/2014_ISMIR_Proceedings.pdf) — content-based EDM Drop detection and manually annotated drop points; the reported best average F1 was 0.71 at a 15-second tolerance window, illustrating the ambiguity and timing difficulty of the task.
- [Grosz et al., “An outline of the narrative grammar of electronic dance music” (2025)](https://doi.org/10.1177/10298649251321709) — EDM macro-structure, Core, pre-drop break and the Drop as a transition.
- [Foote novelty segmentation / FMP tutorial](https://www.audiolabs-erlangen.de/resources/MIR/FMP/C4/C4S4_NoveltySegmentation.html) — self-similarity and checkerboard novelty for structural boundaries.
- [MSAF framework](https://github.com/urinieto/msaf) — separation of boundary detection, structural grouping, feature extraction and evaluation.
- [All-In-One (Kim & Nam, 2023)](https://arxiv.org/abs/2307.16425) — joint beat/downbeat and functional structure modelling with long- and short-range attention; useful future model reference, but not bundled into this browser-only build.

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
node --check src/audio-library.js
node --check src/fake-drop.js
node --check src/drop-evolution.js
node --check src/edm-structure.js
node tests/edm-structure.test.js
node tests/segment-style.test.js
node tests/fake-drop.test.js
node tests/drop-evolution.test.js
```

The tests cover exact timeline continuity, stable-track false-boundary resistance, broad high-/low-energy structure, filtered and mini-drop fakeouts, independent spectral-texture contrast, a recurring teaser-like variation that must not veto the primary colour path, and the negative case of a normal pre-drop break without a preceding fake landing. Synthetic tests validate engineering invariants; they do not replace listening tests or evaluation on a manually annotated real-world EDM dataset.

## Run locally

Open `index.html` in a modern browser. No build step, paid hosting or server is required.

## GitHub Pages

The included workflow publishes the static site from `main`. In the repository, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions** once. Subsequent pushes to `main` trigger deployment automatically.
