// L'antenne liquide (planche du 30/12, https://claude.ai/artifact/GFxsofAeLhiJgYbJywMDK9) : une éclaboussure de
// la mer de Soft qui a pris la forme d'une antenne. Pied torsadé, parabole à couronne, récepteur, sol en marée,
// dix petites antennes. Tout bouge dans les shaders (uT, uTF) ; le processeur ne pose que des matrices.
import * as THREE from 'three';
import { isLite } from '../quality.js';
import { glowTexture } from './antennaSky.js';
import { TAU, V, RD, H, JETS, HEAD_Y, FOCAL_Y, grids, jetA, cupGeo, armGeo } from './antennaShape.js';

const ss = THREE.MathUtils.smoothstep;
// uAx : axe de la parabole. uDrop : secondes depuis que la goutte a touché le creux. uSkirt : évasement du pied.
// uCalm : 1 pendant la Veillée (sol sage, tracés lisibles). uWire : 1 en fil de fer, un quadrillage
// dessiné par le shader à la couleur de la zone (le vrai maillage est si dense qu'il paraît plein).
const U = { uT: { value: 0 }, uTF: { value: 0 }, uAx: { value: V(.1, .67, .74).normalize() }, uDrop: { value: 99 }, uSkirt: { value: 8.3 }, uCalm: { value: 0 }, uWire: { value: 0 }, uNight: { value: 0 } };

const HEAD = /* glsl */`
  uniform float uT, uTF, uDrop, uSkirt, uCalm, uWire, uNight; uniform vec3 uAx;
  varying vec3 vL, vX, vZ; varying vec2 vQ; varying float vK;
  const float TAU = 6.2831853;
  // Les pointes de la couronne, irrégulières : même déformation d'angle que jetA() côté géométrie.
  float warp(float a) { return a + .10 * sin(a * 2. + 1.) + .06 * sin(a * 3.); }`;
const NOISE = /* glsl */`
  float hs(vec2 p) { p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + 1.), f.x), f.y); }
  // Mailles de lumière au fond de l'eau
  float web(vec2 p, float t) { float n = ns(p + vec2(t, t * .6)) + ns(p * 1.9 - vec2(t * .7, t)) * .5; return pow(1. - abs(fract(n * 1.5) * 2. - 1.), 7.); }`;
const C = h => { const c = new THREE.Color(h); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };

