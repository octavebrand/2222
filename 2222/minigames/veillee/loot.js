import * as THREE from 'three';
import { scene } from '../../world.js';
import { LOOT } from './defs.js';

// Le loot oblige à circuler : il tombe là où les ennemis meurent, donc le long
// des itinéraires, et il disparaît si on ne vient pas le chercher. Camper au
// mât coûte du signal.
const DROP_CHANCE = LOOT.dropChance;
const LIFE        = LOOT.life;
const PICK_RADIUS = LOOT.pickRadius;

const KINDS = {
  signal:   { color: 0xFFC94D, size: 0.30, ...LOOT.signal },
  data:     { color: 0xFFF0B8, size: 0.36, ...LOOT.data },
  fragment: { color: 0xFFD27A, size: 0.55 },
};

let _items = []; // [{ mesh, mat, kind, value, x, z, life, phase }]
let _clock = 0;

function _geometryFor(kind, size) {
  if (kind === 'fragment') {
    // Éclat étiré, la même silhouette que l'icône des Fragments dans les menus.
    const g = new THREE.OctahedronGeometry(size, 0);
    g.scale(0.55, 1.4, 0.55);
    return g;
  }
  return kind === 'signal'
    ? new THREE.OctahedronGeometry(size, 0)
    : new THREE.IcosahedronGeometry(size, 0);
}

function _spawn(kind, x, z, value, life) {
  const def  = KINDS[kind];
  const mat  = new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 1 });
  const mesh = new THREE.Mesh(_geometryFor(kind, def.size), mat);
  mesh.position.set(x, 0.75, z);
  scene.add(mesh);
  _items.push({ mesh, mat, kind, value, x, z, life, maxLife: life, phase: Math.random() * Math.PI * 2 });
}

// Appelé à chaque ennemi tué. Le tirage vit ici pour que le reste du code n'ait
// pas à savoir ce qui tombe ni à quelle fréquence. Retourne vrai si quelque
// chose est réellement tombé, pour que l'appelant sache s'il doit jouer le son
// de chute — sinon on l'entendrait aussi sur les 84 % de morts sans drop.
export function maybeDrop(x, z, forced = false) {
  // Le Porteur lâche toujours : c'est la récompense d'avoir su le viser en
  // priorité plutôt que le gros ennemi voisin.
  if (!forced && Math.random() > DROP_CHANCE) return false;
  const kind = Math.random() < LOOT.signalShare ? 'signal' : 'data';
  const def  = KINDS[kind];
  _spawn(kind, x, z, Math.round(def.min + Math.random() * (def.max - def.min)), LIFE);
  return true;
}

// Fragment lâché par un boss (cf defs.js/BOSS) : précieux, il reste deux fois
// plus longtemps au sol que le loot ordinaire.
export function dropFragment(x, z) {
  _spawn('fragment', x, z, 1, LIFE * 2);
}

function _remove(i) {
  const it = _items[i];
  scene.remove(it.mesh);
  it.mesh.geometry.dispose();
  it.mat.dispose();
  _items.splice(i, 1);
}

export function clearLoot() {
  for (let i = _items.length - 1; i >= 0; i--) _remove(i);
}

// onPick(kind, value) est appelé au ramassage.
export function updateLoot(dt, playerPos, onPick) {
  _clock += dt;
  for (let i = _items.length - 1; i >= 0; i--) {
    const it = _items[i];
    it.life -= dt;

    const dx = playerPos.x - it.x, dz = playerPos.z - it.z;
    if (dx * dx + dz * dz < PICK_RADIUS * PICK_RADIUS) {
      onPick(it.kind, it.value);
      _remove(i);
      continue;
    }
    if (it.life <= 0) { _remove(i); continue; }

    it.mesh.rotation.y = _clock * 1.8 + it.phase;
    it.mesh.position.y = 0.75 + Math.sin(_clock * 2.4 + it.phase) * 0.12;
    // Le clignotement accélère à l'approche de la disparition : on voit de loin
    // qu'il faut se dépêcher.
    const urgency = 1 - it.life / it.maxLife;
    const blink   = Math.sin(_clock * (6 + urgency * 26) + it.phase);
    it.mat.opacity = it.life > it.maxLife * 0.45 ? 1 : 0.45 + 0.55 * (blink * 0.5 + 0.5);
  }
}
