import * as THREE from 'three';
import { scene, rr, isFreeSpot, occupiedPositions, enableShadows } from '../world.js';
import { terrainMesh_ } from '../world.js';
import { addCircleCollider } from '../collision.js';
import { setDayTime, CYCLE, dayTime } from '../sky.js';
import { closeDialogue, npcs, makeRedBall } from '../npc.js';
import { unlockLevel } from '../idle.js';
import { refreshPortalLocks } from '../portals.js';
import { getLastMainLevel, currentLevel } from '../levelManager.js';
import { save } from '../saveManager.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { initSonar, disposeSonar, addSonarTextNodes, getSonarRings } from '../minigames/sonar.js';
import { disposeSporeRain } from '../minigames/sporeRain.js';
import { initDesertWind, disposeDesertWind } from '../minigames/desertWind.js';
import { makeBuriedSphere, removeVestige } from '../vestiges.js';
import { makeDirector } from '../director.js';
import { makeJukebox } from '../jukebox.js';
import { makeMecano } from '../mecano.js';
import { openSphereRouge6Dialogue } from '../sphereRouge.js';
import * as race from '../minigames/race.js';
import { MONOLOGUES, VESTIGES, SONAR_NODES, SONAR_FIXED, SONAR_COMPLETION } from '../dialogues.js';
import { LV, storyNext } from '../levelIds.js';

// Complétion sonar → débloque le niveau suivant de l'histoire (STORY_ORDER).
function _onSonarComplete() {
  unlockLevel(storyNext(LV.DESERT));
  refreshPortalLocks(getLastMainLevel());
  save(currentLevel);
}

// ── TERRAIN ───────────────────────────────────────────────────────────────────
function _rawH(x, z) {
  const wx = x + Math.sin(z * 0.23 + 1.1) * 10.0 + Math.sin(x * 0.14 + z * 0.08) * 5.5;
  const wz = z + Math.sin(x * 0.18 + 0.7) *  9.0 + Math.sin(z * 0.11 - x * 0.06) * 4.0;
  const d1 = Math.pow(Math.abs(Math.sin(wx * 0.09 + wz * 0.04)), 0.65) * 5.5;
  const d2 = Math.pow(Math.abs(Math.sin(wz * 0.08 - wx * 0.05)), 0.65) * 3.8;
  const d3 = Math.sin(x * 0.05 + z * 0.04) * 3.5;
  const d4 = Math.sin(x * 0.17 + z * 0.12) * 1.2;
  return d1 + d2 + d3 + d4 - 4.5;
}

export function swapTrees() {}

export const atmosphere = {
  fogColor: 0xDDB060,
  fogNear:  28,
  fogFar:   90,
};

const OASES = [
  { x:  7, z: -9 },
  { x: -13, z: 13 },
  { x:  17, z: 19 },
];

const OASIS_R       = 12.0;
const OASIS_INNER   =  6.5;
const RIAD          = { x: -28, z: -22 }; // garde la zone plate dans heightFn
const RIAD_R        = 20.0;
const RIAD_INNER    =  8.5;
const MINARET       = { x: 42, z: -45 };
const MINARET_R     = 14.0;
const MINARET_INNER =  5.0;
const CAVE          = { x: 58, z: 62 };
const CAVE_R        =  9.0;
const CAVE_INNER    =  4.0;

function _flatBlend(d, inner, outer) {
  if (d >= outer)  return 0;
  if (d <= inner)  return 1;
  return (1 + Math.cos(Math.PI * (d - inner) / (outer - inner))) * 0.5;
}

export function heightFn(x, z) {
  let y = _rawH(x, z);
  for (const o of OASES) {
    const d = Math.hypot(x - o.x, z - o.z);
    const b = _flatBlend(d, OASIS_INNER, OASIS_R);
    if (b > 0) y = y * (1 - b) + _rawH(o.x, o.z) * b;
  }
  const dr = Math.hypot(x - RIAD.x, z - RIAD.z);
  const br = _flatBlend(dr, RIAD_INNER, RIAD_R);
  if (br > 0) y = y * (1 - br) + _rawH(RIAD.x, RIAD.z) * br;
  const dm = Math.hypot(x - MINARET.x, z - MINARET.z);
  const bm = _flatBlend(dm, MINARET_INNER, MINARET_R);
  if (bm > 0) y = y * (1 - bm) + _rawH(MINARET.x, MINARET.z) * bm;
  const dc = Math.hypot(x - CAVE.x, z - CAVE.z);
  const bc = _flatBlend(dc, CAVE_INNER, CAVE_R);
  if (bc > 0) y = y * (1 - bc) + _rawH(CAVE.x, CAVE.z) * bc;
  return y;
}

