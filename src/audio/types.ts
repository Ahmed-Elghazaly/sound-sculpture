/**
 * A snapshot of everything the sculpture needs to know about the sound at one
 * moment. Produced once per animation frame by {@link FeatureExtractor}.
 *
 * All "0..1" fields are already normalised and smoothed, so the visual layer
 * never has to know about decibels, hertz or FFT bins.
 */
export interface AudioFrame {
  /** Seconds since the session started (audio clock). */
  readonly time: number;
  /** Seconds since the previous frame. */
  readonly dt: number;
  /** Smoothed loudness, 0 (silence) .. 1 (loud). */
  readonly level: number;
  /** Raw loudness in dBFS, for display. */
  readonly db: number;
  /** Fundamental frequency in Hz, or `null` when the sound has no clear pitch. */
  readonly pitchHz: number | null;
  /** Fractional MIDI note number matching `pitchHz`, or `null`. */
  readonly midi: number | null;
  /** How periodic the signal is, 0 (noise) .. 1 (pure tone). */
  readonly clarity: number;
  /** Spectral centroid on a log scale, 0 (dark/mellow) .. 1 (bright/sharp). */
  readonly brightness: number;
  /** Spectral flatness, 0 (tonal) .. 1 (noise-like, e.g. breath or "sss"). */
  readonly noisiness: number;
  /** Onset strength (positive spectral flux), 0 .. 1. Spikes on attacks. */
  readonly onset: number;
  /** Smoothed energy of log-spaced frequency bands, each 0..1. */
  readonly bands: Float32Array;
}

/** Where the sound is coming from. */
export type SourceKind = 'microphone' | 'demo' | 'file';
