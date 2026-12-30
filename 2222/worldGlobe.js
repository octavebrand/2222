// Globe de la carte du voyage et du choix du monde de l'accueil (planche du 24/12, « Pâte molle ») :
// une seule planète, les mondes de l'histoire posés à sa surface, l'antenne et le banc d'essai en orbite.
// La surface est calculée dans le shader (relief, terrasses, mer en paliers) : nette à toute distance,
// jusqu'au piqué du départ. Loin des lieux ouverts, elle reste terne.
// Son propre contexte WebGL, comme l'atelier (creator.js) ; la boucle s'arrête quand la scène est cachée.
import * as THREE from 'three';
import { LV, STORY_ORDER } from './levelIds.js';
import { isLite } from './quality.js';
import { getDayPhase } from './worldClock.js';
import { makeToyAntenna } from './levels/antennaShape.js';

const D2R = Math.PI / 180;
// Géographie de la planche : un continent, la mer de l'océan à l'ouest, l'île au sud. lon 0 face à la caméra.
export const GEO = {
  [LV.FOREST]: [-30, 4], [LV.OCEAN]: [-52, -12], [LV.MOUNTAINS]: [-12, 26], [LV.SPACE]: [8, 10],
  [LV.ISLAND]: [-26, -24], [LV.DESERT]: [30, -10], [LV.CITY]: [48, 12],
};
const LON0 = -5, LAT0 = 2;   // centre du continent : la vue de repos, où tous les lieux se voient
// Orbites presque de face : jamais cachées par la planète, la manette peut toujours y aller.
const ORBITS = {
  [LV.ANTENNA]: { r: 1.3,  tilt: 24,  spin: 16,  speed: .085, u0: 2.2 },
  [LV.TESTBED]: { r: 1.5,  tilt: -20, spin: -24, speed: .055, u0: .6, dashed: true },
  [LV.PLATEAU]: { r: 1.4,  tilt: -8,  spin: 34,  speed: .07,  u0: 4.1 },
};
const CAM_Z = 4.45, DIVE_MS = 810, SHIFT = .165;
// Midi du continent dans le cycle de sky.js (jour de 0,08 à 0,75) : la face éclairée suit l'heure du monde.
// Le jeu n'a qu'une heure ; sur le globe elle vaut au centre du continent (les bords ont ±3 h d'écart).
export const NOON = .415;
// Haut à midi (lumière en haut à gauche), bas à minuit : le soleil passe alors juste derrière la planète.
function sunDir(phase) {
  const th = (phase - NOON) * Math.PI * 2, k = .5 + .5 * Math.cos(th), el = (5 + 20 * k) * D2R;
  return new THREE.Vector3(0, Math.sin(el), Math.cos(el)).applyAxisAngle(new THREE.Vector3(0, 1, 0), th - 35 * D2R * k).normalize();
}

export const dirOf = (lon, lat) => new THREE.Vector3(Math.cos(lat * D2R) * Math.sin(lon * D2R), Math.sin(lat * D2R), Math.cos(lat * D2R) * Math.cos(lon * D2R));
const gk = r => (2 / (r * D2R) ** 2).toFixed(2);
// Relief façonné autour des lieux : lon, lat, amplitude, rayon (°).
const BUMPS = [
  [-30, 4, .32, 20], [-12, 26, .42, 11], [8, 10, .24, 16], [30, -10, .3, 20], [48, 12, .22, 13],
  [-52, -12, -.62, 22], [-44, -22, -.42, 14], [-27, -26, -.8, 12], [-26, -24, .95, 4], [64, 6, -.42, 12],
];
const glv = v => `vec3(${v.x.toFixed(4)}, ${v.y.toFixed(4)}, ${v.z.toFixed(4)})`;
const BUMP_GLSL = BUMPS.map(([lon, lat, a, r]) => `e += ${a.toFixed(2)} * near(p, ${glv(dirOf(lon, lat))}, ${gk(r)});`).join('\n    ');

