// La Méduse, boss de l'Océan (planche du 05/11) : la méduse qu'Ernst Haeckel a baptisée du nom de sa femme,
// Desmonema annasethe (Kunstformen der Natur, 1904) : une ombrelle à lobes, quatre bras en rubans, de longs
// filaments. Posée au fond de la fosse, au centre du cercle que fait le rail (oceanRoute.js, oceanSite) :
// un lieu, pas un objet qui suit la sonde. Une lueur au fond du noir pendant la chute (m.59), qui grandit ; sur le
// drop 2 ses huit lobes s'allument un à un pendant que le rail en fait le tour en montant ; au-dessus de
// l'ombrelle, ses quatre gonades en trèfle (comme celles des méduses lunes) ; elle gonfle sur quatre temps
// et éclate en plancton lumineux sur le repère `explode`, abattue ou non, et ce plancton éclaire la remontée.
//
// Partition : liste `meduse` du fichier de cues, { bar, beat?, phase?, fire?, rings?, explode? } ; le premier repère l'allume.
//   phase — 'lobes' | 'heart' : ce qu'on peut abattre jusqu'au repère suivant
//   fire  — une salve tous les `fire` temps pendant la phase
//   rings — rideaux de filaments à esquiver, même règle que les anneaux de la fleur géante (fleur.js) :
//           rangées pointillées, chacune la liste de ses trous (-2…2) ; la 1re croise la sonde RING_LEAD
//           temps après le repère, les suivantes tous les RING_GAP temps. Pendant le rideau, rien à abattre,
//           et la caméra revient derrière la sonde (meduseDodgeView).
// Ce qu'on lui a arraché dépend de la partie ; tout repousse après un saut dans le morceau.
//
// La poursuite (planche du 08/11, https://claude.ai/artifact/GtTrZGhAiPXc9eSrxqdM42) : au drop 1, bien avant le
// combat, elle entre derrière la sonde par la façade des vestiges (ruins.js) et la suit dans la nef. On ne l'abat
// pas : elle lance des boules de lumière, on les esquive. Elle éclaire autour d'elle (une PointLight rose) et elle est
// prise dans le brouillard, comme le décor. Mêmes cues :
//   chase — 'in' (elle entre), 'grow' (elle grandit et monte), 'off' (elle décroche), 'out' (elle disparaît)
//   shot  — une boule vers un point au hasard de la zone où se déplace la sonde, qui arrive FLY temps plus tard : il
//           faut lire chaque boule (viser la sonde se déjouait en tournant en rond, retour du 08/11). La difficulté
//           vient de la cadence, pas du nombre de boules à la fois. Hasard fixé : mêmes points à chaque partie.
import * as THREE from 'three';
import { scene } from '../../world.js';
import { fireBolt, burst, enemyBolts } from '../railshooter/shots.js';
import { flashJudge } from '../railshooter/lockon.js';
import { playTone } from '../../audio/sfx.js';
import { RAIL } from '../../dialogues.js';
import { petalGeometry, petalMatrix, floraBurst } from './flora.js';
import { spawnFoes, foes } from './foes.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0), WHITE = new THREE.Color(0xFFFFFF);
const BELL_H = 0.62;                     // repère de la méduse : ombrelle de rayon 1, aplatie
const LOBES = 8, SCALLOPS = 24;          // lobes (les cibles) et festons du bord
const LOBE_HULL = 4, GONAD_HULL = 5;
const FIL_N = 32, FIL_SEG = 20, FIL_LEN = 3.1;    // filaments, en rayons d'ombrelle
const COL_BELL = 0xFF6FA8, COL_RIM = 0xFFB0D0, COL_LOBE = 0xFFE0EC, COL_GONAD = 0xFFF4C8, COL_SHOT = 0xFFB8E0;
const ARM_COLS = [0xFF8FB8, 0xFFB070, 0xFF8FB8, 0xFFB070];
const SEED_SPEED = 38;
// Elle nage à son rythme, pas sur le temps (retour du 08/11 : « qu'elle ne danse pas ») : une contraction vive toutes
// les SWIM_T s, puis l'ombrelle se relâche lentement ; sa lueur suit.
const SWIM_T = 1.7, SWIM_IN = 0.22;
const GLOW_RISE = 16;                    // temps : la lueur grandit pendant la chute, du premier repère au bas de la fosse
const RIDE = 1.2;                        // hauteur de la sonde au-dessus du rail (rail/index.js, RIDE_H)
const RING_LEAD = 4, RING_GAP = 2, RING_AHEAD = 90;
const SLOT_W = 3, SLOT_N = 3, HOLE = 1.25, DASH_W = 2.4, DASH_H = [-1.2, 7], DASH_MAX = 48;
const DASH_COLS = [0xFFC8A0, 0xFF8FB8, 0xFFE0EC, 0xFFB070];
// Explosion : du plancton lumineux qui part de l'ombrelle, freine, puis dérive lentement vers le haut.
const BURST_N = 2200, BURST_LIFE = 16, BURST_DRAG = 0.7, BURST_RISE = 2.2;
const BURST_COL = [0xFF6FA8, 0xFFB0D0, 0x7CFFE0, 0xFFD27A, 0xC8A0FF, 0xFFFFFF];
const SWELL_BEATS = 4, SWELL_GROW = 0.35, SWELL_SHAKE = 0.05;
const FAN = [-3, 3], FAN_HEART = [-3, 0, 3];
const CH_FOLLOW = 28, CH_ENTER = 30, CH_BACK = 4, CH_DROP = 120;   // u derrière la sonde ; de plus en entrant, en grandissant, au break
const CH_ENTER_B = 4.4, CH_GROW_B = 4, CH_DROP_B = 13.2, CH_FADE_B = 3;   // temps
const CH_H = 8, CH_RISE = 6, CH_S = 7, CH_GROW = 3, CH_TILT = 0.35, CH_SWAY = 3;
const FLY = 2, HIT_R = 1.6, ORB_N = 16, AIM_X = 6, AIM_Y = 4.5;   // zone de la sonde (rail/index.js, OFF_X, OFF_Y)

