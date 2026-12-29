import * as THREE from 'three';
import { scene, rr, randStream, registerExclusionZone, isFreeSpot, occupiedPositions, enableShadows } from '../world.js';
import { terrainMesh_ } from '../world.js';
import { setDayTime, CYCLE } from '../sky.js';
import { setArrivalView } from '../player.js';
import { closeDialogue, npcs, makeRedBall } from '../npc.js';
import { unlockLevel } from '../idle.js';
import { announceTravel } from '../worldMap.js';
import { currentLevel } from '../levelManager.js';
import { save } from '../saveManager.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { initSonar, disposeSonar, addSonarTextNodes, getSonarRings } from '../minigames/sonar.js';
import { disposeSporeRain } from '../minigames/sporeRain.js';
import { initDesertWind, disposeDesertWind } from '../minigames/desertWind.js';
import { makeDirector } from '../director.js';
import { makeJukebox } from '../jukebox.js';
import { makeMecano } from '../mecano.js';
import { openSphereRouge6Dialogue } from '../sphereRouge.js';
import * as race from '../minigames/race.js';
import { MONOLOGUES, SONAR_NODES, SONAR_FIXED, SONAR_COMPLETION } from '../dialogues.js';
import { LV, storyNext } from '../levelIds.js';
import { dressDesert, undressDesert, setDesertCave } from './desertLook.js';

// Complétion sonar → débloque le niveau suivant de l'histoire (STORY_ORDER).
function _onSonarComplete() {
  unlockLevel(storyNext(LV.DESERT));
  announceTravel(storyNext(LV.DESERT));
  save(currentLevel);
}

// ── TERRAIN ───────────────────────────────────────────────────────────────────
function _rawH(x, z) {
  const wx = x + Math.sin(z * 0.23 + 1.1) * 10.0 + Math.sin(x * 0.14 + z * 0.08) * 5.5;
  const wz = z + Math.sin(x * 0.18 + 0.7) *  9.0 + Math.sin(z * 0.11 - x * 0.06) * 4.0;
  const d1 = Math.pow(Math.abs(Math.sin(wx * 0.09 + wz * 0.04)), 0.65) * 5.5;
  const d2 = Math.pow(Math.abs(Math.sin(wz * 0.08 - wx * 0.05)), 0.65) * 3.8;
  const d3 = Math.sin(x * 0.05 + z * 0.04) * 3.5;
  const d4 = Math.sin(x * 0.17 + z * 0.12) * 1.2;
  return d1 + d2 + d3 + d4 - 4.5;
}

export function swapTrees() {}

// Le brouillard est réécrit à chaque image par desertLook.js (ouvert jusqu'à l'horizon).
export const atmosphere = {
  fogColor: 0xDDB060,
  fogNear:  45,
  fogFar:   400,
};

export const defaultSeed = 8;
export const spawnPoint  = { x: -31.4, z: 6.2 }; // une crête : deux oasis, et le minaret au fond
export const spawnFacing = -1.17;
export const spawnClearRadius = 4;

const OASES = [
  { x:  7, z: -9 },
  { x: -13, z: 13 },
  { x:  17, z: 19 },
];

const OASIS_R       = 12.0;
const OASIS_INNER   =  6.5;
const RIAD          = { x: -28, z: -22 }; // garde la zone plate dans heightFn
const RIAD_R        = 20.0;
const RIAD_INNER    =  8.5;
const MINARET       = { x: 42, z: -45 };
const MINARET_R     = 14.0;
const MINARET_INNER =  5.0;
const CAVE          = { x: 58, z: 62 };
const CAVE_R        =  9.0;
const CAVE_INNER    =  4.0;
// Sous le dôme, sans que ça se voie du dehors : une dune remontait de 3 u dans la galerie.
const DOME          = { x: CAVE.x + CAVE.x / Math.hypot(CAVE.x, CAVE.z) * 6, z: CAVE.z + CAVE.z / Math.hypot(CAVE.x, CAVE.z) * 6 };
const DOME_R        =  9.2;
const DOME_INNER    =  6.5;

