// Objets façon Binding of Isaac, deux familles :
//
// Objets — entre certaines vagues (missions.js, offerings), une offrande apparaît
// devant le joueur : deux socles, un objet sur chacun. On marche sur celui qu'on
// veut, l'autre s'effondre. Les objets durent toute la mission et se cumulent.
// Chacun a une rareté (w : poids du tirage) : avec un petit lot tous au même
// poids, chaque run finissait avec le meilleur build (retour du 17/10). Certains
// sont des marchés (plus fort mais fragile, plus solide mais lent).
//
// Fioles — l'équivalent des pilules d'Isaac : les ennemis en lâchent parfois une,
// qu'on ramasse en l'abattant (comme un ravitaillement). On ne sait qu'en la
// prenant si c'est un bonus ou un malus, et il dure 20 s. Chaque type a sa couleur
// pour la mission ; une fois bue, celles de cette couleur affichent leur nom.
//
// Synergies — deux objets précis ensemble débloquent un effet caché (SYNERGIES).
//
// Effets sur le tir : setCombatMods (railshooter/combat.js) ; sur la marche :
// setMoveMods (player.js) ; cœurs, sève et aimant : index.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, camera } from '../../world.js';
import { setCombatMods, fireAt, addShield } from '../railshooter/combat.js';
import { burst } from '../railshooter/shots.js';
import { playTone } from '../../audio/sfx.js';
import { setMoveMods } from '../../player.js';
import { makeLookGroup } from './units.js';
import { ISLAND_SHOOTER as T } from '../../dialogues.js';
import { G } from './state.js';

// w : poids au tirage (3 commun, 2 peu commun, 1 rare). icon : forme de l'icône.
// mods : effets sur le tir (voir combat.js). move : sur la marche. hp / hpSet : cœurs
// max en plus / fixés. regen : un cœur tous les n abattus. shieldNow : cœurs bleus
// (boucliers) donnés tout de suite. Autres drapeaux : buddy, magnet.
export const ITEMS = {
  lava:      { w: 1, col: 0xFF5522, icon: 'mask',    mods: { dmg: 1 } },
  hawk:      { w: 1, col: 0x7FE3E0, icon: 'eye',     mods: { step: 0.5, radius: 1.5 } },
  owl:       { w: 3, col: 0xC9B27A, icon: 'eye',     mods: { step: 0.67 } },
  teeth:     { w: 1, col: 0xF2EEDD, icon: 'teeth',   mods: { extra: 2 } },
  splash:    { w: 3, col: 0xE8D29A, icon: 'gem',     mods: { splash: 4, splashP: 0.05 } },
  chain:     { w: 1, col: 0xB8FF3A, icon: 'pair',    mods: { chainP: 0.5 } },
  buddy:     { w: 1, col: 0xFF6FA8, icon: 'mask',    buddy: true },
  heart:     { w: 3, col: 0xFF3355, icon: 'heart',   hp: 1 },
  shield2:   { w: 3, col: 0x88DDFF, icon: 'shield',  mods: { shieldMax: 1 }, shieldNow: 1 },
  feather:   { w: 3, col: 0xFFFFFF, icon: 'feather', move: { speed: 1.5 } },
  overdrive: { w: 3, col: 0xFFE14D, icon: 'bolt',    mods: { superMul: 2 } },
  scope:     { w: 3, col: 0x9FB4FF, icon: 'scope',   mods: { range: 1.6 } },
  sap:       { w: 2, col: 0x6FCF5A, icon: 'drop',    regen: 25 },
  magnet:    { w: 3, col: 0xB0B0C0, icon: 'magnet',  magnet: true },
  pearl:     { w: 2, col: 0xF6E7FF, icon: 'pearl',   mods: { chainMax: 2, keepChain: true } },
  // Un seul cœur rouge était trop risqué (retour du 17/10) : il donne aussi 3 cœurs bleus.
  glass:     { w: 1, col: 0xBFEFFF, icon: 'mask',    mods: { dmg: 1, shieldMax: 3 }, hpSet: 1, shieldNow: 3 },
  stone:     { w: 2, col: 0x8A8A8A, icon: 'stone',   hp: 2, move: { speed: 0.8 } },
};

