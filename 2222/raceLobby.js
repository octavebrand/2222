// Lobby des courses, ouvert par le Directeur de course à la place de l'ancien
// menu en dialogue (15/10 — inspiré de l'écran « choose a sub-system » de Rez,
// adapté au jeu) : circuits en tuiles avec leur tracé en fil, scène du circuit
// sélectionné, Directeur en portrait 3D qui commente, record et performance.
//
// Navigation : flèches / Q-D, Entrée ou Espace = lancer, Échap = retour, souris.
// Manette : gauche/droite (croix ou stick) choisissent le circuit, lues ici ; les
// trois boutons passent par le registre de menus de player.js (id 'race-lobby'),
// haut/bas + A. Les tuiles n'y sont pas : le focus générique s'y posait à côté
// du circuit sélectionné.
import * as THREE from 'three';
import { getRecord, fmtRecord, fmtLapTime, isTimeTrial } from './minigames/runner/circuits.js';
import { buildOvalPts, buildForestPts, buildOceanPts, buildDesertPts, buildMaderePts, buildSpacePts, buildIslandPts } from './minigames/runner/path.js';
import { setPlayerFrozen } from './player.js';
import { playHoverClick, playValidateClick } from './audio/sfx.js';
import { RACE_LOBBY } from './dialogues.js';

const TRACKS = {
  0: () => buildOvalPts(), 1: buildForestPts, 2: buildOceanPts,
  3: buildDesertPts, 4: () => buildMaderePts().pts, 5: buildSpacePts, 6: buildIslandPts,
};
const ACCENT = { 0: '#FF3FA4', 1: '#8BE07A', 2: '#3FB4FF', 3: '#FFB347', 4: '#9FD8C0', 5: '#B67CFF', 6: '#3FE8C8' };
const CREAM  = 'rgba(255,240,200,.88)';
const DIM    = 'rgba(255,240,200,.42)';

let _el = null, _opts = null, _sel = 0, _stopPortrait = null;
const _svgCache = {};

// Tracé vu de dessus, normalisé dans une boîte 100 × 100 (proportions gardées).
function _trackPath(id) {
  if (_svgCache[id]) return _svgCache[id];
  const pts  = (TRACKS[id]?.() ?? []).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 220)) === 0);
  if (!pts.length) return (_svgCache[id] = '');
  const xs = pts.map(p => p.x), zs = pts.map(p => p.z);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const k = 84 / Math.max(maxX - minX, maxZ - minZ);
  const ox = 50 - (minX + maxX) / 2 * k, oz = 50 - (minZ + maxZ) / 2 * k;
  return (_svgCache[id] = pts.map((p, i) => `${i ? 'L' : 'M'}${(p.x * k + ox).toFixed(1)} ${(p.z * k + oz).toFixed(1)}`).join('') + 'Z');
}

function _format(c) {
  const drones = c.drones ? ' · DRONES' : '';
  if (c.mode === 'shoot')  return 'TIR · 4 AS À ABATTRE';
  if (c.mode === 'spores') return `SPORES · ${c.endLaps} TOURS`;
  return (c.endLaps ? `${c.endLaps} TOURS · CONTRE LA MONTRE` : 'TOURS') + drones;
}

// Performance du record, rapportée au par (même calcul que la récompense).
function _recordPerf(c) {
  const r = getRecord(c.id);
  if (isTimeTrial(c.id)) return r.time > 0 ? c.par / r.time : 0;
  return r.score > 0 ? r.score / c.par : 0;
}

