/**
 * Pure signal-feature functions. None of these touch Web Audio, so they are
 * fully unit-testable with synthetic signals.
 *
 * Conventions: `magnitudes` is a linear-magnitude spectrum of `fftSize / 2`
 * bins, bin k centred at k · sampleRate / fftSize Hz.
 */

/** Root-mean-square amplitude of a block of samples. */
export function rms(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!;
  return Math.sqrt(sum / samples.length);
}

/** Amplitude → dBFS, with a floor so silence is finite. */
export function amplitudeToDb(amplitude: number, floorDb = -120): number {
  if (amplitude <= 0) return floorDb;
  return Math.max(floorDb, 20 * Math.log10(amplitude));
}

/** Map `value` from [lo, hi] to [0, 1], clamped. */
export function normalise(value: number, lo: number, hi: number): number {
  if (hi === lo) return 0;
  const t = (value - lo) / (hi - lo);
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** Convert an AnalyserNode dB spectrum to linear magnitudes, in place into `out`. */
export function dbToMagnitudes(db: Float32Array, out: Float32Array): Float32Array {
  for (let i = 0; i < db.length; i++) {
    const v = db[i]!;
    out[i] = Number.isFinite(v) ? 10 ** (v / 20) : 0;
  }
  return out;
}

/**
 * Spectral centroid in Hz: the "centre of mass" of the spectrum. Correlates
 * strongly with perceived brightness (an "ee" vowel is brighter than "oo").
 */
export function spectralCentroid(magnitudes: Float32Array, sampleRate: number): number {
  const binHz = sampleRate / (magnitudes.length * 2);
  let weighted = 0;
  let total = 0;
  for (let k = 1; k < magnitudes.length; k++) {
    const m = magnitudes[k]!;
    weighted += m * k * binHz;
    total += m;
  }
  return total > 0 ? weighted / total : 0;
}

/**
 * Spectral flatness (Wiener entropy) over a bin range: geometric mean divided
 * by arithmetic mean of the power spectrum. ≈1 for white noise, ≈0 for a pure
 * tone. Computed in the log domain for numerical stability.
 */
export function spectralFlatness(magnitudes: Float32Array, fromBin = 1, toBin = magnitudes.length): number {
  const eps = 1e-12;
  let logSum = 0;
  let sum = 0;
  let count = 0;
  for (let k = Math.max(0, fromBin); k < Math.min(toBin, magnitudes.length); k++) {
    const power = magnitudes[k]! * magnitudes[k]! + eps;
    logSum += Math.log(power);
    sum += power;
    count++;
  }
  if (count === 0 || sum <= eps * count * 1.0001) return 0;
  const geometric = Math.exp(logSum / count);
  const arithmetic = sum / count;
  return Math.min(1, geometric / arithmetic);
}

/**
 * Positive spectral flux between two normalised spectra: how much new energy
 * appeared since the last frame. A classic, cheap onset detector — plucks,
 * consonants and drum hits spike it; a sustained note does not.
 */
export function spectralFlux(current: Float32Array, previous: Float32Array): number {
  const n = Math.min(current.length, previous.length);
  if (n === 0) return 0;
  let flux = 0;
  for (let i = 0; i < n; i++) {
    const rise = current[i]! - previous[i]!;
    if (rise > 0) flux += rise;
  }
  return flux / n;
}

/**
 * Edges (in Hz) of `count` logarithmically spaced bands between `minHz` and
 * `maxHz`. Log spacing matches hearing: each band spans the same musical
 * interval, so bass and treble get equal visual weight.
 */
export function logBandEdges(count: number, minHz: number, maxHz: number): Float64Array {
  if (count < 1) throw new RangeError('count must be ≥ 1');
  if (!(minHz > 0 && maxHz > minHz)) throw new RangeError('need 0 < minHz < maxHz');
  const edges = new Float64Array(count + 1);
  const ratio = Math.log(maxHz / minHz);
  for (let i = 0; i <= count; i++) edges[i] = minHz * Math.exp((ratio * i) / count);
  return edges;
}

/**
 * Average a dB spectrum into log bands and normalise each to 0..1 against a
 * dB window. Averaging is done on *power*, not on dB: a band holding one
 * strong harmonic should read as loud, not be diluted by the quiet bins
 * around it. Bands narrower than one FFT bin take the bin they fall in, so
 * low bands are never empty.
 */
export function bandLevels(
  dbSpectrum: Float32Array,
  sampleRate: number,
  edges: Float64Array,
  minDb: number,
  maxDb: number,
  out: Float32Array,
): Float32Array {
  const binHz = sampleRate / (dbSpectrum.length * 2);
  const lastBin = dbSpectrum.length - 1;
  for (let b = 0; b < edges.length - 1; b++) {
    let lo = Math.floor(edges[b]! / binHz);
    let hi = Math.floor(edges[b + 1]! / binHz);
    lo = Math.min(Math.max(lo, 0), lastBin);
    hi = Math.min(Math.max(hi, lo), lastBin);
    let power = 0;
    for (let k = lo; k <= hi; k++) {
      const v = dbSpectrum[k]!;
      if (Number.isFinite(v)) power += 10 ** (v / 10);
    }
    const meanPower = power / (hi - lo + 1);
    out[b] = meanPower > 0 ? normalise(10 * Math.log10(meanPower), minDb, maxDb) : 0;
  }
  return out;
}
