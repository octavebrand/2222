// Mode du circuit Océan : la course ne se joue pas au nombre de tours mais à la
// récolte de spores, disputée avec les adversaires. Même distribution de rareté
// que le champ du level4 — ce qui est rare là-bas reste rare ici.
import * as THREE from 'three';
import { scene } from '../../world.js';
import { SPORE_TYPES, pickRandomSporeType, grantSpore } from '../spores.js';
import { MISC } from '../../dialogues.js';

const MAX_ACTIVE    = 13;
const MIN_SPAWN_GAP = 28;    // distance minimale à tout concurrent au moment de réapparaître
const PICK_R        = 2.6;
const PICK_VERT     = 2.8;
const AI_PICK_R     = 2.0;   // < PICK_R : les adversaires suivent une ligne, le joueur vise
const RESPAWN_MIN   = 0.3;
const RESPAWN_MAX   = 1.2;
const SCATTER_PCT   = 0.30;  // part de la récolte perdue sur un tir de la créature
const SCATTER_LIFE  = 8;     // secondes avant que les spores éparpillées disparaissent
const AI_LOOKAHEAD  = 90;
const AI_STEER      = 1.8;   // vitesse de correction latérale des adversaires

// Rareté → distance à la trajectoire idéale et hauteur. Les communes sont sur la
// ligne, les légendaires demandent de sortir de la route (perte de vitesse) ou de
// sauter. C'est le placement qui encode la difficulté, pas des obstacles.
const TIER_LAT  = [0.45, 0.68, 0.95, 1.15, 1.35];  // × roadHalf ; au-delà de 1.0 = hors piste
const TIER_Y    = [0.9,  1.3,  2.4,  3.5,  4.5];
const TIER_SIZE = [0.30, 0.36, 0.44, 0.52, 0.62];

function _tierOf(id) { return id <= 3 ? 0 : id <= 5 ? 1 : id <= 7 ? 2 : id <= 9 ? 3 : 4; }

let _path      = null;
let _roadHalf  = 5;
let _mesh      = null;
let _halo      = null;
let _pool      = [];
let _mine      = [];        // typeIds ramassés par le joueur, dans l'ordre
let _oppCounts = [];
let _elapsed   = 0;

const _dummy = new THREE.Object3D();
const _col   = new THREE.Color();

function _placeSpore(s, dist, typeId, opts = {}) {
  const tier = _tierOf(typeId);
  const { pos, right } = _path.getAt(dist);
  const lat = opts.lat ?? ((Math.random() < 0.5 ? -1 : 1) * _roadHalf * TIER_LAT[tier] * (0.55 + Math.random() * 0.45));
  s.active  = true;
  s.typeId  = typeId;
  s.dist    = ((dist % _path.totalLen) + _path.totalLen) % _path.totalLen;
  s.x       = pos.x + right.x * lat;
  s.z       = pos.z + right.z * lat;
  s.baseY   = pos.y + (opts.y ?? TIER_Y[tier]);
  s.size    = TIER_SIZE[tier];
  s.phase   = Math.random() * Math.PI * 2;
  s.respawn = 0;
  s.life    = opts.life ?? 0;   // 0 = permanente jusqu'à ramassage
}

function _despawn(s, delay) {
  s.active  = false;
  s.respawn = delay;
}

export function initOceanSpores(path, roadHalf) {
  disposeOceanSpores();
  _path     = path;
  _roadHalf = roadHalf;
  _mine     = [];
  _elapsed  = 0;

  const geo = new THREE.SphereGeometry(1, 8, 6);
  // MeshBasic et pas Phong : setColorAt ne module que la diffusion, jamais
  // l'émission — un matériau émissif rend toutes les instances blanches.
  const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95 });
  _mesh = new THREE.InstancedMesh(geo, mat, MAX_ACTIVE);
  _mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _mesh.frustumCulled = false;
  scene.add(_mesh);

  _halo = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22,
      depthWrite: false, blending: THREE.AdditiveBlending }),
    MAX_ACTIVE);
  _halo.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _halo.frustumCulled = false;
  scene.add(_halo);

  _shots = [];
  for (let i = 0; i < 4; i++) _shots.push({ active: false, x: 0, y: -500, z: 0, vx: 0, vz: 0, life: 0 });
  _shotMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.45, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xFFEE55 }), 4);
  _shotMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _shotMesh.frustumCulled = false;
  scene.add(_shotMesh);

  _pool = [];
  for (let i = 0; i < MAX_ACTIVE; i++) {
    const s = { active: false, typeId: 0, dist: 0, x: 0, z: 0, baseY: -500,
                size: 0.3, phase: 0, respawn: 0, life: 0 };
    // Répartition initiale sur tout le tracé pour que le premier tour ne soit pas vide
    _placeSpore(s, (i / MAX_ACTIVE) * path.totalLen, pickRandomSporeType());
    _pool.push(s);
  }
  _syncInstances();
}

