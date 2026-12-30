import * as THREE from 'three';
import { scene } from './world.js';
import { liquidFocal } from './levels/antennaLook.js';
import { npcs } from './npc.js';
import { getGauge, getGaugeMax } from './idle.js';
import { enterVeillee, isVeilleeMode, TOWER_DEFS, tryBuyTower, getSignal, towerLabel,
         getVeilleeRank, waveCount, routeCount, hasSeenEnemy, ENEMY_DEFS,
         getZone, ZONES, isChallengeRank, getFragments, getBestStars, isBranchUnlocked, tryUnlockBranch,
         BRANCH_PRICE, ABILITY_DEFS, ABILITY_MAX_LEVEL, abilityStats, getAbilityLevel,
         abilityUpgradePrice, tryUpgradeAbility, getSlots, nextSlotPrice, tryBuySlot,
         getLoadout, toggleEquip, getBestWave, starGoal } from './minigames/veillee/index.js';
import { VEILLEE } from './dialogues.js';
import { playHoverClick, playValidateClick } from './audio/sfx.js';
import { openTransmissionScreen, isTransmissionScreenOpen } from './transmissionScreen.js';
import { openObservatory, isObservatoryOpen, isObservatoryUnlocked, takeObservatoryArrival } from './observatory.js';
import { OBSERVATOIRE } from './dialogues.js';

// ── 3D ───────────────────────────────────────────────────────────────────────
// Son dessin est dans levels/antennaLook.js (l'antenne liquide). Ici : le PNJ, la visée et le faisceau, les menus.
let _group  = null; // vide : porte la position et le dialogue
let _npc    = null;
let _time   = 0;

export function makeAntenna(x, z) {
  _group = new THREE.Group();
  _group.position.set(x, 0, z);
  scene.add(_group);

  _npc = {
    mesh:       _group,
    name:       'antenne',
    lines:      [''],
    lineIndex:  0,
    type:       'immobile',
    // Le pied s'évase hors partie (antennaLook.js uSkirt).
    get hitR() { return isVeilleeMode() ? 3.6 : 5; },
    // Pendant la Veillée, rester sous 7,55 : au-delà, E toucherait aussi les tourelles (anneau à 10,75, portée 3,2).
    get talkR() { return isVeilleeMode() ? 7.5 : 10; },
    visible:    true,
    gameModule: null, raceState: null, fogState: null, pacteState: null,
  };
  _npc.onDialogueEnd = () => {};
  // En mode Veillée, l'antenne ouvre son propre second menu (Tourelles, etc.)
  // plutôt que le menu normal — cf isVeilleeMode() dans minigames/veillee/.
  _npc.customOpen    = () => { isVeilleeMode() ? _openVeilleeOverlay() : _openOverlay(); };
  npcs.push(_npc);
  return _npc;
}

export function removeAntenna() {
  if (!_group) return;
  scene.remove(_group);
  _group = null;
  if (_beam) {
    scene.remove(_beam, _ret);
    for (const m of [_beam, _ret]) { m.geometry.dispose(); m.material.dispose(); }
    _beam = _ret = null;
  }
  _aimPos = null;
  const i = npcs.indexOf(_npc);
  if (i >= 0) npcs.splice(i, 1);
  _npc = null;
  _closeOverlay();
}

// ── OBSERVATOIRE : VISÉE ET FAISCEAU ──────────────────────────────────────────
// pos : position monde de l'astre visé (suivie à chaque image), ou null pour le balayage.
// Le faisceau : des points qui montent du foyer vers l'astre ; une impulsion dorée redescend
// à chaque réponse (takeObservatoryArrival).
const BEAM_N = 48;
let _aimPos = null, _beam = null, _ret = null, _retT = 1, _beamT = 0;
const _v = new THREE.Vector3(), _focal = new THREE.Vector3();
const HEAD_Y = 8.6; // hauteur du pivot (antennaLook.js)
export const antennaDir = new THREE.Vector3(.1, .67, .74).normalize(); // direction voulue, lissée par updateLiquid
const _bd = new THREE.Object3D();
export function setAntennaAim(pos) { _aimPos = pos; }

function _updateBeam(dt) {
  if (!_aimPos) { if (_beam) _beam.visible = _ret.visible = false; return; }
  if (!_beam) {
    _beam = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4),
      new THREE.MeshBasicMaterial({ color: 0xAAEEFF, transparent: true, opacity: 0.75, fog: false, depthWrite: false }), BEAM_N);
    _beam.frustumCulled = false;
    _ret = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xFFD66B, fog: false }));
    scene.add(_beam, _ret);
  }
  _beam.visible = true;
  liquidFocal(_focal);
  _beamT += dt;
  for (let i = 0; i < BEAM_N; i++) {
    const t = (i / BEAM_N + _beamT * 0.05) % 1;
    _bd.position.lerpVectors(_focal, _aimPos, t);
    _bd.scale.setScalar(0.12 + t * 1.1);
    _bd.updateMatrix();
    _beam.setMatrixAt(i, _bd.matrix);
  }
  _beam.instanceMatrix.needsUpdate = true;
  if (takeObservatoryArrival()) _retT = 0;
  _ret.visible = _retT < 1;
  if (_ret.visible) {
    _retT = Math.min(1, _retT + dt / 2.5);
    _ret.position.lerpVectors(_aimPos, _focal, _retT);
    _ret.scale.setScalar(2.4 - _retT * 2);
  }
}

// Balayage lent du ciel, ou suivi de l'astre visé par l'Observatoire — appelée depuis levelAntenna.js.
export function animateAntenna(dt) {
  if (!_group) return;
  _time += dt;
  if (_aimPos) {
    _v.copy(_group.position); _v.y += HEAD_Y; _v.subVectors(_aimPos, _v).normalize();
    _v.y = Math.max(_v.y, 0.36); // plus bas, la couronne toucherait le sol
  } else {
    // Au repos : face concave vers le point d'arrivée (+Z), balancée de part et d'autre.
    const a = Math.sin(_time * 0.09) * 0.55 + 0.12;
    _v.set(Math.sin(a) * 0.8, 0.72, Math.cos(a) * 0.8);
  }
  antennaDir.copy(_v).normalize();
  _updateBeam(dt);
}

