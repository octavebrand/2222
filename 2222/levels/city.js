import * as THREE from 'three';
import { rand, randStream, rr, rp, occupiedPositions, scene, terrainMesh_, _dummy, registerExclusionZone, isFreeSpot } from '../world.js';
import { npcs, makeRedBall } from '../npc.js';
import { setArrivalView, setCamPhi, resetCamPhi, setPhiRangeOverride, setCamDistOverride } from '../player.js';
import * as pacte from '../minigames/pacte.js';
import * as race  from '../minigames/race.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { initSonar, disposeSonar, addSonarTextNodes } from '../minigames/sonar.js';
import { makeMonolith, removeVestige } from '../vestiges.js';
import { makeDirector } from '../director.js';
import { makeJukebox } from '../jukebox.js';
import { makeMecano } from '../mecano.js';
import { addBoxCollider, clearColliders } from '../collision.js';
import { unlockDayTime } from '../sky.js';
import { dressCity, undressCity, setCitySpiral, setCityDoor } from './cityLook.js';
import { setTravelBlocked, announceTravel } from '../worldMap.js';
import { createHudSlot, removeHudSlot } from '../minigames/index.js';
import { initSortie, updateSortie, finishSortie, disposeSortie } from '../minigames/sortie.js';
import { upgrades, unlockLevel } from '../idle.js';
import { DIALOGUES, MONOLOGUES, VESTIGES, SONAR_NODES, SONAR_FIXED, SONAR_COMPLETION } from '../dialogues.js';
import { currentLevel, getLevelSeed } from '../levelManager.js';
import { save } from '../saveManager.js';
import { LV, storyNext } from '../levelIds.js';

// Complétion sonar → débloque le niveau suivant de l'histoire (STORY_ORDER).
function _onSonarComplete() {
  unlockLevel(storyNext(LV.CITY));
  announceTravel(storyNext(LV.CITY));
  save(currentLevel);
}

// LV.RESTAURANT = levels/levelRestaurant.js — un vrai petit bâtiment-vitrine dans
// la ville (pas un portail générique), échelle humaine pour trancher avec les
// tours, proche du spawn pour être facile à trouver. Zone réservée avant le
// placement des tours/blocs pour ne pas être noyée dedans.
const RESTAURANT_POS   = { x: 10, z: -26 };

// "Minijeu" vue de haut — pas un niveau à part : l'Hôte du restaurant appelle
// enterGtaView() puis recharge ce level (index 5) tel quel, juste avec la
// caméra basculée quasi à la verticale (léger angle gardé pour lire la
// perspective, façon GTA1/2 moderne). Le flag est consommé une seule fois par
// load() — la navigation normale (voyage, points de niveau) garde la
// caméra habituelle. La ville s'y défend : créatures à abattre au rail
// shooter (minigames/sortie.js).
const GTA_DURATION = 60;
let _gtaViewPending = false;
let _gtaViewActive  = false;
let _gtaTimer       = 0;
export function enterGtaView() { _gtaViewPending = true; }

// On ressort du restaurant devant sa porte, dos à elle (levelManager, une seule fois).
let _fromRestaurant = false;
export function leaveRestaurant() { _fromRestaurant = true; }
export function arrival() {
  if (!_fromRestaurant) return null;
  _fromRestaurant = false;
  return { x: RESTAURANT_POS.x, z: RESTAURANT_POS.z + 13.5, yaw: Math.PI };
}

// Graine choisie sur la planche (28/12). La rue est plate : le miroir du sol (cityLook.js) ne tient que sur un plan.
export const defaultSeed = 63;
const STREET = () => 0;

export const atmosphere = {
  fogColor:     0x06000C,
  fogNear:      22,
  fogFar:       92,
  dayTimeStart: 215,
  skyPreset:    'default',
};

// ── STATE ─────────────────────────────────────────────────────────────────────
let _origTerrainMat = null;
// Ce que cityLook.js dessine : relevé des tirages, rien n'est construit ici.
const _buildings = []; // { x, z, y, w, d, h, t: 1 tour / 0 bloc, a: antenne, top: [l, h, p], roof: couleur, k: enseigne, neon: bandes }
const _trees     = []; // { x, z, h }
const _posts     = []; // { x, z, h, c }
const _bridges   = []; // { x, z, ry, len, h, d, c }
const _buildingRoofs = []; // { minX, maxX, minZ, maxZ, roofY } — pour heightFn
let _petalMesh  = null;
const _petalData = [];
let _droidNPC        = null;
let _director        = null;
let _mecano = null;
let _jukebox         = null;
let _droidBrotherNPC = null;
let _monolithNPC2    = null;
let _restaurantDoorNPC       = null;
let _redBallNPC              = null;
let _zones                    = [];
let _restaurantCooldown       = 0;

