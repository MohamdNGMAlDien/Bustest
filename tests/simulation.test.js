// Run with:  npm test        (uses Node's built-in test runner, no extra packages)
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, runUntil, autopilot } from './helpers.js';
import { calculateScore } from '../src/scoring/scoreCalculator.js';
import { SCORING } from '../src/config/scoringConfig.js';
import { EV } from '../src/scoring/events.js';
import { FIXED_DT } from '../src/game/simulation.js';

const drive = (sim, seconds, controls, hook) => {
  for (let i = 0; i < seconds / FIXED_DT; i++) {
    Object.assign(sim.controls, controls(i * FIXED_DT, sim));
    sim.step(FIXED_DT);
    hook?.(sim, i * FIXED_DT);
  }
};

// ---------------------------------------------------------------- physics feel
test('full throttle accelerates slowly (heavy bus): never above 2.0 m/s², 0-50 km/h takes > 8 s', () => {
  const sim = makeSim();
  let maxAx = 0;
  let t50 = null;
  // autopilot keeps the bus on the road (steering only); we force full throttle
  drive(sim, 40, () => (autopilot(sim), { steer: sim.controls.steer, throttle: 1, brake: 0 }), (s, t) => {
    maxAx = Math.max(maxAx, s.physics.state.axRaw);
    if (t50 === null && s.physics.state.u * 3.6 >= 50) t50 = t;
  });
  assert.ok(maxAx < 2.0, `peak acceleration ${maxAx.toFixed(2)}`);
  assert.ok(t50 > 8 && t50 < 30, `0-50 took ${t50}`);
});

test('automatic gearbox climbs through the gears and rpm stays inside limits', () => {
  const sim = makeSim();
  const gears = new Set();
  let maxRpm = 0;
  drive(sim, 60, () => (autopilot(sim), { steer: sim.controls.steer, throttle: 0.8, brake: 0 }), (s) => {
    gears.add(s.physics.state.gear);
    maxRpm = Math.max(maxRpm, s.physics.state.rpm);
  });
  assert.ok(gears.size >= 4, `gears used: ${[...gears]}`);
  assert.ok(maxRpm <= 2300 && maxRpm > 1000);
});

test('braking is progressive: light pedal decelerates gently, full pedal strongly', () => {
  const stop = (pedal) => {
    const sim = makeSim();
    sim.physics.state.u = 14; // 50 km/h
    let amax = 0;
    drive(sim, 30, () => ({ steer: 0, throttle: 0, brake: pedal }), (s) => (amax = Math.max(amax, -s.physics.state.axRaw)));
    return { amax, u: sim.physics.state.u };
  };
  const light = stop(0.3);
  const hard = stop(1);
  assert.ok(light.amax < 2.5, `light peak decel ${light.amax}`);
  assert.ok(hard.amax > 5, `hard peak decel ${hard.amax}`);
  assert.equal(hard.u, 0);
});

test('steering lock shrinks with speed and the bus leans OUTWARD in a turn', () => {
  const sim = makeSim();
  assert.ok(sim.physics.maxSteerAngle(1) > 4 * sim.physics.maxSteerAngle(25));
  sim.physics.state.u = 12;
  let roll = 0;
  let ay = 0;
  // steer left (-1 = left) for 3 s
  drive(sim, 3, () => ({ steer: -0.3, throttle: 0.15, brake: 0 }), (s) => {
    roll = s.physics.state.roll;
    ay = s.physics.state.ayRaw;
  });
  assert.ok(sim.physics.state.heading > 0.1, 'left steer should increase heading');
  assert.ok(ay > 0.3, 'accelerating to the left');
  assert.ok(roll > 0.002, `leans right in a left turn, roll=${roll}`);
});

