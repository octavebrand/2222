import * as THREE from 'three';
import { rand, rr, isFreeSpot, scene, occupiedPositions } from '../world.js';
import { npcs, openDialogueRaw, closeDialogue, setDanceMode, danceMode } from '../npc.js';
import { audioManager } from '../audio/AudioManager.js';
import { cueManager } from '../audio/CueManager.js';
import { addDataFlat, showFlash, getDanceRecord, setDanceRecord } from '../idle.js';
import { setDanceControls, getPlayer, snapCamera } from '../player.js';
import { triggerMonologue } from '../monologue.js';
import { playSfx } from '../audio/sfx.js';
import { beatSin, beatImpulse } from '../beat.js';
import { ambLight } from '../sky.js';
import { DANCE, MONOLOGUES } from '../dialogues.js';
import { makeWorldHint } from '../worldHint.js';
import { keyLabels } from '../tutorial.js';
import { track as DANCE_1 } from '../audio/cues/forest-dance-1.js';
import { track as DANCE_2 } from '../audio/cues/forest-dance-2.js';
import { playLevelMusic } from '../levelManager.js';
import { LV } from '../levelIds.js';

// Le Danseur (forêt) — danse en rythme avec le corps du personnage. Parler →
// choisir une version du morceau → il remplace la musique du niveau, danceMode
// s'allume, et chaque temps de la partition demande un pas : saut, dash ou
// ping sonar (player.js/setDanceControls ; le ping n'est qu'un effet visuel et
// sonore, le vrai sonar est coupé pendant la danse — main.js). Indicateurs : une timeline fine en bas de
// l'écran — les pas défilent vers un repère, la distance est proportionnelle au
// temps, donc des pas serrés se VOIENT rapprochés (les anneaux concentriques
// essayés avant ne montraient pas le tempo) — et le pas immédiat en picto
// au-dessus du personnage. Un éclat au sol confirme un pas réussi.
// Partition générée depuis la grille de beats, en phrases de 4 mesures A A B A
// (des séquences qui reviennent), graine fixe par version : même partition à
// chaque partie, records comparables. Toujours disponible.
// Des figures libres (combos de flèches sur des pas ★) ont été essayées puis
// retirées le 2026-10-21 : ça rendait le mini-jeu moins casual.

const VERSIONS = [DANCE_1, DANCE_2];

const W_PERFECT = 0.05;  // s d'écart au temps entendu
const W_GOOD    = 0.11;
const APPROACH  = 1.0;   // s avant son temps où le pas apparaît en picto au-dessus du joueur
const TL_W = 560, TL_H = 64, TL_HIT = 80; // timeline (px css) : repère de frappe à 80 px du bord gauche
const TL_PX_PER_S = 190;  // ~2,5 s visibles devant le repère ; à 120 BPM, un temps = 95 px
const SPRING    = 3;     // rappel vers le point de danse — sans lui, les dashs enchaînés font dériver
// Un peu de data seulement (28/10) : ~500-800 par morceau d'une minute, le sixième d'une
// mission du shooter. La danse est surtout là pour le plaisir et son inédit.
const DATA_PER_NOTE = 5;

// Pas : 0 saut, 1 dash, 2 ping sonar (touche sonar KeyQ — la manette y envoie
// Triangle, player.js). Gauche/droite retirés (2026-10-10) : quatre pas avec
// déplacement, c'était beaucoup trop dur ; le ping (2026-10-21) est une touche
// simple que le joueur connaît déjà.
const MOVE_KEYS  = [['Space'], ['ShiftLeft', 'ShiftRight'], ['KeyQ']];
const MOVE_COLOR = ['#FFD84A', '#7CFF6B', '#36E0D0'];
// Poids [saut, dash, ping] par niveau : sauts seuls, puis le dash, puis le ping
const MOVE_ODDS  = [[1, 0, 0], [0.65, 0.35, 0], [0.45, 0.3, 0.25], [0.35, 0.33, 0.32]];

// Rythmes d'une mesure (en temps, 0..3.5) par niveau de difficulté.
const RHYTHMS = [
  [[0, 2], [0, 2, 3], [0, 1, 2]],
  [[0, 1, 2], [0, 1, 2, 3], [0, 2, 3]],
  [[0, 1, 2, 3], [0, 1, 1.5, 2, 3], [0, 1, 2, 3]],
  [[0, 1, 1.5, 2, 3], [0, 0.5, 1, 2, 3], [0, 1, 2, 2.5, 3, 3.5]],
];

