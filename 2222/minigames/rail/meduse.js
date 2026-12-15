// La Méduse, boss de l'Océan (planche du 05/11) : la méduse qu'Ernst Haeckel a baptisée du nom de sa femme,
// Desmonema annasethe (Kunstformen der Natur, 1904) : une ombrelle à lobes, quatre bras en rubans, de longs
// filaments. Une lueur au fond du noir pendant la chute (m.59), qui grandit ; elle éclate en plancton lumineux sur le
// repère `explode`, abattue ou non, et ce plancton éclaire la remontée.
//
// Le combat (planche « Dans le noir » du 09/11, https://claude.ai/artifact/BFgUDmucmRXvnfXH47wgwM ; l'ancien, le rail en
// cercle autour d'elle, lobes puis cœur, « offre exactement la même expérience que pour le circuit forest »). Il commence
// dès le tombant (retour du 09/11 : « vraiment court comme combat ») : tout au fond, sous la sonde, elle tire vers elle
// pendant la migration, à la place des méduses Atolla ; on esquive ses boules et on abat les baudroies. La chute, puis au fond de
// la fosse, dans le noir, c'est elle qui tourne autour de la sonde, dans le repère du rail (elle avance avec nous). Elle
// reste loin presque tout le temps, géante (une fois et demie sa taille de la poursuite), et la caméra, qui la suit, prend
// une longue focale (retour de la planche : « boss gigantesque, très cinématographique », comme la fleur de Forêt).
// Allumée, elle dérive à peine : les deux lobes du côté de la sonde s'allument, à abattre ; un lobe abattu lâche ses
// éphyrules, ses petits, qui s'écartent puis plongent sur la sonde. Éteinte, elle file vers son poste suivant et tire : on
// ne la voit qu'à l'éclair de chaque tir, on esquive, rien à abattre (le réticule s'efface). Jamais les deux à la fois :
// quand elle s'éteint, ses éphyrules se dissolvent. Le cœur (ses quatre gonades en trèfle, vues de dessus) est facile
// exprès : mourir à la fin ferait tout refaire. Elle gonfle sur quatre temps (ou dès que le cœur est abattu) et éclate
// toujours sur le repère, avec la musique.
//
// Partition : liste `meduse` du fichier de cues ; le premier repère sans autre champ l'allume (la lueur, qui grandit).
//   at      — [angle, hauteur, distance, cadrage] : où elle est à ce repère, dans le repère du rail. Angle en degrés
//             (0 = devant, 90 = à gauche, 180 = derrière ; il continue de tourner au-delà de 360), hauteur et distance
//             en u depuis la sonde, cadrage en degrés : de combien la caméra regarde à côté d'elle, pour qu'elle tienne
//             un tiers de l'écran. Entre deux repères, elle va de l'un à l'autre en douceur. Avant le premier, elle
//             attend à la place du premier, dans le monde (la lueur pendant la chute).
//   phase   — 'lit' (allumée : deux lobes) | 'dark' (éteinte : elle tire) | 'heart' (le cœur, sans tirs) ; sans phase
//             (le tombant, la chute), elle tire sans qu'on puisse l'abattre, et rien ne cache le réticule
//   follow  — la caméra la suit à partir de là (medusePose), à la place des cues
//   shot    — dans le combat : une boule, partie d'elle, vers un point au hasard de la zone de la sonde, dans le plan face
//             à elle (ce que montre l'écran) ; 2 temps de vol de près, jusqu'à 3 de loin (FLY_R), pour rester lisible.
//             Celle qui arriverait après la phase n'est pas lancée. n : plusieurs à la fois, assez écartées pour qu'il
//             reste un passage (retour du 09/11 : la dernière phase « un peu trop facile »). slow : temps de vol multiplié.
//   explode — elle éclate.
//   inhale  — elle inspire jusqu'au repère `wave` (retour du 09/11 : « manque d'intensité dramatique » avant le drop 2) :
//             le plancton autour de la sonde est aspiré vers elle, et le champ de la caméra s'ouvre d'autant qu'elle
//             approche (elle garde sa taille à l'écran, la fosse se creuse autour, façon Vertigo).
//   count   — sur la relance : ses lobes s'allument deux par temps, l'écran bat avec eux.
//   wave    — elle expire (sur la phase qui ouvre le combat) : une onde part d'elle, traverse la sonde et allume le fond
//             (fosse.js, meduseWave) ; la caméra retrouve d'un coup sa longue focale, elle paraît deux fois plus grande.
// Ce qu'on lui a arraché dépend de la partie ; tout repousse après un saut dans le morceau.
//
// La poursuite (planche du 08/11, https://claude.ai/artifact/GtTrZGhAiPXc9eSrxqdM42) : au drop 1, bien avant le
// combat, elle entre derrière la sonde par la façade des vestiges (ruins.js) et la suit dans la nef. On ne l'abat
// pas : elle lance des boules de lumière, on les esquive. Elle est prise dans le brouillard, comme le décor. Mêmes cues :
//   chase — 'in' (elle entre), 'grow' (elle grandit et monte), 'off' (elle décroche), 'out' (elle disparaît)
//   shot  — une boule vers un point au hasard de la zone où se déplace la sonde, qui arrive FLY temps plus tard : il
//           faut lire chaque boule (viser la sonde se déjouait en tournant en rond, retour du 08/11). La difficulté
//           vient de la cadence, pas du nombre de boules à la fois. Hasard fixé : mêmes points à chaque partie.
// Elle éclaire autour d'elle (une PointLight rose), poursuite comme combat.
import * as THREE from 'three';
import { scene, camera } from '../../world.js';
import { playTone } from '../../audio/sfx.js';
import { petalGeometry, petalMatrix, floraBurst } from './flora.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2, D2R = Math.PI / 180, UP = new THREE.Vector3(0, 1, 0), WHITE = new THREE.Color(0xFFFFFF);
const BELL_H = 0.62;                     // repère de la méduse : ombrelle de rayon 1, aplatie
const LOBES = 8, SCALLOPS = 24;          // lobes (les cibles) et festons du bord
const LOBE_HULL = 3, GONAD_HULL = 6, LIT_LOBES = 2;
const FIL_N = 32, FIL_SEG = 20, FIL_LEN = 3.1;    // filaments, en rayons d'ombrelle
const COL_BELL = 0xFF6FA8, COL_RIM = 0xFFB0D0, COL_LOBE = 0xFFE0EC, COL_GONAD = 0xFFF4C8, COL_EPH = 0xFFB0D0;
const ARM_COLS = [0xFF8FB8, 0xFFB070, 0xFF8FB8, 0xFFB070];
// Elle nage à son rythme, pas sur le temps (retour du 08/11 : « qu'elle ne danse pas ») : une contraction vive toutes
// les SWIM_T s, puis l'ombrelle se relâche lentement ; sa lueur suit.
const SWIM_T = 1.7, SWIM_IN = 0.22;
const GLOW_RISE = 16;                    // temps : la lueur grandit pendant la chute, du premier repère au bas de la fosse
const RIDE = 1.2;                        // hauteur de la sonde au-dessus du rail (rail/index.js, RIDE_H)
// Explosion : du plancton lumineux qui part de l'ombrelle, freine, puis dérive lentement vers le haut.
const BURST_N = 2200, BURST_LIFE = 16, BURST_DRAG = 0.7, BURST_RISE = 2.2;
const BURST_COL = [0xFF6FA8, 0xFFB0D0, 0x7CFFE0, 0xFFD27A, 0xC8A0FF, 0xFFFFFF];
const SWELL_BEATS = 4, SWELL_GROW = 0.35, SWELL_SHAKE = 0.05;
const CH_FOLLOW = 28, CH_ENTER = 30, CH_BACK = 4, CH_DROP = 120;   // u derrière la sonde ; de plus en entrant, en grandissant, au break
const CH_ENTER_B = 4.4, CH_GROW_B = 4, CH_DROP_B = 13.2, CH_FADE_B = 3;   // temps
const CH_H = 8, CH_RISE = 6, CH_S = 7, CH_GROW = 3, CH_TILT = 0.35, CH_SWAY = 3;
const FLY = 2, HIT_R = 1.6, ORB_N = 16, AIM_X = 6, AIM_Y = 4.5, AIM_Z = 5;   // zone de la sonde (rail/index.js, OFF_X, OFF_Y, OFF_Z)
// Le combat. MID : le milieu de la zone de la sonde, d'où se comptent sa hauteur et ses tirs.
const MID = RIDE + AIM_Y / 2;
const FLY_FAR = 3, FLY_R = 150;          // temps de vol des boules : FLY de près, jusqu'à FLY_FAR vers FLY_R u
const AIM_A = 4.5, AIM_B = 2, AIM_GAP = 3.4;   // point visé dans le plan face à elle : ±AIM_A en travers, ±AIM_B en hauteur ; écart entre boules d'une salve
const EPH_N = 24, EPH_PER_LOBE = 3, EPH_B = 4, EPH_SPREAD = 20, EPH_S = 1.6;   // éphyrules : temps pour plonger, écart, taille
// Lumière : elle éclaire la fosse loin autour d'elle quand elle est allumée, un éclair à chaque tir, un plus grand en se rallumant.
const L_LIT = 360, L_SWIM = 100, L_LUNGE = 500, L_RELIGHT = 800, L_BOOM = 2500, L_DIST = 300, L_DECAY = 1.2;
// Caméra : elle la suit avec un léger retard ; longue focale ; au cœur, elle monte et recule pour la voir de dessus.
const CAM_LAG = 1.6, CAM_DIST = 11, CAM_FOV = -16, CAM_PITCH = 10, CAM_HEART_PITCH = 22, CAM_HEART_DIST = 12;
const FOV_BASE = 70;                     // champ de la caméra du rail à l'arrêt (rail/index.js, FOV_LO), auquel s'ajoute la pose
// Avant le drop : plancton aspiré (nombre, demi-boîte autour de la sonde : côté, haut, devant ; vitesse ; rayon où elle
// l'avale, en tailles d'ombrelle), puis l'onde (rayon atteint, durée en s) ; secousse des temps de la relance (celle du
// drop est le cue 'impact' de m.65).
const IN_N = 500, IN_BOX = [50, 25, 45], IN_V = 150, IN_EAT = 0.8;
const WAVE_R = 900, WAVE_T = 1.6, L_WAVE = 3000, COUNT_KICK = 0.5;
const COUNT_ORDER = [0, 4, 2, 6, 1, 5, 3, 7];   // lobes allumés deux par deux, en face l'un de l'autre

