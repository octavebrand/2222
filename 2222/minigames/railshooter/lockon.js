// Verrouillage façon Rez. Espace maintenu : chaque cible qui passe dans le
// cercle du réticule est verrouillée (une tous les LOCK_STEP), jusqu'à LOCK_MAX.
// Le relâché déclenche la salve. Un adversaire de course prend un verrou par
// point de coque restant : on peut l'abattre d'une seule salve.
//
// Le réticule et les marqueurs sont du DOM projeté depuis la caméra : nets
// quelle que soit la distance, et sans rien ajouter à la scène.
import * as THREE from 'three';
import { playTone, playBlip, getShotSound, pickMelody, melodyFreq } from '../../audio/sfx.js';
import { audioManager } from '../../audio/AudioManager.js';
import { cueManager } from '../../audio/CueManager.js';
import { activeMissiles } from './shots.js';

export const LOCK_MAX = 8;
// Capture serrée et verrou lent : avec un cercle large et 0,085 s par verrou,
// on remplissait 8 verrous sans viser (retour du 13/10). Ici il faut piloter
// pour faire passer les cibles dans le cercle, et tenir assez longtemps.
const LOCK_STEP  = 0.13;
// Position du réticule en NDC, fournie par l'hôte : fixe pour une caméra de
// poursuite, elle pourra suivre la souris sur une vue de haut.
// Défaut : au-dessus du centre (0.16 trop haut, 0.08 trop bas — circuit Espace, 14/10).
export const RETICLE_CHASE = { x: 0, y: 0.12 };
const RET_R      = 0.17;    // rayon de capture en hauteur d'écran NDC
const LOCK_RANGE = [10, 150];   // défaut caméra de poursuite ; une vue de haut verrouille au corps à corps
const TICK_BASE  = 660;

let _root = null, _ret = null, _zone = null, _count = null, _judge = null, _laserEl = null;
// Visuel « horizons » (planche « Circuit Horizons », 18/11, pour les circuits) : réticule rond, viseur à coins qui tourne,
// traînées courbes rose et cyan, éclats en traits — dessinés sur un calque 2D à la place du DOM et des missiles 3D.
let _feel = false, _fx = null, _g = null, _sparks = [], _clock = 0, _tonic = 329.63, _lockSlot = -1, _melody = pickMelody();
let _markers = [];
let _holding = false, _stepT = 0, _superReady = false, _kick = 0;
let _range = LOCK_RANGE;
// Objets du mode de tir de l'île (islandShooter/items.js) : verrouillage plus rapide,
// cercle plus large, et moins de verrous par cible quand un missile frappe plus fort.
// extra : verrous en plus ; range : portée verrouillable ×.
let _stepMul = 1, _radMul = 1, _dmg = 1, _max = LOCK_MAX, _rangeMul = 1;
const MARKER_N = LOCK_MAX + 6;
// Réglages de base propres à l'hôte (initLockon) : le mode de tir de l'île part de beaucoup plus
// bas que les circuits (21/10). perTarget : verrous au plus sur une même cible ; waitImpact : pas
// de nouveau verrou sur une cible tant qu'un missile vole vers elle (sinon, à un verrou par cible,
// on abattait un boss en mitraillant le clic).
let _base = { max: LOCK_MAX, step: LOCK_STEP, radius: RET_R, perTarget: Infinity, waitImpact: false };
// perTarget : verrous en plus sur une même cible ; solo : un seul verrou par salve (Œil du cyclope) ;
// charge : garder le réticule sur une cible verrouillée la charge (Œil fixe) — un seul missile, plus gros.
let _perExtra = 0, _solo = false, _canCharge = false, _pair = false, _laser = false, _bigExtra = 0;
const CHARGE_MAX = 4;
const _charge = new Map();
// pair : chaque pas verrouille deux cibles à la fois (Toile d'araignée). laser : le réticule devient un
// laser rouge, sans limite de portée, qui verrouille à chaque pas tout ce qu'il traverse (Visée laser).
// bigExtra : verrous en plus sur une même cible, pour les gros ennemis seulement (Gros poisson).
export function setLockMods({ step = 1, radius = 1, dmg = 1, extra = 0, range = 1, perTarget = 0, solo = false, charge = false, pair = false, laser = false, bigExtra = 0 } = {}) {
  _stepMul = step; _radMul = radius; _dmg = dmg; _max = solo ? 1 : Math.min(MARKER_N, _base.max + extra); _rangeMul = range;
  _perExtra = perTarget; _solo = solo; _canCharge = charge; _pair = pair; _laser = laser; _bigExtra = bigExtra;
}
export function isLaser() { return _laser; }
export function lockMax() { return _max; }
export function lockRangeMul() { return _rangeMul; }
// Verrous posés pendant qu'on maintient (0 au repos) : l'orbe de l'île enfle avec.
export function lockCount() { return _holding ? _locks.length : 0; }
export function isHolding() { return _holding; }
// Couleur du réticule au repos (évolution du mode de tir de l'île) ; null = cyan d'origine.
let _tint = null;
export function setReticleTint(css) { _tint = css; }
// Phases d'esquive seule (rail : poursuite de la Méduse, anneaux et rideaux) : le réticule s'efface, rien ne se verrouille.
let _hidden = false;
export function hideReticle(on) { _hidden = on; }
const _locks = [];
const _ndc   = new THREE.Vector3();

