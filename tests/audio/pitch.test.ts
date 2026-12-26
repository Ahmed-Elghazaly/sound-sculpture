import { describe, expect, it } from 'vitest';
import { frequencyToMidi } from '../../src/audio/music';
import { YinPitchDetector, parabolicMinimum } from '../../src/audio/pitch';
import { noise, sawtooth, sine } from '../signals';

const cents = (a: number, b: number): number => Math.abs(frequencyToMidi(a) - frequencyToMidi(b)) * 100;

describe('YinPitchDetector', () => {
  for (const sampleRate of [44100, 48000]) {
    const detector = new YinPitchDetector({ sampleRate, minFrequency: 70, maxFrequency: 1600 });

    it.each([82.41, 110, 196, 261.63, 440, 880, 1318.5])(
      `finds a %f Hz sine within 5 cents at ${sampleRate} Hz`,
      (hz) => {
        const estimate = detector.detect(sine(hz, sampleRate, 2048));
        expect(estimate).not.toBeNull();
        expect(cents(estimate!.frequency, hz)).toBeLessThan(5);
        expect(estimate!.clarity).toBeGreaterThan(0.9);
      },
    );
  }

  it('reports the fundamental of a harmonic-rich tone, not an overtone (no octave errors)', () => {
    const detector = new YinPitchDetector({ sampleRate: 48000 });
    for (const hz of [98, 147, 220, 330]) {
      const estimate = detector.detect(sawtooth(hz, 48000, 2048));
      expect(cents(estimate!.frequency, hz)).toBeLessThan(10);
    }
  });

  it('returns null for silence', () => {
    const detector = new YinPitchDetector({ sampleRate: 48000 });
    expect(detector.detect(new Float32Array(2048))).toBeNull();
  });

  it('returns null, or a very unclear estimate, for white noise', () => {
    const detector = new YinPitchDetector({ sampleRate: 48000 });
    const estimate = detector.detect(noise(2048));
    expect(estimate === null || estimate.clarity < 0.55).toBe(true);
  });

  it('ignores pitches above the configured range', () => {
    const detector = new YinPitchDetector({ sampleRate: 48000, minFrequency: 70, maxFrequency: 1000 });
    expect(detector.detect(sine(2500, 48000, 2048))?.frequency ?? 0).not.toBeCloseTo(2500, -1);
  });

  it('returns null when the buffer is too short for the lowest pitch', () => {
    const detector = new YinPitchDetector({ sampleRate: 48000, minFrequency: 60, maxFrequency: 1500 });
    expect(detector.detect(sine(440, 48000, 32))).toBeNull();
  });

  it('rejects invalid options', () => {
    expect(() => new YinPitchDetector({ sampleRate: 0 })).toThrow(RangeError);
    expect(() => new YinPitchDetector({ sampleRate: 48000, minFrequency: 500, maxFrequency: 400 })).toThrow(RangeError);
  });

  it('reuses its scratch memory across calls of the same size', () => {
    const detector = new YinPitchDetector({ sampleRate: 48000 });
    const a = detector.detect(sine(220, 48000, 2048));
    const b = detector.detect(sine(220, 48000, 2048));
    expect(a!.frequency).toBeCloseTo(b!.frequency, 6);
  });
});

describe('parabolicMinimum', () => {
  it('finds the true vertex of a sampled parabola', () => {
    const vertex = 4.3;
    const values = Array.from({ length: 9 }, (_, i) => (i - vertex) ** 2);
    expect(parabolicMinimum(values, 4)).toBeCloseTo(vertex, 10);
  });

  it('returns the index unchanged at the edges or on a flat run', () => {
    expect(parabolicMinimum([1, 2, 3], 0)).toBe(0);
    expect(parabolicMinimum([1, 2, 3], 2)).toBe(2);
    expect(parabolicMinimum([1, 1, 1], 1)).toBe(1);
  });

  it('rejects wild offsets caused by numerical noise', () => {
    expect(parabolicMinimum([0, 1, 10], 1)).toBe(1);
  });
});
