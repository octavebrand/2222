// Catalogue des circuits + records. Aucun import THREE : director.js et
// levelManager.js l'importent sans tirer tout le moteur de course.
//
// mode     — 'laps' : score = tours accomplis, obstacles + near-miss.
//            'spores' : score = spores ramassées, disputées avec les adversaires.
// par      — score visé pour une bonne course sur la durée du morceau. Sert à
//            normaliser la performance entre des circuits incomparables
//            (Neon 378u, Océan 538u, Forêt 1206u, et deux modes différents).
// duration — durée de la course, en repli si le morceau n'est pas encore décodé.
// endLaps  — si défini, la course s'arrête à ce nombre de tours et `duration`
//            n'est plus qu'un garde-fou. Trois minutes de tourner en rond sans
//            rien qui monte, c'est ce qui rendait le circuit Océan interminable.

export const CIRCUITS = [
  { id: 0, name: 'Circuit Neon',  audio: 'neon-circuit',   mode: 'laps',   par: 20, duration: 280 },
  { id: 1, name: 'Circuit Forêt', audio: 'forest-circuit', mode: 'laps',   par: 5,  duration: 215 },
  { id: 2, name: 'Circuit Océan', audio: 'ocean',          mode: 'spores', par: 30, duration: 190, endLaps: 3 },
];

export function getCircuit(id) { return CIRCUITS[id] ?? CIRCUITS[0]; }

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

export function getRecord(id) {
  return _load()[id] ?? { score: 0, bestLap: 0 };
}

export function submitRecord(id, score, bestLap) {
  const r          = getRecord(id);
  const newScore   = score > r.score;
  const newBestLap = bestLap > 0 && (r.bestLap === 0 || bestLap < r.bestLap);
  if (newScore || newBestLap) {
    _load()[id] = {
      score:   newScore   ? score   : r.score,
      bestLap: newBestLap ? bestLap : r.bestLap,
    };
    _save();
  }
  return { newScore, newBestLap };
}

// Score natif dans l'unité du circuit.
export function fmtScore(id, score) {
  if (score <= 0) return '—';
  return getCircuit(id).mode === 'spores'
    ? `${Math.round(score)} spores`
    : `${score.toFixed(2)} tours`;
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
