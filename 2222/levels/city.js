import * as THREE from 'three';
import { rr, rp, occupiedPositions, scene, terrainMesh_, _dummy, registerExclusionZone, enableShadows, isFreeSpot } from '../world.js';
import { npcs, openDialogueRaw, closeDialogue, makeRedBall } from '../npc.js';
import { getPlayer, setCamPhi, resetCamPhi, setPhiRangeOverride, setCamDistOverride } from '../player.js';
import * as pacte from '../minigames/pacte.js';
import * as race  from '../minigames/race.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { initSonar, disposeSonar, addSonarTextNodes } from '../minigames/sonar.js';
import { makeMonolith, removeVestige } from '../vestiges.js';
import { makeDirector } from '../director.js';
import { makeJukebox } from '../jukebox.js';
import { makeMecano } from '../mecano.js';
import { addBoxCollider, clearColliders } from '../collision.js';
import { lockDayTime, unlockDayTime, CYCLE } from '../sky.js';
import { setPortalsVisible, setPortalsBlocked, refreshPortalLocks } from '../portals.js';
import { createHudSlot, removeHudSlot } from '../minigames/index.js';
import { initSortie, updateSortie, finishSortie, disposeSortie } from '../minigames/sortie.js';
import { upgrades, unlockLevel } from '../idle.js';
import { DIALOGUES, MONOLOGUES, VESTIGES, SONAR_NODES, SONAR_FIXED, SONAR_COMPLETION } from '../dialogues.js';
import { getLastMainLevel, currentLevel } from '../levelManager.js';
import { save } from '../saveManager.js';
import { LV, storyNext } from '../levelIds.js';

// Complétion sonar → débloque le niveau suivant de l'histoire (STORY_ORDER).
function _onSonarComplete() {
  unlockLevel(storyNext(LV.CITY));
  refreshPortalLocks(getLastMainLevel());
  save(currentLevel);
}

// LV.RESTAURANT = levels/levelRestaurant.js — un vrai petit bâtiment-vitrine dans
// la ville (pas un portail générique), échelle humaine pour trancher avec les
// tours, proche du spawn pour être facile à trouver. Zone réservée avant le
// placement des tours/blocs pour ne pas être noyée dedans.
const RESTAURANT_POS   = { x: 10, z: -26 };

// "Minijeu" vue de haut — pas un niveau à part : l'Hôte du restaurant appelle
// enterGtaView() puis recharge ce level (index 5) tel quel, juste avec la
// caméra basculée quasi à la verticale (léger angle gardé pour lire la
// perspective, façon GTA1/2 moderne). Le flag est consommé une seule fois par
// load() — la navigation normale (portails, points de niveau) garde la
// caméra habituelle. La ville s'y défend : créatures à abattre au rail
// shooter (minigames/sortie.js).
const GTA_DURATION = 60;
let _gtaViewPending = false;
let _gtaViewActive  = false;
let _gtaTimer       = 0;
let _vortexTime     = null; // { value: number } — uniform du sol vortex
let _floorIsVortex   = false; // état réel du matériau posé sur _terrainMesh, vs souhaité (gtaView OU upgrade permanent)
export function enterGtaView() { _gtaViewPending = true; }

const DUSK_TIME = 0.71 * CYCLE; // crépuscule — ciel orange-violet, soleil rasant

function H5(x, z) {
  return Math.sin(x * 0.04) * 0.15 + Math.sin(z * 0.038 + 0.5) * 0.12;
}

export const atmosphere = {
  fogColor:     0x06000C,
  fogNear:      22,
  fogFar:       92,
  dayTimeStart: 215,
  skyPreset:    'default',
};

// ── STATE ─────────────────────────────────────────────────────────────────────
let _origTerrainMat = null;
let _terrainMesh    = null;
const _decorObjects  = [];
const _skylineRings  = [];
const _ambientLights = [];
const _kanjiTextures = [];
const _sakuraTrees   = [];
const _buildingRoofs = []; // { minX, maxX, minZ, maxZ, roofY } — pour heightFn
let _petalMesh  = null;
const _petalData = [];
let _droidNPC        = null;
let _director        = null;
let _mecano = null;
let _jukebox         = null;
let _droidBrotherNPC = null;
let _monolithNPC2    = null;
let _restaurantDoorNPC       = null;
let _redBallNPC              = null;
let _unregisterRestaurantZone = null;
let _restaurantCooldown       = 0;

const KANJIS    = ['東', '京', '夢', '光', '愛', '星', '空', '風', '電', '音', '命', '夜', '霧', '塔', '都', '蛍', '影', '波', '炎', '龍'];
const _NEON_COLS = [0xFF00AA, 0x00FFDD, 0xAA00FF, 0xFF5500, 0x0099FF, 0xFFCC00, 0xFF2266, 0x00FFAA];

function track(obj) { _decorObjects.push(obj); }
function basicNeon(col) { return new THREE.MeshBasicMaterial({ color: col }); }
function darkPhong(col) { return new THREE.MeshPhongMaterial({ color: col, flatShading: true }); }
function safePos(range, minCenter) {
  let v; do { v = rr(-range, range); } while (Math.abs(v) < minCenter); return v;
}

// Zones occupées par les bâtiments/lampadaires — pour éviter que les arbres poussent dedans
const _takenSpots = [];
function claimSpot(cx, cz, r) { _takenSpots.push({ cx, cz, r }); }
function isFreeForTree(cx, cz, r) {
  for (const s of _takenSpots) {
    const dx = cx - s.cx, dz = cz - s.cz;
    if (dx * dx + dz * dz < (r + s.r) * (r + s.r)) return false;
  }
  return true;
}
// isFreeForTree = bâtiments/lampadaires déjà posés cette frame-ci (claimSpot).
// isFreeSpot = tout le reste (occupiedPositions + zones d'exclusion enregistrées
// en tout début de load(), comme celle du restaurant) — sans ce second check un
// arbre pouvait pousser en plein dans la vitrine.
function freeTreePos(range, minCenter, treeR, maxTries = 20) {
  for (let i = 0; i < maxTries; i++) {
    const x = safePos(range, minCenter), z = safePos(range, minCenter);
    if (isFreeForTree(x, z, treeR) && isFreeSpot(x, z, treeR)) return { x, z };
  }
  return { x: safePos(range, minCenter), z: safePos(range, minCenter) };
}

