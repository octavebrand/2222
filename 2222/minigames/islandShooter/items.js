// Objets façon Binding of Isaac, deux familles :
//
// Objets — après chaque vague, une offrande : de zéro à trois socles posés devant le joueur,
// qu'on prend avec E (OFFRANDE, plus bas). Les objets durent toute la mission et se cumulent.
// Chacun a une rareté (w : poids du tirage) : avec un petit lot tous au même
// poids, chaque run finissait avec le meilleur build (retour du 17/10). Certains
// sont des marchés (plus fort mais fragile, plus solide mais lent).
//
// Fioles — l'équivalent des pilules d'Isaac (des cristaux depuis le 25/10) : les ennemis en lâchent parfois une,
// qu'on ramasse en l'abattant (comme un ravitaillement). On ne sait qu'en la
// prenant si c'est un bonus ou un malus, et il dure 20 s. Chaque type a sa couleur
// pour la mission ; une fois bue, celles de cette couleur affichent leur nom.
//
// Synergies — deux objets précis ensemble débloquent un effet caché (SYNERGIES).
//
// Ensembles — des objets en plusieurs pièces (SETS) : chaque palier de pièces possédées
// ajoute son effet (Éclipse : les deux moitiés ; Dragon : de plus en plus fort à chaque écaille).
//
// Effets sur le tir : setCombatMods (railshooter/combat.js) ; sur la marche :
// setMoveMods (player.js) ; cœurs, sève et aimant : index.js.
import * as THREE from 'three';
import { scene, camera } from '../../world.js';
import { setCombatMods, fireAt, addShield, grantShields } from '../railshooter/combat.js';
import { flashJudge } from '../railshooter/lockon.js';
import { burst } from '../railshooter/shots.js';
import { playTone, playNoise } from '../../audio/sfx.js';
import { setMoveMods, getPlayer, addCameraShake } from '../../player.js';
import { makeLookGroup } from './units.js';
import { itemIcon } from './hud.js';
import { resolvePosition } from '../../collision.js';
import { initEffects, disposeEffects, setEffects, updateEffects, isFrenzy, isEclipse, swarmLocks, hermitLocks, snowLocks, waveDone } from './effects.js';
import { ISLAND_SHOOTER as T } from '../../dialogues.js';
import { G } from './state.js';
import { isItemUnlocked } from './capsules.js';

