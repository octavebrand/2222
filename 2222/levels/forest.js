import * as THREE from 'three';
import { rand, randStream, rr, rp, isFreeSpot, occupiedPositions, registerExclusionZone, scene, terrainMesh_, H as worldH } from '../world.js';
export { H as heightFn };
import { makeTree, TREE_GREEN, makeColumn, makeTemple,
         makeSpiralPlant, makeMirror, makeStairway, makeScreen, makeColorBall } from '../objects.js';
import { scatterGrass, scatterFerns, scatterFlowers, scatterGiantFlowers, scatterRocks, FLOWERS_MEADOW, FLOWERS_SUNFLOWER } from '../vegetation.js';
import { makeGoddess, makeRedBall, openDialogueSequence, closeDialogue, npcs, setDanceMode } from '../npc.js';
import { setPlayerFrozen } from '../player.js';
import * as race from '../minigames/race.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { initSonar, disposeSonar, addSonarTextNodes, getSonarCollected, getSonarLeft } from '../minigames/sonar.js';
import { makeMonolith, removeVestige, readStele, setSteleHidden } from '../vestiges.js';
import { makeDirector } from '../director.js';
import { makeJukebox } from '../jukebox.js';
import { buildScenery, disposeScenery, setSceneryVisible, inScenery } from './forestScenery.js';
import { hollowTree, dressForest, undressForest, groundCover, setLookPast } from './forestLook.js';
import { MONOLOGUES, VESTIGES, SONAR_NODES, SONAR_FIXED, SONAR_COMPLETION, SPHERE_DEPART, VISITE, TUTORIAL } from '../dialogues.js';
import { queueSphereIntercept } from '../cinematics/sphereIntercept.js';
import { queueMonolithFlashback } from '../cinematics/monolithFlashback.js';
import { isCinematicQueued } from '../cinematics/index.js';
import { unlockLevel, getVisitedLevels, isSonarCollected, markSonarCollected, isLevelUnlocked, isSphereLoreSeen } from '../idle.js';
import { makeWorldHint } from '../worldHint.js';
import { isScreenFree } from '../screenText.js';
import { queueGlance } from '../cinematics/tour.js';
import { isTutorialActive, keyLabels } from '../tutorial.js';
import { isExplorationMode } from '../saveManager.js';
import { announceTravel, isTravelHintShowing } from '../worldMap.js';
import { currentLevel, getLevelSeed } from '../levelManager.js';
import { save } from '../saveManager.js';
import { LV, storyNext } from '../levelIds.js';

// Complétion sonar → débloque le niveau suivant de l'histoire (STORY_ORDER).
function _onSonarComplete() {
  unlockLevel(storyNext(LV.FOREST));
  if (isExplorationMode()) announceTravel(storyNext(LV.FOREST)); // sinon après la Sphère rouge (_departure)
  // Jamais parlé à la Sphère rouge : elle vient intercepter la sonde avant le départ.
  queueSphereIntercept('sphere-forest', _redBallNPC, LV.FOREST);
  save(currentLevel);
}

// Graine de la forêt (world.js seedRandom) : même forêt à chaque chargement, cadrage de la
// cinématique d'arrivée réglé dessus. Touche N en dev pour en essayer d'autres.
export const defaultSeed = 1;
// Au-dessus du cratère (28/12) ; point choisi dans la graine par défaut, les autres gardent le
// centre. La cinématique d'arrivée, elle, fait tomber la sonde dans le cratère (arrival.js).
const HOME_SPAWN = { x: 1.9, z: 17.6, yaw: .34 };
export const spawnPoint = { x: HOME_SPAWN.x, z: HOME_SPAWN.z };
export let spawnFacing = HOME_SPAWN.yaw;

export const atmosphere = {
  fogColor:     0xFF9977,
  fogNear:      40,
  fogFar:       140,
  dayTimeStart: 70,
  skyPreset:    'default',
};

const treePositions = [];
let _treeObjects    = [];
let _groves         = []; // troncs ajoutés aux bosquets (forestLook.js)
export const getForestTrees = () => [..._treeObjects, ..._groves]; // cinématique d'arrivée : les arbres ploient sous l'onde de choc
let _ballObjects    = [];
const _decorObjects = [];
let _rocksMesh      = null;
let _fernsMeshes    = [];
let _grassMesh      = null;
let _flowerMeshes   = [];
let _redBallNPC     = null;
let _goddessNPC     = null;
let _director       = null;
let _jukebox        = null;
let _monolithNPC    = null;

// Clairières : les nodes sonar y sont posés (initSonar({ spots })). Tirés au
// hasard entre ~190 arbres et autant de décors, ils restaient invisibles même
// pendant les 3 s de révélation d'un ping — c'est là que le joueur bloquait.
// Une par node (8 + complétion) ; celles dont le node est déjà collecté restent
// vides, ce qui évite qu'une clairière soit une réponse garantie.
const CLEARING_R     = 7;
const CLEARING_COUNT = 9;
const _clearings     = [];
const _clearingZones = [];

