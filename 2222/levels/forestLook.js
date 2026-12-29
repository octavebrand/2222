// L'habillage de la forêt (planche du 27/12, https://claude.ai/artifact/ANQcv2ShwF3qApJfSeiVML) :
//   — quatre arbres au feuillage haut, ajouré ou étroit (parasol, éventail, étagé, cyprès), à la place exacte de
//     ceux de makeTree, qui bouchaient l'écran ; sept bosquets densifiés de troncs plus fins ;
//   — herbe, plantes de jungle et fleurs à la place exacte des anciennes, sol lissé ;
//   — au loin, collines et lisière d'arbres teintes par le ciel du moment ;
//   — halo du soleil, et la lune : sa propre lumière, qui monte au crépuscule et s'efface jusqu'au matin.
// La lumière de jour est celle de sky.js, inchangée (tenue par l'utilisateur) : rien ici ne l'éclaircit.
import * as THREE from 'three';
import { scene, camera, renderer, terrainMesh_, rand, randStream, rr, BOUND, occupiedPositions } from '../world.js';
import { addCircleCollider } from '../collision.js';
import { sun, skyMesh, skyMat, starsMesh, starsMat, sunDisc, haloSpriteMat, ambLight, hemiLight, clouds, dayTime, CYCLE, relaySun } from '../sky.js';
import { isLite } from '../quality.js';

const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0), ss = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;
const V = (x, y, z) => new THREE.Vector3(x, y, z), C = h => new THREE.Color(h);
const D = new THREE.Object3D(), M = new THREE.Matrix4(), c1 = C(0), c3 = C(0);
const uT = { value: 0 }, uNight = { value: 0 }, uPx = { value: 1 };

let _look = null;   // tout ce qui se défait au déchargement ; null hors de la forêt
let _past = false;  // flash du passé de la stèle : ni collines, ni lune

const flat = (color, o = {}) => new THREE.MeshPhongMaterial({ color, flatShading: true, ...o });
const soup = (P, K = null) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  if (K) g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  return g;
};
const own = o => { _look.own.push(o); return o; };
// list : [{ m: Matrix4, c?: Color }]
function inst(parent, geo, mat, list, shadow) {
  if (!list.length) { geo.dispose(); mat.dispose(); return null; }
  const o = own(new THREE.InstancedMesh(geo, mat, list.length));
  list.forEach((l, i) => { o.setMatrixAt(i, l.m); if (l.c) o.setColorAt(i, l.c); });
  o.castShadow = shadow; o.receiveShadow = true;
  o.frustumCulled = false; // couvre toute la carte
  parent.add(o);
  return o;
}

// ── Arbres ────────────────────────────────────────────────────────────────────
// Grande palette pliée sur sa nervure, à facettes, qui retombe au bout.
function _bladeGeo() {
  const w = [.05, .3, .42, .36, .2, 0], P = [];
  const at = (i, s) => { const u = i / 5; return [s * w[i], u - .22 * u * u * u, .32 * u * u * u + Math.abs(s) * w[i] * .35]; };
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) P.push(...at(i, 0), ...at(i, s), ...at(i + 1, s), ...at(i, 0), ...at(i + 1, s), ...at(i + 1, 0));
  return soup(P);
}

