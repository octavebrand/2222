// Textes du niveau Montagnes / Madère (4e dans l'histoire) — tout ce que le joueur lit ou entend ici.
// Assemblé par 2222/dialogues.js (les fichiers du jeu importent toujours depuis
// dialogues.js : rien à toucher ailleurs quand on réécrit un texte).

// ── PNJ
export const DIALOGUES = {
  l3_mouton_loucheur: [
    'Quoi ? Tu veux ma photo ?',
    'Vas y, tu m\'as saoulé avec ton scanner. Je suis pas un artiste, moi. Je suis un mouton. Simple. Carré. Capisce ?',
    'Oula, tu m\'as gavé là, vas y, raboule le fric. Cassos.'
  ],

  l3_vieillard: [
    'Enki… un voyageur. Assieds-toi, j\'ai une histoire à te conter. Enfigueye.',
    'Prends un verre, calé. Je voudrais te conter une bien belle histoire. Triste également.',
    'Ca va, tié calé, bien ? Bien dosé le riri ? Bon ça va. Ecoute.',
    'C\'est l\'histoire d\'un vieux qu\'on appelait le Vicieux. Il est tombé sur des petites créatures faciles. Fou d\'amour, et grace à sa magie, il les enferma pour les garder près de lui. Malheureusement, il mourut soudainement sans avoir eu le temps les libérer.',
    'Son âme en peine erre encore à travers le monde. Essaie de l\'attraper… mais attention, il est très récalcitrant. Les petites crétures sont enfermées dans le mondes parallèle bizarre que le Vicieux à créé pour les garder en captivité. Ils avaient fait un podcast sur ce vieux débris à l\'époque. Ca rajeunit pas, té.',
  ],
  // Remplace l3_vieillard une fois le fantôme photographié (mode photo, RELEVE).
  // Les deux répliques tournent en boucle.
  l3_vieillard_photo: [
    'Mais attends ! Montre moi cette photo ! Enkiiii',
    'Oh pétard… C\'est lui, le Vicieux. Je le reconnais. Il faut le retrouver. A tous les coups il traîne pas loin des créatures.',
  ],
};

// ── MONOLOGUES — voix off (triggerMonologue)
export const MONOLOGUES = {
  l3_arrival: 'Suite du processus de collecte. Je me pose des questions. Je ne sais pas si je dois l\'évoquer dans mes transmissions. Aucune pertinence pour la mission. Tant mieux.',
  l3_releve:  'Sonar inutile sur cette zone. Protocole visuel requis. Touche P : objectif.',
};

// ── RELEVÉ — mode photo de mountains (minigames/photo.js) ────────────────────
// Remplace le sonar sur ce niveau. Par cliché : consigne = ligne de la liste à
// l'écran en mode photo ; sonde = voix off quand le cliché est validé, reprise
// sous la photo sur la planche de fin (ex-textes sonar de mountains) ;
// protocole = étiquette froide du protocole sous la photo (planche + album).
// PLACEHOLDER — étiquettes protocole et textes du fantôme à réécrire.
export const RELEVE = {
  foret: {
    consigne:  'Forêt',
    sonde:     'Structure végétale dense. Au delà des prévisions.',
    protocole: 'Masse végétale — bois exploitable estimé : 4 000 t',
  },
  ciel: {
    consigne:  'Ciel — avec des oiseaux',
    sonde:     'Je relis les données prélevées par la mission précédente. La structure de l\'atmosphère s\'est stabilisée.',
    protocole: 'Atmosphère — respirable sans équipement',
  },
  troupeau: {
    consigne:  'Troupeau',
    sonde:     'Je vois une vie animale et végtale totalement normales.',
    protocole: 'Cheptel — rendement correct',
  },
  panorama: {
    consigne:  'Panorama — depuis les hauteurs',
    sonde:     'Zone terminée. Je pourrais confirmer le succès de la mission lors de la transmission.',
    protocole: 'Surface utile — 61 % — zone recommandée',
  },
  // Le Vicieux, visible seulement à travers l'objectif.
  fantome: {
    sonde:     'Une silhouette dans l\'objectif. Rien quand je regarde sans. Défaut du capteur.',
    protocole: 'Artefact optique — ignoré',
  },
};

// ── VESTIGES
export const VESTIGES = {
  l3_monolith: 'SECTEUR 4 — EAU POTABLE JUSQU\'AU 15',
  l3_sphere:   'Elle voulait qu\'on garde les noyaux.',
};

// ── SPHÈRE ROUGE
export const SPHERE_ROUGE = ['Tu prends des photos maintenant ? Fais gaffe à ce que tu leur montres.'];