// ── PYLONES DE RÉSONANCE ──────────────────────────────────────────────────────
const _PYLONS = [
  { x: -30, z: -20 },  // accessible depuis le spawn (~36u)
  { x:  20, z: -45 },  // ~56u du précédent
  { x:  55, z: -10 },  // ~50u du précédent
  { x:  25, z:  35 },  // ~54u du précédent
  { x: -30, z:  50 },  // ~57u du précédent
];

const _objects = [];
const _dummy   = new THREE.Object3D();
let   _origTerrainMat = null;
let   _moonMesh  = null;
let   _moonLight = null;
let   _sphere1NPC = null;
let   _sphere3NPC = null;
let   _redBallNPC = null;

let _pylonActivated = 0;
let _director       = null;
let _mecano = null;
let _jukebox        = null;
let _pylonMeshes    = []; // [{ group, mat, glow }]
let _pylonState     = []; // [{ revealed, activated, flashTimer }]
let _playerPos      = null;

let _caveDoors     = null;
let _caveLight     = null;
let _caveTorches   = [];
let _portalHole    = null;
let _portalGlow    = null;
let _portalLight   = null;
let _portalPos     = null;
let _portalUsed    = false;
let _questPhase    = 'none'; // 'none' | 'cave_open'

function _dispose(o) {
  o.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material) [].concat(c.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
  });
}

// ── DUNES ─────────────────────────────────────────────────────────────────────
function buildTerrain() {
  const W = 160, S = 80;
  const geo = new THREE.PlaneGeometry(W, W, S, S);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, heightFn(pos.getX(i), pos.getZ(i)));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({
    color: 0xD4A848, shininess: 4, flatShading: true,
  }));
  mesh.receiveShadow = true;
  scene.add(mesh); _objects.push(mesh);
}

// ── ROCHERS OCRE ──────────────────────────────────────────────────────────────
function buildRocks() {
  const mat = new THREE.MeshPhongMaterial({ color: 0x9A6025, flatShading: true, shininess: 8 });
  const im  = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), mat, 40);
  for (let i = 0; i < 40; i++) {
    let x, z;
    do {
      x = rr(-55, 55); z = rr(-55, 55);
    } while (
      (Math.abs(x) < 10 && Math.abs(z) < 10) ||
      OASES.some(o => Math.hypot(x - o.x, z - o.z) < 7) ||
      Math.hypot(x - RIAD.x, z - RIAD.z) < 20
    );
    const s = rr(0.7, 3.2);
    _dummy.position.set(x, heightFn(x, z) + rr(-0.4, 0.1), z);
    _dummy.rotation.set(rr(0, Math.PI), rr(0, Math.PI * 2), 0);
    _dummy.scale.set(s * rr(0.8, 1.4), s * rr(0.35, 0.85), s * rr(0.8, 1.4));
    _dummy.updateMatrix();
    im.setMatrixAt(i, _dummy.matrix);
  }
  im.instanceMatrix.needsUpdate = true;
  im.castShadow = true; im.receiveShadow = true;
  scene.add(im); _objects.push(im);
}

// ── CACTUS ────────────────────────────────────────────────────────────────────
function buildCacti() {
  const mat     = new THREE.MeshPhongMaterial({ color: 0x3A6828, flatShading: true, shininess: 6 });
  const COUNT   = 30;
  const bodyGeo = new THREE.CylinderGeometry(0.14, 0.20, 1, 7);
  const armGeo  = new THREE.CylinderGeometry(0.07, 0.10, 1, 6);

  const pts = [];
  while (pts.length < COUNT) {
    const x = rr(-52, 52), z = rr(-52, 52);
    if (OASES.some(o => Math.hypot(x - o.x, z - o.z) < 9)) continue;
    if (Math.abs(x) < 6 && Math.abs(z) < 6) continue;
    if (Math.hypot(x - RIAD.x, z - RIAD.z) < 20) continue;
    pts.push({ x, z });
  }

  const bodyIM = new THREE.InstancedMesh(bodyGeo, mat, COUNT);
  const armHIM = new THREE.InstancedMesh(armGeo, mat, COUNT * 2);
  const armVIM = new THREE.InstancedMesh(armGeo, mat, COUNT * 2);

  pts.forEach(({ x, z }, i) => {
    const h    = heightFn(x, z);
    const tall = rr(2.2, 5.0);
    const armL = rr(0.9, 1.8);
    const armVH = tall * rr(0.22, 0.4);
    const armY  = h + tall * rr(0.45, 0.65);

    _dummy.position.set(x, h + tall * 0.5, z);
    _dummy.rotation.set(0, rr(0, Math.PI * 2), 0);
    _dummy.scale.set(1, tall, 1);
    _dummy.updateMatrix();
    bodyIM.setMatrixAt(i, _dummy.matrix);

    for (const [s, idx] of [[-1, i * 2], [1, i * 2 + 1]]) {
      _dummy.position.set(x + s * armL * 0.5, armY, z);
      _dummy.rotation.set(0, 0, Math.PI / 2);
      _dummy.scale.set(1, armL, 1);
      _dummy.updateMatrix();
      armHIM.setMatrixAt(idx, _dummy.matrix);

      _dummy.position.set(x + s * armL, armY + armVH * 0.5, z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, armVH, 1);
      _dummy.updateMatrix();
      armVIM.setMatrixAt(idx, _dummy.matrix);
    }
  });

  bodyIM.instanceMatrix.needsUpdate = true;
  armHIM.instanceMatrix.needsUpdate = true;
  armVIM.instanceMatrix.needsUpdate = true;
  for (const m of [bodyIM, armHIM, armVIM]) { m.castShadow = true; m.receiveShadow = true; }
  scene.add(bodyIM); scene.add(armHIM); scene.add(armVIM);
  _objects.push(bodyIM, armHIM, armVIM);
}

