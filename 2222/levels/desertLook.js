// L'habillage du désert (planche du 28/12, https://claude.ai/artifact/2Ks3nbR1tVL6TyMuz65Ytz), posé en fin de load() par
// dressDesert, défait par undressDesert. desert.js place (relief, palmiers, cactus, rochers, mares, pylônes, galerie), ce
// fichier dessine : le sable en facettes jusqu'à l'horizon, les grands anneaux, le minaret, le dôme de la grotte, le ciel,
// la lune, et la poussée de verdure sous la pluie de midi (desertRain, calendar.js).
import * as THREE from 'three';
import { scene, camera, occupiedPositions } from '../world.js';
import { dayTime, CYCLE, sun, ambLight, hemiLight, skyMesh, skyMat, starsMesh, sunDisc, sunHalo, clouds, setSunAzimuthOffset, relaySun } from '../sky.js';
import { addCircleCollider } from '../collision.js';
import { isRaining, setRainBare } from '../rain.js';
import { getDesertWindPush } from '../minigames/desertWind.js';
import { isLite } from '../quality.js';

const TAU = Math.PI * 2, RAD = Math.PI / 180, UP = new THREE.Vector3(0, 1, 0);
const { smoothstep: ss, lerp: mix, clamp } = THREE.MathUtils;
const C = h => new THREE.Color(h), V = (x, y, z) => new THREE.Vector3(x, y, z);
const D = new THREE.Object3D(), c2 = C(0), t3 = V(0, 0, 0);
const FAR = 1600, MOON_D = 1200;

let _look = null;                            // tout ce qui se défait au déchargement ; null hors du désert
let H = null;                                // relief du niveau
let SPAWN = null, OASES = [], MIN = null, DOME = null;     // [x, z, rayon de la mare], [x, z], [x, z]
let _spots = null;                           // palmiers, cactus, rochers, PNJ : ce que les semis évitent

// Tirages propres à l'habillage : ils ne décalent pas ceux du niveau.
let _seed = 1;
const R = (a = 1, b) => { _seed = _seed * 16807 % 2147483647; const r = _seed / 2147483647; return b === undefined ? r * a : a + r * (b - a); };

// ── Couleurs ──────────────────────────────────────────────────────────────────
const SAND = C(0xDEAA5E), SAND_NIGHT = C(0x8C98B8), SHORE = C(0xD4B570), SHORE_WET = new THREE.Color().setRGB(.3, .53, .2);
const WH = C(0xF0E8D8), WH2 = C(0xE0CDB0), TQ = C(0x72C4A0), CO = C(0xE88A6A), LI = C(0xB9A2DC), DK = C(0x2E3350);
const GREEN = [0x3F8F4C, 0x5FAE5C, 0x2F8468, 0x8DBB58].map(C), SAGE = [0x7FAF6A, 0x5E9C74, 0xA8BF6C, 0xD99A78].map(C);
const STONE = [0xA8692E, 0xBE8250, 0xD09A70, 0xC48468].map(C), PASTEL = [0xF2A0B4, 0xFFD27A, 0xFFF1DC, 0xB9A2DC, 0xF08A6A].map(C);
const LEAFY = [0x3F8F4C, 0x5FAE5C, 0x2F8468, 0x7FB850].map(C);
const pickC = (l, s = .07) => l[Math.floor(R(l.length))].clone().multiplyScalar(R(1 - s, 1 + s));

// ── Shaders ───────────────────────────────────────────────────────────────────
const f = (v = 0) => ({ value: v }), v3u = () => ({ value: V(0, 0, 0) });
const U = {
  uT: f(), uNz: f(null), uSand: v3u(), uOa: { value: [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)] }, uMin: { value: new THREE.Vector2() },
  uG: f(), uK: f(1), uWet: f(), uNight: f(), uOnde: f(), uLan: f(), uPyl: f(), uGust: f(), uLight: v3u(), uHaze: v3u(), uHk: f(),
  sA: v3u(), sB: v3u(), sZ: v3u(), sSun: { value: V(0, 1, 0) }, sSunC: v3u(), sVis: f(), sR: f(.05), sLow: f(), sMoon: { value: V(0, 1, 0) }, sMoonK: f(),
};
const NOISE = `
  uniform sampler2D uNz;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = p-i; return textureLod(uNz, (i+f*f*(3.-2.*f)+.5)/256., 0.).r; }
`;
// Le ciel, partagé par la coupole et l'eau : couleurs d'écran, sans conversion, comme sky.js. uHaze : la brume du moment.
const SKY = `
  uniform vec3 sA, sB, sZ, sSun, sSunC, sMoon, uHaze; uniform float uHk, sVis, sR, sLow, sMoonK;
  vec3 skyBase(vec3 d) {
    float t = (d.y+1.)/2., y = max(d.y, 0.); vec3 k = t < .15 ? sA : t < .4 ? mix(sA, sB, (t-.15)/.25) : mix(sB, sZ, (t-.4)/.6);
    return mix(k, uHaze, uHk*(exp(-y*13.)*.8+exp(-y*3.6)*.2));
  }
`;