export const VERT = /* glsl */`
  uniform float uTime, uWob;
  varying vec3 vObj; varying vec3 vN;
  void main() {
    vObj = position;
    // Le monde mou : la planète ondule à peine (les lieux restent à la surface à ±1 %).
    vec3 p = position * (1. + uWob * sin(uTime * 1.3 + position.y * 4. + position.x * 3.) * sin(uTime * .9 + position.z * 5.));
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.);
  }`;

export const FRAG = /* glsl */`
  uniform vec3 uPlace[7]; uniform vec3 uPlaceCol[7]; uniform vec3 uPlaceHot[7]; uniform float uOpen[7];
  uniform vec3 uSun;
  varying vec3 vObj; varying vec3 vN;
  float h(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vn(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h(i), h(i + vec3(1, 0, 0)), f.x), mix(h(i + vec3(0, 1, 0)), h(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(h(i + vec3(0, 0, 1)), h(i + vec3(1, 0, 1)), f.x), mix(h(i + vec3(0, 1, 1)), h(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float s = 0., a = .5; for (int o = 0; o < 3; o++) { s += a * (vn(p) * 2. - 1.); p *= 2.02; a *= .5; } return s; }
  float near(vec3 p, vec3 d, float k) { return exp(-(1. - dot(p, d)) * k); }
  // Une marche nette, lissée sur un pixel : un palier entier + la transition vers le suivant.
  float stepAA(float x) { float f = fract(x), w = fwidth(x); return floor(x) + smoothstep(1. - w, 1., f); }
  float edgeAA(float x, float k) { float f = fract(x), w = fwidth(x); return 1. - smoothstep(0., w * k, min(f, 1. - f)); }

  const vec3 SEA_HI = vec3(.533, .447, 1.), SEA_LO = vec3(.216, .104, .628), LAGOON = vec3(.51, .91, .84);
  const vec3 SAND = vec3(1., .933, .839), SNOW = vec3(1., .957, .98), LILAC = vec3(.69, .627, .808);

  void main() {
    vec3 p = normalize(vObj);
    // Domaine déformé, peu d'octaves : des formes rondes, pas de côtes fractales façon Terre.
    vec3 q = p + .5 * vec3(fbm(p * 1.2 + vec3(5, 0, 0)), fbm(p * 1.2 + vec3(0, 9, 0)), fbm(p * 1.2 + vec3(0, 0, 13)));
    float e = fbm(q * 1.3 + vec3(11, 3, 7)) * .8 - .03;
    e += fbm(p * 9. + vec3(3, 1, 2)) * .035;
    e *= 1. - .55 * near(p, ${glv(dirOf(30, -10))}, ${gk(16)});
    ${BUMP_GLSL}
    e += .18 * near(p, ${glv(dirOf(-12, 26))}, ${gk(13)});

    vec3 reg = LILAC * .12; float sw = .12, open = 0.; vec3 glow = vec3(0.);
    for (int i = 0; i < 7; i++) {
      float w = near(p, uPlace[i], ${gk(19)});
      reg += w * uPlaceCol[i]; sw += w;
      open = max(open, uOpen[i] * smoothstep(${Math.cos(27 * D2R).toFixed(4)}, ${Math.cos(11 * D2R).toFixed(4)}, dot(p, uPlace[i])));
      glow += uOpen[i] * uPlaceHot[i] * (near(p, uPlace[i], ${gk(5)}) * .9 + near(p, uPlace[i], ${gk(14)}) * .25);
    }
    reg /= sw;

    float fw = fwidth(e);
    float depth = clamp(-e / .42, 0., .999) * 4.;
    float ds = min(stepAA(depth) / 3., 1.);
    vec3 sea = mix(mix(SEA_HI, SEA_LO, ds), LAGOON, near(p, ${glv(dirOf(-26, -24))}, ${gk(7)}) * (1. - ds));
    sea *= 1. - .1 * edgeAA(depth, 1.5) * step(.02, depth);

    // Terrasses modelées : ombre au pied, lumière au rebord, un trait à chaque marche.
    float tx = max(e - .03, 0.) / .09;
    vec3 land = mix(reg, vec3(1.), min(4., stepAA(tx)) * .05);
    land *= mix(.93, 1.05, fract(tx));
    land *= 1. - .16 * edgeAA(tx, 1.4) * step(.03, e);
    land = mix(land, SNOW, smoothstep(.5 - fw, .5 + fw, e));
    land = mix(SAND, land, smoothstep(.03 - fw, .03 + fw, e));
    vec3 col = mix(sea, land, smoothstep(-fw, fw, e));

    float L = dot(col, vec3(.3, .59, .11));
    vec3 dull = e < 0. ? vec3(L * .42 + .08, L * .46 + .1, L * .55 + .14) : vec3(L * .5 + .12, L * .47 + .105, L * .44 + .1);
    col = mix(dull, col, open);

    // Lumière en aplats doux (trois tons, comme un jouet).
    float nl = dot(normalize(vN), uSun), lw = fwidth(nl) + .02;
    col *= .42 + .3 * smoothstep(-.08 - lw, -.08 + lw, nl) + .28 * smoothstep(.38 - lw, .38 + lw, nl);
    // La nuit, les lieux ouverts s'allument à leur couleur.
    col += glow * smoothstep(.02, -.25, nl) * .75;
    gl_FragColor = vec4(col, 1.);
  }`;

