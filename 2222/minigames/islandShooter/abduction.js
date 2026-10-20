// Cinématique d'enlèvement (mission 3, l'arène) : une soucoupe descend du ciel au-dessus
// du joueur, un rayon de lumière l'aspire, l'écran blanchit et on coupe sur l'arène.
// Jouée à chaque lancement (choix du 17/10), courte : ~4,5 s. Vue à la 3e personne : on
// voit le personnage monter dans le rayon.
import * as THREE from 'three';
import { scene, renderer } from '../../world.js';
import { getPlayer, setPlayerFrozen, setCamPhi, resetCamPhi, setCamDistOverride } from '../../player.js';
import { playTone, playNoise } from '../../audio/sfx.js';
import { audioManager } from '../../audio/AudioManager.js';
import { makeSaucer, animateSaucer } from './units.js';

const DESCEND = 1.8, BEAM_AT = 2.0, LIFT_AT = 2.4, FLASH_AT = 3.9, END = 4.5;
const HOVER = 11;

let _s = null, _t = 0, _from = null, _to = null, _flash = null, _onDone = null, _raf = 0, _last = 0, _y0 = 0;

export function playAbduction(onDone) {
  if (_s) return; // déjà en cours : la radio reste à portée pendant la cinématique
  _onDone = onDone; _t = 0;
  // Appelée au clic sur « écouter » : c'est le seul moment où le navigateur accepte de capturer
  // la souris ; elle le reste jusque dans l'arène (sans manette branchée).
  if (![...(navigator.getGamepads?.() ?? [])].some(g => g?.connected)) {
    try { renderer.domElement.requestPointerLock()?.catch?.(() => {}); } catch {}
  }
  const p = getPlayer().position;
  _y0 = p.y;
  setPlayerFrozen(true);
  // Caméra reculée et plus haute : à hauteur du personnage, la soucoupe sortait du cadre par le haut.
  setCamDistOverride(20);
  setCamPhi(0.32);
  _s = makeSaucer();
  _from = new THREE.Vector3(p.x + 25, p.y + 45, p.z + 30);
  _to = new THREE.Vector3(p.x, p.y + HOVER, p.z);
  _s.g.position.copy(_from);
  scene.add(_s.g);
  _flash = document.createElement('div');
  Object.assign(_flash.style, { position: 'fixed', inset: '0', background: '#F4FBFF', opacity: '0', zIndex: '9000',
    pointerEvents: 'none', transition: 'opacity .5s ease-in' });
  document.body.appendChild(_flash);
  audioManager.fadeOut(1.5);
  // Bourdonnement de la soucoupe, qui monte en approchant.
  playTone(55, { dur: DESCEND + 0.6, vol: 0.18, type: 'sawtooth', to: 80, cutoff: 400 });
  playNoise(300, { dur: DESCEND, vol: 0.08, to: 900, q: 2 });
  _last = performance.now();
  _raf = requestAnimationFrame(_tick);
}

function _tick(now) {
  const dt = Math.min(0.05, (now - _last) / 1000); _last = now;
  _t += dt;
  const p = getPlayer().position;
  const u = Math.min(1, _t / DESCEND), e = 1 - Math.pow(1 - u, 3);
  _s.g.position.lerpVectors(_from, _to, e);
  _s.g.position.y += Math.sin(_t * 3) * 0.15;
  animateSaucer(_s, _t, _t > FLASH_AT - 0.4);
  if (_t >= BEAM_AT && !_s.beam.visible) {
    _s.beam.visible = true;
    playTone(220, { dur: 2, vol: 0.1, type: 'sine', to: 1760 });
    playNoise(1500, { dur: 2, vol: 0.06, to: 4000, q: 3 });
  }
  if (_s.beam.visible) {
    const h = _s.g.position.y - 1 - (p.y - 0.2);
    _s.beam.scale.set(1 + Math.sin(_t * 20) * 0.03, Math.max(0.1, h), 1 + Math.sin(_t * 20) * 0.03);
    _s.beam.material.opacity = 0.25 + Math.sin(_t * 14) * 0.06;
  }
  // Aspiré : il monte en accélérant vers l'émetteur.
  if (_t >= LIFT_AT) {
    const k = Math.min(1, (_t - LIFT_AT) / (FLASH_AT - LIFT_AT));
    p.y = _y0 + k * k * (HOVER - 1.5);
  }
  if (_t >= FLASH_AT && _flash.style.opacity === '0') _flash.style.opacity = '1';
  if (_t >= END) { _finish(); return; }
  _raf = requestAnimationFrame(_tick);
}

function _finish() {
  cancelAnimationFrame(_raf);
  _s.g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  scene.remove(_s.g);
  _s = null;
  setCamDistOverride(null);
  resetCamPhi();
  const cb = _onDone; _onDone = null;
  cb?.();
  // Le blanc s'efface une fois l'arène chargée (le fondu de loadLevel prend le relais).
  const f = _flash; _flash = null;
  setTimeout(() => { f.style.transition = 'opacity .8s'; f.style.opacity = '0'; setTimeout(() => f.remove(), 900); }, 900);
}
