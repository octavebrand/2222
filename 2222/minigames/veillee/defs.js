// Toutes les données chiffrées de la Veillée, plus le rang persisté.
//
// Aucun import — même raison que routes.js et circuits.js (runner) : ce module
// est chargé par le simulateur headless (scripts/veillee-sim.mjs) et par
// saveManager.js, qui n'ont aucune raison de tirer THREE ni un contexte WebGL.
// Les libellés lisibles par le joueur vivent dans dialogues.js (VEILLEE), pas
// ici : ce fichier ne contient que des nombres et des identifiants.
//
// ⚠ Toute modification doit être re-testée avec `node scripts/veillee-sim.mjs`.

// kind : 'single' mono-cible, 'splash' dégâts de zone, 'slow' ralentit sans blesser.
// growth : la statistique que le passage de niveau fait monter par défaut.
// branches : les voies proposées au niveau 2, choix définitif pour la partie.
// La Tourelle (relay) en a le plus : c'est la première tourelle achetée par
// tout le monde, celle qui doit le mieux se prêter à plusieurs styles de jeu.
export const TOWER_DEFS = [
  { id: 'relay',   kind: 'single', price: 100, color: 0x55CCEE,
    range: 7,   damage: 1, fireRate: 1.4,
    // Perforant : dégâts d'un second tir sur l'ennemi trouvé dans ce rayon
    // autour de la cible, en plus du tir principal. Fixe, ne grandit pas avec
    // le niveau — c'est pierceDamage qui grandit (cf towerStats/branch).
    pierceRange: 3.2, pierceDamage: 0.42,
    growth: 'damage',   branches: ['range', 'rate', 'damage', 'pierce'] },

  { id: 'torpedo', kind: 'splash', price: 150, color: 0xFFC94D,
    range: 7,   damage: 3, fireRate: 0.75, splash: 3.2,
    growth: 'damage',   branches: ['splash', 'damage', 'rate'] },

  { id: 'jammer',  kind: 'slow',   price: 90, color: 0xB07DFF,
    range: 7.5, damage: 0, fireRate: 1.0, slowMul: 0.40, slowTime: 1.8,
    growth: 'slowTime', branches: ['duration', 'zone', 'rate'] },

  // Ne tire pas : multiplie les dégâts des tourelles voisines. Récompense le
  // placement groupé aux carrefours, là où plusieurs itinéraires se croisent.
  { id: 'amplifier', kind: 'boost', price: 180, color: 0x5FE3A1,
    range: 7, damage: 0, fireRate: 1, boost: 0.35,
    growth: 'boost',   branches: ['reach', 'power'] },

  // Ne tire pas : produit du signal pendant les répits. Le pari économique —
  // il ne défend rien, il finance la défense d'après.
  { id: 'sensor', kind: 'income', price: 140, color: 0xE8EEF5,
    range: 0, damage: 0, fireRate: 1, yield: 5,
    growth: 'yield',   branches: ['rate2', 'amount'] },
];

export const TOWER_MAX_LEVEL = 5;

const BASE_GROWTH   = 1.30; // par niveau, sur la stat principale de la tourelle
const BRANCH_GROWTH = 1.22; // par niveau, sur la stat de la voie choisie

// Statistiques effectives d'une tourelle posée. Une seule fonction pour le jeu
// et le simulateur : les chiffres affichés, ceux qui tirent et ceux qu'on
// équilibre ne peuvent pas diverger.
export function towerStats(def, level, branch) {
  const n  = level - 1;
  const st = {
    range:    def.range,
    damage:   def.damage   ?? 0,
    fireRate: def.fireRate,
    splash:   def.splash   ?? 0,
    slowMul:  def.slowMul  ?? 1,
    slowTime: def.slowTime ?? 0,
    boost:    def.boost    ?? 0,
    yield:    def.yield    ?? 0,
    pierceRange:  def.pierceRange  ?? 0,
    pierceDamage: def.pierceDamage ?? 0,
  };
  st[def.growth] *= Math.pow(BASE_GROWTH, n);

  if (branch) {
    const b = Math.pow(BRANCH_GROWTH, n);
    if (branch === 'range' || branch === 'zone' || branch === 'reach') st.range *= b;
    else if (branch === 'rate' || branch === 'rate2') st.fireRate *= b;
    else if (branch === 'splash')                st.splash   *= b;
    else if (branch === 'damage')                st.damage   *= b;
    else if (branch === 'duration')              st.slowTime *= b;
    else if (branch === 'power')                 st.boost    *= b;
    else if (branch === 'amount')                st.yield    *= b;
    // Plafonné à 1 : au-delà, le second tir frapperait plus fort que le
    // premier, ce qui n'a pas de sens pour un « écho » du tir principal.
    else if (branch === 'pierce')                st.pierceDamage = Math.min(1, st.pierceDamage * b);
  }
  return st;
}

