import { renderer, scene, camera }              from './world.js';
import { updateDayNight, clouds, ambLight }      from './sky.js';
import { movePlayer, applyCamera,
         animatePlayerBob, getPlayer }           from './player.js';
import { updateNPCProximity, updateNPCs,
         danceMode }                             from './npc.js';
import { updateStreaks }                          from './streaks.js';
import { populateWorld }                          from './scatter.js';
import { updateBeat, beatSin }                   from './beat.js';
import { animateVegetation }                     from './vegetation.js';

populateWorld();

// Couleur ambiante de base — sauvegardée pour le danceMode
const _ambientBase = ambLight.color.clone();

let prevT = 0;

function loop(t) {
  requestAnimationFrame(loop);
  const dt  = Math.min((t - prevT) / 1000, .05);
  const now = t / 1000;
  prevT = t;

  updateBeat(dt);

  movePlayer(dt);

  // Animations beat — seulement en danceMode
  if (danceMode) {
    animatePlayerBob(dt);
    animateVegetation();
    // Fog qui pulse au BPM — léger changement de distance
    scene.fog.far  = 140 + beatSin() * 18;
    scene.fog.near = 40  + beatSin() * 6;
    // Lumière ambiante plus chaude et orange
    ambLight.color.setHex(0xFF8844);
  } else {
    // Fog stable
    scene.fog.far  = 140;
    scene.fog.near = 40;
    // Lumière ambiante normale (gérée par le cycle jour/nuit)
  }

  const playerPos = getPlayer().position;
  updateNPCs(dt, now, playerPos);
  updateNPCProximity();

  updateDayNight(dt);

  clouds.forEach(c => {
    c.position.x += c.userData.speed * dt;
    if (c.position.x > 150) c.position.x = -150;
  });

  updateStreaks(dt);
  applyCamera();
  renderer.render(scene, camera);
}

requestAnimationFrame(loop);