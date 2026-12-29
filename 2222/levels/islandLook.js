// L'habillage de l'île (planche du 28/12, https://claude.ai/artifact/NmoMwyDCgax7he88Rx6NkU), posé en fin de load() par
// dressIsland, défait par undressIsland. Les lumières et les couleurs du lever et du coucher restent celles de sky.js et
// d'animateIsland ; ici : le soleil rond qui se lève aussi sur la mer, l'eau douce, le ciel de midi, la jungle, les
// cocotiers, la côte nord, les coraux et la lune.
// Le flash de la stèle (cinematics/monolithIsland.js) garde le vieux décor : setIslandLookPast cache tout sauf les arbres.
import * as THREE from 'three';
import { scene, camera, renderer, isFreeSpot } from '../world.js';
import { dayTime, CYCLE, sun, ambLight, hemiLight, skyMesh, skyMat, starsMesh, starsMat, sunDisc, sunHalo, sunSpriteMat, clouds, setSunAzimuthOffset } from '../sky.js';
import { addCircleCollider } from '../collision.js';
import { isLite } from '../quality.js';
import { hollowTree } from './forestLook.js';

const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
const { smoothstep: ss, lerp: mix, clamp } = THREE.MathUtils;
const C = h => new THREE.Color(h), V = (x, y, z) => new THREE.Vector3(x, y, z);
const D = new THREE.Object3D(), M = new THREE.Matrix4(), M2 = new THREE.Matrix4();
const c2 = C(0), t3 = V(0, 0, 0);

let _look = null;    // tout ce qui se défait au déchargement ; null hors de l'île
let _past = false;   // flash du passé de la stèle
let H = null;        // relief du niveau (H9)
let WL = 0.25;       // niveau de l'eau

// Tirages propres à l'habillage : ils ne décalent pas ceux du niveau.
let _seed = 1;
const R = (a = 1, b) => { _seed = _seed * 16807 % 2147483647; const r = _seed / 2147483647; return b === undefined ? r * a : a + r * (b - a); };

// ── Shaders ───────────────────────────────────────────────────────────────────
const f = (v = 0) => ({ value: v }), v3u = () => ({ value: V(0, 0, 0) });
const U = {
  uT: f(), uNz: f(null), sA: v3u(), sB: v3u(), sZ: v3u(), sSun: { value: V(0, 1, 0) }, sSunC: v3u(), sVis: f(), sDay: f(), sMoon: { value: V(0, 1, 0) }, sMoonK: f(),
  uLight: v3u(), uFogU: v3u(), uFogC: v3u(), uFogR: { value: new THREE.Vector2(1, 2) }, uMist: f(),
  uCau: f(1), uBio: f(), uGlow: f(), uTex: f(null), uRes: { value: new THREE.Vector2(1, 1) }, uPl: v3u(),
};

// Le bruit est lu dans une texture peinte une fois : recalculé à chaque pixel, il coûtait plus que tout le reste.
const NOISE = `
  uniform sampler2D uNz;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = p-i; return textureLod(uNz, (i+f*f*(3.-2.*f)+.5)/256., 0.).r; }
  float fbm(vec2 p) { return noise(p)*.55+noise(p*2.1+7.3)*.3+noise(p*4.3+1.7)*.15; }
`;
// H9 (island.js), à garder identique : l'eau et le sable en tirent la profondeur au pixel.
const RELIEF = `
  float h9(vec2 p) {
    float d = length(p);
    if (d >= 105.) { float t = min(1., (d-105.)/70.), k = max(0., 1.-length(p+102.)/13.); return -pow(t, .8)*9.+pow(k, 1.3)*18.; }
    float dv = length(p+vec2(0., 45.)), t = max(0., 1.-dv/95.);
    return pow(t, 1.25)*68.-pow(max(0., 1.-dv/20.), 1.5)*25.+(sin(p.x*.07+.7)*cos(p.y*.065+1.4)*1.8+sin(p.x*.18-.4)*cos(p.y*.16+2.1)*.7)*max(t, .2)+max(0., 1.-d/105.)*1.8;
  }
`;
const CAUSTICS = `
  float caus(vec2 p, float t) {
    p = mat2(.8, -.6, .6, .8)*p; vec2 q = mod(p*.62, 6.28318)-250., i = q; float c = 1.;
    for (int n = 0; n < 4; n++) { float s = t*.55*(1.-3.5/float(n+1)); i = q+vec2(cos(s-i.x)+sin(s+i.y), sin(s-i.y)+cos(s+i.x)); c += 1./length(vec2(q.x/(sin(i.x+s)/.005), q.y/(cos(i.y+s)/.005))); }
    c = 1.17-pow(c*.25, 1.4); return min(1.6, pow(abs(c), 8.));
  }
`;
// Le ciel, partagé par la coupole, l'eau et l'horizon : couleurs d'écran, sans conversion, comme sky.js.
const SKY = `
  uniform vec3 sA, sB, sZ, sSun, sSunC, sMoon; uniform float sVis, sDay, sMoonK;
  vec3 skyBase(vec3 d) {
    float t = (d.y+1.)/2.; vec3 k = t < .15 ? sA : t < .4 ? mix(sA, sB, (t-.15)/.25) : mix(sB, sZ, (t-.4)/.6);
    return mix(k, mix(vec3(.42, .68, .86), k, smoothstep(-.02, .55, d.y)), sDay);
  }
  vec3 skyGlow(vec3 d) {
    float a = acos(clamp(dot(d, sSun), -1., 1.)), m = acos(clamp(dot(d, sMoon), -1., 1.));
    return sSunC*(exp(-a*5.)*.42+exp(-a*1.9)*.13)*sVis+vec3(.55, .75, .85)*(exp(-m*7.)*.4+exp(-m*2.2)*.1)*sMoonK;
  }
`;

// Bouts de shader dans un matériau three. vtx : après begin_vertex ; nor : après la normale ; pre : fonctions du fragment.
// key : un nom par combinaison (clé du programme compilé). Vu de sous l'eau, ce qui dépasse de la surface se perd moins
// vite dans la brume.
function fx(m, key, { vtx = '', pre = '', nor = '' } = {}) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uT;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vtx}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 w = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nw = instanceMatrix*w;\n#endif\nvW = (modelMatrix*w).xyz; }');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform float uT, uCau, uBio, uGlow; uniform vec3 uLight;${pre}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n${nor}`)
      .replace('#include <fog_fragment>', `
        #ifdef USE_FOG
          float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
          if (cameraPosition.y < .1) fogFactor *= mix(1., .62, smoothstep(.2, 1.2, vW.y));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
        #endif`);
  };
  m.customProgramCacheKey = () => 'ile-' + key;
  return m;
}
const flat = o => new THREE.MeshPhongMaterial({ flatShading: true, ...o });
const two = { side: THREE.DoubleSide };
const plain = (o = {}) => fx(flat(o), 'plat' + (o.vertexColors ? 'c' : '') + (o.side ?? ''));
const leafMat = (sway = .05) => fx(flat({ ...two, vertexColors: true }), 'feuille' + sway, {
  vtx: `{ float w = length(position); transformed.y += sin(uT*1.4+instanceMatrix[3].x*.7+instanceMatrix[3].z*.5+w*2.)*${sway}*w*w; }`,
});
const basalt = () => fx(flat({ color: 0xffffff }), 'basalte', {
  pre: NOISE,
  nor: `diffuseColor.rgb *= .78+.45*noise(vW.xz*1.2+vW.y*.8);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16, .3, .12), smoothstep(.55, .95, inverseTransformDirection(normal, viewMatrix).y)*smoothstep(.45, .7, noise(vW.xz*.5))*.7);`,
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
const limb = (a, b, w, w2 = w) => {
  const d = b.clone().sub(a), l = d.length();
  D.position.copy(a).addScaledVector(d, .5); D.quaternion.setFromUnitVectors(UP, d.normalize()); D.scale.set(w, l, w2); D.updateMatrix();
  return D.matrix.clone();
};
// Réunit des géométries placées : [[géométrie, matrice, teinte ou couleur ?]…]
function join(list) {
  const P = [], N = [], K = [], v = V(0, 0, 0), nm = new THREE.Matrix3();
  for (const [g0, m, t = 1] of list) {
    const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, n = g.attributes.normal, c = t.isColor ? t : { r: t, g: t, b: t };
    nm.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
      K.push(c.r, c.g, c.b);
    }
  }
  return soup(P, K, N);
}
const white = g => { g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); return g; };
function inst(parent, geo, mat, list, shadow = true) {
  if (!list.length) return null;
  const o = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((l, i) => { o.setMatrixAt(i, l.m); if (l.c) o.setColorAt(i, l.c); });
  o.castShadow = shadow; o.receiveShadow = true; o.frustumCulled = false;
  parent.add(o);
  return o;
}
const posOf = (mesh, i) => { mesh.getMatrixAt(i, M); const e = M.elements; return [e[12], e[13], e[14], Math.hypot(e[4], e[5], e[6])]; };

