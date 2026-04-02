import { renderer, scene, camera } from './world.js';
import { updateDayNight, clouds }   from './sky.js';
import { movePlayer, applyCamera }  from './player.js';
import { npcs, updateNPCProximity } from './npc.js';
import { updateStreaks }             from './streaks.js';
import { populateWorld }             from './scatter.js';

// ── INIT ──────────────────────────────────────────────────────────────────────
populateWorld();

// ── LOOP ──────────────────────────────────────────────────────────────────────
let prevT = 0;

function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min((t - prevT) / 1000, .05);
  prevT = t;

  movePlayer(dt);

  const now = t / 1000;
  for (const npc of npcs) {
    if (npc.orbData) {
      for (const o of npc.orbData) {
        const a = o.phase + now * o.speed;
        o.orb.position.set(Math.cos(a) * o.radius, o.height, Math.sin(a) * o.radius);
      }
    }
  }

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