// Les créatures (« Mignons » dans LORE.md) : dessin partagé avec la cage du planétarium (levels/space.js),
// et la créature libérée qui s'installe dans chaque niveau de l'histoire une fois la traque du Vicieux
// gagnée (FREED_KEY) : le même PNJ partout, une réplique par niveau. Posée et retirée par levelManager,
// animée par main.js.
import * as THREE from 'three';
import { scene, rr, randStream, isFreeSpot, occupiedPositions } from './world.js';
import { npcs } from './npc.js';
import { resolvePosition, resolveCircles } from './collision.js';
import { isSonarCollected } from './idle.js';
import { isExplorationMode } from './saveManager.js';
import { DIALOGUES, NAMES } from './dialogues.js';
import { LV } from './levelIds.js';

export const FREED_KEY = 'vicieux:libere';

const COLS = [0xF0EEFF, 0xEEF4FF, 0xFFEEF5, 0xEEFFF8, 0xFFF5EE, 0xF5F0FF];
// Le planétarium n'y est pas : elles y errent déjà toutes.
const LINES = {
  [LV.FOREST]: 'creature_forest', [LV.OCEAN]: 'creature_ocean', [LV.MOUNTAINS]: 'creature_mountains',
  [LV.ISLAND]: 'creature_island', [LV.DESERT]: 'creature_desert', [LV.CITY]: 'creature_city',
};

// Groupe centré sur le corps, regard vers +Z. tail : les trois boules de la queue (waveTail).
export function makeCreatureMesh() {
  const col = COLS[Math.floor(Math.random() * COLS.length)];
  const scale = rr(0.72, 1.05);
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshPhongMaterial({
    color: col, emissive: col, emissiveIntensity: 0.06,
    flatShading: true, transparent: true, opacity: 0.93,
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 9, 7), bodyMat);
  body.scale.y = 0.88;
  g.add(body);

  const tailMat = new THREE.MeshPhongMaterial({ color: col, flatShading: true, transparent: true, opacity: 0.70 });
  const tail = [];
  for (let t = 0; t < 3; t++) {
    const tb = new THREE.Mesh(new THREE.SphereGeometry(0.16 - t * 0.03, 5, 4), tailMat);
    tb.position.set((t - 1) * 0.22, -0.44 - t * 0.14, 0);
    tb.scale.y = 0.6;
    g.add(tb);
    tail.push(tb);
  }

  const eyeGeo = new THREE.SphereGeometry(0.13, 7, 6);
  const eyeMat = new THREE.MeshPhongMaterial({ color: 0x111122, shininess: 80 });
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.15, 0.05, 0.34);
  g.add(eyeL);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set( 0.15, 0.05, 0.34);
  g.add(eyeR);

  const hlGeo = new THREE.SphereGeometry(0.048, 4, 3);
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF });
  const hlL = new THREE.Mesh(hlGeo, hlMat);
  hlL.position.set(-0.10, 0.10, 0.44);
  g.add(hlL);
  const hlR = new THREE.Mesh(hlGeo, hlMat);
  hlR.position.set( 0.20, 0.10, 0.44);
  g.add(hlR);

  const blushGeo = new THREE.CircleGeometry(0.10, 10);
  const blushMat = new THREE.MeshBasicMaterial({ color: 0xFF99AA, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
  const blushL = new THREE.Mesh(blushGeo, blushMat);
  blushL.position.set(-0.28, -0.06, 0.28);
  blushL.rotation.y = 0.5;
  g.add(blushL);
  const blushR = new THREE.Mesh(blushGeo, blushMat);
  blushR.position.set( 0.28, -0.06, 0.28);
  blushR.rotation.y = -0.5;
  g.add(blushR);

  g.scale.setScalar(scale);
  return { group: g, mat: bodyMat, scale, tail };
}

export function waveTail(tail, phase) {
  for (let t = 0; t < tail.length; t++) {
    tail[t].position.x = (t - 1) * 0.22 + Math.sin(phase * 1.2 + t) * 0.08;
    tail[t].position.y = -0.44 - t * 0.14 + Math.sin(phase + t * 1.1) * 0.05;
  }
}

// ── La créature installée dans le niveau ──────────────────────────────────────
let _c = null; // { group, tail, baseY, phase, npc }

// Appelée après load(), graine du niveau encore posée : son flux à part (randStream) ne décale pas
// la disposition. Près du point d'apparition pour qu'on la croise. minY : sol trop bas (eau de l'île).
export function placeCreature(level, heightFn, spawn, minY = -Infinity) {
  const key = LINES[level];
  if (!key || !(isSonarCollected(FREED_KEY) || isExplorationMode())) return;
  randStream('mignon');
  for (let i = 0; i < 80; i++) {
    const a = rr(0, Math.PI * 2), d = rr(10, 24);
    const x = spawn.x + Math.cos(a) * d, z = spawn.z + Math.sin(a) * d;
    const h = heightFn(x, z);
    if (h < minY || !isFreeSpot(x, z, 3) || _blocked(x, z, h)) continue;
    occupiedPositions.push({ x, z });
    const { group, tail } = makeCreatureMesh();
    const baseY = h + 1.1;
    group.position.set(x, baseY, z);
    group.rotation.y = Math.atan2(spawn.x - x, spawn.z - z);
    scene.add(group);
    const npc = { mesh: group, name: NAMES.creature, who: 'creature', lines: DIALOGUES[key], lineIndex: 0, visible: true, hitR: 0.6 };
    npcs.push(npc);
    _c = { group, tail, baseY, phase: Math.random() * Math.PI * 2, npc };
    return;
  }
}

// Bâtiments et troncs ne sont pas tous dans occupiedPositions (ville) : un point que les colliders
// repoussent est dans un mur.
function _blocked(x, z, h) {
  const a = resolvePosition(x, z, 1.5, h), b = resolveCircles(x, z, 1.5, h);
  return a.x !== x || a.z !== z || b.x !== x || b.z !== z;
}

export function updateCreature(dt) {
  if (!_c) return;
  _c.phase += dt * 0.75;
  _c.group.position.y = _c.baseY + Math.sin(_c.phase) * 0.22;
  waveTail(_c.tail, _c.phase);
}

export function disposeCreature() {
  if (!_c) return;
  scene.remove(_c.group);
  _c.group.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  const i = npcs.indexOf(_c.npc);
  if (i !== -1) npcs.splice(i, 1);
  _c = null;
}
