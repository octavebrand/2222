// Bestiaire de l'Océan (planche du 05/11) : les ennemis du rail dessinés en bêtes marines. Méduse (l'ennemi
// de base, l'ombrelle se contracte sur le kick), sardine (en bancs),
// raie manta (tireuse, entre par les côtés), nautile (tourelle des colonnes : sa coquille ne s'ouvre que
// sur les temps 2 et 4, fermée les missiles ricochent), baudroie (on ne voit que son leurre, le corps
// apparaît quand elle charge), plancton (sans danger).
// foes.js garde le mouvement ; ici, seulement le dessin, dans les InstancedMesh de flora.js (mêmes pièces,
// mêmes éclats, même lueur dans le noir). Une bête de face regarde son +Z local, une bête debout son +Y.
import * as THREE from 'three';
import { floraPart, floraGlow, petalMatrix, floraBurst } from './flora.js';

const S = 1.5;
const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
const HOT = new THREE.Color(0xFFFFFF);
const C = { sardine: 0xBFE6FF, stripe: 0x5A8AB8, mantaTop: 0x24364A,
  belly: 0xE8F0F4, shell: 0xF2E2C4, stripeN: 0xC0603A, tentacle: 0xFF9A7A, eye: 0x101418, anglerBody: 0x1A1430,
  anglerLit: 0x4A3A6A, tooth: 0xE8E0FF, lure: 0x7CFFE0, plankton: 0x9FF4FF, inner: 0xFFFFFF };
// Couleur d'une espèce pour le combat (éclats, points affichés) ; la méduse prend celle de son groupe.
export const FAUNA_COL = { sardine: C.sardine, manta: 0x6A8AA8, nautilus: C.shell, angler: C.lure, plankton: C.plankton };
export const JELLY_COLS = [0xFF8FC8, 0xFF77BB, 0xC8A0FF, 0xFFB070, 0x7FE8FF];

// Le nautile s'ouvre sur les temps 2 et 4 (ph : temps écoulés depuis le premier temps du morceau).
export const nautilusOpen = ph => (((Math.floor(ph) % 2) + 2) % 2) === 1;

const _B = new THREE.Matrix4(), _L = new THREE.Matrix4(), _J = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3();
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
const _ball = (base, x, y, z, sx, sy, sz, hex) => floraPart('ball', base, _L.makeScale(sx, sy, sz).setPosition(x, y, z), hex);

// Repère d'une bête au point pos, son +Z vers dir (unitaire), son +Y vers le haut, de taille s.
function _facing(out, pos, dir, s) {
  _Z.copy(dir);
  _X.crossVectors(UP, _Z);
  if (_X.lengthSq() < 1e-4) _X.set(1, 0, 0);
  _X.normalize(); _Y.crossVectors(_Z, _X);
  return out.makeBasis(_X.multiplyScalar(s), _Y.multiplyScalar(s), _Z.multiplyScalar(s)).setPosition(pos);
}
// Le sens de la nage : la vitesse, sinon vers la sonde.
function _swimDir(f) {
  if (f.vel.lengthSq() > 4) return _v2.copy(f.vel).normalize();
  return _v2.copy(_v);
}

// Poisson : corps fuselé le long du +Z, queue en arrière.
// Queue verticale : le pétale (long selon son +Y, large selon son +X) tourné vers l'arrière, à plat dans le plan YZ.
function _fish(base, back, belly, len = 0.62) {
  _ball(base, 0, 0, 0, 0.16, 0.22, len, back);
  _ball(base, 0, -0.06, 0.05, 0.13, 0.12, len * 0.85, belly);
  floraPart('petal', base, _J.makeBasis(_X.set(0, 0.36, 0), _Y.set(0, 0, -0.42), _Z.set(1, 0, 0)).setPosition(0, 0, -len * 0.82), back);
  _ball(base, 0.1, 0.06, len * 0.7, 0.04, 0.04, 0.04, C.eye);
  _ball(base, -0.1, 0.06, len * 0.7, 0.04, 0.04, 0.04, C.eye);
}

