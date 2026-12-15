// Mercenaires, animaux du glacier, bateaux, hélico et ravitaillements du mode de tir de l'île.
// Construction et rendu seulement ; leur comportement est dans index.js.
//
// Budget : chaque silhouette tient en trois appels de rendu au plus — corps,
// jambes, marques — quel que soit le nombre d'individus. Une silhouette = des
// formes fusionnées en une géométrie à couleurs de sommets, sans squelette : la
// marche est un balancement des jambes dans la matrice d'instance.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene } from '../../world.js';

const GUN  = 0x1C1C1C, DARK = 0x2A2A30;
const HULL = 0x2B2F33, CABIN = 0xD8D2C0, GLASS = 0x223344, STRIPE = 0x8A1E1E, HELI = 0x3C4433;
// Repère d'une partie peinte par la teinte d'instance (droïdes) ou par la couleur du rôle (filaires).
const TINT = 0xFFFFFF;

const _dummy = new THREE.Object3D();
const _col   = new THREE.Color();
const _v     = new THREE.Vector3();
const _v2    = new THREE.Vector3();
const _q     = new THREE.Quaternion();
const _m4    = new THREE.Matrix4();
const _one   = new THREE.Vector3(1, 1, 1);
const _zAxis = new THREE.Vector3(0, 0, 1);