// Le liseré pâlit côté nuit, et s'allume en doré quand le soleil passe derrière la planète (éclipse de minuit).
const ATMO_FRAG = /* glsl */`
  uniform vec3 uSun;
  varying vec3 vN2; varying vec3 vP; varying vec3 vW;
  void main() {
    float f = 1. - abs(dot(normalize(-vP), vN2)), lit = .45 + .55 * smoothstep(-.4, .3, dot(vW, uSun));
    float back = smoothstep(.3, 1., -uSun.z) * pow(f, 4.) * 1.4, i = pow(f, 2.2) * .9 * lit + back;
    gl_FragColor = vec4(mix(vec3(1., .6, .85), vec3(1., .82, .6), back) * i, i);
  }`;
const ATMO_VERT = /* glsl */`
  varying vec3 vN2; varying vec3 vP; varying vec3 vW;
  void main() { vN2 = normalize(normalMatrix * normal); vW = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.); vP = p.xyz; gl_Position = projectionMatrix * p; }`;
function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,240,210,1)'); g.addColorStop(.25, 'rgba(255,190,140,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const phong = (c, o = {}) => new THREE.MeshPhongMaterial({ color: c, shininess: 40, ...o });
// La station liquide en miniature : son pont en paliers, vue de trois quarts ; elle dépasse du rond de la carte.
function makeAntenna() {
  const g = new THREE.Group(), s = new THREE.Group();
  for (const [r, y, c] of [[17, -1.6, 0xffeeda], [15.4, -1.2, 0x8fe6d8], [14, -.9, 0x9080ff], [10.5, -.6, 0x4e36c4]]) {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(r, r * .94, 1.4, 40), phong(c)); d.position.y = y; s.add(d);
  }
  const a = makeToyAntenna(o => phong(o.color, { ...o, emissive: 0x1c0f55 })); a.head.rotation.x = .7; s.add(a.g);
  s.scale.setScalar(.0082); s.rotation.x = .4; s.position.y = -.035;
  g.add(s);
  return g;
}
// Le banc d'essai deviendra la première borne du plateau télé (PLATEAU.md) : une télé à oreilles de lapin.
function makeTv(color) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(.1, .072, .055), phong(0xeadcff)));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(.078, .052), new THREE.MeshBasicMaterial({ color }));
  scr.position.z = .0285; g.add(scr);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CylinderGeometry(.003, .003, .07, 6), phong(0x9a90b0));
    ear.position.set(s * .02, .066, 0); ear.rotation.z = -s * .45; g.add(ear);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(.007, 8, 6), new THREE.MeshBasicMaterial({ color }));
    tip.position.set(s * .036, .098, 0); g.add(tip);
  }
  return g;
}

