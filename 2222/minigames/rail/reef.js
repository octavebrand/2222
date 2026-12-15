// Le récif de l'Océan, sur le thème principal (m.33-44 ; planche « Le défouloir » du 08/11,
// https://claude.ai/artifact/3dXb8JANecjDWjSD8HphyN) : après la poursuite, où l'on subit sans tirer, on se lâche.
// Le récif est en plein jour, en couleurs vives (retour du 08/11 : les coraux pâles qui s'allumaient sous les poissons
// abattus restaient gris, « dommage ») ; chaque poisson abattu explose en couleurs. Des bancs de sardines (liste `shoals` des cues) arrivent de gauche, de droite ou
// d'en haut, sur des courbes : ceux des côtés descendent vers la sonde, passent devant elle au ras des coraux, virent
// et remontent de l'autre côté ; ceux d'en haut piquent, frôlent les coraux et repartent en montant. Chaque poisson
// suit la courbe avec un petit retard : le banc s'étire et ondule dans les virages. Ils passent d'une traite ; ratés,
// tant pis, ils ne font pas de mal. La caméra se tourne vers le banc qui arrive et lève les yeux vers ceux d'en haut
// (reefSteer, lu par rail/index.js). Sur la variation, une grosse boule arrive de face et passe au-dessus de la sonde.
// Les rais de lumière sont des projecteurs de scène (retour du 09/11 : « on dirait presque déjà des lumières de scène ») :
// des faisceaux blancs (des couleurs disco, essayées, plaisaient moins) qui tombent de sous la surface, balayent
// lentement et éclatent sur les stabs du morceau (liste `stage` des cues : le motif 3, 3¾, 4½ des lanternes de
// l'intro, qui continue dans les graves), tous ensemble (un gauche/droite façon couloir des lanternes, essayé, plaisait moins).
//
// Banc : { bar, beat?, path, n, R, enter? }
//   bar, beat — passage devant la sonde (milieu de la courbe) ; la traversée dure CROSS mesures
//   path      — 'right' | 'left' (d'où il arrive) | 'top' | 'topL' (d'en haut, repart à droite / à gauche) | 'giant'
//   enter     — [bar, beat] : la grosse boule arrive de face à ce temps ; elle est au-dessus de la sonde en bar, beat
// Un saut en arrière dans le morceau (rail/index.js, touches de dev) ranime les poissons.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene } from '../../world.js';
import { fishGeometry } from './setpieces.js';
import { floraBurst } from './flora.js';

const RIDE = 1.2, FLOOR_H = 3.5;     // la sonde au-dessus du rail (rail/index.js, RIDE_H) ; le fond sous le rail (oceanRoute.js)
const CROSS = 2.5, LAG = 0.07;      // mesures de traversée ; retard du dernier poisson (part de la courbe)
const FISH_S = 2, FISH_COL = 0x6F98C0;
const STEER_K = 0.9, STEER_MAX = 1.3, UP_MAX = 1.2;
const POP_HEX = [0xFF7A5C, 0xFFB020, 0xFF4F8B, 0xAA66FF, 0xFFE27A, 0x3FD08A, 0x5FD0FF];
const POP = POP_HEX.map(h => new THREE.Color(h));
const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
// Projecteurs : nombre, longueur, rayons en haut et en bas, haut sous la surface (y), écart au rail (de, jusqu'à) ;
// éclat entre deux stabs, d'un stab, extinction (s) ; balayage (rad) ; halo de la source (u) ; teintes (blanc chaud,
// blanc froid, ceux des rais du soleil). Peu de faisceaux, étalés en profondeur (retour du 10/11) : de grands cônes
// additifs coûtent en remplissage, surtout de près, sur une machine moins puissante.
const SPOT_N = 34, SPOT_L = 60, SPOT_R0 = 0.9, SPOT_R1 = 9, SPOT_TOP = -3, SPOT_LAT = [10, 120];
const SPOT_BASE = 0.18, SPOT_HIT = 1.4, SPOT_FADE = 0.22, SPOT_SWEEP = 0.28, SPOT_GLOW = 22;
const SPOT_COLS = [0xFFFFE0, 0xDFFFF8].map(h => new THREE.Color(h));