// Bouts de shader dans un matériau three. vtx : après begin_vertex ; nor : après la normale. key : un nom par combinaison
// (clé du programme compilé).
function fx(m, key, { vpre = '', vtx = '', pre = '', nor = '' }) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uT;${vpre}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vtx}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uT, uG, uK, uWet, uOnde, uLan, uNight; uniform vec3 uSand, uLight, uOa[3]; uniform vec2 uMin;${pre}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n${nor}`);
  };
  m.customProgramCacheKey = () => 'desert-' + key;
  return m;
}
const two = { side: THREE.DoubleSide };
const flat = o => new THREE.MeshPhongMaterial({ flatShading: true, shininess: 6, ...o });
const toyMat = () => fx(flat({ vertexColors: true, shininess: 8 }), 'jouet', { nor: 'totalEmissiveRadiance += diffuseColor.rgb*uLight*.1;' });

// Le sable. La vague verte (uG) part des mares et gagne l'horizon ; uK : 0 elle pousse, 1 le sable la ravale.
const _sandMat = () => fx(flat({ shininess: 4 }), 'sable', {
  vpre: 'flat varying vec3 vF;', vtx: 'vF = position;', pre: 'flat varying vec3 vF;' + NOISE,
  nor: `
    vec3 c = uSand; vec2 p = vF.xz; float r = hash(p*.37+.5);
    c *= .955+.09*r;
    c = mix(c, c*vec3(1.05, .88, .84), smoothstep(3., -5., vF.y)*.7);
    c = mix(c, c*vec3(1.04, 1.05, 1.12), smoothstep(3., 10., vF.y)*.6);
    float dd = 1e3;
    for (int i = 0; i < 3; i++) { float e = distance(p, uOa[i].xy)-uOa[i].z; dd = min(dd, max(0., e)); c = mix(c, vec3(.33, .5, .2)*(.9+.25*r), step(e+r*2.2, 4.2)*.75); }
    c *= 1.-.2*uWet;
    if (uG > 0.) {
      dd = (dd < 95. ? dd/95. : 1.+.25*(1.-exp(-(dd-95.)/260.)))+r*.06;
      float t = clamp((uG-dd)/.12, 0., 1.), n = noise(p*.055+3.);
      c = mix(c, mix(vec3(.2, .47, .17), vec3(.42, .6, .2), clamp(n*1.5-.25+r*.35, 0., 1.)), t*.94);
      totalEmissiveRadiance += mix(vec3(.55, 1., .35), vec3(1., .72, .35), uK)*t*(1.-t)*4.*mix(.42, .12, uK);
    }
    diffuseColor.rgb = c;
    if (uOnde > 0.) {
      float d = distance(p, uMin), w = mod(uT*16., 230.)-d-r*5.;
      totalEmissiveRadiance += mix(vec3(.1, .55, .75), vec3(.75, .3, .6), r)*step(0., w)*exp(-w*.16)*uOnde*.3*smoothstep(170., 90., d);
    }`,
});

// ── Géométrie ─────────────────────────────────────────────────────────────────
const tri = (P, ...a) => { for (const v of a) P.push(...v); };
function soup(P, K, N) {
  const g = new THREE.BufferGeometry(), at = (k, l) => g.setAttribute(k, new THREE.Float32BufferAttribute(l, 3));
  at('position', P);
  if (K) at('color', K);
  if (N) at('normal', N); else g.computeVertexNormals();
  return g;
}
const mtx = (x, y, z, rx, ry, rz, sx, sy = sx, sz = sx) => {
  D.rotation.order = 'YXZ'; D.position.set(x, y, z); D.rotation.set(rx, ry, rz); D.scale.set(sx, sy, sz); D.updateMatrix();
  return D.matrix.clone();
};
const limb = (a, b, w) => {
  const d = b.clone().sub(a), l = d.length();
  D.position.copy(a).addScaledVector(d, .5); D.quaternion.setFromUnitVectors(UP, d.normalize()); D.scale.set(w, l, w); D.updateMatrix();
  return D.matrix.clone();
};
// Réunit des géométries placées : [[géométrie, matrice, teinte ou couleur ?]…]
function join(list) {
  const P = [], N = [], K = [], v = V(0, 0, 0), nm = new THREE.Matrix3();
  for (const [g0, m, t = 1] of list) {
    const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, n = g.attributes.normal, k = g.attributes.color, c = t.isColor ? t : { r: t, g: t, b: t };
    nm.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
      K.push(c.r * (k ? k.getX(i) : 1), c.g * (k ? k.getY(i) : 1), c.b * (k ? k.getZ(i) : 1));
    }
  }
  return soup(P, K, N);
}
function inst(geo, mat, list, shadow = true, parent = _look.group) {
  if (!list.length) return null;
  const o = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((l, i) => { o.setMatrixAt(i, l.m); if (l.c) o.setColorAt(i, l.c); });
  o.castShadow = shadow; o.receiveShadow = true; o.frustumCulled = false;
  parent.add(o);
  return o;
}
const toy = (parts, mat = _look.toy) => { const o = new THREE.Mesh(join(parts), mat); o.castShadow = o.receiveShadow = true; return o; };
const cyl = (a, b, n) => new THREE.CylinderGeometry(a, b, 1, n), torus = (r, t, a = 6, b = 14) => new THREE.TorusGeometry(r, t, a, b);
const ico = new THREE.IcosahedronGeometry(1, 1), ico0 = new THREE.IcosahedronGeometry(1, 0), stemG = cyl(.82, 1, 7);
const _shared = new Set([ico, ico0, stemG]); // communes à toutes les visites : jamais détruites

const _solid = (x, z, r, top) => addCircleCollider(x, z, r, top, _look.group);
// Un point libre pour un semis de rayon r : hors des PNJ, des rochers, des cactus, du minaret, du dôme, des mares, du départ.
const _free = (x, z, r) => _spots.npcs.every(n => Math.hypot(n.x - x, n.z - z) > r)
  && _spots.rocks.every(q => Math.hypot(q.x - x, q.z - z) > q.s + r * .5) && _spots.cacti.every(q => Math.hypot(q.x - x, q.z - z) > r * .5 + .4)
  && Math.hypot(x - MIN[0], z - MIN[1]) > 9 + r * .5 && Math.hypot(x - DOME[0], z - DOME[1]) > 12 + r * .5
  && OASES.every(o => Math.hypot(x - o[0], z - o[1]) > o[2] + 1 + r * .3) && Math.hypot(x - SPAWN.x, z - SPAWN.z) > 3;
const _palmNear = (x, z, r) => _spots.palms.some(p => Math.hypot(p.x - x, p.z - z) < r);

// ── Sol ───────────────────────────────────────────────────────────────────────
// Au-delà des 80 u du niveau : les mêmes coussins, de plus en plus grands.
const _farH = (x, z, rawH) => {
  const d = Math.hypot(x, z), k = ss(d, 88, 190);
  return k ? H(x, z) * (1 - k) + (rawH(x * .2 + 3, z * .2 - 5) * (2.2 + 1.6 * ss(d, 180, 600)) - 5) * k : H(x, z);
};
// Un sommet tous les 2 u jusqu'à 80 u, avec les diagonales de PlaneGeometry (le relief sous les pieds est celui de heightFn),
// puis des facettes de plus en plus grandes.
function _ground(rawH) {
  const s = [], P = [], I = [];
  for (let i = 0; i <= 40; i++) s.push(i * 2);
  for (let w = 2; s.at(-1) < 900;) { w *= 1.075; s.push(s.at(-1) + w); }
  const ax = [...s.slice(1).reverse().map(v => -v), ...s], m = ax.length;
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    P.push(ax[i], _farH(ax[i], ax[j], rawH), ax[j]);
    if (i && j) { const d = j * m + i; I.push(d - m - 1, d - 1, d - m, d - 1, d, d - m); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  const o = new THREE.Mesh(g, _sandMat());
  o.receiveShadow = o.castShadow = true; o.frustumCulled = false;
  _look.group.add(o);
}
function _rings(rawH) {
  const P = [], cols = [0xE8B48A, 0xD99A86, 0xE9C79A, 0xC9A0B4, 0xA9BFC0].map(C);
  _seed = 88;
  [[.35, 210], [1.25, 290], [2.1, 200], [2.75, 320], [3.5, 220], [4.3, 300], [5.05, 330], [5.75, 250]].forEach(([a, r], i) => {
    const x = Math.cos(a) * r, z = Math.sin(a) * r, s = r * R(.09, .15);
    P.push([torus(s, s * .13, 7, 20), mtx(x, _farH(x, z, rawH) + s * .55, z, 0, Math.atan2(-x, -z) + (i % 2 ? .5 : -.4), 0, 1), i % 2 ? WH : cols[i % 5]]);
  });
  const o = toy(P);
  o.castShadow = o.receiveShadow = false; o.frustumCulled = false;
  _look.group.add(o);
}

// ── Palmiers, cactus, rochers ─────────────────────────────────────────────────
const _white = o => flat({ color: 0xffffff, ...o });
function _palms(palms) {
  const n = 7, starP = [], bellP = [], ring = (i, r, y) => [Math.cos(i / 8 * TAU) * r, y, Math.sin(i / 8 * TAU) * r];
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, at = (r, e, y) => [Math.sin(a + e) * r, y, Math.cos(a + e) * r];
    const o = [0, .32, 0], u = [0, -.1, 0], k = at(.55, 0, .34), l = at(.52, -.34, .12), q = at(.52, .34, .12), t = at(1.12, 0, -.34);
    tri(starP, o, l, k, o, k, q, k, l, t, k, t, q, u, t, l, u, q, t, u, l, o, u, o, q);
  }
  for (let i = 0; i < 8; i++) tri(bellP, [0, .42, 0], ring(i + 1, .72, .2), ring(i, .72, .2), ring(i, .72, .2), ring(i + 1, .72, .2), ring(i + 1, 1, -.3), ring(i, .72, .2), ring(i + 1, 1, -.3), ring(i, 1, -.3), [0, .02, 0], ring(i, 1, -.3), ring(i + 1, 1, -.3));
  const trunks = [], nuts = [], K = [[], [], [], []], W = 2.4; // assiettes, cloche, boule, étoile
  palms.forEach((p, i) => {
    const e = p.m.elements, x = e[12] + e[4] / 2, y = e[13] + e[5] / 2, z = e[14] + e[6] / 2, k = (i * 3 + (i >> 2)) % 4;
    _seed = 300 + i * 71; R();
    const c = pickC(GREEN), yaw = R(TAU), tl = R(-.1, .1), put = (dy, sx, sy, col = c) => K[k].push({ m: mtx(x, y + dy, z, tl, yaw, tl, sx, sy, sx), c: col });
    trunks.push({ m: p.m, c: C(0x9A6A3A).multiplyScalar(R(.9, 1.15)) });
    if (k === 0) { put(.05, W * .95, .34); put(.85, W * .58, .3, c.clone().multiplyScalar(1.18)); trunks.push({ m: mtx(x, y + .45, z, 0, 0, 0, 1), c: C(0x9A6A3A) }); }
    else if (k === 1) put(.1, W * .85, 1.9);
    else if (k === 2) put(W * .42, W * .66, W * .6);
    else { put(.05, W * 1.05, W * .8); for (let j = 0; j < 3; j++) nuts.push({ m: mtx(x + Math.sin(yaw + j * 2.1) * .3, y - .16, z + Math.cos(yaw + j * 2.1) * .3, 0, 0, 0, .19), c: C(0xE08A4A) }); }
    _solid(p.x, p.z, .24, p.top);
  });
  inst(cyl(.13, .24, 6), _white(), trunks);
  inst(new THREE.SphereGeometry(1, 8, 4), _white(), K[0]); inst(soup(bellP), _white(two), K[1]); inst(ico, _white(), K[2]); inst(soup(starP), _white(two), K[3]);
  inst(ico, _white(), nuts);
}
function _cacti(cacti) {
  const arm = (s, y, h) => [[cyl(.13, .13, 7), limb(V(0, y, 0), V(s * .52, y, 0), .13)], [ico, mtx(s * .52, y, 0, 0, 0, 0, .14)], [cyl(.12, .13, 7), limb(V(s * .52, y, 0), V(s * .52, y + h, 0), 1)], [ico, mtx(s * .52, y + h, 0, 0, 0, 0, .125)]];
  const geos = [
    join([[cyl(.2, .24, 8), mtx(0, .9, 0, 0, 0, 0, 1, 1.8, 1)], [ico, mtx(0, 1.8, 0, 0, 0, 0, .205)], ...arm(1, .8, .62), ...arm(-1, 1.08, .42)]),
    join([[ico, mtx(0, .36, 0, 0, .3, 0, .46, .42)], [ico, mtx(.04, .98, 0, 0, 1, 0, .34, .33)], [ico, mtx(-.02, 1.45, .02, 0, 2, 0, .24)]]),
    join([[torus(.62, .19, 7, 12), mtx(0, .92, 0, 0, 0, 0, 1)], [cyl(.2, .26, 7), mtx(0, .12, 0, 0, 0, 0, 1, .4, 1)]]),
  ], K = [[], [], []], blooms = [];
  cacti.forEach((q, i) => {
    _seed = 500 + i * 37; R();
    const k = [0, 1, 0, 2, 1][i % 5], s = clamp(q.h / 1.9, .8, 1.9), y = H(q.x, q.z) - .08, top = y + s * [2.02, 1.72, 1.76][k];
    K[k].push({ m: mtx(q.x, y, q.z, 0, R(TAU), 0, s), c: pickC([0x4F9A58, 0x3F8A62, 0x6FA850].map(C)) });
    if (k || i % 2) blooms.push({ m: mtx(q.x, top, q.z, 0, 0, 0, s * .12), c: pickC(PASTEL) });
    _solid(q.x, q.z, .3, top);
  });
  geos.forEach((g, k) => inst(g, _white(k ? {} : two), K[k]));
  inst(ico, _white(), blooms);
}
function _rocks(rocks) {
  const own = [], piles = [], crystals = [], floats = [];
  rocks.forEach((r, i) => {
    _seed = 700 + i * 41; R(); R();
    const k = [0, 1, 2, 0, 3][i % 5], y = H(r.x, r.z), s = r.s, yaw = R(TAU), c = pickC(STONE);
    if (k === 0) own.push({ m: r.m, c });
    else if (k === 1) {
      let h = y - .15, w = s * .95;
      for (let j = 0; j < 3; j++) { const t = w * .42; piles.push({ m: mtx(r.x + R(-.08, .08) * s, h + t * .8, r.z + R(-.08, .08) * s, R(-.06, .06), yaw + j, R(-.06, .06), w, t, w * .9), c: j === 1 ? c.clone().lerp(WH, .35) : c.clone().multiplyScalar(1 + j * .06) }); h += t * 1.55; w *= .66; }
    } else if (k === 2) {
      piles.push({ m: mtx(r.x, y + s * .12, r.z, 0, yaw, 0, s, s * .4, s * .9), c });
      floats.push({ m: mtx(r.x, y + s * .95 + .5, r.z, 0, yaw, 0, s * .62, s * .5, s * .58), c: c.clone().lerp(WH, .25) });
      if (s > 1.1) floats.push({ m: mtx(r.x + s * .2, y + s * 1.7 + .8, r.z, 0, yaw + 1, 0, s * .3), c: c.clone().lerp(WH, .5) });
    } else for (let j = 0; j < 3; j++) {
      const b = yaw + j * 2.1, q = j ? s * .5 : 0, h = s * (j ? .8 : 1.35), w = s * (j ? .3 : .42);
      crystals.push({ m: mtx(r.x + Math.sin(b) * q, y + h * .55, r.z + Math.cos(b) * q, j ? .3 : 0, b, 0, w, h, w), c: [C(0xE9A58C), C(0xD9897E), C(0xF2C09A)][j].multiplyScalar(R(.95, 1.05)) });
    }
    if (s > .9) _solid(r.x, r.z, s * .8, y + s * [.7, 1.4, 2, 1.8][k]);
  });
  inst(ico0, _white(), own); inst(ico, _white(), piles); inst(new THREE.OctahedronGeometry(1, 0), _white(), crystals);
  inst(ico0, fx(_white(), 'flotte', { vtx: 'transformed.y += sin(uT*.8+instanceMatrix[3].x*3.)*.16;' }), floats);
}

// ── Oasis ─────────────────────────────────────────────────────────────────────
// Une forme par oasis : tiges à boules, feuilles sur l'eau, buissons ronds.
function _oases() {
  const stem = [], ball = [], pad = [], bush = [], ok = (x, z, q) => _spots.npcs.every(n => Math.hypot(n.x - x, n.z - z) > q) && !_palmNear(x, z, q * .6);
  OASES.forEach(([ox, oz, r], i) => {
    const y0 = H(ox, oz), open = Math.atan2(-ox, -oz);
    _seed = 2000 + i * 97; R();
    if (i === 0) for (let k = 0; k < 46; k++) {
      const a = open + .6 + R(TAU - 1.2), q = r + R(.2, 2.1), x = ox + Math.sin(a) * q, z = oz + Math.cos(a) * q, h = R(.7, 2.1), y = H(x, z);
      if (!ok(x, z, .9)) continue;
      const lx = R(-.12, .12), lz = R(-.12, .12);
      stem.push({ m: limb(V(x, y - .1, z), V(x + lx * h, y + h, z + lz * h), .035), c: pickC(GREEN) });
      ball.push({ m: mtx(x + lx * h, y + h + .1, z + lz * h, 0, 0, 0, R(.12, .24)), c: pickC(PASTEL) });
    }
    if (i === 1) for (let k = 0, l = []; k < 60 && l.length < 11; k++) {
      const a = R(TAU), s = R(.3, .72), q = Math.sqrt(R()) * (r - s - .1), x = ox + Math.sin(a) * q, z = oz + Math.cos(a) * q;
      if (l.some(e => Math.hypot(e[0] - x, e[1] - z) < e[2] + s + .08)) continue;
      l.push([x, z, s]); pad.push({ m: mtx(x, y0 + .12, z, 0, R(TAU), 0, s, .07, s), c: pickC(GREEN) });
      if (k % 2) ball.push({ m: mtx(x, y0 + .3, z, 0, 0, 0, s * .32), c: pickC(PASTEL) });
    }
    for (let k = 0, n = i === 2 ? 22 : 8; k < n; k++) {
      const a = open + .8 + R(TAU - 1.6), q = r + R(1, 3), x = ox + Math.sin(a) * q, z = oz + Math.cos(a) * q, s = R(.35, i === 2 ? .95 : .55);
      if (!ok(x, z, 1.3)) continue;
      bush.push({ m: mtx(x, H(x, z) + s * .45, z, 0, R(TAU), 0, s, s * .85, s), c: pickC(GREEN) });
      if (s > .7) for (let j = 0; j < 4; j++) { const b = R(TAU); ball.push({ m: mtx(x + Math.sin(b) * s * .8, H(x, z) + s * R(.6, 1.05), z + Math.cos(b) * s * .8, 0, 0, 0, .1), c: pickC(PASTEL) }); }
    }
    const disc = (rr, y, mat) => { const o = new THREE.Mesh(new THREE.CircleGeometry(rr, 20).rotateX(-Math.PI / 2), mat); o.position.set(ox, y0 + y, oz); o.receiveShadow = true; _look.group.add(o); return o; };
    disc(r + 1.4, .01, _look.shore); disc(r + .5, .06, _waterMat([ox, oz, r]));
  });
  inst(stemG, _white(), stem); inst(ico, _white(), ball); inst(cyl(1, .92, 8), _white(), pad); inst(ico, _white(), bush);
}
const _waterMat = p => new THREE.ShaderMaterial({
  uniforms: { ...U, uP: { value: V(...p) } },
  vertexShader: 'varying vec3 vW; void main() { vW = (modelMatrix*vec4(position, 1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW, 1.); }',
  fragmentShader: `varying vec3 vW; uniform float uT, uGust; uniform vec3 uP, uLight; ${SKY}
    void main() {
      vec2 q = vW.xz-uP.xy; float an = .31416, d = uP.z-length(q)*cos(mod(atan(q.y, q.x)+an/2., an)-an/2.);
      if (d < 0.) discard;
      vec3 v = normalize(cameraPosition-vW), b = mix(vec3(.62, .93, .84), vec3(.3, .78, .8), step(.7, d));
      b = mix(b, vec3(.16, .6, .7), step(1.7, d))*uLight;
      b = mix(b, skyBase(reflect(-v, vec3(0., 1., 0.))), .12+.5*pow(1.-v.y, 3.));
      float g = fract(d*.42+uT*(.35+uGust)*.16);
      gl_FragColor = vec4(mix(b, vec3(.92, 1., .96)*uLight, step(abs(g-.5), .045)*step(.35, d)*.6), 1.);
    }`,
});

// ── Minaret ───────────────────────────────────────────────────────────────────
function _minaret() {
  const P = [], W = [], o = new THREE.Group(), open = Math.atan2(-MIN[0], -MIN[1]), y0 = H(...MIN);
  o.position.set(MIN[0], y0, MIN[1]); _look.group.add(o);
  const c = (a, b, n, y, h, col) => P.push([cyl(a, b, n), mtx(0, y + h / 2, 0, 0, 0, 0, 1, h, 1), col]), LAY = mtx(0, 0, 0, Math.PI / 2, 0, 0, 1);
  const win = (r, y, off = 0) => { for (let i = 0; i < 3; i++) { const a = open + off + i / 3 * TAU; W.push([cyl(.34, .34, 8), mtx(Math.sin(a) * r, y, Math.cos(a) * r, 0, a, 0, 1).multiply(LAY).scale(t3.set(1, .16, 1.35))]); } };
  const door = (r, y, rad, n, list, col) => list.push([cyl(rad, rad, n), mtx(Math.sin(open) * r, y, Math.cos(open) * r, 0, open, 0, 1).multiply(LAY).scale(t3.set(1, .5, 1.25)), col]);
  c(6, 6.4, 8, -4, 4.4, WH2); c(3.6, 4.6, 8, .4, 2.6, WH); c(.55, 2.3, 10, 3, 27, WH);
  win(2.06, 7.5); win(1.7, 13.2, 1); win(1.35, 18.6);
  P.push([ico, mtx(0, 30.6, 0, 0, 0, 0, 1.25), CO]);
  door(3.95, 1.5, 1.35, 10, P, TQ); door(4.07, 1.4, 1, 10, W, 1);
  [[4.6, 11, TQ, .34], [3.7, 18, CO, .3], [2.8, 24.4, LI, .26]].forEach(([r, y, col, t], i) => {
    const q = toy([[torus(r, t, 6, 16), mtx(0, 0, 0, Math.PI / 2 + .12, 0, 0, 1), col], [ico, mtx(r, 0, 0, 0, 0, 0, t * 2.1), WH]]);
    q.position.y = y; o.add(q); _look.spins.push({ o: q, y, v: .18 * (i % 2 ? -1 : 1), p: i * 2 });
  });
  const w = toy(W, fx(flat({ color: 0x39405E }), 'lanterne', { nor: 'totalEmissiveRadiance += vec3(1., .62, .22)*uLan*1.3;' }));
  w.castShadow = false;
  o.add(toy(P), w);
  const l = _look.lantern = new THREE.Sprite(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: U.uLan },
    vertexShader: 'varying vec2 u; void main() { u = uv*2.-1.; vec4 p = modelViewMatrix*vec4(0., 0., 0., 1.); p.xy += position.xy*24.; gl_Position = projectionMatrix*p; }',
    fragmentShader: 'varying vec2 u; uniform float k; void main() { float r = length(u); gl_FragColor = vec4(vec3(1., .66, .3)*exp(-r*3.4)*.3*(1.-smoothstep(.7, 1., r))*k, 1.); }',
  }));
  l.position.y = 25.4; l.renderOrder = 4; o.add(l);
  _solid(MIN[0], MIN[1], 6.2, Infinity);
}

// ── Grotte ────────────────────────────────────────────────────────────────────
// Le dôme couvre la galerie de desert.js (même repère local : elle s'enfonce vers -z). Cinq lampes au-dessus de la porte,
// une par pylône éveillé ; au cinquième, la porte ronde descend dans le sol.
const GATE_Z = 4.2, GATE_Y = 2.1;
function _cave(cave) {
  const o = _look.cave = new THREE.Group();
  o.position.copy(cave.position); o.rotation.copy(cave.rotation); _look.group.add(o);
  // Le trou de la coque, au pixel (ses facettes sont bien plus grandes que la porte), aux douze côtés du tunnel.
  const shell = toy([[new THREE.IcosahedronGeometry(1, 2), mtx(0, -.6, -6.5, 0, .3, 0, 10, 8.6, 10), C(0xD9A878)], [ico, mtx(0, 8.7, -6.5, 0, 0, 0, 1.1), TQ]],
    fx(flat({ vertexColors: true, shininess: 8 }), 'dome', { vpre: 'varying vec3 vP;', vtx: 'vP = position;', pre: 'varying vec3 vP;', nor: '{ vec2 q = vP.xy-vec2(0., 1.9); if (vP.z > 0. && length(q)*cos(mod(atan(q.x, q.y), .5236)-.2618) < 2.994) discard; } totalEmissiveRadiance += diffuseColor.rgb*uLight*.1;' }));
  const tube = toy([[new THREE.CylinderGeometry(3.1, 3.1, 1, 12, 1, true), mtx(0, 1.9, 1.6, Math.PI / 2, 0, 0, 1, 5, 1), C(0xE6C096)]], fx(flat({ vertexColors: true, shininess: 8, ...two }), 'tunnel', { nor: 'totalEmissiveRadiance += diffuseColor.rgb*uLight*.1;' }));
  const frame = toy([...[0, Math.PI].map(a => [new THREE.RingGeometry(1.95, 3.1, 16), mtx(0, GATE_Y - .1, GATE_Z - .1, 0, a, 0, 1), C(0xE6C096)]), [torus(2.35, .42, 6, 16), mtx(0, GATE_Y, GATE_Z, 0, 0, 0, 1), WH]]);
  const door = _look.door = toy([[cyl(2.2, 2.2, 16), mtx(0, 0, -.1, Math.PI / 2, 0, 0, 1, .3, 1), DK], [torus(1.35, .07, 4, 16), mtx(0, 0, .08, 0, 0, 0, 1), TQ], [torus(.65, .07, 4, 12), mtx(0, 0, .08, 0, 0, 0, 1), TQ]]);
  door.position.set(0, GATE_Y, GATE_Z);
  const lamps = inst(ico, fx(flat({ color: 0x8FE0DC }), 'lampe', {
    vpre: 'uniform float uPyl; varying float vL;', vtx: 'vL = step(float(gl_InstanceID)+.5, uPyl);', pre: 'varying float vL;', nor: 'totalEmissiveRadiance += vec3(.2, .75, .8)*(.08+vL*(.6+.15*sin(uT*1.4))); diffuseColor.rgb *= .45+.55*vL;',
  }), Array.from({ length: 5 }, (_, i) => { const a = (i - 2) * .62; return { m: mtx(Math.sin(a) * 2.35, GATE_Y + Math.cos(a) * 2.35, GATE_Z + .36, 0, 0, 0, .27) }; }), true, o);
  o.add(shell, tube, frame, door);

  // Colliders : le pourtour du dôme sauf l'entrée, les deux côtés du couloir, le fond, la porte tant qu'elle est là.
  const at = (x, z, r, obj = _look.group) => { t3.set(x, 0, z).applyEuler(o.rotation); addCircleCollider(o.position.x + t3.x, o.position.z + t3.z, r, Infinity, obj); };
  for (let i = 0; i < 44; i++) { const a = i / 44 * TAU, x = Math.sin(a) * 9, z = -6.5 + Math.cos(a) * 9; if (z < 0 || Math.abs(x) > 3) at(x, z, 1); }
  for (let z = -11.4; z <= GATE_Z; z += .9) for (const s of [-1, 1]) at(s * 2.9, z, 1);
  for (const x of [-1.2, 0, 1.2]) at(x, -12, 1);
  for (const x of [-1.4, -.7, 0, .7, 1.4]) at(x, GATE_Z - .1, .5, door);
}
// lamps : pylônes éveillés ; open : 0 (fermée) → 1 (ouverte).
export function setDesertCave(lamps, open) {
  if (!_look) return;
  U.uPyl.value = lamps;
  _look.door.position.y = GATE_Y - 4.6 * ss(open, 0, 1);
  _look.door.visible = open < 1;
}

// ── Petites plantes, boules qui roulent ───────────────────────────────────────
function _shrubs() {
  const l = [], at = [], n = isLite() ? 50 : 105;
  _seed = 640;
  for (let k = 0; at.length < n && k < 9000; k++) {
    const a = R(TAU), r = 7 + 71 * Math.sqrt(R()), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!_free(x, z, 1.6) || at.some(e => (e[0] - x) ** 2 + (e[1] - z) ** 2 < 16)) continue;
    at.push([x, z]);
  }
  for (const [x, z] of at) for (let k = 0, m = 1 + Math.floor(R(3)); k < m; k++) {
    const X = x + (k ? R(-.6, .6) : 0), Z = z + (k ? R(-.6, .6) : 0), s = R(.16, .42) * (k ? .7 : 1);
    l.push({ m: mtx(X, H(X, Z) + s * .5, Z, 0, R(TAU), 0, s, s * .9, s), c: pickC(SAGE) });
  }
  inst(ico, _white(), l);
}
const WC = Math.cos(.08), WS = Math.sin(.08);
function _rollers() {
  const b = ico.clone(), k = [];
  _seed = 5;
  for (let i = 0; i < b.attributes.position.count / 3; i++) { const c = C([0xF3E2BE, 0xE8A07A, 0xF3E2BE, 0x86C4B0][Math.floor(R(4))]); for (let j = 0; j < 3; j++) k.push(c.r, c.g, c.b); }
  b.setAttribute('color', new THREE.Float32BufferAttribute(k, 3));
  const at = Array.from({ length: 6 }, (_, i) => ({ u: -60 + i * 23, w: Math.sin(i * 4.7) * 42, v: .8 + i * .09, s: .5 + (i % 3) * .16 }));
  _look.roll = { at, mesh: inst(b, _white({ vertexColors: true }), at.map(() => ({ m: new THREE.Matrix4() }))) };
}
function _roll(dt, gust, T) {
  const { at, mesh } = _look.roll;
  at.forEach((w, i) => {
    w.u += dt * (1 + gust * 8) * w.v;
    if (w.u > 76) { w.u = -76; w.w = Math.sin(i * 9.1 + T) * 60; }
    const x = w.u * WC - w.w * WS, z = w.u * WS + w.w * WC, hop = Math.abs(Math.sin(w.u * .8 + i)) * (.1 + gust * .8);
    mesh.setMatrixAt(i, mtx(x, H(x, z) + w.s * .95 + hop, z, 0, 0, -w.u / w.s, w.s));
  });
  mesh.instanceMatrix.needsUpdate = true;
}

// ── La poussée ────────────────────────────────────────────────────────────────
// Les plantes des autres niveaux, chacune en un seul maillage posé sur son pied. Elles jaillissent en partant des oasis quand
// il pleut ; le sable les ravale en sens inverse quand la pluie s'arrête. aG : (délai, hauteur) ; aE : lueur, la nuit.
const _delay = (x, z) => Math.min(...OASES.map(o => Math.max(0, Math.hypot(x - o[0], z - o[1]) - o[2]))) / 95;
const GROW = {
  vpre: 'attribute vec2 aG; attribute float aE; varying float vE; uniform float uG, uK, uGust;',
  vtx: `vE = aE; {
    float t = clamp((uG-aG.x)/.3, 0., 1.), q = 1.-t, h = aG.y, y = position.y/h; vec3 a = transformed, b = transformed;
    float t2 = clamp(t*1.3-.3, 0., 1.), s = 1.-exp(-6.*t)*cos(12.*t), w = .12+.88*(1.-exp(-6.*t2)*cos(10.*t2)); a.y *= s; a.xz *= w;
    float n = q*q*(3.-2.*q), tw = n*2.6*y, c = cos(tw), e = sin(tw); b.xz = mat2(c, e, -e, c)*b.xz*(1.-.72*n); b.y = b.y*(1.+.12*sin(q*3.14159))-n*h*1.12;
    transformed = t <= 0. ? vec3(0.) : mix(a, b, uK);
    float k = position.y*position.y/max(h, 1.); transformed.x += (sin(uT*1.4+instanceMatrix[3].x*.7+instanceMatrix[3].z*.5)*.05+uGust*.1)*k*t; }`,
  pre: 'varying float vE;', nor: 'totalEmissiveRadiance += diffuseColor.rgb*(vE*(.16+uNight*.95)+uLight*.2);',
};
function _sow(geo, list, shadow = true) {
  if (!list.length) return;
  geo.computeBoundingBox();
  const h = geo.boundingBox.max.y, a = new Float32Array(list.length * 2);
  if (!geo.attributes.aE) geo.setAttribute('aE', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count), 1));
  list.forEach((l, i) => { a[i * 2] = l.d; a[i * 2 + 1] = h; });
  geo.setAttribute('aG', new THREE.InstancedBufferAttribute(a, 2));
  inst(geo, _look.growMat, list, shadow, _look.green).customDepthMaterial = _look.growDepth;
}

const _grey = (P, K, col) => soup(P, K.map((k, i) => k * [col.r, col.g, col.b][i % 3]));
function _flower(P, K, x, y, z, k, col, ry) {
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU + ry, q = (r, w, h) => [x + (Math.cos(a) * r - Math.sin(a) * w) * k, y + h * k, z + (Math.sin(a) * r + Math.cos(a) * w) * k];
    const A = q(.04, 0, 0), B = q(.5, .3, .13), b = q(.5, -.3, .13), m = q(.55, 0, .07), E = q(.9, .2, .26), e = q(.9, -.2, .26), T = q(1, 0, .28);
    tri(P, A, m, B, A, b, m, m, E, B, m, b, e, m, T, E, m, e, T);
    for (let j = 0; j < 18; j++) K.push(col.r, col.g, col.b);
  }
}
// Forêt : ses quatre arbres, ses plantes de jungle, ses corolles, ses fleurs géantes (forestLook.js, vegetation.js).
function _bladeGeo() {
  const w = [.05, .3, .42, .36, .2, 0], P = [], at = (i, s) => { const u = i / 5; return [s * w[i], u - .22 * u * u * u, .32 * u * u * u + Math.abs(s) * w[i] * .35]; };
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) tri(P, at(i, 0), at(i, s), at(i + 1, s), at(i, 0), at(i + 1, s), at(i + 1, 0));
  return soup(P);
}
function _tree(kind, sd, blade) {
  _seed = 4000 + sd * 97; R();
  const L = [], base = LEAFY[sd % 4], wood = C(0x7A5230), sh = (a, b) => base.clone().multiplyScalar(R(a, b)), wd = (a, b, w) => L.push([stemG, limb(a, b, w), wood]);
  const ball = (p, x, y) => L.push([ico, mtx(p.x, p.y, p.z, R(-.2, .2), R(TAU), R(-.2, .2), x, y, x), sh(.9, 1.2)]);
  if (kind === 0) {
    const h = R(6.2, 7.6), k = V(R(-.5, .5), h * .62, R(-.5, .5));
    wd(V(0, -.2, 0), k, .3);
    for (let j = 0; j < 5; j++) { const a = j / 5 * TAU + R(0, .5), q = R(1.5, 2.3), p = V(k.x + Math.cos(a) * q, h + R(-.3, .5), k.z + Math.sin(a) * q); wd(k, p, .14); ball(p.add(V(0, .25, 0)), R(1.5, 2), R(.55, .75)); }
    ball(V(k.x, h + .85, k.z), 2.1, .85);
  } else if (kind === 1) {
    const h = R(4.2, 5.6), top = V(R(-.5, .5), h, R(-.3, .3)), l = R(3.3, 3.9);
    wd(V(0, -.2, 0), top, .24);
    for (let j = 0; j < 12; j++) {
      const a = (j / 11 - .5) * 2.9;
      D.position.copy(top); D.quaternion.setFromEuler(new THREE.Euler(R(-.16, .16), 0, -a)).multiply(new THREE.Quaternion().setFromAxisAngle(UP, (j % 2 ? 1 : -1) * R(.1, .35)));
      D.scale.set(l * .46, l * (1 - Math.abs(a) * .1), l); D.updateMatrix(); L.push([blade, D.matrix.clone(), sh(.9, 1.45)]);
    }
  } else if (kind === 2) {
    const h = R(6.4, 8), n = 4, c = [V(0, -.2, 0)]; let a = R(TAU);
    for (let j = 1; j <= n; j++) c.push(V(Math.sin(j * 1.6 + sd) * .45, h * j / n, Math.cos(j * 1.9 + sd) * .45));
    for (let j = 0; j < n; j++) wd(c[j], c[j + 1], .27 - j * .045);
    for (let j = 0; j < 4; j++) { a += 2.2 + R(0, .5); const u = .56 + j * .12, q = 2.1 - j * .3, b = c[Math.min(n - 1, Math.floor(u * n))], p = V(b.x + Math.cos(a) * q, h * u + .35, b.z + Math.sin(a) * q); wd(b, p, .1); ball(p.add(V(0, .2, 0)), R(1.05, 1.4) - j * .06, R(.42, .55)); }
    ball(c[n].clone().add(V(0, .15, 0)), 1.2, .62);
  } else {
    const h = R(6.5, 9);
    wd(V(0, -.2, 0), V(0, h * .5, 0), .2);
    for (let j = 0; j < 5; j++) ball(V(R(-.09, .09), 1.9 + (h - 2.6) * j / 4, R(-.09, .09)), [.5, .62, .56, .42, .24][j], h * .165);
  }
  return join(L);
}
function _leaf(P, K, { a, L, w, up, out, bend, n = 5, belly, r = 0, tilt = 0 }) {
  const ca = Math.cos(a), sa = Math.sin(a), e = Math.log(.5) / Math.log(belly), mid = u => { const q = r + L * (out * u + bend * u * u); return [ca * q, L * (up * u - bend * .55 * u * u), sa * q]; };
  const side = (u, s) => { const m = mid(u), k = s * w * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, u * .97 + .03), e)), .8); return [m[0] - sa * k, m[1] + Math.abs(k) * tilt, m[2] + ca * k]; };
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const u = i / n, v = (i + 1) / n;
    tri(P, mid(u), side(u, s), side(v, s), mid(u), side(v, s), mid(v));
    for (let k = 0; k < 6; k++) { const c = (s > 0 ? 1.15 : .85) * (.9 + .2 * (k > 1 && k !== 3 ? v : u)); K.push(c, c, c); }
  }
}
const JUNGLE = [
  (P, K) => { for (let i = 0; i < 11; i++) _leaf(P, K, { a: i * 2.4, L: 1.05 + (i * 7 % 5) * .17, w: .085, up: 1, out: .12 + (i % 3) * .1, bend: .12, belly: .35, r: .05 + (i % 4) * .05 }); },
  (P, K) => { for (let i = 0; i < 8; i++) _leaf(P, K, { a: i * 2.4, L: 1.15 + (i % 3) * .2, w: .25, up: 1.05 - (i % 2) * .25, out: .35, bend: .5, belly: .6, tilt: .25 }); },
  (P, K) => {
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU, ca = Math.cos(a), sa = Math.sin(a), l = 1.25 + (i % 2) * .3, at = (r, t, h) => [ca * r - sa * t, h, sa * r + ca * t];
      for (let k = 1; k < 11; k++) for (const s of [-1, 1]) {
        const u = k / 11, q = u * l, y = Math.sin(u * 2.3) * .8, w = .42 * Math.sin(Math.PI * (u * .85 + .12)), c = s > 0 ? 1.15 : .85;
        tri(P, at(q - .035, 0, y), at(q + .06, s * w * .5, y + .02), at(q + .16, s * w, y - .1), at(q - .035, 0, y), at(q + .16, s * w, y - .1), at(q + .045, 0, y));
        for (let j = 0; j < 18; j++) K.push(c);
      }
    }
  },
];
const _jungle = (i, col) => { const P = [], K = []; JUNGLE[i](P, K); return _grey(P, K, C(col)); };
function _meadow(sd, cols) {
  _seed = 6000 + sd * 31; R();
  const L = [], P = [], K = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, q = .28 * Math.sqrt(i), h = R(.4, .95), x = Math.cos(a) * q, z = Math.sin(a) * q, k = R(.2, .32);
    L.push([stemG, limb(V(x, -.05, z), V(x, h, z), .022), LEAFY[1]], [ico0, mtx(x, h + k * .1, z, 0, 0, 0, k * .27), C(0xFFE08A)]);
    _flower(P, K, x, h, z, k, C(cols[i % cols.length]), R(3));
  }
  return join([...L, [soup(P, K), new THREE.Matrix4()]]);
}
function _giant(sd, col, petal) {
  _seed = 7000 + sd * 53; R();
  const L = [], h = R(2.4, 4.2), hq = new THREE.Quaternion().setFromAxisAngle(V(Math.cos(sd), 0, Math.sin(sd)), .3), id = new THREE.Quaternion(), base = C(col), light = base.clone().lerp(C(0xffffff), .45);
  const place = (p, a, cup, len, wid, q, c) => {
    const Y = V(Math.cos(a), 0, Math.sin(a)).multiplyScalar(Math.cos(cup)).addScaledVector(UP, Math.sin(cup)).applyQuaternion(q), X = V(-Math.sin(a), 0, Math.cos(a)).applyQuaternion(q), Z = X.clone().cross(Y);
    L.push([petal, new THREE.Matrix4().makeBasis(X.multiplyScalar(wid), Y.multiplyScalar(len), Z).setPosition(p), c]);
  }, shade = (c, a) => c.clone().multiplyScalar(.8 + .2 * (.5 + .5 * Math.cos(a - .8)));
  L.push([stemG, limb(V(0, -.2, 0), V(0, h, 0), .1), LEAFY[0]]);
  for (let k = 0; k < 2; k++) place(V(0, h * (k ? .55 : .3), 0), sd + k * Math.PI, .5, 1.2, .55, id, LEAFY[k]);
  const top = V(0, h, 0), lo = R(1.2, 1.7);
  for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; place(top, a, .42, lo, lo * .62, hq, shade(base, a)); }
  for (let k = 0; k < 6; k++) { const a = (k + .5) / 6 * TAU; place(top, a, 1.02, lo * .58, lo * .35, hq, shade(light, a)); }
  L.push([ico, mtx(0, h + .1, 0, 0, 0, 0, .32, .22, .32), C(0xFFE27A)]);
  return join(L);
}
function _tuft() {
  const P = [], K = [];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU + .4, ca = Math.cos(a), sa = Math.sin(a), w = .034, h = .26 + (i % 3) * .09, r = .07 + (i % 2) * .08, at = (q, s, y) => [ca * q - sa * w * s, y, sa * q + ca * w * s];
    const A = at(r, 1, 0), B = at(r, -1, 0), m = at(r + .05, .8, h * .55), n = at(r + .05, -.8, h * .55);
    tri(P, A, B, m, B, n, m, m, n, at(r + .13, 0, h));
    for (let k = 0; k < 9; k++) { const c = k === 8 || k === 5 ? 1.15 : .9; K.push(c, c, c); }
  }
  return soup(P, K);
}
// Montagne : fougères, buissons en boules, hampes et ombelles (mountainsLook.js).
function _mountainParts() {
  const F = [], S = [], K = [], B = [], at = u => [0, .85 * u - .95 * u * u, u];
  for (let i = 0; i < 11; i++) {
    const u = .06 + i / 11 * .94, a = at(u), b = at(Math.min(1, u + .8 / 11)), w = .34 * Math.pow(Math.sin(Math.PI * Math.pow(u, .75) * .96 + .05), .8);
    for (const s of [-1, 1]) tri(F, a, b, [s * w, (a[1] + b[1]) / 2 - .05, a[2] + .1]);
  }
  for (let r = 0; r < 2; r++) for (let i = 0, n = r ? 7 : 11; i < n; i++) {
    const a = (i + r * .5) / n * TAU, e = r ? 1.05 : .42, l = r ? .85 : 1, d = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)], t = [-Math.sin(a) * .085, 0, Math.cos(a) * .085];
    const m = d.map(v => v * l * .45), p = [d[0] * l, d[1] * l - .12, d[2] * l], m0 = m.map((v, k) => v + t[k]), m1 = m.map((v, k) => v - t[k]);
    tri(S, [0, 0, 0], m0, m1, m0, p, m1);
  }
  for (let k = 0; k < 7; k++) {
    const y0 = .08 + k * .13, r = .17 * (1 - k / 8);
    for (let i = 0; i < 6; i++) {
      const a = (i + k * .5) / 6 * TAU, b = a + TAU / 6 * .8, m = (a + b) / 2, A = [Math.cos(a) * r, y0 + .07, Math.sin(a) * r], E = [Math.cos(b) * r, y0 + .07, Math.sin(b) * r];
      tri(K, [0, y0 + .02, 0], E, A, A, E, [Math.cos(m) * r * .5, y0 + .17, Math.sin(m) * r * .5]);
    }
  }
  for (let i = 0; i < 26; i++) {
    const y = 1 - (i + .5) / 26 * 1.65, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.4, d = V(Math.cos(a) * r, y, Math.sin(a) * r), t = d.clone().cross(V(.3, 1, .2)).normalize().multiplyScalar(.2), b = d.clone().multiplyScalar(.55), p = d.clone().multiplyScalar(1.05).toArray();
    tri(B, [0, 0, 0], b.clone().add(t).toArray(), p, [0, 0, 0], p, b.clone().sub(t).toArray());
  }
  return { frond: soup(F), sword: soup(S), spike: soup(K), umbel: soup(B) };
}
const _fern = (geo, n, s, pitch, col) => join(Array.from({ length: n }, (_, j) => [geo, mtx(0, 0, 0, pitch, j / n * TAU, 0, s * (j % 2 ? .85 : 1)), C(col).multiplyScalar(j % 2 ? 1.12 : .92)]));
function _bush(col) {
  const L = [], c = C(col);
  for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; L.push([ico, mtx(Math.cos(a) * .55, .28, Math.sin(a) * .55, 0, a, 0, .62, .5, .62), LEAFY[k % 3]]); }
  for (let k = 0; k < 13; k++) { const e = Math.acos(1 - (k + .5) / 13 * .95), a = k * 2.4; L.push([ico, mtx(Math.cos(a) * Math.sin(e) * 1.02, .3 + Math.cos(e) * .68, Math.sin(a) * Math.sin(e) * 1.02, 0, a, 0, .25 + k % 3 * .035), c.clone().lerp(C(0xE7DDFF), (k % 4) * .1)]); }
  return join(L);
}
function _spire(col, { sword, spike }) {
  const L = [[sword, mtx(0, 0, 0, 0, 0, 0, .8), C(0x5E9A6A)]];
  for (let k = 0; k < 6; k++) { const a = k * 2.4, d = .26 * Math.sqrt(k); L.push([spike, mtx(Math.cos(a) * d, .1, Math.sin(a) * d, Math.sin(a) * .16, a, -Math.cos(a) * .16, .52, 1.9 - k * .17, .52), C(col).multiplyScalar(.9 + k * .05)]); }
  return join(L);
}
function _stars(col, { sword, umbel }) {
  const L = [[sword, mtx(0, 0, 0, 0, 0, 0, .75), C(0x3E8A38)]];
  for (let k = 0; k < 8; k++) {
    const a = k * 2.4, d = .24 * Math.sqrt(k), h = .78 + (k * 5 % 7) * .07, x = Math.cos(a) * d, z = Math.sin(a) * d;
    L.push([stemG, limb(V(x, 0, z), V(x, h, z), .022), LEAFY[1]], [umbel, mtx(x, h, z, .3, a, .2, .21 + k % 3 * .035), C(col).lerp(C(0xDDE4FF), (k % 3) * .14)]);
  }
  return join(L);
}
// Île : fougères, feuilles en éventail, bananiers (islandLook.js).
function _islandParts() {
  const P = [], K = [], Q = [], J = [], n = 13, at = u => [0, .62 * u - .8 * u * u, u * (1 - .12 * u)];
  for (let i = 0; i < 11; i++) {
    const u = .1 + i / 11 * .9, a = at(u), b = at(Math.min(1, u + .95 / 11)), q = .26 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(u, .8) * .93 + .06)), .7);
    for (const s of [-1, 1]) { tri(P, a, b, [s * q, (a[1] + b[1]) / 2 - q * .15, a[2] + .17]); for (let k = 0; k < 9; k++) K.push(s > 0 ? 1.12 : .86); }
  }
  tri(Q, [-.02, 0, 0], [.02, 0, 0], [0, .16, .5]); for (let k = 0; k < 9; k++) J.push(.7);
  for (let i = 0; i < n; i++) {
    const a = (i / (n - 1) - .5) * 4.1, d = (u, e) => [Math.sin(a + e) * u * .5, .16 + (.1 * u - .16 * u * u), .5 + Math.cos(a + e) * u * .5];
    tri(Q, [0, .16, .5], d(.72, -.13), d(1, 0), [0, .16, .5], d(1, 0), d(.72, .13)); for (let k = 0; k < 18; k++) J.push(k < 9 ? .88 : 1.12);
  }
  return { frond: soup(P, K), fan: soup(Q, J) };
}
const _banana = (col, blade) => join(Array.from({ length: 7 }, (_, j) => [blade, mtx(0, 0, 0, .3 + (j % 3) * .2, j * 2.4, 0, .9, 1.6 + (j % 2) * .3, 1.45), C(col).multiplyScalar(j % 2 ? 1.12 : .92)]));
// Planétarium : antennes, coupes, bulbes, plateaux (spaceLook.js). Elles luisent la nuit.
function _glowPlant(kind, bloom) {
  const P = [], K = [], E = [], bl = C(bloom), rgb = h => C(h).toArray(), ST = rgb(0x5A72CE), ST2 = rgb(0x8E66D4), SKIN = rgb(0x6FB4DC);
  const face = (...a) => { for (const v of a) { const o = v[3], e = o.e || 0, c = o.c || [1, 1, 1]; P.push(v[0], v[1], v[2]); K.push(...(e >= .01 ? [c[0] * bl.r, c[1] * bl.g, c[2] * bl.b] : c)); E.push(e); } }, quad = (a, b, d, q) => face(a, b, d, a, d, q);
  const grid = (pt, n, m) => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) quad(pt(i, j), pt(i, (j + 1) % m), pt(i + 1, (j + 1) % m), pt(i + 1, j)); };
  const lathe = (prof, n, ox = 0, oz = 0) => grid((i, j) => { const [r, y, q] = prof[i], a = j / n * TAU; return [ox + Math.cos(a) * r, y, oz + Math.sin(a) * r, q]; }, prof.length - 1, n);
  const tube = (Q, w, n, o) => grid((i, j) => {
    const u = i / (Q.length - 1), a = j / n * TAU, r = w(u), q = Q[i], d = V(...Q[Math.min(Q.length - 1, i + 1)]).sub(V(...Q[Math.max(0, i - 1)])).normalize(), s = V(d.z + .001, 0, -d.x).normalize(), t = d.clone().cross(s);
    return [...[0, 1, 2].map(x => q[x] + (s.getComponent(x) * Math.cos(a) + t.getComponent(x) * Math.sin(a)) * r), o];
  }, Q.length - 1, n);
  const blob = (x, y, z, r, o) => { const g = ico.attributes.position.array; for (let i = 0; i < g.length; i += 3) face([x + g[i] * r, y + g[i + 1] * r, z + g[i + 2] * r, o]); };
  if (kind === 0) for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU + .3, h = [1, .72, .88, .55, .8][i], q = .14 + .3 * h * (.6 + .3 * (i % 3)), Q = [];
    for (let j = 0; j <= 6; j++) { const u = j / 6; Q.push([Math.cos(a) * (q * u * u + .05), h * (u - .12 * u * u * u), Math.sin(a) * (q * u * u + .05)]); }
    tube(Q, u => .034 - .018 * u, 5, { c: ST }); blob(Q[6][0], Q[6][1] + .03, Q[6][2], [.085, .06, .075, .05, .065][i], { e: 1 });
  } else if (kind === 1) {
    const Q = [];
    for (let j = 0; j <= 6; j++) Q.push([Math.sin(j / 6 * 2) * .08, j / 6 * .62, 0]);
    const o = Q[6][0];
    tube(Q, u => .06 - .025 * u, 6, { c: ST2 });
    lathe([[.03, .6, { c: ST2 }], [.16, .64, { c: ST2 }], [.3, .76, { c: SKIN }], [.37, .93, { e: .35 }], [.29, .8, { c: [.75, .75, .85], e: .25 }], [.02, .7, { c: [.6, .6, .8], e: .6 }]], 10, o, 0); blob(o, .82, 0, .07, { e: 1.2 });
    for (const [a, r] of [[.5, .3], [2.6, .26], [4.6, .32]]) quad([0, 0, 0, { c: ST2 }], [Math.cos(a - .5) * r * .5, .14, Math.sin(a - .5) * r * .5, { c: ST }], [Math.cos(a) * r, .1, Math.sin(a) * r, { c: SKIN }], [Math.cos(a + .5) * r * .5, .14, Math.sin(a + .5) * r * .5, { c: ST }]);
  } else if (kind === 2) for (const [x, z, r, h] of [[0, 0, .25, 1.35], [.33, .1, .17, 1.2], [-.22, .27, .19, 1.1], [-.13, -.3, .14, 1.25], [.2, -.24, .1, 1]])
    lathe([[r * .5, 0, { c: ST }], [r * .95, r * .5, { c: ST }], [r * 1.02, r * h * .75, { c: SKIN }], [r, r * h * .95, { e: 1 }], [r * .93, r * h * 1.15, { e: 1 }], [r * .9, r * h * 1.2, { c: SKIN }], [r * .55, r * h * 1.65, { c: ST2 }], [.005, r * h * 1.85, { c: ST2 }]], 8, x, z);
  else {
    tube([[0, 0, 0], [.02, .3, 0], [0, .62, .02], [.02, 1, 0]], u => .07 - .045 * u, 6, { c: ST2 });
    for (const [y, r] of [[.24, .4], [.52, .31], [.77, .21], [.97, .12]]) lathe([[.03, y + .07, { c: ST }], [r * .75, y + .055, { c: SKIN }], [r, y, { e: .9 }], [r * .93, y - .025, { e: .5 }], [.05, y - .01, { c: ST2 }]], 10);
  }
  const g = soup(P, K);
  g.setAttribute('aE', new THREE.Float32BufferAttribute(E, 1));
  return g;
}

// [maillage, taille mini, taille maxi, part]
function _families(blade) {
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.bezierCurveTo(.55, .22, .5, .82, 0, 1); s.bezierCurveTo(-.5, .82, -.55, .22, 0, 0);
  const petal = new THREE.ShapeGeometry(s, 3), m = _mountainParts(), i = _islandParts();
  return [
    [[_jungle(0, 0x6FA23F), .9, 1.5, 3], [_jungle(1, 0x4A9A50), .8, 1.3, 3], [_jungle(2, 0x3F8F5C), .8, 1.3, 3], [_meadow(1, [0xFF5A8A, 0xFFC83A, 0xFF8A4A]), .9, 1.4, 4], [_meadow(2, [0xFFF0D8, 0xFF99C0, 0xFFD85A]), .9, 1.4, 4], [_giant(1, 0xFF4F8E, petal), .7, 1.05, .8], [_giant(2, 0xFF7A3A, petal), .7, 1.05, .8], [_giant(3, 0xA45CF0, petal), .7, 1.05, .8]],
    [[_fern(m.frond, 8, 1.5, -.35, 0x4FA050), .8, 1.3, 4], [_bush(0x6A7CF0), .6, 1, 2.4], [_bush(0xB088F0), .6, 1, 1.6], [_spire(0x8F7BF0, m), .9, 1.4, 3], [_spire(0x5E9CF5, m), .9, 1.4, 2], [_stars(0x7F8CF5, m), .9, 1.4, 2.4]],
    [[_fern(i.frond, 8, 1.35, -.45, 0x4FA84A), .8, 1.3, 4], [_banana(0x5FB04C, blade), .8, 1.35, 3.5], [_fern(i.fan, 6, 1.4, -.7, 0x3F9A5C), .8, 1.3, 3.5]],
    [[_glowPlant(0, 0x44DDFF), 1.4, 2.4, 3], [_glowPlant(1, 0xFF88AA), 1.4, 2.3, 3], [_glowPlant(2, 0xFFCC44), 1.2, 2.1, 3], [_glowPlant(3, 0x44FFCC), 1.4, 2.4, 3]],
  ];
}
// Le couloir de la caméra à l'arrivée reste dégagé.
const _arrival = (x, z) => {
  const sx = Math.sin(SPAWN.yaw), sz = Math.cos(SPAWN.yaw), X = x - SPAWN.x, Z = z - SPAWN.z, k = clamp(X * sx + Z * sz, 0, 10);
  return Math.hypot(X - k * sx, Z - k * sz) < 3.2 + k * .12;
};
function _greenery() {
  const blade = _bladeGeo(), fams = _families(blade), lists = fams.map(p => p.map(() => [])), taken = [], lite = isLite();
  _seed = 8080;
  for (let k = 0, n = 0; n < (lite ? 90 : 175) && k < 6000; k++) {
    const x = R(-77, 77), z = R(-77, 77);
    if (!_free(x, z, 2.4) || _arrival(x, z) || taken.some(t => (t[0] - x) ** 2 + (t[1] - z) ** 2 < 30)) continue;
    n++; taken.push([x, z]);
    const f0 = [0, 0, 0, 2, 2, 1, 3][Math.floor(R(7))], m = 3 + Math.floor(R(5)); let main = -1;
    for (let j = 0; j < m; j++) {
      const a = R(TAU), q = j ? .9 + Math.sqrt(R()) * 2.6 : 0, X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q;
      if (j && (_arrival(X, Z) || !_free(X, Z, 1.2)) || _palmNear(X, Z, .9)) continue;
      const F = R() < .2 ? Math.floor(R(4)) : f0, T = fams[F]; let u = R(T.reduce((s, t) => s + t[3], 0)), i = 0;
      while ((u -= T[i][3]) > 0) i++;
      if (F === f0) { if (main >= 0 && R() < .6) i = main; else main = i; }
      if (T[i][3] < 1 && j > 1) continue;
      lists[F][i].push({ m: mtx(X, H(X, Z) - .05, Z, 0, R(TAU), 0, R(T[i][1], T[i][2]) * 1.15), c: C(0xffffff).multiplyScalar(R(.9, 1.12)), d: Math.min(.98, _delay(X, Z)) + R(.035) });
    }
  }
  fams.forEach((p, F) => p.forEach((t, i) => _sow(t[0], lists[F][i])));

  const grass = [], pal = [0x5FA84A, 0x7DBB4F, 0x4C9A58, 0x9CCB5C].map(C), nG = lite ? 3000 : 9000;
  _seed = 9090;
  for (let k = 0; grass.length < nG && k < 40000; k++) {
    const x = R(-79, 79), z = R(-79, 79), d = Math.sin(x * .13 + 1) * Math.cos(z * .11) + .5 * Math.sin(x * .31 + z * .27);
    if (d < R(-1.7, .6) || Math.hypot(x - MIN[0], z - MIN[1]) < 6.6 || Math.hypot(x - DOME[0], z - DOME[1]) < 10 || OASES.some(o => Math.hypot(x - o[0], z - o[1]) < o[2] + .3)) continue;
    const s = R(1.1, 2);
    grass.push({ m: mtx(x, H(x, z) - .03, z, 0, R(TAU), 0, s), c: pal[Math.floor(R(4))], d: Math.min(.98, _delay(x, z)) + R(.05) });
  }
  _sow(_tuft(), grass, false);

  // Vingt-six arbres, hors de la vue de l'arrivée vers le minaret et du chemin de la grotte.
  const trees = Array.from({ length: 6 }, () => []), mx = MIN[0] - SPAWN.x, mz = MIN[1] - SPAWN.z, ml = Math.hypot(mx, mz), ux = mx / ml, uz = mz / ml;
  _seed = 9191;
  for (let k = 0; _look.trunks.length < 26 && k < 6000; k++) {
    const x = R(-74, 74), z = R(-74, 74), X = x - SPAWN.x, Z = z - SPAWN.z, al = X * ux + Z * uz;
    if (!_free(x, z, 5) || Math.hypot(X, Z) < 11 || al > 0 && al < ml && Math.abs(X * uz - Z * ux) < 6 || Math.hypot(x - DOME[0] * .7, z - DOME[1] * .7) < 9 || _look.trunks.some(t => Math.hypot(t.x - x, t.z - z) < 10) || _palmNear(x, z, 4)) continue;
    const d = Math.min(.98, _delay(x, z)), o = new THREE.Object3D(); // porteur du collider : solide quand l'arbre est là
    o.visible = false; _look.green.add(o); _look.trunks.push({ x, z, d, o });
    trees[_look.trunks.length % 6].push({ m: mtx(x, H(x, z) - .1, z, 0, R(TAU), 0, R(.75, 1.1)), c: C(0xffffff).multiplyScalar(R(.92, 1.1)), d: d + R(.03) });
    addCircleCollider(x, z, .25, H(x, z) + 5, o); occupiedPositions.push({ x, z });
  }
  trees.forEach((q, i) => _sow(_tree([0, 1, 2, 3, 1, 0][i], i + 1, blade), q));
}
// La pluie : des traits fins qui restent autour de la caméra (rain.js ne garde que le son, setRainBare).
function _drops() {
  const P = [], E = [];
  _seed = 77;
  for (let i = 0, n = isLite() ? 600 : 1500; i < n; i++) { const a = [R(50), R(34), R(50)]; P.push(...a, ...a); E.push(0, 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aEnd', new THREE.Float32BufferAttribute(E, 1));
  const o = _look.drops = new THREE.LineSegments(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: U,
    vertexShader: `attribute float aEnd; uniform float uT; varying float vA;
      void main() {
        vec3 b = vec3(50., 34., 50.), p = position; p.y -= uT*30.; p.x += uT*2.;
        p = mod(p-cameraPosition+b*.5, b)-b*.5+cameraPosition; p.y += aEnd*1.15; p.x -= aEnd*.08;
        vA = 1.-aEnd*.8; gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.);
      }`,
    fragmentShader: 'varying float vA; uniform float uWet, uNight; void main() { gl_FragColor = vec4(vec3(.86, .95, 1.)*(1.-.45*uNight), vA*.5*uWet); }',
  }));
  o.frustumCulled = false; o.renderOrder = 7;
  _look.group.add(o);
}

// ── Ciel ──────────────────────────────────────────────────────────────────────
function _sky() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1400, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: U,
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }',
    fragmentShader: `varying vec3 vD; ${SKY}
      void main() {
        vec3 d = normalize(vD), e1 = normalize(cross(sSun, vec3(0., 1., 0.))), e2 = cross(e1, sSun);
        float a = acos(clamp(dot(d, sSun), -1., 1.)), am = acos(clamp(dot(d, sMoon), -1., 1.));
        vec3 g = sSunC*(exp(-a*7.)*mix(.5, .55, sLow)+exp(-a*2.1)*mix(.16, .2, sLow))*sVis+vec3(.5, .68, .95)*(exp(-am*7.)*.3+exp(-am*2.2)*.08)*sMoonK;
        if (a < 1.) { float t = atan(dot(d, e2), dot(d, e1)); a *= cos(mod(t+.3927, .7854)-.3927)/cos(.3927)*.96; }
        float m = smoothstep(sR+.002, sR-.002, a)*sVis;
        gl_FragColor = vec4(mix(skyBase(d)+g*(1.-.6*m), mix(vec3(1., .985, .93), sSunC*vec3(1.05, 1.12, 1.25)+vec3(0., .06, .04), sLow), m), 1.);
      }`,
  }));
  m.renderOrder = -9; m.frustumCulled = false;
  // Au moment de dessiner : la brume du jardin des spores (gardenFx.js) est passée, l'horizon s'y accorde.
  m.onBeforeRender = () => _scr(U.uHaze.value, scene.fog.color);
  _look.sky.add(m);
  const pts = (n, size, sd) => {
    const P = [], K = [];
    _seed = sd;
    for (let i = 0; i < n; i++) { const a = R(TAU), y = R(.02, 1), r = 1250, q = Math.sqrt(1 - y * y), c = C([0xffffff, 0xCFE0FF, 0xFFE6C8][i % 3]).multiplyScalar(R(.35, 1)); P.push(r * q * Math.cos(a), r * y, r * q * Math.sin(a)); K.push(c.r, c.g, c.b); }
    const o = new THREE.Points(soup(P, K, P), new THREE.PointsMaterial({ vertexColors: true, size, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    o.renderOrder = -8.5; o.frustumCulled = false; _look.sky.add(o);
    return o;
  };
  _look.stars = [pts(900, 2.4, 3), pts(110, 5, 5)];
  const moon = _look.disc = new THREE.Mesh(new THREE.CircleGeometry(28 * MOON_D / 205, 8), new THREE.MeshBasicMaterial({ color: 0xCCDDFF, transparent: true, ...two, depthWrite: false, fog: false }));
  moon.renderOrder = -8; _look.sky.add(moon);
}
function _noiseTex() {
  const n = 256, d = new Uint8Array(n * n), q = v => v - Math.floor(v);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d[j * n + i] = Math.floor(q(Math.sin(i * 127.1 + j * 311.7) * 43758.5453) * 256);
  const t = new THREE.DataTexture(d, n, n, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// ── Cycle de vie ──────────────────────────────────────────────────────────────
// needsUpdate : la lune, éteinte à l'arrivée, a besoin d'une première carte d'ombre, sinon plus rien ne se dessine.
const _shadow = (l, size, far, bias) => { const s = l.shadow; s.mapSize.set(size, size); s.map?.dispose(); s.map = null; s.camera.far = far; s.camera.updateProjectionMatrix(); s.normalBias = bias; s.needsUpdate = true; };
// L'heure du coucher (phase 0,73) tombe derrière le minaret vu de l'arrivée.
let MAZ = 0;

// rawH : relief sans les zones plates, prolongé au loin ; cave : groupe de la galerie ; avoid : PNJ et pylônes.
export function dressDesert({ heightFn, rawH, spawn, oases, minaret, dome, cave, palms, cacti, rocks, avoid }) {
  SPAWN = spawn; H = heightFn; OASES = oases.map(o => [o.x, o.z, o.r]); MIN = [minaret.x, minaret.z]; DOME = [dome.x, dome.z];
  _spots = { npcs: avoid, palms, cacti, rocks };
  _look = {
    group: new THREE.Group(), green: new THREE.Group(), sky: new THREE.Group(), toy: toyMat(), shore: new THREE.MeshPhongMaterial({ color: SHORE }), spins: [], trunks: [], warm: 3,
    growMat: fx(flat({ vertexColors: true, shininess: 5, ...two }), 'pousse', GROW), growDepth: fx(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, ...two }), 'pousse-ombre', { ...GROW, nor: '' }),
    was: { far: camera.far, map: sun.shadow.mapSize.x, shadowFar: sun.shadow.camera.far, bias: sun.shadow.normalBias, intensity: sun.shadow.intensity },
  };
  scene.add(_look.group, _look.green, _look.sky);
  U.uNz.value = _noiseTex(); U.uMin.value.set(...MIN); U.uOa.value.forEach((v, i) => v.set(...OASES[i]));
  U.uG.value = U.uWet.value = U.uPyl.value = 0; U.uK.value = 1;
  _ground(rawH); _rings(rawH);
  _palms(palms); _cacti(cacti); _rocks(rocks);
  _oases(); _minaret(); _cave(cave);
  _shrubs(); _rollers(); _greenery(); _drops(); _sky();

  const moon = _look.moon = new THREE.DirectionalLight(MOON, 0), c = moon.shadow.camera;
  moon.castShadow = true; moon.shadow.bias = -.0005; c.left = c.bottom = -90; c.right = c.top = 90; c.near = 1;
  scene.add(moon);
  _shadow(sun, 2048, 290, .05); _shadow(moon, 2048, 290, .05);
  camera.far = FAR; camera.updateProjectionMatrix();
  skyMesh.visible = starsMesh.visible = sunDisc.visible = sunHalo.visible = false;
  for (const k of clouds) { k.material.fog = false; k.material.depthWrite = false; k.material.needsUpdate = true; k.renderOrder = -1; }
  MAZ = Math.atan2(MIN[1] - SPAWN.z, MIN[0] - SPAWN.x) + TAU;
  setSunAzimuthOffset(MAZ - .73 * TAU);
  setRainBare(true);
}

export function undressDesert() {
  const L = _look;
  if (!L) return;
  _look = null; _spots = null;
  const kill = new Set([L.toy, L.shore, L.growMat, L.growDepth]);
  for (const g of [L.group, L.green, L.sky]) {
    g.traverse(o => { if (o.material) kill.add(o.material); if (o.geometry && !o.isSprite && !_shared.has(o.geometry)) kill.add(o.geometry); if (o.isInstancedMesh) kill.add(o); });
    scene.remove(g);
  }
  kill.forEach(x => x.dispose());
  scene.remove(L.moon); L.moon.dispose();
  U.uNz.value.dispose(); U.uNz.value = null;
  _shadow(sun, L.was.map, L.was.shadowFar, L.was.bias); sun.shadow.intensity = L.was.intensity; sun.shadow.autoUpdate = true;
  camera.far = L.was.far; camera.updateProjectionMatrix();
  skyMesh.visible = starsMesh.visible = sunDisc.visible = sunHalo.visible = true;
  for (const k of clouds) { k.material.fog = true; k.material.depthWrite = true; k.material.needsUpdate = true; k.renderOrder = 0; }
  setSunAzimuthOffset(0);
  setRainBare(false);
}

// ── Lumière et image ──────────────────────────────────────────────────────────
const MOON = C(0x9CC4F2), NIGHT_AMB = C(0x3A5C9A);
const _dir = (o, e, a) => o.set(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
const _scr = (v, c) => { c2.copy(c).convertLinearToSRGB(); return v.set(c2.r, c2.g, c2.b); };
const _raw = (v, c) => v.set(c.r, c.g, c.b);
const _hex = h => t3.set((h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255);
const _lin = v => c2.setRGB(clamp(v.x, 0, 1), clamp(v.y, 0, 1), clamp(v.z, 0, 1)).convertSRGBToLinear();

// Après updateDayNight (main.js). La couleur du lever et du coucher reste celle de sky.js.
export function updateDesertLook(dt) {
  const L = _look;
  if (!L) return;
  const T = U.uT.value += dt, wind = getDesertWindPush(), gust = U.uGust.value += (Math.min(1, Math.hypot(wind.x, wind.z) / 3) - U.uGust.value) * Math.min(1, dt * 4);
  _roll(dt, gust, T);
  for (const s of L.spins) { s.o.rotation.y = T * s.v; s.o.position.y = s.y + Math.sin(T * .7 + s.p) * .35; }

  // Dix secondes pour tout couvrir, dix pour tout ravaler ; le sens change en douceur si la pluie reprend au milieu.
  const rain = isRaining(), to = (u, v, k) => { u.value += (v - u.value) * Math.min(1, dt * k); };
  to(U.uWet, rain ? 1 : 0, rain ? 1.6 : 1.1);
  const go = rain ? U.uWet.value > .55 : U.uWet.value > .45;
  to(U.uK, go ? 0 : 1, U.uG.value > 0 && U.uG.value < 1.46 ? 5 : 60);
  U.uG.value = clamp(U.uG.value + dt * (go ? 1 : -1) / 6.6, 0, 1.46);
  // Les premières images, sous l'écran de chargement, compilent la verdure : pas d'accroc à la première pluie.
  if (L.warm > 0) L.warm--;
  L.green.visible = U.uG.value > 0 || L.warm > 0; L.drops.visible = U.uWet.value > .01 || L.warm > 0;
  for (const t of L.trunks) t.o.visible = U.uG.value > t.d + .1;
  L.shore.color.copy(SHORE).lerp(SHORE_WET, .9 * ss(U.uG.value, 0, .14));

  const h = dayTime / CYCLE, n1 = h < .5 ? h + 1 : h, el = Math.asin(clamp(sun.position.y / 80, -1, 1)) / RAD, az = h * TAU + MAZ - .73 * TAU, fog = scene.fog;
  const day = ss(el, 8, 26), dusk = h > .75 ? Math.min(1, (h - .75) / .08) : h < .08 ? (.08 - h) / .08 : 0;
  _raw(U.sA.value, skyMat.uniforms.botColor.value); _raw(U.sB.value, skyMat.uniforms.midColor.value); _raw(U.sZ.value, skyMat.uniforms.topColor.value);
  _scr(U.sSunC.value, sun.color);

  // Ombres douces : renfort au soleil bas, ciel qui éclaire davantage en plein jour.
  const low = ss(el, -2, 4) * (1 - ss(el, 10, 22));
  sun.intensity *= 1 + .75 * low; ambLight.intensity *= (1 + .7 * low) * (1 + .35 * day); hemiLight.intensity *= (1 + 1.6 * low) * (1 + .9 * day) * (1 + .25 * day);
  hemiLight.groundColor.lerp(SAND, day * .7);
  // Midi : horizon crème, bleu doux au-dessus ; la brume prend la couleur de l'horizon.
  U.sA.value.lerp(_hex(0xF6E9D2), day * .92); U.sB.value.lerp(_hex(0xA4D0EC), day * .9); U.sZ.value.lerp(_hex(0x3A80D6), day * .85);
  fog.color.lerp(_lin(_hex(0xF6E9D2)), day * .9);

  // La lune monte au crépuscule près du minaret et s'efface jusqu'au matin. w : couleurs de la nuit.
  const N = ss(n1, .77, .88) * (1 - ss(n1, .95, 1.05)), w = h > .79 ? Math.min(1, (h - .79) / .08, (1 - h) / .06) : 0, mp = clamp((n1 - .77) / .28, 0, 1), md = U.sMoon.value;
  _dir(md, (9 + 15 * Math.sin(mp * Math.PI)) * RAD, MAZ - .95 + mp * .8); U.sMoonK.value = N;
  sun.intensity *= 1 - N;
  if (w > 0) {
    U.sA.value.lerp(t3.set(.10, .17, .34), w); U.sZ.value.lerp(t3.set(.012, .025, .10), w); U.sB.value.copy(U.sA.value).lerp(U.sZ.value, .55);
    fog.color.lerp(_lin(t3.set(.11, .16, .31)), w); ambLight.color.lerp(NIGHT_AMB, w); ambLight.intensity = mix(ambLight.intensity, .5, w); hemiLight.color.lerp(MOON, w * .6);
  }
  c2.copy(SAND).lerp(SAND_NIGHT, w * .62); _raw(U.uSand.value, c2);
  for (const s of L.stars) s.material.opacity = dusk;
  L.sky.position.copy(camera.position);
  L.disc.position.copy(md).multiplyScalar(MOON_D); L.disc.lookAt(camera.position); L.disc.material.opacity = dusk; L.disc.visible = dusk > .01;

  // Le soleil à huit côtés : petit et blanc à midi, énorme quand il se couche.
  const lo = 1 - ss(el, 6, 24);
  _dir(U.sSun.value, (el < 4 ? 4 - (4 - el) * 1.5 : el) * RAD, az); U.sR.value = mix(.075, .13, lo); U.sLow.value = lo; U.sVis.value = h > .87 ? 0 : ss(el, -7, -3);
  U.sSunC.value.lerp(t3.set(1, .93, .74), day * .7);

  fog.near = mix(40, 50, day); fog.far = mix(380, 430, day); U.uHk.value = mix(.8, .95, Math.max(day, w));
  // Lumière reçue par l'eau et les jouets, en couleurs d'écran.
  const Lm = _scr(U.uLight.value, sun.color).multiplyScalar(.72 * clamp(sun.intensity / 2.1, 0, 1) * ss(el, -7, 14));
  Lm.addScaledVector(_scr(t3, ambLight.color), .42 * clamp(ambLight.intensity * 1.6, .25, 1)).addScaledVector(t3.set(.2, .34, .5), N * .7);
  U.uNight.value = Math.max(dusk, N); U.uOnde.value = N;
  U.uLan.value = ss(n1, .755, .84) * (1 - ss(n1, 1, 1.07)); L.lantern.visible = U.uLan.value > .01;

  // La pluie voile le ciel sans fermer l'horizon : on doit y voir reverdir les dunes lointaines.
  const wet = U.uWet.value;
  if (wet > .01) {
    for (const u of [U.sA, U.sB, U.sZ]) { const q = u.value, m = q.x * .3 + q.y * .55 + q.z * .15; q.lerp(t3.set(m * .93, m * 1.02, m * 1.08), wet * .62).multiplyScalar(1 - .1 * wet); }
    _scr(t3, fog.color); const m = t3.x * .3 + t3.y * .55 + t3.z * .15; fog.color.lerp(_lin(t3.set(m * .9, m, m * 1.04)), wet * .6);
    sun.intensity *= 1 - .3 * wet; U.sVis.value *= 1 - .75 * wet;
  }
  sun.shadow.intensity = L.moon.shadow.intensity = .66 * (1 - .35 * wet);
  L.moon.intensity = 1.9 * N;
  relaySun(L.relay ??= {}, dt, L.moon, U.sMoon.value, MOON, 140); // 140 : la boîte d'ombre couvre tout le niveau
}
