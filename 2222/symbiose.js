// La quête du mécano à l'océan (30/12, PLATEAU.md, chantier 8) : il donne deux spores, on les plante au jardin, on
// récolte, on revient le voir. C'est le tuto de la symbiose. Ici l'étape seulement ; la table guidée et les appels
// du jardin sont dans minigames/spores.js, le don, l'appel et la récompense du mécano dans mecano.js.
import { isSonarCollected, markSonarCollected } from './idle.js';
import { save } from './saveManager.js';
import { currentLevel } from './levelManager.js';

const STAGES = ['plant', 'grow', 'back', 'done'];
export const QUEST_SPORES = [0, 3];              // Éther et Mousse
export const QUEST_GROW   = 20;                  // s, au lieu de 4 min : on attend devant
export const QUEST_REWARD = { bacterie: 6 };     // la recette du Planeur

export const questStage = () => STAGES.findLast(s => isSonarCollected(`symbiose:${s}`)) ?? null;
export function setQuestStage(s) { markSonarCollected(`symbiose:${s}`); save(currentLevel); }
