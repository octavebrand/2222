// L'habillage du planétarium (planche du 28/12, https://claude.ai/artifact/JTdnU21YPdpNEhKudLRM8v) : une vieille salle de
// projection abandonnée, ouverte sur un monde étrange.
//   — la salle : côtes de la coupole, sol qui reflète et dalles qui s'allument sous les pas, colonnes gravées de phases
//     de lune, orbites tracées, faisceaux du Projecteur (la nuit), constellations des mondes du voyage ;
//   — le monde : huit voisines en trois matières (peinte, minérale, vivante), l'œil de la Dormeuse qui s'ouvre la nuit,
//     boules en petites planètes, arches à l'horizon, dalles à la dérive au bord, quatre plantes mélangées.
// Le fil de la nuit passe par uNi (0 le jour, 1 la nuit). Pendant la séance (cinematics/seance.js), la salle s'éteint :
// dimSpaceLook() refait les uniformes après elle. Lumière dans les shaders, aucune PointLight ajoutée.
import * as THREE from 'three';
import { scene, camera, renderer, rand, randStream, rr, H, terrainMesh_ } from '../world.js';
import { sun, ambLight, skyMesh, skyMat, starsMesh, sunDisc, sunHalo, dayTime, CYCLE } from '../sky.js';
import { getPlayer } from '../player.js';
import { npcs } from '../npc.js';
import { isLite } from '../quality.js';

const TAU = Math.PI * 2, ss = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
const V = (x, y, z) => new THREE.Vector3(x, y, z), C = h => new THREE.Color(h), rgb = h => C(h).toArray();
const D = new THREE.Object3D(), v0 = V(0, 0, 0), c1 = C(0);

let _look = null; // tout ce qui se défait au déchargement ; null hors du planétarium

// Décor fixe quel que soit le paysage tiré au dock (coupole, horizon, étoiles) : son propre hasard, hors de la graine.
let _s = 1;
const R = (a = 1, b) => { _s = (_s * 16807) % 2147483647; const r = _s / 2147483647; return b === undefined ? r * a : a + r * (b - a); };

const NT = 14; // dalles gardées en mémoire derrière la sonde
const U = {
  uT: { value: 0 }, uNi: { value: 0 }, uMe: { value: V(0, 0, 0) }, uPx: { value: 1 },
  uSun: { value: V(0, 1, 0) }, uSunC: { value: C(0) }, uAmb: { value: C(0) }, uWarm: { value: 0 }, uFogC: { value: C(0) },
  uSkA: { value: C(0) }, uSkB: { value: C(0) }, uSkC: { value: C(0) }, uSil: { value: C(0) },   // ciel (bas, milieu, haut), silhouettes
  uGlass: { value: 1 }, uFloor: { value: 1 },                                                 // sol : reflets, dalles
  uTrail: { value: Array.from({ length: NT }, () => V(0, 0, -99)) },
  uPl: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uPc: { value: Array.from({ length: 8 }, () => C(0)) },
};
const NOISE = `
float h1(float n) { return fract(sin(n*127.1)*43758.5453); }
float h2(vec2 p) { p = fract(p*vec2(.1031,.1030)); p += dot(p, p.yx+33.33); return fract((p.x+p.y)*p.x); }
float h3(vec3 p) { p = fract(p*.3183+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }
float fb(vec3 p) { return n3(p)*.55 + n3(p*2.1)*.29 + n3(p*4.3)*.16; }
vec2 vor(vec3 x) { vec3 i = floor(x), f = fract(x); float a = 9., b = 9.;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int q = -1; q <= 1; q++) {
    vec3 g = vec3(q,y,z), o = vec3(h3(i+g), h3(i+g+7.3), h3(i+g+3.7)); float d = length(g+o-f);
    if (d < a) { b = a; a = d; } else if (d < b) b = d; }
  return vec2(a, b); }`;
const END = '\n#include <colorspace_fragment>\n';
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const sm = (o, extra = {}) => new THREE.ShaderMaterial({ ...o, uniforms: { ...U, ...extra } });

// ── Outils ────────────────────────────────────────────────────────────────────
const own = o => { _look.own.push(o); return o; };
const f32 = (a, n) => new THREE.Float32BufferAttribute(a, n);
const iattr = (g, name, a, n) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(a), n));
function at(x, y, z, s, ry = 0, rx = 0, rz = 0) {
  D.position.set(x, y, z); D.rotation.set(rx, ry, rz);
  if (typeof s === 'number') D.scale.setScalar(s); else D.scale.set(...s);
  D.updateMatrix();
  return D.matrix;
}
function inst(geo, mat, list, shadow = false) {
  const o = own(new THREE.InstancedMesh(geo, mat, list.length));
  list.forEach((l, i) => { o.setMatrixAt(i, l.m); if (l.c) o.setColorAt(i, l.c); });
  o.castShadow = shadow; o.receiveShadow = true;
  _look.group.add(o);
  return o;
}
// Matière Phong augmentée. key : un nom par combinaison (clé du programme compilé).
function phong(params, key, vars, vertex, fragment) {
  const m = new THREE.MeshPhongMaterial(params);
  patch(m, key, vars, vertex, fragment);
  return m;
}
function patch(m, key, { vs = '', fs = '' }, vertex, fragment) {
  const rep = (src, r) => { for (const k in r) src = src.replace(`#include <${k}>`, r[k][0] === '=' ? r[k].slice(1) : `#include <${k}>\n${r[k]}`); return src; };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = rep(s.vertexShader, { common: vs, ...vertex });
    s.fragmentShader = rep(s.fragmentShader, { common: fs, ...fragment });
  };
  m.customProgramCacheKey = () => `planetarium-${key}`;
}

// Formes en triangles nus. aK : souplesse (flore) ou éloignement (lointains) ; aW : part lumineuse.
function shape(f) {
  const p = [], c = [], k = [], e = [];
  const tri = (a, b, d) => { for (const v of [a, b, d]) { const o = v[3] || {}; p.push(v[0], v[1], v[2]); c.push(...(o.c || [1, 1, 1])); k.push(o.k || 0); e.push(o.e || 0); } };
  const quad = (a, b, d, q) => { tri(a, b, d); tri(a, d, q); };
  const grid = (pt, n, m) => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) quad(pt(i, j), pt(i, (j + 1) % m), pt(i + 1, (j + 1) % m), pt(i + 1, j)); };
  // prof : [rayon, hauteur, souplesse, options]
  const lathe = (prof, n, o, ox = 0, oz = 0) => grid((i, j) => {
    const [r, y, w = 0, q] = prof[i], a = j / n * TAU;
    return [ox + Math.cos(a) * r, y, oz + Math.sin(a) * r, { ...o, ...(q || {}), k: w }];
  }, prof.length - 1, n);
  const tube = (P, w, n, o) => grid((i, j) => {
    const u = i / (P.length - 1), a = j / n * TAU, r = w(u), q = P[i];
    const d = V(...P[Math.min(P.length - 1, i + 1)]).sub(V(...P[Math.max(0, i - 1)])).normalize(), s = V(d.z + .001, 0, -d.x).normalize(), t = d.clone().cross(s);
    return [...[0, 1, 2].map(x => q[x] + (s.getComponent(x) * Math.cos(a) + t.getComponent(x) * Math.sin(a)) * r), o];
  }, P.length - 1, n);
  const blob = (x, y, z, r, o, d = 1) => {
    const ico = new THREE.IcosahedronGeometry(1, d), g = ico.attributes.position.array;
    for (let i = 0; i < g.length; i += 9) tri(...[0, 3, 6].map(q => [x + g[i + q] * r, y + g[i + q + 1] * r, z + g[i + q + 2] * r, o]));
    ico.dispose();
  };
  f({ tri, quad, lathe, tube, blob });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', f32(p, 3)); g.setAttribute('color', f32(c, 3)); g.setAttribute('aK', f32(k, 1)); g.setAttribute('aW', f32(e, 1));
  g.computeVertexNormals();
  return g;
}

