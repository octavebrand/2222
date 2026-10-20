// Le Vicieux — fantôme de celui qui a enfermé les créatures. Visible seulement à
// travers l'objectif du mode photo : chaque comportement reçoit `lensOn` et se
// cache sinon. Branché sur une zone photo via update/onShot (initPhotoZone).
// Pas de PointLight : son apparition/disparition à l'objectif recompilerait
// tous les shaders.
import * as THREE from 'three';
import { scene, camera, rr } from './world.js';
import { getPlayer } from './player.js';
import { inFrame } from './minigames/photo.js';
import { playTone } from './audio/sfx.js';

// Fragments : [x, y, z, largeur, hauteur] — silhouette humanoïde approximative
const _FRAGMENTS = [
  // tête
  [0,     2.55,  0,    0.42, 0.42],
  [0.04,  2.50,  0.06, 0.34, 0.34],
  // cou
  [0,     2.18,  0,    0.18, 0.22],
  // torse
  [0,     1.78,  0,    0.82, 0.68],
  [0.08,  1.62,  0.04, 0.66, 0.48],
  [-0.05, 1.92, -0.04, 0.58, 0.38],
  [0.02,  1.72,  0.07, 0.50, 0.30],
  // bras gauche
  [-0.58, 1.62,  0,    0.24, 0.62],
  [-0.63, 1.30,  0,    0.16, 0.40],
  // bras droit
  [ 0.58, 1.58,  0,    0.24, 0.62],
  [ 0.62, 1.28,  0,    0.16, 0.40],
  // jambes
  [-0.20, 0.72,  0,    0.22, 0.82],
  [ 0.20, 0.68,  0,    0.22, 0.82],
  [-0.18, 0.22,  0,    0.18, 0.44],
  [ 0.20, 0.20,  0,    0.18, 0.44],
];

function _buildMesh() {
  const g    = new THREE.Group();
  const mats = [];

  for (const [bx, by, bz, bw, bh] of _FRAGMENTS) {
    const op  = 0.12 + Math.random() * 0.42;
    const mat = new THREE.MeshBasicMaterial({
      color: 0xDDEEFF,
      transparent: true,
      opacity: op,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    mats.push(mat);

    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), mat);
    mesh.position.set(
      bx + (Math.random() - 0.5) * 0.10,
      by + (Math.random() - 0.5) * 0.10,
      bz + (Math.random() - 0.5) * 0.10,
    );
    mesh.rotation.set(
      (Math.random() - 0.5) * 0.55,
      Math.random() * Math.PI * 2,
      (Math.random() - 0.5) * 0.45,
    );
    g.add(mesh);
  }

  return { g, mats };
}

const _dir = new THREE.Vector3();
const _head = g => new THREE.Vector3(g.position.x, g.position.y + 1.6, g.position.z);

function _spawn() {
  const { g, mats } = _buildMesh();
  scene.add(g);
  return { g, mats, base: mats.map(m => m.opacity) };
}

function _remove(gh) {
  scene.remove(gh.g);
  gh.g.traverse(c => { c.geometry?.dispose(); c.material?.dispose(); });
}

function _show(gh, vis, t, lensOn) {
  gh.mats.forEach((m, i) => { m.opacity = gh.base[i] * vis * (0.55 + 0.45 * Math.sin(t * 6 + i * 1.7)); });
  gh.g.visible = lensOn && vis > 0.01;
}

function _camYaw() {
  camera.getWorldDirection(_dir);
  return Math.atan2(_dir.x, _dir.z);
}

// ── MOUNTAINS — apparitions furtives ─────────────────────────────────────────
// Le minuteur ne tourne qu'à l'objectif : sinon il pourrait vivre et disparaître
// sans jamais avoir été vu. Il apparaît dans le champ, pas derrière le relief.
export function makeWanderingVicieux(heightFn) {
  let gh = null, cooldown = rr(6, 14);

  function spawn() {
    const p = getPlayer().position, yaw = _camYaw();
    let x, z, y, ok = false;
    for (let i = 0; i < 12 && !ok; i++) {
      const a = yaw + rr(-0.5, 0.5), d = rr(12, 24);
      x = p.x + Math.sin(a) * d; z = p.z + Math.cos(a) * d; y = heightFn(x, z);
      ok = inFrame(new THREE.Vector3(x, y + 1.6, z), 30, 0.7);
    }
    if (!ok) { cooldown = 2; return; }
    gh = { ..._spawn(), baseY: y, t: 0, life: rr(14, 22) };
    gh.g.position.set(x, y, z);
    gh.g.lookAt(p.x, y, p.z);
  }

  return {
    update(dt, lensOn) {
      if (!gh) {
        if (lensOn && (cooldown -= dt) <= 0) spawn();
        return;
      }
      gh.t += dt;
      _show(gh, Math.max(0, Math.min(1, gh.t / 1.5, (gh.life - gh.t) / 1.2)), gh.t, lensOn);
      gh.g.position.y = gh.baseY + Math.sin(gh.t * 1.1) * 0.15;
      if (gh.t >= gh.life) { _remove(gh); gh = null; cooldown = rr(25, 50); }
    },
    // true si le cliché l'a pris — il se dissipe alors.
    shoot() {
      if (!gh || gh.t >= gh.life - 1 || !inFrame(_head(gh.g), 45)) return false;
      gh.life = gh.t + 1.2;
      return true;
    },
    dispose() { if (gh) _remove(gh); gh = null; },
  };
}

