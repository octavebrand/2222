// Le mécano (ECONOMIE.md, phase 2) : le même PNJ dans chaque niveau à partir de l'océan,
// derrière son comptoir. Il fabrique des modules avec les matériaux de l'inventaire
// (inventory.js) et de la data pour l'installation. Les niveaux d'un module vivent dans
// `upgrades` (idle.js), lus par player.js et le reste : rien d'autre à sauvegarder ici.
// Écran : maquette validée sur la board du mécano (mise en page du dock, police pixel,
// spirale du lobby en fond). Textes : MECANO et INVENTORY (dialogues/common.js).
import * as THREE from 'three';
import { rr, isFreeSpot, scene, enableShadows, occupiedPositions, setWireframe, currentAtmosphere } from './world.js';
import { activeHeightFn, currentLevel } from './levelManager.js';
import { npcs } from './npc.js';
import { upgrades, getData, spendData, showFlash, setShopOpen, isSonarCollected } from './idle.js';
import { MATERIALS, getMaterial, giveGift, hasMaterials, spendMaterials, materialIcon,
         hasMetMecano, setMetMecano, ownsLook, addLook, setLook } from './inventory.js';
import { addBoxCollider, removeCollider } from './collision.js';
import { buildMecanoStand } from './mecanoMesh.js';
import { dayTime, CYCLE } from './sky.js';
import { LV } from './levelIds.js';
import { isIslandShooterActive } from './minigames/islandShooter/index.js';
import { MECANO as T, INVENTORY as I, MISC, LOOKS as L } from './dialogues.js';
import { LOOKS as LOOK_LIST, LOOK_KINDS } from './cosmetics.js';
import { startIntroVortex } from './introVortex.js';
import { isLite } from './quality.js';
import { isExplorationMode } from './saveManager.js';
import { toastMaterials } from './materialToast.js';
import { makeWorldHint } from './worldHint.js';
import { isScreenFree } from './screenText.js';
import { questStage, setQuestStage, QUEST_SPORES, QUEST_REWARD } from './symbiose.js';
import { grantSpore, toastSpore, hasHarvested } from './minigames/spores.js';
import { setWatchActive } from './worldClock.js';
import { isUmbrellaEligible, RAIN_STOPPED } from './calendar.js';
import { isRaining, toggleRainOverride } from './rain.js';
import { playHoverClick, playValidateClick, playConfirmClick } from './audio/sfx.js';

