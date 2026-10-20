// Sortie du restaurant (city.js, vue de dessus) : la ville lâche des créatures
// façon Binding of Isaac — elles foncent, tirent, se divisent — et on les abat
// au rail shooter (railshooter/). La souris place le réticule (la caméra est
// fixe, c'est le cas « vue de haut » prévu par lockon.js), Espace ou clic
// maintenu verrouille, relâché tire. Manette en twin-stick : stick droit pour
// viser, A / RB / RT maintenu pour verrouiller. Trois cœurs ; les perdre tous ramène au
// restaurant sans gain, tenir jusqu'au bout du décompte paie aux points.
import * as THREE from 'three';
import { scene, camera, renderer } from '../world.js';
import { getPlayer, setJumpBlocked, setCamYawLocked, setPlayerFrozen, addCameraShake, isGamepadMenuActive } from '../player.js';
import { resolvePosition } from '../collision.js';
import { audioManager } from '../audio/AudioManager.js';
import { cueManager } from '../audio/CueManager.js';
import { playTone, playSfx } from '../audio/sfx.js';
import { initCombat, disposeCombat, combatStats, pressFire, releaseFire, updateCombat,
         absorbShield, combatPlayerHit, enemyBolts } from './railshooter/combat.js';
import { fireBolt, burst } from './railshooter/shots.js';
import { flashJudge } from './railshooter/lockon.js';
import { createHudSlot, updateHudSlot, removeHudSlot, fmtNumber } from './index.js';
import { upgrades, addDataFlat, getMultiplicateur, getTransmissionCount, showFlash } from '../idle.js';

// n : taille du pool d'instances. r : rayon de contact et de séparation — vue
// de haut à 28 u, un rayon sous 0,8 ne fait plus que quelques pixels.
const KINDS = {
  // Mouche : fonce en zigzag, tombe au premier verrou. Toujours en essaim.
  mite:   { col: 0xFF00AA, n: 28, r: 0.85, hull: 1, value: 10, speed: 3.4, spin: 5,   geo: () => new THREE.OctahedronGeometry(0.85) },
  // Tireur : garde ses distances, tourne autour du joueur, tire un trait lent.
  gunner: { col: 0x00FFDD, n: 8,  r: 1.2,  hull: 2, value: 25, speed: 2.6, spin: 2,   geo: () => new THREE.TetrahedronGeometry(1.4) },
  // Masse : lente, prend 4 verrous, se divise en deux mouches.
  brute:  { col: 0xFF5500, n: 4,  r: 1.9,  hull: 4, value: 60, speed: 1.7, spin: 0.8, geo: () => new THREE.DodecahedronGeometry(1.9) },
};

const HP_MAX        = 3;
const INVULN        = 1.5;
const DEATH_T       = 1.4;    // le temps de voir l'explosion avant le retour au restaurant
const PLAYER_R      = 0.62;   // = rayon de collision du joueur (player.js)
const HOVER         = 1.2;
const SPAWN_IN      = 0.5;    // apparition : inoffensive le temps de grossir, comme les ennemis d'Isaac
const SPAWN_R       = [15, 21];
const ALIVE_MAX     = 16;
const GRACE         = 2.5;
const BOLT_SPEED    = 13;
const GUNNER_RANGE  = [9, 14];
const GUNNER_FIRE   = [2.2, 3.4];
const TELEGRAPH     = 0.45;   // le tireur enfle avant de tirer
const LOCK_RANGE    = [0, 32];
const SALVO_ROOT    = 329.63; // mi, city.mp3 en mi mineur
const HINT_T        = 8;
const AIM_R         = 0.45;   // stick droit : écart du réticule autour du joueur, en hauteur d'écran NDC
const AIM_DEAD      = 0.25;
// Paie : même forme que les courses (runner/index.js), par en points.
const PAR            = 2500;
const PERF_CAP       = 2.0;
const BASE_DATA_RATE = 3000;
const RATE_PER_TX    = 0.35;

