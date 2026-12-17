// Test helpers: build a Simulation and a simple "autopilot driver" so we can drive the bus
// without a screen. The autopilot follows the right lane and brakes for the destination.

import { Road } from '../src/road/road.js';
import { TRACK_LOOP } from '../src/road/trackLoop.js';
import { VEHICLE } from '../src/config/vehicleConfig.js';
import { SCORING } from '../src/config/scoringConfig.js';
import { Simulation, FIXED_DT } from '../src/game/simulation.js';
import { clamp, approach } from '../src/util/math.js';

export function makeSim(opts = {}) {
  const road = new Road(TRACK_LOOP);
  return new Simulation({ road, vehicleCfg: VEHICLE, scoringCfg: SCORING, seed: 1, trafficCount: 0, ...opts });
}

/**
 * Pilot settings:
 *  speedFactor: fraction of the speed limit to drive at
 *  stopAtDest: brake smoothly and stop in the arrival bay
 *  ignoreLights: do not stop for red lights / stop signs
 */
export function autopilot(sim, { speedFactor = 0.95, stopAtDest = true, obeySigns = true, laneOffset = 1.75, aggressive = false } = {}) {
  const road = sim.road;
  const st = sim.physics.state;
  const pos = sim.roadPos;
  const trip = sim.trip;
  const cfg = sim.vehicleCfg;

  // --- steering: pure-pursuit towards a point ahead in the lane ---
  const look = clamp(6 + Math.abs(st.u) * 1.1, 8, 35);
  const target = road.lanePoint(pos.s + look, laneOffset);
  const dx = target.x - st.x;
  const dz = target.z - st.z;
  // angle between bus forward and the target direction (positive = target on the left)
  const fwd = [Math.sin(st.heading), Math.cos(st.heading)];
  const left = [Math.cos(st.heading), -Math.sin(st.heading)];
  const lx = dx * fwd[0] + dz * fwd[1];
  const ly = dx * left[0] + dz * left[1];
  const alpha = Math.atan2(ly, lx);
  const wanted = Math.atan2(2 * cfg.chassis.wheelbase * Math.sin(alpha), look); // + = left
  const maxA = sim.physics.maxSteerAngle(st.u);
  const steer = clamp(-wanted / maxA, -1, 1);

  // --- speed target ---
  let vTarget = (sim.speedLimit / 3.6) * speedFactor;
  // slow for curves
  for (let d = 0; d < 220; d += 10) {
    const k = Math.abs(road.curvatureAt(pos.s + d));
    if (k > 1e-4) {
      const vc = Math.sqrt(1.1 / k); // speed that keeps sideways acceleration gentle
      vTarget = Math.min(vTarget, Math.sqrt(vc * vc + 2 * 0.8 * d)); // brake gently in advance
    }
  }
  // look ahead to a lower speed limit
  for (let d = 0; d < 120; d += 20) {
    const lim = road.speedLimitAt(pos.s + d) / 3.6 * speedFactor;
    const allowed = Math.sqrt(lim * lim + 2 * 0.9 * d);
    vTarget = Math.min(vTarget, allowed);
  }
  if (obeySigns) {
    for (const sign of road.signs) {
      if (sign.type !== 'stop' && sign.type !== 'light') continue;
      const d = road.forwardDistance(pos.s + 5.5, sign.s);
      if (d > 150) continue;
      if (sign.type === 'light') {
        const t = sim.trip.time;
        // simple: if not green at arrival time, stop
        const cyc = sign.cycle;
        const total = cyc.green + cyc.yellow + cyc.red;
        const p = (((t + d / Math.max(st.u, 3) + cyc.offset) % total) + total) % total;
        if (p >= cyc.green - 1) vTarget = Math.min(vTarget, Math.sqrt(2 * 0.9 * Math.max(d - 3, 0)));
      } else {
        vTarget = Math.min(vTarget, Math.max(0, Math.sqrt(2 * 0.9 * Math.max(d - 2.5, 0))));
        if (d < 3 && st.u < 0.7) {
          // once stopped, proceed
          vTarget = 6;
        }
      }
    }
  }
  if (stopAtDest) {
    const toDest = trip.distanceRemaining;
    if (trip.state !== 'ready') vTarget = Math.min(vTarget, Math.sqrt(2 * 0.8 * Math.max(toDest - 1, 0)));
  }

  const err = vTarget - st.u;
  const a = aggressive ? 3 : 1;
  let throttle = clamp(err * 0.35 * a, 0, 1);
  let brake = clamp(-err * 0.25 * a, 0, 1);
  if (stopAtDest && trip.distanceRemaining < 2.5) {
    throttle = 0;
    brake = 0.5;
  }
  if (trip.state === 'ready') throttle = 0.35;
  // pedals ramp like a real foot (same idea as the game's input smoothing)
  const dt = FIXED_DT;
  sim.controls.steer = approach(sim.controls.steer, steer, 2.5, dt);
  sim.controls.throttle = approach(sim.controls.throttle, throttle, 0.6, dt);
  sim.controls.brake = approach(sim.controls.brake, brake, 1.2, dt);
  sim.controls.reverse = false;
}

export function runUntil(sim, { maxSeconds = 600, pilot = {}, hook } = {}) {
  const dt = FIXED_DT;
  const n = Math.round(maxSeconds / dt);
  for (let i = 0; i < n; i++) {
    autopilot(sim, pilot);
    sim.step(dt);
    if (hook) hook(sim, i);
    if (sim.finished) break;
  }
  return sim;
}
