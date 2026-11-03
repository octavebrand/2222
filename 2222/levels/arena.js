// L'arène du « grand show » (mission 3 du mode de tir) : on y est enlevé par une
// soucoupe depuis la radio de l'île (minigames/islandShooter/abduction.js), et on
// y retourne sur la plage une fois le bilan refermé. Pas d'accès par portail.
//
// Mélange de deux styles (choix du 17/10) : stade rétro-futuriste blanc des années
// 70 (gradins, mur, pylônes) et néon filaire façon circuit Espace (grille au sol,
// liserés, portes). Un jeu télévisé : les droïdes de la ville en public, un
// présentateur géant, des portes d'où sortent les candidats adverses.
//
// Budget : le public tient en deux InstancedMesh (corps, visières), quelques
// centaines de droïdes ; aucune PointLight (les pylônes sont des aplats lumineux).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, renderer, terrainMesh_ } from '../world.js';
import { sun, ambLight, hemiLight, sunDisc, sunHalo, clouds, skyMat, starsMat } from '../sky.js';
import { addBoxCollider, clearColliders } from '../collision.js';
import { getPlayer, launchPlayer, snapCamera, getCamTheta, addCameraShake } from '../player.js';
import { burst, setBoltWalls } from '../minigames/railshooter/shots.js';
import { playTone, playNoise } from '../audio/sfx.js';
import { LV } from '../levelIds.js';
import { isLite } from '../quality.js';
import { startIslandShooter, isIslandShooterActive, takePendingMission, disposeIslandShooter } from '../minigames/islandShooter/index.js';
import { returnToRadio } from '../minigames/islandShooter/radio.js';

const R          = 40;          // rayon du terrain
export const bound       = R - 1.5;
export const boundShape  = 'circle';
export const spawnFacing = 0;
export const atmosphere = { fogColor: 0x0B1030, fogNear: 70, fogFar: 170 };
// Plat : le sol « plateaux » (hexagones qui montaient et descendaient) a été retiré le 25/10.
export function heightFn() { return 0; }
export function swapTrees() {}

const CYAN = 0x33F0FF, PINK = 0xFF4FA0, GOLD = 0xFFE14D, WHITE = 0xE8ECF4;
const GATE_N   = 6;
// Portes-téléporteurs (17/10) : deux paires de portes face à face, une cyan, une dorée. On
// entre dans l'une, on ressort devant l'autre, face au centre : on traverse l'arène d'un coup
// pour fuir ou prendre les ennemis à revers. Les deux autres portes restent des portes.
const TELE_PAIRS = [[0, 3, 0x7FE3E0], [2, 5, 0xFFE14D]];
const TELE_IN = 1.9, TELE_OUT = 4.5, TELE_COOL = 1.2;
// Trampolines : propulsent le joueur à ~11 u (v²/2g avec g = 22) : vu de haut, la sonde
// monte vers la caméra et passe par-dessus les tirs.
const PAD_N = 3, PAD_R = 1.6, PAD_DIST = 9, PAD_VY = 22, PAD_COOL = 1;
const TIERS    = [[R + 4, 3.5], [R + 7, 5.5], [R + 10, 7.5], [R + 13, 9.5]];   // [rayon du bord, hauteur]
const SEAT_GAP = 1.7;
const AUDIENCE_PAINTS = [0x5A5880, 0x6A6898, 0xD8352B, 0xF0BE2C, 0x2F68DC, 0x9A9CB0];
const VISOR_COLS = [CYAN, PINK, GOLD, 0x7CFF8A];

let _decor = [], _origTerrainMat = null, _gates = [], _crowd = null, _visors = null, _seats = [], _pads = [];
let _grid = null, _coverPos = [], _pylonHeads = [], _teleCool = 0, _teleFlash = null;
let _cheer = 0, _boo = 0, _t = 0, _host = null, _started = false;
const _dummy = new THREE.Object3D(), _col = new THREE.Color(), _v3 = new THREE.Vector3();

const lit   = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });
const glow  = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, ...o });
function add(o) { scene.add(o); _decor.push(o); return o; }

