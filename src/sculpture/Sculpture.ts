import * as THREE from 'three';
import type { AudioFrame } from '../audio/types';
import { SCULPTURE } from '../config';
import { hslToRgb, srgbToLinear, type Rgb } from './color';
import { SculptMapper, copySpec, createSpec, lerpSpec, mean, surfaceRadius, type RingSpec } from './mapping';
import { buildClosedMesh, buildTubeIndices, computeRingNormals, indexCountFor, type ClosedMesh } from './tube';

/** The growing edge of the sculpture. */
export interface SculptureTip {
  readonly y: number;
  readonly radius: number;
  readonly centerX: number;
  readonly centerZ: number;
  readonly color: THREE.Color;
}

/** How many of the newest rings glow. */
const GLOW_RINGS = 10;

/**
 * The growing form. Geometry lives in fixed-size, preallocated buffers sized
 * for {@link SCULPTURE.maxRings}; adding a ring writes one row of vertices and
 * uploads only that slice to the GPU, so cost per frame stays flat no matter
 * how big the sculpture gets.
 */
export class Sculpture {
  readonly object = new THREE.Group();

  private readonly segments = SCULPTURE.segments;
  private readonly maxRings = SCULPTURE.maxRings;
  private readonly positions: Float32Array;
  private readonly normals: Float32Array;
  private readonly colors: Float32Array;
  private readonly positionAttr: THREE.BufferAttribute;
  private readonly normalAttr: THREE.BufferAttribute;
  private readonly colorAttr: THREE.BufferAttribute;
  private readonly body: THREE.BufferGeometry;
  private readonly glow: THREE.BufferGeometry;
  private readonly glowMaterial: THREE.MeshBasicMaterial;
  private readonly mapper = new SculptMapper();
  private readonly scratch: Rgb = { r: 0, g: 0, b: 0 };

  private ringCount = 0;
  private pending = 0;
  private soundTime = 0;
  private widest = 0;
  private lastSpec: RingSpec | null = null;
  private previous: RingSpec | null = null;
  private blend: RingSpec | null = null;
  private readonly tipColor = new THREE.Color();

  constructor(private readonly material: THREE.Material) {
    const vertexCount = this.maxRings * this.segments;
    this.positions = new Float32Array(vertexCount * 3);
    this.normals = new Float32Array(vertexCount * 3);
    this.colors = new Float32Array(vertexCount * 3);

    this.positionAttr = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.normalAttr = new THREE.BufferAttribute(this.normals, 3).setUsage(THREE.DynamicDrawUsage);
    this.colorAttr = new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage);
    const index = new THREE.BufferAttribute(buildTubeIndices(this.maxRings, this.segments), 1);

    this.body = new THREE.BufferGeometry();
    this.body.setAttribute('position', this.positionAttr);
    this.body.setAttribute('normal', this.normalAttr);
    this.body.setAttribute('color', this.colorAttr);
    this.body.setIndex(index);
    this.body.setDrawRange(0, 0);

