/**
 * A compact radix-2 FFT and an AnalyserNode-compatible spectrum.
 *
 * The live app gets its spectrum from Web Audio's AnalyserNode. This module
 * reproduces the same numbers in plain TypeScript (Blackman window, |X|/N,
 * dB) so that audio rendered offline — the sculpture that grows behind the
 * start screen — and the test suite go through exactly the same feature
 * pipeline as the microphone.
 */

export class FFT {
  readonly size: number;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly reversed: Uint32Array;

  constructor(size: number) {
    if (size < 2 || (size & (size - 1)) !== 0) throw new RangeError('FFT size must be a power of two ≥ 2');
    this.size = size;
    this.cos = new Float64Array(size / 2);
    this.sin = new Float64Array(size / 2);
    for (let i = 0; i < size / 2; i++) {
      this.cos[i] = Math.cos((-2 * Math.PI * i) / size);
      this.sin[i] = Math.sin((-2 * Math.PI * i) / size);
    }
    const bits = Math.log2(size);
    this.reversed = new Uint32Array(size);
    for (let i = 0; i < size; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.reversed[i] = r;
    }
  }

  /** In-place forward transform of (re, im). */
  transform(re: Float64Array, im: Float64Array): void {
    const n = this.size;
    for (let i = 0; i < n; i++) {
      const j = this.reversed[i]!;
      if (j > i) {
        [re[i], re[j]] = [re[j]!, re[i]!];
        [im[i], im[j]] = [im[j]!, im[i]!];
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const step = n / len;
      for (let start = 0; start < n; start += len) {
        for (let k = 0; k < half; k++) {
          const wr = this.cos[k * step]!;
          const wi = this.sin[k * step]!;
          const a = start + k;
          const b = a + half;
          const xr = re[b]! * wr - im[b]! * wi;
          const xi = re[b]! * wi + im[b]! * wr;
          re[b] = re[a]! - xr;
          im[b] = im[a]! - xi;
          re[a] = re[a]! + xr;
          im[a] = im[a]! + xi;
        }
      }
    }
  }
}

/** Blackman window, as used by AnalyserNode. */
export function blackmanWindow(size: number): Float64Array {
  const w = new Float64Array(size);
  const a0 = 0.42;
  const a1 = 0.5;
  const a2 = 0.08;
  for (let i = 0; i < size; i++) {
    const x = (2 * Math.PI * i) / size;
    w[i] = a0 - a1 * Math.cos(x) + a2 * Math.cos(2 * x);
  }
  return w;
}

/**
 * Computes the same dB spectrum as `AnalyserNode.getFloatFrequencyData` with
 * `smoothingTimeConstant = 0`: Blackman-windowed FFT, magnitude / N, in dB.
 */
export class SpectrumAnalyser {
  private readonly fft: FFT;
  private readonly window: Float64Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;

  constructor(readonly fftSize: number) {
    this.fft = new FFT(fftSize);
    this.window = blackmanWindow(fftSize);
    this.re = new Float64Array(fftSize);
    this.im = new Float64Array(fftSize);
  }

  get binCount(): number {
    return this.fftSize / 2;
  }

  /** `samples` must hold at least `fftSize` values; `out` gets `fftSize / 2` dB values. */
  analyse(samples: Float32Array, out: Float32Array): Float32Array {
    const n = this.fftSize;
    for (let i = 0; i < n; i++) {
      this.re[i] = (samples[i] ?? 0) * this.window[i]!;
      this.im[i] = 0;
    }
    this.fft.transform(this.re, this.im);
    for (let k = 0; k < n / 2; k++) {
      const magnitude = Math.hypot(this.re[k]!, this.im[k]!) / n;
      out[k] = magnitude > 0 ? 20 * Math.log10(magnitude) : -Infinity;
    }
    return out;
  }
}
