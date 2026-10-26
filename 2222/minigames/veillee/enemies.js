import * as THREE from 'three';
import { scene, _dummy } from '../../world.js';
import { ENEMY_DEFS, ECHO_FRAGMENT, REVEAL_RADIUS, BOSS } from './defs.js';
import { playSfxAt, startSfxLoop, stopSfxLoop } from '../../audio/sfx.js';

// Le Spectre n'est visible (et ciblable) que révélé : par la présence du joueur
// ou par la zone d'un Brouilleur. Caché, on ne lit qu'une distorsion sombre.
export { REVEAL_RADIUS };
const GHOST_DIM = 0.16; // teinte appliquée à l'instance tant qu'il est caché

// Un pool par type : les formes diffèrent, donc une seule InstancedMesh ne peut
// pas les porter. 40 instances par type couvrent largement une vague, fragments
// d'Écho compris.
const MAX_PER_TYPE = 40;

let _pools   = {}; // type → { mesh, mat }
let _enemies = []; // [{ type, def, alive, hp, maxHP, route, seg, t, x, z, remaining, … }]
let _pending = []; // fragments à insérer — voir splitOnDeath()
let _clock   = 0;

const _tint      = new THREE.Color();
const _tintDirty = new Set(); // pools dont instanceColor a changé cette frame

function _geometryFor(def) {
  if (def.shape === 'tetra')   return new THREE.TetrahedronGeometry(def.size, 0);
  if (def.shape === 'dodeca')  return new THREE.DodecahedronGeometry(def.size, 0);
  if (def.shape === 'icosa')   return new THREE.IcosahedronGeometry(def.size, 0);
  if (def.shape === 'octa')    return new THREE.OctahedronGeometry(def.size, 0);
  // losange plat : un octaèdre aplati, qui glisse sans tourner
  if (def.shape === 'diamond') {
    const g = new THREE.OctahedronGeometry(def.size, 0);
    g.scale(1, 0.45, 1.5);
    return g;
  }
  return new THREE.SphereGeometry(def.size, 12, 8);
}

export function buildEnemyPool() {
  for (const [type, def] of Object.entries(ENEMY_DEFS)) {
    const mat  = new THREE.MeshPhongMaterial({
      color: def.color, emissive: def.core, emissiveIntensity: 0.55, flatShading: true,
    });
    const mesh = new THREE.InstancedMesh(_geometryFor(def), mat, MAX_PER_TYPE);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Le culling de frustum d'un InstancedMesh se base sur la bounding sphere de
    // la géométrie DE BASE, centrée sur l'origine du mesh — il ignore où
    // setMatrixAt() place réellement les instances. Le mesh reste à (0,0,0)
    // alors que les ennemis vivent autour du hub : Three.js le jugeait hors-champ
    // et sautait tout le rendu dès que l'origine quittait le frustum, d'où des
    // ennemis qui disparaissaient au moindre mouvement de caméra. Quelques
    // dizaines d'instances ne coûtent rien à toujours dessiner.
    mesh.frustumCulled = false;
    // La couleur d'instance (flash d'impact, Spectre caché) est créée ICI, à
    // vide : sinon elle apparaît à la première utilisation, le matériau change
    // de variante de shader et Three.js le recompile en pleine partie — une
    // saccade à chaque premier ennemi de chaque type.
    mesh.setColorAt(0, _tint.setRGB(1, 1, 1));
    mesh.count = 0;
    scene.add(mesh);
    _pools[type] = { mesh, mat };
  }
}

export function disposeEnemyPool() {
  for (const pool of Object.values(_pools)) {
    scene.remove(pool.mesh);
    pool.mesh.geometry.dispose();
    pool.mat.dispose();
  }
  _pools = {};
  _enemies.length = 0;
  _pending.length = 0;
}

export function resetEnemies() {
  _enemies.length = 0;
  _pending.length = 0;
  for (const pool of Object.values(_pools)) pool.mesh.count = 0;
  // Sans les ennemis, plus aucun appel à updateShields() ne repassera par le
  // front descendant — quitter en pleine protection le laisserait tourner.
  stopSfxLoop('obs-bouclier-boucle');
}

export function getEnemies() { return _enemies; }

function _make(type, route, hp, { seg = 0, t = 0, scale = 1, isFragment = false, boss = false } = {}) {
  const def = ENEMY_DEFS[type];
  const p0  = route.points[seg], p1 = route.points[seg + 1];
  return {
    type, def, alive: true, hp, maxHP: hp,
    route, seg, t, scale, isFragment, boss,
    damage: def.damage * (boss ? BOSS.damageMul : 1), // PV retirés à la base s'il passe
    x: p0.x + (p1.x - p0.x) * t,
    z: p0.z + (p1.z - p0.z) * t,
    remaining: route.remainAt[seg] - t * route.segLen[seg],
    slowMul: 1, slowLeft: 0,
    frozenLeft: 0,         // capacité freeze — minuterie à part, cf freezeEnemy
    flash: 0,              // secondes de flash blanc restantes après un impact
    revealed: !def.ghost,  // seul le Spectre démarre caché
    shielded: 0,           // réduction de dégâts héritée d'un Porteur vivant
    phase: Math.random() * Math.PI * 2, // décale les signatures de mouvement
    roll: 0,
  };
}

