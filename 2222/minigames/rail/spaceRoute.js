// Tracé d'Espace en rail (partition du 18/11, https://claude.ai/artifact/Ny7sGSiZ6jbrNwgqk8ZvN1) : le monde
// de la pub HORIZONS (cinematics/seanceAd.js) sur neon-circuit.mp3, 158 mesures, seize sections. Le socle : un
// aller simple presque droit, les ondes en relief (les lignes de niveau de la pub, en 3D) qui roulent en houle et battent sur le kick,
// le ciel en quatre couleurs, les étoiles, le soleil à rayures. Les décors de chaque section viennent s'y poser
// un par un ; en attendant, tout le morceau roule sur les ondes, recolorées par les palettes `hz…` (decor.js).
//
// Les ondes : une rangée tous les SP u, chacune un ruban coloré et, dessous, une jupe couleur du sol qui cache
// les rangées de derrière. Géométrie fixe, recyclée sous la caméra ; le relief est calculé dans le shader.
// Couleurs du ciel lues dans la palette du décor : fog = horizon, grid = bas, tint = haut, sky = zénith.
import * as THREE from 'three';
import { scene, camera } from '../../world.js';
import { skyMesh, starsMat } from '../../sky.js';
import { isLite } from '../../quality.js';
import { buildPath } from '../runner/path.js';
import { barToTime } from '../../audio/CueManager.js';
import { decor } from './decor.js';
import { track as CUES } from '../../audio/cues/space-circuit.js';
import { initOrbits, updateOrbits, resetOrbits, disposeOrbits, makePlanet, tunnelSkyQ } from './orbits.js';
import { initWarp, updateWarp, disposeWarp } from './warp.js';
import { initStation, updateStation, resetStation, disposeStation } from './station.js';
import { initAffiches, updateAffiches, disposeAffiches, ENTRY, TEAR_FN } from './affiches.js';
import { initChrome, updateChrome, resetChrome, disposeChrome } from './chrome.js';

export const ROAD_HALF_S = 7;
export let   spacePath   = null;

const STEP   = 4;
const SWAY   = 6;          // le tracé ondule à peine : les rangées des ondes restent en travers
const SWAY_K = 1 / 520;
const SP     = 3.2;        // écart entre deux rangées
let ROWS = 84, COLS = 241;   // rangées, points par rangée (mode léger : 60, 161)
const HALF_W = 200;
const SKY_R  = 2400;
const SUN_D  = 1800;       // le soleil, devant, toujours à la même distance
const BAR    = 240 / 135;

// Distance parcourue à une mesure : intégrale de railSpeed, comme rail/index.js.
const _kf = CUES.railSpeed.map(p => [barToTime(CUES, p.bar, p.beat), p.v]);
if (_kf[0][0] > 0) _kf.unshift([0, _kf[0][1]]);
function _distAtT(t) {
  let d = 0;
  for (let i = 0; i < _kf.length - 1; i++) {
    const [t0, v0] = _kf[i], [t1, v1] = _kf[i + 1];
    if (t <= t0) break;
    const u = Math.min(t, t1), vu = v0 + (v1 - v0) * (u - t0) / (t1 - t0);
    d += (v0 + vu) / 2 * (u - t0);
    if (t <= t1) return d;
  }
  return d + (t - _kf.at(-1)[0]) * _kf.at(-1)[1];
}
export const spaceDistAtBar = bar => _distAtT(barToTime(CUES, bar));
const _barAt = t => 1 + (t - CUES.bpmBeats[0]) / BAR;
const _swayX = z => SWAY * Math.sin(z * SWAY_K);

function _route() {
  const L = spaceDistAtBar(162), pts = [];
  for (let d = 0; d <= L; d += STEP) pts.push(new THREE.Vector3(_swayX(-d), 0, -d));
  return pts;
}
export const spaceRoutePts = () => _route();

const _smooth = (e0, e1, x) => { const u = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return u * u * (3 - 2 * u); };

