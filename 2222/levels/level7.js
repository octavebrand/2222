import * as THREE from 'three';
import { scene, terrainMesh_ } from '../world.js';
import { npcs, openDialogueRaw, closeDialogue } from '../npc.js';
import { lockDayTime, unlockDayTime, CYCLE } from '../sky.js';
import { upgrades } from '../idle.js';

const LOCK_T = 0.78 * CYCLE;

function H7() { return 0; }

export const atmosphere = {
  fogColor: 0x050508,
  fogNear:  14,
  fogFar:   48,
};

let _origTerrainMat = null;
let _npcEntry       = null;
const _objects      = [];
const _lights       = [];

function disposeObj(o) {
  if (o.geometry) o.geometry.dispose();
  if (o.material) [].concat(o.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
}

function buildDirector() {
  const g    = new THREE.Group();
  const dark = new THREE.MeshPhongMaterial({ color: 0x0A0A14 });
  const skin = new THREE.MeshPhongMaterial({ color: 0xCCB090 });
  const cap  = new THREE.MeshPhongMaterial({ color: 0xFF2288 });

  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.55, 6), dark.clone());
    leg.position.set(s * 0.12, 0.275, 0);
    g.add(leg);
  }
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.78, 0.24), dark.clone());
  torso.position.y = 0.84;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), skin);
  head.position.y = 1.36;
  g.add(head);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.22, 0.13, 8), cap);
  hat.position.y = 1.48;
  g.add(hat);
  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.52, 0.36),
    new THREE.MeshBasicMaterial({ color: 0xEEEEEE, side: THREE.DoubleSide })
  );
  flag.position.set(0.38, 1.22, 0);
  flag.rotation.y = -0.35;
  g.add(flag);

  g.position.set(0, 0, -5);
  g.rotation.y = Math.PI;
  scene.add(g);
  return g;
}

// ── MENU ──────────────────────────────────────────────────────────────────────
const _BTN = `
  background:rgba(255,34,136,.08);border:1px solid rgba(255,34,136,.4);
  color:rgba(255,34,136,.9);font:8px 'Courier New',monospace;
  letter-spacing:.5em;text-transform:uppercase;padding:10px 24px;
  cursor:pointer;border-radius:2px;width:100%;transition:opacity .2s;
`;
const _BTN_GREEN = _BTN.replace(/255,34,136/g, '80,200,80');
const _BTN_GHOST = `
  background:none;border:none;color:rgba(255,200,130,.3);
  font:7px 'Courier New',monospace;letter-spacing:.5em;
  text-transform:uppercase;padding:6px 16px;cursor:pointer;
`;

function _col(html) {
  return `<div style="display:flex;flex-direction:column;gap:9px;align-items:center;">${html}</div>`;
}
function _btn(id, style, label) {
  return `<button id="${id}" style="${style}">${label}</button>`;
}
function _sub(text) {
  return `<div style="font:200 15px/1.8 'Helvetica Neue',sans-serif;color:rgba(255,248,235,.7);
    letter-spacing:.04em;margin-bottom:14px;">${text}</div>`;
}

function _openMain() {
  openDialogueRaw('DIRECTEUR DE COURSE', `
    ${_sub('Que veux-tu faire ?')}
    ${_col(
      _btn('m-circuits',    _BTN,       'Circuits') +
      _btn('m-upgrades',   _BTN,       'Améliorations') +
      _btn('m-records',    _BTN,       'Records') +
      _btn('m-close',      _BTN_GHOST, 'Retour')
    )}
  `, null);

  document.getElementById('m-circuits').addEventListener('click', _openCircuits);
  document.getElementById('m-upgrades').addEventListener('click', _openUpgrades);
  document.getElementById('m-records').addEventListener('click',  _openRecords);
  document.getElementById('m-close').addEventListener('click',    closeDialogue);
}

function _openCircuits() {
  openDialogueRaw('DIRECTEUR DE COURSE', `
    ${_sub('Choisis un circuit.')}
    ${_col(
      _btn('c-neon',   _BTN,       '⬡ Circuit Neon') +
      _btn('c-forest', _BTN_GREEN, '⬡ Circuit Forêt') +
      _btn('c-back',   _BTN_GHOST, '← Retour')
    )}
  `, null);

  document.getElementById('c-neon').addEventListener('click', () => {
    closeDialogue();
    window._runnerCircuit = 0;
    window._loadLevel?.(7);
  });
  document.getElementById('c-forest').addEventListener('click', () => {
    closeDialogue();
    window._runnerCircuit = 1;
    window._loadLevel?.(7);
  });
  document.getElementById('c-back').addEventListener('click', _openMain);
}

