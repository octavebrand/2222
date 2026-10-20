// Cinématique du voyage dans le temps (mission 4, le glacier), sur le modèle de
// l'enlèvement de l'arène (abduction.js) : jouée à chaque lancement, ~4,6 s, vue à la
// 3e personne pour voir le personnage au milieu du phénomène.
//   la radio accroche une fréquence impossible (glissando qui descend), une horloge
//   s'allume au sol autour du joueur et tourne à l'envers ; ses cadrans montent en
//   tunnel de plus en plus vite, le ciel rembobine ses jours et ses nuits, la poussière
//   remonte vers le ciel, les couleurs se vident ; le champ s'ouvre, flash blanc, et
//   on coupe sur la montagne enneigée.
// back : le retour vers l'île, plus court (~2,4 s), l'horloge repart dans le bon sens.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, renderer, camera } from '../../world.js';
import { dayTime, setDayTime, CYCLE } from '../../sky.js';
import { getPlayer, setPlayerFrozen, setCamPhi, resetCamPhi, setCamDistOverride } from '../../player.js';
import { playTone, playNoise } from '../../audio/sfx.js';
import { audioManager } from '../../audio/AudioManager.js';

const DIAL_N = 7, DIAL_R = 3.4, DUST_N = 500;
const GO   = { end: 4.6, flash: 4.0, rise: 0.6, warp: 3.3, rewind: 160 };
const BACK = { end: 2.4, flash: 1.8, rise: 0.2, warp: 1.3, rewind: 0 };

let _g = null, _dials = [], _dust = null, _flash = null, _onDone = null, _raf = 0, _last = 0, _t = 0, _T = GO;
let _back = false, _day0 = 0, _fov0 = 75, _tickT = 0, _base = new THREE.Vector3();

// Un cadran : anneau fin et douze graduations (les heures plus longues), en une géométrie.
function _dialGeo() {
  const parts = [new THREE.TorusGeometry(DIAL_R, 0.05, 6, 64).rotateX(Math.PI / 2)];
  for (let k = 0; k < 12; k++) {
    const a = k / 12 * Math.PI * 2, l = k % 3 ? 0.35 : 0.7;
    parts.push(new THREE.BoxGeometry(0.07, 0.04, l).translate(0, 0, DIAL_R - 0.25 - l / 2).rotateY(a));
  }
  // Une aiguille.
  parts.push(new THREE.BoxGeometry(0.08, 0.04, DIAL_R * 0.7).translate(0, 0, DIAL_R * 0.35));
  const g = mergeGeometries(parts.map(p => p.toNonIndexed()));
  parts.forEach(p => p.dispose());
  return g;
}

function _dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const ctx = c.getContext('2d'), g = ctx.createRadialGradient(8, 8, 0, 8, 8, 7.5);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 16, 16);
  return new THREE.CanvasTexture(c);
}

export function playTimeTravel(onDone, { back = false } = {}) {
  if (_g) return; // déjà en cours : la radio reste à portée pendant la cinématique
  _onDone = onDone; _back = back; _T = back ? BACK : GO; _t = 0; _tickT = 0;
  // Appelée au clic sur « écouter » : seul moment où le navigateur accepte de capturer la souris.
  if (!back && ![...(navigator.getGamepads?.() ?? [])].some(g => g?.connected)) {
    try { renderer.domElement.requestPointerLock()?.catch?.(() => {}); } catch {}
  }
  const p = getPlayer().position;
  _base.copy(p);
  setPlayerFrozen(true);
  setCamDistOverride(14);
  setCamPhi(0.28);
  _day0 = dayTime; _fov0 = camera.fov;

  _g = new THREE.Group();
  const geo = _dialGeo();
  for (let k = 0; k < DIAL_N; k++) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: k % 2 ? 0x9FF4FF : 0xFFF4D8, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending }));
    _g.add(m); _dials.push(m);
  }
  // Poussière (sable de l'île à l'aller, neige au retour) qui remonte vers le ciel : le temps rembobine.
  const pos = new Float32Array(DUST_N * 3);
  for (let i = 0; i < DUST_N; i++) {
    const a = Math.random() * 6.28, r = 1.5 + Math.random() * 12;
    pos.set([Math.sin(a) * r, Math.random() * 3, Math.cos(a) * r], i * 3);
  }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  _dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: _dotTexture(), color: back ? 0xFFFFFF : 0xF2DDB0, size: 0.22, transparent: true,
    opacity: 0.9, depthWrite: false }));
  _g.add(_dust);
  _g.position.copy(p);
  scene.add(_g);

  _flash = document.createElement('div');
  Object.assign(_flash.style, { position: 'fixed', inset: '0', background: '#EEF8FF', opacity: '0', zIndex: '9000',
    pointerEvents: 'none', transition: 'opacity .5s ease-in' });
  document.body.appendChild(_flash);
  audioManager.fadeOut(1.2);
  // La radio décroche : une fréquence qui glisse vers le grave, du souffle qui monte.
  playTone(back ? 300 : 1800, { dur: _T.warp, vol: 0.08, type: 'sawtooth', to: back ? 1800 : 120, cutoff: 2600 });
  playNoise(back ? 3000 : 400, { dur: _T.flash, vol: 0.07, to: back ? 400 : 5000, q: 1.5 });
  _last = performance.now();
  _raf = requestAnimationFrame(_tick);
}