// Palme ou fronde : nervure qui s'élève puis retombe, folioles par paires qui pendent (le long de +z).
function _frondGeo(n, w, droop, drop) {
  const P = [], K = [], at = u => [0, .62 * u - droop * u * u, u * (1 - .12 * u)];
  for (let i = 0; i < n; i++) {
    const u = .1 + i / n * .9, a = at(u), b = at(Math.min(1, u + .95 / n)), q = w * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(u, .8) * .93 + .06)), .7);
    for (const s of [-1, 1]) { tri(P, a, b, [s * q, (a[1] + b[1]) / 2 - q * drop, a[2] + .17]); const c = s > 0 ? 1.15 : .8; for (let k = 0; k < 9; k++) K.push(c * (k > 5 ? 1.1 : .9)); }
  }
  tri(P, [-.02, 0, 0], [.02, 0, 0], at(.55)); for (let k = 0; k < 9; k++) K.push(.8);
  return soup(P, K);
}
// Feuille en éventail : pétiole puis lames rayonnantes.
function _fanGeo() {
  const P = [], K = [], n = 13;
  tri(P, [-.02, 0, 0], [.02, 0, 0], [0, .16, .5]); for (let k = 0; k < 9; k++) K.push(.7);
  for (let i = 0; i < n; i++) {
    const a = (i / (n - 1) - .5) * 4.1, d = (u, e) => [Math.sin(a + e) * u * .5, .16 + (.1 * u - .16 * u * u), .5 + Math.cos(a + e) * u * .5];
    tri(P, [0, .16, .5], d(.72, -.13), d(1, 0), [0, .16, .5], d(1, 0), d(.72, .13)); for (let k = 0; k < 18; k++) K.push(k < 9 ? .85 : 1.15);
  }
  return soup(P, K);
}
// Feuille de bananier.
function _bladeGeo() {
  const w = [.05, .3, .42, .36, .2, 0], P = [], K = [], at = (i, s) => { const u = i / 5; return [s * w[i], u - .22 * u ** 3, .32 * u ** 3 + Math.abs(s) * w[i] * .35]; };
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { P.push(...at(i, 0), ...at(i, s), ...at(i + 1, s), ...at(i, 0), ...at(i + 1, s), ...at(i + 1, 0)); for (let k = 0; k < 18; k++) K.push(s > 0 ? 1.12 : .82); }
  return soup(P, K);
}

// ── Sol ───────────────────────────────────────────────────────────────────────
// Le même relief en maille plus fine, avec les couleurs du niveau ; le sable, l'herbe, les vieilles coulées de basalte,
// l'écume et les reflets du fond sont peints au pixel.
const ROCK = Math.pow(1 - 20 / 95, 1.25) * 68 * 5 / 6;
const _soilMat = () => fx(new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 3 }), 'sol', {
  pre: NOISE + RELIEF + CAUSTICS + 'float swell(vec2 p, float t) { float a = atan(p.y, p.x); return pow(.5+.5*sin(t*.55+noise(vec2(a*9., 2.))*3.+a*3.), 1.6); }',
  nor: `{
    vec2 p = vW.xz; float H0 = vW.y, dc = distance(vW, cameraPosition), near = 1.-smoothstep(12., 45., dc), r = length(p), dv = length(p+vec2(0., 45.)); vec3 c = diffuseColor.rgb;
    float filmK = 0., foamK = 0.;
    vec3 grass = H0 < .5 ? vec3(0.) : mix(vec3(.2, .45, .16), vec3(.14, .32, .12), clamp((H0-2.5)/36., 0., 1.))*(1.+(fbm(p*.13)-.5)*.55+(noise(p*vec2(3., 2.3))-.5)*.2*near);
    if (H0 < 8.) {
      float e = H0 < .7 ? 0. : smoothstep(2.1, 3.3, H0+(fbm(p*.22)-.5)*2.6);
      vec3 sand = vec3(.93, .79, .56)*(1.+(fbm(p*.09)-.5)*.16);
      float rp = sin(dot(p, vec2(.8, .6))*5.5+fbm(p*.35)*9.); sand *= 1.+rp*.035*near+(hash(floor(p*22.))-.5)*.09*near;
      if (H0 < .0) { float hb = smoothstep(.5, .62, fbm(p*.06+3.))*smoothstep(-1.2, -2.6, H0); sand = mix(vec3(.84, .8, .62)*(1.+rp*.06*near), vec3(.1, .27, .17), hb*.75); }
      c = mix(sand, grass, e);
    } else if (H0 < ${ROCK.toFixed(1)}) c = mix(c, grass, .7);
    float rk = r > 105. && H0 > .2 ? 1. : smoothstep(${(ROCK - 1.5).toFixed(1)}, ${(ROCK + 1.5).toFixed(1)}, H0+(fbm(p*.25)-.5)*5.);
    if (r < 105. ? H0 > 4. : H0 > .2) {
      float a = atan(p.x, p.y+45.), w = a+(fbm(vec2(dv*.06, a*2.))-.5)*.35, n = noise(vec2(w*4.4+76., 1.)), reach = mix(5., 26., hash(vec2(floor(w*4.4+76.5), 4.)));
      float tongue = step(r, 105.)*smoothstep(.44, .5, n)*smoothstep(reach-1.5, reach+1.5, H0), k = max(tongue, rk);
      float rope = .72+.5*noise(vec2(w*70., dv*.35))*noise(vec2(w*24., dv*1.1+4.)); vec3 bas = mix(vec3(.075, .066, .075), vec3(.17, .085, .06), smoothstep(.55, .8, fbm(p*.1+20.)))*rope*1.5;
      bas = mix(bas, grass*.75, smoothstep(.56, .74, fbm(p*.5+9.))*(1.-rk)*.8); c = mix(c, bas, k*.95);
    }
    c = mix(c, vec3(.12, .36, .13)*(.8+.5*fbm(p*.6)), smoothstep(17., 11., dv+(fbm(p*.4)-.5)*5.));
    if (H0 > .0 && H0 < 1.6 && r > 40.) {
      float s = swell(p, uT), up = .25+.17*s, g = max(.008, length(vec2(h9(p+vec2(.4, 0.))-h9(p-vec2(.4, 0.)), h9(p+vec2(0., .4))-h9(p-vec2(0., .4))))/.8);
      float hh = h9(p)+(noise(p*.8)-.5)*.03, d = (up-hh)/g;
      c *= mix(1., .62, 1.-smoothstep(.42, .56, hh+(noise(p*.5)-.5)*.05));
      filmK = smoothstep(0., .3, d); foamK = smoothstep(0., .03, d)*smoothstep(.34+.12*noise(p*.9), .3+.1*noise(p*.9), d);
    }
    if (uCau > .5 && H0 < .2 && cameraPosition.y < .25) { float dp = .25-H0; c *= .9+caus(p, uT)*.8*smoothstep(0., .7, dp)*exp(-dp*.13)*clamp(dot(uLight, vec3(.4)), 0., 1.); }
    c = mix(c, vec3(.56, .93, .85), filmK*.5); c = mix(c, vec3(.95, .97, .95), foamK*.9); diffuseColor.rgb = c;
    diffuseColor.rgb *= 1.-.8*foamK*uBio; totalEmissiveRadiance += vec3(.03, .36, .5)*foamK*uBio*(.4+noise(p*4.));
  }`,
});
function _soil() {
  const n = isLite() ? 200 : 300, g = new THREE.PlaneGeometry(460, 460, n, n).rotateX(-Math.PI / 2), p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = H(x, z); p.setY(i, h);
    const sl = Math.min(1, Math.hypot(H(x + .5, z) - H(x - .5, z), H(x, z + .5) - H(x, z - .5)) * .45) * .5;
    let r, q, b, t;
    if (h < 0) { t = clamp(-h / 9, 0, 1); r = mix(.05, .02, t); q = mix(.35, .15, t); b = mix(.38, .28, t); }
    else if (h < 2.5) { t = h / 2.5; r = mix(.85, .8, t); q = mix(.78, .72, t); b = mix(.6, .52, t); }
    else if (h < ROCK) { t = (h - 2.5) / (ROCK - 2.5); r = mix(.2, .14, t); q = mix(.45, .32, t); b = mix(.16, .12, t); }
    else { t = clamp((h - ROCK) / (76 - ROCK), 0, 1); r = mix(.3, .22, t); q = mix(.24, .17, t); b = mix(.2, .15, t); }
    c.set([mix(r, .28, sl), mix(q, .22, sl), mix(b, .18, sl)], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, _soilMat()); m.receiveShadow = true;
  _look.group.add(m);
}

