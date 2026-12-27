// Menu Tab (exploration) : maquette validée sur la board du mécano. Onglets Sonde (modules
// installés, bascules, essayage des cosmétiques en 3D), Inventaire (matériaux) et Walkman.
// Spirale du lobby de la radio en fond, police pixel du jeu (main.js force font-press).
import { MATERIALS, FAMILIES, getMaterial, materialIcon } from './inventory.js';
import { installedModules, toggleModule, usesOf } from './mecano.js';
import { upgrades, getData, setShopOpen } from './idle.js';
import { INVENTORY as T, LOOKS as L, WALKMAN as W } from './dialogues.js';
import { LOOKS as LOOK_LIST, LOOK_KINDS, wornLooks, startLookPreview } from './cosmetics.js';
import { getSonde, makeAvatar } from './avatar/index.js';
import { openCreator } from './creator.js';
import { ownsLook, setLook } from './inventory.js';
import { walkmanTracks, walkmanHere, playWalkman } from './walkman.js';
import { getWalkman, currentLevel } from './levelManager.js';
import { hasTour, queueTour } from './cinematics/tour.js';
import { observatoryTabLine } from './observatory.js';
import { startIntroVortex } from './introVortex.js';
import { isLite } from './quality.js';
import { setWatchActive } from './worldClock.js';
import { playHoverClick, playValidateClick } from './audio/sfx.js';


const VIOLET = [0x8A, 0x4F, 0xE0].map(c => c / 255);
const _fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
let _el = null, _stopVortex = null, _stopPreview = null, _tab = 'inventaire', _sel = null, _lastHover = null;
// Essayage : ce que montre la sonde du menu, porté ou non. Remis sur le porté à chaque ouverture.
let _try = null;