// ── CANVAS KANJI ──────────────────────────────────────────────────────────────
function _kanjiCanvas(char, hexCol) {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S; canvas.height = S;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, S, S);
  const hex = '#' + hexCol.toString(16).padStart(6, '0');
  ctx.shadowColor = hex; ctx.shadowBlur = 26;
  ctx.fillStyle   = hex;
  ctx.font        = `bold ${Math.round(S * 0.72)}px serif`;
  ctx.textAlign   = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(char, S / 2, S / 2 + 4);
  const tex = new THREE.CanvasTexture(canvas);
  _kanjiTextures.push(tex);
  return tex;
}

// Nettement plus clair que le corps des bâtiments (0x14..0x1A) — sinon vu de
// dessus (mode GTA), sol et toits se confondent et la rue devient illisible.
const NORMAL_FLOOR_COL = 0x2E1850;

// Sol vortex — vue de dessus (enterGtaView) OU achat permanent dans le shop
// (upgrades.vortexFloor, cf idle.js/shop.js) : une vraie couleur/texture à
// part plutôt qu'un simple ton plus clair. Coordonnées MONDE (pas l'UV du
// plan, étiré sur 240u) pour que la spirale garde une échelle cohérente quel
// que soit l'endroit où le joueur se trouve.
function _makeVortexMaterial() {
  const uniforms = { uTime: { value: 0 } };
  _vortexTime = uniforms.uTime;
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec2 vWorldXZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldXZ = wp.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vWorldXZ; // .x = X monde, .y = Z monde
      uniform float uTime;
      void main() {
        float r = length(vWorldXZ);
        float a = atan(vWorldXZ.y, vWorldXZ.x);
        float spiral = sin(r * 0.4 - a * 3.0 - uTime * 1.3);
        float rings  = smoothstep(0.1, 1.0, spiral);
        vec3 base = vec3(0.07, 0.015, 0.16);
        vec3 glow = vec3(0.58, 0.16, 0.90);
        vec3 col  = mix(base, glow, rings);
        col *= 1.0 - smoothstep(20.0, 140.0, r) * 0.35;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

// ── SOL ───────────────────────────────────────────────────────────────────────
function buildTerrain() {
  const geo  = new THREE.PlaneGeometry(240, 240, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: NORMAL_FLOOR_COL, shininess: 60, specular: 0x330044 }));
  scene.add(mesh);
  return mesh;
}

// Bascule le matériau du sol entre normal et vortex, en ne recréant rien si
// l'état souhaité est déjà en place (appelé chaque frame depuis animateCity).
function _applyFloorMode(vortex) {
  if (!_terrainMesh || vortex === _floorIsVortex) return;
  _floorIsVortex = vortex;
  const old = _terrainMesh.material;
  _terrainMesh.material = vortex
    ? _makeVortexMaterial()
    : new THREE.MeshPhongMaterial({ color: NORMAL_FLOOR_COL, shininess: 60, specular: 0x330044 });
  old.dispose();
  if (!vortex) _vortexTime = null;
}

function buildGrid() {
  const g = new THREE.Group();
  const STEP = 20, HALF = 110, COUNT = Math.floor(HALF / STEP);
  for (let i = -COUNT; i <= COUNT; i++) {
    const p = i * STEP, main = i % 3 === 0;
    const col = main ? 0x5500CC : 0x220044, thick = main ? 0.22 : 0.10, len = HALF * 2;
    const vl = new THREE.Mesh(new THREE.BoxGeometry(thick, 0.03, len), basicNeon(col));
    vl.position.set(p, 0.015, 0); g.add(vl);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(len, 0.03, thick), basicNeon(col));
    hl.position.set(0, 0.015, p); g.add(hl);
  }
  scene.add(g); return g;
}

// ── SKYLINE RINGS ─────────────────────────────────────────────────────────────
function buildSkylineRing(R, lean, colHex, heightFn) {
  const SEGS = 140, verts = [], idx = [];
  for (let i = 0; i <= SEGS; i++) {
    const a = (i / SEGS) * Math.PI * 2;
    verts.push(Math.cos(a) * R, -6, Math.sin(a) * R);
    verts.push(Math.cos(a) * (R - lean), heightFn(a), Math.sin(a) * (R - lean));
  }
  for (let i = 0; i < SEGS; i++) {
    const b = i * 2;
    idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: colHex, flatShading: true, side: THREE.DoubleSide }));
  scene.add(mesh); return mesh;
}

function _hBack(a)  { return Math.max(6,  28 + Math.sin(a*4+0.4)*22 + Math.sin(a*9+1.8)*14 + Math.sin(a*20+3.2)*6  + Math.sin(a*44+1.0)*2); }
function _hMid(a)   { return Math.max(5,  20 + Math.sin(a*7+2.3)*14 + Math.sin(a*16+0.9)*9 + Math.sin(a*33+4.1)*4  + Math.sin(a*65+2.0)*1.5); }
function _hFront(a) { return Math.max(4,  14 + Math.sin(a*12+1.6)*9 + Math.sin(a*26+3.5)*6 + Math.sin(a*51+0.8)*3  + Math.sin(a*88+2.2)*1); }

