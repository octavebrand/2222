// Tableaux du circuit Forêt (rail/setpieces.js) replantés dans la forêt explorable, pour les
// paysages tirés au dock (graines autres que celle par défaut) : sentier de pas japonais, jungle,
// bal des fleurs, allée de dionées, palmeraie de la charmeuse, lucioles, prairie, pluie de pétales.
// Mêmes géométries que le rail, ramenées à l'échelle de la forêt : le rail les voit défiler d'une
// route, ses troncs font 30 u quand ceux de la forêt en font 4 à 10. Une InstancedMesh par forme.
// Tirages par rand() (graine du niveau), un flux par tableau. En mode léger, on tire tout et on
// ne pose qu'un objet sur deux : le paysage d'une graine reste le même dans les deux modes.
import * as THREE from 'three';
import { scene, rand, rr, rp, randStream, registerExclusionZone } from '../world.js';
import { SHAPES } from '../minigames/rail/setpieces.js';
import { floraMat, petalGeometry, setFloraGlow } from '../minigames/rail/flora.js';
import { addCircleCollider } from '../collision.js';
import { beatPhase, beatCount, beatPulse } from '../beat.js';
import { dayTime, CYCLE } from '../sky.js';
import { isLite } from '../quality.js';

const TAU = Math.PI * 2;
const PROBA = { sentier: .4, jungle: .35, bal: .35, dionees: .3, palmeraie: .3, lucioles: .35, prairie: .3, petales: .25 };

let _ims = [], _zones = [], _unreg = [], _H = null, _avoid = null, _t = 0;
let _bal = null, _traps = null, _flies = null, _fall = null, _stoneMat = null, _budMat = null;
const _d = new THREE.Object3D(), _c = new THREE.Color();

// Les arbres, le décor, les rochers et les fougères de forest.js évitent ces zones.
export const inScenery = (x, z, m = 0) => _zones.some(o => Math.hypot(x - o.x, z - o.z) < o.r + m);
function _zone(x, z, r) { _zones.push({ x, z, r }); _unreg.push(registerExclusionZone(x, z, r)); }
const _free = (x, z, m) => Math.abs(x) < 62 && Math.abs(z) < 62 && !_avoid(x, z, m) && !inScenery(x, z, m);
function _spot(r) {
  for (let i = 0; i < 80; i++) { const x = rr(-56, 56), z = rr(-56, 56); if (_free(x, z, r)) return { x, z }; }
  return null;
}

// moving : matrices réécrites à chaque image (pas de sphère englobante figée) ; plain : éclairé sans
// la lueur de nuit des fleurs.
function _mesh(name, n, { shadow = false, moving = false, plain = false, cols } = {}) {
  const S = SHAPES[name];
  const mat = S.solid ? new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })
    : S.plain || plain ? new THREE.MeshLambertMaterial({ flatShading: true, side: THREE.DoubleSide })
    : floraMat();
  if (S.vcol) mat.vertexColors = true;
  const im = new THREE.InstancedMesh(S.geo(), mat, Math.max(1, n));
  im.count = 0;
  im.castShadow = shadow;
  im.receiveShadow = !S.solid;
  im.userData = { cols: cols ?? S.cols ?? [0xFFFFFF], moving };
  if (moving) { im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; }
  scene.add(im); _ims.push(im);
  return im;
}
// sy : écrasement vertical (palmiers : le fût du rail, ramené à la forêt, laissait des palmes minuscules).
function _put(im, x, y, z, ry, sc, col = rp(im.userData.cols), sy = 1) {
  if (im.count >= im.instanceMatrix.count) return -1;
  _d.position.set(x, y, z); _d.rotation.set(0, ry, 0, 'XYZ'); _d.scale.set(sc, sc * sy, sc); _d.updateMatrix();
  im.setMatrixAt(im.count, _d.matrix);
  im.setColorAt(im.count, _c.setHex(col));
  return im.count++;
}
const _disc = (cx, cz, r) => { const a = rand() * TAU, d = Math.sqrt(rand()) * r; return [cx + Math.cos(a) * d, cz + Math.sin(a) * d]; };