export function setOpponentCount(n) {
  _oppCounts = new Array(n).fill(0);
}

function _syncInstances() {
  for (let i = 0; i < _pool.length; i++) {
    const s = _pool[i];
    if (s.active) {
      _dummy.position.set(s.x, s.baseY + Math.sin(_elapsed * 1.6 + s.phase) * 0.28, s.z);
      _dummy.rotation.set(0, _elapsed * 0.8 + s.phase, 0);
      _dummy.scale.setScalar(s.size);
    } else {
      _dummy.position.set(0, -500, 0);
      _dummy.scale.setScalar(0.0001);
      _dummy.rotation.set(0, 0, 0);
    }
    _dummy.updateMatrix();
    _mesh.setMatrixAt(i, _dummy.matrix);
    _col.setHex(SPORE_TYPES[s.typeId]?.color ?? 0xFFFFFF);
    _mesh.setColorAt(i, _col);

    if (s.active) { _dummy.scale.multiplyScalar(2.6); _dummy.updateMatrix(); }
    _halo.setMatrixAt(i, _dummy.matrix);
    _halo.setColorAt(i, _col);
  }
  _mesh.instanceMatrix.needsUpdate = true;
  _halo.instanceMatrix.needsUpdate = true;
  if (_mesh.instanceColor) _mesh.instanceColor.needsUpdate = true;
  if (_halo.instanceColor) _halo.instanceColor.needsUpdate = true;
}

// Distance curviligne la plus courte entre deux points du circuit fermé.
function _gapTo(d, racerDist) {
  const L    = _path.totalLen;
  const here = ((racerDist % L) + L) % L;
  const g    = ((d - here) % L + L) % L;
  return Math.min(g, L - g);
}

// Réapparition n'importe où sur le tracé, jamais calée devant le joueur : spawner
// devant lui donnait toute la récolte fraîche à celui qui mène, et mener suffisait
// alors à tout rafler. On évite juste de faire apparaître une spore sur le nez
// d'un concurrent.
function _respawnDist(playerDist, opponents) {
  const L = _path.totalLen;
  for (let tries = 0; tries < 8; tries++) {
    const d = Math.random() * L;
    if (_gapTo(d, playerDist) < MIN_SPAWN_GAP) continue;
    let ok = true;
    for (const o of opponents) if (_gapTo(d, o.dist) < MIN_SPAWN_GAP) { ok = false; break; }
    if (ok) return d;
  }
  return Math.random() * L;
}

