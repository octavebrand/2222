// Effets des objets du mode de tir de l'île qui font quelque chose en jeu (items.js les
// active et les désactive, ici on les joue). Chacun est un drapeau `fx` de la définition de
// l'objet, agrégé par items.js (setEffects) ; hors partie, ou sans l'objet, rien ne tourne.
//
//   hydra    — l'impact d'un missile en lance deux autres (×0,5) vers les voisins
//   pierce   — Harpon, Œil du cyclope : le missile traverse (n unités) ce qui est derrière
//   boomerang — le missile revient et frappe tout sur son chemin, tirs ennemis compris
//   frost    — l'impact gèle 2 s ; un gelé abattu éclate sur ses voisins
//   spore    — l'impact laisse un nuage qui blesse 3 s
//   venom    — l'impact empoisonne : 1 dégât par seconde pendant 5 s
//   hole     — une salve pleine ouvre un trou noir qui aspire les ennemis au sol 3 s et broie ceux du centre
//   reflect  — un tir ennemi qui te frôle repart frapper son tireur ×2 (les tirs ne sont plus des cibles, 27/10)
//   thorns   — perdre un cœur lance 12 missiles
//   snowball — salves pleines d'affilée : +1 verrou à chaque fois (jusqu'à +4, 11/11), une salve pas pleine remet à zéro
//   top      — une salve pleine lance 8 petits missiles sur les ennemis autour de la sonde
//   trail    — en se déplaçant (marche ou course), on laisse une traînée de lave
//   drum     — une salve pleine sonne les ennemis proches (dégâts ×2, 1 s)
//   frenzy   — 3 salves pleines d'affilée : dégâts ×2 pendant 5 s (avant le 23/12 : 8 abattus en 4 s, verrouillage instantané)
//   flowers  — un ennemi touché passe parfois de ton côté 10 s (index.js, champ `ally`)
//   shadow   — un double rejoue ta salve 0,5 s plus tard, avec moitié moins de verrous
//   swarm    — +1 verrou tous les 8 abattus de la vague (jusqu'à +4), remis à zéro à chaque vague
//   storm    — toutes les 3 s, un éclair tombe sur l'ennemi le plus proche du réticule ; trois sur une salve pleine
//   eclipse  — (ensemble soleil + lune) une salve pleine : 2 s de noir, missiles ×3, ennemis muets
//   burn     — (Dragon, 2 écailles) l'impact enflamme : 1 dégât par seconde pendant 3 s
//   breath   — (Dragon, 3 écailles) chaque salve crache un souffle de feu devant soi
//   stormFast — (Fiole d'orage) un éclair par seconde, comme le Nuage d'orage en plus serré
//   mist     — (Fiole de brume) le brouillard tombe autour de la sonde
//   hermit   — +1 verrou par vague finie sans coup reçu (jusqu'à +3), tout perdu au premier coup
//   fireflies — à chaque salve, deux missiles de plus sur les deux ennemis les plus proches
//   sonar    — chaque coup reçu : une onde, un missile sur chaque ennemi qu'elle touche
//   cover    — (Tir de couverture, 23/12) pendant le rechargement, un petit missile (×COVER_MUL) par seconde sur l'ennemi le plus proche
//   hammer   — (Requin-marteau, 23/12) chaque ennemi abattu raccourcit le rechargement en cours de HAMMER_CUT s
//   fish     — (Gros poisson, 23/12) une fois par vague, en début de vague : l'ennemi le plus solide en jeu, hors boss,
//              tombe à un missile de PV (10 au banc). En continu (le suivant à sa mort), c'était « ridiculement fort »
//   hourglass — une salve pleine ralentit tout le reste 3 s (index.js lit foeTimeK)
//   whale    — toutes les 30 s, une baleine bondit à travers le terrain et engloutit ce qu'elle croise
//   compass  — le réticule glisse vers l'ennemi le plus proche (aimAssist, index.js)
//   jelly    — un ennemi verrouillé avance deux fois moins vite (index.js)
//
// Les dégâts dérivés passent par hitTarget (combat.js) : jamais sur une cible intouchable.
import * as THREE from 'three';
import { scene, camera } from '../../world.js';
import { setCombatHooks, combatDamage, damageBase, combatState, hitTarget, fireMissiles, killTarget, cutReload, reloadLeft } from '../railshooter/combat.js';
import { burst, holdFire, setBoltGraze } from '../railshooter/shots.js';
import { flashJudge } from '../railshooter/lockon.js';
import { playTone, playNoise } from '../../audio/sfx.js';
import { sfxRoar } from './sounds.js';
import { ISLAND_SHOOTER as T } from '../../dialogues.js';
import { G, rr } from './state.js';

