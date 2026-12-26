/**
 * Colour maths kept free of Three.js so it can be unit-tested.
 * Three.js vertex colours are interpreted as *linear* RGB, so colours are
 * designed in sRGB HSL (what designers think in) and converted to linear.
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** HSL (all 0..1) → sRGB (0..1). */
export function hslToRgb(h: number, s: number, l: number, out: Rgb = { r: 0, g: 0, b: 0 }): Rgb {
  const hue = ((h % 1) + 1) % 1;
  if (s <= 0) {
    out.r = out.g = out.b = l;
    return out;
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  out.r = hueToChannel(p, q, hue + 1 / 3);
  out.g = hueToChannel(p, q, hue);
  out.b = hueToChannel(p, q, hue - 1 / 3);
  return out;
}

function hueToChannel(p: number, q: number, t: number): number {
  let x = t;
  if (x < 0) x += 1;
  if (x > 1) x -= 1;
  if (x < 1 / 6) return p + (q - p) * 6 * x;
  if (x < 1 / 2) return q;
  if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
  return p;
}

/** sRGB transfer function → linear light (IEC 61966-2-1). */
export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
