import * as THREE from 'three';
import { makePortal } from './objects.js';
import { activeHeightFn } from './levelManager.js';
import { isLevelUnlocked } from './idle.js';
import { LV, storyNext, storyPrev } from './levelIds.js';
import { rr, isFreeSpot, inSpawnClear } from './world.js';

// Couleur de chaque level de destination, indexée par LV (FOREST..RUNNER)
const LEVEL_COLORS = [0xFF8833, 0x4422FF, 0x44FF88, 0x00CCFF, 0xFFDD00, 0xAA00FF, 0x22DDBB, 0xFF0088];

const _lockedMat = new THREE.MeshPhongMaterial({
  color: 0x0A0A0A, emissive: 0x1A1A1A,
  specular: 0xFFFFFF, shininess: 220,
  side: THREE.DoubleSide,
});

// 3 portails : [0]=retour, [1]=avance, [2]=antenne
// target=-1 = inactif (pas de portail dans cette direction)
const _portals = [null, null, null];
const ANTENNA_COLOR = 0xAAEEFF;
let _transitionCooldown = 0;
let _blocked            = false;
let _currentLevel       = 0;

// levelAntenna.js restreint le déplacement à un petit rayon autour de (0,-20)
// (voir bound/boundCenter) — le portail [0] (retour) doit donc apparaître là-bas
// le temps du niveau antenne, sinon il est hors de portée et le joueur reste bloqué.
// Décalé sur le côté, hors du champ de vision par défaut au spawn (caméra
// tournée vers -Z), bien dans le rayon jouable réduit (bound=29 dans
// levelAntenna.js). Caché pendant une partie de Veillée (index.js).
const ANTENNA_PORTAL_POS = { x: 19, z: -14 };

export function setPortalsBlocked(v) { _blocked = v; }
export function setPortalsVisible(v) {
  for (const p of _portals) { if (p) p.group.visible = v; }
}

// Masque UNIQUEMENT le portail de retour de l'antenne (index 0), sans toucher
// aux deux autres emplacements — inutilisés au niveau 9 de toute façon, mais un
// setPortalsVisible(true) sur toute la liste les aurait réaffichés par erreur en
// sortant de la Veillée.
export function setReturnPortalVisible(v) {
  const p = _portals[0];
  if (p) p.group.visible = v;
}

export function spawnAllPortals(_scene, _H, rr, isFreeSpot, occupiedPositions) {
  for (let i = 0; i < 3; i++) {
    let x, z;
    do { x = rr(-60, 60); z = rr(-60, 60); } while (!isFreeSpot(x, z, 10));
    occupiedPositions.push({ x, z });
    const { group, plane, pl } = makePortal(x, z, 0x333333, activeHeightFn);
    _portals[i] = { group, plane, pl, x, z, homeX: x, homeZ: z, _activeMat: null, _lastColor: -1, target: -1, locked: false };
  }
}

// Appelé à chaque chargement de niveau.
// lastMainLevel = dernier niveau principal (0-7) visité, pour le portail de retour de l'antenne.
// allowed(x,z) : export portalAllowed du niveau. Les portails gardent leur position de départ
// (tirée une fois pour tous les niveaux) ; si le niveau la refuse — ou si elle tombe dans la zone
// dégagée du spawn — le portail est reposé ailleurs le temps du niveau (homeX/homeZ intacts).
export function setActiveLevel(levelIndex, lastMainLevel = 0, allowed = null) {
  _currentLevel = levelIndex;
  const cfgs = _buildConfigs(levelIndex, lastMainLevel);

  const ok = (x, z) => !inSpawnClear(x, z) && (!allowed || allowed(x, z));
  const spots = _portals.map(p => p && { x: p.homeX, z: p.homeZ });
  spots.forEach((s, i) => {
    if (!s || ok(s.x, s.z)) return;
    for (let k = 0; k < 300; k++) {
      const x = rr(-60, 60), z = rr(-60, 60);
      if (ok(x, z) && isFreeSpot(x, z, 10) && spots.every((o, j) => j === i || !o || Math.hypot(x - o.x, z - o.z) > 10)) {
        spots[i] = { x, z };
        break;
      }
    }
  });

  for (let i = 0; i < _portals.length; i++) {
    const p   = _portals[i];
    const cfg = cfgs[i];
    if (!p) continue;

    const { x, z } = (i === 0 && levelIndex === LV.ANTENNA) ? ANTENNA_PORTAL_POS : spots[i];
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
// Cinématiques (flash du passé) : portails escamotés sous le sol. Pas de .visible =
// false : leurs PointLights s'éteindraient et tous les shaders se recompileraient.
export function stashPortals(on) {
  for (const p of _portals) if (p) p.group.position.y += on ? -500 : 500;
}

// Portail visible du niveau courant qui mène à `target` (cinématiques de guidage).
export function getPortalTo(target) {
  return _portals.find(p => p && p.group.visible && p.target === target) ?? null;
}

export function refreshPortalLocks(lastMainLevel = 0) {
  setActiveLevel(_currentLevel, lastMainLevel);
}

function _buildConfigs(level, lastMainLevel) {
  const hidden = { visible: false };

  // Runner, cave, restaurant des droids : aucun portail —
  // accès/retour via NPC (loadLevel direct), pas la chaîne principale.
  if (level === LV.RUNNER || level === LV.CAVE || level === LV.RESTAURANT || level === LV.ARENA || level === LV.GLACIER || level === LV.DUNGEON || level === LV.STATION) return [hidden, hidden, hidden];

  // Antenne : un seul portail de retour vers le dernier niveau principal
  if (level === LV.ANTENNA) return [
    { visible: true, target: lastMainLevel, locked: false, color: LEVEL_COLORS[lastMainLevel] ?? 0xFF8833 },
    hidden, hidden,
  ];

  // Niveaux principaux : voisins dans l'ordre de l'histoire (STORY_ORDER), pas par index
  const prev = storyPrev(level), next = storyNext(level);
  const back    = prev !== undefined
    ? { visible: true, target: prev, locked: false, color: LEVEL_COLORS[prev] }
    : hidden;

  const forward = next !== undefined
    ? { visible: true, target: next, locked: !isLevelUnlocked(next), color: LEVEL_COLORS[next] }
    : hidden;

  const antenna = { visible: true, target: LV.ANTENNA, locked: false, color: ANTENNA_COLOR };

  return [back, forward, antenna];
}

export function updatePortals(playerPos, currentLevelIndex, onEnter, onLockedPortal, dt) {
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
        onLockedPortal(p.target);
      } else {
        onEnter(p.target, p);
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
