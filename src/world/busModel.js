// Placeholder low-poly bus built from boxes and cylinders. Replace the geometry with a real
// model later: just keep these named groups (root > pivot > exterior / cockpit, wheels).
//
// Local axes of the model:  +z = forward,  +x = LEFT,  +y = up,  origin = centre of gravity
// (so it matches the physics state exactly).

import * as THREE from 'three';

export class BusModel {
  constructor(cfg, passengersVisible = false) {
    this.cfg = cfg;
    const ch = cfg.chassis;
    this.root = new THREE.Group(); // world position + heading
    this.pivot = new THREE.Group(); // body roll & pitch happen here
    this.pivot.position.y = 0.8; // roll centre height
    this.root.add(this.pivot);

    this.exterior = new THREE.Group();
    this.cockpit = new THREE.Group();
    this.pivot.add(this.exterior, this.cockpit);
    this.exterior.position.y = -0.8; // so child heights below are measured from the road
    this.cockpit.position.y = -0.8;

    const body = new THREE.MeshLambertMaterial({ color: 0xe9b416, flatShading: true });
    const white = new THREE.MeshLambertMaterial({ color: 0xf2f2f2 });
    const glass = new THREE.MeshLambertMaterial({ color: 0x24394d });
    const dark = new THREE.MeshLambertMaterial({ color: 0x222222 });

    const L = ch.bodyLength;
    const W = ch.bodyWidth;
    const H = ch.bodyHeight;
    const cz = ch.bodyCenterOffset;
    const y0 = 0.45;

    // lower body + roof band
    const lower = new THREE.Mesh(new THREE.BoxGeometry(W, 1.15, L), body);
    lower.position.set(0, y0 + 0.575, cz);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(W - 0.04, H - 1.15 - 0.25, L - 0.1), glass);
    upper.position.set(0, y0 + 1.15 + (H - 1.4) / 2, cz);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W, 0.25, L), white);
    roof.position.set(0, y0 + H - 0.125, cz);
    this.exterior.add(lower, upper, roof);
    // body-coloured pillars so the glass band reads as windows
    for (let i = 0; i < 7; i++) {
      const z = cz - L / 2 + 1 + i * ((L - 2) / 6);
      const p = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, H - 1.4, 0.18), body);
      p.position.set(0, y0 + 1.15 + (H - 1.4) / 2, z);
      this.exterior.add(p);
    }
    // lights
    this.headlights = new THREE.MeshBasicMaterial({ color: 0xfff6c8 });
    this.brakeMat = new THREE.MeshBasicMaterial({ color: 0x5a1010 });
    for (const x of [-0.85, 0.85]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.05), this.headlights);
      h.position.set(x, y0 + 0.6, cz + L / 2 + 0.03);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.05), this.brakeMat);
      t.position.set(x, y0 + 0.6, cz - L / 2 - 0.03);
      this.exterior.add(h, t);
    }

    // wheels: 2 steered at the front, 4 (dual) at the rear
    this.wheels = []; // { mesh, steered }
    const r = ch.wheelRadius;
    const front = ch.cgFromFrontAxle;
    const rear = -(ch.wheelbase - ch.cgFromFrontAxle);
    const tire = new THREE.CylinderGeometry(r, r, 0.38, 14);
    tire.rotateZ(Math.PI / 2);
    const hub = new THREE.BoxGeometry(0.4, 0.16, 0.5); // makes the spin visible
    const makeWheel = (x, z, steered, w = 0.38) => {
      const holder = new THREE.Group();
      holder.position.set(x, r, z);
      const spin = new THREE.Group();
      spin.add(new THREE.Mesh(tire, dark));
      spin.add(new THREE.Mesh(hub, white));
      holder.add(spin);
      this.exterior.add(holder);
      this.wheels.push({ holder, spin, steered });
    };
    const tx = ch.trackWidth / 2;
    makeWheel(tx, front, true);
    makeWheel(-tx, front, true);
    for (const dz of [-0.0]) {
      makeWheel(tx - 0.0, rear + dz, false);
      makeWheel(-tx, rear + dz, false);
      makeWheel(tx - 0.42, rear + dz, false);
      makeWheel(-tx + 0.42, rear + dz, false);
    }

    // ---------------- cockpit (only visible in driver view) ----------------
    const eye = { x: 0.62, y: 2.15, z: 4.75 };
    const dash = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.55, 0.7), dark);
    dash.position.set(0, 1.55, 5.35);
    this.cockpit.add(dash);
    this.steeringWheel = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.028, 6, 18), dark);
    const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.03), dark);
    const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.03), dark);
    spoke2.position.y = -0.11;
    this.steeringWheel.add(ring, spoke1, spoke2);
    // wheel plane tilted towards the driver; rotation about its own axis = steering
    this.steeringPivot = new THREE.Group();
    this.steeringPivot.position.set(eye.x, 1.62, eye.z + 0.55);
    this.steeringPivot.rotation.x = -0.9;
    this.steeringPivot.add(this.steeringWheel);
    this.cockpit.add(this.steeringPivot);
    // windscreen pillars + top bar so it feels like a cab
    for (const x of [1.22, -1.22]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 0.1), dark);
      pil.position.set(x, 2.6, 5.7);
      pil.rotation.z = x > 0 ? -0.12 : 0.12;
      this.cockpit.add(pil);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.12, 0.2), dark);
    top.position.set(0, 3.2, 5.6);
    this.cockpit.add(top);
    // mirrors
    for (const x of [1.45, -1.45]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.35, 0.22), dark);
      m.position.set(x, 2.35, 5.65);
      this.cockpit.add(m);
    }
    // passenger-cabin floor/seats are not visible from the cab, so nothing else is needed.

    this.setView('chase');
  }

  /** 'driver' shows the cockpit and hides the outside of the bus; 'chase' is the opposite. */
  setView(view) {
    this.exterior.visible = view !== 'driver';
    this.cockpit.visible = view === 'driver';
  }

  /**
   * @param s physics state
   * @param input controls (steer -1..1, +1 right) for the steering wheel animation
   */
  update(s, steerInput) {
    const sp = this.cfg.suspension;
    this.root.position.set(s.x, 0, s.z);
    this.root.rotation.y = s.heading;
    // roll and pitch are exaggerated a little (visual scale) so you can SEE the body lean
    this.pivot.rotation.z = s.roll * sp.rollVisualScale; // + = left side up
    this.pivot.rotation.x = s.pitch * sp.pitchVisualScale; // + = nose down
    for (const w of this.wheels) {
      w.spin.rotation.x = s.wheelSpin;
      if (w.steered) w.holder.rotation.y = s.steerAngle; // + = left
    }
    this.steeringWheel.rotation.z = -steerInput * 2.4; // ~±140°
    this.brakeMat.color.setHex(s.brakeApplied > 0.05 ? 0xff2020 : 0x5a1010);
  }
}
