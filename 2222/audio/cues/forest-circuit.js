export const track = {
  file: '/audio/forest-circuit.mp3',

  // Nouveau morceau du 03/11, fait pour le rail. 120 BPM, 1er temps à 0.061 s, qui est un
  // temps fort (librosa : kick calé sur la grille sans dérive, changements de section sur
  // les 1ers temps). Mesure = 2 s : la mesure n commence à 0.061 + 2(n-1). Sol mineur,
  // la♭ et fa♯ autour du sol dès que le kick entre. 5 décimales obligatoires, cf space-circuit.js.
  bpmBeats: [0.06100, 0.56100, 1.06100, 1.56100],

  // Structure (validée par l'utilisateur le 03/11) :
  //   m.1    0:00  intro, basse et nappes, les aigus s'ouvrent peu à peu
  //   m.9    0:16  les aigus entrent, poussée d'air m.13, toujours sans kick
  //   m.17   0:32  hats sur les contretemps, sans kick : montée
  //   m.21   0:40  suspension, médiums seuls, levée de hats sur le dernier temps de m.24
  //   m.25   0:48  drop 1 : kick, hats, basse
  //   m.33   1:04  même groove, plus d'aigus
  //   m.41   1:20  variation B : médiums (lead), encore plus d'aigus m.45
  //   m.49   1:36  transition : basse retirée, kick cassé
  //   m.53   1:44  break 1 (4 mesures) : sans kick, harmonie sur le ré
  //   m.57   1:52  retour du groove, couleur B dès m.61
  //   m.69   2:16  break 2 (4 mesures), comme le 1
  //   m.73   2:24  drop final, plein jusqu'à m.96 ; quelque chose change m.85
  //   m.97   3:12  hats éclaircis, le kick continue
  //   m.101  3:20  transition finale : plus de basse, kick cassé
  //   m.105  3:28  outro sans kick, couleur de l'intro ; le son s'éteint vers 3:38 (fichier : 220.19)
  //
  // Chorégraphie du rail (minigames/rail/), d'après la planche de partition du 03/11 :
  // https://claude.ai/artifact/GcvRxU4wm1WMuVpmjPqf3J — une journée en guise de palettes,
  // un bestiaire de fleurs (flora.js), la fleur géante (fleur.js). Le plus dur est la nuit
  // (m.57-68), pas la fin : mourir tard ferait tout refaire (retour du 03/11).
  // Tracé (rail/forestRoute.js), d'après la planche du tracé du 03/11 :
  // https://claude.ai/artifact/GyrH4GpDFFsFuMZPTxfdnb — un aller simple de 8 383 m calé sur
  // railSpeed : changer la vitesse décale les lieux par rapport à la musique.
  //
  // Vitesse du rail, en u/s par mesure : freine sur la suspension (m.21-24), la clairière et
  // les deux breaks, saute sur les drops.
  railSpeed: [
    { bar: 1, v: 26 }, { bar: 17, v: 30 }, { bar: 21, v: 30 }, { bar: 24.9, v: 22 },                 // aube, montée, suspension
    { bar: 25, v: 40 }, { bar: 40.9, v: 42 }, { bar: 41, v: 32 }, { bar: 48.9, v: 34 },              // drop 1, clairière
    { bar: 49, v: 44 }, { bar: 52.9, v: 44 }, { bar: 53.2, v: 20 }, { bar: 56.9, v: 20 },            // dionées, coucher du soleil
    { bar: 57, v: 44 }, { bar: 68.9, v: 46 }, { bar: 69.2, v: 14 }, { bar: 72.9, v: 14 },            // nuit, devant le bouton
    { bar: 73, v: 48 }, { bar: 85, v: 52 }, { bar: 97, v: 54 }, { bar: 105, v: 30 }, { bar: 111, v: 26 },   // lever du soleil, pistil, pétales, brume
  ],

  // Ennemis écrits (rail/foes.js ; kind : l'espèce de fleur). meet en temps (8 par défaut).
  foes: [
    // A — avant l'aube : du pollen pour apprendre le verrou, puis les premiers pissenlits
    { bar: 1, form: 'single', kind: 'pollen', lat: -4, h: 5, meet: 16 },
    { bar: 2, form: 'single', kind: 'pollen', lat: 4, h: 4, meet: 16 },
    { bar: 3, form: 'line', kind: 'pollen', n: 4, h: 5, meet: 14 },
    { bar: 5, form: 'zigzag', kind: 'pollen', n: 6, stagger: 1, meet: 12 },
    { bar: 9, form: 'single', kind: 'dandelion', lat: -3, h: 5, meet: 12 },
    { bar: 10, form: 'single', kind: 'dandelion', lat: 3, h: 6, meet: 12 },
    { bar: 11, form: 'pair', kind: 'dandelion', h: 5, meet: 12 },
    { bar: 13, form: 'line', kind: 'dandelion', n: 3, h: 6, meet: 12 },
    { bar: 15, form: 'pair', kind: 'bud', h: 5, meet: 10 },
    // B — montée : serpents de pissenlits ; la suspension (m.21-24) reste vide
    { bar: 17, form: 'snake', kind: 'dandelion', n: 6, meet: 10 },
    { bar: 18, form: 'snake', kind: 'dandelion', n: 6, meet: 10, lat: 2, h: 6 },   // fini avant la vue de côté (m.21)
    // C — drop 1, le matin : les boutons, puis les rangées de tournesols
    { bar: 25, form: 'vee', kind: 'bud', n: 5, h: 5 },
    { bar: 27, form: 'line', kind: 'bud', n: 4, h: 6, from: 'left' },
    { bar: 29, form: 'line', kind: 'bud', n: 4, h: 6, from: 'right' },
    { bar: 31, form: 'pair', kind: 'bud', hull: 2, h: 5, fire: [5] },
    { bar: 33, form: 'rows', n: 6, fire: [4], every: 2, meet: 10 },
    { bar: 34, form: 'vee', kind: 'bud', n: 5, h: 6 },
    { bar: 36, form: 'snake', kind: 'dandelion', n: 6 },
    { bar: 37, form: 'rows', n: 6, fire: [4], every: 2, meet: 10 },
    { bar: 38, form: 'zigzag', kind: 'bud', n: 4, h: 6, from: 'left' },
    { bar: 39, form: 'pair', kind: 'bud', hull: 2, h: 6, fire: [4], every: 2 },
    // D — la clairière : un moment de calme, rien que du pollen
    { bar: 41, form: 'ring', kind: 'pollen', n: 8, meet: 10 },
    { bar: 43, form: 'snake', kind: 'pollen', n: 8, meet: 10 },
    { bar: 45, form: 'ring', kind: 'pollen', n: 8, meet: 10, h: 7 },
    { bar: 46, form: 'line', kind: 'pollen', n: 6, meet: 10, h: 4 },
    { bar: 47, form: 'zigzag', kind: 'pollen', n: 8, stagger: 0.5, meet: 10 },
    // E — les dionées : chacune plonge sur un coup du kick cassé (m.49-52)
    ...[[49, 1], [49, 2], [49, 4], [50, 1], [50, 2], [51, 1], [51, 2], [51, 4], [52, 1], [52, 2], [52, 4]].map(([bar, beat], i) =>
      ({ bar: bar - 1.5, beat, form: 'single', kind: 'flytrap', lat: [-3, 3, 0][i % 3], h: [4, 5, 6][i % 3], meet: 6 })),
    // F — coucher du soleil (m.53-56) : rien, la fleur géante à l'horizon
    // G — la nuit, le plus dur : toutes les fleurs, luminescentes. Au plus une salve pleine (8 verrous)
    // en vie à la fois, un groupe qui chevauche le suivant au plus (retour du 04/11 : jusqu'à 16 fleurs
    // de trois groupes, de face et des côtés, impossible de toutes les avoir).
    { bar: 57, form: 'vee', kind: 'bud', n: 5, h: 5, meet: 6 },
    { bar: 58, beat: 3, form: 'rows', n: 4, fire: [4], every: 2, meet: 8 },
    { bar: 59, beat: 3, form: 'snake', kind: 'dandelion', n: 5, from: 'left', meet: 6 },
    { bar: 61, form: 'line', kind: 'bud', n: 3, hull: 2, fire: [5], every: 2, h: 6, meet: 7 },
    { bar: 62, beat: 3, form: 'line', kind: 'flytrap', n: 3, meet: 6 },
    { bar: 63, beat: 3, form: 'ring', kind: 'bud', n: 6, h: 6, meet: 6 },
    { bar: 65, form: 'snake', kind: 'dandelion', n: 5, from: 'right', meet: 6 },
    { bar: 66, beat: 3, form: 'vee', kind: 'bud', n: 3, hull: 2, fire: [5], meet: 7 },
    { bar: 67, beat: 3, form: 'pair', kind: 'flytrap', meet: 5 },
    { bar: 69, form: 'clear' },
    // H — devant le bouton (m.69-72) : rien
    // I — le lever du soleil : les couronnes de la fleur géante (fleur.js), des renforts entre deux,
    // qui arrivent du côté de la fleur : la caméra la regarde, la route sort du cadre. Rien en vie
    // pendant ses anneaux (m.79.1-81.2, m.83.1-85.2) : chaque groupe est passé avant.
    { bar: 75, form: 'pair', kind: 'bud', h: 6, from: 'left', meet: 6 },
    { bar: 76, beat: 3, form: 'snake', kind: 'dandelion', n: 5, from: 'left', meet: 6 },
    { bar: 81, beat: 3, form: 'line', kind: 'bud', n: 3, h: 6, from: 'left', meet: 5 },
    // I′ — le pistil (m.85-96) : pas de renforts, on finit le combat
    // J — pluie de pétales : du pollen partout, une dernière salve pour la chaîne
    { bar: 97, form: 'ring', kind: 'pollen', n: 8 },
    { bar: 99, form: 'snake', kind: 'pollen', n: 8 },
    { bar: 101, form: 'ring', kind: 'pollen', n: 8, h: 7 },
    { bar: 102, form: 'zigzag', kind: 'pollen', n: 8, stagger: 0.5 },
  ],

  // La fleur géante (rail/fleur.js), plantée au centre du cercle du rail (forestSite).
  fleur: [
    { bar: 53 },                                                           // fermée, sur le soleil couchant, au bout de la vallée
    { bar: 73, phase: 'crowns', fire: 4 },                                 // elle s'ouvre sur le drop final ; le rail en fait le tour
    { bar: 85, phase: 'pistil', fire: 4 },                                 // la spirale se resserre au-dessus de la corolle
    // Anneaux (retour du 04/11, sur le modèle de l'attaque du Cœur de la station) : rangées pointillées,
    // chacune la liste de ses trous (-2 à 2, de gauche à droite). La 1re croise la sonde 4 temps après le
    // repère, les suivantes tous les 2 temps ; un trou ne se déplace pas de plus de 2 tirets d'une rangée à
    // l'autre. Rien à abattre pendant : les renforts (foes) doivent être passés avant le repère.
    { bar: 79, rings: [[-2, 1], [0], [2, -1]] },                           // couronnes
    { bar: 83, rings: [[1], [-1, 2], [-2]] },
    // Pas d'anneaux pendant le pistil (retour du 04/11) : abattu avant le repère `explode`, la fleur
    // explosait et on restait sous tension jusqu'à la fin.
    { bar: 97, explode: true },                                            // pluie de pétales
  ],

  // Caméra (rail/camera.js). La fleur est à gauche du rail (yaw 90 : la caméra à droite, tournée vers elle).
  camera: [
    { bar: 1, pose: 'behind', from: 'wide', dur: 32, ease: 'out' },        // descend dans la forêt qui pousse
    { bar: 9, pose: 'low', pitch: 4, dist: 6.5, lookUp: 2.5, dur: 16 },    // au ras du sol, le regard levé
    { bar: 21, pose: 'orbit', dist: 14, pitch: 14, yaw: 360, spin: true, dur: 14 },   // suspension, sans ennemis : un tour sur soi-même, puis le rideau du drop
    { bar: 25, pose: 'behind', dur: 0 },                                   // drop 1 : coupe, le bal s'ouvre
    { bar: 33, pose: 'high', dur: 8 },                                     // le bal vu d'en haut
    { bar: 41, pose: 'orbit', dist: 30, pitch: 30, yaw: 360, spin: true, dur: 32 },   // clairière : grue qui tourne
    { bar: 49, pose: 'low', dur: 4 },                                      // entre les mâchoires
    { bar: 53, pose: 'behind', pitch: 4, lookUp: 8, dist: 12, fov: -26, dur: 8 },     // longue focale sur la fleur
    { bar: 57, pose: 'top', dur: 4 },                                      // nuit
    { bar: 61, pose: 'behind', dur: 4 },
    { bar: 65, pose: 'high', dur: 4 },
    { bar: 69, pose: 'side', yaw: 60, pitch: -10, dist: 12, look: 30, lookUp: 34, fov: -4, dur: 8 },   // au pied : contre-plongée vers elle
    // Le combat : un plan par phrase de 4 mesures, la fleur toujours dans le champ.
    { bar: 73, pose: 'side', yaw: 90, pitch: -4, dist: 24, look: 40, lookUp: 40, fov: 6, dur: 0 },   // drop final : face à la fleur
    { bar: 77, pose: 'side', yaw: 40, pitch: 6, dist: 14, look: 45, lookUp: 30, roll: -12, dur: 6 }, // trois quarts arrière, penchée dans le virage
    { bar: 81, pose: 'side', yaw: 90, pitch: -20, dist: 9, look: 50, lookUp: 60, fov: 10, dur: 4 },  // au plus près de la tige : contre-plongée
    { bar: 83, pose: 'side', yaw: 120, pitch: 24, dist: 20, look: 40, lookUp: 20, dur: 6 },          // trois quarts avant, en surplomb
    { bar: 85, pose: 'side', yaw: 90, pitch: -6, dist: 16, look: 50, lookUp: 45, dur: 0 },           // coupe : sous le pistil, qui tourne
    { bar: 89, pose: 'side', yaw: 65, pitch: 15, dist: 20, look: 50, lookUp: 10, roll: -10, dur: 8 }, // on monte à sa hauteur
    { bar: 93, pose: 'side', yaw: 90, pitch: 55, dist: 30, look: 45, lookUp: -30, dur: 6 },          // au-dessus : plongée sur le pistil
    { bar: 97, pose: 'orbit', dist: 18, pitch: 22, yaw: 360, spin: true, dur: 16 },                  // l'explosion
    { bar: 101, pose: 'high', pitch: 30, fov: 8, dur: 4 },                 // la descente vers la prairie
    { bar: 105, pose: 'wide', dur: 24 },
  ],

  // Décor (rail/decor.js) : la journée (day : fraction du cycle de sky.js), les palettes
  // (portée du brouillard, lumière du circuit, couleurs des boutons), les décors géants
  // (setpieces.js : set, grow, near, shrink). Un jeu sans near n'apparaît qu'au bout du brouillard
  // (160 m plus loin) : ses repères sont avancés pour que les lieux tombent aux distances du tracé.
  decor: [
    { bar: 1, palette: 'aube', day: 0.97, dur: 0, grow: true,                                          // la forêt pousse
      set: ['verge', 'vergef', 'jplants', 'jbanana', 'jtrunks', 'jcrowns', 'jbuds', 'flies'] },
    { bar: 9, day: 1.02, dur: 32 },
    { bar: 17, palette: 'aurore', day: 1.06, dur: 28 },
    { bar: 21, grow: true, set: ['verge', 'vergef', 'jplants', 'jbanana', 'jtrunks', 'jcrowns', 'jbuds', 'flies', 'curtainL', 'curtainR'] },   // le rideau de feuilles du drop, au bout du jeu
    { bar: 25, palette: 'matin', day: 1.28, dur: 2, near: true,                                        // drop 1 : le bal s'ouvre
      set: ['verge', 'vergef', 'jplants', 'jbanana', 'jtrunks', 'jcrowns', 'bstems', 'bpetals', 'bhearts'] },
    { bar: 27, set: ['verge', 'vergef', 'jplants', 'jtrunks', 'jcrowns', 'bstems', 'bpetals', 'bhearts', 'boughs', 'foliage'] },   // tunnel, m.29-32
    { bar: 31, set: ['verge', 'vergef', 'jplants', 'jbanana', 'jtrunks', 'jcrowns', 'bstems', 'bpetals', 'bhearts'] },
    { bar: 33, day: 1.42, dur: 32 },
    { bar: 39, set: ['verge', 'vergef', 'meadow', 'gstems', 'gpetals', 'ghearts', 'etrunks', 'ecrowns'] },   // la clairière, la forêt en lisière
    { bar: 41, palette: 'clairiere', day: 1.62, dur: 8 },                  // lumière dorée
    { bar: 46, beat: 3, set: ['verge', 'vergef', 'meadow', 'hstems', 'htop', 'hbot', 'varch', 'varchf', 'jtrunks', 'jcrowns', 'etrunks', 'ecrowns'] },   // l'allée des dionées sous ses arches, la forêt derrière
    { bar: 49, palette: 'matin', day: 1.68, dur: 8 },                      // fin d'après-midi
    { bar: 51, set: ['verge', 'vergef', 'meadow'] },                                            // la crête
    { bar: 53, palette: 'soir', day: 1.80, dur: 16, set: ['verge', 'vergef', 'meadow', 'ntrees', 'nplants', 'flies'] },   // la vallée au couchant, puis la forêt de nuit
    { bar: 57, palette: 'nuit', day: 1.90, dur: 4 },                       // nuit noire, lucioles
    { bar: 68, beat: 3, set: null },                                       // au pied de la fleur, le rail quitte le sol
    { bar: 69, day: 1.97, dur: 16 },                                       // première lueur
    { bar: 73, palette: 'rose', day: 2.12, dur: 2, near: true, set: 'drift' },   // le soleil se lève en deux temps, brouillard rose, pétales en suspens
    { bar: 75, day: 2.30, dur: 16 },
    { bar: 97, palette: 'matin', day: 2.42, dur: 8, near: true, set: 'fpetals' },                   // pluie de pétales
    { bar: 103, set: ['fpetals', 'verge', 'vergef', 'jplants', 'jbanana', 'jtrunks', 'jcrowns', 'gstems', 'gpetals', 'ghearts'] },   // la jungle, en bas de la descente
    { bar: 105, palette: 'brume', day: 2.5, dur: 16, shrink: true, set: ['verge', 'vergef', 'jplants', 'jbanana', 'jtrunks', 'jcrowns', 'gstems', 'gpetals', 'ghearts'] },   // la forêt rentre sous terre
  ],

  // Drops : secousse et voile (rail/index.js) ; la danse de la sonde monte jusqu'au premier.
  // waveIntensity : l'ancienne course (runner, drones), recalée sur cette structure.
  cues: [
    { bar: 25,  type: 'impact', shake: 1.0 },
    { bar: 73,  type: 'impact', shake: 1.3 },
    { bar: 25,  type: 'waveIntensity', level: 0 },
    { bar: 41,  type: 'waveIntensity', level: 1 },
    { bar: 57,  type: 'waveIntensity', level: 2 },
    { bar: 69,  type: 'waveIntensity', level: -1 },
    { bar: 73,  type: 'waveIntensity', level: 3 },
    { bar: 105, type: 'waveIntensity', level: -1 },
  ],
};
