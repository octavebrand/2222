// Machine à capsules (ECONOMIE.md, phase 5 ; board claude.ai/artifact/RkacqQoMMqBMwE3F98rtJC) : le gacha
// du mode de tir, payé en data. Hors du pool de départ, un objet n'apparaît aux offrandes qu'une fois
// sa boule tirée (items.js, _allowed). La machine se vide : une boule tirée en sort, ni doublon ni pity.
// Un ensemble tient dans une seule boule, rare, qui débloque toutes ses pièces.
import * as THREE from 'three';
import { scene, enableShadows } from '../../world.js';
import { npcs } from '../../npc.js';
import { getData, spendData, setShopOpen } from '../../idle.js';
import { getDrawnBalls, addDrawnBall } from '../../inventory.js';
import { isExplorationMode } from '../../saveManager.js';
import { ITEMS } from './items.js';
import { dress, disposeTree } from './costumes.js';
import { buildCapsuleMachine } from './capsuleMachine.js';
import { CAPSULES as T, ISLAND_SHOOTER as S } from '../../dialogues.js';
import { startIntroVortex } from '../../introVortex.js';
import { isLite } from '../../quality.js';
import { playHoverClick, playValidateClick, playConfirmClick } from '../../audio/sfx.js';

// Objets disponibles dès la première partie. Le 17/12, la moitié en « verbes » (des objets qui changent ce que fait
// le tir) : avec 15 objets chiffrés sur 16, les premières parties se ressemblaient toutes. Œil de chouette, Cœur de
// pierre, Pointe d'os, Plume d'albatros, Silex et Surcharge sont passés dans la machine.
const START = ['heart', 'shield2', 'sap', 'feather', 'scope', 'fin', 'crab', 'walrus', 'periscope', 'top',
               'splash', 'coco', 'harpoon', 'boomerang', 'venom', 'thorns', 'compass'];
// Poids d'une boule : les légendaires sortent plutôt vers la fin, sans être garantis à la fin.
const WEIGHT = { c: 6, u: 4, r: 2, l: 1 };
const TIER_ORDER = ['l', 'r', 'u', 'c'];
const TIER_COL = { l: '#F2C14E', r: '#B67CFF', u: '#7CFF8A', c: '#BFE3FF' };
const SET_NAME = { eclipse: 'eclipse2', dragon: 'dragon3' };   // textes des ensembles (S.sets)
// Le prix monte à mesure que la machine se vide ; par dix, les dix suivantes moins 10 %.
const PRICE_FIRST = 2000, PRICE_LAST = 12000;

const _tier = w => (w >= 3 ? 'c' : w >= 2 ? 'u' : w >= 1 ? 'r' : 'l');
// Calculé au premier usage : items.js importe ce module, ITEMS n'existe pas encore à son évaluation.
let _balls = null;
function _all() {
  if (_balls) return _balls;
  _balls = [];
  const sets = {};
  for (const [id, it] of Object.entries(ITEMS)) {
    if (it.veiled || START.includes(id)) continue;
    if (it.set) (sets[it.set] ??= []).push(id);
    else _balls.push({ id, tier: _tier(it.w), pieces: [id], col: it.col });
  }
  for (const [set, pieces] of Object.entries(sets)) _balls.push({ id: set, tier: 'r', pieces, col: ITEMS[pieces[0]].col });
  return _balls;
}
const _ball = id => _all().find(b => b.id === id);
const _drawn = id => getDrawnBalls().includes(id);
const _left = () => _all().filter(b => !_drawn(b.id));

export function isItemUnlocked(id) {
  if (isExplorationMode() || START.includes(id)) return true;
  const set = ITEMS[id]?.set;
  return _drawn(set ?? id);
}

const _name = b => b.pieces.length > 1 ? S.sets[SET_NAME[b.id]].name : S.items[b.id].name;
const _desc = b => b.pieces.length > 1 ? `${T.setOf(b.pieces.length)} · ${S.sets[SET_NAME[b.id]].desc}` : S.items[b.id].desc;
const _fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const _pct = x => (x * 100).toFixed(1).replace('.', ',') + ' %';