// Trajets dans le repère de la sonde (devant, côté, hauteur), par des points de passage ; le passage à 0,5
// (la grosse boule au-dessus de la sonde à 0,8).
const V = (a, l, h) => new THREE.Vector3(a, l, h);
const _flip = pts => pts.map(p => V(p.x, -p.y, p.z));
const _curve = pts => new THREE.CatmullRomCurve3(pts, false, 'centripetal');
const SIDE = [V(62, 105, 18), V(42, 58, 8), V(26, 18, 4), V(21, -14, 5), V(24, -50, 12), V(16, -105, 22)];
const DIVE = [V(42, -18, 75), V(32, -10, 32), V(24, -3, 9), V(18, 4, 4.5), V(14, 14, 6), V(12, 36, 18), V(8, 72, 34)];
const PATHS = { right: _curve(SIDE), left: _curve(_flip(SIDE)), top: _curve(DIVE), topL: _curve(_flip(DIVE)),
  giant: _curve([V(200, -30, 14), V(140, 15, 10), V(80, -10, 12), V(32, 5, 10), V(0, 0, 9), V(-30, 0, 11)]) };

// Coraux : formes, nombre, taille selon l'écart au rail (l) et un hasard (r), hauteur du pied sous le fond.
const CORALS = [
  { geo: branchCoral, n: 900, s: (l, r) => 0.6 + l / 35 + 0.4 * r, y: 0 },
  { geo: fanCoral, n: 450, s: l => 0.55 + l / 32, y: 0, side: THREE.DoubleSide },
  { geo: () => new THREE.SphereGeometry(1.6, 10, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.72, 1), n: 650, s: (l, r) => 0.5 + l / 45 + 0.4 * r, y: -0.1 },
];

export const reefTargets = [];
// L'éclat des projecteurs (0 → 1), sur les stabs : oceanRoute.js en éclaircit l'eau autour, pour porter les flashs (retour du 10/11).
export let reefFlash = 0;
let _path = null, _on = [0, 0], _lastT = -1, _barLen = 1;
let _meshes = [], _fishIM = null, _shoals = [];
let _steer = null, _spots = null, _spotGlow = null, _spotList = [], _stabs = [], _spotOff = [0, 0];
const _eS = new THREE.Euler(0, 0, 0, 'YXZ');
const _smooth = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _a = new THREE.Vector3(), _r = new THREE.Vector3(), _tg = new THREE.Vector3(), _fwd = new THREE.Vector3(), _right = new THREE.Vector3();
const _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3();

