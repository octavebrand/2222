// Règle du rail shooter, indépendante de l'endroit où on l'utilise (circuit,
// niveau, séquence…). L'hôte fournit à chaque frame la caméra, l'origine du tir
// (le joueur), son cap, les cibles et la position du réticule ; il appelle
// pressFire / releaseFire sur sa touche de tir et combatPlayerHit quand le
// joueur encaisse. Le reste — salves, points, chaîne, surcharge, bouclier — vit ici.
//
// Une cible est un objet { kind, pos, alive, col } ; en option :
//   hull    — points de coque : un verrou par point restant, une touche en retire un
//   value   — points quand elle est abattue (sinon KILL_PTS selon kind)
//   onHit   — appelé sur une touche non mortelle
//   onKill  — appelé quand elle est abattue (alive est déjà à false)
//   immune  — vrai le temps d'un bouclier : verrouillable, mais les missiles ricochent
//   weak    — dégâts multipliés (un ennemi sonné du glacier encaisse ×2)
//
// Pas de jugement du relâché sur le temps : on l'oubliait en pleine course et
// ça n'apportait pas de fun (retour du 14/10). Comme dans Rez, c'est le jeu qui
// cale la musique : les impacts tombent sur les doubles-croches quoi qu'il arrive
// — si le morceau a une grille (bpmBeats) ; sinon ils s'égrènent à intervalle fixe.
import { playTone } from '../../audio/sfx.js';
import { cueManager } from '../../audio/CueManager.js';
import { initShots, disposeShots, fireVolley, updateMissiles, updateBolts, burst, updateSparks, enemyBolts, blastBolts, setMissileMods } from './shots.js';
import { initLockon, disposeLockon, startLock, releaseLock, clearLocks, updateLockon, popScore, flashJudge, setSuperReady, setLockMods, lockMax, LOCK_MAX } from './lockon.js';

export { enemyBolts, LOCK_MAX };

const KILL_PTS     = { drone: 10, bolt: 3, opp: 30 };
const HIT_PTS      = 5;      // touche non mortelle sur une cible à coque
const CHAIN_MAX    = 4;      // la chaîne monte d'un cran à chaque salve pleine, retombe à ×1 quand on encaisse
const SUPER_KILLS  = 30;     // kills pour remplir la surcharge ; le relâché suivant part en super attaque
const SUPER_RANGE  = 160;
const SUPER_MAX    = 24;
export const SHIELD_KILLS = 20;   // kills pour un bouclier (10 était trop généreux)
const SCALE        = [0, 3, 5, 7, 10, 12, 15, 17];   // demi-tons, pentatonique mineure : une note par impact
const FREE_STEP    = 0.09;   // écart entre impacts quand le morceau n'a pas de grille (tempo changeant)
const CHAIN_R      = 18;     // ricochet : portée du missile relancé depuis un ennemi abattu
const MODS0 = { dmg: 1, splash: 0, splashP: 1, chainP: 0, step: 1, radius: 1, extra: 0, range: 1,
                superMul: 1, shieldMax: 1, chainMax: CHAIN_MAX, keepChain: false, mSpeed: 1, mSize: 1 };

let _o = {};
let _s = null;
let _origin = null, _yaw = 0, _camera = null, _targets = [], _now = 0;
// Objets du mode de tir de l'île (islandShooter/items.js). Par défaut, aucun effet.
//   dmg      — coque retirée par impact
//   splash / splashP — rayon de l'éclaboussure (1 dégât autour) et sa chance à chaque impact
//   chainP   — chance qu'un ennemi abattu relance un missile vers le plus proche
//   step / radius / range — multiplicateurs du temps de verrouillage, du cercle du réticule, de la portée
//   extra    — verrous en plus (salve plus grande, multiplicateur compris)
//   superMul — la surcharge se remplit d'autant plus vite
//   shieldMax — boucliers gagnés en stock (1 = pas de stock)
//   chainMax / keepChain — plafond de la chaîne, et encaisser ne la fait que baisser d'un cran
//   mSpeed / mSize — missiles plus rapides / plus gros
let _mods = { ...MODS0 };
export function setCombatMods(m) {
  _mods = { ...MODS0, ...m };
  setLockMods({ step: _mods.step, radius: _mods.radius, dmg: _mods.dmg, extra: _mods.extra, range: _mods.range });
  setMissileMods({ speed: _mods.mSpeed, size: _mods.mSize });
  if (_s) _s.shield = Math.min(_s.shield, _mods.shieldMax);
}

const _hex = c => '#' + (c ?? 0xFFFFFF).toString(16).padStart(6, '0');

