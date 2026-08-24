import * as THREE from 'three';
import { rr, rp, occupiedPositions, scene, terrainMesh_, _dummy } from '../world.js';
import { npcs, openDialogueRaw, closeDialogue } from '../npc.js';
import { getPlayer } from '../player.js';
import * as pacte from '../minigames/pacte.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { spawnPriest, removePriest } from '../priest.js';
import { initSonar, disposeSonar, addSonarTextNodes } from '../minigames/sonar.js';
import { makeMonolith, removeVestige } from '../vestiges.js';
import { addBoxCollider, clearColliders } from '../collision.js';
import { lockDayTime, unlockDayTime, CYCLE } from '../sky.js';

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
let _droidBrotherNPC = null;
let _priestNPC       = null;
let _monolithNPC2    = null;
let _priestTimer     = null;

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
function freeTreePos(range, minCenter, treeR, maxTries = 20) {
  for (let i = 0; i < maxTries; i++) {
    const x = safePos(range, minCenter), z = safePos(range, minCenter);
    if (isFreeForTree(x, z, treeR)) return { x, z };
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

// ── SOL ───────────────────────────────────────────────────────────────────────
function buildTerrain() {
  const geo  = new THREE.PlaneGeometry(240, 240, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: 0x0A001A, shininess: 60, specular: 0x330044 }));
  scene.add(mesh);
  return mesh;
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
    lines: ["Si tu le vois tu pourras aller dire à mon frère que la navette va bientôt partir ?"],
    lineIndex: 0, type: 'immobile', visible: true, gameModule: null,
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
    lines: ["Mon frère croit encore qu'on va décoller pour le nouveau monde, il est resté bloqué sur cette idée depuis des centaines de millers d'année. C'est fou. On nous a oublié, c'est tout."],
    lineIndex: 0, type: 'immobile', visible: true, gameModule: null,
  };

  npcs.push(npc); return npc;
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
    const r  = rr(innerR, outerR);
    const tx = Math.cos(angle) * r, tz = Math.sin(angle) * r;
    track(i % 5 === 0 ? makeBlock(tx, tz) : makeTower(tx, tz));
    occupiedPositions.push({ x: tx, z: tz });
  }
}

// ── LOAD ──────────────────────────────────────────────────────────────────────
export function load(_scene) {
  triggerMonologue('Zone urbaine. Deux entités en désaccord depuis une durée indéterminée. Pertinence pour la mission : nulle.', 'l5_arrival');
  initSonar({
    heightFn: H5,
    color: 0xFF44DD,
    nodes: [
      { x:  32, z: -18, text: 'Enseigne lumineuse active. Caractères : système d\'écriture non-répertorié. Contenu indéchiffrable. Transmission continue.', reward: 1200 },
      { x: -28, z:  30, text: 'Bâtiment vide. Polymères et alliages de composition inconnue. Aucune signature thermique intérieure détectée.', reward: 1200 },
      { x:  15, z: -45, text: 'Systèmes d\'échange toujours actifs. Aucun participant détecté. Les protocoles économiques tournent seuls.', reward: 1200 },
      { x: -40, z:  12, text: 'Pétale végétal. Espèce : Prunus serrulata probable. Aucun arbre dans le périmètre. Origine de la chute : indéterminée.', reward: 1200 },
    ],
  });
  addSonarTextNodes([
    'Les structures sont vides. Quelqu\'un les a construites. Personne ne s\'en souvient.',
    'Les pétales continuent de tomber. Il n\'y a plus d\'arbres.',
    'Les entités sont bloquées dans leur désaccord. Elles continuent quand même.',
    'Aucune activité économique. Aucun flux de données entrant. Je transmets dans le vide.',
    'La ville existait avant moi. Elle existera peut-être après.',
  ]);
  _monolithNPC2 = makeMonolith(-18, 22, H5, 'PROCHAINE NAVETTE — À QUAI');
  lockDayTime(DUSK_TIME);

  _origTerrainMat       = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });
  _terrainMesh          = buildTerrain();
  track(buildGrid());

  _skylineRings.push(buildSkylineRing(148, 18, 0x0C001E, _hBack));
  _skylineRings.push(buildSkylineRing(115, 14, 0x100026, _hMid));
  _skylineRings.push(buildSkylineRing(88,  11, 0x14002E, _hFront));

  // Clusters intérieurs
  for (let c = 0; c < 13; c++) {
    const cx = safePos(58, 12), cz = safePos(58, 12);
    for (let i = 0; i < 4 + Math.floor(Math.random() * 4); i++) {
      const tx = cx + rr(-9, 9), tz = cz + rr(-9, 9);
      if (Math.sqrt(tx*tx + tz*tz) < 8) continue;
      track(makeTower(tx, tz)); occupiedPositions.push({ x: tx, z: tz });
    }
  }
  for (let i = 0; i < 26; i++) {
    const tx = safePos(65, 8), tz = safePos(65, 8);
    track(makeTower(tx, tz)); occupiedPositions.push({ x: tx, z: tz });
  }
  for (let i = 0; i < 28; i++) {
    const bx = safePos(65, 8), bz = safePos(65, 8);
    track(makeBlock(bx, bz)); occupiedPositions.push({ x: bx, z: bz });
  }

  // Couronnes extérieures — 3 anneaux denses
  buildPerimeterRing(66, 73, 36);
  buildPerimeterRing(74, 81, 30);
  buildPerimeterRing(82, 89, 24);

  // Lampadaires — posés avant les arbres pour qu'ils soient dans les zones réservées
  for (let i = 0; i < 30; i++) track(makeNeonPost(rr(-64, 64), rr(-64, 64), i % 4 === 0));

  // Sakura — placement libre, évite les bâtiments et lampadaires
  for (let i = 0; i < 26; i++) {
    const { x: sx, z: sz } = freeTreePos(55, 6, 1.5);
    const data = makeSakura(sx, sz);
    _sakuraTrees.push(data);
    track(data.group);
  }
  buildPetals(_sakuraTrees);
  for (let i = 0; i < 7;  i++) track(makeBridge(rr(-56, 56), rr(-56, 56)));

  _droidNPC = makeDroid(-18, -20);

  const _priestDelay = 30000 + Math.random() * 60000;
  _priestTimer = setTimeout(() => { _priestNPC = spawnPriest(4, H5); }, _priestDelay);

  // Frère sur le toit plat le plus haut (sans extension pour qu'il soit visible)
  if (_buildingRoofs.length > 0) {
    const clean = _buildingRoofs.filter(b => !b.hasExtension);
    const pool  = clean.length > 0 ? clean : _buildingRoofs;
    const tallest = pool.reduce((best, b) => b.roofY > best.roofY ? b : best);
    const bx = (tallest.minX + tallest.maxX) / 2;
    const bz = (tallest.minZ + tallest.maxZ) / 2;
    _droidBrotherNPC = makeDroidBrother(bx, tallest.roofY, bz);
  }
}

// ── UNLOAD ────────────────────────────────────────────────────────────────────
export function unload(_scene) {
  clearAmbientPool();
  disposeSonar();
  clearTimeout(_priestTimer);
  removePriest(_priestNPC);
  _priestNPC = null;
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
  occupiedPositions.length = 0;
  _takenSpots.length = 0;
  _buildingRoofs.length = 0;
}

// ── ANIMATE ───────────────────────────────────────────────────────────────────
export function animateCity(now) {
  if (_droidNPC && _droidNPC.visorMesh)
    _droidNPC.visorMesh.material.color.setHex(Math.sin(now * 2.4) > 0 ? 0x00FFDD : 0x006655);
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
