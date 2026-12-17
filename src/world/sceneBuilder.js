// Builds the static 3D world from the Road data: ground, asphalt ribbon, lane markings,
// signs, traffic lights, scenery and the two terminals. All placeholder low-poly shapes.
// Performance notes: Lambert materials only, one directional light, no shadows, trees and
// buildings are InstancedMesh (one draw call each), road + markings are single merged meshes.

import * as THREE from 'three';
import { lightState } from '../road/signals.js';
import { mulberry32 } from '../util/math.js';

const ROAD_Y = 0.03;
const MARK_Y = 0.07;

/** Create a flat ribbon mesh that follows the road between two lateral offsets. */
function ribbon(road, latA, latB, y, color, { dash = null, from = 0, to = road.count, polygonOffset = false } = {}) {
  const pos = [];
  const idx = [];
  const nrm = [];
  const n = road.count;
  const segs = road.closed ? n : n - 1;
  const pt = (i, lat) => {
    const k = i % n;
    return [road.xs[k] - road.tz[k] * lat, y, road.zs[k] + road.tx[k] * lat];
  };
  let v = 0;
  for (let i = from; i < Math.min(to, segs); i++) {
    if (dash && i % (dash[0] + dash[1]) >= dash[0]) continue;
    const a0 = pt(i, latA);
    const b0 = pt(i, latB);
    const a1 = pt(i + 1, latA);
    const b1 = pt(i + 1, latB);
    pos.push(...a0, ...b0, ...a1, ...b1);
    nrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    // (a0, b0, a1) / (b0, b1, a1): counter-clockwise seen from above (lat+ is to the right)
    idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
    v += 4;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  const m = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, polygonOffset, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return new THREE.Mesh(g, m);
}

function speedSignTexture(limit) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(64, 64, 62, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#d62020';
  g.lineWidth = 14;
  g.beginPath();
  g.arc(64, 64, 54, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#111';
  g.font = 'bold 56px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(limit), 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function labelTexture(text, bg = '#1f6fb5') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 96);
  g.fillStyle = '#fff';
  g.font = 'bold 46px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildWorld(road, { seed = 5 } = {}) {
  const scene = new THREE.Scene();
  const SKY = 0xa9d4f5;
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 180, 900);

  // ---- light: one hemisphere + one directional (no shadows - cheap on phones) ----
  scene.add(new THREE.HemisphereLight(0xdfefff, 0x6b7a5a, 1.05));
  const sun = new THREE.DirectionalLight(0xfff2d6, 1.35);
  sun.position.set(-300, 500, 200);
  scene.add(sun);

  // ---- ground ----
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshLambertMaterial({ color: 0x6f9e55 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(500, 0, 300);
  scene.add(ground);

  // ---- asphalt + markings ----
  const hw = road.halfWidth;
  scene.add(ribbon(road, -hw, hw, ROAD_Y, 0x3b3f45));
  const laneEdge = Math.max(...road.lanes.map((l) => Math.abs(l.offset) + l.width / 2));
  scene.add(ribbon(road, -laneEdge - 0.1, -laneEdge + 0.05, MARK_Y, 0xeeeeee, { polygonOffset: true })); // left edge line
  scene.add(ribbon(road, laneEdge - 0.05, laneEdge + 0.1, MARK_Y, 0xeeeeee, { polygonOffset: true })); // right edge line
  scene.add(ribbon(road, -0.2, -0.08, MARK_Y, 0xe8c020, { polygonOffset: true })); // double yellow centre
  scene.add(ribbon(road, 0.08, 0.2, MARK_Y, 0xe8c020, { polygonOffset: true }));

  // ---- stop lines ----
  const placeOnRoad = (s, lat, heading, w, l, color, y = MARK_Y) => {
    const p = road.lanePoint(s, lat);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = heading;
    m.position.set(p.x, y, p.z);
    return m;
  };
  const rightLane = road.lanes.find((l) => l.direction > 0);
  const lights = [];
  for (const sign of road.signs) {
    const c = road.sample(sign.s);
    if (sign.type === 'stop' || sign.type === 'light') {
      const line = placeOnRoad(sign.s - 0.4, rightLane.offset, 0, rightLane.width - 0.4, 0.5, 0xffffff);
      // plane lies flat; rotate it so its long side is across the road
      line.rotation.set(-Math.PI / 2, 0, 0);
      line.rotation.z = c.heading; // aligned with the road direction (width across)
      scene.add(line);
    }
    const side = hw + 1.3; // to the right of the road
    const sp = road.lanePoint(sign.s - 3, side);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.2, 6), new THREE.MeshLambertMaterial({ color: 0x777777 }));
    pole.position.set(sp.x, 1.6, sp.z);
    scene.add(pole);

    if (sign.type === 'speed') {
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), new THREE.MeshBasicMaterial({ map: speedSignTexture(sign.limit), side: THREE.DoubleSide }));
      face.position.set(sp.x, 3.3, sp.z);
      face.rotation.y = c.heading + Math.PI; // faces the oncoming driver
      scene.add(face);
    } else if (sign.type === 'stop') {
      const oct = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.06, 8), new THREE.MeshBasicMaterial({ color: 0xc81e1e }));
      oct.geometry.rotateY(Math.PI / 8); // flat edge on top, like a real stop sign
      oct.rotation.x = Math.PI / 2;
      const grp = new THREE.Group();
      grp.add(oct);
      grp.position.set(sp.x, 3.3, sp.z);
      grp.rotation.y = c.heading + Math.PI;
      scene.add(grp);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.08), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      bar.position.z = 0.04; // in front of the red face, towards the driver
      grp.add(bar);
    } else if (sign.type === 'light') {
      pole.scale.y = 1.6;
      pole.position.y = 2.5;
      const head = new THREE.Group();
      head.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.5, 0.35), new THREE.MeshLambertMaterial({ color: 0x1b1b1b })));
      const bulbs = ['red', 'yellow', 'green'].map((name, i) => {
        const mat = new THREE.MeshBasicMaterial({ color: 0x222222 });
        const b = new THREE.Mesh(new THREE.CircleGeometry(0.17, 12), mat);
        b.position.set(0, 0.45 - i * 0.45, -0.18);
        b.rotation.y = Math.PI; // faces -z of the head, which is turned towards the driver
        head.add(b);
        return { name, mat };
      });
      head.position.set(sp.x, 5.2, sp.z);
      head.rotation.y = c.heading; // head local -z = towards oncoming driver
      scene.add(head);
      lights.push({ sign, bulbs });
    }
  }

  // ---- scenery (instanced) ----
  const rnd = mulberry32(seed);
  const treeSpots = [];
  const bldSpots = [];
  const townFrom = 600;
  const townTo = 1250;
  for (let s = 10; s < road.length; s += 22) {
    for (const side of [-1, 1]) {
      const inTown = s > townFrom && s < townTo;
      if (inTown && rnd() < 0.8) {
        const lat = side * (hw + 12 + rnd() * 6);
        const p = road.lanePoint(s, lat);
        bldSpots.push({ x: p.x, z: p.z, h: 5 + rnd() * 16, w: 8 + rnd() * 6, d: 8 + rnd() * 6, rot: road.sample(s).heading, c: rnd() });
      } else if (rnd() < 0.75) {
        const lat = side * (hw + 5 + rnd() * 28);
        const p = road.lanePoint(s + rnd() * 18, lat);
        treeSpots.push({ x: p.x, z: p.z, h: 4 + rnd() * 4 });
      }
    }
  }
  const dummy = new THREE.Object3D();
  if (treeSpots.length) {
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 2, 5), new THREE.MeshLambertMaterial({ color: 0x6b4a2b }), treeSpots.length);
    const crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(1.8, 1, 6), new THREE.MeshLambertMaterial({ color: 0x2f6b34, flatShading: true }), treeSpots.length);
    treeSpots.forEach((t, i) => {
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(t.x, 1, t.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.set(t.x, 2 + t.h / 2, t.z);
      dummy.scale.set(1, t.h, 1);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
    });
    scene.add(trunks, crowns);
  }
  if (bldSpots.length) {
    const blds = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), bldSpots.length);
    const col = new THREE.Color();
    bldSpots.forEach((b, i) => {
      dummy.position.set(b.x, b.h / 2, b.z);
      dummy.rotation.set(0, b.rot, 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      blds.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.08 + b.c * 0.1, 0.25, 0.6 + b.c * 0.2);
      blds.setColorAt(i, col);
    });
    blds.instanceColor.needsUpdate = true;
    scene.add(blds);
  }

  // ---- terminals ----
  const makeTerminal = (place, color) => {
    const grp = new THREE.Group();
    const c = road.sample(place.s);
    const p = road.lanePoint(place.s, hw + 4);
    grp.position.set(p.x, 0, p.z);
    grp.rotation.y = c.heading;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(5, 0.25, 22), new THREE.MeshLambertMaterial({ color: 0x9a9a9a }));
    slab.position.set(0, 0.12, 0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.25, 22), new THREE.MeshLambertMaterial({ color }));
    roof.position.set(0, 3.6, 0);
    for (const dz of [-10, 10]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.5, 0.25), new THREE.MeshLambertMaterial({ color: 0x555555 }));
      post.position.set(-2, 1.85, dz);
      grp.add(post);
    }
    const label = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.5), new THREE.MeshBasicMaterial({ map: labelTexture(place.name), side: THREE.DoubleSide }));
    label.position.set(0, 5.2, 0);
    label.rotation.y = Math.PI / 2;
    grp.add(slab, roof, label);
    scene.add(grp);
  };
  makeTerminal(road.places.start, 0xc0392b);
  makeTerminal(road.places.dest, 0x1f8a4c);

  // ---- destination bay marker: green rectangle on the road + a tall beam you can see from afar ----
  const destS = road.places.dest.s;
  const bay = placeOnRoad(destS, rightLane.offset, 0, 3.0, 16, 0x2ecc71, MARK_Y + 0.01);
  bay.rotation.set(-Math.PI / 2, 0, road.sample(destS).heading);
  bay.material.transparent = true;
  bay.material.opacity = 0.7;
  scene.add(bay);
  const bp = road.lanePoint(destS, hw + 1.5);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 60, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0x2ecc71, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
  beam.position.set(bp.x, 30, bp.z);
  scene.add(beam);

  // Called every frame with the simulation clock so the traffic lights change colour.
  function update(time) {
    for (const L of lights) {
      const st = lightState(L.sign, time);
      for (const b of L.bulbs) b.mat.color.setHex(b.name === st ? { red: 0xff2a2a, yellow: 0xffc400, green: 0x2cff5a }[b.name] : 0x222222);
    }
  }
  update(0);

  return { scene, update, SKY };
}