test('passengers make the bus heavier and slower to accelerate', () => {
  const t = (pax) => {
    const sim = makeSim();
    sim.physics.setPassengers(pax);
    let t30 = null;
    drive(sim, 40, () => (autopilot(sim), { steer: sim.controls.steer, throttle: 1, brake: 0 }), (s, tt) => {
      if (t30 === null && s.physics.state.u * 3.6 >= 30) t30 = tt;
    });
    return t30;
  };
  assert.ok(t(50) > t(0));
});

// ---------------------------------------------------------------- road
test('road: lane point projects back to the same s and lateral offset', () => {
  const sim = makeSim();
  const road = sim.road;
  for (const s of [10, 700, 1500, 3000, 3240]) {
    const p = road.lanePoint(s, 1.75);
    const r = road.project(p.x, p.z);
    assert.ok(Math.abs(r.lat - 1.75) < 0.05, `lat ${r.lat}`);
    const ds = Math.abs(road.forwardDistance(r.s, s));
    assert.ok(Math.min(ds, road.length - ds) < 0.5);
  }
});

// ---------------------------------------------------------------- trips and scoring
test('a careful autopilot finishes on time with a high score', () => {
  const sim = runUntil(makeSim(), { maxSeconds: 700 });
  assert.ok(sim.finished);
  const r = sim.computeScore();
  assert.equal(r.categories.punctuality.details.status, 'on-time');
  assert.ok(r.categories.safety.score === 100);
  assert.ok(r.total > 85, `total ${r.total}`);
});

test('scoring is deterministic: same inputs give identical events and identical score', () => {
  const a = runUntil(makeSim(), { maxSeconds: 700 });
  const b = runUntil(makeSim(), { maxSeconds: 700 });
  assert.deepEqual(a.events, b.events);
  assert.deepEqual(a.computeScore(), calculateScore(b.events, SCORING));
  // ...and the server could rebuild it from JSON
  const viaJson = calculateScore(JSON.parse(JSON.stringify(a.events)), SCORING);
  assert.deepEqual(viaJson, a.computeScore());
});

test('a speeding, aggressive driver scores lower on comfort and rules', () => {
  const good = runUntil(makeSim(), { maxSeconds: 700 }).computeScore();
  const bad = runUntil(makeSim(), { maxSeconds: 700, pilot: { speedFactor: 1.35, aggressive: true } }).computeScore();
  assert.ok(bad.categories.rules.score < good.categories.rules.score - 5, `rules ${bad.categories.rules.score} vs ${good.categories.rules.score}`);
  assert.ok(bad.total < good.total);
});

test('ignoring signs and lights records violations', () => {
  const sim = runUntil(makeSim(), { maxSeconds: 700, pilot: { obeySigns: false } });
  const r = sim.computeScore().categories.rules.details;
  assert.ok(r.stopSigns >= 1, 'should have run a stop sign');
  assert.ok(r.redLights >= 0);
});

test('leaving the road is detected, uses the grass surface and costs safety points', () => {
  const sim = makeSim();
  let sawGrass = false;
  // drive straight at the first bend: bus leaves the road
  drive(sim, 40, (t) => ({ steer: 0, throttle: 0.6, brake: 0 }), (s) => (sawGrass ||= s.surface === 'grass'));
  assert.ok(sawGrass);
  const r = sim.computeScore();
  assert.ok(r.categories.safety.details.offroadEntries >= 1);
  assert.ok(r.categories.safety.score < 100);
});

test('punctuality: full inside the window, reduced when early or late, zero without arrival', () => {
  const mk = (actual) => [
    { type: EV.TRIP_START, t: 0, target: 300, passengers: 20 },
    { type: EV.ARRIVAL, t: actual, missed: false },
  ];
  const p = (a) => calculateScore(mk(a), SCORING).categories.punctuality;
  assert.equal(p(300).score, 100);
  assert.equal(p(325).score, 100); // inside +10 %
  assert.ok(p(380).score < 100 && p(380).score > 0);
  assert.equal(p(380).details.status, 'late');
  assert.ok(p(220).score < 100);
  assert.equal(p(220).details.status, 'early');
  assert.equal(p(600).score, 0);
  assert.equal(calculateScore([], SCORING).categories.punctuality.score, 0);
});