// ── PALMIERS ──────────────────────────────────────────────────────────────────
// Pied du tronc (penché) à partir de la matrice qu'on vient de poser dans _dummy.
function _addPalmTrunk(tall, ground, trunkIM) {
  const base = new THREE.Vector3(0, 0.6 / tall - 0.5, 0).applyMatrix4(_dummy.matrix);
  addCircleCollider(base.x, base.z, 0.2, ground + tall, trunkIM);
}

function buildPalms() {
  const TOTAL    = OASES.length * 4;
  const trunkMat = new THREE.MeshPhongMaterial({ color: 0x7A4E1A, shininess: 3 });
  const leafMat  = new THREE.MeshPhongMaterial({ color: 0x286820, flatShading: true });
  const trunkIM  = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.10, 0.20, 1, 6), trunkMat, TOTAL);
  const leafIM   = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), leafMat, TOTAL);

  let idx = 0;
  for (const oasis of OASES) {
    for (let p = 0; p < 4; p++) {
      const angle  = (p / 4) * Math.PI * 2 + rr(-0.3, 0.3);
      const dist   = rr(2.8, 4.5);
      const px     = oasis.x + Math.cos(angle) * dist;
      const pz     = oasis.z + Math.sin(angle) * dist;
      const ground = heightFn(px, pz);
      const tall   = rr(5.0, 8.0);
      const lean   = rr(-0.10, 0.10);

      _dummy.position.set(px, ground + tall * 0.5, pz);
      _dummy.rotation.set(lean, rr(0, Math.PI * 2), lean * 0.5);
      _dummy.scale.set(1, tall, 1);
      _dummy.updateMatrix();
      trunkIM.setMatrixAt(idx, _dummy.matrix);
      _addPalmTrunk(tall, ground, trunkIM);

      _dummy.position.set(px + Math.sin(lean) * tall * 0.9, ground + tall + 1.0, pz);
      _dummy.rotation.set(0, rr(0, Math.PI * 2), 0);
      _dummy.scale.set(2.4, 0.55, 2.4);
      _dummy.updateMatrix();
      leafIM.setMatrixAt(idx, _dummy.matrix);
      idx++;
    }
  }
  trunkIM.instanceMatrix.needsUpdate = true;
  leafIM.instanceMatrix.needsUpdate  = true;
  for (const m of [trunkIM, leafIM]) { m.castShadow = true; m.receiveShadow = true; }
  scene.add(trunkIM); scene.add(leafIM);
  _objects.push(trunkIM, leafIM);
}

// ── OASIS (eau + rive) ────────────────────────────────────────────────────────
function makeWaterTex() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
  g.addColorStop(0,   '#1E7098');
  g.addColorStop(0.6, '#0D3A58');
  g.addColorStop(1,   '#071C2E');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(100, 210, 245, 0.18)';
  ctx.lineWidth = 1;
  for (let r = 12; r < 68; r += 14) {
    ctx.beginPath(); ctx.arc(64, 64, r, 0, Math.PI * 2); ctx.stroke();
  }
  return new THREE.CanvasTexture(cv);
}