function _pickClearings() {
  for (let tries = 0; _clearings.length < CLEARING_COUNT && tries < 500; tries++) {
    const x = rr(-60, 60), z = rr(-60, 60);
    if (Math.hypot(x, z) < 16) continue; // spawn, borne et directeur
    if (Math.hypot(x - VISTA.x, z - VISTA.z) < CLEARING_R + VISTA.r + 4) continue;
    if (_clearings.some(c => Math.hypot(x - c.x, z - c.z) < 24)) continue;
    _clearings.push({ x, z });
    _clearingZones.push(registerExclusionZone(x, z, CLEARING_R));
  }
}

// Dock près de l'entrée : au hasard parmi les arbres, le kiosque finissait dans un bosquet,
// invisible de l'entrée comme de près. Graine par défaut : emplacement choisi en jeu, dégagé
// et visible de l'entrée, sans clairière (elle découvrait le premier plan de la cinématique
// d'arrivée) — juste de quoi ne rien faire pousser sur le kiosque. Autres graines : clairière.
const DOCK_R = 6;
const DOCK_SPOT_DEFAULT = { x: -5.4, z: -27.2, r: 2.5 };
let _dockSpot = null;
function _pickDockSpot() {
  if (getLevelSeed(LV.FOREST) === defaultSeed) {
    _dockSpot = DOCK_SPOT_DEFAULT;
    _clearingZones.push(registerExclusionZone(_dockSpot.x, _dockSpot.z, _dockSpot.r));
    return;
  }
  for (let tries = 0; tries < 200; tries++) {
    const a = rand() * Math.PI * 2, r = rr(14, 22);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (_clearings.some(c => Math.hypot(x - c.x, z - c.z) < CLEARING_R + DOCK_R + 2)) continue;
    _dockSpot = { x, z, r: DOCK_R };
    _clearingZones.push(registerExclusionZone(x, z, DOCK_R));
    return;
  }
}

// Le point de chute (0, 0) compte comme une clairière : la sonde y tombe du
// ciel dans la cinématique d'arrivée, il faut voir l'impact.
const ARRIVAL_R = 8;
// Ancienne place de la stèle, et l'allée qui y mène depuis le point d'impact : gardées dégagées, les replanter
// changerait la forêt par défaut et la vue d'arrivée.
const VISTA = { x: 16, z: -24, r: 4 };
// Stèle : sur les bords du niveau (30/12), loin du point d'apparition et hors de sa vue, sinon on y va droit pendant
// le tuto. Balayage sans tirage (la graine n'est pas décalée) : l'endroit le plus dégagé.
function _steleSpot() {
  let best = null;
  const fx = -Math.sin(spawnFacing), fz = -Math.cos(spawnFacing);
  for (let x = -58; x <= 58; x += 2) for (let z = -58; z <= 58; z += 2) {
    const dx = x - spawnPoint.x, dz = z - spawnPoint.z, d = Math.hypot(dx, dz);
    if (Math.max(Math.abs(x), Math.abs(z)) < 50 || d < 42 || (dx * fx + dz * fz) / d > 0.3) continue;
    if (!isFreeSpot(x, z, 3) || inScenery(x, z, 4)) continue;
    const free = Math.min(7, ...occupiedPositions.map(o => Math.hypot(o.x - x, o.z - z)));
    const slope = Math.hypot(H(x + 2, z) - H(x - 2, z), H(x, z + 2) - H(x, z - 2));
    const score = free - slope;
    if (!best || score > best.score) best = { x, z, score };
  }
  return best ?? { x: -52, z: 48 }; // makeMonolith (_freeNear) la décale si c'est pris
}
const ALLEY_HALF_W  = 2;
function _inAlley(x, z, margin) {
  const { x: mx, z: mz } = VISTA, t = Math.max(0, Math.min(1, (x * mx + z * mz) / (mx * mx + mz * mz)));
  return Math.hypot(x - mx * t, z - mz * t) < ALLEY_HALF_W + margin;
}
function _inClearing(x, z, margin = 0) {
  return Math.hypot(x, z) < ARRIVAL_R + margin ||
         Math.hypot(x - VISTA.x, z - VISTA.z) < VISTA.r + margin || _inAlley(x, z, margin) ||
         (_dockSpot && Math.hypot(x - _dockSpot.x, z - _dockSpot.z) < _dockSpot.r + margin) ||
         _clearings.some(c => Math.hypot(x - c.x, z - c.z) < CLEARING_R + margin);
}
// Tableaux du circuit (forestScenery.js) : arbres, décor, rochers et fougères ne poussent pas dessus.
const _blocked = (x, z, margin = 0) => _inClearing(x, z, margin) || inScenery(x, z, margin);

// Couloir de la caméra lointaine de la cinématique d'arrivée (FAR_CAM, arrival.js) vers le point d'impact.
const _inArrivalShot = (x, z) => { const t = Math.max(0, Math.min(1, (x * 42.3 + z * -13.1) / (42.3 ** 2 + 13.1 ** 2))); return Math.hypot(x - 42.3 * t, z + 13.1 * t) < 5; };

