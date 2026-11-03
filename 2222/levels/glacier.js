// La montagne enneigée de « L'ère glaciaire » (mission 4 du mode de tir) : on y arrive par
// le voyage dans le temps depuis la radio de l'île (minigames/islandShooter/timeTravel.js),
// et on en repart de la même façon une fois le bilan refermé. Pas d'accès par portail.
//
// Un cirque glaciaire : une cuvette enneigée cernée de crêtes, de sapins et de sommets. Le
// sol compte dans le jeu (pistes retenues le 17/10, les avalanches écartées) :
//   neige profonde — partout hors des sentiers damés (bleutés, plus sombres) : on y avance moins vite ;
//   lac gelé       — un piège (choix du 18/10) : on y glisse et on y ralentit, les bêtes aussi ;
//                    la glace se fend sous les ondes, les charges et les lourds, et des fêlures
//                    lumineuses sont des cibles : abattues, elles ouvrent un grand trou d'un coup.
//                    Un trou engloutit la bête qui s'y trouve (points ×3, index.js), le rhinocéros
//                    ou le glyptodonte qui y fonce, le loup qui y retombe ; le mamouth qui charge
//                    au travers reste longtemps pris. Le joueur, lui, y perd un cœur ;
//   blizzard       — à certaines vagues (missions.js : floors) : brouillard serré, neige à
//                    l'horizontale, vent ; on joue à la minimap.
//
// Budget : relief en un seul mesh à couleurs de sommets, sapins et rochers en InstancedMesh,
// sommets fusionnés en un mesh, aucune PointLight.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, renderer, terrainMesh_, camera } from '../world.js';
import { sun, ambLight, hemiLight, sunDisc, sunHalo, clouds, skyMat, starsMat, skyMesh } from '../sky.js';
import { addBoxCollider, clearColliders } from '../collision.js';
import { getPlayer, launchPlayer, setSurfaceFn } from '../player.js';
import { getSfxContext, playNoise } from '../audio/sfx.js';
import { startSnow, setSnow, updateSnow, stopSnow } from '../snow.js';
import { LV } from '../levelIds.js';
import { startIslandShooter, isIslandShooterActive, takePendingMission, disposeIslandShooter } from '../minigames/islandShooter/index.js';
import { playTimeTravel } from '../minigames/islandShooter/timeTravel.js';
import { returnToRadio } from '../minigames/islandShooter/radio.js';
import { G } from '../minigames/islandShooter/state.js';
import { sfxIceCrack, sfxIceBreak } from '../minigames/islandShooter/sounds.js';

const R = 58;   // rayon de la cuvette jouable ; au-delà, la pente monte vers les crêtes
export const bound      = R + 2;
export const boundShape = 'circle';
export const spawnFacing = 0;
export const atmosphere = { fogColor: 0xD6E2EE, fogNear: 55, fogFar: 210 };
export function swapTrees() {}

const LAKE = { x: -20, z: 16, r: 12 };
const HOLE_R = 2.2, HOLE_N = 10, CRACK_T = 1.3, OPEN_T = 14, FREEZE_T = 1.2;
// Fêlures-cibles : on les abat pour ouvrir un trou plus grand presque aussitôt ; elles reviennent
// une fois le trou regelé.
const WEAK_N = 5, WEAK_R = 3.4, WEAK_CRACK = 0.35, WEAK_BACK = 6, WEAK_COL = 0x9FE8FF;
const HOLE_Y = -0.9;     // sous DEEP (index.js) : les ennemis au sol contournent les trous
const TRAIL_W = 2.3;     // demi-largeur d'un sentier damé
const PLAZA_R = 7;       // place damée au point d'arrivée
// Sentiers : deux traversées qui se croisent au centre et un anneau qui fait le tour.
const TRAILS = [
  [[-62, -26], [-30, -10], [0, 0], [24, 10], [44, 30], [60, 44]],
  [[12, -62], [6, -28], [0, 0], [-6, 24], [-12, 62]],
  Array.from({ length: 41 }, (_, k) => [Math.sin(k / 40 * Math.PI * 2) * 32, Math.cos(k / 40 * Math.PI * 2) * 32]),
];
const ROCKS = [[14, -18, 2.2], [-30, -26, 2.6], [30, 22, 2.0], [-6, 37, 2.4], [38, -8, 2.8], [-41, 4, 2.2],
               [22, -40, 2.5], [-18, -43, 2.0], [9, 19, 1.6], [46, 14, 2.3], [-48, -18, 2.4], [26, 42, 2.1]];