// Pièces d'un arbre dans le repère de son pied : parts = { wood, blob, leaf, blade }, chacune [{ m, c, tree }].
function _shape(parts, t, i) {
  randStream(`arbre:${t.stream}${i}`);
  const s = THREE.MathUtils.clamp(t.h / 6.6, .82, 1.25) * (t.grow ?? 1), thin = t.thin ?? 1, base = C(t.c);
  const sh = (a, b) => base.clone().multiplyScalar(rr(a, b));
  D.position.set(0, -.15, 0); D.rotation.set(0, rand() * TAU, 0); D.scale.setScalar(s); D.updateMatrix();
  const root = D.matrix.clone();
  const put = (l, p, rot, sc, c) => {
    D.position.copy(p);
    if (rot.isQuaternion) D.quaternion.copy(rot); else D.rotation.set(...rot);
    D.scale.set(...sc); D.updateMatrix();
    l.push({ m: root.clone().multiply(D.matrix), c, tree: t });
  };
  const limb = (a, b, w) => {
    const d = b.clone().sub(a), L = d.length();
    put(parts.wood, a.clone().addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), [w * thin, L, w * thin]);
  };
  const ball = (p, x, y) => put(parts.blob, p, [rr(-.2, .2), rand() * TAU, rr(-.2, .2)], [x, y, x], sh(.85, 1.2));
  const hang = (p, k) => put(parts.leaf, p, [rr(-.5, .5), rand() * TAU, rr(-.4, .4)], [k, k * 1.25, k], sh(.9, 1.6));

  if (t.kind === 0) { // parasol : tronc nu, voûte plate au-dessus de la caméra
    const h = rr(6.2, 7.6), k = V(rr(-.5, .5), h * .62, rr(-.5, .5)), n = 4 + Math.floor(rand() * 2);
    limb(V(0, 0, 0), k, .3);
    for (let j = 0; j < n; j++) {
      const a = j / n * TAU + rr(0, .5), q = rr(1.5, 2.3), p = V(k.x + Math.cos(a) * q, h + rr(-.3, .5), k.z + Math.sin(a) * q);
      limb(k, p, .14);
      ball(p.add(V(0, .25, 0)), rr(1.5, 2), rr(.55, .75));
      if (j % 2) hang(p.clone().add(V(Math.cos(a) * 1.3, -.35, Math.sin(a) * 1.3)), rr(.4, .6));
    }
    ball(V(k.x, h + .85, k.z), 2.1, .85);
  } else if (t.kind === 1) { // éventail : l'arbre du voyageur
    const h = rr(4.2, 5.6), top = V(rr(-.5, .5), h, rr(-.3, .3)), n = 12, L = rr(3.3, 3.9);
    limb(V(0, 0, 0), top, .24);
    for (let j = 0; j < n; j++) {
      const a = (j / (n - 1) - .5) * 2.9;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rr(-.16, .16), 0, -a))
        .multiply(new THREE.Quaternion().setFromAxisAngle(UP, (j % 2 ? 1 : -1) * rr(.1, .35)));
      put(parts.blade, top, q, [L * .46, L * (1 - Math.abs(a) * .1), L], sh(.95, 1.75));
    }
  } else if (t.kind === 2) { // étagé : petits plateaux séparés, le ciel passe entre eux
    const h = rr(6.4, 8), n = 4, c = [V(0, 0, 0)];
    let a = rand() * TAU;
    for (let j = 1; j <= n; j++) c.push(V(Math.sin(j * 1.6 + i) * .45, h * j / n, Math.cos(j * 1.9 + i) * .45));
    for (let j = 0; j < n; j++) limb(c[j], c[j + 1], .27 - j * .045);
    for (let j = 0; j < 4; j++) {
      a += 2.2 + rr(0, .5);
      const f = .56 + j * .12, q = 2.1 - j * .3, b = c[Math.min(n - 1, Math.floor(f * n))];
      const p = V(b.x + Math.cos(a) * q, h * f + .35, b.z + Math.sin(a) * q);
      limb(b, p, .1);
      ball(p.add(V(0, .2, 0)), rr(1.05, 1.4) - j * .06, rr(.42, .55));
    }
    ball(c[n].clone().add(V(0, .15, 0)), 1.2, .62);
  } else { // cyprès
    const h = rr(7.5, 10.5);
    limb(V(0, 0, 0), V(0, h * .5, 0), .2);
    for (let j = 0; j < 5; j++) ball(V(rr(-.09, .09), 1.9 + (h - 2.6) * j / 4, rr(-.09, .09)), [.5, .62, .56, .42, .24][j], h * .165);
  }
}
const _parts = () => ({ wood: [], blob: [], leaf: [], blade: [] });
function _treeMeshes(parent, parts, { mat = flat, shadow = true, det = 1 } = {}) {
  const two = { side: THREE.DoubleSide };
  return [
    [parts.wood,  new THREE.CylinderGeometry(.72, 1, 1, det ? 7 : 4), mat(0x5A3A18)],
    [parts.blob,  new THREE.IcosahedronGeometry(1, det), mat(0xFFFFFF)],
    [parts.leaf,  new THREE.CircleGeometry(1, 5), mat(0xFFFFFF, two)],
    [parts.blade, _bladeGeo(), mat(0xFFFFFF, two)],
  ].map(([l, g, m]) => ({ mesh: inst(parent, g, m, l, shadow), list: l })).filter(b => b.mesh);
}

// Le dosage de la planche : par nappes, avec un peu de désordre.
const _kindAt = (x, z, i) => {
  const n = Math.sin(x * .09 + 1) + Math.cos(z * .08 + x * .03) + ((i * 37 % 10) / 10 - .5) * 1.1;
  return n < -.55 ? 0 : n < .15 ? 1 : n < .85 ? 2 : 3;
};

// L'arbre de makeTree reste, vidé de ses maillages : il porte la position, la collision et la visibilité, et les
// cinématiques le couchent (arrivée) ou le font repousser (stèle) comme avant — _syncTrees() suit. Garder makeTree
// garde aussi ses tirages : la disposition de la graine par défaut en dépend.
export function hollowTree(obj) {
  const trunk = obj.children[0], blob = obj.children[1];
  obj.userData.tree = { h: trunk.geometry.parameters.height, c: blob.material.color.getHex() };
  obj.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } });
  obj.clear();
}