test('comfort: only values above the thresholds are penalised', () => {
  const sample = (ax, ay) => ({ type: EV.SAMPLE, t: 0, dt: 1, ax, ay, speed: 10, limit: 50, offroad: false, wrongLane: false });
  const calm = calculateScore([sample(0.5, 1.0), sample(-1.0, 0.5)], SCORING).categories.comfort.score;
  const harsh = calculateScore([sample(-4, 0), sample(0, 3), sample(2.5, 0)], SCORING).categories.comfort.score;
  assert.equal(calm, 100);
  assert.ok(harsh < 90);
});

// ---------------------------------------------------------------- traffic
test('AI traffic follows lanes, keeps its distance and never overlaps itself', () => {
  const sim = makeSim({ trafficCount: 9 });
  assert.ok(sim.traffic.cars.length >= 6);
  sim.controls.brake = 1;
  let minGap = Infinity;
  let maxLateral = 0;
  for (let i = 0; i < 180 / FIXED_DT; i++) {
    sim.step(FIXED_DT);
    if (i % 30 === 0) {
      for (const c of sim.traffic.cars) {
        const p = sim.road.project(c.x, c.z, c.s);
        maxLateral = Math.max(maxLateral, Math.abs(p.lat - c.lane.offset));
        for (const o of sim.traffic.cars) {
          if (o === c || o.lane !== c.lane) continue;
          minGap = Math.min(minGap, Math.hypot(o.x - c.x, o.z - c.z));
        }
      }
    }
  }
  assert.ok(minGap > 4.4, `closest same-lane distance ${minGap}`);
  assert.ok(maxLateral < 0.1);
  assert.ok(sim.traffic.cars.some((c) => c.speed > 3), 'cars should be moving');
});

test('colliding with a traffic car is recorded once, pushes the bus out and costs safety points', () => {
  const sim = makeSim({ trafficCount: 0 });
  // put a stationary car right in front of the bus in its lane
  const car = { id: 99, lane: sim.road.lanes[0], dir: 1, s: sim.roadPos.s + 14, speed: 0, factor: 1, color: 0xff0000, stun: 0, x: 0, z: 0, heading: 0 };
  sim.traffic._place(car);
  sim.traffic.cars.push(car);
  const frozen = () => (car.speed = 0); // the parked car stays put
  const hit = () => sim.events.some((e) => e.type === EV.COLLISION);
  drive(sim, 12, () => (hit() ? { steer: 0, throttle: 0, brake: 1 } : { steer: 0, throttle: 0.5, brake: 0 }), frozen);
  const hits = sim.events.filter((e) => e.type === EV.COLLISION);
  assert.equal(hits.length, 1, `collisions: ${hits.length}`);
  assert.ok(hits[0].speed > 0.3);
  assert.ok(sim.computeScore().categories.safety.score < 100);
});

test('the trip clock starts only when the bus first moves', () => {
  const sim = makeSim();
  for (let i = 0; i < 300; i++) sim.step(FIXED_DT);
  assert.equal(sim.trip.state, 'ready');
  assert.equal(sim.trip.time, 0);
  drive(sim, 3, () => ({ steer: 0, throttle: 0.5, brake: 0 }));
  assert.equal(sim.trip.state, 'driving');
  assert.ok(sim.trip.time > 1 && sim.trip.time < 3.2);
});

test('driving past the destination ends the trip as a missed stop', () => {
  const sim = runUntil(makeSim(), { maxSeconds: 700, pilot: { stopAtDest: false } });
  assert.ok(sim.finished);
  assert.ok(sim.events.some((e) => e.type === EV.MISSED_STOP));
  assert.ok(sim.computeScore().categories.rules.details.missedStop === 1);
});
