import * as THREE from 'three';
import { scene } from '../../world.js';
import { upgrades } from '../../idle.js';

const FOV_BASE  = 68;
const FOV_MAX   = 102;
const SPEED_MIN = 8;

const STREAK_COUNT = 80;

let _savedFov   = 75;
let _currentFov = FOV_BASE;
let _streaks    = null;
let _streakData = [];
let _theme      = 0;

// Reusable vectors to avoid per-frame allocation
const _camPos    = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _fwdDir    = new THREE.Vector3();
const _Y_AXIS    = new THREE.Vector3(0, 1, 0);

function _randomStreak() {
  const side = Math.random() < 0.5 ? -1 : 1;
  return {
    x:     side * (3 + Math.random() * 10),
    y:     0.2 + Math.random() * 2.5,
    along: -5  - Math.random() * 30,
    speed: 0.4 + Math.random() * 0.6,
    len:   0.8 + Math.random() * 2.2,
  };
}

function _initStreaks() {
  const positions = new Float32Array(STREAK_COUNT * 6);
  const colors    = new Float32Array(STREAK_COUNT * 6);
  _streakData     = [];
  for (let i = 0; i < STREAK_COUNT; i++) _streakData.push(_randomStreak());
  _writeStreaks(positions, colors);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color',    new THREE.BufferAttribute(colors,    3));
  _streaks = new THREE.LineSegments(
    geo,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55 })
  );
  _streaks.renderOrder = 2;
  scene.add(_streaks);
}

function _writeStreaks(pos, col) {
  for (let i = 0; i < STREAK_COUNT; i++) {
    const d = _streakData[i];
    const b = i * 6;
    // Streaks are in camera-local space (along Z axis); world transform applied in updateStreaks
    pos[b]   = d.x; pos[b+1] = d.y; pos[b+2] = d.along;
    pos[b+3] = d.x; pos[b+4] = d.y; pos[b+5] = d.along + d.len;
    const t = d.y / 3;
    if (_theme === 0) {
      col[b] = t;   col[b+1] = 0.7+t*0.3; col[b+2] = 1;
      col[b+3] = t; col[b+4] = 0.7+t*0.3; col[b+5] = 1;
    } else if (_theme === 2) {
      col[b] = 0.5+t*0.3; col[b+1] = 0; col[b+2] = 1;
      col[b+3] = 0.5+t*0.3; col[b+4] = 0; col[b+5] = 1;
    } else {
      col[b] = 1;   col[b+1] = 0.65+t*0.2; col[b+2] = 0.1+t*0.15;
      col[b+3] = 1; col[b+4] = 0.65+t*0.2; col[b+5] = 0.1+t*0.15;
    }
  }
}

function _updateStreaks(camera, dt, speed) {
  if (!_streaks) return;
  const t   = Math.max(0, Math.min(1, (speed - SPEED_MIN) / (42 + upgrades.runnerSpeed * 4 - SPEED_MIN)));
  const vel = t * t * 80;
  _streaks.material.opacity = t * 0.65;

  // Attach streaks to camera orientation
  _streaks.position.copy(camera.position);
  _streaks.quaternion.copy(camera.quaternion);

  const pos = _streaks.geometry.attributes.position.array;
  for (let i = 0; i < STREAK_COUNT; i++) {
    const d = _streakData[i];
    d.along += vel * dt;
    if (d.along > 2) Object.assign(d, _randomStreak());
    const b      = i * 6;
    const extra  = t * 4;
    pos[b+2]  = d.along - extra;
    pos[b+5]  = d.along + d.len;
  }
  _streaks.geometry.attributes.position.needsUpdate = true;
}

export function initRaceCamera(camera, theme = 0) {
  _theme      = theme;
  _savedFov   = camera.fov;
  _currentFov = FOV_BASE;
  camera.fov  = FOV_BASE;
  camera.updateProjectionMatrix();
  _initStreaks();
}

// playerPos   : THREE.Vector3 of player world position
// facingYaw   : player heading angle in radians (world space)
// vehicleAboveGround : height of player above ground (for camera lift during jumps)
export function updateRaceCamera(camera, dt, speed, playerPos, facingYaw, vehicleAboveGround = 0, shake = 0) {
  const dynMax = 42 + upgrades.runnerSpeed * 4;
  const t = Math.max(0, Math.min(1, (speed - SPEED_MIN) / (dynMax - SPEED_MIN)));

  _fwdDir.set(Math.sin(facingYaw), 0, Math.cos(facingYaw));

  _camPos.copy(playerPos).addScaledVector(_fwdDir, -9.0);
  _camPos.y += 3.2 + vehicleAboveGround * 0.4;

  _targetPos.copy(playerPos).addScaledVector(_fwdDir, 18);
  _targetPos.y += 1.0 + vehicleAboveGround * 0.5;

  camera.position.copy(_camPos);
  if (shake > 0) {
    const a = shake * shake * 1.1;
    camera.position.x += (Math.random() - 0.5) * a;
    camera.position.y += (Math.random() - 0.5) * a;
    camera.position.z += (Math.random() - 0.5) * a;
  }
  camera.lookAt(_targetPos);

  // Le coup de FOV sur un choc se lit mieux que la secousse seule
  const tgtFov = FOV_BASE + t * (FOV_MAX - FOV_BASE) + shake * 7;
  _currentFov += (tgtFov - _currentFov) * Math.min(dt * 4, 1);
  camera.fov   = _currentFov;
  camera.updateProjectionMatrix();

  _updateStreaks(camera, dt, speed);

  if (_theme === 0) {
    scene.fog.near = 30 - t * 18;
    scene.fog.far  = 80 - t * 38;
  } else if (_theme === 2) {
    scene.fog.near = 28 - t * 6;
    scene.fog.far  = 90 - t * 28;
  } else {
    scene.fog.near = 22 - t * 9;
    scene.fog.far  = 95 - t * 42;
  }
}

export function disposeRaceCamera(camera) {
  camera.fov = _savedFov;
  camera.updateProjectionMatrix();
  scene.fog.near = 14; scene.fog.far = 48;
  if (_streaks) {
    _streaks.geometry.dispose(); _streaks.material.dispose();
    scene.remove(_streaks); _streaks = null; _streakData = [];
  }
}