function _priceAt(k) {
  const n = _all().length;
  return Math.round((PRICE_FIRST + (PRICE_LAST - PRICE_FIRST) * k / Math.max(1, n - 1)) / 100) * 100;
}
function _priceRun(n) {
  const k0 = _all().length - _left().length;
  let s = 0;
  for (let k = 0; k < n; k++) s += _priceAt(k0 + k);
  return n >= 10 ? Math.round(s * 0.9 / 100) * 100 : s;
}

// Bannière de la semaine réelle : une rare et deux peu communes, tirées d'une graine de la semaine.
// Une boule de la bannière déjà tirée reste barrée jusqu'à la semaine suivante.
function _banner() {
  let a = Math.floor((Date.now() / 86400000 + 3) / 7) * 2654435761 >>> 0;
  const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (tier, n) => { const l = _all().filter(b => b.tier === tier && b.pieces.length === 1); const out = []; while (out.length < n && l.length) out.push(l.splice(Math.floor(rnd() * l.length), 1)[0].id); return out; };
  return [...pick('r', 1), ...pick('u', 2)];
}
const _weight = (b, banner) => WEIGHT[b.tier] * (banner.includes(b.id) ? 2 : 1);

function _drawOne(banner) {
  const pool = _left(), sum = pool.reduce((s, b) => s + _weight(b, banner), 0);
  let x = Math.random() * sum, got = pool[pool.length - 1];
  for (const b of pool) { x -= _weight(b, banner); if (x <= 0) { got = b; break; } }
  addDrawnBall(got.id);
  return got;
}

// ── VIGNETTES : le costume de chaque objet sur la sonde (costumes.js), rendu une fois ────────
let _thumbs = null;
function _buildThumbs() {
  _thumbs = {};
  let r;
  try { r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { return; }
  const SZ = 128;
  r.setPixelRatio(1); r.setSize(SZ, SZ, false); r.setClearColor(0, 0);
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xFFFFFF, 0x303060, 1.1));
  const key = new THREE.DirectionalLight(0xFFFFFF, 1.3); key.position.set(2, 4, 3); sc.add(key);
  const cam = new THREE.PerspectiveCamera(44, 1, 0.1, 30);
  cam.position.set(1.35, 1.2, 2.95); cam.lookAt(0, 0.05, -0.1);
  const sil = document.createElement('canvas'); sil.width = sil.height = SZ;
  const sx = sil.getContext('2d');
  for (const b of [..._all(), ...START.map(id => ({ id, pieces: [id] }))]) {
    const d = dress(b.pieces);
    d.halo.visible = false;
    d.tick(0.6, 0.5);
    sc.add(d.g); r.render(sc, cam); sc.remove(d.g);
    sx.globalCompositeOperation = 'source-over'; sx.clearRect(0, 0, SZ, SZ); sx.drawImage(r.domElement, 0, 0);
    const img = sil.toDataURL();
    sx.globalCompositeOperation = 'source-in'; sx.fillStyle = 'rgba(150,130,210,.4)'; sx.fillRect(0, 0, SZ, SZ);
    _thumbs[b.id] = { img, sil: sil.toDataURL() };
    disposeTree(d.g);
  }
  r.dispose(); r.forceContextLoss();
}
const _thumb = (id, size, silhouette) => {
  const t = _thumbs?.[id];
  return t ? `<img class="cp-th" src="${silhouette ? t.sil : t.img}" width="${size}" height="${size}" alt="">` : `<span class="cp-th" style="width:${size}px;height:${size}px"></span>`;
};

// ── ÉCRAN ─────────────────────────────────────────────────────────────────────
const VIOLET = [0x8A, 0x4F, 0xE0].map(c => c / 255);
const PINK = [0xFF, 0x6F, 0xA8].map(c => c / 255);   // accent du lobby de la radio (île)
let _el = null, _tip = null, _stopVortex = null, _last = [], _fresh = new Set(), _onClose = null, _lastHover = null;