// Météo : [calme, blizzard] ; on passe de l'un à l'autre en BLEND s.
const WX = {
  fogNear: [55, 3], fogFar: [210, 34], snow: [0.35, 1], wind: [1.2, 15], fall: [2.2, 5], size: [0.3, 0.24],
  windVol: [0.025, 0.2], light: [1, 0.68],
};
const FOG_CALM = new THREE.Color(0xD6E2EE), FOG_STORM = new THREE.Color(0xC4CFDB);
// Ciel [haut, milieu, horizon] par temps calme ; en blizzard, il se fond dans le brouillard.
const SKY = [new THREE.Color(0x6E93C4), new THREE.Color(0xA9C3E0), new THREE.Color(0xDCE6F0)];
const WIND_A = 0.8, BLEND = 2.2;

let _decor = [], _origTerrainMat = null, _segs = [], _rocks = [], _holes = [], _weak = [];
let _started = false, _t = 0, _wTarget = 0, _wK = 0, _wind = null, _puffs = null, _puffT = 0;
const _lastP = new THREE.Vector3();
const _fogCol = new THREE.Color();

const lit = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });
function add(o) { scene.add(o); _decor.push(o); return o; }
const _smooth = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
// Aléatoire déterministe : le décor est le même à chaque voyage.
function _rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ── RELIEF ───────────────────────────────────────────────────────────────────
// Une cuvette doucement vallonnée, le lac à plat, puis la pente qui monte en crêtes
// irrégulières et, loin derrière, les grands sommets.
function _base(x, z) {
  const r = Math.hypot(x, z), a = Math.atan2(x, z);
  const roll = 0.55 + 0.35 * Math.sin(x * 0.07) * Math.cos(z * 0.06) + 0.25 * Math.sin((x + z) * 0.11);
  const rim = _smooth(R - 6, R + 24, r) * (16 + 7 * Math.sin(a * 5) + 4 * Math.sin(a * 11 + 1)) + _smooth(R + 20, R + 110, r) * 38;
  return roll * _smooth(LAKE.r, LAKE.r + 6, Math.hypot(x - LAKE.x, z - LAKE.z)) + rim;
}

export function heightFn(x, z) { return _openHole(x, z) ? HOLE_Y : _base(x, z); }

function _trailDist(x, z) {
  let best = 1e9;
  for (const [x1, z1, x2, z2, l2] of _segs) {
    const u = Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (z - z1) * (z2 - z1)) / l2));
    const dx = x - (x1 + (x2 - x1) * u), dz = z - (z1 + (z2 - z1) * u);
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

const _inLake = (x, z, margin = 0) => Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r - margin;
const _openHole = (x, z) => _holes.find(h => h.state === 'open' && Math.hypot(x - h.x, z - h.z) < h.r) ?? null;

// Pour player.js : ce que le sol fait au joueur.
function _surface(x, z) {
  if (_inLake(x, z)) return _openHole(x, z) ? null : 'ice';
  if (Math.hypot(x, z) < PLAZA_R || _trailDist(x, z) < TRAIL_W) return null;
  return 'deep';
}

