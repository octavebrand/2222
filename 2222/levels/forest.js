import { rr, isFreeSpot, occupiedPositions, registerExclusionZone, scene, H } from '../world.js';
export { H as heightFn };
import { makeTree, makeColumn, makeTemple,
         makeSpiralPlant, makeMirror, makeStairway, makeScreen, makeColorBall } from '../objects.js';
import { scatterGrass, scatterFerns, scatterFlowers, scatterRocks } from '../vegetation.js';
import { makeGoddess, makeRedBall, closeDialogue, npcs } from '../npc.js';
import { setPlayerFrozen } from '../player.js';
import * as race from '../minigames/race.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { initSonar, disposeSonar, addSonarTextNodes } from '../minigames/sonar.js';
import { makeMonolith, makeBuriedSphere, removeVestige, readStele } from '../vestiges.js';
import { makeDirector } from '../director.js';
import { makeJukebox } from '../jukebox.js';
import { makeDancer } from '../minigames/dance.js';
import { MONOLOGUES, VESTIGES, SONAR_NODES, SONAR_FIXED, SONAR_COMPLETION, CINEMATICS } from '../dialogues.js';
import { queuePortalGuide } from '../cinematics/portalGuide.js';
import { queueSphereIntercept } from '../cinematics/sphereIntercept.js';
import { queueMonolithFlashback } from '../cinematics/monolithFlashback.js';
import { isCinematicQueued } from '../cinematics/index.js';
import { unlockLevel, isSonarCollected } from '../idle.js';
import { refreshPortalLocks, stashPortals } from '../portals.js';
import { getLastMainLevel, currentLevel } from '../levelManager.js';
import { save } from '../saveManager.js';
import { LV, storyNext } from '../levelIds.js';

// Complétion sonar → débloque le niveau suivant de l'histoire (STORY_ORDER).
function _onSonarComplete() {
  unlockLevel(storyNext(LV.FOREST));
  queuePortalGuide('zone-forest', storyNext(LV.FOREST), CINEMATICS.portalNext); // montre où aller ensuite
  // Jamais parlé à la Sphère rouge : elle vient intercepter la sonde avant le départ.
  queueSphereIntercept('sphere-forest', _redBallNPC, LV.FOREST);
  refreshPortalLocks(getLastMainLevel());
  save(currentLevel);
}

export const atmosphere = {
  fogColor:     0xFF9977,
  fogNear:      40,
  fogFar:       140,
  dayTimeStart: 70,
  skyPreset:    'default',
};

const treePositions = [];
let _treeObjects    = [];
export const getForestTrees = () => _treeObjects; // cinématique d'arrivée : les arbres ploient sous l'onde de choc
export const getForestObstacles = () => [..._treeObjects.map(o => o.position), ..._decorObjects.map(d => d.obj.position)]; // et sa caméra évite troncs et colonnes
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
let _dancer         = null;
let _monolithNPC    = null;
let _sphereNPC      = null;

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
    if (_clearings.some(c => Math.hypot(x - c.x, z - c.z) < 24)) continue;
    _clearings.push({ x, z });
    _clearingZones.push(registerExclusionZone(x, z, CLEARING_R));
  }
}

// Le point d'apparition (0, 0) compte comme une clairière : la sonde y tombe du
// ciel dans la cinématique d'arrivée, il faut voir l'impact.
const ARRIVAL_R = 8;
function _inClearing(x, z, margin = 0) {
  return Math.hypot(x, z) < ARRIVAL_R + margin ||
         _clearings.some(c => Math.hypot(x - c.x, z - c.z) < CLEARING_R + margin);
}

// Flash du passé (monolithe) : la forêt n'existait pas encore.
function _setPast(on) {
  _treeObjects.forEach(o => { o.visible = !on; });
  _decorObjects.forEach(({ obj }) => { obj.visible = !on; });
  for (const m of [_rocksMesh, _grassMesh, ..._fernsMeshes, ..._flowerMeshes]) if (m) m.visible = !on;
  // PNJ (Déesse, Directeur, Danseur, Sphère rouge…) et portails : n'existaient pas.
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
  stashPortals(on);
}


function spawnTree(x, z) {
  if (_inClearing(x, z, 2)) return;
  const obj = makeTree(x, z, H);
  treePositions.push({ x, z });
  _treeObjects.push(obj);
}

function track(obj, x, z) {
  _decorObjects.push({ obj, x, z });
}

function findFreeSpot(min, max, minDist) {
  let x, z;
  do { x = rr(min, max); z = rr(min, max); } while (!isFreeSpot(x, z, minDist));
  occupiedPositions.push({ x, z });
  return { x, z };
}

export function swapTrees(toMode) {
  if (toMode === 'balls') {
    _treeObjects.forEach(o => scene.remove(o));
    _decorObjects.forEach(({ obj }) => { obj.visible = false; });
    if (_rocksMesh) _rocksMesh.visible = false;
    _fernsMeshes.forEach(m => { m.visible = false; });
    if (_grassMesh) _grassMesh.visible = false;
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
    _treeObjects.forEach(o => scene.add(o));
    _decorObjects.forEach(({ obj }) => { obj.visible = true; });
    if (_rocksMesh) _rocksMesh.visible = true;
    _fernsMeshes.forEach(m => { m.visible = true; });
    if (_grassMesh) _grassMesh.visible = true;
  }
}