// Pas japonais (clairière et crête du circuit), qui luisent la nuit : du bord du cratère, à côté
// du dock, puis au hasard. Il contourne les clairières du sonar (y mener serait un indice), s'arrête
// quand il ne trouve plus de passage. Herbes hautes et fleurettes qui débordent dessus ; une fois sur
// deux, un tunnel de branches.
function _sentier(dock) {
  const STEP = 2.2, N = Math.round(rr(60, 95));
  // Départ hors du cratère, décalé du dock : droit dessus, sa clairière barrait le premier pas.
  let h = (dock ? Math.atan2(dock.x, dock.z) : rand() * TAU) + (rand() < 0.5 ? 0.8 : -0.8), x = Math.sin(h) * 11, z = Math.cos(h) * 11;
  const pts = [];
  for (let i = 0; i < N; i++) {
    h += (rand() - 0.5) * 0.35;
    let k = 0;
    for (; k < 13; k++) {
      const th = h + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.4;
      if (_free(x + Math.sin(th) * STEP, z + Math.cos(th) * STEP, 2.5)) { h = th; break; }
    }
    if (k === 13) break;
    x += Math.sin(h) * STEP; z += Math.cos(h) * STEP;
    pts.push({ x, z, h });
  }
  if (pts.length < 12) return;
  const stoneGeo = new THREE.CylinderGeometry(1, 1.12, 0.25, 9);
  _stoneMat = new THREE.MeshLambertMaterial({ emissive: 0x3A7A9A, emissiveIntensity: 0 });
  const stones = new THREE.InstancedMesh(stoneGeo, _stoneMat, pts.length);
  stones.receiveShadow = true; stones.count = 0; stones.userData = { cols: [0xFFFFFF] };
  scene.add(stones); _ims.push(stones);
  const tufts = _mesh('verge', pts.length * 3), fleurs = _mesh('vergef', pts.length);
  pts.forEach((p, i) => {
    const lat = (i % 2 ? 1 : -1) * 0.8 + (rand() - 0.5) * 0.4, r = rr(0.55, 0.8);
    const sx = p.x + Math.cos(p.h) * lat, sz = p.z - Math.sin(p.h) * lat;
    _d.position.set(sx, _H(sx, sz) - 0.04, sz); _d.rotation.set(0, rand() * 3, 0, 'XYZ'); _d.scale.set(r, 0.8, r * rr(0.8, 1.1)); _d.updateMatrix();
    stones.setMatrixAt(stones.count, _d.matrix);
    stones.setColorAt(stones.count++, _c.setHSL(0.1, 0.12, rr(0.62, 0.78)));
    for (let k = 0; k < 4; k++) {
      const l = (k % 2 ? 1 : -1) * rr(1.8, 3.2), tx = p.x + Math.cos(p.h) * l, tz = p.z - Math.sin(p.h) * l;
      _put(k < 3 ? tufts : fleurs, tx, _H(tx, tz) - 0.05, tz, rand() * TAU, rr(0.45, 0.8));
    }
    if (i % 2) _zone(p.x, p.z, 2.6);
  });
  if (pts.length > 30 && rand() < 0.5) {
    const s0 = Math.round(rr(8, pts.length - 20)), len = Math.round(rr(10, 16));
    const boughs = _mesh('boughs', len, { shadow: true }), foliage = _mesh('foliage', len, { shadow: true });
    for (let i = s0; i < s0 + len; i++) {
      const p = pts[i], y = _H(p.x, p.z) - 0.3, col = rp(foliage.userData.cols);
      _put(boughs, p.x, y, p.z, p.h, 0.42); _put(foliage, p.x, y, p.z, p.h, 0.42, col);
    }
  }
}

