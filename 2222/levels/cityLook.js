// L'habillage de la ville (planche du 30/12, https://claude.ai/artifact/CNGNKze5zGKAivQTWqPhBJ), posé en fin de load() par
// dressCity, défait par undressCity. city.js place (immeubles, cerisiers, lampadaires, passerelles, PNJ), ce fichier dessine
// et ajoute ce qui se calcule d'après le placement : supérette et écran géant, distributeurs, sanctuaire, train, câbles.
// Il n'y fait jamais jour : six minutes de cycle, trois de crépuscule orange, trois de nuit violette (_cycle).
// Ni lampe ni post-traitement : les néons éclairent par une carte peinte une fois (_paintGlow), la rue est un miroir calme
// (renderCityMirror, appelé par main.js juste avant le rendu). Tout reste en aplats, triangles et bords francs.
import * as THREE from 'three';
import { scene, camera, renderer } from '../world.js';
import { CYCLE, lockDayTime, sun, ambLight, hemiLight, skyMesh, skyMat, starsMesh, sunDisc, sunHalo, clouds, relaySun } from '../sky.js';
import { addBoxCollider, addCircleCollider } from '../collision.js';
import { isRaining, setRainBare } from '../rain.js';
import { isLite } from '../quality.js';
import { ENSEIGNES } from '../dialogues.js';
import { makeAds } from './cityAds.js';

const TAU = Math.PI * 2, RAD = Math.PI / 180, UP = new THREE.Vector3(0, 1, 0);
const { smoothstep: ss, lerp: mix, clamp } = THREE.MathUtils;
const C = h => new THREE.Color(h), V = (x, y, z) => new THREE.Vector3(x, y, z);
const D = new THREE.Object3D(), c2 = C(0), t3 = V(0, 0, 0);
const FAR = 1600, CYCLE_S = 360;

let _look = null;                             // tout ce qui se défait au déchargement ; null hors de la ville
let _u = .12;                                 // place dans le cycle, 0 → 1 ; gardée d'une visite à l'autre
let T = 0;
// Ce que city.js a placé, et ce qu'on en déduit
let BLD = [], TREES = [], POSTS = [], BRIDGES = [], NPCS = [], RESTO = null;
let SHOP = null, SCREEN = null, VEND = [], POLES = [], TORII = null, LINE = null;

// Tirages propres à l'habillage : ils ne décalent pas ceux du niveau.
let _seed = 1;
const R = (a = 1, b) => { _seed = _seed * 16807 % 2147483647; const r = _seed / 2147483647; return b === undefined ? r * a : a + r * (b - a); };
const pick = l => l[Math.floor(R(l.length))];

// ── Couleurs ──────────────────────────────────────────────────────────────────
const TINT = [0x2E2B54, 0x37315E, 0x262A4C, 0x3D2E54, 0x29344F, 0x40364E].map(C), PINK = [0xFFCCDD, 0xFFAACC, 0xFFBBD5, 0xFFDDEE, 0xFF99BB].map(C);
const NEONS = [0xFF00AA, 0x00FFDD, 0xAA00FF, 0xFF5500, 0x0099FF, 0xFFCC00, 0xFF2266, 0x00FFAA];
const LEAF = [0x3E7A4A, 0x57924E, 0x2F6650, 0xFFAACC, 0x7FA85A].map(C), LANTERN = [0xFF4A2A, 0xFFB45A, 0xFFE8CC].map(C);
const BARK = C(0x4A2C3A), BLACK = C(0), WHITE = C(0xffffff), METAL = 0x4A4668;

// ── Shaders ───────────────────────────────────────────────────────────────────
const f = (v = 0) => ({ value: v }), v3u = () => ({ value: V(0, 0, 0) });
const U = {
  uT: f(), uGl: f(null), uNeon: f(), uLit: f(), uSky: v3u(), uWet: f(), uVx: f(), uRef: f(null), uRm: { value: new THREE.Matrix4() }, uNight: f(), uHal: f(1), uAd: f(null),
  sA: v3u(), sB: v3u(), sZ: v3u(), sSun: { value: V(0, 1, 0) }, sSunC: v3u(), sVis: f(), sR: f(.05), sMoon: { value: V(0, 1, 0) }, sMoonK: f(), uHaze: v3u(), uStar: f(),
};
const HASH = 'float hash(vec2 p) { p = fract(p*vec2(.1031, .1130)); p += dot(p, p.yx+33.33); return fract((p.x+p.y)*p.x*7.31+p.y*3.17); }';
const OCT = 'float oct(vec2 q) { q = abs(q); return max(max(q.x, q.y), (q.x+q.y)*.7071); }';
// Ce que les néons éclairent autour d'eux : la carte couvre ± 100 u, relue par le sol, les murs, les arbres et la pluie.
const GLOW = `uniform sampler2D uGl; uniform float uNeon;
  vec3 neon(vec3 w) { vec2 q = w.xz/200.+.5; if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) return vec3(0.); return texture2D(uGl, vec2(q.x, 1.-q.y)).rgb*uNeon; }`;
// La brume du niveau jusqu'à 92 u, puis elle continue de monter, plus lentement : les tours du fond se détachent en plusieurs
// plans. Ce qui est allumé (gK) la perce. Réservée aux matières d'ici : le reste du jeu garde le brouillard de three.
const FOG = `#ifdef USE_FOG
  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth)*.84+.14*smoothstep(90., 430., vFogDepth);
  fogFactor *= mix(1., .9, smoothstep(18., 58., vW.y))*(1.-.62*clamp(gK, 0., 1.));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
#endif`;
// Bouts de shader dans un matériau three. vtx : après begin_vertex ; nor : après la normale ; end : avant la sortie. key : un
// nom par combinaison (clé du programme compilé).
function fx(m, key, { vpre = '', vtx = '', pre = '', nor = '', end = '' }) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform float uT;${vpre}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vtx}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 w = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nw = instanceMatrix*w;\n#endif\nvW = (modelMatrix*w).xyz; }');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nfloat gK = 0.; varying vec3 vW; uniform float uT, uLit, uWet, uVx, uNight; uniform vec3 uSky;${HASH}${GLOW}${pre}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n${nor}`)
      .replace('#include <opaque_fragment>', `${end}\n#include <opaque_fragment>`)
      .replace('#include <fog_fragment>', FOG);
  };
  m.customProgramCacheKey = () => 'ville-' + key;
  return m;
}
const two = { side: THREE.DoubleSide }, glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const flat = o => new THREE.MeshPhongMaterial({ flatShading: true, shininess: 8, ...o });
const VS = 'varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }';
const OUT = '\n#include <colorspace_fragment>\n';
const shader = (fragmentShader, o = {}, vertexShader = VS, u = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, ...u }, vertexShader, fragmentShader, ...o });

// aE : lumière propre à chaque pièce
const EMI = { vpre: 'attribute vec3 aE; varying vec3 vE;', vtx: 'vE = aE;', pre: 'varying vec3 vE;' };
const near = (fall, k = '') => `totalEmissiveRadiance += neon(vW)*(diffuseColor.rgb*.8+.03)*exp(-max(vW.y, 0.)*${fall})${k};`;
const _solidMat = () => fx(flat({ vertexColors: true, ...two }), 'solide', { ...EMI, nor: `totalEmissiveRadiance += vE; gK = max(vE.r, max(vE.g, vE.b)); ${near('.2')}` });
const _leafMat = () => fx(flat({ vertexColors: true, ...two }), 'fleurs', {
  ...EMI,
  vtx: 'vE = aE; { float s = step(.01, aE.r+aE.g+aE.b); transformed.x += sin(uT*1.1+position.x*.7+position.y*1.3)*.05*s; transformed.z += cos(uT*.9+position.z*.7+position.y)*.04*s; }',
  nor: `totalEmissiveRadiance += vE*(1.25+.7*uNight)*vec3(1.08, .92, 1.); ${near('.13', '*1.3')}`,
});

// Les murs. aU : place sur la façade (le long du mur, hauteur, largeur, sommet) ; aP : graine, style de fenêtres, part
// allumée, genre (0 mur, 1 toit, 2 capsule, 3 dalle).
const _wallMat = () => fx(flat({ vertexColors: true, shininess: 24, specular: 0x222238 }), 'mur', {
  vpre: 'attribute vec4 aU, aP; varying vec4 vU; flat varying vec4 vP;', vtx: 'vU = aU; vP = aP;', pre: 'varying vec4 vU; flat varying vec4 vP;',
  nor: `
    vec3 base = diffuseColor.rgb; float s0 = vP.x;
    if (vP.w < .5) {                                                                       // fenêtres
      float y = vU.y, st = vP.y, W = vU.z-.3;
      vec2 cs = st < .5 ? vec2(1.365, 1.95) : st < 1.5 ? vec2(1.95, 2.275) : st < 2.5 ? vec2(2.73, 3.12) : vec2(1.105, 3.9);
      vec2 wn = st < .5 ? vec2(.56, .5) : st < 1.5 ? vec2(.97, .42) : st < 2.5 ? vec2(.38, .34) : vec2(.44, .8);
      float n = max(1., floor(W/cs.x)), cx = W/n;
      vec2 g = vec2((vU.x+W*.5)/cx, (y-.4)/cs.y), aa = fwidth(g)+1e-4, id = floor(g), q = abs(fract(g)-.5), m = smoothstep(wn*.5+aa*.6, wn*.5-aa*.6, q);
      float far = clamp(max(aa.x, aa.y)*1.7-.35, 0., 1.), win = mix(m.x*m.y, wn.x*wn.y, far);
      if (g.x < 0. || g.x > n || y < 3.3 || y > vU.w-.5) win = 0.;
      vec2 hi = (st > .5 && st < 1.5) ? vec2(floor(id.x/2.), id.y) : id; hi += s0*61.;
      float h = hash(hi), sl = hash(hi*1.7+floor(uT*.045+h*9.)), lit = mix(step(h*.86+sl*.14, uLit*vP.z), uLit*vP.z, far), k = hash(hi+17.);
      vec3 lc = k < .6 ? vec3(1., .52, .17) : k < .82 ? vec3(.62, .78, 1.) : k < .92 ? vec3(1., .28, .5) : vec3(.2, .85, .85);
      lc = mix(lc, vec3(.85, .5, .35), far*.7);
      diffuseColor.rgb = mix(base, base*.45+uSky*.2, win); totalEmissiveRadiance += lc*lit*win*1.05; gK = max(gK, lit*win);
      if (y < 3.2) {                                                                       // devantures
        float W2 = vU.z-.5, n2 = max(1., floor(W2/2.7)), g2 = (vU.x+W2*.5)/(W2/n2), id2 = floor(g2), h2 = hash(vec2(id2+s0*31., s0*77.)), x = abs(fract(g2)-.5);
        if (g2 > 0. && g2 < n2) {
          float pane = step(x, .44)*step(.35, y)*step(y, 2.45), ouv = step(h2, .44), jour = .25+.75*uNight, rail = step(abs(y-1.38), .05), c5 = floor(g2*5.);
          vec3 lc2 = h2 < .2 ? vec3(1., .6, .24) : h2 < .32 ? vec3(.75, .86, 1.) : vec3(1., .3, .55), sh = vec3(.1, .09, .17)*(.7+.5*step(.5, fract(y*1.6)));
          float shelf = (step(y, .55+.6*hash(vec2(c5, id2)))+step(1.42, y)*step(y, 1.55+.5*hash(vec2(c5, id2+9.)))+rail)*step(.12, fract(g2*5.)+rail), a = pane*ouv*(1.-.6*shelf)*.85;
          diffuseColor.rgb = mix(diffuseColor.rgb, sh, pane); totalEmissiveRadiance += lc2*a*jour; gK = max(gK, a*jour);
          float aw = step(2.55, y)*step(y, 3.)*step(x, .48);
          vec3 ac = h2 < .2 ? vec3(.75, .2, .12) : h2 < .44 ? vec3(.1, .35, .5) : h2 < .7 ? vec3(.35, .12, .4) : vec3(.5, .36, .12);
          diffuseColor.rgb = mix(diffuseColor.rgb, ac*(.7+.3*step(.5, fract(g2*4.))), aw); totalEmissiveRadiance += ac*aw*ouv*.35*jour;
        }
      }
    }
    if (vP.w > 1.5 && vP.w < 2.5) {                                                        // hublots des capsules
      float r = length(vU.xy), a = fwidth(r)+1e-4, o = smoothstep(.52+a, .52-a, r), o2 = smoothstep(.66+a, .66-a, r)-o, lit = step(hash(vec2(s0*91., 3.)), uLit*vP.z*1.15);
      diffuseColor.rgb = mix(mix(diffuseColor.rgb, base*.55, o2), uSky*.22, o);
      totalEmissiveRadiance += mix(vec3(1., .55, .2), vec3(.6, .8, 1.), step(.75, hash(vec2(s0*13., 7.))))*o*lit*1.1; gK = max(gK, o*lit);
    }
    totalEmissiveRadiance += neon(vW)*(diffuseColor.rgb*.9+.035)*exp(-max(vW.y, 0.)*.17)*(vP.w > .5 && vP.w < 1.5 ? 0. : 1.);`,
});

