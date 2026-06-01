import * as THREE from 'three';
import { scene, isFreeSpot, occupiedPositions, rr } from './world.js';
import { activeHeightFn } from './levelManager.js';
import { addTokensPassive, upgrades, showFlash } from './idle.js';

const jumpCubes     = [];
const dashCubes     = [];
const superCubes    = [];
const megaCubes     = [];
const jumpMegaCubes = [];
const dashMegaCubes = [];

const MEGA_SIZE = 20;

let _activeLevelIndex = 0;
const _levelCounts    = {}; // { [levelIndex]: { jump: N, dash: N } }

// Multiplicateur progressif : 1 niveau = ×1, 2 = ×1.1, 3 = ×1.25 … 9 = ×2.5
const _SYNERGY = [1, 1, 1.1, 1.25, 1.4, 1.6, 1.8, 2.0, 2.25, 2.5];

export function getSynergyMultiplier() {
  const n = Object.values(_levelCounts).filter(c => (c.jump ?? 0) + (c.dash ?? 0) > 0).length;
  return _SYNERGY[Math.min(n, _SYNERGY.length - 1)];
}

export function getSynergyLevelCount() {
  return Object.values(_levelCounts).filter(c => (c.jump ?? 0) + (c.dash ?? 0) > 0).length;
}

function randSpot() {
  let x, z;
  do { x = (Math.random() - 0.5) * 120; z = (Math.random() - 0.5) * 120; }
  while (!isFreeSpot(x, z, 4));
  occupiedPositions.push({ x, z });
  return { x, z };
}

function disposeObject(obj) {
  obj.traverse(child => {
    if (!child.isMesh) return;
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
      else child.material.dispose();
    }
  });
}

function makeFactoryMesh(color) {
  const g   = new THREE.Group();
  const mat = new THREE.MeshPhongMaterial({ color, emissive: color, emissiveIntensity: 0.6, flatShading: true });
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), mat);
  g.add(box);
  return { group: g, box };
}

function spawnJumpMegaCube(x, y, z, levelIndex) {
  const g   = new THREE.Group();
  const mat = new THREE.MeshPhongMaterial({ color: 0x0088FF, emissive: 0x0055CC, emissiveIntensity: 0.7, flatShading: true });
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 1.0), mat);
  g.add(box);
  const pl = new THREE.PointLight(0x44AAFF, 2, 14);
  g.add(pl);
  g.position.set(x, y, z);
  g.visible = levelIndex === _activeLevelIndex;
  scene.add(g);
  jumpMegaCubes.push({ group: g, box, pl, velY: 0, onGround: true, timer: 0, levelIndex });
}

function spawnDashMegaCube(x, y, z, levelIndex) {
  const g   = new THREE.Group();
  const mat = new THREE.MeshPhongMaterial({ color: 0x00FF88, emissive: 0x00CC55, emissiveIntensity: 0.7, flatShading: true });
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 1.0), mat);
  g.add(box);
  const pl = new THREE.PointLight(0x44FF88, 2, 14);
  g.add(pl);
  g.position.set(x, y, z);
  g.visible = levelIndex === _activeLevelIndex;
  scene.add(g);
  dashMegaCubes.push({ group: g, box, pl, dashing: false, dashTimer: 0, dashDir: 0, timer: 0, levelIndex });
}

function mergeJumpCubes() {
  const levelIndex = jumpCubes[0].levelIndex;
  const cx = jumpCubes.reduce((s, c) => s + c.group.position.x, 0) / jumpCubes.length;
  const cy = jumpCubes.reduce((s, c) => s + c.group.position.y, 0) / jumpCubes.length;
  const cz = jumpCubes.reduce((s, c) => s + c.group.position.z, 0) / jumpCubes.length;
  jumpCubes.forEach(c => { disposeObject(c.group); scene.remove(c.group); });
  jumpCubes.length = 0;
  spawnJumpMegaCube(cx, cy, cz, levelIndex);
  showFlash('✦ JUMP MEGACUBE ✦', true);
}

function mergeDashCubes() {
  const levelIndex = dashCubes[0].levelIndex;
  const cx = dashCubes.reduce((s, c) => s + c.group.position.x, 0) / dashCubes.length;
  const cy = dashCubes.reduce((s, c) => s + c.group.position.y, 0) / dashCubes.length;
  const cz = dashCubes.reduce((s, c) => s + c.group.position.z, 0) / dashCubes.length;
  dashCubes.forEach(c => { disposeObject(c.group); scene.remove(c.group); });
  dashCubes.length = 0;
  spawnDashMegaCube(cx, cy, cz, levelIndex);
  showFlash('✦ DASH MEGACUBE ✦', true);
}