// ── Sol ───────────────────────────────────────────────────────────────────────
// map : la texture de taches de space.js. seance : ses uniformes, qui allument le plancher en cercle (cinematics/seance.js).
// Le sol est un verre : il reflète le ciel et les huit voisines (lancer de rayon), la nuit des étoiles y brillent.
function _ground(map, seance) {
  const m = phong({ map, transparent: true, opacity: .52 }, 'sol', {
    vs: 'varying vec3 vW;',
    fs: `varying vec3 vW; uniform float uT, uNi, uGlass, uFloor, uWarm, uSeanceR, uSeanceGlow; uniform vec4 uPl[8];
      uniform vec3 uTrail[${NT}], uPc[8], uSkB, uSkC, uSun, uSeanceC; ${NOISE}
      vec4 hx(vec2 p) { vec2 s = vec2(1.,1.7320508); vec4 c = floor(vec4(p, p-vec2(.5,1.))/s.xyxy)+.5, h = vec4(p-c.xy*s, p-(c.zw+.5)*s);
        return dot(h.xy,h.xy) < dot(h.zw,h.zw) ? vec4(h.xy, c.xy) : vec4(h.zw, c.zw+.5); }
      vec3 pal(float k) { return k<.22 ? vec3(1.,.3,.45) : k<.44 ? vec3(.1,.75,1.) : k<.62 ? vec3(1.,.72,.12) : k<.82 ? vec3(.12,1.,.68) : vec3(.5,.14,1.); }`,
  }, { begin_vertex: 'vW = (modelMatrix*vec4(position, 1.)).xyz;' }, {
    map_fragment: `
      float sd = distance(vW.xz, uSeanceC.xz), sLit = 1. - smoothstep(uSeanceR-6., uSeanceR, sd), sRim = smoothstep(uSeanceR-3., uSeanceR-.5, sd)*sLit;
      totalEmissiveRadiance += uSeanceGlow*(sLit*diffuseColor.rgb*1.4 + sRim*vec3(.35,.6,1.));`,
    opaque_fragment: `=
      { float l = dot(outgoingLight, vec3(.5,.35,.15));   // au couchant, le sol vire au bleu sous le ciel rouge
        outgoingLight = mix(outgoingLight, l*vec3(.42,.5,1.9)+vec3(.004,.008,.05), uFloor*uWarm*.72); diffuseColor.a = max(diffuseColor.a, .8*uFloor*uWarm); }
      vec3 vd = normalize(vW-cameraPosition); float dc = distance(vW, cameraPosition);
      if (uGlass > 0.) {
        vec3 n = inverseTransformDirection(normal, viewMatrix); n = normalize(mix(vec3(0.,1.,0.), n, .42));
        vec3 r = reflect(vd, n); r.y = abs(r.y);
        float fr = pow(1.-max(0., dot(-vd,n)), 3.), t = (r.y+1.)/2., a = .35*fr;
        vec3 k = mix(uSkB, uSkC, clamp((t-.4)/.6, 0., 1.)); k *= k*.6+.4;
        for (int i = 0; i < 8; i++) {
          vec3 q = vW-uPl[i].xyz; float R2 = uPl[i].w*uPl[i].w, b = dot(q,r), h = b*b-dot(q,q)+R2;
          if (h > 0. && b < 0.) { vec3 pn = normalize(q+r*(-b-sqrt(h)));
            float e = smoothstep(0., R2*.12, h), li = .1+.8*max(0., dot(pn,uSun))*(1.-uNi)+uNi*(.25+.6*max(0., dot(pn,-normalize(uPl[i].xyz))));
            k = mix(k, uPc[i]*li*(.75+.35*sin(pn.y*14.+sin(pn.x*5.))), e); a = mix(a, .16+.5*fr, e); } }
        outgoingLight = mix(outgoingLight, k, a*uGlass); diffuseColor.a = max(diffuseColor.a, a*uGlass);
        if (uNi > .02) { vec2 g = (vW.xz+vd.xz/max(.12,-vd.y)*3.)*.55, ci = floor(g), f = fract(g)-.5; float s = h2(ci);
          f -= (vec2(h2(ci+3.), h2(ci+7.))-.5)*.6;
          float w = fwidth(g.x)*1.2+.02, q = (1.-smoothstep(w*.5, w*1.6, length(f)))*step(.72,s)*(.5+.5*sin(uT*(.5+s)+s*60.));
          outgoingLight += vec3(.75,.82,1.)*q*1.5*uNi*uGlass*(1.-smoothstep(10.,34.,dc)); } }
      if (uFloor > 0.) {
        vec4 h = hx(vW.xz/2.3); vec2 c = vW.xz-h.xy*2.3, a = abs(h.xy);
        float e = .5-max(dot(a, vec2(.5,.8660254)), a.x), w = fwidth(vW.x)/2.3+fwidth(vW.z)/2.3, id = h2(h.zw*2.+31.), lit = 0.;
        for (int i = 0; i < ${NT}; i++) { float d = distance(c, uTrail[i].xy), g = uT-uTrail[i].z; lit = max(lit, exp(-d*d*.22)*exp(-g*.75)*smoothstep(0.,.12,g)); }
        float idle = smoothstep(.93, 1., sin(uT*(.12+.2*id)+id*90.))*step(.55,id)*uNi*.55, far = 1.-smoothstep(16., 60., dc);
        float body = smoothstep(.03, .03+w, e), line = 1.-smoothstep(.012, .012+w*1.2, abs(e-.03)), m = (lit*(.35+.65*uNi)+idle)*uFloor;
        outgoingLight += pal(id)*(body*m*.55*(.55+.45*smoothstep(.3,.0,e))+line*(m*1.5+(.05+.10*uNi)*far*uFloor));
        diffuseColor.a = max(diffuseColor.a, min(.95, m*.8*body+line*far*.35*uFloor)); }
      #include <opaque_fragment>`,
  });
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = s => { compile(s); Object.assign(s.uniforms, seance); };
  return m;
}

// ── Colonnes ──────────────────────────────────────────────────────────────────
// Le fût de makeColumn garde son maillage (deux colonnes passent à l'or dans le mini-jeu du Projecteur) : sa matière est
// augmentée sur place. aS : (abscisse, hauteur du monde, rayon). Les morceaux flottants, instanciés, le déduisent de leur matrice.
const COL_VARS = {
  vs: `varying vec3 vO, vS;
    #ifndef USE_INSTANCING
      attribute vec4 aS;
    #endif`,
  fs: `varying vec3 vO, vS; uniform float uT, uNi; ${NOISE}`,
};
const COL_VERT = { begin_vertex: `
  #ifdef USE_INSTANCING
    vO = position; vS = vec3(instanceMatrix[3].x, (instanceMatrix*vec4(position,1.)).y, length(instanceMatrix[0].xyz));
  #else
    vO = vec3(position.x, aS.w, position.z); vS = aS.xyz;
  #endif` };
const COL_FRAG = { emissivemap_fragment: `
  float a = atan(vO.z, vO.x)*1.2732, sd = floor(a)+floor(vS.x*3.), w = .7854*vS.z, y = vS.y/w*.8, yi = floor(y);
  vec2 q = vec2(fract(a)-.5, (fract(y)-.5)*1.25);
  float ph = mod(yi+floor(vS.x), 6.)/5.*1.1-.55, aa = fwidth(vS.y)/w+.02, d = length(q), k = (1.-smoothstep(.3, .3+aa, d))*step(.35, h2(vec2(yi,sd)));
  float moon = k*smoothstep(-aa, aa, length(q-vec2(ph,0.))-.3), rim = k*smoothstep(.25-aa, .25, d), g = max(moon, rim*.55)*step(abs(vO.y), .485);
  float run = pow(.5+.5*sin(vS.y*.9-uT*.8+vS.x), 3.);
  diffuseColor.rgb *= 1.-.4*g;
  totalEmissiveRadiance += mix(vec3(.3,.6,1.), vec3(1.,.5,.66), step(.5, h1(floor(vS.x))))*g*(.03+uNi*(.3+1.1*run));` };

function _columns(columns) {
  const fr = [];
  for (const g of columns) {
    const shaft = g.children[0], { radiusBottom: r, height: h } = shaft.geometry.parameters, { x, y, z } = g.position, p = shaft.geometry.attributes.position, S = [];
    for (let i = 0; i < p.count; i++) S.push(x, y + h / 2 + p.getY(i), r, p.getY(i) / h);
    shaft.geometry.setAttribute('aS', f32(S, 4));
    patch(shaft.material, 'colonne', COL_VARS, COL_VERT, COL_FRAG);
    if (g.children.length > 1) continue;
    _s = Math.abs(Math.round(x * 97 + z * 31)) + 5; // brisée : ses morceaux flottent encore au-dessus
    let yy = y + h + .55;
    for (let k = 0; k < 3; k++) {
      const hh = R(.45, 1.15);
      fr.push({ x, y: yy + hh / 2, z, r: r * R(.82, .98), h: hh, c: shaft.material.color, p: R(TAU), a: R(.05, .22), v: R(.1, .3) * (k % 2 ? 1 : -1) });
      yy += hh + R(.3, .7);
    }
    fr.push({ x, y: yy + r * .3, z, r: r * 1.2, h: r * .55, c: C(0xD0C8B8), p: R(TAU), a: .1, v: .2 });
  }
  if (!fr.length) return;
  const o = inst(new THREE.CylinderGeometry(.97, 1, 1, 8), phong({ flatShading: true }, 'colonne', COL_VARS, COL_VERT, COL_FRAG),
    fr.map(f => ({ m: at(f.x, f.y, f.z, [f.r, f.h, f.r]).clone(), c: f.c })), true);
  _look.ticks.push(t => {
    fr.forEach((f, i) => o.setMatrixAt(i, at(f.x, f.y + Math.sin(t * .6 + f.p) * .13, f.z, [f.r, f.h, f.r], f.p + t * f.v, Math.sin(t * .3 + f.p) * f.a, Math.cos(t * .26 + f.p) * f.a)));
    o.instanceMatrix.needsUpdate = true;
  });
}