// Dessine une bête vivante. f : membre de foes.js (sp, pos, vel, col, hull, hull0, k, tm) ; sc : échelle ;
// heat : 0 → 1, elle va tirer ou elle va passer ; ph : temps écoulés depuis le premier temps du morceau.
export function drawCreature(f, sc, heat, t, ph, beat, playerPos, camQ) {
  const s = sc * S;
  _v.copy(playerPos).sub(f.pos).normalize();
  switch (f.sp) {
    case 'jelly': {
      // Debout, un peu penchée vers la sonde ; l'ombrelle se contracte sur le temps, les tentacules ondulent.
      _v2.copy(UP).lerp(_v, 0.2).normalize();
      _q.setFromUnitVectors(UP, _v2);
      const big = 1 + ((f.hull0 ?? 1) - 1) * 0.3;
      _B.compose(f.pos, _q, _s.setScalar(s * big));
      const main = _c1.setHex(f.col).lerp(HOT, heat), inner = _c2.copy(main).lerp(HOT, 0.45);
      floraPart('hemi', _B, _L.makeScale(1.25 - 0.22 * beat, 1.05 + 0.25 * beat, 1.25 - 0.22 * beat), main);
      _ball(_B, 0, 0.18, 0, 0.42, 0.3, 0.42, inner);
      for (let k = 0; k < 4; k++) floraPart('petal', _B, petalMatrix(_L, k / 4 * TAU + 0.4, -1.35, 1.1 + 0.2 * beat, 0.32, 0.02, 0.12), inner);
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * TAU, r = 0.88 - 0.2 * beat;
        for (let j = 0; j < 3; j++) {
          const sw = Math.sin(t * 2.4 + k * 1.3 + j * 0.9) * 0.14 * (j + 1);
          floraPart('cyl', _B, _L.makeScale(0.025, 0.55, 0.025).setPosition(Math.cos(a) * (r - j * 0.08) + sw, -0.3 - j * 0.55, Math.sin(a) * (r - j * 0.08)), main);
        }
      }
      break;
    }
    case 'sardine': {
      _facing(_B, f.pos, _swimDir(f), s * 1.1);
      _B.multiply(_L.makeRotationY(Math.sin(t * 9 + f.k) * 0.18));
      const back = _c1.setHex(C.stripe).lerp(HOT, heat), belly = _c2.setHex(C.sardine).lerp(HOT, heat);
      _fish(_B, back, belly);
      break;
    }
    case 'manta': {
      // À plat dans le sens de la nage, les ailes qui battent lentement ; ventre blanc, cornes en avant.
      _facing(_B, f.pos, _swimDir(f), s * 1.6);
      const top = _c1.setHex(C.mantaTop).lerp(HOT, heat), flap = Math.sin(t * 3 + f.k) * 0.38;
      _ball(_B, 0, 0, 0, 0.5, 0.17, 0.7, top);
      _ball(_B, 0, -0.06, 0.05, 0.4, 0.12, 0.55, C.belly);
      for (const [a, side] of [[0, 1], [Math.PI, -1]])
        floraPart('petal', _B, petalMatrix(_L, a, 0.05 + flap, 1.75, 1.15, 0, 0.3).premultiply(_J.makeRotationY(side * 0.25)), top);
      floraPart('cyl', _B, _L.makeRotationX(Math.PI / 2).scale(_s.set(0.03, 1.6, 0.03)).setPosition(0, 0, -1.3), top);
      for (const x of [-0.22, 0.22]) floraPart('petal', _B, _J.makeRotationX(Math.PI / 2).multiply(_L.makeScale(0.16, 0.45, 1)).setPosition(x, 0, 0.6), top);
      break;
    }
    case 'nautilus': {
      // Face à la sonde. Fermée, un capuchon couvre l'ouverture ; ouverte, ses tentacules sortent et l'œil luit.
      _facing(_B, f.pos, _v, s * 1.2);
      const u = ph - Math.floor(ph), open = nautilusOpen(ph) ? Math.min(1, u / 0.15) * Math.min(1, (1 - u) / 0.15) : 0;
      const shell = _c1.setHex(C.shell).lerp(HOT, heat);
      _ball(_B, 0, 0, -0.2, 0.95, 0.95, 0.6, shell);
      for (let k = 0; k < 6; k++) {
        _J.makeRotationZ(k / 6 * TAU).multiply(_L.makeTranslation(0, 0.25, -0.2));
        floraPart('petal', _B, _J.multiply(_L.makeScale(0.32, 0.72, 1)).premultiply(_L.makeTranslation(0, 0, 0.42)), C.stripeN);
      }
      _ball(_B, 0, -0.15, 0.32, 0.55, 0.45, 0.25 * (1 - open) + 0.08, _c2.setHex(0x8A5A3A));   // capuchon
      if (open > 0.01) {
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * TAU;
          floraPart('cyl', _B, _L.makeRotationX(Math.PI / 2 - 0.3 * Math.sin(a)).scale(_s.set(0.05, 0.9 * open, 0.05))
            .setPosition(Math.cos(a) * 0.28, -0.2 + Math.sin(a) * 0.22, 0.45 + 0.45 * open), C.tentacle);
        }
        _ball(_B, 0.22, 0.15, 0.42, 0.11 * open, 0.11 * open, 0.06, _c2.setHex(0xFFE27A));
        if (camQ) floraGlow(f.pos, s * 2.2 * open, camQ, 0xFFC878);
      }
      break;
    }
    case 'angler': {
      // f.pos est le leurre. Le corps, sombre et petit, se devine derrière ; il grossit et s'éclaire quand elle charge.
      _facing(_B, f.pos, _v, s);
      const charge = THREE.MathUtils.smoothstep(1.4 - (f.tm - t), 0, 1);
      const body = _c1.setHex(C.anglerBody).lerp(_c2.setHex(C.anglerLit), charge).lerp(HOT, heat * 0.4);
      const k = 0.7 + 0.5 * charge;
      _J.copy(_B).multiply(_L.makeTranslation(0, -1.1, -1.5)).multiply(_L.makeScale(k, k, k));
      _ball(_J, 0, 0, 0, 1.15, 0.95, 1.3, body);
      for (let n = 0; n < 9; n++) {
        const a = (n / 8 - 0.5) * 2.4;
        floraPart('cone', _J, _L.makeRotationX(Math.PI).scale(_s.set(2.2, 2.2, 2.2)).setPosition(Math.sin(a) * 0.75, -0.1, 1.05 + Math.cos(a) * 0.2), C.tooth);
        floraPart('cone', _J, _L.makeScale(2, 2, 2).setPosition(Math.sin(a) * 0.7, -0.55, 1.0 + Math.cos(a) * 0.2), C.tooth);
      }
      _ball(_J, 0.45, 0.4, 0.95, 0.12, 0.12, 0.12, _c2.setHex(0xCFF8FF));
      floraPart('cyl', _B, _L.makeRotationX(0.9).scale(_s.set(0.03, 1.6, 0.03)).setPosition(0, -0.45, -0.6), body);
      const lure = _c2.setHex(f.col).lerp(HOT, 0.3 + 0.3 * beat + heat * 0.4);
      _ball(_B, 0, 0, 0, 0.26, 0.26, 0.26, lure);
      if (camQ) floraGlow(f.pos, s * (2.6 + 1.2 * beat), camQ, f.col);
      break;
    }
    case 'plankton': {
      _B.compose(f.pos, _q.setFromAxisAngle(UP, t * 0.8 + f.k), _s.setScalar(s));
      for (const [x, y, z, r] of [[0, 0, 0, 0.22], [0.32, 0.18, 0.1, 0.13], [-0.3, 0.12, -0.12, 0.15], [0.08, -0.3, 0.15, 0.12], [-0.1, 0.32, 0.2, 0.11]])
        _ball(_B, x * (1 + 0.3 * beat), y * (1 + 0.3 * beat), z, r, r, r, C.plankton);
      if (camQ) floraGlow(f.pos, s * 2.4, camQ, C.plankton);
      break;
    }
  }
}

export function faunaSpeciesBurst(f) {
  switch (f.sp) {
    case 'jelly':    return floraBurst(f.pos, [f.col, f.col, 0xFFFFFF, f.col], { n: 34, speed: 6 });
    case 'sardine':  return floraBurst(f.pos, [C.sardine, C.stripe, 0xFFFFFF], { n: 16, speed: 6 });
    case 'manta':    return floraBurst(f.pos, [C.mantaTop, C.belly, C.mantaTop, 0x9FC8E8], { n: 44, speed: 8 });
    case 'nautilus': return floraBurst(f.pos, [C.shell, C.stripeN, C.tentacle, C.shell], { n: 40, speed: 8 });
    case 'angler':   return floraBurst(f.pos, [C.lure, C.anglerLit, C.tooth, C.lure], { n: 36, speed: 7 });
    case 'plankton': return floraBurst(f.pos, [C.plankton, 0xFFFFFF, 0xB48CFF], { n: 26, speed: 5, petals: false, dust: true });
  }
}
