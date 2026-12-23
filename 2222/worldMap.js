// Voyage entre les mondes (remplace les portails, 16/12) : touche M / Select ouvre la
// constellation des mondes débloqués, reliés dans l'ordre de l'histoire, l'antenne en satellite.
// Partir plonge dans l'étoile jusqu'à sa couleur, qui couvre le chargement puis s'ouvre en iris sur la sonde,
// à son point d'apparition (planche validée le 16/12 : plongeon + iris, ×1).
// La même constellation sert au choix du monde de l'écran d'accueil (makeConstellation, main.js).
import { STORY_ORDER, LV } from './levelIds.js';
import { currentLevel, loadLevel, getAudioSlug, isLevelLoading } from './levelManager.js';
import { isLevelUnlocked, getVisitedLevels, markLevelVisited, setShopOpen, isSonarCollected, markSonarCollected } from './idle.js';
import { getPlayer } from './player.js';
import { camera } from './world.js';
import { save } from './saveManager.js';
import { playHoverClick, playValidateClick, playTone } from './audio/sfx.js';
import { isCinematicPlaying } from './cinematics/index.js';
import { makeWorldHint } from './worldHint.js';
import { setWatchActive } from './worldClock.js';
import { isLite } from './quality.js';
import { TRAVEL as T } from './dialogues.js';

// Mêmes couleurs que les ronds de l'écran d'accueil (index.html).
const COLORS = {
  [LV.FOREST]: '#FF8833', [LV.OCEAN]: '#4422FF', [LV.MOUNTAINS]: '#44FF88', [LV.SPACE]: '#00CCFF',
  [LV.ISLAND]: '#22DDBB', [LV.DESERT]: '#FFDD00', [LV.CITY]: '#AA00FF', [LV.ANTENNA]: '#AAEEFF', [LV.TESTBED]: '#FF4FA0',
};
// Repère 1000 × 600 : un fil qui serpente de gauche à droite, l'antenne à l'écart en bas.
const POS = {
  [LV.FOREST]: [95, 360], [LV.OCEAN]: [225, 235], [LV.MOUNTAINS]: [360, 330], [LV.SPACE]: [485, 160],
  [LV.ISLAND]: [625, 290], [LV.DESERT]: [765, 190], [LV.CITY]: [905, 320], [LV.ANTENNA]: [545, 505], [LV.TESTBED]: [905, 530],
};
// Banc d'essai du mode de tir (levels/testbed.js) : en dev seulement, toujours ouvert, hors du fil.
const WORLDS = [...STORY_ORDER, LV.ANTENNA, ...(import.meta.env.DEV ? [LV.TESTBED] : [])];
const SATELLITES = [LV.ANTENNA, LV.TESTBED];
const DIVE_MS = 810, IRIS_MS = 800;

let _el = null, _map = null, _open = false, _leaving = false, _stopSky = null, _styled = false;
let _blocked = false;

const _hasPad   = () => !!navigator.getGamepads?.().some(Boolean);
const _reachable = lv => SATELLITES.includes(lv) || isLevelUnlocked(lv);
const _name     = lv => T.places[lv === LV.TESTBED ? 'testbed' : getAudioSlug(lv)];

// Mini-jeux qui retiennent la sonde sur place (course de la Sphère, pacte, sortie du restaurant…).
export function setTravelBlocked(v) { _blocked = v; }
export function isTravelBlocked()   { return _blocked; }
export function isWorldMapOpen()    { return _open; }
// Niveaux d'où l'on voyage : l'histoire et l'antenne. Les autres ont leur propre sortie.
export const canTravelFrom = lv => !_blocked && !isLevelLoading() && (STORY_ORDER.includes(lv) || SATELLITES.includes(lv));

