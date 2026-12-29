// L'habillage de la montagne (planche du 28/12, https://claude.ai/artifact/7eaL97QKGwhy66eDVFEwDV) : une île
// volcanique au-dessus des nuages. Par-dessus le niveau, sans rien déplacer :
//   — quatre arbres mélangés selon l'altitude (fougères arborescentes, lauriers, bruyères, dragonniers), à la place
//     exacte de ceux de makeTree ; herbe, fougères, massifs de fleurs bleues ;
//   — sol lissé, roche en strates sur les pentes raides ;
//   — l'eau : un canal en boucle à altitude constante, dont on suit le sentier, des ruisseaux, des mares, des cascades ;
//   — au loin, des aiguilles derrière les trois anneaux ; sous la pluie seulement, une mer de nuages les noie ;
//   — lambeaux de brume, halo du soleil, lune (comme en forêt, forestLook.js).
// Les oiseaux, la lumière de jour, les ombres, les moutons et la tour sont ceux du niveau, inchangés (tenus par
// l'utilisateur). Aucun PointLight : le niveau en a déjà sept.
import * as THREE from 'three';
import { scene, camera, renderer } from '../world.js';
import { sun, skyMesh, skyMat, starsMesh, starsMat, sunDisc, haloSpriteMat, ambLight, hemiLight, clouds, dayTime, CYCLE, relaySun } from '../sky.js';
import { isRaining, isStorming, setRainLight } from '../rain.js';
import { isLite } from '../quality.js';

const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
const { smoothstep: ss, lerp: mix, clamp } = THREE.MathUtils;
const C = h => new THREE.Color(h), V = (x, y, z) => new THREE.Vector3(x, y, z);
const D = new THREE.Object3D(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const c1 = C(0), c3 = C(0), fog0 = C(0), mistC = C(0);

let _look = null;    // tout ce qui se défait au déchargement ; null hors de la montagne
let _past = false;   // flash du passé de la stèle : rien de tout ça n'existe
let H = null;        // relief du niveau (H3)

// Tirages propres à l'habillage, à graine fixe : ceux de la planche. Ne pas passer par rand() (world.js) : ce qui est
// placé ici dépend déjà du relief et des arbres de la graine du niveau.
let _seed = 1;
const R = (a = 1, b) => { _seed = _seed * 16807 % 2147483647; const r = _seed / 2147483647; return b === undefined ? r * a : a + r * (b - a); };

const grad = (x, z) => [(H(x + .2, z) - H(x - .2, z)) / .4, (H(x, z + .2) - H(x, z - .2)) / .4];
const slope = (x, z) => Math.hypot(...grad(x, z));
// Hauteur du maillage (facettes de 1,85 u, buildTerrain) : posée sur H3, l'eau passerait sous les facettes.
const CELL = 240 / 130;
function meshH(x, z) {
  const X = Math.floor((x + 120) / CELL) * CELL - 120, Z = Math.floor((z + 120) / CELL) * CELL - 120;
  const u = (x - X) / CELL, v = (z - Z) / CELL, a = H(X, Z), b = H(X, Z + CELL), c = H(X + CELL, Z + CELL), d = H(X + CELL, Z);
  return u + v < 1 ? a + u * (d - a) + v * (b - a) : c + (1 - u) * (b - c) + (1 - v) * (d - c);
}

// ── Uniformes partagés et bouts de shader ─────────────────────────────────────
const U = {
  uT: { value: 0 }, uRain: { value: 1 },
  uSky: { value: C(0) }, uRim: { value: C(0) }, uHaze: { value: C(0) }, uCloud: { value: C(0) }, uCas: { value: C(0) },
  uSd: { value: V(0, 1, 0) }, uSc: { value: C(0) }, uMd: { value: V(0, 1, 0) }, uMc: { value: C(0) }, uAc: { value: C(0) },
  uVeil: { value: 0 }, uFoot: { value: 1 }, uTop: { value: -9 }, uSink: { value: 0 },
  uLow: { value: [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)] }, uIn: { value: [] },
  uP: { value: new THREE.Vector4() }, uA: { value: new THREE.Vector2() },
};
const NOISE = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p) { return noise(p)*.55 + noise(p*2.1+7.3)*.3 + noise(p*4.3+1.7)*.15; }`;
// Même formule que H3 (mountains.js).
const RELIEF = `
uniform vec4 uP; uniform vec2 uA;
float h3(vec2 p) {
  float h = sin(p.x*.04+uP.x)*cos(p.y*.035+uP.y)*uA.x + sin(p.x*.09+uP.z)*cos(p.y*.08+uP.w)*uA.y
          + sin(p.x*.18+uP.x*.7)*cos(p.y*.15+uP.y*.5)*5. + sin(p.x*.35+uP.z)*cos(p.y*.32+uP.w)*1.5;
  float e = max(0., (length(p)-45.)/30.);
  return h*max(0., 1.-e*1.8) - e*12.;
}`;
const SRGB = '\n#include <colorspace_fragment>\n';

// Branche du code dans un matériau de three : vtx après begin_vertex, nor après la normale, col après la couleur.
// key : un nom par combinaison, clé du programme compilé.
function fx(m, key, { vpre = '', vtx = '', pre = '', nor = '', col = '' }) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform float uT; ${vpre}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vtx}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 w = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          w = instanceMatrix * w;
        #endif
        vW = (modelMatrix * w).xyz; }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform float uT, uRain; uniform vec3 uSky; ${NOISE} ${pre}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n${nor}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${col}`);
  };
  m.customProgramCacheKey = () => 'mont-' + key;
  return m;
}
const flat = o => new THREE.MeshPhongMaterial({ flatShading: true, ...o });
// Balancement au vent : k = ampleur, y = expression GLSL de la hauteur ; up : normale tirée vers le ciel.
const leaf = (key, k, y, o = {}, up = 0) => fx(flat({ side: THREE.DoubleSide, shininess: 6, ...o }), key, {
  vtx: `{ vec4 o = vec4(0., 0., 0., 1.);
    #ifdef USE_INSTANCING
      o = instanceMatrix * o;
    #endif
    float q = max(0., ${y});
    transformed.x += ${k}*q*sin(uT*1.4+o.x*.35+o.z*.2); transformed.z += ${k}*.6*q*sin(uT*1.1+o.x*.2-o.z*.3); }`,
  nor: up ? `normal = normalize((viewMatrix*vec4(0., 1., 0., 0.)).xyz*${up.toFixed(2)} + normal);` : '',
});

const tri = (P, ...a) => { for (const v of a) P.push(...v); };
const attr = (g, k, l, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(l, n));
function soup(P, K, N) {
  const g = new THREE.BufferGeometry();
  attr(g, 'position', P, 3);
  if (K) attr(g, 'color', K, 3);
  if (N) attr(g, 'normal', N, 3); else g.computeVertexNormals();
  return g;
}
const mtx = (x, y, z, rx, ry, rz, sx, sy = sx, sz = sx) => {
  D.position.set(x, y, z); D.rotation.set(rx, ry, rz); D.scale.set(sx, sy, sz); D.updateMatrix();
  return D.matrix.clone();
};
// list : [{ m: Matrix4, c?: Color, t?: arbre porteur }]
function inst(geo, mat, list, shadow = false) {
  if (!list.length) return null;
  const o = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((l, i) => { o.setMatrixAt(i, l.m); if (l.c) o.setColorAt(i, l.c); l.t?.userData.refs.push([o, i, l.m]); });
  o.castShadow = shadow; o.receiveShadow = true;
  o.frustumCulled = false; // couvre toute la carte
  _look.group.add(o);
  return o;
}
const add = (o, order = 0) => { o.renderOrder = order; o.frustumCulled = false; _look.group.add(o); return o; };

// ── Formes végétales ──────────────────────────────────────────────────────────
// Fronde : nervure qui retombe, folioles par paires.
function _frondGeo(n = 11) {
  const P = [], at = u => [0, .85*u - .95*u*u, u];
  for (let i = 0; i < n; i++) {
    const u = .06 + i/n*.94, a = at(u), b = at(Math.min(1, u + .8/n)), w = .34 * Math.pow(Math.sin(Math.PI * Math.pow(u, .75) * .96 + .05), .8);
    for (const s of [-1, 1]) tri(P, a, b, [s*w, (a[1]+b[1])/2 - .05, a[2] + .1]);
  }
  const e = at(1);
  tri(P, [-.012, 0, 0], [.012, 0, 0], [0, at(.5)[1], .5]);
  tri(P, at(.94), [.05, e[1], .97], [0, e[1] - .02, 1.05]);
  return soup(P);
}
// Touffe d'épées : feuilles raides, vers le haut et vers l'extérieur.
function _swordGeo() {
  const P = [];
  for (let r = 0; r < 2; r++) for (let i = 0, n = r ? 7 : 11; i < n; i++) {
    const a = (i + r*.5)/n*TAU, e = r ? 1.05 : .42, l = r ? .85 : 1, d = [Math.cos(a)*Math.cos(e), Math.sin(e), Math.sin(a)*Math.cos(e)];
    const t = [-Math.sin(a)*.085, 0, Math.cos(a)*.085], m = d.map(v => v*l*.45), p = [d[0]*l, d[1]*l - .12, d[2]*l];
    const m0 = m.map((v, k) => v + t[k]), m1 = m.map((v, k) => v - t[k]);
    tri(P, [0, 0, 0], m0, m1); tri(P, m0, p, m1);
  }
  return soup(P);
}
// Balai de bruyère : une gerbe de brins dressés, qui s'ouvre vers le haut.
function _plumeGeo() {
  const P = [], n = 26;
  for (let i = 0; i < n; i++) {
    const v = (i + .5)/n, a = i*2.4, tilt = .12 + .62*Math.sqrt(v), l = 1 - .45*v*v, y0 = .3*(1 - v)*(i % 3)/2;
    const d = [Math.cos(a)*Math.sin(tilt), Math.cos(tilt), Math.sin(a)*Math.sin(tilt)], t = [-Math.sin(a)*.1, 0, Math.cos(a)*.1];
    const m = d.map((q, k) => q*l*.58 + (k === 1 ? y0 : 0)), e = d.map((q, k) => q*l + (k === 1 ? y0 : 0));
    const m0 = m.map((q, k) => q + t[k]), m1 = m.map((q, k) => q - t[k]);
    tri(P, [0, y0, 0], m0, m1); tri(P, m0, e, m1);
  }
  return soup(P);
}
// Hampe : un épi de petites fleurs, étage par étage.
function _spikeGeo() {
  const P = [];
  for (let k = 0; k < 7; k++) {
    const y0 = .08 + k*.13, r = .17*(1 - k/8), n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i + k*.5)/n*TAU, b = a + TAU/n*.8, m = (a + b)/2, A = [Math.cos(a)*r, y0 + .07, Math.sin(a)*r], B = [Math.cos(b)*r, y0 + .07, Math.sin(b)*r];
      tri(P, [0, y0 + .02, 0], B, A); tri(P, A, B, [Math.cos(m)*r*.5, y0 + .17, Math.sin(m)*r*.5]);
    }
  }
  return soup(P);
}
// Ombelle : une boule de pétales en étoile.
function _starGeo() {
  const P = [], o = [0, 0, 0];
  for (let i = 0; i < 26; i++) {
    const y = 1 - (i + .5)/26*1.65, r = Math.sqrt(Math.max(0, 1 - y*y)), a = i*2.4, d = V(Math.cos(a)*r, y, Math.sin(a)*r);
    const t = d.clone().cross(V(.3, 1, .2)).normalize().multiplyScalar(.2), b = d.clone().multiplyScalar(.55), p = d.clone().multiplyScalar(1.05).toArray();
    tri(P, o, b.clone().add(t).toArray(), p); tri(P, o, p, b.clone().sub(t).toArray());
  }
  return soup(P);
}
function _bladeGeo() {
  const P = [], n = 4, at = (i, s) => { const u = i/n; return [s*.055*(1 - u*u), u*(1 - .12*u) - .5, .34*u*u]; };
  for (let i = 0; i < n; i++) { tri(P, at(i, -1), at(i, 1), at(i+1, 1)); if (i < n - 1) tri(P, at(i, -1), at(i+1, 1), at(i+1, -1)); }
  return soup(P);
}

