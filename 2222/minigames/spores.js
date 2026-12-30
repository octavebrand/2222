// Mini-jeu : Symbiose — collecte de spores flottants, combinaisons, excroissances
import * as THREE from 'three';
import { scene, rr } from '../world.js';
import { npcs }       from '../npc.js';
import { showFlash, setShopOpen, activateSpeedBuff, activateJumpBuff, activateGardenFx, hasGardenFx } from '../idle.js';
import { giveGift } from '../inventory.js';
import { toastItem, toastMaterials } from '../materialToast.js';
import { setGardenFogTint } from '../gardenFx.js';
import { GARDEN, INVENTORY } from '../dialogues.js';
import { playHoverClick, playValidateClick, playSfxVariant } from '../audio/sfx.js';
import { makeWorldHint } from '../worldHint.js';
import { isScreenFree } from '../screenText.js';
import { isMecanoGreeting } from '../mecano.js';
import { questStage, setQuestStage, QUEST_SPORES, QUEST_GROW } from '../symbiose.js';
import { isExplorationMode } from '../saveManager.js';

// Hover sur les boutons de la table de ferme — panel.innerHTML est réécrit à
// chaque _renderTable(), mais le conteneur #farm-table survit, donc un seul
// listener délégué suffit pour tout le cycle de vie du panneau.
let _lastHoverFtsBtn = null;
document.getElementById('farm-table')?.addEventListener('mouseover', e => {
  const btn = e.target.closest('.fts-btn:not(:disabled)');
  if (btn && btn !== _lastHoverFtsBtn) playHoverClick();
  _lastHoverFtsBtn = btn;
});
document.getElementById('farm-table')?.addEventListener('mouseleave', () => { _lastHoverFtsBtn = null; });
document.getElementById('farm-table')?.addEventListener('click', e => {
  if (e.target.closest('.fts-btn:not(:disabled)')) playValidateClick();
});

// ── 12 TYPES DE SPORES ────────────────────────────────────────────────────────
// 4 communs · 2 peu communs · 2 rares · 2 très rares · 2 légendaires
export const SPORE_TYPES = [
  { id:  0, name: 'Éther',   color: 0x88CCFF, emissive: 0x4499FF, weight: 35   },
  { id:  1, name: 'Ombre',   color: 0xAA44FF, emissive: 0x7722CC, weight: 30   },
  { id:  2, name: 'Braise',  color: 0xFF6622, emissive: 0xDD4400, weight: 28   },
  { id:  3, name: 'Mousse',  color: 0x55FF99, emissive: 0x22BB66, weight: 24   },
  { id:  4, name: 'Rosée',   color: 0xFF88BB, emissive: 0xDD5588, weight: 18   },
  { id:  5, name: 'Verdure', color: 0x44EE44, emissive: 0x22AA22, weight: 14   },
  { id:  6, name: 'Cristal', color: 0xEEEEFF, emissive: 0xBBBBEE, weight:  8   },
  { id:  7, name: 'Abyssal', color: 0x3366FF, emissive: 0x0022BB, weight:  6   },
  { id:  8, name: 'Aurore',  color: 0xFFDD00, emissive: 0xFFAA00, weight:  3   },
  { id:  9, name: 'Néant',   color: 0x440066, emissive: 0x8800CC, weight:  2   },
  { id: 10, name: 'Éden',    color: 0x88FF44, emissive: 0x55DD22, weight:  1   },
  { id: 11, name: 'Abîme',   color: 0xFF0044, emissive: 0xFF0044, weight:  0.5 },
];
const RARITY = [1,1,1,1, 2,2, 3,3, 4,4, 5,5]; // score rareté par id
// Matières (ECONOMIE.md) : chaque spore du combo donne la matière de sa rareté, deux unités
// jusqu'aux rares, une pour les très rares et légendaires (la Megabactérie est la plus chère).
const MATTER_BY_RARITY = [null, 'macrospore', 'bacterie', 'bacterieComplexe', 'megabacterie', 'megabacterie'];
// mult : récolte doublée sur quelques combos (ex-vitesse et saut, retour du 29/10).
function _matterFor(combo, mult = 1) {
  const mats = {};
  for (const id of combo) { const r = RARITY[id], m = MATTER_BY_RARITY[r]; mats[m] = (mats[m] ?? 0) + (r <= 3 ? 2 : 1) * mult; }
  return mats;
}
// Spores ×2/×3/×5 : effet du jardin, plus de spores flottantes et plus vite.
const _sporeMult = () => hasGardenFx('spores5') ? 5 : hasGardenFx('spores3') ? 3 : hasGardenFx('spores2') ? 2 : 1;

