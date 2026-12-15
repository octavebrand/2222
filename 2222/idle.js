import { clearRecords } from './minigames/runner/circuits.js';
import { restoreInventory } from './inventory.js';

export let data  = 0;

// ── JAUGE DE SIGNAL ───────────────────────────────────────────────────────────
export let gauge          = 0;
let _gaugeMax             = 2400;
let _transmissionCount    = 0;

// ── NODES SONAR COLLECTÉS (persistance cross-level) ───────────────────────────
let _sonarCollected = new Set();
export function markSonarCollected(text) { if (text) _sonarCollected.add(text); }
export function isSonarCollected(text)   { return !!text && _sonarCollected.has(text); }
export function unmarkSonarCollected(text) { _sonarCollected.delete(text); } // dev : rejouer une cinématique (devCinematics.js)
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

// Une transmission verse en data le signal envoyé, ni plus ni moins (ECONOMIE.md).
export function transmit() {
  if (!canTransmit()) return 0;
  addDataFlat(Math.round(gauge));
  gauge = 0;
  _transmissionCount++;
  _gaugeMax = Math.round(2400 * Math.pow(1.5, _transmissionCount));
  return _transmissionCount;
}

// ── DÉBLOCAGE PORTAILS ────────────────────────────────────────────────────────
// Déblocage narratif (complétion du scan sonar de la zone), pas par coût en
// DATA — l'ancien système à tokens a été abandonné (cf. mémoire portal-progression).
let _unlockedLevels = new Set([0]);
let _visitedLevels  = new Set([0]);

export function isLevelUnlocked(idx)      { return _unlockedLevels.has(idx); }
export function getUnlockedLevels()       { return [..._unlockedLevels]; }
export function initUnlockedLevels(arr)   { _unlockedLevels = new Set(arr ?? [0]); }
export function getVisitedLevels()        { return [..._visitedLevels]; }
export function markLevelVisited(idx)     { _visitedLevels.add(idx); }
export function initVisitedLevels(arr)    { _visitedLevels = new Set(arr ?? [0]); }

export function unlockLevel(idx) {
  if (idx === undefined) return false; // storyNext() du dernier niveau de l'histoire
  if (_unlockedLevels.has(idx)) return true;
  _unlockedLevels.add(idx);
  return true;
}

// Remplit le signal (la jauge), malgré son nom : seuls le sonar et le relevé photo l'appellent.
export function addData(n) {
  gauge = Math.max(0, Math.min(_gaugeMax, gauge + n));
}

// Mode exploration : DATA illimitée, pour essayer les paysages sans compter.
// Un solde fini plutôt qu'Infinity : les prix en % de la data (paysage) deviendraient Infinity.
let _infiniteData = false;
export function setInfiniteData(v) { _infiniteData = v; if (v) data = 1e9; }

export function spendData(n) {
  if (_infiniteData) return true;
  if (data < n) return false;
  data -= n;
  return true;
}

export function addDataFlat(n) {
  data += n;
}

export function getData()     { return data; }

// ── PANNEAU OUVERT ────────────────────────────────────────────────────────────
// Le panneau du dock (shop.js) ou la table du jardin (spores.js) : le jeu
// ne prend plus les touches tant qu'il est ouvert. Le shop qui lui a donné son nom n'existe plus.
export let isShopOpen = false;
export function setShopOpen(v) { isShopOpen = v; }

// ── MODULES ET OPTIONS ────────────────────────────────────────────────────────
// Plus d'achat : les modules viendront du mécano (ECONOMIE.md). En attendant, seul
// le prologue les prête.
export const upgrades = {
  extraJumps:         0,
  dashCooldownLevel:  0,
  glide:              false,
  glidePlus:          false, // Planeur + : reprendre de l'altitude en planant (player.js)
  cameraZoom:         0,     // mis de côté (28/10) : plus rien ne le règle
  cameraZoomActive:   0,
  wireframe:          0,
  startSpeedLevel:    0,     // course : modules en attente, restent à 0
  runnerSpeed:        0,
  shieldRuns:         0,
  vortexFloor:        0, // 0 = pas acheté, 1 = acheté/off, 2 = acheté/on (cf wireframe)
  timeWatch:              false, // débloque la touche T : maintenue, avance le temps ×5 (worldClock.js)
  rainUmbrella:           false, // inverse la pluie du niveau courant — événement calendaire ou pluie permanente (mountains)
  parabole:               0,     // portée de l'Observatoire, 0 à 3 (observatory.js)
  walkman:                false, // onglet Walkman du menu Tab (walkman.js)
};

// ── PROLOGUE — saut/vitesse niveau 10 + planeur prêtés à la nouvelle partie,
// perdus à la première arrivée dans l'océan (cf ocean.js/cinematics/oceanDive.js).
const PROLOGUE_LEVEL = 10;
let _prologueOver = true;
export function isPrologueOver() { return _prologueOver; }

