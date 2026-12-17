// Simple AI traffic. Each car is "on rails": it follows a lane of the road and only decides
// how fast to go. It uses the Intelligent Driver Model (IDM) to keep a safe gap to the car
// (or the player's bus) in front, slows for tight curves, and stops at red lights.
// Deterministic for a given seed. Pure logic - the 3D side only reads car.x / car.z / car.heading.

import { TRAFFIC, COLLISION } from '../config/gameConfig.js';
import { mulberry32, clamp } from '../util/math.js';
import { lightState } from '../road/signals.js';

export class AITraffic {
  constructor(road, { seed = 7, count = TRAFFIC.count, clearS = null } = {}) {
    this.road = road;
    this.cars = [];
    this.time = 0; // used for traffic-light colours (kept in sync by the game)
    const rnd = mulberry32(seed);
    const L = road.length;
    const lanes = road.lanes;
    const rightLanes = lanes.filter((l) => l.direction > 0);
    const leftLanes = lanes.filter((l) => l.direction < 0);

    let tries = 0;
    while (this.cars.length < count && tries++ < 500) {
      const lane = rnd() < 0.65 || !leftLanes.length ? rightLanes[0] : leftLanes[0];
      const s = rnd() * L;
      if (clearS != null && Math.abs(road.forwardDistance(clearS, s)) < TRAFFIC.spawnClearRadius &&
          road.forwardDistance(clearS, s) < TRAFFIC.spawnClearRadius * 2) continue;
      if (this.cars.some((c) => c.lane === lane && Math.abs(c.s - s) < TRAFFIC.minSpacing)) continue;
      const car = {
        id: this.cars.length,
        lane,
        dir: lane.direction,
        s,
        speed: 0,
        factor: TRAFFIC.speedFactorMin + rnd() * (TRAFFIC.speedFactorMax - TRAFFIC.speedFactorMin),
        color: TRAFFIC.colors[Math.floor(rnd() * TRAFFIC.colors.length)],
        stun: 0,
        x: 0,
        z: 0,
        heading: 0,
        braking: false,
      };
      car.speed = (road.speedLimitAt(s) / 3.6) * car.factor;
      this._place(car);
      this.cars.push(car);
    }
  }

  _place(car) {
    const p = this.road.lanePoint(car.s, car.lane.offset);
    car.x = p.x;
    car.z = p.z;
    car.heading = car.dir > 0 ? p.heading : p.heading + Math.PI;
  }

  /** world-space velocity of a car */
  velocity(car) {
    const sp = car.speed * car.dir;
    const p = this.road.sample(car.s);
    return { vx: p.tx * sp, vz: p.tz * sp };
  }

  /**
   * @param dt seconds
   * @param time current clock (seconds) for traffic lights
   * @param bus { s, lat, speed } the player's bus position on the road (or null)
   */
  update(dt, time, bus = null) {
    const road = this.road;
    const L = road.length;
    const idm = TRAFFIC.idm;
    this.time = time;

    for (const car of this.cars) {
      if (car.stun > 0) {
        car.stun -= dt;
        car.speed = 0;
        car.braking = true;
        continue;
      }
      const dirSign = car.dir;
      const v0Limit = (road.speedLimitAt(car.s) / 3.6) * car.factor;

      // slow down for curves: v = sqrt(a_lat / curvature) looking ahead
      let vCurve = Infinity;
      for (let d = 0; d <= TRAFFIC.lookahead; d += 15) {
        const k = Math.abs(road.curvatureAt(car.s + dirSign * d));
        if (k > 1e-4) vCurve = Math.min(vCurve, Math.sqrt(TRAFFIC.maxLateralAccel / k));
      }
      const v0 = Math.min(v0Limit, vCurve);

      // find the nearest thing ahead in my lane: [gap (bumper to bumper), its speed]
      let gap = Infinity;
      let leadSpeed = 0;
      const consider = (otherS, otherSpeedAlong, otherLen) => {
        let d = dirSign > 0 ? otherS - car.s : car.s - otherS;
        d = ((d % L) + L) % L;
        const g = d - otherLen / 2 - TRAFFIC.carLength / 2;
        if (d < 200 && g < gap) {
          gap = Math.max(g, 0.1);
          leadSpeed = otherSpeedAlong;
        }
      };
      for (const o of this.cars) {
        if (o === car || o.lane !== car.lane) continue;
        consider(o.s, o.speed, TRAFFIC.carLength);
      }
      if (bus) {
        const inLane = Math.abs(bus.lat - car.lane.offset) < 2.2;
        // speed of the bus measured along this car's direction of travel (never negative)
        if (inLane) consider(bus.s, Math.max(bus.speed * dirSign, 0), 12);
      }
      // red / yellow lights ahead (only for cars driving with the road direction)
      if (dirSign > 0) {
        for (const sign of road.signs) {
          if (sign.type !== 'light') continue;
          const st = lightState(sign, time);
          if (st === 'green') continue;
          let d = sign.s - (car.s + TRAFFIC.carLength / 2);
          d = ((d % L) + L) % L;
          if (d < 60 && d < gap) {
            gap = Math.max(d, 0.1);
            leadSpeed = 0;
          }
        }
      }

      // Intelligent Driver Model
      const v = car.speed;
      const dv = v - leadSpeed;
      const sStar = idm.minGap + Math.max(0, v * idm.timeGap + (v * dv) / (2 * Math.sqrt(idm.maxAccel * idm.comfortDecel)));
      const free = 1 - Math.pow(v / Math.max(v0, 0.1), idm.delta);
      const interaction = Number.isFinite(gap) ? (sStar / gap) ** 2 : 0;
      let acc = idm.maxAccel * (free - interaction);
      acc = clamp(acc, -8, idm.maxAccel);
      car.braking = acc < -0.8;
      car.speed = Math.max(0, v + acc * dt);
      car.s = road.wrapS(car.s + dirSign * car.speed * dt);
      this._place(car);
    }
  }

  stun(car) {
    car.stun = COLLISION.stunTime;
    car.speed = 0;
  }
}
