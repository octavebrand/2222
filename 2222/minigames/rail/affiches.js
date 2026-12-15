// L'autoroute des affiches d'Espace (m.116-131, planche jouable validée le 21/11, à la place de la démoscène) : le
// drop 3 dans le monde de la pub HORIZONS. À 120 u/s entre les affiches de la séance (cinematics/seanceAd.js), qui
// s'allument comme de vieux téléviseurs ; le sol passe du plat à une vallée exponentielle puis à un tube, les affiches
// plaquées contre sa paroi. À m.124, la déchirure : les affiches se figent sur les petites lignes (les coordonnées
// encadrées), s'éteignent et tombent, le ciel de la pub se déchire sur l'espace, la sonde ralentit à 20 u/s ; derrière
// le papier, deux soleils reliés par un pont de plasma, des arches de plasma au-dessus du rail.
//
// La déchirure : un masque calculé au pixel d'après la direction regardée (tearM) : dedans l'espace, dehors le
// couchant. Les soleils et le plasma jettent leurs pixels hors du trou : ils étaient déjà là, derrière le ciel.
// L'entrée (m.114-116), même masque à l'envers : la lune noire de l'éclipse (spaceRoute.js) s'ouvre sur ce monde,
// encore dans le noir, affiches éteintes ; le trou couvre tout l'écran avant m.116, et tout s'allume sur le kick.
// Ce monde jette ses pixels hors du trou (ENTRY), celui de l'éclipse dedans.
// Les shaders écrivent les couleurs de la planche (sRGB) et les ramènent en linéaire avant la sortie (OUT) : même rendu
// à l'écran que dans la texture du flou.
// Le flou radial de la vitesse se fait dans une passe à part (renderAffiches, appelé par main.js) ; aucun en mode léger.
import * as THREE from 'three';
import { scene, camera, renderer } from '../../world.js';
import { isLite } from '../../quality.js';
import { SEANCE, OBSERVATOIRE } from '../../dialogues.js';
import { SOURCES } from '../../observatory.js';
import { makeSeanceAd } from '../../cinematics/seanceAd.js';

const B_IN = 114, B_ON = 116, B_OFF = 132;
const V_PANELS = 120, V_SUNS = 20;          // doivent suivre railSpeed (cues)
const VAL_FLAT = 9, VAL_K = 12, VAL_A = 1.2, VAL_W = 64, TR = (VAL_W - 2 * VAL_FLAT) / Math.PI;
const AW = 860, AH = 400;
const PLANS = ['ouverture', 'voisines', 'eldorado', 'destination', 'packshot'];
const FINE_FONT = 'bold 13px Courier, monospace';   // celle des petites lignes de seanceAd.js
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const sm = u => u * u * (3 - 2 * u);
const raw = hex => new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace);   // valeurs sRGB passées telles quelles au shader

let _on = false, _lite = false, _swayX = null, _t116 = 0, _beat = 0.5, _frame = 0;
let D116 = 0, D124 = 0, D126 = 0, P_END = 0, SP = 0;
let _root = null, _sky = null, _ground = null, _posts = null, _backs = null, _frames = null, _pylons = null;
let _ads = [], _adTex = [], _freezeTex = null, _boards = [], _tickers = [], _suns = [], _plasma = null, _arches = null;
let _rt = null, _post = null, _postCam = null, _fast = 0;
const TEAR = { value: 0 };
export const ENTRY = { value: 0 };
const skyU = { uTear: TEAR, uEntry: ENTRY, uDark: { value: 1 } };
const groundU = { uEntry: ENTRY, uOn: { value: 0 }, uCam: { value: new THREE.Vector3() }, uFade: { value: 1 }, uBeat: { value: 0 } };
const plasmaU = { uTear: TEAR, uT: { value: 0 }, uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uC: { value: new THREE.Vector3() }, uRB: { value: 120 }, uVis: { value: 0 }, uPx: { value: 1 } };
const archU = { uT: { value: 0 }, uZ0: { value: 0 }, uSP: { value: 1 }, uCamZ: { value: 0 }, uPx: { value: 1 }, uBeat: { value: 0 } };
const postU = { tDiffuse: { value: null }, uAmt: { value: 0 }, uC: { value: new THREE.Vector2(0.5, 0.56) } };
const SB = new THREE.Vector3();
const _m = new THREE.Matrix4(), _l = new THREE.Matrix4(), _c = new THREE.Color(), _v = new THREE.Vector3(), _a = new THREE.Vector3(), _sz = new THREE.Vector2();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

const OUT = `
  gl_FragColor = sRGBTransferEOTF(gl_FragColor);
  #include <colorspace_fragment>
`;
const GLSL_HASH = `float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`;
// < 0 : dans le trou de rayon r, centré sur la direction F. La déchirure (m.124) s'ouvre au-dessus de l'horizon, droit
// devant ; l'entrée (entryM) sur la lune de l'éclipse (spaceRoute.js : soleil à 545 u de haut, 1800 u devant).
export const TEAR_FN = `
  float tearAt(vec3 d, float r, vec3 F){
    F = normalize(F); vec3 R = normalize(cross(F, vec3(0., 1., 0.))), U = cross(R, F);
    float a = acos(clamp(dot(d, F), -1., 1.)), phi = atan(dot(d, U), dot(d, R));
    return a - r * (1.0 + 0.32 * sin(phi * 5.0 + 1.3) + 0.18 * sin(phi * 11.0 - 2.0) + 0.1 * sin(phi * 23.0 + 0.5));
  }
  float entryM(vec3 d, float r){ return tearAt(d, r, vec3(0.0, 0.307, -1.0)); }`;