function _paint(g, col) {
  const c = new THREE.Color(col), n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function _part(w, h, d, x, y, z, col, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return _paint(g, col);
}

// Une forme quelconque : rotation X, échelle, puis position.
function _shape(geo, col, x, y, z, { rx = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  if (rx) geo.rotateX(rx);
  geo.scale(sx, sy, sz);
  geo.translate(x, y, z);
  return _paint(geo, col);
}

// Arêtes d'une forme en barres fines : contrairement aux lignes (1 px, hors
// InstancedMesh), elles ont une épaisseur et s'instancient comme le reste.
function _edges(geo, t) {
  const e = new THREE.EdgesGeometry(geo), p = e.attributes.position, bars = [];
  for (let i = 0; i < p.count; i += 2) {
    _v.fromBufferAttribute(p, i); _v2.fromBufferAttribute(p, i + 1);
    const bar = new THREE.BoxGeometry(t, t, _v.distanceTo(_v2) + t);
    _q.setFromUnitVectors(_zAxis, _v2.clone().sub(_v).normalize());
    bar.applyMatrix4(_m4.compose(_v.add(_v2).multiplyScalar(0.5), _q, _one));
    bars.push(_paint(bar, TINT));
  }
  e.dispose();
  return bars;
}

function _merge(parts) {
  const flat = parts.map(p => p.index ? p.toNonIndexed() : p);
  const g = mergeGeometries(flat);
  new Set([...parts, ...flat]).forEach(p => p.dispose());
  return g;
}

// ── SILHOUETTES ─────────────────────────────────────────────────────────────
// Face avant = +Z local. body : le corps (couleurs de sommets) ; legs : une jambe,
// pivot à la hanche (null = pas de jambes, il avance en sautillant) ; hips : une hanche
// par jambe [x, y, z] et gait leur décalage de phase (par défaut deux jambes en ±hipX,
// les quadrupèdes en ont quatre, au trot : diagonales ensemble) ; pivot : hauteur du
// centre de rotation quand il bascule (le glyptodonte roulé en boule) ; mark : les
// parties lumineuses à la couleur du rôle (null = c'est le corps qui la porte).
// tint : 'paint' = le corps prend une teinte d'instance (droïdes), 'role' = la
// couleur du rôle (filaires), sinon blanc.
function _human() {
  const BLACK = 0x1E1E24, VEST = 0x34343C, SKIN = 0xB98563;
  return {
    body: _merge([
      _part(0.62, 0.72, 0.36, 0, 1.28, 0, BLACK),
      _part(0.66, 0.42, 0.40, 0, 1.34, 0, VEST),
      _part(0.60, 0.18, 0.34, 0, 0.98, 0, VEST),
      _part(0.32, 0.34, 0.32, 0, 1.86, 0, SKIN),
      _part(0.16, 0.16, 0.55,  0.34, 1.42, 0.22, BLACK),
      _part(0.16, 0.16, 0.55, -0.34, 1.42, 0.22, BLACK),
      _part(0.09, 0.14, 0.95, 0.12, 1.45, 0.55, 0x0C0C0C),
    ]),
    legs: _merge([_part(0.24, 0.80, 0.26, 0, -0.40, 0, 0x26262C), _part(0.26, 0.16, 0.34, 0, -0.84, 0.04, 0x0C0C0C)]),
    mark: _merge([
      _part(0.36, 0.10, 0.36, 0, 2.06, 0, TINT),
      _part(0.20, 0.20, 0.14, -0.34, 1.42, 0.06, TINT),
      _part(0.20, 0.20, 0.14,  0.34, 1.42, 0.06, TINT),
    ]),
    hipY: 0.92, hipX: 0.15, lit: true,
  };
}

// Les droïdes de la ville, repeints : rouge, jaune ou bleu selon l'individu (teinte d'instance).
function _droid() {
  return {
    body: _merge([
      _part(0.72, 0.95, 0.44, 0, 1.38, 0, TINT),
      _part(0.3, 0.18, 0.5, -0.48, 1.82, 0, DARK), _part(0.3, 0.18, 0.5, 0.48, 1.82, 0, DARK),
      _part(0.18, 0.18, 0.6, -0.44, 1.5, 0.28, TINT), _part(0.18, 0.18, 0.6, 0.44, 1.5, 0.28, TINT),
      _part(0.5, 0.42, 0.44, 0, 2.1, 0, TINT),
      _part(0.03, 0.45, 0.03, 0.18, 2.5, -0.1, DARK),
      _part(0.5, 0.6, 0.25, 0, 1.45, -0.34, DARK),
      _part(0.1, 0.14, 1.05, 0.2, 1.52, 0.6, GUN),
    ]),
    legs: _merge([_part(0.24, 0.9, 0.24, 0, -0.45, 0, TINT), _part(0.28, 0.12, 0.32, 0, -0.86, 0.03, DARK)]),
    mark: _merge([
      _part(0.38, 0.09, 0.06, 0, 2.12, 0.23, TINT),
      _part(0.5, 0.08, 0.46, 0, 1.5, 0, TINT),
      _part(0.08, 0.08, 0.08, 0.18, 2.74, -0.1, TINT),
    ]),
    hipY: 0.9, hipX: 0.2, lit: true, tint: 'paint',
  };
}

// Le langage du joueur (sphères), en kaki ; pas de jambes : il avance par bonds.
function _soft() {
  const O = 0x5E6B3A, S = 0x9C9466, D = 0x3A4228;
  return {
    body: _merge([
      _shape(new THREE.IcosahedronGeometry(0.62, 1), O, 0, 0.72, 0, { sy: 1.12, sz: 0.95 }),
      _shape(new THREE.TorusGeometry(0.6, 0.07, 6, 18), D, 0, 0.62, 0, { rx: Math.PI / 2 }),
      _shape(new THREE.IcosahedronGeometry(0.36, 1), S, 0, 1.55, 0),
      _shape(new THREE.SphereGeometry(0.4, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), D, 0, 1.6, 0),
      _shape(new THREE.IcosahedronGeometry(0.16, 0), O, 0.55, 0.95, 0.25),
      _part(0.1, 0.14, 1.0, 0.45, 1.0, 0.55, GUN),
    ]),
    legs: null,
    mark: _merge([_shape(new THREE.TorusGeometry(0.35, 0.055, 6, 18), TINT, 0, 1.55, 0, { rx: Math.PI / 2 })]),
    lit: true,
  };
}

// Façon Rez : volumes sombres, arêtes et noyau à la couleur du rôle. Tête grosse, buste fin.
function _wire() {
  const FILL = 0x0B0B14, T = 0.035;
  const solid = (geo, x, y, z) => { geo.translate(x, y, z); return [_paint(geo, FILL), ..._edges(geo, T)]; };
  const legGeo = new THREE.BoxGeometry(0.16, 0.82, 0.18).translate(0, -0.41, 0);
  return {
    body: _merge([
      ...solid(new THREE.BoxGeometry(0.46, 0.6, 0.3), 0, 1.22, 0),
      ...solid(new THREE.OctahedronGeometry(0.42), 0, 1.98, 0),
      ...solid(new THREE.BoxGeometry(0.12, 0.12, 0.5), -0.3, 1.4, 0.2),
      ...solid(new THREE.BoxGeometry(0.12, 0.12, 0.5), 0.3, 1.4, 0.2),
      ...solid(new THREE.BoxGeometry(0.07, 0.1, 0.9), 0.1, 1.42, 0.55),
      _shape(new THREE.OctahedronGeometry(0.12), TINT, 0, 1.26, 0.17),
    ]),
    legs: _merge([_paint(legGeo, FILL), ..._edges(legGeo, T)]),
    mark: null,
    hipY: 0.86, hipX: 0.13, lit: false, tint: 'role',
  };
}

// Totem tiki : bois sculpté, grand masque aux yeux et bouche lumineux. Il se
// décompose en deux (tête volante, corps sans tête) quand on abat un marcheur.
const TIKI_W = 0x6B4A2E, TIKI_W2 = 0x8A6440, TIKI_L = 0x3E5A2A;
const TIKI_HEAD_Y = 2.05;   // hauteur du masque sur le totem entier

// Le masque, centré en (0, y) : face, nez, plumes ; et ses lumières (yeux, bouche).
function _tikiMask(y) {
  return {
    wood: [
      _part(0.82, 1.0, 0.32, 0, y, 0.08, TIKI_W2),
      _part(0.12, 0.3, 0.1, 0, y, 0.28, TIKI_W),
      _part(0.08, 0.35, 0.08, -0.28, y + 0.65, 0.05, TIKI_L), _part(0.08, 0.35, 0.08, 0, y + 0.65, 0.05, TIKI_L),
      _part(0.08, 0.35, 0.08, 0.28, y + 0.65, 0.05, TIKI_L),
    ],
    glow: [
      _part(0.2, 0.14, 0.06, -0.2, y + 0.2, 0.25, TINT), _part(0.2, 0.14, 0.06, 0.2, y + 0.2, 0.25, TINT),
      _part(0.46, 0.12, 0.06, 0, y - 0.25, 0.25, TINT),
    ],
  };
}

function _tikiTorso(gun) {
  return [
    _part(0.7, 0.32, 0.5, 0, 0.78, 0, TIKI_L),
    _part(0.6, 0.7, 0.42, 0, 1.25, 0, TIKI_W),
    _part(0.16, 0.16, 0.55, -0.4, 1.42, 0.22, TIKI_W), _part(0.16, 0.16, 0.55, 0.4, 1.42, 0.22, TIKI_W),
    ...(gun ? [_part(0.1, 0.14, 1.0, 0.15, 1.45, 0.6, GUN)] : []),
  ];
}

function _tiki() {
  const mask = _tikiMask(TIKI_HEAD_Y);
  return {
    body: _merge([..._tikiTorso(true), ...mask.wood]),
    legs: _part(0.22, 0.7, 0.22, 0, -0.35, 0, TIKI_W),
    mark: _merge(mask.glow),
    hipY: 0.7, hipX: 0.17, lit: true,
  };
}

// Tête volante : le masque seul, avec deux feuilles en guise d'ailes.
function _tikiHead() {
  const mask = _tikiMask(0);
  return {
    body: _merge([...mask.wood, _part(0.7, 0.06, 0.34, -0.7, 0.1, 0, TIKI_L, 0.3), _part(0.7, 0.06, 0.34, 0.7, 0.1, 0, TIKI_L, -0.3)]),
    legs: null,
    mark: _merge(mask.glow),
    lit: true, flies: true,
  };
}

// Corps sans tête : il fonce sur le joueur. Le cou brille à la couleur du rôle.
function _tikiBody() {
  return {
    body: _merge(_tikiTorso(false)),
    legs: _part(0.22, 0.7, 0.22, 0, -0.35, 0, TIKI_W),
    mark: _merge([_part(0.36, 0.12, 0.3, 0, 1.66, 0, TINT)]),
    hipY: 0.7, hipX: 0.17, lit: true,
  };
}

// ── ÈRE GLACIAIRE (mission 4) ───────────────────────────────────────────────
// Stylisés comme le reste : volumes simples à aplats, la lumière du rôle sur les
// yeux, l'échine, les bois, la corne ou les défenses.
const TROT = [0, Math.PI, Math.PI, 0];
const _quad = (hx, hy, zf, zb) => [[-hx, hy, zf], [hx, hy, zf], [-hx, hy, zb], [hx, hy, zb]];
const _eyes = (x, y, z, w = 0.07) => [_part(w, w * 0.7, 0.04, -x, y, z, TINT), _part(w, w * 0.7, 0.04, x, y, z, TINT)];

// Loup : gris-bleu, yeux et échine lumineux. Chasse en meute.
function _wolf() {
  const F = 0x8C96A6, D = 0x5E6676, L = 0xC8CED8;
  return {
    body: _merge([
      _part(0.46, 0.46, 1.25, 0, 0.86, -0.05, F),
      _part(0.54, 0.56, 0.5, 0, 0.92, 0.42, F),
      _part(0.4, 0.2, 0.9, 0, 0.66, 0, L),
      _part(0.34, 0.34, 0.44, 0, 1.12, 0.82, F),
      _part(0.2, 0.17, 0.34, 0, 1.04, 1.16, D),
      _part(0.08, 0.16, 0.06, -0.1, 1.36, 0.72, D), _part(0.08, 0.16, 0.06, 0.1, 1.36, 0.72, D),
      _shape(new THREE.BoxGeometry(0.13, 0.13, 0.62), F, 0, 0.84, -0.86, { rx: 0.55 }),
    ]),
    legs: _part(0.12, 0.62, 0.13, 0, -0.31, 0, D),
    mark: _merge([..._eyes(0.09, 1.19, 1.05), _part(0.07, 0.05, 1.0, 0, 1.1, 0.05, TINT)]),
    hips: _quad(0.16, 0.62, 0.42, -0.46), gait: TROT, lit: true,
  };
}

// Smilodon : blanc comme la neige (on le voit mal), seuls les yeux brillent. Crocs en sabre.
function _smilodon() {
  const F = 0xEEF1F4, C = 0xDCD6C8, D = 0xB9B4AA;
  return {
    body: _merge([
      _part(0.58, 0.56, 1.3, 0, 0.92, -0.05, F),
      _part(0.64, 0.66, 0.55, 0, 1.0, 0.45, F),
      _part(0.46, 0.22, 0.9, 0, 0.68, 0, C),
      _part(0.44, 0.4, 0.44, 0, 1.16, 0.92, F),
      _part(0.3, 0.16, 0.24, 0, 1.0, 1.16, C),
      _part(0.05, 0.32, 0.05, -0.09, 0.86, 1.22, 0xFFFFFF), _part(0.05, 0.32, 0.05, 0.09, 0.86, 1.22, 0xFFFFFF),
      _part(0.1, 0.1, 0.06, -0.15, 1.4, 0.84, D), _part(0.1, 0.1, 0.06, 0.15, 1.4, 0.84, D),
      _shape(new THREE.BoxGeometry(0.12, 0.12, 0.3), F, 0, 0.92, -0.8, { rx: 0.7 }),
    ]),
    legs: _part(0.17, 0.66, 0.18, 0, -0.33, 0, C),
    mark: _merge(_eyes(0.11, 1.24, 1.15, 0.08)),
    hips: _quad(0.2, 0.66, 0.42, -0.48), gait: TROT, lit: true,
  };
}

// Mégacéros : grand cerf, ses bois immenses brillent à la couleur du rôle.
function _megaceros() {
  const F = 0x7A5A3C, L = 0xB89A72, D = 0x4A3622;
  const antlers = [];
  for (const s of [-1, 1]) {
    antlers.push(_part(0.08, 0.08, 0.5, s * 0.25, 2.5, 0.85, TINT, s * 0.9));
    antlers.push(_part(0.8, 0.05, 0.42, s * 0.72, 2.62, 0.78, TINT, s * -0.25));
    for (let k = 0; k < 3; k++) antlers.push(_part(0.05, 0.25, 0.05, s * (0.45 + k * 0.22), 2.78, 0.95 - k * 0.08, TINT));
  }
  return {
    body: _merge([
      _part(0.52, 0.6, 1.35, 0, 1.45, 0, F),
      _part(0.42, 0.25, 1.0, 0, 1.15, 0, L),
      _shape(new THREE.BoxGeometry(0.28, 0.75, 0.3), F, 0, 1.92, 0.68, { rx: 0.5 }),
      _part(0.26, 0.28, 0.52, 0, 2.28, 0.92, F),
      _part(0.18, 0.16, 0.2, 0, 2.2, 1.22, D),
      _part(0.1, 0.12, 0.2, 0, 1.35, -0.75, L),
    ]),
    legs: _part(0.12, 1.15, 0.13, 0, -0.575, 0, D),
    mark: _merge(antlers),
    hips: _quad(0.17, 1.15, 0.5, -0.5), gait: TROT, lit: true,
  };
}

// Glyptodonte : tatou géant sous une carapace bombée (cerclée de la couleur du rôle) ;
// il s'y roule en boule pour dévaler la pente.
function _glypto() {
  const S = 0x7D7563, S2 = 0x5E5848, B = 0x4A4438;
  const knobs = [[0, 1.45, 0], [0.45, 1.25, 0.5], [-0.45, 1.25, 0.5], [0.45, 1.25, -0.5], [-0.45, 1.25, -0.5]]
    .map(([x, y, z]) => _shape(new THREE.IcosahedronGeometry(0.16, 0), S2, x, y, z));
  return {
    body: _merge([
      _shape(new THREE.SphereGeometry(0.85, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.62), S, 0, 0.62, 0, { sz: 1.25 }),
      ...knobs,
      _part(0.3, 0.26, 0.34, 0, 0.5, 1.08, B),
      _part(0.22, 0.12, 0.12, 0, 0.66, 1.15, S2),
      _part(0.16, 0.16, 0.7, 0, 0.45, -1.2, S2),
      _shape(new THREE.IcosahedronGeometry(0.22, 0), S2, 0, 0.45, -1.6),
    ]),
    legs: _part(0.2, 0.42, 0.2, 0, -0.21, 0, B),
    mark: _merge([_shape(new THREE.TorusGeometry(0.8, 0.05, 5, 24), TINT, 0, 0.42, 0, { rx: Math.PI / 2, sz: 1.25 }), ..._eyes(0.08, 0.56, 1.26, 0.05)]),
    hips: _quad(0.42, 0.42, 0.5, -0.5), gait: TROT, pivot: 0.62, lit: true,
  };
}

// Rhinocéros laineux : massif, tête basse ; la grande corne brille (orange, lourd).
function _rhino() {
  const F = 0x8A6A4A, D = 0x5A4430;
  return {
    body: _merge([
      _part(0.9, 0.9, 1.8, 0, 1.2, -0.05, F),
      _part(0.96, 0.4, 1.86, 0, 0.82, -0.05, D),
      _part(0.7, 0.5, 0.6, 0, 1.62, 0.45, F),
      _part(0.52, 0.5, 0.72, 0, 1.0, 1.15, F),
      _part(0.42, 0.34, 0.3, 0, 0.88, 1.55, D),
      _part(0.1, 0.18, 0.08, -0.18, 1.32, 0.88, D), _part(0.1, 0.18, 0.08, 0.18, 1.32, 0.88, D),
    ]),
    legs: _part(0.24, 0.72, 0.26, 0, -0.36, 0, D),
    mark: _merge([
      _shape(new THREE.ConeGeometry(0.13, 0.8, 6), TINT, 0, 1.38, 1.62, { rx: 0.55 }),
      _shape(new THREE.ConeGeometry(0.09, 0.35, 6), TINT, 0, 1.24, 1.3, { rx: 0.3 }),
      ..._eyes(0.22, 1.1, 1.32, 0.06),
    ]),
    hips: _quad(0.3, 0.72, 0.6, -0.65), gait: TROT, lit: true,
  };
}

// Ours des cavernes : énorme bosse d'épaule, yeux et croissant de poitrail lumineux.
function _bear() {
  const F = 0x5A4636, L = 0x7A6048, D = 0x3A2C22;
  return {
    body: _merge([
      _part(0.95, 0.95, 1.55, 0, 1.2, -0.05, F),
      _part(0.9, 0.55, 0.6, 0, 1.6, 0.4, F),
      _part(0.56, 0.5, 0.56, 0, 1.3, 1.0, F),
      _part(0.3, 0.26, 0.3, 0, 1.2, 1.38, L),
      _part(0.14, 0.14, 0.1, -0.2, 1.6, 0.9, D), _part(0.14, 0.14, 0.1, 0.2, 1.6, 0.9, D),
    ]),
    legs: _part(0.28, 0.75, 0.3, 0, -0.375, 0, D),
    mark: _merge([..._eyes(0.14, 1.4, 1.29, 0.08), _part(0.5, 0.12, 0.05, 0, 1.0, 0.74, TINT)]),
    hips: _quad(0.3, 0.75, 0.48, -0.55), gait: TROT, lit: true,
  };
}

// Mamouth (boss, en un seul exemplaire : makeLookGroup) : fourrure rousse, trompe, défenses
// courbes et yeux lumineux. Construit à taille d'animal, agrandi par le boss.
function _mammoth() {
  const F = 0x7A4A30, D = 0x553220;
  const tusks = [];
  for (const s of [-1, 1]) tusks.push(
    _shape(new THREE.BoxGeometry(0.15, 0.15, 0.9), TINT, s * 0.42, 1.85, 2.15, { rx: 0.7 }),
    _shape(new THREE.BoxGeometry(0.14, 0.14, 0.8), TINT, s * 0.48, 1.55, 2.75),
    _shape(new THREE.BoxGeometry(0.12, 0.12, 0.6), TINT, s * 0.45, 1.8, 3.25, { rx: -0.9 }));
  return {
    body: _merge([
      _part(1.5, 1.5, 2.4, 0, 2.2, -0.1, F),
      _part(1.62, 0.7, 2.5, 0, 1.55, -0.1, D),
      _shape(new THREE.IcosahedronGeometry(0.9, 1), F, 0, 3.0, 0.75),
      _part(1.0, 1.1, 0.9, 0, 2.55, 1.35, F),
      _shape(new THREE.IcosahedronGeometry(0.62, 1), F, 0, 3.15, 1.35),
      _part(0.12, 0.8, 0.65, -0.58, 2.6, 1.15, D), _part(0.12, 0.8, 0.65, 0.58, 2.6, 1.15, D),
      _part(0.36, 0.7, 0.36, 0, 2.0, 1.95, D),
      _shape(new THREE.BoxGeometry(0.3, 0.7, 0.3), D, 0, 1.4, 2.05, { rx: 0.15 }),
      _shape(new THREE.BoxGeometry(0.26, 0.6, 0.26), D, 0, 0.88, 2.2, { rx: 0.45 }),
      _shape(new THREE.BoxGeometry(0.24, 0.36, 0.24), D, 0, 0.6, 2.42, { rx: 1.0 }),
      _part(0.1, 0.5, 0.1, 0, 2.2, -1.35, D),
    ]),
    legs: _part(0.5, 1.45, 0.5, 0, -0.725, 0, D),
    mark: _merge([...tusks, ..._eyes(0.42, 2.75, 1.81, 0.1)]),
    hips: _quad(0.5, 1.45, 0.75, -0.9), gait: TROT, lit: true,
  };
}

// Tératornis (le vautour géant de l'ère glaciaire), pour air.js : corps, une aile (épaule en 0,
// vers +x ; l'autre est la même tournée d'un demi-tour) et le bout d'aile lumineux.
export function birdGeos() {
  const B = 0x3A2C24, H = 0xC2705A, D = 0x241A14;
  return {
    body: _merge([
      _part(0.36, 0.3, 1.2, 0, 0, 0, B),
      _part(0.22, 0.22, 0.34, 0, 0.06, 0.74, H),
      _shape(new THREE.ConeGeometry(0.07, 0.24, 5), 0xE8D8B0, 0, 0.02, 0.98, { rx: Math.PI / 2 }),
      _part(0.6, 0.05, 0.5, 0, 0.02, -0.8, D),
    ]),
    wing: _merge([_part(1.7, 0.06, 0.62, 0.85, 0, 0, B), _part(0.5, 0.05, 0.4, 1.9, 0, -0.08, D)]),
    glow: _merge([_part(0.45, 0.07, 0.16, 1.9, 0, 0.16, TINT)]),
  };
}

// ── LA STATION DE LA MONTAGNE (mission 7) ────────────────────────────────────────
// Les techniciens, cousins du mécano (mecanoMesh.js) : bidon sur roue, tête crème, livrée de la
// station délavée et rouillée. La bande du ventre dit l'élément ; les yeux et la boule d'antenne
// (marques) prennent la couleur du rôle. Validés sur la board de la station (30/10).
const LIVERY = 0x7E95A3, RUST = 0x9A5530, TDARK = 0x3A3F4A, CREAM = 0xD9D0B8, TMETAL = 0x8E96A3;
const BAND = { cle: 0xB9A27A, feu: 0xFF6A2A, glace: 0x8FE3FF, brouillard: 0xC9C2E0, eclair: 0xFFE14A };
function _limb(a, b, r, col) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, 8);
  g.applyMatrix4(_m4.compose(A.addScaledVector(d, 0.5), _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), _one));
  return _paint(g, col);
}
function _tech(kind) {
  const wheel = new THREE.TorusGeometry(0.22, 0.1, 8, 20); wheel.rotateY(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.08, 0.08, 0.24, 10); hub.rotateZ(Math.PI / 2);
  const hand = (x, y, z, r = 0.11) => _shape(new THREE.SphereGeometry(r, 10, 8), CREAM, x, y, z);
  const body = [
    _shape(wheel, TDARK, 0, 0.32, 0), _shape(hub, CREAM, 0, 0.32, 0),
    _shape(new THREE.SphereGeometry(0.46, 18, 14), LIVERY, 0, 1.15, 0, { sy: 1.12 }),
    _shape(new THREE.TorusGeometry(0.455, 0.05, 6, 28), BAND[kind], 0, 1.05, 0, { rx: Math.PI / 2 }),
    ...[[0.3, 1.38, 0.3, 0.09], [-0.34, 0.95, 0.27, 0.1], [0.12, 0.86, -0.41, 0.08], [-0.2, 1.52, -0.33, 0.06]]
      .map(([x, y, z, r]) => _shape(new THREE.SphereGeometry(r, 8, 6), RUST, x, y, z, { sy: 0.7 })),
    _shape(new THREE.CylinderGeometry(0.08, 0.1, 0.12, 10), TDARK, 0, 1.71, 0),
    _shape(new THREE.SphereGeometry(0.3, 16, 12), CREAM, 0, 2.0, 0, { sy: 0.86 }),
    ...[-1, 1].map(s => _shape(new THREE.TorusGeometry(0.1, 0.026, 6, 18), TDARK, s * 0.13, 2.02, 0.262)),
    _limb([-0.47, 1.28, 0], [-0.65, 0.83, 0.2], 0.05, TDARK), hand(-0.67, 0.78, 0.22),
  ];
  const disc = () => new THREE.CylinderGeometry(0.095, 0.095, 0.02, 16).rotateX(Math.PI / 2);
  const mark = [-1, 1].map(s => _shape(disc(), TINT, s * 0.13, 2.02, 0.27));
  if (kind !== 'eclair') {
    body.push(_limb([0, 2.22, 0], [0.07, 2.5, -0.03], 0.015, TDARK));
    mark.push(_shape(new THREE.SphereGeometry(0.05, 8, 6), TINT, 0.07, 2.52, -0.03));
  }
  if (kind === 'cle') {
    body.push(_limb([0.47, 1.28, 0], [0.67, 0.98, 0.3], 0.05, TDARK), hand(0.69, 0.96, 0.34, 0.1),
      _limb([0.69, 0.96, 0.34], [0.69, 1.58, 0.39], 0.04, TMETAL),
      _shape(new THREE.TorusGeometry(0.13, 0.05, 6, 14, Math.PI * 1.45).rotateZ(Math.PI * 0.77), TMETAL, 0.69, 1.7, 0.39));
  } else if (kind === 'feu') {
    const cone = (r, h) => new THREE.ConeGeometry(r, h, 10).rotateX(Math.PI / 2);
    body.push(_shape(new THREE.CylinderGeometry(0.17, 0.17, 0.62, 12), 0xC8402E, 0, 1.3, -0.5),
      _shape(new THREE.SphereGeometry(0.17, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xC8402E, 0, 1.61, -0.5),
      _shape(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 8), TDARK, 0, 1.8, -0.5),
      _limb([-0.27, 1.05, -0.5], [-0.1, 0.62, -0.1], 0.025, TDARK), _limb([-0.1, 0.62, -0.1], [0.6, 0.9, 0.3], 0.025, TDARK),
      _limb([0.47, 1.28, 0], [0.65, 0.93, 0.3], 0.05, TDARK), _limb([0.65, 0.93, 0.3], [0.67, 0.98, 0.75], 0.055, TDARK),
      _shape(cone(0.11, 0.38), 0xFF6A2A, 0.67, 0.98, 0.94), _shape(cone(0.06, 0.24), 0xFFE07A, 0.67, 0.98, 0.87));
  } else if (kind === 'glace') {
    body.push(_limb([0.47, 1.28, 0], [0.59, 1.08, 0.15], 0.05, TDARK),
      _shape(new THREE.CylinderGeometry(0.13, 0.15, 0.7, 12).rotateX(Math.PI / 2), 0xB9DDE8, 0.59, 1.08, 0.4),
      _shape(new THREE.TorusGeometry(0.135, 0.03, 6, 16), TDARK, 0.59, 1.08, 0.75),
      ...[[0, 0.17, 0.15, 0.09], [0.07, 0.15, 0.32, 0.07], [-0.06, 0.15, 0.42, 0.06]]
        .map(([x, y, z, r]) => _shape(new THREE.OctahedronGeometry(r), 0x9EEBFF, 0.59 + x, 1.08 + y, 0.25 + z, { sx: 0.7, sy: 1.6, sz: 0.7 })),
      _shape(new THREE.SphereGeometry(0.31, 16, 6, 0, Math.PI * 2, 0, Math.PI * 0.32), 0xF4FBFF, 0, 2.01, 0, { sy: 0.9 }));
  } else if (kind === 'brouillard') {
    body.push(_part(0.5, 0.55, 0.3, 0, 1.25, -0.5, 0x8F88A8),
      ...[-1, 1].map(s => _shape(new THREE.CylinderGeometry(0.05, 0.065, 0.32, 8), TDARK, s * 0.14, 1.66, -0.52)),
      _limb([0.47, 1.28, 0], [0.65, 0.88, 0.25], 0.05, TDARK), hand(0.67, 0.78, 0.28));
  } else if (kind === 'eclair') {
    body.push(_limb([0, 2.2, 0], [0, 2.95, 0], 0.025, TMETAL),
      _shape(new THREE.SphereGeometry(0.075, 10, 8), BAND.eclair, 0, 2.98, 0),
      _shape(new THREE.SphereGeometry(0.05, 8, 6), TMETAL, 0, 2.62, 0),
      ...[0, 1, 2, 3].map(i => _shape(new THREE.TorusGeometry(0.17 - i * 0.02, 0.045, 6, 16), i % 2 ? 0xC69A2A : 0xB5562B, 0, 1.05 + i * 0.13, -0.5, { rx: Math.PI / 2 })),
      _shape(new THREE.SphereGeometry(0.1, 10, 8), BAND.eclair, 0, 1.62, -0.5),
      _limb([0.47, 1.28, 0], [0.65, 0.88, 0.25], 0.06, TDARK), hand(0.67, 0.78, 0.28, 0.13));
  }
  return { body: _merge(body), legs: null, mark: _merge(mark), lit: true, glide: true };
}

