import * as THREE from 'three';
import { rr, isFreeSpot, occupiedPositions, scene, H, registerExclusionZone } from '../world.js';
export { H as heightFn };
import { terrainMesh_ } from '../world.js';
import { makeColumn } from '../objects.js';
import { makeRedBall, npcs } from '../npc.js';
import * as race           from '../minigames/race.js';
import * as catchGame      from '../minigames/catch.js';
import * as memoryGame     from '../minigames/memory.js';
import * as wireframeGame  from '../minigames/wireframe.js';
import { openTerminus, isTerminusOpen } from '../minigames/terminus.js';
import { addData, showFlash, unlockLevel } from '../idle.js';
import { refreshPortalLocks } from '../portals.js';
import { getLastMainLevel, currentLevel } from '../levelManager.js';
import { save } from '../saveManager.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { spawnPriest, removePriest } from '../priest.js';
import { initSonar, disposeSonar, addSonarTextNodes } from '../minigames/sonar.js';
import { makeMonolith, removeVestige } from '../vestiges.js';
import { makeDirector } from '../director.js';
import { makeJukebox } from '../jukebox.js';
import { DIALOGUES, MONOLOGUES, VESTIGES, SONAR_NODES, SONAR_FIXED, SONAR_COMPLETION, ARIA, MISC } from '../dialogues.js';

