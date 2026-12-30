// L'Observatoire (ECONOMIE.md, phase 7 ; board validée le 30/10) : depuis le menu de l'antenne,
// on pointe la parabole vers un astre du ciel du niveau de l'antenne. Ses réponses arrivent au
// bout d'un délai, s'empilent (trois au plus) et donnent les matériaux stellaires.
// Temps réel (Date.now), jeu fermé compris, comme le jardin : l'horloge du monde ralentit hors
// ligne (1 h d'absence = 5 min de jeu) et l'Horloge (T) n'accélère pas les délais.
// La portée suit la Parabole du mécano (upgrades.parabole, 0 à 3). État : inventory.js.
// Retours du 30/10 (board 4b) : on cale le signal avant de pointer (l'Accroche), chaque réponse
// renvoie un butin variable, et un pointage pendant une conjonction double la première récolte.
// Rien de tout ça n'est expliqué au joueur : il le découvre.
import { upgrades, setShopOpen, isSonarCollected } from './idle.js';
import { isExplorationMode } from './saveManager.js';
import { addMaterial, getObservatory, setObservatory, hasMetMecano } from './inventory.js';
import { toastMaterials } from './materialToast.js';
import { OBSERVATOIRE as T, INVENTORY as I } from './dialogues.js';
import { setWatchActive } from './worldClock.js';
import { playHoverClick, playValidateClick, playConfirmClick, getSfxContext, playTone } from './audio/sfx.js';
import { audioManager } from './audio/AudioManager.js';

// body : l'astre du ciel de l'antenne visé par la parabole (levels/levelAntenna.js) :
// 'moon', 'hole' ou l'indice dans PLANET_CONFIGS. d, col, r, sp : la carte du ciel seulement.
export const SOURCES = [
  { id: 'cyclope',  body: 'moon', tier: 0, mat: 'neutrinos',    n: 2, h: 0.5, d: 118, col: '#C9D3E6', r: 8,   sp: 0.05 },
  { id: 'diamant',  body: 5,      tier: 0, mat: 'neutrinos',    n: 3, h: 1,   d: 140, col: '#DDEEFF', r: 4,   sp: 0.031 },
  { id: 'ophir',    body: 3,      tier: 0, mat: 'neutrinos',    n: 5, h: 2,   d: 155, col: '#CCAA44', r: 6,   sp: 0.022 },
  { id: 'phenix',   body: 7,      tier: 1, mat: 'neutrinos',    n: 8, h: 3,   d: 168, col: '#FF8855', r: 3.5, sp: 0.019 },
  { id: 'vesper',   body: 1,      tier: 1, mat: 'matiereNoire', n: 1, h: 2,   d: 177, col: '#BB5522', r: 7,   sp: 0.014 },
  { id: 'ys',       body: 4,      tier: 1, mat: 'matiereNoire', n: 2, h: 4,   d: 195, col: '#AA66FF', r: 6,   sp: 0.009, ring: true },
  { id: 'poseidon', body: 0,      tier: 2, mat: 'matiereNoire', n: 4, h: 8,   d: 212, col: '#4466BB', r: 9,   sp: 0.008, ring: true },
  { id: 'dormeuse', body: 2,      tier: 2, mat: 'antimatiere',  n: 1, h: 24,  d: 233, col: '#66BBCC', r: 10,  sp: 0.006, ring: true },
  { id: 'abime',    body: 'hole', tier: 3, mat: 'antimatiere',  n: 3, h: 24,  d: 250, col: '#140C08', r: 10,  sp: 0.004, hole: true },
  { id: 'babylone', body: 6,      tier: 3, mat: 'antimatiere',  n: 1, h: 12,  d: 264, col: '#44AA66', r: 8,   sp: 0.0035 },
];
const BY_ID = Object.fromEntries(SOURCES.map(s => [s.id, s]));
const RING_MAX = [160, 204, 242, 272];
const PILE = 3;

// Les planètes restent sans nom tant que la séance du planétarium n'a pas été vue : c'est elle qui
// explique ce ciel (PLANETARIUM.md). Cyclope (la lune) et l'Abîme ne sont pas dans la maquette.
const PLANET_RANK = Object.fromEntries(SOURCES.filter(s => typeof s.body === 'number').map((s, i) => [s.id, i + 1]));
const _name = s => (PLANET_RANK[s.id] && !isSonarCollected('cine:seance') && !isExplorationMode()
  ? T.unnamed(PLANET_RANK[s.id]) : T.sources[s.id]);
