// Watches the bus against the road's signs and lights and records violation EVENTS.
// (It does not subtract points - the calculator does that from the events.)
//
// A stop line is crossed when the FRONT of the bus passes the sign's position `s`.

import { EV } from './events.js';
import { lightState } from '../road/signals.js';

export class RuleMonitor {
  constructor(road, scoringCfg, noseOffset) {
    this.road = road;
    this.cfg = scoringCfg;
    this.nose = noseOffset;
    this.signs = road.signs.filter((s) => s.type === 'stop' || s.type === 'light');
    this.prevFront = null;
    this.minSpeed = new Map(); // stop sign id -> slowest speed seen in the approach zone
    this.approach = 35; // m before a stop sign in which the bus must have come to a halt
  }

  reset() {
    this.prevFront = null;
    this.minSpeed.clear();
  }

  /** signed distance (wrapped to +-length/2) from the sign to the bus front */
  _rel(front, sign) {
    const L = this.road.length;
    let d = front - sign.s;
    if (this.road.closed) d = ((((d + L / 2) % L) + L) % L) - L / 2;
    return d;
  }

  /**
   * @param tripTime seconds since the trip started
   * @param roadPos result of road.project()
   * @param speed bus speed in m/s (signed forward speed)
   * @param record function(event) that stores an event
   */
  update(tripTime, roadPos, speed, record) {
    const front = this.road.wrapS(roadPos.s + this.nose);
    if (this.prevFront == null) {
      this.prevFront = front;
      return;
    }
    const abs = Math.abs(speed);
    for (const sign of this.signs) {
      const d = this._rel(front, sign);
      const dPrev = this._rel(this.prevFront, sign);
      // only rule-check vehicles driving in the road's direction
      if (sign.type === 'stop') {
        if (d > -this.approach && d < 0) {
          const m = this.minSpeed.get(sign.id);
          this.minSpeed.set(sign.id, m === undefined ? abs : Math.min(m, abs));
        }
        if (dPrev < 0 && d >= 0 && d < 20) {
          const m = this.minSpeed.get(sign.id);
          const stopped = m !== undefined && m <= this.cfg.rules.stopSignStopSpeed;
          if (!stopped) record({ type: EV.STOP_SIGN, t: tripTime, sign: sign.id });
          this.minSpeed.delete(sign.id);
        }
      } else if (sign.type === 'light') {
        if (dPrev < 0 && d >= 0 && d < 20) {
          if (lightState(sign, tripTime) === 'red') record({ type: EV.RED_LIGHT, t: tripTime, sign: sign.id });
        }
      }
    }
    this.prevFront = front;
  }
}
