import * as THREE from 'three';
import { rr, isFreeSpot, scene, occupiedPositions } from '../world.js';
import { npcs, openDialogueRaw, closeDialogue, setDanceMode, danceMode } from '../npc.js';
import { audioManager } from '../audio/AudioManager.js';
import { cueManager } from '../audio/CueManager.js';
import { addDataFlat, getTransmissionCount, showFlash, getDanceRecord, setDanceRecord } from '../idle.js';
import { setDanceControls, getPlayer, snapCamera } from '../player.js';
import { triggerMonologue } from '../monologue.js';
import { playSfx } from '../audio/sfx.js';
import { beatSin, beatImpulse } from '../beat.js';
import { ambLight } from '../sky.js';
import { DANCE, MONOLOGUES } from '../dialogues.js';
import { track as DANCE_1 } from '../audio/cues/forest-dance-1.js';
import { track as DANCE_2 } from '../audio/cues/forest-dance-2.js';
import { track as FOREST_TRACK } from '../audio/cues/forest.js';

// Le Danseur (forêt) — danse en rythme avec le corps du personnage. Parler →
// choisir une version du morceau → il remplace la musique du niveau, danceMode
// s'allume, et chaque temps de la partition demande un pas : saut ou dash
// (player.js/setDanceControls). Indicateurs : une timeline fine en bas de
// l'écran — les pas défilent vers un repère, la distance est proportionnelle au
// temps, donc des pas serrés se VOIENT rapprochés (les anneaux concentriques
// essayés avant ne montraient pas le tempo) — et le pas immédiat en picto
// au-dessus du personnage. Un éclat au sol confirme un pas réussi.
// Partition générée depuis la grille de beats, en phrases de 4 mesures A A B A
// (des séquences qui reviennent), graine fixe par version : même partition à
// chaque partie, records comparables. Toujours disponible.
// Figures libres : sur un pas marqué ★, une fois le pas réussi, le joueur peut
// enchaîner des directions avant le pas suivant — chaque suite reconnue est une
// figure (nom, son, anneau animé autour du personnage, bonus de score).

const VERSIONS = [DANCE_1, DANCE_2];

const W_PERFECT = 0.05;  // s d'écart au temps entendu
const W_GOOD    = 0.11;
const APPROACH  = 1.0;   // s avant son temps où le pas apparaît en picto au-dessus du joueur
const TL_W = 560, TL_H = 64, TL_HIT = 80; // timeline (px css) : repère de frappe à 80 px du bord gauche
const TL_PX_PER_S = 190;  // ~2,5 s visibles devant le repère ; à 120 BPM, un temps = 95 px
const SPRING    = 3;     // rappel vers le point de danse — sans lui, les dashs enchaînés font dériver
const DATA_PER_NOTE = 15;   // ~1 500-2 500 data par morceau d'une minute, ≈ le rendement d'une course
const RATE_PER_TX   = 0.35; // même indexation que le runner : progression, jamais fortune

// Pas : 0 saut, 1 dash. Gauche/droite retirés (2026-10-10) : quatre pas, c'était
// beaucoup trop dur.
const MOVE_KEYS  = [['Space'], ['ShiftLeft', 'ShiftRight']];
const MOVE_COLOR = ['#FFD84A', '#7CFF6B'];
const DASH_ODDS  = [0, 0.35, 0.5, 0.5]; // part de dash par niveau — le niveau 0 n'est que des sauts

// Rythmes d'une mesure (en temps, 0..3.5) par niveau de difficulté.
const RHYTHMS = [
  [[0, 2], [0, 2, 3], [0, 1, 2]],
  [[0, 1, 2], [0, 1, 2, 3], [0, 2, 3]],
  [[0, 1, 2, 3], [0, 1, 1.5, 2, 3], [0, 1, 2, 3]],
  [[0, 1, 1.5, 2, 3], [0, 0.5, 1, 2, 3], [0, 1, 2, 2.5, 3, 3.5]],
];