// Fioles : good dit la couleur du bandeau. t : durée (s) ; heal / invuln : instantané.
export const VIALS = {
  swift:    { good: true,  t: 20, move: { speed: 2 } },
  focus:    { good: true,  t: 20, mods: { step: 0.4 } },
  ghost:    { good: true,  invuln: 6 },
  heal:     { good: true,  heal: 99 },
  inverted: { good: false, t: 20, move: { invert: true } },
  heavy:    { good: false, t: 20, move: { speed: 1 / 1.5 } },
  shaky:    { good: false, t: 20, mods: { radius: 0.6 } },
  jam:      { good: false, t: 20, mods: { step: 2 } },
};
// Synergies : deux objets possédés ensemble débloquent un effet caché (bandeau à la découverte).
// Mêmes champs que les objets ; buddyRate accélère le Petit totem.
export const SYNERGIES = {
  sandChain: { needs: ['chain', 'splash'],     col: 0xE8D29A, mods: { chainP: 0.25, splashP: 0.25 } },
  predator:  { needs: ['hawk', 'owl'],         col: 0x7FE3E0, mods: { step: 0.7, radius: 1.2 } },
  twinMasks: { needs: ['lava', 'glass'],       col: 0xFF5522, mods: { dmg: 1 } },
  hungry:    { needs: ['buddy', 'teeth'],      col: 0xFF6FA8, buddyRate: 0.5 },
  resonance: { needs: ['overdrive', 'pearl'],  col: 0xFFE14D, mods: { superMul: 1.5 } },
  glassArmor:{ needs: ['shield2', 'glass'],    col: 0x88DDFF, mods: { shieldMax: 1 }, shieldNow: 1 },
};
// Évolution (façon Rez, gérée par index.js) : par forme, +1 verrou et verrouillage 10 % plus rapide.
let _evo = 0;
export function setEvolution(stage) { _evo = stage; _apply(); }

// Couleurs des fioles : une par type, tirée au hasard à chaque mission ; une fois bue, une
// fiole de cette couleur est reconnue (son nom s'affiche au-dessus), comme les pilules d'Isaac.
const VIAL_PALETTE = [0xB06BFF, 0xFF8A3D, 0x3DDCFF, 0xFFE14D, 0x7CFF8A, 0xFF4FA0, 0xFFFFFF, 0x8A8AFF];
const VIAL_N    = 6;
const VIAL_LIFE = 14;

const PICK_R    = 1.5;
const SPREAD    = 3.6;    // écart latéral des deux socles (à 2,4, les deux étiquettes se chevauchaient)
const AHEAD     = 6;
const BUDDY_R   = 1.8;
const BUDDY_FIRE = 1.3;
const BUDDY_RANGE = 40;

let _owned = [], _temps = [], _offer = null, _buddy = null, _buddyT = 0, _labels = null, _banner = null, _bannerT = 0;
let _vialMesh = null, _vialCols = {}, _known = new Set(), _vialLabels = null;
const _vials = [];
const _v = new THREE.Vector3(), _fwd = new THREE.Vector3(), _dummy = new THREE.Object3D(), _col = new THREE.Color();

