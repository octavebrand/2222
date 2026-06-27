import { getTokens, getPeakTokens, upgrades, _restoreFromSave, getUnlockedLevels } from './idle.js';
import { getCubeCountsByLevel } from './factories.js';

const KEY     = 'softbody_save';
const VERSION = 1;

let _explorationMode = false;
export function setExplorationMode(v) { _explorationMode = v; }
export function isExplorationMode()   { return _explorationMode; }

export function save(currentLevel) {
  const data = {
    version: VERSION,
    tokens: getTokens(),
    peakTokens: getPeakTokens(),
    unlockedLevels: getUnlockedLevels(),
    upgrades: { ...upgrades },
    runner: {
      record0: parseFloat(localStorage.getItem('runner_record_0') || '0'),
      record1: parseFloat(localStorage.getItem('runner_record_1') || '0'),
    },
    currentLevel,
    levels: getCubeCountsByLevel(),
    npc:    {},
  };
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function hasSave() {
  return !!localStorage.getItem(KEY);
}

export function loadSave() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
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
