// L'antenne : une station ronde en orbite au-dessus de la planète (planche du 27/12, « station jouet »,
// https://claude.ai/artifact/G8kWAzBrfvhDpPwAWEZ8Ys). Le ciel est dans antennaSky.js, la grande parabole
// et ses menus dans ../antenna.js, la Veillée (tower defense) dans minigames/veillee/.
import * as THREE from 'three';
import { scene, renderer, camera, occupiedPositions, terrainMesh_, _dummy, setGroupWireframe } from '../world.js';
import { makeAntenna, removeAntenna, animateAntenna, setAntennaWireframe as _wireAntenna, setAntennaAim, getDishQuaternion } from '../antenna.js';
import { getTransmissionCount, upgrades } from '../idle.js';
import { observatoryAim } from '../observatory.js';
import { addCircleCollider } from '../collision.js';
import { setPlayerFrozen, setCameraDirector, snapCameraRestPose, getCamPhi, setCamPhi } from '../player.js';
import { isLevelLoading } from '../levelManager.js';
import { isLite } from '../quality.js';
import { buildSky, disposeSky, updateSky, skyBody, glowTexture, planetsGroup, setHoleVisible, setStarTint, setFlatSky, setBodiesVisible } from './antennaSky.js';
import { RING_RADII, SPOKE_COUNT } from '../minigames/veillee/routes.js';
import { buildBoard, disposeBoard } from '../minigames/veillee/board.js';
import { buildEnemyPool, disposeEnemyPool } from '../minigames/veillee/enemies.js';
import { update as updateVeillee, exitVeillee } from '../minigames/veillee/index.js';

export function swapTrees() {}

export const atmosphere = { fogColor: 0x2A1A5C, fogNear: 160, fogFar: 600 };

export function heightFn() { return 0; }

// Le joueur apparaît toujours en (0,0) — l'antenne et sa plaza sont décalées
// pour ne pas s'ouvrir caméra-contre-structure au chargement du niveau.
const HUB = new THREE.Vector3(0, 0, -20);

// Monde restreint : la plateforme, centrée sur l'antenne. 29 = juste au-delà des portes de la Veillée.
export const bound       = 29;
export const boundCenter = { x: HUB.x, z: HUB.z };
export const boundShape  = 'circle';

const TAU = Math.PI * 2, EDGE = bound + 1, MINI_R = 28.9;
const spokeA = i => (i / SPOKE_COUNT) * TAU;
const PASTELS = [0xFFB199, 0xB9A6F5, 0x9FDCCB, 0xFFD98F, 0xA5C8FA];

const phong = (color, o = {}) => new THREE.MeshPhongMaterial({ color, shininess: 26, specular: 0x554466, ...o });
const lathe = (pts, n) => new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(p => new THREE.Vector2(...p))).getPoints(pts.length * 6), n);
function put(parent, geo, mat, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = shadow;
  parent.add(m);
  return m;
}

// ── SOL ET LIGNES ────────────────────────────────────────────────────────────
// La texture porte tout le dessin en clair ; la couleur du matériau la multiplie, ce qui laisse les zones
// de la Veillée teinter la pierre (setPlazaGroundColor).
export const PLAZA_SEAM_BASE   = 0x4FE0E8;
export const PLAZA_GROUND_BASE = 0xFFFFFF;

let _root = null, _station = null, _floor = null, _floorMat = null, _rimMat = null, _seamMat = null, _vortexMat = null;
let _minis = null, _shownTx = 0;

