// Bestiaire de Forêt (décision du 03/11, planche de partition) : les ennemis du rail
// dessinés en fleurs, qui éclatent en pétales, pistils et couleurs. Bouton (coque de
// pétales), pissenlit (lâche ses graines), tournesol (tourelle plantée qui suit la
// sonde), dionée (claque sur les temps 2 et 4), pollen (sans danger).
// foes.js garde le mouvement ; ici, seulement le dessin : toutes les fleurs vivantes
// et leurs éclats tiennent dans six InstancedMesh, remplies à chaque image.
// Une fleur regarde son +Y local (même convention que les fleurs géantes de vegetation.js).
import * as THREE from 'three';
import { scene } from '../../world.js';
import { isLite } from '../../quality.js';

const S        = 1.5;    // taille du bestiaire (unités de la planche → monde)
const PART_N   = 360;    // réserve d'éclats
const DAY_GLOW = 0.22;   // éclairés seuls, les pétales viraient au terne (déjà vu sur les fleurs géantes)
const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
const HOT = new THREE.Color(0xFFFFFF);
const C = { stem: 0x2F6A24, leaf: 0x3A8A2C, sepal: 0x4FA83A, heart: 0xFFE27A, stamen: 0xFFF4C8, fluff: 0xFFFFFF, core: 0xF2E3A0,
  sun1: 0xFFCC22, sun2: 0xFFA21C, disc: 0x6B3E1E, disc2: 0x3F2410, trap: 0x5FBF3A, mouth: 0xFF4D6D, tooth: 0xFFF6E0, pollen: 0xFFE27A };
// Couleur d'une espèce pour le combat (éclats génériques, points affichés) ; le bouton prend celle de son groupe.
export const FLORA_COL = { dandelion: C.fluff, sunflower: C.sun1, flytrap: C.trap, pollen: C.pollen };
// Le bouton : couleurs des fleurs géantes de vegetation.js.
export const BUD_COLS = [0xFF2277, 0xFF5511, 0xAA33FF, 0x22BBEE, 0xFF77BB, 0xEE3333];

// Lueur partagée par tout ce qui fleurit : de jour un plancher, la nuit la fleur luit de sa couleur.
const _glowU = { value: DAY_GLOW };
export function setFloraGlow(night) { _glowU.value = DAY_GLOW + night * 0.6; }
export function floraMat() {
  const m = new THREE.MeshLambertMaterial({ flatShading: true, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uGlow = _glowU;
    sh.fragmentShader = 'uniform float uGlow;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * uGlow;');
  };
  return m;
}
export function petalGeometry() {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.bezierCurveTo(0.55, 0.22, 0.5, 0.82, 0, 1);
  sh.bezierCurveTo(-0.5, 0.82, -0.55, 0.22, 0, 0);
  return new THREE.ShapeGeometry(sh, 5);
}
// Pétale posé à (r, y), angle a autour du +Y, ouvert de cup (0 = à plat, π/2 = droit).
const _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3(), _r = new THREE.Vector3();
export function petalMatrix(out, a, cup, len, wid, y = 0, r = 0) {
  _r.set(Math.cos(a), 0, Math.sin(a));
  _Y.copy(_r).multiplyScalar(Math.cos(cup)).addScaledVector(UP, Math.sin(cup));
  _X.set(-Math.sin(a), 0, Math.cos(a));
  _Z.crossVectors(_X, _Y);
  return out.makeBasis(_X.multiplyScalar(wid), _Y.multiplyScalar(len), _Z).setPosition(_r.multiplyScalar(r).setY(y));
}

let _ims = null, _glowTex = null;
const _n = { petal: 0, ball: 0, cyl: 0, hemi: 0, cone: 0, glow: 0 };
const _parts = [];
let _partHead = 0;
const _B = new THREE.Matrix4(), _H = new THREE.Matrix4(), _L = new THREE.Matrix4(), _W = new THREE.Matrix4(), _J = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _s = new THREE.Vector3(), _col = new THREE.Color();
const _RZ = new THREE.Matrix4().makeRotationZ(Math.PI);

