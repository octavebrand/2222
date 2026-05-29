// Mini-jeu : Mémoire — mémoriser l'ordre d'allumage d'une séquence de boules et la reproduire.
import { getTokens, addTokens, showFlash } from '../idle.js';
import { calcCandyReward, fmtNumber } from './index.js';

const SHOW_DURATION = 1.5;   // s — chaque boule allumée
const SHOW_GAP      = 0.35;  // s — pause entre deux boules
const INPUT_TIMEOUT = 25.0;  // s — temps max pour compléter
const TOUCH_RADIUS  = 1;

const ZONE_RADII = [20, 45, Infinity]; // rayon par série (centre = 0,0)

const S_SHOWING = 0;
const S_INPUT   = 1;
const S_DONE    = 2;

// HUD minimal dans le coin supérieur droit — créé une fois
const _hudEl = (() => {
  const el = document.createElement('div');
  el.style.cssText = [
    'position:fixed', 'top:20px', 'right:24px',
    'font:11px "Courier New",monospace', 'letter-spacing:.25em',
    'color:rgba(255,240,200,.45)', 'pointer-events:none',
    'z-index:10', 'display:none',
  ].join(';');
  document.body.appendChild(el);
  return el;
})();

let _allBalls     = [];
let _balls        = [];
let _sequence     = [];
let _seqLen       = 3;
let _level        = 0;
let _series       = 0;
let _cycleIdx     = 0;
let _showPhase    = 'on';
let _showTimer    = 0;
let _nextIdx      = 0;
let _touchedCount = 0;
let _inputTimer   = 0;
let _state        = S_SHOWING;
let _doneTimer    = 0;
let _active       = false;

function _updateActiveBalls() {
  const r = ZONE_RADII[Math.min(_series, ZONE_RADII.length - 1)];
  _balls = r === Infinity
    ? _allBalls
    : _allBalls.filter(b => {
        const x = b.position.x, z = b.position.z;
        return Math.sqrt(x * x + z * z) <= r;
      });
  if (_balls.length < _seqLen) _balls = _allBalls;
}

export function load(balls) {
  _allBalls = balls;
  _seqLen   = 3;
  _level    = 0;
  _series   = 0;
  _active   = true;
  _startShowing();
}

function _startShowing() {
  _updateActiveBalls();
  _buildSequence();
  _cycleIdx  = 0;
  _showPhase = 'on';
  _showTimer = SHOW_DURATION;
  _state     = S_SHOWING;
  _light(_balls[_sequence[0]]);
  _setHud(`0/${_seqLen}`);
}

function _buildSequence() {
  _sequence = Array.from({ length: _balls.length }, (_, i) => i)
    .sort(() => Math.random() - 0.5)
    .slice(0, _seqLen);
}

export function update(dt, playerPos) {
  if (!_active) return;

  if (_state === S_SHOWING) {
    _showTimer -= dt;
    if (_showTimer <= 0) {
      if (_showPhase === 'on') {
        _dim(_balls[_sequence[_cycleIdx]]);
        _showPhase = 'off';
        _showTimer = SHOW_GAP;
      } else {
        _cycleIdx  = (_cycleIdx + 1) % _seqLen;
        _showPhase = 'on';
        _showTimer = SHOW_DURATION;
        _light(_balls[_sequence[_cycleIdx]]);
      }
    }

    // Toucher n'importe quelle boule de la séquence → démarre l'input
    for (let i = 0; i < _seqLen; i++) {
      const b  = _balls[_sequence[i]];
      const dx = playerPos.x - b.position.x;
      const dz = playerPos.z - b.position.z;
      if (Math.sqrt(dx * dx + dz * dz) < TOUCH_RADIUS) {
        _dim(_balls[_sequence[_cycleIdx]]); // éteindre la boule en cours
        _startInput(i);
        return;
      }
    }

  } else if (_state === S_INPUT) {
    _inputTimer -= dt;
    if (_inputTimer <= 0) { _onFail(); return; }

    const target = _balls[_sequence[_nextIdx]];
    const dx     = playerPos.x - target.position.x;
    const dz     = playerPos.z - target.position.z;
    if (Math.sqrt(dx * dx + dz * dz) < TOUCH_RADIUS) {
      // Bref flash de confirmation
      _light(target);
      const captured = target;
      setTimeout(() => { if (_active) _dim(captured); }, 280);

      _touchedCount++;
      if (_touchedCount >= _seqLen) {
        _onSuccess();
      } else {
        _nextIdx = (_nextIdx + 1) % _seqLen;
        _setHud(`${_touchedCount}/${_seqLen}`);
      }
    }

  } else if (_state === S_DONE) {
    _doneTimer -= dt;
    if (_doneTimer <= 0) _startShowing();
  }
}

function _startInput(touchedPos) {
  _touchedCount = 1;
  _nextIdx      = (touchedPos + 1) % _seqLen;
  _inputTimer   = INPUT_TIMEOUT;
  _state        = S_INPUT;
  _setHud(`1/${_seqLen}`);
}

function _onSuccess() {
  const reward = calcCandyReward(getTokens(), _level, _series);
  addTokens(reward);
  showFlash(`séquence !  +${fmtNumber(reward)}`, true);
  _level++;
  if (_level >= 6) { _level = 0; _series++; }
  _seqLen    = 3 + _level;
  _state     = S_DONE;
  _doneTimer = 2.5;
  _setHud('✓');
}

function _onFail() {
  showFlash('perdu', false);
  _level  = 0;
  _seqLen = 3;
  _state  = S_DONE;
  _doneTimer = 1.5;
  _setHud('');
}

function _setHud(text) {
  _hudEl.textContent    = text;
  _hudEl.style.display  = text ? 'block' : 'none';
}

// ── VISUELS ───────────────────────────────────────────────────────────────────

function _light(ball) {
  ball.material.emissive.set(ball.material.color);
  ball.material.emissiveIntensity = 1.1;
  ball.scale.setScalar(1.4);
}

function _dim(ball) {
  ball.material.emissive.set(0x000000);
  ball.material.emissiveIntensity = 0;
  ball.scale.setScalar(1);
}

export function stop() {
  if (!_active) return;
  _sequence.forEach(idx => _dim(_balls[idx]));
  _sequence = [];
  _allBalls = [];
  _balls    = [];
  _active   = false;
  _setHud('');
}
