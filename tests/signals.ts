/** Synthetic test signals. */

export function sine(frequency: number, sampleRate: number, length: number, amplitude = 0.5, phase = 0): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = amplitude * Math.sin(phase + (2 * Math.PI * frequency * i) / sampleRate);
  return out;
}

/** A band-limited sawtooth: rich in harmonics, like a voice or bowed string. */
export function sawtooth(frequency: number, sampleRate: number, length: number, amplitude = 0.5): Float32Array {
  const out = new Float32Array(length);
  const harmonics = Math.floor(sampleRate / 2 / frequency);
  for (let h = 1; h <= harmonics; h++) {
    const a = ((amplitude * 2) / (Math.PI * h)) * (h % 2 === 0 ? -1 : 1);
    for (let i = 0; i < length; i++) out[i]! += a * Math.sin((2 * Math.PI * frequency * h * i) / sampleRate);
  }
  return out;
}

/** Deterministic white noise (xorshift), so tests never flake. */
export function noise(length: number, amplitude = 0.5, seed = 1234567): Float32Array {
  const out = new Float32Array(length);
  let x = seed >>> 0;
  for (let i = 0; i < length; i++) {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    out[i] = amplitude * ((x / 0xffffffff) * 2 - 1);
  }
  return out;
}