// ── FIGURES ───────────────────────────────────────────────────────────────────
// starter : pas qui ouvre la figure (0 saut, 1 dash). Noms dans DANCE.figures
// (dialogues.js). sfx : PLACEHOLDERS pris dans public/audio/sfx, à remplacer
// par les vrais sons des figures. anim : mouvement de l'anneau (_updateFigFx).
const FIGURES = [
  { id: 'vrille',       starter: 0, seq: ['left', 'right'],                  sfx: 'spore1',       anim: 'spin'  },
  { id: 'plongeon',     starter: 0, seq: ['down'],                           sfx: 'run-ramp',     anim: 'drop'  },
  { id: 'fusee',        starter: 0, seq: ['up', 'up'],                       sfx: 'run-boost',    anim: 'rise'  },
  { id: 'moulin',       starter: 0, seq: ['left', 'down', 'right'],          sfx: 'sonar-ping-2', anim: 'roll'  },
  { id: 'doubleVrille', starter: 0, seq: ['left', 'right', 'left', 'right'], sfx: 'spore3',       anim: 'spin2' },
  { id: 'glissade',     starter: 1, seq: ['left', 'right'],                  sfx: 'spore2',       anim: 'spin'  },
  { id: 'comete',       starter: 1, seq: ['up', 'down'],                     sfx: 'sonar-ping-3', anim: 'roll'  },
];
// La marche est coupée pendant la danse (setDanceControls) : les directions sont libres
const DIR_KEYS  = { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'] };
const DIR_ARROW = { left: '←', right: '→', up: '↑', down: '↓' };
const STAR_ODDS    = [0, 0.3, 0.35, 0.35]; // chance qu'un pas porte une étoile, par niveau (0 = jamais)
const STAR_SPACING = 6;                      // temps minimum entre deux étoiles
const FIG_WINDOW = 1.5;  // temps max pour entrer la figure (un saut dure ~0,73 s ≈ 1,5 temps à 120 BPM)
const FIG_POINTS = 250;  // par direction, × multiplicateur ; moitié si c'est la même figure que la précédente
const DATA_PER_FIG_INPUT = 20;

// ── FIÈVRE ────────────────────────────────────────────────────────────────────
// Jauge remplie par les PARFAIT et (plus vite) par les figures ; un RATÉ la vide
// de moitié. Pleine → fièvre : score ×2 et la forêt s'emballe (couleurs qui
// tournent sur le temps, brouillard qui pulse — applyDanceAtmosphere), jusqu'au
// premier RATÉ. sfx : PLACEHOLDERS pris dans public/audio/sfx.
const FEVER_PERFECT = 1 / 16;
const FEVER_FIGURE  = 3 / 16;
const FEVER_SFX_ON  = 'obs-upgrade-max';
const FEVER_SFX_OFF = 'obs-refus';

const _BTN       = `background:rgba(255,255,255,.05);color:rgba(255,248,235,.85);border:1px solid rgba(255,255,255,.18);padding:9px 20px;cursor:pointer;font:200 17px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em;border-radius:1px;transition:background .2s`;
const _BTN_GHOST = `background:none;border:none;color:rgba(255,255,255,.3);padding:6px 16px;cursor:pointer;font:200 14px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em`;
const _sub = t => `<div style="font:200 15px/1.8 'Helvetica Neue',sans-serif;color:rgba(255,255,255,.65);letter-spacing:.04em;margin-bottom:10px;max-width:420px;">${t}</div>`;

const wait = ms => new Promise(r => setTimeout(r, ms));

let _gen       = 0;    // incrémenté au dispose : toute suite async d'une ancienne visite s'arrête
let _starting  = false;
let _active    = false;
export function isDanceActive() { return _active; } // cinematics/ : pas de cinématique en pleine danse
let _version   = 0;
let _interval  = 0.5;
let _firstBeat = 0;
let _duration  = 0;
let _notes     = [];   // { t, move, hit: null | 'perfect' | 'good' | 'miss' }
let _next      = 0;    // 1re note pas encore jugée (les notes sont triées par t)
let _score = 0, _combo = 0, _bestCombo = 0, _accum = 0;
let _padWas    = [false, false];
let _anchor    = null; // point de danse du joueur
let _heightFn  = null;
let _dancer    = null;
let _hud = null, _comboEl = null, _judgeEl = null, _barEl = null, _scoreEl = null;
let _judgeT    = 0;
let _tlCanvas = null, _tlCtx = null;
let _fig = null;        // figure en cours de saisie : { starter, end, inputs[] }
let _lastFig = null, _figInputs = 0;
let _figEl = null, _figT = 0;
let _figAnim = null;    // { anim, age }
let _padDirWas = {};
let _fever = 0, _inFever = false;
let _feverK = 0;        // 0 → 1, fondu des effets de fièvre (continue après la fin de partie)
let _feverEl = null, _feverFillEl = null;
const _feverColor = new THREE.Color();
const _DISCO_EMISSIVE = new THREE.Color(0x6655AA);

// Indicateurs 3D, créés avec le Danseur
let _fx = null; // { textures[2], ringGeo, bursts[], pictoNow }

// ── PARTITION ─────────────────────────────────────────────────────────────────
function _rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function _makeBar(rand, level) {
  const rhythms = RHYTHMS[level];
  const rhythm  = rhythms[Math.floor(rand() * rhythms.length)];
  return rhythm.map(beat => ({ beat, move: rand() < DASH_ODDS[level] ? 1 : 0 }));
}

function _buildChart(track, seed) {
  const rand   = _rng(seed);
  const levels = track.danceLevels ?? [[1, 0], [3, 1], [8, 2]];
  const levelAt = bar => { let lv = -1; for (const [b, l] of levels) if (bar >= b) lv = l; return lv; };
  const nBars  = Math.floor((_duration - _firstBeat) / (_interval * 4));
  const notes  = [];
  let phrase = null, phraseLevel = null;
  for (let bar = 0; bar < nBars - 1; bar++) { // dernière mesure laissée libre
    const lv = levelAt(bar);
    if (lv < 0) continue;
    if (bar % 4 === 0 || lv !== phraseLevel) { phrase = [_makeBar(rand, lv), _makeBar(rand, lv)]; phraseLevel = lv; }
    for (const n of (bar % 4 === 2 ? phrase[1] : phrase[0])) {
      notes.push({ t: _firstBeat + (bar * 4 + n.beat) * _interval, move: n.move, hit: null });
    }
  }
  // Étoiles : environ une toutes les 2 mesures dès le niveau 1. Une étoile fait
  // le vide derrière elle (pas retirés sur FIG_WINDOW) — aux niveaux denses il
  // n'y avait sinon presque jamais 1,5 temps libre après un pas.
  const room = FIG_WINDOW * _interval;
  let lastStar = -Infinity;
  for (let i = 0; i < notes.length; i++) {
    const n  = notes[i];
    const lv = levelAt(Math.floor((n.t - _firstBeat) / (_interval * 4)));
    if (n.t - lastStar < STAR_SPACING * _interval || rand() >= STAR_ODDS[lv]) continue;
    n.star = true;
    lastStar = n.t;
    while (notes[i + 1] && notes[i + 1].t - n.t < room) notes.splice(i + 1, 1);
  }
  return notes;
}

function _grid(b) {
  if (!b || b.length !== 4 || !(b[1] > b[0] && b[2] > b[1] && b[3] > b[2])) return null;
  return { interval: (b[3] - b[0]) / 3, first: b[0] };
}

function _heardTime() { return audioManager.getCurrentTime() - audioManager.getOutputLatency(); }
function _mult()      { return Math.min(4, 1 + Math.floor(_combo / 10)); }

// ── JUGEMENT ──────────────────────────────────────────────────────────────────
function _press(move, t) {
  let best = null, bestI = -1;
  for (let i = _next; i < _notes.length && _notes[i].t < t + W_GOOD; i++) {
    const n = _notes[i];
    if (n.hit || Math.abs(n.t - t) > W_GOOD) continue;
    if (!best || Math.abs(n.t - t) < Math.abs(best.t - t)) { best = n; bestI = i; }
  }
  if (!best) return; // aucun pas attendu à ce moment : appui libre, pas de pénalité
  // Mauvais pas sur un temps attendu : la note est ratée — sinon presser les
  // quatre touches à chaque temps suffirait
  if (best.move !== move) { best.hit = 'miss'; _miss(); return; }
  const perfect = Math.abs(best.t - t) <= W_PERFECT;
  best.hit = perfect ? 'perfect' : 'good';
  _combo++;
  _bestCombo = Math.max(_bestCombo, _combo);
  _accum += perfect ? 1 : 0.5;
  _score += (perfect ? 300 : 100) * _mult() * (_inFever ? 2 : 1);
  if (perfect) _feverAdd(FEVER_PERFECT);
  _judge(perfect ? DANCE.perfect : DANCE.good, perfect ? '#FFDC50' : '#A0FFDC');
  _burst(perfect ? '#FFDC50' : MOVE_COLOR[move]);
  if (best.star) {
    const nextT = _notes[bestI + 1]?.t ?? Infinity;
    _fig = { starter: move, end: Math.min(best.t + FIG_WINDOW * _interval, nextT - W_GOOD), inputs: [] };
  }
}

function _miss() {
  _combo = 0;
  _judge(DANCE.miss, '#FF7890');
  if (_inFever) _endFever();
  else _fever *= 0.5;
}

function _feverAdd(x) {
  if (_inFever) return;
  _fever = Math.min(1, _fever + x);
  if (_fever >= 1) {
    _inFever = true;
    playSfx(FEVER_SFX_ON, 0.7);
    _showFig(DANCE.feverOn, '#FF66CC');
  }
}

function _endFever() {
  _inFever = false;
  _fever = 0;
  playSfx(FEVER_SFX_OFF, 0.5);
  _showFig(DANCE.feverOff, 'rgba(255,255,255,.45)');
}

// ── FIGURES : saisie et réussite ──────────────────────────────────────────────
function _figInput(dir) {
  if (!_fig) return;
  _fig.inputs.push(dir);
  const n = _fig.inputs.length;
  const candidates = FIGURES.filter(f => f.starter === _fig.starter && f.seq.length >= n
    && f.seq.slice(0, n).every((d, i) => d === _fig.inputs[i]));
  _showFig(_fig.inputs.map(d => DIR_ARROW[d]).join(' '), 'rgba(255,255,255,.85)');
  if (!candidates.length) { _fig = null; _showFig(DANCE.figureFail, 'rgba(255,255,255,.35)'); return; }
  // Réussie dès qu'aucune figure plus longue ne commence pareil (Vrille attend
  // la fin de la fenêtre au cas où le joueur part en Double vrille)
  const exact = candidates.find(f => f.seq.length === n);
  if (exact && candidates.length === 1) _landFigure(exact);
}

function _closeFigureWindow() {
  const exact = FIGURES.find(f => f.starter === _fig.starter && f.seq.length === _fig.inputs.length
    && f.seq.every((d, i) => d === _fig.inputs[i]));
  if (exact) _landFigure(exact);
  else { _fig = null; if (_figT > 0) _showFig(DANCE.figureFail, 'rgba(255,255,255,.35)'); }
}

function _landFigure(f) {
  _fig = null;
  const pts = Math.round(FIG_POINTS * f.seq.length * _mult() * (f === _lastFig ? 0.5 : 1) * (_inFever ? 2 : 1));
  _lastFig = f;
  _score += pts;
  _figInputs += f.seq.length;
  _showFig(`${DANCE.figures[f.id]}  +${pts}`, '#FFDC50');
  playSfx(f.sfx, 0.6);
  _figAnim = { anim: f.anim, age: 0 };
  _burst('#FFDC50');
  _feverAdd(FEVER_FIGURE);
}

function _showFig(text, color) {
  if (!_figEl) return;
  _figEl.textContent = text;
  _figEl.style.color = color;
  _figT = 1.2;
}

function _onKey(e) {
  if (!_active || e.repeat) return;
  const dir = Object.keys(DIR_KEYS).find(d => DIR_KEYS[d].includes(e.code));
  if (dir) { _figInput(dir); return; }
  const move = MOVE_KEYS.findIndex(codes => codes.includes(e.code));
  if (move < 0) return;
  // Instant réel de l'appui (e.timeStamp), pas celui de la frame qui le traite
  _press(move, _heardTime() - (performance.now() - e.timeStamp) / 1000);
}
window.addEventListener('keydown', _onKey);

// ── HUD (score, combo, jugement — en haut, discret) ───────────────────────────
function _injectHud() {
  if (_hud) return;
  _hud = document.createElement('div');
  _hud.style.cssText = `position:fixed;top:12%;left:50%;transform:translateX(-50%);text-align:center;pointer-events:none;z-index:9050;font-family:'Courier New',monospace;`;
  _scoreEl = document.createElement('div');
  _scoreEl.style.cssText = `font-size:12px;letter-spacing:.12em;color:rgba(255,255,255,.6);`;
  _comboEl = document.createElement('div');
  _comboEl.style.cssText = `font-size:30px;letter-spacing:.08em;color:rgba(255,120,200,.95);text-shadow:0 0 14px rgba(255,60,170,.6);height:36px;`;
  _judgeEl = document.createElement('div');
  _judgeEl.style.cssText = `font-size:14px;letter-spacing:.2em;height:18px;opacity:0;`;
  const track = document.createElement('div');
  track.style.cssText = `width:160px;height:2px;margin:8px auto 0;background:rgba(255,255,255,.15);`;
  _barEl = document.createElement('div');
  _barEl.style.cssText = `height:100%;width:0;background:rgba(255,120,200,.8);`;
  track.appendChild(_barEl);
  _figEl = document.createElement('div');
  _figEl.style.cssText = `font-size:17px;letter-spacing:.16em;height:22px;margin-top:6px;opacity:0;text-shadow:0 0 12px rgba(255,200,80,.5);`;
  _feverEl = document.createElement('div');
  _feverEl.style.cssText = `width:160px;height:4px;margin:6px auto 0;background:rgba(255,255,255,.12);border-radius:2px;overflow:hidden;`;
  _feverFillEl = document.createElement('div');
  _feverFillEl.style.cssText = `height:100%;width:0;background:linear-gradient(90deg,#FF4FA3,#FFDC50);`;
  _feverEl.appendChild(_feverFillEl);
  _hud.append(_scoreEl, _comboEl, _judgeEl, track, _feverEl, _figEl);
  document.body.appendChild(_hud);

  _tlCanvas = document.createElement('canvas');
  const dpr = window.devicePixelRatio || 1;
  _tlCanvas.width = TL_W * dpr; _tlCanvas.height = TL_H * dpr;
  _tlCanvas.style.cssText = `position:fixed;left:50%;bottom:9%;transform:translateX(-50%);width:${TL_W}px;max-width:92vw;height:${TL_H}px;pointer-events:none;z-index:9050;`;
  _tlCtx = _tlCanvas.getContext('2d');
  _tlCtx.scale(dpr, dpr);
  document.body.appendChild(_tlCanvas);
}

function _removeHud() {
  if (_hud) _hud.remove();
  if (_tlCanvas) _tlCanvas.remove();
  _hud = _comboEl = _judgeEl = _barEl = _scoreEl = _tlCanvas = _tlCtx = _figEl = _feverEl = _feverFillEl = null;
}

function _judge(text, color) {
  if (!_judgeEl) return;
  _judgeEl.textContent = text;
  _judgeEl.style.color = color;
  _judgeT = 0.5;
}

// ── INDICATEURS 3D ────────────────────────────────────────────────────────────
function _pictoTexture(move) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(10,0,20,.55)';
  ctx.beginPath(); ctx.arc(64, 64, 58, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = MOVE_COLOR[move]; ctx.lineWidth = 5; ctx.stroke();
  ctx.fillStyle = MOVE_COLOR[move];
  ctx.beginPath();
  const pts = move === 1
    ? [[72, 20], [38, 70], [60, 70], [52, 108], [90, 54], [67, 54], [80, 20]]  // éclair = dash
    : [[64, 24], [98, 60], [77, 60], [77, 102], [51, 102], [51, 60], [30, 60]]; // flèche = saut
  pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath(); ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Toujours visibles par-dessus l'herbe et le décor : depthTest coupé, rendus en dernier
const _overlay = mat => Object.assign(mat, { transparent: true, depthTest: false, depthWrite: false, fog: false });

function _buildFx() {
  const ringGeo = new THREE.RingGeometry(0.9, 1.0, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const textures = [0, 1].map(_pictoTexture);
  const pictoNow = new THREE.Sprite(_overlay(new THREE.SpriteMaterial({ map: textures[0] })));
  pictoNow.renderOrder = 999; pictoNow.visible = false; scene.add(pictoNow);
  const bursts = Array.from({ length: 4 }, () => {
    const b = new THREE.Mesh(ringGeo, _overlay(new THREE.MeshBasicMaterial({ color: 0xFFFFFF, side: THREE.DoubleSide })));
    b.renderOrder = 998; b.visible = false; b.userData.age = 1; scene.add(b);
    return b;
  });
  const figRing = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.07, 8, 48),
    _overlay(new THREE.MeshBasicMaterial({ color: 0xFFDC50 })));
  figRing.renderOrder = 998; figRing.visible = false; scene.add(figRing);
  return { textures, ringGeo, bursts, pictoNow, figRing };
}

function _fxObjects() { return [..._fx.bursts, _fx.pictoNow, _fx.figRing]; }

function _disposeFx() {
  if (!_fx) return;
  for (const o of _fxObjects()) { scene.remove(o); o.material.dispose(); }
  _fx.figRing.geometry.dispose();
  _fx.ringGeo.dispose();
  _fx.textures.forEach(t => t.dispose());
  _fx = null;
}

let _burstIdx = 0;
function _burst(color) {
  const b = _fx.bursts[_burstIdx++ % _fx.bursts.length];
  b.material.color.set(color);
  b.userData.age = 0;
  b.visible = true;
}

function _updateFx(dt, now) {
  const p  = getPlayer().position;
  const gy = _heightFn(p.x, p.z) + 0.06; // au sol même pendant un saut

  let now1 = null;
  for (let i = _next; i < _notes.length; i++) {
    if (_notes[i].t - now > APPROACH) break;
    if (!_notes[i].hit) { now1 = _notes[i]; break; }
  }
  _fx.pictoNow.visible = !!now1;
  if (now1) {
    const k = Math.max(0, (now1.t - now) / APPROACH);
    _fx.pictoNow.material.map = _fx.textures[now1.move];
    _fx.pictoNow.material.opacity = 1 - k * 0.5;
    _fx.pictoNow.scale.setScalar(0.9 + (1 - k) * 0.25);
    _fx.pictoNow.position.set(p.x, p.y + 2.5, p.z);
  }

  // Anneau de figure — le personnage est une sphère, le faire tourner ne se verrait
  // pas : c'est l'anneau qui « fait » la figure autour de lui
  const ring = _fx.figRing;
  ring.visible = !!_figAnim;
  if (_figAnim) {
    const a = (_figAnim.age += dt) / 0.6;
    if (a >= 1) { _figAnim = null; ring.visible = false; }
    else {
      const cy = p.y + 0.9;
      ring.material.opacity = 1 - a * a;
      ring.rotation.set(0, 0, 0);
      ring.scale.setScalar(1);
      switch (_figAnim.anim) {
        case 'spin':  ring.position.set(p.x, cy, p.z); ring.rotation.set(1.1, a * Math.PI * 4, 0); break;
        case 'spin2': ring.position.set(p.x, cy, p.z); ring.rotation.set(1.1, a * Math.PI * 8, 0); break;
        case 'roll':  ring.position.set(p.x, cy, p.z); ring.rotation.set(0, a * Math.PI * 4, 0); break;
        case 'drop':  ring.position.set(p.x, cy + 1.6 - a * 2.4, p.z); ring.rotation.x = Math.PI / 2; ring.scale.setScalar(0.6 + a * 1.4); break;
        case 'rise':  ring.position.set(p.x, cy - 0.8 + a * 3, p.z); ring.rotation.x = Math.PI / 2; ring.scale.setScalar(1.6 - a); break;
      }
    }
  }

  for (const b of _fx.bursts) {
    if (!b.visible) continue;
    b.userData.age += dt;
    const a = b.userData.age / 0.35;
    if (a >= 1) { b.visible = false; continue; }
    b.scale.setScalar(1 + a * 0.9);
    b.material.opacity = 1 - a;
    b.position.set(p.x, gy, p.z);
  }
}

// Timeline : graduation par temps (plus marquée à chaque mesure), pas qui
// défilent de droite à gauche vers le repère. Les pas ratés passent en gris.
function _drawTimeline(now) {
  const ctx = _tlCtx;
  ctx.clearRect(0, 0, TL_W, TL_H);
  ctx.fillStyle = _inFever ? 'rgba(60,0,40,.5)' : 'rgba(10,0,20,.4)';
  ctx.beginPath(); ctx.roundRect(0, 0, TL_W, TL_H, 8); ctx.fill();
  if (_inFever) { ctx.strokeStyle = `rgba(255,220,80,${0.5 + beatImpulse() * 0.5})`; ctx.lineWidth = 2; ctx.stroke(); }
  const xAt = t => TL_HIT + (t - now) * TL_PX_PER_S;
  const mid = TL_H / 2;

  const tMin = now - TL_HIT / TL_PX_PER_S, tMax = now + (TL_W - TL_HIT) / TL_PX_PER_S;
  for (let b = Math.ceil((tMin - _firstBeat) / _interval); _firstBeat + b * _interval < tMax; b++) {
    const x = xAt(_firstBeat + b * _interval), bar = b % 4 === 0;
    ctx.fillStyle = bar ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.14)';
    ctx.fillRect(x - 1, bar ? 8 : 18, 2, bar ? TL_H - 16 : TL_H - 36);
  }

  const pulse = beatImpulse();
  ctx.strokeStyle = `rgba(255,255,255,${0.6 + pulse * 0.4})`;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(TL_HIT, mid, 21 + pulse * 2, 0, Math.PI * 2); ctx.stroke();

  for (let i = Math.max(0, _next - 6); i < _notes.length; i++) {
    const n = _notes[i];
    if (n.t > tMax) break;
    if (n.t < tMin || n.hit === 'perfect' || n.hit === 'good') continue;
    ctx.globalAlpha = n.hit === 'miss' ? 0.25 : 1;
    ctx.drawImage(_fx.textures[n.move].image, xAt(n.t) - 18, mid - 18, 36, 36);
    if (n.star) {
      ctx.fillStyle = '#FFDC50';
      ctx.font = '15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('★', xAt(n.t) + 16, mid - 12);
    }
  }
  ctx.globalAlpha = 1;
  if (_fig) { // fenêtre de figure ouverte : étoile qui pulse dans le cercle de frappe
    ctx.fillStyle = `rgba(255,220,80,${0.5 + pulse * 0.5})`;
    ctx.font = '22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('★', TL_HIT, mid + 8);
  }
}