// Flash du passé (monolithe) : la forêt n'existait pas encore.
function _setPast(on) {
  getForestTrees().forEach(o => { o.visible = !on; });
  _decorObjects.forEach(({ obj }) => { obj.visible = !on; });
  for (const m of [_rocksMesh, _grassMesh, ..._fernsMeshes, ..._flowerMeshes, _craterClods]) if (m) m.visible = !on;
  setSceneryVisible(!on);
  setLookPast(on);
  // PNJ (Déesse, Directeur, Danseur, Sphère rouge…) : n'existaient pas.
  // Maillages masqués, lumières mises à 0 sans être retirées : en changer le nombre
  // recompilerait tous les shaders en pleine scène.
  for (const n of npcs) {
    if (n === _monolithNPC) continue;
    n.mesh.traverse(c => {
      if (c.isLight) {
        if (on) { c.userData.pastI = c.intensity; c.intensity = 0; }
        else if (c.userData.pastI !== undefined) { c.intensity = c.userData.pastI; delete c.userData.pastI; }
      } else if (c.isMesh || c.isPoints || c.isSprite || c.isLine) c.visible = !on;
    });
  }
  setSteleHidden(_monolithNPC, on); // la borne aussi : elle dénotait dans le passé
}


// Paysage tiré de la graine : dosages et feuillage. La graine par défaut garde les valeurs
// d'origine (cinématique d'arrivée calée dessus). Plafonds : un tirage dense s'arrête au coût
// de la forêt par défaut, qui ne rame pas. Comptés en meshes, pas en objets : d'un arbre à
// l'autre, de 7 à 14 meshes à ombre ; un plafond en nombre d'arbres laissait passer +18 %.
const TREE_MESHES_MAX = 1430, DECOR_MESHES_MAX = 1414; // ceux de la graine par défaut
const _meshCount = o => { let n = 0; o.traverse(c => { if (c.isMesh) n++; }); return n; };
let _treeMeshes = 0, _decorMeshes = 0;
const BIOME_DEFAULT = { treeClusters: 8, treeScatter: 40, temples: 4, columnClusters: 5, decor: 1,
                        rocks: 50, ferns: 400, flowers: 1600, leaves: TREE_GREEN, relief: null,
                        meadow: FLOWERS_MEADOW, sunflowers: 0, giants: 0 };
// Feuillages : arbres (blob, leaf), fougères, herbe, et teinte du sol (multiplie ses couleurs).
const GREEN = { ...TREE_GREEN, fern: null, grass: null, ground: null };
const LEAVES = [
  GREEN, GREEN,
  { blob: [0xB5541E, 0xC9762A, 0x9C3A18, 0xD9A23A, 0x7A2E12, 0xBF8A2A, 0xA84A1C], leaf: [0xE0B040, 0xD07A28, 0xC05020, 0xE8C860, 0xB84018], // automne
    fern: [0xC8742A, 0xA84A1C, 0xD9A23A, 0x8A3A16], grass: [0x8A7A30, 0x9A8A3A, 0x7A6A28, 0xA8964A], ground: [1.12, .92, .8] },
  { blob: [0xE89AB8, 0xF2B5CC, 0xD77FA3, 0xF5C8D8, 0xC96A92, 0xEFA8C2, 0xDB8CB0], leaf: [0xFFD0E0, 0xF4A8C4, 0xFFE0EC, 0xE890B0, 0xFFC0D8], // cerisiers
    fern: [0x3A8A30, 0x4A9A38, 0xE8A0C0, 0x2E7A28], grass: null, ground: [1.04, 1.02, 1] },
  { blob: [0x4A3A8A, 0x5A4AA0, 0x3A2E70, 0x6A58B0, 0x2E2A60, 0x5048A0, 0x40387A], leaf: [0x7A68D0, 0x6A80E0, 0x8A70E0, 0x5A90D0, 0x9A80F0], // crépuscule
    fern: [0x4A5AB0, 0x3A4A90, 0x6A5AC0, 0x2E8A9A], grass: [0x3A5A60, 0x4A6A70, 0x2E4A58, 0x5A7A80], ground: [.82, .9, 1.12] },
  { blob: [0x6A6A60, 0x7A7468, 0x5A5850, 0x86806E, 0x4E4C46, 0x726C5E, 0x625E54], leaf: [0x8A8678, 0x9A9484, 0x7A766A, 0xA49E8C, 0x6E6A5E], // bois mort
    fern: [0x6A6450, 0x5A5444, 0x7A7258, 0x4E4A3C], grass: [0x7A7450, 0x6A6444, 0x8A8458, 0x5E5A40], ground: [1.02, .9, .82] },
];
const MEADOWS = [
  FLOWERS_MEADOW, FLOWERS_MEADOW,
  { ...FLOWERS_MEADOW, cols: [0xFFFFFF, 0xF4F0E4, 0xFFF4D0, 0xEDE8FF] },           // blanches
  { ...FLOWERS_MEADOW, cols: [0x4466FF, 0x77AAFF, 0x9988FF, 0x55CCFF, 0xB0C8FF] }, // bleues
  { ...FLOWERS_MEADOW, cols: [0xFF2211, 0xE01A10, 0xFF4422, 0xC81008] },            // coquelicots
];
let _biome = BIOME_DEFAULT;
function _rollBiome() {
  if (getLevelSeed(LV.FOREST) === defaultSeed) return BIOME_DEFAULT;
  randStream('paysage');
  const n = (a, b) => Math.round(rr(a, b));
  const leaves = rp(LEAVES);
  return { treeClusters: n(2, 12), treeScatter: n(5, 60), temples: n(1, 6), columnClusters: n(0, 9), decor: rr(0.3, 1.6),
           rocks: n(10, 90), flowers: n(400, 2600), leaves,
           // Une fois sur quatre, pas de fougères du tout : partout, elles faisaient « même forêt ».
           ferns: rand() < .25 ? 0 : n(80, 650),
           fernStyle: { cols: leaves.fern ?? undefined, sides: n(3, 7), size: rr(.6, 1.6) },
           relief: { a: [rr(1, 9), rr(.5, 3.5), rr(.2, .9)], f: [rr(.035, .09), rr(.03, .08), rr(.12, .22), rr(.1, .2)],
                     p: Array.from({ length: 6 }, () => rr(0, Math.PI * 2)) },
           meadow: rp(MEADOWS),
           // Champs de tournesols (1 à 3) et fleurs géantes : pas à chaque fois.
           sunflowers: rand() < .4 ? n(60, 220) : 0,
           fields: Array.from({ length: n(1, 3) }, () => ({ x: rr(-55, 55), z: rr(-55, 55), r: rr(8, 15) })),
           giants: rand() < .3 ? n(12, 45) : 0 };
}

