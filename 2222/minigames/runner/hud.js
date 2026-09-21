// HUD de course. Contrairement aux autres mini-jeux il ne passe pas par
// createHudSlot : le conteneur partagé est une colonne centrée en haut de
// l'écran, or une course a besoin des quatre coins. Et son transform CSS fait
// qu'un position:fixed enfant s'y ancre au lieu de s'ancrer au viewport.
import { fmtLapTime } from './circuits.js';

let _root = null;
let _els  = {};
let _flashTimer = 0, _nearTimer = 0, _boostTimer = 0;
let _last = {};

const PANEL = 'background:rgba(6,8,16,.55);border:1px solid rgba(255,255,255,.10);' +
              'border-radius:3px;padding:8px 12px;backdrop-filter:blur(3px)';
const SHADOW = 'text-shadow:0 2px 6px rgba(0,0,0,.9),0 0 2px rgba(0,0,0,1)';
const LABEL  = `font-size:9px;letter-spacing:.28em;opacity:.55;margin-top:4px;${SHADOW}`;

export function initRaceHUD() {
  disposeRaceHUD();
  _flashTimer = _nearTimer = _boostTimer = 0;
  _last = {};

  _root = document.createElement('div');
  _root.id = 'race-hud';
  Object.assign(_root.style, {
    position: 'fixed', inset: '0', zIndex: '60',
    pointerEvents: 'none', color: '#fff',
  });
  _root.innerHTML = `
    <div id="rh-flash" style="position:absolute;inset:0;opacity:0;transition:opacity .12s"></div>

    <div style="position:absolute;top:18px;right:24px;${PANEL};text-align:right">
      <div id="rh-lap"  style="font-size:22px;font-weight:bold;line-height:1.1;${SHADOW}">TOUR 1</div>
      <div id="rh-time" style="font-size:13px;opacity:.7;margin-top:5px;${SHADOW}">0:00</div>
    </div>

    <div id="rh-scorebox" style="position:absolute;top:18px;left:50%;transform:translateX(-50%);
         ${PANEL};text-align:center;display:none">
      <div id="rh-score" style="font-size:34px;font-weight:bold;line-height:1;${SHADOW}">0</div>
      <div id="rh-rank"  style="${LABEL}">SPORES</div>
    </div>

    <div style="position:absolute;bottom:22px;right:24px;${PANEL};text-align:right">
      <div id="rh-speed" style="font-size:40px;font-weight:bold;line-height:1;${SHADOW}">0</div>
      <div style="${LABEL}">KM/H</div>
    </div>

    <div style="position:absolute;bottom:22px;left:20px;${PANEL};text-align:left;min-width:168px">
      <div style="display:flex;align-items:center;gap:9px">
        <div style="flex:1;height:11px;background:rgba(255,255,255,.13);border-radius:2px;overflow:hidden">
          <div id="rh-boostfill" style="height:100%;width:0%;background:#66EEFF;transition:width .1s linear"></div>
        </div>
        <div id="rh-boostkey" style="font-size:12px;font-weight:bold;opacity:.5;${SHADOW}">=</div>
      </div>
      <div id="rh-boostlbl" style="${LABEL}">BOOST</div>
      <div id="rh-shoot"  style="font-size:11px;opacity:.5;margin-top:7px;display:none;${SHADOW}">ù — TIR</div>
      <div id="rh-combo"  style="font-size:12px;color:#00DDFF;margin-top:6px;opacity:0;transition:opacity .25s;${SHADOW}"></div>
      <div id="rh-shield" style="font-size:12px;color:#88DDFF;margin-top:4px;opacity:0;transition:opacity .3s;${SHADOW}">◈ BOUCLIER</div>
    </div>
  `;
  document.body.appendChild(_root);
  for (const k of ['flash','lap','time','scorebox','score','rank','speed','boostfill','boostkey','boostlbl','shoot','combo','shield'])
    _els[k] = _root.querySelector(`#rh-${k}`);
}

export function flashHit()      { _flashTimer = 0.5; }
export function flashNearMiss() { _nearTimer  = 0.35; }
export function flashBoost()    { _boostTimer = 0.4; }
export function flashSteal()    { _flashTimer = 0.45; }
export function flashPickup()   { _nearTimer  = 0.22; }

function _set(key, value, apply) {
  if (_last[key] === value) return;
  _last[key] = value;
  apply(value);
}