// ── COMBINAISONS SPÉCIALES ────────────────────────────────────────────────────
// key = typeIds triés, séparés par ','  — grow en secondes
// Toute combo non listée → _fallbackDef() (aucun raté)
const COMBOS = {
  // ── Même type ───────────────────────────────────────────────────────────────
  '0,0':   { grow: 120,  reward: { type: 'accel', pct: 0.25 } },
  '1,1':   { grow: 180,  reward: { type: 'worldFx',    fogColor: 0x220044, duration: 180 } },
  '2,2':   { grow: 90,   reward: { type: 'speedBuff',  multi: 1.5,   duration: 300  } },
  '3,3':   { grow: 120,  reward: { type: 'jumpBuff',   duration: 300 } },
  '4,4':   { grow: 900,  reward: { type: 'matter' } },
  '5,5':   { grow: 1200, reward: { type: 'sporeRare',  typeId: 6 } },
  '6,6':   { grow: 2400, reward: { type: 'matter' } },
  '7,7':   { grow: 3600, reward: { type: 'matter' } },
  '8,8':   { grow: 3600, reward: { type: 'matter' } },
  '9,9':   { grow: 3600, reward: { type: 'worldFx',    fogColor: 0x000011, duration: 900 } },
  '10,10': { grow: 3600, reward: { type: 'matter' } },
  '11,11': { grow: 3600, reward: { type: 'matter' } },
  // ── Commun × commun ─────────────────────────────────────────────────────────
  '0,1':   { grow: 300,  reward: { type: 'matter' } },
  '0,2':   { grow: 300,  reward: { type: 'matter', mult: 2 } },
  '0,3':   { grow: 240,  reward: { type: 'matter', mult: 2 } },
  '1,2':   { grow: 300,  reward: { type: 'matter' } },
  '1,3':   { grow: 300,  reward: { type: 'worldFx',    fogColor: 0x330022, duration: 300 } },
  '2,3':   { grow: 240,  reward: { type: 'matter', mult: 2 } },
  // ── Commun × peu commun ─────────────────────────────────────────────────────
  '0,4':   { grow: 480,  reward: { type: 'matter' } },
  '0,5':   { grow: 480,  reward: { type: 'matter' } },
  '1,4':   { grow: 480,  reward: { type: 'worldFx',    fogColor: 0x330033, duration: 300 } },
  '1,5':   { grow: 480,  reward: { type: 'matter' } },
  '2,4':   { grow: 480,  reward: { type: 'speedBuff',  multi: 2.0,   duration: 180  } },
  '2,5':   { grow: 480,  reward: { type: 'matter', mult: 2 } },
  '3,4':   { grow: 480,  reward: { type: 'matter' } },
  '3,5':   { grow: 480,  reward: { type: 'matter' } },
  '4,5':   { grow: 1200, reward: { type: 'matter' } },
  // ── Avec rare ───────────────────────────────────────────────────────────────
  '0,6':   { grow: 1200, reward: { type: 'matter' } },
  '1,6':   { grow: 1200, reward: { type: 'matter' } },
  '2,6':   { grow: 1200, reward: { type: 'speedBuff',  multi: 3.0,   duration: 120  } },
  '3,6':   { grow: 1200, reward: { type: 'jumpBuff',   duration: 1800 } },
  '4,6':   { grow: 1800, reward: { type: 'matter' } },
  '5,6':   { grow: 1800, reward: { type: 'sporeRare',  typeId: 7 } },
  '0,7':   { grow: 1800, reward: { type: 'matter' } },
  '1,7':   { grow: 1800, reward: { type: 'worldFx',    fogColor: 0x000022, duration: 600 } },
  '2,7':   { grow: 1800, reward: { type: 'fx', id: 'rainbow',   duration: 600 } },
  '3,7':   { grow: 1800, reward: { type: 'fx', id: 'petals',    duration: 600 } },
  '4,7':   { grow: 2400, reward: { type: 'matter' } },
  '5,7':   { grow: 2700, reward: { type: 'unlockSlot'  } },
  '6,7':   { grow: 2700, reward: { type: 'unlockSlot'  } },
  // ── Avec très rare ──────────────────────────────────────────────────────────
  '0,8':   { grow: 2700, reward: { type: 'matter' } },
  '1,8':   { grow: 2700, reward: { type: 'worldFx',    fogColor: 0x221100, duration: 900 } },
  '2,8':   { grow: 2700, reward: { type: 'fx', id: 'giant',     duration: 600 } },
  '3,8':   { grow: 2700, reward: { type: 'fx', id: 'mini',      duration: 600 } },
  '4,8':   { grow: 3600, reward: { type: 'matter' } },
  '5,8':   { grow: 3600, reward: { type: 'sporeRare',  typeId: 8 } },
  '6,8':   { grow: 3600, reward: { type: 'matter' } },
  '7,8':   { grow: 3600, reward: { type: 'unlockSlot'  } },
  '0,9':   { grow: 3600, reward: { type: 'matter' } },
  '6,9':   { grow: 3600, reward: { type: 'matter' } },
  '7,9':   { grow: 3600, reward: { type: 'matter' } },
  '8,9':   { grow: 3600, reward: { type: 'fx', id: 'spores5',   duration: 600 } },
  // ── Avec légendaire ─────────────────────────────────────────────────────────
  '0,10':  { grow: 3600, reward: { type: 'matter' } },
  '0,11':  { grow: 3600, reward: { type: 'matter' } },
  '8,10':  { grow: 3600, reward: { type: 'matter' } },
  '9,11':  { grow: 3600, reward: { type: 'matter' } },
  '10,11': { grow: 3600, reward: { type: 'matter' } },
  // ── 2-spores manquantes (très rares / légendaires) ──────────────────────────
  '1,9':   { grow: 3600, reward: { type: 'worldFx',    fogColor: 0x110022, duration: 600 } },
  '1,10':  { grow: 3600, reward: { type: 'matter' } },
  '1,11':  { grow: 3600, reward: { type: 'matter' } },
  '2,9':   { grow: 3600, reward: { type: 'accel', pct: 0.75 } },
  '2,10':  { grow: 3600, reward: { type: 'matter' } },
  '2,11':  { grow: 3600, reward: { type: 'matter' } },
  '3,9':   { grow: 3600, reward: { type: 'accel', pct: 1 } },
  '3,10':  { grow: 3600, reward: { type: 'matter' } },
  '3,11':  { grow: 3600, reward: { type: 'fx', id: 'rainbow',   duration: 900 } },
  '4,9':   { grow: 3600, reward: { type: 'matter' } },
  '4,10':  { grow: 3600, reward: { type: 'fx', id: 'moon',      duration: 900 } },
  '4,11':  { grow: 3600, reward: { type: 'matter' } },
  '5,9':   { grow: 3600, reward: { type: 'matter' } },
  '5,10':  { grow: 3600, reward: { type: 'matter' } },
  '5,11':  { grow: 3600, reward: { type: 'sporeRare',  typeId: 9 } },
  '6,10':  { grow: 3600, reward: { type: 'matter' } },
  '6,11':  { grow: 3600, reward: { type: 'matter' } },
  '7,10':  { grow: 3600, reward: { type: 'matter' } },
  '7,11':  { grow: 3600, reward: { type: 'unlockSlot'  } },
  '8,11':  { grow: 3600, reward: { type: 'matter' } },
  '9,10':  { grow: 3600, reward: { type: 'matter' } },
  // ── 3-spores ────────────────────────────────────────────────────────────────
  '0,1,2':   { grow: 900,  reward: { type: 'matter' } },
  '0,1,3':   { grow: 900,  reward: { type: 'matter', mult: 2 } },
  '0,2,5':   { grow: 900,  reward: { type: 'matter', mult: 2 } },
  '1,2,3':   { grow: 1200, reward: { type: 'accel', pct: 0.4 } },
  '0,1,6':   { grow: 1800, reward: { type: 'matter' } },
  '0,6,7':   { grow: 3600, reward: { type: 'unlockSlot'  } },
  '0,1,8':   { grow: 3600, reward: { type: 'matter' } },
  '6,7,8':   { grow: 3600, reward: { type: 'sporeRare',  typeId: 10 } },
  '0,7,8':   { grow: 3600, reward: { type: 'accel', pct: 1 } },
  '7,8,9':   { grow: 3600, reward: { type: 'matter' } },
  '8,9,10':  { grow: 3600, reward: { type: 'matter' } },
  '9,10,11': { grow: 3600, reward: { type: 'matter' } },
  // ── 3-spores supplémentaires (communs+uncommons) ─────────────────────────────
  '0,2,3':   { grow: 720,  reward: { type: 'matter', mult: 2 } },
  '0,1,4':   { grow: 720,  reward: { type: 'fx', id: 'moon',      duration: 300 } },
  '0,1,5':   { grow: 720,  reward: { type: 'matter' } },
  '0,2,4':   { grow: 720,  reward: { type: 'matter', mult: 2 } },
  '0,3,4':   { grow: 720,  reward: { type: 'fx', id: 'fireflies', duration: 600 } },
  '0,3,5':   { grow: 720,  reward: { type: 'jumpBuff',   duration: 900 } },
  '1,2,4':   { grow: 720,  reward: { type: 'matter' } },
  '1,2,5':   { grow: 720,  reward: { type: 'fx', id: 'mini',      duration: 300 } },
  '1,3,4':   { grow: 720,  reward: { type: 'worldFx',    fogColor: 0x220033, duration: 480 } },
  '1,3,5':   { grow: 720,  reward: { type: 'matter' } },
  '2,3,4':   { grow: 720,  reward: { type: 'matter', mult: 2 } },
  '2,3,5':   { grow: 720,  reward: { type: 'matter', mult: 2 } },
  '0,4,5':   { grow: 900,  reward: { type: 'fx', id: 'rainbow',   duration: 600 } },
  '1,4,5':   { grow: 900,  reward: { type: 'matter' } },
  '2,4,5':   { grow: 900,  reward: { type: 'matter', mult: 2 } },
  '3,4,5':   { grow: 900,  reward: { type: 'fx', id: 'giant',     duration: 300 } },
  // ── 3-spores avec rares ─────────────────────────────────────────────────────
  '0,2,6':   { grow: 1800, reward: { type: 'fx', id: 'spores2',   duration: 600 } },
  '0,3,6':   { grow: 1800, reward: { type: 'matter' } },
  '1,3,6':   { grow: 1800, reward: { type: 'worldFx',    fogColor: 0x110033, duration: 600 } },
  '2,3,6':   { grow: 1800, reward: { type: 'fx', id: 'fireflies', duration: 600 } },
  '4,5,6':   { grow: 2400, reward: { type: 'fx', id: 'spores3',   duration: 600 } },
  '0,4,6':   { grow: 2400, reward: { type: 'matter' } },
  '1,5,6':   { grow: 2400, reward: { type: 'fx', id: 'petals',    duration: 600 } },
  '0,2,7':   { grow: 2400, reward: { type: 'accel', pct: 0.5 } },
  '1,4,7':   { grow: 2700, reward: { type: 'matter' } },
  '3,5,7':   { grow: 2700, reward: { type: 'accel', pct: 0.5 } },
  '4,6,7':   { grow: 3600, reward: { type: 'matter' } },
  '5,6,7':   { grow: 3600, reward: { type: 'unlockSlot'  } },
};

// ── SOL DU CHAMP ─────────────────────────────────────────────────────────────
export const FIELD_CX = 12.75, FIELD_CZ = 11.5, FIELD_R = 14;