// ── Eau ───────────────────────────────────────────────────────────────────────
// Jusqu'à l'horizon. De dessus : dégradé doux, écume au bord, brisants au large, colonne de lumière sous l'astre. De
// dessous : la surface relit l'image déjà dessinée (île, ciel, soleil) et la déforme.
const _seaMat = () => new THREE.ShaderMaterial({
  uniforms: U, transparent: true, side: THREE.DoubleSide, depthWrite: false,
  vertexShader: 'varying vec3 vW; void main() { vW = (modelMatrix*vec4(position, 1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW, 1.); }',
  fragmentShader: `varying vec3 vW; uniform float uT, uBio, uMist; uniform vec3 uLight, uFogU, uFogC, uPl; uniform vec2 uFogR, uRes; uniform sampler2D uTex;
  ${NOISE}${RELIEF}${SKY}
  float wv(vec2 p) { return noise(p*.3+vec2(uT*.2, uT*.13))+.4*noise(p*.8-vec2(uT*.28, uT*.2)); }
  // La traînée de l'astre à y radians sous l'horizon : elle s'effile vers nous.
  float glint(vec3 L, float R0, vec2 d, float y) {
    float e = asin(clamp(L.y, -1., 1.)), Y = .3+max(e, 0.)*.9, w = sqrt(max(0., R0*R0-min(e, 0.)*min(e, 0.)))*1.05*(1.-smoothstep(0., 1., y/Y)*.8)*step(y, Y);
    vec2 q = normalize(L.xz); float da = atan(q.x*d.y-q.y*d.x, dot(q, d));
    return smoothstep(1., .35, abs(da+sin(y*60.-uT*1.1)*.012)/max(w, 1e-3))*.75;
  }
  void main() {
    vec2 p = vW.xz; vec3 to = cameraPosition-vW; float ds = length(to), r = length(p), a = atan(p.y, p.x); vec3 v = to/ds;
    if (cameraPosition.y < vW.y) {
      float e = .4, w0 = wv(p); vec2 o = vec2(w0-wv(p+vec2(e, 0.)), w0-wv(p+vec2(0., e)))*8.; float fe = fwidth(w0)+.006;
      float lum = (smoothstep(.86-fe, .86+fe, w0)*.8+smoothstep(.98-fe, .98+fe, w0)*.6)*smoothstep(.22, .05, fe), fa = 1./(1.+ds*.045);
      vec3 k = texture2D(uTex, clamp(gl_FragCoord.xy/uRes+o*vec2(uRes.y/uRes.x, 1.)*.034*fa, .002, .998)).rgb;
      k = mix(k, uFogU*1.25, .2); k = k*(1.+lum*.5*fa)+(k*.5+uFogU*.5)*lum*.3*fa;
      gl_FragColor = vec4(mix(k, uFogU, smoothstep(14., 85., ds)*.92), 1.); return;
    }
    float h = r < 232. ? h9(p) : -9.-(r-232.)*.02, dp = .25-h, z = max(dp, 0.); vec2 E = vec2(.5, 0.);
    float sh = dp/max(.009, length(vec2(h9(p+E)-h9(p-E), h9(p+E.yx)-h9(p-E.yx))));
    vec2 dir = normalize(-v.xz); float y = asin(clamp(v.y, 0., 1.));
    vec3 c0 = vec3(.5, .93, .84), c1 = vec3(.24, .82, .79), c2 = vec3(.09, .62, .72), c3 = vec3(.04, .4, .58);
    vec3 b = z < 2. ? mix(c0, c1, z/2.) : mix(mix(c1, c2, clamp((z-2.)/2.6, 0., 1.)), c3, clamp((z-4.6)/4., 0., 1.));
    b = mix(b, vec3(.03, .32, .52), smoothstep(170., 420., r)*.7)*uLight*1.02;
    float al = mix(mix(.4, .8, smoothstep(0., 6., z)), 1., smoothstep(170., 225., r));
    al = mix(al, 1., smoothstep(.34, .12, v.y)*smoothstep(.06, .5, dp)*.97); al = mix(al, 1., smoothstep(35., 100., ds)*smoothstep(.3, 1.5, dp)*.72);
    vec3 hd = normalize(vec3(-v.x, .012, -v.z)); float low = (1.-smoothstep(.2, .6, sSun.y))*sVis;
    vec3 k = mix(b, skyBase(hd)*vec3(.78, .86, .9)+b*.12, max(smoothstep(60., 700., ds)*.35, low*mix(.22, .62, smoothstep(15., 260., ds))));
    if (sVis > 0.) { float g = glint(sSun, .2, dir, y)*low; k = mix(k, sSunC*1.04, g*.88); al = max(al, g*.88); }
    if (sMoonK > 0.) { float g = glint(sMoon, .11, dir, y)*sMoonK; k = mix(k, vec3(.72, .86, .9), g*.7); al = max(al, g*.7); }
    float fo = 0.; // à 105 u, le relief a une marche : l'écume s'y efface au lieu d'être coupée net
    if (dp > 0. && r < 150.) {
      float fr = fract(sh/16.+uT*.075+noise(vec2(a*9., 2.))*.95+a*.5), wd = .1*smoothstep(17., 4., sh)*(.55+.6*noise(p*.35)), aa = max(.012, fwidth(sh)/16.*1.4);
      fo = smoothstep(.0, aa, fr)*smoothstep(wd+aa*1.5, wd+aa*.5, fr)*step(.02, wd)*min(1., wd/aa)*smoothstep(.0, 5., abs(r-105.)); fo = max(fo, smoothstep(.1, .3, sh)*smoothstep(1.25, 1.05, sh));
    }
    { float rb = 152.+8.*sin(a*5.)+5.*sin(a*11.+1.), sg = smoothstep(.0, .5, sin(a*7.+.6)+.5*sin(a*3.)), dd = (r-rb)/7., t = fract(uT*.07+noise(vec2(a*14., 5.))), q = dd+t;
      float wd = .3*sg*(1.-t*t)*(.6+.6*noise(p*.4)), aa = max(.03, fwidth(dd)*1.4); fo = max(fo, smoothstep(.0, aa, q)*smoothstep(wd+aa*1.5, wd+aa*.5, q)*step(.03, wd)*min(1., wd/aa)); }
    // Le sillage de la sonde : des ronds qui s'éloignent.
    if (uPl.z > 0.) { float dl = length(p-uPl.xy); fo = max(fo, smoothstep(.55, .9, sin(dl*2.4-uT*4.))*min(1., exp(-dl*.4)*1.8)*uPl.z*.8*smoothstep(.0, .1, dp)); }
    vec3 fc = mix(vec3(1., 1., .98)*(uLight*.85+.12), vec3(.1, .5, .62), min(1., uBio*.85)); k = mix(k, fc, fo*.92); al = max(al, fo);
    if (uBio > 0.) k += vec3(.0, .5, .6)*uBio*pow(noise(p*2.4+uT*.15), 9.)*3.*smoothstep(60., 5., sh);
    al *= smoothstep(.0, .3, sh); // là où la plage est presque plate, le bord de la surface se voyait
    float m = smoothstep(uFogR.x, uFogR.y, ds)*uMist; k = mix(k, uFogC, m); al = mix(al, 1., m);
    gl_FragColor = vec4(k, al);
  }`,
});
const _size = new THREE.Vector2();
function _sea() {
  const m = _look.sea = new THREE.Mesh(new THREE.CircleGeometry(1400, 96).rotateX(-Math.PI / 2), _seaMat());
  m.position.y = WL; m.frustumCulled = false;
  m.renderOrder = -.5; // avant les autres transparences (sonde, tirs, pluie), après celles du récif (-1)
  m.onBeforeRender = () => {
    if (camera.position.y >= WL || renderer.getRenderTarget()) return;
    renderer.getDrawingBufferSize(_size);
    let t = U.uTex.value;
    if (t?.image.width !== _size.x || t.image.height !== _size.y) {
      t?.dispose();
      t = U.uTex.value = new THREE.FramebufferTexture(_size.x, _size.y);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      U.uRes.value.copy(_size);
    }
    renderer.copyFramebufferToTexture(t);
  };
  _look.group.add(m);
}

// ── Cocotiers ─────────────────────────────────────────────────────────────────
// À la place exacte des palmiers du niveau (courbés, touffus, en éventail), plus des bosquets et des solitaires sur la plage.
const BARK = [0x9A7850, 0x8A6A42, 0xA88860].map(C), FROND = [0x2A8A30, 0x3A9A38, 0x1E7A28, 0x4AAA40].map(C);
function _palms(meshes, S, free) {
  const palms = [], extra = [], tr = meshes[0], beach = isLite() ? .5 : 1;
  for (let i = 0; i < tr.count; i++) {
    tr.getMatrixAt(i, M);
    const e = M.elements, h = Math.hypot(e[4], e[5], e[6]), ux = e[4] / h, uz = e[6] / h;
    palms.push({ x: e[12] - ux * h / 2, z: e[14] - uz * h / 2, h, a: Math.atan2(ux, uz), c: FROND[i % 4], i });
  }
  // Devant la stèle, la vue reste dégagée : son flash s'y joue.
  const st = free.stele, sq = st && Math.hypot(st.x, st.z);
  const ok = (x, z, d) => {
    const h = H(x, z);
    if (h < .42 || h > 4 || !free.npc(x, z, 7) || !isFreeSpot(x, z, 0) || free.spawn(x, z) < 14 || [...palms, ...extra].some(p => Math.hypot(p.x - x, p.z - z) < d)) return false;
    if (!st) return true;
    const ax = x - st.x, az = z - st.z;
    return !((ax * st.x + az * st.z) / sq > 0 && Math.hypot(ax, az) < 42 && Math.abs(ax * st.z - az * st.x) / sq < 9);
  };
  const add = (x, z, h) => { extra.push({ x, z, h, a: Math.atan2(x, z) + R(-.6, .6), c: FROND[extra.length % 4], i: 100 + extra.length }); addCircleCollider(x, z, .2, H(x, z) + h * .6, _look.group); };
  const groves = [];
  _seed = 77;
  for (let t = 0; groves.length < 8 * beach && t < 4000; t++) {
    const a = R(TAU), r = R(74, 92), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (H(x, z) < .5 || H(x, z) > 2.5 || Math.hypot(x, z - 95) < 20 || groves.some(c => Math.hypot(c[0] - x, c[1] - z) < 25)) continue; // la plage de la radio reste ouverte
    groves.push([x, z]);
    const n = 4 + Math.floor(R(4));
    for (let k = 0, u = 0; k < n && u < 90; u++) { const b = R(TAU), q = 6.5 * Math.sqrt(R()), X = x + Math.cos(b) * q, Z = z + Math.sin(b) * q; if (ok(X, Z, 2.4)) { add(X, Z, R(6, 11)); k++; } }
  }
  for (let t = 0, k = 0; k < 13 * beach && t < 4000; t++) {
    const a = R(TAU); let r = 104;
    while (r > 70 && H(Math.cos(a) * r, Math.sin(a) * r) < .45) r -= .5;
    r -= R(1, 4);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (r < 74 || !ok(x, z, 9) || Math.hypot(x, z - 95) < 14) continue;
    add(x, z, R(7, 11)); k++;
  }

  const wood = [], fr = [], fan = [], nut = [];
  for (const p of [...palms, ...extra]) {
    _seed = 1000 + p.i * 77; R(); R();
    const shore = Math.hypot(p.x, p.z) > 74, K = shore ? (p.i % 5 < 3 ? 'penche' : 'courbe') : ['courbe', 'touffu', 'courbe', 'eventail', 'courbe'][p.i % 5];
    const y0 = H(p.x, p.z) - .15, L = clamp(p.h * .4, 2.6, 4.2);
    const stem = (h, a, out, pow, n, w, l0, cnt) => {
      const at = u => V(p.x + Math.sin(a) * out * Math.pow(u, pow), y0 + h * (pow < 1 ? Math.pow(u, 1.45) : u), p.z + Math.cos(a) * out * Math.pow(u, pow));
      let q = at(0);
      for (let i = 1; i <= n; i++) { const b = at(i / n), s = w * (i === 1 ? 1.35 : 1.12 - i / n * .45); wood.push({ m: limb(q, b, s), c: BARK[(i + p.i) % 3] }); q = b; }
      const y1 = R(TAU), big = K === 'eventail' ? 1.15 : 1;
      for (let j = 0; j < cnt; j++) {
        const up = j % 4 === 3, l = l0 * R(.82, 1.12) * (up ? .72 : 1);
        (K === 'eventail' ? fan : fr).push({ m: mtx(q.x, q.y, q.z, up ? -.75 : R(-.28, .22), y1 + j / cnt * TAU + R(-.15, .15), R(-.15, .15), l * big, l, l), c: p.c.clone().multiplyScalar(R(.9, 1.25)) });
      }
      for (let j = 0; j < 4; j++) { const b = R(TAU); nut.push({ m: mtx(q.x + Math.sin(b) * .3, q.y - .25, q.z + Math.cos(b) * .3, 0, b, 0, R(.2, .27)) }); }
    };
    if (K === 'courbe') stem(p.h * .95, p.a, p.h * R(.3, .5), 1.9, 7, .19, L, 11);
    else if (K === 'penche') stem(p.h * .62, Math.atan2(p.x, p.z) + R(-.5, .5), p.h * .85, .85, 9, .2, L, 11);
    else if (K === 'eventail') stem(p.h * .85, p.a, p.h * .12, 1.4, 5, .18, L * .82, 13);
    else for (let k = 0; k < 3; k++) stem(p.h * [.62, .45, .34][k], p.a + k * 2.1, p.h * .24, 1.5, 5, .15, L * .82, 9);
  }
  const g = _look.group;
  inst(g, S.cyl, plain(), wood); inst(g, S.palm, leafMat(), fr); inst(g, S.fan, leafMat(), fan); inst(g, S.ico, plain({ color: 0x6A4526 }), nut);
}

