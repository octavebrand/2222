// Horloge globale du calendrier — indépendante du dayTime visuel de sky.js.
// dayTime peut être figé (lockDayTime, ex: level7 nuit permanente) ou sauté
// (setDayTime) pour des besoins de mise en scène ; worldTime, lui, avance en
// permanence quel que soit le niveau, et sert de base déterministe aux futurs
// événements calendaires (jour N → tel événement).
import { CYCLE, cycleDt } from './sky.js';

let worldTime = 0; // temps de jeu écoulé (CYCLE = 1 jour ; la nuit compte moitié moins vite), jamais figées ni réinitialisées par un niveau

// 1h d'absence réelle = 1 jour de jeu (CYCLE secondes) — assez lent pour que
// la position lunaire reste à peu près prévisible d'une session à l'autre.
const OFFLINE_RATIO = CYCLE / 3600;

export function getWorldTime()  { return worldTime; }
export function getWorldDay()   { return Math.floor(worldTime / CYCLE); }
export function getDayPhase()   { return (worldTime % CYCLE) / CYCLE; } // 0..1

// Montre accélératrice (shop + touche T en jeu) : tant que la touche est
// maintenue, le temps avance ×WATCH_MULTIPLIER — pas un saut fixe, pas de
// cooldown, le joueur relâche quand il veut. setWatchActive() est appelé par
// main.js sur keydown/keyup.
const WATCH_MULTIPLIER = 5;
let _watchActive = false;

export function setWatchActive(v) { _watchActive = v; }
export function isWatchActive()   { return _watchActive; }

// Remplace un simple `worldTime += dt`. Renvoie le dt de JEU réellement
// appliqué cette frame (normal, ou ×WATCH_MULTIPLIER pendant que la montre est
// tenue) : main.js doit nourrir updateDayNight() avec CE dt, pas le dt réel,
// sinon le soleil visible n'avancerait pas au même rythme que le jour
// invisible qui défile.
export function tickWorldClock(dt) {
  const applied = _watchActive ? dt * WATCH_MULTIPLIER : dt;
  worldTime += cycleDt(worldTime, applied); // même nuit allongée que le ciel
  return applied;
}

export function resetWorldTime() { worldTime = 0; _watchActive = false; }

// Appelé au chargement d'une sauvegarde : reprend le temps sauvegardé et
// ajoute le temps de jeu correspondant à l'absence réelle depuis lastSeenTs.
export function restoreWorldTime(savedTime, lastSeenTs) {
  worldTime = savedTime ?? 0;
  _watchActive = false;
  if (lastSeenTs) {
    const elapsedRealSec = Math.max(0, (Date.now() - lastSeenTs) / 1000);
    worldTime += elapsedRealSec * OFFLINE_RATIO;
  }
}
