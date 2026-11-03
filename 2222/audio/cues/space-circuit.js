export const track = {
  file: '/audio/space-circuit.mp3',

  // 135 BPM, 1er temps à 0.092 s — analyse du 14/10 (librosa, grille calée sur
  // les attaques graves : écart médian 10 ms, biais < 3 ms sur tout le morceau ;
  // décodage identique à celui de Chrome au sample près). Le 1er temps est un
  // temps fort : mesures de 4 temps, phrases de 8 mesures (14.222 s). Mi mineur.
  // 5 décimales obligatoires : CueManager déduit le tempo de ces 4 valeurs, et
  // arrondies à la ms elles donnaient 135.034 BPM — 50 ms de dérive en fin de
  // morceau, presque toute la fenêtre PARFAIT du relâché.
  bpmBeats: [0.09180, 0.53624, 0.98069, 1.42513],

  // Structure, par phrases de 8 mesures (le kick tourne presque tout du long :
  // pas de grand break, ce sont les couches autour qui changent) :
  //   0.092  A  groove d'intro (kick, basse, hats)
  //  14.314  B  plongée sombre : hats coupés, basse devant — 2 phrases
  //  42.758  C  lead/stabs, riser mes. 31-32, kick coupé mes. 32
  //  56.981  A  retour du groove plein — drop 1
  //  71.203  A
  //  85.425  D  variation basse lourde, hats en retrait
  //  99.647  A
  // 113.870  E  variation lead
  // 128.092  A
  // 142.314  F  grande montée : lead au sommet mes. 85-86, riser, coupure mes. 88
  // 156.536  A  groove plein — drop 2 (final)
  // 170.758  G  dépouillé, médiums coupés
  // 184.981     outro, tout retombe ; le son s'arrête vers 195.6 (fichier : 199.13)
  //
  // Vitesse du rail (minigames/rail/), en u/s par mesure, linéaire entre deux
  // points : elle monte avec le morceau, freine presque à l'arrêt sur les coupures
  // (m.32, m.88), ralentit pendant la vue verticale (m.61-62 : on n'y voit qu'à
  // 70 u devant), saute sur les drops, retombe à l'outro. Plus vite = moins de temps
  // pour verrouiller.
  // Les cues aussi s'écrivent en mesures : { bar, beat?, type } (CueManager, barToTime).
  railSpeed: [
    { bar: 1, v: 32 }, { bar: 9, v: 34 }, { bar: 25, v: 40 },                                            // intro, plongée, montée
    { bar: 31.97, v: 43 }, { bar: 32.22, v: 12 }, { bar: 32.92, v: 12 }, { bar: 33, v: 50 },             // coupure m.32, drop 1
    { bar: 49, v: 50 }, { bar: 60.5, v: 53 }, { bar: 61, v: 28 }, { bar: 62.9, v: 28 }, { bar: 63.4, v: 53.5 },   // D, vue verticale
    { bar: 65, v: 54 }, { bar: 81, v: 54 },                                                              // E, F
    { bar: 87.97, v: 60 }, { bar: 88.22, v: 12 }, { bar: 88.92, v: 12 }, { bar: 89, v: 66 },             // coupure m.88, drop 2
    { bar: 97, v: 62 }, { bar: 105, v: 56 }, { bar: 111.2, v: 40 },                                      // G, outro
  ],

  // Ennemis écrits (minigames/rail/foes.js : formes et paramètres). meet en temps :
  // ceux qui arrivent de gauche, de droite ou de derrière tournent le regard vers eux.
  // un groupe posé m.5 avec meet 8 croise la sonde m.7. form 'clear' : tout ce qui
  // reste explose (les points comptent).
  foes: [
    // A — allumage : trois cibles lentes pour se chauffer, puis un drone par temps
    { bar: 1, form: 'single', lat: -5, h: 6, meet: 16 },
    { bar: 2, form: 'single', lat: 5, h: 5, meet: 16 },
    { bar: 3, form: 'single', h: 7, meet: 14 },
    { bar: 5, form: 'zigzag', n: 12, stagger: 1 },
    // B — plongée : longs serpents à balayer ; deuxième phrase, les premiers tireurs
    { bar: 9,  form: 'snake', n: 6, meet: 12 },
    { bar: 11, form: 'snake', n: 6, meet: 12, lat: 3, h: 6 },
    { bar: 13, form: 'snake', n: 7, meet: 12, from: 'right' },
    { bar: 15, form: 'pair', h: 7, meet: 12 },
    { bar: 17, form: 'snake', n: 7, meet: 12 },
    { bar: 17, form: 'pair', h: 8, meet: 16, fire: [6, 10] },
    { bar: 19, form: 'snake', n: 7, meet: 12, from: 'top' },
    { bar: 21, form: 'line', meet: 10, fire: [4, 7], every: 2 },
    { bar: 22, form: 'snake', n: 6, meet: 10, from: 'left' },
    { bar: 23, form: 'pair', h: 6, meet: 12, fire: [5] },
    // C — riser : des croix qui se dessinent temps par temps ; m.32 le ciel est vide
    { bar: 25, form: 'cross', stagger: 1 },
    { bar: 28, form: 'cross', stagger: 0.5, h: 6 },
    { bar: 29, form: 'vee', n: 4, fire: [3], every: 2 },
    { bar: 30, form: 'pair', h: 9, meet: 6 },
    // A — drop 1 : anneau sur le premier temps, puis des lignes qui passent de côté
    { bar: 33, form: 'ring' },
    { bar: 34, form: 'line', from: 'left', fire: [3], every: 2 },
    { bar: 35, form: 'line', from: 'right', h: 7 },
    { bar: 36, form: 'zigzag', stagger: 0.5, fire: [2], every: 4 },
    { bar: 37, form: 'line', from: 'left', stagger: 0.5 },
    { bar: 38, form: 'line', from: 'right', stagger: 0.5, h: 7 },
    { bar: 39, form: 'vee', fire: [3, 5], every: 3 },
    // A — orbite : de tous les côtés
    { bar: 41, form: 'pair', from: 'left', meet: 6 },
    { bar: 41, beat: 3, form: 'pair', from: 'right', h: 7, meet: 6 },
    { bar: 42, form: 'ring', from: 'top', fire: [4], every: 4 },
    { bar: 44, form: 'snake', from: 'left' },
    { bar: 45, form: 'snake', from: 'back', h: 7 },
    { bar: 46, form: 'cross', from: 'right', fire: [3], every: 3 },
    { bar: 47, form: 'zigzag', stagger: 0.5, from: 'back' },
    // D — l'escorte du Noyau et de ses électrons (liste noyau)
    { bar: 50, form: 'vee', n: 4 },
    { bar: 52, form: 'pair', from: 'left', fire: [4] },
    { bar: 53, form: 'pair', from: 'right', h: 7, fire: [4] },
    { bar: 54, form: 'line', stagger: 0.5 },
    // A — vue de dessus : tourelles en damier sur la piste
    { bar: 57, form: 'grid', n: 8, fire: [5], every: 3 },
    { bar: 59, form: 'grid', n: 8, w: 0.9 },
    { bar: 61, form: 'grid', n: 10, fire: [5], every: 4 },
    { bar: 63, form: 'vee', from: 'top' },
    // E — l'or : formations sans idée nouvelle, la section respire
    { bar: 65, form: 'line', n: 5, w: 1.2, stagger: 0.25 },
    { bar: 66, form: 'snake', h: 7 },
    { bar: 67, form: 'ring', fire: [4], every: 4 },
    { bar: 68, form: 'vee', from: 'left' },
    { bar: 69, form: 'vee', from: 'right', h: 6, fire: [3], every: 3 },
    { bar: 70, form: 'zigzag', stagger: 0.5 },
    { bar: 71, form: 'cross', fire: [3], every: 3 },
    // A — retournement : la meute nous rattrape par derrière en tirant
    { bar: 73, beat: 3, form: 'snake', n: 7, from: 'back', fire: [4], every: 3 },
    { bar: 74, beat: 3, form: 'line', from: 'back', h: 6 },
    { bar: 75, form: 'vee', from: 'back', fire: [3, 5], every: 2 },
    { bar: 76, form: 'ring', from: 'back' },
    { bar: 77, form: 'zigzag', stagger: 0.5, from: 'back', fire: [3], every: 3 },
    { bar: 78, form: 'pair', meet: 6, from: 'back', h: 7, fire: [3] },
    { bar: 79, form: 'vee' },   // de face : la caméra revient
    // F — la porte : la plus dense, tout explose m.87
    { bar: 81, form: 'ring', meet: 6 },
    { bar: 82, form: 'snake', meet: 6, from: 'left', look: false },
    { bar: 83, form: 'vee', meet: 6, fire: [2], every: 3 },
    { bar: 84, form: 'snake', meet: 6, from: 'right', look: false },
    { bar: 85, form: 'cross', meet: 6, from: 'top' },
    { bar: 86, form: 'line', n: 5, w: 1.2, stagger: 0.25 },
    { bar: 87, form: 'clear' },
    // A — drop 2 : l'escorte du Noyau, à découvert (liste noyau)
    { bar: 89, form: 'ring', n: 7 },
    { bar: 91, form: 'pair', from: 'left', meet: 6, fire: [3] },
    { bar: 91, beat: 3, form: 'pair', from: 'right', h: 7, meet: 6, fire: [3] },
    { bar: 93, form: 'cross', fire: [4], every: 3 },
    { bar: 95, form: 'zigzag', stagger: 0.5, meet: 6 },
    // G — cœur nu : quelques serpents autour du Noyau, puis plus rien
    { bar: 98, form: 'snake', n: 5, from: 'left' },
    { bar: 100, form: 'snake', n: 5, from: 'right' },
    { bar: 102, form: 'vee', n: 4 },
    { bar: 105, form: 'clear' },
  ],

  // Le Noyau, seul boss (minigames/rail/noyau.js : poses et phases). dur et fire en temps.
  noyau: [
    { bar: 1, pose: 'pass' },                                       // traverse le ciel, hors d'atteinte
    { bar: 5, pose: 'sky', dur: 16 },                               // va se poster au fond du ciel
    { bar: 49, pose: 'fight', dur: 8, phase: 'armor', fire: 2 },    // D : descend avec ses électrons ; on les abat
    { bar: 56, pose: 'sky', dur: 4 },                               // remonte, entamé
    { bar: 89, pose: 'fight', dur: 4, phase: 'shells', fire: 4 },   // drop 2 : à découvert, ses coques tombent une à une
    { bar: 97, pose: 'orbit', dur: 4, phase: 'heart', fire: 2 },    // G : le cœur nu tourne autour de la piste
    { bar: 105, explode: true },                                    // explose sur le premier temps, abattu ou non
  ],

  // Caméra (minigames/rail/camera.js : poses et réglages). dur en temps.
  camera: [
    // A — allumage : plan large très haut, qui descend se placer derrière la sonde en 8 mesures
    { bar: 1, pose: 'behind', from: 'wide', dur: 32 },
    // B — plongée : plus basse et plus proche
    { bar: 9, pose: 'behind', pitch: 6, dist: 9, dur: 8 },
    // C — riser : remonte, deux vrilles d'affilée (m.31, m.32), recule sur la coupure
    { bar: 25, pose: 'behind', dur: 4 },
    { bar: 31, pose: 'behind', roll: 360, spin: true, dur: 4 },
    { bar: 32, pose: 'behind', roll: 720, spin: true, dist: 20, pitch: 20, dur: 4 },   // deuxième vrille, identique, en reculant
    // drop 1 : claque derrière la sonde, champ ouvert
    { bar: 33, pose: 'behind', fov: 8, dur: 0 },
    { bar: 41, pose: 'behind', dur: 8 },
    // D — le Noyau, carapacé : basse et proche, en contre-plongée
    { bar: 49, pose: 'low', dur: 4 },
    // vue de dessus : plongée haute, verticale m.61-62 seulement
    { bar: 57, pose: 'top', dur: 8 },
    { bar: 61, pose: 'vertical', dur: 4 },
    { bar: 63, pose: 'top', dur: 4 },
    // E — l'or : haute
    { bar: 65, pose: 'high', dur: 8 },
    // retournement : en une mesure ; revient pour la montée
    { bar: 73, pose: 'rear', dur: 4 },
    { bar: 79, pose: 'behind', dur: 8 },
    // F — la porte : face à la route, très basse ; recule sur la coupure m.88
    { bar: 81, pose: 'tunnel', dur: 4 },
    { bar: 88, pose: 'tunnel', dist: 18, pitch: 16, dur: 4, ease: 'out' },
    // drop 2 : le cadre s'ouvre
    { bar: 89, pose: 'behind', fov: 10, dur: 0 },
    { bar: 97, pose: 'behind', dur: 8 },
    // dissolution : s'élève et s'éloigne
    { bar: 105, pose: 'far', dur: 24 },
  ],

  // Palette du décor (minigames/rail/decor.js : PALETTES). dur en temps.
  decor: [
    { bar: 1, palette: 'neon', dur: 0, build: 32 },   // allumage : un tronçon par temps sur 8 mesures
    { bar: 9, palette: 'abyss', dur: 8, set: 'rings' },        // B — plongée : violet sombre, brouillard resserré, anneaux géants
    { bar: 25, palette: 'riser', dur: 4, set: 'cubes' },       // C — riser : cubes en rotation
    { bar: 32, palette: 'blackout', dur: 2, set: null },       // m.32 : tout s'éteint
    { bar: 33, palette: 'neon', dur: 0 },        // drop 1 : tout revient d'un coup
    { bar: 49, palette: 'red', dur: 4, set: 'pylons' },        // D — le Noyau, carapacé : pylônes qui cognent sur le temps
    { bar: 57, palette: 'circuit', dur: 4, set: ['traces', 'pads'] },   // vue de dessus : pistes et pastilles de circuit imprimé
    { bar: 65, palette: 'gold', dur: 4, set: 'gems' },         // E — l'or : gemmes
    { bar: 73, palette: 'neon', dur: 4, set: null },           // retournement
    { bar: 81, palette: 'white', dur: 24, set: 'arches' },     // F — la porte : tunnel d'arches, blanchit jusqu'au sommet
    { bar: 88, palette: 'blackout', dur: 1, set: null },       // coupure
    { bar: 89, palette: 'neon', dur: 0, set: 'rings' },        // drop 2 : les anneaux reviennent
    { bar: 97, palette: 'bare', dur: 8, set: null },           // G — cœur nu
    { bar: 105, palette: 'fade', dur: 24, dissolve: 22 },   // dissolution : le miroir de l'allumage
  ],

  // Chaque 'impact' (drop) secoue la caméra.
  cues: [
    { bar: 33, type: 'impact', shake: 1.2 },   // drop 1
    { bar: 89, type: 'impact', shake: 1.5 },   // drop 2 (final)
  ],
};
