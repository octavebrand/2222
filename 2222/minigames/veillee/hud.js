import { createHudSlot, updateHudSlot, removeHudSlot } from '../index.js';
import { VEILLEE } from '../../dialogues.js';
import { playHoverClick, playValidateClick } from '../../audio/sfx.js';

let _inputMode = 'key'; // dernier périphérique utilisé : 'key' | 'pad'
let _hintEl   = null; // rappel discret en bas d'écran
let _promptEl = null; // message central : départ, puis résultat de la vague
let _promptRaw = '';  // texte avec ses {touches}, pour le réafficher si le périphérique change

// {espace} et {tab} suivent le dernier périphérique utilisé : ce que dit le
// rappel doit être ce qu'on peut réellement appuyer (Croix et Start à la manette).
const PAD_NAMES = { espace: 'croix', tab: 'start', vitesse: 'l2 / r2' };
const KEY_NAMES = { vitesse: '← →' };
function _keys(text) {
  const names = _inputMode === 'pad' ? PAD_NAMES : KEY_NAMES;
  return text.replace(/\{(\w+)\}/g, (_, k) => names[k] ?? k);
}

// Texte courant des slots HUD — sans ce garde on réécrirait l'innerHTML à chaque
// frame alors que le texte ne change qu'en entrant/sortant d'un nœud.
let _actionText = null;
let _statusText = null;

// Couleur des textes de l'Observatoire, en variable CSS plutôt qu'en dur : une
// zone (cf defs.js/ZONES) la change d'un coup via setHudTheme, sans avoir à
// connaître ni modifier ces feuilles de style. Cyan par défaut (zone 1).
const _root = document.documentElement;
if (!_root.style.getPropertyValue('--obs-rgb')) _root.style.setProperty('--obs-rgb', '170,238,255');

export function setHudTheme(rgb) { _root.style.setProperty('--obs-rgb', rgb); }

function _build() {
  if (_hintEl) return;
  const style = document.createElement('style');
  style.textContent = `
    #veillee-hint {
      position: fixed; bottom: 14px; left: 50%; transform: translateX(-50%);
      font: 9px 'Courier New', monospace; letter-spacing: .15em;
      text-transform: uppercase; text-align: center; white-space: nowrap;
      color: rgba(var(--obs-rgb),0.72); z-index: 65; pointer-events: none;
      text-shadow: 0 1px 3px rgba(0,0,0,0.85);
      opacity: 0; transition: opacity 1.4s ease;
    }
    #veillee-hint.visible { opacity: 1; }
    body.font-press #veillee-hint { font-size: 8px !important; }
    #veillee-prompt {
      position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
      font: 15px 'Courier New', monospace; letter-spacing: .18em;
      text-transform: uppercase; text-align: center;
      color: rgba(var(--obs-rgb),0.9); z-index: 65; pointer-events: none;
      text-shadow: 0 0 20px rgba(var(--obs-rgb),0.6), 0 2px 6px rgba(0,0,0,0.85);
      opacity: 0; transition: opacity 1.4s ease;
    }
    #veillee-prompt.visible { opacity: 1; }
    body.font-press #veillee-prompt { font-size: 12px !important; }

    /* Le statut (signal/vague/base) et l'action contextuelle (poser/améliorer)
       héritent par défaut de .mg-label — pensée pour une légende de deux mots
       sous un gros chrono (cave, course), pas pour une phrase entière : 8px,
       lettres espacées d'un demi-caractère, 38 % d'opacité. Illisible pour ce
       que l'Observatoire y affiche. On la réécrit ici, scopé à ses deux slots
       seulement — les autres mini-jeux gardent .mg-label tel quel. */
    #mg-veillee-status .mg-label,
    #mg-veillee-action .mg-label {
      font-size: 12px; letter-spacing: .1em;
      color: rgba(var(--obs-rgb),0.88);
      text-shadow: 0 0 10px rgba(var(--obs-rgb),0.55), 0 1px 4px rgba(0,0,0,0.85);
    }
    /* Fond semi-opaque derrière le statut, qui reste affiché en permanence : la
       seule ombre portée ne suffisait pas sur un ciel clair ou une planète
       lumineuse derrière. Pas plein noir — juste de quoi garantir le contraste
       sans casser la lecture du décor. */
    #mg-veillee-status, #mg-veillee-action {
      background: rgba(6,14,24,0.66);
      padding: 3px 12px;
      border-radius: 3px;
      border: 1px solid rgba(var(--obs-rgb),0.12);
    }
    body.font-press #mg-veillee-status .mg-label,
    body.font-press #mg-veillee-action .mg-label { font-size: 10px !important; }
    /* Le compteur réagit : doré quand le signal monte, secoué quand un achat est
       refusé, lueur continue pendant cashflow. */
    #mg-veillee-status.pulse-gain { animation: vp-gain .38s ease-out; }
    #mg-veillee-status.pulse-bad  { animation: vp-bad .32s linear; }
    #mg-veillee-status.cashflow   { border-color: rgba(255,210,120,0.85); box-shadow: 0 0 16px rgba(255,200,90,0.45); }
    @keyframes vp-gain { 0% { box-shadow: 0 0 0 rgba(255,200,90,0); } 25% { box-shadow: 0 0 18px rgba(255,200,90,0.85); border-color: rgba(255,210,120,0.9); transform: scale(1.05); } 100% { box-shadow: 0 0 0 rgba(255,200,90,0); transform: scale(1); } }
    @keyframes vp-bad  { 0%,100% { transform: translateX(0); } 20% { transform: translateX(-7px); border-color: rgba(255,110,90,0.9); } 40% { transform: translateX(6px); } 60% { transform: translateX(-4px); } 80% { transform: translateX(3px); } }
  `;
  document.head.appendChild(style);

  _hintEl = document.createElement('div');
  _hintEl.id = 'veillee-hint';
  _hintEl.textContent = _keys(VEILLEE.quitHint);
  document.body.appendChild(_hintEl);

  _promptEl = document.createElement('div');
  _promptEl.id = 'veillee-prompt';
  document.body.appendChild(_promptEl);
}