const _matName = id => I.materials[id].name;
const _reach = s => s.tier <= upgrades.parabole;
function _hm(ms) {
  const m = Math.max(1, Math.ceil(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
}

// Fait avancer les cycles écoulés. Pile pleine : la parabole attend, le cycle suivant
// ne commence qu'une fois la pile vidée.
function _advance(now = Date.now()) {
  const o = getObservatory();
  if (!o || !BY_ID[o.aim]) return null;
  const dur = BY_ID[o.aim].h * 3600e3;
  if (o.start > now) o.start = now; // horloge de l'ordinateur reculée
  while (o.pile < PILE && now - o.start >= dur) { o.pile++; o.start += dur; }
  if (o.pile >= PILE) o.start = now;
  return o;
}

export function observatoryAim() {
  const o = _advance();
  return o && { body: BY_ID[o.aim].body, pile: o.pile };
}

// Une réponse est petite, normale, grosse ou rare (rare : une unité du matériau d'au-dessus en plus).
// Le calage q (0 à 1) déplace les chances vers le haut ; sans calage, la moyenne reste proche de n.
const NEXT = { neutrinos: 'matiereNoire', matiereNoire: 'antimatiere' };
const ODDS = [[0.35, 0.05], [0.45, 0.35], [0.17, 0.40], [0.03, 0.20]];
function _roll(s, q, got) {
  let r = Math.random(), k = 0;
  for (; k < 3; k++) if ((r -= ODDS[k][0] + (ODDS[k][1] - ODDS[k][0]) * q) < 0) break;
  got[s.mat] = (got[s.mat] || 0) + [Math.ceil(s.n / 2), s.n, s.n * 2, s.n * (NEXT[s.mat] ? 2 : 3)][k];
  if (k === 3 && NEXT[s.mat]) got[NEXT[s.mat]] = (got[NEXT[s.mat]] || 0) + 1;
}

function _collect() {
  const o = _advance();
  if (!o?.pile) return 0;
  const s = BY_ID[o.aim], got = {};
  for (let i = 0; i < o.pile; i++) _roll(s, o.q ?? 0, got);
  // Conjonction : seulement la première récolte, sinon garder la visée la rendrait permanente.
  if (o.conj) { for (const m in got) got[m] *= 2; o.conj = false; }
  for (const m in got) addMaterial(m, got[m]);
  toastMaterials(got);
  o.pile = 0;
  _seen = 0;
  _note(T.collected(Object.entries(got).map(([m, n]) => [n, _matName(m)])));
  return 1;
}

// Changer de source abandonne le cycle en cours mais crédite d'abord la pile.
function _aim(id, q = 0, conj = false) {
  if (getObservatory()?.aim === id || !_reach(BY_ID[id])) return;
  _collect();
  setObservatory({ aim: id, start: Date.now(), pile: 0, q, conj });
  _seen = 0;
  _arrivals++;
}

// Ligne de l'onglet Inventaire du menu Tab.
export function observatoryTabLine() {
  const o = _advance();
  if (!o) return '';
  const s = BY_ID[o.aim];
  return T.tabLine(_name(s), o.pile >= PILE ? T.full : T.left(_hm(s.h * 3600e3 - (Date.now() - o.start))), o.pile);
}

// Impulsions de retour pour la parabole (antenna.js) : une par réponse arrivée ou pointage.
let _arrivals = 0;
export function takeObservatoryArrival() { const n = _arrivals; _arrivals = 0; return n; }

// ── PRÉVENIR ──────────────────────────────────────────────────────────────────
// Une ligne en bas de l'écran, dans n'importe quel niveau, à l'arrivée de chaque réponse.
let _noteEl = null, _noteT = 0, _tick = 0, _seen = -1;
function _note(text) {
  if (!_noteEl) {
    _noteEl = document.createElement('div');
    _noteEl.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:55;pointer-events:none;' +
      'font-family:"Press Start 2P",monospace;font-size:9px;letter-spacing:.12em;color:rgba(170,238,255,.92);' +
      'background:rgba(5,8,26,.72);border:1px solid rgba(170,238,255,.25);border-radius:4px;padding:9px 14px;' +
      'opacity:0;transition:opacity .4s;white-space:nowrap';
    document.body.appendChild(_noteEl);
  }
  _noteEl.textContent = text;
  _noteEl.style.opacity = '1';
  _noteT = 4.5;
}

export function updateObservatory(dt) {
  if (_noteT > 0 && (_noteT -= dt) <= 0) _noteEl.style.opacity = '0';
  if (isObservatoryOpen()) _frame(dt);
  if ((_tick -= dt) > 0) return;
  _tick = 1;
  const o = _advance();
  if (!o) { _seen = -1; return; }
  // Au premier passage (chargement d'une partie) : les réponses arrivées pendant l'absence.
  if (_seen < 0) { _seen = o.pile; if (o.pile) _note(T.waiting(o.pile)); return; }
  if (o.pile > _seen) {
    _arrivals += o.pile - _seen;
    _seen = o.pile;
    _note(o.pile >= PILE ? T.pileFull(_name(BY_ID[o.aim])) : T.arrived(_name(BY_ID[o.aim])));
    if (isObservatoryOpen()) _render();
  }
}

// ── ÉCRAN ─────────────────────────────────────────────────────────────────────
// Carte du ciel de la board : l'antenne au centre, la portée en anneaux, les astres sur leurs
// orbites (vitesses de la board, à l'heure réelle) ; liste et détail à droite.
let _el = null, _cv = null, _cx = null, _sel = 'ophir', _onBack = null, _lastHover = null, _clock = 0;

function _injectStyle() {
  const s = document.createElement('style');
  s.textContent = `
    #obs-screen { position: fixed; inset: 0; z-index: 80; display: none; overflow-y: auto; background: #03040A;
      color: rgba(170,238,255,.88); font-family: 'Press Start 2P', monospace; }
    #obs-screen .ob-sky { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    #obs-screen .ob { position: relative; max-width: 1040px; margin: 0 auto; padding: clamp(24px, 7vh, 72px) 24px clamp(16px, 3vh, 32px);
      display: flex; flex-direction: column; gap: clamp(10px, 2vh, 18px); }
    #obs-screen .ob-title { text-align: center; font-size: 14px; letter-spacing: .5em; text-transform: uppercase; color: rgba(170,238,255,.95); }
    #obs-screen .ob-sub { text-align: center; font-size: 8px; letter-spacing: .3em; color: rgba(170,238,255,.4); margin-top: -8px; }
    #obs-screen .ob-body { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 22px; align-items: start; }
    #obs-screen .ob-left { min-width: 0; display: flex; justify-content: center; }
    #obs-screen .ob-map { width: 100%; max-width: min(480px, calc(100vh - 210px)); min-width: 260px; aspect-ratio: 1; cursor: pointer; }
    #obs-screen .ob-side { display: flex; flex-direction: column; gap: clamp(8px, 1.5vh, 12px); min-width: 0; }
    #obs-screen .ob-list { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    #obs-screen .ob-src { display: grid; grid-template-columns: 12px minmax(0, 1fr); gap: 8px; align-items: center; text-align: left;
      font: inherit; font-size: 8px; letter-spacing: .06em; line-height: 1.6; color: rgba(170,238,255,.88);
      background: rgba(170,238,255,.05); border: 1px solid rgba(170,238,255,.14); border-radius: 4px; padding: 8px; cursor: pointer; }
    #obs-screen .ob-src:hover { border-color: rgba(170,238,255,.5); }
    #obs-screen .ob-src.sel { outline: 2px solid rgba(255,214,107,.85); }
    #obs-screen .ob-src.far { opacity: .38; }
    #obs-screen .ob-src.aim { border-color: rgba(255,214,107,.7); }
    #obs-screen .ob-src i { width: 10px; height: 10px; border-radius: 50%; box-shadow: inset -2px -2px 0 rgba(0,0,0,.3); }
    #obs-screen .ob-card { border: 1px solid rgba(170,238,255,.16); border-radius: 6px; padding: 14px; display: flex; flex-direction: column; gap: 10px;
      background: rgba(3,4,10,.55); }
    #obs-screen .ob-astre { flex-direction: row; align-items: center; gap: 16px; }
    #obs-screen .ob-globe { width: clamp(80px, 16vh, 144px); height: clamp(80px, 16vh, 144px); flex: none; image-rendering: pixelated; }
    #obs-screen .ob-astre.far .ob-globe { opacity: .3; filter: grayscale(.7); }
    #obs-screen .ob-info { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
    #obs-screen .ob-name { font-size: 12px; letter-spacing: .12em; color: #fff; }
    #obs-screen .ob-note { font-size: 8px; line-height: 1.9; color: rgba(170,238,255,.5); }
    #obs-screen .ob-label { font-size: 7px; letter-spacing: .16em; color: rgba(170,238,255,.5); }
    #obs-screen .ob-bar { height: 8px; border-radius: 999px; background: rgba(170,238,255,.12); overflow: hidden; }
    #obs-screen .ob-bar b { display: block; height: 100%; width: 0; background: rgba(170,238,255,.9); }
    #obs-screen .ob-pile { display: flex; gap: 6px; }
    #obs-screen .ob-pile i { width: 20px; height: 20px; border-radius: 4px; border: 1px dashed rgba(170,238,255,.4); }
    #obs-screen .ob-pile i.on { border: 0; background: #FFD66B; box-shadow: 0 0 10px rgba(255,214,107,.6); }
    #obs-screen .ob-btn { align-self: flex-start; font: inherit; font-size: 9px; letter-spacing: .14em; padding: 11px 14px; border-radius: 4px; cursor: pointer;
      border: 1px solid rgba(170,238,255,.9); background: rgba(170,238,255,.9); color: #05081A; }
    #obs-screen .ob-btn:disabled { opacity: .35; cursor: default; }
    #obs-screen .ob-tune { width: 100%; max-width: 520px; }
    #obs-screen .ob-scope { width: 100%; height: clamp(110px, 28vh, 240px); display: block; border-radius: 4px; background: rgba(170,238,255,.04); }
    #obs-screen .ob-knobs { display: flex; gap: 40px; justify-content: center; padding: 6px 0; }
    #obs-screen .ob-kw { display: flex; flex-direction: column; align-items: center; gap: 8px; font-size: 7px; letter-spacing: .14em; color: rgba(170,238,255,.5); }
    #obs-screen .ob-knob { position: relative; width: clamp(56px, 10vh, 80px); height: clamp(56px, 10vh, 80px); border-radius: 50%; cursor: ns-resize; touch-action: none;
      background: radial-gradient(circle at 35% 30%, #2C3A66, #0B1230 70%); border: 2px solid rgba(170,238,255,.3); }
    #obs-screen .ob-knob b { position: absolute; left: 50%; top: 5px; width: 4px; height: 18px; margin-left: -2px; border-radius: 2px; background: #FFD66B; }
    #obs-screen .ob-knob.act { border-color: #FFD66B; box-shadow: 0 0 12px rgba(255,214,107,.35); }
    #obs-screen .ob-row { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
    #obs-screen .ob-btn.ghost { background: none; color: rgba(170,238,255,.9); }
    #obs-screen .ob-foot { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; font-size: 8px; letter-spacing: .08em;
      color: rgba(170,238,255,.4); border-top: 1px solid rgba(170,238,255,.1); padding-top: 12px; }
    #obs-screen .ob-back { background: none; border: 0; font: inherit; color: inherit; cursor: pointer; padding: 0; }
    #obs-screen .ob-back:hover { color: rgba(170,238,255,.9); }
    @media (max-width: 860px) { #obs-screen .ob-body { grid-template-columns: 1fr; } }
  `;
  document.head.appendChild(s);
}

const _ball = s => s.hole ? 'background:#140C08;box-shadow:0 0 0 2px #FFB366' : `background:${s.col}`;
const _visible = s => !s.hole || _reach(s); // l'Abîme n'existe sur la carte qu'à la Parabole III

// Ce qu'un astre renvoie reste une surprise (retour du 30/10) : le détail ne montre que son
// globe et son délai.
function _detail() {
  const s = BY_ID[_sel], o = getObservatory(), aimed = o?.aim === s.id;
  let h = `<div class="ob-name">${_name(s)}</div><div class="ob-label">${T.delay} · ${_hm(s.h * 3600e3)}</div>`;
  if (!_reach(s)) h += `<div class="ob-note">${T.outOfReach(T.reachName[s.tier])}</div>`;
  else {
    h += `<button class="ob-btn" data-act="tune"${aimed || _tune ? ' disabled' : ''}>${aimed ? T.aimed : o ? T.switchAim : T.aim}</button>`;
    if (o && !aimed) h += `<div class="ob-note">${T.switchNote}</div>`;
  }
  return h;
}

function _tuneHTML() {
  return `<div class="ob-card"><div class="ob-label">${T.tuneTitle(_name(BY_ID[_tune.id]))}</div>
    <canvas class="ob-scope" id="obs-scope"></canvas><div class="ob-note">${T.tuneHint}</div>
    <div class="ob-knobs">${[0, 1].map(i => `<div class="ob-kw"><div class="ob-knob${i === _tune.act ? ' act' : ''}" data-knob="${i}"><b></b></div>${T.knob[i]}</div>`).join('')}</div>
    <div class="ob-row"><button class="ob-btn" data-act="lock">${T.lock}</button><button class="ob-btn ghost" data-act="cancel">${T.cancel}</button></div></div>`;
}

function _state() {
  const o = _advance();
  if (!o) return `<div class="ob-card"><div class="ob-note">${T.idle}</div></div>`;
  const s = BY_ID[o.aim];
  return `<div class="ob-card"><div class="ob-label">${T.aimedAt(_name(s))}</div>
    <div class="ob-bar"><b id="obs-bar"></b></div><div class="ob-note" id="obs-left"></div>
    <div class="ob-label">${T.pile}</div>
    <div class="ob-pile">${Array.from({ length: PILE }, (_, i) => `<i class="${i < o.pile ? 'on' : ''}"></i>`).join('')}</div>
    <button class="ob-btn" data-act="collect"${o.pile ? '' : ' disabled'}>${T.collect}</button></div>`;
}

function _render() {
  const aim = getObservatory()?.aim;
  _el.querySelector('.ob-list').innerHTML = SOURCES.filter(_visible).map(s =>
    `<button class="ob-src${_reach(s) ? '' : ' far'}${s.id === _sel ? ' sel' : ''}${s.id === aim ? ' aim' : ''}" data-src="${s.id}">
      <i style="${_ball(s)}"></i><span>${_name(s)}</span></button>`).join('');
  _el.querySelector('.ob-info').innerHTML = _detail();
  _el.querySelector('.ob-astre').classList.toggle('far', !_reach(BY_ID[_sel]));
  _el.querySelector('.ob-state').innerHTML = _state();
  const tune = _el.querySelector('.ob-tune'), mapWas = _cv.style.display;
  tune.innerHTML = _tune ? _tuneHTML() : '';
  tune.style.display = _tune ? '' : 'none';
  _cv.style.display = _tune ? 'none' : '';
  if (!_tune && mapWas === 'none') _fitCanvas();
  _el.querySelector('.ob-help').textContent = _tune ? T.tuneHelp : T.help;
  _progress();
}

function _progress() {
  const o = _advance(), bar = _el.querySelector('#obs-bar'), left = _el.querySelector('#obs-left');
  if (!o || !bar) return;
  const dur = BY_ID[o.aim].h * 3600e3, p = o.pile >= PILE ? 1 : (Date.now() - o.start) / dur;
  bar.style.width = (p * 100).toFixed(2) + '%';
  left.textContent = o.pile >= PILE ? T.full : T.left(_hm(dur - (Date.now() - o.start)));
}

const _rad = d => 40 + (d - 100) / (275 - 100) * 210;
const _ang = (s, now) => now * s.sp * 0.2 + s.d * 0.9;
// Conjonction : un autre astre visible sur la même ligne que l'antenne, sur la carte.
function _aligned(s) {
  const now = Date.now() / 1000, a = _ang(s, now);
  return SOURCES.some(o => o !== s && _visible(o) && Math.abs(Math.atan2(Math.sin(_ang(o, now) - a), Math.cos(_ang(o, now) - a))) < 0.07);
}
let _flash = 0;
let _pos = {};
function _draw() {
  const c = _cx, C = 260, tier = upgrades.parabole, o = getObservatory();
  const now = Date.now() / 1000;
  c.clearRect(0, 0, 520, 520);
  for (let i = 3; i >= 0; i--) {
    const on = i <= tier, R = _rad(RING_MAX[i]);
    c.beginPath(); c.arc(C, C, R, 0, Math.PI * 2);
    c.fillStyle = on ? `rgba(170,238,255,${0.035 + (tier - i) * 0.012})` : 'rgba(0,0,0,0)'; c.fill();
    c.setLineDash(on ? [] : [3, 6]);
    c.strokeStyle = on ? 'rgba(170,238,255,.35)' : 'rgba(170,238,255,.12)'; c.lineWidth = 1; c.stroke();
    c.setLineDash([]);
    c.font = '7px "Press Start 2P", monospace'; c.textAlign = 'center';
    c.fillStyle = on ? 'rgba(170,238,255,.55)' : 'rgba(170,238,255,.22)';
    c.fillText(T.rings[i], C, C - R + 12);
  }
  _pos = {};
  for (const s of SOURCES) {
    if (!_visible(s)) continue;
    const a = _ang(s, now), R = _rad(s.d), x = C + Math.cos(a) * R, y = C + Math.sin(a) * R;
    _pos[s.id] = { x, y, r: s.r };
    c.globalAlpha = _reach(s) ? 1 : 0.25;
    if (o?.aim === s.id) {
      const dur = s.h * 3600e3, p = o.pile >= PILE ? 1 : (Date.now() - o.start) / dur;
      c.setLineDash([3, 7]); c.lineDashOffset = -_clock * 30;
      c.strokeStyle = _flash > 0 ? `rgba(255,214,107,${Math.min(1, _flash)})` : 'rgba(170,238,255,.8)'; c.lineWidth = _flash > 0 ? 2.5 : 1.5;
      c.beginPath(); c.moveTo(C, C); c.lineTo(x, y); c.stroke(); c.setLineDash([]);
      c.beginPath(); c.arc(x, y, s.r + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
      c.strokeStyle = '#FFD66B'; c.lineWidth = 2.5; c.stroke();
    }
    if (s.ring) { c.beginPath(); c.ellipse(x, y, s.r * 1.9, s.r * 0.55, -0.4, 0, Math.PI * 2); c.strokeStyle = s.col; c.lineWidth = 1.2; c.stroke(); }
    c.beginPath(); c.arc(x, y, s.r, 0, Math.PI * 2); c.fillStyle = s.col; c.fill();
    if (s.hole) { c.strokeStyle = '#FFB366'; c.lineWidth = 2; c.beginPath(); c.ellipse(x, y, s.r * 1.8, s.r * 0.5, 0.5, 0, Math.PI * 2); c.stroke(); }
    if (_sel === s.id) { c.beginPath(); c.arc(x, y, s.r + 12, 0, Math.PI * 2); c.strokeStyle = 'rgba(255,255,255,.7)'; c.setLineDash([2, 4]); c.lineWidth = 1; c.stroke(); c.setLineDash([]); }
    c.globalAlpha = 1;
  }
  c.fillStyle = '#AAEEFF';
  c.beginPath(); c.arc(C, C, 5, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgba(170,238,255,.7)'; c.lineWidth = 1.4;
  for (const k of [11, 17]) { c.beginPath(); c.arc(C, C, k, -Math.PI * 0.8, -Math.PI * 0.2); c.stroke(); }
}

function _frame(dt) {
  _clock += dt;
  if (_flash > 0) _flash -= dt;
  _drawSky();
  _draw();
  _drawGlobe();
  if (_tune) _padTune(dt);
  _drawTune();
  _progress();
}

// ── ACCROCHE ──────────────────────────────────────────────────────────────────
// Avant de pointer, on cale deux ondes sur le signal de l'astre. Il chante dans la tonalité du
// morceau de l'antenne (antenna.mp3 : do mineur, la 440, mesuré au chroma le 30/10) : un do 4
// (molette 1 ; do 3 était trop grave pour s'entendre sous la musique, 02/11) et sa tierce
// mineure ou sa quinte (molette 2, tirée à chaque fois). On entend les quatre notes : les battements ralentissent quand on approche, et la note juste se fond dans la
// musique. Jamais d'échec ; pas de jauge de netteté, l'oreille et l'oscilloscope suffisent.
// Chaque astre garde son timbre.
// Chaque molette couvre une octave décalée au hasard (retour du 02/11) : pas de piège d'octave,
// qui sonne juste mais ne compte pas, et pas de position à retenir d'une fois sur l'autre.
const VOICE = {
  cyclope: 'sine', diamant: 'triangle', ophir: 'triangle', phenix: 'sawtooth', vesper: 'square',
  ys: 'sine', poseidon: 'triangle', dormeuse: 'sine', babylone: 'square', abime: 'sawtooth',
};
const DO = 261.63;                                   // do 4
const INTERVAL = [2 ** (3 / 12), 2 ** (7 / 12)];   // tierce mineure (mi bémol 4), quinte (sol 4)
const LOUD = { sine: 1, triangle: 0.9, square: 0.4, sawtooth: 0.5 };
const SEMI = 2 ** (1 / 12);
let _tune = null, _drag = null;
const _logRand = (a, b) => a * (b / a) ** Math.random();

function _startTune(id) {
  const s = BY_ID[id];
  if (_tune || !_reach(s) || getObservatory()?.aim === id) return;
  const type = VOICE[id];
  // Bas de chaque octave, à un demi-ton au moins de la note cherchée : molette 2, une octave qui
  // contient à la fois mi bémol 4 et sol 4, pour ne pas trahir laquelle des deux est tirée.
  const lo = [_logRand(DO / 2 * SEMI, DO / SEMI), _logRand(DO * INTERVAL[1] / 2 * SEMI, DO * INTERVAL[0] / SEMI)];
  const range = lo.map(a => [a, a * 2]);
  _tune = { id, target: [DO, DO * INTERVAL[Math.random() * 2 | 0]], range, f: range.map(([a, b]) => _logRand(a, b)), act: 0 };
  const ctx = getSfxContext(), t = ctx.currentTime, out = ctx.createGain(), lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 3000;
  out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(0.1, t + 0.6);
  out.connect(lp).connect(ctx.destination);
  _tune.out = out;
  _tune.osc = [..._tune.target, ..._tune.f].map((fr, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = fr; g.gain.value = LOUD[type] * (i < 2 ? 1 : 0.85);
    o.connect(g).connect(out); o.start(t);
    return o;
  });
  audioManager.duck(0.15);
  playValidateClick();
}

function _endTune() {
  if (!_tune) return;
  const ctx = getSfxContext(), t = ctx.currentTime;
  _tune.out.gain.cancelScheduledValues(t);
  _tune.out.gain.setValueAtTime(_tune.out.gain.value, t);
  _tune.out.gain.linearRampToValueAtTime(0, t + 0.25);
  for (const o of _tune.osc) o.stop(t + 0.3);
  audioManager.duck(1, 0.8);
  _tune = null;
  _drag = null;
}

function _nudge(cents) {
  const i = _tune.act, [a, b] = _tune.range[i];
  _tune.f[i] = Math.min(b, Math.max(a, _tune.f[i] * 2 ** (cents / 1200)));
  _tune.osc[2 + i].frequency.setTargetAtTime(_tune.f[i], getSfxContext().currentTime, 0.015);
}

function _quality() {
  const q = i => Math.max(0, 1 - Math.abs(1200 * Math.log2(_tune.f[i] / _tune.target[i])) / 80);
  return (q(0) + q(1)) / 2;
}

// Manette : stick gauche = onde 1, stick droit = onde 2, à l'horizontale. Réponse au carré :
// poussé à fond, une demi-octave par seconde ; effleuré, quelques cents pour finir à l'oreille.
function _padTune(dt) {
  const gp = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected);
  if (!gp) return;
  [gp.axes[0], gp.axes[2]].forEach((x, i) => {
    if (!(Math.abs(x) > 0.15)) return;
    _tune.act = i;
    _nudge(Math.sign(x) * x * x * 600 * dt);
  });
}

function _lock() {
  const id = _tune.id, q = _quality(), conj = _aligned(BY_ID[id]);
  _endTune();
  _aim(id, q, conj);
  playConfirmClick();
  if (conj) {   // aucun texte : un trait doré sur la carte et deux notes, à comprendre seul
    _flash = 2.5;
    playTone(660, { dur: 0.9, vol: 0.1, type: 'sine' });
    setTimeout(() => playTone(990, { dur: 1.2, vol: 0.1, type: 'sine' }), 160);
  }
}

const _wave = (type, ph) => {
  const f = ph - Math.floor(ph);
  return type === 'sine' ? Math.sin(f * Math.PI * 2) : type === 'square' ? (f < 0.5 ? 1 : -1)
    : type === 'sawtooth' ? 2 * f - 1 : 1 - 4 * Math.abs(f - 0.5);
};
function _drawTune() {
  if (!_tune) return;
  for (const k of _el.querySelectorAll('[data-knob]')) {
    const i = +k.dataset.knob, [a, b] = _tune.range[i];
    k.style.transform = `rotate(${-135 + 270 * Math.log(_tune.f[i] / a) / Math.log(b / a)}deg)`;
    k.classList.toggle('act', i === _tune.act);
  }
  const cv = _el.querySelector('#obs-scope');
  if (!cv) return;
  const dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  // Une seule onde, le mélange des deux notes (retour du 02/11 : deux pistes séparées rendaient le
  // calage trop facile) : on ne voit pas laquelle des deux molettes est fausse. Le défilement repart
  // à chaque cycle du mélange (2 périodes du do pour la quinte, 5 pour la tierce) : un défilement
  // continu accumulait l'écart de quelques cents en déphasage, et deux ondes justes à l'oreille ne
  // se ressemblaient plus à l'écran.
  const c = cv.getContext('2d'), type = VOICE[_tune.id], [ft] = _tune.target;
  const cycle = (_tune.target[1] / ft < 1.3 ? 5 : 2) / ft, ph0 = (_clock * 0.3 / ft) % cycle, span = 4 / ft;
  c.clearRect(0, 0, W, H);
  c.strokeStyle = 'rgba(170,238,255,.12)'; c.lineWidth = 1;
  c.beginPath(); c.moveTo(0, H / 2); c.lineTo(W, H / 2); c.stroke();
  for (const [fs, col, lw] of [[_tune.target, 'rgba(170,238,255,.45)', 3], [_tune.f, '#FFD66B', 1.5]]) {
    c.strokeStyle = col; c.lineWidth = lw * dpr; c.beginPath();
    for (let x = 0; x <= W; x += 2) {
      const tau = ph0 + x / W * span, y = H / 2 - (_wave(type, fs[0] * tau) + _wave(type, fs[1] * tau)) * H * 0.2;
      x ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    c.stroke();
  }
}

// ── CIEL ──────────────────────────────────────────────────────────────────────
// Fond de l'écran : voie lactée et étoiles fixes peintes une fois, étoiles qui scintillent
// et étoile filante par-dessus à chaque image.
let _sky = null, _skyBase = null, _twinkle = [], _shoot = null;
function _fitSky() {
  const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
  _sky.width = Math.round(w * dpr); _sky.height = Math.round(h * dpr);
  _skyBase = document.createElement('canvas');
  _skyBase.width = _sky.width; _skyBase.height = _sky.height;
  const c = _skyBase.getContext('2d');
  c.scale(dpr, dpr);
  const bg = c.createRadialGradient(w * 0.3, h * 0.2, 0, w * 0.3, h * 0.2, Math.max(w, h));
  bg.addColorStop(0, '#0B1230'); bg.addColorStop(0.7, '#03040A'); c.fillStyle = bg; c.fillRect(0, 0, w, h);
  // Voie lactée : une diagonale de halos et d'étoiles serrées.
  const band = t => [w * (-0.1 + t * 1.2), h * (0.95 - t * 0.85)];
  for (let i = 0; i < 26; i++) {
    const [x, y] = band(i / 25), r = Math.min(w, h) * (0.12 + Math.random() * 0.1);
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, i % 3 ? 'rgba(110,120,200,.06)' : 'rgba(170,120,210,.06)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 1400; i++) {
    let x, y;
    if (i < 800) { const [bx, by] = band(Math.random()), off = (Math.random() + Math.random() + Math.random() - 1.5) * Math.min(w, h) * 0.16; x = bx + off * 0.6; y = by + off; }
    else { x = Math.random() * w; y = Math.random() * h; }
    c.fillStyle = `rgba(${Math.random() < 0.15 ? '255,220,190' : '200,215,255'},${(0.15 + Math.random() * 0.45).toFixed(2)})`;
    c.fillRect(x, y, Math.random() < 0.9 ? 1 : 1.6, 1);
  }
  _twinkle = Array.from({ length: 120 }, () => ({ x: Math.random() * w, y: Math.random() * h, s: 1 + Math.random() * 1.4,
    f: 0.6 + Math.random() * 2, p: Math.random() * 6.3, c: ['#FFFFFF', '#CFE6FF', '#FFE2B8', '#AAEEFF'][Math.random() * 4 | 0] }));
}
function _drawSky() {
  if (!_skyBase) return;
  const c = _sky.getContext('2d'), dpr = _sky.width / innerWidth;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(_skyBase, 0, 0);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const t of _twinkle) {
    const a = 0.35 + 0.65 * Math.max(0, Math.sin(_clock * t.f + t.p));
    c.globalAlpha = a; c.fillStyle = t.c;
    c.fillRect(t.x - t.s / 2, t.y - t.s / 2, t.s, t.s);
    if (t.s > 2 && a > 0.8) { c.globalAlpha = (a - 0.8) * 2; c.fillRect(t.x - t.s * 2, t.y - 0.5, t.s * 4, 1); c.fillRect(t.x - 0.5, t.y - t.s * 2, 1, t.s * 4); }
  }
  c.globalAlpha = 1;
  if (!_shoot && Math.random() < 0.003) _shoot = { x: Math.random() * innerWidth, y: Math.random() * innerHeight * 0.5, t: 0 };
  if (_shoot) {
    const s = _shoot, k = (s.t += 0.016) / 0.9, x = s.x + k * 260, y = s.y + k * 110;
    const g = c.createLinearGradient(x - 90, y - 38, x, y);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, `rgba(255,255,255,${(1 - k) * 0.9})`);
    c.strokeStyle = g; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x - 90, y - 38); c.lineTo(x, y); c.stroke();
    if (k >= 1) _shoot = null;
  }
}

// ── GLOBE ─────────────────────────────────────────────────────────────────────
// L'astre sélectionné tourne sur lui-même, en pixels : sphère calculée point par point
// (bruit de valeur sur une grille longitude × latitude qui boucle), ombrée en paliers tramés.
const GN = 72;
const LOOKS = {
  cyclope:  { kind: 'spots', c: ['#7E8799', '#C9D3E6'], eye: true, atm: '#88AAFF' },
  diamant:  { kind: 'spots', c: ['#9FC6E8', '#F4FAFF'], f: 2.5, atm: '#EEF8FF' },
  ophir:    { kind: 'spots', c: ['#8A6A1E', '#E8C65A'], atm: '#FFDD88' },
  phenix:   { kind: 'cracks', c: ['#3A1408', '#FF8855', '#FFE08A'], atm: '#FFAA66' },
  vesper:   { kind: 'spots', c: ['#6E2A0E', '#D0703A'], f: 1.5, atm: '#FF7744' },
  ys:       { kind: 'bands', c: ['#7A44CC', '#AA66FF', '#C99BFF', '#9955EE'], ring: '#9955DD', atm: '#CC88FF' },
  poseidon: { kind: 'bands', c: ['#334488', '#6677CC', '#445599', '#7788DD', '#5566BB'], ring: '#6699CC', atm: '#5588FF' },
  dormeuse: { kind: 'bands', c: ['#66BBCC', '#88CCDD', '#55AABB', '#AADDEE'], ring: '#99CCDD', atm: '#88EEFF' },
  babylone: { kind: 'bands', c: ['#44AA66', '#55BB77', '#338855', '#66CC88'], atm: '#66FFAA' },
  abime:    { kind: 'hole' },
};
const _rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const _grids = {};
function _grid(id) {
  if (_grids[id]) return _grids[id];
  let seed = [...id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) >>> 0;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  return (_grids[id] = Float32Array.from({ length: 24 * 12 }, rnd));
}
function _noise(g, u, v) {
  u = ((u % 24) + 24) % 24; v = Math.min(10.999, Math.max(0, v));
  const i = u | 0, j = v | 0, fu = u - i, fv = v - j, i2 = (i + 1) % 24;
  const a = g[j * 24 + i], b = g[j * 24 + i2], c = g[(j + 1) * 24 + i], d = g[(j + 1) * 24 + i2];
  const su = fu * fu * (3 - 2 * fu), sv = fv * fv * (3 - 2 * fv);
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
}
const BAYER = [0, 0.5, 0.75, 0.25];
let _globe = null, _buf = null, _bufCx = null, _img = null;
function _drawGlobe() {
  const s = BY_ID[_sel], L = LOOKS[s.id], c = _globe, C = GN / 2;
  if (!_buf) { _buf = document.createElement('canvas'); _buf.width = _buf.height = GN; _bufCx = _buf.getContext('2d'); _img = _bufCx.createImageData(GN, GN); }
  const R = L.ring || L.kind === 'hole' ? 17 : 24, rot = _clock * (L.kind === 'hole' ? 0.9 : 0.35), g = _grid(s.id), f = L.f || 1;
  const cols = (L.c || ['#000000']).map(_rgb), px = _img.data;
  px.fill(0);
  for (let y = 0; y < GN; y++) for (let x = 0; x < GN; x++) {
    const nx = (x + 0.5 - C) / R, ny = (y + 0.5 - C) / R, q = nx * nx + ny * ny;
    if (q > 1) continue;
    const nz = Math.sqrt(1 - q), lon = Math.atan2(nx, nz) + rot, lat = Math.asin(-ny);
    const u = lon / (Math.PI * 2) * 24, v = (lat / Math.PI + 0.5) * 11;
    let col;
    if (L.kind === 'hole') col = [0, 0, 0];
    else if (L.kind === 'bands') {
      const b = (lat / Math.PI + 0.5) * cols.length * 1.6 + (_noise(g, u, v * 0.5) - 0.5) * 0.9;
      col = cols[((b | 0) % cols.length + cols.length) % cols.length];
    } else {
      const n = _noise(g, u * f, v * f) * 0.65 + _noise(g, u * f * 2 + 7, v * f * 2) * 0.35;
      if (L.kind === 'cracks') col = Math.abs(n - 0.5) < 0.035 ? cols[2] : Math.abs(n - 0.5) < 0.07 ? cols[1] : cols[0];
      else col = n > 0.52 ? cols[1] : cols[0];
      if (L.eye) {   // Cyclope : un seul grand cratère, l'œil
        const dl = Math.atan2(Math.sin(lon), Math.cos(lon)), dd = Math.hypot(dl, lat - 0.15);
        if (dd < 0.5) col = dd > 0.42 ? [214, 222, 238] : [70, 76, 92];
      }
    }
    const lit = Math.max(0, -0.55 * nx - 0.45 * ny + 0.7 * nz) / 1.0;
    const steps = L.kind === 'cracks' ? 3 : 4, k = Math.min(steps, Math.floor(lit * steps + BAYER[(y & 1) * 2 + (x & 1)]));
    const sh = L.kind === 'cracks' && col !== cols[0] ? 1 : 0.2 + 0.8 * k / steps;
    const i = (y * GN + x) * 4;
    px[i] = col[0] * sh; px[i + 1] = col[1] * sh; px[i + 2] = col[2] * sh; px[i + 3] = 255;
  }
  _bufCx.putImageData(_img, 0, 0);
  c.clearRect(0, 0, GN, GN);
  const halo = c.createRadialGradient(C, C, R * 0.8, C, C, R * 1.5);
  halo.addColorStop(0, (L.atm || '#FF9944') + '55'); halo.addColorStop(1, (L.atm || '#FF9944') + '00');
  c.fillStyle = halo; c.fillRect(0, 0, GN, GN);
  const ring = (from, to) => {
    if (L.kind === 'hole') {
      c.lineWidth = 4; c.strokeStyle = '#B85A1A'; c.beginPath(); c.ellipse(C, C, R * 1.9, R * 0.5, 0.35, from, to); c.stroke();
      c.lineWidth = 1.5; c.strokeStyle = '#FFB366'; c.beginPath(); c.ellipse(C, C, R * 1.6, R * 0.4, 0.35, from, to); c.stroke();
      for (let i = 0; i < 9; i++) {   // grumeaux du disque d'accrétion, emportés par la rotation
        const a = i * 0.7 + _clock * (0.8 + i * 0.07), sa = Math.sin(a);
        if ((sa >= 0) !== (from === 0)) continue;
        const ex = Math.cos(a) * R * 1.75, ey = sa * R * 0.45;
        c.fillStyle = i % 3 ? '#FFD27A' : '#FFFFFF';
        c.fillRect(Math.round(C + ex * Math.cos(0.35) - ey * Math.sin(0.35)), Math.round(C + ex * Math.sin(0.35) + ey * Math.cos(0.35)), 1, 1);
      }
    } else if (L.ring) {
      c.lineWidth = 3; c.strokeStyle = L.ring + 'AA'; c.beginPath(); c.ellipse(C, C, R * 1.85, R * 0.5, -0.35, from, to); c.stroke();
      c.lineWidth = 1; c.strokeStyle = L.ring; c.beginPath(); c.ellipse(C, C, R * 1.5, R * 0.4, -0.35, from, to); c.stroke();
    }
  };
  ring(Math.PI, Math.PI * 2);
  c.drawImage(_buf, 0, 0);
  if (L.kind === 'hole') { c.strokeStyle = '#FFB366'; c.lineWidth = 1; c.beginPath(); c.arc(C, C, R + 0.5, 0, Math.PI * 2); c.stroke(); }
  ring(0, Math.PI);
}

function _fitCanvas() {
  const w = _cv.clientWidth || 480, dpr = Math.min(2, devicePixelRatio || 1);
  _cv.width = _cv.height = Math.round(w * dpr);
  _cx.setTransform(_cv.width / 520, 0, 0, _cv.height / 520, 0, 0);
}

function _select(id) { if (id && id !== _sel) { _endTune(); _sel = id; playValidateClick(); _render(); } }

function _act(a) {
  if (a === 'tune') _startTune(_sel);
  else if (a === 'lock') { if (_tune) _lock(); }
  else if (a === 'cancel') _endTune();
  else if (a === 'collect') { if (!_collect()) return; playConfirmClick(); }
  _render();
}

// Clavier capturé tant que l'écran est ouvert, comme le mécano : E, Entrée et Tab ont d'autres rôles en jeu.
function _onKey(e) {
  if (!isObservatoryOpen()) return;
  const k = e.code;
  if (_tune && k !== 'KeyE' && k !== 'Tab') {
    if (k === 'ArrowLeft' || k === 'ArrowRight') _nudge((k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 2 : 15));
    else if ((k === 'ArrowUp' || k === 'ArrowDown') && !e.repeat) _tune.act ^= 1;
    else if (k === 'Enter' && !e.repeat) _act('lock');
    else if (k === 'Escape') _act('cancel');
    else return;
  } else if ((k === 'KeyE' && !e.repeat) || k === 'Tab' || k === 'Escape') closeObservatory();
  else if (k === 'Enter' && !e.repeat) _act(getObservatory()?.pile ? 'collect' : 'tune');
  else if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') {
    const ids = SOURCES.filter(_visible).map(s => s.id), step = k === 'ArrowUp' || k === 'ArrowLeft' ? -1 : 1;
    _select(ids[(ids.indexOf(_sel) + step + ids.length) % ids.length]);
  } else return;
  e.preventDefault();
  e.stopImmediatePropagation();
}

