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
//   doomed  — posé par le combat : les missiles en vol vers elle suffisent à l'abattre. L'hôte ne la laisse plus
//             blesser le joueur (ni contact, ni tir, ni son tir verrouillé qui arrive) : relâcher le verrou suffit,
//             même si le missile n'est pas encore arrivé à l'écran (retour du 19/11, règle des circuits et de l'île).
//
// Pas de jugement du relâché sur le temps : on l'oubliait en pleine course et
// ça n'apportait pas de fun (retour du 14/10). Comme dans Rez, c'est le jeu qui
// cale la musique : les impacts tombent sur les doubles-croches quoi qu'il arrive
// — si le morceau a une grille (bpmBeats) ; sinon ils s'égrènent à intervalle fixe.
import { playTone, playPluck, getShotSound, melodyFreq } from '../../audio/sfx.js';
import * as THREE from 'three';
import { cueManager } from '../../audio/CueManager.js';
import { initShots, disposeShots, fireVolley, updateMissiles, updateBolts, burst, updateSparks, enemyBolts, blastBolts, setMissileMods, setFlatMissiles, setBoltEar } from './shots.js';
import { initLockon, disposeLockon, startLock, releaseLock, setReloadK, clearLocks, updateLockon, popScore, flashJudge, setSuperReady, setLockMods, lockMax, lockNeed, LOCK_MAX, sparkAt, lockMelody } from './lockon.js';

export { enemyBolts, LOCK_MAX };

const KILL_PTS     = { drone: 10, bolt: 3, opp: 30 };
const HIT_PTS      = 5;      // touche non mortelle sur une cible à coque
const CHAIN_MAX    = 4;      // la chaîne monte d'un cran à chaque salve pleine, retombe à ×1 quand on encaisse
const SUPER_KILLS  = 30;     // kills pour remplir la surcharge ; le relâché suivant part en super attaque
const SUPER_RANGE  = 160;
const SUPER_MAX    = 24;
export const SHIELD_KILLS = 20;   // kills pour un bouclier (10 était trop généreux)
const SCALE        = [0, 3, 5, 7, 10, 12, 15, 17];   // demi-tons, pentatonique mineure : une note par impact (son classique)
const FREE_STEP    = 0.09;   // écart entre impacts quand le morceau n'a pas de grille (tempo changeant)
const CHAIN_R      = 18;     // ricochet : portée du missile relancé depuis un ennemi abattu
const MODS0 = { dmg: 1, mul: 1, splash: 0, splashP: 1, splashMul: 0, chainP: 0, step: 1, radius: 1, extra: 0, reload: 1, emptyCut: 0,
                perTarget: 0, solo: false, charge: false, pair: false, laser: false, lob: false,
                superMul: 1, shieldMax: 1, chainMax: CHAIN_MAX, keepChain: false, mSpeed: 1, mSize: 1, tint: 0xFFFFFF };

let _o = {};
let _s = null;
const _pv = new THREE.Vector3();
let _origin = null, _yaw = 0, _camera = null, _targets = [], _now = 0, _reticle = null;
// Objets du mode de tir de l'île (islandShooter/items.js). Par défaut, aucun effet.
//   dmg      — coque retirée par impact (fractionnaire) ; mul — multiplicateur en plus (Œil du cyclope ×5)
//   splash / splashP / splashMul — rayon de l'éclaboussure, sa chance à chaque impact, ses dégâts (× dmg)
//   perTarget / solo / charge / laser — verrous en plus par cible, un seul verrou par salve, verrou chargé,
//              réticule en laser (lockon.js)
//   lob      — missiles en cloche (Noix de coco) ; tint — couleur des missiles
//   chainP   — chance qu'un ennemi abattu relance un missile vers le plus proche
//   step / radius / reload — multiplicateurs du temps de verrouillage, du cercle du réticule, du rechargement
//   emptyCut — chaque verrou laissé vide dans une salve raccourcit son rechargement d'autant (Filet de pêche ; 25 % au plus restent)
//   extra    — verrous en plus (salve plus grande, multiplicateur compris)
//   superMul — la surcharge se remplit d'autant plus vite
//   shieldMax — boucliers gagnés en stock (1 = pas de stock)
//   chainMax / keepChain — plafond de la chaîne, et encaisser ne la fait que baisser d'un cran
//   mSpeed / mSize — missiles plus rapides / plus gros
let _mods = { ...MODS0 };
// Dégâts de base d'un missile (1 ; 10 au banc d'essai du mode de tir, où les PV sont ×10 pour que les bonus de dégâts
// comptent par petits pas, 23/12). Les objets s'y appliquent.
let _dmgBase = 1;
export function setDamageBase(n) { _dmgBase = n; setCombatMods(_mods); }
export function setCombatMods(m) {
  _mods = { ...MODS0, ...m };
  setLockMods({ step: _mods.step, radius: _mods.radius, dmg: _dmgBase * _mods.dmg * _mods.mul, extra: _mods.extra,
               perTarget: _mods.perTarget, solo: _mods.solo, charge: _mods.charge, pair: _mods.pair, laser: _mods.laser });
  setMissileMods({ speed: _mods.mSpeed, size: _mods.mSize, tint: _mods.tint });
  if (_s) _s.shield = Math.min(_s.shield, _cap());
}
// Stock de boucliers : celui des objets, plus ce que la Bouée a donné au-delà, le temps de le perdre.
const _cap = () => _mods.shieldMax + (_s?.over ?? 0);

