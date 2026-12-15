// Textes du niveau Océan (2e dans l'histoire) — tout ce que le joueur lit ou entend ici.
// Assemblé par 2222/dialogues.js (les fichiers du jeu importent toujours depuis
// dialogues.js : rien à toucher ailleurs quand on réécrit un texte).

// ── PNJ
export const DIALOGUES = {
  // PLACEHOLDER — la créature libérée qui s'est installée ici (mignon.js), après la traque du Vicieux au planétarium.
  creature_ocean: [
    'Blub. On respire sous l\'eau, nous, tu savais ? Moi non plus.',
    'Merci pour la cage. Enfin, pour l\'avoir ouverte.',
  ],
  essaim: [ // makeSporeWisp — ocean
    'Atchoum, satané spore, et dire que je suis sorti sans mes antihistaminiques.',
    '...Tu sais que t\'en as respiré au moins douze depuis que t\'es là ?',
    'Les créatures du fond les cultivent. Enfin, elles essaient. C\'est compliqué avec ce climat allergène.',
  ],
};

// ── MONOLOGUES — voix off (triggerMonologue)
export const MONOLOGUES = {
  l4_arrival: 'Suite du processus de collecte. Sonar actif. Capteurs ok',
  // PLACEHOLDER — plongée d'arrivée (cinematics/oceanDive.js) : une ligne par module éjecté,
  // puis la reprise. La cause de la panne reste non identifiée, voulu. Lignes courtes : chacune
  // doit s'écrire et s'effacer en ~3,5 s, le temps entre deux pannes.
  l4_perte_saut:    'Module de saut : hors ligne.',
  l4_perte_vitesse: 'Module de propulsion : hors ligne.',
  l4_perte_planeur: 'Module de vol plané : hors ligne.',
  l4_perte_fin:     'Reprise du protocole en mode dégradé.',
  // PLACEHOLDER — flash du passé au monolithe (cinematics/monolithOcean.js), comme celui de la forêt
  l4_archive_debut: 'Archive. Lecture forcée',
  l4_archive_fin:   '',
};

// ── SONAR — nodes fixes (fixed), collectables (nodes), 9e node de fin de zone (completion)
export const SONAR = {
  fixed: [
    'Espèce autoluminescente identifiée.',
    'Les organismes émettent des patterns réguliers.',
    'Les spores se développent normalement. Bon signe pour la vie.',
    'Pattern spirale antérieure ressentie.',
  ],
  nodes: [
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué. Je crois que je devrais étudier ces prélèvements. J\'ai comme le sentiment que ma mission pourrait être plus réelle que je ne le pensais. Dans le sens où je ne suis pas censé penser.',
  ],
  completion: 'Zone terminée, elle a beaucoup changé si je la compare aux prévisions qu\'on m\'a fournies.',
};

// ── VESTIGES
export const VESTIGES = {
  l4_monolith: 'ALERTE SECHERESSE — NIVEAU -6M', // PLACEHOLDER
};

// ── SPHÈRE ROUGE — course-poursuite (race.js)
export const SPHERE_ROUGE = ['Encore toi ? Suis moi si tu peux.'];

// ── JARDIN DES SPORES — récoltes (minigames/spores.js) et effets (gardenFx.js) ─
// PLACEHOLDER — à réécrire. Les effets jouent partout en exploration, jamais en mission.
export const GARDEN = {
  fx: {
    moon:      'Gravité lunaire',
    mini:      'Mini-sonde',
    giant:     'Sonde géante',
    fireflies: 'Lucioles',
    rainbow:   'Arc-en-ciel',
    petals:    'Pluie de pétales',
    spores2:   'Spores ×2',
    spores3:   'Spores ×3',
    spores5:   'Spores ×5',
    fog:       'Brume colorée',
  },
  fxDesc:  (name, dur) => `${name} · ${dur}`,
  matter:  list => list,
  accel:   pct => pct >= 1 ? 'fait mûrir les autres cultures' : `les autres cultures mûrissent de ${Math.round(pct * 100)} %`,
  accelDone: 'Les autres cultures grandissent d\'un coup.',
  harvestHint: desc => desc ? `${desc} · [E] récolter` : '[E] récolter',
};
