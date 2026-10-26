import * as THREE from 'three';
import { scene } from '../../world.js';
import { NODE_REACH } from './board.js';
import { TOWER_DEFS, TOWER_MAX_LEVEL, upgradePrice, towerStats } from './defs.js';
import { enemyPos, slowEnemy } from './enemies.js';
import { playSfx, playSfxAt, startSfxLoop, stopSfxLoop } from '../../audio/sfx.js';
import * as fx from './fx.js';

// Catalogue, prix et statistiques vivent dans defs.js (module pur, chargé aussi
// par le simulateur) ; on les ré-exporte pour n'offrir qu'un point d'entrée.
export { TOWER_DEFS, TOWER_MAX_LEVEL, upgradePrice, towerStats };

let _placed = []; // [{ mesh, def, level, branch, cooldown, rings, disabledLeft, boosted, spawn, kick, pop, glow }]

export function getTowers() { return _placed; }

// Toutes les tourelles partagent le même socle : le socle dit « tourelle », la
// tête dit laquelle. Le niveau se lit aux anneaux empilés sur le socle.
function _buildTower(def) {
  const g   = new THREE.Group();
  const mat = new THREE.MeshPhongMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.35, flatShading: true });
  g.userData.mat = mat; // la lueur de surcadence/amplification pilote son émissif (cf updateVisuals)

  const socle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.72, 0.4, 10),
    new THREE.MeshPhongMaterial({ color: 0x1B2436, flatShading: true, shininess: 18 })
  );
  socle.position.y = 0.2;
  g.add(socle);

  if (def.kind === 'single') {
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.5, 6), mat);
    head.position.y = 1.15;
    g.add(head);
  } else if (def.kind === 'splash') {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.6, 10), mat);
    drum.position.y = 0.7;
    g.add(drum);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.1, 8), mat);
    barrel.position.set(0, 1.15, 0.25);
    barrel.rotation.x = -0.6; // canon incliné : l'obus part en cloche
    g.add(barrel);
  } else if (def.kind === 'slow') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.13, 8, 16), mat);
    ring.position.y = 0.85;
    ring.rotation.x = Math.PI / 2; // tore à plat
    g.add(ring);
  } else if (def.kind === 'boost') {
    // mât fin surmonté de sphères en orbite
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 1.5, 6), mat);
    mast.position.y = 1.15;
    g.add(mast);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), mat);
      orb.position.set(Math.cos(a) * 0.42, 1.75, Math.sin(a) * 0.42);
      g.add(orb);
    }
  } else {
    // coupelle ouverte vers le ciel
    const cup = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), mat);
    cup.rotation.x = Math.PI;
    cup.position.y = 1.0;
    g.add(cup);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.7, 6), mat);
    stem.position.y = 0.6;
    g.add(stem);
  }

  return g;
}

// Un anneau de plus sur le socle par niveau gagné ; blanc une fois la voie
// choisie, pour qu'on lise d'un coup d'œil les tourelles spécialisées.
function _refreshLevelRings(t) {
  t.rings.forEach(r => { t.mesh.remove(r); r.geometry.dispose(); r.material.dispose(); });
  t.rings = [];
  const color = t.branch ? 0xFFFFFF : t.def.color;
  for (let i = 1; i < t.level; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.66, 0.05, 6, 14),
      new THREE.MeshBasicMaterial({ color })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.06 + i * 0.1;
    t.mesh.add(ring);
    t.rings.push(ring);
  }
}

// La tourelle tombe d'une hauteur de 4 sur son nœud (spawn 0 → 1, cf
// updateVisuals), et ce n'est qu'à l'impact qu'on lance les effets : un achat
// doit se SENTIR, pas apparaître d'un coup.
const DROP_HEIGHT = 4, DROP_TIME = 0.42;

export function placeTower(node, def) {
  const mesh = _buildTower(def);
  mesh.position.set(node.x, DROP_HEIGHT, node.z);
  mesh.scale.setScalar(0.55);
  scene.add(mesh);
  const tower = { mesh, def, level: 1, branch: null, cooldown: 0, rings: [],
                  disabledLeft: 0, boosted: 0, overclockLeft: 0, overclockBoost: 0,
                  kick: 0, pop: 0, glow: 0, spawn: 0, landed: false };
  _placed.push(tower);
  return tower;
}

export function upgradeTower(t, branch = null) {
  t.level++;
  if (branch) t.branch = branch;
  _refreshLevelRings(t);
  t.pop = 1; // la tourelle gonfle un instant, plus fort qu'au tir
  fx.levelUp(t.mesh.position.x, t.mesh.position.z, t.def.color);
}

