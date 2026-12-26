import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SCULPTURE } from '../../src/config';
import { Sculpture } from '../../src/sculpture/Sculpture';
import { signedVolume } from '../../src/sculpture/tube';
import { frame } from '../frames';

const make = (): Sculpture => new Sculpture(new THREE.MeshBasicMaterial());

describe('Sculpture', () => {
  it('lays down rings at a fixed rate of sound time', () => {
    const sculpture = make();
    for (let i = 0; i < 60; i++) sculpture.feed(frame({ dt: 1 / 60 }), true);
    expect(sculpture.rings).toBe(SCULPTURE.ringsPerSecond);
    expect(sculpture.seconds).toBeCloseTo(1, 6);
    expect(sculpture.height).toBeCloseTo((SCULPTURE.ringsPerSecond - 1) * SCULPTURE.ringSpacing, 6);
  });

  it('grows the same at 20 fps as at 120 fps', () => {
    const grow = (fps: number): number => {
      const sculpture = make();
      for (let i = 0; i < fps * 2; i++) sculpture.feed(frame({ dt: 1 / fps }), true);
      return sculpture.rings;
    };
    expect(grow(20)).toBe(grow(120));
  });

  it('pauses in silence and while frozen', () => {
    const sculpture = make();
    sculpture.feed(frame({ level: SCULPTURE.gate / 2, dt: 1 }), true);
    sculpture.feed(frame({ dt: 1 }), false);
    expect(sculpture.rings).toBe(0);
    expect(sculpture.tip).toBeNull();
  });

  it('interpolates rings laid in one slow frame instead of repeating them', () => {
    const sculpture = make();
    sculpture.feed(frame({ level: 0.2 }), true);
    sculpture.feed(frame({ level: 1, dt: 4 / 30 }), true);
    const mesh = sculpture.toClosedMesh()!;
    const radiusOf = (ring: number): number =>
      Math.hypot(mesh.positions[ring * SCULPTURE.segments * 3]!, mesh.positions[ring * SCULPTURE.segments * 3 + 2]!);
    const radii = [1, 2, 3, 4].map(radiusOf);
    expect(new Set(radii.map((r) => r.toFixed(5))).size).toBe(4);
  });

  it('stops at its full size and reports progress', () => {
    const sculpture = make();
    const seconds = SCULPTURE.maxRings / SCULPTURE.ringsPerSecond;
    sculpture.feed(frame({ dt: seconds / 2 }), true);
    expect(sculpture.progress).toBeCloseTo(0.5, 2);
    sculpture.feed(frame({ dt: seconds }), true);
    expect(sculpture.isComplete).toBe(true);
    expect(sculpture.rings).toBe(SCULPTURE.maxRings);
    expect(sculpture.feed(frame(), true)).toBe(0);
  });

  it('exports a closed, outward-facing solid with no broken numbers', () => {
    const sculpture = make();
    for (let i = 0; i < 90; i++) {
      sculpture.feed(
        frame({
          midi: 50 + (i % 20),
          onset: i % 15 === 0 ? 1 : 0,
          noisiness: (i % 7) / 7,
          level: 0.3 + 0.6 * Math.abs(Math.sin(i / 9)),
        }),
        true,
      );
    }
    const mesh = sculpture.toClosedMesh()!;
    expect(mesh.positions.every(Number.isFinite)).toBe(true);
    expect(mesh.colors!.every((c) => c >= 0 && c <= 1)).toBe(true);
    expect(signedVolume(mesh.positions, mesh.indices)).toBeGreaterThan(0);
    expect(sculpture.maxExtent).toBeGreaterThan(SCULPTURE.minRadius);
    expect(sculpture.tip?.color).toBeInstanceOf(THREE.Color);
  });

  it('has nothing to export before two rings exist, and empties on reset', () => {
    const sculpture = make();
    expect(sculpture.toClosedMesh()).toBeNull();
    sculpture.feed(frame({ dt: 1 }), true);
    sculpture.reset();
    expect(sculpture.rings).toBe(0);
    expect(sculpture.seconds).toBe(0);
    expect(sculpture.toClosedMesh()).toBeNull();
    sculpture.dispose();
  });
});
