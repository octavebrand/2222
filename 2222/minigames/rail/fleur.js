// La fleur géante, boss de Forêt (planches du 03/11) : une fleur « Douanier Rousseau » de
// vegetation.js, haute comme une colline, plantée au centre du cercle que fait le rail
// (forestRoute.js, forestSite) : un lieu, pas un objet qui suit la sonde. Bouton fermé à
// l'horizon au coucher du soleil, qui luit dans la nuit ; au lever du soleil elle s'ouvre, et
// pendant que le rail en fait le tour on arrache ses trois couronnes de l'extérieur vers le
// centre (chacune lâche un anneau de pollen) ; reste le pistil et ses étamines, survolés en
// spirale ; il explose en pluie de pétales sur le repère `explode`, abattu ou non. Avant d'exploser, elle
// gonfle et tremble SWELL_BEATS temps (04/11 : « ah ok, c'est déjà fini ») : abattue, elle éclate sur le
// temps qui suit ; sinon le gonflement part assez tôt pour qu'elle éclate sur le repère.
//
// Partition : liste `fleur` du fichier de cues, { bar, beat?, phase?, fire?, explode? } ; le premier repère la fait apparaître.
//   phase — 'crowns' (couronnes : elle s'ouvre) | 'pistil' : ce qu'on peut abattre jusqu'au repère suivant
//   fire  — une salve de graines tous les `fire` temps pendant la phase
//   rings — attaque à esquiver, sur le modèle des anneaux du Cœur de la station (retour du 04/11 : le mur de
//           pétales à brèche haut/bas/gauche/droite était injouable). Une liste de rangées pointillées, chacune
//           la liste de ses trous (-2…2, de gauche à droite, SLOT_W u d'écart) : la 1re croise la sonde
//           RING_LEAD temps après le repère, les suivantes tous les RING_GAP temps ; on se glisse dans un trou
//           (ZQSD, latéral seulement : les tirets couvrent toute la hauteur) ou on fait un tonneau. D'une
//           rangée à l'autre les trous se décalent : on se déplace entre deux passages. Pendant l'attaque,
//           rien à abattre : ennemis et graines en vol fanent au repère, la fleur ne se verrouille plus et ne
//           tire plus (« les deux en même temps, c'est impossible »). La caméra revient derrière la sonde
//           (fleurDodgeView) : les trous se lisent de face, quel que soit le plan du combat.
// Ce qu'on lui a arraché dépend de la partie ; tout repousse après un saut dans le morceau.
import * as THREE from 'three';
import { scene } from '../../world.js';
import { fireBolt, burst, enemyBolts } from '../railshooter/shots.js';
import { flashJudge } from '../railshooter/lockon.js';
import { playTone } from '../../audio/sfx.js';
import { RAIL } from '../../dialogues.js';
import { floraMat, petalGeometry, petalMatrix, floraBurst } from './flora.js';
import { spawnFoes, foes } from './foes.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CROWNS     = [[9, 2.5, 1.55, 0.3], [7, 1.85, 1.15, 0.66], [6, 1.25, 0.8, 1.02]];   // pétales, longueur, largeur, ouverture
const BUD_CUP    = [1.36, 1.42, 1.48];
const BASE       = new THREE.Color(0xFF2277);
const CROWN_COL  = [0, 0.3, 0.55].map(k => BASE.clone().lerp(new THREE.Color(0xFFFFFF), k).getHex());
const COL_HEART = 0xFFE27A, COL_STAMEN = 0xFFF4C8, COL_STEM = 0x2F6A24, COL_LEAF = 0x3A8A2C, COL_SEED = 0xFFF4C8;
const STAMEN_N   = 10;
const CROWN_HULL = 8, STAMEN_HULL = 1, HEART_HULL = 12;
const OPEN_BEATS = 1.5;    // elle s'ouvre en un temps et demi, sur le drop
const SEED_SPEED = 40;   // elle tire de loin (le rayon du cercle) : 5 s de vol
const UP = new THREE.Vector3(0, 1, 0), WHITE = new THREE.Color(0xFFFFFF);
const STEM = 6;   // la tige descend de STEM sous la tête (repère de la fleur)
const RIDE = 1.2;   // hauteur de la sonde au-dessus du rail (rail/index.js, RIDE_H)
const RING_LEAD = 4, RING_GAP = 2, RING_AHEAD = 90;   // temps ; u (là où une rangée apparaît)
// Tirets de -SLOT_N à SLOT_N (les bords restent fermés : la sonde ne va pas au-delà de ±6) ; HOLE : écart
// toléré entre la sonde et le milieu d'un trou. Un trou change de place en 1 s au plus de 6 u (2 tirets).
const SLOT_W = 3, SLOT_N = 3, HOLE = 1.25, DASH_W = 2.4, DASH_H = [-1.2, 7], DASH_MAX = 48;
// Un tiret = une guirlande de pétales qui pend d'une liane, comme le rideau du drop (setpieces.js) mais serrée : elle doit se lire pleine.
const GARLAND_COLS = [0xFF4F9A, 0xFF77BB, 0xFFFFFF, 0xFF2277, 0xFFCC22, 0xFF94BE];
// Explosion : des milliers de pétales, qui partent de la tête et retombent en tourbillonnant.
const BURST_N = 2400, BURST_LIFE = 9, BURST_DRAG = 0.8, BURST_FALL = 4;
const BURST_COL = [...CROWN_COL, 0xFF94BE, 0xFF5A9E, COL_HEART];
const SWELL_BEATS = 4, SWELL_GROW = 1.1, SWELL_SHAKE = 0.12;   // temps ; taille en plus ; tremblement (× échelle)
// Graines par salve : une de plus à chaque couronne tombée ; deux pour le pistil.
const FAN = [[0], [-3, 3], [-3, 0, 3]], FAN_PISTIL = [-2, 2];

