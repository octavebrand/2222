// Simulateur headless de la Veillée.
//
// Répond en une seconde à « ce rang est-il gagnable avec N tourelles », au lieu
// d'une heure de test manuel. Il charge les VRAIES données (defs.js) et le VRAI
// tirage d'itinéraires (routes.js) — c'est tout l'intérêt d'avoir gardé ces deux
// modules sans import de THREE.
//
// ⚠ Deux limites à garder en tête :
//   1. Le combat ci-dessous REPRODUIT la logique de enemies.js/towers.js (avance
//      le long de la polyligne, tir sur l'ennemi le plus avancé à portée). Il ne
//      la partage pas : toute modification de l'un doit être répercutée ici.
//   2. Le temps de trajet EST modélisé : une tourelle s'achète à l'antenne puis
//      se porte à pied jusqu'au nœud. Sans ça le simulateur noyait le plateau
//      sous 17 tourelles au rang 5, ce qu'aucun joueur ne peut faire.
//      Le budget de déplacement n'est pas que le répit : rien n'empêche
//      d'acheter et de poser pendant la vague, et c'est même le cas courant. On
//      compte donc le répit plus une part de la vague précédente.
//
// Usage : node scripts/veillee-sim.mjs [parties par rang] [--sans-voies]

import { generateRoutes, vertexPos, SPOKE_COUNT, TOWER_RINGS } from '../2222/minigames/veillee/routes.js';
import {
  TOWER_DEFS, TOWER_MAX_LEVEL, ENEMY_DEFS, ECHO_FRAGMENT, ECONOMY,
  upgradePrice, enemyReward, towerStats,
  waveCount, routeCount, baseMaxHP, waveEnemyHP, waveGroups, startSignal, LOOT, REVEAL_RADIUS, BOSS,
} from '../2222/minigames/veillee/defs.js';

const HUB = { x: 0, z: -20 };
const DT  = 1 / 30;
const byId    = id => TOWER_DEFS.find(d => d.id === id);
const RELAY   = byId('relay');
const TORPEDO = byId('torpedo');
const JAMMER  = byId('jammer');
const AMP     = byId('amplifier');
const SENSOR  = byId('sensor');
const PLAYER_SPEED = 5; // cf player.js/SPEED
// Part de la vague précédente qu'un joueur consacre à acheter et poser plutôt
// qu'à rester près de sa défense, plafonnée : une vague longue ne se passe pas
// entière à faire des allers-retours, on y surveille surtout.
const WAVE_SHARE = 0.25;
const WAVE_SHARE_CAP = 15;

// Le loot compte dans l'économie réelle, donc l'ignorer sous-estimait les
// revenus. Le personnage n'étant pas simulé, on prend l'espérance de gain par
// mort plutôt qu'un tirage, avec une part ramassée : tout ne se récupère pas en
// 8 secondes, surtout au bout d'un itinéraire.
const LOOT_PICKUP = 0.6;
const LOOT_VALUE  = (LOOT.signal.min + LOOT.signal.max) / 2;
function lootSignal(def) {
  const chance = def.alwaysDrops ? 1 : LOOT.dropChance;
  return chance * LOOT.signalShare * LOOT_VALUE * LOOT_PICKUP;
}

// Un aller-retour antenne → nœud → antenne. On n'achète qu'une tourelle à la
// fois et il faut la porter : c'est la vraie limite de la défense, bien avant
// le budget.
function trip(node) {
  return 2 * Math.hypot(node.x - HUB.x, node.z - HUB.z) / PLAYER_SPEED;
}

// ── PLATEAU ──────────────────────────────────────────────────────────────────
function allNodes() {
  const nodes = [];
  TOWER_RINGS.forEach(ring => {
    for (let spoke = 0; spoke < SPOKE_COUNT; spoke++) {
      nodes.push({ ...vertexPos(HUB, spoke, ring), occupied: false });
    }
  });
  return nodes;
}