// Crochets de l'hôte (effets des objets, islandShooter/effects.js) :
//   onImpact(tgt, { gen, mul, killed }) — après chaque missile du joueur qui touche
//   onKill(tgt)                          — chaque cible abattue (tirs ennemis compris)
//   onFire(locks, full)                  — au relâché d'une salve (full : salve pleine)
let _hooks = {};
export function setCombatHooks(h) { _hooks = h ?? {}; }
// Dégâts d'un missile ordinaire et état de la partie, pour les effets.
export const combatDamage = () => _dmgBase * _mods.dmg * _mods.mul;
// La jauge de l'objet actif (mode de tir de l'île) se remplit à la vitesse de la surcharge (objet Surcharge, Résonance).
export const superSpeed = () => _mods.superMul;
export const damageBase = () => _dmgBase;
export const combatState = () => ({ targets: _targets, origin: _origin, now: _now, yaw: _yaw, camera: _camera, reticle: _reticle });

const _hex = c => '#' + (c ?? 0xFFFFFF).toString(16).padStart(6, '0');

// opts.root     — tonique des notes d'impact, en Hz (à accorder sur le morceau)
// opts.onSuper  — effets de l'hôte au déclenchement d'une super attaque
// opts.onImpact — effets de l'hôte à chaque impact (secousse…) : (cible, abattue par cet impact, dernier impact d'une salve pleine)
// opts.onKill   — à chaque cible abattue (hors tirs ennemis), ce qu'elle rapporte à l'hôte
// opts.showPoints — false : pas de points flottants (circuit aux tours, où ils ne comptent pas)
// opts.lockRange — [min, max] de distance verrouillable (défaut : celui de la caméra de poursuite)
// opts.onFullSalvo — à chaque salve pleine (le public de l'arène applaudit)
// opts.lock     — réglages de base du verrouillage (lockon.js : max, step, radius, perTarget, waitImpact)
// opts.shieldKills — kills pour un bouclier (SHIELD_KILLS par défaut)
// opts.feel     — 'horizons' : le visuel de la planche « Circuit Horizons » (traînées 2D, éclats en traits, viseur à coins ;
//                 lockon.js), pour les circuits ; le son se choisit à part (audio/sfx.js, getShotSound)
// opts.fullMin  — verrous au moins pour qu'une salve compte comme pleine : à 2 verrous, chaque
//                 salve était pleine et la chaîne ne voulait plus rien dire (mode de tir de l'île)
// opts.onVolley — à chaque salve qui part (relâché, surcharge)
// opts.noSuper  — pas de surcharge (mode de tir de l'île depuis le 23/12 : l'objet actif a pris sa touche)
export function initCombat(opts = {}) {
  _o = { root: 329.63, showPoints: true, ...opts };
  _hooks = {};
  _mods = { ...MODS0 };
  _s = { points: 0, chain: 1, bestChain: 1, super: 0, supers: 0, fullSalvos: 0, bestSalvo: 0,
         kills: { drone: 0, opp: 0, bolt: 0 }, shieldKills: 0, shield: 0, over: 0 };   // shield : boucliers en stock
  initShots();
  setFlatMissiles(_o.feel === 'horizons');
  initLockon(opts.lockRange, opts.lock, _o.feel, _o.root);
}

export function combatStats() { return _s; }

