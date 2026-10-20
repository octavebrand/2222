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
  // Dock — la borne de chaque niveau (jukebox.js) : la boutique (shop.js) avec deux onglets de plus.
  dock: {
    name:        'DOCK',
    tabMusic:    'Musique',
    tabLand:     'Paysage',
    tabShop:     'Boutique',
    musicLead:   'Quelle ambiance ?',
    musicDefault: 'Par défaut',
    musicDefaultSub: 'La musique du lieu.',
    musicClub:   'Mode Club',
    musicClubSub: 'La piste du circuit, en fond.',
    musicClubLocked: 'Termine le circuit pour la débloquer.',
    musicClubSoon: 'Pas encore de circuit ici.',
    musicInedit: 'Inédit',
    musicIneditsSoon: 'Inédits',
    musicIneditsSoonSub: 'Bientôt.',
    landLead:    'Le lieu tel que tu le parcours',
    landTag:     'paysage n°',
    landOrigin:  'paysage d\'origine',
    landOther:   'paysage retiré',
    landText:    'Arbres, ruines, rochers : tout se recompose autour d\'un nouveau tirage. Les portails, les stèles et le chemin de l\'histoire ne bougent pas.',
    landNew:     'Nouveau paysage',
    landNewSub:  'Le lieu se recompose, et tu reviens à son entrée.',
    landBack:    'Paysage d\'origine',
    landBackSub: 'Retrouver le lieu tel qu\'il était.',
    landFree:    'gratuit',
    landNone:    'Ce lieu n\'a qu\'un seul visage pour l\'instant.',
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
    6: 'Les plages, le ponton, puis on plonge sous le lagon. La descente lance, la remontée se mérite.',
  },
  locked: 'Pas encore. Ce circuit t\'attend ailleurs.',
};
