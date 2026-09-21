// Chargeurs de boost : pastilles au sol qui remplissent la jauge du joueur.
// Posés à plat sur la piste et en blanc-cyan, volontairement loin du langage
// visuel des spores (sphères colorées flottantes) et des tirs (magenta).
import * as THREE from 'three';
import { scene } from '../../world.js';

const COUNT      = 8;
const PICK_R     = 2.8;
const COOLDOWN   = 6;     // secondes avant qu'un chargeur repris se recharge
const LANES      = [0, -4.2, 4.2, 0, -4.2, 4.2, 0, 4.2];

let _pads    = [];
let _ringIM  = null;
let _colIM   = null;
let _elapsed = 0;

const _dummy = new THREE.Object3D();

export function initChargers(path, roadHalf) {
  disposeChargers();
  _elapsed = 0;

  const ringGeo = new THREE.RingGeometry(1.1, 1.9, 24);
  ringGeo.rotateX(-Math.PI / 2);
  _ringIM = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({
    color: 0x99FFFF, transparent: true, opacity: 0.9,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  }), COUNT);

  // Colonne lumineuse : rend le chargeur visible bien avant de rouler dessus
  const colGeo = new THREE.CylinderGeometry(1.5, 1.5, 5, 12, 1, true);
  _colIM = new THREE.InstancedMesh(colGeo, new THREE.MeshBasicMaterial({
    color: 0x66EEFF, transparent: true, opacity: 0.16,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  }), COUNT);

  for (const m of [_ringIM, _colIM]) {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    scene.add(m);
  }

  _pads = [];
  for (let i = 0; i < COUNT; i++) {
    const d = ((i + 0.5) / COUNT) * path.totalLen;
    const { pos, right } = path.getAt(d);
    const lat = Math.max(-roadHalf * 0.8, Math.min(roadHalf * 0.8, LANES[i % LANES.length]));
    _pads.push({
      x:  pos.x + right.x * lat,
      y:  pos.y,
      z:  pos.z + right.z * lat,
      cd: 0,
    });
  }
  _sync();
}

function _sync() {
  for (let i = 0; i < _pads.length; i++) {
    const p    = _pads[i];
    const live = p.cd <= 0;
    const puls = live ? 1 + 0.12 * Math.sin(_elapsed * 3.4 + i) : 0.55;

    _dummy.position.set(p.x, p.y + 0.12, p.z);
    _dummy.rotation.set(0, _elapsed * (live ? 1.1 : 0.2), 0);
    _dummy.scale.setScalar(puls);
    _dummy.updateMatrix();
    _ringIM.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(p.x, p.y + 2.5, p.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(puls, live ? 1 : 0.25, puls);
    _dummy.updateMatrix();
    _colIM.setMatrixAt(i, _dummy.matrix);
  }
  _ringIM.instanceMatrix.needsUpdate = true;
  _colIM.instanceMatrix.needsUpdate  = true;
}

// Retourne true si le joueur vient de prendre un chargeur.
export function updateChargers(dt, px, pz) {
  if (!_ringIM) return false;
  _elapsed += dt;
  let got = false;
  for (const p of _pads) {
    if (p.cd > 0) { p.cd -= dt; continue; }
    const dx = px - p.x, dz = pz - p.z;
    if (dx * dx + dz * dz < PICK_R * PICK_R) { p.cd = COOLDOWN; got = true; }
  }
  _sync();
  return got;
}

export function disposeChargers() {
  for (const m of [_ringIM, _colIM]) {
    if (!m) continue;
    m.geometry.dispose();
    m.material.dispose();
    scene.remove(m);
  }
  _ringIM = _colIM = null;
  _pads = [];
}
