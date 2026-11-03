// HUD de course. Contrairement aux autres mini-jeux il ne passe pas par
// createHudSlot : le conteneur partagé est une colonne centrée en haut de
// l'écran, or une course a besoin des quatre coins. Et son transform CSS fait
// qu'un position:fixed enfant s'y ancre au lieu de s'ancrer au viewport.
import { fmtLapTime } from './circuits.js';
import { INVENTORY } from '../../dialogues.js';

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
    <div id="rh-count" style="position:absolute;top:34%;left:50%;transform:translate(-50%,-50%);
         font-size:110px;font-weight:bold;opacity:0;${SHADOW}"></div>
    <div id="rh-ink" style="position:absolute;inset:0;opacity:0;
         background:radial-gradient(ellipse at 50% 55%,rgba(2,3,10,0) 22%,rgba(2,3,10,.75) 55%,rgba(2,3,10,.97) 85%)"></div>

    <div style="position:absolute;top:18px;right:24px;${PANEL};text-align:right">
      <div id="rh-lap"  style="font-size:22px;font-weight:bold;line-height:1.1;${SHADOW}">TOUR 1</div>
      <div id="rh-time" style="font-size:13px;opacity:.7;margin-top:5px;${SHADOW}">0:00</div>
    </div>

    <div id="rh-scorebox" style="position:absolute;top:18px;left:50%;transform:translateX(-50%);
         ${PANEL};text-align:center;display:none">
      <div id="rh-hp"    style="display:none;gap:3px;justify-content:center;margin-bottom:9px"></div>
      <div id="rh-score" style="font-size:34px;font-weight:bold;line-height:1;${SHADOW}">0</div>
      <div id="rh-rank"  style="${LABEL}">SPORES</div>
      <div id="rh-aces"  style="display:none;gap:6px;justify-content:center;margin-top:7px"></div>
    </div>

    <div style="position:absolute;bottom:22px;right:24px;${PANEL};text-align:right">
      <div id="rh-speed" style="font-size:40px;font-weight:bold;line-height:1;${SHADOW}">0</div>
      <div style="${LABEL}">KM/H</div>
    </div>

    <div style="position:absolute;bottom:22px;left:20px;${PANEL};text-align:left;min-width:168px">
      <div style="display:flex;align-items:center;gap:9px">
        <div id="rh-boostfill" style="flex:1;display:flex;gap:4px">
          ${[0, 1, 2].map(() => `<div style="flex:1;height:11px;background:rgba(255,255,255,.13);border-radius:2px;overflow:hidden">
            <div style="height:100%;width:0%;background:#66EEFF;transition:width .1s linear"></div></div>`).join('')}
        </div>
        <div id="rh-boostkey" style="font-size:12px;font-weight:bold;opacity:.5;${SHADOW}">SHIFT</div>
      </div>
      <div id="rh-boostlbl" style="${LABEL}">BOOST</div>
      <div id="rh-super" style="display:none;margin-top:9px">
        <div style="height:7px;background:rgba(255,255,255,.13);border-radius:2px;overflow:hidden">
          <div id="rh-superfill" style="height:100%;width:0%;background:#FFB84D;transition:width .2s"></div>
        </div>
        <div id="rh-superlbl" style="${LABEL}">SURCHARGE</div>
      </div>
      <div id="rh-shoot"  style="font-size:11px;opacity:.5;margin-top:7px;display:none;${SHADOW}">ESPACE — VERROUILLER · RELÂCHER — TIRER</div>
      <div id="rh-combo"  style="font-size:12px;color:#00DDFF;margin-top:6px;opacity:0;transition:opacity .25s;${SHADOW}"></div>
      <div id="rh-shield" style="font-size:12px;color:#88DDFF;margin-top:4px;opacity:0;transition:opacity .3s;${SHADOW}">◈ BOUCLIER</div>
    </div>
  `;
  document.body.appendChild(_root);
  for (const k of ['flash','ink','lap','time','scorebox','score','rank','speed','boostfill','boostkey','boostlbl','shoot','combo','shield','super','superfill','superlbl','count','aces','hp'])
    _els[k] = _root.querySelector(`#rh-${k}`);
}

export function flashHit()      { _flashTimer = 0.5; }
export function flashNearMiss() { _nearTimer  = 0.35; }
export function flashBoost()    { _boostTimer = 0.4; }
export function flashSteal()    { _flashTimer = 0.45; }
export function flashPickup()   { _nearTimer  = 0.22; }
export function setShootHint(on, text = null) {
  if (_els.shoot) { _els.shoot.style.display = on ? 'block' : 'none'; if (text) _els.shoot.textContent = text; }
  if (_els.super) _els.super.style.display = on ? 'block' : 'none';
}

