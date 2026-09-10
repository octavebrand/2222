import { renderer, scene, camera, H, rr, isFreeSpot, occupiedPositions } from './world.js';
import { updateDayNight, clouds, ambLight }      from './sky.js';
import { movePlayer, applyCamera,
         animatePlayerBob, getPlayer,
         setGameStarted, setVelocityY,
         updateGamepadMenuNav }                  from './player.js';
import { triggerMonologue, updateMonologue } from './monologue.js';
import { updateNPCProximity, updateNPCs,
         danceMode,
         openDialogueRaw, closeDialogue }        from './npc.js';
import { updateStreaks }                          from './streaks.js';
import { loadLevel, nextLevel, prevLevel, currentLevel, getLastMainLevel } from './levelManager.js';
import { spawnAllPortals, updatePortals, setActiveLevel as _setActiveLevel,
         refreshPortalLocks, getLockedPortalHint } from './portals.js';
import { updateLevel2 }                                  from './levels/level2.js';
import { animateBirds, animateMoutons }                  from './levels/level3.js';
import { animateMedusas, animateFilaments,
         animateOceanFloor }                             from './levels/level4.js';
import { updateSpores, FARM_POS }                        from './minigames/spores.js';
import { animateCity, animatePetals, updateRestaurantDoor } from './levels/level5.js';
import { animateDesert, updateDesertQuest }              from './levels/level6.js';
import { animateIsland }                                 from './levels/level9.js';
import { animateRunner, isRaceOver }                     from './minigames/runner/index.js';
import { animateCave8 }                                  from './levels/level8.js';
import { animate as animateAntenna, exitObservatory }   from './levels/levelAntenna.js';
import { animate as animateNeon }                        from './levels/level7.js';
import { animate as animateRestaurant }                  from './levels/levelRestaurant.js';
import { triggerPulse, updateSonar }                     from './minigames/sonar.js';
import { updateBeat, beatSin }                   from './beat.js';
import { cueManager }                            from './audio/CueManager.js';
import { animateVegetation }                     from './vegetation.js';
import { getData, getMultiplicateur, getMultiplierTimer, getRunnerBonus, updateIdle,
         upgrades, resetGame, unlockLevel, initUnlockedLevels,
         getSporeMultiplier, getSporeMultTimer,
         getSpeedBuff, getSpeedBuffTimer,
         getJumpBuff, getJumpBuffTimer,
         markLevelVisited, getVisitedLevels,
         getGauge, getGaugeMax, getTransmissionCount, isShopOpen, isObservatoryOpen }  from './idle.js';
import { updateFactories, restoreFactories, resetFactories } from './factories.js';
import { initShop, openShop, closeShop }             from './shop.js';
import { initRunnerShop, closeRunnerShop, isRunnerShopOpen } from './minigames/runner/shop.js';
import { hasSave, loadSave, applyLoad, save, deleteSave,
         setExplorationMode, isExplorationMode }       from './saveManager.js';

window._renderer  = renderer;
window._loadLevel = loadLevel;

// ── DÉBLOCAGE PORTAILS ────────────────────────────────────────────────────────
const _LEVEL_NAMES = ['forêt', 'espace', 'madère', 'abysses', 'piscine', 'ville', 'île', 'neon'];

function _onTryUnlock(targetLevel, price) {
  const name   = _LEVEL_NAMES[targetLevel] ?? `niveau ${targetLevel + 1}`;
  const fmtPx  = price.toLocaleString('fr-FR');
  openDialogueRaw('portail',
    `<em>${name}</em> — ${fmtPx} DATA<br><br>` +
    `<button onclick="window._portalYes(${targetLevel})">oui</button>` +
    `&nbsp;&nbsp;<button onclick="window._portalNo()">non</button>`
  );
}

window._portalYes = (targetLevel) => {
  if (unlockLevel(targetLevel)) {
    refreshPortalLocks(getLastMainLevel());
    save(currentLevel);
    closeDialogue();
  } else {
    openDialogueRaw('portail', 'données insuffisantes');
    setTimeout(closeDialogue, 2200);
  }
};
window._portalNo = () => closeDialogue();

// ── ÉCRAN D'ACCUEIL ───────────────────────────────────────────────────────────
const introEl   = document.getElementById('intro-screen');
const menuView  = document.getElementById('menu-view');
const levelView = document.getElementById('level-view');
const settingsView   = document.getElementById('settings-view');
const btnContinue    = document.getElementById('btn-continue');
const btnNewGame     = document.getElementById('btn-new-game');
const btnExploration = document.getElementById('btn-exploration');
const btnBack        = document.getElementById('btn-back');
const btnSettings    = document.getElementById('btn-settings');
const btnSettingsBack = document.getElementById('btn-settings-back');
const btnCRT         = document.getElementById('btn-crt');