function _buildFieldMesh() {
  const rings    = 12;
  const segments = 40;
  const cx = FIELD_CX, cz = FIELD_CZ;
  const verts = [], idxs = [];

  verts.push(cx, (_heightFn ? _heightFn(cx, cz) : 0) + 0.05, cz);

  for (let r = 1; r <= rings; r++) {
    const radius = FIELD_R * r / rings;
    for (let s = 0; s < segments; s++) {
      const a  = (s / segments) * Math.PI * 2;
      const wx = cx + Math.cos(a) * radius;
      const wz = cz + Math.sin(a) * radius;
      verts.push(wx, (_heightFn ? _heightFn(wx, wz) : 0) + 0.05, wz);
    }
  }

  // Éventail central — winding CCW vu d'en haut (normale +Y)
  for (let s = 0; s < segments; s++) {
    idxs.push(0, 1 + (s + 1) % segments, 1 + s);
  }

  // Anneaux
  for (let r = 0; r < rings - 1; r++) {
    const b0 = 1 + r * segments;
    const b1 = 1 + (r + 1) * segments;
    for (let s = 0; s < segments; s++) {
      const next = (s + 1) % segments;
      idxs.push(b0 + s, b1 + next, b1 + s);
      idxs.push(b0 + s, b0 + next, b1 + next);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
  geo.setIndex(idxs);
  geo.computeVertexNormals();

  _fieldUniforms = {
    uCenter: { value: new THREE.Vector2(cx, cz) },
    uRadius: { value: FIELD_R },
    uColor:  { value: new THREE.Color(0x00CC77) },
    uTime:   { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: _fieldUniforms,
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec2  uCenter;
      uniform float uRadius;
      uniform vec3  uColor;
      uniform float uTime;
      varying vec3  vWorld;
      void main() {
        float d     = length(vec2(vWorld.x, vWorld.z) - uCenter);
        float shape = 1.0 - smoothstep(uRadius * 0.45, uRadius, d);
        float pulse = 0.70 + 0.30 * sin(uTime * 0.55);
        float a     = shape * pulse * 0.42;
        gl_FragColor = vec4(uColor, a);
      }
    `,
    transparent: true,
    depthWrite:  false,
    blending:    THREE.AdditiveBlending,
    side:        THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// ── CRÉATURES-HÔTES ───────────────────────────────────────────────────────────
const FARM_DEFS = [
  { name: 'Knox',     slots: 2 },
  { name: 'Vorax',    slots: 2 },
  { name: 'Mélusyne', slots: 1 },
  { name: 'Abyssa',   slots: 1 },
];
export const FARM_POS = [[4, 5], [20, 3], [6, 20], [21, 18]]; // ~15u d'écart entre chaque paire

// Spots de jardin au sol entre les 4 NPC — indexés par ci*2+si
// Centre des NPC ≈ (12.75, 11.5)
const GARDEN_SPOTS = [
  [10,  8], [13,  7],  // Knox slot 0, 1
  [16,  9], [15, 12],  // Vorax slot 0, 1
  [ 9, 15], [13, 16],  // Mélusyne slot 0 + overflow
  [17, 15], [12, 11],  // Abyssa slot 0 + overflow (centre)
];

// ── STATE ─────────────────────────────────────────────────────────────────────
const _inventory  = {};
let _heightFn     = null;
let _floating     = [];
let _spawnTimer   = 0;
const _creatures  = [];
let _tableOpen    = false;
let _tableCi      = -1;
let _building     = {};   // `${ci}_${si}` → typeId[] (réservation, pas encore déduit)
let _lastPlayerPos = null;
const _catalogue   = {};
let _fieldMesh     = null;
let _fieldUniforms = null;
let _hint          = null;
let _questHint     = null;
let _guideEnd      = false; // table guidée : planté, dernière ligne
const _hintPos     = new THREE.Vector3(), _questPos = new THREE.Vector3();

const COLLECT_R = 1.5;
const HARVEST_R = 2.5;
const HINT_R    = 1.5;
const MAX_FLOAT  = 9;
const ACCEL_COST = 5;
const ACCEL_PCT  = 0.20;
const ACCEL_MAX  = 5;

const DISTIL_TIERS = [
  { from: [0,1,2,3], to: [4,5],   cost: 12 },
  { from: [4,5],     to: [6,7],   cost: 10 },
  { from: [6,7],     to: [8,9],   cost:  8 },
  { from: [8,9],     to: [10,11], cost:  6 },
];

// ── PERSISTANCE ───────────────────────────────────────────────────────────────
// Hors de la sauvegarde (saveManager.js) : l'exploration a ses propres clés, sinon elle viderait le jardin de l'histoire.
const _key = name => (isExplorationMode() ? 'explo_' : '') + name;
const _read = name => { try { return JSON.parse(localStorage.getItem(_key(name))) ?? {}; } catch (_) { return {}; } };
function _saveInv()  { localStorage.setItem(_key('spore_inv'), JSON.stringify(_inventory)); }
function _loadInv()  { Object.assign(_inventory, _read('spore_inv')); }
function _saveSlots() {
  const data = _creatures.map(c => c.slots.map(s =>
    s.combo ? { combo: s.combo, growStart: s.growStart, growDuration: s.growDuration, reward: s.reward, accelCount: s.accelCount || 0 } : null
  ));
  localStorage.setItem(_key('spore_slots'), JSON.stringify(data));
}
function _loadSlots() {
  try {
    const data = JSON.parse(localStorage.getItem(_key('spore_slots')) || 'null');
    if (!data) return;
    data.forEach((slots, ci) => {
      if (!_creatures[ci]) return;
      // Les slots gagnés par unlockSlot ne sont pas dans FARM_DEFS : sans ça, ils (et ce qui y pousse) disparaissaient au retour.
      while (_creatures[ci].slots.length < Math.min(slots.length, 3)) _creatures[ci].slots.push(_emptySlot());
      slots.forEach((sd, si) => {
        if (!sd || si >= _creatures[ci].slots.length) return;
        const slot = _creatures[ci].slots[si];
        Object.assign(slot, sd);
        slot.mature = (Date.now() - sd.growStart) / 1000 >= sd.growDuration;
        _spawnExc(ci, si);
      });
    });
  } catch(_) {}
}

// ── CATALOGUE ─────────────────────────────────────────────────────────────────
function _saveCatalogue() { localStorage.setItem(_key('spore_catalogue'), JSON.stringify(_catalogue)); }
function _loadCatalogue() { Object.assign(_catalogue, _read('spore_catalogue')); }
export function getCatalogue() { return { ..._catalogue }; }
export const hasHarvested = () => Object.keys(_read('spore_catalogue')).length > 0;
// Nouvelle partie : spores, cultures et découvertes vivent hors de la sauvegarde.
export function resetSpores() {
  for (const o of [_inventory, _catalogue]) for (const k of Object.keys(o)) delete o[k];
  for (const c of _creatures) for (const s of c.slots) { if (s.excMesh) _disposeExc(s.excMesh); Object.assign(s, _emptySlot()); }
  for (const k of ['spore_inv', 'spore_slots', 'spore_catalogue']) localStorage.removeItem(k);
}

// ── INVENTAIRE ────────────────────────────────────────────────────────────────
export function getSporeInventory() { return { ..._inventory }; }

function _reservedCount(typeId) {
  if (_tableCi < 0) return 0;
  let n = 0;
  const c = _creatures[_tableCi];
  for (let si = 0; si < c.slots.length; si++) {
    if (c.slots[si].combo) continue;
    for (const id of (_building[`${_tableCi}_${si}`] || [])) if (id === typeId) n++;
  }
  return n;
}
function _availableCount(typeId) {
  return Math.max(0, (_inventory[typeId] || 0) - _reservedCount(typeId));
}
function _addSpore(typeId) {
  _inventory[typeId] = (_inventory[typeId] || 0) + 1;
  _saveInv();
  toastSpore(typeId);
}
// Bulle d'une spore gagnée, déjà créditée.
export function toastSpore(typeId, compact = false) {
  const t = SPORE_TYPES[typeId], col = '#' + new THREE.Color(t.color).lerp(new THREE.Color(0xFFFFFF), 0.25).getHexString();
  toastItem({ key: `spore-${typeId}`, col, name: t.name, n: 1, total: _inventory[typeId],
    icon: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="${col}"/><circle cx="9" cy="9" r="2.6" fill="#fff" opacity=".6"/></svg>` }, compact);
}
function _spendCombo(combo) {
  const counts = {};
  for (const id of combo) counts[id] = (counts[id] || 0) + 1;
  for (const [id, n] of Object.entries(counts)) if ((_inventory[+id] || 0) < n) return false;
  for (const [id, n] of Object.entries(counts)) { _inventory[+id] -= n; if (!_inventory[+id]) delete _inventory[+id]; }
  _saveInv();
  return true;
}

// ── SPAWN FLOTTANTS ───────────────────────────────────────────────────────────
const _totalW = () => SPORE_TYPES.reduce((s, t) => s + t.weight, 0);
function _randomType() {
  let r = Math.random() * _totalW();
  for (const t of SPORE_TYPES) { r -= t.weight; if (r <= 0) return t.id; }
  return 0;
}
// Utilisés par la course du circuit Océan : même distribution de rareté que le
// champ, et ajout à l'inventaire sans flash (l'écran de fin de course l'annonce).
export function pickRandomSporeType() { return _randomType(); }
export function grantSpore(typeId) {
  if (!SPORE_TYPES[typeId]) return;
  if (!_creatures.length) _loadInv(); // hors de l'océan, le stock n'est pas encore lu
  _inventory[typeId] = (_inventory[typeId] || 0) + 1;
  _saveInv();
}

function _spawnSpore(typeId) {
  const t    = SPORE_TYPES[typeId];
  const x    = rr(-60, 60), z = rr(-60, 60);
  const baseY = (_heightFn ? _heightFn(x, z) : 0) + rr(2, 8);
  const size  = typeId >= 10 ? 0.25 : typeId >= 8 ? 0.22 : typeId >= 6 ? 0.18 : 0.14;
  const mat   = new THREE.MeshPhongMaterial({ color: t.color, emissive: t.emissive, emissiveIntensity: 2.5, transparent: true, opacity: 0.9 });
  const mesh  = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), mat);
  mesh.position.set(x, baseY, z);
  scene.add(mesh);
  _floating.push({ mesh, x, z, baseY, phase: Math.random() * Math.PI * 2, speed: rr(0.4, 0.8), typeId });
}