// Chaque amélioration rouvre le choix de voie, pas seulement la première — on
// peut se réorienter à chaque niveau (une Tourelle montée en Portée peut
// basculer en Perforant plus tard) plutôt que rester figé sur le choix fait
// au niveau 2. Un choix ne s'additionne pas au précédent : le multiplicateur
// de voie (cf towerStats/defs.js) porte sur le niveau courant, pas sur le
// nombre de fois où cette voie a été choisie — changer d'avis ne perd donc
// rien, mais ne fait pas non plus de build hybride.
export function needsBranchChoice(t) {
  return t.level < TOWER_MAX_LEVEL;
}

// Zones de Brouilleur actives : elles révèlent le Spectre (cf enemies.js).
export function getJammerZones() {
  const zones = [];
  for (const t of _placed) {
    if (t.def.kind !== 'slow' || t.disabledLeft > 0) continue;
    const st = towerStats(t.def, t.level, t.branch);
    zones.push({ x: t.mesh.position.x, z: t.mesh.position.z, range: st.range });
  }
  return zones;
}

// Signal produit par seconde par les Capteurs — encaissé pendant les répits.
export function signalYield() {
  let total = 0;
  for (const t of _placed) {
    if (t.def.kind !== 'income' || t.disabledLeft > 0) continue;
    total += towerStats(t.def, t.level, t.branch).yield;
  }
  return total;
}

// Un Saboteur qui frôle une tourelle l'éteint quelques secondes.
export function applySabotage(saboteurs) {
  for (const s of saboteurs) {
    const r2 = s.def.sabotageRadius * s.def.sabotageRadius;
    for (const t of _placed) {
      if (t.disabledLeft > 0) continue;
      const dx = s.x - t.mesh.position.x, dz = s.z - t.mesh.position.z;
      if (dx * dx + dz * dz <= r2) { t.disabledLeft = s.def.sabotage; playSfx('obs-sabotage-on'); }
    }
  }
}

// Capacité overclock du joueur : cadence majorée pour les tourelles dans le
// rayon, pendant `seconds`. Relancée sur une tourelle déjà surcadencée, elle
// garde le plus fort des deux effets plutôt que de les cumuler.
export function overclockTowers(pos, radius, boost, seconds) {
  const r2 = radius * radius, hit = [];
  for (const t of _placed) {
    const dx = pos.x - t.mesh.position.x, dz = pos.z - t.mesh.position.z;
    if (dx * dx + dz * dz > r2) continue;
    t.overclockLeft  = Math.max(t.overclockLeft, seconds);
    t.overclockBoost = Math.max(t.overclockBoost, boost);
    hit.push(t);
  }
  return hit; // l'appelant fait étinceler chacune
}

// ── ANIMATIONS (temps réel) ──────────────────────────────────────────────────
// Appelée chaque frame, hors du combat : la pose se joue aussi pendant un répit,
// et la lueur doit suivre même sans vague. Retourne le nombre de tourelles qui
// viennent de toucher le sol (l'appelant y ajoute une secousse d'écran).
export function updateVisuals(dt) {
  let landings = 0;
  for (const t of _placed) {
    let s = 1;
    if (!t.landed) {
      t.spawn = Math.min(1, t.spawn + dt / DROP_TIME);
      t.mesh.position.y = DROP_HEIGHT * (1 - t.spawn * t.spawn);
      s = 0.55 + 0.45 * t.spawn;
      if (t.spawn >= 1) {
        t.landed = true; t.mesh.position.y = 0; t.pop = 0.8; landings++;
        fx.landing(t.mesh.position.x, t.mesh.position.z, t.def.color);
      }
    }
    if (t.kick > 0) t.kick = Math.max(0, t.kick - dt * 7);
    if (t.pop  > 0) t.pop  = Math.max(0, t.pop  - dt * 3.2);
    t.mesh.scale.setScalar(s * (1 + 0.16 * t.kick + 0.28 * t.pop));

    // Lueur : surcadencée = pleine, amplifiée = discrète. L'émissif suit en douceur.
    const target = t.overclockLeft > 0 ? 1 : t.boosted > 0 ? 0.4 : 0;
    t.glow += (target - t.glow) * Math.min(1, dt * 8);
    const mat = t.mesh.userData.mat;
    if (mat) mat.emissiveIntensity = 0.35 + 0.95 * t.glow;
  }
  return landings;
}

