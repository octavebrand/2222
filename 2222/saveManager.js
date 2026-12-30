import { getData, upgrades, _restoreFromSave, getUnlockedLevels, getVisitedLevels,
         unlockLevel, isLevelUnlocked, markSonarCollected,
         getGauge, getGaugeMax, getTransmissionCount, getSonarCollected, getSphereLoreSeen,
         isPrologueOver, getDiscoveredInedits } from './idle.js';
import { getAllRecords, setAllRecords } from './minigames/runner/circuits.js';
import { getVeilleeRank, setVeilleeRank, getSeenEnemies, setSeenEnemies,
         getFragmentsSave, setFragmentsSave } from './minigames/veillee/defs.js';
import { getWorldTime, restoreWorldTime } from './worldClock.js';
import { getSeenMonologues, initSeenMonologues } from './monologue.js';
import { getIslandShooterSave, setIslandShooterSave } from './minigames/islandShooter/index.js';
import { getDirectorSave, setDirectorSave } from './raceLobby.js';
import { STORY_ORDER } from './levelIds.js';
import { getLevelSeeds, restoreLevelSeeds } from './levelManager.js';
import { getInventorySave, hasMetMecano } from './inventory.js';
import { hasHarvested } from './minigames/spores.js';
import { questStage } from './symbiose.js';
import { getSondeSave, restoreSondeSave } from './avatar/index.js';

const KEY     = 'softbody_save';
// v4 (28/10) : refonte de l'économie (ECONOMIE.md). Les saves d'avant sont effacées,
// pas migrées : l'utilisateur a accepté de tout raser.
const VERSION = 4;

let _explorationMode = false;
export function setExplorationMode(v) { _explorationMode = v; }
export function isExplorationMode()   { return _explorationMode; }

export function save(currentLevel) {
  if (_explorationMode) return; // les niveaux appellent save() directement (sonar, appareil photo)
  const payload = {
    version: VERSION,
    data: getData(),
    gauge: getGauge(),
    gaugeMax: getGaugeMax(),
    transmissionCount: getTransmissionCount(),
    prologueOver: isPrologueOver(),
    sonarCollected: getSonarCollected(),
    sphereLoreSeen: getSphereLoreSeen(),
    unlockedLevels: getUnlockedLevels(),
    visitedLevels:  getVisitedLevels(),
    upgrades: { ...upgrades },
    inventory: getInventorySave(),
    sonde: getSondeSave(),
    runnerRecords: getAllRecords(),
    discoveredInedits: getDiscoveredInedits(),
    veilleeRank:   getVeilleeRank(),
    veilleeSeenEnemies: getSeenEnemies(),
    veilleeFragments:   getFragmentsSave(),
    islandShooter:      getIslandShooterSave(),
    railTuto:           getDirectorSave(),   // nom d'avant le 04/11 (tuto en course), gardé pour les saves
    currentLevel,
    worldTime:  getWorldTime(),
    lastSeenTs: Date.now(),
    monologuesSeen:     getSeenMonologues(),
    levelSeeds:         getLevelSeeds(),
    npc:    {},
  };
  localStorage.setItem(KEY, JSON.stringify(payload));
}

export function hasSave() {
  return !!loadSave();
}

export function loadSave() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (data.version === VERSION) return data;
  } catch {}
  localStorage.removeItem(KEY);
  return null;
}

export function applyLoad(data) {
  _restoreFromSave(data);
  // Ordre de l'histoire changé depuis la save (island passée avant mountains,
  // puis après space le 13/11) : tout niveau situé avant un niveau déjà
  // débloqué l'est aussi, sinon un monde resterait éteint sur la carte du
  // voyage au milieu de sa progression.
  const last = STORY_ORDER.findLastIndex(lv => isLevelUnlocked(lv));
  for (let i = 0; i < last; i++) unlockLevel(STORY_ORDER[i]);
  // Partie d'avant la quête du mécano (30/12), jardin déjà récolté : elle n'est plus proposée, son objectif compte comme fait.
  if (hasMetMecano() && !questStage() && hasHarvested()) markSonarCollected('symbiose:done');
  initSeenMonologues(data.monologuesSeen);
  restoreLevelSeeds(data.levelSeeds);
  restoreWorldTime(data.worldTime, data.lastSeenTs);
  if (data.veilleeRank) setVeilleeRank(data.veilleeRank);
  // ⚠️ TEMPORAIRE — force le rang 12 pour tester les trois zones (Antenne/
  // Matrice/Éclipse) sans avoir à les gagner une par une. À retirer une fois
  // les zones validées : demander le retrait, ou juste effacer cette ligne.
  if (import.meta.env.DEV) setVeilleeRank(12);
  if (data.veilleeSeenEnemies) setSeenEnemies(data.veilleeSeenEnemies);
  if (data.veilleeFragments) setFragmentsSave(data.veilleeFragments);
  if (data.islandShooter) setIslandShooterSave(data.islandShooter);
  setDirectorSave(data.railTuto);
  if (data.runnerRecords) setAllRecords(data.runnerRecords);
  restoreSondeSave(data.sonde);
}

export function deleteSave() {
  localStorage.removeItem(KEY);
}