// ── RECETTES ──────────────────────────────────────────────────────────────────
// tiers : [recette, data d'installation]. get/set : le niveau installé, dans upgrades.
// needs : module à installer d'abord. soon : affiché, recette pas encore ouverte. hidden : pas
// encore proposé (le Parapluie attend que Pluie infinie ait arrêté la pluie de la montagne).
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const flag = key => ({ get: () => (upgrades[key] ? 1 : 0), set: () => { upgrades[key] = true; } });
export const MODULES = {
  jump: { tab: 'modules', get: () => Math.min(10, upgrades.extraJumps), set: n => { upgrades.extraJumps = n; }, tiers: [
    [{ macrospore: 4 }, 600], [{ macrospore: 6 }, 1200], [{ macrospore: 8, bacterie: 2 }, 2000],
    [{ macrospore: 8, ivoire: 4 }, 3500], [{ macrospore: 10, ivoire: 6 }, 5000], [{ bacterieComplexe: 3, ivoire: 8 }, 7000],
    [{ macrospore: 12, ivoire: 10, neutrinos: 4 }, 10000], [{ bacterieComplexe: 5, ivoire: 12, neutrinos: 6 }, 14000],
    [{ megabacterie: 2, ivoire: 14, matiereNoire: 3 }, 19000], [{ megabacterie: 4, ivoire: 18, matiereNoire: 4, antimatiere: 1 }, 25000] ] },
  speed: { tab: 'modules', get: () => Math.min(10, upgrades.dashCooldownLevel), set: n => { upgrades.dashCooldownLevel = n; }, tiers: [
    [{ macrospore: 3, bacterie: 3 }, 600], [{ bacterie: 5 }, 1200], [{ bacterie: 6, macrospore: 4 }, 2000],
    [{ bacterieComplexe: 3, carbone: 6 }, 3500], [{ bacterieComplexe: 4, carbone: 8 }, 5000], [{ bacterieComplexe: 5, carbone: 6, ferraille: 6 }, 7000],
    [{ bacterieComplexe: 6, ferraille: 12, neutrinos: 4 }, 10000], [{ bacterieComplexe: 7, ferraille: 14, neutrinos: 6 }, 14000],
    [{ megabacterie: 2, ferraille: 16, matiereNoire: 3 }, 19000], [{ megabacterie: 4, ferraille: 20, matiereNoire: 4, antimatiere: 1 }, 25000] ] },
  glide:     { tab: 'modules', ...flag('glide'),     tiers: [[{ bacterie: 6 }, 800]] },
  glidePlus: { tab: 'modules', ...flag('glidePlus'), needs: 'glide', tiers: [[{ bacterie: 8, nacre: 8, neutrinos: 6 }, 12000]] },
  parabole:  { tab: 'modules', get: () => upgrades.parabole, set: n => { upgrades.parabole = n; }, tiers: [
    [{ neutrinos: 6 }, 2000], [{ matiereNoire: 4, circuit: 6 }, 6000], [{ antimatiere: 2, circuit: 10, megabacterie: 3 }, 15000] ] },
  watch:     { tab: 'outils', ...flag('timeWatch'),    tiers: [[{ megabacterie: 3, pixel: 12, antimatiere: 2 }, 30000]] },
  umbrella:  { tab: 'outils', ...flag('rainUmbrella'), hidden: () => !upgrades.rainUmbrella && !isSonarCollected(RAIN_STOPPED),
               tiers: [[{ bacterie: 12, nacre: 12, matiereNoire: 2 }, 25000]] },
  lamp:      { tab: 'outils', soon: true },
  // Recette provisoire (pas dans ECONOMIE.md) : un confort, à portée dès le jardin et l'Observatoire.
  walkman:   { tab: 'outils', ...flag('walkman'), tiers: [[{ macrospore: 6, bacterie: 6, neutrinos: 2 }, 3000]] },
  lenses:    { tab: 'outils', soon: true },
  filters:   { tab: 'outils', soon: true },
  // Installé = allumé tout de suite ; la bascule est ensuite dans l'onglet Sonde du menu Tab.
  wireframe: { tab: 'cosmetiques', get: () => (upgrades.wireframe ? 1 : 0), set: () => { upgrades.wireframe = 2; setWireframe(true, null); },
    tiers: [[{ pixel: 40, circuit: 30, antimatiere: 3 }, 120000]] },
  vortex:    { tab: 'cosmetiques', get: () => (upgrades.vortexFloor ? 1 : 0), set: () => { upgrades.vortexFloor = 2; },
    tiers: [[{ neutrinos: 30, megabacterie: 6, matiereNoire: 6, antimatiere: 3 }, 120000]] },
};
// Cosmétiques (cosmetics.js) : une carte par peinture, traînée et cœur. Fabriqué = porté tout de
// suite ; on en change ensuite dans l'onglet Sonde du menu Tab.
for (const kind of LOOK_KINDS) for (const it of LOOK_LIST[kind]) if (it.rec) {
  MODULES[`${kind}:${it.id}`] = { tab: 'cosmetiques', look: [kind, it.id], tiers: [[it.rec, it.data]],
    get: () => (ownsLook(kind, it.id) ? 1 : 0), set: () => { addLook(kind, it.id); setLook(kind, it.id); } };
}
const START_GIFT  = { macrospore: 6, bacterie: 4 };
export const SPHERE_GIFT = { macrospore: 3, bacterie: 2 };