let _group = null, _bellMat = null, _rim = null, _gonads = null, _fil = null, _arms = [], _halo = null;
let _burst = null, _burstT = -1, _dash = null, _path = null, _attacks = [];
const _bp = [];
let _lastT = 0, _swellT = Infinity, _boomT = Infinity, _grid0 = 0, _puff = -1;
let _chase = null, _shots = [], _chasing = false, _scale = 1, _light = null, _orbs = null, _orbGlow = null;
let _keys = [], _beatLen = 0.5, _explodeT = Infinity, _startT = Infinity, _exploded = false, _fired = -1, _lobeIdx = 0;
const _gU = { value: 0 };   // lueur propre de la Méduse (fog: false : elle se voit du fond du noir)
const _base = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _col = new THREE.Color();
const _FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);   // tore couché
const _M = new THREE.Matrix4(), _L = new THREE.Matrix4(), _W = new THREE.Matrix4();

export const meduseTargets = [];
let _lobeT = [], _gonadT = [];

const _ease = u => u * u * (3 - 2 * u);

function _glowMat(extra = {}) {
  const m = new THREE.MeshLambertMaterial({ flatShading: true, side: THREE.DoubleSide, fog: false, ...extra });
  m.onBeforeCompile = sh => {
    sh.uniforms.uGlowM = _gU;
    sh.fragmentShader = 'uniform float uGlowM;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * uGlowM;');
  };
  return m;
}

function _target(hull, value, col) {
  const t = { kind: 'opp', alive: false, pos: new THREE.Vector3(), col, hull, hull0: hull, value };
  t.onKill = () => _killed(t);
  meduseTargets.push(t);
  return t;
}

// Bras en ruban : un tube qui descend en spirale lâche sous l'ombrelle.
function _armGeo(k) {
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const u = i / 14, a = k / 4 * TAU + u * 2.2;
    pts.push(new THREE.Vector3(Math.cos(a) * (0.12 + u * 0.32), -u * 2.3, Math.sin(a) * (0.12 + u * 0.32)));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.07, 6).scale(1.6, 1, 1);
}