// ── TERRAIN ──────────────────────────────────────────────────────────────────
// Sol indigo (blanc jusqu'au 23/10) : la sonde ivoire du joueur s'y perdait. Murs et
// gradins restent blancs ; la grille néon y ressort comme sur le circuit Espace.
const FLOOR = 0x1C1F44;
function _floor() {
  const f = new THREE.Mesh(new THREE.CircleGeometry(R + 1, 72), lit(FLOOR));
  f.rotation.x = -Math.PI / 2;
  add(f);
  // Grille néon (une seule géométrie de lignes), coupée au bord du cercle.
  const pts = [];
  for (let v = -R; v <= R; v += 4) {
    const h = Math.sqrt(Math.max(0, R * R - v * v));
    pts.push(v, 0.02, -h, v, 0.02, h, -h, 0.02, v, h, 0.02, v);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  _grid = add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: CYAN, transparent: true, opacity: 0.35 })));
  [10, 20, 30, R].forEach((r, i) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.12, r + 0.12, 96), glow(i % 2 ? PINK : CYAN));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
    add(ring);
  });
}

// Mur et portes : six portes à cadre néon. Une porte simple a un panneau qui monte quand un
// adversaire entre ; une porte-téléporteur a un portail tournoyant à la couleur de sa paire.
function _wall() {
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(R + 1, R + 1, 3.5, 96, 1, true), lit(WHITE, { side: THREE.BackSide }));
  wall.position.y = 1.75;
  add(wall);
  const edge = new THREE.Mesh(new THREE.TorusGeometry(R + 1, 0.08, 6, 128), glow(CYAN));
  edge.rotation.x = Math.PI / 2; edge.position.y = 3.5;
  add(edge);
  for (let k = 0; k < GATE_N; k++) {
    const a = (k + 0.5) / GATE_N * Math.PI * 2, x = Math.sin(a) * (R + 0.6), z = Math.cos(a) * (R + 0.6);
    const pair = TELE_PAIRS.find(([i, j]) => i === k || j === k);
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = a + Math.PI;
    const frame = glow(pair ? pair[2] : PINK);
    for (const [w, h, px, py] of [[0.25, 3.2, -1.7, 1.6], [0.25, 3.2, 1.7, 1.6], [3.65, 0.25, 0, 3.2]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.3), frame);
      b.position.set(px, py, 0); g.add(b);
    }
    const gate = { k, a, x: Math.sin(a) * (R - 2.5), z: Math.cos(a) * (R - 2.5), panel: null, portal: null, openT: 0, pair: null,
      open() { this.openT = 2.2; _gateSound(); } };
    if (pair) {
      // Portail : un disque lumineux et un anneau qui tourne, à la couleur de la paire.
      const portal = new THREE.Group();
      portal.position.set(0, 1.55, 0.15);
      portal.add(new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3), glow(pair[2], { transparent: true, opacity: 0.35,
        depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })));
      // Deux arcs qui tournent en sens contraires : le tourbillon.
      const arc = (r0, r1, c) => new THREE.Mesh(new THREE.RingGeometry(r0, r1, 40, 1, 0, Math.PI * 1.3), glow(c, { transparent: true,
        opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      const swirl = arc(1.0, 1.3, 0xFFFFFF), swirl2 = arc(0.45, 0.7, pair[2]);
      portal.add(swirl, swirl2);
      g.add(portal);
      gate.portal = { group: portal, swirl, swirl2, col: pair[2] };
    } else {
      gate.panel = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3, 0.2), lit(0x1A1E2E));
      gate.panel.position.set(0, 1.5, 0.1);
      g.add(gate.panel);
    }
    add(g);
    _gates.push(gate);
  }
  for (const [i, j] of TELE_PAIRS) { _gates[i].pair = _gates[j]; _gates[j].pair = _gates[i]; }
}