const HYDRA_R = 14, HYDRA_N = 2;
const BOOM_DELAY = 0.3, BOOM_R = 1.8;
const FREEZE_T = 2, SHATTER_R = 6, SHATTER_N = 6;
const VENOM_T = 5;
const CLOUD_N = 6, CLOUD_T = 3, CLOUD_R = 3, CLOUD_TICK = 0.5;
// Revu le 23/12 (« ne fonctionne pas bien ») : il s'ouvrait au milieu des cibles verrouillées — dans le vide entre deux
// ennemis dispersés, ou sur des cibles que la salve allait abattre — n'abîmait rien, se voyait mal de haut (anneau
// debout) et l'écart gardé entre ennemis (index.js) repoussait ceux qu'il aspirait. Il s'ouvre maintenant sur la cible
// verrouillée la plus entourée, broie ce qui atteint son cœur (HOLE_CORE u) et se lit à plat.
const HOLE_T = 3, HOLE_PULL_R = 14, HOLE_SPEED = 7, HOLE_CORE = 1.6, HOLE_TICK = 0.4, HOLE_DMG = 0.5;
const THORNS_N = 12;
const SNOW_MAX = 4, TOP_N = 8, TOP_R = 18, TOP_MUL = 0.5;
// Une flaque tous les PUDDLE_GAP u parcourus : traînée régulière, quelle que soit la vitesse.
const PUDDLE_N = 32, PUDDLE_T = 3, PUDDLE_R = 1.4, PUDDLE_TICK = 0.4, PUDDLE_GAP = 1.15, PUDDLE_POP = 0.15;
const DRUM_R = 18;
// Frénésie : FRENZY_FULL salves pleines d'affilée (8 abattus en 4 s avant le 23/12 : impossible avec le rechargement).
const FRENZY_FULL = 3, FRENZY_T = 5;
const FLOWER_P = 0.125, FLOWER_T = 10;
const SHADOW_DELAY = 0.5;
const GROUNDED = 0.3;
const SWARM_EVERY = 8, SWARM_MAX = 4;
const STORM_EVERY = 3, STORM_N = 3, STORM_R = 60, STORM_H = 28, STORM_SHOW = 0.18, STORM_FAST = 1;
// Brume : le brouillard du niveau se resserre autour de la caméra (distance caméra–sonde + MIST_NEAR
// à + MIST_FAR) ; relatif à cette distance, sinon vu de haut (28 à 32 u) on ne verrait plus le sol.
const MIST_NEAR = 2, MIST_FAR = 16;
let _fog0 = null;
const ECLIPSE_T = 2;
const BURN_T = 3;
const BREATH_R = 14, BREATH_ANGLE = 0.6;
const HERMIT_MAX = 3;
const SONAR_R = 18, SONAR_N = 12, SONAR_T = 0.5;
const SLOW_T = 3, SLOW_K = 0.35;
// Baleine : un bond de WHALE_T s sur 2 × WHALE_L u, à travers le groupe d'ennemis le plus proche.
const WHALE_EVERY = 30, WHALE_T = 2.4, WHALE_L = 30, WHALE_H = 7, WHALE_R = 4.5, WHALE_BOSS = 6;
// Boussole : rayon de capture autour du réticule (hauteur d'écran NDC), vitesse du glissé.
const COMPASS_R = 0.3, COMPASS_K = 8;

let F = {};
let _applyCb = null;
const _later = [];
const _poison = new Map();
let _clouds = null, _holes = null, _puddles = null, _shadow = null;
let _cloudI = 0, _puddleI = 0, _puddleD = 0, _emberT = 0;
let _puddleGlow = null;
const _puddleData = [];
const _dm = new THREE.Object3D(), _pc = new THREE.Color();
let _fullRun = 0, _frenzyT = 0;
let _waveKills = 0, _stormT = STORM_EVERY, _bolts = null, _eclipseT = 0, _eclipseEl = null;
let _depth = 0, _snow = 0;
const FISH_WAIT = 1.2, HAMMER_CUT = 0.5, COVER_EVERY = 1, COVER_MUL = 0.5;
let _coverT = 0;
let _fishArm = false, _fishWait = 0;
let _hermit = 0, _waveHit = false, _slowT = 0, _slowEl = null, _sonarRing = null;
let _whale = null, _whaleT = WHALE_EVERY;
const _pull = { x: 0, y: 0 }, _shown = { x: 0, y: 0 };
const _lastP = new THREE.Vector3();
const _v = new THREE.Vector3();

const _isFoe = t => !!t && t.alive && t.kind !== 'bolt' && t.kind !== 'item' && t.kind !== 'crack';
const _isGround = t => !!t.K && t.K.ability !== 'fly';
const _foes = () => combatState().targets.filter(_isFoe);
const _dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// fx : drapeaux agrégés des objets possédés ; onChange : demande à items.js de recalculer ses effets (frénésie).
export function setEffects(fx, onChange) {
  F = fx ?? {};
  _applyCb = onChange;
}
export const isFrenzy = () => _frenzyT > 0;
export const isEclipse = () => _eclipseT > 0;
// Essaim : verrous en plus pour la vague en cours (la sonde y affiche une abeille par palier).
export const swarmLocks = () => F.swarm ? Math.min(SWARM_MAX, Math.floor(_waveKills / SWARM_EVERY)) : 0;
// Début de vague (index.js) : l'essaim repart de zéro, on finit chaque vague plus fort.
export function newWave() {
  const had = swarmLocks();
  _fishArm = true; _fishWait = FISH_WAIT;
  _waveKills = 0; _waveHit = false;
  if (had) _applyCb?.();
}
// Bernard-l'ermite : verrous gagnés vague après vague, tant qu'on ne prend pas de coup.
export const hermitLocks = () => F.hermit ? _hermit : 0;
export const snowLocks = () => F.snowball ? _snow : 0;
// Fin de vague (items.js) : une vague finie sans coup reçu lui vaut un verrou de plus.
export function waveDone() {
  if (!F.hermit || _waveHit || _hermit >= HERMIT_MAX) return;
  _hermit++;
  flashJudge(T.hermit(_hermit, HERMIT_MAX), '#F2C98A');
  playTone(660, { dur: 0.2, vol: 0.08, type: 'triangle', to: 880 });
  _applyCb?.();
}
// Sablier : vitesse de tout ce qui n'est pas la sonde (ennemis, leurs tirs).
export const foeTimeK = () => _slowT > 0 ? SLOW_K : 1;

// Boussole : le réticule montré (et qui verrouille) glisse du réticule visé vers l'ennemi le plus
// proche à l'écran ; ret n'est pas modifié (la souris ou le stick le gardent).
export function aimAssist(ret, dt) {
  let tx = 0, ty = 0;
  if (F.compass && G.phase === 'play') {
    const aspect = innerWidth / innerHeight;
    let bd = COMPASS_R;
    for (const t of _foes()) {
      _ndc.copy(t.pos).project(camera);
      if (_ndc.z >= 1) continue;
      const dx = _ndc.x - ret.x, dy = _ndc.y - ret.y, d = Math.hypot(dx * aspect, dy);
      if (d < bd) { bd = d; tx = dx; ty = dy; }
    }
  }
  const k = 1 - Math.exp(-dt * COMPASS_K);
  _pull.x += (tx - _pull.x) * k; _pull.y += (ty - _pull.y) * k;
  _shown.x = ret.x + _pull.x; _shown.y = ret.y + _pull.y;
  return _shown;
}

export function initEffects() {
  disposeEffects();
  setCombatHooks({ onImpact, onKill, onFire });
  setBoltGraze(_graze);
}