// Échantillonne les itinéraires pour mesurer ce qu'un nœud couvre réellement.
function samplePaths(routes, step = 0.5) {
  const pts = [];
  for (const r of routes) {
    for (let d = 0; d < r.length; d += step) {
      let seg = 0, rest = d;
      while (seg < r.segLen.length - 1 && rest > r.segLen[seg]) { rest -= r.segLen[seg]; seg++; }
      const t  = rest / r.segLen[seg];
      const p0 = r.points[seg], p1 = r.points[seg + 1];
      pts.push({ x: p0.x + (p1.x - p0.x) * t, z: p0.z + (p1.z - p0.z) * t });
    }
  }
  return pts;
}

// ── STRATÉGIES D'ACHAT ───────────────────────────────────────────────────────
// « couverture » : le nœud qui voit le plus de chemin, ce que ferait un joueur
// qui a compris la carte. « hasard » : le plancher, un joueur qui pose au pif.
function pickNode(nodes, pathPts, mode, def = null, towers = []) {
  const free = nodes.filter(n => !n.occupied);
  if (!free.length) return null;
  if (mode === 'hasard') return free[Math.floor(Math.random() * free.length)];

  // Un Amplificateur ne couvre pas un chemin, il couvre des tourelles : le
  // placer au meilleur nœud de couverture, comme les autres, revenait à le
  // poser loin de tout ce qu'il pouvait amplifier et le condamnait d'office.
  if (def && def.kind === 'boost') {
    let best = null, bestCount = -1;
    for (const n of free) {
      const count = towers.filter(t => t.def.damage > 0 &&
        Math.hypot(t.x - n.x, t.z - n.z) <= def.range).length;
      if (count > bestCount) { bestCount = count; best = n; }
    }
    return best;
  }
  let best = null, bestScore = -1;
  for (const n of free) {
    let score = 0;
    for (const p of pathPts) {
      const dx = p.x - n.x, dz = p.z - n.z;
      if (dx * dx + dz * dz <= RELAY.range * RELAY.range) score++;
    }
    if (score > bestScore) { bestScore = score; best = n; }
  }
  return bestScore > 0 ? best : free[0];
}

function spend(state, price) {
  if (state.signal < price) return false;
  state.signal -= price;
  return true;
}

// Composition d'un joueur qui a compris les rôles. Le moment compte autant que
// le choix : mesuré tourelle par tourelle, un Amplificateur, un Capteur ou un
// Torpilleur acheté en 3e position coûte 15 à 20 points de victoire, et le même
// acheté en 6e revient à parité. Un soutien ne remplace pas une source de
// dégâts, il ne vaut que par-dessus une défense qui tient déjà.
function pickType(state, mode) {
  if (mode !== 'mixte') return RELAY;
  const n = state.towers.length;
  if (n === 4) return JAMMER;
  if (n === 5) return TORPEDO;
  if (n === 6) return AMP;
  if (n === 8) return SENSOR;
  return RELAY;
}

// Voie choisie à la montée de niveau — le simulateur prend toujours la
// première, ce qui donne un plancher : un joueur qui choisit bien fera mieux.
// --sans-voies : aucune voie débloquée en Fragments (le joueur qui débute,
// cf defs.js/unlockedBranches) — la tourelle monte en niveau sans spécialité.
const NO_BRANCHES = process.argv.includes('--sans-voies');
function pickBranch(def) { return NO_BRANCHES ? null : def.branches[0]; }