// Renvoie le typeId ramassé par le joueur cette frame, ou -1.
export function updateOceanSpores(dt, playerPos, playerDist, opponents) {
  if (!_mesh || !_path) return -1;
  _elapsed += dt;
  const L = _path.totalLen;
  let picked = -1;

  for (const s of _pool) {
    if (!s.active) {
      s.respawn -= dt;
      if (s.respawn <= 0) _placeSpore(s, _respawnDist(playerDist, opponents), pickRandomSporeType());
      continue;
    }

    if (s.life > 0) {
      s.life -= dt;
      if (s.life <= 0) { _despawn(s, RESPAWN_MIN + Math.random() * RESPAWN_MAX); continue; }
    }

    const dx = playerPos.x - s.x, dz = playerPos.z - s.z;
    const dy = Math.abs(playerPos.y - s.baseY);
    if (dx * dx + dz * dz < PICK_R * PICK_R && dy < PICK_VERT) {
      picked = s.typeId;
      _mine.push(s.typeId);
      _despawn(s, RESPAWN_MIN + Math.random() * RESPAWN_MAX);
      continue;
    }

    for (let i = 0; i < opponents.length; i++) {
      const o  = opponents[i];
      const ox = o.mesh.position.x - s.x, oz = o.mesh.position.z - s.z;
      if (ox * ox + oz * oz < AI_PICK_R * AI_PICK_R) {
        _oppCounts[i] = (_oppCounts[i] || 0) + 1;
        _despawn(s, RESPAWN_MIN + Math.random() * RESPAWN_MAX);
        break;
      }
    }
  }

  // Pilotage latéral des adversaires : chacun vise la spore la plus proche devant
  // lui. La gourmandise diffère pour qu'ils ne prennent pas tous la même ligne.
  for (let i = 0; i < opponents.length; i++) {
    const o    = opponents[i];
    const here = ((o.dist % L) + L) % L;
    let bestGap = Infinity, target = null;
    for (const s of _pool) {
      if (!s.active) continue;
      if (_tierOf(s.typeId) > (i === 0 ? 2 : 4)) continue;   // l'un reste sage, l'autre ose
      const gap = ((s.dist - here) % L + L) % L;
      if (gap > 0.5 && gap < AI_LOOKAHEAD && gap < bestGap) { bestGap = gap; target = s; }
    }
    if (target) {
      const { pos, right } = _path.getAt(target.dist);
      const lat = (target.x - pos.x) * right.x + (target.z - pos.z) * right.z;
      o.side += Math.max(-AI_STEER * dt * 4, Math.min(AI_STEER * dt * 4, -lat - o.side));
    }
  }

  _syncInstances();
  return picked;
}

// Touché par la créature : une part de la récolte tombe derrière le joueur et
// reste rattrapable quelques secondes, par le joueur comme par les adversaires.
export function scatterSpores(playerPos, playerDist) {
  const n = Math.floor(_mine.length * SCATTER_PCT);
  if (n <= 0) return 0;
  const lost = _mine.splice(_mine.length - n, n);
  let placed = 0;
  for (const typeId of lost) {
    const s = _pool.find(p => !p.active);
    if (!s) break;
    _placeSpore(s, playerDist - 6 - Math.random() * 14, typeId, {
      lat:  (Math.random() * 2 - 1) * _roadHalf * 0.9,
      y:    1.0,
      life: SCATTER_LIFE,
    });
    placed++;
  }
  return lost.length;
}

// ── VOL ET TIRS ───────────────────────────────────────────────────────────────
// Toutes les spores des adversaires sont des compteurs : quand on leur en prend,
// on tire le type au hasard dans la même distribution. Suivre leur inventaire
// type par type ne changerait rien de visible et alourdirait la boucle.

export function stealFromOpponent(i, n) {
  const have = _oppCounts[i] || 0;
  const take = Math.min(have, n);
  if (take <= 0) return 0;
  _oppCounts[i] = have - take;
  for (let k = 0; k < take; k++) _mine.push(pickRandomSporeType());
  return take;
}

export function stealFromPlayer(i, n) {
  const take = Math.min(_mine.length, n);
  if (take <= 0) return 0;
  _mine.splice(_mine.length - take, take);
  _oppCounts[i] = (_oppCounts[i] || 0) + take;
  return take;
}

// Projectile du joueur : touche un adversaire et lui fait lâcher des spores au
// sol, rattrapables par tout le monde. Le tir ne vole pas directement — il
// ouvre une opportunité, ce qui laisse une chance aux autres de récupérer.
const SHOT_SPEED = 90;
const SHOT_LIFE  = 1.6;
const SHOT_R     = 3.2;
const SHOT_DROP  = 3;
let _shots     = [];
let _shotMesh  = null;

export function fireShot(pos, yaw) {
  const s = _shots.find(v => !v.active);
  if (!s) return false;
  s.active = true;
  s.x = pos.x; s.y = pos.y + 0.6; s.z = pos.z;
  s.vx = Math.sin(yaw) * SHOT_SPEED;
  s.vz = Math.cos(yaw) * SHOT_SPEED;
  s.life = SHOT_LIFE;
  return true;
}

