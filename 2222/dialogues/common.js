// Textes communs à tous les niveaux : interface, cinématiques de guidage,
// monologues génériques (jauge, sonar, course…), lobby des courses.
// Assemblé par 2222/dialogues.js.

// ── MONOLOGUES génériques
export const MONOLOGUES = {
  l7_arrival: 'Zone de performance.',
  race_topo_complete: 'Analyse topographique complète. Rapport transmis.',
  runner_perf:        'Performance locomotrice optimale enregistrée. Données de vitesse archivées.',
  pacte_win:          'Protocole d\'échange conclu avec entité non-classifiée. Type : inconnu. Résultat : données obtenues.',
  gauge_full: 'Jauge de signal saturée. Rejoindre un portail antenne pour transmettre.',
  sonar_gauge_full: 'Mémoire de collecte saturée. Sonar inopérant. Transmettre les données à l\'antenne.',
  sonar_zone_done: 'Zone terminée.',
};

// ── RELEVÉ — interface du mode photo (minigames/photo.js)
export const RELEVE_UI = {
    hint:       'P : quitter · clic : déclencher · Tab : album',
    altitude:   pct => `altitude ${pct} %`,
    albumTitle: 'Clichés',
    albumEmpty: 'Aucun cliché.',
    sheetTitle: 'TRANSMISSION VISUELLE',
    send:       'Transmettre',
    gaugeFull:  'Mémoire de collecte saturée. Cliché non archivé. Transmettre les données à l\'antenne.',
    unlocked:   'Relevé transmis. Je garde l\'objectif. Touche P, où que je sois.',
};

// ── CINÉMATIQUES — bulles et textes des cinématiques scénarisées (cinematics/) ─
// PLACEHOLDER
export const CINEMATICS = {
  portalAntenna: 'Antenne : transmettre les données', // première jauge pleine
  portalNext:    'Passage ouvert',                    // zone terminée
};

// ── DIVERS ────────────────────────────────────────────────────────────────────
export const MISC = {
  // Jukebox — titres des morceaux « Inédits » (jukebox.js/INEDITS), par slug
  inedits: {
    'forest-dance-full': 'Le Danseur (version longue)',
  },
  portalLockedHint: 'Termine le scan de cette zone pour activer le portail.',
  offlineHarvest: (pct, capPct) => `Récolte hors ligne : +${pct}% (plafond ${capPct}%)`,
  giftBoxOpened: (mult, amount) => `Boîte ouverte : ×${mult} → +${amount} DATA`,
  umbrellaCleared:  'Le ciel s\'éclaircit.',
  umbrellaSummoned: 'Les nuages s\'assemblent.',
  umbrellaUseless:  'Rien à faire ici.',

  // Course aux spores — circuit Océan
  raceRank:        (n, total) => `${n}${n === 1 ? 'er' : 'e'} sur ${total}`,
  raceKeepChoose:  'Choisis ce que tu emportes',
  raceKeepEmpty:   'Rien à emporter cette fois.',
  raceKeepConfirm: 'EMPORTER',
};

// ── LOBBY DES COURSES — le Directeur de course (raceLobby.js) ────────────────
// PLACEHOLDER — répliques à réécrire. Une par circuit (clé = id de CIRCUITS),
// dites dans le lobby quand le circuit est sélectionné.
export const RACE_LOBBY = {
  lines: {
    0: 'Le Neon, c\'est un ovale et de la vitesse pure. Frôle les blocs, enchaîne les combos.',
    1: 'La Forêt monte en puissance. Passé la première minute, les drones arrivent.',
    2: 'Sous l\'eau, on ne court pas pour le temps : on court pour les spores. Méfie-toi de la créature.',
    3: 'Le vent te poussera, les dunes te lanceront. Au premier drop, le ciel se remplit.',
    4: 'Deux tours de col sous la pluie. La montée coûte, la descente rend.',
    5: 'Quatre as. Abats-les tous avant la fin du morceau, et garde ta coque entière.',
  },
  locked: 'Pas encore. Ce circuit t\'attend ailleurs.',
};