function _injectStyle() {
  if (document.getElementById('race-lobby-style')) return;
  const st = document.createElement('style');
  st.id = 'race-lobby-style';
  st.textContent = `
    @keyframes rl-flow { to { stroke-dashoffset: -60; } }
    #race-lobby .rl-tile { flex:1 1 0; min-width:0; aspect-ratio:1; padding:8px; border-radius:6px; cursor:pointer;
      background:rgba(255,255,255,.035); border:1px solid rgba(255,240,200,.16); color:${DIM};
      font:inherit; font-size:10px; letter-spacing:.18em; display:flex; flex-direction:column;
      align-items:center; justify-content:space-between; transition:transform .15s, border-color .15s, background .15s; }
    #race-lobby .rl-tile:hover { transform:translateY(-2px); }
    #race-lobby .rl-tile.locked { background:repeating-linear-gradient(135deg,rgba(255,255,255,.03) 0 6px,rgba(0,0,0,.25) 6px 12px);
      color:rgba(255,240,200,.25); }
    #race-lobby .rl-btn { background:rgba(255,255,255,.04); color:${CREAM}; border:1px solid rgba(255,240,200,.22);
      padding:10px 18px; font:inherit; font-size:12px; letter-spacing:.25em; cursor:pointer; border-radius:3px; }
    #race-lobby .rl-btn:hover { background:rgba(255,240,200,.1); }
    #race-lobby .rl-btn.go { border-color:currentColor; }
    #race-lobby .rl-btn:disabled { opacity:.3; cursor:default; }
    #race-lobby .rl-row { display:flex; justify-content:space-between; gap:12px; font-size:11px; letter-spacing:.12em; margin:8px 0; }
    #race-lobby .rl-row span { flex:none; }
    #race-lobby .rl-row b { color:${CREAM}; font-weight:normal; text-align:right; }
  `;
  document.head.appendChild(st);
}

// Portrait : le vrai modèle du Directeur, rendu dans un petit canvas à part.
function _startPortrait(canvas, buildMesh) {
  const w = canvas.clientWidth || 260, h = canvas.clientHeight || 260;
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  r.setPixelRatio(Math.min(2, devicePixelRatio));
  r.setSize(w, h, false);
  const sc  = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 20);
  cam.position.set(0, 1.5, 3.4);   // buste + casque entiers dans le cercle
  cam.lookAt(0, 1.45, 0);
  sc.add(new THREE.AmbientLight(0xffffff, 1.3));
  const key = new THREE.DirectionalLight(0xffd9a0, 2.2); key.position.set(1.4, 3, 2.2); sc.add(key);
  const rim = new THREE.DirectionalLight(0x66ccff, 1.4); rim.position.set(-2, 2, -1.5); sc.add(rim);
  const g = buildMesh();
  sc.add(g);
  let raf = 0;
  const t0 = performance.now();
  const loop = () => {
    const t = (performance.now() - t0) / 1000;
    _pollPad();
    g.rotation.y = Math.sin(t * 0.55) * 0.4;
    g.position.y = Math.sin(t * 1.3) * 0.015;
    r.render(sc, cam);
    raf = requestAnimationFrame(loop);
  };
  loop();
  return () => {
    cancelAnimationFrame(raf);
    g.traverse(o => {
      if (!o.isMesh) return;
      o.geometry?.dispose();
      [].concat(o.material).forEach(m => m?.dispose());
    });
    r.dispose();
    r.forceContextLoss();
  };
}

