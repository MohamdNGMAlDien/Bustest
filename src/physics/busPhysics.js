// =====================================================================================
//  BUS PHYSICS  (pure logic - no 3D, runs in the browser AND in Node for tests/servers)
//
//  Model: a "bicycle model" with real tire forces (grip limit, slip angle), longitudinal
//  weight transfer, a drivetrain, and spring-damper body roll + pitch.
//  It is a deliberate middle ground: heavy and believable, but cheap enough for phones
//  and fully deterministic. The rest of the game only talks to the small API below, so
//  you can later swap this file for a Rapier-based vehicle without touching anything else:
//
//      physics.reset({x, z, heading})
//      physics.setPassengers(n)
//      physics.step(dt, {steer, throttle, brake, reverse}, 'road' | 'grass')
//      physics.state  -> x, z, heading, u, v, r, ax, ay, roll, pitch, rpm, gear ...
//
//  Coordinate conventions (same everywhere in the project):
//    x, z      ground plane (y is up and is not simulated - the terrain is flat)
//    heading   radians. forward = (sin h, cos h). Heading INCREASES when turning LEFT.
//    u         forward speed (m/s, negative when reversing)
//    v         sideways speed (m/s, positive = to the left)
//    r         yaw rate (rad/s, positive = turning left)
//    steer     input in -1..1 where +1 means steer RIGHT (like a normal steering wheel)
// =====================================================================================

import { clamp, lerp, smoothstep, approach, damp } from '../util/math.js';
import { Drivetrain } from '../vehicle/drivetrain.js';

const G = 9.81;

export class BusPhysics {
  constructor(cfg) {
    this.cfg = cfg;
    this.drivetrain = new Drivetrain(cfg);
    this.passengers = 0;
    this._updateMass();
    this.reset();
  }

  _updateMass() {
    const c = this.cfg.chassis;
    const s = this.cfg.suspension;
    this.mass = c.massEmpty + this.passengers * c.massPerPassenger;
    this.Iz = this.mass * c.yawRadiusOfGyration ** 2;
    this.Ixx = this.mass * s.rollRadiusOfGyration ** 2;
    this.Iyy = this.mass * s.pitchRadiusOfGyration ** 2;
    // 4 wheels, springs at track/2 (roll) and wheelbase/2 (pitch) from the centre
    this.rollK = s.springStiffness * c.trackWidth ** 2;
    this.rollC = s.damping * c.trackWidth ** 2;
    this.pitchK = s.springStiffness * c.wheelbase ** 2;
    this.pitchC = s.damping * c.wheelbase ** 2;
  }

  setPassengers(n) {
    this.passengers = n;
    this._updateMass();
  }

  reset({ x = 0, z = 0, heading = 0 } = {}) {
    this.drivetrain.reset();
    this.state = {
      x,
      z,
      heading,
      u: 0,
      v: 0,
      r: 0,
      vx: 0,
      vz: 0,
      speed: 0,
      steerAngle: 0, // actual front-wheel angle, radians, positive = LEFT
      roll: 0, // positive = body leans RIGHT (left side up), as in a left turn
      rollRate: 0,
      pitch: 0, // positive = nose down (braking)
      pitchRate: 0,
      axRaw: 0,
      ayRaw: 0,
      ax: 0, // smoothed "felt" accelerations (m/s²) - used for scoring and camera
      ay: 0, // positive = accelerating to the LEFT
      rpm: this.cfg.engine.idleRpm,
      gear: 1,
      throttleApplied: 0,
      brakeApplied: 0,
      wheelSpin: 0, // total wheel rotation (rad) for the 3D wheels
      roughness: 0, // 0 on road, >0 on grass (camera shake)
    };
  }

  /** Front-wheel steering lock available at this speed (rad). */
  maxSteerAngle(speed) {
    const s = this.cfg.steering;
    return lerp(s.maxAngleLow, s.maxAngleHigh, smoothstep(s.lowSpeed, s.highSpeed, Math.abs(speed)));
  }

  step(dt, controls, surface = 'road') {
    const n = this.cfg.solver.substeps;
    const h = dt / n;
    for (let i = 0; i < n; i++) this._sub(h, controls, surface);
    const s = this.state;
    const lam = this.cfg.solver.comfortFilterLambda;
    s.ax = damp(s.ax, s.axRaw, lam, dt);
    s.ay = damp(s.ay, s.ayRaw, lam, dt);
    s.speed = Math.hypot(s.u, s.v);
    s.roughness = surface === 'road' ? 0 : 1;
  }

