// Bulle de texte ancrée sur un point du monde (au-dessus de la sonde par défaut),
// reprojetée à l'écran à chaque image tant qu'elle est visible.
// Même écriture partout : consignes du tuto, « Touche P… » du module optique,
// monde qui s'ouvre au voyage (worldMap.js).
import * as THREE from 'three';
import { camera } from './world.js';
import { getPlayer } from './player.js';

const _v = new THREE.Vector3();
export const aboveProbe = () => { const p = getPlayer().position; return _v.set(p.x, p.y + 2.1, p.z); };

const _shown = new Set(); // bulles visibles, sauf celles qui appellent
export const isHintShowing = own => [..._shown].some(h => h !== own);

// edge : retenue au bord de l'écran quand son point en sort sur le côté (quelqu'un qui appelle).
export function makeWorldHint(getPos = aboveProbe, { edge = false } = {}) {
  const el = document.createElement('div');
  Object.assign(el.style, {
    position: 'fixed', left: '0', top: '0', zIndex: '60', pointerEvents: 'none', whiteSpace: 'nowrap',
    fontFamily: "'Courier New', Courier, monospace", fontSize: '15px', letterSpacing: '.12em',
    color: 'rgba(200,248,255,.95)', textShadow: '0 0 10px rgba(102,232,255,.8), 0 0 3px rgba(0,0,0,.9)',
    padding: '6px 12px', border: '1px solid rgba(102,232,255,.55)', borderRadius: '4px',
    background: 'rgba(0,20,30,.45)', opacity: '0', transition: 'opacity .45s ease',
  });
  document.body.appendChild(el);
  let raf = 0, shown = false;

  function track() {
    const p = getPos().project(camera);
    // Derrière la caméra : la projection se retourne, on masque plutôt que d'afficher à l'envers.
    el.style.visibility = p.z > 1 ? 'hidden' : 'visible';
    let x = (p.x * 0.5 + 0.5) * innerWidth;
    if (edge) { const m = el.offsetWidth / 2 + 14; x = Math.max(m, Math.min(innerWidth - m, x)); }
    const y = (-p.y * 0.5 + 0.5) * innerHeight;
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    raf = requestAnimationFrame(track);
  }

  const hint = {
    setText(t) { el.textContent = t; },
    show() {
      if (shown) return;
      shown = true;
      if (!edge) _shown.add(hint);
      cancelAnimationFrame(raf);
      track();
      requestAnimationFrame(() => { if (shown) el.style.opacity = '1'; });
    },
    hide() {
      if (!shown) return;
      shown = false;
      _shown.delete(hint);
      el.style.opacity = '0';
      setTimeout(() => { if (!shown) cancelAnimationFrame(raf); }, 500);
    },
    isShown: () => shown,
    dispose() { _shown.delete(hint); cancelAnimationFrame(raf); el.remove(); },
  };
  return hint;
}