// hp arrive déjà multiplié pour un boss (cf index.js/_startWave) ; ici seulement
// sa taille et ses dégâts.
export function spawnEnemy(route, type, hp, boss = false) {
  _enemies.push(_make(type, route, hp, { boss, scale: boss ? BOSS.scale : 1 }));
}

export function enemyPos(e) { return { x: e.x, z: e.z }; }

// Révélation du Spectre, recalculée chaque frame : la présence du joueur ou la
// zone d'un Brouilleur suffisent. Le sonar, lui, ne le révèle PAS — sinon il
// suffirait d'appuyer sur une touche et l'ennemi perdrait tout son sens.
export function updateReveal(playerPos, jammers) {
  for (const e of _enemies) {
    if (!e.def.ghost) continue;
    let seen = false;
    const dx = playerPos.x - e.x, dz = playerPos.z - e.z;
    if (dx * dx + dz * dz < REVEAL_RADIUS * REVEAL_RADIUS) seen = true;
    if (!seen) {
      for (const j of jammers) {
        const jx = j.x - e.x, jz = j.z - e.z;
        if (jx * jx + jz * jz < j.range * j.range) { seen = true; break; }
      }
    }
    // Son sur le FRONT seulement : sans le comparatif, on rejouerait le son de
    // révélation à chaque frame tant que le joueur reste dans le rayon.
    if (seen !== e.revealed) playSfxAt(seen ? 'obs-spectre-revele' : 'obs-spectre-cache', e.x, e.z);
    e.revealed = seen;
  }
}

// Bouclier du Porteur : tant qu'il vit, ses voisins encaissent moins. Recalculé
// chaque frame, donc le tuer fait tomber la protection du groupe immédiatement.
export function updateShields() {
  for (const e of _enemies) e.shielded = 0;
  let anyAlive = false;
  for (const p of _enemies) {
    if (!p.alive || !p.def.shield) continue;
    anyAlive = true;
    const r2 = p.def.shieldRadius * p.def.shieldRadius;
    for (const e of _enemies) {
      if (e === p || !e.alive) continue;
      const dx = e.x - p.x, dz = e.z - p.z;
      if (dx * dx + dz * dz <= r2) e.shielded = Math.max(e.shielded, p.def.shield);
    }
  }
  // Bourdon du bouclier : une seule instance pour tout le plateau, comme celui
  // de l'Amplificateur (cf towers.js) — peu importe combien de Porteurs vivent.
  if (anyAlive) startSfxLoop('obs-bouclier-boucle', 0.3);
  else          stopSfxLoop('obs-bouclier-boucle');
}

// Saboteurs vivants, pour que towers.js puisse éteindre ce qu'ils frôlent.
export function getSaboteurs() {
  return _enemies.filter(e => e.alive && e.def.sabotage);
}

// Le Brouilleur ne blesse pas : il pose un ralentissement, qu'un nouveau tir
// rafraîchit plutôt que de cumuler. On garde le plus fort des deux effets.
export function slowEnemy(e, mul, seconds) {
  e.slowMul  = Math.min(e.slowMul === 1 ? mul : e.slowMul, mul);
  e.slowLeft = Math.max(e.slowLeft, seconds);
}

// Capacité freeze du joueur : arrêt total, sur sa propre minuterie. Surtout pas
// slowEnemy(e, 0, …) : un Brouilleur qui pulse sur un ennemi gelé rafraîchirait
// alors la durée à chaque tir (max de slowLeft) et le figerait pour de bon.
export function freezeEnemy(e, seconds) {
  e.frozenLeft = Math.max(e.frozenLeft, seconds);
}

// L'Écho se scinde à la mort, ses fragments reprennent l'itinéraire là où il est
// tombé — tué près de la base, ils passent. Ils sont mis en attente : towers.js
// itère le tableau au moment où il tue, on ne peut pas y insérer sans risquer
// de sauter des éléments.
export function splitOnDeath(e) {
  if (!e.def.split || e.isFragment) return;
  const hp = Math.max(1, Math.round(e.maxHP * ECHO_FRAGMENT.hpRatio));
  for (let i = 0; i < e.def.split; i++) {
    _pending.push(_make(e.type, e.route, hp, {
      seg: e.seg,
      t:   Math.max(0, e.t - i * 0.02), // décalés pour ne pas se superposer
      scale: ECHO_FRAGMENT.scale,
      isFragment: true,
    }));
  }
}

