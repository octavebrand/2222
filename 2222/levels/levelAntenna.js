import * as THREE from 'three';
import { scene, renderer, camera, rr, occupiedPositions, terrainMesh_, _dummy, setGroupWireframe } from '../world.js';
import { sun, ambLight, hemiLight, skyMat, sunDisc, sunHalo, clouds, starsMat } from '../sky.js';
import { makeAntenna, removeAntenna, animateAntenna, setAntennaWireframe, setAntennaAim } from '../antenna.js';
import { getTransmissionCount, upgrades } from '../idle.js';
import { observatoryAim } from '../observatory.js';
import { buildBoard, disposeBoard } from '../minigames/veillee/board.js';
import { buildEnemyPool, disposeEnemyPool } from '../minigames/veillee/enemies.js';
import { update as updateVeillee, exitVeillee } from '../minigames/veillee/index.js';

export function swapTrees() {}

export const atmosphere = {
  fogColor: 0x03040A,
  fogNear:  24,
  fogFar:   108,
};

export function heightFn() { return 0; }

// Le joueur apparaît toujours en (0,0) — l'antenne et sa plaza sont décalées
// pour ne pas s'ouvrir caméra-contre-structure au chargement du niveau.
const HUB_X = 0;
const HUB_Z = -20;

// Monde restreint — juste la taille de la plaza, pas la grande carte partagée.
// Centré sur le hub (pas sur le spawn) pour garder la mise en scène de l'antenne.
// 29 = juste au-delà de VIGIL_RADIUS (28, plus bas) : la limite physique et la
// limite visuelle du sol s'arrêtent au niveau des poteaux extérieurs de la Veillée.
export const bound       = 29;
export const boundCenter = { x: HUB_X, z: HUB_Z };
export const boundShape  = 'circle'; // la plateforme est ronde — clamp rond pour matcher

function disposeObject(obj) {
  if (obj.geometry) obj.geometry.dispose();
  if (obj.material) {
    if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
    else obj.material.dispose();
  }
}
function disposeGroup(obj) {
  obj.traverse(child => { if (child.isMesh) disposeObject(child); });
  scene.remove(obj);
}

// ── PLACE CENTRALE — anneaux de plaza autour de l'antenne ────────────────────
// Réseau d'écoute concentrique : chaque anneau evoke un cercle d'écoute plus large.
// Matériau partagé par toutes les lignes de la plaza — gardé accessible pour
// que la Veillée puisse les teinter acte par acte (cf setPlazaSeamColor).
let _seamMat   = null;
let _groundMat = null;
export const PLAZA_SEAM_BASE   = 0x55CCEE;
export const PLAZA_GROUND_BASE = 0x2E3A58;

// Teinte les lignes au sol. La Veillée s'en sert pour marquer la progression
// d'une partie sans rien ajouter au HUD. Aucune teinte d'ennemi ici : un
// Parasite sur une ligne rouge disparaîtrait.
export function setPlazaSeamColor(hex) {
  if (_seamMat) _seamMat.color.setHex(hex);
}

// Teinte la pierre elle-même — utilisé par les zones de la Veillée (une
// zone change le sol, pas seulement les lignes) : cf minigames/veillee/defs.js
// ZONES et index.js/enterVeillee. Retinte aussi la grande plateforme (_floor)
// : les anneaux de la plaza n'en couvrent qu'une fraction, la majorité de ce
// que le joueur voit comme « le sol » est cette plateforme-là.
export function setPlazaGroundColor(hex, sideHex = hex) {
  if (_groundMat)    _groundMat.color.setHex(hex);
  if (_floorTopMat)  _floorTopMat.color.setHex(hex);
  if (_floorSideMat) _floorSideMat.color.setHex(sideHex);
}