// Jungle « Douanier Rousseau » : massifs de feuilles géantes, bananiers, grands arbres à canopée,
// boutons fermés qui luisent dans le feuillage. Ils remplacent les arbres là où ils poussent.
function _jungle() {
  const massifs = [];
  for (let k = 0, n = Math.round(rr(2, 4)); k < n; k++) {
    const r = rr(10, 15), s = _spot(r * 0.6);
    if (s) { massifs.push({ ...s, r }); _zone(s.x, s.z, r); }
  }
  if (!massifs.length) return;
  const M = massifs.length;
  const trunks = _mesh('jtrunks', 8 * M, { shadow: true }), crowns = _mesh('jcrowns', 8 * M, { shadow: true });
  const plants = _mesh('jplants', 70 * M), bananas = _mesh('jbanana', 14 * M, { shadow: true }), buds = _mesh('jbuds', 10 * M);
  _budMat = buds.material;
  for (const m of massifs) {
    for (let i = 0, n = Math.round(rr(5, 8)); i < n; i++) {
      const [x, z] = _disc(m.x, m.z, m.r * 0.8), sc = rr(0.36, 0.5), ry = rand() * TAU, col = rp(crowns.userData.cols);
      if (_avoid(x, z, 2)) continue;
      const y = _H(x, z) - 0.3;
      _put(trunks, x, y, z, ry, sc); _put(crowns, x, y, z, ry, sc, col);
      addCircleCollider(x, z, 0.95 * sc + 0.1, y + 30 * sc, trunks);
    }
    for (let i = 0, n = Math.round(rr(45, 70)); i < n; i++) {
      const [x, z] = _disc(m.x, m.z, m.r), sc = rr(0.3, 0.6), ry = rand() * TAU;
      if (!_avoid(x, z, 1)) _put(plants, x, _H(x, z) - 0.2, z, ry, sc);
    }
    for (let i = 0, n = Math.round(rr(8, 14)); i < n; i++) {
      const [x, z] = _disc(m.x, m.z, m.r), sc = rr(0.5, 0.8), ry = rand() * TAU;
      if (!_avoid(x, z, 1)) _put(bananas, x, _H(x, z) - 0.2, z, ry, sc);
    }
    for (let i = 0, n = Math.round(rr(6, 10)); i < n; i++) {
      const [x, z] = _disc(m.x, m.z, m.r * 0.9), y = rr(0.8, 3.5), sc = rr(0.6, 1);
      if (!_avoid(x, z, 1)) _put(buds, x, _H(x, z) + y, z, 0, sc);
    }
  }
}

// Le bal des fleurs : des rondes de fleurs géantes, la tête vers le centre, qui sautent sur le
// temps et s'ouvrent sur la caisse claire (2 et 4), sur un tapis de fleurettes.
function _balDesFleurs() {
  const items = [], rondes = [];
  for (let k = 0, n = rand() < 0.5 ? 1 : 2; k < n; k++) {
    const R = rr(6, 9), s = _spot(R + 3);
    if (s) { rondes.push({ ...s, R }); _zone(s.x, s.z, R + 2.5); }
  }
  if (!rondes.length) return;
  const N = rondes.reduce((n, o) => n + Math.round(o.R * 1.3) + 1, 0);
  const stems = _mesh('bstems', N, { moving: true }), petals = _mesh('bpetals', N, { moving: true });
  const hearts = _mesh('bhearts', N, { moving: true }), tapis = _mesh('meadow', 60 * rondes.length);
  for (const o of rondes) {
    const n = Math.round(o.R * 1.3), a0 = rand() * TAU;
    for (let i = 0; i <= n; i++) {
      const centre = i === n, a = a0 + i / n * TAU;
      const x = centre ? o.x : o.x + Math.cos(a) * o.R, z = centre ? o.z : o.z + Math.sin(a) * o.R;
      const sc = centre ? 0.85 : rr(0.5, 0.72), ry = centre ? rand() * TAU : Math.atan2(o.x - x, o.z - z);
      const f = { x, y: _H(x, z) - 0.3, z, ry, sc, s: _put(stems, x, 0, z, ry, sc), p: _put(petals, x, 0, z, ry, sc), h: _put(hearts, x, 0, z, ry, sc) };
      items.push(f);
      addCircleCollider(x, z, 0.3 * sc + 0.1, f.y + 9 * sc, stems);
    }
    for (let i = 0; i < 60; i++) {
      const [x, z] = _disc(o.x, o.z, o.R + 1.5), sc = rr(1, 1.5), ry = rand() * TAU;
      _put(tapis, x, _H(x, z), z, ry, sc);
    }
  }
  _bal = { stems, petals, hearts, items };
}

