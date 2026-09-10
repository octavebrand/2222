export let data  = 0;
let _peakData    = 0;

// ── JAUGE DE SIGNAL ───────────────────────────────────────────────────────────
export let gauge          = 0;
let _gaugeMax             = 2400;
let _transmissionCount    = 0;

// ── NODES SONAR COLLECTÉS (persistance cross-level) ───────────────────────────
let _sonarCollected = new Set();
export function markSonarCollected(text) { if (text) _sonarCollected.add(text); }
export function isSonarCollected(text)   { return !!text && _sonarCollected.has(text); }
export function getSonarCollected()      { return [..._sonarCollected]; }
export function initSonarCollected(arr)  { _sonarCollected = new Set(arr ?? []); }

// ── SPHÈRE ROUGE — niveaux (index LEVELS[]) où son dialogue a déjà été vu ──────
// getSphereLoreStage() = nombre de niveaux vus, utilisable pour gater du contenu
// futur (ex : révélation finale une fois tous les niveaux racontés).
let _sphereLoreSeen = new Set();
export function markSphereLoreSeen(idx)  { if (idx != null) _sphereLoreSeen.add(idx); }
export function isSphereLoreSeen(idx)    { return _sphereLoreSeen.has(idx); }
export function getSphereLoreSeen()      { return [..._sphereLoreSeen]; }
export function getSphereLoreStage()     { return _sphereLoreSeen.size; }
export function initSphereLoreSeen(arr)  { _sphereLoreSeen = new Set(arr ?? []); }

export function getGauge()             { return gauge; }
export function getGaugeMax()          { return _gaugeMax; }
export function getTransmissionCount() { return _transmissionCount; }
export function canTransmit()          { return _transmissionCount < 10 && gauge >= _gaugeMax; }

export function transmit() {
  if (!canTransmit()) return 0;
  addDataFlat(gauge);
  gauge = 0;
  _transmissionCount++;
  _gaugeMax = Math.round(2400 * Math.pow(1.5, _transmissionCount));
  return _transmissionCount;
}

// ── DÉBLOCAGE PORTAILS ────────────────────────────────────────────────────────
const PORTAL_PRICES = [0, 5_000, 30_000, 150_000, 750_000, 3_000_000, 1_500_000, 2_000_000];
//                    0  1      2       3         4         5           6=île      7=runner

let _unlockedLevels = new Set([0]);
let _visitedLevels  = new Set([0]);

export function isLevelUnlocked(_idx)     { return true; }
export function getPortalUnlockPrice(idx) { return PORTAL_PRICES[idx] ?? Infinity; }
export function getUnlockedLevels()       { return [..._unlockedLevels]; }
export function initUnlockedLevels(arr)   { _unlockedLevels = new Set(arr ?? [0]); }
export function getVisitedLevels()        { return [..._visitedLevels]; }
export function markLevelVisited(idx)     { _visitedLevels.add(idx); }
export function initVisitedLevels(arr)    { _visitedLevels = new Set(arr ?? [0]); }

export function unlockLevel(idx) {
  if (_unlockedLevels.has(idx)) return true;
  const price = PORTAL_PRICES[idx] ?? Infinity;
  if (!spendData(price)) return false;
  _unlockedLevels.add(idx);
  return true;
}

export function addData(n) {
  const amount = n * activeMultiplier * _sporeMult * (1 + _runnerBonus);
  gauge = Math.max(0, Math.min(_gaugeMax, gauge + amount));
}

export function addDataPassive(n) {
  const amount = n * Math.sqrt(_sporeMult) * (1 + _runnerBonus);
  gauge = Math.max(0, Math.min(_gaugeMax, gauge + amount));
}

export function spendData(n) {
  if (data < n) return false;
  data -= n;
  return true;
}

export function addDataFlat(n) {
  data += n;
  if (data > _peakData) _peakData = data;
}

export function getData()     { return data; }
export function getPeakData() { return _peakData; }

// ── ACTIVE MULTIPLIER (step buff) ─────────────────────────────────────────────
let activeMultiplier = 1;
let multiplierTimer  = 0;
export function getMultiplicateur()  { return activeMultiplier; }
export function getMultiplierTimer() { return multiplierTimer; }

// ── SHOP STATE ────────────────────────────────────────────────────────────────
export let isShopOpen = false;
export function setShopOpen(v) { isShopOpen = v; }

// ── OBSERVATOIRE (levelAntenna.js) — même rôle qu'isShopOpen : bloque le
// déplacement et force la caméra en vue libre pendant le mode planétarium.
export let isObservatoryOpen = false;
export function setObservatoryOpen(v) { isObservatoryOpen = v; }