// ── DÉROULÉ ───────────────────────────────────────────────────────────────────
async function _start(version) {
  if (_active || _starting) return;
  const track = VERSIONS[version];
  const grid  = _grid(track.bpmBeats);
  if (!grid) { showFlash(DANCE.noMusic, false); return; }
  _starting = true;
  const gen = _gen;
  closeDialogue();
  try {
    audioManager.fadeOut(0.5);
    await wait(500);
    if (gen !== _gen) return;
    cueManager.loadTrack(track);
    await audioManager.load(track.file);
    if (gen !== _gen) return;
    await audioManager.play();
    _duration = audioManager.getDuration();
    if (!audioManager.isPlaying() || _duration <= 0) {
      showFlash(DANCE.noMusic, false);
      _restoreMusic(gen);
      return;
    }
    _version   = version;
    _interval  = grid.interval;
    _firstBeat = grid.first;
    _notes     = _buildChart(track, version + 1);
    _next = 0;
    _score = _combo = _bestCombo = _accum = 0;
    _judgeT = 0;
    _fig = _lastFig = _figAnim = null;
    _figInputs = 0;
    _figT = 0;
    _fever = 0;
    _inFever = false;
    _active = true;
    const p = getPlayer().position;
    _anchor = { x: p.x, z: p.z };
    setDanceControls(true);
    if (_dancer) { // face au Danseur : la caméra regarde vers (-sin θ, -cos θ)
      const d = _dancer.g.position;
      snapCamera(Math.atan2(-(d.x - p.x), -(d.z - p.z)));
    }
    setDanceMode(true);
    _injectHud();
  } finally {
    _starting = false;
  }
}

