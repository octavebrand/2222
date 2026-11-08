// Caméra chorégraphiée du rail : une pose autour de la sonde, dans le repère du
// rail, qui change sur des temps écrits (liste `camera` du fichier de cues).
// La pose suit la musique ; par-dessus, rail/index.js tourne le regard vers le
// groupe d'ennemis qui arrive par un côté (foes.js, threatAngle).
//
// Pose : yaw (degrés, 0 = derrière la sonde, 90 = à sa droite, 180 = devant,
// regard vers l'arrière), pitch (au-dessus si positif, sous la piste si
// négatif), dist, look (point regardé, en u au-delà de la sonde dans le sens où
// regarde la caméra), lookUp, roll (degrés), fov (en plus de celui de la vitesse),
// shift (u : tout le cadre avance d'autant dans le sens du regard ; vue verticale :
// la sonde en bas de l'image, ce qui arrive en haut, comme un shoot'em up vertical).
//
// Cue : { bar, beat?, pose, dur? (temps, 4 ; 0 = coupe), ease?, from?, spin?, ...réglages }
//   pose   — nom d'une pose de POSES ; les autres champs la retouchent
//   ease   — 'inout' (défaut) | 'linear' | 'in' | 'out' (un 'in' suivi d'un 'out' fait un seul mouvement qui
//            démarre doucement et ne s'arrête pas entre les deux)
//   from   — pose de départ, à la place de celle où l'on est (ouverture)
//   spin   — yaw et roll vont jusqu'à la valeur écrite (vrille de 360°) au lieu du plus court chemin
export const POSES = {
  behind:   { yaw: 0,   pitch: 12,  dist: 10.2, look: 26,  lookUp: 0.3, roll: 0, fov: 0 },
  wide:     { yaw: 0,   pitch: 62,  dist: 75,   look: 30,  lookUp: 0,   roll: 0, fov: -10 },
  side:     { yaw: 90,  pitch: 8,   dist: 16,   look: 4,   lookUp: 0,   roll: 0, fov: -6 },
  orbit:    { yaw: 0,   pitch: 16,  dist: 13,   look: 6,   lookUp: 0,   roll: 0, fov: 0 },
  low:      { yaw: 0,   pitch: -3,  dist: 7,    look: 20,  lookUp: 2,   roll: 0, fov: 4 },
  top:      { yaw: 0,   pitch: 52,  dist: 26,   look: 12,  lookUp: 0,   roll: 0, fov: 0, shift: 8 },
  vertical: { yaw: 0,   pitch: 87,  dist: 60,   look: 4,   lookUp: 0,   roll: 0, fov: 0, shift: 28 },
  high:     { yaw: 0,   pitch: 28,  dist: 15,   look: 24,  lookUp: 0,   roll: 0, fov: 0 },
  rear:     { yaw: 180, pitch: 14,  dist: 10,   look: 26,  lookUp: 0.3, roll: 0, fov: 0 },
  tunnel:   { yaw: 0,   pitch: 4,   dist: 7,    look: 30,  lookUp: 0.6, roll: 0, fov: 6 },
  far:      { yaw: 0,   pitch: 40,  dist: 70,   look: 10,  lookUp: 0,   roll: 0, fov: -6 },
};
const KEYS = ['yaw', 'pitch', 'dist', 'look', 'lookUp', 'roll', 'fov', 'shift'];
const EASE = { inout: u => u * u * (3 - 2 * u), linear: u => u, in: u => u ** 3, out: u => 1 - (1 - u) ** 3 };

let _keys = [];   // [{ t, dur, ease, from, to }] triés par temps
const _out = { shift: 0, ...POSES.behind };

const _pose = c => { const p = { shift: 0, ...POSES[c.pose ?? 'behind'] }; for (const k of KEYS) if (c[k] !== undefined) p[k] = c[k]; return p; };
// Ramène a à moins d'un demi-tour de b.
const _near = (a, b) => a + Math.round((b - a) / 360) * 360;

function _eval(i, t, out) {
  const k = _keys[i], u = k.dur > 0 ? Math.min(1, Math.max(0, (t - k.t) / k.dur)) : 1, e = k.ease(u);
  for (const key of KEYS) out[key] = k.from[key] + (k.to[key] - k.from[key]) * e;
  return out;
}

// cues : liste `camera` du fichier de cues, toT(bar, beat) → s, beatLen en s.
export function initRailCam(cues, toT, beatLen) {
  _keys = [];
  const sorted = (cues ?? []).map(c => ({ c, t: toT(c.bar, c.beat) })).sort((a, b) => a.t - b.t);
  let cur = { shift: 0, ...POSES.behind };
  for (const { c, t } of sorted) {
    let from = c.from ? { shift: 0, ...POSES[c.from] } : _keys.length ? _eval(_keys.length - 1, t, {}) : cur;
    const to = _pose(c);
    from = { ...from };
    if (!c.spin) { from.yaw = _near(from.yaw, to.yaw); from.roll = _near(from.roll, to.roll); }
    _keys.push({ t, dur: (c.dur ?? 4) * beatLen, ease: EASE[c.ease ?? 'inout'], from, to });
    cur = to;
  }
}

export function railCamAt(t) {
  let i = _keys.length - 1;
  while (i >= 0 && _keys[i].t > t) i--;
  if (i < 0) return Object.assign(_out, _keys[0]?.from ?? POSES.behind);
  return _eval(i, t, _out);
}
