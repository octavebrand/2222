import * as THREE from 'three';
import { scene } from '../../world.js';

// Le sonar ne révèle QUE le passé : les tronçons déjà empruntés par un ennemi,
// et seulement ceux proches du joueur. Jamais ce qui va venir — la carte se
// mémorise en observant, le sonar n'est qu'un rattrapage pour qui a oublié.
// Il est volontairement coûteux en temps de recharge, sinon il remplacerait la
// mémoire au lieu de la seconder.
export const COOLDOWN = 22;   // secondes
const REVEAL_RADIUS   = 16;   // portée autour du joueur
const REVEAL_LIFE     = 3.5;  // durée d'affichage
const LINE_WIDTH      = 0.42;
const LINE_COLOR      = 0x9EE8FF;

let _lines    = []; // [{ mesh, mat, elapsed }]
let _cooldown = 0;

export function markSeen(route, seg) {
  (route.seen ??= new Set()).add(seg);
}

export function reset() {
  clear();
  _cooldown = 0;
}

export function clear() {
  _lines.forEach(l => { scene.remove(l.mesh); l.mesh.geometry.dispose(); l.mat.dispose(); });
  _lines.length = 0;
}

export function cooldownLeft() { return _cooldown; }
export function isReady()      { return _cooldown <= 0; }

function _segmentMidpoint(route, seg) {
  const p0 = route.points[seg], p1 = route.points[seg + 1];
  return { x: (p0.x + p1.x) / 2, z: (p0.z + p1.z) / 2 };
}

function _drawSegment(route, seg) {
  const p0 = route.points[seg], p1 = route.points[seg + 1];
  const len = route.segLen[seg];
  const mat = new THREE.MeshBasicMaterial({ color: LINE_COLOR, transparent: true, opacity: 0.9 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(LINE_WIDTH, 0.04, len), mat);
  mesh.position.set((p0.x + p1.x) / 2, 0.05, (p0.z + p1.z) / 2);
  mesh.lookAt(p1.x, 0.05, p1.z);
  scene.add(mesh);
  _lines.push({ mesh, mat, elapsed: 0 });
}

// Retourne le nombre de tronçons révélés — 0 veut dire « rien de connu ici »,
// ce qui mérite un retour au joueur plutôt qu'un silence.
export function trigger(routes, playerPos) {
  if (_cooldown > 0) return -1;
  clear();

  let drawn = 0;
  const r2 = REVEAL_RADIUS * REVEAL_RADIUS;
  for (const route of routes) {
    if (!route.seen) continue;
    for (const seg of route.seen) {
      const mid = _segmentMidpoint(route, seg);
      const dx = mid.x - playerPos.x, dz = mid.z - playerPos.z;
      if (dx * dx + dz * dz > r2) continue;
      _drawSegment(route, seg);
      drawn++;
    }
  }
  if (drawn > 0) _cooldown = COOLDOWN;
  return drawn;
}

export function update(dt) {
  if (_cooldown > 0) _cooldown = Math.max(0, _cooldown - dt);
  for (let i = _lines.length - 1; i >= 0; i--) {
    const l = _lines[i];
    l.elapsed += dt;
    l.mat.opacity = 0.9 * Math.max(0, 1 - l.elapsed / REVEAL_LIFE);
    if (l.elapsed > REVEAL_LIFE) {
      scene.remove(l.mesh); l.mesh.geometry.dispose(); l.mat.dispose();
      _lines.splice(i, 1);
    }
  }
}