// ── Jungle ────────────────────────────────────────────────────────────────────
// Mélangée par altitude : bananiers et banians en bas, fougères arborescentes et parasols en haut. Les porteurs vides de
// makeTree gardent position et collision ; d'autres arbres et des massifs bas épaississent le flanc, trouées comprises.
const _kindAt = (alt, n) => alt < .22 ? (n < 0 ? 'bananier' : 'banian') : alt < .62 ? (n < -.5 ? 'fougere' : n < .7 ? 'banian' : 'parasol') : n < .3 ? 'fougere' : 'parasol';
const _gap = (x, z) => Math.sin(x * .15 + 2) * Math.cos(z * .13 + .6) + .4 * Math.sin(x * .31 - z * .27);
function _sow(T, free, seed, n, [lo, hi], own, d, sp, gap) {
  const l = [];
  _seed = seed;
  for (let k = 0; l.length < n && k < 20000; k++) {
    const x = R(-92, 92), z = R(-102, 66), y = H(x, z);
    if (y < lo || y > hi || Math.hypot(x, z) > 100 || _gap(x, z) <= gap || free.spawn(x, z) < sp || !free.npc(x, z, sp * .45) || !isFreeSpot(x, z, 0)
      || T.some(t => Math.hypot(t.x - x, t.z - z) < own) || l.some(e => (e.x - x) ** 2 + (e.z - z) ** 2 < d * d)) continue;
    let near = T[0], nd = 1e9;
    for (const t of T) { const q = (t.x - x) ** 2 + (t.z - z) ** 2; if (q < nd) { nd = q; near = t; } }
    l.push({ x, y, z, h: near.h * R(.7, .98), c: near.c });
  }
  return l;
}
// past(i) : arbres que le flash de la stèle garde, dessinés en premier — il lui suffit de baisser `count`.
function _jungle(trees, S, free, past) {
  const T = trees.map((o, i) => { hollowTree(o); return { x: o.position.x, y: o.position.y, z: o.position.z, ...o.userData.tree, i }; });
  const lite = isLite(), thick = _sow(T, free, 610, lite ? 130 : 260, [4.5, 45], 3, 3.6, 11.5, -.5), low = _sow(T, free, 640, lite ? 220 : 520, [3.4, 46], 1.7, 1.9, 9, -.95);
  thick.forEach((t, k) => { t.i = T.length + k; addCircleCollider(t.x, t.z, .45, t.y + 4, _look.group); });
  const wood = [], blob = [], fr = [], bl = [], parts = [wood, blob, fr, bl], kept = T.filter(t => past(t.i)), others = [...T.filter(t => !past(t.i)), ...thick];
  const grow = t => {
    _seed = 500 + t.i * 91; R(); R();
    const alt = clamp((t.y - 4) / 34, 0, 1), K = _kindAt(alt, Math.sin(t.x * .09) + Math.cos(t.z * .08 + 1) + R(-.8, .8));
    const s = clamp(t.h / 6.6, .8, 1.25) * mix(1.15, .84, alt * alt), base = C(t.c), o = V(t.x, t.y - .2, t.z), at = (x, y, z) => V(x, y, z).multiplyScalar(s).add(o);
    const W = (a, b, w) => wood.push({ m: limb(a, b, w * s), c: C(0x5F4426).multiplyScalar(R(.85, 1.2)) });
    const B = (p, x, y) => blob.push({ m: mtx(p.x, p.y, p.z, R(-.15, .15), R(TAU), R(-.15, .15), x * s, y * s, x * s), c: base.clone().multiplyScalar(R(.9, 1.45)) });
    if (K === 'banian') {
      const h = R(4.6, 6), c = at(0, h * .55, 0);
      W(at(0, 0, 0), c, .5); W(at(.55, 0, .2), at(.15, h * .5, 0), .2); W(at(-.45, 0, -.35), at(-.1, h * .5, 0), .2);
      for (let j = 0; j < 5; j++) { const a = j / 5 * TAU + R(.5), q = R(1.9, 2.7), e = at(Math.cos(a) * q, h + R(-.3, .3), Math.sin(a) * q); W(c, e, .15); B(e.clone().add(V(0, .3 * s, 0)), R(1.5, 1.95), R(.6, .8)); }
      B(at(0, h + .9, 0), 2, .8);
    } else if (K === 'bananier') {
      for (let k = 0; k < 1 + t.i % 2; k++) {
        const a0 = R(TAU), x = k * Math.sin(a0) * 1.1, z = k * Math.cos(a0) * 1.1, c = at(x, R(1.7, 2.6) * (k ? .7 : 1), z);
        wood.push({ m: limb(at(x, 0, z), c, .24 * s), c: C(0x7C9446).multiplyScalar(R(.8, 1.1)) });
        for (let j = 0; j < 8; j++) { const l = R(2.3, 3.1) * s * (k ? .75 : 1); bl.push({ m: mtx(c.x, c.y - .1, c.z, j < 3 ? R(.15, .35) : R(.55, .95), a0 + j * 2.4, 0, l * .62, l, l * .9), c: C(0x63B03A).multiplyScalar(R(.7, 1.1)) }); }
      }
    } else if (K === 'fougere') {
      const h = R(3.6, 5.6), a = R(TAU), c = at(Math.sin(a) * .5, h, Math.cos(a) * .5), m = at(Math.sin(a) * .1, h * .5, Math.cos(a) * .1);
      W(at(0, 0, 0), m, .2); W(m, c, .15);
      for (let j = 0; j < 12; j++) { const up = j % 4 === 3, l = R(2.1, 2.7) * s * (up ? .6 : 1); fr.push({ m: mtx(c.x, c.y, c.z, up ? -.8 : R(-.25, .1), a + j / 12 * TAU, 0, l), c: C(0x4F9C3E).multiplyScalar(R(.75, 1.2)) }); }
    } else {
      const h = R(5.6, 7), k = at(R(-.4, .4), h * .6, R(-.4, .4));
      W(at(0, 0, 0), k, .26);
      for (let j = 0; j < 4; j++) { const a = j / 4 * TAU + R(.5), q = R(1.4, 2.1), e = at(Math.cos(a) * q, h + R(-.3, .4), Math.sin(a) * q); W(k, e, .11); B(e, R(1.35, 1.8), R(.45, .62)); }
      B(at(0, h + .7, 0), 1.8, .65);
    }
  };
  kept.forEach(grow);
  const n0 = parts.map(l => l.length);
  others.forEach(grow);
  low.forEach((t, i) => {
    _seed = 9000 + i * 37; R();
    const s = R(.8, 1.25), c = C(t.c), a = R(TAU), k = i % 3;
    if (k === 0) for (let j = 0; j < 9; j++) fr.push({ m: mtx(t.x, t.y - .05, t.z, -.55, a + j / 9 * TAU, 0, 1.9 * s), c: C(0x4F9C3E).multiplyScalar(R(.7, 1.1)) });
    else if (k === 1) for (let j = 0; j < 7; j++) bl.push({ m: mtx(t.x, t.y - .05, t.z, R(.2, .75), a + j * 2.4, 0, 1.05 * s, 2 * s, 1.7 * s), c: C(0x4FA035).multiplyScalar(R(.7, 1.1)) });
    else for (let j = 0; j < 3; j++) { const q = j ? R(.7, 1.1) : 0, w = R(.75, 1.15) * s; blob.push({ m: mtx(t.x + Math.cos(a + j * 2) * q, t.y + w * .45, t.z + Math.sin(a + j * 2) * q, R(-.2, .2), R(TAU), 0, w, w * .8, w), c: c.clone().multiplyScalar(R(1, 1.5)) }); }
  });
  const mats = [plain(), plain(), leafMat(), leafMat(.02)], geos = [S.cyl, S.ico, S.fern, S.blade];
  parts.forEach((l, i) => { const m = inst(_look.jungle, geos[i], mats[i], l); if (m) m.userData = { full: l.length, past: n0[i] }; });
  return T;
}

