import * as THREE from 'three';
import { scene, renderer, camera, rr, occupiedPositions, terrainMesh_, _dummy } from '../world.js';
import { sun, ambLight, hemiLight, skyMat, sunDisc, sunHalo, clouds, starsMat } from '../sky.js';
import { makeAntenna, removeAntenna, animateAntenna, setAntennaVisible } from '../antenna.js';
import { getTransmissionCount, isObservatoryOpen, setObservatoryOpen } from '../idle.js';
import { resetObservatoryCamera } from '../player.js';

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
// 23 = juste au-delà de VIGIL_RADIUS (22, plus bas) : la limite physique et la
// limite visuelle du sol s'arrêtent au niveau des poteaux extérieurs de la Veillée.
export const bound       = 23;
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
function _buildPlaza(cx, cz) {
  const g       = new THREE.Group();
  const stone   = new THREE.MeshPhongMaterial({ color: 0x2E3A58, flatShading: true, shininess: 10, side: THREE.DoubleSide });
  const seam    = new THREE.MeshBasicMaterial({ color: 0x55CCEE, side: THREE.DoubleSide });
  const RADII   = [[5.6, 5.9], [10.6, 10.9], [15.6, 15.9], [21.6, 21.9]];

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
    const bar  = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.012, OUTER - 6), seam);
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
const VIGIL_RADIUS = 22;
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

// ── PLANÈTES — même ciel que level2, en orbite autour de l'antenne ───────────
// Recopié depuis levels/level2.js (makePlanet/orbitPos/makeBandTexture) plutôt
// qu'importé : level2 garde ces objets dans ses propres tableaux privés de
// tracking/dispose, donc les appeler depuis ici les ferait fuir de sa mémoire
// à chaque fois que level2 se recharge. Un état local et autonome évite ça.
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
// Vu la distance d'orbite (140-260u), le detail 48×32 d'origine (level2) était invisible ici.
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

function _updatePlanets(planets, dt, now) {
  for (const p of planets) {
    const angle = now * p.orbitSpeed + p.orbitPhase;
    const pos   = _orbitPos(angle, p.orbitRadius, p.orbitTilt, p.axisAngle);
    p.group.position.set(p.cx + pos.x, pos.y, p.cz + pos.z);
    p.sphere.rotation.y += dt * 0.04;
  }
}

// ── OBSERVATOIRE — sonar spatial ──────────────────────────────────────────────
// Même langage visuel que minigames/sonar.js (impulsions qui s'étendent, flash à
// l'impact) plutôt que du texte : une impulsion sphérique part de la caméra dans
// toutes les directions et fait "ping" chaque planète qu'elle traverse, dans
// l'ordre où elle les atteint — pas besoin de viser, purement contemplatif.
const SCAN_SPD = 70;
const SCAN_MAX = 320;
const PING_SPD = 14;
const PING_MAX = 6;

// Une FORME (sphère, anneau...) centrée sur la caméra ne peut pas se lire comme
// une onde qui s'éloigne : vue de son propre centre, elle ne fait que changer de
// taille, jamais de position à l'écran — aucune parallaxe possible. Des points
// individuels qui voyagent chacun sur leur propre trajectoire, si : leur
// position change réellement dans l'espace, donc à l'écran aussi.
let _scanBursts = []; // [{ points, geo, mat, positions, dirs, targets, elapsed, origin, hit }]
let _scanPings  = []; // [{ mesh, mat, radius }]

function _randomSphereDir() {
  const z = Math.random() * 2 - 1;
  const t = Math.random() * Math.PI * 2;
  const r = Math.sqrt(1 - z * z);
  return new THREE.Vector3(r * Math.cos(t), z, r * Math.sin(t));
}

const BURST_FILL = 40;