// ── VISUELS CRÉATURES ─────────────────────────────────────────────────────────
function _makeMélusyne(x, z) {                         // anémone élancée, bleu-turquoise
  const g = new THREE.Group();
  const bm = new THREE.MeshPhongMaterial({ color: 0x0A2233, emissive: 0x004455, emissiveIntensity: 0.5, flatShading: true, transparent: true, opacity: 0.82 });
  const b  = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), bm);
  b.scale.set(1.2, 1.5, 1.2); b.position.y = 1.1; g.add(b);
  const tm = new THREE.MeshBasicMaterial({ color: 0x00EEBB, transparent: true, opacity: 0.6 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.008, 1.8, 4), tm.clone());
    t.position.set(Math.cos(a) * 0.45, 1.2, Math.sin(a) * 0.45);
    t.rotation.z = Math.cos(a) * 0.55; t.rotation.x = Math.sin(a) * 0.55; g.add(t);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 5, 4), new THREE.MeshBasicMaterial({ color: 0x88FFEE }));
    tip.position.set(Math.cos(a) * 1.1, 2.1, Math.sin(a) * 1.1); g.add(tip);
  }
  g.scale.setScalar(4); g.position.set(x, _heightFn ? _heightFn(x, z) : 0, z); scene.add(g); return g;
}

function _makeVorax(x, z) {                            // céphalopode massif, violet sombre
  const g  = new THREE.Group();
  const bm = new THREE.MeshPhongMaterial({ color: 0x220033, emissive: 0x440066, emissiveIntensity: 0.55, flatShading: true });
  const b  = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 1), bm);
  b.scale.set(1.3, 1.0, 1.3); b.position.y = 1.0; g.add(b);
  const am = new THREE.MeshPhongMaterial({ color: 0x330044, emissive: 0x220033, flatShading: true });
  for (let i = 0; i < 6; i++) {
    const a   = (i / 6) * Math.PI * 2;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.05, 1.1, 5), am.clone());
    arm.position.set(Math.cos(a) * 0.5, 0.5, Math.sin(a) * 0.5);
    arm.rotation.z = Math.cos(a) * 0.9; arm.rotation.x = Math.sin(a) * 0.9; g.add(arm);
  }
  const em = new THREE.MeshBasicMaterial({ color: 0xEE00BB });
  [-0.32, 0.32].forEach(ox => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), em);
    eye.position.set(ox, 1.15, 0.62); g.add(eye);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), new THREE.MeshBasicMaterial({ color: 0x110022 }));
    p.position.set(ox * 1.02, 1.15, 0.72); g.add(p);
  });
  g.scale.setScalar(4); g.position.set(x, _heightFn ? _heightFn(x, z) : 0, z); scene.add(g); return g;
}

function _makeThalassa(x, z) {                         // corail arborescent, rose-doré
  const g  = new THREE.Group();
  const sm = new THREE.MeshPhongMaterial({ color: 0xDD88AA, emissive: 0xAA4466, emissiveIntensity: 0.35, flatShading: true });
  const st = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.30, 1.4, 7), sm);
  st.position.y = 0.7; g.add(st);
  const bm = new THREE.MeshPhongMaterial({ color: 0xFFCC88, emissive: 0xDD9944, emissiveIntensity: 0.4, flatShading: true });
  for (let i = 0; i < 6; i++) {
    const a  = (i / 6) * Math.PI * 2;
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.03, 1.1, 5), bm.clone());
    br.position.set(Math.cos(a) * 0.25, 1.35, Math.sin(a) * 0.25);
    br.rotation.z = Math.cos(a) * 0.65; br.rotation.x = Math.sin(a) * 0.65; g.add(br);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 5, 4), new THREE.MeshBasicMaterial({ color: 0xFFEEAA }));
    tip.position.set(Math.cos(a) * 0.65, 1.85, Math.sin(a) * 0.65); g.add(tip);
  }
  g.scale.setScalar(3.8); g.position.set(x, _heightFn ? _heightFn(x, z) : 0, z); scene.add(g); return g;
}

function _makeAbyssa(x, z) {                           // raie abyssale — disque + dôme central + épines
  const g  = new THREE.Group();
  const dm = new THREE.MeshPhongMaterial({ color: 0x080810, emissive: 0x001133, emissiveIntensity: 0.4, flatShading: true });
  // Disque de base (légèrement plus épais)
  const d  = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.92, 0.22, 12), dm);
  d.position.y = 0.5; g.add(d);
  // Dôme central surélevé — donne du volume
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.48, 9, 7), dm.clone());
  dome.scale.set(1.25, 0.8, 1.25); dome.position.y = 0.72; g.add(dome);
  // Protubérance dorsale (style nageoire de dos)
  const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.55, 6), dm.clone());
  fin.position.y = 1.15; g.add(fin);
  // Épines rayonnantes
  const sm = new THREE.MeshBasicMaterial({ color: 0x0055FF, transparent: true, opacity: 0.7 });
  for (let i = 0; i < 10; i++) {
    const a  = (i / 10) * Math.PI * 2;
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.008, 1.5, 4), sm.clone());
    sp.position.set(Math.cos(a) * 0.75, 0.52, Math.sin(a) * 0.75);
    sp.rotation.z = Math.cos(a) * 1.05; sp.rotation.x = Math.sin(a) * 1.05; g.add(sp);
  }
  // Core bioluminescent au centre du dôme
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0x44AAFF }));
  core.position.y = 0.75; g.add(core);
  g.scale.setScalar(4); g.position.set(x, _heightFn ? _heightFn(x, z) : 0, z); scene.add(g); return g;
}
const _BUILDERS = [_makeMélusyne, _makeVorax, _makeThalassa, _makeAbyssa];
// Corps, pas les tentacules ni les épines (fines) ; Abyssa sous 3,9 pour rester à portée de dialogue.
const _HIT_R = [2.2, 2.8, 1.2, 3.3];