// w : poids au tirage (3 commun, 2 peu commun, 1 rare, 0,5 légendaire). Le même rang fixe le poids de la
// boule dans la machine à capsules (capsules.js), qui débloque les objets. icon : forme de l'icône.
// mods : effets sur le tir (voir combat.js). move : sur la marche. hp / hpSet / hpCut : cœurs
// max en plus / fixés / en moins. regen : un cœur tous les n abattus. shieldNow : cœurs bleus
// (boucliers) donnés tout de suite. fx : effets joués par effects.js (hydre, gel, poison…).
// tint : couleur des missiles (le dernier objet possédé qui en a une gagne). veiled : jamais dans une
// offrande ordinaire, seulement sur le socle voilé (les objets maudits). Autre drapeau : buddy.
export const ITEMS = {
  lava:      { w: 1, col: 0xFF5522, icon: 'mask',    mods: { dmg: 1 } },
  // wip : effet retiré, plus offert en attendant le nouveau (_allowed). 23/12 : la vitesse de verrouillage ne pèse rien à
  // côté du rechargement ; ses objets entiers (faucon, chouette, requin-marteau) sont devenus des objets de rechargement
  // (« 7 objets, c'est peu, c'est important cette stat »), les autres ont pris des verrous, des dégâts ou du rechargement.
  hawk:      { w: 1, col: 0x7FE3E0, icon: 'eye',     mods: { reload: 0.75, radius: 1.5 } },
  owl:       { w: 3, col: 0xC9B27A, icon: 'eye',     mods: { reload: 0.85 } },
  teeth:     { w: 1, col: 0xF2EEDD, icon: 'teeth',   mods: { extra: 2 } },
  // Gerbe de sable : plus à 5 % (inutile) — une petite éclaboussure fiable à chaque impact (18/10).
  splash:    { w: 3, col: 0xE8D29A, icon: 'gem',     mods: { splash: 3, splashP: 1, splashMul: 0.5 } },
  chain:     { w: 1, col: 0xB8FF3A, icon: 'pair',    mods: { chainP: 0.5 } },
  buddy:     { w: 1, col: 0xFF6FA8, icon: 'mask',    buddy: true },
  heart:     { w: 3, col: 0xFF3355, icon: 'heart',   hp: 1 },
  shield2:   { w: 3, col: 0x88DDFF, icon: 'shield',  mods: { shieldMax: 1 }, shieldNow: 1 },
  feather:   { w: 3, col: 0xFFFFFF, icon: 'feather', move: { speed: 1.5 } },
  overdrive: { w: 3, col: 0xFFE14D, icon: 'bolt',    mods: { superMul: 2 } },
  // Les objets de portée raccourcissent le rechargement entre deux salves depuis le 23/12 (reload : durée ×) : la portée
  // illimitée les avait vidés ; leurs malus de portée (Pointe d'os, Obsidienne, Brume) l'allongent.
  scope:     { w: 3, col: 0x9FB4FF, icon: 'scope',   mods: { reload: 0.8 } },
  sap:       { w: 2, col: 0x6FCF5A, icon: 'drop',    regen: 25 },
  // Toupie (09/11, à la place de l'Aimant) : chaque salve pleine lance 8 petits missiles autour de la sonde.
  top:       { w: 3, col: 0xFF7FB0, icon: 'top',     fx: { top: true } },
  pearl:     { w: 2, col: 0xF6E7FF, icon: 'pearl',   mods: { chainMax: 2, keepChain: true } },
  // Un seul cœur rouge était trop risqué (retour du 17/10) : il donne aussi 3 cœurs bleus.
  glass:     { w: 1, col: 0xBFEFFF, icon: 'mask',    mods: { dmg: 1, shieldMax: 3 }, hpSet: 1, shieldNow: 3 },
  stone:     { w: 2, col: 0x8A8A8A, icon: 'stone',   hp: 2, move: { speed: 0.8 } },

  // ── 22/10 : verrous et dégâts ──
  fin:       { w: 2, col: 0xB7C9D6, icon: 'teeth',   mods: { extra: 1 } },
  // Plus d'objets « +n verrous sur un même ennemi » depuis le 23/12 (au banc, un ennemi prend ce qu'il faut pour mourir,
  // sans plafond fixe : deux nombres de verrous, c'était « confusing ») : ils donnent des verrous, des dégâts, du rechargement.
  twin:      { w: 2, col: 0xFF9ACD, icon: 'pair',    mods: { extra: 1 } },
  fixed:     { w: 1, col: 0xFFE14D, icon: 'eye',     mods: { charge: true } },
  hydra:     { w: 1, col: 0xFF4FB0, icon: 'star',    fx: { hydra: true }, tint: 0xFF4FB0 },
  cyclops:   { w: 1, col: 0xFFFFFF, icon: 'eye',     mods: { solo: true, mul: 5 }, fx: { pierce: 15 } },
  flint:     { w: 3, col: 0xD9D2C0, icon: 'fist',    mods: { dmg: 0.2 } },
  bone:      { w: 2, col: 0xF2EEDD, icon: 'fist',    mods: { dmg: 0.4, reload: 1.3 } },
  venom:     { w: 2, col: 0x7CFF8A, icon: 'drop',    fx: { venom: true }, tint: 0x7CFF8A },
  // forme du missile
  coco:      { w: 2, col: 0xB07A45, icon: 'orb',     mods: { splash: 4, splashP: 1, splashMul: 0.7, lob: true }, tint: 0xB07A45 },
  harpoon:   { w: 2, col: 0x9FB4FF, icon: 'arrow',   fx: { pierce: 15 }, tint: 0x9FB4FF },
  boomerang: { w: 2, col: 0xFFB347, icon: 'arc',     fx: { boomerang: true }, tint: 0xFFB347 },
  frost:     { w: 2, col: 0xBFE4FF, icon: 'flake',   fx: { frost: true }, tint: 0xBFE4FF },
  spore:     { w: 2, col: 0x9AE86B, icon: 'orb',     fx: { spore: true }, tint: 0x9AE86B },
  hole:      { w: 1, col: 0xB67CFF, icon: 'spiral',  fx: { hole: true } },
  // déclencheurs
  reflect:   { w: 2, col: 0xE6F6FF, icon: 'shield',  fx: { reflect: true } },
  thorns:    { w: 2, col: 0xFF8A3D, icon: 'star',    fx: { thorns: true } },
  // Boule de neige (09/11, à la place du Ressort) : salves pleines d'affilée, +1 verrou à chaque fois (jusqu'à +4 depuis le 11/11).
  snowball:  { w: 2, col: 0xE8F4FF, icon: 'snow',    fx: { snowball: true } },
  trail:     { w: 2, col: 0xFF6A2A, icon: 'drop',    fx: { trail: true } },
  drum:      { w: 2, col: 0xFFB347, icon: 'drum',    fx: { drum: true } },
  frenzy:    { w: 2, col: 0xFF3355, icon: 'bolt',    fx: { frenzy: true } },
  // compagnons et hasard
  flowers:   { w: 1, col: 0x7CFF8A, icon: 'flower',  fx: { flowers: true } },
  shadow:    { w: 0.5, col: 0x8A6ACF, icon: 'orb',     fx: { shadow: true } },
  glitch:    { veiled: true, col: 0x33F0FF, icon: 'gem', fx: { glitch: true } },   // maudit depuis le 29/10 (machine à capsules)

  // ── 24/10 : verrous, orage, objets en plusieurs pièces (validés sur la board des costumes) ──
  octopus:   { w: 2, col: 0xC05AE0, icon: 'star',    mods: { extra: 3, reload: 1.3 } },
  swarm:     { w: 1, col: 0xFFC21A, icon: 'star',    fx: { swarm: true } },
  web:       { w: 2, col: 0xE8ECF4, icon: 'spiral',  mods: { extra: 1, pair: true } },
  storm:     { w: 1, col: 0xFFF27A, icon: 'bolt',    fx: { storm: true } },
  // set : pièce d'un ensemble (SETS).
  sun:       { w: 3, col: 0xFFC23A, icon: 'orb',     mods: { dmg: 0.1 }, set: 'eclipse' },
  moon:      { w: 3, col: 0xD8DCF0, icon: 'orb',     mods: { reload: 0.9 }, set: 'eclipse' },
  scaleRed:  { w: 3, col: 0xD8402A, icon: 'shield',  mods: { extra: 1 }, set: 'dragon' },
  scaleGold: { w: 3, col: 0xE8B83A, icon: 'shield',  mods: { extra: 1 }, set: 'dragon' },
  scaleJade: { w: 3, col: 0x2E9E6A, icon: 'shield',  mods: { extra: 1 }, set: 'dragon' },

  // ── 26/10 : proposés par l'utilisateur sur la board (« Tes objets ») ──
  periscope: { w: 3, col: 0xC9A86A, icon: 'scope',   mods: { reload: 0.85 }, hp: 1 },
  // Visée laser : le réticule devient un laser rouge, sans limite de portée, qui verrouille tout ce
  // qu'il traverse à la fois (lockon.js).
  laser:     { w: 0.5, col: 0xFF3344, icon: 'arrow',   mods: { laser: true } },
  shell:     { w: 2, col: 0xFFB8C8, icon: 'spiral',  mods: { extra: 1, reload: 0.9 } },

  // ── 02/11 : phase 6 (ECONOMIE.md), costumes validés sur la board ──
  // Cœur bleu en plus : un de stock en plus, donné tout de suite (comme le Double bouclier).
  crab:        { w: 3,   col: 0xE8452C, icon: 'fist',    mods: { extra: 1, shieldMax: 1 }, shieldNow: 1 },
  centipede:   { w: 3,   col: 0xD2702E, icon: 'star',    mods: { extra: 2 }, move: { speed: 0.9 } },
  walrus:      { w: 3,   col: 0xF4EBD0, icon: 'teeth',   mods: { extra: 1, dmg: 0.1 } },
  urchin:      { w: 2,   col: 0x8A4ACF, icon: 'star',    mods: { extra: 1, dmg: 0.1 } },
  starfish:    { w: 2,   col: 0xFF6A1E, icon: 'star' },                                // _apply : un verrou par cœur manquant
  hermit:      { w: 2,   col: 0xF2C98A, icon: 'spiral',  fx: { hermit: true } },
  bigfish:     { w: 2,   col: 0x3D8BFF, icon: 'orb',     fx: { fish: true } },
  trident:     { w: 1,   col: 0xFFC23A, icon: 'arrow',   mods: { extra: 2, reload: 0.75 } },
  hammerhead:  { w: 1,   col: 0x7F95A8, icon: 'teeth',   fx: { hammer: true } },
  albatross:   { w: 3,   col: 0xF4F6FA, icon: 'feather', mods: { reload: 0.85 }, move: { speed: 1.15 } },
  spyglass:    { w: 3,   col: 0xD9A441, icon: 'scope',   mods: { reload: 0.75, dmg: -0.1 } },
  hummingbird: { w: 3,   col: 0x2ED48A, icon: 'feather', mods: { extra: 1, shieldMax: 1 }, move: { speed: 1.1 }, shieldNow: 1 },
  binoculars:  { w: 2,   col: 0x6FD8FF, icon: 'scope',   mods: { reload: 0.75, extra: 1 } },
  radar:       { w: 2,   col: 0xAEB6C4, icon: 'eye',     mods: { reload: 0.8 } },     // _apply : −40 % cœurs pleins
  lighthouse:  { w: 1,   col: 0xFFF2A0, icon: 'eye',     mods: { reload: 0.7, radius: 1.3 } },
  chili:       { w: 3,   col: 0xE8261E, icon: 'fist',    mods: { dmg: 0.3 } },
  obsidian:    { w: 2,   col: 0x8A5ACF, icon: 'gem',     mods: { dmg: 0.5, reload: 1.2 } },
  tortoise:    { w: 2,   col: 0x3E8E4A, icon: 'shield',  mods: { shieldMax: 1 }, hp: 1, shieldNow: 1 },
  buoy:        { w: 2,   col: 0xE83A3A, icon: 'shield' },                              // _watchHp : au dernier cœur
  compass:     { w: 3,   col: 0xD9A441, icon: 'eye',     fx: { compass: true } },
  // Tirelire (data +25 %) et Filet de pêche (butin ×2) ne changeaient rien au combat : remplacés le 23/12 par deux idées
  // de la board des objets, sous les mêmes ids (saves, machine à capsules, costumes).
  piggy:       { w: 3,   col: 0xFF6FA8, icon: 'arrow',   fx: { cover: true } },
  jelly:       { w: 2,   col: 0xFF8AD0, icon: 'drop',    fx: { jelly: true } },        // index.js, marche des ennemis
  turtleEgg:   { w: 2,   col: 0xF4EEDC, icon: 'pearl' },                               // waveCleared : éclot à 3 vagues
  net:         { w: 2,   col: 0xD8C090, icon: 'gem',     mods: { emptyCut: 0.25 } }, // combat.js : verrous laissés vides
  fireflies:   { w: 1,   col: 0xEFFF7A, icon: 'orb',     fx: { fireflies: true } },
  sonar:       { w: 1,   col: 0x5CFFB0, icon: 'spiral',  fx: { sonar: true } },
  crabCrown:   { w: 0.5, col: 0xFFC23A, icon: 'gem',     mods: { extra: 3, reload: 0.75 } },
  phoenix:     { w: 0.5, col: 0xFF5A1E, icon: 'feather' },                             // tryRevive (index.js)
  hourglass:   { w: 0.5, col: 0xF2C14E, icon: 'spiral',  fx: { hourglass: true } },
  whale:       { w: 0.5, col: 0x3F6FD8, icon: 'orb',     fx: { whale: true } },
  goldMask:    { w: 0.5, col: 0xE8B83A, icon: 'mask' },                                // _apply : les communs comptent double
  // maudits : seulement sur le socle voilé, avec les objets rares
  fog:       { veiled: true, col: 0x8A8A9A, icon: 'eye',   mods: { reload: 1.3 } },
  lead:      { veiled: true, col: 0x6A6A70, icon: 'stone', move: { speed: 0.75 } },
  cracked:   { veiled: true, col: 0xFF5577, icon: 'heart', mods: { dmg: 0.6 }, hpCut: 1 },
  jinx:      { veiled: true, col: 0x5A3A6A, icon: 'eye',   mods: { extra: -1 } },
};