function _terrain() {
  const S = 300, N = 150;
  const geo = new THREE.PlaneGeometry(S, S, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, _base(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal, cols = new Float32Array(pos.count * 3);
  const SNOW = new THREE.Color(0xF4F7FB), SNOW2 = new THREE.Color(0xE2EAF4), TRAIL = new THREE.Color(0xB8C6D8),
        ROCK = new THREE.Color(0x7C8592), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z), slope = 1 - nrm.getY(i);
    c.copy(SNOW).lerp(SNOW2, 0.5 + 0.5 * Math.sin(x * 0.31 + Math.cos(z * 0.23) * 2));
    if (r < R + 8) {
      const tr = Math.min(_trailDist(x, z), r - PLAZA_R + TRAIL_W);
      c.lerp(TRAIL, 1 - _smooth(TRAIL_W - 0.6, TRAIL_W + 0.6, tr));
    }
    if (slope > 0.22) c.lerp(ROCK, _smooth(0.22, 0.4, slope));
    c.toArray(cols, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const m = add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
  m.receiveShadow = true;
}

// Lac gelé : un disque de glace bleutée, des fêlures figées, une bordure de neige tassée.
function _lake() {
  const ice = add(new THREE.Mesh(new THREE.CircleGeometry(LAKE.r + 0.5, 64), lit(0xBFE4F0, { emissive: 0x0C2A3A })));
  ice.rotation.x = -Math.PI / 2; ice.position.set(LAKE.x, 0.04, LAKE.z);
  const rnd = _rng(7), pts = [];
  for (let k = 0; k < 14; k++) {
    let x = LAKE.x + (rnd() - 0.5) * LAKE.r * 1.4, z = LAKE.z + (rnd() - 0.5) * LAKE.r * 1.4, a = rnd() * 6.28;
    for (let s = 0; s < 5; s++) {
      const nx = x + Math.sin(a) * 1.6, nz = z + Math.cos(a) * 1.6;
      if (!_inLake(nx, nz, 0.5)) break;
      pts.push(x, 0.06, z, nx, 0.06, nz);
      x = nx; z = nz; a += (rnd() - 0.5) * 1.2;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.55 })));
  const rim = add(new THREE.Mesh(new THREE.RingGeometry(LAKE.r + 0.4, LAKE.r + 1.2, 64), lit(0xE8F0F8)));
  rim.rotation.x = -Math.PI / 2; rim.position.set(LAKE.x, 0.05, LAKE.z);
}

// Trous dans la glace : fêlure qui grandit (on a le temps de s'écarter), puis eau sombre, puis regel.
function _crackTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  const rnd = _rng(3);
  for (let k = 0; k < 9; k++) {
    let x = 64, y = 64, a = k / 9 * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) { x += Math.cos(a) * 12; y += Math.sin(a) * 12; a += (rnd() - 0.5) * 0.9; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(64, 64, 40, 0, Math.PI * 2); ctx.lineWidth = 1.5; ctx.stroke();
  return new THREE.CanvasTexture(c);
}

function _buildHoles() {
  const tex = _crackTexture();
  const crackGeo = new THREE.PlaneGeometry(HOLE_R * 2.6, HOLE_R * 2.6); crackGeo.rotateX(-Math.PI / 2);
  const waterGeo = new THREE.CircleGeometry(HOLE_R, 24); waterGeo.rotateX(-Math.PI / 2);
  const edgeGeo = new THREE.RingGeometry(HOLE_R - 0.05, HOLE_R + 0.35, 24); edgeGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < HOLE_N; i++) {
    const crack = add(new THREE.Mesh(crackGeo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })));
    const water = add(new THREE.Mesh(waterGeo, new THREE.MeshBasicMaterial({ color: 0x103446 })));
    const edge = add(new THREE.Mesh(edgeGeo, new THREE.MeshBasicMaterial({ color: 0xE6F6FF })));
    crack.visible = water.visible = edge.visible = false;
    _holes.push({ state: null, t: 0, x: 0, z: 0, r: HOLE_R, crackT: CRACK_T, crack, water, edge });
  }
  // Fêlures-cibles, réparties sur le lac : une étoile de fêlures au sol et un éclat de glace
  // lumineux qui flotte au-dessus (c'est lui qu'on verrouille).
  const shardGeo = new THREE.OctahedronGeometry(0.45);
  for (let k = 0; k < WEAK_N; k++) {
    const a = k / WEAK_N * Math.PI * 2 + 0.4, r = k ? LAKE.r * 0.55 : 0;
    const x = LAKE.x + Math.sin(a) * r, z = LAKE.z + Math.cos(a) * r;
    const mark = add(new THREE.Mesh(crackGeo, new THREE.MeshBasicMaterial({ map: tex, color: WEAK_COL, transparent: true, depthWrite: false })));
    mark.position.set(x, 0.065, z); mark.scale.setScalar(WEAK_R / HOLE_R * 0.8); mark.rotation.y = k * 1.3;
    const shard = add(new THREE.Mesh(shardGeo, new THREE.MeshBasicMaterial({ color: WEAK_COL })));
    const w = { kind: 'crack', col: WEAK_COL, hull: 1, value: 25, alive: true, pos: new THREE.Vector3(x, 0.8, z), x, z, mark, shard, back: 0 };
    w.onKill = () => {
      crackAt(x, z, WEAK_R, WEAK_CRACK);
      mark.visible = shard.visible = false;
      w.back = WEAK_CRACK + OPEN_T + FREEZE_T + WEAK_BACK;
    };
    _weak.push(w);
  }
}

