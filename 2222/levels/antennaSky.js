// Ciel du niveau de l'antenne (planche du 27/12) : la planète de la carte du voyage, immense, derrière la
// station ; le soleil qui sort de son bord et suit l'heure du monde ; les huit voisines, la lune et
// l'Abîme, toujours au-dessus de l'horizon : l'Observatoire les vise (observatory.js SOURCES.body).
import * as THREE from 'three';
import { scene, renderer } from '../world.js';
import { sun, ambLight, hemiLight, skyMesh, sunDisc, sunHalo, clouds, starsMat } from '../sky.js';
import { STORY_ORDER } from '../levelIds.js';
import { isLevelUnlocked } from '../idle.js';
import { getDayPhase } from '../worldClock.js';
import { isLite, pixelRatio } from '../quality.js';
import { VERT, FRAG, GEO, NOON, dirOf } from '../worldGlobe.js';
import { WORLD_COLORS } from '../worldMap.js';

const D2R = Math.PI / 180, TAU = Math.PI * 2;
const PR = 360, PC = new THREE.Vector3(0, -225, -440);
const DIST = 250; // les astres, vus de la station

// Le fond se dessine après les objets opaques, collé au plan lointain : le globe a beau être à 100 u,
// il passe derrière les voisines, et les pixels couverts par la station ne sont pas calculés.
const FAR = 'gl_Position.z = gl_Position.w * .99999;';

// Six voisines devant, de part et d'autre de Soft et bien dans l'image (14-30°) ; rien dans l'axe de l'arrivée, où
// la couronne de l'antenne se découpe. Le reste derrière. La parabole les suit en azimut et s'arrête à 21° de hauteur (antenna.js).
// Ordre = PLANET_CONFIGS de la maquette (space.js) : couleur, rayon, inclinaison, anneau, azimut, hauteur (°).
const NEIGHBOURS = [
  [0x4466BB, 22,  .42, 0x6699CC, -50, 15], [0xBB5522, 13, .2, 0, -29, 23], [0x66BBCC, 14, -.52, 0x99CCDD, 45, 20],
  [0xCCAA44, 7,   .2, 0, -64, 30],         [0xAA66FF, 9, .55, 0x9955DD, 36, 14], [0xDDEEFF, 6, .2, 0, 57, 16],
  [0x44AA66, 17,  .2, 0, 152, 24],         [0xFF8855, 8,  .2, 0, -112, 26],
];
const MOON = [0xE4E2F0, 12, .3, 0, -152, 25];

export function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.3, 'rgba(255,255,255,.32)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

let _root = null, _planets = null, _bodies = [], _moon = null, _hole = null;
let _globe = null, _air = null, _sunBody = null, _u = null, _gt = null, _hub = null;
const _dir = new THREE.Vector3(), _day = new THREE.Color(0xFFF2E0), _dusk = new THREE.Color(0xFFB48C);
const _hemiDay = new THREE.Color(0xC9BAFF), _hemiNight = new THREE.Color(0x8478D8), _moonlit = new THREE.Color(0xA99BFF);
// 0 le jour, 1 au cœur de la nuit : la station s'éclaire alors elle-même (antennaLook.js).
let _night = 0;
export const skyNight = () => _night;

function _glow(color, s, opacity) {
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: _gt, color, transparent: true, opacity, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  m.scale.setScalar(s);
  return m;
}

