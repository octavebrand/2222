// Cinématique d'entrée du donjon (mission 2) : la radio crache un arpège de cartouche, l'image se
// pixelise de plus en plus (le rendu tombe à quelques pixels, agrandis sans lissage), on charge le
// donjon, puis l'image s'affine sur la première salle. Même effet au retour (back), vers la plage.
// ~4 s, comme l'enlèvement par la soucoupe.
import { renderer } from '../../world.js';
import { setPlayerFrozen } from '../../player.js';
import { playTone } from '../../audio/sfx.js';
import { audioManager } from '../../audio/AudioManager.js';

const OUT_T = 1.7, HOLD_MS = 900, IN_T = 1.3, MIN_RATIO = 0.035;
// Arpège en mi mineur, onde carrée (do-ré-mi de cartouche).
const NOTES = [330, 392, 494, 659, 494, 392, 330, 247, 330, 392, 494, 659, 988];

let _busy = false, _ratio = null;

// Appelé par main.js juste avant le rendu : redimensionner le canvas le vide, et fait depuis la boucle de
// l'animation (parfois après le rendu de l'image), on voyait le fond orange de la page à travers (25/10).
export function cartridgeBeforeRender() {
  if (_ratio === null) return;
  if (renderer.getPixelRatio() !== _ratio) renderer.setPixelRatio(_ratio);
  if (!_busy) _ratio = null;
}

export function playCartridge(onDone, { back = false } = {}) {
  if (_busy) return;
  _busy = true;
  const ratio0 = renderer.getPixelRatio(), canvas = renderer.domElement;
  const tint = document.createElement('div');
  Object.assign(tint.style, { position: 'fixed', inset: '0', background: '#2A0E4A', mixBlendMode: 'multiply', opacity: '0', zIndex: '8999', pointerEvents: 'none' });
  document.body.appendChild(tint);
  canvas.style.imageRendering = 'pixelated';
  setPlayerFrozen(true);
  audioManager.fadeOut(1.2);
  NOTES.forEach((f, i) => setTimeout(() => playTone(f, { dur: 0.11, vol: 0.07, type: 'square' }), i * 110));
  if (!back) setTimeout(() => playTone(82, { dur: 0.9, vol: 0.12, type: 'square', to: 41 }), NOTES.length * 110);

  const ramp = (from, to, dur, done) => {
    const t0 = performance.now();
    const step = now => {
      const u = Math.min(1, (now - t0) / 1000 / dur), e = u * u;
      // Interpolation en échelle logarithmique : la taille des pixels double à vitesse régulière.
      _ratio = Math.exp(Math.log(from) + (Math.log(to) - Math.log(from)) * (from > to ? e : 1 - (1 - u) * (1 - u)));
      tint.style.opacity = String(0.6 * (from > to ? e : 1 - u));
      if (u < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  };
  ramp(ratio0, MIN_RATIO, OUT_T, async () => {
    try { await onDone?.(); } catch (_) {}
    setTimeout(() => ramp(MIN_RATIO, ratio0, IN_T, () => {
      _ratio = ratio0;
      canvas.style.imageRendering = '';
      tint.remove();
      // Au retour, le lobby de la radio gère lui-même le gel du joueur.
      if (!back) setPlayerFrozen(false);
      _busy = false;
    }), HOLD_MS);
  });
}