// ── TOUR — kanji sur façade ───────────────────────────────────────────────────
function makeTower(cx, cz) {
  const g = new THREE.Group();
  const w = rr(3.5, 10), d = rr(3, 8.5), h = rr(12, 55);

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), darkPhong(rp([0x141428, 0x181838, 0x101025, 0x1A1A35])));
  body.position.y = h * 0.5; g.add(body);

  const strips = 1 + Math.floor(rr(0, 4));
  for (let i = 0; i < strips; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.09, d + 0.06), basicNeon(rp(_NEON_COLS)));
    s.position.y = rr(h * 0.06, h * 0.94); g.add(s);
  }

  if (Math.random() < 0.4) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.07, h * rr(0.35, 1.0), 0.07), basicNeon(rp(_NEON_COLS)));
    edge.position.set((Math.random() < 0.5 ? 1 : -1) * (w * 0.5 + 0.02), h * 0.5, 0); g.add(edge);
  }

  let totalH = h;

  if (Math.random() < 0.45) {
    const aH = rr(1.5, 6);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.13, aH, 5), darkPhong(0x222244));
    ant.position.y = h + aH * 0.5; g.add(ant);
    const blink = new THREE.Mesh(new THREE.SphereGeometry(0.09, 5, 4), basicNeon(0xFF1100));
    blink.position.y = h + aH; g.add(blink);
    totalH = Math.max(totalH, h + aH);
  }

  if (Math.random() < 0.3) {
    const tw = w * rr(0.4, 0.7), td = d * rr(0.4, 0.7), th = rr(4, 12);
    const top = new THREE.Mesh(new THREE.BoxGeometry(tw, th, td), darkPhong(0x141428));
    top.position.y = h + th * 0.5; g.add(top);
    const ts = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.05, 0.08, td + 0.05), basicNeon(rp(_NEON_COLS)));
    ts.position.y = h + th; g.add(ts);
    totalH = Math.max(totalH, h + th);
  }

  // Kanji en colonne verticale sur façade (style enseigne japonaise)
  if (Math.random() < 0.90) {
    const colHex = rp(_NEON_COLS);
    const pSize  = Math.min(w, d) * rr(0.38, 0.62);
    const maxK   = Math.max(2, Math.floor((h * 0.78) / (pSize * 1.08)));
    const nKanji = Math.min(maxK, 2 + Math.floor(Math.random() * 5));
    const face   = Math.floor(Math.random() * 4);
    const yBase  = h * 0.08 + pSize * 0.5;
    for (let k = 0; k < nKanji; k++) {
      const char  = KANJIS[Math.floor(Math.random() * KANJIS.length)];
      const tex   = _kanjiCanvas(char, colHex);
      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(pSize, pSize),
        new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, transparent: true })
      );
      const yPos = yBase + k * pSize * 1.08;
      if      (face === 0) { panel.position.set(0, yPos,  d * 0.5 + 0.06); }
      else if (face === 1) { panel.position.set(0, yPos, -d * 0.5 - 0.06); panel.rotation.y = Math.PI; }
      else if (face === 2) { panel.position.set( w * 0.5 + 0.06, yPos, 0); panel.rotation.y = -Math.PI / 2; }
      else                 { panel.position.set(-w * 0.5 - 0.06, yPos, 0); panel.rotation.y =  Math.PI / 2; }
      g.add(panel);
    }
    // Bande néon au sol, pied de l'immeuble
    const baseStrip = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.05, 0.08, 0.10),
      basicNeon(colHex)
    );
    if      (face === 0) { baseStrip.position.set(0, 0.06,  d * 0.5 + 0.04); }
    else if (face === 1) { baseStrip.position.set(0, 0.06, -d * 0.5 - 0.04); }
    else if (face === 2) { baseStrip.position.set( w * 0.5 + 0.04, 0.06, 0); baseStrip.rotation.y = Math.PI / 2; }
    else                 { baseStrip.position.set(-w * 0.5 - 0.04, 0.06, 0); baseStrip.rotation.y = Math.PI / 2; }
    g.add(baseStrip);
  }

  const baseY = H5(cx, cz);
  g.position.set(cx, baseY, cz);
  scene.add(g);
  addBoxCollider(cx, cz, w * 0.5 + 0.15, d * 0.5 + 0.15, baseY + totalH);
  claimSpot(cx, cz, Math.max(w, d) * 0.5);
  // roofY = toit plat principal (h), hasExtension = vrai si quelque chose dépasse
  _buildingRoofs.push({ minX: cx - w * 0.5, maxX: cx + w * 0.5, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, roofY: baseY + h, hasExtension: totalH > h });
  return g;
}

// ── BLOC BAS ──────────────────────────────────────────────────────────────────
function makeBlock(cx, cz) {
  const g = new THREE.Group();
  const w = rr(5, 18), d = rr(5, 15), h = rr(1.5, 7);
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), darkPhong(rp([0x141428, 0x181835, 0x101025])));
  body.position.y = h * 0.5; g.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.06, d + 0.04), basicNeon(rp(_NEON_COLS)));
  roof.position.y = h; g.add(roof);
  if (Math.random() < 0.55) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(w * rr(0.4, 0.85), 0.07, d + 0.04), basicNeon(rp(_NEON_COLS)));
    s.position.y = rr(h * 0.3, h * 0.8); g.add(s);
  }
  // Kanji en colonne sur façade (60% des blocs)
  if (Math.random() < 0.60) {
    const colHex = rp(_NEON_COLS);
    const pSize  = Math.min(w, h) * rr(0.42, 0.72);
    const maxK   = Math.max(1, Math.floor((h * 0.80) / (pSize * 1.08)));
    const nKanji = Math.min(maxK, 1 + Math.floor(Math.random() * 3));
    const face   = Math.floor(Math.random() * 4);
    const yBase  = h * 0.10 + pSize * 0.5;
    for (let k = 0; k < nKanji; k++) {
      const char  = KANJIS[Math.floor(Math.random() * KANJIS.length)];
      const tex   = _kanjiCanvas(char, colHex);
      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(pSize, pSize),
        new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, transparent: true })
      );
      const yPos = yBase + k * pSize * 1.08;
      if      (face === 0) { panel.position.set(0, yPos,  d * 0.5 + 0.05); }
      else if (face === 1) { panel.position.set(0, yPos, -d * 0.5 - 0.05); panel.rotation.y = Math.PI; }
      else if (face === 2) { panel.position.set( w * 0.5 + 0.05, yPos, 0); panel.rotation.y = -Math.PI / 2; }
      else                 { panel.position.set(-w * 0.5 - 0.05, yPos, 0); panel.rotation.y =  Math.PI / 2; }
      g.add(panel);
    }
    // Bande néon au sol côté façade kanji
    const baseStrip = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.04, 0.07, 0.09),
      basicNeon(colHex)
    );
    if      (face === 0) { baseStrip.position.set(0, 0.05,  d * 0.5 + 0.03); }
    else if (face === 1) { baseStrip.position.set(0, 0.05, -d * 0.5 - 0.03); }
    else if (face === 2) { baseStrip.position.set( w * 0.5 + 0.03, 0.05, 0); baseStrip.rotation.y = Math.PI / 2; }
    else                 { baseStrip.position.set(-w * 0.5 - 0.03, 0.05, 0); baseStrip.rotation.y = Math.PI / 2; }
    g.add(baseStrip);
  }
  const baseY = H5(cx, cz);
  g.position.set(cx, baseY, cz);
  scene.add(g);
  addBoxCollider(cx, cz, w * 0.5 + 0.15, d * 0.5 + 0.15, baseY + h);
  claimSpot(cx, cz, Math.max(w, d) * 0.5);
  _buildingRoofs.push({ minX: cx - w * 0.5, maxX: cx + w * 0.5, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, roofY: baseY + h });
  return g;
}