// Fioles : good dit la couleur du bandeau. t : durée (s) ; heal / invuln : instantané.
export const VIALS = {
  swift:    { good: true,  t: 20, move: { speed: 2 } },
  focus:    { good: true,  t: 20, mods: { reload: 0.6 } },
  ghost:    { good: true,  invuln: 6 },
  heal:     { good: true,  heal: 99 },
  inverted: { good: false, t: 20, move: { invert: true } },
  heavy:    { good: false, t: 20, move: { speed: 1 / 1.5 } },
  shaky:    { good: false, t: 20, mods: { radius: 0.6 } },
  jam:      { good: false, t: 20, mods: { reload: 1.5 } },
  // 25/10, validées sur la board.
  storm:    { good: true,  t: 10, fx: { stormFast: true } },
  slip:     { good: false, t: 20, move: { slip: true } },
  mist:     { good: false, t: 20, fx: { mist: true } },
};
// Synergies : deux objets possédés ensemble débloquent un effet caché (bandeau à la découverte).
// Mêmes champs que les objets ; buddyRate accélère le Petit totem.
export const SYNERGIES = {
  sandChain: { needs: ['chain', 'splash'],     col: 0xE8D29A, mods: { chainP: 0.25, splashMul: 0.25 } },
  predator:  { needs: ['hawk', 'owl'],         col: 0x7FE3E0, mods: { reload: 0.8 } },
  twinMasks: { needs: ['lava', 'glass'],       col: 0xFF5522, mods: { dmg: 1 } },
  hungry:    { needs: ['buddy', 'teeth'],      col: 0xFF6FA8, buddyRate: 0.5 },
  resonance: { needs: ['overdrive', 'pearl'],  col: 0xFFE14D, mods: { superMul: 1.5 } },
  glassArmor:{ needs: ['shield2', 'glass'],    col: 0x88DDFF, mods: { shieldMax: 1 }, shieldNow: 1 },
};
// Ensembles : steps[n] s'ajoute dès qu'on possède n pièces (mêmes champs que les objets, cumulés
// avec les paliers inférieurs). Une pièce en main : les autres sortent trois fois plus souvent.
export const SETS = {
  eclipse: { col: 0xFFC23A, steps: { 2: { mods: { extra: 2 }, fx: { eclipse: true } } } },
  dragon:  { col: 0xD8402A, steps: { 2: { fx: { burn: true } }, 3: { fx: { breath: true } } } },
};
const SET_BOOST = 3;
// Paliers atteints, sous forme de clés « eclipse2 », « dragon3 »… (textes : T.sets).
function _setSteps() {
  const out = [];
  for (const [sid, S] of Object.entries(SETS)) {
    const n = _owned.filter(id => ITEMS[id]?.set === sid).length;
    for (const k of Object.keys(S.steps)) if (n >= +k) out.push(sid + k);
  }
  return out;
}
const _stepDef = key => SETS[key.slice(0, -1)].steps[key.slice(-1)];
// Évolution (façon Rez, gérée par index.js) : par forme, dégâts +15 % et verrouillage 10 % plus rapide.
let _evo = 0;
const EVO_DMG = 0.15;
export function setEvolution(stage) { _evo = stage; _apply(); }

// Couleurs des fioles : une par type, tirée au hasard à chaque mission ; une fois bue, une
// fiole de cette couleur est reconnue (son nom s'affiche au-dessus), comme les pilules d'Isaac.
// Autant de couleurs que de types : deux types de même couleur, on ne les distinguerait plus.
const VIAL_PALETTE = [0xB06BFF, 0xFF8A3D, 0x3DDCFF, 0xFFE14D, 0x7CFF8A, 0xFF4FA0, 0xFFFFFF, 0x8A8AFF, 0xFF3B3B, 0x2FD8A0, 0xC9A27A];
const VIAL_N    = 6;
const VIAL_LIFE = 14;

const BUDDY_R   = 1.8;
const BUDDY_FIRE = 1.3;
const BUDDY_RANGE = 40;

// Radar : portée +25 %, +50 % cœurs pleins. Bouée : cœurs bleus d'un coup. Œuf : vagues avant l'éclosion, chance d'un légendaire.
const RADAR_FULL = 0.6, BUOY_SHIELDS = 3, EGG_WAVES = 3, EGG_LEGEND_P = 0.2;