const _objs = [];
const _track = o => { scene.add(o); _objs.push(o); return o; };
const U = {
  uZ0: { value: 0 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
  uFog: { value: new THREE.Color() }, uAmp: { value: 4.2 }, uPulse: { value: 0 }, uFlow: { value: 0 }, uFront: { value: 0 }, uFrontG: { value: 0 }, uRing: { value: 0 }, uRingG: { value: 0 }, uRingC: { value: new THREE.Vector2() }, uRel: { value: 0 }, uFarCut: { value: 1e4 }, uLitNear: { value: 0 }, uCam: { value: new THREE.Vector3() }, uSink: { value: 0 },
  uEntry: ENTRY,
};
const SKY_U = { uH: { value: new THREE.Color() }, uM: { value: new THREE.Color() }, uHi: { value: new THREE.Color() }, uTop: { value: new THREE.Color() }, uEntry: ENTRY };
// Les couleurs du ciel de la palette, avant l'assombrissement de l'éclipse.
const SKY_BASE = { uH: new THREE.Color(), uM: new THREE.Color(), uHi: new THREE.Color(), uTop: new THREE.Color() };
let _starsBase = 0.7;
const SUN_U = { uStripes: { value: 1 }, uEntry: ENTRY };
// La fin de l'éclipse (m.114-116) : la lune s'ouvre sur l'autoroute des affiches (affiches.js) ; ce monde-ci jette
// ses pixels dans le trou.
const IN_ENTRY = `uniform float uEntry; ${TEAR_FN}
  bool inEntry(vec3 p){ return uEntry > 0. && entryM(normalize(p - cameraPosition), uEntry) < 0.; }`;
let _ondes = null, _ground = null, _sky = null, _stars = null, _sun = null, _moon = null, _corona = null, _diamond = null, _dest = null;
const DEST_SUN = { value: new THREE.Vector3() };
let _flowV = 0.55, _breath = 0, _rel = 0;
const _FLASH = new THREE.Color(1, 0.62, 0.45);   // le ciel s'embrase plutôt que de blanchir (couleur linéaire)
// Les deux inspirations de l'intro, sur les bouffées d'aigus des temps 3-4 (m.4 et m.8) : [début, relâche, profondeur].
// La mer s'écrase et la houle s'arrête, un front de lumière part de l'horizon vers la sonde ; à m.4 c'est un avant-goût
// (le front s'éteint à mi-chemin), à m.8 il touche la sonde sur le kick de m.9 et tout se relâche.
const BREATHS = [[4.5, 5, 0.5], [8.5, 9, 1]];
const FRONT_FAR = 270;   // l'horizon des ondes (ROWS × SP)

const HEIGHT_GLSL = `
  uniform float uAmp, uPulse, uFlow;
  float swayX(float z) { return ${SWAY.toFixed(1)} * sin(z * ${SWAY_K.toFixed(6)}); }
  // La houle : les deux trains d'ondes glissent en sens contraires (uFlow, une phase qui avance avec le temps,
  // jamais sur le temps), les bosses naissent et s'effacent ; les reliefs du fond roulent plus lentement.
  float ondes(float x, float z) {
    float u = z / ${SP.toFixed(1)}, xr = x - swayX(z), ax = abs(xr);
    float wave = max(0.0, sin(xr / 14.0 + u * 0.7 + uFlow * 0.6) * sin(xr / 6.1 + u - uFlow));
    float side = smoothstep(4.0, 22.0, ax), far = smoothstep(30.0, 130.0, ax);
    return uAmp * wave * (0.3 + 0.7 * side) * (1.0 + uPulse) + 14.0 * far * (0.55 + 0.45 * sin(z / 47.0 + xr / 31.0 + uFlow * 0.2));
  }`;

function _buildOndes() {
  const n = ROWS * COLS * 4, aK = new Float32Array(n), aX = new Float32Array(n), aV = new Float32Array(n), aS = new Float32Array(n), idx = [];
  let v = 0;
  for (let k = 0; k < ROWS; k++) for (const skirt of [0, 1]) {
    const base = v;
    for (let j = 0; j < COLS; j++) for (const top of [1, 0]) {
      aK[v] = k; aX[v] = -HALF_W + j * 2 * HALF_W / (COLS - 1); aV[v] = top; aS[v] = skirt; v++;
    }
    for (let j = 0; j < COLS - 1; j++) { const a = base + j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  for (const [name, arr] of [['aK', aK], ['aX', aX], ['aV', aV], ['aS', aS]]) g.setAttribute(name, new THREE.BufferAttribute(arr, 1));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: U, side: THREE.DoubleSide,
    vertexShader: `${HEIGHT_GLSL}
      uniform float uZ0, uSink, uFront, uFrontG, uRing, uRingG; uniform vec2 uRingC; uniform vec3 uCam;
      attribute float aK, aX, aV, aS;
      varying float vS, vRow, vDist, vFront; varying vec3 vWp;
      void main() {
        float z = uZ0 - aK * ${SP.toFixed(1)};
        // Le front de lumière de l'intro : une crête droite qui roule de l'horizon vers la sonde.
        float front = uFrontG * exp(-pow((uCam.z - z - uFront) / 7.0, 2.0));
        // Le drop : l'onde de lumière repart de la sonde en cercle jusqu'à l'horizon.
        float ring = uRingG * exp(-pow((length(vec2(aX, z) - uRingC) - uRing) / 9.0, 2.0));
        float h = ondes(aX, z) + 2.4 * front + 3.2 * ring;
        front = max(front, ring);
        float dist = length(vec2(aX, z) - uCam.xz);
        // Le trait s'épaissit au loin : il ne descend pas sous le pixel (sinon il grouille).
        float th = 0.13 + dist * 0.0018;
        float y = aS < 0.5 ? h + aV * th : (aV > 0.5 ? h - 0.01 : -0.4);
        // La jupe se glisse un peu derrière son trait, pour ne pas le couper.
        vec3 p = vec3(aX, y - uSink, z + aS * 0.02);
        vS = aS; vRow = floor(z / ${SP.toFixed(1)} + 0.5); vDist = dist; vWp = p; vFront = front;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uA, uB, uGround, uFog; uniform float uLitNear, uRel, uFarCut; ${IN_ENTRY}
      varying float vS, vRow, vDist, vFront; varying vec3 vWp;
      void main() {
        if (inEntry(vWp) || vDist > uFarCut) discard;
        vec3 line = mod(vRow, 2.0) < 0.5 ? uA : uB;
        // Extinction (m.112) : le trait se fond dans le sol en deçà de uLitNear.
        line = mix(uGround, line, smoothstep(uLitNear - 20.0, uLitNear, vDist)) * (1.0 + 0.8 * uRel);
        vec3 col = vS < 0.5 ? line : uGround;
        col = mix(col, uFog, max(smoothstep(90.0, 270.0, vDist), smoothstep(uFarCut - 40.0, uFarCut, vDist)));
        // Les traits seuls : les jupes éclairées faisaient un mur gris quand le front passe sous la caméra.
        if (vS < 0.5) col = mix(col, vec3(1.0, 0.93, 0.8), vFront);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false;
  return _track(m);
}

function _buildGround() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(SKY_R * 2, SKY_R * 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: U,
    // Distance au pixel : le plan n'a que quatre sommets, à des kilomètres.
    vertexShader: 'varying vec2 vW; varying vec3 vWp; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xz; vWp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform vec3 uGround, uFog, uCam; uniform float uFarCut; varying vec2 vW; varying vec3 vWp; ${IN_ENTRY}
      void main(){ float d = length(vW - uCam.xz); if (inEntry(vWp) || d > uFarCut) discard;
        gl_FragColor = vec4(mix(uGround, uFog, max(smoothstep(90.0, 270.0, d), smoothstep(uFarCut - 40.0, uFarCut, d))), 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  m.position.y = -0.45;
  return _track(m);
}

function _buildSky() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: SKY_U,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uH, uM, uHi, uTop; varying vec3 vD; uniform float uEntry; ${TEAR_FN}
      void main(){
        float em = uEntry > 0. ? entryM(vD, uEntry) : 1.;
        if (em < 0.) discard;
        float y = max(vD.y, 0.0);
        vec3 c = mix(uH, uM, smoothstep(0.0, 0.05, y));
        c = mix(c, uHi, smoothstep(0.04, 0.17, y));
        c = mix(c, uTop, smoothstep(0.15, 0.45, y));
        // La lisière du trou, côté extérieur (couleurs de la planche, en sRGB).
        if (uEntry > 0.) c += sRGBTransferEOTF(vec4(vec3(0.55, 0.95, 1.0) * exp(-em * 28.0) * 1.4, 1.0)).rgb;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  m.renderOrder = -2;
  return _track(m);
}

function _buildStars() {
  const p = [];
  for (let i = 0; i < 900; i++) { const a = Math.random() * Math.PI * 2, y = 0.1 + Math.random() * 0.88, r = Math.sqrt(1 - y * y); p.push(Math.cos(a) * r, y, Math.sin(a) * r); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p.map(v => v * (SKY_R - 100)), 3));
  const s = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xFFFFFF, size: 2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.7, depthWrite: false }));
  s.renderOrder = -1;
  return _track(s);
}

// Le soleil de la pub : dégradé du rose à l'or, quatre rayures qui s'élargissent vers le bas. Sans rayures après m.93
// (le soleil de la pub a éclaté : celui de l'éclipse et de l'aube est le vrai).
function _buildSun() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, uniforms: SUN_U, extensions: { derivatives: true },
    vertexShader: 'varying vec2 vUv; varying vec3 vWp; void main(){ vUv = uv; vWp = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uStripes; varying vec2 vUv; varying vec3 vWp; ${IN_ENTRY}
      void main(){
        if (inEntry(vWp)) discard;
        vec2 p = vUv * 2.0 - 1.0; float d = length(p) * 1.6, w = fwidth(d);
        vec3 col = mix(vec3(1.0, 0.31, 0.545), vec3(1.0, 0.659, 0.361), smoothstep(-1.0, 0.1, p.y * 1.6));
        col = mix(col, vec3(1.0, 0.914, 0.659), smoothstep(0.1, 1.0, p.y * 1.6));
        col = mix(col, vec3(1.0, 0.95, 0.82), (1.0 - uStripes) * 0.5);
        float disc = 1.0 - smoothstep(1.0 - w, 1.0, d);
        float y = -p.y * 1.6, cut = 0.0;
        for (int i = 0; i < 4; i++) { float c = 0.2 + float(i) * 0.2, hw = 0.02 + float(i) * 0.02; cut = max(cut, 1.0 - smoothstep(hw - fwidth(y), hw, abs(y - c))); }
        disc *= 1.0 - cut * uStripes;
        float halo = exp(-max(0.0, d - 1.0) * 3.2) * 0.45 * (1.0 - disc);
        col = pow(col, vec3(2.2));   // couleurs de la pub, écrites en sRGB
        gl_FragColor = vec4(col * (disc + halo * vec3(1.0, 0.3, 0.35)), max(disc, halo));
        #include <colorspace_fragment>
      }`,
  }));
  m.renderOrder = -1;
  return _track(m);
}