let _petals = null, _balls = null, _stem = null, _scale = 1;
let _burst = null, _burstT = -1, _dash = null, _path = null, _attacks = [];
const _bp = [];   // pétales de l'explosion : départ, vitesse, axe et vitesse de rotation, taille
let _lastT = 0;   // temps du morceau à la dernière image (les anneaux de pollen partent de là)
let _swellT = Infinity, _boomT = Infinity, _grid0 = 0, _puff = -1;
let _keys = [], _beatLen = 0.5, _explodeT = Infinity, _openT = Infinity, _exploded = false, _fired = -1, _crownIdx = 0;
const _pos = new THREE.Vector3(), _vel = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qf = new THREE.Quaternion(), _s = new THREE.Vector3(), _col = new THREE.Color();
const _M = new THREE.Matrix4(), _H = new THREE.Matrix4(), _L = new THREE.Matrix4(), _W = new THREE.Matrix4();

export const fleurTargets = [];
let _crownT = [], _stamenT = [], _heart = null;

const _ease = u => u * u * (3 - 2 * u);

function _target(hull, value, col) {
  const t = { kind: 'opp', alive: false, pos: new THREE.Vector3(), col, hull, hull0: hull, value };
  t.onKill = () => _killed(t);
  fleurTargets.push(t);
  return t;
}

// site : { pos (pied de la fleur), scale }.
export function initFleur(path, cues, toT, beatLen, site) {
  disposeFleur();
  _beatLen = beatLen; _scale = site.scale; _path = path; _grid0 = toT(1);
  _pos.copy(site.pos).setY(site.pos.y + STEM * site.scale);
  _keys = (cues ?? []).filter(c => !c.rings).map(c => ({ ...c, t: toT(c.bar, c.beat) })).sort((x, y) => x.t - y.t);
  _attacks = (cues ?? []).filter(c => c.rings?.length).map(c => {
    const t = toT(c.bar, c.beat);
    const rows = c.rings.map((holes, i) => ({ holes, tc: t + (RING_LEAD + i * RING_GAP) * beatLen, shown: false, done: false }));
    return { t, rows, end: rows.at(-1).tc + 0.5 * beatLen, wiped: false };
  });
  _keys.forEach((k, i) => { k.end = _keys[i + 1]?.t ?? Infinity; });
  _explodeT = _keys.find(k => k.explode)?.t ?? Infinity;
  _openT    = _keys.find(k => k.phase === 'crowns')?.t ?? Infinity;
  const make = (geo, n) => {
    const im = new THREE.InstancedMesh(geo, floraMat(), n);
    im.material.fog = false;   // on la voit de la crête, à plus d'un kilomètre
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.setColorAt(0, _col.setHex(0xFFFFFF));
    scene.add(im);
    return im;
  };
  _petals = make(petalGeometry(), CROWNS.reduce((n, c) => n + c[0], 0) + 2);
  _balls  = make(new THREE.IcosahedronGeometry(1, 1), 1 + STAMEN_N);
  _stem   = make(new THREE.CylinderGeometry(0.2, 0.32, 6, 10), 1);
  _burst  = make(petalGeometry(), BURST_N);
  _burst.count = 0;
  _dash = new THREE.InstancedMesh(_garland(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), DASH_MAX);
  _dash.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _dash.frustumCulled = false;
  _dash.setColorAt(0, _col.setHex(0xFFFFFF));
  _dash.count = 0;
  scene.add(_dash);
  for (let i = 0; i < BURST_N; i++) _bp.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), ax: new THREE.Vector3(), w: 0, s: 1 });
  _crownT  = CROWN_COL.map(c => _target(CROWN_HULL, 300, c));
  _stamenT = Array.from({ length: STAMEN_N }, () => _target(STAMEN_HULL, 30, COL_STAMEN));
  _heart   = _target(HEART_HULL, 1000, COL_HEART);
  resetFleur();
}

