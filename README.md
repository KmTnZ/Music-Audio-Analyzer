# AI Music Analyzer

A free, browser-based analyzer focused on electronic music, especially Dubstep, Riddim, Color Bass and Melodic Dubstep.

## Live demo
https://kmtnz.github.io/Music-Audio-Analyzer/

## Run locally
Open `index.html` in a modern browser. No build step or paid hosting is required.

## Features
- Local audio decoding and playback; audio files are not uploaded.
- Waveform and low/mid/high energy visualization.
- RMS, spectral centroid, spectral flux and onset candidates. Tempo estimation uses an onset-strength autocorrelation approach; the displayed confidence is a signal-strength indicator, not a guarantee of the true musical tempo.
- Adaptive high-/low-energy regions and energy-transition candidates. These are acoustic observations, not confirmed song sections: a high-energy region is not automatically a Drop, and a low-energy region is not automatically a Breakdown.
- Optional DeepSeek report generation. Enter your own API key; requests go directly from your browser to DeepSeek and may be blocked by browser CORS policy.
- Export analysis data as JSON and a readable report as TXT.

## Analysis notes
Measured features, detected events and semantic guesses must be treated separately. The section detector is heuristic and cannot reliably identify every fake drop, mid-drop switch, bass patch or sound-design technique. Always verify candidates by listening.

## Privacy
Audio is processed locally in your browser. If you use the optional AI report, only the derived analysis summary and your prompt are sent to the configured DeepSeek endpoint; the audio itself is not uploaded.

## GitHub Pages
The included workflow publishes the static site automatically when changes are pushed to `main`. One-time setup: open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**. The workflow then publishes automatically on every push to `main`.


## Algorithm references
- [librosa onset strength](https://librosa.org/doc/latest/generated/librosa.onset.onset_strength.html) and [dynamic-programming beat tracking](https://librosa.org/doc/latest/generated/librosa.beat.beat_track.html): onset envelope, tempo autocorrelation and beat selection provide the reference model for rhythm analysis.
- [Essentia.js](https://github.com/MTG/essentia.js): a WebAssembly-based browser audio-analysis toolkit with rhythm, spectral and machine-learning algorithms. It is a candidate for a future optional advanced engine; this build does not claim to run Essentia models yet.

## Playback visualization
The waveform, energy plot and section timeline share a synchronized vertical playhead. Clicking a chart seeks the audio to that time.


## EDM-focused structure engine (v1.0)
- Added a dedicated multi-feature structure pass over local frame features: RMS energy, low/mid/high band balance, spectral centroid and positive spectral flux.
- Detects candidate arrangement boundaries using multi-feature novelty and robust median/MAD thresholds, with beat-grid proximity used only as weak supporting evidence.
- Classifies intervals as Intro, Build-up, Drop/high-energy, Breakdown, Outro or mixed arrangement candidates. Labels remain hypotheses, not ground truth.
- Every segment includes supporting evidence, relative acoustic descriptors and a conservative confidence estimate. The optional AI report receives these richer segment annotations.
- This is a heuristic DSP upgrade, not a pretrained EDM classifier. A future trained model should be evaluated against manually annotated EDM datasets before being described as AI-accurate.


## EDM microstructure update (v1.1)
- Adds a conservative within-Drop switch candidate pass. It looks for sustained high-energy regions whose low/mid/high-band balance and spectral profile change across a local boundary.
- Detects possible Build-up → Drop transitions when adjacent interval candidates support that interpretation.
- Displays mid-band energy alongside RMS, low-band and high-band curves, and adds timecoded micro-event candidates to the event list.
- These cues can suggest a Drop A/B switch, but cannot prove a specific bass patch, sound source or musical phrase. The detector deliberately reports candidates with limited confidence.
