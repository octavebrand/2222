// Mise en scène de la fin du prologue (première arrivée dans l'océan) : la
// spirale surgit, s'emballe puis cale, et la sonde constate la perte. La perte
// elle-même (endPrologue) est appliquée par ocean.js avant d'appeler ceci, pour
// être dans la save écrite à la fin de loadLevel même si le joueur quitte ici.
import { startIntroVortex } from './introVortex.js';
import { isLevelLoading } from './levelManager.js';
import { triggerMonologue } from './monologue.js';
import { MONOLOGUES } from './dialogues.js';

const SPIN_UP_S = 1.2, STALL_S = 1.6;

export function playPowerLoss(onDone) {
  // load() tourne derrière le fondu noir de loadLevel, qui attend encore
  // l'audio : attendre la fin du chargement + le fondu (0.6s, index.html).
  const waitLoad = () => {
    if (isLevelLoading()) { requestAnimationFrame(waitLoad); return; }
    setTimeout(_run, 700, onDone);
  };
  waitLoad();
}

function _run(onDone) {
  // Au-dessus du monologue (9100) et du HUD sonar (9050) : rien ne doit traverser la panne.
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;z-index:9200;background:#000;opacity:0;' +
                     'transition:opacity .25s ease;pointer-events:none;';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:100%;';
  el.appendChild(canvas);
  document.body.appendChild(el);

  const speed = { value: 1 };
  const stop  = startIntroVortex(canvas, speed);
  requestAnimationFrame(() => { el.style.opacity = '1'; });

  const t0 = performance.now();
  const step = now => {
    const t = (now - t0) / 1000;
    speed.value = t < SPIN_UP_S
      ? 1 + 7 * (t / SPIN_UP_S)
      : Math.max(0, 8 * (1 - (t - SPIN_UP_S) / STALL_S));
    if (t < SPIN_UP_S + STALL_S) { requestAnimationFrame(step); return; }
    el.style.transition = 'opacity 1.2s ease';
    el.style.opacity = '0';
    setTimeout(() => {
      stop();
      el.remove();
      triggerMonologue(MONOLOGUES.prologue_loss, 'prologue_loss');
      onDone?.();
    }, 1200);
  };
  requestAnimationFrame(step);
}
