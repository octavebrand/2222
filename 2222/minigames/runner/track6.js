import * as THREE from 'three';
import { scene } from '../../world.js';
import { buildPath, buildMountainsPts } from './path.js';
import { BOOST_COUNT } from './obstacles.js';

export const ROAD_W6    = 16;
export const ROAD_HALF6 = ROAD_W6 / 2 - 0.7;
export let   circuitPath6 = null;

const _objs  = [];
const _texs  = [];
const _dummy = new THREE.Object3D();
const _col   = new THREE.Color();
const _basis = new THREE.Matrix4();
const _vUp   = new THREE.Vector3();
const _vT    = new THREE.Vector3();
const _vR    = new THREE.Vector3();
let _inScene = false;
let _totalLen = 1;
let _marks = {};
let _planarLen = 1;

// Distance sur le tracé d'un repère de buildMountainsPts + décalage en mètres
// (planaires ; l'écart avec la longueur 3D reste sous 0,5 %).
const _at = (mark, off = 0) => (_marks[mark] + off) / _planarLen * _totalLen;

// Au-dessus de ~42 m on est sortis des nuages : plus de pluie, fog ouvert.
// Partagé par camera.js (fog) et index.js (densité de pluie).
export function crestK(y) {
  const t = Math.min(1, Math.max(0, (y - 30) / 12));
  return t * t * (3 - 2 * t);
}

// ── ÉCHANTILLONS DU TRACÉ ────────────────────────────────────────────────────
// 760 points (un tous les ~2 m) : sur une pente de 20% un échantillon plus
// espacé laisse le terrain dépasser de la route.
let _ps = null;   // x, y, z entrelacés
let _pn = 0;

function _initPathSamples(path) {
  _pn = 760;
  _ps = new Float32Array(_pn * 3);
  for (let i = 0; i < _pn; i++) {
    const { pos } = path.getAt(path.totalLen * i / _pn);
    _ps[i * 3] = pos.x; _ps[i * 3 + 1] = pos.y; _ps[i * 3 + 2] = pos.z;
  }
}

function _nearestPath(x, z) {
  let minD2 = Infinity, py = 0;
  for (let i = 0; i < _ps.length; i += 3) {
    const dx = x - _ps[i], dz = z - _ps[i + 2];
    const d2 = dx * dx + dz * dz;
    if (d2 < minD2) { minD2 = d2; py = _ps[i + 1]; }
  }
  return { d: Math.sqrt(minD2), py };
}

function _clearOfTrack(x, z, clearance) { return _nearestPath(x, z).d >= clearance; }

// ── TERRAIN ──────────────────────────────────────────────────────────────────
// Près de la route : suit le Y du tracé (un peu en dessous, pour que la route
// ne soit jamais mangée par une facette). Loin : moyenne pondérée de l'altitude
// des tronçons voisins — la pente entre deux lacets est lisse au lieu de
// sauter d'un Y à l'autre à mi-chemin (un nearest brut ferait des marches).
let _cx = 0, _cz = 0, _rimR = 0;

function _baseNoise(x, z) {
  return Math.sin(x * 0.03 + 1.0) * Math.cos(z * 0.027) * 2.5 + Math.sin(x * 0.08 + z * 0.05) * 1.5;
}

function _farField(x, z) {
  const SIG2 = 2 * 26 * 26, CUT2 = 85 * 85;
  let sw = 0, sy = 0;
  for (let i = 0; i < _ps.length; i += 3) {
    const dx = x - _ps[i], dz = z - _ps[i + 2];
    const d2 = dx * dx + dz * dz;
    if (d2 > CUT2) continue;
    const w = Math.exp(-d2 / SIG2);
    sw += w; sy += w * _ps[i + 1];
  }
  return (sy + 0.02 * _baseNoise(x, z)) / (sw + 0.02);
}

function _hTerrain(x, z) {
  const { d, py } = _nearestPath(x, z);
  let t = Math.min(1, Math.max(0, (d - ROAD_W6 * 0.5 - 2) / 26));
  t = t * t * (3 - 2 * t);
  let h = (py - 0.4) + (_farField(x, z) - (py - 0.4)) * t;
  // Cuvette : le bord du monde remonte, sinon la plaque finit en falaise sur le vide.
  let r = Math.min(1, Math.max(0, (Math.hypot(x - _cx, z - _cz) - _rimR) / 40));
  r = r * r * (3 - 2 * r);
  return h + r * 75;
}

function _buildTerrain(path) {
  let sx = 0, sz = 0;
  for (const p of path.pts) { sx += p.x; sz += p.z; }
  _cx = sx / path.pts.length; _cz = sz / path.pts.length;
  let rmax = 0;
  for (const p of path.pts) rmax = Math.max(rmax, Math.hypot(p.x - _cx, p.z - _cz));
  _rimR = rmax + 30;
  const size = (rmax + 75) * 2;

  const geo = new THREE.PlaneGeometry(size, size, 150, 150);
  geo.rotateX(-Math.PI / 2);
  geo.translate(_cx, 0, _cz);
  const pos = geo.attributes.position;
  const colBuf = new Float32Array(pos.count * 3);
  const cLow = new THREE.Color(0x2D5A2A), cMid = new THREE.Color(0x3F6E35);
  const cRock = new THREE.Color(0x5F6F58), cHigh = new THREE.Color(0x7C8576);
  const cSoil = new THREE.Color(0x24331F);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = _hTerrain(x, z);
    pos.setY(i, h);
    if (h < 22)      c.lerpColors(cLow, cMid, Math.max(0, h) / 22);
    else if (h < 42) c.lerpColors(cMid, cRock, (h - 22) / 20);
    else             c.lerpColors(cRock, cHigh, Math.min(1, (h - 42) / 20));
    const { d } = _nearestPath(x, z);
    if (d < ROAD_W6 * 0.5 + 3) c.lerp(cSoil, 0.55);
    const n = 1 + (Math.random() - 0.5) * 0.12;
    colBuf[i * 3] = c.r * n; colBuf[i * 3 + 1] = c.g * n; colBuf[i * 3 + 2] = c.b * n;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colBuf, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({
    vertexColors: true, flatShading: true, shininess: 18, specular: 0x4A5E70,
  }));
  scene.add(mesh); _objs.push(mesh);
}