// ── SAKURA ────────────────────────────────────────────────────────────────────
const _PINK_COLS = [0xFFCCDD, 0xFFAACC, 0xFFBBD5, 0xFFDDEE, 0xFF99BB];

function makeSakura(cx, cz) {
  const g = new THREE.Group();
  const trH = rr(4, 7);
  const trMat = darkPhong(0x1A0A0A);

  // Tronc
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, trH, 6), trMat);
  trunk.position.y = trH * 0.5; trunk.rotation.z = rr(-0.12, 0.12); g.add(trunk);

  // 2-3 branches obliques
  for (let b = 0; b < 2 + Math.floor(Math.random() * 2); b++) {
    const bH = rr(1.5, 3);
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.11, bH, 5), trMat.clone());
    const ba = (b / 3) * Math.PI * 2 + rr(-0.4, 0.4);
    br.position.set(Math.cos(ba) * 0.5, trH * rr(0.55, 0.88), Math.sin(ba) * 0.5);
    br.rotation.z = Math.cos(ba) * 0.55; br.rotation.x = Math.sin(ba) * 0.55;
    g.add(br);
  }

  // Bouquets de fleurs — IcosahedronGeometry basse résolution
  const blossMat = new THREE.MeshBasicMaterial({ color: rp(_PINK_COLS), transparent: true, opacity: rr(0.72, 0.92), depthWrite: false });
  for (let b = 0; b < 4 + Math.floor(Math.random() * 5); b++) {
    const r    = rr(0.7, 1.5);
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), blossMat.clone());
    const ba   = (b / 6) * Math.PI * 2 + rr(-0.6, 0.6);
    blob.position.set(Math.cos(ba) * rr(0.4, 1.4), trH + rr(-0.3, 1.4), Math.sin(ba) * rr(0.4, 1.4));
    g.add(blob);
  }

  g.position.set(cx, H5(cx, cz), cz);
  scene.add(g);
  return { group: g, x: cx, z: cz, baseY: H5(cx, cz) + trH };
}

// ── PÉTALES — InstancedMesh (1 draw call pour tous) ──────────────────────────
const PETAL_COUNT = 480;

function buildPetals(treeData) {
  if (!treeData.length) return;
  // Crée le mesh une seule fois — le réutilise au rechargement pour éviter les bugs WebGL de dispose/recreate
  if (!_petalMesh) {
    const geo = new THREE.PlaneGeometry(0.16, 0.22);
    const mat = new THREE.MeshBasicMaterial({ color: 0xFFBBCE, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false });
    _petalMesh = new THREE.InstancedMesh(geo, mat, PETAL_COUNT);
    _petalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    _petalMesh.frustumCulled = false;
    scene.add(_petalMesh);
  }
  _petalMesh.visible = true;
  _petalData.length = 0;
  _dummy.scale.set(1, 1, 1);

  for (let i = 0; i < PETAL_COUNT; i++) {
    const t = treeData[Math.floor(Math.random() * treeData.length)];
    const p = {
      x: t.x + rr(-2.5, 2.5), y: t.baseY + rr(0, 3), z: t.z + rr(-2.5, 2.5),
      vx: rr(-0.4, 0.4), vy: rr(-0.1, 0.2), vz: rr(-0.4, 0.4),
      rx: Math.random() * Math.PI * 2, ry: Math.random() * Math.PI * 2, rz: Math.random() * Math.PI * 2,
      rvx: rr(-1.2, 1.2), rvy: rr(-0.8, 0.8),
      treeX: t.x, treeZ: t.z, treeY: t.baseY,
      phase: Math.random() * Math.PI * 2,
    };
    _petalData.push(p);
    _dummy.position.set(p.x, p.y, p.z);
    _dummy.rotation.set(p.rx, p.ry, p.rz);
    _dummy.updateMatrix();
    _petalMesh.setMatrixAt(i, _dummy.matrix);
  }
  _petalMesh.instanceMatrix.needsUpdate = true;
}

// ── LAMPADAIRE ────────────────────────────────────────────────────────────────
function makeNeonPost(cx, cz, withLight) {
  const g   = new THREE.Group();
  const pH  = rr(5, 9);
  const col = rp(_NEON_COLS);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, pH, 5), darkPhong(0x1A1A2A));
  pole.position.y = pH * 0.5; g.add(pole);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 0.28), basicNeon(col));
  head.position.set(0.3, pH, 0); g.add(head);
  if (withLight) {
    const pl = new THREE.PointLight(col, 7.0, 11);
    pl.position.set(0.3, 1.4, 0); g.add(pl);
  }
  g.position.set(cx, H5(cx, cz), cz);
  scene.add(g);
  claimSpot(cx, cz, 1.0);
  return g;
}