// site : { pos (centre de l'ombrelle), scale }.
export function initMeduse(path, cues, toT, beatLen, site) {
  disposeMeduse();
  _beatLen = beatLen; _path = path; _grid0 = toT(1);
  _base.copy(site.pos);
  _keys = (cues ?? []).filter(c => !c.rings && !c.chase && !c.shot).map(c => ({ ...c, t: toT(c.bar, c.beat) })).sort((x, y) => x.t - y.t);
  _attacks = (cues ?? []).filter(c => c.rings?.length).map(c => {
    const t = toT(c.bar, c.beat);
    const rows = c.rings.map((holes, i) => ({ holes, tc: t + (RING_LEAD + i * RING_GAP) * beatLen, shown: false, done: false }));
    return { t, rows, end: rows.at(-1).tc + 0.5 * beatLen, wiped: false };
  });
  _keys.forEach((k, i) => { k.end = _keys[i + 1]?.t ?? Infinity; });
  _explodeT = _keys.find(k => k.explode)?.t ?? Infinity;
  _startT   = _keys[0]?.t ?? Infinity;
  const ck = Object.fromEntries((cues ?? []).filter(c => c.chase).map(c => [c.chase, toT(c.bar, c.beat)]));
  _chase = ck.in !== undefined ? ck : null;
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  _shots = (cues ?? []).filter(c => c.shot).map(c => ({ t: toT(c.bar, c.beat), aim: new THREE.Vector2((rnd() * 2 - 1) * AIM_X, rnd() * AIM_Y), on: false, done: 0 }));
  _scale = site.scale;

  _group = new THREE.Group();
  _group.rotation.order = 'YXZ';   // la poursuite : tournée avec le tracé, puis penchée vers la sonde
  _group.scale.setScalar(site.scale);
  _bellMat = _glowMat({ color: COL_BELL, transparent: true, opacity: 0.88 });
  const bell = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 12, 0, TAU, 0, Math.PI / 2).scale(1, BELL_H, 1), _bellMat);
  const inner = new THREE.Mesh(new THREE.SphereGeometry(0.6, 24, 8, 0, TAU, 0, Math.PI / 2).scale(1, 0.7, 1), _glowMat({ color: 0xFFD6E6 }));
  _group.add(bell, inner);
  // Nervures de l'ombrelle : 16 rayons pâles du sommet au bord.
  const ribs = [];
  for (let k = 0; k < 16; k++) {
    const pts = [];
    for (let i = 0; i <= 10; i++) { const u = i / 10, r = Math.sin(u * Math.PI / 2) * 1.005, a = k / 16 * TAU; pts.push(new THREE.Vector3(Math.cos(a) * r, Math.cos(u * Math.PI / 2) * BELL_H * 1.005, Math.sin(a) * r)); }
    ribs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.012, 4));
  }
  _group.add(new THREE.Mesh(mergeGeometries(ribs), _glowMat({ color: 0xFFF0F6 })));
  // Bord : festons et lobes, des pétales qui pendent en dehors ; les lobes sont les cibles.
  _rim = new THREE.InstancedMesh(petalGeometry(), _glowMat(), SCALLOPS + LOBES);
  _rim.setColorAt(0, _col.setHex(0xFFFFFF));
  _gonads = new THREE.InstancedMesh(new THREE.TorusGeometry(0.15, 0.04, 6, 18, Math.PI * 1.5), _glowMat(), 4);
  _gonads.setColorAt(0, _col.setHex(0xFFFFFF));
  for (let k = 0; k < 4; k++) {
    _arms.push(new THREE.Mesh(_armGeo(k), _glowMat({ color: ARM_COLS[k] })));
    _group.add(_arms[k]);
  }
  // Filaments : des lignes qui ondulent, recalculées à chaque image (sur le CPU, peu de points).
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FIL_N * FIL_SEG * 2 * 3), 3));
  _fil = new THREE.LineSegments(fg, new THREE.LineBasicMaterial({ color: 0xFFC8A0, transparent: true, opacity: 0.75,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  _fil.frustumCulled = false;
  _group.add(_rim, _gonads, _fil);
  // Halo : une lueur face à la caméra, qui se voit de loin dans le noir.
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.4, 'rgba(255,255,255,.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  _halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: 0xFF6FA8, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  _halo.scale.setScalar(3.5);
  _group.add(_halo);
  _light = new THREE.PointLight(0xFF6FA8, 0, 70, 1.1);   // toujours dans la scène : en ajouter une recompilerait tout
  scene.add(_light);
  _orbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.75, 16, 10), new THREE.MeshBasicMaterial({ color: 0xFFF0F6 }), ORB_N);
  _orbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _orbs.frustumCulled = false;
  _orbs.count = 0;
  const og = new THREE.BufferGeometry();
  og.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ORB_N * 3), 3));
  _orbGlow = new THREE.Points(og, new THREE.PointsMaterial({ map: _halo.material.map, color: 0xFF6FA8, size: 4, transparent: true,
    opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  _orbGlow.frustumCulled = false;
  scene.add(_orbs, _orbGlow);
  for (const o of [_rim, _gonads]) { o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
  _group.visible = false;
  scene.add(_group);

  _burst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), BURST_N);
  _burst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _burst.frustumCulled = false;
  _burst.setColorAt(0, _col.setHex(0xFFFFFF));
  _burst.count = 0;
  scene.add(_burst);
  for (let i = 0; i < BURST_N; i++) _bp.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), w: 0, s: 1 });
  _dash = new THREE.InstancedMesh(_curtain(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), DASH_MAX);
  _dash.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _dash.frustumCulled = false;
  _dash.setColorAt(0, _col.setHex(0xFFFFFF));
  _dash.count = 0;
  scene.add(_dash);

  _lobeT  = Array.from({ length: LOBES }, () => _target(LOBE_HULL, 200, COL_LOBE));
  _gonadT = Array.from({ length: 4 }, () => _target(GONAD_HULL, 300, COL_GONAD));
  resetMeduse();
}