// ── Sous-bois et fleurs ───────────────────────────────────────────────────────
function _undergrowth(T, ferns, S, free) {
  const g = _look.group, spots = [], fr = [], bl = [], fan = [], lite = isLite(), open = (x, z) => spots.every(s => (s[0] - x) ** 2 + (s[1] - z) ** 2 >= 2.2);
  for (const mesh of ferns) for (let i = 0; i < mesh.count; i++) { const [x, , z] = posOf(mesh, i); if (H(x, z) > .7 && open(x, z)) spots.push([x, z]); }
  _seed = 320;
  for (let k = 0, n = 0; n < (lite ? 120 : 330) && k < 5000; k++) {
    const t = T[Math.floor(R(T.length))], a = R(TAU), q = R(1.2, 5.5), x = t.x + Math.cos(a) * q, z = t.z + Math.sin(a) * q, h = H(x, z);
    if (h < 3 || h > 41 || free.spawn(x, z) < 12 || !free.npc(x, z, 4) || Math.hypot(x, z) > 103 || !open(x, z)) continue;
    spots.push([x, z]); n++;
  }
  _seed = 321;
  spots.forEach(([x, z], i) => {
    const y = H(x, z) - .05, k = i % 5 < 2 ? 0 : i % 5 < 4 ? 1 : 2, s = R(.75, 1.2), a = R(TAU), col = C([0x3F9A3A, 0x55A83F, 0x2F8050][i % 3]);
    for (let j = 0; j < [8, 7, 6][k]; j++) {
      const c = col.clone().multiplyScalar(R(.8, 1.2));
      if (k === 0) fr.push({ m: mtx(x, y, z, -.45, a + j / 8 * TAU, 0, 1.25 * s), c });
      else if (k === 1) bl.push({ m: mtx(x, y, z, R(.25, .8), a + j * 2.4, 0, .75 * s, 1.35 * s, 1.2 * s), c });
      else fan.push({ m: mtx(x, y, z, -.7, a + j / 6 * TAU, 0, 1.35 * s), c });
    }
  });
  inst(g, S.fern, leafMat(), fr); inst(g, S.blade, leafMat(.02), bl); inst(g, S.fan, leafMat(), fan);

  const P = [], l = [], pal = [0x4F9A35, 0x68B03C, 0x3E8A38, 0x86BE46].map(C);
  for (let i = 0; i < 7; i++) { const a = i * 2.4, x = Math.cos(a) * .09, z = Math.sin(a) * .09, h = .3 + (i % 3) * .12, w = .035; tri(P, [x - z * .4 - w * Math.sin(a), 0, z + w * Math.cos(a)], [x + w * Math.sin(a), 0, z - w * Math.cos(a)], [x * 2.6, h, z * 2.6]); }
  _seed = 55;
  for (let k = 0; l.length < (lite ? 2500 : 7000) && k < 40000; k++) {
    const x = R(-104, 104), z = R(-104, 104), h = H(x, z);
    if (h < 2.9 || h > 42 || Math.hypot(x, z) > 103.5 || Math.sin(x * .16 + 1) * Math.cos(z * .14) + .5 * Math.sin(x * .33 + z * .29) < R(-1.1, .8)) continue;
    const s = R(.8, 1.5); l.push({ m: mtx(x, h - .03, z, 0, R(TAU), 0, s * 1.2, s, s * 1.2), c: pal[Math.floor(R(4))] });
  }
  inst(g, soup(P, null, P.map((_, i) => i % 3 === 1 ? 1 : 0)), new THREE.MeshLambertMaterial(two), l, false);
}

// Cinq larges pétales, à la place et dans la couleur des fleurs du niveau ; leurs tiges restent.
function _flowers([stems, petals, hearts]) {
  const P = [], K = [], a = [], b = [];
  for (let i = 0; i < 5; i++) {
    const t = i / 5 * TAU, q = (r, e, y) => [Math.sin(t + e) * r, y, Math.cos(t + e) * r];
    tri(P, q(.05, 0, 0), q(.62, -.62, .2), q(.72, 0, .1), q(.05, 0, 0), q(.72, 0, .1), q(.62, .62, .2), q(.62, -.62, .2), q(1, -.36, .24), q(.72, 0, .1), q(.72, 0, .1), q(1, .36, .24), q(.62, .62, .2), q(1, -.36, .24), q(1, .36, .24), q(.72, 0, .1));
    for (let k = 0; k < 45; k++) K.push(k < 18 ? .8 : 1.05);
  }
  const pt = Array.from({ length: petals.count }, (_, i) => posOf(petals, i)), stem = [];
  _seed = 40;
  for (let i = 0; i < hearts.count; i++) {
    const [x, y, z] = posOf(hearts, i), k = pt.findIndex(q => (q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2 < .5);
    if (k < 0) continue;
    const c = C(0), s = R(.34, .46), rx = R(-.5, .5), rz = R(-.5, .5);
    petals.getColorAt(k, c);
    a.push({ m: mtx(x, y, z, rx, R(TAU), rz, s), c }); b.push({ m: mtx(x, y + .1, z, rx, 0, rz, .035, .16, .035) });
    stems.getMatrixAt(i, M); stem.push({ m: M.clone() });
  }
  const g = _look.group;
  inst(g, stems.geometry.clone(), plain({ color: 0x4A8030 }), stem, false);
  inst(g, soup(P, K), fx(flat({ ...two, vertexColors: true }), 'fleur', { nor: 'totalEmissiveRadiance += diffuseColor.rgb*(.45+.4*uGlow);' }), a, false);
  inst(g, new THREE.CapsuleGeometry(1, .6, 3, 6), new THREE.MeshBasicMaterial({ color: 0xFFE27A }), b, false);
}

// ── Cratère et côte nord ──────────────────────────────────────────────────────
const BAS = [0x3E3840, 0x4A4148, 0x352F36, 0x5C4238].map(C);
function _craterGarden(S) {
  const g = _look.group, l = [], fr = [], bl = [], at = r => { const a = R(TAU); return [Math.sin(a) * r, -45 + Math.cos(a) * r]; };
  _seed = 90;
  for (let i = 0; i < 26; i++) { const [x, z] = at(R(6.3, 8)); l.push({ m: mtx(x, H(x, z), z, R(3), R(3), 0, R(.3, .8), R(.25, .5), R(.3, .8)), c: BAS[i % 4] }); }
  for (let i = 0; i < 60; i++) {
    const [x, z] = at(R(2.6, 14)), y = H(x, z) - .1, s = R(.8, 1.5), a0 = R(TAU);
    for (let k = 0; k < 8; k++) (i % 3 ? fr : bl).push({ m: i % 3 ? mtx(x, y, z, -.4, a0 + k / 8 * TAU, 0, 1.4 * s) : mtx(x, y, z, R(.3, .8), a0 + k * 2.4, 0, .8 * s, 1.6 * s, 1.3 * s), c: C([0x3FA046, 0x5CB848, 0x2C8A5A][i % 3]).multiplyScalar(R(.8, 1.2)) });
  }
  inst(g, S.ico, basalt(), l); inst(g, S.fern, leafMat(), fr); inst(g, S.blade, leafMat(.02), bl);
}
// Là où le bord de l'île coupe le cône : une falaise en strates, trois arches et des piliers dans la mer.
function _northCoast(S) {
  const A0 = 3.5, A1 = 5.95, n = 210, m = 16, P = [], K = [], st = [], cs = [0x6A5A52, 0x4B424A, 0x8A6650, 0x5C5058, 0x3E3840].map(C);
  const strata = y => cs[((Math.floor(y / 1.7) % 5) + 5) % 5];
  const pt = (i, j) => {
    const a = A0 + i / n * (A1 - A0), t = Math.max(H(Math.cos(a) * 104.4, Math.sin(a) * 104.4), .3) + .1, v = j / m, y = t * (1 - v) - 7 * v, led = Math.floor(y / 1.7), hh = Math.sin(led * 12.9 + 1) * 43758.5;
    const r = 104.2 + (j ? 1 + v * 3.6 + (hh - Math.floor(hh)) * 1.9 + Math.sin(a * 24 + led * .7) * .8 + Math.sin(a * 61) * .5 : 0);
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1), k = strata((a[1] + c[1]) / 2);
    tri(P, a, c, b, a, d, c); for (let q = 0; q < 6; q++) K.push(k.r, k.g, k.b);
  }
  const w = new THREE.Mesh(soup(P, K), fx(flat({ vertexColors: true, ...two }), 'strates', { pre: NOISE, nor: 'diffuseColor.rgb *= .85+.35*noise(vec2(vW.y*3., dot(vW.xz, vec2(.3))));' }));
  w.castShadow = w.receiveShadow = true; _look.group.add(w);
  _seed = 70;
  const blk = (x, y, z, s, sy) => st.push({ m: mtx(x, y, z, R(-.2, .2), R(3), R(-.2, .2), s, sy, s), c: strata(y).clone().multiplyScalar(R(.9, 1.15)) });
  for (const [a, rr, wd, h] of [[4.25, 116, 9, 11], [4.95, 121, 11, 14], [5.5, 115, 7, 8]]) {
    const cx = Math.cos(a) * rr, cz = Math.sin(a) * rr, tx = -Math.sin(a + .5), tz = Math.cos(a + .5);
    for (let i = 0; i <= 14; i++) {
      const q = (i / 14 - .5) * 2, y = h * Math.sqrt(Math.max(0, 1 - Math.abs(q) ** 2.6)), x = cx + tx * q * wd, z = cz + tz * q * wd;
      blk(x, y - 1, z, R(1.9, 2.5), R(1.4, 1.9));
      if (Math.abs(q) > .84) for (let y2 = y - 3; y2 > -6; y2 -= 2) blk(x + R(-.4, .4), y2, z, R(2.1, 2.7), 1.7);
    }
  }
  for (const [a, rr, h] of [[4.58, 124, 10], [5.22, 119, 7], [3.95, 118, 6], [5.75, 121, 5]]) for (let y = -6; y < h; y += 1.6) blk(Math.cos(a) * rr + R(-.3, .3), y, Math.sin(a) * rr + R(-.3, .3), mix(3, 1.3, clamp((y + 2) / (h + 2), 0, 1)) * R(.9, 1.1), 1.4);
  inst(_look.group, S.ico, basalt(), st);
}