// ── OVERLAY ──────────────────────────────────────────────────────────────────
let _overlayEl = null;

function _buildOverlay() {
  if (_overlayEl) return;

  const style = document.createElement('style');
  style.textContent = `
    #antenna-overlay {
      position: fixed; inset: 0; z-index: 80;
      display: none;
      align-items: center; justify-content: center;
      background: rgba(0,0,0,0.72);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      font-family: 'Courier New', Courier, monospace;
      color: rgba(170,238,255,0.88);
    }
    #antenna-panel {
      width: 460px; max-width: 92vw;
      text-align: center;
    }
    #antenna-head { display: flex; justify-content: center; margin-bottom: 10px; }
    #antenna-title {
      font-size: 15px; letter-spacing: .55em;
      text-transform: uppercase;
      color: rgba(170,238,255,0.95);
      margin-bottom: 6px;
    }
    #antenna-sub {
      font-size: 10px; letter-spacing: .3em;
      color: rgba(170,238,255,0.35);
      margin-bottom: 32px;
    }
    #antenna-gauge-label {
      font-size: 10px; letter-spacing: .3em;
      color: rgba(170,238,255,0.4);
      margin-bottom: 10px;
      text-transform: uppercase;
    }
    #antenna-gauge-pct {
      font-size: 30px; letter-spacing: .08em;
      color: rgba(170,238,255,0.92);
      text-shadow: 0 0 22px rgba(102,224,255,0.35);
      margin-bottom: 14px;
    }
    #antenna-gauge-wrap {
      height: 20px;
      max-width: 380px;
      background: rgba(170,238,255,0.08);
      border: 1px solid rgba(170,238,255,0.18);
      border-radius: 10px;
      margin: 0 auto 40px;
      overflow: hidden;
    }
    #antenna-gauge-fill {
      height: 100%;
      background: linear-gradient(90deg, rgba(90,170,220,0.55), rgba(170,238,255,0.9));
      box-shadow: 0 0 16px rgba(120,220,255,0.55);
      border-radius: 10px;
      transition: width .3s ease;
    }
    #antenna-grid {
      display: grid; grid-template-columns: 136px 136px;
      gap: 14px; justify-content: center;
      margin-bottom: 10px;
    }
    .a-card {
      width: 136px; height: 150px;
      background: rgba(170,238,255,0.06);
      border: 1px solid rgba(170,238,255,0.15);
      border-radius: 4px;
      display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 12px;
      cursor: pointer;
      transition: border-color .2s, transform .15s;
      user-select: none;
    }
    .a-card:not(.a-card--disabled):hover { transform: scale(1.04); }
    .a-card--disabled { opacity: 0.32; cursor: default; }
    #antenna-obs-lock { font-size: 9px; letter-spacing: .12em; color: rgba(170,238,255,0.45); margin-bottom: 10px; min-height: 12px; }
    body.font-press #antenna-obs-lock { font-size: 7px !important; }
    .a-card-label {
      font-size: 10px; letter-spacing: .14em;
      text-transform: uppercase;
      color: rgba(170,238,255,0.8);
      padding: 0 8px;
      text-align: center;
    }
    .au-row {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 12px 14px; margin-bottom: 6px;
      background: rgba(170,238,255,0.05);
      border: 1px solid rgba(170,238,255,0.14);
      border-radius: 4px;
      cursor: pointer;
      transition: border-color .2s, background .2s, opacity .2s;
    }
    .au-row:hover { border-color: rgba(170,238,255,0.5); background: rgba(170,238,255,0.1); }
    .au-row--disabled { opacity: 0.4; cursor: default; }
    .au-row--disabled:hover { border-color: rgba(170,238,255,0.14); background: rgba(170,238,255,0.05); }
    .au-row--maxed { cursor: default; }
    .au-main { display: flex; flex-direction: column; gap: 4px; }
    .au-name   { font-size: 11px; letter-spacing: .08em; color: rgba(170,238,255,0.85); }
    .au-effect { font-size: 9px;  letter-spacing: .04em; color: rgba(170,238,255,0.45); }
    .au-price  { font-size: 10px; letter-spacing: .05em; color: rgba(170,238,255,0.6); white-space: nowrap; }
    body.font-press .au-row  { font-size: 8px !important; }
    #antenna-close {
      font-size: 9px; letter-spacing: .5em;
      color: rgba(170,238,255,0.2);
      cursor: pointer;
      text-transform: uppercase;
      margin-top: 28px;
      display: block;
    }
    #antenna-close:hover { color: rgba(170,238,255,0.5); }

    body.font-press #antenna-title    { font-size: 12px !important; letter-spacing: .4em !important; }
    body.font-press #antenna-sub      { font-size: 8px !important; }
    body.font-press #antenna-gauge-label { font-size: 8px !important; }
    body.font-press #antenna-gauge-pct   { font-size: 18px !important; }
    body.font-press .a-card-label     { font-size: 8px !important; }
    body.font-press #antenna-close    { font-size: 8px !important; }
  `;
  document.head.appendChild(style);

  _overlayEl = document.createElement('div');
  _overlayEl.id = 'antenna-overlay';
  _overlayEl.innerHTML = `
    <div id="antenna-panel">
      <div id="antenna-head">
        <svg width="38" height="38" viewBox="0 0 32 32" fill="none">
          <path d="M16 28 L16 10" stroke="rgba(170,238,255,0.6)" stroke-width="1.3" stroke-linecap="round"/>
          <path d="M9 14 Q16 4 23 14" stroke="rgba(170,238,255,0.85)" stroke-width="1.3" fill="none" stroke-linecap="round"/>
          <circle cx="16" cy="8" r="1.6" fill="rgba(170,238,255,0.9)"/>
        </svg>
      </div>
      <div id="antenna-title">Antenne</div>
      <div id="antenna-sub">Sonde 7 · liaison active</div>

      <div id="antenna-gauge-label">Jauge de signal</div>
      <div id="antenna-gauge-pct">0%</div>
      <div id="antenna-gauge-wrap"><div id="antenna-gauge-fill"></div></div>

      <div id="antenna-grid">
        <div class="a-card" id="antenna-card-tx">
          <svg width="56" height="56" viewBox="0 0 44 44" fill="none">
            <circle cx="22" cy="31" r="2.3" fill="rgba(170,238,255,0.9)"/>
            <path d="M17.1 26.1 A7 7 0 0 1 26.9 26.1"    stroke="rgba(170,238,255,0.85)" stroke-width="1.5" fill="none" stroke-linecap="round"/>
            <path d="M12.8 21.8 A13 13 0 0 1 31.2 21.8"  stroke="rgba(170,238,255,0.55)" stroke-width="1.4" fill="none" stroke-linecap="round"/>
            <path d="M8.6 17.6 A19 19 0 0 1 35.4 17.6"   stroke="rgba(170,238,255,0.3)"  stroke-width="1.3" fill="none" stroke-linecap="round"/>
          </svg>
          <div class="a-card-label">Transmission</div>
        </div>
        <div class="a-card" id="antenna-card-obs">
          <svg width="56" height="56" viewBox="0 0 44 44" fill="none">
            <circle cx="22" cy="22" r="15" stroke="rgba(170,238,255,0.3)" stroke-width="1.2"/>
            <circle cx="22" cy="22" r="8" stroke="rgba(170,238,255,0.55)" stroke-width="1.3"/>
            <circle cx="22" cy="22" r="2.3" fill="rgba(170,238,255,0.9)"/>
            <circle cx="31" cy="15" r="2.6" fill="#FFD66B"/>
            <path d="M22 22 L31 15" stroke="rgba(170,238,255,0.7)" stroke-width="1.2" stroke-dasharray="1.5 2.5"/>
          </svg>
          <div class="a-card-label">${OBSERVATOIRE.card}</div>
        </div>
      </div>
      <div id="antenna-obs-lock"></div>

      <span id="antenna-close">· fermer ·</span>
    </div>
  `;
  document.body.appendChild(_overlayEl);

  document.getElementById('antenna-card-tx').addEventListener('click', () => {
    _closeOverlay();
    openTransmissionScreen(_openOverlay); // "retour" rouvre le menu de l'antenne
  });
  document.getElementById('antenna-card-obs').addEventListener('click', () => {
    if (!isObservatoryUnlocked()) return;
    _closeOverlay();
    openObservatory(_openOverlay);
  });
  document.getElementById('antenna-close').addEventListener('click', _closeOverlay);

  // Hover sur la carte et le lien fermer : un seul listener délégué.
  let lastHoverEl = null;
  const HOVER_SEL = '.a-card:not(.a-card--disabled), #antenna-close';
  _overlayEl.addEventListener('mouseover', e => {
    const el = e.target.closest(HOVER_SEL);
    if (el && el !== lastHoverEl) playHoverClick();
    lastHoverEl = el;
  });
  _overlayEl.addEventListener('mouseleave', () => { lastHoverEl = null; });
  _overlayEl.addEventListener('click', e => {
    if (e.target.closest(HOVER_SEL)) playValidateClick();
  });
}

