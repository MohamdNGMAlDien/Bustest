// =====================================================================================
//  SIMULATION - glues all the pure-logic modules together. No Three.js, no DOM.
//  The renderer only READS from this object; input only WRITES `controls`.
//  Because it has no browser dependencies, the same class can run in Node for automated
//  tests today and on the multiplayer server for validation in Phase 2.
// =====================================================================================

import { BusPhysics } from '../physics/busPhysics.js';
import { CollisionSystem } from '../physics/collisions.js';
import { AITraffic } from '../traffic/aiTraffic.js';
import { Trip } from '../trip/trip.js';
import { RuleMonitor } from '../scoring/ruleMonitor.js';
import { ScoreRecorder } from '../scoring/events.js';
import { calculateScore } from '../scoring/scoreCalculator.js';
import { calculateEarnings } from '../economy/earnings.js';
import { FuelTank } from '../vehicle/fuel.js';
import { ECONOMY } from '../config/economyConfig.js';
import { TRIP, SIM } from '../config/gameConfig.js';

export class Simulation {
  constructor({ road, vehicleCfg, scoringCfg, economyCfg = ECONOMY, contract = 'office', seed = 1, trafficCount }) {
    this.road = road;
    this.vehicleCfg = vehicleCfg;
    this.scoringCfg = scoringCfg;
    this.economyCfg = economyCfg;
    this.contract = contract;
    this.seed = seed;
    this.trafficCount = trafficCount;
    this.controls = { steer: 0, throttle: 0, brake: 0, reverse: false };
    this.physics = new BusPhysics(vehicleCfg);
    this.collisions = new CollisionSystem();
    this.reset();
  }

  /** Start a new trip. Pass a different seed for different passengers/traffic. */
  reset(seed = this.seed) {
    this.seed = seed;
    const road = this.road;
    this.clock = 0; // total seconds since reset
    this.trip = new Trip(road, { seed });
    this.physics.setPassengers(this.trip.passengers);
    this.fuel = new FuelTank(this.vehicleCfg.fuel, this.vehicleCfg.engine.maxRpm); // every trip starts with a full tank

    // spawn in the right lane at the start terminal, facing along the road
    const sp = this.trip.start.s;
    const lane = road.lanes.find((l) => l.direction > 0);
    const p = road.lanePoint(sp, lane.offset);
    this.physics.reset({ x: p.x, z: p.z, heading: p.heading });

    this.traffic = new AITraffic(road, { seed: seed + 100, count: this.trafficCount, clearS: sp });
    this.collisions.reset();
    this.recorder = new ScoreRecorder(this.scoringCfg.sampleInterval);
    this.rules = new RuleMonitor(road, this.scoringCfg, TRIP.noseOffset);
    this.roadPos = road.project(p.x, p.z);
    this.surface = 'road';
    this.offroad = false;
    this.wrongLane = false;
    this.speedLimit = road.speedLimitAt(sp);
    this.lastResult = null;
    this.lastEarnings = null;
    this.eventsThisStep = [];
  }

  get finished() {
    return this.trip.state === 'finished';
  }

  get events() {
    return this.recorder.events;
  }

  /** Recompute the final score from the event list (same call a server would make). */
  computeScore() {
    return calculateScore(this.recorder.events, this.scoringCfg);
  }

  /** Money for the trip, recomputed from the event list (the server can make the same call). */
  computeEarnings(score = this.computeScore()) {
    return calculateEarnings({ events: this.recorder.events, score, distance: this.trip.distance, contract: this.contract }, this.economyCfg);
  }

  /** Advance the world by dt seconds (use a fixed dt, e.g. 1/60). */
  step(dt) {
    const road = this.road;
    const s = this.physics.state;
    this.clock += dt;
    this.eventsThisStep.length = 0;
    const record = (ev) => {
      this.recorder.add(ev);
      this.eventsThisStep.push(ev);
    };

    // ---- where is the bus relative to the road? ----
    const pos = road.project(s.x, s.z, this.roadPos.s);
    this.roadPos = pos;
    const halfW = this.vehicleCfg.chassis.bodyWidth / 2;
    this.offroad = Math.abs(pos.lat) + halfW - 0.25 > road.halfWidth;
    this.wrongLane = !this.offroad && pos.lat < 0;
    this.surface = this.offroad ? 'grass' : 'road';
    this.speedLimit = road.speedLimitAt(pos.s);

    // after the trip has ended the bus is held still by the brakes
    let c = this.finished ? { steer: 0, throttle: 0, brake: 1, reverse: false } : this.controls;
    if (this.fuel.empty) c = { ...c, throttle: 0 }; // out of diesel: the engine cuts out
    this.physics.step(dt, c, this.surface);
    if (this.trip.state === 'driving') this.fuel.update(dt, { throttle: s.throttleApplied, rpm: s.rpm, speed: s.u });

    // ---- traffic ----
    this.traffic.update(dt, this.clock, { s: pos.s, lat: pos.lat, speed: s.u });
    const tripTime = this.trip.time;
    const active = this.trip.state === 'driving';
    for (const ev of this.collisions.resolve(this.physics, this.vehicleCfg.chassis, this.traffic, tripTime, active)) record(ev);

    // ---- trip + scoring (only while the trip is running) ----
    const wasFinished = this.finished;
    this.trip.update(dt, pos, s.u, record);
    if (this.trip.state === 'driving') {
      this.rules.update(this.trip.time, pos, s.u, record);
      this.recorder.tick(this.trip.time, dt, {
        ax: s.ax,
        ay: s.ay,
        speed: Math.abs(s.u),
        limit: this.speedLimit,
        offroad: this.offroad,
        wrongLane: this.wrongLane,
        fuel: this.fuel.used,
      });
    }
    if (!wasFinished && this.finished) {
      this.lastResult = this.computeScore();
      this.lastEarnings = this.computeEarnings(this.lastResult);
    }
  }
}

export const FIXED_DT = SIM.fixedDt;