// Retourne l'index de l'adversaire touché cette frame, ou -1.
export function updateShots(dt, opponents) {
  if (!_shotMesh) return -1;
  let hitIdx = -1;
  for (let k = 0; k < _shots.length; k++) {
    const s = _shots[k];
    if (s.active) {
      s.x += s.vx * dt; s.z += s.vz * dt;
      s.life -= dt;
      if (s.life <= 0) s.active = false;
      for (let i = 0; i < opponents.length && s.active; i++) {
        const o  = opponents[i];
        const dx = o.mesh.position.x - s.x, dz = o.mesh.position.z - s.z;
        if (dx * dx + dz * dz < SHOT_R * SHOT_R) {
          s.active = false;
          hitIdx   = i;
          _dropFrom(i, o.mesh.position);
        }
      }
    }
    _dummy.position.set(s.active ? s.x : 0, s.active ? s.y : -500, s.active ? s.z : 0);
    _dummy.scale.setScalar(s.active ? 1 : 0.0001);
    _dummy.updateMatrix();
    _shotMesh.setMatrixAt(k, _dummy.matrix);
  }
  _shotMesh.instanceMatrix.needsUpdate = true;
  return hitIdx;
}

function _dropFrom(i, pos) {
  const have = _oppCounts[i] || 0;
  const take = Math.min(have, SHOT_DROP);
  if (take <= 0) return;
  _oppCounts[i] = have - take;
  for (let k = 0; k < take; k++) {
    const sp = _pool.find(p => !p.active);
    if (!sp) break;
    const typeId = pickRandomSporeType();
    const tier   = _tierOf(typeId);
    sp.active = true; sp.typeId = typeId;
    sp.x = pos.x + (Math.random() - 0.5) * 6;
    sp.z = pos.z + (Math.random() - 0.5) * 6;
    sp.baseY = pos.y + 0.4;
    sp.size = TIER_SIZE[tier];
    sp.phase = Math.random() * Math.PI * 2;
    sp.life = SCATTER_LIFE;
    sp.dist = _nearestDist(sp.x, sp.z);
  }
}

// Les adversaires ciblent les spores par distance sur le path : une spore lâchée
// en plein monde a besoin de sa coordonnée curviligne pour être visée.
function _nearestDist(x, z) {
  const L = _path.totalLen;
  let best = 0, bestD2 = Infinity;
  for (let d = 0; d < L; d += 8) {
    const { pos } = _path.getAt(d);
    const dx = x - pos.x, dz = z - pos.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) { bestD2 = d2; best = d; }
  }
  return best;
}

export function getMySpores()      { return [..._mine]; }
export function getOppCounts()     { return [..._oppCounts]; }

// 1 = premier. Égalité tranchée en faveur du joueur.
export function getRank() {
  return 1 + _oppCounts.filter(c => c > _mine.length).length;
}

export function disposeOceanSpores() {
  for (const m of [_mesh, _halo, _shotMesh]) {
    if (!m) continue;
    m.geometry.dispose();
    m.material.dispose();
    scene.remove(m);
  }
  _mesh = _halo = _shotMesh = null;
  _shots = [];
  _pool = [];
  _mine = [];
  _oppCounts = [];
  _path = null;
}

// ── ÉCRAN DE FIN + CHOIX DES SPORES GARDÉES ──────────────────────────────────
// Le classement décide combien de spores on emporte, le joueur décide lesquelles.
// C'est là que la rareté compte : la course se joue à la quantité, le butin à la
// qualité. Sans ça une course rapporterait bien plus de spores que le champ.

export function keepAllowance(rank, perf) {
  return Math.max(1, 4 - rank) + (perf >= 1 ? 1 : 0);
}

