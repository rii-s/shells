# Audio → parameters

Open `index.html` in a browser, choose a `.wav` file, and you get a set of numbers that describe the recording. You can download them as JSON. Meyda is loaded from a CDN, so there's nothing to install.

## How it works
1. The file is decoded and mixed down to mono.
2. The audio is cut into short overlapping windows of 1024 samples (about 20 ms each). Sound changes constantly, so it's analysed in small slices.
3. Meyda measures each window, and the program averages the results over the whole recording.

## The parameters
| Name | Meyda feature | What it means | Why it fits ambient / everyday audio |
|---|---|---|---|
| loudness | `rms` (mean) | Average energy | The most basic difference between a quiet bedroom and a train platform |
| dynamics | `rms` (std) | How much loudness changes | Separates steady sounds (fridge hum, rain) from irregular ones (conversation, dishes) |
| eventfulness | `rms` jumps | How often something suddenly gets louder | Candid recordings are mostly a background bed with occasional events like a door, a laugh or a car |
| noisiness | `zcr` | How often the waveform crosses zero | High for hiss, wind and rustling; low for rumble and hum. Cheap and reliable on noisy material |
| brightness | `spectralCentroid` | "Center of mass" of the frequencies (Hz) | Muffled sounds (traffic through a wall) vs. bright ones (birds, cutlery). One of the most perceptually meaningful single numbers |
| tonality | `spectralFlatness` (inverted) | Noise-like (0) vs. pitched (1) | Probably the most important one here. Ambient audio is mostly noise, and this tells you how much pitched content (voices, birds, beeps) sits on top of it |
| rolloff | `spectralRolloff` | Frequency below which 99% of the energy sits | Shows whether a recording is all low rumble or reaches up into high detail |
| bandwidth | `spectralSpread` | How wide the spread of frequencies is | One source vs. many sources mixed together, e.g. a café |
| timbre | `mfcc` (13 means) | A compact description of the overall sound texture | Gives a rich, hard-to-collide fingerprint, good for seeding many visual details |
| hash | — | Hash of the file bytes | Makes the result strictly one-to-one: two different files always get different seeds |

## Features left out
- **`chroma`, pitch-class features**: these describe musical notes (C, C#, …). Background noise has no key, so they mostly measure randomness.
- **`spectralKurtosis` / `spectralSkewness`**: they mostly repeat what flatness and centroid already tell you, and they're harder to interpret.
- **`loudness` (Bark bands) / `perceptualSpread` / `perceptualSharpness`**: these model human hearing more precisely, but they overlap heavily with rms, spread and centroid.
- **`energy`, `amplitudeSpectrum`, `powerSpectrum`, `buffer`**: raw data rather than summary parameters.
- **`spectralFlux`**: a common onset measure in music. `eventfulness` gets at the same idea in a simpler, more robust way.