function _injectStyle() {
  if (_styled) return;
  _styled = true;
  const s = document.createElement('style');
  s.textContent = `
    #world-map { position: fixed; inset: 0; z-index: 60; display: none; overflow: hidden; flex-direction: column; align-items: center; justify-content: center; gap: 18px;
      background: radial-gradient(ellipse at 50% 40%, rgba(30,22,58,.9) 0%, rgba(8,8,20,.95) 70%);
      backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); color: rgba(255,240,200,.9);
      font-family: 'Press Start 2P', monospace; opacity: 0; transition: opacity .35s ease; }
    #world-map.shown { opacity: 1; }
    #world-map canvas.wm-sky { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    #world-map .wm-title { position: relative; font-size: 12px; letter-spacing: .5em; text-transform: uppercase; color: rgba(255,240,200,.55); }
    #world-map .wm-foot { position: relative; display: flex; gap: 28px; align-items: center; font-size: 8px; letter-spacing: .15em; color: rgba(255,240,200,.35); }
    #world-map .wm-home { font: inherit; font-size: 8px; letter-spacing: .15em; padding: 7px 10px; border-radius: 3px; cursor: pointer;
      background: transparent; color: rgba(255,240,200,.5); border: 1px solid rgba(255,240,200,.2); text-transform: uppercase; }
    #world-map .wm-home:hover { color: rgba(255,240,200,.9); border-color: rgba(255,240,200,.5); }
    #world-map .wm-fill { position: absolute; inset: 0; z-index: 5; pointer-events: none; opacity: 0; }
    #travel-veil { position: fixed; inset: 0; z-index: 101; pointer-events: none; display: none; }
    #travel-ring { position: fixed; z-index: 102; pointer-events: none; display: none; box-sizing: border-box; border-radius: 50%; border: 2px solid #fff; }
    .wm-stage { position: relative; width: min(92vw, 1000px); aspect-ratio: 1000 / 600; }
    .wm-stage svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .wm-star { position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; padding: 0; border: 0; border-radius: 50%;
      background: none; cursor: pointer; outline-offset: 6px; }
    .wm-star::before { content: ''; position: absolute; inset: 10px; border-radius: 50%;
      background: radial-gradient(circle, #fff 0%, var(--c) 55%); box-shadow: 0 0 16px var(--c), 0 0 4px var(--c);
      transition: transform .25s ease, box-shadow .25s ease; }
    .wm-star.antenna::before { inset: 14px; }
    .wm-star.on::before { transform: scale(1.55); box-shadow: 0 0 40px var(--c), 0 0 10px var(--c); }
    .wm-star.fresh::before { animation: wm-pulse 1.4s ease-in-out infinite; }
    .wm-star.here::after { content: ''; position: absolute; inset: 0; border-radius: 50%;
      border: 1px dashed rgba(255,240,200,.7); animation: wm-spin 9s linear infinite; }
    .wm-star.locked { cursor: default; pointer-events: none; }
    .wm-star.locked::before { inset: 19px; background: rgba(255,240,200,.25); box-shadow: none; }
    .wm-star.lit::before { transform: scale(2.2); box-shadow: 0 0 70px var(--c), 0 0 20px #fff; }
    @keyframes wm-pulse { 50% { transform: scale(1.3); box-shadow: 0 0 34px var(--c), 0 0 8px var(--c); } }
    @keyframes wm-spin { to { transform: rotate(360deg); } }
    .wm-label { position: relative; min-height: 48px; text-align: center; display: flex; flex-direction: column; gap: 12px;
      font-family: 'Press Start 2P', monospace; color: rgba(255,240,200,.9); }
    .wm-name { font-size: 14px; letter-spacing: .25em; text-transform: uppercase; }
    .wm-state { font-size: 8px; letter-spacing: .3em; text-transform: uppercase; color: rgba(255,240,200,.45); }
  `;
  document.head.appendChild(s);
}

