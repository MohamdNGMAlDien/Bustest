// The game shell: creates the renderer, wires every module together and runs the main loop.
//
// Frame order:  input -> fixed-step simulation (physics, traffic, trip, scoring) -> draw -> HUD
// The simulation always advances in fixed 1/60 s steps (so results are repeatable no matter how
// fast the phone draws frames); drawing happens once per frame.

import * as THREE from 'three';
import { Road } from '../road/road.js';
import { getRoute, routeSummaries } from '../road/routes.js';
import { VEHICLE } from '../config/vehicleConfig.js';
import { SCORING } from '../config/scoringConfig.js';
import { SIM, TRAFFIC } from '../config/gameConfig.js';
import { Simulation, FIXED_DT } from './simulation.js';
import { buildWorld } from '../world/sceneBuilder.js';
import { BusModel } from '../world/busModel.js';
import { TrafficRenderer } from '../world/trafficRenderer.js';
import { CameraRig } from '../camera/cameraRig.js';
import { InputManager, TiltSteering } from '../input/inputManager.js';
import { TouchControls } from '../ui/touchControls.js';
import { Hud } from '../ui/hud.js';
import { Screens } from '../ui/screens.js';
import { createNetworkClient } from '../net/networkClient.js';
import { Profile } from '../economy/profile.js';

export class Game {
  constructor(canvas, uiRoot) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;
    this.mode = 'menu'; // 'menu' | 'playing' | 'paused' | 'results'
    this.tripCount = 0;
    this.acc = 0;
    this.finishTimer = 0;
    this.tick = 0;

    // ---- simulation (no graphics) ----
    this.profile = new Profile(); // saved cash / reputation / chosen route (browser storage)
    this.route = getRoute(this.profile.routeId);
    this.road = new Road(this.route.road);
    this.sim = new Simulation({ road: this.road, vehicleCfg: VEHICLE, scoringCfg: SCORING, seed: 1, trafficCount: TRAFFIC.count });