export const ENEMY_BASE = { speed: 1.6, hp: 3, damage: 1 };

// ── BESTIAIRE ────────────────────────────────────────────────────────────────
// Chaque type pose une question à laquelle une tourelle répond mieux que les
// autres. hpMul s'applique aux PV de la vague (waveEnemyHP), pour que la
// difficulté monte d'un seul endroit.
//   shape/size/color : identité visuelle (cf VEILLEE.md — reconnaissable à la
//   forme en niveaux de gris, à la couleur en flou, au mouvement de loin).
export const ENEMY_DEFS = {
  // Fait le nombre. Une tourelle mono-cible se fait déborder : c'est la réponse
  // du Torpilleur.
  parasite: { speed: 2.5, hpMul: 0.45, damage: 1, split: 0,
              shape: 'tetra',  size: 0.34, color: 0xFF3344, core: 0xFF6677 },

  // Teste les dégâts bruts et le temps passé sous le feu. Le Brouilleur double
  // ce temps, la voie cadence le tue.
  bruit:    { speed: 0.85, hpMul: 3.4, damage: 3, split: 0,
              shape: 'dodeca', size: 0.82, color: 0xC85A1E, core: 0xFF8A2B },

  // Se scinde en deux à la mort : tué près de la base, ses fragments passent.
  // Punit la défense concentrée au centre.
  echo:     { speed: 1.5, hpMul: 1.1, damage: 1, split: 2,
              shape: 'sphere', size: 0.5, color: 0xE0459A, core: 0xFF7ACB },

  // Inciblable tant qu'il n'est pas révélé : soit par la présence du joueur,
  // soit par la zone d'un Brouilleur. Il force à quitter le mât — sans lui,
  // marcher n'est qu'une contrainte, avec lui c'est une compétence.
  spectre:  { speed: 1.5, hpMul: 0.7, damage: 2, split: 0, ghost: true,
              shape: 'icosa', size: 0.46, color: 0x8FA6C4, core: 0xBFD6F0 },

  // Protège ses voisins tant qu'il vit : le tuer d'abord fait tomber le
  // bouclier du groupe. Ressemble à une proie facile, c'est le piège.
  porteur:  { speed: 1.4, hpMul: 1.2, damage: 2, split: 0,
              shield: 0.45, shieldRadius: 5.5, alwaysDrops: true,
              shape: 'octa', size: 0.52, color: 0xC9962B, core: 0xFFD166 },

  // Éteint une tourelle quelques secondes en passant à sa portée. Punit la
  // défense qui repose sur un seul carrefour, récompense la redondance.
  saboteur: { speed: 1.9, hpMul: 0.6, damage: 1, split: 0,
              sabotage: 4.5, sabotageRadius: 4.5,
              shape: 'diamond', size: 0.44, color: 0xD8DEE9, core: 0xFFFFFF },
};

// Fragments d'Écho : plus petits, plus faibles, et ils ne se scindent plus.
export const ECHO_FRAGMENT = { hpRatio: 0.4, scale: 0.55 };

// Vague d'introduction de chaque type : il arrive SEUL avant d'être mélangé.
// Jamais deux nouveautés dans la même vague, c'est la règle de lisibilité.
const INTRO_WAVE = { parasite: 1, bruit: 2, echo: 3, porteur: 4, spectre: 5, saboteur: 6 };

// Part de chaque type une fois tous introduits. Le Parasite reste majoritaire :
// c'est lui qui fait le nombre, donc la pression.
const MIX_SHARE = {
  parasite: 0.42, bruit: 0.18, echo: 0.14,
  porteur:  0.10, spectre: 0.09, saboteur: 0.07,
};

// Un type de plus par rang, dans l'ordre de complexité de la réponse qu'il
// demande. Le rang ne monte qu'en gagnant, donc on ne subit jamais un type
// qu'on n'a pas eu l'occasion d'apprendre.
const TYPES_BY_RANK = [
  ['parasite', 'bruit'],                                                   // rang 1
  ['parasite', 'bruit', 'echo'],                                           // rang 2
  ['parasite', 'bruit', 'echo', 'porteur'],                                // rang 3
  ['parasite', 'bruit', 'echo', 'porteur', 'spectre'],                     // rang 4
  ['parasite', 'bruit', 'echo', 'porteur', 'spectre', 'saboteur'],         // rang 5+
];

