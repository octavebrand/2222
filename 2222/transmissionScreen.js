// Écran « Transmission » ouvert depuis le menu de l'antenne, sur la même spirale
// violette que l'écran d'accueil. Deux vues :
//  - hub : jauge de collecte, bouton transmettre, historique (rejouable) ;
//  - scène : tout disparaît sauf la spirale, rapport puis dialogue sonde ↔
//    HÉLICE au centre, même écriture que les monologues (monologue.js).
// Textes dans dialogues.js (TRANSMISSION_SCENES / TRANSMISSION_UI).
// L'adresse du destinataire y est montrée dès la première transmission, et pendant l'envoi avec la même ligne, la même
// police et le même vert que le journal de la séance (cinematics/seance.js) : au planétarium, le joueur doit la
// reconnaître dans la pub avant la sonde.
import { startIntroVortex } from './introVortex.js';
import { ANTENNA_TRANSMISSIONS, TRANSMISSION_SCENES, TRANSMISSION_UI as UI, SEANCE } from './dialogues.js';
import { getGauge, getGaugeMax, getTransmissionCount, canTransmit, transmit } from './idle.js';
import { playMonologueVoice, fadeMonologueVoice } from './monologue.js';
import { playHoverClick, playValidateClick } from './audio/sfx.js';
import { announceReturn } from './worldMap.js';

const TYPE_MS    = 26;  // mêmes vitesse / temps de lecture que monologue.js
const STILL_SECS = 7;   // ralentissement de la spirale jusqu'à l'arrêt (flag 'still')
const FADE_MS    = 500;

let _el = null, _hub = null, _line = null, _text = null;
let _stopVortex = null, _onClose = null, _hideTimer = null;
const _speed = { value: 1 };
let _stillRaf = null;

let _inScene = false, _lines = [], _idx = 0;
let _typeIv = null, _typing = false, _holdT = null, _fadeT = null, _voiceT = null;