// Allée des dionées : deux haies de dionées dont les mâchoires claquent sur les temps 2 et 4,
// sous des arches de lianes fleuries.
function _dionees() {
  let al = null;
  for (let t = 0; t < 60 && !al; t++) {
    const x0 = rr(-48, 48), z0 = rr(-48, 48), a = rand() * TAU, L = rr(26, 38);
    let ok = true;
    for (let d = 0; d <= L && ok; d += 4) ok = _free(x0 + Math.sin(a) * d, z0 + Math.cos(a) * d, 4);
    if (ok) al = { x0, z0, a, L };
  }
  if (!al) return;
  const { x0, z0, a, L } = al, K = 0.75, KA = 0.38, LAT = 3.6, SP = 2.6;
  const n = Math.floor(L / SP) + 1, na = Math.floor(L / (SP * 3)) + 1;
  const stems = _mesh('hstems', n * 2), top = _mesh('htop', n * 2, { moving: true }), bot = _mesh('hbot', n * 2, { moving: true });
  const arch = _mesh('varch', na, { moving: true }), archF = _mesh('varchf', na, { moving: true });
  const rx = Math.cos(a), rz = -Math.sin(a), jaws = [], arches = [];
  for (let i = 0; i < n; i++) {
    const cx = x0 + Math.sin(a) * i * SP, cz = z0 + Math.cos(a) * i * SP;
    for (const s of [-1, 1]) {
      const x = cx + rx * LAT * s, z = cz + rz * LAT * s, y = _H(x, z) - 0.1;
      _put(stems, x, y, z, rand() * TAU, K);
      jaws.push({ x, y: y + 3.2 * K, z, ry: a + (s > 0 ? Math.PI : 0), t: _put(top, x, 0, z, 0, K), b: _put(bot, x, 0, z, 0, K) });
    }
    if (i % 3 === 0) {
      const y = _H(cx, cz) - 0.3;
      arches.push({ x: cx, y, z: cz, a: _put(arch, cx, y, cz, a, KA), f: _put(archF, cx, y, cz, a, KA) });
    }
    if (i % 2 === 0) _zone(cx, cz, 5.5);
  }
  _traps = { top, bot, arch, archF, jaws, arches, a, K, KA };
}

// Palmeraie de la charmeuse (la nuit du circuit) : palmiers et grandes plantes bleu nuit, qui
// luisent quand le jour tombe.
function _palmeraie() {
  const groves = [];
  for (let k = 0, n = Math.round(rr(2, 3)); k < n; k++) {
    const r = rr(9, 13), s = _spot(r * 0.6);
    if (s) { groves.push({ ...s, r }); _zone(s.x, s.z, r); }
  }
  if (!groves.length) return;
  const palms = _mesh('ntrees', 8 * groves.length, { shadow: true, plain: true, cols: [0x3A6A3A, 0x2F5A34, 0x4A7A40] });
  const plants = _mesh('nplants', 35 * groves.length, { cols: [0x1E5A5A, 0x2A4A7A, 0x1E3A5A, 0x3A2A6A, 0x24604A] });
  for (const g of groves) {
    for (let i = 0, n = Math.round(rr(5, 8)); i < n; i++) {
      const [x, z] = _disc(g.x, g.z, g.r * 0.85), sc = rr(0.3, 0.42), ry = rand() * TAU, col = rp(palms.userData.cols);
      if (_avoid(x, z, 2)) continue;
      const y = _H(x, z) - 0.3;
      _put(palms, x, y, z, ry, sc * 1.8, col, 1 / 1.8);
      addCircleCollider(x, z, 0.6 * sc * 1.8 + 0.1, y + 24 * sc, palms);
    }
    for (let i = 0, n = Math.round(rr(20, 35)); i < n; i++) {
      const [x, z] = _disc(g.x, g.z, g.r), sc = rr(0.3, 0.55), ry = rand() * TAU;
      if (!_avoid(x, z, 1)) _put(plants, x, _H(x, z) - 0.2, z, ry, sc);
    }
  }
}

// Lucioles partout, à peine visibles le jour, presque seules à éclairer la nuit.
function _lucioles() {
  const N = 140, im = _mesh('flies', N, { moving: true }), items = [];
  for (let i = 0; i < N; i++) {
    const x = rr(-64, 64), z = rr(-64, 64), y = rr(0.6, 5), col = rp(im.userData.cols);
    if (isLite() && i % 2) continue;
    items.push({ x, y: _H(x, z) + y, z, i: _put(im, x, 0, z, 0, 1, col) });
  }
  _flies = { im, items };
}

