import * as THREE from 'three';
import { makePortal } from './objects.js';
import { activeHeightFn } from './levelManager.js';
import { isLevelUnlocked, getPortalUnlockPrice } from './idle.js';

// Couleur de chaque level de destination (indices 0-7 dans LEVELS[])
// Indices 4 et 5 inversés par rapport à l'ancienne config (swap level5/level6)
// Indices 1 et 3 inversés (level2↔level4) ; indices 4 et 5 inversés (level5↔level6)
// Index 6 = level9 (île déserte, turquoise) ; index 7 = lobby circuit
const LEVEL_COLORS = [0xFF8833, 0x4422FF, 0x44FF88, 0x00CCFF, 0xFFDD00, 0xAA00FF, 0x22DDBB, 0xFF0088];

const _lockedMat = new THREE.MeshPhongMaterial({
  color: 0x0A0A0A, emissive: 0x1A1A1A,
  specular: 0xFFFFFF, shininess: 220,
  side: THREE.DoubleSide,
});

// 4 portails : [0]=retour, [1]=avance, [2]=runner lobby, [3]=antenne
// target=-1 = inactif (pas de portail dans cette direction)
const _portals = [null, null, null, null];
const ANTENNA_COLOR = 0xAAEEFF;
let _transitionCooldown = 0;
let _blocked            = false;
let _currentLevel       = 0;

// levelAntenna.js restreint le déplacement à un petit rayon autour de (0,-20)
// (voir bound/boundCenter) — le portail [0] (retour) doit donc apparaître là-bas
// le temps du niveau 10, sinon il est hors de portée et le joueur reste bloqué.
// Décalé sur le côté, hors du champ de vision par défaut au spawn (caméra
// tournée vers -Z), entre deux poteaux de la Veillée (rayon 22) et bien dans
// le rayon jouable réduit (bound=23 dans levelAntenna.js).
const ANTENNA_PORTAL_POS = { x: 19, z: -14 };

export function setPortalsBlocked(v) { _blocked = v; }
export function setPortalsVisible(v) {
  for (const p of _portals) { if (p) p.group.visible = v; }
}

export function spawnAllPortals(_scene, _H, rr, isFreeSpot, occupiedPositions) {
  for (let i = 0; i < 4; i++) {
    let x, z;
    do { x = rr(-60, 60); z = rr(-60, 60); } while (!isFreeSpot(x, z, 10));
    occupiedPositions.push({ x, z });
    const { group, plane, pl } = makePortal(x, z, 0x333333, activeHeightFn);
    _portals[i] = { group, plane, pl, x, z, homeX: x, homeZ: z, _activeMat: null, _lastColor: -1, target: -1, locked: false };
  }
}

// Appelé à chaque chargement de niveau.
// lastMainLevel = dernier niveau principal (0-5) visité, pour le portail de sortie du runner lobby.
export function setActiveLevel(levelIndex, lastMainLevel = 0) {
  _currentLevel = levelIndex;
  const cfgs = _buildConfigs(levelIndex, lastMainLevel);

  for (let i = 0; i < _portals.length; i++) {
    const p   = _portals[i];
    const cfg = cfgs[i];
    if (!p) continue;

    const { x, z } = (i === 0 && levelIndex === 10) ? ANTENNA_PORTAL_POS : { x: p.homeX, z: p.homeZ };
    p.x = x;
    p.z = z;
    p.group.position.set(x, activeHeightFn(x, z), z);

    if (!cfg.visible) {
      p.group.visible = false;
      p.target        = -1;
      continue;
    }

    p.group.visible = true;
    p.target        = cfg.target;
    p.locked        = cfg.locked;

    if (cfg.locked) {
      p.plane.material = _lockedMat;
      p.pl.intensity   = 2.5;
      p.pl.color.setHex(0xFFFFFF);
    } else {
      if (p._lastColor !== cfg.color) {
        if (p._activeMat) p._activeMat.dispose();
        p._activeMat  = new THREE.MeshBasicMaterial({ color: cfg.color, side: THREE.DoubleSide });
        p._lastColor  = cfg.color;
      }
      p.plane.material = p._activeMat;
      p.pl.intensity   = 3;
      p.pl.color.setHex(cfg.color);
    }
  }
}

// Réapplique l'état locked/unlocked sans changer le niveau courant (après achat)
export function refreshPortalLocks(lastMainLevel = 0) {
  setActiveLevel(_currentLevel, lastMainLevel);
}

function _buildConfigs(level, lastMainLevel) {
  const hidden = { visible: false };

  // Runner race (8), cave (9) : aucun portail
  if (level === 8 || level === 9) return [hidden, hidden, hidden, hidden];

  // Antenne (10) : un seul portail de retour vers le dernier niveau principal
  if (level === 10) return [
    { visible: true, target: lastMainLevel, locked: false, color: LEVEL_COLORS[lastMainLevel] ?? 0xFF8833 },
    hidden, hidden, hidden,
  ];

  // Runner lobby (7) : portail retour + portail antenne
  if (level === 7) {
    return [
      { visible: true, target: lastMainLevel, locked: false, color: LEVEL_COLORS[lastMainLevel] ?? 0xFF8833 },
      hidden,
      hidden,
      { visible: true, target: 10, locked: false, color: ANTENNA_COLOR },
    ];
  }

  // Niveaux principaux 0-6 (6 = level9, île déserte)
  const back    = level > 0
    ? { visible: true, target: level - 1, locked: false, color: LEVEL_COLORS[level - 1] }
    : hidden;

  const forward = level < 6
    ? { visible: true, target: level + 1, locked: !isLevelUnlocked(level + 1), color: LEVEL_COLORS[level + 1] }
    : hidden;

  const runner  = { visible: true, target: 7, locked: !isLevelUnlocked(7), color: LEVEL_COLORS[7] };
  const antenna = { visible: true, target: 10, locked: false, color: ANTENNA_COLOR };

  return [back, forward, runner, antenna];
}

// Retourne {target, price} si le joueur est à < 5u d'un portail verrouillé, sinon null
export function getLockedPortalHint(playerPos) {
  for (const p of _portals) {
    if (!p || !p.group.visible || !p.locked || p.target < 0) continue;
    const dx = playerPos.x - p.x;
    const dz = playerPos.z - p.z;
    if (Math.sqrt(dx * dx + dz * dz) < 5) {
      return { target: p.target, price: getPortalUnlockPrice(p.target) };
    }
  }
  return null;
}

export function updatePortals(playerPos, currentLevelIndex, onEnter, onTryUnlock, dt) {
  _transitionCooldown = Math.max(0, _transitionCooldown - dt);

  for (const p of _portals) {
    if (!p || !p.group.visible || p.target < 0) continue;
    if (_transitionCooldown > 0 || _blocked) continue;

    const dx = playerPos.x - p.x;
    const dz = playerPos.z - p.z;
    const dy = playerPos.y - p.group.position.y;
    if (Math.sqrt(dx * dx + dz * dz) < 1.5 && dy >= -0.5 && dy < 3.5) {
      _transitionCooldown = 2;
      if (p.locked) {
        onTryUnlock(p.target, getPortalUnlockPrice(p.target));
      } else {
        onEnter(p.target);
      }
    }
  }
}

export function disposePortals(scene) {
  for (let i = 0; i < _portals.length; i++) {
    const p = _portals[i];
    if (!p) continue;
    p.group.traverse(child => {
      if (!child.isMesh) return;
      if (child.geometry) child.geometry.dispose();
      if (child.material) [].concat(child.material).forEach(m => m.dispose());
    });
    scene.remove(p.group);
    _portals[i] = null;
  }
}
