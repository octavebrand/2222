// Circuit Espace : autoroute néon suspendue dans le vide, esthétique filaire
// (Rez). Arches au-dessus de la piste et bords qui pulsent sur le beat — c'est
// ce qui donne le tempo et la vitesse sur un fond sans relief.
import * as THREE from 'three';
import { scene } from '../../world.js';
import { buildPath, buildSpacePts } from './path.js';

export const ROAD_W7    = 18;   // large : on esquive au strafe pendant qu'on balaie le réticule
export const ROAD_HALF7 = ROAD_W7 / 2 - 0.7;
export let   circuitPath7 = null;

const GATE_GAP      = 48;
const SHARD_N       = 110;
const SKY_R         = 220;    // sous le far de la caméra (250) : le fond suit le joueur

const _objs  = [];
const _texs  = [];
const _dummy = new THREE.Object3D();
const _col   = new THREE.Color();
let _sky = null, _core = null;
let _gateMat = null, _edgeMats = [], _roadMat = null;
let _gateIM = null, _startLine = null, _shardMat = null, _glowMats = [], _coreMats = [];   // recolorés par le rail (paletteTrack7)
let _inScene  = false;
let _totalLen = 1;

function _track(o) { scene.add(o); _objs.push(o); return o; }

// ── ROUTE ────────────────────────────────────────────────────────────────────
// Dessinée au pixel par un shader plutôt qu'une texture : une texture de 128 px
// répétée sur 1326 m était floue de près et crénelée au loin (retour du 14/10).
// Les lignes sont anti-crénelées par fwidth et s'effacent quand elles
// deviennent plus fines qu'un pixel, sinon le lointain grouille de moiré.
const ROAD_VERT = `
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

// Masque du rail (rail/decor.js) : la piste n'est allumée qu'à uLit u devant la
// sonde (uPlayer, distance sur le tracé) et n'existe qu'à uSolid u — allumage et
// dissolution, par tronçons de 12 m décalés au hasard, en fondu sur 30 m (une
// limite franche se voyait du plan large de l'ouverture). Derrière : 30 u au plus.
// La piste est opaque : son fondu est tramé (dither), celui des bords additifs est réel.
const MASK = `
uniform float uLen, uPlayer, uLit, uSolid;
float _hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float within(float v, float lim) {
  float d = mod(v - uPlayer, uLen);
  float sd = d > uLen * 0.5 ? d - uLen : d;   // < 0 derrière la sonde
  float j = _hash(floor(v / 12.0)) * 10.0;
  float back = min(30.0, lim);
  return (1.0 - smoothstep(lim - j - 30.0, lim - j, sd)) * smoothstep(-back - 10.0, -back, sd);
}
float dither() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }`;

const EDGE_FRAG = `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
#include <fog_pars_fragment>
${MASK}
void main() {
  float m = within(vUv.y * uLen, min(uLit, uSolid));
  if (m < 0.01) discard;
  gl_FragColor = vec4(uColor, uOpacity * m);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const ROAD_FRAG = `
uniform float uWidth, uBand, uBeat, uDens;
uniform vec3 uA, uB, uGrid;
varying vec2 vUv;
#include <fog_pars_fragment>
${MASK}

// Lignes périodiques (période S, demi-largeur w, en mètres).
float grid(float x, float S, float w) {
  float p  = abs((fract(x / S + 0.5) - 0.5) * S);
  float aa = fwidth(x);
  return (1.0 - smoothstep(w, w + aa * 1.2, p)) * clamp(1.0 - aa * 6.0 / S, 0.0, 1.0);
}

void main() {
  float u = (vUv.x - 0.5) * uWidth;   // mètres depuis l'axe
  float v = vUv.y * uLen;             // mètres le long du tracé
  if (within(v, uSolid) <= dither()) discard;
  float lit = within(v, uLit);
  float e = abs(u) / (uWidth * 0.5);  // 0 à l'axe, 1 au bord
  vec3 magenta = uB, cyan = uA, violet = uGrid;
  // uv.x = 0 est le côté +right du ruban, celui du bord cyan.
  vec3 side = u < 0.0 ? cyan : magenta;

  // Valeurs linéaires : la conversion sRGB éclaircit fort les sombres, 0.03 sortait violet moyen.
  vec3 col = mix(vec3(0.0015, 0.0010, 0.0050), vec3(0.0060, 0.0020, 0.0160), e * e);

  float pulse = (0.75 + 0.5 * uBeat) * lit;
  col += violet * grid(u, 3.0 / uDens, 0.025) * 0.22 * pulse;      // panneaux en long (uDens : grille resserrée sur les montées)
  col += violet * grid(v, 6.0 / uDens, 0.03)  * 0.18 * pulse;      // panneaux en travers
  col += cyan   * grid(v, 24.0, 0.06) * 0.45 * pulse;              // repère tous les 24 m
  float dash = step(fract(v / 8.0), 0.5);
  col += vec3(0.85, 0.95, 1.0) * grid(u, 1e4, 0.07) * dash * 0.7 * lit;  // axe en pointillés
  col += side * grid(abs(u) - (uWidth * 0.5 - 1.3), 1e4, 0.05) * 0.8 * lit;  // filet intérieur du bord
  col += side * pow(e, 7.0) * 0.10 * lit;                          // lueur de bord

  // Bandes de lumière qui filent vers l'avant plus vite que le joueur (uBand : leur avance, en m).
  float b = (fract((v - uBand) / 110.0) - 0.5) * 110.0;
  col += mix(cyan, magenta, vUv.x) * exp(-b * b / 6.0) * 0.55 * (0.4 + 0.6 * e) * lit;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

function _buildRibbon(path, w, mat, off = 0, dy = 0) {
  const N = path.pts.length;
  const pos = [], uvs = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const d = path.totalLen * i / N;
    const { pos: p, right } = path.getAt(d);
    const cx = p.x + right.x * off, cz = p.z + right.z * off;
    pos.push(cx + right.x * w / 2, p.y + dy, cz + right.z * w / 2,
             cx - right.x * w / 2, p.y + dy, cz - right.z * w / 2);
    const v = d / path.totalLen;
    uvs.push(0, v, 1, v);
    if (i > 0) { const a = (i - 1) * 2, b = i * 2; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv',       new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  return _track(new THREE.Mesh(geo, mat));
}

function _buildStartLine(path) {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 8;
  const ctx = cv.getContext('2d');
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) {
    ctx.fillStyle = (i + j) % 2 ? '#04030A' : '#E8F6FF';
    ctx.fillRect(i * 4, j * 4, 4, 4);
  }
  const tex = new THREE.CanvasTexture(cv); _texs.push(tex);
  const geo = new THREE.PlaneGeometry(ROAD_W7, 1.6); geo.rotateX(-Math.PI / 2);
  const m = _startLine = _track(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex })));
  const { pos, tan } = path.getAt(0);
  m.position.set(pos.x, pos.y + 0.05, pos.z);
  m.rotation.y = Math.atan2(tan.x, tan.z);
}

// Demi-anneaux enjambant la piste : défilent à ~1 par seconde à pleine vitesse.
function _buildGates(path) {
  const n = Math.floor(path.totalLen / GATE_GAP);
  const geo = new THREE.TorusGeometry(ROAD_W7 / 2 + 1.5, 0.14, 6, 40, Math.PI);
  _gateMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF });
  const im = _gateIM = _track(new THREE.InstancedMesh(geo, _gateMat, n));
  for (let i = 0; i < n; i++) {
    const { pos, tan } = path.getAt(i * GATE_GAP + 20);
    _dummy.position.set(pos.x, pos.y, pos.z);
    _dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);   // l'arc (plan XY) se met en travers du tracé
    _dummy.scale.setScalar(1); _dummy.updateMatrix();
    im.setMatrixAt(i, _dummy.matrix);
    _gateBase[i] = _dummy.matrix.clone();
    im.setColorAt(i, _col.setHex(i % 2 ? 0x22DDFF : 0xFF2FC8));
  }
}

// ── DÉCOR ────────────────────────────────────────────────────────────────────
function _minDistToTrack(path, x, z) {
  let min = Infinity;
  for (let i = 0; i < path.pts.length; i += 8) {
    const p = path.pts[i];
    min = Math.min(min, Math.hypot(x - p.x, z - p.z));
  }
  return min;
}

function _buildShards(path) {
  _shardMat = new THREE.MeshBasicMaterial({ color: 0x5A3FB0, wireframe: true, transparent: true, opacity: 0.55 });
  const im = _track(new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), _shardMat, SHARD_N));
  let n = 0, tries = 0;
  while (n < SHARD_N && tries++ < 4000) {
    const x = (Math.random() - 0.5) * 520, z = (Math.random() - 0.5) * 620;
    const s = 1.5 + Math.pow(Math.random(), 2.5) * 10;
    if (_minDistToTrack(path, x, z) < ROAD_W7 + s * 1.5) continue;
    _dummy.position.set(x, -25 + Math.random() * 60, z);
    _dummy.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    _dummy.scale.set(s, s * 1.8, s);
    _dummy.updateMatrix();
    im.setMatrixAt(n++, _dummy.matrix);
  }
  im.count = n;
}

// Étoiles + noyau filaire dans un groupe recentré sur le joueur : la caméra
// coupe à 250u, un décor fixe lointain serait tronqué ou défilerait. Pas de
// sphère pleine : en bord d'écran le grand angle l'étirait en œuf.
function _buildSky() {
  _sky = _track(new THREE.Group());
  const starPos = new Float32Array(2200 * 3);
  for (let i = 0; i < 2200; i++) {
    _dummy.position.randomDirection().multiplyScalar(SKY_R);
    _dummy.position.toArray(starPos, i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xDDE6FF, size: 1.6, sizeAttenuation: false, fog: false }));
  _sky.add(stars); _objs.push(stars);

  _core = new THREE.Group();
  _core.position.set(-60, 85, -150);
  for (const [r, d, c, o] of [[38, 1, 0xFF2FC8, 0.6], [24, 0, 0x22DDFF, 0.8]]) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, d),
      new THREE.MeshBasicMaterial({ color: c, wireframe: true, transparent: true, opacity: o, fog: false }));
    _core.add(m); _objs.push(m); _coreMats.push(m.material);
  }
  _sky.add(_core);
}

// beat : 0→1, pic sur chaque temps.
export function updateTrack7(dt, playerPos, beat) {
  if (_sky) _sky.position.set(playerPos.x, 0, playerPos.z);
  if (_core) { _core.rotation.y += dt * 0.12; _core.rotation.x += dt * 0.05; _core.scale.setScalar(1 + beat * 0.05); }
  if (_gateMat) _gateMat.color.setScalar(0.35 + beat * 0.65);
  for (const m of _edgeMats) m.uniforms.uOpacity.value = 0.55 + beat * 0.45;
  if (_roadMat) { _roadMat.uniforms.uBand.value += dt * _bandSpeed; _roadMat.uniforms.uBeat.value = beat; }
}

// Bords : mêmes masque et brouillard que la piste, additifs.
function _edgeMat(col, opacity) {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uColor: { value: new THREE.Color(col) }, uOpacity: { value: opacity }, uLen: { value: _totalLen } }]),
    vertexShader: ROAD_VERT, fragmentShader: EDGE_FRAG, fog: true, side: THREE.DoubleSide, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  Object.assign(m.uniforms, _mask);
  return m;
}

// Masque partagé par la piste et ses bords (rail) : objets uniformes communs, un seul endroit à écrire.
const _mask = { uPlayer: { value: 0 }, uLit: { value: 1e5 }, uSolid: { value: 1e5 } };
let _bandSpeed = 70, _gateLim = 1e5;

// Piste du rail (rail/decor.js) : dist = distance de la sonde sur le tracé, lit / solid = portée
// de l'allumage et de la piste devant elle, dens = finesse de la grille, bands = vitesse des bandes.
export function roadTrack7(dist, lit, solid, dens, bands) {
  if (!_roadMat) return;
  _mask.uPlayer.value = dist; _mask.uLit.value = lit; _mask.uSolid.value = solid;
  _roadMat.uniforms.uDens.value = dens;
  _bandSpeed = bands;
  // Arches et ligne de départ (maillages ordinaires) : les arches grandissent dans le fondu du masque.
  const lim = Math.min(lit, solid);
  if (lim >= 1e4 && _gateLim >= 1e4) return;
  _gateLim = lim;
  const k = at => {
    let d = ((at - dist) % _totalLen + _totalLen) % _totalLen;
    if (d > _totalLen / 2) d -= _totalLen;
    return _clamp01((lim - d) / 30) * _clamp01((d + Math.min(30, lim) + 10) / 10);
  };
  for (let i = 0; i < _gateIM.count; i++) {
    const s = k(i * GATE_GAP + 20);
    if (s >= 1) { _gateIM.setMatrixAt(i, _gateBase[i]); continue; }
    _gateIM.setMatrixAt(i, _m4.copy(_gateBase[i]).multiply(_sc.makeScale(s, s, s)));
  }
  _startLine.visible = k(0) > 0.5;
  _gateIM.instanceMatrix.needsUpdate = true;
}
const _m4 = new THREE.Matrix4(), _sc = new THREE.Matrix4();
const _clamp01 = x => Math.max(0, Math.min(1, x));
const _gateBase = [];

// Le rail montre le noyau du ciel lui-même : c'est son boss (rail/noyau.js).
export function hideCoreTrack7() { if (_core) _core.visible = false; }

// Palette du rail (rail/decor.js) : a, b, grid en couleurs linéaires.
export function paletteTrack7({ a, b, grid }) {
  if (!_roadMat) return;
  _roadMat.uniforms.uA.value.copy(a); _roadMat.uniforms.uB.value.copy(b); _roadMat.uniforms.uGrid.value.copy(grid);
  _edgeMats[0].uniforms.uColor.value.copy(a); _edgeMats[1].uniforms.uColor.value.copy(b);
  _glowMats[0].uniforms.uColor.value.copy(a); _glowMats[1].uniforms.uColor.value.copy(b);
  for (let i = 0; i < _gateIM.count; i++) _gateIM.setColorAt(i, i % 2 ? a : b);
  _gateIM.instanceColor.needsUpdate = true;
  _shardMat.color.copy(grid).multiplyScalar(0.3);
  _coreMats[0].color.copy(b); _coreMats[1].color.copy(a);
}

// ── INIT / DISPOSE ───────────────────────────────────────────────────────────
export function initTrack7() {
  if (_inScene) return;
  _objs.length = 0; _edgeMats = []; _glowMats = []; _coreMats = [];
  _mask.uPlayer.value = 0; _mask.uLit.value = _mask.uSolid.value = 1e5; _bandSpeed = 70; _gateLim = 1e5; _gateBase.length = 0;
  circuitPath7 = buildPath(buildSpacePts());
  _totalLen    = circuitPath7.totalLen;

  _roadMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uLen: { value: _totalLen }, uWidth: { value: ROAD_W7 }, uBand: { value: 0 }, uBeat: { value: 0 }, uDens: { value: 1 },
      // Linéaires : les teintes d'origine de la piste (le rail les change par section).
      uA: { value: new THREE.Color(0.13, 0.87, 1.0) }, uB: { value: new THREE.Color(1.0, 0.18, 0.78) },
      uGrid: { value: new THREE.Color(0.45, 0.32, 1.0) } }]),
    vertexShader: ROAD_VERT, fragmentShader: ROAD_FRAG, fog: true, side: THREE.DoubleSide,
  });
  Object.assign(_roadMat.uniforms, _mask);   // après merge, qui clone
  _buildRibbon(circuitPath7, ROAD_W7, _roadMat);
  for (const [col, off] of [[0x22EEFF, 1], [0xFF33CC, -1]]) {
    const mat = _edgeMat(col, 1);
    _edgeMats.push(mat);
    _buildRibbon(circuitPath7, 0.6, mat, off * (ROAD_W7 / 2 - 0.3), 0.03);
    // Lame de lumière sous le bord : de loin, la piste se lit comme un trait néon.
    const glow = _edgeMat(col, 0.07);
    _glowMats.push(glow);
    _buildRibbon(circuitPath7, 2.4, glow, off * (ROAD_W7 / 2 + 0.6), -0.4);
  }
  _buildStartLine(circuitPath7);
  _buildGates(circuitPath7);
  _buildShards(circuitPath7);
  _buildSky();
  _inScene = true;
}

export function disposeTrack7() {
  for (const o of _objs) {
    o.parent?.remove(o);
    o.geometry?.dispose();
    [].concat(o.material ?? []).forEach(m => m.dispose());
  }
  for (const t of _texs) t.dispose();
  _objs.length = 0; _texs.length = 0; _edgeMats = []; _glowMats = []; _coreMats = [];
  _sky = _core = _gateMat = _roadMat = _gateIM = _startLine = _shardMat = null;
  _inScene = false;
}
