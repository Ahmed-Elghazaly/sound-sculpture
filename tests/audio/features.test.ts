import { describe, expect, it } from 'vitest';
import {
  amplitudeToDb,
  bandLevels,
  dbToMagnitudes,
  logBandEdges,
  normalise,
  rms,
  spectralCentroid,
  spectralFlatness,
  spectralFlux,
} from '../../src/audio/features';
import { SpectrumAnalyser } from '../../src/audio/fft';
import { noise, sine } from '../signals';

const SR = 48000;
const spectrumOf = (signal: Float32Array): Float32Array =>
  new SpectrumAnalyser(2048).analyse(signal, new Float32Array(1024));
const magnitudesOf = (signal: Float32Array): Float32Array => {
  const db = spectrumOf(signal);
  return dbToMagnitudes(db, new Float32Array(db.length));
};

describe('rms and dB', () => {
  it('rms of a sine is amplitude / √2', () => {
    expect(rms(sine(440, SR, 4800, 0.8))).toBeCloseTo(0.8 / Math.SQRT2, 3);
  });

  it('rms of nothing is 0', () => {
    expect(rms([])).toBe(0);
  });

  it('converts amplitude to dBFS with a floor', () => {
    expect(amplitudeToDb(1)).toBeCloseTo(0, 10);
    expect(amplitudeToDb(0.1)).toBeCloseTo(-20, 10);
    expect(amplitudeToDb(0)).toBe(-120);
    expect(amplitudeToDb(1e-9, -90)).toBe(-90);
  });
});

describe('normalise', () => {
  it('maps and clamps', () => {
    expect(normalise(5, 0, 10)).toBe(0.5);
    expect(normalise(-5, 0, 10)).toBe(0);
    expect(normalise(50, 0, 10)).toBe(1);
    expect(normalise(3, 3, 3)).toBe(0);
  });
});

describe('dbToMagnitudes', () => {
  it('turns −Infinity (empty bins) into 0', () => {
    const out = dbToMagnitudes(new Float32Array([0, -20, -Infinity]), new Float32Array(3));
    expect(Array.from(out)).toEqual([1, expect.closeTo(0.1, 6) as number, 0]);
  });
});

describe('spectralCentroid', () => {
  it('equals the frequency of a lone spectral line', () => {
    const magnitudes = new Float32Array(1024);
    magnitudes[100] = 1;
    expect(spectralCentroid(magnitudes, SR)).toBeCloseTo((100 * SR) / 2048, 6);
  });

  it('is higher for a higher tone', () => {
    expect(spectralCentroid(magnitudesOf(sine(2000, SR, 2048)), SR)).toBeGreaterThan(
      spectralCentroid(magnitudesOf(sine(300, SR, 2048)), SR),
    );
  });

  it('is 0 for an empty spectrum', () => {
    expect(spectralCentroid(new Float32Array(16), SR)).toBe(0);
  });
});

describe('spectralFlatness', () => {
  it('is high for noise and near zero for a pure tone', () => {
    expect(spectralFlatness(magnitudesOf(noise(2048)), 4, 400)).toBeGreaterThan(0.4);
    expect(spectralFlatness(magnitudesOf(sine(440, SR, 2048)), 4, 400)).toBeLessThan(0.05);
  });

  it('is 0 for silence or an empty range', () => {
    expect(spectralFlatness(new Float32Array(64))).toBe(0);
    expect(spectralFlatness(new Float32Array(64), 10, 10)).toBe(0);
  });

  it('is exactly 1 for a perfectly flat spectrum', () => {
    expect(spectralFlatness(new Float32Array(64).fill(0.5))).toBeCloseTo(1, 6);
  });
});

describe('spectralFlux', () => {
  it('counts only rising energy', () => {
    const before = new Float32Array([0.5, 0.5, 0.5, 0.5]);
    const after = new Float32Array([1, 0, 0.5, 0.7]);
    expect(spectralFlux(after, before)).toBeCloseTo((0.5 + 0.2) / 4, 6);
    expect(spectralFlux(before, before)).toBe(0);
    expect(spectralFlux(new Float32Array(0), before)).toBe(0);
  });
});

describe('logBandEdges', () => {
  it('spaces bands by a constant ratio', () => {
    const edges = logBandEdges(4, 100, 1600);
    expect(Array.from(edges)).toEqual([100, 200, 400, 800, 1600].map((v) => expect.closeTo(v, 6) as number));
  });

  it('rejects bad ranges', () => {
    expect(() => logBandEdges(0, 100, 200)).toThrow(RangeError);
    expect(() => logBandEdges(4, 0, 200)).toThrow(RangeError);
    expect(() => logBandEdges(4, 300, 200)).toThrow(RangeError);
  });
});

describe('bandLevels', () => {
  it('puts a tone’s energy in the band that contains it', () => {
    const edges = logBandEdges(8, 100, 6400);
    const levels = bandLevels(spectrumOf(sine(1000, SR, 2048, 0.5)), SR, edges, -100, -20, new Float32Array(8));
    const loudest = levels.indexOf(Math.max(...levels));
    expect(edges[loudest]!).toBeLessThanOrEqual(1000);
    expect(edges[loudest + 1]!).toBeGreaterThan(1000);
    expect(levels[loudest]).toBeGreaterThan(0.5);
  });

  it('reads silence as 0 in every band', () => {
    const levels = bandLevels(
      new Float32Array(1024).fill(-Infinity),
      SR,
      logBandEdges(6, 80, 8000),
      -100,
      -20,
      new Float32Array(6),
    );
    expect(Array.from(levels)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});
