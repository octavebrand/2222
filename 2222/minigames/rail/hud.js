// HUD du rail shooter : coque, points et chaîne en haut, temps restant à droite,
// surcharge et bouclier en bas à gauche, voile plein écran sur les chocs.
// Réticule, verrous et jugements restent dans railshooter/lockon.js.
import { RAIL as T, INVENTORY } from '../../dialogues.js';
import { playTone, playPluck, getShotSound, setShotSound } from '../../audio/sfx.js';

let _root = null, _els = {}, _last = {};
let _veil = 0, _veilCol = '255,0,60', _veilMax = 0.22;

const PANEL  = 'background:rgba(6,8,16,.55);border:1px solid rgba(255,255,255,.10);border-radius:3px;padding:8px 12px;backdrop-filter:blur(3px)';
const SHADOW = 'text-shadow:0 2px 6px rgba(0,0,0,.9),0 0 2px rgba(0,0,0,1)';
const LABEL  = `font-size:9px;letter-spacing:.28em;opacity:.55;margin-top:4px;${SHADOW}`;

export function initRailHUD() {
  disposeRailHUD();
  _root = document.createElement('div');
  _root.id = 'rail-hud';
  Object.assign(_root.style, { position: 'fixed', inset: '0', zIndex: '60', pointerEvents: 'none', color: '#fff', fontFamily: 'monospace' });
  _root.innerHTML = `
    <div id="rl-veil" style="position:absolute;inset:0"></div>
    <div style="position:absolute;top:18px;left:50%;transform:translateX(-50%);${PANEL};text-align:center">
      <div id="rl-hp" style="display:flex;gap:3px;justify-content:center;margin-bottom:9px"></div>
      <div id="rl-score" style="font-size:34px;font-weight:bold;line-height:1;${SHADOW}">0</div>
      <div style="${LABEL}">${T.points}</div>
      <div id="rl-chain" style="font-size:12px;color:#FFE14D;margin-top:5px;opacity:0;transition:opacity .25s;${SHADOW}"></div>
    </div>
    <div style="position:absolute;top:18px;right:24px;${PANEL};text-align:right">
      <div id="rl-time" style="font-size:22px;font-weight:bold;line-height:1.1;${SHADOW}">0:00</div>
    </div>
    <div style="position:absolute;bottom:22px;left:20px;${PANEL};min-width:168px">
      <div style="height:7px;background:rgba(255,255,255,.13);border-radius:2px;overflow:hidden">
        <div id="rl-superfill" style="height:100%;width:0%;background:#FFB84D;transition:width .2s"></div>
      </div>
      <div id="rl-superlbl" style="${LABEL}">${T.surcharge}</div>
      <div id="rl-shield" style="font-size:12px;color:#88DDFF;margin-top:7px;${SHADOW}"></div>
    </div>
    <div id="rl-hint" style="position:absolute;bottom:110px;left:50%;transform:translateX(-50%);font-size:11px;letter-spacing:.18em;
         opacity:.75;transition:opacity 1.5s;white-space:nowrap;${SHADOW}">${T.hint}</div>`;
  document.body.appendChild(_root);
  for (const k of ['veil', 'hp', 'score', 'chain', 'time', 'superfill', 'superlbl', 'shield', 'hint']) _els[k] = _root.querySelector(`#rl-${k}`);
}

export function flashRailHit()   { _veil = 0.5; _veilCol = '255,0,60';  _veilMax = 0.22; }
export function flashRailNear()  { _veil = 0.35; _veilCol = '0,220,255'; _veilMax = 0.14; }
export function flashRailBoost() { _veil = 0.4; _veilCol = '255,180,0'; _veilMax = 0.16; }
export function flashRailDrop(k) { _veil = 0.5; _veilCol = '255,226,196'; _veilMax = k; }
export function hideRailHint()   { if (_els.hint) _els.hint.style.opacity = '0'; }

function _set(key, value, apply) {
  if (_last[key] === value) return;
  _last[key] = value;
  apply(value);
}