function _bandTexture(base, i, craters) {
  const c = document.createElement('canvas'); c.width = craters ? 256 : 8; c.height = 256;
  const x = c.getContext('2d'), hex = k => '#' + k.getHexString();
  const tones = [base, base.clone().lerp(new THREE.Color(1, 1, 1), .35), base.clone().multiplyScalar(.72)];
  if (craters) {
    x.fillStyle = hex(base); x.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 16; k++) { x.fillStyle = hex(tones[k % 3 ? 2 : 1]); x.beginPath(); x.arc((k * 97 + 20) % 256, 50 + (k * 61) % 156, 7 + (k * 7) % 17, 0, TAU); x.fill(); }
  } else for (let y = 0, k = i; y < 256; k++) { const h = 16 + (k * 37 + i * 11) % 28; x.fillStyle = hex(tones[(k * 5 + i) % 3]); x.fillRect(0, y, 8, h + 1); y += h; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function _body([hex, r, tilt, ring, az, el], i, craters = false) {
  const g = new THREE.Group(), base = new THREE.Color(hex).lerp(new THREE.Color(0xFFF0E4), .22);
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), new THREE.MeshPhongMaterial({
    map: _bandTexture(base, i, craters), shininess: 10, emissive: base, emissiveIntensity: .16, fog: false }));
  m.rotation.z = tilt;
  g.add(m, _glow(base, r * 3.6, .4));
  if (ring) for (const [a, b, o] of [[1.45, 1.78, .85], [1.86, 2.15, .5]]) {
    const q = new THREE.Mesh(new THREE.RingGeometry(r * a, r * b, 80), new THREE.MeshBasicMaterial({
      color: new THREE.Color(ring).lerp(new THREE.Color(0xFFF0E4), .3), transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    q.rotation.set(Math.PI / 2 - .32, tilt, 0);
    g.add(q);
  }
  _bodies.push({ g, az, el, i, mat: m.material });
  return g;
}

function _blackHole() {
  const g = new THREE.Group();
  g.add(_glow(0xFF9A4A, 74, .55), new THREE.Mesh(new THREE.SphereGeometry(13, 32, 20), new THREE.MeshBasicMaterial({ color: 0x05020A, fog: false })));
  for (const [a, b, o] of [[14.5, 17, 1], [18, 25, .5]]) {
    const q = new THREE.Mesh(new THREE.RingGeometry(a, b, 80), new THREE.MeshBasicMaterial({ color: 0xFFC27A, transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    q.rotation.set(Math.PI / 2 - .4, .5, 0);
    g.add(q);
  }
  _bodies.push({ g, az: 110, el: 28, i: 9 });
  return g;
}

export function buildSky(hub) {
  _hub = hub; _bodies = []; _gt = glowTexture();
  const lite = isLite();
  _root = new THREE.Group(); _root.position.copy(hub);
  _u = { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 0, -1) }, uFlat: { value: new THREE.Color(0) }, uFlatK: { value: 0 }, uStar: { value: new THREE.Color(1, 1, 1) } };

  const add = (o, order) => { o.renderOrder = order; o.frustumCulled = false; _root.add(o); return o; };
  // Les couleurs sont celles de la planche, écrites telles quelles à l'écran (pas de conversion).
  add(new THREE.Mesh(new THREE.SphereGeometry(1500, 40, 28), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: _u,
    vertexShader: `varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); ${FAR} }`,
    fragmentShader: `varying vec3 d; uniform vec3 uSun, uFlat; uniform float uFlatK;
      float h(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float fb(vec3 p) { return n(p) * .55 + n(p * 2.1) * .28 + n(p * 4.3) * .17; }
      void main() {
        vec3 p = normalize(d);
        vec3 c = mix(vec3(.19, .10, .40), vec3(.055, .035, .17), smoothstep(-.1, .75, p.y));
        float bd = dot(p, normalize(vec3(.55, .62, .35))) * 2.6, band = exp(-bd * bd); // pas pow() : indéfini sur un négatif
        ${lite ? 'float w = n(p * 3.4);' : 'float w = fb(p * 2.6 + fb(p * 3.) * 1.2);'}
        c += band * smoothstep(.36, .8, w) * mix(vec3(.55, .24, .62), vec3(.20, .42, .72), n(p * 2. + 4.)) * .62;
        c += vec3(1., .55, .42) * pow(max(dot(p, uSun), 0.), 7.) * .42;
        gl_FragColor = vec4(mix(c, uFlat, uFlatK), 1.);
      }` })), 1);

  const N = lite ? 600 : 1400, pos = [], size = [], col = [], tints = [0xFFFFFF, 0xFFE2C4, 0xD9C8FF, 0xBFE9FF].map(c => new THREE.Color(c));
  for (let i = 0; i < N; i++) {
    const y = Math.random() * 1.35 - .35, a = Math.random() * TAU, q = Math.sqrt(1 - y * y), c = tints[i % 4];
    pos.push(Math.cos(a) * q * 1300, y * 1300, Math.sin(a) * q * 1300);
    size.push(Math.random() < .05 ? 6 + Math.random() * 3 : 1.4 + Math.random() * 2.2);
    col.push(c.r, c.g, c.b);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  sg.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  sg.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  add(new THREE.Points(sg, new THREE.ShaderMaterial({ blending: THREE.AdditiveBlending, depthWrite: false, uniforms: { ..._u, uPx: { value: pixelRatio() } },
    vertexShader: `attribute float aSize; attribute vec3 aCol; uniform float uTime, uPx; varying vec3 k; varying float a;
      void main() { k = aCol; a = .65 + .35 * sin(uTime * (.6 + aSize * .2) + position.x); gl_PointSize = aSize * uPx; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); ${FAR} }`,
    fragmentShader: 'uniform vec3 uStar; varying vec3 k; varying float a; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(k * uStar, a * pow(max(1. - r, 0.), 1.4)); }',
  })), 2);

  // Soleil : dans la file opaque (transparent: false) pour que le globe, dessiné ensuite, le cache.
  _sunBody = new THREE.Group();
  const halo = _glow(0xFFC79A, 520, 1), disc = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 20), new THREE.MeshBasicMaterial({ color: 0xFFF3D6, depthWrite: false, fog: false }));
  halo.material.transparent = false;
  halo.renderOrder = disc.renderOrder = 3;
  _sunBody.add(halo, disc); _root.add(_sunBody);

  const pastel = (lv, k) => new THREE.Color(WORLD_COLORS[lv]).lerp(k, .245).convertLinearToSRGB();
  const gu = { uTime: _u.uTime, uWob: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) },
    uPlace: { value: STORY_ORDER.map(lv => dirOf(...GEO[lv])) }, uOpen: { value: STORY_ORDER.map(lv => (isLevelUnlocked(lv) ? 1 : 0)) },
    uPlaceCol: { value: STORY_ORDER.map(lv => pastel(lv, new THREE.Color(1, .965, .925))) }, uPlaceHot: { value: STORY_ORDER.map(lv => pastel(lv, new THREE.Color(1, 1, 1))) } };
  _globe = add(new THREE.Mesh(new THREE.SphereGeometry(PR, lite ? 96 : 180, lite ? 64 : 120), new THREE.ShaderMaterial({
    uniforms: gu, vertexShader: VERT.replace(/}\s*$/, `${FAR} }`), fragmentShader: FRAG, depthWrite: false })), 4);
  _globe.position.copy(PC);
  _air = add(new THREE.Mesh(new THREE.SphereGeometry(PR * 1.12, 96, 64), new THREE.ShaderMaterial({ depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uSun: gu.uSun, uC: { value: PC.clone().add(hub) }, uR: { value: PR } },
    vertexShader: `varying vec3 w; void main() { vec4 q = modelMatrix * vec4(position, 1.); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; ${FAR} }`,
    // Distance du rayon de vue au centre : un halo doux, sans le bord net d'une coque.
    fragmentShader: `varying vec3 w; uniform vec3 uSun, uC; uniform float uR;
      void main() {
        vec3 r = normalize(w - cameraPosition), o = uC - cameraPosition, q = cameraPosition + r * dot(o, r) - uC;
        float d = length(q) / uR, s = dot(normalize(q), uSun), lit = .3 + .7 * smoothstep(-.35, .6, s);
        float outA = pow(clamp(1. - (d - 1.) / .115, 0., 1.), 2.6) * step(1., d), inA = pow(clamp((d - .8) / .2, 0., 1.), 3.) * step(d, 1.);
        gl_FragColor = vec4(mix(vec3(.62, .45, 1.), vec3(1., .66, .62), smoothstep(-.1, .9, s)) * (outA * .8 + inA * .26) * lit, 1.);
      }` })), 5);
  _air.position.copy(PC);

  _planets = new THREE.Group();
  NEIGHBOURS.forEach((n, i) => _planets.add(_body(n, i)));
  _moon = _body(MOON, 8, true);
  _hole = _blackHole();
  _root.add(_planets, _moon, _hole);
  scene.add(_root);

  skyMesh.visible = sunDisc.visible = sunHalo.visible = false;
  clouds.forEach(c => { c.visible = false; });
  starsMat.opacity = 0;
  renderer.setClearColor(0x160D38, 1);
  ambLight.color.setHex(0xB9A4FF); ambLight.intensity = .45;
  // Ombres resserrées sur la station : ±90 u sur la même carte donnait des bords grossiers.
  const c = sun.shadow.camera;
  c.left = c.bottom = -38; c.right = c.top = 38; c.updateProjectionMatrix();
  sun.shadow.normalBias = .08;
  sun.target.position.copy(hub); sun.target.updateMatrixWorld();
  updateSky(0, 0);
}