// Duvet du pissenlit : points de Fibonacci sur la sphère, sans ceux du bas (la tige).
const FLUFF = [];
for (let i = 0; i < 24; i++) {
  const y = 1 - (i + 0.5) / 24 * 2, rad = Math.sqrt(1 - y * y), a = i * 2.39996;
  if (y > -0.75) FLUFF.push(new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad));
}
const GRAINS = [[0, 0, 0, 0.32], [0.38, 0.2, 0.1, 0.22], [-0.35, 0.15, -0.1, 0.24], [0.1, -0.33, 0.15, 0.2], [-0.12, 0.36, 0.2, 0.18]];

export function initFlora(maxFoes) {
  disposeFlora();
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  _glowTex = new THREE.CanvasTexture(c);
  const hemi = new THREE.SphereGeometry(0.8, 14, 6, 0, TAU, 0, Math.PI / 2);
  const make = (geo, n, mat = floraMat()) => {
    const im = new THREE.InstancedMesh(geo, mat, n);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.setColorAt(0, _col.setHex(0xFFFFFF));
    im.count = 0;
    scene.add(im);
    return im;
  };
  _ims = {
    petal: make(petalGeometry(), maxFoes * 30 + PART_N),
    ball:  make(new THREE.IcosahedronGeometry(1, 1), maxFoes * 22 + PART_N),
    cyl:   make(new THREE.CylinderGeometry(1, 1, 1, 10), maxFoes * 3),
    hemi:  make(hemi, maxFoes * 4),
    cone:  make(new THREE.ConeGeometry(0.08, 0.24, 6), maxFoes * 14),
    glow:  make(new THREE.PlaneGeometry(1, 1), maxFoes, new THREE.MeshBasicMaterial({ map: _glowTex, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false })),
  };
  for (let i = 0; i < PART_N; i++) _parts.push({ life: 0, max: 1, ball: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(),
    rot: new THREE.Vector3(), spin: new THREE.Vector3(), s: 1, col: new THREE.Color(), g: 5, drag: 1.8, drift: false });
}

function _put(name, m, hex) {
  const im = _ims[name], i = _n[name];
  if (i >= im.instanceMatrix.count) return;
  im.setMatrixAt(i, m);
  im.setColorAt(i, typeof hex === 'number' ? _col.setHex(hex) : hex);
  _n[name] = i + 1;
}
// Pièce de la fleur : base (repère de la fleur) × local. Exportée : les bêtes de l'Océan (fauna.js)
// se dessinent dans les mêmes InstancedMesh et éclatent avec les mêmes éclats.
const _part = (name, base, local, hex) => _put(name, _W.multiplyMatrices(base, local), hex);
export const floraPart = _part;
export function floraGlow(pos, s, camQ, hex) { _put('glow', _W.compose(pos, camQ, _s.setScalar(s)), hex); }
const _ball = (base, x, y, z, s, hex) => _part('ball', base, _L.makeScale(s, s, s).setPosition(x, y, z), hex);
const _cyl  = (base, y, r, len, hex) => _part('cyl', base, _L.makeScale(r, len, r).setPosition(0, y, 0), hex);

// Repère d'une fleur au point pos, son +Y tourné vers dir (unitaire), de taille s.
function _frame(out, pos, dir, s) {
  _q.setFromUnitVectors(UP, dir);
  return out.compose(pos, _q, _s.setScalar(s));
}

