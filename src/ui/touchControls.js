// On-screen touch controls: a rotatable steering wheel, a brake pedal and a gas pedal.
// Pedals are ANALOGUE: touching low on the pedal = more pressure, high = lighter. That lets you
// feather the gas for a smooth pull-away. They write into inputManager.touch.

import { INPUT } from '../config/gameConfig.js';
import { clamp } from '../util/math.js';

export class TouchControls {
  constructor(root, input) {
    this.input = input;
    this.el = document.createElement('div');
    this.el.className = 'touch';
    this.el.innerHTML = `
      <div class="wheel" id="wheel"></div>
      <div class="pedal brk" id="brk"><i></i><span>BRAKE</span></div>
      <div class="pedal gas" id="gas"><i></i><span>GAS</span></div>`;
    root.appendChild(this.el);

    this.wheel = this.el.querySelector('#wheel');
    this.brk = this.el.querySelector('#brk');
    this.gas = this.el.querySelector('#gas');
    this.angle = 0; // degrees
    this.wheelPointer = null;
    this.lastA = 0;

    this._bindWheel();
    this._bindPedal(this.gas, 'throttle');
    this._bindPedal(this.brk, 'brake');
  }

  setVisible(v) {
    this.el.style.display = v ? '' : 'none';
  }

  _bindWheel() {
    const w = this.wheel;
    const ang = (e) => {
      const r = w.getBoundingClientRect();
      return (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI;
    };
    w.addEventListener('pointerdown', (e) => {
      this.wheelPointer = e.pointerId;
      w.setPointerCapture(e.pointerId);
      this.lastA = ang(e);
      e.preventDefault();
    });
    w.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.wheelPointer) return;
      const a = ang(e);
      let d = a - this.lastA;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      this.lastA = a;
      this.angle = clamp(this.angle + d, -INPUT.wheelMaxDegrees, INPUT.wheelMaxDegrees);
    });
    const end = (e) => {
      if (e.pointerId === this.wheelPointer) this.wheelPointer = null;
    };
    w.addEventListener('pointerup', end);
    w.addEventListener('pointercancel', end);
  }

  _bindPedal(el, key) {
    const fill = el.querySelector('i');
    const set = (e) => {
      const r = el.getBoundingClientRect();
      const y = clamp((e.clientY - r.top) / r.height, 0, 1);
      const v = 0.2 + 0.8 * y; // low on the pedal = harder press
      this.input.touch[key] = v;
      fill.style.height = `${v * 100}%`;
    };
    const release = () => {
      this.input.touch[key] = 0;
      fill.style.height = '0';
    };
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      set(e);
      e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
      if (el.hasPointerCapture(e.pointerId)) set(e);
    });
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
  }

  /** Call every frame: springs the wheel back to centre when released and updates the input. */
  update(dt) {
    if (this.wheelPointer === null) {
      this.angle *= Math.exp(-7 * dt); // return to centre
      if (Math.abs(this.angle) < 0.2) this.angle = 0;
    }
    this.input.touch.wheel = this.angle / INPUT.wheelMaxDegrees;
    this.wheel.style.transform = `rotate(${this.angle}deg)`;
  }
}