// ── UPGRADES ──────────────────────────────────────────────────────────────────
export const upgrades = {
  extraJumps:         0,
  dashCooldownLevel:  0,
  jumpCubes:          0,
  dashCubes:          0,
  jumpCubeLevel:      0,
  dashCubeLevel:      0,
  glide:              false,
  cameraZoom:         0,
  cameraZoomActive:   0,
  fps:                0,
  wireframe:          0,
  startSpeedLevel:    0,
  runnerSpeed:        0,
  lateralSpeed:       0,
  dataRateLevel:      0,
  bonusPerLapLevel:   0,
  shieldRuns:         0,
  vortexFloor:        0, // 0 = pas acheté, 1 = acheté/off, 2 = acheté/on (cf wireframe)
};

const BASE_PRICES = {
  glide: 2500,
};

// ── BONUS MULTIPLICATEUR DES CIRCUITS ────────────────────────────────────────
const BONUS_PER_LAP          = 0.05;
const BONUS_DURATION_PER_LAP = 120;
let _runnerBonus      = 0;
let _runnerBonusTimer = 0;

export function resetGame() {
  data = 0;
  _peakData = 0;
  gauge = 0;
  _gaugeMax = 2400;
  _transmissionCount = 0;
  _sonarCollected = new Set();
  _sphereLoreSeen = new Set();
  _unlockedLevels = new Set([0]);
  _visitedLevels  = new Set([0]);
  Object.assign(upgrades, {
    extraJumps: 0, dashCooldownLevel: 0,
    jumpCubes: 0, dashCubes: 0,
    jumpCubeLevel: 0, dashCubeLevel: 0,
    glide: false, cameraZoom: 0, cameraZoomActive: 0,
    fps: 0, wireframe: 0,
    startSpeedLevel: 0, runnerSpeed: 0, lateralSpeed: 0,
    dataRateLevel: 0, bonusPerLapLevel: 0, shieldRuns: 0,
    vortexFloor: 0,
  });
  localStorage.removeItem('runner_record_0');
  localStorage.removeItem('runner_record_1');
  refreshRunnerPassive();
}

export function _restoreFromSave(save) {
  // support anciens saves avec clé "tokens"
  if (save.data    != null) data      = save.data;
  else if (save.tokens != null) data  = save.tokens;
  if (save.peakData    != null) _peakData    = save.peakData;
  else if (save.peakTokens != null) _peakData = save.peakTokens;
  if (save.gauge             != null) gauge             = save.gauge;
  if (save.gaugeMax          != null) _gaugeMax         = save.gaugeMax;
  if (save.sonarCollected)            initSonarCollected(save.sonarCollected);
  if (save.sphereLoreSeen)            initSphereLoreSeen(save.sphereLoreSeen);
  if (save.transmissionCount != null) _transmissionCount = save.transmissionCount;
  if (save.upgrades) {
    // compat: ancien nom candyRateLevel → dataRateLevel
    if (save.upgrades.candyRateLevel != null && save.upgrades.dataRateLevel == null)
      save.upgrades.dataRateLevel = save.upgrades.candyRateLevel;
    Object.assign(upgrades, save.upgrades);
  }
  initUnlockedLevels(save.unlockedLevels ?? [0]);
  initVisitedLevels(save.visitedLevels ?? save.unlockedLevels ?? [0]);
  refreshRunnerPassive();
}

export function refreshRunnerPassive() {
  _runnerBonus = 0; _runnerBonusTimer = 0;
}

export function setRunnerBonus(score) {
  const lapMult = Math.pow(1.5, upgrades.bonusPerLapLevel);
  _runnerBonus      = Math.min(2.0, score * BONUS_PER_LAP * lapMult);
  _runnerBonusTimer = score * BONUS_DURATION_PER_LAP * (1 + 0.5 * upgrades.bonusPerLapLevel);
}

export function getRunnerBonus()      { return _runnerBonus; }
export function getRunnerBonusTimer() { return _runnerBonusTimer; }

// ── SPORE BUFFS ───────────────────────────────────────────────────────────────
let _sporeMult = 1, _sporeMultTimer = 0;
let _speedBuff = 1, _speedBuffTimer = 0;
let _jumpBuff  = false, _jumpBuffTimer  = 0;
export function activateDataMult(m, d) { _sporeMult = m; _sporeMultTimer = d; }
export function activateSpeedBuff(m, d)  { _speedBuff = m; _speedBuffTimer = d; }
export function activateJumpBuff(d)      { _jumpBuff  = true; _jumpBuffTimer  = d; }
export function getSporeMultiplier()     { return _sporeMult; }
export function getSporeMultTimer()      { return _sporeMultTimer; }
export function getSpeedBuff()           { return _speedBuff; }
export function getSpeedBuffTimer()      { return _speedBuffTimer; }
export function getJumpBuff()            { return _jumpBuff ? 1 : 0; }
export function getJumpBuffTimer()       { return _jumpBuffTimer; }