// ── Boules ────────────────────────────────────────────────────────────────────
// Petites planètes : anneaux, cratères ou mers. aB : (rayon, graine, type). emissive reste blanc × 0,12 : la séance l'éteint.
function _ballMat(color) {
  return phong({ color, emissive: 0xFFFFFF, emissiveIntensity: .12, shininess: 18 }, 'boule', {
    vs: 'attribute vec3 aB; varying vec3 vO, vB; uniform float uT;',
    fs: `varying vec3 vO, vB; uniform float uT, uNi; float bG; ${NOISE}`,
  }, { begin_vertex: 'vO = position; vB = aB; transformed.y += sin(uT*.5+aB.y*40.)*.16/aB.x;' }, {
    color_fragment: `
      { float a = uT*(.12+.2*vB.y)+vB.y*30., ca = cos(a), sa = sin(a); vec3 p = normalize(vO); p = vec3(p.x*ca-p.z*sa, p.y, p.x*sa+p.z*ca);
        vec3 b = diffuseColor.rgb, hi = mix(b, vec3(1.), .24), lo = b*b*.4+b*.3; float k = vB.z;
        if (k < .5) { float y = p.y+.09*sin(p.x*4.+vB.y*20.)+.05*sin(p.z*7.), n = h1(floor(y*4.5)+floor(vB.y*90.));
          diffuseColor.rgb = n<.33 ? lo : n<.72 ? b : hi; bG = n<.33 ? .45 : 1.1; }
        else if (k < 1.5) { float r = vor(p*2.1+vB.y*17.).x;
          diffuseColor.rgb = r<.26 ? lo : r<.36 ? hi : mix(b, b*.72, step(.5, n3(p*3.+vB.y*9.))); bG = r<.26 ? 1.7 : .7; }
        else { float n = fb(p*1.9+vB.y*23.), cap = step(.84, abs(p.y)+.12*n);
          diffuseColor.rgb = cap>.5 ? mix(b, vec3(1.), .6) : n>.56 ? hi : n>.5 ? mix(b, hi, .4) : n>.4 ? b : lo; bG = n>.5 ? 1.2 : .6; } }`,
    emissivemap_fragment: `
      float rim = pow(1.-max(0., dot(normal, normalize(vViewPosition))), 2.);
      totalEmissiveRadiance = diffuseColor.rgb*(emissive.r+uNi*bG*(.5+.14*sin(uT*.8+vB.y*50.))+rim*uNi*.5);`,
  });
}
// balls : { x, y, z, r, col }. nodes : rangs des quatre boules que wireframe.js passe à l'or, gardées une par une.
function _balls(balls, nodes) {
  const kind = i => (i * 7 + (i >> 2)) % 3, aB = i => [balls[i].r, (i * .6180339) % 1, kind(i)];
  const geo = ids => { const g = new THREE.SphereGeometry(1, 24, 14); iattr(g, 'aB', ids.flatMap(aB), 3); return g; };
  const all = balls.map((_, i) => i), crowd = all.filter(i => !nodes.includes(i)), L = _look;

  const ballMat = _ballMat(0xFFFFFF);
  inst(geo(crowd), ballMat, crowd.map(i => ({ m: at(balls[i].x, balls[i].y, balls[i].z, balls[i].r).clone(), c: C(balls[i].col) }))).receiveShadow = false;
  // InstancedMesh d'une seule instance : même programme que les autres, mais un objet à soi, avec sa position et sa matière.
  const anchors = nodes.filter(i => balls[i]).map(i => {
    const o = inst(geo([i]), _ballMat(balls[i].col), [{ m: at(0, 0, 0, 1) }]), b = balls[i];
    o.position.set(b.x, b.y, b.z); o.scale.setScalar(b.r); o.receiveShadow = false;
    return o;
  });

  const rings = all.filter(i => kind(i) === 0 && balls[i].r > .45 && i % 2 === 0);
  if (rings.length) {
    const g = new THREE.RingGeometry(1.4, 2.05, 48, 1).rotateX(-Math.PI / 2); iattr(g, 'aB', rings.flatMap(aB), 3);
    inst(g, sm({
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
      vertexShader: `attribute vec3 aB; varying float r, f; varying vec3 c; uniform float uT;
        void main() { r = length(position.xz); c = instanceColor; vec4 w = instanceMatrix*vec4(position,1.); w.y += sin(uT*.5+aB.y*40.)*.16;
          vec4 v = viewMatrix*w; f = smoothstep(50.,160.,-v.z); gl_Position = projectionMatrix*v; }`,
      fragmentShader: `varying float r, f; varying vec3 c; uniform float uNi; uniform vec3 uSunC, uAmb, uFogC;
        void main() { float u = (r-1.4)/.65, a = u<.5 ? .85 : u<.62 ? 0. : .5; if (a < .01) discard;
          vec3 k = mix(c, vec3(1.), .3)*(uSunC*.22+uAmb*1.2+uNi*.56); gl_FragColor = vec4(mix(k, uFogC, f), a); ${END} }`,
    }), rings.map(i => ({ m: at(balls[i].x, balls[i].y, balls[i].z, balls[i].r, i, .5 + (i % 5) * .13, (i % 7) * .1).clone(), c: C(balls[i].col) })));
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', f32(balls.flatMap(b => [b.x, b.y, b.z]), 3)); g.setAttribute('aC', f32(balls.flatMap(b => rgb(b.col)), 3)); g.setAttribute('aR', f32(balls.map(b => b.r), 1));
  L.halo = _points(g, 'attribute vec3 aC; attribute float aR; varying vec3 c; varying float a; uniform float uPx, uNi;',
    'c = aC; vec4 v = viewMatrix*vec4(position,1.); a = uNi*(1.-smoothstep(60.,150.,-v.z))*smoothstep(1.,4.,-v.z); gl_Position = projectionMatrix*v; gl_PointSize = min(aR*uPx*3.6/-v.z, 400.);',
    'varying vec3 c; varying float a;', 'float r = length(gl_PointCoord-.5)*2.; gl_FragColor = vec4(c*pow(max(0.,1.-r),2.)*.34*a, 1.);');
  return { ballMat, nodes: anchors };
}
function _points(geo, vsHead, vs, fsHead, fs, extra) {
  const o = own(new THREE.Points(geo, sm({ ...ADD, vertexShader: `${vsHead} void main() { ${vs} }`, fragmentShader: `${fsHead} void main() { ${fs} }` }, extra)));
  o.frustumCulled = false;
  _look.group.add(o);
  return o;
}

// ── Les huit voisines ─────────────────────────────────────────────────────────
const KIND = [0, 1, 2, 1, 0, 1, 2, 2]; // peinte, minérale, vivante
export const SLEEPER = 2;              // la Dormeuse : son œil s'ouvre la nuit, elle fait le clair de planète
const PLANET_VS = `varying vec3 o, n, w;
  void main() { o = normalize(position); n = normalize(mat3(modelMatrix)*position); w = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(w,1.); }`;
// uPop : l'éclairage de la maquette pendant la séance, soleil éteint.
const PLANET_FS = `varying vec3 o, n, w; uniform float uT, uNi, uK, uId, uEye, uPop; uniform vec3 uB, uA, uC, uSun, uSunC, uAmb, uMe; ${NOISE}
  void main() {
    vec3 n = normalize(n), v = normalize(cameraPosition-w), p = normalize(o); float ca = cos(uT*.04), sa = sin(uT*.04); p = vec3(p.x*ca+p.z*sa, p.y, p.z*ca-p.x*sa);
    float s = uId*7.7, gl = 0.;
    vec3 lo = uB*uB*.55+uB*.2, hi = mix(uB, vec3(1.,.96,.9), .2), ac = mix(uB, uA, .5), k;
    if (uK < .5) {
      float y = p.y+.16*(fb(p*2.+s)-.5)+.035*sin(p.x*9.+s), q = y*6.5+s, i = floor(q), e = h1(i), e2 = h1(i+1.), w2 = fwidth(q);
      k = mix(e<.3 ? lo : e<.55 ? uB : e<.8 ? hi : ac, e2<.3 ? lo : e2<.55 ? uB : e2<.8 ? hi : ac, smoothstep(1.-w2, 1., fract(q)));
      k *= .93+.14*step(.5, fb(vec3(p.x*3., y*22., p.z*3.)+s));
      float d = length((p-normalize(vec3(.5,-.32,.8)))*vec3(1.,1.9,1.)); k = d<.13 ? hi : d<.2 ? lo : d<.26 ? ac : k; gl = .5+.5*e; }
    else if (uK < 1.5) {
      float f = fb(p*2.4+s); k = f<.38 ? lo : f<.5 ? uB : f<.6 ? mix(uB, hi, .5) : hi;
      float r = vor(p*3.1+s).x; k = r<.2 ? lo*.8 : r<.27 ? hi : k;
      vec2 c2 = vor(p*1.35+s+4.); float cr = c2.y-c2.x, ln = 1.-smoothstep(.02, .035+fwidth(cr), cr);
      k = mix(k, lo*.45, ln); gl = .55+2.2*ln; k += uA*ln*uNi*.8; }
    else {
      vec3 q = p*5.2+s; q += .9*vec3(sin(q.y*1.3+uT*.05), sin(q.z*1.1), sin(q.x*1.2-uT*.04));
      float m = sin(q.x)+sin(q.y)+sin(q.z)+.5*sin(q.x*2.+q.y), w2 = fwidth(m), a = smoothstep(-w2, w2, m-.1), b2 = smoothstep(-w2, w2, m-1.15), e = 1.-smoothstep(0., .09+w2, abs(m-.1));
      k = mix(mix(mix(lo, uB, a), hi, b2), ac, e*.7); gl = .4+b2*1.3*(.5+.5*sin(uT*.55-m*2.2+p.y*3.))+e*.9; }
    if (uEye > 0.) {
      vec3 f = normalize(normalize(uMe-uC)+vec3(0.,.62,0.)), r = normalize(cross(vec3(0.,1.,0.), f)), up = cross(f, r); vec2 e = vec2(dot(n,r), dot(n,up))/.46;
      if (dot(n,f) > 0. && abs(e.x) < 1.4) {
        float op = uEye*(1.-smoothstep(.97, .995, sin(uT*.41))), arc = 1.-e.x*e.x, bot = -arc*.42, top = mix(bot+.02, arc*.62, op), w2 = fwidth(e.y)*1.5;
        float in_ = smoothstep(-w2, w2, top-e.y)*smoothstep(-w2, w2, e.y-bot)*step(0., arc);
        vec2 lk = vec2(.12*sin(uT*.23), .02); float d = length(e-lk);
        vec3 ir = d<.4 ? mix(vec3(1.,.55,.12), vec3(1.,.86,.3), smoothstep(.12, .4, d)) : vec3(.92,.98,1.);
        ir *= 1.-.25*step(.5, fract(atan(e.y-lk.y, e.x-lk.x)*3.82))*step(d, .4);
        if (abs(e.x-lk.x) < .09*(1.-pow(abs(e.y-lk.y)/.36, 2.))) ir = vec3(.03,.02,.1);
        if (length(e-lk-vec2(-.13,.15)) < .06) ir = vec3(1.);
        float lid = (1.-smoothstep(.035, .035+w2, abs(e.y-bot)))*step(0.,arc)+(1.-smoothstep(.03, .03+w2, abs(e.y-top)))*step(0.,arc);
        float la = step(0.,arc)*step(e.y,bot)*step(bot-.17*arc,e.y)*step(abs(fract(e.x*4.+.5)-.5), .07)*(1.-op);
        k = mix(k, lo*.35, clamp(lid+la, 0., 1.)); k = mix(k, ir, in_*step(.03,op)); gl = mix(gl, 1.5, in_*step(.03,op)); } }
    float day = dot(n, uSun), room = max(0., dot(n, -normalize(uC))), rim = pow(1.-max(0., dot(n,v)), 2.6);
    vec3 li = uSunC*(.34*smoothstep(-.08,.12,day)+.2*smoothstep(.3,.42,day)+.08*day*step(0.,day))+uAmb*.5+uA*.035;
    vec3 c = k*li+k*uNi*(.05+.42*smoothstep(.05,.9,room))*(.65+.45*gl)+k*uPop*(.5+.5*max(0.,dot(n,v)));
    c += uA*rim*(.12*(uSunC.r+uSunC.g)*max(0.,day+.35)+uNi*.42+uPop*.3);
    gl_FragColor = vec4(c, 1.); ${END} }`;

let _glowTex = null; // halo rond, partagé avec le repère de space.js
export function glowTexture() {
  if (_glowTex) return _glowTex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const x = cv.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, `rgba(255,255,255,${Math.pow(1 - i / 10, 2.2)})`);
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return _glowTex = new THREE.CanvasTexture(cv);
}