// Une cible à coque prend un verrou par coup qu'il lui faut encore (au plus perTarget).
// Gros ennemi : marqué big (lourds, champions coriaces) ou boss (maxHull).
const BIG_HULL = 4;
const _isBig = t => t.big || (t.maxHull ?? 0) >= BIG_HULL;
export const lockCap = t => Math.min(_base.perTarget + _perExtra + (_bigExtra && _isBig(t) ? _bigExtra : 0), Math.max(1, Math.ceil((t.hull ?? 1) / _dmg)));
// Méduse : la cible est-elle verrouillée en ce moment ?
export const isLocked = t => _locks.includes(t);

// base : { max, step, radius, perTarget, waitImpact } — ce qui manque garde la valeur des circuits. feel : 'horizons' ou rien.
export function initLockon(range = LOCK_RANGE, base = {}, feel = null, root = 329.63) {
  _tonic = root; _lockSlot = -1;
  disposeLockon();
  _range = range;
  _base = { max: LOCK_MAX, step: LOCK_STEP, radius: RET_R, perTarget: Infinity, waitImpact: false, ...base };
  _stepMul = 1; _radMul = 1; _dmg = 1; _max = _base.max; _rangeMul = 1; _tint = null;
  _perExtra = 0; _solo = false; _canCharge = false; _pair = false; _laser = false; _bigExtra = 0; _charge.clear(); _hidden = false;
  _root = document.createElement('div');
  _root.id = 'lockon-hud';
  Object.assign(_root.style, { position: 'fixed', inset: '0', zIndex: '59', pointerEvents: 'none', fontFamily: 'monospace' });
  _root.innerHTML = `
    <div id="lk-zone" style="position:absolute;border:1px solid rgba(120,240,255,.0);border-radius:50%;
         transform:translate(-50%,-50%);transition:border-color .15s,opacity .4s"></div>
    <div id="lk-laser" style="position:absolute;height:3px;transform-origin:0 50%;display:none;border-radius:2px;
         background:linear-gradient(90deg,rgba(255,60,80,.95),rgba(255,40,60,.25));box-shadow:0 0 8px #FF2244"></div>
    <div id="lk-ret" style="position:absolute;width:30px;height:30px;transform:translate(-50%,-50%) rotate(45deg);
         border:2px solid rgba(120,240,255,.8);box-shadow:0 0 10px rgba(80,220,255,.6);transition:opacity .4s"></div>
    <div id="lk-count" style="position:absolute;transform:translate(-50%,0);color:#9FF4FF;font-size:13px;
         letter-spacing:.2em;text-shadow:0 0 6px rgba(0,200,255,.8)"></div>
    <div id="lk-judge" style="position:absolute;transform:translate(-50%,0);font-size:20px;font-weight:bold;
         letter-spacing:.25em;opacity:0;transition:opacity .5s ease-in"></div>`;
  document.body.appendChild(_root);
  _ret = _root.querySelector('#lk-ret'); _zone = _root.querySelector('#lk-zone'); _count = _root.querySelector('#lk-count');
  _laserEl = _root.querySelector('#lk-laser');
  _judge = _root.querySelector('#lk-judge');
  _markers = [];
  for (let i = 0; i < MARKER_N; i++) {
    const m = document.createElement('div');
    Object.assign(m.style, { position: 'absolute', width: '30px', height: '30px', display: 'none',
      transform: 'translate(-50%,-50%) rotate(45deg)', border: '2px solid #fff',
      color: '#fff', fontSize: '11px', textAlign: 'center' });
    m.innerHTML = '<span style="display:inline-block;transform:rotate(-45deg);margin-top:6px"></span>';
    _root.appendChild(m); _markers.push(m);
  }
  _locks.length = 0; _holding = false;
  _feel = feel === 'horizons'; _sparks = [];
  if (_feel) {
    _fx = document.createElement('canvas');
    Object.assign(_fx.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
    _root.prepend(_fx); _g = _fx.getContext('2d');
    for (const el of [_ret, _zone, _count, ..._markers]) el.style.visibility = 'hidden';
  }
}

// Le son d'un verrou. Classique : la note qui monte, tout de suite. « Horizons » : un blip qui joue la mélodie
// du verrouillage (pickMelody, à l'octave des impacts), posé sur la double croche qui suit (un seul par double croche quand on balaie vite).
function _tick(n) {
  if (getShotSound() === 'classic') { playTone(TICK_BASE * Math.pow(2, n / 12 * 2), { dur: 0.06, vol: 0.155, type: 'square' }); return; }
  let delay = 0;
  if (audioManager.isPlaying() && cueManager.isBeatCalibrated()) {
    const s16 = 15 / cueManager.getBPM(), o = cueManager.getBeatOrigin(), t = audioManager.getCurrentTime();
    const slot = Math.ceil((t - o) / s16 - 0.05);
    if (slot <= _lockSlot) return;
    _lockSlot = slot; delay = Math.max(0, o + slot * s16 - t);
  }
  playBlip(melodyFreq(_tonic * 2, _melody, n - 1), delay, 0.117);
}

// Éclats en traits à l'écran, là où une cible est touchée (visuel « horizons ») : plus nombreux quand elle tombe.
export function sparkAt(pos, camera, kill, col = 0xFFFFFF, big = false) {
  if (!_feel || !_toScreen(pos, camera)) return;
  const k = _dpr(), x = (_ndc.x + 1) / 2 * innerWidth * k, y = (1 - _ndc.y) / 2 * innerHeight * k;
  const cols = ['#' + new THREE.Color(col).getHexString(THREE.SRGBColorSpace), '#F3EBDD', '#FF4FB8', '#3FE6FF'];
  const n = kill ? (big ? 60 : 22) : 8, sp = kill ? (big ? 12 : 7) : 5;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = (0.3 + Math.random()) * sp * k;
    _sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, col: cols[i % cols.length], len: 4 + Math.random() * 10 });
  }
}
const _dpr = () => Math.min(devicePixelRatio || 1, 2);
const _bz = new THREE.Vector3();
const TRAIL_N = 20, TRAIL_TAIL = 4;   // points de la courbe d'une traînée ; segments estompés de la queue (20 %)

