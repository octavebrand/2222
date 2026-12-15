// Cinématique d'éveil du module optique (montagne, première venue) : la sonde se
// découvre une fonction qu'elle ignorait. Un anneau s'allume autour d'elle, un
// objectif holographique (anneaux, arcs, pupille) s'ouvre face à la caméra,
// pivote vers le paysage, balaie le sol (ondes de scan), déclenche (flash), puis
// se rétracte ; l'indication de la touche P apparaît au-dessus de la sonde.
// Même facture que les cinématiques du mode de tir (islandShooter/abduction.js,
// timeTravel.js) : vue à la 3e personne, joueur figé, ~5 s.
import * as THREE from 'three';
import { scene, camera } from '../world.js';
import { getPlayer, setPlayerFrozen, setCamPhi, resetCamPhi, setCamDistOverride } from '../player.js';
import { playTone, playNoise } from '../audio/sfx.js';
import { TUTORIAL } from '../dialogues.js';
import { makeWorldHint } from '../worldHint.js';

const BOOT = 0.8, OPEN = 1.8, TURN = 2.0, SCAN = 2.4, SHOT = 3.4, RETRACT = 3.7, END = 4.8;
const HINT_HOLD = 3; // s d'indication après la fin de la cinématique
const CORE_Y = 0.9;  // centre de la sphère de la sonde (player.js)
const LENS_D = 0.72; // distance du centre à l'objectif — juste hors de la coque (rayon 0,55)
const CYAN = 0x66E8FF;

let _rig = null, _ring = null, _pivot = null, _lens = null, _arcs = null, _inner = null, _pupil = null, _waves = [];
let _t = 0, _raf = 0, _last = 0, _yaw0 = 0, _flash = null, _onDone = null;
let _hint = null, _hintTimer = null;

function _glow(geo, color = CYAN, opacity = 0.9) {
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
}

function _build(p) {
  _rig = new THREE.Group();
  _rig.position.set(p.x, p.y + CORE_Y, p.z);

  _ring = _glow(new THREE.TorusGeometry(0.85, 0.02, 6, 64));
  _ring.rotation.x = Math.PI / 2;
  _ring.scale.setScalar(0.001);
  _rig.add(_ring);

  // Objectif holographique, dans le plan XY local, regard vers +Z.
  _pivot = new THREE.Group();
  _lens = new THREE.Group();
  _lens.position.z = LENS_D;
  _lens.scale.setScalar(0.001);
  _lens.add(_glow(new THREE.CircleGeometry(0.42, 32), CYAN, 0.1));
  _lens.add(_glow(new THREE.TorusGeometry(0.36, 0.01, 4, 64)));
  for (let i = 0; i < 4; i++) {
    const tick = _glow(new THREE.PlaneGeometry(0.012, 0.07));
    const a = (i / 4) * Math.PI * 2;
    tick.position.set(Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0);
    tick.rotation.z = a + Math.PI / 2;
    _lens.add(tick);
  }
  _arcs = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    _arcs.add(_glow(new THREE.RingGeometry(0.22, 0.27, 12, 1, (i / 6) * Math.PI * 2, 0.62), CYAN, 0.75));
  }
  _lens.add(_arcs);
  _inner = _glow(new THREE.TorusGeometry(0.15, 0.008, 4, 48));
  _lens.add(_inner);
  _pupil = _glow(new THREE.CircleGeometry(0.1, 32), 0xE8FDFF, 1);
  _pupil.position.z = 0.005;
  _lens.add(_pupil);
  _pivot.add(_lens);
  _rig.add(_pivot);

  for (let i = 0; i < 3; i++) {
    const w = _glow(new THREE.RingGeometry(0.95, 1, 64), CYAN, 0);
    w.rotation.x = -Math.PI / 2;
    w.position.y = -CORE_Y + 0.08;
    _rig.add(w);
    _waves.push(w);
  }
  scene.add(_rig);
}

export function playOpticModule(onDone) {
  _onDone = onDone; _t = 0;
  const p = getPlayer().position;
  setPlayerFrozen(true);
  setCamDistOverride(5);
  setCamPhi(0.14);
  _build(p);
  _yaw0 = Math.atan2(camera.position.x - p.x, camera.position.z - p.z); // l'objectif s'ouvre face à la caméra
  _pivot.rotation.y = _yaw0;

  _flash = document.createElement('div');
  Object.assign(_flash.style, { position: 'fixed', inset: '0', background: '#FFFFFF', opacity: '0', zIndex: '9000',
    pointerEvents: 'none', transition: 'opacity .6s ease-out' });
  document.body.appendChild(_flash);

  playTone(110, { dur: BOOT + 0.4, vol: 0.12, type: 'sine', to: 330 });
  _last = performance.now();
  _raf = requestAnimationFrame(_tick);
}

