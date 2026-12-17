// 2D oriented-box overlap test (Separating Axis Theorem).
// A box is { x, z, heading, hl, hw }: centre, heading (radians), half length, half width.
// Heading convention used everywhere in this project: forward = (sin h, cos h),
// left = (cos h, -sin h)  (heading grows when turning LEFT).

export function obbOverlap(a, b) {
  const af = [Math.sin(a.heading), Math.cos(a.heading)];
  const al = [Math.cos(a.heading), -Math.sin(a.heading)];
  const bf = [Math.sin(b.heading), Math.cos(b.heading)];
  const bl = [Math.cos(b.heading), -Math.sin(b.heading)];
  const axes = [af, al, bf, bl];
  const dx = b.x - a.x;
  const dz = b.z - a.z;

  let minDepth = Infinity;
  let nx = 0;
  let nz = 0;
  for (const ax of axes) {
    const ra = a.hl * Math.abs(af[0] * ax[0] + af[1] * ax[1]) + a.hw * Math.abs(al[0] * ax[0] + al[1] * ax[1]);
    const rb = b.hl * Math.abs(bf[0] * ax[0] + bf[1] * ax[1]) + b.hw * Math.abs(bl[0] * ax[0] + bl[1] * ax[1]);
    const dist = dx * ax[0] + dz * ax[1];
    const depth = ra + rb - Math.abs(dist);
    if (depth <= 0) return null; // found a gap -> no collision
    if (depth < minDepth) {
      minDepth = depth;
      const sgn = dist >= 0 ? 1 : -1;
      nx = ax[0] * sgn;
      nz = ax[1] * sgn;
    }
  }
  // normal points from A towards B, depth = how far they overlap
  return { nx, nz, depth: minDepth };
}
