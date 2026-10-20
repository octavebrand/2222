import * as THREE from 'three';
import { scene, camera } from '../../world.js';

// Effets de retour visuel de l'Observatoire : éclats à la mort d'un ennemi et
// projection écran pour les chiffres flottants. Un seul InstancedMesh pour
// tous les éclats — jamais un Mesh par particule (règle d'instancing).
const MAX      = 220;
const GRAVITY  = 9;
const _tmp     = new THREE.Vector3();
const _m       = new THREE.Matrix4();
const _q       = new THREE.Quaternion();
const _scale   = new THREE.Vector3();
const _col     = new THREE.Color();

let _mesh = null;
let _ps   = []; // [{ x, y, z, vx, vy, vz, life, max, size }]

function _build() {
  if (_mesh) return;
  const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false });
  _mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), mat, MAX);
  _mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _mesh.frustumCulled = false; // les instances bougent, la boîte englobante d'origine ne dit rien
  _mesh.count = 0;
  scene.add(_mesh);
}

// Construit le mesh tout de suite (appelé à l'entrée en partie) : sinon le
// programme de rendu se compile au PREMIER éclat, en pleine vague, et fait
// saccader une image.
export function warm() { _build(); }

// Gerbe d'éclats à (x, z), de la couleur donnée — vers le haut et l'extérieur.
export function burst(x, z, color, count = 7, speed = 4, size = 0.13, life = 0.55) {
  _build();
  for (let i = 0; i < count && _ps.length < MAX; i++) {
    const a = Math.random() * Math.PI * 2, r = 0.4 + Math.random() * 0.6;
    _ps.push({
      x, y: 0.6 + Math.random() * 0.4, z,
      vx: Math.cos(a) * speed * r, vy: 2 + Math.random() * speed * 0.6, vz: Math.sin(a) * speed * r,
      life, max: life * (0.7 + Math.random() * 0.6), size: size * (0.6 + Math.random() * 0.8),
      color,
    });
  }
}

export function updateFx(dt) {
  if (!_mesh) return;
  let n = 0;
  for (let i = _ps.length - 1; i >= 0; i--) {
    const p = _ps[i];
    p.life -= dt;
    if (p.life <= 0) { _ps.splice(i, 1); continue; }
    p.vy -= GRAVITY * dt;
    p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt;
    if (p.y <= 0.05) { p.vx *= 0.6; p.vz *= 0.6; p.vy = 0; } // se pose et glisse
  }
  for (const p of _ps) {
    // Rétrécit jusqu'à disparaître : plus lisible qu'un fondu sur un fond sombre.
    const k = Math.min(1, p.life / p.max);
    _scale.setScalar(p.size * k);
    _tmp.set(p.x, p.y, p.z);
    _m.compose(_tmp, _q, _scale);
    _mesh.setMatrixAt(n, _m);
    _mesh.setColorAt(n, _col.setHex(p.color));
    n++;
  }
  _mesh.count = n;
  _mesh.instanceMatrix.needsUpdate = true;
  if (_mesh.instanceColor) _mesh.instanceColor.needsUpdate = true;
}

export function clearFx() { _ps.length = 0; if (_mesh) _mesh.count = 0; }

export function disposeFx() {
  if (!_mesh) return;
  scene.remove(_mesh);
  _mesh.geometry.dispose();
  _mesh.material.dispose();
  _mesh.dispose();
  _mesh = null; _ps.length = 0;
}

// Position écran (pixels) d'un point du monde, pour un chiffre flottant.
// visible = faux si le point est derrière la caméra ou hors de l'écran.
export function screenPos(x, y, z) {
  _tmp.set(x, y, z).project(camera);
  return {
    x: (_tmp.x * 0.5 + 0.5) * innerWidth,
    y: (-_tmp.y * 0.5 + 0.5) * innerHeight,
    visible: _tmp.z < 1 && Math.abs(_tmp.x) < 1.05 && Math.abs(_tmp.y) < 1.05,
  };
}
