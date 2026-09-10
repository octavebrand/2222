import * as THREE from 'three';
import { scene, camera, terrainMesh_ } from '../../world.js';
import { getPlayer } from '../../player.js';
import { upgrades, addData, getData, getMultiplicateur, setRunnerBonus } from '../../idle.js';
import { triggerMonologue } from '../../monologue.js';
import { MONOLOGUES } from '../../dialogues.js';
import { setPortalsBlocked, setPortalsVisible } from '../../portals.js';
import { setDayTime, lockDayTime, unlockDayTime, CYCLE } from '../../sky.js';
import { initTrack,  disposeTrack,  circuitPath,  ROAD_HALF, updateTrackEdges  } from './track.js';
import { initTrack2, disposeTrack2, circuitPath2, ROAD_HALF2 } from './track2.js';
import { initTrack4, disposeTrack4, circuitPath4, ROAD_HALF4, updateOceanCreature } from './track4.js';
import { initRaceCamera, updateRaceCamera, disposeRaceCamera } from './camera.js';
import { initRaceHUD, updateRaceHUD, disposeRaceHUD, flashHit, flashNearMiss, flashBoost, showRaceResult } from './hud.js';
import { initObstacles, updateObstacles, checkCollision, checkBoostMark, disposeObstacles } from './obstacles.js';

export const atmosphere = { fogColor: 0x050508, fogNear: 14, fogFar: 48 };
export function heightFn() { return 0; }
export function swapTrees() {}

const BASE_DATA_RATE = 5000;
const SPEED_START     = 8;    // plancher absolu — l'upgrade startSpeedLevel s'ajoute par-dessus
const SPEED_MAX       = 42;   // vitesse de base (sans upgrades)
const SPEED_K_BOOST   = 0.22;  // accélération avec Z/↑ (asymptotique)
const BRAKE_FORCE     = 28;
const FRICTION        = 12;    // décélération sans input (u/s²)
const TURN_RATE     = 3.2;   // rad/s de rotation (vitesse basse)
const TURN_SPEED_K  = 0.022; // réduction du turn rate avec la vitesse
const BORDER_SLOW   = 16;    // perte de vitesse/s au bord
const SPEED_MIN_BRAKE = SPEED_START;
const DASH_FORCE    = 26;
const DASH_FRICTION = 9;
const DASH_CD       = 0.55;
const OPP_COLORS    = [0xFF2200, 0x0066FF];
const OPP_SPEEDS    = [0.84, 0.90];
const JUMP_FORCE    = 8;
const JUMP_CEIL     = 5.0;   // plafond invisible — évite de s'élever indéfiniment avec multi-sauts
const GRAVITY_NORM  = -22;
const GRAVITY_GLIDE = -4;
const GLIDE_MAX     = -1.2;

export let isRaceOver = false;

let _speed        = 0;
let _playerDist   = 0;   // distance projetée sur le path (score / laps)
let _px = 0, _pz = 0;   // position world libre du joueur
let _pYaw         = 0;   // cap du joueur (radians)
let _dashVX       = 0;
let _dashCooldown = 0;
let _vehicleY     = 0;   // absolute world Y of the vehicle
let _vehicleVY    = 0;   // vertical velocity
let _onGround     = true;
let _jumpsLeft    = 1;
let _hitCooldown      = 0;
let _nearMissCooldown = 0;
let _nearMissFlash    = 0;
let _boostFlash       = 0;
let _boostOverclock   = 0;  // timer overclock (+10% speed pendant 2s après boost pad à vitesse max)
let _elapsed          = 0;
let _comboCount       = 0;  // near-miss consécutifs sans collision
let _shieldActive     = false;
let _lapCount         = 0;
let _prevLapIdx   = 0;
let _circuit      = 0;
let _path         = null;
let _roadHalf     = ROAD_HALF;
let _playerLight  = null;
let _opponents    = [];
let _oppBumpCd    = 0;

const _keys = { left: false, right: false, up: false, down: false, shift: false, space: false };
let _gpAWas = false, _gpBWas = false, _gpStWas = false, _gpDismissWas = false;
let _raceEnded = false;

