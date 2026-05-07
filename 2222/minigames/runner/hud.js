import { createHudSlot, removeHudSlot } from '../index.js';

let _slot      = null;
let _speedEl   = null;
let _lapEl     = null;
let _flashTimer = 0;
let _lastSpeed = -1;
let _lastLaps  = -1;

export function initRaceHUD() {
  _flashTimer = 0;
  _lastSpeed  = -1;
  _lastLaps   = -1;
  createHudSlot('runner',
    `<div id="mg-runner-speed" style="font-size:2em;font-weight:bold;line-height:1">0</div>` +
    `<div class="mg-label">km/h</div>` +
    `<div id="mg-runner-laps" style="margin-top:6px;opacity:0.7;font-size:0.85em">LAP 0</div>`
  );
  // Cache les refs une seule fois après création du DOM
  _slot    = document.getElementById('mg-runner');
  _speedEl = document.getElementById('mg-runner-speed');
  _lapEl   = document.getElementById('mg-runner-laps');
}

export function flashHit() { _flashTimer = 0.5; }

export function updateRaceHUD(dt, speed, laps) {
  // Flash rouge sur collision
  if (_flashTimer > 0) {
    _flashTimer -= dt;
    const t = Math.max(0, _flashTimer / 0.5);
    if (_slot) _slot.style.background = `rgba(255,0,60,${(t * 0.5).toFixed(2)})`;
  } else if (_slot && _slot.style.background !== '') {
    _slot.style.background = '';
  }

  // Mise à jour textContent seulement si la valeur change
  const spd = Math.floor(speed * 10);
  if (_speedEl && spd !== _lastSpeed) { _speedEl.textContent = spd; _lastSpeed = spd; }
  if (_lapEl   && laps !== _lastLaps) { _lapEl.textContent = `LAP ${laps}`;  _lastLaps = laps; }
}

export function disposeRaceHUD() {
  _flashTimer = 0;
  _slot = _speedEl = _lapEl = null;
  _lastSpeed = _lastLaps = -1;
  removeHudSlot('runner');
}