function _clock(s) {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

export function updateRaceHUD(dt, speed, laps, comboMult = 1, shieldActive = false, timeLeft = 0, alt = null,
                              boostGauge = 0, boosting = false) {
  if (!_root) return;

  // Voile plein écran plutôt qu'un fond de bloc : un choc doit se voir même si
  // le regard est sur la piste, pas dans un coin du HUD.
  let veil = '';
  if (_flashTimer > 0)      { _flashTimer -= dt; veil = `rgba(255,0,60,${(_flashTimer / 0.5 * 0.22).toFixed(3)})`; }
  else if (_boostTimer > 0) { _boostTimer -= dt; veil = `rgba(255,180,0,${(_boostTimer / 0.4 * 0.16).toFixed(3)})`; }
  else if (_nearTimer > 0)  { _nearTimer  -= dt; veil = `rgba(0,220,255,${(_nearTimer / 0.35 * 0.14).toFixed(3)})`; }
  _els.flash.style.background = veil;
  _els.flash.style.opacity    = veil ? '1' : '0';

  _set('speed', Math.floor(speed * 10), v => { _els.speed.textContent = v; });

  if (alt) {
    _els.scorebox.style.display = 'block';
    _els.shoot.style.display    = 'block';
    _set('score', alt.score, v => { _els.score.textContent = v; });
    _set('rank', alt.rank, v => {
      _els.rank.textContent  = `SPORES · ${v}${v === 1 ? 'ER' : 'E'}`;
      _els.score.style.color = v === 1 ? '#FFD700' : '#fff';
    });
    _set('lap',  alt.lapText, v => { _els.lap.textContent  = v; });
    _set('time', Math.ceil(alt.timeText), () => { _els.time.textContent = _clock(alt.timeText); });
  } else {
    _set('lap', laps, v => { _els.lap.textContent = `TOUR ${v + 1}`; });
    _set('time', Math.ceil(timeLeft), v => {
      _els.time.textContent = _clock(timeLeft);
      _els.time.style.color = v <= 10 ? '#FF4466' : '';
    });
  }

  const bg = Math.round(boostGauge * 100);
  _set('boost', bg, v => {
    _els.boostfill.style.width      = `${v}%`;
    _els.boostfill.style.background = v >= 100 ? '#FFEE55' : '#66EEFF';
  });
  _set('boostState', boosting ? 2 : bg >= 100 ? 1 : 0, v => {
    _els.boostlbl.textContent   = v === 2 ? 'BOOST ACTIF' : v === 1 ? 'BOOST PRÊT' : 'BOOST';
    _els.boostlbl.style.opacity = v ? '1' : '.55';
    _els.boostlbl.style.color   = v ? '#FFEE55' : '';
    _els.boostkey.style.opacity = v === 1 ? '1' : '.5';
  });

  _set('combo', comboMult, v => {
    _els.combo.textContent  = v > 1 ? `x${v.toFixed(1)} COMBO` : '';
    _els.combo.style.opacity = v > 1 ? '1' : '0';
  });
  _set('shield', shieldActive, v => { _els.shield.style.opacity = v ? '1' : '0'; });
}

export function showRaceResult(r, onDismiss) {
  const el = document.createElement('div');
  Object.assign(el.style, {
    position: 'fixed', inset: '0', display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center',
    background: 'rgba(0,0,0,0.82)', color: '#fff', fontFamily: 'monospace',
    letterSpacing: '0.05em', zIndex: '9999',
  });

  const records = [
    r.newScore   ? 'RECORD DE TOURS'          : null,
    r.newBestLap ? 'RECORD DU MEILLEUR TOUR'  : null,
  ].filter(Boolean);

  el.innerHTML = `
    <div style="font-size:0.65em;opacity:0.4;letter-spacing:0.35em;margin-bottom:20px">A R R I V É E</div>
    <div style="font-size:4em;font-weight:bold;line-height:1">${r.laps.toFixed(2)}</div>
    <div style="font-size:0.75em;opacity:0.45;letter-spacing:0.25em;margin-bottom:14px">TOURS</div>
    <div style="font-size:0.8em;opacity:0.55;letter-spacing:0.15em;margin-bottom:4px">MEILLEUR TOUR ${fmtLapTime(r.bestLap)}</div>
    <div style="font-size:0.8em;opacity:0.55;letter-spacing:0.15em;margin-bottom:18px">PERFORMANCE ${Math.round(r.perf * 100)}%</div>
    ${records.length
      ? `<div style="color:#FFD700;font-size:0.85em;margin-bottom:18px;letter-spacing:0.2em">${records.join(' · ')}</div>`
      : `<div style="font-size:0.75em;opacity:0.35;margin-bottom:18px">pas de nouveau record</div>`}
    ${r.mult > 1
      ? `<div style="opacity:0.65;font-size:0.8em;margin-bottom:6px;letter-spacing:0.15em">COMBO x${r.mult.toFixed(1)}</div>` : ''}
    <div style="font-size:1.5em;font-weight:bold">+${r.gain.toLocaleString('fr-FR')} DATA</div>
    <div style="margin-top:40px;font-size:0.6em;opacity:0.25;letter-spacing:0.3em">APPUIE SUR UNE TOUCHE</div>
  `;
  document.body.appendChild(el);

  const dismiss = () => {
    document.removeEventListener('keydown', dismiss);
    el.remove();
    onDismiss();
  };
  setTimeout(() => document.addEventListener('keydown', dismiss), 400);
}

export function disposeRaceHUD() {
  _flashTimer = _nearTimer = _boostTimer = 0;
  _last = {};
  _els  = {};
  document.getElementById('race-hud')?.remove();
  _root = null;
}