export function initItems() {
  disposeItems();
  // Fiole : panse ronde et goulot, une seule géométrie instanciée.
  const body = new THREE.SphereGeometry(0.38, 12, 8), neck = new THREE.CylinderGeometry(0.1, 0.14, 0.4, 8);
  neck.translate(0, 0.42, 0);
  const geo = mergeGeometries([body, neck]);
  body.dispose(); neck.dispose();
  _vialMesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), VIAL_N);
  _vialMesh.frustumCulled = false;
  _vialMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(_vialMesh);
  for (let i = 0; i < VIAL_N; i++) {
    _vials.push({ i, kind: 'item', alive: false, pos: new THREE.Vector3() });
    _hideVial(i); _vialMesh.setColorAt(i, _col.setHex(0xFFFFFF));
  }
  const pal = [...VIAL_PALETTE].sort(() => Math.random() - 0.5);
  _vialCols = Object.fromEntries(Object.keys(VIALS).map((id, k) => [id, pal[k % pal.length]]));
  _known = new Set();
  _vialLabels = document.createElement('div');
  Object.assign(_vialLabels.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '55', fontFamily: 'monospace' });
  _vialLabels.innerHTML = _vials.map(() => `<div style="position:absolute;display:none;transform:translate(-50%,-100%);
    font-size:11px;letter-spacing:.08em;white-space:nowrap;text-shadow:0 0 6px rgba(0,0,0,.9)"></div>`).join('');
  document.body.appendChild(_vialLabels);
  _apply();
}

export function ownedItems() { return _owned; }
export function activeTemps() { return _temps; }
export function offerActive() { return !!_offer; }
// Socles de l'offrande en cours, pour la minimap.
export function offerSlots() { return _offer?.slots ?? []; }

// Tous les effets en cours, objets et fioles, combinés.
function _apply() {
  // Missiles un peu plus rapides et plus gros que dans le runner (retour du 17/10) ;
  // des objets pourront jouer dessus (mSpeed / mSize se multiplient).
  const m = { dmg: 1, splash: 0, splashP: 0, chainP: 0, step: 1, radius: 1, extra: 0, range: 1,
              superMul: 1, shieldMax: 1, chainMax: 4, keepChain: false, mSpeed: 1.35, mSize: 1.35 };
  const mv = { speed: 1, invert: false };
  const defs = [..._owned.map(id => ITEMS[id]), ..._synergies().map(id => SYNERGIES[id]), ..._temps.map(e => VIALS[e.id])];
  for (const d of defs) {
    const a = d.mods;
    if (a) {
      if (a.dmg) m.dmg += a.dmg;
      if (a.splash) { m.splash = Math.max(m.splash, a.splash); m.splashP = Math.min(1, m.splashP + a.splashP); }
      if (a.chainP) m.chainP = Math.min(1, m.chainP + a.chainP);
      if (a.step) m.step *= a.step;
      if (a.radius) m.radius *= a.radius;
      if (a.extra) m.extra += a.extra;
      if (a.range) m.range *= a.range;
      if (a.superMul) m.superMul *= a.superMul;
      if (a.shieldMax) m.shieldMax += a.shieldMax;
      if (a.chainMax) m.chainMax += a.chainMax;
      if (a.keepChain) m.keepChain = true;
      if (a.mSpeed) m.mSpeed *= a.mSpeed;
      if (a.mSize) m.mSize *= a.mSize;
    }
    if (d.move?.speed) mv.speed *= d.move.speed;
    if (d.move?.invert) mv.invert = true;
  }
  m.extra += _evo;
  m.step *= 1 - 0.1 * _evo;
  setCombatMods(m);
  setMoveMods(mv);
}

function _synergies() { return Object.keys(SYNERGIES).filter(id => SYNERGIES[id].needs.every(n => _owned.includes(n))); }

