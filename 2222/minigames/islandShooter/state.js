// État de la partie partagé entre index.js (la règle, les ennemis au sol) et les
// modules d'ennemis (air.js, sea.js, bosses.js). index.js le remplit au départ et
// le tient à jour à chaque frame ; les modules le lisent et appellent ses crochets.
import * as THREE from 'three';

export const G = {
  H: null,                 // relief de l'île
  waterY: 0,
  bound: 112,              // rayon où les ennemis au sol restent (île : jusqu'au bord de l'eau ; arène : le mur)
  gates: [],               // arène : portes d'où entrent les escouades
  pads: [],                // arène : portes-téléporteurs (minimap)
  floor: null,             // arène : (mode) — change le sol à chaque vague
  drift: null,             // arène : (x, z, dt) → { x, z } — ce que le sol (manège) fait glisser
  react: () => {},         // arène : réaction du public ('cheer' | 'roar' | 'boo')
  t: 0,                    // temps de partie
  phase: 'off',            // 'play' | 'dying' | 'end' — on ne tire que pendant 'play'
  vel: new THREE.Vector3(),   // vitesse du joueur, pour la visée prédictive
  spawned: 0, killed: 0,   // pour le « shot down » du bilan
  kills: {},               // abattus par famille (voir tally) : la « victime préférée » du bilan
  // Crochets posés par index.js
  hurt: null,              // () — le joueur encaisse (respecte l'invulnérabilité)
  invulnerable: null,      // () → bool
  say: null,               // (texte, durée) — la radio parle
  texts: null,             // textes de la mission (dialogues/island.js, ISLAND_SHOOTER.missions)
  said: new Set(),         // clés de texts déjà dites une fois dans la partie (sayOnce)
  cinema: false,           // station : une bobine d'archive se joue (cinematics/stationReel.js)
  dropItem: null,          // (pos) — lâche un ravitaillement
  dropLoot: null,          // (pos, boss) — lâche parfois le butin de la mission (loot.js), toujours pour un boss
  lootPicked: null,        // (n) — un morceau de butin ramassé
  queueSquad: null,        // (squad, maxGround) — renforts envoyés par un boss
  ring: null,              // (x, z, col, vitesse, rayon max, y?) — onde au sol, à sauter
  spawnMerc: null,         // (type, x, z, y0) — un ennemi au sol ou volant, là où le boss le crache
  heal: null, invuln: null,         // fioles : soin (n cœurs), invulnérabilité (s)
  addMaxHp: null, setMaxHp: null,   // objets : cœurs max en plus / fixés
  lootMul: 1,              // butin compté par morceau ramassé (Filet de pêche : 2)
};

export const rr = (a, b) => a + Math.random() * (b - a);

// La radio dit texts[key] la première fois que ça arrive dans la partie.
export function sayOnce(key, dur = 3.5) {
  if (G.said.has(key) || !G.texts?.[key]) return;
  G.said.add(key);
  G.say(G.texts[key], dur);
}

// Un ou plusieurs ennemis abattus. kind : le look du mercenaire, ou 'drone' | 'bird' | 'sub' | 'medusa'
// (dialogues/island.js, VICTIMS). Le boss n'y passe pas : un seul, il ne serait jamais la victime préférée.
export function tally(kind, n = 1) {
  G.killed += n;
  G.kills[kind] = (G.kills[kind] ?? 0) + n;
}

// Point dans l'eau (profondeur sous minDepth), à une distance [r0, r1] du joueur,
// du côté du large. Si le joueur est loin de la mer, on s'éloigne par paliers de
// 10 u (jusqu'à +40) plutôt que de ne rien faire apparaître. null si rien trouvé.
export function seaSpot(p, r0, r1, minDepth) {
  const a0 = Math.atan2(p.x, p.z);
  for (let ext = 0; ext <= 40; ext += 10) {
    for (let i = 0; i < 16; i++) {
      const a = a0 + rr(-1.1, 1.1), R = rr(r0, r1) + ext;
      const x = p.x + Math.sin(a) * R, z = p.z + Math.cos(a) * R;
      if (G.H(x, z) < -minDepth) return { x, z };
    }
  }
  return null;
}

// Point sur la terre ferme à une distance [r0, r1] du joueur.
export function landSpot(p, r0, r1, around = null) {
  for (let i = 0; i < 20; i++) {
    const a = around ?? Math.random() * Math.PI * 2;
    const aa = around != null ? a + rr(-1, 1) : a, R = rr(r0, r1);
    const x = p.x + Math.sin(aa) * R, z = p.z + Math.cos(aa) * R;
    const h = G.H(x, z);
    if (h > G.waterY + 0.1 && h < p.y + 10 && Math.hypot(x, z) < G.bound - 10) return { x, z };
  }
  return null;
}