const BUILD = { human: _human, droid: _droid, soft: _soft, wire: _wire, tiki: _tiki, tikiHead: _tikiHead, tikiBody: _tikiBody,
  wolf: _wolf, smilodon: _smilodon, megaceros: _megaceros, glypto: _glypto, rhino: _rhino, bear: _bear, mammoth: _mammoth,
  slime: _slime, skeleton: _skeleton, mage: _mage, mushroom: _mushroom, armor: _armor,
  techCle: () => _tech('cle'), techFeu: () => _tech('feu'), techGlace: () => _tech('glace'),
  techBrouillard: () => _tech('brouillard'), techEclair: () => _tech('eclair') };

// ── LE DONJON (mission 2, vu de haut) ───────────────────────────────────────
// Monstres en voxels (validés sur la board du donjon) : couleurs franches qui ressortent sur la
// pierre violette, yeux / visière / orbe à la couleur du rôle. glide : avance sans sautiller
// (robe, pied planté) alors qu'il n'a pas de jambes.
const BONE = 0xE8E2D0;
function _slime() {
  const G1 = 0x2FB84A;
  return {
    body: _merge([_part(1.3, 0.85, 1.3, 0, 0.43, 0, G1), _part(0.95, 0.35, 0.95, 0, 1.02, 0, G1), _part(0.35, 0.18, 0.06, -0.3, 0.72, 0.66, 0xB8F818)]),
    legs: null,
    mark: _merge([_part(0.18, 0.24, 0.06, -0.25, 0.6, 0.66, TINT), _part(0.18, 0.24, 0.06, 0.25, 0.6, 0.66, TINT)]),
    lit: true,
  };
}
function _skeleton() {
  const DK = 0x3A3530;
  return {
    body: _merge([
      _part(0.62, 0.18, 0.32, 0, 0.95, 0, BONE), _part(0.5, 0.5, 0.28, 0, 1.32, 0, DK),
      _part(0.7, 0.1, 0.36, 0, 1.15, 0, BONE), _part(0.7, 0.1, 0.36, 0, 1.32, 0, BONE), _part(0.7, 0.1, 0.36, 0, 1.49, 0, BONE),
      _part(0.14, 0.6, 0.14, 0, 1.3, -0.12, BONE),
      _part(0.55, 0.5, 0.5, 0, 1.95, 0, BONE), _part(0.4, 0.14, 0.42, 0, 1.66, 0.02, BONE),
      _part(0.14, 0.7, 0.14, -0.48, 1.3, 0, BONE), _part(0.14, 0.14, 0.55, 0.45, 1.45, 0.25, BONE),
      _part(0.1, 0.08, 1.2, 0.45, 1.45, 0.95, 0xBCBCC8), _part(0.3, 0.1, 0.1, 0.45, 1.45, 0.35, 0xF8B800),
    ]),
    legs: _part(0.16, 0.9, 0.16, 0, -0.45, 0, BONE),
    mark: _merge([_part(0.12, 0.12, 0.04, -0.13, 1.98, 0.26, TINT), _part(0.12, 0.12, 0.04, 0.13, 1.98, 0.26, TINT)]),
    hipY: 0.92, hipX: 0.16, lit: true,
  };
}
function _mage() {
  const ROBE = 0x6844FC, HAT = 0x940084;
  return {
    body: _merge([
      _part(1.0, 0.55, 1.0, 0, 0.28, 0, ROBE), _part(0.82, 0.55, 0.82, 0, 0.82, 0, ROBE), _part(0.66, 0.5, 0.66, 0, 1.32, 0, ROBE),
      _part(0.48, 0.4, 0.44, 0, 1.75, 0.04, 0x14102A),
      _part(0.9, 0.12, 0.9, 0, 2.0, 0, HAT), _part(0.56, 0.4, 0.56, 0, 2.25, 0, HAT), _part(0.26, 0.36, 0.26, 0.06, 2.6, -0.05, HAT),
      _part(0.08, 2.1, 0.08, 0.6, 1.05, 0.12, 0x503000),
    ]),
    legs: null,
    mark: _merge([_part(0.1, 0.08, 0.04, -0.1, 1.78, 0.27, TINT), _part(0.1, 0.08, 0.04, 0.1, 1.78, 0.27, TINT), _part(0.26, 0.26, 0.26, 0.6, 2.2, 0.12, TINT)]),
    lit: true, glide: true,
  };
}
function _mushroom() {
  const CAP = 0xE83A1A, DOT = 0xFCFCFC;
  return {
    body: _merge([
      _part(0.62, 0.85, 0.62, 0, 0.43, 0, 0xFCE0A8), _part(1.7, 0.45, 1.7, 0, 1.05, 0, CAP), _part(1.25, 0.32, 1.25, 0, 1.42, 0, CAP),
      ...[[-0.45, 1.29, 0.5], [0.5, 1.29, -0.35], [0, 1.59, 0], [0.4, 1.29, 0.55], [-0.55, 1.29, -0.45]].map(([x, y, z]) => _part(0.3, 0.06, 0.3, x, y, z, DOT)),
    ]),
    legs: null,
    mark: _merge([_part(0.12, 0.16, 0.04, -0.14, 0.6, 0.32, TINT), _part(0.12, 0.16, 0.04, 0.14, 0.6, 0.32, TINT)]),
    lit: true, glide: true,
  };
}
function _armor() {
  const STEEL = 0x7C7C86, LIGHT = 0xA8A8B4;
  return {
    body: _merge([
      _part(1.3, 1.2, 0.85, 0, 1.55, 0, STEEL), _part(1.5, 0.22, 0.95, 0, 2.15, 0, LIGHT), _part(0.85, 0.75, 0.85, 0, 2.6, 0, LIGHT),
      _part(0.16, 1.4, 1.05, -0.82, 1.35, 0.2, 0x2F68DC), _part(0.18, 0.36, 0.36, -0.83, 1.45, 0.2, 0xF0BE2C),
    ]),
    legs: _part(0.36, 0.95, 0.36, 0, -0.47, 0, 0x6A6A74),
    mark: _merge([_part(0.62, 0.09, 0.04, 0, 2.62, 0.44, TINT)]),
    hipY: 0.95, hipX: 0.3, lit: true,
  };
}

