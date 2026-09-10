// Mini-jeu : Course poursuite — suivre un cercle lumineux qui accélère et change de direction brusquement.
import * as THREE from 'three';
import { scene, rr } from '../world.js';
import { activeHeightFn } from '../levelManager.js';
import { getData, addData, showFlash } from '../idle.js';
import { triggerMonologue } from '../monologue.js';
import { MONOLOGUES } from '../dialogues.js';
import { fmtNumber, calcCandyReward, createHudSlot, removeHudSlot } from './index.js';
import { setPortalsBlocked } from '../portals.js';

const GRACE_PERIOD = 0.5; // s — temps autorisé hors du cercle avant fail

const RACE_LEVELS = [
  { speed: 6,  dirInterval: 3.5, radius: 10.0 },
  { speed: 8,  dirInterval: 3.0, radius: 9.8  },
  { speed: 10, dirInterval: 2.5, radius: 9.5  },
  { speed: 12, dirInterval: 2.0, radius: 9.0  },
  { speed: 15, dirInterval: 1.5, radius: 8.5  },
  { speed: 18, dirInterval: 1.0, radius: 8.0  },
];

const RACE_COLORS = [
  { color: 0xFF2200, emissive: 0xFF1100, light: 0xFF3300 },
  { color: 0xFF6600, emissive: 0xFF4000, light: 0xFF5500 },
  { color: 0xFFCC00, emissive: 0xFFAA00, light: 0xFFBB00 },
  { color: 0x44DD44, emissive: 0x22BB22, light: 0x55FF55 },
  { color: 0x00CCFF, emissive: 0x0099CC, light: 0x00DDFF },
  { color: 0xAA00FF, emissive: 0x8800DD, light: 0xCC00FF },
];

// Called once when the NPC is created — attaches ring + race state.
export function init(npc) {
  const raceMat = new THREE.MeshBasicMaterial({
    color: 0xFF2200, transparent: true, opacity: 0.55,
    side: THREE.DoubleSide, depthTest: false,
  });
  const raceRing = new THREE.Mesh(new THREE.RingGeometry(0.88, 1.0, 64), raceMat);
  raceRing.rotation.x  = -Math.PI / 2;
  raceRing.renderOrder = 1;
  raceRing.visible     = false;
  scene.add(raceRing);

  npc.raceRing   = raceRing;
  npc.raceMat    = raceMat;
  npc.raceState  = 'idle';
  npc.raceLevel  = 0;
  npc.raceSeries = 0;
  npc.raceTimer  = 0;
  npc.raceGrace  = 0;
}

// Direction selection — called by npc.js when the NPC needs a new target.
export function pickTarget(npc) {
  if (npc.raceState === 'racing') {
    const angle = Math.random() * Math.PI * 2;
    const d     = 12 + Math.random() * 18;
    npc.targetX       = Math.max(-60, Math.min(60, npc.mesh.position.x + Math.cos(angle) * d));
    npc.targetZ       = Math.max(-60, Math.min(60, npc.mesh.position.z + Math.sin(angle) * d));
    npc.nextDirChange = RACE_LEVELS[npc.raceLevel].dirInterval;
  } else {
    npc.targetX       = rr(-60, 60);
    npc.targetZ       = rr(-60, 60);
    npc.speed         = rr(0.5, 4);
    npc.nextDirChange = rr(2, 5);
  }
}

// Triggered by NPC dialogue end.
export function start(npc) {
  const cfg         = RACE_LEVELS[npc.raceLevel];
  npc.raceState     = 'racing';
  npc.raceTimer     = 15 * Math.pow(2, npc.raceSeries);
  npc.raceGrace     = GRACE_PERIOD;
  npc.speed         = cfg.speed;
  npc.nextDirChange = 0;
  npc.raceRing.scale.setScalar(cfg.radius);
  npc.raceMat.color.setHex(RACE_COLORS[npc.raceLevel].color);
  npc.raceRing.visible = true;
  setPortalsBlocked(true);
  createHudSlot('race',
    `<div class="mg-timer" id="mg-race-timer">${npc.raceTimer.toFixed(1)}</div>` +
    `<div class="mg-label">rester dans le cercle</div>`
  );
}

function _end(npc, won) {
  npc.raceState        = 'idle';
  npc.raceRing.visible = false;
  setPortalsBlocked(false);
  removeHudSlot('race');
  npc.speed         = rr(0.5, 4);
  npc.nextDirChange = rr(2, 5);

  if (won) {
    const reward = calcCandyReward(getData(), npc.raceLevel, npc.raceSeries);
    addData(reward);
    showFlash(`Bien joué !  +${fmtNumber(reward)}`, true);
    triggerMonologue(MONOLOGUES.race_topo_complete);
    npc.raceLevel++;
    if (npc.raceLevel >= 6) { npc.raceLevel = 0; npc.raceSeries++; }
    const c = RACE_COLORS[npc.raceLevel];
    npc.ballMat.color.setHex(c.color);
    npc.ballMat.emissive.setHex(c.emissive);
    npc.ballLight.color.setHex(c.light);
    npc.raceMat.color.setHex(c.color);
  } else {
    showFlash('Raté !', false);
  }
}

// Per-frame update — called by npc.js for every wanderer NPC with this game.
export function update(npc, dt, playerPos) {
  if (npc.raceState !== 'racing') return;

  npc.raceTimer -= dt;
  npc.raceRing.position.set(
    npc.mesh.position.x,
    activeHeightFn(npc.mesh.position.x, npc.mesh.position.z) + 0.18,
    npc.mesh.position.z
  );

  const timerEl = document.getElementById('mg-race-timer');
  if (timerEl) timerEl.textContent = Math.max(0, npc.raceTimer).toFixed(1);

  const pdx    = playerPos.x - npc.mesh.position.x;
  const pdz    = playerPos.z - npc.mesh.position.z;
  const outside = Math.sqrt(pdx * pdx + pdz * pdz) > RACE_LEVELS[npc.raceLevel].radius;

  if (outside) {
    npc.raceGrace -= dt;
    // Clignotement rouge pendant la grâce
    npc.raceMat.opacity = Math.abs(Math.sin(npc.raceGrace * Math.PI / 0.18)) * 0.5 + 0.2;
    if (npc.raceGrace <= 0) _end(npc, false);
  } else {
    npc.raceGrace       = GRACE_PERIOD;
    npc.raceMat.opacity = 0.55;
    if (npc.raceTimer <= 0) _end(npc, true);
  }
}

// Called by level unload — disposes ring geometry and hides HUD.
export function dispose(npc) {
  if (!npc || !npc.raceRing) return;
  setPortalsBlocked(false);
  npc.raceRing.geometry.dispose();
  npc.raceRing.material.dispose();
  scene.remove(npc.raceRing);
  removeHudSlot('race');
  npc.raceRing = null;
}