// Prairie du circuit : tapis de fleurettes et herbes hautes sur toute la carte (sauf le cratère).
function _prairie(grass) {
  const N = 900, fleurs = _mesh('meadow', N), herbes = _mesh('verge', N, { cols: grass });
  for (let i = 0; i < N * 2; i++) {
    const x = rr(-68, 68), z = rr(-68, 68), sc = rr(0.45, 0.75), ry = rand() * TAU, im = i % 2 ? herbes : fleurs, col = rp(im.userData.cols);
    if ((isLite() && i % 4 > 1) || Math.hypot(x, z) < 8) continue;
    _put(im, x, _H(x, z) - (im === herbes ? 0.05 : 0.2), z, ry, sc * (im === herbes ? 1.4 : 1), col);
  }
}

// Pluie de pétales autour de la sonde (la descente du circuit) : une boîte qui la suit, comme la neige.
const FALL_BOX = 44, FALL_TOP = 16;
function _petales() {
  const N = 160, im = new THREE.InstancedMesh(petalGeometry().scale(0.7, 1, 1), floraMat(), N), items = [];
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0;
  im.userData = { cols: SHAPES.fpetals.cols, moving: true };
  scene.add(im); _ims.push(im);
  for (let i = 0; i < N; i++) {
    const it = { x: rr(0, FALL_BOX), z: rr(0, FALL_BOX), ph: rr(0, FALL_TOP), sp: rr(1.1, 2), sc: rr(0.35, 0.6), spin: rr(1, 2.2), i };
    const col = rp(im.userData.cols);
    if (isLite() && i % 2) continue;
    _put(im, 0, 0, 0, 0, 1, col);
    items.push(it);
  }
  _fall = { im, items };
}

// opts : H (relief de la forêt), avoid(x, z, marge) (clairières, cratère, dock), dock, grass (herbe du feuillage).
export function buildScenery({ H, avoid, dock, grass }) {
  disposeScenery();
  _H = H; _avoid = avoid;
  randStream('tableaux');
  const on = {};
  for (const k in PROBA) on[k] = rand() < PROBA[k];
  if (!Object.values(on).some(Boolean)) on[rp(Object.keys(PROBA))] = true;
  if (on.palmeraie) on.lucioles = true;
  // Le sentier d'abord : les autres tableaux le contournent.
  if (on.sentier)   { randStream('tableau-sentier');   _sentier(dock); }
  if (on.jungle)    { randStream('tableau-jungle');    _jungle(); }
  if (on.bal)       { randStream('tableau-bal');       _balDesFleurs(); }
  if (on.dionees)   { randStream('tableau-dionees');   _dionees(); }
  if (on.palmeraie) { randStream('tableau-palmeraie'); _palmeraie(); }
  if (on.lucioles)  { randStream('tableau-lucioles');  _lucioles(); }
  if (on.prairie)   { randStream('tableau-prairie');   _prairie(grass ?? undefined); }
  if (on.petales)   { randStream('tableau-petales');   _petales(); }
  for (const im of _ims) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    if (!im.userData.moving) im.computeBoundingSphere();
  }
}

// Flash du passé, mode ballons : la forêt n'existe pas.
export function setSceneryVisible(on) { for (const im of _ims) im.visible = on; }