// Dessine une fleur vivante. f : membre de foes.js (sp, pos, col, hull, hull0, k) ;
// sc : échelle (rapprochement de la caméra, pulsation) ; ph : temps écoulés depuis le
// premier temps du morceau ; heat : 0 → 1, il va tirer ou il va passer.
export function drawFlower(f, sc, heat, t, ph, beat, playerPos) {
  const s = sc * S;
  _v.copy(playerPos).sub(f.pos).normalize();
  switch (f.sp) {
    case 'bud': {
      // Droit, penché vers la sonde ; deux feuilles en ailes sur le temps.
      _v2.copy(UP).lerp(_v, 0.4).normalize();
      _frame(_B, f.pos, _v2, s);
      _B.multiply(_L.makeRotationY(Math.sin(t * 0.5 + f.k) * 0.6));
      const shown = Math.ceil(4 * (f.hull ?? 1) / (f.hull0 ?? 1));
      const main = _col.setHex(f.col).lerp(HOT, heat).clone(), alt = main.clone().lerp(HOT, 0.25);
      _ball(_B, 0, 0.4, 0, 0.32 * (1 + 0.12 * beat), C.heart);
      for (let k = 0; k < shown; k++) _part('petal', _B, petalMatrix(_L, k / 4 * TAU + 0.4, 1.18, 1.35, 1.2, 0, 0.12), k % 2 ? alt : main);
      for (let k = 0; k < 4; k++) _part('petal', _B, petalMatrix(_L, k / 4 * TAU + 0.4 + TAU / 8, -0.5, 0.6, 0.55, 0.06), C.sepal);
      for (const a of [0, Math.PI]) _part('petal', _B, petalMatrix(_L, a, 0.05 + 0.6 * beat, 1.1, 0.62, -0.32, 0.05), C.leaf);
      _cyl(_B, -0.35, 0.085, 0.7, C.stem);
      break;
    }
    case 'dandelion': {
      _B.compose(f.pos, _q.setFromAxisAngle(UP, t * 0.25 + f.k), _s.setScalar(s));
      _ball(_B, 0, 0, 0, 0.22, C.core);
      const fl = _col.setHex(C.fluff).lerp(HOT, heat);
      FLUFF.forEach((d, i) => _ball(_B, d.x * 0.82, d.y * 0.82, d.z * 0.82, 0.15 * (1 + 0.15 * beat * (i % 3) / 2), fl));
      _cyl(_B, -1.05, 0.05, 1.8, C.stem);
      _part('petal', _B, petalMatrix(_L, 0.6, 0.5, 0.8, 0.4, -1.4), C.leaf);
      _part('petal', _B, petalMatrix(_L, 0.6 + Math.PI, 0.6, 0.65, 0.35, -1.6), C.leaf);
      break;
    }
    case 'sunflower': {
      // Tige droite plantée dans le sol ; la tête suit la sonde.
      _B.compose(f.pos, _q.identity(), _s.setScalar(s));
      _cyl(_B, -1.45, 0.12, 2.6, C.stem);
      _part('petal', _B, petalMatrix(_L, 0.3, 0.35, 1.1, 0.6, -1.5), C.leaf);
      _part('petal', _B, petalMatrix(_L, 0.3 + Math.PI, 0.4, 0.95, 0.55, -2.1), C.leaf);
      f.q.slerp(_q2.setFromUnitVectors(UP, _v), 0.08);
      _H.compose(f.pos, f.q, _s.setScalar(s * (1 + 0.05 * beat)));
      _part('cyl', _H, _L.makeScale(0.72, 0.2, 0.72), C.disc);
      _part('cyl', _H, _L.makeScale(0.48, 0.24, 0.48).setPosition(0, 0.03, 0), C.disc2);
      const y1 = _col.setHex(C.sun1).lerp(HOT, heat).clone(), y2 = _col.setHex(C.sun2).lerp(HOT, heat).clone();
      for (let k = 0; k < 14; k++) _part('petal', _H, petalMatrix(_L, k / 14 * TAU, 0.12, 0.95, 0.48, 0, 0.62), y1);
      for (let k = 0; k < 14; k++) _part('petal', _H, petalMatrix(_L, (k + 0.5) / 14 * TAU, 0.3, 0.78, 0.42, -0.05, 0.6), y2);
      break;
    }
    case 'flytrap': {
      // Bouche (+Z) vers la sonde ; elle claque comme une caisse claire, sur les temps 2 et 4.
      _Z.copy(_v); _X.crossVectors(UP, _Z).normalize(); _Y.crossVectors(_Z, _X);
      _B.makeBasis(_X.multiplyScalar(s), _Y.multiplyScalar(s), _Z.multiplyScalar(s)).setPosition(f.pos);
      const u = (((ph + 1) % 2) + 2) % 2 / 2, open = u < 0.06 ? 0.06 : 0.06 + 0.62 * Math.min(1, (u - 0.06) / 0.45);
      const out = _col.setHex(C.trap).lerp(HOT, heat).clone();
      for (const top of [true, false]) {
        // Mâchoire : pivot à l'arrière ; celle du bas est celle du haut retournée.
        _J.copy(_B).multiply(_L.makeTranslation(0, 0, -0.7)).multiply(_L.makeRotationX(top ? -open : open * 0.55));
        if (!top) _J.multiply(_RZ);
        _part('hemi', _J, _L.makeScale(1, 0.5, 1).setPosition(0, 0, 0.7), out);
        _part('hemi', _J, _L.makeScale(0.95, 0.46, 0.95).setPosition(0, 0, 0.7), C.mouth);
        for (let k = 0; k < 7; k++) {
          const a = (k / 6 - 0.5) * 2.6;
          _part('cone', _J, _L.makeRotationX(Math.PI).setPosition(Math.sin(a) * 0.76, -0.06, 0.7 + Math.cos(a) * 0.76), C.tooth);
        }
      }
      _part('cyl', _B, _L.makeRotationX(Math.PI / 2).scale(_s.set(0.08, 1.2, 0.08)).setPosition(0, 0, -1.3), C.stem);
      _J.copy(_B).multiply(_L.makeTranslation(0, 0, -1.1)).multiply(_L.makeRotationX(-Math.PI / 2));
      for (const a of [0, Math.PI]) _part('petal', _J, petalMatrix(_L, a, 0.25, 0.8, 0.45), C.leaf);
      break;
    }
    case 'pollen': {
      _B.compose(f.pos, _q.setFromEuler(_e.set(Math.sin(t * 0.6 + f.k) * 0.4, t * 0.8 + f.k, 0)), _s.setScalar(s));
      GRAINS.forEach(([x, y, z, r], i) => {
        const k = i ? 1 + 0.25 * beat : 1;
        _ball(_B, x * k, y * k, z * k, r, C.pollen);
      });
      break;
    }
  }
}

