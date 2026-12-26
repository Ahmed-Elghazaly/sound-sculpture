import { describe, expect, it } from 'vitest';
import {
  buildClosedMesh,
  buildTubeIndices,
  computeRingNormals,
  indexCountFor,
  signedVolume,
} from '../../src/sculpture/tube';

/** A simple cylinder in ring-tube layout. */
function cylinder(rings: number, segments: number, radius = 1, spacing = 0.1): Float32Array {
  const out = new Float32Array(rings * segments * 3);
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const i = (r * segments + s) * 3;
      out[i] = Math.cos(a) * radius;
      out[i + 1] = r * spacing;
      out[i + 2] = Math.sin(a) * radius;
    }
  }
  return out;
}

describe('buildTubeIndices', () => {
  it('makes two triangles per quad, all within range', () => {
    const indices = buildTubeIndices(5, 8);
    expect(indices.length).toBe(indexCountFor(5, 8));
    expect(indices.length).toBe(4 * 8 * 6);
    expect(Math.max(...indices)).toBe(5 * 8 - 1);
  });

  it('is empty when there is nothing to join', () => {
    expect(buildTubeIndices(1, 8).length).toBe(0);
    expect(buildTubeIndices(4, 2).length).toBe(0);
    expect(indexCountFor(1, 8)).toBe(0);
  });
});

describe('buildClosedMesh', () => {
  const segments = 64;
  const rings = 20;
  const mesh = buildClosedMesh(cylinder(rings, segments), rings, segments);

  it('is watertight and consistently oriented (what a 3D printer needs)', () => {
    const directed = new Map<string, number>();
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const tri = [mesh.indices[t]!, mesh.indices[t + 1]!, mesh.indices[t + 2]!];
      for (let e = 0; e < 3; e++) {
        const key = `${tri[e]}>${tri[(e + 1) % 3]}`;
        directed.set(key, (directed.get(key) ?? 0) + 1);
      }
    }
    for (const [key, count] of directed) {
      expect(count).toBe(1); // no edge is used twice in the same direction
      const [a, b] = key.split('>');
      expect(directed.get(`${b}>${a}`)).toBe(1); // every edge has a twin going back
    }
  });

  it('faces outwards: positive volume close to πr²h', () => {
    const height = (rings - 1) * 0.1;
    const volume = signedVolume(mesh.positions, mesh.indices);
    expect(volume).toBeGreaterThan(0);
    expect(volume).toBeCloseTo(Math.PI * height, 1);
  });

  it('adds one centre vertex per cap, and caps colours too', () => {
    const colors = new Float32Array(rings * segments * 3).fill(0.5);
    const coloured = buildClosedMesh(cylinder(rings, segments), rings, segments, colors);
    expect(coloured.positions.length).toBe((rings * segments + 2) * 3);
    expect(coloured.colors!.length).toBe(coloured.positions.length);
    expect(coloured.colors!.at(-1)).toBeCloseTo(0.5, 6);
    expect(mesh.colors).toBeUndefined();
  });

  it('needs two rings', () => {
    expect(() => buildClosedMesh(cylinder(1, 8), 1, 8)).toThrow(RangeError);
  });
});

describe('computeRingNormals', () => {
  it('points straight out of a cylinder', () => {
    const segments = 32;
    const positions = cylinder(3, segments);
    const normals = new Float32Array(positions.length);
    computeRingNormals(positions, normals, 1, 3, segments);
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const i = (segments + s) * 3;
      expect(normals[i]).toBeCloseTo(Math.cos(a), 6);
      expect(normals[i + 1]).toBeCloseTo(0, 6);
      expect(normals[i + 2]).toBeCloseTo(Math.sin(a), 6);
    }
  });

  it('works for a lone ring and for the ends of the tube', () => {
    const segments = 16;
    const positions = cylinder(2, segments);
    const normals = new Float32Array(positions.length);
    computeRingNormals(positions, normals, 0, 1, segments);
    expect(normals[0]).toBeCloseTo(1, 6);
    computeRingNormals(positions, normals, 1, 2, segments);
    expect(Math.hypot(normals[segments * 3]!, normals[segments * 3 + 1]!, normals[segments * 3 + 2]!)).toBeCloseTo(
      1,
      6,
    );
  });
});
