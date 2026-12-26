import type { AudioFrame } from '../audio/types';
import { lerpHue, pitchHue } from '../audio/music';
import { normalise } from '../audio/features';
import { SCULPTURE } from '../config';
import { EnvelopeFollower, smoothingAlpha } from '../audio/smoothing';

/**
 * Everything needed to draw one ring of the sculpture. A ring is a closed loop
 * of vertices around the vertical axis; stacking rings over time builds the
 * form, the way a potter's wheel builds a vase.
 */
export interface RingSpec {
  /** Mean radius before surface detail (world units). */
  radius: number;
  /** Offset of the ring's centre from the vertical axis. */
  centerX: number;
  centerZ: number;
  /** Rotation of the surface pattern around the axis, radians. */
  twist: number;
  /** Petal count, fractional values blend between neighbours (≥ 2). */
  petals: number;
  /** Depth of the petals as a fraction of radius. */
  petalDepth: number;
  /** Depth of fine surface grain (noisy sound). */
  grain: number;
  /** One-off outward push on an attack. */
  kick: number;
  /** Ring colour in HSL, 0..1. */
  hue: number;
  saturation: number;
  lightness: number;
  /** Spectral profile wrapped around the ring (0..1 per band). */
  readonly bands: Float32Array;
}

/**
 * The art direction: a stateful translator from sound to ring shapes.
 *
 * | Sound                    | Form                                          |
 * |--------------------------|-----------------------------------------------|
 * | loudness                 | radius: louder is wider                       |
 * | pitch                    | hue (circle of fifths), sway away from axis,  |
 * |                          | and twist direction                           |
 * | brightness (centroid)    | petal count: mellow = few soft lobes,         |
 * |                          | bright = many fine flutes                     |
 * | spectrum (24 bands)      | the ring's profile, mirrored for symmetry     |
 * | noisiness (flatness)     | surface grain and a silvery, desaturated tone |
 * | clarity (periodicity)    | colour saturation                             |
 * | onsets (spectral flux)   | a ridge on the surface (and sparks, elsewhere)|
 *
 * State is advanced by *sound time* (`growthDt`), not wall-clock time, so the
 * finished shape depends only on what was played, not on when you paused.
 */
export class SculptMapper {
  private swayAngle = 0;
  private twist = 0;
  private centerX = 0;
  private centerZ = 0;
  private hue = 0.52;
  private hueKnown = false;
  private readonly width = new EnvelopeFollower(0.07, 0.35);
  private spec: RingSpec | null = null;

  update(frame: AudioFrame, growthDt: number): RingSpec {
    const pitchNorm = frame.midi === null ? 0.5 : normalise(frame.midi, 43, 86);
    // Hue glides over ~0.12 s so a note change blends over a few rings
    // instead of printing a hard stripe.
    if (frame.midi !== null) {
      const hue = pitchHue(frame.midi);
      this.hue = this.hueKnown ? lerpHue(this.hue, hue, smoothingAlpha(growthDt, 0.12)) : hue;
      this.hueKnown = true;
    }

    // Sway: the centre drifts out along a slowly spinning direction. Higher
    // notes swing further out, so a melody draws a spiralling, coral-like form.
    this.swayAngle += growthDt * Math.PI * 2 * SCULPTURE.swaySpin;
    const sway = SCULPTURE.swayRadius * (frame.midi === null ? 0 : pitchNorm - 0.2) * frame.level;
    const centerAlpha = smoothingAlpha(growthDt, 0.35);
    this.centerX += (Math.cos(this.swayAngle) * sway - this.centerX) * centerAlpha;
    this.centerZ += (Math.sin(this.swayAngle) * sway - this.centerZ) * centerAlpha;

    // Twist: high notes wind the flutes one way, low notes the other.
    this.twist += growthDt * (pitchNorm - 0.5) * 2.4;

    // Width follows loudness through its own, slower envelope, so a sharp
    // attack swells the surface over a few rings instead of making a flange.
    const level = this.width.update(frame.level, growthDt);
    const eased = 1 - (1 - level) ** 2;
    if (!this.spec || this.spec.bands.length !== frame.bands.length) {
      this.spec = createSpec(frame.bands.length);
    }
    // The spec object is reused every ring to avoid per-frame allocations.
    const spec = this.spec;
    // The ring profile is smoothed again at sculpting rate for a calmer surface.
    const bandAlpha = smoothingAlpha(growthDt, 0.15);
    for (let i = 0; i < spec.bands.length; i++) {
      spec.bands[i] = spec.bands[i]! + (frame.bands[i]! - spec.bands[i]!) * bandAlpha;
    }
    spec.radius = SCULPTURE.minRadius + (SCULPTURE.maxRadius - SCULPTURE.minRadius) * eased;
    spec.centerX = this.centerX;
    spec.centerZ = this.centerZ;
    spec.twist = this.twist;
    spec.petals = 3 + frame.brightness * 7;
    spec.petalDepth = SCULPTURE.rippleDepth * (0.25 + 0.75 * frame.clarity) * (0.4 + 0.6 * level);
    spec.grain = SCULPTURE.grainDepth * frame.noisiness;
    spec.kick = 0.08 * frame.onset;
    spec.hue = this.hue;
    spec.saturation = clamp(0.1 + 0.85 * frame.clarity * (1 - 0.7 * frame.noisiness), 0, 1);
    spec.lightness = 0.3 + 0.16 * level;
    return spec;
  }

