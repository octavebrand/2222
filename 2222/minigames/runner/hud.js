import { createHudSlot, removeHudSlot } from '../index.js';

let _slot        = null;
let _speedEl     = null;
let _lapEl       = null;
let _comboEl     = null;
let _shieldEl    = null;
let _resultEl    = null;
let _flashTimer  = 0;
let _nearTimer   = 0;
let _boostTimer  = 0;
let _lastSpeed   = -1;
let _lastLaps    = -1;
let _lastCombo   = -1;
let _lastShield  = null;

export function initRaceHUD() {
  _flashTimer = _nearTimer = _boostTimer = 0;
  _lastSpeed  = _lastLaps = _lastCombo = -1;
  createHudSlot('runner',
    `<div id="mg-runner-speed" style="font-size:2em;font-weight:bold;line-height:1">0</div>` +
    `<div class="mg-label">km/h</div>` +
    `<div id="mg-runner-laps" style="margin-top:6px;opacity:0.7;font-size:0.85em">LAP 0</div>` +
    `<div id="mg-runner-combo" style="margin-top:4px;font-size:0.75em;color:#00DDFF;opacity:0;transition:opacity 0.25s"></div>` +
    `<div id="mg-runner-shield" style="margin-top:4px;font-size:0.75em;color:#88DDFF;opacity:0;transition:opacity 0.3s">◈ SHIELD</div>`
  );
  _slot     = document.getElementById('mg-runner');
  _speedEl  = document.getElementById('mg-runner-speed');
  _lapEl    = document.getElementById('mg-runner-laps');
  _comboEl  = document.getElementById('mg-runner-combo');
  _shieldEl = document.getElementById('mg-runner-shield');
}

export function flashHit()      { _flashTimer = 0.5; }
export function flashNearMiss() { _nearTimer  = 0.35; }
export function flashBoost()    { _boostTimer = 0.4; }

export function updateRaceHUD(dt, speed, laps, comboMult = 1, shieldActive = false) {
  // Fond coloré selon événement (priorité : hit > boost > near-miss)
  if (_flashTimer > 0) {
    _flashTimer -= dt;
    const t = Math.max(0, _flashTimer / 0.5);
    if (_slot) _slot.style.background = `rgba(255,0,60,${(t * 0.5).toFixed(2)})`;
  } else if (_boostTimer > 0) {
    _boostTimer -= dt;
    const t = Math.max(0, _boostTimer / 0.4);
    if (_slot) _slot.style.background = `rgba(255,160,0,${(t * 0.45).toFixed(2)})`;
  } else if (_nearTimer > 0) {
    _nearTimer -= dt;
    const t = Math.max(0, _nearTimer / 0.35);
    if (_slot) _slot.style.background = `rgba(0,210,255,${(t * 0.3).toFixed(2)})`;
  } else if (_slot && _slot.style.background !== '') {
    _slot.style.background = '';
  }

  const spd = Math.floor(speed * 10);
  if (_speedEl && spd !== _lastSpeed) { _speedEl.textContent = spd; _lastSpeed = spd; }
  if (_lapEl   && laps !== _lastLaps) { _lapEl.textContent = `LAP ${laps}`;  _lastLaps = laps; }

  // Multiplicateur de combo
  if (_comboEl && comboMult !== _lastCombo) {
    _lastCombo = comboMult;
    if (comboMult > 1) {
      _comboEl.textContent  = `x${comboMult.toFixed(1)} COMBO`;
      _comboEl.style.opacity = '1';
    } else {
      _comboEl.style.opacity = '0';
    }
  }
  if (_shieldEl && shieldActive !== _lastShield) {
    _lastShield = shieldActive;
    _shieldEl.style.opacity = shieldActive ? '1' : '0';
  }
}

export function showRaceResult(score, isNew, candies, multiplier, onDismiss) {
  _resultEl = document.createElement('div');
  Object.assign(_resultEl.style, {
    position: 'fixed', inset: '0',
    display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center',
    background: 'rgba(0,0,0,0.78)',
    color: '#fff', fontFamily: 'monospace',
    letterSpacing: '0.05em', zIndex: '9999',
  });

  const recordLine = isNew
    ? `<div style="color:#FFD700;font-size:0.85em;margin-bottom:18px;letter-spacing:0.2em">NOUVEAU RECORD</div>`
    : `<div style="font-size:0.75em;opacity:0.35;margin-bottom:18px">pas de nouveau record</div>`;

  const comboLine = multiplier > 1
    ? `<div style="opacity:0.65;font-size:0.8em;margin-bottom:6px;letter-spacing:0.15em">COMBO x${multiplier.toFixed(1)}</div>`
    : '';

  _resultEl.innerHTML = `
    <div style="font-size:0.65em;opacity:0.4;letter-spacing:0.35em;margin-bottom:20px">F I N I S H</div>
    <div style="font-size:4em;font-weight:bold;line-height:1">${score.toFixed(2)}</div>
    <div style="font-size:0.75em;opacity:0.45;letter-spacing:0.25em;margin-bottom:20px">LAPS</div>
    ${recordLine}
    ${comboLine}
    <div style="font-size:1.5em;font-weight:bold">+${candies.toLocaleString('fr-FR')} candies</div>
    <div style="margin-top:40px;font-size:0.6em;opacity:0.25;letter-spacing:0.3em">APPUIE SUR UNE TOUCHE</div>
  `;

  document.body.appendChild(_resultEl);

  const dismiss = () => {
    document.removeEventListener('keydown', dismiss);
    _resultEl?.remove();
    _resultEl = null;
    onDismiss();
  };
  setTimeout(() => document.addEventListener('keydown', dismiss), 400);
}

export function disposeRaceHUD() {
  _flashTimer = _nearTimer = _boostTimer = 0;
  _slot = _speedEl = _lapEl = _comboEl = _shieldEl = null;
  _lastSpeed = _lastLaps = _lastCombo = -1; _lastShield = null;
  _resultEl?.remove(); _resultEl = null;
  removeHudSlot('runner');
}
