import { describe, expect, it } from 'vitest';
import { hslToRgb, srgbToLinear } from '../../src/sculpture/color';

describe('hslToRgb', () => {
  it.each([
    [0, { r: 1, g: 0, b: 0 }],
    [1 / 3, { r: 0, g: 1, b: 0 }],
    [2 / 3, { r: 0, g: 0, b: 1 }],
    [1, { r: 1, g: 0, b: 0 }],
    [-1 / 3, { r: 0, g: 0, b: 1 }],
  ])('hue %f at full saturation, half lightness', (h, rgb) => {
    const out = hslToRgb(h, 1, 0.5);
    expect(out.r).toBeCloseTo(rgb.r, 10);
    expect(out.g).toBeCloseTo(rgb.g, 10);
    expect(out.b).toBeCloseTo(rgb.b, 10);
  });

  it('is grey when unsaturated, and handles light colours', () => {
    expect(hslToRgb(0.3, 0, 0.42)).toEqual({ r: 0.42, g: 0.42, b: 0.42 });
    const pale = hslToRgb(0.6, 0.5, 0.8);
    for (const c of [pale.r, pale.g, pale.b]) expect(c).toBeGreaterThanOrEqual(0.6);
  });

  it('writes into the object it is given', () => {
    const out = { r: 0, g: 0, b: 0 };
    expect(hslToRgb(0, 1, 0.5, out)).toBe(out);
  });
});

describe('srgbToLinear', () => {
  it('matches the standard curve', () => {
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbToLinear(1)).toBeCloseTo(1, 10);
    expect(srgbToLinear(0.5)).toBeCloseTo(0.214, 3);
    expect(srgbToLinear(0.02)).toBeCloseTo(0.02 / 12.92, 10);
  });
});
