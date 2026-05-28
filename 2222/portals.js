import * as THREE from 'three';
import { makePortal } from './objects.js';
import { activeHeightFn } from './levelManager.js';

export const PORTAL_CONFIG = [
  { levelIndex: 0, color: 0xFF8833 },  // level 1 — orange
  { levelIndex: 1, color: 0x00CCFF },  // level 2 — bleu aqua espace
  { levelIndex: 2, color: 0x44FF88 },  // level 3 — vert Madère
  { levelIndex: 3, color: 0x4422FF },  // level 4 — bleu profond ville engloutie
  { levelIndex: 4, color: 0xAA00FF },  // level 5 — violet Tokyo futuriste
  { levelIndex: 5, color: 0xFFDD00 },  // level 6 — jaune désert
  { levelIndex: 6, color: 0xFF0088 },  // level 7 — rose néon circuit techno
];

const _inactiveMat = new THREE.MeshBasicMaterial({ color: 0x444444, transparent: true, opacity: 0.4, side: THREE.DoubleSide });

const _portals = [];
let _transitionCooldown = 0;
let _blocked = false;

export function setPortalsBlocked(v)  { _blocked = v; }
export function setPortalsVisible(v)  { _portals.forEach(p => { p.group.visible = v; }); }

export function spawnAllPortals(_scene, _H, rr, isFreeSpot, occupiedPositions) {
  for (const cfg of PORTAL_CONFIG) {
    let x, z;
    do { x = rr(-60, 60); z = rr(-60, 60); } while (!isFreeSpot(x, z, 10));
    occupiedPositions.push({ x, z });

    const { group, plane, pl } = makePortal(x, z, cfg.color, activeHeightFn);
    _portals.push({ levelIndex: cfg.levelIndex, color: cfg.color, group, plane, pl, x, z });
  }
  return _portals;
}

export function setActiveLevel(currentLevelIndex) {
  for (const p of _portals) {
    // Reposition to current level's terrain height
    const y = activeHeightFn(p.x, p.z);
    p.group.position.y = y;

    if (p.levelIndex === currentLevelIndex) {
      p.plane.material = _inactiveMat;
      p.pl.intensity   = 0;
    } else {
      if (!p._activeMat) {
        p._activeMat = new THREE.MeshBasicMaterial({ color: p.color, side: THREE.DoubleSide });
      }
      p.plane.material = p._activeMat;
      p.pl.intensity   = 3;
    }
  }
}

export function updatePortals(playerPos, currentLevelIndex, onEnter, dt) {
  _transitionCooldown = Math.max(0, _transitionCooldown - dt);

  for (const p of _portals) {
    if (p.levelIndex === currentLevelIndex) continue;
    if (_transitionCooldown > 0 || _blocked) continue;

    const dx = playerPos.x - p.x;
    const dz = playerPos.z - p.z;
    const dy = playerPos.y - p.group.position.y;
    if (Math.sqrt(dx*dx + dz*dz) < 1.5 && dy >= -0.5 && dy < 3.5) {
      _transitionCooldown = 2;
      onEnter(p.levelIndex);
    }
  }
}

export function disposePortals(scene) {
  for (const p of _portals) {
    p.group.traverse(child => {
      if (!child.isMesh) return;
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
        else child.material.dispose();
      }
    });
    scene.remove(p.group);
  }
  _portals.length = 0;
}
