# 🚌 Bus Driver Simulator

A comfort-based bus driving game for phones and desktop browsers. You do **not** win by going fast.
You win by driving like a professional: **smooth, safe, law-abiding, and on time**.

This repository contains **Phase 1**: an offline, single-player bus on a looped road with traffic,
a trip system and a full score breakdown. The code is organised so the online phases can be added
without rewriting it (see the roadmap).

---

## How to run

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install        # downloads Three.js and Vite (needs internet, once)
npm run dev        # starts the game; open the address it prints
npm test           # runs the automated tests (no graphics needed)
npm run build      # makes a deployable folder called dist/
```

**Playing on your phone:** run `npm run dev`, then open the `Network:` address it prints
(something like `http://192.168.1.20:5173`) in your phone's browser. Phone and computer must be on the
same Wi-Fi. Hold the phone in landscape.

### Controls

| Action | Keyboard | Touch |
|---|---|---|
| Steer | ← → or A D | drag the steering wheel (or enable *Tilt steering* in the menu) |
| Gas | ↑ or W | gas pedal (touch lower on the pedal = press harder) |
| Brake | ↓, S or Space | brake pedal |
| Reverse gear | R (toggle) | Reverse button |
| Camera (driver / chase) | C | View button |
| Pause | P or Esc | Pause button |

---

## What Phase 1 contains

1. **Bus physics** – heavy mass (changes with passenger count), high centre of gravity, soft suspension
   (body roll and nose-dive), limited steering lock that shrinks with speed, slow acceleration,
   progressive brakes. → `src/physics/busPhysics.js`
2. **Engine + automatic gearbox** – torque curve, 6 gears, shift points that depend on how hard you press,
   an `rpm` value ready for engine sound. → `src/vehicle/drivetrain.js`
3. **Controls** – smoothed steering and pedals, touch UI, keyboard fallback, optional tilt steering. → `src/input`, `src/ui/touchControls.js`
4. **Cameras** – driver's view and chase view with subtle motion (lean, head sway, engine vibration, rumble on grass). → `src/camera/cameraRig.js`
5. **Road system** – a road is *data* (control points, lanes, speed zones, signs, named places) turned into a smooth spline. → `src/road/`
6. **Trip system** – start terminal, destination bay, target time, passengers, timer, distance remaining. → `src/trip/trip.js`
7. **Scoring** – Comfort, Safety, Traffic rules, Punctuality, with a breakdown screen at the end. → `src/scoring/`
8. **AI traffic** – a few cars that follow lanes, keep a safe gap, slow for curves and stop at red lights. → `src/traffic/aiTraffic.js`
9. **Fuel and money** – diesel burn depends on how you drive; each trip pays a fare plus performance bonuses minus costs; cash and reputation are saved. → `src/vehicle/fuel.js`, `src/economy/`

---

## Project structure

```
src/
  config/
    vehicleConfig.js   ← ALL bus tuning (mass, torque curve, gears, suspension, tires, brakes). Heavily commented.
    scoringConfig.js   ← every scoring threshold, penalty and weight
    gameConfig.js      ← trip rules, traffic, input feel, camera feel
    economyConfig.js   ← fares, bonuses, fuel price, repair costs, contracts
  physics/
    busPhysics.js      ← the bus driving model (pure logic, no graphics)
    collisions.js      ← bus vs AI-car collisions
  vehicle/
    drivetrain.js      ← engine + automatic gearbox
    fuel.js            ← fuel tank: burn rate from pedal and rpm
  road/
    road.js            ← Road + RoadNetwork: spline, lanes, projection, speed limits
    trackLoop.js       ← the test road as plain data (copy this to make new maps)
    signals.js         ← traffic-light timing (a pure function of time)
  trip/
    trip.js            ← start → destination, timer, arrival detection
  scoring/
    events.js          ← the list of score event types + recorder
    ruleMonitor.js     ← watches stop lines / lights and records violations
    scoreCalculator.js ← events in → score breakdown out (pure & deterministic)
  economy/
    earnings.js        ← events + score in → trip money out (pure & deterministic, like the score)
    profile.js         ← saved cash / reputation / trip count (browser storage)
  traffic/
    aiTraffic.js       ← AI cars (Intelligent Driver Model)
  game/
    simulation.js      ← glues all the logic above together. NO graphics. Runs in Node too.
    game.js            ← the app shell: renderer, main loop, menus
  world/               ← everything that draws 3D: sceneBuilder.js, busModel.js, trafficRenderer.js
  camera/cameraRig.js
  input/inputManager.js
  ui/                  ← hud.js, touchControls.js, screens.js, styles.js
  net/                 ← networking STUB + message shapes for Phase 2
  util/                ← math helpers, box-collision test
tests/                 ← automated tests (run with `npm test`)
```

**The golden rule:** `simulation.js` and everything it uses contain *no graphics code*. The 3D side only
*reads* from the simulation. That is what lets a server run the same code later, and lets you replace the
art or the renderer without touching the game rules.

---

## Tuning the bus (the fun part)

Open `src/config/vehicleConfig.js`. Every value has a comment saying what happens if you raise (↑) or lower (↓) it.
Change **one value at a time**, reload the page, drive a lap.

| I want… | Change this |
|---|---|
| Quicker / slower acceleration | `engine.torqueCurve` (all numbers) or `gearbox.finalDrive` |
| More body lean in corners | `suspension.springStiffness` ↓, `suspension.rollMomentArm` ↑, `chassis.cgHeight` ↑ |
| Lean that settles faster / wobbles less | `suspension.damping` ↑ |
| Make the lean easier to see (without changing the physics) | `suspension.rollVisualScale` |
| Heavier, lazier bus | `chassis.massEmpty` ↑ |
| Tighter / wider turning circle | `steering.maxAngleLow` |
| Twitchier / calmer at speed | `steering.maxAngleHigh` |
| Stronger / softer brakes | `brakes.maxForce`, `brakes.pedalCurve` |
| Bus pushes wide (understeer) more | lower `tires.corneringStiffnessFront` |
| Less grip | `tires.surfaces.road.grip` |