const _NEON_COLS = [0xFF00AA, 0x00FFDD, 0xAA00FF, 0xFF5500, 0x0099FF, 0xFFCC00, 0xFF2266, 0x00FFAA];

function basicNeon(col) { return new THREE.MeshBasicMaterial({ color: col }); }
function darkPhong(col) { return new THREE.MeshPhongMaterial({ color: col, flatShading: true }); }
function safePos(range, minCenter) {
  let v; do { v = rr(-range, range); } while (Math.abs(v) < minCenter); return v;
}

// Zones occupées par les bâtiments/lampadaires — pour éviter que les arbres poussent dedans
const _takenSpots = [];
function claimSpot(cx, cz, r) { _takenSpots.push({ cx, cz, r }); }
function isFreeForTree(cx, cz, r) {
  for (const s of _takenSpots) {
    const dx = cx - s.cx, dz = cz - s.cz;
    if (dx * dx + dz * dz < (r + s.r) * (r + s.r)) return false;
  }
  return true;
}
// isFreeForTree = bâtiments/lampadaires déjà posés cette frame-ci (claimSpot).
// isFreeSpot = tout le reste (occupiedPositions + zones d'exclusion enregistrées
// en tout début de load(), comme celle du restaurant) — sans ce second check un
// arbre pouvait pousser en plein dans la vitrine.
function freeTreePos(range, minCenter, treeR, maxTries = 20) {
  for (let i = 0; i < maxTries; i++) {
    const x = safePos(range, minCenter), z = safePos(range, minCenter);
    if (isFreeForTree(x, z, treeR) && isFreeSpot(x, z, treeR)) return { x, z };
  }
  return { x: safePos(range, minCenter), z: safePos(range, minCenter) };
}

// ── IMMEUBLES ─────────────────────────────────────────────────────────────────
// Des tirages ne servent plus à rien (couleur des murs, signes des anciennes enseignes…) : les ôter changerait la ville
// choisie. Même chose pour les cerisiers et le restaurant.
const burn = n => { for (let i = 0; i < n; i++) rand(); };

// f : façade (0 +Z, 1 -Z, 2 +X, 3 -X) ; s : taille d'un signe ; n : nombre de signes. Pied d'immeuble souligné au néon.
function _sign(b, min, maxN, base, f0) {
  const c = rp(_NEON_COLS), s = min * rr(...f0), n = Math.min(maxN(s), base[0] + Math.floor(rand() * base[1])), f = Math.floor(rand() * 4);
  burn(n);
  b.k = { f, s, n, c, y: b.h * (b.t ? 0.08 : 0.10) + s * 0.5 };
  const side = f > 1, u = f === 0 || f === 2 ? 1 : -1;
  b.neon.push(side ? [u * (b.w * 0.5 + 0.04), 0.06, 0, 0.1, 0.08, b.d, c] : [0, 0.06, u * (b.d * 0.5 + 0.04), b.w, 0.08, 0.1, c]);
}

function _building(b, totalH) {
  addBoxCollider(b.x, b.z, b.w * 0.5 + 0.15, b.d * 0.5 + 0.15, b.h); // sans l'antenne : elle empêchait de se poser sur le toit
  claimSpot(b.x, b.z, Math.max(b.w, b.d) * 0.5);
  // hasExtension : quelque chose dépasse du toit plat
  _buildingRoofs.push({ minX: b.x - b.w * 0.5, maxX: b.x + b.w * 0.5, minZ: b.z - b.d * 0.5, maxZ: b.z + b.d * 0.5, roofY: b.h, hasExtension: totalH > b.h });
  if (b.top) { // l'étage en retrait posé sur le toit : plein, et praticable lui aussi
    const [w, h, d] = b.top;
    addBoxCollider(b.x, b.z, w * 0.5, d * 0.5, b.h + h);
    _buildingRoofs.push({ minX: b.x - w * 0.5, maxX: b.x + w * 0.5, minZ: b.z - d * 0.5, maxZ: b.z + d * 0.5, roofY: b.h + h, hasExtension: true });
  }
  _buildings.push(b);
  occupiedPositions.push({ x: b.x, z: b.z });
}