// Hauteur visée par les verrous (centre du buste), avant échelle. Tête volante : son centre.
export const TORSO_Y = { slime: 0.6, skeleton: 1.4, mage: 1.3, mushroom: 0.9, armor: 1.6, human: 1.3, droid: 1.4, soft: 1.0, wire: 1.4, tiki: 1.6, tikiHead: 0, tikiBody: 1.2,
  wolf: 0.9, smilodon: 0.95, megaceros: 1.5, glypto: 0.75, rhino: 1.15, bear: 1.25, mammoth: 2.3,
  techCle: 1.2, techFeu: 1.2, techGlace: 1.2, techBrouillard: 1.2, techEclair: 1.2 };

function _look(name) {
  const L = BUILD[name]();
  if (L.legs && !L.hips) { L.hips = [[-L.hipX, L.hipY, 0], [L.hipX, L.hipY, 0]]; L.gait = [0, Math.PI]; }
  return L;
}
export { TIKI_HEAD_Y };
// Peintures des droïdes.
export const DROID_PAINTS = [0xD8352B, 0xF0BE2C, 0x2F68DC];

function _boat() {
  return _merge([
    _part(2.0, 0.6, 5.0, 0, 0.3, 0, HULL),
    _part(1.41, 0.6, 1.41, 0, 0.3, 2.5, HULL, Math.PI / 4),   // proue en losange
    _part(2.02, 0.12, 4.0, 0, 0.5, 0, STRIPE),
    _part(1.4, 0.9, 1.4, 0, 1.05, -0.8, CABIN),
    _part(1.3, 0.4, 0.1, 0, 1.25, -0.05, GLASS),
    _part(0.1, 0.1, 1.2, 0, 1.0, 1.6, GUN),
  ]);
}