// ── Géométrie ─────────────────────────────────────────────────────────────────
const soup = (P, K, N, E) => {
  const g = new THREE.BufferGeometry(), at = (n, l) => g.setAttribute(n, new THREE.Float32BufferAttribute(l, 3));
  at('position', P);
  if (K) at('color', K);
  if (E) at('aE', E);
  if (N) at('normal', N); else g.computeVertexNormals();
  return g;
};
const mtx = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => {
  D.rotation.order = 'YXZ'; D.position.set(x, y, z); D.rotation.set(rx, ry, rz); D.scale.set(sx, sy, sz); D.updateMatrix();
  return D.matrix.clone();
};
const limb = (a, b, w) => {
  const d = b.clone().sub(a), l = d.length();
  D.position.copy(a).addScaledVector(d, .5); D.quaternion.setFromUnitVectors(UP, d.normalize()); D.scale.set(w, l, w); D.updateMatrix();
  return D.matrix.clone();
};
const raw = g => g.index ? g.toNonIndexed() : g, torus = (r, t, a, b) => raw(new THREE.TorusGeometry(r, t, a, b));
// Formes de base, gardées d'une visite à l'autre
const cube = raw(new THREE.BoxGeometry(1, 1, 1)), cyl = raw(new THREE.CylinderGeometry(1, 1, 1, 8)), cyl5 = raw(new THREE.CylinderGeometry(1, 1, 1, 5)), cone = raw(new THREE.CylinderGeometry(.55, 1, 1, 7));
const ico = raw(new THREE.IcosahedronGeometry(1, 1)), ico0 = raw(new THREE.IcosahedronGeometry(1, 0)), ball = raw(new THREE.SphereGeometry(1, 10, 7)), plane = raw(new THREE.PlaneGeometry(1, 1));
const hood = raw(new THREE.CylinderGeometry(.42, .7071, 1, 4, 1).rotateY(Math.PI / 4));
const _shared = new Set([cube, cyl, cyl5, cone, ico, ico0, ball, plane, hood]);

// Un tas : des pièces fixes réunies en un seul maillage. c : couleur ; e, ek : lumière propre et sa force.
function pile() {
  const P = [], N = [], K = [], E = [], v = V(0, 0, 0), nm = new THREE.Matrix3();
  const o = {
    add(g, m, c, e, ek = 1) {
      const p = g.attributes.position, n = g.attributes.normal, cc = c?.isColor ? c : C(c ?? 0), ce = e === undefined ? BLACK : e.isColor ? e : C(e);
      nm.getNormalMatrix(m);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
        K.push(cc.r, cc.g, cc.b); E.push(ce.r * ek, ce.g * ek, ce.b * ek);
      }
      return o;
    },
    box: (x, y, z, w, h, d, c, e, ek, ry = 0) => o.add(cube, mtx(x, y, z, 0, ry, 0, w, h, d), c, e, ek),
    mesh(parent, mat, shadow) {
      if (!P.length) return null;
      const m = new THREE.Mesh(soup(P, K, N, E), mat);
      m.castShadow = shadow; m.receiveShadow = true; parent.add(m);
      return m;
    },
  };
  return o;
}
function inst(parent, geo, mat, list) {
  const o = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((l, i) => { o.setMatrixAt(i, l.m); if (l.c) o.setColorAt(i, l.c); });
  o.frustumCulled = false; parent.add(o);
  return o;
}

// ── Lettres ── une seule image pour toutes les enseignes
const GLYPHS = [...new Set(ENSEIGNES.restaurant + Object.values(ENSEIGNES.mots).flat().join(''))], GN = Math.ceil(Math.sqrt(GLYPHS.length)), S0 = 96;
const FONT = '"M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif';
function _drawAtlas(tex, neon) {
  const x = tex.image.getContext('2d');
  x.clearRect(0, 0, GN * S0, GN * S0);
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = neon ? `bold ${Math.round(S0 * .72)}px serif` : `800 ${Math.round(S0 * .72)}px ${FONT}`;
  if (neon) { x.shadowColor = '#fff'; x.shadowBlur = 17; }
  GLYPHS.forEach((g, i) => {
    x.save(); x.beginPath(); x.rect(i % GN * S0, Math.floor(i / GN) * S0, S0, S0); x.clip();
    x.translate((i % GN + .5) * S0, (Math.floor(i / GN) + .5) * S0 + 3);
    if (g === 'ー') { x.rotate(Math.PI / 2); x.scale(1, -1); } // le trait long se couche quand on écrit de haut en bas
    x.fillText(g, 0, 0); x.restore();
  });
  tex.needsUpdate = true;
}
function _atlas(neon) {
  const c = document.createElement('canvas');
  c.width = c.height = GN * S0;
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8; _drawAtlas(t, neon); _look.tex.push(t);
  return t;
}
// La police ronde ne sert qu'ici et sur l'écran géant : demandée à la première visite, les enseignes sont redessinées quand
// elle arrive (sinon, celle du système).
let _fontAsked = false;
function _askFont() {
  if (!_fontAsked) {
    _fontAsked = true;
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@800&display=swap';
    l.onload = () => document.fonts.load(`800 60px ${FONT}`, GLYPHS.join('') + 'ABCéabc').then(() => { if (_look) _drawAtlas(_look.flatAtlas, false); }, () => {});
    document.head.append(l);
  }
}
function glyphs(mat, list) {
  if (!list.length) return;
  const g = plane.clone(), a = [];
  for (const l of list) { const i = Math.max(0, GLYPHS.indexOf(l.g)); a.push(i % GN, Math.floor(i / GN)); }
  g.setAttribute('aG', new THREE.InstancedBufferAttribute(new Float32Array(a), 2));
  inst(_look.group, g, mat, list).renderOrder = 2;
}
const _glyphMat = (map, key) => fx(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }), 'lettre-' + key, {
  vpre: 'attribute vec2 aG;', vtx: `vMapUv = (vec2(aG.x, ${GN - 1}.-aG.y)+uv)/${GN}.;`, end: 'gK = diffuseColor.a*.9;',
});

// ── Où poser ce qui s'ajoute ── jamais dans un mur, sur un personnage ou devant la porte du restaurant
const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0]]; // façades 0 à 3, comme dans city.js
const wallAt = (b, fc, u, out) => { const [dx, dz] = DIRS[fc], hw = dx ? b.w / 2 : b.d / 2; return [b.x + dx * (hw + out) + (dx ? 0 : u), b.z + dz * (hw + out) + (dx ? u : 0)]; };
const edge = b => (b.s < .5 ? -1 : 1) * ((DIRS[b.k.f][0] ? b.d : b.w) / 2 - .35); // les enseignes pendent au coin de la façade
const inB = (x, z, m) => BLD.some(b => Math.abs(x - b.x) < b.w / 2 + m && Math.abs(z - b.z) < b.d / 2 + m) || Math.abs(x - RESTO.x) < 6.5 + m && Math.abs(z - RESTO.z) < 5 + m;
const busy = (x, z, m) => inB(x, z, m) || NPCS.some(n => Math.hypot(n.x - x, n.z - z) < 2.2 + m) || TREES.some(t => Math.hypot(t.x - x, t.z - z) < .8 + m)
  || POSTS.some(t => Math.hypot(t.x - x, t.z - z) < .5 + m) || Math.abs(x - RESTO.x) < 3 && z > RESTO.z + 4 && z < RESTO.z + 12;

function _places() {
  // Le bloc de la supérette : bas, façade +Z dégagée, près de celui choisi sur la planche.
  let best = Infinity;
  SHOP = null;
  for (const b of BLD) {
    if (b.t || b.w < 6 || b.h < 4.6) continue;
    const shut = out => [-.4, 0, .4].some(u => inB(b.x + u * b.w, b.z + b.d / 2 + out, 1.5)), near = Math.hypot(b.x + 13.6, b.z + 31.7);
    const q = near < 1 ? 0 : near + (shut(2.5) ? 200 : 0) + (shut(8) ? 60 : 0);
    if (q < best) { best = q; SHOP = b; }
  }
  SCREEN = SHOP && { x: SHOP.x, z: SHOP.z + SHOP.d / 2 - 1.1, y: SHOP.h + 4.3, w: 11, h: 6.4 };

  // Distributeurs : contre un mur, tournés vers la rue.
  VEND = [];
  for (const b of [...BLD].sort((a, c) => Math.hypot(a.x, a.z) - Math.hypot(c.x, c.z))) {
    if (b === SHOP || VEND.length > 10) continue;
    for (let fc = 0; fc < 4; fc++) {
      const [dx, dz] = DIRS[fc], [x, z] = wallAt(b, fc, (b.s - .5) * 2, .55);
      if (dx * -b.x + dz * -b.z < 6 || Math.max(Math.abs(x), Math.abs(z)) > 60) continue;
      if (BLD.some(o => o !== b && Math.abs(x - o.x) < o.w / 2 + .8 && Math.abs(z - o.z) < o.d / 2 + .8) || busy(x + dx * 1.2, z + dz * 1.2, 0)) continue;
      VEND.push({ x, z, fc, n: 2 + VEND.length % 2 });
      break;
    }
  }

  POLES = [-1, 1].flatMap(s => [-62, -48, -34, -20.5, -7.5, 7.5, 20.5, 34, 48, 62].map(z => [s * 6.6, z])).filter(([x, z]) => !busy(x, z, .5));

  // Le petit sanctuaire : une place de 6 u sur 11, pas trop loin de l'arrivée.
  TORII = null; best = -Infinity;
  for (let x = -50; x <= 50; x++) for (let z = -50; z <= 50; z++) {
    const d = Math.hypot(x, z), q = -Math.abs(d - 20) + (z < 0 ? 4 : 0);
    if (q <= best || d < 15 || d > 40 || Math.abs(x) < 8 || Math.abs(z) < 7 || SHOP && Math.hypot(x - SHOP.x, z - SHOP.z) < 24 || Math.hypot(x - RESTO.x, z - RESTO.z) < 17) continue;
    let ok = true;
    for (let i = -1; i < 2 && ok; i++) for (let j = -1; j < 4 && ok; j++) ok = !busy(x + i * 2.2, z - j * 2.2, 1);
    if (ok) { best = q; TORII = [x, z]; }
  }

  // Le train : la droite qui coupe le moins d'immeubles.
  best = Infinity;
  for (let a = 0; a < 36; a++) for (let o = -36; o <= 36; o += 2) {
    if (Math.abs(o) < 13) continue;
    const t = a / 36 * Math.PI, dx = Math.cos(t), dz = Math.sin(t), nx = -dz, nz = dx, off = (x, z) => Math.abs((x - nx * o) * nx + (z - nz * o) * nz);
    let q = Math.abs(Math.abs(o) - 18) * .12 + (nz * o > 0 ? 1.5 : 0) + (off(RESTO.x, RESTO.z) < 10 ? 6 : 0) + (SHOP && off(SHOP.x, SHOP.z + 5) < 8 ? 6 : 0);
    for (const b of BLD) if (b.h >= 11 && off(b.x, b.z) < Math.abs(nx) * b.w / 2 + Math.abs(nz) * b.d / 2 + 1.5) q += Math.hypot(b.x, b.z) < 60 ? 2 : .6;
    if (q < best) { best = q; LINE = { o, dx, dz, nx, nz, yaw: Math.atan2(dx, dz), at: s => [nx * o + dx * s, nz * o + dz * s] }; }
  }
}