export function showFrame() {
  _build();
  _hintEl.classList.add('visible');
}

let _lastGainPulse = 0;
export function pulseStatus(kind) {
  const el = document.getElementById('mg-veillee-status');
  if (!el) return;
  if (kind === 'gain') {                       // une mort par image ne doit pas faire clignoter en continu
    const now = performance.now();
    if (now - _lastGainPulse < 140) return;
    _lastGainPulse = now;
  }
  el.classList.remove('pulse-gain', 'pulse-bad');
  void el.offsetWidth;
  el.classList.add(kind === 'bad' ? 'pulse-bad' : 'pulse-gain');
}

export function setCashflowGlow(on) {
  document.getElementById('mg-veillee-status')?.classList.toggle('cashflow', on);
}

export function hideFrame() {
  if (_hintEl)   _hintEl.classList.remove('visible');
  if (_promptEl) _promptEl.classList.remove('visible');
  clearToasts();
  hideBossBar();
  hideEndScreen();
  hideSpeed();
}

export function showPrompt(text) {
  _build();
  _promptRaw = text;
  _promptEl.textContent = _keys(text);
  _promptEl.classList.add('visible');
}

export function hidePrompt() {
  if (_promptEl) _promptEl.classList.remove('visible');
}

export function setStatus(text) {
  if (text === _statusText) return;
  if (_statusText === null) createHudSlot('veillee-status', `<div class="mg-label">${text}</div>`);
  else                      updateHudSlot('veillee-status', `<div class="mg-label">${text}</div>`);
  _statusText = text;
}

export function clearStatus() {
  _statusText = null;
  removeHudSlot('veillee-status');
}

export function setAction(text) {
  if (text === _actionText) return;
  if (_actionText === null) createHudSlot('veillee-action', `<div class="mg-label">${text}</div>`);
  else                      updateHudSlot('veillee-action', `<div class="mg-label">${text}</div>`);
  _actionText = text;
}

export function clearAction() {
  if (_actionText === null) return;
  _actionText = null;
  removeHudSlot('veillee-action');
}

// ── BARRE DE CAPACITÉS ───────────────────────────────────────────────────────
// Façon barre de sorts de RPG : une case par emplacement équipé, numéro de
// touche, nom, et un voile qui descend pendant la recharge. Aucun son quand une
// capacité redevient prête (décision du joueur : sinon c'est trop facile) — le
// voile qui disparaît suffit.
let _barEl    = null;
let _barCells = []; // [{ veil, cd, lastText }]

function _buildBar() {
  if (_barEl) return;
  const style = document.createElement('style');
  style.textContent = `
    #veillee-abilities {
      position: fixed; bottom: 34px; left: 50%; transform: translateX(-50%);
      display: none; gap: 8px; z-index: 65; pointer-events: none;
      font-family: 'Courier New', monospace;
    }
    .vab-cell {
      position: relative; width: 92px; height: 58px; overflow: hidden;
      background: rgba(6,14,24,0.78); border: 1px solid rgba(var(--ab-rgb),0.6);
      border-radius: 4px;
    }
    .vab-veil { position: absolute; left: 0; right: 0; bottom: 0; height: 0; background: rgba(0,0,0,0.65); }
    .vab-key  { position: absolute; top: 5px; left: 7px; font-size: 11px; color: rgba(255,255,255,0.75); display: flex; }
    .vab-key svg { width: 12px; height: 12px; fill: rgba(255,255,255,0.85); }
    .vab-cd   { position: absolute; top: 5px; right: 7px; font-size: 12px; color: rgba(255,255,255,0.95); }
    .vab-name {
      position: absolute; bottom: 6px; left: 0; right: 0; text-align: center;
      font-size: 9px; letter-spacing: .08em; text-transform: uppercase; color: rgb(var(--ab-rgb));
    }
    body.font-press .vab-name { font-size: 8px !important; }
    body.font-press .vab-key { font-size: 9px !important; }
    body.font-press .vab-cd  { font-size: 10px !important; }
  `;
  document.head.appendChild(style);
  _barEl = document.createElement('div');
  _barEl.id = 'veillee-abilities';
  document.body.appendChild(_barEl);
}

