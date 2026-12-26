# Audio analysis

How a buffer of samples becomes an `AudioFrame`. All of this lives in `src/audio/`, and all of it except the Web Audio wiring is pure and unit-tested.

## Inputs

Every frame the engine reads two arrays from an `AnalyserNode` with `fftSize = 2048` and `smoothingTimeConstant = 0`:

- **time domain**: the latest 2,048 samples (≈ 43 ms at 48 kHz), and
- **frequency domain**: 1,024 bins of magnitude in dB, from a Blackman-windowed FFT.

2,048 samples is a deliberate compromise: long enough to hold two periods of a low male hum (~80 Hz), short enough that the sculpture reacts without visible lag.

## Loudness

`rms()` → `amplitudeToDb()` gives dBFS. The window from **−62 dB** (treated as silence) to **−8 dB** (very loud) is mapped to 0..1 and passed through an **envelope follower** with a 30 ms attack and 180 ms release. Fast attack and slower release is how VU meters behave, and it reads as natural to the eye.

## Pitch: YIN

`YinPitchDetector` implements de Cheveigné and Kawahara's YIN (2002):

1. **Difference function** d(τ) = Σⱼ (xⱼ − xⱼ₊τ)² over half the buffer, for every lag τ in the pitch range (70 Hz to 1,600 Hz).
2. **Cumulative mean normalised difference** d′(τ) = d(τ) · τ / Σₖ₌₁..τ d(k). It starts at 1 and dips towards 0 wherever the signal repeats.
3. **Absolute threshold**: take the _first_ τ where d′ < 0.15 and slide to its local minimum. Taking the first dip rather than the deepest is what avoids choosing twice the period (an octave-too-low error).
4. **Parabolic interpolation** around the minimum for sub-sample accuracy (rejected if the vertex lands more than half a sample away, which only happens on noise).
5. **Clarity** = 1 − d′(τ): about 1 for a pure tone, falling towards 0 for noise.

Silent buffers (RMS below 0.001) are skipped before any of that work. Scratch memory is allocated once.

Estimates with clarity below **0.55** are treated as unvoiced. Voiced estimates are converted to fractional MIDI note numbers and passed through `PitchStabiliser`:

- a **5-frame median** throws away single-frame octave errors,
- the last pitch is **held for 250 ms** through unvoiced gaps (consonants, breaths) so the colour does not flash grey mid-phrase,
- large leaps (over 1.5 semitones) **snap**, small changes **glide** with a 60 ms time constant, which follows vibrato without jitter.

Tests check sines and harmonic-rich sawtooths from 82 Hz to 1.3 kHz at both 44.1 and 48 kHz to within 5 cents.

## Timbre

From the dB spectrum (converted to linear magnitudes):

- **Brightness**: the **spectral centroid** Σ f·|X| / Σ |X|, mapped on a log scale from 200 Hz (very dark) to 6 kHz (very bright). Log mapping matches hearing: 200→400 Hz feels like as big a change as 2→4 kHz.
- **Noisiness**: **spectral flatness**, the geometric mean over the arithmetic mean of the power spectrum, computed in the log domain for stability and only over 80 Hz to 8 kHz (the empty bins near Nyquist would otherwise make everything look tonal). Raw flatness of real noise sits around 0.2–0.6, so it is stretched from 0.02..0.45 to 0..1.
- **Bands**: 24 log-spaced bands from 80 Hz to 8 kHz. Each band averages **power** (not dB) over its bins, so a band that holds one strong harmonic reads as loud instead of being diluted by the quiet bins around it. Bands narrower than one bin take the bin they fall in. Levels are normalised against a −100..−25 dB window.

Each timbre feature is smoothed with a 120 ms time constant.

## Onsets

**Positive spectral flux**: the sum of the _increases_ in band energy since the last frame, divided by the band count. A sustained note produces almost none; a pluck, consonant or clap spikes it. It is normalised from 0.01..0.12 and followed with a 5 ms attack and 120 ms release. The app fires sparks on the rising edge through 0.5.

## Frame-rate independence

Every smoother uses α = 1 − e^(−dt/τ) with the real frame time, never a fixed blend factor. Thirty steps at 1/30 s and sixty at 1/60 s give the same result to ten decimal places (this is tested). The analysis `dt` is clamped to 100 ms so a backgrounded tab does not produce one giant step when it returns.

## The offline FFT

`fft.ts` contains a radix-2 FFT and `SpectrumAnalyser`, which reproduces `AnalyserNode.getFloatFrequencyData` (Blackman window, |X| / N, dB). It is used for two things:

- **The intro sculpture.** `OfflinePreview` renders the demo song with an `OfflineAudioContext` at 24 kHz (half the work, same pitch range) and analyses it frame by frame with the same `FeatureExtractor`, so the sculpture behind the start card was genuinely grown by sound.
- **Tests**, which can push synthetic signals through the identical pipeline in Node.

A test checks the spectrum of a bin-centred sine against the level `AnalyserNode` would report: amplitude / 2 × the Blackman window's coherent gain of 0.42.

## The demo song

`demoScore.ts` is an original ~30-second piece in D dorian, stored as data: a slow low hum (the foot of the sculpture), a rising line (colour sweeps round the circle of fifths), a plucked arpeggio (sparks and ridges), a breath (grain), a loud bright climax (the widest part) and a settling phrase. `DemoPerformer` plays it on a small synth: detuned sawtooths through a resonant low-pass with delayed vibrato for the voice, a triangle with a fast decay for plucks, and band-passed noise for breaths. Live playback uses the lookahead scheduling pattern (a coarse timer queues notes slightly ahead on the sample-accurate audio clock); offline rendering schedules the whole score at once.