// ── Arbres ────────────────────────────────────────────────────────────────────
// Le mélange suit l'altitude : fougères au fond, lauriers à mi-pente, bruyères en haut, quelques dragonniers.
const _kindAt = h => h < -13 ? 'fougere' : h < -4 ? (_seed % 5 ? 'laurier' : 'fougere') : _seed % 4 ? (h < 0 ? 'laurier' : 'bruyere') : 'dragon';

// trees : porteurs de makeTree vidés par hollowTree (forestLook.js) ; ils gardent position, collision et visibilité.
function _trees(trees, S) {
  const wood = [], ball = [], moss = [], sword = [], plume = [], lichen = [], frond = [], lite = isLite();
  trees.forEach((o, i) => {
    o.userData.refs = []; o.userData.on = true;
    const { h, c } = o.userData.tree, p0 = o.position;
    _seed = 977 + i*7919; R();
    const kind = _kindAt(H(p0.x, p0.z)), base = C(c), k = clamp(h/7, .75, 1.35), root = mtx(p0.x, p0.y - .1, p0.z, 0, R(TAU), 0, 1);
    const put = (l, p, q, s, col) => {
      D.position.copy(p); if (q.isQuaternion) D.quaternion.copy(q); else D.rotation.set(...q);
      D.scale.set(...s); D.updateMatrix(); l.push({ m: root.clone().multiply(D.matrix), c: col, t: o });
    };
    const limb = (a, b, w, col) => {
      const d = b.clone().sub(a), n = d.length();
      put(wood, a.clone().addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), [w, n*1.06, w], col);
    };
    const bark = (a, b) => C(0x5A3A18).lerp(C(a), b);

    if (kind === 'laurier') { // tronc court et vrillé, branches qui serpentent, mousse dessus, lichen dessous
      let p = V(0, 0, 0), w = .5*k;
      const lean = R(TAU), wd = bark(0x6E6A52, .55), n = 5;
      for (let s = 0; s < 3; s++) {
        const q = p.clone().add(V(Math.cos(lean + s*1.5)*.42*k, .72*k, Math.sin(lean + s*1.5)*.42*k));
        limb(p, q, w, wd);
        put(moss, p.clone().lerp(q, .6).add(V(Math.cos(lean)*w*.55, 0, Math.sin(lean)*w*.55)), [R(3), R(3), 0], [w*.75, w*.9, w*.75], C(0x6F8B32).multiplyScalar(R(.75, 1.05)));
        p = q; w *= .84;
      }
      for (let b = 0; b < n; b++) {
        let a = p.clone(), az = lean + b/n*TAU + R(-.35, .35), bw = w*.66, el = R(.35, .8);
        for (let s = 0; s < 4; s++) {
          const st = R(.95, 1.3)*k; az += R(-.55, .55); el = clamp(el + R(-.4, .5), .02, 1.05);
          const q = a.clone().add(V(Math.cos(az)*Math.cos(el)*st, Math.sin(el)*st, Math.sin(az)*Math.cos(el)*st));
          limb(a, q, bw, wd);
          if (s < 3) put(moss, a.clone().lerp(q, .5).add(V(0, bw*.6, 0)), [0, az, 0], [st*.38, bw*.7, bw*.85], C(0x86A03C).multiplyScalar(R(.7, 1.05)));
          if (s > 0) {
            const r = R(.62, .92)*k*(s === 3 ? 1.2 : .9), a4 = R(TAU);
            for (let m = 0; m < 4; m++) {
              const t = a4 + m/3*TAU, d = m < 3 ? r*.85 : 0;
              put(ball, q.clone().add(V(Math.cos(t)*d, (m < 3 ? R(-.02, .28) : .42)*k, Math.sin(t)*d)), [R(-.3, .3), R(TAU), R(-.3, .3)],
                [r*R(.8, 1.05), r*R(.5, .68), r*R(.7, .95)], base.clone().multiplyScalar(m < 3 ? R(.75, 1.15) : R(1.25, 1.55)));
            }
            for (let m = 0; m < 4; m++) put(lichen, a.clone().lerp(q, R(.1, 1)), [Math.PI, R(3), 0], [.055, R(.3, .8)*k, .055], C(0x93A67A).multiplyScalar(R(.7, 1)));
          }
          a = q; bw *= .74;
        }
      }
    } else if (kind === 'dragon') { // fourches qui se dédoublent, une touffe d'épées à chaque bout
      const wd = bark(0x8E8577, .7), th = 2.3*k, tips = [];
      limb(V(0, 0, 0), V(.05, th, 0), .42*k, wd);
      const grow = (p, dir, d, len, w) => {
        const q = p.clone().addScaledVector(dir, len);
        limb(p, q, w, wd);
        if (!d) return tips.push([q, dir]);
        const n = d === 3 ? 4 : 2, a0 = R(TAU), sd = V(1, 0, 0).cross(dir).normalize(), se = dir.clone().cross(sd), sp = d === 3 ? .95 : .6;
        for (let j = 0; j < n; j++) {
          const a = a0 + j/n*TAU;
          grow(q, dir.clone().addScaledVector(sd, Math.cos(a)*sp).addScaledVector(se, Math.sin(a)*sp).add(V(0, .22, 0)).normalize(), d - 1, len*.82, w*.72);
        }
      };
      grow(V(.05, th*.96, 0), V(0, 1, 0), 3, .55*k, .36*k);
      for (const [q, d] of tips) put(sword, q, new THREE.Quaternion().setFromUnitVectors(UP, d.clone().add(V(0, .7, 0)).normalize()), [1.05*k, 1.05*k, 1.05*k], base.clone().lerp(C(0x4E8A70), .35).multiplyScalar(R(.85, 1.3)));
    } else if (kind === 'bruyere') { // cinq brins souples, des gerbes qui rosissent au bout
      const n = 5, wd = bark(0x4A2C20, .5), tint = C([0xE8B8CC, 0xF0E2DC, 0xC98BB0][i % 3]);
      for (let b = 0; b < n; b++) {
        const a = b/n*TAU + R(.5), q0 = R(.12, .3), mid = V(Math.cos(a)*q0*2*k, 1.5*k, Math.sin(a)*q0*2*k), top = V(Math.cos(a)*q0*4.2*k, R(2.6, 3.6)*k, Math.sin(a)*q0*4.2*k);
        limb(V(Math.cos(a)*.1, 0, Math.sin(a)*.1), mid, .13*k, wd); limb(mid, top, .09*k, wd);
        for (let j = 0; j < 4; j++) {
          const q = mid.clone().lerp(top, .15 + j*.28), a3 = R(TAU), s = R(1.3, 1.9)*k, t = j < 3 ? .4 : 0;
          put(plume, q, [Math.cos(a3)*t, R(TAU), Math.sin(a3)*t], [s, s, s], base.clone().multiplyScalar(R(.85, 1.25)).lerp(tint, j === 3 ? .42 : .1));
        }
      }
    } else { // fougère arborescente
      const wd = bark(0x2E2018, .6), lean = R(TAU), top = V(Math.cos(lean)*.5*k, 3.5*k, Math.sin(lean)*.5*k), mid = V(Math.cos(lean)*.12*k, 1.8*k, Math.sin(lean)*.12*k);
      limb(V(0, 0, 0), mid, .2*k, wd); limb(mid, top, .16*k, wd);
      for (let ring = 0; ring < 2; ring++) for (let j = 0, n = ring ? 6 : 9; j < n; j++) {
        const s = 2.5*k*(ring ? .8 : 1.1);
        put(frond, top, [ring ? -.55 : -.05 + R(-.1, .1), j/n*TAU + ring*.3 + R(-.1, .1), 0], [s, s, s], base.clone().multiplyScalar(ring ? 1.4 : R(.9, 1.2)));
      }
    }
  });
  const det = lite ? 0 : 1;
  inst(new THREE.CylinderGeometry(.74, 1, 1, lite ? 5 : 7), flat(), wood, true);
  inst(new THREE.IcosahedronGeometry(1, det), leaf('boule', .05, 'position.y+.6'), ball, true);
  inst(S.sword, leaf('epee', .05, 'length(position)'), sword, true);
  inst(S.plume, leaf('gerbe', .09, 'position.y', {}, .8), plume, true);
  inst(S.frond, leaf('palme', .06, 'position.z', {}, .7), frond, true);
  if (lite) return;
  inst(new THREE.IcosahedronGeometry(1, 1), flat(), moss, true);
  inst(new THREE.ConeGeometry(1, 1, 4).translate(0, .5, 0), leaf('lichen', .5, 'position.y', { side: THREE.FrontSide }), lichen);
}
// Un porteur caché (stèle, champ dégagé pour une cinématique) cache son arbre.
function _syncTrees() {
  for (const o of _look.trees) {
    const on = o.visible && o.parent !== null;
    if (o.userData.on === on) continue;
    o.userData.on = on;
    for (const [mesh, i, m] of o.userData.refs) { mesh.setMatrixAt(i, on ? m : ZERO); mesh.instanceMatrix.needsUpdate = true; }
  }
}