function _formatPrice(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }

// ── TOURELLES — achat, à poser ensuite sur un nœud de la plaza (touche E) ─────
// Les tourelles se paient en SIGNAL, la monnaie interne à la partie — jamais en
// data : un joueur fortuné ne doit pas pouvoir acheter sa victoire.
function _addTowerRow(list, def) {
  const afford = getSignal() >= def.price;
  const row = document.createElement('div');
  row.className = 'au-row' + (!afford ? ' au-row--disabled' : '');
  row.innerHTML = `
    <div class="au-main">
      <span class="au-name">${towerLabel(def)}</span>
      <span class="au-effect">${VEILLEE.towerRole[def.id]}</span>
    </div>
    <span class="au-price">${_formatPrice(def.price)}</span>
  `;
  if (afford) {
    row.addEventListener('click', () => {
      if (!tryBuyTower(def)) return;
      _closeVeilleeOverlay();
    });
  }
  list.appendChild(row);
}

function _openTowers() {
  const list = document.getElementById('veillee-towers-list');
  list.innerHTML = '';
  TOWER_DEFS.forEach(def => _addTowerRow(list, def));
  document.getElementById('veillee-grid').style.display    = 'none';
  document.getElementById('veillee-towers').style.display  = 'block';
}

function _closeTowers() {
  document.getElementById('veillee-towers').style.display = 'none';
  document.getElementById('veillee-grid').style.display    = 'grid';
}

// ── CASE ENNEMIS — pour le novice : chaque type resté opaque tant qu'il n'a
// jamais été vu en vague réelle (cf defs.js/markEnemySeen, index.js au spawn).
// L'icône reprend la forme et la couleur réelles (cf defs.js/ENEMY_DEFS), en
// silhouette 2D — pas un aperçu 3D, mais assez pour associer forme et danger.
const _ENEMY_ICON_SHAPES = {
  tetra:   '<polygon points="22,6 38,34 6,34"/>',
  dodeca:  '<polygon points="22,4 38,13 38,31 22,40 6,31 6,13"/>',
  sphere:  '<circle cx="22" cy="22" r="18"/>',
  icosa:   '<polygon points="14,4 30,4 40,14 40,30 30,40 14,40 4,30 4,14"/>',
  octa:    '<polygon points="22,4 40,22 22,40 4,22"/>',
  diamond: '<polygon points="22,11 40,22 22,33 4,22"/>',
};
const _ENEMY_LOCK_ICON =
  '<svg width="40" height="40" viewBox="0 0 44 44" fill="none" stroke="rgba(170,238,255,0.25)" stroke-width="1.2">' +
  '<circle cx="22" cy="22" r="16" stroke-dasharray="3 3"/></svg>';

function _enemyIcon(def) {
  const hex = '#' + def.color.toString(16).padStart(6, '0');
  const shape = _ENEMY_ICON_SHAPES[def.shape] ?? _ENEMY_ICON_SHAPES.sphere;
  return `<svg width="40" height="40" viewBox="0 0 44 44" fill="${hex}" fill-opacity="0.82" stroke="${hex}" stroke-width="1">${shape}</svg>`;
}