let _group = null, _bellMat = null, _rim = null, _gonads = null, _fil = null, _arms = [], _halo = null;
let _burst = null, _burstT = -1, _path = null, _eph = null;
const _bp = [];
let _lastT = 0, _swellT = Infinity, _boomT = Infinity, _puff = -1;
let _chase = null, _shots = [], _chasing = false, _scale = 1, _light = null, _orbs = null, _orbGlow = null;
let _keys = [], _places = [], _volley = [], _beatLen = 0.5, _explodeT = Infinity, _startT = Infinity, _fightT = Infinity, _followT = Infinity, _exploded = false;
let _phaseT = -1, _activeLobes = [], _litS = 0, _litSnap = true, _dark = false, _camSnap = true;
let _inhaleT = Infinity, _countT = Infinity, _waveT = Infinity, _inD0 = 0, _plank = null, _plankOn = false, _wave = null;
const _gU = { value: 0 };   // lueur propre de la Méduse (fog: false : elle se voit du fond du noir)
const _site = new THREE.Vector3(), _her = { th: 0, h: 0, R: 0, fr: 0 }, _cam = { th: 0, h: 0, R: 0, fr: 0 };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _col = new THREE.Color();
const _FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);   // tore couché
const _L = new THREE.Matrix4(), _W = new THREE.Matrix4();
const _anchor = new THREE.Vector3(), _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _probe = new THREE.Vector3();
const _pose = { w: 0, yaw: 0, pitch: 0, dist: 0, look: 0, lookUp: 0, fov: 0, roll: 0, shift: 0, kick: 0 };