// ── Immeubles ─────────────────────────────────────────────────────────────────
function _wallPile() {
  const P = [], N = [], K = [], Uv = [], A = [];
  const o = {
    quad(p, n, col, u, ap) { for (const i of [0, 1, 2, 0, 2, 3]) { P.push(...p[i]); N.push(...n); K.push(col.r, col.g, col.b); Uv.push(...u[i]); A.push(...ap); } },
    // prisme droit : pts dans l'ordre inverse des aiguilles, vu d'en haut
    prism(pts, y0, y1, col, ap, cap = col, bottom = false) {
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
        o.quad([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [-dz / l, 0, dx / l], col,
          [[-l / 2, y0, l, y1], [l / 2, y0, l, y1], [l / 2, y1, l, y1], [-l / 2, y1, l, y1]], [ap[0] + i * .137, ap[1], ap[2], ap[3]]);
      }
      for (let i = 1; i < n - 1; i++) for (const y of bottom ? [y1, y0] : [y1]) for (const p of y === y1 ? [pts[0], pts[i], pts[i + 1]] : [pts[0], pts[i + 1], pts[i]]) {
        P.push(p[0], y, p[1]); N.push(0, y === y1 ? 1 : -1, 0); K.push(cap.r, cap.g, cap.b); Uv.push(0, 0, 1, 1); A.push(0, 0, 0, 1);
      }
    },
    box(x, z, w, d, y0, y1, col, ap, cap, bottom) { const a = w / 2, b = d / 2; o.prism([[x - a, z + b], [x + a, z + b], [x + a, z - b], [x - a, z - b]], y0, y1, col, ap, cap, bottom); },
    mesh(shadow) {
      const g = soup(P, K, N), at = (n, l) => g.setAttribute(n, new THREE.Float32BufferAttribute(l, 4));
      at('aU', Uv); at('aP', A);
      const m = new THREE.Mesh(g, _look.wall);
      m.castShadow = shadow; m.receiveShadow = true; _look.group.add(m);
    },
  };
  return o;
}
const TOWERS = ['balcons', 'faisceau', 'octo', 'balcons', 'faisceau', 'capsules', 'octo'], SIGNS = ['caissons', 'caissons', 'tubes', 'tubes', 'lanternes'];
function _traits() {
  BLD.forEach((b, i) => {
    _seed = 900 + i * 131; R(); R();
    b.s = R(); b.col = pick(TINT); R(); b.win = pick([0, 0, 1, 1, 2, 3]); b.rate = R(.5, 1.15); b.form = b.t ? TOWERS[Math.floor(R(7))] : 'bloc'; b.garden = R() >= .5; b.sign = pick(SIGNS);
  });
}
function _building(o, b) {
  const { x, z, w, d, h, col } = b, ap = [b.s, b.win, b.rate, 0], slab = [b.s, 0, 0, 3], dark = col.clone().multiplyScalar(.6), lite = col.clone().multiplyScalar(1.45);
  if (b.form === 'balcons') {
    o.box(x, z, w - .7, d - .7, 0, h, col, ap);
    for (let y = 3.3; y < h - 1; y += 3) o.box(x, z, w, d, y, y + .28, lite, slab, lite, true);
    o.box(x, z, w, d, h - .5, h, lite, slab, dark, true);
  } else if (b.form === 'faisceau') {
    const wide = w > d, n = Math.max(2, Math.round((wide ? w : d) / 2.6)), l = (wide ? w : d) / n;
    o.box(x, z, w - .9, d - .9, 0, h, dark, slab, dark);
    for (let i = 0; i < n; i++) {
      const c = (i - (n - 1) / 2) * l;
      o.box(x + (wide ? c : 0), z + (wide ? 0 : c), wide ? l - .5 : w, wide ? d : l - .5, 0, h, i % 2 ? col : lite.clone().lerp(col, .6), [b.s + i * .31, b.win, b.rate, 0], dark);
    }
  } else if (b.form === 'octo') {
    const c = Math.min(w, d) * .24, a = w / 2, e = d / 2;
    const pts = [[-a + c, e], [a - c, e], [a, e - c], [a, -e + c], [a - c, -e], [-a + c, -e], [-a, -e + c], [-a, e - c]];
    o.prism(pts.map(p => [x + p[0], z + p[1]]), 0, h, col, ap, dark);
    o.prism(pts.map(p => [x + p[0] * 1.02, z + p[1] * 1.02]), h - 1.1, h - .3, lite, slab, lite, true);
  } else if (b.form === 'capsules') _capsules(o, b, ap, slab, dark, lite);
  else o.box(x, z, w, d, 0, h, col, ap, dark);
  if (b.top) o.box(x, z, b.top[0], b.top[2], h, h + b.top[1], col, [b.s + .5, b.win, b.rate, 0], dark);
}
// Des cabines posées en quinconce sur les quatre façades, un hublot chacune.
function _capsules(o, { x, z, w, d, h, col, s: sd, rate }, ap, slab, dark, lite) {
  const pw = 2.1, ph = 1.9;
  o.box(x, z, w - 1.4, d - 1.4, 0, h, dark, slab, dark);
  o.box(x, z, w, d, 0, 3.1, col, ap, dark);
  _seed = 31 + Math.floor(sd * 9999);
  for (let y = 3.4; y < h - 1.9; y += ph) for (const [L, ax] of [[w, 0], [d, 1]]) {
    const n = Math.floor(L / pw), l = L / n;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      if (R() < .13) continue;
      const c = (i - (n - 1) / 2) * l, out = (ax ? w : d) / 2 - .55 + R(-.16, .1), px = ax ? x + s * out : x + c, pz = ax ? z + c : z + s * out;
      const a = (ax ? 1.1 : l - .24) / 2, e = (ax ? l - .24 : 1.1) / 2, tone = lite.clone().multiplyScalar(R(.85, 1.25)), s0 = R(), y0 = y + .1, y1 = y + ph - .16, hh = (y1 - y0) / 2;
      const pts = [[px - a, pz + e], [px + a, pz + e], [px + a, pz - e], [px - a, pz - e]];
      for (let k = 0; k < 4; k++) {
        const p = pts[k], q = pts[(k + 1) % 4], front = ax ? (s > 0 ? k === 1 : k === 3) : (s > 0 ? k === 0 : k === 2), m = Math.hypot(q[0] - p[0], q[1] - p[1]);
        o.quad([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [-(q[1] - p[1]) / m, 0, (q[0] - p[0]) / m], tone,
          [[-m / 2, -hh, m, 1], [m / 2, -hh, m, 1], [m / 2, hh, m, 1], [-m / 2, hh, m, 1]], [s0, 0, rate, front ? 2 : 3]);
      }
      for (const [yy, ny] of [[y1, 1], [y0, -1]]) o.quad((ny > 0 ? [0, 1, 2, 3] : [3, 2, 1, 0]).map(k => [pts[k][0], yy, pts[k][1]]), [0, ny, 0], tone, [0, 1, 2, 3].map(() => [0, 0, 1, 1]), [s0, 0, 0, 3]);
    }
  }
  o.box(x, z, w, d, h - .6, h, lite, slab, dark, true);
}
function _buildings() {
  const o = _wallPile(), { solid, bare } = _look.piles;
  for (const b of BLD) {
    _building(o, b);
    if (b.a) solid.add(cyl5, mtx(b.x, b.h + b.a / 2, b.z, 0, 0, 0, .09, b.a, .09), 0x4A4A72);
    for (const [x, y, z, w, h, d, c] of b.neon) bare.box(b.x + x, y, b.z + z, w, h, d, 0, c);
  }
  o.mesh(true);
}
// La ville continue jusqu'à 380 u, avec une grande tour en treillis ; le bout de l'avenue reste bas, le soleil s'y couche.
const MARK = [60, -137.5];
function _skyline() {
  const o = _wallPile(), p = _look.piles.bare, RED = C(0xFF4A2A), CREAM = C(0xFFE8D8), [mx, mz] = MARK;
  _seed = 77;
  for (const [n, r0, r1, h0, h1, w0, w1] of [[95, 104, 150, 16, 62, 6, 12], [120, 165, 240, 30, 96, 9, 18], [130, 260, 380, 40, 150, 14, 30]]) for (let i = 0; i < n; i++) {
    const a = (i + R(.8)) / n * TAU, r = R(r0, r1), ax = Math.abs((a + Math.PI / 2 + Math.PI) % TAU - Math.PI), h = R(h0, h1) * (.55 + .45 * Math.sin(a * 3 + 1) ** 2) * (ax < .16 ? .22 : 1);
    const w = R(w0, w1), d = R(w0, w1), x = Math.cos(a) * r, z = Math.sin(a) * r, c = pick(TINT), s = R(), wi = pick([0, 1, 2, 3]), ra = R(.35, .8);
    o.box(x, z, w, d, 0, h, c, [s, wi, ra, 0], c);
    if (R() < .35) o.box(x, z, w * .6, d * .6, h, h + R(4, 16), c, [s + .3, wi, ra, 0], c);
  }
  o.mesh(false);
  const lv = [[0, 17], [16, 11.5], [32, 7.6], [48, 4.8], [62, 3], [76, 1.8], [90, 1]], cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]], pt = (q, w, y) => V(mx + q[0] * w, y, mz + q[1] * w);
  for (let i = 0; i < 6; i++) {
    const [y0, w0] = lv[i], [y1, w1] = lv[i + 1], c = i % 2 ? CREAM : RED;
    for (let k = 0; k < 4; k++) {
      const a = cs[k], b = cs[(k + 1) % 4], bar = (q0, w, y, q1, u, v, t) => p.add(cube, limb(pt(q0, w, y), pt(q1, u, v), t), c, c, .3);
      bar(a, w0, y0, a, w1, y1, 1.1 - i * .1);
      if (i) { bar(a, w0, y0, b, w1, y1, .5); bar(b, w0, y0, a, w1, y1, .5); }
      bar(a, w1, y1, b, w1, y1, .7);
    }
  }
  p.box(mx, 49, mz, 13, 5, 13, CREAM, 0xFFD0A0, .5).box(mx, 77, mz, 5.5, 3.4, 5.5, CREAM, 0xFFD0A0, .5).add(cyl5, mtx(mx, 100, mz, 0, 0, 0, .5, 22, .5), RED, RED, .3);
}