// ── FIÈVRE ────────────────────────────────────────────────────────────────────
// Jauge remplie par les PARFAIT ; un RATÉ la vide
// de moitié. Pleine → fièvre : score ×2 et la forêt s'emballe (couleurs qui
// tournent sur le temps, brouillard qui pulse — applyDanceAtmosphere), jusqu'au
// premier RATÉ. sfx : PLACEHOLDERS pris dans public/audio/sfx.
const FEVER_PERFECT = 1 / 16;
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
let _padWas    = [false, false]; // saut, dash — le ping arrive par le KeyQ que player.js envoie pour Triangle
let _anchor    = null; // point de danse du joueur
let _heightFn  = null;
let _dancer    = null;
let _hud = null, _comboEl = null, _judgeEl = null, _barEl = null, _scoreEl = null;
let _judgeT    = 0;
let _tlCanvas = null, _tlCtx = null;
let _bannerEl = null, _bannerT = 0; // annonce d'entrée / sortie de fièvre

// ── TUTO — tant que le joueur n'a jamais fini de danse (aucun record) ─────────
// Une consigne au moment où elle sert, dans la même bulle que le tuto de début
// de partie (worldHint.js) : chaque touche juste avant son premier pas, la
// fièvre quand elle arrive. Ancrée au-dessus du picto du pas (y + 2.5).
const TUTO_LEAD = 2.2;  // s d'avance sur le premier pas d'un type (le pas apparaît ~2,5 s avant sur la timeline)
let _tutoHint = null;
let _tutoSteps = null;  // [{ from, to, text }] — null = pas de tuto pour cette partie
let _tutoFeverT = 0;
const _tutoPos = new THREE.Vector3();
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
  const odds = MOVE_ODDS[level];
  return rhythm.map(beat => {
    let r = rand(), move = 0;
    while (move < odds.length - 1 && r >= odds[move]) r -= odds[move++];
    return { beat, move };
  });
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
  let best = null;
  for (let i = _next; i < _notes.length && _notes[i].t < t + W_GOOD; i++) {
    const n = _notes[i];
    if (n.hit || Math.abs(n.t - t) > W_GOOD) continue;
    if (!best || Math.abs(n.t - t) < Math.abs(best.t - t)) best = n;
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
    if (_tutoSteps) _tutoFeverT = 3;
    playSfx(FEVER_SFX_ON, 0.7);
    _showBanner(DANCE.feverOn, '#FF66CC');
  }
}

function _endFever() {
  _inFever = false;
  _fever = 0;
  playSfx(FEVER_SFX_OFF, 0.5);
  _showBanner(DANCE.feverOff, 'rgba(255,255,255,.45)');
}

function _showBanner(text, color) {
  if (!_bannerEl) return;
  _bannerEl.textContent = text;
  _bannerEl.style.color = color;
  _bannerT = 1.2;
}

