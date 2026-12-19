// Route list tests. Run with:  npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, runUntil } from './helpers.js';
import { Road } from '../src/road/road.js';
import { ROUTES, DEFAULT_ROUTE_ID, getRoute, routeSummaries } from '../src/road/routes.js';
import { Profile } from '../src/economy/profile.js';

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

test('routes: ids are unique and the default is the first route', () => {
  const ids = ROUTES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(DEFAULT_ROUTE_ID, ROUTES[0].id);
});

test('routes: an unknown id falls back to the default route', () => {
  assert.equal(getRoute('does-not-exist').id, DEFAULT_ROUTE_ID);
  assert.equal(getRoute(undefined).id, DEFAULT_ROUTE_ID);
  assert.equal(getRoute('city-short').id, 'city-short');
});

test('routes: summaries have a real length and target time, and the short route is shorter', () => {
  const s = Object.fromEntries(routeSummaries().map((r) => [r.id, r]));
  for (const r of Object.values(s)) {
    assert.ok(r.km > 0.5 && r.targetSeconds > 60, `${r.id}: ${r.km} km`);
  }
  assert.ok(s['city-short'].km < s['city-full'].km);
});

for (const route of ROUTES) {
  test(`routes: the autopilot drives "${route.id}" to the bay and earns money`, () => {
    const sim = makeSim({ road: new Road(route.road) });
    assert.equal(sim.trip.dest.name, route.road.places.dest.name);
    runUntil(sim);
    assert.ok(sim.finished, 'trip finished');
    assert.equal(sim.lastEarnings.arrived, true, 'reached the bay, did not overshoot');
    assert.ok(sim.lastResult.total > 70, `score ${sim.lastResult.total}`);
    assert.ok(sim.lastEarnings.net > 0, `net ${sim.lastEarnings.net}`);
  });
}

test('routes: a shorter route pays a smaller fare', () => {
  const run = (id) => {
    const sim = makeSim({ road: new Road(getRoute(id).road) });
    runUntil(sim);
    return sim.lastEarnings;
  };
  assert.ok(run('city-short').fare.total < run('city-full').fare.total);
});

test('routes: the chosen route is remembered between visits', () => {
  const storage = memoryStorage();
  const p = new Profile(storage);
  assert.equal(p.routeId, DEFAULT_ROUTE_ID);
  p.setRoute('city-short');
  assert.equal(new Profile(storage).routeId, 'city-short');
});
