// ── SYSTÈME BPM ───────────────────────────────────────────────────────────────
// Appuie sur B pour recaler le beat sur le premier temps de la musique

const BPM          = 128;             // ← change selon ton morceau
const BEAT_INTERVAL = 60 / BPM;      // secondes entre chaque beat

export let beatPhase  = 0;           // 0 → 1, repart à 0 à chaque beat
export let beatCount  = 0;           // nombre de beats depuis le début
export let beatPulse  = 0;           // 1 au moment du beat, retombe vers 0

let beatOffset = 0;                  // timestamp de la dernière sync

// Recale le beat sur le premier temps — appuie sur B
window.addEventListener('keydown', e => {
  if (e.code === 'KeyB') {
    beatOffset = performance.now() / 1000;
    beatCount  = 0;
    console.log('Beat synced!');
  }
});

let _prevBeatPhase = 0;

export function updateBeat(dt) {
  _prevBeatPhase = beatPhase;
  const elapsed = performance.now() / 1000 - beatOffset;
  beatPhase = (elapsed / BEAT_INTERVAL) % 1;

  // Détection du passage 1→0 (nouveau beat)
  if (_prevBeatPhase > 0.85 && beatPhase < 0.15) {
    beatCount++;
    beatPulse = 1;
  }

  // Decay du pulse : retombe en ~0.2 secondes
  beatPulse = Math.max(0, beatPulse - dt * 5);
}

// Onde sinusoïdale douce centrée sur le beat — utile pour les animations continues
// Retourne -1 → 1
export function beatSin() {
  return Math.sin(beatPhase * Math.PI * 2);
}

// Onde impulsionnelle sur le beat — retombe vite après le pic
// Retourne 0 → 1
export function beatImpulse() {
  return Math.pow(1 - beatPhase, 3);
}