// ── ICÔNES ───────────────────────────────────────────────────────────────────
// Une forme par famille d'objet, à la couleur de l'objet : on les reconnaît de loin.
function _icon(id) {
  const { col, icon } = ITEMS[id], g = new THREE.Group();
  const mat = c => new THREE.MeshBasicMaterial({ color: c });
  const add = (geo, c = col, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat(c)); m.position.set(x, y, z); g.add(m); return m; };
  if (icon === 'mask') {
    const { g: head, mark } = makeLookGroup('tikiHead');
    mark.material.color.setHex(col);
    head.scale.setScalar(0.55);
    g.add(head);
  } else if (icon === 'eye') {
    add(new THREE.TorusGeometry(0.38, 0.08, 8, 24));
    add(new THREE.SphereGeometry(0.16, 12, 8), 0xFFFFFF);
  } else if (icon === 'gem') {
    g.add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.4), new THREE.MeshBasicMaterial({ color: col, wireframe: true })));
    add(new THREE.OctahedronGeometry(0.18));
  } else if (icon === 'pair') {
    add(new THREE.TetrahedronGeometry(0.3), col, -0.25, -0.15); add(new THREE.TetrahedronGeometry(0.3), col, 0.25, 0.15);
  } else if (icon === 'heart') {
    add(new THREE.SphereGeometry(0.22, 12, 8), col, -0.17, 0.1); add(new THREE.SphereGeometry(0.22, 12, 8), col, 0.17, 0.1);
    add(new THREE.ConeGeometry(0.36, 0.5, 12), col, 0, -0.2).rotation.z = Math.PI;
  } else if (icon === 'teeth') {
    for (let k = -2; k <= 2; k++) add(new THREE.ConeGeometry(0.09, 0.32, 6), col, k * 0.17, -Math.abs(k) * 0.05).rotation.z = Math.PI;
    add(new THREE.TorusGeometry(0.4, 0.03, 6, 20, Math.PI), 0x8A6440, 0, 0.12).rotation.z = Math.PI;
  } else if (icon === 'shield') {
    add(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 6), col).rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 6), 0xFFFFFF, 0, 0, 0.03).rotation.x = Math.PI / 2;
  } else if (icon === 'feather') {
    const f = add(new THREE.ConeGeometry(0.16, 0.9, 6)); f.scale.z = 0.3; f.rotation.z = 0.5;
  } else if (icon === 'bolt') {
    add(new THREE.OctahedronGeometry(0.4)).scale.set(0.5, 1.2, 0.5);
  } else if (icon === 'scope') {
    add(new THREE.CylinderGeometry(0.12, 0.2, 0.8, 10)).rotation.z = Math.PI / 2;
    add(new THREE.TorusGeometry(0.2, 0.04, 6, 16), 0xFFFFFF, 0.4).rotation.y = Math.PI / 2;
  } else if (icon === 'drop') {
    add(new THREE.SphereGeometry(0.28, 12, 8), col, 0, -0.08); add(new THREE.ConeGeometry(0.25, 0.4, 12), col, 0, 0.25);
  } else if (icon === 'magnet') {
    add(new THREE.TorusGeometry(0.3, 0.1, 8, 16, Math.PI)).rotation.z = Math.PI;
    add(new THREE.BoxGeometry(0.2, 0.2, 0.2), 0xFF3355, -0.3, 0.05); add(new THREE.BoxGeometry(0.2, 0.2, 0.2), 0xFF3355, 0.3, 0.05);
  } else if (icon === 'pearl') {
    add(new THREE.SphereGeometry(0.3, 16, 12));
  } else {
    add(new THREE.DodecahedronGeometry(0.4, 0));
  }
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 8), new THREE.MeshBasicMaterial({ color: col, transparent: true,
    opacity: 0.15, depthWrite: false, blending: THREE.AdditiveBlending })));
  return g;
}

function _pedestal() {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.65, 1.1, 6),
    new THREE.MeshLambertMaterial({ color: 0x8A8070, flatShading: true }));
  m.position.y = 0.55;
  return m;
}

// Tirage pondéré de n objets différents, pas encore possédés.
function _draw(n) {
  const pool = Object.keys(ITEMS).filter(id => !_owned.includes(id)), out = [];
  while (out.length < n && pool.length) {
    let r = Math.random() * pool.reduce((s, id) => s + ITEMS[id].w, 0);
    const k = pool.findIndex(id => (r -= ITEMS[id].w) < 0);
    out.push(pool.splice(k, 1)[0]);
  }
  return out;
}