function _injectStyle() {
  const s = document.createElement('style');
  s.textContent = `
    #tab-menu { position: fixed; inset: 0; z-index: 60; display: none; overflow-y: auto;
      background: linear-gradient(160deg, rgba(27,38,54,.94) 0%, rgba(38,28,56,.94) 55%, rgba(20,34,42,.94) 100%);
      backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); color: rgba(255,240,200,.9);
      font-family: 'Press Start 2P', monospace; }
    #tab-menu-vortex { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    #tab-menu .tm { position: relative; max-width: 780px; margin: 0 auto; padding: 96px 24px 40px; display: flex; flex-direction: column; gap: 20px; }
    #tab-menu .tm-title { text-align: center; letter-spacing: .4em; font-size: 14px; text-transform: uppercase; }
    #tab-menu .tm-tabs { display: flex; justify-content: center; gap: 22px; }
    #tab-menu .tm-tab { background: none; border: 0; border-bottom: 1px solid transparent; padding: 0 0 8px; font: inherit; font-size: 10px;
      letter-spacing: .15em; text-transform: uppercase; color: rgba(255,240,200,.4); cursor: pointer; }
    #tab-menu .tm-tab.active { color: rgba(255,240,200,.9); border-bottom-color: rgba(255,240,200,.5); }
    #tab-menu .tm-h { font-size: 9px; letter-spacing: .2em; color: rgba(255,240,200,.45); margin: 4px 0 10px; text-transform: uppercase; }
    #tab-menu .tm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 8px; margin-bottom: 8px; }
    #tab-menu .tm-cell { position: relative; aspect-ratio: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
      padding: 6px; background: rgba(20,16,36,.55); border: 1px solid rgba(255,240,200,.15); border-radius: 4px; color: rgba(255,240,200,.85);
      font: inherit; font-size: 8px; line-height: 1.5; text-align: center; cursor: pointer; }
    #tab-menu .tm-cell:hover { border-color: rgba(255,240,200,.5); }
    #tab-menu .tm-cell svg { width: 34px; height: 34px; }
    #tab-menu .tm-cell b { position: absolute; top: 7px; right: 8px; font-weight: 400; font-size: 10px; }
    #tab-menu .tm-cell.zero { opacity: .35; }
    #tab-menu .tm-cell.sel { outline: 2px solid rgba(255,210,130,.8); }
    #tab-menu .tm-detail { font-size: 10px; line-height: 2; color: rgba(255,240,200,.75); padding: 12px 14px; border-radius: 3px; background: rgba(20,16,36,.55); min-height: 50px; }
    #tab-menu .tm-foot { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; font-size: 9px; letter-spacing: .08em;
      color: rgba(255,240,200,.45); border-top: 1px solid rgba(255,240,200,.1); padding-top: 14px; }
    #tab-menu .tm-close { cursor: pointer; }
    #tab-menu .tm-rows { display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; }
    #tab-menu .tm-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; align-items: center; font-size: 10px; line-height: 1.6;
      padding: 10px 12px; border-radius: 3px; background: rgba(20,16,36,.55); text-transform: uppercase; }
    #tab-menu .tm-pill { font: inherit; font-size: 9px; padding: 7px 10px; border-radius: 3px; border: 1px solid rgba(255,240,200,.3); background: transparent; color: rgba(255,240,200,.6); cursor: pointer; }
    #tab-menu .tm-pill.on { background: rgba(95,242,224,.15); border-color: #5FF2E0; color: #5FF2E0; }
    #tab-menu .tm-pips { display: flex; gap: 4px; }
    #tab-menu .tm-pips i { width: 14px; height: 6px; border-radius: 2px; background: rgba(255,240,200,.15); }
    #tab-menu .tm-pips i.on { background: rgba(255,240,200,.85); }
    #tab-menu .tm-note { font-size: 10px; line-height: 2; color: rgba(255,240,200,.55); }
    #tab-menu .tm-body { display: grid; grid-template-columns: 250px minmax(0, 1fr); gap: 22px; align-items: start; }
    #tab-menu .tm-body.full { grid-template-columns: minmax(0, 1fr); }
    #tab-menu .tm-probe { display: flex; justify-content: center; }
    #tab-menu .tm-probe[hidden] { display: none; }
    #tab-menu .tm-probe canvas { width: 240px; height: 240px; border-radius: 50%; background: radial-gradient(circle, rgba(255,240,200,.1), transparent 70%); }
    #tab-menu .tm-cycle { display: flex; align-items: center; gap: 8px; }
    #tab-menu .tm-cycle button { font: inherit; font-size: 10px; width: 28px; height: 28px; border-radius: 3px; border: 1px solid rgba(255,240,200,.25); background: transparent; color: rgba(255,240,200,.8); cursor: pointer; }
    #tab-menu .tm-cycle > span { min-width: 130px; text-align: center; }
    #tab-menu .tm-lock { display: block; font-size: 7px; color: rgba(255,210,130,.85); }
    #tab-menu button.tm-row { font: inherit; font-size: 10px; color: inherit; text-align: left; width: 100%; border: 1px solid transparent; cursor: pointer; }
    #tab-menu button.tm-row:hover { border-color: rgba(255,240,200,.5); }
    #tab-menu .tm-track.on { border-color: #5FF2E0; color: #5FF2E0; }
    #tab-menu .tm-row.locked { opacity: .35; }
    #tab-menu .tm-now { display: flex; align-items: center; gap: 12px; font-size: 10px; line-height: 1.6; padding: 10px 12px; border-radius: 4px; background: rgba(95,242,224,.08); border: 1px solid rgba(95,242,224,.4); text-transform: uppercase; }
    #tab-menu .tm-now > span:nth-child(2) { flex: 1; }
    #tab-menu .tm-eq { display: flex; align-items: flex-end; gap: 3px; height: 16px; }
    #tab-menu .tm-eq i { width: 3px; height: 30%; background: #5FF2E0; animation: tm-eq .9s ease-in-out infinite alternate; }
    #tab-menu .tm-eq i:nth-child(2) { animation-delay: -.3s; } #tab-menu .tm-eq i:nth-child(3) { animation-delay: -.6s; } #tab-menu .tm-eq i:nth-child(4) { animation-delay: -.15s; }
    #tab-menu .tm-eq.off i { animation: none; opacity: .35; }
    @keyframes tm-eq { from { height: 20%; } to { height: 100%; } }
    @media (max-width: 700px) { #tab-menu .tm-body { grid-template-columns: 1fr; } }
  `;
  document.head.appendChild(s);
}