function buildOases() {
  const shoreMat = new THREE.MeshPhongMaterial({ color: 0xD4B570 });
  for (const { x, z } of OASES) {
    const r      = rr(2.8, 4.2);
    const ground = heightFn(x, z);

    const shore = new THREE.Mesh(new THREE.CircleGeometry(r + 1.4, 20), shoreMat.clone());
    shore.rotation.x = -Math.PI / 2;
    shore.position.set(x, ground + 0.01, z);
    scene.add(shore); _objects.push(shore);

    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(r, 20),
      new THREE.MeshPhongMaterial({ map: makeWaterTex(), shininess: 240, transparent: true, opacity: 0.93 })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, ground + 0.05, z);
    scene.add(pool); _objects.push(pool);
  }
}

// ── PALMIERS ÉPARPILLÉS ───────────────────────────────────────────────────────
function buildScatteredPalms() {
  const TOTAL = 7;
  const trunkMat = new THREE.MeshPhongMaterial({ color: 0x7A4E1A, shininess: 3 });
  const leafMat  = new THREE.MeshPhongMaterial({ color: 0x286820, flatShading: true });
  const trunkIM  = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.10, 0.20, 1, 6), trunkMat, TOTAL);
  const leafIM   = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), leafMat, TOTAL);
  let idx = 0;

  function placePalm(px, pz) {
    const ground = heightFn(px, pz);
    const tall = rr(5.0, 8.0), lean = rr(-0.10, 0.10);
    _dummy.position.set(px, ground + tall * 0.5, pz);
    _dummy.rotation.set(lean, rr(0, Math.PI * 2), lean * 0.5);
    _dummy.scale.set(1, tall, 1);
    _dummy.updateMatrix(); trunkIM.setMatrixAt(idx, _dummy.matrix);
    _addPalmTrunk(tall, ground, trunkIM);
    _dummy.position.set(px + Math.sin(lean) * tall * 0.9, ground + tall + 1.0, pz);
    _dummy.rotation.set(0, rr(0, Math.PI * 2), 0);
    _dummy.scale.set(2.4, 0.55, 2.4);
    _dummy.updateMatrix(); leafIM.setMatrixAt(idx, _dummy.matrix);
    idx++;
  }

  let attempts = 0;
  while (idx < TOTAL && attempts < 2000) {
    attempts++;
    const x = rr(-55, 55), z = rr(-55, 55);
    if (Math.abs(x) < 10 && Math.abs(z) < 10) continue;
    if (OASES.some(o => Math.hypot(x - o.x, z - o.z) < 12)) continue;
    if (Math.hypot(x - RIAD.x, z - RIAD.z) < 18) continue;
    placePalm(x, z);
  }

  trunkIM.instanceMatrix.needsUpdate = true;
  leafIM.instanceMatrix.needsUpdate  = true;
  for (const m of [trunkIM, leafIM]) { m.castShadow = true; m.receiveShadow = true; }
  scene.add(trunkIM); scene.add(leafIM);
  _objects.push(trunkIM, leafIM);
}

// ── LUNE ──────────────────────────────────────────────────────────────────────
function buildMoon() {
  const mat  = new THREE.MeshBasicMaterial({ color: 0xCCDDFF, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  mat.fog    = false;
  _moonMesh  = new THREE.Mesh(new THREE.CircleGeometry(28, 8), mat);
  _moonMesh.visible = false;
  scene.add(_moonMesh);

  _moonLight = new THREE.DirectionalLight(0x3355CC, 0);
  scene.add(_moonLight);
}

function _moonT(phase) {
  if (phase >= 0.79) return (phase - 0.79) / 0.29;
  if (phase <  0.08) return (phase + 0.21) / 0.29;
  return -1;
}

// ── MINARET ───────────────────────────────────────────────────────────────────
function buildMinaret() {
  const mx = MINARET.x, mz = MINARET.z;
  const g  = heightFn(mx, mz);

  function put(geo, color, x, y, z, sx = 1, sy = 1, sz = 1) {
    const m = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color, flatShading: true }));
    m.position.set(x, y, z); m.scale.set(sx, sy, sz);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m); _objects.push(m);
  }

  const C  = 0xF0E8D8;
  const AC = 0xC8A870;
  const DM = 0x72C4A0;

  put(new THREE.BoxGeometry(10, 3.5, 10), C, mx, g + 1.75, mz);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    put(new THREE.CylinderGeometry(0.38, 0.50, 5.5, 7), AC, mx + Math.cos(a) * 4.2, g + 2.75, mz + Math.sin(a) * 4.2);
  }
  put(new THREE.CylinderGeometry(1.9, 2.2, 20, 10), C, mx, g + 13.5, mz);
  put(new THREE.CylinderGeometry(3.0, 3.0, 0.40, 12), AC, mx, g + 22.9, mz);
  put(new THREE.CylinderGeometry(1.1, 1.6, 6, 8), C, mx, g + 26.5, mz);
  put(new THREE.SphereGeometry(1.65, 8, 5), DM, mx, g + 29.8, mz, 1, 0.70, 1);
  put(new THREE.ConeGeometry(0.22, 2.0, 6), AC, mx, g + 31.3, mz);
}