function _end(completed) {
  _active = false;
  setDanceControls(false);
  setDanceMode(false);
  _removeHud();
  if (_fx) for (const o of _fxObjects()) o.visible = false;
  _fig = _figAnim = null;
  _inFever = false;
  _fever = 0;
  if (completed && _notes.length) {
    const acc   = _accum / _notes.length;
    const pct   = Math.round(acc * 100);
    const grade = acc >= 0.95 ? 'S' : acc >= 0.85 ? 'A' : acc >= 0.7 ? 'B' : acc >= 0.5 ? 'C' : 'D';
    const gain  = Math.round((acc * _notes.length * DATA_PER_NOTE + _figInputs * DATA_PER_FIG_INPUT)
                             * (1 + RATE_PER_TX * getTransmissionCount()));
    if (gain > 0) addDataFlat(gain);
    const isRecord = _score > getDanceRecord(_version + 1);
    if (isRecord) setDanceRecord(_version + 1, _score);
    showFlash(isRecord ? DANCE.newRecord(grade, pct) : DANCE.result(grade, pct), isRecord);
    triggerMonologue(MONOLOGUES.dance_end(pct, _bestCombo, gain));
  }
  _restoreMusic(_gen);
}

async function _restoreMusic(gen) {
  audioManager.fadeOut(0.8);
  await wait(800);
  if (gen !== _gen) return; // niveau quitté : loadLevel a déjà repris la main sur l'audio
  cueManager.loadTrack(FOREST_TRACK);
  await audioManager.load(FOREST_TRACK.playlist ?? FOREST_TRACK.file);
  if (gen !== _gen) return;
  await audioManager.play();
  audioManager.fadeIn(2);
}

