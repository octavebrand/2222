import { getData, getPeakData, upgrades, _restoreFromSave, getUnlockedLevels, getVisitedLevels,
         getGauge, getGaugeMax, getTransmissionCount, getSonarCollected, getSphereLoreSeen } from './idle.js';
import { getCubeCountsByLevel } from './factories.js';

const KEY     = 'softbody_save';
const VERSION = 2;

// v1 → v2 : insertion de level9 (île déserte) à l'index 6 dans LEVELS[] —
// tout indice de niveau persisté >= 6 doit être décalé de +1 pour continuer
// à pointer vers le bon niveau (lobby 6→7, runner 7→8, caverne 8→9, antenne 9→10).
function _migrateLevelIndex(n) {
  return (typeof n === 'number' && n >= 6) ? n + 1 : n;
}

function _migrateV1(data) {
  data.currentLevel = _migrateLevelIndex(data.currentLevel);
  if (Array.isArray(data.unlockedLevels)) data.unlockedLevels = data.unlockedLevels.map(_migrateLevelIndex);
  if (Array.isArray(data.visitedLevels))  data.visitedLevels  = data.visitedLevels.map(_migrateLevelIndex);
  if (data.levels && typeof data.levels === 'object') {
    const migrated = {};
    for (const [k, v] of Object.entries(data.levels)) migrated[_migrateLevelIndex(Number(k))] = v;
    data.levels = migrated;
  }
  data.version = VERSION;
  return data;
}

let _explorationMode = false;
export function setExplorationMode(v) { _explorationMode = v; }
export function isExplorationMode()   { return _explorationMode; }

export function save(currentLevel) {
  const payload = {
    version: VERSION,
    data: getData(),
    peakData: getPeakData(),
    gauge: getGauge(),
    gaugeMax: getGaugeMax(),
    transmissionCount: getTransmissionCount(),
    sonarCollected: getSonarCollected(),
    sphereLoreSeen: getSphereLoreSeen(),
    unlockedLevels: getUnlockedLevels(),
    visitedLevels:  getVisitedLevels(),
    upgrades: { ...upgrades },
    runner: {
      record0: parseFloat(localStorage.getItem('runner_record_0') || '0'),
      record1: parseFloat(localStorage.getItem('runner_record_1') || '0'),
    },
    currentLevel,
    levels: getCubeCountsByLevel(),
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
    if (data.version === 1) data = _migrateV1(data);
    if (data.version !== VERSION) return null;
    return data;
  } catch {
    return null;
  }
}

export function applyLoad(data) {
  _restoreFromSave(data);
  if (data.runner?.record0) localStorage.setItem('runner_record_0', String(data.runner.record0));
  if (data.runner?.record1) localStorage.setItem('runner_record_1', String(data.runner.record1));
}

export function deleteSave() {
  localStorage.removeItem(KEY);
}