function makeTower(x, z) {
  const w = rr(3.5, 10), d = rr(3, 8.5), h = rr(12, 55), b = { x, z, y: 0, w, d, h, t: 1, a: 0, top: null, k: null, neon: [] };
  burn(1);
  const strips = 1 + Math.floor(rr(0, 4));
  for (let i = 0; i < strips; i++) { const c = rp(_NEON_COLS); b.neon.push([0, rr(h * 0.06, h * 0.94), 0, w + 0.06, 0.09, d + 0.06, c]); }
  if (rand() < 0.4) { const l = h * rr(0.35, 1.0), c = rp(_NEON_COLS); b.neon.push([(rand() < 0.5 ? 1 : -1) * (w * 0.5 + 0.02), h * 0.5, 0, 0.07, l, 0.07, c]); }
  if (rand() < 0.45) { b.a = rr(1.5, 6); b.neon.push([0, h + b.a, 0, 0.16, 0.16, 0.16, 0xFF1100]); }
  if (rand() < 0.3) {
    const tw = w * rr(0.4, 0.7), td = d * rr(0.4, 0.7), th = rr(4, 12);
    b.top = [tw, th, td]; b.neon.push([0, h + th, 0, tw + 0.05, 0.08, td + 0.05, rp(_NEON_COLS)]);
  }
  if (rand() < 0.90) _sign(b, Math.min(w, d), s => Math.max(2, Math.floor((h * 0.78) / (s * 1.08))), [2, 5], [0.38, 0.62]);
  _building(b, h + Math.max(b.a, b.top?.[1] ?? 0));
}

function makeBlock(x, z) {
  const w = rr(5, 18), d = rr(5, 15), h = rr(1.5, 7), b = { x, z, y: 0, w, d, h, t: 0, a: 0, top: null, k: null, neon: [] };
  burn(1);
  b.roof = rp(_NEON_COLS);
  if (rand() < 0.55) { const l = w * rr(0.4, 0.85), c = rp(_NEON_COLS); b.neon.push([0, rr(h * 0.3, h * 0.8), 0, l, 0.07, d + 0.04, c]); }
  if (rand() < 0.60) _sign(b, Math.min(w, h), s => Math.max(1, Math.floor((h * 0.80) / (s * 1.08))), [1, 3], [0.42, 0.72]);
  _building(b, h);
}

// ── CERISIERS ─────────────────────────────────────────────────────────────────
function makeSakura(x, z) {
  _trees.push({ x, z, h: rr(4, 7) });
  burn(1);
  for (let b = 0; b < 2 + Math.floor(rand() * 2); b++) burn(3);
  burn(2);
  for (let b = 0; b < 4 + Math.floor(rand() * 5); b++) burn(5);
}

// ── PÉTALES — InstancedMesh (1 draw call pour tous) ──────────────────────────
const PETAL_COUNT = 480;

function buildPetals() {
  if (!_trees.length) return;
  // Crée le mesh une seule fois — le réutilise au rechargement pour éviter les bugs WebGL de dispose/recreate
  if (!_petalMesh) {
    const geo = new THREE.PlaneGeometry(0.16, 0.22);
    const mat = new THREE.MeshBasicMaterial({ color: 0xFFBBCE, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false });
    _petalMesh = new THREE.InstancedMesh(geo, mat, PETAL_COUNT);
    _petalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    _petalMesh.frustumCulled = false;
    scene.add(_petalMesh);
  }
  _petalMesh.visible = true;
  _petalData.length = 0;
  _dummy.scale.set(1, 1, 1);

  for (let i = 0; i < PETAL_COUNT; i++) {
    const t = _trees[Math.floor(rand() * _trees.length)];
    const p = {
      x: t.x + rr(-2.5, 2.5), y: t.h + rr(0, 3), z: t.z + rr(-2.5, 2.5),
      vx: rr(-0.4, 0.4), vy: rr(-0.1, 0.2), vz: rr(-0.4, 0.4),
      rx: rand() * Math.PI * 2, ry: rand() * Math.PI * 2, rz: rand() * Math.PI * 2,
      rvx: rr(-1.2, 1.2), rvy: rr(-0.8, 0.8),
      treeX: t.x, treeZ: t.z, treeY: t.h,
      phase: rand() * Math.PI * 2,
    };
    _petalData.push(p);
    _dummy.position.set(p.x, p.y, p.z);
    _dummy.rotation.set(p.rx, p.ry, p.rz);
    _dummy.updateMatrix();
    _petalMesh.setMatrixAt(i, _dummy.matrix);
  }
  _petalMesh.instanceMatrix.needsUpdate = true;
}