// Rechargement (banc d'essai du mode de tir, 23/12 : « le spam est possible, c'est complètement cheaté ») : après
// une salve, sec s sans tirer ni verrouiller (verrouiller pendant, puis relâcher à la fin, revenait presque au même :
// retour du 23/12). Appui tenu pendant le rechargement : le verrouillage commence dès qu'il est fini.
// 0 : pas de rechargement (les circuits, les missions de l'île pour l'instant). La surcharge n'est pas concernée.
let _reload = 0, _reloadT = 0, _reloadDur = 1, _held = false;   // _reloadDur : celle de la salve, objets compris
export function setReload(sec) { _reload = sec; _reloadT = Math.min(_reloadT, sec); }
// Raccourcit le rechargement en cours de sec s (Requin-marteau : un abattu pendant le rechargement).
export const reloadLeft = () => _reloadT;
export function cutReload(sec) { if (_reloadT > 0) _reloadT = Math.max(0.001, _reloadT - sec); }

export function pressFire() { if (_s) { _held = true; if (_reloadT <= 0) startLock(); } }

// now : horloge du morceau (s) — sert à caler les impacts sur la grille.
export function releaseFire(now) {
  if (!_s) return;
  _held = false;
  if (_reloadT > 0) return;
  const locks = releaseLock();
  if (_s.super >= 1) { _super(now); return; }
  if (!locks.length) return;
  let full = false;
  if (locks.length === lockMax() && locks.length >= (_o.fullMin ?? 0)) {
    full = true;
    _s.chain = Math.min(_mods.chainMax, _s.chain + 1); _s.fullSalvos++;
    _o.onFullSalvo?.();
    flashJudge(`SALVE PLEINE · ×${_s.chain}`, '#FFE14D');
  }
  // Son « horizons » : rien au relâché, la salve parle seule.
  if (getShotSound() === 'classic') {
    playTone(1600, { dur: 0.22, vol: 0.2, type: 'sawtooth', to: 200, cutoff: 2600 });
    playTone(150,  { dur: 0.18, vol: 0.48, type: 'sine', to: 45 });
  }
  _fire(locks, now, false, full);
}


function _super(now) {
  _s.super = 0; _s.supers++;
  setSuperReady(false);
  flashJudge('SURCHARGE', '#FFE14D');
  playTone(2400, { dur: 0.6, vol: 0.12, type: 'sawtooth', to: 90, cutoff: 3500 });
  playTone(90,   { dur: 0.5, vol: 0.35, type: 'sine', to: 30 });
  _o.onSuper?.();
  _fire(_superTargets(), now, true, false);
}

function _fire(locks, now, superShot, full) {
  _s.bestChain = Math.max(_s.bestChain, _s.chain);
  if (!superShot && locks.length) _reloadT = _reloadDur = _reload * _mods.reload * Math.max(0.25, 1 - _mods.emptyCut * Math.max(0, lockMax() - locks.length));
  // Sans grille calibrée, le 120 BPM de repli tomberait à côté de la musique : impacts à intervalle fixe.
  const grid = cueManager.isBeatCalibrated();
  if (locks.length) fireVolley(locks, now, grid ? 15 / cueManager.getBPM() : FREE_STEP, grid ? cueManager.getBeatOrigin() : null,
    { muls: superShot ? undefined : locks.muls, lob: _mods.lob, quick: getShotSound() !== 'classic' });
  for (const t of new Set(locks)) _doom(t);
  _hooks.onFire?.(locks, full);
  if (locks.length) _o.onVolley?.();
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
    for (let i = 0; i < Math.min(lockNeed(t), lockMax()); i++) out.push(t);
  }
  return out.sort((a, b) => a.pos.distanceTo(_origin) - b.pos.distanceTo(_origin)).slice(0, SUPER_MAX);
}

// Condamnée dès que les missiles en vol suffisent (un bouclier, immune, les ferait ricocher : pas condamnée).
function _doom(t) {
  if (t.alive && !t.immune && (t.inbound ?? 0) * _dmgFor(t) >= (t.hull ?? 1) - 1e-6) t.doomed = true;
}