function _flatBlend(d, inner, outer) {
  if (d >= outer)  return 0;
  if (d <= inner)  return 1;
  return (1 + Math.cos(Math.PI * (d - inner) / (outer - inner))) * 0.5;
}

export function heightFn(x, z) {
  let y = _rawH(x, z);
  for (const o of OASES) {
    const d = Math.hypot(x - o.x, z - o.z);
    const b = _flatBlend(d, OASIS_INNER, OASIS_R);
    if (b > 0) y = y * (1 - b) + _rawH(o.x, o.z) * b;
  }
  const dr = Math.hypot(x - RIAD.x, z - RIAD.z);
  const br = _flatBlend(dr, RIAD_INNER, RIAD_R);
  if (br > 0) y = y * (1 - br) + _rawH(RIAD.x, RIAD.z) * br;
  const dm = Math.hypot(x - MINARET.x, z - MINARET.z);
  const bm = _flatBlend(dm, MINARET_INNER, MINARET_R);
  if (bm > 0) y = y * (1 - bm) + _rawH(MINARET.x, MINARET.z) * bm;
  const dc = Math.hypot(x - CAVE.x, z - CAVE.z);
  const bc = _flatBlend(dc, CAVE_INNER, CAVE_R);
  if (bc > 0) y = y * (1 - bc) + _rawH(CAVE.x, CAVE.z) * bc;
  const bd = _flatBlend(Math.hypot(x - DOME.x, z - DOME.z), DOME_INNER, DOME_R);
  if (bd > 0) y = y * (1 - bd) + _rawH(CAVE.x, CAVE.z) * bd;
  return y;
}

// ── PYLONES DE RÉSONANCE ──────────────────────────────────────────────────────
const _PYLONS = [
  { x: -30, z: -20 },  // accessible depuis le spawn (~26u)
  { x:  20, z: -45 },  // ~56u du précédent
  { x:  55, z: -10 },  // ~50u du précédent
  { x:  25, z:  35 },  // ~54u du précédent
  { x: -30, z:  50 },  // ~57u du précédent
];

const _objects = [];
const _dummy   = new THREE.Object3D();
let   _origTerrainMat = null;
let   _redBallNPC = null;

let _pylonActivated = 0;
let _director       = null;
let _mecano = null;
let _jukebox        = null;
let _pylonMeshes    = []; // [{ group, mat }]
let _pylonLight     = null; // une seule lampe, posée sur le pylône qui brille
let _pylonState     = []; // [{ revealed, activated, flashTimer }]
let _playerPos      = null;

let _cave          = null; // la galerie
let _caveOpen      = 0;    // 0 → 1
let _caveLight     = null;
let _portalHole    = null;
let _portalGlow    = null;
let _portalLight   = null;
let _portalPos     = null;
let _portalUsed    = false;
let _questPhase    = 'none'; // 'none' | 'cave_open'
let _zones         = [];

function _dispose(o) {
  o.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material) [].concat(c.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
  });
}

// ── PLACEMENT ─────────────────────────────────────────────────────────────────
// Ce fichier place, desertLook.js dessine. L'ordre et le nombre des tirages fixent le décor de chaque graine.
const _nearCenter = (x, z, r) => Math.abs(x) < r && Math.abs(z) < r;
const _nearOasis  = (x, z, r) => OASES.some(o => Math.hypot(x - o.x, z - o.z) < r);
const _nearRiad   = (x, z, r) => Math.hypot(x - RIAD.x, z - RIAD.z) < r;
// Écarté après tirage, pour ne rien décaler : une graine du dock peut en mettre dans le socle du minaret, ou sur la
// sonde et la caméra de l'arrivée (8 u derrière elle).
const ARRIVAL_CAM = { x: spawnPoint.x + Math.sin(spawnFacing) * 8, z: spawnPoint.z + Math.cos(spawnFacing) * 8 };
const _inTheWay   = p => Math.hypot(p.x - MINARET.x, p.z - MINARET.z) < 9 || [spawnPoint, ARRIVAL_CAM].some(q => Math.hypot(p.x - q.x, p.z - q.z) < 2 + (p.s ?? 0));

