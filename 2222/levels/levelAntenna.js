// L'antenne : une station ronde en orbite au-dessus de la planète. Son dessin est dans antennaLook.js, le ciel dans
// antennaSky.js, la visée et les menus dans ../antenna.js, la Veillée (tower defense) dans minigames/veillee/.
import * as THREE from 'three';
import { scene, camera, occupiedPositions, terrainMesh_, _dummy, setGroupWireframe } from '../world.js';
import { makeAntenna, removeAntenna, animateAntenna, setAntennaAim, antennaDir } from '../antenna.js';
import { getTransmissionCount, upgrades } from '../idle.js';
import { observatoryAim } from '../observatory.js';
import { addCircleCollider } from '../collision.js';
import { getCamPhi, setCamPhi, getCamTheta, setCamDistOverride, setCamLift, getPlayer } from '../player.js';
import { buildLiquid, updateLiquid, disposeLiquid, setLiquidWire } from './antennaLook.js';
import { buildSky, disposeSky, updateSky, skyBody, skyNight, planetsGroup, setHoleVisible, setStarTint, setFlatSky, setBodiesVisible } from './antennaSky.js';
import { RING_RADII, SPOKE_COUNT } from '../minigames/veillee/routes.js';
import { buildBoard, disposeBoard } from '../minigames/veillee/board.js';
import { buildEnemyPool, disposeEnemyPool } from '../minigames/veillee/enemies.js';
import { update as updateVeillee, exitVeillee, isVeilleeMode, isVeilleeOverview } from '../minigames/veillee/index.js';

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
export const spawnPoint  = { x: 2.8, z: -1.6 }; // choisi en jeu (31/12)
export const spawnFacing = .53;

const TAU = Math.PI * 2, MINI_R = 28.9;
const spokeA = i => (i / SPOKE_COUNT) * TAU;
// ── SOL ET LIGNES ────────────────────────────────────────────────────────────
// Le sol est la mer d'antennaLook.js ; la couleur de sa matière la multiplie, ce qui laisse les zones de la
// Veillée la teinter (setPlazaGroundColor). Les tracés que suivent les ennemis ne se montrent que pendant une partie.
export const PLAZA_SEAM_BASE   = 0x4FE0E8;
export const PLAZA_GROUND_BASE = 0xFFFFFF;

let _root = null, _station = null, _floor = null, _floorMat = null, _rimMat = null, _seamMat = null, _seams = null, _vortexMat = null;
let _shownTx = 0;

function _buildDeck() {
  _station = new THREE.Group(); _seams = new THREE.Group(); _root.add(_station, _seams);
  const minis = Array.from({ length: SPOKE_COUNT }, (_, i) => ({ x: Math.cos(spokeA(i)) * MINI_R, z: Math.sin(spokeA(i)) * MINI_R }));
  ({ floor: _floor, floorMat: _floorMat, rimMat: _rimMat } = buildLiquid(_root, _station, minis));
  for (const m of minis) addCircleCollider(HUB.x + m.x, HUB.z + m.z, .8, 4, _station);

  _seamMat = new THREE.MeshBasicMaterial({ color: PLAZA_SEAM_BASE });
  for (const r of RING_RADII) {
    const g = new THREE.RingGeometry(r - .08, r + .08, 96); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, _seamMat); m.position.y = .012; _seams.add(m);
  }
  const len = RING_RADII[4] - RING_RADII[0], mid = (RING_RADII[4] + RING_RADII[0]) / 2;
  const rays = new THREE.InstancedMesh(new THREE.BoxGeometry(len, .012, .16), _seamMat, SPOKE_COUNT);
  for (let i = 0; i < SPOKE_COUNT; i++) {
    const a = spokeA(i);
    _dummy.position.set(Math.cos(a) * mid, .008, Math.sin(a) * mid); _dummy.rotation.set(0, -a, 0); _dummy.scale.setScalar(1);
    _dummy.updateMatrix(); rays.setMatrixAt(i, _dummy.matrix);
  }
  rays.frustumCulled = false;
  _seams.add(rays);
}