// Complétion sonar → débloque le portail vers level6 (LEVELS[4]).
function _onSonarComplete() {
  unlockLevel(4);
  refreshPortalLocks(getLastMainLevel());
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
const _decoBalls = [];
const _planets   = [];
const _textures  = [];
let _origTerrainMat   = null;
let _redBallNPC       = null;
let _director         = null;
let _jukebox          = null;
let _wireMindNPC      = null;
let _hexTex           = null;
let _priestNPC        = null;
let _monolithNPC      = null;
let _monolithNPC2     = null;
let _priestTimer      = null;
let _anchorColumns    = [];
let _terminalScreenMat = null;
let _terminalSensor   = null;
let _stoneSensor      = null;
let _terminalWon      = false;
let _unregisterZone   = null;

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

const GHOST_COLS         = [0xF0EEFF, 0xEEF4FF, 0xFFEEF5, 0xEEFFF8, 0xFFF5EE, 0xF5F0FF];
const GHOST_FREE_REWARD   = 20000;
const CAGE_CX             = 8;
const CAGE_CZ             = 6;
const CAGE_R              = 4.0;
const CAGE_H              = 5.0;
const _ghosts             = [];
const _ghostNpcs          = [];
let   _mainCage           = null;

// ── RITUEL DE LIBÉRATION — Simon-like : les fantômes s'illuminent dans un ordre
// fixe en boucle ; le joueur doit reproduire cet ordre en s'approchant de chacun
// avant la fin du minuteur. Toucher un fantôme hors-séquence, ou dépasser le
// temps, renvoie à la démonstration (voir _ritualFail). Même schéma que
// minigames/memory.js (S_SHOWING / S_INPUT), adapté aux fantômes de la cage.
const RITUAL_TOUCH_RADIUS  = 1.8;
const RITUAL_SHOW_DURATION = 0.55;
const RITUAL_SHOW_GAP      = 0.20;
const RITUAL_INPUT_TIMEOUT = 22;
let   _ritualActive    = false;
let   _ritualSeq       = [];
let   _ritualPhase      = 'showing'; // 'showing' | 'input'
let   _ritualShowPhase  = 'on';
let   _ritualShowTimer  = 0;
let   _ritualCycleIdx   = 0;
let   _ritualNextIdx    = 0;
let   _ritualCaught     = 0;
let   _ritualInputTimer = 0;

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
  const bodyCol = GHOST_COLS[Math.floor(Math.random() * GHOST_COLS.length)];
  const scale   = rr(0.72, 1.05);
  const g       = new THREE.Group();

  const bodyMat = new THREE.MeshPhongMaterial({
    color: bodyCol, emissive: bodyCol, emissiveIntensity: 0.06,
    flatShading: true, transparent: true, opacity: 0.93,
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 9, 7), bodyMat);
  body.scale.y = 0.88;
  g.add(body);

  const tailMat  = new THREE.MeshPhongMaterial({ color: bodyCol, flatShading: true, transparent: true, opacity: 0.70 });
  const tailData = [];
  for (let t = 0; t < 3; t++) {
    const tb = new THREE.Mesh(new THREE.SphereGeometry(0.16 - t * 0.03, 5, 4), tailMat);
    tb.position.set((t - 1) * 0.22, -0.44 - t * 0.14, 0);
    tb.scale.y = 0.6;
    g.add(tb);
    tailData.push(tb);
  }

  const eyeGeo = new THREE.SphereGeometry(0.13, 7, 6);
  const eyeMat = new THREE.MeshPhongMaterial({ color: 0x111122, shininess: 80 });
  const eyeL   = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.15, 0.05, 0.34);
  g.add(eyeL);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set( 0.15, 0.05, 0.34);
  g.add(eyeR);

  const hlGeo = new THREE.SphereGeometry(0.048, 4, 3);
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF });
  const hlL   = new THREE.Mesh(hlGeo, hlMat);
  hlL.position.set(-0.10, 0.10, 0.44);
  g.add(hlL);
  const hlR = new THREE.Mesh(hlGeo, hlMat);
  hlR.position.set( 0.20, 0.10, 0.44);
  g.add(hlR);

  const blushGeo = new THREE.CircleGeometry(0.10, 10);
  const blushMat = new THREE.MeshBasicMaterial({ color: 0xFF99AA, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
  const blushL   = new THREE.Mesh(blushGeo, blushMat);
  blushL.position.set(-0.28, -0.06, 0.28);
  blushL.rotation.y = 0.5;
  g.add(blushL);
  const blushR = new THREE.Mesh(blushGeo, blushMat);
  blushR.position.set( 0.28, -0.06, 0.28);
  blushR.rotation.y = -0.5;
  g.add(blushR);

  const x     = cx + Math.cos(angle) * r;
  const z     = cz + Math.sin(angle) * r;
  const baseY = H(cx, cz) + floatH;

  g.scale.setScalar(scale);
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

  const npc = {
    mesh: anchor,
    name: 'Fantômes',
    lines: DIALOGUES.l2_fantomes,
    lineIndex: 0,
    visible: true,
  };
  npc.onDialogueEnd = () => { if (!_ritualActive && _mainCage) _startRitual(); };
  npcs.push(npc);
  _ghostNpcs.push(npc);

  _ritualActive = false;
  _ritualSeq    = [];
}

function _startRitual() {
  _ritualActive    = true;
  _ritualSeq       = [..._ghosts].sort(() => Math.random() - 0.5);
  _ritualCycleIdx  = 0;
  _ritualShowPhase = 'on';
  _ritualShowTimer = RITUAL_SHOW_DURATION;
  _ritualCaught    = 0;
  _ritualPhase     = 'showing';
  _ritualLight(_ritualSeq[0]);
  showFlash(MISC.ghostRitualStart, true);
}

function _ritualLight(gh) {
  gh.mat.emissiveIntensity = 1.4;
  gh.group.scale.setScalar(gh.baseScale * 1.35);
}

function _ritualDim(gh) {
  gh.mat.emissiveIntensity = 0.06;
  gh.group.scale.setScalar(gh.baseScale);
}

function _ritualTouching(gh, playerPos) {
  const dx = playerPos.x - gh.group.position.x;
  const dz = playerPos.z - gh.group.position.z;
  return Math.sqrt(dx * dx + dz * dz) < RITUAL_TOUCH_RADIUS && gh.group.position.y < playerPos.y + 3.5;
}

function _ritualFail() {
  for (const gh of _ritualSeq) _ritualDim(gh);
  _ritualCycleIdx  = 0;
  _ritualShowPhase = 'on';
  _ritualShowTimer = RITUAL_SHOW_DURATION;
  _ritualCaught    = 0;
  _ritualPhase     = 'showing';
  _ritualLight(_ritualSeq[0]);
  showFlash(MISC.ghostRitualFail, true);
}

function _updateRitual(dt, playerPos) {
  if (!_ritualActive) return;

  if (_ritualPhase === 'showing') {
    _ritualShowTimer -= dt;
    if (_ritualShowTimer <= 0) {
      if (_ritualShowPhase === 'on') {
        _ritualDim(_ritualSeq[_ritualCycleIdx]);
        _ritualShowPhase = 'off';
        _ritualShowTimer = RITUAL_SHOW_GAP;
      } else {
        _ritualCycleIdx  = (_ritualCycleIdx + 1) % _ritualSeq.length;
        _ritualShowPhase = 'on';
        _ritualShowTimer = RITUAL_SHOW_DURATION;
        _ritualLight(_ritualSeq[_ritualCycleIdx]);
      }
    }

    // Toucher n'importe quel fantôme de la séquence démarre la reproduction
    // à partir de sa position dans l'ordre (la boucle est cyclique, pas de
    // point de départ fixe — comme minigames/memory.js).
    for (let i = 0; i < _ritualSeq.length; i++) {
      if (_ritualTouching(_ritualSeq[i], playerPos)) {
        _ritualDim(_ritualSeq[_ritualCycleIdx]);
        _ritualNextIdx    = (i + 1) % _ritualSeq.length;
        _ritualCaught     = 1;
        _ritualInputTimer = RITUAL_INPUT_TIMEOUT;
        _ritualPhase      = 'input';
        showFlash(MISC.ghostRitualProgress(1, _ritualSeq.length), true);
        break;
      }
    }
    return;
  }

  // _ritualPhase === 'input'
  _ritualInputTimer -= dt;
  if (_ritualInputTimer <= 0) { _ritualFail(); return; }

  const target = _ritualSeq[_ritualNextIdx];
  if (_ritualTouching(target, playerPos)) {
    _ritualLight(target);
    setTimeout(() => _ritualDim(target), 260);
    _ritualCaught++;
    if (_ritualCaught >= _ritualSeq.length) {
      _ritualActive = false;
      freeAllGhosts(GHOST_FREE_REWARD);
    } else {
      _ritualNextIdx = (_ritualNextIdx + 1) % _ritualSeq.length;
      showFlash(MISC.ghostRitualProgress(_ritualCaught, _ritualSeq.length), true);
    }
    return;
  }

  // Toucher un fantôme hors-séquence pendant la reproduction = échec immédiat
  for (const gh of _ghosts) {
    if (gh === target) continue;
    if (_ritualTouching(gh, playerPos)) { _ritualFail(); return; }
  }
}

export function freeAllGhosts(candyReward) {
  if (!_mainCage) return;
  scene.remove(_mainCage);
  _mainCage.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material)  c.material.dispose();
  });
  _mainCage = null;
  for (const gh of _ghosts) gh.freed = true;
  if (candyReward > 0) {
    addData(candyReward);
    showFlash(`+${candyReward} DATA`, true);
  }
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
  const mat = new THREE.PointsMaterial({ color: 0xCCDDFF, size: 1.3, sizeAttenuation: true,
    transparent: true, opacity: 0.9 });
  mat.fog = false;
  add(new THREE.Points(geo, mat));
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
    mesh: g, name: 'L\'Entité',
    lines: DIALOGUES.l2_entite,
    lineIndex: 0, type: 'immobile', visible: true,
    gameModule: null, raceState: null, fogState: null, pacteState: null,
  };
  _wireMindNPC.onDialogueEnd = () => {
    triggerMonologue(MONOLOGUES.l2_entity, 'l2_entity');
    wireframeGame.load([
      ..._anchorColumns,
      _decoBalls[10],
      _decoBalls[45],
      _decoBalls[90],
      _decoBalls[140],
    ]);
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
  scene.add(_terminalSensor);
  _unregisterZone = registerExclusionZone(tx, tz, 6);

  const prompt = _terminalWon ? ARIA_PROMPT_POSTGAIN : ARIA_PROMPT;
  const termNPC = {
    mesh: _terminalSensor, name: 'Terminal',
    lines: [], lineIndex: 0, visible: true,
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

  const sx = tx + 3.5, sz = tz - 2.5;
  const sy = H(sx, sz);
  const stoneMat = new THREE.MeshPhongMaterial({ color: 0x887766, flatShading: true });
  const stoneMesh = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.18), stoneMat);
  stoneMesh.rotation.y = -0.6;
  stoneMesh.position.set(sx, sy + 0.22, sz);
  add(stoneMesh);

  _stoneSensor = new THREE.Object3D();
  _stoneSensor.position.set(sx, sy + 0.5, sz);
  scene.add(_stoneSensor);
  const stoneNPC = {
    mesh: _stoneSensor, name: 'Pierre gravée',
    lines: DIALOGUES.l2_pierre_gravee,
    lineIndex: 0, visible: true,
  };
  npcs.push(stoneNPC);
  _ghostNpcs.push(stoneNPC);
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
  triggerMonologue(MONOLOGUES.l2_arrival, 'l2_arrival');
  const delay = 30000 + Math.random() * 60000;
  _priestTimer = setTimeout(() => { _priestNPC = spawnPriest(1, H); }, delay);
  initSonar({
    heightFn: H,
    color: 0x4488FF,
    nodes: [
      { x:  30, z: -25, text: SONAR_FIXED.level2[0], reward: 1000 },
      { x: -38, z:  12, text: SONAR_FIXED.level2[1], reward: 1000 },
      { x:  15, z:  45, text: SONAR_FIXED.level2[2], reward: 1000 },
      { x: -22, z: -48, text: SONAR_FIXED.level2[3], reward: 1000 },
    ],
    completion: { text: SONAR_COMPLETION.level2, reward: 1000 },
    onComplete: _onSonarComplete,
  });
  addSonarTextNodes(SONAR_NODES.level2);
  _monolithNPC  = makeMonolith(-20, -32, H, VESTIGES.l2_monolith_1);
  _monolithNPC2 = makeMonolith( 15,  30, H, VESTIGES.l2_monolith_2);
  _buildTerminal();

  _origTerrainMat         = terrainMesh_.material;
  _hexTex                 = makeGroundTexture();
  _terrainMat.map         = _hexTex;
  _terrainMat.needsUpdate = true;
  terrainMesh_.material   = _terrainMat;

  makeStarfield();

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

  for (let i = 0; i < 200; i++) {
    const x = rr(-70, 70), z = rr(-70, 70);
    const r = rr(0.2, 1.8), dy = rr(0, 7);
    const col = COLS[Math.floor(Math.random() * COLS.length)];
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(r, 24, 16),
      new THREE.MeshPhongMaterial({ color: col, emissive: col, emissiveIntensity: 0.12, flatShading: true })
    );
    ball.position.set(x, H(x, z) + r + dy, z);
    add(ball);
    _decoBalls.push(ball);
    occupiedPositions.push({ x, z });
  }

  _anchorColumns = [];
  for (let i = 0; i < 15; i++) {
    const { x, z } = findFreeSpot(-65, 65, 3);
    const col = makeColumn(x, z, H);
    add(col);
    if (i < 2) _anchorColumns.push(col);
  }

  makeGhosts();

  _redBallNPC = makeRedBall(-38, 38, 3);
  catchGame.load();
  memoryGame.load(_decoBalls);
  makeWireMind();
  _director = makeDirector(-1);
  _jukebox  = makeJukebox(3);
}