// ── Enseignes ─────────────────────────────────────────────────────────────────
// Caissons lumineux, tubes au néon ou lanternes, en potence au coin de la façade, lisibles des deux côtés.
const PALE_ON = new Set([0xFFCC00, 0x00FFDD, 0x00FFAA]); // caissons clairs : lettres sombres
function _signs() {
  const p = _look.piles.bare, neon = [], plain = [];
  BLD.forEach((b, i) => {
    if (!b.k || b === SHOP) return;
    const s = Math.min(b.k.s, 2.6), words = ENSEIGNES.mots[Math.min(6, b.k.n)], w = [...words[i % words.length]], fc = b.k.f, [dx, dz] = DIRS[fc], H = w.length * s * 1.02 + .3, c = C(b.k.c), pale = i % 3 === 0;
    let y0 = Math.max(b.k.y - s / 2, 3.5);
    if (y0 + H > b.h - .3) y0 = Math.max(2.7, b.h - .3 - H);
    const u = edge(b), [x, z] = wallAt(b, fc, u, s * .55 + .32), [xa, za] = wallAt(b, fc, u, .16), yaw = Math.atan2(dx, dz), sides = [yaw + Math.PI / 2, yaw - Math.PI / 2], cy = y0 + H / 2;
    const at = (a, k, out, sc) => ({ m: mtx(x + Math.sin(a) * out, y0 + H - .15 - s * 1.02 * (k + .5), z + Math.cos(a) * out, 0, a, 0, s * sc), g: w[k] });
    for (const y of [y0 + .3, y0 + H - .3]) p.box(xa, y, za, dx ? .5 : .1, .1, dx ? .1 : .5, 0x3A3A58);
    if (b.sign === 'caissons') {
      const face = pale ? C(0xFFF0DC) : c, ink = pale ? c.clone().multiplyScalar(.5) : C(PALE_ON.has(b.k.c) ? 0x1A1030 : 0xFFF4E4);
      p.box(x, cy, z, dx ? s * 1.1 : .34, H, dx ? .34 : s * 1.1, 0x26263E);
      for (const a of sides) {
        p.box(x + Math.sin(a) * .18, cy, z + Math.cos(a) * .18, dx ? s * .98 : .03, H - .14, dx ? .03 : s * .98, face, face, pale ? .62 : .72);
        w.forEach((_, k) => plain.push({ ...at(a, k, .21, .86), c: ink }));
      }
    } else if (b.sign === 'tubes') {
      p.box(x, cy, z, dx ? s * 1.06 : .12, H, dx ? .12 : s * 1.06, 0x15132A);
      for (const a of sides) {
        const ox = Math.sin(a) * .1, oz = Math.cos(a) * .1;
        for (const e of [-1, 1]) {
          p.box(x + ox + (dx ? e * s * .53 : 0), cy, z + oz + (dx ? 0 : e * s * .53), .06, H, .06, c, c);
          p.box(x + ox, cy + e * H / 2, z + oz, dx ? s * 1.06 : .06, .06, dx ? .06 : s * 1.06, c, c);
        }
        w.forEach((_, k) => neon.push({ ...at(a, k, .13, 1), c }));
      }
    } else w.forEach((_, k) => {
      const y = y0 + H - .15 - s * 1.02 * (k + .5), lc = LANTERN[i % 3];
      p.add(ball, mtx(x, y, z, 0, 0, 0, s * .47, s * .44, s * .47), lc, lc, .55);
      for (const e of [-1, 1]) p.add(cyl, mtx(x, y + e * s * .45, z, 0, 0, 0, s * .2, .08, s * .2), 0x201628);
      for (const a of sides) plain.push({ ...at(a, k, s * .475, .62), c: C(i % 3 === 1 ? 0x7A1420 : 0x2A0A14) });
    });
  });
  neon.push({ m: mtx(RESTO.x, 4.85, RESTO.z + 5.2, 0, 0, 0, 2), c: C(0xFFC060), g: ENSEIGNES.restaurant });
  _look.flatAtlas = _atlas(false);
  glyphs(_glyphMat(_atlas(true), 'neon'), neon); glyphs(_glyphMat(_look.flatAtlas, 'plat'), plain);
}
// Réservoirs et climatiseurs, ou jardins ; un néon au bord des toits bas.
function _roofs() {
  const p = _look.piles.bare, leaf = _look.piles.leaf;
  BLD.forEach((b, i) => {
    if (b === SHOP) return;
    _seed = 4000 + i * 17; R();
    const top = b.h, c = C(b.t ? b.k?.c ?? pick(NEONS) : b.roof);
    if (!b.t || i % 3 === 0) for (const s of [-1, 1]) {
      p.box(b.x, top + .1, b.z + s * (b.d / 2 - .06), b.w, .12, .12, c, c);
      p.box(b.x + s * (b.w / 2 - .06), top + .1, b.z, .12, .12, b.d, c, c);
    }
    if (b.top || Math.max(Math.abs(b.x), Math.abs(b.z)) > 78 || b.w < 3.4) return;
    const X = () => b.x + R(-.5, .5) * (b.w - 2.2), Z = () => b.z + R(-.5, .5) * (b.d - 2.2);
    if (!b.garden) {
      const x = X(), z = Z();
      for (const [q, r] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.box(x + q * .55, top + .5, z + r * .55, .1, 1, .1, 0x3A3A58);
      p.add(cyl, mtx(x, top + 1.65, z, 0, 0, 0, .9, 1.4, .9), 0x6A5A78).add(cone, mtx(x, top + 2.55, z, 0, 0, 0, .95, .5, .95), 0x54466A);
      for (let j = 0; j < 3; j++) { const xx = X(), zz = Z(); p.box(xx, top + .4, zz, 1.1, .8, .8, 0x7A7890).add(cyl, mtx(xx, top + .82, zz, 0, 0, 0, .32, .08, .32), 0x2A2840); }
    } else {
      p.box(b.x, top + .06, b.z, b.w - 1, .12, b.d - 1, 0x2F5A3C);
      for (let j = 0; j < 7; j++) { const s = R(.35, .85); leaf.add(ico0, mtx(X(), top + s * .7, Z(), R(3), R(3), 0, s, s * .8, s), pick(LEAF), 0x20301c, .3); }
    }
  });
}

// ── Cerisiers ── quatre silhouettes : nuages, parasols, pleureurs, étagés
function _sakura(p, kind, H, M) {
  const add = (g, m, c, e, ek) => p.add(g, M.clone().multiply(m), c, e, ek), wood = (a, b, w) => add(cyl5, limb(a, b, w), BARK);
  const puff = (x, y, z, sx, sy, sz, i) => { const c = PINK[i % 5].clone().multiplyScalar(R(.82, 1)); add(i % 3 ? ico0 : ico, mtx(x, y, z, R(3), R(3), 0, sx, sy, sz), c, c, .32); };
  const bend = pick([-1, 1]) * R(.25, .55), P1 = V(bend * .5, H * .55, R(-.2, .2)), P2 = V(bend, H, R(-.3, .3));
  wood(V(0, -.2, 0), P1, .2); wood(P1, P2, .14);
  if (kind === 0) for (let i = 0; i < 6; i++) {
    const a = i * 1.1 + R(.5), r = i ? R(.9, 1.7) : 0, q = V(bend + Math.cos(a) * r, H + R(-.2, 1) + (i ? 0 : .8), Math.sin(a) * r);
    if (i) wood(P1, q, .07);
    const s = R(.75, 1.25); puff(q.x, q.y, q.z, s, s * .85, s, i);
  } else if (kind === 1) for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = Math.sqrt(i / 9) * H * .52, q = V(bend + Math.cos(a) * r, H + .7 - r * r * .07 + R(-.1, .2), Math.sin(a) * r);
    if (i % 2) wood(P2.clone().lerp(P1, .5), q, .06);
    puff(q.x, q.y, q.z, R(1, 1.4), R(.36, .5), R(1, 1.4), i);
  } else if (kind === 2) {
    puff(bend, H + .5, 0, 1.5, .8, 1.5, 0);
    for (let i = 0; i < 15; i++) {
      const a = i / 15 * TAU + R(.2), r = R(1.2, 1.9), l = R(1.4, H * .62), x = bend + Math.cos(a) * r, z = Math.sin(a) * r, c = PINK[i % 5].clone().multiplyScalar(.95);
      for (let k = 0; k < 4; k++) { const t = k / 3; add(ico0, mtx(x + Math.cos(a) * t * .35, H + .4 - t * l, z + Math.sin(a) * t * .35, 0, a, 0, .3 - t * .14, l * .2, .3 - t * .14), c, c, .32); }
    }
  } else for (let i = 0; i < 4; i++) {
    const y = H * (.55 + i * .17), a = i * 2.3 + R(1), r = i === 3 ? 0 : R(.8, 1.3), s = R(1.1, 1.6) * (1 - i * .12), q = V(bend * y / H + Math.cos(a) * r, y, Math.sin(a) * r);
    wood(V(bend * y / H * .9, y - .5, 0), q, .08);
    for (let k = 0; k < 3; k++) { const b = k * 2.1; puff(q.x + Math.cos(b) * s * .4, q.y + .15, q.z + Math.sin(b) * s * .4, s * .75, .3, s * .75, i + k); }
  }
}
function _trees() {
  const p = pile(), fallen = [], n = isLite() ? 14 : 34;
  TREES.forEach((t, i) => { _seed = 700 + i * 53; R(); _sakura(p, i % 4, t.h, mtx(t.x, 0, t.z, 0, i * 2.4, 0)); });
  p.mesh(_look.group, _look.leaf, true);
  _seed = 61;
  for (const t of TREES) for (let i = 0; i < n; i++) {
    const a = R(TAU), r = Math.sqrt(R()) * 3.6, s = R(.14, .26);
    fallen.push({ m: mtx(t.x + Math.cos(a) * r, .05 + R(.02), t.z + Math.sin(a) * r, 0, R(TAU), 0, s, 1, s * .75), c: pick(PINK) });
  }
  inst(_look.group, raw(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), fx(flat({ color: 0xffffff, ...two }), 'petale', { nor: 'totalEmissiveRadiance += diffuseColor.rgb*(.06+.1*uNight)+neon(vW)*diffuseColor.rgb*.6;' }), fallen).receiveShadow = true;
}

// ── Le restaurant ── toits courbes ; le tapis de la vitrine défile toujours (_plates)
function _restaurant() {
  const p = _look.piles.solid, { x: X, z: Z } = RESTO, AMBER = C(0xFFAA33), RED = 0x9A2A2A, WOOD = 0x5A3228;
  const box = (x, y, z, w, h, d, c, e, ek) => p.box(X + x, y, Z + z, w, h, d, c, e, ek);
  const lantern = (x, y, z) => { p.add(ball, mtx(X + x, y, Z + z, 0, 0, 0, .36, .414, .36), 0xFF4A2A, 0xFF4A2A, .75); for (const q of [-1, 1]) p.add(cyl, mtx(X + x, y + q * .396, Z + z, 0, 0, 0, .162, .07, .162), 0x20141C); };
  const roof = (y, w, d, h, [iw, id]) => {
    for (let i = 0; i < 7; i++) { const t = i / 6, k = 1 - t, q = k * k * .55 + k * .45; box(0, y + t * h, 0, mix(iw, w, q), h / 7 + .06, mix(id, d, q), C(RED).multiplyScalar(.75 + .3 * t)); }
    for (const s of [-1, 1]) {
      for (const q of [-1, 1]) p.add(cone, mtx(X + s * (w / 2 - .1), y + .35, Z + q * (d / 2 - .1), q * .5, 0, -s * .5, .16, .9, .16), RED);
      box(0, y - .12, s * d / 2, w, .08, .08, AMBER, AMBER, .8); box(s * w / 2, y - .12, 0, .08, .08, d, AMBER, AMBER, .8);
    }
  };
  // Creux derrière la porte : on la traverse (colliders : city.js)
  const WALL = 0x4A2A38;
  for (const s of [-1, 1]) { box(s * 5, 3.5, 0, 3, 7, 10, WALL); box(s * 2.5, 1.95, 4.9, 2, 3.9, .2, WALL); }
  box(0, 3.5, -3.5, 7, 7, 3, WALL); box(0, 5.45, 1.5, 7, 3.1, 7, WALL);
  for (let i = -3; i <= 3; i++) box(i * 2.1, i ? 3.5 : 5.5, 5, .22, i ? 7 : 3, .18, RED);
  box(0, 5.6, 5.02, 12.6, .2, .16, RED);
  roof(7, 17.5, 13.5, 1.6, [10.5, 7.5]);
  box(0, 9.2, 0, 9, 1.4, 6.4, 0x4A2A38); box(0, 9.2, 3.22, 8, .7, .06, AMBER, AMBER, .6);
  roof(9.9, 13, 10, 1.7, [3, 1.4]);
  p.add(ball, mtx(X, 12, Z, 0, 0, 0, .4), AMBER, AMBER, .8);
  // porte, rideau, et la salle qu'on entrevoit : les vagues de levelRestaurant.js, un comptoir
  for (const s of [-1, 1]) box(s * 1.65, 1.9, 5.1, .3, 3.8, .2, WOOD);
  box(0, 3.8, 5.1, 3.9, .2, .24, WOOD);
  for (let i = 0; i < 4; i++) box((i - 1.5) * .76, 3.15, 5.36, .7, .95, .04, 0x7A1C2C, 0x7A1C2C, .3);
  box(0, 3.66, 5.36, 3.2, .07, .07, WOOD);
  box(0, .02, 1.5, 7, .04, 7, 0x3E3670, 0x3E3670, .35);
  box(0, .55, -1.3, 5.4, 1.1, .9, 0x443C68, 0x443C68, .3); box(0, 1.13, -1.3, 5.6, .08, 1, AMBER, AMBER, .8);
  for (let i = 0; i < 7; i++) box(-2.1 + i * .7, 1.42, -1.5, .2, .5, .2, 0x222222, [0x33FF99, 0xFF3388, 0x33CCFF, 0xFFCC33, 0xAA66FF][i % 5], .7);
  const waves = shader(`varying vec3 vW; uniform float uT; void main() {
    float u = (vW.x-vW.z)*.055, v = vW.y/4.6; vec3 c = vec3(.02, .012, .05);
    for (int i = 0; i < 5; i++) { float f = float(i), w = sin(u*(.55+f*.32)*6.2831+uT*(.05+f*.035)*6.2831+f*2.3)*(.14-f*.013);
      c += smoothstep(.055, .03, abs(v-(.2+f*.16+w)))*mix(vec3(.12, .3, 1.), vec3(.7, .1, 1.), .5+.5*sin(f*1.9+uT*.12)); }
    gl_FragColor = vec4(c, 1.);${OUT} }`, two);
  const pan = (x, z, w, ry) => { const m = new THREE.Mesh(plane, waves); m.position.set(X + x, 1.95, Z + z); m.rotation.y = ry; m.scale.set(w, 3.9, 1); _look.group.add(m); };
  pan(0, -1.98, 7, 0); pan(-3.48, 1.5, 7, Math.PI / 2); pan(3.48, 1.5, 7, Math.PI / 2);
  _look.doors = [-1, 1].map(s => {
    const g = new THREE.Group(), q = pile();
    q.box(0, 1.85, 0, 1.52, 3.7, .04, AMBER, AMBER, .85);
    for (const x of [-.72, 0, .72]) q.box(x, 1.85, .03, .07, 3.7, .04, WOOD);
    for (const y of [.12, 1.35, 2.55]) q.box(0, y, .03, 1.52, .07, .04, WOOD);
    q.mesh(g, _look.solidMat, false);
    g.position.set(X + s * .76, 0, Z + 5.25); _look.group.add(g);
    return g;
  });
  for (const s of [-1, 1]) {
    box(s * 4.1, 1.35, 5.08, 3.6, 1.9, .08, 0xFFC878, 0xFFB050, .7);
    for (const q of [-1, 0, 1]) box(s * 4.1 + q * 1.8, 1.35, 5.16, .1, 1.95, .06, WOOD);
    lantern(s * 2.1, 3, 5.6); lantern(s * 6.2, 5.9, 6); lantern(s * 8.2, 6.2, 6.2);
  }
  _look.plates = inst(_look.group, cube, new THREE.MeshBasicMaterial(), Array.from({ length: 12 }, (_, i) => ({ m: mtx(0, -9, 0), c: C([0xFF6688, 0x88FFCC, 0xFFD966][i % 3]) })));
}
function _plates() {
  for (let i = 0; i < 12; i++) {
    const s = i < 6 ? -1 : 1, x = (i % 6 * .72 + T * .35) % 4.32 - 2.16, k = clamp((1.8 - Math.abs(x)) / .3, .001, 1);
    _look.plates.setMatrixAt(i, mtx(RESTO.x + s * 4.1 + x * s, .72, RESTO.z + 5.2, 0, 0, 0, .5 * k, .1 * k, .3 * k));
  }
  _look.plates.instanceMatrix.needsUpdate = true;
}