// planets : _planets de space.js, qui place les groupes. Ici, leur corps, leur halo, leur anneau, leur orbite et leur faisceau.
function _planets(planets, orbitPos) {
  const L = _look, lite = isLite();
  planets.forEach((p, i) => {
    const u = { uK: { value: KIND[i] }, uB: { value: C(p.color) }, uA: { value: C(p.atmColor) }, uId: { value: i }, uC: { value: p.group.position },
                uEye: { value: 0 }, uPop: { value: 0 }, uAng: { value: 0 }, uRad: { value: p.radius } };
    U.uPc.value[i].set(p.color);
    const add = o => { p.group.add(own(o)); return o; };
    add(new THREE.Mesh(new THREE.SphereGeometry(p.radius, lite ? 40 : 60, lite ? 24 : 36), sm({ vertexShader: PLANET_VS, fragmentShader: PLANET_FS }, u)));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ ...ADD, map: glowTexture(), color: p.atmColor, fog: false }));
    halo.scale.setScalar(p.radius * 3.5); halo.renderOrder = -1;
    p.group.add(halo); L.sprites.push(halo);
    if (p.ringColor) {
      const ring = add(new THREE.Mesh(new THREE.RingGeometry(p.radius * 1.35, p.radius * 2.3, 160, 1), sm({
        side: THREE.DoubleSide, transparent: true, depthWrite: false,
        vertexShader: `varying vec3 w; varying float r; void main() { r = length(position.xy)/${p.radius.toFixed(1)}; w = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(w,1.); }`,
        fragmentShader: `varying vec3 w; varying float r; uniform float uRad, uNi, uId, uPop; uniform vec3 uRg, uSun, uSunC, uAmb, uC; ${NOISE}
          void main() { float u = (r-1.35)/.95, i = floor(u*13.), e = h1(i+uId*3.), a = e<.2 ? .05 : .28+.6*e;
            a *= smoothstep(0.,.03,u)*smoothstep(1.,.95,u); if (u>.56 && u<.63) a = 0.;
            vec3 d = w-uC; float b = dot(d,uSun), sh = b<0. && length(d-uSun*b)<uRad ? .25 : 1.;   // l'ombre de la planète sur ses anneaux
            gl_FragColor = vec4(mix(uRg, vec3(1.,.95,.92), .18+.3*h1(i+9.))*(uSunC*.42*sh+uAmb*.6+uNi*.42+uPop*.6+.04), a*.8); ${END} }`,
      }, { ...u, uRg: { value: C(p.ringColor) } })));
      ring.rotation.x = p.ringTilt;
    }

    // L'orbite : ruban en tirets, qui s'éteint derrière la planète.
    const N = 220, P = [], A = [], pt = a => { const q = orbitPos(a, p.orbitRadius, p.orbitTilt, p.axisAngle); return V(q.x, q.y, q.z); };
    const edge = j => { const a = j / N * TAU, o = pt(a), s = pt(a + .01).sub(o).normalize().cross(o.clone().normalize()).normalize().multiplyScalar(.42); return [o.clone().add(s), o.sub(s), a]; };
    for (let j = 0; j < N; j++) { const a = edge(j), b = edge(j + 1); for (const [v, w] of [[a[0], a[2]], [a[1], a[2]], [b[1], b[2]], [a[0], a[2]], [b[1], b[2]], [b[0], b[2]]]) { P.push(v.x, v.y, v.z); A.push(w); } }
    const og = new THREE.BufferGeometry(); og.setAttribute('position', f32(P, 3)); og.setAttribute('aU', f32(A, 1));
    const orbit = own(new THREE.Mesh(og, sm({
      ...ADD, side: THREE.DoubleSide,
      vertexShader: 'attribute float aU; varying float u; void main() { u = aU; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }',
      fragmentShader: `varying float u; uniform float uAng, uNi; uniform vec3 uA;
        void main() { float d = mod(uAng-u, 6.28318); gl_FragColor = vec4(uA*(exp(-d*1.1)*.9+.14)*step(.35, fract(u*38.))*(.10+.75*uNi), 1.); }`,
    }, u)));
    orbit.frustumCulled = false;
    L.orbits.add(orbit);

    const bg = new THREE.CylinderGeometry(1, .004, 1, 40, 1, true).translate(0, .5, 0).rotateX(Math.PI / 2);
    const beam = own(new THREE.Mesh(bg, sm({
      ...ADD, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 n, w; varying float u; void main() { u = position.z; w = (modelMatrix*vec4(position,1.)).xyz; n = normalize(w-(modelMatrix*vec4(0.,0.,position.z,1.)).xyz); gl_Position = projectionMatrix*viewMatrix*vec4(w,1.); }',
      fragmentShader: `varying vec3 n, w; varying float u; uniform vec3 uA; uniform float uNi, uT, uId;
        void main() { float f = pow(abs(dot(normalize(n), normalize(cameraPosition-w))), 1.6), s = .8+.2*sin(uT*.7+uId*2.)+.1*sin(uT*7.+uId);
          gl_FragColor = vec4(uA*f*uNi*s*(.075+.07*exp(-u*12.))*smoothstep(0.,.03,u)*smoothstep(1.,.75,u), 1.); }`,
    }, u)));
    beam.frustumCulled = false;
    L.beams.add(beam);
    L.planets.push({ p, u, halo, beam });
  });
  L.group.add(L.orbits, L.beams);
}