// ── PONT ──────────────────────────────────────────────────────────────────────
function makeBridge(cx, cz) {
  const g = new THREE.Group();
  const len = rr(22, 52), bH = rr(4, 10), bD = rr(3, 6.5);
  const road = new THREE.Mesh(new THREE.BoxGeometry(len, 0.28, bD), darkPhong(0x181830));
  road.position.y = bH; g.add(road);
  const pc = Math.max(2, Math.floor(len / 10));
  for (let i = 0; i <= pc; i++) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.36, bH, 0.36), darkPhong(0x1E1E38));
    pillar.position.set(-len * 0.5 + i * (len / pc), bH * 0.5, 0); g.add(pillar);
  }
  const col = rp(_NEON_COLS);
  [-1, 1].forEach(s => {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(len + 0.08, 0.05, 0.05), basicNeon(col));
    stripe.position.set(0, bH + 0.16, s * (bD * 0.5 + 0.05)); g.add(stripe);
  });
  g.rotation.y = Math.random() * Math.PI * 2;
  g.position.set(cx, H5(cx, cz), cz);
  scene.add(g); return g;
}

// ── DROID NPC ─────────────────────────────────────────────────────────────────
function _buildDroidMesh(chestCol, visorCol, haloCol, glowCol) {
  const g = new THREE.Group();
  [-0.22, 0.22].forEach(ox => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.0, 0.24), darkPhong(0x141428)); l.position.set(ox, 0.5, 0); g.add(l); });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.1, 0.48), darkPhong(0x141428)); body.position.y = 1.55; g.add(body);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.50), basicNeon(chestCol)); chest.position.set(0, 1.65, 0); g.add(chest);
  [-0.55, 0.55].forEach(ox => { const a = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.82, 0.20), darkPhong(0x141428)); a.position.set(ox, 1.55, 0); a.rotation.z = ox < 0 ? 0.12 : -0.12; g.add(a); });
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.48, 0.48), darkPhong(0x141428)); head.position.y = 2.35; g.add(head);
  const visorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.07), basicNeon(visorCol)); visorMesh.position.set(0, 2.35, 0.28); g.add(visorMesh);
  const haloMat = new THREE.MeshBasicMaterial({ color: haloCol, transparent: true, opacity: 0.13, side: THREE.BackSide });
  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 8), haloMat); halo.position.y = 1.5; g.add(halo);
  const ringMat = new THREE.MeshBasicMaterial({ color: haloCol, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.45, 32), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; g.add(ring);
  const bodyGlow = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.12, 0.50), new THREE.MeshPhongMaterial({ color: 0x001A00, emissive: glowCol, emissiveIntensity: 0.6, transparent: true, opacity: 0.55, side: THREE.BackSide }));
  bodyGlow.position.y = 1.55; g.add(bodyGlow);
  const pl = new THREE.PointLight(chestCol, 2.8, 14); pl.position.y = 2.0; g.add(pl);
  return { g, visorMesh };
}

function makeDroid(x, z) {
  const { g, visorMesh } = _buildDroidMesh(0xAA00FF, 0x00FFDD, 0xAA00FF, 0x6600CC);
  g.position.set(x, H5(x, z), z);
  scene.add(g); occupiedPositions.push({ x, z });

  const npc = {
    mesh: g, visorMesh,
    name: "Frère droide 1",
    lines: DIALOGUES.l5_frere_droide_1,
    lineIndex: 0, type: 'immobile', visible: true, hitR: 0.5, gameModule: null,
  };

  // onDialogueEnd vide — le comportement post-frère est géré via customOpen (set par makeDroidBrother)
  npc.onDialogueEnd = () => {};

  npcs.push(npc); return npc;
}

function makeDroidBrother(x, y, z) {
  const { g, visorMesh } = _buildDroidMesh(0xFF6600, 0xFFFF00, 0xFF6600, 0x883300);
  g.position.set(x, y, z);
  scene.add(g);

  const npc = {
    mesh: g, visorMesh,
    name: "Frère droide 2",
    lines: DIALOGUES.l5_frere_droide_2,
    lineIndex: 0, type: 'immobile', visible: true, hitR: 0.5, gameModule: null,
  };

  npcs.push(npc); return npc;
}

// ── BÂTIMENT DU RESTAURANT ────────────────────────────────────────────────────
// Toit pagode à étages (débordant largement des murs) au lieu d'un toit plat —
// silhouette radicalement différente des tours/blocs de la ville, cohérent
// avec "structure bien plus ancienne que tout ce qui l'entoure". Teinte ambre
// chaude (RESTAURANT_COL) pour trancher avec la palette froide (_NEON_COLS).
//
// Pas de rotation — addBoxCollider (collision.js) est un AABB non-orientable ;
// tourner le mesh visuel désynchronise la porte visible de son collider, qui
// finit par bloquer l'accès. RESTAURANT_POS est choisi (z très négatif, x
// modéré) pour que la façade posée sur la face +Z locale fasse déjà face au
// spawn sans rotation.
const RESTAURANT_COL = 0xFFAA33;
const ROOF_COL       = 0x8A2020;