function _deckTexture() {
  const n = isLite() ? 1024 : 2048, c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d');
  x.translate(n / 2, n / 2); x.scale(n / 2 / EDGE, n / 2 / EDGE);
  const disc = (r, col) => { x.fillStyle = col; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.fill(); };
  const circ = (r, w, col) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke(); };
  const ray = (a, r0, r1) => { x.beginPath(); x.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); x.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); x.stroke(); };
  const [R0, R1, R2, R3, R4] = RING_RADII;
  [[EDGE, '#E4D3E6'], [R4, '#F6EBE2'], [R3, '#ECDCEA'], [R2, '#F8EEE2'], [R1, '#F3CFCB'], [R0, '#FFF4E6']].forEach(([r, col]) => disc(r, col));
  x.strokeStyle = '#CDB9DC'; x.lineWidth = .07;
  for (const [a, b, k] of [[R1, R2, 20], [R2, R3, 30], [R3, R4, 40], [R4, EDGE, 60]]) for (let i = 0; i < k; i++) ray(i / k * TAU, a, b);
  [13.25, 18.75, 24.75].forEach(r => circ(r, .07, '#CDB9DC'));
  for (let i = 0; i < SPOKE_COUNT; i++) [[18.75, 1.5], [24.75, 1.9]].forEach(([r, q], j) => {
    const a = spokeA(i + .5);
    x.fillStyle = '#' + new THREE.Color(PASTELS[(i + j * 2) % 5]).getHexString();
    x.beginPath(); x.arc(Math.cos(a) * r, Math.sin(a) * r, q, 0, TAU); x.fill();
    x.strokeStyle = '#FFF8EE'; x.lineWidth = .22; x.stroke();
  });
  RING_RADII.forEach(r => circ(r, 1, '#B9A4DC'));
  x.strokeStyle = '#B9A4DC'; x.lineWidth = 1;
  for (let i = 0; i < SPOKE_COUNT; i++) ray(spokeA(i), R0, R4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

function _buildDeck() {
  _floorMat = phong(PLAZA_GROUND_BASE, { map: _deckTexture(), shininess: 40 });
  const top = new THREE.CircleGeometry(EDGE, 96); top.rotateX(-Math.PI / 2);
  _floor = put(_root, top, _floorMat);
  _floor.castShadow = false;

  _seamMat = new THREE.MeshBasicMaterial({ color: PLAZA_SEAM_BASE });
  for (const r of RING_RADII) {
    const g = new THREE.RingGeometry(r - .08, r + .08, 96); g.rotateX(-Math.PI / 2);
    put(_root, g, _seamMat, false).position.y = .012;
  }
  const len = RING_RADII[4] - RING_RADII[0], mid = (RING_RADII[4] + RING_RADII[0]) / 2;
  const rays = new THREE.InstancedMesh(new THREE.BoxGeometry(len, .012, .16), _seamMat, SPOKE_COUNT);
  for (let i = 0; i < SPOKE_COUNT; i++) {
    const a = spokeA(i);
    _dummy.position.set(Math.cos(a) * mid, .008, Math.sin(a) * mid); _dummy.rotation.set(0, -a, 0); _dummy.scale.setScalar(1);
    _dummy.updateMatrix(); rays.setMatrixAt(i, _dummy.matrix);
  }
  rays.frustumCulled = false;
  _root.add(rays);
}

// ── COQUE, AILES, RAMBARDE ───────────────────────────────────────────────────
function _buildStation() {
  _station = new THREE.Group(); _root.add(_station);
  _rimMat = phong(0xFFF0E2, { side: THREE.DoubleSide });
  put(_station, lathe([[EDGE, 0], [EDGE + 1.1, .35], [EDGE + 1.9, -.4], [EDGE + 1.5, -1.6], [EDGE - .5, -2.2]], 96), _rimMat, false);
  put(_station, lathe([[EDGE - .6, -2], [24, -5], [14, -8.5], [8, -13], [5, -19], [0, -21]], 64), phong(0xB9A6E8, { side: THREE.DoubleSide }), false);
  const coral = phong(0xFF9A7A), belt = put(_station, new THREE.TorusGeometry(24.6, .7, 10, 80), coral, false);
  belt.rotation.x = Math.PI / 2; belt.position.y = -4.9;
  put(_station, new THREE.SphereGeometry(2.2, 24, 16), coral, false).position.y = -21;

  // Panneaux solaires, hors de la plateforme
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
  const x = cv.getContext('2d'); x.fillStyle = '#DFE6FF'; x.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#4D63D0' : '#5C74E2'; x.beginPath(); x.roundRect(i * 64 + 4, j * 64 + 4, 56, 56, 10); x.fill(); }
  const cells = new THREE.CanvasTexture(cv); cells.colorSpace = THREE.SRGBColorSpace; cells.anisotropy = 8;
  const pale = phong(0xDFE6FF), top = phong(0xFFFFFF, { map: cells, shininess: 90 }), mats = [pale, pale, top, pale, pale, pale];
  const arm = phong(0xFFF0E2), UP = new THREE.Vector3(0, 1, 0);
  for (const s of [-1, 1]) for (const z of [-15, -29]) {
    const a = new THREE.Vector3(s * 27, -2.4, z * .75), d = new THREE.Vector3(s * 41, 1, z).sub(a);
    const m = put(_station, new THREE.CapsuleGeometry(.42, d.length(), 4, 10), arm, false);
    m.position.copy(a).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(UP, d.normalize());
    const w = put(_station, new THREE.BoxGeometry(27, .35, 11), mats, false);
    w.position.set(s * 54, 1.6, z); w.rotation.set(.5, 0, s * .1);
  }

  const N = 160, beads = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), phong(0xFFFFFF), N), c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const a = i / N * TAU, big = i % 4 === 0;
    _dummy.position.set(Math.cos(a) * 31, .5, Math.sin(a) * 31); _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar(big ? .46 : .24);
    _dummy.updateMatrix(); beads.setMatrixAt(i, _dummy.matrix);
    beads.setColorAt(i, c.setHex(!big ? 0xFFF2E4 : i % 8 ? 0xFF9A7A : 0xB9A6F5));
  }
  beads.frustumCulled = false;
  _station.add(beads);
}