// ── Les lointains : coupole, horizon ──────────────────────────────────────────
// Trois tons teintés par le ciel du moment, hors de la brume de la scène, qui les effacerait.
function _far() {
  const mat = sm({
    side: THREE.DoubleSide,
    vertexShader: 'attribute float aK, aW; varying vec3 w; varying float k, e; void main() { k = aK; e = aW; w = position; gl_Position = projectionMatrix*viewMatrix*vec4(w,1.); }',
    fragmentShader: `varying vec3 w; varying float k, e; uniform vec3 uSil, uFogC, uSun, uSunC, uSkA; uniform float uNi, uT;
      void main() { vec3 n = normalize(cross(dFdx(w), dFdy(w))); if (dot(n, cameraPosition-w) < 0.) n = -n; float l = dot(n, uSun);
        vec3 c = uSil*(.62+.22*smoothstep(-.1,.1,l)+.28*smoothstep(.35,.5,l))+uSunC*uSil*.35*max(0.,l)+vec3(.05,.07,.2)*uNi*(.4+.6*max(0.,n.y));
        c = mix(c, uFogC, k*.6);
        c += mix(vec3(.16,.5,1.), vec3(1.,.32,.6), .5+.5*sin(w.x*.045+w.z*.03))*e*(.05+uNi*1.25*(.55+.45*sin(uT*.7-w.y*.12+w.x*.05)));
        gl_FragColor = vec4(mix(uSkA, c, smoothstep(-46.,-4.,w.y)), 1.); ${END} }`,
  });
  const put = f => { const o = own(new THREE.Mesh(shape(f), mat)); _look.group.add(o); return o; };

  // Treize côtes, inégales : la coupole est en ruine. Un filet lumineux court le long de chacune.
  const RD = 122, sph = (az, el) => [Math.cos(az) * Math.cos(el) * RD, Math.sin(el) * RD * .86 - 8, Math.sin(az) * Math.cos(el) * RD];
  const END_EL = [1.38, .92, 1.3, .7, 1.42, 1.1, .5, 1.36, .98, 1.4, .62, 1.22, 1.33], n = END_EL.length, m = 22;
  _look.vault = put(S => {
    END_EL.forEach((end, i) => {
      const a = i / n * TAU + .12, P = [];
      for (let j = 0; j <= m; j++) P.push(sph(a + .035 * Math.sin(j * .13 + i), -.12 + (end + .12) * j / m));
      S.tube(P, u => (2.3 - 1.5 * u) * (1 + .4 * Math.pow(Math.abs(Math.sin(u * m * .25 * Math.PI)), 6)), 6, {});
      S.tube(P.map(p => p.map(v => v * .972)), u => .32 * (1 - u * .5), 4, { e: 1 });
      if (end < 1.25) S.blob(...P[m], 1.5, { e: .8 });
    });
    for (const [el, r, a, b] of [[.92, .7, .6, 2.9], [.92, .7, 3.7, 5], [1.36, 1.3, 0, TAU]]) {
      const P = [], q = Math.ceil((b - a) * 14);
      for (let j = 0; j <= q; j++) P.push(sph(a + (b - a) * j / q, el));
      S.tube(P, () => r, 5, {});
    }
  });

  put(S => {
    _s = 717;
    for (const [a0, r, count, s] of [[-2.35, 128, 4, 1.1], [-.55, 150, 5, 1.25], [.75, 122, 3, .85], [2.05, 140, 4, 1.15], [3.0, 165, 5, 1.5]]) {
      let a = a0; const k = (r - 118) / 60;
      for (let i = 0; i < count; i++) {
        const w = R(13, 30) * s, h = w * R(.75, 1.25), da = w / r, rot = R(-.35, .35), P = [];
        for (let j = 0; j <= 18; j++) { const u = j / 18, q = a + da * u, d = r + Math.sin(u * Math.PI) * w * rot; P.push([Math.cos(q) * d, -30 + (h + 30) * Math.pow(Math.sin(Math.PI * u), .62), Math.sin(q) * d]); }
        const t = w * R(.055, .085), top = P[9];
        S.tube(P, u => t * (1 + .55 * Math.pow(Math.abs(u * 2 - 1), 3)), 7, { k });
        if (i % 2) S.blob(top[0], top[1] - w * .28, top[2], w * .07, { k, e: .9 });
        else S.tube(P.map(p => [p[0] * .985, p[1] - t * 1.1, p[2] * .985]), () => t * .14, 4, { k, e: 1 });
        a += da * R(.55, .95);
      }
    }
  });
}

// Au bord, les dernières dalles du plancher se détachent et dérivent.
function _edge() {
  _s = 404;
  const l = [], n = isLite() ? 110 : 230;
  for (let i = 0; i < n; i++) {
    const a = R(TAU), e = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), d = Math.pow(R(), 1.5), r = 98 / e + d * 34, x = Math.cos(a) * r, z = Math.sin(a) * r, s = 2.3 * (1 - d * .45) * R(.7, 1.15);
    l.push([x, H(clamp(x, -98, 98), clamp(z, -98, 98)) - .4 + d * R(-9, 15), z, s, R(TAU), d, R(TAU)]);
  }
  const m = phong({ flatShading: true, transparent: true, opacity: .82 }, 'dalle', { vs: 'varying vec3 vO;', fs: 'varying vec3 vO; uniform float uNi;' }, { begin_vertex: 'vO = position;' }, {
    emissivemap_fragment: 'vec2 a = abs(vO.zx); float e = max(dot(a, vec2(.5,.866)), a.x); totalEmissiveRadiance += vColor.rgb*((.08+uNi*.9)*smoothstep(.74,.85,e)*step(.1,vO.y)+uNi*.10);',
  });
  const o = inst(new THREE.CylinderGeometry(1, .92, .32, 6), m, l.map((v, i) => ({ m: at(v[0], v[1], v[2], v[3], v[4]).clone(), c: C([0x3a56a8, 0x4a4aa8, 0x3f74b4, 0x5b4a9c, 0x3f8aa0][i % 5]) })));
  o.frustumCulled = false;
  _look.ticks.push(t => {
    l.forEach((v, i) => o.setMatrixAt(i, at(v[0], v[1] + Math.sin(t * .35 + v[6]) * v[5] * 1.3, v[2], v[3], v[4] + t * .05 * v[5], Math.sin(t * .22 + v[6]) * .5 * v[5], Math.cos(t * .19 + v[6]) * .5 * v[5])));
    o.instanceMatrix.needsUpdate = true;
  });
}