let _on = false;
let _heightFn = null, _dur = 60;
let _t = 0, _now = 0, _waveT = 0, _hp = HP_MAX, _inv = 0, _dead = -1, _hintT = 0, _hudKey = '';
let _meshes = {}, _free = {}, _ringMesh = null, _ringBase = {};
let _mouseHeld = false;
// Visée au stick droit : direction gardée quand on lâche le stick (le réticule
// suit alors le joueur) ; null = la souris a repris la main.
let _aimPad = null, _gpFireWas = false, _padSeen = false;
const _enemies = [];
const _targets = [];
const _reticle = { x: 0, y: 0.25 };
const _lastPos = new THREE.Vector3();
const _vel     = new THREE.Vector3();
const _aim     = new THREE.Vector3();
const _plane   = new THREE.Plane(new THREE.Vector3(0, 1, 0), -HOVER);
const _ray     = new THREE.Raycaster();
const _ndc     = new THREE.Vector3();
const _dummy   = new THREE.Object3D();
const _col     = new THREE.Color();

const rr = (a, b) => a + Math.random() * (b - a);

function _hide(mesh, k) {
  _dummy.position.set(0, -500, 0); _dummy.scale.setScalar(0.0001); _dummy.rotation.set(0, 0, 0);
  _dummy.updateMatrix(); mesh.setMatrixAt(k, _dummy.matrix);
}

function _im(geo, mat, n) {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  for (let k = 0; k < n; k++) { _hide(m, k); m.setColorAt(k, _col.setHex(0xFFFFFF)); }
  scene.add(m);
  return m;
}

// heightFn : celle de la ville — au-dessus du sol = dans l'emprise d'un bâtiment.
export function initSortie({ heightFn, duration }) {
  disposeSortie();
  _on = true;
  _heightFn = heightFn; _dur = duration;
  _t = 0; _now = 0; _waveT = GRACE; _hp = HP_MAX; _inv = 0; _dead = -1; _hintT = HINT_T; _hudKey = '';
  _lastPos.copy(getPlayer().position);

  let total = 0;
  for (const [kind, K] of Object.entries(KINDS)) {
    _meshes[kind] = _im(K.geo(), new THREE.MeshBasicMaterial(), K.n);
    _free[kind]   = Array.from({ length: K.n }, (_, i) => K.n - 1 - i);
    _ringBase[kind] = total; total += K.n;
  }
  // Anneau au sol sous chaque créature : vue de haut, c'est lui qui dit où elle est.
  const ringGeo = new THREE.RingGeometry(1.15, 1.4, 24);
  ringGeo.rotateX(-Math.PI / 2);
  _ringMesh = _im(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false,
    blending: THREE.AdditiveBlending }), total);

  initCombat({
    root: SALVO_ROOT,
    lockRange: LOCK_RANGE,
    onImpact: () => addCameraShake(0.08),
    onSuper:  () => addCameraShake(0.6),
  });

  setJumpBlocked(true);     // Espace verrouille
  setCamYawLocked(true);
  renderer.domElement.style.cursor = 'none';
  window.addEventListener('keydown', _onKey);
  window.addEventListener('keyup', _onKey);
  window.addEventListener('mousemove', _onMouseMove);
  renderer.domElement.addEventListener('mousedown', _onMouseDown);
  window.addEventListener('mouseup', _onMouseUp);
  _renderHud();
}

function _onKey(e) {
  if (e.code !== 'Space' || _dead >= 0) return;
  if (e.type === 'keydown' && !e.repeat) pressFire();
  else if (e.type === 'keyup') releaseFire(_now);
}
function _onMouseMove(e) {
  _aimPad = null;
  _reticle.x = e.clientX / innerWidth * 2 - 1;
  _reticle.y = 1 - e.clientY / innerHeight * 2;
}
function _onMouseDown(e) { if (e.button === 0 && _dead < 0) { _mouseHeld = true; pressFire(); } }
function _onMouseUp(e)   { if (e.button === 0 && _mouseHeld) { _mouseHeld = false; releaseFire(_now); } }

// X et LB restent le sprint (player.js), B parler : le tir prend A, RB et RT.
function _pollPad(p) {
  const gp = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected) ?? null;
  if (!gp) return;
  _padSeen = true;
  const rx = gp.axes[2] ?? 0, ry = gp.axes[3] ?? 0, m = Math.hypot(rx, ry);
  // Direction seule, pas l'amplitude : en revenant au centre, le stick
  // repasse par de petites valeurs qui ramèneraient le réticule sur le joueur.
  if (m > AIM_DEAD) _aimPad = { x: rx / m, y: ry / m };
  if (_aimPad) {
    _ndc.copy(p).project(camera);
    _reticle.x = _ndc.x + _aimPad.x * AIM_R * innerHeight / innerWidth;
    _reticle.y = _ndc.y - _aimPad.y * AIM_R;
  }
  const fire = !isGamepadMenuActive() && !!(gp.buttons[0]?.pressed || gp.buttons[5]?.pressed || gp.buttons[7]?.pressed);
  if (fire && !_gpFireWas && _dead < 0) pressFire();
  if (!fire && _gpFireWas) releaseFire(_now);
  _gpFireWas = fire;
}