// Halo du pollen, face à la caméra (dessiné après les fleurs, à la fin de l'image).
export function drawPollenGlow(pos, sc, camQ) {
  _put('glow', _W.compose(pos, camQ, _s.setScalar(sc * S * 2.6)), C.pollen);
}

// ── Éclats ───────────────────────────────────────────────────────────────────
function _spawn(at, vel, ball, s, hex, o = {}) {
  const p = _parts[_partHead]; _partHead = (_partHead + 1) % PART_N;
  p.pos.copy(at); p.vel.copy(vel); p.ball = ball; p.s = s; p.col.setHex(hex);
  p.rot.set(Math.random() * TAU, Math.random() * TAU, 0);
  p.spin.randomDirection().multiplyScalar(7);
  p.max = p.life = o.life ?? 1.2 + Math.random() * 0.6;
  p.g = o.g ?? 5; p.drag = o.drag ?? 1.8; p.drift = !!o.drift;
}

// Explosion d'une fleur : pétales et grains de ses couleurs.
export function floraBurst(at, cols, { n = 30, speed = 7, petals = true, size = 1, dust = false } = {}) {
  if (!_ims) return;
  if (isLite()) n = Math.ceil(n * 0.5);
  for (let i = 0; i < n; i++) {
    const petal = petals && i % 3 !== 2;
    _v.randomDirection().multiplyScalar(speed * size * (0.4 + Math.random())).addScaledVector(UP, speed * 0.35);
    _spawn(at, _v, !petal, (petal ? 0.28 + Math.random() * 0.3 : 0.05 + Math.random() * 0.07) * size * S * (dust ? 0.8 : 1),
      cols[i % cols.length], dust ? { g: -0.6, drag: 2.4, life: 1.4 + Math.random() } : {});
  }
}

