export let tokens = 100000000;
let _peakTokens = 100000000;

// ── DÉBLOCAGE PORTAILS ────────────────────────────────────────────────────────
// Coût pour voyager VERS le niveau d'index N (one-time unlock)
const PORTAL_PRICES = [0, 5_000, 30_000, 150_000, 750_000, 3_000_000, 2_000_000];
//                    0  1      2       3         4         5           6=runner

let _unlockedLevels = new Set([0]);  // level 0 toujours accessible

export function isLevelUnlocked(idx)      { return idx === 0 || _unlockedLevels.has(idx); }
export function getPortalUnlockPrice(idx) { return PORTAL_PRICES[idx] ?? Infinity; }
export function getUnlockedLevels()       { return [..._unlockedLevels]; }
export function initUnlockedLevels(arr)   { _unlockedLevels = new Set(arr ?? [0]); }

export function unlockLevel(idx) {
  if (_unlockedLevels.has(idx)) return true;
  const price = PORTAL_PRICES[idx] ?? Infinity;
  if (!spendTokens(price)) return false;
  _unlockedLevels.add(idx);
  return true;
}

export function addTokens(n) {
  tokens += n * activeMultiplier * _sporeMult * (1 + _runnerBonus);
  if (tokens > _peakTokens) _peakTokens = tokens;
}

// Revenu passif (cubes) — spore mult plafonné via sqrt, pas de step combo
export function addTokensPassive(n) {
  tokens += n * Math.sqrt(_sporeMult) * (1 + _runnerBonus);
  if (tokens > _peakTokens) _peakTokens = tokens;
}

export function spendTokens(n) {
  if (tokens < n) return false;
  tokens -= n;
  return true;
}

export function addTokensFlat(n) {
  tokens += n;
  if (tokens > _peakTokens) _peakTokens = tokens;
}

export function getTokens() { return tokens; }
export function getPeakTokens() { return _peakTokens; }

// ── ACTIVE MULTIPLIER (step buff) ─────────────────────────────────────────────
let activeMultiplier = 1;
let multiplierTimer  = 0;
export function getMultiplicateur()  { return activeMultiplier; }
export function getMultiplierTimer() { return multiplierTimer; }

// ── SHOP STATE ────────────────────────────────────────────────────────────────
export let isShopOpen = false;
export function setShopOpen(v) { isShopOpen = v; }

// ── UPGRADES ──────────────────────────────────────────────────────────────────
export const upgrades = {
  extraJumps:         0,
  dashCooldownLevel:  0,
  jumpCubes:          0,
  dashCubes:          0,
  jumpCubeLevel:      0,
  dashCubeLevel:      0,
  glide:              false,
  cameraZoom:         0,   // niveaux débloqués (max 3)
  cameraZoomActive:   0,   // niveau actuellement actif (0..cameraZoom)
  fps:                0,   // 0=non acheté, 1=acheté+inactif, 2=acheté+actif
  wireframe:          0,   // 0=non acheté, 1=acheté+inactif, 2=acheté+actif
  startSpeedLevel:    0,   // +4 u/s à SPEED_START par niveau
  runnerSpeed:        0,   // +4 u/s à SPEED_MAX par niveau
  lateralSpeed:       0,   // +1.5 u/s de vitesse latérale par niveau
  candyRateLevel:     0,   // ×1.5 sur BASE_CANDY_RATE par niveau
  bonusPerLapLevel:   0,   // ×1.5 sur BONUS_PER_LAP par niveau
  shieldRuns:         0,   // courses restantes avec bouclier (consommable)
};

const BASE_PRICES = {
  glide: 2500,
};

// ── BONUS MULTIPLICATEUR DES CIRCUITS ────────────────────────────────────────
// Défini après chaque course, proportionnel aux laps courus. S'estompe dans le temps.
const BONUS_PER_LAP          = 0.05;
const BONUS_DURATION_PER_LAP = 120;  // secondes de bonus par lap accompli
let _runnerBonus      = 0;
let _runnerBonusTimer = 0;

export function resetGame() {
  tokens = 10000000000;
  _peakTokens = 10000000000;
  _unlockedLevels = new Set([0]);
  Object.assign(upgrades, {
    extraJumps: 0, dashCooldownLevel: 0,
    jumpCubes: 0, dashCubes: 0,
    jumpCubeLevel: 0, dashCubeLevel: 0,
    glide: false, cameraZoom: 0, cameraZoomActive: 0,
    fps: 0, wireframe: 0,
    startSpeedLevel: 0, runnerSpeed: 0, lateralSpeed: 0,
    candyRateLevel: 0, bonusPerLapLevel: 0, shieldRuns: 0,
  });
  localStorage.removeItem('runner_record_0');
  localStorage.removeItem('runner_record_1');
  refreshRunnerPassive();
}

export function _restoreFromSave(data) {
  if (data.tokens != null) tokens = data.tokens;
  if (data.peakTokens != null) _peakTokens = data.peakTokens;
  else if (data.tokens != null) _peakTokens = data.tokens;
  if (data.upgrades) Object.assign(upgrades, data.upgrades);
  initUnlockedLevels(data.unlockedLevels ?? [0]);
  refreshRunnerPassive();
}

// Réinitialise le bonus (appelé au reset jeu ou au chargement de save)
export function refreshRunnerPassive() {
  _runnerBonus = 0; _runnerBonusTimer = 0;
}

// Appelé par le runner à la fin de chaque course
// score = laps parcourus (float, ex: 3.7), bonusPerLapLevel multiplie amplitude ET durée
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
export function activateTokensMult(m, d) { _sporeMult = m; _sporeMultTimer = d; }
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
  if (id === 'startSpeedLevel')  return Math.round(Math.max(200, _peakTokens * 0.287 * Math.pow(1.149, upgrades.startSpeedLevel)));
  if (id === 'runnerSpeed')      return Math.round(Math.max(200, _peakTokens * 0.287 * Math.pow(1.149, upgrades.runnerSpeed)));
  if (id === 'lateralSpeed')     return Math.round(Math.max(200, _peakTokens * 0.287 * Math.pow(1.149, upgrades.lateralSpeed)));
  if (id === 'candyRateLevel')   return Math.round(5000  * Math.pow(4, upgrades.candyRateLevel));
  if (id === 'bonusPerLapLevel') return Math.round(4000  * Math.pow(4, upgrades.bonusPerLapLevel));
  if (id === 'shieldRun')    return Math.max(2000,  Math.floor(_peakTokens * 0.08));
  if (id === 'fps')        return 10000000;
  if (id === 'wireframe')  return 30000000;
  if (id === 'cameraZoom') return upgrades.cameraZoom >= 3 ? Infinity : Math.round(2500000 * Math.pow(10, upgrades.cameraZoom));

  return BASE_PRICES[id] ?? Infinity;
}

export function buyUpgrade(id, levelOverride = {}) {
  const price = getUpgradePrice(id, levelOverride);
  if (!spendTokens(price)) return false;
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
  if (id === 'candyRateLevel')   { upgrades.candyRateLevel++; }
  if (id === 'bonusPerLapLevel') { upgrades.bonusPerLapLevel++; }
  if (id === 'shieldRun')        { upgrades.shieldRuns++; }
  if (id === 'cameraZoom' && upgrades.cameraZoom < 3) { upgrades.cameraZoom++; upgrades.cameraZoomActive = upgrades.cameraZoom; }
  if (id === 'fps')       { upgrades.fps = 2; }
  if (id === 'wireframe')  { upgrades.wireframe  = 2; }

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
