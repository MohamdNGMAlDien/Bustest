// =====================================================================================
//  ROAD  -  a road is DATA (control points, lanes, speed zones, signs, places) that gets
//  turned into a smooth spline sampled every ~2 metres. The same structure will later be
//  produced by a real-map importer. Pure logic: no 3D library needed.
//
//  Position along a road is "s" (metres from the road's start). For a closed loop s wraps.
//  "lat" is the sideways offset from the road centre line, positive = to the RIGHT of the
//  direction of travel. Lane offsets use the same sign (right lane = +1.75).
// =====================================================================================

import { clamp, lerp, mod, wrapPi } from '../util/math.js';

export class Road {
  /**
   * @param data road description, see src/road/trackLoop.js for a full example
   * @param opts.spacing distance between samples (m)
   */
  constructor(data, { spacing = 2 } = {}) {
    this.id = data.id;
    this.name = data.name || data.id;
    this.data = data;
    this.closed = data.closed !== false;
    this.lanes = data.lanes;
    this.shoulder = data.shoulder ?? 0.6;
    this.halfWidth = Math.max(...this.lanes.map((l) => Math.abs(l.offset) + l.width / 2)) + this.shoulder;
    this.speedZones = data.speedZones || [];
    this.defaultSpeedLimit = data.defaultSpeedLimit ?? 50; // km/h
    this.signs = data.signs || [];
    this.places = data.places || {};
    this._build(data.controlPoints, spacing);
  }