function _tryDash(dir) {
  if (_dashCooldown > 0) return;
  _dashVX = dir * DASH_FORCE; _dashCooldown = DASH_CD - (_circuit === 0 ? 0 : 0);
}

function _onKey(e) {
  const down = e.type === 'keydown';
  if (e.code === 'ArrowLeft'  || e.code === 'KeyA') { _keys.left  = down; if (down && _keys.shift) _tryDash(-1); }
  if (e.code === 'ArrowRight' || e.code === 'KeyD') { _keys.right = down; if (down && _keys.shift) _tryDash(1);  }
  if (e.code === 'ArrowUp'   || e.code === 'KeyW') _keys.up   = down;
  if (e.code === 'ArrowDown' || e.code === 'KeyS') _keys.down = down;
  if (e.code === 'ShiftLeft'  || e.code === 'ShiftRight') {
    _keys.shift = down;
    if (down) { if (_keys.left) _tryDash(-1); if (_keys.right) _tryDash(1); }
  }
  if (e.code === 'Space') {
    _keys.space = down;
    if (down && _jumpsLeft > 0) { _vehicleVY = JUMP_FORCE; _onGround = false; _jumpsLeft--; }
  }
  if (e.code === 'Escape' && down) _endRace();
}

function _projectOnPath(px, pz) {
  const STEP = 1.5, BACK = 12, FWD = 50;
  let best = _playerDist, bestD2 = Infinity;
  for (let off = -BACK; off <= FWD; off += STEP) {
    const { pos } = _path.getAt(_playerDist + off);
    const dx = px - pos.x, dz = pz - pos.z;
    const d2 = dx*dx + dz*dz;
    if (d2 < bestD2) { bestD2 = d2; best = _playerDist + off; }
  }
  return best;
}

function _initOpponents() {
  _disposeOpponents();
  const dynMax   = SPEED_MAX + upgrades.runnerSpeed * 4;
  const dynStart = SPEED_START + upgrades.startSpeedLevel * 2.5;
  for (let i = 0; i < OPP_COLORS.length; i++) {
    const col  = OPP_COLORS[i];
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 10, 8),
      new THREE.MeshPhongMaterial({ color: col, emissive: col, emissiveIntensity: 0.35 })
    );
    const light = new THREE.PointLight(col, 1.2, 14);
    scene.add(mesh); scene.add(light);
    // dist=0 : même ligne de départ que le joueur ; side = offset latéral pour les espacer
    _opponents.push({ dist: 0, speed: SPEED_START,
      baseSpeed: dynMax * OPP_SPEEDS[i], side: i % 2 === 0 ? 2.2 : -2.2, mesh, light });
  }
}

function _updateOpponents(dt) {
  if (!_path) return;
  _oppBumpCd = Math.max(0, _oppBumpCd - dt);
  const player = getPlayer();
  for (const opp of _opponents) {
    const gap    = _playerDist - opp.dist;
    const rb     = Math.tanh(gap / 400) * 0.25;
    opp.speed   += (opp.baseSpeed * (1 + rb) - opp.speed) * Math.min(1, dt * 0.28);
    opp.dist    += opp.speed * dt;
    const { pos, right } = _path.getAt(opp.dist);
    opp.mesh.position.copy(pos).addScaledVector(right, -opp.side);
    opp.mesh.position.y += 0.5;
    opp.light.position.set(opp.mesh.position.x, opp.mesh.position.y + 1.5, opp.mesh.position.z);
    if (_oppBumpCd <= 0 && opp.mesh.position.distanceTo(player.position) < 3.2) {
      _speed = Math.max(0, _speed - 4);
      _oppBumpCd = 0.8;
    }
  }
}

function _disposeOpponents() {
  for (const o of _opponents) {
    o.mesh.geometry.dispose(); o.mesh.material.dispose();
    scene.remove(o.mesh); scene.remove(o.light);
  }
  _opponents = [];
}

function _getComboMultiplier(n) {
  if (n >= 10) return 3.0;
  if (n >= 6)  return 2.0;
  if (n >= 3)  return 1.5;
  return 1.0;
}