// ── Laisse de mer ─────────────────────────────────────────────────────────────
function _litter(S, free) {
  const g = _look.group, star = [], shell = [], conch = [], wood = [], nut = [], sp = [], fp = [], q = (a, r, e, y) => [Math.sin(a + e) * r, y, Math.cos(a + e) * r];
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; tri(sp, [0, .22, 0], q(a, .36, -.63, .08), q(a, 1, 0, .06), [0, .22, 0], q(a, 1, 0, .06), q(a, .36, .63, .08)); }
  for (let i = 0; i < 8; i++) { const a = (i / 8 - .5) * 2.2, b = ((i + 1) / 8 - .5) * 2.2, m = q((a + b) / 2, 1.02, 0, .28); tri(fp, [0, 0, 0], q(a, 1, 0, .1), m, [0, 0, 0], m, q(b, 1, 0, .1)); }
  const cone = join([[new THREE.ConeGeometry(.34, 1, 7), mtx(0, .3, .3, 1.45, 0, 0, 1)], [new THREE.SphereGeometry(.42, 8, 6), mtx(0, .3, -.2, 0, 0, 0, 1), .92], [new THREE.SphereGeometry(.26, 8, 6), mtx(0, .34, -.55, 0, 0, 0, 1), 1.05]]);
  _seed = 200;
  for (let i = 0, k = 0; k < 170 && i < 9000; i++) {
    const a = R(TAU), r = R(62, 104), x = Math.cos(a) * r, z = Math.sin(a) * r, y = H(x, z);
    if (y < .32 || y > .95 || !free.npc(x, z, 3)) continue;
    k++;
    const s = R(.18, .34), ry = R(TAU);
    if (k % 5 === 0) star.push({ m: mtx(x, y, z, 0, ry, 0, s * 1.3), c: C([0xF2683C, 0xE8475A, 0xF7A541][k % 3]) });
    else if (k % 5 < 3) shell.push({ m: mtx(x, y, z, 0, ry, 0, s * .9), c: C([0xFFE3D0, 0xF7B8A8, 0xFFF4E0, 0xE8A0B0][k % 4]) });
    else if (k % 5 === 3) conch.push({ m: mtx(x, y, z, 0, ry, 0, s * 1.15), c: C([0xFFD9B8, 0xF29A86, 0xFFF0DC][k % 3]) });
    else if (k % 15 === 4) {
      const l = R(1.6, 3.4), d = V(Math.sin(ry), 0, Math.cos(ry)), p = V(x, y + .12, z);
      wood.push({ m: limb(p, p.clone().addScaledVector(d, l).add(V(0, R(-.02, .2), 0)), .15) }, { m: limb(p.clone().addScaledVector(d, l * .6), p.clone().addScaledVector(d, l * .75).add(V(R(-.6, .6), .55, R(-.6, .6))), .06) });
    } else nut.push({ m: mtx(x, y + .14, z, R(3), ry, 0, .2, .24, .2) });
  }
  inst(g, soup(sp), plain(two), star); inst(g, soup(fp), plain(two), shell); inst(g, cone, plain({ vertexColors: true }), conch); inst(g, S.cyl, plain({ color: 0xB8A68C }), wood); inst(g, S.ico, plain({ color: 0x7A5432 }), nut);
}

// ── Oiseaux de mer ────────────────────────────────────────────────────────────
// Blancs, bout des ailes gris : douze autour de la falaise, huit au large du point d'arrivée.
function _gulls() {
  const wing = s => soup([0, 0, -.16, 0, 0, .18, s * .75, .1, .02, s * .75, .1, .02, 0, 0, -.16, s * 1.5, 0, -.2], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, .25, .27, .3]);
  const data = [], none = Array.from({ length: 20 }, () => ({ m: new THREE.Matrix4() })), wm = new THREE.MeshLambertMaterial({ vertexColors: true, ...two });
  _seed = 31;
  for (let i = 0; i < 20; i++) { const n = i < 12; data.push({ s: R(.9, 1.3), cx: n ? R(-40, 40) : R(10, 80), cz: n ? R(-125, -95) : R(80, 125), q: R(10, 26), y: n ? R(16, 40) : R(9, 20), v: R(.12, .24) * (i % 2 ? 1 : -1), p: R(TAU) }); }
  const body = new THREE.SphereGeometry(.16, 6, 5).scale(1, 1, 2.6);
  _look.gulls = { data, meshes: [inst(_look.group, wing(-1), wm, none), inst(_look.group, wing(1), wm, none), inst(_look.group, body, new THREE.MeshLambertMaterial(), none)] };
}
function _flyGulls(T) {
  const { data, meshes } = _look.gulls;
  data.forEach((g, i) => {
    const a = g.p + T * g.v, q = Math.sin(T * 5 + g.p) * .45 * (.35 + .65 * Math.max(0, Math.sin(T * .5 + g.p))) + .12;
    D.rotation.order = 'YXZ'; D.position.set(g.cx + Math.cos(a) * g.q, g.y + Math.sin(T * .4 + g.p) * 1.5, g.cz + Math.sin(a) * g.q); D.rotation.set(0, -a + (g.v > 0 ? 0 : Math.PI), g.v > 0 ? .3 : -.3); D.scale.setScalar(g.s); D.updateMatrix();
    meshes[0].setMatrixAt(i, M2.multiplyMatrices(D.matrix, M.makeRotationZ(-q))); meshes[1].setMatrixAt(i, M2.multiplyMatrices(D.matrix, M.makeRotationZ(q))); meshes[2].setMatrixAt(i, D.matrix);
  });
  for (const m of meshes) m.instanceMatrix.needsUpdate = true;
}

// ── Récif ─────────────────────────────────────────────────────────────────────
// Cinq coraux, chacun en une géométrie, base en y = 0, hauteur ≈ 1.
const REEF_COLS = { cerveau: [0xF2C14E, 0xE88AA8, 0x8FD06A], table: [0x5FB8C9, 0xB07AE0, 0xF29A5A], eventail: [0xF0508A, 0xA855E0, 0xFF7A3C], tube: [0xFFC63A, 0x6E7BF2, 0xFF6F7D], cerf: [0xFF8A5C, 0xFFE9C8, 0xFF5D8F, 0x6FD9C8] };
const KINDS = Object.keys(REEF_COLS);
function _coralGeos() {
  const c = new THREE.CylinderGeometry(.7, 1, 1, 6), o = {};
  _seed = 17;
  o.cerveau = white(new THREE.IcosahedronGeometry(1, 3).scale(.8, .62, .8).translate(0, .4, 0));
  { const p = [[c, mtx(0, .25, 0, 0, 0, 0, .12, .5, .12), .7]];
    for (const [y, r, x, z] of [[.42, .95, 0, 0], [.68, .68, .2, .1], [.9, .42, -.05, -.12]]) p.push([new THREE.CylinderGeometry(1, .7, 1, 11), mtx(x, y, z, .06, y * 5, .05, r, .09, r), .85 + y * .3]);
    o.table = join(p); }
  { const p = [], go = (a, d, l, w, k) => { const b = a.clone().addScaledVector(d, l); p.push([c, limb(a, b, w, w * .6), .75 + b.y * .4]); if (k) for (const s of [-1, 1]) go(b, V(d.x * .75 + s * R(.35, .6), d.y * .85 + .12, R(-.06, .06)).normalize(), l * .74, w * .7, k - 1); };
    go(V(0, 0, 0), V(0, 1, 0), .3, .055, 4); go(V(0, .1, 0), V(.75, .65, .05).normalize(), .25, .04, 3); go(V(0, .1, 0), V(-.75, .65, -.05).normalize(), .25, .04, 3);
    o.eventail = join(p); }
  { const p = [];
    for (let i = 0; i < 8; i++) { const a = i * 2.4, r = .12 * Math.sqrt(i) * 1.5, h = R(.5, 1.05); p.push([new THREE.CylinderGeometry(.17, .11, 1, 8, 1, true), mtx(Math.cos(a) * r, h / 2, Math.sin(a) * r, Math.sin(a) * .22, 0, -Math.cos(a) * .22, 1, h, 1), .95], [new THREE.CircleGeometry(.15, 8).rotateX(-Math.PI / 2), mtx(Math.cos(a) * r * 1.45, h * .93, Math.sin(a) * r * 1.45, 0, 0, 0, 1), .18]); }
    o.tube = join(p); }
  { const p = [], go = (a, d, l, w, k) => { const b = a.clone().addScaledVector(d, l); p.push([c, limb(a, b, w), k ? .85 : 1.35]); if (k) for (let i = 0; i < 2 + (k > 1); i++) { const t = R(TAU); go(b, V(d.x + Math.cos(t) * .75, d.y + .25, d.z + Math.sin(t) * .75).normalize(), l * R(.65, .85), w * .72, k - 1); } };
    for (let i = 0; i < 3; i++) go(V(0, 0, 0), V(Math.cos(i * 2.1) * .55, 1, Math.sin(i * 2.1) * .55).normalize(), .36, .085, 2);
    o.cerf = join(p); }
  return o;
}
const _coralMat = brain => fx(flat({ vertexColors: true, ...two, flatShading: !brain }), 'corail' + brain, {
  pre: NOISE + CAUSTICS,
  nor: `${brain ? 'float gv = abs(sin(noise(vW.xz*3.2+vW.y*2.)*16.+vW.y*3.)); diffuseColor.rgb *= .55+.6*smoothstep(.12, .5, gv);' : ''}
    float cd = max(0., .25-vW.y); if (uCau > .5) diffuseColor.rgb *= 1.+caus(vW.xz+vW.y*.4, uT)*.9*exp(-cd*.12)*clamp(dot(uLight, vec3(.4)), 0., 1.);
    totalEmissiveRadiance += diffuseColor.rgb*uGlow*(.35+.65*smoothstep(.0, 1., noise(vW.xz*.7+uT*.25)));`,
});
function _reef(corals) {
  const g = _look.group, mounds = [], rocks = [], put = [], by = Object.fromEntries(KINDS.map(k => [k, []]));
  _seed = 88;
  for (let k = 0; k < 9000 && mounds.length < 42; k++) {
    const a = R(TAU), r = R(110, 152), x = Math.cos(a) * r, z = Math.sin(a) * r, h = H(x, z);
    if (h > -1.6 || Math.hypot(x + 102, z + 102) < 18 || Math.hypot(x - 72, z - 112) > 60 && mounds.length < 18 || mounds.some(m => Math.hypot(m.x - x, m.z - z) < 7)) continue;
    mounds.push({ x, z, h, s: R(1.6, 3.6) });
  }
  for (const m of mounds) for (let i = 0; i < 4; i++) {
    const a = R(TAU), q = i ? m.s * .8 : 0, s = m.s * (i ? R(.4, .7) : 1);
    rocks.push({ m: mtx(m.x + Math.cos(a) * q, m.h, m.z + Math.sin(a) * q, 0, a, 0, s, Math.min(s * .6, (-m.h - .7) * .75), s), c: C([0xC8B08A, 0xB79A86, 0xA8907E][i % 3]) });
  }
  inst(g, white(new THREE.IcosahedronGeometry(1, 1)), _coralMat(false), rocks);
  // Les coraux du niveau, à leur place, puis ceux des massifs. Aucun ne perce la surface.
  for (let i = 0; i < corals.count; i++) { const [x, , z, s] = posOf(corals, i); put.push([x, H(x, z), z, s * .8, i * 7 % 23]); }
  _seed = 150;
  for (const m of mounds) for (let i = 0; i < (isLite() ? 6 : 15); i++) {
    const a = R(TAU), q = m.s * Math.sqrt(R()) * 1.7, x = m.x + Math.cos(a) * q, z = m.z + Math.sin(a) * q, t = Math.max(0, 1 - (q / m.s) ** 2);
    put.push([x, Math.max(H(x, z), m.h + Math.min(m.s * .6, (-m.h - .7) * .75) * Math.sqrt(t) * .92), z, R(.6, 1.7), Math.floor(R(97))]);
  }
  for (const [x, y, z, s, i] of put) {
    const k = KINDS[i % 5], q = Math.min(s, (-y - .25) * .68);
    if (q < .3) continue;
    const w = Math.max(q * (k === 'cerveau' ? .8 : k === 'table' ? 1.1 : 1), s * .6);
    by[k].push({ m: mtx(x, y - .05, z, R(-.12, .12), R(TAU), R(-.12, .12), w, q, w), c: C(REEF_COLS[k][i % REEF_COLS[k].length]).multiplyScalar(R(.85, 1.15)) });
  }
  const geos = _coralGeos();
  for (const k of KINDS) inst(g, geos[k], _coralMat(k === 'cerveau'), by[k], false);
}
// Les plantes-spirales du niveau (80 groupes d'une trentaine de maillages) en une seule instance, raccourcies quand elles
// sortaient de l'eau. Les groupes restent, vides.
function _spirals(plants) {
  const l = [];
  for (const g of plants) {
    g.updateMatrix();
    const k = Math.min(1, (-g.position.y - .15) / 3.5), b = g.matrix.clone().multiply(M.makeScale(k, k, k));
    for (const o of g.children) { const r = o.geometry.parameters.radius; o.updateMatrix(); l.push({ m: b.clone().multiply(o.matrix).multiply(M.makeScale(r, r, r)), c: o.material.color.clone() }); o.geometry.dispose(); o.material.dispose(); }
    g.clear();
  }
  inst(_look.group, new THREE.CircleGeometry(1, 5), plain(two), l, false);
}