// Renvoi : le tir qui frôle la sonde repart vers son tireur (le plus proche de son point de départ),
// qui prend deux missiles. Sans tireur à portée, le tir est quand même dévié.
function _graze(b) {
  if (!F.reflect) return false;
  const src = _v.set(b.fx, b.fy, b.fz);
  let best = null, bd = 8;
  for (const t of _foes()) { const d = t.pos.distanceTo(src); if (d < bd) { bd = d; best = t; } }
  if (best) fireMissiles([best], 2);
  burst(b.pos, 0xE6F6FF, 14, 10);
  playTone(1200, { dur: 0.15, vol: 0.07, type: 'square', to: 1800 });
  return true;
}

// ── MAILLES ──────────────────────────────────────────────────────────────────
function _meshPool(n, make) {
  const a = [];
  for (let i = 0; i < n; i++) { const m = make(); m.visible = false; scene.add(m); a.push(m); }
  return a;
}
const _basic = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, transparent: true, depthWrite: false, ...o });

function _ensureClouds() {
  _clouds ??= _meshPool(CLOUD_N, () => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), _basic(0x9AE86B, { opacity: 0.3 }));
    m.userData = { t: 0, tick: 0 };
    return m;
  });
}
function _ensureHoles() {
  _holes ??= _meshPool(2, () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.9, 14, 10), new THREE.MeshBasicMaterial({ color: 0x0C0618 })));
    // À plat : le disque d'accrétion qui tourne, et une onde qui se resserre vers le centre (l'aspiration).
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.7, 32, 1, 0, Math.PI * 1.6), _basic(0xB67CFF, { opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    ring.rotation.x = -Math.PI / 2;
    const pull = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 48), _basic(0xB67CFF, { opacity: 0.5, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    pull.rotation.x = -Math.PI / 2;
    g.add(ring, pull);
    g.userData = { t: 0, tick: 0 };
    return g;
  });
}
// Flaque de lave : contour irrégulier, croûte sombre, cœur jaune, quelques éclats. Teinte d'instance
// = refroidissement (blanc = brûlant, puis orange, puis rouge sombre).
function _lavaTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const blob = (r, col) => {
    x.beginPath();
    for (let k = 0; k <= 14; k++) {
      const a = k / 14 * Math.PI * 2, rr2 = r * (0.78 + 0.22 * Math.sin(a * 3 + 1.3) * Math.cos(a * 2 + 0.4));
      x.lineTo(32 + Math.cos(a) * rr2, 32 + Math.sin(a) * rr2);
    }
    x.closePath(); x.fillStyle = col; x.fill();
  };
  blob(30, '#4A140C'); blob(25, '#E2461A'); blob(18, '#FF8A2A'); blob(10, '#FFD45A');
  x.fillStyle = '#FFF4C8';
  for (const [px, py] of [[26, 28], [36, 34], [31, 39], [40, 26]]) x.fillRect(px, py, 2, 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function _ensurePuddles() {
  if (_puddles) return;
  const geo = new THREE.PlaneGeometry(PUDDLE_R * 2, PUDDLE_R * 2); geo.rotateX(-Math.PI / 2);
  const mk = (mat) => {
    const m = new THREE.InstancedMesh(geo, mat, PUDDLE_N);
    m.frustumCulled = false; m.renderOrder = 2;
    for (let i = 0; i < PUDDLE_N; i++) { _dm.position.set(0, -500, 0); _dm.scale.setScalar(0.0001); _dm.updateMatrix(); m.setMatrixAt(i, _dm.matrix); m.setColorAt(i, _pc.setRGB(1, 1, 1)); }
    scene.add(m); return m;
  };
  _puddles = mk(new THREE.MeshBasicMaterial({ map: _lavaTex(), transparent: true, depthWrite: false }));
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,150,60,.9)'); g.addColorStop(1, 'rgba(255,90,30,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  _puddleGlow = mk(new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  _puddleData.length = 0;
  for (let i = 0; i < PUDDLE_N; i++) _puddleData.push({ t: 0, tick: 0, x: 0, y: 0, z: 0, rot: 0, s: 1 });
}
function _ensureShadow() {
  if (_shadow) return;
  _shadow = new THREE.Group();
  _shadow.add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshBasicMaterial({ color: 0x1A1030 })));
  _shadow.add(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 6, 20), _basic(0xB67CFF, { opacity: 0.9, blending: THREE.AdditiveBlending })));
  scene.add(_shadow);
}

// ── CROCHETS DU COMBAT ───────────────────────────────────────────────────────
function onImpact(tgt, { gen, killed }) {
  if (tgt.kind === 'bolt' || tgt.kind === 'item' || tgt.kind === 'crack') return;
  const base = combatDamage();
  // Collier de fleurs : de temps en temps, l'ennemi touché change de camp.
  if (F.flowers && tgt.K && !tgt.ally && !killed && Math.random() < FLOWER_P) {
    tgt.ally = FLOWER_T;
    burst(tgt.pos, 0x7CFF8A, 20, 8);
    playTone(880, { dur: 0.25, vol: 0.08, type: 'triangle', to: 1320 });
  }
  if (gen) return;   // les missiles dérivés n'en lancent pas d'autres
  const origin = combatState().origin;
  if (F.hydra) {
    const near = _foes().filter(t => t !== tgt && !t.immune && t.pos.distanceTo(tgt.pos) < HYDRA_R)
      .sort((a, b) => a.pos.distanceTo(tgt.pos) - b.pos.distanceTo(tgt.pos)).slice(0, HYDRA_N);
    if (near.length) { burst(tgt.pos, 0xFF4FB0, 12, 9); fireMissiles(near, 0.5); }
  }
  if (F.pierce && origin) {
    const dx = tgt.pos.x - origin.x, dz = tgt.pos.z - origin.z, len = Math.hypot(dx, dz) || 1;
    let hit = false;
    for (const t of _foes()) {
      if (t === tgt) continue;
      const rx = t.pos.x - tgt.pos.x, rz = t.pos.z - tgt.pos.z;
      const along = (rx * dx + rz * dz) / len, side = Math.abs(rx * dz - rz * dx) / len;
      if (along > 0 && along < F.pierce && side < 1.8) { hitTarget(t, base * 0.75, false); hit = true; }
    }
    if (hit) playTone(1900, { dur: 0.12, vol: 0.06, type: 'sawtooth', to: 700 });
  }
  if (F.boomerang && origin) {
    const from = tgt.pos.clone();
    _later.push({ t: BOOM_DELAY, fn: () => _boomerang(from, base) });
  }
  if (F.frost && tgt.K && !killed) tgt.frozen = Math.max(tgt.frozen ?? 0, FREEZE_T);
  if (F.venom && !killed) _poison.set(tgt, { t: VENOM_T, tick: 1, col: 0x7CFF8A });
  if (F.burn && !killed) _poison.set(tgt, { t: BURN_T, tick: 1, col: 0xFF6A2A });
  if (F.spore) _cloud(tgt.pos.x, tgt.pos.z);
}