// ── SPACE — traque en trois clichés ──────────────────────────────────────────
// 1er cliché facile (il rôde autour de la cage) : il fonce sur l'objectif et
// supplie. Ensuite il ne se montre que par éclats, loin et de plus en plus
// n'importe où autour du joueur (jusque dans le dos). Durée d'un éclat tirée
// entre 0,5 s et le maximum de l'étape : des passages furtifs à chaque étape,
// pas seulement à la fin. Au 2e il fait mine de céder puis se rétracte ; le 3e
// le fait céder. Seul compte de l'avoir dans le cadre, pas la qualité du cadrage. Un murmure annonce chaque
// apparition : sans lui, le chercher derrière soi serait arbitraire.
// La traque n'avance qu'à l'objectif.
const _HUNT = [
  null,
  { show: [0.5, 2.4], hide: [3, 5],   dist: [14, 24], spread: 1.0,     speed: 3 },
  { show: [0.5, 1.3], hide: [2.5, 4], dist: [18, 30], spread: Math.PI, speed: 6 },
];

export function makeHuntedVicieux({ heightFn, home, lines, say, onFreed }) {
  const gh = _spawn();
  let stage = 0, state = 'idle', vis = 0, t = 0, timer = 0, showDur = 0, orbit = 0;
  const vel = new THREE.Vector3();
  const floatY = (x, z) => heightFn(x, z) + 1.2;

  function inFront(d) {
    camera.getWorldDirection(_dir);
    return camera.position.clone().addScaledVector(_dir, d).setY(camera.position.y - 1.6);
  }

  function appear() {
    const h = _HUNT[stage], p = getPlayer().position;
    const a = _camYaw() + rr(-h.spread, h.spread), d = rr(...h.dist);
    const x = Math.max(-58, Math.min(58, p.x + Math.sin(a) * d));
    const z = Math.max(-58, Math.min(58, p.z + Math.cos(a) * d));
    gh.g.position.set(x, floatY(x, z), z);
    gh.g.lookAt(p.x, gh.g.position.y, p.z);
    const side = Math.random() < 0.5 ? -1 : 1;
    vel.set(Math.cos(a) * side, 0, -Math.sin(a) * side).multiplyScalar(h.speed);
    state = 'shown'; timer = showDur = rr(...h.show);
    playTone(330, { dur: 0.45, vol: 0.05, type: 'sine', to: 220 });
  }

  return {
    update(dt, lensOn) {
      t += dt;
      const p = getPlayer().position;
      if (state === 'idle') {
        orbit += dt * 0.15;
        const x = home.x + Math.cos(orbit) * 6, z = home.z + Math.sin(orbit) * 6;
        gh.g.position.set(x, floatY(x, z) + Math.sin(t * 1.1) * 0.15, z);
        gh.g.lookAt(p.x, gh.g.position.y, p.z);
        vis = Math.min(1, vis + dt);
      } else if (state === 'rush' || state === 'beg' || state === 'tease' || state === 'surrender') {
        gh.g.position.lerp(inFront(state === 'rush' || state === 'beg' ? 2 : 4), 1 - Math.exp(-dt * (state === 'rush' ? 8 : 3)));
        gh.g.lookAt(camera.position.x, gh.g.position.y, camera.position.z);
        vis = 1;
        if ((timer -= dt) <= 0) {
          if (state === 'rush') { say(lines[0]); state = 'beg'; timer = 2.8; }
          else if (state === 'beg' || state === 'tease') { state = 'fading'; }
          else { state = 'leaving'; onFreed(); }
        }
      } else if (state === 'fading' || state === 'leaving') {
        vis = Math.max(0, vis - dt / (state === 'leaving' ? 2.5 : 0.8));
        if (vis === 0) {
          if (state === 'leaving') state = 'gone';
          else { state = 'hidden'; timer = rr(..._HUNT[stage].hide); }
        }
      } else if (state === 'hidden') {
        vis = 0;
        if (lensOn && (timer -= dt) <= 0) appear();
      } else if (state === 'shown') {
        gh.g.position.addScaledVector(vel, dt);
        gh.g.position.y = floatY(gh.g.position.x, gh.g.position.z);
        timer -= dt;
        vis = Math.max(0, Math.min(1, (showDur - timer) / 0.15, timer / 0.2));
        if (timer <= 0) { state = 'hidden'; timer = rr(..._HUNT[stage].hide); }
      }
      _show(gh, vis, t, lensOn);
    },
    // true si le cliché l'a pris.
    shoot() {
      if ((state !== 'idle' && state !== 'shown') || vis < 0.35 || !inFrame(_head(gh.g), 50)) return false;
      if (stage === 0) { stage = 1; state = 'rush'; timer = 0.8; }
      else if (stage === 1) { stage = 2; state = 'tease'; timer = 4.5; say(lines[1]); }
      else { stage = 3; state = 'surrender'; timer = 3.5; say(lines[2]); }
      return true;
    },
    dispose() { _remove(gh); },
  };
}