// Le libellé de touche suit le dernier périphérique utilisé : le chiffre au
// clavier, la flèche de la croix directionnelle à la manette (haut, droite,
// bas, gauche — cf index.js/GP_PAD). Un chiffre affiché à quelqu'un qui joue
// à la manette ne lui dit rien.
const PAD_ROT = [0, 90, 180, 270]; // rotation de la flèche par emplacement
const _padGlyph = i => `<svg viewBox="0 0 12 12" style="transform:rotate(${PAD_ROT[i] ?? 0}deg)"><path d="M6 1 L11 8 H7.5 V11 H4.5 V8 H1 Z"/></svg>`;

function _keyLabel(i) { return _inputMode === 'pad' ? _padGlyph(i) : String(i + 1); }

function _setInputMode(mode) {
  if (mode === _inputMode) return;
  _inputMode = mode;
  _barCells.forEach((c, i) => { c.key.innerHTML = _keyLabel(i); });
  if (_hintEl)   _hintEl.textContent   = _keys(VEILLEE.quitHint);
  if (_promptEl && _promptRaw) _promptEl.textContent = _keys(_promptRaw);
  _renderSpeed();
}
// isTrusted : les touches que la manette rejoue (index.js, player.js) sont des
// événements synthétiques, elles ne doivent pas repasser en mode clavier.
window.addEventListener('keydown', e => { if (e.isTrusted) _setInputMode('key'); }, true);
export function noteGamepadInput() { _setInputMode('pad'); }

// ── VITESSE DE JEU ───────────────────────────────────────────────────────────
// Badge en haut à droite : ◀ ×3 ▶. Les flèches s'éteignent aux extrémités ;
// à la manette elles deviennent L2 / R2. La couleur monte avec la vitesse, et
// à ×5 le badge pulse — on ne l'oublie pas.
let _speedEl = null, _speedState = null;

function _buildSpeed() {
  if (_speedEl) return;
  const style = document.createElement('style');
  style.textContent = `
    #veillee-speed {
      position: fixed; top: 16px; right: 22px; display: none; align-items: center; gap: 8px;
      z-index: 66; pointer-events: none; font-family: 'Courier New', monospace;
      padding: 5px 12px; border-radius: 3px; background: rgba(6,14,24,0.7);
      border: 1px solid rgba(var(--obs-rgb),0.25); color: rgba(var(--obs-rgb),0.7);
    }
    #veillee-speed .vs-val { font-size: 18px; letter-spacing: .05em; min-width: 38px; text-align: center; }
    #veillee-speed .vs-key { font-size: 9px; letter-spacing: .1em; opacity: .6; }
    #veillee-speed svg { width: 11px; height: 11px; fill: currentColor; }
    #veillee-speed .vs-off { opacity: .2; }
    #veillee-speed.vs-2 { color: #8FE3FF; border-color: rgba(143,227,255,0.6); }
    #veillee-speed.vs-3 { color: #FFD98A; border-color: rgba(255,210,120,0.7); box-shadow: 0 0 10px rgba(255,200,90,0.3); }
    #veillee-speed.vs-5 { color: #FF9A6B; border-color: rgba(255,140,90,0.85); box-shadow: 0 0 14px rgba(255,120,70,0.5); animation: vs-throb .8s ease-in-out infinite; }
    @keyframes vs-throb { 50% { box-shadow: 0 0 24px rgba(255,120,70,0.9); } }
    body.font-press #veillee-speed .vs-val { font-size: 12px !important; }
    body.font-press #veillee-speed .vs-key { font-size: 8px !important; }
  `;
  document.head.appendChild(style);
  _speedEl = document.createElement('div');
  _speedEl.id = 'veillee-speed';
  document.body.appendChild(_speedEl);
}

function _renderSpeed() {
  if (!_speedEl || !_speedState) return;
  const { val, canDown, canUp } = _speedState, pad = _inputMode === 'pad';
  const tri = (flip, on) => `<svg class="${on ? '' : 'vs-off'}" viewBox="0 0 10 10" style="transform:scaleX(${flip})"><path d="M8 1 L2 5 L8 9 Z"/></svg>`;
  _speedEl.className = val > 1 ? `vs-${val}` : '';
  _speedEl.id = 'veillee-speed';
  _speedEl.innerHTML = `${pad ? '<span class="vs-key">L2</span>' : ''}${tri(1, canDown)}<span class="vs-val">×${val}</span>${tri(-1, canUp)}${pad ? '<span class="vs-key">R2</span>' : ''}`;
}

export function setSpeed(val, canDown, canUp) {
  _buildSpeed();
  _speedState = { val, canDown, canUp };
  _speedEl.style.display = 'flex';
  _renderSpeed();
}