// ── OFFRANDE ─────────────────────────────────────────────────────────────────
// Deux objets posés devant le joueur. false s'il n'y a plus rien à offrir.
export function spawnOffering(p) {
  const pool = _draw(2);
  if (!pool.length) return false;
  camera.getWorldDirection(_fwd); _fwd.y = 0; _fwd.normalize();
  const rx = -_fwd.z, rz = _fwd.x;
  _offer = { slots: pool.map((id, i) => {
    const off = pool.length > 1 ? (i ? SPREAD : -SPREAD) : 0;
    let x = p.x + _fwd.x * AHEAD + rx * off, z = p.z + _fwd.z * AHEAD + rz * off;
    // Dans l'arène, l'offrande reste en deçà du mur.
    const r = Math.hypot(x, z);
    if (r > G.bound - 2) { x *= (G.bound - 2) / r; z *= (G.bound - 2) / r; }
    const y = Math.max(G.H(x, z), G.waterY);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.add(_pedestal());
    const icon = _icon(id);
    icon.position.y = 1.8;
    g.add(icon);
    scene.add(g);
    burst(_v.set(x, y + 1, z), ITEMS[id].col, 30, 10);
    return { id, g, icon, x, z };
  }) };
  playTone(520, { dur: 0.6, vol: 0.1, type: 'triangle', to: 1040 });
  _labels = document.createElement('div');
  Object.assign(_labels.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '56', fontFamily: 'monospace' });
  _labels.innerHTML = _offer.slots.map(s => `<div style="position:absolute;transform:translate(-50%,-100%);text-align:center;
      color:${_hex(ITEMS[s.id].col)};text-shadow:0 0 8px rgba(0,0,0,.8);width:190px">
      <div style="font-size:14px;letter-spacing:.1em;white-space:nowrap">${T.items[s.id].name}</div>
      <div style="font-size:10px;opacity:.85;margin-top:4px;color:#FFF;line-height:1.4">${T.items[s.id].desc}</div></div>`).join('');
  document.body.appendChild(_labels);
  return true;
}

export function clearOffering() {
  if (!_offer) return;
  for (const s of _offer.slots) {
    burst(_v.set(s.x, s.g.position.y + 1, s.z), 0x8A8070, 20, 8);
    _disposeObj(s.g);
  }
  _offer = null;
  _labels?.remove(); _labels = null;
}

function _take(id) {
  const had = _synergies();
  _owned.push(id);
  const def = ITEMS[id];
  _apply();
  if (def.hp) G.addMaxHp(def.hp);
  if (def.hpSet) G.setMaxHp(def.hpSet);
  for (let k = 0; k < (def.shieldNow ?? 0); k++) addShield();
  // Synergie découverte : son bandeau suit celui de l'objet.
  const fresh = _synergies().find(sid => !had.includes(sid));
  if (fresh) {
    for (let k = 0; k < (SYNERGIES[fresh].shieldNow ?? 0); k++) addShield();
    setTimeout(() => { if (_vialMesh) _showBanner(`${T.synergyKicker} · ${T.synergies[fresh].name}`, T.synergies[fresh].desc, _hex(SYNERGIES[fresh].col)); }, 2200);
  }
  if (def.buddy && !_buddy) {
    const { g, mark } = makeLookGroup('tikiHead');
    mark.material.color.setHex(def.col);
    g.scale.setScalar(0.3);
    scene.add(g);
    _buddy = g; _buddyT = BUDDY_FIRE;
  }
  _showBanner(T.items[id].name, T.items[id].desc, _hex(def.col));
  playTone(660, { dur: 0.25, vol: 0.12, type: 'triangle' });
  setTimeout(() => playTone(990, { dur: 0.35, vol: 0.12, type: 'triangle' }), 120);
  setTimeout(() => playTone(1320, { dur: 0.5, vol: 0.12, type: 'triangle' }), 240);
}

// ── FIOLES ───────────────────────────────────────────────────────────────────
function _hideVial(i) {
  _dummy.position.set(0, -500, 0); _dummy.scale.setScalar(0.0001); _dummy.updateMatrix(); _vialMesh.setMatrixAt(i, _dummy.matrix);
}