// Pour index.js : les fêlures-cibles (pendant la partie), et la question « y a-t-il un trou ici ? ».
function _weakTargets(out) { for (const w of _weak) if (w.alive) out.push(w); }
const _isHole = (x, z) => !!_openHole(x, z);

// La glace se fend en (x, z) si c'est sur le lac (index.js : ondes, charges, mamouth) ;
// r : rayon du trou, crackT : temps avant qu'il s'ouvre (une fêlure-cible cède presque aussitôt).
export function crackAt(x, z, r = HOLE_R, crackT = CRACK_T) {
  if (!_inLake(x, z, 1.5)) return;
  if (_holes.some(h => h.state && Math.hypot(h.x - x, h.z - z) < (h.r + r) * 0.9)) return;
  const h = _holes.find(h => !h.state);
  if (!h) return;
  Object.assign(h, { state: 'crack', t: crackT, crackT, x, z, r });
  h.crack.position.set(x, 0.07, z); h.crack.rotation.y = Math.random() * 6.28;
  h.water.position.set(x, 0.08, z); h.edge.position.set(x, 0.09, z);
  h.water.scale.setScalar(r / HOLE_R); h.edge.scale.setScalar(r / HOLE_R);
  h.crack.visible = true;
  const p = getPlayer().position;
  sfxIceCrack(Math.hypot(p.x - x, p.z - z));
}

// power 2 (le mamouth) : son onde traverse le lac et le fend à deux endroits de plus.
function _impact(x, z, power = 1) {
  crackAt(x, z);
  if (power < 2 || Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r + 40) return;
  for (let k = 0; k < 2; k++) {
    const a = Math.random() * 6.28, r = Math.random() * (LAKE.r - 2);
    crackAt(LAKE.x + Math.sin(a) * r, LAKE.z + Math.cos(a) * r);
  }
}

function _updateHoles(dt, p) {
  for (const h of _holes) {
    if (!h.state) continue;
    h.t -= dt;
    if (h.state === 'crack') {
      const u = 1 - h.t / h.crackT;
      h.crack.scale.setScalar((0.35 + 0.65 * u) * h.r / HOLE_R);
      h.crack.material.opacity = 0.6 + 0.4 * (Math.floor(h.t * (u > 0.6 ? 16 : 7)) % 2);
      if (h.t <= 0) {
        h.state = 'open'; h.t = OPEN_T;
        h.water.visible = h.edge.visible = true;
        h.water.material.color.setHex(0x103446);
        sfxIceBreak(Math.hypot(p.x - h.x, p.z - h.z));
      }
    } else if (h.state === 'open') {
      if (h.t <= 0) { h.state = 'freeze'; h.t = FREEZE_T; }
    } else {
      h.water.material.color.setHex(0x103446).lerp(_fogCol.setHex(0xBFE4F0), 1 - h.t / FREEZE_T);
      if (h.t <= 0) { h.state = null; h.crack.visible = h.water.visible = h.edge.visible = false; }
    }
  }
  // Tombé dans l'eau : un cœur, et on ressort d'un bond sur le bord.
  const h = _openHole(p.x, p.z);
  if (h && p.y < HOLE_Y + 0.6) {
    if (G.phase === 'play') G.hurt?.();
    const a = Math.atan2(p.x - h.x, p.z - h.z);
    p.x = h.x + Math.sin(a) * (h.r + 0.7); p.z = h.z + Math.cos(a) * (h.r + 0.7); p.y = 0.05;
    launchPlayer(8);
    playNoise(700, { dur: 0.5, vol: 0.2, to: 2500, q: 0.8 });
  }
  // Fêlures-cibles : l'éclat flotte et pulse ; abattue, la fêlure revient une fois le trou regelé.
  for (const w of _weak) {
    if (!w.alive) {
      if ((w.back -= dt) <= 0 && !_openHole(w.x, w.z)) { w.alive = true; w.mark.visible = w.shard.visible = true; }
      continue;
    }
    w.shard.position.set(w.x, 0.8 + Math.sin(_t * 2 + w.x) * 0.15, w.z);
    w.shard.rotation.y += dt * 1.5;
    w.shard.scale.setScalar(1 + Math.sin(_t * 5 + w.z) * 0.12);
    w.mark.material.opacity = 0.55 + 0.25 * Math.sin(_t * 3 + w.x);
  }
}

