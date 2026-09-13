// Horloge globale du calendrier — indépendante du dayTime visuel de sky.js.
// dayTime peut être figé (lockDayTime, ex: level7 nuit permanente) ou sauté
// (setDayTime) pour des besoins de mise en scène ; worldTime, lui, avance en
// permanence quel que soit le niveau, et sert de base déterministe aux futurs
// événements calendaires (jour N → tel événement).
import { CYCLE } from './sky.js';

let worldTime = 0; // secondes de temps de jeu écoulées, jamais figées ni réinitialisées par un niveau

// 1h d'absence réelle = 1 jour de jeu (CYCLE secondes) — assez lent pour que
// la position lunaire reste à peu près prévisible d'une session à l'autre.
const OFFLINE_RATIO = CYCLE / 3600;

export function getWorldTime()  { return worldTime; }
export function getWorldDay()   { return Math.floor(worldTime / CYCLE); }
export function getDayPhase()   { return (worldTime % CYCLE) / CYCLE; } // 0..1

export function tickWorldClock(dt) { worldTime += dt; }

export function resetWorldTime() { worldTime = 0; }

// Appelé au chargement d'une sauvegarde : reprend le temps sauvegardé et
// ajoute le temps de jeu correspondant à l'absence réelle depuis lastSeenTs.
export function restoreWorldTime(savedTime, lastSeenTs) {
  worldTime = savedTime ?? 0;
  if (lastSeenTs) {
    const elapsedRealSec = Math.max(0, (Date.now() - lastSeenTs) / 1000);
    worldTime += elapsedRealSec * OFFLINE_RATIO;
  }
}


if (typeof window !== 'undefined') { window.__TEST_setWorldTime = t => { worldTime = t; }; } // TEMP TEST HOOK
