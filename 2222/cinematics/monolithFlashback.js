// Flash du passé au monolithe de la forêt (« AN 2301 — BON POUR HABITATION »), v2
// du 20/10 — plus long, découpé en plans, décor plus riche, musique étouffée
// (retour : « décor pauvre, cadrage pauvre, pas vu le chien ») :
//   A. gros plan sur la stèle, l'image grésille, la musique s'étouffe, mélodie sinistre ;
//   B. le monde clignote entre présent et passé, puis bascule : sol nu, ciel rouille ;
//   C. plan large derrière la foule qui marche vers l'horizon : ville en silhouette,
//      cheminées qui fument, pylônes et câbles, souches, poussière qui souffle ;
//   D. travelling à côté de l'enfant et de son chien (« Le chien s'appelait Pluie »,
//      capsule de la même forêt) ;
//   E. les navettes décollent, la caméra suit la première ;
//   F. silence : gros plan sur la silhouette près de la stèle, qui se retourne vers
//      la sonde (deux yeux), glitch ;
//   G. retour au présent, la forêt repousse, la musique revient.
// Le niveau fournit setPast(on) (masque/réaffiche sa végétation) et trees (groupes
// d'arbres, qu'on fait regrandir). Sons : emplacements cine-monolithe-* (public/audio/sfx).
import * as THREE from 'three';
import { scene, camera, renderer, terrainMesh_, rr, rand } from '../world.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
// Relief du niveau courant (la forêt d'une autre graine n'a pas le relief commun de world.js).
import { activeHeightFn as H } from '../levelManager.js';
import { skyMat, ambLight, clouds } from '../sky.js';
import { getPlayer } from '../player.js';
import { makeFolkKit, animateWalk } from './pastFolk.js';
import { playTone, playNoise, playSfxOr } from '../audio/sfx.js';
import { audioManager } from '../audio/AudioManager.js';
import { triggerMonologue } from '../monologue.js';
import { MONOLOGUES } from '../dialogues.js';
import { queueCinematic, easeInOut, phase, placeCamera } from './index.js';

// TURN → BACK : le retournement (0,8 s) puis ~2 s de stupeur, face à face (réglage du 20/10).
const FLICKER = 1.6, PAST = 3.0, CHILD = 6.5, LAUNCH = 9.5, LAUNCH2 = 10.6, FREEZE = 12.0, TURN = 12.3,
      BACK = 15.4, END = 17.3;
// Instants où le monde bascule pendant le clignotement (passé sur les indices pairs).
const FLIPS = [1.6, 1.72, 1.95, 2.05, 2.35, 2.46, 2.8];
const CROWD_N = 24;
const PAST_SKY = { top: new THREE.Color(0x7A4A34), mid: new THREE.Color(0xA8683A), bot: new THREE.Color(0xD0905A) };
const PAST_FOG = new THREE.Color(0xB08060), PAST_GROUND = new THREE.Color(0xA08A70), PAST_AMB = new THREE.Color(0xFFB080);
const IGNITE = new THREE.Color(0xFFF0C8);
// Bouffées des navettes (spawn de _smokePool) : vapeur au repos, nuage roulé sur l'aire, colonne de la montée.
const DUST = new THREE.Color(0xC8A07A);
const VENT = { life: 4, from: 1.5, to: 7, alpha: 0.5, color: new THREE.Color(0xFFFFFF), fade: DUST };
const BILLOW = { life: 10, from: 6, to: 36, alpha: 0.9, color: new THREE.Color(0xF4EADA), fade: DUST, drag: 0.9 };
const BILLOW_HOT = { ...BILLOW, color: new THREE.Color(0xFFB870) };
const TRAIL = { life: 7, from: 3, to: 16, alpha: 0.85, color: new THREE.Color(0xFFF2DC), fade: DUST, drag: 0.6 };