function _clearHoles() {
  for (const h of _holes) { h.state = null; h.crack.visible = h.water.visible = h.edge.visible = false; }
  for (const w of _weak) { w.alive = true; w.back = 0; w.mark.visible = w.shard.visible = true; }
}

// ── DÉCOR ────────────────────────────────────────────────────────────────────
function _paint(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g.index ? g.toNonIndexed() : g;
}

// Sapins sous la neige, sur les pentes : un tronc, trois étages, une calotte blanche sur chacun.
function _pines() {
  const parts = [_paint(new THREE.CylinderGeometry(0.18, 0.25, 1.2, 5).translate(0, 0.6, 0), 0x5A4030)];
  [[1.5, 1.6, 1.4], [1.15, 1.4, 2.4], [0.8, 1.2, 3.3]].forEach(([r, h, y]) => {
    parts.push(_paint(new THREE.ConeGeometry(r, h, 7).translate(0, y, 0), 0x2E4A3A));
    parts.push(_paint(new THREE.ConeGeometry(r * 0.72, h * 0.45, 7).translate(0, y + h * 0.3, 0), 0xF2F6FA));
  });
  const geo = mergeGeometries(parts); parts.forEach(p => p.dispose());
  const rnd = _rng(11), mats = [], d = new THREE.Object3D();
  for (let k = 0; k < 900 && mats.length < 280; k++) {
    const a = rnd() * Math.PI * 2, r = R - 2 + rnd() * 75, x = Math.sin(a) * r, z = Math.cos(a) * r;
    const y = _base(x, z);
    if (y > 58 || _trailDist(x, z) < 4) continue;
    d.position.set(x, y - 0.2, z); d.rotation.set(0, rnd() * 6.28, 0); d.scale.setScalar(1.1 + rnd() * 1.4);
    d.updateMatrix(); mats.push(d.matrix.clone());
  }
  const m = add(new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), mats.length));
  mats.forEach((mt, i) => m.setMatrixAt(i, mt));
}

// Rochers dans la cuvette : à contourner, et le rhinocéros qui fonce dedans reste sonné.
function _boulders() {
  const kept = ROCKS.filter(([x, z, r]) => _trailDist(x, z) > TRAIL_W + r && !_inLake(x, z, -r - 2) && Math.hypot(x, z) > PLAZA_R + r);
  const rock = add(new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), lit(0x7E8794), kept.length));
  const cap = add(new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), lit(0xF2F6FA), kept.length));
  const d = new THREE.Object3D();
  kept.forEach(([x, z, r], i) => {
    const y = _base(x, z);
    d.position.set(x, y + r * 0.45, z); d.rotation.set(0.3 * i, i * 1.7, 0.2); d.scale.set(r, r * 0.85, r);
    d.updateMatrix(); rock.setMatrixAt(i, d.matrix);
    d.position.y += r * 0.42; d.scale.set(r * 0.82, r * 0.35, r * 0.82);
    d.updateMatrix(); cap.setMatrixAt(i, d.matrix);
    addBoxCollider(x, z, r * 0.75, r * 0.75, r * 1.6);
    _rocks.push({ x, z, r });
  });
}

// Grands sommets au loin : cônes cabossés, roche en bas, neige en haut, fusionnés en un mesh.
// Le cabossage dépend de la position du sommet et pas de son indice : la géométrie est
// non indexée, et décaler chaque coin de triangle à part décollait les faces (des trous
// laissaient voir le ciel). Assez près pour rester sous les 250 u de la caméra même depuis
// le bord opposé de la cuvette, sinon le far plane les coupait.
function _peaks() {
  const rnd = _rng(5), parts = [], c = new THREE.Color();
  const bump = (x, y, z) => Math.sin(x * 0.37 + y * 0.21) * Math.cos(z * 0.29 - y * 0.13);
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2 + rnd() * 0.3, r = 112 + rnd() * 22, rad = 30 + rnd() * 14, h = 55 + rnd() * 45;
    const g = new THREE.ConeGeometry(rad, h, 8, 4).toNonIndexed();
    const pos = g.attributes.position, cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), u = (y + h / 2) / h;
      if (u > 0.02 && u < 0.98) { const b = 0.85 + 0.3 * bump(x, y, z + k * 10); pos.setX(i, x * b); pos.setZ(i, z * b); }
      c.setHex(u > 0.4 + 0.1 * bump(z, y, x) ? 0xF4F7FB : 0x6E7886).toArray(cols, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    const px = Math.sin(a) * r, pz = Math.cos(a) * r;
    g.translate(px, h / 2 + _base(px, pz) - 6, pz);   // le pied enfoncé dans la pente
    parts.push(g);
  }
  const geo = mergeGeometries(parts); parts.forEach(p => p.dispose());
  add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
}

