export const track = {
  file: '/audio/track1.mp3',

  // 4 timestamps en secondes de 4 beats consécutifs → calcul automatique du BPM
  // Ex : si le premier beat tombe à 1.23s et les suivants à 1.73s, 2.23s, 2.73s → [1.23, 1.73, 2.23, 2.73]
  // Laisser à [] tant que le fichier audio n'est pas analysé
  bpmBeats: [],

  // Liste de cues { t, type, ... } déclenchés au timestamp t (secondes depuis début du morceau)
  // Types disponibles : 'fadeIn', 'fadeOut', 'danceMode', 'lightShift', 'fogShift'
  // Ex : { t: 32.0, type: 'lightShift', color: 0xFF0088, duration: 2 }
  cues: [],
};