export function availableTypes(rank) {
  return TYPES_BY_RANK[Math.min(rank, TYPES_BY_RANK.length) - 1];
}

// Composition d'une vague : une liste de groupes, chacun avec son type, son
// nombre et son intervalle d'apparition.
export function waveGroups(rank, wave) {
  const total = waveEnemyCount(rank, wave);
  const gap   = waveSpawnGap(rank, wave);
  const types = availableTypes(rank);

  for (const type of types) {
    if (INTRO_WAVE[type] !== wave) continue;
    // Le Bruit arrive en petit nombre : trois dodécaèdres suffisent à faire peur.
    const count = type === 'bruit' ? Math.max(2, Math.round(total * 0.4)) : total;
    return [{ type, count, gap }];
  }

  const norm   = types.reduce((s, t) => s + MIX_SHARE[t], 0);
  const groups = types.map(type => ({
    type,
    count: Math.max(1, Math.round(total * MIX_SHARE[type] / norm)),
    gap,
  }));
  return groups.filter(g => g.count > 0);
}

// Loot au sol. Les nombres vivent ici et pas dans loot.js pour que le
// simulateur, qui ne peut pas charger THREE, mesure les mêmes revenus que le
// jeu. Le Porteur (alwaysDrops) lâche toujours : c'est sa récompense.
// Rayon auquel la présence du personnage révèle un Spectre. Ici et pas dans
// enemies.js pour que le simulateur puisse modéliser le joueur sur le terrain.
export const REVEAL_RADIUS = 7;

export const LOOT = {
  dropChance:  0.16,
  signalShare: 0.72, // le reste tombe en data, hors économie de la partie
  signal: { min: 12, max: 26 },
  data:   { min: 60, max: 140 },
  life:       8,   // secondes avant disparition
  pickRadius: 2.4,
};

export const ECONOMY = {
  baseSignal:   340,  // trois Tourelles + de quoi commencer la première amélioration
  signalPerRoute: 100, // dotation supplémentaire par itinéraire au-delà de deux
  upgradeRate:  0.6,  // prix de passage de niveau = price × rate × niveau courant
  intactBonus:  0.10, // part du signal de la vague rendue si la base est intacte
  earlyCall:    5,    // signal par seconde économisée en appelant la vague en avance
  waveBreak:    10,   // secondes de répit entre deux vagues
};

// Prix de passage au niveau suivant d'une tourelle déjà posée.
export function upgradePrice(def, level) {
  return Math.round(def.price * ECONOMY.upgradeRate * level);
}

// Signal rendu par un ennemi. Le coefficient de PV doit rester FAIBLE : le
// revenu d'une vague vaut effectif × (2 + k·PV) et la menace effectif × PV, donc
// leur rapport tend vers 1/k. Un k élevé fait converger revenu et menace et
// aplatit la difficulté — mesuré : à k = 1,8 le rang 6 se gagnait plus souvent
// que le rang 3. Le facteur d'itinéraires, lui, paie le coût réel d'un front de
// plus : le même nombre d'ennemis réparti sur trois routes demande une défense
// plus large sans rien rapporter de plus.
export function enemyReward(hp, rank = 1) {
  return Math.round((2 + hp * 0.4) * (1 + 0.15 * (routeCount(rank) - 2)));
}

// ── DIFFICULTÉ ───────────────────────────────────────────────────────────────
// Elle ne suit QUE le rang de Veillée, qui monte à chaque partie gagnée. Ni les
// transmissions ni la fortune du joueur n'y touchent : sinon quelqu'un qui
// découvre le mini-jeu tard partirait avec un avantage écrasant.

export function waveCount(rank)  { return Math.min(12, 4 + rank); }
export function routeCount(rank) { return rank >= 5 ? 4 : rank >= 3 ? 3 : 2; }
export function baseMaxHP(rank)  { return Math.min(15, 9 + rank); }

// Un itinéraire de plus, c'est un front de plus à couvrir : sans dotation
// correspondante, le passage à trois routes au rang 3 fait chuter le taux de
// victoire de 77 % à 31 % (mesuré au simulateur). Le budget suit la carte.
export function startSignal(rank) {
  return ECONOMY.baseSignal + ECONOMY.signalPerRoute * (routeCount(rank) - 2);
}