// Cratère de la sonde, à son point de chute (cinématique d'arrivée) : il reste, quelle que soit
// la graine. Sans lui, on retrouvait la sonde intacte dans l'herbe et on cherchait « le truc
// tombé du ciel ». Cuvette, bourrelet, sol calciné (_reshapeGround), mottes projetées.
export const CRATER = { x: 0, z: 0, r: 5.5, depth: 1.1, rim: .35 };
const _craterDist = (x, z) => Math.hypot(x - CRATER.x, z - CRATER.z);
let _craterOn = false, _craterClods = null;
function _crater(x, z) {
  const r = _craterDist(x, z);
  if (r > CRATER.r + 5) return 0;
  return (r < CRATER.r ? -CRATER.depth * (1 - (r / CRATER.r) ** 2) : 0) + CRATER.rim * Math.exp(-(((r - CRATER.r) / 1.4) ** 2));
}

// Relief : celui de world.js pour la graine par défaut, tiré de la graine sinon (même forme,
// amplitudes, fréquences et phases différentes), plus le cratère. Le sol visible (terrainMesh_)
// est remodelé.
function H(x, z) {
  const R = _biome.relief;
  const base = !R ? worldH(x, z)
    : Math.sin(x * R.f[0] + R.p[0]) * Math.cos(z * R.f[1] + R.p[1]) * R.a[0]
    + Math.sin(x * R.f[2] + R.p[2]) * Math.cos(z * R.f[3] + R.p[3]) * R.a[1]
    + Math.sin(x * .38 + R.p[4]) * Math.cos(z * .32 + R.p[5]) * R.a[2];
  return base + (_craterOn ? _crater(x, z) : 0);
}

let _groundBackup = null;
function _reshapeGround(tint) {
  const geo = terrainMesh_.geometry, pos = geo.attributes.position, col = geo.attributes.color;
  _groundBackup ??= { pos: pos.array.slice(), col: col.array.slice() };
  const t = tint ?? [1, 1, 1], SCORCH = [.2, .15, .11];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, H(x, z));
    const burn = _craterOn ? Math.max(0, Math.min(1, (CRATER.r + 2.5 - _craterDist(x, z)) / 3.5)) * .8 : 0;
    for (let k = 0; k < 3; k++) col.array[i * 3 + k] = Math.min(1, _groundBackup.col[i * 3 + k] * t[k] * (1 - burn) + SCORCH[k] * burn);
  }
  pos.needsUpdate = col.needsUpdate = true;
  geo.computeVertexNormals(); geo.computeBoundingSphere();
}
function _crushCover(meshes) {
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), none = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const mesh of meshes) {
    if (!mesh?.isInstancedMesh) continue;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m4); v.setFromMatrixPosition(m4);
      if (_craterDist(v.x, v.z) < CRATER.r + 1.8) mesh.setMatrixAt(i, none);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}