// Après un saut dans le morceau : tout ce qu'on lui avait arraché repousse.
export function resetFleur() {
  _exploded = false; _fired = -1; _crownIdx = 0; _burstT = -1; _swellT = _boomT = Infinity; _puff = -1;
  for (const a of _attacks) { a.wiped = false; for (const r of a.rows) r.shown = r.done = false; }
  if (_burst) _burst.count = 0;
  for (const t of fleurTargets) { t.alive = false; t.dead = false; t.hull = t.hull0; }
  for (const im of [_petals, _balls, _stem]) if (im) im.visible = true;
}

// Guirlande d'un tiret, origine en haut (la liane, large d'un tiret à l'autre), vers -Y, face à +Z.
function _garland() {
  const parts = [], c = new THREE.Color(), h = DASH_H[1] - DASH_H[0];
  const paint = (g, hex) => {
    c.setHex(hex);
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  };
  parts.push(paint(new THREE.CylinderGeometry(0.16, 0.16, SLOT_W, 5).rotateZ(Math.PI / 2).toNonIndexed(), 0x2F6A24));
  for (let x = -DASH_W / 2 + 0.4, k = 0; x < DASH_W / 2; x += 0.8) {
    for (let y = -0.3 - (k % 2) * 0.3; y > -h; y -= 0.6, k++) {
      const j = Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1;
      parts.push(paint(petalGeometry().scale(0.75 + j * 0.3, 0.9 + j * 0.3, 1).rotateZ(Math.PI + (j - 0.5) * 0.9)
        .translate(x + (j - 0.5) * 0.2, y, (j - 0.5) * 0.4).toNonIndexed(), GARLAND_COLS[k % GARLAND_COLS.length]));
    }
  }
  return mergeGeometries(parts);
}

function _phase(t) {
  let k = null;
  for (const x of _keys) if (x.t <= t) k = x;
  return k && k.phase && t < k.end ? k : null;
}