// ── ROUTE ────────────────────────────────────────────────────────────────────
function _makeRoadTex(totalLen) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#242930'; ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 500; i++) {
    const v = 28 + Math.floor(Math.random() * 22);
    ctx.fillStyle = `rgba(${v},${v + 3},${v + 8},0.35)`;
    ctx.fillRect(Math.random() * 128, Math.random() * 256, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
  ctx.fillStyle = '#D8DEE4';
  ctx.fillRect(7, 0, 4, 256); ctx.fillRect(117, 0, 4, 256);
  ctx.fillStyle = '#E8B84A';
  ctx.fillRect(62, 0, 4, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, Math.round(totalLen / 14));
  _texs.push(tex);
  return tex;
}

// Ruban parallèle au tracé, de la fraction f0 à f1, décalé latéralement de `off`.
function _buildRibbon(path, w, mat, f0 = 0, f1 = 1, off = 0, dy = 0) {
  const N = Math.max(2, Math.round((f1 - f0) * path.pts.length));
  const pos = [], uvs = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const d = path.totalLen * (f0 + (f1 - f0) * i / N);
    const { pos: p, right } = path.getAt(d);
    const cx = p.x + right.x * off, cz = p.z + right.z * off;
    pos.push(cx + right.x * w / 2, p.y + dy, cz + right.z * w / 2,
             cx - right.x * w / 2, p.y + dy, cz - right.z * w / 2);
    const v = d / path.totalLen;
    uvs.push(0, v, 1, v);
    if (i > 0) { const a = (i - 1) * 2, b = i * 2; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv',       new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh); _objs.push(mesh);
}

function _buildStartLine(path) {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 8;
  const ctx = cv.getContext('2d');
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) {
    ctx.fillStyle = (i + j) % 2 ? '#101418' : '#F2F4F6';
    ctx.fillRect(i * 4, j * 4, 4, 4);
  }
  const tex = new THREE.CanvasTexture(cv); _texs.push(tex);
  const geo = new THREE.PlaneGeometry(ROAD_W6, 1.6); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex }));
  const { pos, tan } = path.getAt(0);
  m.position.set(pos.x, pos.y + 0.07, pos.z);
  m.rotation.y = Math.atan2(tan.x, tan.z);
  scene.add(m); _objs.push(m);
}

// ── FLAQUES (aquaplaning) ────────────────────────────────────────────────────
// [fraction du tour, voies latérales]. Les tours à 3 voies couvrent toute la
// largeur : il faut sauter par-dessus. Aucune dans la zone de crête (pas de
// pluie là-haut). Écartées d'au moins ~80 m APRÈS un plot de boost (obstacles.js,
// fractions (i+0.5)/8) : le boost annule l'aquaplaning pendant son overclock
// (~2 s), une flaque posée juste derrière un plot ne servirait à rien.
const PUDDLE_R = 3.4;
const PUDDLES = [
  ['zig1', 120, [-4.5, 3.5]],
  ['zig2',  50, [-5, 0, 5]],
  ['zig2', 110, [4]],
  ['hp2',  105, [-4]],        // 2e moitié de l'épingle qui se referme
  ['zig3',  85, [-5, 0, 5]],  // en plein double S
  ['desc', 216, [-5, 0, 5]],
  ['desc', 319, [-3.5, 4]],
  ['approach', 50, [-5, 0, 5]],
];
// Hors d'une fenêtre de 85 m derrière chaque plot : décale vers l'avant si besoin.
function _afterPad(d) {
  for (let k = 0; k < BOOST_COUNT; k++) {
    const p = (k + 0.5) / BOOST_COUNT * _totalLen;
    if (d > p - 1 && d < p + 85) return p + 85;
  }
  return d;
}
let _puddles = [];
let _puddleDir = 1;