// ── TOURELLE PORTÉE ──────────────────────────────────────────────────────────
// Une miniature qui flotte au-dessus du personnage tant qu'il porte une tourelle
// achetée : on voit qu'on la tient, et laquelle.
let _carry = null; // { group, def }

export function setCarry(def) {
  clearCarry();
  const group = _buildTower(def);
  group.scale.setScalar(0.42);
  scene.add(group);
  _carry = { group, def, t: 0 };
}

export function updateCarry(pos, dt) {
  if (!_carry) return;
  _carry.t += dt;
  _carry.group.position.set(pos.x, pos.y + 2.5 + Math.sin(_carry.t * 3.2) * 0.12, pos.z);
  _carry.group.rotation.y += dt * 1.6;
}

export function clearCarry() {
  if (!_carry) return;
  scene.remove(_carry.group);
  _carry.group.traverse(c => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); });
  _carry = null;
}

// Aperçu de portée : anneau + disque très léger posés sur le sol, autour d'une
// tourelle qu'on s'apprête à améliorer ou d'un nœud où l'on va poser celle qu'on
// porte. Depuis que la portée a été réduite (elle ne couvre plus tout le
// plateau), c'est la donnée qui décide où poser — elle doit se voir.
let _range = null; // { group, ringMat, discMat }

export function showRange(at, radius, color) {
  if (!(radius > 0)) { hideRange(); return; }
  if (!_range) {
    const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false });
    const discMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
    const group = new THREE.Group();
    group.add(new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 72), ringMat));
    group.add(new THREE.Mesh(new THREE.CircleGeometry(1, 48), discMat));
    group.rotation.x = -Math.PI / 2;
    scene.add(group);
    _range = { group, ringMat, discMat };
  }
  _range.ringMat.color.setHex(color);
  _range.discMat.color.setHex(color);
  _range.group.scale.set(radius, radius, 1);
  _range.group.position.set(at.x, 0.05, at.z);
  _range.group.visible = true;
}

export function hideRange() { if (_range) _range.group.visible = false; }

export function towerNear(pos) {
  for (const t of _placed) {
    const dx = pos.x - t.mesh.position.x, dz = pos.z - t.mesh.position.z;
    if (dx * dx + dz * dz < NODE_REACH * NODE_REACH) return t;
  }
  return null;
}

export function disposeTowers() {
  _placed.forEach(t => {
    scene.remove(t.mesh);
    t.mesh.traverse(c => {
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    });
  });
  _placed.length = 0;
  clearCarry();
  if (_range) {
    scene.remove(_range.group);
    _range.group.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); });
    _range = null;
  }
  // Sans les tourelles, plus aucun front descendant ne passera par
  // updateTowers() pour arrêter le bourdon — quitter en pleine amplification
  // le laisserait tourner indéfiniment.
  stopSfxLoop('obs-bourdon-ampli');
}

// Priorité de tir : l'ennemi le PLUS AVANCÉ à portée, c'est-à-dire celui à qui
// il reste le moins de chemin jusqu'à la base, et non le plus proche de la
// tourelle. C'est le standard du genre : la seule priorité qui rende cohérents
// le ralentissement et les ennemis qui se scindent, puisqu'on concentre le feu
// sur la menace immédiate.
function _pickTarget(t, st, enemies) {
  let target = null;
  const range2 = st.range * st.range;
  for (const e of enemies) {
    if (!e.alive) continue;
    if (e.def.ghost && !e.revealed) continue; // un Spectre caché n'est pas ciblable
    const dx = e.x - t.mesh.position.x, dz = e.z - t.mesh.position.z;
    if (dx * dx + dz * dz > range2) continue;
    if (!target || e.remaining < target.remaining) target = e;
  }
  return target;
}

