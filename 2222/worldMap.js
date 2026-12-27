// Voyage entre les mondes (remplace les portails, 16/12) : touche M / Select ouvre la carte des mondes.
// Depuis le 24/12, une seule planète (worldGlobe.js) : les mondes de l'histoire posés à sa surface, reliés
// dans l'ordre de l'histoire, l'antenne en orbite. La constellation laissait croire à un astre par monde.
// Partir : le globe pivote, la caméra pique sur le lieu jusqu'à sa couleur, qui couvre le chargement puis
// s'ouvre en iris sur la sonde, à son point d'apparition (planche validée le 16/12 : iris, ×1).
// La même carte sert au choix du monde de l'écran d'accueil (makeConstellation, main.js).
// À droite du globe, la fiche du lieu survolé (planche du 25/12) : vignette, ce qu'on y fait, ce qu'on y trouve.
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
import { TRAVEL as T, INVENTORY as I, VESTIGES, SONAR_COMPLETION } from './dialogues.js';
import { hasRecord } from './minigames/runner/circuits.js';
import { getIslandShooterRecord } from './minigames/islandShooter/index.js';
import { RAIN_STOPPED } from './calendar.js';
import { FREED_KEY } from './mignon.js';
import { MATERIALS, materialIcon } from './inventory.js';
import { VIGNETTES, VIGNETTE_CSS, actIcon } from './worldVignettes.js';
import { makeGlobe } from './worldGlobe.js';

// Mêmes couleurs que les ronds de l'écran d'accueil (index.html).
export const WORLD_COLORS = {
  [LV.FOREST]: '#FF8833', [LV.OCEAN]: '#4422FF', [LV.MOUNTAINS]: '#44FF88', [LV.SPACE]: '#00CCFF',
  [LV.ISLAND]: '#22DDBB', [LV.DESERT]: '#FFDD00', [LV.CITY]: '#AA00FF', [LV.ANTENNA]: '#AAEEFF', [LV.TESTBED]: '#FF4FA0',
  [LV.PLATEAU]: '#FFB347',
};
// Banc d'essai du mode de tir (levels/testbed.js) : en dev seulement, toujours ouvert, hors du fil.
// Le plateau télé (levels/plateau.js) : ouvert dès la forêt, comme l'antenne.
const WORLDS = [...STORY_ORDER, LV.ANTENNA, LV.PLATEAU, ...(import.meta.env.DEV ? [LV.TESTBED] : [])];
const SATELLITES = [LV.ANTENNA, LV.PLATEAU, LV.TESTBED];
const IRIS_MS = 800;

let _el = null, _map = null, _open = false, _leaving = false, _stopSky = null, _styled = false;
let _blocked = false;