// Herbe et fougères aux places de scatterGrass/scatterFerns, dont les maillages restent, vidés.
function _cover(grass, ferns, S) {
  const M = new THREE.Matrix4(), col = C(0), lite = isLite();
  const each = (mesh, f) => { for (let i = 0; i < mesh.count; i++) { if (lite && i % 2) continue; mesh.getMatrixAt(i, M); mesh.getColorAt(i, col); const e = M.elements; if (!onCanal(e[12], e[14])) f(e, i); } };
  const g = [], f = [];
  each(grass, (e, i) => { const h = Math.hypot(e[4], e[5], e[6]); g.push({ m: mtx(e[12], H(e[12], e[14]) + h*.46, e[14], 0, i*2.4 % TAU, 0, 1.25, h, 1.1), c: col.clone() }); });
  _seed = 5;
  each(ferns[0], e => {
    const s = Math.hypot(e[0], e[1], e[2]);
    for (let k = 0; k < 2; k++) f.push({ m: mtx(e[12], H(e[12], e[14]) + .02, e[14], R(-.7, -.25), R(TAU), 0, s*1.7), c: col.clone().multiplyScalar(k ? 1.15 : .95) });
  });
  inst(_bladeGeo(), leaf('brin', .22, 'position.y+.5', {}, 2.5), g);
  inst(S.frond, leaf('fougere', .08, 'position.z', {}, 1.6), f);
  grass.count = 0; ferns.forEach(m => { m.count = 0; });
}

// Fleurs : bleus et violets, en massifs, d'abord le long du sentier.
const HUES = [0x4C63E0, 0x6A4FD6, 0x5E8CF0, 0x8F6BE8, 0x7A55DD, 0xB079E6], GREENS = [0x2A7A20, 0x3A8A28, 0x1A6018];
function _flowers(S, free) {
  const spots = [], canal = _look.canal, bush = [], sword = [], balls = [], spikes = [], stars = [], stems = [], max = isLite() ? 60 : 125;
  _seed = 133;
  for (let i = 0; i < canal.length; i += 11) { const p = canal[i], s = R() < .5 ? R(2.6, 3.6) : R(-1.6, -.8); if (R() < .8) spots.push([p[0] + p[2]*s, p[1] + p[3]*s]); }
  for (let i = 0; i < 900 && spots.length < max; i++) {
    const x = R(-55, 55), z = R(-55, 55);
    if (slope(x, z) < 1.1 && free.npc(x, z, 3.5) && free.tree(x, z, 1.8) && H(x, z) > -22 && Math.abs(H(x, z) - _look.canalY) > 2) spots.push([x, z]);
  }
  _seed = 200;
  spots.forEach(([x, z], i) => {
    const y = H(x, z), c = C(HUES[Math.floor(Math.abs(Math.sin(x*.07) + Math.cos(z*.06))*3 + i % 2) % 6]), kind = Math.floor(i/2) % 3;
    if (kind === 0) { // boules
      const r = R(.65, 1.05);
      for (let k = 0; k < 5; k++) { const a = k/5*TAU; bush.push({ m: mtx(x + Math.cos(a)*r*.55, y + r*.28, z + Math.sin(a)*r*.55, R(3), R(3), 0, r*.62, r*.5, r*.62), c: C(GREENS[k % 3]) }); }
      for (let k = 0; k < 13; k++) {
        const e = Math.acos(1 - (k + .5)/13*.95), a = k*2.4;
        balls.push({ m: mtx(x + Math.cos(a)*Math.sin(e)*r*1.02, y + r*.3 + Math.cos(e)*r*.68, z + Math.sin(a)*Math.sin(e)*r*1.02, R(3), R(3), 0, r*R(.24, .33)), c: c.clone().lerp(C(0xE7DDFF), R(.35)) });
      }
    } else if (kind === 1) { // hampes
      sword.push({ m: mtx(x, y, z, 0, R(TAU), 0, .8), c: C(0x6E9A6A) });
      for (let k = 0; k < 6; k++) { const a = k*2.4, d = .16*Math.sqrt(k)*1.6, h = R(1, 2)*(1 - k*.05); spikes.push({ m: mtx(x + Math.cos(a)*d, y + .1, z + Math.sin(a)*d, Math.sin(a)*.16, R(3), -Math.cos(a)*.16, .52, h, .52), c: c.clone().multiplyScalar(R(.85, 1.15)) }); }
    } else { // ombelles
      sword.push({ m: mtx(x, y, z, 0, R(TAU), 0, .75), c: C(0x3E8A38) });
      for (let k = 0; k < 8; k++) {
        const a = k*2.4, d = .24*Math.sqrt(k), h = R(.75, 1.2), X = x + Math.cos(a)*d, Z = z + Math.sin(a)*d;
        stems.push({ m: mtx(X, y + h/2, Z, 0, 0, 0, .025, h, .025) });
        stars.push({ m: mtx(X, y + h, Z, R(.6), R(3), R(.6), R(.2, .29)), c: c.clone().lerp(C(0xDDE4FF), R(.3)) });
      }
    }
  });
  const ico = new THREE.IcosahedronGeometry(1, isLite() ? 0 : 1);
  inst(ico, flat(), bush);
  inst(S.sword, flat({ side: THREE.DoubleSide }), sword);
  inst(ico, leaf('fl-boule', .03, 'position.y', { shininess: 5 }), balls);
  inst(_spikeGeo(), leaf('fl-hampe', .12, 'position.y', { shininess: 5 }), spikes);
  inst(_starGeo(), leaf('fl-ombelle', .03, 'position.y', { shininess: 5 }), stars);
  inst(new THREE.CylinderGeometry(1, 1, 1, 4), flat({ color: 0x4A8030 }), stems);
}

// ── Sol ───────────────────────────────────────────────────────────────────────
// Les couleurs du niveau : l'herbe adoucie sur les pentes douces, la roche en strates au-delà de ~50°, les berges et le
// fond des mares (uLow).
const _groundMat = () => fx(new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 18, specular: 0x5A6E80 }), 'sol', {
  pre: 'uniform vec3 uLow[3];',
  nor: `{
    vec3 sm = normal, fl = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), wn = inverseTransformDirection(sm, viewMatrix);
    float far = 1. - smoothstep(30., 85., distance(vW, cameraPosition));
    float rk = smoothstep(.665, .6, wn.y + (fbm(vW.xz*.5)-.5)*.16);
    float y = vW.y*1.05 + fbm(vW.xz*.12)*3., i = floor(y), f = fract(y), lay = hash(vec2(i, 3.));
    vec3 rock = mix(vec3(.115,.098,.09)*(.75+.7*hash(vec2(i, 9.))), lay > .86 ? vec3(.24,.085,.045) : vec3(.27,.17,.095), step(.72, lay)*.8);
    float cr = smoothstep(.0, .13, f)*smoothstep(1., .9, f);
    rock *= mix(1., .45+.55*cr, far);
    vec3 gr = diffuseColor.rgb*(1. + (fbm(vW.xz*.16)-.5)*.6 + (noise(vW.xz*vec2(5.5,9.))-.5)*.34*(1.-smoothstep(8., 34., distance(vW, cameraPosition))));
    float mo = smoothstep(.45, .8, wn.y + fbm(vW.xz*.9)*.35);
    diffuseColor.rgb = mix(gr, mix(rock, gr*.7, mo*.55), rk);
    normal = normalize(mix(fl, sm, 1.-rk));
    specularStrength *= mix(1., .12, 1.-rk);
    for (int k = 0; k < 3; k++) if (distance(vW.xz, uLow[k].xz) < 10.) {
      float d = vW.y - uLow[k].y + (noise(vW.xz*2.1)-.5)*.22, m = 1. - smoothstep(.04, .42, d);
      vec2 q = vW.xz*2.6, j = floor(q);
      float pb = smoothstep(.48, .3, length(fract(q)-.5+(vec2(hash(j+3.), hash(j+8.))-.5)*.3));
      vec3 bed = mix(vec3(.10,.085,.055), mix(vec3(.2,.17,.12), vec3(.09,.1,.1), hash(j)), pb);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb*.42, bed, smoothstep(.12, -.05, d)), m);
      specularStrength = mix(specularStrength, .7, m);
    }
  }`,
});