function _build() {
  _injectStyle();
  _el = document.createElement('div');
  _el.id = 'tab-menu';
  _el.innerHTML = `<div class="tm">
      <div class="tm-title">${T.title}</div>
      <div class="tm-tabs"></div>
      <div class="tm-body"><div class="tm-probe"><canvas width="480" height="480"></canvas></div><div class="tm-main"></div></div>
      <div class="tm-foot"><span class="tm-data"></span><span class="tm-close">${T.help}</span></div>
    </div>`;
  document.body.appendChild(_el);
  _el.addEventListener('click', e => {
    const cell = e.target.closest('.tm-cell'), tab = e.target.closest('.tm-tab'), tog = e.target.closest('[data-toggle]');
    const cyc = e.target.closest('[data-cycle]'), track = e.target.closest('[data-track]'), av = e.target.closest('[data-atelier]');
    if (cell) _sel = cell.dataset.mat;
    else if (av) { playValidateClick(); closeTabMenu(); openCreator({ mode: 'edit' }); return; }
    else if (e.target.closest('[data-tour]')) { playValidateClick(); closeTabMenu(); queueTour(currentLevel, true); return; }
    else if (tab) _tab = tab.dataset.tab;
    else if (cyc) _cycle(cyc.dataset.cycle, Number(cyc.dataset.d));
    else if (track) playWalkman(track.dataset.track || null);
    else if (tog) { if (toggleModule(tog.dataset.toggle)) { playValidateClick(); closeTabMenu(); return; } }
    else if (e.target.closest('.tm-close')) { playValidateClick(); closeTabMenu(); return; }
    else return;
    playValidateClick();
    _render();
  });
  _el.addEventListener('mouseover', e => {
    const h = e.target.closest('.tm-cell, .tm-tab, .tm-pill, .tm-close, .tm-cycle button, button.tm-row');
    if (h && h !== _lastHover) playHoverClick();
    _lastHover = h;
  });
}

// Les flèches défilent tout ; ce qui est fabriqué est porté aussitôt, le reste n'est qu'essayé.
// Un cosmétique sans recette (cadeau de l'histoire) n'apparaît qu'une fois obtenu.
function _cycle(kind, d) {
  const list = LOOK_LIST[kind].filter(x => x.rec || ownsLook(kind, x.id)), i = list.findIndex(x => x.id === _try[kind]);
  _try[kind] = list[(i + d + list.length) % list.length].id;
  if (ownsLook(kind, _try[kind])) setLook(kind, _try[kind]);
}

function _looks() {
  const avatar = `<div class="tm-row"><span>${T.atelier}</span><button class="tm-pill" data-atelier>${T.atelierOpen}</button></div>`
    + (hasTour(currentLevel) ? `<div class="tm-row"><span>${T.tour}</span><button class="tm-pill" data-tour>${T.tourOpen}</button></div>` : '');
  return `<div class="tm-h">${T.sondeLooks}</div><div class="tm-rows">${avatar}${LOOK_KINDS.map(k => `
    <div class="tm-row"><span>${L.kinds[k]}</span><span class="tm-cycle">
      <button data-cycle="${k}" data-d="-1" aria-label="${L.kinds[k]} -">&lt;</button>
      <span>${L.names[k][_try[k]]}${ownsLook(k, _try[k]) ? '' : `<em class="tm-lock">${T.tryOn}</em>`}</span>
      <button data-cycle="${k}" data-d="1" aria-label="${L.kinds[k]} +">&gt;</button></span></div>`).join('')}</div>`;
}

function _sonde() {
  const mods = installedModules();
  if (!mods.length) return `<div class="tm-note">${T.sondeNone}</div>` + _looks();
  const rows = mods.map(m => `<div class="tm-row"><span>${m.name}${m.max > 1 ? ' ' + ROMAN[m.level - 1] : ''}</span>${m.max > 1
    ? `<span class="tm-pips">${Array.from({ length: m.max }, (_, i) => `<i class="${i < m.level ? 'on' : ''}"></i>`).join('')}</span>`
    : `<span>${m.id === 'watch' ? T.watchHint : T.installed}</span>`}</div>`).join('');
  const has = id => mods.some(m => m.id === id);
  const pill = (id, on) => `<div class="tm-row"><span>${mods.find(m => m.id === id).name}</span><button class="tm-pill${on ? ' on' : ''}" data-toggle="${id}">${on ? T.on : T.off}</button></div>`;
  const toggles = [
    has('wireframe') && pill('wireframe', upgrades.wireframe === 2),
    has('vortex') && pill('vortex', upgrades.vortexFloor === 2),
    has('umbrella') && `<div class="tm-row"><span>${mods.find(m => m.id === 'umbrella').name}</span><button class="tm-pill" data-toggle="umbrella">${T.invert}</button></div>`,
  ].filter(Boolean).join('');
  return `<div class="tm-h">${T.sondeModules}</div><div class="tm-rows">${rows}</div>` +
    (toggles ? `<div class="tm-h">${T.sondeToggles}</div><div class="tm-rows">${toggles}</div>` : '') + _looks();
}