// Après un saut dans le morceau : tout ce qu'on lui avait arraché repousse.
export function resetMeduse() {
  _exploded = false; _fired = -1; _lobeIdx = 0; _burstT = -1; _swellT = _boomT = Infinity; _puff = -1;
  for (const a of _attacks) { a.wiped = false; for (const r of a.rows) r.shown = r.done = false; }
  for (const s of _shots) { s.on = false; s.done = 0; }
  if (_burst) _burst.count = 0;
  for (const t of meduseTargets) { t.alive = false; t.dead = false; t.hull = t.hull0; }
}

// Tiret d'un rideau : des filaments serrés qui pendent d'une ligne, origine en haut, vers -Y, face à +Z.
// Pleins (pas additifs) : un rideau doit se lire d'un coup.
function _curtain() {
  const parts = [], c = new THREE.Color(), h = DASH_H[1] - DASH_H[0];
  const paint = (g, hex) => {
    c.setHex(hex);
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    return g;
  };
  parts.push(paint(new THREE.BoxGeometry(SLOT_W, 0.2, 0.2).toNonIndexed(), 0xFF8FB8));
  for (let k = 0; k < 7; k++) {
    const x = -DASH_W / 2 + (k + 0.5) * DASH_W / 7, len = h * (0.85 + 0.15 * Math.abs(Math.sin(k * 7.3)));
    parts.push(paint(new THREE.BoxGeometry(0.16, len, 0.16).translate(x, -len / 2, 0).toNonIndexed(), DASH_COLS[k % DASH_COLS.length]));
    for (let j = 1; j < 5; j++) parts.push(paint(new THREE.OctahedronGeometry(0.22).translate(x, -len * j / 5, 0), 0xFFF4C8));
  }
  return mergeGeometries(parts);
}

function _phase(t) {
  let k = null;
  for (const x of _keys) if (x.t <= t) k = x;
  return k && k.phase && t < k.end ? k : null;
}