function _build() {
  if (_el) return;
  const style = document.createElement('style');
  style.textContent = `
    #tx-screen {
      position: fixed; inset: 0; z-index: 150;
      display: none; opacity: 0; transition: opacity .8s ease;
      background: #000;
      font-family: 'Courier New', Courier, monospace;
      user-select: none;
    }
    #tx-screen canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
    #tx-hub {
      position: relative; z-index: 1; height: 100%;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      padding: 0 16px; box-sizing: border-box; text-align: center;
      color: rgba(170,238,255,0.88);
      transition: opacity .6s ease;
    }
    #tx-title { font-size: 22px; letter-spacing: .55em; text-transform: uppercase;
                color: rgba(240,225,255,.95); text-shadow: 0 0 24px rgba(150,40,230,.7); margin-bottom: 34px; }
    .tx-label { font-size: 13px; letter-spacing: .3em; text-transform: uppercase; color: rgba(170,238,255,0.4); margin-bottom: 10px; }
    #tx-gauge-pct { font-size: 40px; letter-spacing: .08em; color: rgba(170,238,255,0.92);
                    text-shadow: 0 0 22px rgba(102,224,255,0.35); margin-bottom: 14px; }
    #tx-gauge-wrap { width: 460px; max-width: 100%; height: 20px; margin-bottom: 26px;
                     background: rgba(170,238,255,0.08); border: 1px solid rgba(170,238,255,0.18);
                     border-radius: 10px; overflow: hidden; }
    #tx-gauge-fill { height: 100%; border-radius: 10px; transition: width .3s ease;
                     background: linear-gradient(90deg, rgba(90,170,220,0.55), rgba(170,238,255,0.9));
                     box-shadow: 0 0 16px rgba(120,220,255,0.55); }
    #tx-dest, #tx-addr { font-family: VT323, monospace !important; /* id : passe devant body.font-press */ color: #7DFFC0; text-shadow: 0 0 9px rgba(125,255,192,.5); }
    #tx-dest { font-size: 25px; margin-bottom: 26px; }
    #tx-addr { position: absolute; z-index: 1; top: 14%; left: 0; right: 0; text-align: center; font-size: 30px;
               opacity: 0; transition: opacity .6s ease; pointer-events: none; }
    #tx-screen.in-scene #tx-addr { opacity: 1; }
    #tx-send { width: 280px; padding: 14px 0; margin-bottom: 36px; cursor: pointer;
               font-family: inherit; font-size: 15px; letter-spacing: .3em; text-transform: uppercase;
               color: rgba(240,225,255,.95); background: rgba(150,40,230,.22);
               border: 1px solid rgba(200,140,255,.6); border-radius: 4px;
               transition: background .2s, transform .15s; }
    #tx-send:not(:disabled):hover { background: rgba(150,40,230,.4); transform: scale(1.04); }
    #tx-send:disabled { cursor: default; color: rgba(255,255,255,.3); background: rgba(255,255,255,.04);
                        border-color: rgba(255,255,255,.15); }
    #tx-history { width: 460px; max-width: 100%; max-height: 240px; overflow-y: auto; margin-bottom: 22px; text-align: left; }
    .tx-row { display: flex; align-items: baseline; gap: 10px; padding: 11px 14px; margin-bottom: 6px;
              background: rgba(10,4,24,.55); border: 1px solid rgba(200,140,255,.18); border-radius: 4px;
              cursor: pointer; font-size: 14px; letter-spacing: .08em; color: rgba(225,215,245,.8);
              transition: border-color .2s, background .2s; }
    .tx-row:hover { border-color: rgba(200,140,255,.55); background: rgba(40,10,70,.6); }
    .tx-num { color: rgba(200,140,255,.6); font-size: 12px; flex-shrink: 0; }
    .tx-empty { font-size: 13px; letter-spacing: .1em; color: rgba(170,238,255,0.3); text-align: center; padding: 14px 0; }
    #tx-back { font-size: 12px; letter-spacing: .5em; text-transform: uppercase; cursor: pointer; color: rgba(170,238,255,0.25); }
    #tx-back:hover { color: rgba(170,238,255,0.55); }

    /* Réplique en cours — reprend #probe-monologue (monologue.js), centrée à l'écran */
    #tx-line {
      position: absolute; z-index: 1; top: 50%; left: 50%; transform: translate(-50%, -50%);
      max-width: 760px; width: 90%; text-align: center;
      font-size: 20px; letter-spacing: 0.06em; line-height: 1.6;
      color: rgba(230,230,220,0.95); text-shadow: 0 0 10px rgba(200,200,180,0.35);
      opacity: 0; transition: opacity ${FADE_MS}ms ease; pointer-events: none;
    }
    #tx-line.visible { opacity: 1; }
    #tx-speaker { font-size: 13px; letter-spacing: .45em; text-transform: uppercase; margin-bottom: 16px;
                  color: rgba(230,230,220,0.55); }
    #tx-line[data-who="helice"] { color: rgba(225,195,255,0.95); text-shadow: 0 0 12px rgba(170,80,255,0.55); }
    #tx-line[data-who="helice"] #tx-speaker { color: rgba(200,140,255,0.85); }
    #tx-line[data-who="rapport"] #tx-speaker { color: rgba(170,238,255,0.6); }
    #tx-screen.in-scene { cursor: pointer; }

    body.font-press #tx-title { font-size: 14px !important; }
    body.font-press .tx-label, body.font-press #tx-back, body.font-press .tx-row, body.font-press .tx-num,
    body.font-press #tx-send, body.font-press #tx-speaker { font-size: 9px !important; }
    body.font-press #tx-text { font-size: 13px !important; line-height: 1.9; }
    body.font-press #tx-gauge-pct { font-size: 26px !important; }
  `;
  document.head.appendChild(style);

  _el = document.createElement('div');
  _el.id = 'tx-screen';
  _el.innerHTML = `
    <canvas></canvas>
    <div id="tx-hub">
      <div id="tx-title"></div>
      <div class="tx-label" id="tx-gauge-label"></div>
      <div id="tx-gauge-pct">0%</div>
      <div id="tx-gauge-wrap"><div id="tx-gauge-fill"></div></div>
      <div class="tx-label" id="tx-dest-label"></div>
      <div id="tx-dest"></div>
      <button id="tx-send"></button>
      <div class="tx-label" id="tx-history-label"></div>
      <div id="tx-history"></div>
      <span id="tx-back"></span>
    </div>
    <div id="tx-addr"></div>
    <div id="tx-line"><div id="tx-speaker"></div><div id="tx-text"></div></div>
  `;
  document.body.appendChild(_el);
  _hub  = document.getElementById('tx-hub');
  _line = document.getElementById('tx-line');
  _text = document.getElementById('tx-text');

  document.getElementById('tx-title').textContent         = UI.title;
  document.getElementById('tx-gauge-label').textContent   = UI.gaugeLabel;
  document.getElementById('tx-history-label').textContent = UI.historyLabel;
  document.getElementById('tx-dest-label').textContent    = UI.recipient;
  document.getElementById('tx-dest').textContent          = SEANCE.ad.coords;
  document.getElementById('tx-back').textContent          = UI.back;

  document.getElementById('tx-send').addEventListener('click', () => {
    const n = transmit(); // 1-10, 0 si jauge pas pleine
    if (n) _playScene(n);
    if (n === 1) announceReturn();
  });
  document.getElementById('tx-back').addEventListener('click', _close);
  _el.addEventListener('click', () => { if (_inScene) _skip(); });

  let lastHover = null;
  const HOVER_SEL = '#tx-send:not(:disabled), .tx-row, #tx-back';
  _hub.addEventListener('mouseover', e => {
    const el = e.target.closest(HOVER_SEL);
    if (el && el !== lastHover) playHoverClick();
    lastHover = el;
  });
  _hub.addEventListener('click', e => { if (e.target.closest(HOVER_SEL)) playValidateClick(); });
}

