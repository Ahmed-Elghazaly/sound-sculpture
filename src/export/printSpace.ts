/**
 * Convert sculpture coordinates (Y up, arbitrary units) into the convention
 * 3D-printing slicers expect: Z up, millimetres, centred on the build plate
 * and resting on it (min Z = 0).
 *
 * The axis swap (x, y, z) → (x, −z, y) is a proper rotation (+90° about X),
 * not a mirror, so triangle winding, and therefore "outside", is preserved.
 */
export function toPrintSpace(positions: Float32Array, heightMm: number): Float32Array {
  let minX = Infinity,
    maxX = -Infinity;
  let minY = Infinity,
    maxY = -Infinity;
  let minZ = Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!,
      y = positions[i + 1]!,
      z = positions[i + 2]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const height = maxY - minY;
  const scale = height > 0 ? heightMm / height : 1;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    out[i] = (positions[i]! - cx) * scale;
    out[i + 1] = -(positions[i + 2]! - cz) * scale;
    out[i + 2] = (positions[i + 1]! - minY) * scale;
  }
  return out;
}