// Le missile revient vers le joueur : tout ce qui est près du trajet prend la moitié des dégâts.
function _boomerang(from, base) {
  const to = combatState().origin;
  if (!to) return;
  const sx = to.x - from.x, sz = to.z - from.z, l2 = sx * sx + sz * sz || 1;
  for (const t of combatState().targets) {
    if (!t.alive || t.immune || t.kind === 'item') continue;
    const u = Math.max(0, Math.min(1, ((t.pos.x - from.x) * sx + (t.pos.z - from.z) * sz) / l2));
    if (Math.hypot(t.pos.x - (from.x + sx * u), t.pos.z - (from.z + sz * u)) < BOOM_R) hitTarget(t, base * 0.5, true);
  }
  for (let k = 1; k <= 4; k++) burst(_v.set(from.x + sx * k / 5, from.y + (to.y - from.y) * k / 5 + 0.8, from.z + sz * k / 5), 0xFFE14D, 4, 5);
  playTone(500, { dur: 0.2, vol: 0.05, type: 'triangle', to: 900 });
}

function onKill(tgt) {
  if (tgt.kind === 'bolt' || tgt.kind === 'item' || tgt.kind === 'crack') return;
  _poison.delete(tgt);
  if (F.hammer) cutReload(HAMMER_CUT);
  if (F.swarm) {
    const had = swarmLocks();
    _waveKills++;
    const now = swarmLocks();
    if (now > had) {
      flashJudge(T.swarm(now, SWARM_MAX), '#FFC21A');
      playNoise(220, { dur: 0.35, vol: 0.08, q: 6 });
      playTone(330, { dur: 0.3, vol: 0.06, type: 'sawtooth', to: 360, cutoff: 1200 });
      _applyCb?.();
    }
  }
  // Un gelé abattu éclate : six éclats sur ses voisins.
  if (F.frost && tgt.frozen > 0 && _depth < 1) {
    _depth++;
    const base = combatDamage();
    const near = _foes().filter(t => t !== tgt && !t.immune && t.pos.distanceTo(tgt.pos) < SHATTER_R)
      .sort((a, b) => a.pos.distanceTo(tgt.pos) - b.pos.distanceTo(tgt.pos)).slice(0, SHATTER_N);
    burst(tgt.pos, 0xBFE4FF, 30, 16);
    playNoise(5000, { dur: 0.25, vol: 0.1, q: 3, type: 'highpass' });
    for (const t of near) { hitTarget(t, base * 0.6, true); burst(t.pos, 0xBFE4FF, 6, 7); }
    _depth--;
  }
}

function onFire(locks, full) {
  if (F.frenzy) {
    _fullRun = full ? _fullRun + 1 : 0;
    if (_fullRun >= FRENZY_FULL && _frenzyT <= 0) {
      _frenzyT = FRENZY_T; _fullRun = 0;
      flashJudge(T.frenzy, '#FF3355');
      [0, 7, 12, 19].forEach((k, i) => setTimeout(() => playTone(440 * Math.pow(2, k / 12), { dur: 0.18, vol: 0.08, type: 'sawtooth' }), i * 60));
      _applyCb?.();
    }
  }
  const { origin } = combatState();
  // Boule de neige : elle grossit à chaque salve pleine d'affilée et fond à la première qui ne l'est pas.
  if (F.snowball && locks.length) {
    const was = _snow;
    _snow = full ? Math.min(SNOW_MAX, _snow + 1) : 0;
    if (_snow !== was) {
      _applyCb?.();
      if (_snow > was) { flashJudge(T.snowball(_snow, SNOW_MAX), '#E8F4FF'); playTone(880 + _snow * 220, { dur: 0.2, vol: 0.07, type: 'triangle' }); }
    }
  }
  if (full && F.top && origin) _top(origin);
  // Lucioles : deux missiles de plus, sur les deux ennemis les plus proches de la sonde.
  if (F.fireflies && origin && locks.length) {
    const near = _foes().filter(t => !t.immune).sort((a, b) => a.pos.distanceTo(origin) - b.pos.distanceTo(origin)).slice(0, 2);
    if (near.length) {
      fireMissiles(near.length < 2 ? [near[0], near[0]] : near, 1);
      for (const s of [-1, 1]) burst(_v.set(origin.x + s * 1.2, origin.y + 2.2, origin.z), 0xEFFF7A, 6, 4);
    }
  }
  if (full && F.hourglass) _hourglass();
  if (F.shadow && locks.length) {
    const sub = locks.slice(0, Math.ceil(locks.length / 2));
    _later.push({ t: SHADOW_DELAY, fn: () => {
      fireMissiles(sub.filter(t => t.alive && !t.immune), 1);
      if (_shadow) burst(_shadow.position, 0xB67CFF, 8, 6);
    } });
  }
  // Dragon (3 écailles) : à chaque salve depuis le 23/12 ; seulement sur une salve pleine, avec 8 ou 9 verrous, il ne
  // crachait presque jamais.
  if (F.breath && origin && locks.length) _breath(origin);
  if (!full || !origin) return;
  if (F.storm) _storm(STORM_N);
  if (F.eclipse) _eclipse();
  if (F.drum) {
    let n = 0;
    for (const t of _foes()) if (_dist2(t.pos, origin) < DRUM_R) { t.vuln = 1; burst(t.pos, 0xFFB347, 6, 6); n++; }
    playTone(70, { dur: 0.5, vol: 0.3, type: 'sine', to: 40 });
    playTone(110, { dur: 0.25, vol: 0.2, type: 'triangle', to: 70 });
    if (n) playNoise(300, { dur: 0.3, vol: 0.1, to: 120, q: 1 });
  }
  if (F.hole) {
    const ground = [...new Set(locks)].filter(t => t.alive && _isGround(t));
    if (ground.length) {
      _ensureHoles();
      const h = _holes.find(m => m.userData.t <= 0);
      if (h) {
        const foes = _foes().filter(_isGround), around = c => foes.filter(t => _dist2(t.pos, c.pos) < HOLE_PULL_R).length;
        const c = ground.reduce((a, b) => around(b) > around(a) ? b : a);
        h.position.set(c.pos.x, G.H(c.pos.x, c.pos.z) + 1.3, c.pos.z);
        h.userData.t = HOLE_T; h.userData.tick = HOLE_TICK; h.visible = true;
        playTone(120, { dur: 0.8, vol: 0.14, type: 'sine', to: 40 });
      }
    }
  }
}