function _injectStyle() {
  const s = document.createElement('style');
  s.textContent = `
    #capsules-screen { position: fixed; inset: 0; z-index: 60; display: none; overflow-y: auto;
      background: linear-gradient(160deg, rgba(27,38,54,.94) 0%, rgba(38,28,56,.94) 55%, rgba(20,34,42,.94) 100%);
      backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); color: rgba(255,240,200,.9); font-family: 'Press Start 2P', monospace; }
    #capsules-vortex { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    #capsules-screen .cp { position: relative; max-width: 1000px; margin: 0 auto; padding: 96px 24px 36px; display: flex; flex-direction: column; gap: 16px; }
    #capsules-screen .cp-title { text-align: center; letter-spacing: .4em; font-size: 14px; text-transform: uppercase; }
    #capsules-screen .cp-top { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 16px; align-items: start; }
    #capsules-screen .cp-banner { font-size: 9px; line-height: 2; padding: 10px 12px; border: 1px solid rgba(242,193,78,.55); border-radius: 4px; background: rgba(242,193,78,.08); text-transform: uppercase; }
    #capsules-screen .cp-banner b { color: #F2C14E; font-weight: 400; }
    #capsules-screen .cp-banner s { opacity: .5; }
    #capsules-screen .cp-stats { display: flex; flex-wrap: wrap; gap: 8px 18px; font-size: 9px; line-height: 1.8; color: rgba(255,240,200,.6); text-transform: uppercase; }
    #capsules-screen .cp-odds { display: flex; flex-wrap: wrap; gap: 6px; font-size: 8px; text-transform: uppercase; }
    #capsules-screen .cp-odds span { padding: 5px 8px; border-radius: 3px; background: rgba(20,16,36,.55); border-left: 3px solid var(--c); line-height: 1.7; }
    #capsules-screen .cp-pull { display: flex; flex-direction: column; gap: 8px; }
    #capsules-screen .cp-btn { font: inherit; font-size: 9px; letter-spacing: .1em; padding: 11px 14px; border-radius: 4px; border: 1px solid rgba(255,240,200,.5); background: rgba(255,240,200,.12); color: rgba(255,240,200,.92); cursor: pointer; white-space: nowrap; text-transform: uppercase; }
    #capsules-screen .cp-btn:disabled { opacity: .35; cursor: default; }
    #capsules-screen .cp-results { display: flex; flex-wrap: wrap; gap: 8px; min-height: 110px; padding: 10px; border-radius: 4px; background: rgba(20,16,36,.55); align-items: center; }
    #capsules-screen .cp-empty { font-size: 9px; color: rgba(255,240,200,.45); }
    #capsules-screen .cp-res { display: flex; flex-direction: column; align-items: center; gap: 5px; width: 100px; text-align: center; font-size: 8px; line-height: 1.5; }
    #capsules-screen .cp-res em { font-style: normal; color: #5FF2E0; }
    #capsules-screen .cp-res .bar { width: 26px; height: 3px; border-radius: 2px; background: var(--c); }
    #capsules-screen .cp-full { text-align: center; font-size: 10px; color: #F2C14E; letter-spacing: .2em; text-transform: uppercase; }
    #capsules-screen .cp-h { font-size: 9px; letter-spacing: .2em; color: rgba(255,240,200,.45); margin: 6px 0 8px; text-transform: uppercase; }
    #capsules-screen .cp-coll { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 6px; }
    #capsules-screen .cp-cell { position: relative; min-height: 88px; padding: 6px 4px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; text-align: center; font: inherit; font-size: 7px; line-height: 1.5;
      background: rgba(20,16,36,.55); border: 1px solid rgba(255,240,200,.15); border-radius: 4px; color: rgba(255,240,200,.9); }
    #capsules-screen .cp-cell:hover { border-color: rgba(255,240,200,.6); }
    #capsules-screen .cp-cell.unknown { color: rgba(255,240,200,.3); border-style: dashed; }
    #capsules-screen .cp-cell.fresh { outline: 2px solid #5FF2E0; }
    #capsules-screen .cp-cell .rt { position: absolute; top: 5px; right: 6px; width: 6px; height: 6px; border-radius: 50%; background: var(--c); }
    #capsules-screen .cp-th { display: block; border-radius: 50%; background: radial-gradient(circle at 50% 45%, #3A3158 0, #1E1A30 62%, rgba(30,26,48,0) 71%); }
    #capsules-screen .cp-foot { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; font-size: 9px; letter-spacing: .08em; color: rgba(255,240,200,.45); border-top: 1px solid rgba(255,240,200,.1); padding-top: 12px; }
    /* Petite fenêtre : habillage « gacha » (retour du 29/10) — bordure épaisse rose, dégradé du lobby de la
       radio (île, première mission), gros bouton de tirage en pilule. */
    #capsules-small { position: fixed; inset: 0; z-index: 60; display: none; align-items: center; justify-content: center; background: rgba(8,6,18,.45); }
    #capsules-small .cs { position: relative; overflow: hidden; width: min(390px, 92vw); padding: 26px 24px 18px; border-radius: 26px; text-align: center;
      background: linear-gradient(180deg, rgba(36,22,66,.97) 0%, rgba(110,52,104,.96) 58%, rgba(232,128,96,.95) 100%);
      border: 6px solid #FF6FA8; box-shadow: 0 0 0 3px rgba(255,244,230,.85), 0 0 40px rgba(255,111,168,.55), inset 0 0 0 2px rgba(255,244,230,.25);
      color: #FFF4E6; font: 10px/1.8 'Press Start 2P', monospace; display: flex; flex-direction: column; gap: 12px; }
    #capsules-small canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    #capsules-small .cs > :not(canvas) { position: relative; }
    #capsules-small .cs-title { letter-spacing: .25em; font-size: 14px; text-transform: uppercase; color: #FFF4E6; text-shadow: 0 3px 0 #C2386F, 0 0 14px rgba(255,111,168,.8); }
    #capsules-small .cs-lead { color: rgba(255,244,230,.8); font-size: 9px; }
    #capsules-small .cs-res { display: flex; flex-direction: column; align-items: center; gap: 6px; min-height: 130px; justify-content: center; }
    #capsules-small .cs-res em { font-style: normal; color: var(--c); text-shadow: 0 0 8px rgba(0,0,0,.4); }
    #capsules-small .cs-res .new { color: #FFF4E6; background: #FF6FA8; padding: 2px 10px; border-radius: 999px; font-size: 8px; text-transform: uppercase; }
    #capsules-small .cs-res.pop .cp-th { animation: cs-pop .45s ease-out; }
    @keyframes cs-pop { from { transform: scale(.2) rotate(-30deg); opacity: 0; } to { transform: none; opacity: 1; } }
    #capsules-small .cp-th { display: block; border-radius: 50%; background: radial-gradient(circle at 50% 45%, #5A3D86 0, #2A1A46 62%, rgba(30,26,48,0) 71%);
      box-shadow: 0 0 0 3px rgba(255,244,230,.5), 0 0 24px var(--c, #FF6FA8); }
    #capsules-small button { font: inherit; font-size: 9px; letter-spacing: .12em; padding: 11px 14px; border-radius: 999px; border: 2px solid rgba(255,244,230,.6);
      background: rgba(255,244,230,.12); color: #FFF4E6; cursor: pointer; text-transform: uppercase; transition: transform .15s; }
    #capsules-small button:not(:disabled):hover { transform: scale(1.04); }
    #capsules-small button[data-act="pull"] { font-size: 11px; padding: 15px 14px; border: 3px solid #FFF4E6;
      background: linear-gradient(180deg, #FF8EBE 0%, #FF6FA8 55%, #D94A86 100%); box-shadow: 0 4px 0 #A8306A, 0 0 18px rgba(255,111,168,.6); }
    #capsules-small button.ghost { background: transparent; border-color: rgba(255,244,230,.35); }
    #capsules-small button:disabled { opacity: .4; cursor: default; }
    #capsules-small .cs-foot { display: flex; justify-content: space-between; font-size: 8px; color: rgba(255,244,230,.7); }
    #capsules-tip { position: fixed; z-index: 61; display: none; max-width: 300px; padding: 10px 12px; border-radius: 4px; pointer-events: none;
      background: rgba(20,16,36,.96); border: 1px solid rgba(255,240,200,.3); color: rgba(255,240,200,.85); font: 9px/1.9 'Press Start 2P', monospace; }
    #capsules-tip b { display: block; font-weight: 400; font-size: 10px; color: #FFF0C8; }
    #capsules-tip i { font-style: normal; color: var(--c); }
  `;
  document.head.appendChild(s);
}

