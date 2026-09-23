import * as THREE from 'three';
import { scene, setGroupWireframe } from './world.js';
import { npcs } from './npc.js';
import { getGauge, getGaugeMax, getTransmissionCount, canTransmit, transmit, getSonarCollected,
         getData, getUpgradePrice, buyUpgrade, upgrades } from './idle.js';
import { triggerMonologue } from './monologue.js';
import { openShop } from './shop.js';
import { enterVeillee, isVeilleeMode, TOWER_DEFS, tryBuyTower, getSignal, towerLabel,
         getVeilleeRank, waveCount, routeCount, hasSeenEnemy, ENEMY_DEFS,
         getZone, ZONES } from './minigames/veillee/index.js';
import { ANTENNA_TRANSMISSIONS as TRANSMISSIONS, VEILLEE } from './dialogues.js';
import { playHoverClick, playValidateClick } from './audio/sfx.js';

// ── 3D ───────────────────────────────────────────────────────────────────────
// Grand radiotélescope classique : socle en gradins, parabole inclinée, foyer
// suspendu au-dessus par des câbles convergents (cf. photo de référence) plutôt
// que le mât-treillis + petites paraboles relais de la version précédente.
let _group          = null;
let _npc            = null;
let _pulse          = 0; // balancement lent de la parabole
let _time           = 0; // horloge locale — balises

let _dishGroup      = null;
let _tierGroup      = null; // anneaux de palier — enfant de _dishGroup, reconstruit à chaque achat
let _beacons        = []; // [{ mat, phase, speed }]
let _emissionPulses = []; // [{ mesh, from, to, t, speed }] — le signal qui monte vers le foyer

const PEDESTAL_TOP_Y = 2.1;
const DISH_MOUNT_Y   = 7.8;

const _mat = {
  metal: new THREE.MeshPhongMaterial({ color: 0x9AACC0, flatShading: true, shininess: 60 }),
  dark:  new THREE.MeshPhongMaterial({ color: 0x28324A, flatShading: true, shininess: 20 }),
  dish:  new THREE.MeshPhongMaterial({ color: 0xCCDDEE, flatShading: true, shininess: 90, side: THREE.DoubleSide }),
  rim:   new THREE.MeshPhongMaterial({ color: 0x99AACC, flatShading: true, shininess: 40 }),
  glow:  new THREE.MeshBasicMaterial({ color: 0xAAEEFF }),
  panel: new THREE.MeshBasicMaterial({ color: 0x66E0FF }),
  beam:  new THREE.MeshBasicMaterial({ color: 0xAEF3FF, transparent: true, opacity: 0.8 }),
};

// Segment orienté entre deux points (trépied, treillis du dos de la parabole…)
function _strut(parent, p0, p1, r0, r1, material) {
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const len = dir.length();
  const m   = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, 5), material);
  m.position.copy(p0).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  parent.add(m);
  return m;
}

function _addBeacon(parent, x, y, z, color, speed) {
  const m    = new THREE.MeshPhongMaterial({ color: 0x1A0A0A, emissive: color, emissiveIntensity: 0.6, flatShading: true });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), m);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  _beacons.push({ mat: m, phase: _beacons.length * 1.7, speed });
}

// ── SOCLE EN GRADINS ───────────────────────────────────────────────────────────
function _makeBase(g) {
  const TIERS = [
    { r: 3.7,  h: 0.55 },
    { r: 3.05, h: 0.5  },
    { r: 2.45, h: 0.5  },
    { r: 1.9,  h: 0.55 },
  ];
  let y = 0;
  TIERS.forEach((t, i) => {
    const tier = new THREE.Mesh(new THREE.CylinderGeometry(t.r, t.r, t.h, 16), i % 2 === 0 ? _mat.dark : _mat.metal);
    tier.position.y = y + t.h / 2;
    g.add(tier);
    y += t.h;
  });

  const ringGlow = new THREE.Mesh(new THREE.TorusGeometry(TIERS[0].r + 0.05, 0.055, 6, 40), _mat.panel);
  ringGlow.rotation.x = Math.PI / 2;
  ringGlow.position.y = 0.03;
  g.add(ringGlow);

  // Pods techniques autour du pied, hublot tourné vers l'extérieur
  for (let i = 0; i < 4; i++) {
    const a   = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const pod = new THREE.Group();
    pod.position.set(Math.cos(a) * 2.4, 1.05, Math.sin(a) * 2.4);
    pod.rotation.y = Math.PI / 2 - a;

    pod.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.7, 0.4), _mat.dark));
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.15), _mat.panel);
    win.position.set(0, 0.06, 0.21);
    pod.add(win);

    g.add(pod);
  }

  const baseLight = new THREE.PointLight(0x66D4FF, 2.2, 20);
  baseLight.position.y = 0.6;
  g.add(baseLight);

  _addBeacon(g, TIERS[0].r - 0.1, 0.5, 0, 0xFF2222, 2.2);
}