// Nuage d'orage : n éclairs du ciel sur les ennemis les plus proches du réticule à l'écran
// (au centre en vue normale, sous la souris en vue de haut), chacun pour deux missiles de dégâts.
const _ndc = new THREE.Vector3();
function _storm(n) {
  const { origin, reticle } = combatState();
  if (!origin) return;
  const rx = reticle?.x ?? 0, ry = reticle?.y ?? 0;
  const off = t => {
    _ndc.copy(t.pos).project(camera);
    return _ndc.z < 1 && Math.abs(_ndc.x) < 1 && Math.abs(_ndc.y) < 1 ? Math.hypot(_ndc.x - rx, _ndc.y - ry) : Infinity;
  };
  const picks = _foes().filter(t => !t.immune && _dist2(t.pos, origin) < STORM_R && off(t) < Infinity)
    .sort((a, b) => off(a) - off(b)).slice(0, n);
  if (!picks.length) return;
  _ensureBolts();
  const base = combatDamage();
  picks.forEach((t, i) => {
    const b = _bolts[i];
    const top = t.pos.y + STORM_H, line = b.children[0].geometry, p = line.attributes.position;
    for (let k = 0; k <= 10; k++) {
      const j = k && k < 10 ? 1.2 : 0;
      p.setXYZ(k, t.pos.x + rr(-j, j), top - (top - t.pos.y) * k / 10, t.pos.z + rr(-j, j));
    }
    p.needsUpdate = true; line.computeBoundingSphere();
    const glow = b.children[1];
    glow.position.set(t.pos.x, (top + t.pos.y) / 2, t.pos.z); glow.scale.set(1, top - t.pos.y, 1);
    b.userData.t = STORM_SHOW; b.visible = true;
    hitTarget(t, base * 2, false);
    burst(t.pos, 0xFFF27A, 24, 14);
  });
  playNoise(4000, { dur: 0.14, vol: 0.16, q: 0.8, type: 'highpass' });
  playTone(55, { dur: 1.0, vol: 0.24, type: 'sine', to: 32 });
}
function _ensureBolts() {
  _bolts ??= _meshPool(STORM_N, () => {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(33), 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xFFFBD0 }));
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1, 8, 1, true), _basic(0xFFF27A, { opacity: 0.7, blending: THREE.AdditiveBlending }));
    const g = new THREE.Group(); g.add(line, glow); g.userData = { t: 0 };
    return g;
  });
}

// Éclipse : l'arène plonge dans le noir, missiles ×3 (items.js lit isEclipse), les ennemis se taisent.
function _eclipse() {
  const was = _eclipseT > 0;
  _eclipseT = ECLIPSE_T;
  holdFire(ECLIPSE_T);
  if (!_eclipseEl) {
    _eclipseEl = document.createElement('div');
    Object.assign(_eclipseEl.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '57', opacity: '0',
      transition: 'opacity .35s', background: 'radial-gradient(ellipse at center, rgba(4,2,10,.35) 0%, rgba(4,2,10,.8) 75%)' });
    document.body.appendChild(_eclipseEl);
  }
  _eclipseEl.style.opacity = '1';
  if (was) return;
  flashJudge(T.eclipse, '#FFC23A');
  playTone(98, { dur: 1.6, vol: 0.22, type: 'sine', to: 70 });
  playTone(147, { dur: 1.2, vol: 0.1, type: 'triangle', to: 110 });
  _applyCb?.();
}

// Souffle du Dragon : un cône de feu dans la direction visée.
function _breath(origin) {
  const yaw = combatState().yaw, fx = Math.sin(yaw), fz = Math.cos(yaw), base = combatDamage();
  for (const t of _foes()) {
    if (t.immune) continue;
    const dx = t.pos.x - origin.x, dz = t.pos.z - origin.z, d = Math.hypot(dx, dz);
    if (d > BREATH_R || d < 0.5 || Math.acos(Math.min(1, (dx * fx + dz * fz) / d)) > BREATH_ANGLE) continue;
    hitTarget(t, base * 2, false);
    burst(t.pos, 0xFF6A2A, 10, 8);
  }
  for (let k = 1; k <= 6; k++) burst(_v.set(origin.x + fx * k * 2.2, origin.y + 1, origin.z + fz * k * 2.2), k % 2 ? 0xFF6A2A : 0xFFC23A, 10 + k * 3, 6 + k);
  sfxRoar(0);
}

// Hérisson : un cœur perdu lance douze missiles (répartis si les cibles sont moins nombreuses).
export function onPlayerHit() {
  _waveHit = true;
  if (_hermit && F.hermit) {
    _hermit = 0;
    flashJudge(T.hermitLost, '#F2C98A');
    _applyCb?.();
  }
  const origin = combatState().origin;
  if (F.sonar && origin) _sonar(origin);
  if (!F.thorns || !origin) return;
  const foes = _foes().filter(t => !t.immune).sort((a, b) => a.pos.distanceTo(origin) - b.pos.distanceTo(origin));
  if (!foes.length) return;
  fireMissiles(Array.from({ length: THORNS_N }, (_, i) => foes[i % foes.length]), 1);
  burst(_v.set(origin.x, origin.y + 1, origin.z), 0xFF8A3D, 30, 14);
  playTone(300, { dur: 0.4, vol: 0.12, type: 'sawtooth', to: 900, cutoff: 2500 });
}

