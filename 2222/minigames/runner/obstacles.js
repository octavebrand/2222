import * as THREE from 'three';
import { scene } from '../../world.js';

// Fixed obstacles at predetermined positions on the loop.
// checkCollision uses path-distance + lateral offset.

const OBS_COUNT  = 22;
const COLL_DIST  = 1.4;   // path-distance threshold for collision
const COLL_LAT   = 0.95;  // lateral half-width for collision

const _NEON = [0xFF2288, 0x22FFDD, 0xFF8800, 0x8822FF];

let _pool       = [];
let _theme      = 0;
let _jumpClearY = 1.15;  // vehicleY above ground needed to clear obstacle
let _path       = null;
let _ready      = false;
let _totalLen   = 1;

function _makeNeonObs(i) {
  const col  = _NEON[i % _NEON.length];
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 1.5, 1.1),
    new THREE.MeshPhongMaterial({ color: col, emissive: col, emissiveIntensity: 0.5 })
  );
  return { mesh, yOffset: 0.77 };
}

function _makeForestObs() {
  const isRock = Math.random() < 0.5;
  if (isRock) {
    const r = 0.55 + Math.random() * 0.25;
    return {
      mesh: new THREE.Mesh(
        new THREE.IcosahedronGeometry(r, 0),
        new THREE.MeshPhongMaterial({ color: 0x706050, flatShading: true })
      ),
      yOffset: r,
    };
  }
  return {
    mesh: new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.5, 1.1, 6),
      new THREE.MeshPhongMaterial({ color: 0x5C3A18, flatShading: true })
    ),
    yOffset: 0.55,
  };
}

// Three possible lane offsets
const _LANES = [-3.5, 0, 3.5];

export function initObstacles(theme, path) {
  _theme      = theme;
  _path       = path;
  _totalLen   = path.totalLen;
  _jumpClearY = theme === 1 ? 0.85 : 1.15;
  _ready      = false;

  // Place obstacles evenly around the loop, skipping the start zone (first 8%).
  for (let i = 0; i < OBS_COUNT; i++) {
    const frac     = 0.08 + (0.92 * i / OBS_COUNT) + (Math.random() - 0.5) * (0.9 / OBS_COUNT);
    const pathDist = ((frac % 1) + 1) % 1 * _totalLen;
    const laneIdx  = Math.floor(Math.random() * _LANES.length);
    const laneOff  = _LANES[laneIdx];

    const { mesh, yOffset } = theme === 0 ? _makeNeonObs(i) : _makeForestObs();
    const { pos, right }    = path.getAt(pathDist);
    mesh.position.copy(pos).addScaledVector(right, laneOff);
    mesh.position.y = pos.y + yOffset;
    scene.add(mesh);
    _pool.push({ mesh, pathDist, laneOff, yOffset });
  }
  _ready = true;
}

// dt and speed unused for fixed obstacles, but kept for API consistency.
export function updateObstacles(_dt, _speed) {}

// playerDist  : cumulative distance along path (not wrapped)
// playerLat   : lateral offset from path centre
// vehicleAboveGround : player.y - groundY
export function checkCollision(playerDist, playerLat, vehicleAboveGround) {
  if (!_ready) return false;
  const lap = _totalLen;
  const pd  = ((playerDist % lap) + lap) % lap;
  for (const obs of _pool) {
    let diff = Math.abs(pd - obs.pathDist);
    if (diff > lap / 2) diff = lap - diff;
    if (diff > COLL_DIST) continue;
    if (Math.abs(playerLat - obs.laneOff) > COLL_LAT) continue;
    if (vehicleAboveGround >= _jumpClearY) continue;
    return true;
  }
  return false;
}

export function disposeObstacles() {
  _ready = false;
  for (const obs of _pool) {
    obs.mesh.geometry.dispose();
    [].concat(obs.mesh.material).forEach(m => m.dispose());
    scene.remove(obs.mesh);
  }
  _pool   = [];
  _path   = null;
}