// ── Canal ─────────────────────────────────────────────────────────────────────
// Une courbe de niveau fermée, à l'altitude Y : [x, z, nx, nz], n vers l'aval. null si la courbe ne se referme pas.
function _contour(x, z, Y) {
  const P = [];
  for (let i = 0; i < 60; i++) { const [a, b] = grad(x, z), n = Math.hypot(a, b) || 1, o = clamp((Y - H(x, z))/n, -1, 1); x += a/n*o; z += b/n*o; }
  let away = false, closed = false;
  for (let i = 0; i < 1500 && !closed; i++) {
    const [a, b] = grad(x, z), n = Math.hypot(a, b);
    if (n < .02 || Math.hypot(x, z) > 62) return null;
    const o = clamp((Y - H(x, z))/n, -.3, .3);
    x += a/n*o; z += b/n*o;
    const d = P.length ? Math.hypot(x - P[0][0], z - P[0][1]) : 0;
    if (d > 3) away = true;
    if (away && d < .45) { closed = true; break; }
    P.push([x, z, -a/n, -b/n]);
    x += -b/n*.4; z += a/n*.4;
  }
  if (!closed) return null;
  const n = P.length;
  return P.map((p, i) => {
    let a = 0, b = 0;
    for (let k = -4; k <= 4; k++) { const q = P[(i + k + n) % n]; a += q[2]; b += q[3]; }
    const l = Math.hypot(a, b);
    return [p[0], p[1], a/l, b/l];
  });
}
// Autres paysages (graine tirée au dock) : la première boucle assez longue qui évite tour, stèle et personnages.
function _findCanal(free) {
  for (const Y of [5, 6, 4, 7.5, 3, 9]) {
    let best = null;
    for (let k = 0; k < 14; k++) {
      const a = k*2.4, r = 12 + k*2.6, P = _contour(Math.cos(a)*r, Math.sin(a)*r, Y);
      if (!P || P.length < 220 || P.length > 1100 || best && P.length <= best.length) continue;
      // Hauteur du mur : pas plus haut que celui de la planche, sur une paroi raide il barrait tout le paysage.
      const wall = P.map(p => Y - H(p[0] + p[2]*2.2, p[1] + p[3]*2.2)).sort((a, b) => a - b);
      if (wall[Math.floor(P.length*.8)] > 4.1) continue;
      if (P.every(p => free.npc(p[0] + p[2]*.8, p[1] + p[3]*.8, 2.6))) best = P;
    }
    if (best) return { canal: best, y: Y };
  }
  return { canal: [], y: 999 };
}
// Le point du canal le plus proche, mesuré au milieu de l'ouvrage (s = .8), et l'écart s en travers ; null si on en est loin.
const GRID = 4, _cell = (x, z) => Math.floor(x/GRID)*1000 + Math.floor(z/GRID);
function _across(x, z) {
  const l = _look?.canalGrid?.get(_cell(x, z));
  if (!l) return null;
  let bd = 9, best = null;
  for (const p of l) { const dx = x - p[0] - p[2]*.8, dz = z - p[1] - p[3]*.8, d = dx*dx + dz*dz; if (d < bd) { bd = d; best = p; } }
  return best && (x - best[0])*best[2] + (z - best[1])*best[3];
}
const onCanal = (x, z) => { const s = _across(x, z); return s !== null && s > -.35 && s < 2.2; };
// Hauteur sous les pieds : le relief, ou le sentier du canal. Une rampe d'un demi-pas rejoint le sentier depuis l'aval.
export function walkHeight(h, x, z) {
  if (!_look || _past || Math.abs(h - _look.canalY) > 6) return h;
  const s = _across(x, z);
  if (s === null || s < -.2 || s > 2.5) return h;
  return Math.max(h, mix(_look.canalY + .08, h, clamp((s - 1.85)/.65, 0, 1)));
}
const _at = (p, s, y) => [p[0] + p[2]*s, y, p[1] + p[3]*s];
function _canalMesh() {
  const { canal, canalY: Y } = _look, n = canal.length;
  if (!n) return;
  const stone = [[], []], path = [[], []], wall = [[], []], bed = [[], []], w = _strip();
  const quad = ([P, K], a, b, c, d, hex, s) => { tri(P, a, b, c, a, c, d); const q = C(hex).multiplyScalar(s); for (let i = 0; i < 6; i++) K.push(q.r, q.g, q.b); };
  const way = Math.sign((canal[1][0] - canal[0][0])*-canal[0][3] + (canal[1][1] - canal[0][1])*canal[0][2]) || 1;
  canal.forEach((a, i) => {
    const b = canal[(i + 1) % n], blk = Math.floor(i/3), t = .82 + .36*((Math.sin(blk*91.7)*4375.5) % 1 + 1) % 1*.9, top = Y + .2 + (blk % 5 === 0 ? .03 : 0);
    for (const [s0, s1] of [[-.2, .06], [.6, .8]]) {
      quad(stone, _at(a, s0, top), _at(b, s0, top), _at(b, s1, top), _at(a, s1, top), 0x8B877C, t*.8);
      quad(stone, _at(a, s1, top), _at(b, s1, top), _at(b, s1, Y - .3), _at(a, s1, Y - .3), 0x8B877C, t*.6);
      if (s0 > 0) quad(stone, _at(a, s0, Y - .3), _at(b, s0, Y - .3), _at(b, s0, top), _at(a, s0, top), 0x8B877C, t*.5);
    }
    quad(path, _at(a, .8, Y + .06), _at(b, .8, Y + .06), _at(b, 1.8, Y + .06), _at(a, 1.8, Y + .06), i % 7 < 1 ? 0x7E7356 : 0x6E6448, t*.95);
    const ha = H(a[0] + a[2]*2.2, a[1] + a[3]*2.2) - .4, hb = H(b[0] + b[2]*2.2, b[1] + b[3]*2.2) - .4;
    quad(wall, _at(a, 1.8, Y + .06), _at(b, 1.8, Y + .06), _at(b, 2, Math.min(hb, Y - .3)), _at(a, 2, Math.min(ha, Y - .3)), blk % 4 ? 0x6B675E : 0x5C6B42, t);
    quad(bed, _at(a, .04, Y - .14), _at(b, .04, Y - .14), _at(b, .62, Y - .14), _at(a, .62, Y - .14), [0x5E6A4A, 0x6F6A58, 0x556044, 0x7C7460][Math.floor(Math.abs(Math.sin(Math.floor(i/2)*12.9)*43758)) % 4], 1);
    const pt = (q, j, s) => ({ p: _at(q, s ? .6 : .06, Y + .07), n: [0, 1, 0], u: [s, j*.4/1.1], f: [-q[3]*way, 0, q[2]*way], k: [.04, .27] });
    const A = pt(a, i, 0), B = pt(b, i + 1, 0), E = pt(b, i + 1, 1), F = pt(a, i, 1);
    _pose(w, A, B, E, A, E, F);
  });
  for (const l of [stone, path, wall, bed]) {
    const m = new THREE.Mesh(soup(...l), flat({ vertexColors: true, side: THREE.DoubleSide }));
    m.receiveShadow = true; m.castShadow = l === wall;
    add(m);
  }
  add(new THREE.Mesh(_waterGeo(w), _canalMat()), -.2).receiveShadow = true;
}

// ── Eau ───────────────────────────────────────────────────────────────────────
// Le fond se voit, le relief et le ciel s'y reflètent, l'écume vient là où ça tombe. body remplit : N, b (pente des
// vaguelettes), dp (profondeur), foam, wa (bord), clair (lumière au fond). rays : pas du reflet du relief.
// Attributs : aF = sens du courant, aK = [pente, demi-largeur], uv.y = temps de parcours en secondes.
const _strip = () => ({ P: [], N: [], uv: [], F: [], K: [] });
const _pose = (d, ...vs) => { for (const v of vs) { d.P.push(...v.p); d.N.push(...v.n); d.uv.push(...v.u); d.F.push(...v.f); d.K.push(...v.k); } };
const _waterGeo = d => { const g = soup(d.P, null, d.N); attr(g, 'uv', d.uv, 2); attr(g, 'aF', d.F, 3); attr(g, 'aK', d.K, 2); return g; };
const WATER = `
uniform vec3 uSd, uSc, uMd, uMc, uAc, uHaze, uRim; uniform float uVeil, uSink; ${RELIEF}
vec3 relief(vec3 o, vec3 r, float n) {
  vec3 sky = mix(uRim, uSky, smoothstep(0., .7, r.y));
  if (n < 1.) return mix(vec3(.085,.15,.035)*(uAc+uSc*.4), sky, smoothstep(.15, .6, r.y));
  float t = .5, hit = 0.; vec3 p = o;
  for (int i = 0; i < 14; i++) { if (float(i) >= n) break; p = o+r*t; float d = p.y-h3(p.xz); if (d < 0.) { hit = 1.; break; } t += max(.45, d*.6); if (t > 80.) break; }
  if (hit < .5) return sky;
  vec2 e = vec2(.6, 0.);
  vec3 m = normalize(vec3(h3(p.xz-e.xy)-h3(p.xz+e.xy), 1.2, h3(p.xz-e.yx)-h3(p.xz+e.yx))), k = mix(vec3(.13,.1,.075), vec3(.09,.17,.04), smoothstep(.5, .7, m.y));
  return mix(k*(uAc+uSc*max(0., dot(m, uSd))+uMc*max(0., dot(m, uMd))), uHaze, smoothstep(8., 80., t)*(.25+.5*uVeil));
}`;
function _water(key, body, rays = 0, pre = '') {
  return fx(new THREE.MeshPhongMaterial({
    color: 0xFFFFFF, transparent: true, depthWrite: false, shininess: 170, specular: 0x9FB4BC, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
  }), 'eau-' + key, {
    vpre: 'attribute vec3 aF; attribute vec2 aK; varying vec3 vF, vN; varying vec2 vS, vK;', vtx: 'vS = uv; vF = aF; vK = aK; vN = normal;',
    pre: `varying vec3 vF, vN; varying vec2 vS, vK; ${WATER} ${pre}`,
    nor: `{
      vec3 V = normalize(cameraPosition-vW), N = normalize(vN), b = vec3(0.); float dp = 0., foam = 0., wa = 1., clair = 0.;
      ${body}
      N = normalize(N-b);
      float c = max(dot(N, V), .04), F = clamp(.05+.95*pow(1.-c, 3.2), 0., .92);
      vec3 R = reflect(-V, N); R.y = abs(R.y)+.02;
      vec3 re = relief(vW, normalize(R), ${rays}.), body = mix(vec3(.10,.42,.34), vec3(.02,.2,.23), smoothstep(0., 1.2, dp));
      vec3 li = uAc+uSc*.6+uMc*.6, white = vec3(.84,.92,.93);
      float ab = 1.-exp(-dp*2.1), a = 1.-(1.-ab)*(1.-F); foam = clamp(foam, 0., 1.);
      diffuseColor.rgb = mix(body*ab*(1.-F)/a, white, foam);
      totalEmissiveRadiance += (re*F/a+clair*li*vec3(.42,.75,.55)*(1.-F))*(1.-foam)+foam*white*li*.1;
      diffuseColor.a = mix(max(a, clair*.6), 1., foam*.94)*wa;
      specularStrength = 1.-foam;
      normal = normalize((viewMatrix*vec4(mix(N, normalize(vN), foam*.7), 0.)).xyz);
    }`,
  });
}
// Le motif avance avec le temps de parcours : il s'étire tout seul dans les pentes.
const FLOW = `
  float x = vS.x*2.-1., hw = vK.y, st = smoothstep(.45, 1.7, vK.x), v = vS.y-uT, X = x*hw, sp = 1.+2.4*vK.x;
  #define HV(a, c) (noise(vec2((a)*4.2, (c)*2.3))*.6+noise(vec2((a)*9.5+4., (c)*4.4))*.4)
  float h = HV(X, v); vec3 sd = normalize(cross(vF, N));
  b = (sd*(HV(X+.05, v)-HV(X-.05, v))*.75+vF*(HV(X, v+.05)-HV(X, v-.05))/sp*.9)*mix(.55, 1., st);`;
const _streamMat = () => _water('ruisseau', `${FLOW}
  float e0 = abs(x)/mix(.7, 1., uRain)+(noise(vec2(vS.y*2.6+x*.4, x>0.?1.5:7.5))-.5)*.42;
  wa = (1.-smoothstep(.8, .98, e0))*(1.-smoothstep(60., 70., length(vW.xz))*uSink);
  dp = max(0., 1.-e0*e0)*mix(.5, .2, st);
  float wx = X+(noise(vec2(v*1.1, 3.))-.5)*.5+(noise(vec2(X*3., v*2.2+5.))-.5)*.3;
  float th = noise(vec2(wx*5.5, v*1.9))*.5+noise(vec2(wx*12., v*3.4+2.))*.3+noise(vec2(wx*24., v*7.))*.2;
  foam = smoothstep(mix(.66, .30, st), mix(.80, .60, st), th+(noise(vec2(v*.55, 9.))-.5)*.22)*mix(.8, .92, st);
  foam = max(foam, smoothstep(.72, .9, e0*.6+noise(vec2(X*7., vS.y*2.4-uT*.5))*.5)*.6);`);
const _canalMat = () => _water('canal', `${FLOW}
  dp = .34; b *= .8;
  float bo = smoothstep(.62, 1., abs(x)+(noise(vec2(x>0.?2.:8., v*2.4))-.5)*.5);
  foam = bo*smoothstep(.42, .62, noise(vec2(X*9., v*2.8)))*.75+smoothstep(.74, .86, noise(vec2(X*9., v*1.1))*.6+h*.4)*.35;
  float n1 = noise(vec2(X*5., vS.y*1.6)+uT*.3), n2 = noise(vec2(X*5.+9., vS.y*1.6)-uT*.25);
  clair = smoothstep(.09, 0., abs(n1-n2))*.32;`);
