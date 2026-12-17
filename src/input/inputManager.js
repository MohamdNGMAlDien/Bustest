// =====================================================================================
//  INPUT - turns keyboard / touch wheel / phone tilt into the four numbers the bus needs:
//      steer    -1..1   (+1 = right)
//      throttle  0..1
//      brake     0..1
//      reverse   true/false
//  Everything is SMOOTHED here: steering eases toward the target and pedals ramp up and
//  down, so a jerky tap on the screen never becomes a jerky bus. Speeds are in
//  src/config/gameConfig.js (INPUT).
// =====================================================================================

import { INPUT } from '../config/gameConfig.js';
import { approach, clamp, damp } from '../util/math.js';

export class InputManager {
  constructor() {
    this.keys = new Set();
    // raw sources (set by the touch UI or by keyboard handlers)
    this.touch = { wheel: 0, throttle: 0, brake: 0 }; // wheel -1..1, pedals 0..1
    this.tilt = { enabled: false, value: 0 };
    this.keySteer = 0;

    // smoothed output sent to the simulation
    this.controls = { steer: 0, throttle: 0, brake: 0, reverse: false };
    this.onAction = null; // callback(name) for 'camera' | 'pause' | 'restart'

    this._down = (e) => this._key(e, true);
    this._up = (e) => this._key(e, false);
    window.addEventListener('keydown', this._down);
    window.addEventListener('keyup', this._up);
    window.addEventListener('blur', () => this.keys.clear());
  }

  _key(e, down) {
    const k = e.key.toLowerCase();
    const handled = ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's', ' ', 'r', 'c', 'p', 'escape'];
    if (!handled.includes(k)) return;
    e.preventDefault();
    if (down) {
      if (e.repeat) return;
      this.keys.add(k);
      if (k === 'r') this.controls.reverse = !this.controls.reverse; // toggle reverse gear
      if (k === 'c') this.onAction?.('camera');
      if (k === 'p' || k === 'escape') this.onAction?.('pause');
    } else {
      this.keys.delete(k);
    }
  }

  setReverse(v) {
    this.controls.reverse = v;
  }

  /** Advance the smoothing. Call once per rendered frame with the real frame time. */
  update(dt, speed) {
    const K = this.keys;
    const c = this.controls;

    // ---- steering ----
    const left = K.has('arrowleft') || K.has('a');
    const right = K.has('arrowright') || K.has('d');
    const dirKey = (right ? 1 : 0) - (left ? 1 : 0);
    // keyboard: the "virtual wheel" turns at a fixed speed, and returns to centre when released.
    // At higher speed the keys turn the wheel slower, so you cannot snap the bus sideways.
    const speedFade = 1 / (1 + Math.abs(speed) / 12);
    if (dirKey !== 0) this.keySteer = clamp(this.keySteer + dirKey * INPUT.steerKeyRate * (0.35 + 0.65 * speedFade) * dt, -1, 1);
    else this.keySteer = approach(this.keySteer, 0, INPUT.steerKeyReturnRate * dt, 1);
    // a key press and touch wheel can co-exist: take whichever is larger
    let target = Math.abs(this.touch.wheel) > Math.abs(this.keySteer) ? this.touch.wheel : this.keySteer;
    if (this.tilt.enabled) target = this.tilt.value;
    c.steer = damp(c.steer, target, INPUT.steerTouchSmoothing, dt);

    // ---- pedals ----
    const gasKey = K.has('arrowup') || K.has('w') ? 1 : 0;
    const brakeKey = K.has('arrowdown') || K.has('s') || K.has(' ') ? 1 : 0;
    const gasTarget = Math.max(gasKey, this.touch.throttle);
    const brakeTarget = Math.max(brakeKey, this.touch.brake);
    c.throttle = approach(c.throttle, gasTarget, (gasTarget > c.throttle ? INPUT.throttleRise : INPUT.throttleFall) * 1, dt);
    c.brake = approach(c.brake, brakeTarget, (brakeTarget > c.brake ? INPUT.brakeRise : INPUT.brakeFall) * 1, dt);
    return c;
  }

  dispose() {
    window.removeEventListener('keydown', this._down);
    window.removeEventListener('keyup', this._up);
  }
}

/**
 * Optional: steer by tilting the phone like a wheel. Uses the gravity direction in the screen
 * plane, so it works in landscape. Tap "calibrate" (or just call calibrate()) while holding
 * the phone in the neutral position.
 */
export class TiltSteering {
  constructor(inputManager) {
    this.input = inputManager;
    this.neutral = 0;
    this.angle = 0;
    this.flip = false; // some phones report the opposite direction; the menu has a toggle
    this.active = false;
    this._handler = (e) => this._motion(e);
  }

  async enable() {
    try {
      if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
        const r = await DeviceMotionEvent.requestPermission(); // iOS needs a tap + permission
        if (r !== 'granted') return false;
      }
      window.addEventListener('devicemotion', this._handler);
      this.active = true;
      this.input.tilt.enabled = true;
      setTimeout(() => this.calibrate(), 400);
      return true;
    } catch (err) {
      console.warn('Tilt steering not available', err);
      return false;
    }
  }

  disable() {
    window.removeEventListener('devicemotion', this._handler);
    this.active = false;
    this.input.tilt.enabled = false;
    this.input.tilt.value = 0;
  }

  calibrate() {
    this.neutral = this.angle;
  }

  _motion(e) {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x == null || g.y == null) return;
    const rot = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    // rotate the gravity vector into screen coordinates
    const a = (rot * Math.PI) / 180;
    const sx = g.x * Math.cos(a) + g.y * Math.sin(a);
    const sy = -g.x * Math.sin(a) + g.y * Math.cos(a);
    let ang = (Math.atan2(sx, sy) * 180) / Math.PI; // degrees, 0 when the screen's "up" is up
    this.angle = ang;
    let d = ang - this.neutral;
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    if (this.flip) d = -d;
    this.input.tilt.value = clamp(d / INPUT.tiltMaxDegrees, -1, 1);
  }
}