function _render() {
  const banner = _banner(), left = _left(), n = left.length, total = _all().length;
  const sumW = left.reduce((s, b) => s + _weight(b, banner), 0);
  const owned = [...START, ..._all().filter(b => _drawn(b.id)).flatMap(b => b.pieces)].length;
  const objects = START.length + _all().reduce((s, b) => s + b.pieces.length, 0);
  const p1 = n ? _priceRun(1) : 0, p10 = _priceRun(Math.min(10, n));
  const cell = (b, start) => {
    const has = start || _drawn(b.id);
    return `<button class="cp-cell${has ? '' : ' unknown'}${_fresh.has(b.id) ? ' fresh' : ''}" data-id="${b.id}" style="--c:${start ? 'transparent' : TIER_COL[b.tier]}">
      <span class="rt"></span>${_thumb(b.id, 50, !has)}<span>${has ? _name(b) : T.unknown}</span></button>`;
  };
  _el.querySelector('.cp').innerHTML = `
    <div class="cp-title">${T.title}</div>
    <div class="cp-top">
      <div style="display:flex;flex-direction:column;gap:12px">
        <div class="cp-banner"><b>${T.banner}</b> · ${T.bannerHint}<br>${banner.map(id => _drawn(id) ? `<s>${_name(_ball(id))}</s>` : `${_name(_ball(id))} (${T.tier[_ball(id).tier].toLowerCase()})`).join(' · ')}</div>
        <div class="cp-stats"><span>${T.machine(n, total)}</span><span>${T.collection(owned, objects)}</span></div>
        ${n ? `<div class="cp-odds">${TIER_ORDER.map(t => { const l = left.filter(b => b.tier === t);
          return `<span style="--c:${TIER_COL[t]}">${T.tier[t]} · ${l.length} · ${_pct(l.reduce((s, b) => s + _weight(b, banner), 0) / sumW)}</span>`; }).join('')}</div>` : ''}
      </div>
      <div class="cp-pull">${n ? `
        <button class="cp-btn" data-pull="1"${getData() < p1 ? ' disabled' : ''}>${T.pull1(_fmt(p1))}</button>
        ${n > 1 ? `<button class="cp-btn" data-pull="10"${getData() < p10 ? ' disabled' : ''}>${n >= 10 ? T.pull10(_fmt(p10)) : T.pullLast(n, _fmt(p10))}</button>` : ''}` : ''}
      </div>
    </div>
    ${n ? '' : `<div class="cp-full">${T.full}</div>`}
    <div class="cp-results">${_last.length ? _last.map(b => `<div class="cp-res" data-id="${b.id}" style="--c:${TIER_COL[b.tier]}">${_thumb(b.id, 64)}<span class="bar"></span><span>${_name(b)}</span><em>${b.pieces.length > 1 ? T.isSet : T.isNew}</em></div>`).join('')
      : `<span class="cp-empty">${T.empty}</span>`}</div>
    ${TIER_ORDER.map(t => `<div><div class="cp-h">${T.tiers[t]}</div><div class="cp-coll">${_all().filter(b => b.tier === t).map(b => cell(b, false)).join('')}</div></div>`).join('')}
    <div><div class="cp-h">${T.tiers.start}</div><div class="cp-coll">${START.map(id => cell({ id, pieces: [id], tier: _tier(ITEMS[id].w) }, true)).join('')}</div></div>
    <div class="cp-foot"><span>${T.data(_fmt(getData()))}</span><span>${T.help}</span></div>`;
}