const _saved = hasSave() ? loadSave() : null;
let _pendingMode = 'new'; // 'new' | 'continue' | 'exploration'

function _showLevelView() {
  menuView.style.display  = 'none';
  levelView.style.display = 'flex';
  _updateLevelDots();
}

function _updateLevelDots() {
  document.querySelectorAll('.level-dot').forEach(dot => {
    const level = parseInt(dot.dataset.level);
    let clickable = false;
    if (_pendingMode === 'exploration') {
      clickable = true;
    } else if (_pendingMode === 'new') {
      clickable = level === 0 || level === 10;
    } else if (_pendingMode === 'continue' && _saved) {
      const visited  = _saved.visitedLevels  ?? _saved.unlockedLevels ?? [0];
      clickable = visited.includes(level) || level === 0;
    }
    dot.style.opacity      = clickable ? '1' : '0.22';
    dot.style.cursor       = clickable ? 'pointer' : 'default';
    dot.style.pointerEvents = clickable ? 'all' : 'none';
  });
}
function _showMenuView() {
  levelView.style.display   = 'none';
  settingsView.style.display = 'none';
  menuView.style.display    = 'flex';
}
function _showSettingsView() {
  menuView.style.display    = 'none';
  settingsView.style.display = 'flex';
}

// ── POLICE ────────────────────────────────────────────────────────────────────
document.body.classList.add('font-press');

// ── MODE CRT 240p ─────────────────────────────────────────────────────────────
let _crtMode = localStorage.getItem('crt') === '1';

function _updateCRTBtn() {
  if (btnCRT) btnCRT.textContent = _crtMode ? '240p · activé' : '240p · désactivé';
}

function _updateFilter() {
  renderer.domElement.style.filter = (_crtMode && currentLevel === 5)
    ? 'contrast(0.95) saturate(1.1) brightness(1.45)'
    : 'contrast(1.10) saturate(1.0)';
}

function _applyCRT(on) {
  _crtMode = on;
  localStorage.setItem('crt', on ? '1' : '0');
  if (on) {
    renderer.setPixelRatio(1);
    renderer.setSize(320, 240);
    camera.aspect = 320 / 240;
    document.body.classList.add('crt-mode');
  } else {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    document.body.classList.remove('crt-mode');
  }
  _updateFilter();
  camera.updateProjectionMatrix();
  _updateCRTBtn();
}

if (_crtMode) _applyCRT(true);
_updateCRTBtn();

function _startGame(levelIndex, savedLevelCounts = null) {
  introEl.style.display = 'none';
  setGameStarted();
  markLevelVisited(levelIndex);
  loadLevel(levelIndex).then(() => {
    // Pré-enregistre TOUS les NPC connus (tous levels) pour que les portails les évitent,
    // quelle que soit le level de départ. isFreeSpot(x,z,10) garantit 10u d'exclusion.
    const _NPC_POSITIONS = [
      // Level 2
      { x: -20, z: -22 },  // WireMind
      { x:   8, z:   6 },  // Cage (CAGE_CX, CAGE_CZ)
      { x: -38, z:  38 },  // RedBall
      // Level 3
      { x:  18, z:  12 },  // Vieillard
      // Level 4 — farm creatures
      ...FARM_POS.map(([x, z]) => ({ x, z })),
      { x: -30, z: -24 },  // Parieur (pacte)
      // Level 5
      { x: -18, z: -20 },  // Droid
      { x:  10, z: -26 },  // Restaurant (bâtiment-vitrine)
      // Level 6
      { x: -28, z: -22 },  // Riad NPC (RIAD)
      { x:  58, z:  62 },  // Cave NPC (CAVE) — hors portée portails mais on l'ajoute
      { x: -50, z:   8 },  // Voyageur 1
      { x:  38, z: -34 },  // Voyageur 2
      { x:   2, z:  52 },  // Voyageur 3
      { x: -24, z:  46 },  // Voyageur 4
      { x:  48, z:  18 },  // Voyageur 5
      { x: -58, z: -20 },  // Voyageur 6
      { x:  16, z: -54 },  // Voyageur 7
      // Level 7
      { x:   0, z:  -5 },  // Directeur de course
    ];
    _NPC_POSITIONS.forEach(p => occupiedPositions.push(p));
    spawnAllPortals(scene, H, rr, isFreeSpot, occupiedPositions);
    _setActiveLevel(currentLevel, getLastMainLevel());  // applique couleurs/locks après spawn
    if (savedLevelCounts) restoreFactories(savedLevelCounts);
  });
}