function _endRace() {
  if (isRaceOver || _raceEnded) return;
  _raceEnded = true;
  const score   = _playerDist / (_path?.totalLen ?? 1);
  const key     = `runner_record_${_circuit}`;
  const prev    = parseFloat(localStorage.getItem(key) || '0');
  const isNew   = score > prev;
  if (isNew) localStorage.setItem(key, score.toFixed(4));
  setRunnerBonus(score);
  const mult    = _getComboMultiplier(_comboCount);
  const dynMax      = SPEED_MAX + upgrades.runnerSpeed * 4;
  const sFactor     = 0.5 + 0.5 * (_speed / dynMax);
  const upgradeRate = BASE_DATA_RATE * Math.pow(1.5, upgrades.dataRateLevel);
  const wealthRate  = getData() * 0.008;
  const dataRate    = Math.max(upgradeRate, wealthRate);
  const base        = Math.round(score * mult * sFactor * dataRate);
  addData(base);
  const displayed = Math.round(base * getMultiplicateur());
  triggerMonologue(MONOLOGUES.runner_perf);
  showRaceResult(score, isNew, displayed, mult, () => { isRaceOver = true; });
}

export function load() {
  _circuit  = window._runnerCircuit ?? 0;
  isRaceOver = false;
  const dynStart = SPEED_START + upgrades.startSpeedLevel * 2.5;
  _speed = dynStart;
  _playerDist = 0; _px = 0; _pz = 0; _pYaw = 0;
  _dashVX = 0; _dashCooldown = 0;
  _vehicleY = 0; _vehicleVY = 0; _onGround = true;
  _jumpsLeft = 1 + upgrades.extraJumps;
  _hitCooldown = 0; _nearMissCooldown = 0; _nearMissFlash = 0; _boostFlash = 0; _boostOverclock = 0; _elapsed = 0;
  _comboCount = 0; _shieldActive = upgrades.shieldRuns > 0; _lapCount = 0; _prevLapIdx = 0;
  _keys.left = _keys.right = _keys.up = _keys.down = _keys.shift = _keys.space = false;
  _raceEnded = false; _gpDismissWas = false; _oppBumpCd = 0;

  if (_circuit === 1) {
    setDayTime(0.0 * CYCLE);
    atmosphere.fogColor = 0xCC8844; atmosphere.fogNear = 22; atmosphere.fogFar = 95;
    _roadHalf = ROAD_HALF2;
    initTrack2();
    _path = circuitPath2;
  } else if (_circuit === 2) {
    lockDayTime(0.92 * CYCLE);
    atmosphere.fogColor = 0x030A28; atmosphere.fogNear = 28; atmosphere.fogFar = 90;
    _roadHalf = ROAD_HALF4;
    initTrack4();
    _path = circuitPath4;
  } else {
    lockDayTime(0.92 * CYCLE);
    atmosphere.fogColor = 0x050508; atmosphere.fogNear = 14; atmosphere.fogFar = 48;
    _roadHalf = ROAD_HALF;
    initTrack();
    _path = circuitPath;
  }

  // Position player at path start
  const { pos: pos0, tan: tan0 } = _path.getAt(0);
  _vehicleY = pos0.y;
  _px = pos0.x; _pz = pos0.z;
  _pYaw = Math.atan2(tan0.x, tan0.z);
  const player = getPlayer();
  player.position.set(_px, _vehicleY, _pz); player.rotation.set(0, 0, 0);

  if (terrainMesh_) terrainMesh_.visible = false;
  setPortalsBlocked(true); setPortalsVisible(false);

  if (_circuit !== 2) initObstacles(_circuit, _path);
  initRaceCamera(camera, _circuit);
  initRaceHUD();
  _initOpponents();

  // Lumière joueur : imperceptible en plein jour, éclaire l'environnement proche la nuit/aube
  _playerLight = new THREE.PointLight(0xFFEE88, 2.8, 32);
  scene.add(_playerLight);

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

  unlockDayTime();
  if (_circuit !== 2) disposeObstacles();
  if (_circuit === 1) disposeTrack2(); else if (_circuit === 2) disposeTrack4(); else disposeTrack();
  disposeRaceCamera(camera);
  disposeRaceHUD();
  if (_playerLight) { scene.remove(_playerLight); _playerLight = null; }
  _disposeOpponents();
  _path = null;
}

