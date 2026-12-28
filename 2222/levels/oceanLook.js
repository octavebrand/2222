// L'habillage de l'océan (planche du 28/12, https://claude.ai/artifact/Y9G27H9cwPJA8NxJyP3zWP) : « les abysses, de
// l'étrangeté », poétique le jour, inquiétant la nuit.
//   — l'eau : reflets mouvants au sol, rayons, surface vue de dessous, neige marine, soleil qui tremble ;
//   — la nuit : lueur froide qui découpe les crêtes, filaments et créatures du jardin qui éclairent le fond, racines
//     de lumière entre elles, yeux qui se ferment quand on approche ; de temps en temps une onde traverse le fond ;
//   — méduses et algues (quatre formes chacune, mélangées) aux places tirées par ocean.js, vers tubicoles, corail au
//     pied des ruines, sable lissé et ridé ; au loin, une ville engloutie en silhouettes.
// Toute la lumière ajoutée est calculée dans les shaders : le niveau a déjà trop de PointLight, ne pas en ajouter.
// Les filaments gardent leur forme, leurs places et leurs couleurs (demande de l'utilisateur) : seule l'onde les éclaircit.
import * as THREE from 'three';
import { scene, camera, renderer, rand, randStream, rr, isFreeSpot } from '../world.js';
import { sun, skyMesh, skyMat, starsMesh, starsMat, sunDisc, sunHalo, sunSpriteMat, dayTime, CYCLE } from '../sky.js';
import { getPlayer } from '../player.js';
import { npcs } from '../npc.js';
import { FARM_POS, FIELD_CX, FIELD_CZ } from '../minigames/spores.js';
import { isLite } from '../quality.js';

const TAU = Math.PI * 2, ss = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
const V = (x, y, z) => new THREE.Vector3(x, y, z), C = h => new THREE.Color(h), rgb = h => C(h).toArray();
const D = new THREE.Object3D(), v0 = V(0, 0, 0), c1 = C(0), c2 = C(0);

let _look = null;   // tout ce qui se défait au déchargement ; null hors de l'océan
let _past = false;  // flash du passé de la stèle : la mer s'est retirée, rien de tout ceci n'existe

// ── Effets partagés par tous les matériaux du fond ────────────────────────────
const HOST_COLORS = [0x00EEBB, 0xD020C8, 0xFFB45A, 0x2A7CFF]; // Knox, Vorax, Mélusyne, Abyssa : l'ordre de FARM_POS
const U = {
  uT: { value: 0 }, uMe: { value: V(0, 0, 0) },
  uCa: { value: 0 }, uCaC: { value: C(0) },          // reflets : force, couleur
  uGl: { value: 0 },                                 // lumière des filaments sur ce qui les entoure
  uWv: { value: new THREE.Vector4(0, 0, -99, 0) },   // onde : centre, rayon, force
  uNi: { value: 0 },                                 // nuit des filaments
  uJa: { value: 0 }, uJr: { value: 0 },              // jardin : lueurs, racines
  uHp: { value: [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)] }, uHc: { value: HOST_COLORS.map(C) },
};
const GARDEN = `vec2(${FIELD_CX.toFixed(2)},${FIELD_CZ.toFixed(2)})`;
const FX = `
uniform float uT, uCa, uGl, uNi, uJa, uJr; uniform vec3 uCaC, uMe, uHp[4], uHc[4]; uniform vec4 uWv;
float web(vec2 p, float t) {
  p += .6*vec2(sin(p.y*1.3+t), cos(p.x*1.1-t*.8)); p += .35*vec2(sin(p.y*2.3-t*1.1), cos(p.x*2.1+t*.9));
  return 1. - smoothstep(0., .42, abs(sin(p.x)+sin(p.y)));
}
float caus(vec2 p) {
  float m = .35 + .65*smoothstep(-.6, .9, sin(p.x*.13+uT*.07) + sin(p.y*.11-uT*.05));
  return (web(p*1.25, uT*.6)*.6 + web(p.yx*.87+4., uT*.45)*.5) * m;
}
// Chaque créature éclaire autour d'elle, jusqu'au milieu du champ, et respire à son rythme.
vec3 garden(vec3 w, vec3 n, vec3 col) {
  vec3 s = vec3(0.);
  if (uJa < .001 || distance(w.xz, ${GARDEN}) > 30.) return s;
  for (int i = 0; i < 4; i++) {
    vec3 l = uHp[i] - w; float d = length(l); if (d > 15.5) continue;
    float k = max(0., 1.-d/15.5);
    k *= k * (.82 + .18*sin(uT*.7 + float(i)*1.9));
    s += uHc[i]*k*(col*(.35 + .65*max(0., dot(n, l/d)))*2.1 + .014);
    s += uHc[i]*(1.-smoothstep(2.6, 4., length(l.xz)))*(1.-smoothstep(2.6, 4.1, l.y))*.09;
  }
  return s*uJa;
}
// Trois fils par créature, qui se rejoignent au centre ; la lumière y court vers le milieu.
vec3 roots(vec2 p) {
  vec3 s = vec3(0.); vec2 c = ${GARDEN};
  if (uJr < .001 || distance(p, c) > 15.) return s;
  for (int i = 0; i < 4; i++) {
    vec2 a = uHp[i].xz, v = c - a; float L = length(v); v /= L;
    vec2 q = p - a; float t = dot(q, v)/L, e = dot(q, vec2(-v.y, v.x));
    if (t < .12 || t > 1. || abs(e) > 6.) continue;
    float b = sin(3.14159*t), fi = float(i);
    for (int j = 0; j < 3; j++) {
      float fj = float(j), o = (fj-1.)*2.6*b + b*(.55*sin(t*11.+fi*2.+fj*4.) + .25*sin(t*23.+fj*3.));
      float d = abs(e-o), w = mix(.13, .05, t), run = pow(.5+.5*sin(6.2832*(t*1.6-uT*.16+fj*.33+fi*.21)), 6.);
      s += mix(uHc[i], vec3(.35,1.,.7), t*t*.7) * ((1.-smoothstep(w*.4, w, d))*(.3+1.1*run) + exp(-d*2.6)*(.05+.16*run)) * smoothstep(.12, .24, t);
    }
  }
  s += vec3(.35,1.,.7)*exp(-distance(p, c)*1.5)*(.35+.15*sin(uT*.9));
  return s*uJr;
}
vec3 wave(vec2 p) {
  float d = distance(p, uWv.xy) - uWv.z, f = d > 0. ? exp(-d*d*.8) : exp(d*.3)*.2 + .8*exp(-d*d*.35);
  return mix(vec3(.05,.75,.8), vec3(.5,.2,.95), .5+.5*sin(uWv.z*.09))*f*uWv.w;
}`;