  reset(): void {
    this.swayAngle = 0;
    this.twist = 0;
    this.centerX = 0;
    this.centerZ = 0;
    this.hue = 0.52;
    this.hueKnown = false;
    this.width.reset();
    this.spec = null;
  }
}

/** Copy every field of `from` into `to` (band arrays must be the same length). */
export function copySpec(from: RingSpec, to: RingSpec): RingSpec {
  return lerpSpec(from, from, 0, to);
}

/**
 * Blend two ring specs. When a slow frame has to lay down several rings at
 * once, the in-between rings are interpolated rather than repeated, so a
 * 20 fps laptop grows the same smooth surface as a 120 fps one.
 */
export function lerpSpec(a: RingSpec, b: RingSpec, t: number, out: RingSpec): RingSpec {
  const mix = (x: number, y: number): number => x + (y - x) * t;
  out.radius = mix(a.radius, b.radius);
  out.centerX = mix(a.centerX, b.centerX);
  out.centerZ = mix(a.centerZ, b.centerZ);
  out.twist = mix(a.twist, b.twist);
  out.petals = mix(a.petals, b.petals);
  out.petalDepth = mix(a.petalDepth, b.petalDepth);
  out.grain = mix(a.grain, b.grain);
  out.kick = mix(a.kick, b.kick);
  out.hue = lerpHue(a.hue, b.hue, t);
  out.saturation = mix(a.saturation, b.saturation);
  out.lightness = mix(a.lightness, b.lightness);
  const n = Math.min(a.bands.length, b.bands.length, out.bands.length);
  for (let i = 0; i < n; i++) out.bands[i] = mix(a.bands[i]!, b.bands[i]!);
  return out;
}

export function createSpec(bandCount: number): RingSpec {
  return {
    radius: 0,
    centerX: 0,
    centerZ: 0,
    twist: 0,
    petals: 3,
    petalDepth: 0,
    grain: 0,
    kick: 0,
    hue: 0,
    saturation: 0,
    lightness: 0,
    bands: new Float32Array(bandCount),
  };
}

/** Sample a band profile wrapped around the ring, mirrored so the form is bilaterally symmetric. */
export function sampleBands(bands: Float32Array, angle: number): number {
  if (bands.length === 0) return 0;
  if (bands.length === 1) return bands[0]!;
  const turns = (((angle / (Math.PI * 2)) % 1) + 1) % 1;
  const u = turns < 0.5 ? turns * 2 : 2 - turns * 2; // 0 → 1 → 0 around the ring
  const x = u * (bands.length - 1);
  const i = Math.floor(x);
  const t = x - i;
  const a = bands[i]!;
  const b = bands[Math.min(i + 1, bands.length - 1)]!;
  return a + (b - a) * t;
}

/** Petal profile in −1..1 with a fractional petal count blended smoothly. */
export function petalWave(angle: number, petals: number): number {
  const k = Math.floor(petals);
  const t = petals - k;
  return Math.cos(angle * k) * (1 - t) + Math.cos(angle * (k + 1)) * t;
}

/** Smooth, deterministic surface grain in about −1..1. */
export function grainNoise(angle: number, ring: number): number {
  return 0.5 * Math.sin(angle * 23 + ring * 0.9) + 0.5 * Math.sin(angle * 41 - ring * 1.7);
}

/**
 * Radius of the surface at `angle` for a ring. Never returns less than a small
 * positive value, so the tube can't turn inside out (which would break 3D
 * printing).
 */
export function surfaceRadius(spec: RingSpec, angle: number, ring: number, bandMean: number): number {
  const a = angle - spec.twist;
  const profile = (sampleBands(spec.bands, a) - bandMean) * 0.9;
  const petal = petalWave(a, spec.petals) * spec.petalDepth * 0.5;
  const grain = grainNoise(angle, ring) * spec.grain;
  const r = spec.radius * (1 + profile * SCULPTURE.rippleDepth + petal + grain + spec.kick);
  return Math.max(0.02, r);
}

export function mean(values: Float32Array): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i]!;
  return sum / values.length;
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}