const _fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const _mat = id => MATERIALS.find(m => m.id === id);
export const moduleLevel = id => MODULES[id].get?.() ?? 0;
const _name = id => { const lk = MODULES[id].look; return lk ? `${L.kinds[lk[0]]} · ${L.names[lk[0]][lk[1]]}` : T.items[id].name; };
const _fx   = id => { const lk = MODULES[id].look; return lk ? L.fx[lk[0]] : T.items[id].fx; };
const _next  = id => MODULES[id].tiers?.[moduleLevel(id)];
const _multi = id => (MODULES[id].tiers?.length ?? 0) > 1;
const _locked = id => MODULES[id].needs && !moduleLevel(MODULES[id].needs);
function _can(id) {
  const t = _next(id);
  return !!t && !_locked(id) && hasMaterials(t[0]) && getData() >= t[1];
}
function _state(id) {
  if (MODULES[id].soon) return 'soon';
  if (!_next(id)) return 'done';
  return _can(id) ? 'ready' : 'todo';
}
function _tierFx(id, n) { return T.tierFx(id, n, _multi(id) && n === MODULES[id].tiers.length); }

function _install(id) {
  if (!_can(id)) return false;
  const [rec, cost] = _next(id);
  if (!spendData(cost)) return false;
  spendMaterials(rec);
  MODULES[id].set(moduleLevel(id) + 1);
  showFlash(T.done(_name(id) + (_multi(id) ? ' ' + ROMAN[moduleLevel(id) - 1] : '')), true);
  return true;
}


// Modules installés et bascules, pour l'onglet Sonde du menu Tab.
export function installedModules() {
  return Object.keys(MODULES).filter(id => !MODULES[id].soon && !MODULES[id].look && moduleLevel(id) > 0)
    .map(id => ({ id, name: T.items[id].name, level: moduleLevel(id), max: MODULES[id].tiers.length }));
}
export function toggleModule(id) {
  if (id === 'wireframe') {
    upgrades.wireframe = upgrades.wireframe === 2 ? 1 : 2;
    const on = upgrades.wireframe === 2;
    setWireframe(on, on ? null : currentAtmosphere?.fogColor);
  } else if (id === 'vortex') upgrades.vortexFloor = upgrades.vortexFloor === 2 ? 1 : 2;
  else if (id === 'umbrella') {
    if (!isUmbrellaEligible(currentLevel)) { showFlash(MISC.umbrellaUseless, false); return false; }
    const wasRaining = isRaining();
    toggleRainOverride();
    showFlash(wasRaining ? MISC.umbrellaCleared : MISC.umbrellaSummoned, true);
    return true; // l'appelant ferme le menu pour qu'on voie la pluie partir ou venir
  }
  return false;
}
// Modules dont une recette demande ce matériau (ligne « sert à » de l'inventaire).
export function usesOf(matId) {
  return Object.keys(MODULES).filter(id => !MODULES[id].hidden?.() && MODULES[id].tiers?.some(([rec]) => rec[matId])).map(_name);
}
// ── ÉCRAN DU MÉCANO ───────────────────────────────────────────────────────────
const VIOLET = [0x8A, 0x4F, 0xE0].map(c => c / 255);
const TABS = Object.keys(T.tabs);
let _el = null, _stopVortex = null, _tab = 'modules', _sel = 'jump', _say = '', _lastHover = null;
// Tuto de la première rencontre (30/12) : une chose à la fois, montrée sur l'écran. E, Entrée ou un clic sur ce qui est
// entouré (.gs-go) fait l'étape ; Échap ou Tab ferme tout. [texte de T.tuto, ce qui est entouré, action].
// Le Speed module : la recette tient dans le cadeau d'accueil, la data vient de la transmission de la forêt.
const _button = '[data-act="tuto"]';
const _tutoSteps = () => [
  ['hello',  _button, () => toastMaterials(START_GIFT)], // après son bonjour, pas pendant
  ['cards',  '[data-mod="speed"]', () => { _sel = 'speed'; }],
  ['recipe', _button],
  ...(_can('speed') ? [['install', '[data-act="install"]', () => { if (_install('speed')) playConfirmClick(); }]] : [['poor', _button]]),
  ['end',    _button],
];
let _tuto = null; // { steps, i }
function _tutoNext() {
  _tuto.steps[_tuto.i][2]?.();
  if (++_tuto.i >= _tuto.steps.length) { closeMecano(); return; }
  _render();
}

