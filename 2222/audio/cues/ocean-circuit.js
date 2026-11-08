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
  // Vitesse du rail, en u/s par mesure : freine vers la porte et au fond de la fosse, pique dans la chute.
  railSpeed: [
    { bar: 1, v: 34 }, { bar: 9, v: 38 }, { bar: 16.9, v: 42 },                                       // les lanternes
    { bar: 17, v: 46 }, { bar: 18, v: 38 }, { bar: 28.9, v: 40 },                                     // la nef, la grande salle
    { bar: 29.2, v: 22 }, { bar: 32.9, v: 22 },                                                       // vers la porte
    { bar: 33, v: 32 }, { bar: 44.9, v: 32 }, { bar: 45, v: 30 }, { bar: 56.9, v: 30 },               // le récif, le tombant
    { bar: 57, v: 34 }, { bar: 57.5, v: 50 }, { bar: 62.75, v: 110 }, { bar: 63.25, v: 20 }, { bar: 64.9, v: 20 },   // la chute, de plus en plus vite ; la lueur
    { bar: 65, v: 30 }, { bar: 84.9, v: 32 },                                                         // autour de la Méduse
    { bar: 85, v: 48 }, { bar: 88.9, v: 44 }, { bar: 89, v: 36 }, { bar: 96.9, v: 30 },               // la remontée
    { bar: 97, v: 18 }, { bar: 101, v: 8 },                                                           // sous la surface
  ],

  // Ennemis écrits (rail/foes.js ; kind : l'espèce, rail/fauna.js). meet en temps (8 par défaut).
  // Densité calée sur Forêt après ses corrections : ~3 verrous par mesure, ~5 au plus dur.
  foes: [
    // 1 — les lanternes : peu de cibles, de petites méduses cyan, un banc ; rien pendant la descente. Elles prennent
    // tout l'écran (retour du 08/11 : moins répétitif) : tout à gauche, tout à droite, tout en haut, ou en travers.
    { bar: 3, form: 'single', lat: -14, h: 3 },
    { bar: 4, form: 'single', lat: 14, h: 9 },
    { bar: 5, form: 'pair', lat: 13, h: 5 },
    { bar: 6, beat: 3, form: 'line', n: 3, h: 11, w: 1.6 },
    { bar: 7, form: 'ring', kind: 'sardine', n: 6, lat: -12, h: 7 },
    { bar: 8, beat: 3, form: 'vee', n: 5, lat: 12, h: 4 },
    { bar: 9, beat: 3, form: 'pair', lat: 15, h: 9 },
    { bar: 10, form: 'line', n: 4, h: 2, w: 2.2 },
    { bar: 11, beat: 3, form: 'zigzag', n: 4, lat: -10, h: 10, meet: 6 },
    // 2 — les vestiges (m.17-28) : rien à abattre, la Méduse poursuit la sonde (liste `meduse`, la poursuite)
    // 3 — la porte (m.29-32) : rien, la lumière
    // 4 — le récif (m.33-44) : les bancs de sardines (liste `shoals`)
    // 5 — le tombant (m.45-56) : la migration (liste `migration`)
    { bar: 57, form: 'clear' },
    // 6 — la fosse (m.57-64) : rien, la chute puis la lueur (m.63)
    // 7 — la Méduse (rail/meduse.js) : des renforts entre ses rideaux de filaments, qui arrivent de son
    // côté (à gauche du rail). Rien en vie pendant les rideaux (m.71.1-73.2, m.75.1-77.2).
    { bar: 66, beat: 3, form: 'pair', kind: 'jelly', h: 6, from: 'left', meet: 6 },
    { bar: 68, form: 'snake', kind: 'sardine', n: 5, from: 'left', meet: 6 },
    { bar: 73, beat: 3, form: 'line', kind: 'angler', n: 3, h: 6, from: 'left', meet: 5 },
    { bar: 79, form: 'pair', kind: 'jelly', h: 6, from: 'left', meet: 6 },
    // 8 — la remontée : du plancton, une dernière salve pour la chaîne, puis plus rien sous la surface
    { bar: 86, form: 'ring', kind: 'plankton', n: 8 },
    { bar: 88, form: 'snake', kind: 'plankton', n: 8 },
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
  // devenu plein) ; un sonar sur chaque 1, deux par mesure (le 1 et le 3) quand le lead entre. Rien au break.
  sonar: [
    ...Array.from({ length: 8 }, (_, i) => ({ bar: i + 17 })),
    ...Array.from({ length: 4 }, (_, i) => [1, 3].map(beat => ({ bar: i + 25, beat }))).flat(),
  ],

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
  // poisson (center) monte droit sur la sonde. Le bord : les premiers, épars ; la colonne, de plus en plus dense ; les
  // Atolla, rouges, chacune vers un point au hasard de la zone de la sonde, et le siphonophore géant dans le vide.
  // Larges (lat jusqu'à ±36, a de -18 à 42) : vues d'en haut, elles se tassaient au centre de l'écran (mesuré le 08/11).
  migration: [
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
    // Les Atolla : rouges, on ne peut pas les abattre (retour du 08/11 : « trop facile », il faut les éviter). Quelques-unes
    // dès la colonne, puis une par temps, et sur les demi-temps de la dernière mesure.
    ...[[50, 3], [51, 1], [51, 3], [52, 1], [52, 3],
        ...[53, 54, 55].flatMap(bar => [1, 2, 3, 4].map(beat => [bar, beat])), [56, 1], [56, 1.5], [56, 2], [56, 2.5], [56, 3], [56, 3.5], [56, 4]]
      .map(([bar, beat]) => ({ bar, beat, kind: 'atolla', form: 'aim' })),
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

  // La Méduse (rail/meduse.js), au fond de la fosse, au centre du cercle du rail (oceanSite).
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
    // Le combat.
    { bar: 59 },                                                           // une lueur au fond du noir, qui grandit pendant la chute
    { bar: 65, phase: 'lobes', fire: 4 },                                  // drop 2 : ses huit lobes s'allument un à un
    { bar: 77, phase: 'heart', fire: 4 },                                  // au-dessus de l'ombrelle : les quatre gonades
    // Rideaux de filaments (même règle que les anneaux de la fleur géante) : rangées pointillées, chacune
    // la liste de ses trous (-2 à 2). Pendant les lobes seulement : rien pendant le cœur.
    { bar: 71, rings: [[-1, 2], [1], [-2, 0]] },
    { bar: 75, rings: [[2], [0, -2], [1]] },
    { bar: 85, explode: true },                                            // les charlestons sortent : plancton lumineux
  ],

  // Caméra (rail/camera.js). La Méduse est à gauche du rail (yaw 90 : la caméra à droite, tournée vers elle).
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
    { bar: 31, beat: 3, pose: 'side', yaw: 90, pitch: 10, dist: 11, look: 8, dur: 2 },                // la caméra repasse devant…
    { bar: 32, pose: 'behind', pitch: 10, dist: 10, look: 40, dur: 3 },                                // …et la porte est devant
    { bar: 33, pose: 'behind', pitch: 34, dist: 12, look: 20, dur: 0 },    // le récif s'allume, sur la coupe
    { bar: 34, pose: 'behind', dur: 6 },                                   // elle suit les bancs du récif (rail/reef.js, reefSteer)
    { bar: 41, pose: 'behind', pitch: 2, dist: 9, look: 24, dur: 4 },      // la grosse boule : on la suit jusqu'au-dessus de nous
    { bar: 45, pose: 'behind', pitch: 56, dist: 15, look: 20, lookUp: -30, dur: 7 },   // le tombant : elle bascule vers le fond, d'où tout monte
    { bar: 49, pose: 'behind', pitch: 62, dist: 16, look: 16, lookUp: -34, dur: 8 },
    { bar: 57, pose: 'top', pitch: 78, dist: 30, shift: 10, dur: 3 },      // la chute, vue d'au-dessus
    { bar: 61, pose: 'side', yaw: 60, pitch: 24, dist: 20, look: 60, lookUp: -30, dur: 6 },   // elle tourne la tête vers la lueur : la Méduse arrive
    { bar: 63, pose: 'side', yaw: 90, pitch: 4, dist: 20, look: 45, lookUp: 40, dur: 6 },     // au fond, on la voit d'en dessous
    // Le combat : un plan par phrase de 4 mesures, la Méduse toujours dans le champ.
    { bar: 65, pose: 'side', yaw: 90, pitch: -10, dist: 22, look: 45, lookUp: 45, fov: 8, dur: 0 },  // drop 2 : face à elle, d'en dessous
    { bar: 69, pose: 'side', yaw: 50, pitch: 4, dist: 16, look: 45, lookUp: 35, roll: -10, dur: 6 }, // trois quarts arrière
    { bar: 73, pose: 'side', yaw: 90, pitch: -18, dist: 10, look: 50, lookUp: 50, fov: 10, dur: 4 }, // au plus près des filaments
    { bar: 77, pose: 'side', yaw: 90, pitch: 50, dist: 30, look: 45, lookUp: -20, dur: 6 },          // au-dessus de l'ombrelle
    { bar: 81, pose: 'side', yaw: 70, pitch: 60, dist: 26, look: 40, lookUp: -30, roll: -8, dur: 8 }, // plongée sur le cœur
    { bar: 85, pose: 'orbit', dist: 18, pitch: -10, yaw: 360, spin: true, dur: 16 },                 // l'explosion
    { bar: 89, pose: 'low', pitch: -12, dist: 9, lookUp: 14, dur: 8 },     // vers la lumière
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
      set: ['reefrock', 'fishes', 'bubbles', 'rays'] },                    // les coraux : rail/reef.js
    { bar: 43, set: ['rays', 'snow', 'bubbles'] },                         // le bord du récif, le grand bleu
    { bar: 45, palette: 'crepuscule', dur: 40, set: [] },                  // le tombant : la lumière s'éteint ; la falaise et la migration (migration.js)
    { bar: 57, palette: 'fosse', dur: 8 },                                 // la chute, le long de la falaise
    { bar: 61, palette: 'lueur', dur: 12 },                                // l'eau s'ouvre sur la lueur de la Méduse
    { bar: 63, set: ['snow', 'glowp', 'siph'] },
    { bar: 65, palette: 'meduse', dur: 2 },
    { bar: 85, palette: 'remontee', dur: 16, near: true, set: ['glowp', 'bubbles', 'snow'] },   // le plancton de l'explosion
    { bar: 89, palette: 'clair', dur: 24, set: ['bubbles', 'rays', 'snow'] },
    { bar: 97, palette: 'surface', dur: 16 },
  ],

  // Drops : secousse et voile (rail/index.js) ; la danse de la sonde monte jusqu'au premier.
  cues: [
    { bar: 17, type: 'impact', shake: 1.1 },
    { bar: 33, type: 'impact', shake: 0.6 },
    { bar: 65, type: 'impact', shake: 1.3 },
  ],
};
