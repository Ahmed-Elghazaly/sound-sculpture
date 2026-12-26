import { describe, expect, it } from 'vitest';
import { FFT, SpectrumAnalyser, blackmanWindow } from '../../src/audio/fft';
import { sine } from '../signals';

describe('FFT', () => {
  it('turns an impulse into a flat spectrum', () => {
    const fft = new FFT(16);
    const re = new Float64Array(16);
    const im = new Float64Array(16);
    re[0] = 1;
    fft.transform(re, im);
    for (let k = 0; k < 16; k++) {
      expect(re[k]).toBeCloseTo(1, 12);
      expect(im[k]).toBeCloseTo(0, 12);
    }
  });

  it('puts a bin-centred cosine exactly in its bin', () => {
    const n = 64;
    const fft = new FFT(n);
    const re = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 5 * i) / n));
    const im = new Float64Array(n);
    fft.transform(re, im);
    expect(Math.hypot(re[5]!, im[5]!)).toBeCloseTo(n / 2, 9);
    expect(Math.hypot(re[6]!, im[6]!)).toBeCloseTo(0, 9);
  });

  it('preserves energy (Parseval)', () => {
    const n = 256;
    const fft = new FFT(n);
    const signal = Float64Array.from({ length: n }, (_, i) => Math.sin(i * 0.37) + 0.3 * Math.cos(i * 1.9));
    const time = signal.reduce((s, v) => s + v * v, 0);
    const im = new Float64Array(n);
    fft.transform(signal, im);
    let freq = 0;
    for (let k = 0; k < n; k++) freq += signal[k]! ** 2 + im[k]! ** 2;
    expect(freq / n).toBeCloseTo(time, 8);
  });

  it('requires a power-of-two size', () => {
    expect(() => new FFT(100)).toThrow(RangeError);
    expect(() => new FFT(1)).toThrow(RangeError);
  });
});

describe('blackmanWindow', () => {
  it('starts at zero and peaks at one in the middle', () => {
    const w = blackmanWindow(1024);
    expect(w[0]).toBeCloseTo(0, 10);
    expect(w[512]).toBeCloseTo(1, 10);
  });
});

describe('SpectrumAnalyser (AnalyserNode-compatible)', () => {
  it('reports a sine’s level like AnalyserNode does: amplitude / 2 × Blackman coherent gain', () => {
    const analyser = new SpectrumAnalyser(2048);
    const sampleRate = 48000;
    // A frequency exactly on bin 100 avoids scalloping loss.
    const hz = (100 * sampleRate) / 2048;
    const db = analyser.analyse(sine(hz, sampleRate, 2048, 0.5), new Float32Array(1024));
    const expected = 20 * Math.log10((0.5 / 2) * 0.42);
    expect(db[100]).toBeCloseTo(expected, 1);
    expect(analyser.binCount).toBe(1024);
  });

  it('gives −Infinity for silent bins', () => {
    const db = new SpectrumAnalyser(64).analyse(new Float32Array(64), new Float32Array(32));
    expect(db[3]).toBe(-Infinity);
  });
});
