// Calendrier d'événements — déterministe, sans aucune UI. Deux horloges :
// - le MOMENT dans la journée vient du soleil VISIBLE (sky.js/dayTime) : c'est
//   le seul indice donné au joueur, qui peut donc apprendre l'heure d'un
//   événement en observant le ciel. `getDayPhase()` de worldClock ne
//   conviendrait pas — worldTime est désynchronisé du soleil (desert
//   repositionne dayTime à son chargement), l'événement tomberait à une heure
//   apparente aléatoire.
// - le JOUR vient de l'horloge globale (worldClock) : invisible, il avance
//   aussi pendant l'absence, donc le joueur ne peut jamais prédire la date.
// Les deux n'ont pas la même origine : une fenêtre peut rarement se faire
// couper par un changement de jour. À revoir si ça se voit en jeu.
import { dayTime, CYCLE } from './sky.js';
import { getWorldDay } from './worldClock.js';
import { LV } from './levelIds.js';
import { isSonarCollected } from './idle.js';
import { getMeteo } from './inventory.js';

function _phase() { return (dayTime % CYCLE) / CYCLE; }

// everyDays / offset : le jour N porte l'événement si (N - offset) % everyDays === 0.
// Prendre des périodes premières entre elles quand il y aura plusieurs
// événements — leurs coïncidences resteront rares, donc remarquables.
//
// from / to : fenêtre dans la journée, en phase 0..1 (0 = aube, 0.5 = plein
// jour, 0.75+ = nuit — cf. les keyframes de sky.js). CYCLE vaut 300 s :
// une fenêtre de 0.22 dure environ 65 s, le double la nuit (cycleDt, sky.js).
// Une fenêtre à cheval sur minuit (from > to) n'est pas gérée — aucun
// événement n'en a besoin pour l'instant.
// Jours pluvieux partagés entre weatherRain et weatherRainDusk : les deux
// tombent le même jour partout, seule la fenêtre dans la journée diffère
// selon que le niveau a un soleil mobile ou figé (voir weatherRainDusk).
const RAIN_DAYS = { everyDays: 4, offset: 2 };

const EVENTS = {
  // Tous les matins : everyDays 1 rend `offset` sans effet. L'événement devient
  // un rythme que le joueur peut apprendre — reste à découvrir qu'il faut être
  // dans le désert, et à l'aube.
  // Fenêtre réduite au tiers en passant de tous les 3 jours à tous les jours :
  // même temps de pluie sur la durée, mais réparti en averses plus courtes.
  sporeRain: { everyDays: 1, offset: 0, from: 0.00, to: 0.075 },

  // Averse atmosphérique (rain.js), pas un collectible — fenêtre large (50% de
  // la journée, ~2,5 min) plutôt qu'un pic court : c'est un temps qui s'installe,
  // pas un rendez-vous à guetter seconde par seconde. sporeRain tombant tous
  // les jours, une fenêtre weatherRain finira toujours par en chevaucher une —
  // des spores qui tombent sous une vraie pluie, tant mieux.
  // Pour les niveaux à soleil mobile (island).
  weatherRain: { ...RAIN_DAYS, from: 0.15, to: 0.65 },

  // Désert : une averse d'une minute, à midi, un jour sur trois — la verdure jaillit (levels/desertLook.js), et c'est de jour
  // que c'est beau. `whole` : décidée à l'ouverture de la fenêtre, puis tenue jusqu'au bout, sinon un changement de jour
  // (l'horloge du monde n'est pas calée sur le soleil visible) l'arrêtait à mi-pousse ou la lançait pour quelques secondes.
  desertRain: { everyDays: 3, offset: 1, from: 0.44, to: 0.64, whole: true },

  // Même pluie, pour city (ville) — dont le ciel est figé en permanence au
  // crépuscule (lockDayTime(DUSK_TIME) dans son load(), DUSK_TIME = 0.71×CYCLE,
  // jamais libéré tant qu'on y est). Une fenêtre normale ne matcherait jamais :
  // celle-ci n'a besoin que d'englober 0.71, sa largeur n'a pas de sens ici —
  // la phase ne bouge pas pendant la visite, seul `getWorldDay()` continue
  // d'avancer, donc la pluie dure jusqu'au bout du jour pluvieux, pas d'une
  // fenêtre à l'autre.
  weatherRainDusk: { ...RAIN_DAYS, from: 0.69, to: 0.73 },
};