function _pull(n) {
  n = Math.min(n, _left().length);
  if (!n || !spendData(_priceRun(n))) return;
  const banner = _banner();
  _last = Array.from({ length: n }, () => _drawOne(banner));
  _fresh = new Set(_last.map(b => b.id));
  playConfirmClick();
  _render();
}

// Bulle près du curseur : nom, rareté et texte complet (retour du 29/10 sur la board).
function _showTip(e) { _tipAt(e.target.closest('[data-id]'), e.clientX, e.clientY); }

// Manette : la bulle se pose à côté de la case choisie, ramenée dans la vue.
function _gpTip(e) {
  const c = e.target.closest('[data-id]');
  c?.scrollIntoView({ block: 'nearest' });
  const r = c?.getBoundingClientRect();
  _tipAt(c, r?.right, r?.top);
}

function _tipAt(c, cx, cy) {
  if (!c) { _tip.style.display = 'none'; return; }
  const id = c.dataset.id, b = _ball(id) ?? { id, pieces: [id], tier: _tier(ITEMS[id].w) }, has = START.includes(id) || _drawn(id);
  _tip.style.setProperty('--c', TIER_COL[b.tier]);
  _tip.innerHTML = `<b>${has ? _name(b) : T.unknown}</b><i>${START.includes(id) ? T.tiers.start : T.tier[b.tier]}</i><br>${has ? _desc(b) : T.inMachine}`;
  _tip.style.display = 'block';
  const x = Math.min(cx + 16, innerWidth - _tip.offsetWidth - 8), y = Math.min(cy + 16, innerHeight - _tip.offsetHeight - 8);
  _tip.style.left = `${x}px`; _tip.style.top = `${y}px`;
}