// Avance le long de la polyligne. La boucle consomme la distance segment par
// segment : à vitesse élevée ou dt long, un ennemi peut traverser plusieurs
// segments courts dans la même frame (les détours d'anneau en font beaucoup).
export function updateEnemies(dt, onReach) {
  _clock += dt;
  _enemies.forEach(e => {
    if (!e.alive) return;

    if (e.slowLeft > 0) {
      e.slowLeft -= dt;
      if (e.slowLeft <= 0) e.slowMul = 1;
    }
    if (e.frozenLeft > 0) { e.frozenLeft -= dt; return; }
    const step = e.def.speed * e.slowMul * dt;
    let move = step;

    while (move > 0) {
      const len  = e.route.segLen[e.seg];
      const rest = (1 - e.t) * len;
      if (move < rest) { e.t += move / len; break; }
      move -= rest;
      e.seg++;
      e.t = 0;
      if (e.seg >= e.route.segLen.length) { // terminus : la base
        e.alive = false;
        onReach(e);
        return;
      }
    }

    const p0 = e.route.points[e.seg], p1 = e.route.points[e.seg + 1];
    e.x = p0.x + (p1.x - p0.x) * e.t;
    e.z = p0.z + (p1.z - p0.z) * e.t;
    // Distance restante jusqu'à la base : c'est elle qui définit « le plus
    // avancé » pour la priorité de tir des tourelles.
    e.remaining = e.route.remainAt[e.seg] - e.t * e.route.segLen[e.seg];
    e.roll += step;  // le Bruit roule : rotation proportionnelle au chemin parcouru
    e.heading = Math.atan2(p1.x - p0.x, p1.z - p0.z); // le Saboteur glisse face à sa route
  });
}

// Le flash d'impact se joue en temps RÉEL : décrémenté dans le temps de jeu, il
// durerait moins d'une image à ×5 et ne se verrait plus.
export function tickFlash(dt) {
  for (const e of _enemies) if (e.flash > 0) e.flash -= dt;
}

// Compactage en place, puis insertion des fragments en attente. Les tourelles
// gardent une référence au tableau entre les frames : un filter() qui réassigne
// leur laisserait l'ancien.
export function sweepDead() {
  for (let i = _enemies.length - 1; i >= 0; i--) if (!_enemies[i].alive) _enemies.splice(i, 1);
  if (_pending.length) { _enemies.push(..._pending); _pending.length = 0; }
}

export function syncInstances() {
  for (const [type, pool] of Object.entries(_pools)) {
    let i = 0;
    for (const e of _enemies) {
      if (e.type !== type || i >= MAX_PER_TYPE) continue;

      // Signature de mouvement : c'est elle qui rend un type reconnaissable de
      // loin, quand la forme et la couleur ne se lisent plus.
      // Posé au sol quelle que soit sa taille : sans le facteur d'échelle, un
      // boss (×3) s'enfonçait aux deux tiers dans la plaza.
      let y = e.def.size * e.scale, scale = e.scale;
      if (type === 'parasite') {
        const j = Math.sin(_clock * 22 + e.phase); // tremble, avance par saccades
        _dummy.rotation.set(j * 0.4, _clock * 3 + e.phase, 0);
        y += Math.abs(j) * 0.12;
      } else if (type === 'bruit') {
        _dummy.rotation.set(e.roll * 0.9, 0.4, 0);  // roule lourdement
      } else if (type === 'spectre') {
        _dummy.rotation.set(_clock * 0.5 + e.phase, _clock * 0.9, 0); // scintille
        scale *= 1 + Math.sin(_clock * 9 + e.phase) * 0.08;
      } else if (type === 'porteur') {
        _dummy.rotation.set(0, _clock * 1.6 + e.phase, 0); // tourne sur lui-même
      } else if (type === 'saboteur') {
        _dummy.rotation.set(0, e.heading ?? 0, 0);         // glisse sans tourner
      } else {
        _dummy.rotation.set(0, _clock * 0.8 + e.phase, 0);
        scale *= 1 + Math.sin(_clock * 2.4 + e.phase) * 0.12; // respire
      }

      _dummy.position.set(e.x, y, e.z);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      pool.mesh.setMatrixAt(i, _dummy.matrix);

      // Un Spectre caché se fond dans la plaza : on assombrit l'instance plutôt
      // que de la masquer, pour qu'il reste devinable si on regarde bien.
      // Un impact la surexpose au contraire (couleur d'instance > 1 : elle
      // multiplie celle du matériau) — c'est le flash de « touché ».
      let k = e.def.ghost ? (e.revealed ? 1 : GHOST_DIM) : 1;
      if (e.flash > 0) k = Math.max(k, 1 + e.flash * 20);
      _tint.setRGB(k, k, k);
      pool.mesh.setColorAt(i, _tint);
      _tintDirty.add(type);
      i++;
    }
    pool.mesh.count = i;
    pool.mesh.instanceMatrix.needsUpdate = true;
    if (_tintDirty.has(type) && pool.mesh.instanceColor) {
      pool.mesh.instanceColor.needsUpdate = true;
    }
  }
  _tintDirty.clear();
}