function _addEnemyRow(list, type, def) {
  const seen = hasSeenEnemy(type);
  const row = document.createElement('div');
  row.className = 'au-row au-row--maxed' + (!seen ? ' au-row--disabled' : '');
  row.innerHTML = `
    <div class="au-main au-main--row">
      ${seen ? _enemyIcon(def) : _ENEMY_LOCK_ICON}
      <div class="au-icon-wrap">
        <span class="au-name">${seen ? VEILLEE.enemyLabel[type] : VEILLEE.enemyLocked}</span>
        <span class="au-effect">${seen ? VEILLEE.enemyDesc[type] : VEILLEE.enemyLockedSub}</span>
      </div>
    </div>
  `;
  list.appendChild(row);
}

function _openEnemies() {
  const list = document.getElementById('veillee-enemies-list');
  list.innerHTML = '';
  Object.entries(ENEMY_DEFS).forEach(([type, def]) => _addEnemyRow(list, type, def));
  document.getElementById('veillee-grid').style.display    = 'none';
  document.getElementById('veillee-enemies').style.display = 'block';
}

function _closeEnemies() {
  document.getElementById('veillee-enemies').style.display = 'none';
  document.getElementById('veillee-grid').style.display    = 'grid';
}

// ── MENU VEILLÉE — second menu antenne, affiché à la place du menu normal
// tant que le mode Veillée est actif (cf isVeilleeMode(), minigames/veillee/).
// C'est ici, et pas dans le menu normal, que vivent les items propres à la
// défense de l'antenne — Tourelles et Ennemis pour l'instant.
let _veilleeOverlayEl = null;

function _buildVeilleeOverlay() {
  if (_veilleeOverlayEl) return;
  const style = document.createElement('style');
  style.textContent = `
    #veillee-overlay {
      position: fixed; inset: 0; display: none; z-index: 50;
      background: rgba(0,0,0,0.72); backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      align-items: center; justify-content: center;
      font-family: 'Courier New', monospace; color: rgba(170,238,255,0.88);
    }
    #veillee-panel { text-align: center; }
    #veillee-title { font-size: 15px; letter-spacing: .3em; text-transform: uppercase; margin-bottom: 4px; }
    #veillee-sub   { font-size: 9px; letter-spacing: .15em; color: rgba(170,238,255,0.35); margin-bottom: 26px; }
    #veillee-grid  { display: grid; grid-template-columns: repeat(2, 140px); gap: 10px; margin: 0 auto 8px; }
    #veillee-towers, #veillee-enemies { display: none; }
    #veillee-towers-list, #veillee-enemies-list {
      max-width: 380px; max-height: 320px; overflow-y: auto;
      margin: 0 auto 18px; text-align: left;
    }
    /* Rangées « Ennemis » : icône + texte côte à côte, plutôt que le texte
       seul empilé de .au-main par défaut (tourelles, améliorations). */
    .au-main--row  { flex-direction: row !important; align-items: center; gap: 12px; }
    .au-icon-wrap  { display: flex; flex-direction: column; gap: 4px; text-align: left; }
    #veillee-towers-back, #veillee-enemies-back, #veillee-close {
      font-size: 9px; letter-spacing: .5em; color: rgba(170,238,255,0.2);
      cursor: pointer; text-transform: uppercase; display: block;
    }
    #veillee-towers-back:hover, #veillee-enemies-back:hover, #veillee-close:hover { color: rgba(170,238,255,0.5); }
    #veillee-close { margin-top: 28px; }
    body.font-press #veillee-title { font-size: 12px !important; letter-spacing: .4em !important; }
    body.font-press #veillee-sub   { font-size: 8px !important; }
    body.font-press .a-card-label  { font-size: 8px !important; }
    body.font-press .au-row        { font-size: 8px !important; }
    body.font-press #veillee-towers-back, body.font-press #veillee-enemies-back,
    body.font-press #veillee-close { font-size: 8px !important; }
  `;
  document.head.appendChild(style);

  _veilleeOverlayEl = document.createElement('div');
  _veilleeOverlayEl.id = 'veillee-overlay';
  _veilleeOverlayEl.innerHTML = `
    <div id="veillee-panel">
      <div id="veillee-title">${VEILLEE.menuTitle}</div>
      <div id="veillee-sub"></div>

      <div id="veillee-grid">
        <div class="a-card" id="veillee-card-towers">
          <svg width="52" height="52" viewBox="0 0 44 44" fill="none">
            <path d="M22 6 L22 30" stroke="rgba(170,238,255,0.75)" stroke-width="1.3"/>
            <path d="M14 14 L30 14" stroke="rgba(170,238,255,0.55)" stroke-width="1.2"/>
            <path d="M17 20 L27 20" stroke="rgba(170,238,255,0.4)" stroke-width="1.1"/>
            <path d="M14 34 L30 34 L27 30 L17 30 Z" stroke="rgba(170,238,255,0.7)" stroke-width="1.2"/>
          </svg>
          <div class="a-card-label">Tourelles</div>
        </div>
        <div class="a-card" id="veillee-card-enemies">
          <svg width="52" height="52" viewBox="0 0 44 44" fill="none">
            <polygon points="22,9 34,30 10,30" stroke="rgba(170,238,255,0.75)" stroke-width="1.3"/>
            <circle cx="22" cy="24" r="2.6" fill="rgba(170,238,255,0.6)"/>
            <path d="M22 9 L22 4" stroke="rgba(170,238,255,0.4)" stroke-width="1.1"/>
          </svg>
          <div class="a-card-label">Ennemis</div>
        </div>
      </div>

      <div id="veillee-towers">
        <div id="veillee-towers-list"></div>
        <span id="veillee-towers-back">← retour</span>
      </div>

      <div id="veillee-enemies">
        <div id="veillee-enemies-list"></div>
        <span id="veillee-enemies-back">← retour</span>
      </div>

      <span id="veillee-close">· fermer ·</span>
    </div>
  `;
  document.body.appendChild(_veilleeOverlayEl);

  document.getElementById('veillee-card-towers').addEventListener('click', _openTowers);
  document.getElementById('veillee-towers-back').addEventListener('click', _closeTowers);
  document.getElementById('veillee-card-enemies').addEventListener('click', _openEnemies);
  document.getElementById('veillee-enemies-back').addEventListener('click', _closeEnemies);
  document.getElementById('veillee-close').addEventListener('click', _closeVeilleeOverlay);

  let lastHoverEl = null;
  const HOVER_SEL = '.a-card:not(.a-card--disabled), ' +
    '.au-row:not(.au-row--disabled):not(.au-row--maxed), ' +
    '#veillee-towers-back, #veillee-enemies-back, #veillee-close';
  _veilleeOverlayEl.addEventListener('mouseover', e => {
    const el = e.target.closest(HOVER_SEL);
    if (el && el !== lastHoverEl) playHoverClick();
    lastHoverEl = el;
  });
  _veilleeOverlayEl.addEventListener('mouseleave', () => { lastHoverEl = null; });
  _veilleeOverlayEl.addEventListener('click', e => {
    if (e.target.closest(HOVER_SEL)) playValidateClick();
  });
}

