export const track = {
  file: '/audio/ocean-circuit.mp3',

  // Nouveau morceau du 06/11, pour le rail. 135 BPM, 1er temps à 0.047 s, qui est un temps
  // fort (librosa : kick calé sur la grille, changements de section sur les 1ers temps).
  // Mesure = 16/9 s : la mesure n commence à 0.047 + 1.77778(n-1). Ré mineur (ré, la, sol),
  // break sur la dominante. 100 mesures, 177.79 s. 5 décimales obligatoires, cf space-circuit.js.
  bpmBeats: [0.04700, 0.49144, 0.93589, 1.38033],

  // Structure (analyse du 06/11) :
  //   m.1    0:00  intro : kick par touches, charlestons, basse
  //   m.13   0:21  montée vers le drop
  //   m.17   0:28  drop 1 : kick plein ; un lead s'ajoute m.25
  //   m.29   0:50  break court (4 mesures) : sans kick, lead seul sur do♯
  //   m.33   0:57  thème principal, plein, avec les aigus ; variation m.41-44
  //   m.57   1:40  break (8 mesures) sur la dominante : kick par touches, aigus pleins
  //   m.65   1:54  drop 2, thème à lui
  //   m.81   2:22  retour du thème principal
  //   m.85   2:29  les charlestons sortent, le kick reste
  //   m.89   2:36  outro sur la matière de l'intro, kick par touches
  //   m.97   2:51  la queue s'éteint (fin du fichier : 177.79)
  //
  // Tracé et chorégraphie d'après la planche validée le 06/11 (v3) : https://claude.ai/artifact/8JvzHmQdfTHjVV7kMwf51m
  // — une plongée jusqu'à la fosse, la Méduse de Haeckel en boss (rail/meduse.js), un bestiaire marin (rail/fauna.js),
  // la profondeur en guise de palettes. On finit sous
  // l'eau, juste sous la surface. L'intro (m.1-16) refaite le 07/11 d'après la planche « Les lanternes »
  // (https://claude.ai/artifact/DvvisiNDfJFZ6cqm4b9wYc) : dans le noir, des méduses qui s'allument sur les coups
  // graves, à la place de la mer d'estampe et de la vague ; plus de baleine. Le drop 1 (m.17-32) refait le 07/11
  // d'après la planche « Les vestiges » (https://claude.ai/artifact/8CUSJ2R4i2ZaDR2iVxcgEa) : des ruines dans le noir,
  // révélées au sonar (rail/ruins.js), à la place du récif, qui passe sur le thème principal (m.33), et de la ville
  // engloutie ; le 08/11, la Méduse y poursuit la sonde à la place des ennemis (planche « La poursuite »,
  // https://claude.ai/artifact/GtTrZGhAiPXc9eSrxqdM42 : on esquive ses tirs, caméra à reculons), et le récif devient un défouloir (planche « Le défouloir »,
  // https://claude.ai/artifact/3dXb8JANecjDWjSD8HphyN : bancs de sardines que la caméra suit, coraux pâles qui
  // s'allument sous les poissons abattus, rail/reef.js) ; la zone crépusculaire laisse la place au tombant (planche « La migration »,
  // https://claude.ai/artifact/EipZsJWaXM3ib3wnNSJJDr : on descend le long de la falaise, la faune des profondeurs monte sur
  // la sonde, rail/migration.js), et la chute s'allonge jusqu'à m.63 en accélérant. Tracé : rail/oceanRoute.js, dont les longueurs sont tirées de railSpeed : changer la vitesse garde
  // les lieux calés sur les mesures.
  //
  // Vitesse du rail, en u/s par mesure : freine vers la porte, pique dans la chute, puis presque l'arrêt au fond de la fosse
  // (retour du 09/11 : un contraste dramatique avant le combat) : on reste suspendu deux mesures face à elle, jusqu'au drop,
// qui relance le rail d'un coup avec l'onde de la Méduse (retour du 09/11 : « manque d'intensité dramatique »).
  railSpeed: [
    { bar: 1, v: 34 }, { bar: 9, v: 38 }, { bar: 16.9, v: 42 },                                       // les lanternes
    { bar: 17, v: 46 }, { bar: 18, v: 38 }, { bar: 28.9, v: 40 },                                     // la nef, la grande salle
    { bar: 29.2, v: 22 }, { bar: 32.9, v: 22 },                                                       // vers la porte
    { bar: 33, v: 32 }, { bar: 44.9, v: 32 }, { bar: 45, v: 30 }, { bar: 56.9, v: 30 },               // le récif, le tombant
    { bar: 57, v: 34 }, { bar: 57.5, v: 50 }, { bar: 62.75, v: 150 }, { bar: 63.1, v: 4 }, { bar: 64.9, v: 4 },   // la chute, de plus en plus vite ; le freinage, face à elle
    { bar: 65, v: 120 }, { bar: 65.25, v: 90 }, { bar: 66, v: 30 }, { bar: 84.9, v: 32 },             // autour de la Méduse
    { bar: 85, v: 48 }, { bar: 88.9, v: 44 }, { bar: 89, v: 36 }, { bar: 96.9, v: 30 },               // la remontée
    { bar: 97, v: 18 }, { bar: 101, v: 8 },                                                           // sous la surface
  ],

  // Ennemis écrits (rail/foes.js ; kind : l'espèce, rail/fauna.js). meet en temps (8 par défaut).
  // Densité calée sur Forêt après ses corrections : ~3 verrous par mesure, ~5 au plus dur.
  foes: [
    // 1 — les lanternes : peu de cibles, de petites méduses cyan (le banc de sardines de m.7 retiré le 09/11 : trop
    // d'ennemis). Elles prennent tout l'écran (retour du 08/11 : moins répétitif) : tout à gauche, tout à droite, tout
    // en haut, ou en travers. Quelques-unes encore pendant la descente, jusqu'à la façade (retour du 09/11 : la
    // transition vers les vestiges « un peu longue »).
    { bar: 3, form: 'single', lat: -14, h: 3 },
    { bar: 4, form: 'single', lat: 14, h: 9 },
    { bar: 5, form: 'pair', lat: 13, h: 5 },
    { bar: 6, beat: 3, form: 'line', n: 3, h: 11, w: 1.6 },
    { bar: 8, beat: 3, form: 'vee', n: 5, lat: 12, h: 4 },
    { bar: 9, beat: 3, form: 'pair', lat: 15, h: 9 },
    { bar: 10, form: 'line', n: 4, h: 2, w: 2.2 },
    { bar: 11, beat: 3, form: 'zigzag', n: 4, lat: -10, h: 10, meet: 6 },
    { bar: 12, beat: 3, form: 'pair', lat: -15, h: 10 },
    { bar: 13, beat: 3, form: 'line', n: 4, h: 3, w: 2 },
    { bar: 14, beat: 3, form: 'vee', n: 5, lat: 11, h: 8, meet: 6 },
    { bar: 15, form: 'zigzag', n: 4, lat: -9, h: 5, meet: 6 },
    // 2 — les vestiges (m.17-28) : rien à abattre, la Méduse poursuit la sonde (liste `meduse`, la poursuite)
    // 3 — la porte (m.29-32) : rien, la lumière
    // 4 — le récif (m.33-44) : les bancs de sardines (liste `shoals`)
    // 5 — le tombant (m.45-56) : la migration (liste `migration`)
    { bar: 57, form: 'clear' },
    // 6 — la fosse (m.57-64) : rien, la chute puis la lueur (m.63)
    // 7 — la Méduse (rail/meduse.js) : ses lobes, ses éphyrules, son cœur ; pas d'autres ennemis
    // 8 — la remontée, après l'explosion (m.89) : du plancton, une dernière salve pour la chaîne, puis plus rien sous la surface
    { bar: 90, form: 'ring', kind: 'plankton', n: 8, h: 7 },
    { bar: 92, form: 'zigzag', kind: 'plankton', n: 8, stagger: 0.5 },
    { bar: 94, form: 'ring', kind: 'plankton', n: 8 },
  ],

  // Coups graves de l'intro (relevés dans le mp3 le 07/11) : le motif 3+3+2 de la 2e moitié de chaque mesure
  // (temps 3, 3¾, 4½), de m.2 à m.16, plus des levées. Les méduses de l'intro s'allument dessus (oceanRoute.js,
  // les lanternes) ; dans le couloir, l'onde part à gauche sur le 3, à droite sur le 3¾, des deux côtés sinon.
  lanterns: [
    ...Array.from({ length: 15 }, (_, i) => [3, 3.75, 4.5].map(beat => ({ bar: i + 2, beat }))).flat(),
    { bar: 2, beat: 2.5 }, { bar: 6, beat: 2.5 }, { bar: 8, beat: 1 }, { bar: 9, beat: 1 },
    { bar: 10, beat: 2.5 }, { bar: 14, beat: 2.5 }, { bar: 16, beat: 1 },
  ],

  // Sonars des vestiges (rail/ruins.js) : au drop, le grave joue sur le 1, le 2, le 3 et le 4½ (le motif de l'intro,
  // devenu plein) ; un sonar sur chaque 1, deux par mesure (le 1 et le 3) quand le lead entre. Au break, le buildup (retour
  // du 09/11 : ce moment vide demandait un retour visuel) : les sonars se resserrent, deux, quatre, huit puis seize par
  // mesure, et la lumière de la porte bat avec eux (ruins.js) jusqu'à la coupe sur le récif. La porte est fermée (retour
  // du 09/11 : les anneaux du buildup, « trop basiques ») : chaque sonar file vers elle en allumant les colonnes et
  // l'allume un peu plus ; rayons sur la dernière mesure, elle vole en éclats sur le kick de m.33.
  sonar: [
    ...Array.from({ length: 8 }, (_, i) => ({ bar: i + 17 })),
    ...Array.from({ length: 4 }, (_, i) => [1, 3].map(beat => ({ bar: i + 25, beat }))).flat(),
    ...[[29, 2], [30, 4], [31, 8], [32, 16]].flatMap(([bar, n]) => Array.from({ length: n }, (_, k) => ({ bar, beat: 1 + k * 4 / n }))),
  ],

  // Projecteurs du récif (rail/reef.js, retour du 09/11 : les rais de lumière « presque déjà des lumières de scène ») :
  // les stabs, sur le motif des lanternes de l'intro (3, 3¾, 4½), qui continue dans les graves du thème (relevé le 10/11) ;
  // tous les faisceaux ensemble.
  stage: Array.from({ length: 10 }, (_, i) => [3, 3.75, 4.5].map(beat => ({ bar: i + 33, beat }))).flat(),

  // Bancs de sardines du récif (rail/reef.js) : un par mesure, de droite, de gauche ou d'en haut, parfois sur le « et » ;
  // la caméra se tourne vers chacun. Sur la variation (m.41-44), une grosse boule arrive de face et passe au-dessus de nous.
  shoals: [
    { bar: 34, path: 'right', n: 16, R: 4.7 },
    { bar: 35, path: 'left', n: 16, R: 4.7 },
    { bar: 36, path: 'top', n: 20, R: 5.4 },
    { bar: 37, path: 'right', n: 20, R: 5.4 },
    { bar: 37, beat: 4, path: 'left', n: 16, R: 4.7 },
    { bar: 38, beat: 3, path: 'topL', n: 24, R: 6 },
    { bar: 39, beat: 3, path: 'right', n: 20, R: 5.4 },
    { bar: 40, beat: 2, path: 'left', n: 20, R: 5.4 },
    { bar: 44, beat: 4, path: 'giant', n: 80, R: 15, enter: [40, 2.6] },
  ],

  // Le tombant (rail/migration.js, planche « La migration » du 08/11) : la faune des profondeurs monte vers la surface,
  // la sonde descend le long de la falaise à contre-courant. Chaque groupe au moment où il croise la hauteur de la
  // sonde ; ce qui passe sur elle la touche. lat : côté, a : devant (vue vers le bas : gauche/droite, haut/bas de l'écran).
  // Pas de lignes ni de V (retour du 08/11 : « trop bizarre, plutôt chaotique ») : des groupes en désordre, dont un
  // poisson (center) monte droit sur la sonde. Le bord : les premiers, épars ; la colonne, de plus en plus dense ; le
  // siphonophore géant dans le vide. Ce qu'on esquive vient de la Méduse, au fond (liste `meduse`).
  // Larges (lat jusqu'à ±36, a de -18 à 42) : vues d'en haut, elles se tassaient au centre de l'écran (mesuré le 08/11).
  migration: [
    // L'avant-goût, à la fin de l'intro (retour du 09/11) : deux baudroies, pour apprendre leur règle avant le tombant.
    { bar: 14, kind: 'angler', form: 'hunt', lat: -14, a: 14 },
    { bar: 15, kind: 'angler', form: 'hunt', lat: 14, a: 16 },
    // Le tombant.
    { bar: 46, kind: 'lantern', form: 'scatter', n: 1, lat: -32, a: 4, W: 0, A: 0 },
    { bar: 46, beat: 3, kind: 'lantern', form: 'scatter', n: 1, lat: 30, a: 30, W: 0, A: 0 },
    { bar: 47, kind: 'lantern', form: 'scatter', n: 7, a: 4, W: 34, A: 22, center: true },
    { bar: 47, beat: 3, kind: 'krill', form: 'cloud', n: 14, lat: -30, a: 32, R: 5 },
    { bar: 48, kind: 'krill', form: 'cloud', n: 14, lat: 32, a: -14, R: 5 },
    { bar: 48, beat: 3, kind: 'salp', form: 'chain', n: 6, lat: 6, a: 38 },
    { bar: 49, kind: 'krill', form: 'cloud', n: 18, lat: -28, a: 14, R: 5.5 },
    { bar: 49, beat: 3, kind: 'salp', form: 'chain', n: 7, lat: 30, a: 28 },
    { bar: 50, kind: 'lantern', form: 'scatter', n: 8, a: 4, W: 36, A: 24, center: true },
    { bar: 50, beat: 3, kind: 'krill', form: 'cloud', n: 18, lat: 32, a: 40, R: 5.5 },
    { bar: 51, kind: 'salp', form: 'chain', n: 8, lat: -32, a: -12 },
    { bar: 51, beat: 3, kind: 'krill', form: 'cloud', n: 22, lat: -6, a: 42, R: 6 },
    { bar: 52, kind: 'lantern', form: 'scatter', n: 8, a: 6, W: 36, A: 24, center: true },
    { bar: 52, beat: 3, kind: 'krill', form: 'cloud', n: 18, lat: -34, a: 34, R: 5.5 },
    // Les baudroies chasseuses (retour du 08/11, piste 1 retenue) : un leurre blanc qui fonce sur la sonde depuis le fond,
    // deux coups pour l'abattre ; ratée, on peut encore l'éviter d'un écart tardif (elle ne corrige plus sa visée à la fin).
    ...[[48, 1, -24, 20], [49, 3, 26, 10], [51, 1, -10, 34], [52, 3, 30, 24], [53, 3, -30, 16], [54, 3, 18, 36], [55, 2, -20, 30], [56, 2, 28, 12]]
      .map(([bar, beat, lat, a]) => ({ bar, beat, kind: 'angler', form: 'hunt', lat, a })),
    { bar: 53, beat: 2, kind: 'krill', form: 'cloud', n: 18, lat: 34, a: 26, R: 5.5 },
    { bar: 54, beat: 2, kind: 'salp', form: 'chain', n: 8, lat: -32, a: -6 },
    { bar: 55, kind: 'krill', form: 'cloud', n: 18, lat: -30, a: 40, R: 5.5 },
    { bar: 55, beat: 3, kind: 'lantern', form: 'scatter', n: 7, a: 32, W: 34, A: 12 },
    { bar: 55, beat: 3, kind: 'siph' },
    { bar: 56, kind: 'krill', form: 'cloud', n: 20, lat: 32, a: -12, R: 6 },
  ],

  // La Méduse (rail/meduse.js) : la poursuite dans la nef, puis le combat au fond de la fosse.
  meduse: [
    // La poursuite (planche du 08/11) : au drop, elle entre derrière la sonde par la façade et la suit dans la nef ;
    // elle grandit quand le lead entre, décroche au break, reste derrière la porte. Ses tirs (deux temps de vol), une
    // boule à la fois, chacune vers un point au hasard de la zone de la sonde, de plus en plus serrés (retour du 08/11 : la cadence monte plutôt que plusieurs boules ensemble) :
    // sur le 1 et le 3, sur chaque temps, sur le motif grave du drop (1, 2, 2½, 3, 4½), sur chaque demi-temps, en triolets
    // (retour du 08/11 : « un peu facile », la cadence monte plus vite).
    { bar: 17, beat: 2.2, chase: 'in' }, { bar: 25, chase: 'grow' }, { bar: 29, beat: 1.8, chase: 'off' }, { bar: 33, beat: 1.8, chase: 'out' },
    ...[[19, [1, 3]], [20, [1, 3]], [21, [1, 2, 3, 4]], [22, [1, 2, 3, 4]],
        [23, [1, 2, 2.5, 3, 4.5]], [24, [1, 2, 2.5, 3, 4.5]],
        [25, [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5]], [26, [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5]],
        ...[27, 28].map(bar => [bar, Array.from({ length: 12 }, (_, k) => 1 + k / 3)])]
      .flatMap(([bar, beats]) => beats.map(beat => ({ bar, beat, shot: true }))),
    // Le combat (planche « Dans le noir » du 09/11, https://claude.ai/artifact/BFgUDmucmRXvnfXH47wgwM) : dans le noir, elle
    // tourne autour de la sonde ; allumée deux mesures (deux lobes à abattre), éteinte deux mesures (elle change de côté
    // en tirant, on esquive), cinq fois, puis le cœur, sans tirs, quand les charlestons sortent ; elle éclate quand le
    // kick plein s'arrête (m.89, retour du 09/11 : le boss « devrait durer un peu plus longtemps »). La remontée commence
    // à m.85 : le cœur se joue en montant vers la lumière, elle nous suit.
    // Il commence dès le tombant (retour du 09/11 : « vraiment court comme combat ») : tout au fond, sous la sonde, dans
    // l'axe de la caméra qui regarde vers le bas, elle tire vers elle à la place des Atolla ; les baudroies restent.
    { bar: 47 },                                                           // une lueur au fond du noir, qui grandit
    // Où elle est : [angle (0 = devant, 90 = à gauche, 180 = derrière), hauteur, distance, cadrage]. Loin presque tout le
    // temps, géante (retour de la planche : « très cinématographique », comme la fleur) ; au fond de la fosse, elle ne
    // s'approche qu'une fois, en passant au-dessus de la sonde (m.80).
    { bar: 47, at: [0, -260, 160, 0] }, { bar: 49, at: [0, -100, 120, 0] },         // elle monte du fond, devant et sous la sonde :
    { bar: 53, at: [0, -120, 100, 0] }, { bar: 57, at: [0, -120, 100, 0] },         // au-dessus d'elle à l'écran, pas cachée derrière
    { bar: 59, at: [0, -140, 40, 0] }, { bar: 61, at: [0, -108, 150, 0] },          // la chute, vers elle
    { bar: 63, at: [0, 10, 280, 0] }, { bar: 65, at: [0, 22, 130, 0] },             // le freinage : suspendus face à elle, elle approche
    { bar: 63, follow: true, inhale: true },                               // la caméra la suit (rail/meduse.js, medusePose) ; elle inspire
    { bar: 64, count: true },                                              // la relance : ses lobes s'allument sur les temps
    { bar: 67, at: [-10, 24, 125, 8] }, { bar: 69, at: [80, 42, 150, -8] },          // allumée devant ; éteinte, elle monte au loin à gauche
    { bar: 71, at: [92, 44, 145, -8] }, { bar: 73, at: [180, 16, 105, 9] },          // allumée en haut à gauche ; éteinte, elle passe derrière
    { bar: 75, at: [190, 14, 100, 9] }, { bar: 77, at: [280, 30, 140, -9] },         // allumée derrière ; éteinte, elle passe à droite
    { bar: 79, at: [290, 32, 135, -9] }, { bar: 80, at: [330, 40, 60, 0] },          // allumée à droite ; éteinte, elle passe sur nous…
    { bar: 81, at: [380, 26, 125, 9] }, { bar: 83, at: [384, 24, 118, 9] },          // …allumée devant, en haut à gauche ;
    { bar: 84, at: [372, -34, 170, 0] },                                             // éteinte, elle plonge au loin devant, en tirant
    { bar: 85, at: [360, -12, 80, 0] }, { bar: 89, at: [368, -17, 48, 0] },          // et revient devant, en dessous, pour le cœur
    { bar: 65, phase: 'lit', wave: true }, { bar: 67, phase: 'dark' }, { bar: 69, phase: 'lit' }, { bar: 71, phase: 'dark' },   // m.65 : elle expire, l'onde allume la fosse
    { bar: 73, phase: 'lit' }, { bar: 75, phase: 'dark' }, { bar: 77, phase: 'lit' }, { bar: 79, phase: 'dark' },
    { bar: 81, phase: 'lit' }, { bar: 83, phase: 'dark' }, { bar: 85, phase: 'heart' },
    // Ses tirs, en temps depuis le premier de la liste : au tombant, une boule à la fois, de plus en plus serrées ;
    // éteinte au fond (deux mesures), des salves (n) : 4 et 6 salves de deux, 9 de trois, puis 12 de trois et deux
    // (retour du 09/11 : « un peu trop facile », plus de boules en même temps), les deux dernières fois un peu plus
    // lentes (slow : temps de vol multiplié ; retour du 09/11 : « un peu difficiles à esquiver »). Ceux qui arriveraient
    // après la phase ne partent pas (de loin, une boule met jusqu'à trois temps).
    ...[[49, [0]], [50, [0]], [51, [0, 2]], [52, [0, 2]], [53, [0, 1, 2, 3, 4, 5, 6, 7]],
        [55, [0, 1, 1.5, 2, 3, 3.5, 4, 5, 5.5, 6, 7, 7.5]]]
      .flatMap(([bar, beats]) => beats.map(b => ({ bar, beat: 1 + b, shot: true }))),
    ...[[67, [0, 1.5, 3, 4.5], 2], [71, [0, 1, 2, 3, 4, 5], 2], [75, [0, 1, 2, 2.5, 3, 3.5, 4, 4.5, 5], 3],
        [79, [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5], 3], [83, [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5], 3]]
      .flatMap(([bar, beats, n]) => beats.map(b => ({ bar, beat: 1 + b, shot: true, n: bar >= 79 && b % 1 ? 2 : n, slow: bar >= 79 ? 1.2 : 1 }))),
    { bar: 89, explode: true },                                            // le kick plein s'arrête : plancton lumineux
  ],

  // Caméra (rail/camera.js). Pendant le combat (m.63-91), la caméra suit la Méduse (rail/meduse.js, medusePose).
  camera: [
    { bar: 1, pose: 'behind', pitch: 8, dist: 8, look: 30, dur: 0 },     // dans le noir, au ras de la sonde
    { bar: 5, pose: 'behind', pitch: 14, dist: 10, dur: 16 },             // les méduses se rangent
    { bar: 9, pose: 'high', pitch: 20, dist: 14, look: 36, dur: 8 },       // le couloir, et l'onde qui file devant
    { bar: 13, pose: 'behind', pitch: 30, dist: 13, look: 30, lookUp: -6, dur: 8 },   // la descente vers la façade
    // Les vestiges : la caméra se retourne, et toute la nef se fait à reculons, face à la Méduse qui poursuit la sonde ;
    // une pose par phrase du drop. Au break elle décroche, la caméra repasse devant pour la porte.
    // Le demi-tour commence doucement dès que la façade sort du noir et s'achève après le drop, d'un seul mouvement
    // (retour du 08/11 : plus naturel qu'un retournement d'un coup au drop) : 'in' puis 'out', sans arrêt entre les deux.
    // Vitesses égales à la jointure (110° en 10 temps 'in', 70° en 6,5 temps 'out').
    { bar: 15, pose: 'side', yaw: 110, pitch: 12, dist: 9.5, look: 6, lookUp: -2, dur: 10, ease: 'in' },     // la façade approche, elle tourne…
    { bar: 17, beat: 3, pose: 'rear', pitch: 16, dist: 9.5, look: 30, lookUp: 3, dur: 6.5, ease: 'out' },     // …et finit face à la Méduse, entrée par la façade
    { bar: 20, beat: 4, pose: 'rear', yaw: 165, pitch: 6, dist: 9, look: 30, lookUp: 5, roll: 5, dur: 3 },   // au ras du sol, penché
    { bar: 24, beat: 3, pose: 'rear', pitch: 30, dist: 13, look: 30, lookUp: 3, dur: 3 },              // la grande salle : elle grandit, on monte
    { bar: 26, beat: 3, pose: 'rear', yaw: 192, pitch: 26, dist: 12, look: 30, roll: -4, dur: 5 },
    { bar: 28, beat: 3, pose: 'rear', pitch: 16, dist: 10, look: 30, lookUp: 3, dur: 4 },              // le break : elle décroche
    { bar: 30, beat: 3, pose: 'side', yaw: 90, pitch: 10, dist: 11, look: 8, dur: 2 },                // la caméra repasse devant…
    { bar: 31, pose: 'behind', pitch: 8, dist: 10, look: 40, lookUp: 2, dur: 3 },                      // …face à la porte qui s'allume
    { bar: 33, pose: 'behind', pitch: 34, dist: 12, look: 20, dur: 0 },    // le récif s'allume, sur la coupe
    { bar: 34, pose: 'behind', dur: 6 },                                   // elle suit les bancs du récif (rail/reef.js, reefSteer)
    { bar: 41, pose: 'behind', pitch: 2, dist: 9, look: 24, dur: 4 },      // la grosse boule : on la suit jusqu'au-dessus de nous
    { bar: 45, pose: 'behind', pitch: 56, dist: 15, look: 20, lookUp: -30, dur: 7 },   // le tombant : elle bascule vers le fond, d'où tout monte
    { bar: 49, pose: 'behind', pitch: 62, dist: 16, look: 16, lookUp: -34, dur: 8 },
    { bar: 57, pose: 'top', pitch: 78, dist: 30, shift: 10, dur: 3 },      // la chute, vue d'au-dessus
    { bar: 61, pose: 'behind', pitch: 40, dist: 16, look: 60, lookUp: -40, dur: 6 },   // elle regarde au fond de la fosse : la lueur, devant
    { bar: 89, pose: 'low', pitch: -8, dist: 10, lookUp: 10, dur: 8 },     // après l'explosion, la caméra lâche la Méduse (m.90-91) : vers la lumière
    { bar: 93, pose: 'low', pitch: -12, dist: 9, lookUp: 14, dur: 8 },
    { bar: 97, pose: 'low', pitch: -25, dist: 14, lookUp: 20, dur: 16 },   // la sonde monte vers la fenêtre de surface
  ],

  // Décor (rail/decor.js) : la profondeur (palettes : portée du brouillard, lumière, ciel vu d'en
  // dessous, couleurs des méduses), les décors géants (setpieces.js). Un jeu sans near n'apparaît
  // qu'au bout du brouillard (160 m plus loin) : ses repères sont avancés pour que les lieux tombent
  // aux distances du tracé (les coraux s'arrêtent au bord du tombant).
  decor: [
    { bar: 1, palette: 'lanternes', dur: 0, set: 'snow' },                // le noir : les lanternes (oceanRoute.js)
    { bar: 17, palette: 'ruines', dur: 1 },                                // drop : les vestiges, au sonar (ruins.js)
    { bar: 29, palette: 'porte', dur: 14 },                                // le break : la lumière de la porte
    { bar: 33, palette: 'lagon', dur: 1, near: true,                        // thème principal : on passe la porte, le récif en plein jour
      set: ['reefrock', 'fishes', 'bubbles'] },                            // les coraux et les projecteurs : rail/reef.js
    { bar: 43, set: ['rays', 'snow', 'bubbles'] },                         // le bord du récif, le grand bleu : les projecteurs s'éteignent, les rais du soleil
    { bar: 45, palette: 'crepuscule', dur: 40, set: [] },                  // le tombant : la lumière s'éteint ; la falaise et la migration (migration.js)
    { bar: 57, palette: 'fosse', dur: 8 },                                 // la chute, le long de la falaise
    { bar: 61, palette: 'lueur', dur: 12 },                                // l'eau s'ouvre sur la lueur de la Méduse
    { bar: 63, palette: 'meduse', dur: 8, set: ['snow', 'glowp'] },      // le noir de la fosse ; son fond : rail/fosse.js
    { bar: 89, palette: 'remontee', dur: 8, near: true, set: ['glowp', 'bubbles', 'snow'] },    // le plancton de l'explosion
    { bar: 91, palette: 'clair', dur: 20, set: ['bubbles', 'rays', 'snow'] },
    { bar: 97, palette: 'surface', dur: 16 },
  ],

  // Drops : secousse et voile (rail/index.js) ; la danse de la sonde monte jusqu'au premier.
  cues: [
    { bar: 17, type: 'impact', shake: 1.1 },
    { bar: 33, type: 'impact', shake: 0.6 },
    { bar: 63, type: 'impact', shake: 0.9 },                               // le freinage au fond de la fosse
    { bar: 65, type: 'impact', shake: 1.3 },
  ],
};