// ── PYLONE DE RÉSONANCE ───────────────────────────────────────────────────────
function _buildPylon(x, z) {
  const y = heightFn(x, z);
  const g = new THREE.Group();

  const mat = new THREE.MeshPhongMaterial({
    color: 0x1E2530,
    emissive: 0x3355AA,
    emissiveIntensity: 0,
    transparent: true,
    opacity: 0,
    flatShading: true,
    shininess: 30,
  });

  const M = (geo, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(px, py, pz);
    m.rotation.set(rx, ry, rz);
    g.add(m);
  };

  // ── 4 jambes évasées (base large, convergent vers le fût) ─────────────────
  for (let i = 0; i < 4; i++) {
    const a  = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const bx = Math.cos(a), bz = Math.sin(a);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 3.4, 4), mat);
    leg.position.set(bx * 0.88, 1.7, bz * 0.88);
    leg.rotation.x =  bz * 0.30;
    leg.rotation.z = -bx * 0.30;
    g.add(leg);
  }

  // ── Fût : 4 montants fins légèrement convergents ───────────────────────────
  for (let i = 0; i < 4; i++) {
    const a  = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const bx = Math.cos(a), bz = Math.sin(a);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.030, 5.0, 4), mat);
    post.position.set(bx * 0.20, 5.2, bz * 0.20);
    post.rotation.x = -bz * 0.035;
    post.rotation.z =  bx * 0.035;
    g.add(post);
  }

  // ── Traverses horizontales (bras porte-câbles) ────────────────────────────
  M(new THREE.BoxGeometry(5.0, 0.07, 0.07), 0, 7.8, 0);   // haut (le plus large)
  M(new THREE.BoxGeometry(3.4, 0.07, 0.07), 0, 6.6, 0);   // milieu
  M(new THREE.BoxGeometry(2.0, 0.07, 0.07), 0, 5.4, 0);   // bas

  // Diagonales de renfort du bras haut (forme Y)
  for (const sx of [-1, 1]) {
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.0, 4), mat);
    br.position.set(sx * 1.1, 7.35, 0);
    br.rotation.z = sx * 0.44;
    g.add(br);
  }

  // ── Pointe ────────────────────────────────────────────────────────────────
  M(new THREE.CylinderGeometry(0.022, 0.038, 1.8, 4), 0, 8.85, 0);

  const glow = new THREE.PointLight(0x4488CC, 0, 14);
  glow.position.y = 5;
  g.add(glow);

  g.position.set(x, y, z);
  g.visible = false;
  scene.add(g);
  _objects.push(g);

  return { group: g, mat, glow };
}

function buildPylons() {
  _pylonMeshes    = [];
  _pylonState     = _PYLONS.map(() => ({ revealed: false, activated: false, flashTimer: 0 }));
  _pylonActivated = 0;
  for (const { x, z } of _PYLONS) {
    _pylonMeshes.push(_buildPylon(x, z));
  }
}

