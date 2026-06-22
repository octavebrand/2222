import { scene, H, setWireframe, setCurrentAtmosphere } from './world.js';
import { npcs, setLevelCallbacks } from './npc.js';
import { upgrades } from './idle.js';
import { getPlayer } from './player.js';
import { setActiveLevel, setPortalsVisible } from './portals.js';
import { setFactoriesLevel } from './factories.js';
import { save, isExplorationMode } from './saveManager.js';
import { audioManager } from './audio/AudioManager.js';
import { cueManager }   from './audio/CueManager.js';
import * as level1  from './levels/level1.js';
import * as level2  from './levels/level2.js';
import * as level3  from './levels/level3.js';
import * as level4  from './levels/level4.js';
import * as level5  from './levels/level5.js';
import * as level6  from './levels/level6.js';
import * as level7  from './levels/level7.js';
import * as level8  from './levels/level8.js';
import * as runner  from './minigames/runner/index.js';

export let activeHeightFn = H;
function setHeightFn(fn) { activeHeightFn = fn ?? H; }

const LEVELS = [level1, level2, level3, level4, level5, level6, level7, runner, level8];

setLevelCallbacks(
  () => loadLevel((currentLevel + 1) % LEVELS.length),
  () => loadLevel((currentLevel - 1 + LEVELS.length) % LEVELS.length)
);

export let currentLevel = 0;
let currentModule       = null;

const fadeEl = document.getElementById('fade-overlay');

function fadeIn()  { fadeEl.style.opacity = '1'; }
function fadeOut() { fadeEl.style.opacity = '0'; }
function wait(ms)  { return new Promise(r => setTimeout(r, ms)); }

function applyAtmosphere(atm) {
  setCurrentAtmosphere(atm);
  scene.fog.color.setHex(atm.fogColor);
  scene.fog.near = atm.fogNear;
  scene.fog.far  = atm.fogFar;
}

export async function loadLevel(index) {
  audioManager.fadeOut(0.65);
  fadeIn();
  await wait(650);

  if (currentModule) {
    currentModule.unload(scene);
    npcs.length = 0;
  }

  currentLevel  = index;
  currentModule = LEVELS[index];

  setHeightFn(currentModule.heightFn);
  currentModule.load(scene);
  applyAtmosphere(currentModule.atmosphere);
  if (upgrades.wireframe === 2) setWireframe(true);
  setActiveLevel(currentLevel);
  setPortalsVisible(index !== 8);
  setFactoriesLevel(index);

  const player = getPlayer();
  player.position.set(0, activeHeightFn(0, 0), 0);

  // Audio — slug par level, indépendant de l'index (ajouter/réordonner les levels sans casser les noms)
  // null = pas de musique pour ce level
  const AUDIO_SLUG = [
    'level1',        // 0 — level1  forêt/lobby
    'level2',        // 1 — level2  espace
    'level3',        // 2 — level3  Madère
    'level4',        // 3 — level4  méduses
    'level5',        // 4 — level5  ville
    'level6',        // 5 — level6  piscine
    null,            // 6 — level7  lobby circuit
    window._runnerCircuit === 0 ? 'neon-circuit' : null,  // 7 — runner
    null,            // 8 — level8  caverne d'Ali Baba
  ];
  audioManager.stop();
  const slug = AUDIO_SLUG[index];
  if (slug) {
    try {
      const { track } = await import(/* @vite-ignore */ `./audio/cues/${slug}.js`);
      cueManager.loadTrack(track);
      await audioManager.load(track.file);
      audioManager.play();
    } catch (e) {
      // Fichier audio ou cues manquants — le jeu continue sans son
    }
  }

  if (!isExplorationMode()) save(currentLevel);
  fadeOut();
}

export function nextLevel() { loadLevel((currentLevel + 1) % LEVELS.length); }
export function prevLevel() { loadLevel((currentLevel - 1 + LEVELS.length) % LEVELS.length); }
export function getSwapTrees() { return currentModule ? currentModule.swapTrees : () => {}; }
export function startAudio() { audioManager.play(); }
