import * as THREE from 'three';
import { makePortal } from './objects.js';

export const PORTAL_CONFIG = [
  { levelIndex: 0, color: 0xFF8833 },  // level 1 — orange
  { levelIndex: 1, color: 0x33CCFF },  // level 2 — bleu
];

const _inactiveMat = new THREE.MeshBasicMaterial({ color: 0x444444, transparent: true, opacity: 0.4, side: THREE.DoubleSide });

const _portals = [];
let _transitionCooldown = 0;

export function spawnAllPortals(scene, H, rr, isFreeSpot, occupiedPositions) {
  for (const cfg of PORTAL_CONFIG) {
    let x, z;
    do { x = rr(-60, 60); z = rr(-60, 60); } while (!isFreeSpot(x, z, 10));
    occupiedPositions.push({ x, z });

    const { group, plane, pl } = makePortal(x, z, cfg.color);
    _portals.push({ levelIndex: cfg.levelIndex, color: cfg.color, group, plane, pl, x, z });
  }
  return _portals;
}

export function setActiveLevel(currentLevelIndex) {
  for (const p of _portals) {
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
    if (_transitionCooldown > 0) continue;

    const dx = playerPos.x - p.x;
    const dz = playerPos.z - p.z;
    if (Math.sqrt(dx*dx + dz*dz) < 1.5) {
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