// Achète tant qu'il reste de quoi : d'abord couvrir, puis monter en niveau.
function buyPhase(state, nodes, pathPts, mode, budgetSec) {
  let time  = budgetSec;
  let moved = true;
  while (moved) {
    moved = false;
    const def  = pickType(state, mode);
    const node = pickNode(nodes, pathPts, mode, def, state.towers);
    if (node && time >= trip(node) && spend(state, def.price)) {
      node.occupied = true;
      time -= trip(node);
      state.towers.push({ x: node.x, z: node.z, def, level: 1, branch: null, cooldown: 0,
                          disabledLeft: 0, boosted: 0 });
      moved = true;
      continue;
    }
    // Plus de place utile ou plus le temps d'y aller : on améliore la tourelle
    // la moins avancée, ce qui coûte aussi le déplacement jusqu'à elle.
    const up = state.towers.filter(t => t.level < TOWER_MAX_LEVEL)
                           .sort((a, b) => a.level - b.level)[0];
    if (up && time >= trip(up) && spend(state, upgradePrice(up.def, up.level))) {
      if (!up.branch) up.branch = pickBranch(up.def);
      up.level++;
      time -= trip(up);
      moved = true;
    }
  }
}

// ── COMBAT (miroir de enemies.js / towers.js) ────────────────────────────────
function runWave(state, routes, rank, wave) {
  const baseHP = waveEnemyHP(rank, wave);

  // Même construction de calendrier que index.js/_startWave
  const schedule = [];
  let slot = 0;
  for (const g of waveGroups(rank, wave)) {
    const def = ENEMY_DEFS[g.type];
    for (let i = 0; i < g.count; i++) {
      schedule.push({
        at:      (slot + i) * g.gap * 0.6,
        type:    g.type,
        boss:    !!g.boss,
        hp:      Math.max(1, Math.round(baseHP * def.hpMul * (g.boss ? BOSS.hpMul : 1))),
        route:   routes[(slot + i) % routes.length],
        spawned: false,
      });
    }
    slot += Math.ceil(g.count * 0.5);
  }
  schedule.sort((a, b) => a.at - b.at);

  const enemies = [];
  let t = 0;
  let guard = 0;

  // Le personnage : on le place au barycentre de ses tourelles, là où se tient
  // un joueur qui surveille sa défense. C'est sa présence qui révèle les
  // Spectres, avec les zones de Brouilleur. Modèle grossier mais explicite, et
  // bien plus juste qu'une chance fixe : étaler ses tourelles révèle moins bien.
  const post = state.towers.length
    ? { x: state.towers.reduce((n, t) => n + t.x, 0) / state.towers.length,
        z: state.towers.reduce((n, t) => n + t.z, 0) / state.towers.length }
    : { x: HUB.x, z: HUB.z };

  const spawn = (type, route, hp, seg = 0, u = 0, isFragment = false, boss = false) => {
    const def = ENEMY_DEFS[type];
    const p0 = route.points[seg], p1 = route.points[seg + 1];
    enemies.push({ type, def, alive: true, hp, maxHP: hp, route, seg, u, isFragment, boss,
      slowMul: 1, slowLeft: 0, shielded: 0, revealed: !def.ghost,
      x: p0.x + (p1.x - p0.x) * u, z: p0.z + (p1.z - p0.z) * u,
      remaining: route.remainAt[seg] - u * route.segLen[seg] });
  };

  const kill = e => {
    e.alive = false;
    state.signal += enemyReward(e.maxHP, rank) + lootSignal(e.def);
    state.kills++;
    if (e.def.split && !e.isFragment) { // l'Écho se scinde
      const hp = Math.max(1, Math.round(e.maxHP * ECHO_FRAGMENT.hpRatio));
      for (let i = 0; i < e.def.split; i++) spawn(e.type, e.route, hp, e.seg, Math.max(0, e.u - i * 0.02), true);
    }
  };

  while (guard++ < 100000) {
    t += DT;

    for (const s of schedule) {
      if (!s.spawned && t >= s.at) { s.spawned = true; spawn(s.type, s.route, s.hp, 0, 0, false, s.boss); }
    }

    for (const e of enemies) {
      if (!e.alive) continue;
      if (e.slowLeft > 0) {
        e.slowLeft -= DT;
        if (e.slowLeft <= 0) e.slowMul = 1;
      }
      let move = e.def.speed * e.slowMul * DT;
      while (move > 0) {
        const len  = e.route.segLen[e.seg];
        const rest = (1 - e.u) * len;
        if (move < rest) { e.u += move / len; break; }
        move -= rest;
        e.seg++; e.u = 0;
        if (e.seg >= e.route.segLen.length) {
          e.alive = false;
          state.baseHP -= e.def.damage * (e.boss ? BOSS.damageMul : 1);
          state.leaks++;
          break;
        }
      }
      if (!e.alive) continue;
      const p0 = e.route.points[e.seg], p1 = e.route.points[e.seg + 1];
      e.x = p0.x + (p1.x - p0.x) * e.u;
      e.z = p0.z + (p1.z - p0.z) * e.u;
      e.remaining = e.route.remainAt[e.seg] - e.u * e.route.segLen[e.seg];
    }

    // Révélation des Spectres : présence du personnage ou zone d'un Brouilleur
    for (const e of enemies) {
      if (!e.def.ghost) continue;
      const dx = post.x - e.x, dz = post.z - e.z;
      let seen = dx * dx + dz * dz < REVEAL_RADIUS * REVEAL_RADIUS;
      if (!seen) {
        for (const tw of state.towers) {
          if (tw.def.kind !== 'slow' || tw.disabledLeft > 0) continue;
          const st = towerStats(tw.def, tw.level, tw.branch);
          const jx = tw.x - e.x, jz = tw.z - e.z;
          if (jx * jx + jz * jz < st.range * st.range) { seen = true; break; }
        }
      }
      e.revealed = seen;
    }

    // Boucliers du Porteur : recalculés chaque pas, comme dans enemies.js
    for (const e of enemies) e.shielded = 0;
    for (const p of enemies) {
      if (!p.alive || !p.def.shield) continue;
      const r2 = p.def.shieldRadius * p.def.shieldRadius;
      for (const e of enemies) {
        if (e === p || !e.alive) continue;
        const dx = e.x - p.x, dz = e.z - p.z;
        if (dx * dx + dz * dz <= r2) e.shielded = Math.max(e.shielded, p.def.shield);
      }
    }

    // Sabotage : un Saboteur qui frôle une tourelle l'éteint
    for (const e of enemies) {
      if (!e.alive || !e.def.sabotage) continue;
      const r2 = e.def.sabotageRadius * e.def.sabotageRadius;
      for (const tw of state.towers) {
        if (tw.disabledLeft > 0) continue;
        const dx = e.x - tw.x, dz = e.z - tw.z;
        if (dx * dx + dz * dz <= r2) tw.disabledLeft = e.def.sabotage;
      }
    }

    // Amplification : majore les dégâts des voisines
    for (const tw of state.towers) tw.boosted = 0;
    for (const amp of state.towers) {
      if (amp.def.kind !== 'boost' || amp.disabledLeft > 0) continue;
      const st = towerStats(amp.def, amp.level, amp.branch);
      const r2 = st.range * st.range;
      for (const tw of state.towers) {
        if (tw === amp || tw.def.damage === 0) continue;
        const dx = tw.x - amp.x, dz = tw.z - amp.z;
        if (dx * dx + dz * dz <= r2) tw.boosted += st.boost;
      }
    }

    for (const tw of state.towers) {
      if (tw.disabledLeft > 0) { tw.disabledLeft -= DT; continue; }
      if (tw.def.kind === 'boost' || tw.def.kind === 'income') continue;
      tw.cooldown -= DT;
      if (tw.cooldown > 0) continue;
      const st     = towerStats(tw.def, tw.level, tw.branch);
      const range2 = st.range * st.range;
      let target = null;
      for (const e of enemies) {
        if (!e.alive) continue;
        if (e.def.ghost && !e.revealed) continue; // Spectre caché : non ciblable
        const dx = e.x - tw.x, dz = e.z - tw.z;
        if (dx * dx + dz * dz > range2) continue;
        if (!target || e.remaining < target.remaining) target = e;
      }
      if (!target) continue;
      tw.cooldown = 1 / st.fireRate;

      if (tw.def.kind === 'slow') { // ne blesse pas : arrose la zone
        for (const e of enemies) {
          if (!e.alive) continue;
          const dx = e.x - tw.x, dz = e.z - tw.z;
          if (dx * dx + dz * dz > range2) continue;
          e.slowMul  = Math.min(e.slowMul === 1 ? st.slowMul : e.slowMul, st.slowMul);
          e.slowLeft = Math.max(e.slowLeft, st.slowTime);
        }
        continue;
      }

      const hit = [target];
      if (tw.def.kind === 'splash') {
        const s2 = st.splash * st.splash;
        for (const e of enemies) {
          if (!e.alive || e === target) continue;
          const dx = e.x - target.x, dz = e.z - target.z;
          if (dx * dx + dz * dz <= s2) hit.push(e);
        }
      }
      for (const e of hit) {
        e.hp -= st.damage * (1 + (tw.boosted ?? 0)) * (1 - (e.shielded ?? 0));
        if (e.hp <= 0) kill(e);
      }
    }

    state.waveTime = t;
    if (state.baseHP <= 0) return false;
    if (schedule.every(s => s.spawned) && enemies.every(e => !e.alive)) break;
  }
  return true;
}

