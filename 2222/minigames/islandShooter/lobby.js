// Lobby de la radio de l'île, sur le modèle de celui des courses (raceLobby.js) :
// une fréquence par mission, carte postale de l'île au couchant, la radio en
// portrait 3D qui grésille, record de la mission choisie. Ambiance du jeu, pas
// militaire (retour du 16/10 : le premier jet orange façon radar l'était trop). Ouvert à la place du dialogue une fois la
// première mission jouée. « Commandes » rappelle les touches et règle l'axe
// vertical du stick (player.js, setPadInvertY).
//
// Navigation : flèches / Q-D, Entrée ou Espace = lancer, Échap = retour, souris.
// Manette : gauche/droite (croix ou stick) choisissent la mission, lues ici ; les
// boutons passent par le registre de menus de player.js (id 'radio-lobby').
import * as THREE from 'three';
import { setPlayerFrozen, isPadInvertY, setPadInvertY } from '../../player.js';
import { playHoverClick, playValidateClick } from '../../audio/sfx.js';
import { ISLAND_SHOOTER as T } from '../../dialogues.js';
import { getIslandShooterRecord, isMissionOpen } from './index.js';
import { MISSION_IDS } from './missions.js';
import { buildRadioMesh } from './radio.js';
import { fmtNumber } from '../index.js';

// Une fréquence par mission ; une mission s'ouvre en gagnant la précédente (isMissionOpen).
const MISSIONS = MISSION_IDS;
// Palette de l'île au couchant (pas l'orange radar du bilan) : rose, turquoise du lagon, crème.
const ACCENT   = '#FF6FA8';
const TEAL     = '#7FE3E0';
const CREAM    = 'rgba(255,244,230,.92)';
const DIM      = 'rgba(255,244,230,.55)';

let _el = null, _sel = 0, _onLaunch = null, _stopPortrait = null, _controls = false;
let _padDir = 0, _padT = 0;

const _count = () => MISSIONS.length;
const _open  = i => isMissionOpen(MISSIONS[i]);

function _injectStyle() {
  if (document.getElementById('radio-lobby-style')) return;
  const st = document.createElement('style');
  st.id = 'radio-lobby-style';
  st.textContent = `
    @keyframes il-wave { to { transform: translateX(-20px); } }
    @keyframes il-ping { 0% { r: 1.5; opacity: .9; } 100% { r: 16; opacity: 0; } }
    #radio-lobby .il-tile { flex:1 1 0; min-width:0; aspect-ratio:1; padding:12px; border-radius:18px; cursor:pointer;
      background:rgba(255,255,255,.07); border:1px solid rgba(255,244,230,.2); color:${DIM};
      font:inherit; font-size:10px; letter-spacing:.06em; display:flex; text-align:center; flex-direction:column;
      align-items:center; justify-content:space-between; transition:transform .2s, border-color .2s, background .2s; }
    #radio-lobby .il-tile:hover { transform:translateY(-3px); background:rgba(255,255,255,.12); }
    #radio-lobby .il-tile.locked { background:rgba(255,255,255,.03); color:rgba(255,244,230,.3); border-style:dashed; }
    #radio-lobby .il-btn { background:rgba(255,255,255,.08); color:${CREAM}; border:1px solid rgba(255,244,230,.28);
      padding:11px 18px; font:inherit; font-size:14px; letter-spacing:.14em; cursor:pointer; border-radius:999px; }
    #radio-lobby .il-btn:hover { background:rgba(255,244,230,.16); }
    #radio-lobby .il-btn.go { border-color:${ACCENT}; background:rgba(255,111,168,.22); }
    #radio-lobby .il-btn:disabled { opacity:.3; cursor:default; }
    #radio-lobby .il-row { display:flex; justify-content:space-between; gap:12px; font-size:12px; letter-spacing:.08em; margin:8px 0; }
    #radio-lobby .il-row b { color:${CREAM}; font-weight:normal; text-align:right; }
    #radio-lobby .il-row.small { font-size:10px; letter-spacing:.04em; margin:6px 0; }
  `;
  document.head.appendChild(st);
}