// Poudreuse soulevée aux pieds dans la neige profonde : le ralentissement se voit.
const PUFF_N = 48;
function _buildPuffs() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PUFF_N * 3).fill(-500), 3));
  _puffs = add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xFFFFFF, size: 0.3, transparent: true, opacity: 0.8, depthWrite: false })));
  _puffs.frustumCulled = false;
  _puffs.userData = { vel: new Float32Array(PUFF_N * 3), life: new Float32Array(PUFF_N), next: 0 };
}

function _updatePuffs(dt, p) {
  const { vel, life } = _puffs.userData, arr = _puffs.geometry.attributes.position.array;
  const moving = Math.hypot(p.x - _lastP.x, p.z - _lastP.z) / Math.max(dt, 1e-4) > 1.5;
  _lastP.copy(p);
  if (moving && _surface(p.x, p.z) === 'deep' && p.y - _base(p.x, p.z) < 0.2 && (_puffT -= dt) <= 0) {
    _puffT = 0.05;
    const i = _puffs.userData.next++ % PUFF_N, a = Math.random() * 6.28;
    arr.set([p.x + Math.sin(a) * 0.4, p.y + 0.1, p.z + Math.cos(a) * 0.4], i * 3);
    vel.set([Math.sin(a) * 1.2, 1.6 + Math.random(), Math.cos(a) * 1.2], i * 3);
    life[i] = 0.5;
  }
  for (let i = 0; i < PUFF_N; i++) {
    if (life[i] <= 0) continue;
    if ((life[i] -= dt) <= 0) { arr[i * 3 + 1] = -500; continue; }
    vel[i * 3 + 1] -= 6 * dt;
    for (let k = 0; k < 3; k++) arr[i * 3 + k] += vel[i * 3 + k] * dt;
  }
  _puffs.geometry.attributes.position.needsUpdate = true;
}

// ── MÉTÉO ────────────────────────────────────────────────────────────────────
// Vent synthétisé (bruit filtré qui ondule), comme la radio : rien à charger.
function _startWind() {
  const ctx = getSfxContext();
  const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 0.6;
  const lfo = ctx.createOscillator(), lfoGain = ctx.createGain();
  lfo.frequency.value = 0.13; lfoGain.gain.value = 260;
  lfo.connect(lfoGain).connect(f.frequency);
  const gain = ctx.createGain(); gain.gain.value = 0;
  src.connect(f).connect(gain).connect(ctx.destination);
  src.start(); lfo.start();
  _wind = { ctx, src, lfo, gain };
}

// mode : 'calme' | 'blizzard' (index.js, à chaque vague, via G.floor).
export function setWeather(mode) { _wTarget = mode === 'blizzard' ? 1 : 0; }

const _mix = ([a, b], k) => a + (b - a) * k;