// ── LAMPADAIRES ET PASSERELLES ────────────────────────────────────────────────
function makeNeonPost(x, z) {
  _posts.push({ x, z, h: rr(5, 9), c: rp(_NEON_COLS) });
  claimSpot(x, z, 1.0);
}
function makeBridge(x, z) {
  const len = rr(22, 52), h = rr(4, 10), d = rr(3, 6.5), c = rp(_NEON_COLS);
  _bridges.push({ x, z, ry: rand() * Math.PI * 2, len, h, d, c });
}

// ── DROID NPC ─────────────────────────────────────────────────────────────────
function _buildDroidMesh(chestCol, visorCol, haloCol, glowCol) {
  const g = new THREE.Group();
  [-0.22, 0.22].forEach(ox => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.0, 0.24), darkPhong(0x141428)); l.position.set(ox, 0.5, 0); g.add(l); });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.1, 0.48), darkPhong(0x141428)); body.position.y = 1.55; g.add(body);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.50), basicNeon(chestCol)); chest.position.set(0, 1.65, 0); g.add(chest);
  [-0.55, 0.55].forEach(ox => { const a = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.82, 0.20), darkPhong(0x141428)); a.position.set(ox, 1.55, 0); a.rotation.z = ox < 0 ? 0.12 : -0.12; g.add(a); });
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.48, 0.48), darkPhong(0x141428)); head.position.y = 2.35; g.add(head);
  const visorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.07), basicNeon(visorCol)); visorMesh.position.set(0, 2.35, 0.28); g.add(visorMesh);
  const haloMat = new THREE.MeshBasicMaterial({ color: haloCol, transparent: true, opacity: 0.13, side: THREE.BackSide });
  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 8), haloMat); halo.position.y = 1.5; g.add(halo);
  const ringMat = new THREE.MeshBasicMaterial({ color: haloCol, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.45, 32), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; g.add(ring);
  const bodyGlow = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.12, 0.50), new THREE.MeshPhongMaterial({ color: 0x001A00, emissive: glowCol, emissiveIntensity: 0.6, transparent: true, opacity: 0.55, side: THREE.BackSide }));
  bodyGlow.position.y = 1.55; g.add(bodyGlow);
  const pl = new THREE.PointLight(chestCol, 2.8, 14); pl.position.y = 2.0; g.add(pl);
  return { g, visorMesh };
}

function makeDroid(x, z) {
  const { g, visorMesh } = _buildDroidMesh(0xAA00FF, 0x00FFDD, 0xAA00FF, 0x6600CC);
  g.position.set(x, 0, z);
  scene.add(g); occupiedPositions.push({ x, z });

  const npc = {
    mesh: g, visorMesh,
    name: "Frère droide 1", who: 'frereDroide1',
    lines: DIALOGUES.l5_frere_droide_1,
    lineIndex: 0, type: 'immobile', visible: true, hitR: 0.5, gameModule: null,
  };

  // onDialogueEnd vide — le comportement post-frère est géré via customOpen (set par makeDroidBrother)
  npc.onDialogueEnd = () => {};

  npcs.push(npc); return npc;
}

function makeDroidBrother(x, y, z) {
  const { g, visorMesh } = _buildDroidMesh(0xFF6600, 0xFFFF00, 0xFF6600, 0x883300);
  g.position.set(x, y, z);
  scene.add(g);

  const npc = {
    mesh: g, visorMesh,
    name: "Frère droide 2", who: 'frereDroide2',
    lines: DIALOGUES.l5_frere_droide_2,
    lineIndex: 0, type: 'immobile', visible: true, hitR: 0.5, gameModule: null,
  };

  npcs.push(npc); return npc;
}