const GLSL_TEAR = `uniform float uTear, uEntry; ${TEAR_FN}
  float tearM(vec3 d){ return tearAt(d, uTear, vec3(0.0, 0.16, -1.0)); }
  bool outEntry(vec3 d){ return uEntry > 0. && entryM(d, uEntry) > 0.; }`;
// Le rayon du trou d'entrée : il part du disque de la lune (0,09 rad), couvre tout avant m.116 ; 0 = pas de masque.
export const entryAt = b => b >= B_IN && b < B_ON ? 0.07 + 8.4 * Math.pow(sstep(B_IN, 115.75, b), 1.6) : 0;

// Les matériaux standards du décor (balises, cadres, dos, pieds) prennent aussi le masque de l'entrée.
function _entryMask(mat) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uEntry = ENTRY;
    sh.vertexShader = 'varying vec3 vEW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 ew = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        ew = instanceMatrix * ew;
      #endif
      vEW = (modelMatrix * ew).xyz;`);
    sh.fragmentShader = `varying vec3 vEW; uniform float uEntry; ${TEAR_FN}\n` + sh.fragmentShader.replace('void main() {',
      'void main() {\n  if (uEntry > 0. && entryM(normalize(vEW - cameraPosition), uEntry) > 0.) discard;');
  };
  return mat;
}

// La coupe du sol à l'abscisse x (comptée depuis le rail), à l'avancée p (0 au drop, 1 un peu avant la déchirure) :
// route plate de ±F, vallée exponentielle à mi-chemin, puis un arc de rayon TR et un plafond (le tube). Même calcul
// que le shader du sol.
function _morphPt(x, p) {
  const ax = Math.abs(x), sg = Math.sign(x) || 1;
  const vy = VAL_A * (Math.exp(Math.max(ax - VAL_FLAT, 0) / VAL_K) - 1);
  let tx = x, ty = 0;
  if (ax >= VAL_FLAT && ax < VAL_FLAT + Math.PI * TR) { const th = (ax - VAL_FLAT) / TR; tx = sg * (VAL_FLAT + TR * Math.sin(th)); ty = TR * (1 - Math.cos(th)); }
  else if (ax >= VAL_FLAT + Math.PI * TR) { tx = sg * (VAL_FLAT - (ax - VAL_FLAT - Math.PI * TR)); ty = 2 * TR; }
  if (p < 0.5) return [x, vy * sm(p * 2)];
  const u = sm(p * 2 - 1);
  return [x + (tx - x) * u, vy + (ty - vy) * u];
}
const _pOfZ = z => clamp((-z - D116) / (P_END - D116));

// La vitesse du rail sur la section (railSpeed) : sert aux effets de vitesse.
const _speedAt = b => b < B_ON ? 16 : b < 123.9 ? V_PANELS : b < 125.5 ? V_PANELS - (V_PANELS - V_SUNS) * (b - 123.9) / 1.6 : V_SUNS;

function _buildSky() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(2000, 64, 32), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vD; uniform float uDark; ${GLSL_HASH} ${GLSL_TEAR}
      vec3 sunset(vec3 d){
        float h = d.y;
        vec3 top = vec3(.106, .043, .227), mid = vec3(.42, .12, .48), pink = vec3(.886, .27, .478), org = vec3(1., .66, .36);
        vec3 c = h > .25 ? mix(mid, top, smoothstep(.25, .7, h)) : h > .06 ? mix(pink, mid, smoothstep(.06, .25, h)) : mix(org, pink, smoothstep(-.01, .06, h));
        vec3 q = floor(d * 380.); c += step(.9975, hash(q)) * smoothstep(.2, .5, h) * .7;
        vec3 S = normalize(vec3(0., .075, -1.)); float sa = acos(dot(d, S)), R = .16;
        c += vec3(1., .55, .47) * .4 * exp(-max(sa - R, 0.) * 8.);
        if (sa < R) {
          float v = (d.y - (S.y - R)) / (2. * R);
          vec3 sc = mix(vec3(1., .31, .55), vec3(1., .91, .66), smoothstep(0., 1., v));
          float st = step(abs(v - .2), .018) + step(abs(v - .31), .026) + step(abs(v - .42), .034);
          c = mix(sc, c, clamp(st, 0., 1.));
        }
        if (h < -0.005) c = mix(vec3(.5, .2, .33), vec3(.06, .02, .1), smoothstep(-.005, -.08, h));
        return c * (1. - .82 * uDark);
      }
      vec3 space(vec3 d){
        vec3 c = mix(vec3(.07, .02, .12), vec3(.012, .004, .03), smoothstep(-.1, .5, d.y));
        c += vec3(.3, .06, .25) * pow(max(0., sin(d.x * 3. + d.y * 5. + 1.) * sin(d.z * 4. - d.y * 2.)), 3.) * .45;
        c += vec3(.1, .2, .35) * pow(max(0., sin(d.x * 2.3 - d.z * 3.1) * sin(d.y * 6. + 2.)), 4.) * .35;
        vec3 q = floor(d * 520.); float s = hash(q); c += step(.9965, s) * (.4 + .6 * hash(q + 1.));
        return c;
      }
      void main(){
        vec3 d = normalize(vD);
        if (outEntry(d)) discard;
        float m = tearM(d);
        vec3 c = m < 0. ? space(d) : sunset(d);
        c += vec3(.55, .95, 1.) * exp(-abs(m) * 28.) * step(.001, uTear) * (1. - smoothstep(5., 7., uTear)) * 1.4;
        if (uEntry > 0.) c += vec3(.55, .95, 1.) * exp(entryM(d, uEntry) * 28.) * 1.4;   // la lisière, côté intérieur
        gl_FragColor = vec4(c, 1.);${OUT}
      }`,
  }));
  m.renderOrder = -1;
  return m;
}

