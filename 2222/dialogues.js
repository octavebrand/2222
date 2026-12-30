// Point d'entrée de tous les textes narratifs du jeu. Les textes eux-mêmes
// vivent dans 2222/dialogues/, un fichier par niveau (dans l'ordre de l'histoire :
// forest, ocean, mountains, space, island, desert, city), plus antenna.js
// (transmissions, Veillée) et common.js (interface, monologues génériques).
// Pour réécrire un texte : ouvrir le fichier du niveau, rien d'autre à toucher.
// Ce fichier ne fait que rassembler les morceaux sous les noms que le reste du
// jeu importe (DIALOGUES, MONOLOGUES, SONAR_FIXED…).
// (Les menus HTML dynamiques comme director.js/NPC Directeur restent dans leur
// fichier — texte trop entrelacé avec la logique des boutons pour être extrait
// proprement.)
import { LV } from './levelIds.js';
import * as forest from './dialogues/forest.js';
import * as ocean from './dialogues/ocean.js';
import * as island from './dialogues/island.js';
import * as mountains from './dialogues/mountains.js';
import * as space from './dialogues/space.js';
import * as desert from './dialogues/desert.js';
import * as city from './dialogues/city.js';
import * as common from './dialogues/common.js';

const LEVELS = { forest, ocean, island, mountains, space, desert, city };
const merge = key => Object.assign({}, ...Object.values(LEVELS).map(l => l[key] ?? {}));

// ── PNJ — texte affiché via openDialogue(), npc.js ───────────────────────────
export const DIALOGUES = merge('DIALOGUES');

// ── NOMS DES PNJ — ceux qui ne sont pas en dur dans leur niveau
export const NAMES = { ...merge('NAMES'), ...common.NAMES };

// ── MONOLOGUES — voix off déclenchées via triggerMonologue() ─────────────────
export const MONOLOGUES = { ...merge('MONOLOGUES'), ...common.MONOLOGUES };

// ── VESTIGES — stèles (makeMonolith) ──────────
export const VESTIGES = merge('VESTIGES');

// ── SONAR — par niveau : fixed (initSonar nodes), nodes (addSonarTextNodes),
// completion (9e node, débloque le monde suivant). Island et mountains n'ont
// pas de sonar (relevés photo).
const SONAR_LEVELS = { forest, ocean, space, desert, city };
export const SONAR_FIXED      = Object.fromEntries(Object.entries(SONAR_LEVELS).map(([k, l]) => [k, l.SONAR.fixed]));
export const SONAR_NODES      = Object.fromEntries(Object.entries(SONAR_LEVELS).map(([k, l]) => [k, l.SONAR.nodes]));
export const SONAR_COMPLETION = Object.fromEntries(Object.entries(SONAR_LEVELS).map(([k, l]) => [k, l.SONAR.completion]));

// ── SPHÈRE ROUGE — une réplique par niveau, npc.js/makeRedBall(x, z, levelIndex) ─
// Tableau indexé par LEVELS[] (levelManager.js) ; null = pas de sphère sur ce
// niveau. Sonde de reconnaissance envoyée avant que le monde ne redevienne
// habitable ; mise hors service depuis, elle erre. La course-poursuite (race.js)
// ne se déclenche que sur ocean — voir RACE_ENABLED_LEVELS, npc.js.
// levelAntenna : pas encore câblée — plateforme ronde bound=23, alors que race.js
// clampe ses cibles de poursuite à ±60 (indépendant du bound du niveau), la sonde
// sortirait de la plateforme dans le vide.
export const SPHERE_ROUGE_LINES = [];
for (const [name, l] of Object.entries(LEVELS)) SPHERE_ROUGE_LINES[LV[name.toUpperCase()]] = l.SPHERE_ROUGE;
for (const lv of [LV.RUNNER, LV.CAVE, LV.ANTENNA, LV.RESTAURANT]) SPHERE_ROUGE_LINES[lv] = null;
export const SPHERE_CADEAU = { [LV.FOREST]: forest.SPHERE_CADEAU }; // réplique du cadeau, par niveau
export const SPHERE_DEPART = forest.SPHERE_DEPART;

// ── RELEVÉS PHOTO — island et mountains (minigames/photo.js) ─────────────────
export const RELEVE = { ...mountains.RELEVE, ...island.RELEVE, ui: common.RELEVE_UI };

export const RABATTEUR = ocean.RABATTEUR;
// Visites guidées (cinematics/tour.js) : forest et ocean ici, le plateau dans PLATEAU.visite.
export const VISITE = { forest: forest.VISITE, ocean: ocean.VISITE, ui: common.VISITE_UI };
export const TUTORIAL = { ...forest.TUTORIAL, ...mountains.TUTORIAL };
export const MISC     = { ...common.MISC, ...city.MISC };

export { TRAVEL, RACE_LOBBY, RAIL, INVENTORY, MECANO, LOOKS, WALKMAN, LOADING, CREATOR } from './dialogues/common.js';
export { GARDEN } from './dialogues/ocean.js';
export { ENSEIGNES, PUBS } from './dialogues/city.js';
export { CAPSULES } from './dialogues/island.js';
export { PLATEAU } from './dialogues/plateau.js';
// Mode de tir : textes de l'île, plus Pluie infinie (mission 7), propre à la montagne.
export const ISLAND_SHOOTER = { ...island.ISLAND_SHOOTER, missions: { ...island.ISLAND_SHOOTER.missions, 7: mountains.STATION.mission } };
export const STATION = mountains.STATION;
export const SOURCE_PUB = mountains.SOURCE_PUB;
export { ARIA, SEANCE } from './dialogues/space.js';
export { ANTENNA_TRANSMISSIONS, TRANSMISSION_UI, TRANSMISSION_SCENES, VEILLEE, OBSERVATOIRE } from './dialogues/antenna.js';