// ── La supérette vide et l'écran géant ────────────────────────────────────────
// L'intérieur est creusé dans la vitre : quatre murs, un plafond de néons, des rayons, personne.
const _storeMat = w => shader(`varying vec2 vUv; varying vec3 vW, vE; uniform float uT, uNight, uW; ${HASH}
  vec3 rayon(vec2 q) {
    float y = q.y*1.02, x = q.x*1.55; vec2 i = vec2(floor(x), floor(y));
    float h = hash(i+5.), b = step(abs(fract(x)-.5), .36)*step(fract(y), .56+.28*hash(i+1.))*step(.13, fract(y))*step(.16, h);
    vec3 c = h < .4 ? vec3(1., .36, .5) : h < .58 ? vec3(.16, .72, .66) : h < .78 ? vec3(1., .7, .2) : vec3(.4, .4, .95);
    return mix(vec3(.8, .79, .88), c*.9, b)-(1.-step(.13, fract(y)))*vec3(.34, .36, .28);
  }
  void main() {
    vec2 p = vec2((vUv.x-.5)*uW, vUv.y*2.9); vec3 d = normalize(vE); d.z = min(d.z, -.02);
    float tb = -4.2/d.z, ty = d.y > 0. ? (2.9-p.y)/d.y : -p.y/d.y, tx = d.x > 0. ? (uW*.5-p.x)/d.x : (-uW*.5-p.x)/d.x, t = min(tb, min(abs(ty), abs(tx)));
    vec3 h = vec3(p, 0.)+d*t, c;
    if (t == tb) c = rayon(h.xy);
    else if (t == abs(ty)) {
      if (d.y > 0.) c = vec3(.75, .78, .85)+step(abs(fract(h.x*.5)-.5), .16);
      else { vec2 q = floor(h.xz*1.3); c = mix(vec3(.62, .65, .74), vec3(.8, .82, .9), mod(q.x+q.y, 2.)); }
    } else c = rayon(vec2(h.z, h.y))*.8;
    c *= 1.05-.1*t/6.;
    c = mix(c, vec3(.16, .14, .24), min(1., step(abs(fract(p.x/uW*floor(uW/1.9))-.5), .03)+step(2.78, p.y)+step(p.y, .1)));
    gl_FragColor = vec4(c*(1.-.06*step(.985, hash(vec2(floor(uT*9.), 2.))))*(.6+.35*uNight), 1.);${OUT}
  }`, {}, `varying vec2 vUv; varying vec3 vW, vE;
  void main() { vUv = uv; vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; vE = transpose(mat3(modelMatrix))*(w.xyz-cameraPosition); gl_Position = projectionMatrix*viewMatrix*w; }`, { uW: f(w) });
function _shop() {
  if (!SHOP) return;
  const p = _look.piles.solid, b = SHOP, s = SCREEN;
  const front = (cx, cz, w, yaw) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.9), _storeMat(w)), sx = Math.sin(yaw), cs = Math.cos(yaw);
    m.position.set(cx + sx * .14, 1.75, cz + cs * .14); m.rotation.y = yaw; _look.group.add(m);
    [0xFF4FA0, 0xFFF4E8, 0x7A3CFF].forEach((c, i) => p.box(cx + sx * .2, 4.35 - i * .32, cz + cs * .2, w + .3, .3, .3, c, c, .8, yaw));
    p.box(cx + sx * .7, 3.4, cz + cs * .7, w + .3, .12, 1.4, 0x3A3658, undefined, 1, yaw);
  };
  front(b.x, b.z + b.d / 2, b.w, 0); front(b.x + b.w / 2, b.z + 1.5, b.d - 3, Math.PI / 2);
  p.box(s.x, s.y, s.z - .35, s.w + .6, s.h + .6, .6, 0x26243E);
  for (const q of [-3, 3]) { p.box(s.x + q, s.y - s.h / 2 - .8, s.z - .4, .3, 1.8, .3, 0x3A3A5C); p.add(cyl5, limb(V(s.x + q, s.y + 1.5, s.z - .5), V(s.x + q, b.h, s.z - 4), .09), 0x3A3A5C); }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), _look.ad);
  m.position.set(s.x, s.y, s.z); _look.group.add(m);
}

// ── La rue meublée ────────────────────────────────────────────────────────────
function _furniture() {
  const { solid: p, bare: n, high } = _look.piles;
  // lampadaires : un, deux ou trois globes
  POSTS.forEach(({ x, z, h, c: hex }, i) => {
    const c = C(hex), k = 1 + i % 3;
    n.add(cyl5, mtx(x, h * .36, z, 0, 0, 0, .08, h * .72, .08), 0x44446A).add(cyl, mtx(x, .15, z, 0, 0, 0, .28, .3, .28), 0x34345A);
    for (let j = 0; j < k; j++) {
      const a = j / k * TAU + i, r = k > 1 ? .42 : 0, y = h * .72 + (k > 1 ? .1 : .3), gx = x + Math.cos(a) * r, gz = z + Math.sin(a) * r;
      if (r) n.add(cyl5, limb(V(x, y - .5, z), V(gx, y, gz), .04), 0x44446A);
      n.add(ball, mtx(gx, y + .1, gz, 0, 0, 0, .3), c.clone().lerp(WHITE, .35), c.clone().lerp(WHITE, .25), .9);
    }
  });
  // distributeurs
  VEND.forEach((q, i) => {
    const [dx, dz] = DIRS[q.fc], yaw = Math.atan2(dx, dz);
    for (let k = 0; k < q.n; k++) {
      const o = (k - (q.n - 1) / 2) * 1.25, M = mtx(q.x + (dx ? 0 : o), 0, q.z + (dx ? o : 0), 0, yaw, 0, 1), a = (x, y, z, w, h, d, c, e, ek) => p.add(cube, M.clone().multiply(mtx(x, y, z, 0, 0, 0, w, h, d)), c, e, ek);
      a(0, 1.05, 0, 1.15, 2.1, .85, [0xE8E4F0, 0xD83A4A, 0x3A6AE0, 0xF0C040][(i + k) % 4]); a(0, 1.42, .44, .98, 1.05, .04, 0xF4F8FF, 0xDDEBFF, .8);
      for (let r = 0; r < 3; r++) for (let s = 0; s < 5; s++) { const c = [0xFF5A7A, 0x40C8B0, 0xFFB030, 0x6A7CFF, 0x9A4AE0, 0x58B848][(r * 5 + s * 3 + i + k) % 6]; a((s - 2) * .18, 1.1 + r * .32, .48, .1, .21, .05, c, c, .4); }
      a(0, .38, .44, .8, .26, .04, 0x14121F); a(.4, .78, .45, .12, .12, .04, 0x40FFB0, 0x40FFB0);
    }
  });
  // poteaux et câbles
  for (const [x, z] of POLES) {
    high.add(cyl, mtx(x, 4.6, z, 0, 0, 0, .13, 9.2, .13), 0x5E5876).box(x, 8.6, z, 1.7, .1, .1, 0x5E5876).box(x, 7.7, z, 1.2, .1, .1, 0x5E5876);
    high.add(cyl, mtx(x + Math.sign(x) * .42, 6.8, z, 0, 0, 0, .26, .8, .26), 0x7C7694);
  }
  const wire = (a, b, sag, steps, w, each) => { let l = a; for (let i = 1; i <= steps; i++) { const t = i / steps, q = a.clone().lerp(b, t); q.y -= sag * 4 * t * (1 - t); high.add(cube, limb(l, q, w), 0x15121F); each?.(q, i); l = q; } };
  for (const s of [-1, 1]) {
    const l = POLES.filter(q => Math.sign(q[0]) === s);
    for (let i = 1; i < l.length; i++) {
      const a = l[i - 1], b = l[i];
      if (b[1] - a[1] <= 32) for (const [o, y] of [[-.8, 8.65], [0, 8.65], [.8, 8.65], [-.55, 7.75], [.55, 7.75]]) wire(V(a[0] + o, y, a[1]), V(b[0] + o, y, b[1]), .7 + i % 3 * .2, 7, .045);
    }
  }
  for (const z of [-34, 20.5, 48]) if (POLES.filter(q => q[1] === z).length === 2) for (const o of [-.2, .2]) wire(V(-6.6, 8, z + o), V(6.6, 8, z + o), .8, 7, .045);
  // lanternes en travers de l'avenue
  for (const [z, y] of [[-13, 5.6], [-17.5, 5.9]]) {
    const a = V(-7, y, z), b = V(2.6, y, z - .8);
    for (const q of [a, b]) high.add(cyl5, mtx(q.x, y / 2, q.z, 0, 0, 0, .07, y, .07), METAL);
    wire(a, b, .8, 12, .035, (q, i) => { const c = [0xFF5A2A, 0xFFB040, 0xFF4F9A][i % 3]; if (i < 12) high.add(ball, mtx(q.x, q.y - .36, q.z, 0, 0, 0, .25, .3, .25), c, c, .85); });
  }
  // feux du carrefour : mâts dans les tas, ampoules à part (_lights)
  const bulbs = _look.bulbs = [];
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const x = sx * 5.9, z = sz * 5.9;
    p.add(cyl5, mtx(x, 2.8, z, 0, 0, 0, .08, 5.6, .08), METAL).box(x - sx * 1.1, 5.4, z, 2.4, .1, .1, METAL).box(x - sx * 1.9, 5.15, z, 1.3, .46, .3, 0x1A1828).box(x, 2.6, z - sz * .16, .4, .8, .26, 0x1A1828);
    for (const q of [-1, 1]) {
      [0x20FF90, 0xFFC020, 0xFF3040].forEach((c, i) => bulbs.push({ m: mtx(x - sx * 1.9 + (i - 1) * .4, 5.15, z + q * .17, 0, 0, 0, .13), c: C(c), i, car: true }));
      [0xFF3040, 0x20FF90].forEach((c, i) => bulbs.push({ m: mtx(x, 2.78 - i * .36, z - sz * .16 + q * .15, 0, 0, 0, .13), c: C(c), i, car: false }));
    }
  }
  _look.lights = inst(_look.group, ball, new THREE.MeshBasicMaterial(), bulbs);
  if (TORII) _shrine(p, ...TORII);
  for (const b of BRIDGES) {
    const M = mtx(b.x, 0, b.z, 0, b.ry, 0), a = (x, y, z, w, h, d, c, e, ek) => p.add(cube, M.clone().multiply(mtx(x, y, z, 0, 0, 0, w, h, d)), c, e, ek), k = Math.max(2, Math.floor(b.len / 10));
    a(0, b.h, 0, b.len, .28, b.d, 0x5A5480); a(0, b.h - .17, 0, b.len, .05, .3, 0xFFD0A0, 0xFFC080, .8);
    for (const s of [-1, 1]) {
      a(0, b.h + .2, s * (b.d / 2 + .02), b.len, .16, .08, b.c, b.c, .9); a(0, b.h + 1.05, s * (b.d / 2 - .05), b.len, .07, .07, 0x8A84B0);
      for (let i = 0; i <= b.len / 2; i++) a(-b.len / 2 + i * 2, b.h + .6, s * (b.d / 2 - .05), .06, .9, .06, 0x8A84B0);
    }
    for (let i = 0; i <= k; i++) a(-b.len / 2 + i * b.len / k, b.h / 2, 0, .42, b.h, .42, 0x4A4570);
  }
}
function _shrine(p, x, z) {
  const RED = 0xE0402E;
  for (const s of [-1, 1]) {
    p.add(cyl, limb(V(x + s * 1.75, -.1, z), V(x + s * 1.45, 4.1, z), .17), RED).add(cube, mtx(x + s * 1.35, 4.42, z, 0, 0, s * .09, 2.9, .3, .5), 0x2A2038);
    p.add(cyl, mtx(x + s * 1.9, .5, z - 5, 0, 0, 0, .14, 1, .14), 0x8A86A0).box(x + s * 1.9, 1.25, z - 5, .5, .5, .5, 0xFFC070, 0xFFA040, .8).add(hood, mtx(x + s * 1.9, 1.65, z - 5, 0, 0, 0, .8, .3, .8), 0x8A86A0);
  }
  p.box(x, 4.12, z, 4.6, .26, .34, RED).box(x, 3.3, z, 3.9, .22, .24, RED).box(x, 3.7, z, .4, .6, .1, 0x2A2038);
  for (let i = 0; i < 4; i++) p.box(x, .05, z - 1.2 - i * 1.1, 1.5 - i % 2 * .3, .12, .8, 0x7C7892);
  p.box(x, .35, z - 6, 2.4, .7, 1.8, 0x6A6684).box(x, 1.3, z - 6.1, 1.6, 1.3, 1.1, 0x5A3228).box(x, 1.25, z - 5.53, .9, .9, .05, 0xFFC070, 0xFFA040, .8).add(hood, mtx(x, 2.3, z - 6, 0, 0, 0, 2.5, .8, 2.1), 0x3A5A6A);
}

