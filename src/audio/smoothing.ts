/**
 * Frame-rate-independent smoothing.
 *
 * A naive `value += (target − value) * 0.1` behaves differently at 30, 60 and
 * 120 fps. Expressing smoothing as a time constant τ and deriving the blend
 * factor from the real frame time (α = 1 − e^(−dt/τ)) makes a 120 Hz display
 * look identical to a 60 Hz one.
 */

/** Blend factor for an exponential moving average with time constant `tau`. */
export function smoothingAlpha(dt: number, tau: number): number {
  if (tau <= 0) return 1;
  if (dt <= 0) return 0;
  return 1 - Math.exp(-dt / tau);
}

/** Exponential follower with separate attack (rising) and release (falling) times. */
export class EnvelopeFollower {
  private current: number;

  constructor(
    private readonly attack: number,
    private readonly release: number,
    initial = 0,
  ) {
    this.current = initial;
  }

  get value(): number {
    return this.current;
  }

  update(target: number, dt: number): number {
    const tau = target > this.current ? this.attack : this.release;
    this.current += (target - this.current) * smoothingAlpha(dt, tau);
    return this.current;
  }

  reset(value = 0): void {
    this.current = value;
  }
}

/** Median of a small array (copies, so the input is untouched). */
export function median(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Stabilises a stream of raw pitch estimates (in MIDI note numbers):
 *  1. a short median filter rejects single-frame octave errors,
 *  2. the last good pitch is held through brief unvoiced gaps (consonants,
 *     breaths) so colour doesn't flash grey mid-phrase,
 *  3. an exponential glide removes jitter while still following vibrato.
 */
export class PitchStabiliser {
  private readonly history: number[] = [];
  private smoothed: number | null = null;
  private silentFor = 0;

  constructor(
    private readonly window: number,
    private readonly holdSeconds: number,
    private readonly tau: number,
  ) {}

  update(rawMidi: number | null, dt: number): number | null {
    if (rawMidi === null || !Number.isFinite(rawMidi)) {
      this.silentFor += dt;
      if (this.silentFor > this.holdSeconds) this.reset();
      return this.smoothed;
    }
    this.silentFor = 0;
    this.history.push(rawMidi);
    if (this.history.length > this.window) this.history.shift();
    const target = median(this.history);
    // Snap on big leaps (a new note), glide on small ones (vibrato, drift).
    if (this.smoothed === null || Math.abs(target - this.smoothed) > 1.5) {
      this.smoothed = target;
    } else {
      this.smoothed += (target - this.smoothed) * smoothingAlpha(dt, this.tau);
    }
    return this.smoothed;
  }

  reset(): void {
    this.history.length = 0;
    this.smoothed = null;
    this.silentFor = 0;
  }
}