  // ---------------------------------------------------------------- building the spline
  _build(points, spacing) {
    const P = points;
    const n = P.length;
    const closed = this.closed;
    const segCount = closed ? n : n - 1;
    const get = (i) => (closed ? P[((i % n) + n) % n] : P[clamp(i, 0, n - 1)]);

    // 1) dense Catmull-Rom polyline
    const dense = [];
    const PER = 40;
    for (let i = 0; i < segCount; i++) {
      const p0 = get(i - 1);
      const p1 = get(i);
      const p2 = get(i + 1);
      const p3 = get(i + 2);
      for (let k = 0; k < PER; k++) {
        const t = k / PER;
        const t2 = t * t;
        const t3 = t2 * t;
        const f = (a, b, c, d) =>
          0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    if (!closed) dense.push(P[n - 1].slice());

    // 2) cumulative length along the dense polyline
    const cum = [0];
    const dn = dense.length;
    const lastIdx = closed ? dn : dn - 1;
    for (let i = 0; i < lastIdx; i++) {
      const a = dense[i];
      const b = dense[(i + 1) % dn];
      cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const total = cum[cum.length - 1];

    // 3) resample at uniform spacing
    const N = Math.max(8, Math.round(total / spacing));
    const count = closed ? N : N + 1;
    this.length = total;
    this.N = N;
    this.count = count;
    this.ds = total / N;
    this.xs = new Float64Array(count);
    this.zs = new Float64Array(count);
    let j = 0;
    for (let i = 0; i < count; i++) {
      const target = i * this.ds;
      while (j < cum.length - 2 && cum[j + 1] < target) j++;
      const seg = cum[j + 1] - cum[j] || 1;
      const t = clamp((target - cum[j]) / seg, 0, 1);
      const a = dense[j];
      const b = dense[(j + 1) % dn];
      this.xs[i] = lerp(a[0], b[0], t);
      this.zs[i] = lerp(a[1], b[1], t);
    }

    // 4) tangents, heading, curvature
    this.tx = new Float64Array(count);
    this.tz = new Float64Array(count);
    this.hd = new Float64Array(count);
    this.curv = new Float64Array(count); // signed, positive = turning left
    const idx = (i) => (closed ? mod(i, count) : clamp(i, 0, count - 1));
    for (let i = 0; i < count; i++) {
      const a = idx(i - 1);
      const b = idx(i + 1);
      let dx = this.xs[b] - this.xs[a];
      let dz = this.zs[b] - this.zs[a];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      this.tx[i] = dx;
      this.tz[i] = dz;
      this.hd[i] = Math.atan2(dx, dz);
    }
    for (let i = 0; i < count; i++) {
      const a = idx(i - 1);
      const b = idx(i + 1);
      this.curv[i] = wrapPi(this.hd[b] - this.hd[a]) / (2 * this.ds);
    }
  }

  // ---------------------------------------------------------------- queries
  wrapS(s) {
    return this.closed ? mod(s, this.length) : clamp(s, 0, this.length);
  }

  _idx(i) {
    return this.closed ? mod(i, this.count) : clamp(i, 0, this.count - 1);
  }

  /** Centre-line point at s: {x, z, tx, tz, heading, curvature}. Right-hand normal is (-tz, tx). */
  sample(s) {
    s = this.wrapS(s);
    const f = s / this.ds;
    const i = Math.floor(f);
    const t = f - i;
    const i0 = this._idx(i);
    const i1 = this._idx(i + 1);
    let tx = lerp(this.tx[i0], this.tx[i1], t);
    let tz = lerp(this.tz[i0], this.tz[i1], t);
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    return {
      x: lerp(this.xs[i0], this.xs[i1], t),
      z: lerp(this.zs[i0], this.zs[i1], t),
      tx,
      tz,
      heading: Math.atan2(tx, tz),
      curvature: lerp(this.curv[i0], this.curv[i1], t),
    };
  }

  /** A point on a lane (offset = lateral distance from centre line, + = right). */
  lanePoint(s, offset) {
    const c = this.sample(s);
    return { x: c.x - c.tz * offset, z: c.z + c.tx * offset, heading: c.heading, tx: c.tx, tz: c.tz };
  }

  /**
   * Find where a world position sits relative to the road.
   * Pass the previous s as `hint` for a fast local search (important for performance).
   * @returns {{s, lat, dist, cx, cz, tx, tz, heading}}
   */
  project(x, z, hint = null, window = 40) {
    const N = this.count;
    let best = -1;
    let bestD = Infinity;
    const test = (i) => {
      const dx = x - this.xs[i];
      const dz = z - this.zs[i];
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    };
    if (hint == null) {
      for (let i = 0; i < N; i++) test(i);
    } else {
      const c = Math.round(this.wrapS(hint) / this.ds);
      for (let k = -window; k <= window; k++) {
        const i = this._idx(c + k);
        test(i);
      }
    }
    // refine on the two neighbouring segments
    let bestSeg = null;
    for (const i0 of [this._idx(best - 1), best]) {
      const i1 = this._idx(i0 + 1);
      if (!this.closed && i0 === i1) continue;
      const ax = this.xs[i0];
      const az = this.zs[i0];
      const bx = this.xs[i1];
      const bz = this.zs[i1];
      const sx = bx - ax;
      const sz = bz - az;
      const len2 = sx * sx + sz * sz || 1;
      const t = clamp(((x - ax) * sx + (z - az) * sz) / len2, 0, 1);
      const px = ax + sx * t;
      const pz = az + sz * t;
      const d = (x - px) ** 2 + (z - pz) ** 2;
      if (!bestSeg || d < bestSeg.d) bestSeg = { d, i0, t, px, pz, sx, sz };
    }
    const segLen = Math.hypot(bestSeg.sx, bestSeg.sz) || 1;
    const tx = bestSeg.sx / segLen;
    const tz = bestSeg.sz / segLen;
    const lat = (x - bestSeg.px) * -tz + (z - bestSeg.pz) * tx;
    let s = (bestSeg.i0 + bestSeg.t) * this.ds;
    s = this.closed ? mod(s, this.length) : clamp(s, 0, this.length);
    return { s, lat, dist: Math.sqrt(bestSeg.d), cx: bestSeg.px, cz: bestSeg.pz, tx, tz, heading: Math.atan2(tx, tz) };
  }

  /** Speed limit (km/h) at s. */
  speedLimitAt(s) {
    s = this.wrapS(s);
    for (const z of this.speedZones) if (s >= z.from && s < z.to) return z.limit;
    return this.defaultSpeedLimit;
  }

  curvatureAt(s) {
    return this.sample(s).curvature;
  }

  /** Forward distance from a to b along the road direction (0..length for loops). */
  forwardDistance(a, b) {
    return this.closed ? mod(b - a, this.length) : b - a;
  }
}

/** A collection of roads. Phase 1 uses a single loop; junctions between roads come later. */
export class RoadNetwork {
  constructor() {
    this.roads = new Map();
    this.junctions = []; // reserved for later: { roadA, sA, roadB, sB, ... }
  }
  add(road) {
    this.roads.set(road.id, road);
    return road;
  }
  get(id) {
    return this.roads.get(id);
  }
  static fromData(list, opts) {
    const net = new RoadNetwork();
    for (const d of list) net.add(new Road(d, opts));
    return net;
  }
}
