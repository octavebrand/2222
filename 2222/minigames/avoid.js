// Mini-jeu : Évitement — des zones hostiles poursuivent le joueur, survivre jusqu'à la fin du timer.
import * as THREE from 'three';
import { scene, rr } from '../world.js';
import { activeHeightFn } from '../levelManager.js';
import { getTokens, addTokens, showFlash } from '../idle.js';
import { calcCandyReward, fmtNumber, createHudSlot, removeHudSlot } from './index.js';
import { setPortalsBlocked } from '../portals.js';

const PLAYER_RADIUS = 1.0;
const BASE_TIME     = 10;   // s pour le niveau 0
const TIME_STEP     = 5;    // +5s par niveau
const ZONE_RADIUS   = 10;
const ZONE_SPEED    = 3.2;
const HOMING        = 2.0;  // force de poursuite (lerp rate vers le joueur)

let _zones = [];

export function init(npc) {
  npc.avoidState = 'idle';
  npc.avoidLevel = 0;
  npc.avoidTimer = 0;
}

export function start(npc, playerPos) {
  if (npc.avoidState === 'active') return;
  npc.avoidState = 'active';
  npc.avoidTimer = BASE_TIME + npc.avoidLevel * TIME_STEP;
  const count = 6 + Math.floor(npc.avoidLevel / 2);
  setPortalsBlocked(true);
  _spawnZones(count, playerPos);
  _updateHud(npc);
}

export function update(npc, dt, playerPos) {
  if (npc.avoidState !== 'active') return;

  npc.avoidTimer -= dt;

  const timerEl = document.getElementById('mg-avoid-timer');
  if (timerEl) timerEl.textContent = Math.max(0, npc.avoidTimer).toFixed(1);

  if (npc.avoidTimer <= 0) { _onSuccess(npc); return; }

  for (const z of _zones) {
    // Poursuite du joueur
    const dx = playerPos.x - z.x;
    const dz = playerPos.z - z.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > 0.1) {
      const targetVx = (dx / dist) * z.speed;
      const targetVz = (dz / dist) * z.speed;
      z.vx += (targetVx - z.vx) * HOMING * dt;
      z.vz += (targetVz - z.vz) * HOMING * dt;
    }

    z.x += z.vx * dt;
    z.z += z.vz * dt;

    z.mesh.position.set(z.x, activeHeightFn(z.x, z.z) + 0.05, z.z);
    z.ring.position.set(z.x, activeHeightFn(z.x, z.z) + 0.06, z.z);

    // Collision
    if (dist < ZONE_RADIUS + PLAYER_RADIUS) {
      _onFail(npc);
      return;
    }
  }
}

function _spawnZones(count, playerPos) {
  const SPAWN_RADIUS = 55;
  for (let i = 0; i < count; i++) {
    // Réparties en cercle autour du joueur + léger bruit angulaire
    const baseAng = (i / count) * Math.PI * 2;
    const ang     = baseAng + rr(-0.3, 0.3);
    const px      = (playerPos?.x ?? 0);
    const pz      = (playerPos?.z ?? 0);
    const x       = Math.max(-62, Math.min(62, px + Math.cos(ang) * SPAWN_RADIUS));
    const z       = Math.max(-62, Math.min(62, pz + Math.sin(ang) * SPAWN_RADIUS));
    const y       = activeHeightFn(x, z);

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

    const speed   = ZONE_SPEED * rr(0.7, 1.3);
    // Vitesse initiale orientée vers le joueur
    const toPlayerAng = Math.atan2(pz - z, px - x);
    _zones.push({
      mesh: fill, ring, x, z,
      vx: Math.cos(toPlayerAng) * speed,
      vz: Math.sin(toPlayerAng) * speed,
      speed,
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
  const reward = calcCandyReward(getTokens(), npc.avoidLevel, 0);
  addTokens(reward);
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
