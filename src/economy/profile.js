// The player's saved progress: cash, reputation points and trip history.
// Saved in the browser's localStorage (offline phase). Pure logic otherwise, so it also runs in Node tests:
// pass any object with getItem/setItem as `storage`.

import { ECONOMY } from '../config/economyConfig.js';

const KEY = 'bus-sim-profile-v1';

function browserStorage() {
  try {
    const s = globalThis.localStorage;
    if (s) return s;
  } catch {
    /* private window or blocked storage: fall through to memory */
  }
  const mem = new Map();
  return { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
}

const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);

export class Profile {
  constructor(storage = browserStorage(), cfg = ECONOMY) {
    this.storage = storage;
    this.cfg = cfg;
    this.cash = cfg.startingCash;
    this.reputation = 0; // sum of trip scores: measures professionalism, cannot be spent
    this.trips = 0;
    this.bestScore = 0;
    this.load();
  }

  load() {
    try {
      const raw = this.storage.getItem(KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      this.cash = Math.max(0, num(d.cash, this.cash));
      this.reputation = Math.max(0, num(d.reputation, 0));
      this.trips = Math.max(0, Math.floor(num(d.trips, 0)));
      this.bestScore = Math.max(0, num(d.bestScore, 0));
    } catch {
      /* corrupt save: keep defaults */
    }
  }

  save() {
    try {
      this.storage.setItem(KEY, JSON.stringify({ cash: this.cash, reputation: this.reputation, trips: this.trips, bestScore: this.bestScore }));
    } catch {
      /* storage full or blocked: the game still works, progress just is not kept */
    }
  }

  /**
   * Book a finished trip. Cash never drops below zero (the office contract is the safety net against bankruptcy).
   * Call it ONCE per trip.
   */
  applyTrip(earnings, score) {
    this.cash = Math.max(0, this.cash + earnings.net);
    this.reputation += earnings.reputation;
    this.trips += 1;
    this.bestScore = Math.max(this.bestScore, score.total);
    this.save();
  }
}
