// Fuel, earnings and profile tests. Run with:  npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, runUntil } from './helpers.js';
import { FuelTank } from '../src/vehicle/fuel.js';
import { VEHICLE } from '../src/config/vehicleConfig.js';
import { ECONOMY } from '../src/config/economyConfig.js';
import { EV } from '../src/scoring/events.js';
import { calculateScore } from '../src/scoring/scoreCalculator.js';
import { SCORING } from '../src/config/scoringConfig.js';
import { calculateEarnings, fuelUsedFromEvents } from '../src/economy/earnings.js';
import { Profile } from '../src/economy/profile.js';
import { FIXED_DT } from '../src/game/simulation.js';

const fakeScore = (c, s, r, p, total = 100) => ({
  total,
  categories: { comfort: { score: c }, safety: { score: s }, rules: { score: r }, punctuality: { score: p } },
});
const baseEvents = (fuel = 2, extra = [], missed = false) => [
  { type: EV.TRIP_START, t: 0, target: 300, passengers: 30 },
  { type: EV.SAMPLE, t: 0.1, dt: 0.1, ax: 0, ay: 0, speed: 8, limit: 50, offroad: false, wrongLane: false, fuel },
  ...extra,
  { type: EV.ARRIVAL, t: 300, missed },
];
const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

// ---------------------------------------------------------------- fuel
test('fuel: standing at idle burns the configured idle rate', () => {
  const tank = new FuelTank(VEHICLE.fuel, VEHICLE.engine.maxRpm);
  for (let i = 0; i < 3600; i++) tank.update(1, { throttle: 0, rpm: 650, speed: 0 }); // one hour
  assert.ok(Math.abs(tank.used - VEHICLE.fuel.idleLitresPerHour) < 1e-6, `used ${tank.used}`);
  assert.ok(Math.abs(tank.level + tank.used - VEHICLE.fuel.tankCapacity) < 1e-9);
});

test('fuel: pressing the gas burns more than coasting, and coasting burns less than idling', () => {
  const burn = (throttle, speed) => {
    const t = new FuelTank(VEHICLE.fuel, VEHICLE.engine.maxRpm);
    t.update(10, { throttle, rpm: 1500, speed });
    return t.used;
  };
  assert.ok(burn(1, 10) > burn(0.3, 10));
  assert.ok(burn(0.3, 10) > burn(0, 10));
  assert.ok(burn(0, 10) < burn(0, 0), 'rolling with the pedal released must be cheaper than idling');
});

test('fuel: an empty tank stays at zero and never goes negative', () => {
  const tank = new FuelTank({ ...VEHICLE.fuel, tankCapacity: 0.01 }, VEHICLE.engine.maxRpm);
  for (let i = 0; i < 1000; i++) tank.update(0.1, { throttle: 1, rpm: 2000, speed: 10 });
  assert.equal(tank.level, 0);
  assert.ok(tank.empty);
  assert.ok(Math.abs(tank.used - 0.01) < 1e-9);
});

test('fuel: a normal trip uses a believable amount of diesel (20-80 L/100 km)', () => {
  const sim = makeSim();
  runUntil(sim);
  assert.ok(sim.finished);
  const per100 = sim.lastEarnings.fuelPer100km;
  assert.ok(per100 > 20 && per100 < 80, `${per100.toFixed(1)} L/100km`);
});

test('fuel: running dry cuts the engine, the bus slows down', () => {
  const sim = makeSim({ vehicleCfg: { ...VEHICLE, fuel: { ...VEHICLE.fuel, tankCapacity: 0.15 } } });
  let peak = 0;
  for (let i = 0; i < 120 / FIXED_DT; i++) {
    Object.assign(sim.controls, { steer: 0, throttle: 1, brake: 0 });
    sim.step(FIXED_DT);
    peak = Math.max(peak, sim.physics.state.u);
  }
  assert.ok(sim.fuel.empty);
  assert.ok(peak - sim.physics.state.u > 2, `peak ${peak.toFixed(1)} now ${sim.physics.state.u.toFixed(1)}`);
});

test('fuel: every trip starts with a full tank', () => {
  const sim = makeSim();
  runUntil(sim);
  assert.ok(sim.fuel.used > 0);
  sim.reset(2);
  assert.equal(sim.fuel.used, 0);
  assert.equal(sim.fuel.level, VEHICLE.fuel.tankCapacity);
});

// ---------------------------------------------------------------- earnings (exact numbers)
test('earnings: perfect trip on the office contract', () => {
  const e = calculateEarnings({ events: baseEvents(2), score: fakeScore(100, 100, 100, 100), distance: 3000 });
  // fare: 40 + 55×3 + 2×30 = 265 ; office keeps 20% = 53 ; bonuses 60+60+40+50+30 = 240
  assert.equal(e.fare.total, 265);
  assert.equal(e.officeCut, 53);
  assert.equal(e.bonuses.total, 240);
  assert.equal(e.youPay, 0, 'the office pays fuel and wear');
  assert.equal(e.costs.fuel.total, 36);
  assert.equal(e.costs.wear.total, 24);
  assert.equal(e.net, 265 - 53 + 240);
});

