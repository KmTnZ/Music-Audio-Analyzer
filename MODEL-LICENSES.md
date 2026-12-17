# AI model and runtime notices

## Discogs-EffNet 400-style classifier
- Model and TensorFlow.js graph assets: Music Technology Group (MTG), Universitat Pompeu Fabra.
- Upstream implementation: https://github.com/MTG/essentia.js
- Model weights: CC BY-NC-SA 4.0. This is a non-commercial license; review its terms before commercial use or redistribution.
- The model predicts 400 Discogs style labels. It does not include every modern electronic subgenre, including Riddim, Tearout, and Color Bass.

## Essentia.js
- https://github.com/MTG/essentia.js
- AGPL-3.0.

## TensorFlow.js
- https://github.com/tensorflow/tfjs
- Apache-2.0.

Audio segments are resampled and analyzed in a browser worker. The original audio is not sent to a model inference API. Runtime libraries and model files are fetched from their upstream public hosts when required.
