export const track = {
  file: '/audio/desert-circuit.mp3',

  // Pas de bpmBeats : tempo changeant sur ce morceau (précisé le 27/09), un
  // seul BPM moyen n'aurait pas de sens pour caler quoi que ce soit dessus.
  // Le rythme vient donc de l'ARC du morceau (cues 'desertPhase'), pas du beat.
  bpmBeats: [],

  // Structure : intro → 1er drop (46.09) → section A → buildup très long
  // (99.86 → 149.37) → 2e drop. 'impact' : cf neon-circuit.js ; fogShift et
  // danceMode sont inertes en course.
  //
  // 'desertPhase' (minigames/runner/index.js) : chaque clé glisse de sa valeur
  // courante vers la cible en `duration` s (0 = immédiat) :
  //   sky    phase du cycle jour/nuit (0.18 aube dorée, 0.47 plein jour,
  //          0.74 coucher orange, 0.80 rouge, 0.87 nuit)
  //   storm  intensité de la tempête (brouillard, 0→1)
  //   heat   teinte du sable (0 normal → 1 rouge)
  //   cactus densité des cactus, boost densité des plots (0→1 ; boost>0.5
  //          révèle les 8 plots bonus)
  //   oasis  fraction des oasis visibles (0→1)
  cues: [
    // Intro : l'aube monte jusqu'au plein jour du drop 1.
    { t: 0.5,     type: 'desertPhase', duration: 45.5, sky: 0.47, storm: 0.1 },
    // Drop 1 : shockwave de sable, 2 oasis de plus qui apparaissent sous le choc.
    { t: 46.090,  type: 'impact', shake: 1.3, boost: 12, shockwave: 0xFFCC66 },
    { t: 46.090,  type: 'desertPhase', duration: 0, oasis: 0.8 },
    { t: 46.090,  type: 'desertPhase', duration: 53.7, sky: 0.60, storm: 0.2, cactus: 0.7 },
    // Buildup (49.5 s) : heure dorée → coucher, la tempête monte, les cactus
    // se densifient — la tension se construit sur toute la durée.
    { t: 99.861,  type: 'lightShift', color: 0xFFD98A, duration: 49.51 },
    { t: 99.861,  type: 'desertPhase', duration: 49.5, sky: 0.74, storm: 1.0, heat: 0.5, cactus: 1.0 },
    // Calme avant la tempête : le vent tombe à zéro, puis un bref ralenti,
    // pour que le drop 2 tombe dans le silence.
    { t: 148.0,   type: 'desertCalm', duration: 1.372 },
    { t: 148.872, type: 'slowmoWindup', duration: 0.5 },
    // Drop 2 : plus fort que le 1er — +20 % de vitesse, shockwave orange,
    // ciel qui bascule au rouge, tempête qui se dissipe, cactus qui se
    // raréfient, plots bonus et toutes les oasis révélés. Le shake reste petit :
    // le gros du moment, c'est la vitesse et le décor qui change.
    { t: 149.372, type: 'impact', shake: 0.8, boost: 14, speedMult: 1.2, shockwave: 0xFF8833 },
    { t: 149.372, type: 'lightShift', color: 0xFF7733, duration: 6 },
    { t: 149.372, type: 'desertPhase', duration: 0, oasis: 1.0 },
    { t: 149.372, type: 'desertPhase', duration: 3, sky: 0.80, storm: 0.1, heat: 1.0, cactus: 0.2, boost: 1.0 },
    // Fin : le crépuscule s'installe lentement.
    { t: 152.4,   type: 'desertPhase', duration: 90, sky: 0.84 },

    // Rail shooter (14/10) — vagues de drones calées sur l'énergie du morceau
    // (analyse : intro calme jusqu'à ~40 s, plein de 46 à 99 s, buildup qui se
    // creuse de 130 à 148 s, plein de 149 à 245 s, son coupé vers 250 s ; fin
    // du fichier 264.25). Course normale au départ, comme la Forêt.
    { t: 46.090,  type: 'waveIntensity', level: 0 },                          // drop 1 (+ anneau)
    { t: 72.0,    type: 'waveIntensity', level: 1 },
    { t: 99.861,  type: 'waveIntensity', level: 0 },                          // buildup : la tempête cache le loin
    { t: 128.0,   type: 'waveIntensity', level: -1 },                         // le champ se vide, la tension monte
    { t: 149.372, type: 'waveIntensity', level: 3 },                          // drop 2 (+ anneau)
    { t: 205.0,   type: 'waveIntensity', level: 2 },
    { t: 245.0,   type: 'waveIntensity', level: -1 },                         // fin
  ],
};
