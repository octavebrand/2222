import * as THREE from 'three';
import { scene, H, isFreeSpot, occupiedPositions } from './world.js';
import { addCandies, upgrades } from './idle.js';

const jumpCubes = [];
const dashCubes = [];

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

export function spawnFactory(type) {
  const { x, z } = randSpot();
  const color = type === 'jump' ? 0x88CCFF : 0xAAFF88;
  const { group, box } = makeFactoryMesh(color);
  group.position.set(x, H(x, z) + 0.6, z);
  scene.add(group);
  const entry = { group, box, timer: 0, type };
  if (type === 'jump') {
    let velY = 0, onGround = true;
    entry.velY = velY; entry.onGround = onGround;
    jumpCubes.push(entry);
  } else {
    entry.dashDir  = Math.random() * Math.PI * 2;
    entry.dashing  = false;
    entry.dashTimer = 0;
    dashCubes.push(entry);
  }
}

export function clearFactories() {
  for (const f of jumpCubes) { disposeObject(f.group); scene.remove(f.group); }
  for (const f of dashCubes) { disposeObject(f.group); scene.remove(f.group); }
  jumpCubes.length = 0;
  dashCubes.length = 0;
}

export function updateFactories(dt, now) {
  for (const f of jumpCubes) {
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

  for (const f of dashCubes) {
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
}