export function updateScenery(dt, playerPos) {
  if (!_ims.length) return;
  _t += dt;
  const ph = dayTime / CYCLE;
  const night = Math.min(1, ph > 0.75 ? (ph - 0.75) / 0.08 : ph < 0.08 ? (0.08 - ph) / 0.08 : 0);
  setFloraGlow(night);
  if (_stoneMat) _stoneMat.emissiveIntensity = night * (0.7 + 0.6 * beatPulse);   // la nuit, elles battent la mesure
  if (_budMat) _budMat.opacity = 0.55 + 0.35 * beatPulse;
  // Comme setpieces.js : la caisse claire tombe sur les temps 2 et 4.
  const u2 = (((beatCount + beatPhase + 1) % 2) + 2) % 2 / 2;
  const snare = Math.pow(Math.max(0, 1 - 2 * u2), 2);
  const clap = u2 < 0.06 ? 0.06 : 0.06 + 0.62 * Math.min(1, (u2 - 0.06) / 0.45);

  if (_bal) {
    const { stems, petals, hearts } = _bal;
    for (const f of _bal.items) {
      _d.position.set(f.x, f.y + beatPulse * 1.2 * f.sc, f.z); _d.rotation.set(0, f.ry, 0, 'XYZ');
      _d.scale.setScalar(f.sc); _d.updateMatrix();
      stems.setMatrixAt(f.s, _d.matrix); hearts.setMatrixAt(f.h, _d.matrix);
      _d.scale.set(f.sc * (1 + 0.35 * snare), f.sc, f.sc * (1 + 0.35 * snare)); _d.updateMatrix();
      petals.setMatrixAt(f.p, _d.matrix);
    }
    stems.instanceMatrix.needsUpdate = petals.instanceMatrix.needsUpdate = hearts.instanceMatrix.needsUpdate = true;
  }
  if (_traps) {
    const { top, bot, arch, archF, K, KA, a } = _traps;
    for (const j of _traps.jaws) {
      _d.position.set(j.x, j.y, j.z); _d.scale.setScalar(K);
      _d.rotation.set(0, j.ry, clap, 'YZX'); _d.updateMatrix(); top.setMatrixAt(j.t, _d.matrix);
      _d.rotation.set(0, j.ry, -clap * 0.55, 'YZX'); _d.updateMatrix(); bot.setMatrixAt(j.b, _d.matrix);
    }
    const p = KA * (1 + 0.05 * beatPulse);
    for (const o of _traps.arches) {
      _d.position.set(o.x, o.y, o.z); _d.rotation.set(0, a, 0, 'XYZ');
      _d.scale.setScalar(p); _d.updateMatrix(); arch.setMatrixAt(o.a, _d.matrix);
      _d.scale.set(KA * (1 + 0.15 * snare), KA, KA * (1 + 0.15 * snare)); _d.updateMatrix(); archF.setMatrixAt(o.f, _d.matrix);
    }
    top.instanceMatrix.needsUpdate = bot.instanceMatrix.needsUpdate = arch.instanceMatrix.needsUpdate = archF.instanceMatrix.needsUpdate = true;
  }
  if (_flies) {
    _flies.im.material.opacity = 0.15 + 0.85 * night;
    for (const f of _flies.items) {
      _d.position.set(f.x + Math.sin(_t * 0.9 + f.i) * 0.8, f.y + Math.sin(_t * 1.7 + f.i * 2.1) * 0.6, f.z + Math.cos(_t * 0.7 + f.i * 1.3) * 0.8);
      _d.rotation.set(0, 0, 0, 'XYZ'); _d.scale.setScalar(1.2 * (1 + 0.5 * beatPulse)); _d.updateMatrix();
      _flies.im.setMatrixAt(f.i, _d.matrix);
    }
    _flies.im.instanceMatrix.needsUpdate = true;
  }
  if (_fall) {
    const wrap = v => v - FALL_BOX * Math.floor(v / FALL_BOX + 0.5);
    _fall.items.forEach((p, k) => {
      const x = playerPos.x + wrap(p.x + Math.sin(_t * 0.6 + p.i) * 1.5 - playerPos.x);
      const z = playerPos.z + wrap(p.z - playerPos.z);
      _d.position.set(x, _H(x, z) + FALL_TOP - ((_t * p.sp + p.ph) % FALL_TOP), z);
      _d.rotation.set(_t * p.spin + p.i, _t * p.spin * 0.7 + p.i * 2, 0, 'XYZ'); _d.scale.setScalar(p.sc); _d.updateMatrix();
      _fall.im.setMatrixAt(k, _d.matrix);
    });
    _fall.im.instanceMatrix.needsUpdate = true;
  }
}

export function disposeScenery() {
  for (const im of _ims) { scene.remove(im); im.geometry.dispose(); im.material.dispose(); }
  _unreg.forEach(u => u());
  _ims = []; _zones = []; _unreg = [];
  _bal = _traps = _flies = _fall = _stoneMat = _budMat = null;
  _H = _avoid = null; _t = 0;
  setFloraGlow(0);
}
