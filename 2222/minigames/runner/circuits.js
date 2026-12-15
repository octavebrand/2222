// Catalogue des circuits + records. Aucun import THREE : director.js et
// levelManager.js l'importent sans tirer tout le moteur de course.
//
// mode     — 'laps' : obstacles + near-miss. Avec endLaps (tous depuis le 14/10) :
//                       contre la montre, score = temps pour boucler les tours.
//            'spores' : score = spores ramassées, disputées avec les adversaires.
//            'shoot'  : score = points des salves à verrouillage (× taille de la salve
//                       × chaîne de salves pleines) × bonus de victoire (railshooter/).
//                       Visée souris à l'essai : clic gauche = tir, Espace = tonneau.
//            'rail'   : rail shooter (minigames/rail/) : la caméra suit le tracé toute seule,
//                       on ne conduit plus, on tire. Score = points des salves. Remplace
//                       peu à peu les autres modes (décision du 02/11).
// par      — score visé pour une bonne course. Sert à normaliser la performance
//            entre des circuits incomparables. Contre la montre : temps visé (s),
//            perf = par / temps. Longueurs : Neon 410u, Océan 538u, Désert 728u,
//            Forêt 1206u, Montagne 1640u (Espace 1326u, Lagon 915u).
// duration — durée de la course, en repli si le morceau n'est pas encore décodé.
// rain     — true : la pluie tombe pendant la course (main.js, shouldRain du niveau 7).
// drones   — true : couche de rail shooter sur un circuit aux tours (vagues de
//            drones calées sur le morceau par cues 'waveIntensity', tir sur Espace /
//            A ou X manette, pas de saut). Abattre rapporte du boost, se faire
//            toucher ralentit et casse le combo.
// endLaps  — si défini, la course s'arrête à ce nombre de tours et `duration`
//            n'est plus qu'un garde-fou. Trois minutes de tourner en rond sans
//            rien qui monte, c'est ce qui rendait le circuit Océan interminable.
//            Visé : ~2 min, la durée d'une course arcade (14/10 : les morceaux de
//            3 min 30 à 4 min 30 rendaient les courses trop longues, en attendant
//            des versions courtes des morceaux). Pars en temps provisoires.

export const CIRCUITS = [
  { id: 0, name: 'Circuit Neon',   audio: 'neon-circuit',   mode: 'laps',   par: 125, duration: 280, endLaps: 11 },
  // par provisoire (03/11), comme Espace : à recaler une fois joué. Repasser mode à 'laps' rend l'ancienne course.
  { id: 1, name: 'Circuit Forêt',  audio: 'forest-circuit', mode: 'rail',   par: 35000, duration: 220, endLaps: 3, drones: true },
  // par provisoire (06/11), comme Forêt : à recaler une fois joué ; baissé d'un quart le 08/11 (plus d'ennemis sur le drop 1,
  // la poursuite), puis remonté (232 sardines dans le récif à la place de 40 ennemis). Repasser mode à 'spores' rend l'ancienne course (sur l'ancien morceau).
  { id: 2, name: 'Circuit Océan',  audio: 'ocean-circuit',  mode: 'rail',   par: 45000, duration: 178, endLaps: 5 },
  { id: 3, name: 'Circuit Désert', audio: 'desert-circuit', mode: 'laps',   par: 115, duration: 264, endLaps: 6, drones: true },
  { id: 4, name: 'Circuit Montagne', audio: 'mountains-circuit', mode: 'laps',   par: 120, duration: 240, endLaps: 2, rain: true },
  // Refait le 18/11 sur neon-circuit.mp3 (4:43 ; le slug reste space-circuit, ses cues pointent sur le mp3).
  // par provisoire : l'ancien (40000 pour 199 s) au prorata de la durée, à recaler une fois joué.
  { id: 5, name: 'Circuit Espace', audio: 'space-circuit',  mode: 'rail',   par: 56000, duration: 283 },
  // Course libre en attendant le choix du mode : tours bouclés sur la durée du
  // morceau (provisoire : island.mp3, 209 s). par ≈ 7 tours de 915u à ~36 u/s
  // de moyenne, non calibré.
  { id: 6, name: 'Circuit Lagon',  audio: 'island-circuit', mode: 'laps',   par: 7, duration: 209 },
];