const _tex = (draw, size = 128) => {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
const _glowTex = () => _tex((x, s) => {
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
}, 64);
// Soleil voilé : disque net, halo large (la ville se découpe dessus).
const _sunTex = () => _tex((x, s) => {
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,240,205,1)'); g.addColorStop(0.2, 'rgba(255,232,190,1)'); g.addColorStop(0.23, 'rgba(255,205,140,0.55)');
  g.addColorStop(0.5, 'rgba(255,180,110,0.18)'); g.addColorStop(1, 'rgba(255,170,100,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
}, 256);

// Fumées et vapeurs du passé : un seul nuage de points (un appel de dessin). Chaque bouffée grossit,
// change de couleur et se fond dans le brouillard du passé ; taille par point (PointsMaterial n'en a qu'une).
function _smokePool(max) {
  const pos = new Float32Array(max * 3), tint = new Float32Array(max * 3), alpha = new Float32Array(max), size = new Float32Array(max);
  const vel = new Float32Array(max * 3), age = new Float32Array(max), life = new Float32Array(max).fill(1);
  const s0 = new Float32Array(max), s1 = new Float32Array(max), a0 = new Float32Array(max), drag = new Float32Array(max);
  const c0 = new Float32Array(max * 3), c1 = new Float32Array(max * 3);
  age.fill(1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { scale: { value: 300 }, fogColor: { value: PAST_FOG }, fogNear: { value: 15 }, fogFar: { value: 230 } },
    vertexShader: `attribute vec3 tint; attribute float alpha; attribute float size; uniform float scale;
      varying vec3 vC; varying float vA, vD;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = size * scale / -mv.z;
        vC = tint; vA = alpha; vD = -mv.z;
      }`,
    fragmentShader: `uniform vec3 fogColor; uniform float fogNear, fogFar; varying vec3 vC; varying float vA, vD;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        float r = dot(q, q);
        if (r > 1.0) discard;
        vec3 c = vC * (1.08 - 0.3 * gl_PointCoord.y); // dessous de la bouffée plus sombre
        gl_FragColor = vec4(mix(c, fogColor, smoothstep(fogNear, fogFar, vD)), vA * pow(1.0 - r, 1.7));
      }`,
    transparent: true, depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  let next = 0;
  function spawn(x, y, z, vx, vy, vz, { life: l, from, to, alpha: a = 0.8, color, fade, drag: dr = 0 }) {
    const i = next; next = (next + 1) % max;
    pos.set([x, y, z], i * 3); vel.set([vx, vy, vz], i * 3);
    age[i] = 0; life[i] = l; s0[i] = from; s1[i] = to; a0[i] = a; drag[i] = dr;
    c0.set([color.r, color.g, color.b], i * 3); c1.set([fade.r, fade.g, fade.b], i * 3);
  }
  function step(dt, wind) {
    mat.uniforms.scale.value = renderer.domElement.height * 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    for (let i = 0; i < max; i++) {
      if (age[i] >= life[i]) { alpha[i] = 0; continue; }
      age[i] += dt;
      const k = Math.min(1, age[i] / life[i]), damp = Math.exp(-drag[i] * dt);
      for (let a = 0; a < 3; a++) {
        vel[i * 3 + a] *= damp;
        pos[i * 3 + a] += (vel[i * 3 + a] + wind.getComponent(a) * k) * dt;
        tint[i * 3 + a] = c0[i * 3 + a] + (c1[i * 3 + a] - c0[i * 3 + a]) * k;
      }
      size[i] = s0[i] + (s1[i] - s0[i]) * (1 - (1 - k) * (1 - k));
      alpha[i] = a0[i] * Math.min(1, age[i] * 3) * (1 - k * k);
    }
    for (const n of ['position', 'tint', 'alpha', 'size']) geo.attributes[n].needsUpdate = true;
  }
  return { points, spawn, step };
}

// Navette de la colonisation : coque crème aux bandes de la pub HORIZONS (clin d'œil à la séance),
// quatre propulseurs, flamme en deux cônes et un halo.
function _shuttle(glow) {
  const g = new THREE.Group();
  const hull = new THREE.MeshLambertMaterial({ color: 0xEDE4D3, flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: 0x2E2824, flatShading: true });
  const prof = [[0, 0], [2, 0], [2, 15], [1.9, 17], [1.5, 19.4], [0.9, 21.2], [0.3, 22.3], [0, 22.6]];
  g.add(new THREE.Mesh(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 14), hull));
  for (const [y, h, c] of [[12.4, 1.2, 0xFF4FB8], [13.6, 0.35, 0x3FE6FF], [2.6, 0.5, 0x2E2824], [17.8, 0.3, 0x2E2824]]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(2.03, 2.03, h, 14, 1, true), new THREE.MeshLambertMaterial({ color: c }));
    band.position.y = y;
    g.add(band);
  }
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.6, 1.2, 12, 1, true), dark);
  nozzle.position.y = -0.5;
  g.add(nozzle);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2, x = Math.cos(a) * 2.55, z = Math.sin(a) * 2.55;
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 8, 10), hull);
    b.position.set(x, 4.4, z);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.8, 10), hull);
    cap.position.set(x, 9.3, z);
    const nz = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 0.7, 8, 1, true), dark);
    nz.position.set(x, 0.05, z);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.4, 1.4), dark);
    fin.position.set(Math.cos(a) * 3.6, 1.4, Math.sin(a) * 3.6);
    fin.rotation.y = -a;
    g.add(b, cap, nz, fin);
  }
  const flame = new THREE.Group();
  const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false };
  const outer = new THREE.Mesh(new THREE.ConeGeometry(2.4, 16, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xFF8A3A, opacity: 0.55, ...add }));
  outer.rotation.x = Math.PI; outer.position.y = -8;
  const core = new THREE.Mesh(new THREE.ConeGeometry(1.3, 7, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xFFF4D8, opacity: 0.95, ...add }));
  core.rotation.x = Math.PI; core.position.y = -3.5;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xFFB060, opacity: 0.9, ...add }));
  halo.scale.setScalar(26); halo.position.y = -3;
  flame.add(outer, core, halo);
  flame.position.y = -0.8;
  flame.visible = false;
  g.add(flame);
  return { g, flame, halo };
}