// ── Flore ─────────────────────────────────────────────────────────────────────
const ST = rgb(0x5A72CE), ST2 = rgb(0x8E66D4), SKIN = rgb(0x6FB4DC);
const FLORA = [
  [1.5, S => { // antennes
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU + .3, h = [1, .72, .88, .55, .8][i], q = .14 + .3 * h * (.6 + .3 * (i % 3)), P = [];
      for (let j = 0; j <= 7; j++) { const u = j / 7; P.push([Math.cos(a) * (q * u * u + .05), h * (u - .12 * u * u * u), Math.sin(a) * (q * u * u + .05)]); }
      S.tube(P, u => .034 - .018 * u, 5, { c: ST });
      S.blob(P[7][0], P[7][1] + .03, P[7][2], [.085, .06, .075, .05, .065][i], { e: 1 });
    }
  }],
  [1.5, S => { // coupes
    const P = []; for (let j = 0; j <= 6; j++) P.push([Math.sin(j / 6 * 2) * .08, j / 6 * .62, 0]);
    const o = P[6][0];
    S.tube(P, u => .06 - .025 * u, 6, { c: ST2 });
    S.lathe([[.03, .6, 0, { c: ST2 }], [.16, .64, .3, { c: ST2 }], [.3, .76, .7, { c: SKIN }], [.37, .93, 1, { e: .35 }], [.29, .8, .7, { c: [.75, .75, .85], e: .25 }], [.02, .7, 0, { c: [.6, .6, .8], e: .6 }]], 12, {}, o, 0);
    S.blob(o, .82, 0, .07, { e: 1.2 });
    for (const [a, r] of [[.5, .3], [2.6, .26], [4.6, .32]]) S.quad([0, 0, 0, { c: ST2 }], [Math.cos(a - .5) * r * .5, .14, Math.sin(a - .5) * r * .5, { c: ST }], [Math.cos(a) * r, .1, Math.sin(a) * r, { c: SKIN }], [Math.cos(a + .5) * r * .5, .14, Math.sin(a + .5) * r * .5, { c: ST }]);
  }],
  [1.35, S => { // bulbes
    for (const [x, z, r, h] of [[0, 0, .25, 1.35], [.33, .1, .17, 1.2], [-.22, .27, .19, 1.1], [-.13, -.3, .14, 1.25], [.2, -.24, .1, 1]])
      S.lathe([[r * .5, 0, 0, { c: ST }], [r * .95, r * .5, .2, { c: ST }], [r * 1.02, r * h * .75, .4, { c: SKIN }], [r, r * h * .95, .4, { e: 1 }], [r * .93, r * h * 1.15, .5, { e: 1 }], [r * .9, r * h * 1.2, .5, { c: SKIN }], [r * .55, r * h * 1.65, .5, { c: ST2 }], [.005, r * h * 1.85, .5, { c: ST2 }]], 10, {}, x, z);
  }],
  [1.55, S => { // plateaux
    S.tube([[0, 0, 0], [.02, .3, 0], [0, .62, .02], [.02, 1, 0]], u => .07 - .045 * u, 6, { c: ST2 });
    for (const [y, r] of [[.24, .4], [.52, .31], [.77, .21], [.97, .12]])
      S.lathe([[.03, y + .07, 0, { c: ST }], [r * .75, y + .055, .3, { c: SKIN }], [r, y, .6, { e: .9 }], [r * .93, y - .025, .6, { e: .5 }], [.05, y - .01, 0, { c: ST2 }]], 12, {});
  }],
];
const BLOOM = [0xFF88AA, 0x44DDFF, 0xFFCC44, 0x44FFCC, 0xC06BFF];

// avoid : [{ x, z, r }]. S'ouvre la nuit (aK), se penche au passage de la sonde, qui la fait luire.
function _flora(avoid) {
  randStream('flore');
  const m = phong({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, shininess: 8 }, 'flore', {
    vs: 'attribute float aK, aW; varying float vG, vT; uniform float uT, uNi; uniform vec3 uMe;',
    fs: 'varying float vG, vT; uniform float uNi, uT;',
  }, {
    begin_vertex: `{ vec3 o = instanceMatrix[3].xyz; float ph = o.x*.7+o.z*.5, y = position.y;
      transformed.xz *= 1.+aK*(.42*uNi-.14+.05*sin(uT*.9+ph)); transformed.x += sin(uT*.8+ph)*.06*y*y; transformed.z += cos(uT*.63+ph)*.05*y*y;
      vec2 d = o.xz-uMe.xz; float l = length(d); vec2 w = d/max(l,.1)*(1.-smoothstep(.6,2.4,l))*.55*y*y;
      transformed.xz += vec2(dot(w, normalize(instanceMatrix[0].xz)), dot(w, normalize(instanceMatrix[2].xz)));
      vG = aW*(1.+1.1*(1.-smoothstep(1.,7.,l))); vT = ph; }`,
    color_vertex: '=vColor = vec4(1.); vColor.rgb = color*mix(vec3(1.), instanceColor, step(.01,aW));',
  }, { emissivemap_fragment: 'totalEmissiveRadiance += diffuseColor.rgb*(vG*(.14+uNi*(.95+.25*sin(uT*1.1+vT)))+.13);' });

  const free = (x, z, r) => avoid.every(w => Math.hypot(w.x - x, w.z - z) > w.r + r) && Math.hypot(x, z) > 6.5;
  const spots = [], max = isLite() ? 20 : 42;
  for (let k = 0, tuft = 0; k < 400 && tuft < max; k++) {
    const x = rr(-70, 70), z = rr(-70, 70);
    if (!free(x, z, 3.2) || spots.some(s => s.core && Math.hypot(s.x - x, s.z - z) < 11)) continue;
    const n = Math.floor(rr(5, 11)), sp = tuft++ % 4;
    for (let i = 0; i < n; i++) {
      const a = rr(0, TAU), d = i ? .9 + Math.sqrt(rand()) * 2.7 : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (!free(px, pz, 1) || spots.some(s => Math.hypot(s.x - px, s.z - pz) < .75)) continue;
      spots.push({ x: px, z: pz, core: i === 0, s: rr(.55, 1.2) * (i ? 1 : 1.55), ry: rr(0, TAU), sp: rand() < .16 ? Math.floor(rr(0, 4)) : sp, c: C(BLOOM[(sp + Math.floor(rr(0, 2.2))) % 5]) });
    }
  }
  FLORA.forEach(([scale, f], i) => {
    const list = spots.filter(s => s.sp === i);
    if (list.length) inst(shape(f), m, list.map(s => ({ m: at(s.x, H(s.x, s.z) - .03, s.z, s.s * scale, s.ry).clone(), c: s.c })), true);
  });
}

// ── Ciel ──────────────────────────────────────────────────────────────────────
// Coupole, étoiles et soleil s'écartent derrière les huit voisines (à 436 u au plus de la caméra).
const SKY_K = 490 / 210, SUN_DIST = 185 * SKY_K, FAR = 520;

// La voie lactée ne bouge pas : son bruit est calculé une fois, dans une image, et non à chaque pixel de chaque image.
// Ses couleurs sont brutes, comme celles de la coupole de sky.js : pas de conversion à la sortie.
function _milky() {
  const n = isLite() ? 1024 : 2048, t = _look.milkyRT = new THREE.WebGLRenderTarget(n, n / 2, { type: THREE.HalfFloatType, depthBuffer: false });
  t.texture.wrapS = THREE.RepeatWrapping;
  const bake = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 u; ${NOISE}
      void main() { float a = (u.x-.5)*6.2831853, l = (u.y-.5)*3.1415927; vec3 p = vec3(cos(l)*cos(a), sin(l), cos(l)*sin(a));
        float e = dot(p, normalize(vec3(.62,.55,-.5))), bd = exp(-e*e*9.), w = fb(p*2.6+fb(p*3.)*1.1), w3 = fb(p*6.+4.);
        vec3 q = mix(vec3(.06,.07,.24), vec3(.02,.02,.09), smoothstep(-.2,.8,p.y));
        q += bd*(.35*w+.65*(smoothstep(.38,.46,w)*.5+smoothstep(.5,.58,w)*.5))*mix(vec3(.30,.12,.46), vec3(.08,.30,.46), smoothstep(.35,.65, n3(p*2.+7.)));
        q += bd*smoothstep(.58,.68,w)*vec3(.42,.2,.32)*.6; q *= 1.-.3*bd*smoothstep(.5,.66,w3);
        gl_FragColor = vec4(mix(vec3(.05,.06,.2), q, smoothstep(-.35,.1,p.y)), 1.); }`,
  }));
  const s = new THREE.Scene(); s.add(bake);
  renderer.setRenderTarget(t); renderer.render(s, new THREE.Camera()); renderer.setRenderTarget(null);
  bake.geometry.dispose(); bake.material.dispose();

  const o = own(new THREE.Mesh(new THREE.SphereGeometry(488, 40, 28), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { m: { value: t.texture }, o: { value: 0 }, k: { value: 1 } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D m; uniform float o, k; varying vec3 d;
      void main() { vec3 p = normalize(d); gl_FragColor = vec4(textureLod(m, vec2(atan(p.z,p.x)/6.2831853+.5, asin(clamp(p.y,-1.,1.))/3.1415927+.5), 0.).rgb*k, o); }`,
  })));
  o.renderOrder = -5;
  _look.sky.add(o);
  _look.milky = o;
}