// ── APPARITIONS ──────────────────────────────────────────────────────────────
function _spawn(kind, x, z, spawnIn = SPAWN_IN) {
  const K = KINDS[kind];
  if (!_free[kind].length) return;
  const e = {
    kind, col: K.col, hull: K.hull, value: K.value, alive: true,
    pos: new THREE.Vector3(x, HOVER, z), slot: _free[kind].pop(), r: K.r,
    spawn: spawnIn, flash: 0, phase: Math.random() * 6.28, orbit: Math.random() < 0.5 ? 1 : -1,
    fireT: rr(...GUNNER_FIRE),
  };
  e.onHit  = () => { e.flash = 0.1; };
  e.onKill = () => {
    if (kind !== 'brute') return;
    for (const s of [-1, 1]) _spawn('mite', e.pos.x + s * 0.8, e.pos.z, 0.3);
  };
  _enemies.push(e);
}

// Un groupe arrive d'une seule direction, hors des bâtiments : on le voit venir.
function _group(kind, n, p) {
  for (let tries = 0; tries < 8; tries++) {
    const a = Math.random() * Math.PI * 2, R = rr(...SPAWN_R);
    const cx = p.x + Math.sin(a) * R, cz = p.z + Math.cos(a) * R;
    if (Math.abs(cx) > 68 || Math.abs(cz) > 68 || _heightFn(cx, cz) > 0.5) continue;
    for (let i = 0; i < n; i++) {
      let x = cx + rr(-2, 2), z = cz + rr(-2, 2);
      if (_heightFn(x, z) > 0.5) { x = cx; z = cz; }
      ({ x, z } = resolvePosition(x, z, KINDS[kind].r, HOVER));
      _spawn(kind, x, z);
    }
    burst(new THREE.Vector3(cx, HOVER, cz), KINDS[kind].col, 16, 10);
    return;
  }
}

// Vagues de plus en plus serrées ; mouches seules, puis tireurs, puis masses.
function _spawnWave(p) {
  const k = Math.min(1, _t / _dur);
  if (_enemies.length < ALIVE_MAX) {
    _group('mite', 3 + Math.floor(k * 4), p);
    if (_t > 8 && Math.random() < 0.4 + k * 0.5) _group('gunner', k > 0.6 ? 2 : 1, p);
    if (_t > 25 && Math.random() < k * 0.6) _group('brute', 1, p);
  }
  _waveT = 5 - 2.5 * k;
}

// ── JOUEUR TOUCHÉ ────────────────────────────────────────────────────────────
function _hurt(player) {
  _inv = INVULN;
  if (absorbShield()) {
    flashJudge('BOUCLIER', '#88DDFF');
    playSfx('run-shield');
    return;
  }
  _hp--;
  combatPlayerHit(player.position);
  addCameraShake(0.8);
  playSfx('run-hit');
  // Les créatures au contact sont repoussées : sinon un coup en appelait un autre à la fin de l'invulnérabilité.
  for (const e of _enemies) {
    const dx = e.pos.x - player.position.x, dz = e.pos.z - player.position.z, d = Math.hypot(dx, dz);
    if (d < 5) { e.pos.x += dx / (d || 1) * (5 - d); e.pos.z += dz / (d || 1) * (5 - d); }
  }
  if (_hp <= 0) {
    _dead = DEATH_T;
    setPlayerFrozen(true);
    burst(player.position, 0xFFFFFF, 80, 25);
    playTone(220, { dur: 1.0, vol: 0.2, type: 'sawtooth', to: 40, cutoff: 1200 });
  }
}

