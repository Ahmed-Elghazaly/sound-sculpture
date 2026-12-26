import type { AudioFrame } from '../src/audio/types';

/** Build an AudioFrame for tests, with sensible defaults. */
export function frame(overrides: Partial<AudioFrame> = {}): AudioFrame {
  return {
    time: 0,
    dt: 1 / 30,
    level: 0.6,
    db: -20,
    pitchHz: 220,
    midi: 57,
    clarity: 0.9,
    brightness: 0.5,
    noisiness: 0.1,
    onset: 0,
    bands: new Float32Array(24).fill(0.4),
    ...overrides,
  };
}