// ── TRÉPIED DE SOUTIEN ─────────────────────────────────────────────────────────
function _makeSupport(g) {
  for (let i = 0; i < 3; i++) {
    const a  = (i / 3) * Math.PI * 2;
    const p0 = new THREE.Vector3(Math.cos(a) * 1.7, PEDESTAL_TOP_Y, Math.sin(a) * 1.7);
    const p1 = new THREE.Vector3(0, DISH_MOUNT_Y, 0);
    _strut(g, p0, p1, 0.17, 0.10, _mat.metal);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.06, 6, 20), _mat.metal);
  ring.position.y = PEDESTAL_TOP_Y;
  ring.rotation.x = Math.PI / 2;
  g.add(ring);

  _addBeacon(g, -1.3, PEDESTAL_TOP_Y + 2.6, 0.9, 0x33CCFF, 1.6);
}

// ── PARABOLE + FOYER SUSPENDU ─────────────────────────────────────────────────
function _makeDish(g) {
  const dishGroup = new THREE.Group();
  const R      = 6.5;
  const APEX_H = 7.2; // hauteur du foyer au-dessus du centre de la parabole (repère local)

  // Coupelle — calotte sphérique, large et peu profonde
  const cup = new THREE.Mesh(
    new THREE.SphereGeometry(R, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.42),
    _mat.dish,
  );
  cup.rotation.x = Math.PI; // concave vers le ciel
  dishGroup.add(cup);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.11, 6, 32), _mat.rim);
  dishGroup.add(rim);

  // Treillis au dos de la parabole
  for (let i = 0; i < 6; i++) {
    const a     = (i / 6) * Math.PI * 2;
    const rimPt = new THREE.Vector3(Math.cos(a) * R * 0.75, -0.65, Math.sin(a) * R * 0.75);
    _strut(dishGroup, new THREE.Vector3(0, -1.05, 0), rimPt, 0.03, 0.05, _mat.metal);
  }

  _addBeacon(dishGroup, R * 0.92, 0.15, 0, 0xBB55FF, 2.8);

  // Faisceaux convergents vers le foyer — de vrais volumes (pas des Line, jamais
  // assez épaisses/visibles en WebGL), effilés du bord vers le point de foyer.
  const N = 10;
  const rimPoints = [];
  const apexPoint = new THREE.Vector3(0, APEX_H, 0);
  for (let i = 0; i < N; i++) {
    const a  = (i / N) * Math.PI * 2;
    const rp = new THREE.Vector3(Math.cos(a) * R * 0.9, 0.1, Math.sin(a) * R * 0.9);
    rimPoints.push(rp);
    _strut(dishGroup, rp, apexPoint, 0.09, 0.045, _mat.beam);
  }

  // Trace faible du signal qui continue au-delà du foyer, vers le ciel
  const trailPos = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    trailPos.push(0, APEX_H, 0, Math.cos(a) * 2.4, APEX_H + 9, Math.sin(a) * 2.4);
  }
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(trailPos, 3));
  const trailMat = new THREE.LineBasicMaterial({ color: 0x88CCFF, transparent: true, opacity: 0.12 });
  dishGroup.add(new THREE.LineSegments(trailGeo, trailMat));

  // Foyer — petite sphère lumineuse suspendue au bout des câbles
  const focal = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), _mat.glow);
  focal.position.set(0, APEX_H, 0);
  dishGroup.add(focal);

  const pl = new THREE.PointLight(0xAAEEFF, 2.2, 26);
  pl.position.set(0, APEX_H, 0);
  dishGroup.add(pl);

  // Signal qui voyage de la parabole vers le foyer — l'animation qu'on garde
  const PULSES = 4;
  for (let i = 0; i < PULSES; i++) {
    const from = rimPoints[Math.floor((i * N) / PULSES)];
    const dot  = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xCFF6FF }));
    dishGroup.add(dot);
    _emissionPulses.push({ mesh: dot, from, to: new THREE.Vector3(0, APEX_H, 0), t: i / PULSES, speed: 0.3 + i * 0.04 });
  }

  // Les anneaux de palier vivent dans le repère de la parabole : ils suivent
  // l'inclinaison et le balayage, et s'empilent le long de l'axe du foyer.
  _tierGroup = new THREE.Group();
  dishGroup.add(_tierGroup);

  dishGroup.rotation.x = Math.PI * 0.30; // inclinaison — face concave tournée vers le spawn (+Z)
  dishGroup.position.y = DISH_MOUNT_Y;

  g.add(dishGroup);
  _dishGroup = dishGroup;
}

