// Draws the AI cars with InstancedMesh: one draw call for all car bodies, one for all cabins.
// (Reads positions from the AITraffic object; never changes the simulation.)

import * as THREE from 'three';
import { TRAFFIC } from '../config/gameConfig.js';

const MAX_CARS = 32;

export class TrafficRenderer {
  constructor(scene) {
    const L = TRAFFIC.carLength;
    const W = TRAFFIC.carWidth;
    this.bodies = new THREE.InstancedMesh(new THREE.BoxGeometry(W, 0.8, L), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), MAX_CARS);
    this.cabins = new THREE.InstancedMesh(new THREE.BoxGeometry(W - 0.2, 0.65, L * 0.5), new THREE.MeshLambertMaterial({ color: 0x25313d }), MAX_CARS);
    this.bodies.frustumCulled = false;
    this.cabins.frustumCulled = false;
    this.bodies.count = 0;
    this.cabins.count = 0;
    scene.add(this.bodies, this.cabins);
    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();
    this._colored = false;
  }

  update(traffic) {
    const n = Math.min(traffic.cars.length, MAX_CARS);
    this.bodies.count = n;
    this.cabins.count = n;
    const d = this.dummy;
    for (let i = 0; i < n; i++) {
      const c = traffic.cars[i];
      d.position.set(c.x, 0.7, c.z);
      d.rotation.set(0, c.heading, 0);
      d.updateMatrix();
      this.bodies.setMatrixAt(i, d.matrix);
      d.position.set(c.x, 1.4, c.z);
      d.translateZ(-0.2);
      d.updateMatrix();
      this.cabins.setMatrixAt(i, d.matrix);
      // colour (also lights up red when the car is braking)
      this.color.setHex(c.stun > 0 ? 0x888888 : c.color);
      this.bodies.setColorAt(i, this.color);
    }
    this.bodies.instanceMatrix.needsUpdate = true;
    this.cabins.instanceMatrix.needsUpdate = true;
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
  }
}