function _openMenu() {
  if (_active) {
    openDialogueRaw(DANCE.name, `${_sub(DANCE.dancing)}
      <button id="dance-stop" style="${_BTN_GHOST}">${DANCE.btnStop}</button>`, null);
    document.getElementById('dance-stop').addEventListener('click', () => { closeDialogue(); _end(false); });
    return;
  }
  const npc  = npcs.find(n => n.customOpen === _openMenu);
  const line = DANCE.lines[npc.lineIndex++ % DANCE.lines.length];
  const records = DANCE.versions.map((v, i) => DANCE.record(v, getDanceRecord(i + 1))).join('<br>');
  openDialogueRaw(DANCE.name, `
    ${_sub(line)}
    ${_sub(records)}
    ${_sub(DANCE.controls)}
    <div style="display:flex;flex-direction:column;gap:9px;align-items:center;">
      ${DANCE.versions.map((v, i) => `<button id="dance-v${i}" style="${_BTN}">${v}</button>`).join('')}
      <button id="dance-figures" style="${_BTN}">${DANCE.btnFigures}</button>
      <button id="dance-later" style="${_BTN_GHOST}">${DANCE.btnLater}</button>
    </div>
  `, null);
  DANCE.versions.forEach((_, i) => document.getElementById(`dance-v${i}`).addEventListener('click', () => _start(i)));
  document.getElementById('dance-figures').addEventListener('click', _openFigures);
  document.getElementById('dance-later').addEventListener('click', closeDialogue);
}