// Retourne true si un rideau a touché la sonde cette image.
export function updateMeduse(dt, t, dist, playerPos, playerVel, beat) {
  if (!_group) return false;
  _lastT = t;
  if (!_exploded && _boomT === Infinity && t >= _explodeT - SWELL_BEATS * _beatLen) _swell(t, _explodeT);
  if (t >= _boomT && !_exploded) _explode();
  _updateBurst(t);
  const atk = _attacks.find(a => t >= a.t && t < a.end);
  if (atk && !atk.wiped) { atk.wiped = true; _clearField(); }
  let hit = _exploded ? (_dash.count = 0, false) : _updateRings(t, dist, playerPos, beat);
  const ch = _chaseAt(t);
  if (!!ch !== _chasing) { _chasing = !!ch; _setFog(_chasing); }
  if (_exploded || (t < _startT && !ch)) {
    for (const x of meduseTargets) x.alive = false;
    _group.visible = false;
    _light.intensity = 0; _orbs.count = 0; _orbGlow.geometry.setDrawRange(0, 0);
    return hit;
  }
  _group.visible = true;

  const ph = _phase(t);
  const heart = _keys.some(x => x.phase === 'heart' && x.t <= t);
  while (_lobeIdx < LOBES && _lobeT[_lobeIdx].dead) _lobeIdx++;
  const sw = t >= _swellT ? Math.min(1, (t - _swellT) / (_boomT - _swellT)) : 0, swe = sw * sw;
  // La lueur grandit pendant la chute, puis respire avec sa nage.
  const lit = ch ? ch.fade : _ease(Math.min(1, (t - _startT) / (GLOW_RISE * _beatLen)));
  const sp = (t / SWIM_T) % 1, swim = sp < SWIM_IN ? Math.sin(sp / SWIM_IN * Math.PI / 2) : 1 - _ease((sp - SWIM_IN) / (1 - SWIM_IN));
  _gU.value = ch ? lit * (0.45 + 0.25 * swim + 0.4 * ch.lunge) : lit * (0.55 + 0.25 * swim + 0.6 * swe);
  _bellMat.opacity = 0.35 + 0.53 * lit;
  _halo.material.opacity = lit * (0.6 + 0.3 * swim);
  _halo.scale.setScalar(3.5 + swim + 2.5 * swe);

  // Elle flotte et se contracte en nageant (l'ombrelle s'aplatit, les filaments remontent un peu).
  const pulse = swim * (1 - sw);
  if (ch) _placeChase(t, dist, ch);
  else {
    _group.position.copy(_base).setY(_base.y + Math.sin(t * 0.45) * 3);
    _group.rotation.set(0, t * 0.05, 0);
    _group.scale.setScalar(_scale);
  }
  _light.position.copy(_group.position);
  _light.intensity = ch ? 70 * (0.6 + 0.4 * swim + 0.6 * ch.lunge) * ch.fade : 0;
  if (sw > 0) _group.position.add(_d.set(Math.sin(t * 47), Math.sin(t * 53 + 1), Math.sin(t * 61 + 2)).multiplyScalar(SWELL_SHAKE * _group.scale.x * swe));
  _group.children[0].scale.set(1 + 0.06 * pulse, 1 - 0.12 * pulse, 1 + 0.06 * pulse).multiplyScalar(1 + SWELL_GROW * swe);
  if (sw > 0) {
    const k = Math.floor((t - _swellT) / _beatLen);
    if (k !== _puff) {
      _puff = k;
      floraBurst(_group.position, [0xFF94BE, 0xFFD6E6, 0x7CFFE0, 0xFFFFFF], { n: 30 + 30 * sw, speed: 9 + 10 * sw, size: 2.2, petals: false, dust: true });
      playTone(147 * 2 ** (k * 4 / 12), { dur: 0.35, vol: 0.1 + 0.03 * k, type: 'triangle', cutoff: 2400 });   // ré, puis une tierce par temps
    }
  }
  _group.updateMatrixWorld();
  if (ch) hit = _updateOrbs(t, dist, playerPos, beat) || hit;
  else { _orbs.count = 0; _orbGlow.geometry.setDrawRange(0, 0); }

  // Bord : festons pâles, lobes plus grands ; le lobe à abattre s'allume, ceux qu'on a abattus ont disparu.
  let n = 0;
  const bs = 1 + SWELL_GROW * swe;
  for (let k = 0; k < SCALLOPS; k++) {
    _rim.setMatrixAt(n, petalMatrix(_L, k / SCALLOPS * TAU, -0.55 - 0.25 * pulse, 0.32 * bs, 0.22 * bs, 0, 0.97 * bs));
    _rim.setColorAt(n++, _col.setHex(COL_RIM));
  }
  for (let k = 0; k < LOBES; k++) {
    const T = _lobeT[k], a = (k + 0.5) / LOBES * TAU;
    petalMatrix(_L, a, -0.75 - 0.3 * pulse, 0.62 * bs, 0.5 * bs, -0.02, 0.95 * bs);
    // Position de la cible : le milieu du lobe, dans le monde.
    T.pos.set(Math.cos(a) * 1.15 * bs, -0.28, Math.sin(a) * 1.15 * bs).applyMatrix4(_group.matrixWorld);
    T.alive = ph?.phase === 'lobes' && k === _lobeIdx && !T.dead && !atk && !sw;
    if (T.dead) continue;
    const on = k === _lobeIdx && ph?.phase === 'lobes';
    _rim.setMatrixAt(n, _L);
    _rim.setColorAt(n++, _col.setHex(on ? COL_LOBE : COL_RIM).lerp(WHITE, on ? 0.3 + 0.5 * swim : 0));
  }
  _rim.count = n;
  _rim.instanceMatrix.needsUpdate = true; _rim.instanceColor.needsUpdate = true;

  // Gonades en trèfle sur le dessus de l'ombrelle.
  let g = 0;
  for (let k = 0; k < 4; k++) {
    const T = _gonadT[k], a = k / 4 * TAU + Math.PI / 4;
    _q.setFromAxisAngle(UP, -a + Math.PI * 0.75).multiply(_FLAT);
    _a.set(Math.cos(a) * 0.32 * bs, BELL_H * 0.93 * bs, Math.sin(a) * 0.32 * bs);
    T.pos.copy(_a).applyMatrix4(_group.matrixWorld);
    T.alive = heart && ph?.phase === 'heart' && !T.dead && !sw;
    if (T.dead) continue;
    _gonads.setMatrixAt(g, _W.compose(_a, _q, _s.setScalar(bs * (1 + (heart ? 0.15 : 0.05) * swim))));
    _gonads.setColorAt(g++, _col.setHex(COL_GONAD).lerp(WHITE, heart ? 0.2 + 0.4 * swim : 0));
  }
  _gonads.count = g;
  _gonads.instanceMatrix.needsUpdate = true; _gonads.instanceColor.needsUpdate = true;

  for (let k = 0; k < 4; k++) _arms[k].rotation.set(Math.sin(t * 0.7 + k) * 0.08, Math.sin(t * 0.3 + k) * 0.2, Math.cos(t * 0.6 + k) * 0.08);
  _updateFilaments(t, pulse);

  if (atk || sw) for (const x of meduseTargets) x.alive = false;
  else if (ph?.fire) _fire(ph, t, playerPos, playerVel);
  return hit;
}

