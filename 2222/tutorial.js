// Mini-tuto du prologue : nouvelle partie dans la forêt, une consigne à la fois
// dans une bulle au-dessus de la sonde (worldHint.js, même écriture que « Touche P
// pour utiliser le module photo »), validée quand le joueur fait l'action. Pas persisté : un joueur
// qui quitte en cours de tuto ne le revoit pas en "Continuer".
import { getPlayer, isGliding, isSprinting } from './player.js';
import { activeHeightFn, currentLevel, isLevelLoading } from './levelManager.js';
import { upgrades, isPrologueOver, isShopOpen } from './idle.js';
import { LV } from './levelIds.js';
import { TUTORIAL } from './dialogues.js';
import { makeWorldHint } from './worldHint.js';
import { isCinematicPlaying } from './cinematics/index.js';
import { isDanceActive } from './minigames/dance.js';

const STEPS       = ['move', 'jump', 'multi', 'glide', 'sprint', 'sonar', 'talk'];
const FIRST_DELAY = 7;    // après le monologue d'arrivée, pour ne pas le chevaucher
const MIN_SHOW    = 1.2;  // une consigne déjà "faite" ne doit pas juste clignoter
const GAP         = 0.9;  // pause entre deux consignes (fondu compris)
const TALK_SHOW   = 7;    // dernière consigne : aucun PNJ garanti à portée, juste affichée

let _hint = null;
let _active = false, _step = 0, _wait = 0, _shownT = -1, _holdT = 0, _dist = 0, _lastX = 0, _lastZ = 0, _sonar = false;

// e.code désigne la position physique (KeyW = Z en AZERTY) : on lit le vrai
// caractère quand le navigateur le permet (Chrome), sinon on devine par la langue.
let _layout = null;
navigator.keyboard?.getLayoutMap?.().then(m => { _layout = m; }).catch(() => {});

// Exporté : le tuto de la danse (minigames/dance.js) nomme les touches pareil
export function keyLabels() { return _labels(); }

function _labels() {
  if (navigator.getGamepads?.().some(Boolean)) return TUTORIAL.pad;
  const az  = navigator.language?.startsWith('fr');
  const key = (code, qwerty, azerty) => (_layout?.get(code) ?? (az ? azerty : qwerty)).toUpperCase();
  return {
    ...TUTORIAL.keys,
    move:  key('KeyW', 'w', 'z') + key('KeyA', 'a', 'q') + key('KeyS', 's', 's') + key('KeyD', 'd', 'd'),
    sonar: key('KeyQ', 'q', 'a'),
    talk:  key('KeyE', 'e', 'e'),
  };
}

function _build() {
  if (!_hint) _hint = makeWorldHint();
}

// KeyQ = sonar (main.js) ; Triangle à la manette dispatche aussi KeyQ (player.js).
window.addEventListener('keydown', e => { if (e.code === 'KeyQ') _sonar = true; });

export function startTutorial() {
  _build();
  _active = true; _step = 0; _wait = FIRST_DELAY; _shownT = -1;
}

function _hide() { _hint?.hide(); }

function _blocked() {
  return currentLevel !== LV.FOREST || isLevelLoading() || isShopOpen || isCinematicPlaying() || isDanceActive() ||
         document.getElementById('dialogue')?.classList.contains('visible');
}

function _done(id, dt) {
  const p = getPlayer().position;
  const above = p.y - activeHeightFn(p.x, p.z);
  if (id === 'move')   { _dist += Math.hypot(p.x - _lastX, p.z - _lastZ); _lastX = p.x; _lastZ = p.z; return _dist > 8; }
  if (id === 'jump')   return above > 0.8;
  if (id === 'multi')  return above > 4;   // un seul saut plafonne vers 1.5u
  if (id === 'glide')  { _holdT = isGliding()   ? _holdT + dt : 0; return _holdT > 0.5; }
  if (id === 'sprint') { _holdT = isSprinting() ? _holdT + dt : 0; return _holdT > 0.5; }
  if (id === 'sonar')  return _sonar;
  if (id === 'talk')   return _shownT > TALK_SHOW;
  return true;
}

export function updateTutorial(dt) {
  if (!_active) return;
  // Le prologue fini, planer/sauter ×11 n'est plus possible : consignes caduques.
  if (isPrologueOver()) { _active = false; _hide(); return; }
  if (_blocked()) { _hide(); if (_shownT >= 0) _shownT = 0; return; }

  if (_wait > 0) { _wait -= dt; return; }

  const id = STEPS[_step];
  if (_shownT < 0) {
    const p = getPlayer().position;
    _shownT = 0; _holdT = 0; _dist = 0; _lastX = p.x; _lastZ = p.z; _sonar = false;
    _hint.setText(TUTORIAL[id](_labels(), 1 + upgrades.extraJumps));
  }
  _hint.show();
  _shownT += dt;

  if (_done(id, dt) && _shownT > MIN_SHOW) {
    _hide();
    _shownT = -1; _wait = GAP;
    if (++_step >= STEPS.length) _active = false;
  }
}