let _owned = [], _temps = [], _buddy = null, _buddyT = 0, _banner = null, _bannerT = 0;
let _vialParts = null, _vialCols = {}, _known = new Set(), _vialLabels = null;
const _vials = [];
// Objets à usage unique déjà joués dans cette mission (Bouée, Plume de phénix) ; œuf : vagues couvées.
const _spent = new Set();
let _hpSeen = null, _eggWaves = 0;
const _v = new THREE.Vector3(), _fwd = new THREE.Vector3(), _dummy = new THREE.Object3D(), _col = new THREE.Color(), _white = new THREE.Color(0xFFFFFF);

export function initItems() {
  disposeItems();
  // Fiole en cristal (choisie le 25/10 sur la board) : coque translucide à facettes, arêtes claires,
  // cœur et anneau qui battent au tempo, halo. Cinq InstancedMesh, une passe chacun pour toutes les fioles.
  const add = (o = {}) => ({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...o });
  const ring = new THREE.RingGeometry(0.5, 0.56, 32); ring.rotateX(Math.PI / 2);
  _vialParts = [
    [new THREE.OctahedronGeometry(0.42, 0), { transparent: true, opacity: 0.4, depthWrite: false }],
    [new THREE.OctahedronGeometry(0.43, 0), { wireframe: true }],
    [new THREE.OctahedronGeometry(0.17, 0), {}],
    [new THREE.SphereGeometry(0.62, 12, 8), add({ opacity: 0.16 })],
    [ring, add({ opacity: 0.7, side: THREE.DoubleSide })],
  ].map(([geo, o]) => {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(o), VIAL_N);
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(m);
    return m;
  });
  for (let i = 0; i < VIAL_N; i++) {
    _vials.push({ i, kind: 'item', alive: false, pos: new THREE.Vector3() });
    _hideVial(i); for (const m of _vialParts) m.setColorAt(i, _col.setHex(0xFFFFFF));
  }
  const pal = [...VIAL_PALETTE].sort(() => Math.random() - 0.5);
  _vialCols = Object.fromEntries(Object.keys(VIALS).map((id, k) => [id, pal[k % pal.length]]));
  _known = new Set();
  _vialLabels = document.createElement('div');
  Object.assign(_vialLabels.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '55', fontFamily: 'monospace' });
  _vialLabels.innerHTML = _vials.map(() => `<div style="position:absolute;display:none;transform:translate(-50%,-100%);
    font-size:11px;letter-spacing:.08em;white-space:nowrap;text-shadow:0 0 6px rgba(0,0,0,.9)"></div>`).join('');
  document.body.appendChild(_vialLabels);
  initEffects();
  _apply();
}

export function ownedItems() { return _owned; }
// Ce que porte la sonde : la Bouée et la Plume de phénix s'en vont une fois leur effet joué.
export const wornItems = () => _spent.size ? _owned.filter(id => !_spent.has(id)) : _owned;
export function activeTemps() { return _temps; }
export function offerActive() { return _socles.length > 0; }
// Socles de l'offrande en cours, pour la minimap.
export function offerSpots() { return _socles; }

// Tous les effets en cours, objets et fioles, combinés.
function _apply() {
  // Missiles un peu plus rapides et plus gros que dans le runner (retour du 17/10) ;
  // des objets pourront jouer dessus (mSpeed / mSize se multiplient).
  const m = { dmg: 1, mul: 1, splash: 0, splashP: 0, splashMul: 0, chainP: 0, step: 1, radius: 1, extra: 0, reload: 1, emptyCut: 0,
              solo: false, charge: false, pair: false, laser: false, lob: false, tint: 0xFFFFFF,
              superMul: 1, shieldMax: 1, chainMax: 4, keepChain: false, mSpeed: 1.35, mSize: 1.35 };
  const mv = { speed: 1, invert: false, slip: false };
  const fx = {};
  // Masque d'or : chaque objet commun compte deux fois, son malus compris (Mille-pattes : 0,9 × 0,9).
  // Seulement les effets agrégés ici : cœurs et cœurs bleus donnés au ramassage restent simples.
  const mask = _owned.includes('goldMask');
  const items = _owned.flatMap(id => mask && ITEMS[id].w === 3 ? [ITEMS[id], ITEMS[id]] : [ITEMS[id]]);
  const defs = [...items, ..._synergies().map(id => SYNERGIES[id]), ..._setSteps().map(_stepDef), ..._temps.map(e => VIALS[e.id])];
  for (const d of defs) {
    const a = d.mods;
    if (d.tint) m.tint = d.tint;
    for (const [k, v] of Object.entries(d.fx ?? {})) fx[k] = k === 'pierce' ? Math.max(fx[k] ?? 0, v) : v;
    if (a) {
      if (a.dmg) m.dmg += a.dmg;
      if (a.mul) m.mul *= a.mul;
      if (a.solo) m.solo = true;
      if (a.charge) m.charge = true;
      if (a.pair) m.pair = true;
      if (a.laser) m.laser = true;
      if (a.lob) m.lob = true;
      if (a.splashMul) m.splashMul += a.splashMul;
      if (a.splash) { m.splash = Math.max(m.splash, a.splash); m.splashP = Math.min(1, m.splashP + (a.splashP ?? 0)); }
      if (a.chainP) m.chainP = Math.min(1, m.chainP + a.chainP);
      if (a.step) m.step *= a.step;
      if (a.radius) m.radius *= a.radius;
      if (a.extra) m.extra += a.extra;
      if (a.reload) m.reload *= a.reload;
      if (a.emptyCut) m.emptyCut += a.emptyCut;
      if (a.superMul) m.superMul *= a.superMul;
      if (a.shieldMax) m.shieldMax += a.shieldMax;
      if (a.chainMax) m.chainMax += a.chainMax;
      if (a.keepChain) m.keepChain = true;
      if (a.mSpeed) m.mSpeed *= a.mSpeed;
      if (a.mSize) m.mSize *= a.mSize;
    }
    if (d.move?.speed) mv.speed *= d.move.speed;
    if (d.move?.invert) mv.invert = true;
    if (d.move?.slip) mv.slip = true;
  }
  m.dmg *= 1 + EVO_DMG * _evo;
  m.step *= 1 - 0.1 * _evo;
  if (isFrenzy()) m.mul *= 2;   // frénésie : dégâts ×2 (verrouillage quasi instantané avant le 23/12)
  if (isEclipse()) m.mul *= 3;
  m.extra += swarmLocks() + hermitLocks() + snowLocks();
  // Étoile de mer et Radar lisent les cœurs : _watchHp recalcule quand ils changent.
  const hp = G.hp?.();
  if (hp && _owned.includes('starfish')) m.extra += hp.max - Math.max(0, hp.hp);
  if (hp && _owned.includes('radar') && hp.hp >= hp.max) m.reload *= RADAR_FULL / ITEMS.radar.mods.reload;
  setCombatMods(m);
  setMoveMods(mv);
  setEffects(fx, _apply);
}

