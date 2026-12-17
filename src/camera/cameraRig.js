// Two camera views with subtle motion:
//  - 'driver': sits at the driver's eye, leans with the body roll/pitch, head sways with
//              sideways acceleration, tiny engine vibration, rumbles on grass.
//  - 'chase' : follows behind and above with a lazy lag so you see the bus swing in turns.
// All numbers are in src/config/gameConfig.js (CAMERA).

import * as THREE from 'three';
import { CAMERA } from '../config/gameConfig.js';
import { damp, dampAngle } from '../util/math.js';

const UP = new THREE.Vector3(0, 1, 0);

export class CameraRig {
  constructor(camera, vehicleCfg) {
    this.camera = camera;
    this.vcfg = vehicleCfg;
    this.view = 'chase';
    this.t = 0;
    this.heading = 0; // smoothed heading for the chase cam
    this.pos = new THREE.Vector3();
    this.look = 0; // smoothed head turn in the driver view
    this.sway = 0;
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._flip = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);
    this._tmp = new THREE.Vector3();
    this._first = true;
  }

  toggle() {
    this.view = this.view === 'chase' ? 'driver' : 'chase';
    this._first = true;
    return this.view;
  }

  setView(v) {
    this.view = v;
    this._first = true;
  }

  /** @param s physics state, @param steer current steering input (-1..1) */
  update(dt, s, steer) {
    this.t += dt;
    if (this.view === 'driver') this._driver(dt, s, steer);
    else this._chase(dt, s);
  }

  _driver(dt, s, steer) {
    const C = CAMERA.driver;
    const sp = this.vcfg.suspension;
    this.sway = damp(this.sway, -s.ay * C.swayFromAccel, 6, dt);
    this.look = damp(this.look, -steer * C.lookAtSteer, 4, dt);
    const rough = s.roughness ? 0.03 : 0;
    const bob = Math.sin(this.t * (s.rpm / 12)) * (C.bobAmplitude + rough);
    const bob2 = Math.sin(this.t * 7.3) * rough;

    // the body leans (a little less than the 3D model, to stay comfortable)
    this._e.set(s.pitch * sp.pitchVisualScale * 0.7, s.heading, s.roll * sp.rollVisualScale * 0.7, 'YXZ');
    this._q.setFromEuler(this._e);

    const eye = this._tmp.set(C.eye.x + this.sway, C.eye.y + bob + bob2, C.eye.z).applyQuaternion(this._q);
    this.camera.position.set(s.x + eye.x, eye.y, s.z + eye.z);
    // camera looks along its local -z; the bus faces +z, so flip 180° and add the head turn
    this.camera.quaternion.copy(this._q).multiply(this._flip);
    this.camera.rotateY(this.look);
    if (this.camera.fov !== C.fov) {
      this.camera.fov = C.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  _chase(dt, s) {
    const C = CAMERA.chase;
    const speed = Math.abs(s.u);
    if (this._first) {
      this.heading = s.heading;
      this.pos.set(s.x, 0, s.z);
      this._first = false;
    }
    this.heading = dampAngle(this.heading, s.heading, C.followLambda, dt);
    const dist = C.distance + speed * C.distancePerSpeed;
    const h = C.height + speed * C.heightPerSpeed;
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    this.camera.position.set(s.x - fx * dist, h + (s.roughness ? Math.sin(this.t * 40) * 0.03 : 0), s.z - fz * dist);
    this.camera.up.copy(UP);
    this.camera.lookAt(s.x + fx * C.lookAhead, 1.6, s.z + fz * C.lookAhead);
    this.camera.rotateZ(-s.ay * C.rollFromAccel); // tiny tilt into the corner
    const fov = C.fovBase + speed * C.fovPerSpeed;
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov = damp(this.camera.fov, fov, 3, dt);
      this.camera.updateProjectionMatrix();
    }
  }
}