function runParty(rank, mode) {
  const routes   = generateRoutes(HUB, routeCount(rank));
  const nodes    = allNodes();
  const pathPts  = samplePaths(routes);
  const state    = { signal: startSignal(rank), baseHP: baseMaxHP(rank), towers: [], kills: 0, leaks: 0 };
  const waves    = waveCount(rank);

  for (let wave = 1; wave <= waves; wave++) {
    // Avant la première vague le joueur prépare tranquillement ; ensuite il n'a
    // que le répit entre deux vagues pour aller poser et améliorer.
    buyPhase(state, nodes, pathPts, mode,
      wave === 1 ? 1e6 : ECONOMY.waveBreak + Math.min(WAVE_SHARE_CAP, WAVE_SHARE * (state.waveTime ?? 0)));
    // Revenu des Capteurs sur la durée du répit (pas avant la première vague)
    if (wave > 1) {
      const yieldPerSec = state.towers
        .filter(t => t.def.kind === 'income' && t.disabledLeft <= 0)
        .reduce((sum, t) => sum + towerStats(t.def, t.level, t.branch).yield, 0);
      state.signal += yieldPerSec * ECONOMY.waveBreak;
    }
    const before = state.signal;
    if (!runWave(state, routes, rank, wave)) {
      return { won: false, wave, ...state };
    }
    if (state.leaks === 0) state.signal += Math.round((state.signal - before) * ECONOMY.intactBonus);
  }
  return { won: true, wave: waves, ...state };
}

