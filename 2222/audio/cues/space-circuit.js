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
  // 'waveIntensity' règle la densité des vagues de drones (0-3, -1 = plus de
  // vagues) ; 'wave' en lance une précise ; chaque 'impact' (drop) ajoute
  // un anneau — cf runner/index.js et drones.js.
  cues: [
    { t: 0.092,   type: 'waveIntensity', level: 0 },
    { t: 14.314,  type: 'waveIntensity', level: 1 },
    { t: 42.758,  type: 'wave', formation: 'cross', shooters: 0.4 },
    { t: 56.981,  type: 'impact', shake: 1.2, boost: 12,
      bounceFadeTo: 0.2, bounceFadeDur: 99.555, bouncePeak: 1.8 },          // drop 1 — saut sur le beat en vallée jusqu'au drop 2
    { t: 56.981,  type: 'waveIntensity', level: 2 },
    { t: 85.425,  type: 'wave', formation: 'darts' },
    { t: 113.870, type: 'wave', formation: 'snake', shooters: 0.5 },
    { t: 142.314, type: 'waveIntensity', level: 3 },                        // grande montée
    { t: 156.536 - 0.22, type: 'slowmoWindup', duration: 0.22 },
    { t: 156.536, type: 'impact', shake: 1.5, boost: 16 },                   // drop 2 (final)
    { t: 170.758, type: 'waveIntensity', level: 1 },
    { t: 184.981, type: 'waveIntensity', level: -1 },                       // outro : le champ se vide avant la fin
  ],
};