function _heliBody() {
  return _merge([
    _part(1.8, 1.6, 3.6, 0, 0, 0, HELI),
    _part(1.5, 1.2, 1.2, 0, -0.15, 2.2, HELI),
    _part(1.52, 0.6, 1.0, 0, 0.3, 2.3, GLASS),
    _part(0.35, 0.35, 4.5, 0, 0.3, -4, HELI),
    _part(0.1, 1.2, 0.8, 0, 0.9, -6.1, HELI),
    _part(0.1, 0.1, 3.4,  0.85, -1.15, 0.2, GUN),
    _part(0.1, 0.1, 3.4, -0.85, -1.15, 0.2, GUN),
    _part(0.08, 0.5, 0.08,  0.85, -0.9, 1, GUN), _part(0.08, 0.5, 0.08,  0.85, -0.9, -0.6, GUN),
    _part(0.08, 0.5, 0.08, -0.85, -0.9, 1, GUN), _part(0.08, 0.5, 0.08, -0.85, -0.9, -0.6, GUN),
    _part(0.2, 0.3, 0.2, 0, 0.95, 0, GUN),         // moyeu
  ]);
}

function _heliRotor() {
  return _merge([_part(0.3, 0.05, 9, 0, 0, 0, GUN), _part(9, 0.05, 0.3, 0, 0, 0, GUN)]);
}