function _synergies() { return Object.keys(SYNERGIES).filter(id => SYNERGIES[id].needs.every(n => _owned.includes(n))); }

// Tirage pondéré de n objets différents, pas encore possédés (ni maudits : ceux-là n'ont que le socle voilé).
function _draw(n) {
  const pool = Object.keys(ITEMS).filter(id => !_owned.includes(id) && !ITEMS[id].veiled && _allowed(id)), out = [];
  const w = id => ITEMS[id].w * (ITEMS[id].set && _owned.some(o => ITEMS[o].set === ITEMS[id].set) ? SET_BOOST : 1);
  while (out.length < n && pool.length) {
    let r = Math.random() * pool.reduce((s, id) => s + w(id), 0);
    const k = pool.findIndex(id => (r -= w(id)) < 0);
    out.push(pool.splice(k, 1)[0]);
  }
  return out;
}

// Objets jamais offerts dans ce niveau (aucun pour l'instant : le donjon offre de nouveau la Longue-vue
// depuis que le réticule y a une portée, 25/10).
// Hors du pool de départ, un objet doit sortir de la machine à capsules (capsules.js) ; les maudits
// n'y passent pas, la carte voilée les offre toujours. Banc d'essai (G.allItems) : tout le pool, débloqué ou non.
const _allowed = id => !ITEMS[id].wip && !G.banItems?.includes(id) && (G.allItems || ITEMS[id].veiled || isItemUnlocked(id));

// ── OFFRANDE ─────────────────────────────────────────────────────────────────
// Dans le monde depuis le 17/12 : à la fin d'une vague, des socles se posent devant le joueur, l'icône de leur
// objet au-dessus. On s'approche pour lire la bulle, E (B à la manette, qui envoie E) pour prendre : les autres
// s'effacent et la vague suivante part 3 s plus tard (index.js). Avant le 26/10, on les prenait en marchant
// dessus, souvent sans le vouloir en courant ; puis des cartes, le jeu figé. Plus de hasard qu'avec les cartes :
// parfois rien, un, deux, ou deux et un socle voilé (objet inconnu, rare ou maudit) ou un pacte (un rare contre un
// cœur maximum). Un socle sur HEART_P porte un cœur rouge ou bleu, et les cœurs prennent la place des objets
// quand il n'y a plus rien à offrir.
const OFFER_N = [[0, 0.10], [1, 0.30], [2, 0.45], [3, 0.15]];   // [socles, chance]
const VEILED_P = 0.6;   // troisième socle : voilé, sinon pacte
const HEART_P  = 0.15;
const SOCLE_D = 6, SOCLE_GAP = 4.6, TAKE_R = 2.4;
// L'icône est décalée à l'écran au-dessus du socle (ICON_PX) et non en hauteur dans le monde : vu de haut, une hauteur
// se projetait sur le socle et le cachait (retour du 17/12).
const ICON_PX = 62, BEAM_H = 3.2;

let _socles = [], _near = null, _offerEl = null, _tipEl = null;

function _drawSpecial(exclude, test) {
  const pool = Object.keys(ITEMS).filter(id => !_owned.includes(id) && !exclude.includes(id) && _allowed(id) && test(ITEMS[id]));
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
}

// Cœur rouge (soigne) ou bleu (bouclier) : le rouge plus souvent quand on est blessé, comme les ravitaillements.
const _heartPick = () => {
  const hp = G.hp?.();
  return { kind: Math.random() < (hp && hp.hp < hp.max ? 0.6 : 0.3) ? 'red' : 'blue' };
};

// Un point de sol libre : au-dessus de l'eau, dans l'aire de jeu, sans mur entre le joueur et lui.
function _socleFree(x, z, p) {
  if (G.H(x, z) < G.waterY + 0.2 || Math.hypot(x, z) > G.bound - 2) return false;
  for (const u of [1, 0.5]) {
    const cx = p.x + (x - p.x) * u, cz = p.z + (z - p.z) * u, q = resolvePosition(cx, cz, 0.9);
    if (Math.hypot(q.x - cx, q.z - cz) > 0.01) return false;
  }
  return true;
}