// ── LE RÉSEAU D'ÉCOUTE — dix petites paraboles, une par transmission envoyée ──
// Rentrée et penchée tant que le message n'est pas parti ; ensuite elle se dresse et suit la grande.
function _buildMinis() {
  const cup = []; for (let q = 0; q <= 14; q++) { const r = q / 14 * 1.5; cup.push(new THREE.Vector2(r, r * r / 4)); }
  const rim = new THREE.TorusGeometry(1.5, .1, 8, 28); rim.rotateX(Math.PI / 2); rim.translate(0, .56, 0);
  const orb = new THREE.SphereGeometry(.26, 14, 10); orb.translate(0, 1.2, 0);
  const cream = phong(0xFFF2E4), inst = (g, m) => {
    const o = new THREE.InstancedMesh(g, m, SPOKE_COUNT);
    o.castShadow = true; o.frustumCulled = false; _station.add(o); return o;
  };
  const foot = inst(lathe([[.95, 0], [.85, .3], [.3, .7], [.22, 2.4], [0, 2.5]], 20), cream);
  _minis = {
    mast: inst(new THREE.CapsuleGeometry(.16, 2.6, 4, 10), phong(0xB9A6E8)),
    heads: [inst(new THREE.LatheGeometry(cup, 28), phong(0xFFFFFF, { side: THREE.DoubleSide })), inst(rim, cream), inst(orb, new THREE.MeshBasicMaterial({ color: 0x9FF6FF }))],
    qs: Array.from({ length: SPOKE_COUNT }, () => new THREE.Quaternion()),
  };
  _minis.heads[2].castShadow = false;
  const c = new THREE.Color(), pos = [];
  for (let i = 0; i < SPOKE_COUNT; i++) {
    const a = spokeA(i), px = Math.cos(a) * MINI_R, pz = Math.sin(a) * MINI_R;
    _dummy.position.set(px, 0, pz); _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar(1);
    _dummy.updateMatrix(); foot.setMatrixAt(i, _dummy.matrix);
    _minis.heads[0].setColorAt(i, c.setHex(PASTELS[i % 5]));
    pos.push(px, 0, pz);
    addCircleCollider(HUB.x + px, HUB.z + pz, .8, 4, foot);
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  pg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(SPOKE_COUNT * 3), 3));
  _minis.halos = new THREE.Points(pg, new THREE.PointsMaterial({ size: 4.5, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  _minis.halos.frustumCulled = false;
  _station.add(_minis.halos);
}

const _qDish = new THREE.Quaternion(), _qRest = new THREE.Quaternion().setFromEuler(new THREE.Euler(2.7, 0, 0)), _tip = new THREE.Vector3();
function _updateMinis(dt) {
  _shownTx += (getTransmissionCount() - _shownTx) * (1 - Math.exp(-dt * 1.4));
  getDishQuaternion(_qDish);
  const { mast, heads, halos, qs } = _minis, p = halos.geometry.attributes.position, col = halos.geometry.attributes.color;
  for (let i = 0; i < SPOKE_COUNT; i++) {
    const on = THREE.MathUtils.clamp((_shownTx - i) * 1.2, 0, 1), a = spokeA(i), y = -2 + 2.6 * on;
    qs[i].slerpQuaternions(_qRest, _qDish, on);
    _dummy.position.set(Math.cos(a) * MINI_R, y + 1.5, Math.sin(a) * MINI_R); _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar(1);
    _dummy.updateMatrix(); mast.setMatrixAt(i, _dummy.matrix);
    _dummy.position.y = y + 3; _dummy.quaternion.copy(qs[i]); _dummy.scale.setScalar(.55 + .45 * on);
    _dummy.updateMatrix(); heads.forEach(h => h.setMatrixAt(i, _dummy.matrix));
    _tip.set(0, 1.2, 0).applyMatrix4(_dummy.matrix);
    p.setXYZ(i, _tip.x, _tip.y, _tip.z);
    const g = on * (.55 + .2 * Math.sin(_clock * 3 - i));
    col.setXYZ(i, .35 * g, .92 * g, g);
  }
  for (const m of [mast, ...heads]) m.instanceMatrix.needsUpdate = true;
  p.needsUpdate = col.needsUpdate = true;
}

// ── DÉCOR DES ZONES DE LA VEILLÉE (defs.js ZONES) ─────────────────────────────
// Teinte les lignes au sol : la progression d'une partie se lit là, sans rien ajouter au HUD.
export function setPlazaSeamColor(hex) { _seamMat?.color.setHex(hex); }
export function setPlazaGroundColor(hex) {
  if (!_floorMat) return;
  _floorMat.color.setHex(hex);
  _rimMat.color.setHex(0xFFF0E2).multiply(_floorMat.color);
}

// Sol « vertex » de la zone Éclipse — même spirale violette que l'item vortex (city.js/_makeVortexMaterial).
// Coordonnées MONDE, recentrées sur l'antenne : la plaza n'est pas à l'origine.
function _makeVortexMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCenter: { value: new THREE.Vector2(HUB.x, HUB.z) } },
    vertexShader: `
      varying vec2 vWorldXZ;
      void main() {
        vWorldXZ = (modelMatrix * vec4(position, 1.0)).xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vWorldXZ;
      uniform float uTime;
      uniform vec2 uCenter;
      void main() {
        vec2 p = vWorldXZ - uCenter;
        float r = length(p);
        float rings = smoothstep(0.1, 1.0, sin(r * 0.4 - atan(p.y, p.x) * 3.0 - uTime * 1.3));
        vec3 col = mix(vec3(0.07, 0.015, 0.16), vec3(0.58, 0.16, 0.90), rings);
        gl_FragColor = vec4(col * (1.0 - smoothstep(20.0, 140.0, r) * 0.35), 1.0);
      }`,
  });
}
export function setPlazaVortex(on) {
  if (!_floor || on === !!_vortexMat) return;
  if (on) _floor.material = _vortexMat = _makeVortexMaterial();
  else { _floor.material = _floorMat; _vortexMat.dispose(); _vortexMat = null; }
}
export const setStarsColor       = hex => setStarTint(hex);
export const setSkyOverride      = hex => setFlatSky(hex);
export const setPlanetsVisible   = v => setBodiesVisible(v);
export const setPlanetsWireframe = (on, hex) => setGroupWireframe(planetsGroup(), on, hex);
// L'Abîme de l'Observatoire (Parabole III) reste au ciel, quelle que soit la zone.
export const setBlackHoleVisible = v => setHoleVisible(v || upgrades.parabole >= 3);
export function setAntennaWireframe(on, hex) { _wireAntenna(on, hex); setGroupWireframe(_station, on, hex); }

