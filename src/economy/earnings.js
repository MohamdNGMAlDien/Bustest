// =====================================================================================
//  EARNINGS - turns one finished trip into money.
//  calculateEarnings(...) is pure and deterministic, like calculateScore(): the same recorded
//  events in give the same money out, so a server can recompute it to verify a client.
//  All numbers come from src/config/economyConfig.js.
// =====================================================================================

import { EV } from '../scoring/events.js';
import { clamp } from '../util/math.js';
import { ECONOMY } from '../config/economyConfig.js';

/** Litres burnt so far, read from the cumulative `fuel` field the simulation writes into SAMPLE events. */
export function fuelUsedFromEvents(events) {
  let used = 0;
  for (const e of events) if (e.type === EV.SAMPLE && e.fuel > used) used = e.fuel;
  return used;
}

/**
 * @param events   the trip's recorded events
 * @param score    result of calculateScore(events, scoringCfg)
 * @param distance route length in metres
 * @param contract key of ECONOMY.contracts ('office' | 'owner')
 */
export function calculateEarnings({ events, score, distance, contract = 'office' }, cfg = ECONOMY) {
  const terms = cfg.contracts[contract];
  if (!terms) throw new Error(`Unknown contract "${contract}"`);

  let passengers = 0;
  let arrival = null;
  let repairRaw = 0;
  let collisions = 0;
  for (const e of events) {
    if (e.type === EV.TRIP_START) passengers = e.passengers;
    else if (e.type === EV.ARRIVAL) arrival = e;
    else if (e.type === EV.COLLISION) {
      collisions += 1;
      repairRaw += Math.min(cfg.costs.repair.base + cfg.costs.repair.perMps * e.speed, cfg.costs.repair.max);
    }
  }
  const arrived = !!arrival && !arrival.missed;
  const km = distance / 1000;

  // ---- income ----
  const f = cfg.fare;
  const fareFactor = !arrival ? 0 : arrival.missed ? f.missedStopFactor : 1;
  const fare = {
    base: Math.round(f.base * fareFactor),
    distance: Math.round(f.perKm * km * fareFactor),
    passengers: Math.round(f.perPassenger * passengers * fareFactor),
  };
  fare.total = fare.base + fare.distance + fare.passengers;
  const officeCut = Math.round(fare.total * terms.officeShare);

  // ---- performance bonuses (only for reaching the bay) ----
  const bonuses = { comfort: 0, safety: 0, rules: 0, punctuality: 0, clean: 0 };
  if (arrived) {
    for (const cat of ['comfort', 'safety', 'rules', 'punctuality']) {
      const { max, from } = cfg.bonuses[cat];
      const k = clamp((score.categories[cat].score - from) / (100 - from), 0, 1);
      bonuses[cat] = Math.round(max * k);
    }
    if (score.categories.safety.score >= 100 && score.categories.rules.score >= 100) bonuses.clean = cfg.bonuses.cleanTrip;
  }
  bonuses.total = bonuses.comfort + bonuses.safety + bonuses.rules + bonuses.punctuality + bonuses.clean;

  // ---- costs (some are paid by the office, depending on the contract) ----
  const litres = fuelUsedFromEvents(events);
  const costs = {
    fuel: { litres, total: Math.round(litres * cfg.costs.fuelPricePerLitre), covered: terms.coversFuel },
    wear: { total: Math.round(km * cfg.costs.wearPerKm), covered: terms.coversWear },
    repairs: { count: collisions, total: Math.round(repairRaw), covered: terms.coversRepairs },
  };
  const youPay = ['fuel', 'wear', 'repairs'].reduce((sum, k) => sum + (costs[k].covered ? 0 : costs[k].total), 0);

  return {
    contract,
    contractLabel: terms.label,
    arrived,
    passengers,
    distance,
    fare,
    officeCut,
    bonuses,
    costs,
    youPay,
    net: fare.total - officeCut + bonuses.total - youPay,
    fuelPer100km: km > 0 ? (litres / km) * 100 : 0,
    reputation: Math.round(score.total),
  };
}