function _refreshHub() {
  const tc  = getTransmissionCount();
  const pct = Math.min(100, (getGauge() / getGaugeMax()) * 100);
  document.getElementById('tx-gauge-pct').textContent  = `${pct.toFixed(0)}%`;
  document.getElementById('tx-gauge-fill').style.width = `${pct.toFixed(1)}%`;

  const send = document.getElementById('tx-send');
  send.textContent = tc >= ANTENNA_TRANSMISSIONS.length ? UI.done : UI.send;
  send.disabled    = !canTransmit();

  const list = document.getElementById('tx-history');
  list.innerHTML = '';
  for (let i = 1; i <= tc; i++) {
    const row = document.createElement('div');
    row.className = 'tx-row';
    row.innerHTML = `<span class="tx-num">T${i}</span><span></span>`;
    row.lastChild.textContent = TRANSMISSION_SCENES[i - 1]?.title ?? '';
    row.addEventListener('click', () => _playScene(i));
    list.appendChild(row);
  }
  if (tc === 0) list.innerHTML = `<div class="tx-empty">${UI.historyEmpty}</div>`;
}

// ── SCÈNE ────────────────────────────────────────────────────────────────────
function _clearSceneTimers() {
  clearInterval(_typeIv); clearTimeout(_holdT); clearTimeout(_fadeT); clearTimeout(_voiceT);
  _typeIv = _holdT = _fadeT = _voiceT = null;
  _typing = false;
}

function _playScene(n) {
  _inScene = true;
  _el.classList.add('in-scene');
  _lines = [['rapport', ANTENNA_TRANSMISSIONS[n - 1]], ...(TRANSMISSION_SCENES[n - 1]?.lines ?? [])];
  _idx = 0;
  document.getElementById('tx-addr').textContent = `${SEANCE.journal.row(n)} → ${SEANCE.ad.coords}`;
  _hub.style.opacity = '0';
  _hub.style.pointerEvents = 'none';
  _fadeT = setTimeout(() => { _fadeT = null; _playLine(); }, 700);
}