function spawnSuperCube(x, y, z, levelIndex) {
  const g   = new THREE.Group();
  const mat = new THREE.MeshPhongMaterial({ color: 0xFFAA00, emissive: 0xFFCC00, emissiveIntensity: 0.6, flatShading: true });
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), mat);
  g.add(box);
  g.position.set(x, y, z);
  g.visible = levelIndex === _activeLevelIndex;
  scene.add(g);
  superCubes.push({
    group: g, box, levelIndex,
    velY: 0, onGround: true,
    behaviorTimer: 0, currentBehavior: 'jump', nextBehaviorIn: rr(1.5, 3),
    dashing: false, dashTimer: 0, dashDir: 0, dashDuration: 0,
  });
}

function spawnMegaCube(x, y, z, levelIndex) {
  const g   = new THREE.Group();
  const mat = new THREE.MeshPhongMaterial({ color: 0xFF44FF, emissive: 0xCC00CC, emissiveIntensity: 0.4, flatShading: true });
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), mat);
  g.add(box);
  const pl = new THREE.PointLight(0xFF44FF, 2, 15);
  g.add(pl);
  g.position.set(x, y, z);
  g.visible = levelIndex === _activeLevelIndex;
  scene.add(g);
  megaCubes.push({
    group: g, box, pl, levelIndex,
    velY: 0, onGround: true,
    behaviorTimer: 0, currentBehavior: 'jump', nextBehaviorIn: rr(1.5, 3),
    dashing: false, dashTimer: 0, dashDir: 0, dashDuration: 0,
    merging: false,
  });
}

function mergeIntoCubes(j, d) {
  const mx = (j.group.position.x + d.group.position.x) / 2;
  const my = (j.group.position.y + d.group.position.y) / 2;
  const mz = (j.group.position.z + d.group.position.z) / 2;
  disposeObject(j.group); scene.remove(j.group);
  disposeObject(d.group); scene.remove(d.group);
  spawnSuperCube(mx, my, mz, j.levelIndex);
  showFlash('NEW SUPER CUBE', false);
}

function mergeIntoMega(a, b) {
  const mx = (a.group.position.x + b.group.position.x) / 2;
  const my = (a.group.position.y + b.group.position.y) / 2;
  const mz = (a.group.position.z + b.group.position.z) / 2;
  disposeObject(a.group); scene.remove(a.group);
  disposeObject(b.group); scene.remove(b.group);
  spawnMegaCube(mx, my, mz, a.levelIndex);
  const el = document.getElementById('combo-flash');
  el.textContent = 'NEW MEGA CUBE';
  el.style.color = 'rgba(255, 100, 255, 0.95)';
  el.style.opacity = '1';
}

// Spawn interne — pas de comptage (utilisé pour restore et pour spawnFactory)
function _doSpawn(type, levelIndex) {
  const { x, z } = randSpot();
  const color = type === 'jump' ? 0x88CCFF : 0xAAFF88;
  const { group, box } = makeFactoryMesh(color);
  group.position.set(x, activeHeightFn(x, z) + 0.6, z);
  group.visible = levelIndex === _activeLevelIndex;
  scene.add(group);
  const entry = { group, box, timer: 0, type, merging: false, levelIndex };
  if (type === 'jump') {
    entry.velY = 0; entry.onGround = true;
    jumpCubes.push(entry);
    if (jumpCubes.length >= MEGA_SIZE) mergeJumpCubes();
  } else {
    entry.dashDir   = Math.random() * Math.PI * 2;
    entry.dashing   = false;
    entry.dashTimer = 0;
    dashCubes.push(entry);
    if (dashCubes.length >= MEGA_SIZE) mergeDashCubes();
  }
}

// API publique — achat depuis le shop
export function spawnFactory(type, levelIndex) {
  if (!_levelCounts[levelIndex]) _levelCounts[levelIndex] = { jump: 0, dash: 0 };
  _levelCounts[levelIndex][type === 'jump' ? 'jump' : 'dash']++;
  _doSpawn(type, levelIndex);
}

// Appelé à chaque loadLevel — montre/cache les cubes selon leur niveau d'origine
export function setFactoriesLevel(levelIndex) {
  _activeLevelIndex = levelIndex;
  for (const arr of [jumpCubes, dashCubes, superCubes, megaCubes, jumpMegaCubes, dashMegaCubes]) {
    for (const c of arr) c.group.visible = c.levelIndex === levelIndex;
  }
}