function _buildPuddles(path) {
  const defs = [];
  PUDDLES.forEach(([m, off, lanes], k) => lanes.forEach(l => defs.push({ d: _afterPad(_at(m, off)), l, dir: k % 2 ? -1 : 1 })));
  const geo = new THREE.CircleGeometry(PUDDLE_R, 20);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshPhongMaterial({
    color: 0x1B3552, specular: 0xBBD4FF, shininess: 140,
    transparent: true, opacity: 0.78, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const im = new THREE.InstancedMesh(geo, mat, defs.length);
  _puddles = [];
  defs.forEach((p, i) => {
    const { pos, tan, right } = path.getAt(p.d);
    _vT.copy(tan); _vR.copy(right);
    _vUp.crossVectors(_vR, _vT).normalize();
    // Posée dans le plan de la route (pente comprise) : un disque horizontal
    // sur 14% de pente couperait la chaussée d'un côté et flotterait de l'autre.
    _basis.makeBasis(_vR, _vUp, _vT);
    _dummy.quaternion.setFromRotationMatrix(_basis);
    _dummy.position.set(pos.x + _vR.x * p.l, pos.y + 0.05, pos.z + _vR.z * p.l);
    _dummy.scale.set(1, 1, 1.25);
    _dummy.updateMatrix();
    im.setMatrixAt(i, _dummy.matrix);
    _puddles.push({ x: _dummy.position.x, z: _dummy.position.z, dir: p.dir, state: 0 });
  });
  im.instanceMatrix.needsUpdate = true;
  scene.add(im); _objs.push(im);
}

// 0 rien · 1 éclaboussure (au sol) · 2 saut propre (en l'air à l'entrée).
// Un état par flaque, remis à zéro à la sortie : une flaque ne sanctionne ni
// ne récompense qu'une fois par passage, même si on retombe dedans.
export function checkPuddle(px, pz, above) {
  let res = 0;
  for (const p of _puddles) {
    const dx = px - p.x, dz = pz - p.z;
    if (dx * dx + dz * dz >= PUDDLE_R * PUDDLE_R) { p.state = 0; continue; }
    if (p.state !== 0) continue;
    p.state = above > 0.45 ? 2 : 1;
    if (p.state === 1) { res = 1; _puddleDir = p.dir; }
    else if (res === 0) res = 2;
  }
  return res;
}
export function getPuddleDir() { return _puddleDir; }

// ── CRÊTES : lancement auto, comme les rampes du Désert mais sans boost ──────
let _crestDists = [];

function _distOfIdx(pts, idx) {
  let d = 0;
  for (let i = 0; i < idx; i++) d += pts[i].distanceTo(pts[i + 1]);
  return d;
}

export function checkCrestLaunch(prevDist, newDist) {
  if (!_crestDists.length) return false;
  const k = Math.floor(prevDist / _totalLen);
  for (const cd of _crestDists) {
    for (const kk of [k, k + 1]) {
      const abs = cd + kk * _totalLen;
      if (prevDist < abs && newDist >= abs) return true;
    }
  }
  return false;
}

// ── MOUTONS FLUOS : traversées de route ─────────────────────────────────────
// Six moutons par point de passage, étalés sur ~25 m de route. Chacun traverse
// en ligne droite, broute sur le bas-côté 2 à 6 s, puis repart de l'autre bord :
// jamais de demi-tour au milieu de la chaussée, et la plupart attendent sur
// l'herbe, donc de loin on lit un troupeau et il reste des trous.
// Ceux d'un passage trop éloigné du joueur ne sont pas recalculés (au plus
// ~24 matrices par frame).
const SHEEP_AT     = [448, 954, 1135, 1524];   // m planaires
const SHEEP_PER    = 6;
const SHEEP_BANK   = 13;                       // demi-course latérale
const SHEEP_ACTIVE = 210;
const SHEEP_HIT_R  = 1.2;
const SHEEP_NEAR_R = 2.4;
const SHEEP_COLS   = [0xFF44AA, 0xAAFF44, 0x44DDFF, 0xFFFF44, 0xFF8833, 0xCC44FF];
// Moutons tombés du ciel : un tire toutes les 9-16 s, ~2,2 s de vol devant le
// joueur, sur sa voie ± 2,5 m. L'ombre au sol grossit pendant la chute — c'est
// le seul avertissement, il laisse le temps de changer de voie ou de sauter.
const DROP_POOL = 3, DROP_H = 40, DROP_G = 22;
let _cross = [];
let _fallers = [];
let _dropShadow = null, _dropT = 0, _path6 = null;
let _sheepBody = null, _sheepHead = null;
let _sheepT = 0;

function _buildSheep(path) {
  _cross = []; _fallers = []; _sheepT = 0; _path6 = path; _dropT = 7 + Math.random() * 4;
  const nCross = SHEEP_AT.length * SHEEP_PER;
  const n = nCross + DROP_POOL;
  _sheepBody = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.8, 1).scale(0.9, 0.8, 1.2),
    new THREE.MeshBasicMaterial({ color: 0xFFFFFF }), n);
  _sheepHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0x1A1A22 }), n);
  _sheepBody.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _sheepHead.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _sheepBody.frustumCulled = _sheepHead.frustumCulled = false;
  let k = 0;
  for (const m of SHEEP_AT) {
    const base = m / _planarLen * path.totalLen;
    const sheep = [];
    for (let i = 0; i < SHEEP_PER; i++, k++) {
      const d = base + (i - (SHEEP_PER - 1) / 2) * 4.8 + (Math.random() - 0.5) * 2.4;
      const { pos, right } = path.getAt(d);
      const px = pos.x, py = pos.y, pz = pos.z, rx = right.x, rz = right.z;
      const off = ROAD_W6 / 2 + 5;
      // Départ : la plupart déjà au bord à brouter, quelques-uns en route.
      const atBank = Math.random() < 0.6;
      const side = Math.random() < 0.5 ? -1 : 1;
      const dir = atBank ? -side : (Math.random() < 0.5 ? -1 : 1);
      sheep.push({
        px, py, pz, rx, rz,
        yL: _hTerrain(px - rx * off, pz - rz * off), yR: _hTerrain(px + rx * off, pz + rz * off),
        lat: atBank ? side * SHEEP_BANK : (Math.random() - 0.5) * SHEEP_BANK, dir, face: dir,
        wait: atBank ? Math.random() * 6 : 0, speed: 3.4 + Math.random() * 1.2,
        hop: Math.random() * 6.28, x: 0, z: 0, idx: k,
      });
      _col.set(SHEEP_COLS[k % SHEEP_COLS.length]); _sheepBody.setColorAt(k, _col);
    }
    _cross.push({ d: base, sheep, active: false });
  }
  for (let j = 0; j < DROP_POOL; j++) {
    const idx = nCross + j;
    _fallers.push({ state: 0, idx, x: 0, z: 0, h: 0, vy: 0, lat: 0, dir: 1, t: 0, px: 0, py: 0, pz: 0, rx: 0, rz: 0, hop: 0 });
    _col.set(SHEEP_COLS[(idx + 2) % SHEEP_COLS.length]); _sheepBody.setColorAt(idx, _col);
    _dummy.scale.setScalar(0); _dummy.position.set(0, -50, 0); _dummy.updateMatrix();
    _sheepBody.setMatrixAt(idx, _dummy.matrix); _sheepHead.setMatrixAt(idx, _dummy.matrix);
  }
  _sheepBody.instanceColor.needsUpdate = true;
  scene.add(_sheepBody, _sheepHead); _objs.push(_sheepBody, _sheepHead);

  const sg = new THREE.CircleGeometry(1.5, 16); sg.rotateX(-Math.PI / 2);
  _dropShadow = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({
    color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), DROP_POOL);
  _dropShadow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _dropShadow.frustumCulled = false;
  _dummy.scale.setScalar(0);
  for (let j = 0; j < DROP_POOL; j++) { _dummy.updateMatrix(); _dropShadow.setMatrixAt(j, _dummy.matrix); }
  scene.add(_dropShadow); _objs.push(_dropShadow);
}

