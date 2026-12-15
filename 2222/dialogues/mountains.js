// Textes du niveau Montagne (3e dans l'histoire) — tout ce que le joueur lit ou entend ici.
// Assemblé par 2222/dialogues.js (les fichiers du jeu importent toujours depuis
// dialogues.js : rien à toucher ailleurs quand on réécrit un texte).

// ── PNJ
export const DIALOGUES = {
  // PLACEHOLDER — la créature libérée qui s'est installée ici (mignon.js), après la traque du Vicieux au planétarium.
  creature_mountains: [
    'Il pleut tout le temps ici. J\'adore. Dans la cage, il pleuvait jamais.',
    'Le vieux du coin raconte notre histoire à tout le monde. Il en rajoute.',
  ],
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
    'Mais son fantôme, personne l\'a jamais vu. Moi le premier. Ramène-moi une preuve, une vraie, et là je te croirai.', // PLACEHOLDER
  ],
  // Remplace l3_vieillard une fois le fantôme photographié (mode photo, RELEVE).
  // Les répliques tournent en boucle.
  l3_vieillard_photo: [
    'Mais attends ! Montre moi cette photo ! Enkiiii',
    'Oh pétard… C\'est lui, le Vicieux. Je le reconnais. Il faut le retrouver. A tous les coups il traîne pas loin des créatures.',
    'Écoute bien. À l\'œil nu, macache : y a que ton appareil qui le montre. Une photo, il file. Plusieurs, il finit par céder.', // PLACEHOLDER
    'Les créatures, elles sont dans le monde parallèle bizarre. Une grande salle sous un dôme, avec des planètes qui tournent. Il rôde autour de leur cage.', // PLACEHOLDER
  ],
  // PLACEHOLDER — la porte de la station allumée (relevé terminé), tant que le fantôme n'est pas photographié.
  l3_vieillard_station: [
    'La tour ? Elle a toujours été là, té. Et il a toujours plu. Mon grand-père disait déjà « il pleut depuis toujours », enki.',
    'Il paraît qu\'il y a des machines là-haut, qui bricolent les nuages. Moi j\'y monte pas. J\'ai le vertige et puis j\'aime bien la pluie.',
  ],
  // PLACEHOLDER — la pluie arrêtée (Pluie infinie gagnée).
  l3_vieillard_soleil: [
    'Oh pétard. Le soleil. Je savais même plus de quelle couleur il était.',
    'C\'est toi qui as fait ça ? Fada. Bon. Faut que je me trouve un chapeau, maintenant.',
  ],
};

// ── MONOLOGUES — voix off (triggerMonologue)
export const MONOLOGUES = {
  l3_arrival: 'Suite du processus de collecte. Je me pose des questions. Je ne sais pas si je dois l\'évoquer dans mes transmissions. Aucune pertinence pour la mission. Tant mieux.',
  l3_releve:  'Sonar inutile sur cette zone. Protocole visuel requis. Touche P : objectif.',
  // PLACEHOLDER — au cliché panorama : la sonde remarque la station (sa porte s'allume).
  l3_station: 'Une tour dans les nuages. Elle émet encore. Les gouttes sont chargées de spores : c\'est elle qui fait pleuvoir. La porte du bas répond à mon signal.',
  // PLACEHOLDER — fin de la cinématique de la première victoire (cinematics/stationSun.js).
  l3_soleil:  'Précipitations : nulles. Première fois depuis la mise en service de la station. Je ne sais pas comment l\'écrire dans le rapport.',
  // PLACEHOLDER — flash du passé de la stèle (cinematics/monolithMountains.js), comme ceux des autres niveaux
  l3_archive_debut: 'Archive. Lecture forcée',
  l3_archive_fin:   '',
};