export function floraSpeciesBurst(f) {
  switch (f.sp) {
    case 'bud':       return floraBurst(f.pos, [f.col, f.col, C.heart, C.stamen, C.sepal], { n: 36 });
    case 'dandelion': return floraBurst(f.pos, [C.fluff, C.fluff, C.core, C.leaf], { n: 26, speed: 5 });
    case 'sunflower': return floraBurst(f.pos, [C.sun1, C.sun2, C.sun1, C.disc, C.disc2], { n: 44, speed: 8 });
    case 'flytrap':   return floraBurst(f.pos, [C.trap, C.mouth, C.trap, C.tooth], { n: 36 });
    case 'pollen':    return floraBurst(f.pos, [C.pollen, C.stamen, 0xFFC34D], { n: 30, speed: 5, petals: false, dust: true });
  }
}

// Un pétale arraché au bouton (touche non mortelle).
export function floraPop(f) {
  for (let i = 0; i < 2; i++) {
    _v.randomDirection().multiplyScalar(5).addScaledVector(UP, 3);
    _spawn(f.pos, _v, false, 0.5 * S, f.col, { life: 1.3, g: 4, drag: 1 });
  }
}

// Pluie de pétales sur toute la piste autour de at (fin de la fleur géante).
export function floraRain(at, cols, n = 120) {
  for (let i = 0; i < n; i++) {
    _v2.set(at.x + (Math.random() - 0.5) * 60, at.y + 8 + Math.random() * 22, at.z + (Math.random() - 0.5) * 60);
    _spawn(_v2, _v.set(0, -2.5, 0), false, (0.35 + Math.random() * 0.3) * S, cols[i % cols.length],
      { life: 4 + Math.random() * 2, g: 0.3, drag: 0.2, drift: true });
  }
}

// À appeler une fois par image, après toutes les fleurs : avance les éclats et envoie tout au GPU.
export function commitFlora(dt, t) {
  if (!_ims) return;
  for (let i = 0; i < PART_N; i++) {
    const p = _parts[i];
    if (p.life <= 0) continue;
    p.life -= dt;
    p.vel.y -= p.g * dt;
    p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
    if (p.drift) p.vel.x += Math.sin(t * 3 + i) * dt * 1.5;
    p.pos.addScaledVector(p.vel, dt);
    p.rot.addScaledVector(p.spin, dt);
    const k = 1 - p.life / p.max, sc = p.s * (k < 0.7 ? 1 : Math.max(0.001, 1 - (k - 0.7) / 0.3));
    _put(p.ball ? 'ball' : 'petal', _W.compose(p.pos, _q.setFromEuler(_e.set(p.rot.x, p.rot.y, p.rot.z)), _s.setScalar(sc)), p.col);
  }
  for (const name in _ims) {
    const im = _ims[name];
    im.count = _n[name];
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    _n[name] = 0;
  }
}

export function clearFloraParts() { for (const p of _parts) p.life = 0; }

export function disposeFlora() {
  if (_ims) for (const name in _ims) {
    const im = _ims[name];
    scene.remove(im);
    im.geometry.dispose(); im.material.dispose();
  }
  _glowTex?.dispose();
  _ims = null; _glowTex = null;
  _parts.length = 0; _partHead = 0;
  for (const k in _n) _n[k] = 0;
  _glowU.value = DAY_GLOW;
}