// ── BOUCLE ───────────────────────────────────────────────────────────────────
// Renvoie true quand la sortie est perdue et l'explosion jouée : l'hôte ramène au restaurant.
export function updateSortie(dt) {
  if (!_on) return false;
  const player = getPlayer(), p = player.position;
  _t += dt;
  // Horloge du morceau pour caler les impacts sur la grille ; si l'audio
  // s'arrête ou repart à zéro (piste suivante), on continue sur la nôtre plutôt
  // que de figer les missiles en vol.
  const at = audioManager.isPlaying() ? audioManager.getCurrentTime() : -1;
  _now = at >= _now ? at : _now + dt;
  if (dt > 0) _vel.subVectors(p, _lastPos).divideScalar(dt);
  _lastPos.copy(p);

  if (_dead >= 0) {
    player.visible = false;
    _dead -= dt;
    if (_dead <= 0) return true;
  } else {
    _inv = Math.max(0, _inv - dt);
    player.visible = _inv <= 0 || Math.floor(_inv * 12) % 2 === 0;
    _waveT -= dt;
    if (_waveT <= 0) _spawnWave(p);
  }

  _moveEnemies(dt, p);
  _pollPad(p);

  _ray.setFromCamera(_reticle, camera);
  const yaw = _ray.ray.intersectPlane(_plane, _aim) ? Math.atan2(_aim.x - p.x, _aim.z - p.z) : 0;
  const ph   = (_now - cueManager.getBeatOrigin()) * cueManager.getBPM() / 60;
  const beat = cueManager.isBeatCalibrated() ? Math.pow(1 - (ph - Math.floor(ph)), 3) : 0;
  _targets.length = 0;
  for (const e of _enemies) _targets.push(e);
  for (const b of enemyBolts) _targets.push(b);
  const shot = updateCombat(dt, { now: _now, camera, origin: p, yaw, targets: _targets, beat, reticle: _reticle });
  if (_dead < 0) {
    if (shot === 'hit' && _inv <= 0) _hurt(player);
    else if (shot === 'near') addCameraShake(0.2);
  }

  // Les morts (abattues pendant updateCombat) rendent leur emplacement.
  for (let i = _enemies.length - 1; i >= 0; i--) {
    const e = _enemies[i];
    if (e.alive) continue;
    _hide(_meshes[e.kind], e.slot); _hide(_ringMesh, _ringBase[e.kind] + e.slot);
    _free[e.kind].push(e.slot);
    _enemies.splice(i, 1);
  }
  _render();
  _hintT -= dt;
  _renderHud();
  return false;
}

function _moveEnemies(dt, p) {
  for (const e of _enemies) {
    const K = KINDS[e.kind];
    e.flash = Math.max(0, e.flash - dt);
    if (e.spawn > 0) { e.spawn -= dt; continue; }
    const dx = p.x - e.pos.x, dz = p.z - e.pos.z, d = Math.hypot(dx, dz) || 0.001;
    const fx = dx / d, fz = dz / d;
    let vx = 0, vz = 0;
    if (e.kind === 'mite') {
      const w = Math.sin(_t * 6 + e.phase) * 0.8;
      vx = fx - fz * w; vz = fz + fx * w;
    } else if (e.kind === 'gunner') {
      const toward = d > GUNNER_RANGE[1] ? 1 : d < GUNNER_RANGE[0] ? -1 : 0;
      vx = fx * toward - fz * e.orbit * 0.7; vz = fz * toward + fx * e.orbit * 0.7;
      e.fireT -= dt;
      if (e.fireT <= 0) {
        if (d < 22 && _dead < 0) fireBolt(e.pos, p, _vel, e.col, null, false, BOLT_SPEED);
        e.fireT = rr(...GUNNER_FIRE);
      }
    } else { vx = fx; vz = fz; }
    const vl = Math.hypot(vx, vz) || 1;
    let x = e.pos.x + vx / vl * K.speed * dt, z = e.pos.z + vz / vl * K.speed * dt;
    ({ x, z } = resolvePosition(x, z, e.r, HOVER));
    e.pos.x = x; e.pos.z = z;
    e.pos.y = HOVER + Math.sin(_t * 3 + e.phase) * 0.2;
    if (_dead < 0 && _inv <= 0 && Math.hypot(p.x - x, p.z - z) < PLAYER_R + e.r) _hurt(getPlayer());
  }
  // Séparation : sans elle un essaim se tasse en un seul point, illisible et verrouillable d'un coup.
  for (let i = 0; i < _enemies.length; i++) {
    const a = _enemies[i];
    for (let j = i + 1; j < _enemies.length; j++) {
      const b = _enemies[j];
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz), min = a.r + b.r;
      if (d >= min || d === 0) continue;
      const push = (min - d) / d * 0.5;
      a.pos.x -= dx * push; a.pos.z -= dz * push;
      b.pos.x += dx * push; b.pos.z += dz * push;
    }
  }
}