export function spawnVial(pos) {
  const v = _vials.find(x => !x.alive);
  if (!v) return;
  const ids = Object.keys(VIALS), type = ids[Math.floor(Math.random() * ids.length)];
  Object.assign(v, { alive: true, type, col: _vialCols[type], hull: 1, value: 20, life: VIAL_LIFE });
  _vialMesh.setColorAt(v.i, _col.setHex(v.col)); _vialMesh.instanceColor.needsUpdate = true;
  v.pos.set(pos.x, Math.max(G.H(pos.x, pos.z), G.waterY) + 1.4, pos.z);
  v.baseY = v.pos.y;
  v.onKill = () => _drink(type);
}

// Couleur d'un type de fiole pour cette mission (HUD).
export function vialColor(id) { return _vialCols[id]; }

export function vialTargets(out) { for (const v of _vials) if (v.alive) out.push(v); }

function _drink(id) {
  const def = VIALS[id];
  _known.add(id);
  if (def.heal) G.heal(def.heal);
  else if (def.invuln) G.invuln(def.invuln);
  else {
    const cur = _temps.find(e => e.id === id);
    if (cur) cur.t = def.t; else _temps.push({ id, t: def.t });
    _apply();
  }
  _showBanner(T.vials[id].name, T.vials[id].desc, def.good ? '#7CFF8A' : '#FF5C6C');
  playTone(def.good ? 700 : 300, { dur: 0.4, vol: 0.12, type: 'triangle', to: def.good ? 1400 : 150 });
}

// Bandeau façon Isaac : le nom de l'objet et sa phrase, sous le réticule (en haut, il recouvrait la radio).
function _showBanner(name, desc, col) {
  _banner?.remove();
  _banner = document.createElement('div');
  Object.assign(_banner.style, { position: 'fixed', left: '50%', top: '68%', transform: 'translate(-50%,-50%)', zIndex: '57',
    pointerEvents: 'none', textAlign: 'center', fontFamily: 'monospace', color: col, transition: 'opacity .6s', opacity: '1',
    textShadow: `0 0 18px ${col}` });
  _banner.innerHTML = `<div style="font-size:24px;letter-spacing:.14em;padding-left:.14em;white-space:nowrap">${name}</div>
    <div style="font-size:13px;letter-spacing:.2em;margin-top:8px;color:#FFF">${desc}</div>`;
  document.body.appendChild(_banner);
  _bannerT = 2.6;
}

const _hex = c => '#' + c.toString(16).padStart(6, '0');