function _openVeilleeOverlay() {
  if (_veilleeOverlayEl?.style.display === 'flex') { _closeVeilleeOverlay(); return; }
  _buildVeilleeOverlay();
  document.getElementById('veillee-sub').textContent = VEILLEE.menuSubtitle(getSignal());
  _closeTowers();  // toujours rouvrir sur la grille, pas sur un panneau resté ouvert
  _closeEnemies();
  _veilleeOverlayEl.style.display = 'flex';
}

function _closeVeilleeOverlay() {
  if (_veilleeOverlayEl) _veilleeOverlayEl.style.display = 'none';
}

// ── SÉLECTION DE RANG — s'intercale entre le clic sur la carte Veillée du
// menu normal et enterVeillee() : rejouer un rang déjà tenu (entraînement,
// aucun effet sur la progression — cf index.js/_endParty) ou attaquer le
// suivant, jamais tenté. Réutilise .au-row (déjà chargée par _buildOverlay).
let _rankSelectEl = null;

// Éclat de cristal à deux facettes — l'icône des Fragments (bouton « voies »,
// solde). Couleur portée par le CSS pour pouvoir passer du cyan terne à l'or.
const _FRAG_ICON = `<svg class="vr-frag-icon" viewBox="0 0 12 16" aria-hidden="true">
  <path d="M6 0 L11 5 L8 16 L6 16 Z"/><path d="M6 0 L6 16 L3 16 L1 5 Z" opacity="0.6"/></svg>`;