// Niveaux où rain.js peut être piloté par le calendrier — Montagne
// n'en fait partie : sa pluie est permanente, gérée dans son propre
// load()/unload(), sans lien avec le calendrier ni avec le parapluie magique.
const WEATHER_LEVELS      = new Set([LV.ISLAND]); // soleil mobile — forest suit sa musique, cf getMusicRainTrack
const WEATHER_DUSK_LEVELS = new Set([LV.CITY]); // soleil figé, cf weatherRainDusk

// Quel événement pluie s'applique à ce niveau, ou null si aucun. Point d'entrée
// unique pour main.js (déclenchement) ET shop.js (le parapluie ne fait rien
// hors d'un niveau à météo) — éviter que les deux dupliquent ces listes.
// customMusic : le joueur a choisi une autre musique au Dock. Un level dont la
// pluie suit sa musique (MUSIC_RAIN) retombe alors sur le calendrier normal —
// sans ça il ne pleuvrait plus jamais pendant la session.
export function getRainEventForLevel(levelIndex, customMusic = false) {
  if (customMusic && MUSIC_RAIN[levelIndex])  return 'weatherRain';
  if (levelIndex === LV.DESERT)            return 'desertRain';
  if (WEATHER_DUSK_LEVELS.has(levelIndex)) return 'weatherRainDusk';
  if (WEATHER_LEVELS.has(levelIndex))      return 'weatherRain';
  return null;
}

// Forêt — pas de calendrier : il pleut pendant forest-2.mp3, le morceau
// « pluie » de sa playlist (forest.mp3 ne colle pas à la pluie). La playlist
// alterne les deux, donc il pleut environ une fois sur deux. main.js pose une
// bruine sur les premières/dernières secondes du morceau, en transition.
const MUSIC_RAIN = { [LV.FOREST]: '/audio/forest-2.mp3' };
export function getMusicRainTrack(levelIndex) { return MUSIC_RAIN[levelIndex] ?? null; }

// Montagne (mountains.js) — jamais pilotée par le calendrier : pluie PERMANENTE jusqu'à ce que
// la mission Pluie infinie arrête la station météo (RAIN_STOPPED, posé par la cinématique de
// la première victoire), puis le temps choisi au pupitre de la tour (soleil, pluie, brume, orage).
export const RAIN_STOPPED = 'station:pluie';
export function getMountainWeather() { return isSonarCollected(RAIN_STOPPED) ? getMeteo() : 'pluie'; }
export function mountainRains() { const w = getMountainWeather(); return w === 'pluie' || w === 'orage'; }

// Le parapluie n'a d'effet que là où il y a une pluie à inverser — un
// événement calendaire, la pluie musicale de la forêt, ou la montagne : il n'est en vente
// qu'une fois la station arrêtée (mecano.js), et il y fait revenir la pluie.
export function isUmbrellaEligible(levelIndex) {
  return getRainEventForLevel(levelIndex) !== null || getMusicRainTrack(levelIndex) !== null
      || levelIndex === LV.MOUNTAINS;
}

const _held = {}; // événements `whole` : la décision prise à l'ouverture de leur fenêtre
export function isEventActive(id) {
  const e = EVENTS[id];
  if (!e) return false;
  const phase = _phase();
  if (phase < e.from || phase >= e.to) { delete _held[id]; return false; }
  const today = (getWorldDay() - e.offset) % e.everyDays === 0;
  return e.whole ? (_held[id] ??= today) : today;
}

// 0 → 1 sur la durée de la fenêtre : permet de faire enfler puis retomber
// l'intensité au lieu de démarrer et couper net.
export function getEventProgress(id) {
  const e = EVENTS[id];
  if (!e || !isEventActive(id)) return 0;
  return (_phase() - e.from) / (e.to - e.from);
}