const STAR_COLS = [0xE8EEFF, 0xFFE9C8, 0xD8CCFF, 0xC6F2FF, 0xFFD2DE];
function _starPoints(P, S, K) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', f32(P, 3)); g.setAttribute('aS', f32(S, 1)); g.setAttribute('aC', f32(K, 3));
  const o = _points(g, 'attribute float aS; attribute vec3 aC; varying vec3 c; varying float a, z; uniform float uT, uPx, uNi, uStar;',
    'c = aC; z = aS; a = (.62+.38*sin(uT*(.7+fract(aS*7.3)*1.4)+aS*90.))*mix(.62,1.,uNi)*uStar; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize = max(1.6, aS*uPx*.0021);',
    'varying vec3 c; varying float a, z;',
    `vec2 p = (gl_PointCoord-.5)*2.; float r = length(p), k = smoothstep(.42,.3,r)+.4*pow(max(0.,1.-r),2.);
     if (z > 5.6) k += .7*(smoothstep(.09,0.,abs(p.x))+smoothstep(.09,0.,abs(p.y)))*pow(max(0.,1.-r),1.6);
     gl_FragColor = vec4(c*k*a, 1.);`, { uStar: _look.star });
  o.renderOrder = -4;
  _look.sky.add(o);
  return o;
}
function _stars() {
  _s = 303;
  const P = [], S = [], K = [], push = (x, y, z, s, i, k) => { P.push(x * 470, y * 470, z * 470); S.push(s); K.push(...rgb(STAR_COLS[i % 5]).map(v => v * k)); };
  for (let i = 0; i < 500; i++) { const a = R(TAU), d = R(60, 190); v0.set(Math.cos(a) * d, R(15, 160), Math.sin(a) * d); const near = v0.length() < 85; v0.normalize(); push(v0.x, v0.y, v0.z, near ? R(5.7, 7) : R(2.6, 4.4), i, 1); }
  for (let i = 0, n = isLite() ? 400 : 900; i < n; i++) { const y = R(-.75, 1), a = R(TAU), q = Math.sqrt(1 - y * y); push(Math.cos(a) * q, y, Math.sin(a) * q, R(1.3, 2.3), i, .8); }
  _starPoints(P, S, K);
}

