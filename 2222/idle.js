import { beatPhase } from './beat.js';

export let candies = 100000000;

export function addCandies(n) {
  candies += n * activeMultiplier * (1 + _runnerBonus);
}

export function spendCandies(n) {
  if (candies < n) return false;
  candies -= n;
  return true;
}

export function getCandies() { return candies; }

// ── STEPS ─────────────────────────────────────────────────────────────────────
export let steps = 500;
export function addSteps(n) { steps += n; }
export function getSteps()  { return steps; }
export function spendSteps(n) {
  if (steps < n) return false;
  steps -= n;
  return true;
}

// ── ACTIVE MULTIPLIER (step buff) ─────────────────────────────────────────────
let activeMultiplier = 1;
let multiplierTimer  = 0;
export function getMultiplicateur()  { return activeMultiplier; }
export function getMultiplierTimer() { return multiplierTimer; }

// ── STEP BUFFS ────────────────────────────────────────────────────────────────
export const STEP_BUFFS = [
  { id: 'mult2',    label: '×2',     multi: 2,     duration: 30,  price: 250          },
  { id: 'mult10',   label: '×10',    multi: 10,    duration: 60,  price: 2000         },
  { id: 'mult50',   label: '×50',    multi: 50,    duration: 90,  price: 10000         },
  { id: 'mult250',  label: '×250',   multi: 250,   duration: 120, price: 100000        },
  { id: 'mult1500', label: '×1500',  multi: 1500,  duration: 180, price: 1000000       },
  { id: 'multMAX',  label: '×10000', multi: 10000, duration: 300, price: 999999999999 },
];

export function buyStepUpgrade(id) {
  const buff = STEP_BUFFS.find(b => b.id === id);
  if (!buff) return false;
  if (!spendSteps(buff.price)) return false;
  activeMultiplier = buff.multi;
  multiplierTimer  = buff.duration;
  showFlash(`${buff.label}  ·  ${buff.duration}s`, true);
  return true;
}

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
  upsideDown:         0,   // 0=non acheté, 1=acheté+inactif, 2=acheté+actif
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
// Le record de course ajoute un % permanent à tous les revenus candy.
// 5% par lap de record, plafonné à +200%.
const BONUS_PER_LAP = 0.05;
let _runnerBonus = 0;

export function resetGame() {
  candies = 0;
  steps   = 0;
  Object.assign(upgrades, {
    extraJumps: 0, dashCooldownLevel: 0,
    jumpCubes: 0, dashCubes: 0,
    jumpCubeLevel: 0, dashCubeLevel: 0,
    glide: false, cameraZoom: 0, cameraZoomActive: 0,
    fps: 0, wireframe: 0, upsideDown: 0,
    startSpeedLevel: 0, runnerSpeed: 0, lateralSpeed: 0,
    candyRateLevel: 0, bonusPerLapLevel: 0, shieldRuns: 0,
  });
  localStorage.removeItem('runner_record_0');
  localStorage.removeItem('runner_record_1');
  refreshRunnerPassive();
}

export function _restoreFromSave(data) {
  if (data.candies != null) candies = data.candies;
  if (data.steps   != null) steps   = data.steps;
  if (data.upgrades)        Object.assign(upgrades, data.upgrades);
  refreshRunnerPassive();
}

export function refreshRunnerPassive() {
  const r0 = parseFloat(localStorage.getItem('runner_record_0') || '0');
  const r1 = parseFloat(localStorage.getItem('runner_record_1') || '0');
  const lapMult = Math.pow(1.5, upgrades.bonusPerLapLevel);
  _runnerBonus = Math.min(2.0, (r0 + r1) * BONUS_PER_LAP * lapMult);
}
export function getRunnerBonus() { return _runnerBonus; }
refreshRunnerPassive();