const _pondMat = () => _water('mare', `N = vec3(0., 1., 0.); vec2 p = vW.xz; dp = vW.y-h3(p); wa = smoothstep(0., .05, dp);
  #define HM(q) (noise((q)*1.25+vec2(uT*.35, uT*.2))*.55+noise((q)*2.9-vec2(uT*.4, -uT*.3))*.28)
  b = vec3(HM(p+vec2(.08, 0.))-HM(p-vec2(.08, 0.)), 0., HM(p+vec2(0., .08))-HM(p-vec2(0., .08)))*.42;
  for (int k = 0; k < IN; k++) { // remous à l'arrivée des ruisseaux
    vec2 d = p-uIn[k]; float r = length(d);
    b.xz += d/(r+.01)*cos(r*6.5-uT*6.)*.2*exp(-r*.85)*(.4+.6*uRain);
    foam = max(foam, smoothstep(.5, .72, noise(d*3.2+vec2(uT*1.1, -uT*.8))*.55+(1.2-r)*.55)*step(r, 2.4));
  }
  for (int k = 0; k < 3; k++) { // ronds de pluie
    vec2 q = p*1.15+float(k)*3.7, i = floor(q), f = fract(q)-.5;
    float t = fract(uT*.8+hash(i+float(k))*7.); f -= (vec2(hash(i+2.), hash(i+5.))-.5)*.35;
    float r = length(f), z = r-t*.4;
    b.xz += f/(r+.01)*sin(z*46.)*smoothstep(.07, 0., abs(z))*(1.-t)*.6*uRain;
  }
  float on = dp+(noise(p*1.6+uT*.12)-.5)*.09, l1 = .075+.035*sin(uT*.9+p.x*.6);
  foam = max(foam, (1.-smoothstep(.015, .05, abs(on-l1)))*.5*smoothstep(.3, .6, noise(p*2.4-uT*.1)));
  float n1 = noise(p*1.25+uT*.22), n2 = noise(p*1.25+9.-uT*.19), n3 = noise(p*2.1-uT*.2), n4 = noise(p*2.1+5.+uT*.16);
  clair = (pow(max(0., 1.-abs(n1-n2)*3.), 4.)+pow(max(0., 1.-abs(n3-n4)*3.), 4.)*.6)*.2*exp(-dp*1.1)*smoothstep(0., .2, dp);`,
  isLite() ? 0 : 14, 'uniform vec2 uIn[IN];');

// Mares : les creux du relief, [x, z, altitude de l'eau]. Autres paysages : cherchés, et l'eau baissée tant qu'elle
// déborderait du disque de 9 u qui la dessine.
function _findPonds(free) {
  const low = [];
  for (let x0 = -48; x0 <= 48; x0 += 6) for (let z0 = -48; z0 <= 48; z0 += 6) {
    let x = x0, z = z0;
    for (let i = 0; i < 70; i++) { const [a, b] = grad(x, z), n = Math.hypot(a, b); if (n < .02) break; const s = Math.min(.5, n); x -= a/n*s; z -= b/n*s; }
    if (Math.hypot(x, z) < 50 && !low.some(l => Math.hypot(l[0] - x, l[1] - z) < 14)) low.push([x, z, H(x, z)]);
  }
  const out = [];
  for (const [x, z, h] of low.sort((a, b) => a[2] - b[2])) {
    let edge = Infinity;
    for (let k = 0; k < 32; k++) edge = Math.min(edge, H(x + Math.cos(k/32*TAU)*8.6, z + Math.sin(k/32*TAU)*8.6));
    const d = Math.min(1.2, edge - h - .3);
    if (d > .5 && free.npc(x, z, 5) && out.length < 3) out.push([x, z, h + d]);
  }
  return out;
}

// Ruisseaux : la vraie ligne de plus grande pente, depuis les hauteurs et depuis le canal.
function _streamLines(free, spawn) {
  const { canal, canalY, ponds } = _look, key = (x, z) => Math.round(x/1.3) + ',' + Math.round(z/1.3), starts = [], seen = new Set(), out = [];
  _seed = 41;
  if (canal.length) for (let i = 0; i < 12; i++) { const p = canal[Math.floor((i + .5)/12*canal.length)]; starts.push([p[0] + p[2]*1.9, p[1] + p[3]*1.9, 1]); }
  for (let i = 0; i < 400 && starts.length < (isLite() ? 22 : 34); i++) {
    const x = R(-52, 52), z = R(-52, 52), h = H(x, z);
    if (h > 0 && h < 22 && free.npc(x, z, 5) && Math.hypot(x - spawn.x, z - spawn.z) > 12 && Math.abs(h - canalY) > 1.5) starts.push([x, z, 0]);
  }
  for (const [x0, z0, big] of starts) {
    let x = x0, z = z0, vx = 0, vz = 0;
    const L = [];
    for (let i = 0; i < 320; i++) {
      const [a, b] = grad(x, z), n = Math.hypot(a, b);
      if (n < .05 || Math.hypot(x, z) > 74 || ponds.some(l => Math.hypot(l[0] - x, l[1] - z) < 9 && H(x, z) < l[2] - .15)) break;
      const me = .85*Math.sin(i*.21 + x0) + .5*Math.sin(i*.47 + z0); // méandres
      vx = vx*.7 + (-a/n - b/n*me)*.3; vz = vz*.7 + (-b/n + a/n*me)*.3;
      const m = Math.hypot(vx, vz);
      L.push([x, z, -vz/m, vx/m]);
      if (L.length > 6 && seen.has(key(x, z))) break;
      x += vx/m*.42; z += vz/m*.42;
    }
    if (L.length < 12) continue;
    L.forEach(p => seen.add(key(p[0], p[1])));
    out.push({ L, big });
  }
  return out;
}
function _streams(free, spawn) {
  const { ponds } = _look, w = _strip(), bP = [], bU = [], stones = [], spray = [], inlets = [], lite = isLite();
  const lines = _streamLines(free, spawn);
  _seed = 517;
  for (const { L, big } of lines) {
    const n = L.length, S = L.map(p => slope(p[0], p[1])), st = S.map((_, i) => { let a = 0, c = 0; for (let k = -3; k <= 3; k++) if (S[i + k] !== undefined) { a += S[i + k]; c++; } return a/c; });
    let t = R(50);
    const T = [t], hw = [];
    for (let i = 0; i < n; i++) {
      const k = ss(st[i], .45, 1.7);
      hw.push(((big ? .46 : .34) + .4*i/n)*mix(1.25, .85, k)*(1 + .22*Math.sin(i*.37 + n)*(1 - k))*Math.min(1, .35 + i*.12));
      if (i) { const p = L[i - 1], q = L[i]; T.push(t += Math.hypot(q[0] - p[0], q[1] - p[1], H(q[0], q[1]) - H(p[0], p[1]))/(1 + 2.4*st[i])); }
    }
    const rows = L.map((p, i) => {
      const q = L[Math.min(n - 1, i + 1)], o = L[Math.max(0, i - 1)], f = V(q[0] - o[0], H(q[0], q[1]) - H(o[0], o[1]), q[1] - o[1]).normalize().toArray();
      const [a, b] = grad(p[0], p[1]), N = V(-a, 1, -b).normalize().toArray();
      return [0, .25, .5, .75, 1].map(u => { const s = (u*2 - 1)*hw[i], X = p[0] + p[2]*s, Z = p[1] + p[3]*s; return { p: [X, meshH(X, Z) + .07 + .05*(1 - (u*2 - 1)**2), Z], n: N, u: [u, T[i]], f, k: [st[i], hw[i]] }; });
    });
    const bank = L.map((p, i) => [-1, -.33, .33, 1].map(s => { const k = s*(hw[i] + .5), X = p[0] + p[2]*k, Z = p[1] + p[3]*k; return [X, meshH(X, Z) + .045, Z]; }));
    for (let i = 0; i < n - 1; i++) {
      for (let q = 0; q < 4; q++) { const a = rows[i][q], b = rows[i][q+1], c = rows[i+1][q+1], e = rows[i+1][q]; _pose(w, a, b, c, a, c, e); }
      for (let q = 0; q < 3; q++) { const u = q/3, v = u + 1/3; tri(bP, bank[i][q], bank[i][q+1], bank[i+1][q+1], bank[i][q], bank[i+1][q+1], bank[i+1][q]); bU.push(u, 0, v, 0, v, 0, u, 0, v, 0, u, 0); }
      if (st[i] < 1.05 && R() < .34 && stones.length < 420) {
        const s = (R() < .5 ? -1 : 1)*(hw[i] + R(-.05, .3)), X = L[i][0] + L[i][2]*s, Z = L[i][1] + L[i][3]*s;
        stones.push([X, meshH(X, Z), Z, R(.09, .24)*(R() < .12 ? 1.8 : 1)]);
      }
      if (i > 6 && st[i - 5] > 1.5 && st[i] < .95 && spray.length < 26 && !spray.some(b => Math.hypot(b[0] - L[i][0], b[2] - L[i][1]) < 3)) spray.push([L[i][0], H(L[i][0], L[i][1]) + .2, L[i][1], .9]);
    }
    const z = L.at(-1);
    for (const l of ponds) if (Math.hypot(l[0] - z[0], l[1] - z[1]) < 9.2 && H(z[0], z[1]) < l[2] + .3) { inlets.push(new THREE.Vector2(z[0], z[1])); spray.push([z[0], l[2] + .15, z[1], 1.15]); }
  }
  for (const l of ponds) for (let i = 0; i < 46; i++) { // galets sur la rive
    const a = i/46*TAU + R(-.06, .06);
    for (let r = .6; r < 9; r += .12) {
      const X = l[0] + Math.cos(a)*r, Z = l[1] + Math.sin(a)*r;
      if (H(X, Z) <= l[2] - .04) continue;
      if (R() < .62 && free.npc(X, Z, 1.8)) stones.push([X, H(X, Z), Z, R(.12, .34)*(R() < .15 ? 1.7 : 1)]);
      break;
    }
  }
  inst(new THREE.IcosahedronGeometry(1, lite ? 0 : 1), flat({ shininess: 70, specular: 0x5F6A70 }), stones.map(q => ({
    m: mtx(q[0], q[1] + q[3]*.18, q[2], R(-.3, .3), R(6), R(-.3, .3), q[3]*R(.9, 1.45), q[3]*R(.5, .75), q[3]*R(.9, 1.3)),
    c: C([0x5B5650, 0x6E655B, 0x47474A, 0x7F7263][Math.floor(R(4))]).multiplyScalar(R(.8, 1.15)) })), true);

  // Berge mouillée, plus large que le ruisseau.
  if (lines.length) {
    const g = soup(bP); attr(g, 'uv', bU, 2);
    add(new THREE.Mesh(g, fx(new THREE.MeshPhongMaterial({ color: 0x3A3A22, transparent: true, depthWrite: false, shininess: 60, specular: 0x56646C, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 }), 'berge', { vpre: 'varying vec2 vS;', vtx: 'vS = uv;', pre: 'varying vec2 vS;',
      nor: 'diffuseColor.a = (1.-smoothstep(.45, 1., abs(vS.x*2.-1.)+(noise(vW.xz*2.2)-.5)*.5))*mix(.3, .5, uRain);' })), -.3).receiveShadow = true;
    add(new THREE.Mesh(_waterGeo(w), _streamMat()), -.2).receiveShadow = true;
  }
  if (!inlets.length) inlets.push(new THREE.Vector2(999, 999));
  U.uIn.value = inlets;
  U.uLow.value.forEach((v, i) => ponds[i] ? v.set(ponds[i][0], ponds[i][2], ponds[i][1]) : v.set(999, -999, 999));
  if (ponds.length) {
    const mat = _pondMat(), g = new THREE.CircleGeometry(9, 48).rotateX(-Math.PI/2), k = g.attributes.position.count;
    mat.defines = { ...mat.defines, IN: inlets.length };
    attr(g, 'aF', new Float32Array(k*3), 3); attr(g, 'aK', new Float32Array(k*2), 2);
    for (const l of ponds) { const o = add(new THREE.Mesh(g, mat), -.25); o.position.set(l[0], l[2], l[1]); o.receiveShadow = true; }
  }
  if (spray.length) add(_spray(spray, lite ? 3 : 6), -.1);
}
// Embruns : bouffées molles qui montent et se défont, tournées vers la caméra. list : [x, y, z, taille].
function _spray(list, n) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), o = [], s = [];
  g.index = q.index; g.setAttribute('position', q.attributes.position);
  for (const e of list) for (let i = 0; i < n; i++) { o.push(e[0], e[1], e[2]); s.push(e[3]*1.5, (i + .15)/n*.9 + .08, 1.6/Math.sqrt(e[3])); }
  g.setAttribute('o', new THREE.InstancedBufferAttribute(new Float32Array(o), 3));
  g.setAttribute('s', new THREE.InstancedBufferAttribute(new Float32Array(s), 3));
  g.instanceCount = o.length/3;
  return new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: U,
    vertexShader: `attribute vec3 o, s; uniform float uT; varying vec2 q; varying float k, al;
      void main() {
        q = position.xy;
        float t = fract(uT*s.z*.22+o.x*3.7+o.z*1.3+s.y*9.); k = s.y*20.+floor(uT*s.z*.22); al = smoothstep(0., .2, t)*(1.-t)*fract(s.y);
        vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 c = o+vec3(sin(s.y*41.)*s.x*.5, t*s.x*1.1, cos(s.y*37.)*s.x*.5);
        gl_Position = projectionMatrix*viewMatrix*vec4(c+(r*q.x+u*q.y)*s.x*(.5+t*.9), 1.);
      }`,
    fragmentShader: `varying vec2 q; varying float k, al; uniform float uRain; uniform vec3 uCas; ${NOISE}
      void main() { float r = length(q)*2.; gl_FragColor = vec4(uCas, smoothstep(1., .1, r+(noise(q*5.+k)-.5)*.6)*al*(.55+.45*uRain)*.62); ${SRGB} }`,
  }));
}

