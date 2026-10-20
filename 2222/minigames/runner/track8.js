import * as THREE from 'three';
import { scene, renderer } from '../../world.js';
import { ambLight, skyMesh } from '../../sky.js';
import { audioManager } from '../../audio/AudioManager.js';
import { buildPath, buildIslandPts } from './path.js';

// Circuit Lagon (island) : plages de cocotiers façon Caraïbes, ponton, puis un
// tunnel de verre sous le lagon. Tout le décor répété est en InstancedMesh.

export const ROAD_W8    = 14;
export const ROAD_HALF8 = ROAD_W8 / 2 - 0.7;
export let   circuitPath8 = null;

const WATER_Y   = 0;
const TUBE_R    = 8.8;    // tunnel : la route fait 7 de demi-largeur, les rochers montent à ~5,5
const TUBE_FROM = -2.0;   // le tunnel couvre la route dès qu'elle passe sous ce Y

const _objs   = [];
const _dummy  = new THREE.Object3D();
const _col    = new THREE.Color();
const _q1     = new THREE.Quaternion();
const _q2     = new THREE.Quaternion();
const _axis   = new THREE.Vector3();
const _Y      = new THREE.Vector3(0, 1, 0);
let _inScene  = false;
let _schools = [], _fishIM = null, _rays = [], _boats = null, _bubbles = null, _bubblePool = [];
let _t = 0;
let _seaMat = null;

// ── GÉOGRAPHIE ───────────────────────────────────────────────────────────────
// s = distance signée au rivage : > 0 sur terre (ouest), < 0 en mer (est). La
// côte se décale vers le large au sud pour que la remontée finisse sur un banc
// de sable plutôt qu'en pleine mer.
function _coastX(z) { return 10 + 4 * Math.sin(z * 0.025) + Math.max(0, z - 110) * 0.45; }
function _shoreS(x, z) { return _coastX(z) - x; }

function _farH(x, z) {
  const s = _shoreS(x, z);
  if (s > 0) {
    // Plage large (la route de départ longe la mer à ~30 m), collines au-delà.
    const beach = Math.min(1.2, s * 0.1);
    const hill  = Math.max(0, s - 40) * 0.2 * (0.7 + 0.3 * Math.sin(x * 0.05 + z * 0.03));
    return beach + Math.min(13, hill);
  }
  const depth = Math.min(17, 0.4 + -s * 0.17);
  const reef  = -s > 20 ? (Math.sin(x * 0.21) * Math.cos(z * 0.17) + Math.sin(x * 0.07 + z * 0.11)) * 0.8 : 0;
  return -depth + reef;
}

let _pathSamples = null;

function _initPathSamples(path) {
  const N = 320;
  _pathSamples = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const { pos } = path.getAt(path.totalLen * i / N);
    _pathSamples[i * 3]     = pos.x;
    _pathSamples[i * 3 + 1] = pos.y;
    _pathSamples[i * 3 + 2] = pos.z;
  }
}

function _nearestPath(x, z) {
  let minD2 = Infinity, py = 0;
  for (let i = 0; i < _pathSamples.length; i += 3) {
    const dx = x - _pathSamples[i], dz = z - _pathSamples[i + 2];
    const d2 = dx * dx + dz * dz;
    if (d2 < minD2) { minD2 = d2; py = _pathSamples[i + 1]; }
  }
  return { d: Math.sqrt(minD2), py };
}

// Près de la route, le sol se cale sous elle (tranchée sur terre, banc de sable
// ou fond du tunnel sous l'eau) — sauf sur le ponton : route hors de l'eau
// au-dessus d'un fond marin, qu'on laisse à sa vraie profondeur.
function _hTerrain(x, z) {
  const far = _farH(x, z);
  const { d, py } = _nearestPath(x, z);
  if (py > 0.3 && far < -1.5) return far;
  const t = Math.min(1, Math.max(0, (d - ROAD_W8 * 0.5 - 2) / 26));
  return (py - 0.4) + (far - (py - 0.4)) * t;
}

function _clearOfTrack(x, z, clearance) { return _nearestPath(x, z).d >= clearance; }

function _buildTerrain() {
  const geo = new THREE.PlaneGeometry(760, 760, 130, 130);
  geo.rotateX(-Math.PI / 2);
  geo.translate(36, 0, 0);

  const pos    = geo.attributes.position;
  const colBuf = new Float32Array(pos.count * 3);
  const cSand  = new THREE.Color(0xF3E7CB);
  const cGrass = new THREE.Color(0x7DB24A);
  const cJungle = new THREE.Color(0x3F7A2E);
  const cShoal = new THREE.Color(0xEFE6C6);
  const cMid   = new THREE.Color(0x8FC4A8);
  const cDeep  = new THREE.Color(0x2F6E7A);
  const _c     = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = _hTerrain(x, z);
    pos.setY(i, h);
    const s = _shoreS(x, z);
    if (h >= WATER_Y - 0.3 && s > -4) {
      if (s < 34)      _c.copy(cSand);
      else if (s < 46) _c.lerpColors(cSand, cGrass, (s - 34) / 12);
      else             _c.lerpColors(cGrass, cJungle, Math.min(1, (h - 2) / 8));
    } else {
      const depth = WATER_Y - h;
      if (depth < 4) _c.lerpColors(cShoal, cMid, depth / 4);
      else           _c.lerpColors(cMid, cDeep, Math.min(1, (depth - 4) / 10));
    }
    colBuf[i * 3] = _c.r; colBuf[i * 3 + 1] = _c.g; colBuf[i * 3 + 2] = _c.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colBuf, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true }));
  scene.add(mesh); _objs.push(mesh);
}

