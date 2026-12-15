// Écran d'attente du chargement d'un niveau : la spirale violette tourne, des
// phrases de lore et d'astuces défilent, la barre suit le téléchargement de la
// musique (audioManager.loadProgress). Posé par-dessus le fondu au noir de
// loadLevel, il n'apparaît qu'après SHOW_DELAY : une connexion normale ne le
// voit jamais. Au-dessus du HUD (sonar 9050, monologues 9100).
import { startIntroVortex } from './introVortex.js';
import { audioManager } from './audio/AudioManager.js';
import { LOADING } from './dialogues.js';

const SHOW_DELAY = 1000;
const MIN_SHOWN  = 1800;  // une fois affiché, le temps de lire au moins une phrase
const LINE_MS    = 6000;
const FADE_MS    = 600;

let _el = null, _line = null, _bar = null, _fill = null;
let _stopVortex = null, _showTimer = null, _lineTimer = null, _hideTimer = null, _raf = null;
let _shownAt = 0, _last = '';

function _build() {
  const style = document.createElement('style');
  style.textContent = `
    #loading-screen {
      position: fixed; inset: 0; z-index: 9500; display: none; opacity: 0;
      transition: opacity ${FADE_MS}ms ease; background: #000; pointer-events: none;
      font-family: 'Courier New', Courier, monospace; user-select: none;
    }
    #loading-screen canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
    #loading-box {
      position: relative; z-index: 1; height: 100%; box-sizing: border-box; padding: 0 16px;
      display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;
    }
    #loading-line {
      max-width: 520px; min-height: 3em; font-size: 15px; line-height: 1.5; letter-spacing: .06em;
      color: rgba(240,225,255,.92); text-shadow: 0 0 18px rgba(150,40,230,.8);
      transition: opacity .5s ease;
    }
    #loading-bar { width: 180px; max-width: 60vw; height: 2px; margin-top: 22px; background: rgba(200,140,255,.15); }
    #loading-fill { width: 0; height: 100%; background: rgba(220,170,255,.9); box-shadow: 0 0 10px rgba(180,90,255,.9); }
  `;
  document.head.appendChild(style);
  _el = document.createElement('div');
  _el.id = 'loading-screen';
  _el.innerHTML = '<canvas></canvas><div id="loading-box"><div id="loading-line"></div><div id="loading-bar"><div id="loading-fill"></div></div></div>';
  document.body.appendChild(_el);
  _line = _el.querySelector('#loading-line');
  _bar  = _el.querySelector('#loading-bar');
  _fill = _el.querySelector('#loading-fill');
}

function _pick() {
  const all = [...LOADING.lore, ...LOADING.tips].filter(s => s !== _last);
  _last = all[Math.floor(Math.random() * all.length)];
  return _last;
}

function _nextLine() {
  _line.style.opacity = '0';
  _lineTimer = setTimeout(() => {
    _line.textContent = _pick();
    _line.style.opacity = '1';
    _lineTimer = setTimeout(_nextLine, LINE_MS);
  }, 500);
}

function _tick() {
  const p = audioManager.loadProgress;
  _bar.style.visibility = p === null ? 'hidden' : 'visible';
  if (p !== null) _fill.style.width = `${p * 100}%`;
  _raf = requestAnimationFrame(_tick);
}

function _show() {
  _showTimer = null;
  if (!_el) _build();
  clearTimeout(_hideTimer);
  _el.style.display = 'block';
  if (!_stopVortex) _stopVortex = startIntroVortex(_el.querySelector('canvas'));
  _line.textContent = _pick();
  _line.style.opacity = '1';
  _lineTimer = setTimeout(_nextLine, LINE_MS);
  _tick();
  requestAnimationFrame(() => { _el.style.opacity = '1'; });
  _shownAt = performance.now();
}

export function beginLoadingScreen() {
  clearTimeout(_showTimer);
  _showTimer = setTimeout(_show, SHOW_DELAY);
}

// Résolu quand l'écran commence à s'effacer : loadLevel lève son fondu en même temps.
export async function endLoadingScreen() {
  if (_showTimer) { clearTimeout(_showTimer); _showTimer = null; return; }
  if (!_el || _el.style.display === 'none') return;
  const left = MIN_SHOWN - (performance.now() - _shownAt);
  if (left > 0) await new Promise(r => setTimeout(r, left));
  clearTimeout(_lineTimer);
  cancelAnimationFrame(_raf);
  _el.style.opacity = '0';
  _hideTimer = setTimeout(() => {
    _el.style.display = 'none';
    if (_stopVortex) { _stopVortex(); _stopVortex = null; }
  }, FADE_MS);
}