// Bosquets : les sept zones déjà les plus fournies reçoivent des troncs plus fins. Rend les nouveaux porteurs.
function _groves(trees, H, isFree) {
  const near = (x, z, r) => trees.reduce((n, o) => n + (Math.hypot(o.position.x - x, o.position.z - z) < r ? 1 : 0), 0);
  const zones = [], out = [];
  const rank = trees.map(o => ({ p: o.position, n: near(o.position.x, o.position.z, 10) })).sort((a, b) => b.n - a.n);
  for (const q of rank) if (zones.length < 7 && isFree(q.p.x, q.p.z, 2) && zones.every(z => Math.hypot(z.x - q.p.x, z.z - q.p.z) > 20)) zones.push(q.p);
  randStream('bosquets');
  for (const c of zones) for (let k = 0, tries = 0; k < 10 && tries < 200; tries++) {
    const a = rand() * TAU, q = 9 * Math.sqrt(rand()), x = c.x + Math.cos(a) * q, z = c.z + Math.sin(a) * q;
    if (Math.max(Math.abs(x), Math.abs(z)) > BOUND || !isFree(x, z, 2) || occupiedPositions.some(o => Math.hypot(o.x - x, o.z - z) < 2.1)) continue;
    let best = trees[0], bd = 1e9, bi = 0;
    trees.forEach((o, i) => { const d = Math.hypot(o.position.x - x, o.position.z - z); if (d < bd) { bd = d; best = o; bi = i; } });
    const o = new THREE.Group();
    o.position.set(x, H(x, z), z);
    o.userData.tree = { h: rr(5, 6.8), c: best.userData.tree.c, kind: _kindAt(best.position.x, best.position.z, bi), grow: .9, thin: .62, stream: 'b' };
    scene.add(o);
    addCircleCollider(x, z, .22, o.position.y + 6, o);
    occupiedPositions.push({ x, z });
    out.push(o);
    k++;
  }
  return out;
}