// ── RAPPORT ──────────────────────────────────────────────────────────────────
const RUNS = Number(process.argv.find(a => /^\d+$/.test(a))) || 200;
if (NO_BRANCHES) console.log('(aucune voie débloquée)');

for (const mode of ['mixte', 'tourelles', 'hasard']) {
  console.log(`\n=== stratégie : ${mode} (${RUNS} parties par rang) ===`);
  console.log('rang  vagues  victoires  vague atteinte  tourelles  signal final');
  for (let rank = 1; rank <= 12; rank++) {
    let wins = 0, waveSum = 0, towerSum = 0, signalSum = 0;
    for (let i = 0; i < RUNS; i++) {
      const r = runParty(rank, mode);
      if (r.won) wins++;
      waveSum   += r.wave;
      towerSum  += r.towers.length;
      signalSum += r.signal;
    }
    const pct = (wins / RUNS * 100).toFixed(0).padStart(3);
    console.log(
      `  ${rank}      ${String(waveCount(rank)).padStart(2)}       ${pct}%` +
      `          ${(waveSum / RUNS).toFixed(1).padStart(4)}` +
      `        ${(towerSum / RUNS).toFixed(1).padStart(4)}` +
      `        ${Math.round(signalSum / RUNS)}`
    );
  }
}