export function showSporeResult(r, onDismiss) {
  const el = document.createElement('div');
  Object.assign(el.style, {
    position: 'fixed', inset: '0', display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center', overflowY: 'auto',
    background: 'rgba(0,0,0,0.86)', color: '#fff', fontFamily: 'monospace',
    letterSpacing: '0.05em', zIndex: '9999', padding: '20px', boxSizing: 'border-box',
  });

  const counts = {};
  for (const id of r.mine) counts[id] = (counts[id] || 0) + 1;
  const types = Object.keys(counts).map(Number).sort((a, b) => b - a);
  const picked = {};
  let total = 0;

  const rankLabel = MISC.raceRank(r.rank, r.oppCounts.length + 1);
  const oppLine   = r.oppCounts.map((c, i) => `adversaire ${i + 1} · ${c}`).join('   ');

  el.innerHTML = `
    <div style="font-size:0.65em;opacity:0.4;letter-spacing:0.35em;margin-bottom:16px">R É C O L T E</div>
    <div style="font-size:3.2em;font-weight:bold;line-height:1">${r.mine.length}</div>
    <div style="font-size:0.75em;opacity:0.45;letter-spacing:0.25em;margin-bottom:10px">SPORES</div>
    <div style="font-size:1em;color:#FFD700;letter-spacing:0.2em;margin-bottom:4px">${rankLabel}</div>
    <div style="font-size:0.7em;opacity:0.4;margin-bottom:10px">${oppLine}</div>
    ${r.newScore ? `<div style="color:#FFD700;font-size:0.8em;letter-spacing:0.2em;margin-bottom:10px">NOUVEAU RECORD</div>` : ''}
    <div style="font-size:1.2em;font-weight:bold;margin-bottom:22px">+${r.gain.toLocaleString('fr-FR')} DATA</div>
    <div id="sp-head" style="font-size:0.8em;opacity:0.75;letter-spacing:0.12em;margin-bottom:12px"></div>
    <div id="sp-grid" style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;max-width:640px;margin-bottom:22px"></div>
    <button id="sp-ok" style="background:rgba(255,255,255,.08);color:#fff;border:1px solid rgba(255,255,255,.25);
      padding:10px 26px;cursor:pointer;font:inherit;font-size:0.8em;letter-spacing:0.2em">${MISC.raceKeepConfirm}</button>
  `;
  document.body.appendChild(el);

  const head = el.querySelector('#sp-head');
  const grid = el.querySelector('#sp-grid');

  function refresh() {
    head.textContent = r.mine.length === 0
      ? MISC.raceKeepEmpty
      : `${MISC.raceKeepChoose} — ${total} / ${r.keep}`;
    for (const id of types) {
      const card = grid.querySelector(`[data-id="${id}"]`);
      const take = picked[id] || 0;
      const t    = SPORE_TYPES[id];
      card.querySelector('.sp-n').textContent = `${take} / ${counts[id]}`;
      card.style.borderColor = take > 0 ? `#${t.color.toString(16).padStart(6, '0')}` : 'rgba(255,255,255,.15)';
      card.style.opacity     = (total >= r.keep && take === 0) ? '0.35' : '1';
    }
  }

  for (const id of types) {
    const t    = SPORE_TYPES[id];
    const hex  = `#${t.color.toString(16).padStart(6, '0')}`;
    const card = document.createElement('div');
    card.dataset.id = String(id);
    Object.assign(card.style, {
      border: '1px solid rgba(255,255,255,.15)', padding: '10px 14px', cursor: 'pointer',
      textAlign: 'center', minWidth: '86px', transition: 'border-color .15s, opacity .15s',
    });
    card.innerHTML =
      `<div style="width:16px;height:16px;border-radius:50%;background:${hex};margin:0 auto 6px;
         box-shadow:0 0 10px ${hex}"></div>` +
      `<div style="font-size:0.7em;letter-spacing:0.1em">${t.name}</div>` +
      `<div class="sp-n" style="font-size:0.75em;opacity:0.6;margin-top:4px"></div>`;
    // Un clic ajoute ; quand on ne peut plus ajouter (quota atteint ou type
    // épuisé), le même clic remet ce type à zéro — pas de second bouton.
    card.addEventListener('click', () => {
      const take = picked[id] || 0;
      if (take < counts[id] && total < r.keep) { picked[id] = take + 1; total++; }
      else                                     { picked[id] = 0;        total -= take; }
      refresh();
    });
    grid.appendChild(card);
  }
  refresh();

  const done = () => {
    document.removeEventListener('keydown', onKey);
    for (const [id, n] of Object.entries(picked)) for (let i = 0; i < n; i++) grantSpore(+id);
    el.remove();
    onDismiss();
  };
  const onKey = e => { if (e.code === 'Enter' || e.code === 'Space') done(); };
  el.querySelector('#sp-ok').addEventListener('click', done);
  setTimeout(() => document.addEventListener('keydown', onKey), 400);
}
