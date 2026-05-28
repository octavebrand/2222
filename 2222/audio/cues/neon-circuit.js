export const track = {
  file: '/audio/track1.mp3',

  // 4 timestamps en secondes de 4 beats consécutifs → calcul automatique du BPM
  // Ex : [1.23, 1.73, 2.23, 2.73] si les beats tombent toutes les 0.5s
  bpmBeats: [],

  // Cues { t, type, ... } déclenchés au timestamp t (secondes depuis début du morceau)
  // Types : 'fadeIn', 'fadeOut', 'danceMode', 'lightShift' { color, duration }, 'fogShift' { color, near, far, duration }
  cues: [],
};
