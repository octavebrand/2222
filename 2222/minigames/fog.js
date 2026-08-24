// Mini-jeu : Brouillard — brouillard très dense, trouver et toucher des objets cachés dans le niveau.
import * as THREE from 'three';
import { scene, rr } from '../world.js';
import { activeHeightFn } from '../levelManager.js';
import { addData, showFlash, upgrades } from '../idle.js';
import { triggerMonologue } from '../monologue.js';
import { createHudSlot, removeHudSlot } from './index.js';
import { setPortalsBlocked } from '../portals.js';

const FOG_NEAR      = 1.5;
const FOG_FAR       = 10;
const FIND_RADIUS   = 2;
const FOG_MAX_LEVEL = 5;
const SERIES_TIMES  = [30, 20, 15, 10]; // s par trouvaille selon la série

function _makeGlowTexture() {
  const size   = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx  = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
  grad.addColorStop(0,   'rgba(160,210,255,1)');
  grad.addColorStop(0.2, 'rgba(60,140,255,0.8)');
  grad.addColorStop(0.6, 'rgba(20,80,255,0.3)');
  grad.addColorStop(1,   'rgba(0,20,200,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export function init(npc) {
  const beacon = new THREE.PointLight(0x4499FF, 0, 45);
  beacon.position.y = 4.0;
  npc.mesh.add(beacon);

  const glowTex = _makeGlowTexture();
  const glowMat = new THREE.SpriteMaterial({
    map:         glowTex,
    blending:    THREE.AdditiveBlending,
    transparent: true,
    opacity:     0,
    fog:         false,
    depthWrite:  false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.setScalar(18);
  glow.position.y = 5;
  npc.mesh.add(glow);

  npc.fogBeacon    = beacon;
  npc.fogGlow      = glow;
  npc.fogGlowTex   = glowTex;
  npc.fogState     = 'idle';
  npc.fogLevel     = 0;
  npc.fogSeries    = 0;
  npc.fogFound     = 0;
  npc.fogTimer     = 0;
  npc.fogPulse     = 0;
  npc._fogOrigNear = null;
  npc._fogOrigFar  = null;
}

export function start(npc) {
  if (npc.fogState === 'searching') return;
  npc._fogOrigNear = scene.fog.near;
  npc._fogOrigFar  = scene.fog.far;
  scene.fog.near   = FOG_NEAR;
  scene.fog.far    = FOG_FAR;
  npc.fogFound     = 0;
  npc.fogState     = 'searching';
  npc.fogTimer     = SERIES_TIMES[Math.min(npc.fogSeries, SERIES_TIMES.length - 1)];
  npc.fogPulse     = 0;
  if (npc.mainLight) npc.mainLight.intensity = 0;
  npc.fogGlow.material.opacity = 0;
  setPortalsBlocked(true);
  _teleport(npc);
  _updateHud(npc);
}

export function update(npc, dt, playerPos) {
  if (npc.fogState !== 'searching') return;

  npc.fogTimer -= dt;
  npc.fogPulse += dt;
  const pulse = 0.55 + Math.abs(Math.sin(npc.fogPulse * 1.2)) * 0.45;
  npc.fogBeacon.intensity          = 4 + pulse * 4;
  npc.fogGlow.material.opacity     = pulse * 0.5;
  npc.fogGlow.scale.setScalar(12 + pulse * 6);

  const timerEl = document.getElementById('mg-fog-timer');
  if (timerEl) timerEl.textContent = Math.max(0, npc.fogTimer).toFixed(1);

  if (npc.fogTimer <= 0) { _onFail(npc); return; }

  const dx = playerPos.x - npc.mesh.position.x;
  const dz = playerPos.z - npc.mesh.position.z;
  if (Math.sqrt(dx * dx + dz * dz) < FIND_RADIUS) {
    npc.fogFound++;
    if (npc.fogFound >= npc.fogLevel + 1) {
      _onSuccess(npc);
    } else {
      _teleport(npc);
      npc.fogTimer = SERIES_TIMES[Math.min(npc.fogSeries, SERIES_TIMES.length - 1)];
      _updateHud(npc);
    }
  }
}

function _teleport(npc) {
  const x = rr(-55, 55);
  const z = rr(-55, 55);
  npc.mesh.position.set(x, activeHeightFn(x, z), z);
}

function _updateHud(npc) {
  createHudSlot('fog',
    `<div class="mg-timer" id="mg-fog-timer">${npc.fogTimer.toFixed(1)}</div>` +
    `<div class="mg-label">${npc.fogFound}/${npc.fogLevel + 1}</div>`
  );
}

function _onSuccess(npc) {
  _end(npc);
  const reward = Math.pow(2, upgrades.dashCooldownLevel) * 10 * (npc.fogLevel + 1) * (npc.fogSeries + 1);
  addData(reward);
  showFlash(`+${reward} ✦`, true);
  triggerMonologue('Anomalie perceptive enregistrée. Le terrain se transforme sous certaines fréquences. Données ajoutées.');
  npc.fogLevel++;
  if (npc.fogLevel >= FOG_MAX_LEVEL) { npc.fogLevel = 0; npc.fogSeries++; }
}

function _onFail(npc) {
  _end(npc);
  showFlash('perdu', false);
}

function _end(npc) {
  _restoreFog(npc);
  npc.fogState            = 'idle';
  npc.fogBeacon.intensity      = 0;
  npc.fogGlow.material.opacity = 0;
  if (npc.mainLight) npc.mainLight.intensity = 3.0;
  setPortalsBlocked(false);
  removeHudSlot('fog');
}

function _restoreFog(npc) {
  if (npc._fogOrigNear !== null && scene.fog) {
    scene.fog.near   = npc._fogOrigNear;
    scene.fog.far    = npc._fogOrigFar;
    npc._fogOrigNear = null;
    npc._fogOrigFar  = null;
  }
}

export function dispose(npc) {
  if (!npc) return;
  _end(npc);
  if (npc.fogBeacon) {
    npc.mesh.remove(npc.fogBeacon);
    npc.fogBeacon = null;
  }
  if (npc.fogGlow) {
    npc.fogGlowTex.dispose();
    npc.fogGlow.material.dispose();
    npc.mesh.remove(npc.fogGlow);
    npc.fogGlow = null;
  }
}