function _drawFx(dt, camera, reticle, beat, full) {
  const k = _dpr(), W = Math.round(innerWidth * k), H = Math.round(innerHeight * k);
  if (_fx.width !== W || _fx.height !== H) { _fx.width = W; _fx.height = H; }
  const g = _g, toPx = () => [(_ndc.x + 1) / 2 * W, (1 - _ndc.y) / 2 * H];
  g.clearRect(0, 0, W, H);
  g.lineCap = 'round'; g.lineJoin = 'round';
  // Les missiles : la courbe parcourue, du départ au point où il en est ; les 20 % de la queue
  // s'estompent, un segment par trait (TAIL premiers), le reste d'un seul trait.
  for (const m of activeMissiles()) {
    g.strokeStyle = m.k % 2 ? '#3FE6FF' : '#FF4FB8'; g.lineWidth = 2.2 * k; g.shadowColor = g.strokeStyle; g.shadowBlur = 10 * k;
    let px = 0, py = 0, prev = false, open = false;
    for (let j = 0; j <= TRAIL_N; j++) {
      const v = j / TRAIL_N * m.u, a = (1 - v) * (1 - v), b = 2 * (1 - v) * v, c = v * v;
      _bz.set(a * m.p0.x + b * m.c.x + c * m.last.x, a * m.p0.y + b * m.c.y + c * m.last.y, a * m.p0.z + b * m.c.z + c * m.last.z);
      _ndc.copy(_bz).project(camera);
      if (_ndc.z > 1) { prev = false; continue; }
      const [x, y] = toPx();
      if (prev) {
        if (j <= TRAIL_TAIL) {
          g.globalAlpha = (j - 0.5) / TRAIL_TAIL;
          g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke();
          if (j === TRAIL_TAIL) { g.globalAlpha = 1; g.beginPath(); g.moveTo(x, y); open = true; }
        } else g.lineTo(x, y);
      } else if (j >= TRAIL_TAIL) { g.globalAlpha = 1; g.beginPath(); g.moveTo(x, y); open = true; }
      px = x; py = y; prev = true;
    }
    g.globalAlpha = 1; if (open) g.stroke();
  }
  g.shadowBlur = 0;
  if (_hidden) { _sparks.length = 0; return; }
  // Les verrous : un viseur à coins qui tourne, ×n quand la cible en porte plusieurs.
  const uniq = [...new Set(_locks)];
  for (const t of uniq) {
    if (!_toScreen(t.pos, camera)) continue;
    const [x, y] = toPx(), s = 13 * k, n = _locks.filter(l => l === t).length + (_charge.get(t) ?? 0);
    g.strokeStyle = '#FFC857'; g.lineWidth = 2 * k;
    g.save(); g.translate(x, y); g.rotate(_clock * 4);
    for (let q = 0; q < 4; q++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(s, s - 6 * k); g.lineTo(s, s); g.lineTo(s - 6 * k, s); g.stroke(); }
    g.restore();
    if (n > 1) { g.fillStyle = '#FFC857'; g.font = `600 ${12 * k}px monospace`; g.fillText('×' + n, x + 16 * k, y - 12 * k); }
  }
  // Les éclats.
  const f = Math.min(3, dt * 60);
  for (let i = _sparks.length - 1; i >= 0; i--) {
    const q = _sparks[i];
    q.x += q.vx * f; q.y += q.vy * f; q.vx *= Math.pow(0.94, f); q.vy *= Math.pow(0.94, f); q.life -= dt * 1.4;
    if (q.life <= 0) { _sparks.splice(i, 1); continue; }
    g.strokeStyle = q.col; g.globalAlpha = q.life; g.lineWidth = 2 * k;
    g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.x - q.vx * q.len * 0.3, q.y - q.vy * q.len * 0.3); g.stroke();
  }
  g.globalAlpha = 1;
  // Le réticule : un cercle et quatre traits qui tournent quand on verrouille ; le compte des verrous à côté.
  const x = (1 + reticle.x) / 2 * W, y = (1 - reticle.y) / 2 * H, r = 16 * k * (1 + beat * 0.12) * (1 + _kick * 0.25);
  g.strokeStyle = full || _superReady ? '#FFE14D' : _holding ? '#FFC857' : (_tint ?? '#F3EBDD'); g.lineWidth = 1.6 * k;
  if (_superReady) { g.shadowColor = '#FFE14D'; g.shadowBlur = 12 * k; }
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
  for (let q = 0; q < 4; q++) {
    const a = q * Math.PI / 2 + (_holding ? _clock * 3 : 0);
    g.beginPath(); g.moveTo(x + Math.cos(a) * (r + 4 * k), y + Math.sin(a) * (r + 4 * k)); g.lineTo(x + Math.cos(a) * (r + 10 * k), y + Math.sin(a) * (r + 10 * k)); g.stroke();
  }
  g.shadowBlur = 0;
  if (_holding) { g.fillStyle = full ? '#FFE14D' : '#FFC857'; g.font = `600 ${11 * k}px monospace`; g.fillText(`${_locks.length}/${_max}`, x + r + 6 * k, y + r + 8 * k); }
}