// Ajoute ces lumières à un matériau Phong ou Lambert, le sien ou celui du niveau, sans toucher à sa couleur.
// glow : lit l'attribut aG (lumière reçue des filaments) ; wave : sensibilité à l'onde ; vary, vtx, frag : ajouts propres
// à une matière ; key : un nom par combinaison (le programme compilé est partagé entre matériaux de même clé).
function deep(m, { key, glow = false, wave = .5, attr = '', vary = '', vtx = '', frag = '', roots = false }) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vW; ${glow ? 'attribute vec3 aG; varying vec3 vG;' : ''} uniform float uT, uNi; uniform vec3 uMe; ${attr} ${vary}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vtx}\n${glow ? 'vG = aG;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 w = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          w = instanceMatrix * w;
        #endif
          vW = (modelMatrix * w).xyz; }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; ${glow ? 'varying vec3 vG;' : ''} ${vary} ${FX}`)
      .replace('#include <emissivemap_fragment>', `{
        vec3 wn = inverseTransformDirection(normal, viewMatrix); float up = smoothstep(-.1, .8, wn.y);
        float ca = uCa*up*(1.-smoothstep(30., 85., distance(vW, cameraPosition)));
        if (ca > .001) totalEmissiveRadiance += diffuseColor.rgb*uCaC*(caus(vW.xz+vW.y*.4)*ca);
        if (uWv.w > .001) totalEmissiveRadiance += wave(vW.xz)*(${wave.toFixed(2)}*(.35+.65*up));
        totalEmissiveRadiance += garden(vW, wn, diffuseColor.rgb);
        ${roots ? 'totalEmissiveRadiance += roots(vW.xz);' : ''}
        ${glow ? 'totalEmissiveRadiance += vG*uGl*(.4+.6*up);' : ''}
      }
      ${frag}`);
  };
  m.customProgramCacheKey = () => 'ocean-' + key;
  return m;
}
// Matériaux du niveau (ruines, épave, PNJ…) : rendus tels quels au déchargement, certains sont partagés entre niveaux.
function _patch(m, o) {
  if (!(m.isMeshPhongMaterial || m.isMeshLambertMaterial) || Object.hasOwn(m, 'onBeforeCompile')) return;
  _look.patched.push(deep(m, o));
}
const _patchAll = (root, o) => root.traverse(c => { if (c.isMesh) [].concat(c.material).forEach(m => _patch(m, o)); });

// ── Outils ────────────────────────────────────────────────────────────────────
const own = o => { _look.own.push(o); return o; };
const flat = (o, d) => deep(new THREE.MeshPhongMaterial({ flatShading: true, ...o }), d);
const iattr = (g, name, a, k) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(a), k));
// list : [{ m: Matrix4, c?: Color }]
function inst(geo, mat, list) {
  if (!list.length) { geo.dispose(); mat.dispose(); return null; }
  const o = own(new THREE.InstancedMesh(geo, mat, list.length));
  list.forEach((l, i) => { o.setMatrixAt(i, l.m); if (l.c) o.setColorAt(i, l.c); });
  o.receiveShadow = true;
  o.frustumCulled = false; // couvre toute la carte
  _look.group.add(o);
  return o;
}
// Ce que le shader place lui-même : pas de matrices, juste un nombre de copies.
function copies(geo, mat, n) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = geo.index; Object.assign(g.attributes, geo.attributes); g.instanceCount = n;
  const o = own(new THREE.Mesh(g, mat));
  o.frustumCulled = false;
  _look.group.add(o);
  return o;
}

// Forme à facettes : positions, couleurs, et trois poids lus par les shaders —
// aK contraction de la cloche, aL distance au point d'attache (ce qui ondule), aW lueur propre.
function shape(f) {
  const P = [], K = [], aK = [], aL = [], aW = [];
  const tri = (...vs) => { for (const v of vs) { const o = v[3]; P.push(v[0], v[1], v[2]); K.push(...o.c); aK.push(o.k ?? 0); aL.push(o.l ?? 0); aW.push(o.e ?? 0); } };
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  const ring = (rows, n, at) => { for (let i = 0; i < rows - 1; i++) for (let j = 0; j < n; j++) quad(at(i, j), at(i, (j + 1) % n), at(i + 1, (j + 1) % n), at(i + 1, j)); };
  // prof : [rayon, hauteur, contraction] ; edge : un sommet sur deux du bord déborde ; stripe : couleur d'une côte sur deux.
  const lathe = (prof, n, o) => ring(prof.length, n, (i, j) => {
    const [r, y, k] = prof[i], a = j / n * TAU, w = i === prof.length - 1 && j % 2 ? o.edge : 1;
    return [Math.cos(a) * r * w, y - (w - 1) * .6, Math.sin(a) * r * w, { k, c: o.stripe && j % 2 ? o.stripe : o.c }];
  });
  const tube = (path, w, n, o) => ring(path.length, n, (i, j) => {
    const u = i / (path.length - 1), a = j / n * TAU, r = w(u), q = path[i];
    return [q[0] + Math.cos(a) * r, q[1], q[2] + Math.sin(a) * r, o(u)];
  });
  const blob = (x, y, z, r, o, sy = 1) => {
    const g = new THREE.IcosahedronGeometry(1, 0), a = g.attributes.position.array;
    for (let i = 0; i < a.length; i += 9) tri(...[0, 3, 6].map(q => [x + a[i + q] * r, y + a[i + q + 1] * r * sy, z + a[i + q + 2] * r, o]));
    g.dispose();
  };
  f({ tri, quad, lathe, tube, blob });
  const g = new THREE.BufferGeometry();
  for (const [name, a, k] of [['position', P, 3], ['color', K, 3], ['aK', aK, 1], ['aL', aL, 1], ['aW', aW, 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, k));
  g.computeVertexNormals();
  return g;
}

// ── Filaments : ce qu'ils éclairent, calculé une fois au chargement ───────────
function _tufts(filaments) {
  const L = _look.tufts = [], m = new THREE.Matrix4();
  for (const mesh of filaments) {
    const c = mesh.material.emissive;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      const e = m.elements, x = e[12], z = e[14], h = Math.hypot(e[4], e[5], e[6]), y = e[13] - h / 2;
      const t = L.find(t => t.c.equals(c) && Math.hypot(t.x / t.w - x, t.z / t.w - z) < 3);
      if (t) { t.x += x * h; t.z += z * h; t.y = Math.min(t.y, y); t.w += h; }
      else L.push({ x: x * h, z: z * h, y, w: h, c });
    }
  }
  for (const t of L) { t.x /= t.w; t.z /= t.w; t.k = Math.min(1.6, .5 + t.w * .06); }
}
function glowAt(x, y, z) {
  let r = 0, g = 0, b = 0;
  for (const t of _look.tufts) {
    const d = Math.hypot(x - t.x, (y - t.y) * .8, z - t.z);
    if (d < 9) { const k = (1 - d / 9) ** 2 * t.k; r += t.c.r * k; g += t.c.g * k; b += t.c.b * k; }
  }
  return [r, g, b];
}
// Lumière reçue, sommet par sommet, par un objet posé (ruines, épave).
function _glowMesh(o) {
  const p = o.geometry.attributes.position, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) a.set(glowAt(...v0.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray()), i * 3);
  o.geometry.setAttribute('aG', new THREE.BufferAttribute(a, 3));
}

// ── Sol ───────────────────────────────────────────────────────────────────────
// Le maillage et les couleurs du niveau, facettes lissées. Les rides ne sont que des normales : le relief ne bouge pas.
function _soilMat() {
  const m = deep(new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 2 }), { key: 'sol', glow: true, roots: true });
  const f = m.onBeforeCompile;
  m.onBeforeCompile = s => {
    f(s);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 p = vW.xz; float wz = sin(p.x*.11+1.)*1.6 + sin(p.y*.17)*1.3 + sin(p.x*.4+p.y*.3)*.25;
        float a = dot(p, vec2(.55,.83))*4.6 + wz*3.2, patchy = smoothstep(-.5, .7, sin(p.x*.09+2.)*cos(p.y*.08)+.4*sin(p.x*.23+p.y*.19));
        float k = patchy*(1.-smoothstep(14., 46., distance(vW, cameraPosition)));
        normal = normalize(normal + (viewMatrix*vec4(.55*cos(a), 0., .83*cos(a), 0.)).xyz*.24*k);
        diffuseColor.rgb *= 1. + .1*k*sin(a); }`);
  };
  return m;
}
const GRID = 110; // subdivisions du terrain (buildTerrain, ocean.js), sur ±100
function _ground(terrain, H, wreck) {
  const geo = terrain.geometry, p = geo.attributes.position, col = geo.attributes.color, g = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) g.set(glowAt(p.getX(i), p.getY(i), p.getZ(i)), i * 3);
  geo.setAttribute('aG', new THREE.BufferAttribute(g, 3));
  terrain.material.dispose();
  terrain.material = _soilMat();

  const cell = v => clamp(Math.round((v + 100) / 200 * GRID), 0, GRID);
  const colorAt = (x, z) => { const i = cell(z) * (GRID + 1) + cell(x); return [col.getX(i), col.getY(i), col.getZ(i)]; };

  // Le fond continue au-delà du bord du terrain, dans ses couleurs, jusque sous la ville.
  const E = [], P = [], K = [], step = 200 / GRID;
  for (const [x0, z0, dx, dz] of [[-100, -100, 1, 0], [100, -100, 0, 1], [100, 100, -1, 0], [-100, 100, 0, -1]])
    for (let i = 0; i < GRID; i++) E.push([x0 + dx * i * step, z0 + dz * i * step]);
  const at = ([x, z], k) => {
    const h = H(x, z), a = Math.atan2(z, x);
    return [x * (1 + k * .15), h + (-5 - h) * Math.min(1, k * k * .1) + k * k * .11 * (3 + 2.6 * Math.sin(a * 7) + 2 * Math.sin(a * 16 + 1)), z * (1 + k * .15)];
  };
  E.forEach((a, i) => {
    const b = E[(i + 1) % E.length], ca = colorAt(...a), cb = colorAt(...b);
    for (let k = 0; k < 5; k++) {
      P.push(...at(a, k), ...at(b, k), ...at(b, k + 1), ...at(a, k), ...at(b, k + 1), ...at(a, k + 1));
      K.push(...ca, ...cb, ...cb, ...ca, ...cb, ...ca);
    }
  });
  const far = new THREE.BufferGeometry();
  far.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  far.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
  far.computeVertexNormals();
  _look.group.add(own(new THREE.Mesh(far, new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 2, side: THREE.DoubleSide }))));

  // Bourrelets de l'épave : couchés sur le relief (leur dessous dépassait dans les pentes) et de la couleur du sable
  // qui les entoure, au lieu d'un gris uni qui faisait une tache noire.
  const mounds = wreck.group.children[1].children, mat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 2 });
  mounds[0].material.dispose();
  for (const m of mounds) {
    const q = m.geometry.attributes.position, k = [];
    for (let i = 0; i < q.count; i++) {
      const { x, y, z } = v0.fromBufferAttribute(q, i).applyMatrix4(m.matrixWorld);
      q.setY(i, (H(x, z) + y - 2 * m.position.y) / m.scale.y);
      k.push(...colorAt(x, z));
    }
    m.geometry.computeVertexNormals();
    m.geometry.setAttribute('color', new THREE.Float32BufferAttribute(k, 3));
    m.material = mat; m.receiveShadow = true;
  }
}