function _emitScanBurst(origin) {
  // Une particule pointée pile sur chaque planète (garantit le ping), plus des
  // particules dans des directions aléatoires pour la texture de la gerbe.
  const dirs    = [];
  const targets = [];
  _planets.forEach((p, idx) => {
    dirs.push(p.group.position.clone().sub(origin).normalize());
    targets.push(idx);
  });
  for (let i = 0; i < BURST_FILL; i++) dirs.push(_randomSphereDir());

  const positions = new Float32Array(dirs.length * 3);
  for (let i = 0; i < dirs.length; i++) {
    positions[i * 3] = origin.x; positions[i * 3 + 1] = origin.y; positions[i * 3 + 2] = origin.z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0x9EE8FF, size: 1.6, transparent: true, opacity: 0.9,
    sizeAttenuation: true, depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  scene.add(points);

  _scanBursts.push({
    points, geo, mat, positions, dirs, targets,
    elapsed: 0, origin: origin.clone(), hit: new Set(),
  });
}

function _emitScanPing(pos) {
  const mat  = new THREE.MeshBasicMaterial({
    color: 0xCFF6FF, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.RingGeometry(0.5, 1.1, 40), mat);
  mesh.position.copy(pos);
  mesh.quaternion.copy(camera.quaternion);
  scene.add(mesh);
  _scanPings.push({ mesh, mat, radius: 1 });
}

function _scanSky() {
  _emitScanBurst(camera.position);
}

function _updateScanEffects(dt) {
  for (let i = _scanBursts.length - 1; i >= 0; i--) {
    const b = _scanBursts[i];
    b.elapsed += dt;
    const dist = b.elapsed * SCAN_SPD;

    for (let j = 0; j < b.dirs.length; j++) {
      const d = b.dirs[j];
      b.positions[j * 3]     = b.origin.x + d.x * dist;
      b.positions[j * 3 + 1] = b.origin.y + d.y * dist;
      b.positions[j * 3 + 2] = b.origin.z + d.z * dist;
    }
    b.geo.attributes.position.needsUpdate = true;
    b.mat.opacity = 0.9 * Math.max(0, 1 - dist / SCAN_MAX);

    b.targets.forEach(idx => {
      if (b.hit.has(idx)) return;
      if (dist >= b.origin.distanceTo(_planets[idx].group.position)) {
        b.hit.add(idx);
        _emitScanPing(_planets[idx].group.position);
      }
    });

    if (dist > SCAN_MAX) {
      scene.remove(b.points); b.geo.dispose(); b.mat.dispose();
      _scanBursts.splice(i, 1);
    }
  }

  for (let i = _scanPings.length - 1; i >= 0; i--) {
    const p = _scanPings[i];
    p.radius += PING_SPD * dt;
    p.mesh.scale.setScalar(p.radius);
    p.mat.opacity = 0.9 * Math.max(0, 1 - p.radius / PING_MAX);
    if (p.radius > PING_MAX) {
      scene.remove(p.mesh); p.mesh.geometry.dispose(); p.mat.dispose();
      _scanPings.splice(i, 1);
    }
  }
}

// Habillage "cinéma" — bandes noires + vignettage, purement DOM par-dessus le
// canvas (comme le reste de l'UI du jeu). Fait passer le mode d'un simple
// "regard libre" à un vrai cadre différent, façon salle immersive.
function _buildObservatoryFrame() {
  if (_obsFrameEl) return;
  const style = document.createElement('style');
  style.textContent = `
    #observatory-frame {
      position: fixed; inset: 0; z-index: 65; pointer-events: none;
      opacity: 0; transition: opacity 1.4s ease;
    }
    #observatory-frame.visible { opacity: 1; }
    #observatory-bar-top, #observatory-bar-bottom {
      position: fixed; left: 0; right: 0; height: 11vh; background: #000;
    }
    #observatory-bar-top    { top: 0; }
    #observatory-bar-bottom { bottom: 0; }
    #observatory-vignette {
      position: fixed; inset: 0;
      background: radial-gradient(ellipse at center, transparent 38%, rgba(0,0,0,0.6) 100%);
    }
    #observatory-hint {
      position: fixed; bottom: calc(11vh + 14px); left: 50%; transform: translateX(-50%);
      font: 8px 'Courier New', monospace; letter-spacing: .3em;
      text-transform: uppercase; text-align: center;
      color: rgba(170,238,255,0.55);
    }
    body.font-press #observatory-hint { font-size: 5px !important; }
  `;
  document.head.appendChild(style);

  _obsFrameEl = document.createElement('div');
  _obsFrameEl.id = 'observatory-frame';
  _obsFrameEl.innerHTML = `
    <div id="observatory-vignette"></div>
    <div id="observatory-bar-top"></div>
    <div id="observatory-bar-bottom"></div>
    <div id="observatory-hint">scanner (E) · quitter (Tab)</div>
  `;
  document.body.appendChild(_obsFrameEl);
}

export function enterObservatory() {
  if (isObservatoryOpen) return;
  setObservatoryOpen(true);
  _buildObservatoryFrame();
  _obsFrameEl.classList.add('visible');
  resetObservatoryCamera(HUB_X, 10, HUB_Z);

  // On ne garde que le ciel — la plateforme et sa structure disparaissent le
  // temps du mode planétarium, pour la sensation de « fenêtre » différente.
  if (_floor)  _floor.visible = false;
  if (_plaza)  _plaza.visible = false;
  if (_vigil)  _vigil.group.visible = false;
  if (_debris) _debris.mesh.visible = false;
  setAntennaVisible(false);
}

export function exitObservatory() {
  if (!isObservatoryOpen) return;
  setObservatoryOpen(false);
  if (_obsFrameEl) _obsFrameEl.classList.remove('visible');

  if (_floor)  _floor.visible = true;
  if (_plaza)  _plaza.visible = true;
  if (_vigil)  _vigil.group.visible = true;
  if (_debris) _debris.mesh.visible = true;
  setAntennaVisible(true);

  // Pas d'impulsions de sonar qui traînent une fois revenu en vue normale
  _scanBursts.forEach(b => { scene.remove(b.points); b.geo.dispose(); b.mat.dispose(); });
  _scanBursts.length = 0;
  _scanPings.forEach(p => { scene.remove(p.mesh); p.mesh.geometry.dispose(); p.mat.dispose(); });
  _scanPings.length = 0;
}

window.addEventListener('keydown', e => {
  if (e.code === 'KeyE' && !e.repeat && isObservatoryOpen) _scanSky();
});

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
let _stars          = null;
let _plaza          = null;
let _vigil          = null;
let _planets        = [];
let _debris         = null;
let _moon           = null;
let _moonHalo       = null;
let _origTerrainMat = null;
let _savedFov        = 75;
let _obsFrameEl     = null;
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

  // Planètes — même ciel que level2, en orbite autour du hub
  _planets = _buildPlanets(HUB_X, HUB_Z);

  // Plaza centrale
  _plaza = _buildPlaza(HUB_X, HUB_Z);

  // L'antenne — décalée du point de spawn, en pleine vue de la caméra par défaut
  makeAntenna(HUB_X, HUB_Z);

  // La Veillée — dix stèles, une par transmission envoyée
  _vigil = _buildVigil(HUB_X, HUB_Z);
  _updateVigil(_vigil);

  // Débris en suspension
  const { mesh, data } = _buildDebris();
  _debris = { mesh, data };

  _clock = 0;
}

export function unload(_scene) {
  // Filet de sécurité si on quitte le niveau (ex. touches [ / ]) pendant le mode
  // planétarium — sans ça isObservatoryOpen resterait vrai et bloquerait le
  // déplacement/la caméra libre dans le niveau suivant.
  if (isObservatoryOpen) exitObservatory();

  camera.fov = _savedFov;
  camera.updateProjectionMatrix();

  scene.remove(_floor);
  _floor.geometry.dispose();
  _floor.material.forEach(m => m.dispose());
  _floor = null;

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

  if (_plaza) { disposeGroup(_plaza); _plaza = null; }

  if (_vigil) { disposeGroup(_vigil.group); _vigil = null; }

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

export function animate(dt) {
  _clock += dt;
  animateAntenna(dt);

  if (_vigil) {
    _updateVigil(_vigil);
    _vigil.litMat.emissiveIntensity = 1.0 + Math.sin(_clock * 1.1) * 0.22;
  }

  _updatePlanets(_planets, dt, _clock);

  if (isObservatoryOpen) _updateScanEffects(dt);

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
