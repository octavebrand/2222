import { createHudSlot, updateHudSlot, removeHudSlot } from '../index.js';
import { VEILLEE } from '../../dialogues.js';

let _hintEl   = null; // rappel discret en bas d'écran
let _promptEl = null; // message central : départ, puis résultat de la vague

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
      text-transform: uppercase; text-align: center;
      color: rgba(var(--obs-rgb),0.72); z-index: 65; pointer-events: none;
      text-shadow: 0 1px 3px rgba(0,0,0,0.85);
      opacity: 0; transition: opacity 1.4s ease;
    }
    #veillee-hint.visible { opacity: 1; }
    body.font-press #veillee-hint { font-size: 6px !important; }
    #veillee-prompt {
      position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
      font: 15px 'Courier New', monospace; letter-spacing: .18em;
      text-transform: uppercase; text-align: center;
      color: rgba(var(--obs-rgb),0.9); z-index: 65; pointer-events: none;
      text-shadow: 0 0 20px rgba(var(--obs-rgb),0.6), 0 2px 6px rgba(0,0,0,0.85);
      opacity: 0; transition: opacity 1.4s ease;
    }
    #veillee-prompt.visible { opacity: 1; }
    body.font-press #veillee-prompt { font-size: 9px !important; }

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
      background: rgba(6,14,24,0.5);
      padding: 3px 12px;
      border-radius: 3px;
      border: 1px solid rgba(var(--obs-rgb),0.12);
      backdrop-filter: blur(2px);
      -webkit-backdrop-filter: blur(2px);
    }
    body.font-press #mg-veillee-status .mg-label,
    body.font-press #mg-veillee-action .mg-label { font-size: 8px !important; }
  `;
  document.head.appendChild(style);

  _hintEl = document.createElement('div');
  _hintEl.id = 'veillee-hint';
  _hintEl.textContent = VEILLEE.quitHint;
  document.body.appendChild(_hintEl);

  _promptEl = document.createElement('div');
  _promptEl.id = 'veillee-prompt';
  document.body.appendChild(_promptEl);
}

export function showFrame() {
  _build();
  _hintEl.classList.add('visible');
}

export function hideFrame() {
  if (_hintEl)   _hintEl.classList.remove('visible');
  if (_promptEl) _promptEl.classList.remove('visible');
}

export function showPrompt(text) {
  _build();
  _promptEl.textContent = text;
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
      position: fixed; inset: 0; display: none; z-index: 60;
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
    .vb-name   { font-size: 12px; letter-spacing: .12em; color: rgba(var(--obs-rgb),0.9); }
    .vb-effect { font-size: 9px; letter-spacing: .04em; color: rgba(var(--obs-rgb),0.45); margin-top: 8px; line-height: 1.5; }
    body.font-press #veillee-branch-title { font-size: 8px !important; }
    body.font-press #veillee-branch-hint  { font-size: 6px !important; }
    body.font-press .vb-name   { font-size: 7px !important; }
    body.font-press .vb-effect { font-size: 6px !important; }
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
    el.className = 'vb-opt';
    el.innerHTML = `<div class="vb-name">${opt.label}</div><div class="vb-effect">${opt.effect}</div>`;
    el.addEventListener('click', () => {
      // On capture le callback AVANT de fermer : hideBranchChoice() remet
      // _onPick à null, et l'appeler après l'aurait donc perdu en route.
      const pick = _onPick;
      hideBranchChoice();
      if (pick) pick(opt.id);
    });
    rows.appendChild(el);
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
