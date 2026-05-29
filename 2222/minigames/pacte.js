// Mini-jeu : Pacte — parier des candies sur l'un des 3 coffres (rouge/vert/bleu) en déchiffrant des indices.
import * as THREE from 'three';
import { scene, rr } from '../world.js';
import { activeHeightFn } from '../levelManager.js';
import { getTokens, addTokens, showFlash } from '../idle.js';
import { fmtNumber } from './index.js';
import { setPortalsBlocked } from '../portals.js';

// States: idle → betting → active
const CHEST_RADIUS = 2.8;
const CHEST_COLORS = [0xFF4444, 0x44FF88, 0x44AAFF];
const CHEST_NAMES  = ['rouge', 'vert', 'bleu'];
const MULTIS       = [3, 4, 5, 6];

function _multi(lvl) { return MULTIS[Math.min(lvl, MULTIS.length - 1)]; }

// ── INDICES ───────────────────────────────────────────────────────────────────
function _makeClues(treasureIdx) {
  const t  = CHEST_NAMES[treasureIdx];
  const ws = [0, 1, 2].filter(i => i !== treasureIdx).map(i => CHEST_NAMES[i]);
  const w  = ws[Math.floor(Math.random() * 2)];

  const truths = [
    `le ${t} est gardé par la fortune`,
    `seul le ${t} mérite ta confiance`,
    `le ${w} ne contient que du vide`,
    `méfie-toi du ${w}, il ment`,
  ];
  const lies = [
    `le ${w} est gardé par la fortune`,
    `seul le ${w} mérite ta confiance`,
    `le ${t} ne contient que du vide`,
    `méfie-toi du ${t}, il ment`,
  ];

  const truth = truths[Math.floor(Math.random() * truths.length)];
  const lie   = lies[Math.floor(Math.random() * lies.length)];
  return Math.random() < 0.5 ? [truth, lie] : [lie, truth];
}

// ── STATE ─────────────────────────────────────────────────────────────────────
let _chests      = [];
let _mise        = 0;
let _treasure    = -1;
let _btnHandlers = [];
let _dlg         = null;

export function init(npc) {
  npc.pacteState = 'idle';
  npc.pacteLevel = 0;
}

export function start(npc, playerPos, dialogueFns) {
  if (npc.pacteState !== 'idle') return;
  if (getTokens() < 1) { showFlash('pas assez de tokens…', false); return; }
  _dlg           = dialogueFns;
  npc.pacteState = 'betting';
  setPortalsBlocked(true);
  _showBetUI(npc, playerPos);
}

// ── MISE ──────────────────────────────────────────────────────────────────────
function _showBetUI(npc, playerPos) {
  const tokens   = getTokens();
  const multi    = _multi(npc.pacteLevel);
  const lastLine = npc.lines[(npc.lineIndex - 1) % npc.lines.length];
  const opts     = [
    Math.max(1, Math.floor(tokens * 0.10)),
    Math.max(1, Math.floor(tokens * 0.25)),
    Math.max(1, Math.floor(tokens * 0.50)),
  ];

  const btnStyle = `background:rgba(255,210,130,.08);color:rgba(255,248,235,.85);` +
    `border:1px solid rgba(255,210,130,.25);padding:9px 20px;cursor:pointer;` +
    `font:200 17px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em;` +
    `border-radius:1px;transition:background .2s`;

  _dlg.openRaw(npc.name,
    `<div style="margin-bottom:18px">${lastLine}</div>` +
    `<div style="opacity:.45;font-size:11px;letter-spacing:.1em;margin-bottom:12px">MISE · ×${multi}</div>` +
    `<div style="display:flex;gap:10px;justify-content:center">` +
    opts.map((v, i) => `<button id="pacte-btn-${i}" style="${btnStyle}">${fmtNumber(v)}</button>`).join('') +
    `</div>`,
    () => _cancelBet(npc)
  );

  setTimeout(() => {
    opts.forEach((v, i) => {
      const btn = document.getElementById(`pacte-btn-${i}`);
      if (!btn) return;
      const handler = () => {
        _mise = v;
        addTokens(-v);
        _cleanBtnHandlers();
        _spawnChests(npc, playerPos);
      };
      btn.addEventListener('click', handler);
      _btnHandlers.push({ btn, handler });
    });
  }, 50);
}

