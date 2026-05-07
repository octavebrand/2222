import { renderer, scene, camera, H, rr, isFreeSpot, occupiedPositions } from './world.js';
import { updateDayNight, clouds, ambLight }      from './sky.js';
import { movePlayer, applyCamera,
         animatePlayerBob, getPlayer,
         setGameStarted }                        from './player.js';
import { updateNPCProximity, updateNPCs,
         danceMode }                             from './npc.js';
import { updateStreaks }                          from './streaks.js';
import { loadLevel, nextLevel, prevLevel, currentLevel } from './levelManager.js';
import { spawnAllPortals, updatePortals }                from './portals.js';
import { updateLevel2 }                                  from './levels/level2.js';
import { animateBirds, animateMoutons }                  from './levels/level3.js';
import { animateMedusas, animateFilaments,
         animateOceanFloor }                             from './levels/level4.js';
import { animateCity, animatePetals }                   from './levels/level5.js';
import { animatePool }                                   from './levels/level6.js';
import { animateRunner, isRaceOver }                     from './minigames/runner/index.js';
import { updatePriest }                                  from './priest.js';
import { updateBeat, beatSin }                   from './beat.js';
import { cueManager }                            from './audio/CueManager.js';
import { animateVegetation }                     from './vegetation.js';
import { getCandies, getMultiplicateur, getMultiplierTimer, updateIdle,
         getSteps, upgrades }                        from './idle.js';
import { updateFactories }                           from './factories.js';
import { initShop, openShop, closeShop }             from './shop.js';

window._renderer  = renderer;
window._loadLevel = loadLevel;

// ── ÉCRAN D'ACCUEIL ───────────────────────────────────────────────────────────
const introEl = document.getElementById('intro-screen');
document.querySelectorAll('.level-dot').forEach(dot => {
  dot.addEventListener('click', () => {
    const index = parseInt(dot.dataset.level);
    introEl.style.display = 'none';
    setGameStarted();
    loadLevel(index).then(() => {
      spawnAllPortals(scene, H, rr, isFreeSpot, occupiedPositions);
    });
  });
});

// ── SHOP ──────────────────────────────────────────────────────────────────────
initShop();

window.addEventListener('keydown', e => {
  if (e.code === 'Tab') {
    e.preventDefault();
    const open = document.getElementById('shop').style.display === 'block';
    if (open) closeShop(); else openShop();
  }
  if (e.code === 'BracketLeft')  prevLevel();
  if (e.code === 'BracketRight') nextLevel();
});

let prevT         = 0;
let prevDanceMode = false;

function loop(t) {
  requestAnimationFrame(loop);
  const dt  = Math.min((t - prevT) / 1000, .05);
  const now = t / 1000;
  prevT = t;

  updateIdle(dt);
  updateFactories(dt, now);
  updateBeat(dt);
  cueManager.update(dt);

  if (currentLevel !== 7) movePlayer(dt);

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
  updatePortals(playerPos, currentLevel, (levelIndex) => loadLevel(levelIndex), dt);
  if (currentLevel === 1) updateLevel2(dt, playerPos);
  updatePriest(dt, playerPos);
  if (currentLevel === 2) { animateBirds(dt); animateMoutons(dt, now); }
  if (currentLevel === 3) { animateMedusas(now); animateFilaments(); animateOceanFloor(now); }
  if (currentLevel === 4) { animateCity(now); animatePetals(dt, now); }
  updateNPCs(dt, now, playerPos);
  updateNPCProximity();

  if (currentLevel === 7) { animateRunner(dt, now); if (isRaceOver) loadLevel(6); }

  updateDayNight(dt);
  if (currentLevel === 5) { animatePool(now, playerPos, dt); }
  ambLight.intensity *= 0.65;

  clouds.forEach(c => {
    c.position.x += c.userData.speed * dt;
    if (c.position.x > 150) c.position.x = -150;
  });

  document.getElementById('candies-count').textContent =
    String(Math.floor(getCandies())).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const multi   = getMultiplicateur();
  const mtime   = getMultiplierTimer();
  const multiEl = document.getElementById('multi-display');
  if (multi > 1) { multiEl.textContent = `×${multi}  ·  ${Math.ceil(mtime)}s`; multiEl.style.display = ''; }
  else           { multiEl.style.display = 'none'; }
  const s       = getSteps();
  const stepsEl = document.getElementById('steps-count');
  if (s > 0) { stepsEl.textContent = `${String(s).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ✦`; stepsEl.style.display = ''; }
  else       { stepsEl.style.display = 'none'; }

  updateStreaks(dt);
  document.getElementById('crosshair').style.display = upgrades.fps === 2 ? 'block' : 'none';
  if (currentLevel !== 7) applyCamera();
  renderer.render(scene, camera);
}

requestAnimationFrame(loop);