export function setBoostKey(label) { if (_els.boostkey) _els.boostkey.textContent = label; }

// Barres de vie des as (mode tir) : [{ col, k }], k = vie restante 0 → 1.
export function setAceBars(aces) {
  const el = _els.aces;
  if (!el) return;
  if (el.children.length !== aces.length) {
    el.style.display = 'flex';
    el.innerHTML = aces.map(() => `<div style="width:42px;height:6px;background:rgba(255,255,255,.12);border-radius:2px;overflow:hidden"><div style="height:100%"></div></div>`).join('');
  }
  aces.forEach((a, i) => _set(`ace${i}`, Math.round(a.k * 100), v => {
    const bar = el.children[i];
    bar.firstChild.style.width      = `${v}%`;
    bar.firstChild.style.background = '#' + a.col.toString(16).padStart(6, '0');
    bar.style.opacity = v > 0 ? '1' : '.3';
  }));
}

// Coque du joueur (mode tir) : un segment par point de vie.
export function setPlayerHP(hp, max) {
  const el = _els.hp;
  if (!el) return;
  _set('hp', hp, v => {
    el.style.display = 'flex';
    el.innerHTML = Array.from({ length: max }, (_, i) =>
      `<div style="width:20px;height:9px;border-radius:1px;background:${i < v ? (v <= 2 ? '#FF4466' : '#7CF7FF') : 'rgba(255,255,255,.15)'}"></div>`).join('');
  });
}

// Jauge de surcharge (mode tir), 0 → 1.
export function setSuperGauge(k) {
  if (!_els.super) return;
  _set('super', Math.round(k * 100), v => {
    _els.superfill.style.width      = `${v}%`;
    _els.superfill.style.background = v >= 100 ? '#FFE14D' : '#FFB84D';
    _els.superlbl.textContent       = v >= 100 ? 'SURCHARGE PRÊTE · RELÂCHE' : 'SURCHARGE';
    _els.superlbl.style.color       = v >= 100 ? '#FFE14D' : '';
    _els.superlbl.style.opacity     = v >= 100 ? '1' : '.55';
  });
}

