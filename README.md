# AI Music Analyzer

A free, browser-based analyzer focused on electronic music, especially Dubstep, Riddim, Color Bass and Melodic Dubstep.

## Live demo
https://kmtnz.github.io/Music-Audio-Analyzer/

## Run locally
Open `index.html` in a modern browser. No build step or paid hosting is required.

## Features
- Local audio decoding and playback; audio files are not uploaded.
- Waveform and low/mid/high energy visualization.
- RMS, spectral centroid, spectral flux, onset candidates and rough BPM estimation.
- Heuristic section candidates with confidence labels. These are suggestions, not ground-truth labels.
- Optional DeepSeek report generation. Enter your own API key; requests go directly from your browser to DeepSeek and may be blocked by browser CORS policy.
- Export analysis data as JSON and a readable report as TXT.

## Analysis notes
Measured features, detected events and semantic guesses must be treated separately. The section detector is heuristic and cannot reliably identify every fake drop, mid-drop switch, bass patch or sound-design technique. Always verify candidates by listening.

## Privacy
Audio is processed locally in your browser. If you use the optional AI report, only the derived analysis summary and your prompt are sent to the configured DeepSeek endpoint; the audio itself is not uploaded.

## GitHub Pages
The included workflow publishes the static site automatically when changes are pushed to `main`. One-time setup: open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**. The workflow then publishes automatically on every push to `main`.