export function getUpgradePrice(id, levelOverride = {}) {
  if (id === 'extraJumps')       return Math.round(50  * Math.pow(4,    upgrades.extraJumps));
  if (id === 'dashCooldown')     return Math.round(50  * Math.pow(4,    upgrades.dashCooldownLevel));
  if (id === 'jumpCube')         return Math.round(500  * Math.pow(1.15, levelOverride.jump ?? upgrades.jumpCubes)  * Math.pow(2.5, upgrades.jumpCubeLevel));
  if (id === 'dashCube')         return Math.round(800  * Math.pow(1.15, levelOverride.dash ?? upgrades.dashCubes)  * Math.pow(2.5, upgrades.dashCubeLevel));
  if (id === 'upgradeJumpCube')  return Math.round(800  * Math.pow(3,    upgrades.jumpCubeLevel));
  if (id === 'upgradeDashCube')  return Math.round(700  * Math.pow(3,    upgrades.dashCubeLevel));
  if (id === 'startSpeedLevel')  return Math.round(600  * Math.pow(2, upgrades.startSpeedLevel) + Math.floor(candies * 0.025 * (upgrades.startSpeedLevel + 1)));
  if (id === 'runnerSpeed')      return Math.round(2000 * Math.pow(2, upgrades.runnerSpeed)      + Math.floor(candies * 0.05  * (upgrades.runnerSpeed + 1)));
  if (id === 'lateralSpeed')     return Math.round(800  * Math.pow(2, upgrades.lateralSpeed)     + Math.floor(candies * 0.03  * (upgrades.lateralSpeed + 1)));
  if (id === 'candyRateLevel')   return Math.round(8000  * Math.pow(3,   upgrades.candyRateLevel));
  if (id === 'bonusPerLapLevel') return Math.round(6000  * Math.pow(3,   upgrades.bonusPerLapLevel));
  if (id === 'shieldRun')    return Math.max(2000,  Math.floor(candies * 0.08));
  if (id === 'fps')        return 10000000;
  if (id === 'wireframe')  return 30000000;
  if (id === 'upsideDown') return 40000000;
  if (id === 'cameraZoom') return upgrades.cameraZoom >= 3 ? Infinity : Math.round(2500000 * Math.pow(10, upgrades.cameraZoom));

  return BASE_PRICES[id] ?? Infinity;
}

export function buyUpgrade(id, levelOverride = {}) {
  const price = getUpgradePrice(id, levelOverride);
  if (!spendCandies(price)) return false;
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
  if (id === 'bonusPerLapLevel') { upgrades.bonusPerLapLevel++; refreshRunnerPassive(); }
  if (id === 'shieldRun')        { upgrades.shieldRuns++; }
  if (id === 'cameraZoom' && upgrades.cameraZoom < 3) { upgrades.cameraZoom++; upgrades.cameraZoomActive = upgrades.cameraZoom; }
  if (id === 'fps')       { upgrades.fps = 2; }
  if (id === 'wireframe')  { upgrades.wireframe  = 2; }
  if (id === 'upsideDown') { upgrades.upsideDown = 2; }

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

// ── RHYTHM SYSTEM ─────────────────────────────────────────────────────────────
const SUBDIVISIONS  = 2;    // 1 = noire, 2 = croche, 4 = double croche
const BEAT_WINDOW   = 0.2; // tolérance par subdivision (resserrer si trop facile)
const KEYS_PER_STEP = 6;

let rhythmCount  = 0; // touches on-beat dans le groupe en cours
let rhythmStreak = 0; // groupes complétés (= reward du prochain groupe)

export function recordKey() {
  const phase  = (beatPhase * SUBDIVISIONS) % 1;
  const dist   = Math.min(phase, 1 - phase) / SUBDIVISIONS;
  const onBeat = dist < BEAT_WINDOW;

  if (onBeat) {
    rhythmCount++;
    if (rhythmCount >= KEYS_PER_STEP) {
      rhythmCount = 0;
      rhythmStreak++;
      addSteps(rhythmStreak);
      showFlash(`+${rhythmStreak} ✦`, true);
    } else if (rhythmStreak > 0) {
      showFlash(`♩ ${rhythmCount}`, false);
    }
  } else if (rhythmCount > 0) {
    if (rhythmStreak > 0) showFlash('↯', false);
    rhythmCount  = 0;
    rhythmStreak = 0;
  }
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

}