// ── Le train et le dirigeable ─────────────────────────────────────────────────
const RAIL_Y = 12.2, TRAIN_S = 11, TRAIN_GAP = 9;
function _train() {
  const p = _look.piles.high, w = pile(), q = LINE, l = 5.2, [ox, oz] = q.at(0);
  _look.pillars = [];
  for (let i = 0; i < 5; i++) {
    const z = (i - 2) * (l + .35);
    w.box(0, 1.15, z, 1.9, 1.9, l, 0xE8E4F2).box(0, .5, z, 1.94, .22, l, 0xC81EFF, 0xC81EFF, .8).box(0, 1.2, z + l / 2, 1.5, 1.1, .05, 0x101024);
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) w.box(s * .97, 1.45, z + (k - 1.5) * l / 4.3, .03, .72, l / 5.4, 0xFFF0C8, 0xFFE0A0, .95);
  }
  for (const s of [-1, 1]) w.box(0, 1.2, s * (2.5 * (l + .35) + .02), 1.2, .28, .04, s > 0 ? 0xFFFFFF : 0xFF2030, s > 0 ? 0xFFFFFF : 0xFF2030);
  _look.train = w.mesh(_look.high, _look.solidMat, false);
  _look.train.rotation.y = q.yaw;
  p.box(ox, RAIL_Y - .25, oz, .9, .5, 260, 0x5A5680, undefined, 1, q.yaw);
  for (const s of [-.47, .47]) p.box(ox + q.nx * s, RAIL_Y - .3, oz + q.nz * s, .05, .07, 260, 0xAA00FF, 0xAA00FF, .9, q.yaw);
  for (let t = -120; t <= 120; t += 12) {
    const [x, z] = q.at(t);
    if (Math.min(Math.abs(x), Math.abs(z)) < 5.6 || busy(x, z, .5)) continue;
    p.box(x, RAIL_Y / 2, z, .7, RAIL_Y - .5, .7, 0x45426A, undefined, 1, q.yaw).box(x, RAIL_Y - .8, z, 2.2, .5, .8, 0x45426A, undefined, 1, q.yaw);
    _look.pillars.push([x, z]);
  }
  // un anneau de néon là où il entre dans un immeuble, un autre là où il en sort
  for (const b of BLD) {
    if (b.h < RAIL_Y) continue;
    let a = null, e = null;
    for (let t = -125; t <= 125; t += .25) { const [x, z] = q.at(t); if (Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2) { a ??= t; e = t; } }
    if (a !== null) for (const t of [a - .3, e + .3]) { const [x, z] = q.at(t); p.add(_look.hoop, mtx(x, RAIL_Y + 1.1, z, 0, q.yaw, 0), 0x00FFDD, 0x00FFDD, .8); }
  }
}
function _airship() {
  const p = pile(), g = _look.airship = new THREE.Group();
  p.add(ico, mtx(0, 0, 0, 0, 0, 0, 9, 3.1, 3.1), 0x8A7EC0).box(0, -3.1, 0, 3.6, .9, 1.3, 0x3A3658);
  for (const s of [-1, 1]) p.box(0, -3.1, s * .67, 3.2, .4, .04, 0xFFD890, 0xFFD890, .9).box(-8, s * 2, 0, 2.6, 2.4, .2, 0xC81EFF, 0xC81EFF, .35).box(-8, 0, s * 2, 2.6, .2, 2.4, 0xC81EFF, 0xC81EFF, .35);
  p.mesh(g, _look.solidMat, false);
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 3), _look.ad); m.position.set(.4, 0, s * 3.15); if (s < 0) m.rotation.y = Math.PI; g.add(m); }
  _look.group.add(g);
}

// ── Halos, balises, vapeur ────────────────────────────────────────────────────
// Plaques toujours face à la caméra : taille dans les deux premières colonnes de la matrice, force dans la troisième.
const _billboard = k => `varying vec2 vUv; varying vec3 vC, vI;
  void main() {
    vUv = uv*2.-1.; vec3 c = instanceMatrix[3].xyz; vI = c; vec4 v = viewMatrix*vec4(c, 1.);
    v.xy += position.xy*vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz))*${k}; v.z += .4; gl_Position = projectionMatrix*v;
    #ifdef USE_INSTANCING_COLOR
      vC = instanceColor*length(instanceMatrix[2].xyz);
    #else
      vC = vec3(1.);
    #endif
  }`;
function _glows() {
  const halo = [], beacon = [], add = (x, y, z, sx, sy, c, k) => halo.push({ m: mtx(x, y, z, 0, 0, 0, sx, sy, k), c: C(c) }), red = (x, y, z, s) => beacon.push({ m: mtx(x, y, z, 0, 0, 0, s) });
  for (const b of BLD) {
    if (b.k && b !== SHOP) { const [x, z] = wallAt(b, b.k.f, edge(b), 1), s = Math.min(b.k.s, 2.6); add(x, Math.max(b.k.y, 3.5) + b.k.n * s * .5, z, s * 4.4, b.k.n * s + s * 3.4, b.k.c, .5); }
    if (b.h > 26) {
      red(b.x, b.h + (b.top?.[1] ?? 0) + b.a + .2, b.z, 1);
      if (!b.top && b.w > 6) { red(b.x - b.w / 2 + .3, b.h + .3, b.z + b.d / 2 - .3, .8); red(b.x + b.w / 2 - .3, b.h + .3, b.z - b.d / 2 + .3, .8); }
    }
  }
  for (const { x, z, h, c } of POSTS) add(x, h * .72 + .3, z, 2.6, 2.6, c, .8);
  if (SHOP) { add(SCREEN.x, SCREEN.y, SCREEN.z, 19, 13, 0x9A70FF, .3); add(SHOP.x, 2.4, SHOP.z + SHOP.d / 2 + .6, 13, 7, 0xDDE4FF, .32); }
  for (const q of VEND) add(q.x, 1.5, q.z, 4.6, 4, 0xCFE0FF, .35);
  _seed = 77;
  for (let i = 0; i < 46; i++) { const a = R(TAU), r = R(130, 330); red(Math.cos(a) * r, R(34, 92), Math.sin(a) * r, 2.2); }
  red(MARK[0], 112, MARK[1], 3);
  inst(_look.group, plane, shader(`varying vec2 vUv; varying vec3 vC; uniform float uNight, uHal; ${OCT}
    void main() { float r = oct(vUv); gl_FragColor = vec4(vC*(.03*step(r, .62)+.045*step(r, .42)+.05*step(r, .24))*uHal*(.12+.88*uNight), 1.);${OUT} }`, glow, _billboard('1.')), halo).renderOrder = 3;
  inst(_look.group, plane, shader(`varying vec2 vUv; varying vec3 vI; uniform float uT, uNight; ${OCT}
    void main() {
      float r = oct(vUv), ph = fract(sin(vI.x*12.9+vI.z*7.3)*437.5), b = smoothstep(.2, 1., .5+.5*sin(uT*1.7+ph*6.283));
      gl_FragColor = vec4(vec3(1., .07, .05)*(step(r, .17)*1.6+step(r, .45)*.14+step(r, .8)*.05)*b*(.25+.75*uNight)*smoothstep(5., 22., distance(cameraPosition, vI)), 1.);${OUT}
    }`, glow, _billboard('3.2')), beacon).renderOrder = 4;
}
function _steam() {
  const l = [];
  _seed = 19;
  for (let i = 0, k = 0; i < 400 && k < 6; i++) {
    const x = R(-34, 34), z = R(-34, 34), m = Math.min(Math.abs(x), Math.abs(z));
    if (m > 4.4 && m < 5.6 || busy(x, z, .6) || Math.hypot(x, z) < 11) continue;
    k++;
    for (let j = 0; j < 9; j += 2) l.push({ m: mtx(x, .1, z, 0, 0, 0, 1, 1, j / 9 + .01) });
  }
  inst(_look.group, ico0, shader(`varying vec3 vW, vQ; uniform float uNight; ${GLOW}
    void main() {
      vec3 n = normalize(cross(dFdx(vQ), dFdy(vQ))); float l = .62+.38*dot(n, normalize(vec3(.3, 1., .4)));
      gl_FragColor = vec4((mix(vec3(.62, .56, .72), vec3(.2, .15, .4), uNight)+neon(vW)*.8)*l, .8);${OUT}
    }`, { transparent: true }, `varying vec3 vW, vQ; uniform float uT;
    void main() {
      vec3 c = instanceMatrix[3].xyz; float o = length(instanceMatrix[2].xyz), k = fract(uT*.1+o), s = sin(k*3.1416)*(.22+k*.5), a = uT*.4+o*30.;
      c.y += k*3.6; c.x += k*k*1.2+sin(o*40.)*.25; c.z += cos(o*40.)*.2;
      vec3 q = position; q.xz = mat2(cos(a), -sin(a), sin(a), cos(a))*q.xz; vec4 w = vec4(c+q*s, 1.); vW = c; vQ = w.xyz; gl_Position = projectionMatrix*viewMatrix*w;
    }`), l).renderOrder = 5;
}
// La pluie : des bâtonnets qui restent autour de la caméra et prennent la couleur des néons (rain.js ne garde que le son).
function _drops() {
  const n = isLite() ? 260 : 620, P = [], E = [], ix = [];
  _seed = 78;
  for (let i = 0; i < n; i++) {
    const a = [R(44), R(30), R(44)], b = i * 4;
    for (const q of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(...a); E.push(...q); }
    ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aEnd', new THREE.Float32BufferAttribute(E, 2)); g.setIndex(ix);
  const o = _look.drops = new THREE.Mesh(g, shader(`varying vec3 vW; uniform float uWet; ${GLOW}
    void main() { gl_FragColor = vec4(vec3(.42, .46, .72)+neon(vW)*1.5*exp(-max(vW.y, 0.)*.1), .62*uWet);${OUT} }`, { transparent: true, depthWrite: false, ...two }, `attribute vec2 aEnd; uniform float uT; varying vec3 vW;
    void main() {
      vec3 b = vec3(44., 30., 44.), p = position; p.y -= uT*21.; p.x += uT*1.2; p = mod(p-cameraPosition+b*.5, b)-b*.5+cameraPosition;
      float k = smoothstep(1.5, 5., distance(p, cameraPosition));
      p += normalize(cross(p-cameraPosition, vec3(0., 1., 0.)))*aEnd.x*.021*k; p.y += aEnd.y*.8*k; p.x -= aEnd.y*.045*k; vW = p; gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.);
    }`));
  o.frustumCulled = false; o.renderOrder = 7;
  _look.group.add(o);
}

// ── La rue ────────────────────────────────────────────────────────────────────
// De vrais triangles aux sommets décalés, chacun d'une seule teinte ; au-delà de 108 u, quatre grands panneaux lisses.
// aF : grain du triangle et 1 si facette ; aC : son centre.
function _streetGeo() {
  const S = 2.3, N = 94, O = -N * S / 2, P = [], F = [], K = [], pt = [];
  _seed = 41;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const e = i && j && i < N && j < N ? .34 : 0; pt.push([O + (i + R(-e, e)) * S, O + (j + R(-e, e)) * S]); }
  const tri = (a, b, c, w) => { const x = (a[0] + b[0] + c[0]) / 3, z = (a[1] + b[1] + c[1]) / 3, q = R(1); for (const v of [a, b, c]) { P.push(v[0], 0, v[1]); F.push(w ? q : .5, w); K.push(x, z); } };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * (N + 1) + i, a = pt[k], b = pt[k + 1], c = pt[k + N + 1], d = pt[k + N + 2];
    if (R(1) < .5) { tri(a, c, b, 1); tri(b, c, d, 1); } else { tri(a, c, d, 1); tri(a, d, b, 1); }
  }
  const q = -O, E = 900, box = (x0, z0, x1, z1) => { tri([x0, z0], [x0, z1], [x1, z0], 0); tri([x1, z0], [x0, z1], [x1, z1], 0); };
  box(-E, -E, E, -q); box(-E, q, E, E); box(-E, -q, -q, q); box(q, -q, E, q);
  const g = soup(P, null, P.map((v, i) => i % 3 === 1 ? 1 : 0));
  g.setAttribute('aF', new THREE.Float32BufferAttribute(F, 2)); g.setAttribute('aC', new THREE.Float32BufferAttribute(K, 2));
  return g;
}
const _streetMat = () => fx(new THREE.MeshPhongMaterial({ color: 0xffffff, shininess: 60, specular: 0x2A0C3A }), 'rue', {
  vpre: 'attribute vec2 aF, aC; varying vec2 vF, vC2;', vtx: 'vF = aF; vC2 = aC;',
  pre: `varying vec2 vF, vC2; uniform sampler2D uRef; uniform mat4 uRm; ${OCT}
    vec3 rs(vec2 q) { return texture2D(uRef, clamp(q, .002, .998)).rgb; }
    float pu(float x, float d) { float w = fwidth(x)+1e-4; return smoothstep(d*.5+w*.7, d*.5-w*.7, abs(fract(x)-.5))*(1.-smoothstep(.35, .8, w))+d*smoothstep(.35, .8, w); }
    float li(float d, float r) { float w = fwidth(d)+1e-4; return smoothstep(r+w*.7, r-w*.7, abs(d))*min(1., r*2./w+.25); }`,
  nor: `{
    const float RR = 5.;                                                                   // demi-largeur des avenues
    vec2 p = vW.xz, a = abs(p); float mi = min(a.x, a.y), ma = max(a.x, a.y), road = smoothstep(RR+.04, RR-.04, mi), r1 = vF.x;
    vec3 c = mix(vec3(.125, .085, .22), vec3(.058, .047, .105), road)*(.8+.4*r1), em = vec3(0.), vio = vec3(.095, .0, .6);
    c = mix(c, vec3(.34, .28, .5), li(mi-RR-.12, .12)); c = mix(c, vec3(.62, .36, .12), li(mi-RR-1.5, .13)*.8);
    // passage piéton : les quatre bras et les deux diagonales
    float arm = max(step(a.x, RR-.25)*step(RR+.7, a.y)*step(a.y, RR+4.1)*pu(p.x/1.15, .52), step(a.y, RR-.25)*step(RR+.7, a.x)*step(a.x, RR+4.1)*pu(p.y/1.15, .52));
    vec2 q = vec2(p.x+p.y, p.x-p.y)*.7071; float b1 = step(abs(q.y), 1.65), b2 = step(abs(q.x), 1.65)*(1.-b1);
    float ap = max(arm, (b1*pu(q.x/1.15, .52)+b2*pu(q.y/1.15, .52))*step(ma, RR+.05));
    ap = max(ap, road*step(RR+.3, ma)*max(step(a.x, RR)*li(a.y-RR-5., .2), step(a.y, RR)*li(a.x-RR-5., .2)));
    c = mix(c, vec3(.66, .62, .73), ap);
    // néons violets : bords et milieu des avenues, grille des 20 u
    em += vio*1.5*(li(mi-RR+.32, .06)*step(RR+.3, ma)+step(RR+10., ma)*li(mi, .09)*pu(ma/5., .5));
    vec2 g = abs(fract(p/20.+.5)-.5)*20.; em += (vec3(.03, .0, .11)*max(li(g.x, .05), li(g.y, .05))+vio*max(li(a.x-60., .11), li(a.y-60., .11)))*(1.-road);
    // le miroir
    vec4 rc = uRm*vec4(vW, 1.); vec2 ru = rc.xy/rc.w; vec3 rf = (rs(ru)*2.+rs(ru+vec2(0., .005))+rs(ru-vec2(0., .005)))/4.;
    float mask = .5+.25*uWet, k = mix(.13+.2*uWet, .92, mask)*(.34+.66*pow(1.-max(normalize(cameraPosition-vW).y, 0.), 2.2));
    vec2 ce = mix(p, vC2, vF.y); vec3 gl = neon(vec3(ce.x, 0., ce.y));
    c *= 1.-.45*mask;
    if (uWet > .01) {                                                                      // ronds de pluie à huit côtés
      vec2 cp = p*.55, ci = floor(cp); float hh = hash(ci), tt = fract(uT*.8+hh), o = oct(fract(cp)-.5-(vec2(hash(ci+3.), hash(ci+7.))-.5)*.3);
      em += (rf*.5+vec3(.1, .09, .2))*step(abs(o-tt*.33), .016)*(1.-tt)*uWet*step(vFogDepth, 30.);
    }
    diffuseColor.rgb = c; totalEmissiveRadiance += em*(1.-.5*mask)+gl*(c*1.5+.012)*(1.-.4*mask)+rf*k;
    gK = clamp(max(rf.r, max(rf.g, rf.b))*k*.9+max(em.b, 0.), 0., .8);
    if (uVx > .5) {                                                                        // sol en spirale
      float r = length(p), rg = smoothstep(.1, 1., sin(r*.4-atan(p.y, p.x)*3.-uT*1.3));
      diffuseColor.rgb = vec3(0.); totalEmissiveRadiance = mix(vec3(.0056, .0012, .022), vec3(.296, .022, .79), rg)*(1.-smoothstep(20., 140., r)*.35)+rf*k*.35; gK = .6;
    }
  }`,
});

