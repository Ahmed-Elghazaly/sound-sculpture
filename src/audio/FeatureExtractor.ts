import { AUDIO, SMOOTHING } from '../config';
import {
  amplitudeToDb,
  bandLevels,
  dbToMagnitudes,
  logBandEdges,
  normalise,
  rms,
  spectralCentroid,
  spectralFlatness,
  spectralFlux,
} from './features';
import { frequencyToMidi, midiToFrequency } from './music';
import { YinPitchDetector } from './pitch';
import { EnvelopeFollower, PitchStabiliser, smoothingAlpha } from './smoothing';
import type { AudioFrame } from './types';

/**
 * Turns raw analyser buffers into a smoothed, normalised {@link AudioFrame}.
 *
 * This is the boundary between "signal processing" and "art direction": it
 * knows nothing about Web Audio (it is fed plain typed arrays), which keeps it
 * deterministic and lets the test suite drive it with synthetic signals.
 */
export class FeatureExtractor {
  private readonly pitch: YinPitchDetector;
  private readonly pitchStabiliser = new PitchStabiliser(
    SMOOTHING.pitchMedianWindow,
    SMOOTHING.pitchHold,
    SMOOTHING.pitch,
  );
  private readonly levelFollower = new EnvelopeFollower(SMOOTHING.levelAttack, SMOOTHING.levelRelease);
  private readonly brightness = new EnvelopeFollower(SMOOTHING.timbre, SMOOTHING.timbre);
  private readonly noisiness = new EnvelopeFollower(SMOOTHING.timbre, SMOOTHING.timbre);
  private readonly clarity = new EnvelopeFollower(SMOOTHING.timbre, SMOOTHING.timbre);
  private readonly onset = new EnvelopeFollower(0.005, 0.12);

  private readonly edges: Float64Array;
  private readonly magnitudes: Float32Array;
  private readonly rawBands: Float32Array;
  private readonly previousBands: Float32Array;
  private readonly bands: Float32Array;
  private readonly flatnessFromBin: number;
  private readonly flatnessToBin: number;

  constructor(
    private readonly sampleRate: number,
    binCount: number,
  ) {
    this.pitch = new YinPitchDetector({
      sampleRate,
      threshold: AUDIO.yinThreshold,
      minFrequency: AUDIO.minPitchHz,
      maxFrequency: AUDIO.maxPitchHz,
    });
    this.edges = logBandEdges(AUDIO.bandCount, AUDIO.bandMinHz, AUDIO.bandMaxHz);
    this.magnitudes = new Float32Array(binCount);
    this.rawBands = new Float32Array(AUDIO.bandCount);
    this.previousBands = new Float32Array(AUDIO.bandCount);
    this.bands = new Float32Array(AUDIO.bandCount);
    // Flatness only over the musically relevant range: the empty bins near
    // Nyquist would otherwise make every sound look "tonal".
    const binHz = sampleRate / (binCount * 2);
    this.flatnessFromBin = Math.max(1, Math.floor(AUDIO.bandMinHz / binHz));
    this.flatnessToBin = Math.min(binCount, Math.ceil(AUDIO.bandMaxHz / binHz));
  }

  /**
   * @param timeDomain mono samples, −1..1 (AnalyserNode.getFloatTimeDomainData)
   * @param dbSpectrum dB per bin (AnalyserNode.getFloatFrequencyData)
   * @param time       seconds since session start
   * @param dt         seconds since the previous call
   */
  process(timeDomain: Float32Array, dbSpectrum: Float32Array, time: number, dt: number): AudioFrame {
    const db = amplitudeToDb(rms(timeDomain));
    const level = this.levelFollower.update(normalise(db, AUDIO.floorDb, AUDIO.ceilingDb), dt);

    const estimate = this.pitch.detect(timeDomain);
    const voiced = estimate !== null && estimate.clarity >= AUDIO.minClarity;
    const midi = this.pitchStabiliser.update(voiced ? frequencyToMidi(estimate.frequency) : null, dt);
    const clarity = this.clarity.update(voiced ? estimate.clarity : 0, dt);

    dbToMagnitudes(dbSpectrum, this.magnitudes);
    const centroid = spectralCentroid(this.magnitudes, this.sampleRate);
    // Log-map the centroid: 200 Hz (very dark) .. 6 kHz (very bright).
    const brightTarget = centroid > 0 ? normalise(Math.log2(centroid), Math.log2(200), Math.log2(6000)) : 0;
    const brightness = this.brightness.update(brightTarget, dt);
    const flatness = spectralFlatness(this.magnitudes, this.flatnessFromBin, this.flatnessToBin);
    // Raw flatness of real-world noise sits around 0.2–0.6, so stretch it.
    const noisiness = this.noisiness.update(normalise(flatness, 0.02, 0.45), dt);

    bandLevels(dbSpectrum, this.sampleRate, this.edges, AUDIO.spectrumMinDb, AUDIO.spectrumMaxDb, this.rawBands);
    const flux = spectralFlux(this.rawBands, this.previousBands);
    this.previousBands.set(this.rawBands);
    const onset = this.onset.update(normalise(flux, 0.01, 0.12), dt);

    const alpha = smoothingAlpha(dt, SMOOTHING.timbre);
    for (let i = 0; i < this.bands.length; i++) {
      this.bands[i] = this.bands[i]! + (this.rawBands[i]! - this.bands[i]!) * alpha;
    }

    return {
      time,
      dt,
      level,
      db,
      pitchHz: midi === null ? null : midiToFrequency(midi),
      midi,
      clarity,
      brightness,
      noisiness,
      onset,
      bands: this.bands,
    };
  }

  reset(): void {
    this.pitchStabiliser.reset();
    for (const follower of [this.levelFollower, this.brightness, this.noisiness, this.clarity, this.onset]) {
      follower.reset();
    }
    this.bands.fill(0);
    this.previousBands.fill(0);
  }
}
