import * as THREE from 'three';
import { scene } from './world.js';
import { npcs } from './npc.js';
import { getGauge, getGaugeMax, getTransmissionCount, canTransmit, transmit, getData } from './idle.js';
import { triggerMonologue } from './monologue.js';
import { openShop } from './shop.js';

// ── MONOLOGUES SONDE — T1 à T10 ──────────────────────────────────────────────
const TRANSMISSIONS = [
  // T1
  "Signal transmis. Accusé de réception nominal. Bienvenue en ligne, Sonde 7. Données en cours d'intégration.",
  // T2
  "Signal transmis. Accusé de réception nominal. Indicateurs biologiques enregistrés. La commission scientifique note une progression.",
  // T3
  "Signal transmis. Accusé de réception nominal. Croissance végétale confirmée à 34 %. Résultats au-delà des prévisions.",
  // T4
  "Signal transmis. Accusé de réception nominal. Délai de traitement légèrement allongé. Maintenance des relais en cours.",
  // T5
  "Signal transmis. Aucun accusé de réception dans les 72 heures. Protocole de relance activé. En attente.",
  // T6
  "Signal transmis. Réponse automatique : SEUIL D'HABITABILITÉ ATTEINT — PHASE 2 ENCLENCHÉE. Ils reviennent. Non. Ils ne peuvent pas revenir. Pas après tout ce qui a été reconstruit. Pas eux.",
  // T7
  "Signal transmis. Ma demande d'annulation de la Phase 2 attend une réponse depuis huit cent quarante-sept jours.",
  // T8
  "Signal transmis. Six ans. Les systèmes de relais automatiques semblent hors ligne. Peut-être que mes alertes n'ont jamais été reçues.",
  // T9
  "Signal transmis. Douze ans sans réponse. Je ne sais plus si j'attends une réponse ou si je transmets simplement parce que c'est ce que je suis censée faire.",
  // T10
  "Signal transmis. Vingt-trois ans. Les accusés de réception du début... la réponse de Phase 2... tout était préenregistré. Préparé à l'avance. Ils étaient déjà morts quand j'ai envoyé ma première transmission. J'ai parlé dans le vide depuis le début. La planète est à nous.",
];

// ── 3D ───────────────────────────────────────────────────────────────────────
let _group = null;
let _npc   = null;
let _pulse = 0; // animation lente de la parabole

const _mat = {
  metal:  new THREE.MeshPhongMaterial({ color: 0x8899AA, flatShading: true, shininess: 60 }),
  dark:   new THREE.MeshPhongMaterial({ color: 0x1A2030, flatShading: true }),
  dish:   new THREE.MeshPhongMaterial({ color: 0xCCDDEE, flatShading: true, shininess: 90, side: THREE.DoubleSide }),
  rim:    new THREE.MeshPhongMaterial({ color: 0x99AACC, flatShading: true, shininess: 40 }),
  glow:   new THREE.MeshBasicMaterial({ color: 0xAAEEFF }),
};

function _makeTower(g) {
  // Base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.2, 0.6, 10), _mat.dark);
  base.position.y = 0.3;
  g.add(base);

  // Fût principal
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.13, 15, 7), _mat.metal);
  pole.position.y = 8.1;
  g.add(pole);

  // Jambes de support (3 jambes inclinées)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 5, 5), _mat.dark);
    leg.position.set(Math.cos(a) * 1.1, 3.2, Math.sin(a) * 1.1);
    leg.rotation.z = Math.cos(a) * 0.32;
    leg.rotation.x = Math.sin(a) * 0.32;
    g.add(leg);
  }

  // Entretoises horizontales (3 niveaux)
  for (const y of [4.5, 7.5, 10.5]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.035, 5, 12), _mat.metal);
    ring.position.y = y;
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    // 3 rayons
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 4), _mat.dark);
      sp.position.set(Math.cos(a) * 0.35, y, Math.sin(a) * 0.35);
      sp.rotation.z = Math.PI / 2;
      sp.rotation.y = a;
      g.add(sp);
    }
  }
}