// ── RESTAURANT ────────────────────────────────────────────────────────────────
// Pas de rotation : addBoxCollider est aligné sur les axes. RESTAURANT_POS est choisi (z très négatif, x modéré) pour que la
// façade +Z regarde le point d'apparition. Le bâtiment lui-même : cityLook.js.
function makeRestaurantBuilding(cx, cz) {
  const w = 13, d = 10, h = 7;
  burn(6);
  // Creux derrière la porte (cityLook.js) pour qu'on la traverse ; plein pendant la sortie, une créature s'y cacherait.
  if (_gtaViewActive) addBoxCollider(cx, cz, w * 0.5 + 0.1, d * 0.5 + 0.1, h);
  else {
    for (const s of [-1, 1]) {
      addBoxCollider(cx + s * 5.05, cz, 1.55, d * 0.5 + 0.1, h);
      addBoxCollider(cx + s * 2.55, cz + 4.9, 1.05, 0.2, h);
    }
    addBoxCollider(cx, cz - 2.9, 3.5, 2.2, h);
  }
  claimSpot(cx, cz, 11);

  // Point d'interaction indépendant du centre du bâtiment, juste devant le seuil : le joueur entre dans TALK_DIST quelle
  // que soit la taille de la façade.
  const anchor = new THREE.Object3D();
  anchor.position.set(cx, 0, cz + d * 0.5 + 2.0);
  scene.add(anchor);

  const npc = {
    mesh: anchor, name: 'Entrée du restaurant',
    lines: [], lineIndex: 0, type: 'immobile', visible: true, gameModule: null,
    raceState: null, pacteState: null,
    customOpen: () => { window._loadLevel(LV.RESTAURANT); },
  };
  npcs.push(npc);
  return npc;
}

// ── DISPOSE ───────────────────────────────────────────────────────────────────
function disposeObject(obj) {
  if (obj.geometry) obj.geometry.dispose();
  if (obj.material) { if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose()); else obj.material.dispose(); }
}
function disposeGroup(obj) { obj.traverse(c => { if (c.isMesh) disposeObject(c); }); scene.remove(obj); }

// ── COURONNE PÉRIPHÉRIQUE ─────────────────────────────────────────────────────
function buildPerimeterRing(innerR, outerR, count) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + rr(-0.18, 0.18);
    let tx, tz, tries = 0;
    do {
      const r = rr(innerR, outerR);
      tx = Math.cos(angle) * r; tz = Math.sin(angle) * r;
      tries++;
    } while (!isFreeSpot(tx, tz, 6) && tries < 15);
    if (!isFreeSpot(tx, tz, 6)) continue;
    if (i % 5 === 0) makeBlock(tx, tz); else makeTower(tx, tz);
  }
}

// Un immeuble n'occupe qu'un point de occupiedPositions, son centre : on en sème sur toute son emprise.
function _coverBuildings() {
  for (const b of _buildings) {
    const nx = Math.ceil(Math.max(0, b.w - 4) / 3), nz = Math.ceil(Math.max(0, b.d - 4) / 3);
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++)
      occupiedPositions.push({ x: b.x + (nx ? i / nx - 0.5 : 0) * (b.w - 4), z: b.z + (nz ? j / nz - 0.5 : 0) * (b.d - 4) });
  }
}