// Sol « vertex » de la zone Éclipse — même shader spirale violette que l'item
// du shop (upgrades.vortexFloor, cf city.js/_makeVortexMaterial), dupliqué
// ici plutôt que partagé : les deux niveaux n'ont aucune autre dépendance
// mutuelle et le shader tient en une poignée de lignes. Coordonnées MONDE
// (modelMatrix) : la spirale reste cohérente qu'on l'applique à un plan ou,
// ici, au dessus d'un cylindre.
// uCenter recentre la spirale sur le hub (HUB_X, HUB_Z) plutôt que l'origine
// monde (0,0) : contrairement à city.js, la plaza de la Veillée n'est
// pas posée à l'origine, donc sans ce décalage le cœur de la spirale tombait
// hors de la plateforme.
function _makeVortexMaterial() {
  const uniforms = { uTime: { value: 0 }, uCenter: { value: new THREE.Vector2(HUB_X, HUB_Z) } };
  _floorVortexTime = uniforms.uTime;
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec2 vWorldXZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldXZ = wp.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vWorldXZ;
      uniform float uTime;
      uniform vec2 uCenter;
      void main() {
        vec2 p = vWorldXZ - uCenter;
        float r = length(p);
        float a = atan(p.y, p.x);
        float spiral = sin(r * 0.4 - a * 3.0 - uTime * 1.3);
        float rings  = smoothstep(0.1, 1.0, spiral);
        vec3 base = vec3(0.07, 0.015, 0.16);
        vec3 glow = vec3(0.58, 0.16, 0.90);
        vec3 col  = mix(base, glow, rings);
        col *= 1.0 - smoothstep(20.0, 140.0, r) * 0.35;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

// N'affecte que le dessus de la grande plateforme (_floorTopMat, index 1 du
// matériau multiple du cylindre) — c'est elle qui domine visuellement ce que
// le joueur perçoit comme « le sol », les anneaux de la plaza n'en couvrant
// qu'une fraction (cf setPlazaGroundColor). _floorTopMat lui-même n'est
// jamais perdu : on le remet simplement en place quand on sort du mode.
export function setPlazaVortex(on) {
  if (!_floor || on === _floorIsVortex) return;
  _floorIsVortex = on;
  if (on) {
    _floorVortexMat = _makeVortexMaterial();
    _floor.material[1] = _floorVortexMat;
  } else {
    _floor.material[1] = _floorTopMat;
    if (_floorVortexMat) { _floorVortexMat.dispose(); _floorVortexMat = null; }
    _floorVortexTime = null;
  }
}

// Champ d'étoiles : teinté par zone (vert façon Matrice, orange façon Éclipse).
export function setStarsColor(hex) {
  if (_stars) _stars.material.color.setHex(hex);
}

// Dégradé du ciel : hex pour une teinte plate (Matrice, noir pur), null pour
// revenir au dégradé d'origine posé au chargement du niveau.
const SKY_TOP = 0x03040A, SKY_MID = 0x05081A, SKY_BOT = 0x0A0F1C;
export function setSkyOverride(hex) {
  const top = hex ?? SKY_TOP, mid = hex ?? SKY_MID, bot = hex ?? SKY_BOT;
  skyMat.uniforms.topColor.value.setHex(top);
  skyMat.uniforms.midColor.value.setHex(mid);
  skyMat.uniforms.botColor.value.setHex(bot);
}

// Les huit planètes orbitales, toutes ensemble — cachées en zone Matrice
// (ciel noir uni, cf defs.js ZONES), visibles ailleurs y compris en Éclipse,
// où elles cohabitent avec le trou noir (cf setBlackHoleVisible).
export function setPlanetsVisible(v) {
  _planets.forEach(p => { p.group.visible = v; });
}

// Wireframe teinté des planètes — même mécanique que l'antenne (cf
// antenna.js/setAntennaWireframe), zone Éclipse uniquement.
export function setPlanetsWireframe(on, hex) {
  _planets.forEach(p => setGroupWireframe(p.group, on, hex));
}

export function setBlackHoleVisible(v) {
  if (_blackHole) _blackHole.group.visible = v;
}

export { setAntennaWireframe };

function _buildPlaza(cx, cz) {
  const g       = new THREE.Group();
  const stone   = new THREE.MeshPhongMaterial({ color: PLAZA_GROUND_BASE, flatShading: true, shininess: 10, side: THREE.DoubleSide });
  const seam    = new THREE.MeshBasicMaterial({ color: PLAZA_SEAM_BASE, side: THREE.DoubleSide });
  _seamMat   = seam;
  _groundMat = stone;
  const RADII   = [[5.6, 5.9], [10.6, 10.9], [15.6, 15.9], [21.6, 21.9], [27.6, 27.9]];

  RADII.forEach(([rIn, rOut], i) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 64), stone);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.006;
    g.add(ring);
    const glow = new THREE.Mesh(new THREE.RingGeometry(rOut, rOut + 0.045, 64), seam);
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.01 + i * 0.001;
    g.add(glow);
  });

  // Câbles rayonnants — relient le mât jusqu'au cercle de la Veillée
  const SPOKES = 10;
  const OUTER  = RADII[RADII.length - 1][0];
  for (let i = 0; i < SPOKES; i++) {
    const a    = (i / SPOKES) * Math.PI * 2;
    const mid  = (6 + OUTER) / 2;
    const bar  = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, OUTER - 6), seam);
    bar.position.set(Math.cos(a) * mid, 0.014, Math.sin(a) * mid);
    bar.rotation.y = Math.PI / 2 - a;
    g.add(bar);
  }

  g.position.set(cx, 0, cz);
  scene.add(g);
  return g;
}