// Le joueur entre dans un portail : il ressort devant la porte jumelle.
function _updateTeleports(dt) {
  _teleCool = Math.max(0, _teleCool - dt);
  for (const g of _gates) {
    if (!g.portal) continue;
    g.portal.swirl.rotation.z += dt * 2.5;
    g.portal.swirl2.rotation.z -= dt * 4;
    g.portal.swirl.scale.setScalar(1 + Math.sin(_t * 4 + g.k) * 0.08);
  }
  if (_teleCool > 0 || !isIslandShooterActive()) return;
  const p = getPlayer().position;
  for (const g of _gates) {
    if (!g.pair) continue;
    const ix = Math.sin(g.a) * (R - 1), iz = Math.cos(g.a) * (R - 1);
    if (Math.hypot(p.x - ix, p.z - iz) > TELE_IN || p.y > 3) continue;
    const o = g.pair, ox = Math.sin(o.a) * (R - TELE_OUT), oz = Math.cos(o.a) * (R - TELE_OUT);
    burst(_v3.set(ix, 1.5, iz), g.portal.col, 40, 12);
    p.x = ox; p.z = oz;
    snapCamera(getCamTheta());   // vue de haut : le cap reste figé, la caméra saute avec la sonde
    burst(_v3.set(ox, 1.5, oz), g.portal.col, 40, 12);
    _teleCool = TELE_COOL;
    addCameraShake(0.25);
    playNoise(600, { dur: 0.35, vol: 0.14, to: 4000, q: 2 });
    playTone(1400, { dur: 0.4, vol: 0.1, type: 'sine', to: 300 });
    _teleFx(g.portal.col);
    return;
  }
}

// Éclair bref à la couleur du portail, plein écran.
function _teleFx(col) {
  if (!_teleFlash) {
    _teleFlash = document.createElement('div');
    Object.assign(_teleFlash.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '57', opacity: '0' });
    document.body.appendChild(_teleFlash);
  }
  const c = '#' + col.toString(16).padStart(6, '0');
  _teleFlash.style.background = `radial-gradient(ellipse at center, ${c}55 0%, ${c}cc 100%)`;
  _teleFlash.style.transition = 'none'; _teleFlash.style.opacity = '1';
  void _teleFlash.offsetWidth;
  _teleFlash.style.transition = 'opacity .45s ease-out'; _teleFlash.style.opacity = '0';
}

// Pour la minimap : les portes-téléporteurs, à la couleur de leur paire.
export function getTeleports() {
  return _gates.filter(g => g.portal).map(g => ({ x: Math.sin(g.a) * (R - 1), z: Math.cos(g.a) * (R - 1), col: g.portal.col, shape: 'tele' }));
}

// Gradins : un seul profil tourné (LatheGeometry), liserés néon à chaque marche.
function _stands() {
  const prof = [new THREE.Vector2(R + 1, 3.5)];
  let r0 = R + 1;
  for (const [r, h] of TIERS) { prof.push(new THREE.Vector2(r0, h), new THREE.Vector2(r, h)); r0 = r; }
  prof.push(new THREE.Vector2(r0, 15), new THREE.Vector2(r0 + 1, 15));
  add(new THREE.Mesh(new THREE.LatheGeometry(prof.map(v => new THREE.Vector2(v.x, v.y)), 96), lit(0xD9DDE8, { side: THREE.DoubleSide })));
  TIERS.forEach(([, h], i) => {
    const r = i ? TIERS[i - 1][0] : R + 1;
    const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.06, 6, 128), glow(i % 2 ? PINK : CYAN));
    t.rotation.x = Math.PI / 2; t.position.y = h + 0.03;
    add(t);
  });
}

// Pylônes d'éclairage : des aplats lumineux, sans lumière ponctuelle (un halo additif
// sortait en disque noir sur le ciel étoilé).
function _pylons() {
  for (let k = 0; k < 4; k++) {
    const a = k / 4 * Math.PI * 2 + Math.PI / 4, r = R + 17;
    const g = new THREE.Group();
    g.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); g.rotation.y = a + Math.PI;
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.8, 26, 0.8), lit(0xC8CCD8)); mast.position.y = 13; g.add(mast);
    const head = new THREE.Mesh(new THREE.BoxGeometry(5, 2.4, 0.5), glow(0xFFFDF2)); head.position.set(0, 26, 0.4); g.add(head);
    _pylonHeads.push(head);
    add(g);
  }
}