// Étoiles, fil et libellé dans `parent`. reachable(lv) : monde ouvert ; stateOf(lv) : ligne sous le
// nom (au survol, souris ou manette : 'gp-focus' de player.js) ; onPick(lv) au clic.
export function makeConstellation(parent, { reachable, stateOf = () => '', onPick }) {
  _injectStyle();
  const stage = document.createElement('div');
  stage.className = 'wm-stage';
  stage.innerHTML = '<svg viewBox="0 0 1000 600"></svg>';
  const label = document.createElement('div');
  label.className = 'wm-label';
  label.innerHTML = '<div class="wm-name"></div><div class="wm-state"></div>';
  parent.append(stage, label);
  const svg = stage.querySelector('svg');
  const stars = WORLDS.map(lv => {
    const b = document.createElement('button');
    b.className = 'wm-star' + (SATELLITES.includes(lv) ? ' antenna' : '');
    b.dataset.lv = lv;
    b.style.left = `${POS[lv][0] / 10}%`;
    b.style.top  = `${POS[lv][1] / 6}%`;
    b.style.setProperty('--c', COLORS[lv]);
    b.addEventListener('mouseenter', () => { if (c.focused !== lv) playHoverClick(); focus(lv); });
    b.addEventListener('gp-focus', () => focus(lv));
    b.addEventListener('click', () => onPick(lv));
    stage.appendChild(b);
    return b;
  });

  function focus(lv) {
    if (!reachable(lv)) return;
    c.focused = lv;
    for (const b of stars) b.classList.toggle('on', +b.dataset.lv === lv);
    label.querySelector('.wm-name').textContent = _name(lv);
    label.querySelector('.wm-state').textContent = stateOf(lv);
  }

  const c = {
    stage, focused: null, focus,
    // Le fil : plein entre deux mondes ouverts, pointillé jusqu'au prochain monde encore éteint.
    refresh({ here = null, fresh = () => false } = {}) {
      for (const b of stars) {
        const lv = +b.dataset.lv, ok = reachable(lv);
        b.classList.toggle('locked', !ok);
        b.classList.toggle('here', lv === here);
        b.classList.toggle('fresh', ok && fresh(lv));
        b.classList.remove('lit', 'on');
      }
      let h = '';
      for (let i = 0; i < STORY_ORDER.length - 1; i++) {
        const a = STORY_ORDER[i], b = STORY_ORDER[i + 1];
        if (!reachable(a)) break;
        const [x1, y1] = POS[a], [x2, y2] = POS[b];
        h += reachable(b)
          ? `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(255,240,200,.32)" stroke-width="1.5"/>`
          : `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(255,240,200,.14)" stroke-width="1" stroke-dasharray="3 7"/>`;
      }
      svg.innerHTML = h;
      c.focused = null;
    },
    // Étoiles ouvertes, `first` en tête : la navigation manette sélectionne le premier élément.
    items(first) {
      const open = stars.filter(b => !b.classList.contains('locked'));
      const f = open.find(b => +b.dataset.lv === first);
      return f ? [f, ...open.filter(b => b !== f)] : open;
    },
  };
  return c;
}

function _build() {
  _injectStyle();
  _el = document.createElement('div');
  _el.id = 'world-map';
  _el.innerHTML = `
    <canvas class="wm-sky"></canvas>
    <div class="wm-fill"></div>
    <div class="wm-title">${T.title}</div>
    <div class="wm-foot"><span class="wm-keys"></span><button class="wm-home">${T.home}</button></div>`;
  document.body.appendChild(_el);
  const foot = _el.querySelector('.wm-foot');
  _map = makeConstellation(_el, {
    reachable: _reachable,
    stateOf: lv => lv === currentLevel ? T.here : !getVisitedLevels().includes(lv) && !SATELLITES.includes(lv) ? T.fresh : '',
    onPick: _go,
  });
  _el.appendChild(foot);
  // Rechargement plutôt que réafficher le menu : un 2e démarrage dans la même page repartait de
  // la save lue au chargement et gardait l'état d'exploration, de la Veillée et du mode de tir.
  _el.querySelector('.wm-home').addEventListener('click', () => { save(currentLevel); location.reload(); });
  // M se bascule dans main.js : ici, l'ouverture pendant le même keydown refermait aussitôt la carte.
  window.addEventListener('keydown', e => {
    if (_open && e.code === 'Escape') { e.stopImmediatePropagation(); closeWorldMap(); }
  }, true);
}

