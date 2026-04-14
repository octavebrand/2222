import { renderer, scene, camera }           from './world.js';
import { updateDayNight, clouds }             from './sky.js';
import { movePlayer, applyCamera,
         animatePlayerBob, getPlayer }        from './player.js';
import { npcs, updateNPCProximity,
         updateNPCs }                         from './npc.js';
import { updateStreaks }                       from './streaks.js';
import { populateWorld }                       from './scatter.js';
import { updateBeat }                          from './beat.js';
import { animateVegetation }                   from './vegetation.js';

populateWorld();

let prevT = 0;

function loop(t) {
  requestAnimationFrame(loop);
  const dt  = Math.min((t - prevT) / 1000, .05);
  const now = t / 1000;
  prevT = t;

  updateBeat(dt);

  movePlayer(dt);
  animatePlayerBob(dt);
  animateVegetation();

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