function _buildGround(swayGLSL) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(VAL_W * 2, 1600, _lite ? 160 : 256, _lite ? 120 : 200).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: groundU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `uniform float uBeat; varying vec3 vW; varying float vX; ${swayGLSL}
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        float sx = swayX(w.z), x = w.x - sx, ax = abs(x), sg = x < 0. ? -1. : 1., F = ${VAL_FLAT.toFixed(1)}, R = ${TR.toFixed(4)};
        float p = clamp((-w.z - ${D116.toFixed(2)}) / ${(P_END - D116).toFixed(2)}, 0., 1.);
        float vy = ${VAL_A.toFixed(1)} * (exp(max(ax - F, 0.) / ${VAL_K.toFixed(1)}) - 1.) * (1. + .1 * uBeat);
        vec2 tb = vec2(x, 0.);
        if (ax >= F && ax < F + 3.14159265 * R) { float th = (ax - F) / R; tb = vec2(sg * (F + R * sin(th)), R * (1. - cos(th))); }
        else if (ax >= F + 3.14159265 * R) tb = vec2(sg * (F - (ax - F - 3.14159265 * R)), 2. * R);
        vec2 q = p < .5 ? vec2(x, vy * smoothstep(0., 1., p * 2.)) : mix(vec2(x, vy), tb, smoothstep(0., 1., p * 2. - 1.));
        w.x = q.x + sx; w.y += q.y;
        vX = x; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `varying vec3 vW; varying float vX; uniform float uOn, uFade, uBeat; uniform vec3 uCam; ${GLSL_TEAR}
      void main(){
        if (outEntry(normalize(vW - cameraPosition))) discard;
        float x = vX, z = vW.z, dist = length(vW - uCam);
        float road = step(abs(x), 7.0);
        vec3 c = mix(vec3(.05, .018, .1), vec3(.025, .008, .05), road);
        c += vec3(1., .31, .72) * exp(-abs(abs(x) - 7.0) * 5.0) * (1.1 + uBeat * .6) * uOn;
        c += vec3(.25, .9, 1.) * step(abs(abs(x) - 2.33), .07) * step(.5, fract(z / 7.)) * uOn;
        // Le maillage : une ligne tous les 4 u en travers, tous les 12 u en long ; teinte selon la hauteur.
        vec2 q = vec2(x / 4., z / 12.);
        vec2 g = abs(fract(q - .5) - .5) / fwidth(q);
        float line = (1. - min(min(g.x, g.y), 1.)) * (1. - road) * step(7.4, abs(x));
        float hy = vW.y;
        vec3 ramp = mix(vec3(1., .31, .72), vec3(.25, .9, 1.), smoothstep(2., 28., hy));
        ramp = mix(ramp, vec3(1., .78, .34), smoothstep(30., 80., hy));
        c += ramp * line * (.55 + .25 * uBeat) * uOn * (1. - smoothstep(180., 520., dist));
        c += ramp * .05 * smoothstep(1., 30., hy) * uOn;
        c += vec3(.03, .01, .05) * (1. - uOn);
        c = mix(c, vec3(.5, .2, .33) * (.2 + .8 * uOn), smoothstep(250., 1150., dist));
        // Au loin, les flancs s'effacent : le ciel reste ouvert au bout de la route (et du tube).
        gl_FragColor = vec4(c, uFade * (1. - step(9.5, abs(x)) * smoothstep(300., 650., dist)));${OUT}
      }`,
  }));
  m.frustumCulled = false;
  return m;
}

// Des balises au bord de la route, une par double croche : ce qui défile tout près donne la vitesse.
function _buildPosts() {
  const sp = V_PANELS * _beat / 4, n = Math.ceil((D124 + 200 - D116) / sp);
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 1.5, 0.22), _entryMask(new THREE.MeshBasicMaterial({ color: 0xFFFFFF })), n * 2);
  for (let i = 0; i < n * 2; i++) {
    const k = i >> 1, side = i % 2 ? 1 : -1, z = -(D116 + k * sp);
    im.setMatrixAt(i, _m.makeTranslation(_swayX(z) + side * 7.7, 0.75, z));
    im.setColorAt(i, _c.setHex(k % 4 === 0 ? 0xFFFFFF : k % 2 ? 0x3FE6FF : 0xFF4FB8));
  }
  im.frustumCulled = false;
  return im;
}

const SCREEN_FS = `varying vec2 vUv; varying vec3 vW; uniform sampler2D uMap, uFreezeMap; uniform float uOn, uOff, uGlitch, uT, uSeed, uFreeze, uFar; ${GLSL_TEAR}
  float h1(float n){ return fract(sin(n) * 43758.5453); }
  void main(){
    if (outEntry(normalize(vW - cameraPosition))) discard;
    float on = uOn * (1. - uOff);
    float hx = clamp(on * 2., 0., 1.), vy = clamp(on * 2. - 1., 0., 1.);
    vec3 glass = vec3(.03, .015, .05);
    vec3 c;
    if (abs(vUv.x - .5) > hx * .5 || abs(vUv.y - .5) > max(vy * .5, .008)) c = glass * (1. - uFar);
    else {
    vec2 uv = vUv;
    float row = floor(uv.y * 18.), fr = floor(uT * 14. + uSeed * 9.);
    uv.x += (h1(row * 13.1 + fr) - .5) * uGlitch * .4 * step(.5, h1(row * 7.7 + fr * 1.3));
    float ca = .003 + uGlitch * .035;
    vec3 a = vec3(texture2D(uMap, uv + vec2(ca, 0.)).r, texture2D(uMap, uv).g, texture2D(uMap, uv - vec2(ca, 0.)).b);
    vec3 b = vec3(texture2D(uFreezeMap, uv + vec2(ca, 0.)).r, texture2D(uFreezeMap, uv).g, texture2D(uFreezeMap, uv - vec2(ca, 0.)).b);
    c = mix(a, b, uFreeze);
    // Lignes d'écran et grain : plus fins que le pixel au loin et de biais, ils crénelaient ; effacés selon fwidth.
    float aaL = 1. - smoothstep(.2, .5, fwidth(vUv.y * 60.5)), aaN = 1. - smoothstep(.3, .8, max(fwidth(vUv.x * 300.), fwidth(vUv.y * 200.)));
    c *= 1. - .14 * aaL + .14 * aaL * sin(vUv.y * 380.);
    float band = fract(vUv.y * .7 - uT * .23 + uSeed);
    c *= 1. - .25 * smoothstep(.0, .03, band) * smoothstep(.09, .06, band);
    c += (h1(floor(vUv.x * 300.) + floor(vUv.y * 200.) * 300. + floor(uT * 30.)) - .5) * (.07 * aaN + uGlitch * .35);
    if (uGlitch > .35 && h1(row * 3.3 + fr) > .86) c = 1. - c;
    if (vy < 1.) c = mix(vec3(1.), c, vy);   // la ligne blanche de l'allumage
    c *= 1.15 + 1.5 * (1. - vy);
    c = mix(c, glass, uFar * .85);
    }
    gl_FragColor = vec4(c, 1.);${OUT}
  }`;

// Les affiches : un écran par affiche (sa texture, ses réglages) ; cadres, dos et pieds instanciés. Elles passent
// après le sol, qui n'écrit pas la profondeur : la vallée et le tube les enterraient en partie.
function _buildBoards() {
  const T = { ...SEANCE.ad, names: OBSERVATOIRE.sources };
  const neighbors = SOURCES.filter(s => typeof s.body === 'number').map(s => s.id);
  const aniso = renderer.capabilities.getMaxAnisotropy();
  _ads = PLANS.map(() => makeSeanceAd(T, neighbors, 1));
  _adTex = _ads.map(a => { const t = new THREE.CanvasTexture(a.canvas); t.anisotropy = aniso; return t; });
  // L'image figée de la déchirure : le packshot arrêté quand les coordonnées passent au milieu.
  const freeze = makeSeanceAd(T, neighbors, 1), g = document.createElement('canvas').getContext('2d');
  g.font = FINE_FONT;
  const pw = g.measureText(T.fine.slice(0, T.fine.indexOf(T.coords))).width, cw = g.measureText(T.coords).width;
  freeze.draw('packshot', 3 + (AW - (AW / 2 - pw - cw / 2)) / 110, { freeze: true, osd: null });
  _freezeTex = new THREE.CanvasTexture(freeze.canvas); _freezeTex.anisotropy = aniso;

  const specs = [];
  for (let i = -3; D116 + 30 + i * SP < D124 + 300; i++) {
    const z = -(D116 + 30 + i * SP), cx = _swayX(z);
    const kind = ((i % 4) + 4) % 4 === 3 ? 'gantry' : (i % 2 ? 'R' : 'L');
    const gantry = kind === 'gantry', w = gantry ? 25 : 20, h = w * AH / AW;
    const grp = new THREE.Group();
    const u = { uMap: { value: _adTex[((i % 5) + 5) % 5] }, uFreezeMap: { value: _freezeTex }, uOn: { value: 0 }, uOff: { value: 0 }, uGlitch: { value: 0 },
      uT: { value: 0 }, uSeed: { value: Math.random() }, uFreeze: { value: 0 }, uFar: { value: 0 }, uEntry: ENTRY };
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ uniforms: u, transparent: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: SCREEN_FS }));
    screen.renderOrder = 4; screen.frustumCulled = false;
    grp.add(screen);
    // Debout sur leurs pieds tant que le sol est plat ou en vallée ; dans le tube, plaquées contre la paroi.
    const pz = _pOfZ(z), side = kind === 'R' ? 1 : -1, onWall = !gantry && pz >= 0.55;
    const parts = [
      _l.clone().makeTranslation(0, 0, -0.45).multiply(new THREE.Matrix4().makeScale(w + 1.2, h + 1.2, 0.5)),
      _l.clone().makeTranslation(0, 0, -0.12).multiply(new THREE.Matrix4().makeScale(w + 0.9, h + 0.9, 1)),
    ];
    let cy;
    if (onWall) {
      const uu = side * (VAL_FLAT + TR * 1.1), [x0, y0] = _morphPt(uu, pz), [x1, y1] = _morphPt(uu + side * 0.5, pz);
      const tl = Math.hypot(x1 - x0, y1 - y0), nx = -side * (y1 - y0) / tl, ny = side * (x1 - x0) / tl;   // normale vers l'axe du tube
      grp.position.set(cx + x0 + nx * 1.3, y0 + ny * 1.3, z); cy = grp.position.y;
      grp.lookAt(cx + x0 + nx * 10, y0 + ny * 10, z + 6);
    } else {
      const sx = gantry ? 0 : side * 14, gy = gantry ? 0 : _morphPt(sx, pz)[1];
      cy = gantry ? 13.5 : 9 + gy;
      const bottom = cy - h / 2 - 0.6 - gy;
      for (const px of gantry ? [-w / 2 - 0.2, w / 2 + 0.2] : [-w * 0.28, w * 0.28])
        parts.push(_l.clone().makeTranslation(px, -h / 2 - 0.6 - bottom / 2, -0.35).multiply(new THREE.Matrix4().makeScale(0.6, bottom, 0.6)));
      grp.position.set(cx + sx, cy, z);
      grp.rotation.y = gantry ? 0 : -side * 0.5;
    }
    _root.add(grp);
    specs.push({ grp, screen, u, parts, z, kind, y0: cy, side, onWall, stag: Math.random() });
  }
  const tr = { transparent: true };
  _backs = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), _entryMask(new THREE.MeshBasicMaterial({ color: 0x1A0D2A, ...tr })), specs.length);
  _frames = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), _entryMask(new THREE.MeshBasicMaterial({ color: 0xFFFFFF, ...tr })), specs.length);
  _pylons = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), _entryMask(new THREE.MeshBasicMaterial({ color: 0x1A0D2A, ...tr })), specs.length * 2);
  for (const im of [_backs, _frames, _pylons]) { im.renderOrder = 3; im.frustumCulled = false; _root.add(im); }
  for (let i = 0; i < specs.length; i++) _frames.setColorAt(i, _c.setRGB(0.1, 0.05, 0.16, THREE.SRGBColorSpace));
  _boards = specs;
}

// Les petites lignes en bandeaux au-dessus de la route, à la déchirure.
function _buildTickers() {
  const T = SEANCE.ad, c = document.createElement('canvas'); c.width = 2048; c.height = 64;
  const g = c.getContext('2d'); g.font = 'bold 30px Courier, monospace'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(10,4,20,.75)'; g.fillRect(0, 0, 2048, 64);
  const pre = T.fine.slice(0, T.fine.indexOf(T.coords)), cw = g.measureText(T.coords).width, pw = g.measureText(pre).width, step = g.measureText(T.fine + '   ').width;
  for (let x = 20; x < 2048; x += step) {
    g.fillStyle = '#F4EEFF'; g.fillText(T.fine + '   ', x, 33);
    g.strokeStyle = '#3FE6FF'; g.lineWidth = 3; g.shadowColor = '#3FE6FF'; g.shadowBlur = 10; g.strokeRect(x + pw - 6, 10, cw + 12, 46); g.shadowBlur = 0;
  }
  const base = new THREE.CanvasTexture(c); base.colorSpace = THREE.SRGBColorSpace;
  _tickers = [0, 1, 2].map(k => {
    const map = base.clone(); map.wrapS = THREE.RepeatWrapping; map.repeat.x = 1.6; map.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(90, 2.8), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false }));
    const z = -(D124 + 150 + k * 70);
    m.position.set(_swayX(z), 6.5 + k * 3.2, z); m.userData.dir = k % 2 ? 1 : -1;
    m.renderOrder = 5; m.visible = false; _root.add(m);
    return m;
  });
}

const SUN_VS = 'varying vec3 vN; varying vec3 vW; varying vec3 vP; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
function _makeSun(r, core, edge) {
  const u = { uTear: TEAR, uT: { value: 0 }, uCore: { value: raw(core) }, uEdge: { value: raw(edge) } };
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), new THREE.ShaderMaterial({ uniforms: u, vertexShader: SUN_VS,
    fragmentShader: `varying vec3 vN; varying vec3 vW; varying vec3 vP; uniform float uT; uniform vec3 uCore, uEdge; ${GLSL_TEAR}
      float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }
      float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main(){
        if (tearM(normalize(vW - cameraPosition)) > 0.) discard;
        float mu = clamp(abs(vN.z), 0., 1.);
        vec3 p = normalize(vP) * 6.;
        float gr = n3(p + vec3(uT * .3, 0., 0.)) * .6 + n3(p * 2.7 - vec3(0., uT * .5, 0.)) * .4;
        gl_FragColor = vec4(mix(uEdge, uCore, pow(mu, .45)) * (.85 + .3 * gr) * 1.1, 1.);${OUT}
      }` }));
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { uTear: TEAR, uCol: { value: raw(edge) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform vec3 uCol; ${GLSL_TEAR}
      void main(){ if (tearM(normalize(vW - cameraPosition)) > 0.) discard; float r = length(vUv - .5) * 2.; float a = (exp(-r * 4.) * .9 + exp(-r * 1.6) * .25) * smoothstep(1., .6, r); gl_FragColor = vec4(uCol * a, 1.);${OUT} }` }));
  m.frustumCulled = glow.frustumCulled = false;
  _root.add(m, glow);
  return { m, glow, u, r };
}