// ── Ciel étoilé du fond, sur un canevas 2D : carte du voyage et constellation de l'écran d'accueil (main.js).
// Renvoie de quoi l'arrêter.
export function startStarSky(c) {
  const x = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  const stars = Array.from({ length: 170 }, () => ({ x: Math.random() * c.width, y: Math.random() * c.height,
    r: Math.random() < 0.1 ? 1.4 : 0.8, p: Math.random() * 6.28, s: 0.6 + Math.random() * 1.6 }));
  let raf = 0, on = true;
  const draw = now => {
    x.clearRect(0, 0, c.width, c.height);
    for (const s of stars) {
      x.globalAlpha = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(now / 1000 * s.s + s.p));
      x.fillStyle = '#FFF0C8';
      x.fillRect(s.x, s.y, s.r, s.r);
    }
    if (on && !isLite()) raf = requestAnimationFrame(draw);
  };
  draw(performance.now());
  return () => { on = false; cancelAnimationFrame(raf); };
}

export function openWorldMap() {
  if (_open) return;
  if (!_el) _build();
  _open = true; _leaving = false;
  _map.refresh({ here: currentLevel, fresh: lv => !SATELLITES.includes(lv) && !getVisitedLevels().includes(lv) });
  _el.querySelector('.wm-keys').textContent = T.keys(_hasPad());
  _el.style.display = 'flex';
  requestAnimationFrame(() => _el.classList.add('shown'));
  setShopOpen(true);     // bloque les touches du jeu, comme le menu Tab
  setWatchActive(false);
  _stopSky = startStarSky(_el.querySelector('canvas.wm-sky'));
  playTone(520, { dur: 0.35, vol: 0.05, type: 'sine', to: 780 });
  _map.focus(currentLevel);
}

export function closeWorldMap() {
  if (!_open || _leaving) return;
  _open = false;
  _stopSky?.();
  _el.classList.remove('shown');
  _el.style.display = 'none';
  setShopOpen(false);
}

// Départ : la constellation plonge dans l'étoile choisie (zoom centré sur elle) jusqu'à ce que sa couleur
// remplisse l'écran. Un voile de cette couleur, au-dessus du fondu au noir (z 101 > 100), couvre le
// chargement, puis s'ouvre en iris sur la sonde.
const _easeIn3 = 'cubic-bezier(.32, 0, .67, 0)';
function _go(lv) {
  if (!_open || _leaving || !_reachable(lv)) return;
  if (lv === currentLevel) { closeWorldMap(); return; }
  _leaving = true;
  playValidateClick();
  playTone(220, { dur: DIVE_MS / 1000, vol: 0.06, type: 'sine', to: 1200 });
  const stage = _map.stage, fill = _el.querySelector('.wm-fill');
  stage.style.transformOrigin = `${POS[lv][0] / 10}% ${POS[lv][1] / 6}%`;
  stage.style.transition = `transform ${DIVE_MS}ms ${_easeIn3}`;
  fill.style.background = COLORS[lv];
  fill.style.transition = `opacity ${DIVE_MS * 0.3}ms ${_easeIn3} ${DIVE_MS * 0.7}ms`;
  for (const e of _el.querySelectorAll('.wm-title, .wm-label, .wm-foot')) e.style.opacity = '0';
  // Lecture forcée de la mise en page : sans elle, le navigateur peut appliquer transition et zoom
  // dans la même passe et sauter directement à la fin.
  void stage.offsetWidth;
  stage.style.transform = 'scale(70)';
  fill.style.opacity = '1';
  setTimeout(async () => {
    const veil = _veil(COLORS[lv]);
    _leaving = false;
    _open = false;
    _stopSky?.();
    _el.classList.remove('shown');
    _el.style.display = 'none';
    stage.style.transition = stage.style.transform = fill.style.transition = fill.style.opacity = '';
    for (const e of _el.querySelectorAll('.wm-title, .wm-label, .wm-foot')) e.style.opacity = '';
    setShopOpen(false);
    if (lv !== LV.TESTBED) markLevelVisited(lv);
    await loadLevel(lv);
    _iris(veil);
  }, DIVE_MS);
}