// Pieds des ruines : sommets au ras du sol, espacés d'au moins 1,1 u.
function _feet(decor, H) {
  const out = [];
  for (const g of decor) g.traverse(o => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v0.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      const { x, y, z } = v0;
      if (Math.abs(y - H(x, z)) < .5 && out.every(q => Math.hypot(q[0] - x, q[1] - z) > 1.1)) out.push([x, z]);
    }
  });
  return out;
}
const CORAL = [0x8A4A6A, 0xB0605A, 0x6A5A9A, 0xC29A62, 0x9A5A86].map(C);
function _coral(decor, H) {
  randStream('corail');
  const dome = [], cup = [], gd = [], gc = [], lite = isLite();
  for (const [x0, z0] of _feet(decor, H)) {
    const n = lite ? 1 : 2 + Math.floor(rand() * 3), col = CORAL[Math.abs(Math.round(x0 * .13 + z0 * .09)) % 5];
    for (let i = 0; i < n; i++) {
      const a = rr(0, TAU), r = rr(.15, .75), x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r, y = H(x, z), s = rr(.12, .42), isDome = rand() < .62;
      D.position.set(x, y + s * .15, z); D.rotation.set(rr(-.3, .3), rr(0, TAU), rr(-.3, .3));
      D.scale.set(s, s * (isDome ? rr(.5, .8) : 1.5), s); D.updateMatrix();
      (isDome ? dome : cup).push({ m: D.matrix.clone(), c: col.clone().multiplyScalar(rr(.75, 1.25) * (isDome ? 1 : 1.2)) });
      (isDome ? gd : gc).push(...glowAt(x, y, z));
    }
  }
  const mat = () => flat({ side: THREE.DoubleSide }, { key: 'corail', glow: true });
  const g = new THREE.IcosahedronGeometry(1, 1); iattr(g, 'aG', gd, 3); inst(g, mat(), dome);
  const h = new THREE.CylinderGeometry(.8, .3, 1, 7, 1, true); h.translate(0, .4, 0); iattr(h, 'aG', gc, 3); inst(h, mat(), cup);
}

