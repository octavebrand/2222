import * as THREE from 'three';
import { rr, isFreeSpot, occupiedPositions, scene, H, registerExclusionZone } from '../world.js';
export { H as heightFn };
import { terrainMesh_ } from '../world.js';
import { makeColumn } from '../objects.js';
import { makeRedBall, npcs, openDialogueRaw, scheduleAutoClose } from '../npc.js';
import { initPhotoZone, disposePhotoZone } from '../minigames/photo.js';
import { makeHuntedVicieux } from '../vicieux.js';
import * as race           from '../minigames/race.js';
import * as wireframeGame  from '../minigames/wireframe.js';
import { openTerminus, isTerminusOpen } from '../minigames/terminus.js';
import { unlockLevel, isSonarCollected, markSonarCollected, showFlash } from '../idle.js';
import { addLook } from '../inventory.js';
import { announceTravel } from '../worldMap.js';
import { currentLevel } from '../levelManager.js';
import { save, isExplorationMode } from '../saveManager.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { initSonar, disposeSonar, addSonarTextNodes } from '../minigames/sonar.js';
import { makeMonolith, removeVestige } from '../vestiges.js';
import { makeDirector } from '../director.js';
import { makeJukebox } from '../jukebox.js';
import { makeMecano } from '../mecano.js';
import { makeCreatureMesh, waveTail, FREED_KEY } from '../mignon.js';
import { queueSeance, stopSeanceMusic } from '../cinematics/seance.js';
import { DIALOGUES, MONOLOGUES, VESTIGES, SONAR_NODES, SONAR_FIXED, SONAR_COMPLETION, ARIA, MISC, NAMES, LOOKS } from '../dialogues.js';
import { LV, storyNext } from '../levelIds.js';

// Complétion sonar → débloque le niveau suivant de l'histoire (STORY_ORDER).
function _onSonarComplete() {
  unlockLevel(storyNext(LV.SPACE));
  announceTravel(storyNext(LV.SPACE));
  save(currentLevel);
}

export const atmosphere = {
  fogColor:     0x223355,
  fogNear:      50,
  fogFar:       160,
  dayTimeStart: 210,
  skyPreset:    'default',
};

const COLS = [0xFFEE44, 0x44DDFF, 0xFF88AA, 0x88FF44, 0xAA44FF, 0xFFAA22, 0x44FFCC, 0xFFFFAA];
const _objects   = [];
const WIRE_BALLS = [10, 45, 90, 140];
const _decoBalls = []; // les quatre nœuds du wireframe seulement
const _planets   = [];
const _textures  = [];
let _origTerrainMat   = null;
let _redBallNPC       = null;
let _director         = null;
let _mecano = null;
let _jukebox          = null;
let _wireMindNPC      = null;
let _hexTex           = null;
let _monolithNPC      = null;
let _anchorColumns    = [];
let _terminalScreenMat = null;
let _marker = null, _ballMat = null, _starMat = null;
let _terminalSensor   = null;
let _sheepSensor      = null;
let _terminalWon      = false;
let _unregisterZone   = null;
let _unregisterCage   = null;