function makeRestaurantBuilding(cx, cz) {
  const g = new THREE.Group();
  const w = 13, d = 10, h = 7;
  const baseY = H5(cx, cz);

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), darkPhong(0x241A2E));
  body.position.y = h * 0.5; g.add(body);

  const baseStrip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.09, 0.12), basicNeon(RESTAURANT_COL));
  baseStrip.position.set(0, 0.06, d * 0.5 + 0.06); g.add(baseStrip);

  // Toit pagode — deux étages qui débordent, plus une flèche.
  const roofMat = new THREE.MeshPhongMaterial({ color: ROOF_COL, flatShading: true, shininess: 20 });
  function roofTier(y, rw, rd, th) {
    const tier = new THREE.Mesh(new THREE.BoxGeometry(rw, th, rd), roofMat);
    tier.position.y = y; g.add(tier);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(rw + 0.1, 0.05, rd + 0.1), basicNeon(RESTAURANT_COL));
    edge.position.y = y - th * 0.5 - 0.03; g.add(edge);
  }
  roofTier(h + 0.5, w + 4.5, d + 3.5, 0.55);
  roofTier(h + 2.0, w + 2.0, d + 1.8, 0.5);
  const peak = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.4, 4), roofMat);
  peak.position.y = h + 3.1; g.add(peak);

  // Porte — cadre encastré + seuil lumineux, dimensions d'une vraie porte
  const doorW = 2.4, doorH = 3.6;
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.2, doorH + 0.14, 0.10), basicNeon(RESTAURANT_COL));
  doorFrame.position.set(0, doorH * 0.5, d * 0.5 + 0.05); g.add(doorFrame);
  const doorPanel = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), new THREE.MeshBasicMaterial({ color: 0x0A0610 }));
  doorPanel.position.set(0, doorH * 0.5, d * 0.5 + 0.09); g.add(doorPanel);

  // Lanternes de chaque côté de la porte
  [-1, 1].forEach(s => {
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), new THREE.MeshBasicMaterial({ color: RESTAURANT_COL }));
    lantern.position.set(s * (doorW * 0.5 + 0.9), doorH * 0.75, d * 0.5 + 0.5);
    g.add(lantern);
  });

  // Enseigne kanji "鮨" au-dessus de la porte
  const signTex = _kanjiCanvas('鮨', RESTAURANT_COL);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.6),
    new THREE.MeshBasicMaterial({ map: signTex, transparent: true, side: THREE.DoubleSide })
  );
  sign.position.set(0, doorH + 1.6, d * 0.5 + 0.08); g.add(sign);

  // Vitrine — plateaux qui tournent en continu (le service n'a jamais cessé)
  const beltGroup = new THREE.Group();
  const plateCols = [0xFF6688, 0x88FFCC, 0xFFD966];
  const PLATE_COUNT = 6;
  for (let i = 0; i < PLATE_COUNT; i++) {
    const a = (i / PLATE_COUNT) * Math.PI * 2;
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.05, 8),
      new THREE.MeshBasicMaterial({ color: rp(plateCols) })
    );
    plate.position.set(Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75);
    beltGroup.add(plate);
  }
  beltGroup.position.set(0, doorH * 0.5, d * 0.5 + 1.0);
  g.add(beltGroup);

  g.position.set(cx, baseY, cz);
  scene.add(g);
  enableShadows(g);
  addBoxCollider(cx, cz, w * 0.5 + 0.1, d * 0.5 + 0.1, baseY + h);
  claimSpot(cx, cz, 11);

  // Point d'interaction indépendant du centre du bâtiment (bien plus grand que
  // les anciens NPC ponctuels) — posé juste devant le seuil, garantit qu'on
  // rentre dans TALK_DIST (4.5u) quelle que soit la taille de la façade.
  const anchor = new THREE.Object3D();
  anchor.position.set(cx, baseY, cz + d * 0.5 + 2.0);
  scene.add(anchor);

  const npc = {
    mesh: anchor, name: 'Entrée du restaurant', beltGroup, buildingGroup: g,
    lines: [], lineIndex: 0, type: 'immobile', visible: true, gameModule: null,
    raceState: null, pacteState: null,
    customOpen: () => { window._loadLevel(LV.RESTAURANT); },
  };
  npcs.push(npc);
  return npc;
}

// ── DISPOSE ───────────────────────────────────────────────────────────────────
function disposeObject(obj) {
  if (obj.geometry) obj.geometry.dispose();
  if (obj.material) { if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose()); else obj.material.dispose(); }
}
function disposeGroup(obj) { obj.traverse(c => { if (c.isMesh) disposeObject(c); }); scene.remove(obj); }

// ── COURONNE PÉRIPHÉRIQUE ─────────────────────────────────────────────────────
function buildPerimeterRing(innerR, outerR, count) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + rr(-0.18, 0.18);
    let tx, tz, tries = 0;
    do {
      const r = rr(innerR, outerR);
      tx = Math.cos(angle) * r; tz = Math.sin(angle) * r;
      tries++;
    } while (!isFreeSpot(tx, tz, 6) && tries < 15);
    if (!isFreeSpot(tx, tz, 6)) continue;
    track(i % 5 === 0 ? makeBlock(tx, tz) : makeTower(tx, tz));
    occupiedPositions.push({ x: tx, z: tz });
  }
}

