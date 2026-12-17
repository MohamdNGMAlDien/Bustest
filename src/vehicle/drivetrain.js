// Engine + automatic gearbox. Pure logic (no 3D). Gives the physics a driving force in Newtons
// and exposes `rpm` and `gear` (rpm will drive the engine sound later).

import { clamp, lerp, smoothstep, interp1 } from '../util/math.js';

export class Drivetrain {
  constructor(cfg) {
    this.cfg = cfg;
    this.reset();
  }

  reset() {
    this.rpm = this.cfg.engine.idleRpm;
    this.gear = 1; // 1..6 forward, -1 reverse
    this.shiftTimer = 0;
    this.sinceShift = 99;
    this.torque = 0;
  }

  /** Overall ratio engine->wheel for a gear (always positive). */
  totalRatio(gear) {
    const g = this.cfg.gearbox;
    return (gear < 0 ? g.reverseRatio : g.ratios[gear - 1]) * g.finalDrive;
  }

  /**
   * @param dt seconds
   * @param throttle 0..1 (pedal)
   * @param speed signed forward speed of the bus (m/s)
   * @param reverse true when reverse gear is selected
   * @returns {{force:number, engineBrakeForce:number, rpm:number, gear:number, torque:number}}
   *   force: driving force at the wheels (N, negative in reverse)
   *   engineBrakeForce: retarding force when the pedal is released (N, opposes motion)
   */
  step(dt, throttle, speed, reverse) {
    const e = this.cfg.engine;
    const g = this.cfg.gearbox;
    const r = this.cfg.chassis.wheelRadius;
    const absV = Math.abs(speed);

    // --- gear selection ---
    this.sinceShift += dt;
    if (reverse) {
      this.gear = -1;
    } else {
      if (this.gear < 0) {
        this.gear = 1;
        this.sinceShift = 0;
      }
      this._autoShift(throttle, absV);
    }

    const ratio = this.totalRatio(this.gear);
    const rpmFromWheels = ((absV / r) * ratio * 60) / (2 * Math.PI);

    // --- engine speed: follows the wheels, but clutch slip lets it rev up when launching ---
    const launchRpm = e.idleRpm + throttle * (g.launchRpm - e.idleRpm);
    const target = Math.max(e.idleRpm, launchRpm, rpmFromWheels);
    this.rpm += (target - this.rpm) * (1 - Math.exp(-e.rpmResponse * dt));
    this.rpm = clamp(this.rpm, e.idleRpm * 0.8, e.maxRpm);

    // --- torque ---
    const pedal = Math.pow(clamp(throttle, 0, 1), e.throttleCurve);
    const limitSpeed = this.gear < 0 ? e.reverseMaxSpeed : e.governorSpeed;
    const governor = 1 - smoothstep(limitSpeed - 1.5, limitSpeed, absV);

    let shiftFactor = 1;
    if (this.shiftTimer > 0) {
      this.shiftTimer -= dt;
      const f = 1 - Math.max(this.shiftTimer, 0) / g.shiftTime;
      shiftFactor = smoothstep(0.4, 1.0, f);
    }

    const driveTorque = interp1(e.torqueCurve, this.rpm) * pedal * governor * shiftFactor;
    this.torque = driveTorque;
    const dir = this.gear < 0 ? -1 : 1;
    const force = (driveTorque * ratio * g.efficiency * dir) / r;

    // --- engine braking when coasting ---
    const frac = clamp((this.rpm - e.idleRpm) / (e.maxRpm - e.idleRpm), 0, 1);
    const ebMag = (e.engineBrakeTorque * frac * (1 - pedal) * shiftFactor * ratio * g.efficiency) / r;
    const engineBrakeForce = -Math.tanh(speed / 0.6) * ebMag;

    return { force, engineBrakeForce, rpm: this.rpm, gear: this.gear, torque: driveTorque };
  }

  _autoShift(throttle, absV) {
    const g = this.cfg.gearbox;
    if (this.sinceShift < g.minShiftInterval) return;
    const r = this.cfg.chassis.wheelRadius;
    const rpmNow = ((absV / r) * this.totalRatio(this.gear) * 60) / (2 * Math.PI);
    const up = lerp(g.upshiftRpmLow, g.upshiftRpmHigh, throttle);
    const down = lerp(g.downshiftRpmLow, g.downshiftRpmHigh, throttle);
    if (rpmNow > up && this.gear < g.ratios.length) {
      this.gear += 1;
      this._shifted();
    } else if (rpmNow < down && this.gear > 1) {
      this.gear -= 1;
      this._shifted();
    }
  }

  _shifted() {
    this.sinceShift = 0;
    this.shiftTimer = this.cfg.gearbox.shiftTime;
  }
}