function _injectStyle() {
  const s = document.createElement('style');
  s.textContent = `
    #mecano-screen { position: fixed; inset: 0; z-index: 60; display: none; overflow-y: auto;
      background: linear-gradient(160deg, rgba(27,38,54,.94) 0%, rgba(38,28,56,.94) 55%, rgba(20,34,42,.94) 100%);
      backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); color: rgba(255,240,200,.9); font-family: 'Press Start 2P', monospace; }
    #mecano-vortex { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    #mecano-screen .gs { position: relative; max-width: 980px; margin: 0 auto; padding: 96px 24px 36px; display: flex; flex-direction: column; gap: 20px; }
    #mecano-screen .gs-title { text-align: center; letter-spacing: .4em; font-size: 14px; text-transform: uppercase; }
    #mecano-screen .gs-say { text-align: center; font-size: 10px; line-height: 2; color: rgba(255,240,200,.75); min-height: 20px; }
    #mecano-screen .gs-tuto { align-self: center; max-width: 720px; text-align: center; font-size: 12px; line-height: 2; color: rgba(255,240,200,.95); display: flex; flex-direction: column; align-items: center; gap: 12px; }
    #mecano-screen .gs-dim { opacity: .35; }
    #mecano-screen .gs-go { outline: 2px solid #5FF2E0 !important; animation: gs-go 1.2s ease-in-out infinite; }
    @keyframes gs-go { 50% { box-shadow: 0 0 22px rgba(95,242,224,.65); } }
    #mecano-screen .gs-tabs { display: flex; justify-content: center; gap: 32px; flex-wrap: wrap; }
    #mecano-screen .gs-tab { --c: 255,240,200; background: none; border: 0; border-bottom: 2px solid transparent; padding: 0 0 10px; font: inherit; font-size: 13px; letter-spacing: .15em; text-transform: uppercase; color: rgba(var(--c),.45); cursor: pointer; }
    #mecano-screen .gs-tab[data-tab="modules"] { --c: 127,200,255; }
    #mecano-screen .gs-tab[data-tab="outils"] { --c: 255,200,107; }
    #mecano-screen .gs-tab[data-tab="cosmetiques"] { --c: 255,143,208; }
    #mecano-screen .gs-tab:hover { color: rgba(var(--c),.75); }
    #mecano-screen .gs-tab.active { color: rgb(var(--c)); border-bottom-color: rgba(var(--c),.8); }
    #mecano-screen .gs-body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px; }
    #mecano-screen .gs-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 8px; align-content: start; }
    #mecano-screen .gs-card { position: relative; min-height: 86px; padding: 10px; display: flex; flex-direction: column; justify-content: center; gap: 8px; text-align: left; background: rgba(20,16,36,.55); border: 1px solid rgba(255,240,200,.15); border-radius: 4px; color: rgba(255,240,200,.9); font: inherit; cursor: pointer; }
    #mecano-screen .gs-card:hover { border-color: rgba(255,240,200,.5); }
    #mecano-screen .gs-card.sel { outline: 2px solid rgba(255,210,130,.8); box-shadow: 0 0 10px rgba(255,210,130,.25); }
    #mecano-screen .gs-card.ready { border-color: rgba(95,242,224,.6); }
    #mecano-screen .gs-card.done, #mecano-screen .gs-card.soon { opacity: .45; }
    #mecano-screen .gs-card.soon { border-style: dashed; }
    #mecano-screen .gs-name { font-size: 9px; letter-spacing: .04em; line-height: 1.6; text-transform: uppercase; }
    #mecano-screen .gs-sub { font-size: 8px; color: rgba(255,240,200,.5); line-height: 1.6; }
    #mecano-screen .gs-card.ready .gs-sub { color: #5FF2E0; }
    #mecano-screen .gs-detail { border-left: 1px solid rgba(255,240,200,.15); padding-left: 20px; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
    #mecano-screen .gs-dname { font-size: 12px; letter-spacing: .1em; line-height: 1.5; text-transform: uppercase; }
    #mecano-screen .gs-dfx, #mecano-screen .gs-note { font-size: 9px; line-height: 1.9; color: rgba(255,240,200,.6); }
    #mecano-screen .gs-next { font-size: 9px; line-height: 1.9; color: #5FF2E0; }
    #mecano-screen .gs-pips { display: flex; gap: 4px; flex-wrap: wrap; }
    #mecano-screen .gs-pips i { width: 14px; height: 6px; border-radius: 2px; background: rgba(255,240,200,.15); }
    #mecano-screen .gs-pips i.on { background: rgba(255,240,200,.85); }
    #mecano-screen .gs-rec { display: flex; flex-direction: column; gap: 4px; }
    #mecano-screen .gs-row { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto auto; gap: 8px; align-items: center; font-size: 9px; padding: 6px 8px; border-radius: 3px; background: rgba(20,16,36,.55); }
    #mecano-screen .gs-row svg { width: 20px; height: 20px; }
    #mecano-screen .gs-row b { font-weight: 400; }
    #mecano-screen .gs-row.miss b { color: #F0736B; }
    #mecano-screen .gs-src { font-size: 7px; color: rgba(255,240,200,.4); }
    #mecano-screen .gs-dot { width: 10px; height: 10px; border-radius: 50%; background: rgba(255,210,130,.8); justify-self: center; }
    #mecano-screen .gs-btns { display: flex; gap: 8px; flex-wrap: wrap; }
    #mecano-screen .gs-btn { font: inherit; font-size: 9px; letter-spacing: .15em; padding: 11px 14px; border-radius: 4px; border: 1px solid rgba(255,240,200,.5); background: rgba(255,240,200,.12); color: rgba(255,240,200,.92); cursor: pointer; }
    #mecano-screen .gs-btn:disabled { opacity: .35; cursor: default; }
    #mecano-screen .gs-btn.ghost { background: transparent; border-color: rgba(255,240,200,.25); }
    #mecano-screen .gs-foot { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; font-size: 9px; letter-spacing: .08em; color: rgba(255,240,200,.45); border-top: 1px solid rgba(255,240,200,.1); padding-top: 12px; }
  `;
  document.head.appendChild(s);
}

