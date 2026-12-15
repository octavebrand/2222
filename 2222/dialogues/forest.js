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

// ── MONOLOGUES — voix off (triggerMonologue)
export const MONOLOGUES = {
  l1_arrival: 'Initialisation complète. Début du protocole de collecte.',
  l1_goddess: 'Entité locale observée. Comportement non-hostile. Donnée enregistrée.',
  // Flash du passé au monolithe (cinematics/monolithFlashback.js) — PLACEHOLDER
  l1_archive_debut: 'Archive. Lecture forcée',
  l1_archive_fin:   '',
  // PLACEHOLDER — fin de la danse (minigames/dance.js)
  dance_end: (pct, bestCombo, gain) => `Synchronisation rythmique : ${pct}%. Enchaînement maximal : ${bestCombo}. Données de mouvement archivées : +${gain}.`,
};

// ── SONAR — nodes fixes (fixed), collectables (nodes), 9e node de fin de zone (completion)
export const SONAR = {
  fixed: [
    'Structure végétale dense. Formes végétales récurrentes. Répertoriées.',
    'Prélevement de sol effectué, analyse en cours.',
    'Aucune radioactivité anormale détectée.',
    'Atmosphère dans le cadre des normes. Aucune pollution détectée.',
  ],
  nodes: [
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
  ],
  completion: 'Analyse de sol effectuée, aucun polluant détecté, zone 13 terminée.',
};

// ── VESTIGES — stèle (makeMonolith)
export const VESTIGES = {
  l1_monolith: 'AN 2301 — BON POUR HABITATION — ZONE OXYGENE 13%',
};

// ── SPHÈRE ROUGE — sa réplique ici (1re rencontre ; cf. interception, cinematics/)
export const SPHERE_ROUGE = ['Ah, tu es une sonde toi aussi. Données collectées, bla bla bla.'];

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
  sonar:  k => `${k.sonar} pour lancer le sonar et repérer les indices`,
  talk:   k => `${k.talk} près de quelqu'un/quelque chose pour intéragir`,
  keys: { jump: 'Espace', sprint: 'Maj' }, // move/sonar/talk : lus sur la disposition du clavier
  pad:  { move: 'Stick gauche', jump: 'Croix', sprint: 'Carré', sonar: 'Triangle', talk: 'Rond' },
};

// ── DANSE — le Danseur de la forêt (minigames/dance.js) ──────────────────────
// PLACEHOLDER — répliques et libellés à réécrire.
export const DANCE = {
  name:  'Le Danseur',
  lines: [
    'Toi aussi tu l\'entends ? Le groooove. Saute en rythme, je te suis sunshine.',
    'Encore ? J\'adore. Chaque saut sur le temps, c\'mon sunshine.',
    'Merci pour cette belle énergie, sunshine.',
  ],
  versions:   ['Version 1', 'Version 2'],
  record:     (version, score) => `${version} — record : ${score > 0 ? score : '—'}`,
  controls:   'Espace : saut · Shift : dash · touche sonar : ping',
  btnLater:   'Plus tard',
  btnStop:    'Arrêter',
  dancing:    'Ne t\'arrête pas, saute sur le temps !',
  perfect:    'PARFAIT',
  good:       'BIEN',
  miss:       'RATÉ',
  result:     (grade, pct) => `${grade} · ${pct}%`,
  newRecord:  (grade, pct) => `${grade} · ${pct}% · nouveau record`,
  noMusic:    'Pas de musique, pas de danse.',

  feverOn:    'FIÈVRE !',
  feverOff:   'fièvre retombée',

  // Tuto de la première danse : une consigne juste avant le premier pas de
  // chaque type (k = nom de la touche, clavier ou manette)
  tuto: [
    k => `${k} quand la flèche jaune arrive dans le cercle, en bas`,
    k => `${k} pour l'éclair vert`,
    k => `${k} pour les ondes bleues`,
  ],
  tutoFever: 'Fièvre : enchaîne sans rater, les points doublent',
};
