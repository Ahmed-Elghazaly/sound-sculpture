/**
 * Monophonic pitch detection with the YIN algorithm.
 *
 * Reference: A. de Cheveigné and H. Kawahara, "YIN, a fundamental frequency
 * estimator for speech and music", J. Acoust. Soc. Am. 111(4), 2002.
 *
 * Why YIN rather than picking the loudest FFT peak? The loudest partial of a
 * voice or instrument is often a harmonic (2×, 3× the fundamental), so a peak
 * picker jumps octaves constantly. YIN works in the time domain on the
 * signal's self-similarity, which follows the *perceived* pitch, and gives a
 * confidence measure ("clarity") for free.
 */

export interface PitchEstimate {
  /** Estimated fundamental frequency in Hz. */
  readonly frequency: number;
  /** 1 − aperiodicity at the chosen lag: 1 is a perfectly periodic signal. */
  readonly clarity: number;
}

export interface YinOptions {
  readonly sampleRate: number;
  /** Absolute threshold on the normalised difference (paper uses 0.10–0.15). */
  readonly threshold?: number;
  readonly minFrequency?: number;
  readonly maxFrequency?: number;
  /** RMS below which the buffer is considered silent and skipped. */
  readonly silenceRms?: number;
}

/**
 * Reusable YIN detector. Scratch memory is allocated once per buffer size, so
 * calling {@link detect} every frame produces no garbage.
 */
export class YinPitchDetector {
  private readonly sampleRate: number;
  private readonly threshold: number;
  private readonly minFrequency: number;
  private readonly maxFrequency: number;
  private readonly silenceRms: number;
  private diff = new Float32Array(0);

  constructor(options: YinOptions) {
    if (!(options.sampleRate > 0)) throw new RangeError('sampleRate must be positive');
    this.sampleRate = options.sampleRate;
    this.threshold = options.threshold ?? 0.15;
    this.minFrequency = options.minFrequency ?? 60;
    this.maxFrequency = options.maxFrequency ?? 1500;
    this.silenceRms = options.silenceRms ?? 1e-3;
    if (this.minFrequency >= this.maxFrequency) {
      throw new RangeError('minFrequency must be below maxFrequency');
    }
  }

  /**
   * Estimate the pitch of `buffer` (mono samples in −1..1).
   * Returns `null` for silence or sound with no clear periodicity.
   */
  detect(buffer: Float32Array): PitchEstimate | null {
    const n = buffer.length;
    // Integration window: half the buffer, so every lag up to n/2 is valid.
    const window = n >> 1;
    const tauMin = Math.max(2, Math.floor(this.sampleRate / this.maxFrequency));
    const tauMax = Math.min(window - 1, Math.ceil(this.sampleRate / this.minFrequency));
    if (tauMax <= tauMin + 2) return null;

    let energy = 0;
    for (let i = 0; i < n; i++) energy += buffer[i]! * buffer[i]!;
    if (Math.sqrt(energy / n) < this.silenceRms) return null;

    if (this.diff.length !== tauMax + 1) this.diff = new Float32Array(tauMax + 1);
    const d = this.diff;

    // Step 2: difference function d(τ) = Σ (x[j] − x[j+τ])².
    for (let tau = 1; tau <= tauMax; tau++) {
      let sum = 0;
      for (let j = 0; j < window; j++) {
        const delta = buffer[j]! - buffer[j + tau]!;
        sum += delta * delta;
      }
      d[tau] = sum;
    }

    // Step 3: cumulative mean normalised difference d'(τ). It starts at 1 and
    // dips towards 0 at lags where the signal repeats.
    d[0] = 1;
    let running = 0;
    for (let tau = 1; tau <= tauMax; tau++) {
      running += d[tau]!;
      d[tau] = running > 0 ? (d[tau]! * tau) / running : 1;
    }

    // Step 4: first lag under the threshold, then slide down to its local
    // minimum. Taking the *first* dip (not the deepest) avoids choosing a
    // multiple of the period, i.e. an octave-too-low error.
    let tau = -1;
    for (let t = tauMin; t <= tauMax; t++) {
      if (d[t]! < this.threshold) {
        while (t + 1 <= tauMax && d[t + 1]! < d[t]!) t++;
        tau = t;
        break;
      }
    }
    if (tau === -1) return null;

    // Step 5: parabolic interpolation around the minimum for sub-sample lag.
    const refined = parabolicMinimum(d, tau, tauMin, tauMax);
    const frequency = this.sampleRate / refined;
    if (frequency < this.minFrequency || frequency > this.maxFrequency) return null;
    return { frequency, clarity: clamp01(1 - d[tau]!) };
  }
}

/** Fit a parabola through (τ−1, τ, τ+1) and return the abscissa of its vertex. */
export function parabolicMinimum(values: ArrayLike<number>, index: number, lo = 0, hi = values.length - 1): number {
  if (index <= lo || index >= hi) return index;
  const a = values[index - 1]!;
  const b = values[index]!;
  const c = values[index + 1]!;
  const denominator = a - 2 * b + c;
  if (denominator === 0) return index;
  const offset = (0.5 * (a - c)) / denominator;
  // A well-formed minimum has |offset| ≤ 0.5; anything else is numerical noise.
  return Math.abs(offset) <= 0.5 ? index + offset : index;
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