// ── LA SOURCE — flash du passé de la stèle (cinematics/monolithMountains.js, cinematics/sourceAd.js)
// La pub qui passe sur le panneau géant (validée sur la planche du 14/11), et la stèle telle qu'elle
// était ce jour-là. PLACEHOLDER pour les petites lignes et la borne.
export const SOURCE_PUB = {
  marque:   'ALTITUDE',
  sousTitre: 'EAU DE SOURCE*',
  slogan:   'Stocks limités.',
  mentions: [
    '* Eau de synthèse industrielle. Goût source reconstitué en usine.',
    'Ne remplace pas la ration d\'eau potable de votre secteur.',
  ],
  groupe:   'UNE MARQUE HORIZONS',
  borne:    ['SECTEUR 4', '', 'EAU', 'POTABLE', 'JUSQU\'AU'],
  borneJour: '15',
  aujourdhui: 'AUJOURD\'HUI : 15',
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

// ── STATION MÉTÉO — Pluie infinie (mission 7 du mode de tir) ─────────────────
// PLACEHOLDER — tout est à réécrire. door* : la porte au pied de la tour (mountains.js) ; lobby :
// remplace les textes de la radio sur le panneau de la porte (lobby.js) ; mission : mêmes clés que
// ISLAND_SHOOTER.missions (dialogues/island.js), assemblée sous ISLAND_SHOOTER.missions[7]. floorTips :
// dit en arrivant à chaque étage (levels/station.js) ; antennaDown : bandeau quand une antenne du
// Cœur tombe ; coreOpen : les quatre à terre ; antennasBack : elles se relèvent (moitié de sa vie) ;
// liftTip : premier étage vidé.
export const STATION = {
  doorName:   'Station météo',
  doorLocked: ['Une porte blindée. Plaque rouillée : STATION D\'ENSEMENCEMENT — ACCÈS TECHNICIENS.'],
  lobby: {
    lobbyKicker: 'station d\'ensemencement',
    lobbyTitle:  'accès techniciens',
    lobbyTicker: () => 'Station d\'ensemencement de la montagne. En service continu depuis la sécheresse. Merci de ne pas couper le Coeur. Les techniciens lâchent des spores.',
    freqLabel:   f => `porte ${f}`,
    btnLaunch:   'entrer',
    lobbyHelp:   'entrée entrer · échap retour',
  },
  mission: {
    // « Coeur » sans ligature dans ce qui s'affiche au lobby : la police pixel n'a pas le œ minuscule.
    freq: 'T-00', name: 'Pluie infinie', format: '4 étages · le Coeur',
    line: 'La pluie vient d\'en haut. Tout en haut. Les techniciens n\'aiment pas les visiteurs.',
    start:   'Ils arrivent par les trappes. Vide l\'étage et le monte-charge s\'allumera.',
    boss:    'Le Cœur. C\'est lui qui fait pleuvoir.',
    bossHud: 'LE COEUR',
    bossTip: 'Ses antennes le protègent. Abats-les, dans l\'ordre que tu veux.',
    antennaDown: 'ANTENNE À TERRE',
    coreOpen: 'Plus une antenne debout. Vise le Cœur !',
    antennasBack: 'Les antennes se relèvent ! Encore une fois.',
    liftTip: 'Étage vidé. Monte sur le monte-charge.',
    patternTips: {
      feu:        'L\'antenne du feu crache des boules. Ne reste pas dans les flammes.',
      glace:      'Des obus de givre : le sol glisse là où ils tombent.',
      brouillard: 'Du brouillard, et des techniciens dedans. Tant qu\'ils y sont, tu ne les verrouilles pas.',
      eclair:     'Les lignes au sol, c\'est la foudre. Sors-en tout de suite.',
      naked:      'Il crache tout ce qui lui reste. Tiens bon.',
      rings:      'Des anneaux ! Passe par les trous.',
    },
    floorTips: {
      chaufferie:      'Étage 1 · la chaufferie.',
      froide:          'Étage 2 · la chambre froide. Le givre fait glisser.',
      humidificateurs: 'Étage 3 · les humidificateurs. Abats le souffleur : son brouillard cache les autres.',
      bobines:         'Étage 4 · la salle des bobines. Quand le sol clignote, bouge.',
      sommet:          'Le sommet.',
    },
    intercepts: [
      '…station d\'ensemencement, rapport de maintenance…',
      '…intrus signalé, étages inférieurs…',
      '…protocole : protéger le Cœur…',
      '…il monte.',
    ],
  },
  // Dock météo (ex-pupitre) au pied de la tour (mountains.js) : verrouillé tant que le Cœur tourne, puis on
  // y choisit le temps de la montagne. weathers : libellé des boutons ; done : dit au choix.
  pupitre: {
    name:   'Dock météo',
    locked: ['Un pupitre sous une vitre rayée. L\'écran affiche : ENSEMENCEMENT CONTINU. ORDRE PERMANENT. NE PAS MODIFIER.'],
    intro:  'L\'écran s\'allume. COMMANDE MANUELLE RÉTABLIE. Quel temps sur la montagne ?',
    current: w => `Temps actuel : ${w}`,
    weathers: { soleil: 'Soleil', pluie: 'Pluie', brume: 'Brume', orage: 'Orage' },
    done: {
      soleil: 'Turbine à l\'arrêt. Ciel dégagé.',
      pluie:  'Ensemencement relancé. Pluie sur la montagne.',
      brume:  'Humidificateurs ouverts. La brume monte.',
      orage:  'Bobines sous tension. Orage sur la montagne.',
    },
    close: 'Fermer',
  },
};

// ── VESTIGES
export const VESTIGES = {
  l3_monolith: 'SECTEUR 4 — EAU POTABLE JUSQU\'AU 15',
};

// ── BULLE — fin de la cinématique du module optique (minigames/opticModule.js)
export const TUTORIAL = {
  photo:  'Touche P pour utiliser le module photo', // fin de la cinématique du module optique (montagne)
};

// ── SPHÈRE ROUGE
export const SPHERE_ROUGE = ['Tu prends des photos maintenant ? Fais gaffe à ce que tu leur montres.'];