// ── LA VEILLÉE — dix stèles, une par transmission envoyée dans le vide ───────
// Chaque stèle correspond à un créneau de TRANSMISSIONS (idle.js/getTransmissionCount).
// Éteinte tant que le message n'a pas été envoyé, elle s'allume et le reste —
// la scène porte littéralement le poids des 23 années de la sonde.
const VIGIL_RADIUS = 28; // au pied des portes (routes.js GATE_RING)
const VIGIL_COUNT  = 10;

const LAMP_MAT = new THREE.MeshBasicMaterial({ color: 0xBFE8FF });

function _makeStela(bodyMat, dormantMat, lampColor) {
  const g = new THREE.Group();

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.34, 6, 4), bodyMat);
  body.position.y = 3;
  g.add(body);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.18, 4), bodyMat);
  base.position.y = 0.09;
  g.add(base);

  const core = new THREE.Mesh(new THREE.BoxGeometry(0.08, 5.2, 0.08), dormantMat);
  core.position.set(0, 2.9, -0.22);
  g.add(core);

  // Lampe en tête de poteau — allumée en permanence, indépendante de la Veillée,
  // pour éclairer l'antenne plutôt que de raconter la progression des transmissions.
  // Teinte propre uniquement sur les 2 qui portent une vraie lumière (contraste
  // chaud/froid) ; les 8 autres partagent le même bleu-cyan sobre, sans surcoût.
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), lampColor ? new THREE.MeshBasicMaterial({ color: lampColor }) : LAMP_MAT);
  lamp.position.y = 6.15;
  g.add(lamp);

  if (lampColor) {
    const light = new THREE.PointLight(lampColor, 2.2, 40);
    light.position.y = 6.15;
    g.add(light);
  }

  return { group: g, core };
}

