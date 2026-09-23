import { rr, isFreeSpot, occupiedPositions, scene, H } from '../world.js';
export { H as heightFn };
import { makeTree, makeColumn, makeTemple,
         makeSpiralPlant, makeMirror, makeStairway, makeScreen, makeColorBall } from '../objects.js';
import { scatterGrass, scatterFerns, scatterFlowers, scatterRocks } from '../vegetation.js';
import { makeGoddess, makeRedBall } from '../npc.js';
import * as race from '../minigames/race.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { spawnPriest, removePriest } from '../priest.js';
import { initSonar, disposeSonar, addSonarTextNodes } from '../minigames/sonar.js';
import { makeMonolith, makeBuriedSphere, removeVestige } from '../vestiges.js';
import { makeDirector } from '../director.js';
import { makeJukebox } from '../jukebox.js';
import { MONOLOGUES, VESTIGES, SONAR_NODES, SONAR_FIXED, SONAR_COMPLETION } from '../dialogues.js';
import { unlockLevel } from '../idle.js';
import { refreshPortalLocks } from '../portals.js';
import { getLastMainLevel, currentLevel } from '../levelManager.js';
import { save } from '../saveManager.js';

// Complétion sonar → débloque le portail vers level4 (LEVELS[1]).
function _onSonarComplete() {
  unlockLevel(1);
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
let _ballObjects    = [];
const _decorObjects = [];
let _rocksMesh      = null;
let _priestNPC      = null;
let _priestTimer    = null;
let _fernsMeshes    = [];
let _grassMesh      = null;
let _flowerMeshes   = [];
let _redBallNPC     = null;
let _goddessNPC     = null;
let _director       = null;
let _jukebox        = null;
let _monolithNPC    = null;
let _sphereNPC      = null;


function spawnTree(x, z) {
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
  triggerMonologue(MONOLOGUES.l1_arrival, 'l1_arrival');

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
      track(makeColumn(px, pz, H), px, pz);
    }
  }
  for (let i = 0; i < 22; i++) {
    const px = rr(-68, 68), pz = rr(-68, 68);
    track(makeColumn(px, pz, H), px, pz);
  }

  for (let i = 0; i < 12; i++) { const px = rr(-65, 65), pz = rr(-65, 65); track(makeMirror(px, pz, H), px, pz); }
  for (let i = 0; i < 8;  i++) { const px = rr(-65, 65), pz = rr(-65, 65); track(makeStairway(px, pz, H), px, pz); }
  for (let i = 0; i < 10; i++) { const px = rr(-65, 65), pz = rr(-65, 65); track(makeScreen(px, pz, H), px, pz); }
  for (let i = 0; i < 30; i++) { const px = rr(-68, 68), pz = rr(-68, 68); track(makeSpiralPlant(px, pz, H), px, pz); }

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

  _rocksMesh    = scatterRocks(50, H);
  _grassMesh    = scatterGrass(750, H);
  _fernsMeshes  = scatterFerns(400, H);
  _flowerMeshes = scatterFlowers(400, H);

  const delay = 30000 + Math.random() * 60000;
  _priestTimer = setTimeout(() => { _priestNPC = spawnPriest(0, H); }, delay);

  initSonar({
    heightFn: H,
    color: 0x44FFAA,
    nodes: [
      { x: 28, z: -26,  text: SONAR_FIXED.level1[0], reward: 600 },
      { x: -34, z: 18,  text: SONAR_FIXED.level1[1], reward: 600 },
      { x: 12, z: 42,   text: SONAR_FIXED.level1[2], reward: 600 },
      { x: -20, z: -44, text: SONAR_FIXED.level1[3], reward: 600 },
    ],
    completion: { text: SONAR_COMPLETION.level1, reward: 600 },
    onComplete: _onSonarComplete,
  });
  _director = makeDirector(1); // circuit Forêt
  _jukebox  = makeJukebox(0);

  addSonarTextNodes(SONAR_NODES.level1);
  _monolithNPC = makeMonolith(22, 15, H, VESTIGES.l1_monolith);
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
  clearTimeout(_priestTimer);
  removePriest(_priestNPC);
  _priestNPC = null;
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
  occupiedPositions.length = 0;
}