// Le pont de plasma : du petit soleil vers le grand, qui s'enroule autour de lui.
function _buildPlasma() {
  const n = _lite ? 1400 : 2800, s = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) s.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aS', new THREE.BufferAttribute(s, 4));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: plasmaU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 aS; uniform float uT, uRB, uPx; uniform vec3 uA, uB, uC; varying vec3 vCol; varying vec3 vW;
      void main(){
        float s = fract(aS.x + uT * (.05 + aS.y * .05));
        vec3 p;
        if (s < .72) {
          float u = s / .72;
          p = mix(mix(uA, uC, u), mix(uC, uB, u), u);
          vec3 side = normalize(cross(uB - uA, vec3(0., 1., 0.)));
          p += side * sin(u * 18. + aS.z * 6.28 + uT) * (5. + 14. * aS.w) + vec3(0., 1., 0.) * cos(u * 13. + aS.w * 6.28) * (4. + 10. * aS.z);
        } else {
          float u = (s - .72) / .28, a = u * 9. + aS.z * 6.28 - uT * .8, rr = uRB * (2.6 - 1.5 * u) * (1. + .15 * aS.w);
          p = uB + vec3(cos(a) * rr, sin(a * .5 + aS.w) * rr * .12, sin(a) * rr * .45);
        }
        vW = p;
        vCol = mix(vec3(1., .31, .62), vec3(1., .82, .45), s);
        vec4 mv = viewMatrix * vec4(p, 1.);
        gl_PointSize = max(1.5, (2. + 4. * aS.w) * uPx * 300. / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vCol; varying vec3 vW; uniform float uVis; ${GLSL_TEAR}
      void main(){ if (tearM(normalize(vW - cameraPosition)) > 0.) discard; float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vCol * (1. - r) * uVis * .4, 1.);${OUT} }` }));
  p.frustumCulled = false;
  return p;
}

// Les arches de plasma au-dessus du rail, une tous les deux temps à partir de m.126.
function _buildArches(swayGLSL) {
  const N = 12, AP = _lite ? 450 : 900, s = new Float32Array(N * AP * 4);
  for (let i = 0; i < N * AP; i++) s.set([Math.floor(i / AP), Math.random(), Math.random(), Math.random()], i * 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * AP * 3), 3));
  g.setAttribute('aS', new THREE.BufferAttribute(s, 4));
  archU.uZ0.value = -(D126 + 24); archU.uSP.value = V_SUNS * _beat * 2;
  const p = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: archU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 aS; uniform float uT, uZ0, uSP, uCamZ, uPx, uBeat; varying vec3 vCol; varying float vA; ${swayGLSL}
      void main(){
        float z = uZ0 - aS.x * uSP, ahead = uCamZ - z;
        float grow = smoothstep(190., 70., ahead);
        float dir = mod(aS.x, 2.) < 1. ? 1. : -1.;
        float a = 3.14159 * fract(aS.y + uT * .35 * dir);
        float w = 17. + 3. * sin(aS.x * 1.7), h = (12. + 3. * cos(aS.x * 2.3)) * grow;
        vec3 p = vec3(swayX(z) + cos(a) * w + (aS.z - .5) * .8, sin(a) * h + (aS.w - .5) * .7, z + (aS.z - .5) * 1.2);
        vCol = mix(vec3(1., .82, .45), vec3(1., .31, .62), aS.w);
        vA = grow * smoothstep(-6., 4., ahead) * (.7 + .5 * uBeat);
        vec4 mv = viewMatrix * vec4(p, 1.);
        gl_PointSize = min(24., (1.2 + 2. * aS.z) * uPx * 90. / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vCol; varying float vA; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vCol * (1. - r) * vA * .7, 1.);${OUT} }` }));
  p.frustumCulled = false;
  return p;
}

