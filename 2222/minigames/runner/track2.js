import * as THREE from 'three';
import { scene } from '../../world.js';
import { makeTemple } from '../../objects.js';
import { buildPath, buildForestPts } from './path.js';
import { cueManager } from '../../audio/CueManager.js';

// Continuous 2 (30/09) : intensité de base des lumières, pulsée sur le beat
// réel dans updateTrack2Beat() — équivalent forêt du glow des bords néon
// (pas d'arêtes lumineuses ici, donc on fait "respirer" l'éclairage propre
// du circuit à la place).
const _AMB_BASE = 1.4, _SUN_BASE = 1.6;
let _ambLight2 = null, _sunLight2 = null;

export const ROAD_W2    = 12;
export const ROAD_HALF2 = ROAD_W2 / 2 - 0.7;
export let   circuitPath2 = null;

const _objs   = [];
const _groups = [];  // THREE.Group objects (temples) — disposed separately
const _dummy  = new THREE.Object3D();
const _col    = new THREE.Color();
let _inScene  = false;

// ── CLEARANCE CHECK ──────────────────────────────────────────────────────────
// 200 points pré-calculés du circuit. Permet de détecter qu'une décoration
// serait trop proche d'un AUTRE segment (problème des boucles et virages serrés).
let _pathSamples = null;

function _initPathSamples(path) {
  const N = 200;
  _pathSamples = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const { pos } = path.getAt(path.totalLen * i / N);
    _pathSamples[i * 2]     = pos.x;
    _pathSamples[i * 2 + 1] = pos.z;
  }
}

function _clearOfTrack(tx, tz, clearance) {
  const c2 = clearance * clearance;
  for (let i = 0; i < _pathSamples.length; i += 2) {
    const dx = tx - _pathSamples[i];
    const dz = tz - _pathSamples[i + 1];
    if (dx * dx + dz * dz < c2) return false;
  }
  return true;
}

// ── TERRAIN AVEC VERTEX COLORS ───────────────────────────────────────────────
// Distance au bord de la route (0 = sur le bord, positive = au-delà)
function _hTerrain(x, z) {
  let minD2 = Infinity;
  for (let i = 0; i < _pathSamples.length; i += 2) {
    const dx = x - _pathSamples[i];
    const dz = z - _pathSamples[i + 1];
    const d2 = dx * dx + dz * dz;
    if (d2 < minD2) minD2 = d2;
  }
  const d = Math.sqrt(minD2) - ROAD_W2 * 0.5;  // dist depuis le bord de route
  const t = Math.min(1, Math.max(0, (d - 2) / 16));
  const h = 5.5 * Math.sin(x * 0.024 + 0.5) * Math.sin(z * 0.019 + 1.2)
          + 3.5 * Math.sin(x * 0.057 + 1.8) * Math.cos(z * 0.043 + 0.7)
          + 2.5 * Math.cos(x * 0.038 + 0.3) * Math.sin(z * 0.033 + 2.3)
          + 1.8 * Math.sin(x * 0.082 + 2.1) * Math.cos(z * 0.071 + 0.4);
  return -0.3 + t * t * Math.max(0, h + 4.0);
}

function _buildTerrain() {
  const geo = new THREE.PlaneGeometry(980, 980, 72, 72);
  geo.rotateX(-Math.PI / 2);
  geo.translate(14, 0, -248);

  const pos    = geo.attributes.position;
  const colBuf = new Float32Array(pos.count * 3);
  const cLow   = new THREE.Color(0x1A3A0C);
  const cMid   = new THREE.Color(0x2A4A14);
  const cHigh  = new THREE.Color(0x4A5820);
  const cRock  = new THREE.Color(0x6A5A44);
  const _c     = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const h = _hTerrain(pos.getX(i), pos.getZ(i));
    pos.setY(i, h);
    if (h < 0.2)      _c.lerpColors(cLow,  cMid,  Math.max(0, (h + 0.3) / 0.5));
    else if (h < 3.0) _c.lerpColors(cMid,  cHigh, (h - 0.2) / 2.8);
    else               _c.lerpColors(cHigh, cRock,  Math.min(1, (h - 3.0) / 4.5));
    colBuf[i * 3] = _c.r; colBuf[i * 3 + 1] = _c.g; colBuf[i * 3 + 2] = _c.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colBuf, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true }));
  scene.add(mesh); _objs.push(mesh);
}

