// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { exportGlb, exportStl } from '../../src/export/exporters';
import { buildClosedMesh } from '../../src/sculpture/tube';

function tube(): ReturnType<typeof buildClosedMesh> {
  const rings = 4;
  const segments = 8;
  const positions = new Float32Array(rings * segments * 3);
  const colors = new Float32Array(positions.length).fill(0.6);
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      positions.set([Math.cos(a), r * 0.2, Math.sin(a)], (r * segments + s) * 3);
    }
  }
  return buildClosedMesh(positions, rings, segments, colors);
}

describe('exportStl', () => {
  it('writes a binary STL: 80-byte header, triangle count, 50 bytes per triangle', async () => {
    const mesh = tube();
    const triangles = mesh.indices.length / 3;
    const blob = exportStl(mesh);
    expect(blob.size).toBe(84 + 50 * triangles);
    const view = new DataView(await blob.arrayBuffer());
    expect(view.getUint32(80, true)).toBe(triangles);
  });
});

describe('exportGlb', () => {
  it('writes a binary glTF 2.0 file', async () => {
    const blob = await exportGlb(tube());
    const view = new DataView(await blob.arrayBuffer());
    expect(view.getUint32(0, true)).toBe(0x46546c67); // "glTF"
    expect(view.getUint32(4, true)).toBe(2);
    expect(view.getUint32(8, true)).toBe(blob.size);
  });
});