// ── BOUCLE ───────────────────────────────────────────────────────────────────
// Renvoie l'id de l'objet ramassé cette frame (sinon null).
export function updateItems(dt, p, targets) {
  let took = null;
  if (_bannerT > 0 && (_bannerT -= dt) <= 0.6 && _banner) _banner.style.opacity = '0';
  if (_bannerT <= 0 && _banner) { _banner.remove(); _banner = null; }

  // Fioles : fin des effets, puis celles qui flottent au sol (clignotent les 3 dernières secondes).
  if (_temps.some(e => (e.t -= dt) <= 0)) { _temps = _temps.filter(e => e.t > 0); _apply(); }
  for (const v of _vials) {
    if (!v.alive) { _hideVial(v.i); continue; }
    if ((v.life -= dt) <= 0) { v.alive = false; burst(v.pos, v.col, 8, 5); continue; }
    v.pos.y = v.baseY + Math.sin(G.t * 2.4 + v.i) * 0.25;
    if (v.life < 3 && Math.floor(v.life * 6) % 2) { _hideVial(v.i); continue; }
    _dummy.position.copy(v.pos); _dummy.rotation.set(0.3, G.t * 2, 0); _dummy.scale.setScalar(1);
    _dummy.updateMatrix(); _vialMesh.setMatrixAt(v.i, _dummy.matrix);
  }
  // Fioles reconnues : leur nom au-dessus, vert ou rouge.
  if (_vialLabels) _vials.forEach((v, i) => {
    const el = _vialLabels.children[i];
    let show = v.alive && _known.has(v.type) && v.pos.distanceTo(p) < 30;
    if (show) {
      _v.copy(v.pos).setY(v.pos.y + 0.9).project(camera);
      show = _v.z < 1 && Math.abs(_v.x) < 1.1 && Math.abs(_v.y) < 1.1;
      if (show) {
        el.style.left = `${(_v.x + 1) / 2 * innerWidth}px`; el.style.top = `${(1 - _v.y) / 2 * innerHeight}px`;
        el.textContent = T.vials[v.type].name; el.style.color = VIALS[v.type].good ? '#7CFF8A' : '#FF5C6C';
      }
    }
    el.style.display = show ? 'block' : 'none';
  });
  if (_vialMesh) _vialMesh.instanceMatrix.needsUpdate = true;

  if (_offer) {
    const W = innerWidth, H = innerHeight;
    _offer.slots.forEach((s, i) => {
      s.icon.rotation.y += dt * 1.4;
      s.icon.position.y = 1.8 + Math.sin(G.t * 2 + i) * 0.12;
      _v.set(s.x, s.g.position.y + 2.7, s.z).project(camera);
      const el = _labels.children[i];
      const vis = _v.z < 1 && Math.abs(_v.x) < 1.2 && Math.abs(_v.y) < 1.2;
      el.style.display = vis ? 'block' : 'none';
      if (vis) { el.style.left = `${(_v.x + 1) / 2 * W}px`; el.style.top = `${(1 - _v.y) / 2 * H}px`; }
      if (!took && G.phase === 'play' && Math.hypot(p.x - s.x, p.z - s.z) < PICK_R) took = s.id;
    });
    if (took) { _take(took); clearOffering(); }
  }

  // Petit totem : il tourne au-dessus des yeux (à hauteur de regard, il gênait la visée)
  // et tire sur l'ennemi le plus proche devant le joueur.
  if (_buddy) {
    const a = G.t * 1.5;
    _buddy.position.set(p.x + Math.sin(a) * BUDDY_R, p.y + 2.4 + Math.sin(G.t * 3) * 0.1, p.z + Math.cos(a) * BUDDY_R);
    _buddy.rotation.y = a + Math.PI / 2;
    if (G.phase === 'play' && (_buddyT -= dt) <= 0) {
      _buddyT = BUDDY_FIRE * (_synergies().includes('hungry') ? SYNERGIES.hungry.buddyRate : 1);
      camera.getWorldDirection(_fwd);
      let best = null, bd = BUDDY_RANGE;
      for (const t of targets) {
        if (!t.alive || t.immune || t.kind === 'bolt' || t.kind === 'item') continue;
        _v.subVectors(t.pos, p);
        const d = _v.length();
        if (d < bd && _v.dot(_fwd) > d * 0.3) { bd = d; best = t; }
      }
      if (best) { fireAt(best); burst(_buddy.position, ITEMS.buddy.col, 6, 6); playTone(1500, { dur: 0.08, vol: 0.05, type: 'square', to: 900 }); }
    }
  }
  return took;
}

function _disposeObj(o) {
  o.traverse(c => { if (c.isMesh) { c.geometry.dispose(); c.material.dispose(); } });
  scene.remove(o);
}

export function disposeItems() {
  clearOffering();
  if (_buddy) { _disposeObj(_buddy); _buddy = null; }
  if (_vialMesh) { _vialMesh.geometry.dispose(); _vialMesh.material.dispose(); scene.remove(_vialMesh); _vialMesh = null; }
  _vialLabels?.remove(); _vialLabels = null;
  _evo = 0;
  _vials.length = 0;
  _banner?.remove(); _banner = null; _bannerT = 0;
  _owned = []; _temps = [];
  setMoveMods({});
}