// Creuse le cratère. La cinématique d'arrivée l'appelle à l'impact (il ne doit pas se voir
// avant, dans le premier plan) ; sinon load() dès le chargement. L'herbe et les fleurs du fond
// et du bourrelet sont écrasées après coup : les éviter au tirage décalerait toute la végétation
// de la graine par défaut.
export function formCrater() {
  _craterOn = true;
  _reshapeGround(_biome.leaves.ground);
  _crushCover([_grassMesh, ..._flowerMeshes, ...groundCover()]);
  // Mottes projetées par l'impact.
  randStream('cratere');
  const N = 28, cols = [0x4A3A2A, 0x5A4632, 0x3A3028, 0x6A5A48];
  _craterClods = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshPhongMaterial({ flatShading: true }), N);
  const d = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const a = rand() * Math.PI * 2, r = CRATER.r * rr(.75, 1.9), sc = rr(.14, .45);
    const x = CRATER.x + Math.cos(a) * r, z = CRATER.z + Math.sin(a) * r;
    d.position.set(x, H(x, z) - sc * .3, z);
    d.rotation.set(rand() * 6.3, rand() * 6.3, rand() * 6.3);
    d.scale.set(sc, sc * rr(.6, 1), sc * rr(.8, 1.2));
    d.updateMatrix();
    _craterClods.setMatrixAt(i, d.matrix);
    _craterClods.setColorAt(i, c.setHex(rp(cols)));
  }
  _craterClods.castShadow = _craterClods.receiveShadow = true;
  scene.add(_craterClods);
}

function _restoreGround() {
  if (!_groundBackup) return;
  const geo = terrainMesh_.geometry;
  geo.attributes.position.array.set(_groundBackup.pos);
  geo.attributes.color.array.set(_groundBackup.col);
  geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
  geo.computeVertexNormals(); geo.computeBoundingSphere();
  _groundBackup = null;
}

function spawnTree(x, z) {
  if (_blocked(x, z, 2) || _treeMeshes >= TREE_MESHES_MAX) return;
  const obj = makeTree(x, z, H, _biome.leaves);
  _treeMeshes += _meshCount(obj);
  hollowTree(obj);
  treePositions.push({ x, z });
  _treeObjects.push(obj);
}

function track(obj, x, z) {
  _decorObjects.push({ obj, x, z });
  _decorMeshes += _meshCount(obj);
}
const _decorFull = () => _decorMeshes >= DECOR_MESHES_MAX;

function findFreeSpot(min, max, minDist) {
  let x, z;
  do { x = rr(min, max); z = rr(min, max); } while (!isFreeSpot(x, z, minDist));
  occupiedPositions.push({ x, z });
  return { x, z };
}

export function swapTrees(toMode) {
  if (toMode === 'balls') {
    getForestTrees().forEach(o => scene.remove(o));
    _decorObjects.forEach(({ obj }) => { obj.visible = false; });
    if (_rocksMesh) _rocksMesh.visible = false;
    _fernsMeshes.forEach(m => { m.visible = false; });
    if (_grassMesh) _grassMesh.visible = false;
    setSceneryVisible(false);
    if (_ballObjects.length === 0) {
      const allPos = [
        ...treePositions,
        ..._decorObjects.map(({ x, z }) => ({ x, z })),
      ];
      _ballObjects = allPos.map(({ x, z }) => {
        const c = makeColorBall(x, z);
        scene.add(c);
        return c;
      });
    } else {
      _ballObjects.forEach(o => scene.add(o));
    }
  } else {
    _ballObjects.forEach(o => scene.remove(o));
    getForestTrees().forEach(o => scene.add(o));
    _decorObjects.forEach(({ obj }) => { obj.visible = true; });
    if (_rocksMesh) _rocksMesh.visible = true;
    _fernsMeshes.forEach(m => { m.visible = true; });
    if (_grassMesh) _grassMesh.visible = true;
    setSceneryVisible(true);
  }
}


// ── Le fil de la forêt (PLATEAU.md, 27/12) : une nouveauté à la fois, chacune ouverte par la précédente.
// Déplacement (tuto) → la sonde et son sonar, puis, une fois lancé, « Début du protocole de collecte » → au 2e indice, la Sphère
// rouge vient à la sonde → au 6e, la stèle, si on ne l'a pas déjà lue → zone finie, elle
// revient parler du voyage.
// Le Directeur et le dock n'apparaissent qu'au retour, une fois l'océan visité (30/12 : en fin de zone, le Directeur
// tombait en plein départ). Chaque étape se déduit de la sauvegarde ; rien en exploration.
// Le regard de la caméra (queueGlance) montre où le fil continue, la forêt bouchant souvent la vue.
// 2 et pas plus : la jauge est pleine vers le 4e indice, et la transmission doit rester un moment à part.
const SPHERE_AT = 2; // indices du sonar trouvés
const STELE_WAIT = 4; // s
let _readHint = null, _sonarHint = null, _sonarPressed = false, _protocolT = 0, _steleT = STELE_WAIT;
const _hintPos = new THREE.Vector3();
addEventListener('keydown', e => { if (e.code === 'KeyQ') _sonarPressed = true; }); // Triangle à la manette aussi (player.js)

const _steleRead = () => isSonarCollected(`stele:${VESTIGES.l1_monolith}`);
const _zoneDone  = () => isLevelUnlocked(storyNext(LV.FOREST));
const _show = (npc, on) => { npc.visible = on; npc.mesh.visible = on; };