// ── EXCROISSANCE ──────────────────────────────────────────────────────────────
function _excColor(combo) {
  let r = 0, g = 0, b = 0;
  for (const id of combo) { const c = SPORE_TYPES[id].emissive; r += (c>>16)&0xFF; g += (c>>8)&0xFF; b += c&0xFF; }
  const n = combo.length;
  return (Math.round(r/n)<<16) | (Math.round(g/n)<<8) | Math.round(b/n);
}
// RNG déterministe seedé sur la combo — même combo = même plante à chaque fois
function _seededRng(combo) {
  let s = combo.reduce((acc, id, i) => acc + id * (i + 1) * 31 + 17, 1337) | 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 0xFFFFFFFF; };
}

function _buildPlant(col, combo) {
  const rng = _seededRng(combo);
  const g   = new THREE.Group();
  const bm  = new THREE.MeshPhongMaterial({ color: col, emissive: col, emissiveIntensity: 0.5,  flatShading: true });
  const lm  = new THREE.MeshPhongMaterial({ color: col, emissive: col, emissiveIntensity: 1.5, transparent: true, opacity: 0.9, flatShading: true });

  const stemCount = 2 + Math.floor(rng() * 3);      // 2-4 tiges
  const baseRot   = rng() * Math.PI * 2;            // orientation globale aléatoire

  for (let i = 0; i < stemCount; i++) {
    const ang  = baseRot + (i / stemCount) * Math.PI * 2 * (0.55 + rng() * 0.45);
    const h    = 0.75 + rng() * 1.1;                // 0.75 – 1.85u
    const lean = (rng() - 0.5) * 0.5;
    const r    = rng() * 0.18;
    const ox   = Math.cos(ang) * r, oz = Math.sin(ang) * r;
    const sr   = 0.025 + rng() * 0.03;

    // Tige
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(sr * 0.7, sr * 1.4, h, 5), bm.clone());
    stem.position.set(ox, h * 0.5, oz);
    stem.rotation.z = lean; stem.rotation.y = ang;
    g.add(stem);

    // Feuilles (0–2 paires selon tige)
    const leafPairs = Math.floor(rng() * 3);
    for (let lp = 0; lp < leafPairs; lp++) {
      const ht = h * (0.3 + rng() * 0.4);
      const lw = 0.08 + rng() * 0.12;
      [-1, 1].forEach(side => {
        const la   = ang + Math.PI * 0.5 * side + (rng() - 0.5) * 0.35;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(lw, 5, 3), lm.clone());
        leaf.scale.set(1.5 + rng() * 0.8, 0.12 + rng() * 0.1, 0.55 + rng() * 0.3);
        leaf.position.set(ox + Math.cos(la) * (lw + 0.07), ht, oz + Math.sin(la) * (lw + 0.07));
        leaf.rotation.y = la;
        leaf.rotation.z = (0.28 + rng() * 0.28) * side;
        g.add(leaf);
      });
    }

    // Sommet : 3 types selon rng
    const topType = rng();
    if (topType < 0.42) {
      // ── Fleur (bourgeon + pétales) ──────────────────────────────────────────
      const br   = 0.10 + rng() * 0.09;
      const bud  = new THREE.Mesh(new THREE.IcosahedronGeometry(br, 1), lm.clone());
      bud.position.set(ox, h + br, oz);
      g.add(bud);
      const np = 3 + Math.floor(rng() * 5);  // 3–7 pétales
      for (let p = 0; p < np; p++) {
        const pa    = baseRot + (p / np) * Math.PI * 2;
        const petal = new THREE.Mesh(new THREE.SphereGeometry(0.06 + rng() * 0.05, 4, 3), lm.clone());
        petal.scale.set(1.2 + rng() * 0.5, 0.16 + rng() * 0.1, 0.45 + rng() * 0.3);
        petal.position.set(ox + Math.cos(pa) * (br + 0.09), h + br, oz + Math.sin(pa) * (br + 0.09));
        petal.rotation.y = pa;
        g.add(petal);
      }
    } else if (topType < 0.72) {
      // ── Grappe de baies ─────────────────────────────────────────────────────
      const nc = 2 + Math.floor(rng() * 4);
      for (let b = 0; b < nc; b++) {
        const ba   = baseRot + (b / nc) * Math.PI * 2;
        const br2  = 0.06 + rng() * 0.07;
        const ball = new THREE.Mesh(new THREE.SphereGeometry(br2, 6, 5), lm.clone());
        ball.position.set(ox + Math.cos(ba) * 0.1, h + rng() * 0.12, oz + Math.sin(ba) * 0.1);
        g.add(ball);
      }
    }
    // else : tige nue (algue simple)
  }
  return g;
}

function _spawnExc(ci, si) {
  const c = _creatures[ci], slot = c.slots[si];
  if (slot.excMesh) { _disposeExc(slot.excMesh); slot.excMesh = null; }
  const grp      = _buildPlant(_excColor(slot.combo), slot.combo);
  const spotIdx  = Math.min(ci * 2 + si, GARDEN_SPOTS.length - 1);
  const [ex, ez] = GARDEN_SPOTS[spotIdx];
  const ey       = _heightFn ? _heightFn(ex, ez) : 0;
  grp.position.set(ex, ey, ez);
  grp.scale.setScalar(0.01);
  scene.add(grp);
  slot.excMesh = grp; slot.excX = ex; slot.excY = ey; slot.excZ = ez;
}
function _disposeExc(m) {
  m.traverse(ch => { if (ch.isMesh) { ch.geometry.dispose(); ch.material.dispose(); } }); scene.remove(m);
}

// ── DESCRIPTIONS ─────────────────────────────────────────────────────────────
function _fmtDur(s) {
  if (s >= 7200) return `${Math.round(s/3600)}h`;
  if (s >= 3600) return '1h';
  if (s >= 60)   return `${Math.round(s/60)}min`;
  return `${s}s`;
}
export function rewardDesc(reward) {
  if (!reward) return '';
  switch (reward.type) {
    case 'matter':     return reward.mats ? GARDEN.matter(Object.entries(reward.mats).map(([m, n]) => `${n} ${INVENTORY.materials[m].name}`).join(' · ')) : '';
    case 'accel':      return GARDEN.accel(reward.pct);
    case 'fx':         return GARDEN.fxDesc(GARDEN.fx[reward.id], _fmtDur(reward.duration));
    case 'speedBuff':  return `vitesse ×${reward.multi} · ${_fmtDur(reward.duration)}`;
    case 'jumpBuff':   return `double saut · ${_fmtDur(reward.duration)}`;
    case 'worldFx':    return GARDEN.fxDesc(GARDEN.fx.fog, _fmtDur(reward.duration));
    case 'unlockSlot': return 'slot permanent';
    case 'sporeRare':  return `spore ${SPORE_TYPES[reward.typeId]?.name ?? '?'}`;
    default: return '';
  }
}
function _fallbackDef(combo) {
  const avg  = combo.reduce((s, id) => s + (RARITY[id] || 1), 0) / combo.length;
  const grow = Math.round(Math.min(3600, 120 * avg * (0.8 + combo.length * 0.3)));
  return { grow, reward: { type: 'matter' } };
}