// La poursuite : null hors de sa fenêtre ; sinon où en sont l'entrée, la croissance, le décrochage, la lueur et
// l'élan du tir (elle s'allume quand elle lance).
function _chaseAt(t) {
  const c = _chase;
  if (!c || t < c.in || t > c.out) return null;
  const k = (from, beats) => from === undefined ? 0 : _ease(Math.min(1, Math.max(0, (t - from) / (beats * _beatLen))));
  let lunge = 0;
  for (const s of _shots) { const d = t - s.t; if (d > -0.2 && d < 0.3) lunge = Math.max(lunge, 1 - Math.abs(d) / 0.3); }
  return { e: k(c.in, CH_ENTER_B), big: k(c.grow, CH_GROW_B), off: k(c.off, CH_DROP_B), lunge,
    fade: Math.min(1, (t - c.in) / (2 * _beatLen), (c.out - t) / (CH_FADE_B * _beatLen)) };
}

// Derrière la sonde, au-dessus du rail, tournée avec le tracé et penchée vers elle.
function _placeChase(t, dist, ch) {
  const g = _path.getAt(dist - CH_FOLLOW - CH_BACK * ch.big - CH_DROP * ch.off - CH_ENTER * (1 - ch.e));
  _group.position.copy(g.pos).addScaledVector(g.right, CH_SWAY * Math.sin(t * 0.5));
  _group.position.y += RIDE + CH_H + CH_RISE * ch.big;
  _group.rotation.set(CH_TILT, Math.atan2(g.tan.x, g.tan.z), 0);
  _group.scale.setScalar(CH_S + CH_GROW * ch.big);
}

function _setFog(on) {
  _group.traverse(o => { if ((o.isMesh || o.isSprite) && o.material.fog !== on) { o.material.fog = on; o.material.needsUpdate = true; } });
}

// Ses boules : elles partent de sous l'ombrelle et arrivent sur la sonde FLY temps plus tard, dans le repère du rail
// (elles suivent la course) ; celle qui touche s'éteint, les autres filent devant. Retourne true si l'une touche.
function _updateOrbs(t, dist, playerPos, beat) {
  const g = _path.getAt(dist);
  _wp.copy(g.pos); _wr.copy(g.right);
  const px = _dd.copy(playerPos).sub(_wp).dot(_wr), py = playerPos.y - _wp.y - RIDE;
  _a.set(0, -0.3 * _group.scale.x, 0).add(_group.position);
  const gp = _orbGlow.geometry.attributes.position.array;
  let n = 0, hit = false;
  for (const s of _shots) {
    const u = (t - s.t) / (FLY * _beatLen);
    if (u < 0) { s.on = false; s.done = 0; continue; }
    if (u > 1.5) continue;
    if (!s.on) {
      s.on = true;
      if (u < 0.2) playTone(440, { dur: 0.2, vol: 0.06, type: 'triangle', to: 660, cutoff: 1800 });
    }
    if (u >= 1 && !s.done) {
      s.done = u < 1.2 && Math.hypot(s.aim.x - px, s.aim.y - py) < HIT_R ? 2 : 1;
      if (s.done === 2) hit = true;
    }
    if (s.done === 2 || n >= ORB_N) continue;
    _b.copy(_wp).addScaledVector(_wr, s.aim.x).setY(_wp.y + RIDE + s.aim.y);
    _c.copy(_a).lerp(_b, u);
    _orbs.setMatrixAt(n, _W.compose(_c, _q.identity(), _s.setScalar(1 + 0.15 * beat)));
    _c.toArray(gp, n * 3);
    n++;
  }
  _orbs.count = n;
  if (n) _orbs.instanceMatrix.needsUpdate = true;
  _orbGlow.geometry.setDrawRange(0, n);
  _orbGlow.geometry.attributes.position.needsUpdate = true;
  return hit;
}