// Vrai si au moins un socle est posé (sinon : rien cette fois, la vague suivante part comme d'habitude).
export function spawnOffering(p) {
  clearOffering();
  // G.offerN : un nombre de socles fixe (le banc d'essai : toujours trois, pour essayer les objets).
  let r = Math.random(), n = G.offerN ?? 0;
  if (G.offerN == null) for (const [k, pr] of OFFER_N) if ((r -= pr) < 0) { n = k; break; }
  if (!n) return false;
  const picks = _draw(Math.min(n, 2)).map(id => Math.random() < HEART_P ? _heartPick() : { id, kind: 'normal' });
  while (picks.length < Math.min(n, 2)) picks.push(_heartPick());
  if (n === 3) {
    const used = picks.map(x => x.id).filter(Boolean);
    // Le pacte coûte un cœur maximum : seulement si on peut se le permettre.
    const veiled = Math.random() < VEILED_P || (G.hp?.().max ?? 1) < 2;
    const id = _drawSpecial(used, veiled ? d => d.veiled || d.w === 1 : d => d.w === 1 && !d.veiled);
    if (id) picks.push({ id, kind: veiled ? 'veiled' : 'pact' });
  }
  // Devant le joueur, de front, dans le sens de la caméra ; ailleurs autour de lui si le sol manque.
  camera.getWorldDirection(_fwd); _fwd.y = 0;
  if (_fwd.lengthSq() < 1e-4) _fwd.set(0, 0, 1);
  _fwd.normalize();
  const a0 = Math.atan2(_fwd.x, _fwd.z);
  const spots = [];
  for (let k = 0; k < picks.length; k++) {
    const o = (k - (picks.length - 1) / 2) * SOCLE_GAP;
    let spot = null;
    for (let t = 0; t < 12 && !spot; t++) {
      const a = a0 + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 0.55, d = t < 8 ? SOCLE_D : SOCLE_D * 0.7;
      const fx = Math.sin(a), fz = Math.cos(a);
      const x = p.x + fx * d + fz * o, z = p.z + fz * d - fx * o;
      if (_socleFree(x, z, p) && !spots.some(s => Math.hypot(s.x - x, s.z - z) < SOCLE_GAP * 0.8)) spot = { x, z };
    }
    spots.push(spot ?? { x: p.x + Math.sin(a0) * 2 + Math.cos(a0) * o, z: p.z + Math.cos(a0) * 2 - Math.sin(a0) * o });
  }
  _offerEl = document.createElement('div');
  Object.assign(_offerEl.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '56', fontFamily: 'monospace' });
  document.body.appendChild(_offerEl);
  _socles = picks.map((pk, k) => {
    const { x, z } = spots[k];
    const y = Math.max(G.H(x, z), G.waterY);
    const col = pk.kind === 'red' ? 0xF2552B : pk.kind === 'blue' ? 0x5AB4FF : pk.kind === 'pact' ? 0xFF2244 : pk.kind === 'veiled' ? 0xB67CFF : ITEMS[pk.id].col;
    // Socle bas, liseré et anneau au sol de la couleur de l'objet, faisceau qui monte en s'effaçant (lisible de haut
    // comme de face).
    const g = new THREE.Group();
    const glow = o => new THREE.MeshBasicMaterial({ color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...o });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, 0.35, 24), new THREE.MeshLambertMaterial({ color: 0x2A2438 }));
    base.position.y = 0.175;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.06, 6, 32), new THREE.MeshBasicMaterial({ color: col }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.36;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.25, 40), glow({ opacity: 0.55, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04;
    const beamGeo = new THREE.CylinderGeometry(0.5, 0.62, BEAM_H, 20, 1, true);
    const pos = beamGeo.attributes.position, shade = [];
    for (let i = 0; i < pos.count; i++) { const k = pos.getY(i) > 0 ? 0 : 1; shade.push(k, k, k); }
    beamGeo.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
    const beam = new THREE.Mesh(beamGeo, glow({ opacity: 0.35, side: THREE.DoubleSide, vertexColors: true }));
    beam.position.y = 0.35 + BEAM_H / 2;
    g.add(base, rim, ring, beam);
    g.position.set(x, y, z);
    scene.add(g);
    burst(_v.set(x, y + 1, z), col, 16, 6);
    const el = document.createElement('div');
    const css = _hex(col);
    el.innerHTML = pk.kind === 'veiled' ? `<div style="font-size:26px;font-weight:bold;color:${css}">?</div>`
      : itemIcon(pk.kind === 'red' || pk.kind === 'blue' ? 'heart' : ITEMS[pk.id].icon, css, 30);
    // Une pastille sombre cerclée de la couleur : l'icône se lit sur n'importe quel sol.
    Object.assign(el.style, { position: 'absolute', transform: 'translate(-50%,-50%)', display: 'none', width: '50px', height: '50px',
      borderRadius: '50%', background: 'rgba(14,10,28,.78)', border: `2px solid ${css}`, boxShadow: `0 0 14px ${css}88`,
      alignItems: 'center', justifyContent: 'center', transition: 'transform .12s' });
    _offerEl.appendChild(el);
    return { ...pk, x, z, y, col, g, el };
  });
  _tipEl = document.createElement('div');
  Object.assign(_tipEl.style, { position: 'absolute', transform: 'translate(-50%,-100%)', display: 'none', maxWidth: '260px',
    padding: '8px 12px', background: 'rgba(10,8,20,.8)', borderRadius: '6px', textAlign: 'center', color: '#FFF4E6',
    fontSize: '12px', lineHeight: '1.5', textShadow: '0 1px 2px #000' });
  _offerEl.appendChild(_tipEl);
  _near = null;
  playTone(520, { dur: 0.6, vol: 0.1, type: 'triangle', to: 1040 });
  return true;
}

// Ce qu'on lit dans la bulle : nom, phrase, prix du pacte.
function _tipHtml(s, pad) {
  const name = s.kind === 'red' ? T.offerRed.name : s.kind === 'blue' ? T.offerBlue.name : s.kind === 'veiled' ? T.veiledName : T.items[s.id].name;
  const desc = s.kind === 'red' ? T.offerRed.desc : s.kind === 'blue' ? T.offerBlue.desc : s.kind === 'veiled' ? T.veiledDesc : T.items[s.id].desc;
  return `<div style="font-size:14px;letter-spacing:.06em;color:${_hex(s.col)}">${name}</div><div>${desc}</div>`
    + (s.kind === 'pact' ? `<div style="color:#FF5C6C">${T.pactCost}</div>` : '')
    + `<div style="margin-top:6px;opacity:.75;letter-spacing:.14em">${T.offerTake(pad)}</div>`;
}

// À chaque frame : icônes au-dessus des socles, bulle du plus proche à portée. pad : une manette est branchée.
export function updateOffering(p, t, pad) {
  if (!_socles.length) return;
  const W = innerWidth, H = innerHeight;
  let near = null, nd = TAKE_R;
  for (const s of _socles) {
    s.g.children[3].material.opacity = 0.28 + 0.1 * Math.sin(t * 3 + s.x);
    _v.set(s.x, s.y + 0.4, s.z).project(camera);
    const on = _v.z < 1;
    s.el.style.display = on ? 'flex' : 'none';
    if (on) {
      s.sx = (_v.x + 1) / 2 * W; s.sy = (1 - _v.y) / 2 * H - ICON_PX + Math.sin(t * 2.4 + s.x) * 4;
      s.el.style.left = `${s.sx}px`; s.el.style.top = `${s.sy}px`;
    }
    const d = Math.hypot(p.x - s.x, p.z - s.z);
    if (d < nd) { nd = d; near = s; }
  }
  if (near !== _near) {
    _near = near;
    for (const s of _socles) s.el.style.transform = `translate(-50%,-50%) scale(${s === near ? 1.25 : 1})`;
    if (near) { _tipEl.innerHTML = _tipHtml(near, pad); playTone(880, { dur: 0.06, vol: 0.05, type: 'triangle' }); }
  }
  _tipEl.style.display = near && near.el.style.display !== 'none' ? 'block' : 'none';
  if (near) { _tipEl.style.left = `${near.sx}px`; _tipEl.style.top = `${near.sy - 40}px`; }
}

// E près d'un socle : on le prend, les autres s'effacent. Vrai si quelque chose a été pris.
export function takeOffer() {
  const s = _near;
  if (!s) return false;
  clearOffering();
  burst(_v.set(s.x, s.y + 1.2, s.z), s.col, 30, 10);
  if (s.kind === 'red') {
    G.heal?.(1);
    flashJudge('+♥', '#F2545B');
    playTone(880, { dur: 0.3, vol: 0.12, type: 'triangle', to: 1320 });
  } else if (s.kind === 'blue') {
    addShield();
    flashJudge('+♥', '#5AB4FF');
    playTone(880, { dur: 0.3, vol: 0.12, type: 'triangle', to: 1320 });
  } else _take(s.id, s.kind);
  G.afterOffer?.();
  return true;
}

export function clearOffering() {
  for (const s of _socles) {
    s.g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    scene.remove(s.g);
  }
  _socles = []; _near = null;
  _offerEl?.remove(); _offerEl = _tipEl = null;
}

function _ensureBuddy() {
  if (_buddy) return;
  const { g, mark } = makeLookGroup('tikiHead');
  mark.material.color.setHex(ITEMS.buddy.col);
  g.scale.setScalar(0.3);
  scene.add(g);
  _buddy = g; _buddyT = BUDDY_FIRE;
}

