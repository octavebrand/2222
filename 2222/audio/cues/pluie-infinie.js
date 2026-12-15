// Pluie infinie (mission 7 du mode de tir, station de la montagne) — morceau à venir : public/audio/pluie-infinie.mp3.
// Tant qu'il manque, la mission joue celle du mode de tir (island-shooter). Même règle que
// island-shooter.js : stems = boucles de même durée, une de plus à chaque vague franchie.
export const track = {
  file: '/audio/pluie-infinie.mp3',
  volume: 1,
  stems: [
    // '/audio/pluie-infinie/1.mp3',
  ],
  bpmBeats: [0, 0, 0, 0],  // ← 4 timestamps de beats consécutifs : les impacts des salves se calent dessus
  cues: [],
};