// ── Au loin ───────────────────────────────────────────────────────────────────
// Des îlots verts, hors d'atteinte ; l'axe du couchant reste libre.
function _farIslands() {
  const lump = (x, z, r, h, sq, c, sd) => {
    const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), n = 1 + .16 * Math.sin(X * 5 + sd) * Math.cos(Z * 4 + sd * 2) + .08 * Math.sin(X * 11 + Z * 9 + sd); p.setXYZ(i, X * r * n, Math.sign(Y) * Math.pow(Math.abs(Y), sq) * h * n, Z * r * n); }
    g.computeVertexNormals();
    return [g, new THREE.Matrix4().makeTranslation(x, 0, z), C(c).convertLinearToSRGB()];
  };
  const l = [];
  for (const [a, r, w] of [[.15, 520, 60], [.62, 680, 95], [2.35, 470, 48], [2.75, 700, 110], [3.6, 560, 80], [4.4, 650, 100], [5.2, 480, 55], [5.75, 720, 90]]) {
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    l.push(lump(x, z, w, w * .42, .8, 0x4A9A5C, a * 9), lump(x + w * .5, z + w * .3, w * .6, w * .24, .8, 0x5CAC62, a * 5), lump(x, z, w * 1.16, 3.4, .5, 0xF2DDAA, a));
  }
  const m = _look.far = new THREE.Mesh(join(l), new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: 'attribute vec3 color; varying vec3 vC, vW, vN; void main() { vC = color; vN = normal; vW = (modelMatrix*vec4(position, 1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW, 1.); }',
    fragmentShader: `varying vec3 vC, vW, vN; uniform vec3 uLight; uniform float uMist; ${SKY}
      void main() {
        vec3 d = vW-cameraPosition; float ds = length(d); d /= ds;
        vec3 k = vC*uLight*(.55+.45*max(0., dot(normalize(vN), normalize(sSun+vec3(0., .25, 0.))))), h = normalize(vec3(d.x, .03, d.z));
        gl_FragColor = vec4(mix(k, skyBase(h)+skyGlow(h)*.7, max(clamp(.34+ds/1500., 0., .86), uMist)), 1.);
      }`,
  }));
  m.frustumCulled = false; _look.group.add(m);
}