    // ---- renderer ----
    const isMobile = matchMedia('(pointer: coarse)').matches;
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
    this.pixelRatio = this.maxPixelRatio;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.pixelRatio);
    this.camera = new THREE.PerspectiveCamera(65, 1, 0.2, 1500);

    // ---- world ----
    this.world = buildWorld(this.road);
    this.bus = new BusModel(VEHICLE);
    this.world.scene.add(this.bus.root);
    this.trafficView = new TrafficRenderer(this.world.scene);
    this.cameraRig = new CameraRig(this.camera, VEHICLE);

    // ---- input + UI ----
    this.input = new InputManager();
    this.input.onAction = (a) => this._action(a);
    this.touch = new TouchControls(uiRoot, this.input);
    this.hud = new Hud(uiRoot, this.sim);
    this.screens = new Screens(uiRoot);
    this._buildButtons();
    this.tilt = new TiltSteering(this.input);
    this.net = createNetworkClient();

    this.setPlayingUI(false);
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'playing') this.pause();
    });
    this.resize();

    this.frameTimes = [];
    this.lastT = performance.now();
    this.showMenu();
    requestAnimationFrame((t) => this._frame(t));
  }

  // ------------------------------------------------------------------ UI plumbing
  _buildButtons() {
    const b = document.createElement('div');
    b.className = 'touch';
    b.innerHTML = `<div class="btns">
        <button class="btn" data-a="camera">📷 View</button>
        <button class="btn" data-a="reverse">R Reverse</button>
        <button class="btn" data-a="pause">⏸ Pause</button>
      </div>`;
    this.uiRoot.appendChild(b);
    this.buttons = b;
    this.revBtn = b.querySelector('[data-a=reverse]');
    b.querySelector('[data-a=camera]').onclick = () => this._action('camera');
    b.querySelector('[data-a=pause]').onclick = () => this._action('pause');
    this.revBtn.onclick = () => this.input.setReverse(!this.input.controls.reverse);
    const rot = document.createElement('div');
    rot.className = 'rotate';
    rot.innerHTML = '<div>↻<br>Please rotate your phone<br>to landscape</div>';
    this.uiRoot.appendChild(rot);
  }

  setPlayingUI(v) {
    this.touch.setVisible(v);
    this.hud.setVisible(v);
    this.buttons.style.display = v ? '' : 'none';
  }

  _action(a) {
    if (a === 'camera') {
      const v = this.cameraRig.toggle();
      this.bus.setView(v);
    } else if (a === 'pause') {
      if (this.mode === 'playing') this.pause();
      else if (this.mode === 'paused') this.resume();
    }
  }

  showMenu() {
    this.mode = 'menu';
    this.setPlayingUI(false);
    this.sim.reset(1);
    this.hud.reset();
    this.screens.menu({
      onStart: () => this.startTrip(),
      profile: this.profile,
      routes: routeSummaries(),
      selectedRoute: this.route.id,
      // The world is built once for one road, so a new route is loaded by restarting the page (the choice is saved).
      onSelectRoute: (id) => {
        if (id === this.route.id) return;
        this.profile.setRoute(id);
        location.reload();
      },
      tiltSupported: typeof DeviceMotionEvent !== 'undefined' && matchMedia('(pointer: coarse)').matches,
      onToggleTilt: async () => {
        if (this.tilt.active) {
          this.tilt.disable();
          return false;
        }
        return await this.tilt.enable();
      },
    });
  }

  startTrip() {
    this.tripCount += 1;
    this.sim.reset(this.tripCount);
    this.input.setReverse(false);
    this.hud.reset();
    this.screens.clear();
    this.cameraRig.setView(this.cameraRig.view);
    this.finishTimer = 0;
    this.acc = 0;
    this.mode = 'playing';
    this.setPlayingUI(true);
    this.net.connect({ mode: 'solo' });
  }

  pause() {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.screens.pause({
      onResume: () => this.resume(),
      onRestart: () => this.startTrip(),
      onMenu: () => this.showMenu(),
    });
  }

  resume() {
    if (this.mode !== 'paused') return;
    this.screens.clear();
    this.mode = 'playing';
    this.lastT = performance.now();
  }

  showResults() {
    this.mode = 'results';
    this.setPlayingUI(false);
    const result = this.sim.lastResult || this.sim.computeScore();
    const earnings = this.sim.lastEarnings || this.sim.computeEarnings(result);
    this.profile.applyTrip(earnings, result); // showResults runs once per finished trip
    this.net.sendScoreEvents(this.sim.events);
    this.screens.results(result, this.sim.trip, {
      earnings,
      profile: this.profile,
      onAgain: () => this.startTrip(),
      onMenu: () => this.showMenu(),
    });
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ main loop
  _frame(now) {
    requestAnimationFrame((t) => this._frame(t));
    const real = Math.min((now - this.lastT) / 1000, SIM.maxFrameDt);
    this.lastT = now;
    this._adaptQuality(real);

    const s = this.sim.physics.state;
    this.touch.update(real);

    if (this.mode === 'playing') {
      // input is smoothed per frame, then handed to the simulation
      const c = this.input.update(real, s.u);
      Object.assign(this.sim.controls, c);
      this.revBtn.classList.toggle('on', c.reverse);

      this.acc += real;
      let steps = 0;
      while (this.acc >= FIXED_DT && steps < 15) {
        this.sim.step(FIXED_DT);
        this.acc -= FIXED_DT;
        steps++;
        this.tick++;
      }
      if (steps === 15) this.acc = 0; // too slow to catch up: drop the backlog
      if (this.tick % 6 === 0) this.net.sendState(s, this.tick);

      if (this.sim.finished) {
        this.finishTimer += real;
        if (this.finishTimer > 1.4) this.showResults();
      }
    } else if (this.mode === 'menu') {
      this.sim.controls.brake = 1; // parked while the menu is open
    }

    // ---- draw ----
    this.bus.update(s, this.input.controls.steer);
    this.trafficView.update(this.sim.traffic);
    this.world.update(this.sim.clock);
    if (this.mode !== 'paused') this.cameraRig.update(real, s, this.input.controls.steer);
    this.renderer.render(this.world.scene, this.camera);
    if (this.mode === 'playing') this.hud.update(real);
  }

  /** Keep ~30+ FPS on weak phones by lowering the render resolution when frames get slow. */
  _adaptQuality(dt) {
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 90) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes.length = 0;
    let pr = this.pixelRatio;
    if (avg > 1 / 28 && pr > 0.6) pr = Math.max(0.6, pr * 0.85);
    else if (avg < 1 / 50 && pr < this.maxPixelRatio) pr = Math.min(this.maxPixelRatio, pr * 1.1);
    if (pr !== this.pixelRatio) {
      this.pixelRatio = pr;
      this.renderer.setPixelRatio(pr);
      this.resize();
    }
  }
}