export function updateTowers(dt, enemies, onKill) {
  // L'Amplificateur ne tire pas : il majore les dégâts de ses voisines. Recalculé
  // chaque frame, donc perdre l'ampli retire aussitôt le bonus.
  for (const t of _placed) t.boosted = 0;
  for (const amp of _placed) {
    if (amp.def.kind !== 'boost' || amp.disabledLeft > 0) continue;
    const st = towerStats(amp.def, amp.level, amp.branch);
    const r2 = st.range * st.range;
    for (const t of _placed) {
      if (t === amp || t.def.damage === 0) continue;
      const dx = t.mesh.position.x - amp.mesh.position.x;
      const dz = t.mesh.position.z - amp.mesh.position.z;
      if (dx * dx + dz * dz <= r2) t.boosted += st.boost;
    }
  }
  // Bourdon de l'Amplificateur : une seule instance pour tout le plateau, sur
  // le front montant/descendant de « au moins une tourelle boostée ».
  const anyBoosted = _placed.some(t => t.boosted > 0);
  if (anyBoosted) startSfxLoop('obs-bourdon-ampli', 0.35);
  else            stopSfxLoop('obs-bourdon-ampli');

  _placed.forEach(t => {
    if (t.overclockLeft > 0) {
      t.overclockLeft -= dt;
      if (t.overclockLeft <= 0) t.overclockBoost = 0;
    }
    if (t.disabledLeft > 0) {           // sabotée : éteinte quelques secondes
      t.disabledLeft -= dt;
      t.mesh.visible = Math.sin(t.disabledLeft * 18) > -0.3; // grésille
      if (t.disabledLeft <= 0) t.mesh.visible = true;
      return;
    }
    if (t.def.kind === 'boost' || t.def.kind === 'income') return; // ne tirent pas
    t.cooldown -= dt;
    if (t.cooldown > 0) return;
    const st     = towerStats(t.def, t.level, t.branch);
    const target = _pickTarget(t, st, enemies);
    if (!target) return;
    t.cooldown = 1 / (st.fireRate * (1 + t.overclockBoost));
    t.kick = 1; // le recul se joue dans updateVisuals

    // Le Brouilleur ne blesse pas : il arrose tout ce qui est à portée. C'est ce
    // qui en fait une tourelle de contrôle et non un tir de plus.
    if (t.def.kind === 'slow') {
      const range2 = st.range * st.range;
      for (const e of enemies) {
        if (!e.alive) continue;
        const dx = e.x - t.mesh.position.x, dz = e.z - t.mesh.position.z;
        if (dx * dx + dz * dz <= range2) slowEnemy(e, st.slowMul, st.slowTime);
      }
      fx.pulse(t.mesh.position.x, t.mesh.position.z, t.def.color, st.range);
      // ⚠ Ces quatre sons ont la SOURCE de leur bruit dans le monde (la
      // tourelle, ou le point d'impact) : playSfxAt, jamais playSfx. Une
      // ancienne version utilisait playSfx par erreur, ce qui les rendait à
      // plein volume quelle que soit la distance du joueur — c'était le vrai
      // bug derrière « le tir des tourelles ne change jamais de volume ».
      playSfxAt('obs-pulse-brouilleur', t.mesh.position.x, t.mesh.position.z);
      return;
    }

    fx.shot(t.mesh.position, enemyPos(target), t.def.color, t.def.kind === 'splash');
    playSfxAt(t.def.kind === 'splash' ? 'obs-tir-torpille' : 'obs-tir-relais', t.mesh.position.x, t.mesh.position.z);

    // mult : part des dégâts principaux qu'encaisse chaque cible du tir — 1
    // pour la cible visée, moins pour un second ennemi touché en plus (rayon
    // de zone ou tir perforant).
    const hit = [{ e: target, mult: 1 }];
    if (t.def.kind === 'splash') {
      const s2 = st.splash * st.splash;
      for (const e of enemies) {
        if (!e.alive || e === target) continue;
        const dx = e.x - target.x, dz = e.z - target.z;
        if (dx * dx + dz * dz <= s2) hit.push({ e, mult: 1 });
      }
      fx.blast(target.x, target.z, t.def.color, st.splash);
      playSfxAt('obs-impact-torpille', target.x, target.z); // au point d'impact, pas à la tourelle
    } else if (t.branch === 'pierce' && st.pierceDamage > 0) {
      // Le tir perfore et continue jusqu'au prochain ennemi trouvé près de la
      // cible — pas forcément « pile derrière » : les itinéraires courbent
      // trop pour qu'une ligne de tir stricte ait un sens ici.
      const p2 = st.pierceRange * st.pierceRange;
      let second = null, bestD2 = Infinity;
      for (const e of enemies) {
        if (!e.alive || e === target) continue;
        const dx = e.x - target.x, dz = e.z - target.z;
        const d2 = dx * dx + dz * dz;
        if (d2 <= p2 && d2 < bestD2) { bestD2 = d2; second = e; }
      }
      if (second) hit.push({ e: second, mult: st.pierceDamage });
    }

    for (const { e, mult } of hit) {
      // Le bouclier du Porteur réduit les dégâts de ses voisins tant qu'il vit.
      e.hp -= st.damage * mult * (1 + t.boosted) * (1 - (e.shielded ?? 0));
      e.flash = 0.09;
      if (e.hp <= 0) { e.alive = false; onKill(e); }
    }
  });
}