function _buildRankSelectOverlay() {
  if (_rankSelectEl) return;
  const style = document.createElement('style');
  style.textContent = `
    #veillee-rank-overlay {
      position: fixed; inset: 0; display: none; z-index: 50;
      background: rgba(0,0,0,0.72); backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      align-items: center; justify-content: center;
      font-family: 'Courier New', monospace; color: rgba(170,238,255,0.88);
    }
    #veillee-rank-panel { text-align: center; }
    #veillee-rank-title { font-size: 15px; letter-spacing: .3em; text-transform: uppercase; margin-bottom: 4px; }
    #veillee-rank-sub   { font-size: 9px; letter-spacing: .15em; color: rgba(170,238,255,0.35); margin-bottom: 22px; }
    /* Une colonne = une zone visuelle (cf minigames/veillee/defs.js ZONES) —
       chaque colonne ne liste que les rangs déjà atteints dans cette zone. */
    #veillee-rank-list  {
      display: flex; gap: 20px; align-items: flex-start; justify-content: center;
      max-width: 900px; margin: 0 auto 18px; text-align: left;
    }
    .vr-col {
      flex: 1 1 0; min-width: 230px; max-width: 290px;
      max-height: 58vh; overflow-y: auto;
      border-top: 1px solid var(--vr-col-color, rgba(170,238,255,0.3));
      padding-top: 10px;
    }
    .vr-col-head {
      font-size: 9px; letter-spacing: .3em; text-transform: uppercase;
      color: var(--vr-col-color, rgba(170,238,255,0.6));
      text-align: center; margin-bottom: 10px;
    }
    /* Colonnes plus étroites que la liste d'origine : l'étiquette (« déjà
       tenu · rejouer ») passe sous le libellé plutôt qu'à côté, pour ne
       jamais se faire couper. */
    .vr-col .au-row { flex-direction: column; align-items: flex-start; gap: 6px; }
    .vr-row--next .au-name { color: rgba(255,217,138,0.9); }
    /* Épreuve (dernier rang d'une zone) : pas de libellé, juste une teinte à
       part — choix du joueur, la difficulté se découvre en jouant. */
    .vr-row--challenge { border-left: 3px solid #FF7B6B; }
    .vr-row--challenge .au-name { color: #FF9A8C; }
    .vr-tag { font-size: 8px; letter-spacing: .1em; text-transform: uppercase; white-space: nowrap; }
    .vr-tag--replay { color: rgba(170,238,255,0.4); }
    .vr-tag--next   { color: rgba(255,217,138,0.75); }
    .vr-goal { display: block; margin-top: 5px; font-size: 8px; letter-spacing: .06em; color: rgba(170,238,255,0.4); white-space: normal; }
    body.font-press .vr-goal { font-size: 8px !important; }
    #veillee-rank-close {
      font-size: 9px; letter-spacing: .5em; color: rgba(170,238,255,0.2);
      cursor: pointer; text-transform: uppercase; display: block;
    }
    #veillee-rank-close:hover { color: rgba(170,238,255,0.5); }
    /* Solde de Fragments et accès aux Voies — méta-progression, cf defs.js. */
    #vr-fragments {
      display: flex; align-items: center; justify-content: center; gap: 6px;
      font-size: 10px; letter-spacing: .2em; color: rgba(255,217,138,0.8); margin: -12px 0 18px;
    }
    #vr-fragments .vr-frag-icon { width: 9px; height: 12px; }
    #vr-fragments .vr-frag-icon path { fill: rgba(255,217,138,0.85); }
    .vr-stars { color: rgba(255,217,138,0.85); letter-spacing: .15em; }
    .vr-frag-icon { width: 12px; height: 16px; flex: none; }
    .vr-frag-icon path { fill: rgba(170,238,255,0.35); }
    #vr-menu-btns { display: flex; gap: 12px; justify-content: center; margin-bottom: 18px; }
    .vr-menu-btn {
      display: inline-flex; align-items: center; gap: 10px;
      padding: 10px 30px;
      font-size: 10px; letter-spacing: .3em; text-transform: uppercase; cursor: pointer;
      color: rgba(170,238,255,0.55);
      background: rgba(170,238,255,0.04); border: 1px solid rgba(170,238,255,0.2); border-radius: 4px;
    }
    /* De quoi acheter quelque chose : le bouton passe à l'or et respire — seul
       élément du menu qui bouge, c'est lui qui doit donner envie de cliquer. */
    .vr-menu-btn.vr-can-buy {
      color: #FFD98A;
      background: rgba(255,200,90,0.14); border-color: rgba(255,210,120,0.75);
      animation: vr-glow 1.8s ease-in-out infinite;
    }
    .vr-menu-btn.vr-can-buy .vr-frag-icon path { fill: #FFD27A; }
    @keyframes vr-glow {
      0%, 100% { box-shadow: 0 0 6px rgba(255,200,90,0.25); }
      50%      { box-shadow: 0 0 18px rgba(255,200,90,0.6); }
    }
    #vr-branches-view { display: none; }
    #vr-branches-list {
      display: flex; flex-wrap: wrap; gap: 16px; justify-content: center;
      max-width: 980px; margin: 0 auto 18px; text-align: left;
    }
    #vr-branches-list .vr-col { min-width: 170px; max-width: 190px; }
    .vr-buy   { font-size: 8px; letter-spacing: .1em; text-transform: uppercase; color: rgba(255,217,138,0.8); }
    .vr-owned { font-size: 8px; letter-spacing: .1em; text-transform: uppercase; color: rgba(170,238,255,0.55); }
    .vr-row--owned { cursor: default; border-color: rgba(170,238,255,0.35); }
    #vr-branches-back, #vr-abilities-back {
      font-size: 9px; letter-spacing: .5em; color: rgba(170,238,255,0.3);
      cursor: pointer; text-transform: uppercase; display: block; margin-bottom: 10px;
    }
    #vr-branches-back:hover, #vr-abilities-back:hover { color: rgba(170,238,255,0.6); }
    #vr-abilities-view { display: none; }
    #vr-slots {
      display: flex; gap: 14px; justify-content: center; align-items: center;
      font-size: 10px; letter-spacing: .15em; color: rgba(170,238,255,0.6); margin-bottom: 14px;
    }
    #vr-abilities-list { width: 580px; max-width: 92vw; margin: 0 auto 18px; text-align: left; }
    .vr-ab-row { cursor: default; border-left: 3px solid var(--vr-col-color); }
    .vr-ab-row:hover { background: rgba(170,238,255,0.05); border-color: rgba(170,238,255,0.14); border-left-color: var(--vr-col-color); }
    .vr-ab-row--locked { opacity: .7; }
    .vr-ab-name  { color: var(--vr-col-color); }
    .vr-ab-lvl   { font-size: 9px; color: rgba(170,238,255,0.5); margin-left: 6px; }
    .vr-ab-stats { color: rgba(170,238,255,0.62); }
    .vr-ab-actions { display: flex; flex-direction: column; gap: 6px; align-items: flex-end; flex: none; }
    .vr-ab-btn {
      font-size: 8px; letter-spacing: .1em; text-transform: uppercase; white-space: nowrap;
      padding: 5px 10px; border-radius: 3px; cursor: pointer;
      color: rgba(255,217,138,0.9); border: 1px solid rgba(255,217,138,0.4); background: rgba(255,217,138,0.06);
    }
    .vr-ab-btn:hover { background: rgba(255,217,138,0.16); }
    .vr-ab-btn--on  { color: rgba(170,238,255,0.9); border-color: rgba(170,238,255,0.5); background: rgba(170,238,255,0.08); }
    .vr-ab-btn--on:hover { background: rgba(170,238,255,0.16); }
    .vr-ab-btn--off, .vr-ab-btn--off:hover {
      color: rgba(170,238,255,0.3); border-color: rgba(170,238,255,0.12); background: none; cursor: default;
    }
    body.font-press #vr-fragments, body.font-press .vr-menu-btn, body.font-press #vr-slots { font-size: 8px !important; }
    body.font-press .vr-ab-btn, body.font-press .vr-ab-lvl { font-size: 8px !important; }
    body.font-press #vr-branches-back, body.font-press #vr-abilities-back { font-size: 8px !important; }
    body.font-press #veillee-rank-title { font-size: 12px !important; letter-spacing: .4em !important; }
    body.font-press #veillee-rank-sub   { font-size: 8px !important; }
    body.font-press #veillee-rank-close { font-size: 8px !important; }
  `;
  document.head.appendChild(style);

  _rankSelectEl = document.createElement('div');
  _rankSelectEl.id = 'veillee-rank-overlay';
  _rankSelectEl.innerHTML = `
    <div id="veillee-rank-panel">
      <div id="veillee-rank-title">${VEILLEE.menuTitle}</div>
      <div id="veillee-rank-sub">${VEILLEE.rankMenuSub}</div>
      <div id="vr-fragments"></div>
      <div id="vr-ranks-view">
        <div id="veillee-rank-list"></div>
        <div id="vr-menu-btns">
          <span id="vr-open-branches" class="vr-menu-btn">${_FRAG_ICON}<span>${VEILLEE.cardBranches}</span></span>
          <span id="vr-open-abilities" class="vr-menu-btn">${_FRAG_ICON}<span>${VEILLEE.cardAbilities}</span></span>
        </div>
      </div>
      <div id="vr-branches-view">
        <div id="vr-branches-list"></div>
        <span id="vr-branches-back">${VEILLEE.back}</span>
      </div>
      <div id="vr-abilities-view">
        <div id="vr-slots"></div>
        <div id="vr-abilities-list"></div>
        <span id="vr-abilities-back">${VEILLEE.back}</span>
      </div>
      <span id="veillee-rank-close">· fermer ·</span>
    </div>
  `;
  document.body.appendChild(_rankSelectEl);

  document.getElementById('veillee-rank-close').addEventListener('click', _closeRankSelect);
  document.getElementById('vr-open-branches').addEventListener('click', () => _showRankView('branches'));
  document.getElementById('vr-open-abilities').addEventListener('click', () => _showRankView('abilities'));
  document.getElementById('vr-branches-back').addEventListener('click', () => _showRankView('ranks'));
  document.getElementById('vr-abilities-back').addEventListener('click', () => _showRankView('ranks'));

  let lastHoverEl = null;
  const HOVER_SEL = '.au-row:not(.au-row--disabled):not(.vr-row--owned):not(.vr-ab-row), #veillee-rank-close, ' +
                    '.vr-menu-btn, #vr-branches-back, #vr-abilities-back, .vr-ab-btn:not(.vr-ab-btn--off)';
  _rankSelectEl.addEventListener('mouseover', e => {
    const el = e.target.closest(HOVER_SEL);
    if (el && el !== lastHoverEl) playHoverClick();
    lastHoverEl = el;
  });
  _rankSelectEl.addEventListener('mouseleave', () => { lastHoverEl = null; });
  _rankSelectEl.addEventListener('click', e => {
    if (e.target.closest(HOVER_SEL)) playValidateClick();
  });
}