function _buildVigil(cx, cz) {
  const bodyMat    = new THREE.MeshPhongMaterial({ color: 0x232B40, flatShading: true, shininess: 12 });
  const dormantMat = new THREE.MeshPhongMaterial({ color: 0x263248, emissive: 0x141C28, emissiveIntensity: 0.25, flatShading: true });
  const litMat     = new THREE.MeshPhongMaterial({ color: 0x1A2A33, emissive: 0x66E0FF, emissiveIntensity: 1.0, flatShading: true });

  const group = new THREE.Group();
  const cores = [];
  for (let i = 0; i < VIGIL_COUNT; i++) {
    const a = (i / VIGIL_COUNT) * Math.PI * 2;
    // 2 des 10 poteaux (opposés) portent une vraie lumière — assez pour éclairer
    // l'antenne des deux côtés sans multiplier les PointLights coûteux.
    // Teintes contrastées (ambre chaud / cyan froid) plutôt que deux fois la même.
    const lampColor = i === 0 ? 0xFFB870 : i === 5 ? 0x99DDFF : null;
    const { group: stela, core } = _makeStela(bodyMat, dormantMat, lampColor);
    stela.position.set(Math.cos(a) * VIGIL_RADIUS, 0, Math.sin(a) * VIGIL_RADIUS);
    stela.lookAt(0, 0, 0);
    group.add(stela);
    cores.push(core);
  }
  group.position.set(cx, 0, cz);
  scene.add(group);

  return { group, cores, dormantMat, litMat };
}

function _updateVigil(vigil) {
  if (!vigil) return;
  const tc = getTransmissionCount();
  vigil.cores.forEach((core, i) => { core.material = i < tc ? vigil.litMat : vigil.dormantMat; });
}

// ── PLANÈTES — même ciel que space, en orbite autour de l'antenne ───────────
// Recopié depuis levels/space.js (makePlanet/orbitPos/makeBandTexture) plutôt
// qu'importé : space garde ces objets dans ses propres tableaux privés de
// tracking/dispose, donc les appeler depuis ici les ferait fuir de sa mémoire
// à chaque fois que space se recharge. Un état local et autonome évite ça.
function _orbitPos(angle, r, tilt, axisAngle) {
  const xi = r * Math.cos(angle);
  const yi = r * Math.sin(angle) * Math.sin(tilt);
  const zi = r * Math.sin(angle) * Math.cos(tilt);
  const cax = Math.cos(axisAngle), sax = Math.sin(axisAngle);
  return { x: xi * cax + zi * sax, y: yi, z: -xi * sax + zi * cax };
}

function _makeBandTexture(bands) {
  const W = 512, H2 = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H2;
  const ctx = canvas.getContext('2d');
  let y = 0;
  for (const { hex, frac } of bands) {
    const r = (hex >> 16) & 0xFF, g = (hex >> 8) & 0xFF, b = hex & 0xFF;
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    const bh = Math.round(frac * H2);
    ctx.fillRect(0, Math.round(y), W, bh + 1);
    y += frac * H2;
  }
  return new THREE.CanvasTexture(canvas);
}

// Sphères unitaires partagées par les 8 planètes — chacune n'a qu'un rayon différent
// (mis à l'échelle via .scale), au lieu de 8 géométries haute résolution distinctes.
// Vu la distance d'orbite (140-260u), le detail 48×32 d'origine (space) était invisible ici.
function _makePlanet(cx, cz, sphereGeo, glowGeo,
                      { radius, color, emissive = 0x000000, atmColor, bands,
                        ringColor, ringTilt = 0.38,
                        orbitRadius, orbitTilt, orbitSpeed, orbitPhase, axisAngle }) {
  const g   = new THREE.Group();
  const map = bands ? _makeBandTexture(bands) : null;

  const sphereMat = new THREE.MeshPhongMaterial({
    color: map ? 0xFFFFFF : color, emissive, emissiveIntensity: 0.1, shininess: 14, map,
  });
  sphereMat.fog = false;
  const sphere = new THREE.Mesh(sphereGeo, sphereMat);
  sphere.scale.setScalar(radius);
  g.add(sphere);

  const glowMat = new THREE.MeshBasicMaterial({
    color: atmColor ?? color, transparent: true, opacity: 0.25,
    side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  glowMat.fog = false;
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.scale.setScalar(radius);
  g.add(glow);

  if (ringColor) {
    const ringMat = new THREE.MeshBasicMaterial({
      color: ringColor, transparent: true, opacity: 0.5,
      side: THREE.DoubleSide, depthWrite: false,
    });
    ringMat.fog = false;
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 1.45, radius * 2.2, 80), ringMat);
    ring.rotation.x = ringTilt;
    g.add(ring);
  }

  scene.add(g);
  return { group: g, sphere, map, cx, cz, orbitRadius, orbitTilt, orbitSpeed, orbitPhase, axisAngle };
}

