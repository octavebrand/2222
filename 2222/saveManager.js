import { getData, getPeakData, upgrades, _restoreFromSave, getUnlockedLevels, getVisitedLevels,
         unlockLevel, isLevelUnlocked,
         getGauge, getGaugeMax, getTransmissionCount, getSonarCollected, getSphereLoreSeen,
         applyOfflineHarvest, getGiftBox, getPendingCosmetics,
         getGiftOfferCounter, getGiftOfferLastRoll, isPrologueOver, getDanceRecords } from './idle.js';
import { getAllRecords, setAllRecords } from './minigames/runner/circuits.js';
import { getVeilleeRank, setVeilleeRank, getSeenEnemies, setSeenEnemies,
         getFragmentsSave, setFragmentsSave } from './minigames/veillee/defs.js';
import { getWorldTime, restoreWorldTime } from './worldClock.js';
import { getSeenMonologues, initSeenMonologues } from './monologue.js';
import { getIslandShooterSave, setIslandShooterSave } from './minigames/islandShooter/index.js';
import { STORY_ORDER } from './levelIds.js';
import { getLevelSeeds, restoreLevelSeeds } from './levelManager.js';

const KEY     = 'softbody_save';
const VERSION = 3;

// v1 → v2 : insertion de island (île déserte) à l'index 6 dans LEVELS[] —
// tout indice de niveau persisté >= 6 décalé de +1
// (lobby 6→7, runner 7→8, caverne 8→9, antenne 9→10).
function _mapV1(n) {
  return (typeof n === 'number' && n >= 6) ? n + 1 : n;
}

// v2 → v3 : retrait de level7 (lobby course) de LEVELS[] — les index >= 8
// reculent de 1 (runner 8→7, caverne 9→8, antenne 10→9, restaurant 11→10).
// L'index 7 lui-même désignait le lobby disparu : on retombe sur le lobby
// principal plutôt que d'ouvrir le runner au chargement de la partie.
function _mapV2(n) {
  if (typeof n !== 'number') return n;
  if (n === 7) return 0;
  return n >= 8 ? n - 1 : n;
}

// Tous les champs qui stockent un index de LEVELS[] doivent suivre le remap.
// sphereLoreSeen en fait partie (npc.js le remplit avec un levelIndex).
function _remapLevels(data, map, version) {
  data.currentLevel = map(data.currentLevel);
  for (const key of ['unlockedLevels', 'visitedLevels', 'sphereLoreSeen']) {
    if (Array.isArray(data[key])) data[key] = data[key].map(map);
  }
  data.version = version;
  return data;
}

let _explorationMode = false;
export function setExplorationMode(v) { _explorationMode = v; }
export function isExplorationMode()   { return _explorationMode; }

export function save(currentLevel) {
  if (_explorationMode) return; // les niveaux appellent save() directement (sonar, appareil photo)
  const payload = {
    version: VERSION,
    data: getData(),
    peakData: getPeakData(),
    gauge: getGauge(),
    gaugeMax: getGaugeMax(),
    transmissionCount: getTransmissionCount(),
    prologueOver: isPrologueOver(),
    sonarCollected: getSonarCollected(),
    sphereLoreSeen: getSphereLoreSeen(),
    unlockedLevels: getUnlockedLevels(),
    visitedLevels:  getVisitedLevels(),
    upgrades: { ...upgrades },
    runnerRecords: getAllRecords(),
    danceRecords:  getDanceRecords(),
    veilleeRank:   getVeilleeRank(),
    veilleeSeenEnemies: getSeenEnemies(),
    veilleeFragments:   getFragmentsSave(),
    islandShooter:      getIslandShooterSave(),
    currentLevel,
    worldTime:  getWorldTime(),
    lastSeenTs: Date.now(),
    giftBox:            getGiftBox(),
    pendingCosmetics:   getPendingCosmetics(),
    giftOfferCounter:   getGiftOfferCounter(),
    giftOfferLastRoll:  getGiftOfferLastRoll(),
    monologuesSeen:     getSeenMonologues(),
    levelSeeds:         getLevelSeeds(),
    npc:    {},
  };
  localStorage.setItem(KEY, JSON.stringify(payload));
}

export function hasSave() {
  return !!localStorage.getItem(KEY);
}

export function loadSave() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    let data = JSON.parse(raw);
    // Chaînage : un save v1 passe par v2 avant d'arriver en v3.
    if (data.version === 1) data = _remapLevels(data, _mapV1, 2);
    if (data.version === 2) data = _remapLevels(data, _mapV2, 3);
    if (data.version !== VERSION) return null;
    return data;
  } catch {
    return null;
  }
}

export function applyLoad(data) {
  _restoreFromSave(data);
  // Ordre de l'histoire changé depuis la save (island passée avant mountains) :
  // tout niveau situé avant un niveau déjà débloqué l'est aussi, sinon le
  // joueur resterait bloqué devant un portail fermé au milieu de sa progression.
  const last = STORY_ORDER.findLastIndex(lv => isLevelUnlocked(lv));
  for (let i = 0; i < last; i++) unlockLevel(STORY_ORDER[i]);
  initSeenMonologues(data.monologuesSeen);
  restoreLevelSeeds(data.levelSeeds);
  restoreWorldTime(data.worldTime, data.lastSeenTs);
  const elapsedRealSec = data.lastSeenTs ? Math.max(0, (Date.now() - data.lastSeenTs) / 1000) : 0;
  const harvest = applyOfflineHarvest(elapsedRealSec);
  if (data.veilleeRank) setVeilleeRank(data.veilleeRank);
  // ⚠️ TEMPORAIRE — force le rang 12 pour tester les trois zones (Antenne/
  // Matrice/Éclipse) sans avoir à les gagner une par une. À retirer une fois
  // les zones validées : demander le retrait, ou juste effacer cette ligne.
  if (import.meta.env.DEV) setVeilleeRank(12);
  if (data.veilleeSeenEnemies) setSeenEnemies(data.veilleeSeenEnemies);
  if (data.veilleeFragments) setFragmentsSave(data.veilleeFragments);
  if (data.islandShooter) setIslandShooterSave(data.islandShooter);
  if (data.runnerRecords) setAllRecords(data.runnerRecords);
  else if (data.runner) {
    // saves antérieurs au blob de records : score en tours, sans meilleur tour
    setAllRecords({ 0: { laps: data.runner.record0 ?? 0, bestLap: 0 },
                    1: { laps: data.runner.record1 ?? 0, bestLap: 0 } });
  }
  return harvest;
}

export function deleteSave() {
  localStorage.removeItem(KEY);
}
