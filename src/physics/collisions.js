// Bus <-> AI car collisions. Simple and forgiving: boxes (SAT test), push the bus out of
// the car, apply a small bounce to the bus, stop ("stun") the car for a few seconds.
// Returns a list of COLLISION events - the scoring module decides what they cost.

import { obbOverlap } from '../util/collision.js';
import { COLLISION, TRAFFIC } from '../config/gameConfig.js';
import { EV } from '../scoring/events.js';

export function busBox(state, chassis) {
  // body centre is slightly offset from the centre of gravity along the forward axis
  const off = chassis.bodyCenterOffset;
  return {
    x: state.x + Math.sin(state.heading) * off,
    z: state.z + Math.cos(state.heading) * off,
    heading: state.heading,
    hl: chassis.bodyLength / 2,
    hw: chassis.bodyWidth / 2,
  };
}

export class CollisionSystem {
  constructor() {
    this.lastHit = new Map(); // car id -> trip time of last scored hit
  }

  reset() {
    this.lastHit.clear();
  }

  /**
   * @returns array of events (already shaped for ScoreRecorder)
   */
  resolve(physics, chassis, traffic, tripTime, scoringActive) {
    const out = [];
    const s = physics.state;
    for (const car of traffic.cars) {
      // cheap distance test first
      if (Math.abs(car.x - s.x) > 14 || Math.abs(car.z - s.z) > 14) continue;
      const bus = busBox(s, chassis);
      const cb = { x: car.x, z: car.z, heading: car.heading, hl: TRAFFIC.carLength / 2, hw: TRAFFIC.carWidth / 2 };
      const hit = obbOverlap(bus, cb);
      if (!hit) continue;

      // relative velocity along the collision normal (normal points bus -> car)
      const cv = traffic.velocity(car);
      const rvx = s.vx - cv.vx;
      const rvz = s.vz - cv.vz;
      const closing = rvx * hit.nx + rvz * hit.nz; // > 0 means moving into each other

      // push the bus out so the boxes no longer overlap
      physics.teleportBy(-hit.nx * (hit.depth + 0.02), -hit.nz * (hit.depth + 0.02));

      if (closing > 0) {
        const e = COLLISION.restitution;
        const mBus = physics.mass;
        const mCar = TRAFFIC.carMass;
        const j = ((1 + e) * closing) / (1 / mBus + 1 / mCar);
        physics.addWorldVelocity((-j / mBus) * hit.nx, (-j / mBus) * hit.nz);
      }

      // A car that was already hit is "stunned": it still blocks the bus physically, but it can
      // not be scored again until it recovers. One crash = one penalty.
      if (closing > COLLISION.minRelSpeed && car.stun <= 0) {
        const last = this.lastHit.get(car.id);
        if (last === undefined || tripTime - last > COLLISION.cooldown) {
          this.lastHit.set(car.id, tripTime);
          traffic.stun(car);
          if (scoringActive) out.push({ type: EV.COLLISION, t: tripTime, speed: Math.round(closing * 100) / 100, other: car.id });
        }
      }
    }
    return out;
  }
}