function _onKey(e) {
  if (!isCapsulesOpen()) return;
  const k = e.code;
  if ((k === 'KeyE' && !e.repeat) || k === 'Tab' || k === 'Escape') closeCapsules();
  else if (k === 'Enter' && !e.repeat) _pull(1);
  else return;
  e.preventDefault();
  e.stopImmediatePropagation();
}

function _build() {
  _injectStyle();
  _el = document.createElement('div');
  _el.id = 'capsules-screen';
  _el.innerHTML = '<div class="cp"></div>';
  _tip = document.createElement('div');
  _tip.id = 'capsules-tip';
  document.body.append(_el, _tip);
  _el.addEventListener('click', e => {
    const b = e.target.closest('[data-pull]');
    if (b && !b.disabled) _pull(+b.dataset.pull);
  });
  _el.addEventListener('mousemove', _showTip);
  _el.addEventListener('gp-focus', _gpTip);
  _el.addEventListener('mouseover', e => {
    const h = e.target.closest('.cp-btn:not(:disabled), .cp-cell');
    if (h && h !== _lastHover) playHoverClick();
    _lastHover = h;
  });
  _el.addEventListener('mouseleave', () => { _tip.style.display = 'none'; });
  window.addEventListener('keydown', _onKey, true);
}

export function isCapsulesOpen() { return _el?.style.display === 'block'; }

// onClose : rappelé à la fermeture (le lobby de la radio s'y rouvre).
export function openCapsules(onClose = null) {
  if (!_el) _build();
  if (!_thumbs) _buildThumbs();
  _onClose = onClose; _last = []; _fresh = new Set();
  _render();
  _el.style.display = 'block';
  setShopOpen(true);
  if (!isLite()) {
    const c = document.createElement('canvas');
    c.id = 'capsules-vortex';
    _el.prepend(c);
    const stop = startIntroVortex(c, { value: 0.45 }, { hole: 0, dpr: 1, glow: [...VIOLET, 0.36], base: [...VIOLET.map(k => k * 0.5), 0] });
    _stopVortex = () => { stop(); c.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext(); c.remove(); };
  }
}

export function closeCapsules() {
  _el.style.display = 'none';
  _tip.style.display = 'none';
  setShopOpen(false);
  _stopVortex?.();
  _stopVortex = null;
  const cb = _onClose; _onClose = null;
  cb?.();
}