// Sous chaque rang : ce qu'il reste à faire dessus. Rang jamais gagné → la
// vague la plus loin atteinte (le « presque »), sinon l'objectif de l'étoile
// suivante avec le nombre de PV qu'on peut perdre. Rien quand les 3 étoiles y sont.
function _rankGoalLine(rank) {
  const best = getBestStars(rank);
  if (best === 0) {
    const w = getBestWave(rank);
    return w ? `<span class="vr-goal">${VEILLEE.rankBestWave(w, waveCount(rank))}</span>` : '';
  }
  const g = starGoal(rank, best);
  return g ? `<span class="vr-goal">${VEILLEE.rankGoal(g.stars, g.maxLoss)}</span>` : '';
}

function _addRankRow(col, rank, isNext) {
  const row = document.createElement('div');
  row.className = 'au-row' + (isNext ? ' vr-row--next' : '') + (isChallengeRank(rank) ? ' vr-row--challenge' : '');
  row.innerHTML = `
    <div class="au-main">
      <span class="au-name">${VEILLEE.rankLabel(rank)}</span>
      <span class="au-effect">${VEILLEE.rankPreview(waveCount(rank), routeCount(rank))}</span>
    </div>
    <span class="vr-tag ${isNext ? 'vr-tag--next' : 'vr-tag--replay'}">${isNext ? VEILLEE.rankNext : VEILLEE.rankReplay}${
      getBestStars(rank) ? ` · <span class="vr-stars">${VEILLEE.rankStars(getBestStars(rank))}</span>` : ''}</span>
    ${_rankGoalLine(rank)}
  `;
  row.addEventListener('click', () => {
    _closeRankSelect();
    enterVeillee(rank); // arme le rappel "espace pour commencer" dans le monde
  });
  col.appendChild(row);
}

// Une colonne par zone (ZONES, ordonnées par maxRank croissant), teintée de
// sa couleur de seam — seuls les rangs déjà atteints (<= frontier) y figurent,
// donc une zone pas encore ouverte ne produit simplement pas de colonne.
function _addRankColumn(list, zone, lower, upper, frontier) {
  const col = document.createElement('div');
  col.className = 'vr-col';
  col.style.setProperty('--vr-col-color', '#' + zone.seam.toString(16).padStart(6, '0'));
  const head = document.createElement('div');
  head.className = 'vr-col-head';
  head.textContent = zone.name;
  col.appendChild(head);
  for (let r = lower; r <= upper; r++) _addRankRow(col, r, r === frontier);
  list.appendChild(col);
}

function _openRankSelect() {
  _buildRankSelectOverlay();
  const list = document.getElementById('veillee-rank-list');
  list.innerHTML = '';
  const frontier = getVeilleeRank();
  let lower = 1;
  ZONES.forEach(zone => {
    const upper = Math.min(zone.maxRank, frontier);
    if (lower <= frontier) _addRankColumn(list, zone, lower, upper, frontier);
    lower = zone.maxRank + 1;
  });
  _showRankView('ranks');
  _rankSelectEl.style.display = 'flex';
}

// Rouvre le menu de la Veillée depuis l'écran de fin de partie (bouton Menu).
export function openObservatoryMenu() { _openRankSelect(); }

function _closeRankSelect() {
  if (_rankSelectEl) _rankSelectEl.style.display = 'none';
}

// Bascule entre la liste des rangs, les voies et les capacités — le même
// panneau, pour que les achats restent à un clic du choix de rang.
// view : 'ranks' | 'branches' | 'abilities'
function _showRankView(view) {
  document.getElementById('vr-ranks-view').style.display     = view === 'ranks'     ? 'block' : 'none';
  document.getElementById('vr-branches-view').style.display  = view === 'branches'  ? 'block' : 'none';
  document.getElementById('vr-abilities-view').style.display = view === 'abilities' ? 'block' : 'none';
  document.getElementById('veillee-rank-sub').textContent =
    { ranks: VEILLEE.rankMenuSub, branches: VEILLEE.branchesSub, abilities: VEILLEE.abilitiesSub }[view];
  if (view === 'branches')  _renderBranches();
  if (view === 'abilities') _renderAbilities();
  _refreshFragments();
}

function _refreshFragments() {
  const n = getFragments();
  document.getElementById('vr-fragments').innerHTML = `${_FRAG_ICON}<span>${VEILLEE.fragments(n)}</span>`;
  // Doré seulement si un achat est vraiment possible : briller avec 1 Fragment
  // pour trouver ensuite toutes les voies grisées serait une fausse promesse.
  const canBuyBranch  = n >= BRANCH_PRICE && TOWER_DEFS.some(d => d.branches.some(b => !isBranchUnlocked(d.id, b)));
  const slotPrice     = nextSlotPrice();
  const canBuyAbility = ABILITY_DEFS.some(d => { const p = abilityUpgradePrice(d.id); return p !== null && n >= p; })
                     || (slotPrice !== null && n >= slotPrice);
  document.getElementById('vr-open-branches').classList.toggle('vr-can-buy', canBuyBranch);
  document.getElementById('vr-open-abilities').classList.toggle('vr-can-buy', canBuyAbility);
}

