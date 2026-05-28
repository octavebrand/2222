import * as THREE from 'three';
import { scene } from '../../world.js';

const OBS_COUNT   = 22;
const HIT_R       = 1.15;   // rayon de collision monde (horizontal)
const NEAR_R      = 2.2;    // rayon de near-miss
const _LANES      = [-3.5, 0, 3.5];
const _NEON_COLS  = [0xFF2288, 0x22FFDD, 0xFF8800, 0x8822FF];
const BOOST_COUNT = 8;
const BOOST_TRIG  = 1.0;    // proximité path-dist pour déclencher le boost
const BOOST_CD    = 2.5;    // cooldown par pad après déclenchement

let _pool       = [];
let _boostPool  = [];
let _theme      = 0;
let _jumpClearY = 1.15;
let _totalLen   = 1;
let _ready      = false;

let _edgeMeshes = [];   // cubes filaires neon (theme 0) — LineSegments individuels
let _edgeGeo    = null; // EdgesGeometry partagée entre tous les cubes
let _rockIM  = null;
let _stumpIM = null;
let _boostIM = null;

const _dummy = new THREE.Object3D();
const _col   = new THREE.Color();

export function initObstacles(theme, path) {
  _theme      = theme;
  _totalLen   = path.totalLen;
  _jumpClearY = theme === 1 ? 0.85 : 1.15;
  _ready      = false;
  _pool       = [];
  _boostPool  = [];

  if (theme === 0) {
    _edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.58, 0.58, 0.58));
  } else {
    const half = Math.ceil(OBS_COUNT / 2);
    _rockIM = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.65, 0),
      new THREE.MeshPhongMaterial({ color: 0x706050, flatShading: true }),
      half
    );
    _stumpIM = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.35, 0.5, 1.1, 6),
      new THREE.MeshPhongMaterial({ color: 0x5C3A18, flatShading: true }),
      OBS_COUNT - half
    );
    scene.add(_rockIM); scene.add(_stumpIM);
  }

  let ri = 0, si = 0;

  for (let i = 0; i < OBS_COUNT; i++) {
    const frac     = 0.08 + (0.92 * i / OBS_COUNT) + (Math.random() - 0.5) * (0.9 / OBS_COUNT);
    const pathDist = ((frac % 1) + 1) % 1 * _totalLen;
    const laneOff  = _LANES[Math.floor(Math.random() * _LANES.length)];
    const { pos, right } = path.getAt(pathDist);

    const wx = pos.x + right.x * laneOff;
    const wy = pos.y;
    const wz = pos.z + right.z * laneOff;

    if (theme === 0) {
      const ry0 = Math.random() * Math.PI * 2;
      const ls  = new THREE.LineSegments(
        _edgeGeo,
        new THREE.LineBasicMaterial({ color: _NEON_COLS[i % _NEON_COLS.length] })
      );
      ls.position.set(wx, wy + 0.58, wz);
      ls.rotation.set(0, ry0, 0);
      scene.add(ls);
      _edgeMeshes.push(ls);
      _pool.push({ wx, wz, wy: wy + 0.58, ry: ry0, rotSpd: 0.30 + Math.random() * 0.45 });
    } else {
      const isRock = (i % 2 === 0);
      const yOff   = isRock ? 0.65 : 0.55;
      _dummy.position.set(wx, wy + yOff, wz);
      _dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      _dummy.scale.setScalar(isRock ? 0.8 + Math.random() * 0.5 : 1);
      _dummy.updateMatrix();
      if (isRock) _rockIM.setMatrixAt(ri++, _dummy.matrix);
      else        _stumpIM.setMatrixAt(si++, _dummy.matrix);
      _pool.push({ wx, wz });
    }
  }

  if (_rockIM)  _rockIM.instanceMatrix.needsUpdate  = true;
  if (_stumpIM) _stumpIM.instanceMatrix.needsUpdate = true;

  _initBoostMarks(theme, path);
  _ready = true;
}

const BOOST_PICKUP_R = 1.2;  // rayon de collecte (monde XZ)

function _initBoostMarks(theme, path) {
  const L   = path.totalLen;
  const geo = new THREE.CylinderGeometry(0.7, 0.7, 0.08, 14);
  const mat = new THREE.MeshBasicMaterial({
    color:       theme === 0 ? 0x00FFCC : 0xFFAA22,
    transparent: true,
    opacity:     0.85,
  });
  _boostIM = new THREE.InstancedMesh(geo, mat, BOOST_COUNT);
  scene.add(_boostIM);

  const lanes = [-3.5, 3.5, 0, -3.5, 3.5, 0, -3.5, 3.5];  // alterne les lanes
  for (let i = 0; i < BOOST_COUNT; i++) {
    const dist         = ((i + 0.5) / BOOST_COUNT) * L;
    const { pos, right } = path.getAt(dist);
    const laneOff      = lanes[i % lanes.length];
    const wx           = pos.x + right.x * laneOff;
    const wz           = pos.z + right.z * laneOff;
    _dummy.position.set(wx, pos.y + 0.05, wz);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    _boostIM.setMatrixAt(i, _dummy.matrix);
    _boostPool.push({ wx, wz, cd: 0 });
  }
  _boostIM.instanceMatrix.needsUpdate = true;
}

function _animateCubes(dt) {
  for (let i = 0; i < _pool.length; i++) {
    const obs = _pool[i];
    obs.ry += dt * obs.rotSpd;
    _edgeMeshes[i].rotation.set(Math.sin(obs.ry * 0.7) * 0.22, obs.ry, 0);
  }
}

export function updateObstacles(dt, _speed) {
  for (const b of _boostPool) { if (b.cd > 0) b.cd -= dt; }
  if (_theme === 0) _animateCubes(dt);
}

// Renvoie 'hit', 'near', ou null — distance monde horizontale (XZ).
export function checkCollision(px, pz, vehicleAboveGround) {
  if (!_ready) return null;
  if (vehicleAboveGround >= _jumpClearY) return null;
  let isNear = false;
  for (const obs of _pool) {
    const dx = px - obs.wx, dz = pz - obs.wz;
    const d2 = dx * dx + dz * dz;
    if (d2 < HIT_R  * HIT_R)  return 'hit';
    if (d2 < NEAR_R * NEAR_R) isNear = true;
  }
  return isNear ? 'near' : null;
}

export function checkBoostMark(px, pz) {
  if (!_ready || !_boostPool.length) return false;
  const r2 = BOOST_PICKUP_R * BOOST_PICKUP_R;
  for (const b of _boostPool) {
    if (b.cd > 0) continue;
    const dx = px - b.wx, dz = pz - b.wz;
    if (dx * dx + dz * dz < r2) { b.cd = BOOST_CD; return true; }
  }
  return false;
}

export function disposeObstacles() {
  _ready     = false;
  _pool      = [];
  _boostPool = [];
  for (const ls of _edgeMeshes) { ls.material.dispose(); scene.remove(ls); }
  if (_edgeGeo) { _edgeGeo.dispose(); _edgeGeo = null; }
  _edgeMeshes = [];
  for (const im of [_rockIM, _stumpIM, _boostIM]) {
    if (!im) continue;
    im.geometry.dispose();
    [].concat(im.material).forEach(m => m.dispose());
    scene.remove(im);
  }
  _rockIM = _stumpIM = _boostIM = null;
}