function _render() {
  const { circuits, unlocked } = _opts;
  const c    = circuits[_sel];
  const open = unlocked.has(c.id);
  const col  = open ? ACCENT[c.id] : 'rgba(255,240,200,.3)';
  const d    = open ? _trackPath(c.id) : '';

  _el.querySelectorAll('.rl-tile').forEach((t, i) => {
    const sel = i === _sel;
    t.style.borderColor = sel ? (unlocked.has(circuits[i].id) ? ACCENT[circuits[i].id] : 'rgba(255,240,200,.5)') : '';
    t.style.boxShadow   = sel ? `0 0 18px ${unlocked.has(circuits[i].id) ? ACCENT[circuits[i].id] + '55' : 'transparent'}` : '';
    t.style.color       = sel && unlocked.has(circuits[i].id) ? CREAM : '';
  });

  _el.querySelector('#rl-stage').innerHTML = open ? `
    <svg viewBox="0 0 100 100" style="position:absolute;inset:6% 10%;width:80%;height:88%;overflow:visible">
      <path d="${d}" fill="none" stroke="${col}" stroke-width="2.4" stroke-opacity=".18" stroke-linejoin="round"/>
      <path d="${d}" fill="none" stroke="${col}" stroke-width=".7" stroke-linejoin="round"
            style="filter:drop-shadow(0 0 2px ${col})"/>
      <path d="${d}" fill="none" stroke="#fff" stroke-width=".5" stroke-dasharray="2 8" stroke-opacity=".6"
            style="animation:rl-flow 2.4s linear infinite"/>
      <circle r="1.6" fill="#fff" style="filter:drop-shadow(0 0 3px ${col})">
        <animateMotion dur="7s" repeatCount="indefinite" path="${d}"/>
      </circle>
    </svg>
    <div style="position:absolute;left:22px;bottom:16px;font-size:26px;letter-spacing:.18em;color:${col};
         text-shadow:0 0 14px ${col}88">${c.name.replace('Circuit ', '').toUpperCase()}</div>`
    : `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
         font-size:22px;letter-spacing:.5em;color:rgba(255,240,200,.25)">VERROUILLÉ</div>`;

  const r    = getRecord(c.id);
  const perf = open ? _recordPerf(c) : 0;
  _el.querySelector('#rl-say').textContent = open ? (RACE_LOBBY.lines[c.id] ?? '') : RACE_LOBBY.locked;
  _el.querySelector('#rl-info').innerHTML = open ? `
    <div class="rl-row"><span>FORMAT</span><b>${_format(c)}</b></div>
    <div class="rl-row"><span>RECORD</span><b>${fmtRecord(c.id, r)}</b></div>
    ${c.mode === 'laps' ? `<div class="rl-row"><span>MEILLEUR TOUR</span><b>${fmtLapTime(r.bestLap)}</b></div>` : ''}
    <div class="rl-row"><span>PERFORMANCE</span><b>${perf > 0 ? Math.round(perf * 100) + ' %' : '—'}</b></div>
    <div style="height:5px;background:rgba(255,255,255,.08);border-radius:2px;overflow:hidden;margin-top:4px">
      <div style="height:100%;width:${Math.min(100, perf * 50)}%;background:${col};box-shadow:0 0 8px ${col}"></div>
    </div>
    <div class="rl-row" style="margin-top:14px;opacity:.7"><span>MORCEAU</span><b>${c.audio}</b></div>` : '';
  const go = _el.querySelector('#rl-go');
  go.disabled = !open;
  go.style.color = open ? col : '';
}

let _padDir = 0, _padT = 0;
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
  const n = _opts.circuits.length;
  const next = (i + n) % n;
  if (next === _sel) return;
  _sel = next;
  playHoverClick();
  _render();
}

function _launch() {
  const c = _opts.circuits[_sel];
  if (!_opts.unlocked.has(c.id)) return;
  playValidateClick();
  const onLaunch = _opts.onLaunch;
  closeRaceLobby();
  onLaunch(c);
}

function _onKey(e) {
  if (!_el) return;
  const k = e.code;
  if (k === 'ArrowLeft' || k === 'KeyA')        _select(_sel - 1);
  else if (k === 'ArrowRight' || k === 'KeyD')  _select(_sel + 1);
  else if (k === 'Enter' || k === 'Space')      _launch();
  else if (k === 'Escape' || k === 'Backspace') closeRaceLobby();
  else return;
  e.preventDefault();
  e.stopPropagation();
}