// Flou radial : la scène rendue dans une texture (sRGB, comme l'écran), puis étirée vers le point de fuite, le centre net.
function _buildPost() {
  _rt = new THREE.WebGLRenderTarget(4, 4, { samples: 4, colorSpace: THREE.SRGBColorSpace });
  postU.tDiffuse.value = _rt.texture;
  _post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: postU, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uAmt; uniform vec2 uC; varying vec2 vUv;
      void main(){
        vec2 d = vUv - uC; float r = length(d * vec2(1.78, 1.));
        float k = uAmt * smoothstep(.38, .95, r);   // centre large et net : les affiches s'y lisent
        vec3 c = vec3(0.);
        for (int i = 0; i < 12; i++) c += texture2D(tDiffuse, uC + d * (1. - k * float(i) / 11.)).rgb;
        c /= 12.;
        c *= 1. - uAmt * 2.2 * smoothstep(.45, 1.2, r);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }` }));
  _post.frustumCulled = false;
  _postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
}

// opts : { distAtBar, swayX, swayGLSL, toT, beatLen }.
export function initAffiches(opts) {
  disposeAffiches();
  _lite = isLite();
  _swayX = opts.swayX; _t116 = opts.toT(B_ON); _beat = opts.beatLen;
  D116 = opts.distAtBar(B_ON); D124 = opts.distAtBar(124); D126 = opts.distAtBar(126);
  P_END = D124 - 120; SP = V_PANELS * _beat * 2;   // une affiche tous les deux temps
  _root = new THREE.Group();
  _sky = _buildSky();
  _ground = _buildGround(opts.swayGLSL);
  _posts = _buildPosts();
  _root.add(_sky, _ground, _posts);
  _buildBoards();
  _buildTickers();
  const zs = -(D124 + 900);
  SB.set(_swayX(zs), 150, zs);   // le barycentre des soleils, fixe dans le monde
  _suns = [_makeSun(120, 0xFFF4D6, 0xFF9A4A), _makeSun(62, 0xFFD2E4, 0xFF3F7A)];
  _plasma = _buildPlasma(); _arches = _buildArches(opts.swayGLSL);
  _root.add(_plasma, _arches);
  if (!_lite) _buildPost();
  _root.visible = false; _on = false;
  scene.add(_root);
}

export function updateAffiches(dt, t, b) {
  if (!_root) return;
  const vis = b >= B_IN && b < B_OFF;
  _root.visible = vis;
  _on = vis && b >= B_ON;
  _fast = 0;
  ENTRY.value = entryAt(b);
  if (!vis) return;
  _frame++;
  const cam = camera.position, ls = Math.max(0, t - _t116);
  const beatPh = ((ls / _beat) % 1 + 1) % 1, kick = _on ? Math.exp(-beatPh * 7) : 0;
  _fast = clamp((_speedAt(b) - 30) / 90);
  _sky.position.copy(cam);
  skyU.uDark.value = 1 - clamp((b - B_ON) / 0.12);   // tout s'allume sur le kick
  TEAR.value = b < 124 ? 0 : 8 * Math.pow(sstep(124, 125.6, b), 1.4);

  // La route : s'allume au drop, s'enfonce sous le rail à la déchirure.
  groundU.uOn.value = 0.12 + 0.88 * clamp((b - B_ON) / 0.06);
  groundU.uBeat.value = kick;
  groundU.uCam.value.copy(cam);
  const sink = sstep(124.3, 125.5, b);
  groundU.uFade.value = 1 - sink;
  _ground.visible = _posts.visible = sink < 1;
  _posts.position.y = -sink * 60;
  _ground.position.set(0, -0.4 - sink * 60, Math.round(cam.z / 8) * 8 - 560);

  // Les affiches : une pub redessinée par image (une sur deux en mode léger), chacune à son tour.
  const glitch = b < 123.5 ? 0 : b < 124 ? (0.15 + 0.5 * sstep(123.5, 124, b)) * (beatPh < 0.5 ? 1 : 0.4) : 0.6 + 0.4 * sstep(124, 124.5, b);
  const freeze = b >= 124 ? 1 : 0;
  if (b >= 115.5 && b < 124.6 && (!_lite || _frame % 2 === 0)) {
    const i = Math.floor(_lite ? _frame / 2 : _frame) % PLANS.length, plan = PLANS[i];
    _ads[i].draw(plan, plan === 'packshot' ? 1.5 + (ls % 14) : plan === 'eldorado' ? 11 + ls * 0.1 : 11 + ls, { osd: null });
    _adTex[i].needsUpdate = true;
  }
  let pi = 0;
  _boards.forEach((B, i) => {
    const ahead = cam.z - B.z;
    // Allumées toutes ensemble au drop, puis chacune en approchant (à 600 u), comme un vieux téléviseur.
    B.u.uOn.value = Math.min(clamp((b - B_ON) / 0.12), sstep(620, 580, ahead));
    const offAt = 124.25 + B.stag * 0.5;
    B.u.uOff.value = sstep(offAt, offAt + 0.25, b);
    B.u.uGlitch.value = glitch; B.u.uFreeze.value = freeze; B.u.uT.value = t;
    B.u.uFar.value = sstep(500, 1000, ahead);
    const lit = B.u.uOn.value * (1 - B.u.uOff.value);
    if (B.kind === 'gantry') _c.setRGB(0.1 + lit * 0.95, 0.05 + lit * (0.7 + kick * 0.15), 0.16 + lit * 0.3, THREE.SRGBColorSpace);
    else _c.setRGB(0.1 + lit * (0.9 + kick * 0.3), 0.05 + lit * (0.25 + kick * 0.2), 0.16 + lit * (0.55 + kick * 0.2), THREE.SRGBColorSpace);
    _frames.setColorAt(i, _c);
    // Éteintes, elles basculent en arrière et tombent.
    const fall = sstep(offAt + 0.3, offAt + 1.6, b), vis = fall < 1;
    B.grp.position.y = B.y0 - fall * fall * 70;
    if (!B.onWall) { B.grp.rotation.x = -fall * 1.1; B.grp.rotation.z = B.kind === 'gantry' ? 0 : B.side * fall * 0.5; }
    B.screen.visible = vis;
    B.grp.updateMatrix();
    _backs.setMatrixAt(i, vis ? _m.multiplyMatrices(B.grp.matrix, B.parts[0]) : ZERO);
    _frames.setMatrixAt(i, vis ? _m.multiplyMatrices(B.grp.matrix, B.parts[1]) : ZERO);
    for (let k = 2; k < 4; k++) _pylons.setMatrixAt(pi++, vis && B.parts[k] ? _m.multiplyMatrices(B.grp.matrix, B.parts[k]) : ZERO);
  });
  _backs.instanceMatrix.needsUpdate = _frames.instanceMatrix.needsUpdate = _pylons.instanceMatrix.needsUpdate = true;
  _frames.instanceColor.needsUpdate = true;

  // Les bandeaux des petites lignes.
  const tickVis = b >= 124 && b < 125.4;
  for (const m of _tickers) {
    m.visible = tickVis;
    if (!tickVis) continue;
    m.material.map.offset.x += dt * 0.12 * m.userData.dir;
    m.material.opacity = (beatPh < 0.12 ? 0.6 : 1) * (1 - sstep(125, 125.4, b));
  }

  // Les deux soleils : on s'en approche, ils tournent l'un autour de l'autre ; le petit passe devant le grand à m.131.
  const showSuns = b >= 124, [big, small] = _suns;
  for (const s of _suns) s.m.visible = s.glow.visible = showSuns;
  _plasma.visible = showSuns;
  const px = renderer.getDrawingBufferSize(_sz).y / 720;
  if (showSuns) {
    const th = Math.PI / 2 * (b - 124) / 7, A = 560;
    _v.set(-Math.cos(th), -0.2 * Math.sin(th), Math.sin(th));
    small.m.position.copy(SB).addScaledVector(_v, A * 0.68);
    big.m.position.copy(SB).addScaledVector(_v, -A * 0.32);
    for (const s of _suns) {
      s.m.rotation.y = t * 0.05; s.u.uT.value = t;
      s.glow.position.copy(s.m.position); s.glow.quaternion.copy(camera.quaternion);
      s.glow.scale.setScalar(s.r * (6 + kick * 0.6));
    }
    _a.copy(small.m.position).add(big.m.position).multiplyScalar(0.5); _a.y += 70; _a.z += 30;
    plasmaU.uA.value.copy(small.m.position); plasmaU.uB.value.copy(big.m.position); plasmaU.uC.value.copy(_a);
    plasmaU.uT.value = t; plasmaU.uVis.value = 0.8 + 0.4 * kick; plasmaU.uPx.value = px;
  }
  _arches.visible = b >= 125.5;
  archU.uT.value = t; archU.uCamZ.value = cam.z; archU.uBeat.value = kick; archU.uPx.value = px;
}

// Rendu de l'image avec le flou radial de la vitesse (main.js) ; false : rien à flouter, rendu normal.
export function renderAffiches() {
  if (!_on || !_rt || _fast < 0.02) return false;
  renderer.getDrawingBufferSize(_sz);
  if (_rt.width !== _sz.x || _rt.height !== _sz.y) _rt.setSize(_sz.x, _sz.y);
  postU.uAmt.value = 0.13 * _fast;
  renderer.setRenderTarget(_rt); renderer.render(scene, camera);
  renderer.setRenderTarget(null); renderer.render(_post, _postCam);
  return true;
}

export function disposeAffiches() {
  if (_root) {
    scene.remove(_root);
    _root.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
  }
  for (const t of _adTex) t.dispose();
  _freezeTex?.dispose();
  _rt?.dispose(); _post?.geometry.dispose(); _post?.material.dispose();
  _root = _sky = _ground = _posts = _backs = _frames = _pylons = _freezeTex = _plasma = _arches = _rt = _post = _postCam = null;
  _ads = []; _adTex = []; _boards = []; _tickers = []; _suns = [];
  _on = false; _fast = 0; _frame = 0; ENTRY.value = 0;
}