// Un mouton tombé : chute, attente sur la route, puis il file vers le bord le
// plus proche. Retourne true à l'impact (index.js joue le son).
function _updateFallers(dt, playerDist, px, pz, speed) {
  let landed = false;
  _dropT -= dt;
  if (_dropT <= 0 && speed > 10) {
    const f = _fallers.find(s => s.state === 0);
    if (f) {
      const c0 = _path6.getAt(playerDist);
      const latP = (px - c0.pos.x) * c0.right.x + (pz - c0.pos.z) * c0.right.z;
      const { pos, right } = _path6.getAt(playerDist + Math.max(75, speed * 2.2));
      f.lat = Math.max(-6, Math.min(6, latP + (Math.random() - 0.5) * 5));
      f.px = pos.x; f.py = pos.y; f.pz = pos.z; f.rx = right.x; f.rz = right.z;
      f.h = DROP_H; f.vy = 0; f.state = 1; f.t = 0;
      _dropT = 9 + Math.random() * 7;
    }
  }
  for (let j = 0; j < _fallers.length; j++) {
    const f = _fallers[j];
    if (f.state === 0) continue;
    if (f.state === 1) {
      f.vy -= DROP_G * dt; f.h += f.vy * dt;
      if (f.h <= 0) { f.h = 0; f.state = 2; f.t = 0.9; landed = true; }
    } else if (f.state === 2) {
      f.t -= dt;
      if (f.t <= 0) { f.state = 3; f.dir = f.lat >= 0 ? 1 : -1; }
    } else if (f.state === 3) {
      f.lat += f.dir * 3.8 * dt;
      if (Math.abs(f.lat) >= SHEEP_BANK) { f.lat = f.dir * SHEEP_BANK; f.state = 4; f.t = 2.5; }
    } else {
      f.t -= dt;
      if (f.t <= 0) f.state = 0;
    }
    f.x = f.px + f.rx * f.lat; f.z = f.pz + f.rz * f.lat;
    const moving = f.state === 3, face = f.dir, y0 = f.py + 0.05;
    const hop = moving ? Math.abs(Math.sin(_sheepT * 8 + f.hop)) * 0.18 : 0;
    const gone = f.state === 0;
    _dummy.position.set(f.x, y0 + 0.72 + f.h + hop, f.z);
    _dummy.rotation.set(0, Math.atan2(f.rx * face, f.rz * face), 0);
    _dummy.scale.setScalar(gone ? 0 : 1); _dummy.updateMatrix();
    _sheepBody.setMatrixAt(f.idx, _dummy.matrix);
    _dummy.position.set(f.x + f.rx * face * 0.95, y0 + 1.0 + f.h + hop, f.z + f.rz * face * 0.95);
    _dummy.updateMatrix(); _sheepHead.setMatrixAt(f.idx, _dummy.matrix);
    // Ombre : grossit pendant la chute, disparaît quand il quitte la route
    const near = f.state === 1 ? 0.25 + 0.9 * (1 - f.h / DROP_H) : (f.state === 2 ? 1.15 : 0);
    _dummy.position.set(f.px + f.rx * f.lat, f.py + 0.18, f.pz + f.rz * f.lat);
    _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar(near); _dummy.updateMatrix();
    _dropShadow.setMatrixAt(j, _dummy.matrix);
  }
  _sheepBody.instanceMatrix.needsUpdate = true; _sheepHead.instanceMatrix.needsUpdate = true;
  _dropShadow.instanceMatrix.needsUpdate = true;
  return landed;
}