// Retourne true si un mur a touché la sonde cette image.
export function updateFleur(dt, t, dist, playerPos, playerVel, beat) {
  if (!_petals) return false;
  _lastT = t;
  if (!_exploded && _boomT === Infinity && t >= _explodeT - SWELL_BEATS * _beatLen) _swell(t, _explodeT);
  if (t >= _boomT && !_exploded) _explode();
  _updateBurst(t);
  const atk = _attacks.find(a => t >= a.t && t < a.end);
  if (atk && !atk.wiped) { atk.wiped = true; _clearField(); }
  const hit = _exploded ? (_dash.count = 0, false) : _updateRings(t, dist, playerPos, beat);
  if (_exploded || t < (_keys[0]?.t ?? 0)) {
    for (const x of fleurTargets) x.alive = false;
    for (const im of [_petals, _balls, _stem]) im.visible = false;
    return hit;
  }
  const sc = _scale;

  const ph = _phase(t);
  const open = _ease(Math.min(1, Math.max(0, (t - _openT) / (OPEN_BEATS * _beatLen))));
  const pistil = _keys.some(x => x.phase === 'pistil' && x.t <= t);
  while (_crownIdx < _crownT.length && _crownT[_crownIdx].dead) _crownIdx++;
  // Fermée, elle palpite sur le temps et se tient droite ; ouverte, elle se tourne vers la sonde.
  _qf.setFromUnitVectors(UP, _b.copy(playerPos).sub(_pos).normalize());
  _q.identity().slerp(_qf, 0.15 + 0.7 * open);
  // Le gonflement : elle enfle de plus en plus vite, tremble, blanchit et perd des pétales sur chaque temps.
  const sw = t >= _swellT ? Math.min(1, (t - _swellT) / (_boomT - _swellT)) : 0, swe = sw * sw;
  const hot = 0.7 * swe;
  _c.copy(_pos);
  if (sw > 0) {
    _c.x += Math.sin(t * 47) * SWELL_SHAKE * sc * swe;
    _c.y += Math.sin(t * 53 + 1) * SWELL_SHAKE * sc * swe;
    _c.z += Math.sin(t * 61 + 2) * SWELL_SHAKE * sc * swe;
    const k = Math.floor((t - _swellT) / _beatLen);
    if (k !== _puff) {
      _puff = k;
      floraBurst(_pos, [0xFF94BE, 0xFF5A9E, COL_HEART, 0xFFFFFF], { n: 30 + 30 * sw, speed: 8 + 10 * sw, size: 1.8 });
      playTone(196 * 2 ** (k * 4 / 12), { dur: 0.35, vol: 0.1 + 0.03 * k, type: 'triangle', cutoff: 2400 });   // monte d'une tierce par temps
    }
  }
  _M.compose(_c, _q, _s.setScalar(sc * (1 + SWELL_GROW * swe) * (1 + beat * (open ? 0.03 + 0.12 * sw : 0.06))));

  let n = 0;
  CROWNS.forEach(([cnt, len, wid, cup], c) => {
    if (_crownT[c].dead || pistil) return;
    const hot = _crownT[c].alive && _crownT[c].hull < _crownT[c].hull0 ? 0.25 : 0;
    _col.setHex(CROWN_COL[c]).lerp(WHITE, hot);
    for (let p = 0; p < cnt; p++) {
      _petals.setMatrixAt(n, _W.multiplyMatrices(_M, petalMatrix(_L, (p + c * 0.5) / cnt * Math.PI * 2, BUD_CUP[c] + (cup - BUD_CUP[c]) * open, len, wid, c * 0.04)));
      _petals.setColorAt(n++, _col);
    }
  });
  // Tige et feuilles : dans le repère droit de la fleur (elles ne suivent pas la tête) ; elles restent
  // quand les couronnes sont tombées : la fleur est un lieu.
  _H.compose(_pos, _q.identity(), _s.setScalar(sc));
  for (const [a, cup, len, wid, y] of [[0.5, 0.4, 2.4, 1.3, -2.6], [0.5 + Math.PI, 0.5, 2.0, 1.1, -3.8]]) {
    _petals.setMatrixAt(n, _W.multiplyMatrices(_H, petalMatrix(_L, a, cup, len, wid, y)));
    _petals.setColorAt(n++, _col.setHex(COL_LEAF).lerp(WHITE, hot * 0.5));
  }
  _stem.setMatrixAt(0, _W.multiplyMatrices(_H, _L.makeTranslation(0, -STEM / 2, 0)));
  _stem.setColorAt(0, _col.setHex(COL_STEM));
  _petals.count = n;

  // Cœur et étamines : au repos sur le cœur, en orbite rapide une fois le pistil à nu.
  const hs = 1 + (pistil ? 0.12 : 0.04) * beat;
  _balls.setMatrixAt(0, _W.multiplyMatrices(_M, _L.makeScale(0.62 * hs, 0.38 * hs, 0.62 * hs).setPosition(0, 0.15, 0)));
  _balls.setColorAt(0, _col.setHex(COL_HEART).lerp(WHITE, hot));
  let m = 1;
  _stamenT.forEach((st, j) => {
    const a = j / STAMEN_N * Math.PI * 2 + (pistil ? t * (1.4 + 4 * swe) : 0), r = pistil ? 1.0 + 0.15 * beat + 0.5 * swe : 0.75;
    _L.makeScale(0.09, 0.09, 0.09).setPosition(Math.cos(a) * r, 0.42 + (pistil ? Math.sin(t * 3 + j) * 0.15 : 0), Math.sin(a) * r);
    _W.multiplyMatrices(_M, _L);
    st.pos.setFromMatrixPosition(_W);
    st.alive = pistil && ph?.phase === 'pistil' && !st.dead && !sw;
    if (st.dead) return;
    _balls.setMatrixAt(m, _W);
    _balls.setColorAt(m++, _col.setHex(COL_STAMEN).lerp(WHITE, hot));
  });
  _balls.count = m;
  for (const im of [_petals, _balls, _stem]) {
    im.instanceMatrix.needsUpdate = true;
    im.instanceColor.needsUpdate = true;
  }
  _petals.visible = _balls.visible = _stem.visible = true;

  // Une seule couronne à la fois, de l'extérieur vers le centre ; le cœur ensuite.
  const center = _a.set(0, 0.2, 0).applyMatrix4(_M);
  _crownT.forEach((c, j) => { c.pos.copy(center); c.alive = ph?.phase === 'crowns' && open > 0.8 && j === _crownIdx && !c.dead; });
  _heart.pos.copy(center);
  _heart.alive = ph?.phase === 'pistil' && !_heart.dead;

  if (atk || sw) for (const x of fleurTargets) x.alive = false;
  else if (ph?.fire) _fire(ph, t, center, playerPos, playerVel);
  return hit;
}