function _applyExplorationPreset() {
  upgrades.extraJumps        = 12;
  upgrades.dashCooldownLevel = 12;
  upgrades.glide             = true;
  document.getElementById('hud').style.display = 'none';
  initUnlockedLevels([0, 1, 2, 3, 4, 5, 6, 7]);  // tous les portails ouverts en exploration
}

if (_saved && btnContinue) btnContinue.style.display = 'block';

btnContinue?.addEventListener('click', () => {
  _pendingMode = 'continue';
  _showLevelView();
});

btnNewGame?.addEventListener('click', () => {
  _pendingMode = 'new';
  _showLevelView();
});

btnExploration?.addEventListener('click', () => {
  _pendingMode = 'exploration';
  _showLevelView();
});

btnBack?.addEventListener('click', _showMenuView);
btnSettings?.addEventListener('click', _showSettingsView);
btnSettingsBack?.addEventListener('click', _showMenuView);
btnCRT?.addEventListener('click', () => _applyCRT(!_crtMode));

document.querySelectorAll('.level-dot').forEach(dot => {
  dot.addEventListener('click', () => {
    const index = parseInt(dot.dataset.level);
    if (_pendingMode === 'continue') {
      if (_saved) applyLoad(_saved);
      _startGame(index, _saved?.levels ?? {});
    } else if (_pendingMode === 'exploration') {
      setExplorationMode(true);
      resetGame();
      resetFactories();
      _startGame(index);
      _applyExplorationPreset();
    } else {
      deleteSave();
      resetGame();
      resetFactories();
      _startGame(index);
      // DEV TEMPORAIRE — à retirer avant mise en prod : évite de reprogresser à chaque test
      upgrades.extraJumps        = 10;
      upgrades.dashCooldownLevel = 10;
      upgrades.glide             = true;
    }
  });
});

// ── SHOP ──────────────────────────────────────────────────────────────────────
initShop();
initRunnerShop();

window.addEventListener('keydown', e => {
  if (e.code === 'KeyF' && e.metaKey) {
    e.preventDefault();
    if (!document.fullscreenElement) document.documentElement.requestFullscreen();
    else document.exitFullscreen();
  }

  if (e.code === 'Tab') {
    e.preventDefault();
    if (isRunnerShopOpen()) closeRunnerShop();
    if (isShopOpen) closeShop();
    if (isObservatoryOpen) exitObservatory();
  }

  if (e.code === 'BracketLeft')  prevLevel();
  if (e.code === 'BracketRight') nextLevel();

  if (e.code === 'KeyE') {
    const nearNPC = document.getElementById('proximity-hint')?.classList.contains('visible');
    if (!nearNPC) {
      const p = getPlayer().position;
      triggerPulse(p.x, p.z);
    }
  }
});

const _fmtI = n => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

let prevT         = 0;
let prevDanceMode = false;
let _prevLevel    = -1;
let _gpSelectWas  = false;

setInterval(() => { if (!isExplorationMode()) save(currentLevel); }, 30_000);