function _render() {
  for (const e of _enemies) {
    const K = KINDS[e.kind], mesh = _meshes[e.kind];
    let s = e.spawn > 0 ? 1 - e.spawn / SPAWN_IN : 1;
    if (e.kind === 'gunner' && e.spawn <= 0 && e.fireT < TELEGRAPH) s *= 1 + 0.35 * (1 - e.fireT / TELEGRAPH);
    _dummy.position.copy(e.pos);
    _dummy.rotation.set(_t * K.spin * 0.6 + e.phase, _t * K.spin, 0);
    _dummy.scale.setScalar(Math.max(0.0001, s));
    _dummy.updateMatrix(); mesh.setMatrixAt(e.slot, _dummy.matrix);
    mesh.setColorAt(e.slot, _col.setHex(e.flash > 0 ? 0xFFFFFF : K.col));

    const ri = _ringBase[e.kind] + e.slot;
    _dummy.position.set(e.pos.x, 0.05, e.pos.z); _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(e.r * Math.max(0.0001, s));
    _dummy.updateMatrix(); _ringMesh.setMatrixAt(ri, _dummy.matrix);
    _ringMesh.setColorAt(ri, _col.setHex(K.col));
  }
  for (const m of [...Object.values(_meshes), _ringMesh]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}

function _renderHud() {
  const pts  = combatStats()?.points ?? 0;
  const hint = _hintT > 0;
  const key  = `${_hp}|${pts}|${hint}|${_padSeen}`;
  if (key === _hudKey) return;
  const html = `<div class="mg-timer" style="font-size:24px">${'♥'.repeat(Math.max(0, _hp))}${'♡'.repeat(HP_MAX - Math.max(0, _hp))}</div>` +
    `<div class="mg-label">${fmtNumber(pts)} pts</div>` +
    (hint ? (_padSeen
      ? `<div class="mg-label">stick droit — viser</div><div class="mg-label">A / RT — verrouiller · relâcher — tirer</div>`
      : `<div class="mg-label">souris — viser</div><div class="mg-label">espace / clic — verrouiller · relâcher — tirer</div>`) : '');
  if (!_hudKey) createHudSlot('sortie', html); else updateHudSlot('sortie', html);
  _hudKey = key;
}

// Fin du décompte, joueur debout : paie aux points, comme une course
// (jamais indexé sur la fortune). Une sortie perdue ne paie rien.
// Démonte la sortie : l'hôte rappelle chaque frame pendant le fondu de
// loadLevel (650 ms), il ne faut payer qu'une fois.
export function finishSortie() {
  if (!_on || _hp <= 0) return 0;
  const perf = Math.min(PERF_CAP, combatStats().points / PAR);
  const rate = BASE_DATA_RATE * Math.pow(1.5, upgrades.dataRateLevel) * (1 + RATE_PER_TX * getTransmissionCount());
  const gain = Math.round(perf * rate * getMultiplicateur());
  if (gain > 0) { addDataFlat(gain); showFlash(`+${fmtNumber(gain)} data`, true); }
  disposeSortie();
  return gain;
}

export function disposeSortie() {
  if (!_on) return;
  _on = false;
  window.removeEventListener('keydown', _onKey);
  window.removeEventListener('keyup', _onKey);
  window.removeEventListener('mousemove', _onMouseMove);
  renderer.domElement.removeEventListener('mousedown', _onMouseDown);
  window.removeEventListener('mouseup', _onMouseUp);
  disposeCombat();
  for (const m of [...Object.values(_meshes), _ringMesh]) {
    if (!m) continue;
    m.geometry.dispose(); m.material.dispose(); scene.remove(m);
  }
  _meshes = {}; _free = {}; _ringMesh = null;
  _enemies.length = 0; _targets.length = 0;
  _mouseHeld = false; _aimPad = null; _gpFireWas = false; _padSeen = false;
  removeHudSlot('sortie');
  setJumpBlocked(false);
  setCamYawLocked(false);
  setPlayerFrozen(false);
  getPlayer().visible = true;
  renderer.domElement.style.cursor = '';
}