export function unload(_scene) {
  clearAmbientPool();
  disposeSonar();
  clearTimeout(_priestTimer);
  removePriest(_priestNPC);
  _priestNPC = null;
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
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
        else child.material.dispose();
      }
    });
  });
  _textures.forEach(t => t.dispose());
  if (_hexTex) { _hexTex.dispose(); _hexTex = null; _terrainMat.map = null; }
  catchGame.stop();
  memoryGame.stop();
  wireframeGame.stop();
  _wireMindNPC = null;
  _anchorColumns = [];
  if (_terminalScreenMat) { _terminalScreenMat.dispose(); _terminalScreenMat = null; }
  if (_terminalSensor)    { scene.remove(_terminalSensor); _terminalSensor = null; }
  if (_stoneSensor)       { scene.remove(_stoneSensor); _stoneSensor = null; }
  if (_unregisterZone)    { _unregisterZone(); _unregisterZone = null; }
  removeVestige(_monolithNPC);  _monolithNPC  = null;
  removeVestige(_monolithNPC2); _monolithNPC2 = null;
  _mainCage     = null;
  _ritualActive = false;
  _ritualSeq    = [];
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
  _updateRitual(dt, playerPos);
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

    // Queue qui ondule
    for (let t = 0; t < gh.tailData.length; t++) {
      gh.tailData[t].position.x = (t - 1) * 0.22 + Math.sin(gh.phase * 1.2 + t) * 0.08;
      gh.tailData[t].position.y = -0.44 - t * 0.14 + Math.sin(gh.phase + t * 1.1) * 0.05;
    }
  }

  if (_wireMindNPC) {
    _wireMindNPC.mesh.userData.outer.rotation.y += dt * 0.4;
    _wireMindNPC.mesh.userData.outer.rotation.x += dt * 0.2;
    _wireMindNPC.mesh.userData.inner.rotation.y -= dt * 0.7;
  }

  catchGame.update(dt, playerPos);
  memoryGame.update(dt, playerPos);
  wireframeGame.update(dt, playerPos);
}
