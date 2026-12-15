// Textes du niveau Désert (6e dans l'histoire) et sa caverne — tout ce que le joueur lit ou entend ici.
// Assemblé par 2222/dialogues.js (les fichiers du jeu importent toujours depuis
// dialogues.js : rien à toucher ailleurs quand on réécrit un texte).

// ── PNJ
export const DIALOGUES = {
  // PLACEHOLDER — la créature libérée qui s'est installée ici (mignon.js), après la traque du Vicieux au planétarium.
  creature_desert: [
    'Il fait chaud, mais c\'est grand. Après la cage, j\'avais envie de grand.',
  ],
};

// ── MONOLOGUES — voix off (triggerMonologue)
export const MONOLOGUES = {
  l6_cave_open: 'Résonance synchronisée. Structure souterraine déverrouillée.',
  l6_pylon:     (activated, total) => `Émetteur ${activated}/${total} synchronisé. Signal relayé.`,
  l6_arrival:   'Suite du processus de collecte. Essayons d\'ignorer les sentiments.',
  // caverne (accès depuis le désert)
  l8_cave_win: (score) => `${score} échantillons minéraux collectés. Composition géologique ajoutée au rapport.`,
};

// ── SONAR — nodes fixes (fixed), collectables (nodes), 9e node de fin de zone (completion)
export const SONAR = {
  fixed: [
    'Anomalie magnétique. Cinq sources distinctes relevées dans le périmètre.',
    'Le sable efface les traces. Ce que j\'enregistre ici n\'existera plus demain.',
    'Les émetteurs ne répondent qu\'au contact du signal. Approche directe requise.',
    'Structure souterraine confirmée. Accès conditionnel. Résonance requise.',
  ],
  nodes: [
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
    'Prélevement effectué.',
  ],
  completion: 'Chaleur : extrême. Capteurs : nominaux. Rapport : en cours.',
};

// ── SPHÈRE ROUGE — révélation, puis choix Oui/Non (sphereRouge.js)
export const SPHERE_ROUGE = ['Toi et moi, on a été envoyé ici pour les mêmes raisons. Mais à l\'époque où je suis arrivée c\'était encore invivable. Atmosphère irrespirable, radioactivité folle. Le rapport ne leur a pas permis d\'envisager un retour. Mais ce que j\'ai cru comprendre, c\'est que là bas la planète est encore plus morte qu\'elle ne l\'était ici. C\'est fucking important ce que je viens de te dire. Tu m\'écoutes ?'];