let mats = [];
// key : un nom par matière (clé du programme compilé).
function liquid(key, { night = '.22', vpos = '', vnor = '', decl = '', color = '', bump = '', glow = '.55', ...o }) {
  const patch = depth => s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = HEAD + '\nattribute float aK;\n' + decl + '\n' + s.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + (depth ? '' : vnor))
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vL = position; vK = aK; vQ = uv; ${vpos}
        mat4 mI = modelViewMatrix;
        #ifdef USE_INSTANCING
          mI = mI * instanceMatrix;
        #endif
        vX = normalize(mI[0].xyz); vZ = normalize(mI[2].xyz);`);
    if (depth) return;
    s.fragmentShader = HEAD + NOISE + (o.fdecl ?? '') + '\n' + s.fragmentShader
      .replace('#include <color_fragment>', `vec3 tint = diffuseColor.rgb;\n${color}\ndiffuseColor.rgb = mix(diffuseColor.rgb * tint, tint * .10, uWire);`)
      .replace('#include <normal_fragment_maps>', bump)
      .replace('#include <emissivemap_fragment>', `
        float fr = pow(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 3.);
        totalEmissiveRadiance += ${C(0x5FD8E8)} * fr * ${glow} * (1. + .7 * uNight) * (1. - uWire);
        totalEmissiveRadiance += diffuseColor.rgb * ${night} * uNight * (1. - uWire); // l'eau luit la nuit
        if (uWire > .5) { vec2 g = vQ * vec2(12., 33.), w = fwidth(g), l = 1. - smoothstep(vec2(0.), w * 1.5, min(fract(g), 1. - fract(g))); totalEmissiveRadiance += tint * max(l.x, l.y); }`);
  };
  const { fdecl, ...po } = o;
  const m = new THREE.MeshPhongMaterial({ color: 0xffffff, shininess: 140, specular: 0xBFB6E8, emissive: 0x1C0F55, ...po });
  m.onBeforeCompile = patch(false); m.customProgramCacheKey = () => key;
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.onBeforeCompile = patch(true); d.customProgramCacheKey = () => key + 'D';
  m.userData.depth = d; mats.push(m, d);
  return m;
}

// ── PIED : la colonne d'eau torsadée, courbée par le shader vers uAx (la parabole suit les astres) ──
const FOOT = /* glsl */`
  vec3 spine(float u) { vec3 b = vec3(0., 4.4, 0.), d = vec3(0., ${HEAD_Y}, 0.), c = d - uAx * 3.1; d -= uAx * .24; float k = 1. - u; return 3. * k * k * u * b + 3. * k * u * u * c + u * u * u * d; }
  vec3 foot(vec2 q) {
    float u = q.x * q.x / (q.x + .13) * 1.13, w = q.y * TAU;
    vec3 p = spine(u), d = normalize(spine(u + .02) - spine(u - .02)), a = normalize(vec3(1., 0., 0.) - d * d.x), b = cross(a, d);
    float bell = smoothstep(0., .22, u) * (1. - smoothstep(.8, 1., u)), low = 1. - smoothstep(.0, .5, u);
    float sk = uSkirt;
    #ifdef USE_INSTANCING
      sk = 4.4;
    #endif
    float r = 1.02 + sk * pow(max(0., 1. - u), 6.) + 1.1 * pow(u, 7.);
    r *= 1. + bell * (.15 * sin(w * 4. + u * 8. - uT * .22) + .05 * sin(w * 9. - u * 13. - uT * .17)) + low * .06 * sin(w * 5. + uT * .13);
    p += (a * cos(w) + b * sin(w)) * r; p.y *= smoothstep(-.03, .34, u); return p;
  }`;
const footGeo = (nu, nv) => { const g = grids([[(u, v) => [V(0, 0, 0), u, v, 0], nu, nv]]); return g; };

const SWAY = /* glsl */`
  { float k = smoothstep(${(H - .4).toFixed(1)}, ${(H + 4).toFixed(1)}, position.y), a = atan(position.z, position.x);
    float kd = (uDrop - 2.5) * 1.5, kick = exp(-kd * kd); // pas pow() : indéfini sur un négatif
    transformed.xz += normalize(position.xz + 1e-4) * k * (.34 * sin(uT * .5 + a * 3.) + kick * .5);
    transformed.y += k * (.26 * sin(uT * .37 + a * 2.) + kick * .7); }`;
const BOWL = /* glsl */`
  // hauteur de l'eau dans le creux, p en rayon 0 → 1
  float bowlH(vec2 p) {
    float r = length(p), a = atan(p.y, p.x), h = 0.;
    // trois bras, le leitmotiv de la spirale
    h = sin(a * 3. + 21. * pow(r + .02, .6) + uT * .26) * smoothstep(.0, .16, r) * (1. - smoothstep(.80, 1., r));
    float d = r - uDrop * .33;
    h += 1.9 * cos(d * 34.) * exp(-d * d * 90.) * smoothstep(2.9, .4, uDrop) * step(0., uDrop);
    return h;
  }`;
const lathe = (pts, n = 40) => { const g = new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(p => new THREE.Vector2(...p))).getPoints(pts.length * 8), n); g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1)); return g; };
const ball = (r, a = 24, b = 16) => { const g = new THREE.SphereGeometry(r, a, b); g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1)); return g; };
// ── SOL : la mer de Soft en paliers, qui respire ──
const FLOOR = /* glsl */`
  float wob(float a, float s) { return 1. + .05 * sin(a * 3. + s + uTF * .07) + .03 * sin(a * 5. - s * 2. - uTF * .05) + .03 * sin(a * 2. + s * 3. + uTF * .04); }
  float seaH(vec2 p) {
    float r = length(p), ed = 1. - smoothstep(23., 27., r);
    float h = .45 * (ns(p * .35 + vec2(uTF * .10, uTF * .06)) + ns(p * .8 - vec2(uTF * .08, -uTF * .1)) * .5);
    float d = r - 6. - (uDrop - 2.6) * 3.6;
    h += 1.5 * cos(d * 1.9) * exp(-d * d * .30) * step(2.6, uDrop) * smoothstep(9.2, 6., uDrop);
    return h * ed;
  }`;
const EDGES = [9.8, 13.6, 17.6, 21.2, 24.2, 26.4, 28.1], TONES = [0x3D25AE, 0x4E36C4, 0x614BDA, 0x7864EE, 0x9080FF, 0xA9A6FF, 0x8FE6D8, 0xFFF3E2];
function materials() {
  const lite = isLite();
  const footMat = liquid('foot', {
    side: THREE.DoubleSide, glow: '(.12 + .5 * smoothstep(.2, .6, vQ.x))', decl: FOOT, vpos: 'transformed = foot(uv);',
    vnor: 'vec3 f0 = foot(uv); objectNormal = normalize(cross(foot(uv + vec2(0., .004)) - f0, foot(uv + vec2(.006, 0.)) - f0));',
    color: `
      float u = vQ.x, w = vQ.y * TAU, uu = u * u / (u + .13) * 1.13;
      float st = .5 + .5 * sin(w * 4. + uu * 8. - uT * .22);
      vec3 c = mix(${C(0x3A22B4)}, ${C(0x8C78FF)}, smoothstep(.05, 1., uu) * .75 + st * .22);
      // filets de lumière qui montent dans les torsades
      float up = pow(.5 + .5 * sin(uu * 17. - uT * .55 + floor(w * 4. / TAU + uu * 8. / TAU) * 2.1), 10.) * pow(st, 5.);
      c = mix(c, ${C(0x8FF0E4)}, up * .75 * smoothstep(.02, .2, uu));
      // écume au pied
      c = mix(${C(0x4229B8)}, c, smoothstep(.0, .4, u));
      float fo = 1. - smoothstep(.0, .014, abs(u - .07 - .012 * sin(w * 3. + uT * .3) - .008 * sin(w * 7. - uT * .2)));
      c = mix(c, ${C(0xD9D2FF)}, fo * .22);
      diffuseColor.rgb = c;`,
  });
  const cupMat = liquid('cup', {
    vpos: SWAY, fdecl: BOWL, shadowSide: THREE.BackSide,
    color: `
      float r = vQ.x, a = vQ.y * TAU, tip = pow(.5 + .5 * cos(warp(a) * ${JETS}.), 14.); vec3 c;
      vec2 p = vL.xz / ${RD}.;
      if (vK > .5) {
        float h = bowlH(p), v = clamp(.5 + .5 * h, 0., 1.3);
        c = mix(${C(0x4A30D8)}, ${C(0x7C68F8)}, smoothstep(.0, .38, r));
        c = mix(c, ${C(0x6FD6DC)}, smoothstep(.25, .82, r) * .85);
        c = mix(c * .74, mix(c, ${C(0xE6FBFF)}, .34), smoothstep(.1, .95, v));
        c = mix(c, ${C(0xF6FFFF)}, smoothstep(.86, 1., v) * .55);                      // fil d'écume sur chaque crête
        c = mix(c, ${C(0xBFFFF4)}, web(p * 5., uT * .05) * .20 * smoothstep(.1, .5, r)); // lumière au fond de l'eau
        // le signal : des perles de lumière descendent des pointes vers le centre
        float run = pow(.5 + .5 * sin(TAU * (r * 1.6 + uT * .10) + floor(warp(a) / TAU * ${JETS}. + .5) * 2.4), 26.);
        c = mix(c, vec3(1.), pow(.5 + .5 * cos(warp(a) * ${JETS}.), 90. * r * r + 8.) * run * .85 * smoothstep(.12, .3, r));
      } else {
        // dos : nervures qui montent du pied vers chaque pointe, et courbes de niveau de la mer de Soft
        float nv = tip * smoothstep(.1, .5, r), q = r * 6. - uT * .05 + .35 * sin(a * 3. + uT * .1), f = fract(q), w = fwidth(q) * 1.2;
        c = mix(${C(0x4028BE)}, ${C(0x8D7AFF)}, smoothstep(.0, .95, r));
        c *= .86 + .14 * smoothstep(0., 1., f);
        c = mix(c, ${C(0xCFC6FF)}, (1. - smoothstep(0., w + .03, min(f, 1. - f))) * .45 * step(r, 1.));
        c = mix(c, ${C(0x86E6E0)}, nv * .55);
        c = mix(c, ${C(0x86E6E0)}, smoothstep(.86, 1.02, r) * .6);
      }
      c = mix(c, ${C(0xF4FDFF)}, smoothstep(.93, 1.0, r) * .5 + smoothstep(1.05, 1.5, r) * .25);
      diffuseColor.rgb = c;`,
    bump: `if (vK > .5) { vec2 b = vL.xz / ${RD}.; float e = .012, h0 = bowlH(b);
        normal = normalize(normal - (vX * (bowlH(b + vec2(e, 0.)) - h0) + vZ * (bowlH(b + vec2(0., e)) - h0)) / e * .016 * (1. - smoothstep(.82, 1., vQ.x))); }`,
  });

  const armMat = liquid('arm', {
    side: THREE.DoubleSide,
    // un renflement monte le long du filet : le signal qui rejoint le récepteur
    vpos: 'transformed += normal * .15 * pow(.5 + .5 * sin(TAU * (uv.x * 1.5 - uT * .13) + floor(uv.y) * 2.1), 12.) * smoothstep(.05, .2, uv.x);',
    color: `float g = pow(.5 + .5 * sin(TAU * (vQ.x * 1.5 - uT * .13) + floor(vQ.y) * 2.1), 12.);
      diffuseColor.rgb = mix(mix(${C(0x7E8CF6)}, ${C(0xA595FF)}, vQ.x), ${C(0xEAFFFB)}, g * .85);`,
  });
  const dropMat = liquid('drop', {
    color: `diffuseColor.rgb = mix(${C(0x7460F2)}, ${C(0xA898FF)}, .5);`, glow: '.9',
  });
  const shellMat = liquid('shell', {
    transparent: true, opacity: .3, depthWrite: false,
    vpos: 'transformed *= 1. + .035 * sin(uT * .9 + position.y * 2.); ',
    color: `diffuseColor.rgb = ${C(0x9A88FF)};`, glow: '1.5',
  });

  const floorMat = liquid('floor', {
    shininess: 90, glow: '.0', night: '.14', fdecl: FLOOR, emissive: 0x000000,
    color: `
      vec2 p = vL.xz; float r = length(p), a = atan(p.y, p.x), aa = fwidth(r) * .8, h = seaH(p), e, k, d; vec3 c = ${C(TONES[0])};
      ${EDGES.map((E, i) => `
      e = ${E.toFixed(1)} * mix(1., wob(a, ${(i * .4).toFixed(1)}), ${i > 4 ? '.55' : '1.'}) + ${(i > 4 ? .5 : .38).toFixed(2)} * sin(uTF * .22 - ${(i * .75).toFixed(2)}); d = r - e;
      c = mix(c, ${C(TONES[i + 1])}, smoothstep(-aa, aa, d));
      c *= 1. - ${i > 5 ? '.0' : '.16'} * smoothstep(1.3, 0., d) * step(0., d);                         // ombre au pied de la marche
      c = mix(c, vec3(1.), (1. - smoothstep(.05, .10 + aa, abs(d))) * ${i > 4 ? '.75' : '.30'} * (1. - .75 * uCalm));
      c = mix(c, ${C(0x2A1490)}, (1. - smoothstep(.02, .05 + aa, abs(d + .6))) * ${i > 4 ? '.0' : '.22'} * (1. - uCalm));`).join('')}
      // la plage : sable mouillé qui sèche, deux lisières d'écume en retard sur la vague
      float n = ns(p * 1.1 + uTF * .02), wet = smoothstep(2.2, 0., d) * step(0., d);
      c = mix(c, ${C(0xF2C9B4)}, wet * .55);
      c = mix(c, vec3(1.), (1. - smoothstep(.0, .09 + aa, abs(d - .45 - n * .5))) * .55 * smoothstep(.25, .6, ns(p * 2.3)));
      c = mix(c, vec3(1.), (1. - smoothstep(.0, .12 + aa, abs(d + .55 + n * .5))) * .5);
      float sea = 1. - smoothstep(-.2, .1, d);
      c = mix(c, ${C(0xA9D8FF)}, smoothstep(.55, 1.15, ns(p * .42 + vec2(uTF * .07, uTF * .04)) + ns(p * .95 - vec2(uTF * .06, -uTF * .08)) * .5) * .10 * sea * smoothstep(5., 12., r));
      c = mix(c, ${C(0xCFC8FF)}, smoothstep(.75, 1.7, h) * .28 * sea);
      diffuseColor.rgb = c;`,
    bump: lite ? '' : `{ vec2 b = vL.xz; float e = .12, h0 = seaH(b); normal = normalize(normal - (vX * (seaH(b + vec2(e, 0.)) - h0) + vZ * (seaH(b + vec2(0., e)) - h0)) / e * .07); }`,
  });
  return { footMat, cupMat, armMat, dropMat, shellMat, floorMat };
}

const add = (p, g, m, { pos, cast = true, recv = true } = {}) => { const o = new THREE.Mesh(g, m); if (pos) o.position.set(...pos); o.castShadow = cast; o.receiveShadow = recv; o.customDepthMaterial = m.userData.depth; o.frustumCulled = false; p.add(o); return o; };
const inst = (p, g, m, n, cast = true) => { const o = new THREE.InstancedMesh(g, m, n); o.castShadow = cast; o.receiveShadow = true; o.customDepthMaterial = m.userData.depth; o.frustumCulled = false; p.add(o); return o; };

// ── MONTAGE ──
let _s = null; // tout ce que updateLiquid anime
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(1, 1, 1), P = V(0, 0, 0), UP = V(0, 1, 0), _o = new THREE.Object3D(), _aim = V(0, 1, 0);
const CYCLE = 15, IMPACT = 4.4, BELT = 24, MINI = .2;

// deck : le sol et la plage. station : tout le reste (passe en fil de fer dans deux zones de la Veillée).
// minis : { x, z } des dix petites antennes, dans le repère de la station.
export function buildLiquid(deck, station, minis) {
  const lite = isLite(), k = lite ? .5 : 1, n = v => Math.round(v * k), mat = materials();
  const fg = new THREE.RingGeometry(.01, 30, 160, 1); fg.rotateX(-Math.PI / 2); fg.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(fg.attributes.position.count), 1));
  const floor = add(deck, fg, mat.floorMat, { cast: false });
  const rim = new THREE.MeshPhongMaterial({ color: 0xFFF0DC, shininess: 30, specular: 0x554466, side: THREE.DoubleSide });
  add(deck, lathe([[29.6, -.02], [31, .3], [32, -.4], [31.6, -1.8], [29, -3]], 128), rim, { cast: false });

  // Dessous : les terres de Soft en terrasses, et des gouttes qui pendent
  const TC = [0xFFC39A, 0xF7E08A, 0xA6E8B4, 0x9BDDF0, 0xC9A8F5].map(h => new THREE.Color(h).lerp(new THREE.Color(0xF4EEFF), .12));
  const ug = grids([[(u, v) => { const a = v * TAU, q = u * 7, s = Math.floor(q), f = q - s, st = (s + ss(f, .72, 1)) / 7, r = (31 * Math.pow(Math.max(0, 1 - st), .6) + .01) * (1 + .03 * Math.sin(a * 3 + st * 4) + .035 * Math.sin(a * 5 - st * 7)); return [V(Math.cos(a) * r, -1.6 - u * 15, Math.sin(a) * r), u, v, 0]; }, n(140), n(120)]]);
  const col = []; for (let i = 0; i < ug.attributes.uv.count; i++) { const c = TC[Math.min(4, Math.floor(ug.attributes.uv.getX(i) * 7 * .72))]; col.push(c.r, c.g, c.b); }
  ug.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  add(station, ug, new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 26, specular: 0x554466, side: THREE.DoubleSide }), { cast: false });
  for (const [x, z, l, s] of [[0, 0, 7, 1.7], [9, 3, 4, 1], [-7, 6, 5, 1.1], [-3, -9, 3.4, .8], [13, -7, 2.6, .7]]) add(station, lathe([[s * 1.5, 0], [s * .5, -l * .45], [s * .34, -l * .75], [s, -l], [0, -l - s]]), mat.dropMat, { pos: [x, -17 + Math.hypot(x, z) * .62, z], cast: false });

  // La grande antenne
  add(station, footGeo(n(70), n(160)), mat.footMat);
  const head = new THREE.Group(); head.position.y = HEAD_Y; station.add(head);
  add(head, cupGeo(n(150), n(352), n(26), n(14)), mat.cupMat); add(head, armGeo(n(60), n(14)), mat.armMat);
  const shell = add(head, lathe([[0, -1.25], [.72, -.85], [1.08, 0], [.74, .85], [.24, 1.6], [0, 2.3]]), mat.shellMat, { pos: [0, 7.6, 0], cast: false });
  const core = new THREE.Mesh(new THREE.SphereGeometry(.56, 28, 18), new THREE.MeshBasicMaterial({ color: 0xF4FFFC, transparent: true, fog: false }));
  core.position.y = FOCAL_Y; core.renderOrder = 7; head.add(core);
  const glow = glowTexture(), halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0x9FF6E8, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(9); halo.position.y = FOCAL_Y; head.add(halo);
  const lamp = new THREE.PointLight(0x8FEFE4, 0, 46, 1.1); lamp.position.y = FOCAL_Y; head.add(lamp); // éclaire la station la nuit

  // Gouttes en suspension autour de la couronne, perles autour du récepteur, goutte qui tombe et son jet
  const drops = inst(head, ball(1, 20, 14), mat.dropMat, BELT + 6), D = [];
  for (let i = 0; i < BELT + 6; i++) D.push(i < BELT ? { a: jetA(i % JETS) + (i >= JETS ? .24 : .05), r: 9.7 + (i * 7 % 5) * .42, y: H + 2.4 + (i * 3 % 5) * .62, s: .14 + (i * 5 % 4) * .085 } : { a: i / 6 * TAU, r: 1.75, y: 7.5, s: .13 });
  const fall = add(head, ball(.42), mat.dropMat), spout = add(head, lathe([[.75, 0], [.3, .35], [.15, 1], [.13, 1.5], [.33, 1.85], [.3, 2.15], [0, 2.32]], 28), mat.dropMat);

  // Le réseau d'écoute : une petite antenne par transmission envoyée, une flaque tant qu'elle ne l'est pas
  const N = minis.length;
  const mini = {
    foot: inst(station, footGeo(n(24), n(48)), mat.footMat, N), cup: inst(station, cupGeo(n(44), 132, n(8), 6), mat.cupMat, N),
    arm: inst(station, armGeo(16, 6), mat.armMat, N), orb: inst(station, ball(1.05, 16, 12), mat.dropMat, N),
    pool: inst(station, lathe([[1.5, 0], [1.05, .2], [.65, .16], [.3, .34], [0, .55]]), mat.dropMat, N, false),
  };
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3)); hg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
  const halos = new THREE.Points(hg, new THREE.PointsMaterial({ size: 4.5, map: glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  halos.frustumCulled = false; station.add(halos);

  U.uDrop.value = 99; U.uWire.value = 0;
  _s = { t: 0, head, shell, core, halo, lamp, drops, D, fall, spout, mini, halos, minis, glow };
  return { floor, floorMat: mat.floorMat, rimMat: rim };
}

// aim : direction voulue de la parabole (unitaire). tx : transmissions envoyées (peut être fractionnaire).
// calm : Veillée en cours. night : 0 le jour, 1 au cœur de la nuit.
export function updateLiquid(dt, { aim, tx, calm, night }) {
  if (!_s) return;
  const { head, shell, core, halo, lamp, drops, D, fall, spout, mini, halos, minis } = _s, t = _s.t += dt;
  const ease = 1 - Math.exp(-dt * 2);
  U.uCalm.value += ((calm ? 1 : 0) - U.uCalm.value) * ease;
  // Pendant une partie, le pied se resserre : l'anneau de vie (board.js BASE_RING_R) doit rester visible.
  U.uSkirt.value = 8.3 - 5 * U.uCalm.value;
  U.uT.value = t; U.uTF.value += dt * (1 - .6 * U.uCalm.value); U.uNight.value = night;
  U.uAx.value.lerp(aim, 1 - Math.exp(-dt * 1.2)).normalize();
  Q.setFromUnitVectors(UP, U.uAx.value); head.quaternion.copy(Q);

  const hp = halos.geometry.attributes.position, hc = halos.geometry.attributes.color, w = U.uDrop.value - 8.4, wave = .5 * Math.exp(-w * w * 2);
  minis.forEach((m, i) => {
    const on = ss(tx - i, 0, 1), s = MINI * on + .0001, g = on * (.5 + .1 * Math.sin(t * .8 + i) + wave);
    _o.quaternion.identity(); _o.position.set(m.x, .02, m.z); _o.scale.set(MINI * (.5 + .5 * on), s, MINI * (.5 + .5 * on)); _o.updateMatrix(); mini.foot.setMatrixAt(i, _o.matrix);
    _o.scale.setScalar(Math.max(.0001, 1 - on)); _o.updateMatrix(); mini.pool.setMatrixAt(i, _o.matrix);
    M.compose(P.set(m.x, .02 + HEAD_Y * s, m.z), Q, S.setScalar(s)); mini.cup.setMatrixAt(i, M); mini.arm.setMatrixAt(i, M);
    P.addScaledVector(U.uAx.value, FOCAL_Y * s); mini.orb.setMatrixAt(i, M.compose(P, Q, S)); hp.setXYZ(i, P.x, P.y, P.z); hc.setXYZ(i, .5 * g, .95 * g, .9 * g);
  });
  for (const o in mini) mini[o].instanceMatrix.needsUpdate = true;
  hp.needsUpdate = hc.needsUpdate = true;

  D.forEach((d, i) => {
    const belt = i < BELT, a = d.a + (belt ? .10 * Math.sin(t * .11 + i) : t * .22), q = Math.sin(t * .9 + i * 1.7) * .10;
    _o.quaternion.identity(); _o.position.set(Math.cos(a) * d.r, d.y + (belt ? .35 : .16) * Math.sin(t * .34 + i * 2.1), Math.sin(a) * d.r);
    _o.scale.set(d.s * (1 - q), d.s * (1 + q * 1.6), d.s * (1 - q)); _o.updateMatrix(); drops.setMatrixAt(i, _o.matrix);
  });
  drops.instanceMatrix.needsUpdate = true;

  // La goutte gonfle, tombe, touche : anneau dans le creux, couronne, sol, puis les petites antennes. Pas en partie.
  const c = t % CYCLE;
  fall.visible = !calm && c < IMPACT; U.uDrop.value = !calm && c >= IMPACT ? c - IMPACT : 99;
  if (fall.visible) { const g = ss(c, .4, 3.2), f = Math.max(0, c - 3.2) / 1.2; fall.position.y = 6.35 - .25 * g - f * f * 5.9; fall.scale.set(g * (1 - .18 * f) + .001, g * (1 + .35 * f) + .001, g * (1 - .18 * f) + .001); }
  const j = c - IMPACT - .15; spout.visible = !calm && j > 0 && j < 2.4;
  if (spout.visible) { const k = Math.sin(j / 2.4 * Math.PI); spout.scale.set(.5 + .6 * k, Math.max(.01, Math.pow(k, 1.3) * 1.35), .5 + .6 * k); spout.position.y = .2; }
  lamp.intensity = night * (7.5 + 1 * Math.sin(t * .8));
  core.scale.setScalar(1 + .07 * Math.sin(t * .8)); halo.material.opacity = .62 + .12 * Math.sin(t * .8) + .2 * night; shell.rotation.y = t * .1;
}

// Point monde du récepteur : départ du faisceau de l'Observatoire (antenna.js).
export const liquidFocal = out => _s ? _s.head.localToWorld(out.set(0, FOCAL_Y, 0)) : out.set(0, 0, 0);
// Après setGroupWireframe, qui a posé la couleur de la zone sur chaque matière.
export function setLiquidWire(on) { U.uWire.value = on ? 1 : 0; mats.forEach(m => { m.wireframe = false; }); }
// Géométries et matières du groupe sont rendues par levelAntenna.js ; ici, ce qu'un parcours ne voit pas.
export function disposeLiquid() {
  mats.forEach(m => m.dispose()); mats = [];
  _s?.glow.dispose(); _s = null;
}
