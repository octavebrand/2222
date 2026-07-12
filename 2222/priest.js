import * as THREE from 'three';
import { scene, rr } from './world.js';
import { activeHeightFn, currentLevel } from './levelManager.js';
import { openDialogue } from './npc.js';
import { markPriestCaptured, isPriestCaptured } from './questState.js';
import { freeAllGhosts } from './levels/level2.js';

const LINES = [
  'Je les aimais... je voulais juste... les garder...',
  'Ils étaient si beaux, si lumineux... je ne pouvais pas les laisser partir...',
  "J'avais tort. Je le savais. Mais l'amour m'aveuglait...",
  "Je les ai brisés en voulant les protéger... quelle folie...",
  "Libérez-les, je vous en supplie... c'est ma dernière prière.",
];

const SPEED_BASE  = 5.5;
const SPEED_PANIC = 9.5;
const PANIC_DIST  = 5.0;
const CATCH_DIST  = 1.5;
const BOUND       = 60;

let _priest       = null;
let _trackedLevel = -1;

function _buildMesh() {
  const g   = new THREE.Group();
  const mat = new THREE.MeshPhongMaterial({
    color: 0x2a3040, emissive: 0x0a1020, emissiveIntensity: 0.4,
    flatShading: true, transparent: true, opacity: 0.85,
  });

  // Corps long et fin — robe de prêtre
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 7, 5), mat);
  body.scale.set(0.75, 1.7, 0.75);
  body.position.y = 0.65;
  g.add(body);

  // Tête
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 7, 5), mat);
  head.position.y = 1.75;
  g.add(head);

  // Yeux vides — blancs, inquiétants (contraste avec les mignons)
  const eyeGeo = new THREE.SphereGeometry(0.065, 5, 4);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xEEEEFF });
  const eyeL   = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.09, 1.77, 0.18);
  g.add(eyeL);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set( 0.09, 1.77, 0.18);
  g.add(eyeR);

  // Traîne — robe qui flotte derrière
  const tailMat = new THREE.MeshPhongMaterial({
    color: 0x1a2030, flatShading: true, transparent: true, opacity: 0.60,
  });
  for (let t = 0; t < 5; t++) {
    const tb = new THREE.Mesh(new THREE.SphereGeometry(0.20 - t * 0.025, 5, 4), tailMat);
    tb.position.set((t % 2 === 0 ? -0.06 : 0.06), -0.05 - t * 0.22, 0);
    tb.scale.y = 0.5;
    g.add(tb);
  }

  return g;
}

function _spawn(levelIndex) {
  if (isPriestCaptured(levelIndex)) return;

  const x = rr(-50, 50);
  const z = rr(-50, 50);

  const mesh = _buildMesh();
  mesh.position.set(x, activeHeightFn(x, z) + 0.15, z);
  scene.add(mesh);

  _priest = { mesh, phase: 0, caught: false, levelIndex };
}

function _cleanup() {
  if (!_priest) return;
  scene.remove(_priest.mesh);
  _priest.mesh.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material) c.material.dispose();
  });
  _priest = null;
}

function _onCatch() {
  _priest.caught = true;
  const levelIndex = _priest.levelIndex;
  const allDone    = markPriestCaptured(levelIndex);

  const fakeNpc = {
    mesh:      _priest.mesh,
    name:      'Le Prêtre',
    lines:     [LINES[levelIndex]],
    lineIndex: 0,
    visible:   true,
    onDialogueEnd: () => {
      _cleanup();
      if (allDone) {
        freeAllGhosts(50000);
      }
    },
  };
  openDialogue(fakeNpc);
}

export function updatePriest(dt, playerPos) {
  const lvl = currentLevel;

  if (lvl !== _trackedLevel) {
    _cleanup();
    _trackedLevel = lvl;
    _spawn(lvl);
  }

  if (!_priest || _priest.caught) return;

  _priest.phase += dt;

  const dx   = _priest.mesh.position.x - playerPos.x;
  const dz   = _priest.mesh.position.z - playerPos.z;
  const dist = Math.sqrt(dx * dx + dz * dz);

  if (dist < CATCH_DIST) { _onCatch(); return; }

  const speed  = dist < PANIC_DIST ? SPEED_PANIC : SPEED_BASE;
  const len    = dist > 0.01 ? dist : 1;
  let   fleeX  = dx / len;
  let   fleeZ  = dz / len;

  // Rebondir sur les bords
  const nx = _priest.mesh.position.x + fleeX * speed * dt;
  const nz = _priest.mesh.position.z + fleeZ * speed * dt;
  if (Math.abs(nx) > BOUND) fleeX *= -1;
  if (Math.abs(nz) > BOUND) fleeZ *= -1;

  _priest.mesh.position.x += fleeX * speed * dt;
  _priest.mesh.position.z += fleeZ * speed * dt;
  _priest.mesh.position.y  = activeHeightFn(_priest.mesh.position.x, _priest.mesh.position.z)
                           + 0.15 + Math.sin(_priest.phase * 2.5) * 0.12;

  _priest.mesh.rotation.y = Math.atan2(fleeX, fleeZ);
  _priest.mesh.rotation.z = Math.sin(_priest.phase * 5) * 0.06; // frisson de peur
}