// ── RÉCOMPENSES ───────────────────────────────────────────────────────────────
function _applyReward(reward) {
  switch (reward.type) {
    case 'matter':
      if (reward.mats) { giveGift(reward.mats); toastMaterials(reward.mats); }
      break;
    case 'accel': {
      // Les autres cultures en cours gagnent pct de ce qu'il leur reste à pousser.
      const now = Date.now();
      for (const c of _creatures) for (const sl of c.slots) {
        if (!sl.combo || sl.mature) continue;
        const left = sl.growStart + sl.growDuration * 1000 - now;
        if (left > 0) sl.growStart -= left * reward.pct;
      }
      _saveSlots();
      showFlash(GARDEN.accelDone, true);
      break;
    }
    case 'fx':
      activateGardenFx(reward.id, reward.duration);
      showFlash(GARDEN.fxDesc(GARDEN.fx[reward.id], _fmtDur(reward.duration)), true);
      break;
    case 'speedBuff':
      activateSpeedBuff(reward.multi, reward.duration);
      showFlash(`vitesse ×${reward.multi} · ${_fmtDur(reward.duration)}`, true); break;
    case 'jumpBuff':
      activateJumpBuff(reward.duration);
      showFlash(`double saut · ${_fmtDur(reward.duration)}`, true); break;
    case 'worldFx':
      setGardenFogTint(reward.fogColor);
      activateGardenFx('fog', reward.duration);
      showFlash(GARDEN.fxDesc(GARDEN.fx.fog, _fmtDur(reward.duration)), true); break;
    case 'unlockSlot': {
      const tgt = _creatures.find(c => c.slots.length < 3);
      if (tgt) { tgt.slots.push(_emptySlot()); _saveSlots(); showFlash(`${tgt.npc.name} + slot`, true); }
      break;
    }
    case 'sporeRare':
      _addSpore(reward.typeId); break;
  }
}

// ── HARVEST / PLANT ───────────────────────────────────────────────────────────
function _harvest(ci, si) {
  const slot = _creatures[ci].slots[si];
  if (!slot.mature) return;
  const catKey = [...slot.combo].sort((a, b) => a - b).join(',');
  if (!_catalogue[catKey]) { _catalogue[catKey] = { combo: slot.combo, reward: slot.reward, ts: Date.now() }; _saveCatalogue(); }
  _applyReward(slot.reward);
  if (questStage() === 'grow') setQuestStage('back');
  if (slot.excMesh) { _disposeExc(slot.excMesh); slot.excMesh = null; }
  Object.assign(slot, { combo: null, growStart: null, growDuration: null, reward: null, mature: false, accelCount: 0 });
  _saveSlots();
}
function _plant(ci, si) {
  const key   = `${ci}_${si}`;
  const combo = _building[key] || [];
  if (combo.length < 2) return;
  if (!_spendCombo(combo)) return;
  const def  = COMBOS[[...combo].sort((a, b) => a - b).join(',')] || _fallbackDef(combo);
  const reward = def.reward.type === 'matter' ? { type: 'matter', mats: _matterFor(combo, def.reward.mult) } : def.reward;
  const slot = _creatures[ci].slots[si], quest = questStage() === 'plant';
  if (quest) { setQuestStage('grow'); _guideEnd = true; }
  Object.assign(slot, { combo, growStart: Date.now(), growDuration: quest ? QUEST_GROW : def.grow, reward, mature: false, accelCount: 0 });
  _building[key] = [];
  _spawnExc(ci, si);
  _saveSlots();
  if (_tableOpen) _renderTable(_tableCi);
}

// ── DISTILLATION / ACCÉLÉRATION ───────────────────────────────────────────────
function _distil(ti) {
  const tier  = DISTIL_TIERS[ti];
  const avail = tier.from.reduce((s, id) => s + (_inventory[id] || 0), 0);
  if (avail < tier.cost) return;
  let rem = tier.cost;
  for (const id of tier.from) {
    const take = Math.min(rem, _inventory[id] || 0);
    _inventory[id] = (_inventory[id] || 0) - take;
    if (!_inventory[id]) delete _inventory[id];
    rem -= take;
    if (rem <= 0) break;
  }
  _saveInv();
  const outId = tier.to[Math.floor(Math.random() * tier.to.length)];
  _addSpore(outId);
  if (_tableOpen) _renderTable(_tableCi);
}

function _accelerate(ci, si) {
  const slot = _creatures[ci].slots[si];
  if (!slot.combo || slot.mature) return;
  if ((slot.accelCount || 0) >= ACCEL_MAX) return;
  const commonAvail = [0,1,2,3].reduce((s, id) => s + (_inventory[id] || 0), 0);
  if (commonAvail < ACCEL_COST) return;
  let rem = ACCEL_COST;
  for (const id of [0,1,2,3]) {
    const take = Math.min(rem, _inventory[id] || 0);
    _inventory[id] = (_inventory[id] || 0) - take;
    if (!_inventory[id]) delete _inventory[id];
    rem -= take;
    if (rem <= 0) break;
  }
  _saveInv();
  slot.growStart -= slot.growDuration * ACCEL_PCT * 1000;
  slot.accelCount = (slot.accelCount || 0) + 1;
  _saveSlots();
  if (_tableOpen) _renderTable(_tableCi);
}

// ── FARM TABLE UI ─────────────────────────────────────────────────────────────
function _hexStr(n) { return n.toString(16).padStart(6, '0'); }
function _fmtTime(s) {
  if (s < 60)   return `${Math.ceil(s)}s`;
  if (s < 3600) return `${Math.floor(s/60)}m ${Math.ceil(s%60)}s`;
  return `${Math.floor(s/3600)}h ${Math.floor((s%3600)/60)}m`;
}

// La table guidée de la quête (symbiose.js), comme le tuto du mécano : une ligne, une chose entourée (.fts-go), le
// reste ne répond pas. L'étape se déduit de la table. Sans les deux spores ou sans place libre, la table est normale.
function _guide() {
  if (!_tableOpen) return null;
  if (_guideEnd) return ['grow', '[data-guide]'];
  if (questStage() !== 'plant') return null;
  const si = _creatures[_tableCi].slots.findIndex(s => !s.combo);
  if (si < 0 || QUEST_SPORES.some(id => !_inventory[id])) return null;
  const n = (_building[`${_tableCi}_${si}`] || []).length;
  return n < 2 ? [n ? 'second' : 'first', `[data-fts="${QUEST_SPORES[n]}"]`] : ['plant', `[data-plant="${_tableCi}_${si}"]`];
}
document.getElementById('farm-table')?.addEventListener('click', e => {
  if (_guide() && !e.target.closest('.fts-go')) { e.stopPropagation(); e.preventDefault(); }
}, true);