// La carte des lueurs : un point par source, additionnés.
function _paintGlow() {
  const N = 1024, S = N / 200, cv = document.createElement('canvas'), x = cv.getContext('2d');
  cv.width = cv.height = N;
  x.fillStyle = '#000'; x.fillRect(0, 0, N, N); x.globalCompositeOperation = 'lighter';
  const spot = (px, pz, r, c, k) => {
    const X = (px + 100) * S, Y = (pz + 100) * S, q = x.createRadialGradient(X, Y, 0, X, Y, r * S), h = '#' + C(c).getHexString(), a = v => Math.round(clamp(v * k, 0, 1) * 255).toString(16).padStart(2, '0');
    q.addColorStop(0, h + a(1)); q.addColorStop(.25, h + a(.55)); q.addColorStop(.6, h + a(.16)); q.addColorStop(1, h + '00');
    x.fillStyle = q; x.fillRect(X - r * S, Y - r * S, r * S * 2, r * S * 2);
  };
  for (const { x: px, z, c } of POSTS) spot(px, z, 9, c, .85);
  for (const b of BLD) {
    if (b.k) spot(...wallAt(b, b.k.f, edge(b), 1.2), 7, b.k.c, .6);
    for (let s = 0; s < 4; s++) spot(...wallAt(b, s, 0, .6), 4.6, [0xFF9A40, 0xFFB46A, 0xFF5A90, 0xAFC8FF][Math.floor(b.s * 97 + s) % 4], .34);
  }
  spot(RESTO.x, RESTO.z + 6.5, 13, 0xFFA030, .95); spot(RESTO.x, RESTO.z, 13, 0xFFA030, .4);
  if (SHOP) {
    for (const u of [-2.5, 0, 2.5]) spot(SHOP.x + u, SHOP.z + SHOP.d / 2 + 2, 8, 0xCFDCFF, .55);
    for (const u of [-3, 0, 3]) spot(SHOP.x + SHOP.w / 2 + 2, SHOP.z + u + 1.5, 7, 0xCFDCFF, .5);
    spot(SCREEN.x, SCREEN.z + 8, 17, 0xC060FF, .5);
  }
  for (const q of VEND) spot(q.x + DIRS[q.fc][0], q.z + DIRS[q.fc][1], 5.5, 0xBFD6FF, .75);
  for (let i = -2; i < 1; i++) for (const z of [-13, -18]) spot(i * 3.4 + 1, z, 5, 0xFF7A3A, .45);
  if (TORII) spot(TORII[0], TORII[1] - 5, 6.5, 0xFFA850, .8);
  for (const t of TREES) spot(t.x, t.z, 5.5, 0xFF7AB0, .3);
  const t = U.uGl.value = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; _look.tex.push(t);
}

// ── Ciel ── couleurs d'écran, sans conversion, comme sky.js ; un soleil énorme aux bords francs, une lune, des étoiles
function _sky() {
  const m = _look.sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: U,
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }',
    fragmentShader: `varying vec3 vD; uniform vec3 sA, sB, sZ, sSun, sSunC, sMoon, uHaze; uniform float sVis, sR, sMoonK, uStar; ${HASH}
      vec3 lin(vec3 c) { return mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045, c)); }
      void main() {
        vec3 d = normalize(vD); float t = (d.y+1.)/2., y = max(d.y, 0.);
        vec3 k = t < .15 ? sA : t < .4 ? mix(sA, sB, (t-.15)/.25) : mix(sB, sZ, (t-.4)/.6); k = mix(k, uHaze, exp(-y*22.)*.85+exp(-y*5.)*.32);
        float a = acos(clamp(dot(d, sSun), -1., 1.)), m = acos(clamp(dot(d, sMoon), -1., 1.));
        k += sSunC*(exp(-a*6.)*.5+exp(-a*2.)*.14)*sVis;
        k = mix(k, mix(sSunC*vec3(1., 1.05, 1.1), vec3(1., .93, .66), smoothstep(-sR, sR, d.y-sSun.y)*.75), smoothstep(sR+.002, sR-.002, a)*sVis);
        vec2 sp = vec2(atan(d.z, d.x)*60., d.y*90.), si = floor(sp); float sh = hash(si);
        k += uStar*step(.965, sh)*smoothstep(.16, .02, length(fract(sp)-.5))*(.4+.6*hash(si+3.))*smoothstep(.15, .5, d.y)*vec3(.85, .88, 1.);
        k += vec3(.5, .5, .9)*(exp(-m*8.)*.3+exp(-m*2.4)*.08)*sMoonK; k = mix(k, vec3(1., .95, .86), smoothstep(.077, .073, m)*sMoonK);
        gl_FragColor = vec4(lin(clamp(k, 0., 1.)), 1.);${OUT}
      }`,
  }));
  m.renderOrder = -9; m.frustumCulled = false;
  // Au moment de dessiner : la brume du jardin des spores (gardenFx.js) est passée, l'horizon s'y accorde.
  m.onBeforeRender = () => _scr(U.uHaze.value, scene.fog.color);
  _look.group.add(m);
}

// Les néons éclairent aussi les personnages : leurs matières sont complétées sur place, et rendues au déchargement (certaines
// servent dans d'autres niveaux).
function _lightFolk(meshes) {
  const seen = new Set(), base = THREE.Material.prototype.onBeforeCompile;
  for (const g of meshes) g.traverse(o => {
    for (const m of [].concat(o.material ?? [])) {
      if (seen.has(m) || !m.isMeshPhongMaterial && !m.isMeshLambertMaterial || m.onBeforeCompile !== base) continue;
      seen.add(m); fx(m, 'gens', { nor: 'totalEmissiveRadiance += neon(vW)*(diffuseColor.rgb*.8+.1)*exp(-max(vW.y, 0.)*.2);' }); m.needsUpdate = true;
    }
  });
  _look.folk = seen;
}

// ── Cycle de vie ──────────────────────────────────────────────────────────────
// needsUpdate : la lune, éteinte à l'arrivée, a besoin d'une première carte d'ombre, sinon plus rien ne se dessine.
const _shadow = (l, size, far, bias) => { const s = l.shadow; s.mapSize.set(size, size); s.map?.dispose(); s.map = null; s.camera.far = far; s.camera.updateProjectionMatrix(); s.normalBias = bias; s.needsUpdate = true; };
const CLOUD_UP = 62;

// top : vue de dessus de la sortie du restaurant (city.js). Les câbles, le train et les lanternes, au-dessus de la rue, y sont
// cachés, et rien de fin n'y arrête la sonde.
export function dressCity({ buildings, trees, posts, bridges, restaurant, folk, petals, top }) {
  BLD = buildings; TREES = trees; POSTS = posts; BRIDGES = bridges; RESTO = restaurant; NPCS = folk.map(m => m.position);
  const lite = isLite();
  _look = {
    group: new THREE.Group(), high: new THREE.Group(), tex: [], petals, relay: {}, hoop: torus(1.75, .2, 5, 16),
    solidMat: _solidMat(), leaf: _leafMat(), wall: _wallMat(), piles: { solid: pile(), bare: pile(), high: pile(), leaf: pile() }, ads: makeAds(),
    was: { far: camera.far, map: sun.shadow.mapSize.x, shadowFar: sun.shadow.camera.far, bias: sun.shadow.normalBias, intensity: sun.shadow.intensity },
  };
  const L = _look, { group, piles } = L;
  scene.add(group, L.high);
  L.high.visible = !top;
  U.uAd.value = L.ads.texture;
  L.ad = shader(`varying vec2 vUv; uniform sampler2D uAd; uniform float uNight; void main() { gl_FragColor = vec4(texture2D(uAd, vUv).rgb*(.75+.35*uNight), 1.);${OUT} }`);
  // Le miroir : demi-résolution. En mode léger, une teinte unie (renderCityMirror).
  L.mirror = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }); L.flat = lite; U.uRef.value = L.mirror.texture;
  _askFont();

  _traits(); _places();
  _buildings(); _skyline(); _signs(); _roofs(); _trees(); _restaurant(); _shop(); _furniture(); _train(); _airship(); _glows(); _steam(); _drops(); _paintGlow(); _sky();
  L.street = new THREE.Mesh(_streetGeo(), _streetMat()); L.street.receiveShadow = true; L.street.frustumCulled = false; group.add(L.street);
  piles.solid.mesh(group, L.solidMat, true); piles.bare.mesh(group, L.solidMat, false); piles.high.mesh(L.high, L.solidMat, false); piles.leaf.mesh(group, L.leaf, false);
  L.piles = null;
  _lightFolk(folk);

  for (const q of VEND) { const l = q.n * .62, side = !!DIRS[q.fc][0]; addBoxCollider(q.x, q.z, side ? .45 : l, side ? l : .45, 2.1); }
  if (!top) {
    const post = (x, z, r, h) => addCircleCollider(x, z, r, h, group);
    for (const t of TREES) post(t.x, t.z, .22, t.h);
    for (const t of POSTS) post(t.x, t.z, .2, t.h * .72);
    for (const [x, z] of POLES) post(x, z, .16, 9);
    for (const [x, z] of L.pillars) post(x, z, .45, RAIL_Y);
    for (const sx of [-5.9, 5.9]) for (const sz of [-5.9, 5.9]) post(sx, sz, .12, 5);
    if (TORII) for (const s of [-1.7, 1.7]) post(TORII[0] + s, TORII[1], .2, 4);
    if (TORII) addBoxCollider(TORII[0], TORII[1] - 6, 1.2, .9, 2);
  }

  const moon = L.moon = new THREE.DirectionalLight(MOON, 0), c = moon.shadow.camera;
  moon.castShadow = true; moon.shadow.bias = -.0005; c.left = c.bottom = -90; c.right = c.top = 90; c.near = 1;
  scene.add(moon);
  _shadow(sun, 2048, 330, .05); _shadow(moon, 2048, 330, .05);
  camera.far = FAR; camera.updateProjectionMatrix();
  skyMesh.visible = starsMesh.visible = sunDisc.visible = sunHalo.visible = false;
  for (const k of clouds) { k.position.y += CLOUD_UP; k.material.depthWrite = false; }
  setRainBare(true);
  lockDayTime(_cycle(_u).h * CYCLE);
}