function _syncTrees() {
  for (const t of _look.trees) {
    const q = t.quaternion, on = t.visible && t.parent !== null, k = t.userData;
    if (k.on === on && k.qx === q.x && k.qy === q.y && k.qz === q.z && k.s === t.scale.x) continue;
    k.on = on; k.qx = q.x; k.qy = q.y; k.qz = q.z; k.s = t.scale.x;
    if (on) t.updateMatrix();
    for (const [mesh, i, local] of k.refs) {
      if (on) M.multiplyMatrices(t.matrix, local); else M.makeScale(0, 0, 0);
      mesh.setMatrixAt(i, M);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

// ── Sous-bois ─────────────────────────────────────────────────────────────────
// Brins et feuilles éclairés par la normale du sol qui les porte (aN), et couchés par le vent.
function _leafMat(o, extra = f => f) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, ...o });
  m.onBeforeCompile = s => {
    s.uniforms.uT = uT;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aN; uniform float uT; varying float vH;')
      .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalize((viewMatrix * vec4(aN, 0.)).xyz);')
      .replace('#include <begin_vertex>', `vec3 transformed = position; vH = position.y; vec3 iP = instanceMatrix[3].xyz;
        transformed += vec3(sin(uT*1.7+iP.x*.6+iP.z*.4), cos(uT*2.1+iP.y*.9), sin(uT*1.3+iP.z*.7)) * .14 * position.y;`);
    s.fragmentShader = extra(s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vH;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'));
  };
  m.customProgramCacheKey = () => 'foret:' + extra;
  return m;
}
const _groundNormal = (H, x, z) => V(H(x - .6, z) - H(x + .6, z), 1.2, H(x, z - .6) - H(x, z + .6)).normalize();
const _withNormals = (g, aN) => { g.setAttribute('aN', new THREE.InstancedBufferAttribute(new Float32Array(aN), 3)); return g; };

function _grass(parent, H, avoid, cols) {
  const P = [];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU + .4, ca = Math.cos(a), sa = Math.sin(a), w = .034, h = .26 + (i % 3) * .09, r = .07 + (i % 2) * .08;
    const at = (q, s, y) => [ca * q - sa * w * s, y, sa * q + ca * w * s];
    const A = at(r, 1, 0), B = at(r, -1, 0), m = at(r + .05, .8, h * .55), n = at(r + .05, -.8, h * .55), T = at(r + .13, 0, h);
    P.push(...A, ...B, ...m, ...B, ...n, ...m, ...m, ...n, ...T);
  }
  const pal = (cols ?? [0x4C9440, 0x62A845, 0x7DB94B, 0x3F8648, 0x98C653]).map(C), list = [], aN = [];
  randStream('herbe');
  for (let k = 0, n = isLite() ? 5000 : 15000; list.length < n && k < n * 4; k++) {
    const x = rr(-74, 74), z = rr(-74, 74), d = Math.sin(x * .13 + 1) * Math.cos(z * .11) + .5 * Math.sin(x * .31 + z * .27);
    if (d < rr(-1.1, .7) || avoid(x, z)) continue;
    const nn = _groundNormal(H, x, z), s = rr(.7, 1.35);
    aN.push(nn.x, nn.y, nn.z);
    D.position.set(x, H(x, z) - .03, z); D.rotation.set(0, rand() * TAU, 0); D.scale.set(s * 1.15, s, s * 1.15); D.updateMatrix();
    list.push({ m: D.matrix.clone(), c: pal[Math.min(pal.length - 1, Math.max(0, Math.floor((d + 1.3) * 1.5 + rr(-.7, .7))))] });
  }
  // Teinte sourde : l'herbe reste en silhouette, elle ne doit pas manger les aplats de lumière du sol.
  const mat = _leafMat({ color: 0x8C965A }, f => f.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= .86 + .9 * vH;'));
  return inst(parent, _withNormals(soup(P), aN), mat, list, false);
}

// Une feuille à nervure, deux tons de part et d'autre.
function _blade(P, K, { a, L, w, up, out, bend, n = 5, belly, r = 0, tilt = 0 }) {
  const ca = Math.cos(a), sa = Math.sin(a), e = Math.log(.5) / Math.log(belly);
  const mid = u => { const q = r + L * (out * u + bend * u * u); return [ca * q, L * (up * u - bend * .55 * u * u), sa * q]; };
  const side = (u, s) => {
    const m = mid(u), k = s * w * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, u * .97 + .03), e)), .8);
    return [m[0] - sa * k, m[1] + Math.abs(k) * tilt, m[2] + ca * k];
  };
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const u = i / n, v = (i + 1) / n;
    P.push(...mid(u), ...side(u, s), ...side(v, s), ...mid(u), ...side(v, s), ...mid(v));
    for (let k = 0; k < 6; k++) { const c = (s > 0 ? 1.18 : .74) * (.82 + .3 * (k > 1 && k !== 3 ? v : u)); K.push(c, c, c * .92); }
  }
}
// Épées, palettes, frondes.
const JUNGLE = [
  { cols: [0x5F8F3A, 0x437D48, 0x84A83C], draw(P, K) {
    for (let i = 0; i < 11; i++) _blade(P, K, { a: i * 2.4, L: 1.05 + (i * 7 % 5) * .17, w: .085, up: 1, out: .12 + (i % 3) * .1, bend: .12, belly: .35, r: .05 + (i % 4) * .05 }); } },
  { cols: [0x3F8040, 0x5B9C48, 0x2F7258], draw(P, K) {
    for (let i = 0; i < 8; i++) _blade(P, K, { a: i * 2.4, L: 1.15 + (i % 3) * .2, w: .25, up: 1.05 - (i % 2) * .25, out: .35, bend: .5, belly: .6, n: 7, tilt: .25 }); } },
  { cols: [0x4F8C3C, 0x367852, 0x6F9E42], draw(P, K) {
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU, ca = Math.cos(a), sa = Math.sin(a), L = 1.25 + (i % 2) * .3, f = (r, t, h) => [ca * r - sa * t, h, sa * r + ca * t];
      for (let k = 1; k < 13; k++) for (const s of [-1, 1]) {
        const u = k / 13, q = u * L, y = Math.sin(u * 2.3) * .8, w = .42 * Math.sin(Math.PI * (u * .85 + .12)), c = s > 0 ? 1.2 : .74;
        P.push(...f(q - .035, 0, y), ...f(q + .06, s * w * .5, y + .02), ...f(q + .16, s * w, y - .1), ...f(q - .035, 0, y), ...f(q + .16, s * w, y - .1), ...f(q + .045, 0, y));
        for (let j = 0; j < 6; j++) K.push(c, c, c);
      }
    } } },
];
function _jungle(parent, fernMesh, H, cols) {
  const spots = [], e = fernMesh.instanceMatrix.array;
  for (let i = 0; i < fernMesh.count; i++) {
    const x = e[i * 16 + 12], z = e[i * 16 + 14];
    if (!spots.some(s => (s.x - x) ** 2 + (s.z - z) ** 2 < 2.4)) spots.push({ x, z });
  }
  randStream('jungle');
  JUNGLE.forEach((kind, q) => {
    const P = [], K = [], list = [], aN = [], pal = (cols ?? kind.cols).map(C);
    kind.draw(P, K);
    spots.forEach((s, i) => {
      if ((i * 7 + (i >> 2)) % 3 !== q) return;
      const nn = _groundNormal(H, s.x, s.z);
      aN.push(nn.x, nn.y, nn.z);
      D.position.set(s.x, H(s.x, s.z) - .03, s.z); D.rotation.set(0, rand() * TAU, 0); D.scale.setScalar(rr(.75, 1.2)); D.updateMatrix();
      list.push({ m: D.matrix.clone(), c: pal[i % pal.length] });
    });
    inst(parent, _withNormals(soup(P, K), aN), _leafMat({ vertexColors: true, color: 0x8A8A80 }), list, true);
  });
}