function makeGroundTexture() {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(8, 14, 32, 0.55)';
  ctx.fillRect(0, 0, S, S);

  function toRGB(hex) {
    return [(hex >> 16) & 0xFF, (hex >> 8) & 0xFF, hex & 0xFF];
  }

  for (let i = 0; i < 45; i++) {
    const [r, g, b] = toRGB(COLS[Math.floor(Math.random() * COLS.length)]);
    const cx  = Math.random() * S;
    const cy  = Math.random() * S;
    const rad = 22 + Math.random() * 70;
    const op  = 0.18 + Math.random() * 0.22;
    const gr  = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    gr.addColorStop(0,   `rgba(${r},${g},${b},${op})`);
    gr.addColorStop(1,   'rgba(0,0,0,0)');
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fillStyle = gr;
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  return tex;
}

const _terrainMat = new THREE.MeshPhongMaterial({
  color: 0xFFFFFF, flatShading: true, transparent: true, opacity: 0.52,
});
// Plancher de projection : la séance l'allume en cercle autour de la sonde (cinematics/seance.js).
// Glow à 0 en jeu : rien ne change.
const _floorU = { uSeanceC: { value: new THREE.Vector3() }, uSeanceR: { value: 0 }, uSeanceGlow: { value: 0 } };
_terrainMat.onBeforeCompile = sh => {
  Object.assign(sh.uniforms, _floorU);
  sh.vertexShader = 'varying vec3 vSeanceW;\n' + sh.vertexShader.replace('#include <project_vertex>',
    '#include <project_vertex>\n  vSeanceW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = 'varying vec3 vSeanceW;\nuniform vec3 uSeanceC;\nuniform float uSeanceR;\nuniform float uSeanceGlow;\n' +
    sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  float sd = distance(vSeanceW.xz, uSeanceC.xz);
  float lit = 1.0 - smoothstep(uSeanceR - 6.0, uSeanceR, sd);
  float rim = smoothstep(uSeanceR - 3.0, uSeanceR - 0.5, sd) * lit;
  totalEmissiveRadiance += uSeanceGlow * (lit * diffuseColor.rgb * 1.4 + rim * vec3(0.35, 0.6, 1.0));`);
};

function add(obj) { scene.add(obj); _objects.push(obj); return obj; }

function findFreeSpot(min, max, minDist) {
  let x, z;
  do { x = rr(min, max); z = rr(min, max); } while (!isFreeSpot(x, z, minDist));
  occupiedPositions.push({ x, z });
  return { x, z };
}

function makeBandTexture(bands) {
  const W = 512, H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  let y = 0;
  for (const { hex, frac } of bands) {
    const r = (hex >> 16) & 0xFF, g = (hex >> 8) & 0xFF, b = hex & 0xFF;
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    const bh = Math.round(frac * H);
    ctx.fillRect(0, Math.round(y), W, bh + 1);
    y += frac * H;
  }
  const tex = new THREE.CanvasTexture(canvas);
  _textures.push(tex);
  return tex;
}

function orbitPos(angle, r, tilt, axisAngle) {
  const xi = r * Math.cos(angle);
  const yi = r * Math.sin(angle) * Math.sin(tilt);
  const zi = r * Math.sin(angle) * Math.cos(tilt);
  const cax = Math.cos(axisAngle), sax = Math.sin(axisAngle);
  return {
    x: xi * cax + zi * sax,
    y: yi,
    z: -xi * sax + zi * cax,
  };
}

const CAGE_CX             = 40;
const CAGE_CZ             = 38;
const CAGE_R              = 4.0;
const CAGE_H              = 5.0;
const _ghosts             = [];
const _ghostNpcs          = [];
let   _creaturesNPC       = null;
let   _vicieux            = null;
let   _mainCage           = null;

function makeBigCage(cx, cz) {
  const g   = new THREE.Group();
  const mat = new THREE.MeshPhongMaterial({
    color: 0xBBCCDD, emissive: 0x334455, emissiveIntensity: 0.12, flatShading: true,
  });

  const N      = 16;
  const barGeo = new THREE.CylinderGeometry(0.04, 0.04, CAGE_H, 4);
  for (let i = 0; i < N; i++) {
    const a   = (i / N) * Math.PI * 2;
    const bar = new THREE.Mesh(barGeo, mat);
    bar.position.set(Math.cos(a) * CAGE_R, CAGE_H * 0.5, Math.sin(a) * CAGE_R);
    g.add(bar);
  }

  const ringGeo = new THREE.TorusGeometry(CAGE_R, 0.055, 5, 28);
  for (const y of [0.05, CAGE_H * 0.5, CAGE_H]) {
    const ring = new THREE.Mesh(ringGeo, mat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    g.add(ring);
  }

  g.position.set(cx, H(cx, cz), cz);
  scene.add(g);
  _objects.push(g);
  _mainCage = g;
}

function makeGhostMesh(cx, cz, angle, r, floatH) {
  const { group: g, mat: bodyMat, scale, tail: tailData } = makeCreatureMesh();

  const x     = cx + Math.cos(angle) * r;
  const z     = cz + Math.sin(angle) * r;
  const baseY = H(cx, cz) + floatH;

  g.position.set(x, baseY, z);
  g.rotation.y = Math.random() * Math.PI * 2;
  scene.add(g);
  _objects.push(g);

  _ghosts.push({
    group: g, baseY,
    mat:       bodyMat,
    baseScale: scale,
    phase:     Math.random() * Math.PI * 2,
    rotSpeed:  rr(-0.3, 0.3),
    tailData,
    freed:     false,
    dir:       Math.atan2(x - cx, z - cz) + Math.PI, // part vers l'extérieur à la libération
    turnTimer: rr(1, 3),
    speed:     rr(0.9, 1.6),
  });
}

function makeGhosts(count = 8) {
  makeBigCage(CAGE_CX, CAGE_CZ);

  for (let i = 0; i < count; i++) {
    const angle  = (i / count) * Math.PI * 2 + rr(-0.2, 0.2);
    const r      = rr(0.5, CAGE_R * 0.78);
    const floatH = rr(0.8, CAGE_H * 0.72);
    makeGhostMesh(CAGE_CX, CAGE_CZ, angle, r, floatH);
  }

  // Un seul NPC collectif au centre de la cage
  const anchor = new THREE.Object3D();
  anchor.position.set(CAGE_CX, H(CAGE_CX, CAGE_CZ) + 2, CAGE_CZ);
  scene.add(anchor);
  _objects.push(anchor);

  _creaturesNPC = {
    mesh: anchor,
    name: 'Créatures', who: 'creatures',
    lines: DIALOGUES.l2_fantomes,
    lineIndex: 0,
    visible: true,
    hitR: CAGE_R - 0.3,   // les barreaux ; à CAGE_R + sonde on sortait de TALK_DIST
  };
  npcs.push(_creaturesNPC);
  _ghostNpcs.push(_creaturesNPC);
}

// Libération par le Vicieux (traque photo, vicieux.js) — mémorisée : une fois
// libérées, les créatures errent librement à chaque visite, sans cage.
function _freeCreatures() {
  if (!_mainCage) return;
  markSonarCollected(FREED_KEY);
  const i = npcs.indexOf(_creaturesNPC);
  if (i !== -1) npcs.splice(i, 1);
  scene.remove(_mainCage);
  _mainCage.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material)  c.material.dispose();
  });
  _mainCage = null;
  for (const gh of _ghosts) gh.freed = true;
}

function makePlanet({ radius, color, emissive = 0x000000, atmColor, bands,
                      ringColor, ringTilt = 0.38,
                      orbitRadius, orbitTilt, orbitSpeed, orbitPhase, axisAngle }) {
  const g = new THREE.Group();

  const map = bands ? makeBandTexture(bands) : null;
  const sphereMat = new THREE.MeshPhongMaterial({
    color: map ? 0xFFFFFF : color, emissive, emissiveIntensity: 0.1, shininess: 14, map,
  });
  sphereMat.fog = false;
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), sphereMat);
  g.add(sphere);

  const glowMat = new THREE.MeshBasicMaterial({
    color: atmColor ?? color, transparent: true, opacity: 0.25,
    side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  glowMat.fog = false;
  g.add(new THREE.Mesh(new THREE.SphereGeometry(radius * 1.12, 24, 16), glowMat));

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

  const p0 = orbitPos(orbitPhase, orbitRadius, orbitTilt, axisAngle);
  g.position.set(p0.x, p0.y, p0.z);
  add(g);
  _planets.push({ group: g, sphere, orbitRadius, orbitTilt, orbitSpeed, orbitPhase, axisAngle });
}

function makeStarfield() {
  const count = 500;
  const pos   = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta    = Math.random() * Math.PI * 2;
    const dist     = rr(60, 190);
    pos[i * 3]     = Math.cos(theta) * dist;
    pos[i * 3 + 1] = rr(15, 160);
    pos[i * 3 + 2] = Math.sin(theta) * dist;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = _starMat = new THREE.PointsMaterial({ color: 0xCCDDFF, size: 1.3, sizeAttenuation: true,
    transparent: true, opacity: 0.9 });
  mat.fog = false;
  add(new THREE.Points(geo, mat));
}

// Le monde retenu, marqué sur la voûte : posé par la séance, il reste ensuite. userData.lock (0 à 1) :
// l'anneau large qui se resserre pendant la séance.
function _ringTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.strokeStyle = '#FFFFFF'; x.lineWidth = 5;
  x.beginPath(); x.arc(64, 64, 52, 0, Math.PI * 2); x.stroke();
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; x.beginPath(); x.moveTo(64 + Math.cos(a) * 40, 64 + Math.sin(a) * 40); x.lineTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62); x.stroke(); }
  const t = new THREE.CanvasTexture(c);
  _textures.push(t);
  return t;
}
function makeMarker() {
  const g = new THREE.Group();
  const sprite = (map, color, s) => {
    const m = new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const sp = new THREE.Sprite(m); sp.scale.setScalar(s); g.add(sp); return sp;
  };
  sprite(null, 0xFFE2A0, 3);
  g.userData.ring = sprite(_ringTex(), 0xFFC860, 18);
  g.userData.lock = 0;
  g.position.set(-24, 96, -112);
  add(g);
  _marker = g;
}

function makeWireMind() {
  const g = new THREE.Group();

  const outerMat = new THREE.MeshBasicMaterial({ color: 0x88AAFF, wireframe: true });
  const outer    = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2, 1), outerMat);
  g.add(outer);

  const innerMat = new THREE.MeshBasicMaterial({ color: 0x4466FF, wireframe: true, transparent: true, opacity: 0.35 });
  const inner    = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), innerMat);
  g.add(inner);

  const light = new THREE.PointLight(0x6688FF, 2.5, 12);
  g.add(light);

  const nx = -20, nz = -22;
  g.position.set(nx, H(nx, nz) + 2.2, nz);
  g.userData.outer = outer;
  g.userData.inner = inner;
  scene.add(g);
  _objects.push(g);

  _wireMindNPC = {
    mesh: g, name: NAMES.entite, who: 'entite',
    lines: DIALOGUES.l2_entite,
    lineIndex: 0, type: 'immobile', visible: true, hitR: 1.2,
    gameModule: null, raceState: null, fogState: null, pacteState: null,
  };
  _wireMindNPC.onDialogueEnd = () => {
    triggerMonologue(MONOLOGUES.l2_entity, 'l2_entity');
    wireframeGame.load([..._anchorColumns, ..._decoBalls]);
  };
  npcs.push(_wireMindNPC);
  _ghostNpcs.push(_wireMindNPC);
}

// ── TERMINAL ARIA ─────────────────────────────────────────────────────────────
const ARIA_PROMPT          = ARIA.systemPrompt;
const ARIA_PROMPT_POSTGAIN = ARIA_PROMPT + ARIA.systemPromptPostgainSuffix;

function _tbox(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

function _buildTerminal() {
  const { x: tx, z: tz } = findFreeSpot(-55, 55, 8);
  const ty = H(tx, tz);
  const screenColor = _terminalWon ? 0xFFAA44 : 0x00CC44;

  const beige   = new THREE.MeshPhongMaterial({ color: 0xBBAA88, flatShading: true });
  const darkMat = new THREE.MeshPhongMaterial({ color: 0x222222, flatShading: true });
  _terminalScreenMat = new THREE.MeshPhongMaterial({
    color: _terminalWon ? 0x221100 : 0x001408,
    emissive: screenColor, emissiveIntensity: 1.3,
  });

  const g = new THREE.Group();
  g.add(_tbox(2.3,  0.14, 1.7,  beige,             0,     0.07,  0));
  g.add(_tbox(0.42, 1.05, 0.48, beige,              0.78,  0.60,  0));
  g.add(_tbox(0.28, 0.05, 0.03, darkMat,            0.78,  0.88,  0.265));
  g.add(_tbox(0.98, 0.80, 0.52, beige,             -0.16,  0.47,  0));
  g.add(_tbox(0.74, 0.57, 0.03, _terminalScreenMat,-0.16,  0.51,  0.285));
  g.add(_tbox(0.84, 0.06, 0.34, beige,             -0.16,  0.108, 0.80));
  g.add(_tbox(0.74, 0.01, 0.26, darkMat,           -0.16,  0.142, 0.80));
  g.scale.setScalar(2);
  g.position.set(tx, ty + 0.14, tz);
  g.rotation.y = Math.random() * Math.PI * 2;
  add(g);

  _terminalSensor = new THREE.Object3D();
  _terminalSensor.position.set(tx, ty + 1, tz);
  _terminalSensor.rotation.y = g.rotation.y;   // porte la hitBox du terminal
  scene.add(_terminalSensor);
  _unregisterZone = registerExclusionZone(tx, tz, 6);

  const prompt = _terminalWon ? ARIA_PROMPT_POSTGAIN : ARIA_PROMPT;
  const termNPC = {
    mesh: _terminalSensor, name: 'Terminal', who: 'aria',
    lines: [], lineIndex: 0, visible: true, hitBox: [2.3, 1.7],
    customOpen: () => {
      if (isTerminusOpen()) return;
      openTerminus({
        systemPrompt: prompt,
        name: ARIA.terminalName,
        onWin: _onAriaWin,
        onClose: () => {},
      });
    },
  };
  npcs.push(termNPC);
  _ghostNpcs.push(termNPC);

  // Le mouton loucheur de la montagne, planté là sans raison. Même dessin que ses
  // instances de mountains.js (_initSheepIM / animateMoutons), immobile, qui fixe le terminal.
  const sx = tx + 3.5, sz = tz - 2.5;
  const sy = H(sx, sz);
  const sheep = new THREE.Group();
  sheep.position.set(sx, sy, sz);
  sheep.rotation.y = Math.atan2(tx - sx, tz - sz);
  // Lueur fixe : la salle est sombre et un mouton noir y disparaîtrait.
  const bodyMat = new THREE.MeshPhongMaterial({ color: 0x221100, emissive: 0xFF2266, emissiveIntensity: 1.2, flatShading: true });
  const faceMat = new THREE.MeshPhongMaterial({ color: 0x110800, emissive: 0xFF2266, emissiveIntensity: 0.9, flatShading: true });
  const legMat  = new THREE.MeshPhongMaterial({ color: 0x998877, flatShading: true });
  const eyeSMat = new THREE.MeshPhongMaterial({ color: 0xFFFFFF, emissive: 0x888888, emissiveIntensity: 0.15 });
  const eyePMat = new THREE.MeshPhongMaterial({ color: 0x111111 });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.50, 1), bodyMat);
  body.scale.set(1.35, 0.80, 0.92);
  body.position.set(0, 0.70, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 7, 6), faceMat);
  head.position.set(0, 0.96, 0.52);
  sheep.add(body, head);
  const legGeo = new THREE.CylinderGeometry(0.058, 0.072, 0.48, 4);
  for (const [lx, lz] of [[-0.22, 0.24], [0.22, 0.24], [-0.22, -0.24], [0.22, -0.24]]) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(lx, 0.28, lz);
    sheep.add(leg);
  }
  const eyeSGeo = new THREE.SphereGeometry(0.075, 5, 4);
  const eyePGeo = new THREE.SphereGeometry(0.038, 4, 3);
  for (const k of [-1, 1]) {
    const sclera = new THREE.Mesh(eyeSGeo, eyeSMat);
    sclera.position.set(0.07 * k, 1.11, 0.87);
    const pupil = new THREE.Mesh(eyePGeo, eyePMat);
    pupil.position.set(0.04 * k, 1.11, 0.915);
    sheep.add(sclera, pupil);
  }
  const smile = new THREE.Mesh(new THREE.RingGeometry(0.068, 0.092, 10, 1, 0, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x1A0A06, side: THREE.DoubleSide }));
  smile.rotation.z = Math.PI;
  smile.scale.y = 0.38;
  smile.position.set(0, 0.89, 0.851);
  sheep.add(smile);
  add(sheep);

  _sheepSensor = new THREE.Object3D();
  _sheepSensor.position.set(sx, sy + 1.0, sz);
  scene.add(_sheepSensor);
  const sheepNPC = {
    mesh: _sheepSensor, name: 'Mouton loucheur', who: 'moutonLoucheur',
    lines: DIALOGUES.l2_mouton_loucheur,
    lineIndex: 0, visible: true, hitR: 0.6,
  };
  npcs.push(sheepNPC);
  _ghostNpcs.push(sheepNPC);
}

function _onAriaWin() {
  localStorage.setItem('terminus_l2_won', '1');
  _terminalWon = true;
  triggerMonologue(MONOLOGUES.l2_aria_win, 'l2_aria_win');
  if (_terminalScreenMat) {
    _terminalScreenMat.emissive.setHex(0xFFAA44);
    _terminalScreenMat.color.setHex(0x221100);
  }
}

export function load(_scene) {
  _terminalWon = !!localStorage.getItem('terminus_l2_won');
  initSonar({
    heightFn: H,
    color: 0x4488FF,
    hardcore: 'sonar-hardcore-space',
    pitch: [3.3, 3.3, -1.08], // pings sur A (space.mp3 en A mineur, −6 cents)
    nodes: [
      { x:  30, z: -25, text: SONAR_FIXED.space[0], reward: 1000 },
      { x: -38, z:  12, text: SONAR_FIXED.space[1], reward: 1000 },
      { x:  15, z:  45, text: SONAR_FIXED.space[2], reward: 1000 },
      { x: -22, z: -48, text: SONAR_FIXED.space[3], reward: 1000 },
    ],
    completion: { text: SONAR_COMPLETION.space, reward: 1000 },
    onComplete: _onSonarComplete,
  });
  addSonarTextNodes(SONAR_NODES.space);
  // Avant tout placement aléatoire : cage + orbite du Vicieux (rayon 6) dégagées.
  _unregisterCage = registerExclusionZone(CAGE_CX, CAGE_CZ, CAGE_R + 6);
  _monolithNPC = makeMonolith(15, 30, H, VESTIGES.l2_monolith_2);
  _buildTerminal();

  _origTerrainMat         = terrainMesh_.material;
  _hexTex                 = makeGroundTexture();
  _terrainMat.map         = _hexTex;
  _terrainMat.needsUpdate = true;
  terrainMesh_.material   = _terrainMat;

  makeStarfield();
  makeMarker();

  makePlanet({
    radius: 48, color: 0x4466BB, emissive: 0x112244, atmColor: 0x5588FF,
    bands: [
      { hex: 0x334488, frac: 0.07 }, { hex: 0x6677CC, frac: 0.11 },
      { hex: 0x445599, frac: 0.14 }, { hex: 0x7788DD, frac: 0.08 },
      { hex: 0x334488, frac: 0.13 }, { hex: 0x5566BB, frac: 0.10 },
      { hex: 0x3355AA, frac: 0.16 }, { hex: 0x6688CC, frac: 0.09 },
      { hex: 0x445599, frac: 0.12 },
    ],
    ringColor: 0x6699CC, ringTilt: 0.42,
    orbitRadius: 210, orbitTilt: 0.28, orbitSpeed: 0.008,
    orbitPhase: 0.1, axisAngle: 0,
  });

  makePlanet({
    radius: 32, color: 0xBB5522, emissive: 0x551100, atmColor: 0xFF7744,
    orbitRadius: 175, orbitTilt: 0.22, orbitSpeed: 0.014,
    orbitPhase: 0.3, axisAngle: Math.PI * 0.75,
  });

  makePlanet({
    radius: 56, color: 0x66BBCC, emissive: 0x1a4455, atmColor: 0x88EEFF,
    bands: [
      { hex: 0x66BBCC, frac: 0.18 }, { hex: 0x88CCDD, frac: 0.22 },
      { hex: 0x55AABB, frac: 0.15 }, { hex: 0xAADDEE, frac: 0.20 },
      { hex: 0x77BBCC, frac: 0.25 },
    ],
    ringColor: 0x99CCDD, ringTilt: -0.52,
    orbitRadius: 235, orbitTilt: 0.25, orbitSpeed: 0.006,
    orbitPhase: 0.05, axisAngle: Math.PI * 1.4,
  });

  makePlanet({
    radius: 20, color: 0xCCAA44, emissive: 0x554400, atmColor: 0xFFDD88,
    orbitRadius: 155, orbitTilt: 0.18, orbitSpeed: 0.022,
    orbitPhase: 0.5, axisAngle: Math.PI * 0.35,
  });

  makePlanet({
    radius: 26, color: 0xAA66FF, emissive: 0x441188, atmColor: 0xCC88FF,
    ringColor: 0x9955DD, ringTilt: 0.55,
    orbitRadius: 195, orbitTilt: 0.38, orbitSpeed: 0.009,
    orbitPhase: 0.72, axisAngle: Math.PI * 0.55,
  });

  makePlanet({
    radius: 14, color: 0xDDEEFF, emissive: 0x1A2A44, atmColor: 0xEEF8FF,
    orbitRadius: 140, orbitTilt: 0.06, orbitSpeed: 0.031,
    orbitPhase: 0.18, axisAngle: Math.PI * 1.2,
  });

  makePlanet({
    radius: 42, color: 0x44AA66, emissive: 0x115533, atmColor: 0x66FFAA,
    bands: [
      { hex: 0x44AA66, frac: 0.20 }, { hex: 0x55BB77, frac: 0.25 },
      { hex: 0x338855, frac: 0.18 }, { hex: 0x66CC88, frac: 0.22 },
      { hex: 0x44AA66, frac: 0.15 },
    ],
    orbitRadius: 262, orbitTilt: 0.12, orbitSpeed: 0.0035,
    orbitPhase: 0.44, axisAngle: Math.PI * 0.88,
  });

  makePlanet({
    radius: 10, color: 0xFF8855, emissive: 0x441100, atmColor: 0xFFAA66,
    orbitRadius: 168, orbitTilt: 0.52, orbitSpeed: 0.019,
    orbitPhase: 0.91, axisAngle: Math.PI * 1.65,
  });

  // Maquettes des mondes candidats : une InstancedMesh, sauf les quatre nœuds du wireframe
  // (WIRE_BALLS, rangs parmi les boules posées), dont wireframe.js remplace la matière.
  const balls = [];
  for (let i = 0; i < 200; i++) {
    const x = rr(-70, 70), z = rr(-70, 70);
    if (Math.hypot(x - CAGE_CX, z - CAGE_CZ) < CAGE_R + 2) continue;
    if (Math.hypot(x, z) < 10) continue; // arrivée dégagée : la caméra de la séance y tourne autour de la sonde
    const r = rr(0.2, 1.8), dy = rr(0, 7);
    const col = COLS[Math.floor(Math.random() * COLS.length)];
    const y = H(x, z) + r + dy;
    if (WIRE_BALLS.includes(balls.length)) {
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(r, 24, 16),
        new THREE.MeshPhongMaterial({ color: col, emissive: col, emissiveIntensity: 0.12, flatShading: true })
      );
      ball.position.set(x, y, z);
      add(ball);
      _decoBalls.push(ball);
    }
    balls.push({ x, y, z, r, col });
    occupiedPositions.push({ x, z });
  }
  const crowd = balls.filter((_, k) => !WIRE_BALLS.includes(k));
  // L'émissif de chaque boule valait sa couleur × 0,12 : la couleur d'instance ne teinte que le
  // diffus, on la fait aussi passer dans l'émissif (blanc × 0,12).
  const ballMat = _ballMat = new THREE.MeshPhongMaterial({ color: 0xFFFFFF, emissive: 0xFFFFFF, emissiveIntensity: 0.12, flatShading: true });
  ballMat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor.rgb;');
  };
  const ballIM = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 24, 16), ballMat, crowd.length);
  const m4 = new THREE.Matrix4(), c3 = new THREE.Color();
  crowd.forEach((b, k) => {
    ballIM.setMatrixAt(k, m4.makeScale(b.r, b.r, b.r).setPosition(b.x, b.y, b.z));
    ballIM.setColorAt(k, c3.setHex(b.col));
  });
  ballIM.computeBoundingSphere();
  add(ballIM);

  _anchorColumns = [];
  for (let i = 0; i < 15; i++) {
    const { x, z } = findFreeSpot(-65, 65, 3);
    const col = makeColumn(x, z, H);
    add(col);
    if (i < 2) _anchorColumns.push(col);
  }

  makeGhosts();
  if (isSonarCollected(FREED_KEY) || isExplorationMode()) _freeCreatures();
  else {
    _vicieux = makeHuntedVicieux({
      heightFn: H,
      home:     { x: CAGE_CX, z: CAGE_CZ },
      lines:    DIALOGUES.l2_vicieux,
      say:      text => { openDialogueRaw('Le Vicieux', text); scheduleAutoClose(3500); },
      // Récompense ici, pas dans _freeCreatures : celle-ci repasse à chaque chargement une fois libérées.
      onFreed:  () => {
        _freeCreatures();
        addLook('trail', 'mignons');
        showFlash(LOOKS.freed, true);
        save(currentLevel);
      },
    });
    initPhotoZone({
      heightFn: H,
      update:   (dt, lensOn) => _vicieux.update(dt, lensOn),
      onShot:   () => (_vicieux.shoot() ? 'vicieux' : null),
    });
  }

  _redBallNPC = makeRedBall(-38, 38, 3);
  makeWireMind();
  _director = makeDirector(5, { near: true }); // circuit Espace
  _jukebox  = makeJukebox(3, { far: true });
  _mecano   = makeMecano();

  // Première arrivée : la séance (le monologue d'arrivée suit sa fin).
  const seance = !isExplorationMode() && !isSonarCollected('cine:seance');
  _marker.visible = !seance;
  if (seance) {
    queueSeance({
      planets: _planets, starMat: _starMat, floor: _floorU, marker: _marker, ballMat: _ballMat, nodes: _decoBalls,
      orbitPos: (a, r, tilt, axis, out) => { const p = orbitPos(a, r, tilt, axis); return out.set(p.x, p.y, p.z); },
    });
  } else triggerMonologue(MONOLOGUES.l2_arrival, 'l2_arrival');
}

export function unload(_scene) {
  stopSeanceMusic(); // séance abandonnée avant son départ : la musique du niveau suivant ne doit pas rester retenue
  _floorU.uSeanceGlow.value = 0;
  _marker = _ballMat = _starMat = null;
  clearAmbientPool();
  disposeSonar();
  if (_origTerrainMat) {
    terrainMesh_.material = _origTerrainMat;
    _origTerrainMat = null;
  }
  if (_redBallNPC) {
    race.dispose(_redBallNPC);
    _redBallNPC.mesh.traverse(child => {
      if (!child.isMesh) return;
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
        else child.material.dispose();
      }
    });
    scene.remove(_redBallNPC.mesh);
    _redBallNPC = null;
  }
  _objects.forEach(o => {
    scene.remove(o);
    o.traverse(child => {
      if (child.isInstancedMesh) child.dispose();
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
        else child.material.dispose();
      }
    });
  });
  _textures.forEach(t => t.dispose());
  if (_hexTex) { _hexTex.dispose(); _hexTex = null; _terrainMat.map = null; }
  wireframeGame.stop();
  _wireMindNPC = null;
  _anchorColumns = [];
  if (_terminalScreenMat) { _terminalScreenMat.dispose(); _terminalScreenMat = null; }
  if (_terminalSensor)    { scene.remove(_terminalSensor); _terminalSensor = null; }
  if (_sheepSensor)       { scene.remove(_sheepSensor); _sheepSensor = null; }
  if (_unregisterZone)    { _unregisterZone(); _unregisterZone = null; }
  if (_unregisterCage)    { _unregisterCage(); _unregisterCage = null; }
  removeVestige(_monolithNPC); _monolithNPC = null;
  _mainCage     = null;
  _creaturesNPC = null;
  disposePhotoZone();
  _vicieux?.dispose(); _vicieux = null;
  for (const npc of _ghostNpcs) {
    const idx = npcs.indexOf(npc);
    if (idx !== -1) npcs.splice(idx, 1);
  }
  _objects.length   = 0;
  _decoBalls.length = 0;
  _planets.length   = 0;
  _textures.length  = 0;
  _ghosts.length    = 0;
  _ghostNpcs.length = 0;
  if (_director) { _director.dispose(); _director = null; }
  if (_jukebox)  { _jukebox.dispose();  _jukebox  = null; }
  if (_mecano)   { _mecano.dispose();   _mecano   = null; }
  occupiedPositions.length = 0;
}

export function swapTrees() {}

export function updateLevel2(dt, playerPos) {
  const now = performance.now() / 1000;
  for (const p of _planets) {
    const angle = now * p.orbitSpeed + p.orbitPhase;
    const pos   = orbitPos(angle, p.orbitRadius, p.orbitTilt, p.axisAngle);
    p.group.position.set(pos.x, pos.y, pos.z);
    p.sphere.rotation.y += dt * 0.04;
  }
  for (const gh of _ghosts) {
    gh.phase += dt * 0.75;

    if (!gh.freed) {
      // Flottement dans la cage
      gh.group.position.y = gh.baseY + Math.sin(gh.phase) * 0.18;
      gh.group.rotation.y += dt * gh.rotSpeed;
    } else {
      // Errance libre après libération
      gh.turnTimer -= dt;
      if (gh.turnTimer <= 0) {
        gh.dir      += rr(-1.1, 1.1);
        gh.turnTimer = rr(1.5, 4);
      }
      const nx = gh.group.position.x + Math.sin(gh.dir) * gh.speed * dt;
      const nz = gh.group.position.z + Math.cos(gh.dir) * gh.speed * dt;
      if (Math.abs(nx) < 62 && Math.abs(nz) < 62) {
        gh.group.position.x = nx;
        gh.group.position.z = nz;
        gh.group.rotation.y = gh.dir;
      } else {
        gh.dir += Math.PI * 0.5;
      }
      gh.group.position.y = H(gh.group.position.x, gh.group.position.z)
                          + 1.1 + Math.sin(gh.phase) * 0.22;
    }

    waveTail(gh.tailData, gh.phase);
  }

  if (_marker) {
    const ring = _marker.userData.ring;
    ring.scale.setScalar(18 * (1 + 4 * _marker.userData.lock) * (1 + 0.06 * Math.sin(now * 2.2)));
    ring.material.rotation += dt * 0.25;
    ring.material.opacity = 0.55 + 0.35 * Math.sin(now * 2.2);
  }

  if (_wireMindNPC) {
    _wireMindNPC.mesh.userData.outer.rotation.y += dt * 0.4;
    _wireMindNPC.mesh.userData.outer.rotation.x += dt * 0.2;
    _wireMindNPC.mesh.userData.inner.rotation.y -= dt * 0.7;
  }

  wireframeGame.update(dt, playerPos);
}
