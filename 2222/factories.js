import * as THREE from 'three';
import { scene, H, isFreeSpot, occupiedPositions, rr } from './world.js';
import { addCandies, upgrades, showFlash } from './idle.js';

const jumpCubes  = [];
const dashCubes  = [];
const superCubes = [];
const megaCubes  = [];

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

function spawnSuperCube(x, y, z) {
  const g   = new THREE.Group();
  const mat = new THREE.MeshPhongMaterial({ color: 0xFFAA00, emissive: 0xFFCC00, emissiveIntensity: 0.6, flatShading: true });
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), mat);
  g.add(box);
  g.position.set(x, y, z);
  scene.add(g);

  superCubes.push({
    group: g, box,
    velY: 0, onGround: true,
    behaviorTimer: 0,
    currentBehavior: 'jump',
    nextBehaviorIn: rr(1.5, 3),
    dashing: false, dashTimer: 0, dashDir: 0, dashDuration: 0,
  });
}

function spawnMegaCube(x, y, z) {
  const g   = new THREE.Group();
  const mat = new THREE.MeshPhongMaterial({ color: 0xFF44FF, emissive: 0xCC00CC, emissiveIntensity: 0.4, flatShading: true });
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), mat);
  g.add(box);
  const pl = new THREE.PointLight(0xFF44FF, 2, 15);
  g.add(pl);
  g.position.set(x, y, z);
  scene.add(g);

  megaCubes.push({
    group: g, box, pl,
    velY: 0, onGround: true,
    behaviorTimer: 0,
    currentBehavior: 'jump',
    nextBehaviorIn: rr(1.5, 3),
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

  spawnSuperCube(mx, my, mz);
  showFlash('NEW SUPER CUBE', false);
}

function mergeIntoMega(a, b) {
  const mx = (a.group.position.x + b.group.position.x) / 2;
  const my = (a.group.position.y + b.group.position.y) / 2;
  const mz = (a.group.position.z + b.group.position.z) / 2;

  disposeObject(a.group); scene.remove(a.group);
  disposeObject(b.group); scene.remove(b.group);

  spawnMegaCube(mx, my, mz);

  const el = document.getElementById('combo-flash');
  el.textContent = 'NEW MEGA CUBE';
  el.style.color = 'rgba(255, 100, 255, 0.95)';
  el.style.opacity = '1';
}

export function spawnFactory(type) {
  const { x, z } = randSpot();
  const color = type === 'jump' ? 0x88CCFF : 0xAAFF88;
  const { group, box } = makeFactoryMesh(color);
  group.position.set(x, H(x, z) + 0.6, z);
  scene.add(group);
  const entry = { group, box, timer: 0, type, merging: false };
  if (type === 'jump') {
    entry.velY = 0; entry.onGround = true;
    jumpCubes.push(entry);
  } else {
    entry.dashDir   = Math.random() * Math.PI * 2;
    entry.dashing   = false;
    entry.dashTimer = 0;
    dashCubes.push(entry);
  }
}

export function clearFactories() {
  for (const f of jumpCubes)  { disposeObject(f.group); scene.remove(f.group); }
  for (const f of dashCubes)  { disposeObject(f.group); scene.remove(f.group); }
  for (const f of superCubes) { disposeObject(f.group); scene.remove(f.group); }
  for (const f of megaCubes)  { disposeObject(f.group); scene.remove(f.group); }
  jumpCubes.length  = 0;
  dashCubes.length  = 0;
  superCubes.length = 0;
  megaCubes.length  = 0;
}

export function updateFactories(dt, now) {
  // ── JUMP CUBES ────────────────────────────────────────────────────────────────
  for (const f of jumpCubes) {
    if (f.merging) continue;
    const pulse = 1 + Math.sin(now * 2.5 + f.group.position.x) * 0.12;
    f.box.scale.setScalar(pulse);

    f.timer += dt;
    if (f.timer >= 1 && f.onGround) {
      f.timer    = 0;
      f.velY     = 5;
      f.onGround = false;
      addCandies(Math.pow(2, upgrades.jumpCubeLevel));
    }
    if (!f.onGround) {
      f.velY -= 18 * dt;
      f.group.position.y += f.velY * dt;
      const gy = H(f.group.position.x, f.group.position.z) + 0.6;
      if (f.group.position.y <= gy) { f.group.position.y = gy; f.velY = 0; f.onGround = true; }
    }
  }

  // ── DASH CUBES ────────────────────────────────────────────────────────────────
  for (const f of dashCubes) {
    if (f.merging) continue;
    const pulse = 1 + Math.sin(now * 3.0 + f.group.position.z) * 0.12;
    f.box.scale.setScalar(pulse);

    f.timer += dt;
    if (f.timer >= 1 && !f.dashing) {
      f.timer     = 0;
      f.dashing   = true;
      f.dashTimer = 0;
      f.dashDir   = Math.random() * Math.PI * 2;
      addCandies(Math.pow(2, upgrades.dashCubeLevel));
    }
    if (f.dashing) {
      f.dashTimer += dt;
      if (f.dashTimer >= 0.3) {
        f.dashing = false;
      } else {
        const spd = 6 * (1 - f.dashTimer / 0.3);
        f.group.position.x += Math.cos(f.dashDir) * spd * dt;
        f.group.position.z += Math.sin(f.dashDir) * spd * dt;
        f.group.position.y  = H(f.group.position.x, f.group.position.z) + 0.6;
      }
    }
  }

  // ── FUSION DETECTION ─────────────────────────────────────────────────────────
  const toRemoveJ = [];
  const toRemoveD = [];
  outer: for (let ji = 0; ji < jumpCubes.length; ji++) {
    const j = jumpCubes[ji];
    if (j.merging) continue;
    for (let di = 0; di < dashCubes.length; di++) {
      const d = dashCubes[di];
      if (d.merging) continue;
      const dx = j.group.position.x - d.group.position.x;
      const dz = j.group.position.z - d.group.position.z;
      const dy = j.group.position.y - d.group.position.y;
      if (Math.sqrt(dx*dx + dy*dy + dz*dz) < 2.5) {
        j.merging = true;
        d.merging = true;
        toRemoveJ.push(ji);
        toRemoveD.push(di);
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
    if (a.merging) continue;
    for (let bi = ai + 1; bi < superCubes.length; bi++) {
      const b = superCubes[bi];
      if (b.merging) continue;
      const dx = a.group.position.x - b.group.position.x;
      const dy = a.group.position.y - b.group.position.y;
      const dz = a.group.position.z - b.group.position.z;
      if (Math.sqrt(dx*dx + dy*dy + dz*dz) < 3) {
        a.merging = true;
        b.merging = true;
        toRemoveS1.push(ai);
        toRemoveS2.push(bi);
        mergeIntoMega(a, b);
        break outerS;
      }
    }
  }
  for (let i = toRemoveS2.length - 1; i >= 0; i--) superCubes.splice(toRemoveS2[i], 1);
  for (let i = toRemoveS1.length - 1; i >= 0; i--) superCubes.splice(toRemoveS1[i], 1);

  // ── SUPER CUBES ───────────────────────────────────────────────────────────────
  const candyReward = 5 * Math.pow(2, upgrades.jumpCubeLevel + upgrades.dashCubeLevel);
  for (const f of superCubes) {
    const pulse = 1 + Math.sin(now * 2.0 + f.group.position.x) * 0.18;
    f.box.scale.setScalar(pulse);

    f.behaviorTimer += dt;

    if (f.currentBehavior === 'jump') {
      if (f.onGround && f.behaviorTimer >= f.nextBehaviorIn) {
        f.velY = 5;
        f.onGround = false;
        f.behaviorTimer = 0;
        f.nextBehaviorIn = rr(1.5, 3);
        f.currentBehavior = 'dash';
        addCandies(candyReward);
      }
      if (!f.onGround) {
        f.velY -= 18 * dt;
        f.group.position.y += f.velY * dt;
        const gy = H(f.group.position.x, f.group.position.z) + 0.6;
        if (f.group.position.y <= gy) { f.group.position.y = gy; f.velY = 0; f.onGround = true; }
      }
    } else {
      if (!f.dashing && f.behaviorTimer >= f.nextBehaviorIn) {
        f.dashing      = true;
        f.dashTimer    = 0;
        f.dashDir      = Math.random() * Math.PI * 2;
        f.dashDuration = rr(0.3, 1.2);
        f.behaviorTimer  = 0;
        f.nextBehaviorIn = rr(1.5, 3);
        f.currentBehavior = 'jump';
        addCandies(candyReward);
      }
      if (f.dashing) {
        f.dashTimer += dt;
        if (f.dashTimer >= f.dashDuration) {
          f.dashing = false;
        } else {
          const spd = 8 * (1 - f.dashTimer / f.dashDuration);
          f.group.position.x += Math.cos(f.dashDir) * spd * dt;
          f.group.position.z += Math.sin(f.dashDir) * spd * dt;
          f.group.position.y  = H(f.group.position.x, f.group.position.z) + 0.6;
        }
      }
    }
  }

  // ── MEGA CUBES ────────────────────────────────────────────────────────────────
  const megaReward = 25 * Math.pow(2, upgrades.jumpCubeLevel + upgrades.dashCubeLevel);
  for (const f of megaCubes) {
    const pulse = 1 + Math.sin(now * 1.6 + f.group.position.x) * 0.22;
    f.box.scale.setScalar(pulse);

    f.behaviorTimer += dt;

    if (f.currentBehavior === 'jump') {
      if (f.onGround && f.behaviorTimer >= f.nextBehaviorIn) {
        f.velY = 5;
        f.onGround = false;
        f.behaviorTimer = 0;
        f.nextBehaviorIn = rr(1.5, 3);
        f.currentBehavior = 'dash';
        addCandies(megaReward);
      }
      if (!f.onGround) {
        f.velY -= 18 * dt;
        f.group.position.y += f.velY * dt;
        const gy = H(f.group.position.x, f.group.position.z) + 0.6;
        if (f.group.position.y <= gy) { f.group.position.y = gy; f.velY = 0; f.onGround = true; }
      }
    } else {
      if (!f.dashing && f.behaviorTimer >= f.nextBehaviorIn) {
        f.dashing      = true;
        f.dashTimer    = 0;
        f.dashDir      = Math.random() * Math.PI * 2;
        f.dashDuration = rr(0.3, 1.2);
        f.behaviorTimer  = 0;
        f.nextBehaviorIn = rr(1.5, 3);
        f.currentBehavior = 'jump';
        addCandies(megaReward);
      }
      if (f.dashing) {
        f.dashTimer += dt;
        if (f.dashTimer >= f.dashDuration) {
          f.dashing = false;
        } else {
          const spd = 8 * (1 - f.dashTimer / f.dashDuration);
          f.group.position.x += Math.cos(f.dashDir) * spd * dt;
          f.group.position.z += Math.sin(f.dashDir) * spd * dt;
          f.group.position.y  = H(f.group.position.x, f.group.position.z) + 0.6;
        }
      }
    }
  }
}