// ── LOAD ──────────────────────────────────────────────────────────────────────
export function load(_scene) {
  triggerMonologue(MONOLOGUES.l5_arrival, 'l5_arrival');
  triggerMonologue(MONOLOGUES.l9_arrival, 'l9_arrival'); // ex-island : trop tôt quand island était 3e dans l'histoire

  if (_gtaViewPending) {
    _gtaViewPending = false;
    _gtaViewActive  = true;
    _gtaTimer       = GTA_DURATION;
    // ~99% à la verticale — cos(camPhi) minuscule mais pas nul, juste assez
    // de décalage latéral pour lire la perspective (pas un vrai plan orthographique).
    setCamPhi(1.40);
    setPhiRangeOverride([1.35, 1.45]);
    setCamDistOverride(28);
    createHudSlot('gta',
      `<div class="mg-timer" id="mg-gta-timer">${GTA_DURATION.toFixed(1)}</div>` +
      `<div class="mg-label">retour au restaurant</div>`
    );
  } else setArrivalView({ phi: 0.1, dist: 7, lift: 1.1 }); // regard relevé : la rue en face, pas le sol
  _monolithNPC2 = makeMonolith(-18, 22, STREET, VESTIGES.l5_monolith_2);

  // Réservé avant les tirages : la porte du restaurant, la stèle, le frère droide.
  _zones = [[RESTAURANT_POS.x, RESTAURANT_POS.z, 14], [-18, 22, 3.5], [-18, -20, 3.5]].map(q => registerExclusionZone(...q));
  // Huit places restées libres dans la ville choisie sur la planche (des points du sonar s'y trouvaient) : sans elles, la
  // graine donne une autre ville.
  const spared = [[-68.55, -65.045], [49.477, -53.98], [-12.802, 38.913], [11.594, 35.439], [-9.452, 17.999], [-47.608, -6.236], [-54.955, 33.06], [-5.009, 54.168]].map(([x, z]) => ({ x, z }));
  occupiedPositions.push(...spared);

  _origTerrainMat       = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });

  randStream('quartiers');
  // Clusters intérieurs — isFreeSpot respecte la zone d'exclusion du restaurant
  // (et les emplacements déjà pris), sinon la tour peut se poser dessus et
  // bloquer l'accès à la porte.
  for (let c = 0; c < 13; c++) {
    const cx = safePos(58, 12), cz = safePos(58, 12);
    for (let i = 0; i < 4 + Math.floor(rand() * 4); i++) {
      const tx = cx + rr(-9, 9), tz = cz + rr(-9, 9);
      if (Math.sqrt(tx*tx + tz*tz) < 8) continue;
      if (!isFreeSpot(tx, tz, 6)) continue;
      makeTower(tx, tz);
    }
  }
  for (let i = 0; i < 26; i++) {
    let tx, tz, tries = 0;
    do { tx = safePos(65, 8); tz = safePos(65, 8); tries++; } while (!isFreeSpot(tx, tz, 6) && tries < 20);
    if (!isFreeSpot(tx, tz, 6)) continue;
    makeTower(tx, tz);
  }
  for (let i = 0; i < 28; i++) {
    let bx, bz, tries = 0;
    do { bx = safePos(65, 8); bz = safePos(65, 8); tries++; } while (!isFreeSpot(bx, bz, 6) && tries < 20);
    if (!isFreeSpot(bx, bz, 6)) continue;
    makeBlock(bx, bz);
  }

  randStream('couronnes');
  // Couronnes extérieures — 3 anneaux denses
  buildPerimeterRing(66, 73, 36);
  buildPerimeterRing(74, 81, 30);
  buildPerimeterRing(82, 89, 24);

  randStream('lampadaires');
  // Lampadaires — posés avant les arbres pour qu'ils soient dans les zones réservées
  for (let i = 0; i < 30; i++) {
    let px, pz, tries = 0;
    do { px = rr(-64, 64); pz = rr(-64, 64); tries++; } while (!isFreeSpot(px, pz, 4) && tries < 15);
    if (!isFreeSpot(px, pz, 4)) continue;
    makeNeonPost(px, pz);
    occupiedPositions.push({ x: px, z: pz });
  }

  randStream('cerisiers');
  // Cerisiers — placement libre, évite les bâtiments, lampadaires et zones réservées
  for (let i = 0; i < 36; i++) {
    const { x: sx, z: sz } = freeTreePos(55, 6, 1.5);
    makeSakura(sx, sz);
  }
  buildPetals();

  randStream('ponts');
  for (let i = 0; i < 7; i++) {
    let bx, bz, tries = 0;
    do { bx = rr(-56, 56); bz = rr(-56, 56); tries++; } while (!isFreeSpot(bx, bz, 8) && tries < 15);
    if (!isFreeSpot(bx, bz, 8)) continue;
    makeBridge(bx, bz);
    occupiedPositions.push({ x: bx, z: bz });
  }


  // Dans les autres paysages, avant de placer qui que ce soit : le Dock ou la Sphère rouge tombait parfois dans un mur. Dans
  // celui par défaut, après, sinon ils changeraient de place.
  for (const q of spared) occupiedPositions.splice(occupiedPositions.indexOf(q), 1);
  const chosen = getLevelSeed(LV.CITY) === defaultSeed;
  if (!chosen) _coverBuildings();

  randStream('gens');
  _droidNPC = makeDroid(-18, -20);

  // Frère sur le toit plat le plus haut (sans extension pour qu'il soit visible)
  if (_buildingRoofs.length > 0) {
    const clean = _buildingRoofs.filter(b => !b.hasExtension);
    const pool  = clean.length > 0 ? clean : _buildingRoofs;
    const tallest = pool.reduce((best, b) => b.roofY > best.roofY ? b : best);
    const bx = (tallest.minX + tallest.maxX) / 2;
    const bz = (tallest.minZ + tallest.maxZ) / 2;
    _droidBrotherNPC = makeDroidBrother(bx, tallest.roofY, bz);
  }
  _director = makeDirector(0, { near: true });
  _jukebox  = makeJukebox(5, { far: true });
  _mecano   = makeMecano();
  _restaurantDoorNPC = makeRestaurantBuilding(RESTAURANT_POS.x, RESTAURANT_POS.z);

  let rbx, rbz, rbTries = 0;
  do { rbx = rr(-64, 64); rbz = rr(-64, 64); rbTries++; } while (!isFreeSpot(rbx, rbz, 8) && rbTries < 200);
  _redBallNPC = makeRedBall(rbx, rbz, 5);

  dressCity({ buildings: _buildings, trees: _trees, posts: _posts, bridges: _bridges, restaurant: RESTAURANT_POS, folk: npcs.map(n => n.mesh), petals: _petalMesh, top: _gtaViewActive });
  setCitySpiral(_gtaViewActive || upgrades.vortexFloor === 2);

  // Points au hasard, après tout le reste.
  if (chosen) _coverBuildings();
  initSonar({
    heightFn: STREET,
    color: 0xFF44DD,
    hardcore: 'sonar-hardcore-city',
    pitch: [-1.63, -1.63, -6.01], // pings sur E (city.mp3 en E mineur)
    nodes: [
      { x:  32, z: -18, text: SONAR_FIXED.city[0], reward: 1200 },
      { x: -28, z:  30, text: SONAR_FIXED.city[1], reward: 1200 },
      { x:  15, z: -45, text: SONAR_FIXED.city[2], reward: 1200 },
      { x: -40, z:  12, text: SONAR_FIXED.city[3], reward: 1200 },
    ],
    completion: { text: SONAR_COMPLETION.city, reward: 1200 },
    onComplete: _onSonarComplete,
  });
  addSonarTextNodes(SONAR_NODES.city);

  // Après les bâtiments : la sortie lit heightFn pour ne pas faire naître de créature dans un mur.
  if (_gtaViewActive) initSortie({ heightFn, duration: GTA_DURATION });
}

