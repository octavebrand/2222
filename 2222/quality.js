// Mode léger (paramètres) : pour les machines modestes. Résolution de rendu à 1 pixel par
// point (au lieu de 2 sur les écrans haute densité : 4 fois moins de pixels à calculer),
// pas d'ombres, moins de particules, public de l'arène moins nombreux. Réglage de l'appareil,
// pas de la partie : localStorage, comme le mode CRT. Module sans import (importable partout).
let _lite = false;
try { _lite = localStorage.getItem('lite') === '1'; } catch {}

export function isLite() { return _lite; }
export function setLite(v) {
  _lite = v;
  try { localStorage.setItem('lite', v ? '1' : '0'); } catch {}
}

export function pixelRatio() { return _lite ? 1 : Math.min(devicePixelRatio, 2); }