export function updateSheep(dt, playerDist, px, pz, speed) {
  if (!_sheepBody) return false;
  _sheepT += dt;
  const L = _totalLen;
  const pd = ((playerDist % L) + L) % L;
  let touched = false;
  for (const c of _cross) {
    const diff = ((pd - c.d + L * 1.5) % L) - L / 2;
    c.active = Math.abs(diff) < SHEEP_ACTIVE;
    if (!c.active) continue;
    touched = true;
    for (const s of c.sheep) {
      const moving = s.wait <= 0;
      if (!moving) {
        s.wait -= dt;
        if (s.wait <= 0) s.face = s.dir;
      } else {
        s.lat += s.dir * s.speed * dt;
        if (Math.abs(s.lat) >= SHEEP_BANK) { s.lat = Math.sign(s.lat) * SHEEP_BANK; s.dir = -s.dir; s.wait = 2 + Math.random() * 4; }
      }
      const al = Math.abs(s.lat);
      const yBank = s.lat < 0 ? s.yL : s.yR;
      const y = (al <= ROAD_W6 / 2 ? s.py : s.py + (yBank - s.py) * Math.min(1, (al - ROAD_W6 / 2) / 5)) + 0.05;
      const hop = moving ? Math.abs(Math.sin(_sheepT * 8 + s.hop)) * 0.18 : 0;
      s.x = s.px + s.rx * s.lat; s.z = s.pz + s.rz * s.lat;
      const f = s.face;
      _dummy.position.set(s.x, y + 0.72 + hop, s.z);
      _dummy.rotation.set(0, Math.atan2(s.rx * f, s.rz * f), 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      _sheepBody.setMatrixAt(s.idx, _dummy.matrix);
      // Tête baissée quand il broute
      _dummy.position.set(s.x + s.rx * f * (moving ? 0.95 : 1.05), y + (moving ? 1.0 : 0.55) + hop, s.z + s.rz * f * (moving ? 0.95 : 1.05));
      _dummy.updateMatrix();
      _sheepHead.setMatrixAt(s.idx, _dummy.matrix);
    }
  }
  if (touched) { _sheepBody.instanceMatrix.needsUpdate = true; _sheepHead.instanceMatrix.needsUpdate = true; }
  return _updateFallers(dt, playerDist, px, pz, speed);
}

// 'hit' / 'near' / null — même contrat que checkCollision d'obstacles.js, pour
// passer par la même branche (bouclier, combo, vitesse) dans index.js.
// above : hauteur du joueur au-dessus de la route ; un mouton fait ~1,1 m et
// un mouton qui tombe a une hauteur h (0 pour les autres).
export function checkSheep(px, pz, above) {
  let near = false;
  const test = (s, h) => {
    const dx = px - s.x, dz = pz - s.z, d2 = dx * dx + dz * dz, dv = above - h;
    if (d2 < SHEEP_HIT_R * SHEEP_HIT_R && dv > -1.0 && dv < 1.0) return true;
    if (d2 < SHEEP_NEAR_R * SHEEP_NEAR_R && dv > -2.2 && dv < 2.2) near = true;
    return false;
  };
  for (const c of _cross) {
    if (!c.active) continue;
    for (const s of c.sheep) if (test(s, 0)) return 'hit';
  }
  for (const f of _fallers) if (f.state !== 0 && test(f, f.h)) return 'hit';
  return near ? 'near' : null;
}

// ── DÉCOR ────────────────────────────────────────────────────────────────────
// Les moutons broutent à ±13 m : pas d'arbre ni de buisson dans leur zone.
function _nearSheepZone(d, lat) {
  if (Math.abs(lat) > 18) return false;
  const L = _totalLen;
  for (const m of SHEEP_AT) {
    const diff = Math.abs(((d - m / _planarLen * L + L * 1.5) % L) - L / 2);
    if (diff < 20) return true;
  }
  return false;
}

function _buildTrees(path) {
  const spots = [];
  for (let n = 0; n < 7000 && spots.length < 1000; n++) {
    const d = Math.random() * path.totalLen;
    const { pos, right } = path.getAt(d);
    const side = Math.random() < 0.5 ? -1 : 1;
    const lat = side * (ROAD_W6 / 2 + 4.5 + Math.pow(Math.random(), 1.7) * 75);
    if (_nearSheepZone(d, lat)) continue;
    const x = pos.x + right.x * lat, z = pos.z + right.z * lat;
    if (!_clearOfTrack(x, z, ROAD_W6 / 2 + 4)) continue;
    const h = _hTerrain(x, z);
    // Limite des arbres : la crête est nue
    if (h > 36 || (h > 28 && Math.random() < (h - 28) / 8)) continue;
    spots.push({ x, y: h, z, s: 0.8 + Math.random() * 1.1 + (Math.random() < 0.12 ? 0.8 : 0), cone: Math.random() < 0.55 });
  }
  const nCone = spots.filter(s => s.cone).length, nBlob = spots.length - nCone;

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1, 5); trunkGeo.translate(0, 0.5, 0);
  const coneGeo  = new THREE.ConeGeometry(1.6, 4.2, 6);          coneGeo.translate(0, 2.1, 0);
  const blobGeo  = new THREE.IcosahedronGeometry(1.7, 0);        blobGeo.scale(1, 0.85, 1);
  const mk = (g, col, n) => new THREE.InstancedMesh(g, new THREE.MeshPhongMaterial({ color: col, flatShading: true }), Math.max(1, n));
  const trunkIM = mk(trunkGeo, 0x4A3320, spots.length);
  const coneIM  = mk(coneGeo, 0xFFFFFF, nCone);
  const blobIM  = mk(blobGeo, 0xFFFFFF, nBlob);
  const CONE_COLS = [0x1F4A2E, 0x265A34, 0x1B3F2A];
  const BLOB_COLS = [0x356B3A, 0x2E6034, 0x44773F];

  let ci = 0, bi = 0;
  spots.forEach((t, i) => {
    const trunkH = 2.6 * t.s;
    _dummy.position.set(t.x, t.y, t.z);
    _dummy.rotation.set(0, Math.random() * 6.28, 0);
    _dummy.scale.set(t.s, trunkH, t.s);
    _dummy.updateMatrix();
    trunkIM.setMatrixAt(i, _dummy.matrix);
    if (t.cone) {
      _dummy.position.set(t.x, t.y + trunkH * 0.7, t.z);
      _dummy.scale.setScalar(t.s);
      _dummy.updateMatrix();
      coneIM.setMatrixAt(ci, _dummy.matrix);
      _col.set(CONE_COLS[ci % 3]); coneIM.setColorAt(ci, _col); ci++;
    } else {
      _dummy.position.set(t.x, t.y + trunkH + 0.9 * t.s, t.z);
      _dummy.scale.setScalar(t.s);
      _dummy.updateMatrix();
      blobIM.setMatrixAt(bi, _dummy.matrix);
      _col.set(BLOB_COLS[bi % 3]); blobIM.setColorAt(bi, _col); bi++;
    }
  });
  coneIM.count = ci; blobIM.count = bi;
  for (const im of [trunkIM, coneIM, blobIM]) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    scene.add(im); _objs.push(im);
  }
}