// L'éclipse du grand break (m.105-115) : une lune noire passe devant le vrai soleil (sans rayures). Le diamant sur le
// pic des médiums de m.111, la totalité et le noir sans le kick (m.112-114), le soleil revient sur m.115.
const SUN_R = 220 * 2.2 / 2 / 1.6;   // rayon du disque du soleil à l'éclipse (plan de 220 × 2,2, disque à 1/1,6 du bord)
function _glowSprite(stops, color) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: t, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
}
function _coronaSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'), gr = g.createRadialGradient(256, 256, 60, 256, 256, 256);
  gr.addColorStop(0, 'rgba(255,240,230,.9)'); gr.addColorStop(0.35, 'rgba(255,170,210,.35)'); gr.addColorStop(1, 'rgba(255,120,200,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 90; i++) {
    const a = Math.random() * Math.PI * 2, l = 90 + Math.random() * 160;
    const lg = g.createLinearGradient(256, 256, 256 + Math.cos(a) * l, 256 + Math.sin(a) * l);
    lg.addColorStop(0.3, 'rgba(255,230,240,.25)'); lg.addColorStop(1, 'rgba(255,230,240,0)');
    g.strokeStyle = lg; g.lineWidth = 1 + Math.random() * 3; g.beginPath(); g.moveTo(256, 256); g.lineTo(256 + Math.cos(a) * l, 256 + Math.sin(a) * l); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
}
function _buildEclipse() {
  _moon = _track(new THREE.Mesh(new THREE.SphereGeometry(SUN_R * 1.06, 48, 32), new THREE.ShaderMaterial({
    uniforms: { uEntry: ENTRY },
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vWp; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); vWp = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `varying vec3 vN; varying vec3 vV; varying vec3 vWp; ${IN_ENTRY}
    void main(){ if (inEntry(vWp)) discard; float rim = pow(1.0 - max(dot(vN, vV), 0.0), 4.0); gl_FragColor = vec4(vec3(0.03, 0.015, 0.06) + vec3(1.0, 0.3, 0.7) * rim * 0.5, 1.0); }`,
  })));
  _corona = _track(_coronaSprite());
  _diamond = _track(_glowSprite([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']], 0xFFFFFF));
  _diamond.material.depthTest = false;
  _moon.visible = _corona.visible = _diamond.visible = false;
}

// La destination (l'aube et l'arrivée, m.141-158) : la planète retenue monte devant et grandit jusqu'à remplir le ciel,
// avec le réseau au trait de la pub.
function _buildDest() {
  const g = makePlanet(0x9FE0D2, 0x2F7F8C, false, null, DEST_SUN);
  const pts = [];
  for (let i = 1; i < 8; i++) { const y = -1 + i / 4, r = Math.sqrt(1 - y * y); for (let k = 0; k < 64; k++) { const a0 = k / 64 * Math.PI * 2, a1 = (k + 1) / 64 * Math.PI * 2; pts.push(Math.cos(a0) * r * 1.01, y, Math.sin(a0) * r * 1.01, Math.cos(a1) * r * 1.01, y, Math.sin(a1) * r * 1.01); } }
  for (let m = 0; m < 8; m++) { const a = m / 8 * Math.PI; for (let k = 0; k < 64; k++) { const b0 = k / 64 * Math.PI * 2, b1 = (k + 1) / 64 * Math.PI * 2; pts.push(Math.cos(a) * Math.sin(b0) * 1.01, Math.cos(b0) * 1.01, Math.sin(a) * Math.sin(b0) * 1.01, Math.cos(a) * Math.sin(b1) * 1.01, Math.cos(b1) * 1.01, Math.sin(a) * Math.sin(b1) * 1.01); } }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x3FE6FF, transparent: true, opacity: 0.35, fog: false })));
  g.visible = false;
  return _track(g);
}