// ── Méduses ───────────────────────────────────────────────────────────────────
const VIO = rgb(0x8844CC), VIO_L = rgb(0xB57BEE), VIO_D = rgb(0x6622AA), CORE = rgb(0xE3B4FF);
// Bras plissés : n rubans de longueur L et de demi-largeur w, attachés à r du centre.
const arms = (S, n, L, w, r, ruff) => {
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + .3, ca = Math.cos(a), sa = Math.sin(a), m = 12;
    const at = (j, s) => {
      const u = j / m, q = r * (1 - u * .35), k = w * Math.sin(Math.PI * Math.min(1, u * .85 + .15)) * s, f = ruff * Math.sin(j * 1.9 + i) * s;
      return [ca * (q + f) - sa * k, -.1 - u * L, sa * (q + f) + ca * k, { c: VIO_L.map(v => v * (1.15 - u * .75) * (i % 2 ? .7 : 1)), l: u * L, e: .12 + .25 * (1 - u) }];
    };
    for (let j = 0; j < m; j++) S.quad(at(j, -1), at(j, 1), at(j + 1, 1), at(j + 1, -1));
  }
};
const threads = (S, n, r, y, L0, L1, w, c) => {
  for (let i = 0; i < n; i++) {
    const a = (i + .5) / n * TAU, L = lerp(L0, L1, (i * 5 % 7) / 6);
    S.tube(Array.from({ length: 9 }, (_, j) => [Math.cos(a) * r, y - L * j / 8, Math.sin(a) * r]), u => w * (1 - u * .85), 3, u => ({ c, l: u * L, k: .8 * (1 - u), e: .15 + .5 * u }));
  }
};
const MEDUSAS = [
  { // cloche
    bell: S => S.lathe([[.02, 1, 0], [.42, .92, .1], [.78, .6, .35], [.95, .12, .7], [1, -.3, 1], [.9, -.5, 1]], 12, { c: VIO, edge: 1.14 }),
    body: S => {
      S.blob(0, .22, 0, .34, { c: CORE, e: 1 }, .8);
      for (let i = 0; i < 4; i++) S.blob(Math.cos(i * TAU / 4) * .32, .3, Math.sin(i * TAU / 4) * .32, .17, { c: VIO_L, e: .8 });
      arms(S, 4, 2.3, .17, .22, .1); threads(S, 10, .88, -.42, 1.6, 3, .028, VIO_D);
    },
  },
  { // voile
    bell: S => S.lathe([[.02, .78, 0], [.4, .7, .1], [.7, .35, .5], [.82, -.1, 1], [.74, -.22, 1]], 10, { c: VIO, edge: 1.2 }),
    body: S => { S.blob(0, .2, 0, .26, { c: CORE, e: 1 }); arms(S, 5, 4.6, .42, .4, .26); threads(S, 5, .7, -.2, 2, 3.4, .022, VIO_D); },
  },
  { // ombrelle
    bell: S => S.lathe([[.02, .5, 0], [.6, .42, .1], [1.08, .16, .5], [1.4, -.12, 1], [1.3, -.24, 1]], 16, { c: VIO, stripe: VIO_L, edge: 1.07 }),
    body: S => { S.blob(0, .1, 0, .3, { c: CORE, e: 1 }, .55); threads(S, 22, 1.24, -.18, 1, 2.4, .022, VIO_L); arms(S, 3, 1.3, .1, .14, .05); },
  },
  { // chaîne
    bell: S => S.lathe([[.02, .7, 0], [.34, .6, .1], [.56, .2, .6], [.5, -.15, 1]], 9, { c: VIO, edge: 1.1 }),
    body: S => {
      const P = Array.from({ length: 40 }, (_, j) => { const u = j / 39; return [Math.sin(u * 5) * 1.1 * u, -.1 - u * 7.5, Math.cos(u * 4) * u - u]; });
      S.tube(P, u => .05 * (1 - u * .6), 4, u => ({ c: VIO_L, l: u * 7.5, e: .5 }));
      S.blob(0, .15, 0, .22, { c: CORE, e: 1 });
      for (let j = 3; j < 38; j += 2) {
        const u = j / 39, s = 1 - u * .55, a = j * 1.3, q = P[j], lit = j % 4 === 1;
        S.blob(q[0] + Math.cos(a) * .2 * s, q[1], q[2] + Math.sin(a) * .2 * s, .19 * s, { c: lit ? CORE : VIO_L, l: u * 7.5, e: lit ? 1 : .35 }, 1.25);
      }
    },
  },
];
// Contraction, puis les bras qui suivent avec retard.
const SWIM = `float ph = uT*(.9+.35*aP) + aP*40., pu = pow(.5+.5*sin(ph), 2.), lg = ph*.8 - aL*1.1, ll = aL*(1.-.03*aL);
  transformed.xz *= 1. - .24*pu*aK; transformed.y += .16*pu*aK;
  transformed.x += sin(lg)*.13*ll; transformed.z += cos(lg*.8+aP*9.)*.11*ll; transformed.y += .1*pu*min(aL, 1.);
  vWt = aW*(.65+.35*sin(ph-aL*1.6));`;
const _medMat = (o, key, lum) => flat({ vertexColors: true, side: THREE.DoubleSide, ...o }, {
  key, wave: .8, attr: 'attribute float aK, aL, aW, aP;', vary: 'varying float vWt;', vtx: SWIM,
  frag: `{ float fc = abs(dot(normalize(vViewPosition), normal)); totalEmissiveRadiance += diffuseColor.rgb*(${lum}); }`,
});
function _medusas(list) {
  _look.swarms = [];
  MEDUSAS.forEach((kind, q) => {
    const l = list.map((d, i) => ({ ...d, p: i * .37 % 1 })).filter((_, i) => i % 4 === q);
    if (!l.length) return;
    // Le corps d'abord : la cloche, translucide, se dessine par-dessus.
    for (const [part, mat] of [
      ['body', _medMat({}, 'meduse-corps', '(.25+vWt*(.7+.5*uNi))*(.3+.9*pow(fc, 1.6))')],
      ['bell', _medMat({ transparent: true, opacity: .62 }, 'meduse-cloche', '.22+.3*uNi+(.5+.7*uNi)*pow(1.-fc, 2.)')],
    ]) {
      const g = shape(kind[part]);
      iattr(g, 'aP', l.map(d => d.p), 1);
      _look.swarms.push({ l, o: inst(g, mat, l.map(() => ({ m: new THREE.Matrix4() }))) });
    }
  });
}
// Elles dérivent en rond autour de la place tirée par ocean.js.
function _drift(t) {
  for (const { l, o } of _look.swarms) {
    l.forEach((d, i) => {
      const a = d.a + t * d.v;
      D.position.set(d.x + (Math.cos(a) - Math.cos(d.a)) * d.d, d.baseY + 1 + Math.sin(t * d.floatSpeed * .5 + d.a) * 1.1, d.z + (Math.sin(a) - Math.sin(d.a)) * d.d);
      D.rotation.set(Math.cos(a) * .16, a, Math.sin(a) * .16);
      D.scale.setScalar(d.bodyR * 1.1); D.updateMatrix();
      o.setMatrixAt(i, D.matrix);
    });
    o.instanceMatrix.needsUpdate = true;
  }
}

