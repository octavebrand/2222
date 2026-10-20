// Verrouillage façon Rez. Espace maintenu : chaque cible qui passe dans le
// cercle du réticule est verrouillée (une tous les LOCK_STEP), jusqu'à LOCK_MAX.
// Le relâché déclenche la salve. Un adversaire de course prend un verrou par
// point de coque restant : on peut l'abattre d'une seule salve.
//
// Le réticule et les marqueurs sont du DOM projeté depuis la caméra : nets
// quelle que soit la distance, et sans rien ajouter à la scène.
import * as THREE from 'three';
import { playTone } from '../../audio/sfx.js';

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

let _root = null, _ret = null, _zone = null, _count = null, _judge = null;
let _markers = [];
let _holding = false, _stepT = 0, _superReady = false;
let _range = LOCK_RANGE;
// Objets du mode de tir de l'île (islandShooter/items.js) : verrouillage plus rapide,
// cercle plus large, et moins de verrous par cible quand un missile frappe plus fort.
// extra : verrous en plus ; range : portée verrouillable ×.
let _stepMul = 1, _radMul = 1, _dmg = 1, _max = LOCK_MAX, _rangeMul = 1;
const MARKER_N = LOCK_MAX + 6;
export function setLockMods({ step = 1, radius = 1, dmg = 1, extra = 0, range = 1 } = {}) {
  _stepMul = step; _radMul = radius; _dmg = dmg; _max = Math.min(MARKER_N, LOCK_MAX + extra); _rangeMul = range;
}
export function lockMax() { return _max; }
// Verrous posés pendant qu'on maintient (0 au repos) : l'orbe de l'île enfle avec.
export function lockCount() { return _holding ? _locks.length : 0; }
export function isHolding() { return _holding; }
// Couleur du réticule au repos (évolution du mode de tir de l'île) ; null = cyan d'origine.
let _tint = null;
export function setReticleTint(css) { _tint = css; }
const _locks = [];
const _ndc   = new THREE.Vector3();

// Une cible à coque prend un verrou par coup qu'il lui faut encore.
const _cap = t => Math.max(1, Math.ceil((t.hull ?? 1) / _dmg));

export function initLockon(range = LOCK_RANGE) {
  disposeLockon();
  _range = range;
  _stepMul = 1; _radMul = 1; _dmg = 1; _max = LOCK_MAX; _rangeMul = 1; _tint = null;
  _root = document.createElement('div');
  _root.id = 'lockon-hud';
  Object.assign(_root.style, { position: 'fixed', inset: '0', zIndex: '59', pointerEvents: 'none', fontFamily: 'monospace' });
  _root.innerHTML = `
    <div id="lk-zone" style="position:absolute;border:1px solid rgba(120,240,255,.0);border-radius:50%;
         transform:translate(-50%,-50%);transition:border-color .15s"></div>
    <div id="lk-ret" style="position:absolute;width:30px;height:30px;transform:translate(-50%,-50%) rotate(45deg);
         border:2px solid rgba(120,240,255,.8);box-shadow:0 0 10px rgba(80,220,255,.6)"></div>
    <div id="lk-count" style="position:absolute;transform:translate(-50%,0);color:#9FF4FF;font-size:13px;
         letter-spacing:.2em;text-shadow:0 0 6px rgba(0,200,255,.8)"></div>
    <div id="lk-judge" style="position:absolute;transform:translate(-50%,0);font-size:20px;font-weight:bold;
         letter-spacing:.25em;opacity:0;transition:opacity .5s ease-in"></div>`;
  document.body.appendChild(_root);
  _ret = _root.querySelector('#lk-ret'); _zone = _root.querySelector('#lk-zone'); _count = _root.querySelector('#lk-count');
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
}

export function startLock() { if (!_holding) { _holding = true; _stepT = 0; } }

// Relâché : renvoie les cibles verrouillées (une entrée par verrou) et vide la liste.
export function releaseLock() {
  _holding = false;
  const out = _locks.filter(t => t.alive);
  _locks.length = 0;
  return out;
}

// Surcharge prête : réticule doré, le prochain relâché verrouille tout.
export function setSuperReady(on) { _superReady = on; }

export function clearLocks() { _locks.length = 0; _holding = false; }

function _toScreen(pos, camera) {
  _ndc.copy(pos).project(camera);
  return _ndc.z < 1 && Math.abs(_ndc.x) < 1.1 && Math.abs(_ndc.y) < 1.1;
}

// beat : 0→1, pic sur chaque temps — le réticule bat la mesure, c'est le
// repère visuel pour relâcher sur le temps.
export function updateLockon(dt, camera, playerPos, targets, beat = 0, reticle = RETICLE_CHASE) {
  if (!_root) return;
  const W = innerWidth, H = innerHeight, aspect = W / H;
  for (let i = _locks.length - 1; i >= 0; i--) if (!_locks[i].alive) _locks.splice(i, 1);

  if (_holding && _locks.length < _max) {
    _stepT -= dt;
    if (_stepT <= 0) {
      let best = null, bestD = RET_R * _radMul;
      for (const t of targets) {
        if (!t.alive) continue;
        const dist = t.pos.distanceTo(playerPos);
        if (dist < _range[0] || dist > _range[1] * _rangeMul) continue;
        let n = 0; for (const l of _locks) if (l === t) n++;
        if (n >= _cap(t) || !_toScreen(t.pos, camera)) continue;
        const d = Math.hypot((_ndc.x - reticle.x) * aspect, _ndc.y - reticle.y);
        if (d < bestD) { bestD = d; best = t; }
      }
      if (best) {
        _locks.push(best);
        _stepT = LOCK_STEP * _stepMul;
        playTone(TICK_BASE * Math.pow(2, _locks.length / 12 * 2), { dur: 0.06, vol: 0.07, type: 'square' });
      }
    }
  }

  const rx = (1 + reticle.x) / 2 * W, ry = (1 - reticle.y) / 2 * H;
  _ret.style.left = `${rx}px`; _ret.style.top = `${ry}px`;
  const full = _locks.length >= _max;
  _ret.style.transform = `translate(-50%,-50%) rotate(${_holding ? 45 + performance.now() * 0.4 : 45}deg) scale(${(_holding ? 1.25 : 1) * (1 + beat * 0.35)})`;
  _ret.style.borderColor = full || _superReady ? '#FFE14D' : _tint ?? 'rgba(120,240,255,.85)';
  _ret.style.boxShadow   = _superReady ? '0 0 18px #FFE14D, 0 0 6px #FFE14D inset' : '0 0 10px rgba(80,220,255,.6)';
  const zr = RET_R * _radMul * H / 2;
  Object.assign(_zone.style, { left: `${rx}px`, top: `${ry}px`, width: `${zr * 2}px`, height: `${zr * 2}px`,
    borderColor: _holding ? 'rgba(120,240,255,.35)' : 'rgba(120,240,255,0)' });
  _count.style.left = `${rx + zr + 34}px`; _count.style.top = `${ry - 8}px`;   // à droite du cercle : dessous, il masquait le véhicule
  _count.textContent = _holding ? `${_locks.length} / ${_max}` : '';
  _count.style.color = full ? '#FFE14D' : '#9FF4FF';
  _judge.style.left = `${rx}px`; _judge.style.top = `${ry - zr - 34}px`;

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
    m.firstChild.textContent = n > 1 ? `×${n}` : '';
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
  _root = _ret = _zone = _count = _judge = null;
  _markers = [];
  _locks.length = 0; _holding = false; _superReady = false;
}