// Part de la caméra ramenée derrière la sonde (0 → 1) : monte au repère de l'attaque, tient jusqu'à la
// dernière rangée, retombe.
export function fleurDodgeView(t) {
  let k = 0;
  for (const a of _attacks) {
    const u = (t - a.t) / _beatLen, e = (a.end - a.t) / _beatLen;
    if (u < 0 || u > e + 1.2) continue;
    k = Math.max(k, _ease(Math.min(1, u / 0.75, (e + 1.2 - u) / 1.2)));
  }
  return k;
}

// Au repère d'une attaque : ce qui reste à abattre fane, les graines en vol aussi.
function _clearField() {
  for (const f of foes) {
    if (f.alive) floraBurst(f.pos, [f.col, 0xFFFFFF], { n: 12, speed: 6 });
    f.alive = f.pend = false;
  }
  for (const b of enemyBolts) if (b.alive) { burst(b.pos, b.col, 8, 8); b.alive = false; }
  flashJudge(RAIL.rings, '#FF8FC0');
}

const _wp = new THREE.Vector3(), _wr = new THREE.Vector3(), _wt = new THREE.Vector3(), _d = new THREE.Vector3();
// Retourne true si une rangée a touché la sonde cette image.
function _updateRings(t, dist, playerPos, beat) {
  let n = 0, hit = false;
  for (const a of _attacks) {
    if (t < a.t || t > a.end + _beatLen) continue;
    for (const r of a.rows) {
      const u = (r.tc - t) / (RING_LEAD * _beatLen);   // 1 : elle apparaît, 0 : elle croise la sonde
      if (u > 1 || u < -0.15) continue;
      if (!r.shown) { r.shown = true; playTone(330, { dur: 0.35, vol: 0.1, type: 'triangle', to: 160, cutoff: 1200 }); }
      if (u <= 0 && !r.done) {
        r.done = true;
        const { pos, right } = _path.getAt(dist);
        const x = _d.copy(playerPos).sub(pos).dot(right);
        if (!r.holes.some(h => Math.abs(x - h * SLOT_W) < HOLE)) hit = true;
      }
      const g = _path.getAt(dist + RING_AHEAD * u);
      _wp.copy(g.pos); _wr.copy(g.right); _wt.copy(g.tan).negate();
      _M.makeBasis(_wr, UP, _wt);
      const pop = _ease(Math.min(1, (1 - u) * RING_LEAD * 2));   // éclot en un demi-temps
      _col.setScalar(0.75 + 0.25 * beat);
      for (let k = -SLOT_N; k <= SLOT_N && n < DASH_MAX; k++) {
        if (r.holes.includes(k)) continue;
        _L.makeScale(1, pop, 1);   // elle se déroule depuis la liane
        _W.multiplyMatrices(_M, _L).setPosition(_a.copy(_wp).addScaledVector(_wr, k * SLOT_W).setY(_wp.y + RIDE + DASH_H[1]));
        _dash.setMatrixAt(n, _W);
        _dash.setColorAt(n++, _col);
      }
    }
  }
  _dash.count = n;
  if (n) { _dash.instanceMatrix.needsUpdate = true; _dash.instanceColor.needsUpdate = true; }
  return hit;
}

