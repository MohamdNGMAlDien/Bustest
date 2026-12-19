// All CSS for the HUD, touch controls and screens, injected once. Plain CSS - easy to restyle.

export const CSS = `
:root { --panel: rgba(12,18,26,.72); --accent:#f5c431; --good:#3ddc84; --bad:#ff5a4f; --text:#f2f5f8; }
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
html, body { margin:0; height:100%; overflow:hidden; background:#0f1720; color:var(--text);
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; touch-action:none; user-select:none; -webkit-user-select:none; }
#app { position:fixed; inset:0; }
#game-canvas { position:absolute; inset:0; width:100%; height:100%; display:block; }
#ui { position:absolute; inset:0; pointer-events:none; }
#ui > * { pointer-events:auto; }
.hud { position:absolute; inset:0; pointer-events:none !important; }
.hud > * { pointer-events:none; position:absolute; }
.panel { background:var(--panel); border-radius:14px; padding:8px 12px; backdrop-filter: blur(4px); }
.hud .speed { left:max(12px, env(safe-area-inset-left)); top:12px; text-align:center; min-width:110px; }
.hud .speed .v { font-size:44px; font-weight:800; line-height:1; font-variant-numeric: tabular-nums; }
.hud .speed .u { font-size:12px; opacity:.7; letter-spacing:.08em; }
.hud .speed .row { display:flex; align-items:center; justify-content:center; gap:10px; margin-top:6px; }
.limit { width:42px; height:42px; border-radius:50%; background:#fff; border:5px solid #d62020; color:#111;
  display:flex; align-items:center; justify-content:center; font-weight:800; font-size:16px; }
.limit.over { animation: blink .5s infinite alternate; }
@keyframes blink { to { background:#ffd0cc; } }
.gear { font-size:20px; font-weight:700; background:#000a; border-radius:8px; padding:4px 10px; }
.rpm { height:5px; border-radius:3px; background:#ffffff22; margin-top:6px; overflow:hidden; }
.rpm i { display:block; height:100%; background:var(--accent); width:0; }
.hud .trip { left:50%; top:12px; transform:translateX(-50%); text-align:center; min-width:220px; }
.hud .trip .dest { font-size:12px; opacity:.8; }
.hud .trip .time { font-size:26px; font-weight:800; font-variant-numeric: tabular-nums; }
.hud .trip .time small { font-size:13px; opacity:.7; font-weight:600; }
.hud .trip .bar { height:6px; border-radius:3px; background:#ffffff22; margin-top:6px; overflow:hidden; }
.hud .trip .bar i { display:block; height:100%; width:0; background:var(--good); }
.hud .info { right:max(12px, env(safe-area-inset-right)); top:12px; text-align:right; font-size:13px; line-height:1.5; }
.hud .info b { font-size:18px; font-variant-numeric: tabular-nums; }
.hud .score { right:max(12px, env(safe-area-inset-right)); top:132px; text-align:center; min-width:96px; }
.hud .score .n { font-size:26px; font-weight:800; }
.hud .score .l { font-size:11px; opacity:.7; letter-spacing:.06em; }
.meter { height:6px; border-radius:3px; background:#ffffff22; margin-top:5px; overflow:hidden; }
.meter i { display:block; height:100%; width:100%; background:var(--good); transition: width .2s, background .2s; }
.toast { left:50%; top:30%; transform:translate(-50%,0); font-size:20px; font-weight:800; padding:8px 18px; border-radius:12px;
  background:#000b; color:#fff; opacity:0; transition: opacity .25s; text-align:center; max-width:80%; }
.toast.show { opacity:1; }
.toast.bad { color:var(--bad); } .toast.good { color:var(--good); }
.banner { left:50%; bottom:34%; transform:translateX(-50%); text-align:center; font-size:18px; padding:10px 20px; max-width:86%; }
.hud .banner b { color: var(--accent); }

/* ---------- touch controls ---------- */
.touch { position:absolute; inset:0; pointer-events:none !important; }
.touch > * { pointer-events:auto; position:absolute; }
.wheel { left:max(18px, env(safe-area-inset-left)); bottom:18px; width:min(34vh, 190px); height:min(34vh, 190px); border-radius:50%;
  border:10px solid #222c; background: radial-gradient(circle, #0008 0 20%, transparent 21%); box-shadow:0 0 0 3px #fff3 inset; }
.wheel::before { content:""; position:absolute; left:8%; right:8%; top:calc(50% - 5px); height:10px; background:#222c; border-radius:5px; }
.wheel::after { content:""; position:absolute; top:6%; bottom:50%; left:calc(50% - 5px); width:10px; background:var(--accent); border-radius:5px; }
.pedal { bottom:18px; width:min(20vh, 96px); border-radius:16px; background:var(--panel); border:2px solid #fff3; display:flex; align-items:flex-end; justify-content:center; padding-bottom:8px;
  font-weight:800; letter-spacing:.06em; font-size:13px; overflow:hidden; }
.pedal i { position:absolute; left:0; right:0; bottom:0; height:0; opacity:.55; }
.pedal span { position:relative; }
.pedal.gas { right:max(18px, env(safe-area-inset-right)); height:min(32vh, 170px); } .pedal.gas i { background:var(--good); }
.pedal.brk { right:calc(max(18px, env(safe-area-inset-right)) + min(20vh, 96px) + 14px); height:min(24vh, 130px); } .pedal.brk i { background:var(--bad); }
.btns { right:max(12px, env(safe-area-inset-right)); top:214px; display:flex; flex-direction:column; gap:8px; }
.btn { background:var(--panel); border:2px solid #fff3; color:#fff; border-radius:12px; padding:9px 12px; font-size:13px; font-weight:700; }
.btn.on { background:var(--accent); color:#111; }
.btn.big { font-size:18px; padding:14px 26px; background:var(--accent); color:#111; border:none; }
.touchonly { display:none; }
@media (pointer: coarse) { .touchonly { display:block; } }

/* ---------- screens ---------- */
.screen { position:absolute; inset:0; background: linear-gradient(180deg, #0f1720ee, #14202eee); display:flex; align-items:center; justify-content:center; padding:16px; overflow:auto; }
.card { width:min(560px, 100%); max-height:100%; overflow:auto; background:#1b2735; border-radius:18px; padding:20px 22px; box-shadow:0 10px 40px #0008; }
.card h1 { margin:0 0 4px; font-size:28px; } .card h2 { margin:0 0 10px; font-size:22px; }
.card p, .card li { opacity:.85; line-height:1.45; font-size:14px; }
.card .row { display:flex; gap:10px; flex-wrap:wrap; margin-top:14px; }
.help { font-size:13px; opacity:.8; background:#0003; border-radius:10px; padding:8px 12px; margin:10px 0; }
.stars { font-size:30px; letter-spacing:4px; color:var(--accent); }
.big-score { font-size:54px; font-weight:900; line-height:1; }
.cat { margin:12px 0; }
.cat .h { display:flex; justify-content:space-between; font-weight:700; }
.cat .bar { height:10px; border-radius:5px; background:#ffffff22; margin:5px 0; overflow:hidden; }
.cat .bar i { display:block; height:100%; background:var(--good); }
.cat small { opacity:.75; font-size:12.5px; line-height:1.4; display:block; }
.wallet { display:flex; gap:18px; flex-wrap:wrap; background:#0003; border-radius:10px; padding:8px 12px; margin:10px 0; font-size:14px; }
.wallet b { font-size:18px; font-variant-numeric: tabular-nums; }
.routes { display:flex; flex-direction:column; gap:6px; margin:10px 0; font-size:14px; }
.route { display:flex; gap:10px; align-items:flex-start; background:#0003; border:2px solid transparent; border-radius:10px; padding:8px 10px; cursor:pointer; }
.route.on { border-color:var(--accent, #f5c32c); }
.route input { margin-top:4px; accent-color:#f5c32c; }
.route small { display:block; opacity:.7; font-size:12.5px; }
.money { margin:14px 0 4px; border-top:1px solid #ffffff22; padding-top:10px; }
.money h3 { margin:0 0 6px; font-size:17px; }
.money .ln { display:flex; justify-content:space-between; gap:12px; font-size:14px; padding:2px 0; font-variant-numeric: tabular-nums; }
.money .ln.sub { font-size:12.5px; opacity:.7; padding-left:14px; }
.money .ln.net { font-size:19px; font-weight:800; border-top:1px solid #ffffff33; margin-top:6px; padding-top:6px; }
.money .plus { color:var(--good); } .money .minus { color:var(--bad); }
.money .note { font-size:12px; opacity:.65; margin-top:4px; }
.rotate { position:absolute; inset:0; z-index:50; background:#0f1720; display:none; align-items:center; justify-content:center; text-align:center; font-size:20px; }
@media (orientation: portrait) and (pointer: coarse) { .rotate { display:flex; } }
`;

export function injectStyles() {
  const el = document.createElement('style');
  el.textContent = CSS;
  document.head.appendChild(el);
}
