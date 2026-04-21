import { scene, H } from './world.js';
import { npcs, setLevelCallbacks } from './npc.js';
import { getPlayer } from './player.js';
import { setActiveLevel } from './portals.js';
import * as level1  from './levels/level1.js';
import * as level2  from './levels/level2.js';

const LEVELS = [level1, level2];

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

  currentModule.load(scene);
  applyAtmosphere(currentModule.atmosphere);
  setActiveLevel(currentLevel);

  const player = getPlayer();
  player.position.set(0, H(0, 0), 0);

  fadeOut();
}

export function nextLevel() { loadLevel((currentLevel + 1) % LEVELS.length); }
export function prevLevel() { loadLevel((currentLevel - 1 + LEVELS.length) % LEVELS.length); }
export function getSwapTrees() { return currentModule ? currentModule.swapTrees : () => {}; }