test('earnings: the owner contract pays its own fuel and wear (profit formula from the design document)', () => {
  const e = calculateEarnings({ events: baseEvents(2), score: fakeScore(100, 100, 100, 100), distance: 3000, contract: 'owner' });
  assert.equal(e.officeCut, 0);
  assert.equal(e.youPay, 36 + 24);
  assert.equal(e.net, 265 + 240 - 36 - 24);
});

test('earnings: collisions cost repair money (base + speed), capped', () => {
  const crash = (speed) => ({ type: EV.COLLISION, t: 50, speed, other: 1 });
  const clean = calculateEarnings({ events: baseEvents(2), score: fakeScore(100, 100, 100, 100), distance: 3000 });
  const hit = calculateEarnings({ events: baseEvents(2, [crash(5)]), score: fakeScore(100, 100, 100, 100), distance: 3000 });
  assert.equal(hit.costs.repairs.total, 25 + 12 * 5);
  assert.equal(hit.net, clean.net - 85);
  const huge = calculateEarnings({ events: baseEvents(2, [crash(40)]), score: fakeScore(100, 100, 100, 100), distance: 3000 });
  assert.equal(huge.costs.repairs.total, 250);
});

test('earnings: bonuses scale linearly and start above the threshold', () => {
  const at = (c) => calculateEarnings({ events: baseEvents(1), score: fakeScore(c, 0, 0, 0), distance: 3000 }).bonuses.comfort;
  assert.equal(at(50), 0);
  assert.equal(at(40), 0);
  assert.equal(at(75), 30);
  assert.equal(at(100), 60);
});

test('earnings: overshooting the bay pays a reduced fare and no bonuses', () => {
  const e = calculateEarnings({ events: baseEvents(2, [], true), score: fakeScore(100, 100, 100, 100), distance: 3000 });
  assert.equal(e.arrived, false);
  assert.equal(e.bonuses.total, 0);
  assert.equal(e.fare.total, Math.round(40 * 0.6) + Math.round(165 * 0.6) + Math.round(60 * 0.6));
});

test('earnings: an unknown contract is an error, not silent zeros', () => {
  assert.throws(() => calculateEarnings({ events: baseEvents(), score: fakeScore(100, 100, 100, 100), distance: 1000, contract: 'nope' }));
});

// ---------------------------------------------------------------- earnings from a real simulated trip
test('earnings: recomputing from the recorded events gives the same answer as the live game (server-verifiable)', () => {
  const sim = makeSim();
  runUntil(sim);
  const score = calculateScore(sim.events, SCORING);
  const again = calculateEarnings({ events: sim.events, score, distance: sim.trip.distance, contract: 'office' }, ECONOMY);
  assert.deepEqual(again, sim.lastEarnings);
  assert.ok(Math.abs(fuelUsedFromEvents(sim.events) - sim.fuel.used) < 0.01);
});

test('earnings: a clean trip pays more than a reckless one', () => {
  const clean = makeSim();
  runUntil(clean);
  const rough = makeSim();
  runUntil(rough, { pilot: { aggressive: true, speedFactor: 1.35, obeySigns: false } });
  assert.ok(rough.finished, 'the reckless driver still reaches the bay in this test');
  assert.ok(clean.lastEarnings.net > rough.lastEarnings.net, `clean ${clean.lastEarnings.net} vs reckless ${rough.lastEarnings.net}`);
  assert.ok(clean.lastEarnings.net > 0);
});

// ---------------------------------------------------------------- profile
test('profile: books a trip and survives a reload', () => {
  const storage = memoryStorage();
  const p = new Profile(storage);
  assert.equal(p.cash, ECONOMY.startingCash);
  p.applyTrip({ net: 377, reputation: 90 }, { total: 89.8 });
  const q = new Profile(storage);
  assert.equal(q.cash, 377);
  assert.equal(q.reputation, 90);
  assert.equal(q.trips, 1);
  assert.equal(q.bestScore, 89.8);
});

test('profile: cash never goes below zero', () => {
  const p = new Profile(memoryStorage());
  p.applyTrip({ net: 100, reputation: 10 }, { total: 50 });
  p.applyTrip({ net: -400, reputation: 5 }, { total: 30 });
  assert.equal(p.cash, 0);
  assert.equal(p.trips, 2);
  assert.equal(p.bestScore, 50);
});

test('profile: a corrupt or hostile save is ignored', () => {
  const storage = memoryStorage();
  storage.setItem('bus-sim-profile-v1', '{not json');
  assert.equal(new Profile(storage).cash, ECONOMY.startingCash);
  storage.setItem('bus-sim-profile-v1', JSON.stringify({ cash: 'a lot', reputation: -5, trips: 2.7, bestScore: null }));
  const p = new Profile(storage);
  assert.equal(p.cash, ECONOMY.startingCash);
  assert.equal(p.reputation, 0);
  assert.equal(p.trips, 2);
});

test('profile: works when storage throws (private browsing)', () => {
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  const p = new Profile(broken);
  assert.doesNotThrow(() => p.applyTrip({ net: 50, reputation: 1 }, { total: 60 }));
  assert.equal(p.cash, 50);
});