// Décompte de départ et « DÉPART PARFAIT » : gros chiffre centré qui s'efface.
export function showCountdown(text, gold = false) {
  const el = _els.count;
  if (!el) return;
  el.textContent = text;
  el.style.fontSize = text.length > 4 ? '54px' : '110px';
  el.style.color = gold ? '#FFE14D' : '#fff';
  el.style.transition = 'none'; el.style.opacity = '1';
  el.style.transform = 'translate(-50%,-50%) scale(1.15)';
  requestAnimationFrame(() => {
    el.style.transition = 'opacity .7s ease-in .15s, transform .25s ease-out';
    el.style.opacity = '0'; el.style.transform = 'translate(-50%,-50%) scale(1)';
  });
}
export function setInkVeil(k)   {
  if (!_els.ink || _last.ink === k) return;
  _last.ink = k;
  _els.ink.style.opacity = String(k);
}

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
                              boostGauge = 0, boosting = false, beatPulse = 0) {
  if (!_root) return;

  // Continuous 4 (30/09) : les chiffres vitesse/tour "respirent" sur le beat
  // réel — beatPulse vient déjà pré-calculé et gaté par circuit (Forêt
  // uniquement) depuis animateRunner ; hud.js n'a pas besoin de connaître le
  // circuit, juste d'appliquer la valeur qu'on lui donne.
  const hudScale = `scale(${(1 + beatPulse * 0.06).toFixed(3)})`;
  _els.speed.style.transform = hudScale;
  _els.lap.style.transform   = hudScale;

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
    // Contre la montre : pas de score affiché, juste tour et chrono.
    _els.scorebox.style.display = alt.score != null ? 'block' : 'none';
    if (alt.score != null) _set('score', alt.score, v => { _els.score.textContent = v; });
    if (alt.score != null) _set('rank', alt.label ?? alt.rank, v => {
      if (alt.label) { _els.rank.textContent = v; return; }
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

  // Trois charges : chaque segment se remplit à son tour, jaune quand il est plein.
  const bg = Math.round(boostGauge * 100);
  _set('boost', bg, v => {
    [..._els.boostfill.children].forEach((seg, i) => {
      const k = Math.max(0, Math.min(100, v - i * 100));
      seg.firstElementChild.style.width      = `${k}%`;
      seg.firstElementChild.style.background = k >= 100 ? '#FFEE55' : '#66EEFF';
    });
  });
  const charges = Math.floor(boostGauge + 1e-6);
  _set('boostState', boosting ? -1 : charges, v => {
    _els.boostlbl.textContent   = v < 0 ? 'BOOST ACTIF' : v > 0 ? `BOOST ×${v}` : 'BOOST';
    _els.boostlbl.style.opacity = v ? '1' : '.55';
    _els.boostlbl.style.color   = v ? '#FFEE55' : '';
    _els.boostkey.style.opacity = v > 0 ? '1' : '.5';
  });

  _set('combo', comboMult, v => {
    _els.combo.textContent  = v <= 1 ? '' : alt?.comboLabel ? `×${v} ${alt.comboLabel}` : `x${v.toFixed(1)} COMBO`;
    _els.combo.style.opacity = v > 1 ? '1' : '0';
  });
  // Mode tir : la progression vers le prochain bouclier reste affichée, en sourdine.
  _set('shield', alt?.shieldText ?? shieldActive, () => {
    _els.shield.textContent   = alt?.shieldText ?? '◈ BOUCLIER';
    _els.shield.style.opacity = shieldActive ? '1' : alt?.shieldText ? '.45' : '0';
  });
}

export function showRaceResult(r, onDismiss) {
  const el = document.createElement('div');
  Object.assign(el.style, {
    position: 'fixed', inset: '0', display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center',
    background: 'rgba(0,0,0,0.82)', color: '#fff', fontFamily: 'monospace',
    letterSpacing: '0.05em', zIndex: '9999',
  });

  const pts = r.points != null;
  const tt  = r.time != null;   // contre la montre : temps total (0 = abandon)
  const big  = pts ? r.points : tt ? (r.time > 0 ? fmtLapTime(r.time) : 'ABANDON') : r.laps.toFixed(2);
  const unit = pts ? 'POINTS' : tt ? (r.time > 0 ? `TEMPS · ${r.endLaps} TOURS` : `${r.laps.toFixed(2)} / ${r.endLaps} TOURS`) : 'TOURS';
  const records = [
    r.newScore   ? (pts ? 'RECORD DE POINTS' : tt ? 'RECORD DE TEMPS' : 'RECORD DE TOURS') : null,
    r.newBestLap && !pts ? 'RECORD DU MEILLEUR TOUR' : null,
  ].filter(Boolean);

  el.innerHTML = `
    <div style="font-size:0.65em;opacity:0.4;letter-spacing:0.35em;margin-bottom:20px">${r.title ?? 'A R R I V É E'}</div>
    <div style="font-size:4em;font-weight:bold;line-height:1">${big}</div>
    <div style="font-size:0.75em;opacity:0.45;letter-spacing:0.25em;margin-bottom:14px">${unit}</div>
    ${(pts ? r.detail : [`MEILLEUR TOUR ${fmtLapTime(r.bestLap)}`]).map(l =>
      `<div style="font-size:0.8em;opacity:0.55;letter-spacing:0.15em;margin-bottom:4px">${l}</div>`).join('')}
    <div style="font-size:0.8em;opacity:0.55;letter-spacing:0.15em;margin-bottom:18px">PERFORMANCE ${Math.round(r.perf * 100)}%</div>
    ${records.length
      ? `<div style="color:#FFD700;font-size:0.85em;margin-bottom:18px;letter-spacing:0.2em">${records.join(' · ')}</div>`
      : `<div style="font-size:0.75em;opacity:0.35;margin-bottom:18px">pas de nouveau record</div>`}
    ${r.mult > 1
      ? `<div style="opacity:0.65;font-size:0.8em;margin-bottom:6px;letter-spacing:0.15em">COMBO x${r.mult.toFixed(1)}</div>` : ''}
    <div style="font-size:1.5em;font-weight:bold">+${r.gain.toLocaleString('fr-FR')} DATA</div>
    ${r.carbone ? `<div style="font-size:1em;margin-top:6px;color:#F0A14E">+${r.carbone} ${INVENTORY.materials.carbone.name.toUpperCase()}</div>` : ''}
    <div style="margin-top:40px;font-size:0.6em;opacity:0.25;letter-spacing:0.3em">APPUIE SUR UNE TOUCHE</div>
  `;
  document.body.appendChild(el);

  const dismiss = e => {
    if (e.repeat) return; // ↑ encore tenu en franchissant la ligne fermait l'écran aussitôt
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
