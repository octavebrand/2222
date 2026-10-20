import * as THREE from 'three';
import { scene } from '../../world.js';
import { buildPath, buildDesertPts } from './path.js';

export const ROAD_W5    = 13;
export const ROAD_HALF5 = ROAD_W5 / 2 - 0.7;
export let   circuitPath5 = null;

const _objs   = [];
const _dummy  = new THREE.Object3D();
const _col    = new THREE.Color();
let _inScene  = false;
let _totalLen = 1;
let _terrainMat = null, _roadMat = null;
let _oasis = null;

// « Chaleur » du décor pilotée par le morceau (cue desertPhase) : teinte
// multipliée sur le sable (terrain en vertex colors, donc material.color
// multiplie) — 0 = jour normal, 0.5 = heure dorée, 1 = rouge de fin de journée.
const HEAT_TERRAIN = [0xFFFFFF, 0xFFC890, 0xE88A72].map(h => new THREE.Color(h));
const HEAT_ROAD    = [0xE8C888, 0xE8A878, 0xD88868].map(h => new THREE.Color(h));
const _heatTmp = new THREE.Color();

function _heatColor(target, ramp, h) {
  const seg = Math.min(1, Math.max(0, h)) * 2;
  const i   = Math.min(1, Math.floor(seg));
  target.lerpColors(ramp[i], ramp[i + 1], seg - i);
}

export function setDesertHeat(h) {
  if (!_terrainMat) return;
  _heatColor(_terrainMat.color, HEAT_TERRAIN, h);
  _heatColor(_roadMat.color,    HEAT_ROAD,    h);
}

// Révèle les oasis une à une (dans l'ordre du tour) : f=0.4 → 2 oasis sur 5.
// Posé sur les drops, dont le shake/shockwave masque l'apparition.
export function setOasisFraction(f) {
  if (!_oasis) return;
  const n = _oasis.cuts.length;
  const k = Math.max(0, Math.min(n, Math.ceil(f * n - 1e-6)));
  const c = k ? _oasis.cuts[k - 1] : { palms: 0, fronds: 0, bushes: 0 };
  _oasis.trunkIM.count = c.palms;
  _oasis.frondIM.count = c.fronds;
  _oasis.bushIM.count  = c.bushes;
}

// Fractions du tracé où une dune culmine (cf buildDesertPts) — même point que
// le sommet visuel, la rampe se déclenche pile où le terrain redescend.
const RAMP_FRACS = [0.155, 0.475, 0.795];
let _rampDists   = [];

// Bandes de vent latéral, en fraction du tracé. dir : signe de la poussée
// (repère du cap joueur, même convention que le dash). strength en u/s.
const WIND_ZONES = [
  { start: 0.03, end: 0.24, dir:  1, strength: 5.5 },
  { start: 0.32, end: 0.50, dir: -1, strength: 7.0 },
  { start: 0.58, end: 0.72, dir:  1, strength: 4.0 },
  { start: 0.80, end: 0.97, dir: -1, strength: 6.5 },
];

// Un seul passage de rampe par franchissement : on compare l'abscisse absolue
// (jamais remise à zéro) à chaque crête + k tours, comme le lap counter du
// moteur mais par rampe. k et k+1 suffisent, un pas de frame ne saute jamais
// un tour entier.
export function checkRampLaunch(prevDist, newDist) {
  if (!_rampDists.length) return false;
  const k = Math.floor(prevDist / _totalLen);
  for (const rd of _rampDists) {
    for (const kk of [k, k + 1]) {
      const abs = rd + kk * _totalLen;
      if (prevDist < abs && newDist >= abs) return true;
    }
  }
  return false;
}

// Poussée latérale courante. t = temps de course, module l'intensité en
// rafales plutôt qu'un vent constant — sans ça la correction devient un simple
// biais de direction qu'on oublie au bout de 10s.
export function getWindPush(dist, t) {
  if (!_totalLen) return 0;
  const f = (((dist % _totalLen) + _totalLen) % _totalLen) / _totalLen;
  for (let i = 0; i < WIND_ZONES.length; i++) {
    const z = WIND_ZONES[i];
    if (f < z.start || f > z.end) continue;
    const span = Math.max(0.001, z.end - z.start);
    const edge = Math.min((f - z.start) / (span * 0.15), (z.end - f) / (span * 0.15), 1);
    const gust = 0.55 + 0.45 * Math.sin(t * 1.3 + i * 2.1);
    return z.dir * z.strength * Math.max(0, edge) * gust;
  }
  return 0;
}