function _updateWeather(dt) {
  _wK += Math.sign(_wTarget - _wK) * Math.min(Math.abs(_wTarget - _wK), dt / BLEND);
  const k = _wK;
  // Vue de haut (boucles inversées) : la caméra est à ~30 u, le blizzard (34 u) aurait tout noyé ;
  // le brouillard se compte alors à partir de la sonde.
  const off = G.top ? camera.position.distanceTo(getPlayer().position) : 0;
  scene.fog.near = _mix(WX.fogNear, k) + off; scene.fog.far = _mix(WX.fogFar, k) + off;
  scene.fog.color.copy(FOG_CALM).lerp(FOG_STORM, k);
  renderer.setClearColor(scene.fog.color, 1);
  const u = skyMat.uniforms;
  [u.topColor, u.midColor, u.botColor].forEach((c, i) => c.value.copy(SKY[i]).lerp(FOG_STORM, k));
  const wind = _mix(WX.wind, k);
  setSnow({ density: _mix(WX.snow, k), windX: Math.sin(WIND_A) * wind, windZ: Math.cos(WIND_A) * wind, fall: _mix(WX.fall, k), size: _mix(WX.size, k) });
  const l = _mix(WX.light, k);
  sun.intensity = 2.0 * l; ambLight.intensity = 0.95 * l; hemiLight.intensity = 0.7 * l;
  if (_wind) {
    // Rafales : en blizzard, le vent forcit par à-coups.
    const gust = k > 0.5 && Math.sin(_t * 0.7) + Math.sin(_t * 1.9) > 1.2 ? 1.5 : 1;
    _wind.gain.gain.setTargetAtTime(_mix(WX.windVol, k) * gust, _wind.ctx.currentTime, 0.4);
  }
}

// ── CYCLE DU NIVEAU ──────────────────────────────────────────────────────────
export function load() {
  _started = false; _t = 0; _wTarget = _wK = 0;
  _segs = [];
  for (const line of TRAILS) for (let i = 0; i + 1 < line.length; i++) {
    const [x1, z1] = line[i], [x2, z2] = line[i + 1];
    _segs.push([x1, z1, x2, z2, (x2 - x1) ** 2 + (z2 - z1) ** 2 || 1]);
  }
  _origTerrainMat = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });
  // Exclu du cycle jour/nuit (main.js) : ciel blanc d'hiver, soleil bas et pâle.
  sun.color.setHex(0xFFF3E2); sun.position.set(60, 70, 30);
  ambLight.color.setHex(0xB0C4E0);
  hemiLight.color.setHex(0xE6EEFF); hemiLight.groundColor.setHex(0x8894A8);
  starsMat.opacity = 0;
  sunDisc.visible = false; sunHalo.visible = false;
  clouds.forEach(c => { c.visible = false; });
  _terrain(); _lake(); _buildHoles(); _pines(); _boulders(); _peaks(); _buildPuffs();
  setSurfaceFn(_surface);
  const p = getPlayer().position;
  startSnow(p);
  _lastP.copy(p);
  try { _startWind(); } catch (_) {}
  _updateWeather(BLEND);
}

export function unload() {
  disposeIslandShooter(); // quitté sans passer par le bilan : le mode restait actif (Tab, photo, cinématiques bloqués)
  for (const o of _decor) {
    scene.remove(o);
    o.geometry?.dispose();
    [].concat(o.material).forEach(m => { m?.map?.dispose(); m?.dispose(); });
  }
  _decor = []; _rocks = []; _holes = []; _weak = []; _segs = []; _puffs = null;
  setSurfaceFn(null);
  stopSnow();
  if (_wind) { try { _wind.src.stop(); _wind.lfo.stop(); } catch (_) {} _wind.gain.disconnect(); _wind = null; }
  clearColliders();
  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }
  sunDisc.visible = true; sunHalo.visible = true;
  clouds.forEach(c => { c.visible = true; });
}

// main.js, chaque frame sur le glacier : météo, neige, glace, et lancement de la mission
// une fois le niveau chargé (le voyage dans le temps en a déposé l'ordre).
export function updateGlacier(dt) {
  _t += dt;
  const p = getPlayer().position;
  skyMesh.position.copy(camera.position);   // sinon la sphère du ciel sort du champ de la caméra en bord de cuvette
  _updateWeather(dt);
  updateSnow(dt, p);
  _updateHoles(dt, p);
  _updatePuffs(dt, p);
  if (_started) {
    if (!isIslandShooterActive() && _holes.some(h => h.state) ) _clearHoles();
    return;
  }
  _started = true;
  const mission = takePendingMission();
  if (mission != null) {
    startIslandShooter({ heightFn, waterY: -50, mission, away: true, bound: R - 2, floor: setWeather, impact: _impact, rocks: _rocks, brightGround: true,
      surface: _surface, hole: _isHole, extraTargets: _weakTargets,
      onClose: () => playTimeTravel(() => returnToRadio(), { back: true }) });
  } else if (!isIslandShooterActive()) {
    // Arrivé ici sans mission (sauvegarde, touches de debug) : retour sur l'île.
    window._loadLevel(LV.ISLAND);
  }
}