// at : { d0, d1 (début du récif, tombant), shoals (liste des cues), toT(bar, beat), on: [t0, t1], stage (liste des cues),
// spotsOff: [t0, t1] (les projecteurs s'éteignent, au bord du récif) }.
export function buildReef(path, at) {
  disposeReef();
  _path = path; _on = at.on; _barLen = at.toT(2) - at.toT(1);
  let seed = 23; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  for (const C of CORALS) {
    const im = new THREE.InstancedMesh(C.geo(), new THREE.MeshLambertMaterial({ emissive: 0x24302F, side: C.side ?? THREE.FrontSide }), C.n);
    for (let i = 0; i < C.n; i++) {
      // Après la porte des vestiges (ruins.js), passée juste après la coupe.
      const d = at.d0 + 10 + rnd() * (at.d1 - at.d0 - 10), l = (rnd() < 0.5 ? -1 : 1) * (5 + 42 * rnd() ** 1.5);
      const { pos, right } = path.getAt(d);
      im.setColorAt(i, POP[Math.floor(rnd() * POP.length)]);
      im.setMatrixAt(i, _m.compose(_a.set(pos.x + right.x * l, pos.y - FLOOR_H + C.y, pos.z + right.z * l),
        _q.setFromEuler(_e.set(0, rnd() * TAU, 0)), _s.setScalar(C.s(Math.abs(l), rnd()))));
    }
    _meshes.push(im);
    scene.add(im);
  }

  // Les projecteurs, en quinconce le long du récif, de près comme au loin (les lointains plus grands, pour se lire).
  _spotList = Array.from({ length: SPOT_N }, (_, i) => {
    const side = i % 2 ? 1 : -1, d = at.d0 + 14 + (i + rnd() * 0.6) * (at.d1 - at.d0 - 20) / SPOT_N, { pos, right, tan } = path.getAt(d);
    const far = rnd() ** 1.6, lat = side * (SPOT_LAT[0] + far * (SPOT_LAT[1] - SPOT_LAT[0]));
    return { side, top: new THREE.Vector3(pos.x + right.x * lat, SPOT_TOP, pos.z + right.z * lat), yaw: Math.atan2(tan.x, tan.z), s: 1 + far * 0.8,
      lean: -side * (0.12 + rnd() * 0.15), ph: rnd() * TAU, w: 0.6 + rnd() * 0.6, col: SPOT_COLS[i % 2] };
  });
  _stabs = (at.stage ?? []).map(c => ({ t: at.toT(c.bar, c.beat) })).sort((x, y) => x.t - y.t);
  _spotOff = at.spotsOff;
  _spots = new THREE.InstancedMesh(new THREE.CylinderGeometry(SPOT_R0, SPOT_R1, SPOT_L, 14, 1, true).translate(0, -SPOT_L / 2, 0),
    new THREE.ShaderMaterial({ uniforms: { uK: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec3 vCol; varying float vV, vF, vD;
        void main() {
          vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal);
          vCol = instanceColor; vV = uv.y; vF = abs(dot(n, normalize(-mv.xyz))); vD = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      // Un cœur étroit et une lueur large autour : le faisceau rayonne au lieu d'être un cône plein.
      fragmentShader: `uniform float uK; varying vec3 vCol; varying float vV, vF, vD;
        void main() { gl_FragColor = vec4(vCol * pow(vV, 1.2) * (0.3 * vF + 0.9 * pow(vF, 6.0)) * smoothstep(420.0, 160.0, vD) * uK, 1.0); }` }), SPOT_N);
  _spots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _spots.setColorAt(0, _c.setHex(0xFFFFFF));
  _spots.frustumCulled = false;
  // Le halo de chaque source, sous la surface : des points (un seul appel de dessin).
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g2 = cv.getContext('2d'), gr = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64);
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute(_spotList.flatMap(P => [P.top.x, P.top.y, P.top.z]), 3));
  gg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(SPOT_N * 3), 3));
  _spotGlow = new THREE.Points(gg, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(cv), size: SPOT_GLOW, vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  _spotGlow.frustumCulled = false;
  _meshes.push(_spots, _spotGlow);
  scene.add(_spots, _spotGlow);

  _shoals = (at.shoals ?? []).map(c => ({ t: at.toT(c.bar, c.beat), enter: c.enter && at.toT(...c.enter), curve: PATHS[c.path],
    n: c.n, R: c.R, u: -1, rel: new THREE.Vector3(), fish: [] }));
  for (const S of _shoals) for (let i = 0; i < S.n; i++) {
    const tgt = { kind: 'drone', pos: new THREE.Vector3(), alive: false, dead: false, col: 0x9FD0FF };
    tgt.onKill = () => _killed(tgt);
    reefTargets.push(tgt);
    S.fish.push({ tgt, r: S.R * 0.75 * (0.55 + 0.45 * Math.sqrt(rnd())), phi: (rnd() - 0.5) * 1.3, th: rnd() * TAU,
      w: (1.1 + 0.4 * rnd()) * 3.6 / (S.R + 0.6), lag: rnd() * (S.enter ? LAG / 2 : LAG), tint: 0.8 + 0.2 * rnd() });
  }
  _fishIM = new THREE.InstancedMesh(fishGeometry(), new THREE.MeshLambertMaterial({ emissive: 0x0E1A26 }), Math.max(1, reefTargets.length));
  _fishIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _fishIM.frustumCulled = false;
  _fishIM.count = 0;
  _fishIM.setColorAt(0, _c.setHex(0xFFFFFF));
  scene.add(_fishIM);
}