export function disposeSky() {
  if (!_root) return;
  _root.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
  scene.remove(_root);
  _gt.dispose();
  _root = _planets = _moon = _hole = _globe = _air = _sunBody = _u = _gt = null; _bodies = [];
  skyMesh.visible = sunDisc.visible = sunHalo.visible = true;
  clouds.forEach(c => { c.visible = true; });
  const c = sun.shadow.camera;
  c.left = c.bottom = -90; c.right = c.top = 90; c.updateProjectionMatrix();
  sun.shadow.normalBias = 0;
  sun.target.position.set(0, 0, 0); sun.target.updateMatrixWorld();
}

export function updateSky(dt, t) {
  _u.uTime.value = t;
  // Heure du monde : lever à gauche du globe, midi au-dessus, coucher à droite, minuit derrière la planète.
  const th = (getDayPhase() - NOON) * TAU, el = (24 + 34 * Math.cos(th)) * D2R, az = Math.sin(th) * 55 * D2R;
  const sd = _dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const day = THREE.MathUtils.smoothstep(el / D2R, -14, 30);
  _sunBody.position.copy(sd).multiplyScalar(1100);
  _u.uSun.value.copy(sd);
  // Le jour, la lumière du globe est ramenée vers la caméra : sa face visible serait sinon à contre-jour.
  _globe.material.uniforms.uSun.value.set(sd.x * .9, sd.y + .25 * day, sd.z + 1.15 * day).normalize();
  _globe.rotation.set(-.74, .12 + Math.sin(t * .02) * .1, 0);
  sun.position.set(sd.x * 60 - 14, 26 + Math.max(0, sd.y) * 46, 34 * day - 8).add(_hub);
  sun.intensity = .7 + 1.2 * day;
  sun.color.copy(_dusk).lerp(_day, day);
  _night = 1 - THREE.MathUtils.smoothstep(el / D2R, 0, 20);
  // La lumière du ciel baisse, pour que celle de la station se voie.
  sun.color.lerp(_moonlit, _night * .7);
  sun.intensity *= 1 - .3 * _night;
  hemiLight.groundColor.setHex(0xFF9FB0);
  hemiLight.color.copy(_hemiDay).lerp(_hemiNight, _night);
  hemiLight.intensity = (1.05 + .25 * day) * (1 - .3 * _night);
  // Une dérive lente et bornée : la composition ne se défait pas, la parabole a de quoi suivre.
  for (const b of _bodies) {
    if (b.mat) b.mat.emissiveIntensity = .16 + .14 * _night;
    const a = (b.az + Math.sin(t * .02 + b.i * 1.7) * 5) * D2R, e = (b.el + Math.sin(t * .031 + b.i) * 2) * D2R;
    b.g.position.set(Math.sin(a) * Math.cos(e) * DIST, Math.sin(e) * DIST, -Math.cos(a) * Math.cos(e) * DIST);
  }
}

const _wp = new THREE.Vector3();
export function skyBody(body) {
  const g = body === 'moon' ? _moon : body === 'hole' ? _hole : _planets?.children[body];
  return g ? g.getWorldPosition(_wp) : null;
}

// ── Zones de la Veillée (defs.js ZONES) ──
export const planetsGroup = () => _planets;
export function setHoleVisible(v)   { if (_hole) _hole.visible = v; }
export function setStarTint(hex)    { _u?.uStar.value.setHex(hex); }
export function setFlatSky(hex)     { if (_u) { _u.uFlatK.value = hex == null ? 0 : 1; if (hex != null) _u.uFlat.value.setHex(hex); } }
// Matrice : ciel uni, sans astres ; la planète et le soleil s'effacent avec eux.
export function setBodiesVisible(v) { for (const o of [_planets, _moon, _globe, _air, _sunBody]) if (o) o.visible = v; }