// Réticule libre au stick droit (vues de haut : le donjon, la sortie en ville), en coordonnées
// d'écran comme la souris : vitesse à fond en hauteur d'écran NDC par seconde, réponse au carré
// pour viser fin. Vrai si le stick a bougé le réticule.
const PAD_AIM_SPEED = 1.7, PAD_AIM_DEAD = 0.18;
// mul : vitesse × (le rail la baisse : le réticule y est la seule visée, retour manette du 04/11).
export function padMoveReticle(ret, rx, ry, dt, mul = 1) {
  const m = Math.hypot(rx, ry);
  if (m < PAD_AIM_DEAD) return false;
  const k = PAD_AIM_SPEED * mul * Math.pow((m - PAD_AIM_DEAD) / (1 - PAD_AIM_DEAD), 2) / m * dt;
  ret.x = Math.max(-0.97, Math.min(0.97, ret.x + rx * k * innerHeight / innerWidth));
  ret.y = Math.max(-0.95, Math.min(0.95, ret.y - ry * k));
  return true;
}

export function startLock() { if (!_holding) { _holding = true; _stepT = 0; _lockSlot = -1; _melody = pickMelody(); } }
export const lockMelody = () => _melody;

// Relâché : renvoie les cibles verrouillées (une entrée par verrou) et vide la liste.
// out.muls : dégâts × de chaque missile (un verrou chargé devient un seul gros missile : ses verrous
// plus les crans de charge).
export function releaseLock() {
  _holding = false;
  let out = _locks.filter(t => t.alive);
  const muls = out.map(() => 1);
  if (_charge.size) {
    const kept = [], km = [];
    for (const t of new Set(out)) {
      const n = out.filter(l => l === t).length, c = _charge.get(t) ?? 0;
      kept.push(t); km.push(c ? n + c : 1);
      if (!c) for (let i = 1; i < n; i++) { kept.push(t); km.push(1); }
    }
    out = kept; muls.length = 0; muls.push(...km);
  }
  _locks.length = 0; _charge.clear();
  out.muls = muls;
  return out;
}