// ── PALIERS VISUELS ───────────────────────────────────────────────────────────
// Un anneau lumineux dans le cône de la parabole tous les 5 niveaux cumulés
// d'améliorations d'antenne : l'argent dépensé se voit sur la structure.
// Les anneaux s'inscrivent dans le cône des faisceaux (rayon R*0.9 à la base,
// nul au foyer), donc ils épousent la silhouette au lieu de la déborder.
const TIER_EVERY = 5;
const TIER_MAX   = 6;

function _refreshTiers() {
  if (!_tierGroup) return;
  _tierGroup.children.forEach(c => c.geometry.dispose());
  _tierGroup.clear();

  const total = upgrades.antTxLevel + upgrades.antSignalLevel
              + upgrades.antShopDiscountLevel + upgrades.offlineCapLevel;
  const tiers = Math.min(TIER_MAX, Math.floor(total / TIER_EVERY));

  for (let i = 1; i <= tiers; i++) {
    const h    = 1.2 + i * 0.85;
    const r    = 5.85 * (7.2 - h) / 7.1;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 6, 32), _mat.panel);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = h;
    _tierGroup.add(ring);
  }
}

export function makeAntenna(x, z) {
  _group          = new THREE.Group();
  _beacons        = [];
  _emissionPulses = [];

  _makeBase(_group);
  _makeSupport(_group);
  _makeDish(_group);
  _refreshTiers();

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
  // En mode Observatoire (nom joueur ; code interne "Veillée"), l'antenne ouvre son propre second menu (Tourelles, etc.)
  // plutôt que le menu normal — cf isVeilleeMode() dans minigames/veillee/.
  _npc.customOpen    = () => { isVeilleeMode() ? _openVeilleeOverlay() : _openOverlay(); };
  npcs.push(_npc);
  return _npc;
}

export function removeAntenna() {
  if (!_group) return;
  scene.remove(_group);
  const shared = Object.values(_mat);
  _group.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material && !shared.includes(c.material)) c.material.dispose();
  });
  _group          = null;
  _dishGroup      = null;
  _tierGroup      = null;
  _beacons        = [];
  _emissionPulses = [];
  const i = npcs.indexOf(_npc);
  if (i >= 0) npcs.splice(i, 1);
  _npc = null;
  _closeOverlay();
}

// Wireframe teinté de l'antenne elle-même — zones de l'Observatoire (Matrice
// = vert, Éclipse = orange, cf levelAntenna.js _applyZone).
export function setAntennaWireframe(on, hex) {
  setGroupWireframe(_group, on, hex);
}