// Constellations : les mondes du voyage. Points, puis arêtes ; elles se tracent l'une après l'autre.
const FIGURES = [
  [[[0, -1], [0, -.25], [-.7, 0], [-.6, .6], [0, 1], [.6, .6], [.7, 0]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 1]]],                                                          // l'arbre
  [[[-.85, .1], [-.55, .7], [0, .95], [.55, .7], [.85, .1], [0, -.02], [-.7, -.8], [.12, -1.1], [.62, -.75]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 6], [5, 7], [4, 8]]],     // la méduse
  [[[-1.1, .55], [-.45, .25], [0, -.15], [.45, .3], [1.1, .7], [-.1, -.75], [.25, -.95]], [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5], [5, 6]]],                                                // l'oiseau
  [[[-.6, -.35], [-.72, .25], [0, .72], [.72, .25], [.6, -.35], [0, -.5], [0, 1.25], [-.35, -1], [.35, -1]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [2, 6], [5, 7], [5, 8]]],      // le Projecteur
  [[[.15, -1], [0, -.3], [.12, .3], [-.8, .35], [-.45, .85], [.55, .95], [1, .35]], [[0, 1], [1, 2], [2, 3], [2, 4], [2, 5], [2, 6]]],                                                        // le palmier
  [[[0, -1], [0, -.1], [0, .95], [-.6, -.1], [-.6, .5], [0, .2], [.55, .2], [.55, .7]], [[0, 1], [1, 5], [5, 2], [1, 3], [3, 4], [5, 6], [6, 7]]],                                             // le cactus
  [[[-1, -.7], [-1, .1], [-.5, .1], [-.5, .85], [0, .85], [0, -.15], [.45, -.15], [.45, .5], [.95, .5], [.95, -.7]], Array.from({ length: 9 }, (_, i) => [i, i + 1])],                         // les toits
];
function _constellations() {
  const P = [], A = [], sp = [], sS = [], sC = [], RR = 455;
  FIGURES.forEach(([pts, edges], f) => {
    const az = -.95 + f * TAU / 7, el = [.72, .92, .66, .95, .7, .9, .74][f], o = V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)), r = V(-Math.sin(az), 0, Math.cos(az)), u = o.clone().cross(r);
    if (u.y < 0) u.negate();
    const Q = pts.map(p => o.clone().addScaledVector(r, p[0] * .2).addScaledVector(u, p[1] * .2).setLength(RR));
    Q.forEach((q, i) => { sp.push(q.x, q.y, q.z); sS.push(i % 3 ? 4.6 : 6.2); sC.push(1, .93, .75); });
    edges.forEach(([a, b], i) => {
      const p = Q[a], q = Q[b], d = q.clone().sub(p), p2 = p.clone().addScaledVector(d, .1), q2 = q.clone().addScaledVector(d, -.1), n = d.clone().cross(p).setLength(.62);
      const v = [p2.clone().add(n), p2.clone().sub(n), q2.clone().sub(n), q2.clone().add(n)];
      for (const [k, t] of [[0, 0], [1, 0], [2, 1], [0, 0], [2, 1], [3, 1]]) { P.push(v[k].x, v[k].y, v[k].z); A.push(f, (i + t) / edges.length); }
    });
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', f32(P, 3)); g.setAttribute('aF', f32(A, 2));
  const o = own(new THREE.Mesh(g, sm({
    ...ADD, side: THREE.DoubleSide,
    vertexShader: 'attribute vec2 aF; varying vec2 f; void main() { f = aF; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 f; uniform float uT, uNi;
      void main() { float t = mod(uT+f.x*8., 56.), d = smoothstep(f.y*5., f.y*5.+.35, t)*(1.-smoothstep(40.,46.,t)); gl_FragColor = vec4(vec3(.62,.78,1.)*(.13+.62*d)*uNi, 1.); }`,
  })));
  o.frustumCulled = false; o.renderOrder = -4;
  _look.sky.add(o);
  _starPoints(sp, sS, sC);
}

// La poussière du faisceau, partout autour de la caméra.
function _dust() {
  _s = 12;
  const P = []; for (let i = 0, n = isLite() ? 160 : 420; i < n; i++) P.push(R(), R(), R());
  const g = new THREE.BufferGeometry(); g.setAttribute('position', f32(P, 3));
  _look.dust = _points(g, 'uniform float uT, uPx; varying float a; varying vec3 c;',
    `vec3 b = vec3(46.,18.,46.), p = position*b+vec3(sin(uT*.13+position.y*20.)*1.5, uT*.16*(.4+position.x), cos(uT*.11+position.x*20.)*1.5);
     p = mod(p-cameraPosition, b)-b*.5+cameraPosition; vec4 v = viewMatrix*vec4(p,1.); float d = -v.z;
     a = smoothstep(1.,4.,d)*(1.-smoothstep(16.,24.,d))*(.5+.5*sin(uT*.9+position.z*60.)); c = mix(vec3(.6,.75,1.), vec3(1.,.7,.8), step(.7,position.z));
     gl_Position = projectionMatrix*v; gl_PointSize = uPx*.055/d;`,
    'varying float a; varying vec3 c; uniform float uNi, uDust;', 'float r = length(gl_PointCoord-.5)*2.; gl_FragColor = vec4(c*a*pow(max(0.,1.-r),1.5)*(.35+.45*uNi)*uDust, 1.);', { uDust: { value: 1 } });
}

// ── Cycle de vie ──────────────────────────────────────────────────────────────
// En fin de load(). planets : _planets de space.js ; balls, nodes : voir _balls ; columns : groupes de makeColumn ;
// projector : position du Projecteur ; starMat : { opacity }, que la séance fait monter ; cage : matière des barreaux.
// Rend { ballMat, nodes } : les matières que la séance éteint, les boules du mini-jeu.
export function dressSpace({ map, seance, planets, orbitPos, balls, nodes, columns, projector, starMat, cage, avoid }) {
  _look = {
    own: [], sprites: [], ticks: [], planets: [], group: new THREE.Group(), sky: new THREE.Group(), orbits: new THREE.Group(), beams: new THREE.Group(),
    projector, starMat, star: { value: 1 }, cage: cage && { mat: cage, day: cage.emissive.clone().multiplyScalar(cage.emissiveIntensity) },
    amb: C(0), night: 0, warm: 0, far: camera.far, map: sun.shadow.mapSize.x, ground: terrainMesh_.material, tr: 0, trT: 0,
  };
  const L = _look;
  U.uT.value = 0; for (const v of U.uTrail.value) v.z = -99;
  L.group.add(L.sky);
  scene.add(L.group);

  terrainMesh_.material = _ground(map, seance);
  _columns(columns);
  const kept = _balls(balls, nodes);
  _planets(planets, orbitPos);
  _far();
  _edge();
  _flora([...avoid, ...columns.map(c => ({ x: c.position.x, z: c.position.z, r: .7 })), ...npcs.map(n => ({ x: n.mesh.position.x, z: n.mesh.position.z, r: 1.2 }))]);
  _milky();
  _stars();
  _constellations();
  _dust();

  // Clair de planète, du côté de la Dormeuse. Toujours présent, quitte à être à 0 : en changer le nombre recompilerait tous
  // les shaders. On arrête seulement sa passe d'ombre (shadow.autoUpdate).
  const l = L.moon = new THREE.DirectionalLight(0x8FA4FF, 0), s = l.shadow, c = s.camera;
  l.castShadow = true; s.mapSize.set(2048, 2048); s.bias = -.0005; s.needsUpdate = true;
  c.left = c.bottom = -90; c.right = c.top = 90; c.near = 1; c.far = 220;
  scene.add(l);

  camera.far = FAR; camera.updateProjectionMatrix();
  skyMesh.scale.setScalar(SKY_K); sunDisc.scale.multiplyScalar(SKY_K); sunHalo.scale.multiplyScalar(SKY_K);
  starsMesh.visible = false;
  _shadowMap(2048);
  return kept;
}
function _shadowMap(n) { sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.needsUpdate = true; }

const NIGHT = { fog: C(0).setRGB(.006, .007, .045), amb: C(0x3A3F9A), a: C(0).setRGB(.005, .006, .045), b: C(0).setRGB(.02, .02, .12), c: C(0).setRGB(.01, .01, .06), sil: C(0).setRGB(.012, .014, .06) };
const CAGE_GLOW = C(0xBBCCDD).multiply(C(0).setRGB(.34, .5, .95));

// Appelée chaque image après updateDayNight(), qui réécrit tout le ciel.
export function updateSpaceLook(dt) {
  const L = _look;
  if (!L) return;
  const t = U.uT.value += dt, h = dayTime / CYCLE, hh = h < .5 ? h + 1 : h, sd = U.uSun.value.copy(sun.position).normalize();
  const N = L.night = ss(hh, .77, .87) * (1 - ss(hh, .965, 1.05));
  L.warm = ss(hh, .62, .72) * (1 - ss(hh, .8, .87)) + ss(hh, .97, 1.03) * (1 - ss(hh, 1.18, 1.27));

  L.amb.copy(ambLight.color).multiplyScalar(ambLight.intensity / .65 * 2); // main.js vient de l'atténuer (× 0,65)
  scene.fog.color.lerp(NIGHT.fog, N); renderer.setClearColor(scene.fog.color);
  ambLight.color.lerp(NIGHT.amb, N); ambLight.intensity = lerp(ambLight.intensity, .5, N);
  L.ambI = ambLight.intensity;
  L.sky.position.copy(camera.position); // étoiles et voie lactée à l'infini, sinon le plan lointain les coupe
  sunDisc.position.copy(camera.position).addScaledVector(sd, SUN_DIST); sunHalo.position.copy(sunDisc.position);

  const s = L.planets[SLEEPER].p.group.position;
  L.moon.position.set(s.x, 0, s.z).setLength(64).setY(46);
  sun.shadow.autoUpdate = !(N > .99 && sd.y < 0);
  L.moon.shadow.autoUpdate = N > .005;

  const me = getPlayer().position, tr = U.uTrail.value, last = tr[(L.tr + NT - 1) % NT];
  U.uMe.value.set(me.x, me.y + 1, me.z);
  if (t - L.trT > .13) {
    L.trT = t;
    if (Math.hypot(last.x - me.x, last.y - me.z) > 1.4) { tr[L.tr].set(me.x, me.z, t); L.tr = (L.tr + 1) % NT; } else last.z = Math.max(last.z, t - .5);
  }
  U.uPx.value = renderer.domElement.height;
  for (const f of L.ticks) f(t);
  _apply(1, 1);
}

// La séance, après avoir éteint soleil, ciel et brume : k = ce qu'il en reste, room = 0 salle noire → 1 salle rallumée.
export function dimSpaceLook(k, room) { if (_look) _apply(k, room); }

function _apply(k, room) {
  const L = _look, sky = skyMat.uniforms, N = L.night, n = U.uNi.value = N * room;
  U.uWarm.value = L.warm * room; U.uFloor.value = room; U.uGlass.value = isLite() ? 0 : room;
  U.uSunC.value.copy(sun.color).multiplyScalar(sun.intensity);
  // En séance, ce que la pub renvoie sur la salle s'ajoute à l'ambiante.
  U.uAmb.value.copy(L.amb).multiplyScalar(k).add(c1.copy(ambLight.color).multiplyScalar(Math.max(0, ambLight.intensity - L.ambI * k)));
  U.uFogC.value.copy(scene.fog.color);
  const night = (u, src, c) => u.value.copy(src.value).convertSRGBToLinear().lerp(c1.copy(c).multiplyScalar(k), N); // la coupole affiche ses couleurs brutes
  night(U.uSkA, sky.botColor, NIGHT.a); night(U.uSkB, sky.midColor, NIGHT.b); night(U.uSkC, sky.topColor, NIGHT.c);
  U.uSil.value.copy(U.uSkB.value).lerp(U.uSkC.value, .35).multiplyScalar(1.15).lerp(c1.copy(NIGHT.sil).multiplyScalar(k), N * .8);

  L.moon.intensity = 1.05 * n;
  L.star.value = L.starMat.opacity / .9;
  L.milky.visible = N > .003; L.milky.material.uniforms.o.value = N; L.milky.material.uniforms.k.value = k;
  L.vault.visible = room > .01; // les côtes passeraient devant la maquette, alignée au-dessus de l'écran
  L.beams.visible = L.halo.visible = n > .003;
  L.orbits.visible = room > .01;
  L.dust.material.uniforms.uDust.value = room;
  if (L.cage) { L.cage.mat.emissiveIntensity = 1; L.cage.mat.emissive.copy(L.cage.day).add(c1.copy(CAGE_GLOW).multiplyScalar(n)); }

  L.planets.forEach(({ p, u, halo, beam }, i) => {
    const pos = p.group.position, r = p.radius * p.group.scale.x;
    U.uPl.value[i].set(pos.x, pos.y, pos.z, p.group.visible ? r : 0);
    u.uRad.value = r; u.uAng.value = p.angle; u.uPop.value = p.pop;
    u.uEye.value = i === SLEEPER ? Math.max(.0001, ss(n, .35, .95)) : 0;
    halo.material.opacity = lerp(Math.min(.3, p.pop), lerp(.2, .42, N), room);
    beam.position.copy(L.projector); beam.lookAt(pos); beam.scale.set(r, r, L.projector.distanceTo(pos));
  });
}

export function undressSpace() {
  const L = _look;
  if (!L) return;
  _look = null;
  terrainMesh_.material.dispose(); terrainMesh_.material = L.ground;
  for (const o of L.own) { o.geometry.dispose(); o.material.dispose(); o.dispose?.(); }
  for (const o of L.sprites) o.material.dispose();
  L.milkyRT.dispose();
  scene.remove(L.group, L.moon);
  L.moon.dispose();
  camera.far = L.far; camera.updateProjectionMatrix();
  skyMesh.scale.setScalar(1); sunDisc.scale.divideScalar(SKY_K); sunHalo.scale.divideScalar(SKY_K);
  starsMesh.visible = true;
  sun.shadow.autoUpdate = true;
  _shadowMap(L.map);
}
