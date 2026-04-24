import * as THREE from 'three';
import { scene, rr, rp } from './world.js';
import { activeHeightFn } from './levelManager.js';
import { getPlayer } from './player.js';
import { dayTime, CYCLE } from './sky.js';

const streaks = [];

function spawnStreak() {
  const player = getPlayer();
  const g      = new THREE.Group();
  const length = rr(12, 40);
  const col    = rp([0xFFFFFF, 0xFFEEBB, 0xBBDDFF, 0xFFCCAA, 0xCCFFEE, 0xFFAACC]);

  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(.055, .055, length, 3),
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0 })
  );
  mesh.rotation.z = Math.PI / 2;
  g.add(mesh);

  const glow = new THREE.Mesh(
    new THREE.CylinderGeometry(.18, .18, length * .8, 4),
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0 })
  );
  glow.rotation.z = Math.PI / 2;
  g.add(glow);

  const angle = Math.random() * Math.PI * 2;
  const dist  = rr(8, 45);
  g.position.set(
    player.position.x + Math.cos(angle) * dist,
    activeHeightFn(player.position.x, player.position.z) + rr(1.2, 14),
    player.position.z + Math.sin(angle) * dist
  );
  g.rotation.y = Math.random() * Math.PI * 2;

  const speed = rr(12, 32);
  const dir   = new THREE.Vector3(Math.cos(g.rotation.y), rr(-.04, .04), Math.sin(g.rotation.y));

  scene.add(g);
  streaks.push({ g, mesh, glow, dir, speed, life: 0, maxLife: length / speed + rr(.1, .4) });
}

export function updateStreaks(dt) {
  const phase       = dayTime / CYCLE;
  const nightFactor = (phase > 0.78 || phase < 0.07) ? 1.0 : 0.28;
  const spawnRate   = 1.12 * nightFactor;
  if (Math.random() < dt * spawnRate) spawnStreak();

  for (let i = streaks.length - 1; i >= 0; i--) {
    const s = streaks[i];
    s.life += dt;
    const t = s.life / s.maxLife;
    const peak    = t < .25 ? t / .25 : (1 - (t - .25) / .75);
    const opacity = peak * (.82 + .18 * nightFactor);
    s.mesh.material.opacity = Math.max(0, opacity);
    s.glow.material.opacity = Math.max(0, opacity * .22);
    s.g.position.addScaledVector(s.dir, s.speed * dt);
    if (s.life >= s.maxLife) {
      s.mesh.geometry.dispose(); s.mesh.material.dispose();
      s.glow.geometry.dispose(); s.glow.material.dispose();
      scene.remove(s.g);
      streaks.splice(i, 1);
    }
  }
}