// ── INTÉRIEUR DE LA CAVERNE ───────────────────────────────────────────────────
function _buildCaveInterior(grp, cx, cz, sinA, cosA) {
  const DEPTH = 11, W = 3.8, H = 4.0;
  const rockMat = new THREE.MeshPhongMaterial({ color: 0x1E160E, flatShading: true, shininess: 2 });

  const wallGeo = new THREE.BoxGeometry(0.9, H, DEPTH);
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(wallGeo, rockMat);
    w.position.set(sx * (W / 2 + 0.45), H / 2, -DEPTH / 2);
    grp.add(w);
  }
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(W + 1.8, 0.9, DEPTH), rockMat);
  ceil.position.set(0, H + 0.45, -DEPTH / 2);
  grp.add(ceil);
  const back = new THREE.Mesh(new THREE.BoxGeometry(W + 1.8, H, 0.9), rockMat);
  back.position.set(0, H / 2, -DEPTH - 0.45);
  grp.add(back);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 1.8, DEPTH),
    new THREE.MeshPhongMaterial({ color: 0x2A1E10, flatShading: true })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.01, -DEPTH / 2);
  grp.add(floor);

  const goldMat = new THREE.MeshPhongMaterial({
    color: 0xFFAA00, emissive: 0x552200, emissiveIntensity: 0.65, flatShading: true, shininess: 60,
  });
  const treasureIM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), goldMat, 22);
  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * 1.3;
    const s = 0.10 + Math.random() * 0.25;
    _dummy.position.set(Math.cos(a) * r, s * 0.5, -(DEPTH - 1.2) + Math.random() * 0.6);
    _dummy.rotation.set(rr(0, Math.PI), rr(0, Math.PI), 0);
    _dummy.scale.setScalar(s);
    _dummy.updateMatrix();
    treasureIM.setMatrixAt(i, _dummy.matrix);
  }
  treasureIM.instanceMatrix.needsUpdate = true;
  grp.add(treasureIM);

  _caveTorches = [];
  for (const [sx, lz] of [[-1, -3.5], [1, -3.5], [-1, -8], [1, -8]]) {
    const t = new THREE.PointLight(0xFF6622, 0, 7);
    t.position.set(sx * (W / 2 - 0.2), 2.6, lz);
    grp.add(t);
    _caveTorches.push(t);
  }

  const pDepth = DEPTH - 1.2;
  _portalPos = { x: cx + pDepth * sinA, z: cz + pDepth * cosA };

  const holeMat = new THREE.MeshBasicMaterial({ color: 0x000000, depthWrite: true });
  _portalHole = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), holeMat);
  _portalHole.rotation.x = -Math.PI / 2;
  _portalHole.position.set(0, 0.04, -pDepth);
  _portalHole.visible = false;
  grp.add(_portalHole);

  const glowRingMat = new THREE.MeshBasicMaterial({
    color: 0xFFCC44, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  _portalGlow = new THREE.Mesh(new THREE.RingGeometry(1.1, 3.5, 24), glowRingMat);
  _portalGlow.rotation.x = -Math.PI / 2;
  _portalGlow.position.set(0, 0.05, -pDepth);
  grp.add(_portalGlow);

  _portalLight = new THREE.PointLight(0xFFAA22, 0, 18);
  _portalLight.position.set(0, 1.2, -pDepth);
  grp.add(_portalLight);
}

// ── ENTRÉE DE LA CAVERNE ──────────────────────────────────────────────────────
function buildCaveEntrance() {
  const cx = CAVE.x, cz = CAVE.z;
  const g  = heightFn(cx, cz);

  const len  = Math.sqrt(cx * cx + cz * cz);
  const sinA = cx / len, cosA = cz / len;
  const grp  = new THREE.Group();
  grp.position.set(cx, g, cz);
  grp.rotation.y = Math.atan2(cx, cz) + Math.PI;
  scene.add(grp); _objects.push(grp);

  const rockMat = new THREE.MeshPhongMaterial({ color: 0x32281C, flatShading: true, shininess: 4 });

  const ROCKS = [
    [2.8, 3.5, 2.2, -3.6, 1.75,  0.0,   0.20],
    [3.2, 2.6, 2.5,  3.2, 1.30,  0.0,  -0.30],
    [3.8, 2.0, 3.0, -1.2, 1.00, -3.2,   0.15],
    [3.2, 2.4, 2.8,  0.8, 1.20, -3.6,  -0.12],
    [1.8, 4.2, 1.6, -4.2, 2.10, -1.8,   0.38],
    [1.6, 3.6, 1.8,  3.8, 1.80, -1.5,  -0.28],
  ];
  for (const [w, h, d, x, y, z, ry] of ROCKS) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), rockMat.clone());
    m.scale.set(w, h, d); m.rotation.y = ry; m.position.set(x, y, z);
    grp.add(m);
  }

  const doorMat = new THREE.MeshPhongMaterial({ color: 0x1C140C, flatShading: true, shininess: 10 });
  const doorGeo = new THREE.BoxGeometry(1.55, 3.0, 0.50);
  const dL = new THREE.Mesh(doorGeo, doorMat);
  dL.position.set(-0.82, 1.50, 0);
  dL.userData.openX = -3.8;
  const dR = new THREE.Mesh(doorGeo, doorMat);
  dR.position.set(0.82, 1.50, 0);
  dR.userData.openX = 3.8;
  grp.add(dL); grp.add(dR);
  _caveDoors = [dL, dR];

  _caveLight = new THREE.PointLight(0xFF7722, 0, 14);
  _caveLight.position.set(0, 1.5, -3);
  grp.add(_caveLight);

  _buildCaveInterior(grp, cx, cz, sinA, cosA);
  enableShadows(grp);
}

// ── LOAD / UNLOAD ─────────────────────────────────────────────────────────────
export function updateDesertQuest(playerPos) {
  _playerPos = playerPos;
}