// ── COFFRES ───────────────────────────────────────────────────────────────────
function _spawnChests(npc, playerPos) {
  npc.pacteState = 'active';
  _treasure      = Math.floor(Math.random() * 3);

  const baseAng = Math.random() * Math.PI * 2;
  for (let i = 0; i < 3; i++) {
    const ang = baseAng + (i / 3) * Math.PI * 2;
    const r   = rr(14, 22);
    const cx  = Math.max(-60, Math.min(60, (playerPos?.x ?? 0) + Math.cos(ang) * r));
    const cz  = Math.max(-60, Math.min(60, (playerPos?.z ?? 0) + Math.sin(ang) * r));
    const cy  = activeHeightFn(cx, cz);
    const col = CHEST_COLORS[i];

    const group = new THREE.Group();
    group.position.set(cx, cy + 1.6, cz);

    // Orbe intérieure lumineuse
    const orbMat = new THREE.MeshPhongMaterial({ color: col, emissive: col, emissiveIntensity: 1.4 });
    const orb    = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), orbMat);
    group.add(orb);

    // Cage wireframe — octaèdre externe counter-rotatif
    const cageMat = new THREE.MeshBasicMaterial({ color: col, wireframe: true, transparent: true, opacity: 0.55 });
    const cage    = new THREE.Mesh(new THREE.OctahedronGeometry(0.72, 0), cageMat);
    group.add(cage);

    // Anneau horizontal à mi-hauteur de la cage
    const bandGeo = new THREE.TorusGeometry(0.68, 0.025, 6, 28);
    const band    = new THREE.Mesh(bandGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45 }));
    band.rotation.x = Math.PI / 2;
    group.add(band);

    scene.add(group);

    const light = new THREE.PointLight(col, 2.0, 14);
    light.position.set(cx, cy + 3.2, cz);
    scene.add(light);

    _chests.push({ cx, cz, group, orb, cage, band, light,
      orbSpeed:  rr(0.5, 1.0),
      cageSpeed: rr(0.3, 0.7),
      phase:     Math.random() * Math.PI * 2,
    });
  }

  const [c1, c2] = _makeClues(_treasure);
  _dlg.openRaw(npc.name,
    `<div style="margin-bottom:12px">"${c1}"</div>` +
    `<div>"${c2}"</div>`,
    () => _cancelActive(npc)
  );
}

// ── UPDATE ────────────────────────────────────────────────────────────────────
export function update(npc, dt, playerPos) {
  if (npc.pacteState !== 'active') return;

  const now = performance.now() / 1000;
  for (const c of _chests) {
    // Orbe tourne dans un sens
    c.orb.rotation.y  += dt * c.orbSpeed;
    c.orb.rotation.z  += dt * c.orbSpeed * 0.5;
    // Cage tourne en sens inverse
    c.cage.rotation.y -= dt * c.cageSpeed;
    c.cage.rotation.x += dt * c.cageSpeed * 0.4;
    // Anneau tourne lentement
    c.band.rotation.z += dt * 0.3;
    // Bob vertical du groupe entier
    c.group.position.y = c.group.position.y + Math.sin(now * 1.2 + c.phase) * dt * 0.4
      - Math.sin((now - dt) * 1.2 + c.phase) * dt * 0.4;
  }

  for (let i = 0; i < _chests.length; i++) {
    const c  = _chests[i];
    const dx = playerPos.x - c.cx;
    const dz = playerPos.z - c.cz;
    if (Math.sqrt(dx * dx + dz * dz) < CHEST_RADIUS) {
      _openChest(npc, i);
      return;
    }
  }
}

// ── RÉSULTAT ──────────────────────────────────────────────────────────────────
function _openChest(npc, finalIdx) {
  const multi = _multi(npc.pacteLevel);
  const won   = finalIdx === _treasure;

  _end(npc);
  _dlg.close();

  if (won) {
    const gain = _mise * multi;
    addTokens(gain);
    showFlash(`pacte honoré !  +${fmtNumber(gain)}`, true);
    npc.pacteLevel++;
  } else {
    showFlash(`pacte rompu…  -${fmtNumber(_mise)}`, false);
  }
}

// ── CANCEL ────────────────────────────────────────────────────────────────────
function _cancelBet(npc) {
  if (npc.pacteState !== 'betting') return;
  _cleanBtnHandlers();
  setPortalsBlocked(false);
  npc.pacteState = 'idle';
}

function _cancelActive(npc) {
  if (npc.pacteState !== 'active') return;
  addTokens(_mise);
  showFlash('pacte annulé', false);
  _end(npc);
}

// ── CLEANUP ───────────────────────────────────────────────────────────────────
function _clearChests() {
  for (const c of _chests) {
    c.orb.geometry.dispose();  c.orb.material.dispose();
    c.cage.geometry.dispose(); c.cage.material.dispose();
    c.band.geometry.dispose(); c.band.material.dispose();
    scene.remove(c.group);
    scene.remove(c.light);
  }
  _chests = [];
}

function _cleanBtnHandlers() {
  for (const { btn, handler } of _btnHandlers) btn.removeEventListener('click', handler);
  _btnHandlers = [];
}

function _end(npc) {
  npc.pacteState = 'idle';
  _clearChests();
  _cleanBtnHandlers();
  setPortalsBlocked(false);
}

export function dispose(npc) {
  if (!npc || npc.pacteState === 'idle') return;
  if (npc.pacteState === 'active') addTokens(_mise);
  _end(npc);
  if (_dlg) { _dlg.close(); _dlg = null; }
}