Scoring is tuned the same way in `src/config/scoringConfig.js` (e.g. make comfort stricter by lowering `comfort.lateralThreshold`).
Feel of the controls and cameras is in `src/config/gameConfig.js`.

While the game runs you can inspect it from the browser console: `game.sim.physics.state` shows live speed, rpm, gear, roll, etc.

---

## How scoring works

The game **never changes a score directly**. While you drive it only *records events*:
a `SAMPLE` every 0.1 s (accelerations, speed, speed limit, on/off road), plus `COLLISION`, `RED_LIGHT`,
`STOP_SIGN`, `MISSED_STOP` and `ARRIVAL`. The final score is `calculateScore(events, config)`, a pure function:
**same events in → same score out.** In Phase 2 the client uploads its event list and the server calls
the very same function to verify it.

| Category | Weight | Loses points for |
|---|---|---|
| Comfort | 30 | sideways, braking and acceleration forces above the thresholds (passengers feel these) |
| Safety | 30 | collisions (more for faster impacts), leaving the road |
| Traffic rules | 20 | speeding, red lights, stop signs, wrong side of the road, missing the destination bay |
| Punctuality | 20 | arriving outside the target window (±10 % of target time); fades to 0 the further off you are |

Stars: 90+ = 5★ "Professional driver", 75+ = 4★, 60+ = 3★, 40+ = 2★.

---

## Fuel and money

**Points and cash are separate.** Points (the 0-100 score and your reputation) measure *how well* you drove.
Cash is what the trip earned minus what it cost. Everything is tuned in `src/config/economyConfig.js`.

```
trip profit = fare − office share + performance bonuses − costs you pay yourself
fare        = base + per-km × route length + per-passenger × passengers   (×0.6 if you overshoot the bay)
bonuses     = comfort + safety + rules + punctuality (+ a clean-trip bonus). Only paid when you reach the bay.
```

* **Fuel** (`VEHICLE.fuel`): burn = idle + load × pedal × rpm. Lifting off the gas while rolling nearly stops the
  fuel flow, so anticipating traffic uses visibly less diesel. If the tank ever runs dry the engine cuts out.
  The HUD shows the litres used so far.
* **Contracts**: you start on the *port office contract* (the safety net): the office pays fuel and routine wear and keeps
  20 % of the fare; crash repairs are always yours, so safe driving is worth money. The *owner* contract (you pay
  everything, keep everything) is already defined for the day you can buy your own bus, but is not selectable yet.
* **Saved progress**: cash, reputation and trip count live in the browser (`localStorage`). Cash never goes below zero.
  Clear your browser data to start over.
* **Verifiable**: the simulation writes the litres burnt into the `SAMPLE` events, and `calculateEarnings()` is a pure
  function of the events, so the Phase 2 server can recompute the money the same way it recomputes the score.

---

## Making a new road

Copy `src/road/trackLoop.js`, change the control points, lanes, speed zones, signs and places, and pass it to `new Road(data)`.
Then add it to the list in `src/road/routes.js`: that list is what the menu shows. A route is a road plus its start and
destination places, so a new route can also reuse an existing road with a different destination (the short route does).
Positions along the road are measured in metres from the first control point (`s`). A real-map importer
(for example from OpenStreetMap) only needs to output this same structure. `RoadNetwork` already holds
several roads; junctions between roads are the main thing still to build.

---

## Roadmap

- [x] **Phase 1 – Offline single-player** (this repo)
- [ ] **Phase 2 – Online play with an authoritative server** (Colyseus)
  - Each client simulates its own bus and sends state ~10×/s (`src/net/protocol.js` has the message shapes).
  - The server validates: speed plausibility, route logic, and re-runs `calculateScore()` on the uploaded events.
  - Server sends only nearby players (area of interest); other buses are drawn with interpolation.
  - Bus-to-bus collisions are ghosted with a small score penalty.
  - Ready: scoring is event-based, `Simulation` has no graphics, `OfflineClient` is the stub to replace.
- [ ] **Phase 3 – Matchmaking and rooms**
  - Queues for solo / 2-player / 4-player teams, rooms up to 50 players, everyone spawns at the same terminal.
  - Accounts, scores and leaderboards (Supabase or Firebase); team score that rewards cooperation.
- [ ] **Phase 4 – Economy and radio**
  - [x] Started offline: fuel, fares, bonuses, repair costs, saved cash and reputation (see *Fuel and money*).
  - In-game currency only: earn from trips, buy newer buses (new `VEHICLE` config files) and upgrades.
  - Radio: team channel and nearby channel, quick presets first (`RADIO_PRESETS`), then text, voice later.

---

## Good to know

- **Physics engine:** Phase 1 uses a custom "bicycle model with tire forces and spring-damper body roll" instead of Rapier/cannon-es.
  It gives the heavy, leaning, understeering bus feel directly, is fully deterministic (important for server checks) and is cheap on phones.
  The rest of the game only uses the small API at the top of `busPhysics.js`, so it can be swapped for a Rapier vehicle later.
- **Art:** all models are placeholder boxes and cylinders. Replace the geometry in `src/world/busModel.js` and `sceneBuilder.js`;
  keep the local axes (+z forward, +x left) and the bus will keep working.
- **Performance:** instanced trees/buildings/cars, Lambert materials, one light, no shadows, and the render resolution lowers itself automatically if the frame rate drops.