// Restore depuis save — ne recompte pas, respawne directement
export function restoreFactories(savedLevelCounts) {
  Object.assign(_levelCounts, savedLevelCounts ?? {});
  for (const [li, counts] of Object.entries(_levelCounts)) {
    const levelIndex = parseInt(li);
    for (let i = 0; i < (counts.jump ?? 0); i++) _doSpawn('jump', levelIndex);
    for (let i = 0; i < (counts.dash ?? 0); i++) _doSpawn('dash', levelIndex);
  }
}

export function getCubeCountsByLevel() {
  return JSON.parse(JSON.stringify(_levelCounts));
}

export function resetFactories() {
  clearFactories();
  for (const key of Object.keys(_levelCounts)) delete _levelCounts[key];
}

export function clearFactories() {
  for (const f of jumpCubes)     { disposeObject(f.group); scene.remove(f.group); }
  for (const f of dashCubes)     { disposeObject(f.group); scene.remove(f.group); }
  for (const f of superCubes)    { disposeObject(f.group); scene.remove(f.group); }
  for (const f of megaCubes)     { disposeObject(f.group); scene.remove(f.group); }
  for (const f of jumpMegaCubes) { disposeObject(f.group); scene.remove(f.group); }
  for (const f of dashMegaCubes) { disposeObject(f.group); scene.remove(f.group); }
  jumpCubes.length = 0; dashCubes.length = 0; superCubes.length = 0;
  megaCubes.length = 0; jumpMegaCubes.length = 0; dashMegaCubes.length = 0;
}