export function undressCity() {
  const L = _look;
  if (!L) return;
  _look = null;
  BLD = TREES = POSTS = BRIDGES = NPCS = []; SHOP = SCREEN = TORII = LINE = null;
  const kill = new Set([L.solidMat, L.leaf, L.wall, L.ad, L.hoop, L.mirror, L.ads, L.moon, ...L.tex]);
  for (const g of [L.group, L.high]) {
    g.traverse(o => { if (o.material) kill.add(o.material); if (o.geometry && !_shared.has(o.geometry)) kill.add(o.geometry); if (o.isInstancedMesh) kill.add(o); });
    scene.remove(g);
  }
  scene.remove(L.moon);
  for (const m of L.folk) { delete m.onBeforeCompile; delete m.customProgramCacheKey; m.needsUpdate = true; }
  kill.forEach(x => x.dispose());
  U.uGl.value = U.uRef.value = U.uAd.value = null;
  _shadow(sun, L.was.map, L.was.shadowFar, L.was.bias); sun.shadow.intensity = L.was.intensity; sun.shadow.autoUpdate = true;
  camera.far = L.was.far; camera.updateProjectionMatrix();
  skyMesh.visible = starsMesh.visible = sunDisc.visible = sunHalo.visible = true;
  for (const k of clouds) { k.position.y -= CLOUD_UP; k.material.depthWrite = true; }
  setRainBare(false);
}

export function setCitySpiral(on) { U.uVx.value = on ? 1 : 0; }
export function setCityDoor(k) { _look?.doors.forEach((g, i) => { g.position.x = RESTO.x + (i ? 1 : -1) * (.76 + 1.5 * k); }); }
export function setCityHour(u) { _u = u; } // mise au point : 0 premières lueurs, .17 soleil rasant, .36 coucher, .47 crépuscule, .75 nuit
export function cityPlaces() { return { SHOP, SCREEN, VEND, POLES, TORII, LINE, pillars: _look?.pillars }; }

// ── Lumière et image ──────────────────────────────────────────────────────────
const MOON = C(0x9FB4FF), VIOLET = C(0x9A8CFF), EMBER = C(0xFF7A4A);
const NIGHT = [0x3C2674, 0x553090, 0x24175A, 0x0A0822], DAWN = [0x74304E, 0xB4483E, 0x54204E, 0x180A2E]; // brume, horizon, milieu, zénith
const _dir = (o, e, a) => o.set(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
const _scr = (v, c) => { c2.copy(c).convertLinearToSRGB(); return v.set(c2.r, c2.g, c2.b); };
const _raw = (v, c) => v.set(c.r, c.g, c.b);
const _hex = h => t3.set((h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255);
const _lin = v => c2.setRGB(clamp(v.x, 0, 1), clamp(v.y, 0, 1), clamp(v.z, 0, 1)).convertSRGBToLinear();

// Le soleil sort à droite, glisse derrière la grande tour, se couche au bout de l'avenue ; la nuit suit sans que le jour vienne
// jamais. h : heure de sky.js (.71 crépuscule, .9 nuit) ; el, az : soleil ; dawn : premières lueurs, braise et prune.
function _cycle(u) {
  const v = u < .3 ? u + 1 : u, up = u < .3 || u > .8, night = up ? 1 - ss(v, .94, 1.06) : ss(u, .44, .56);
  return {
    h: mix(.71, .9, night), el: up ? mix(-9, 10.2, 1 - Math.pow(1 - clamp((v - .96) / .26, 0, 1), 2)) : mix(10.2, -9, ss(u, .3, .54)),
    az: -Math.PI / 2 + .84 * (up ? 1 - ss(v, .97, 1.3) : 0), dawn: up ? ss(v, .91, .99) * (1 - ss(v, 1.01, 1.11)) : 0,
  };
}
const _tint = (u, m, k, dim) => { const q = u.value; q.lerp(t3.set(m * 1.02, m * .98, m * 1.2), k).multiplyScalar(dim); };
const _luma = q => q.x * .35 + q.y * .45 + q.z * .2;

// Après updateDayNight (main.js).
export function updateCityLook(dt) {
  const L = _look;
  if (!L) return;
  T = U.uT.value += dt;
  _u = (_u + dt / CYCLE_S) % 1;
  _move(dt);

  const wet = U.uWet.value += ((isRaining() ? 1 : 0) - U.uWet.value) * Math.min(1, dt * 1.4), fog = scene.fog;
  L.drops.visible = wet > .01;
  const { h, el, az, dawn } = _cycle(_u), sa = U.sA.value, sb = U.sB.value, sz = U.sZ.value;
  lockDayTime(h * CYCLE);
  _raw(sa, skyMat.uniforms.botColor.value); _raw(sb, skyMat.uniforms.midColor.value); _raw(sz, skyMat.uniforms.topColor.value);
  _dir(sun.position, el * RAD, az).multiplyScalar(150);
  const w = ss(h, .712, .8), N = ss(h, .8, .88), dark = .58 + .42 * (1 - ss(el, -6, 6));
  ambLight.intensity = ambLight.intensity / .65 * 1.7 + .12; // .65 : main.js
  hemiLight.intensity *= 2.2;
  sun.intensity *= (1 - N) * ss(el, -5, 2);

  if (w > 0) {
    sa.lerp(_hex(NIGHT[1]), w); sb.lerp(_hex(NIGHT[2]), w); sz.lerp(_hex(NIGHT[3]), w); fog.color.lerp(_lin(_hex(NIGHT[0])), w);
    ambLight.color.lerp(_lin(_hex(NIGHT[1])), w * .8); ambLight.intensity = mix(ambLight.intensity, 1.15, w);
    hemiLight.color.lerp(VIOLET, w * .7); hemiLight.intensity = mix(hemiLight.intensity, .6, w);
  }
  if (dawn > 0) {
    sa.lerp(_hex(DAWN[1]), dawn); sb.lerp(_hex(DAWN[2]), dawn); sz.lerp(_hex(DAWN[3]), dawn); fog.color.lerp(_lin(_hex(DAWN[0])), dawn);
    ambLight.color.lerp(_lin(_hex(DAWN[2])), dawn * .8); ambLight.intensity = mix(ambLight.intensity, .6, dawn);
    hemiLight.color.lerp(_lin(_hex(DAWN[1])), dawn * .6); sun.color.lerp(EMBER, dawn);
  }
  if (wet > .01) {
    for (const u of [U.sA, U.sB, U.sZ]) _tint(u, _luma(u.value), wet * .42, 1 - .12 * wet);
    const m = _luma(_scr(t3, fog.color));
    fog.color.lerp(_lin(t3.set(m * 1.02, m * .96, m * 1.22)), wet * .4); sun.intensity *= 1 - .4 * wet;
  }
  fog.near = 22.5; fog.far = 92 - 14 * wet;
  renderer.setClearColor(fog.color);

  // Près de l'horizon, le disque descend plus vite que la lumière : il se couche avant qu'elle ne s'éteigne.
  _dir(U.sSun.value, (el < 9 ? 9 - (9 - el) * 1.35 : el) * RAD, az); U.sR.value = mix(.06, .13, 1 - ss(el, 6, 26)); U.sVis.value = ss(el, -7, -3) * (1 - .7 * wet);
  _scr(U.sSunC.value, sun.color); _dir(U.sMoon.value, 26 * RAD, -.62); U.sMoonK.value = N * (1 - .6 * wet); U.uStar.value = w * (1 - wet);
  U.uSky.value.setFromColor(_lin(t3.copy(sa)));
  U.uNight.value = dark; U.uNeon.value = (.08 + .92 * dark) * (L.flat ? 1.5 : 1); U.uHal.value = 1 + .7 * wet;
  U.uLit.value = mix(.04, mix(.2, .46, ss(h, .73, .83)), ss(dark, .05, .5));
  L.sky.position.copy(camera.position);

  sun.shadow.intensity = L.moon.shadow.intensity = mix(.55, 1, N);
  L.moon.intensity = 1.25 * N * (1 - dawn);
  relaySun(L.relay, dt, L.moon, U.sMoon.value, MOON, 150);
}

function _move() {
  const L = _look;
  L.ads.draw(T); _plates();
  const t = T % (TRAIN_S + TRAIN_GAP) / TRAIN_S;
  L.train.visible = t <= 1;
  if (t <= 1) { const [x, z] = LINE.at(mix(-170, 170, t)); L.train.position.set(x, RAIL_Y, z); }
  const a = T * .021 - 1.9;
  L.airship.position.set(Math.cos(a) * 44, 47 + Math.sin(T * .3) * 1.2, Math.sin(a) * 44); L.airship.rotation.y = -a - Math.PI / 2;
  // feux : voitures au vert 7,5 s, piétons 6 s puis clignotant
  const c = T % 18, car = c < 8 ? 2 : c < 15.5 ? 0 : 1, walk = c < 6 ? 1 : c < 8 ? (Math.sin(T * 9) > 0 ? 1 : -1) : 0, key = car * 3 + walk;
  if (key !== L.lightKey) {
    L.lightKey = key;
    L.bulbs.forEach((b, i) => L.lights.setColorAt(i, c2.copy(b.c).multiplyScalar(b.i === (b.car ? car : walk) ? 1 : .07)));
    L.lights.instanceColor.needsUpdate = true;
  }
}

// La scène vue depuis sous la rue, dessinée à demi-résolution juste avant l'image (main.js, après applyCamera) : c'est ce que
// le sol renvoie. Les cartes d'ombre de l'image précédente servent telles quelles.
const _under = new THREE.PerspectiveCamera(), _bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1), _size = new THREE.Vector2(), _clear = new THREE.Color(), _dim = new THREE.Color();
export function renderCityMirror() {
  const L = _look;
  if (!L) return;
  const was = renderer.getRenderTarget();
  if (L.flat) { // une façade sombre, comme en moyenne dans le vrai reflet
    renderer.getClearColor(_clear); const alpha = renderer.getClearAlpha();
    renderer.setClearColor(_dim.copy(scene.fog.color).multiplyScalar(.05), 1);
    renderer.setRenderTarget(L.mirror); renderer.clear(); renderer.setRenderTarget(was); renderer.setClearColor(_clear, alpha);
    return;
  }
  renderer.getDrawingBufferSize(_size).multiplyScalar(.5).round();
  if (L.mirror.width !== _size.x || L.mirror.height !== _size.y) L.mirror.setSize(_size.x, _size.y);
  camera.updateMatrixWorld(); camera.getWorldDirection(t3);
  const { x, y, z } = camera.position, auto = renderer.shadowMap.autoUpdate, petals = L.petals.visible;
  _under.position.set(x, -y, z); _under.up.set(0, 1, 0); _under.lookAt(x + t3.x, -y - t3.y, z + t3.z); _under.updateMatrixWorld();
  _under.projectionMatrix.copy(camera.projectionMatrix); _under.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  U.uRm.value.copy(_bias).multiply(_under.projectionMatrix).multiply(_under.matrixWorldInverse);
  L.street.visible = L.petals.visible = false; L.sky.position.copy(_under.position); renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(L.mirror); renderer.clear(); renderer.render(scene, _under); renderer.setRenderTarget(was);
  L.street.visible = true; L.petals.visible = petals; L.sky.position.copy(camera.position); renderer.shadowMap.autoUpdate = auto;
}