export function hideSpeed() { if (_speedEl) _speedEl.style.display = 'none'; _speedState = null; }

// slots : [{ name, color }] dans l'ordre des touches.
export function showAbilityBar(slots) {
  _buildBar();
  _barEl.innerHTML = '';
  _barCells = slots.map((s, i) => {
    const cell = document.createElement('div');
    cell.className = 'vab-cell';
    cell.style.setProperty('--ab-rgb', `${(s.color >> 16) & 255},${(s.color >> 8) & 255},${s.color & 255}`);
    cell.innerHTML = `<div class="vab-veil"></div><span class="vab-key">${_keyLabel(i)}</span>
                      <span class="vab-cd"></span><span class="vab-name">${s.name}</span>`;
    _barEl.appendChild(cell);
    return { veil: cell.querySelector('.vab-veil'), cd: cell.querySelector('.vab-cd'),
             key: cell.querySelector('.vab-key'), lastText: null };
  });
  _barEl.style.display = slots.length ? 'flex' : 'none';
}

// cds : [{ left, max }] — appelé chaque frame, le DOM n'est retouché que si la
// seconde affichée change (la hauteur du voile, elle, suit en continu).
export function updateAbilityBar(cds) {
  cds.forEach((c, i) => {
    const cell = _barCells[i];
    if (!cell) return;
    cell.veil.style.height = `${c.left > 0 ? (c.left / c.max) * 100 : 0}%`;
    const text = c.left > 0 ? String(Math.ceil(c.left)) : '';
    if (text !== cell.lastText) { cell.cd.textContent = text; cell.lastText = text; }
  });
}

export function hideAbilityBar() {
  if (_barEl) _barEl.style.display = 'none';
  _barCells = [];
}

// ── MESSAGES ─────────────────────────────────────────────────────────────────
// Remplace showFlash (idle.js) pour l'Observatoire : ce dernier écrit dans un
// seul élément posé sous la zone du HUD de mini-jeu — il se superposait à la
// barre de statut et un message en écrasait un autre. Ici les messages
// s'empilent sous la barre (trois au plus), entrent en glissant, sortent en
// fondu, et les plus anciens cèdent la place aux récents.
const TOAST_MS = 2600;
let _toastEl = null;

function _buildToasts() {
  if (_toastEl) return;
  const style = document.createElement('style');
  style.textContent = `
    #veillee-toasts {
      position: fixed; top: 148px; left: 50%; transform: translateX(-50%);
      display: flex; flex-direction: column; align-items: center; gap: 6px;
      z-index: 66; pointer-events: none; font-family: 'Courier New', monospace;
    }
    .vt-toast {
      padding: 6px 16px; border-radius: 3px; white-space: nowrap;
      font-size: 13px; letter-spacing: .12em; text-transform: uppercase;
      color: rgba(var(--obs-rgb),0.95);
      background: rgba(6,14,24,0.62); border: 1px solid rgba(var(--obs-rgb),0.25);
      text-shadow: 0 0 10px rgba(var(--obs-rgb),0.5);
      animation: vt-in .28s ease-out both;
    }
    .vt-toast--gold { color: #FFD98A; border-color: rgba(255,210,120,0.55); text-shadow: 0 0 12px rgba(255,200,90,0.6); }
    .vt-toast--boss { color: #FF9A8C; border-color: rgba(255,123,107,0.7); text-shadow: 0 0 12px rgba(255,90,70,0.7); font-size: 15px; }
    .vt-toast--out  { animation: vt-out .4s ease-in both; }
    @keyframes vt-in  { from { opacity: 0; transform: translateY(-10px) scale(.96); } to { opacity: 1; transform: none; } }
    @keyframes vt-out { to   { opacity: 0; transform: translateY(-6px); } }
    body.font-press .vt-toast { font-size: 9px !important; }
    body.font-press .vt-toast--boss { font-size: 11px !important; }
  `;
  document.head.appendChild(style);
  _toastEl = document.createElement('div');
  _toastEl.id = 'veillee-toasts';
  document.body.appendChild(_toastEl);
}

// kind : 'gold' (gain), 'boss', ou rien. key : un message portant la même clé
// REMPLACE le précédent (trois appuis rapides sur la vitesse n'empilent pas
// « ×2 », « ×3 », « ×5 » : seul le dernier reste).
export function toast(text, kind = '', key = '') {
  _buildToasts();
  // Un message identique déjà affiché (ramassages en rafale) est rafraîchi
  // plutôt que dupliqué.
  const same = [..._toastEl.children].find(c => !c.classList.contains('vt-toast--out') &&
    (key ? c.dataset.key === key : c.textContent === text));
  if (same) { clearTimeout(same._t); same.textContent = text; same.style.animation = 'none'; void same.offsetWidth; same.style.animation = ''; }
  const el = same ?? document.createElement('div');
  if (!same) {
    el.className = 'vt-toast' + (kind ? ` vt-toast--${kind}` : '');
    el.textContent = text;
    if (key) el.dataset.key = key;
    _toastEl.appendChild(el);
    while (_toastEl.children.length > 3) _toastEl.firstChild.remove();
  }
  el._t = setTimeout(() => {
    el.classList.add('vt-toast--out');
    setTimeout(() => el.remove(), 400);
  }, TOAST_MS);
}