export function initSpaceRoute() {
  if (isLite()) { ROWS = 60; COLS = 161; } else { ROWS = 84; COLS = 241; }
  U.uFlow.value = 0; _flowV = 0.55;
  spacePath = buildPath(_route(), false);
  // Le ciel du jeu (sky.js, une sphère de 210 u dessinée après les nôtres) et ses étoiles recouvriraient nos ciels.
  skyMesh.visible = false; starsMat.visible = false;
  _sky = _buildSky();
  _stars = _buildStars();
  _ground = _buildGround();
  _ondes = _buildOndes();
  _sun = _buildSun();
  _buildEclipse();
  _dest = _buildDest();
  initWarp();
  initStation({ distAtBar: spaceDistAtBar, swayX: _swayX, toT: (bar, beat) => barToTime(CUES, bar, beat) });
  initAffiches({ distAtBar: spaceDistAtBar, swayX: _swayX, toT: (bar, beat) => barToTime(CUES, bar, beat), beatLen: BAR / 4,
    swayGLSL: `float swayX(float z) { return ${SWAY.toFixed(1)} * sin(z * ${SWAY_K.toFixed(6)}); }` });
  initChrome(CUES.crests, { swayX: _swayX, swayA: SWAY, swayK: SWAY_K, distAtBar: spaceDistAtBar, toT: (bar, beat) => barToTime(CUES, bar, beat),
    skyU: SKY_U, ondesU: U, heightGLSL: HEIGHT_GLSL });
  initOrbits({ tunnel: CUES.tunnel, distAtBar: spaceDistAtBar, swayX: _swayX, toT: (bar, beat) => barToTime(CUES, bar, beat) });
}