// ── LOAD ──────────────────────────────────────────────────────────────────────
export function load(_scene) {
  triggerMonologue(MONOLOGUES.l5_arrival, 'l5_arrival');
  triggerMonologue(MONOLOGUES.l9_arrival, 'l9_arrival'); // ex-island : trop tôt depuis qu'island est 3e dans l'histoire

  if (_gtaViewPending) {
    _gtaViewPending = false;
    _gtaViewActive  = true;
    _gtaTimer       = GTA_DURATION;
    // ~99% à la verticale — cos(camPhi) minuscule mais pas nul, juste assez
    // de décalage latéral pour lire la perspective (pas un vrai plan orthographique).
    setCamPhi(1.40);
    setPhiRangeOverride([1.35, 1.45]);
    setCamDistOverride(28);
    createHudSlot('gta',
      `<div class="mg-timer" id="mg-gta-timer">${GTA_DURATION.toFixed(1)}</div>` +
      `<div class="mg-label">retour au restaurant</div>`
    );
  }
  initSonar({
    heightFn: H5,
    color: 0xFF44DD,
    hardcore: 'sonar-hardcore-city',
    pitch: [-1.63, -1.63, -6.01], // pings sur E (city.mp3 en E mineur)
    nodes: [
      { x:  32, z: -18, text: SONAR_FIXED.city[0], reward: 1200 },
      { x: -28, z:  30, text: SONAR_FIXED.city[1], reward: 1200 },
      { x:  15, z: -45, text: SONAR_FIXED.city[2], reward: 1200 },
      { x: -40, z:  12, text: SONAR_FIXED.city[3], reward: 1200 },
    ],
    completion: { text: SONAR_COMPLETION.city, reward: 1200 },
    onComplete: _onSonarComplete,
  });
  addSonarTextNodes(SONAR_NODES.city);
  _monolithNPC2 = makeMonolith(-18, 22, H5, VESTIGES.l5_monolith_2);
  lockDayTime(DUSK_TIME);

  // Réservé avant les tours/blocs procéduraux ci-dessous pour que la porte ne
  // se retrouve pas noyée dans un immeuble.
  _unregisterRestaurantZone = registerExclusionZone(RESTAURANT_POS.x, RESTAURANT_POS.z, 14);

  _origTerrainMat       = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });
  _terrainMesh          = buildTerrain();
  _floorIsVortex        = false;
  if (_gtaViewActive || upgrades.vortexFloor === 2) _applyFloorMode(true);
  track(buildGrid());

  _skylineRings.push(buildSkylineRing(148, 18, 0x0C001E, _hBack));
  _skylineRings.push(buildSkylineRing(115, 14, 0x100026, _hMid));
  _skylineRings.push(buildSkylineRing(88,  11, 0x14002E, _hFront));

  // Clusters intérieurs — isFreeSpot respecte la zone d'exclusion du restaurant
  // (et les emplacements déjà pris), sinon la tour peut se poser dessus et
  // bloquer l'accès à la porte.
  for (let c = 0; c < 13; c++) {
    const cx = safePos(58, 12), cz = safePos(58, 12);
    for (let i = 0; i < 4 + Math.floor(Math.random() * 4); i++) {
      const tx = cx + rr(-9, 9), tz = cz + rr(-9, 9);
      if (Math.sqrt(tx*tx + tz*tz) < 8) continue;
      if (!isFreeSpot(tx, tz, 6)) continue;
      track(makeTower(tx, tz)); occupiedPositions.push({ x: tx, z: tz });
    }
  }
  for (let i = 0; i < 26; i++) {
    let tx, tz, tries = 0;
    do { tx = safePos(65, 8); tz = safePos(65, 8); tries++; } while (!isFreeSpot(tx, tz, 6) && tries < 20);
    if (!isFreeSpot(tx, tz, 6)) continue;
    track(makeTower(tx, tz)); occupiedPositions.push({ x: tx, z: tz });
  }
  for (let i = 0; i < 28; i++) {
    let bx, bz, tries = 0;
    do { bx = safePos(65, 8); bz = safePos(65, 8); tries++; } while (!isFreeSpot(bx, bz, 6) && tries < 20);
    if (!isFreeSpot(bx, bz, 6)) continue;
    track(makeBlock(bx, bz)); occupiedPositions.push({ x: bx, z: bz });
  }

  // Couronnes extérieures — 3 anneaux denses
  buildPerimeterRing(66, 73, 36);
  buildPerimeterRing(74, 81, 30);
  buildPerimeterRing(82, 89, 24);

  // Lampadaires — posés avant les arbres pour qu'ils soient dans les zones réservées
  for (let i = 0; i < 30; i++) {
    let px, pz, tries = 0;
    do { px = rr(-64, 64); pz = rr(-64, 64); tries++; } while (!isFreeSpot(px, pz, 4) && tries < 15);
    if (!isFreeSpot(px, pz, 4)) continue;
    track(makeNeonPost(px, pz, i % 4 === 0));
    occupiedPositions.push({ x: px, z: pz });
  }

  // Sakura — placement libre, évite les bâtiments, lampadaires et zones réservées
  for (let i = 0; i < 36; i++) {
    const { x: sx, z: sz } = freeTreePos(55, 6, 1.5);
    const data = makeSakura(sx, sz);
    _sakuraTrees.push(data);
    track(data.group);
  }
  buildPetals(_sakuraTrees);
  for (let i = 0; i < 7; i++) {
    let bx, bz, tries = 0;
    do { bx = rr(-56, 56); bz = rr(-56, 56); tries++; } while (!isFreeSpot(bx, bz, 8) && tries < 15);
    if (!isFreeSpot(bx, bz, 8)) continue;
    track(makeBridge(bx, bz));
    occupiedPositions.push({ x: bx, z: bz });
  }

  _droidNPC = makeDroid(-18, -20);

  // Frère sur le toit plat le plus haut (sans extension pour qu'il soit visible)
  if (_buildingRoofs.length > 0) {
    const clean = _buildingRoofs.filter(b => !b.hasExtension);
    const pool  = clean.length > 0 ? clean : _buildingRoofs;
    const tallest = pool.reduce((best, b) => b.roofY > best.roofY ? b : best);
    const bx = (tallest.minX + tallest.maxX) / 2;
    const bz = (tallest.minZ + tallest.maxZ) / 2;
    _droidBrotherNPC = makeDroidBrother(bx, tallest.roofY, bz);
  }
  _director = makeDirector(0, { near: true });
  _jukebox  = makeJukebox(5, { far: true });
  _mecano   = makeMecano();
  _restaurantDoorNPC = makeRestaurantBuilding(RESTAURANT_POS.x, RESTAURANT_POS.z);

  let rbx, rbz, rbTries = 0;
  do { rbx = rr(-64, 64); rbz = rr(-64, 64); rbTries++; } while (!isFreeSpot(rbx, rbz, 8) && rbTries < 20);
  _redBallNPC = makeRedBall(rbx, rbz, 5);

  // Après les bâtiments : la sortie lit heightFn pour ne pas faire naître de créature dans un mur.
  if (_gtaViewActive) initSortie({ heightFn, duration: GTA_DURATION });
}