function _impact({ tgt, k, n, mul = 1, gen = 0 }) {
  // Une super attaque dépasse 8 impacts : la gamme continue à l'octave au-dessus.
  if (getShotSound() === 'classic') {
    const semi = SCALE[k % SCALE.length] + 12 * Math.floor(k / SCALE.length) + (n === lockMax() ? 12 : 0);
    playTone(_o.root * Math.pow(2, semi / 12), { dur: 0.18, vol: 0.37 });
  } else {
    // La première note de la salve un peu plus appuyée, les suivantes en retrait ; chacune placée dans la stéréo là où
    // la cible est à l'écran.
    const pan = _camera ? _pv.copy(tgt.pos).project(_camera).x * 0.6 : 0;
    playPluck(melodyFreq(_o.root, lockMelody(), k), 0.325 * (k ? 0.85 : 1.15), pan);
  }
  if (!tgt.alive || tgt.immune) { burst(tgt.pos, tgt.immune ? 0xFFFFFF : 0x8899AA, 8, 8); return; }
  const salvo = gen ? 1 : Math.min(n, lockMax());   // multiplicateur de salve plafonné, super attaque comprise
  _s.bestSalvo = Math.max(_s.bestSalvo, salvo);
  _damage(tgt, _dmgFor(tgt, mul), salvo);
  if (_mods.splash && Math.random() < _mods.splashP) {
    burst(tgt.pos, 0xE8D29A, 16, _mods.splash * 3);
    for (const t of _targets) {
      if (t === tgt || !t.alive || t.immune || t.kind === 'bolt' || t.kind === 'item') continue;
      if (t.pos.distanceTo(tgt.pos) < _mods.splash) _damage(t, _dmgFor(t, _mods.splashMul || 0.5), salvo);
    }
  }
  // Survivante (bouclier levé entre-temps, dégâts réduits) et plus rien en vol : elle peut de nouveau blesser.
  if (tgt.alive && !(tgt.inbound > 0)) tgt.doomed = false;
  _hooks.onImpact?.(tgt, { gen, mul, killed: !tgt.alive });
  // end : le dernier impact d'une salve pleine ou d'une surcharge (le gel de l'hôte).
  _o.onImpact?.(tgt, !tgt.alive, !gen && k === n - 1 && n >= lockMax());
}

// Dégâts d'un missile : le niveau de base, les objets, un ennemi sonné (weak) ou étourdi (vuln) en prend plus.
const _dmgFor = (tgt, mul = 1) => _dmgBase * _mods.dmg * _mods.mul * mul * (tgt.weak ?? 1) * (tgt.vuln > 0 ? 2 : 1);

// Éclats d'un impact : en traits 2D avec le visuel « horizons » (sur l'écran, comme la planche), sinon les éclats 3D.
function _burst(tgt, n, speed, kill) {
  if (_o.feel === 'horizons' && _camera) sparkAt(tgt.pos, _camera, kill, tgt.col, tgt.kind === 'opp');
  else burst(tgt.pos, tgt.col, n, speed);
}

// quiet : pas d'éclat ni de points flottants sur une touche non mortelle (poison, nuages…).
function _damage(tgt, dmg, salvo, quiet = false) {
  let pts;
  if ((tgt.hull ?? 1) > dmg) {
    tgt.hull -= dmg;
    pts = HIT_PTS * dmg;
    if (!quiet) _burst(tgt, 12, 12, false);
    tgt.onHit?.();
  } else {
    if (tgt.hull) tgt.hull = 0;
    tgt.alive = false;
    pts = tgt.value ?? KILL_PTS[tgt.kind] ?? 10;
    const big = tgt.kind === 'opp';
    _burst(tgt, big ? 70 : tgt.kind === 'bolt' ? 12 : 30, big ? 30 : 20, true);
    _s.kills[tgt.kind] = (_s.kills[tgt.kind] ?? 0) + 1;
    tgt.onKill?.();
    if (tgt.kind !== 'bolt' && tgt.kind !== 'item') {
      _countKill();
      if (_mods.chainP && Math.random() < _mods.chainP) _chain(tgt.pos);
    }
    _hooks.onKill?.(tgt);
  }
  pts = Math.round(pts * salvo * _s.chain);   // dégâts fractionnaires (objets, évolution) : points entiers
  _s.points += pts;
  if (_o.showPoints && !(quiet && (tgt.hull ?? 0) > 0)) popScore(tgt.pos, _camera, `+${pts}`, _hex(tgt.col));
}

// Dégâts dérivés d'un effet (poison, nuage, onde…) : jamais sur une cible absente ou intouchable.
export function hitTarget(tgt, dmg, quiet = true) {
  if (!_s || !tgt?.alive || tgt.immune) return;
  _damage(tgt, dmg, 1, quiet);
}