export const meduseTargets = [];
// Sa lumière pour l'eau (oceanRoute.js, atmosphereOceanRoute) et le fond (fosse.js) : 0 → 1.
export let meduseGlow = 0, meduseLit = 0;
// Son onde (repère `wave`) : centre, rayon, force (0 hors de l'onde) ; fosse.js en allume le fond.
export const meduseWave = { c: new THREE.Vector3(), r: 0, k: 0 };
let _lobeT = [], _gonadT = [], _ephs = [];

const _ease = u => u * u * (3 - 2 * u);
const _smooth = (a, b, x) => _ease(Math.min(1, Math.max(0, (x - a) / (b - a))));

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

// Éphyrule : une petite étoile à huit bras, toujours face à la caméra.
function _ephGeo() {
  const sh = new THREE.Shape();
  for (let i = 0; i <= 16; i++) { const a = i / 16 * TAU, r = i % 2 ? 0.45 : 1; if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); else sh.moveTo(r, 0); }
  return new THREE.ShapeGeometry(sh);
}

// Repère du rail à la distance d : point du tracé, devant (à plat, pris sur une corde comme rail/index.js), droite.
function _frame(d) {
  _anchor.copy(_path.getAt(d).pos);
  _a.copy(_path.getAt(d + 8).pos);
  _fwd.copy(_a).sub(_path.getAt(d - 4).pos).setY(0).normalize();
  _right.set(-_fwd.z, 0, _fwd.x);
}
const _toWorld = (v, out) => out.copy(_anchor).addScaledVector(_right, v.x).addScaledVector(UP, v.y).addScaledVector(_fwd, v.z);
const _relOf = (p, out) => out.set(-p.R * Math.sin(p.th), MID + p.h, p.R * Math.cos(p.th));   // (droite, haut, devant)

function _herAt(t, out) {
  const P = _places;
  let i = 0;
  while (i < P.length - 2 && t >= P[i + 1].t) i++;
  const A = P[i], B = P[i + 1] ?? A, u = B === A ? 0 : _smooth(A.t, B.t, t);
  out.th = (A.at[0] + (B.at[0] - A.at[0]) * u) * D2R;
  out.h  = A.at[1] + (B.at[1] - A.at[1]) * u;
  out.R  = A.at[2] + (B.at[2] - A.at[2]) * u;
  out.fr = (A.at[3] + (B.at[3] - A.at[3]) * u) * D2R;
  return out;
}