export function clearToasts() { if (_toastEl) _toastEl.innerHTML = ''; }

// ── CHIFFRES FLOTTANTS ET FLASH DE DÉGÂT ─────────────────────────────────────
// « +N » qui monte au point où un ennemi vient de tomber : le gain se voit là
// où il a lieu, pas seulement dans un compteur en haut de l'écran. Plafonné —
// une vague dense ne doit pas noyer l'écran de chiffres.
const MAX_FLOATS = 14;
let _floatEl = null, _floatCount = 0;

function _buildFloat() {
  if (_floatEl) return;
  const style = document.createElement('style');
  style.textContent = `
    #veillee-floats { position: fixed; inset: 0; pointer-events: none; z-index: 64; overflow: hidden; }
    .vf-num {
      position: absolute; transform: translate(-50%, -50%); will-change: transform, opacity;
      font: 13px 'Courier New', monospace; letter-spacing: .06em; color: #FFD98A;
      text-shadow: 0 0 8px rgba(255,200,90,0.8), 0 1px 3px rgba(0,0,0,0.9);
      animation: vf-up 0.9s ease-out forwards;
    }
    .vf-num--big { font-size: 17px; color: #FFB347; }
    body.font-press .vf-num { font-size: 9px !important; }
    body.font-press .vf-num--big { font-size: 11px !important; }
    /* transform, pas margin-top : animer une marge recalcule la mise en page à chaque image. */
    @keyframes vf-up { from { opacity: 1; transform: translate(-50%, -50%); } to { opacity: 0; transform: translate(-50%, calc(-50% - 46px)); } }
    #veillee-hurt {
      position: fixed; inset: 0; pointer-events: none; z-index: 63; opacity: 0;
      background: radial-gradient(ellipse at center, rgba(255,40,30,0) 45%, rgba(255,40,30,0.55) 100%);
    }
    #veillee-hurt.on { animation: vh-flash 0.55s ease-out; }
    @keyframes vh-flash { 0% { opacity: var(--hurt, 1); } 100% { opacity: 0; } }
  `;
  document.head.appendChild(style);
  _floatEl = document.createElement('div');
  _floatEl.id = 'veillee-floats';
  document.body.appendChild(_floatEl);
  const hurt = document.createElement('div');
  hurt.id = 'veillee-hurt';
  document.body.appendChild(hurt);
}

export function floatText(text, x, y, big = false) {
  _buildFloat();
  if (_floatCount >= MAX_FLOATS) return;
  const el = document.createElement('div');
  el.className = 'vf-num' + (big ? ' vf-num--big' : '');
  el.textContent = text;
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  _floatEl.appendChild(el);
  _floatCount++;
  setTimeout(() => { el.remove(); _floatCount--; }, 900);
}

// Bord de l'écran qui rougit : la base vient d'encaisser. Plus fort pour un
// gros coup (strength 0..1) — un boss qui passe se lit au premier regard.
export function hurtFlash(strength = 0.5) {
  _buildFloat();
  const el = document.getElementById('veillee-hurt');
  el.style.setProperty('--hurt', Math.min(1, 0.45 + strength * 0.55));
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
}

// ── ÉCRAN DE FIN DE PARTIE ───────────────────────────────────────────────────
// Le moment où l'on décide de rejouer : il doit dire ce qu'on a gagné (les
// Fragments défilent), ce qui manquait (objectif d'étoile, record de vague) et
// surtout ce qui vient ensuite — un bouton Rejouer, à un appui, sans retraverser
// la plaza jusqu'à l'antenne.
let _endEl = null;
let _endKey = null;