// Buissons au bord de la route + rochers (surtout sur la crête, où il n'y a
// pas d'arbres) : sans eux le décor se réduit à des troncs isolés sur du vide.
function _buildUnderbrush(path) {
  const bushes = [], rocks = [];
  for (let n = 0; n < 4200 && (bushes.length < 800 || rocks.length < 170); n++) {
    const d = Math.random() * path.totalLen;
    const { pos, right } = path.getAt(d);
    const side = Math.random() < 0.5 ? -1 : 1;
    const wantRock = rocks.length < 170 && Math.random() < 0.3;
    const lat = side * (ROAD_W6 / 2 + (wantRock ? 3 : 2.2) + Math.pow(Math.random(), 1.5) * (wantRock ? 70 : 42));
    if (_nearSheepZone(d, lat)) continue;
    const x = pos.x + right.x * lat, z = pos.z + right.z * lat;
    if (!_clearOfTrack(x, z, ROAD_W6 / 2 + 2)) continue;
    const h = _hTerrain(x, z);
    if (wantRock) {
      // Sur la crête on en veut plus : les rochers s'y concentrent
      if (h < 28 && Math.random() < 0.6) continue;
      rocks.push({ x, y: h, z, s: 0.8 + Math.pow(Math.random(), 2) * 2.6 });
    } else if (bushes.length < 800 && h < 40) {
      bushes.push({ x, y: h, z, s: 0.6 + Math.random() * 0.9 });
    }
  }
  const bushIM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.9, 0).scale(1, 0.7, 1),
    new THREE.MeshPhongMaterial({ color: 0xFFFFFF, flatShading: true }), Math.max(1, bushes.length));
  const rockIM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshPhongMaterial({ color: 0xFFFFFF, flatShading: true }), Math.max(1, rocks.length));
  const BUSH_COLS = [0x2C5A30, 0x3A6B36, 0x4A7A3C, 0x24502E];
  const ROCK_COLS = [0x59626B, 0x4C5662, 0x6A727A];
  bushes.forEach((b, i) => {
    _dummy.position.set(b.x, b.y + b.s * 0.3, b.z);
    _dummy.rotation.set(0, Math.random() * 6.28, 0); _dummy.scale.setScalar(b.s);
    _dummy.updateMatrix(); bushIM.setMatrixAt(i, _dummy.matrix);
    _col.set(BUSH_COLS[i % 4]); bushIM.setColorAt(i, _col);
  });
  rocks.forEach((r, i) => {
    _dummy.position.set(r.x, r.y + r.s * 0.3, r.z);
    _dummy.rotation.set(Math.random() * 0.6, Math.random() * 6.28, Math.random() * 0.6);
    _dummy.scale.set(r.s, r.s * (0.55 + Math.random() * 0.4), r.s * (0.8 + Math.random() * 0.4));
    _dummy.updateMatrix(); rockIM.setMatrixAt(i, _dummy.matrix);
    _col.set(ROCK_COLS[i % 3]); rockIM.setColorAt(i, _col);
  });
  for (const im of [bushIM, rockIM]) {
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    scene.add(im); _objs.push(im);
  }
}

// ── OISEAUX FLUOS : volées qui tournent au-dessus du circuit ─────────────────
// 8 volées de 3 (même palette que les oiseaux de mountains.js). Corps + deux
// ailes en InstancedMesh, 72 matrices recalculées par frame, rien d'autre.
const BIRD_FLOCKS = 8, BIRD_PER = 3;
const BIRD_COLS = [0xFF4422, 0xFFAA00, 0x44DDFF, 0xFF44AA, 0xAAFF44, 0xFF8833, 0xCC44FF, 0xFFFF44];
let _birds = [];
let _birdBody = null, _birdWL = null, _birdWR = null;
let _birdT = 0;
const _bm1 = new THREE.Matrix4(), _bm2 = new THREE.Matrix4(), _bm3 = new THREE.Matrix4(), _bm4 = new THREE.Matrix4();

