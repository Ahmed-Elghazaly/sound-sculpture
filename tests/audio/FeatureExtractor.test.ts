import { describe, expect, it } from 'vitest';
import { FeatureExtractor } from '../../src/audio/FeatureExtractor';
import { SpectrumAnalyser } from '../../src/audio/fft';
import type { AudioFrame } from '../../src/audio/types';
import { noise, sawtooth, sine } from '../signals';

const SR = 48000;
const SIZE = 2048;

/** Run a steady signal through the full pipeline for `frames` frames at 60 fps. */
function run(signal: Float32Array, frames = 30, extractor = new FeatureExtractor(SR, SIZE / 2)): AudioFrame {
  const analyser = new SpectrumAnalyser(SIZE);
  const spectrum = new Float32Array(SIZE / 2);
  let frame: AudioFrame | null = null;
  for (let i = 0; i < frames; i++) {
    analyser.analyse(signal, spectrum);
    frame = extractor.process(signal, spectrum, i / 60, 1 / 60);
  }
  return frame!;
}

describe('FeatureExtractor (whole analysis pipeline)', () => {
  it('reads a sung A3 as A3, loud and clear', () => {
    const frame = run(sawtooth(220, SR, SIZE, 0.3));
    expect(frame.midi).toBeCloseTo(57, 1);
    expect(frame.pitchHz).toBeCloseTo(220, 0);
    expect(frame.level).toBeGreaterThan(0.6);
    expect(frame.clarity).toBeGreaterThan(0.8);
  });

  it('reads silence as silence', () => {
    const frame = run(new Float32Array(SIZE));
    expect(frame.level).toBe(0);
    expect(frame.midi).toBeNull();
    expect(frame.pitchHz).toBeNull();
    expect(frame.clarity).toBe(0);
  });

  it('hears noise as noisy and unpitched, and a tone as neither', () => {
    const hiss = run(noise(SIZE, 0.3));
    const tone = run(sine(330, SR, SIZE, 0.3));
    expect(hiss.noisiness).toBeGreaterThan(0.6);
    expect(tone.noisiness).toBeLessThan(0.2);
    expect(hiss.clarity).toBeLessThan(0.3);
  });

  it('hears a high, bright tone as brighter than a low, dark one', () => {
    expect(run(sine(3000, SR, SIZE, 0.3)).brightness).toBeGreaterThan(run(sine(150, SR, SIZE, 0.3)).brightness);
  });

  it('spikes the onset on an attack after silence, then lets it decay', () => {
    const extractor = new FeatureExtractor(SR, SIZE / 2);
    run(new Float32Array(SIZE), 10, extractor);
    const attack = run(sawtooth(196, SR, SIZE, 0.4), 2, extractor);
    const sustained = run(sawtooth(196, SR, SIZE, 0.4), 60, extractor);
    expect(attack.onset).toBeGreaterThan(0.3);
    expect(sustained.onset).toBeLessThan(attack.onset / 4);
  });

  it('keeps every normalised feature in 0..1', () => {
    for (const signal of [noise(SIZE, 1), sawtooth(80, SR, SIZE, 1), sine(1500, SR, SIZE, 1)]) {
      const frame = run(signal, 10);
      for (const value of [
        frame.level,
        frame.clarity,
        frame.brightness,
        frame.noisiness,
        frame.onset,
        ...frame.bands,
      ]) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
  });

  it('starts from scratch after reset', () => {
    const extractor = new FeatureExtractor(SR, SIZE / 2);
    run(sawtooth(220, SR, SIZE, 0.3), 30, extractor);
    extractor.reset();
    const frame = run(new Float32Array(SIZE), 1, extractor);
    expect(frame.level).toBe(0);
    expect(frame.midi).toBeNull();
  });
});