// ── ARRIVÉE ──────────────────────────────────────────────────────────────────
// La station vue de loin, puis un seul mouvement en spirale jusqu'à la vue normale, derrière la sonde.
// En cylindriques autour de l'antenne : la trajectoire contourne la parabole au lieu de la traverser.
// Une touche ou un clic accélère, comme au plateau.
const INTRO_HOLD = 1, INTRO_DUR = 7.5, INTRO_FOV = 58, VIEW_FOV = 80; // 80 : la parabole entière à l'arrivée ; au-delà, les astres s'étirent en œufs
const I_FROM = { yaw: .85, r: 56, y: 33 }, I_LOOK = new THREE.Vector3(HUB.x, 2, HUB.z);
const VIEW_PHI = -.1; // vue rasante : sous l'angle habituel, la parabole sort du cadre par le haut
let _intro = null, _arrived = false, _savedFov = 75, _savedPhi = 0;
const _look = new THREE.Vector3();
function _hurry() { if (_intro && _intro.t > .4) _intro.fast = true; }
function _startIntro() {
  setCamPhi(VIEW_PHI);
  const rest = snapCameraRestPose(), dx = rest.pos.x - HUB.x, dz = rest.pos.z - HUB.z;
  _intro = { t: 0, rate: 1, fast: false, rest, to: { yaw: Math.atan2(dx, dz), r: Math.hypot(dx, dz), y: rest.pos.y } };
  setPlayerFrozen(true);
  window.addEventListener('keydown', _hurry);
  window.addEventListener('pointerdown', _hurry);
  setCameraDirector(dt => {
    _intro.rate += ((_intro.fast ? 3.5 : 1) - _intro.rate) * (1 - Math.exp(-dt * 5)); // pas d'à-coup quand on presse
    if (!isLevelLoading()) _intro.t += dt * _intro.rate;
    const k = THREE.MathUtils.clamp((_intro.t - INTRO_HOLD) / INTRO_DUR, 0, 1), e = .5 - .5 * Math.cos(Math.PI * k);
    const mix = (a, b) => a + (b - a) * e, to = _intro.to;
    const yaw = mix(I_FROM.yaw, to.yaw), r = mix(I_FROM.r, to.r);
    camera.position.set(HUB.x + Math.sin(yaw) * r, mix(I_FROM.y, to.y), HUB.z + Math.cos(yaw) * r);
    camera.lookAt(_look.lerpVectors(I_LOOK, _intro.rest.look, e));
    camera.fov = mix(INTRO_FOV, VIEW_FOV); camera.updateProjectionMatrix();
    if (k >= 1) _endIntro();
  });
}
function _endIntro() {
  if (!_intro) return;
  _intro = null;
  window.removeEventListener('keydown', _hurry);
  window.removeEventListener('pointerdown', _hurry);
  camera.fov = VIEW_FOV; camera.updateProjectionMatrix();
  setCameraDirector(null);
  setPlayerFrozen(false);
}