function _renderTable(ci) {
  const panel = document.getElementById('farm-table-panel');
  if (!panel || !_creatures[ci]) return;
  const c = _creatures[ci], guide = _guide(), G = GARDEN.quest.table;

  const invHtml = SPORE_TYPES.map(t => {
    const cnt = _availableCount(t.id);
    return `<div class="fts-spore${cnt === 0 ? ' fts-empty' : ''}" data-fts="${t.id}">
      <span class="fts-dot" style="background:#${_hexStr(t.color)}"></span>
      <span class="fts-name">${t.name}</span>
      <span class="fts-cnt">${cnt}</span>
    </div>`;
  }).join('');

  const slotsHtml = c.slots.map((slot, si) => {
    const key = `${ci}_${si}`;
    if (slot.combo && slot.mature) {
      const dots = slot.combo.map(id => `<span class="fts-cb" style="background:#${_hexStr(SPORE_TYPES[id].color)}"></span>`).join('');
      return `<div class="fts-slot fts-slot-ready">
        <div class="fts-slot-label">slot ${si+1} · prêt</div>
        <div class="fts-slot-row">${dots}</div>
        <div class="fts-reward-desc">${rewardDesc(slot.reward)}</div>
        <button class="fts-btn fts-harvest" data-harvest="${ci}_${si}">récolter</button>
      </div>`;
    }
    if (slot.combo) {
      const elapsed      = (Date.now() - slot.growStart) / 1000;
      const pct          = Math.min(1, elapsed / slot.growDuration);
      const rem          = Math.max(0, slot.growDuration - elapsed);
      const dots         = slot.combo.map(id => `<span class="fts-cb" style="background:#${_hexStr(SPORE_TYPES[id].color)}"></span>`).join('');
      const commonAvail  = [0,1,2,3].reduce((s, id) => s + (_inventory[id] || 0), 0);
      const accelCnt     = slot.accelCount || 0;
      const canAccel     = commonAvail >= ACCEL_COST && accelCnt < ACCEL_MAX && rem > 1;
      const gainSec      = Math.round(slot.growDuration * ACCEL_PCT);
      const gainStr      = gainSec >= 60 ? `−${Math.round(gainSec/60)}min` : `−${gainSec}s`;
      return `<div class="fts-slot">
        <div class="fts-slot-label">slot ${si+1} · pousse</div>
        <div class="fts-slot-row">${dots}</div>
        <div class="fts-reward-desc">${rewardDesc(slot.reward)}</div>
        <div class="fts-progress"><div class="fts-bar" style="width:${(pct*100).toFixed(1)}%"></div></div>
        <div class="fts-timer">${_fmtTime(rem)}</div>
        <div class="fts-slot-btns" style="margin-top:6px">
          <button class="fts-btn" data-accel="${ci}_${si}" ${canAccel ? '' : 'disabled'}>${gainStr} <span style="opacity:.5">(5 comm.)</span></button>
          ${accelCnt > 0 ? `<span style="font:9px 'Courier New',monospace;opacity:.3;align-self:center;margin-left:4px">${accelCnt}/${ACCEL_MAX}</span>` : ''}
        </div>
      </div>`;
    }
    const bld = _building[key] || [];
    const subSlots = [0,1,2].map(i => {
      const id = bld[i];
      return id != null
        ? `<span class="fts-sub fts-sub-filled" style="background:#${_hexStr(SPORE_TYPES[id].color)}" data-rm-key="${key}" data-rm-idx="${i}">×</span>`
        : `<span class="fts-sub"></span>`;
    }).join('');
    return `<div class="fts-slot">
      <div class="fts-slot-label">slot ${si+1}</div>
      <div class="fts-slot-row">${subSlots}</div>
      <div class="fts-inv-mini">${SPORE_TYPES.map(t => {
        const cnt = _availableCount(t.id);
        return `<span class="fts-mini-spore${cnt===0?' fts-empty':''}" data-add="${key}_${t.id}" style="border-color:#${_hexStr(t.color)}55;color:#${_hexStr(t.color)}">${t.name[0]}</span>`;
      }).join('')}</div>
      <div class="fts-slot-btns">
        <button class="fts-btn" data-plant="${ci}_${si}" ${bld.length>=2?'':'disabled'}>planter</button>
        <button class="fts-btn fts-clear" data-clr="${key}">effacer</button>
      </div>
    </div>`;
  }).join('');

  const distilHtml = DISTIL_TIERS.map((tier, ti) => {
    const avail = tier.from.reduce((s, id) => s + (_inventory[id] || 0), 0);
    const canDo = avail >= tier.cost;
    const toCol = SPORE_TYPES[tier.to[0]].color;
    return `<div class="fts-distil-row${canDo ? '' : ' fts-empty'}">
      <span class="fts-distil-label">${tier.cost}× → <span style="color:#${_hexStr(toCol)}">${tier.to.map(id => SPORE_TYPES[id].name).join('/')}</span> <span style="opacity:.4">(${avail})</span></span>
      <button class="fts-btn" data-distil="${ti}" ${canDo ? '' : 'disabled'}>distiller</button>
    </div>`;
  }).join('');

  // Découvertes — anciennement dans le sous-menu "spores" du shop principal ;
  // vit maintenant ici, accessible en parlant à l'une des 4 créatures symbiotiques.
  const catEntries = Object.values(_catalogue).sort((a, b) => b.ts - a.ts);
  const catHtml = catEntries.length === 0
    ? `<div style="opacity:.3;font:11px 'Courier New',monospace;letter-spacing:.1em;margin-top:6px">aucune découverte</div>`
    : catEntries.map(e => {
        const dots = e.combo.map(id =>
          `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#${_hexStr(SPORE_TYPES[id].color)};margin-right:3px"></span>`
        ).join('');
        return `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid rgba(80,200,180,0.07)">
          <span style="display:flex;align-items:center;flex-shrink:0">${dots}</span>
          <span style="flex:1;font:200 11px 'Courier New',monospace;color:rgba(200,240,230,0.55);letter-spacing:.06em">${rewardDesc(e.reward)}</span>
        </div>`;
      }).join('');

  panel.innerHTML = `
    <div class="fts-title">${c.npc.name}<span class="fts-sub-title"> · symbiose</span></div>
    ${guide ? `<div class="fts-guide">${G[guide[0]]}${guide[0] === 'grow' ? `<button class="fts-btn" data-guide>${G.next}</button>` : ''}</div>` : ''}
    <div class="fts-section-label">inventaire (disponible)</div>
    <div class="fts-inv">${invHtml}</div>
    <div class="fts-section-label">cultures</div>
    <div class="fts-slots">${slotsHtml}</div>
    <div class="fts-section-label">distillation</div>
    <div class="fts-distil-grid">${distilHtml}</div>
    <div class="fts-section-label">découvertes (${catEntries.length})</div>
    <div class="fts-cat-list">${catHtml}</div>
    <div class="fts-close" id="fts-close-btn">${guide ? G.help : '· fermer (E) ·'}</div>
  `;
  panel.classList.toggle('fts-guided', !!guide);
  if (guide) {
    const go = panel.querySelector(guide[1]);
    go.classList.add('fts-go');
    go.scrollIntoView({ block: 'nearest' });
    panel.querySelector('[data-guide]')?.addEventListener('click', closeFarmTable);
  }

  panel.querySelectorAll('[data-fts]').forEach(el =>
    el.addEventListener('click', () => {
      const typeId = parseInt(el.dataset.fts);
      if (_availableCount(typeId) === 0) return;
      for (let si = 0; si < c.slots.length; si++) {
        if (c.slots[si].combo) continue;
        const k = `${ci}_${si}`, bld = _building[k] || [];
        if (bld.length < 3) { _building[k] = [...bld, typeId]; _renderTable(ci); return; }
      }
    })
  );
  panel.querySelectorAll('[data-rm-key]').forEach(el =>
    el.addEventListener('click', () => {
      const k = el.dataset.rmKey, idx = parseInt(el.dataset.rmIdx);
      const bld = [...(_building[k] || [])]; bld.splice(idx, 1);
      _building[k] = bld; _renderTable(ci);
    })
  );
  panel.querySelectorAll('[data-add]').forEach(el =>
    el.addEventListener('click', () => {
      if (el.classList.contains('fts-empty')) return;
      const p = el.dataset.add.split('_'), typeId = parseInt(p[2]), k = `${p[0]}_${p[1]}`;
      const bld = _building[k] || [];
      if (bld.length < 3 && _availableCount(typeId) > 0) { _building[k] = [...bld, typeId]; _renderTable(ci); }
    })
  );
  panel.querySelectorAll('[data-plant]').forEach(el =>
    el.addEventListener('click', () => { const [a,b] = el.dataset.plant.split('_').map(Number); _plant(a,b); })
  );
  panel.querySelectorAll('[data-clr]').forEach(el =>
    el.addEventListener('click', () => { _building[el.dataset.clr] = []; _renderTable(ci); })
  );
  panel.querySelectorAll('[data-harvest]').forEach(el =>
    el.addEventListener('click', () => { const [a,b] = el.dataset.harvest.split('_').map(Number); _harvest(a,b); _renderTable(ci); })
  );
  panel.querySelectorAll('[data-accel]').forEach(el =>
    el.addEventListener('click', () => { const [a,b] = el.dataset.accel.split('_').map(Number); _accelerate(a,b); })
  );
  panel.querySelectorAll('[data-distil]').forEach(el =>
    el.addEventListener('click', () => { _distil(parseInt(el.dataset.distil)); })
  );
  document.getElementById('fts-close-btn')?.addEventListener('click', closeFarmTable);
}

