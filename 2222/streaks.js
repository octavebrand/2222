import * as THREE from 'three';
import { scene, rr, rp } from './world.js';
import { activeHeightFn } from './levelManager.js';
import { getPlayer } from './player.js';
import { dayTime, CYCLE } from './sky.js';

const COLS = [0xFFFFFF, 0xFFEEBB, 0xBBDDFF, 0xFFCCAA, 0xCCFFEE, 0xFFAACC];
const streaks = [];
const pool    = [];

function makeObj() {
  const g    = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(.055, .055, 1, 3),
    new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0 })
  );
  mesh.rotation.z = Math.PI / 2;
  g.add(mesh);
  const glow = new THREE.Mesh(
    new THREE.CylinderGeometry(.18, .18, 1, 4),
    new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0 })
  );
  glow.rotation.z = Math.PI / 2;
  g.add(glow);
  return { g, mesh, glow };
}

function spawnStreak() {
  const player = getPlayer();
  const length = rr(12, 40);
  const col    = rp(COLS);
  const s      = pool.length > 0 ? pool.pop() : makeObj();

  s.mesh.material.color.setHex(col);
  s.glow.material.color.setHex(col);
  // Scale Y maps to streak length after rotation.z = PI/2
  s.mesh.scale.set(1, length, 1);
  s.glow.scale.set(1, length * .8, 1);

  const angle = Math.random() * Math.PI * 2;
  const dist  = rr(8, 45);
  s.g.position.set(
    player.position.x + Math.cos(angle) * dist,
    activeHeightFn(player.position.x, player.position.z) + rr(1.2, 14),
    player.position.z + Math.sin(angle) * dist
  );
  s.g.rotation.y = Math.random() * Math.PI * 2;

  const speed = rr(12, 32);
  s.dir     = new THREE.Vector3(Math.cos(s.g.rotation.y), rr(-.04, .04), Math.sin(s.g.rotation.y));
  s.speed   = speed;
  s.life    = 0;
  s.maxLife = length / speed + rr(.1, .4);

  scene.add(s.g);
  streaks.push(s);
}

export function updateStreaks(dt) {
  const phase       = dayTime / CYCLE;
  const nightFactor = (phase > 0.78 || phase < 0.07) ? 1.0 : 0.28;
  const spawnRate   = 1.12 * nightFactor;
  if (Math.random() < dt * spawnRate) spawnStreak();

  for (let i = streaks.length - 1; i >= 0; i--) {
    const s = streaks[i];
    s.life += dt;
    const t       = s.life / s.maxLife;
    const peak    = t < .25 ? t / .25 : (1 - (t - .25) / .75);
    const opacity = peak * (.82 + .18 * nightFactor);
    s.mesh.material.opacity = Math.max(0, opacity);
    s.glow.material.opacity = Math.max(0, opacity * .22);
    s.g.position.addScaledVector(s.dir, s.speed * dt);
    if (s.life >= s.maxLife) {
      scene.remove(s.g);
      s.mesh.material.opacity = 0;
      s.glow.material.opacity = 0;
      pool.push(s);
      streaks.splice(i, 1);
    }
  }
}