function _openFigures() {
  const cell = 'font:200 15px/1.6 \'Helvetica Neue\',sans-serif;letter-spacing:.04em;';
  const rows = FIGURES.map(f => `
    <div style="${cell}color:rgba(255,220,80,.9);text-align:right;">${DANCE.figures[f.id]}</div>
    <div style="${cell}color:rgba(255,255,255,.75);">${DANCE.starters[f.starter]} ${f.seq.map(d => DIR_ARROW[d]).join(' ')}</div>`).join('');
  openDialogueRaw(DANCE.name, `
    ${_sub(DANCE.figuresIntro)}
    <div style="display:grid;grid-template-columns:auto auto;gap:2px 18px;justify-content:center;margin-bottom:14px;">${rows}</div>
    <div style="display:flex;justify-content:center;"><button id="dance-back" style="${_BTN_GHOST}">${DANCE.btnBack}</button></div>
  `, null);
  document.getElementById('dance-back').addEventListener('click', _openMenu);
}

// ── MESH ──────────────────────────────────────────────────────────────────────
// Corps fin, tête en boule à facettes. Aucune PointLight (la forêt en a déjà trop) :
// l'éclat vient de l'émissif.
function _buildMesh() {
  const g     = new THREE.Group();
  const suit  = new THREE.MeshPhongMaterial({ color: 0xFF3388, emissive: 0x661133, flatShading: true });
  const skin  = new THREE.MeshPhongMaterial({ color: 0x22DDCC, emissive: 0x0A5550, flatShading: true });
  const disco = new THREE.MeshPhongMaterial({ color: 0xDDDDEE, emissive: 0x6655AA, shininess: 120, flatShading: true });

  for (const sx of [-0.14, 0.14]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 1.1, 6), skin);
    leg.position.set(sx, 0.55, 0);
    g.add(leg);
  }
  const torso = new THREE.Group();
  torso.position.y = 1.1;
  g.add(torso);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.18, 1.0, 7), suit);
  body.position.y = 0.5;
  torso.add(body);
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), disco);
  head.position.y = 1.35;
  torso.add(head);

  // Bras : pivot à l'épaule, mesh décalé vers le bas
  const arms = [-1, 1].map(side => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.34, 0.9, 0);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.8, 6), skin);
    arm.position.y = -0.4;
    pivot.add(arm);
    torso.add(pivot);
    return pivot;
  });

  return { g, torso, head, armL: arms[0], armR: arms[1] };
}

