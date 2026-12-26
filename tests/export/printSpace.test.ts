import { describe, expect, it } from 'vitest';
import { toPrintSpace } from '../../src/export/printSpace';
import { buildClosedMesh, signedVolume } from '../../src/sculpture/tube';

/** A lopsided cone, off-centre, so every part of the transform is exercised. */
function cone(): { positions: Float32Array; indices: Uint32Array } {
  const rings = 6;
  const segments = 12;
  const ring = new Float32Array(rings * segments * 3);
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const radius = 1 - r * 0.12;
      const i = (r * segments + s) * 3;
      ring[i] = 3 + Math.cos(a) * radius;
      ring[i + 1] = 2 + r * 0.4;
      ring[i + 2] = -1 + Math.sin(a) * radius;
    }
  }
  return buildClosedMesh(ring, rings, segments);
}

describe('toPrintSpace', () => {
  const mesh = cone();
  const printed = toPrintSpace(mesh.positions, 120);
  const axis = (k: number): number[] => Array.from(printed.filter((_, i) => i % 3 === k));

  it('stands on the build plate, Z up, at the requested height in mm', () => {
    expect(Math.min(...axis(2))).toBeCloseTo(0, 4);
    expect(Math.max(...axis(2))).toBeCloseTo(120, 3);
  });

  it('is centred on the plate', () => {
    expect(Math.min(...axis(0)) + Math.max(...axis(0))).toBeCloseTo(0, 3);
    expect(Math.min(...axis(1)) + Math.max(...axis(1))).toBeCloseTo(0, 3);
  });

  it('is a rotation, not a mirror: the solid still faces outwards', () => {
    const scale = 120 / 2;
    const before = signedVolume(mesh.positions, mesh.indices);
    expect(signedVolume(printed, mesh.indices)).toBeCloseTo(before * scale ** 3, -1);
  });

  it('leaves a flat (zero-height) input unscaled rather than dividing by zero', () => {
    expect(Array.from(toPrintSpace(Float32Array.from([1, 0, 1, 3, 0, 1]), 100))).toEqual([-1, -0, 0, 1, -0, 0]);
  });
});