// Après un saut dans le morceau (rail/index.js) : les anneaux et les comètes se recalent.
export function resetSpaceRoute() { resetOrbits(); resetStation(); resetChrome(); }

export function paletteSpaceRoute(d) {
  U.uA.value.copy(d.a); U.uB.value.copy(d.b); U.uFog.value.copy(d.fog);
  U.uGround.value.copy(d.sky).multiplyScalar(0.55);
  SKY_BASE.uH.copy(d.fog); SKY_BASE.uM.copy(d.grid); SKY_BASE.uHi.copy(d.tint); SKY_BASE.uTop.copy(d.sky);
  // Les étoiles se voient d'autant mieux que le zénith est sombre.
  _starsBase = Math.max(0, 1 - (d.sky.r + d.sky.g + d.sky.b) * 2.2);
}

export function updateSpaceRoute(dt, playerPos, beat, t = 0, dist = 0) {
  if (!_ondes) return false;
  const b = _barAt(t), cz = camera.position.z;
  U.uCam.value.copy(camera.position);
  U.uZ0.value = Math.ceil((cz + 12) / SP) * SP;
  U.uPulse.value = beat * 0.35;   // nul sans le kick (liste noKick des cues, rail/index.js)
  // L'intro : la mer d'huile se lève sur huit mesures ; inspirations, front de lumière et relâche (BREATHS).
  let inh = 0, rel = 0, lit = 0, fG = 0, fA = 0;
  for (const [s, r, depth] of BREATHS) {
    const u = (b - s) / (r - s);
    if (u >= 0 && u < 1) inh = depth * (1 - (1 - u) ** 2);
    if (b >= r) { rel = depth * Math.exp(-(b - r) / 0.12); lit = depth * Math.exp(-(b - r) / 0.4); }
    if (u >= 0 && u < 1.15) {
      fA = FRONT_FAR * (1 - u ** 1.6);
      fG = (depth < 1 ? 0.6 * (1 - _smooth(0.3, 0.65, u)) : 1 - _smooth(1, 1.15, u)) * _smooth(0, 0.08, u);
    }
  }
  U.uFront.value = fA; U.uFrontG.value = fG;
  _breath = inh; _rel = lit; U.uRel.value = lit;
  // L'onde du drop (m.9) : elle part de la sonde, là où le front l'a touchée, et s'éteint à l'horizon en une mesure.
  const x = b - 9;
  U.uRingG.value = x >= 0 && x < 1 ? 1 - _smooth(0.55, 1, x) : 0;
  if (U.uRingG.value > 0) { U.uRing.value = 4 + FRONT_FAR * x ** 0.85; U.uRingC.value.set(playerPos.x, playerPos.z); }
  const rise = b < 9 ? 0.12 + 0.88 * _smooth(1, 8.5, b) : 1;
  // Vitesse de la houle, en radians par seconde : lente au couchant (de plus en plus), plus vive sur les drops, retenue
  // au break et à l'arrivée, à l'arrêt à l'éclipse (le miroir). Arrêtée net par une inspiration, lancée par la relâche.
  const flow = b < 9 ? 0.15 + 0.45 * rise : b >= 105 && b < 116 ? 0.6 * (1 - _smooth(105, 108, b)) : b >= 149 ? 0.5 : b >= 49 && b < 53 ? 0.5 : 1.1;
  _flowV += (flow - _flowV) * Math.min(1, dt * 0.8);
  U.uFlow.value += (_flowV * (1 - inh) + 1.6 * rel) * dt;
  // Grand break : le relief s'aplatit en miroir, les traits s'éteignent sans le kick (m.112) ; la lune s'ouvre
  // ensuite sur l'autoroute des affiches (m.114-116, affiches.js).
  U.uAmp.value = 4.2 * (1 - 0.8 * _smooth(105, 107, b) * (1 - _smooth(115.5, 116, b))) * (1 - 0.7 * _smooth(149, 158, b))
    * rise * (1 - 0.85 * inh) * (1 + 0.8 * rel);
  U.uLitNear.value = b >= 112 && b < 116 ? 1e4 : 0;
  // Le décollage : dès que le kick s'arrête (m.20), on quitte les ondes en douceur — elles s'enfoncent à peine d'abord,
  // de plus en plus vite ensuite — jusqu'au kick qui revient (m.23) ; absentes entre les planètes et sur la mer de
  // chrome du drop 2, qui se fige en ondes (chrome.js) : elles reviennent sur le kick de m.69.
  const away = b >= 20 && b < 53;
  U.uSink.value = away ? 70 * Math.min(1, (b - 20) / 2.95) ** 2.2 : 0;
  // Et le monde s'efface de l'horizon vers la sonde à mesure qu'on monte : plus rien des ondes sur le kick de m.23.
  U.uFarCut.value = b >= 20 && b < 23 ? 320 * (1 - _smooth(20.4, 22.9, b)) ** 1.3 : 1e4;
  // Absentes aussi à la station (dans le noir de l'espace) ; elles reviennent, immobiles, de l'autre côté de la fente.
  // Et sur l'autoroute des affiches : son sol prend leur place (affiches.js).
  _ondes.visible = _ground.visible = !(b >= 23 && b < 69) && !(b >= 93 && b < 105) && !(b >= 116 && b < 141);
  // Les affiches (affiches.js) et la mer de chrome (chrome.js) ont leur ciel : les étoiles s'y dessineraient par-dessus
  // (elles reviennent pendant le morphing de m.67-68).
  _stars.visible = !(b >= 116 && b < 141) && !(b >= 53 && b < 67);
  _sky.visible = !(b >= 116 && b < 132) && !(b >= 53 && b < 69);
  _sky.position.copy(camera.position); _stars.position.copy(camera.position);
  _ground.position.set(camera.position.x, -0.45 - U.uSink.value, cz);
  // La vitesse lumière : décollage pendant le break (m.20-22, les étoiles s'étirent peu à peu avec la montée), retour vers
  // le soleil (m.49-52). À fond jusqu'au drop, coupée net dessus : la section suivante démarre sur le kick, pas au milieu
  // d'une transition.
  const warp = b >= 20 && b < 23 ? _smooth(20.25, 22.9, b) ** 1.4 * (1 - _smooth(22.94, 23, b))
             : b >= 49 && b < 53 ? _smooth(49.1, 52.85, b) ** 1.4 * (1 - _smooth(52.92, 53, b)) : 0;
  // Au bout des deux décollages, les traits se fondent en un blanc plein (le dernier temps), qui éclate sur le kick et
  // s'efface sur les deux premiers temps de la section suivante.
  let fill = 0;
  for (const tc of [23, 53]) {
    if (b >= tc - 0.75 && b < tc) fill = 0.92 * _smooth(tc - 0.75, tc, b) ** 2;
    else if (b >= tc && b < tc + 0.6) fill = (1 - (b - tc) / 0.6) ** 2;
  }
  updateWarp(dt, warp, fill);
  const hit = updateOrbits(dt, t, b, dist, playerPos, beat);
  // Le tunnel des anneaux fait pivoter le monde autour de la sonde : le ciel et les étoiles tournent avec.
  _sky.quaternion.copy(tunnelSkyQ); _stars.quaternion.copy(tunnelSkyQ);
  updateStation(dt, t, b, dist, playerPos, beat);
  updateAffiches(dt, t, b);
  const seaHit = updateChrome(dt, t, b, playerPos);
  // Le soleil du décor : posé sur l'horizon aux ondes du couchant ; de m.49 à m.92, c'est celui du boss
  // (soleil.js) ; caché entre les planètes, à la station, sur l'autoroute des affiches et sur la mer de chrome (qui ont le leur) ; sans rayures après son éclatement.
  const show = b < 23 || (b >= 105 && b < 116);
  _sun.visible = show;
  if (show) {
    // À l'éclipse, haut dans le ciel : la caméra basse le regarde par-dessus la sonde (le trou d'entrée d'affiches.js
    // s'ouvre sur sa lune, à cette hauteur).
    _sun.position.set(camera.position.x, b >= 105 && b < 116 ? 545 : b >= 105 ? 150 : 70, cz - SUN_D);
    // Au décollage, le soleil du couchant se fond dans le halo de la vitesse lumière.
    _sun.scale.setScalar((b >= 105 ? 220 : 300) * 2.2 * (1 + 0.12 * _breath) * (1 - 0.85 * _smooth(21, 22.9, b) * (b < 23 ? 1 : 0)));
    _sun.quaternion.copy(camera.quaternion);
    SUN_U.uStripes.value = b < 93 ? 1 : 0;
  }
  _updateEclipse(b);
  if (b >= 67 && b < 69) _stars.material.opacity *= _smooth(67, 69, b);
  // Le ciel s'éclaire avec la relâche du drop.
  if (_rel > 0.01) for (const u of ['uH', 'uM', 'uHi', 'uTop']) SKY_U[u].value.lerp(_FLASH, 0.3 * _rel);
  // La destination : elle sort de l'horizon à l'aube et grandit jusqu'à l'arrivée.
  _dest.visible = b >= 140;
  if (_dest.visible) {
    const up = _smooth(140, 152, b), near = _smooth(141, 158, b);
    _dest.position.set(camera.position.x, -280 + 320 * up + 50 * _smooth(150, 158, b), cz - (1150 - 470 * near));
    _dest.scale.setScalar(200 + 60 * near);
    _dest.rotation.y = t * 0.04;
    DEST_SUN.value.set(camera.position.x + 1500, 900, cz + 400);
  }
  return hit || seaHit;
}