const easeIn3 = t => t * t * t, easeInOut = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const shortest = (from, to) => { let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return from + d; };
function tween(ms, fn) {
  return new Promise(res => {
    const t0 = performance.now();
    const step = now => { const u = Math.min(1, (now - t0) / ms); fn(u); u < 1 ? requestAnimationFrame(step) : res(); };
    requestAnimationFrame(step);
  });
}

// stage : boîte positionnée qui reçoit le canevas. colors[lv] : couleur de chaque monde (worldMap.js).
// sats : satellites affichés. onFrame() après chaque image (les étoiles HTML s'y recalent).
// clock : la face éclairée suit l'heure du monde ; sinon midi (écran d'accueil, avant toute partie).
export function makeGlobe(stage, { colors, sats, onFrame, clock = true }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'wm-globe';
  stage.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(40, 1, .005, 50);
  const look = new THREE.Vector3();
  const planet = new THREE.Group();
  scene.add(planet);

  const uniforms = {
    uTime: { value: 0 }, uWob: { value: .011 },
    uPlace: { value: STORY_ORDER.map(lv => dirOf(...GEO[lv])) },
    uPlaceCol: { value: STORY_ORDER.map(lv => new THREE.Color(colors[lv]).lerp(new THREE.Color(1, .965, .925), .24)) },
    uPlaceHot: { value: STORY_ORDER.map(lv => new THREE.Color(colors[lv]).lerp(new THREE.Color(1, 1, 1), .25)) },
    uOpen: { value: STORY_ORDER.map(() => 0) },
    uSun: { value: sunDir(NOON) },
  };
  // Couleurs sans conversion : les valeurs de la planche, telles quelles à l'écran.
  for (const c of [...uniforms.uPlaceCol.value, ...uniforms.uPlaceHot.value]) c.convertLinearToSRGB();
  planet.add(new THREE.Mesh(new THREE.SphereGeometry(1, 160, 110), new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG })));
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.045, 96, 64), new THREE.ShaderMaterial({
    uniforms: { uSun: uniforms.uSun },
    vertexShader: ATMO_VERT, fragmentShader: ATMO_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  })));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.position.copy(uniforms.uSun.value);
  scene.add(sun, new THREE.AmbientLight(0x6a6a9a, 1.1));
  // Le soleil : visible du soir au matin, derrière la planète à minuit (le jour, il est dans le dos du joueur).
  const sunBody = new THREE.Group();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(2.8);
  sunBody.add(halo, new THREE.Mesh(new THREE.SphereGeometry(.34, 32, 24), new THREE.MeshBasicMaterial({ color: 0xfff3d6 })));
  scene.add(sunBody);
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  const orbits = sats.map(lv => {
    const o = ORBITS[lv], n = Z.clone().applyAxisAngle(X, o.tilt * D2R).applyAxisAngle(Y, o.spin * D2R);
    const e1 = new THREE.Vector3().crossVectors(n, Y).normalize(), e2 = new THREE.Vector3().crossVectors(n, e1);
    const pts = [];
    for (let i = 0; i <= 160; i++) { const u = i / 160 * Math.PI * 2; pts.push(e1.clone().multiplyScalar(Math.cos(u) * o.r).addScaledVector(e2, Math.sin(u) * o.r)); }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), o.dashed
      ? new THREE.LineDashedMaterial({ color: colors[lv], transparent: true, opacity: .45, dashSize: .03, gapSize: .04 })
      : new THREE.LineBasicMaterial({ color: colors[lv], transparent: true, opacity: .3 }));
    if (o.dashed) line.computeLineDistances();
    const mesh = lv === LV.ANTENNA ? makeAntenna() : makeTv(colors[lv]);
    scene.add(line, mesh);
    return { lv, ...o, e1, e2, u: o.u0, mesh };
  });

  // Fil de l'histoire, posé sur le sol : plein entre deux lieux ouverts, pointillé jusqu'au prochain éteint.
  let route = null;
  const beadGeo = new THREE.SphereGeometry(.0052, 10, 8), beadM = new THREE.Matrix4();
  const beadMat = new THREE.MeshBasicMaterial({ color: 0xfff0d8 });
  const beadDim = new THREE.MeshBasicMaterial({ color: 0xfff0d8, transparent: true, opacity: .4 });
  function arc(a, b) {
    const va = dirOf(...GEO[a]), vb = dirOf(...GEO[b]), ang = va.angleTo(vb), pts = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      pts.push(va.clone().multiplyScalar(Math.sin((1 - t) * ang) / Math.sin(ang)).addScaledVector(vb, Math.sin(t * ang) / Math.sin(ang))
        .multiplyScalar(1.006 + .025 * Math.sin(Math.PI * t)));
    }
    return pts;
  }

  const view = { yaw: -LON0 * D2R, pitch: LAT0 * D2R + .08, idle: 0, busy: false, drag: null, shift: 1 };
  let raf = 0, last = 0;

  function size() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(isLite() ? 1 : Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    // Planète à gauche, la fiche à droite ; le piqué ramène le lieu au centre de l'écran (view.shift → 0).
    cam.setViewOffset(w, h, w * SHIFT * view.shift, 0, w, h);
  }
  new ResizeObserver(size).observe(stage);

  function frame(now) {
    if (!stage.offsetParent) { raf = 0; return; }     // carte ou accueil refermés
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    const lite = isLite();
    uniforms.uTime.value = now / 1000;
    uniforms.uWob.value = lite ? 0 : .011;
    // Lâché, le globe revient doucement sur le continent.
    if (!view.drag && !view.busy) {
      view.idle += dt;
      if (view.idle > 1.6) {
        const k = 1 - Math.exp(-dt * 2.2);
        view.yaw += (shortest(view.yaw, -LON0 * D2R) - view.yaw) * k;
        view.pitch += (LAT0 * D2R + .08 - view.pitch) * k;
      }
    }
    const sway = lite || view.busy ? 0 : 1, t = now / 1000;
    const sd = sunDir(clock ? getDayPhase() : NOON);
    uniforms.uSun.value.copy(sd);
    sun.position.copy(sd);
    sunBody.position.copy(sd).multiplyScalar(9);
    sunBody.visible = sd.z < .35;
    for (const o of orbits) {
      if (!view.busy) o.u += o.speed * dt;
      o.mesh.position.copy(o.e1).multiplyScalar(Math.cos(o.u) * o.r).addScaledVector(o.e2, Math.sin(o.u) * o.r);
      o.mesh.lookAt(cam.position);
      o.mesh.rotateZ(Math.sin(t / 1.8 + o.u0) * .15);
    }
    planet.updateMatrixWorld();
    renderer.render(scene, cam);
    onFrame?.();
    raf = requestAnimationFrame(frame);
  }

  function resetCam() {
    cam.position.set(0, 0, CAM_Z * Math.max(1, 1.5 / (stage.clientWidth / stage.clientHeight || 1.6))); look.set(0, 0, 0); cam.lookAt(look);
  }
  resetCam();

  // Glisser pour tourner le globe (souris) ; les étoiles gardent leurs clics.
  stage.addEventListener('pointerdown', e => {
    if (view.busy || e.target.closest('.wm-star')) return;
    view.drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch };
    stage.classList.add('grabbing'); stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', e => {
    if (!view.drag) return;
    view.yaw = view.drag.yaw + (e.clientX - view.drag.x) * .006;
    view.pitch = Math.max(-1, Math.min(1, view.drag.pitch + (e.clientY - view.drag.y) * .006));
  });
  const endDrag = () => { view.drag = null; view.idle = 0; stage.classList.remove('grabbing'); };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  return {
    // Les lieux ouverts colorent le sol et tracent le fil ; relance la boucle si la scène vient de s'afficher.
    refresh(reachable) {
      uniforms.uOpen.value = STORY_ORDER.map(lv => reachable(lv) ? 1 : 0);
      if (route) { planet.remove(route); route.children.forEach(l => l.dispose()); }
      route = new THREE.Group();
      for (let i = 0; i < STORY_ORDER.length - 1; i++) {
        const a = STORY_ORDER[i], b = STORY_ORDER[i + 1];
        if (!reachable(a)) break;
        const solid = reachable(b);
        // Perles posées sur le sol : serrées entre deux lieux ouverts, espacées et pâles vers le prochain.
        const pts = arc(a, b), len = pts[0].distanceTo(pts[48]), n = Math.round(len / (solid ? .036 : .07));
        const at = Array.from({ length: n - 1 }, (_, k) => pts[Math.round((k + 1) / n * 48)]).filter(p => p.distanceTo(pts[0]) > .07 && p.distanceTo(pts[48]) > .07);
        const l = new THREE.InstancedMesh(beadGeo, solid ? beadMat : beadDim, at.length);
        at.forEach((p, k) => l.setMatrixAt(k, beadM.makeTranslation(p.x, p.y, p.z)));
        route.add(l);
        if (!solid) break;
      }
      planet.add(route);
      view.busy = false; view.idle = 99; view.shift = 1;
      resetCam();
      size();
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    },
    // Nuit sur ce lieu (la face sombre du globe) : la fiche le dit, l'étoile brille plus fort.
    isNight(lv) {
      return !!GEO[lv] && dirOf(...GEO[lv]).applyEuler(planet.rotation).dot(uniforms.uSun.value) < -.02;
    },
    // Position de l'étoile d'un monde dans la scène (px), et si elle est de notre côté de la planète.
    project(lv) {
      let vis = true;
      if (GEO[lv]) {
        tmp.copy(dirOf(...GEO[lv])).applyMatrix4(planet.matrixWorld);
        vis = tmp.clone().normalize().dot(tmp2.copy(cam.position).sub(tmp).normalize()) > .06;
      } else {
        const o = orbits.find(q => q.lv === lv);
        if (!o) return null;
        tmp.copy(o.mesh.position);
      }
      const p = tmp.clone().project(cam);
      return [(p.x * .5 + .5) * stage.clientWidth, (-p.y * .5 + .5) * stage.clientHeight, vis && p.z < 1];
    },
    // Départ : le globe pivote vers le lieu puis la caméra pique dessus (sur le satellite, en orbite).
    // progress(u) à chaque image du piqué, pour le voile de couleur.
    async dive(lv, progress) {
      view.busy = true; view.drag = null;
      if (GEO[lv]) {
        const [lon, lat] = GEO[lv], y0 = view.yaw, p0 = view.pitch, ty = shortest(y0, -lon * D2R), tp = lat * D2R + .08;
        await tween(420, u => { const k = easeInOut(u); view.yaw = y0 + (ty - y0) * k; view.pitch = p0 + (tp - p0) * k; });
      }
      planet.updateMatrixWorld();
      const p0 = cam.position.clone(), l0 = look.clone();
      const target = GEO[lv] ? dirOf(...GEO[lv]).applyMatrix4(planet.matrixWorld) : orbits.find(q => q.lv === lv).mesh.position.clone();
      const end = GEO[lv] ? target.clone().multiplyScalar(1.03) : target.clone().add(p0.clone().sub(target).normalize().multiplyScalar(.05));
      await tween(DIVE_MS, u => {
        cam.position.lerpVectors(p0, end, easeIn3(u));
        look.lerpVectors(l0, target, Math.min(1, u * 1.6));
        cam.lookAt(look);
        view.shift = 1 - easeInOut(u);
        cam.setViewOffset(stage.clientWidth, stage.clientHeight, stage.clientWidth * SHIFT * view.shift, 0, stage.clientWidth, stage.clientHeight);
        progress?.(u);
      });
    },
  };
}