// Tour de lancement en treillis, une seule géométrie ; un feu rouge au sommet.
function _gantry(steel) {
  const parts = [];
  const box = (w, h, d, x, y, z) => parts.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) box(0.35, 34, 0.35, x, 17, z);
  for (let y = 3; y < 34; y += 3.4) { box(3.4, 0.22, 0.22, 0, y, -1.6); box(3.4, 0.22, 0.22, 0, y, 1.6); box(0.22, 0.22, 3.4, -1.6, y, 0); box(0.22, 0.22, 3.4, 1.6, y, 0); }
  for (const y of [9, 16, 23]) box(4.2, 0.4, 0.4, 3.6, y, 0); // bras d'accès vers la navette
  return new THREE.Mesh(mergeGeometries(parts), steel);
}

// Décor du passé, rangé dans un groupe affiché seulement quand on y est.
function _pastDecor(mono, d, side) {
  const g = new THREE.Group(), blinkers = [], glow = _glowTex();
  const at = (along, lateral) => mono.clone().addScaledVector(d, along).addScaledVector(side, lateral);
  const ring = (angle, r) => mono.clone().addScaledVector(d.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, angle), r);
  const smoke = _smokePool(4000);
  const emitters = [];

  // Soleil voilé, bas sur l'horizon, derrière la ville.
  const sunP = at(215, -30); // plan lointain de la caméra : 250 u
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: _sunTex(), fog: false, depthWrite: false, transparent: true }));
  sun.position.set(sunP.x, H(sunP.x, sunP.z) + 62, sunP.z);
  sun.scale.setScalar(150);
  sun.renderOrder = -1;
  g.add(sun);

  // Ville en silhouette : trois rangées en arc autour de la stèle, de plus en plus pâles avec la distance
  // (perspective atmosphérique peinte, sans éclairage : un décor de matte painting). Pas de fenêtres allumées
  // (retirées le 27/12 : pas cohérent).
  const rows = [
    { n: 46, r: [118, 132], h: [7, 22], w: [8, 16], color: 0x4A2F24 },
    { n: 56, r: [155, 178], h: [12, 40], w: [8, 18], color: 0x7A4A34 },
    { n: 60, r: [196, 222], h: [22, 62], w: [9, 20], color: 0xA9694A },
  ];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  for (const row of rows) {
    const blocks = [];
    const put = (p, rad, w, h, dep, y0) => { // y0 : pied du bloc
      q.setFromUnitVectors(Z, rad);
      sc.set(w, h, dep);
      m4.compose(new THREE.Vector3(p.x, y0 + h / 2, p.z), q, sc);
      blocks.push(m4.clone());
    };
    for (let i = 0; i < row.n; i++) {
      const a = -1.3 + 2.6 * (i + rand() * 0.8) / row.n;
      const p = ring(a, rr(...row.r)), rad = p.clone().sub(mono).setY(0).normalize();
      const w = rr(...row.w), dep = rr(7, 14), h = rr(...row.h) * (rand() < 0.12 ? 1.8 : 1), y0 = H(p.x, p.z) - 3;
      put(p, rad, w, h, dep, y0);
      // Retraits et flèches : des toits variés font la silhouette.
      if (rand() < 0.45) put(p, rad, w * rr(0.45, 0.7), h * rr(0.2, 0.45), dep * 0.7, y0 + h);
      if (rand() < 0.18) put(p, rad, 0.7, rr(8, 18), 0.7, y0 + h);
    }
    const city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: row.color, fog: false }), blocks.length);
    blocks.forEach((b, i) => city.setMatrixAt(i, b));
    city.frustumCulled = false;
    g.add(city);
  }
  const blink = (p, s = 3) => {
    const b = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xFF3020, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    b.position.copy(p); b.scale.setScalar(s);
    b.userData.ph = rand() * 6;
    g.add(b); blinkers.push(b);
  };
  // Trois tours repères, fines et très hautes, feu rouge au sommet.
  const tower = new THREE.MeshBasicMaterial({ color: 0x8A553C, fog: false });
  for (const a of [-0.62, 0.18, 0.84]) {
    const p = ring(a, rr(185, 200)), h = rr(95, 125), y0 = H(p.x, p.z) - 3;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 5.5, h, 6), tower);
    m.position.set(p.x, y0 + h / 2, p.z);
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.5, 20, 0.5), tower);
    mast.position.set(p.x, y0 + h + 10, p.z);
    g.add(m, mast);
    blink(new THREE.Vector3(p.x, y0 + h + 20, p.z), 6);
  }
  // Tours de refroidissement : vapeur blanche.
  const coolProf = [[16, 0], [13, 10], [10.2, 26], [10, 30], [10.8, 38]].map(([x, y]) => new THREE.Vector2(x, y));
  for (const a of [-0.32, 0.55]) {
    const p = ring(a, 150), y0 = H(p.x, p.z) - 2;
    const m = new THREE.Mesh(new THREE.LatheGeometry(coolProf, 16), new THREE.MeshBasicMaterial({ color: 0x6E4430, fog: false, side: THREE.DoubleSide }));
    m.position.set(p.x, y0, p.z);
    g.add(m);
    emitters.push({ p: new THREE.Vector3(p.x, y0 + 38, p.z), rate: 5, acc: 0, spread: 7, vy: 5,
      o: { life: 11, from: 16, to: 48, alpha: 0.6, color: new THREE.Color(0xF2E4CC), fade: new THREE.Color(0xC89068), drag: 0.1 } });
  }
  // Cheminées rayées qui crachent une fumée sombre, couchée par le vent.
  const chimney = new THREE.MeshBasicMaterial({ color: 0x3A2620, fog: false });
  const stripe = new THREE.MeshBasicMaterial({ color: 0xB0442E, fog: false });
  for (const ang of [-1.0, -0.6, -0.1, 0.32, 0.72, 1.08]) {
    const h = rr(30, 46), p = ring(ang, rr(124, 136)), y0 = H(p.x, p.z) - 2;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.4, h, 8), chimney);
    c.position.set(p.x, y0 + h / 2, p.z);
    g.add(c);
    for (const k of [0.78, 0.9]) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.68, h * 0.05, 8), stripe);
      s.position.set(p.x, y0 + h * k, p.z);
      g.add(s);
    }
    blink(new THREE.Vector3(p.x, y0 + h + 0.8, p.z));
    emitters.push({ p: new THREE.Vector3(p.x, y0 + h, p.z), rate: 16, acc: 0, spread: 0.6, vy: 5,
      o: { life: 13, from: 3, to: 22, alpha: 0.7, color: new THREE.Color(0x261E1A), fade: new THREE.Color(0x8A6450), drag: 0.25 } });
  }

  // Pylônes et câbles, en ligne vers l'horizon.
  const tops = [];
  const steel = new THREE.MeshLambertMaterial({ color: 0x4A4440 });
  for (let i = 0; i < 6; i++) {
    const p = at(12 + i * 26, 22 - i * 3), y = H(p.x, p.z);
    const pylon = new THREE.Group();
    for (const [x, z] of [[-.9, -.9], [.9, -.9], [-.9, .9], [.9, .9]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(.18, 14, .18), steel);
      leg.position.set(x * 0.6, 7, z * 0.6);
      leg.rotation.set(-z * 0.06, 0, x * 0.06);
      pylon.add(leg);
    }
    const arm = new THREE.Mesh(new THREE.BoxGeometry(7, .25, .25), steel);
    arm.position.y = 13;
    pylon.add(arm);
    pylon.position.set(p.x, y, p.z);
    pylon.lookAt(p.x + side.x, y, p.z + side.z);
    g.add(pylon);
    tops.push(new THREE.Vector3(p.x, y + 13, p.z));
  }
  const wire = [];
  for (let i = 0; i < tops.length - 1; i++) {
    for (let s = 0; s < 8; s++) {
      const a = tops[i].clone().lerp(tops[i + 1], s / 8), b = tops[i].clone().lerp(tops[i + 1], (s + 1) / 8);
      a.y -= Math.sin(Math.PI * s / 8) * 2.2; b.y -= Math.sin(Math.PI * (s + 1) / 8) * 2.2; // caténaire
      wire.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)),
    new THREE.LineBasicMaterial({ color: 0x2A2420 })));
  // Souches : ce qui restait des arbres.
  const stumpMat = new THREE.MeshLambertMaterial({ color: 0x5A4A3C, flatShading: true });
  for (let i = 0; i < 40; i++) {
    const p = mono.clone().add(new THREE.Vector3(rr(-45, 45), 0, rr(-45, 45)));
    const o = p.clone().sub(mono), along = o.dot(d), lat = o.dot(side);
    if (along > -4 && along < 22 && lat > -8 && lat < 1) continue; // couloir du travelling de l'enfant
    const h = rr(0.4, 1.6);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(rr(.2, .35), rr(.35, .6), h, 6), stumpMat);
    s.position.set(p.x, H(p.x, p.z) + h / 2 - 0.1, p.z);
    s.rotation.set(rr(-.15, .15), rr(0, 6), rr(-.15, .15));
    g.add(s);
  }
  // Tapis de brouillard au ras du sol : trois nappes qui épousent le relief et
  // dérivent avec le vent, à des hauteurs et vitesses différentes. Texture de taches
  // douces générée une fois (les nappes la partagent).
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const cx = c.getContext('2d');
  cx.fillStyle = 'rgba(255,255,255,0.55)'; cx.fillRect(0, 0, 256, 256); // fond uni : nappe continue, taches en relief léger
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 18 + Math.random() * 46;
    for (const [ox, oy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]]) { // raccord pour la répétition
      const gr = cx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      cx.fillStyle = gr; cx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const fogLayers = [];
  for (const [h, op, speed] of [[0.1, 0.95, 1.6], [0.4, 0.7, 2.4], [0.8, 0.4, 3.3]]) {
    const geo = new THREE.PlaneGeometry(300, 300, 120, 120).rotateX(-Math.PI / 2); // mailles de 2,5 u : plus larges, le relief perçait
    const pa = geo.attributes.position;
    // Opacité par sommet : pleine près de la stèle, nulle au bord (pas d'arête nette à l'horizon).
    const al = new Float32Array(pa.count * 4);
    for (let i = 0; i < pa.count; i++) {
      const x = mono.x + pa.getX(i), z = mono.z + pa.getZ(i);
      const k = Math.min(1, Math.max(0, (150 - Math.hypot(x - mono.x, z - mono.z)) / 40)); // plein jusqu'à 110 u (pied de la ville), nul au bord
      pa.setXYZ(i, x, H(x, z) + h, z);
      al.set([1, 1, 1, k * k], i * 4);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(al, 4));
    const map = tex.clone(); map.needsUpdate = true; map.repeat.set(6, 6);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, color: 0xE0B890, vertexColors: true, transparent: true, opacity: op, depthWrite: false }));
    m.frustumCulled = false;
    g.add(m);
    fogLayers.push({ map, speed });
  }
  // Poussière qui souffle en travers.
  const N = 700, dp = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const p = mono.clone().add(new THREE.Vector3(rr(-60, 60), 0, rr(-60, 60)));
    dp.set([p.x, H(p.x, p.z) + rr(0.2, 7), p.z], i * 3);
  }
  const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dp, 3)),
    new THREE.PointsMaterial({ map: glow, color: 0xC8A07A, size: 0.25, transparent: true, opacity: 0.8, depthWrite: false }));
  dust.frustumCulled = false;
  g.add(dust);
  g.add(smoke.points);
  return { g, smoke, emitters, blinkers, glow, dust, mono, fogLayers, fogDir: side };
}

