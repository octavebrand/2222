import * as THREE from 'three';
import { scene, rr } from '../world.js';
import { activeHeightFn } from '../levelManager.js';
import { getCandies, addCandies, showFlash } from '../idle.js';
import { calcCandyReward, fmtNumber, createHudSlot, removeHudSlot } from './index.js';
import { setPortalsBlocked } from '../portals.js';

const PLAYER_RADIUS = 1.0;
const BASE_TIME     = 10;   // s pour le niveau 0
const TIME_STEP     = 5;    // +5s par niveau
const ZONE_RADIUS   = 10;
const ZONE_SPEED    = 3.2;

let _zones = [];

export function init(npc) {
  npc.avoidState = 'idle';
  npc.avoidLevel = 0;
  npc.avoidTimer = 0;
}

export function start(npc) {
  if (npc.avoidState === 'active') return;
  npc.avoidState = 'active';
  npc.avoidTimer = BASE_TIME + npc.avoidLevel * TIME_STEP;
  const count = 6 + Math.floor(npc.avoidLevel / 2);
  setPortalsBlocked(true);
  _spawnZones(count);
  _updateHud(npc);
}

export function update(npc, dt, playerPos) {
  if (npc.avoidState !== 'active') return;

  npc.avoidTimer -= dt;

  const timerEl = document.getElementById('mg-avoid-timer');
  if (timerEl) timerEl.textContent = Math.max(0, npc.avoidTimer).toFixed(1);

  if (npc.avoidTimer <= 0) { _onSuccess(npc); return; }

  for (const z of _zones) {
    // Direction change aléatoire
    z.changeDirTimer -= dt;
    if (z.changeDirTimer <= 0) {
      const ang = Math.random() * Math.PI * 2;
      z.vx = Math.cos(ang) * ZONE_SPEED;
      z.vz = Math.sin(ang) * ZONE_SPEED;
      z.changeDirTimer = rr(2, 5);
    }

    z.x += z.vx * dt;
    z.z += z.vz * dt;

    // Rebond sur les bords
    if (z.x > 62 || z.x < -62) { z.vx *= -1; z.x = Math.max(-62, Math.min(62, z.x)); }
    if (z.z > 62 || z.z < -62) { z.vz *= -1; z.z = Math.max(-62, Math.min(62, z.z)); }

    z.mesh.position.set(z.x, activeHeightFn(z.x, z.z) + 0.05, z.z);
    z.ring.position.set(z.x, activeHeightFn(z.x, z.z) + 0.06, z.z);

    // Collision
    const dx = playerPos.x - z.x;
    const dz = playerPos.z - z.z;
    if (Math.sqrt(dx * dx + dz * dz) < ZONE_RADIUS + PLAYER_RADIUS) {
      _onFail(npc);
      return;
    }
  }
}

function _spawnZones(count) {
  for (let i = 0; i < count; i++) {
    const x   = rr(-50, 50);
    const z   = rr(-50, 50);
    const ang = Math.random() * Math.PI * 2;
    const y   = activeHeightFn(x, z);

    // Cercle noir
    const fillGeo = new THREE.CircleGeometry(ZONE_RADIUS, 28);
    fillGeo.rotateX(-Math.PI / 2);
    const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({
      color: 0x000000, transparent: true, opacity: 0.88, depthWrite: false, depthTest: false,
    }));
    fill.position.set(x, y + 0.05, z);
    fill.renderOrder = 1;
    scene.add(fill);

    // Anneau rouge sombre pour la lisibilité
    const ringGeo = new THREE.RingGeometry(ZONE_RADIUS, ZONE_RADIUS + 0.18, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
      color: 0x880000, transparent: true, opacity: 0.7, depthWrite: false, depthTest: false,
    }));
    ring.position.set(x, y + 0.06, z);
    ring.renderOrder = 2;
    scene.add(ring);

    _zones.push({
      mesh: fill, ring, x, z,
      vx: Math.cos(ang) * ZONE_SPEED,
      vz: Math.sin(ang) * ZONE_SPEED,
      changeDirTimer: rr(1.5, 4),
    });
  }
}

function _clearZones() {
  for (const z of _zones) {
    z.mesh.geometry.dispose();
    z.mesh.material.dispose();
    scene.remove(z.mesh);
    z.ring.geometry.dispose();
    z.ring.material.dispose();
    scene.remove(z.ring);
  }
  _zones = [];
}

function _onSuccess(npc) {
  _end(npc);
  const reward = calcCandyReward(getCandies(), npc.avoidLevel, 0);
  addCandies(reward);
  showFlash(`survécu !  +${fmtNumber(reward)}`, true);
  npc.avoidLevel++;
}

function _onFail(npc) {
  _end(npc);
  showFlash('touché !', false);
}

function _end(npc) {
  npc.avoidState = 'idle';
  _clearZones();
  setPortalsBlocked(false);
  removeHudSlot('avoid');
}

function _updateHud(npc) {
  const total = BASE_TIME + npc.avoidLevel * TIME_STEP;
  createHudSlot('avoid',
    `<div class="mg-timer" id="mg-avoid-timer">${total.toFixed(1)}</div>` +
    `<div class="mg-label">survivre</div>`
  );
}

export function dispose(npc) {
  if (!npc) return;
  _end(npc);
}
