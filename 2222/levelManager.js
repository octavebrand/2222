import { scene, H, setWireframe, setCurrentAtmosphere } from './world.js';
import { npcs, setLevelCallbacks } from './npc.js';
import { upgrades } from './idle.js';
import { getPlayer } from './player.js';
import { setActiveLevel } from './portals.js';
import { audioManager } from './audio/AudioManager.js';
import { cueManager }   from './audio/CueManager.js';
import * as level1  from './levels/level1.js';
import * as level2  from './levels/level2.js';
import * as level3  from './levels/level3.js';
import * as level4  from './levels/level4.js';
import * as level5  from './levels/level5.js';
import * as level6  from './levels/level6.js';
import * as level7  from './levels/level7.js';
import * as runner  from './minigames/runner/index.js';

export let activeHeightFn = H;
function setHeightFn(fn) { activeHeightFn = fn ?? H; }

const LEVELS = [level1, level2, level3, level4, level5, level6, level7, runner];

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

  const player = getPlayer();
  player.position.set(0, activeHeightFn(0, 0), 0);

  // Audio — chargement dynamique des cues et de la musique du level
  audioManager.stop();
  try {
    const { track } = await import(`./audio/cues/level${index + 1}.js`);
    cueManager.loadTrack(track);
    await audioManager.load(track.file);
    audioManager.play();
  } catch (e) {
    // Fichier audio absent ou cues manquants — le jeu continue sans son
  }

  fadeOut();
}

export function nextLevel() { loadLevel((currentLevel + 1) % LEVELS.length); }
export function prevLevel() { loadLevel((currentLevel - 1 + LEVELS.length) % LEVELS.length); }
export function getSwapTrees() { return currentModule ? currentModule.swapTrees : () => {}; }
export function startAudio() { audioManager.play(); }