// Petite onde sinusoïdale qui défile (tuiles et scène).
function _waveSvg(col, amp, w = 100, y = 10) {
  let d = '';
  for (let x = 0; x <= w + 20; x += 2) d += `${x ? 'L' : 'M'}${x} ${(y + Math.sin(x / 20 * Math.PI * 2) * amp).toFixed(2)}`;
  return `<path d="${d}" fill="none" stroke="${col}" stroke-width="1" style="animation:il-wave 2.4s linear infinite"/>`;
}

// Carte postale de l'île au couchant : soleil, lagon qui ondule, volcan et palmier,
// et la radio qui émet ses ondes.
function _postcardSvg() {
  const sea = [62, 70, 78, 86].map((y, i) => `<g transform="translate(0 ${y})" opacity="${0.7 - i * 0.12}">${_waveSvg(TEAL, 1.2 + i * 0.4, 120, 0)}</g>`).join('');
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" style="position:absolute;inset:0;width:100%;height:100%;border-radius:22px">
    <defs>
      <radialGradient id="il-sun"><stop offset="0" stop-color="#FFE7B0"/><stop offset=".6" stop-color="#FFB27A"/><stop offset="1" stop-color="#FF8A7A" stop-opacity="0"/></radialGradient>
      <linearGradient id="il-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3C8FA6" stop-opacity=".55"/><stop offset="1" stop-color="#1B3A5A" stop-opacity=".2"/></linearGradient>
    </defs>
    <circle cx="66" cy="50" r="22" fill="url(#il-sun)"/>
    <rect x="0" y="56" width="100" height="44" fill="url(#il-sea)"/>
    ${sea}
    <path d="M14 58 Q24 46 34 50 L44 33 L48 31 L52 33 L62 50 Q72 47 80 58 Z" fill="#2A1B3A" opacity=".85"/>
    <path d="M27 52 Q26 42 29 36" stroke="#2A1B3A" stroke-width="1.2" fill="none"/>
    <path d="M29 36 q-6 -1 -9 3 M29 36 q5 -3 9 0 M29 36 q-2 -5 -7 -6 M29 36 q3 -5 8 -4" stroke="#2A1B3A" stroke-width="1" fill="none"/>
    <circle cx="40" cy="52" r="1.3" fill="${ACCENT}"/>
    ${[0, 0.8, 1.6].map(d => `<circle cx="40" cy="52" r="2" fill="none" stroke="${ACCENT}" stroke-width=".5"
        style="animation:il-ping 2.4s ease-out ${d}s infinite"/>`).join('')}
  </svg>`;
}

function _startPortrait(canvas) {
  const w = canvas.clientWidth || 260, h = canvas.clientHeight || 260;
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  r.setPixelRatio(Math.min(2, devicePixelRatio));
  r.setSize(w, h, false);
  const sc  = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 40);
  cam.position.set(0, 3.4, 13);   // poste et antenne entiers dans le cercle
  cam.lookAt(0, 3.0, 0);
  sc.add(new THREE.AmbientLight(0xffffff, 1.3));
  const key = new THREE.DirectionalLight(0xffd9a0, 2.2); key.position.set(1.4, 3, 2.2); sc.add(key);
  const rim = new THREE.DirectionalLight(0x66ccff, 1.4); rim.position.set(-2, 2, -1.5); sc.add(rim);
  const { g, led, dial } = buildRadioMesh();
  sc.add(g);
  let raf = 0;
  const t0 = performance.now();
  const loop = () => {
    const t = (performance.now() - t0) / 1000;
    _pollPad();
    g.rotation.y = Math.sin(t * 0.55) * 0.45;
    led.visible = Math.floor(t * 1.6) % 2 === 0;
    dial.material.color.setHex(Math.random() < 0.15 ? 0xFFD07A : 0xFFAA44);
    r.render(sc, cam);
    raf = requestAnimationFrame(loop);
  };
  loop();
  return () => {
    cancelAnimationFrame(raf);
    g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    r.dispose();
    r.forceContextLoss();
  };
}

const _pct = v => v != null ? `${(v * 100).toFixed(2)} %` : '—';
const _freq = id => T.missions[id].freq;

function _render() {
  const open = _open(_sel), id = MISSIONS[_sel], M = open ? T.missions[id] : null;
  _el.querySelectorAll('.il-tile').forEach((t, i) => {
    const sel = i === _sel;
    t.style.borderColor = sel ? (_open(i) ? ACCENT : 'rgba(255,240,200,.5)') : '';
    t.style.boxShadow   = sel && _open(i) ? `0 0 22px ${ACCENT}66` : '';
    t.style.color       = sel && _open(i) ? CREAM : '';
  });
  _el.querySelector('#il-stage').innerHTML = open
    ? `${_postcardSvg()}<div style="position:absolute;left:24px;bottom:18px;color:${CREAM};text-shadow:0 2px 12px rgba(40,10,40,.6)">
         <div style="font-size:12px;letter-spacing:.2em;color:${DIM}">${T.freqLabel(_freq(id))}</div>
         <div style="font-size:28px;letter-spacing:.06em;margin-top:4px">${M.name}</div></div>`
    : `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
         font-size:20px;letter-spacing:.3em;color:rgba(255,244,230,.35)">${T.locked}</div>`;
  _el.querySelector('#il-say').textContent = open ? M.line : T.lockedLine;

  const info = _el.querySelector('#il-info');
  if (_controls) {
    info.innerHTML = `<div style="font-size:16px;letter-spacing:.06em;color:${CREAM};margin-bottom:10px">${T.controlsTitle}</div>
      ${T.controls.map(([a, b]) => `<div class="il-row small"><span>${a}</span><b>${b}</b></div>`).join('')}
      <button id="il-invert" class="il-btn il-nav" style="width:100%;margin-top:12px">${T.invertY(isPadInvertY())}</button>`;
    info.querySelector('#il-invert').addEventListener('click', () => { setPadInvertY(!isPadInvertY()); playValidateClick(); _render(); });
  } else {
    const rec = open ? getIslandShooterRecord(id) : null;
    info.innerHTML = open ? `
      <div class="il-row"><span>${T.rowFormat}</span><b>${M.format}</b></div>
      <div class="il-row"><span>${T.rowRecord}</span><b>${rec?.pts ? T.points(fmtNumber(rec.pts)) : '—'}</b></div>
      <div class="il-row"><span>${T.rowAnalyz}</span><b>${_pct(rec?.analyz)}</b></div>
      <div class="il-row"><span>${T.rowShot}</span><b>${_pct(rec?.shot)}</b></div>` : '';
  }
  _el.querySelector('#il-go').disabled = !open;
}

