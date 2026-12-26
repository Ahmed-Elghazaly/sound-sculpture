import { describe, expect, it } from 'vitest';
import { SCULPTURE } from '../../src/config';
import {
  SculptMapper,
  copySpec,
  createSpec,
  grainNoise,
  lerpSpec,
  mean,
  petalWave,
  sampleBands,
  surfaceRadius,
} from '../../src/sculpture/mapping';
import { frame } from '../frames';

const settle = (mapper: SculptMapper, f = frame(), rings = 30): ReturnType<SculptMapper['update']> => {
  let spec = mapper.update(f, 1 / 30);
  for (let i = 1; i < rings; i++) spec = mapper.update(f, 1 / 30);
  return spec;
};

describe('SculptMapper', () => {
  it('makes louder sound wider', () => {
    const quiet = settle(new SculptMapper(), frame({ level: 0.2 })).radius;
    const loud = settle(new SculptMapper(), frame({ level: 0.9 })).radius;
    expect(loud).toBeGreaterThan(quiet);
    expect(quiet).toBeGreaterThanOrEqual(SCULPTURE.minRadius);
    expect(loud).toBeLessThanOrEqual(SCULPTURE.maxRadius);
  });

  it('makes brighter sound grow more petals, from 3 to 10', () => {
    expect(settle(new SculptMapper(), frame({ brightness: 0 })).petals).toBe(3);
    expect(settle(new SculptMapper(), frame({ brightness: 1 })).petals).toBe(10);
  });

  it('greys out noise and saturates clear tones', () => {
    const breath = settle(new SculptMapper(), frame({ midi: null, pitchHz: null, clarity: 0, noisiness: 1 }));
    const tone = settle(new SculptMapper(), frame({ clarity: 1, noisiness: 0 }));
    expect(breath.saturation).toBeLessThan(0.15);
    expect(tone.saturation).toBeGreaterThan(0.9);
    expect(breath.grain).toBeGreaterThan(tone.grain);
  });

  it('colours by pitch and keeps the last colour through unpitched sound', () => {
    const mapper = new SculptMapper();
    const sung = settle(mapper, frame({ midi: 60 })).hue;
    const after = settle(mapper, frame({ midi: null, pitchHz: null }), 5).hue;
    expect(after).toBeCloseTo(sung, 6);
  });

  it('sways further from the axis for higher notes', () => {
    const offset = (midi: number): number => {
      const spec = settle(new SculptMapper(), frame({ midi, level: 0.8 }), 120);
      return Math.hypot(spec.centerX, spec.centerZ);
    };
    expect(offset(80)).toBeGreaterThan(offset(50));
  });

  it('is deterministic: the same performance makes the same sculpture', () => {
    const play = (): number[] => {
      const mapper = new SculptMapper();
      return [50, 55, 62, 69, 74].flatMap((midi) => {
        const s = settle(mapper, frame({ midi, onset: midi % 2 ? 1 : 0 }), 10);
        return [s.radius, s.centerX, s.twist, s.hue];
      });
    };
    expect(play()).toEqual(play());
  });

  it('forgets everything on reset', () => {
    const mapper = new SculptMapper();
    settle(mapper, frame({ midi: 80 }), 100);
    mapper.reset();
    const spec = mapper.update(frame({ midi: null, pitchHz: null }), 0);
    expect(spec.centerX).toBe(0);
    expect(spec.twist).toBe(0);
  });

  it('copes with a change in band count', () => {
    const mapper = new SculptMapper();
    mapper.update(frame(), 1 / 30);
    expect(mapper.update(frame({ bands: new Float32Array(8) }), 1 / 30).bands.length).toBe(8);
  });
});

describe('surface helpers', () => {
  it('mirrors the band profile so the form is symmetric', () => {
    const bands = Float32Array.from([0, 0.2, 0.5, 0.9, 1]);
    for (const a of [0.3, 1, 2, 2.9]) expect(sampleBands(bands, a)).toBeCloseTo(sampleBands(bands, Math.PI * 2 - a), 6);
    expect(sampleBands(bands, 0)).toBe(0);
    expect(sampleBands(bands, Math.PI)).toBeCloseTo(1, 6);
    expect(sampleBands(new Float32Array(0), 1)).toBe(0);
    expect(sampleBands(Float32Array.from([0.7]), 1)).toBeCloseTo(0.7, 6);
  });

  it('draws whole petals for whole counts and blends between counts', () => {
    expect(petalWave(0.4, 5)).toBeCloseTo(Math.cos(2), 10);
    const between = petalWave(0.4, 5.5);
    expect(between).toBeCloseTo((Math.cos(2) + Math.cos(2.4)) / 2, 10);
  });

  it('keeps grain within −1..1', () => {
    for (let i = 0; i < 200; i++) expect(Math.abs(grainNoise(i * 0.11, i))).toBeLessThanOrEqual(1);
  });

  it('never lets the surface collapse or turn inside out', () => {
    const spec = createSpec(4);
    Object.assign(spec, { radius: 0.05, petalDepth: 5, grain: 5, kick: -5 });
    spec.bands.set([0, 1, 0, 1]);
    for (let a = 0; a < Math.PI * 2; a += 0.05)
      expect(surfaceRadius(spec, a, 3, mean(spec.bands))).toBeGreaterThanOrEqual(0.02);
  });

  it('averages bands', () => {
    expect(mean(Float32Array.from([1, 2, 3]))).toBe(2);
    expect(mean(new Float32Array(0))).toBe(0);
  });
});

describe('lerpSpec / copySpec', () => {
  it('blends every field, taking the short way round the colour wheel', () => {
    const a = createSpec(2);
    const b = createSpec(2);
    Object.assign(a, { radius: 1, hue: 0.95 });
    Object.assign(b, { radius: 2, hue: 0.05 });
    a.bands.set([0, 1]);
    b.bands.set([1, 0]);
    const mid = lerpSpec(a, b, 0.5, createSpec(2));
    expect(mid.radius).toBe(1.5);
    expect(mid.hue).toBeCloseTo(0, 6);
    expect(Array.from(mid.bands)).toEqual([0.5, 0.5]);
    const copy = copySpec(b, createSpec(2));
    expect(copy.radius).toBe(2);
    expect(copy.hue).toBeCloseTo(0.05, 10);
    expect(Array.from(copy.bands)).toEqual([1, 0]);
    expect(copy.bands).not.toBe(b.bands);
  });
});