function _onKey(e) {
  if (!_active || e.repeat) return;
  const move = MOVE_KEYS.findIndex(codes => codes.includes(e.code));
  if (move < 0) return;
  if (move === 2) _ping(); // le saut et le dash ont leur propre mouvement, le ping a son anneau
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
  _bannerEl = document.createElement('div');
  _bannerEl.style.cssText = `font-size:17px;letter-spacing:.16em;height:22px;margin-top:6px;opacity:0;text-shadow:0 0 12px rgba(255,200,80,.5);`;
  _feverEl = document.createElement('div');
  _feverEl.style.cssText = `width:160px;height:4px;margin:6px auto 0;background:rgba(255,255,255,.12);border-radius:2px;overflow:hidden;`;
  _feverFillEl = document.createElement('div');
  _feverFillEl.style.cssText = `height:100%;width:0;background:linear-gradient(90deg,#FF4FA3,#FFDC50);`;
  _feverEl.appendChild(_feverFillEl);
  _hud.append(_scoreEl, _comboEl, _judgeEl, track, _feverEl, _bannerEl);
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
  _hud = _comboEl = _judgeEl = _barEl = _scoreEl = _tlCanvas = _tlCtx = _bannerEl = _feverEl = _feverFillEl = null;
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
  ctx.strokeStyle = MOVE_COLOR[move];
  ctx.beginPath();
  if (move === 2) { // ondes = ping sonar
    ctx.arc(64, 64, 9, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 7;
    for (const r of [24, 40]) { ctx.beginPath(); ctx.arc(64, 64, r, 0, Math.PI * 2); ctx.stroke(); }
  } else {
    const pts = move === 1
      ? [[72, 20], [38, 70], [60, 70], [52, 108], [90, 54], [67, 54], [80, 20]]  // éclair = dash
      : [[64, 24], [98, 60], [77, 60], [77, 102], [51, 102], [51, 60], [30, 60]]; // flèche = saut
    pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath(); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Toujours visibles par-dessus l'herbe et le décor : depthTest coupé, rendus en dernier
const _overlay = mat => Object.assign(mat, { transparent: true, depthTest: false, depthWrite: false, fog: false });

function _buildFx() {
  const ringGeo = new THREE.RingGeometry(0.9, 1.0, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const textures = [0, 1, 2].map(_pictoTexture);
  const pictoNow = new THREE.Sprite(_overlay(new THREE.SpriteMaterial({ map: textures[0] })));
  pictoNow.renderOrder = 999; pictoNow.visible = false; scene.add(pictoNow);
  const bursts = Array.from({ length: 4 }, () => {
    const b = new THREE.Mesh(ringGeo, _overlay(new THREE.MeshBasicMaterial({ color: 0xFFFFFF, side: THREE.DoubleSide })));
    b.renderOrder = 998; b.visible = false; b.userData.age = 1; scene.add(b);
    return b;
  });
  const ping = new THREE.Mesh(ringGeo, _overlay(new THREE.MeshBasicMaterial({ color: MOVE_COLOR[2], side: THREE.DoubleSide })));
  ping.renderOrder = 998; ping.visible = false; ping.userData.age = 1; scene.add(ping);
  return { textures, ringGeo, bursts, pictoNow, ping };
}

function _fxObjects() { return [..._fx.bursts, _fx.pictoNow, _fx.ping]; }

// Ping sonar : anneau qui s'élargit au sol + un des sons de ping du sonar
function _ping() {
  _fx.ping.userData.age = 0;
  _fx.ping.visible = true;
  playSfx(`sonar-ping-${1 + Math.floor(Math.random() * 3)}`, 0.5);
}

function _disposeFx() {
  if (!_fx) return;
  for (const o of _fxObjects()) { scene.remove(o); o.material.dispose(); }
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

  if (_fx.ping.visible) {
    const a = (_fx.ping.userData.age += dt) / 0.6;
    if (a >= 1) _fx.ping.visible = false;
    else {
      _fx.ping.scale.setScalar(1 + a * 6);
      _fx.ping.material.opacity = 0.9 * (1 - a);
      _fx.ping.position.set(p.x, gy, p.z);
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
  }
  ctx.globalAlpha = 1;
}

function _setupTuto() {
  _tutoSteps = null;
  _tutoFeverT = 0;
  if (getDanceRecord(1) > 0 || getDanceRecord(2) > 0) return;
  const k = keyLabels();
  const labels = [k.jump, k.sprint, k.sonar];
  _tutoSteps = [0, 1, 2].map(m => {
    const first = _notes.find(n => n.move === m);
    return first && { from: first.t - TUTO_LEAD, to: first.t + 0.3, text: DANCE.tuto[m](labels[m]) };
  }).filter(Boolean);
  if (!_tutoHint) _tutoHint = makeWorldHint(() => {
    const p = getPlayer().position;
    return _tutoPos.set(p.x, p.y + 3.3, p.z);
  });
}

function _updateTuto(dt, now) {
  if (!_tutoSteps) return;
  let text = null;
  if (_tutoFeverT > 0) { _tutoFeverT -= dt; text = DANCE.tutoFever; }
  else for (const st of _tutoSteps) if (now >= st.from && now < st.to) text = st.text;
  if (text) { _tutoHint.setText(text); _tutoHint.show(); }
  else _tutoHint.hide();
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
    _bannerT = 0;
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
    _setupTuto();
  } finally {
    _starting = false;
  }
}

function _end(completed) {
  _active = false;
  _tutoSteps = null;
  _tutoHint?.hide();
  setDanceControls(false);
  setDanceMode(false);
  _removeHud();
  if (_fx) for (const o of _fxObjects()) o.visible = false;
  _inFever = false;
  _fever = 0;
  if (completed && _notes.length) {
    const acc   = _accum / _notes.length;
    const pct   = Math.round(acc * 100);
    const grade = acc >= 0.95 ? 'S' : acc >= 0.85 ? 'A' : acc >= 0.7 ? 'B' : acc >= 0.5 ? 'C' : 'D';
    const gain  = Math.round(acc * _notes.length * DATA_PER_NOTE);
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
  await playLevelMusic(LV.FOREST); // celle choisie au Dock s'il y en a une
  if (gen !== _gen) return;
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
      <button id="dance-later" style="${_BTN_GHOST}">${DANCE.btnLater}</button>
    </div>
  `, null);
  DANCE.versions.forEach((_, i) => document.getElementById(`dance-v${i}`).addEventListener('click', () => _start(i)));
  document.getElementById('dance-later').addEventListener('click', closeDialogue);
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
// minR/maxR : anneau autour du point d'apparition où il se tient.
export function makeDancer(heightFn, { minR = 14, maxR = 26 } = {}) {
  _heightFn = heightFn;
  let x, z, tries = 0;
  do {
    const a = rand() * Math.PI * 2, r = rr(minR, maxR);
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
    type: 'immobile', visible: true, hitR: 0.45,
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
      _tutoHint?.dispose(); _tutoHint = null; _tutoSteps = null;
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
  }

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
  _updateTuto(dt, now);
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
  if (_bannerT > 0) {
    _bannerT -= dt;
    _bannerEl.style.opacity = Math.min(1, Math.max(0, _bannerT / 0.4)).toFixed(2);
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