// ── Algues : aux places et dans les verts de scatterSeaweed, sous un même courant ─
const gr = v => [v, v * 1.02, v * .92];
const WEEDS = [
  { k: 1.55, f: S => { // ruban
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4, r = .05 + i * .025, h = .6 + (i * 3 % 5) * .1, n = 8;
      const at = (j, s) => {
        const u = j / n, q = r + u * u * .16, b = a + u * 2.4, k = .05 * Math.pow(Math.sin(Math.PI * (u * .9 + .1)), .6) * s;
        return [Math.cos(a) * q + Math.cos(b) * k, h * u, Math.sin(a) * q + Math.sin(b) * k, { c: gr(.6 + u * 1.5), l: h * u }];
      };
      for (let j = 0; j < n; j++) S.quad(at(j, -1), at(j, 1), at(j + 1, 1), at(j + 1, -1));
    }
  } },
  { k: 2.7, f: S => { // laminaire
    const stem = u => [Math.sin(u * 5) * .025, u, Math.cos(u * 4) * .025];
    S.tube(Array.from({ length: 10 }, (_, j) => stem(j / 9)), u => .012 * (1 - u * .85), 4, u => ({ c: gr(.7 + u * .5), l: u }));
    for (let i = 1; i < 15; i++) {
      const u = i / 15, q = stem(u), a = i * 2.4, L = .2 * (1.1 - u * .5), ca = Math.cos(a), sa = Math.sin(a);
      const at = (v, s) => { const k = .034 * Math.sin(Math.PI * (v * .85 + .12)) * s; return [q[0] + ca * L * v - sa * k, u + .1 * v - .1 * v * v, q[2] + sa * L * v + ca * k, { c: gr(1 + v * 1.1), l: u }]; };
      S.blob(q[0] + ca * .018, u, q[2] + sa * .018, .015, { c: gr(1.9), l: u }, 1.4);
      for (let j = 0; j < 3; j++) S.quad(at(j / 3, -1), at(j / 3, 1), at((j + 1) / 3, 1), at((j + 1) / 3, -1));
    }
  } },
  { k: 1.5, f: S => { // éventail
    const o = v => ({ c: gr(.7 + v * 1.4), l: v * .35 });
    const branch = (x, y, a, L, w, d) => {
      const x2 = x + Math.sin(a) * L, y2 = y + Math.cos(a) * L, z = .05 * Math.sin(x * 9), nx = Math.cos(a) * w, ny = -Math.sin(a) * w;
      S.quad([x - nx, y - ny, z, o(y)], [x + nx, y + ny, z, o(y)], [x2 + nx * .7, y2 + ny * .7, z, o(y2)], [x2 - nx * .7, y2 - ny * .7, z, o(y2)]);
      if (d) for (const s of d > 3 ? [-1, 0, 1] : [-1, 1]) branch(x2, y2, a * .8 + s * (.52 - d * .045), L * .78, w * .68, d - 1);
    };
    branch(0, 0, 0, .24, .035, 5);
  } },
  { k: 1.05, f: S => { // tubes, dont la bouche luit
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4, r = i ? .17 : 0, h = [1, .72, .85, .5, .62, .4][i], x = Math.cos(a) * r, z = Math.sin(a) * r;
      const P = Array.from({ length: 6 }, (_, j) => [x * (1 + j * .12), h * j / 5, z * (1 + j * .12)]), t = P[5];
      S.tube(P, u => .055 + .035 * u + (u > .95 ? .02 : 0), 6, u => ({ c: gr(.6 + u * 1.3), l: u * h * .3 }));
      const m = Array.from({ length: 6 }, (_, j) => [t[0] + Math.cos(j / 6 * TAU) * .085, h - .03, t[2] + Math.sin(j / 6 * TAU) * .085, { c: [1.5, 2.6, 2], e: 1, l: h * .3 }]);
      for (let j = 1; j < 5; j++) S.tri(m[0], m[j], m[j + 1]);
    }
  } },
];
function _weedMat() {
  const m = deep(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), {
    key: 'algue', glow: true, attr: 'attribute float aK, aL, aW;', vary: 'varying float vWt;',
    vtx: `{ vec3 ip = instanceMatrix[3].xyz; float hh = length(instanceMatrix[1].xyz), b = aL*aL*hh*.16 + aL*.05*hh, q = uT*.8 - ip.x*.16 - ip.z*.1;
      vec3 cu = vec3(.8+sin(q)*.9+.3*sin(q*2.3-aL*3.), -.35*aL, .45+cos(q*.7)*.6)*b;
      transformed += (transpose(mat3(instanceMatrix))*cu)/(hh*hh); vWt = aW; }`,
    frag: 'totalEmissiveRadiance += diffuseColor.rgb*(.12+vWt*(.25+1.1*uNi));',
  });
  // Éclairées comme le sol, quelle que soit l'orientation de la feuille : sinon une lame sur deux vire au noir.
  const f = m.onBeforeCompile;
  m.onBeforeCompile = s => {
    f(s);
    s.vertexShader = s.vertexShader.replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);');
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  return m;
}
function _weeds({ mesh, data }) {
  // Par nappes : une sorte domine chaque coin de la carte, avec un peu de mélange aux lisières.
  const kind = (d, i) => { const n = Math.sin(d.px * .085 + 1.4) + Math.cos(d.pz * .09 + d.px * .02) + (i * 37 % 10) / 10 - .5; return n < -.7 ? 3 : n < .1 ? 0 : n < .9 ? 1 : 2; };
  WEEDS.forEach(({ k, f }, q) => {
    const list = [], a = [];
    data.forEach((d, i) => {
      if (kind(d, i) !== q) return;
      D.position.set(d.px, d.py - .06, d.pz); D.rotation.set(0, d.ry, 0); D.scale.setScalar(clamp(d.h, .8, 2.8) * k); D.updateMatrix();
      mesh.getColorAt(i, c1);
      list.push({ m: D.matrix.clone(), c: c1.clone().multiplyScalar(1.5) });
      a.push(...glowAt(d.px, d.py, d.pz));
    });
    const g = shape(f); iattr(g, 'aG', a, 3);
    inst(g, _weedMat(), list);
  });
}

// ── Faune étrange ─────────────────────────────────────────────────────────────
const _farFromNpcs = (x, z, r) => npcs.every(n => Math.hypot(n.mesh.position.x - x, n.mesh.position.z - z) > r);
function _rockList(mesh) {
  const m = new THREE.Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => { mesh.getMatrixAt(i, m); const e = m.elements; return [e[12], e[13], e[14], Math.hypot(e[0], e[1], e[2])]; });
}

// Paires, œil seul ou grappe de cinq ; deux fois sur trois derrière un rocher.
function _eyes(rocks, H) {
  randStream('yeux');
  const n = isLite() ? 24 : 46, O = [], Q = [];
  for (let t = 0; O.length < n * 3 && t < 900; t++) {
    const r = rocks.length && t % 3 < 2 ? rocks[t % rocks.length] : null, a = rr(0, TAU);
    const x = r ? r[0] + Math.cos(a) * (r[3] + .5) : rr(-70, 70), z = r ? r[2] + Math.sin(a) * (r[3] + .5) : rr(-70, 70);
    if (!_farFromNpcs(x, z, 5) || Math.hypot(x, z) < 14) continue;
    const kind = [0, 0, 0, 1, 0, 2][O.length / 3 % 6];
    O.push(x, H(x, z) + (kind === 1 ? 1.5 : rr(.5, 1.3)), z);
    Q.push(rand(), kind === 1 ? 1.05 : kind === 2 ? .8 : rr(.42, .75), kind, rand());
  }
  const g = new THREE.PlaneGeometry(2, 1);
  iattr(g, 'aO', O, 3); iattr(g, 'aQ', Q, 4); // aQ : phase, taille, sorte, couleur
  _look.eyes = copies(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, uOn: { value: 0 } },
    vertexShader: `attribute vec3 aO; attribute vec4 aQ; uniform float uT, uOn; uniform vec3 uMe; varying vec2 u; varying float o, ty, cl, fa;
      void main() { u = uv*2.-1.; u.x *= 2.; ty = aQ.z; cl = aQ.w;
        float b = fract(uT*(.09+.06*aQ.x)+aQ.x*7.), blink = 1. - smoothstep(0., .012, b)*(1.-smoothstep(.02, .035, b));
        o = smoothstep(8., 12., distance(aO, uMe))*blink*uOn; fa = 1. - smoothstep(38., 72., distance(aO, cameraPosition));
        vec4 p = viewMatrix*vec4(aO+vec3(0., .12*sin(uT*.6+aQ.x*30.), 0.), 1.); p.xy += position.xy*aQ.y; gl_Position = projectionMatrix*p; }`,
    fragmentShader: `varying vec2 u; varying float o, ty, cl, fa;
      vec2 eye(vec2 p, float r, float op) { p /= r; float l = op*(1.-p.x*p.x)*.8, k = smoothstep(.06, -.06, abs(p.y)-l)*step(abs(p.x), 1.);
        return vec2(k*step(.04, op), smoothstep(.02, -.05, length(p*vec2(3.2,1.1))-.62)); }
      void main() { vec2 e = vec2(0.);
        if (ty < .5) { vec2 a = eye(u-vec2(.62,0.), .42, o), b = eye(u+vec2(.62,0.), .42, o); e = a.x > b.x ? a : b; }
        else if (ty < 1.5) e = eye(u, .95, o);
        else for (int i = 0; i < 5; i++) { float f = float(i); vec2 a = eye(u-vec2((f-2.)*.72, .28*cos(f*1.57)), .26, clamp(o*1.6-f*.12, 0., 1.)*step(.05, o)); if (a.x > e.x) e = a; }
        vec3 c = cl < .45 ? vec3(1.,.9,.5) : cl < .75 ? vec3(.55,1.,.9) : vec3(1.,.62,.85);
        float a = e.x*fa; if (a < .02) discard; gl_FragColor = vec4(mix(c, vec3(.02,0.,.05), e.y), a); }`,
  }), O.length / 3);
}