// ── Ciel ──────────────────────────────────────────────────────────────────────
// La coupole du niveau passe devant celle de sky.js : mêmes couleurs, plus le ciel de midi, le soleil rond et la lune.
const FAR = 1500, STAR_K = 6;
function _sky() {
  const m = _look.sky = new THREE.Mesh(new THREE.SphereGeometry(1300, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: U,
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }',
    fragmentShader: `varying vec3 vD; uniform vec3 uFogU; ${NOISE}${SKY}
      void main() {
        vec3 d = normalize(vD), k = skyBase(d);
        float s = smoothstep(.204, .196, acos(clamp(dot(d, sSun), -1., 1.)));
        k = mix(k, sSunC, s*sVis)+skyGlow(d)*.4*(1.-.7*s);
        if (sMoonK > 0.) k = mix(k, vec3(.95, .97, .9)*(.9+.1*smoothstep(.45, .55, noise(d.xy*38.))), smoothstep(.098, .094, acos(clamp(dot(d, sMoon), -1., 1.)))*sMoonK);
        if (cameraPosition.y < .1) k = mix(uFogU, k, smoothstep(.0, .05, d.y));
        gl_FragColor = vec4(k, 1.);
      }`,
  }));
  m.renderOrder = -9; m.frustumCulled = false;
  scene.add(m);
}
function _noiseTex() {
  const n = 256, d = new Uint8Array(n * n), q = v => v - Math.floor(v);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d[j * n + i] = Math.floor(q(Math.sin(i * 127.1 + j * 311.7) * 43758.5453) * 256);
  const t = new THREE.DataTexture(d, n, n, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
function _shadowBox(l, half, far) { const c = l.shadow.camera; c.left = c.bottom = -half; c.right = c.top = half; c.far = far; c.updateProjectionMatrix(); l.shadow.needsUpdate = true; }
function _shadowMap(n) { sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null; }

// ── Cycle de vie ──────────────────────────────────────────────────────────────
// avoid : PNJ, stèle comprise ; keep(i) : arbres visibles dans le flash du passé.
export function dressIsland({ heightFn, waterY, terrain, water, trees, palms, ferns, flowers, corals, spirals, drift, avoid, stele, spawn, keep }) {
  H = heightFn; WL = waterY; _past = false;
  _look = { group: new THREE.Group(), jungle: new THREE.Group(), old: [terrain, water], hid: [...palms, ...ferns, ...flowers, ...corals], drift, camFar: camera.far, map: sun.shadow.mapSize.x, order: [skyMesh.renderOrder, starsMesh.renderOrder] };
  scene.add(_look.group, _look.jungle);
  U.uNz.value = _noiseTex(); U.uCau.value = isLite() ? 0 : 1;
  const free = {
    npc: (x, z, r) => avoid.every(p => Math.hypot(p.x - x, p.z - z) > r),
    spawn: (x, z) => Math.hypot(x - spawn.x, z - spawn.z),
    stele,
  };
  const S = { cyl: new THREE.CylinderGeometry(.82, 1, 1, 7), ico: new THREE.IcosahedronGeometry(1, 1), palm: _frondGeo(13, .3, .98, .75), fern: _frondGeo(11, .26, .8, .15), fan: _fanGeo(), blade: _bladeGeo() };
  _soil(); _sea();
  _palms(palms, S, free);
  _undergrowth(_jungle(trees, S, free, keep), ferns, S, free);
  _flowers(flowers);
  _craterGarden(S); _northCoast(S);
  _litter(S, free); _gulls();
  _reef(corals[0]); _spirals(spirals);
  _farIslands(); _sky();
  _look.shapes = Object.values(S);
  for (const m of drift) m.renderOrder = -1;

  const moon = _look.moon = new THREE.DirectionalLight(MOON, 0);
  moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048); moon.shadow.bias = -.0005; moon.shadow.camera.near = 1;
  scene.add(moon);
  _shadowMap(2048); _shadowBox(sun, 118, 290); _shadowBox(moon, 118, 290);
  starsMesh.scale.setScalar(STAR_K); starsMat.size *= STAR_K; starsMat.fog = false; starsMat.needsUpdate = true;
  [skyMesh.renderOrder, starsMesh.renderOrder] = [-9, -8.5];
  camera.far = FAR; camera.updateProjectionMatrix();
  for (const c of clouds) c.material.depthWrite = false; // vus d'en haut, ils effaçaient l'eau derrière eux
  const h = dayTime / CYCLE; setSunAzimuthOffset(_azimuth(h) - h * TAU);
  setIslandLookPast(false);
}

// on : le vieux décor (sol, mer, ciel, et 4 % des semis) revient, avec les seuls arbres gardés.
export function setIslandLookPast(on) {
  const L = _look;
  if (!L) return;
  _past = on;
  L.group.visible = L.sky.visible = !on;
  skyMesh.visible = sunHalo.visible = on;
  sunDisc.visible = false;
  for (const o of L.old) o.visible = on;
  for (const m of L.hid) { m.userData.full ??= m.count; m.count = on ? Math.floor(m.userData.full * .04) : 0; }
  for (const m of L.jungle.children) m.count = on ? m.userData.past : m.userData.full;
}

export function undressIsland() {
  const L = _look;
  if (!L) return;
  _look = null; _past = false;
  const kill = new Set(L.shapes);
  for (const g of [L.group, L.jungle, L.sky]) { g.traverse(o => { if (!o.isMesh) return; kill.add(o.geometry); kill.add(o.material); if (o.isInstancedMesh) kill.add(o); }); scene.remove(g); }
  kill.forEach(x => x.dispose());
  scene.remove(L.moon); L.moon.dispose();
  U.uNz.value.dispose(); U.uNz.value = null;
  U.uTex.value?.dispose(); U.uTex.value = null;
  _shadowMap(L.map); _shadowBox(sun, 90, 220); sun.shadow.autoUpdate = true;
  starsMesh.scale.setScalar(1); starsMat.size /= STAR_K; starsMat.fog = true; starsMat.needsUpdate = true;
  [skyMesh.renderOrder, starsMesh.renderOrder] = L.order;
  skyMesh.visible = sunDisc.visible = sunHalo.visible = true;
  camera.far = L.camFar; camera.updateProjectionMatrix();
  for (const c of clouds) { c.material.depthWrite = true; c.renderOrder = 0; }
  setSunAzimuthOffset(0);
}

// ── Lumière ───────────────────────────────────────────────────────────────────
const MOON = C(0x9CC4F2), NIGHT_AMB = C(0x35629A), SEA_AMB = C(0x5FC4CC), RAD = Math.PI / 180;
// Le coucher tombe côté +Z, au large, à l'opposé du volcan ; le lever est ramené sur la mer lui aussi, à l'est de la plage.
// Le soleil passe d'un bord à l'autre en pleine nuit, sous l'horizon.
const _azimuth = h => Math.PI / 2 + ((h > .92 ? h - 1 : h) - .7) * 2.72;
const _dir = (o, e, a) => o.set(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
const _lin = (c, v) => c.setRGB(clamp(v.x, 0, 1), clamp(v.y, 0, 1), clamp(v.z, 0, 1)).convertSRGBToLinear();
const _scr = (v, c) => { c2.copy(c).convertLinearToSRGB(); return v.set(c2.r, c2.g, c2.b); };
const _raw = (v, c) => v.set(c.r, c.g, c.b);

// Fin d'animateIsland : le cycle du jour et le renfort du coucher sont passés. under : 0 → 1 sous la surface ;
// player, wake : centre et force du sillage.
export function updateIslandLook(dt, under, player, wake) {
  const L = _look;
  if (!L) return;
  const T = U.uT.value += dt, h = dayTime / CYCLE, az = _azimuth(h);
  setSunAzimuthOffset(az - h * TAU); // lu par updateDayNight à l'image suivante
  const el = Math.asin(sun.position.y / 80) / RAD;
  sun.position.multiplyScalar(130 / 80); // la boîte d'ombre couvre toute l'île
  // La lune monte au crépuscule côté mer et s'efface jusqu'au matin.
  const n = h < .5 ? h + 1 : h, N = ss(n, .77, .88) * (1 - ss(n, .95, 1.05)), mp = clamp((n - .77) / .28, 0, 1);
  _dir(U.sMoon.value, (9 + 13 * Math.sin(mp * Math.PI)) * RAD, .75 + mp * 1.5); U.sMoonK.value = N;
  L.moon.position.copy(U.sMoon.value).multiplyScalar(130); L.moon.intensity = 1.75 * N; L.moon.color.copy(MOON); sun.intensity *= 1 - N;
  L.night = N; L.dt = dt;
  sun.shadow.autoUpdate = sun.intensity > .005; L.moon.shadow.autoUpdate = N > .005;
  if (_past) return;
  _flyGulls(T);
  U.uPl.value.set(player.x, player.z, wake * clamp((player.y + 2.6) / 1.2, 0, 1)); // rien quand elle marche au fond

  _raw(U.sA.value, skyMat.uniforms.botColor.value); _raw(U.sZ.value, skyMat.uniforms.topColor.value);
  _scr(U.sSunC.value, sunSpriteMat.color);

  // w : couleurs de la nuit (bornes des images clés de sky.js).
  const w = h > .79 ? Math.min(1, (h - .79) / .08, (1 - h) / .06) : 0;
  if (w > 0) {
    U.sA.value.lerp(t3.set(.10, .27, .36), w); U.sZ.value.lerp(t3.set(.018, .05, .14), w);
    scene.fog.color.lerp(_lin(c2, t3.set(.085, .2, .3)), w);
    ambLight.color.lerp(NIGHT_AMB, w); ambLight.intensity = mix(ambLight.intensity, .55, w); hemiLight.color.lerp(MOON, w * .6);
  }
  U.sB.value.copy(U.sA.value).lerp(U.sZ.value, mix(.4, .55, w));

  // Le disque descend plus bas que le soleil des images clés : il plonge entièrement dans la mer.
  _dir(U.sSun.value, (el < 3 ? 3 - (3 - el) * 1.9 : el) * RAD, az);
  U.sVis.value = (h > .87 ? 0 : ss(el, -8, -4)) * mix(1, .4, ss(el, 10, 32)); U.sDay.value = ss(el, 14, 32) * .72;
  U.uGlow.value = N * .6; U.uBio.value = N * .68;

  ambLight.intensity = Math.max(ambLight.intensity, Math.min(.3, ambLight.intensity / .65)); // main.js la baisse partout : trop sombre au lever
  // Lumière reçue par l'eau et les lointains, en couleurs d'écran.
  const Lm = _scr(U.uLight.value, sun.color).multiplyScalar(.72 * clamp(sun.intensity / 2.1, 0, 1) * ss(el, -7, 14));
  Lm.addScaledVector(_scr(t3, ambLight.color), .42 * clamp(ambLight.intensity * mix(1.3, 2, ss(el, 3, 20)), .25, 1)).addScaledVector(t3.set(.2, .38, .5), N * .75);

  U.uFogU.value.set(.07, .5, .58).multiply(Lm).addScaledVector(Lm, .03).add(t3.set(.01, .035, .06));
  if (under > 0) {
    scene.fog.color.lerp(_lin(c2, U.uFogU.value), under);
    ambLight.color.lerp(SEA_AMB, under * .5); ambLight.intensity = mix(ambLight.intensity, Math.max(ambLight.intensity * 1.5, .45), under);
    hemiLight.intensity *= mix(1, .9, under);
  }
  for (const c of clouds) c.renderOrder = under > 0 ? -.7 : 0; // sous l'eau, la surface doit les déformer
}

// Des ombres immobiles : un soleil qui avance à chaque image fait pivoter la grille de sa carte d'ombre, et tous les bords
// grésillent. Les deux lumières (sun, L.moon) gardent chacune une direction figée et se relaient en fondu : l'une s'éteint
// pendant que l'autre s'allume à la position suivante de l'astre du moment. Passe après la pluie, qui règle encore sun.
const RELAY = 2.5, MOON_FROM = .17, STILL = Math.cos(.4 * RAD), LEAP = Math.cos(10 * RAD);
function _relay() {
  const L = _look, S = L.relay ??= { cur: 0, k: 1, slots: [sun, L.moon].map(l => ({ l, dir: V(0, 1, 0), night: null })) };
  const night = L.night > MOON_FROM, color = [c2.copy(sun.color), MOON], power = [sun.intensity, 1.75 * L.night];
  const to = night ? U.sMoon.value : t3.copy(sun.position).normalize();
  let on = S.slots[S.cur];
  const same = on.night === night, cos = on.dir.dot(to);
  if (on.night === null || same && cos < LEAP) { on.dir.copy(to); on.night = night; S.k = 1; } // première image, ou heure changée d'un coup
  else if (S.k >= 1 && (!same || cos < STILL)) { on = S.slots[S.cur ^= 1]; on.dir.copy(to); on.night = night; S.k = 0; }
  S.k = Math.min(1, S.k + L.dt / RELAY);
  S.slots.forEach((s, i) => {
    const b = s.night ? 1 : 0;
    s.l.position.copy(s.dir).multiplyScalar(130); s.l.color.copy(color[b]);
    s.l.intensity = power[b] * (i === S.cur ? S.k : 1 - S.k);
    s.l.shadow.autoUpdate = s.l.intensity > .005;
  });
}

// Après la pluie et la brume des spores (main.js) : quand elles resserrent le brouillard, la mer et le ciel s'y fondent.
// openFar : portée du brouillard par temps clair.
export function finishIslandLook(openFar) {
  const L = _look;
  if (!L || _past) return;
  _relay();
  const fog = scene.fog, under = camera.position.y < WL, m = U.uMist.value = under ? 0 : 1 - ss(fog.far, openFar * .56, openFar * .95);
  _scr(U.uFogC.value, fog.color); U.uFogR.value.set(fog.near, fog.far);
  if (m > 0) {
    U.sA.value.lerp(U.uFogC.value, m); U.sB.value.lerp(U.uFogC.value, m); U.sZ.value.lerp(U.uFogC.value, .45 * m);
    U.sVis.value *= 1 - .7 * m; U.sDay.value *= 1 - m; U.sMoonK.value *= 1 - .6 * m;
  }
  L.far.visible = !under;
  L.sky.position.copy(camera.position);
  renderer.setClearColor(fog.color);
}