const _hasPad   = () => !!navigator.getGamepads?.().some(Boolean);
const _reachable = lv => SATELLITES.includes(lv) || isLevelUnlocked(lv);
const _slug     = lv => lv === LV.TESTBED ? 'testbed' : lv === LV.PLATEAU ? 'plateau' : getAudioSlug(lv);
const _name     = lv => T.places[_slug(lv)];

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
    .wm-row { position: relative; display: flex; align-items: center; gap: 32px; }
    .wm-stage { position: relative; width: min(58vw, 900px); aspect-ratio: 1000 / 680; cursor: grab; touch-action: none; }
    .wm-stage.grabbing { cursor: grabbing; }
    .wm-stage canvas.wm-globe { position: absolute; inset: 0; width: 100%; height: 100%; }
    .wm-star { position: absolute; left: 0; top: 0; width: 44px; height: 44px; margin: -22px 0 0 -22px; padding: 0; border: 0; border-radius: 50%;
      background: none; cursor: pointer; outline-offset: 6px; }
    .wm-star::before { content: ''; position: absolute; inset: 10px; border-radius: 50%;
      background: radial-gradient(circle, #fff 0%, var(--c) 55%); box-shadow: 0 0 16px var(--c), 0 0 4px var(--c);
      transition: transform .25s ease, box-shadow .25s ease; }
    .wm-star.antenna::before { inset: 14px; }
    .wm-star.on::before { transform: scale(1.55); box-shadow: 0 0 40px var(--c), 0 0 10px var(--c); }
    .wm-star.fresh::before { animation: wm-pulse 1.4s ease-in-out infinite; }
    .wm-star.here::after { content: ''; position: absolute; inset: 0; border-radius: 50%;
      border: 1px dashed rgba(255,240,200,.7); animation: wm-spin 9s linear infinite; }
    .wm-star { transition: opacity .2s ease; }
    .wm-star.hid { opacity: 0; pointer-events: none; }
    .wm-star.locked { cursor: default; pointer-events: none; }
    .wm-star.locked::before { inset: 19px; background: rgba(255,240,200,.25); box-shadow: none; }
    .wm-star.night::before { box-shadow: 0 0 30px var(--c), 0 0 10px var(--c), 0 0 60px var(--c); }
    .wm-star.lit::before { transform: scale(2.2); box-shadow: 0 0 70px var(--c), 0 0 20px #fff; }
    @keyframes wm-pulse { 50% { transform: scale(1.3); box-shadow: 0 0 34px var(--c), 0 0 8px var(--c); } }
    @keyframes wm-spin { to { transform: rotate(360deg); } }
    .wm-fiche { width: 380px; flex: none; padding: 20px 20px 22px; border: 1px solid rgba(255,240,200,.14); border-radius: 4px;
      background: rgba(8,8,26,.55); display: flex; flex-direction: column; gap: 15px; font-family: 'Press Start 2P', monospace;
      color: rgba(255,240,200,.9); transition: opacity .25s ease; }
    .wf-vign { position: relative; aspect-ratio: 8 / 5; border-radius: 6px; overflow: hidden; border: 1px solid rgba(255,240,200,.14);
      box-shadow: 0 16px 34px rgba(0,0,0,.45); }
    .wf-vign:empty { display: none; }
    .wf-kind, .wf-h { font-size: 8px; letter-spacing: .22em; text-transform: uppercase; color: rgba(255,240,200,.42); }
    .wf-name { font-size: 16px; line-height: 1.4; letter-spacing: .18em; text-transform: uppercase; }
    .wf-h { margin-bottom: -4px; }
    .wf-goals { display: flex; flex-direction: column; gap: 9px; margin: 0; padding: 0; list-style: none; }
    .wf-goal { display: flex; gap: 9px; align-items: center; font-size: 9px; line-height: 1.5; letter-spacing: .04em; min-width: 0; }
    .wf-goal svg { flex: none; width: 20px; height: 20px; color: color-mix(in srgb, var(--c) 65%, #fff); }
    .wf-goal.done { color: rgba(255,240,200,.4); }
    .wf-goal.done span { text-decoration: line-through; text-decoration-thickness: 2px; }
    .wf-goal.done svg { color: rgba(255,240,200,.3); }
    .wf-goal i { margin-left: auto; font-style: normal; color: #9ff5c8; }
    .wf-chars { display: flex; flex-wrap: wrap; gap: 7px; }
    .wf-finds { display: flex; flex-wrap: wrap; gap: 7px; }
    .wf-find { display: inline-flex; gap: 5px; align-items: center; font-size: 8px; line-height: 1.4; letter-spacing: .04em; padding: 6px 10px; border-radius: 999px;
      border: 1px solid rgba(255,240,200,.24); color: rgba(255,240,200,.66); }
    .wf-find svg { width: 14px; height: 14px; }
    .wf-sec { display: flex; flex-direction: column; gap: 15px; }
    .wf-sec:has(> :last-child:empty) { display: none; }
    ${VIGNETTE_CSS}
    @media (prefers-reduced-motion: reduce) { .wf-vign * { animation: none !important; } }
  `;
  document.head.appendChild(s);
}

// Objectifs de la fiche barrés une fois faits : le texte est dans TRAVEL.fiche (dialogues/common.js), chaque
// objectif y nomme sa vérification (3e champ) ; ce que le code sait de chaque lieu est ici.
const STELE   = { forest: 'l1_monolith', ocean: 'l4_monolith', mountains: 'l3_monolith', space: 'l2_monolith_2', island: 'l9_monolith', city: 'l5_monolith_2' };
const CIRCUIT = { city: 0, forest: 1, ocean: 2, desert: 3, mountains: 4, space: 5, island: 6 };
const RELEVE  = { mountains: ['panorama'], island: ['ile', 'banc', 'espece', 'plante'] };
const DONE = {
  sonar:  s => isSonarCollected(SONAR_COMPLETION[s]),
  stele:  s => !!STELE[s] && isSonarCollected(`stele:${VESTIGES[STELE[s]]}`),
  course: s => CIRCUIT[s] !== undefined && hasRecord(CIRCUIT[s]),
  releve: s => !!RELEVE[s]?.every(id => isSonarCollected(`releve:${id}`)),
  pluie:  () => isSonarCollected(RAIN_STOPPED),
  seance: () => isSonarCollected('cine:seance'),
  traque: () => isSonarCollected(FREED_KEY),
  sortie: () => isSonarCollected('sortie:reussie'),
};
// 'mission:<id>' : programme du mode de tir gagné (missions.js).
const _goalDone = (slug, check) => !!check &&
  (check.startsWith('mission:') ? !!getIslandShooterRecord(+check.slice(8))?.won : !!DONE[check]?.(slug));

// Globe, étoiles, fil et fiche dans `parent`. reachable(lv) : monde ouvert ; stateOf(lv) : mention en tête
// de fiche (ici, nouveau) ; la fiche suit le survol, souris ou manette ('gp-focus' de player.js) ; onPick(lv)
// au clic. clock : la face éclairée suit l'heure du monde (false à l'accueil : midi).
export function makeConstellation(parent, { reachable, stateOf = () => '', onPick, clock = true }) {
  _injectStyle();
  const row = document.createElement('div');
  row.className = 'wm-row';
  const stage = document.createElement('div');
  stage.className = 'wm-stage';
  const fiche = document.createElement('aside');
  fiche.className = 'wm-fiche';
  fiche.innerHTML = `<div class="wf-vign" role="img"></div><div class="wf-kind"></div><div class="wf-name"></div>
    <div class="wf-sec"><div class="wf-h">${T.goals}</div><ul class="wf-goals"></ul></div>
    <div class="wf-sec"><div class="wf-h">${T.chars}</div><div class="wf-chars"></div></div>
    <div class="wf-sec"><div class="wf-h">${T.mats}</div><div class="wf-finds"></div></div>`;
  row.append(stage, fiche);
  parent.append(row);
  const stars = WORLDS.map(lv => {
    const b = document.createElement('button');
    b.className = 'wm-star' + (SATELLITES.includes(lv) ? ' antenna' : '');
    b.dataset.lv = lv;
    b.style.setProperty('--c', WORLD_COLORS[lv]);
    b.addEventListener('mouseenter', () => { if (c.focused !== lv) playHoverClick(); focus(lv); });
    b.addEventListener('gp-focus', () => focus(lv));
    b.addEventListener('click', () => onPick(lv));
    stage.appendChild(b);
    return b;
  });

  // Les étoiles suivent le globe à chaque image ; cachées quand leur lieu passe derrière.
  const globe = makeGlobe(stage, {
    colors: WORLD_COLORS, sats: SATELLITES.filter(lv => WORLDS.includes(lv)), clock,
    onFrame() {
      for (const b of stars) {
        const lv = +b.dataset.lv, p = globe.project(lv);
        if (!p) continue;
        b.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`;
        b.classList.toggle('hid', !p[2]);
        b.classList.toggle('night', !b.classList.contains('locked') && globe.isNight(lv));
      }
    },
  });

  function focus(lv) {
    if (!reachable(lv)) return;
    c.focused = lv;
    for (const b of stars) b.classList.toggle('on', +b.dataset.lv === lv);
    const slug = _slug(lv), f = { goals: [], chars: [], mats: [], ...T.fiche[slug] }, state = stateOf(lv);
    fiche.style.setProperty('--c', WORLD_COLORS[lv]);
    const v = fiche.querySelector('.wf-vign');
    v.innerHTML = VIGNETTES[slug]?.() ?? '';
    v.setAttribute('aria-label', _name(lv));
    fiche.querySelector('.wf-kind').textContent = (SATELLITES.includes(lv) ? T.inOrbit : T.onPlanet) + (state ? ` · ${state}` : '');
    fiche.querySelector('.wf-name').textContent = _name(lv);
    fiche.querySelector('.wf-goals').innerHTML = f.goals.map(([ic, l, check]) => {
      const done = _goalDone(slug, check);
      return `<li class="wf-goal${done ? ' done' : ''}">${actIcon(ic)}<span>${l}</span>${done ? '<i>✓</i>' : ''}</li>`;
    }).join('');
    const met = f.chars.filter(([who]) => isSonarCollected(`met:${lv}:${who}`));
    fiche.querySelector('.wf-chars').innerHTML = met.map(([, l]) => `<span class="wf-find">${l}</span>`).join('');
    fiche.querySelector('.wf-finds').innerHTML =
      f.mats.map(id => `<span class="wf-find">${materialIcon(MATERIALS.find(m => m.id === id))}${I.materials[id].name}</span>`).join('');
  }

  const c = {
    stage, focused: null, focus, dive: globe.dive,
    refresh({ here = null, fresh = () => false } = {}) {
      for (const b of stars) {
        const lv = +b.dataset.lv, ok = reachable(lv);
        b.classList.toggle('locked', !ok);
        b.classList.toggle('here', lv === here);
        b.classList.toggle('fresh', ok && fresh(lv));
        b.classList.remove('lit', 'on');
      }
      globe.refresh(reachable);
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
// Les 8 voisines de la maquette du planétarium (space.js : rayon, couleur, anneau), en décor : petites, pâles,
// sans nom, chacune sur sa grande ellipse vers les bords de l'écran, loin de la planète qu'on visite.
const NEIGH = [
  [48, '#4466BB', '#6699CC', .42], [32, '#BB5522'], [56, '#66BBCC', '#99CCDD', -.52], [20, '#CCAA44'],
  [26, '#AA66FF', '#9955DD', .55], [14, '#DDEEFF'], [42, '#44AA66'], [10, '#FF8855'],
];
export function startStarSky(c) {
  const x = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  const stars = Array.from({ length: 170 }, () => ({ x: Math.random() * c.width, y: Math.random() * c.height,
    r: Math.random() < 0.1 ? 1.4 : 0.8, p: Math.random() * 6.28, s: 0.6 + Math.random() * 1.6 }));
  const planets = NEIGH.map(([r, col, ring, tilt], i) => ({ size: 3 + r / 56 * 9, col, ring, tilt,
    a0: i / NEIGH.length * Math.PI * 2 + .3, w: (i % 2 ? 1 : -1) * (.012 + (i % 4) * .004), k: .86 + (i % 3) * .06 }));
  let raf = 0, on = true;
  const draw = now => {
    x.clearRect(0, 0, c.width, c.height);
    for (const s of stars) {
      x.globalAlpha = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(now / 1000 * s.s + s.p));
      x.fillStyle = '#FFF0C8';
      x.fillRect(s.x, s.y, s.r, s.r);
    }
    const W = c.width, H = c.height, t = isLite() ? 0 : now / 1000;
    for (const p of planets) {
      const a = p.a0 + t * p.w, px = W / 2 + Math.cos(a) * W * .46 * p.k, py = H / 2 + Math.sin(a) * H * .42 * p.k;
      x.globalAlpha = .6;
      const g = x.createRadialGradient(px - p.size * .35, py - p.size * .35, 0, px, py, p.size);
      g.addColorStop(0, '#fff'); g.addColorStop(.35, p.col); g.addColorStop(1, '#0A0A1E');
      x.fillStyle = g;
      x.beginPath(); x.arc(px, py, p.size, 0, Math.PI * 2); x.fill();
      if (p.ring) {
        x.globalAlpha = .35; x.strokeStyle = p.ring; x.lineWidth = Math.max(1, p.size * .25);
        x.beginPath(); x.ellipse(px, py, p.size * 1.9, p.size * .5, p.tilt, 0, Math.PI * 2); x.stroke();
      }
    }
    x.globalAlpha = 1;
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

// Départ : le globe pique sur le lieu choisi (worldGlobe.js) jusqu'à ce que sa couleur remplisse
// l'écran. Un voile de cette couleur, au-dessus du fondu au noir (z 101 > 100), couvre le
// chargement, puis s'ouvre en iris sur la sonde.
async function _go(lv) {
  if (!_open || _leaving || !_reachable(lv)) return;
  if (lv === currentLevel) { closeWorldMap(); return; }
  _leaving = true;
  playValidateClick();
  const fill = _el.querySelector('.wm-fill');
  fill.style.background = WORLD_COLORS[lv];
  for (const e of _el.querySelectorAll('.wm-title, .wm-fiche, .wm-foot')) e.style.opacity = '0';
  for (const b of _map.stage.querySelectorAll('.wm-star')) b.style.opacity = +b.dataset.lv === lv ? '' : '0';
  _map.stage.querySelector(`.wm-star[data-lv="${lv}"]`).classList.add('lit');
  let toned = false;
  await _map.dive(lv, u => {
    if (!toned) { toned = true; playTone(220, { dur: 0.81, vol: 0.06, type: 'sine', to: 1200 }); }
    fill.style.opacity = String(Math.max(0, (u - 0.7) / 0.3));
  });
  const veil = _veil(WORLD_COLORS[lv]);
  _leaving = false;
  _open = false;
  _stopSky?.();
  _el.classList.remove('shown');
  _el.style.display = 'none';
  fill.style.opacity = '';
  for (const e of _el.querySelectorAll('.wm-title, .wm-fiche, .wm-foot')) e.style.opacity = '';
  for (const b of _map.stage.querySelectorAll('.wm-star')) b.style.opacity = '';
  setShopOpen(false);
  if (lv !== LV.TESTBED) markLevelVisited(lv);
  await loadLevel(lv);
  _iris(veil);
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

// ── Annonce d'un monde qui s'ouvre (fin de zone) : une bulle au-dessus de la sonde, une seule
// fois par monde, dès qu'aucune cinématique ni dialogue n'occupe l'écran. La jauge pleine passe par
// la même bulle (announceTransmit), mais à chaque fois : c'est le moment d'aller à l'antenne.
const _pending = [];
let _hint = null, _hintT = 0;
export function announceTravel(lv) {
  if (lv === undefined || isSonarCollected(`voyage:${lv}`) || _pending.includes(lv)) return;
  _pending.push(lv);
}
export function announceTransmit() {
  if (!_pending.includes('transmit')) _pending.push('transmit');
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
  const transmit = lv === 'transmit';
  markSonarCollected(`voyage:${transmit ? LV.ANTENNA : lv}`);
  _hint = makeWorldHint();
  _hint.setText(transmit ? T.transmit(_hasPad()) : T.unlocked(_name(lv), _hasPad()));
  _hint.show();
  _hintT = transmit ? 8 : 6;
  playTone(660, { dur: 0.6, vol: 0.08, type: 'sine', to: 990 });
}