// opts.root     — tonique des notes d'impact, en Hz (à accorder sur le morceau)
// opts.onSuper  — effets de l'hôte au déclenchement d'une super attaque
// opts.onImpact — effets de l'hôte à chaque impact (secousse…)
// opts.onKill   — à chaque cible abattue (hors tirs ennemis), ce qu'elle rapporte à l'hôte
// opts.showPoints — false : pas de points flottants (circuit aux tours, où ils ne comptent pas)
// opts.lockRange — [min, max] de distance verrouillable (défaut : celui de la caméra de poursuite)
// opts.onFullSalvo — à chaque salve pleine (le public de l'arène applaudit)
export function initCombat(opts = {}) {
  _o = { root: 329.63, showPoints: true, ...opts };
  _mods = { ...MODS0 };
  _s = { points: 0, chain: 1, bestChain: 1, super: 0, supers: 0, fullSalvos: 0, bestSalvo: 0,
         kills: { drone: 0, opp: 0, bolt: 0 }, shieldKills: 0, shield: 0 };   // shield : boucliers en stock
  initShots();
  initLockon(opts.lockRange);
}

export function combatStats() { return _s; }

export function pressFire() { if (_s) startLock(); }

// now : horloge du morceau (s) — sert à caler les impacts sur la grille.
export function releaseFire(now) {
  if (!_s) return;
  let locks = releaseLock();
  const superShot = _s.super >= 1;
  if (!locks.length && !superShot) return;
  if (superShot) {
    locks = _superTargets();
    _s.super = 0; _s.supers++;
    setSuperReady(false);
    flashJudge('SURCHARGE', '#FFE14D');
    playTone(2400, { dur: 0.6, vol: 0.12, type: 'sawtooth', to: 90, cutoff: 3500 });
    playTone(90,   { dur: 0.5, vol: 0.35, type: 'sine', to: 30 });
    _o.onSuper?.();
  } else {
    if (locks.length === lockMax()) {
      _s.chain = Math.min(_mods.chainMax, _s.chain + 1); _s.fullSalvos++;
      _o.onFullSalvo?.();
      flashJudge(`SALVE PLEINE · ×${_s.chain}`, '#FFE14D');
    }
    playTone(1600, { dur: 0.22, vol: 0.09, type: 'sawtooth', to: 200, cutoff: 2600 });
    playTone(150,  { dur: 0.18, vol: 0.24, type: 'sine', to: 45 });
  }
  _s.bestChain = Math.max(_s.bestChain, _s.chain);
  // Sans grille calibrée, le 120 BPM de repli tomberait à côté de la musique : impacts à intervalle fixe.
  const grid = cueManager.isBeatCalibrated();
  if (locks.length) fireVolley(locks, now, grid ? 15 / cueManager.getBPM() : FREE_STEP, grid ? cueManager.getBeatOrigin() : null);
}

// Tout ce qui est devant l'origine et à portée, un verrou par point de coque,
// les plus proches d'abord.
function _superTargets() {
  if (!_origin) return [];
  const fx = Math.sin(_yaw), fz = Math.cos(_yaw);
  const out = [];
  for (const t of _targets) {
    if (!t.alive) continue;
    const dx = t.pos.x - _origin.x, dz = t.pos.z - _origin.z;
    if (dx * fx + dz * fz < 0 || Math.hypot(dx, dz) > SUPER_RANGE) continue;
    for (let i = 0; i < Math.min(Math.ceil((t.hull ?? 1) / _mods.dmg), lockMax()); i++) out.push(t);
  }
  return out.sort((a, b) => a.pos.distanceTo(_origin) - b.pos.distanceTo(_origin)).slice(0, SUPER_MAX);
}

function _impact({ tgt, k, n }) {
  // Une super attaque dépasse 8 impacts : la gamme continue à l'octave au-dessus.
  const semi = SCALE[k % SCALE.length] + 12 * Math.floor(k / SCALE.length) + (n === lockMax() ? 12 : 0);
  playTone(_o.root * Math.pow(2, semi / 12), { dur: 0.18, vol: 0.16 });
  if (!tgt.alive || tgt.immune) { burst(tgt.pos, tgt.immune ? 0xFFFFFF : 0x8899AA, 8, 8); return; }
  const salvo = Math.min(n, lockMax());   // multiplicateur de salve plafonné, super attaque comprise
  _s.bestSalvo = Math.max(_s.bestSalvo, salvo);
  _damage(tgt, _mods.dmg * (tgt.weak ?? 1), salvo);
  if (_mods.splash && Math.random() < _mods.splashP) {
    burst(tgt.pos, 0xE8D29A, 16, _mods.splash * 3);
    for (const t of _targets) {
      if (t === tgt || !t.alive || t.immune || t.kind === 'bolt' || t.kind === 'item') continue;
      if (t.pos.distanceTo(tgt.pos) < _mods.splash) _damage(t, 1, salvo);
    }
  }
  _o.onImpact?.();
}

