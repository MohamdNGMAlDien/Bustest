// Heads-up display: speed, speed limit, gear/rpm, trip timer vs target, distance, passengers,
// a live score, and short "toasts" for things that cost points. It only READS the simulation.

import { calculateScore } from '../scoring/scoreCalculator.js';
import { EV } from '../scoring/events.js';

const fmtTime = (s) => {
  s = Math.max(0, Math.round(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export class Hud {
  constructor(root, sim) {
    this.sim = sim;
    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.innerHTML = `
      <div class="panel speed">
        <div class="v" data-k="speed">0</div><div class="u">KM/H</div>
        <div class="row"><div class="limit" data-k="limit">50</div><div class="gear" data-k="gear">N</div></div>
        <div class="rpm"><i data-k="rpm"></i></div>
      </div>
      <div class="panel trip">
        <div class="dest" data-k="dest"></div>
        <div class="time"><span data-k="time">0:00</span> <small>/ <span data-k="target">0:00</span></small></div>
        <div class="bar"><i data-k="progress"></i></div>
      </div>
      <div class="panel info">
        <div>Distance <b data-k="dist">0</b> m</div>
        <div>Passengers <b data-k="pax">0</b></div>
        <div>Fuel used <b data-k="fuel">0.0</b> L</div>
      </div>
      <div class="panel score">
        <div class="l">SCORE</div><div class="n" data-k="score">100</div>
        <div class="meter"><i data-k="comfort"></i></div>
        <div class="l">COMFORT</div>
      </div>
      <div class="toast" data-k="toast"></div>
      <div class="panel banner" data-k="banner"></div>`;
    root.appendChild(this.el);
    this.q = {};
    this.el.querySelectorAll('[data-k]').forEach((n) => (this.q[n.dataset.k] = n));
    this.toastTimer = 0;
    this.scoreTimer = 0;
    this.lastEventIndex = 0;
    this.comfortSmooth = 1;
    this._last = {};
  }

  setVisible(v) {
    this.el.style.display = v ? '' : 'none';
  }

  /** set text only when it changed (cheap on phones) */
  _t(key, text) {
    if (this._last[key] !== text) {
      this._last[key] = text;
      this.q[key].textContent = text;
    }
  }

  toast(text, kind = 'bad') {
    const t = this.q.toast;
    t.textContent = text;
    t.className = `toast show ${kind}`;
    this.toastTimer = 1.6;
  }

  reset() {
    this.lastEventIndex = 0;
    this.comfortSmooth = 1;
    this._last = {};
    this.q.score.textContent = '100';
  }

  update(dt) {
    const sim = this.sim;
    const s = sim.physics.state;
    const trip = sim.trip;

    this._t('speed', String(Math.round(Math.abs(s.u) * 3.6)));
    this._t('limit', String(sim.speedLimit));
    const over = Math.abs(s.u) * 3.6 > sim.speedLimit * 1.05;
    this.q.limit.classList.toggle('over', over);
    this._t('gear', s.gear < 0 ? 'R' : Math.abs(s.u) < 0.2 && s.throttleApplied < 0.05 ? 'N' : String(s.gear));
    const e = sim.vehicleCfg.engine;
    this.q.rpm.style.width = `${Math.min(100, ((s.rpm - e.idleRpm) / (e.maxRpm - e.idleRpm)) * 100)}%`;

    this._t('dest', `${trip.start.name}  →  ${trip.dest.name}`);
    this._t('time', fmtTime(trip.time));
    this._t('target', fmtTime(trip.targetTime));
    this.q.time.style.color = trip.time > trip.targetTime * 1.1 ? '#ff5a4f' : '';
    this._t('dist', String(Math.round(trip.distanceRemaining)));
    this._t('pax', String(trip.passengers));
    this._t('fuel', sim.fuel.used.toFixed(1));
    const frac = trip.distance ? 1 - trip.distanceRemaining / trip.distance : 0;
    this.q.progress.style.width = `${Math.min(100, Math.max(0, frac * 100))}%`;

    // comfort meter: how close are we to the "passengers feel it" thresholds?
    const sc = sim.scoringCfg.comfort;
    const stress = Math.max(Math.abs(s.ay) / sc.lateralThreshold, -s.ax / sc.brakeThreshold, s.ax / sc.accelThreshold);
    const target = Math.max(0, 1 - Math.max(0, stress - 0.4) / 0.9);
    this.comfortSmooth += (target - this.comfortSmooth) * Math.min(1, dt * 6);
    this.q.comfort.style.width = `${this.comfortSmooth * 100}%`;
    this.q.comfort.style.background = this.comfortSmooth > 0.6 ? 'var(--good)' : this.comfortSmooth > 0.3 ? '#f5c431' : 'var(--bad)';

    // banner messages
    let banner = '';
    if (trip.state === 'ready') banner = 'Press <b>GAS</b> (or ↑ / W) to depart. The clock starts when you move.';
    else if (sim.fuel.empty) banner = '⛽ <b>Out of fuel!</b> The engine has cut out.';
    else if (sim.offroad) banner = '⚠ You left the road!';
    else if (sim.wrongLane) banner = '⚠ Wrong side of the road';
    else if (trip.state === 'driving' && trip.distanceRemaining < 120) banner = 'Stop in the <b>green bay</b> on the right.';
    if (this._last.banner !== banner) {
      this._last.banner = banner;
      this.q.banner.innerHTML = banner;
      this.q.banner.style.display = banner ? '' : 'none';
    }

    // toasts for newly recorded events
    const ev = sim.recorder.events;
    for (; this.lastEventIndex < ev.length; this.lastEventIndex++) {
      const x = ev[this.lastEventIndex];
      if (x.type === EV.COLLISION) this.toast('💥 Collision!');
      else if (x.type === EV.RED_LIGHT) this.toast('🚦 Red light!');
      else if (x.type === EV.STOP_SIGN) this.toast('🛑 You did not stop');
      else if (x.type === EV.MISSED_STOP) this.toast('Missed the stop!');
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.q.toast.classList.remove('show');
    }

    // live score twice per second (the same function the final result uses)
    this.scoreTimer -= dt;
    if (this.scoreTimer <= 0 && trip.state === 'driving') {
      this.scoreTimer = 0.5;
      const r = calculateScore(sim.recorder.events.concat({ type: EV.ARRIVAL, t: trip.targetTime, missed: false }), sim.scoringCfg);
      // the live score ignores punctuality (you cannot know yet), so show the other three weighted
      const c = r.categories;
      const w = c.comfort.weight + c.safety.weight + c.rules.weight;
      const live = (c.comfort.score * c.comfort.weight + c.safety.score * c.safety.weight + c.rules.score * c.rules.weight) / w;
      this._t('score', String(Math.round(live)));
    }
  }
}