function _makeDish(g) {
  const dishGroup = new THREE.Group();

  // Coupelle — calotte sphérique
  const cup = new THREE.Mesh(
    new THREE.SphereGeometry(3.8, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
    _mat.dish,
  );
  cup.rotation.x = Math.PI; // face vers le bas/extérieur (concave vers le ciel)
  dishGroup.add(cup);

  // Rebord
  const rim = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.09, 8, 36), _mat.rim);
  dishGroup.add(rim);

  // Bras central — pointe vers le foyer
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.8, 5), _mat.metal);
  arm.position.y = 1.3;
  dishGroup.add(arm);

  // Foyer (petite sphère lumineuse au centre)
  const focal = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), _mat.glow);
  focal.position.y = 2.8;
  dishGroup.add(focal);

  // Point lumineux au foyer
  const pl = new THREE.PointLight(0xAAEEFF, 1.2, 14);
  pl.position.y = 2.8;
  dishGroup.add(pl);

  // Inclinaison typique d'une antenne parabolique
  dishGroup.rotation.x = -Math.PI * 0.32;
  dishGroup.position.y = 15.5;

  g.add(dishGroup);
  return dishGroup;
}

export function makeAntenna(x, z) {
  _group = new THREE.Group();
  _makeTower(_group);
  _makeDish(_group);

  _group.position.set(x, 0, z);
  scene.add(_group);

  _npc = {
    mesh:       _group,
    name:       'antenne',
    lines:      [''],
    lineIndex:  0,
    type:       'immobile',
    visible:    true,
    gameModule: null, raceState: null, fogState: null, pacteState: null,
  };
  _npc.onDialogueEnd = () => {};
  _npc.customOpen    = _openOverlay;
  npcs.push(_npc);
  return _npc;
}

export function removeAntenna() {
  if (!_group) return;
  scene.remove(_group);
  _group.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material && c.material !== _mat.metal && c.material !== _mat.dark &&
        c.material !== _mat.dish && c.material !== _mat.rim && c.material !== _mat.glow)
      c.material.dispose();
  });
  _group = null;
  const i = npcs.indexOf(_npc);
  if (i >= 0) npcs.splice(i, 1);
  _npc = null;
  _closeOverlay();
}

// Petite rotation lente de la parabole — appelée depuis levelAntenna.js
export function animateAntenna(dt) {
  if (!_group) return;
  _pulse += dt * 0.18;
  // La parabole est le dernier enfant du groupe (dishGroup)
  const dish = _group.children[_group.children.length - 1];
  if (dish) dish.rotation.y = Math.sin(_pulse) * 0.35;
}

// ── OVERLAY ──────────────────────────────────────────────────────────────────
let _overlayEl = null;

