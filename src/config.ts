/**
 * Central tuning constants.
 *
 * Every "magic number" that shapes how sound becomes form lives here, so the
 * look of the sculpture can be tuned in one place and the mapping code stays
 * free of unexplained literals.
 */

export const AUDIO = {
  /** FFT size of the AnalyserNode. 2048 samples ≈ 43 ms at 48 kHz: long enough
   * to resolve a low male hum (~80 Hz) for pitch detection. */
  fftSize: 2048,
  /** Lowest and highest pitch we try to detect, in Hz (≈ E2 … G6). */
  minPitchHz: 70,
  maxPitchHz: 1600,
  /** YIN absolute threshold. Lower is stricter (fewer, cleaner detections). */
  yinThreshold: 0.15,
  /** Below this clarity a pitch estimate is treated as unvoiced. */
  minClarity: 0.55,
  /** Loudness window: dBFS that maps to level 0 and level 1. */
  floorDb: -62,
  ceilingDb: -8,
  /** Spectral analysis range for the ripple bands, in Hz. */
  bandMinHz: 80,
  bandMaxHz: 8000,
  bandCount: 24,
  /** Spectrum dB window used to normalise band energies to 0..1. */
  spectrumMinDb: -100,
  spectrumMaxDb: -25,
} as const;

export const SMOOTHING = {
  /** Time constants (seconds) for the follower on loudness. A quick attack and a
   * slower release reads as "natural" to the eye, like a VU meter. */
  levelAttack: 0.03,
  levelRelease: 0.18,
  /** Generic time constant for timbre features. */
  timbre: 0.12,
  /** Pitch is median-filtered over this many voiced frames to kill octave
   * errors, then held for `pitchHold` seconds through short unvoiced gaps. */
  pitchMedianWindow: 5,
  pitchHold: 0.25,
  pitch: 0.06,
} as const;

export const SCULPTURE = {
  /** Vertices around each ring. */
  segments: 112,
  /** Rings laid down per second of sound (independent of frame rate). */
  ringsPerSecond: 30,
  /** 1200 rings / 30 per second = 40 seconds of sound per sculpture. */
  maxRings: 1200,
  /** Vertical distance between consecutive rings (world units). */
  ringSpacing: 0.0065,
  /** Base radius at silence-gate level and at full level. */
  minRadius: 0.12,
  maxRadius: 1.05,
  /** How far the spectral "petals" push the surface, as a fraction of radius. */
  rippleDepth: 0.32,
  /** Fine surface grain added by noisy (unpitched) sound. */
  grainDepth: 0.06,
  /** How far pitch can push the ring centre away from the axis. */
  swayRadius: 0.55,
  /** Revolutions per second of the sway direction (gives the spiral). */
  swaySpin: 0.08,
  /** Level below which no new rings are added (silence pauses growth). */
  gate: 0.06,
  /** Height in millimetres of an exported STL, ready for a slicer. */
  printHeightMm: 120,
} as const;

export const RENDER = {
  maxPixelRatio: 2,
  bloomStrength: 0.38,
  bloomRadius: 0.35,
  bloomThreshold: 0.88,
  autoRotateSpeed: 0.6,
  maxSparks: 1500,
} as const;