function placeRocks() {
  const rocks = [];
  for (let i = 0; i < 40; i++) {
    let x, z;
    do { x = rr(-55, 55); z = rr(-55, 55); } while (_nearCenter(x, z, 10) || _nearOasis(x, z, 7) || _nearRiad(x, z, 20));
    const s = rr(0.7, 3.2);
    _dummy.position.set(x, heightFn(x, z) + rr(-0.4, 0.1), z);
    _dummy.rotation.set(rr(0, Math.PI), rr(0, Math.PI * 2), 0);
    _dummy.scale.set(s * rr(0.8, 1.4), s * rr(0.35, 0.85), s * rr(0.8, 1.4));
    _dummy.updateMatrix();
    rocks.push({ x, z, s: Math.max(_dummy.scale.x, _dummy.scale.z), m: _dummy.matrix.clone() });
  }
  return rocks.filter(r => !_inTheWay(r));
}

function placeCacti() {
  const cacti = [];
  while (cacti.length < 30) {
    const x = rr(-52, 52), z = rr(-52, 52);
    if (_nearOasis(x, z, 9) || _nearCenter(x, z, 6) || _nearRiad(x, z, 20)) continue;
    cacti.push({ x, z });
  }
  for (const c of cacti) c.h = rr(2.2, 5.0);
  return cacti.filter(c => !_inTheWay(c));
}

// m : le tronc penché ; x, z : son pied, à 0,6 u du sol ; top : sa cime.
function _palm(px, pz) {
  const ground = heightFn(px, pz), tall = rr(5.0, 8.0), lean = rr(-0.10, 0.10);
  _dummy.position.set(px, ground + tall * 0.5, pz);
  _dummy.rotation.set(lean, rr(0, Math.PI * 2), lean * 0.5);
  _dummy.scale.set(1, tall, 1);
  _dummy.updateMatrix();
  const foot = new THREE.Vector3(0, 0.6 / tall - 0.5, 0).applyMatrix4(_dummy.matrix);
  return { x: foot.x, z: foot.z, top: ground + tall, m: _dummy.matrix.clone() };
}

function placeOasisPalms() {
  const palms = [];
  for (const oasis of OASES) for (let p = 0; p < 4; p++) {
    const angle = (p / 4) * Math.PI * 2 + rr(-0.3, 0.3), dist = rr(2.8, 4.5);
    palms.push(_palm(oasis.x + Math.cos(angle) * dist, oasis.z + Math.sin(angle) * dist));
    rr(0, 1); // l'ancienne couronne tirait son orientation ici
  }
  return palms;
}

function placeScatteredPalms() {
  const palms = [];
  for (let k = 0; palms.length < 7 && k < 2000; k++) {
    const x = rr(-55, 55), z = rr(-55, 55);
    if (_nearCenter(x, z, 10) || _nearOasis(x, z, 12) || _nearRiad(x, z, 18)) continue;
    palms.push(_palm(x, z));
    rr(0, 1);
  }
  return palms.filter(p => !_inTheWay(p));
}