// Le même hélico hors du mode de tir (flash de la stèle de l'île, cinematics/monolithIsland.js) : corps et rotor
// neufs, à libérer par l'appelant. Avant = +z.
export function makeHeli() {
  const body = new THREE.Mesh(_heliBody(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  const rotor = new THREE.Mesh(_heliRotor(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  rotor.position.y = 1.1;
  body.add(rotor);
  return { body, rotor };
}

function _hide(mesh, k) {
  _dummy.position.set(0, -500, 0); _dummy.scale.setScalar(0.0001); _dummy.rotation.set(0, 0, 0);
  _dummy.updateMatrix(); mesh.setMatrixAt(k, _dummy.matrix);
}

// setColorAt au chargement : créer l'attribut à la première utilisation recompile le shader en pleine partie.
function _im(geo, mat, n) {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  for (let k = 0; k < n; k++) { _hide(m, k); m.setColorAt(k, _col.setHex(0xFFFFFF)); }
  scene.add(m);
  return m;
}

let _looks = {}, _boats = null, _items = null, _heli = null, _rotor = null, _rings = null, _auras = null, _lanes = null;
const RING_N = 10, AURA_N = 6, LANE_N = 6;

// counts : { look: taille du pool } — seules les silhouettes de la mission sont construites.
export function buildUnits(counts, boatN, itemN) {
  disposeUnits();
  for (const [look, n] of Object.entries(counts)) {
    if (!n) continue;
    const L = _look(look);
    const mat = () => L.lit ? new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
                            : new THREE.MeshBasicMaterial({ vertexColors: true });
    _looks[look] = {
      meta: L,
      body: _im(L.body, mat(), n),
      legs: L.legs ? _im(L.legs, mat(), n * L.hips.length) : null,
      mark: L.mark ? _im(L.mark, new THREE.MeshBasicMaterial(), n) : null,
    };
  }
  const lit = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  _boats = _im(_boat(), lit(), boatN);
  // Ravitaillement : cristal façon objet de soutien de Rez, qui tourne et flotte ; rouge (cœur) ou bleu (bouclier), par instance.
  // Cœurs rouges et bleus en vrais cœurs (board du mécano), plus en octaèdres.
  const heart = new THREE.Shape();
  heart.moveTo(0, -0.42);
  heart.bezierCurveTo(-0.15, -0.28, -0.5, -0.05, -0.5, 0.18);
  heart.bezierCurveTo(-0.5, 0.42, -0.2, 0.5, 0, 0.3);
  heart.bezierCurveTo(0.2, 0.5, 0.5, 0.42, 0.5, 0.18);
  heart.bezierCurveTo(0.5, -0.05, 0.15, -0.28, 0, -0.42);
  const heartGeo = new THREE.ExtrudeGeometry(heart, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 4 }).center().scale(1.3, 1.3, 1.3);
  _items = _im(heartGeo, new THREE.MeshBasicMaterial(), itemN);
  // Onde au sol des mous (à sauter) et bouclier des droïdes bleus.
  const ringGeo = new THREE.RingGeometry(0.9, 1, 48); ringGeo.rotateX(-Math.PI / 2);
  _rings = _im(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), RING_N);
  _auras = _im(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.1,
    depthWrite: false, blending: THREE.AdditiveBlending, wireframe: true }), AURA_N);
  // Couloir de charge au sol (rhinocéros, mamouth) : dessiné par-dessus le relief, comme les cercles d'impact.
  const laneGeo = new THREE.PlaneGeometry(1, 1); laneGeo.rotateX(-Math.PI / 2); laneGeo.translate(0, 0, 0.5);
  _lanes = _im(laneGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false, depthTest: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), LANE_N);
  _lanes.renderOrder = 5;

  _heli = new THREE.Mesh(_heliBody(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x000000 }));
  _rotor = new THREE.Mesh(_heliRotor(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  _rotor.position.y = 1.1;
  _heli.add(_rotor);
  _heli.visible = false;
  scene.add(_heli);
}

// m : { look, slot, x, y (sol), z, yaw, scale, walk (phase), stride (0-1), flash, tint, markCol, markHot,
//       lift (hauteur de saut), squash (0-1, accroupi avant de bondir), pitch (bascule avant/arrière :
//       l'ours qui se cabre, le glyptodonte qui roule), noLegs (jambes rentrées) }
export function drawMerc(m) {
  const P = _looks[m.look], L = P.meta, s = m.scale;
  // Sans jambes : il avance par bonds, écrasé à l'atterrissage.
  const hop = L.legs || L.flies || L.glide ? 0 : Math.abs(Math.sin(m.walk)) * m.stride;
  // Bascule autour de son pivot (sinon autour des pieds) : on décale pour garder le pivot en place.
  const pitch = m.pitch ?? 0, piv = (L.pivot ?? 0) * s;
  const off = -piv * Math.sin(pitch);
  _dummy.position.set(m.x + Math.sin(m.yaw) * off, m.y + hop * 0.45 * s + (m.lift ?? 0) + piv * (1 - Math.cos(pitch)), m.z + Math.cos(m.yaw) * off);
  _dummy.rotation.set(pitch, m.yaw, 0, 'YXZ');
  _dummy.scale.set(s * (1 + 0.15 * (m.squash ?? 0)), s * (L.legs || L.flies || L.glide ? 1 : 0.88 + 0.2 * hop) * (1 - 0.35 * (m.squash ?? 0)), s);
  _dummy.updateMatrix(); P.body.setMatrixAt(m.slot, _dummy.matrix);
  if (P.mark) P.mark.setMatrixAt(m.slot, _dummy.matrix);
  const hot = m.flash || (m.markHot && !P.mark);
  P.body.setColorAt(m.slot, hot ? _col.setScalar(4) : _col.setHex(m.tint));
  if (P.mark) P.mark.setColorAt(m.slot, m.markHot ? _col.setHex(0xFFFFFF) : _col.setHex(m.markCol));
  if (!P.legs) return;
  // Les hanches suivent le corps (bascule et saut compris).
  _v2.copy(_dummy.position); _q.copy(_dummy.quaternion);
  _col.setHex(m.tint);
  const n = L.hips.length;
  for (let k = 0; k < n; k++) {
    const [hx, hy, hz] = L.hips[k];
    _dummy.position.set(hx * s, hy * s, hz * s).applyQuaternion(_q).add(_v2);
    _dummy.rotation.set(pitch + Math.sin(m.walk + L.gait[k]) * 0.6 * m.stride, m.yaw, 0, 'YXZ');
    _dummy.scale.setScalar(m.noLegs ? 0.0001 : s);
    _dummy.updateMatrix(); P.legs.setMatrixAt(m.slot * n + k, _dummy.matrix);
    P.legs.setColorAt(m.slot * n + k, _col);
  }
}

export function hideMerc(look, slot) {
  const P = _looks[look];
  _hide(P.body, slot);
  if (P.mark) _hide(P.mark, slot);
  if (P.legs) for (let k = 0; k < P.meta.hips.length; k++) _hide(P.legs, slot * P.meta.hips.length + k);
}

// Une silhouette en un seul exemplaire (le totem géant, le mamouth, bosses.js) : corps, jambes
// et marques en Mesh simples. Les jambes partagent leur géométrie ; legs[k].userData.gait : leur phase.
export function makeLookGroup(look) {
  const L = _look(look), g = new THREE.Group();
  const mat = L.lit ? new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x000000 })
                    : new THREE.MeshBasicMaterial({ vertexColors: true });
  const body = new THREE.Mesh(L.body, mat);
  g.add(body);
  const mark = L.mark ? new THREE.Mesh(L.mark, new THREE.MeshBasicMaterial()) : null;
  if (mark) g.add(mark);
  const legs = [];
  if (L.legs) L.hips.forEach(([x, y, z], k) => {
    const leg = new THREE.Mesh(L.legs, mat);
    leg.position.set(x, y, z); leg.userData.gait = L.gait[k];
    g.add(leg); legs.push(leg);
  });
  return { g, body, mark, legs };
}