function _buildEnd() {
  if (_endEl) return;
  const style = document.createElement('style');
  style.textContent = `
    #veillee-end {
      position: fixed; inset: 0; display: none; z-index: 75; align-items: center; justify-content: center;
      background: rgba(0,0,0,0.6); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
      font-family: 'Courier New', monospace; color: rgba(var(--obs-rgb),0.9); animation: ve-fade .5s ease both;
    }
    @keyframes ve-fade { from { opacity: 0; } to { opacity: 1; } }
    .ve-panel { width: 560px; max-width: 94vw; text-align: center; }
    .ve-title { font-size: 20px; letter-spacing: .32em; text-transform: uppercase; margin-bottom: 6px; }
    .ve-title--win  { color: #FFD98A; text-shadow: 0 0 18px rgba(255,200,90,0.6); }
    .ve-title--lose { color: #FF9A8C; text-shadow: 0 0 18px rgba(255,90,70,0.5); }
    .ve-rank { font-size: 10px; letter-spacing: .3em; text-transform: uppercase; color: rgba(var(--obs-rgb),0.5); margin-bottom: 18px; }
    .ve-stars { display: flex; justify-content: center; gap: 14px; margin-bottom: 8px; }
    .ve-star { font-size: 46px; line-height: 1; color: rgba(var(--obs-rgb),0.18); }
    .ve-star--on { color: #FFD98A; text-shadow: 0 0 20px rgba(255,200,90,0.8); animation: ve-pop .5s cubic-bezier(.2,1.6,.4,1) both; }
    @keyframes ve-pop { from { transform: scale(0); opacity: 0; } to { transform: scale(1); opacity: 1; } }
    .ve-caption { font-size: 8px; letter-spacing: .12em; color: rgba(var(--obs-rgb),0.38); margin-bottom: 20px; min-height: 10px; }
    .ve-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 26px; text-align: left; max-width: 400px; margin: 0 auto 18px; }
    .ve-stat { display: flex; justify-content: space-between; font-size: 11px; border-bottom: 1px solid rgba(var(--obs-rgb),0.1); padding-bottom: 4px; }
    .ve-stat span:first-child { color: rgba(var(--obs-rgb),0.55); }
    .ve-rewards { margin-bottom: 8px; }
    .ve-rewards:empty { display: none; }
    .ve-rw { display: inline-block; margin: 0 12px 6px; font-size: 15px; color: #FFD98A; text-shadow: 0 0 10px rgba(255,200,90,0.5);
             opacity: 0; animation: ve-fade .4s ease both; }
    .ve-rw { line-height: 1.2; }
    .ve-rw small { display: block; margin-top: 8px; font-size: 8px; letter-spacing: .14em; text-transform: uppercase; color: rgba(255,217,138,0.6); text-shadow: none; }
    .ve-note { font-size: 10px; letter-spacing: .1em; color: rgba(var(--obs-rgb),0.55); margin-bottom: 22px; }
    .ve-record { color: #FFD98A; }
    .ve-btns { display: flex; gap: 12px; justify-content: center; flex-wrap: wrap; }
    .ve-btn {
      padding: 12px 24px; font-size: 11px; letter-spacing: .16em; text-transform: uppercase; cursor: pointer;
      color: rgba(var(--obs-rgb),0.8); background: rgba(var(--obs-rgb),0.06);
      border: 1px solid rgba(var(--obs-rgb),0.3); border-radius: 4px; transition: background .2s, border-color .2s;
    }
    .ve-btn:hover { background: rgba(var(--obs-rgb),0.16); border-color: rgba(var(--obs-rgb),0.7); }
    .ve-btn--primary { color: #FFD98A; border-color: rgba(255,210,120,0.7); background: rgba(255,200,90,0.12); }
    .ve-btn--primary:hover { background: rgba(255,200,90,0.24); border-color: rgba(255,210,120,1); }
    .ve-btn--menu { opacity: .8; }
    body.font-press .ve-title { font-size: 16px !important; }
    body.font-press .ve-rank, body.font-press .ve-caption, body.font-press .ve-note,
    body.font-press .ve-stat, body.font-press .ve-rw small { font-size: 8px !important; }
    body.font-press .ve-rw { font-size: 12px !important; }
    body.font-press .ve-btn { font-size: 9px !important; }
  `;
  document.head.appendChild(style);
  _endEl = document.createElement('div');
  _endEl.id = 'veillee-end';
  document.body.appendChild(_endEl);
}