// ── PETITE FENÊTRE ────────────────────────────────────────────────────────────
// Devant la machine, on tombe d'abord sur elle (retour du 29/10 : le grand écran était fouillis et
// austère pour un gacha) : tirer une boule, ouvrir la collection, revenir. La boule tirée s'y ouvre.
let _small = null, _stopSmall = null, _got = null;
function _renderSmall() {
  const n = _left().length, price = n ? _priceRun(1) : 0;
  const res = _got
    ? `<div class="cs-res pop" style="--c:${TIER_COL[_got.tier]}">${_thumb(_got.id, 96)}<span>${_name(_got)}</span><em>${T.tier[_got.tier]}</em><span class="new">${_got.pieces.length > 1 ? T.isSet : T.isNew}</span></div>`
    : `<div class="cs-res"><span class="cs-lead">${n ? T.smallLead : T.full}</span></div>`;
  _small.querySelector('.cs-body').innerHTML = `
    <div class="cs-title">${T.name}</div>
    ${res}
    ${n ? `<button data-act="pull"${getData() < price ? ' disabled' : ''}>${T.pullOne(_fmt(price))}</button>` : ''}
    <button data-act="open">${T.open}</button>
    <button class="ghost" data-act="back">${T.back}</button>
    <div class="cs-foot"><span>${T.data(_fmt(getData()))}</span><span>${T.smallHelp}</span></div>`;
}
function _pullSmall() {
  if (!_left().length || !spendData(_priceRun(1))) return;
  _got = _drawOne(_banner());
  playConfirmClick();
  _renderSmall();
}
export function isCapsuleMachineOpen() { return _small?.style.display === 'flex'; }
function _onSmallKey(e) {
  if (!isCapsuleMachineOpen()) return;
  const k = e.code;
  if ((k === 'KeyE' && !e.repeat) || k === 'Tab' || k === 'Escape') closeCapsuleMachine();
  else if (k === 'Enter' && !e.repeat) _pullSmall();
  else return;
  e.preventDefault();
  e.stopImmediatePropagation();
}
export function openCapsuleMachine() {
  if (!_el) _build();
  if (!_small) {
    _small = document.createElement('div');
    _small.id = 'capsules-small';
    _small.innerHTML = '<div class="cs"><div class="cs-body" style="display:flex;flex-direction:column;gap:12px"></div></div>';
    document.body.appendChild(_small);
    _small.addEventListener('click', e => {
      const a = e.target.closest('[data-act]')?.dataset.act;
      if (!a) return;
      if (a === 'pull') _pullSmall();
      else if (a === 'back') { playValidateClick(); closeCapsuleMachine(); }
      else { playValidateClick(); closeCapsuleMachine(); openCapsules(openCapsuleMachine); }
    });
    window.addEventListener('keydown', _onSmallKey, true);
  }
  if (!_thumbs) _buildThumbs();
  _got = null;
  _renderSmall();
  _small.style.display = 'flex';
  setShopOpen(true);
  if (!isLite()) {
    const c = document.createElement('canvas');
    _small.querySelector('.cs').prepend(c);
    const stop = startIntroVortex(c, { value: 0.45 }, { hole: 0, dpr: 1, glow: [...PINK, 0.3], base: [...PINK.map(k => k * 0.5), 0] });
    _stopSmall = () => { stop(); c.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext(); c.remove(); };
  }
}
export function closeCapsuleMachine() {
  _small.style.display = 'none';
  setShopOpen(false);
  _stopSmall?.();
  _stopSmall = null;
}

// ── LA MACHINE SUR LA PLAGE ───────────────────────────────────────────────────
let _machine = null;
// x, z : à côté de la radio ; yaw : même orientation qu'elle (face au spawn).
export function makeCapsuleMachine(x, z, y, yaw) {
  disposeCapsuleMachine();
  const { g, anim } = buildCapsuleMachine();
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  scene.add(g);
  enableShadows(g);
  g.traverse(c => { if (c.material?.transparent) c.castShadow = false; });
  g.children[0].onBeforeRender = () => anim(performance.now() / 1000);
  const npc = { mesh: g, name: T.name, lines: [], lineIndex: 0, type: 'static', visible: true, hitBox: [1.0, 0.9],
    gameModule: null, raceState: null, pacteState: null, customOpen: openCapsuleMachine };
  npcs.push(npc);
  _machine = { g, npc };
  return _machine;
}
export function disposeCapsuleMachine() {
  if (!_machine) return;
  const { g, npc } = _machine;
  g.traverse(o => { if (o.isMesh) { o.geometry?.dispose(); [].concat(o.material).forEach(m => m.dispose()); } });
  scene.remove(g);
  const i = npcs.indexOf(npc);
  if (i >= 0) npcs.splice(i, 1);
  _machine = null;
}