function _pollPad() {
  const gp = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected);
  if (!gp) return;
  const lx  = Math.abs(gp.axes[0]) > 0.5 ? Math.sign(gp.axes[0]) : 0;
  const dir = gp.buttons[14]?.pressed ? -1 : gp.buttons[15]?.pressed ? 1 : lx;
  const now = performance.now();
  if (dir && (dir !== _padDir || now - _padT > 260)) { _select(_sel + dir); _padT = now; }
  _padDir = dir;
}

function _select(i) {
  const next = (i + _count()) % _count();
  if (next === _sel) return;
  _sel = next;
  playHoverClick();
  _render();
}

function _launch() {
  if (!_open(_sel)) return;
  playValidateClick();
  const cb = _onLaunch, id = MISSIONS[_sel];
  closeRadioLobby();
  cb(id);
}

function _onKey(e) {
  if (!_el) return;
  const k = e.code;
  if (k === 'ArrowLeft' || k === 'KeyA')        _select(_sel - 1);
  else if (k === 'ArrowRight' || k === 'KeyD')  _select(_sel + 1);
  else if (k === 'Enter' || k === 'Space')      _launch();
  else if (k === 'Escape' || k === 'Backspace') closeRadioLobby();
  else return;
  e.preventDefault();
  e.stopPropagation();
}