// site : { scale (taille au combat), distAtBar(bar) → distance du tracé }.
export function initMeduse(path, cues, toT, beatLen, site) {
  disposeMeduse();
  _beatLen = beatLen; _path = path;
  const all = (cues ?? []).map(c => ({ ...c, t: toT(c.bar, c.beat) })).sort((x, y) => x.t - y.t);
  _keys   = all.filter(c => !c.chase && !c.shot && !c.at);
  _places = all.filter(c => c.at);
  _keys.forEach((k, i) => { k.end = _keys[i + 1]?.t ?? Infinity; });
  _explodeT = _keys.find(k => k.explode)?.t ?? Infinity;
  _startT   = _keys[0]?.t ?? Infinity;
  _fightT   = _places[0]?.t ?? Infinity;
  _followT  = _keys.find(k => k.follow)?.t ?? Infinity;
  _inhaleT  = _keys.find(k => k.inhale)?.t ?? Infinity;
  _countT   = _keys.find(k => k.count)?.t ?? Infinity;
  _waveT    = _keys.find(k => k.wave)?.t ?? Infinity;
  const ck = Object.fromEntries(all.filter(c => c.chase).map(c => [c.chase, c.t]));
  _chase = ck.in !== undefined ? ck : null;
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  _shots = all.filter(c => c.shot && c.t < _fightT).map(c => ({ t: c.t, aim: new THREE.Vector2((rnd() * 2 - 1) * AIM_X, rnd() * AIM_Y), on: false, done: 0 }));
  // Ses tirs du combat, posés une fois pour toutes : d'où elle tire, où, en combien de temps.
  _volley = [];
  const her = {}, mid = new THREE.Vector3(0, MID, 0), dir = new THREE.Vector3(), s1 = new THREE.Vector3(), s2 = new THREE.Vector3();
  for (const c of all.filter(c => c.shot && c.t >= _fightT)) {
    const end = _keys.find(k => k.phase && k.t <= c.t && k.end > c.t)?.end ?? Infinity;
    const from = _relOf(_herAt(c.t, her), new THREE.Vector3()), fly = Math.min(FLY_FAR, FLY + Math.hypot(her.R, her.h) / FLY_R) * (c.slow ?? 1);
    if (c.t + fly * beatLen > end) continue;
    dir.copy(mid).sub(from).normalize(); s1.crossVectors(dir, UP).normalize(); s2.crossVectors(s1, dir).normalize();
    const pts = [];
    for (let k = 0; pts.length < (c.n ?? 1) && k < 40; k++) {
      const p = [(rnd() * 2 - 1) * AIM_A, (rnd() * 2 - 1) * AIM_B];
      if (pts.every(q => Math.hypot(q[0] - p[0], q[1] - p[1]) >= AIM_GAP)) pts.push(p);
    }
    for (const [av, b] of pts) {
      const aim = mid.clone().addScaledVector(s1, av).addScaledVector(s2, b);
      aim.set(Math.max(-AIM_X, Math.min(AIM_X, aim.x)), Math.max(RIDE, Math.min(RIDE + AIM_Y, aim.y)), Math.max(-AIM_Z, Math.min(AIM_Z, aim.z)));
      _volley.push({ t: c.t, fly, from: from.clone(), aim, dir: aim.clone().sub(from).normalize(), done: 0, toned: false });
    }
  }
  _scale = site.scale;
  // Avant le combat (la lueur, pendant la chute), elle attend à la place de son premier repère.
  if (_places.length) { _frame(site.distAtBar(_places[0].bar)); _toWorld(_relOf(_herAt(_fightT, her), _b), _site); }
  if (_inhaleT < Infinity) { _herAt(_inhaleT, her); _inD0 = Math.hypot(her.R, her.h) + CAM_DIST; }

  _group = new THREE.Group();
  _group.rotation.order = 'YXZ';   // la poursuite : tournée avec le tracé, puis penchée vers la sonde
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
  _orbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.75, 16, 10), new THREE.MeshBasicMaterial({ color: 0xFFF0F6, fog: false }), ORB_N);
  _orbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _orbs.frustumCulled = false;
  _orbs.count = 0;
  const og = new THREE.BufferGeometry();
  og.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ORB_N * 3), 3));
  _orbGlow = new THREE.Points(og, new THREE.PointsMaterial({ map: _halo.material.map, color: 0xFF6FA8, size: 4, transparent: true,
    opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  _orbGlow.frustumCulled = false;
  _eph = new THREE.InstancedMesh(_ephGeo(), new THREE.MeshBasicMaterial({ color: COL_EPH, side: THREE.DoubleSide, fog: false }), EPH_N);
  _eph.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _eph.frustumCulled = false;
  _eph.count = 0;
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(IN_N * 3), 3));
  _plank = new THREE.Points(pg, new THREE.PointsMaterial({ map: _halo.material.map, color: 0xFFD6E6, size: 1.4, transparent: true,
    opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  _plank.frustumCulled = false;
  _plank.visible = false;
  // L'onde : une sphère qui ne se voit que par son bord.
  _wave = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying float vRim;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vRim = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uK; varying float vRim;
      void main() { gl_FragColor = vec4(mix(vec3(1.0, 0.44, 0.66), vec3(0.49, 1.0, 0.88), vRim) * pow(vRim, 3.0) * uK, 1.0); }`,
  }));
  _wave.frustumCulled = false;
  _wave.visible = false;
  scene.add(_orbs, _orbGlow, _eph, _plank, _wave);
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

  _lobeT  = Array.from({ length: LOBES }, () => _target(LOBE_HULL, 200, COL_LOBE));
  _gonadT = Array.from({ length: 4 }, () => _target(GONAD_HULL, 300, COL_GONAD));
  _ephs   = Array.from({ length: EPH_N }, () => ({ tgt: _target(1, 100, COL_EPH), on: false, born: 0, p0: new THREE.Vector3(), sp: new THREE.Vector3() }));
  resetMeduse();
}

// Après un saut dans le morceau : tout ce qu'on lui avait arraché repousse.
export function resetMeduse() {
  _exploded = false; _burstT = -1; _swellT = _boomT = Infinity; _puff = -1;
  _phaseT = -1; _activeLobes = []; _camSnap = _litSnap = true; _plankOn = false;
  for (const s of _shots) { s.on = false; s.done = 0; }
  for (const s of _volley) { s.done = 0; s.toned = false; }
  for (const e of _ephs) e.on = false;
  if (_burst) _burst.count = 0;
  for (const t of meduseTargets) { t.alive = false; t.dead = false; t.hull = t.hull0; }
}

function _phase(t) {
  let k = null;
  for (const x of _keys) if (x.t <= t) k = x;
  return k && k.phase && t < k.end ? k : null;
}

// Retourne true si une boule ou une éphyrule a touché la sonde cette image.
export function updateMeduse(dt, t, dist, playerPos, playerVel, beat) {
  if (!_group) return false;
  _lastT = t;
  if (!_exploded && _boomT === Infinity && t >= _explodeT - SWELL_BEATS * _beatLen) _swell(t);
  if (t >= _boomT && !_exploded) _explode();
  _updateBurst(t);
  const ch = _chaseAt(t);
  if (!!ch !== _chasing) { _chasing = !!ch; _setFog(_chasing); }
  const ph = _phase(t);
  _dark = ph?.phase === 'dark';
  if (_exploded || (t < _startT && !ch)) {
    for (const x of meduseTargets) x.alive = false;
    for (const e of _ephs) e.on = false;
    _group.visible = false; _eph.count = 0;
    _light.intensity = _exploded && _burstT >= 0 ? L_BOOM * Math.exp(-(t - _burstT) * 1.5) : 0;
    meduseLit = 0; meduseGlow = _exploded && _burstT >= 0 ? 1.2 * Math.exp(-(t - _burstT) * 0.8) : 0;
    _orbs.count = 0; _orbGlow.geometry.setDrawRange(0, 0);
    _plank.visible = _wave.visible = false; meduseWave.k = 0;
    return false;
  }
  _group.visible = true;
  const fight = !ch && t >= _fightT;
  if (fight) { _frame(dist); _toWorld(_relOf(_herAt(t, _her), _a), _base); }

  const heart = ph?.phase === 'heart';
  const sw = t >= _swellT ? Math.min(1, (t - _swellT) / (_boomT - _swellT)) : 0, swe = sw * sw;
  const sp = (t / SWIM_T) % 1, swim = sp < SWIM_IN ? Math.sin(sp / SWIM_IN * Math.PI / 2) : 1 - _ease((sp - SWIM_IN) / (1 - SWIM_IN));
  // Sa lumière : la lueur grandit pendant la chute ; au combat, allumée ou éteinte, un éclair à chaque tir, un grand en se rallumant.
  let lunge = 0;
  for (const s of _volley) { const db = (t - s.t) / _beatLen; if (db > -0.15 && db < 0.5) lunge = Math.max(lunge, 1 - Math.abs(db) / 0.5); }
  const relight = ph && ph.phase !== 'dark' ? Math.exp(-(t - ph.t) / (0.6 * _beatLen)) : 0;
  const rise = 0.55 * _ease(Math.min(1, (t - _startT) / (GLOW_RISE * _beatLen)));
  // Avant le drop : elle se ramasse en inspirant, bat sur les temps de la relance, puis l'éclair de l'onde.
  const inK = t >= _inhaleT && t < _waveT ? _smooth(_inhaleT, _waveT, t) : 0, beatK = _countBeat(t);
  const wv = t >= _waveT ? Math.exp(-(t - _waveT) / (0.4 * WAVE_T)) : 0;
  const litT = ch ? ch.fade : !ph ? rise * (1 - 0.5 * inK) : _dark ? 0.04 : 1;
  _litS += (litT - _litS) * Math.min(1, dt * (litT > _litS ? 12 : 2.5));
  if (_litSnap) { _litS = litT; _litSnap = false; }
  const lit = _litS;
  meduseLit = fight || !ch ? lit : 0;
  // L'eau prend son rose au fond de la fosse ; au tombant, l'eau encore claire, à peine.
  meduseGlow = ch ? 0 : Math.min(1, (0.25 * lit + 0.3 * lunge) * (t >= _followT ? 1 : 0.3) + 0.4 * beatK + 0.7 * wv);
  _gU.value = ch ? lit * (0.45 + 0.25 * swim + 0.4 * ch.lunge) : lit * (0.55 + 0.25 * swim + 0.6 * swe) + 0.9 * lunge + 0.8 * relight + 0.8 * beatK + 1.2 * wv;
  _bellMat.opacity = ch ? 0.35 + 0.53 * lit : 0.22 + 0.62 * lit + 0.3 * lunge + 0.3 * beatK;
  _halo.material.opacity = lit * (0.6 + 0.3 * swim) + 0.6 * lunge + 0.5 * beatK + wv;
  _halo.scale.setScalar(3.5 + swim + 2.5 * swe);
  _fil.material.opacity = ch ? 0.75 : 0.1 + 0.65 * lit + 0.3 * lunge;

  // Elle flotte et se contracte en nageant (l'ombrelle s'aplatit, les filaments remontent un peu).
  const pulse = swim * (1 - sw);
  if (ch) _placeChase(t, dist, ch);
  else {
    _group.position.copy(fight ? _base : _site).setY((fight ? _base.y : _site.y) + Math.sin(t * 0.45) * 1.5);
    _group.rotation.set(0, t * 0.05, 0);
    _group.scale.setScalar(_scale);
  }
  _light.position.copy(_group.position);
  if (ch) { _light.distance = 70; _light.decay = 1.1; _light.intensity = 70 * (0.6 + 0.4 * swim + 0.6 * ch.lunge) * ch.fade; }
  else { _light.distance = L_DIST; _light.decay = L_DECAY; _light.intensity = lit * (L_LIT + L_SWIM * swim) + L_LUNGE * lunge + L_RELIGHT * (relight + beatK) + L_WAVE * wv; }
  if (sw > 0) _group.position.add(_d.set(Math.sin(t * 47), Math.sin(t * 53 + 1), Math.sin(t * 61 + 2)).multiplyScalar(SWELL_SHAKE * _group.scale.x * swe));
  _group.children[0].scale.set(1 + 0.06 * pulse, 1 - 0.12 * pulse, 1 + 0.06 * pulse).multiplyScalar(1 + SWELL_GROW * swe);
  if (sw > 0) {
    const k = Math.floor((t - _swellT) / _beatLen);
    if (k !== _puff) {
      _puff = k;
      floraBurst(_group.position, [0xFF94BE, 0xFFD6E6, 0x7CFFE0, 0xFFFFFF], { n: 30 + 30 * sw, speed: 9 + 10 * sw, size: 2.2, petals: false, dust: true });
      playTone(147 * 2 ** ((k % SWELL_BEATS) * 4 / 12), { dur: 0.35, vol: 0.1 + 0.03 * (k % SWELL_BEATS), type: 'triangle', cutoff: 2400 });   // ré, puis une tierce par temps
    }
  }
  _group.updateMatrixWorld();
  let hit = false;
  if (ch) hit = _updateOrbs(t, dist, playerPos, beat);
  else if (fight) hit = _updateVolley(t, playerPos, beat);
  else { _orbs.count = 0; _orbGlow.geometry.setDrawRange(0, 0); }
  if (fight) _updateBreath(t, dt);

  // Allumée : les deux lobes du côté de la sonde, choisis en se rallumant ; ceux qu'on rate restent pour la fois suivante.
  // Plus d'allumages que de paires de lobes : s'il en manque, ceux qu'on a abattus repoussent.
  if (ph?.phase === 'lit' && _phaseT !== ph.t) {
    _phaseT = ph.t;
    for (const l of _lobeT.filter(l => l.dead).slice(0, Math.max(0, LIT_LOBES - _lobeT.filter(l => !l.dead).length))) { l.dead = false; l.hull = l.hull0; }
    _activeLobes = _lobeT.filter(l => !l.dead).sort((x, y) => x.pos.distanceToSquared(playerPos) - y.pos.distanceToSquared(playerPos)).slice(0, LIT_LOBES);
  }
  // Bord : festons pâles, lobes plus grands ; les lobes du moment s'allument, ceux qu'on a abattus ont disparu.
  let n = 0;
  const bs = 1 + SWELL_GROW * swe;
  const counted = t >= _countT && t < _waveT ? 2 * (Math.floor((t - _countT) / _beatLen) + 1) : 0;
  for (let k = 0; k < SCALLOPS; k++) {
    _rim.setMatrixAt(n, petalMatrix(_L, k / SCALLOPS * TAU, -0.55 - 0.25 * pulse, 0.32 * bs, 0.22 * bs, 0, 0.97 * bs));
    _rim.setColorAt(n++, _col.setHex(COL_RIM));
  }
  for (let k = 0; k < LOBES; k++) {
    const T = _lobeT[k], a = (k + 0.5) / LOBES * TAU;
    petalMatrix(_L, a, -0.75 - 0.3 * pulse, 0.62 * bs, 0.5 * bs, -0.02, 0.95 * bs);
    // Position de la cible : le milieu du lobe, dans le monde.
    T.pos.set(Math.cos(a) * 1.15 * bs, -0.28, Math.sin(a) * 1.15 * bs).applyMatrix4(_group.matrixWorld);
    T.alive = ph?.phase === 'lit' && _activeLobes.includes(T) && !T.dead && !sw;
    if (T.dead) continue;
    _rim.setMatrixAt(n, _L);
    const on = T.alive || COUNT_ORDER.indexOf(k) < counted;
    _rim.setColorAt(n++, _col.setHex(on ? COL_LOBE : COL_RIM).lerp(WHITE, T.alive ? 0.3 + 0.5 * swim : on ? 0.4 + 0.6 * beatK : 0));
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
    T.alive = heart && !T.dead && !sw;
    if (T.dead) continue;
    _gonads.setMatrixAt(g, _W.compose(_a, _q, _s.setScalar(bs * (1 + (heart ? 0.15 : 0.05) * swim))));
    _gonads.setColorAt(g++, _col.setHex(COL_GONAD).lerp(WHITE, heart ? 0.2 + 0.4 * swim : 0));
  }
  _gonads.count = g;
  _gonads.instanceMatrix.needsUpdate = true; _gonads.instanceColor.needsUpdate = true;

  for (let k = 0; k < 4; k++) _arms[k].rotation.set(Math.sin(t * 0.7 + k) * 0.08, Math.sin(t * 0.3 + k) * 0.2, Math.cos(t * 0.6 + k) * 0.08);
  _updateFilaments(t, pulse);
  hit = _updateEphyrae(t, playerPos, beat) || hit;
  return hit;
}

// La caméra du combat : elle la suit (angle, hauteur, distance, cadrage) avec un léger retard, longue focale ; au cœur,
// elle monte et recule pour voir les gonades. w : part de cette pose sur celle des cues (entrée au repère `follow`, au fond
// de la fosse, sortie après l'explosion) ; kick : secousse (les temps de la relance). null hors du combat. Pose de
// camera.js (yaw : 0 = derrière la sonde, regard vers l'avant).
export function medusePose(t, dt) {
  const bar = 4 * _beatLen;
  if (!_places.length || t < _followT - bar / 2 || t > _explodeT + 3 * bar) { _camSnap = true; return null; }
  _herAt(t, _her);
  if (_camSnap) { Object.assign(_cam, _her); _camSnap = false; }
  const k = Math.min(1, dt * CAM_LAG);
  for (const key of ['th', 'h', 'R', 'fr']) _cam[key] += (_her[key] - _cam[key]) * k;
  const heartT = _keys.find(x => x.phase === 'heart')?.t ?? Infinity, hk = _smooth(heartT - bar * 0.1, heartT + bar * 0.9, t);
  const el = Math.atan2(_cam.h, _cam.R) / D2R;
  _pose.w = _smooth(_followT - bar / 2, _followT + bar / 2, t) * (1 - _smooth(_explodeT + bar, _explodeT + 3 * bar, t));
  _pose.yaw = (_cam.th + _cam.fr) / D2R;
  _pose.pitch = Math.max(-28, Math.min(58, CAM_PITCH - 1.1 * el + CAM_HEART_PITCH * hk));
  _pose.dist = CAM_DIST + CAM_HEART_DIST * hk;
  _pose.look = _cam.R * 0.5;
  _pose.lookUp = AIM_Y / 2 + _cam.h * 0.5;
  _pose.fov = CAM_FOV;
  // Elle inspire : le champ s'ouvre d'autant qu'elle approche, elle garde la taille qu'elle avait au repère `inhale`.
  if (t >= _inhaleT && t < _waveT) {
    const f0 = Math.tan((FOV_BASE + CAM_FOV) * D2R / 2), d = Math.hypot(_her.R, _her.h) + CAM_DIST;
    _pose.fov = 2 * Math.atan(f0 * _inD0 / d) / D2R - FOV_BASE;
  }
  _pose.kick = COUNT_KICK * _countBeat(t);
  return _pose;
}

// Les temps de la relance (repère `count`) : 1 sur chaque temps, qui retombe ; les temps faibles, moins.
function _countBeat(t) {
  const b = (t - _countT) / _beatLen;
  return b >= 0 && t < _waveT ? Math.exp(-(b % 1) * 5) * (Math.floor(b) % 2 ? 0.6 : 1) : 0;
}

// Le plancton aspiré pendant qu'elle inspire, puis soufflé par l'onde quand elle le rattrape ; l'onde elle-même.
function _updateBreath(t, dt) {
  const on = t >= _inhaleT && t < _waveT + WAVE_T;
  _plank.visible = on;
  const u = (t - _waveT) / WAVE_T;
  _wave.visible = u >= 0 && u < 1;
  meduseWave.k = _wave.visible ? 1 - u : 0;
  if (!on) { _plankOn = false; return; }
  const her = _group.position, r = WAVE_R * (1 - (1 - Math.min(1, Math.max(0, u))) ** 2);
  if (_wave.visible) {
    _wave.position.copy(her); _wave.scale.setScalar(Math.max(1, r));
    _wave.material.uniforms.uK.value = (1 - u) * Math.min(1, u * 20);
    meduseWave.c.copy(her); meduseWave.r = r;
  }
  const a = _plank.geometry.attributes.position.array, eat = IN_EAT * _scale;
  const spawn = i => _toWorld(_c.set((Math.random() * 2 - 1) * IN_BOX[0], MID + (Math.random() * 2 - 1) * IN_BOX[1], (Math.random() * 2 - 1) * IN_BOX[2]), _b).toArray(a, i * 3);
  if (!_plankOn) { _plankOn = true; for (let i = 0; i < IN_N; i++) spawn(i); }
  const k = _smooth(_inhaleT, _waveT, t), v = u < 0 ? IN_V * (0.15 + 0.85 * k * k) : -260 * Math.exp(-u * 3);
  for (let i = 0; i < IN_N; i++) {
    _b.fromArray(a, i * 3);
    _d.copy(her).sub(_b);
    const len = _d.length();
    if (u < 0 && len < eat) { spawn(i); continue; }
    if (u >= 0 && len > r) continue;
    _b.addScaledVector(_d, v * dt / Math.max(len, 1e-3)).toArray(a, i * 3);
  }
  _plank.geometry.attributes.position.needsUpdate = true;
  _plank.material.opacity = 0.9 * _smooth(_inhaleT, _inhaleT + 2 * _beatLen, t) * (1 - _smooth(_waveT, _waveT + WAVE_T, t));
}

// Esquive seule : la poursuite, et le combat quand elle est éteinte.
export const meduseDodging = () => _chasing || (_dark && !_exploded);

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

// Ses boules de la poursuite : elles partent de sous l'ombrelle et arrivent sur la sonde FLY temps plus tard, dans le
// repère du rail (elles suivent la course) ; celle qui touche s'éteint, les autres filent devant. Retourne true si l'une touche.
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

// Ses boules du combat, dans le repère du rail (_frame de l'image) : de là où elle était au tir vers le point visé. À
// l'arrivée, touche si la sonde est sur la trajectoire (écart mesuré en travers de la boule) ; les autres continuent un
// peu, pas jusqu'à la caméra. Retourne true si l'une touche.
function _updateVolley(t, playerPos, beat) {
  _probe.copy(playerPos).sub(_anchor);
  _probe.set(_probe.dot(_right), _probe.y, _probe.dot(_fwd));
  const gp = _orbGlow.geometry.attributes.position.array;
  let n = 0, hit = false;
  for (const s of _volley) {
    const u = (t - s.t) / (s.fly * _beatLen);
    if (u < 0) { s.done = 0; s.toned = false; continue; }
    if (u > 1.15 || s.done === 2) continue;
    if (!s.toned) { s.toned = true; if (u < 0.1) playTone(440, { dur: 0.2, vol: 0.06, type: 'triangle', to: 660, cutoff: 1800 }); }
    if (u >= 1 && !s.done) {
      _d.copy(_probe).sub(s.aim); _d.addScaledVector(s.dir, -_d.dot(s.dir));
      s.done = _d.length() < HIT_R ? 2 : 1;
      if (s.done === 2) { hit = true; continue; }
    }
    if (n >= ORB_N) continue;
    _toWorld(_c.copy(s.from).lerp(s.aim, u), _b);
    _orbs.setMatrixAt(n, _W.compose(_b, _q.identity(), _s.setScalar(0.8 + 0.12 * beat)));
    _b.toArray(gp, n * 3);
    n++;
  }
  _orbs.count = n;
  if (n) _orbs.instanceMatrix.needsUpdate = true;
  _orbGlow.geometry.setDrawRange(0, n);
  _orbGlow.geometry.attributes.position.needsUpdate = true;
  return hit;
}

// Ses éphyrules : elles s'écartent du lobe abattu puis plongent sur la sonde en EPH_B temps, dans le repère du rail ;
// éteinte, elle les rappelle (elles se dissolvent). Retourne true si l'une touche.
function _updateEphyrae(t, playerPos, beat) {
  let n = 0, hit = false;
  if (_dark || _exploded || _swellT <= t) {
    for (const e of _ephs) if (e.on) { if (e.tgt.alive) floraBurst(e.tgt.pos, [COL_EPH, 0xFFFFFF], { n: 10, speed: 6 }); e.on = false; e.tgt.alive = false; }
    _eph.count = 0;
    return false;
  }
  _probe.copy(playerPos).sub(_anchor);
  _probe.set(_probe.dot(_right), _probe.y, _probe.dot(_fwd));
  for (const e of _ephs) {
    if (!e.on) continue;
    const u = (t - e.born) / (EPH_B * _beatLen);
    if (u < -0.5) { e.on = false; e.tgt.alive = false; continue; }   // un saut en arrière
    if (u < 0) { e.tgt.alive = false; continue; }                   // les suivantes partent un peu après la première
    if (e.tgt.dead || u >= 1) { if (!e.tgt.dead) hit = true; e.on = false; e.tgt.alive = false; continue; }
    e.tgt.alive = true;
    _c.copy(e.p0).lerp(e.sp, Math.min(1, u * 2)).lerp(_d.copy(e.sp).lerp(_probe, u), u);
    _toWorld(_c, e.tgt.pos);
    _eph.setMatrixAt(n++, _W.compose(e.tgt.pos, _q.copy(camera.quaternion).multiply(_qz.setFromAxisAngle(_Z, t * 3 + n)), _s.setScalar(EPH_S * (1 + 0.15 * beat))));
  }
  _eph.count = n;
  if (n) _eph.instanceMatrix.needsUpdate = true;
  return hit;
}
const _qz = new THREE.Quaternion(), _Z = new THREE.Vector3(0, 0, 1);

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

const _wp = new THREE.Vector3(), _wr = new THREE.Vector3(), _dd = new THREE.Vector3(), _base = new THREE.Vector3();

// onKill des cibles (combat.js) : un lobe, une gonade, une éphyrule.
function _killed(tgt) {
  tgt.dead = true;
  if (_lobeT.includes(tgt)) {
    floraBurst(tgt.pos, [COL_LOBE, COL_RIM, 0x7CFFE0], { n: 60, speed: 10, size: 1.8, petals: false, dust: true });
    playTone(110, { dur: 0.6, vol: 0.16, type: 'sawtooth', to: 37, cutoff: 900 });
    // Ses éphyrules : elles partent du lobe, dans le repère du rail (celui de l'image, posé par updateMeduse).
    _probe.copy(tgt.pos).sub(_anchor);
    _probe.set(_probe.dot(_right), _probe.y, _probe.dot(_fwd));
    let j = 0;
    for (const e of _ephs) {
      if (e.on || j >= EPH_PER_LOBE) continue;
      e.on = true; e.born = _lastT + j * 0.06 * _beatLen; e.tgt.dead = false; e.tgt.hull = 1;
      e.p0.copy(_probe);
      e.sp.set(Math.random() * 2 - 1, Math.random() * 1.4 - 0.4, Math.random() * 2 - 1).normalize().multiplyScalar(EPH_SPREAD).add(_probe);
      e.tgt.pos.copy(tgt.pos);
      j++;
    }
    return;
  }
  if (_gonadT.includes(tgt)) {
    floraBurst(tgt.pos, [COL_GONAD, 0xFFFFFF, 0xFF6FA8], { n: 50, speed: 9, size: 1.6, petals: false, dust: true });
    playTone(165, { dur: 0.5, vol: 0.14, type: 'triangle', to: 55, cutoff: 1200 });
    // Le cœur abattu : elle gonfle dès maintenant, et éclate sur le repère.
    if (_gonadT.every(g => g.dead) && _boomT === Infinity) _swell(_lastT);
    return;
  }
  floraBurst(tgt.pos, [COL_EPH, 0xFFFFFF], { n: 14, speed: 8, size: 1.2, petals: false, dust: true });
}

function _swell(t) {
  _swellT = t; _boomT = _explodeT;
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
  for (const im of [_burst, _orbs, _orbGlow, _eph, _plank, _wave]) {
    if (!im) continue;
    scene.remove(im);
    im.geometry.dispose(); im.material.dispose();
  }
  if (_light) { scene.remove(_light); _light.dispose(); }
  _group = _bellMat = _rim = _gonads = _fil = _halo = _burst = _light = _orbs = _orbGlow = _eph = _plank = _wave = null; _arms = [];
  _inhaleT = _countT = _waveT = Infinity; meduseWave.k = 0;
  _path = null; _chase = null; _shots = []; _volley = []; _places = []; _keys = []; _chasing = false; _dark = false; _bp.length = 0; _burstT = -1;
  meduseTargets.length = 0; _lobeT = []; _gonadT = []; _ephs = [];
  meduseGlow = meduseLit = 0;
}