function _playLine() {
  const [who, text, fx] = _lines[_idx];
  _line.dataset.who = who;
  document.getElementById('tx-speaker').textContent = UI.speakers[who] ?? who;
  _text.textContent = '';
  _line.classList.add('visible');
  if (fx === 'still') _startStill();
  // HÉLICE est une voix de machine — seule la sonde (rapport compris) a la voix des monologues
  if (who !== 'helice') playMonologueVoice();

  let i = 0;
  _typing = true;
  _typeIv = setInterval(() => {
    _text.textContent = text.slice(0, ++i);
    if (i >= text.length) _endTyping();
  }, TYPE_MS);
}

function _endTyping() {
  const text = _lines[_idx][1];
  clearInterval(_typeIv); _typeIv = null;
  _typing = false;
  _text.textContent = text;
  _voiceT = setTimeout(fadeMonologueVoice, 700);
  _holdT  = setTimeout(_nextLine, Math.max(2400, text.length * 55));
}

function _nextLine() {
  clearTimeout(_holdT); _holdT = null;
  _line.classList.remove('visible');
  _fadeT = setTimeout(() => {
    _fadeT = null;
    if (++_idx < _lines.length) _playLine();
    else _endScene();
  }, FADE_MS);
}

// E / espace / clic : termine la frappe, puis passe à la réplique suivante
function _skip() {
  if (_fadeT) return; // entre deux répliques
  if (_typing) _endTyping();
  else _nextLine();
}

function _endScene() {
  _clearSceneTimers();
  fadeMonologueVoice();
  cancelAnimationFrame(_stillRaf);
  _speed.value = 1;
  _inScene = false;
  _el.classList.remove('in-scene');
  _line.classList.remove('visible');
  _refreshHub();
  _hub.style.opacity = '1';
  _hub.style.pointerEvents = '';
}

function _startStill() {
  cancelAnimationFrame(_stillRaf);
  let last = performance.now();
  const step = now => {
    _speed.value = Math.max(0, _speed.value - (now - last) / 1000 / STILL_SECS);
    last = now;
    if (_speed.value > 0) _stillRaf = requestAnimationFrame(step);
  };
  _stillRaf = requestAnimationFrame(step);
}

// ── CLAVIER ──────────────────────────────────────────────────────────────────
// Capture sur window : passe avant tous les listeners du jeu (E/Tab/Échap de
// main.js, npc.js, player.js) — ni déplacement ni autre menu pendant l'écran.
// Le bouton B manette dispatch KeyE, il fait donc avancer les répliques aussi.
function _onKey(e) {
  e.stopImmediatePropagation();
  if (e.repeat) return;
  if (_inScene) {
    if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); _skip(); }
    else if (e.code === 'Escape') _endScene();
    return;
  }
  if (e.code === 'Escape' || e.code === 'Tab') { e.preventDefault(); _close(); }
}

function _close() {
  window.removeEventListener('keydown', _onKey, true);
  _clearSceneTimers();
  _el.style.opacity = '0';
  _hideTimer = setTimeout(() => {
    _el.style.display = 'none';
    if (_stopVortex) { _stopVortex(); _stopVortex = null; }
    const cb = _onClose; _onClose = null;
    cb?.();
  }, 800);
}

export function isTransmissionScreenOpen() {
  return _el?.style.display === 'block';
}

export function openTransmissionScreen(onClose) {
  _build();
  clearTimeout(_hideTimer);
  _onClose = onClose;
  _speed.value = 1;
  _inScene = false;
  _el.classList.remove('in-scene');
  _line.classList.remove('visible');
  _hub.style.opacity = '1';
  _hub.style.pointerEvents = '';
  _refreshHub();

  _el.style.display = 'block';
  requestAnimationFrame(() => { _el.style.opacity = '1'; });
  if (!_stopVortex) _stopVortex = startIntroVortex(_el.querySelector('canvas'), _speed);
  window.addEventListener('keydown', _onKey, true);
}