function _take(id, kind = 'normal') {
  const had = _synergies(), hadSteps = _setSteps();
  _owned.push(id);
  const def = ITEMS[id];
  _apply();
  if (def.hp) G.addMaxHp(def.hp);
  if (def.hpSet) G.setMaxHp(def.hpSet);
  if (def.hpCut) G.setMaxHp(Math.max(1, (G.hp?.().max ?? 1) - def.hpCut));
  // Pacte : le prix de l'objet rare.
  if (kind === 'pact') G.setMaxHp(Math.max(1, (G.hp?.().max ?? 1) - 1));
  for (let k = 0; k < (def.shieldNow ?? 0); k++) addShield();
  // Palier d'ensemble atteint : son bandeau suit celui de la pièce.
  const step = _setSteps().find(k => !hadSteps.includes(k));
  if (step) {
    const sid = step.slice(0, -1);
    setTimeout(() => { if (_vialParts) _fusionFx(T.setKicker, T.sets[step].name, T.sets[step].desc, _hex(SETS[sid].col),
      _owned.filter(o => ITEMS[o]?.set === sid)); }, FUSION_DELAY);
  }
  // Synergie découverte : son bandeau suit celui de l'objet.
  const fresh = _synergies().find(sid => !had.includes(sid));
  if (fresh) {
    for (let k = 0; k < (SYNERGIES[fresh].shieldNow ?? 0); k++) addShield();
    setTimeout(() => { if (_vialParts) _fusionFx(T.synergyKicker, T.synergies[fresh].name, T.synergies[fresh].desc, _hex(SYNERGIES[fresh].col),
      SYNERGIES[fresh].needs); }, FUSION_DELAY);
  }
  if (def.buddy) _ensureBuddy();
  _showBanner(T.items[id].name, T.items[id].desc, _hex(def.col));
  playTone(660, { dur: 0.25, vol: 0.12, type: 'triangle' });
  setTimeout(() => playTone(990, { dur: 0.35, vol: 0.12, type: 'triangle' }), 120);
  setTimeout(() => playTone(1320, { dur: 0.5, vol: 0.12, type: 'triangle' }), 240);
}

// Glitch : à chaque vague franchie, un de tes objets se change en un autre au hasard (index.js).
// Les objets qui touchent aux cœurs restent : leur effet ne se défait pas proprement.
const _noSwap = d => d.hp || d.hpSet || d.hpCut || d.veiled;
export function waveCleared() {
  waveDone();   // Bernard-l'ermite
  if (_owned.includes('turtleEgg') && ++_eggWaves >= EGG_WAVES) _hatch();
  if (!_owned.includes('glitch')) return;
  const out = _owned.filter(id => id !== 'glitch' && !_noSwap(ITEMS[id]));
  const into = Object.keys(ITEMS).filter(id => !_owned.includes(id) && !_noSwap(ITEMS[id]) && _allowed(id));
  if (!out.length || !into.length) return;
  const a = out[Math.floor(Math.random() * out.length)], b = into[Math.floor(Math.random() * into.length)];
  _owned[_owned.indexOf(a)] = b;
  if (!_owned.includes('buddy') && _buddy) { _disposeObj(_buddy); _buddy = null; }
  if (ITEMS[b].buddy) _ensureBuddy();
  _apply();
  _showBanner(T.glitchKicker, T.glitchSwap(T.items[a].name, T.items[b].name), _hex(ITEMS.glitch.col));
  playTone(1800, { dur: 0.08, vol: 0.08, type: 'square', to: 300 });
  setTimeout(() => playTone(300, { dur: 0.12, vol: 0.08, type: 'square', to: 1800 }), 90);
}

// Œuf de tortue : il laisse sa place à un objet rare, ou légendaire une fois sur cinq (parmi ceux
// qu'on peut tirer ; à défaut, n'importe quel rare ou légendaire disponible).
function _hatch() {
  _owned.splice(_owned.indexOf('turtleEgg'), 1);
  _eggWaves = 0;
  const free = id => !_owned.includes(id) && !ITEMS[id].veiled && !ITEMS[id].set && _allowed(id);
  const want = Math.random() < EGG_LEGEND_P ? 0.5 : 1;
  let pool = Object.keys(ITEMS).filter(id => free(id) && ITEMS[id].w === want);
  if (!pool.length) pool = Object.keys(ITEMS).filter(id => free(id) && ITEMS[id].w <= 1);
  if (!pool.length) { _apply(); return; }
  const id = pool[Math.floor(Math.random() * pool.length)];
  flashJudge(T.eggHatch, _hex(ITEMS.turtleEgg.col));
  _take(id);
}

// Cœurs changés : la Bouée au passage au dernier cœur, l'Étoile de mer et le Radar recalculés.
function _watchHp() {
  const h = G.hp?.();
  if (!h || (_hpSeen && h.hp === _hpSeen.hp && h.max === _hpSeen.max)) return;
  const was = _hpSeen?.hp ?? h.hp;
  _hpSeen = { hp: h.hp, max: h.max };
  if (h.hp === 1 && was > 1 && _owned.includes('buoy') && !_spent.has('buoy')) {
    _spent.add('buoy');
    grantShields(BUOY_SHIELDS);
    flashJudge(T.buoy, _hex(ITEMS.buoy.col));
    playTone(520, { dur: 0.3, vol: 0.12, type: 'triangle', to: 1040 });
    setTimeout(() => playTone(780, { dur: 0.4, vol: 0.12, type: 'triangle', to: 1560 }), 140);
  }
  if (_owned.includes('starfish') || _owned.includes('radar')) _apply();
}

// Plume de phénix (index.js, au dernier coup) : vrai une fois par mission, le joueur renaît.
export function tryRevive() {
  if (!_owned.includes('phoenix') || _spent.has('phoenix')) return false;
  _spent.add('phoenix');
  flashJudge(T.phoenix, _hex(ITEMS.phoenix.col));
  [0, 4, 7, 12].forEach((k, i) => setTimeout(() => playTone(392 * Math.pow(2, k / 12), { dur: 0.4, vol: 0.1, type: 'triangle' }), i * 90));
  return true;
}

// ── FIOLES ───────────────────────────────────────────────────────────────────
function _hideVial(i) {
  _dummy.position.set(0, -500, 0); _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar(0.0001); _dummy.updateMatrix();
  for (const m of _vialParts) m.setMatrixAt(i, _dummy.matrix);
}

