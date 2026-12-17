// Trip system: start terminal -> destination, target time, passengers, timer, distance left.
// States:  'ready' (waiting at the terminal) -> 'driving' -> 'finished'
// The trip clock starts the moment the bus first moves, not when the page loads.

import { EV } from '../scoring/events.js';
import { TRIP } from '../config/gameConfig.js';
import { mulberry32 } from '../util/math.js';

export class Trip {
  constructor(road, { startPlace = 'start', destPlace = 'dest', passengers, seed = 1 } = {}) {
    this.road = road;
    this.start = road.places[startPlace];
    this.dest = road.places[destPlace];
    const rnd = mulberry32(seed);
    this.passengers = passengers ?? Math.round(TRIP.passengersMin + rnd() * (TRIP.passengersMax - TRIP.passengersMin));
    this.distance = road.forwardDistance(this.start.s, this.dest.s);
    this.targetTime = this.distance / (TRIP.targetAvgSpeedKmh / 3.6);
    this.reset();
  }

  reset() {
    this.state = 'ready';
    this.time = 0;
    this.distanceTravelled = 0;
    this.progressS = this.start.s; // unwrapped-ish: measured as distance from start
    this.holdTimer = 0;
    this.missed = false;
    this.arrivalTime = null;
    this._lastS = null;
  }

  get distanceRemaining() {
    return Math.max(0, this.distance - this.distanceTravelled);
  }

  /**
   * @param dt seconds
   * @param roadPos result of road.project() for the bus
   * @param speed signed forward speed (m/s)
   * @param record function(event)
   */
  update(dt, roadPos, speed, record) {
    if (this.state === 'finished') return;

    // distance travelled along the route (handles the loop wrap-around)
    if (this._lastS !== null) {
      let d = roadPos.s - this._lastS;
      if (this.road.closed) {
        const L = this.road.length;
        if (d > L / 2) d -= L;
        else if (d < -L / 2) d += L;
      }
      this.distanceTravelled += d;
    }
    this._lastS = roadPos.s;

    if (this.state === 'ready') {
      if (Math.abs(speed) > TRIP.departSpeed) {
        this.state = 'driving';
        this.time = 0;
        record({ type: EV.TRIP_START, t: 0, target: this.targetTime, passengers: this.passengers });
      }
      return;
    }

    this.time += dt;

    // ---- arrival check ----
    const bay = TRIP.arrivalBay;
    const toDest = this.distance - this.distanceTravelled; // + = still ahead
    const inBay = Math.abs(toDest) <= bay.halfLength;
    const slow = Math.abs(speed) <= bay.maxSpeed;
    const rightSide = roadPos.lat >= bay.minLateral;
    if (inBay && slow && rightSide) {
      this.holdTimer += dt;
      if (this.holdTimer >= bay.holdTime) this._finish(record, false);
    } else {
      this.holdTimer = 0;
    }

    if (this.state === 'driving' && toDest < -TRIP.missedStopDistance) {
      record({ type: EV.MISSED_STOP, t: this.time });
      this._finish(record, true);
    }
  }

  _finish(record, missed) {
    this.state = 'finished';
    this.missed = missed;
    this.arrivalTime = this.time;
    record({ type: EV.ARRIVAL, t: this.time, missed });
  }
}