// Vague 1 = reconnaissance : un ennemi par itinéraire, fragile et lent. C'est le
// tour d'observation, sans lui le placement du début serait un pari aveugle.
// ⚠ L'effectif et les PV montent TOUS LES DEUX d'une vague à l'autre : leur
// produit est la vraie courbe de menace. À 1,18 et 1,12 elle grimpait de 32 %
// par vague, soit cinq fois plus lourde à la vague 8 qu'à la 2, alors qu'un
// répit ne paie qu'une tourelle ou deux. Aucun joueur ne pouvait suivre.
export function waveEnemyCount(rank, wave) {
  if (wave === 1) return routeCount(rank);
  return Math.round((3 + rank) * Math.pow(1.12, wave - 2));
}

export function waveEnemyHP(rank, wave) {
  if (wave === 1) return ENEMY_BASE.hp;
  const growth = Math.pow(1.05, wave - 1) * Math.pow(1.12, rank - 1);
  return Math.max(1, Math.round(ENEMY_BASE.hp * growth));
}

// Les apparitions se resserrent au fil de la vague : la même quantité d'ennemis
// étalée sur moins de temps, c'est ce qui finit par saturer une défense.
export function waveSpawnGap(rank, wave) {
  return Math.max(0.45, 1.4 * Math.pow(0.93, wave - 1));
}

export function dataReward(rank, signalLeft) {
  return Math.round(signalLeft * 0.8 + 150 * rank);
}

// ── RANG PERSISTÉ ────────────────────────────────────────────────────────────
let _rank = 1;
export function getVeilleeRank()  { return _rank; }
export function setVeilleeRank(r) { _rank = Math.max(1, Math.round(r) || 1); }

// ── ENNEMIS DÉJÀ RENCONTRÉS (persisté) ────────────────────────────────────────
// Alimente la case « Ennemis » du menu antenne : une fiche reste verrouillée
// tant que ce type n'est jamais apparu dans une vraie vague. Marqué au spawn
// (cf index.js), jamais retiré — une fois vu, toujours visible.
let _seenEnemies = new Set();
export function markEnemySeen(type)  { _seenEnemies.add(type); }
export function hasSeenEnemy(type)   { return _seenEnemies.has(type); }
export function getSeenEnemies()     { return [..._seenEnemies]; }
export function setSeenEnemies(arr)  { _seenEnemies = new Set(arr ?? []); }

// ── ZONES VISUELLES ──────────────────────────────────────────────────────────
// Change de décor par palier de rang — jamais pendant une partie (les
// itinéraires mémorisés resteraient sur un fond différent), seulement entre
// deux, au moment d'entrer (cf index.js/enterVeillee). rgb sert au texte du
// HUD (cf audio... non, hud.js/setHudTheme), seam à la plaza, ground à sa
// pierre, gate aux portes/nœuds (cf board.js/setBoardColor).
// vortex : sol de la plaza en spirale violette, même shader que l'item du
// shop (pas toute la scène, cf levelAntenna.js/setPlazaVortex). antennaWire :
// l'antenne ET les planètes (si visibles) en fil de fer teinté de la couleur
// `seam` (cf antenna.js/setAntennaWireframe, levelAntenna.js/setPlanetsWireframe)
// — false en zone Antenne, tout reste normal. planets/blackHole : décor du
// ciel — Matrice les cache pour un ciel noir uni ; Éclipse les garde mais en
// fil de fer, aux côtés du trou noir plutôt qu'à sa place ; sky=null garde le
// dégradé d'origine, une couleur force un ciel plat (Matrice, noir).
export const ZONES = [
  { name: 'Antenne', maxRank: 4,        seam: 0x55CCEE, ground: 0x2E3A58, rgb: '170,238,255',
    stars: 0xCCDDFF, sky: null,      planets: true,  blackHole: false, vortex: false, antennaWire: false },
  { name: 'Matrice', maxRank: 8,        seam: 0x33FF77, ground: 0x000000, rgb: '110,255,140',
    stars: 0x33FF66, sky: 0x000000, planets: false, blackHole: false, vortex: false, antennaWire: true  },
  { name: 'Éclipse', maxRank: Infinity, seam: 0xFF9944, ground: 0x2A1040, rgb: '255,190,120',
    stars: 0xFFB366, sky: null,      planets: true,  blackHole: true,  vortex: true,  antennaWire: true  },
];

export function getZone(rank) {
  return ZONES.find(z => rank <= z.maxRank) ?? ZONES[ZONES.length - 1];
}