// Abattu (combat.js) : il explose en couleurs.
function _killed(tgt) {
  tgt.dead = true;
  floraBurst(tgt.pos, POP_HEX, { n: 28, speed: 11, size: 1.5, petals: false, dust: true });
}

// Le banc que suit la caméra : { yaw (rad, vers la droite), up (rad, vers le haut) }, ou null.
export function reefSteer() { return _steer; }

export function updateReef(t, dist, beat) {
  if (!_path) return;
  if (t < _lastT - 0.5) for (const tg of reefTargets) tg.dead = false;
  _lastT = t;
  const on = t > _on[0] && t < _on[1];
  for (const im of _meshes) im.visible = on;
  _fishIM.visible = on;
  _steer = null;
  if (!on) { for (const tg of reefTargets) tg.alive = false; reefFlash = 0; return; }

  const g = _path.getAt(dist);
  _fwd.copy(g.tan); _right.copy(g.right);
  let n = 0, best = null;
  for (const S of _shoals) {
    S.u = S.enter ? (t - S.enter) / (S.t - S.enter) * 0.8 : (t - S.t) / (CROSS * _barLen) + 0.5;
    const vis = S.u >= 0 && S.u <= 1 + LAG;
    if (vis) {
      S.curve.getPoint(Math.min(1, Math.max(0, S.u - LAG / 2)), S.rel);
      if (S.u <= (S.enter ? 0.85 : 0.55) && S.fish.some(f => !f.tgt.dead) && (!best || S.t < best.t)) best = S;
    }
    for (const f of S.fish) {
      const uf = S.u - f.lag, T = f.tgt;
      T.alive = vis && !T.dead && uf >= 0 && uf <= 1;
      if (!T.alive) continue;
      S.curve.getPoint(uf, _r);
      const p = _path.getAt(dist + _r.x);
      _a.copy(p.pos).addScaledVector(p.right, _r.y);
      _a.y += RIDE + _r.z;
      const th = f.th + f.w * t, r = f.r * (1 + 0.06 * beat);
      T.pos.set(_a.x + Math.cos(th) * r * Math.cos(f.phi), _a.y + r * Math.sin(f.phi) + 0.3 * Math.sin(t * 2 + f.th), _a.z + Math.sin(th) * r * Math.cos(f.phi));
      // Le nez dans le sens de la nage du banc, un peu dévié par la ronde.
      S.curve.getTangent(uf, _tg);
      _Z.copy(_fwd).multiplyScalar(_tg.x).addScaledVector(_right, _tg.y).addScaledVector(UP, _tg.z).normalize()
        .addScaledVector(_a.set(-Math.sin(th), 0, Math.cos(th)), 0.45).normalize();
      _X.crossVectors(UP, _Z).normalize(); _Y.crossVectors(_Z, _X);
      _fishIM.setMatrixAt(n, _m.makeBasis(_X.multiplyScalar(FISH_S), _Y.multiplyScalar(FISH_S), _Z.multiplyScalar(FISH_S)).setPosition(T.pos));
      _fishIM.setColorAt(n++, _c.setHex(FISH_COL).multiplyScalar(f.tint));
    }
  }
  _fishIM.count = n;
  if (n) { _fishIM.instanceMatrix.needsUpdate = true; _fishIM.instanceColor.needsUpdate = true; }
  _updateSpots(t);
  if (best) {
    const a = Math.max(8, best.rel.x);
    _steer = { yaw: Math.max(-STEER_MAX, Math.min(STEER_MAX, Math.atan2(best.rel.y, a) * STEER_K)),
               up: Math.max(-0.3, Math.min(UP_MAX, Math.atan2(best.rel.z, a) * STEER_K)) };
  }
}