// ── Horizon ───────────────────────────────────────────────────────────────────
// Pied de l'horizon qui se fond dans la mer de nuages : sans ça, chaque nappe le tranche d'un trait net.
const FOOT = 'mix(uCloud*.88, uRim, smoothstep(110., 480., length(vW.xz))*.9)';
function _rings(rings) {
  for (const m of rings) {
    const M = m.material;
    M.onBeforeCompile = s => {
      for (const k of ['uCloud', 'uRim', 'uTop', 'uSink']) s.uniforms[k] = U[k];
      s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
      s.fragmentShader = 'varying vec3 vW; uniform vec3 uCloud, uRim; uniform float uTop, uSink;\n' + s.fragmentShader.replace('#include <fog_fragment>', `#include <fog_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(${FOOT}, 1.)).rgb, uSink*smoothstep(uTop+5., uTop-2., vW.y));`);
    };
    M.customProgramCacheKey = () => 'mont-anneau';
    // Les anneaux s'arrêtent à −18 : depuis les hauteurs, on voyait le ciel dessous.
    const p = m.geometry.attributes.position, r = Math.hypot(p.getX(0), p.getZ(0));
    add(new THREE.Mesh(new THREE.CylinderGeometry(r, r + 6, 70, 90, 1, true).translate(0, -52.9, 0), M)).userData.shared = true;
  }
}
// Aiguilles volcaniques derrière les anneaux, dans leurs verts. Le couchant (vers −z) reste dégagé.
function _peaks() {
  const P = [], K = [], greens = [C(0x3A5228), C(0x2A3E18)];
  _seed = 300 + 'aiguille'.length;
  const face = (a, b, c, gi) => {
    const n = V(...b).sub(V(...a)).cross(V(...c).sub(V(...a))).normalize(), y = (a[1] + b[1] + c[1])/3, band = Math.abs(Math.sin(Math.floor(y/3.2)*12.9));
    const k = Math.abs(n.y) < .5 ? C(0x5A4A3E).multiplyScalar(.6 + band*.6).lerp(greens[gi], .3) : greens[gi].clone().multiplyScalar(1.1 + band*.3);
    tri(P, a, b, c);
    for (let i = 0; i < 3; i++) K.push(k.r, k.g, k.b);
  };
  const needle = (cx, cz, r, h, gi, tw) => {
    const n = 7, m = 5, ph = R(TAU);
    const pt = (i, j) => {
      const v = j/m, a = (i % n)/n*TAU + v*tw, q = r*mix(1, .1, Math.pow(v, .75))*(1 + .2*Math.sin(i % n*2.7 + ph + j*1.3));
      return [cx + Math.cos(a)*q + Math.sin(ph + v*3)*r*.12*v, -40 + (h + 40)*v*(1 + (j === m ? .032*Math.sin(i % n*1.9 + ph) : 0)), cz + Math.sin(a)*q];
    };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = pt(i, j), b = pt(i+1, j), c = pt(i+1, j+1), d = pt(i, j+1); face(a, c, b, gi); face(a, d, c, gi); }
    for (let i = 0; i < n; i++) face(pt(i, m), [cx, h*1.04, cz], pt(i+1, m), gi);
  };
  for (let i = 0; i < 17; i++) {
    const far = i % 2, a = i/17*TAU + R(-.08, .08), rr = far ? R(225, 275) : R(172, 198), low = Math.min(1, .3 + Math.abs(Math.sin((a - 4.6)/2))*1.15);
    const h = (far ? R(70, 112) : R(42, 66))*low, ca = Math.cos(a), sa = Math.sin(a), main = R() < .5 ? 1 : 2;
    for (let k = 0; k < 5; k++) {
      const o = (k - 2)*R(15, 21), q = R(-12, 12), c = k === main;
      needle(ca*(rr + q) - sa*o, sa*(rr + q) + ca*o, c ? R(34, 42) : R(20, 32), h*(c ? 1.05 : R(.3, .78)), far ? 0 : 1, R(-.7, .7));
    }
  }
  const N = [];
  for (let i = 0; i < P.length; i += 9) {
    const A = V(P[i], P[i+1], P[i+2]), n = V(P[i+3], P[i+4], P[i+5]).sub(A).cross(V(P[i+6], P[i+7], P[i+8]).sub(A)).normalize();
    if (n.dot(V(A.x, 0, A.z)) > 0 && Math.abs(n.y) < .6 || n.y < -.6) n.multiplyScalar(-1);
    for (let k = 0; k < 3; k++) N.push(n.x, n.y, n.z);
  }
  return add(new THREE.Mesh(soup(P, K, N), new THREE.ShaderMaterial({
    side: THREE.DoubleSide, vertexColors: true, uniforms: U,
    vertexShader: 'varying vec3 vC, vN, vW; void main() { vC = color; vN = normal; vW = position; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.); }',
    fragmentShader: `varying vec3 vC, vN, vW; uniform vec3 uSd, uSc, uMd, uMc, uAc, uHaze, uCloud, uRim; uniform float uVeil, uFoot, uTop;
      void main() {
        vec3 n = normalize(vN), c = vC*(uAc+uSc*max(0., dot(n, uSd))+uMc*max(0., dot(n, uMd))); float d = distance(vW, cameraPosition);
        c = mix(c, uHaze, mix(smoothstep(60., 420., d)*.8, 1., uVeil*smoothstep(40., 300., d)));
        c = mix(c, ${FOOT}, uFoot*smoothstep(uTop+11., uTop-2., vW.y));
        gl_FragColor = vec4(c, 1.); ${SRGB}
      }`,
  })));
}
// Cascades : on vise les aiguilles depuis le centre ; l'eau tombe à l'aplomb de la paroi trouvée, en deux ou trois filets,
// et finit en embruns. L'horizon ne dépend pas de la graine : la recherche (des milliers de rayons) ne se fait qu'une fois.
let _walls = null;
function _findWalls(peaks, rings) {
  const ray = new THREE.Raycaster(), found = [], out = [], cast = (a, y, l) => { ray.set(V(0, y, 0), V(Math.cos(a), 0, Math.sin(a))); return ray.intersectObjects(l, false)[0]?.distance; };
  ray.far = 400;
  for (let i = 0; i < 90; i++) {
    const a = i/90*TAU + .02;
    let run = [], best = [];
    for (let y = 78; y >= -10; y -= 2) {
      const d = cast(a, y, rings) === undefined ? cast(a, y, [peaks]) : undefined;
      if (d !== undefined && (!run.length || Math.abs(d - run.at(-1)[0]) < 9)) run.push([d, y]);
      else { if (run.length > best.length) best = run; run = d !== undefined ? [[d, y]] : []; }
    }
    if (run.length > best.length) best = run;
    if (best.length > 6) found.push([a, best.slice(1)]);
  }
  for (const f of found.sort((a, b) => b[1].length - a[1].length)) if (out.length < 7 && out.every(k => Math.abs(Math.sin((k[0] - f[0])/2)) > .2)) out.push(f);
  for (const [a, r] of out) while (r.at(-1)[1] > -12) { const y = r.at(-1)[1] - 2; r.push([Math.min(r.at(-1)[0], cast(a, y, [peaks]) ?? Infinity), y]); }
  return out;
}
function _falls(peaks, rings) {
  _walls ??= _findWalls(peaks, rings);
  const P = [], uv = [], K = [], foot = [];
  _seed = 91;
  for (const [a, r0] of _walls) {
    const r = r0.slice(Math.floor(r0.length*R(.02, .1))), n = r.length;
    let m = Infinity;
    const dist = r.map(q => m = Math.min(m, q[0] - .9)), w0 = dist[0]*R(.0085, .0135); // jamais vers l'intérieur de la paroi
    const strand = (off, w, i0, sd) => {
      const at = (i, s) => { const j = i - i0, e = off + s*w*(.55 + .9*j/n); return [[Math.cos(a)*dist[i] - Math.sin(a)*e, r[i][1], Math.sin(a)*dist[i] + Math.cos(a)*e], [(s + 1)/2, Math.sqrt(j*2 + .4)*1.5], [sd, j/(n - 1 - i0)]]; };
      for (let i = i0; i < n - 1; i++) { const A = at(i, -1), B = at(i, 1), E = at(i+1, 1), F = at(i+1, -1); for (const v of [A, B, E, A, E, F]) { P.push(...v[0]); uv.push(...v[1]); K.push(...v[2]); } }
    };
    strand(0, w0, 0, R(9));
    strand(-w0*R(1.5, 2.2), w0*.42, Math.floor(n*R(.12, .3)), R(9));
    if (R() < .7) strand(w0*R(1.5, 2.3), w0*.32, Math.floor(n*R(.25, .5)), R(9));
    const d = dist[n - 1] - 2;
    foot.push([Math.cos(a)*d, Math.max(-2, r[n-1][1] + 6), Math.sin(a)*d, w0*4.5]);
  }
  if (!P.length) return;
  const g = soup(P); attr(g, 'uv', uv, 2); attr(g, 'aK', K, 2);
  add(new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: U,
    vertexShader: 'attribute vec2 aK; varying vec2 u, k; void main() { u = uv; k = aK; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.); }',
    fragmentShader: `varying vec2 u, k; uniform float uT, uRain; uniform vec3 uCas, uHaze; ${NOISE}
      void main() {
        float x = u.x*2.-1., v = u.y-uT*.85, s = k.x, bas = k.y;
        x += (noise(vec2(v*.5, s))-.5)*.35;
        float th = noise(vec2(x*2.6+s*7., v*.45))*.5+noise(vec2(x*6.+s*3., v*.9+3.))*.32+noise(vec2(x*13., v*1.9))*.18;
        float env = 1.-smoothstep(.35, 1., abs(x)+(noise(vec2(u.y*1.5, s+(x>0.?4.:0.)))-.5)*.45);
        float a = env*mix(smoothstep(-.1, .45, th+.3*(1.-bas)), smoothstep(.12, .7, th), bas);
        gl_FragColor = vec4(mix(uHaze*.9, uCas*1.12, smoothstep(.25, .7, th)), a*smoothstep(0., .05, bas)*(1.-smoothstep(.8, 1., bas))*(.72+.2*uRain)); ${SRGB}
      }`,
  })), -1);
  add(_spray(foot, 7), -.95);
}