// ── API ───────────────────────────────────────────────────────────────────────
export function makeDancer(heightFn) {
  _heightFn = heightFn;
  let x, z, tries = 0;
  do {
    const a = Math.random() * Math.PI * 2, r = rr(14, 26);
    x = Math.cos(a) * r; z = Math.sin(a) * r;
  } while (!isFreeSpot(x, z, 5) && ++tries < 60);
  occupiedPositions.push({ x, z });

  _dancer = _buildMesh();
  _dancer.g.position.set(x, heightFn(x, z), z);
  scene.add(_dancer.g);
  _fx = _buildFx();

  const npc = {
    mesh: _dancer.g, name: DANCE.name,
    lines: [], lineIndex: 0,
    type: 'immobile', visible: true,
    gameModule: null, raceState: null, pacteState: null,
    customOpen: _openMenu,
  };
  npcs.push(npc);

  return {
    dispose() {
      _gen++;
      if (_active) { _active = false; setDanceControls(false); setDanceMode(false); }
      _inFever = false; _fever = 0; _feverK = 0;
      _removeHud();
      _disposeFx();
      _dancer.g.traverse(c => {
        if (!c.isMesh) return;
        c.geometry.dispose();
        c.material.dispose();
      });
      scene.remove(_dancer.g);
      _dancer = null;
      const i = npcs.indexOf(npc);
      if (i >= 0) npcs.splice(i, 1);
    },
  };
}