// ── PYLONE DE RÉSONANCE ───────────────────────────────────────────────────────
function _buildPylon(x, z) {
  const y = heightFn(x, z);
  const g = new THREE.Group();

  const mat = new THREE.MeshPhongMaterial({
    color: 0x1E2530,
    emissive: 0x3355AA,
    emissiveIntensity: 0,
    transparent: true,
    opacity: 0,
    flatShading: true,
    shininess: 30,
  });

  const M = (geo, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(px, py, pz);
    m.rotation.set(rx, ry, rz);
    g.add(m);
  };

  // ── 4 jambes évasées (base large, convergent vers le fût) ─────────────────
  for (let i = 0; i < 4; i++) {
    const a  = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const bx = Math.cos(a), bz = Math.sin(a);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 3.4, 4), mat);
    leg.position.set(bx * 0.88, 1.7, bz * 0.88);
    leg.rotation.x =  bz * 0.30;
    leg.rotation.z = -bx * 0.30;
    g.add(leg);
  }

  // ── Fût : 4 montants fins légèrement convergents ───────────────────────────
  for (let i = 0; i < 4; i++) {
    const a  = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const bx = Math.cos(a), bz = Math.sin(a);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.030, 5.0, 4), mat);
    post.position.set(bx * 0.20, 5.2, bz * 0.20);
    post.rotation.x = -bz * 0.035;
    post.rotation.z =  bx * 0.035;
    g.add(post);
  }

  // ── Traverses horizontales (bras porte-câbles) ────────────────────────────
  M(new THREE.BoxGeometry(5.0, 0.07, 0.07), 0, 7.8, 0);   // haut (le plus large)
  M(new THREE.BoxGeometry(3.4, 0.07, 0.07), 0, 6.6, 0);   // milieu
  M(new THREE.BoxGeometry(2.0, 0.07, 0.07), 0, 5.4, 0);   // bas

  // Diagonales de renfort du bras haut (forme Y)
  for (const sx of [-1, 1]) {
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.0, 4), mat);
    br.position.set(sx * 1.1, 7.35, 0);
    br.rotation.z = sx * 0.44;
    g.add(br);
  }

  // ── Pointe ────────────────────────────────────────────────────────────────
  M(new THREE.CylinderGeometry(0.022, 0.038, 1.8, 4), 0, 8.85, 0);

  g.position.set(x, y, z);
  g.visible = false;
  scene.add(g);
  _objects.push(g);

  return { group: g, mat };
}

function buildPylons() {
  _pylonMeshes    = [];
  _pylonState     = _PYLONS.map(() => ({ revealed: false, activated: false, flashTimer: 0 }));
  _pylonActivated = 0;
  for (const { x, z } of _PYLONS) {
    _pylonMeshes.push(_buildPylon(x, z));
  }
  _pylonLight = new THREE.PointLight(0x4488CC, 0, 14);
  scene.add(_pylonLight); _objects.push(_pylonLight);
}