export function drawRing(i, x, y, z, r, col) {
  _dummy.position.set(x, y, z); _dummy.rotation.set(0, 0, 0); _dummy.scale.set(r, 1, r);
  _dummy.updateMatrix(); _rings.setMatrixAt(i, _dummy.matrix); _rings.setColorAt(i, _col.setHex(col));
}
export function hideRing(i) { _hide(_rings, i); }
export { RING_N, AURA_N };

export function drawAura(i, pos, r, t) {
  _dummy.position.copy(pos); _dummy.rotation.set(t * 0.3, t * 0.5, 0); _dummy.scale.setScalar(r);
  _dummy.updateMatrix(); _auras.setMatrixAt(i, _dummy.matrix); _auras.setColorAt(i, _col.setHex(0x66CCFF));
}
export function hideAura(i) { _hide(_auras, i); }

// Sol clair (le glacier) : ondes et couloirs en mélange normal, sinon ils disparaissent sur la neige.
export function setBrightGround(on) {
  for (const m of [_rings, _lanes]) { m.material.blending = on ? THREE.NormalBlending : THREE.AdditiveBlending; m.material.needsUpdate = true; }
}

// Couloir au sol de (x, z) vers yaw, sur len × w ; k : intensité (0-1, il clignote avant la charge).
// Il pâlit au lieu de s'assombrir : sur la neige, une couleur assombrie virait au marron.
const _white = new THREE.Color(0xFFFFFF);
export function drawLane(i, x, y, z, yaw, len, w, col, k) {
  _dummy.position.set(x, y, z); _dummy.rotation.set(0, yaw, 0); _dummy.scale.set(w, 1, len);
  _dummy.updateMatrix(); _lanes.setMatrixAt(i, _dummy.matrix); _lanes.setColorAt(i, _col.setHex(col).lerp(_white, (1 - k) * 0.6));
}
export function hideLane(i) { _hide(_lanes, i); }
export { LANE_N };