const PLANET_CONFIGS = [
  { radius: 48, color: 0x4466BB, emissive: 0x112244, atmColor: 0x5588FF,
    bands: [
      { hex: 0x334488, frac: 0.07 }, { hex: 0x6677CC, frac: 0.11 },
      { hex: 0x445599, frac: 0.14 }, { hex: 0x7788DD, frac: 0.08 },
      { hex: 0x334488, frac: 0.13 }, { hex: 0x5566BB, frac: 0.10 },
      { hex: 0x3355AA, frac: 0.16 }, { hex: 0x6688CC, frac: 0.09 },
      { hex: 0x445599, frac: 0.12 },
    ],
    ringColor: 0x6699CC, ringTilt: 0.42,
    orbitRadius: 210, orbitTilt: 0.28, orbitSpeed: 0.008, orbitPhase: 0.1, axisAngle: 0 },
  { radius: 32, color: 0xBB5522, emissive: 0x551100, atmColor: 0xFF7744,
    orbitRadius: 175, orbitTilt: 0.22, orbitSpeed: 0.014, orbitPhase: 0.3, axisAngle: Math.PI * 0.75 },
  { radius: 56, color: 0x66BBCC, emissive: 0x1a4455, atmColor: 0x88EEFF,
    bands: [
      { hex: 0x66BBCC, frac: 0.18 }, { hex: 0x88CCDD, frac: 0.22 },
      { hex: 0x55AABB, frac: 0.15 }, { hex: 0xAADDEE, frac: 0.20 },
      { hex: 0x77BBCC, frac: 0.25 },
    ],
    ringColor: 0x99CCDD, ringTilt: -0.52,
    orbitRadius: 235, orbitTilt: 0.25, orbitSpeed: 0.006, orbitPhase: 0.05, axisAngle: Math.PI * 1.4 },
  { radius: 20, color: 0xCCAA44, emissive: 0x554400, atmColor: 0xFFDD88,
    orbitRadius: 155, orbitTilt: 0.18, orbitSpeed: 0.022, orbitPhase: 0.5, axisAngle: Math.PI * 0.35 },
  { radius: 26, color: 0xAA66FF, emissive: 0x441188, atmColor: 0xCC88FF,
    ringColor: 0x9955DD, ringTilt: 0.55,
    orbitRadius: 195, orbitTilt: 0.38, orbitSpeed: 0.009, orbitPhase: 0.72, axisAngle: Math.PI * 0.55 },
  { radius: 14, color: 0xDDEEFF, emissive: 0x1A2A44, atmColor: 0xEEF8FF,
    orbitRadius: 140, orbitTilt: 0.06, orbitSpeed: 0.031, orbitPhase: 0.18, axisAngle: Math.PI * 1.2 },
  { radius: 42, color: 0x44AA66, emissive: 0x115533, atmColor: 0x66FFAA,
    bands: [
      { hex: 0x44AA66, frac: 0.20 }, { hex: 0x55BB77, frac: 0.25 },
      { hex: 0x338855, frac: 0.18 }, { hex: 0x66CC88, frac: 0.22 },
      { hex: 0x44AA66, frac: 0.15 },
    ],
    orbitRadius: 262, orbitTilt: 0.12, orbitSpeed: 0.0035, orbitPhase: 0.44, axisAngle: Math.PI * 0.88 },
  { radius: 10, color: 0xFF8855, emissive: 0x441100, atmColor: 0xFFAA66,
    orbitRadius: 168, orbitTilt: 0.52, orbitSpeed: 0.019, orbitPhase: 0.91, axisAngle: Math.PI * 1.65 },
];