// Sonar : une onde part de la sonde, un missile pour chaque ennemi qu'elle touche (les plus proches d'abord).
function _sonar(origin) {
  const hit = _foes().filter(t => !t.immune && _dist2(t.pos, origin) < SONAR_R)
    .sort((a, b) => a.pos.distanceTo(origin) - b.pos.distanceTo(origin)).slice(0, SONAR_N);
  if (hit.length) fireMissiles(hit, 1);
  if (!_sonarRing) {
    _sonarRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64), _basic(0x5CFFB0, { opacity: 0.8, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    _sonarRing.rotation.x = -Math.PI / 2;
    scene.add(_sonarRing);
  }
  _sonarRing.position.set(origin.x, G.H(origin.x, origin.z) + 0.4, origin.z);
  _sonarRing.userData.t = SONAR_T; _sonarRing.visible = true;
  flashJudge(T.sonar, '#5CFFB0');
  playTone(1320, { dur: 0.5, vol: 0.1, type: 'sine', to: 660 });
  playTone(1980, { dur: 0.3, vol: 0.05, type: 'sine', to: 990 });
}

// Sablier : 3 s où tout ralentit, sauf la sonde et ses missiles ; un voile ambré le temps que ça dure.
function _hourglass() {
  if (_slowT <= 0) {
    flashJudge(T.hourglass, '#F2C14E');
    playTone(440, { dur: 0.9, vol: 0.12, type: 'triangle', to: 220 });
  }
  _slowT = SLOW_T;
  if (!_slowEl) {
    _slowEl = document.createElement('div');
    Object.assign(_slowEl.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '57', opacity: '0', transition: 'opacity .3s',
      background: 'radial-gradient(ellipse at center, rgba(242,193,78,0) 45%, rgba(242,193,78,.22) 100%)' });
    document.body.appendChild(_slowEl);
  }
  _slowEl.style.opacity = '1';
}

// Baleine : bâtie une fois, tête vers +Z, à l'échelle du terrain (~6 u de long).
function _ensureWhale() {
  if (_whale) return;
  const blue = new THREE.MeshLambertMaterial({ color: 0x3F6FD8, flatShading: true });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1.6, 18, 12), blue); body.scale.set(0.8, 0.7, 1.4);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1.58, 18, 12, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), new THREE.MeshLambertMaterial({ color: 0xDCE8FF, flatShading: true }));
  belly.scale.copy(body.scale);
  const tail = new THREE.Group(); tail.position.z = -2.1;
  for (const s of [-1, 1]) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), blue);
    f.scale.set(0.9, 0.15, 0.45); f.position.set(s * 0.7, 0, -0.5); f.rotation.y = -s * 0.4; tail.add(f);
  }
  _whale = new THREE.Group();
  _whale.add(body, belly, tail);
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial({ color: 0x0A0A12 }));
    e.position.set(s * 1.1, 0.1, 1.25); _whale.add(e);
  }
  _whale.userData = { t: 0, tail, from: new THREE.Vector3(), dir: new THREE.Vector3(), eaten: new Set() };
  _whale.visible = false;
  scene.add(_whale);
}
function _launchWhale(p) {
  // Le groupe visé : les plus proches, ceux qu'on a devant soi d'abord (on la voit passer).
  const yaw = combatState().yaw, fx = Math.sin(yaw), fz = Math.cos(yaw);
  const key = t => _dist2(t.pos, p) + ((t.pos.x - p.x) * fx + (t.pos.z - p.z) * fz < 0 ? 1000 : 0);
  const foes = _foes().filter(t => !t.immune).sort((a, b) => key(a) - key(b)).slice(0, 5);
  if (!foes.length) return false;
  _ensureWhale();
  const cx = foes.reduce((s, t) => s + t.pos.x, 0) / foes.length, cz = foes.reduce((s, t) => s + t.pos.z, 0) / foes.length;
  // En travers du regard : elle passe sur le groupe de gauche à droite (ou l'inverse), jamais sur la sonde.
  const side = Math.random() < 0.5 ? -1 : 1;
  const W = _whale.userData;
  W.dir.set(fz * side, 0, -fx * side);
  W.from.set(cx - W.dir.x * WHALE_L, 0, cz - W.dir.z * WHALE_L);
  W.t = WHALE_T; W.eaten.clear();
  _whale.visible = true;
  flashJudge(T.whale, '#3F6FD8');
  playTone(80, { dur: 1.6, vol: 0.25, type: 'sine', to: 45 });
  playNoise(400, { dur: 0.8, vol: 0.12, to: 150, q: 0.7 });
  return true;
}
function _updateWhale(dt, p) {
  if (F.whale && G.phase === 'play' && (_whaleT -= dt) <= 0) _whaleT = _launchWhale(p) ? WHALE_EVERY : 1;
  if (!_whale?.visible) return;
  const W = _whale.userData;
  if ((W.t -= dt) <= 0) {
    _whale.visible = false;
    burst(_v.copy(_whale.position), 0xBFEFFF, 30, 12);
    return;
  }
  const u = 1 - W.t / WHALE_T, x = W.from.x + W.dir.x * WHALE_L * 2 * u, z = W.from.z + W.dir.z * WHALE_L * 2 * u;
  const ground = Math.max(G.H(x, z), G.waterY);
  _whale.position.set(x, ground - 1.5 + Math.sin(u * Math.PI) * (WHALE_H + 1.5), z);
  _whale.rotation.set(-Math.cos(u * Math.PI) * 0.7, Math.atan2(W.dir.x, W.dir.z), 0, 'YXZ');
  W.tail.rotation.x = Math.sin(G.t * 9) * 0.35;
  if (u < 0.08 || u > 0.92) burst(_v.set(x, ground + 0.3, z), 0xBFEFFF, 6, 8);
  const base = combatDamage();
  for (const t of _foes()) {
    if (t.immune || W.eaten.has(t) || _dist2(t.pos, _whale.position) > WHALE_R || Math.abs(t.pos.y - _whale.position.y) > WHALE_R + 2) continue;
    W.eaten.add(t);
    burst(t.pos, 0x3F6FD8, 16, 10);
    if (t.maxHull) hitTarget(t, base * WHALE_BOSS, false);   // un boss y laisse des plumes, sans être avalé
    else killTarget(t);
  }
}

