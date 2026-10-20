// Événement calendaire : pluie de spores (désert, desert).
// Pendant la fenêtre ouverte par calendar.js, des spores tombent du ciel.
// Ratée, une spore touche le sable et disparaît définitivement — c'est cette
// perte qui donne son urgence à l'événement, contrairement au champ du ocean
// où une spore flottante attend indéfiniment.
//
// Volontairement muet : rien n'annonce ni n'explique la pluie. Seul le
// ramassage donne le retour habituel (nom de la spore), comme dans le champ.
import * as THREE from 'three';
import { scene, rr } from '../world.js';
import { activeHeightFn } from '../levelManager.js';
import { showFlash } from '../idle.js';
import { SPORE_TYPES, pickRandomSporeType, grantSpore } from './spores.js';
import { isEventActive, getEventProgress } from '../calendar.js';
import { playSfxVariant } from '../audio/sfx.js';

const SPAWN_R = 26;   // rayon autour du joueur — l'averse l'accompagne, sinon elle tomberait
                      // hors de vue. Doubler ce rayon quadruple la surface arrosée : c'est le
                      // levier de difficulté, il faut courir bien plus pour ramasser autant.
const SPAWN_H = 11;   // hauteur d'apparition — basse volontairement : plus la chute est
                      // longue, plus le joueur en mouvement a distancé les spores quand elles arrivent
const FALL_MIN = 5.5, FALL_MAX = 8.5;
const CATCH_R = 2.6;  // distance HORIZONTALE, comme le champ du ocean (1.5) — un
                      // test 3D rendait la prise beaucoup plus dure qu'elle n'en a l'air :
                      // une spore à hauteur de poitrine mangeait déjà presque tout le rayon.
const REACH_UP = 3.0; // hauteur de prise au-dessus des pieds, pour ne pas cueillir en plein ciel
const REST_TIME = 3.0; // temps au sol avant de disparaître. C'est là que se joue la prise :
                       // en courant, on ramasse surtout ce qui vient de se poser derrière soi
// Délai entre deux spores, pas leur nombre : le diviser AUGMENTE la cadence.
// Doublée par rapport au rayon de 13 u, pour une surface quatre fois plus
// grande — la densité au sol est donc divisée par deux, volontairement.
const INTERVAL_PEAK = 0.075; // au cœur de l'averse
const INTERVAL_EDGE = 0.6;   // à son début et à sa fin
// Garde-fou perf, pas un levier de réglage : au pic, la cadence et la durée de
// vie d'une spore (~1,6 s de chute + REST_TIME au sol) en donnent une soixantaine
// en vol. Trop bas, il briderait l'averse en silence. Sans ombres et avec
// géométrie/matériaux partagés, quelques dizaines de sphères ne coûtent rien.
const MAX_LIVE = 90;

let _drops = [];
let _timer = 0;
let _geo   = null;  // partagés : une averse crée trop de meshes pour allouer par spore
let _mats  = null;

function _matFor(typeId) {
  if (!_mats) _mats = {};
  if (!_mats[typeId]) {
    const t = SPORE_TYPES[typeId];
    _mats[typeId] = new THREE.MeshPhongMaterial({
      color: t.color, emissive: t.emissive, emissiveIntensity: 2.5,
      transparent: true, opacity: 0.9,
    });
  }
  return _mats[typeId];
}

function _spawn(playerPos) {
  const typeId = pickRandomSporeType();
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * SPAWN_R; // sqrt → réparti uniformément sur le disque
  const x = playerPos.x + Math.cos(a) * r;
  const z = playerPos.z + Math.sin(a) * r;

  if (!_geo) _geo = new THREE.SphereGeometry(1, 8, 6);
  // Plus grosses que dans le champ du ocean : là-bas on s'en approche, ici
  // elles doivent se lire en pleine chute à une dizaine d'unités.
  const size = typeId >= 10 ? 0.38 : typeId >= 8 ? 0.33 : typeId >= 6 ? 0.27 : 0.21;
  const mesh = new THREE.Mesh(_geo, _matFor(typeId));
  mesh.scale.setScalar(size);
  mesh.position.set(x, activeHeightFn(x, z) + SPAWN_H, z);
  scene.add(mesh);

  _drops.push({ mesh, typeId, size, vy: -rr(FALL_MIN, FALL_MAX), sway: Math.random() * Math.PI * 2, rest: 0 });
}

function _remove(i) {
  scene.remove(_drops[i].mesh); // géométrie et matériau partagés : rien à disposer ici
  _drops.splice(i, 1);
}

export function updateSporeRain(dt, playerPos) {
  if (isEventActive('sporeRain')) {
    // Cloche : l'averse enfle puis retombe, au lieu de démarrer et couper net.
    const bell     = Math.sin(getEventProgress('sporeRain') * Math.PI);
    const interval = INTERVAL_EDGE + (INTERVAL_PEAK - INTERVAL_EDGE) * bell;
    _timer -= dt;
    if (_timer <= 0 && _drops.length < MAX_LIVE) { _spawn(playerPos); _timer = interval; }
  }

  for (let i = _drops.length - 1; i >= 0; i--) {
    const d = _drops[i];
    const p = d.mesh.position;
    d.mesh.rotation.y += dt * 1.2;

    if (d.rest > 0) {
      // Posée sur le sable : elle se résorbe, ce qui montre le temps qui reste.
      d.rest -= dt;
      if (d.rest <= 0) { _remove(i); continue; }
      d.mesh.scale.setScalar(d.size * (0.35 + 0.65 * (d.rest / REST_TIME)));
    } else {
      d.sway += dt;
      p.y += d.vy * dt;
      p.x += Math.sin(d.sway) * dt * 0.35;
      const ground = activeHeightFn(p.x, p.z);
      if (p.y <= ground) { p.y = ground + d.size; d.rest = REST_TIME; }
    }

    const dx = playerPos.x - p.x, dz = playerPos.z - p.z;
    const withinReach = d.rest > 0 || (p.y > playerPos.y - 0.5 && p.y < playerPos.y + REACH_UP);
    if (withinReach && dx * dx + dz * dz < CATCH_R * CATCH_R) {
      grantSpore(d.typeId);
      showFlash(SPORE_TYPES[d.typeId].name + ' ·', true);
      playSfxVariant('spore', 5, 0.5, '');
      _remove(i);
    }
  }
}

export function disposeSporeRain() {
  for (const d of _drops) scene.remove(d.mesh);
  _drops.length = 0;
  _timer = 0;
  if (_geo) { _geo.dispose(); _geo = null; }
  if (_mats) { for (const m of Object.values(_mats)) m.dispose(); _mats = null; }
}