// Zone finie : la voix off, puis la Sphère rouge vient dire où aller, puis la bulle de l'océan, l'une après l'autre.
function _departure() {
  const next = storyNext(LV.FOREST);
  if (getVisitedLevels().includes(next) || isSonarCollected(`voyage:${next}`)) return;
  if (!isScreenFree() || isTravelHintShowing() || isCinematicQueued('sphere-depart')) return;
  // Partie quittée entre la fin de zone et sa venue : la file des cinématiques n'est pas sauvegardée.
  if (!isSphereLoreSeen(LV.FOREST) && !isSonarCollected('cine:sphere-forest')) { queueSphereIntercept('sphere-forest', _redBallNPC, LV.FOREST); return; }
  if (isSonarCollected('cine:sphere-depart')) { announceTravel(next); return; }
  queueSphereIntercept('sphere-depart', _redBallNPC, LV.FOREST, () => {
    _redBallNPC.paused = true;
    openDialogueSequence(_redBallNPC.name, SPHERE_DEPART(!!navigator.getGamepads?.().some(Boolean)), () => { if (_redBallNPC) _redBallNPC.paused = false; });
  });
}

export function updateForest(dt, p) {
  if (!_monolithNPC || isExplorationMode()) return;

  let read = false, sonar = false;
  if (_zoneDone()) {
    _departure();
    if (_director?.npc.visible) queueGlance('fil-directeur', () => ({ obj: _director.npc.mesh, h: 1.4, ...VISITE.forest.directeur }));
  } else if (!isTutorialActive() && !isCinematicQueued('monolithe-foret')) {
    // La consigne du sonar jusqu'au premier ping, puis le protocole : jamais deux textes à la fois.
    if (!isSonarCollected('fil:sonar')) {
      if (!_sonarHint?.isShown()) _sonarPressed = false; // un ping lancé avant la consigne ne compte pas
      if (_sonarPressed) { markSonarCollected('fil:sonar'); _protocolT = 1; }
      else sonar = true;
    } else if ((_protocolT -= dt) <= 0) triggerMonologue(MONOLOGUES.l1_protocole, 'l1_protocole'); // la bulle s'est effacée
    // Garde : une interception déjà vue se remet en file et s'annule à chaque image (et coupe la pluie au passage).
    // Écran libre : elle attend que la voix ait fini de lire l'indice, son dialogue s'ouvrait par-dessus.
    if (getSonarCollected() >= SPHERE_AT && !isSphereLoreSeen(LV.FOREST) && isScreenFree()) queueSphereIntercept('sphere-forest', _redBallNPC, LV.FOREST);
    // Plus qu'un indice et la stèle pas lue : un rappel, quand l'écran est resté libre quelques secondes.
    if (getSonarLeft() !== 1 || _steleRead() || !isScreenFree()) _steleT = STELE_WAIT;
    else if ((_steleT -= dt) <= 0) triggerMonologue(MONOLOGUES.l1_stele, 'l1_stele');
  }
  if (!_steleRead() && !isTutorialActive()) {
    const m = _monolithNPC.mesh.position;
    read = Math.hypot(p.x - m.x, p.z - m.z) < 4.5; // TALK_DIST (npc.js) : E n'y fait rien de plus loin
  }

  _readHint ??= makeWorldHint(() => _hintPos.copy(_monolithNPC.mesh.position).setY(_monolithNPC.mesh.position.y + 4.2));
  _sonarHint ??= makeWorldHint();
  // Devant la stèle, sa consigne passe avant celle du sonar.
  if (sonar && !read && isScreenFree(_sonarHint)) { _sonarHint.setText(TUTORIAL.sonar(keyLabels())); _sonarHint.show(); } else _sonarHint.hide();
  if (read && isScreenFree(_readHint)) { _readHint.setText(TUTORIAL.read(keyLabels())); _readHint.show(); } else _readHint.hide();
}

// Visite guidée (cinematics/tour.js) : plus lancée d'elle-même (le fil s'en charge), revue depuis le menu Tab.
// Le Directeur et le dock n'y sont qu'une fois arrivés.
export function tour() {
  const V = VISITE.forest;
  return [
    _monolithNPC && { obj: _monolithNPC.mesh, h: 1.8, ...V.stele },
    _director?.npc.visible && { obj: _director.npc.mesh, h: 1.4, ...V.directeur },
    _jukebox?.npc.visible  && { obj: _jukebox.npc.mesh, h: 1.2, ...V.dock },
    _redBallNPC  && { obj: _redBallNPC.mesh, npc: _redBallNPC, h: 0.3, d: 9, ...V.sphere },
  ].filter(Boolean);
}