function _cloud(x, z) {
  _ensureClouds();
  // Un nuage déjà là tout près : on le prolonge au lieu d'en empiler un (les dégâts s'additionnaient).
  const near = _clouds.find(c => c.userData.t > 0 && Math.hypot(c.position.x - x, c.position.z - z) < CLOUD_R * 0.8);
  if (near) { near.userData.t = CLOUD_T; return; }
  const c = _clouds[_cloudI++ % CLOUD_N];
  c.position.set(x, G.H(x, z) + 0.6, z); c.scale.setScalar(CLOUD_R * 0.6);
  c.userData.t = CLOUD_T; c.userData.tick = CLOUD_TICK; c.visible = true;
}

// ── À CHAQUE FRAME ───────────────────────────────────────────────────────────
export function updateEffects(dt, p) {
  const base = combatDamage();
  for (let i = _later.length - 1; i >= 0; i--) if ((_later[i].t -= dt) <= 0) { const { fn } = _later[i]; _later.splice(i, 1); fn(); }
  if (G.phase !== 'play') return;

  if (F.cover && reloadLeft() > 0 && (_coverT -= dt) <= 0) {
    _coverT = COVER_EVERY;
    const near = _foes().filter(t => !t.immune).sort((a, b) => _dist2(a.pos, p) - _dist2(b.pos, p))[0];
    if (near) fireMissiles([near], COVER_MUL);
  } else if (!(reloadLeft() > 0)) _coverT = 0;

  // Ennemis étourdis par le tambour.
  for (const t of combatState().targets) if (t.vuln > 0) t.vuln -= dt;

  // Venin et brûlure du Dragon.
  for (const [t, e] of _poison) {
    if (!t.alive || (e.t -= dt) <= 0) { _poison.delete(t); continue; }
    if ((e.tick -= dt) <= 0) { e.tick = 1; hitTarget(t, Math.max(1, base * 0.5), true); burst(t.pos, e.col, 3, 4); }
  }

  // Gros poisson : armé à chaque vague ; dès qu'un ennemi de plus d'un missile de PV est en jeu, on laisse FISH_WAIT s
  // à son escouade pour arriver, puis le plus solide présent tombe.
  if (F.fish && _fishArm) {
    const cap = damageBase(), big = _foes().filter(t => t.K && !t.maxHull && t.hull > cap);
    if (big.length && (_fishWait -= dt) <= 0) {
      const f = big.reduce((a, b) => b.hull > a.hull ? b : a);
      f.hull = f.hullSeen = cap;
      burst(f.pos, 0x3D8BFF, 18, 9);
      playTone(300, { dur: 0.3, vol: 0.12, type: 'triangle', to: 110 });
      _fishArm = false;
    }
  }

  if ((F.storm || F.stormFast) && (_stormT -= dt) <= 0) { _stormT = F.stormFast ? STORM_FAST : STORM_EVERY; _storm(1); }
  _updateMist(dt, p);
  for (const b of _bolts ?? []) {
    if (!b.visible) continue;
    if ((b.userData.t -= dt) <= 0) b.visible = false;
    else b.children[1].material.opacity = 0.7 * b.userData.t / STORM_SHOW;
  }
  if (_eclipseT > 0 && (_eclipseT -= dt) <= 0) { _eclipseT = 0; if (_eclipseEl) _eclipseEl.style.opacity = '0'; _applyCb?.(); }

  if (_clouds) for (const c of _clouds) {
    if (c.userData.t <= 0) continue;
    c.userData.t -= dt;
    c.scale.setScalar(CLOUD_R * (0.6 + 0.4 * Math.min(1, (CLOUD_T - c.userData.t) / 0.4)) * (1 + Math.sin(G.t * 4 + c.id) * 0.04));
    c.material.opacity = 0.3 * Math.min(1, c.userData.t);
    if ((c.userData.tick -= dt) <= 0) {
      c.userData.tick = CLOUD_TICK;
      for (const t of _foes()) if (_dist2(t.pos, c.position) < CLOUD_R && Math.abs(t.pos.y - c.position.y) < 5) hitTarget(t, base * 0.3, true);
    }
    if (c.userData.t <= 0) c.visible = false;
  }

  if (_holes) for (const h of _holes) {
    if (h.userData.t <= 0) continue;
    h.userData.t -= dt;
    h.rotation.y += dt * 6;
    h.scale.setScalar(Math.min(1, (HOLE_T - h.userData.t) / 0.25) * Math.min(1, h.userData.t / 0.3));
    const pull = h.children[2], u = (G.t * 1.5) % 1;
    pull.scale.setScalar(1 + (1 - u) * (HOLE_PULL_R * 0.6 - 1)); pull.material.opacity = 0.55 * u;
    const tick = (h.userData.tick -= dt) <= 0;
    if (tick) h.userData.tick = HOLE_TICK;
    for (const t of _foes()) {
      if (!_isGround(t) || _dist2(t.pos, h.position) > HOLE_PULL_R) continue;
      const dx = h.position.x - t.pos.x, dz = h.position.z - t.pos.z, d = Math.hypot(dx, dz);
      if (d > 0.7) { t.pos.x += dx / d * HOLE_SPEED * dt; t.pos.z += dz / d * HOLE_SPEED * dt; }
      t.hold = 0.15;
      if (tick && d < HOLE_CORE) { hitTarget(t, combatDamage() * HOLE_DMG, true); burst(t.pos, 0xB67CFF, 4, 5); }
    }
    if (h.userData.t <= 0) { h.visible = false; burst(h.position, 0xB67CFF, 20, 10); }
  }

  const grounded = p.y - G.H(p.x, p.z) < GROUNDED;

  // Sillage de lave : en se déplaçant au sol (marche comme course : on court presque tout le temps,
  // retour du 25/10), une flaque tous les PUDDLE_GAP u ; elle brûle 3 s en refroidissant.
  if (F.trail) {
    _ensurePuddles();
    const step = Math.hypot(p.x - _lastP.x, p.z - _lastP.z);
    if (grounded && step < 3) _puddleD += step;   // un saut de téléportation ne pose rien
    if (_puddleD >= PUDDLE_GAP) {
      _puddleD = 0;
      const d = _puddleData[_puddleI++ % PUDDLE_N];
      Object.assign(d, { t: PUDDLE_T, tick: 0.1, x: p.x, y: G.H(p.x, p.z) + 0.06, z: p.z, rot: Math.random() * Math.PI * 2, s: 0.85 + Math.random() * 0.3 });
    }
  }
  _lastP.copy(p);
  if (_puddles) {
    _emberT -= dt;
    _puddleData.forEach((d, i) => {
      if (d.t <= 0) return;
      d.t -= dt;
      if ((d.tick -= dt) <= 0) {
        d.tick = PUDDLE_TICK;
        for (const t of _foes()) if (_isGround(t) && Math.hypot(t.pos.x - d.x, t.pos.z - d.z) < PUDDLE_R + 0.5) hitTarget(t, base * 0.5, true);
      }
      const age = PUDDLE_T - d.t, heat = Math.max(0, d.t / PUDDLE_T);
      // Apparition en éclaboussure, puis elle rétrécit en refroidissant.
      const sc = d.t <= 0 ? 0.0001 : d.s * Math.min(1, age / PUDDLE_POP) * (0.55 + 0.45 * heat);
      _dm.position.set(d.x, d.y, d.z); _dm.rotation.set(0, d.rot, 0); _dm.scale.setScalar(sc); _dm.updateMatrix();
      _puddles.setMatrixAt(i, _dm.matrix);
      _dm.scale.setScalar(sc * 1.9); _dm.updateMatrix(); _puddleGlow.setMatrixAt(i, _dm.matrix);
      _pc.setRGB(1, 0.45 + 0.55 * heat, 0.3 + 0.7 * heat * heat); _puddles.setColorAt(i, _pc);
      _puddleGlow.setColorAt(i, _pc.multiplyScalar(heat * 0.8));
      if (_emberT <= 0 && heat > 0.4 && Math.random() < 0.25) burst(_v.set(d.x, d.y + 0.3, d.z), 0xFFB45A, 2, 3);
    });
    if (_emberT <= 0) _emberT = 0.12;
    for (const m of [_puddles, _puddleGlow]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  if (_frenzyT > 0 && (_frenzyT -= dt) <= 0) { _frenzyT = 0; _applyCb?.(); }
  if (_slowT > 0 && (_slowT -= dt) <= 0) { _slowT = 0; if (_slowEl) _slowEl.style.opacity = '0'; }
  if (_sonarRing?.visible) {
    const u = 1 - (_sonarRing.userData.t -= dt) / SONAR_T;
    _sonarRing.scale.setScalar(1 + u * SONAR_R);
    _sonarRing.material.opacity = 0.8 * (1 - u);
    if (u >= 1) _sonarRing.visible = false;
  }
  _updateWhale(dt, p);

  // Ombre : un double sombre qui tourne autour du joueur.
  if (F.shadow) {
    _ensureShadow();
    const a = G.t * 1.1 + Math.PI;
    _shadow.position.set(p.x + Math.sin(a) * 1.7, p.y + 2.1 + Math.sin(G.t * 2.3) * 0.12, p.z + Math.cos(a) * 1.7);
    _shadow.rotation.y = G.t * 2;
  } else if (_shadow) _shadow.visible = false;
}

// Toupie : huit petits missiles sur les ennemis autour de la sonde (les plus proches reprennent les
// coups en trop s'il y en a moins de huit), et un anneau d'éclats.
function _top(origin) {
  const near = _foes().filter(t => !t.immune && t.pos.distanceTo(origin) < TOP_R).sort((a, b) => a.pos.distanceTo(origin) - b.pos.distanceTo(origin)).slice(0, TOP_N);
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; burst(_v.set(origin.x + Math.cos(a) * 1.6, origin.y + 1, origin.z + Math.sin(a) * 1.6), 0xFF7FB0, 4, 6); }
  playTone(520, { dur: 0.35, vol: 0.08, type: 'triangle', to: 1560 });
  if (near.length) fireMissiles(Array.from({ length: TOP_N }, (_, i) => near[i % near.length]), TOP_MUL);
}


function _updateMist(dt, p) {
  const fog = scene.fog;
  if (!fog || (!F.mist && !_fog0)) return;
  if (!_fog0) _fog0 = { near: fog.near, far: fog.far };
  const d = camera.position.distanceTo(p), k = Math.min(1, dt * 1.5);
  const near = F.mist ? d + MIST_NEAR : _fog0.near, far = F.mist ? d + MIST_FAR : _fog0.far;
  fog.near += (near - fog.near) * k; fog.far += (far - fog.far) * k;
  if (!F.mist && Math.abs(fog.far - _fog0.far) < 1) { fog.near = _fog0.near; fog.far = _fog0.far; _fog0 = null; }
}

export function disposeEffects() {
  setCombatHooks(null); setBoltGraze(null);
  _later.length = 0; _poison.clear(); _fullRun = 0; _frenzyT = 0;
  _waveKills = 0; _stormT = STORM_EVERY; _eclipseT = 0;
  _hermit = 0; _waveHit = false; _slowT = 0; _whaleT = WHALE_EVERY; _pull.x = _pull.y = 0;
  _slowEl?.remove(); _slowEl = null;
  if (_fog0 && scene.fog) { scene.fog.near = _fog0.near; scene.fog.far = _fog0.far; }
  _fog0 = null;
  _eclipseEl?.remove(); _eclipseEl = null;
  for (const b of _bolts ?? []) { b.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); scene.remove(b); }
  _bolts = null;
  _snow = 0; _puddleD = 0; _emberT = 0;
  for (const m of [_puddles, _puddleGlow]) if (m) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); scene.remove(m); }
  _puddleGlow = null; _puddleData.length = 0;
  for (const pool of [_clouds, _holes]) for (const m of pool ?? []) {
    m.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    scene.remove(m);
  }
  if (_shadow) {
    _shadow.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    scene.remove(_shadow);
  }
  for (const o of [_sonarRing, _whale]) if (o) { o.traverse(c => { if (c.isMesh) { c.geometry.dispose(); c.material.dispose(); } }); scene.remove(o); }
  _sonarRing = _whale = null;
  _clouds = _holes = _puddles = _shadow = null;
  F = {}; _applyCb = null; _fishArm = false;
}