function _veil(color) {
  let v = document.getElementById('travel-veil');
  if (!v) {
    v = document.createElement('div'); v.id = 'travel-veil';
    const ring = document.createElement('div'); ring.id = 'travel-ring'; // hors du voile : son masque l'effacerait
    document.body.append(v, ring);
  }
  v.style.background = color;
  v.style.maskImage = v.style.webkitMaskImage = 'none';
  v.style.display = 'block';
  return v;
}

// Iris centré sur la sonde, projetée une image après le chargement (caméra recalée au spawn). Le
// fondu au noir est coupé net dessous : sa transition de 0,6 s se verrait dans le trou.
function _iris(v) {
  const fade = document.getElementById('fade-overlay'), tr = fade.style.transition;
  fade.style.transition = 'none';
  fade.style.opacity = '0';
  requestAnimationFrame(() => {
    fade.style.transition = tr;
    const p = getPlayer().position.clone().setY(getPlayer().position.y + 0.6).project(camera);
    const x = (p.x * 0.5 + 0.5) * innerWidth, y = (-p.y * 0.5 + 0.5) * innerHeight;
    const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 20;
    const ring = document.getElementById('travel-ring'), t0 = performance.now();
    ring.style.display = 'block';
    playTone(900, { dur: IRIS_MS / 1000, vol: 0.05, type: 'sine', to: 300 });
    const step = now => {
      const u = Math.min(1, (now - t0) / IRIS_MS), r = R * (1 - Math.pow(1 - u, 3));
      v.style.maskImage = v.style.webkitMaskImage = `radial-gradient(circle at ${x}px ${y}px, transparent ${r}px, #000 ${r + 1}px)`;
      Object.assign(ring.style, { left: `${x - r}px`, top: `${y - r}px`, width: `${2 * r}px`, height: `${2 * r}px`,
        opacity: String(0.7 * (1 - u)), borderWidth: `${6 * (1 - u) + 1}px` });
      if (u < 1) requestAnimationFrame(step);
      else v.style.display = ring.style.display = 'none';
    };
    requestAnimationFrame(step);
  });
}

// ── Annonce d'un monde qui s'ouvre (fin de zone, première jauge pleine) : une bulle au-dessus de
// la sonde, une seule fois par monde, dès qu'aucune cinématique ni dialogue n'occupe l'écran.
const _pending = [];
let _hint = null, _hintT = 0;
export function announceTravel(lv) {
  if (lv === undefined || isSonarCollected(`voyage:${lv}`) || _pending.includes(lv)) return;
  _pending.push(lv);
}

export function updateTravelHint(dt) {
  if (_hint) {
    _hintT -= dt;
    if (_hintT <= 0 || isLevelLoading()) { const h = _hint; _hint = null; h.hide(); setTimeout(() => h.dispose(), 600); }
    return;
  }
  if (!_pending.length || isLevelLoading() || isCinematicPlaying() || _open
      || document.getElementById('dialogue')?.classList.contains('visible')) return;
  const lv = _pending.shift();
  markSonarCollected(`voyage:${lv}`);
  _hint = makeWorldHint();
  _hint.setText(T.unlocked(_name(lv), _hasPad()));
  _hint.show();
  _hintT = 6;
  playTone(660, { dur: 0.6, vol: 0.08, type: 'sine', to: 990 });
}
