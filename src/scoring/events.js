// Score events. The game never changes a score directly: it only RECORDS events.
// The final score is a pure function of the event list (see scoreCalculator.js), so a
// server can take the same list, run the same function and get the same answer.

export const EV = {
  TRIP_START: 'TRIP_START', // { t, target, passengers }
  SAMPLE: 'SAMPLE', // { t, dt, ax, ay, speed, limit, offroad, wrongLane, fuel }  every 0.1 s (fuel = litres burnt so far)
  COLLISION: 'COLLISION', // { t, speed, other }
  RED_LIGHT: 'RED_LIGHT', // { t, sign }
  STOP_SIGN: 'STOP_SIGN', // { t, sign }
  MISSED_STOP: 'MISSED_STOP', // { t }
  ARRIVAL: 'ARRIVAL', // { t, missed }
};

export class ScoreRecorder {
  constructor(sampleInterval) {
    this.interval = sampleInterval;
    this.events = [];
    this._acc = 0;
  }

  add(ev) {
    this.events.push(ev);
  }

  /** Call every physics step. Writes one SAMPLE per `interval` seconds of trip time. */
  tick(t, dt, data) {
    this._acc += dt;
    if (this._acc + 1e-9 >= this.interval) {
      this._acc -= this.interval;
      this.events.push({
        type: EV.SAMPLE,
        t: round(t, 3),
        dt: this.interval,
        ax: round(data.ax, 3),
        ay: round(data.ay, 3),
        speed: round(data.speed, 3),
        limit: data.limit,
        offroad: !!data.offroad,
        wrongLane: !!data.wrongLane,
        fuel: round(data.fuel ?? 0, 4),
      });
    }
  }
}

const round = (v, d) => {
  const k = 10 ** d;
  return Math.round(v * k) / k;
};
