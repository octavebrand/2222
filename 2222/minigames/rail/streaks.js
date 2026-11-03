// Traits de vitesse du rail : segments dans le repère de la caméra, qui filent
// dans le sens où le décor défile (vers elle en poursuite, de côté en vue de
// profil, au loin en vue arrière), d'autant plus vite, plus longs et plus
// visibles que le rail va vite.
import * as THREE from 'three';
import { scene } from '../../world.js';

const N = 110;
const BOX = { x: 16, y0: -7, y1: 10, z0: -52, z1: 3 };   // volume des traits, repère de la caméra
let _lines = null, _data = [];

const _inBox = d => Math.abs(d.x) < BOX.x && d.y > BOX.y0 && d.y < BOX.y1 && d.z > BOX.z0 && d.z < BOX.z1;

// Un point du volume, hors de l'axe de visée (le centre de l'image reste dégagé).
function _spawn(d) {
  do {
    d.x = (Math.random() * 2 - 1) * BOX.x;
    d.y = BOX.y0 + Math.random() * (BOX.y1 - BOX.y0);
    d.z = BOX.z0 + Math.random() * (BOX.z1 - BOX.z0);
  } while (Math.abs(d.x) < 3 && d.y > -2.5 && d.y < 3);
  d.len   = 0.8 + Math.random() * 2.2;
  d.speed = 0.7 + Math.random() * 0.6;
  return d;
}

// cols : couleurs des traits, tirées au hasard (celles du décor).
export function initStreaks(cols) {
  disposeStreaks();
  _data = Array.from({ length: N }, () => _spawn({}));
  const col = new Float32Array(N * 6), c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    c.setHex(cols[i % cols.length]);
    col.set([c.r, c.g, c.b, c.r, c.g, c.b], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  _lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  _lines.frustumCulled = false;
  _lines.renderOrder = 2;
  scene.add(_lines);
}

// cols : THREE.Color (palette du décor), réparties comme à l'init.
export function setStreakColors(cols) {
  if (!_lines) return;
  const col = _lines.geometry.attributes.color;
  for (let i = 0; i < N; i++) {
    const c = cols[i % cols.length];
    col.array.set([c.r, c.g, c.b, c.r, c.g, c.b], i * 6);
  }
  col.needsUpdate = true;
}

// k : 0 → 1, vitesse du rail ramenée à sa plage. m : sens du défilement, unitaire, repère de la caméra.
export function updateStreaks(camera, dt, k, m) {
  if (!_lines) return;
  _lines.position.copy(camera.position);
  _lines.quaternion.copy(camera.quaternion);
  _lines.material.opacity = 0.15 + k * 0.6;
  const vel = 30 + k * k * 110, stretch = 1 + k * 5;
  const pos = _lines.geometry.attributes.position.array;
  for (let i = 0; i < N; i++) {
    const d = _data[i], step = vel * d.speed * dt;
    d.x += m.x * step; d.y += m.y * step; d.z += m.z * step;
    if (!_inBox(d)) {
      // Repart de l'amont : un point du volume, reculé contre le défilement jusqu'au bord.
      _spawn(d);
      for (let n = 0; n < 30 && _inBox(d); n++) { d.x -= m.x * 4; d.y -= m.y * 4; d.z -= m.z * 4; }
      d.x += m.x * 4; d.y += m.y * 4; d.z += m.z * 4;
    }
    const l = d.len * stretch;
    pos.set([d.x - m.x * l, d.y - m.y * l, d.z - m.z * l, d.x, d.y, d.z], i * 6);
  }
  _lines.geometry.attributes.position.needsUpdate = true;
}

export function disposeStreaks() {
  if (!_lines) return;
  scene.remove(_lines);
  _lines.geometry.dispose(); _lines.material.dispose();
  _lines = null; _data = [];
}