function _updateFilaments(t, pulse) {
  const p = _fil.geometry.attributes.position.array;
  let o = 0;
  for (let k = 0; k < FIL_N; k++) {
    const a = k / FIL_N * TAU, r = 0.92 - 0.04 * pulse;
    let px = Math.cos(a) * r, py = -0.02, pz = Math.sin(a) * r;
    for (let j = 1; j <= FIL_SEG; j++) {
      const u = j / FIL_SEG, sw = u * u * 0.35;
      const nx = Math.cos(a) * (r + u * 0.15) + Math.sin(t * 0.8 + k * 1.7 + u * 4) * sw;
      const ny = -u * FIL_LEN * (1 - 0.08 * pulse);
      const nz = Math.sin(a) * (r + u * 0.15) + Math.cos(t * 0.7 + k * 2.3 + u * 3) * sw;
      p[o++] = px; p[o++] = py; p[o++] = pz; p[o++] = nx; p[o++] = ny; p[o++] = nz;
      px = nx; py = ny; pz = nz;
    }
  }
  _fil.geometry.attributes.position.needsUpdate = true;
}

export const meduseChasing = () => _chasing;

// Part de la caméra ramenée derrière la sonde (0 → 1) : monte au repère du rideau, tient jusqu'à la
// dernière rangée, retombe.
export function meduseDodgeView(t) {
  let k = 0;
  for (const a of _attacks) {
    const u = (t - a.t) / _beatLen, e = (a.end - a.t) / _beatLen;
    if (u < 0 || u > e + 1.2) continue;
    k = Math.max(k, _ease(Math.min(1, u / 0.75, (e + 1.2 - u) / 1.2)));
  }
  return k;
}

// Au repère d'un rideau : ce qui reste à abattre se dissout, les tirs en vol aussi.
function _clearField() {
  for (const f of foes) {
    if (f.alive) floraBurst(f.pos, [f.col, 0xFFFFFF], { n: 12, speed: 6 });
    f.alive = f.pend = false;
  }
  for (const b of enemyBolts) if (b.alive) { burst(b.pos, b.col, 8, 8); b.alive = false; }
  flashJudge(RAIL.filaments, '#FF8FC0');
}