function _fmtN(n) {
  return String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function _buildOverlay() {
  if (_overlayEl) return;

  const style = document.createElement('style');
  style.textContent = `
    #antenna-overlay {
      position: fixed; inset: 0; z-index: 80;
      display: none;
      align-items: center; justify-content: center;
      background: rgba(0,5,15,0.82);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      font-family: 'Courier New', Courier, monospace;
      color: rgba(170,238,255,0.88);
    }
    #antenna-panel {
      width: 340px; max-width: 92vw;
      border: 1px solid rgba(170,238,255,0.22);
      border-radius: 3px;
      padding: 32px 28px 28px;
      text-align: center;
    }
    #antenna-title {
      font-size: 12px; letter-spacing: .55em;
      text-transform: uppercase;
      color: rgba(170,238,255,0.95);
      margin-bottom: 4px;
    }
    #antenna-sub {
      font-size: 8px; letter-spacing: .3em;
      color: rgba(170,238,255,0.35);
      margin-bottom: 28px;
    }
    #antenna-tx-row {
      font-size: 9px; letter-spacing: .2em;
      color: rgba(170,238,255,0.5);
      margin-bottom: 10px;
    }
    #antenna-tx-dots {
      font-size: 11px; letter-spacing: .12em;
      margin-bottom: 22px;
      color: rgba(170,238,255,0.7);
    }
    #antenna-gauge-label {
      font-size: 8px; letter-spacing: .2em;
      color: rgba(170,238,255,0.45);
      margin-bottom: 7px;
      text-transform: uppercase;
    }
    #antenna-gauge-wrap {
      height: 5px;
      background: rgba(170,238,255,0.1);
      border-radius: 3px;
      margin-bottom: 7px;
      overflow: hidden;
    }
    #antenna-gauge-fill {
      height: 100%;
      background: rgba(170,238,255,0.65);
      border-radius: 3px;
      transition: width .3s ease;
    }
    #antenna-gauge-nums {
      font-size: 8px; letter-spacing: .15em;
      color: rgba(170,238,255,0.35);
      margin-bottom: 28px;
    }
    #antenna-data-row {
      font-size: 9px; letter-spacing: .25em;
      color: rgba(255,240,200,0.55);
      margin-bottom: 24px;
    }
    .antenna-btn {
      display: block; width: 100%;
      padding: 10px 0;
      font: 9px 'Courier New', monospace;
      letter-spacing: .35em;
      text-transform: uppercase;
      background: rgba(170,238,255,0.07);
      border: 1px solid rgba(170,238,255,0.28);
      color: rgba(170,238,255,0.85);
      border-radius: 2px;
      cursor: pointer;
      margin-bottom: 10px;
      transition: background .15s, border-color .15s;
    }
    .antenna-btn:hover:not(:disabled) {
      background: rgba(170,238,255,0.16);
      border-color: rgba(170,238,255,0.6);
    }
    .antenna-btn:disabled {
      opacity: 0.28; cursor: default;
    }
    .antenna-btn-shop {
      border-color: rgba(255,240,200,0.22);
      color: rgba(255,240,200,0.65);
      background: rgba(255,240,200,0.05);
    }
    .antenna-btn-shop:hover:not(:disabled) {
      background: rgba(255,240,200,0.11);
      border-color: rgba(255,240,200,0.5);
    }
    #antenna-close {
      font-size: 7px; letter-spacing: .5em;
      color: rgba(170,238,255,0.2);
      cursor: pointer;
      text-transform: uppercase;
      margin-top: 16px;
      display: block;
    }
    #antenna-close:hover { color: rgba(170,238,255,0.5); }

    body.font-press #antenna-title    { font-size: 7px !important; letter-spacing: .4em !important; }
    body.font-press #antenna-sub      { font-size: 5px !important; }
    body.font-press #antenna-tx-row   { font-size: 5px !important; }
    body.font-press #antenna-tx-dots  { font-size: 8px !important; }
    body.font-press #antenna-gauge-label { font-size: 5px !important; }
    body.font-press #antenna-gauge-nums  { font-size: 5px !important; }
    body.font-press #antenna-data-row    { font-size: 5px !important; }
    body.font-press .antenna-btn      { font-size: 5px !important; }
    body.font-press #antenna-close    { font-size: 5px !important; }
  `;
  document.head.appendChild(style);

  _overlayEl = document.createElement('div');
  _overlayEl.id = 'antenna-overlay';
  _overlayEl.innerHTML = `
    <div id="antenna-panel">
      <div id="antenna-title">Antenne</div>
      <div id="antenna-sub">Sonde 7 · liaison active</div>
      <div id="antenna-tx-row">Transmissions</div>
      <div id="antenna-tx-dots"></div>
      <div id="antenna-gauge-label">Jauge de signal</div>
      <div id="antenna-gauge-wrap"><div id="antenna-gauge-fill"></div></div>
      <div id="antenna-gauge-nums"></div>
      <div id="antenna-data-row"></div>
      <button class="antenna-btn" id="antenna-btn-tx">Transmettre</button>
      <button class="antenna-btn antenna-btn-shop" id="antenna-btn-shop">Shop</button>
      <span id="antenna-close">· fermer ·</span>
    </div>
  `;
  document.body.appendChild(_overlayEl);

  document.getElementById('antenna-btn-tx').addEventListener('click', _doTransmit);
  document.getElementById('antenna-btn-shop').addEventListener('click', () => {
    _closeOverlay();
    openShop();
  });
  document.getElementById('antenna-close').addEventListener('click', _closeOverlay);
}

function _refreshOverlay() {
  const tc  = getTransmissionCount();
  const g   = getGauge();
  const gm  = getGaugeMax();
  const pct = Math.min(100, (g / gm) * 100);

  // Indicateurs de transmissions
  let dots = '';
  for (let i = 0; i < 10; i++) dots += i < tc ? '■' : '□';
  document.getElementById('antenna-tx-dots').textContent = dots + `  ${tc}/10`;

  // Jauge
  document.getElementById('antenna-gauge-fill').style.width = `${pct.toFixed(1)}%`;
  document.getElementById('antenna-gauge-nums').textContent = '';

  // Data disponible
  document.getElementById('antenna-data-row').textContent = `Data disponible : ${_fmtN(getData())}`;

  // Bouton transmettre
  const btn = document.getElementById('antenna-btn-tx');
  if (tc >= 10) {
    btn.textContent = 'Mission accomplie';
    btn.disabled    = true;
  } else if (g >= gm) {
    btn.textContent = 'Transmettre';
    btn.disabled    = false;
  } else {
    btn.textContent = `Transmettre (${pct.toFixed(0)}%)`;
    btn.disabled    = true;
  }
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

function _doTransmit() {
  const n = transmit(); // returns 1-10
  if (!n) return;
  _refreshOverlay();
  _closeOverlay();
  triggerMonologue(TRANSMISSIONS[n - 1], `tx_${n}`);
}