function _tick(now) {
  const dt = Math.min(0.05, (now - _last) / 1000); _last = now;
  const prev = _t;
  _t += dt;
  const crossed = at => prev < at && _t >= at;
  const ease = (a, b) => { const u = Math.min(1, Math.max(0, (_t - a) / (b - a))); return 1 - Math.pow(1 - u, 3); };

  _ring.scale.setScalar(Math.max(0.001, ease(0, BOOT) * (1 - ease(RETRACT + 0.4, END))));
  _ring.rotation.z += dt * 2.5;

  // Objectif : apparaît, s'ouvre, pivote vers le paysage, se rétracte dans la coque.
  const out = ease(BOOT, OPEN) * (1 - ease(RETRACT, END - 0.3));
  _lens.scale.setScalar(Math.max(0.001, out));
  _lens.position.z = LENS_D * (0.4 + 0.6 * out);
  _arcs.rotation.z += dt * (1.2 + 3 * (1 - out));
  _arcs.scale.setScalar(0.7 + 0.3 * ease(BOOT + 0.3, OPEN));
  _inner.rotation.z -= dt * 2;
  // Pupille : se dilate à l'ouverture, se contracte au déclic.
  const shut = _t >= SHOT && _t < SHOT + 0.15 ? 0.25 : 1;
  _pupil.scale.setScalar(Math.max(0.05, (0.35 + 0.65 * ease(BOOT + 0.3, OPEN)) * shut));
  _pivot.rotation.y = _yaw0 + Math.PI * ease(TURN, SCAN);
  if (crossed(BOOT + 0.3)) for (let i = 0; i < 4; i++) setTimeout(() => playTone(1300 + i * 260, { dur: 0.06, vol: 0.04, type: 'sine' }), i * 110);

  _waves.forEach((w, i) => {
    const t0 = SCAN + i * 0.25, u = Math.min(1, Math.max(0, (_t - t0) / 0.9));
    w.scale.setScalar(1 + u * 24);
    w.material.opacity = u > 0 && u < 1 ? 0.7 * (1 - u) : 0;
  });
  if (crossed(SCAN)) playNoise(800, { dur: 1.0, vol: 0.06, to: 3000, q: 2 });

  if (crossed(SHOT)) {
    _flash.style.transition = 'none';
    _flash.style.opacity = '0.9';
    requestAnimationFrame(() => { _flash.style.transition = 'opacity .6s ease-out'; _flash.style.opacity = '0'; });
    playNoise(4000, { dur: 0.05, vol: 0.18, q: 1 });
    playTone(950, { dur: 0.05, vol: 0.1, type: 'square', cutoff: 3000 });
  }
  if (crossed(RETRACT)) {
    playTone(520, { dur: END - RETRACT, vol: 0.07, type: 'sine', to: 130 });
    _showHint();
  }

  if (_t >= END) { _finish(true); return; }
  _raf = requestAnimationFrame(_tick);
}

// Indication au-dessus de la sonde : survit à la cinématique quelques secondes
// (le joueur a repris la main).
function _showHint() {
  _hint = makeWorldHint();
  _hint.setText(TUTORIAL.photo);
  _hint.show();
  _hintTimer = setTimeout(() => {
    const h = _hint;
    h?.hide();
    setTimeout(() => { h?.dispose(); if (_hint === h) _hint = null; }, 600);
  }, ((END - RETRACT) + HINT_HOLD) * 1000);
}

function _clearHint() {
  clearTimeout(_hintTimer);
  _hint?.dispose(); _hint = null;
}

function _finish(done) {
  cancelAnimationFrame(_raf);
  if (_rig) {
    scene.remove(_rig);
    _rig.traverse(c => { c.geometry?.dispose(); c.material?.dispose(); });
  }
  _rig = _ring = _pivot = _lens = _arcs = _inner = _pupil = null; _waves = [];
  _flash?.remove(); _flash = null;
  setCamDistOverride(null);
  resetCamPhi();
  setPlayerFrozen(false);
  const cb = _onDone; _onDone = null;
  if (done) cb?.();
}

// Quitter le niveau pendant la cinématique : nettoie sans activer le module.
export function stopOpticModule() {
  if (_rig) _finish(false);
  _clearHint();
}