function _clock(s) {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

// s : combatStats() (railshooter/combat.js).
export function updateRailHUD(dt, { hp, hpMax, timeLeft, s, shieldKills }) {
  if (!_root) return;
  _veil = Math.max(0, _veil - dt);
  _els.veil.style.background = _veil > 0 ? `rgba(${_veilCol},${(_veil * _veilMax / 0.5).toFixed(3)})` : '';

  _set('hp', hp, v => {
    _els.hp.innerHTML = Array.from({ length: hpMax }, (_, i) =>
      `<div style="width:20px;height:9px;border-radius:1px;background:${i < v ? (v <= 2 ? '#FF4466' : '#7CF7FF') : 'rgba(255,255,255,.15)'}"></div>`).join('');
  });
  _set('score', s.points, v => { _els.score.textContent = v.toLocaleString('fr-FR'); });
  _set('chain', s.chain, v => {
    _els.chain.textContent = `×${v} ${T.chain}`;
    _els.chain.style.opacity = v > 1 ? '1' : '0';
  });
  _set('time', Math.ceil(timeLeft), v => {
    _els.time.textContent = _clock(timeLeft);
    _els.time.style.color = v <= 10 ? '#FF4466' : '';
  });
  _set('super', Math.round(s.super * 100), v => {
    _els.superfill.style.width      = `${v}%`;
    _els.superfill.style.background = v >= 100 ? '#FFE14D' : '#FFB84D';
    _els.superlbl.textContent       = v >= 100 ? T.superReady : T.surcharge;
    _els.superlbl.style.color       = v >= 100 ? '#FFE14D' : '';
    _els.superlbl.style.opacity     = v >= 100 ? '1' : '.55';
  });
  _set('shield', s.shield ? -1 : s.shieldKills, v => {
    _els.shield.textContent   = v < 0 ? T.shield : T.shieldNext(v, shieldKills);
    _els.shield.style.opacity = v < 0 ? '1' : '.45';
  });
}

// r : { defeat, points, s (combatStats), perf, newScore, gain, carbone }
export function showRailResult(r, onDismiss) {
  const R = T.result;
  const el = document.createElement('div');
  Object.assign(el.style, { position: 'fixed', inset: '0', display: 'flex', flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', background: 'rgba(0,0,0,0.82)', color: '#fff', fontFamily: 'monospace', letterSpacing: '0.05em', zIndex: '9999' });
  const line = t => `<div style="font-size:0.8em;opacity:0.55;letter-spacing:0.15em;margin-bottom:4px">${t}</div>`;
  el.innerHTML = `
    <div style="font-size:0.65em;opacity:0.4;letter-spacing:0.35em;margin-bottom:20px">${r.defeat ? R.defeat : R.done}</div>
    <div style="font-size:4em;font-weight:bold;line-height:1">${r.points.toLocaleString('fr-FR')}</div>
    <div style="font-size:0.75em;opacity:0.45;letter-spacing:0.25em;margin-bottom:14px">${T.points}</div>
    ${line(R.kills(r.s.kills.drone ?? 0, r.s.kills.bolt ?? 0))}
    ${line(R.salvos(r.s.fullSalvos, r.s.bestChain, r.s.supers))}
    <div style="font-size:0.8em;opacity:0.55;letter-spacing:0.15em;margin:0 0 18px">${r.defeat ? R.noGain : R.perf(Math.round(r.perf * 100))}</div>
    ${r.newScore ? `<div style="color:#FFD700;font-size:0.85em;margin-bottom:18px;letter-spacing:0.2em">${R.record}</div>`
                 : `<div style="font-size:0.75em;opacity:0.35;margin-bottom:18px">${R.noRecord}</div>`}
    <div style="font-size:1.5em;font-weight:bold">+${r.gain.toLocaleString('fr-FR')} DATA</div>
    ${r.carbone ? `<div style="font-size:1em;margin-top:6px;color:#F0A14E">+${r.carbone} ${INVENTORY.materials.carbone.name.toUpperCase()}</div>` : ''}
    <div style="margin-top:40px;font-size:0.6em;opacity:0.25;letter-spacing:0.3em">${R.dismiss}</div>`;
  document.body.appendChild(el);
  const dismiss = e => {
    if (e.repeat) return;
    document.removeEventListener('keydown', dismiss);
    document.removeEventListener('mousedown', dismiss);
    el.remove();
    onDismiss();
  };
  // Délai : le dernier relâché de la partie ne doit pas fermer le bilan aussitôt.
  setTimeout(() => { document.addEventListener('keydown', dismiss); document.addEventListener('mousedown', dismiss); }, 600);
}

// Menu pause (Start ou Échap) : reprendre ou quitter. Navigable à la manette par le registre de menus de player.js.
export function showRailPause(on, onResume, onQuit) {
  let el = document.getElementById('rail-pause');
  if (!on) { if (el) el.style.display = 'none'; return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'rail-pause';
    Object.assign(el.style, { position: 'fixed', inset: '0', zIndex: '61', display: 'none', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', gap: '12px', background: 'rgba(0,0,0,.55)', color: '#9FF4FF',
      font: '14px monospace', letterSpacing: '.25em' });
    const btn = 'background:none;border:1px solid #9FF4FF;color:#9FF4FF;padding:10px 26px;min-width:240px;cursor:pointer;font:14px monospace;letter-spacing:.25em';
    el.innerHTML = `<div style="font-size:26px;margin-bottom:14px">${T.pauseTitle}</div>
      <button id="rp-resume" class="rp-nav" style="${btn}">${T.btnResume}</button>
      <button id="rp-sound" class="rp-nav" style="${btn};opacity:.85"></button>
      <button id="rp-quit" class="rp-nav" style="${btn};opacity:.75">${T.btnQuit}</button>`;
    document.body.appendChild(el);
  }
  el.querySelector('#rp-resume').onclick = onResume;
  el.querySelector('#rp-quit').onclick = onQuit;
  // Son du tir : on bascule et on entend tout de suite la différence (une note de chaque).
  const snd = el.querySelector('#rp-sound');
  snd.textContent = T.shotSound(getShotSound());
  snd.onclick = () => {
    setShotSound(getShotSound() === 'classic' ? 'horizons' : 'classic');
    snd.textContent = T.shotSound(getShotSound());
    if (getShotSound() === 'classic') playTone(392, { dur: 0.18, vol: 0.16 }); else playPluck(392);
  };
  el.style.display = 'flex';
}

export function disposeRailHUD() {
  _veil = 0; _last = {}; _els = {};
  document.getElementById('rail-hud')?.remove();
  document.getElementById('rail-pause')?.remove();
  _root = null;
}