// Fleurs : une vraie corolle en coupe, à la place et dans la couleur des pastilles de scatterFlowers.
function _flowers(parent, petals, hearts) {
  const P = [];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU, q = (r, w, y) => [Math.cos(a) * r - Math.sin(a) * w, y, Math.sin(a) * r + Math.cos(a) * w];
    const A = q(.04, 0, 0), B = q(.5, .3, .13), b = q(.5, -.3, .13), m = q(.55, 0, .07), E = q(.9, .2, .26), e = q(.9, -.2, .26), T = q(1, 0, .28);
    P.push(...A, ...m, ...B, ...A, ...b, ...m, ...m, ...E, ...B, ...m, ...b, ...e, ...m, ...T, ...E, ...m, ...e, ...T);
  }
  // Presque aussi lumineuses qu'avant (elles n'étaient pas éclairées) : elles percent dans le noir.
  const mat = () => {
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    m.onBeforeCompile = s => {
      s.uniforms.uNight = uNight;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * (1. + .75 * uNight);');
    };
    m.customProgramCacheKey = () => 'foret:fleur';
    return m;
  };
  const pe = petals.instanceMatrix.array, he = hearts.instanceMatrix.array, crowns = [], cores = [];
  randStream('corolles');
  for (let i = 0; i < hearts.count; i++) {
    const x = he[i * 16 + 12], y = he[i * 16 + 13], z = he[i * 16 + 14];
    let bj = -1, bd = 1;
    for (let j = 0; j < petals.count; j++) {
      const d = (pe[j * 16 + 12] - x) ** 2 + (pe[j * 16 + 13] - y) ** 2 + (pe[j * 16 + 14] - z) ** 2;
      if (d < bd) { bd = d; bj = j; }
    }
    if (bj < 0) continue;
    const k = Math.min(.58, (Math.sqrt(bd) + Math.hypot(pe[bj * 16], pe[bj * 16 + 1], pe[bj * 16 + 2])) * 1.3), c = C(0);
    petals.getColorAt(bj, c);
    D.position.set(x, y, z); D.rotation.set(rr(-.35, .35), rand() * TAU, rr(-.35, .35)); D.scale.setScalar(k); D.updateMatrix();
    crowns.push({ m: D.matrix.clone(), c });
    D.translateY(k * .1); D.scale.set(k * .27, k * .2, k * .27); D.updateMatrix();
    cores.push({ m: D.matrix.clone(), c: C(0xFFE08A) });
  }
  return [inst(parent, soup(P), mat(), crowns, false), inst(parent, new THREE.SphereGeometry(1, 10, 8), mat(), cores, false)];
}

// ── Sol et horizon ────────────────────────────────────────────────────────────
const NOISE = `float h1(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
  float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}`;