// ── UNLOAD ────────────────────────────────────────────────────────────────────
export function unload(_scene) {
  clearAmbientPool();
  disposeSortie();
  setArrivalView(null);
  if (_gtaViewActive) {
    _gtaViewActive = false;
    resetCamPhi();
    setPhiRangeOverride(null);
    setCamDistOverride(null);
    setTravelBlocked(false);
    removeHudSlot('gta');
  }
  disposeSonar();
  undressCity();
  unlockDayTime();
  clearColliders();
  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }
  _buildings.length = _trees.length = _posts.length = _bridges.length = 0;
  if (_petalMesh) _petalMesh.visible = false;
  _petalData.length = 0;
  if (_droidNPC)        { disposeGroup(_droidNPC.mesh);        const i = npcs.indexOf(_droidNPC);        if (i >= 0) npcs.splice(i, 1); _droidNPC = null; }
  if (_droidBrotherNPC) { disposeGroup(_droidBrotherNPC.mesh); const i = npcs.indexOf(_droidBrotherNPC); if (i >= 0) npcs.splice(i, 1); _droidBrotherNPC = null; }
  removeVestige(_monolithNPC2); _monolithNPC2 = null;
  if (_director) { _director.dispose(); _director = null; }
  if (_jukebox)  { _jukebox.dispose();  _jukebox  = null; }
  if (_mecano)   { _mecano.dispose();   _mecano   = null; }
  if (_restaurantDoorNPC) {
    scene.remove(_restaurantDoorNPC.mesh); // anchor d'interaction, pas de géométrie à disposer
    const i = npcs.indexOf(_restaurantDoorNPC); if (i >= 0) npcs.splice(i, 1);
    _restaurantDoorNPC = null;
  }
  _zones.forEach(f => f()); _zones = [];
  if (_redBallNPC) {
    race.dispose(_redBallNPC);
    disposeGroup(_redBallNPC.mesh);
    const i = npcs.indexOf(_redBallNPC); if (i >= 0) npcs.splice(i, 1);
    _redBallNPC = null;
  }
  _restaurantCooldown = 0;
  occupiedPositions.length = 0;
  _takenSpots.length = 0;
  _buildingRoofs.length = 0;
}