function _build() {
  _injectStyle();
  _el = document.createElement('div');
  _el.id = 'obs-screen';
  _el.innerHTML = `<canvas class="ob-sky"></canvas><div class="ob">
    <div class="ob-title">${T.title}</div><div class="ob-sub">${T.sub}</div>
    <div class="ob-body"><div class="ob-left"><canvas class="ob-map" width="520" height="520"></canvas><div class="ob-tune" style="display:none"></div></div>
      <div class="ob-side"><div class="ob-list"></div>
        <div class="ob-card ob-astre"><canvas class="ob-globe" width="${GN}" height="${GN}"></canvas><div class="ob-info"></div></div>
        <div class="ob-state"></div></div></div>
    <div class="ob-foot"><button class="ob-back" data-act="back">${T.back}</button><span class="ob-help"></span></div></div>`;
  document.body.appendChild(_el);
  _cv = _el.querySelector('.ob-map');
  _cx = _cv.getContext('2d');
  _sky = _el.querySelector('.ob-sky');
  _globe = _el.querySelector('.ob-globe').getContext('2d');
  _el.addEventListener('click', e => {
    const src = e.target.closest('[data-src]'), act = e.target.closest('[data-act]');
    if (src) return _select(src.dataset.src);
    if (act?.dataset.act === 'back') { closeObservatory(); _onBack?.(); return; }
    if (act) return _act(act.dataset.act);
    if (e.target === _cv) {
      const b = _cv.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 520, y = (e.clientY - b.top) / b.height * 520;
      let best = null, bd = 30;
      for (const [id, p] of Object.entries(_pos)) { const d = Math.hypot(p.x - x, p.y - y) - p.r; if (d < bd) { bd = d; best = id; } }
      _select(best);
    }
  });
  // Molettes : glisser verticalement (Maj : réglage fin) ou la molette de la souris.
  _el.addEventListener('pointerdown', e => {
    const k = e.target.closest('[data-knob]');
    if (!k || !_tune) return;
    _tune.act = +k.dataset.knob;
    _drag = { y: e.clientY };
    k.setPointerCapture(e.pointerId);
  });
  _el.addEventListener('pointermove', e => {
    if (!_drag || !_tune) return;
    _nudge((_drag.y - e.clientY) * (e.shiftKey ? 1 : 6));
    _drag.y = e.clientY;
  });
  _el.addEventListener('pointerup', () => { _drag = null; });
  _el.addEventListener('wheel', e => {
    const k = e.target.closest('[data-knob]');
    if (!k || !_tune) return;
    e.preventDefault();
    _tune.act = +k.dataset.knob;
    _nudge(-Math.sign(e.deltaY) * (e.shiftKey ? 2 : 12));
  }, { passive: false });
  _el.addEventListener('mouseover', e => {
    const h = e.target.closest('.ob-src, .ob-btn:not(:disabled), .ob-back');
    if (h && h !== _lastHover) playHoverClick();
    _lastHover = h;
  });
  window.addEventListener('keydown', _onKey, true);
  window.addEventListener('resize', () => { if (isObservatoryOpen()) { _fitCanvas(); _fitSky(); } });
}

export function isObservatoryUnlocked() { return hasMetMecano(); }
export function isObservatoryOpen() { return _el?.style.display === 'block'; }

// onBack : rouvre le menu de l'antenne (« retour »), comme l'écran de transmission.
export function openObservatory(onBack) {
  if (!isObservatoryUnlocked()) return;
  if (!_el) _build();
  _onBack = onBack;
  const aim = getObservatory()?.aim;
  if (aim) _sel = aim;
  _el.style.display = 'block';
  setShopOpen(true);
  setWatchActive(false);
  _fitCanvas();
  _fitSky();
  _render();
  _drawSky();
  _draw();
}

export function closeObservatory() {
  if (!_el) return;
  _endTune();
  _el.style.display = 'none';
  setShopOpen(false);
}