// ── CLEARANCE ────────────────────────────────────────────────────────────────
let _pathSamples = null;

// x,y,z par échantillon (pas juste x,z) : le terrain a besoin du Y du tracé
// pour se raccorder à la route plutôt que de retomber sur une base plate.
function _initPathSamples(path) {
  const N = 220;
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

function _clearOfTrack(tx, tz, clearance) {
  return _nearestPath(tx, tz).d >= clearance;
}

// ── TERRAIN DUNES ────────────────────────────────────────────────────────────
// Même technique que desert.js (déformation de domaine + sinus élevé à une
// puissance <1 pour des crêtes nettes plutôt que des bosses molles) — cohérence
// visuelle avec le niveau désert normal, demandée explicitement.
function _duneNoise(x, z) {
  const wx = x + Math.sin(z * 0.023 + 1.1) * 14.0 + Math.sin(x * 0.014 + z * 0.008) * 7.0;
  const wz = z + Math.sin(x * 0.018 + 0.7) * 12.0 + Math.sin(z * 0.011 - x * 0.006) * 6.0;
  const d1 = Math.pow(Math.abs(Math.sin(wx * 0.020 + wz * 0.009)), 0.6) * 7.5;
  const d2 = Math.pow(Math.abs(Math.sin(wz * 0.017 - wx * 0.011)), 0.6) * 5.0;
  const d3 = Math.sin(x * 0.011 + z * 0.009) * 3.0;
  return d1 + d2 + d3 - 6.0;
}

// Près de la route, le terrain suit le Y du tracé (raccord sans cassure même
// sur une crête de rampe) ; loin, il retombe sur les dunes procédurales,
// indépendantes du tracé.
function _hTerrain(x, z) {
  const { d, py } = _nearestPath(x, z);
  const distFromEdge = d - ROAD_W5 * 0.5;
  const t = Math.min(1, Math.max(0, (distFromEdge - 2) / 26));
  const far = Math.max(-1.0, _duneNoise(x, z));
  return py + (far - py) * t;
}

function _groundY(pathY, tx, tz) { return Math.max(pathY, _hTerrain(tx, tz)); }

function _buildTerrain() {
  const geo = new THREE.PlaneGeometry(920, 920, 64, 64);
  geo.rotateX(-Math.PI / 2);
  geo.translate(10, 0, -80);

  const pos    = geo.attributes.position;
  const colBuf = new Float32Array(pos.count * 3);
  const cLow   = new THREE.Color(0xC9A25C);
  const cMid   = new THREE.Color(0xDDB060);
  const cHigh  = new THREE.Color(0xEACB86);
  const cRidge = new THREE.Color(0xF2DCA0);
  const _c     = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const h = _hTerrain(pos.getX(i), pos.getZ(i));
    pos.setY(i, h);
    if (h < 1.0)      _c.lerpColors(cLow,  cMid,   Math.max(0, (h + 0.4) / 1.4));
    else if (h < 4.0) _c.lerpColors(cMid,  cHigh,  (h - 1.0) / 3.0);
    else               _c.lerpColors(cHigh, cRidge, Math.min(1, (h - 4.0) / 4.0));
    colBuf[i * 3] = _c.r; colBuf[i * 3 + 1] = _c.g; colBuf[i * 3 + 2] = _c.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colBuf, 3));
  geo.computeVertexNormals();

  _terrainMat = new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true });
  const mesh = new THREE.Mesh(geo, _terrainMat);
  scene.add(mesh); _objs.push(mesh);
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