// ── DÉCOR DES ZONES DE LA VEILLÉE (defs.js ZONES) ─────────────────────────────
// Teinte les lignes au sol : la progression d'une partie se lit là, sans rien ajouter au HUD.
export function setPlazaSeamColor(hex) { _seamMat?.color.setHex(hex); }
export function setPlazaGroundColor(hex) {
  if (!_floorMat) return;
  _floorMat.color.setHex(hex);
  _rimMat.color.setHex(0xFFF0DC).multiply(_floorMat.color);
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
export function setAntennaWireframe(on, hex) { setGroupWireframe(_station, on, hex); setLiquidWire(on); }

// ── CAMÉRA ───────────────────────────────────────────────────────────────────
const VIEW_FOV = 66;
// Caméra lointaine et haute, regard au-dessus de la sonde : le sol, l'antenne entière et les astres dans la même image.
const VIEW_PHI = .28, VIEW_DIST = 20, VIEW_LIFT = 5, DISH_CLEAR = 10.5;
let _dist = VIEW_DIST;
// La caméra se rapproche quand l'antenne passerait entre elle et la sonde.
function _updateDist(dt) {
  const p = getPlayer().position, th = getCamTheta(), x = p.x - HUB.x, z = p.z - HUB.z, dx = Math.sin(th), dz = Math.cos(th);
  const t = -(x * dx + z * dz), d2 = x * x + z * z - t * t, R2 = DISH_CLEAR * DISH_CLEAR;
  const want = t > 0 && d2 < R2 ? THREE.MathUtils.clamp((t - Math.sqrt(R2 - d2)) / Math.cos(getCamPhi()), 6, VIEW_DIST) : VIEW_DIST;
  _dist += (want - _dist) * (1 - Math.exp(-dt * 3));
  if (!isVeilleeOverview()) setCamDistOverride(_dist);
  setCamLift(VIEW_LIFT * (_dist - 6) / (VIEW_DIST - 6));
}
let _savedFov = 75, _savedPhi = 0;

// ── CYCLE DU NIVEAU ──────────────────────────────────────────────────────────
let _origTerrainMat = null, _savedFar = 250, _clock = 0;

export function load(_scene) {
  _clock = 0;
  _savedFov = camera.fov; _savedPhi = getCamPhi(); _savedFar = camera.far;
  setCamPhi(VIEW_PHI);
  _dist = VIEW_DIST; setCamDistOverride(VIEW_DIST); setCamLift(VIEW_LIFT);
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
  scene.add(_root);
  makeAntenna(HUB.x, HUB.z);
  _shownTx = getTransmissionCount();

  // Plateau du tower defense — nœuds de pose et pool d'ennemis (minigames/veillee/)
  buildBoard(HUB.x, HUB.z);
  buildEnemyPool();
}

export function unload(_scene) {
  // Filet de sécurité si on quitte le niveau (touches [ / ]) avec une partie en cours.
  exitVeillee();
  setPlazaVortex(false);

  camera.fov = _savedFov;
  camera.far = _savedFar;
  setCamPhi(_savedPhi);
  setCamDistOverride(null); setCamLift(0);
  camera.updateProjectionMatrix();

  _root.traverse(o => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material ?? [])) { m.map?.dispose(); m.dispose(); }
    if (o.isInstancedMesh) o.dispose();
  });
  scene.remove(_root);
  _root = _station = _floor = _floorMat = _rimMat = _seamMat = _seams = null;
  disposeLiquid();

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
  _updateDist(dt);
  updateSky(dt, _clock);
  const aim = observatoryAim();
  setAntennaAim(aim ? skyBody(aim.body) : null);
  animateAntenna(dt);
  _shownTx += (getTransmissionCount() - _shownTx) * (1 - Math.exp(-dt * 1.4));
  _seams.visible = isVeilleeMode();
  updateLiquid(dt, { aim: antennaDir, tx: _shownTx + .02, calm: isVeilleeMode(), night: skyNight() });
  if (_vortexMat) _vortexMat.uniforms.uTime.value = _clock;
  updateVeillee(dt);
}
