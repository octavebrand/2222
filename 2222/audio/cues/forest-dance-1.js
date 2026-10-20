// Version 1 du morceau dansant de la forêt (minigames/dance.js) — 120 BPM, 48 s.
// 1er temps à 0.051 s et non 0 : l'encodeur mp3 ajoute ~50 ms de silence en tête
// (mesuré sur le fichier). Le jugement des flèches dépend de ces 4 valeurs.
//
// danceLevels : [mesure, niveau] — difficulté de la partition à partir de cette
// mesure (0 = calme … 3 = dense, -1 = pas de flèches). Mesure 0 = 1er temps.
// À caler sur la structure du morceau (couplets, drops, pont).
// cues : chorégraphie visuelle (fogShift, lightShift, danceMode).
export const track = {
  file: '/audio/forest-dance-1.mp3',
  bpmBeats: [0.051, 0.551, 1.051, 1.551],
  danceLevels: [[1, 0], [3, 1], [8, 2], [16, 1], [18, 2]],
  cues: [],
};
