// Mode de tir de l'île (minigames/islandShooter/) — habillage provisoire, sans tempo stable mesuré.
// stems : boucles de même durée, dans l'ordre où elles entrent (la 1re joue
// dès le départ, une de plus à chaque vague franchie). Sans stems, `file` est
// joué en entier, en boucle. Si rien ne se charge, la musique de l'île continue.
export const track = {
  file: '/audio/island-shooter.mp3',
  // Habillage provisoire mixé très fort (−11,6 dBFS RMS, crêtes au-dessus de 1, contre −21 pour
  // island.mp3) : ramené au niveau des autres pistes, sinon il saturait avec les sons du mode.
  volume: 0.45,
  stems: [
    // '/audio/island-shooter/1.mp3',
  ],
  bpmBeats: [0, 0, 0, 0],  // ← 4 timestamps de beats consécutifs : les impacts des salves se calent dessus
  cues: [],
};