function _buildPlanets(cx, cz) {
  const sphereGeo = new THREE.SphereGeometry(1, 20, 14);
  const glowGeo   = new THREE.SphereGeometry(1.12, 10, 7);
  return PLANET_CONFIGS.map(cfg => _makePlanet(cx, cz, sphereGeo, glowGeo, cfg));
}

// Trou noir de la zone Éclipse (cf defs.js/ZONES) : réutilise _makePlanet
// (sphère + halo + anneau) plutôt qu'un shader dédié — une sphère noire avec
// un anneau lumineux suffit à se lire comme un trou noir à cette distance.
// Caché par défaut (setBlackHoleVisible), en dehors du tableau _planets pour
// que « cacher les planètes » et « montrer le trou noir » restent indépendants.
function _buildBlackHole(cx, cz) {
  const sphereGeo = new THREE.SphereGeometry(1, 24, 16);
  const glowGeo   = new THREE.SphereGeometry(1.15, 12, 8);
  return _makePlanet(cx, cz, sphereGeo, glowGeo, {
    radius: 70, color: 0x000000, emissive: 0x000000, atmColor: 0x552200,
    ringColor: 0xFFB366, ringTilt: 0.5,
    orbitRadius: 230, orbitTilt: 0.3, orbitSpeed: 0.004, orbitPhase: 0, axisAngle: 0.5,
  });
}

function _updatePlanets(planets, dt, now) {
  for (const p of planets) {
    const angle = now * p.orbitSpeed + p.orbitPhase;
    const pos   = _orbitPos(angle, p.orbitRadius, p.orbitTilt, p.axisAngle);
    p.group.position.set(p.cx + pos.x, pos.y, p.cz + pos.z);
    p.sphere.rotation.y += dt * 0.04;
  }
}