function _damage(tgt, dmg, salvo) {
  let pts;
  if ((tgt.hull ?? 1) > dmg) {
    tgt.hull -= dmg;
    pts = HIT_PTS * dmg;
    burst(tgt.pos, tgt.col, 12, 12);
    tgt.onHit?.();
  } else {
    if (tgt.hull) tgt.hull = 0;
    tgt.alive = false;
    pts = tgt.value ?? KILL_PTS[tgt.kind] ?? 10;
    const big = tgt.kind === 'opp';
    burst(tgt.pos, tgt.col, big ? 70 : tgt.kind === 'bolt' ? 12 : 30, big ? 30 : 20);
    _s.kills[tgt.kind] = (_s.kills[tgt.kind] ?? 0) + 1;
    tgt.onKill?.();
    if (tgt.kind !== 'bolt' && tgt.kind !== 'item') {
      _countKill();
      if (_mods.chainP && Math.random() < _mods.chainP) _chain(tgt.pos);
    }
  }
  pts *= salvo * _s.chain;
  _s.points += pts;
  if (_o.showPoints) popScore(tgt.pos, _camera, `+${pts}`, _hex(tgt.col));
}

// Ricochet : un missile repart vers l'ennemi le plus proche de celui qu'on vient d'abattre.
function _chain(from) {
  let best = null, bd = CHAIN_R;
  for (const t of _targets) {
    if (!t.alive || t.immune || t.kind === 'bolt' || t.kind === 'item') continue;
    const d = t.pos.distanceTo(from);
    if (d < bd) { bd = d; best = t; }
  }
  if (best) fireVolley([best], _now, FREE_STEP, null);
}

// Abattue sans missile (une bête du glacier engloutie par un trou dans la glace) : comptée et
// payée comme un abattu, la valeur multipliée par mul comme par une salve.
export function killTarget(tgt, mul = 1) { if (_s && tgt?.alive) _damage(tgt, tgt.hull ?? 1, mul); }

// Un missile isolé vers une cible (familier de l'île, items.js).
export function fireAt(tgt) { if (_s && tgt?.alive) fireVolley([tgt], _now, FREE_STEP, null); }

// Surcharge et bouclier se gagnent aux kills (pas aux tirs ennemis abattus,
// ni aux objets de soutien qu'on ramasse en les abattant — kind 'item').
// Bouclier : pas de stock, un palier atteint avec un bouclier déjà actif est perdu.
function _countKill() {
  _o.onKill?.();
  _s.super = Math.min(1, _s.super + _mods.superMul / SUPER_KILLS);
  setSuperReady(_s.super >= 1);
  if (++_s.shieldKills < SHIELD_KILLS) return;
  _s.shieldKills = 0;
  if (_s.shield >= _mods.shieldMax) return;
  _s.shield++;
  if (_origin) popScore(_origin, _camera, '◈ BOUCLIER', '#88DDFF');
  playTone(660, { dur: 0.35, vol: 0.14, type: 'triangle', to: 1320 });
}

// frame : { now, camera, origin, yaw, targets, beat, reticle, muzzle? } — muzzle : point de départ
// des missiles (l'orbe du mode de tir de l'île) ; sans lui, ils partent du buste du joueur.
// Retourne 'hit' si un tir ennemi touche le joueur, 'near' s'il le frôle, sinon null.
export function updateCombat(dt, { now, camera, origin, yaw, targets, beat = 0, reticle, muzzle = null }) {
  if (!_s) return null;
  _camera = camera; _origin = origin; _yaw = yaw; _targets = targets; _now = now;
  for (const hit of updateMissiles(now, muzzle ?? origin, yaw, muzzle ? 0 : 0.8)) _impact(hit);
  updateSparks(dt);
  updateLockon(dt, camera, origin, targets, beat, reticle);
  return updateBolts(dt, origin);
}

// Surcharge gagnée hors kills (esquive parfaite…), k = fraction de jauge.
export function chargeSuper(k) {
  if (!_s) return;
  _s.super = Math.min(1, _s.super + k);
  setSuperReady(_s.super >= 1);
}

// Bouclier gagné : absorbe le coup s'il y en a un. À tester avant tout autre bouclier de l'hôte.
export function absorbShield() {
  if (!_s?.shield) return false;
  _s.shield--;
  return true;
}

// Un bouclier tout de suite (objet Double bouclier), dans la limite du stock.
export function addShield() { if (_s) _s.shield = Math.min(_mods.shieldMax, _s.shield + 1); }

// Le joueur encaisse : verrous perdus, chaîne à ×1, tirs ennemis proches soufflés.
export function combatPlayerHit(origin) {
  if (!_s) return;
  clearLocks();
  _s.chain = _mods.keepChain ? Math.max(1, _s.chain - 1) : 1;
  blastBolts(origin);
}

export function disposeCombat() {
  disposeShots();
  disposeLockon();
  _s = null; _origin = null; _camera = null; _targets = [];
}