// Surface du lagon : vue de dessous, c'est le plafond lumineux du tunnel.
function _buildSea() {
  const geo = new THREE.PlaneGeometry(2000, 2000, 1, 1);
  geo.rotateX(-Math.PI / 2);
  _seaMat = new THREE.MeshPhongMaterial({
    color: 0x1FC2CF, shininess: 90, transparent: true, opacity: 0.5,
    side: THREE.DoubleSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, _seaMat);
  mesh.position.set(36, WATER_Y, 0);
  mesh.renderOrder = 1;
  scene.add(mesh); _objs.push(mesh);
}

// ── ROUTE ────────────────────────────────────────────────────────────────────
function _buildRibbon(path, w, mat, d0 = 0, d1 = path.totalLen, lift = 0) {
  const step = path.totalLen / path.pts.length;
  const pos = [], uvs = [], idx = [];
  let i = 0;
  for (let d = d0; d <= d1 + 1e-6; d += step, i++) {
    const { pos: p, right } = path.getAt(d);
    pos.push(p.x + right.x * w / 2, p.y + lift, p.z + right.z * w / 2,
             p.x - right.x * w / 2, p.y + lift, p.z - right.z * w / 2);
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
  return mesh;
}

function _makeRoadTex(totalLen) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#E9DCC0'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 500; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, r = 1 + Math.random() * 4;
    const d = Math.floor((Math.random() - 0.5) * 26);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${225+d},${205+d},${170+d},0.35)`; ctx.fill();
  }
  // Bords peints turquoise : la route se lit même sur le sable blanc.
  ctx.fillStyle = '#2FD6C8'; ctx.fillRect(14, 0, 14, 512); ctx.fillRect(484, 0, 14, 512);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, Math.round(totalLen / 7));
  return tex;
}

function _makePlankTex(len) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
  const ctx = cv.getContext('2d');
  const tones = ['#A9784A', '#9A6A3E', '#B58553', '#8F6038'];
  for (let k = 0; k < 4; k++) { ctx.fillStyle = tones[k]; ctx.fillRect(0, k * 16, 256, 15); }
  ctx.fillStyle = '#5A3A1E';
  for (let k = 0; k < 4; k++) ctx.fillRect(0, k * 16 + 15, 256, 1);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.rotation = Math.PI / 2;
  tex.repeat.set(len / 1.2, 1);
  return tex;
}

// Plage de d où la condition tient, en un seul tenant (le ponton, le tunnel).
function _rangeWhere(path, test) {
  let d0 = -1, d1 = -1;
  for (let d = 0; d < path.totalLen; d += 1) {
    const { pos } = path.getAt(d);
    if (test(pos)) { if (d0 < 0) d0 = d; d1 = d; }
  }
  return d0 < 0 ? null : [d0, d1];
}

// ── PONTON ───────────────────────────────────────────────────────────────────
function _buildPier(path, [d0, d1]) {
  _buildRibbon(path, ROAD_W8 + 1.2,
    new THREE.MeshPhongMaterial({ map: _makePlankTex(d1 - d0), shininess: 4 }), d0, d1, 0.03);

  const posts = [];
  for (let d = d0; d <= d1; d += 4.5) {
    const { pos, right } = path.getAt(d);
    for (const side of [-1, 1]) {
      const x = pos.x + right.x * side * (ROAD_W8 / 2 + 0.4), z = pos.z + right.z * side * (ROAD_W8 / 2 + 0.4);
      const bottom = _farH(x, z);
      posts.push({ x, z, y0: bottom, y1: pos.y + 0.9 });
    }
  }
  const postIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.26, 1, 6),
    new THREE.MeshPhongMaterial({ color: 0x6E4A2A, flatShading: true }), posts.length);
  posts.forEach((p, i) => {
    _dummy.position.set(p.x, (p.y0 + p.y1) / 2, p.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, p.y1 - p.y0, 1);
    _dummy.updateMatrix();
    postIM.setMatrixAt(i, _dummy.matrix);
  });
  postIM.instanceMatrix.needsUpdate = true;
  scene.add(postIM); _objs.push(postIM);

  // Main courante : un segment de boîte par intervalle entre deux poteaux.
  const n = Math.floor((d1 - d0) / 4.5);
  const railIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.16, 1),
    new THREE.MeshPhongMaterial({ color: 0xF4EEDF, flatShading: true }), n * 2);
  let ri = 0;
  for (let k = 0; k < n; k++) {
    const { pos, tan, right } = path.getAt(d0 + (k + 0.5) * 4.5);
    for (const side of [-1, 1]) {
      _dummy.position.set(pos.x + right.x * side * (ROAD_W8 / 2 + 0.4), pos.y + 0.9, pos.z + right.z * side * (ROAD_W8 / 2 + 0.4));
      _dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
      _dummy.scale.set(1, 1, 4.6);
      _dummy.updateMatrix();
      railIM.setMatrixAt(ri++, _dummy.matrix);
    }
  }
  railIM.instanceMatrix.needsUpdate = true;
  scene.add(railIM); _objs.push(railIM);
}

// ── TUNNEL DE VERRE ──────────────────────────────────────────────────────────
// Demi-cylindre transparent + arceaux tous les 7 m (un sur trois allumé) +
// balises au ras de la route. Les arceaux restent verticaux sur les rampes :
// à 20 % de pente l'écart ne se voit pas.
function _buildTube(path, [d0, d1]) {
  const SEG = 18, step = 2;
  const pos = [], idx = [];
  let row = 0;
  for (let d = d0; d <= d1; d += step, row++) {
    const { pos: p, right } = path.getAt(d);
    for (let k = 0; k <= SEG; k++) {
      const a = Math.PI * k / SEG;
      const lat = Math.cos(a) * TUBE_R;
      pos.push(p.x + right.x * lat, p.y + Math.sin(a) * TUBE_R, p.z + right.z * lat);
    }
    if (row > 0) {
      const a = (row - 1) * (SEG + 1), b = row * (SEG + 1);
      for (let k = 0; k < SEG; k++) idx.push(a + k, b + k, a + k + 1,  b + k, b + k + 1, a + k + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const glass = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({
    color: 0xA8F4FF, shininess: 120, transparent: true, opacity: 0.12,
    side: THREE.DoubleSide, depthWrite: false,
  }));
  glass.renderOrder = 2;
  scene.add(glass); _objs.push(glass);

  const ribGeo = new THREE.TorusGeometry(TUBE_R, 0.2, 5, 22, Math.PI);
  const nRibs  = Math.floor((d1 - d0) / 7) + 1;
  const nLit   = Math.ceil(nRibs / 3);
  const ribIM  = new THREE.InstancedMesh(ribGeo, new THREE.MeshPhongMaterial({ color: 0xDCE8EC, shininess: 60 }), nRibs - nLit + 1);
  const litIM  = new THREE.InstancedMesh(ribGeo, new THREE.MeshBasicMaterial({ color: 0x7FFBFF }), nLit);
  let ri = 0, li = 0;
  for (let k = 0; k < nRibs; k++) {
    const { pos: p, tan } = path.getAt(d0 + k * 7);
    _dummy.position.copy(p);
    _dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    if (k % 3 === 0) litIM.setMatrixAt(li++, _dummy.matrix);
    else             ribIM.setMatrixAt(ri++, _dummy.matrix);
  }
  ribIM.count = ri; litIM.count = li;
  ribIM.instanceMatrix.needsUpdate = true;
  litIM.instanceMatrix.needsUpdate = true;
  scene.add(ribIM); scene.add(litIM); _objs.push(ribIM, litIM);

  // Portiques d'entrée et de sortie : ils émergent de l'eau au bout du ponton
  // et sur le banc de sable.
  const mouthIM = new THREE.InstancedMesh(new THREE.TorusGeometry(TUBE_R + 0.5, 0.9, 6, 24, Math.PI),
    new THREE.MeshPhongMaterial({ color: 0xF6F1E4, flatShading: true }), 2);
  [d0, d1].forEach((d, i) => {
    const { pos: p, tan } = path.getAt(d);
    _dummy.position.copy(p);
    _dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
    _dummy.updateMatrix();
    mouthIM.setMatrixAt(i, _dummy.matrix);
  });
  mouthIM.instanceMatrix.needsUpdate = true;
  scene.add(mouthIM); _objs.push(mouthIM);

  const nLights = Math.floor((d1 - d0) / 4);
  const lightIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.35, 0.12, 0.9),
    new THREE.MeshBasicMaterial({ color: 0x5CF6FF }), nLights * 2);
  let gi = 0;
  for (let k = 0; k < nLights; k++) {
    const { pos: p, tan, right } = path.getAt(d0 + k * 4);
    for (const side of [-1, 1]) {
      _dummy.position.set(p.x + right.x * side * (ROAD_W8 / 2 + 0.5), p.y + 0.06, p.z + right.z * side * (ROAD_W8 / 2 + 0.5));
      _dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
      _dummy.updateMatrix();
      lightIM.setMatrixAt(gi++, _dummy.matrix);
    }
  }
  lightIM.instanceMatrix.needsUpdate = true;
  scene.add(lightIM); _objs.push(lightIM);
}

// ── COCOTIERS ────────────────────────────────────────────────────────────────
// Tronc en deux segments, le haut plus penché : la courbe des cocotiers de
// plage, toujours inclinés vers la mer (+x) à ±35°. Couronne par quaternion
// (droop puis fan), cf _buildOases dans track5.js pour le piège de l'ordre Euler.
function _palmSpots(path) {
  const spots = [];
  for (let d = 0; d < path.totalLen; d += 4) {
    const { pos, right } = path.getAt(d);
    if (pos.y < 0.4 || _shoreS(pos.x, pos.z) < -2) continue;
    for (const side of [-1, 1]) {
      if (Math.random() > 0.7) continue;
      const lat = side * (ROAD_W8 / 2 + 2.5 + Math.random() * 18);
      const x = pos.x + right.x * lat, z = pos.z + right.z * lat;
      if (_shoreS(x, z) > 1.5 && _clearOfTrack(x, z, ROAD_W8 / 2 + 2)) spots.push([x, z]);
    }
  }
  // Une rangée le long du rivage, pour la ligne d'horizon vue du tunnel et du ponton.
  for (let z = -230; z < 230; z += 7) {
    const x = _coastX(z) - 3 - Math.random() * 7;
    if (_clearOfTrack(x, z, ROAD_W8 / 2 + 3)) spots.push([x, z]);
  }
  return spots;
}

function _buildPalms(path) {
  const spots = _palmSpots(path);
  const palms = spots.map(([x, z]) => ({
    x, z, gy: _hTerrain(x, z) - 0.2,
    h: 5 + Math.random() * 3.5,
    lean: 0.12 + Math.random() * 0.22,
    dir: (Math.random() - 0.5) * 1.2,
    fronds: 7 + Math.floor(Math.random() * 3),
  }));
  const nFronds = palms.reduce((s, p) => s + p.fronds, 0);

  const trunkIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.26, 1, 6),
    new THREE.MeshPhongMaterial({ color: 0x9A7650, flatShading: true }), palms.length * 2);
  const frondGeo = new THREE.BoxGeometry(1, 1, 0.12);
  frondGeo.translate(0, 0.5, 0);
  const frondIM = new THREE.InstancedMesh(frondGeo,
    new THREE.MeshPhongMaterial({ color: 0x3E9A3A, flatShading: true, side: THREE.DoubleSide }), nFronds);
  const nutIM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.24, 0),
    new THREE.MeshPhongMaterial({ color: 0x5A3E1E, flatShading: true }), palms.length * 3);

  let ti = 0, fi = 0, ni = 0;
  const base = new THREE.Vector3(), top = new THREE.Vector3(), seg = new THREE.Vector3();
  for (const p of palms) {
    const dx = Math.cos(p.dir), dz = Math.sin(p.dir);
    _axis.set(dz, 0, -dx);   // Y × dir : un angle positif penche le tronc vers dir
    base.set(p.x, p.gy, p.z);
    for (const [frac, tilt] of [[0.55, p.lean], [0.45, p.lean * 2.2]]) {
      const len = p.h * frac;
      _q1.setFromAxisAngle(_axis, tilt);
      seg.copy(_Y).applyQuaternion(_q1).multiplyScalar(len);
      _dummy.position.copy(base).addScaledVector(seg, 0.5);
      _dummy.quaternion.copy(_q1);
      _dummy.scale.set(1, len, 1);
      _dummy.updateMatrix();
      trunkIM.setMatrixAt(ti++, _dummy.matrix);
      base.add(seg);
    }
    top.copy(base);
    for (let f = 0; f < p.fronds; f++) {
      const a = (f / p.fronds) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const len = 2.6 + Math.random() * 1.2;
      _q2.setFromAxisAngle(_Y, a);
      _q1.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -1.25 + (Math.random() - 0.5) * 0.5);
      _dummy.position.copy(top);
      _dummy.quaternion.multiplyQuaternions(_q2, _q1);
      _dummy.scale.set(len * 0.2, len, 1);
      _dummy.updateMatrix();
      frondIM.setMatrixAt(fi++, _dummy.matrix);
    }
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1 + p.dir;
      _dummy.position.set(top.x + Math.cos(a) * 0.3, top.y - 0.35, top.z + Math.sin(a) * 0.3);
      _dummy.quaternion.identity();
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      nutIM.setMatrixAt(ni++, _dummy.matrix);
    }
  }
  for (const im of [trunkIM, frondIM, nutIM]) {
    im.instanceMatrix.needsUpdate = true;
    scene.add(im); _objs.push(im);
  }
  _dummy.quaternion.identity();
}

// ── VILLAGE, BROUSSE, PARASOLS ───────────────────────────────────────────────
const HOUSE_COLS = [0xF7B5C4, 0xFFE08A, 0x8EE3D6, 0xB9D7FF, 0xFFC59E, 0xC9F2A7];
const ROOF_COLS  = [0xD9534F, 0x3A8FB7, 0xF4F1EA, 0x2E9E83];

function _buildVillage(path) {
  const houses = [];
  for (let d = 0; d < path.totalLen; d += 9) {
    const { pos, tan, right } = path.getAt(d);
    if (pos.x > -36) continue;   // le crochet intérieur (x ≈ -40…-62)
    for (const side of [-1, 1]) {
      if (Math.random() < 0.25) continue;
      const lat = side * (ROAD_W8 / 2 + 6 + Math.random() * 6);
      const x = pos.x + right.x * lat, z = pos.z + right.z * lat;
      if (!_clearOfTrack(x, z, ROAD_W8 / 2 + 4)) continue;
      houses.push({ x, z, gy: _hTerrain(x, z), yaw: Math.atan2(tan.x, tan.z),
                    w: 4 + Math.random() * 2.5, h: 2.8 + Math.random() * 1.4, dp: 4 + Math.random() * 1.5 });
    }
  }
  const bodyIM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshPhongMaterial({ flatShading: true }), Math.max(1, houses.length));
  const roofGeo = new THREE.ConeGeometry(0.75, 1, 4);
  roofGeo.rotateY(Math.PI / 4);
  const roofIM = new THREE.InstancedMesh(roofGeo, new THREE.MeshPhongMaterial({ flatShading: true }), Math.max(1, houses.length));
  houses.forEach((hs, i) => {
    _dummy.position.set(hs.x, hs.gy + hs.h / 2 - 0.3, hs.z);
    _dummy.rotation.set(0, hs.yaw, 0);
    _dummy.scale.set(hs.w, hs.h, hs.dp);
    _dummy.updateMatrix();
    bodyIM.setMatrixAt(i, _dummy.matrix);
    bodyIM.setColorAt(i, _col.set(HOUSE_COLS[i % HOUSE_COLS.length]));
    _dummy.position.y = hs.gy + hs.h - 0.3 + 1.0;
    _dummy.scale.set(hs.w * 1.45, 2, hs.dp * 1.45);
    _dummy.updateMatrix();
    roofIM.setMatrixAt(i, _dummy.matrix);
    roofIM.setColorAt(i, _col.set(ROOF_COLS[Math.floor(Math.random() * ROOF_COLS.length)]));
  });
  bodyIM.count = roofIM.count = houses.length;
  for (const im of [bodyIM, roofIM]) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    scene.add(im); _objs.push(im);
  }
}

const BUSH_COLS = [0x2E7A2A, 0x3F8F34, 0x24662A, 0x4FA040, 0xE0457B, 0xF27A3A];

function _buildBushes(path) {
  const MAX = 320;
  const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshPhongMaterial({ flatShading: true }), MAX);
  let bi = 0;
  for (let k = 0; k < MAX * 3 && bi < MAX; k++) {
    const { pos, right } = path.getAt(Math.random() * path.totalLen);
    const lat = (Math.random() < 0.5 ? -1 : 1) * (ROAD_W8 / 2 + 3 + Math.random() * 40);
    const x = pos.x + right.x * lat, z = pos.z + right.z * lat;
    if (_shoreS(x, z) < 30 || !_clearOfTrack(x, z, ROAD_W8 / 2 + 1.5)) continue;
    const sc = 0.6 + Math.random() * 1.3;
    _dummy.position.set(x, _hTerrain(x, z) + sc * 0.4, z);
    _dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    _dummy.scale.set(sc, sc * 0.8, sc);
    _dummy.updateMatrix();
    im.setMatrixAt(bi, _dummy.matrix);
    // Une touffe sur six fleurie (hibiscus, bougainvillier).
    im.setColorAt(bi, _col.set(BUSH_COLS[Math.random() < 0.17 ? 4 + (bi & 1) : bi % 4]));
    bi++;
  }
  im.count = bi;
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  scene.add(im); _objs.push(im);
}

const PARASOL_COLS = [0xFF4D5E, 0xFFD23F, 0x2BC4E0, 0xFFFFFF, 0xFF8A3D];

function _buildParasols(path) {
  const spots = [];
  for (let d = path.totalLen - 120; d < path.totalLen + 60; d += 7) {
    const { pos, right } = path.getAt(d);
    for (const side of [-1, 1]) {
      const lat = side * (ROAD_W8 / 2 + 4 + Math.random() * 10);
      const x = pos.x + right.x * lat, z = pos.z + right.z * lat;
      const s = _shoreS(x, z);
      if (s > 1 && s < 24 && _clearOfTrack(x, z, ROAD_W8 / 2 + 3)) spots.push([x, z]);
    }
  }
  const poleIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 4),
    new THREE.MeshPhongMaterial({ color: 0xEDE6D6 }), spots.length);
  const topIM  = new THREE.InstancedMesh(new THREE.ConeGeometry(1.5, 0.6, 8),
    new THREE.MeshPhongMaterial({ flatShading: true }), spots.length);
  spots.forEach(([x, z], i) => {
    const gy = _hTerrain(x, z);
    _dummy.rotation.set((Math.random() - 0.5) * 0.25, 0, (Math.random() - 0.5) * 0.25);
    _dummy.scale.setScalar(1);
    _dummy.position.set(x, gy + 1.2, z);
    _dummy.updateMatrix();
    poleIM.setMatrixAt(i, _dummy.matrix);
    _dummy.position.set(x, gy + 2.5, z);
    _dummy.updateMatrix();
    topIM.setMatrixAt(i, _dummy.matrix);
    topIM.setColorAt(i, _col.set(PARASOL_COLS[i % PARASOL_COLS.length]));
  });
  for (const im of [poleIM, topIM]) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    scene.add(im); _objs.push(im);
  }
}

// ── LOINTAINS : volcan, voiliers ─────────────────────────────────────────────
function _buildVolcano() {
  const geo = new THREE.CylinderGeometry(14, 120, 85, 18, 4);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const lo = new THREE.Color(0x3F7A2E), hi = new THREE.Color(0x6B5A4A), _c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const k = (pos.getY(i) + 42.5) / 85;
    _c.lerpColors(lo, hi, Math.min(1, Math.max(0, (k - 0.35) / 0.4)));
    cols[i * 3] = _c.r; cols[i * 3 + 1] = _c.g; cols[i * 3 + 2] = _c.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true }));
  mesh.position.set(-200, 34, -30);
  scene.add(mesh); _objs.push(mesh);
}

const BOAT_SPOTS = [[70, 30], [92, -75], [168, -20], [55, 122], [185, 95]];

function _buildBoats() {
  const hullGeo = new THREE.BoxGeometry(1.8, 0.8, 5.5);
  hullGeo.translate(0, 0.2, 0);
  const sailGeo = new THREE.BufferGeometry();
  sailGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.6, -1.6, 0, 7, -0.2, 0, 0.6, 1.8], 3));
  sailGeo.computeVertexNormals();
  const hullIM = new THREE.InstancedMesh(hullGeo, new THREE.MeshPhongMaterial({ color: 0xF6F3EA, flatShading: true }), BOAT_SPOTS.length);
  const sailIM = new THREE.InstancedMesh(sailGeo, new THREE.MeshPhongMaterial({ color: 0xFFFFFF, side: THREE.DoubleSide, flatShading: true }), BOAT_SPOTS.length);
  for (const im of [hullIM, sailIM]) { im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(im); _objs.push(im); }
  _boats = { hullIM, sailIM };
  _updateBoats();
}

function _updateBoats() {
  BOAT_SPOTS.forEach(([x, z], i) => {
    const ph = i * 1.7;
    _dummy.position.set(x, WATER_Y + Math.sin(_t * 0.9 + ph) * 0.15, z);
    _dummy.rotation.set(0, i * 1.3, Math.sin(_t * 0.7 + ph) * 0.05);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    _boats.hullIM.setMatrixAt(i, _dummy.matrix);
    _boats.sailIM.setMatrixAt(i, _dummy.matrix);
  });
  _boats.hullIM.instanceMatrix.needsUpdate = true;
  _boats.sailIM.instanceMatrix.needsUpdate = true;
}

// ── RÉCIF ────────────────────────────────────────────────────────────────────
const CORAL_COLS = [0xFF6F91, 0xFF9A5A, 0xB46BFF, 0xFFD45A, 0x4FE0C4, 0xFF4F6E];

function _reefSpot(path, [d0, d1], latMin, latMax) {
  const d = d0 + Math.random() * (d1 - d0);
  const { pos, right } = path.getAt(d);
  const lat = (Math.random() < 0.5 ? -1 : 1) * (latMin + Math.random() * (latMax - latMin));
  const x = pos.x + right.x * lat, z = pos.z + right.z * lat;
  const h = _hTerrain(x, z);
  return h < WATER_Y - 3 && _clearOfTrack(x, z, latMin) ? { x, z, h } : null;
}

function _makeRayTex() {
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 128;
  const ctx = cv.getContext('2d');
  const v = ctx.createLinearGradient(0, 0, 0, 128);
  v.addColorStop(0, 'rgba(255,255,255,0.9)'); v.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, 32, 128);
  ctx.globalCompositeOperation = 'destination-in';
  const h = ctx.createLinearGradient(0, 0, 32, 0);
  h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.5, 'rgba(0,0,0,1)'); h.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = h; ctx.fillRect(0, 0, 32, 128);
  return new THREE.CanvasTexture(cv);
}

function _buildReef(path, range) {
  const kinds = [
    { geo: new THREE.IcosahedronGeometry(1, 0), n: 160, sc: () => [1 + Math.random() * 1.6, 0.6 + Math.random() * 0.6] },  // coraux cerveaux
    { geo: new THREE.ConeGeometry(0.5, 1, 5),   n: 140, sc: () => [0.6 + Math.random() * 0.6, 2 + Math.random() * 3.5] },  // branches
    { geo: new THREE.CylinderGeometry(0.35, 0.45, 1, 6), n: 90, sc: () => [0.8 + Math.random() * 0.5, 1.5 + Math.random() * 3] }, // éponges
  ];
  for (const kd of kinds) {
    const im = new THREE.InstancedMesh(kd.geo, new THREE.MeshPhongMaterial({ flatShading: true, shininess: 20 }), kd.n);
    let i = 0;
    for (let tries = 0; tries < kd.n * 4 && i < kd.n; tries++) {
      const s = _reefSpot(path, range, TUBE_R + 2, 46);
      if (!s) continue;
      const [w, h] = kd.sc();
      _dummy.position.set(s.x, s.h + h * 0.4, s.z);
      _dummy.rotation.set((Math.random() - 0.5) * 0.4, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.4);
      _dummy.scale.set(w, h, w);
      _dummy.updateMatrix();
      im.setMatrixAt(i, _dummy.matrix);
      im.setColorAt(i, _col.set(CORAL_COLS[Math.floor(Math.random() * CORAL_COLS.length)]));
      i++;
    }
    im.count = i;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    scene.add(im); _objs.push(im);
  }

  const weedIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.25, 1, 0.08),
    new THREE.MeshPhongMaterial({ color: 0x3E9A5A, side: THREE.DoubleSide }), 120);
  let wi = 0;
  for (let tries = 0; tries < 480 && wi < 120; tries++) {
    const s = _reefSpot(path, range, TUBE_R + 1.5, 36);
    if (!s) continue;
    const h = 2 + Math.random() * 5;
    _dummy.position.set(s.x, s.h + h / 2, s.z);
    _dummy.rotation.set((Math.random() - 0.5) * 0.3, Math.random() * Math.PI, (Math.random() - 0.5) * 0.3);
    _dummy.scale.set(1, h, 1);
    _dummy.updateMatrix();
    weedIM.setMatrixAt(wi++, _dummy.matrix);
  }
  weedIM.count = wi;
  weedIM.instanceMatrix.needsUpdate = true;
  scene.add(weedIM); _objs.push(weedIM);

  // Rais de lumière tombant de la surface, deux plans croisés par rai. Fondus
  // en haut/bas et sur les bords : en aplat, ils se lisaient comme des panneaux.
  const RAYS = 14;
  const rayGeo = new THREE.PlaneGeometry(5, 16);
  rayGeo.translate(0, -8, 0);
  const rayIM = new THREE.InstancedMesh(rayGeo, new THREE.MeshBasicMaterial({
    map: _makeRayTex(), color: 0xC8FFF4, transparent: true, opacity: 0.22, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }), RAYS * 2);
  for (let k = 0; k < RAYS; k++) {
    const { pos, right } = path.getAt(range[0] + (k + 0.5) / RAYS * (range[1] - range[0]));
    const lat = (Math.random() - 0.5) * 30;
    const yaw = Math.random() * Math.PI;
    for (let c = 0; c < 2; c++) {
      _dummy.position.set(pos.x + right.x * lat, WATER_Y - 0.2, pos.z + right.z * lat);
      _dummy.rotation.set(0.25, yaw + c * Math.PI / 2, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      rayIM.setMatrixAt(k * 2 + c, _dummy.matrix);
    }
  }
  rayIM.instanceMatrix.needsUpdate = true;
  scene.add(rayIM); _objs.push(rayIM);
}

// ── FAUNE : bancs de poissons, raies, bulles ─────────────────────────────────
const FISH_COLS  = [0xFFD23F, 0x2B8CFF, 0xFF7A2E, 0x4FE0C4, 0xFF5FA2];
const PER_SCHOOL = 14;

function _buildFish(path, range) {
  _schools = [];
  for (let k = 0; k < 8; k++) {
    const { pos, right } = path.getAt(range[0] + (k + 0.5) / 8 * (range[1] - range[0]));
    const lat = (k % 2 ? 1 : -1) * (TUBE_R + 6 + Math.random() * 14);
    _schools.push({
      cx: pos.x + right.x * lat, cz: pos.z + right.z * lat,
      cy: Math.min(WATER_Y - 2.5, pos.y + 3 + Math.random() * 6),
      r: 4 + Math.random() * 4, speed: (0.35 + Math.random() * 0.3) * (k % 3 ? 1 : -1), ph: Math.random() * 6,
      off: Array.from({ length: PER_SCHOOL }, () => [(Math.random() - 0.5) * 3, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 3]),
    });
  }
  const geo = new THREE.IcosahedronGeometry(1, 0);
  geo.scale(0.22, 0.32, 0.6);
  _fishIM = new THREE.InstancedMesh(geo, new THREE.MeshPhongMaterial({ flatShading: true, shininess: 40 }), _schools.length * PER_SCHOOL);
  _fishIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _schools.forEach((s, k) => {
    for (let f = 0; f < PER_SCHOOL; f++) _fishIM.setColorAt(k * PER_SCHOOL + f, _col.set(FISH_COLS[k % FISH_COLS.length]));
  });
  if (_fishIM.instanceColor) _fishIM.instanceColor.needsUpdate = true;
  scene.add(_fishIM); _objs.push(_fishIM);
  _updateFish();
}

function _updateFish() {
  let i = 0;
  for (const s of _schools) {
    const a = s.ph + _t * s.speed;
    const cx = s.cx + Math.cos(a) * s.r, cz = s.cz + Math.sin(a) * s.r;
    const yaw = Math.atan2(-Math.sin(a) * s.speed, Math.cos(a) * s.speed);
    for (const [ox, oy, oz] of s.off) {
      _dummy.position.set(cx + ox, s.cy + oy + Math.sin(_t * 2 + ox) * 0.2, cz + oz);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      _fishIM.setMatrixAt(i++, _dummy.matrix);
    }
  }
  _fishIM.instanceMatrix.needsUpdate = true;
}

// Raies : elles planent au-dessus du tunnel, on les voit passer à travers le verre.
function _makeRay() {
  const g = new THREE.Group();
  const mat = new THREE.MeshPhongMaterial({ color: 0x1D3A4A, emissive: 0x0E4A5A, flatShading: true, side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), mat);
  body.scale.set(0.9, 0.22, 1.3);
  g.add(body);
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.7, 0, 0, 0.9, 2.4, 0, 0.1], 3));
  wingGeo.computeVertexNormals();
  const wings = [-1, 1].map(side => {
    const pivot = new THREE.Group();
    pivot.position.x = side * 0.6;
    const w = new THREE.Mesh(wingGeo, mat);
    w.scale.x = side;
    pivot.add(w);
    g.add(pivot);
    return pivot;
  });
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.07, 2.4, 5), mat);
  tail.rotation.x = Math.PI / 2;
  tail.position.z = -2.2;
  g.add(tail);
  g.scale.setScalar(2.2);
  scene.add(g); _objs.push(g);
  return g;
}

function _buildRays(path, range) {
  _rays = [0.3, 0.72].map((f, k) => {
    const { pos } = path.getAt(range[0] + f * (range[1] - range[0]));
    return { g: _makeRay(), cx: pos.x, cz: pos.z, y: pos.y + TUBE_R + 2.5, r: 22, a: k * Math.PI, dir: k ? -1 : 1 };
  });
}

function _makeBubbleSprite() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 32;
  const ctx = cv.getContext('2d');
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(16, 16, 12, 0, Math.PI * 2); ctx.stroke();
  return new THREE.CanvasTexture(cv);
}

function _buildBubbles(path, range) {
  const N = 160;
  _bubblePool = [];
  const arr = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const { pos, right } = path.getAt(range[0] + Math.random() * (range[1] - range[0]));
    const lat = (Math.random() < 0.5 ? -1 : 1) * (TUBE_R + 1 + Math.random() * 20);
    const x = pos.x + right.x * lat, z = pos.z + right.z * lat;
    const floor = _hTerrain(x, z);
    _bubblePool.push({ x, z, floor, y: floor + Math.random() * (WATER_Y - floor), v: 1 + Math.random() * 1.5 });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
  _bubbles = new THREE.Points(geo, new THREE.PointsMaterial({
    map: _makeBubbleSprite(), color: 0xDFFFFF, size: 0.55, transparent: true, opacity: 0.7, depthWrite: false,
  }));
  scene.add(_bubbles); _objs.push(_bubbles);
  _updateBubbles(0);
}

function _updateBubbles(dt) {
  const a = _bubbles.geometry.attributes.position.array;
  _bubblePool.forEach((b, i) => {
    b.y += b.v * dt;
    if (b.y > WATER_Y - 0.2) b.y = b.floor;
    a[i * 3] = b.x + Math.sin(_t * 1.5 + i) * 0.25; a[i * 3 + 1] = b.y; a[i * 3 + 2] = b.z;
  });
  _bubbles.geometry.attributes.position.needsUpdate = true;
}

export function updateTrack8(dt) {
  _t += dt;
  if (_fishIM) _updateFish();
  for (const r of _rays) {
    r.a += dt * 0.18 * r.dir;
    r.g.position.set(r.cx + Math.cos(r.a) * r.r, r.y + Math.sin(r.a * 2) * 1.2, r.cz + Math.sin(r.a) * r.r);
    r.g.rotation.set(0, Math.atan2(-Math.sin(r.a) * r.dir, Math.cos(r.a) * r.dir), 0);
    const flap = Math.sin(_t * 1.6 + r.dir) * 0.35;
    r.g.children[1].rotation.z = -flap;
    r.g.children[2].rotation.z = flap;
  }
  if (_boats) _updateBoats();
  if (_bubbles) _updateBubbles(dt);
}

// ── SOUS L'EAU ───────────────────────────────────────────────────────────────
// Appelé APRÈS updateDayNight (main.js → applyRaceAtmosphere), qui réécrit la
// couleur du fog et l'ambiante chaque frame ; near/far viennent de camera.js
// juste avant, recalculés de zéro à chaque frame — on peut donc les mélanger
// sans dériver (même principe qu'animateIsland).
const _fogUnder = new THREE.Color(0x0D6E7E);
const _ambUnder = new THREE.Color(0x2A8A99);

export function applyIslandAtmosphere(camera) {
  const k = Math.max(0, Math.min(1, (WATER_Y - camera.position.y) / 0.6));
  audioManager.setLowpassFrequency(20000 + (900 - 20000) * k);
  // Le dôme du ciel (rayon 210, sans fog) passait sous la surface en bande
  // sombre à l'horizon : sous l'eau, on le masque et le fond prend la couleur du fog.
  if (_seaMat) _seaMat.opacity = 0.5 + 0.45 * k;
  skyMesh.visible = k < 0.5;
  if (k <= 0) return;
  scene.fog.color.lerp(_fogUnder, k * 0.9);
  ambLight.color.lerp(_ambUnder, k * 0.6);
  // Plus clair que l'eau d'island (near 3 / far 42) : à 40 u/s il faut voir
  // un rocher ~1,5 s avant de l'atteindre.
  scene.fog.near += (8  - scene.fog.near) * k;
  scene.fog.far  += (85 - scene.fog.far)  * k;
  renderer.setClearColor(scene.fog.color);
}

// ── INIT / DISPOSE ───────────────────────────────────────────────────────────
export function initTrack8() {
  _t = 0;
  if (_inScene) {
    for (const o of _objs) scene.add(o);
    return;
  }
  _objs.length = 0;
  const path   = buildPath(buildIslandPts());
  circuitPath8 = path;
  _initPathSamples(path);

  _buildTerrain();
  _buildSea();
  _buildRibbon(path, ROAD_W8, new THREE.MeshPhongMaterial({ map: _makeRoadTex(path.totalLen), shininess: 8 }));
  _buildRibbon(path, ROAD_W8 + 1.0, new THREE.MeshBasicMaterial({ color: 0xBFAE8A, side: THREE.BackSide }));

  const amb = new THREE.AmbientLight(0x6A8A90, 1.2); scene.add(amb); _objs.push(amb);
  const sun = new THREE.DirectionalLight(0xFFF2D8, 1.5);
  sun.position.set(30, 40, 10); scene.add(sun); _objs.push(sun);

  const pier = _rangeWhere(path, p => p.y > 0.3 && _farH(p.x, p.z) < -1.5);
  if (pier) _buildPier(path, pier);
  const tube = _rangeWhere(path, p => p.y < TUBE_FROM);
  if (tube) {
    _buildTube(path, tube);
    _buildReef(path, tube);
    _buildFish(path, tube);
    _buildRays(path, tube);
    _buildBubbles(path, tube);
  }
  _buildPalms(path);
  _buildVillage(path);
  _buildBushes(path);
  _buildParasols(path);
  _buildVolcano();
  _buildBoats();

  _inScene = true;
}

export function disposeTrack8() {
  for (const o of _objs) scene.remove(o);
  _inScene = false;
  audioManager.setLowpassFrequency(20000);
  skyMesh.visible = true;
  // Géométries conservées — re-ajoutées sans rebuild à la prochaine course
}
