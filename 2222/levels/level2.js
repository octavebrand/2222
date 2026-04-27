import * as THREE from 'three';
import { rr, isFreeSpot, occupiedPositions, scene, H } from '../world.js';
export { H as heightFn };
import { terrainMesh_ } from '../world.js';
import { makeColumn } from '../objects.js';
import { makeRedBall } from '../npc.js';
import * as race  from '../minigames/race.js';
import * as catchGame  from '../minigames/catch.js';
import * as memoryGame from '../minigames/memory.js';

export const atmosphere = {
  fogColor:     0x8899CC,
  fogNear:      30,
  fogFar:       110,
  dayTimeStart: 210,
  skyPreset:    'default',
};

const COLS = [0xFFEE44, 0x44DDFF, 0xFF88AA, 0x88FF44, 0xAA44FF, 0xFFAA22, 0x44FFCC, 0xFFFFAA];
const _objects   = [];
const _decoBalls = [];  // boules flottantes passées au Memory
let _origTerrainMat = null;
let _redBallNPC = null;
const _blueMat = new THREE.MeshPhongMaterial({ color: 0xBBCCFF, emissive: 0x6688FF, emissiveIntensity: 0.12, flatShading: true });

function add(obj) { scene.add(obj); _objects.push(obj); return obj; }

function findFreeSpot(min, max, minDist) {
  let x, z;
  do { x = rr(min, max); z = rr(min, max); } while (!isFreeSpot(x, z, minDist));
  occupiedPositions.push({ x, z });
  return { x, z };
}

export function load(_scene) {
  // Sol bleu
  _origTerrainMat = terrainMesh_.material;
  terrainMesh_.material = _blueMat;

  // 250 boules colorées
  for (let i = 0; i < 250; i++) {
    const x = rr(-70, 70), z = rr(-70, 70);
    const r = rr(0.2, 1.8), dy = rr(0, 8);
    const col = COLS[Math.floor(Math.random() * COLS.length)];
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(r, 24, 16),
      new THREE.MeshPhongMaterial({ color: col, flatShading: true })
    );
    ball.position.set(x, H(x, z) + r + dy, z);
    add(ball);
    _decoBalls.push(ball);
    occupiedPositions.push({ x, z });
  }

  // 15 colonnes
  for (let i = 0; i < 15; i++) {
    const { x, z } = findFreeSpot(-65, 65, 3);
    add(makeColumn(x, z, H));
  }

  _redBallNPC = makeRedBall(rr(-40, 40), rr(-40, 40));
  catchGame.load();
  memoryGame.load(_decoBalls);
}

export function unload(_scene) {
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
    o.traverse(child => {
      if (child.isMesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
        else child.material.dispose();
      }
    });
    scene.remove(o);
  });
  catchGame.stop();
  memoryGame.stop();
  _objects.length   = 0;
  _decoBalls.length = 0;
  occupiedPositions.length = 0;
}

export function swapTrees() {}

export function updateLevel2(dt, playerPos) {
  catchGame.update(dt, playerPos);
  memoryGame.update(dt, playerPos);
}