    // The glow is a second geometry sharing the same GPU buffers, drawn over
    // just the newest rings with an additive, over-bright material that the
    // bloom pass turns into a soft light at the growing edge.
    this.glow = new THREE.BufferGeometry();
    this.glow.setAttribute('position', this.positionAttr);
    this.glow.setAttribute('normal', this.normalAttr);
    this.glow.setAttribute('color', this.colorAttr);
    this.glow.setIndex(index);
    this.glow.setDrawRange(0, 0);
    this.glowMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
      color: new THREE.Color(1.6, 1.6, 1.6),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      toneMapped: false,
    });

    const bodyMesh = new THREE.Mesh(this.body, material);
    const glowMesh = new THREE.Mesh(this.glow, this.glowMaterial);
    // The buffers are preallocated far beyond what is drawn, so the automatic
    // bounding sphere would be wrong; the camera framing handles visibility.
    bodyMesh.frustumCulled = false;
    glowMesh.frustumCulled = false;
    glowMesh.renderOrder = 1;
    this.object.add(bodyMesh, glowMesh);
  }

  get rings(): number {
    return this.ringCount;
  }

  get isComplete(): boolean {
    return this.ringCount >= this.maxRings;
  }

  /** 0..1 of the way to a finished sculpture. */
  get progress(): number {
    return this.ringCount / this.maxRings;
  }

  /** Seconds of sound sculpted so far. */
  get seconds(): number {
    return this.soundTime;
  }

  get height(): number {
    return Math.max(0, this.ringCount - 1) * SCULPTURE.ringSpacing;
  }

  /** Largest distance of any vertex from the axis, for camera framing. */
  get maxExtent(): number {
    return this.widest;
  }

  /** Height and colour of the growing edge, for sparks and lighting. */
  get tip(): SculptureTip | null {
    const spec = this.lastSpec;
    if (!spec) return null;
    return { y: this.height, radius: spec.radius, centerX: spec.centerX, centerZ: spec.centerZ, color: this.tipColor };
  }

  /**
   * Feed one analysed frame. When `growing` is true and the sound is above the
   * gate, rings are laid down at a fixed rate in *sound time*.
   * Returns the number of rings added.
   */
  feed(frame: AudioFrame, growing: boolean): number {
    this.glowMaterial.opacity += ((growing ? 0.1 + 0.55 * frame.level : 0) - this.glowMaterial.opacity) * 0.2;
    if (!growing || this.isComplete || frame.level < SCULPTURE.gate) return 0;

    this.soundTime += frame.dt;
    this.pending += frame.dt * SCULPTURE.ringsPerSecond;
    // A tiny tolerance stops float drift skipping a ring when dt × rate is exactly 1.
    const count = Math.min(Math.floor(this.pending + 1e-6), this.maxRings - this.ringCount);
    if (count <= 0) return 0;
    this.pending -= count;

    const target = this.mapper.update(frame, count / SCULPTURE.ringsPerSecond);
    if (!this.previous || this.previous.bands.length !== target.bands.length) {
      this.previous = copySpec(target, createSpec(target.bands.length));
      this.blend = createSpec(target.bands.length);
    }
    const firstDirty = Math.max(0, this.ringCount - 1);
    for (let i = 1; i <= count; i++) {
      // Interpolate from the last ring laid to this frame's target.
      const spec = lerpSpec(this.previous, target, i / count, this.blend!);
      this.writeRing(this.ringCount, spec);
      this.ringCount++;
      computeRingNormals(this.positions, this.normals, this.ringCount - 1, this.ringCount, this.segments);
      if (this.ringCount > 1) {
        computeRingNormals(this.positions, this.normals, this.ringCount - 2, this.ringCount, this.segments);
      }
    }
    copySpec(target, this.previous);
    this.lastSpec = this.previous;
    this.upload(firstDirty, this.ringCount - firstDirty);
    return count;
  }

  reset(): void {
    this.ringCount = 0;
    this.pending = 0;
    this.soundTime = 0;
    this.widest = 0;
    this.lastSpec = null;
    this.previous = null;
    this.mapper.reset();
    this.body.setDrawRange(0, 0);
    this.glow.setDrawRange(0, 0);
    this.glowMaterial.opacity = 0;
  }

  /** A watertight, coloured copy of the current form, for export. */
  toClosedMesh(): ClosedMesh | null {
    if (this.ringCount < 2) return null;
    return buildClosedMesh(this.positions, this.ringCount, this.segments, this.colors);
  }

  dispose(): void {
    this.body.dispose();
    this.glow.dispose();
    this.glowMaterial.dispose();
    this.material.dispose();
  }

  private writeRing(ring: number, spec: RingSpec): void {
    const segments = this.segments;
    const y = ring * SCULPTURE.ringSpacing;
    const bandMean = mean(spec.bands);
    const rgb = this.scratch;
    let base = ring * segments * 3;
    for (let s = 0; s < segments; s++) {
      const angle = (s / segments) * Math.PI * 2;
      const r = surfaceRadius(spec, angle, ring, bandMean);
      const x = spec.centerX + Math.cos(angle) * r;
      const z = spec.centerZ + Math.sin(angle) * r;
      this.positions[base] = x;
      this.positions[base + 1] = y;
      this.positions[base + 2] = z;
      this.widest = Math.max(this.widest, Math.hypot(x, z));

      // Crests of the surface are lit a little lighter than its valleys,
      // which reads as depth even before lighting is applied.
      const crest = Math.min(0.2, Math.max(-0.14, (r / spec.radius - 1) * 0.6));
      hslToRgb(spec.hue, spec.saturation, Math.min(0.85, spec.lightness + crest), rgb);
      this.colors[base] = srgbToLinear(rgb.r);
      this.colors[base + 1] = srgbToLinear(rgb.g);
      this.colors[base + 2] = srgbToLinear(rgb.b);
      base += 3;
    }
    hslToRgb(spec.hue, Math.max(0.5, spec.saturation), 0.6, rgb);
    this.tipColor.setRGB(rgb.r, rgb.g, rgb.b, THREE.SRGBColorSpace);
  }

  /** Upload only the rings that changed, then extend the draw ranges. */
  private upload(firstRing: number, count: number): void {
    const start = firstRing * this.segments * 3;
    const length = count * this.segments * 3;
    for (const attr of [this.positionAttr, this.normalAttr, this.colorAttr]) {
      // Ranges accumulate until the next render (Three.js merges and clears
      // them after uploading), so several feeds between two frames are all kept.
      attr.addUpdateRange(start, length);
      attr.needsUpdate = true;
    }
    const perRing = this.segments * 6;
    this.body.setDrawRange(0, indexCountFor(this.ringCount, this.segments));
    const glowFrom = Math.max(0, this.ringCount - 1 - GLOW_RINGS);
    this.glow.setDrawRange(glowFrom * perRing, (this.ringCount - 1 - glowFrom) * perRing);
  }
}
