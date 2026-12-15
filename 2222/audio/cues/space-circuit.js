export const track = {
  // Le circuit Espace roule sur neon-circuit.mp3 depuis le 18/11 (partition complète :
  // https://claude.ai/artifact/Ny7sGSiZ6jbrNwgqk8ZvN1). Le slug reste space-circuit : le circuit Neon
  // de la ville garde ses propres cues (neon-circuit.js) ; l'ancien space-circuit.mp3 n'est plus joué.
  file: '/audio/neon-circuit.mp3',

  // 135 BPM, 1er temps à 0.08631 s (librosa, 17/11), 158 mesures (4:43), sol phrygien.
  // 5 décimales obligatoires : CueManager déduit le tempo de ces 4 valeurs.
  bpmBeats: [0.08631, 0.53075, 0.97520, 1.41964],

  // Structure (énergie relevée mesure par mesure dans le mp3) :
  //   m.1-8     intro sans kick (aigus m.4-5, m.8)
  //   m.9       drop 1 ; kick coupé m.14 et m.38 ; petit break m.20-22 (relevé du 22/11), le kick revient en plein sur m.23 ;
//             aigus qui montent m.22-44, retombent m.45-48
  //   m.49-52   break
  //   m.53      drop 2 ; aigus qui grimpent jusqu'au maximum du morceau m.86, redescente m.93-104
  //   m.105-115 grand break : aigus éteints m.106-110, pic des médiums m.111, plus de kick m.112-114
  //   m.116     drop 3 ; aigus qui remontent dès m.124-125
  //   m.149     outro sans kick
  //
  // Seize sections, une par décor (minigames/rail/spaceRoute.js et les décors qui s'y posent) :
  //   couchant m.1-8, navettes 9-20, décollage 20-22 (le break), anneaux concentriques 23-37 (une porte par kick), saut d'orbite 38, second tunnel 39-48,
  //   retour 49-52, mer de chrome 53-68 (qui se fige en ondes m.67-68), lames 69-76, lever 77-84, cœur 85-92, station 93-104, éclipse 105-115,
  //   autoroute des affiches 116-123, déchirure 124, deux soleils 125.5-131, mer de chrome 132-140, aube 141-148, arrivée 149-158.

  // Mesures sans kick [de, à[ (relevé temps par temps dans le mp3, 21/11) : rien ne bat sur le temps, ni le décor,
  // ni la caméra, ni la sonde (rail/index.js). Les coups de basse des breaks ne comptent pas.
  noKick: [[1, 9], [13, 15], [20, 23], [38, 39], [49, 53], [105, 116], [149, 159]],

  // Vitesse du rail, en u/s, linéaire entre deux points.
  railSpeed: [
    { bar: 1, v: 22 }, { bar: 8.5, v: 24 }, { bar: 8.98, v: 13 }, { bar: 9, v: 32 }, { bar: 20, v: 34 },   // couchant (la sonde freine pendant l'inspiration), navettes
    { bar: 22.98, v: 50 }, { bar: 23, v: 30 }, { bar: 30.9, v: 32 },   // décollage (de plus en plus vite), portes espacées
    { bar: 31, v: 42 }, { bar: 37.98, v: 66 },                                // le tube : on accélère
    { bar: 38.98, v: 68 }, { bar: 39, v: 72 }, { bar: 48.98, v: 112 },          // saut, second tunnel : toujours plus vite
    { bar: 49, v: 70 }, { bar: 52.9, v: 100 },                                  // retour : le second décollage
    { bar: 53, v: 36 }, { bar: 68.9, v: 36 }, { bar: 69, v: 34 }, { bar: 84.9, v: 36 },   // chrome, lames et lever
    { bar: 85, v: 40 }, { bar: 92.9, v: 40 }, { bar: 93, v: 26 }, { bar: 104.9, v: 28 },  // cœur, station
    { bar: 105, v: 18 }, { bar: 115.9, v: 16 }, { bar: 116, v: 120 }, { bar: 123.9, v: 120 },   // éclipse, affiches
    { bar: 125.5, v: 20 }, { bar: 131.9, v: 18 },                                              // déchirure, deux soleils (V_PANELS, V_SUNS d'affiches.js)
    { bar: 132, v: 34 }, { bar: 140.9, v: 34 }, { bar: 141, v: 38 }, { bar: 148.9, v: 38 },   // chrome, aube
    { bar: 149, v: 24 }, { bar: 158, v: 16 },                                                  // arrivée
  ],

  // Les tunnels des anneaux (minigames/rail/orbits.js, m.23-37 et m.39-48) : vitesse de virage (yaw, + = à gauche) et de montée
  // (pitch, + = vers le haut), en degrés par mesure, lissées entre deux repères. Le centre du tunnel se déporte vers
  // l'intérieur du virage (plein déport à 60°/mesure) et vers le haut de la montée (à 40°/mesure). On ressort dans l'axe.
  tunnel: [
    { bar: 23, yaw: 0, pitch: 0 },
    { bar: 23.5, yaw: 22, pitch: 8 },                  // portes espacées : de grandes courbes douces
    { bar: 25, yaw: -26, pitch: -10 },
    { bar: 26.5, yaw: 8, pitch: 14 },
    { bar: 27.5, yaw: 40, pitch: 18 },                 // une porte par temps : ça serpente
    { bar: 28.5, yaw: -42, pitch: -16 },
    { bar: 29.5, yaw: 12, pitch: 28 },
    { bar: 30.5, yaw: -44, pitch: -22 },
    { bar: 31.25, yaw: 64, pitch: 4 },                 // le tube, à pleine vitesse : virages, montées, plongeons
    { bar: 32, yaw: -10, pitch: 48 },
    { bar: 32.75, yaw: -72, pitch: -6 },
    { bar: 33.5, yaw: 0, pitch: -50 },
    { bar: 34.25, yaw: 72, pitch: 22 },
    { bar: 35, yaw: -48, pitch: 44 },
    { bar: 35.75, yaw: -78, pitch: -34 },
    { bar: 36.5, yaw: 62, pitch: -44 },
    { bar: 37.25, yaw: 34, pitch: 40 },
    { bar: 37.9, yaw: 0, pitch: 0 },
    { bar: 39, yaw: 0, pitch: 0 },                     // le second tunnel, à l'inverse : serré et sinueux d'abord…
    { bar: 39.5, yaw: -70, pitch: 20 },
    { bar: 40.25, yaw: 50, pitch: -46 },
    { bar: 41, yaw: 76, pitch: 30 },
    { bar: 41.75, yaw: -60, pitch: 40 },
    { bar: 42.5, yaw: -20, pitch: -50 },
    { bar: 43.5, yaw: 48, pitch: 22 },                 // une porte par temps
    { bar: 44.5, yaw: -46, pitch: -24 },
    { bar: 45.5, yaw: 30, pitch: 30 },
    { bar: 46.5, yaw: -24, pitch: -12 },               // …larges et espacées à la fin : de grandes courbes
    { bar: 48, yaw: 20, pitch: 10 },
    { bar: 48.9, yaw: 0, pitch: 0 },
  ],

  // Les décollages (m.20-22, m.49-52) : la caméra tremble de plus en plus fort, [de, à, secousse au début, à la fin].
  rumble: [[20, 23, 0.05, 0.6], [49, 53, 0.05, 0.7]],

  // Ennemis écrits (minigames/rail/foes.js). Un groupe croise la sonde `meet` temps après son
  // apparition (8 par défaut = 2 mesures) : rien ne croise la sonde pendant les respirations
  // (m.14, le décollage, le saut, le retour, l'éclipse). Écran occupé : bords, haut, lignes larges.
  foes: [
    // Couchant : trois petits groupes en haut, sans tir
    { bar: 3, form: 'single', lat: -6, h: 7, meet: 16 },
    { bar: 5, form: 'pair', h: 6, meet: 14 },
    { bar: 7, form: 'single', lat: 6, h: 8, meet: 14 },
    // Navettes : une formation toutes les deux mesures
    { bar: 9, form: 'vee', n: 6 },
    { bar: 11, form: 'line', from: 'left' },
    { bar: 13, form: 'ring', h: 6 },
    { bar: 15, form: 'snake', n: 7, from: 'right' },
    { bar: 17, form: 'zigzag', stagger: 0.5 },
    { bar: 18, form: 'line', from: 'top', h: 7, w: 1.2 },
    // m.23-48 : les deux tunnels des anneaux, sans ennemis (orbits.js) : il faut tenir dedans.
    // Mer de chrome du drop 2 : l'escorte du soleil, sur les mesures impaires (les vagues se dressent sur les paires) ;
    // rien ne croise la sonde pendant le morphing (m.67-68)
    { bar: 53, form: 'ring', n: 7 },
    { bar: 55, form: 'line', from: 'left' },
    { bar: 57, form: 'pair', h: 6, fire: [4] },
    { bar: 59, form: 'vee', fire: [4], every: 3 },
    { bar: 61, form: 'snake', from: 'top', h: 8 },
    { bar: 63, form: 'line', from: 'right', h: 7 },
    { bar: 65, form: 'cross', fire: [4], every: 3 },
    // Lames
    { bar: 69, form: 'line', w: 1.3, stagger: 0.25 },
    { bar: 71, form: 'zigzag', stagger: 0.5 },
    { bar: 73, form: 'ring', n: 7 },
    { bar: 75, form: 'line', from: 'left', fire: [3], every: 2 },
    // Lever : les navettes sortent du halo, ça tire davantage
    { bar: 77, form: 'snake', from: 'left', fire: [4], every: 3 },
    { bar: 78, form: 'snake', from: 'right', h: 7 },
    { bar: 79, form: 'vee', from: 'top', fire: [3], every: 2 },
    { bar: 81, form: 'cross', fire: [4], every: 3 },
    { bar: 83, form: 'vee', from: 'top', fire: [3], every: 2 },
    // Cœur : le plus dense du circuit ; tout explose avec le soleil (m.93)
    { bar: 85, form: 'ring', n: 7, fire: [4], every: 3 },
    { bar: 86, form: 'snake', from: 'left', meet: 6 },
    { bar: 87, form: 'snake', from: 'right', meet: 6, fire: [3], every: 3 },
    { bar: 88, form: 'cross', from: 'top', meet: 6 },
    { bar: 89, form: 'line', n: 5, w: 1.2, stagger: 0.25, meet: 6 },
    { bar: 90, form: 'vee', fire: [3], every: 2, meet: 6 },
    { bar: 91, form: 'zigzag', stagger: 0.5, meet: 6 },
    { bar: 93, form: 'clear' },
    // Station : tourelles sur les faces (rangées des bords), portes
    { bar: 94, form: 'rows', n: 6, fire: [5], every: 2 },
    { bar: 96, form: 'pair', h: 7 },
    { bar: 97, form: 'rows', n: 6, fire: [4], every: 2 },
    { bar: 99, form: 'vee', n: 5 },
    { bar: 101, form: 'rows', n: 6, fire: [4], every: 3 },
    { bar: 102, form: 'line', from: 'top', h: 7 },
    // Affiches (à 120 u/s) puis deux soleils : beaucoup de cibles, aucun tir ; rien ne croise la sonde à la déchirure (m.124-125)
    { bar: 116, form: 'ring', n: 8 },
    { bar: 117, form: 'line', w: 1.2 },
    { bar: 118, form: 'vee', n: 7 },
    { bar: 119, form: 'line', from: 'left' },
    { bar: 120, form: 'line', from: 'right', h: 7 },
    { bar: 121, form: 'ring', n: 8, h: 6 },
    { bar: 122, form: 'snake', n: 8 },
    { bar: 125, form: 'ring', n: 8 },
    { bar: 126, form: 'vee', n: 7, from: 'top' },
    { bar: 127, form: 'line', from: 'left' },
    { bar: 128, form: 'line', from: 'right', h: 7 },
    { bar: 129, form: 'snake', n: 8 },
    { bar: 131, form: 'ring', n: 8, meet: 6 },
    // Mer de chrome : les gouttes qui jaillissent, quelques tireurs
    { bar: 132, form: 'pair', h: 6, fire: [4] },
    { bar: 133, form: 'snake', from: 'left' },
    { bar: 134, form: 'vee' },
    { bar: 135, form: 'rows', n: 6 },
    { bar: 136, form: 'line', from: 'right', fire: [3], every: 3 },
    { bar: 137, form: 'cross' },
    { bar: 138, form: 'zigzag', stagger: 0.5 },
    // Aube : de grandes lignes faciles, pour finir en beauté
    { bar: 141, form: 'line', n: 6, w: 1.3, stagger: 0.25 },
    { bar: 142, form: 'vee', n: 7 },
    { bar: 143, form: 'line', from: 'left' },
    { bar: 144, form: 'line', from: 'right', h: 7 },
    { bar: 145, form: 'ring', n: 8 },
    { bar: 146, form: 'snake', n: 8 },
    { bar: 149, form: 'clear' },
  ],

  // Le soleil HORIZONS, boss du drop 2 (minigames/rail/soleil.js). h : hauteur de la lame ou de la nappe au-dessus de
  // la piste (la sonde va de 1,2 à 5,7) : une lame au milieu se passe en montant ou en descendant.
  soleil: [
    { bar: 49, phase: 'approach' },   // le break puis la mer de chrome : il approche et descend sur l'horizon
    { bar: 69, phase: 'fight' },      // les lames : posé sur l'horizon des ondes, ses bandes sont des cibles
    { bar: 77, phase: 'rise' },       // il se lève : ses bandes basses sortent du relief
    { bar: 85, phase: 'core' },       // sommet des aigus : le cœur s'ouvre, le spectacle laser
    { bar: 93, explode: true },
    // Les lames (parties deux mesures avant) : une par mesure, puis une par demi-mesure dès m.74
    ...[[71, 1, 1.8], [72, 1, 4.7], [73, 1, 3.2], [74, 1, 5.1], [74, 3, 1.6], [75, 1, 4.1], [75, 3, 2.4], [76, 1, 4.9], [76, 3, 1.9], [77, 1, 3.7],
        [86, 1, 4.5], [88, 1, 1.9], [90, 1, 3.5]].map(([bar, beat, h]) => ({ bar, beat, type: 'blade', h })),
    // Les nappes laser : sur le troisième temps, haute puis basse
    ...[85, 86, 87, 88, 89, 90, 91, 92].map((bar, i) => ({ bar, beat: 3, type: 'nappe', h: i % 2 ? 1.9 + (i % 4) * 0.1 : 4.6 + (i % 3) * 0.15 })),
    // Les gerbes : trois boules par mesure au lever (par demi-mesure dès m.81), puis une gerbe par demi-mesure au cœur
    ...[79, 80, 81, 82, 83, 84].flatMap(bar => bar < 81 ? [{ bar, type: 'orbs', n: 3 }] : [{ bar, type: 'orbs', n: 3 }, { bar, beat: 3, type: 'orbs', n: 3 }]),
    ...Array.from({ length: 16 }, (_, i) => ({ bar: 85 + Math.floor(i / 2), beat: i % 2 ? 3 : 1, type: 'orbs', n: i % 2 ? 3 : 4 })),
  ],

  // Vagues de la mer de chrome (minigames/rail/chrome.js) : elles se dressent en travers du rail pendant la mesure
  // d'avant ; on passe par le creux, au décalage nx, de demi-largeur w (la sonde va de -6 à 6).
  crests: [
    { bar: 56, nx: 3, w: 4 },          // drop 2
    { bar: 58, nx: -3, w: 4 },
    { bar: 60, nx: 2, w: 3.5 },
    { bar: 62, nx: -4, w: 3.5 },
    { bar: 64, nx: 1, w: 3 },
    { bar: 66, nx: -2, w: 3 },
    { bar: 133, nx: 3, w: 4 },
    { bar: 135, nx: -3, w: 3.5 },
    { bar: 137, nx: 1, w: 3 },
    { bar: 139, nx: -4, w: 3.5 },
  ],

  // Caméra (minigames/rail/camera.js). dur en temps.
  camera: [
    { bar: 1, pose: 'behind', from: 'wide', dur: 32 },          // couchant : descend se placer derrière la sonde
    { bar: 8, beat: 3, pose: 'behind', fov: -10, dur: 2, ease: 'in' },   // l'inspiration (spaceRoute.js, BREATHS) : le champ se resserre
    { bar: 9, pose: 'behind', fov: 6, dur: 0 },                 // drop 1 : claque
    { bar: 14, pose: 'high', dur: 2 },                          // kick coupé : un plan de dessus
    { bar: 15, pose: 'behind', dur: 2 },
    { bar: 20, pose: 'tunnel', fov: 18, dur: 11, ease: 'in' },  // décollage : glisse dans l'axe, le champ s'ouvre de plus en plus
    { bar: 23, pose: 'behind', pitch: 5, fov: 8, dur: 0 },      // anneaux : claque derrière, presque dans l'axe, pour traverser les portes
    { bar: 38, pose: 'side', yaw: -90, dur: 2 },               // saut d'orbite : large, de côté, vers le soleil (à droite)
    { bar: 39, pose: 'behind', pitch: 5, fov: 8, dur: 0 },      // second tunnel : claque derrière, dans l'axe, sur le kick
    { bar: 49, pose: 'tunnel', fov: 18, dur: 14, ease: 'in' },  // retour : le second décollage, le soleil au centre
    { bar: 53, pose: 'low', dur: 0 },                           // drop 2 : la mer de chrome, au ras du métal
    { bar: 67, pose: 'behind', dur: 8, ease: 'in' },            // le morphing : on remonte derrière la sonde
    { bar: 69, pose: 'behind', fov: 8, dur: 0 },                // lames : face au soleil
    { bar: 77, pose: 'behind', lookUp: 6, pitch: 6, dur: 16 },  // lever : la caméra lève les yeux avec lui
    { bar: 85, pose: 'low', lookUp: 5, dur: 4 },                // cœur
    { bar: 93, pose: 'high', dur: 8 },                          // station : approche
    { bar: 105, pose: 'low', lookUp: 3, dur: 8 },               // éclipse : basse, le regard vers le soleil
    { bar: 116, pose: 'behind', pitch: 8, fov: -14, dur: 0 },   // drop 3 : plus basse ; le champ de la vitesse (120 u/s) est déjà au plus large
    { bar: 124, beat: 3, pose: 'behind', lookUp: 9, pitch: 6, dur: 10 },   // déchirure : la sonde ralentit, le regard se lève vers les soleils
    { bar: 132, pose: 'low', dur: 4 },                          // mer de chrome : au ras de l'eau
    { bar: 141, pose: 'behind', dur: 4 },                       // aube
    { bar: 149, pose: 'low', lookUp: 7, dist: 12, dur: 32 },    // arrivée : le regard levé vers la planète qui remplit le ciel
  ],

  // Palettes (minigames/rail/decor.js, entrées hz…) : couleurs des ondes, du ciel, des ennemis. dur en temps.
  decor: [
    { bar: 1, palette: 'hzCrepuscule', dur: 0 },
    { bar: 5, palette: 'hzCouchant', dur: 1 },                 // la première bouffée d'aigus retombe : le couchant s'allume
    { bar: 20, palette: 'hzWarp', dur: 11 },
    { bar: 23, palette: 'hzOrbites', dur: 0 },
    { bar: 38, palette: 'hzCourant', dur: 4 },
    { bar: 49, palette: 'hzWarp', dur: 4 },
    { bar: 53, palette: 'hzSoleil', dur: 0 },
    { bar: 85, palette: 'hzLaser', dur: 4 },
    { bar: 93, palette: 'hzStation', dur: 2 },
    { bar: 105, palette: 'hzEclipse', dur: 8 },
    { bar: 114, palette: 'hzEclipseLoin', dur: 0 },
    { bar: 116, palette: 'hzAffiches', dur: 0 },
    { bar: 132, palette: 'hzChrome', dur: 2 },
    { bar: 141, palette: 'hzAube', dur: 4 },
  ],

  // Les drops et l'explosion du soleil secouent la caméra.
  cues: [
    { bar: 9, type: 'impact', shake: 1.0, flash: 0.4 },        // flash blanc (rail/hud.js) ; l'onde de lumière part de la sonde (spaceRoute.js)
    { bar: 23, type: 'impact', shake: 0.8, jolt: 1 },          // secousse amortie de sortie ; le blanc éclate (warp.js), la porte géante aussi, le couloir s'allume (orbits.js)
    { bar: 39, type: 'impact', shake: 0.6, flash: 0.3 },        // le second tunnel
    { bar: 53, type: 'impact', shake: 1.4, jolt: 1.2 },         // secousse amortie de sortie du décollage
    { bar: 69, type: 'impact', shake: 0.7, flash: 0.3 },        // la chrome s'est figée en ondes : le combat
    { bar: 93, type: 'impact', shake: 1.6 },
    { bar: 116, type: 'impact', shake: 1.3 },
    { bar: 124, type: 'impact', shake: 0.9 },                  // la déchirure
    { bar: 131, beat: 4, type: 'impact', shake: 0.4 },         // le passage vers la mer de chrome
  ],
};