export function load(_scene) {
  const at = getLevelSeed(LV.FOREST) === defaultSeed ? HOME_SPAWN : { x: 0, z: 0, yaw: 0 };
  spawnPoint.x = at.x; spawnPoint.z = at.z; spawnFacing = at.yaw;
  // Nouvelle partie : le monologue suit la cinématique d'arrivée (cinematics/arrival.js).
  if (!isCinematicQueued('arrivee')) triggerMonologue(MONOLOGUES.l1_arrival, 'l1_arrival');

  _biome = _rollBiome();
  _reshapeGround(_biome.leaves.ground);
  _treeMeshes = _decorMeshes = 0;
  occupiedPositions.push({ x: 0, z: 0 }); // temples, déesse : pas sur le point d'impact
  randStream('clairieres');
  _pickClearings();
  randStream('dock');
  _pickDockSpot();
  // Temples, déesse, Directeur : pas dans cette clairière.
  const unzoneVista = registerExclusionZone(VISTA.x, VISTA.z, VISTA.r);
  // Paysage tiré au dock : des tableaux du circuit Forêt, avant les arbres qu'ils remplacent.
  if (_biome !== BIOME_DEFAULT) buildScenery({ H, avoid: _inClearing, dock: _dockSpot, grass: _biome.leaves.grass });

  randStream('temples');

  for (let i = 0; i < _biome.temples; i++) {
    let tx, tz;
    do { tx = rr(-60, 60); tz = rr(-60, 60); } while (!isFreeSpot(tx, tz, 8));
    occupiedPositions.push({ x: tx, z: tz });
    track(makeTemple(tx, tz, H), tx, tz);
  }

  randStream('sphere');
  _redBallNPC = makeRedBall(rr(-40, 40), rr(-40, 40), 0);

  randStream('arbres');
  for (let c = 0; c < _biome.treeClusters; c++) {
    const cx = rr(-58, 58), cz = rr(-58, 58);
    for (let i = 0; i < 14 + Math.floor(rand() * 14); i++) {
      const r = rand() * 16, a = rand() * Math.PI * 2;
      spawnTree(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
    }
  }
  for (let i = 0; i < _biome.treeScatter; i++) spawnTree(rr(-68, 68), rr(-68, 68));

  randStream('decor');
  for (let c = 0; c < _biome.columnClusters; c++) {
    const cx = rr(-55, 55), cz = rr(-55, 55);
    for (let i = 0; i < 5 + Math.floor(rand() * 6); i++) {
      const px = cx + rr(-12, 12), pz = cz + rr(-12, 12);
      if (_blocked(px, pz, 1.5) || _decorFull()) continue;
      track(makeColumn(px, pz, H), px, pz);
    }
  }
  const scatterDecor = (n, range, make) => {
    for (let i = 0; i < Math.round(n * _biome.decor); i++) {
      const px = rr(-range, range), pz = rr(-range, range);
      if (_blocked(px, pz, 1.5) || _decorFull()) continue;
      track(make(px, pz, H), px, pz);
    }
  };
  scatterDecor(22, 68, makeColumn);
  scatterDecor(12, 65, makeMirror);
  scatterDecor(8,  65, makeStairway);
  scatterDecor(10, 65, makeScreen);
  scatterDecor(30, 68, makeSpiralPlant);

  randStream('deesse');
  {
    // Place libre la plus proche de (8, 12) : plusieurs angles par rayon. Un seul angle
    // par pas faisait dériver la spirale, jusqu'à sortir de la carte (r 79, vu le 20/10).
    let gx = 8, gz = 12;
    search: for (let r = 2; !isFreeSpot(gx, gz, 10) && r <= 56; r += 2) {
      for (let k = 0; k < 16; k++) {
        const a = rand() * Math.PI * 2;
        gx = 8 + Math.cos(a) * r;
        gz = 12 + Math.sin(a) * r;
        if (isFreeSpot(gx, gz, 10)) break search;
      }
    }
    occupiedPositions.push({ x: gx, z: gz });
    _goddessNPC = makeGoddess(gx, gz, null);
    _goddessNPC.onDialogueEnd = () => {
      triggerMonologue(MONOLOGUES.l1_goddess, 'l1_goddess');
    };
  }

  randStream('vegetation');
  const outsideClearing = (x, z) => !_blocked(x, z, 1);
  _rocksMesh    = scatterRocks(_biome.rocks, H, outsideClearing);
  _grassMesh    = scatterGrass(750, H, null, _biome.leaves.grass ?? undefined);

  _fernsMeshes  = scatterFerns(_biome.ferns, H, outsideClearing, _biome.fernStyle);
  // Toujours acceptées en clairière, 1 sur 4 ailleurs : même densité qu'avant
  // en sous-bois (~370), tapis de fleurs ~3× plus dense dans les clairières.
  _flowerMeshes = scatterFlowers(_biome.flowers, H, (x, z) => _inClearing(x, z) || rand() < 0.25, _biome.meadow);
  if (_biome.sunflowers) {
    const inField = () => { const f = rp(_biome.fields), a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * f.r;
                            return [f.x + Math.cos(a) * r, f.z + Math.sin(a) * r]; };
    _flowerMeshes.push(...scatterFlowers(_biome.sunflowers, H, outsideClearing, FLOWERS_SUNFLOWER, inField));
  }
  if (_biome.giants) _flowerMeshes.push(...scatterGiantFlowers(_biome.giants, H, outsideClearing));
  if (!isCinematicQueued('arrivee')) formCrater();

  initSonar({
    heightFn: H,
    color: 0x44FFAA,
    hardcore: 'sonar-hardcore-forest',
    onHardcore: setDanceMode,
    nodes: [
      { x: 28, z: -26,  text: SONAR_FIXED.forest[0], reward: 600 },
      { x: -34, z: 18,  text: SONAR_FIXED.forest[1], reward: 600 },
      { x: 12, z: 42,   text: SONAR_FIXED.forest[2], reward: 600 },
      { x: -20, z: -44, text: SONAR_FIXED.forest[3], reward: 600 },
    ],
    completion: { text: SONAR_COMPLETION.forest, reward: 600 },
    onComplete: _onSonarComplete,
    spots: _clearings,
  });
  // Chacun son flux : leur présence ou leur nombre de tirages peut dépendre de la progression.
  randStream('directeur'); _director = makeDirector(1, { near: true }); // circuit Forêt
  // Dock près de l'entrée, dans sa clairière.
  randStream('jukebox');   _jukebox  = makeJukebox(LV.FOREST, _dockSpot ?? { far: true, minR: 14, boundR: 26 });

  randStream('vestiges');
  addSonarTextNodes(SONAR_NODES.forest);
  unzoneVista();
  const stele = _steleSpot();
  _monolithNPC = makeMonolith(stele.x, stele.z, H, VESTIGES.l1_monolith);
  // Chaque lecture : flash du passé, une fois la stèle refermée.
  _monolithNPC.customOpen = () => {
    readStele(_monolithNPC);
    // Sonde figée dès la lecture jusqu'à la fin du flash ; la stèle se referme 1,2 s
    // après l'inscription (au lieu des 3 s habituelles), ou dès qu'on la ferme avec E.
    setPlayerFrozen(true);
    queueMonolithFlashback({ monolith: _monolithNPC.mesh, setPast: _setPast, trees: getForestTrees() });
    setTimeout(closeDialogue, VESTIGES.l1_monolith.length * 38 + 1200);
  };
  // En dernier : les bosquets évitent tout ce qui est déjà posé, et rien ne décale les tirages d'avant.
  const temples = _decorObjects.slice(0, _biome.temples), folk = [_goddessNPC.mesh, _director.npc.mesh, _jukebox.npc.mesh, _redBallNPC.mesh, _monolithNPC.mesh].map(m => m.position);
  _groves = dressForest({
    H, trees: _treeObjects, grass: _grassMesh, ferns: _fernsMeshes, flowers: _flowerMeshes, leaves: _biome.leaves,
    avoidGrass: (x, z) => inScenery(x, z, 0),
    isFree: (x, z, m) => !_blocked(x, z, m) && !_inArrivalShot(x, z) && temples.every(t => Math.hypot(t.x - x, t.z - z) > 9 + m) && folk.every(p => Math.hypot(p.x - x, p.z - z) > 5 + m),
  });
  if (_craterOn) _crushCover(groundCover());
  // Fil de la forêt : le Directeur et le dock ne sont là qu'une fois l'océan visité.
  // Posés quand même au chargement, à leur place tirée de la graine.
  if (!isExplorationMode()) {
    const back = getVisitedLevels().includes(LV.OCEAN);
    _show(_director.npc, back);
    _show(_jukebox.npc, back);
  }
}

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

export function unload(_scene) {
  // Gelée à la lecture de la stèle, la sonde n'est dégelée que par la fin du flash :
  // parti avant qu'il démarre, la file le jette et personne ne la libère.
  if (isCinematicQueued('monolithe-foret')) setPlayerFrozen(false);
  clearAmbientPool();
  disposeSonar();
  disposeScenery();
  undressForest();
  _groves = [];
  _treeObjects.forEach(o => disposeGroup(o));
  _ballObjects.forEach(o => disposeGroup(o));
  _decorObjects.forEach(({ obj }) => disposeGroup(obj));

  if (_rocksMesh) { disposeObject(_rocksMesh); scene.remove(_rocksMesh); }
  _fernsMeshes.forEach(m => { disposeObject(m); scene.remove(m); });
  if (_grassMesh) { disposeObject(_grassMesh); scene.remove(_grassMesh); }
  _flowerMeshes.forEach(m => { disposeObject(m); scene.remove(m); });
  if (_redBallNPC) {
    race.dispose(_redBallNPC);
    disposeGroup(_redBallNPC.mesh);
    _redBallNPC = null;
  }
  if (_goddessNPC) {
    disposeGroup(_goddessNPC.mesh);
    _goddessNPC = null;
  }
  removeVestige(_monolithNPC); _monolithNPC = null;
  _readHint?.dispose(); _sonarHint?.dispose(); _readHint = _sonarHint = null;

  _treeObjects.length  = 0;
  _ballObjects.length  = 0;
  _decorObjects.length = 0;
  treePositions.length = 0;
  _rocksMesh           = null;
  _fernsMeshes         = [];
  _grassMesh           = null;
  _flowerMeshes        = [];

  if (_director) { _director.dispose(); _director = null; }
  if (_jukebox)  { _jukebox.dispose();  _jukebox  = null; }
  _clearingZones.forEach(unregister => unregister());
  _clearingZones.length = 0;
  _restoreGround();
  _craterOn = false;
  if (_craterClods) { disposeObject(_craterClods); scene.remove(_craterClods); _craterClods = null; }
  _dockSpot             = null;
  _clearings.length     = 0;
  occupiedPositions.length = 0;
}