function _fire(ph, t, from, playerPos, playerVel) {
  const n = Math.floor((t - ph.t) / (ph.fire * _beatLen));
  if (n === _fired || t - ph.t < 2 * _beatLen) return;
  _fired = n;
  if (ph.phase === 'crowns' && !_crownT[_crownIdx]?.alive) return;
  if (ph.phase === 'pistil' && !_heart.alive) return;
  // En éventail, de côté par rapport à la ligne fleur → sonde.
  const side = _b.copy(playerPos).sub(from).cross(UP).normalize();
  for (const d of ph.phase === 'crowns' ? FAN[Math.min(2, _crownIdx)] : FAN_PISTIL)
    fireBolt(from, _c.copy(playerPos).addScaledVector(side, d), playerVel, COL_SEED, _vel, false, SEED_SPEED);
}

// onKill des cibles (combat.js) : une couronne qui tombe, une étamine, le cœur.
function _killed(tgt) {
  tgt.dead = true;
  const j = _crownT.indexOf(tgt);
  if (j >= 0) {
    floraBurst(tgt.pos, [CROWN_COL[j], CROWN_COL[j], COL_HEART], { n: 70, speed: 10, size: 1.8 });
    playTone(90, { dur: 0.6, vol: 0.18, type: 'sawtooth', to: 30, cutoff: 900 });
    // Chaque couronne tombée lâche un anneau de pollen, à abattre pour la chaîne.
    spawnFoes({ form: 'ring', kind: 'pollen', n: 6, meet: 6, h: 6, from: 'left' }, _lastT, _lastT);   // du côté de la fleur
    return;
  }
  // Le cœur abattu : elle éclate sur le temps qui suit le gonflement, au plus tard sur le repère.
  if (tgt === _heart && _boomT === Infinity)
    _swell(_lastT, Math.min(_explodeT, _grid0 + Math.ceil((_lastT + SWELL_BEATS * _beatLen - _grid0) / _beatLen) * _beatLen));
}

function _swell(t, at) {
  _swellT = t; _boomT = at;
  for (const x of fleurTargets) x.alive = false;
}

function _explode() {
  if (_exploded) return;
  _exploded = true;
  for (const x of fleurTargets) x.alive = false;
  _burstT = _lastT;
  for (let i = 0; i < BURST_N; i++) {
    const b = _bp[i], sp = 15 + Math.random() * 60;
    b.v.set(Math.random() - 0.5, Math.random() - 0.35, Math.random() - 0.5).normalize().multiplyScalar(sp);
    b.p.copy(_pos).addScaledVector(b.v, Math.random() * 0.25);
    b.ax.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    b.w = 2 + Math.random() * 7; b.s = 1.2 + Math.random() * 2.4;
    _burst.setColorAt(i, _col.setHex(BURST_COL[i % BURST_COL.length]));
  }
  _burst.instanceColor.needsUpdate = true;
  _burst.count = BURST_N;
  playTone(60, { dur: 1.4, vol: 0.22, type: 'sawtooth', to: 20, cutoff: 700 });
}

// Position de chaque pétale en fonction de son âge seulement (freinés par l'air, puis ils planent).
function _updateBurst(t) {
  if (_burstT < 0) return;
  const age = t - _burstT;
  if (age < 0 || age > BURST_LIFE) { _burst.count = 0; _burstT = -1; return; }
  const k = (1 - Math.exp(-BURST_DRAG * age)) / BURST_DRAG, fade = Math.min(1, (BURST_LIFE - age) / 1.5);
  for (let i = 0; i < BURST_N; i++) {
    const b = _bp[i];
    _a.copy(b.p).addScaledVector(b.v, k);
    _a.y -= BURST_FALL * age;
    _a.x += Math.sin(age * 1.7 + i) * 2; _a.z += Math.cos(age * 1.3 + i * 0.7) * 2;
    _q.setFromAxisAngle(b.ax, b.w * age);
    _burst.setMatrixAt(i, _W.compose(_a, _q, _s.setScalar(b.s * fade)));
  }
  _burst.instanceMatrix.needsUpdate = true;
}

export function disposeFleur() {
  for (const im of [_petals, _balls, _stem, _burst, _dash]) {
    if (!im) continue;
    scene.remove(im);
    im.geometry.dispose(); im.material.dispose();
  }
  _petals = _balls = _stem = _burst = _dash = null; _path = null; _attacks = []; _bp.length = 0; _burstT = -1;
  fleurTargets.length = 0; _crownT = []; _stamenT = []; _heart = null;
}