export function animateRunner(dt) {
  if (isRaceOver || !_path) return;

  if (_raceEnded) {
    const gp  = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected) ?? null;
    const any = gp ? gp.buttons.some(b => b?.pressed) : false;
    if (any && !_gpDismissWas) document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
    _gpDismissWas = any;
    return;
  }

  _elapsed += dt;
  if (_circuit === 0) updateTrackEdges(_elapsed);

  const dynMax      = SPEED_MAX + upgrades.runnerSpeed * 4;
  const overclockMax = dynMax * 1.10;
  const effectiveMax = _boostOverclock > 0 ? overclockMax : dynMax;
  _boostOverclock = Math.max(0, _boostOverclock - dt);

  const gp    = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected) ?? null;
  const gpLX  = gp ? (Math.abs(gp.axes[0]) > 0.15 ? gp.axes[0] : 0) : 0;
  const gpLY  = gp ? (Math.abs(gp.axes[1]) > 0.15 ? gp.axes[1] : 0) : 0;
  const gpA   = !!(gp?.buttons[0]?.pressed);
  const gpB   = !!(gp?.buttons[1]?.pressed || gp?.buttons[4]?.pressed);
  if (gpA && !_gpAWas && _jumpsLeft > 0) { _vehicleVY = JUMP_FORCE; _onGround = false; _jumpsLeft--; }
  _gpAWas = gpA;
  if (gpB && !_gpBWas) { const d = gpLX > 0.15 ? 1 : gpLX < -0.15 ? -1 : (_keys.right ? 1 : _keys.left ? -1 : 0); if (d) _tryDash(d); }
  _gpBWas = gpB;
  const gpSt = !!(gp?.buttons[9]?.pressed);
  if (gpSt && !_gpStWas) _endRace();
  _gpStWas = gpSt;

  const braking  = _keys.down || gpLY > 0.5;
  const boosting = _keys.up   || gpLY < -0.5;
  if (braking) {
    _speed = Math.max(0, _speed - BRAKE_FORCE * dt);
  } else if (boosting) {
    _speed = Math.min(effectiveMax, _speed + SPEED_K_BOOST * (effectiveMax - _speed) * dt);
    if (_boostOverclock <= 0 && _speed > dynMax) _speed = Math.max(dynMax, _speed - 10 * dt);
  } else {
    _speed = Math.max(0, _speed - FRICTION * dt);
  }
  if (_dashCooldown > 0) _dashCooldown -= dt;

  // Steering libre : gauche/droite = rotation du cap
  const turnDir   = gpLX || ((_keys.right ? 1 : 0) - (_keys.left ? 1 : 0));
  const dashActive = Math.abs(_dashVX) > 1.0;
  const effectiveTurn = TURN_RATE / (1 + _speed * TURN_SPEED_K);
  if (!dashActive) _pYaw -= turnDir * effectiveTurn * dt;

  // Avance dans la direction du cap
  _px += Math.sin(_pYaw) * _speed * dt;
  _pz += Math.cos(_pYaw) * _speed * dt;

  // Dash = strafe perpendiculaire au cap, sans rotation
  _dashVX *= Math.max(0, 1 - DASH_FRICTION * dt);
  _px -= Math.cos(_pYaw) * _dashVX * dt;
  _pz += Math.sin(_pYaw) * _dashVX * dt;

  // Projection sur le path : scoring, hauteur, bords
  const proj = _projectOnPath(_px, _pz);
  _playerDist = Math.max(_playerDist, proj);
  const { pos, tan, right } = _path.getAt(_playerDist);
  const groundY = pos.y;

  // Offset latéral depuis le centre du path → détection bord
  const offX = _px - pos.x, offZ = _pz - pos.z;
  const _currentX = offX * right.x + offZ * right.z;
  if (Math.abs(_currentX) > _roadHalf && _hitCooldown <= 0) {
    _speed = Math.max(SPEED_MIN_BRAKE, _speed - BORDER_SLOW * dt);
  }

  // Lap detection
  const lapIdx = Math.floor(_playerDist / _path.totalLen);
  if (lapIdx > _prevLapIdx) { _lapCount++; _prevLapIdx = lapIdx; }

  // Vertical physics (vehicleY = absolute world Y)
  if (!_onGround) {
    const gliding = upgrades.glide && (_keys.space || gpA) && _vehicleVY < 0;
    _vehicleVY += (gliding ? GRAVITY_GLIDE : GRAVITY_NORM) * dt;
    if (gliding) _vehicleVY = Math.max(_vehicleVY, GLIDE_MAX);
    _vehicleY += _vehicleVY * dt;
    if (_vehicleY >= groundY + JUMP_CEIL) {
      _vehicleY = groundY + JUMP_CEIL; _vehicleVY = Math.min(0, _vehicleVY);
    }
    if (_vehicleY <= groundY) {
      _vehicleY = groundY; _vehicleVY = 0; _onGround = true;
      _jumpsLeft = 1 + upgrades.extraJumps;
    }
  } else {
    _vehicleY = groundY;
  }

  const vehicleAboveGround = _vehicleY - groundY;

  // Player world position
  const player = getPlayer();
  player.position.set(_px, _vehicleY, _pz);
  player.rotation.y = _pYaw;
  player.rotation.z = -_dashVX * 0.018;

  // Lumière joueur suit la position, change couleur sur événements
  if (_playerLight) {
    _playerLight.position.copy(player.position);
    _playerLight.position.y += 2.5;
    if (_nearMissFlash > 0) {
      _nearMissFlash -= dt;
      _playerLight.color.setHex(0x88DDFF);
      _playerLight.intensity = 6;
    } else if (_boostFlash > 0) {
      _boostFlash -= dt;
      _playerLight.color.setHex(0xFF8800);
      _playerLight.intensity = 9;
    } else {
      _playerLight.color.setHex(0xFFEE88);
      _playerLight.intensity = 2.8;
    }
  }

  // Collision + near-miss + boost marks
  if (_circuit === 2) {
    if (_nearMissCooldown > 0) _nearMissCooldown -= dt;
    if (_hitCooldown > 0) {
      _hitCooldown -= dt;
    } else {
      const hit = updateOceanCreature(dt, player.position);
      if (hit) {
        if (_shieldActive) {
          _shieldActive = false;
          upgrades.shieldRuns = Math.max(0, upgrades.shieldRuns - 1);
          _hitCooldown = 1.5; flashNearMiss();
        } else {
          _hitCooldown = 1.5;
          _speed = SPEED_START + upgrades.startSpeedLevel * 2.5;
          _comboCount = 0; flashHit();
        }
      }
    }
  } else {
    updateObstacles(dt, _speed);
    if (_nearMissCooldown > 0) _nearMissCooldown -= dt;

    if (_hitCooldown > 0) {
      _hitCooldown -= dt;
    } else {
      const coll = checkCollision(player.position.x, player.position.z, vehicleAboveGround);
      if (coll === 'hit') {
        if (_shieldActive) {
          _shieldActive = false;
          upgrades.shieldRuns = Math.max(0, upgrades.shieldRuns - 1);
          _hitCooldown = 1.5;
          flashNearMiss();
        } else {
          _hitCooldown = 1.5;
          _speed       = SPEED_START + upgrades.startSpeedLevel * 2.5;
          _comboCount  = 0;
          flashHit();
        }
      } else if (coll === 'near' && _nearMissCooldown <= 0) {
        _nearMissCooldown = 0.4;
        _comboCount++;
        _speed         = Math.min(dynMax, _speed + 4);
        _nearMissFlash = 0.15;
        flashNearMiss();
      }
    }

    if (checkBoostMark(player.position.x, player.position.z)) {
      _boostOverclock = 2.0;
      _speed          = Math.min(overclockMax, _speed + 5);
      _boostFlash     = 0.22;
      flashBoost();
    }
  }

  _updateOpponents(dt);
  updateRaceCamera(camera, dt, _speed, player.position, _pYaw, vehicleAboveGround);
  updateRaceHUD(dt, _speed, _lapCount, _getComboMultiplier(_comboCount), _shieldActive);
}