export function spawnVial(pos) {
  const v = _vials.find(x => !x.alive);
  if (!v) return;
  const ids = Object.keys(VIALS), type = ids[Math.floor(Math.random() * ids.length)];
  Object.assign(v, { alive: true, type, col: _vialCols[type], hull: 1, value: 20, life: VIAL_LIFE });
  // Arêtes plus claires que la coque.
  _vialParts.forEach((m, k) => { m.setColorAt(v.i, _col.setHex(v.col)); if (k === 1) m.setColorAt(v.i, _col.lerp(_white, 0.5)); m.instanceColor.needsUpdate = true; });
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

// Synergie ou palier d'ensemble (23/12, « il faut un feedback visuel fort ») : les icônes des objets en jeu arrivent des
// bords et se fondent au centre dans un éclair à la couleur de la synergie, le jeu se fige un instant, une onde part de
// la sonde, un accord monte ; puis le nom, en grand, au-dessus du bandeau de l'objet. Avant : le même bandeau que l'objet.
const FUSION_DELAY = 900, FUSION_MS = 3400;
let _fusion = null;
function _fusionStyle() {
  if (document.getElementById('is-fusion-style')) return;
  const st = document.createElement('style');
  st.id = 'is-fusion-style';
  st.textContent = `
    .is-fusion { position:fixed; inset:0; z-index:58; pointer-events:none; font-family:monospace; color:var(--c); }
    .is-fusion .fu-flash { position:absolute; inset:0; opacity:0; background:radial-gradient(circle at 50% 40%, var(--c) 0%, transparent 60%);
      animation:fu-flash 1.1s .55s ease-out forwards; }
    @keyframes fu-flash { 0% { opacity:0; } 12% { opacity:.75; } 100% { opacity:0; } }
    .is-fusion .fu-ic { position:absolute; left:50%; top:40%; width:72px; height:72px; margin:-36px 0 0 -36px; border-radius:18px;
      display:grid; place-items:center; background:rgba(14,10,28,.85); border:2px solid var(--c); box-shadow:0 0 20px var(--c);
      transform:translateX(var(--from)); animation:fu-ic .65s cubic-bezier(.6,0,.9,.4) forwards; }
    @keyframes fu-ic { 0% { transform:translateX(var(--from)) scale(.6); opacity:0; } 25% { opacity:1; transform:translateX(var(--from)) scale(1); }
      85% { transform:translateX(0) scale(1.15); opacity:1; } 100% { transform:translateX(0) scale(1.8); opacity:0; } }
    .is-fusion .fu-text { position:absolute; left:50%; top:40%; transform:translate(-50%,-50%); text-align:center; width:min(720px,90vw);
      opacity:0; animation:fu-text ${FUSION_MS / 1000 - 0.6}s .6s ease-out forwards; text-shadow:0 0 24px var(--c), 0 2px 6px #000; }
    @keyframes fu-text { 0% { opacity:0; transform:translate(-50%,-50%) scale(1.6); } 12% { opacity:1; transform:translate(-50%,-50%) scale(1); }
      82% { opacity:1; } 100% { opacity:0; } }
    .is-fusion .fu-k { font-size:13px; letter-spacing:.6em; padding-left:.6em; opacity:.85; }
    .is-fusion .fu-n { font-size:40px; letter-spacing:.1em; padding-left:.1em; margin-top:6px; }
    .is-fusion .fu-d { font-size:14px; letter-spacing:.12em; margin-top:10px; color:#FFF; }
  `;
  document.head.appendChild(st);
}
function _fusionFx(kicker, name, desc, col, ids) {
  _fusionStyle();
  _fusion?.remove();
  const el = _fusion = document.createElement('div');
  el.className = 'is-fusion';
  el.style.setProperty('--c', col);
  el.innerHTML = '<div class="fu-flash"></div>'
    + ids.map((id, i) => `<div class="fu-ic" style="--from:${(i - (ids.length - 1) / 2) * 200}px">${itemIcon(ITEMS[id].icon, _hex(ITEMS[id].col), 40)}</div>`).join('')
    + `<div class="fu-text"><div class="fu-k">${kicker}</div><div class="fu-n">${name}</div><div class="fu-d">${desc}</div></div>`;
  document.body.appendChild(el);
  setTimeout(() => { if (_fusion === el) { el.remove(); _fusion = null; } }, FUSION_MS);
  // Au moment où les icônes se touchent.
  setTimeout(() => {
    if (!el.isConnected) return;
    const p = getPlayer().position, c = parseInt(col.slice(1), 16);
    G.hitstop?.(0.3);
    G.ring?.(p.x, p.z, c, 34, 34, null, true);
    burst(p, c, 60, 18);
    addCameraShake(0.5);
    playNoise(500, { dur: 0.5, vol: 0.14, to: 120, q: 0.8 });
    [0, 4, 7, 12].forEach((k, i) => setTimeout(() => playTone(330 * Math.pow(2, k / 12), { dur: 0.7, vol: 0.09, type: 'triangle' }), i * 70));
  }, 550);
}

// ── BOUCLE ───────────────────────────────────────────────────────────────────
export function updateItems(dt, p, targets) {
  _watchHp();
  if (_bannerT > 0 && (_bannerT -= dt) <= 0.6 && _banner) _banner.style.opacity = '0';
  if (_bannerT <= 0 && _banner) { _banner.remove(); _banner = null; }

  // Fioles : fin des effets, puis celles qui flottent au sol (clignotent les 3 dernières secondes).
  if (_temps.some(e => (e.t -= dt) <= 0)) { _temps = _temps.filter(e => e.t > 0); _apply(); }
  for (const v of _vials) {
    if (!v.alive) { _hideVial(v.i); continue; }
    if ((v.life -= dt) <= 0) { v.alive = false; burst(v.pos, v.col, 8, 5); continue; }
    v.pos.y = v.baseY + Math.sin(G.t * 2.4 + v.i) * 0.25;
    if (v.life < 3 && Math.floor(v.life * 6) % 2) { _hideVial(v.i); continue; }
    const b = G.beat ?? 0, [shell, edges, core, halo, ring] = _vialParts;
    _dummy.position.copy(v.pos); _dummy.rotation.set(0, G.t * 1.2 + v.i, 0); _dummy.scale.set(0.8, 1.45, 0.8); _dummy.updateMatrix();
    shell.setMatrixAt(v.i, _dummy.matrix); edges.setMatrixAt(v.i, _dummy.matrix);
    _dummy.scale.set(0.8 * (1 + 0.35 * b), 1.45 * (1 + 0.35 * b), 0.8 * (1 + 0.35 * b)); _dummy.updateMatrix(); core.setMatrixAt(v.i, _dummy.matrix);
    _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar(1); _dummy.updateMatrix(); halo.setMatrixAt(v.i, _dummy.matrix);
    _dummy.rotation.set(0, G.t, 0); _dummy.scale.setScalar(1 + 0.12 * b); _dummy.updateMatrix(); ring.setMatrixAt(v.i, _dummy.matrix);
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
  if (_vialParts) for (const m of _vialParts) m.instanceMatrix.needsUpdate = true;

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
  updateEffects(dt, p);
}

function _disposeObj(o) {
  o.traverse(c => { if (c.isMesh) { c.geometry.dispose(); c.material.dispose(); } });
  scene.remove(o);
}

export function disposeItems() {
  clearOffering();
  if (_buddy) { _disposeObj(_buddy); _buddy = null; }
  for (const m of _vialParts ?? []) { m.geometry.dispose(); m.material.dispose(); scene.remove(m); }
  _vialParts = null;
  _vialLabels?.remove(); _vialLabels = null;
  _fusion?.remove(); _fusion = null;
  _evo = 0;
  _vials.length = 0;
  _banner?.remove(); _banner = null; _bannerT = 0;
  _owned = []; _temps = [];
  _spent.clear(); _hpSeen = null; _eggWaves = 0;
  disposeEffects();
  setMoveMods({});
}