// ── OUVERTURE / FERMETURE ─────────────────────────────────────────────────────
export function openFarmTable(ci) {
  if (_tableOpen && _tableCi === ci) { closeFarmTable(); return; }
  _tableOpen = true; _tableCi = ci; _building = {};
  const el = document.getElementById('farm-table');
  if (el) { el.style.display = 'flex'; _renderTable(ci); }
  setShopOpen(true);
}
export function closeFarmTable() {
  _tableOpen = false; _tableCi = -1; _building = {}; _guideEnd = false;
  const el = document.getElementById('farm-table');
  if (el) el.style.display = 'none';
  setShopOpen(false);
}
function _onKey(e) {
  if (e.code === 'Escape' && _tableOpen) {
    e.stopImmediatePropagation(); closeFarmTable(); return;
  }
  if (e.code === 'KeyE') {
    if (_tableOpen) {
      e.stopImmediatePropagation();
      if (_guide()) { if (!e.repeat) document.querySelector('#farm-table .fts-go')?.click(); } else closeFarmTable();
      return;
    }
    if (!_lastPlayerPos) return;
    // Récolte la plante mûre la plus proche dans le rayon
    let bestCi = -1, bestSi = -1, bestDist = HARVEST_R;
    for (let ci = 0; ci < _creatures.length; ci++) {
      for (let si = 0; si < _creatures[ci].slots.length; si++) {
        const slot = _creatures[ci].slots[si];
        if (!slot.mature) continue;
        const dx = _lastPlayerPos.x - slot.excX, dz = _lastPlayerPos.z - slot.excZ;
        const d  = Math.sqrt(dx * dx + dz * dz);
        if (d < bestDist) { bestDist = d; bestCi = ci; bestSi = si; }
      }
    }
    if (bestCi >= 0) { e.stopImmediatePropagation(); _harvest(bestCi, bestSi); }
  }
}

// ── INIT / DISPOSE ────────────────────────────────────────────────────────────
function _emptySlot() {
  return { combo: null, growStart: null, growDuration: null, reward: null, excMesh: null, mature: false, excX: 0, excY: 0, excZ: 0, accelCount: 0 };
}

export function initSpores(heightFn) {
  if (_creatures.length > 0) return;
  _heightFn = heightFn;
  _fieldMesh = _buildFieldMesh();
  _loadInv();
  for (let i = 0; i < 3; i++) _spawnSpore(_randomType());
  _spawnTimer = rr(30, 40);

  FARM_DEFS.forEach((def, i) => {
    const [x, z] = FARM_POS[i];
    const mesh   = _BUILDERS[i](x, z);
    const slots  = Array.from({ length: def.slots }, _emptySlot);
    const npc = { mesh, name: def.name, lines: [], lineIndex: 0, type: 'immobile', visible: true, baseScale: 1, hitR: _HIT_R[i] };
    npc.customOpen = () => openFarmTable(i);
    npcs.push(npc);
    _creatures.push({ mesh, npc, slots, x, z });
  });

  _loadCatalogue();
  _loadSlots();
  _hint = makeWorldHint(() => _hintPos);
  _questHint = makeWorldHint(() => _questPos, { edge: true });
  window.addEventListener('keydown', _onKey, true);
}

// Flash du passé (monolithe de l'océan) : ni champ ni spores flottantes. Les créatures-hôtes sont des PNJ,
// masqués avec les autres par le niveau.
export function setSporesHidden(on) {
  if (_fieldMesh) _fieldMesh.visible = !on;
  for (const s of _floating) s.mesh.visible = !on;
}

export function disposeSpores() {
  window.removeEventListener('keydown', _onKey, true);
  if (_tableOpen) closeFarmTable();
  if (_hint) { _hint.dispose(); _hint = null; _questHint.dispose(); _questHint = null; }
  if (_fieldMesh) { _fieldMesh.geometry.dispose(); _fieldMesh.material.dispose(); scene.remove(_fieldMesh); _fieldMesh = null; _fieldUniforms = null; }
  for (const s of _floating) { s.mesh.geometry.dispose(); s.mesh.material.dispose(); scene.remove(s.mesh); }
  _floating.length = 0;
  for (const c of _creatures) {
    for (const slot of c.slots) { if (slot.excMesh) { _disposeExc(slot.excMesh); slot.excMesh = null; } }
    c.mesh.traverse(ch => { if (ch.isMesh) { ch.geometry.dispose(); ch.material.dispose(); } });
    scene.remove(c.mesh);
    const ni = npcs.indexOf(c.npc);
    if (ni >= 0) npcs.splice(ni, 1);
  }
  _saveSlots();
  _creatures.length = 0;
}

// Quête du mécano : la première créature appelle, puis la pousse compte les secondes et dit quand elle est mûre.
const CALL_R = 45;
function _callToGarden(near, p) {
  const stage = questStage();
  let text = '';
  if (stage === 'plant') {
    const { x, z } = _creatures[0];
    text = GARDEN.quest.call;
    _questPos.set(x, _heightFn(x, z) + 6, z);
  } else if (stage === 'grow' && !near) {
    const slot = _creatures.flatMap(c => c.slots).filter(s => s.combo).sort((a, b) => b.mature - a.mature || b.growStart - a.growStart)[0];
    if (slot) {
      text = slot.mature ? GARDEN.quest.ripe : GARDEN.quest.growing(Math.max(1, Math.ceil(slot.growDuration - (Date.now() - slot.growStart) / 1000)));
      _questPos.set(slot.excX, slot.excY + 2.4, slot.excZ);
    }
  }
  if (text && Math.hypot(p.x - _questPos.x, p.z - _questPos.z) < CALL_R && !isMecanoGreeting() && isScreenFree()) { _questHint.setText(text); _questHint.show(); }
  else _questHint.hide();
}

// ── UPDATE ────────────────────────────────────────────────────────────────────
export function updateSpores(dt, playerPos) {
  _lastPlayerPos = playerPos;

  _spawnTimer -= dt;
  const mult = _sporeMult();
  if (_spawnTimer <= 0 && _floating.length < MAX_FLOAT * mult) { _spawnSpore(_randomType()); _spawnTimer = rr(30, 40) / mult; }

  const t = performance.now() / 1000;
  if (_fieldUniforms) _fieldUniforms.uTime.value = t;
  for (let i = _floating.length - 1; i >= 0; i--) {
    const s = _floating[i];
    s.mesh.position.y  = s.baseY + Math.sin(t * s.speed + s.phase) * 0.4;
    s.mesh.rotation.y += dt * 0.8;
    const dx = playerPos.x - s.mesh.position.x, dz = playerPos.z - s.mesh.position.z;
    if (Math.sqrt(dx*dx + dz*dz) < COLLECT_R) {
      scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose();
      _floating.splice(i, 1); _addSpore(s.typeId); playSfxVariant('spore', 5, 0.5, '');
      _spawnTimer = Math.min(_spawnTimer, 2);
      if (_tableOpen) _renderTable(_tableCi);
    }
  }

  let near = null, nearD = HINT_R;
  for (let ci = 0; ci < _creatures.length; ci++) {
    const c = _creatures[ci];
    for (let si = 0; si < c.slots.length; si++) {
      const slot = c.slots[si];
      if (!slot.combo || !slot.excMesh) continue;
      const pct = Math.min(1, (Date.now() - slot.growStart) / 1000 / slot.growDuration);
      if (pct >= 1 && !slot.mature) { slot.mature = true; _saveSlots(); }
      if (slot.mature) {
        const d = Math.hypot(playerPos.x - slot.excX, playerPos.z - slot.excZ);
        if (d < nearD) { nearD = d; near = slot; }
        // Respiration douce + éclat pulsé pour signaler la maturité
        slot.excMesh.scale.setScalar(1.0 + Math.sin(t * 2.5) * 0.06);
        const glow = 3.0 + Math.sin(t * 2.5) * 1.5;
        slot.excMesh.traverse(ch => { if (ch.isMesh) ch.material.emissiveIntensity = glow; });
      } else {
        slot.excMesh.scale.setScalar(pct);
        slot.excMesh.traverse(ch => { if (ch.isMesh) ch.material.emissiveIntensity = 1.2 * pct + 0.3; });
      }
    }
  }

  if (_hint) {
    if (near) { _hintPos.set(near.excX, near.excY + 2.4, near.excZ); _hint.setText(GARDEN.harvestHint(rewardDesc(near.reward))); _hint.show(); }
    else _hint.hide();
  }

  if (_questHint) _callToGarden(near, playerPos);

  if (_tableOpen && Math.floor(t) !== Math.floor(t - dt)) _renderTable(_tableCi);
}