export function queueMonolithFlashback({ monolith, setPast, trees }) {
  let rest, mono, d, side, n, saved, overlay, decor, fov0;
  let fx = [], walkers = [], child, dog, turner, shuttles = [], past = false, wind;
  let camA, camB, camC, camD, look;
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3();
  const add = o => { scene.add(o); fx.push(o); return o; };
  let folk, turnerVisor;

  function setPastState(on) {
    if (past === on) return;
    past = on;
    setPast(on);
    decor.g.visible = on;
    for (const w of [...walkers, turner, dog]) w.g.visible = on;
    for (const sh of shuttles) sh.g.visible = on;
    for (const c of clouds) c.visible = !on;
  }

  function glitch(level) {
    overlay.style.opacity = level ? String(Math.min(1, level * (0.5 + Math.random() * 0.5))) : '0';
    overlay.style.transform = level ? `translate(${(Math.random() - 0.5) * 30 * level}px, ${(Math.random() - 0.5) * 8 * level}px)` : 'none';
    overlay.style.filter = level ? `hue-rotate(${Math.random() * 360}deg)` : 'none';
  }

  function sinisterMelody() {
    playSfxOr('cine-monolithe-melodie', () => {
      playTone(55, { dur: 10, vol: 0.07, type: 'sawtooth', to: 52, cutoff: 260 }); // bourdon
      // Descente chromatique sur un triton, notes doublées légèrement fausses.
      [220, 207.7, 196, 155.6, 185, 174.6, 146.8, 138.6].forEach((f, i) => setTimeout(() => {
        playTone(f, { dur: 1.3, vol: 0.06, type: 'triangle' });
        playTone(f * 1.012, { dur: 1.3, vol: 0.04, type: 'sine' });
      }, 400 + i * 1250));
    });
  }

  queueCinematic({
    key: 'monolithe-foret', duration: END, replay: true,
    start(r) {
      rest = r;
      fov0 = camera.fov;
      const p = getPlayer().position;
      mono = monolith.position.clone();
      d = new THREE.Vector3(mono.x - p.x, 0, mono.z - p.z);
      if (d.lengthSq() < 0.01) d.set(0, 0, -1);
      d.normalize();
      n = d.clone().negate();
      side = new THREE.Vector3(-d.z, 0, d.x);
      const up = y => new THREE.Vector3(0, y, 0);
      // Hauteur prise sur le sol réel : sur une pente, la base de la stèle ne suffit
      // pas et la caméra passait sous le terrain (on voyait le ciel par en dessous).
      const onGround = (v, h) => v.setY(H(v.x, v.z) + h);
      camA = onGround(mono.clone().addScaledVector(n, 2.6).addScaledVector(side, 0.7), 1.6);
      camB = onGround(mono.clone().addScaledVector(d, -8).addScaledVector(side, 5), 1.4);
      camC = onGround(mono.clone().addScaledVector(side, -7).addScaledVector(d, -2), 2.6);
      look = mono.clone().add(up(1.6));
      saved = { fogColor: scene.fog.color.clone(), near: scene.fog.near, far: scene.fog.far, ground: terrainMesh_.material.color.clone() };

      decor = _pastDecor(mono, d, side);
      add(decor.g).visible = false;
      folk = makeFolkKit();
      for (let i = 0; i < CROWD_N; i++) {
        const w = folk.person({ scale: i % 6 === 5 ? rr(0.55, 0.7) : rr(0.9, 1.1), bag: Math.random() < 0.5 });
        w.at = mono.clone().addScaledVector(d, rr(-12, 26)).addScaledVector(side, rr(-20, 20));
        w.speed = rr(1.1, 1.8);
        add(w.g).visible = false;
        walkers.push(w);
      }
      // L'enfant et son chien : devant la caméra du travelling.
      child = folk.person({ scale: 0.58 });
      child.at = mono.clone().addScaledVector(side, -4).addScaledVector(d, 1);
      child.speed = 1.3;
      add(child.g).visible = false;
      walkers.push(child);
      dog = folk.dog();
      add(dog.g).visible = false;
      // Celle qui se retournera : immobile près de la stèle, regard vers l'horizon ; sa
      // visière, éteinte, s'allume quand elle regarde la sonde.
      turnerVisor = new THREE.MeshBasicMaterial({ color: 0x1A3A42 });
      turner = folk.person({ visorMat: turnerVisor });
      turner.g.position.copy(mono).addScaledVector(side, 1.6).setY(H(mono.x + side.x * 1.6, mono.z + side.z * 1.6));
      turner.g.lookAt(turner.g.position.clone().add(d));
      add(turner.g).visible = false;
      camD = onGround(turner.g.position.clone().addScaledVector(n, 3.4).addScaledVector(side, 0.3), 2.2);

      wind = side.clone().multiplyScalar(5);
      const steel = new THREE.MeshLambertMaterial({ color: 0x3A3430, flatShading: true });
      for (const [k, at] of [[-1, LAUNCH], [1, LAUNCH2]]) {
        const sh = _shuttle(decor.glow);
        const sp = mono.clone().addScaledVector(d, 82).addScaledVector(side, k * 22), y = H(sp.x, sp.z) + 0.6;
        sh.g.scale.setScalar(1.5);
        sh.g.position.set(sp.x, y, sp.z);
        sh.y0 = y; sh.at = at;
        add(sh.g).visible = false;
        shuttles.push(sh);
        // Tour de lancement côté extérieur, bras tournés vers la navette ; aire de béton.
        const gp = sp.clone().addScaledVector(side, k * 11.2), gantry = _gantry(steel);
        gantry.scale.setScalar(1.5);
        gantry.position.set(gp.x, y - 0.6, gp.z);
        gantry.rotation.y = Math.atan2(side.z * k, -side.x * k);
        decor.g.add(gantry);
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(15, 17, 1.4, 20), steel);
        pad.position.set(sp.x + side.x * k * 4, y - 0.7, sp.z + side.z * k * 4);
        decor.g.add(pad);
      }

      overlay = document.createElement('div');
      Object.assign(overlay.style, { position: 'fixed', inset: '0', zIndex: '9000', pointerEvents: 'none', opacity: '0',
        mixBlendMode: 'screen',
        background: 'repeating-linear-gradient(0deg, rgba(255,255,255,.09) 0 1px, transparent 1px 3px), linear-gradient(90deg, rgba(255,0,60,.22), transparent 25%, transparent 75%, rgba(0,200,255,.22))' });
      document.body.appendChild(overlay);
      triggerMonologue(MONOLOGUES.l1_archive_debut);
      audioManager.setMuffle(1, 2.5);
      playSfxOr('cine-monolithe-glitch', () => playNoise(2500, { dur: 1.2, vol: 0.09, q: 3 }));
      sinisterMelody();
    },
    update(t, dt) {
      const crossed = at => t - dt < at && t >= at;
      const frozen = t >= FREEZE;

      // Bascule : clignotements, puis le passé tient jusqu'au retour.
      if (t < PAST) {
        const i = FLIPS.filter(f => t >= f).length;
        setPastState(i > 0 && i % 2 === 1 || t >= FLIPS[FLIPS.length - 1]);
        if (FLIPS.some(f => crossed(f))) playNoise(1800, { dur: 0.08, vol: 0.08, q: 2 });
      }
      if (crossed(BACK)) {
        setPastState(false);
        for (const tr of trees) tr.userData.regrow = Math.random() * 0.6;
        playSfxOr('cine-monolithe-retour', () => playNoise(600, { dur: 1.4, vol: 0.08, to: 200, q: 1 }));
        audioManager.setMuffle(0, 2.5);
      }
      if (t >= BACK) for (const tr of trees) tr.scale.setScalar(Math.max(0.02, easeInOut(phase(t, BACK + (tr.userData.regrow ?? 0), BACK + 1.2))));

      // Ambiance du passé : ciel, brouillard, sol, lumière (réécrits chaque image par sky.js).
      if (past) {
        skyMat.uniforms.topColor.value.copy(PAST_SKY.top);
        skyMat.uniforms.midColor.value.copy(PAST_SKY.mid);
        skyMat.uniforms.botColor.value.copy(PAST_SKY.bot);
        scene.fog.color.copy(PAST_FOG);
        scene.fog.near = 15; scene.fog.far = 230;
        terrainMesh_.material.color.copy(PAST_GROUND);
        ambLight.color.lerp(PAST_AMB, 0.6);
      } else {
        scene.fog.color.copy(saved.fogColor);
        scene.fog.near = saved.near; scene.fog.far = saved.far;
        terrainMesh_.material.color.copy(saved.ground);
      }

      // Foule : marche vers l'horizon jusqu'au gel (tout se fige, en pleine foulée).
      const walkT = Math.min(t, FREEZE);
      walkers.forEach((w, i) => {
        const walked = (walkT - FLICKER) * w.speed;
        const x = w.at.x + d.x * walked, z = w.at.z + d.z * walked;
        const ph = walkT * 4.2 * w.speed + i;
        w.g.position.set(x, H(x, z) + Math.abs(Math.sin(ph)) * 0.05, z);
        w.g.lookAt(x + d.x, w.g.position.y, z + d.z);
        animateWalk(w, ph);
      });
      const c = child.g.position;
      const dx = c.x + side.x * 1.1, dz = c.z + side.z * 1.1;
      const dph = walkT * 9;
      dog.g.position.set(dx, H(dx, dz) + Math.abs(Math.sin(dph)) * 0.08, dz);
      // Le chien trottine à côté de l'enfant, puis tourne la tête vers la caméra.
      const dogLook = t > 8.6 && t < 9.4 ? camera.position : new THREE.Vector3(dx + d.x, 0, dz + d.z);
      dog.g.lookAt(dogLook.x, dog.g.position.y, dogLook.z);
      animateWalk(dog, dph);
      // Le retournement : son inquiétant (sub qui s'effondre, grappe dissonante à un
      // demi-ton, souffle filtré, sifflement aigu).
      if (crossed(TURN)) playSfxOr('cine-monolithe-retournement', () => {
        playTone(55, { dur: 2.6, vol: 0.28, type: 'sine', to: 31 });
        playTone(311.1, { dur: 2.2, vol: 0.05, type: 'sawtooth', to: 293.7, cutoff: 900 });
        playTone(329.6, { dur: 2.2, vol: 0.05, type: 'sawtooth', to: 311.1, cutoff: 900 });
        playTone(466.2, { dur: 2.0, vol: 0.035, type: 'triangle', to: 440 });
        playNoise(700, { dur: 1.8, vol: 0.09, to: 160, q: 5 });
        playTone(2400, { dur: 1.7, vol: 0.012, type: 'sine', to: 2750 });
      });
      if (t >= TURN) {
        const u = easeInOut(phase(t, TURN, TURN + 0.8)), tp = turner.g.position;
        const dir = d.clone().lerp(new THREE.Vector3(camera.position.x - tp.x, 0, camera.position.z - tp.z).normalize(), u);
        turner.g.lookAt(tp.x + dir.x, tp.y, tp.z + dir.z);
        turnerVisor.color.setHex(0x1A3A42).lerp(new THREE.Color(0x6FF0FF), phase(t, TURN + 0.5, TURN + 0.9));
      }

      // Décor vivant : poussière qui souffle, cheminées qui fument, navettes.
      if (past && !frozen) {
        for (const f of decor.fogLayers) { f.map.offset.x += decor.fogDir.x * dt * f.speed * 0.004; f.map.offset.y -= decor.fogDir.z * dt * f.speed * 0.004; }
        const arr = decor.dust.geometry.attributes.position.array;
        for (let i = 0; i < arr.length; i += 3) {
          arr[i] += side.x * dt * 9; arr[i + 2] += side.z * dt * 9;
          if ((arr[i] - decor.mono.x) * side.x + (arr[i + 2] - decor.mono.z) * side.z > 60) { arr[i] -= side.x * 120; arr[i + 2] -= side.z * 120; }
        }
        decor.dust.geometry.attributes.position.needsUpdate = true;
        const sm = decor.smoke;
        for (const e of decor.emitters) {
          for (e.acc += dt * e.rate; e.acc >= 1; e.acc--) {
            sm.spawn(e.p.x + rr(-e.spread, e.spread), e.p.y, e.p.z + rr(-e.spread, e.spread), rr(-0.5, 0.5), e.vy * rr(0.8, 1.2), rr(-0.5, 0.5), e.o);
          }
        }
        // Navettes : vapeur qui s'échappe au repos ; à l'allumage, 0,6 s de poussée sur l'aire (le nuage
        // roule au sol), puis la montée, qui laisse une colonne de fumée.
        for (const sh of shuttles) {
          const sp = sh.g.position, u = t - sh.at;
          if (u < 0) {
            if (rand() < dt * 5) sm.spawn(sp.x + rr(-2, 2), sp.y + rr(14, 22), sp.z + rr(-2, 2), wind.x * 0.3, 1, wind.z * 0.3, VENT);
            continue;
          }
          const noz = sp.y - 1.5;
          if (u < 1.6) for (let i = 0, n = Math.round(dt * 240); i < n; i++) {
            const a = rand() * Math.PI * 2, v = rr(10, 34);
            sm.spawn(sp.x + Math.cos(a) * 2, sh.y0 + rr(0, 2), sp.z + Math.sin(a) * 2, Math.cos(a) * v, rr(0.4, 3), Math.sin(a) * v,
              i % 4 ? BILLOW : BILLOW_HOT);
          }
          for (let i = 0, n = Math.round(dt * 60); i < n; i++) {
            sm.spawn(sp.x + rr(-1.2, 1.2), noz - rr(0, 4), sp.z + rr(-1.2, 1.2), rr(-1.5, 1.5), rr(-6, -1), rr(-1.5, 1.5), TRAIL);
          }
          const rise = Math.max(0, u - 0.6);
          sp.y = sh.y0 + rise * rise * 7;
          const f = 1 + Math.sin(t * 31) * 0.1 + rand() * 0.08;
          sh.flame.scale.set(1 + (f - 1) * 0.4, f, 1 + (f - 1) * 0.4);
          sh.halo.material.opacity = 0.75 + rand() * 0.25;
        }
        sm.step(dt, wind);
      }
      for (const sh of shuttles) if (crossed(sh.at)) {
        sh.flame.visible = true;
        playSfxOr('cine-monolithe-decollage', () => playNoise(90, { dur: 3.5, vol: 0.22, q: 0.6 }));
      }
      // Feux rouges des tours et des cheminées ; l'allumage des navettes éclaire tout le décor.
      for (const b of decor.blinkers) b.visible = past && Math.sin(t * 2.6 + b.userData.ph) > 0.3;
      const ignite = Math.max(0, ...shuttles.map(sh => t >= sh.at ? Math.exp(-(t - sh.at) * 1.2) : 0));
      if (past && ignite) ambLight.color.lerp(IGNITE, ignite * 0.7);

      // Grésillement : au début, aux clignotements, au regard (fort).
      // Pendant la stupeur : un coup fort quand la visière s'allume, un grain léger qui tient,
      // puis une montée juste avant la coupure.
      glitch(t < FLICKER ? 0.5 : t < PAST ? 0.9
           : t >= TURN + 0.6 && t < TURN + 0.9 ? 1
           : t >= TURN + 0.9 && t < BACK - 0.4 ? 0.18
           : t >= BACK - 0.4 && t < BACK ? 1
           : t >= BACK && t < BACK + 0.3 ? 0.6 : 0);
      if (crossed(FREEZE)) { audioManager.fadeOut(0.4); playSfxOr('cine-monolithe-regard', () => playNoise(3200, { dur: 1.6, vol: 0.05, q: 6 })); }

      // Plans.
      let shake = 0;
      if (t < PAST) {                                   // A–B : vers la stèle
        const k = easeInOut(phase(t, 0, FLICKER));
        pos.lerpVectors(rest.pos, camA, k);
        tgt.lerpVectors(rest.look, look, k);
      } else if (t < CHILD) {                           // C : plan large, grue qui monte
        const k = easeInOut(phase(t, PAST, CHILD));
        pos.copy(camB).add(new THREE.Vector3(0, 5 * k, 0)).addScaledVector(d, 3 * k);
        tgt.copy(mono).addScaledVector(d, 100).add(new THREE.Vector3(0, 10 - 4 * k, 0));
      } else if (t < LAUNCH) {                          // D : travelling avec l'enfant et le chien
        const cp = child.g.position;
        pos.copy(cp).addScaledVector(side, 3.2).addScaledVector(d, -0.8).add(new THREE.Vector3(0, 1.1, 0));
        tgt.copy(cp).addScaledVector(side, 0.5).addScaledVector(d, 1.2).add(new THREE.Vector3(0, 0.7, 0));
      } else if (t < FREEZE) {                          // E : décollage, on lève les yeux
        const sh = shuttles[0].g.position;
        pos.copy(camC);
        tgt.copy(sh).add(new THREE.Vector3(0, 14, 0));
        shake = 0.18 * (1 - phase(t, LAUNCH + 1.5, FREEZE));
      } else if (t < BACK) {                            // F : la silhouette se retourne
        // Lente avancée, puis approche presque imperceptible pendant la stupeur.
        const k = easeInOut(phase(t, FREEZE, TURN + 0.8)) + 0.5 * phase(t, TURN + 0.8, BACK);
        pos.copy(camD).addScaledVector(n, -1.0 * k);
        tgt.copy(turner.g.position).add(new THREE.Vector3(0, 1.95, 0)); // la visière
      } else {                                          // G : retour
        const k = easeInOut(phase(t, BACK + 0.2, END));
        pos.lerpVectors(camA, rest.pos, k);
        tgt.lerpVectors(look, rest.look, k);
      }
      if (shake) { pos.x += (Math.random() - 0.5) * shake; pos.y += (Math.random() - 0.5) * shake; }
      camera.fov = THREE.MathUtils.lerp(camera.fov, t >= FREEZE && t < BACK ? 52 : t >= PAST && t < CHILD ? 85 : fov0, 1 - Math.exp(-dt * 2.5));
      camera.updateProjectionMatrix();
      placeCamera(pos, tgt);
    },
    end() {
      setPastState(false);
      for (const tr of trees) tr.scale.setScalar(1);
      scene.fog.color.copy(saved.fogColor);
      scene.fog.near = saved.near;
      scene.fog.far = saved.far;
      terrainMesh_.material.color.copy(saved.ground);
      camera.fov = fov0;
      camera.updateProjectionMatrix();
      audioManager.setMuffle(0, 1.5);
      decor.g.traverse(c => c.material?.map?.dispose()); // material.dispose() ne libère pas ses textures
      decor.glow.dispose();
      for (const o of fx) { scene.remove(o); o.traverse(c => { c.geometry?.dispose(); c.material?.dispose(); }); }
      fx = []; walkers = []; shuttles = [];
      overlay?.remove();
      triggerMonologue(MONOLOGUES.l1_archive_fin);
    },
  });
}
