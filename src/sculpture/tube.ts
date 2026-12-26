/**
 * Pure geometry for a "ring tube": `rings` loops of `segments` vertices,
 * stacked bottom to top. Vertex v of ring r lives at index r · segments + v in
 * every attribute array. No Three.js here, so it is exactly testable.
 *
 * Winding: around each ring the angle increases from +X towards +Z. With that
 * order, triangles (a, c, b) and (b, c, d) on each quad face *outwards*,
 * which is what lighting and STL slicers expect. The test suite checks this
 * by measuring the signed volume of the closed mesh.
 *
 *    c ──── d      ring r + 1
 *    │ ╲    │
 *    │   ╲  │
 *    a ──── b      ring r
 */

/** Triangle indices joining every pair of consecutive rings. */
export function buildTubeIndices(rings: number, segments: number): Uint32Array {
  if (rings < 2 || segments < 3) return new Uint32Array(0);
  const out = new Uint32Array((rings - 1) * segments * 6);
  let o = 0;
  for (let r = 0; r < rings - 1; r++) {
    const row = r * segments;
    const next = row + segments;
    for (let s = 0; s < segments; s++) {
      const s1 = (s + 1) % segments;
      const a = row + s;
      const b = row + s1;
      const c = next + s;
      const d = next + s1;
      out[o++] = a;
      out[o++] = c;
      out[o++] = b;
      out[o++] = b;
      out[o++] = c;
      out[o++] = d;
    }
  }
  return out;
}

/** Number of indices to draw for `rings` filled rings. */
export function indexCountFor(rings: number, segments: number): number {
  return rings < 2 ? 0 : (rings - 1) * segments * 6;
}

/**
 * Smooth normals for one ring from its neighbours: the cross product of the
 * direction up the tube (towards the next ring) and the direction around it.
 * Updating only the newest rings each frame avoids recomputing ~100k normals.
 */
export function computeRingNormals(
  positions: Float32Array,
  normals: Float32Array,
  ring: number,
  ringCount: number,
  segments: number,
): void {
  const below = Math.max(0, ring - 1);
  const above = Math.min(ringCount - 1, ring + 1);
  for (let s = 0; s < segments; s++) {
    const prev = (s - 1 + segments) % segments;
    const next = (s + 1) % segments;
    const i = (ring * segments + s) * 3;
    const ip = (ring * segments + prev) * 3;
    const inx = (ring * segments + next) * 3;
    // Tangent around the ring.
    const tx = positions[inx]! - positions[ip]!;
    const ty = positions[inx + 1]! - positions[ip + 1]!;
    const tz = positions[inx + 2]! - positions[ip + 2]!;
    // Bitangent up the tube; a lone ring falls back to straight up.
    let ux = 0;
    let uy = 1;
    let uz = 0;
    if (above !== below) {
      const ia = (above * segments + s) * 3;
      const ib = (below * segments + s) * 3;
      ux = positions[ia]! - positions[ib]!;
      uy = positions[ia + 1]! - positions[ib + 1]!;
      uz = positions[ia + 2]! - positions[ib + 2]!;
    }
    // n = up × tangent
    let nx = uy * tz - uz * ty;
    let ny = uz * tx - ux * tz;
    let nz = ux * ty - uy * tx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    normals[i] = nx;
    normals[i + 1] = ny;
    normals[i + 2] = nz;
  }
}

export interface ClosedMesh {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  /** Per-vertex colours (only when colours were passed in). */
  readonly colors?: Float32Array;
}

/**
 * A watertight copy of the first `rings` rings, with flat caps at the bottom
 * and top (fans around each end ring's centroid). Every edge is then shared by
 * exactly two triangles with opposite directions: what "manifold" means to a
 * 3D-printing slicer.
 */
export function buildClosedMesh(
  positions: Float32Array,
  rings: number,
  segments: number,
  colors?: Float32Array,
): ClosedMesh {
  if (rings < 2) throw new RangeError('need at least two rings to make a solid');
  const ringVerts = rings * segments;
  const bottom = ringVerts;
  const top = ringVerts + 1;
  // Cap centres take the average of their ring, for colours as for positions.
  const withCaps = (src: Float32Array): Float32Array => {
    const dst = new Float32Array((ringVerts + 2) * 3);
    dst.set(src.subarray(0, ringVerts * 3));
    writeCentroid(src, 0, segments, dst, bottom);
    writeCentroid(src, rings - 1, segments, dst, top);
    return dst;
  };

  const tube = buildTubeIndices(rings, segments);
  const indices = new Uint32Array(tube.length + segments * 6);
  indices.set(tube);
  let o = tube.length;
  const topRow = (rings - 1) * segments;
  for (let s = 0; s < segments; s++) {
    const s1 = (s + 1) % segments;
    // Bottom cap faces down, top cap faces up.
    indices[o++] = bottom;
    indices[o++] = s;
    indices[o++] = s1;
    indices[o++] = top;
    indices[o++] = topRow + s1;
    indices[o++] = topRow + s;
  }
  return colors
    ? { positions: withCaps(positions), indices, colors: withCaps(colors) }
    : { positions: withCaps(positions), indices };
}

function writeCentroid(src: Float32Array, ring: number, segments: number, dst: Float32Array, vertex: number): void {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let s = 0; s < segments; s++) {
    const i = (ring * segments + s) * 3;
    x += src[i]!;
    y += src[i + 1]!;
    z += src[i + 2]!;
  }
  dst[vertex * 3] = x / segments;
  dst[vertex * 3 + 1] = y / segments;
  dst[vertex * 3 + 2] = z / segments;
}

/** Signed volume of a closed triangle mesh (positive when faces point outwards). */
export function signedVolume(positions: Float32Array, indices: Uint32Array): number {
  let volume = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t]! * 3;
    const b = indices[t + 1]! * 3;
    const c = indices[t + 2]! * 3;
    const ax = positions[a]!,
      ay = positions[a + 1]!,
      az = positions[a + 2]!;
    const bx = positions[b]!,
      by = positions[b + 1]!,
      bz = positions[b + 2]!;
    const cx = positions[c]!,
      cy = positions[c + 1]!,
      cz = positions[c + 2]!;
    volume += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return volume / 6;
}