export function animateDesert(dt) {
  if (!_moonMesh) return;

  // Moon
  const phase     = dayTime / CYCLE;
  const nightness = phase > 0.75
    ? Math.min(1, (phase - 0.75) / 0.08)
    : phase < 0.08
      ? Math.min(1, (0.08 - phase) / 0.08)
      : 0;

  _moonLight.intensity  = nightness * 2.2;
  _moonMesh.visible     = nightness > 0.01;
  _moonMesh.material.opacity = nightness;

  const t = _moonT(phase);
  if (t >= 0) {
    const mx = 140 * Math.cos(t * Math.PI);
    const my = 18  + 85 * Math.sin(t * Math.PI);
    const mz = -150;
    _moonMesh.position.set(mx, my, mz);
    _moonMesh.lookAt(0, 10, 0);
    _moonLight.position.set(mx, my, mz);
  }

  // ── Pylônes — révélation par ring sonar ────────────────────────────────────
  const rings        = getSonarRings();
  const nextRevealIdx = _pylonActivated;

  if (nextRevealIdx < _PYLONS.length && !_pylonState[nextRevealIdx].revealed) {
    const target = _PYLONS[nextRevealIdx];
    for (const ring of rings) {
      // Pylône 0 : révélable depuis n'importe où.
      // Pylône N>0 : le joueur doit être sur le pylône N-1 (≤5u) pour que le ring révèle le suivant.
      if (nextRevealIdx > 0) {
        const prev = _PYLONS[nextRevealIdx - 1];
        if (Math.hypot(ring.px - prev.x, ring.pz - prev.z) > 5) continue;
      }
      const dist = Math.hypot(target.x - ring.px, target.z - ring.pz);
      if (Math.abs(ring.radius - dist) < 3) {
        _pylonState[nextRevealIdx].revealed   = true;
        _pylonState[nextRevealIdx].flashTimer = 2.5;
        _pylonMeshes[nextRevealIdx].group.visible = true;
      }
    }
  }

  // ── Pylônes — animation + activation ──────────────────────────────────────
  const now = performance.now() / 1000;
  for (let i = 0; i < _pylonMeshes.length; i++) {
    const ps = _pylonState[i];
    const pm = _pylonMeshes[i];
    if (!pm.group.visible) continue;

    if (ps.activated) {
      pm.mat.emissiveIntensity = 0.28 + Math.sin(now * 1.4 + i) * 0.08;
      pm.glow.intensity        = 0.5  + Math.sin(now * 1.4 + i) * 0.15;
      continue;
    }

    if (!ps.revealed) continue;

    if (ps.flashTimer > 0) {
      ps.flashTimer -= dt;
      pm.mat.opacity           = Math.min(1, pm.mat.opacity + 8 * dt);
      pm.mat.emissiveIntensity = 1.0 + Math.sin(now * 9) * 0.6;
      pm.glow.intensity        = 4.0;
    } else {
      // Flash expiré sans activation — fondu et reset invisible
      pm.mat.opacity           = Math.max(0, pm.mat.opacity - 2.5 * dt);
      pm.mat.emissiveIntensity = Math.max(0, pm.mat.emissiveIntensity - 3 * dt);
      pm.glow.intensity        = Math.max(0, pm.glow.intensity - 3 * dt);
      if (pm.mat.opacity <= 0) {
        pm.group.visible = false;
        ps.revealed      = false;
      }
    }

    // Activation par proximité — uniquement le prochain pylône de la chaîne
    if (_playerPos && i === _pylonActivated) {
      const dx = _playerPos.x - _PYLONS[i].x;
      const dz = _playerPos.z - _PYLONS[i].z;
      if (dx * dx + dz * dz < 3.5 * 3.5) {
        ps.activated             = true;
        pm.mat.transparent       = false;
        pm.mat.opacity           = 1;
        pm.mat.emissiveIntensity = 0.28;
        pm.glow.intensity        = 0.5;
        _pylonActivated++;

        if (_pylonActivated >= _PYLONS.length) {
          _questPhase = 'cave_open';
          triggerMonologue(MONOLOGUES.l6_cave_open, 'l6_cave_open');
        } else {
          triggerMonologue(
            MONOLOGUES.l6_pylon(_pylonActivated, _PYLONS.length),
            `l6_pylon_${_pylonActivated}`
          );
        }
      }
    }
  }

  // ── Caverne — animation d'ouverture ───────────────────────────────────────
  if (_caveDoors && _questPhase === 'cave_open') {
    const [dL, dR] = _caveDoors;
    const spd = Math.min(dt * 0.7, 1);
    dL.position.x += (dL.userData.openX - dL.position.x) * spd;
    dR.position.x += (dR.userData.openX - dR.position.x) * spd;
    if (_caveLight) _caveLight.intensity = Math.min(_caveLight.intensity + dt * 1.5, 2.8);
    for (const torch of _caveTorches) torch.intensity = Math.min(torch.intensity + dt * 1.2, 1.8);

    if (_portalHole && !_portalHole.visible) _portalHole.visible = true;
    if (_portalGlow) {
      const tgt = 0.88 + Math.sin(now * 2.2) * 0.10;
      _portalGlow.material.opacity += (tgt - _portalGlow.material.opacity) * Math.min(dt * 2.5, 1);
      const s = 1 + Math.sin(now * 1.6) * 0.07;
      _portalGlow.scale.setScalar(s);
    }
    if (_portalLight) _portalLight.intensity = (_portalGlow?.material.opacity ?? 0) * 5.5;


    if (!_portalUsed && _playerPos && _portalPos) {
      const dx = _playerPos.x - _portalPos.x, dz = _playerPos.z - _portalPos.z;
      if (dx * dx + dz * dz < 2.5 * 2.5) { _portalUsed = true; window._loadLevel?.(LV.CAVE); }
    }
  }
}

