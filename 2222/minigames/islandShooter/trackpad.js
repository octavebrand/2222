// Trackpad ou souris ? Le navigateur ne le dit pas (pour lui, les deux sont une « souris ») : on s'en
// approche avec deux indices et on prévient le joueur, une fois par session (demande du 27/10 : le mode
// de tir se joue à la souris ou à la manette, pas au trackpad).
//  - le défilement : un trackpad envoie de petits pas continus (Chrome/Safari : wheelDeltaY = −3 × deltaY
//    exactement ; Firefox : pixels, petites valeurs), du diagonal à deux doigts ou des pincements (ctrlKey) ;
//    une molette envoie des crans (100 ou 120, ou des lignes). Faux positifs possibles avec une molette
//    « douce » de Mac : d'où un avertissement qui conseille, sans rien bloquer.
//  - le geste : au trackpad, on tape au lieu de garder le clic enfoncé — plusieurs clics brefs d'affilée
//    sans un seul maintenu (noteClick, depuis index.js).
const WHEEL_HITS = 3, TAP_MAX = 0.15, TAPS = 4;
let _wheel = 0, _taps = 0, _warned = false;

window.addEventListener('wheel', e => {
  if (e.deltaMode !== 0 || _wheel >= WHEEL_HITS) return;
  const fine = e.wheelDeltaY !== undefined ? e.wheelDeltaY !== 0 && e.wheelDeltaY === -3 * e.deltaY : Math.abs(e.deltaY) < 50;
  if (e.ctrlKey || (e.deltaX !== 0 && e.deltaY !== 0) || fine) _wheel++;
}, { passive: true });

// held : durée du clic en secondes ; un vrai clic maintenu (verrouillage) remet le compte à zéro.
export function noteClick(held) { _taps = held < TAP_MAX ? _taps + 1 : 0; }

// Vrai une seule fois, quand un indice est réuni.
export function trackpadWarning() {
  if (_warned || (_wheel < WHEEL_HITS && _taps < TAPS)) return false;
  _warned = true;
  return true;
}