const _wp = new THREE.Vector3(), _wr = new THREE.Vector3(), _wt = new THREE.Vector3(), _dd = new THREE.Vector3();
// Retourne true si une rangée a touché la sonde cette image.
function _updateRings(t, dist, playerPos, beat) {
  let n = 0, hit = false;
  for (const a of _attacks) {
    if (t < a.t || t > a.end + _beatLen) continue;
    for (const r of a.rows) {
      const u = (r.tc - t) / (RING_LEAD * _beatLen);   // 1 : elle apparaît, 0 : elle croise la sonde
      if (u > 1 || u < -0.15) continue;
      if (!r.shown) { r.shown = true; playTone(294, { dur: 0.35, vol: 0.1, type: 'triangle', to: 147, cutoff: 1200 }); }
      if (u <= 0 && !r.done) {
        r.done = true;
        const { pos, right } = _path.getAt(dist);
        const x = _dd.copy(playerPos).sub(pos).dot(right);
        if (!r.holes.some(h => Math.abs(x - h * SLOT_W) < HOLE)) hit = true;
      }
      const g = _path.getAt(dist + RING_AHEAD * u);
      _wp.copy(g.pos); _wr.copy(g.right); _wt.copy(g.tan).negate();
      _M.makeBasis(_wr, UP, _wt);
      const drop = _ease(Math.min(1, (1 - u) * RING_LEAD * 2));   // il se déroule en un demi-temps
      _col.setScalar(0.8 + 0.2 * beat);
      for (let k = -SLOT_N; k <= SLOT_N && n < DASH_MAX; k++) {
        if (r.holes.includes(k)) continue;
        _L.makeScale(1, drop, 1);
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

function _fire(ph, t, playerPos, playerVel) {
  const n = Math.floor((t - ph.t) / (ph.fire * _beatLen));
  if (n === _fired || t - ph.t < 2 * _beatLen) return;
  _fired = n;
  let from = null;
  if (ph.phase === 'lobes') from = _lobeT[_lobeIdx]?.alive ? _lobeT[_lobeIdx].pos : null;
  else from = _gonadT.find(g => g.alive)?.pos ?? null;
  if (!from) return;
  const side = _b.copy(playerPos).sub(from).cross(UP).normalize();
  for (const d of ph.phase === 'lobes' ? FAN : FAN_HEART)
    fireBolt(from, _c.copy(playerPos).addScaledVector(side, d), playerVel, COL_SHOT, null, false, SEED_SPEED);
}

// onKill des cibles (combat.js) : un lobe, une gonade.
function _killed(tgt) {
  tgt.dead = true;
  const j = _lobeT.indexOf(tgt);
  if (j >= 0) {
    floraBurst(tgt.pos, [COL_LOBE, COL_RIM, 0x7CFFE0], { n: 60, speed: 10, size: 1.8, petals: false, dust: true });
    playTone(110, { dur: 0.6, vol: 0.16, type: 'sawtooth', to: 37, cutoff: 900 });
    // Un lobe sur deux lâche un anneau de plancton, à abattre pour la chaîne.
    if (j % 2) spawnFoes({ form: 'ring', kind: 'plankton', n: 6, meet: 6, h: 6, from: 'left' }, _lastT, _lastT);
    return;
  }
  floraBurst(tgt.pos, [COL_GONAD, 0xFFFFFF, 0xFF6FA8], { n: 50, speed: 9, size: 1.6, petals: false, dust: true });
  playTone(165, { dur: 0.5, vol: 0.14, type: 'triangle', to: 55, cutoff: 1200 });
  // Le cœur abattu : elle éclate sur le temps qui suit le gonflement, au plus tard sur le repère.
  if (_gonadT.every(g => g.dead) && _boomT === Infinity)
    _swell(_lastT, Math.min(_explodeT, _grid0 + Math.ceil((_lastT + SWELL_BEATS * _beatLen - _grid0) / _beatLen) * _beatLen));
}

function _swell(t, at) {
  _swellT = t; _boomT = at;
  for (const x of meduseTargets) x.alive = false;
}

function _explode() {
  if (_exploded) return;
  _exploded = true;
  for (const x of meduseTargets) x.alive = false;
  _burstT = _lastT;
  for (let i = 0; i < BURST_N; i++) {
    const b = _bp[i], sp = 10 + Math.random() * 55;
    b.v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(sp);
    b.p.copy(_group.position).addScaledVector(b.v, Math.random() * 0.3);
    b.w = Math.random() * 6; b.s = 0.5 + Math.random() * 1.1;
    _burst.setColorAt(i, _col.setHex(BURST_COL[i % BURST_COL.length]));
  }
  _burst.instanceColor.needsUpdate = true;
  _burst.count = BURST_N;
  _group.visible = false;
  playTone(73, { dur: 1.6, vol: 0.22, type: 'sawtooth', to: 24, cutoff: 700 });
}

// Position de chaque grain en fonction de son âge seulement : il freine, puis dérive vers le haut en scintillant.
function _updateBurst(t) {
  if (_burstT < 0) return;
  const age = t - _burstT;
  if (age < 0 || age > BURST_LIFE) { _burst.count = 0; _burstT = -1; return; }
  const k = (1 - Math.exp(-BURST_DRAG * age)) / BURST_DRAG, fade = Math.min(1, (BURST_LIFE - age) / 3);
  for (let i = 0; i < BURST_N; i++) {
    const b = _bp[i];
    _a.copy(b.p).addScaledVector(b.v, k);
    _a.y += BURST_RISE * age;
    _a.x += Math.sin(age * 0.9 + i) * 3; _a.z += Math.cos(age * 0.7 + i * 0.7) * 3;
    const tw = 0.6 + 0.4 * Math.sin(age * 4 + b.w * 3);
    _burst.setMatrixAt(i, _W.compose(_a, _q.identity(), _s.setScalar(b.s * fade * tw)));
  }
  _burst.instanceMatrix.needsUpdate = true;
}

export function disposeMeduse() {
  if (_group) {
    scene.remove(_group);
    _group.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
  }
  for (const im of [_burst, _dash, _orbs, _orbGlow]) {
    if (!im) continue;
    scene.remove(im);
    im.geometry.dispose(); im.material.dispose();
  }
  if (_light) { scene.remove(_light); _light.dispose(); }
  _group = _bellMat = _rim = _gonads = _fil = _halo = _burst = _dash = _light = _orbs = _orbGlow = null; _arms = [];
  _path = null; _attacks = []; _chase = null; _shots = []; _chasing = false; _bp.length = 0; _burstT = -1;
  meduseTargets.length = 0; _lobeT = []; _gonadT = [];
}
