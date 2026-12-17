// =====================================================================================
//  SCORE CALCULATOR - the heart of the game.
//  calculateScore(events, scoringConfig) -> breakdown.  Pure and deterministic:
//  same events in = same score out. No clocks, no randomness, no game objects.
//  All numbers come from src/config/scoringConfig.js.
// =====================================================================================

import { EV } from './events.js';
import { clamp, lerp } from '../util/math.js';

export function calculateScore(events, cfg) {
  const comfort = { lateral: 0, braking: 0, accel: 0, lateralSec: 0, brakingSec: 0, accelSec: 0, maxLat: 0, maxBrake: 0 };
  const safety = { collisions: 0, collisionPenalty: 0, offroadSec: 0, offroadEntries: 0, offroadPenalty: 0 };
  const rules = { speedingSec: 0, speedingPenalty: 0, maxOver: 0, redLights: 0, stopSigns: 0, wrongLaneSec: 0, missedStop: 0, penalty: 0 };
  let start = null;
  let arrival = null;
  let prevOff = false;

  for (const e of events) {
    switch (e.type) {
      case EV.TRIP_START:
        start = e;
        break;

      case EV.SAMPLE: {
        const dt = e.dt;
        // ---- comfort ----
        const lat = Math.abs(e.ay);
        const c = cfg.comfort;
        comfort.maxLat = Math.max(comfort.maxLat, lat);
        if (lat > c.lateralThreshold) {
          comfort.lateral += (lat - c.lateralThreshold) * c.lateralRate * dt;
          comfort.lateralSec += dt;
        }
        const brake = -e.ax;
        comfort.maxBrake = Math.max(comfort.maxBrake, brake);
        if (brake > c.brakeThreshold) {
          comfort.braking += (brake - c.brakeThreshold) * c.brakeRate * dt;
          comfort.brakingSec += dt;
        }
        if (e.ax > c.accelThreshold) {
          comfort.accel += (e.ax - c.accelThreshold) * c.accelRate * dt;
          comfort.accelSec += dt;
        }
        // ---- safety: leaving the road ----
        if (e.offroad) {
          safety.offroadSec += dt;
          safety.offroadPenalty += cfg.safety.offroadPerSecond * dt;
          if (!prevOff) {
            safety.offroadEntries += 1;
            safety.offroadPenalty += cfg.safety.offroadEntry;
          }
        }
        prevOff = e.offroad;
        // ---- rules: speeding & wrong lane ----
        const limitMs = e.limit / 3.6;
        const over = e.speed - limitMs * (1 + cfg.rules.speedTolerance);
        if (over > 0) {
          rules.speedingSec += dt;
          rules.speedingPenalty += over * cfg.rules.speedingRate * dt;
          rules.maxOver = Math.max(rules.maxOver, over * 3.6);
        }
        if (e.wrongLane) rules.wrongLaneSec += dt;
        break;
      }

      case EV.COLLISION: {
        safety.collisions += 1;
        safety.collisionPenalty += Math.min(cfg.safety.collisionBase + e.speed * cfg.safety.collisionPerMps, cfg.safety.collisionMax);
        break;
      }
      case EV.RED_LIGHT:
        rules.redLights += 1;
        break;
      case EV.STOP_SIGN:
        rules.stopSigns += 1;
        break;
      case EV.MISSED_STOP:
        rules.missedStop += 1;
        break;
      case EV.ARRIVAL:
        arrival = e;
        break;
      default:
        break;
    }
  }

  // ---------------- category scores (each 0..100) ----------------
  const comfortPenalty = comfort.lateral + comfort.braking + comfort.accel;
  const comfortScore = clamp(100 - comfortPenalty, 0, 100);

  const safetyPenalty = safety.collisionPenalty + safety.offroadPenalty;
  const safetyScore = clamp(100 - safetyPenalty, 0, 100);

  rules.penalty =
    rules.speedingPenalty +
    rules.redLights * cfg.rules.redLight +
    rules.stopSigns * cfg.rules.stopSign +
    rules.wrongLaneSec * cfg.rules.wrongLanePerSecond +
    rules.missedStop * cfg.rules.missedStop;
  const rulesScore = clamp(100 - rules.penalty, 0, 100);

  // ---------------- punctuality ----------------
  const p = cfg.punctuality;
  const punctuality = { target: 0, actual: 0, diff: 0, status: 'no-arrival', score: 0 };
  if (start && arrival) {
    const target = start.target;
    const actual = arrival.t - start.t;
    const rel = (actual - target) / target; // negative = early
    punctuality.target = target;
    punctuality.actual = actual;
    punctuality.diff = actual - target;
    if (rel < -p.windowEarly) {
      punctuality.score = 100 * clamp(1 - (-rel - p.windowEarly) / (p.earlyFalloff - p.windowEarly), 0, 1);
      punctuality.status = 'early';
    } else if (rel > p.windowLate) {
      punctuality.score = 100 * clamp(1 - (rel - p.windowLate) / (p.lateFalloff - p.windowLate), 0, 1);
      punctuality.status = 'late';
    } else {
      punctuality.score = 100;
      punctuality.status = 'on-time';
    }
    if (arrival.missed) punctuality.status += ' (missed stop)';
  }

  // ---------------- total ----------------
  const w = cfg.weights;
  const wsum = w.comfort + w.safety + w.rules + w.punctuality;
  const total =
    (comfortScore * w.comfort + safetyScore * w.safety + rulesScore * w.rules + punctuality.score * w.punctuality) / wsum;

  let stars = 1;
  let title = '';
  for (const [min, st, name] of cfg.ratings) {
    if (total >= min) {
      stars = st;
      title = name;
      break;
    }
  }

  return {
    total: Math.round(total * 10) / 10,
    stars,
    title,
    categories: {
      comfort: { score: comfortScore, weight: w.comfort, details: comfort, penalty: comfortPenalty },
      safety: { score: safetyScore, weight: w.safety, details: safety, penalty: safetyPenalty },
      rules: { score: rulesScore, weight: w.rules, details: rules, penalty: rules.penalty },
      punctuality: { score: punctuality.score, weight: w.punctuality, details: punctuality },
    },
  };
}