function _groundY(pathY, tx, tz) {
  return Math.max(pathY, _hTerrain(tx, tz));
}

// ── RIBBON ───────────────────────────────────────────────────────────────────
function _buildRibbon(path, w, mat) {
  const pts = path.pts;
  const N   = pts.length;
  const pos = [], uvs = [], idx = [];
  for (let i = 0; i < N; i++) {
    const d = path.totalLen * i / N;
    const { pos: p, right } = path.getAt(d);
    const L = p.clone().addScaledVector(right,  w / 2);
    const R = p.clone().addScaledVector(right, -w / 2);
    pos.push(L.x, L.y, L.z, R.x, R.y, R.z);
    uvs.push(0, d / path.totalLen, 1, d / path.totalLen);
    if (i > 0) {
      const a = (i - 1) * 2, b = i * 2;
      idx.push(a, b, a + 1,  b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv',       new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh); _objs.push(mesh);
}

function _makeDirtTex(totalLen) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#3D2410'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 280; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, r = 2 + Math.random() * 9;
    const d = Math.floor((Math.random() - 0.5) * 28);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${40+d},${22+d},${10+d},0.35)`; ctx.fill();
  }
  ctx.strokeStyle = 'rgba(15,8,3,0.28)'; ctx.lineWidth = 9;
  for (const u of [512 * 0.3, 512 * 0.7]) {
    ctx.beginPath(); ctx.moveTo(u, 0); ctx.lineTo(u, 512); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, Math.round(totalLen / 6));
  return tex;
}

// ── PALETTES ─────────────────────────────────────────────────────────────────
const _FOLIAGE = [0x2A6B20, 0x1E5A18, 0x3A7A28, 0x4A8A30, 0x285A1A, 0x336622];
const _BUSH    = [0x1A5010, 0x144010, 0x206020, 0x1E5818, 0x2A6018];
const _GRASS   = [0x4A6B30, 0x5A7B3A, 0x3A5B28, 0x6A8B40, 0x304A20, 0x7A9B45];
const _FERN    = [0x2A7A20, 0x3A8A28, 0x1A6018, 0x4A9A30, 0x228830];
const _PETAL   = [0xFF4422,0xFF7711,0xFFCC11,0xFF2277,0xFF99BB,0xFFFF44,0xFF55AA,0xFFDD55];

// ── ARBRES + RUINES ──────────────────────────────────────────────────────────
function _buildTrees(path) {
  const L          = path.totalLen;
  const NEAR_COUNT = 60;
  const FAR_COUNT  = 45;
  const BLOBS_PER  = 3;
  const nearStep   = L / NEAR_COUNT;

  const nearPos = [];
  const ruinPos = [];

  for (let i = 0; i < NEAR_COUNT; i++) {
    const d = i * nearStep + (Math.random() - 0.5) * nearStep * 0.5;
    const { pos, right } = path.getAt(d);
    const side    = i % 2 === 0 ? 1 : -1;
    const lateral = (ROAD_W2 / 2 + 2 + Math.random() * 14) * side;
    const tx      = pos.x + right.x * lateral;
    const tz      = pos.z + right.z * lateral;
    if (!_clearOfTrack(tx, tz, 11)) continue;   // skip si trop proche d'un autre segment
    const gy = _groundY(pos.y, tx, tz);
    if (i % 8 === 0) ruinPos.push({ tx, tz, gy });
    else             nearPos.push({ tx, tz, gy, tH: 4 + Math.random() * 7 });
  }

  // Ruines
  for (const { tx, tz, gy } of ruinPos) {
    for (let k = 0; k < 2; k++) {
      const rh    = 2 + Math.random() * 6;
      const realH = Math.random() > 0.5 ? rh * (0.3 + Math.random() * 0.55) : rh;
      const r     = 0.28 + Math.random() * 0.30;
      const m     = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.88, r, realH, 8),
        new THREE.MeshPhongMaterial({ color: 0xC8C0B0, flatShading: true })
      );
      m.position.set(tx + k * 2.8, gy + realH * 0.5, tz + k * 0.6);
      scene.add(m); _objs.push(m);
    }
  }

  // Arbres géants en fond — toujours loin, pas besoin de vérifier
  const farStep = L / FAR_COUNT;
  const farPos  = [];
  for (let i = 0; i < FAR_COUNT; i++) {
    const d    = i * farStep + Math.random() * farStep * 0.7;
    const { pos, right } = path.getAt(d);
    const side    = i % 2 === 0 ? 1 : -1;
    const lateral = (38 + Math.random() * 40) * side;
    const tx      = pos.x + right.x * lateral;
    const tz      = pos.z + right.z * lateral;
    farPos.push({ tx, tz, gy: _groundY(pos.y, tx, tz), tH: 12 + Math.random() * 10 });
  }

  const allTrees = [...nearPos, ...farPos];
  const TC       = allTrees.length;

  const trunkIM = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.22, 0.38, 1, 6),
    new THREE.MeshPhongMaterial({ color: 0x5A3A18, flatShading: true }), TC);
  const blobIM = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshPhongMaterial({ flatShading: true }), TC * BLOBS_PER);

  allTrees.forEach(({ tx, tz, gy, tH }, i) => {
    _dummy.position.set(tx, gy + tH * 0.5, tz);
    _dummy.scale.set(1, tH, 1);
    _dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    _dummy.updateMatrix();
    trunkIM.setMatrixAt(i, _dummy.matrix);
    for (let b = 0; b < BLOBS_PER; b++) {
      const br = 1.0 + Math.random() * 1.8;
      _dummy.position.set(
        tx + (Math.random() - 0.5) * tH * 0.55,
        gy + tH * (0.62 + Math.random() * 0.42),
        tz + (Math.random() - 0.5) * tH * 0.55);
      _dummy.scale.setScalar(br);
      _dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      _dummy.updateMatrix();
      blobIM.setMatrixAt(i * BLOBS_PER + b, _dummy.matrix);
      _col.set(_FOLIAGE[Math.floor(Math.random() * _FOLIAGE.length)]);
      blobIM.setColorAt(i * BLOBS_PER + b, _col);
    }
  });

  trunkIM.instanceMatrix.needsUpdate = true;
  blobIM.instanceMatrix.needsUpdate  = true;
  if (blobIM.instanceColor) blobIM.instanceColor.needsUpdate = true;
  scene.add(trunkIM); _objs.push(trunkIM);
  scene.add(blobIM);  _objs.push(blobIM);
}

// ── BUISSONS + ROCHERS ───────────────────────────────────────────────────────
function _buildBushesRocks(path) {
  const L = path.totalLen;

  const BUSH_MAX = 80;
  const bushIM   = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshPhongMaterial({ flatShading: true }), BUSH_MAX);
  let bi = 0;

  for (let i = 0; i < BUSH_MAX; i++) {
    const d      = i * (L / BUSH_MAX) + Math.random() * (L / BUSH_MAX) * 0.75;
    const { pos, right } = path.getAt(d);
    const side   = i % 2 === 0 ? 1 : -1;
    const lat    = (ROAD_W2 / 2 + 3 + Math.random() * 30) * side;
    const tx     = pos.x + right.x * lat;
    const tz     = pos.z + right.z * lat;
    if (!_clearOfTrack(tx, tz, 9)) continue;
    const gy     = _groundY(pos.y, tx, tz);
    const scale  = 0.6 + Math.random() * 2.0;
    _dummy.position.set(tx, gy + scale * 0.65, tz);
    _dummy.scale.setScalar(scale);
    _dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    _dummy.updateMatrix();
    bushIM.setMatrixAt(bi, _dummy.matrix);
    _col.set(_BUSH[Math.floor(Math.random() * _BUSH.length)]);
    bushIM.setColorAt(bi, _col);
    bi++;
  }
  bushIM.count = bi;
  bushIM.instanceMatrix.needsUpdate = true;
  if (bushIM.instanceColor) bushIM.instanceColor.needsUpdate = true;
  scene.add(bushIM); _objs.push(bushIM);

  const ROCK_MAX = 45;
  const rockIM   = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.8, 0),
    new THREE.MeshPhongMaterial({ color: 0x8A7A66, flatShading: true }), ROCK_MAX);
  let ri = 0;

  for (let i = 0; i < ROCK_MAX; i++) {
    const d      = i * (L / ROCK_MAX) + Math.random() * (L / ROCK_MAX) * 0.85;
    const { pos, right } = path.getAt(d);
    const side   = i % 2 === 0 ? 1 : -1;
    const lat    = (ROAD_W2 / 2 + 0.5 + Math.random() * 20) * side;
    const tx     = pos.x + right.x * lat;
    const tz     = pos.z + right.z * lat;
    if (!_clearOfTrack(tx, tz, 8)) continue;
    const gy     = _groundY(pos.y, tx, tz);
    const sx     = 0.5 + Math.random() * 1.4;
    const sy     = sx * (0.55 + Math.random() * 0.65);
    _dummy.position.set(tx, gy + sy * 0.4, tz);
    _dummy.scale.set(sx, sy, sx * (0.8 + Math.random() * 0.4));
    _dummy.rotation.set(Math.random() * 0.6, Math.random() * Math.PI * 2, Math.random() * 0.6);
    _dummy.updateMatrix();
    rockIM.setMatrixAt(ri, _dummy.matrix);
    ri++;
  }
  rockIM.count = ri;
  rockIM.instanceMatrix.needsUpdate = true;
  scene.add(rockIM); _objs.push(rockIM);
}

// ── HERBE ────────────────────────────────────────────────────────────────────
function _buildGrass(path) {
  const PATCHES = 110;
  const BLADES  = PATCHES * 7;
  const mesh    = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.04, 1, 3),
    new THREE.MeshPhongMaterial({ flatShading: true }), BLADES);
  const L  = path.totalLen;
  let   idx = 0;

  for (let p = 0; p < PATCHES; p++) {
    const d      = p * (L / PATCHES) + Math.random() * (L / PATCHES);
    const { pos, right } = path.getAt(d);
    const side   = p % 2 === 0 ? 1 : -1;
    const lat    = (ROAD_W2 / 2 + 0.5 + Math.random() * 22) * side;
    const px     = pos.x + right.x * lat;
    const pz     = pos.z + right.z * lat;
    if (!_clearOfTrack(px, pz, 8)) continue;
    const py     = _groundY(pos.y, px, pz);
    const n      = 5 + Math.floor(Math.random() * 10);
    for (let b = 0; b < n && idx < BLADES; b++) {
      const h = 0.25 + Math.random() * 1.1;
      _dummy.position.set(px + (Math.random() - 0.5) * 1.2, py + h * 0.5, pz + (Math.random() - 0.5) * 1.2);
      _dummy.rotation.set(0, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.55);
      _dummy.scale.set(1, h, 1);
      _dummy.updateMatrix();
      mesh.setMatrixAt(idx, _dummy.matrix);
      _col.set(_GRASS[Math.floor(Math.random() * _GRASS.length)]);
      mesh.setColorAt(idx, _col);
      idx++;
    }
  }
  mesh.count = idx;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh); _objs.push(mesh);
}

// ── FOUGÈRES ─────────────────────────────────────────────────────────────────
function _buildFerns(path) {
  const FERN_COUNT = 70;
  const LEAVES     = FERN_COUNT * 4;
  const geo        = new THREE.CircleGeometry(1, 7);
  const mat        = new THREE.MeshPhongMaterial({ side: THREE.DoubleSide, flatShading: true });
  const ANGLES     = [0, Math.PI / 3, Math.PI * 2 / 3];
  const meshes     = ANGLES.map(() => {
    const m = new THREE.InstancedMesh(geo, mat, LEAVES);
    scene.add(m); _objs.push(m);
    return m;
  });
  const L  = path.totalLen;
  let   idx = 0;

  for (let p = 0; p < FERN_COUNT; p++) {
    const d      = p * (L / FERN_COUNT) + Math.random() * (L / FERN_COUNT);
    const { pos, right } = path.getAt(d);
    const side   = p % 2 === 0 ? 1 : -1;
    const lat    = (ROAD_W2 / 2 + 1 + Math.random() * 18) * side;
    const px     = pos.x + right.x * lat;
    const pz     = pos.z + right.z * lat;
    if (!_clearOfTrack(px, pz, 8)) continue;
    const py     = _groundY(pos.y, px, pz);
    const n      = 3 + Math.floor(Math.random() * 6);
    for (let l = 0; l < n && idx < LEAVES; l++) {
      const lr  = (0.5 + Math.random() * 1.8) * 0.54;
      const ang = (l / n) * Math.PI * 2;
      const bx  = px + Math.cos(ang) * (0.2 + Math.random() * 1.0);
      const by  = py + 0.1 + Math.random() * 0.7;
      const bz  = pz + Math.sin(ang) * (0.2 + Math.random() * 1.0);
      _col.set(_FERN[Math.floor(Math.random() * _FERN.length)]);
      ANGLES.forEach((ry, mi) => {
        _dummy.position.set(bx, by, bz);
        _dummy.rotation.set(-0.3, ry, 0);
        _dummy.scale.setScalar(lr);
        _dummy.updateMatrix();
        meshes[mi].setMatrixAt(idx, _dummy.matrix);
        meshes[mi].setColorAt(idx, _col);
      });
      idx++;
    }
  }
  meshes.forEach(m => {
    m.count = idx;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
}

// ── TEMPLES ──────────────────────────────────────────────────────────────────
function _buildTemples(path) {
  const L = path.totalLen;
  const fracs = [0.08, 0.26, 0.44, 0.62, 0.78, 0.92];
  for (const frac of fracs) {
    const d = frac * L;
    const { pos, right } = path.getAt(d);
    const side = Math.random() < 0.5 ? 1 : -1;
    const lat  = (24 + Math.random() * 20) * side;
    const tx   = pos.x + right.x * lat;
    const tz   = pos.z + right.z * lat;
    if (!_clearOfTrack(tx, tz, 18)) continue;
    _groups.push(makeTemple(tx, tz, _hTerrain));
  }
}

// ── FLEURS ───────────────────────────────────────────────────────────────────
function _buildFlowers(path) {
  const COUNT      = 380;
  const PETALS_MAX = COUNT * 6;
  const stemMesh   = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.025, 0.025, 1, 4),
    new THREE.MeshPhongMaterial({ color: 0x4A8030, flatShading: true }), COUNT);
  const petalMesh  = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 5),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), PETALS_MAX);
  const L  = path.totalLen;
  let   fi = 0, pi = 0;

  for (let f = 0; f < COUNT; f++) {
    const d      = f * (L / COUNT) + Math.random() * (L / COUNT);
    const { pos, right } = path.getAt(d);
    const side   = f % 2 === 0 ? 1 : -1;
    const lat    = (ROAD_W2 / 2 + 0.5 + Math.random() * 20) * side;
    const fx     = pos.x + right.x * lat;
    const fz     = pos.z + right.z * lat;
    if (!_clearOfTrack(fx, fz, 8)) continue;
    const fy     = _groundY(pos.y, fx, fz);
    const h      = 0.3 + Math.random() * 1.1;
    const pCol   = new THREE.Color(_PETAL[Math.floor(Math.random() * _PETAL.length)]);
    const pc     = 4 + Math.floor(Math.random() * 4);
    const pr     = 0.08 + Math.random() * 0.25;
    _dummy.position.set(fx, fy + h * 0.5, fz);
    _dummy.rotation.set(0, 0, 0); _dummy.scale.set(1, h, 1);
    _dummy.updateMatrix(); stemMesh.setMatrixAt(fi, _dummy.matrix);
    for (let p = 0; p < pc && pi < PETALS_MAX; p++) {
      const a = (p / pc) * Math.PI * 2;
      _dummy.position.set(fx + Math.cos(a) * pr * 0.9, fy + h, fz + Math.sin(a) * pr * 0.9);
      _dummy.rotation.set(-0.3, 0, 0); _dummy.scale.setScalar(pr);
      _dummy.updateMatrix();
      petalMesh.setMatrixAt(pi, _dummy.matrix);
      petalMesh.setColorAt(pi, pCol);
      pi++;
    }
    fi++;
  }
  stemMesh.count  = fi;
  petalMesh.count = pi;
  [stemMesh, petalMesh].forEach(m => {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    scene.add(m); _objs.push(m);
  });
}

// ── INIT / DISPOSE ───────────────────────────────────────────────────────────
export function initTrack2() {
  if (_inScene) {
    for (const o of _objs)   scene.add(o);
    for (const g of _groups) scene.add(g);
    return;
  }
  _objs.length = 0; _groups.length = 0;
  const pts    = buildForestPts();
  circuitPath2 = buildPath(pts);
  const L      = circuitPath2.totalLen;

  _initPathSamples(circuitPath2);  // doit être avant _buildTerrain et les décorations

  _buildRibbon(circuitPath2, ROAD_W2,
    new THREE.MeshPhongMaterial({ map: _makeDirtTex(L), color: 0xDDAA80, shininess: 4 }));
  _buildRibbon(circuitPath2, ROAD_W2 + 1.0,
    new THREE.MeshBasicMaterial({ color: 0xA09080, side: THREE.BackSide }));

  _buildTerrain();

  _ambLight2 = new THREE.AmbientLight(0x3A2808, _AMB_BASE); scene.add(_ambLight2); _objs.push(_ambLight2);
  _sunLight2 = new THREE.DirectionalLight(0xFFCC66, _SUN_BASE);
  _sunLight2.position.set(8, 12, -20); scene.add(_sunLight2); _objs.push(_sunLight2);

  _buildTrees(circuitPath2);
  _buildTemples(circuitPath2);
  _buildBushesRocks(circuitPath2);
  _buildGrass(circuitPath2);
  _buildFerns(circuitPath2);
  _buildFlowers(circuitPath2);
  _inScene = true;
}

// Continuous 2 : appelé depuis animateRunner (circuit Forêt uniquement) —
// pulse l'intensité des lumières du circuit sur le beat réel du morceau.
export function updateTrack2Beat() {
  if (!_ambLight2 || !cueManager.isBeatCalibrated()) return;
  const beat = Math.pow(1 - cueManager.getBeatPhase(), 3);
  _ambLight2.intensity = _AMB_BASE * (1 + beat * 0.35);
  _sunLight2.intensity = _SUN_BASE * (1 + beat * 0.35);
}

// Rail (minigames/rail/) : les lumières du circuit suivent la palette du décor — la nuit de
// Forêt les éteint presque, le ciel et le soleil suivent l'heure du jour (sky.js).
let _light = 1;
export function paletteTrack2({ light }) { _light = light; }
export function updateTrack2(dt, playerPos, beat) {
  if (!_ambLight2) return;
  _ambLight2.intensity = _AMB_BASE * _light * (1 + beat * 0.35);
  _sunLight2.intensity = _SUN_BASE * _light * (1 + beat * 0.35);
}

export function disposeTrack2() {
  for (const o of _objs)   scene.remove(o);
  for (const g of _groups) scene.remove(g);
  _inScene = false;
  // Géométries conservées en mémoire — re-ajoutées sans rebuild à la prochaine course
}
