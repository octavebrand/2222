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

const ROAD_FRAG = `
uniform float uLen, uWidth, uTime, uBeat;
varying vec2 vUv;
#include <fog_pars_fragment>

// Lignes périodiques (période S, demi-largeur w, en mètres).
float grid(float x, float S, float w) {
  float p  = abs((fract(x / S + 0.5) - 0.5) * S);
  float aa = fwidth(x);
  return (1.0 - smoothstep(w, w + aa * 1.2, p)) * clamp(1.0 - aa * 6.0 / S, 0.0, 1.0);
}

void main() {
  float u = (vUv.x - 0.5) * uWidth;   // mètres depuis l'axe
  float v = vUv.y * uLen;             // mètres le long du tracé
  float e = abs(u) / (uWidth * 0.5);  // 0 à l'axe, 1 au bord
  vec3 magenta = vec3(1.0, 0.18, 0.78), cyan = vec3(0.13, 0.87, 1.0), violet = vec3(0.45, 0.32, 1.0);
  // uv.x = 0 est le côté +right du ruban, celui du bord cyan.
  vec3 side = u < 0.0 ? cyan : magenta;

  // Valeurs linéaires : la conversion sRGB éclaircit fort les sombres, 0.03 sortait violet moyen.
  vec3 col = mix(vec3(0.0015, 0.0010, 0.0050), vec3(0.0060, 0.0020, 0.0160), e * e);

  float pulse = 0.75 + 0.5 * uBeat;
  col += violet * grid(u, 3.0, 0.025) * 0.22 * pulse;              // panneaux en long
  col += violet * grid(v, 6.0, 0.03)  * 0.18 * pulse;              // panneaux en travers
  col += cyan   * grid(v, 24.0, 0.06) * 0.45 * pulse;              // repère tous les 24 m
  float dash = step(fract(v / 8.0), 0.5);
  col += vec3(0.85, 0.95, 1.0) * grid(u, 1e4, 0.07) * dash * 0.7;  // axe en pointillés
  col += side * grid(abs(u) - (uWidth * 0.5 - 1.3), 1e4, 0.05) * 0.8;  // filet intérieur du bord
  col += side * pow(e, 7.0) * 0.10;                                // lueur de bord

  // Bandes de lumière qui filent vers l'avant plus vite que le joueur.
  float b = (fract((v - uTime * 70.0) / 110.0) - 0.5) * 110.0;
  col += mix(cyan, magenta, vUv.x) * exp(-b * b / 6.0) * 0.55 * (0.4 + 0.6 * e);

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
  const m = _track(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex })));
  const { pos, tan } = path.getAt(0);
  m.position.set(pos.x, pos.y + 0.05, pos.z);
  m.rotation.y = Math.atan2(tan.x, tan.z);
}

// Demi-anneaux enjambant la piste : défilent à ~1 par seconde à pleine vitesse.
function _buildGates(path) {
  const n = Math.floor(path.totalLen / GATE_GAP);
  const geo = new THREE.TorusGeometry(ROAD_W7 / 2 + 1.5, 0.14, 6, 40, Math.PI);
  _gateMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF });
  const im = _track(new THREE.InstancedMesh(geo, _gateMat, n));
  for (let i = 0; i < n; i++) {
    const { pos, tan } = path.getAt(i * GATE_GAP + 20);
    _dummy.position.set(pos.x, pos.y, pos.z);
    _dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);   // l'arc (plan XY) se met en travers du tracé
    _dummy.scale.setScalar(1); _dummy.updateMatrix();
    im.setMatrixAt(i, _dummy.matrix);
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
  const im = _track(new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial({ color: 0x5A3FB0, wireframe: true, transparent: true, opacity: 0.55 }), SHARD_N));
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
    _core.add(m); _objs.push(m);
  }
  _sky.add(_core);
}

// beat : 0→1, pic sur chaque temps.
export function updateTrack7(dt, playerPos, beat) {
  if (_sky) _sky.position.set(playerPos.x, 0, playerPos.z);
  if (_core) { _core.rotation.y += dt * 0.12; _core.rotation.x += dt * 0.05; _core.scale.setScalar(1 + beat * 0.05); }
  if (_gateMat) _gateMat.color.setScalar(0.35 + beat * 0.65);
  for (const m of _edgeMats) m.opacity = 0.55 + beat * 0.45;
  if (_roadMat) { _roadMat.uniforms.uTime.value += dt; _roadMat.uniforms.uBeat.value = beat; }
}

// ── INIT / DISPOSE ───────────────────────────────────────────────────────────
export function initTrack7() {
  if (_inScene) return;
  _objs.length = 0; _edgeMats = [];
  circuitPath7 = buildPath(buildSpacePts());
  _totalLen    = circuitPath7.totalLen;

  _roadMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uLen: { value: _totalLen }, uWidth: { value: ROAD_W7 }, uTime: { value: 0 }, uBeat: { value: 0 } }]),
    vertexShader: ROAD_VERT, fragmentShader: ROAD_FRAG, fog: true, side: THREE.DoubleSide,
  });
  _buildRibbon(circuitPath7, ROAD_W7, _roadMat);
  for (const [col, off] of [[0x22EEFF, 1], [0xFF33CC, -1]]) {
    const mat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false });
    _edgeMats.push(mat);
    _buildRibbon(circuitPath7, 0.6, mat, off * (ROAD_W7 / 2 - 0.3), 0.03);
    // Lame de lumière sous le bord : de loin, la piste se lit comme un trait néon.
    _buildRibbon(circuitPath7, 2.4, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.07,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }), off * (ROAD_W7 / 2 + 0.6), -0.4);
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
  _objs.length = 0; _texs.length = 0; _edgeMats = [];
  _sky = _core = _gateMat = _roadMat = null;
  _inScene = false;
}