// ── CYCLE DU NIVEAU ──────────────────────────────────────────────────────────
let _origTerrainMat = null, _savedFar = 250, _clock = 0;

export function load(_scene) {
  _clock = 0; _arrived = false;
  _savedFov = camera.fov; _savedPhi = getCamPhi(); _savedFar = camera.far;
  camera.fov = VIEW_FOV;
  camera.far = 1700; // la planète, le soleil et les étoiles sont au-delà des 250 u habituels
  camera.updateProjectionMatrix();

  // Le terrain bosselé global n'a rien à faire ici
  _origTerrainMat = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });

  buildSky(HUB);
  setHoleVisible(upgrades.parabole >= 3);

  _root = new THREE.Group(); _root.position.copy(HUB);
  _buildDeck();
  _buildStation();
  _buildMinis();
  scene.add(_root);
  makeAntenna(HUB.x, HUB.z);
  _shownTx = getTransmissionCount();

  // Plateau du tower defense — nœuds de pose et pool d'ennemis (minigames/veillee/)
  buildBoard(HUB.x, HUB.z);
  buildEnemyPool();
}

export function unload(_scene) {
  _endIntro();
  // Filet de sécurité si on quitte le niveau (touches [ / ]) avec une partie en cours.
  exitVeillee();
  _wireAntenna(false); // ses matériaux survivent au niveau : une zone en fil de fer resterait au retour
  setPlazaVortex(false);

  camera.fov = _savedFov;
  camera.far = _savedFar;
  setCamPhi(_savedPhi);
  camera.updateProjectionMatrix();

  _root.traverse(o => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material ?? [])) { m.map?.dispose(); m.dispose(); }
    if (o.isInstancedMesh) o.dispose();
  });
  scene.remove(_root);
  _root = _station = _floor = _floorMat = _rimMat = _seamMat = _minis = null;

  disposeEnemyPool();
  disposeBoard();
  disposeSky();
  removeAntenna();

  terrainMesh_.material.dispose();
  terrainMesh_.material = _origTerrainMat;
  _origTerrainMat = null;
  occupiedPositions.length = 0;
}

export function animate(dt) {
  if (!_root) return;
  _clock += dt;
  if (!_arrived) { _arrived = true; _startIntro(); }
  updateSky(dt, _clock);
  const aim = observatoryAim();
  setAntennaAim(aim ? skyBody(aim.body) : null);
  animateAntenna(dt);
  _updateMinis(dt);
  if (_vortexMat) _vortexMat.uniforms.uTime.value = _clock;
  updateVeillee(dt);
}