// Une ligne par capacité : niveau, effet, chiffres du niveau courant (ceux du
// niveau 1 en aperçu tant qu'elle est verrouillée), achat/amélioration, et
// l'équipement dans le loadout — l'ordre d'équipement donne la touche.
function _renderAbilities() {
  const n        = getFragments();
  const loadout  = getLoadout();
  const slots    = getSlots();
  const slotCost = nextSlotPrice();
  document.getElementById('vr-slots').innerHTML =
    `<span>${VEILLEE.abilitySlots(loadout.length, slots)}</span>` +
    (slotCost === null ? '' :
      `<span id="vr-buy-slot" class="vr-ab-btn${n < slotCost ? ' vr-ab-btn--off' : ''}">${VEILLEE.abilityBuySlot(slotCost)}</span>`);
  document.getElementById('vr-buy-slot')?.addEventListener('click', () => { if (tryBuySlot()) _refreshAbilities(); });

  const list = document.getElementById('vr-abilities-list');
  list.innerHTML = '';
  ABILITY_DEFS.forEach(def => {
    const lvl   = getAbilityLevel(def.id);
    const price = abilityUpgradePrice(def.id);
    const st    = abilityStats(def, Math.max(1, lvl));
    const slot  = loadout.indexOf(def.id);
    const buyText = price === null ? VEILLEE.abilityMaxed
                  : lvl === 0      ? VEILLEE.abilityUnlock(price)
                  :                  VEILLEE.abilityUpgrade(price);
    const full      = slot < 0 && loadout.length >= slots;
    const equipText = slot >= 0 ? VEILLEE.abilityEquipped(slot + 1) : full ? VEILLEE.abilityNoSlot : VEILLEE.abilityEquip;
    const row = document.createElement('div');
    row.className = 'au-row vr-ab-row' + (lvl === 0 ? ' vr-ab-row--locked' : '');
    row.style.setProperty('--vr-col-color', '#' + def.color.toString(16).padStart(6, '0'));
    row.innerHTML = `
      <div class="au-main">
        <span class="au-name"><span class="vr-ab-name">${VEILLEE.abilityLabel[def.id]}</span>${
          lvl ? `<span class="vr-ab-lvl">${VEILLEE.abilityLevel(lvl, ABILITY_MAX_LEVEL)}</span>` : ''}</span>
        <span class="au-effect">${VEILLEE.abilityDesc[def.id]}</span>
        <span class="au-effect vr-ab-stats">${VEILLEE.abilityStats[def.id](st)} · ${VEILLEE.abilityCooldown(def.cooldown)}</span>
      </div>
      <div class="vr-ab-actions">
        <span class="vr-ab-btn vr-ab-buy${price === null || n < price ? ' vr-ab-btn--off' : ''}">${buyText}</span>
        ${lvl ? `<span class="vr-ab-btn vr-ab-equip${slot >= 0 ? ' vr-ab-btn--on' : full ? ' vr-ab-btn--off' : ''}">${equipText}</span>` : ''}
      </div>
    `;
    row.querySelector('.vr-ab-buy').addEventListener('click', () => { if (tryUpgradeAbility(def.id)) _refreshAbilities(); });
    row.querySelector('.vr-ab-equip')?.addEventListener('click', () => { if (toggleEquip(def.id)) _refreshAbilities(); });
    list.appendChild(row);
  });
}

function _refreshAbilities() {
  _renderAbilities();
  _refreshFragments();
}

// Une colonne par tourelle, teintée de sa couleur — chaque voie : débloquée,
// ou achetable (grisée si les Fragments manquent).
function _renderBranches() {
  const list = document.getElementById('vr-branches-list');
  list.innerHTML = '';
  TOWER_DEFS.forEach(def => {
    const col = document.createElement('div');
    col.className = 'vr-col';
    col.style.setProperty('--vr-col-color', '#' + def.color.toString(16).padStart(6, '0'));
    const head = document.createElement('div');
    head.className = 'vr-col-head';
    head.textContent = towerLabel(def);
    col.appendChild(head);
    def.branches.forEach(branch => {
      const owned = isBranchUnlocked(def.id, branch);
      const row   = document.createElement('div');
      row.className = 'au-row' + (owned ? ' vr-row--owned' : getFragments() < BRANCH_PRICE ? ' au-row--disabled' : '');
      row.innerHTML = `
        <div class="au-main">
          <span class="au-name">${VEILLEE.branchLabel[branch]}</span>
          <span class="au-effect">${VEILLEE.branchEffect[branch]}</span>
        </div>
        <span class="${owned ? 'vr-owned' : 'vr-buy'}">${owned ? VEILLEE.branchOwned : VEILLEE.branchBuy(BRANCH_PRICE)}</span>
      `;
      if (!owned) row.addEventListener('click', () => {
        if (tryUnlockBranch(def.id, branch)) { _renderBranches(); _refreshFragments(); }
      });
      col.appendChild(row);
    });
    list.appendChild(col);
  });
}



function _refreshOverlay() {
  const pct = Math.min(100, (getGauge() / getGaugeMax()) * 100);
  // Jauge — portée par la Veillée dans le monde (une stèle par transmission envoyée),
  // le menu n'a donc plus besoin de dupliquer le compte "x/10".
  document.getElementById('antenna-gauge-pct').textContent  = `${pct.toFixed(0)}%`;
  document.getElementById('antenna-gauge-fill').style.width = `${pct.toFixed(1)}%`;
  // Grisé tant qu'on n'a pas rencontré le mécano (retour de la board, 30/10).
  const open = isObservatoryUnlocked();
  document.getElementById('antenna-card-obs').classList.toggle('a-card--disabled', !open);
  document.getElementById('antenna-obs-lock').textContent = open ? '' : OBSERVATOIRE.cardLocked;
}

function _openOverlay() {
  if (_overlayEl?.style.display === 'flex') { _closeOverlay(); return; }
  _buildOverlay();
  _refreshOverlay();
  _overlayEl.style.display = 'flex';
}

function _closeOverlay() {
  if (_overlayEl) _overlayEl.style.display = 'none';
}

// Utilisé par levelAntenna.js pour mettre la vague en pause pendant qu'on
// consulte le menu (cf CLAUDE.md — pas de simulation qui tourne dans le dos).
export function isAntennaOverlayOpen() {
  return _overlayEl?.style.display === 'flex' || _veilleeOverlayEl?.style.display === 'flex' ||
         _rankSelectEl?.style.display === 'flex' || isTransmissionScreenOpen() || isObservatoryOpen();
}