// Couvertures : huit blocs blancs à arêtes néon, en deux anneaux décalés.
function _cover() {
  for (let k = 0; k < 8; k++) {
    const r = k % 2 ? 26 : 15, a = k / 8 * Math.PI * 2 + (k % 2 ? 0.4 : 0);
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.6, 2.4), lit(0xF4F6FA));
    box.position.set(x, 1.3, z); box.rotation.y = 0;
    add(box);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), new THREE.LineBasicMaterial({ color: k % 2 ? PINK : CYAN }));
    e.position.copy(box.position); add(e);
    addBoxCollider(x, z, 1.3, 1.3, 2.6);
    _coverPos.push({ x, z });
  }
}

// Les tirs ennemis s'écrasent sur les couvertures.
function _boltBlocked(x, y, z) {
  if (y < 2.6) for (const c of _coverPos) if (Math.abs(x - c.x) < 1.2 && Math.abs(z - c.z) < 1.2) return true;
  return false;
}

// Trois trampolines néon autour du centre : anneau, disque lumineux, chevrons qui montent.
function _launchPads() {
  for (let k = 0; k < PAD_N; k++) {
    const a = k / PAD_N * Math.PI * 2 + Math.PI / 6, x = Math.sin(a) * PAD_DIST, z = Math.cos(a) * PAD_DIST;
    const g = new THREE.Group();
    g.position.set(x, 0.04, z);
    const ring = new THREE.Mesh(new THREE.RingGeometry(PAD_R - 0.2, PAD_R, 40), glow(0x7CFF8A, { side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(PAD_R - 0.2, 40), glow(0x7CFF8A, { transparent: true, opacity: 0.25,
      depthWrite: false, blending: THREE.AdditiveBlending }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.01;
    g.add(ring, disc);
    const chevrons = [];
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Mesh(new THREE.TorusGeometry(0.9 - i * 0.2, 0.05, 6, 24), glow(0x7CFF8A, { transparent: true, opacity: 0.6,
        depthWrite: false, blending: THREE.AdditiveBlending }));
      c.rotation.x = Math.PI / 2; g.add(c); chevrons.push(c);
    }
    add(g);
    _pads.push({ x, z, disc, chevrons, cool: 0, armed: true });
  }
}

function _updatePads(dt) {
  const p = getPlayer().position;
  for (const pad of _pads) {
    pad.cool = Math.max(0, pad.cool - dt);
    pad.chevrons.forEach((c, i) => {
      const u = (_t * 0.8 + i / 3) % 1;
      c.position.y = u * 2.4; c.material.opacity = 0.6 * (1 - u);
    });
    pad.disc.material.opacity = 0.2 + Math.sin(_t * 5) * 0.08 + pad.cool * 0.5;
    // Il faut en sortir pour qu'il resserve : sinon, retombé dessus sans bouger, on rebondissait sans fin.
    const on = Math.hypot(p.x - pad.x, p.z - pad.z) < PAD_R;
    if (!on) pad.armed = true;
    if (pad.armed && !pad.cool && p.y < 0.3 && on) {
      pad.cool = PAD_COOL; pad.armed = false;
      launchPlayer(PAD_VY);
      playTone(180, { dur: 0.5, vol: 0.18, type: 'sine', to: 900 });
      playNoise(800, { dur: 0.4, vol: 0.12, to: 3000, q: 1.2 });
    }
  }
}

export function getPads() { return _pads; }

// ── SOLS ─────────────────────────────────────────────────────────────────────
// Le sol change à chaque vague (missions.js : floors), choix du 17/10 :
//   manege     — deux anneaux tournent en sens contraires et entraînent ce qui marche dessus ;
//                le centre (où sont les trampolines) reste immobile.
//   extinction — les projecteurs s'éteignent : restent les néons, les visières, et une lumière
//                douce qui suit le joueur (la seule du niveau).
//   spirale    — (25/10) la spirale violette s'ouvre au sol et tourne : un tourbillon qui entraîne
//                tout ce qui marche vers le centre (l'œil, calme). Il déplace sans punir.
// ×1,5 le 25/10 (« devrait tourner un peu plus vite »).
const MANEGE = [[12, 24, 0.25, PINK], [24, R, -0.15, CYAN]];   // [r min, r max, vitesse angulaire, couleur]

const SPIRAL_W = 0.22, SPIRAL_IN = 2.2, SPIRAL_EYE = 4, SPIRAL_OP = 0.6;   // rad/s, u/s vers le centre, rayon de l'œil

let _floorMode = 'normal', _rings = [], _spiral = null;
let _darkK = 0, _lamp = null, _flashT = 0;

function _buildFloorModes() {
  // Manège : un anneau translucide par zone, et des chevrons qui montrent le sens.
  for (const [r0, r1, w, col] of MANEGE) {
    const g = new THREE.Group();
    const band = new THREE.Mesh(new THREE.RingGeometry(r0 + 0.2, r1 - 0.2, 96), glow(col, { transparent: true, opacity: 0.12,
      depthWrite: false, side: THREE.DoubleSide }));
    band.rotation.x = -Math.PI / 2; band.position.y = 0.025;
    g.add(band);
    const rm = (r0 + r1) / 2, n = Math.floor(Math.PI * 2 * rm / 4);
    const chev = new THREE.Shape([new THREE.Vector2(-0.6, -0.5), new THREE.Vector2(0.6, 0), new THREE.Vector2(-0.6, 0.5), new THREE.Vector2(-0.3, 0)]);
    const cg = new THREE.ShapeGeometry(chev); cg.rotateX(-Math.PI / 2);
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2;
      const c = new THREE.Mesh(cg, glow(col, { transparent: true, opacity: 0.7, side: THREE.DoubleSide }));
      c.position.set(Math.sin(a) * rm, 0.04, Math.cos(a) * rm);
      c.rotation.y = a + (w > 0 ? 0 : Math.PI);
      g.add(c);
    }
    g.visible = false;
    add(g);
    _rings.push({ g, r0, r1, w });
  }
  // Spirale : trois bras peints sur une texture, couchée sur tout le terrain.
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d');
  x.lineCap = 'round';
  for (const [col, wMul] of [['#7A22C8', 1], ['#B860FF', 0.35]]) {
    x.strokeStyle = col;
    for (let k = 0; k < 3; k++) for (let d = 14; d < 250; d += 2) {
      const a0 = k * Math.PI * 2 / 3 + d / 42, a1 = k * Math.PI * 2 / 3 + (d + 2) / 42;
      x.lineWidth = (6 + d * 0.16) * wMul;
      x.beginPath(); x.moveTo(256 + Math.cos(a0) * d, 256 + Math.sin(a0) * d); x.lineTo(256 + Math.cos(a1) * (d + 2), 256 + Math.sin(a1) * (d + 2)); x.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  _spiral = new THREE.Mesh(new THREE.CircleGeometry(R, 96), glow(0xFFFFFF, { map: tex, transparent: true, opacity: 0, depthWrite: false }));
  _spiral.rotation.x = -Math.PI / 2; _spiral.position.y = 0.035; _spiral.visible = false;
  add(_spiral);
  _lamp = new THREE.PointLight(0xFFF2DD, 0, 16);
  add(_lamp);
}

// mode : 'normal' | 'manege' | 'extinction' | 'spirale'.
export function setFloorMode(mode) {
  if (mode === _floorMode) return;
  _floorMode = mode;
  _flashT = 0.8;
  playTone(300, { dur: 0.7, vol: 0.12, type: 'sawtooth', to: 1200, cutoff: 2000 });
  playNoise(1200, { dur: 0.6, vol: 0.08, to: 300, q: 2 });
  for (const r of _rings) r.g.visible = mode === 'manege';
}

// Déplacement imposé par le sol à ce qui marche en (x, z) pendant dt (le manège, la spirale).
const _drift = { x: 0, z: 0 };
export function floorDrift(x, z, dt) {
  _drift.x = _drift.z = 0;
  const r = Math.hypot(x, z);
  if (_floorMode === 'spirale') {
    if (r < SPIRAL_EYE) return _drift;
    // Rotation (dans le sens de la texture qui tourne) et aspiration vers le centre.
    const a = -SPIRAL_W * dt, c = Math.cos(a), s = Math.sin(a), pull = Math.min(SPIRAL_IN * dt, r - SPIRAL_EYE) / r;
    _drift.x = x * c + z * s - x - x * pull; _drift.z = -x * s + z * c - z - z * pull;
    return _drift;
  }
  if (_floorMode !== 'manege') return _drift;
  for (const ring of _rings) {
    if (r < ring.r0 || r >= ring.r1) continue;
    const a = ring.w * dt, c = Math.cos(a), s = Math.sin(a);
    _drift.x = x * c + z * s - x; _drift.z = -x * s + z * c - z;
  }
  return _drift;
}

function _updateFloor(dt) {
  // Bascule : la grille flashe.
  if (_flashT > 0) { _flashT -= dt; if (_grid) _grid.material.opacity = 0.35 + Math.max(0, _flashT) * 0.8 * (Math.floor(_flashT * 20) % 2); }
  // Manège : les anneaux tournent, et entraînent le joueur s'il a les pieds dessus.
  for (const r of _rings) if (r.g.visible) r.g.rotation.y += r.w * dt;
  if (_spiral) {
    const o = _floorMode === 'spirale' ? SPIRAL_OP : 0;
    _spiral.material.opacity += (o - _spiral.material.opacity) * Math.min(1, dt * 2);
    _spiral.visible = _spiral.material.opacity > 0.01;
    _spiral.rotation.z -= SPIRAL_W * dt;
  }
  const p = getPlayer().position;
  if ((_floorMode === 'manege' || _floorMode === 'spirale') && p.y - heightFn(p.x, p.z) < 0.3) {
    const d = floorDrift(p.x, p.z, dt);
    p.x += d.x; p.z += d.z;
  }
  // Extinction : les lumières baissent (avec un vacillement), une lampe douce suit le joueur.
  const target = _floorMode === 'extinction' ? 1 : 0;
  if (_darkK !== target || _darkK > 0) {
    _darkK += Math.sign(target - _darkK) * Math.min(Math.abs(target - _darkK), dt * 0.9);
    const k = _darkK * (target ? (Math.random() < 0.06 ? 0.6 : 1) : 1);
    sun.intensity = 2.8 * (1 - k * 0.95);
    ambLight.intensity = 1.4 * (1 - k * 0.85);
    hemiLight.intensity = 1.2 * (1 - k * 0.85);
    for (const h of _pylonHeads) h.material.color.setHex(k > 0.5 ? 0x22262E : 0xFFFDF2);
    if (_lamp) { _lamp.intensity = 2.2 * _darkK; _lamp.position.set(p.x, p.y + 2.5, p.z); }
  }
}

// ── PUBLIC ───────────────────────────────────────────────────────────────────
// Les droïdes de la ville, assis sur les gradins, tournés vers le terrain.
function _crowdGeo() {
  const body = new THREE.BoxGeometry(0.7, 0.9, 0.45); body.translate(0, 0.45, 0);
  const head = new THREE.BoxGeometry(0.5, 0.42, 0.44); head.translate(0, 1.15, 0);
  const g = mergeGeometries([body, head]); body.dispose(); head.dispose();
  return g;
}

function _audience() {
  TIERS.forEach(([r, h], i) => {
    if (i === TIERS.length - 1) return;   // la dernière marche est le haut du mur du fond
    // Mode léger : public réduit d'environ 40 %.
    const rr = r - 1.5, n = Math.floor(Math.PI * 2 * rr / (isLite() ? SEAT_GAP * 1.7 : SEAT_GAP));
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2 + i * 0.3;
      // Une place au nord reste libre pour le présentateur.
      if (Math.abs(((a + Math.PI) % (Math.PI * 2)) - Math.PI) < 0.12) continue;
      _seats.push({ x: Math.sin(a) * rr, y: h, z: Math.cos(a) * rr, yaw: a + Math.PI, ph: Math.random() * 6.28 });
    }
  });
  const n = _seats.length;
  _crowd = new THREE.InstancedMesh(_crowdGeo(), lit(0xFFFFFF), n);
  _visors = new THREE.InstancedMesh(new THREE.BoxGeometry(0.38, 0.09, 0.06), glow(0xFFFFFF), n);
  for (const m of [_crowd, _visors]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); add(m); }
  _seats.forEach((s, i) => {
    _crowd.setColorAt(i, _col.setHex(AUDIENCE_PAINTS[i % AUDIENCE_PAINTS.length]));
    _visors.setColorAt(i, _col.setHex(VISOR_COLS[(i * 7) % VISOR_COLS.length]));
  });
  _drawCrowd(0);
}

function _drawCrowd(dt) {
  const jump = Math.min(1, _cheer), boo = Math.min(1, _boo);
  _seats.forEach((s, i) => {
    const hop = jump * Math.abs(Math.sin(_t * 9 + s.ph)) * 0.5;
    _dummy.position.set(s.x, s.y + hop, s.z);
    _dummy.rotation.set(-boo * 0.25 + Math.sin(_t * 1.3 + s.ph) * 0.04, s.yaw, Math.sin(_t * 0.9 + s.ph) * 0.05 * (1 + jump * 3));
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix(); _crowd.setMatrixAt(i, _dummy.matrix);
    _dummy.translateY(1.17); _dummy.translateZ(0.24);
    _dummy.updateMatrix(); _visors.setMatrixAt(i, _dummy.matrix);
  });
  _crowd.instanceMatrix.needsUpdate = true; _visors.instanceMatrix.needsUpdate = true;
  // Visières : rouges quand le public hue, clignotantes quand il acclame.
  if (boo > 0.05 || jump > 0.05 || dt === 0) {
    _seats.forEach((s, i) => _visors.setColorAt(i, _col.setHex(boo > 0.05 ? 0xFF3344
      : jump > 0.05 && Math.sin(_t * 12 + s.ph) > 0.6 ? 0xFFFFFF : VISOR_COLS[(i * 7) % VISOR_COLS.length])));
    _visors.instanceColor.needsUpdate = true;
  }
}

// Le présentateur : un droïde géant sur un balcon, au nord, devant un écran lumineux.
function _hostDroid() {
  const g = new THREE.Group();
  const s = 3.2;
  const body = new THREE.Mesh(_crowdGeo(), lit(0x33CCFF)); g.add(body);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.06), glow(PINK)); visor.position.set(0, 1.17, 0.24); g.add(visor);
  const mic = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 6), lit(0x222222)); mic.position.set(0.25, 0.9, 0.35); mic.rotation.x = 0.6; g.add(mic);
  g.scale.setScalar(s);
  g.position.set(0, 9.6, R + 11); g.rotation.y = Math.PI;
  add(g);
  // Écran du plateau derrière lui : un aplat clair à cadre néon (sombre, il faisait une tache sur le ciel).
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(10, 3.6), glow(0x3A2C8A)); screen.position.set(0, 14.5, R + 13.4); screen.rotation.y = Math.PI; add(screen);
  const sframe = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(10.4, 4)), new THREE.LineBasicMaterial({ color: CYAN }));
  sframe.position.set(0, 14.5, R + 13.35); sframe.rotation.y = Math.PI; add(sframe);
  const balcony = new THREE.Mesh(new THREE.BoxGeometry(6, 0.4, 4), lit(0xF4F6FA)); balcony.position.set(0, 9.4, R + 11); add(balcony);
  _host = { g, visor };
}