// Rotation lente de la parabole, balises et signal montant vers le foyer — appelée depuis levelAntenna.js
export function animateAntenna(dt) {
  if (!_group) return;
  _pulse += dt * 0.18;
  _time  += dt;

  // Balayage continu plutôt qu'un simple va-et-vient — sinon on la voit toujours
  // sous le même angle, quelle que soit la position du joueur autour d'elle.
  if (_dishGroup) _dishGroup.rotation.y += dt * 0.045;

  _beacons.forEach(b => {
    b.mat.emissiveIntensity = Math.max(0, Math.sin(_time * b.speed + b.phase)) * 1.4;
  });

  _emissionPulses.forEach(p => {
    p.t += dt * p.speed;
    if (p.t > 1) p.t -= 1;
    p.mesh.position.lerpVectors(p.from, p.to, p.t);
  });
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
      display: grid; grid-template-columns: repeat(3, 136px);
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
    .a-card-label {
      font-size: 10px; letter-spacing: .14em;
      text-transform: uppercase;
      color: rgba(170,238,255,0.8);
      padding: 0 8px;
      text-align: center;
    }
    .a-card-shop .a-card-label { color: rgba(255,220,150,0.75); }
    #antenna-journal { display: none; }
    #antenna-journal-list {
      max-width: 380px; max-height: 260px; overflow-y: auto;
      margin: 0 auto 18px; text-align: left;
    }
    .aj-row {
      display: flex; align-items: baseline; gap: 10px;
      padding: 10px 12px; margin-bottom: 6px;
      background: rgba(170,238,255,0.05);
      border: 1px solid rgba(170,238,255,0.14);
      border-radius: 4px;
      cursor: pointer;
      font-size: 10px; letter-spacing: .05em; line-height: 1.5;
      color: rgba(170,238,255,0.75);
      transition: border-color .2s, background .2s;
    }
    .aj-row:hover { border-color: rgba(170,238,255,0.5); background: rgba(170,238,255,0.1); }
    .aj-num { color: rgba(170,238,255,0.4); font-size: 9px; flex-shrink: 0; }
    .aj-num-sonar { color: rgba(200,150,255,0.55); }
    .aj-empty {
      font-size: 10px; letter-spacing: .1em; color: rgba(170,238,255,0.3);
      text-align: center; padding: 20px 0;
    }
    #antenna-journal-back {
      font-size: 9px; letter-spacing: .5em;
      color: rgba(170,238,255,0.2);
      cursor: pointer;
      text-transform: uppercase;
      display: block;
    }
    #antenna-journal-back:hover { color: rgba(170,238,255,0.5); }
    #antenna-journal-reader {
      display: none;
      max-width: 380px;
      margin: 0 auto 18px;
      text-align: left;
      background: rgba(170,238,255,0.05);
      border: 1px solid rgba(170,238,255,0.16);
      border-radius: 4px;
      padding: 20px 22px;
    }
    #antenna-journal-reader-tag {
      font-size: 9px; letter-spacing: .3em;
      text-transform: uppercase;
      color: rgba(170,238,255,0.4);
      margin-bottom: 12px;
    }
    #antenna-journal-reader-tag.aj-num-sonar { color: rgba(200,150,255,0.65); }
    #antenna-journal-reader-text {
      font-size: 12px; line-height: 1.8; letter-spacing: .02em;
      color: rgba(220,240,255,0.9);
    }
    #antenna-journal-reader-back {
      font-size: 9px; letter-spacing: .5em;
      color: rgba(170,238,255,0.2);
      cursor: pointer;
      text-transform: uppercase;
      display: block;
      margin-top: 18px;
    }
    #antenna-journal-reader-back:hover { color: rgba(170,238,255,0.5); }
    #antenna-upgrades { display: none; }
    #antenna-upgrades-list {
      max-width: 380px; max-height: 300px; overflow-y: auto;
      margin: 0 auto 18px; text-align: left;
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
    #antenna-upgrades-back {
      font-size: 9px; letter-spacing: .5em;
      color: rgba(170,238,255,0.2);
      cursor: pointer;
      text-transform: uppercase;
      display: block;
    }
    #antenna-upgrades-back:hover { color: rgba(170,238,255,0.5); }
    body.font-press .au-row  { font-size: 6px !important; }
    body.font-press #antenna-upgrades-back { font-size: 6px !important; }
    #antenna-close {
      font-size: 9px; letter-spacing: .5em;
      color: rgba(170,238,255,0.2);
      cursor: pointer;
      text-transform: uppercase;
      margin-top: 28px;
      display: block;
    }
    #antenna-close:hover { color: rgba(170,238,255,0.5); }

    body.font-press #antenna-title    { font-size: 9px !important; letter-spacing: .4em !important; }
    body.font-press #antenna-sub      { font-size: 6px !important; }
    body.font-press #antenna-gauge-label { font-size: 6px !important; }
    body.font-press #antenna-gauge-pct   { font-size: 18px !important; }
    body.font-press .a-card-label     { font-size: 6px !important; }
    body.font-press .aj-row           { font-size: 6px !important; }
    body.font-press #antenna-journal-back { font-size: 6px !important; }
    body.font-press #antenna-close    { font-size: 6px !important; }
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
          <div class="a-card-label" id="antenna-btn-tx">Transmettre</div>
        </div>
        <div class="a-card a-card-shop" id="antenna-card-shop">
          <svg width="52" height="52" viewBox="0 0 44 44" fill="none">
            <rect x="8"    y="8"    width="12.5" height="12.5" rx="1.5" stroke="rgba(255,220,150,0.55)" stroke-width="1.3"/>
            <rect x="23.5" y="8"    width="12.5" height="12.5" rx="1.5" stroke="rgba(255,220,150,0.55)" stroke-width="1.3"/>
            <rect x="8"    y="23.5" width="12.5" height="12.5" rx="1.5" stroke="rgba(255,220,150,0.55)" stroke-width="1.3"/>
            <rect x="23.5" y="23.5" width="12.5" height="12.5" rx="1.5" stroke="rgba(255,220,150,0.9)" stroke-width="1.3" fill="rgba(255,220,150,0.16)"/>
          </svg>
          <div class="a-card-label">Shop</div>
        </div>
        <div class="a-card" id="antenna-card-journal">
          <svg width="50" height="50" viewBox="0 0 44 44" fill="none">
            <rect x="10" y="7" width="24" height="30" rx="1.5" stroke="rgba(170,238,255,0.7)" stroke-width="1.3"/>
            <path d="M15 15 L29 15 M15 21 L29 21 M15 27 L24 27" stroke="rgba(170,238,255,0.55)" stroke-width="1.2" stroke-linecap="round"/>
          </svg>
          <div class="a-card-label">Journal</div>
        </div>
        <div class="a-card" id="antenna-card-tower">
          <svg width="52" height="52" viewBox="0 0 44 44" fill="none">
            <circle cx="20" cy="20" r="9" stroke="rgba(170,238,255,0.75)" stroke-width="1.3"/>
            <ellipse cx="20" cy="20" rx="15" ry="4.2" stroke="rgba(170,238,255,0.4)" stroke-width="1.1" transform="rotate(-18 20 20)"/>
            <circle cx="33" cy="10" r="1.4" fill="rgba(170,238,255,0.6)"/>
            <circle cx="9" cy="31" r="1" fill="rgba(170,238,255,0.4)"/>
          </svg>
          <div class="a-card-label">Observatoire</div>
        </div>
        <div class="a-card" id="antenna-card-upgrades">
          <svg width="54" height="54" viewBox="0 0 44 44" fill="none">
            <circle cx="22" cy="7.5" r="2.1" fill="rgba(170,238,255,0.95)"/>
            <path d="M9.5 20.6 L22 9.2"  stroke="rgba(170,238,255,0.55)" stroke-width="1.2" stroke-linecap="round"/>
            <path d="M34.5 20.6 L22 9.2" stroke="rgba(170,238,255,0.55)" stroke-width="1.2" stroke-linecap="round"/>
            <ellipse cx="22" cy="22" rx="14" ry="3.1" stroke="rgba(170,238,255,0.85)" stroke-width="1.4"/>
            <path d="M8 22 Q22 31 36 22" stroke="rgba(170,238,255,0.6)"  stroke-width="1.3" fill="none"/>
            <path d="M22 26.5 L22 35"    stroke="rgba(170,238,255,0.5)"  stroke-width="1.2" stroke-linecap="round"/>
            <path d="M15.5 35.5 L28.5 35.5" stroke="rgba(170,238,255,0.5)" stroke-width="1.3" stroke-linecap="round"/>
          </svg>
          <div class="a-card-label">Améliorations</div>
        </div>
      </div>

      <div id="antenna-journal">
        <div id="antenna-journal-list"></div>
        <div id="antenna-journal-reader">
          <div id="antenna-journal-reader-tag"></div>
          <div id="antenna-journal-reader-text"></div>
          <span id="antenna-journal-reader-back">← retour</span>
        </div>
        <span id="antenna-journal-back">← retour</span>
      </div>

      <div id="antenna-upgrades">
        <div id="antenna-upgrades-list"></div>
        <span id="antenna-upgrades-back">← retour</span>
      </div>

      <span id="antenna-close">· fermer ·</span>
    </div>
  `;
  document.body.appendChild(_overlayEl);

  document.getElementById('antenna-card-tx').addEventListener('click', () => {
    if (document.getElementById('antenna-card-tx').classList.contains('a-card--disabled')) return;
    _doTransmit();
  });
  document.getElementById('antenna-card-shop').addEventListener('click', () => {
    _closeOverlay();
    openShop(_openOverlay); // "retour" dans le shop rouvre le menu de l'antenne
  });
  document.getElementById('antenna-card-journal').addEventListener('click', () => {
    if (document.getElementById('antenna-card-journal').classList.contains('a-card--disabled')) return;
    _openJournal();
  });
  document.getElementById('antenna-journal-back').addEventListener('click', _closeJournal);
  document.getElementById('antenna-journal-reader-back').addEventListener('click', _closeJournalReader);
  document.getElementById('antenna-card-tower').addEventListener('click', () => {
    _closeOverlay();
    _openRankSelect(); // choisir un rang avant d'armer la partie
  });
  document.getElementById('antenna-card-upgrades').addEventListener('click', _openUpgrades);
  document.getElementById('antenna-upgrades-back').addEventListener('click', _closeUpgrades);
  document.getElementById('antenna-close').addEventListener('click', _closeOverlay);

  // Hover sur cartes / lignes journal / lignes améliorations / liens retour —
  // un seul listener délégué : les listes internes sont réécrites via
  // innerHTML mais #antenna-overlay lui-même survit à tout le cycle de vie.
  let lastHoverEl = null;
  const HOVER_SEL = '.a-card:not(.a-card--disabled), .aj-row, ' +
    '.au-row:not(.au-row--disabled):not(.au-row--maxed), ' +
    '#antenna-journal-back, #antenna-journal-reader-back, #antenna-upgrades-back, ' +
    '#antenna-close';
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

// ── AMÉLIORATIONS ─────────────────────────────────────────────────────────────
function _formatPrice(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }

const ANTENNA_UPGRADES = [
  { id: 'antTxLevel',           name: 'Transmission', effect: lvl => `+${lvl * 10}% de data par envoi` },
  { id: 'antSignalLevel',       name: 'Réception',    effect: lvl => `+${lvl * 10}% de signal capté` },
  { id: 'antShopDiscountLevel', name: 'Négociation',  effect: lvl => `-${Math.min(50, lvl * 5)}% sur le shop` },
  { id: 'offlineCapLevel',      name: 'Veille',       effect: lvl => `Plafond hors ligne : ${lvl * 10}%` },
];

function _addUpgradeRow(list, def) {
  const lvl     = upgrades[def.id];
  const price   = getUpgradePrice(def.id);
  const maxed   = !Number.isFinite(price);
  const afford  = getData() >= price;
  // Affiche l'effet du niveau qu'on est en train d'acheter, pas celui déjà acquis
  // — sinon la ligne annonce "+0%" au moment même où on paie pour du "+10%".
  const effect  = maxed ? def.effect(lvl) : def.effect(lvl + 1);
  const row = document.createElement('div');
  row.className = 'au-row' + (maxed ? ' au-row--maxed' : !afford ? ' au-row--disabled' : '');
  row.innerHTML = `
    <div class="au-main">
      <span class="au-name">${def.name}</span>
      <span class="au-effect">${effect}</span>
    </div>
    <span class="au-price">${maxed ? 'max' : _formatPrice(price)}</span>
  `;
  if (!maxed && afford) {
    row.addEventListener('click', () => {
      if (!buyUpgrade(def.id)) return;
      _refreshTiers(); // la structure grandit sous les yeux du joueur, menu encore ouvert
      _openUpgrades();
    });
  }
  list.appendChild(row);
}

function _openUpgrades() {
  const list = document.getElementById('antenna-upgrades-list');
  list.innerHTML = '';
  ANTENNA_UPGRADES.forEach(def => _addUpgradeRow(list, def));
  document.getElementById('antenna-grid').style.display     = 'none';
  document.getElementById('antenna-upgrades').style.display = 'block';
}

function _closeUpgrades() {
  document.getElementById('antenna-upgrades').style.display = 'none';
  document.getElementById('antenna-grid').style.display     = 'grid';
}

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
// tant que le mode Observatoire est actif (cf isVeilleeMode(), minigames/veillee/).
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
    body.font-press #veillee-title { font-size: 9px !important; letter-spacing: .4em !important; }
    body.font-press #veillee-sub   { font-size: 6px !important; }
    body.font-press .a-card-label  { font-size: 6px !important; }
    body.font-press .au-row        { font-size: 6px !important; }
    body.font-press #veillee-towers-back, body.font-press #veillee-enemies-back,
    body.font-press #veillee-close { font-size: 6px !important; }
  `;
  document.head.appendChild(style);

  _veilleeOverlayEl = document.createElement('div');
  _veilleeOverlayEl.id = 'veillee-overlay';
  _veilleeOverlayEl.innerHTML = `
    <div id="veillee-panel">
      <div id="veillee-title">Observatoire</div>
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

// ── SÉLECTION DE RANG — s'intercale entre le clic sur la carte Observatoire du
// menu normal et enterVeillee() : rejouer un rang déjà tenu (entraînement,
// aucun effet sur la progression — cf index.js/_endParty) ou attaquer le
// suivant, jamais tenté. Réutilise .au-row (déjà chargée par _buildOverlay).
let _rankSelectEl = null;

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
      max-height: 380px; overflow-y: auto;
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
    .vr-tag { font-size: 8px; letter-spacing: .1em; text-transform: uppercase; white-space: nowrap; }
    .vr-tag--replay { color: rgba(170,238,255,0.4); }
    .vr-tag--next   { color: rgba(255,217,138,0.75); }
    #veillee-rank-close {
      font-size: 9px; letter-spacing: .5em; color: rgba(170,238,255,0.2);
      cursor: pointer; text-transform: uppercase; display: block;
    }
    #veillee-rank-close:hover { color: rgba(170,238,255,0.5); }
    body.font-press #veillee-rank-title { font-size: 9px !important; letter-spacing: .4em !important; }
    body.font-press #veillee-rank-sub   { font-size: 6px !important; }
    body.font-press #veillee-rank-close { font-size: 6px !important; }
  `;
  document.head.appendChild(style);

  _rankSelectEl = document.createElement('div');
  _rankSelectEl.id = 'veillee-rank-overlay';
  _rankSelectEl.innerHTML = `
    <div id="veillee-rank-panel">
      <div id="veillee-rank-title">${VEILLEE.menuTitle}</div>
      <div id="veillee-rank-sub">${VEILLEE.rankMenuSub}</div>
      <div id="veillee-rank-list"></div>
      <span id="veillee-rank-close">· fermer ·</span>
    </div>
  `;
  document.body.appendChild(_rankSelectEl);

  document.getElementById('veillee-rank-close').addEventListener('click', _closeRankSelect);

  let lastHoverEl = null;
  const HOVER_SEL = '.au-row:not(.au-row--disabled), #veillee-rank-close';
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