// ── DÉBRIS FLOTTANTS ──────────────────────────────────────────────────────────
function _buildDebris() {
  const COUNT = 46;
  const geo   = new THREE.IcosahedronGeometry(1, 0);
  const mat   = new THREE.MeshPhongMaterial({ color: 0x232A38, emissive: 0x0E2A3A, emissiveIntensity: 0.35, flatShading: true });
  const mesh  = new THREE.InstancedMesh(geo, mat, COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const data = [];
  for (let i = 0; i < COUNT; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = rr(9, 64);
    data.push({
      x: Math.cos(a) * r, z: Math.sin(a) * r,
      baseY: rr(3, 20), amp: rr(0.6, 1.8), speed: rr(0.15, 0.4), phase: Math.random() * Math.PI * 2,
      scale: rr(0.25, 0.85), rotSpeed: rr(-0.4, 0.4),
      rx: Math.random() * Math.PI, ry: Math.random() * Math.PI, rz: Math.random() * Math.PI,
    });
  }
  scene.add(mesh);
  return { mesh, data };
}

let _floor          = null;
let _floorTopMat    = null;
let _floorSideMat   = null;
let _floorVortexMat  = null;
let _floorVortexTime = null;
let _floorIsVortex   = false;
let _stars          = null;
let _plaza          = null;
let _vigil          = null;
let _planets        = [];
let _blackHole      = null; // remplace les planètes en zone Éclipse (cf setBlackHoleVisible)
let _debris         = null;
let _moon           = null;
let _moonHalo       = null;
let _origTerrainMat = null;
let _savedFov        = 75;
let _clock          = 0;

export function load(_scene) {
  // FOV élargi — la tour et la parabole sont hautes, la caméra orbite près
  // (petit bound) : un FOV large permet de voir l'antenne en entier sans reculer.
  // Même pattern de sauvegarde/restauration que minigames/runner/camera.js.
  _savedFov = camera.fov;
  camera.fov = 105;
  camera.updateProjectionMatrix();

  // La sonde gèle le cycle jour/nuit (voir main.js) : on fige nous-mêmes une
  // ambiance nocturne cohérente plutôt que d'hériter de l'éclairage du niveau précédent.
  sun.color.setHex(0x88AAEE);
  sun.intensity = 0.75;
  sun.position.set(-45, 50, 55);
  ambLight.color.setHex(0x4A5E88);
  ambLight.intensity = 1.5;
  hemiLight.color.setHex(0x6A8AC0);
  hemiLight.groundColor.setHex(0x1E2638);
  hemiLight.intensity = 0.75;
  skyMat.uniforms.topColor.value.setHex(0x03040A);
  skyMat.uniforms.midColor.value.setHex(0x05081A);
  skyMat.uniforms.botColor.value.setHex(0x0A0F1C);
  sunDisc.visible = false;
  sunHalo.visible = false;
  clouds.forEach(c => { c.visible = false; });
  starsMat.opacity = 0.85;
  renderer.setClearColor(0x03040A, 1);

  // Le terrain bosselé global n'a rien à faire ici — sol plat de la sonde
  _origTerrainMat = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });

  // Plateforme ronde — sa taille suit exactement la limite jouable (`bound`).
  // Au-delà : rien, le vide de l'espace — on est censé sentir qu'on flotte dessus.
  const FLOOR_R  = bound + 1;
  const floorGeo = new THREE.CylinderGeometry(FLOOR_R, FLOOR_R, 0.4, 64);
  const topMat  = new THREE.MeshPhongMaterial({ color: 0x2A3550, emissive: 0x0A0F1A, shininess: 25 });
  const sideMat = new THREE.MeshPhongMaterial({ color: 0x1A2130, flatShading: true });
  _floor = new THREE.Mesh(floorGeo, [sideMat, topMat, sideMat]); // [flanc, dessus, dessous]
  _floor.position.set(HUB_X, -0.2, HUB_Z);
  _floor.receiveShadow = true;
  scene.add(_floor);
  _floorTopMat  = topMat;
  _floorSideMat = sideMat;

  // Champ d'étoiles — points statiques autour du niveau, non affectés par le brouillard
  const starCount = 700;
  const starGeo   = new THREE.BufferGeometry();
  const positions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi   = Math.acos(2 * Math.random() - 1);
    const r     = 80 + Math.random() * 40;
    positions[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) * 0.6 + 8;
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const starsMat2 = new THREE.PointsMaterial({ color: 0xCCDDFF, size: 0.28, sizeAttenuation: true, fog: false });
  _stars = new THREE.Points(starGeo, starsMat2);
  scene.add(_stars);

  // Lune lointaine — visible au-dessus de l'horizon, insensible au brouillard
  const moonGeo = new THREE.IcosahedronGeometry(11, 3);
  const mPos    = moonGeo.attributes.position;
  const mCols   = new Float32Array(mPos.count * 3);
  for (let i = 0; i < mPos.count; i++) {
    const t = (mPos.getX(i) / 11 + 1) * 0.5; // phase gauche→droite
    const shade = 0.35 + t * 0.45 + (Math.random() - 0.5) * 0.05;
    mCols[i * 3] = mCols[i * 3 + 1] = mCols[i * 3 + 2] = shade;
    mCols[i * 3 + 2] += 0.05;
  }
  moonGeo.setAttribute('color', new THREE.BufferAttribute(mCols, 3));
  _moon = new THREE.Mesh(moonGeo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  _moon.position.set(100, 78, -130);
  scene.add(_moon);

  _moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    color: 0x88AAFF, transparent: true, opacity: 0.16, fog: false,
  }));
  _moonHalo.scale.set(34, 34, 1);
  _moonHalo.position.copy(_moon.position);
  scene.add(_moonHalo);

  // Planètes — même ciel que space, en orbite autour du hub
  _planets = _buildPlanets(HUB_X, HUB_Z);
  _blackHole = _buildBlackHole(HUB_X, HUB_Z);
  // Affiché en zone Éclipse de la Veillée, et pour de bon avec la Parabole III : l'Abîme de l'Observatoire.
  _blackHole.group.visible = upgrades.parabole >= 3;

  // Plaza centrale
  _plaza = _buildPlaza(HUB_X, HUB_Z);

  // L'antenne — décalée du point de spawn, en pleine vue de la caméra par défaut
  makeAntenna(HUB_X, HUB_Z);

  // La Veillée — dix stèles, une par transmission envoyée
  _vigil = _buildVigil(HUB_X, HUB_Z);
  _updateVigil(_vigil);

  // Plateau du tower defense — nœuds de pose et pool d'ennemis (minigames/veillee/)
  buildBoard(HUB_X, HUB_Z);
  buildEnemyPool();

  // Débris en suspension
  const { mesh, data } = _buildDebris();
  _debris = { mesh, data };

  _clock = 0;
}