function _buildBirds(path) {
  _birds = []; _birdT = 0;
  const n = BIRD_FLOCKS * BIRD_PER;
  const mat = () => new THREE.MeshBasicMaterial({ color: 0xFFFFFF, side: THREE.DoubleSide });
  _birdBody = new THREE.InstancedMesh(new THREE.SphereGeometry(0.6, 6, 5).scale(0.8, 0.7, 2.0), mat(), n);
  const wl = new THREE.PlaneGeometry(2.6, 1.0).rotateX(-Math.PI / 2).translate(-1.3, 0, 0);
  const wr = new THREE.PlaneGeometry(2.6, 1.0).rotateX(-Math.PI / 2).translate( 1.3, 0, 0);
  _birdWL = new THREE.InstancedMesh(wl, mat(), n);
  _birdWR = new THREE.InstancedMesh(wr, mat(), n);
  for (const im of [_birdBody, _birdWL, _birdWR]) { im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; }
  let k = 0;
  for (let f = 0; f < BIRD_FLOCKS; f++) {
    const { pos, right } = path.getAt(((f + Math.random() * 0.8) / BIRD_FLOCKS) * path.totalLen);
    const lat = (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 28);
    const cx = pos.x + right.x * lat, cz = pos.z + right.z * lat, cy = pos.y + 12 + Math.random() * 14;
    const R = 18 + Math.random() * 24, w = (0.32 + Math.random() * 0.25) * (Math.random() < 0.5 ? -1 : 1);
    const col = BIRD_COLS[f % BIRD_COLS.length];
    for (let i = 0; i < BIRD_PER; i++, k++) {
      _birds.push({ cx, cz, cy, R: R + (Math.random() - 0.5) * 5, w, ph: Math.random() * 6.28 + i * 0.35, flap: Math.random() * 6.28 });
      _col.set(col); _birdBody.setColorAt(k, _col); _birdWL.setColorAt(k, _col); _birdWR.setColorAt(k, _col);
    }
  }
  for (const im of [_birdBody, _birdWL, _birdWR]) { im.instanceColor.needsUpdate = true; scene.add(im); _objs.push(im); }
}

function _updateBirds(dt) {
  if (!_birdBody) return;
  _birdT += dt;
  _birds.forEach((b, i) => {
    const th = b.ph + b.w * _birdT;
    const x = b.cx + Math.cos(th) * b.R, z = b.cz + Math.sin(th) * b.R;
    const y = b.cy + Math.sin(_birdT * 0.9 + i) * 1.2;
    const sg = Math.sign(b.w);
    const yaw = Math.atan2(-Math.sin(th) * sg, Math.cos(th) * sg);
    _bm1.makeRotationY(yaw).setPosition(x, y, z);
    _birdBody.setMatrixAt(i, _bm1);
    const a = Math.sin(_birdT * 10 + b.flap) * 0.7;
    _bm2.makeRotationZ(a); _bm4.multiplyMatrices(_bm1, _bm2); _birdWR.setMatrixAt(i, _bm4);
    _bm3.makeRotationZ(-a); _bm4.multiplyMatrices(_bm1, _bm3); _birdWL.setMatrixAt(i, _bm4);
  });
  _birdBody.instanceMatrix.needsUpdate = _birdWL.instanceMatrix.needsUpdate = _birdWR.instanceMatrix.needsUpdate = true;
}

// Lampadaires : ampoules en MeshBasic + halo additif, aucune PointLight (≤ 3
// par niveau, cf CLAUDE.md) — de loin seul le halo se voit de toute façon.
function _buildLamps(path) {
  const GAP = 42;
  const n = Math.floor(path.totalLen / GAP);
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.12, 5.4, 5); poleGeo.translate(0, 2.7, 0);
  const poleIM = new THREE.InstancedMesh(poleGeo, new THREE.MeshPhongMaterial({ color: 0x2A2F36, flatShading: true }), n);
  const bulbIM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xFFE2AE }), n);
  const haloIM = new THREE.InstancedMesh(new THREE.SphereGeometry(1.3, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xFFC27A, transparent: true, opacity: 0.18,
      depthWrite: false, blending: THREE.AdditiveBlending }), n);
  for (let i = 0; i < n; i++) {
    const { pos, right } = path.getAt(i * GAP + 10);
    const side = i % 2 ? 1 : -1;
    const x = pos.x + right.x * side * 11, z = pos.z + right.z * side * 11;
    const y = _hTerrain(x, z);
    _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar(1);
    _dummy.position.set(x, y, z); _dummy.updateMatrix(); poleIM.setMatrixAt(i, _dummy.matrix);
    _dummy.position.set(x, y + 5.5, z); _dummy.updateMatrix();
    bulbIM.setMatrixAt(i, _dummy.matrix); haloIM.setMatrixAt(i, _dummy.matrix);
  }
  for (const im of [poleIM, bulbIM, haloIM]) { im.instanceMatrix.needsUpdate = true; scene.add(im); _objs.push(im); }
}