function _addRankRow(col, rank, isNext) {
  const row = document.createElement('div');
  row.className = 'au-row' + (isNext ? ' vr-row--next' : '');
  row.innerHTML = `
    <div class="au-main">
      <span class="au-name">${VEILLEE.rankLabel(rank)}</span>
      <span class="au-effect">${VEILLEE.rankPreview(waveCount(rank), routeCount(rank))}</span>
    </div>
    <span class="vr-tag ${isNext ? 'vr-tag--next' : 'vr-tag--replay'}">${isNext ? VEILLEE.rankNext : VEILLEE.rankReplay}</span>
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
  _rankSelectEl.style.display = 'flex';
}

function _closeRankSelect() {
  if (_rankSelectEl) _rankSelectEl.style.display = 'none';
}

function _addJournalRow(list, tag, tagClass, text) {
  const preview = text.length > 46 ? text.slice(0, 46) + '…' : text;
  const row = document.createElement('div');
  row.className = 'aj-row';
  row.innerHTML = `<span class="aj-num ${tagClass}">${tag}</span><span>${preview}</span>`;
  row.addEventListener('click', () => _openJournalReader(tag, tagClass, text));
  list.appendChild(row);
}

// Lecture sur place, dans le menu — pas de fermeture ni de popup en haut d'écran
// (contrairement à la première découverte, qui passe par triggerMonologue).
function _openJournalReader(tag, tagClass, text) {
  const tagEl = document.getElementById('antenna-journal-reader-tag');
  tagEl.textContent = tag;
  tagEl.className   = tagClass;
  document.getElementById('antenna-journal-reader-text').textContent = text;
  document.getElementById('antenna-journal-list').style.display   = 'none';
  document.getElementById('antenna-journal-reader').style.display = 'block';
}

function _closeJournalReader() {
  document.getElementById('antenna-journal-reader').style.display = 'none';
  document.getElementById('antenna-journal-list').style.display   = 'block';
}

function _openJournal() {
  const tc          = getTransmissionCount();
  const sonarTexts  = getSonarCollected();
  const list        = document.getElementById('antenna-journal-list');
  list.innerHTML = '';

  for (let i = 1; i <= tc; i++) {
    _addJournalRow(list, `T${i}`, '', TRANSMISSIONS[i - 1]);
  }
  sonarTexts.forEach((text, i) => {
    _addJournalRow(list, `S${i + 1}`, 'aj-num-sonar', text);
  });

  if (tc === 0 && sonarTexts.length === 0) {
    list.innerHTML = '<div class="aj-empty">Rien à afficher pour l\'instant.</div>';
  }

  document.getElementById('antenna-grid').style.display    = 'none';
  document.getElementById('antenna-journal').style.display = 'block';
}

function _closeJournal() {
  _closeJournalReader(); // repart toujours de la liste au prochain ouverture
  document.getElementById('antenna-journal').style.display = 'none';
  document.getElementById('antenna-grid').style.display    = 'grid';
}

function _refreshOverlay() {
  const tc  = getTransmissionCount();
  const g   = getGauge();
  const gm  = getGaugeMax();
  const pct = Math.min(100, (g / gm) * 100);

  // Jauge — portée par l'Observatoire dans le monde (une stèle par transmission envoyée),
  // le menu n'a donc plus besoin de dupliquer le compte "x/10".
  document.getElementById('antenna-gauge-pct').textContent  = `${pct.toFixed(0)}%`;
  document.getElementById('antenna-gauge-fill').style.width = `${pct.toFixed(1)}%`;

  // Carte transmettre
  const card  = document.getElementById('antenna-card-tx');
  const label = document.getElementById('antenna-btn-tx');
  let disabled;
  if (tc >= 10) {
    label.textContent = 'Mission accomplie';
    disabled = true;
  } else if (g >= gm) {
    label.textContent = 'Transmettre';
    disabled = false;
  } else {
    label.textContent = 'Transmettre';
    disabled = true;
  }
  card.classList.toggle('a-card--disabled', disabled);

  // Carte journal — rien à relire tant qu'aucune transmission ni balise sonar n'a été captée
  const journalEmpty = tc === 0 && getSonarCollected().length === 0;
  document.getElementById('antenna-card-journal').classList.toggle('a-card--disabled', journalEmpty);
}

function _openOverlay() {
  if (_overlayEl?.style.display === 'flex') { _closeOverlay(); return; }
  _buildOverlay();
  _closeJournal();   // toujours rouvrir sur la grille principale, pas sur le journal
  _closeUpgrades();  // ni sur le panneau d'améliorations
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
         _rankSelectEl?.style.display === 'flex';
}

function _doTransmit() {
  const n = transmit(); // returns 1-10
  if (!n) return;
  _refreshOverlay();
  _closeOverlay();
  triggerMonologue(TRANSMISSIONS[n - 1], `tx_${n}`);
}