// ── RÉACTIONS ────────────────────────────────────────────────────────────────
// kind : 'cheer' (acclamation), 'roar' (ovation), 'boo' (huées).
export function arenaReact(kind) {
  if (kind === 'boo') { _boo = 1.6; _crowdSound(220, 0.18, 1.2); return; }
  _cheer = Math.max(_cheer, kind === 'roar' ? 3 : 1.6);
  _crowdSound(1200, kind === 'roar' ? 0.22 : 0.14, kind === 'roar' ? 2.4 : 1.4);
}

// Foule synthétisée : un souffle filtré et des applaudissements (claquements de bruit).
function _crowdSound(freq, vol, dur) {
  playNoise(freq, { dur, vol, q: 0.6, to: freq * 0.7 });
  for (let k = 0; k < dur * 14; k++) playNoise(2500 + Math.random() * 2000, { dur: 0.03, vol: vol * 0.6, q: 1.5, delay: Math.random() * dur * 0.8 });
}
function _gateSound() {
  playNoise(600, { dur: 0.5, vol: 0.15, to: 2000, q: 0.8 });
  playTone(90, { dur: 0.3, vol: 0.15, type: 'square', to: 60, cutoff: 500 });
}

export function getGates() { return _gates; }

// ── CYCLE DU NIVEAU ──────────────────────────────────────────────────────────
export function load() {
  _started = false;
  _origTerrainMat = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });
  // Exclu du cycle jour/nuit (main.js) : nuit de match, projecteurs.
  sun.color.setHex(0xFFFDF2); sun.intensity = 2.8; sun.position.set(10, 40, 6);
  ambLight.color.setHex(0x4A5480); ambLight.intensity = 1.4;
  hemiLight.color.setHex(0x8090FF); hemiLight.groundColor.setHex(0x202030); hemiLight.intensity = 1.2;
  skyMat.uniforms.topColor.value.setHex(0x050818);
  skyMat.uniforms.midColor.value.setHex(0x0B1030);
  skyMat.uniforms.botColor.value.setHex(0x1A1F50);
  starsMat.opacity = 0.8;
  sunDisc.visible = false; sunHalo.visible = false;
  clouds.forEach(c => { c.visible = false; });
  renderer.setClearColor(0x0B1030, 1);
  _floor(); _wall(); _stands(); _pylons(); _cover(); _launchPads(); _audience(); _hostDroid(); _buildFloorModes();
  setBoltWalls(_boltBlocked);
}