// ── INTÉRIEUR DE LA CAVERNE ───────────────────────────────────────────────────
function _buildCaveInterior(grp, cx, cz, sinA, cosA) {
  const DEPTH = 11, W = 3.8, H = 4.0;
  const rockMat = new THREE.MeshPhongMaterial({ color: 0x6B4A34, flatShading: true, shininess: 2 });

  const wallGeo = new THREE.BoxGeometry(1.4, H, DEPTH);
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(wallGeo, rockMat);
    w.position.set(sx * (W / 2 + 0.7), H / 2, -DEPTH / 2);
    grp.add(w);
  }
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(W + 2.8, 0.9, DEPTH), rockMat);
  ceil.position.set(0, H + 0.45, -DEPTH / 2);
  grp.add(ceil);
  const back = new THREE.Mesh(new THREE.BoxGeometry(W + 1.8, H, 0.9), rockMat);
  back.position.set(0, H / 2, -DEPTH - 0.45);
  grp.add(back);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 1.8, DEPTH),
    new THREE.MeshPhongMaterial({ color: 0x8A6644, flatShading: true })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.01, -DEPTH / 2);
  grp.add(floor);

  const goldMat = new THREE.MeshPhongMaterial({
    color: 0xFFAA00, emissive: 0x552200, emissiveIntensity: 0.65, flatShading: true, shininess: 60,
  });
  const treasureIM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), goldMat, 22);
  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * 1.3;
    const s = 0.10 + Math.random() * 0.25;
    _dummy.position.set(Math.cos(a) * r, s * 0.5, -(DEPTH - 1.2) + Math.random() * 0.6);
    _dummy.rotation.set(rr(0, Math.PI), rr(0, Math.PI), 0);
    _dummy.scale.setScalar(s);
    _dummy.updateMatrix();
    treasureIM.setMatrixAt(i, _dummy.matrix);
  }
  treasureIM.instanceMatrix.needsUpdate = true;
  grp.add(treasureIM);

  const pDepth = DEPTH - 1.2;
  _portalPos = { x: cx + pDepth * sinA, z: cz + pDepth * cosA };

  const holeMat = new THREE.MeshBasicMaterial({ color: 0x000000, depthWrite: true });
  _portalHole = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), holeMat);
  _portalHole.rotation.x = -Math.PI / 2;
  _portalHole.position.set(0, 0.04, -pDepth);
  _portalHole.visible = false;
  grp.add(_portalHole);

  const glowRingMat = new THREE.MeshBasicMaterial({
    color: 0xFFCC44, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  _portalGlow = new THREE.Mesh(new THREE.RingGeometry(1.1, 3.5, 24), glowRingMat);
  _portalGlow.rotation.x = -Math.PI / 2;
  _portalGlow.position.set(0, 0.05, -pDepth);
  grp.add(_portalGlow);

  _portalLight = new THREE.PointLight(0xFFAA22, 0, 18);
  _portalLight.position.set(0, 1.2, -pDepth);
  grp.add(_portalLight);
}

// ── ENTRÉE DE LA CAVERNE ──────────────────────────────────────────────────────
// La galerie seule : le dôme, la porte ronde et ses lampes sont dans desertLook.js, dans le même repère.
function buildCaveEntrance() {
  const cx = CAVE.x, cz = CAVE.z;
  const len  = Math.sqrt(cx * cx + cz * cz);
  const grp  = _cave = new THREE.Group();
  grp.position.set(cx, heightFn(cx, cz), cz);
  grp.rotation.y = Math.atan2(cx, cz) + Math.PI;
  scene.add(grp); _objects.push(grp);

  _caveLight = new THREE.PointLight(0xFF7722, 0, 18);
  _caveLight.position.set(0, 2.6, -3.5);
  grp.add(_caveLight);

  _buildCaveInterior(grp, cx, cz, cx / len, cz / len);
  enableShadows(grp);
}

// ── LOAD / UNLOAD ─────────────────────────────────────────────────────────────
// Les pylônes sont à 50 u les uns des autres : on n'en voit jamais briller deux de près.
function _lightPylon(i, k) {
  if (k <= _pylonLight.intensity) return;
  _pylonLight.intensity = k;
  _pylonLight.position.copy(_pylonMeshes[i].group.position); _pylonLight.position.y += 5;
}

export function updateDesertQuest(playerPos) {
  _playerPos = playerPos;
}

export function animateDesert(dt) {
  if (!_cave) return;

  // ── Pylônes — révélation par ring sonar ────────────────────────────────────
  const rings        = getSonarRings();
  const nextRevealIdx = _pylonActivated;

  if (nextRevealIdx < _PYLONS.length && !_pylonState[nextRevealIdx].revealed) {
    const target = _PYLONS[nextRevealIdx];
    for (const ring of rings) {
      // Pylône 0 : révélable depuis n'importe où.
      // Pylône N>0 : le joueur doit être sur le pylône N-1 (≤5u) pour que le ring révèle le suivant.
      if (nextRevealIdx > 0) {
        const prev = _PYLONS[nextRevealIdx - 1];
        if (Math.hypot(ring.px - prev.x, ring.pz - prev.z) > 5) continue;
      }
      const dist = Math.hypot(target.x - ring.px, target.z - ring.pz);
      if (Math.abs(ring.radius - dist) < 3) {
        _pylonState[nextRevealIdx].revealed   = true;
        _pylonState[nextRevealIdx].flashTimer = 2.5;
        _pylonMeshes[nextRevealIdx].group.visible = true;
      }
    }
  }

  // ── Pylônes — animation + activation ──────────────────────────────────────
  const now = performance.now() / 1000;
  _pylonLight.intensity = 0;
  for (let i = 0; i < _pylonMeshes.length; i++) {
    const ps = _pylonState[i];
    const pm = _pylonMeshes[i];
    if (!pm.group.visible) continue;

    if (ps.activated) {
      pm.mat.emissiveIntensity = 0.28 + Math.sin(now * 1.4 + i) * 0.08;
      if (_playerPos && Math.hypot(_playerPos.x - _PYLONS[i].x, _playerPos.z - _PYLONS[i].z) < 30) _lightPylon(i, 0.5 + Math.sin(now * 1.4 + i) * 0.15);
      continue;
    }

    if (!ps.revealed) continue;

    if (ps.flashTimer > 0) {
      ps.flashTimer -= dt;
      pm.mat.opacity           = Math.min(1, pm.mat.opacity + 8 * dt);
      pm.mat.emissiveIntensity = 1.0 + Math.sin(now * 9) * 0.6;
      _lightPylon(i, 4.0);
    } else {
      // Flash expiré sans activation — fondu et reset invisible
      pm.mat.opacity           = Math.max(0, pm.mat.opacity - 2.5 * dt);
      pm.mat.emissiveIntensity = Math.max(0, pm.mat.emissiveIntensity - 3 * dt);
      _lightPylon(i, pm.mat.opacity);
      if (pm.mat.opacity <= 0) {
        pm.group.visible = false;
        ps.revealed      = false;
      }
    }

    // Activation par proximité — uniquement le prochain pylône de la chaîne
    if (_playerPos && i === _pylonActivated) {
      const dx = _playerPos.x - _PYLONS[i].x;
      const dz = _playerPos.z - _PYLONS[i].z;
      if (dx * dx + dz * dz < 3.5 * 3.5) {
        ps.activated             = true;
        pm.mat.transparent       = false;
        pm.mat.opacity           = 1;
        pm.mat.emissiveIntensity = 0.28;
        _pylonActivated++;

        if (_pylonActivated >= _PYLONS.length) {
          _questPhase = 'cave_open';
          triggerMonologue(MONOLOGUES.l6_cave_open, 'l6_cave_open');
        } else {
          triggerMonologue(
            MONOLOGUES.l6_pylon(_pylonActivated, _PYLONS.length),
            `l6_pylon_${_pylonActivated}`
          );
        }
      }
    }
  }

  // ── Caverne — animation d'ouverture ───────────────────────────────────────
  _caveOpen = Math.min(1, _caveOpen + (_questPhase === 'cave_open' ? dt * 0.35 : 0));
  setDesertCave(_pylonActivated, _caveOpen);
  if (_questPhase === 'cave_open') {
    _caveLight.intensity = Math.min(_caveLight.intensity + dt * 6, 16);

    if (_portalHole && !_portalHole.visible) _portalHole.visible = true;
    if (_portalGlow) {
      const tgt = 0.88 + Math.sin(now * 2.2) * 0.10;
      _portalGlow.material.opacity += (tgt - _portalGlow.material.opacity) * Math.min(dt * 2.5, 1);
      const s = 1 + Math.sin(now * 1.6) * 0.07;
      _portalGlow.scale.setScalar(s);
    }
    if (_portalLight) _portalLight.intensity = (_portalGlow?.material.opacity ?? 0) * 5.5;


    if (!_portalUsed && _playerPos && _portalPos) {
      const dx = _playerPos.x - _portalPos.x, dz = _playerPos.z - _portalPos.z;
      if (dx * dx + dz * dz < 2.5 * 2.5) { _portalUsed = true; window._loadLevel?.(LV.CAVE); }
    }
  }
}

export function load() {
  triggerMonologue(MONOLOGUES.l6_arrival, 'l6_arrival');
  setDayTime(0.42 * CYCLE);
  setArrivalView({ phi: .2, dist: 8, lift: 1.5 }); // regard relevé : le minaret entier dans le cadre
  _origTerrainMat       = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });

  randStream('Rocks');          const rocks = placeRocks();
  randStream('Cacti');          const cacti = placeCacti();
  randStream('Palms');          const palms = placeOasisPalms();
  randStream('ScatteredPalms'); palms.push(...placeScatteredPalms());
  randStream('Oases');          const oases = OASES.map(o => ({ ...o, r: rr(2.8, 4.2) }));
  for (const p of [...rocks, ...cacti, ...palms]) occupiedPositions.push({ x: p.x, z: p.z });
  buildCaveEntrance();
  buildPylons();
  // Rien ne se pose dans l'eau, contre le minaret ou le dôme.
  _zones = [...OASES.map(o => registerExclusionZone(o.x, o.z, 5.5)), registerExclusionZone(MINARET.x, MINARET.z, 8), registerExclusionZone(CAVE.x, CAVE.z, 9), registerExclusionZone(DOME.x, DOME.z, 11)];
  randStream('pnj');
  // Directeur proche du spawn, jukebox plus loin — règle du 28/09, appliquée
  // à tous les niveaux (director.js/jukebox.js opts.near/opts.far).
  _director = makeDirector(3, { near: true }); // circuit Désert
  _jukebox  = makeJukebox(4, { far: true });
  randStream('mecano');
  _mecano   = makeMecano();

  randStream('sphere');
  let rbx, rbz;
  do { rbx = rr(-55, 55); rbz = rr(-55, 55); } while (!isFreeSpot(rbx, rbz, 8));
  _redBallNPC = makeRedBall(rbx, rbz, 4);
  _redBallNPC.customOpen = openSphereRouge6Dialogue; // dialogue à choix — révélation de lore, voir sphereRouge.js

  dressDesert({ heightFn, rawH: _rawH, spawn: { ...spawnPoint, yaw: spawnFacing }, oases, minaret: MINARET, dome: DOME, cave: _cave, palms, cacti, rocks, avoid: [...npcs.map(n => n.mesh.position), ..._PYLONS] });
  initDesertWind();
  // Points du sonar : au hasard, donc après tout le décor.
  randStream('sonar');
  initSonar({
    heightFn,
    color: 0xFFAA44,
    hardcore: 'sonar-hardcore-desert',
    pitch: [0.3, 0.3, -4.08], // pings sur F# (desert.mp3 en F#, −6 cents)
    nodes: [
      { text: SONAR_FIXED.desert[0], reward: 1600 },
      { text: SONAR_FIXED.desert[1], reward: 1600 },
      { text: SONAR_FIXED.desert[2], reward: 1600 },
      { text: SONAR_FIXED.desert[3], reward: 1600 },
    ],
    completion: { text: SONAR_COMPLETION.desert, reward: 1600 },
    onComplete: _onSonarComplete,
  });
  addSonarTextNodes(SONAR_NODES.desert);
}