function _makeSandTex(totalLen) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#D9AE63'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 400; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, r = 1 + Math.random() * 5;
    const d = Math.floor((Math.random() - 0.5) * 30);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${210+d},${170+d},${100+d},0.30)`; ctx.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, Math.round(totalLen / 7));
  return tex;
}

// ── RAMPES : marquage chevrons + lancement ──────────────────────────────────
function _buildRampMarks(path) {
  const STRIPES = 5;
  const geo = new THREE.BoxGeometry(ROAD_W5 * 0.92, 0.06, 0.55);
  const matA = new THREE.MeshBasicMaterial({ color: 0xFFC233 });
  const matB = new THREE.MeshBasicMaterial({ color: 0x2A1D08 });
  const imA  = new THREE.InstancedMesh(geo, matA, _rampDists.length * Math.ceil(STRIPES / 2));
  const imB  = new THREE.InstancedMesh(geo, matB, _rampDists.length * Math.floor(STRIPES / 2));
  let ai = 0, bi = 0;

  for (const rd of _rampDists) {
    for (let s = 0; s < STRIPES; s++) {
      const d = rd - s * 0.8;
      const { pos, tan } = path.getAt(d);
      _dummy.position.set(pos.x, pos.y + 0.05, pos.z);
      _dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      if (s % 2 === 0) imA.setMatrixAt(ai++, _dummy.matrix);
      else              imB.setMatrixAt(bi++, _dummy.matrix);
    }
  }
  imA.instanceMatrix.needsUpdate = true;
  imB.instanceMatrix.needsUpdate = true;
  scene.add(imA); scene.add(imB);
  _objs.push(imA, imB);
}

// ── ROCHERS DE BORD ──────────────────────────────────────────────────────────
function _buildRocks(path) {
  const ROCK_MAX = 55;
  const rockIM   = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.8, 0),
    new THREE.MeshPhongMaterial({ color: 0xAE8B5A, flatShading: true }), ROCK_MAX);
  let ri = 0;
  const L = path.totalLen;
  for (let i = 0; i < ROCK_MAX; i++) {
    const d    = i * (L / ROCK_MAX) + Math.random() * (L / ROCK_MAX) * 0.85;
    const { pos, right } = path.getAt(d);
    const side = i % 2 === 0 ? 1 : -1;
    const lat  = (ROAD_W5 / 2 + 1 + Math.random() * 22) * side;
    const tx   = pos.x + right.x * lat, tz = pos.z + right.z * lat;
    if (!_clearOfTrack(tx, tz, 8)) continue;
    const gy = _groundY(pos.y, tx, tz);
    const sx = 0.5 + Math.random() * 1.5;
    const sy = sx * (0.5 + Math.random() * 0.6);
    _dummy.position.set(tx, gy + sy * 0.4, tz);
    _dummy.scale.set(sx, sy, sx * (0.8 + Math.random() * 0.4));
    _dummy.rotation.set(Math.random() * 0.6, Math.random() * Math.PI * 2, Math.random() * 0.6);
    _dummy.updateMatrix();
    rockIM.setMatrixAt(ri++, _dummy.matrix);
  }
  rockIM.count = ri;
  rockIM.instanceMatrix.needsUpdate = true;
  scene.add(rockIM); _objs.push(rockIM);
}

// ── SABLE SOUFFLÉ ────────────────────────────────────────────────────────────
// v1 (plans random-rotate) → confettis. v2 (traînées plates) → toujours pas
// convaincant, "ne ressemble pas à du sable". v3 : un vrai nuage de particules
// via THREE.Points + sprite rond dégradé, plutôt qu'un InstancedMesh de
// géométrie — et moins cher : Points ne pousse que 3 floats/particule
// (position) au GPU par update, contre 16 (matrice 4×4) pour un InstancedMesh.
// Ça permet même un peu plus de particules pour le même budget.
const SAND_COUNT  = 130;  // v2 en faisait 90 (200 à l'origine) — Points étant
                          // bien moins cher par particule, on peut remonter
const SAND_SPREAD = 42;   // distance avant recyclage à l'ancrage
const SAND_STRIDE = 3;    // n'avance/ré-uploade qu'une frame sur 3 — dérive
                          // lente, le pas n'est pas perceptible, coût /3
let _sandPts     = null;
let _sandPool    = [];
let _sandFrame   = 0;
let _sandAccumDt = 0;

function _makeDustSprite() {
  const cv  = document.createElement('canvas'); cv.width = cv.height = 64;
  const ctx = cv.getContext('2d');
  const g   = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0,   'rgba(255,255,255,0.95)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  g.addColorStop(1,   'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

function _buildSandDrift(path) {
  _sandPool = [];
  _sandFrame = 0; _sandAccumDt = 0;
  const L = path.totalLen;
  const positions = new Float32Array(SAND_COUNT * 3);
  for (let i = 0; i < SAND_COUNT; i++) {
    const d    = Math.random() * L;
    const { pos, right } = path.getAt(d);
    const lat  = (Math.random() * 2 - 1) * (ROAD_W5 / 2 + Math.random() * 30);
    const ax   = pos.x + right.x * lat, az = pos.z + right.z * lat;
    // Dérive globalement vers +X, léger éventail — pas une girouette par
    // particule, sinon le nuage n'a plus de direction lisible.
    const ang  = -0.5 + Math.random() * 1.0;
    const y    = _groundY(pos.y, ax, az) + 0.1 + Math.random() * 1.6;
    _sandPool.push({ ax, az, x: ax, y, z: az, ang, t: Math.random() * SAND_SPREAD });
    positions[i * 3] = ax; positions[i * 3 + 1] = y; positions[i * 3 + 2] = az;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    map: _makeDustSprite(), color: 0xEACE98, size: 2.2, sizeAttenuation: true,
    transparent: true, opacity: 0.55, depthWrite: false,
  });
  _sandPts = new THREE.Points(geo, mat);
  scene.add(_sandPts); _objs.push(_sandPts);
}

// dt/windPush viennent d'index.js (thème 3 uniquement) — le nuage accélère
// pendant les rafales plutôt que de dériver à vitesse fixe en permanence.
// N'avance/ré-uploade réellement qu'une frame sur SAND_STRIDE (dt cumulé
// entre-temps) : une dérive de sable n'a pas besoin de 60fps de précision.
export function updateSandDrift(dt, windPush = 0) {
  if (!_sandPts) return;
  _sandAccumDt += dt;
  _sandFrame++;
  if (_sandFrame % SAND_STRIDE !== 0) return;
  const stepDt = _sandAccumDt;
  _sandAccumDt = 0;
  const speed = 1.6 + Math.min(6, Math.abs(windPush)) * 0.9;
  const pos = _sandPts.geometry.attributes.position.array;
  for (let i = 0; i < _sandPool.length; i++) {
    const s = _sandPool[i];
    s.x += Math.cos(s.ang) * speed * stepDt;
    s.z += Math.sin(s.ang) * speed * stepDt;
    s.t += speed * stepDt;
    if (s.t > SAND_SPREAD) {
      s.t = 0;
      s.x = s.ax - Math.cos(s.ang) * SAND_SPREAD;
      s.z = s.az - Math.sin(s.ang) * SAND_SPREAD;
    }
    pos[i * 3] = s.x; pos[i * 3 + 2] = s.z;
  }
  _sandPts.geometry.attributes.position.needsUpdate = true;
}

// ── OASIS : palmiers + broussailles en InstancedMesh (cf CLAUDE.md "Instancing
// d'abord" — la 1re version faisait un Mesh individuel par tronc ET par
// fronde, ~100+ draw calls pour 3 oasis ; probable cause du lag signalé).
// Pas de scatterPalms (vegetation.js) : ses bornes ±68 collent au monde
// principal, pas à l'échelle d'un circuit runner.
//
// Composition par quaternion (droop puis fan), pas .rotation.set(droop,a,0) :
// avec l'ordre Euler par défaut 'XYZ', Y (a) s'applique avant X (droop) et
// toute la couronne pointe dans la même direction quel que soit a — bug déjà
// rencontré et corrigé pour scatterPalms, même fix ici.
const _qDroop = new THREE.Quaternion();
const _qFan   = new THREE.Quaternion();
const _axisX  = new THREE.Vector3(1, 0, 0);
const _axisY  = new THREE.Vector3(0, 1, 0);

const OASIS_FRACS = [0.10, 0.30, 0.50, 0.70, 0.88];
const BUSH_COLS   = [0x2E6B24, 0x3A7A2C, 0x255A1E, 0x468A34];

function _buildOases(path) {
  // 1) centres d'oasis valides (hors piste)
  const centers = [];
  for (const frac of OASIS_FRACS) {
    const d = frac * path.totalLen;
    const { pos, right } = path.getAt(d);
    const side = Math.random() < 0.5 ? 1 : -1;
    const lat  = (16 + Math.random() * 12) * side;
    const cx   = pos.x + right.x * lat, cz = pos.z + right.z * lat;
    if (_clearOfTrack(cx, cz, 12)) centers.push({ cx, cz, py: pos.y });
  }
  if (!centers.length) return;

  // 2) plan des palmiers (position/hauteur/nb de frondes) avant d'allouer les
  // InstancedMesh — même pattern que _buildTrees dans track2.js.
  const palms = [];
  const cuts  = [];
  for (const c of centers) {
    const n = 5 + Math.floor(Math.random() * 5);   // 5-9 palmiers/oasis (était 3-5)
    for (let k = 0; k < n; k++) {
      const px = c.cx + (Math.random() - 0.5) * 11, pz = c.cz + (Math.random() - 0.5) * 11;
      palms.push({
        x: px, z: pz, gy: _groundY(c.py, px, pz),
        trunkH: 3.5 + Math.random() * 2.5,
        lean:   (Math.random() - 0.5) * 0.3,
        fronds: 6 + Math.floor(Math.random() * 3),
      });
    }
    cuts.push({ palms: palms.length, fronds: palms.reduce((t, p) => t + p.fronds, 0), bushes: 0 });
  }
  const totalFronds = palms.reduce((s, p) => s + p.fronds, 0);

  const trunkIM = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.14, 0.22, 1, 6),
    new THREE.MeshPhongMaterial({ color: 0x8A6A42, flatShading: true }), palms.length);
  const frondGeo = new THREE.BoxGeometry(1, 1, 0.14);
  frondGeo.translate(0, 0.5, 0);   // pivot à la base, s'étend vers +Y
  const frondIM = new THREE.InstancedMesh(
    frondGeo,
    new THREE.MeshPhongMaterial({ color: 0x2E8A34, flatShading: true, side: THREE.DoubleSide }),
    totalFronds);

  let fi = 0;
  palms.forEach((p, i) => {
    _dummy.position.set(p.x, p.gy + p.trunkH / 2, p.z);
    _dummy.rotation.set(0, 0, p.lean);
    _dummy.scale.set(1, p.trunkH, 1);
    _dummy.updateMatrix();
    trunkIM.setMatrixAt(i, _dummy.matrix);

    const topX = p.x + Math.sin(p.lean) * p.trunkH * 0.4, topY = p.gy + p.trunkH, topZ = p.z;
    for (let f = 0; f < p.fronds; f++) {
      const a     = (f / p.fronds) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const len   = 1.8 + Math.random() * 1.0;
      const droop = -1.1 + (Math.random() - 0.5) * 0.6;
      _dummy.position.set(topX, topY, topZ);
      _qDroop.setFromAxisAngle(_axisX, droop);
      _qFan.setFromAxisAngle(_axisY, a);
      _dummy.quaternion.multiplyQuaternions(_qFan, _qDroop);
      _dummy.scale.set(len * 0.22, len, 1);
      _dummy.updateMatrix();
      frondIM.setMatrixAt(fi++, _dummy.matrix);
    }
  });
  trunkIM.instanceMatrix.needsUpdate = true;
  frondIM.instanceMatrix.needsUpdate = true;
  scene.add(trunkIM); _objs.push(trunkIM);
  scene.add(frondIM); _objs.push(frondIM);

  // 3) broussailles basses en tapis autour de chaque centre — de la densité
  // au sol sans multiplier les silhouettes de palmiers.
  const BUSH_MAX = centers.length * 22;
  const bushIM = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshPhongMaterial({ flatShading: true }), BUSH_MAX);
  let bi = 0;
  for (const [ci, c] of centers.entries()) {
    const n = 12 + Math.floor(Math.random() * 8);
    for (let k = 0; k < n && bi < BUSH_MAX; k++) {
      const a  = Math.random() * Math.PI * 2, r = Math.random() * 11;
      const bx = c.cx + Math.cos(a) * r, bz = c.cz + Math.sin(a) * r;
      const sc = 0.35 + Math.random() * 0.7;
      _dummy.position.set(bx, _groundY(c.py, bx, bz) + sc * 0.5, bz);
      _dummy.scale.setScalar(sc);
      _dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      _dummy.updateMatrix();
      bushIM.setMatrixAt(bi, _dummy.matrix);
      _col.set(BUSH_COLS[Math.floor(Math.random() * BUSH_COLS.length)]);
      bushIM.setColorAt(bi, _col);
      bi++;
    }
    cuts[ci].bushes = bi;
  }
  bushIM.count = bi;
  bushIM.instanceMatrix.needsUpdate = true;
  if (bushIM.instanceColor) bushIM.instanceColor.needsUpdate = true;
  scene.add(bushIM); _objs.push(bushIM);
  _oasis = { trunkIM, frondIM, bushIM, cuts };
}

// ── REPÈRES DE DÉCOR ─────────────────────────────────────────────────────────
// Le circuit était monotone : quelques ruptures franches le long du tour —
// arches de grès à traverser, canyons qui resserrent la route, colonnes en
// ruine. Purement décoratif (aucune hitbox), tenu à l'écart des crêtes de
// rampe. 2 InstancedMesh (boîtes, cylindres) quel que soit le nombre de pièces.
const LM_ARCHES  = [0.06, 0.40, 0.64];
const LM_CANYONS = [[0.205, 0.265], [0.555, 0.62]];
const LM_RUINS   = [0.355, 0.845];
const SANDSTONE  = [0xC2905A, 0xB07C4A, 0xD2A06A, 0xA8744A];

function _buildLandmarks(path) {
  const L = path.totalLen;
  const keep = ROAD_W5 / 2 + 2.4;
  const boxes = [], cyls = [];
  const at = (d, lat) => {
    const { pos, tan, right } = path.getAt(d);
    return { x: pos.x + right.x * lat, y: pos.y, z: pos.z + right.z * lat,
             yaw: Math.atan2(tan.x, tan.z) };
  };

  for (const f of LM_ARCHES) {
    const lat = ROAD_W5 / 2 + 3.2;
    for (const side of [-1, 1]) {
      const p = at(f * L, side * lat);
      if (!_clearOfTrack(p.x, p.z, keep)) continue;
      boxes.push({ x: p.x, y: p.y + 3.8, z: p.z, sx: 2.6, sy: 9, sz: 3.2, ry: p.yaw });
    }
    const c = at(f * L, 0);
    boxes.push({ x: c.x, y: c.y + 9.3, z: c.z, sx: lat * 2 + 2.6, sy: 2.4, sz: 3.6, ry: c.yaw });
  }

  for (const [a, b] of LM_CANYONS) {
    for (let d = a * L; d < b * L; d += 4.5) {
      for (const side of [-1, 1]) {
        const p  = at(d, side * (ROAD_W5 / 2 + 4 + Math.random() * 2.5));
        if (!_clearOfTrack(p.x, p.z, keep)) continue;
        const sy = 5 + Math.random() * 7;
        boxes.push({ x: p.x, y: p.y + sy / 2 - 1, z: p.z,
                     sx: 3 + Math.random() * 3, sy, sz: 4 + Math.random() * 3,
                     ry: p.yaw + (Math.random() - 0.5) * 0.4 });
      }
    }
  }

  for (const f of LM_RUINS) {
    for (let k = 0; k < 10; k++) {
      const side = k % 2 ? 1 : -1;
      const p = at(f * L + (k - 5) * 5, side * (ROAD_W5 / 2 + 2.2 + Math.random() * 1.5));
      if (!_clearOfTrack(p.x, p.z, keep)) continue;
      const h = 2 + Math.random() * 5;
      if (k % 3 === 2) cyls.push({ x: p.x, y: p.y + 0.6, z: p.z, h: 4, rz: Math.PI / 2, ry: p.yaw });
      else             cyls.push({ x: p.x, y: p.y + h / 2 - 0.3, z: p.z, h, rz: 0, ry: 0 });
    }
  }

  const mat = new THREE.MeshPhongMaterial({ flatShading: true, shininess: 4 });
  const boxIM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, Math.max(1, boxes.length));
  boxes.forEach((b, i) => {
    _dummy.position.set(b.x, b.y, b.z);
    _dummy.rotation.set(0, b.ry, 0);
    _dummy.scale.set(b.sx, b.sy, b.sz);
    _dummy.updateMatrix();
    boxIM.setMatrixAt(i, _dummy.matrix);
    boxIM.setColorAt(i, _col.set(SANDSTONE[Math.floor(Math.random() * SANDSTONE.length)]));
  });
  boxIM.count = boxes.length;
  boxIM.instanceMatrix.needsUpdate = true;
  if (boxIM.instanceColor) boxIM.instanceColor.needsUpdate = true;
  scene.add(boxIM); _objs.push(boxIM);

  const cylIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 0.85, 1, 8), mat, Math.max(1, cyls.length));
  cyls.forEach((c, i) => {
    _dummy.position.set(c.x, c.y, c.z);
    _dummy.rotation.set(0, c.ry, c.rz);
    _dummy.scale.set(1, c.h, 1);
    _dummy.updateMatrix();
    cylIM.setMatrixAt(i, _dummy.matrix);
    cylIM.setColorAt(i, _col.set(SANDSTONE[Math.floor(Math.random() * SANDSTONE.length)]));
  });
  cylIM.count = cyls.length;
  cylIM.instanceMatrix.needsUpdate = true;
  if (cylIM.instanceColor) cylIM.instanceColor.needsUpdate = true;
  scene.add(cylIM); _objs.push(cylIM);
}

// ── MINARET (silhouette de fond) ─────────────────────────────────────────────
const MINARET = { x: -140, z: -40 };

function _buildMinaret() {
  const g  = _groundY(0, MINARET.x, MINARET.z);
  const mat = new THREE.MeshPhongMaterial({ color: 0xE8DCC0, flatShading: true });
  const put = (geo, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.scale.set(sx, sy, sz);
    scene.add(m); _objs.push(m);
  };
  put(new THREE.CylinderGeometry(2.2, 2.6, 24, 10), MINARET.x, g + 12, MINARET.z);
  put(new THREE.CylinderGeometry(3.4, 3.4, 0.5, 12), MINARET.x, g + 24.3, MINARET.z);
  put(new THREE.ConeGeometry(2.6, 4.5, 10), MINARET.x, g + 27.3, MINARET.z);
}

// ── INIT / DISPOSE ───────────────────────────────────────────────────────────
export function initTrack5() {
  if (_inScene) {
    for (const o of _objs) scene.add(o);
    return;
  }
  _objs.length = 0;
  _oasis = null;
  const pts     = buildDesertPts();
  circuitPath5  = buildPath(pts);
  _totalLen     = circuitPath5.totalLen;
  _rampDists    = RAMP_FRACS.map(f => f * _totalLen);

  _initPathSamples(circuitPath5);

  _roadMat = new THREE.MeshPhongMaterial({ map: _makeSandTex(_totalLen), color: 0xE8C888, shininess: 6 });
  _buildRibbon(circuitPath5, ROAD_W5, _roadMat);
  _buildRibbon(circuitPath5, ROAD_W5 + 1.0,
    new THREE.MeshBasicMaterial({ color: 0xB89860, side: THREE.BackSide }));

  _buildTerrain();

  const amb = new THREE.AmbientLight(0x5A4420, 1.6); scene.add(amb); _objs.push(amb);
  const sun = new THREE.DirectionalLight(0xFFDDA0, 1.7);
  sun.position.set(20, 30, -10); scene.add(sun); _objs.push(sun);

  _buildRampMarks(circuitPath5);
  _buildRocks(circuitPath5);
  _buildOases(circuitPath5);
  _buildLandmarks(circuitPath5);
  _buildSandDrift(circuitPath5);
  _buildMinaret();

  _inScene = true;
}

export function disposeTrack5() {
  for (const o of _objs) scene.remove(o);
  _inScene = false;
  // Géométries conservées — re-ajoutées sans rebuild à la prochaine course
}