export function load() {
  triggerMonologue(MONOLOGUES.l6_arrival, 'l6_arrival');
  initSonar({
    heightFn,
    color: 0xFFAA44,
    hardcore: 'sonar-hardcore-desert',
    pitch: [0.3, 0.3, -4.08], // pings sur F# (desert.mp3 en F#, −6 cents)
    nodes: [
      { text: SONAR_FIXED.desert[0], reward: 1600 },
      { text: SONAR_FIXED.desert[1], reward: 1600 },
      { text: SONAR_FIXED.desert[2], reward: 1600 },
      { text: SONAR_FIXED.desert[3], reward: 1600 },
    ],
    completion: { text: SONAR_COMPLETION.desert, reward: 1600 },
    onComplete: _onSonarComplete,
  });
  addSonarTextNodes(SONAR_NODES.desert);
  setDayTime(0.42 * CYCLE);
  _origTerrainMat       = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });

  buildTerrain();
  buildRocks();
  buildCacti();
  buildPalms();
  buildScatteredPalms();
  buildOases();
  buildMinaret();
  buildCaveEntrance();
  buildMoon();
  buildPylons();
  _sphere1NPC = makeBuriedSphere( 22,  18, heightFn, VESTIGES.l6_sphere_1);
  _sphere3NPC = makeBuriedSphere( 40, -35, heightFn, VESTIGES.l6_sphere_3);
  // Directeur proche du spawn, jukebox plus loin — règle du 28/09, appliquée
  // à tous les niveaux (director.js/jukebox.js opts.near/opts.far).
  _director = makeDirector(3, { near: true }); // circuit Désert
  _jukebox  = makeJukebox(4, { far: true });
  _mecano   = makeMecano();

  let rbx, rbz;
  do { rbx = rr(-55, 55); rbz = rr(-55, 55); } while (!isFreeSpot(rbx, rbz, 8));
  _redBallNPC = makeRedBall(rbx, rbz, 4);
  _redBallNPC.customOpen = openSphereRouge6Dialogue; // dialogue à choix — révélation de lore, voir sphereRouge.js

  initDesertWind();
}

export function unload() {
  clearAmbientPool();
  disposeSonar();
  disposeSporeRain();
  disposeDesertWind();
  closeDialogue();

  _questPhase        = 'none';
  _playerPos         = null;
  _pylonActivated    = 0;
  _pylonMeshes       = [];
  _pylonState        = [];
  _caveDoors         = null;
  _caveLight         = null;
  _caveTorches       = [];
  _portalHole        = null;
  _portalGlow        = null;
  _portalLight       = null;
  _portalPos         = null;
  _portalUsed        = false;

  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }
  _objects.forEach(o => { _dispose(o); scene.remove(o); });
  _objects.length = 0;
  if (_director) { _director.dispose(); _director = null; }
  if (_jukebox)  { _jukebox.dispose();  _jukebox  = null; }
  if (_mecano)   { _mecano.dispose();   _mecano   = null; }
  occupiedPositions.length = 0;

  if (_moonMesh)  { _moonMesh.geometry.dispose(); _moonMesh.material.dispose(); scene.remove(_moonMesh); _moonMesh = null; }
  if (_moonLight) { scene.remove(_moonLight); _moonLight = null; }
  removeVestige(_sphere1NPC); _sphere1NPC = null;
  removeVestige(_sphere3NPC); _sphere3NPC = null;

  if (_redBallNPC) {
    race.dispose(_redBallNPC);
    _dispose(_redBallNPC.mesh);
    scene.remove(_redBallNPC.mesh);
    const i = npcs.indexOf(_redBallNPC); if (i >= 0) npcs.splice(i, 1);
    _redBallNPC = null;
  }
}