// Surcharge prête : réticule doré, le prochain relâché verrouille tout.
export function setSuperReady(on) { _superReady = on; }

export function clearLocks() { _locks.length = 0; _charge.clear(); _holding = false; }

function _toScreen(pos, camera) {
  _ndc.copy(pos).project(camera);
  return _ndc.z < 1 && Math.abs(_ndc.x) < 1.1 && Math.abs(_ndc.y) < 1.1;
}

// Distance d'un point (x, y) au segment [a, b], en NDC corrigées de l'aspect.
function _segDist(x, y, a, b, aspect) {
  const ax = a.x * aspect, ay = a.y, bx = b.x * aspect, by = b.y, px = x * aspect;
  const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy || 1e-6;
  const u = Math.max(0, Math.min(1, ((px - ax) * vx + (y - ay) * vy) / l2));
  return Math.hypot(px - ax - vx * u, y - ay - vy * u);
}
const _la = new THREE.Vector3(), _lb = new THREE.Vector3();

// beat : 0→1, pic sur chaque temps — le réticule bat la mesure, c'est le
// repère visuel pour relâcher sur le temps. laser : { from, to } (points du monde : la bouche de tir
// et un point lointain dans l'axe de visée) — le segment que trace la Visée laser à l'écran.
export function updateLockon(dt, camera, playerPos, targets, beat = 0, reticle = RETICLE_CHASE, laser = null) {
  if (!_root) return;
  const W = innerWidth, H = innerHeight, aspect = W / H;
  if (_hidden) { _holding = false; _locks.length = 0; _charge.clear(); }
  _ret.style.opacity = _zone.style.opacity = _count.style.opacity = _hidden ? '0' : '1';
  for (let i = _locks.length - 1; i >= 0; i--) if (!_locks[i].alive) _locks.splice(i, 1);
  const beam = _laser && laser;
  if (beam) {
    _la.copy(laser.from).project(camera);
    _lb.copy(laser.to).project(camera);
    if (_lb.z > 1) _lb.set(reticle.x, reticle.y, 0);   // point lointain derrière la caméra : on s'arrête au réticule
  }

  if (_holding && beam) {
    // Laser : à chaque pas, un verrou sur chaque cible que le trait traverse (sans limite de portée).
    _stepT -= dt;
    if (_stepT <= 0) {
      const r = _base.radius * _radMul * 0.7, hits = [];
      for (const t of targets) {
        if (!t.alive || (_base.waitImpact && t.inbound > 0) || !_toScreen(t.pos, camera)) continue;
        let n = 0; for (const l of _locks) if (l === t) n++;
        if (n >= lockCap(t)) continue;
        const d = _segDist(_ndc.x, _ndc.y, _la, _lb, aspect);
        if (d < r) hits.push([t, Math.hypot((_ndc.x - _la.x) * aspect, _ndc.y - _la.y)]);
      }
      hits.sort((a, b) => a[1] - b[1]);
      for (const [t] of hits) { if (_locks.length >= _max) break; _locks.push(t); }
      if (hits.length) {
        _stepT = _base.step * _stepMul;
        _tick(_locks.length);
      }
    }
  } else if (_holding) {
    _stepT -= dt;
    if (_stepT <= 0) {
      let best = null, bestD = _base.radius * _radMul, cbest = null, cD = bestD, second = null, secondD = bestD;
      for (const t of targets) {
        if (!t.alive || (_base.waitImpact && t.inbound > 0)) continue;
        const dist = t.pos.distanceTo(playerPos);
        if (dist < _range[0] || dist > _range[1] * _rangeMul) continue;
        let n = 0; for (const l of _locks) if (l === t) n++;
        if (!_toScreen(t.pos, camera)) continue;
        const d = Math.hypot((_ndc.x - reticle.x) * aspect, _ndc.y - reticle.y);
        if (n >= lockCap(t) || _locks.length >= _max) {
          if (n && d < cD) { cD = d; cbest = t; }   // déjà verrouillée à fond : elle peut se charger
        } else if (d < bestD) { second = best; secondD = bestD; bestD = d; best = t; }
        else if (d < secondD) { secondD = d; second = t; }
      }
      if (best) {
        _locks.push(best);
        if (_pair && second && _locks.length < _max) _locks.push(second);
        _stepT = _base.step * _stepMul;
        _tick(_locks.length);
      } else if (_canCharge && cbest && (_charge.get(cbest) ?? 0) < CHARGE_MAX) {
        const c = (_charge.get(cbest) ?? 0) + 1;
        _charge.set(cbest, c);
        _stepT = _base.step * _stepMul;
        playTone(TICK_BASE * 2 * Math.pow(2, c / 6), { dur: 0.08, vol: 0.08, type: 'sawtooth' });
      }
    }
  }

  const rx = (1 + reticle.x) / 2 * W, ry = (1 - reticle.y) / 2 * H;
  _ret.style.left = `${rx}px`; _ret.style.top = `${ry}px`;
  // Visée laser : le trait remplace le losange et le cercle de capture.
  _ret.style.display = _zone.style.display = beam ? 'none' : 'block';
  _laserEl.style.display = beam ? 'block' : 'none';
  if (beam) {
    const ax = (1 + _la.x) / 2 * W, ay = (1 - _la.y) / 2 * H, bx = (1 + _lb.x) / 2 * W, by = (1 - _lb.y) / 2 * H;
    const len = Math.min(Math.hypot(bx - ax, by - ay), Math.hypot(W, H) * 1.5);
    Object.assign(_laserEl.style, { left: `${ax}px`, top: `${ay - 1.5}px`, width: `${len}px`,
      transform: `rotate(${Math.atan2(by - ay, bx - ax)}rad) scaleY(${(_holding ? 1.6 : 1) * (1 + beat * 0.6)})` });
  }
  const full = _locks.length >= _max;
  _kick = Math.max(0, _kick - dt * 6);
  _ret.style.transform = `translate(-50%,-50%) rotate(${_holding ? 45 + performance.now() * 0.4 : 45}deg) scale(${(_holding ? 1.25 : 1) * (1 + beat * 0.35) * (1 + _kick * 0.3)})`;
  _ret.style.borderColor = full || _superReady ? '#FFE14D' : _tint ?? 'rgba(120,240,255,.85)';
  _ret.style.boxShadow   = _superReady ? '0 0 18px #FFE14D, 0 0 6px #FFE14D inset' : '0 0 10px rgba(80,220,255,.6)';
  const zr = _base.radius * _radMul * H / 2;
  Object.assign(_zone.style, { left: `${rx}px`, top: `${ry}px`, width: `${zr * 2}px`, height: `${zr * 2}px`,
    borderColor: _holding ? 'rgba(120,240,255,.35)' : 'rgba(120,240,255,0)' });
  _count.style.left = `${rx + zr + 34}px`; _count.style.top = `${ry - 8}px`;   // à droite du cercle : dessous, il masquait le véhicule
  _count.textContent = _holding ? `${_locks.length} / ${_max}` : '';
  _count.style.color = full ? '#FFE14D' : '#9FF4FF';
  _judge.style.left = `${rx}px`; _judge.style.top = `${ry - zr - 34}px`;
  _clock += dt;
  if (_feel) { _drawFx(dt, camera, reticle, beat, full); return; }

  // Un marqueur par cible verrouillée, ×n quand elle en porte plusieurs.
  const uniq = [...new Set(_locks)];
  for (let i = 0; i < MARKER_N; i++) {
    const m = _markers[i], t = uniq[i];
    if (!t || !_toScreen(t.pos, camera)) { m.style.display = 'none'; continue; }
    const n = _locks.filter(l => l === t).length;
    const col = '#' + new THREE.Color(t.col ?? 0xFFFFFF).getHexString();
    m.style.display = 'block';
    m.style.left = `${(_ndc.x + 1) / 2 * W}px`; m.style.top = `${(1 - _ndc.y) / 2 * H}px`;
    m.style.borderColor = col; m.style.boxShadow = `0 0 8px ${col}`;
    const c = _charge.get(t) ?? 0;
    m.firstChild.textContent = c ? `×${n + c}` : n > 1 ? `×${n}` : '';
  }
}

