import { rr, isFreeSpot, occupiedPositions, scene, H } from '../world.js';
export { H as heightFn };
import { makeTree, makeColumn, makeTemple,
         makeSpiralPlant, makeMirror, makeStairway, makeScreen, makeColorBall } from '../objects.js';
import { scatterGrass, scatterFerns, scatterFlowers, scatterRocks } from '../vegetation.js';
import { makeGoddess, makeRedBall } from '../npc.js';
import * as race from '../minigames/race.js';
import * as fog  from '../minigames/fog.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { spawnPriest, removePriest } from '../priest.js';
import { initSonar, disposeSonar, addSonarTextNodes } from '../minigames/sonar.js';
import { makeMonolith, makeBuriedSphere, removeVestige } from '../vestiges.js';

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
  triggerMonologue('Initialisation complète. Atmosphère respirable. Début du protocole de collecte.', 'l1_arrival');

  for (let i = 0; i < 4; i++) {
    let tx, tz;
    do { tx = rr(-60, 60); tz = rr(-60, 60); } while (!isFreeSpot(tx, tz, 8));
    occupiedPositions.push({ x: tx, z: tz });
    track(makeTemple(tx, tz, H), tx, tz);
  }

  _redBallNPC = makeRedBall(rr(-40, 40), rr(-40, 40));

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
    const _origGodEnd = _goddessNPC.onDialogueEnd;
    _goddessNPC.onDialogueEnd = () => {
      _origGodEnd();
      triggerMonologue('Entité locale observée. Comportement non-hostile. Donnée enregistrée.', 'l1_goddess');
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
      {
        x: 28, z: -26,
        text: 'Structure mégalithique. Matériaux non-répertoriés. Aucune signature énergétique récente. Fonction : indéterminée. Données archivées.',
        reward: 600,
      },
      {
        x: -34, z: 18,
        text: 'Réseau mycélien détecté à 0.8m de profondeur. Échanges chimiques actifs entre individus. Les arbres communiquent. Donnée ajoutée.',
        reward: 600,
      },
      {
        x: 12, z: 42,
        text: 'Surface réfléchissante anormale. Composition moléculaire inconnue. Décalage temporel de 0.3 secondes dans le reflet. Anomalie enregistrée.',
        reward: 600,
      },
      {
        x: -20, z: -44,
        text: 'Signal résiduel localisé. Origine estimée : pré-arrivée. Quelqu\'un transmettait depuis ici. Données corrompues. Fragment récupéré.',
        reward: 600,
      },
    ],
  });
  addSonarTextNodes([
    'Structure végétale dense. Formes récurrentes. Répertoriées.',
    'Présence de constructions abandonnées. Origine : indéterminée. Ajout au rapport.',
    'Les surfaces réfléchissantes perturbent la calibration. Note enregistrée.',
    'Végétation en bonne santé. Le monde a continué sans eux.',
    'Aucun signal entrant. Transmission sortante : active.',
  ]);
  _monolithNPC = makeMonolith(22, 15, H, 'AN 2301 — BON POUR HABITATION — ZONE OXYGENE 13%');
  _sphereNPC   = makeBuriedSphere(-18, 28, H, 'Le chien s\'appelait Pluie.');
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
    fog.dispose(_goddessNPC);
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

  occupiedPositions.length = 0;
}