  _sub(h, c, surfaceName) {
    const C = this.cfg;
    const ch = C.chassis;
    const s = this.state;
    const m = this.mass;
    const L = ch.wheelbase;
    const a = ch.cgFromFrontAxle; // CG -> front axle
    const b = L - a; // CG -> rear axle
    const surf = C.tires.surfaces[surfaceName] || C.tires.surfaces.road;
    const mu = surf.grip;

    // ---------- steering (wheel angle is rate-limited, so it feels heavy) ----------
    const maxA = this.maxSteerAngle(s.u);
    const targetAngle = -clamp(c.steer, -1, 1) * maxA; // internal angle is positive-LEFT
    s.steerAngle = approach(s.steerAngle, targetAngle, C.steering.steerRate, h);
    // if the speed rose and the lock shrank, bring the wheels back inside the new limit
    s.steerAngle = clamp(s.steerAngle, -maxA, maxA);
    const delta = s.steerAngle;

    // ---------- pedals / drivetrain ----------
    const throttle = clamp(c.throttle, 0, 1);
    const brakePedal = clamp(c.brake, 0, 1);
    s.throttleApplied = throttle;
    s.brakeApplied = brakePedal;
    const dtr = this.drivetrain.step(h, throttle, s.u, !!c.reverse);
    s.rpm = dtr.rpm;
    s.gear = dtr.gear;

    // ---------- vertical loads with longitudinal weight transfer ----------
    const FzF0 = (m * G * b) / L;
    const FzR0 = (m * G * a) / L;
    const transfer = (m * s.axRaw * ch.cgHeight) / L; // braking (ax<0) moves load to the front
    const FzF = Math.max(FzF0 - transfer, 0.2 * FzF0);
    const FzR = Math.max(FzR0 + transfer, 0.2 * FzR0);

    // ---------- longitudinal forces ----------
    const maxTraction = mu * FzR; // rear-wheel drive
    const Fdrive = clamp(dtr.force, -maxTraction, maxTraction);
    const aero = C.aero;
    const Fdrag = -0.5 * aero.airDensity * aero.dragCoefficient * aero.frontalArea * s.u * Math.abs(s.u);
    const Fother = Fdrive + dtr.engineBrakeForce + Fdrag;

    const Fbrake = Math.min(Math.pow(brakePedal, C.brakes.pedalCurve) * C.brakes.maxForce, mu * m * G);
    const Fdry = surf.rollingResistance * m * G + Fbrake; // dry-friction style: can hold the bus at 0

    // ---------- lateral tire forces ----------
    const su = s.u >= 0 ? 1 : -1;
    const uc = Math.max(Math.abs(s.u), 2.0); // avoid division blow-up at standstill
    const alphaF = Math.atan2(s.v + a * s.r, uc) - delta * su;
    const alphaR = Math.atan2(s.v - b * s.r, uc);
    const Cf = C.tires.corneringStiffnessFront;
    const Cr = C.tires.corneringStiffnessRear;
    const FyF = -mu * FzF * Math.tanh((Cf * alphaF) / (mu * FzF));
    const FyR = -mu * FzR * Math.tanh((Cr * alphaR) / (mu * FzR));
    const cosD = Math.cos(delta);

    const u0 = s.u;
    // ---------- integrate body-frame velocities ----------
    let u1 = s.u + (Fother / m + s.r * s.v - (FyF * Math.sin(delta)) / m) * h;
    const db = (Fdry / m) * h;
    u1 = Math.abs(u1) <= db ? 0 : u1 - Math.sign(u1) * db;

    const ayTires = (FyF * cosD + FyR) / m;
    let v1 = s.v + (ayTires - s.r * s.u) * h;
    let r1 = s.r + ((a * FyF * cosD - b * FyR) / this.Iz) * h;

    // ---------- low-speed blend: below a few m/s use a simple kinematic steering model ----------
    const w = smoothstep(C.tires.lowSpeedBlendStart, C.tires.lowSpeedBlendEnd, Math.abs(u1));
    const rKin = (u1 * Math.tan(delta)) / L;
    const vKin = b * rKin;
    r1 = lerp(rKin, r1, w);
    v1 = lerp(vKin, v1, w);

    s.axRaw = (u1 - u0) / h - s.r * s.v; // = total longitudinal force / mass
    s.ayRaw = lerp(u1 * rKin, ayTires, w);
    s.u = u1;
    s.v = v1;
    s.r = r1;

    // ---------- move the bus through the world ----------
    s.heading += s.r * h;
    const sinH = Math.sin(s.heading);
    const cosH = Math.cos(s.heading);
    s.vx = s.u * sinH + s.v * cosH;
    s.vz = s.u * cosH - s.v * sinH;
    s.x += s.vx * h;
    s.z += s.vz * h;
    s.wheelSpin += (s.u / ch.wheelRadius) * h;

    // ---------- body roll & pitch (spring-damper, driven by the accelerations) ----------
    const sp = C.suspension;
    const rollAcc = (m * s.ayRaw * sp.rollMomentArm - this.rollK * s.roll - this.rollC * s.rollRate) / this.Ixx;
    s.rollRate += rollAcc * h;
    s.roll = clamp(s.roll + s.rollRate * h, -sp.maxRoll, sp.maxRoll);

    const pitchAcc = (-m * s.axRaw * sp.pitchMomentArm - this.pitchK * s.pitch - this.pitchC * s.pitchRate) / this.Iyy;
    s.pitchRate += pitchAcc * h;
    s.pitch = clamp(s.pitch + s.pitchRate * h, -sp.maxPitch, sp.maxPitch);
  }

  /** Used by the collision code to push the bus out of another vehicle. */
  teleportBy(dx, dz) {
    this.state.x += dx;
    this.state.z += dz;
  }

  /** Add a world-space velocity change (m/s) - used for collision impulses. */
  addWorldVelocity(dvx, dvz) {
    const s = this.state;
    const sinH = Math.sin(s.heading);
    const cosH = Math.cos(s.heading);
    s.u += dvx * sinH + dvz * cosH;
    s.v += dvx * cosH - dvz * sinH;
  }
}
