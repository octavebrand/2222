export const track = {
  file: '/audio/forest-circuit.mp3',

  // 131 BPM, 1er temps à 0.079 s — analyse du 14/10 (librosa sur les attaques
  // graves : écart médian 1,2 ms à la grille, aucune dérive sur 216 s). Le kick
  // ne tombe pas sur chaque temps (rythme cassé), mais la grille tient.
  // Sol mineur. 5 décimales obligatoires, cf space-circuit.js.
  bpmBeats: [0.07894, 0.53695, 0.99497, 1.45298],

  // Structure, par phrases de 8 mesures (14.66 s) :
  //   0.079  intro (grave, sombre)
  //  14.735  entrée des aigus
  //  29.392  corps du morceau
  //  44.048  corps du morceau             ← premiers drones
  //  58.705  section brillante            ← un peu plus
  //  73.361 → 117.331  corps, variations
  // 102.674                               ← encore plus
  // 131.987  break sombre                 ← pause, le champ se vide
  // 146.644  retour en force — le drop    ← densité max + anneau de drones
  // 190.613  outro                        ← plus de vagues
  // Fin du fichier : 216.19.
  //
  // Course normale au départ, puis des drones de plus en plus (retour du 14/10 :
  // « ennuyeux pendant les deux dernières minutes »). Tir sur Espace, pas de saut.
  cues: [
    { t: 44.048,  type: 'waveIntensity', level: 0 },
    { t: 58.705,  type: 'waveIntensity', level: 1 },
    { t: 102.674, type: 'waveIntensity', level: 2 },
    { t: 131.987, type: 'waveIntensity', level: -1 },                          // break
    { t: 146.644, type: 'impact', shake: 1.2, boost: 12 },                     // drop
    { t: 146.644, type: 'waveIntensity', level: 3 },
    { t: 190.613, type: 'waveIntensity', level: -1 },                          // outro
  ],
};