export function getCircuit(id) { return CIRCUITS[id] ?? CIRCUITS[0]; }

export function isRail(id) { return getCircuit(id).mode === 'rail'; }

// Contre la montre : circuit aux tours avec un nombre de tours fixé.
export function isTimeTrial(id) { const c = getCircuit(id); return c.mode === 'laps' && !!c.endLaps; }

// ── RECORDS ───────────────────────────────────────────────────────────────────
// Un seul blob pour tous les circuits : ajouter un circuit ne demande plus de
// toucher saveManager ni le menu du Directeur.

const KEY = 'runner_records';
let _cache = null;

function _load() {
  if (_cache) return _cache;
  try { _cache = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { _cache = {}; }
  for (const [id, r] of Object.entries(_cache)) {
    if (r && r.laps != null && r.score == null) _cache[id] = { score: r.laps, bestLap: r.bestLap || 0 };
  }
  // Anciennes clés par circuit : le score était un nombre de tours sans limite
  // de temps, on le reprend tel quel et sans meilleur tour.
  for (const c of CIRCUITS) {
    const old = localStorage.getItem(`runner_record_${c.id}`);
    if (old != null && !_cache[c.id]) _cache[c.id] = { score: parseFloat(old) || 0, bestLap: 0 };
  }
  return _cache;
}

function _save() {
  try { localStorage.setItem(KEY, JSON.stringify(_cache)); } catch (_) {}
}

// time : meilleur temps contre la montre (plus bas = mieux). Champ séparé de
// score : les anciens records en tours (plus haut = mieux) n'ont pas la même
// unité, ils restent tels quels et le chrono repart de zéro.
export function getRecord(id) {
  return { score: 0, bestLap: 0, time: 0, ...(_load()[id] ?? {}) };
}

export function hasRecord(id) {
  const r = getRecord(id);
  return r.score > 0 || r.time > 0;
}

// score : dans l'unité du circuit ; contre la montre, le temps total (0 = pas fini).
export function submitRecord(id, score, bestLap) {
  const r          = getRecord(id);
  const tt         = isTimeTrial(id);
  const newScore   = tt ? score > 0 && (r.time === 0 || score < r.time) : score > r.score;
  const newBestLap = bestLap > 0 && (r.bestLap === 0 || bestLap < r.bestLap);
  if (newScore || newBestLap) {
    _load()[id] = {
      ...r,
      score:   !tt && newScore ? score : r.score,
      time:    tt && newScore  ? score : r.time,
      bestLap: newBestLap ? bestLap : r.bestLap,
    };
    _save();
  }
  return { newScore, newBestLap };
}

// Score natif dans l'unité du circuit.
export function fmtScore(id, score) {
  if (score <= 0) return '—';
  const mode = getCircuit(id).mode;
  if (mode === 'spores') return `${Math.round(score)} spores`;
  if (mode === 'shoot' || mode === 'rail') return `${Math.round(score)} points`;
  return `${score.toFixed(2)} tours`;
}

// Record à afficher, dans l'unité du circuit.
export function fmtRecord(id, r) {
  return isTimeTrial(id) ? fmtLapTime(r.time) : fmtScore(id, r.score);
}

export function getAllRecords()    { return { ..._load() }; }
export function setAllRecords(obj) { _cache = { ...(obj ?? {}) }; _save(); }

export function clearRecords() {
  _cache = {};
  _save();
  for (const c of CIRCUITS) localStorage.removeItem(`runner_record_${c.id}`);
}

export function fmtLapTime(s) {
  if (!s || s <= 0) return '—';
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return m > 0 ? `${m}:${r.toFixed(2).padStart(5, '0')}` : `${r.toFixed(2)}s`;
}
