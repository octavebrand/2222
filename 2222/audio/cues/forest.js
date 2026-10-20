export const track = {
  file: '/audio/forest.mp3',
  // Enchaînées en boucle — forest-2 sautée tant que le fichier n'existe pas.
  playlist: ['/audio/forest.mp3', '/audio/forest-2.mp3'],
  bpmBeats: [0.00, 0.4725, 0.9375, 1.4061],  // ← remplacer par 4 timestamps de beats consécutifs (en secondes)
  cues: [
    // { t: 0,    type: 'fadeIn',     duration: 2 },
    // { t: 8.5,  type: 'lightShift', color: 0xFF8833, duration: 3 },
    // { t: 32.0, type: 'danceMode',  value: true },
    // { t: 64.0, type: 'fogShift',   color: 0x4488FF, near: 20, far: 80, duration: 4 },
    // { t: 96.0, type: 'danceMode',  value: false },
    // { t: 120.0, type: 'fadeOut',   duration: 3 },
  ]
};
