import { scene, camera, terrainMesh_ } from '../../world.js';
import { getPlayer } from '../../player.js';
import { upgrades } from '../../idle.js';
import { setPortalsBlocked, setPortalsVisible } from '../../portals.js';
import { setDayTime, CYCLE } from '../../sky.js';
import { initTrack,  disposeTrack,  circuitPath,  ROAD_HALF  } from './track.js';
import { initTrack2, disposeTrack2, circuitPath2, ROAD_HALF2 } from './track2.js';
import { initRaceCamera, updateRaceCamera, disposeRaceCamera } from './camera.js';
import { initRaceHUD, updateRaceHUD, disposeRaceHUD, flashHit } from './hud.js';
import { initObstacles, updateObstacles, checkCollision, disposeObstacles } from './obstacles.js';

export const atmosphere = { fogColor: 0x050508, fogNear: 14, fogFar: 48 };
export function heightFn() { return 0; }
export function swapTrees() {}

const SPEED_START   = 8;
const SPEED_MAX     = 42;
const SPEED_ACCEL   = 1.2;
const LATERAL_SPEED = 9;
const DASH_FORCE    = 26;
const DASH_FRICTION = 9;
const DASH_CD       = 0.55;
const JUMP_FORCE    = 8;
const GRAVITY_NORM  = -22;
const GRAVITY_GLIDE = -4;
const GLIDE_MAX     = -1.2;

export let isRaceOver = false;

let _speed        = 0;
let _playerDist   = 0;   // cumulative distance along path (monotonically increasing)
let _currentX     = 0;   // lateral offset from path centre
let _dashVX       = 0;
let _dashCooldown = 0;
let _vehicleY     = 0;   // absolute world Y of the vehicle
let _vehicleVY    = 0;   // vertical velocity
let _onGround     = true;
let _jumpsLeft    = 1;
let _hitCooldown  = 0;
let _lapCount     = 0;
let _prevLapIdx   = 0;
let _circuit      = 0;
let _path         = null;
let _roadHalf     = ROAD_HALF;

const _keys = { left: false, right: false, shift: false, space: false };

function _tryDash(dir) {
  if (_dashCooldown > 0) return;
  _dashVX = dir * DASH_FORCE; _dashCooldown = DASH_CD - (_circuit === 0 ? 0 : 0);
}

function _onKey(e) {
  const down = e.type === 'keydown';
  if (e.code === 'ArrowLeft'  || e.code === 'KeyA') { _keys.left  = down; if (down && _keys.shift) _tryDash(-1); }
  if (e.code === 'ArrowRight' || e.code === 'KeyD') { _keys.right = down; if (down && _keys.shift) _tryDash(1);  }
  if (e.code === 'ShiftLeft'  || e.code === 'ShiftRight') {
    _keys.shift = down;
    if (down) { if (_keys.left) _tryDash(-1); if (_keys.right) _tryDash(1); }
  }
  if (e.code === 'Space') {
    _keys.space = down;
    if (down && _jumpsLeft > 0) { _vehicleVY = JUMP_FORCE; _onGround = false; _jumpsLeft--; }
  }
  if (e.code === 'Escape' && down) {
    _saveRecord();
    isRaceOver = true;
  }
}

function _saveRecord() {
  const key  = `runner_record_${_circuit}`;
  const prev = parseInt(localStorage.getItem(key) || '0');
  if (_lapCount > prev) localStorage.setItem(key, String(_lapCount));
}