export function updateFactories(dt, now) {
  // ── JUMP CUBES ────────────────────────────────────────────────────────────────
  for (const f of jumpCubes) {
    if (f.merging) continue;
    if (f.levelIndex !== _activeLevelIndex) {
      f.timer += dt;
      if (f.timer >= 1) { f.timer = 0; addTokensPassive(0.5 * Math.pow(2, upgrades.jumpCubeLevel) * getSynergyMultiplier()); }
      continue;
    }
    const pulse = 1 + Math.sin(now * 2.5 + f.group.position.x) * 0.12;
    f.box.scale.setScalar(pulse);
    f.timer += dt;
    if (f.timer >= 1 && f.onGround) {
      f.timer = 0; f.velY = 5; f.onGround = false;
      addTokensPassive(Math.pow(2, upgrades.jumpCubeLevel) * getSynergyMultiplier());
    }
    if (!f.onGround) {
      f.velY -= 18 * dt;
      f.group.position.y += f.velY * dt;
      const gy = activeHeightFn(f.group.position.x, f.group.position.z) + 0.6;
      if (f.group.position.y <= gy) { f.group.position.y = gy; f.velY = 0; f.onGround = true; }
    }
  }

  // ── DASH CUBES ────────────────────────────────────────────────────────────────
  for (const f of dashCubes) {
    if (f.merging) continue;
    if (f.levelIndex !== _activeLevelIndex) {
      f.timer += dt;
      if (f.timer >= 1) { f.timer = 0; addTokensPassive(0.5 * Math.pow(2, upgrades.dashCubeLevel) * getSynergyMultiplier()); }
      continue;
    }
    const pulse = 1 + Math.sin(now * 3.0 + f.group.position.z) * 0.12;
    f.box.scale.setScalar(pulse);
    f.timer += dt;
    if (f.timer >= 1 && !f.dashing) {
      f.timer = 0; f.dashing = true; f.dashTimer = 0;
      f.dashDir = Math.random() * Math.PI * 2;
      addTokensPassive(Math.pow(2, upgrades.dashCubeLevel) * getSynergyMultiplier());
    }
    if (f.dashing) {
      f.dashTimer += dt;
      if (f.dashTimer >= 0.3) {
        f.dashing = false;
      } else {
        const spd = 6 * (1 - f.dashTimer / 0.3);
        f.group.position.x += Math.cos(f.dashDir) * spd * dt;
        f.group.position.z += Math.sin(f.dashDir) * spd * dt;
        f.group.position.y  = activeHeightFn(f.group.position.x, f.group.position.z) + 0.6;
      }
    }
  }

  // ── FUSION DETECTION (seulement cubes du niveau actif) ───────────────────────
  const toRemoveJ = [], toRemoveD = [];
  outer: for (let ji = 0; ji < jumpCubes.length; ji++) {
    const j = jumpCubes[ji];
    if (j.merging || j.levelIndex !== _activeLevelIndex) continue;
    for (let di = 0; di < dashCubes.length; di++) {
      const d = dashCubes[di];
      if (d.merging || d.levelIndex !== _activeLevelIndex) continue;
      const dx = j.group.position.x - d.group.position.x;
      const dz = j.group.position.z - d.group.position.z;
      const dy = j.group.position.y - d.group.position.y;
      if (Math.sqrt(dx*dx + dy*dy + dz*dz) < 2.5) {
        j.merging = true; d.merging = true;
        toRemoveJ.push(ji); toRemoveD.push(di);
        mergeIntoCubes(j, d);
        break outer;
      }
    }
  }
  for (let i = toRemoveJ.length - 1; i >= 0; i--) jumpCubes.splice(toRemoveJ[i], 1);
  for (let i = toRemoveD.length - 1; i >= 0; i--) dashCubes.splice(toRemoveD[i], 1);

  // ── SUPER FUSION DETECTION ───────────────────────────────────────────────────
  const toRemoveS1 = [], toRemoveS2 = [];
  outerS: for (let ai = 0; ai < superCubes.length; ai++) {
    const a = superCubes[ai];
    if (a.merging || a.levelIndex !== _activeLevelIndex) continue;
    for (let bi = ai + 1; bi < superCubes.length; bi++) {
      const b = superCubes[bi];
      if (b.merging || b.levelIndex !== _activeLevelIndex) continue;
      const dx = a.group.position.x - b.group.position.x;
      const dy = a.group.position.y - b.group.position.y;
      const dz = a.group.position.z - b.group.position.z;
      if (Math.sqrt(dx*dx + dy*dy + dz*dz) < 3) {
        a.merging = true; b.merging = true;
        toRemoveS1.push(ai); toRemoveS2.push(bi);
        mergeIntoMega(a, b);
        break outerS;
      }
    }
  }
  for (let i = toRemoveS2.length - 1; i >= 0; i--) superCubes.splice(toRemoveS2[i], 1);
  for (let i = toRemoveS1.length - 1; i >= 0; i--) superCubes.splice(toRemoveS1[i], 1);

  // ── JUMP MEGA CUBES ───────────────────────────────────────────────────────────
  const syn = getSynergyMultiplier();
  const jumpMegaReward = MEGA_SIZE * Math.pow(2, upgrades.jumpCubeLevel) * syn;
  for (const f of jumpMegaCubes) {
    if (f.levelIndex !== _activeLevelIndex) {
      f.timer += dt;
      if (f.timer >= 1 && f.onGround) { f.timer = 0; addTokensPassive(0.5 * jumpMegaReward); }
      continue;
    }
    const pulse = 1 + Math.sin(now * 2.0 + f.group.position.x) * 0.18;
    f.box.scale.setScalar(pulse);
    f.timer += dt;
    if (f.timer >= 1 && f.onGround) {
      f.timer = 0; f.velY = 7; f.onGround = false;
      addTokensPassive(jumpMegaReward);
    }
    if (!f.onGround) {
      f.velY -= 18 * dt;
      f.group.position.y += f.velY * dt;
      const gy = activeHeightFn(f.group.position.x, f.group.position.z) + 0.6;
      if (f.group.position.y <= gy) { f.group.position.y = gy; f.velY = 0; f.onGround = true; }
    }
  }

  // ── DASH MEGA CUBES ───────────────────────────────────────────────────────────
  const dashMegaReward = MEGA_SIZE * Math.pow(2, upgrades.dashCubeLevel) * syn;
  for (const f of dashMegaCubes) {
    if (f.levelIndex !== _activeLevelIndex) {
      f.timer += dt;
      if (f.timer >= 1 && !f.dashing) { f.timer = 0; addTokensPassive(0.5 * dashMegaReward); }
      continue;
    }
    const pulse = 1 + Math.sin(now * 2.5 + f.group.position.z) * 0.18;
    f.box.scale.setScalar(pulse);
    f.timer += dt;
    if (f.timer >= 1 && !f.dashing) {
      f.timer = 0; f.dashing = true; f.dashTimer = 0;
      f.dashDir = Math.random() * Math.PI * 2;
      addTokensPassive(dashMegaReward);
    }
    if (f.dashing) {
      f.dashTimer += dt;
      if (f.dashTimer >= 0.4) {
        f.dashing = false;
      } else {
        const spd = 9 * (1 - f.dashTimer / 0.4);
        f.group.position.x += Math.cos(f.dashDir) * spd * dt;
        f.group.position.z += Math.sin(f.dashDir) * spd * dt;
        f.group.position.y  = activeHeightFn(f.group.position.x, f.group.position.z) + 0.6;
      }
    }
  }

  // ── SUPER CUBES ───────────────────────────────────────────────────────────────
  const candyReward = 5 * Math.pow(2, upgrades.jumpCubeLevel + upgrades.dashCubeLevel) * syn;
  for (const f of superCubes) {
    if (f.levelIndex !== _activeLevelIndex) {
      f.behaviorTimer += dt;
      if (f.behaviorTimer >= f.nextBehaviorIn) { f.behaviorTimer = 0; f.nextBehaviorIn = rr(1.5, 3); addTokensPassive(0.5 * candyReward); }
      continue;
    }
    const pulse = 1 + Math.sin(now * 2.0 + f.group.position.x) * 0.18;
    f.box.scale.setScalar(pulse);
    f.behaviorTimer += dt;
    if (f.currentBehavior === 'jump') {
      if (f.onGround && f.behaviorTimer >= f.nextBehaviorIn) {
        f.velY = 5; f.onGround = false; f.behaviorTimer = 0;
        f.nextBehaviorIn = rr(1.5, 3); f.currentBehavior = 'dash';
        addTokensPassive(candyReward);
      }
      if (!f.onGround) {
        f.velY -= 18 * dt;
        f.group.position.y += f.velY * dt;
        const gy = activeHeightFn(f.group.position.x, f.group.position.z) + 0.6;
        if (f.group.position.y <= gy) { f.group.position.y = gy; f.velY = 0; f.onGround = true; }
      }
    } else {
      if (!f.dashing && f.behaviorTimer >= f.nextBehaviorIn) {
        f.dashing = true; f.dashTimer = 0; f.dashDir = Math.random() * Math.PI * 2;
        f.dashDuration = rr(0.3, 1.2); f.behaviorTimer = 0;
        f.nextBehaviorIn = rr(1.5, 3); f.currentBehavior = 'jump';
        addTokensPassive(candyReward);
      }
      if (f.dashing) {
        f.dashTimer += dt;
        if (f.dashTimer >= f.dashDuration) {
          f.dashing = false;
        } else {
          const spd = 8 * (1 - f.dashTimer / f.dashDuration);
          f.group.position.x += Math.cos(f.dashDir) * spd * dt;
          f.group.position.z += Math.sin(f.dashDir) * spd * dt;
          f.group.position.y  = activeHeightFn(f.group.position.x, f.group.position.z) + 0.6;
        }
      }
    }
  }

  // ── MEGA CUBES ────────────────────────────────────────────────────────────────
  const megaReward = 25 * Math.pow(2, upgrades.jumpCubeLevel + upgrades.dashCubeLevel) * syn;
  for (const f of megaCubes) {
    if (f.levelIndex !== _activeLevelIndex) {
      f.behaviorTimer += dt;
      if (f.behaviorTimer >= f.nextBehaviorIn) { f.behaviorTimer = 0; f.nextBehaviorIn = rr(1.5, 3); addTokensPassive(0.5 * megaReward); }
      continue;
    }
    const pulse = 1 + Math.sin(now * 1.6 + f.group.position.x) * 0.22;
    f.box.scale.setScalar(pulse);
    f.behaviorTimer += dt;
    if (f.currentBehavior === 'jump') {
      if (f.onGround && f.behaviorTimer >= f.nextBehaviorIn) {
        f.velY = 5; f.onGround = false; f.behaviorTimer = 0;
        f.nextBehaviorIn = rr(1.5, 3); f.currentBehavior = 'dash';
        addTokensPassive(megaReward);
      }
      if (!f.onGround) {
        f.velY -= 18 * dt;
        f.group.position.y += f.velY * dt;
        const gy = activeHeightFn(f.group.position.x, f.group.position.z) + 0.6;
        if (f.group.position.y <= gy) { f.group.position.y = gy; f.velY = 0; f.onGround = true; }
      }
    } else {
      if (!f.dashing && f.behaviorTimer >= f.nextBehaviorIn) {
        f.dashing = true; f.dashTimer = 0; f.dashDir = Math.random() * Math.PI * 2;
        f.dashDuration = rr(0.3, 1.2); f.behaviorTimer = 0;
        f.nextBehaviorIn = rr(1.5, 3); f.currentBehavior = 'jump';
        addTokensPassive(megaReward);
      }
      if (f.dashing) {
        f.dashTimer += dt;
        if (f.dashTimer >= f.dashDuration) {
          f.dashing = false;
        } else {
          const spd = 8 * (1 - f.dashTimer / f.dashDuration);
          f.group.position.x += Math.cos(f.dashDir) * spd * dt;
          f.group.position.z += Math.sin(f.dashDir) * spd * dt;
          f.group.position.y  = activeHeightFn(f.group.position.x, f.group.position.z) + 0.6;
        }
      }
    }
  }
}