export function unload() {
  setArrivalView(null);
  clearAmbientPool();
  disposeSonar();
  disposeSporeRain();
  disposeDesertWind();
  closeDialogue();

  _questPhase        = 'none';
  _playerPos         = null;
  _pylonActivated    = 0;
  _pylonMeshes       = [];
  _pylonState        = [];
  _pylonLight        = null;
  _cave              = null;
  _caveOpen          = 0;
  _caveLight         = null;
  _portalHole        = null;
  _portalGlow        = null;
  _portalLight       = null;
  _portalPos         = null;
  _portalUsed        = false;

  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }
  undressDesert();
  _objects.forEach(o => { _dispose(o); scene.remove(o); });
  _objects.length = 0;
  if (_director) { _director.dispose(); _director = null; }
  if (_jukebox)  { _jukebox.dispose();  _jukebox  = null; }
  if (_mecano)   { _mecano.dispose();   _mecano   = null; }
  occupiedPositions.length = 0;
  _zones.forEach(z => z()); _zones = [];


  if (_redBallNPC) {
    race.dispose(_redBallNPC);
    _dispose(_redBallNPC.mesh);
    scene.remove(_redBallNPC.mesh);
    const i = npcs.indexOf(_redBallNPC); if (i >= 0) npcs.splice(i, 1);
    _redBallNPC = null;
  }
}
