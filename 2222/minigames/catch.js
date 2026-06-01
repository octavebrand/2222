// Mini-jeu : Attrape — des balles colorées tombent et rebondissent, les toucher avant qu'elles s'arrêtent.
import * as THREE from 'three';
import { scene, rr } from '../world.js';
import { activeHeightFn } from '../levelManager.js';
import { addTokens, showFlash } from '../idle.js';

const COLS = [0xFFEE44, 0x44DDFF, 0xFF88AA, 0x88FF44, 0xAA44FF, 0xFFAA22, 0x44FFCC, 0xFFFFAA];

const _mats = COLS.map(col =>
  new THREE.MeshPhongMaterial({ color: col, flatShading: true })
);

const GRAVITY        = -4;
const BOUNCE_FACTOR  = 0.52;   // coefficient de rebond
const BOUNCE_MIN     = 2.5;    // en dessous de cette vitesse → s'arrête
const REST_DURATION  = 3.5;    // secondes au sol avant disparition
const CATCH_RADIUS   = 2.5;
const SPAWN_INTERVAL = 2.2;
const MAX_BALLS      = 6;
const REWARD         = 10;

let _balls      = [];
let _spawnTimer = 0;
let _active     = false;

export function load() {
  _balls      = [];
  _spawnTimer = 1.5;
  _active     = true;
}

export function update(dt, playerPos) {
  if (!_active) return;

  _spawnTimer -= dt;
  if (_spawnTimer <= 0 && _balls.length < MAX_BALLS) {
    _spawn();
    _spawnTimer = SPAWN_INTERVAL;
  }

  for (let i = _balls.length - 1; i >= 0; i--) {
    const b = _balls[i];

    const dx    = playerPos.x - b.mesh.position.x;
    const dz    = playerPos.z - b.mesh.position.z;
    const hdist = Math.sqrt(dx * dx + dz * dz);

    // Attrape — en l'air ou au sol
    if (hdist < CATCH_RADIUS && b.mesh.position.y < playerPos.y + 3.5) {
      _remove(i);
      addTokens(REWARD);
      showFlash(`+${REWARD} ✦`, true);
      continue;
    }

    if (b.resting) {
      // Au sol : compte à rebours avant disparition
      b.restTimer -= dt;
      if (b.restTimer <= 0) _remove(i);
    } else {
      // En chute
      b.vy += GRAVITY * dt;
      b.mesh.position.y += b.vy * dt;

      if (b.mesh.position.y <= b.groundY + b.r) {
        b.mesh.position.y = b.groundY + b.r;
        if (Math.abs(b.vy) > BOUNCE_MIN) {
          b.vy *= -BOUNCE_FACTOR; // rebond
        } else {
          b.vy      = 0;
          b.resting = true;
          b.restTimer = REST_DURATION;
        }
      }
    }
  }
}

function _spawn() {
  const x      = rr(-65, 65);
  const z      = rr(-65, 65);
  const r      = rr(0.2, 1.8);
  const matIdx = Math.floor(Math.random() * _mats.length);
  const mesh   = new THREE.Mesh(
    new THREE.SphereGeometry(r, 24, 16),
    _mats[matIdx]
  );
  const groundY = activeHeightFn(x, z);
  mesh.position.set(x, groundY + 55 + Math.random() * 25, z);
  scene.add(mesh);
  _balls.push({ mesh, vy: 0, r, groundY, resting: false, restTimer: 0 });
}

function _remove(i) {
  const b = _balls[i];
  b.mesh.geometry.dispose();
  scene.remove(b.mesh);
  _balls.splice(i, 1);
}

export function stop() {
  _active = false;
  for (let i = _balls.length - 1; i >= 0; i--) _remove(i);
}