// Des missiles dérivés (hydre, hérisson, renvoi, ombre…) : gen 1, ils ne déclenchent pas d'autres effets de salve.
export function fireMissiles(tgts, mul = 1) {
  const list = tgts.filter(t => t?.alive);
  if (_s && list.length) fireVolley(list, _now, FREE_STEP, null, { gen: 1, muls: list.map(() => mul) });
}

// Ricochet : un missile repart vers l'ennemi le plus proche de celui qu'on vient d'abattre.
function _chain(from) {
  let best = null, bd = CHAIN_R;
  for (const t of _targets) {
    if (!t.alive || t.immune || t.kind === 'bolt' || t.kind === 'item') continue;
    const d = t.pos.distanceTo(from);
    if (d < bd) { bd = d; best = t; }
  }
  if (best) fireVolley([best], _now, FREE_STEP, null, { gen: 1 });
}

// Abattue sans missile (une bête du glacier engloutie par un trou dans la glace) : comptée et
// payée comme un abattu, la valeur multipliée par mul comme par une salve.
export function killTarget(tgt, mul = 1) { if (_s && tgt?.alive) _damage(tgt, tgt.hull ?? 1, mul); }

// Un missile isolé vers une cible (familier de l'île, items.js).
export function fireAt(tgt) { if (_s && tgt?.alive) fireVolley([tgt], _now, FREE_STEP, null, { gen: 1 }); }

// Surcharge et bouclier se gagnent aux kills (pas aux tirs ennemis abattus,
// ni aux objets de soutien qu'on ramasse en les abattant — kind 'item').
// Bouclier : pas de stock, un palier atteint avec un bouclier déjà actif est perdu.
function _countKill() {
  _o.onKill?.();
  if (!_o.noSuper) {
    _s.super = Math.min(1, _s.super + _mods.superMul / SUPER_KILLS);
    setSuperReady(_s.super >= 1);
  }
  if (++_s.shieldKills < (_o.shieldKills ?? SHIELD_KILLS)) return;
  _s.shieldKills = 0;
  if (_s.shield >= _cap()) return;
  _s.shield++;
  if (_origin) popScore(_origin, _camera, '◈ BOUCLIER', '#88DDFF');
  playTone(660, { dur: 0.35, vol: 0.14, type: 'triangle', to: 1320 });
}

// frame : { now, camera, origin, yaw, targets, beat, reticle, muzzle?, aim? } — muzzle : point de départ
// des missiles (l'orbe du mode de tir de l'île) ; sans lui, ils partent du buste du joueur. aim : un
// point lointain dans l'axe de visée (le bout du trait de la Visée laser).
// foeK : vitesse des tirs ennemis (Sablier : tout ralentit sauf la sonde et ses missiles).
// Retourne 'hit' si un tir ennemi touche le joueur, 'near' s'il le frôle, sinon null.
export function updateCombat(dt, { now, camera, origin, yaw, targets, beat = 0, reticle, muzzle = null, aim = null, foeK = 1 }) {
  if (!_s) return null;
  _camera = camera; _origin = origin; _yaw = yaw; _targets = targets; _now = now; _reticle = reticle ?? null;
  setBoltEar(camera);
  if (_reloadT > 0 && (_reloadT -= dt) <= 0) {
    playTone(1760, { dur: 0.05, vol: 0.07, type: 'square', cutoff: 3000 });
    if (_held) startLock();
  }
  setReloadK(_reloadT > 0 ? 1 - _reloadT / _reloadDur : 1);
  for (const hit of updateMissiles(now, muzzle ?? origin, yaw, muzzle ? 0 : 0.8)) _impact(hit);
  updateSparks(dt);
  updateLockon(dt, camera, origin, targets, beat, reticle, aim ? { from: muzzle ?? origin, to: aim } : null);
  return updateBolts(dt * foeK, origin);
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
  if (_s.over) _s.over--;
  return true;
}

// Un bouclier tout de suite (objet Double bouclier), dans la limite du stock.
export function addShield() { if (_s) _s.shield = Math.min(_cap(), _s.shield + 1); }

// n boucliers d'un coup, au-delà du stock s'il le faut (Bouée).
export function grantShields(n) {
  if (!_s) return;
  _s.shield += n;
  _s.over = Math.max(0, _s.shield - _mods.shieldMax);
}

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
  setBoltEar(null);
  _s = null; _origin = null; _camera = null; _targets = []; _hooks = {};
  _reload = _reloadT = 0; _held = false; _dmgBase = 1;
}