const TUBES = [0xD8D0C0, 0xC8C0B0, 0xDDD5C5].map(C), PLUMES = [0xE8527A, 0xF07A8C, 0xC94A9A].map(C);
function _worms(rocks, H) {
  randStream('vers');
  const n = isLite() ? 10 : 20, spots = [], tubes = [], plumes = [], P = [];
  const ok = (x, z) => isFreeSpot(x, z, 1.5) && _farFromNpcs(x, z, 5) && Math.hypot(x, z) > 6
    && spots.every(s => Math.hypot(s[0] - x, s[1] - z) > 9) && rocks.every(r => Math.hypot(r[0] - x, r[2] - z) > r[3] + 1);
  // La première touffe dans la vue d'arrivée (la sonde regarde vers -Z), pour qu'on les découvre tout de suite.
  for (let t = 0; t < 40 && !spots.length; t++) { const a = -Math.PI / 2 + rr(-.9, .9), r = rr(7, 11), x = Math.cos(a) * r, z = Math.sin(a) * r; if (ok(x, z)) spots.push([x, z]); }
  for (let t = 0; t < 600 && spots.length < n; t++) { const x = rr(-66, 66), z = rr(-66, 66); if (ok(x, z)) spots.push([x, z]); }
  spots.forEach(([cx, cz], s) => {
    for (let i = 0; i < 7 + s % 5; i++) {
      const a = i * 2.4, r = .24 * Math.sqrt(i), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, h = rr(.7, 1.9) * (1 - r * .35), k = rr(.8, 1.25);
      D.position.set(x, H(x, z) - .1, z); D.rotation.set(Math.sin(a) * r * .35, 0, -Math.cos(a) * r * .35); D.scale.set(k, h, k); D.updateMatrix();
      tubes.push({ m: D.matrix.clone(), c: TUBES[i % 3] });
      D.translateY(h); D.rotateY(a); D.scale.setScalar(k * .55); D.updateMatrix();
      plumes.push({ m: D.matrix.clone(), c: PLUMES[s % 3].clone().multiplyScalar(rr(.85, 1.15)) });
      P.push(rand());
    }
  });
  const tg = new THREE.CylinderGeometry(.115, .085, 1, 7, 1, true); tg.translate(0, .5, 0);
  inst(tg, flat({ side: THREE.DoubleSide }, { key: 'simple' }), tubes);
  const pg = shape(S => {
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU, ca = Math.cos(a), sa = Math.sin(a), c = u => Array(3).fill(.7 + u * .6);
      const at = (u, s) => { const r = .1 + u * u * .5, w = .16 * Math.sin(Math.PI * (u * .8 + .15)) * s; return [ca * r - sa * w, u * (1 - u * .15), sa * r + ca * w, { c: c(u), l: u, e: u }]; };
      for (let j = 0; j < 3; j++) S.quad(at(j / 3, -1), at(j / 3, 1), at((j + 1) / 3, 1), at((j + 1) / 3, -1));
    }
  });
  iattr(pg, 'aP', P, 1);
  inst(pg, flat({ vertexColors: true, side: THREE.DoubleSide }, {
    key: 'panache', wave: .8, attr: 'attribute float aK, aL, aW, aP;', vary: 'varying float vWt;',
    // Ils rentrent dans leur tube à l'approche de la sonde.
    vtx: `{ vec3 ip = instanceMatrix[3].xyz; float r = smoothstep(4.2, 6.4, distance(ip.xz, uMe.xz)+aP*1.6);
      transformed.xz *= mix(.12, 1., r)*(1.+.08*sin(uT*1.4+aP*20.)*aL); transformed.y = transformed.y*mix(.7, 1., r) - (1.-r)*1.1;
      transformed.x += .14*aL*sin(uT*.8-ip.x*.16); vWt = aW; }`,
    frag: 'totalEmissiveRadiance += diffuseColor.rgb*(.12+vWt*vWt*uNi*.45);',
  }), plumes);
}

// ── L'eau : neige marine, surface, rayons, soleil ─────────────────────────────
const SURF = 48;
const add = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending };
function _water() {
  const L = _look, P = [], q = [], lite = isLite();
  // Une boîte de 46 × 24 × 46 u qui suit la caméra : les grains sortis d'un côté rentrent de l'autre.
  randStream('neige');
  for (let i = 0, n = lite ? 420 : 1300; i < n; i++) { P.push(rand(), rand(), rand()); q.push(rand()); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(q, 1));
  L.snow = own(new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, uCol: { value: C(0) }, uA: { value: 0 }, uPx: { value: 1 } },
    vertexShader: `attribute float aP; uniform float uT, uPx; varying float a;
      void main() { vec3 b = vec3(46.,24.,46.), w = position*b + vec3(sin(uT*.3+aP*30.)*.7+uT*.16, -uT*(.28+.35*aP), cos(uT*.24+aP*50.)*.7);
        w = cameraPosition + mod(w-cameraPosition, b) - b*.5; vec4 v = viewMatrix*vec4(w, 1.); float d = -v.z;
        a = smoothstep(.6, 3., d)*(1.-smoothstep(12., 22., d))*(.35+.65*aP);
        gl_Position = projectionMatrix*v; gl_PointSize = (14.+34.*aP*aP)/d*1.6*uPx; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uA; varying float a;
      void main() { float r = length(gl_PointCoord-.5)*2.; gl_FragColor = vec4(uCol, a*uA*smoothstep(1., .35, r));
        #include <colorspace_fragment>
      }`,
  })));
  L.snow.frustumCulled = false;

  L.surf = own(new THREE.Mesh(new THREE.PlaneGeometry(760, 760), new THREE.ShaderMaterial({
    ...add, uniforms: { ...U, uCol: { value: C(0) }, uSun: { value: V(0, 0, 0) }, uSC: { value: C(0) }, uA: { value: 0 } },
    vertexShader: 'varying vec3 w; void main() { w = (modelMatrix*vec4(position, 1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(w, 1.); }',
    fragmentShader: `varying vec3 w; uniform vec3 uCol, uSun, uSC; uniform float uA; ${FX}
      void main() { float far = 1.-smoothstep(30., 230., distance(w.xz, cameraPosition.xz)), s = exp(-pow(distance(w.xz, uSun.xz)/46., 2.));
        float c = web(w.xz*.13, uT*.35)*.6 + web(w.zx*.077+3., uT*.25)*.6;
        gl_FragColor = vec4((uCol*(c*.32+.1)*far + uSC*s*(.22+c*.9))*uA, 1.); }`,
  })));
  L.surf.rotation.x = -Math.PI / 2;
  L.surf.renderOrder = -1;

  // Le disque de sky.js, redessiné pour trembler à travers la surface ; sa Sprite reste celle du flash du passé.
  L.disc = own(new THREE.Mesh(new THREE.PlaneGeometry(18 * SKY_K, 18 * SKY_K), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, c: { value: C(0) }, o: { value: 1 } },
    vertexShader: 'varying vec2 u; void main() { u = (uv*2.-1.)*9./7.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }',
    fragmentShader: `varying vec2 u; uniform vec3 c; uniform float uT, o;
      void main() { vec2 p = u; p.x += .07*sin(p.y*5.+uT*1.3) + .02*sin(p.y*11.-uT*1.9); p.y += .03*sin(p.x*4.+uT);
        gl_FragColor = vec4(c, smoothstep(1., .9, length(p))*o);
        #include <colorspace_fragment>
      }`,
  })));
  L.disc.renderOrder = -3;
  L.sky.add(L.snow, L.surf, L.disc);

  if (lite) return;
  const n = 26, r = new THREE.PlaneGeometry(1, 1), a = [];
  randStream('rayons');
  for (let i = 0; i < n * 4; i++) a.push(rand());
  iattr(r, 'aR', a, 4);
  L.rays = copies(r, new THREE.ShaderMaterial({
    ...add, uniforms: { ...U, uCol: { value: C(0) }, uDir: { value: V(0, 1, 0) }, uA: { value: 0 } },
    vertexShader: `attribute vec4 aR; uniform vec3 uDir; uniform float uT; varying vec2 u; varying float f;
      void main() { u = uv; vec2 b = vec2(120.), c = mod(aR.xy*b-cameraPosition.xz, b) - b*.5;
        vec3 top = vec3(cameraPosition.x+c.x, ${SURF}., cameraPosition.z+c.y) + uDir*vec3(1.,0.,1.)*10., p = top - uDir*66.*(1.-uv.y);
        p += normalize(cross(uDir, cameraPosition-p))*position.x*mix(3., 8., aR.z)*(1.5-.5*uv.y);
        f = (.4+.6*sin(uT*(.2+.3*aR.w)+aR.w*40.))*smoothstep(5., 18., length(c))*(1.-smoothstep(46., 60., length(c)));
        gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.); }`,
    fragmentShader: `varying vec2 u; varying float f; uniform vec3 uCol; uniform float uA;
      void main() { float s = pow(sin(3.14159*u.x), 2.), v = smoothstep(0., .55, u.y)*(1.-smoothstep(.8, 1., u.y)); gl_FragColor = vec4(uCol*max(f, 0.)*s*v*uA, 1.); }`,
  }), n);
  L.sky.add(L.rays);
}