function _openUpgrades() {
  const jumps   = 1 + (upgrades.extraJumps || 0);
  const glide   = upgrades.glide ? '<span style="color:#88ff88">Actif</span>' : '<span style="color:rgba(255,255,255,.3)">Non disponible</span>';
  const dashLvl = upgrades.dashCooldownLevel || 0;
  const dashCD  = (0.55 - dashLvl * 0.08).toFixed(2);

  openDialogueRaw('DIRECTEUR DE COURSE', `
    ${_sub('Tes capacités actuelles.')}
    <div style="font:300 13px/2.2 'Courier New',monospace;color:rgba(255,248,235,.8);
      letter-spacing:.05em;margin-bottom:16px;">
      <div>SAUTS &nbsp;&nbsp;&nbsp;&nbsp; <strong>${jumps}</strong></div>
      <div>PLANEUR &nbsp;&nbsp; ${glide}</div>
      <div>DASH CD &nbsp;&nbsp; <strong>${dashCD}s</strong></div>
    </div>
    ${_col(_btn('u-back', _BTN_GHOST, '← Retour'))}
  `, null);

  document.getElementById('u-back').addEventListener('click', _openMain);
}

function _openRecords() {
  const r0 = parseInt(localStorage.getItem('runner_record_0') || '0');
  const r1 = parseInt(localStorage.getItem('runner_record_1') || '0');

  function fmt(n) { return n > 0 ? `${n} tour${n > 1 ? 's' : ''}` : '—'; }

  openDialogueRaw('DIRECTEUR DE COURSE', `
    ${_sub('Tes meilleurs scores.')}
    <div style="font:300 12px/2.4 'Courier New',monospace;color:rgba(255,248,235,.8);
      letter-spacing:.06em;margin-bottom:16px;text-align:center;">
      <div style="color:rgba(255,34,136,.7)">CIRCUIT NEON</div>
      <div style="font-size:1.8em;color:#fff;letter-spacing:.02em">${fmt(r0)}</div>
      <div style="color:rgba(80,200,80,.7);margin-top:8px">CIRCUIT FORÊT</div>
      <div style="font-size:1.8em;color:#fff;letter-spacing:.02em">${fmt(r1)}</div>
    </div>
    ${_col(_btn('r-back', _BTN_GHOST, '← Retour'))}
  `, null);

  document.getElementById('r-back').addEventListener('click', _openMain);
}

// ── LOAD / UNLOAD ─────────────────────────────────────────────────────────────
export function load() {
  lockDayTime(LOCK_T);
  _origTerrainMat       = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 140),
    new THREE.MeshPhongMaterial({ color: 0x0C0C12, shininess: 6 })
  );
  floor.rotation.x = -Math.PI * 0.5;
  floor.position.y = -0.002;
  scene.add(floor);
  _objects.push(floor);

  for (let i = -5; i <= 5; i++) {
    const stripe = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, 5.5),
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xDDDDDD : 0x111111 })
    );
    stripe.rotation.x = -Math.PI * 0.5;
    stripe.position.set(i * 0.56, 0.001, 0);
    scene.add(stripe);
    _objects.push(stripe);
  }

  for (const [color, x] of [[0xFF2288, -14], [0x22CCFF, 0], [0xAA22FF, 14]]) {
    const pl = new THREE.PointLight(color, 2.4, 32);
    pl.position.set(x, 5.5, -4);
    scene.add(pl);
    _lights.push(pl);
  }

  const mesh = buildDirector();
  const npc = {
    mesh,
    name:      'DIRECTEUR DE COURSE',
    lines:     [],
    lineIndex: 0,
    visible:   true,
    customOpen: _openMain,
  };
  npcs.push(npc);
  _npcEntry = { mesh, npc };
}

export function unload() {
  unlockDayTime();
  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }

  _objects.forEach(o => { disposeObj(o); scene.remove(o); });
  _objects.length = 0;
  _lights.forEach(l => scene.remove(l));
  _lights.length = 0;

  if (_npcEntry) {
    _npcEntry.mesh.traverse(c => { if (c.isMesh) disposeObj(c); });
    scene.remove(_npcEntry.mesh);
    const i = npcs.indexOf(_npcEntry.npc);
    if (i >= 0) npcs.splice(i, 1);
    _npcEntry = null;
  }
}

export const heightFn = H7;
export function swapTrees() {}