function _countUp(el, to, delayMs) {
  const t0 = performance.now() + delayMs, DUR = 700;
  const step = now => {
    const k = Math.max(0, Math.min(1, (now - t0) / DUR));
    el.textContent = `+${Math.round(to * (1 - Math.pow(1 - k, 3)))}`;
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// info : { win, rank, waves, wave, stars, caption, stats:[[label,valeur]], rewards:[{label,value}],
//          note, next (rang ou null), onReplay, onNext, onMenu, replayLabel, nextLabel, menuLabel }
export function showEndScreen(info) {
  _buildEnd();
  const stars = info.win
    ? `<div class="ve-stars">${[1, 2, 3].map(i =>
        `<span class="ve-star${i <= info.stars ? ' ve-star--on' : ''}" style="animation-delay:${0.5 + i * 0.35}s">★</span>`).join('')}</div>
       <div class="ve-caption">${info.caption}</div>`
    : '<div class="ve-caption"></div>';
  const rewards = info.rewards.map((r, i) =>
    `<span class="ve-rw" style="animation-delay:${1.9 + i * 0.25}s"><span data-to="${r.value}">+0</span><small>${r.label}</small></span>`).join('');
  _endEl.innerHTML = `<div class="ve-panel">
    <div class="ve-title ve-title--${info.win ? 'win' : 'lose'}">${info.title}</div>
    <div class="ve-rank">${info.rankLabel}</div>
    ${stars}
    <div class="ve-stats">${info.stats.map(([k, v]) => `<div class="ve-stat"><span>${k}</span><span>${v}</span></div>`).join('')}</div>
    <div class="ve-rewards">${rewards}</div>
    <div class="ve-note">${info.note}</div>
    <div class="ve-btns">
      <div class="ve-btn${info.win ? '' : ' ve-btn--primary'}" id="ve-replay">${info.replayLabel}</div>
      ${info.next ? `<div class="ve-btn ve-btn--primary" id="ve-next">${info.nextLabel}</div>` : ''}
      <div class="ve-btn ve-btn--menu" id="ve-menu">${info.menuLabel}</div>
    </div></div>`;
  _endEl.querySelectorAll('.ve-rw [data-to]').forEach((el, i) => _countUp(el, Number(el.dataset.to), 1900 + i * 250));
  const fire = fn => () => { hideEndScreen(); fn(); };
  document.getElementById('ve-replay').addEventListener('click', fire(info.onReplay));
  document.getElementById('ve-next')?.addEventListener('click', fire(info.onNext));
  document.getElementById('ve-menu').addEventListener('click', fire(info.onMenu));
  // Entrée = le bouton principal (Rang suivant après une victoire, Rejouer sinon).
  _endKey = e => {
    if (e.code !== 'Enter' || e.repeat) return;
    e.preventDefault();
    (document.getElementById('ve-next') ?? document.getElementById('ve-replay')).click();
  };
  window.addEventListener('keydown', _endKey, true);
  _endEl.style.display = 'flex';
}

export function hideEndScreen() {
  if (_endEl) _endEl.style.display = 'none';
  if (_endKey) { window.removeEventListener('keydown', _endKey, true); _endKey = null; }
}

export function isEndScreenOpen() { return _endEl?.style.display === 'flex'; }

// ── BARRE DE BOSS ────────────────────────────────────────────────────────────
// En haut, au-dessus du HUD. Deux remplissages : la vie réelle, et une traîne
// claire qui la rattrape lentement — on voit chaque coup porté au boss.
let _bossEl = null;

function _buildBoss() {
  if (_bossEl) return;
  const style = document.createElement('style');
  style.textContent = `
    #veillee-boss {
      position: fixed; top: 12px; left: 50%; transform: translateX(-50%);
      width: 340px; display: none; z-index: 66; pointer-events: none;
      font-family: 'Courier New', monospace; text-align: center;
    }
    #veillee-boss-name {
      font-size: 11px; letter-spacing: .3em; text-transform: uppercase; margin-bottom: 4px;
      color: #FF9A8C; text-shadow: 0 0 12px rgba(255,90,70,0.7);
    }
    #veillee-boss-track {
      position: relative; height: 10px; border-radius: 2px; overflow: hidden;
      background: rgba(6,14,24,0.7); border: 1px solid rgba(255,123,107,0.6);
    }
    #veillee-boss-lag, #veillee-boss-fill { position: absolute; left: 0; top: 0; bottom: 0; }
    #veillee-boss-lag  { background: rgba(255,230,210,0.7); transition: width 1s ease-out .25s; }
    #veillee-boss-fill { background: linear-gradient(90deg, #FF5A48, #FF9A6B); transition: width .12s linear; }
    body.font-press #veillee-boss-name { font-size: 9px !important; }
  `;
  document.head.appendChild(style);
  _bossEl = document.createElement('div');
  _bossEl.id = 'veillee-boss';
  _bossEl.innerHTML = `<div id="veillee-boss-name"></div>
    <div id="veillee-boss-track"><div id="veillee-boss-lag"></div><div id="veillee-boss-fill"></div></div>`;
  document.body.appendChild(_bossEl);
}

let _bossName = null;
export function updateBossBar(name, ratio) {
  _buildBoss();
  if (_bossEl.style.display !== 'block') {
    // À l'apparition : pas de traîne qui « rattrape » depuis zéro.
    _bossEl.style.display = 'block';
    document.getElementById('veillee-boss-lag').style.transition = 'none';
    document.getElementById('veillee-boss-lag').style.width = '100%';
    void _bossEl.offsetWidth;
    document.getElementById('veillee-boss-lag').style.transition = '';
  }
  if (name !== _bossName) { document.getElementById('veillee-boss-name').textContent = name; _bossName = name; }
  const pct = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
  document.getElementById('veillee-boss-fill').style.width = pct;
  document.getElementById('veillee-boss-lag').style.width  = pct;
}

export function hideBossBar() {
  if (_bossEl) _bossEl.style.display = 'none';
  _bossName = null;
}

// ── CHOIX DE VOIE ────────────────────────────────────────────────────────────
// Petit panneau centré, ouvert au passage du niveau 2 d'une tourelle. Il met la
// partie en pause comme n'importe quel menu (cf index.js/_paused).
let _branchEl = null;
let _onPick   = null;
// Le panneau s'ouvre sur un appui de E : il faut attendre le relâchement de
// cette même touche avant d'écouter, sinon il se refermerait dans la foulée.
let _cancelArmed = false;

function _buildBranch() {
  if (_branchEl) return;
  const style = document.createElement('style');
  style.textContent = `
    #veillee-branch {
      position: fixed; inset: 0; display: none; z-index: 70; /* au-dessus du message central (65) */
      background: rgba(0,0,0,0.72); backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      align-items: center; justify-content: center;
      font-family: 'Courier New', monospace; color: rgba(var(--obs-rgb),0.88);
    }
    #veillee-branch-panel { text-align: center; }
    #veillee-branch-title { font-size: 13px; letter-spacing: .3em; text-transform: uppercase; margin-bottom: 4px; }
    #veillee-branch-hint  { font-size: 9px; letter-spacing: .15em; color: rgba(var(--obs-rgb),0.35); margin-bottom: 24px; }
    #veillee-branch-rows  { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; max-width: 860px; margin: 0 auto; }
    .vb-opt {
      width: 190px; padding: 18px 14px;
      background: rgba(var(--obs-rgb),0.05);
      border: 1px solid rgba(var(--obs-rgb),0.18);
      border-radius: 4px; cursor: pointer;
      transition: border-color .2s, background .2s;
    }
    .vb-opt:hover { border-color: rgba(var(--obs-rgb),0.6); background: rgba(var(--obs-rgb),0.12); }
    .vb-opt--locked, .vb-opt--locked:hover {
      opacity: .4; cursor: default; border-style: dashed;
      border-color: rgba(var(--obs-rgb),0.18); background: rgba(var(--obs-rgb),0.05);
    }
    .vb-lock { font-size: 8px; letter-spacing: .12em; text-transform: uppercase; color: rgba(255,217,138,0.9); margin-top: 10px; }
    body.font-press .vb-lock { font-size: 8px !important; }
    .vb-name   { font-size: 12px; letter-spacing: .12em; color: rgba(var(--obs-rgb),0.9); }
    .vb-effect { font-size: 9px; letter-spacing: .04em; color: rgba(var(--obs-rgb),0.45); margin-top: 8px; line-height: 1.5; }
    body.font-press #veillee-branch-title { font-size: 12px !important; }
    body.font-press #veillee-branch-hint  { font-size: 8px !important; }
    body.font-press .vb-name   { font-size: 8px !important; }
    body.font-press .vb-effect { font-size: 8px !important; }
  `;
  document.head.appendChild(style);

  _branchEl = document.createElement('div');
  _branchEl.id = 'veillee-branch';
  _branchEl.innerHTML = `
    <div id="veillee-branch-panel">
      <div id="veillee-branch-title"></div>
      <div id="veillee-branch-hint"></div>
      <div id="veillee-branch-rows"></div>
    </div>
  `;
  document.body.appendChild(_branchEl);

  let lastHover = null;
  const SEL = '.vb-opt:not(.vb-opt--locked)';
  _branchEl.addEventListener('mouseover', e => {
    const el = e.target.closest(SEL);
    if (el && el !== lastHover) playHoverClick();
    lastHover = el;
  });
  _branchEl.addEventListener('mouseleave', () => { lastHover = null; });
  _branchEl.addEventListener('click', e => { if (e.target.closest(SEL)) playValidateClick(); });
}

export function showBranchChoice(title, options, onPick) {
  _buildBranch();
  _onPick = onPick;
  document.getElementById('veillee-branch-title').textContent = title;
  document.getElementById('veillee-branch-hint').textContent  = VEILLEE.branchHint;
  const rows = document.getElementById('veillee-branch-rows');
  rows.innerHTML = '';
  options.forEach(opt => {
    const el = document.createElement('div');
    el.className = 'vb-opt' + (opt.locked ? ' vb-opt--locked' : '');
    el.innerHTML = `<div class="vb-name">${opt.label}</div><div class="vb-effect">${opt.effect}</div>` +
                   (opt.locked ? `<div class="vb-lock">${VEILLEE.branchLocked}</div>` : '');
    rows.appendChild(el);
    if (opt.locked) return; // visible pour montrer ce qui reste à débloquer, pas cliquable
    el.addEventListener('click', () => {
      // On capture le callback AVANT de fermer : hideBranchChoice() remet
      // _onPick à null, et l'appeler après l'aurait donc perdu en route.
      const pick = _onPick;
      hideBranchChoice();
      if (pick) pick(opt.id);
    });
  });
  _branchEl.style.display = 'flex';
  _cancelArmed = false;
  window.addEventListener('keyup', _branchKeyUp);
  window.addEventListener('keydown', _branchKeyDown);
}

function _branchKeyUp(e) {
  if (e.code === 'KeyE') _cancelArmed = true;
}

// Annuler ne coûte rien : le signal n'est débité qu'au moment du choix.
function _branchKeyDown(e) {
  if (e.code === 'Escape' || (e.code === 'KeyE' && _cancelArmed)) hideBranchChoice();
}

export function hideBranchChoice() {
  if (_branchEl) _branchEl.style.display = 'none';
  window.removeEventListener('keyup', _branchKeyUp);
  window.removeEventListener('keydown', _branchKeyDown);
  _cancelArmed = false;
  _onPick = null;
}

export function isBranchChoiceOpen() {
  return _branchEl?.style.display === 'flex';
}