function _groundMat() { // les couleurs du terrain, sans les facettes, avec de grandes touches à peine plus claires
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 wP;' + NOISE).replace('#include <color_fragment>', `#include <color_fragment>
      float a = n2(wP.xz*.11) + .35*n2(wP.xz*.4+9.), w = fwidth(a) + .012;
      diffuseColor.rgb *= mix(.84, 1., smoothstep(.55-w, .55+w, a)) * mix(1., 1.1, smoothstep(.9-w, .9+w, a));`);
  };
  m.customProgramCacheKey = () => 'foret:sol';
  return m;
}
// L'horizon ne prend que `cap` de la brume, sinon elle l'efface ; mais quand elle se resserre (pluie, poussière de
// l'arrivée : fogFar sous les 140 u habituels), il doit disparaître avec le reste.
const _veil = (m, cap) => {
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>',
    `gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, max(smoothstep(fogNear, fogFar, vFogDepth) * ${cap.toFixed(2)}, smoothstep(135., 25., fogFar)));`); };
  m.customProgramCacheKey = () => 'foret:voile' + cap;
  return m;
};
const RIDGE_R = 175, RIDGE_H = 24, RIDGE_K = .62;
const _ridge = (a, j) => .45 + .3 * Math.sin(a * 5 + j * 2) + .2 * Math.sin(a * 11 + j) + .1 * Math.sin(a * 23);

function _horizon(H, trees) {
  const g = _look.group;
  _look.ridges = [[RIDGE_R, RIDGE_H], [240, 40]].map(([r, h], j) => {
    const P = [], n = 160, at = k => { const a = k / n * TAU; return [Math.cos(a) * r, h * RIDGE_K * _ridge(a, j), Math.sin(a) * r]; };
    for (let i = 0; i < n; i++) { const a = at(i), b = at(i + 1), a0 = [a[0], -20, a[2]], b0 = [b[0], -20, b[2]]; P.push(...a0, ...a, ...b, ...a0, ...b, ...b0); }
    const m = own(new THREE.Mesh(soup(P), _veil(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 0)));
    g.add(m);
    return m;
  });

  // Le terrain (±100) se prolonge jusqu'aux collines, depuis son bord réel et dans ses couleurs.
  const N = 110, idx = (i, j) => j * (N + 1) + i, edge = [], P = [], K = [], col = terrainMesh_.geometry.attributes.color;
  for (let i = 0; i < N; i++) edge.push([i, 0]);
  for (let i = 0; i < N; i++) edge.push([N, i]);
  for (let i = N; i > 0; i--) edge.push([i, N]);
  for (let i = N; i > 0; i--) edge.push([0, i]);
  const hill = (x, z, k) => { const h = H(x, z); return h + (-4 - h) * Math.min(1, k * k * .12); };
  const at = ([i, j], k) => { const x = i / N * 200 - 100, z = j / N * 200 - 100; return [x * (1 + k * .16), hill(x, z, k), z * (1 + k * .16)]; };
  edge.forEach((a, i) => {
    const b = edge[(i + 1) % edge.length], ca = idx(...a), cb = idx(...b);
    for (let k = 0; k < 4; k++) {
      P.push(...at(a, k), ...at(b, k), ...at(b, k + 1), ...at(a, k), ...at(b, k + 1), ...at(a, k + 1));
      for (const v of [ca, cb, cb, ca, cb, ca]) K.push(col.getX(v), col.getY(v), col.getZ(v));
    }
  });
  g.add(own(new THREE.Mesh(soup(P, K), _groundMat())));

  // Lisière : une bande sur les collines proches, une autre en crête. Hors d'atteinte, donc ni ombre ni collision.
  const pick = i => [0, 1, 2, 0, 1, 2, 0, 3][i * 5 % 8], band = _parts();
  randStream('lisiere');
  const list = [];
  for (let k = 0, n = isLite() ? 110 : 230; list.length < n && k < 3000; k++) {
    const a = rand() * TAU, m = rr(1.03, 1.3), e = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) / 100, x = Math.cos(a) / e, z = Math.sin(a) / e;
    if (Math.sin(a * 7 + 1) + Math.sin(a * 17) * .6 < rr(-1.5, .3)) continue;
    list.push({ p: V(x * m, hill(x, z, (m - 1) / .16), z * m), h: rr(5.4, 8.2), c: trees[list.length % trees.length].userData.tree.c, grow: 1.35, stream: 'l' });
  }
  const plantAt = (l, parts) => l.forEach((t, i) => {
    const from = Object.values(parts).map(x => x.length);
    _shape(parts, { ...t, kind: pick(i) }, i);
    M.makeTranslation(t.p.x, t.p.y, t.p.z);
    Object.values(parts).forEach((x, q) => { for (let n = from[q]; n < x.length; n++) x[n].m.premultiply(M); });
  });
  if (trees.length) plantAt(list, band);
  _treeMeshes(g, band, { mat: (c, o) => _veil(flat(c, o), .5), shadow: false, det: 0 });
  _look.crest = [];
  if (isLite()) return;
  const top = [], crest = _parts();
  randStream('crete');
  for (let i = 0; i < 260; i++) {
    const a = i / 260 * TAU + rr(0, .02);
    if (Math.sin(a * 9 + 2) + Math.sin(a * 21) * .7 < rr(-1.3, .5)) continue;
    top.push({ p: V(Math.cos(a) * (RIDGE_R - 1.5), RIDGE_K * RIDGE_H * _ridge(a, 0) - .6, Math.sin(a) * (RIDGE_R - 1.5)), h: rr(5.4, 8.2), c: 0xFFFFFF, grow: 1.5, stream: 'c' });
  }
  plantAt(top, crest);
  for (const l of Object.values(crest)) l.forEach(x => { x.c = null; }); // en ombre chinoise : une seule couleur, celle de la crête
  _treeMeshes(g, crest, { mat: (c, o) => { const m = _veil(new THREE.MeshBasicMaterial(o), 0); _look.crest.push(m); return m; }, shadow: false, det: 0 });
}

// ── Lune, halo, lucioles ──────────────────────────────────────────────────────
// Le ciel s'écarte (×SKY_K) pour passer derrière les collines les plus lointaines : à 185 u, le soleil se dessinait devant.
const SKY_K = 1.9, SUN_DIST = 185 * SKY_K, FAR = 420;
const MOON = C(0xA8D8D0);
// Nuit : couleurs du ciel et de la brume qui remplacent celles, presque noires, de sky.js entre .79 et 1.
const NIGHT = { fog: C(0x1C4247), bot: C(0x5C8C88), top: C(0x254463), amb: C(0x2A5560), hemi: C(0x3F7A78), ground: C(0x1C3A30) };

function _glow() {
  return own(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: C(0) }, k: { value: 0 } },
    vertexShader: 'varying vec2 u; void main() { u = uv*2.-1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 u; uniform vec3 c; uniform float k; void main() { float r = max(1.-length(u), 0.); gl_FragColor = vec4(c*(pow(r,5.)*.42 + pow(r,2.)*.16)*k, 1.); }',
  })));
}
function _sky(H) {
  const L = _look, g = L.group;
  L.halo = _glow(); L.halo.scale.setScalar(230 * SKY_K);
  L.moonHalo = _glow(); L.moonHalo.scale.setScalar(150 * SKY_K);
  // Écrit la profondeur et passe avant les étoiles : sinon elles se dessinent par-dessus son disque.
  L.moonDisc = own(new THREE.Mesh(new THREE.CircleGeometry(10 * SKY_K, 48), new THREE.MeshBasicMaterial({ color: 0xF2F4D8, fog: false, transparent: true })));
  L.moonDisc.renderOrder = -1;
  // Toujours présente et toujours porteuse d'ombre, quitte à être à 0 : en changer recompilerait tous les shaders au crépuscule.
  // Ce sont ses passes d'ombre (et celles du soleil) qu'on arrête quand elle n'éclaire pas (shadow.autoUpdate).
  const l = L.moon = new THREE.DirectionalLight(MOON, 0), s = l.shadow, c = s.camera;
  l.castShadow = true; s.mapSize.set(2048, 2048); s.bias = -.0005; s.needsUpdate = true;
  c.left = c.bottom = -90; c.right = c.top = 90; c.near = 1; c.far = 220;
  scene.add(l);
  g.add(L.halo, L.moonHalo, L.moonDisc);

  const n = isLite() ? 60 : 150, P = [], ph = [];
  randStream('lucioles');
  for (let i = 0; i < n; i++) { const x = rr(-60, 60), z = rr(-60, 60); P.push(x, H(x, z) + rr(.5, 3.2), z); ph.push(rand() * TAU); }
  const geo = soup(P); geo.setAttribute('ph', new THREE.Float32BufferAttribute(ph, 1));
  const fly = own(new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT, uNight, uPx },
    vertexShader: `attribute float ph; uniform float uT, uNight, uPx; varying float a;
      void main() { vec3 p = position + vec3(sin(uT*.5+ph)*1.2, sin(uT*.8+ph*2.)*.5, cos(uT*.4+ph)*1.2);
        a = pow(.5+.5*sin(uT*1.6+ph*3.), 2.) * uNight; vec4 q = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q;
        gl_PointSize = 420. * uPx / -q.z; }`,
    fragmentShader: 'varying float a; void main() { float r = length(gl_PointCoord-.5)*2.; gl_FragColor = vec4(vec3(1.,.93,.5)*(pow(max(1.-r,0.),3.)+smoothstep(.22,.12,r)), a); }',
  })));
  fly.frustumCulled = false;
  L.fly = fly;
  g.add(fly);
}

// La coupole ignore la brume : resserrée (poussière de l'impact, pluie), elle découpait arbres et collines en aplats
// clairs sur un ciel net. Lu au rendu : l'arrivée écrit sa poussière après updateForestLook().
function _hazeSky() {
  const v = _past ? 0 : 1 - ss(scene.fog.far, 25, 135);
  if (v <= 0) return;
  const u = skyMat.uniforms;
  c1.copy(scene.fog.color).convertLinearToSRGB();
  u.botColor.value.lerp(c1, v); u.midColor.value.lerp(c1, v * .9); u.topColor.value.lerp(c1, v * .55);
}

// ── Cycle de vie ──────────────────────────────────────────────────────────────
// trees : porteurs vidés par hollowTree ; grass, ferns, flowers : maillages de vegetation.js, gardés vides (ils portent
// la visibilité et le balancement du mode danse) ; isFree(x, z, marge) : hors clairières, stèle, temples, cadrages.
export function dressForest({ H, trees, grass, ferns, flowers, leaves, isFree, avoidGrass }) {
  _past = false;
  _look = { own: [], trees: null, group: new THREE.Group(), cover: [], ground: terrainMesh_.material, far: camera.far, map: sun.shadow.mapSize.x };
  scene.add(_look.group);

  trees.forEach((o, i) => { Object.assign(o.userData.tree, { kind: _kindAt(o.position.x, o.position.z, i), stream: '' }); });
  // Un cyprès a son feuillage au ras du sol : on se cogne au feuillage, pas au tronc.
  for (const o of trees) if (o.userData.tree.kind === 3) addCircleCollider(o.position.x, o.position.z, .6, o.position.y + 8, o);
  const extra = trees.length ? _groves(trees, H, isFree) : [], parts = _parts();
  _look.extra = extra;
  _look.trees = [...trees, ...extra];
  _look.trees.forEach((o, i) => { o.userData.refs = []; const t = o.userData.tree; t.obj = o; _shape(parts, t, i < trees.length ? i : i - trees.length); });
  for (const { mesh, list } of _treeMeshes(scene, parts)) list.forEach((p, i) => p.tree.obj.userData.refs.push([mesh, i, p.m]));
  _syncTrees();

  _look.cover.push(_grass(grass, H, avoidGrass, leaves.grass)); grass.count = 0;
  _jungle(ferns[0], ferns[0], H, leaves.fern); ferns.forEach(m => { m.count = 0; });
  _look.cover.push(..._flowers(flowers[1], flowers[1], flowers[2])); flowers[1].count = flowers[2].count = 0;

  terrainMesh_.material = _groundMat();
  _horizon(H, trees);
  _sky(H);

  camera.far = FAR; camera.updateProjectionMatrix();
  skyMesh.scale.setScalar(SKY_K); starsMesh.scale.setScalar(SKY_K); starsMat.size *= SKY_K; sunDisc.scale.multiplyScalar(SKY_K);
  skyMesh.onBeforeRender = _hazeSky;
  _shadowMap(2048);
  return extra;
}
function _shadowMap(n) { sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.needsUpdate = true; }

// Herbe et fleurs que le cratère écrase (forest.js formCrater).
export const groundCover = () => _look?.cover.filter(Boolean) ?? [];

export function setLookPast(on) {
  if (!_look) return;
  _past = on;
  _look.group.visible = !on;
  if (on) _look.moon.intensity = 0;
  _syncTrees();
}

const _dir = (e, a, out) => out.set(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
const _md = V(0, 0, 0), _sd = V(0, 0, 0);
const _place = (o, d, r) => { o.position.copy(camera.position).addScaledVector(d, r); o.lookAt(camera.position); };

// Appelée chaque image après updateDayNight() (qui réécrit tout le ciel) et avant la pluie.
export function updateForestLook(dt) {
  const L = _look;
  if (!L) return;
  uT.value += dt;
  _syncTrees();
  _sd.copy(sun.position).normalize();
  sunDisc.position.copy(camera.position).addScaledVector(_sd, SUN_DIST);
  haloSpriteMat.opacity = 0; // remplacé par L.halo
  if (_past) { uNight.value = 0; sun.shadow.autoUpdate = true; L.moon.shadow.autoUpdate = false; return; }

  // w : bascule des couleurs du ciel (mêmes bornes que les images clés de sky.js) ; N : la lune, qui se lève pendant
  // que le ciel est encore rouge et ne s'éteint qu'au matin.
  const h = dayTime / CYCLE, night = h < .5 ? h + 1 : h;
  const w = h > .79 ? Math.min(1, (h - .79) / .08, (1 - h) / .06) : 0;
  const N = uNight.value = ss(night, .755, .87) * (1 - ss(night, .95, 1.13));
  const sky = skyMat.uniforms;
  if (w > 0) {
    scene.fog.color.lerp(NIGHT.fog, w); renderer.setClearColor(scene.fog.color);
    sky.botColor.value.lerp(NIGHT.bot, w); sky.topColor.value.lerp(NIGHT.top, w);
    sky.midColor.value.copy(sky.botColor.value).lerp(sky.topColor.value, .4);
    for (const c of clouds) c.material.color.copy(sky.botColor.value);
    ambLight.color.lerp(NIGHT.amb, w); ambLight.intensity = lerp(ambLight.intensity, .325, w);
    hemiLight.intensity = lerp(hemiLight.intensity, .25, w);
  }
  hemiLight.color.lerp(NIGHT.hemi, N); hemiLight.groundColor.lerp(NIGHT.ground, N);

  const p = THREE.MathUtils.clamp((night - .755) / .375, 0, 1);
  _dir((8 + 18 * Math.sin(p * Math.PI)) * Math.PI / 180, 3.4 + p * 2, _md);
  L.moon.intensity = 1.15 * N;
  sun.intensity *= 1 - N;

  const elev = Math.asin(_sd.y) * 180 / Math.PI;
  L.halo.visible = elev > -3;
  _place(L.halo, _sd, SUN_DIST - 2);
  L.halo.material.uniforms.c.value.copy(sun.color);
  L.halo.material.uniforms.k.value = (1 - .75 * ss(elev, 10, 35)) * ss(elev, -3, 0);
  L.moonDisc.visible = L.moonHalo.visible = L.fly.visible = N > .01;
  L.moonDisc.material.opacity = N;
  _place(L.moonDisc, _md, SUN_DIST - 6);
  _place(L.moonHalo, _md, SUN_DIST - 8);
  L.moonHalo.material.uniforms.c.value.copy(MOON);
  L.moonHalo.material.uniforms.k.value = N * .5;
  uPx.value = renderer.domElement.height / 1400;

  // La coupole affiche ses couleurs brutes : reconverties pour teinter les collines comme le ciel qu'on voit derrière.
  c3.copy(sky.midColor.value).lerp(sky.topColor.value, .17).convertSRGBToLinear();
  L.ridges[0].material.color.copy(scene.fog.color).lerp(c3, .5);
  L.ridges[1].material.color.copy(scene.fog.color).lerp(c3, .8);
  for (const m of L.crest) m.color.copy(L.ridges[0].material.color).multiplyScalar(.36);
}

// Après la pluie (main.js), qui règle encore sun.
export function finishForestLook(dt) { if (_look && !_past) relaySun(_look.relay ??= {}, dt, _look.moon, _md, MOON); }

export function undressForest() {
  const L = _look;
  if (!L) return;
  _look = null;
  for (const o of L.own) { o.parent?.remove(o); o.geometry.dispose(); o.material.dispose(); o.dispose?.(); }
  L.extra.forEach(o => scene.remove(o));
  scene.remove(L.group, L.moon);
  L.moon.dispose();
  terrainMesh_.material.dispose(); terrainMesh_.material = L.ground;
  camera.far = L.far; camera.updateProjectionMatrix();
  skyMesh.onBeforeRender = () => {};
  skyMesh.scale.setScalar(1); starsMesh.scale.setScalar(1); starsMat.size /= SKY_K; sunDisc.scale.divideScalar(SKY_K);
  sun.shadow.autoUpdate = true;
  _shadowMap(L.map);
}
