let _el        = null;
let _typeTimer = null;
let _hideTimer = null;
let _queue     = [];
let _busy      = false;

// ── AUDIO VOIX OFF ────────────────────────────────────────────────────────────
let _audioCtx   = null;
let _voiceBuf   = null;
let _activeGain = null;

async function _loadVoice() {
  try {
    _audioCtx = new AudioContext();
    const res  = await fetch('/audio/sfx/monologue.mp3');
    const data = await res.arrayBuffer();
    _voiceBuf  = await _audioCtx.decodeAudioData(data);
  } catch (_) {}
}
_loadVoice();

function _playVoice() {
  if (!_audioCtx || !_voiceBuf) return;
  if (_activeGain) {
    _activeGain.gain.cancelScheduledValues(_audioCtx.currentTime);
    _activeGain.gain.linearRampToValueAtTime(0, _audioCtx.currentTime + 0.1);
  }
  const gain = _audioCtx.createGain();
  gain.gain.value = 1.0;
  gain.connect(_audioCtx.destination);
  const src = _audioCtx.createBufferSource();
  src.buffer = _voiceBuf;
  src.connect(gain);
  src.start();
  _activeGain = gain;
}

function _fadeVoice() {
  if (!_audioCtx || !_activeGain) return;
  _activeGain.gain.linearRampToValueAtTime(0, _audioCtx.currentTime + 2.0);
  _activeGain = null;
}

function _inject() {
  if (_el) return;
  const style = document.createElement('style');
  style.textContent = `
    #probe-monologue {
      position: fixed;
      top: 7vh;
      left: 50%;
      transform: translateX(-50%);
      box-sizing: border-box;
      width: max-content;
      max-width: min(580px, 90vw);
      padding: 10px 20px;
      background: rgba(8, 14, 26, 0.82);
      border: 1px solid rgba(255, 214, 120, 0.8);
      border-radius: 10px;
      box-shadow: 0 0 34px rgba(255, 200, 90, 0.25);
      text-align: center;
      font-family: 'Courier New', Courier, monospace;
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 0.06em;
      line-height: 1.6;
      color: #FFF3D2;
      pointer-events: none;
      z-index: 9100;
      opacity: 0;
      transition: opacity 0.5s ease;
    }
    #probe-monologue.visible { opacity: 1; animation: monologue-in .45s cubic-bezier(.2,1.5,.4,1); }
    #probe-monologue i { visibility: hidden; font-style: normal; }
    @keyframes monologue-in { from { transform: translateX(-50%) translateY(-18px) scale(.92); } }
  `;
  document.head.appendChild(style);
  _el = document.createElement('div');
  _el.id = 'probe-monologue';
  document.body.appendChild(_el);
}

function _show(text) {
  _busy = true;
  // Le reste du texte est déjà là, invisible : le cadre ne bouge pas pendant qu'il s'écrit.
  const said = document.createElement('span'), rest = document.createElement('i');
  rest.textContent = text;
  _el.replaceChildren(said, rest);
  _el.classList.add('visible');
  _playVoice();

  let i = 0;
  _typeTimer = setInterval(() => {
    said.textContent = text.slice(0, ++i);
    rest.textContent = text.slice(i);
    if (i >= text.length) {
      clearInterval(_typeTimer);
      _typeTimer = null;
      setTimeout(_fadeVoice, 700);
      const hold = Math.max(2400, text.length * 55);
      _hideTimer = setTimeout(() => {
        _el.classList.remove('visible');
        setTimeout(() => {
          _el.textContent = '';
          _busy = false;
          _next();
        }, 500);
      }, hold);
    }
  }, 26);
}

function _next() {
  if (!_queue.length) return;
  _show(_queue.shift());
}

// key → already shown. Persisté dans la save (saveManager.js) pour qu'une voix
// off lue une fois ne rejoue jamais, même après "Continuer".
const _seen = new Set();
export function getSeenMonologues()     { return [..._seen]; }
export function initSeenMonologues(arr) { _seen.clear(); for (const k of arr ?? []) _seen.add(k); }

export function isMonologueShowing() { return _busy || _queue.length > 0; }

export function triggerMonologue(text, key) {
  if (!text) return; // texte vidé dans dialogues/ = pas de monologue (sinon « undefined » à l'écran)
  if (key) {
    if (_seen.has(key)) return;
    _seen.add(key);
  }
  _inject();
  _queue.push(text);
  if (!_busy) _next();
}

// ── POOL AMBIANT ──────────────────────────────────────────────────────────────

let _ambientPool    = [];
let _ambientTimer   = 0;
let _ambientUsed    = [];

function _randomInterval() {
  return 120 + Math.random() * 60; // 2 à 3 minutes
}

export function setAmbientPool(lines) {
  _ambientPool  = [...lines];
  _ambientUsed  = [];
  _ambientTimer = _randomInterval();
}

export function clearAmbientPool() {
  _ambientPool  = [];
  _ambientUsed  = [];
  _ambientTimer = 0;
}

// isFree : isScreenFree, passé par main.js (screenText.js importe déjà ce fichier).
export function updateMonologue(dt, isFree) {
  if (!_ambientPool.length || !isFree()) return;

  _ambientTimer -= dt;
  if (_ambientTimer > 0) return;

  if (_ambientUsed.length >= _ambientPool.length) return;

  const remaining = _ambientPool.filter((_, i) => !_ambientUsed.includes(i));
  const i         = Math.floor(Math.random() * remaining.length);
  const idx       = _ambientPool.indexOf(remaining[i]);
  _ambientUsed.push(idx);

  _inject();
  _show(_ambientPool[idx]);
  _ambientTimer = _randomInterval();
}

// Réutilisés par transmissionScreen.js : les répliques de la sonde y gardent la
// même voix que les monologues en jeu.
export { _playVoice as playMonologueVoice, _fadeVoice as fadeMonologueVoice };