// ── ANIMATE ───────────────────────────────────────────────────────────────────
export function animateCity(dt, now) {
  if (_droidNPC && _droidNPC.visorMesh)
    _droidNPC.visorMesh.material.color.setHex(Math.sin(now * 2.4) > 0 ? 0x00FFDD : 0x006655);

  // Sol en spirale : vue de dessus, ou acheté chez le mécano (et basculé depuis le menu Tab pendant la visite).
  setCitySpiral(_gtaViewActive || upgrades.vortexFloor === 2);

  if (_gtaViewActive) {
    // Pas de voyage en vue de dessus : pas question de quitter la ville pendant le décompte.
    setTravelBlocked(true);

    _gtaTimer -= dt;
    const timerEl = document.getElementById('mg-gta-timer');
    if (timerEl) timerEl.textContent = Math.max(0, _gtaTimer).toFixed(1);
    if (updateSortie(dt)) { window._loadLevel(LV.RESTAURANT); return; }
    if (_gtaTimer <= 0) { finishSortie(); window._loadLevel(LV.RESTAURANT); }
  }
}

// La porte coulisse à l'approche ; le passage charge le restaurant, sans appuyer sur E, et la sonde continue d'avancer
// pendant le fondu.
let _doorOpen = 0;
export function updateRestaurantDoor(dt, playerPos) {
  if (!_restaurantDoorNPC) return;
  const dx = Math.abs(playerPos.x - RESTAURANT_POS.x), dz = playerPos.z - RESTAURANT_POS.z - 5; // depuis le seuil
  _doorOpen += ((Math.hypot(dx, dz) < 6 && playerPos.y < 4 ? 1 : 0) - _doorOpen) * Math.min(1, dt * 6);
  setCityDoor(_doorOpen);
  if (_restaurantCooldown > 0) _restaurantCooldown -= dt;
  else if (dx < 1.6 && dz < 1.2 && dz > -4 && playerPos.y < 4) {
    _restaurantCooldown = 2;
    window._loadLevel(LV.RESTAURANT);
  }
}

export function animatePetals(dt, now) {
  if (!_petalMesh) return;
  _dummy.scale.set(1, 1, 1); // vegetation.js peut laisser _dummy.scale corrompu
  const wind = Math.sin(now * 0.28) * 0.55;
  for (let i = 0; i < PETAL_COUNT; i++) {
    const p = _petalData[i];
    p.vx += (wind - p.vx) * 0.012 + Math.sin(now * 0.6 + p.phase) * 0.018 * dt;
    p.vz += Math.cos(now * 0.5 + p.phase + 1) * 0.014 * dt;
    p.vy  = Math.max(p.vy - 1.2 * dt, -0.9);
    p.x  += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.rx += p.rvx * dt; p.ry += p.rvy * dt;
    if (p.y < 0.05) {
      p.x = p.treeX + rr(-2.5, 2.5); p.y = p.treeY + rr(0.5, 4);
      p.z = p.treeZ + rr(-2.5, 2.5);
      p.vx = rr(-0.35, 0.35); p.vy = rr(-0.05, 0.25); p.vz = rr(-0.35, 0.35);
    }
    _dummy.position.set(p.x, p.y, p.z);
    _dummy.rotation.set(p.rx, p.ry, p.rz);
    _dummy.updateMatrix();
    _petalMesh.setMatrixAt(i, _dummy.matrix);
  }
  _petalMesh.instanceMatrix.needsUpdate = true;
}

export function swapTrees() {}
export function heightFn(x, z) {
  let y = 0;
  for (const b of _buildingRoofs) {
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
      if (b.roofY > y) y = b.roofY;
    }
  }
  return y;
}
