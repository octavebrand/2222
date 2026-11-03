// Morceau du spam de sonar (minigames/sonar.js) — pas une piste de niveau : le
// sonar le joue lui-même, hors AudioManager. Seule la grille de beats sert, à
// caler le danceMode dessus. 51 s, 160 BPM, 1er temps à 0.0586 s (début du
// premier kick, silence d'encodeur compris) — mesurés sur le fichier le
// 2026-10-23, sans dérive du début à la fin.
export const track = {
  file: '/audio/sonar-hardcore.mp3',
  bpmBeats: [0.0586, 0.4336, 0.8086, 1.1836],
  cues: [],
};