export function updateDance(dt) {
  if (_dancer) {
    // Danse seul sur la musique de la forêt, se lâche pendant la partie
    const amp = (danceMode ? 1 : 0.45) + _feverK * 0.7;
    const s = beatSin(), k = beatImpulse();
    _dancer.torso.position.y  = 1.1 + k * 0.12 * amp;
    _dancer.torso.rotation.z  = s * 0.12 * amp;
    _dancer.head.rotation.y  += dt * (0.6 + amp * 1.4);
    _dancer.armL.rotation.z   = -0.4 - (0.5 + s * 0.9) * amp;
    _dancer.armR.rotation.z   =  0.4 + (0.5 - s * 0.9) * amp;
  }
  if (!_active) return;

  if (audioManager.getCurrentTime() >= _duration) { _end(true); return; }
  const now = _heardTime();

  // Manette : lue à la frame, pas d'horodatage d'événement côté manette
  const pad = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected);
  if (pad) {
    const down = [!!pad.buttons[0]?.pressed, !!(pad.buttons[2]?.pressed || pad.buttons[4]?.pressed)];
    for (let m = 0; m < 2; m++) {
      if (down[m] && !_padWas[m]) _press(m, now);
      _padWas[m] = down[m];
    }
    const lx = pad.axes[0] ?? 0, ly = pad.axes[1] ?? 0;
    const dirs = {
      left:  !!pad.buttons[14]?.pressed || lx < -0.5, right: !!pad.buttons[15]?.pressed || lx > 0.5,
      up:    !!pad.buttons[12]?.pressed || ly < -0.5, down:  !!pad.buttons[13]?.pressed || ly > 0.5,
    };
    for (const d in dirs) {
      if (dirs[d] && !_padDirWas[d]) _figInput(d);
      _padDirWas[d] = dirs[d];
    }
  }
  if (_fig && now > _fig.end) _closeFigureWindow();

  // Pas passés sans réponse
  while (_next < _notes.length && (_notes[_next].hit || _notes[_next].t < now - W_GOOD)) {
    if (!_notes[_next].hit) {
      _notes[_next].hit = 'miss';
      _miss();
    }
    _next++;
  }

  const p = getPlayer().position;
  const pull = Math.min(1, dt * SPRING);
  p.x += (_anchor.x - p.x) * pull;
  p.z += (_anchor.z - p.z) * pull;

  _updateFx(dt, now);
  _drawTimeline(now);
  _scoreEl.textContent = `${_score}   ×${_mult()}`;
  _comboEl.textContent = _combo > 1 ? `${_combo}` : '';
  _comboEl.style.transform = `scale(${1 + beatImpulse() * 0.12})`;
  _barEl.style.width = `${Math.min(100, (audioManager.getCurrentTime() / _duration) * 100).toFixed(1)}%`;
  if (_judgeT > 0) {
    _judgeT -= dt;
    _judgeEl.style.opacity = Math.max(0, _judgeT / 0.5).toFixed(2);
  }
  _feverFillEl.style.width = `${(_inFever ? 100 : _fever * 100).toFixed(1)}%`;
  _feverEl.style.boxShadow = _inFever ? `0 0 ${8 + beatImpulse() * 10}px rgba(255,200,80,.8)` : 'none';
  if (_figT > 0) {
    _figT -= dt;
    _figEl.style.opacity = Math.min(1, Math.max(0, _figT / 0.4)).toFixed(2);
  }
}

// Effets de fièvre sur la scène — appelé par main.js APRÈS updateDayNight(), qui
// réécrit la couleur du brouillard et la lumière ambiante à chaque frame.
export function applyDanceAtmosphere(dt) {
  _feverK = _inFever ? Math.min(1, _feverK + dt * 2) : Math.max(0, _feverK - dt * 1.2);
  if (_dancer && _feverK === 0) _dancer.head.material.emissive.copy(_DISCO_EMISSIVE);
  if (_feverK === 0) return;
  // Teinte qui fait le tour du cercle chromatique, un cran à chaque temps
  const hue = ((performance.now() / 1000) * 0.15 + beatImpulse() * 0.08) % 1;
  _feverColor.setHSL(hue, 0.85, 0.55);
  scene.fog.color.lerp(_feverColor, 0.55 * _feverK);
  scene.fog.far  += (95 + beatSin() * 30 - scene.fog.far) * _feverK;
  scene.fog.near += (22 + beatImpulse() * 12 - scene.fog.near) * _feverK;
  ambLight.color.lerp(_feverColor, 0.5 * _feverK);
  ambLight.intensity += beatImpulse() * 0.5 * _feverK;
  if (_dancer) _dancer.head.material.emissive.copy(_DISCO_EMISSIVE).lerp(_feverColor, _feverK);
}