// Jugement du relâché (PARFAIT / BIEN / À CÔTÉ), au-dessus du réticule.
export function flashJudge(text, color) {
  if (!_judge) return;
  _judge.textContent = text; _judge.style.color = color;
  _judge.style.textShadow = `0 0 10px ${color}`;
  _judge.style.transition = 'none'; _judge.style.opacity = '1';
  requestAnimationFrame(() => { if (_judge) { _judge.style.transition = 'opacity .6s ease-in .25s'; _judge.style.opacity = '0'; } });
}

// Marqueur de touche : une croix sur la cible, plus grande et rouge quand elle tombe,
// et le réticule qui sursaute. Le flash blanc de l'ennemi seul passait inaperçu
// au milieu d'une salve (retour du 23/10).
export function hitMarker(pos, camera, kill = false) {
  _kick = Math.max(_kick, kill ? 1 : 0.6);
  if (!_root || !_toScreen(pos, camera)) return;
  const size = kill ? 34 : 22, col = kill ? '#FF3D5E' : '#FFFFFF', w = kill ? 4 : 3;
  const bar = r => `<span style="position:absolute;left:50%;top:50%;width:${w}px;height:${size}px;background:${col};
    box-shadow:0 0 6px ${col};transform:translate(-50%,-50%) rotate(${r}deg)"></span>`;
  const el = document.createElement('div');
  Object.assign(el.style, { position: 'absolute', left: `${(_ndc.x + 1) / 2 * innerWidth}px`,
    top: `${(1 - _ndc.y) / 2 * innerHeight}px`, width: '0', height: '0' });
  el.innerHTML = bar(45) + bar(-45);
  _root.appendChild(el);
  el.animate([{ transform: 'scale(1.5)', opacity: 1 }, { transform: 'scale(1)', opacity: 1, offset: 0.4 }, { transform: 'scale(0.9)', opacity: 0 }],
    { duration: kill ? 320 : 200, easing: 'ease-out' }).onfinish = () => el.remove();
}

// Points flottants à l'endroit de l'impact.
export function popScore(pos, camera, text, color = '#FFFFFF') {
  if (!_root || !_toScreen(pos, camera)) return;
  const el = document.createElement('div');
  Object.assign(el.style, { position: 'absolute', left: `${(_ndc.x + 1) / 2 * innerWidth}px`,
    top: `${(1 - _ndc.y) / 2 * innerHeight}px`, transform: 'translate(-50%,-50%)', color,
    fontSize: '18px', fontWeight: 'bold', textShadow: `0 0 8px ${color}, 0 2px 4px #000`,
    transition: 'transform .8s ease-out, opacity .8s ease-in', opacity: '1' });
  el.textContent = text;
  _root.appendChild(el);
  requestAnimationFrame(() => { el.style.transform = 'translate(-50%,-160%)'; el.style.opacity = '0'; });
  setTimeout(() => el.remove(), 850);
}

export function disposeLockon() {
  _root?.remove();
  _root = _ret = _zone = _count = _judge = _laserEl = null;
  _fx = _g = null; _sparks = []; _feel = false;
  _markers = [];
  _locks.length = 0; _charge.clear(); _holding = false; _superReady = false; _kick = 0;
}