function loop(t) {
  requestAnimationFrame(loop);
  const dt  = Math.min((t - prevT) / 1000, .05);
  const now = t / 1000;
  prevT = t;

  if (currentLevel !== _prevLevel) { _prevLevel = currentLevel; _updateFilter(); }

  updateIdle(dt);
  updateMonologue(dt);
  updateFactories(dt, now);
  updateBeat(dt);
  cueManager.update(dt);

  updateGamepadMenuNav(dt);
  if (currentLevel !== 8) movePlayer(dt);

  const _gp    = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected) ?? null;
  const gpSel  = !!(_gp?.buttons[8]?.pressed);
  if (gpSel && !_gpSelectWas && introEl.style.display === 'none') {
    if (!isExplorationMode()) save(currentLevel);
    introEl.style.display = 'flex';
  }
  _gpSelectWas = gpSel;

  // Animations beat — seulement en danceMode
  if (danceMode) {
    animatePlayerBob(dt);
    animateVegetation();
    scene.fog.far  = 140 + beatSin() * 18;
    scene.fog.near = 40  + beatSin() * 6;
    ambLight.color.setHex(0xFF8844);
  } else if (prevDanceMode) {
    // Retour au fog stable — seulement à la transition
    scene.fog.far  = 140;
    scene.fog.near = 40;
  }
  prevDanceMode = danceMode;

  const playerPos = getPlayer().position;
  updatePortals(playerPos, currentLevel, (levelIndex) => { markLevelVisited(levelIndex); loadLevel(levelIndex); }, _onTryUnlock, dt);
  // Indices 1 et 3 inversés après swap level2/level4 :
  if (currentLevel === 1) { animateMedusas(now); animateFilaments(); animateOceanFloor(now); updateSpores(dt, playerPos); updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); }  // level4.js à l'index 1
  if (currentLevel === 3) { updateLevel2(dt, playerPos); updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); }  // level2.js à l'index 3
  if (currentLevel === 2) { animateBirds(dt); animateMoutons(dt, now); updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); }
  // Indices 4 et 5 inversés après swap level5/level6 :
  if (currentLevel === 4) { animateDesert(dt); updateDesertQuest(playerPos); updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); }  // level6.js (piscine) à l'index 4
  if (currentLevel === 5) { animateCity(dt, now); animatePetals(dt, now); updateSonar(dt, playerPos.x, playerPos.z, playerPos.y); updateRestaurantDoor(dt, playerPos); }          // level5.js (ville) à l'index 5
  updateNPCs(dt, now, playerPos);
  updateNPCProximity();

  if (currentLevel === 0) updateSonar(dt, playerPos.x, playerPos.z, playerPos.y);
  if (currentLevel === 8) { animateRunner(dt, now); if (isRaceOver) loadLevel(getLastMainLevel()); }
  if (currentLevel === 7) animateNeon(dt);
  if (currentLevel === 9) animateCave8(getPlayer(), setVelocityY, dt);
  if (currentLevel === 10) animateAntenna(dt);
  if (currentLevel === 11) animateRestaurant(dt, now);

  if (currentLevel !== 9 && currentLevel !== 10 && currentLevel !== 11) {
    updateDayNight(dt);
    ambLight.intensity *= 0.65;
  }
  if (currentLevel === 6) animateIsland();

  clouds.forEach(c => {
    c.position.x += c.userData.speed * dt;
    if (c.position.x > 150) c.position.x = -150;
  });

  document.getElementById('tokens-count').textContent = _fmtI(getData());
  const _g  = getGauge();
  const _gm = getGaugeMax();
  const _tc = getTransmissionCount();
  document.getElementById('gauge-fill-bar').style.width = `${Math.min(100, (_g / _gm) * 100).toFixed(1)}%`;
  document.getElementById('gauge-label').textContent    = _tc >= 10 ? '✓' : '';
  const multi   = getMultiplicateur();
  const mtime   = getMultiplierTimer();
  const multiEl = document.getElementById('multi-display');
  if (multi > 1) { multiEl.textContent = `×${multi}  ·  ${Math.ceil(mtime)}s`; multiEl.style.display = ''; }
  else           { multiEl.style.display = 'none'; }
  const rb      = getRunnerBonus();
  const rbEl    = document.getElementById('runner-bonus');
  if (rb > 0) { rbEl.textContent = `+${Math.round(rb * 100)}%`; rbEl.style.display = ''; }
  else        { rbEl.style.display = 'none'; }

  const _fmtBuff = s => s >= 3600 ? `${Math.floor(s/3600)}h${Math.floor((s%3600)/60)}m`
                      : s >= 60   ? `${Math.floor(s/60)}m${Math.ceil(s%60)}s`
                      :             `${Math.ceil(s)}s`;
  const sporeBufEl = document.getElementById('spore-buff-display');
  const buffParts  = [];
  const sm = getSporeMultiplier(), st = getSporeMultTimer();
  if (sm > 1) buffParts.push(`⚗ ×${sm}  ·  ${_fmtBuff(st)}`);
  const sp = getSpeedBuff(), spt = getSpeedBuffTimer();
  if (sp > 1) buffParts.push(`⚡ ×${sp.toFixed(1)}  ·  ${_fmtBuff(spt)}`);
  if (getJumpBuff()) buffParts.push(`↑↑  ·  ${_fmtBuff(getJumpBuffTimer())}`);
  if (buffParts.length) { sporeBufEl.textContent = buffParts.join('   '); sporeBufEl.style.display = ''; }
  else                  { sporeBufEl.style.display = 'none'; }

  updateStreaks(dt);
  document.getElementById('crosshair').style.display = upgrades.fps === 2 ? 'block' : 'none';
  if (currentLevel !== 8) applyCamera(dt);
  renderer.render(scene, camera);
}

requestAnimationFrame(loop);