// opts : { circuits, unlocked (Set d'ids), first (id à présélectionner), buildPortrait, onLaunch(c), onShop() }
export function openRaceLobby(opts) {
  if (_el) return;
  _opts = opts;
  const firstIdx = opts.circuits.findIndex(c => c.id === opts.first);
  _sel = firstIdx >= 0 ? firstIdx : Math.max(0, opts.circuits.findIndex(c => opts.unlocked.has(c.id)));
  _injectStyle();

  _el = document.createElement('div');
  _el.id = 'race-lobby';
  Object.assign(_el.style, {
    position: 'fixed', inset: '0', zIndex: '8000', overflow: 'auto',
    background: 'radial-gradient(ellipse at 70% 30%, rgba(40,26,60,.9), rgba(4,3,10,.96) 70%)',
    backdropFilter: 'blur(6px)',
    fontFamily: "'Courier New', monospace", color: CREAM,
  });
  _el.innerHTML = `
    <div style="max-width:1180px;margin:0 auto;padding:6vh 40px 4vh;display:grid;grid-template-columns:1fr 340px;gap:34px">
      <div>
        <div style="font-size:11px;letter-spacing:.45em;color:${DIM}">DIRECTEUR DE COURSE</div>
        <div style="font-size:24px;letter-spacing:.12em;margin-top:8px">choisis un circuit</div>
        <div id="rl-tiles" style="display:flex;gap:10px;margin:26px 0 22px">
          ${opts.circuits.map((c, i) => opts.unlocked.has(c.id)
            ? `<button class="rl-tile" data-i="${i}">
                 <svg viewBox="0 0 100 100" style="width:66%;height:66%"><path d="${_trackPath(c.id)}" fill="none"
                   stroke="${ACCENT[c.id]}" stroke-width="3" stroke-linejoin="round"/></svg>
                 <span>${c.name.replace('Circuit ', '').toUpperCase()}</span></button>`
            : `<button class="rl-tile locked" data-i="${i}" title="verrouillé"><span style="margin:auto;font-size:26px">?</span></button>`).join('')}
        </div>
        <div id="rl-stage" style="position:relative;height:42vh;min-height:260px;border:1px solid rgba(255,240,200,.14);
             border-radius:16px;background:rgba(0,0,0,.35)"></div>
      </div>
      <div>
        <div style="position:relative;width:260px;height:260px;margin:4px auto 0">
          <div style="position:absolute;inset:18px;border-radius:50%;border:1px solid rgba(255,240,200,.18);
               background:radial-gradient(circle,rgba(120,80,200,.25),rgba(0,0,0,0) 70%)"></div>
          <canvas id="rl-portrait" style="position:absolute;inset:0;width:260px;height:260px"></canvas>
        </div>
        <div id="rl-say" style="min-height:64px;font-size:13px;line-height:1.55;margin:6px 0 18px;padding:12px 14px;
             border-left:2px solid rgba(255,240,200,.3);background:rgba(255,255,255,.03)"></div>
        <div id="rl-info" style="color:${DIM}"></div>
        <div style="display:flex;flex-direction:column;gap:9px;margin-top:22px">
          <button id="rl-go"   class="rl-btn rl-nav go">LANCER</button>
          <button id="rl-shop" class="rl-btn rl-nav">AMÉLIORATIONS</button>
          <button id="rl-back" class="rl-btn rl-nav" style="opacity:.6">RETOUR</button>
        </div>
        <div style="margin-top:16px;font-size:9px;letter-spacing:.25em;color:rgba(255,240,200,.25);text-align:center">
          ← → CHOISIR · ENTRÉE LANCER · ÉCHAP RETOUR</div>
      </div>
    </div>`;
  document.body.appendChild(_el);

  // Une tuile déjà sélectionnée se lance au second clic (A deux fois à la manette).
  _el.querySelectorAll('.rl-tile').forEach(t => t.addEventListener('click', () => {
    const i = +t.dataset.i;
    if (i === _sel) _launch(); else _select(i);
  }));
  _el.querySelector('#rl-go').addEventListener('click', _launch);
  _el.querySelector('#rl-back').addEventListener('click', closeRaceLobby);
  _el.querySelector('#rl-shop').addEventListener('click', () => { const s = _opts.onShop; closeRaceLobby(); s(); });
  window.addEventListener('keydown', _onKey, true);
  setPlayerFrozen(true);

  _stopPortrait = _startPortrait(_el.querySelector('#rl-portrait'), opts.buildPortrait);
  _render();
}

export function closeRaceLobby() {
  if (!_el) return;
  window.removeEventListener('keydown', _onKey, true);
  _stopPortrait?.(); _stopPortrait = null;
  _el.remove(); _el = null;
  setPlayerFrozen(false);
}

export function isRaceLobbyOpen() { return !!_el; }
