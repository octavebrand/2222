// Textes du niveau Forêt (1er dans l'histoire) — tout ce que le joueur lit ou entend ici.
// Assemblé par 2222/dialogues.js (les fichiers du jeu importent toujours depuis
// dialogues.js : rien à toucher ailleurs quand on réécrit un texte).

// ── PNJ
export const DIALOGUES = {
  // PLACEHOLDER — la créature libérée qui s'est installée ici (mignon.js), après la traque du Vicieux au planétarium.
  creature_forest: [
    'Merci de nous avoir libérées ! Moi j\'ai choisi la forêt. Ça sent bon la mousse.',
    'Snif… de joie, cette fois.',
  ],
  deesse: ['O ancienne gloire, si lointaine aujourd\'hui.'], // makeGoddess — forest
};

// ── VISITE GUIDÉE (cinematics/tour.js) — revue depuis le menu Tab ; ses arrêts servent aussi un à un au fil de
// la forêt (Directeur : cadre « Nouveau »). PLACEHOLDER, 27/12.
export const VISITE = {
  stele:     { name: 'La stèle',              line: 'Un caillou qui se souvient. Lis-la (E) : elle te montre ce qu\'il y avait ici avant.' },
  directeur: { name: 'Le Directeur de course', line: 'Les courses en rail, c\'est lui. Parle-lui, prends un circuit, fonce.' },
  dock:      { name: 'Le dock',               line: 'La borne du coin : change la musique, ou carrément le paysage, contre un peu de data.' },
  sphere:    { name: 'La Sphère rouge',       line: 'Une autre sonde, plus vieille que toi. Elle tourne en rond, mais elle a des trucs à raconter.' },
};

// ── MONOLOGUES — voix off (triggerMonologue)
export const MONOLOGUES = {
  l1_arrival: 'Initialisation complète.',
  l1_protocole: 'Début du protocole de collecte.', // fil de la forêt : après le premier coup de sonar — PLACEHOLDER
  l1_stele: 'As-tu pensé à aller regarder la stèle ? Elle montre des choses intéressantes du passé.', // plus qu'un indice et stèle pas lue — PLACEHOLDER
  l1_goddess: '',
  // Flash du passé au monolithe (cinematics/monolithFlashback.js) — PLACEHOLDER
  l1_archive_debut: 'Archive. Lecture forcée',
  l1_archive_fin:   '',
};

// ── SONAR — nodes fixes (fixed), collectables (nodes), 9e node de fin de zone (completion)
export const SONAR = {
  fixed: [
    'Structure végétale dense. Formes végétales récurrentes. Répertoriées.',
    'Prélevement de sol effectué, analyse en cours.',
    'Aucune radioactivité détectée.',
    'Atmosphère dans le cadre des normes. Aucune pollution détectée.',
  ],
  nodes: [
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
  ],
  completion: 'Analyse de sol effectuée, aucun polluant détecté, zone 13 terminée. Passons à la zone suivante.',
};

// ── VESTIGES — stèle (makeMonolith)
export const VESTIGES = {
  l1_monolith: 'AN 2301 — BON POUR HABITATION — ZONE OXYGENE 13%',
};

// ── SPHÈRE ROUGE — sa réplique ici (1re rencontre ; cf. interception, cinematics/)
export const SPHERE_ROUGE = [
  'Ah, tu es une sonde toi aussi. Données collectées, bla bla bla.',
  'Moi je suis la v1, on m\'a envoyé là sans même avoir vérifié mon oreille interne. J\'ai tourné en rond pendant 6 mois en attendant une mise a jour.',
];
// Dernière réplique de la première rencontre ; les matériaux s'affichent une fois qu'elle a fini.
export const SPHERE_CADEAU = 'Tiens, prends ça, ça pourra t\'être utile. Ciao minable.';
// Zone terminée : elle revient dire où aller. La bulle « Océan · touche M » suit. PLACEHOLDER
export const SPHERE_DEPART = pad => [
  'Zone terminée ? Déjà ? Moi j\'ai mis six mois à trouver la sortie.',
  `Ta carte, c'est ${pad ? 'Select' : 'la touche M'}, comme pour l'antenne. L'océan vient de s'ouvrir, commence par là.`,
  'Et fais gaffe en plongeant. Allez, ciao.',
];

// ── TUTO DU PROLOGUE — consignes en bas d'écran (tutorial.js) ────────────────
// Une consigne à la fois, validée quand le joueur fait l'action. `k` = noms des
// touches (keys ou pad ci-dessous, selon le clavier/la manette), `n` = nombre de sauts.
// PLACEHOLDER — formulations à reprendre.
export const TUTORIAL = {
  move:   k => `${k.move} pour te déplacer`,
  jump:   k => `${k.jump} pour sauter`,
  multi:  (k, n) => `${k.jump} encore en l'air : autant que tu peux`,
  glide:  k => `Maintiens ${k.jump} en retombant pour planer`,
  sprint: k => `Maintiens ${k.sprint} pour aller plus vite`,
  sonar:  k => `${k.sonar} pour lancer le sonar et repérer les indices`, // après le flash de la stèle (fil de la forêt)
  read:   k => `${k.talk} pour lire`,                                     // près de la stèle, tant qu'elle n'est pas lue
  talk:   k => `${k.talk} près de quelqu'un/quelque chose pour intéragir`,
  keys: { jump: 'Espace', sprint: 'Maj' }, // move/sonar/talk : lus sur la disposition du clavier
  pad:  { move: 'Stick gauche', jump: 'Croix', sprint: 'Carré', sonar: 'Triangle', talk: 'Rond' },
};