// Les projecteurs : chaque stab les allume tous ; ils balayent lentement.
function _updateSpots(t) {
  let hit = -100;
  for (const S of _stabs) { if (S.t > t) break; hit = S.t; }
  const k = 1 - _smooth(_spotOff[0], _spotOff[1], t), gc = _spotGlow.geometry.attributes.color;
  reefFlash = k * Math.exp(-(t - hit) / SPOT_FADE);
  _spots.material.uniforms.uK.value = k;
  _spotList.forEach((P, i) => {
    const sw = Math.sin(t * P.w + P.ph) * SPOT_SWEEP, fl = Math.exp(-(t - hit) / SPOT_FADE);
    _spots.setMatrixAt(i, _m.compose(P.top, _q.setFromEuler(_eS.set(sw, P.yaw, P.lean + 0.5 * sw * P.side)), _s.setScalar(P.s)));
    _spots.setColorAt(i, _c.copy(P.col).multiplyScalar(SPOT_BASE + SPOT_HIT * fl));
    _c.multiplyScalar(0.6 * k); gc.setXYZ(i, _c.r, _c.g, _c.b);
  });
  _spots.instanceMatrix.needsUpdate = true; _spots.instanceColor.needsUpdate = true; gc.needsUpdate = true;
}

export function disposeReef() {
  for (const im of [..._meshes, _fishIM]) {
    if (!im) continue;
    scene.remove(im);
    im.geometry.dispose(); im.material.map?.dispose(); im.material.dispose();
  }
  _meshes = []; _fishIM = null; _shoals = []; _spots = _spotGlow = null; _spotList = []; _stabs = []; reefFlash = 0;
  reefTargets.length = 0; _path = null; _steer = null; _lastT = -1;
}

// Corail en branches : des cylindres qui se divisent (trois étages), sur un pied.
export function branchCoral() {
  const parts = [], up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  const grow = (x, y, z, dir, len, r, depth) => {
    const g = new THREE.CylinderGeometry(r * 0.7, r, len, 5).translate(0, len / 2, 0);
    g.applyQuaternion(q.setFromUnitVectors(up, dir)).translate(x, y, z);
    parts.push(g.toNonIndexed());
    const ex = x + dir.x * len, ey = y + dir.y * len, ez = z + dir.z * len;
    if (depth === 0) { parts.push(new THREE.IcosahedronGeometry(r * 1.1, 0).translate(ex, ey, ez)); return; }
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * TAU + depth * 1.3, d = dir.clone().add(new THREE.Vector3(Math.cos(a) * 0.65, 0, Math.sin(a) * 0.65)).normalize();
      grow(ex, ey, ez, d, len * 0.72, r * 0.68, depth - 1);
    }
  };
  grow(0, 0, 0, up.clone(), 1.6, 0.32, 2);
  parts.forEach(g => { g.deleteAttribute('uv'); });
  return mergeGeometries(parts);
}
// Gorgone : un éventail plat, debout, sur un court pied.
export function fanCoral() {
  const fan = new THREE.RingGeometry(0.3, 3.2, 18, 4, 0.15, Math.PI - 0.3).translate(0, 0.4, 0).toNonIndexed();
  const foot = new THREE.CylinderGeometry(0.1, 0.16, 0.6, 5).translate(0, 0.3, 0).toNonIndexed();
  [fan, foot].forEach(g => g.deleteAttribute('uv'));
  return mergeGeometries([fan, foot]);
}