// Mer de nuages, sous la pluie seulement : des nappes empilées, au-delà du bord de l'île (celle de la brume, elle,
// suit la caméra : _buildMistSea, mountains.js).
const SEA_Y = 1, SEA_BELOW = 9, SEA_ABOVE = 5;
function _sea() {
  const n = isLite() ? 6 : 12, geo = new THREE.RingGeometry(50, 520, 64, 6).rotateX(-Math.PI/2), g = new THREE.Group();
  const u = { uT: U.uT, uP: U.uP, uA: U.uA, uAl: { value: 0 }, uCol: { value: C(0) }, uSun: { value: C(0) }, uFog: { value: C(0) }, uCam: { value: V(0, 0, 0) } };
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...u, uLayer: { value: i/(n - 1) } },
      vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform float uT, uAl, uLayer; uniform vec3 uCol, uSun, uFog, uCam; varying vec3 vW; ${NOISE} ${RELIEF}
        void main() {
          vec2 p = vW.xz; float r = length(p);
          float n = smoothstep(.22, .78, fbm(p*.028+vec2(uT*.012, uT*.007))*.7+fbm(p*.07-vec2(uT*.02, -uT*.01))*.3), top = .22+n*.95;
          float a = (1.-smoothstep(top-.25, top, uLayer))*mix(.5, .3, uLayer)*smoothstep(0., 2.5, vW.y-h3(p))*smoothstep(2., 9., distance(vW, uCam));
          vec3 col = uCol*(.74+.26*uLayer)*(.88+.22*n)+uSun*uLayer*n*1.2;
          a *= smoothstep(58., 86., r+(n-.5)*14.);
          a = mix(a, uLayer < .01 ? 1. : a, smoothstep(80., 120., r)); // au loin, la nappe du dessous est pleine
          col = mix(col, uFog, smoothstep(110., 480., r)*.9);
          gl_FragColor = vec4(col, a*(1.-smoothstep(430., 515., r)*.6)*uAl); ${SRGB}
        }`,
    }));
    m.position.y = SEA_Y - SEA_BELOW + (SEA_BELOW + SEA_ABOVE)*i/(n - 1);
    m.frustumCulled = false;
    g.add(m);
  }
  g.visible = false;
  _look.group.add(g);
  return { g, u };
}

// Lambeaux de brume accrochés aux arbres, effacés au contact du sol.
function _wisps(trees) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2), O = [], S = [], u = { ...U, uCol: { value: C(0) }, uAl: { value: .4 } };
  g.index = q.index; g.setAttribute('position', q.attributes.position);
  _seed = 17;
  trees.forEach((t, i) => { if (i % 5 > (isLite() ? 0 : 2)) return; const p = t.position; O.push(p.x + R(-3, 3), p.y + R(1, t.userData.tree.h*.8), p.z + R(-3, 3)); S.push(R(4.5, 9), R(1.3, 2.7), R(100)); });
  for (let i = 0; i < 22; i++) { const x = R(-55, 55), z = R(-55, 55); O.push(x, H(x, z) + R(1, 3), z); S.push(R(6, 12), R(1.5, 3), R(100)); }
  g.setAttribute('o', new THREE.InstancedBufferAttribute(new Float32Array(O), 3));
  g.setAttribute('s', new THREE.InstancedBufferAttribute(new Float32Array(S), 3));
  g.instanceCount = O.length/3;
  add(new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: u,
    vertexShader: `attribute vec3 o, s; uniform float uT; varying vec2 q; varying float k; varying vec3 vW;
      void main() {
        q = position.xy; k = s.z;
        vec3 c = o+vec3(sin(uT*.09+s.z)*3., sin(uT*.13+s.z)*.4, cos(uT*.07+s.z)*3.), r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vW = c+r*q.x*s.x+vec3(0., 1., 0.)*q.y*s.y; gl_Position = projectionMatrix*viewMatrix*vec4(vW, 1.);
      }`,
    fragmentShader: `varying vec2 q; varying float k; varying vec3 vW; uniform float uT, uAl; uniform vec3 uCol; ${NOISE} ${RELIEF}
      void main() {
        float a = smoothstep(.28, .72, fbm(q*vec2(1.6, 1.1)+vec2(k+uT*.05, k*.7)))*(1.-smoothstep(.25, 1., length(q)));
        a *= smoothstep(0., 2.2, vW.y-h3(vW.xz))*smoothstep(2., 11., distance(vW, cameraPosition));
        gl_FragColor = vec4(uCol, a*uAl); ${SRGB}
      }`,
  })), 12); // après les nappes de la brume (mountains.js)
  return u;
}

// ── Ciel ──────────────────────────────────────────────────────────────────────
// Il s'écarte (×SKY_K) pour passer derrière les aiguilles et la mer de nuages, comme en forêt (forestLook.js).
const SKY_K = 2.7, SUN_DIST = 540, FAR = 620, DISC_K = SUN_DIST/185;
const MOON = C(0xB4C8E8);
// Nuit bleue : remplace les couleurs, presque noires, de sky.js entre .79 et 1.
const NIGHT = { fog: C(0x20304E), bot: C(0x5A6C9E), top: C(0x1C2350), amb: C(0x2C3A66), hemi: C(0x4A5E92), ground: C(0x1C2A34) };
function _disc(size, f, blending = THREE.NormalBlending, order = -8) {
  const s = size*DISC_K;
  return add(new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending, uniforms: { c: { value: C(0) }, o: { value: 0 } },
    vertexShader: 'varying vec2 u; void main() { u = uv*2.-1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }',
    fragmentShader: `varying vec2 u; uniform vec3 c; uniform float o; void main() { float r = length(u); ${f} ${SRGB} }`,
  })), order);
}
const GLOW = 'gl_FragColor = vec4(c*(pow(max(1.-r, 0.), 5.)*.42+pow(max(1.-r, 0.), 2.)*.16)*o, 1.);';
function _sky() {
  const L = _look;
  L.halo = _disc(230, GLOW, THREE.AdditiveBlending);
  L.moonHalo = _disc(150, GLOW, THREE.AdditiveBlending);
  L.moonDisc = _disc(20, 'gl_FragColor = vec4(c*(.94+.06*step(0., sin(u.x*7.+1.)*sin(u.y*6.))), smoothstep(1., .96, r)*o);', THREE.NormalBlending, -7);
  L.moonDisc.material.uniforms.c.value.set(0xF0F2E4);
  L.moonHalo.material.uniforms.c.value.copy(MOON);
  // Toujours présente, quitte à être à 0 : en changer le nombre recompilerait tous les shaders au crépuscule.
  const l = L.moon = new THREE.DirectionalLight(MOON, 0), s = l.shadow, c = s.camera;
  l.castShadow = true; s.mapSize.set(2048, 2048); s.bias = -.0005; s.needsUpdate = true;
  c.left = c.bottom = -90; c.right = c.top = 90; c.near = 1; c.far = 220;
  scene.add(l);
}
function _skySize(k, disc, far, order) {
  skyMesh.scale.setScalar(k); starsMesh.scale.setScalar(k);
  sunDisc.scale.set(14*disc, 14*disc, 1);
  [skyMesh.renderOrder, starsMesh.renderOrder, sunDisc.renderOrder] = order;
  camera.far = far; camera.updateProjectionMatrix();
}
function _shadowMap(n) { sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.needsUpdate = true; }

// ── Cycle de vie ──────────────────────────────────────────────────────────────
// Point d'arrivée : un replat en hauteur, face à la tour (sous 60 % du sommet : le cliché du panorama demande 70 %).
// Autres paysages : cherché ; null si rien ne convient.
export function findSpawn(heightFn, tower, peakY, isFree) {
  H = heightFn;
  let best = null;
  for (let r = 6; r <= 54; r += 2) for (let k = 0; k < 60; k++) {
    const a = k/60*TAU, x = Math.cos(a)*r, z = Math.sin(a)*r, h = H(x, z), d = Math.hypot(tower.x - x, tower.z - z);
    if (h < 3 || h > peakY*.6 || d < 24 || d > 62 || slope(x, z) > .7 || !isFree(x, z, 4)) continue;
    let clear = Infinity, low = Infinity;
    for (let s = .08; s < .9; s += .06) { const g = H(mix(x, tower.x, s), mix(z, tower.z, s)); clear = Math.min(clear, mix(h + 2.5, tower.y + 14, s) - g); low = Math.min(low, g); }
    if (clear < 1) continue;
    // Une paroi toute proche de part et d'autre de l'axe bouche la vue.
    let shut = 0;
    const ax = (tower.x - x)/d, az = (tower.z - z)/d;
    for (const t of [-.7, -.4, .4, .7]) for (let s = 4; s <= 20; s += 4) shut += Math.max(0, H(x + (ax*Math.cos(t) - az*Math.sin(t))*s, z + (az*Math.cos(t) + ax*Math.sin(t))*s) - h - 1.5);
    const score = Math.min(h - low, 18) - slope(x, z)*8 - Math.abs(d - 44)*.15 - shut;
    if (!best || score > best.score) best = { x, z, score, yaw: Math.atan2(x - tower.x, z - tower.z) };
  }
  return best;
}

// En fin de load(). home : graine d'origine (canal et mares de la planche). phases, amps : tirages de H3. trees : porteurs
// vidés. avoid : [{ x, z, r }], personnages, stèle, tour.
export function dressMountains({ heightFn, phases, amps, home, terrain, rings, trees, grass, ferns, avoid, spawn }) {
  H = heightFn; _past = false;
  _look = { group: new THREE.Group(), trees, terrain, ground: terrain.material, far: camera.far, map: sun.shadow.mapSize.x, wet: isRaining() ? 1 : 0, ponds: [], canal: [], canalY: 999 };
  scene.add(_look.group);
  U.uP.value.set(...phases); U.uA.value.set(...amps);
  const free = {
    npc: (x, z, r) => avoid.every(n => Math.hypot(n.x - x, n.z - z) > r + n.r),
    tree: (x, z, r) => trees.every(t => Math.hypot(t.position.x - x, t.position.z - z) > r),
  };
  const found = home ? { canal: _contour(10, 30, 5) ?? [], y: 5 } : _findCanal(free);
  _look.canal = found.canal; _look.canalY = found.y;
  _look.canalGrid = new Map();
  for (const p of found.canal) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const k = _cell(p[0] + i*GRID, p[1] + j*GRID);
    if (!_look.canalGrid.has(k)) _look.canalGrid.set(k, []);
    _look.canalGrid.get(k).push(p);
  }
  // Les arbres plantés sur le tracé : hors de la scène, ils perdent aussi leur collision (défaits par le niveau).
  if (!home) for (const t of trees) if (found.canal.some(p => Math.hypot(p[0] + p[2]*.8 - t.position.x, p[1] + p[3]*.8 - t.position.z) < 1.1)) scene.remove(t);
  _look.ponds = home ? [[6, -5, 1.25], [-22, -39, .9], [-11, -26, .95]].map(([x, z, d]) => [x, z, H(x, z) + d]) : _findPonds(free);

  const S = { sword: _swordGeo(), plume: _plumeGeo(), frond: _frondGeo() };
  terrain.material = _groundMat();
  _trees(trees, S);
  _cover(grass, ferns, S);
  _flowers(S, free);
  _canalMesh();
  _streams(free, spawn);
  _rings(rings);
  _falls(_peaks(), rings);
  _look.sea = _sea();
  _look.wisps = _wisps(trees);
  _sky();

  _look.order = [skyMesh.renderOrder, starsMesh.renderOrder, sunDisc.renderOrder];
  _skySize(SKY_K, DISC_K, FAR, [-9, -8.5, -8]);
  starsMat.size *= SKY_K; starsMat.fog = false; starsMat.needsUpdate = true;
  _shadowMap(2048);
}

export function setMountainsLookPast(on) {
  if (!_look) return;
  _past = on;
  _look.group.visible = !on;
  U.uSink.value = 0; // les anneaux restent, sans leur mer de nuages
  if (on) _look.moon.intensity = 0;
}

const _sd = V(0, 0, 0), _md = V(0, 0, 0);
const _place = (o, d) => { o.visible = o.material.uniforms.o.value > .001; o.position.copy(camera.position).addScaledVector(d, SUN_DIST); o.lookAt(camera.position); };

// Appelée chaque image après updateDayNight() (qui réécrit tout le ciel) et avant la pluie.
export function updateMountainsLook(dt) {
  const L = _look;
  if (!L) return;
  U.uT.value += dt;
  _syncTrees();
  _sd.copy(sun.position).normalize();
  sunDisc.position.copy(camera.position).addScaledVector(_sd, SUN_DIST);
  haloSpriteMat.opacity = 0; // remplacé par L.halo
  if (_past) { sun.shadow.autoUpdate = true; L.moon.shadow.autoUpdate = false; setRainLight(1); return; }

  L.wet = clamp(L.wet + (isRaining() ? dt : -dt)*.35, 0, 1);
  const wet = L.wetK = ss(L.wet, 0, 1), storm = isStorming();
  const h = dayTime/CYCLE, night = h < .5 ? h + 1 : h, sky = skyMat.uniforms;
  // w : bascule des couleurs du ciel (bornes des images clés de sky.js) ; N : la lune, qui se lève pendant que le ciel
  // est encore rouge et ne s'éteint qu'au matin.
  const w = h > .79 ? Math.min(1, (h - .79)/.08, (1 - h)/.06) : 0;
  const N = L.N = Math.max(0, ss(night, .755, .87)*(1 - ss(night, .95, 1.13)));
  L.w = w; L.elev = Math.asin(_sd.y)*180/Math.PI;
  fog0.copy(scene.fog.color);
  if (w > 0) {
    scene.fog.color.lerp(NIGHT.fog, w); renderer.setClearColor(scene.fog.color);
    sky.botColor.value.lerp(NIGHT.bot, w); sky.topColor.value.lerp(NIGHT.top, w);
    sky.midColor.value.copy(sky.botColor.value).lerp(sky.topColor.value, .4);
    for (const c of clouds) c.material.color.copy(sky.botColor.value);
    ambLight.color.lerp(NIGHT.amb, w); ambLight.intensity = mix(ambLight.intensity, .5, w);
    hemiLight.intensity = mix(hemiLight.intensity, .36, w);
  }
  hemiLight.color.lerp(NIGHT.hemi, N); hemiLight.groundColor.lerp(NIGHT.ground, N);

  const p = clamp((night - .755)/.375, 0, 1), e = (10 + 20*Math.sin(p*Math.PI))*Math.PI/180, a = 3.5 + p*2;
  _md.set(Math.cos(e)*Math.cos(a), Math.sin(e), Math.cos(e)*Math.sin(a));
  L.moon.intensity = 1.6*N*(storm ? .4 : mix(1, .75, wet));
  sun.intensity *= 1 - N;
  L.day = clamp(sun.intensity/2.1, .15, 1);
  // La teinte froide de la pluie suit la lumière : la nuit, elle rendait les montagnes plus claires que le ciel.
  setRainLight(ss(Math.max(L.day, N*.3), .16, .8));

  L.moonDisc.material.uniforms.o.value = N*(storm ? .15 : mix(1, .55, wet));
  L.moonHalo.material.uniforms.o.value = N*mix(.5, .8, wet);
  L.halo.material.uniforms.c.value.copy(sun.color);
}

// Appelées par applyMountainMist (mountains.js), avant puis après la brume : la pluie est passée (rain.js).
// La coupole n'encode pas sa sortie en sRGB : on convertit la brume pour que l'horizon s'y raccorde.
export function matchRainSky() {
  if (!_look || _past || !_look.wetK || !isRaining()) return;
  const sky = skyMat.uniforms, k = _look.wetK;
  c3.copy(scene.fog.color).convertLinearToSRGB();
  sky.botColor.value.lerp(c3, .85*k); sky.midColor.value.lerp(c3, .55*k); sky.topColor.value.lerp(c3, .12*k);
}
const WHITE = C(0xF4F6F9);
// inside : 0 → 1 quand la caméra plonge dans la brume.
export function finishMountainsLook(dt, inside) {
  const L = _look;
  if (!L || _past) return;
  const { wetK: wet, day, N, w, elev } = L, storm = isStorming(), bot = skyMat.uniforms.botColor.value, mid = skyMat.uniforms.midColor.value;
  mistC.copy(scene.fog.color).lerp(WHITE, .7).multiplyScalar(.25 + .75*day);

  U.uHaze.value.copy(bot).lerp(mid, .5).convertSRGBToLinear();
  U.uRim.value.copy(bot).convertSRGBToLinear();
  U.uSky.value.copy(mid).convertSRGBToLinear();
  const cloud = U.uCloud.value.copy(fog0).lerp(WHITE, mix(.12, .7, ss(elev, 9, 28))).multiplyScalar(mix(.42, 1, ss(day, .3, .9)));
  cloud.lerp(c3.copy(scene.fog.color).multiplyScalar(1.12), .55*wet).lerp(c3.copy(NIGHT.bot).multiplyScalar(mix(.9, .55, wet)), Math.max(N, w));
  U.uCas.value.copy(U.uHaze.value).lerp(mistC, .55).multiplyScalar(mix(1.05, 1.25, day));
  U.uSd.value.copy(_sd); U.uSc.value.copy(sun.color).multiplyScalar(sun.intensity/Math.PI);
  U.uMd.value.copy(_md); U.uMc.value.copy(MOON).multiplyScalar(L.moon.intensity/Math.PI);
  U.uAc.value.copy(ambLight.color).multiplyScalar(ambLight.intensity).lerp(hemiLight.color, .15);
  U.uRain.value = U.uSink.value = wet;
  U.uVeil.value = mix(.1, storm ? .92 : .78, wet);
  U.uFoot.value = mix(.12, 1, wet); U.uTop.value = mix(-9, 6, wet);

  const { g, u } = L.sea, ch = g.children, above = camera.position.y > SEA_Y;
  g.visible = wet > 0;
  u.uAl.value = wet;
  u.uCol.value.copy(cloud); u.uSun.value.copy(sun.color).multiplyScalar(.077*day); u.uFog.value.copy(U.uRim.value); u.uCam.value.copy(camera.position);
  ch.forEach((m, i) => { m.renderOrder = -.9 + (above ? i : ch.length - i)*.01; }); // du plus loin au plus proche de la caméra

  L.wisps.uCol.value.copy(cloud); L.wisps.uAl.value = mix(.24, .5, Math.max(wet, inside));
  L.halo.material.uniforms.o.value = (1 - .75*ss(elev, 10, 35))*ss(elev, -3, 0)*(1 - .75*inside)*(storm ? .12 : mix(1, .6, wet));
  _place(L.halo, _sd); _place(L.moonDisc, _md); _place(L.moonHalo, _md);
  relaySun(L.relay ??= {}, dt, L.moon, _md, MOON); // en dernier : l'eau et la mer de nuages lisent la lumière d'avant le relais
}

export function undressMountains() {
  const L = _look;
  if (!L) return;
  _look = null; _past = false;
  const kill = new Set();
  L.group.traverse(o => { if (!o.isMesh) return; kill.add(o.geometry); if (!o.userData.shared) kill.add(o.material); o.isInstancedMesh && kill.add(o); });
  kill.forEach(x => x.dispose()); // les jupes partagent le matériau de leur anneau, défait par le niveau
  scene.remove(L.group, L.moon);
  L.moon.dispose();
  L.terrain.material.dispose(); L.terrain.material = L.ground;
  _skySize(1, 1, L.far, L.order);
  starsMat.size /= SKY_K; starsMat.fog = true; starsMat.needsUpdate = true;
  sun.shadow.autoUpdate = true;
  _shadowMap(L.map);
  setRainLight(1);
}
