// Full-screen overlays: start menu, pause menu and the end-of-trip score breakdown.

import { ECONOMY } from '../config/economyConfig.js';

const money = (n) => `${n < 0 ? '−' : ''}${ECONOMY.currencySymbol}${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
const signed = (n) => `${n < 0 ? '−' : '+'}${ECONOMY.currencySymbol}${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const mmss = (s) => `${Math.floor(Math.abs(s) / 60)}:${String(Math.round(Math.abs(s) % 60)).padStart(2, '0')}`;
const pct = (v) => `${Math.round(v)}`;

export class Screens {
  constructor(root) {
    this.root = root;
    this.current = null;
  }

  clear() {
    if (this.current) this.current.remove();
    this.current = null;
  }

  _show(html) {
    this.clear();
    const d = document.createElement('div');
    d.className = 'screen';
    d.innerHTML = `<div class="card">${html}</div>`;
    this.root.appendChild(d);
    this.current = d;
    return d;
  }

  menu({ onStart, onToggleTilt, tiltSupported, profile, routes = [], selectedRoute, onSelectRoute }) {
    const d = this._show(`
      <h1>🚌 Bus Driver Simulator</h1>
      <p>Drive like a professional: <b>smooth, safe, law-abiding and on time</b>. Speed does not win here.</p>
      ${
        profile
          ? `<div class="wallet"><span>💰 Cash <b>${money(profile.cash)}</b></span><span>⭐ Reputation <b>${Math.round(profile.reputation)}</b></span><span>🚌 Trips <b>${profile.trips}</b></span></div>`
          : ''
      }
      ${
        routes.length > 1
          ? `<div class="routes"><b>Route</b>${routes
              .map(
                (r) => `<label class="route${r.id === selectedRoute ? ' on' : ''}">
                  <input type="radio" name="route" value="${r.id}"${r.id === selectedRoute ? ' checked' : ''}>
                  <span><b>${r.name}</b><small>${r.blurb}</small><small>${r.km.toFixed(1)} km · target ${mmss(r.targetSeconds)}</small></span>
                </label>`
              )
              .join('')}</div>`
          : ''
      }
      <div class="help">
        <b>Keyboard:</b> ← → steer · ↑ / W gas · ↓ / S / Space brake · R reverse · C camera · P pause<br>
        <b>Touch:</b> drag the wheel, press the pedals (lower on the pedal = harder press).
      </div>
      <p><b>Mode:</b> Solo (offline) &nbsp;·&nbsp; <span style="opacity:.6">2-player and 4-player team modes come with online play (Phase 3)</span></p>
      <div class="row">
        <button class="btn big" data-a="start">Start trip</button>
        ${tiltSupported ? '<button class="btn" data-a="tilt">Tilt steering: off</button>' : ''}
      </div>`);
    d.querySelector('[data-a=start]').onclick = onStart;
    d.querySelectorAll('input[name=route]').forEach((el) => (el.onchange = () => onSelectRoute && onSelectRoute(el.value)));
    const t = d.querySelector('[data-a=tilt]');
    if (t) {
      t.onclick = async () => {
        const on = await onToggleTilt();
        t.textContent = `Tilt steering: ${on ? 'on' : 'off'}`;
        t.classList.toggle('on', on);
      };
    }
  }

  pause({ onResume, onRestart, onMenu }) {
    const d = this._show(`
      <h2>Paused</h2>
      <div class="row">
        <button class="btn big" data-a="resume">Resume</button>
        <button class="btn" data-a="restart">Restart trip</button>
        <button class="btn" data-a="menu">Main menu</button>
      </div>`);
    d.querySelector('[data-a=resume]').onclick = onResume;
    d.querySelector('[data-a=restart]').onclick = onRestart;
    d.querySelector('[data-a=menu]').onclick = onMenu;
  }

  _earnings(e, profile) {
    const line = (label, amount, cls, sub) =>
      `<div class="ln"><span>${label}</span><span class="${cls}">${amount}</span></div>${sub ? `<div class="ln sub"><span>${sub}</span></div>` : ''}`;
    const km = e.distance / 1000;
    const b = e.bonuses;
    const bonusParts = [['Comfort', b.comfort], ['Safety', b.safety], ['Rules', b.rules], ['Punctuality', b.punctuality], ['Clean trip', b.clean]]
      .filter(([, v]) => v > 0)
      .map(([n, v]) => `${n} ${signed(v)}`);
    const cost = (label, c, sub) => (c.covered ? line(label, 'paid by office', '', sub) : line(label, signed(-c.total), 'minus', sub));
    const rows = [
      line(`Fare (${e.passengers} passengers · ${km.toFixed(1)} km)`, signed(e.fare.total), 'plus', e.arrived ? '' : 'Reduced: you overshot the bay'),
      e.officeCut > 0 ? line('Port office share', signed(-e.officeCut), 'minus') : '',
      line('Performance bonuses', signed(b.total), b.total > 0 ? 'plus' : '', bonusParts.join(' · ') || (e.arrived ? '' : 'None: the bay was missed')),
      cost(`Fuel (${e.costs.fuel.litres.toFixed(1)} L · ${e.fuelPer100km.toFixed(0)} L/100 km)`, e.costs.fuel),
      cost('Routine wear', e.costs.wear),
      e.costs.repairs.count > 0 ? cost(`Crash repairs (${e.costs.repairs.count})`, e.costs.repairs) : '',
      `<div class="ln net"><span>Trip profit</span><span class="${e.net >= 0 ? 'plus' : 'minus'}">${signed(e.net)}</span></div>`,
    ].join('');
    const wallet = profile
      ? `<div class="note">Balance ${money(profile.cash)} · Reputation +${e.reputation} (total ${Math.round(profile.reputation)}) · ${e.contractLabel}</div>`
      : `<div class="note">${e.contractLabel}</div>`;
    return `<div class="money"><h3>💰 Trip earnings</h3>${rows}${wallet}</div>`;
  }

  results(r, trip, { earnings, profile, onAgain, onMenu }) {
    const c = r.categories;
    const cd = c.comfort.details;
    const sd = c.safety.details;
    const rd = c.rules.details;
    const pd = c.punctuality.details;
    const cat = (name, icon, score, weight, lines) => `
      <div class="cat">
        <div class="h"><span>${icon} ${name}</span><span>${pct(score)} / 100 <span style="opacity:.55;font-weight:500">(×${weight}%)</span></span></div>
        <div class="bar"><i style="width:${score}%;background:${score > 75 ? 'var(--good)' : score > 45 ? '#f5c431' : 'var(--bad)'}"></i></div>
        <small>${lines.join('<br>')}</small>
      </div>`;

    const comfortLines = [];
    if (cd.lateralSec > 0) comfortLines.push(`Hard cornering for ${cd.lateralSec.toFixed(1)} s (peak ${cd.maxLat.toFixed(1)} m/s²)`);
    if (cd.brakingSec > 0) comfortLines.push(`Harsh braking for ${cd.brakingSec.toFixed(1)} s (peak ${cd.maxBrake.toFixed(1)} m/s²)`);
    if (cd.accelSec > 0) comfortLines.push(`Harsh acceleration for ${cd.accelSec.toFixed(1)} s`);
    if (!comfortLines.length) comfortLines.push('Passengers felt nothing. Perfect.');

    const safetyLines = [];
    if (sd.collisions) safetyLines.push(`${sd.collisions} collision${sd.collisions > 1 ? 's' : ''}`);
    if (sd.offroadEntries) safetyLines.push(`Left the road ${sd.offroadEntries}× (${sd.offroadSec.toFixed(1)} s off the asphalt)`);
    if (!safetyLines.length) safetyLines.push('No collisions, never left the road.');

    const rulesLines = [];
    if (rd.speedingSec > 0) rulesLines.push(`Speeding for ${rd.speedingSec.toFixed(1)} s (up to ${rd.maxOver.toFixed(0)} km/h over)`);
    if (rd.redLights) rulesLines.push(`Ran ${rd.redLights} red light${rd.redLights > 1 ? 's' : ''}`);
    if (rd.stopSigns) rulesLines.push(`Did not stop at ${rd.stopSigns} stop sign${rd.stopSigns > 1 ? 's' : ''}`);
    if (rd.wrongLaneSec > 0.5) rulesLines.push(`Wrong side of the road for ${rd.wrongLaneSec.toFixed(1)} s`);
    if (rd.missedStop) rulesLines.push('Drove past the destination bay');
    if (!rulesLines.length) rulesLines.push('Followed every rule.');

    const diff = pd.diff;
    const punctLines = [
      `Target ${mmss(pd.target)} · Actual ${mmss(pd.actual)}`,
      pd.status.startsWith('on-time') ? 'Arrived inside the target window.' : `${mmss(diff)} ${diff < 0 ? 'too early' : 'too late'}`,
    ];

    const d = this._show(`
      <h2>Trip complete — ${trip.dest.name}</h2>
      <div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap">
        <div class="big-score">${pct(r.total)}</div>
        <div><div class="stars">${stars(r.stars)}</div><div>${r.title}</div></div>
      </div>
      ${cat('Comfort', '🪑', c.comfort.score, c.comfort.weight, comfortLines)}
      ${cat('Safety', '🛡️', c.safety.score, c.safety.weight, safetyLines)}
      ${cat('Traffic rules', '🚦', c.rules.score, c.rules.weight, rulesLines)}
      ${cat('Punctuality', '⏱️', c.punctuality.score, c.punctuality.weight, punctLines)}
      ${earnings ? this._earnings(earnings, profile) : ''}
      <div class="row">
        <button class="btn big" data-a="again">Drive again</button>
        <button class="btn" data-a="menu">Main menu</button>
      </div>`);
    d.querySelector('[data-a=again]').onclick = onAgain;
    d.querySelector('[data-a=menu]').onclick = onMenu;
  }
}