export function load(_scene) {
  // Nouvelle partie : le monologue suit la cinématique d'arrivée (cinematics/arrival.js).
  if (!isCinematicQueued('arrivee')) triggerMonologue(MONOLOGUES.l1_arrival, 'l1_arrival');

  occupiedPositions.push({ x: 0, z: 0 }); // temples, déesse : pas sur le point d'impact
  _pickClearings();

  for (let i = 0; i < 4; i++) {
    let tx, tz;
    do { tx = rr(-60, 60); tz = rr(-60, 60); } while (!isFreeSpot(tx, tz, 8));
    occupiedPositions.push({ x: tx, z: tz });
    track(makeTemple(tx, tz, H), tx, tz);
  }

  _redBallNPC = makeRedBall(rr(-40, 40), rr(-40, 40), 0);

  for (let c = 0; c < 8; c++) {
    const cx = rr(-58, 58), cz = rr(-58, 58);
    for (let i = 0; i < 14 + Math.floor(Math.random() * 14); i++) {
      const r = Math.random() * 16, a = Math.random() * Math.PI * 2;
      spawnTree(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
    }
  }
  for (let i = 0; i < 40; i++) spawnTree(rr(-68, 68), rr(-68, 68));

  for (let c = 0; c < 5; c++) {
    const cx = rr(-55, 55), cz = rr(-55, 55);
    for (let i = 0; i < 5 + Math.floor(Math.random() * 6); i++) {
      const px = cx + rr(-12, 12), pz = cz + rr(-12, 12);
      if (_inClearing(px, pz, 1.5)) continue;
      track(makeColumn(px, pz, H), px, pz);
    }
  }
  const scatterDecor = (n, range, make) => {
    for (let i = 0; i < n; i++) {
      const px = rr(-range, range), pz = rr(-range, range);
      if (_inClearing(px, pz, 1.5)) continue;
      track(make(px, pz, H), px, pz);
    }
  };
  scatterDecor(22, 68, makeColumn);
  scatterDecor(12, 65, makeMirror);
  scatterDecor(8,  65, makeStairway);
  scatterDecor(10, 65, makeScreen);
  scatterDecor(30, 68, makeSpiralPlant);

  {
    let gx = 8, gz = 12;
    let r = 0;
    while (!isFreeSpot(gx, gz, 10)) {
      r += 2;
      const a = Math.random() * Math.PI * 2;
      gx = 8 + Math.cos(a) * r;
      gz = 12 + Math.sin(a) * r;
    }
    occupiedPositions.push({ x: gx, z: gz });
    _goddessNPC = makeGoddess(gx, gz, null);
    _goddessNPC.onDialogueEnd = () => {
      triggerMonologue(MONOLOGUES.l1_goddess, 'l1_goddess');
    };
  }

  const outsideClearing = (x, z) => !_inClearing(x, z, 1);
  _rocksMesh    = scatterRocks(50, H, outsideClearing);
  _grassMesh    = scatterGrass(750, H);
  _fernsMeshes  = scatterFerns(400, H, outsideClearing);
  // Toujours acceptées en clairière, 1 sur 4 ailleurs : même densité qu'avant
  // en sous-bois (~370), tapis de fleurs ~3× plus dense dans les clairières.
  _flowerMeshes = scatterFlowers(1600, H, (x, z) => _inClearing(x, z) || Math.random() < 0.25);

  initSonar({
    heightFn: H,
    color: 0x44FFAA,
    hardcore: 'sonar-hardcore-forest',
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
  _director = makeDirector(1, { near: true }); // circuit Forêt
  _jukebox  = makeJukebox(0, { far: true });
  _dancer   = makeDancer(H);

  addSonarTextNodes(SONAR_NODES.forest);
  _monolithNPC = makeMonolith(22, 15, H, VESTIGES.l1_monolith);
  // Première lecture : flash du passé, une fois la stèle refermée.
  _monolithNPC.customOpen = () => {
    readStele(_monolithNPC);
    if (isSonarCollected('cine:monolithe-foret')) return;
    // Sonde figée dès la lecture jusqu'à la fin du flash ; la stèle se referme 1,2 s
    // après l'inscription (au lieu des 3 s habituelles), ou dès qu'on la ferme avec E.
    setPlayerFrozen(true);
    queueMonolithFlashback({ monolith: _monolithNPC.mesh, setPast: _setPast, trees: _treeObjects });
    setTimeout(closeDialogue, VESTIGES.l1_monolith.length * 38 + 1200);
  };
  _sphereNPC   = makeBuriedSphere(-18, 28, H, VESTIGES.l1_sphere);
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
  clearAmbientPool();
  disposeSonar();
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
  removeVestige(_sphereNPC);   _sphereNPC   = null;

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
  if (_dancer)   { _dancer.dispose();   _dancer   = null; }
  _clearingZones.forEach(unregister => unregister());
  _clearingZones.length = 0;
  _clearings.length     = 0;
  occupiedPositions.length = 0;
}