// Levadas : canaux d'irrigation qui longent la route par tronçons.
function _buildLevadas(path) {
  const mat = new THREE.MeshPhongMaterial({
    color: 0x3E86B5, emissive: 0x0B2233, specular: 0xCCE6FF, shininess: 120, side: THREE.DoubleSide,
  });
  const half = ROAD_W6 / 2;
  const f = m => m / _planarLen;
  _buildRibbon(path, 1.5, mat, f(130),  f(330),   half + 1.6, -0.1);
  _buildRibbon(path, 1.5, mat, f(560),  f(690),  -(half + 1.6), -0.1);
  _buildRibbon(path, 1.5, mat, f(1180), f(1450),  half + 1.6, -0.1);
}

function _makeFallTex() {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256;
  const ctx = cv.getContext('2d');
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(215,235,255,${0.25 + Math.random() * 0.5})`;
    ctx.fillRect(Math.random() * 62, 0, 1 + Math.random() * 3, 256);
  }
  ctx.globalCompositeOperation = 'destination-in';
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.18, 'rgba(0,0,0,1)');
  g.addColorStop(0.82, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(cv); _texs.push(tex);
  return tex;
}

// Cascades : feuilles verticales additives, posées du côté où le versant monte.
const FALLS_M = [320, 480, 700, 960];   // m planaires

function _buildWaterfalls(path) {
  const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: _makeFallTex(), transparent: true, opacity: 0.85,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), FALLS_M.length);
  FALLS_M.forEach((m, i) => {
    const { pos, right } = path.getAt(m / _planarLen * path.totalLen);
    const px = pos.x, pz = pos.z, rx = right.x, rz = right.z;
    const off = ROAD_W6 / 2 + 17;
    const hP = _hTerrain(px + rx * off, pz + rz * off), hN = _hTerrain(px - rx * off, pz - rz * off);
    const side = hP >= hN ? 1 : -1;
    const x = px + rx * off * side, z = pz + rz * off * side;
    _dummy.position.set(x, Math.max(hP, hN) + 8, z);
    _dummy.rotation.set(0, Math.atan2(-rx * side, -rz * side), 0);
    _dummy.scale.set(3.6, 20, 1);
    _dummy.updateMatrix();
    im.setMatrixAt(i, _dummy.matrix);
  });
  im.instanceMatrix.needsUpdate = true;
  scene.add(im); _objs.push(im);
}

// Anneaux de montagnes (même construction que buildMountainRing de mountains.js),
// recentrés sur le joueur à chaque frame comme le ciel : la caméra n'a que 250 u
// de portée, un anneau fixe n'apparaîtrait que d'un côté du circuit.
const _rings = [];
function _buildRing(R, lean, hex, h) {
  const SEGS = 90, verts = [], idx = [];
  for (let i = 0; i <= SEGS; i++) {
    const a = i / SEGS * Math.PI * 2;
    verts.push(Math.cos(a) * R, -30, Math.sin(a) * R);
    verts.push(Math.cos(a) * (R - lean), h(a), Math.sin(a) * (R - lean));
  }
  for (let i = 0; i < SEGS; i++) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: hex, flatShading: true, side: THREE.DoubleSide }));
  m.frustumCulled = false;
  scene.add(m); _objs.push(m); _rings.push(m);
}

export function updateTrack6(px, pz, dt = 0) {
  for (const r of _rings) r.position.set(px, 0, pz);
  _updateBirds(dt);
}

// ── INIT / DISPOSE ───────────────────────────────────────────────────────────
export function initTrack6() {
  if (_inScene) return;
  _objs.length = 0; _rings.length = 0;
  const { pts, crestIdx, marks, planarLen } = buildMountainsPts();
  circuitPath6 = buildPath(pts);
  _totalLen    = circuitPath6.totalLen;
  _marks = marks; _planarLen = planarLen;
  _crestDists  = crestIdx.map(i => _distOfIdx(pts, i));
  _initPathSamples(circuitPath6);

  _buildTerrain(circuitPath6);
  _buildRibbon(circuitPath6, ROAD_W6,
    new THREE.MeshPhongMaterial({ map: _makeRoadTex(_totalLen), shininess: 90, specular: 0x9AB0C8 }));
  _buildStartLine(circuitPath6);
  _buildPuddles(circuitPath6);
  _buildLevadas(circuitPath6);
  _buildTrees(circuitPath6);
  _buildLamps(circuitPath6);
  _buildWaterfalls(circuitPath6);
  _buildSheep(circuitPath6);
  _buildUnderbrush(circuitPath6);
  _buildBirds(circuitPath6);

  _buildRing(205, 22, 0x2A3E3A, a => Math.max(8, 38 + Math.sin(a * 3 + 0.4) * 22 + Math.sin(a * 7 + 1.1) * 12 + Math.sin(a * 17 + 2.7) * 4));
  _buildRing(180, 16, 0x1F3030, a => Math.max(6, 24 + Math.sin(a * 5 + 2.3) * 14 + Math.sin(a * 11 + 0.8) * 7 + Math.sin(a * 23 + 3.9) * 3));

  const amb = new THREE.AmbientLight(0x55657A, 1.4); scene.add(amb); _objs.push(amb);
  _inScene = true;
}

export function disposeTrack6() {
  for (const o of _objs) {
    scene.remove(o);
    o.geometry?.dispose();
    [].concat(o.material ?? []).forEach(m => m.dispose());
  }
  for (const t of _texs) t.dispose();
  _objs.length = 0; _texs.length = 0; _rings.length = 0;
  _puddles = []; _crestDists = []; _ps = null;
  _cross = []; _fallers = []; _sheepBody = _sheepHead = _dropShadow = null; _path6 = null;
  _birds = []; _birdBody = _birdWL = _birdWR = null;
  _inScene = false;
}