function _sub(id) {
  const st = _state(id), lv = moduleLevel(id), tiers = MODULES[id].tiers;
  if (st === 'soon') return T.soon;
  if (st === 'done') return _multi(id) ? T.max(ROMAN[tiers.length - 1]) : T.installed;
  if (!_multi(id)) return st === 'ready' ? T.ready : T.todo;
  return lv ? `${ROMAN[lv - 1]} → ${ROMAN[lv]}` : `→ ${ROMAN[0]}`;
}

function _detail(id) {
  const st = _state(id), t = _next(id), lv = moduleLevel(id), m = MODULES[id];
  let h = `<div class="gs-dname">${_name(id)}</div><div class="gs-dfx">${_fx(id)}</div>`;
  if (_multi(id)) h += `<div class="gs-pips">${m.tiers.map((x, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div>`;
  if (st === 'soon') return h + `<div class="gs-note">${T.soonNote}</div>`;
  if (st === 'done') return h + `<div class="gs-note">${T.doneNote}</div>`;
  const fx = _tierFx(id, lv + 1);
  if (_multi(id) || fx) h += `<div class="gs-next">${_multi(id) ? T.level(ROMAN[lv]) : ''}${fx ? (_multi(id) ? ' : ' : '') + fx : ''}</div>`;
  if (_locked(id)) h += `<div class="gs-note">${T.items[m.needs].name} · ${T.todo}</div>`;
  h += '<div class="gs-rec">' + Object.entries(t[0]).map(([k, q]) => `
    <div class="gs-row${getMaterial(k) >= q ? '' : ' miss'}">${materialIcon(_mat(k))}<span>${I.materials[k].name}</span><span class="gs-src">${I.materials[k].where}</span><b>${getMaterial(k)} / ${q}</b></div>`).join('') +
    `<div class="gs-row${getData() >= t[1] ? '' : ' miss'}"><span class="gs-dot"></span><span>${T.setup}</span><span class="gs-src"></span><b>${T.data(_fmt(t[1]))}</b></div></div>`;
  return h + `<div class="gs-btns"><button class="gs-btn" data-act="install"${_can(id) ? '' : ' disabled'}>${T.install}</button></div>`;
}