// onLaunch(id) : lance la mission (le clic ou la touche est le geste qui autorise la capture de la souris).
export function openRadioLobby(onLaunch) {
  if (_el) return;
  // Présélection : la dernière fréquence ouverte, celle qu'on a probablement envie de jouer.
  _onLaunch = onLaunch; _sel = Math.max(0, MISSIONS.findLastIndex(id => isMissionOpen(id))); _controls = false;
  _injectStyle();
  _el = document.createElement('div');
  _el.id = 'radio-lobby';
  Object.assign(_el.style, {
    position: 'fixed', inset: '0', zIndex: '8000', overflow: 'auto',
    background: 'linear-gradient(180deg, rgba(36,22,66,.95) 0%, rgba(110,52,104,.93) 58%, rgba(232,128,96,.92) 100%)',
    backdropFilter: 'blur(6px)',
    fontFamily: "'Helvetica Neue', sans-serif", fontWeight: '300', color: CREAM,
  });
  const tiles = Array.from({ length: _count() }, (_, i) => _open(i)
    ? `<button class="il-tile" data-i="${i}"><span style="font-size:20px;letter-spacing:.02em;margin-top:14%;color:${CREAM}">
         ${_freq(MISSIONS[i])}</span><svg viewBox="0 0 100 20" style="width:80%;overflow:hidden">${_waveSvg(ACCENT, 5)}</svg>
         <span>${T.missions[MISSIONS[i]].name}</span></button>`
    : `<button class="il-tile locked" data-i="${i}"><svg viewBox="0 0 100 20" style="width:70%;margin:auto">
         <path d="M0 10H100" stroke="currentColor" stroke-dasharray="2 4"/></svg></button>`).join('');
  _el.innerHTML = `
    <div style="max-width:1180px;margin:0 auto;padding:6vh 40px 4vh;display:grid;grid-template-columns:1fr 340px;gap:34px">
      <div>
        <div style="font-size:12px;letter-spacing:.3em;color:${DIM}">${T.lobbyKicker}</div>
        <div style="font-size:30px;letter-spacing:.04em;margin-top:8px">${T.lobbyTitle}</div>
        <div style="display:flex;gap:10px;margin:26px 0 22px;max-width:680px">${tiles}</div>
        <div id="il-stage" style="position:relative;height:42vh;min-height:260px;border:1px solid rgba(255,244,230,.22);
             border-radius:22px;background:rgba(20,10,40,.25);overflow:hidden"></div>
      </div>
      <div>
        <div style="position:relative;width:260px;height:260px;margin:4px auto 0">
          <div style="position:absolute;inset:18px;border-radius:50%;border:1px solid rgba(255,244,230,.25);
               background:radial-gradient(circle,rgba(255,200,150,.35),rgba(255,111,168,0) 70%)"></div>
          <canvas id="il-portrait" style="position:absolute;inset:0;width:260px;height:260px"></canvas>
        </div>
        <div id="il-say" style="min-height:64px;font-size:14px;line-height:1.6;margin:6px 0 18px;padding:14px 16px;
             border-radius:14px;background:rgba(255,255,255,.08);font-style:italic"></div>
        <div id="il-info" style="color:${DIM}"></div>
        <div style="display:flex;flex-direction:column;gap:9px;margin-top:22px">
          <button id="il-go"       class="il-btn il-nav go">${T.btnLaunch}</button>
          <button id="il-controls" class="il-btn il-nav">${T.btnControls}</button>
          <button id="il-back"     class="il-btn il-nav" style="opacity:.6">${T.btnBack}</button>
        </div>
        <div style="margin-top:16px;font-size:10px;letter-spacing:.15em;color:rgba(255,244,230,.4);text-align:center">${T.lobbyHelp}</div>
      </div>
    </div>`;
  document.body.appendChild(_el);

  // Une tuile déjà sélectionnée se lance au second clic.
  _el.querySelectorAll('.il-tile').forEach(t => t.addEventListener('click', () => {
    const i = +t.dataset.i;
    if (i === _sel) _launch(); else _select(i);
  }));
  _el.querySelector('#il-go').addEventListener('click', _launch);
  _el.querySelector('#il-back').addEventListener('click', closeRadioLobby);
  _el.querySelector('#il-controls').addEventListener('click', () => { _controls = !_controls; _render(); });
  window.addEventListener('keydown', _onKey, true);
  setPlayerFrozen(true);
  _stopPortrait = _startPortrait(_el.querySelector('#il-portrait'));
  _render();
}

export function closeRadioLobby() {
  if (!_el) return;
  window.removeEventListener('keydown', _onKey, true);
  _stopPortrait?.(); _stopPortrait = null;
  _el.remove(); _el = null;
  setPlayerFrozen(false);
}