// ── La ville engloutie, au loin ───────────────────────────────────────────────
function _city() {
  // Son propre tirage, fixe : la silhouette validée sur la planche, la même quelle que soit la graine du niveau.
  let s = 717;
  const R = (a, b) => { s = s * 16807 % 2147483647; return a + s / 2147483647 * (b - a); };
  const P = [], K = [];
  const put = (g, a, r, y, ry, k, tilt = 0) => {
    g.rotateZ(tilt); g.rotateY(ry); g.translate(Math.cos(a) * r, y - 8, Math.sin(a) * r);
    const f = g.index ? g.toNonIndexed() : g, p = f.attributes.position.array;
    for (let i = 0; i < p.length; i++) P.push(p[i]);
    for (let i = 0; i < p.length / 3; i++) K.push(k);
    g.dispose(); f.dispose();
  };
  const near = r => r > 145 ? .74 : 1; // les plus lointains se fondent davantage dans l'eau
  const col = (a, r, h, w, k, tilt) => { const c = new THREE.CylinderGeometry(w * .86, w, h, 8); c.translate(0, h / 2, 0); put(c, a, r, 0, 0, k, tilt); };
  // Temples immenses : rangée de fûts, linteau, fronton brisé.
  for (const [a, r, n, h, w] of [[-1.75, 128, 6, 36, 2.6], [.35, 150, 7, 42, 3], [1.9, 132, 5, 30, 2.4], [3.3, 146, 6, 40, 2.9], [-.75, 158, 5, 46, 3.2]]) {
    const k = near(r), gap = w * 3.4, ry = -a - Math.PI / 2, lw = gap * (n - 1.6), la = a - gap * .3 / r;
    for (let i = 0; i < n; i++) {
      const da = (i - (n - 1) / 2) * gap / r, broken = (i * 7 + n) % 5 === 0;
      col(a + da, r, broken ? h * R(.35, .6) : h, w, k);
      if (!broken) put(new THREE.BoxGeometry(w * 2.7, w * .7, w * 2.7), a + da, r, h + w * .3, ry - da, k);
    }
    put(new THREE.BoxGeometry(lw, w * 1.1, w * 2.4), la, r, h + w * 1.2, ry, k);
    const t = new THREE.Shape([[-lw / 2, 0], [lw * .12, 0], [lw * .1, lw * .11], [-lw * .02, lw * .17], [-lw / 2, 0]].map(q => new THREE.Vector2(...q)));
    put(new THREE.ExtrudeGeometry(t, { depth: w * 1.6, bevelEnabled: false }), la, r, h + w * 1.75, ry, k);
  }
  // Fûts isolés, penchés, et deux arches.
  for (let i = 0; i < 16; i++) { const a = R(0, TAU), r = R(118, 172); col(a, r, R(16, 40), R(1.6, 3), r > 145 ? .7 : 1, R(-.16, .16)); }
  for (const [a, r, R0] of [[2.55, 124, 15], [-2.6, 155, 22]]) {
    put(new THREE.TorusGeometry(R0, R0 * .13, 5, 14, Math.PI * .86), a, r, 14, -a - Math.PI / 2, near(r));
    for (const q of [-1, 1]) col(a + q * R0 / r, r, q > 0 ? 15 : 19, R0 * .15, near(r));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(K, 1));
  // Hors de la brume de la scène, qui les effacerait : fondues dans sa couleur par le bas, dans celle du ciel par le haut.
  _look.city = own(new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uFog: { value: scene.fog.color }, uSil: { value: C(0) } },
    vertexShader: 'attribute float aD; varying float k; varying vec3 w; void main() { w = position; k = aD; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.); }',
    fragmentShader: `varying float k; varying vec3 w; uniform vec3 uFog, uSil;
      void main() { vec3 n = normalize(cross(dFdx(w), dFdy(w)));
        gl_FragColor = vec4(mix(uFog, uSil*(.88+.16*abs(n.x)+.1*n.y), smoothstep(-4., 17., w.y)*k), 1.);
        #include <colorspace_fragment>
      }`,
  })));
  _look.sky.add(_look.city);
}

// ── Cycle de vie ──────────────────────────────────────────────────────────────
// Le ciel s'écarte (×SKY_K) pour passer derrière la ville, comme dans la forêt (forestLook.js).
const SKY_K = 1.9, SUN_DIST = 185 * SKY_K, FAR = 420;