// La lune passe de gauche à droite (en rayons du soleil) : au contact à m.111, totale dès m.112 ; à m.114 elle s'ouvre
// (le trou d'entrée d'affiches.js) : la couronne et les étoiles s'effacent.
function _updateEclipse(b) {
  const on = b >= 105 && b < 116;
  _moon.visible = _corona.visible = _diamond.visible = on;
  for (const u in SKY_BASE) SKY_U[u].value.copy(SKY_BASE[u]);
  _stars.material.opacity = _starsBase;
  if (!on) return;
  const o = b < 112 ? -2.6 + 2.6 * _smooth(105, 112, b) : 0, open = _smooth(114, 114.6, b);
  const right = _v.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
  _moon.position.copy(_sun.position).addScaledVector(right, o * SUN_R).add(_v2.set(0, 0, 40));
  const cover = 1 - Math.min(1, Math.abs(o) / 2.06);
  _corona.position.copy(_sun.position).add(_v2.set(0, 0, -20)); _corona.scale.setScalar(SUN_R * 8);
  _corona.material.opacity = Math.pow(Math.max(0, cover), 3) * (1 - open);
  // Le diamant : un éclat au bord du soleil juste avant la totalité.
  const dm = _smooth(-0.45, -0.18, o) * (1 - _smooth(-0.12, -0.02, o));
  _diamond.position.copy(_sun.position).addScaledVector(right, -SUN_R * 0.95).add(_v2.set(0, 0, 60));
  _diamond.scale.setScalar(60 + dm * 260); _diamond.material.opacity = dm;
  // Le ciel s'assombrit avec la lune, les étoiles sortent.
  const k = Math.max(0, cover);
  for (const u of ['uH', 'uM', 'uHi', 'uTop']) SKY_U[u].value.multiplyScalar(1 - 0.75 * k * k);
  _stars.material.opacity = Math.max(_starsBase, k) * (1 - _smooth(114, 115.5, b));
}
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export function disposeSpaceRoute() {
  skyMesh.visible = true; starsMat.visible = true;
  for (const o of _objs) { scene.remove(o); o.geometry?.dispose(); o.material?.dispose(); }
  disposeWarp();
  disposeOrbits();
  disposeStation();
  disposeAffiches();
  disposeChrome();
  _moon = _corona = _diamond = _dest = null;
  _objs.length = 0;
  _ondes = _ground = _sky = _stars = _sun = null;
  spacePath = null;
}