export function unload(_scene) {
  // Filet de sécurité si on quitte le niveau (ex. touches [ / ]) avec une
  // partie en cours — sinon la HUD et les timers de vague fuiraient sur le
  // niveau suivant.
  exitVeillee();

  camera.fov = _savedFov;
  camera.updateProjectionMatrix();

  scene.remove(_floor);
  _floor.geometry.dispose();
  _floorTopMat.dispose();
  _floorSideMat.dispose();
  if (_floorVortexMat) { _floorVortexMat.dispose(); _floorVortexMat = null; }
  _floor = null; _floorTopMat = null; _floorSideMat = null;
  _floorIsVortex = false; _floorVortexTime = null;

  scene.remove(_stars);
  _stars.geometry.dispose();
  _stars.material.dispose();
  _stars = null;

  scene.remove(_moon);
  _moon.geometry.dispose();
  _moon.material.dispose();
  _moon = null;

  scene.remove(_moonHalo);
  _moonHalo.material.dispose();
  _moonHalo = null;

  _planets.forEach(p => { disposeGroup(p.group); if (p.map) p.map.dispose(); });
  _planets.length = 0;

  if (_blackHole) { disposeGroup(_blackHole.group); _blackHole = null; }

  if (_plaza) { disposeGroup(_plaza); _plaza = null; _seamMat = null; _groundMat = null; }

  if (_vigil) { disposeGroup(_vigil.group); _vigil = null; }

  disposeEnemyPool();
  disposeBoard();

  if (_debris) { disposeGroup(_debris.mesh); _debris = null; }

  if (_origTerrainMat) {
    terrainMesh_.material.dispose();
    terrainMesh_.material = _origTerrainMat;
    _origTerrainMat = null;
  }

  sunDisc.visible = true;
  sunHalo.visible = true;
  clouds.forEach(c => { c.visible = true; });

  occupiedPositions.length = 0;

  removeAntenna();
}

// Astre visé par l'Observatoire (observatory.js SOURCES.body).
function _skyBody(body) {
  if (body === 'moon') return _moon?.position;
  if (body === 'hole') return _blackHole?.group.position;
  return _planets[body]?.group.position;
}

export function animate(dt) {
  _clock += dt;
  const aim = observatoryAim();
  setAntennaAim(aim ? _skyBody(aim.body) ?? null : null);
  animateAntenna(dt);

  if (_vigil) {
    _updateVigil(_vigil);
    _vigil.litMat.emissiveIntensity = 1.0 + Math.sin(_clock * 1.1) * 0.22;
  }

  _updatePlanets(_planets, dt, _clock);
  if (_blackHole) _updatePlanets([_blackHole], dt, _clock); // orbite même caché, prêt dès qu'affiché

  if (_floorIsVortex && _floorVortexTime) _floorVortexTime.value = _clock;

  updateVeillee(dt);

  if (_debris) {
    const { mesh, data } = _debris;
    for (let i = 0; i < data.length; i++) {
      const d = data[i];
      d.ry += d.rotSpeed * dt;
      _dummy.position.set(d.x, d.baseY + Math.sin(_clock * d.speed + d.phase) * d.amp, d.z);
      _dummy.rotation.set(d.rx, d.ry, d.rz);
      _dummy.scale.setScalar(d.scale);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  if (_moonHalo) _moonHalo.material.opacity = 0.14 + Math.sin(_clock * 0.15) * 0.03;
}