export function unload() {
  disposeIslandShooter(); // quitté sans passer par le bilan : le mode restait actif (Tab, photo, cinématiques bloqués)
  setBoltWalls(null);
  _spiral?.material.map?.dispose();
  for (const o of _decor) {
    o.traverse?.(c => { if (c.geometry) c.geometry.dispose(); if (c.material) [].concat(c.material).forEach(m => m.dispose()); });
    scene.remove(o);
  }
  _decor = []; _gates = []; _seats = []; _pads = []; _crowd = _visors = _host = null;
  _teleFlash?.remove(); _teleFlash = null; _teleCool = 0;
  _grid = null; _coverPos = []; _pylonHeads = []; _rings = []; _spiral = null;
  _floorMode = 'normal'; _darkK = 0; _lamp = null;
  clearColliders();
  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }
  sunDisc.visible = true; sunHalo.visible = true;
  clouds.forEach(c => { c.visible = true; });
}

// main.js, chaque frame dans l'arène : public, portes, et lancement de la mission
// une fois le niveau chargé (l'enlèvement en a déposé l'ordre).
export function updateArena(dt) {
  _t += dt;
  _cheer = Math.max(0, _cheer - dt); _boo = Math.max(0, _boo - dt);
  if (_crowd) _drawCrowd(dt);
  _updatePads(dt);
  _updateFloor(dt);
  for (const g of _gates) {
    g.openT = Math.max(0, g.openT - dt);
    if (!g.panel) continue;
    const target = g.openT > 0 ? 3.2 : 0;
    g.panel.position.y += (1.5 + target - g.panel.position.y) * Math.min(1, dt * 8);
  }
  _updateTeleports(dt);
  if (_host) _host.visor.material.color.setHex(Math.floor(_t * 3) % 2 ? PINK : CYAN);
  if (_started) return;
  _started = true;
  const mission = takePendingMission();
  if (mission != null) {
    // Vue de haut depuis le 25/10 (« particulièrement galère » en première personne), comme le donjon.
    startIslandShooter({ heightFn, waterY: -50, mission, away: true, bound: bound - 1, gates: _gates, pads: [..._pads, ...getTeleports()],
      // Caméra un peu plus haute que dans le donjon (28 u) : « difficile », on voyait trop peu autour (25/10).
      floor: setFloorMode, drift: floorDrift, topDown: true, topDist: 32,
      react: arenaReact, onClose: () => returnToRadio() });
  } else if (!isIslandShooterActive()) {
    // Arrivé ici sans mission (sauvegarde, touches de debug) : retour sur l'île.
    window._loadLevel(LV.ISLAND);
  }
}
