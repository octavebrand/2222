// Version 2 du morceau dansant de la forêt (minigames/dance.js) — 120 BPM, 56 s.
// Même grille que la version 1 (1er temps à 0.051 s, décalage de l'encodeur mp3).
// Partition plus dense par défaut : version « difficile ». Voir forest-dance-1.js
// pour le format de danceLevels.
export const track = {
  file: '/audio/forest-dance-2.mp3',
  bpmBeats: [0.051, 0.551, 1.051, 1.551],
  danceLevels: [[1, 1], [4, 2], [12, 3], [20, 2], [22, 3]],
  cues: [],
};