// ── UNLOAD ────────────────────────────────────────────────────────────────────
export function unload(_scene) {
  clearAmbientPool();
  disposeSortie();
  if (_gtaViewActive) {
    _gtaViewActive = false;
    resetCamPhi();
    setPhiRangeOverride(null);
    setCamDistOverride(null);
    setPortalsBlocked(false);
    removeHudSlot('gta');
    _vortexTime = null;
  }
  disposeSonar();
  unlockDayTime();
  clearColliders();
  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }
  if (_terrainMesh)    { disposeObject(_terrainMesh); scene.remove(_terrainMesh); _terrainMesh = null; }
  _decorObjects.forEach(o => disposeGroup(o)); _decorObjects.length = 0;
  _skylineRings.forEach(m => { disposeObject(m); scene.remove(m); }); _skylineRings.length = 0;
  _kanjiTextures.forEach(t => t.dispose()); _kanjiTextures.length = 0;
  _sakuraTrees.length = 0;
  if (_petalMesh) _petalMesh.visible = false;
  _petalData.length = 0;
  _ambientLights.forEach(pl => scene.remove(pl)); _ambientLights.length = 0;
  if (_droidNPC)        { disposeGroup(_droidNPC.mesh);        const i = npcs.indexOf(_droidNPC);        if (i >= 0) npcs.splice(i, 1); _droidNPC = null; }
  if (_droidBrotherNPC) { disposeGroup(_droidBrotherNPC.mesh); const i = npcs.indexOf(_droidBrotherNPC); if (i >= 0) npcs.splice(i, 1); _droidBrotherNPC = null; }
  removeVestige(_monolithNPC2); _monolithNPC2 = null;
  if (_director) { _director.dispose(); _director = null; }
  if (_jukebox)  { _jukebox.dispose();  _jukebox  = null; }
  if (_mecano)   { _mecano.dispose();   _mecano   = null; }
  if (_restaurantDoorNPC) {
    disposeGroup(_restaurantDoorNPC.buildingGroup);
    scene.remove(_restaurantDoorNPC.mesh); // anchor d'interaction, pas de géométrie à disposer
    const i = npcs.indexOf(_restaurantDoorNPC); if (i >= 0) npcs.splice(i, 1);
    _restaurantDoorNPC = null;
  }
  if (_unregisterRestaurantZone) { _unregisterRestaurantZone(); _unregisterRestaurantZone = null; }
  if (_redBallNPC) {
    race.dispose(_redBallNPC);
    disposeGroup(_redBallNPC.mesh);
    const i = npcs.indexOf(_redBallNPC); if (i >= 0) npcs.splice(i, 1);
    _redBallNPC = null;
  }
  _restaurantCooldown = 0;
  occupiedPositions.length = 0;
  _takenSpots.length = 0;
  _buildingRoofs.length = 0;
}

// ── ANIMATE ───────────────────────────────────────────────────────────────────
export function animateCity(dt, now) {
  if (_droidNPC && _droidNPC.visorMesh)
    _droidNPC.visorMesh.material.color.setHex(Math.sin(now * 2.4) > 0 ? 0x00FFDD : 0x006655);
  if (_restaurantDoorNPC?.beltGroup) _restaurantDoorNPC.beltGroup.rotation.y = now * 0.6;

  // Sol vortex : vue de dessus OU achat permanent (upgrades.vortexFloor,
  // togglable depuis le shop pendant qu'on est déjà dans ce level) — vérifié
  // chaque frame pour réagir tout de suite si acheté/activé en cours de visite.
  _applyFloorMode(_gtaViewActive || upgrades.vortexFloor === 2);
  if (_floorIsVortex && _vortexTime) _vortexTime.value = now;

  if (_gtaViewActive) {
    // Portails coupés en vue de dessus — pas question de sortir de la ville
    // par un portail classique pendant le décompte (cf CLAUDE.md/portals.js).
    setPortalsVisible(false);
    setPortalsBlocked(true);

    _gtaTimer -= dt;
    const timerEl = document.getElementById('mg-gta-timer');
    if (timerEl) timerEl.textContent = Math.max(0, _gtaTimer).toFixed(1);
    if (updateSortie(dt)) { window._loadLevel(LV.RESTAURANT); return; }
    if (_gtaTimer <= 0) { finishSortie(); window._loadLevel(LV.RESTAURANT); }
  }
}

// Déclenchement au contact, comme les vrais portails (portals.js) — pas besoin
// d'appuyer sur E. L'anchor est déjà posé juste devant le seuil (cf
// makeRestaurantBuilding) ; le joueur, bloqué par le collider de la façade, ne
// peut de toute façon pas s'en approcher à moins de ~2.3u, donc un rayon de 3
// couvre toujours l'approche maximale.
export function updateRestaurantDoor(dt, playerPos) {
  if (_restaurantCooldown > 0) { _restaurantCooldown -= dt; return; }
  if (!_restaurantDoorNPC) return;
  const dx = playerPos.x - _restaurantDoorNPC.mesh.position.x;
  const dz = playerPos.z - _restaurantDoorNPC.mesh.position.z;
  if (Math.sqrt(dx * dx + dz * dz) < 2.0) {
    _restaurantCooldown = 2;
    window._loadLevel(LV.RESTAURANT);
  }
}

export function animatePetals(dt, now) {
  if (!_petalMesh) return;
  _dummy.scale.set(1, 1, 1); // vegetation.js peut laisser _dummy.scale corrompu
  const wind = Math.sin(now * 0.28) * 0.55;
  for (let i = 0; i < PETAL_COUNT; i++) {
    const p = _petalData[i];
    p.vx += (wind - p.vx) * 0.012 + Math.sin(now * 0.6 + p.phase) * 0.018 * dt;
    p.vz += Math.cos(now * 0.5 + p.phase + 1) * 0.014 * dt;
    p.vy  = Math.max(p.vy - 1.2 * dt, -0.9);
    p.x  += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.rx += p.rvx * dt; p.ry += p.rvy * dt;
    if (p.y < H5(p.x, p.z) + 0.05) {
      p.x = p.treeX + rr(-2.5, 2.5); p.y = p.treeY + rr(0.5, 4);
      p.z = p.treeZ + rr(-2.5, 2.5);
      p.vx = rr(-0.35, 0.35); p.vy = rr(-0.05, 0.25); p.vz = rr(-0.35, 0.35);
    }
    _dummy.position.set(p.x, p.y, p.z);
    _dummy.rotation.set(p.rx, p.ry, p.rz);
    _dummy.updateMatrix();
    _petalMesh.setMatrixAt(i, _dummy.matrix);
  }
  _petalMesh.instanceMatrix.needsUpdate = true;
}

export function swapTrees() {}
export function heightFn(x, z) {
  let y = H5(x, z);
  for (const b of _buildingRoofs) {
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
      if (b.roofY > y) y = b.roofY;
    }
  }
  return y;
}