function _walkman() {
  if (!upgrades.walkman) return `<div class="tm-note">${W.none}</div>`;
  const cur = getWalkman(), tracks = walkmanTracks(), name = tracks.find(t => t.slug === cur)?.name;
  const now = `<div class="tm-now"><span class="tm-eq${cur ? '' : ' off'}"><i></i><i></i><i></i><i></i></span>
    <span>${cur ? W.now(name) : W.idle}</span>${cur ? `<button class="tm-pill" data-track="">${W.stop}</button>` : ''}</div>`;
  const locked = tracks.filter(t => !t.name).length;
  const rows = tracks.filter(t => t.name).map(t =>
    `<button class="tm-row tm-track${t.slug === cur ? ' on' : ''}" data-track="${t.slug}"><span>${t.name}</span><span>${t.slug === cur ? W.playing : W.listen}</span></button>`).join('') +
    (locked ? `<div class="tm-row locked"><span>${W.locked(locked)}</span><span></span></div>` : '');
  return (walkmanHere() ? '' : `<div class="tm-note">${W.elsewhere}</div>`) + now + `<div class="tm-rows">${rows}</div>`;
}

// L'essayage tourne seulement onglet Sonde ouvert : son propre contexte WebGL, rendu à chaque image.
function _syncPreview() {
  const on = isTabMenuOpen() && _tab === 'sonde';
  if (on && !_stopPreview) _stopPreview = startLookPreview(_el.querySelector('.tm-probe canvas'), () => _try,
    { active: () => getSonde().style !== 'sonde', make: (scene, renderer, camera, core) => makeAvatar(getSonde(), { parent: scene, renderer, camera, core, lite: true }) });
  else if (!on && _stopPreview) { _stopPreview(); _stopPreview = null; }
}

function _inventaire() {
  const groups = FAMILIES.map(f => {
    const F = T.families[f];
    return `<div><div class="tm-h">${F.name} · ${F.where}</div><div class="tm-grid">${MATERIALS.filter(m => m.fam === f).map(m => {
      const n = getMaterial(m.id);
      return `<button class="tm-cell${n ? '' : ' zero'}${m.id === _sel ? ' sel' : ''}" data-mat="${m.id}">${materialIcon(m)}<b>${_fmt(n)}</b><span>${T.materials[m.id].name}</span></button>`;
    }).join('')}</div></div>`;
  }).join('');
  const M = _sel && T.materials[_sel], uses = _sel && usesOf(_sel);
  const obs = observatoryTabLine();
  return groups + (obs ? `<div class="tm-detail">${obs}</div>` : '') +
    `<div class="tm-detail">${M ? `${M.name.toUpperCase()} · ${M.src}<br>${uses.length ? T.uses(uses.join(', ')) : T.usesNone}` : T.pick}</div>`;
}

function _render() {
  _el.querySelector('.tm-tabs').innerHTML = Object.entries(T.tabs).map(([k, l]) =>
    `<button class="tm-tab${k === _tab ? ' active' : ''}" data-tab="${k}">${l}</button>`).join('');
  _el.querySelector('.tm-main').innerHTML = _tab === 'sonde' ? _sonde() : _tab === 'walkman' ? _walkman() : _inventaire();
  _el.querySelector('.tm-data').textContent = T.data(_fmt(getData()));
  _el.querySelector('.tm-probe').hidden = _tab !== 'sonde';
  _el.querySelector('.tm-body').classList.toggle('full', _tab !== 'sonde');
  _syncPreview();
}

export function isTabMenuOpen() { return _el?.style.display === 'block'; }

export function openTabMenu() {
  if (!_el) _build();
  _try = wornLooks();
  _el.style.display = 'block';
  _render();
  setShopOpen(true);    // bloque les touches du jeu, comme le dock
  setWatchActive(false); // au cas où T était tenue
  if (!isLite()) {
    // Un canevas neuf à chaque ouverture, libéré à la fermeture : la spirale ne sait pas
    // se mettre en pause, et un contexte WebGL gardé tournerait derrière le jeu.
    const c = document.createElement('canvas');
    c.id = 'tab-menu-vortex';
    _el.prepend(c);
    const stop = startIntroVortex(c, { value: 0.45 }, { hole: 0, dpr: 1, glow: [...VIOLET, 0.36], base: [...VIOLET.map(k => k * 0.5), 0] });
    _stopVortex = () => { stop(); c.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext(); c.remove(); };
  }
}

export function closeTabMenu() {
  _el.style.display = 'none';
  setShopOpen(false);
  _stopVortex?.();
  _stopVortex = null;
  _syncPreview();
}
