// Fuel tank: burns diesel according to how you drive. Pure logic (no graphics), deterministic.
//
//   flow (L/s) = idle + load × pedal × (rpm / maxRpm)
//   rolling with the pedal released = idle × coastingFactor   (fuel cut-off)
//
// All numbers come from VEHICLE.fuel in src/config/vehicleConfig.js.

export class FuelTank {
  /**
   * @param cfg    VEHICLE.fuel
   * @param maxRpm VEHICLE.engine.maxRpm
   */
  constructor(cfg, maxRpm) {
    this.cfg = cfg;
    this.maxRpm = maxRpm;
    this.fill();
  }

  /** Fill the tank and reset the "used" counter (start of a trip). */
  fill() {
    this.level = this.cfg.tankCapacity; // litres left
    this.used = 0; // litres burnt since the last fill
  }

  get empty() {
    return this.level <= 0;
  }

  /** 0..1 */
  get fraction() {
    return this.level / this.cfg.tankCapacity;
  }

  /**
   * @param dt seconds
   * @param throttle 0..1 applied pedal
   * @param rpm engine speed
   * @param speed signed forward speed (m/s)
   */
  update(dt, { throttle, rpm, speed }) {
    if (this.empty) return;
    const idle = this.cfg.idleLitresPerHour / 3600;
    const load = this.cfg.loadLitresPerHour / 3600;
    const coasting = throttle < 0.02 && Math.abs(speed) > 2;
    const flow = coasting ? idle * this.cfg.coastingFactor : idle + load * throttle * Math.min(1, rpm / this.maxRpm);
    const burnt = Math.min(flow * dt, this.level);
    this.level -= burnt;
    this.used += burnt;
  }
}