export function getUpgradePrice(id, levelOverride = {}) {
  if (id === 'extraJumps')       return Math.round(50  * Math.pow(4,    upgrades.extraJumps));
  if (id === 'dashCooldown')     return Math.round(50  * Math.pow(4,    upgrades.dashCooldownLevel));
  if (id === 'jumpCube')         return Math.round(500  * Math.pow(1.15, levelOverride.jump ?? upgrades.jumpCubes)  * Math.pow(3, upgrades.jumpCubeLevel));
  if (id === 'dashCube')         return Math.round(800  * Math.pow(1.15, levelOverride.dash ?? upgrades.dashCubes)  * Math.pow(3, upgrades.dashCubeLevel));
  if (id === 'upgradeJumpCube')  return Math.round(800  * Math.pow(4,    upgrades.jumpCubeLevel));
  if (id === 'upgradeDashCube')  return Math.round(700  * Math.pow(4,    upgrades.dashCubeLevel));
  if (id === 'startSpeedLevel')  return Math.round(Math.max(200, _peakData * 0.287 * Math.pow(1.149, upgrades.startSpeedLevel)));
  if (id === 'runnerSpeed')      return Math.round(Math.max(200, _peakData * 0.287 * Math.pow(1.149, upgrades.runnerSpeed)));
  if (id === 'lateralSpeed')     return Math.round(Math.max(200, _peakData * 0.287 * Math.pow(1.149, upgrades.lateralSpeed)));
  if (id === 'dataRateLevel')    return Math.round(5000  * Math.pow(4, upgrades.dataRateLevel));
  if (id === 'bonusPerLapLevel') return Math.round(4000  * Math.pow(4, upgrades.bonusPerLapLevel));
  if (id === 'shieldRun')    return Math.max(2000,  Math.floor(_peakData * 0.08));
  if (id === 'fps')        return 10000000;
  if (id === 'wireframe')  return 30000000;
  if (id === 'vortexFloor') return 1000000;
  if (id === 'cameraZoom') return upgrades.cameraZoom >= 3 ? Infinity : Math.round(2500000 * Math.pow(10, upgrades.cameraZoom));

  return BASE_PRICES[id] ?? Infinity;
}

export function buyUpgrade(id, levelOverride = {}) {
  const price = getUpgradePrice(id, levelOverride);
  if (!spendData(price)) return false;
  if (id === 'extraJumps')      { upgrades.extraJumps++; }
  if (id === 'dashCooldown')    { upgrades.dashCooldownLevel++; }
  if (id === 'jumpCube')        { upgrades.jumpCubes++; }
  if (id === 'dashCube')        { upgrades.dashCubes++; }
  if (id === 'upgradeJumpCube') { upgrades.jumpCubeLevel++; }
  if (id === 'upgradeDashCube') { upgrades.dashCubeLevel++; }
  if (id === 'glide')           { upgrades.glide = true; }
  if (id === 'startSpeedLevel')  { upgrades.startSpeedLevel++; }
  if (id === 'runnerSpeed')      { upgrades.runnerSpeed++; }
  if (id === 'lateralSpeed')     { upgrades.lateralSpeed++; }
  if (id === 'dataRateLevel')    { upgrades.dataRateLevel++; }
  if (id === 'bonusPerLapLevel') { upgrades.bonusPerLapLevel++; }
  if (id === 'shieldRun')        { upgrades.shieldRuns++; }
  if (id === 'cameraZoom' && upgrades.cameraZoom < 3) { upgrades.cameraZoom++; upgrades.cameraZoomActive = upgrades.cameraZoom; }
  if (id === 'fps')       { upgrades.fps = 2; }
  if (id === 'wireframe')  { upgrades.wireframe  = 2; }
  if (id === 'vortexFloor') { upgrades.vortexFloor = 2; }

  return true;
}

// ── COMBO FLASH UI ────────────────────────────────────────────────────────────
const comboFlashEl = document.getElementById('combo-flash');
let flashTimer = 0;

export function showFlash(text, gold) {
  comboFlashEl.textContent = text;
  comboFlashEl.style.color = gold ? 'rgba(255, 220, 80, 0.95)' : 'rgba(255,255,255,0.85)';
  comboFlashEl.style.opacity = '1';
  flashTimer = 2.2;
}

// ── UPDATE ────────────────────────────────────────────────────────────────────
export function updateIdle(dt) {
  if (multiplierTimer > 0) {
    multiplierTimer -= dt;
    if (multiplierTimer <= 0) { multiplierTimer = 0; activeMultiplier = 1; }
  }

  if (flashTimer > 0) {
    flashTimer -= dt;
    if (flashTimer <= 0) {
      comboFlashEl.style.opacity = '0';
    }
  }

  if (_sporeMultTimer   > 0) { _sporeMultTimer   -= dt; if (_sporeMultTimer   <= 0) _sporeMult = 1; }
  if (_speedBuffTimer   > 0) { _speedBuffTimer   -= dt; if (_speedBuffTimer   <= 0) _speedBuff = 1; }
  if (_jumpBuffTimer    > 0) { _jumpBuffTimer    -= dt; if (_jumpBuffTimer    <= 0) _jumpBuff  = false; }
  if (_runnerBonusTimer > 0) { _runnerBonusTimer -= dt; if (_runnerBonusTimer <= 0) { _runnerBonusTimer = 0; _runnerBonus = 0; } }
}