// En fin de load(). medusas, weeds (scatterSeaweed) : seules leurs places servent ; le reste est habillé sur place.
export function dressOcean({ H, terrain, medusas, weeds, filaments, rocks, props, decor, wreck }) {
  _past = false;
  _look = { own: [], patched: [], group: new THREE.Group(), sky: new THREE.Group(), far: camera.far, wave: { t: 12, x: 0, z: 0 } };
  _look.group.add(_look.sky);
  scene.add(_look.group);
  scene.updateMatrixWorld();
  FARM_POS.forEach(([x, z], i) => U.uHp.value[i].set(x, H(x, z) + 4.2, z));

  _tufts(filaments);
  _ground(terrain, H, wreck);
  for (const g of [...decor, wreck.group]) { g.traverse(o => { if (o.isMesh) _glowMesh(o); }); _patchAll(g, { key: 'ruine', glow: true }); }
  for (const m of filaments) _patch(m.material, { key: 'filament', wave: 2.4 });
  const rl = _rockList(rocks);
  iattr(rocks.geometry, 'aG', rl.flatMap(r => glowAt(r[0], r[1], r[2])), 3);
  _patch(rocks.material, { key: 'ruine', glow: true });
  for (const o of [...props, ...npcs.map(n => n.mesh)]) _patchAll(o, { key: 'simple' });

  _coral(decor, H);
  _medusas(medusas);
  _weeds(weeds);
  _eyes(rl, H);
  _worms(rl, H);
  _water();
  _city();

  // Lueur des abysses, à contre-jour. Présente même à 0 : en changer le nombre recompilerait tous les shaders.
  _look.deep = new THREE.DirectionalLight(0x5F86E0, 0);
  _look.deep.position.set(-50, 16, -60);
  scene.add(_look.deep);

  camera.far = FAR; camera.updateProjectionMatrix();
  skyMesh.scale.setScalar(SKY_K); starsMesh.scale.setScalar(SKY_K); starsMat.size *= SKY_K;
  sunDisc.scale.multiplyScalar(SKY_K); sunHalo.scale.multiplyScalar(SKY_K);
}

function _dark() { for (const k of ['uCa', 'uGl', 'uNi', 'uJa', 'uJr']) U[k].value = 0; U.uWv.value.w = 0; }

export function setOceanLookPast(on) {
  if (!_look) return;
  _past = on;
  _look.group.visible = !on;
  if (on) { _look.deep.intensity = 0; _dark(); }
}

// 0 le jour, 1 la nuit : l'éclat des filaments (animateFilaments, ocean.js) et de tout ce qui luit avec eux.
export function filamentNight() {
  const h = dayTime / CYCLE;
  return h >= .28 && h <= .58 ? 0 : h >= .84 || h <= .08 ? 1 : h < .28 ? 1 - (h - .08) / .2 : (h - .58) / .26;
}

const NIGHT = { fog: C(0x10254A), bot: C(0x16305C), mid: C(0x0B1A38), snow: C(0x7FA6D8) };
const WAVE_EVERY = 17, WAVE_SPEED = 13;

// Appelée chaque image après updateDayNight(), qui réécrit tout le ciel.
export function updateOceanLook(dt) {
  const L = _look;
  if (!L) return;
  U.uT.value += dt;
  const sd = v0.copy(sun.position).normalize();
  sunDisc.position.copy(camera.position).addScaledVector(sd, SUN_DIST);
  sunHalo.position.copy(sunDisc.position);
  if (_past) return;

  const sky = skyMat.uniforms, h = dayTime / CYCLE, night = h < .5 ? h + 1 : h, elev = Math.asin(sd.y), el = elev * 180 / Math.PI;
  const nf = filamentNight(), N = ss(night, .77, .88) * (1 - ss(night, .96, 1.04)), day = ss(el, 2, 26), low = ss(el, -3, 6), dusk = low * (1 - day);
  const hor = c1.copy(sky.botColor.value);

  U.uMe.value.copy(getPlayer().position); U.uMe.value.y += 1;
  U.uNi.value = nf;
  U.uCa.value = .55 * day + .4 * dusk; U.uCaC.value.copy(sun.color);
  U.uGl.value = .155 * nf;
  U.uJa.value = .75 * nf; U.uJr.value = .875 * nf;

  L.wave.t += dt;
  if (L.wave.t > WAVE_EVERY && L.tufts.length) { const t = L.tufts[Math.floor(Math.random() * L.tufts.length)]; L.wave = { t: 0, x: t.x, z: t.z }; }
  const r = L.wave.t * WAVE_SPEED;
  U.uWv.value.set(L.wave.x, L.wave.z, r, (.3 + .7 * nf) * ss(L.wave.t, 0, .6) * (1 - ss(r, 75, 130)));

  _drift(U.uT.value);
  L.eyes.material.uniforms.uOn.value = ss(nf, .55, .95);
  L.eyes.visible = nf > .55;

  L.deep.intensity = .6 * N;
  scene.fog.color.lerp(NIGHT.fog, N * .55); renderer.setClearColor(scene.fog.color);
  sky.botColor.value.lerp(NIGHT.bot, N * .55); sky.midColor.value.lerp(NIGHT.mid, N * .5);

  // Pendant la plongée d'arrivée (oceanDive.js), le ciel est caché : elle a sa propre surface, ses rayons et sa neige.
  L.sky.visible = skyMesh.visible;
  if (!L.sky.visible) return;

  L.disc.visible = sunDisc.visible && sunSpriteMat.opacity > 0;
  L.disc.position.copy(sunDisc.position); L.disc.lookAt(camera.position);
  L.disc.material.uniforms.c.value.copy(sun.color); L.disc.material.uniforms.o.value = sunSpriteMat.opacity;
  sunSpriteMat.opacity = 0;

  const S = L.surf.material.uniforms, up = Math.min(150, (SURF - camera.position.y) / Math.max(.05, sd.y));
  L.surf.position.set(camera.position.x, SURF, camera.position.z);
  S.uA.value = .1 * N + .75 * day + .5 * dusk; S.uCol.value.copy(hor); S.uSC.value.copy(sun.color).multiplyScalar(low);
  S.uSun.value.set(camera.position.x + sd.x * up, 0, camera.position.z + sd.z * up);

  if (L.rays) {
    const R = L.rays.material.uniforms, a = Math.atan2(sd.z, sd.x), e = Math.max(elev, .75); // jamais couchés, même au couchant
    R.uA.value = .2 * day + .13 * dusk; R.uCol.value.copy(sun.color);
    R.uDir.value.set(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
    L.rays.visible = R.uA.value > .001;
  }

  const W = L.snow.material.uniforms;
  W.uCol.value.copy(hor).lerp(c2.setRGB(1, 1, 1), .35).lerp(NIGHT.snow, N * .6);
  W.uA.value = lerp(.62, .4, N);
  W.uPx.value = renderer.getPixelRatio() / 2;

  // La coupole affiche ses couleurs brutes : reconverties pour teinter la ville comme le ciel qu'on voit derrière.
  c2.copy(sky.midColor.value).lerp(sky.topColor.value, .3).convertSRGBToLinear();
  L.city.material.uniforms.uSil.value.copy(scene.fog.color).lerp(c2, .62).multiplyScalar(lerp(.8, .35, nf));
}

export function undressOcean() {
  const L = _look;
  if (!L) return;
  _look = null;
  _dark();
  for (const o of L.own) { o.geometry.dispose(); o.material.dispose(); o.dispose?.(); }
  for (const m of L.patched) { delete m.onBeforeCompile; delete m.customProgramCacheKey; m.needsUpdate = true; }
  scene.remove(L.group, L.deep);
  L.deep.dispose();
  camera.far = L.far; camera.updateProjectionMatrix();
  skyMesh.scale.setScalar(1); starsMesh.scale.setScalar(1); starsMat.size /= SKY_K;
  sunDisc.scale.divideScalar(SKY_K); sunHalo.scale.divideScalar(SKY_K);
}