function _tick(now) {
  const dt = Math.min(0.05, (now - _last) / 1000); _last = now;
  _t += dt;
  const T = _T, u = Math.min(1, _t / T.flash), dir = _back ? 1 : -1;
  // Horloge : les cadrans s'allument, montent en tunnel autour du joueur et tournent de plus en plus vite.
  const climb = Math.max(0, _t - T.rise) / (T.flash - T.rise);
  _dials.forEach((d, k) => {
    d.material.opacity = Math.min(0.85, _t * 1.4 - k * 0.12) * (1 - Math.max(0, _t - T.flash) * 2);
    d.position.y = 0.05 + k * climb * climb * 2.6;
    d.scale.setScalar(1 + k * 0.08 + climb * 0.4);
    d.rotation.y += dir * dt * (0.6 + 9 * u * u) * (k % 2 ? 1.3 : 1);
  });
  // Tic-tac qui s'accélère (aigu à l'aller, grave au retour).
  if ((_tickT -= dt) <= 0) {
    _tickT = Math.max(0.045, 0.5 * (1 - u) ** 1.6);
    playTone(_back ? 900 : 2200, { dur: 0.03, vol: 0.06, type: 'square', to: _back ? 700 : 1800 });
  }
  const arr = _dust.geometry.attributes.position.array;
  for (let i = 0; i < DUST_N; i++) {
    arr[i * 3 + 1] += dt * (1 + 18 * u * u) * (0.5 + (i % 7) / 7);
    if (arr[i * 3 + 1] > 30) arr[i * 3 + 1] = 0;
  }
  _dust.geometry.attributes.position.needsUpdate = true;
  // Le ciel rembobine (l'île seulement : le glacier a son ciel figé).
  if (T.rewind) setDayTime(((dayTime - dt * T.rewind * u * u * 2) % CYCLE + CYCLE) % CYCLE);
  // Les couleurs se vident, puis le champ s'ouvre d'un coup avant le flash.
  renderer.domElement.style.filter = `saturate(${(1 - 0.85 * u).toFixed(3)}) contrast(${(1 + 0.25 * u).toFixed(3)})`;
  const w = Math.max(0, (_t - T.warp) / (T.flash - T.warp));
  camera.fov = _fov0 + 45 * w * w; camera.updateProjectionMatrix();
  if (_t >= T.flash && _flash.style.opacity === '0') {
    _flash.style.opacity = '1';
    playTone(70, { dur: 1.2, vol: 0.3, type: 'sine', to: 28 });
    playNoise(1200, { dur: 0.8, vol: 0.14, to: 200, q: 0.7 });
  }
  if (_t >= T.end) { _finish(); return; }
  _raf = requestAnimationFrame(_tick);
}

function _finish() {
  cancelAnimationFrame(_raf);
  _g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } });
  scene.remove(_g);
  _g = null; _dials = []; _dust = null;
  renderer.domElement.style.filter = '';
  camera.fov = _fov0; camera.updateProjectionMatrix();
  if (_T.rewind) setDayTime(_day0);
  setCamDistOverride(null);
  resetCamPhi();
  if (_back) setPlayerFrozen(false);   // à l'aller, la mission le libère une fois sur le glacier
  const cb = _onDone; _onDone = null;
  cb?.();
  // Le blanc s'efface une fois le niveau chargé (le fondu de loadLevel prend le relais).
  const f = _flash; _flash = null;
  setTimeout(() => { f.style.transition = 'opacity .9s'; f.style.opacity = '0'; setTimeout(() => f.remove(), 1000); }, 900);
}