function _render() {
  const ids = Object.keys(MODULES).filter(id => MODULES[id].tab === _tab && !MODULES[id].hidden?.());
  if (!ids.includes(_sel)) _sel = ids[0];
  _el.querySelector('.gs').innerHTML = `
    <div class="gs-title">${T.title}</div>
    ${_tuto ? `<div class="gs-tuto"><span>${_tutoText()}</span>${_tuto.steps[_tuto.i][1] === _button ? `<button class="gs-btn" data-act="tuto">${T.tuto.next}</button>` : ''}</div>`
            : `<div class="gs-say">${_say}</div>`}
    <div class="gs-tabs">${TABS.map(k => `<button class="gs-tab${k === _tab ? ' active' : ''}" data-tab="${k}">${T.tabs[k]}</button>`).join('')}</div>
    <div class="gs-body">
      <div class="gs-list">${ids.map(id => `<button class="gs-card ${_state(id)}${id === _sel ? ' sel' : ''}" data-mod="${id}">
        <span class="gs-name">${_name(id)}</span><span class="gs-sub">${_sub(id)}</span></button>`).join('')}</div>
      <div class="gs-detail">${_detail(_sel)}</div>
    </div>
    <div class="gs-foot"><span>${T.data(_fmt(getData()))}</span><span>${_tuto ? T.tuto.help : T.help}</span></div>`;
  if (!_tuto) return;
  const [id, target] = _tuto.steps[_tuto.i], dim = { hello: ['.gs-tabs', '.gs-body'], cards: ['.gs-tabs', '.gs-detail'], end: ['.gs-tabs', '.gs-body'] }[id] ?? ['.gs-tabs', '.gs-list'];
  for (const s of dim) _el.querySelector(s).classList.add('gs-dim');
  if (id === 'cards') _el.querySelector('.gs-card.sel').classList.remove('sel'); // une seule carte entourée
  _el.querySelector(target).classList.add('gs-go');
}
const _tutoText = () => { const id = _tuto.steps[_tuto.i][0]; return id === 'hello' ? T.hello : T.tuto[id]; };

function _act(a) {
  const id = _sel;
  if (MODULES[id].soon) return;
  if (a === 'install') { if (!_install(id)) return; playConfirmClick(); }
  _render();
}

// Clavier capturé tant que l'écran est ouvert : E, Entrée et Tab ont d'autres rôles en jeu.
// E ferme, comme il a ouvert (retour du 29/10).
function _onKey(e) {
  if (!isMecanoOpen()) return;
  const k = e.code;
  if (_tuto && (k === 'KeyE' || k === 'Enter')) { if (!e.repeat) _tutoNext(); }
  else if (_tuto && k !== 'Tab' && k !== 'Escape') return;
  else if ((k === 'KeyE' && !e.repeat) || k === 'Tab' || k === 'Escape') closeMecano();
  else if (k === 'Enter' && !e.repeat) _act('install');
  else if (k === 'ArrowLeft' || k === 'ArrowRight') {
    _tab = TABS[(TABS.indexOf(_tab) + (k === 'ArrowLeft' ? -1 : 1) + TABS.length) % TABS.length];
    _render();
  } else return;
  e.preventDefault();
  e.stopImmediatePropagation();
}

function _build() {
  _injectStyle();
  _el = document.createElement('div');
  _el.id = 'mecano-screen';
  _el.innerHTML = '<div class="gs"></div>';
  document.body.appendChild(_el);
  _el.addEventListener('click', e => {
    if (_tuto) { if (e.target.closest('.gs-go')) { playValidateClick(); _tutoNext(); } return; }
    const tab = e.target.closest('[data-tab]'), card = e.target.closest('[data-mod]'), act = e.target.closest('[data-act]');
    if (tab) { _tab = tab.dataset.tab; playValidateClick(); }
    else if (card) { _sel = card.dataset.mod; playValidateClick(); }
    else if (act) return _act(act.dataset.act);
    else return;
    _render();
  });
  _el.addEventListener('mouseover', e => {
    const h = e.target.closest('.gs-tab, .gs-card, .gs-btn:not(:disabled)');
    if (h && h !== _lastHover) playHoverClick();
    _lastHover = h;
  });
  window.addEventListener('keydown', _onKey, true);
}

export function isMecanoOpen() { return _el?.style.display === 'block'; }

