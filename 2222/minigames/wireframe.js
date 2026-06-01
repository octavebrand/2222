import * as THREE from 'three';
import { scene }        from '../world.js';
import { setWireframe } from '../world.js';
import { addTokens, showFlash, upgrades } from '../idle.js';

const ENTER_R    = 2.2;
const DWELL_TIME = 0.2;
const REWARD     = 80000;
const FOG_RESTORE = 0x223355;
const GOLD        = 0xFFCC44;

const FLEE_RADIUS = 8;
const FLEE_BASE   = 5;
const FLEE_LEVEL  = 1.2;

let _anchors       = [];
let _currentAnchor = null;
let _fleeObj       = null;
let _fleeData      = null;
let _active        = false;
let _totalCount    = 0;
let _restoredCount = 0;

function _toGold(anchor) {
  if (anchor.isFlee) {
    _fleeObj.visible = true;
    const light = new THREE.PointLight(GOLD, 3.5, 14);
    light.position.copy(_fleeObj.position);
    light.position.y += 2;
    scene.add(light);
    _fleeData.light = light;
    return;
  }
  const saved = [];
  anchor.obj.traverse(child => {
    if (!child.isMesh) return;
    const orig = Array.isArray(child.material) ? [...child.material] : [child.material];
    saved.push({ child, orig });
    child.material = new THREE.MeshBasicMaterial({ color: GOLD, wireframe: true });
  });
  anchor.saved = saved;
  const light = new THREE.PointLight(GOLD, 3.5, 16);
  light.position.copy(anchor.obj.position);
  light.position.y += 2;
  scene.add(light);
  anchor.light = light;
}

function _restoreAnchor(anchor) {
  if (anchor.isFlee) {
    _fleeObj.visible = false;
    if (_fleeData.light) { scene.remove(_fleeData.light); _fleeData.light = null; }
    _fleeData.restored = true;
    return;
  }
  for (const { child, orig } of anchor.saved) {
    child.material.dispose();
    child.material = orig.length === 1 ? orig[0] : orig;
    [].concat(child.material).forEach(m => { if ('wireframe' in m) m.wireframe = false; });
  }
  if (anchor.light) { scene.remove(anchor.light); anchor.light = null; }
  anchor.restored = true;
}

function _activateRandom() {
  const regularLeft = _anchors.filter(a => !a.restored);
  // la boule fuyante est toujours la dernière cible
  const pool = regularLeft.length > 0 ? regularLeft
    : (_fleeData && !_fleeData.restored ? [_fleeData] : []);
  if (pool.length === 0) return;
  _currentAnchor = pool[Math.floor(Math.random() * pool.length)];
  _toGold(_currentAnchor);
}

function _onRestored() {
  _restoredCount++;
  showFlash(`${_restoredCount} / ${_totalCount} restauré ✦`, true);
  if (_restoredCount >= _totalCount) {
    _active = false;
    setWireframe(false, FOG_RESTORE);
    addTokens(REWARD);
    showFlash(`monde reconstruit !  +${REWARD}`, true);
  } else {
    _activateRandom();
  }
}

export function load(objs) {
  const shuffled = [...objs].sort(() => Math.random() - 0.5);
  _anchors = shuffled.map(obj => ({ obj, saved: null, light: null, dwellTimer: 0, restored: false }));

  const geo = new THREE.SphereGeometry(0.55, 8, 6);
  const mat = new THREE.MeshBasicMaterial({ color: GOLD, wireframe: true });
  _fleeObj = new THREE.Mesh(geo, mat);
  _fleeObj.position.set(18, 1.8, 12);
  _fleeObj.visible = false;
  scene.add(_fleeObj);
  _fleeData = { isFlee: true, obj: _fleeObj, light: null, dwellTimer: 0, restored: false };

  _totalCount    = _anchors.length + 1;
  _restoredCount = 0;
  _currentAnchor = null;
  _active        = true;
  setWireframe(true);
  _activateRandom();
}

export function update(dt, playerPos) {
  if (!_active || !_currentAnchor) return;

  if (_currentAnchor === _fleeData) {
    const dx   = playerPos.x - _fleeObj.position.x;
    const dz   = playerPos.z - _fleeObj.position.z;
    const dist = Math.sqrt(dx * dx + dz * dz);

    if (dist < FLEE_RADIUS && dist > 0.01) {
      const speed = FLEE_BASE + upgrades.dashCooldownLevel * FLEE_LEVEL;
      _fleeObj.position.x -= (dx / dist) * speed * dt;
      _fleeObj.position.z -= (dz / dist) * speed * dt;
      _fleeObj.position.x = Math.max(-65, Math.min(65, _fleeObj.position.x));
      _fleeObj.position.z = Math.max(-65, Math.min(65, _fleeObj.position.z));
    }
    if (_fleeData.light) {
      _fleeData.light.position.copy(_fleeObj.position);
      _fleeData.light.position.y += 2;
    }
    if (dist < ENTER_R) {
      _restoreAnchor(_fleeData);
      _onRestored();
    }
    return;
  }

  const a  = _currentAnchor;
  const dx = playerPos.x - a.obj.position.x;
  const dz = playerPos.z - a.obj.position.z;
  const dist = Math.sqrt(dx * dx + dz * dz);

  if (dist < ENTER_R) {
    a.dwellTimer += dt;
    if (a.dwellTimer >= DWELL_TIME) {
      _restoreAnchor(a);
      _onRestored();
    }
  } else {
    a.dwellTimer = 0;
  }
}

export function stop() {
  if (_active) {
    for (const a of _anchors) {
      if (a.saved && !a.restored) _restoreAnchor(a);
    }
    setWireframe(false, FOG_RESTORE);
  }
  if (_fleeObj) {
    scene.remove(_fleeObj);
    _fleeObj.geometry.dispose();
    _fleeObj.material.dispose();
    _fleeObj = null;
  }
  if (_fleeData?.light) { scene.remove(_fleeData.light); }
  _fleeData      = null;
  _active        = false;
  _anchors       = [];
  _currentAnchor = null;
  _restoredCount = 0;
  _totalCount    = 0;
}