export function load() {
  _circuit  = window._runnerCircuit ?? 0;
  isRaceOver = false;
  _speed = SPEED_START; _playerDist = 0; _currentX = 0;
  _dashVX = 0; _dashCooldown = 0;
  _vehicleY = 0; _vehicleVY = 0; _onGround = true;
  _jumpsLeft = 1 + upgrades.extraJumps;
  _hitCooldown = 0; _lapCount = 0; _prevLapIdx = 0;
  _keys.left = _keys.right = _keys.shift = _keys.space = false;

  if (_circuit === 1) {
    setDayTime(0.0 * CYCLE);
    atmosphere.fogColor = 0xCC8844; atmosphere.fogNear = 60; atmosphere.fogFar = 180;
    _roadHalf = ROAD_HALF2;
    initTrack2();
    _path = circuitPath2;
  } else {
    atmosphere.fogColor = 0x050508; atmosphere.fogNear = 14; atmosphere.fogFar = 48;
    _roadHalf = ROAD_HALF;
    initTrack();
    _path = circuitPath;
  }

  // Position player at path start
  const { pos } = _path.getAt(0);
  _vehicleY = pos.y;
  const player = getPlayer();
  player.position.copy(pos); player.rotation.set(0, 0, 0);

  if (terrainMesh_) terrainMesh_.visible = false;
  setPortalsBlocked(true); setPortalsVisible(false);

  initObstacles(_circuit, _path);
  initRaceCamera(camera, _circuit);
  initRaceHUD();

  window.addEventListener('keydown', _onKey);
  window.addEventListener('keyup',   _onKey);
}

export function unload() {
  window.removeEventListener('keydown', _onKey);
  window.removeEventListener('keyup',   _onKey);

  const player = getPlayer();
  player.rotation.set(0, 0, 0);
  if (terrainMesh_) terrainMesh_.visible = true;
  setPortalsBlocked(false); setPortalsVisible(true);

  disposeObstacles();
  if (_circuit === 1) disposeTrack2(); else disposeTrack();
  disposeRaceCamera(camera);
  disposeRaceHUD();
  _path = null;
}

export function animateRunner(dt) {
  if (isRaceOver || !_path) return;

  _speed = Math.min(SPEED_MAX, _speed + SPEED_ACCEL * dt);
  if (_dashCooldown > 0) _dashCooldown -= dt;

  // Lateral movement (relative to path)
  const prevX = _currentX;
  const latDir = (_keys.right ? 1 : 0) - (_keys.left ? 1 : 0);
  _currentX += latDir * LATERAL_SPEED * dt;
  _dashVX   *= Math.max(0, 1 - DASH_FRICTION * dt);
  _currentX += _dashVX * dt;
  _currentX  = Math.max(-_roadHalf, Math.min(_roadHalf, _currentX));

  // Forward movement
  _playerDist += _speed * dt;

  // Lap detection
  const lapIdx = Math.floor(_playerDist / _path.totalLen);
  if (lapIdx > _prevLapIdx) { _lapCount++; _prevLapIdx = lapIdx; }

  // Get path state at current distance
  const { pos, tan, right } = _path.getAt(_playerDist);
  const groundY = pos.y;

  // Vertical physics (vehicleY = absolute world Y)
  if (!_onGround) {
    const gliding = upgrades.glide && _keys.space && _vehicleVY < 0;
    _vehicleVY += (gliding ? GRAVITY_GLIDE : GRAVITY_NORM) * dt;
    if (gliding) _vehicleVY = Math.max(_vehicleVY, GLIDE_MAX);
    _vehicleY += _vehicleVY * dt;
    if (_vehicleY <= groundY) {
      _vehicleY = groundY; _vehicleVY = 0; _onGround = true;
      _jumpsLeft = 1 + upgrades.extraJumps;
    }
  } else {
    _vehicleY = groundY;
  }

  const vehicleAboveGround = _vehicleY - groundY;

  // Player world position
  const player    = getPlayer();
  const lateralVel = (_currentX - prevX) / Math.max(dt, 0.001);
  player.position.copy(pos).addScaledVector(right, _currentX);
  player.position.y = _vehicleY;
  player.rotation.y = Math.atan2(tan.x, tan.z);
  player.rotation.z = -lateralVel * 0.055;

  // Collision
  updateObstacles(dt, _speed);
  if (_hitCooldown > 0) {
    _hitCooldown -= dt;
  } else if (checkCollision(_playerDist, _currentX, vehicleAboveGround)) {
    _hitCooldown = 1.5;
    _speed       = SPEED_START;
    flashHit();
  }

  updateRaceCamera(camera, dt, _speed, player.position, tan, vehicleAboveGround);
  updateRaceHUD(dt, _speed, _lapCount);
}