function _openMecano() {
  if (!_el) _build();
  if (!hasMetMecano()) {
    // Première rencontre : il remonte le Jump module I (ses sauts perdus à la plongée) et
    // donne de quoi commencer, pour que rien ne bloque (ECONOMIE.md).
    setMetMecano();
    if (!moduleLevel('jump')) MODULES.jump.set(1);
    giveGift(START_GIFT);
    _say = T.hello;
    if (!isExplorationMode()) { _tab = 'modules'; _sel = 'jump'; _tuto = { steps: _tutoSteps(), i: 0 }; }
  } else _say = _questSay() ?? T.lines[Math.floor(Math.random() * T.lines.length)];
  _render();
  _el.style.display = 'block';
  setShopOpen(true);
  setWatchActive(false);
  if (!isLite()) {
    // Comme le menu Tab : un canevas neuf à chaque ouverture, son contexte libéré à la fermeture.
    const c = document.createElement('canvas');
    c.id = 'mecano-vortex';
    _el.prepend(c);
    const stop = startIntroVortex(c, { value: 0.45 }, { hole: 0, dpr: 1, glow: [...VIOLET, 0.36], base: [...VIOLET.map(k => k * 0.5), 0] });
    _stopVortex = () => { stop(); c.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext(); c.remove(); };
  }
}

function _giveQuest() {
  setQuestStage('plant');
  for (const id of QUEST_SPORES) { grantSpore(id); toastSpore(id); }
}
function _questSay() {
  if (isExplorationMode()) return null;
  const stage = questStage();
  if (stage === 'back') {
    giveGift(QUEST_REWARD);
    setQuestStage('done'); // sauvegarde : après le don
    toastMaterials(QUEST_REWARD);
    _tab = 'modules'; _sel = 'glide';
    return T.quest.back;
  }
  if (stage === 'plant' || stage === 'grow') return T.quest.wait;
  // Partie commencée avant la quête : proposée à qui n'a encore rien récolté.
  if (!stage && currentLevel === LV.OCEAN && !hasHarvested()) { _giveQuest(); return T.quest.give; }
  return null;
}

export function closeMecano() {
  if (_tuto) { if (currentLevel === LV.OCEAN && !questStage()) _giveQuest(); _stand?.npc.afterTuto?.(); }
  _tuto = null;
  _byeT = BYE;
  _el.style.display = 'none';
  setShopOpen(false);
  _stopVortex?.();
  _stopVortex = null;
}

// ── BULLE ─────────────────────────────────────────────────────────────────────
// Au-dessus du stand : il appelle tant qu'on ne l'a pas rencontré (de loin, il est la première chose à faire à l'océan) et
// quand on a récolté pour lui (symbiose.js),
// puis salue quand on ferme son écran, une fois la caméra rendue au joueur.
const CALL_DIST = 45, BYE = 4;
let _stand = null; // { npc, hint }
let _byeT = 0;
export const isMecanoGreeting = () => _byeT > 0;
const _hintPos = new THREE.Vector3();
// main.js, chaque image.
export function updateMecanoHint(dt, p) {
  if (!_stand) return;
  const { npc, hint } = _stand, m = npc.mesh.position;
  const free = !isIslandShooterActive() && isScreenFree();
  if (free && _byeT > 0) { _byeT -= dt; hint.setText(T.bye); hint.show(); }
  else if (free && (!hasMetMecano() || questStage() === 'back') && Math.hypot(p.x - m.x, p.z - m.z) < CALL_DIST) {
    hint.setText(hasMetMecano() ? T.quest.call : T.call);
    hint.show();
  }
  else hint.hide();
}