// Soucoupe volante rétro (années 50) : lentille argentée, couronne de hublots lumineux,
// dôme de verre, émetteur dessous. Sert à la cinématique d'enlèvement (abduction.js) et au
// boss de l'arène (bosses.js). beam : le rayon, un cône additif sous elle (caché par défaut).
export function makeSaucer() {
  const g = new THREE.Group();
  const lens = new THREE.Mesh(new THREE.SphereGeometry(4, 36, 14), new THREE.MeshLambertMaterial({ color: 0xC8CCD8, emissive: 0x000000 }));
  lens.scale.y = 0.24;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(3.9, 0.22, 8, 48), new THREE.MeshLambertMaterial({ color: 0x8A90A0 }));
  rim.rotation.x = Math.PI / 2;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.7, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x9FF4FF, transparent: true, opacity: 0.45 }));
  dome.position.y = 0.55;
  const emitter = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 0.4, 24), new THREE.MeshBasicMaterial({ color: 0x9FF4FF }));
  emitter.position.y = -0.95;
  g.add(lens, rim, dome, emitter);
  const lights = [];
  for (let k = 0; k < 14; k++) {
    const a = k / 14 * Math.PI * 2;
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xFFFFFF }));
    l.position.set(Math.cos(a) * 3.55, 0.18, Math.sin(a) * 3.55);
    g.add(l); lights.push(l);
  }
  // Rayon : cône ouvert, pointe sous l'émetteur ; on l'étire en y pour le faire toucher le sol.
  const beamGeo = new THREE.ConeGeometry(3, 1, 32, 1, true);
  beamGeo.translate(0, -0.5, 0);
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xBFF8FF, transparent: true, opacity: 0.3,
    depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  beam.position.y = -1; beam.visible = false;
  g.add(beam);
  return { g, lens, lights, beam };
}

// Lumières qui tournent autour de la couronne ; hot : toutes blanches (téléportation, tir).
const SAUCER_COLS = [0xFF6FA8, 0x7FE3E0, 0xFFE14D];
export function animateSaucer(s, t, hot = false) {
  s.lights.forEach((l, k) => l.material.color.setHex(hot ? 0xFFFFFF : SAUCER_COLS[(k + Math.floor(t * 8)) % SAUCER_COLS.length]));
  s.g.rotation.y = t * 1.2;
}

export function drawBoat(slot, x, y, z, yaw, roll) {
  _dummy.position.set(x, y, z); _dummy.rotation.set(0, yaw, roll, 'YXZ'); _dummy.scale.setScalar(1);
  _dummy.updateMatrix(); _boats.setMatrixAt(slot, _dummy.matrix);
}
export function hideBoat(slot) { _hide(_boats, slot); }

export function drawItem(slot, pos, t, visible) {
  if (!visible) { _hide(_items, slot); return; }
  _dummy.position.copy(pos); _dummy.rotation.set(0, t * 2, 0); _dummy.scale.setScalar(1);
  _dummy.updateMatrix(); _items.setMatrixAt(slot, _dummy.matrix);
}
export function hideItem(slot) { _hide(_items, slot); }
export function colorItem(slot, hex) { _items.setColorAt(slot, _col.setHex(hex)); }

// yaw : cap ; bank : inclinaison dans le virage ; pitch : nez vers l'avant en vol.
export function drawHeli(pos, yaw, bank, pitch, rotorAngle, flash) {
  _heli.visible = true;
  _heli.position.copy(pos);
  _heli.rotation.set(pitch, yaw, bank, 'YXZ');
  _rotor.rotation.y = rotorAngle;
  _heli.material.emissive.setHex(flash ? 0xFFFFFF : 0x000000);
}
export function hideHeli() { if (_heli) _heli.visible = false; }

// Point de tir de l'hélico (sous le nez), en coordonnées monde.
export function heliMuzzle(out) {
  return out.copy(_v.set(0, -0.8, 2.6)).applyMatrix4(_heli.matrixWorld);
}

export function flushUnits() {
  const all = [_boats, _items, _rings, _auras, _lanes];
  for (const P of Object.values(_looks)) all.push(P.body, P.legs, P.mark);
  for (const m of all) {
    if (!m) continue;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}

export function disposeUnits() {
  const all = [_boats, _items, _rings, _auras, _lanes, _heli, _rotor];
  for (const P of Object.values(_looks)) all.push(P.body, P.legs, P.mark);
  for (const m of all) {
    if (!m) continue;
    m.geometry.dispose(); m.material.dispose();
    m.parent?.remove(m);
  }
  _looks = {}; _boats = _items = _rings = _auras = _lanes = _heli = _rotor = null;
}