// Meilleurs scores de danse (forêt, minigames/dance.js), un par version du morceau.
let _danceRecords = {};
export function getDanceRecord(version)        { return _danceRecords[version] ?? 0; }
export function setDanceRecord(version, score) { _danceRecords[version] = score; }
export function getDanceRecords()              { return { ..._danceRecords }; }

// Inédits du Dock découverts (jukebox.js) : écoutés une fois au Dock de leur
// niveau d'origine, ils sont ensuite proposés dans le Dock de tous les niveaux.
let _discoveredInedits = [];
export function getDiscoveredInedits()   { return [..._discoveredInedits]; }
export function discoverInedit(slug)     { if (!_discoveredInedits.includes(slug)) _discoveredInedits.push(slug); }
export function startPrologue() {
  _prologueOver = false;
  upgrades.extraJumps        = PROLOGUE_LEVEL;
  upgrades.dashCooldownLevel = PROLOGUE_LEVEL;
  upgrades.glide             = true;
}
export function endPrologue() {
  _prologueOver = true;
  upgrades.extraJumps        = 0;
  upgrades.dashCooldownLevel = 0;
  upgrades.glide             = false;
}

export function resetGame() {
  data = 0;
  _infiniteData = false;
  gauge = 0;
  _gaugeMax = 2400;
  _transmissionCount = 0;
  _sonarCollected = new Set();
  _sphereLoreSeen = new Set();
  _unlockedLevels = new Set([0]);
  _visitedLevels  = new Set([0]);
  _prologueOver = true;
  Object.assign(upgrades, {
    extraJumps: 0, dashCooldownLevel: 0,
    glide: false, glidePlus: false, cameraZoom: 0, cameraZoomActive: 0,
    wireframe: 0,
    startSpeedLevel: 0, runnerSpeed: 0, shieldRuns: 0,
    vortexFloor: 0,
    timeWatch: false, rainUmbrella: false, parabole: 0, walkman: false,
  });
  clearRecords();
  restoreInventory(null);
  _gardenFx = {};
  _danceRecords = {};
  _discoveredInedits = [];
}

export function _restoreFromSave(save) {
  resetGame(); // un champ absent d'une vieille save ne doit pas garder la valeur de la session
  if (save.data              != null) data              = save.data;
  if (save.gauge             != null) gauge             = save.gauge;
  if (save.gaugeMax          != null) _gaugeMax         = save.gaugeMax;
  if (save.sonarCollected)            initSonarCollected(save.sonarCollected);
  if (save.sphereLoreSeen)            initSphereLoreSeen(save.sphereLoreSeen);
  if (save.transmissionCount != null) _transmissionCount = save.transmissionCount;
  _prologueOver = save.prologueOver ?? true;
  _danceRecords = { ...(save.danceRecords ?? {}) };
  _discoveredInedits = [...(save.discoveredInedits ?? [])];
  restoreInventory(save.inventory);
  if (save.upgrades) {
    for (const k of Object.keys(upgrades)) if (save.upgrades[k] != null) upgrades[k] = save.upgrades[k];
  }
  initUnlockedLevels(save.unlockedLevels ?? [0]);
  initVisitedLevels(save.visitedLevels ?? save.unlockedLevels ?? [0]);
}

// ── EFFETS DU JARDIN ──────────────────────────────────────────────────────────
// Exploration seulement : player.js et gardenFx.js les ignorent en mission.
let _speedBuff = 1, _speedBuffTimer = 0;
let _jumpBuff  = false, _jumpBuffTimer  = 0;
export function activateSpeedBuff(m, d)  { _speedBuff = m; _speedBuffTimer = d; }
export function activateJumpBuff(d)      { _jumpBuff  = true; _jumpBuffTimer  = d; }
export function getSpeedBuff()           { return _speedBuff; }
export function getSpeedBuffTimer()      { return _speedBuffTimer; }
export function getJumpBuff()            { return _jumpBuff ? 1 : 0; }
export function getJumpBuffTimer()       { return _jumpBuffTimer; }
// Effets à minuterie (gardenFx.js) : id → secondes restantes. Mini-sonde et sonde géante s'excluent.
let _gardenFx = {};
const FX_EXCLUSIVE = { mini: 'giant', giant: 'mini' };
export function activateGardenFx(id, d) { delete _gardenFx[FX_EXCLUSIVE[id]]; _gardenFx[id] = d; }
export function hasGardenFx(id)         { return (_gardenFx[id] ?? 0) > 0; }
export function getGardenFx()           { return { ..._gardenFx }; }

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
  if (flashTimer > 0) {
    flashTimer -= dt;
    if (flashTimer <= 0) {
      comboFlashEl.style.opacity = '0';
    }
  }

  for (const k in _gardenFx) if ((_gardenFx[k] -= dt) <= 0) delete _gardenFx[k];
  if (_speedBuffTimer   > 0) { _speedBuffTimer   -= dt; if (_speedBuffTimer   <= 0) _speedBuff = 1; }
  if (_jumpBuffTimer    > 0) { _jumpBuffTimer    -= dt; if (_jumpBuffTimer    <= 0) _jumpBuff  = false; }
}