// ── STAND ─────────────────────────────────────────────────────────────────────
// opts : cx/cz (centre du tirage, le spawn par défaut), minR/maxR, allowed(x, z) (zone
// permise par le niveau). Le comptoir fait face au centre, au quart de tour près : ses
// boîtes de collision restent alignées sur les axes. Seed : les niveaux à graine posent
// leur randStream avant l'appel.
// Écart de hauteur sous l'emprise du stand (2,6 u de côté) : au-delà de FLAT_MAX, le
// comptoir s'enterrait d'un côté et flottait de l'autre (désert, île).
const FLAT_MAX = 0.5;
function _unevenness(x, z) {
  const hs = [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3], [0, 0]].map(([dx, dz]) => activeHeightFn(x + dx, z + dz));
  return Math.max(...hs) - Math.min(...hs);
}
// 0 le jour, 1 la nuit : monte au coucher (sky.js, KF 0,74 → 0,84), retombe avant le lever (0,08).
function _nightness() {
  const p = dayTime / CYCLE;
  const k = p >= 0.74 ? Math.min(1, (p - 0.74) / 0.1) : p < 0.08 ? 1 - p / 0.08 : 0;
  return k * k * (3 - 2 * k);
}
export function makeMecano(opts = {}) {
  const cx = opts.cx ?? 0, cz = opts.cz ?? 0, minR = opts.minR ?? 10, maxR = opts.maxR ?? 30;
  // Le plus plat des emplacements libres tirés ; on s'arrête au premier assez plat.
  let x, z, best = Infinity;
  for (let i = 0; i < 300 && best > FLAT_MAX; i++) {
    const a = rr(0, Math.PI * 2), r = rr(minR, maxR);
    const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r;
    if (!isFreeSpot(px, pz, 6) || (opts.allowed && !opts.allowed(px, pz))) continue;
    const u = _unevenness(px, pz);
    if (u < best) { best = u; x = px; z = pz; }
  }
  if (x == null) { x = cx + minR; z = cz; }

  const { g, anim, pool, setNight } = buildMecanoStand();
  const yaw = Math.round(Math.atan2(cx - x, cz - z) / (Math.PI / 2)) * (Math.PI / 2);
  g.position.set(x, activeHeightFn(x, z), z);
  g.rotation.y = yaw;
  scene.add(g);
  enableShadows(g);
  g.traverse(c => { if (c.material?.transparent) c.castShadow = false; });
  // La flaque de lumière suit le sol autour du stand (jusqu'à 3,8 u, plus loin que la zone plate).
  g.updateMatrixWorld(true);
  const pp = pool.geometry.attributes.position, wv = new THREE.Vector3();
  for (let i = 0; i < pp.count; i++) {
    pool.localToWorld(wv.fromBufferAttribute(pp, i));
    pp.setY(i, activeHeightFn(wv.x, wv.z) - g.position.y + 0.05);
  }
  pp.needsUpdate = true;
  pool.geometry.computeBoundingSphere();
  g.children[0].onBeforeRender = () => {
    anim(performance.now() / 1000);
    setNight(_nightness());
  };
  occupiedPositions.push({ x, z });
  // Comptoir, poteaux et mécano dans une seule boîte : x ∈ [-1,25 ; 1,25], z ∈ [-1,25 ; 0,42] en local.
  const c = Math.round(Math.cos(yaw)), s = Math.round(Math.sin(yaw));
  const ox = -0.415 * s, oz = -0.415 * c, hw = c ? 1.25 : 0.835, hd = c ? 0.835 : 1.25;
  const collider = addBoxCollider(x + ox, z + oz, hw, hd, g.position.y + 3);

  const npc = {
    mesh: g, name: T.name, who: 'mecano',
    lines: [], lineIndex: 0,
    type: 'immobile', visible: true,
    gameModule: null, raceState: null, pacteState: null,
    // Le stand reste dans la jungle pendant le mode de tir de l'île, mais fermé.
    customOpen: () => { if (!isIslandShooterActive()) _openMecano(); },
  };
  npcs.push(npc);
  _byeT = 0;
  _stand = { npc, hint: makeWorldHint(() => _hintPos.set(g.position.x, g.position.y + 3.4, g.position.z), { edge: true }) };

  return {
    npc,
    dispose() {
      _stand?.hint.dispose();
      _stand = null;
      g.traverse(o => {
        if (!o.isMesh && !o.isSprite) return;
        if (o.isMesh) o.geometry?.dispose();
        [].concat(o.material).forEach(m => m.dispose());
      });
      scene.remove(g);
      removeCollider(collider);
      const i = npcs.indexOf(npc);
      if (i >= 0) npcs.splice(i, 1);
    },
  };
}
