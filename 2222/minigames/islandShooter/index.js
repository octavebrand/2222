// Mode de tir de l'île : le rail shooter (railshooter/) en vue FPS, déplacement
// libre façon Halo, avec un clin d'œil au début de Far Cry — une radio échouée
// (radio.js) ouvre les missions, chacune sur sa fréquence (lobby.js).
//
// Structure de Rez : la partie avance par vagues. Une vague est franchie
// quand tous ses ennemis sont abattus ; la suivante fait entrer un stem de
// plus (AudioManager.setStemLevel), la dernière est le boss. Bilan final façon
// écran d'Area : analyzation (vagues franchies), shot down (abattus / apparus),
// support item (ravitaillements ramassés / lâchés).
//
// Ce fichier porte la règle et les ennemis au sol ; les missions sont des
// données (missions.js), les ennemis aériens, marins et les boss ont leur module
// (air.js, sea.js, bosses.js), qui partagent l'état de la partie (state.js).
//
// Commandes : souris capturée pour viser (réticule fixe au centre), clic gauche
// maintenu pour verrouiller, relâché pour tirer ; ZQSD de côté (player.js,
// setShooterView), Espace saute. Manette : stick droit vise, RT/RB verrouille.
// Tab quitte (main.js). Perdre la souris (Échap) met en pause.
import * as THREE from 'three';
import { camera, renderer, scene } from '../../world.js';
import { getPlayer, setShooterView, setPlayerFrozen, addCameraShake, setCamPhi, resetCamPhi, isGamepadMenuActive,
         setPhiRangeOverride, setCamDistOverride, setCamYawLocked, setAvatarHidden, getCamTheta, setJumpBlocked, isSprinting, setSprintBlocked } from '../../player.js';
import { audioManager } from '../../audio/AudioManager.js';
import { cueManager } from '../../audio/CueManager.js';
import { playTone, playNoise, playSfx, setToneGain } from '../../audio/sfx.js';
import { sfxEmerge, sfxSink, sfxWoodShot, sfxWhistle, sfxSplit, sfxHowl, sfxGrowl, sfxPounce, sfxSnort, sfxCrash, sfxRoar, sfxSplash } from './sounds.js';
import { initOrb, disposeOrb, placeOrb, renderOrb, orbMuzzle, orbFire, setOrbTint, orbHurt, setOrbTopDown } from './orb.js';
import { initCombat, disposeCombat, combatStats, pressFire, releaseFire, updateCombat,
         absorbShield, combatPlayerHit, enemyBolts, killTarget, fireMissiles, addShield, setReload, setDamageBase, damageBase, superSpeed, LOCK_MAX } from '../railshooter/combat.js';
import { fireBolt, burst, setBrightGround as brightMarks } from '../railshooter/shots.js';
import { flashJudge, setReticleTint, hitMarker, padMoveReticle, isLocked, setSuperGauge, nudgeSuper, setLockUncapped, setLockBase, popScore } from '../railshooter/lockon.js';
import { fmtNumber } from '../index.js';
import { initHud, disposeHud, setZone, drawRadar, itemIcon, activeIcon, joltZone, showRadar } from './hud.js';
import { addDataFlat } from '../../idle.js';
import { npcs } from '../../npc.js';
import { resolvePosition } from '../../collision.js';
import { CUE_MODULES, playLevelMusic } from '../../levelManager.js';
import { isExplorationMode } from '../../saveManager.js';
import { LV } from '../../levelIds.js';
import { ISLAND_SHOOTER as T } from '../../dialogues.js';
import { buildUnits, disposeUnits, drawMerc, hideMerc, drawBoat, hideBoat, drawItem, hideItem, colorItem,
         drawRing, hideRing, drawAura, hideAura, drawLane, hideLane, RING_N, AURA_N, LANE_N, flushUnits, TORSO_Y, TIKI_HEAD_Y,
         setBrightGround as brightUnits } from './units.js';
import { MISSIONS, RADIO_IDS, PLATEAU_IDS } from './missions.js';
import { initLoot, dropLoot, lootTargets, updateLoot, disposeLoot, lootPicked, lootSummary } from './loot.js';
import { initHazards, disposeHazards, clearHazards, updateHazards, lob, zap, addFog, inFog } from './hazards.js';
import { G, rr, landSpot, seaSpot, tally, sayOnce } from './state.js';
import { initTide, disposeTide, clearTide, updateTide, spawnTide } from './tide.js';
import { initAir, disposeAir, updateAir, spawnFormation, airCount, airTargets, clearAir, FORMATION_N } from './air.js';
import { initSea, disposeSea, updateSea, spawnSea, seaCount, seaTargets, clearSea, lobShell } from './sea.js';
import { spawnBoss, BOSS_HULL_K } from './bosses.js';
import { playWaveFx, updateWaveFx, disposeWaveFx } from './waveFx.js';
import { noteClick, trackpadWarning } from './trackpad.js';
import { ITEMS, VIALS, vialColor, initItems, disposeItems, spawnOffering, clearOffering, offerActive, takeOffer, updateOffering, offerSpots, updateItems, ownedItems, activeTemps,
         spawnVial, vialTargets, setEvolution, waveCleared, tryRevive } from './items.js';
import { onPlayerHit, isFrenzy, newWave, foeTimeK, aimAssist } from './effects.js';

const SQUAD_GAP     = 6;     // écart entre deux escouades d'une vague (missions.js : squadGap)
const WAVE_PAUSE   = 3;     // souffle entre deux vagues, le temps de lire l'interception
const INTRO_T       = 3.5;
const TONE_GAIN     = 1.6;   // les sons synthétisés du mode montés (retour du 17/10 : trop discrets)
const HP_MAX        = 3;     // au départ ; le Cœur de bois en ajoute
// Offrande (socles dans le monde, items.js) : ils se posent OFFER_DELAY s après la vague ; la vague suivante
// attend qu'on en prenne un, puis part OFFER_NEXT s plus tard (17/12).
const OFFER_DELAY   = 2.4;
const OFFER_NEXT    = 3;
const VIAL_P        = 0.08;  // chance qu'un ennemi abattu lâche une fiole (missions à objets ; 5 % jusqu'au 25/10)
// Évolution, façon Rez : tous les EVO_KILLS abattus sans perdre de cœur rouge, la forme monte
// d'un cran (jusqu'à EVO_MAX : dégâts +15 % et verrouillage 10 % plus rapide par cran, réticule
// d'une autre couleur ; plus de verrou en plus depuis le 21/10, les verrous viennent des objets).
// Perdre un cœur rouge fait redescendre d'un cran.
const EVO_KILLS     = 40;
const EVO_MAX       = 3;
const EVO_TINTS     = [null, '#7CFF8A', '#FFE14D', '#FF6FA8'];   // l'offrande arrive après la transition de vague (sinon ses étiquettes la recouvraient)
const INVULN        = 1.5;
const DEATH_T       = 1.6;
// Encaisser fige le monde un instant (pas le joueur ni la caméra) : sans ça, le
// coup se perdait dans l'action (retour du 23/10).
const HITSTOP       = 0.09;
// Gel des abattus (16/12) : il ne se figeait que quand le joueur encaissait. Un gros ennemi, le dernier impact
// d'une salve pleine ou d'une surcharge, le boss. Assez court pour ne pas gêner la visée (le joueur ne gèle pas).
const STOP_HEAVY    = 0.05;
const STOP_SALVO    = 0.07;
const STOP_BOSS     = 0.16;
// Arcs hors champ (16/12, première personne) : un tir ennemi hors de l'écran qui passera à moins de THREAT_MISS u
// dans moins de THREAT_ETA s s'annonce par un arc au bord, du côté d'où il vient ; THREAT_N au plus.
const THREAT_MISS   = 2.6;
const THREAT_ETA    = 1.1;
const THREAT_N      = 3;
const MUFFLE_T      = 0.28;   // musique étouffée après un coup
const SPAWN_IN      = 0.45;
// Mort en deux temps (19/10) : l'abattu se fige en blanc, enfle, puis se dissout en éclats ;
// les gros basculent avant. Avant, il disparaissait d'un coup : la salve manquait de récompense.
const DIE_T         = 0.28;
const TELEGRAPH     = 0.5;   // l'ennemi s'arrête et sa lumière clignote avant de tirer
// Premier tir peu après l'arrivée : plus tard, au pilote auto, une escouade tombait avant d'avoir tiré une seule fois.
const FIRST_SHOT    = [0.5, 1.2];
const FIRE_RANGE    = 34;
const CONTACT_R     = 1.2;
const ALIVE_MAX     = 16;
// Distance 3D : 50 couvre tout ce qui vole et tout ce qui tire (hélico ~33 u, reine ~38, drones
// jusqu'à 48) ; à 80, la Longue-vue (×1,6) ne servait à rien. Elle ramène à 80.
// Verrouillage de base (21/10, « trop facile, nos stats sont trop élevées de base »), remonté le 22/10
// (« vraiment très dur ») de 2 verrous par salve / 1 par ennemi à 4 / 2 : tout le reste plus bas que
// sur les circuits. Les verrous en plus, la vitesse viennent des objets : une partie peut
// tomber sur les bons… ou pas, comme dans Isaac. Avant : 8 verrous, plusieurs par cible, 0,13 s, cercle 0,17, 80 u.
// Portée illimitée depuis le 23/12 (« insupportable ») : tout ce qui est à l'écran se verrouille (35 u avant).
const LOCK_RANGE    = [0, Infinity];
// Portés du banc d'essai le 23/12 : 2 verrous par salve, plus de plafond fixe par ennemi (il prend ce qu'il faut pour
// mourir), une salve est pleine dès qu'elle les a tous, et RELOAD_BASE s de rechargement entre deux salves, sans
// verrouiller pendant (contre le « spam » ; combat.js : setReload). Avant : 4 verrous, 2 par ennemi, pleine à 4.
const LOCK_BASE     = { max: 2, step: 0.2, radius: 0.12, perTarget: Infinity, waitImpact: true };
const RELOAD_BASE   = 3.5;    // 4 s jusqu’au 27/12
// Écart gardé entre deux ennemis au sol (× leurs tailles) : 0,9 jusqu'au 23/12, les paquets se balayaient d'un geste.
const SEP           = 2;
const SHIELD_EVERY  = 30;     // abattus pour un cœur bleu (20 avant le 21/10)
const SALVO_ROOT    = 329.63; // mi — à accorder sur le morceau du mode
const DEEP          = -0.7;   // les ennemis au sol ne s'aventurent pas plus profond
// Mous : grand saut qui envoie une onde au sol, à franchir en sautant.
const JUMP_T        = 0.75;
const RING_SPEED    = 9;
const RING_MAX      = 9;
const RING_BAND     = 0.6;
const TIDE_FIRST    = 4;      // premier rouleau de Marée haute, après l'ouverture de sa vague
const GROUNDED      = 0.35;   // au-dessus de ça, le joueur est en l'air et l'onde passe sous lui
// Tikis : temps planté, puis enfouissement et réapparition ailleurs.
const BURROW_UP     = [5, 8];
const BURROW_MOVE   = 0.5;
const BURROW_UNDER  = 0.9;
// Filaires : intervalle entre deux sauts de glitch, durée du saut (intouchable).
const GLITCH_EVERY  = [2.5, 4];
const GLITCH_T      = 0.35;
// Droïdes bleus : rayon du bouclier qu'ils posent sur leurs voisins.
const SHIELD_R      = 7;
// Banc d'essai (23/12), les deux ennemis « à abattre en premier » : le soigneur (heal) lance une onde verte qui rend
// HEAL_N PV (K.heal) aux alliés à HEAL_R ; celui qui grossit (grow) prend +1 PV (K.growHp) et enfle toutes les GROW_EVERY s,
// GROW_MAX fois.
// Tous deux clignotent CAST_T s avant (le temps de les abattre).
const HEAL_R = 8, HEAL_N = 1, HEAL_EVERY = [3.5, 4.5], HEAL_COL = 0x7CFF8A, CAST_T = 0.8;
const GROW_EVERY = 5, GROW_MAX = 4, GROW_SIZE = 0.25;
// Ère glaciaire (mission 4).
// Loups et smilodons : bond sur le joueur (on l'esquive de côté), un seul loup de la meute à la fois.
const POUNCE_T      = 0.6;
const POUNCE_OVER   = 1.2;    // il vise un peu au-delà du joueur
const PACK_LEAP     = 13;     // un loup ne bondit que de plus près
const PACK_FLEE     = 3;      // une meute d'au moins 3 dont il ne reste qu'un loup : il s'enfuit
// Smilodon : il cherche le dos du joueur ; il ne bondit que de derrière.
const STALK_R       = 11;
const STALK_LEAP    = 15;
const STALK_BEHIND  = -0.25;  // cos de l'angle : en dessous, il est dans le dos
// Glyptodonte : marche (touchable), se roule en boule (intouchable) et dévale vers le joueur.
const ROLL_WALK     = [3, 4.5];
const ROLL_CURL     = 0.6;
const ROLL_T        = 2.6;
const ROLL_SPEED    = 14;
// Rhinocéros : couloir marqué au sol pendant RAM_TELE, puis charge ; sonné contre un rocher.
const RAM_SPEED     = 19;
const RAM_T         = 1.8;
const RAM_LEN       = 34;
const STUN_T        = 3;
const AIRBORNE      = 0.8;    // au-dessus, on saute par-dessus une boule ou une charge
// Lac gelé : les bêtes y ralentissent et y glissent ; un trou qui s'ouvre sous elles les engloutit.
const ICE_SLOW      = 0.6;
const ICE_GRIP      = 1.5;
const ENGULF_T      = 0.7;
const ENGULF_MUL    = 3;      // une bête engloutie rapporte comme une salve de 3
// Boucles (choix du 21/10) : une mission gagnée peut être rejouée aussitôt, plus dure, avec le
// build et les cœurs qui restent. Pas de malédictions. Par boucle en plus :
const LOOP_HULL     = 0.5;    // coque des ennemis au sol ×(1 + 0,5)
const LOOP_COUNT    = 0.3;    // ennemis par escouade (formations comprises)
const LOOP_FIRE     = 0.2;    // cadence de tir
const LOOP_SPEED    = 0.08;
const LOOP_GAP      = 0.85;   // écart entre escouades ×0,85
const LOOP_ALIVE    = 4;      // ennemis au sol en même temps
const LOOP_BOSS     = 0.5;    // coque du boss
const LOOP_PAY      = 0.5;    // data de la boucle
// Champions façon Isaac, dès la boucle 2 : marque dorée, un peu plus gros, valent ×3 et lâchent
// un ravitaillement ; un trait chacun — tough (coque ×2), swift (vitesse ×1,4, tir ×1,5),
// volatile (abattu, il lâche une couronne de 8 tirs).
const CHAMP_P       = [0.12, 0.08, 0.5];   // chance : à la boucle 2, en plus par boucle, plafond
const CHAMP_TRAITS  = ['tough', 'swift', 'volatile'];
const CHAMP_COL     = 0xFFD23F;
const SNOW_COL      = 0xF4F8FF;
// Bateaux : on débarque si le rivage est à moins de SHORE_MAX du joueur, sinon on sort de la jungle.
const BOAT_N        = 3;
const SHORE_MAX     = 55;
const BOAT_FAR      = 50;
const BOAT_SPEED    = 16;
// 6 : au pilote auto, chaque bateau coulait avant d'accoster ; ÷5 comme les boss depuis le 23/12 (rechargement).
const BOAT_HULL     = Math.ceil(10 * BOSS_HULL_K);
const BOAT_VALUE    = 80;
const BOAT_COL      = 0xFF3355;
const BOAT_FIRE     = [2.2, 3.0];
const BOAT_GUN_R    = 60;
// Ravitaillements : un par ennemi « drop » abattu et tous les ITEM_EVERY abattus.
const ITEM_N        = 8;
const ITEM_EVERY    = 15;    // 10 avant le 21/10
const ITEM_LIFE     = 14;
const HINT_T        = 9;
const SAND_COL      = 0xE8D29A;
// Paie : même forme que les courses et la sortie, par en points.
const PAR            = 30000;   // pilote auto (visée instantanée) : 52 000 en ~145 s sur Marée haute, bateaux coulés compris
const PERF_CAP       = 2.0;
const WIN_BONUS      = 1.5;
const BASE_DATA_RATE = 3000;
const JELLY_SLOW = 0.5;   // Méduse

let _on = false, _phase = 'off';   // 'play' | 'dying' | 'end'
let _mission = 1, _M = null, _K = null, _TM = null, _total = 9;
// Persisté (saveManager) : la première mission de la radio jouée, la radio ouvre le lobby à la place
// du dialogue. Pluie infinie (mission 7, porte de la station) ne compte pas : la montagne vient avant l'île.
let _played = false;
const _records = {};   // id de mission → { pts, analyz, shot, support, won }
let _onClose = null;
let _stopT = 0;
let _t = 0, _now = 0, _hp = HP_MAX, _hpMax = HP_MAX, _inv = 0, _deadT = 0, _hintT = 0, _offerIn = 0, _regenK = 0;
let _evo = 0, _evoK = 0;
let _wave = 0, _waveT = 0, _waveOpen = false, _queue = [], _pending = 0;
let _wavesCleared = 0, _dropped = 0, _taken = 0, _hits = 0, _killsToItem = ITEM_EVERY;
let _boss = null, _won = false, _useAir = false, _useSea = false, _useHaz = false, _useTide = false, _tideT = 0;
let _sayText = '', _sayT = 0, _paused = false, _lockedOnce = false, _lakeSaid = false;
// Boucle en cours (1 = la mission telle quelle), points au début de la boucle, data gagnée par la
// partie et pas encore versée (elle l'est quand la partie s'arrête : _close).
let _loop = 1, _loopPts0 = 0, _runGain = 0, _bright = false, _frenzyShown = false, _storyWin = false;
let _mouseHeld = false, _gpFireWas = false, _gpSuperWas = false, _padSeen = false, _superWas = false, _superIdle = 0;
const SUPER_NUDGE = 15;   // s : pleine et pas lancée, l'anneau rappelle sa touche (grossit, petit son)
let _musicGen = 0, _ownMusic = false, _stemN = 0;
let _flashEl = null, _pauseEl = null, _endEl = null;
const _free = { merc: {}, boat: [], item: [] };
const _mercs = [], _boats = [], _items = [], _rings = [], _targets = [];
const _reticle  = { x: 0, y: 0 };
const _lastPos  = new THREE.Vector3();
const _vel      = new THREE.Vector3();
const _fwd      = new THREE.Vector3();
const _v        = new THREE.Vector3();
const _muzzle   = new THREE.Vector3();
const _zero     = new THREE.Vector3();
const _canvas   = renderer.domElement;

const _isLocked = () => document.pointerLockElement === _canvas;
// Vue de haut (le donjon) : caméra et visée de la sortie en ville (minigames/sortie.js) — la souris
// place le réticule sur l'écran, sans capture ; le stick droit le déplace librement, comme un
// curseur (un cercle fixe autour du joueur imposait une portée que la souris n'avait pas, 25/10).
// Le réticule va partout à l'écran : la laisse de 13 u autour de la sonde (25/10) est retirée le 23/12.
const TOP_PHI = 1.40, TOP_DIST = 28;
// _topYaw : cap de la vue de haut, celui du début de mission (en revenant de la première personne, le cap
// pris en visant tournait toute l'arène).
let _top = false, _aimMouse = true, _topDist = TOP_DIST, _topUsed = false, _topYaw = 0;
let _aimEl = null, _threatEl = null;
const _threatArcs = [], _tc = new THREE.Vector3();
const _mouseNdc = { x: 0, y: 0.25 };
const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1);
const _ray = new THREE.Raycaster(), _aim = new THREE.Vector3(), _aimFar = new THREE.Vector3();
const AIM_FAR = 150;
// Banc d'essai (missions.js : test, 23/12) : variantes de la visée à basculer en jouant (touches 1 à 4), pour la
// session ; hors du banc, rien ne change. hp : PV sous les ennemis · cap : plafond de verrous par cible (sans lui, rester
// sur une cible y ajoute des verrous ; oui par défaut depuis le 23/12)
// (lockon.js) · dmg : dégâts à l'impact · reload : rechargement (le réticule ralenti en verrouillant, touche 3, est retiré
// le 23/12)
// entre deux salves (combat.js : setReload), _reloadS s, réglé sur 6 / 7 par pas de RELOAD_STEP. Verrous par salve : _locksS,
// réglés sur 8 / 9 (2 au départ, 23/12 ; LOCK_BASE.max ailleurs) ; au banc, une salve est pleine dès qu'elle les a tous.
// hp : touche 1, l'affichage des PV (le même réglage que celui du lobby, _hpMode).
const TEST_OPTS = { hp: true, cap: true, dmg: false, reload: true };
// PV sous les ennemis, partout depuis le 23/12 : 'bar' (une barre longue comme les PV de départ), 'num' (le nombre) ou
// false ; au choix dans les réglages du lobby (getHpDisplay), sauvegardé. Les missiles restants (une pastille par
// missile) ont été essayés et écartés : les PV se lisent mieux. Affichés ×10 hors du banc (_hpK) : 10 = un missile.
const HP_MODES = ['bar', 'num', false];
let _hpMode = 'bar';
try { const v = localStorage.getItem('shooter-hp'); if (v !== null) _hpMode = v === 'none' ? false : v; } catch {}
export const getHpDisplay = () => _hpMode;
export function cycleHpDisplay() {
  _hpMode = HP_MODES[(HP_MODES.indexOf(_hpMode) + 1) % HP_MODES.length];
  try { localStorage.setItem('shooter-hp', _hpMode || 'none'); } catch {}
  return _hpMode;
}
const _hpK = () => 10 / damageBase();
const TEST_DMG = 10;   // dégâts d'un missile au banc (missions.js : PV ×10)
// Gros ennemi : 4 coups de base ou plus (Gros poisson, gel à l'abattage, chute).
const _heavy = K => K.hull >= 4 * (_test ? TEST_DMG : 1);
// Objet actif (board « Icônes et objets actifs », 22/12) : il remplace la surcharge sur A / LT (au banc, puis partout le
// 23/12 ; la surcharge gagnée en abattant ne sert plus). Sa jauge se
// remplit d'un abattu sur charge et se lit sur l'anneau du réticule. Actif de base : la Cloche de plongée, une bulle qui
// rend intouchable dur s (on peut tirer dedans) — plus faible que la Surcharge, jugée « surpuissante ». La partie commence
// jauge pleine (23/12) ; 30 abattus, c'était trop.
const ACTIVES = { cloche: { charge: 20, dur: 6, col: 0x88DDFF } };   // 3 s : trop court (23/12)
let _active = 'cloche', _actFrom = 0, _actUses = 0, _bellT = 0, _bell = null;
const TEST_KEYS = { Digit1: 'hp', Digit2: 'cap', Digit4: 'dmg', Digit5: 'reload' };
const RELOAD_STEP = 0.2, RELOAD_MAX = 8, LOCKS_MAX = 8;
let _reloadS = 3.5, _locksS = 2;   // 1,2 s puis 2,5 s : « il faut plus » (23/12)
let _test = false, _testEl = null, _hpEl = null;
const _hpTags = [];
const _opt = k => _test && TEST_OPTS[k];
function _onTopMouseMove(e) {
  _mouseNdc.x = e.clientX / innerWidth * 2 - 1;
  _mouseNdc.y = 1 - e.clientY / innerHeight * 2;
  _aimMouse = true;
}

export function isIslandShooterActive() { return _on; }
// Mission jouée hors de l'île (arène, glacier) : la cinématique de départ dépose son numéro,
// le niveau le reprend une fois chargé.
let _pendingMission = null, _away = false;
export function setPendingMission(mission) { _pendingMission = mission; }
export function takePendingMission() { const m = _pendingMission; _pendingMission = null; return m; }
export function hasPendingMission() { return _pendingMission != null; }
// Après la caméra (main.js) : ce qui suit le regard sans retard d'une frame.
export function afterCameraIslandShooter(dt) {
  if (!_on || _phase === 'end') return;
  placeOrb(dt, _t);
}
// Après le rendu du monde : la sonde par-dessus, dans sa propre passe.
export function afterRenderIslandShooter(renderer) { if (_on && _phase !== 'end') renderOrb(renderer); }
export function hasPlayedIslandShooter() { return _played; }
export function getIslandShooterRecord(id) { return _records[id] ?? null; }
// Un programme du plateau s'ouvre en gagnant le précédent de la grille (PLATEAU_IDS) ; le premier, le banc
// d'essai et la mission de la radio sont ouverts d'office ; tout est ouvert en exploration (comme les mondes).
// Une mission déjà jouée reste ouverte : un programme inséré dans la grille ne doit pas refermer les suivants.
export function isMissionOpen(id) {
  if (isExplorationMode() || _records[id] || MISSIONS[id]?.test) return true;
  const grid = PLATEAU_IDS.filter(i => !MISSIONS[i].test), k = grid.indexOf(id);
  return k <= 0 || !!_records[grid[k - 1]]?.won;
}
// order 2 : L'ère glaciaire a pris la 4e fréquence le 17/10, Le grand large est passé 5e.
// order 3 : le donjon a pris la 2e fréquence le 24/10, les suivantes ont pris +1.
export function getIslandShooterSave() { return { played: _played, records: _records, order: 3 }; }
export function setIslandShooterSave(d) {
  _played = !!d?.played;
  const rec = { ...(d?.records ?? {}) };
  if ((d?.order ?? 1) < 2 && rec[4]) { rec[5] = rec[4]; delete rec[4]; }
  // 24/10 : le donjon s'insère en 2e, les missions 2 à 5 deviennent 3 à 6.
  if ((d?.order ?? 1) < 3) for (let k = 5; k >= 2; k--) if (rec[k]) { rec[k + 1] = rec[k]; delete rec[k]; }
  Object.assign(_records, rec);
}

// heightFn / waterY : ceux du niveau. mission : id (missions.js). onClose : appelé une fois le bilan refermé.
// hide : objets du décor masqués le temps de la partie. Hors de l'île (arène, glacier) : away, bound
// (rayon du terrain), floor (sol ou météo de chaque vague). Arène : gates (portes), pads, react (public),
// drift (manège). Glacier : impact (la glace se fend), rocks (où le rhinocéros s'assomme), brightGround
// (sol blanc : ondes, couloirs et cercles d'impact en mélange normal), surface (x, z → 'ice' sur le lac),
// hole (x, z → trou ouvert ?), extraTargets (out → les fêlures-cibles du lac).
// newLoop (une boucle suivante commence : le donjon repart de sa première salle).
// Donjon : topDown (vue de haut, sans radar ; topDist : hauteur de la caméra),
// canOpenWave (i → la vague i peut-elle s'ouvrir : le joueur est entré dans sa salle), waveCleared
// (n → une vague vient d'être franchie), banItems (objets jamais offerts ici).
// storyWin : une victoire ferme sans bilan ni boucle suivante (première victoire d'une mission de
// l'histoire : la cinématique enchaîne, onClose s'en charge).
let _hidden = [];
export function startIslandShooter({ heightFn, waterY, mission = 1, onClose, hide = [], away = false, bound = 112, gates = [], pads = [], react = () => {},
                                    floor = null, drift = null, impact = null, rocks = [], brightGround = false,
                                    surface = null, hole = null, extraTargets = null,
                                    topDown = false, topDist = TOP_DIST, newLoop = null, canOpenWave = null, waveCleared: onWaveCleared = null, banItems = [], storyWin = false }) {
  if (_on) return;
  _storyWin = storyWin;
  _on = true; _phase = 'play'; _mission = mission; _away = away;
  _loop = 1; _loopPts0 = 0; _runGain = 0; _bright = brightGround; _frenzyShown = false;
  setPlayerFrozen(false);   // l'enlèvement gèle le joueur jusqu'à l'arène
  _M = MISSIONS[mission]; _K = _M.kinds; _TM = T.missions[mission]; _total = _M.waves.length + 1;
  // Jauge pleine au départ, sans l'annoncer (_superWas) : la radio parle déjà du départ de la mission.
  _test = !!_M.test; _actFrom = -ACTIVES[_active].charge; _actUses = 0; _bellT = 0; _superWas = true;
  _onClose = onClose ?? null;
  _t = 0; _hp = _hpMax = HP_MAX; _inv = 0; _stopT = 0; _hintT = HINT_T; _offerIn = 0; _regenK = 0;
  _evo = 0; _evoK = 0;
  _floorSaid.clear(); _lakeSaid = false; _tideT = TIDE_FIRST;
  _wave = -1; _waveT = INTRO_T; _waveOpen = false; _queue = []; _pending = 0;
  _wavesCleared = _dropped = _taken = _hits = 0; _killsToItem = ITEM_EVERY;
  _boss = null; _won = false; _paused = false; _lockedOnce = false;
  _now = audioManager.isPlaying() ? audioManager.getCurrentTime() : 0;
  _lastPos.copy(getPlayer().position);
  Object.assign(G, { H: heightFn, waterY, t: 0, phase: 'play', vel: _vel, spawned: 0, killed: 0, kills: {}, texts: _TM, said: new Set(),
    hurt: () => { if (_phase === 'play' && _inv <= 0) _hurt(); }, say: _say, dropItem: _dropItem, queueSquad: _queueSquad,
    dropLoot, lootPicked: (name, col) => flashJudge(`+1 ${name}`, col),
    ring: _ring, spawnMerc: (kind, x, z, y0) => _spawnMerc(kind, x, z, 0.3, y0),
    bound, gates, pads, react, floor, drift, impact, rocks, surface, hole, extraTargets, top: topDown,
    canOpenWave, waveCleared: onWaveCleared, banItems, newLoop,
    // Banc d'essai : trois socles à chaque offrande, tirés dans tout le pool (items.js).
    allItems: !!MISSIONS[mission].test, offerN: MISSIONS[mission].test ? 3 : null,
    // Carte choisie (dans le geste du joueur) : on rend la main, et la souris en première personne.
    afterOffer: () => { _waveT = OFFER_NEXT; },
    hp: () => ({ hp: _hp, max: _hpMax }),
    hitstop: sec => { _stopT = Math.max(_stopT, sec); },
    heal: n => { _hp = Math.min(_hpMax, _hp + n); }, invuln: sec => { _inv = Math.max(_inv, sec); },
    addMaxHp: n => { _hpMax += n; _hp += n; }, setMaxHp: n => { _hpMax = n; _hp = Math.min(_hp, n); } });

  _buildPools();
  initLoot(_mission);
  // Drones et mer : construits seulement si la mission s'en sert.
  const types = _M.waves.flat(3).filter(x => typeof x === 'string');
  _useAir = ['hive', 'mammoth'].includes(_M.boss) || types.some(x => x.startsWith('air:'));   // ces boss appellent des volants
  _useSea = _M.boss === 'queen' || types.some(x => x === 'sub' || x === 'medusa');
  // Dangers au sol de la station (hazards.js) : techniciens à éléments, ou le Cœur qui les lance tous.
  _useHaz = _M.boss === 'coeur' || Object.values(_K).some(K => ['lob', 'zap', 'fog'].includes(K.ability));
  if (_useAir) initAir(_M.airLook);
  if (_useSea) initSea();
  if (_useHaz) initHazards();
  // Rouleaux (tide.js) : la marée de la mission, ou le raz-de-marée de la reine.
  _useTide = !!_M.tide || _M.boss === 'queen';
  if (_useTide) initTide();
  initCombat({
    root: SALVO_ROOT,
    lockRange: LOCK_RANGE,
    // Au banc, pas de plafond fixe par ennemi (perTarget) : il prend ce qu'il faut pour mourir.
    lock: _test ? { ...LOCK_BASE, max: _locksS } : LOCK_BASE, shieldKills: SHIELD_EVERY, noSuper: true,
    onFullSalvo: () => G.react('cheer'),
    onImpact: _onImpact,
    onSuper:  () => addCameraShake(0.5),
    onVolley: () => orbFire(),
  });
  setLockUncapped(_test && !TEST_OPTS.cap);
  _applyReload();
  if (_test) setDamageBase(TEST_DMG);
  brightMarks(brightGround);
  initItems();
  initOrb();
  initHud();
  setToneGain(TONE_GAIN);

  // Le temps de la partie, les PNJ de l'île ne répondent plus à E (le voyage, lui, est fermé
  // pendant une partie : main.js, _canOpenWorldMap).
  for (const n of npcs) { n._shooterWasVisible = n.visible; n.visible = false; }
  _hidden = hide.filter(o => o?.visible);
  for (const o of _hidden) o.visible = false;
  _topDist = topDist; _topUsed = false; _topYaw = getCamTheta();
  _padSeen = !!_pad();
  _applyView(topDown);
  if (!_top) {
    if (!_padSeen) _requestLock();
    _lockedOnce = _isLocked();   // déjà capturée au clic du lobby (arène, glacier) : Échap mettra en pause
  }
  _canvas.addEventListener('mousedown', _onMouseDown);
  window.addEventListener('mouseup', _onMouseUp);
  window.addEventListener('keydown', _onKey);
  document.addEventListener('pointerlockchange', _onLockChange);
  _buildOverlays();
  _say(_TM.start, 4);
  _waveFx(0, 0, 0);
  if (!_padSeen && trackpadWarning()) _trackpadTip();
  _startMusic();
  _renderHud();
}

// Pool par silhouette, au pire tous les individus des types qui la portent (plus nombreux
// à chaque boucle). Reconstruit au début de chaque boucle.
function _buildPools() {
  const lookN = {};
  for (const K of Object.values(_K)) for (const l of K.looks) lookN[l] = (lookN[l] ?? 0) + Math.ceil(K.n * _loopK(LOOP_COUNT));
  buildUnits(lookN, BOAT_N, ITEM_N);
  brightUnits(_bright);
  _free.merc = {};
  for (const [l, n] of Object.entries(lookN)) _free.merc[l] = Array.from({ length: n }, (_, i) => n - 1 - i);
  _free.boat = Array.from({ length: BOAT_N }, (_, i) => BOAT_N - 1 - i);
  _free.item = Array.from({ length: ITEM_N }, (_, i) => ITEM_N - 1 - i);
  _free.lane = Array.from({ length: LANE_N - 1 }, (_, i) => i);   // le dernier est au mamouth
}

// 1 à la première boucle, puis 1 + k par boucle en plus.
const _loopK = k => 1 + k * (_loop - 1);
const _scaleSquad = squad => squad.map(([type, n]) => [type, Math.ceil(n * _loopK(LOOP_COUNT))]);

// ── MUSIQUE ──────────────────────────────────────────────────────────────────
// Stems si le morceau en a, sinon le fichier entier comme stem unique. Une mission qui a son
// morceau (missions.js, music) retombe sur celui du mode de tir s'il ne se charge pas. Si rien
// ne se charge, la musique de l'île continue.
async function _startMusic() {
  const gen = ++_musicGen;
  // Posé avant le chargement : quitter pendant qu'il décode doit quand même rendre la musique de l'île.
  _ownMusic = true; _stemN = 0;
  audioManager.fadeOut(0.6);
  try {
    let track = null, n = 0;
    for (const slug of [...new Set([_M.music, 'island-shooter'].filter(Boolean))]) {
      ({ track } = await CUE_MODULES[`./audio/cues/${slug}.js`]());
      n = await audioManager.loadStems(track.stems?.length ? track.stems : [track.file]);
      if (gen !== _musicGen) return;
      if (n) break;
    }
    if (!n) { _ownMusic = false; audioManager.fadeIn(1); return; }
    cueManager.loadTrack(track);
    _stemN = n;
    audioManager.setVolume(track.volume ?? 1);
    _updateStems(); // avant play(), qui programme les gains de stems d'après le niveau courant
    await audioManager.play();
    audioManager.fadeIn(1);
  } catch (_) {
    if (gen === _musicGen) { _ownMusic = false; audioManager.fadeIn(1); }
  }
}

// Vague k sur _total → part équivalente des stems, au moins un.
function _updateStems() {
  if (!_ownMusic || _stemN < 2) return;
  audioManager.setStemLevel(Math.max(1, Math.min(_stemN, Math.ceil((_wavesCleared + 1) / _total * _stemN))));
}

async function _restoreMusic() {
  const gen = ++_musicGen;
  audioManager.fadeOut(0.8);
  await new Promise(r => setTimeout(r, 800));
  if (gen !== _musicGen) return;
  // Celle du Walkman ou du Dock s'il y en a une, comme à l'arrivée sur l'île.
  await playLevelMusic(LV.ISLAND);
  if (gen === _musicGen) audioManager.fadeIn(2);
}

// ── ENTRÉES ──────────────────────────────────────────────────────────────────
function _pad() { return [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected) ?? null; }

function _requestLock() {
  try { _canvas.requestPointerLock()?.catch?.(() => {}); } catch {}
}

let _downAt = 0;
function _onMouseDown(e) {
  if (e.button !== 0 || _phase !== 'play') return;
  _padSeen = false; _downAt = performance.now();
  // Verrou refusé ou perdu : le clic le redemande au lieu de verrouiller (pas en vue de haut : pas de capture).
  if (!_top && !_isLocked()) { _requestLock(); return; }
  _mouseHeld = true; pressFire();
}
function _onMouseUp(e) {
  if (e.button === 0 && _mouseHeld) {
    _mouseHeld = false; _release();
    noteClick((performance.now() - _downAt) / 1000);
    if (trackpadWarning()) _trackpadTip();
  }
}

// Avertissement trackpad (trackpad.js) : un bandeau en haut, une fois par session ; il conseille, sans bloquer.
function _trackpadTip() {
  const el = document.createElement('div');
  Object.assign(el.style, { position: 'fixed', left: '50%', top: '12%', transform: 'translateX(-50%)', zIndex: '60', pointerEvents: 'none',
    maxWidth: 'min(560px, 90vw)', padding: '12px 18px', borderRadius: '8px', background: 'rgba(10,8,20,.85)', border: '1px solid #FFB347',
    color: '#FFE0B0', font: '13px/1.5 monospace', textAlign: 'center', transition: 'opacity .6s', opacity: '1' });
  el.innerHTML = `<div style="color:#FFB347;letter-spacing:.2em;margin-bottom:6px">${T.trackpadTitle}</div>${T.trackpadWarn}`;
  document.body.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; }, 9000);
  setTimeout(() => el.remove(), 9700);
}

// L'orbe tire quand une salve part (onVolley : relâché, surcharge). Le « contre » (16/12 : abattu pendant son
// clignotement, il rapportait de la surcharge) est retiré le 23/12 : « aucun sens ». Un condamné n'attaque toujours pas.
function _release() { releaseFire(_now); }

// Surcharge (16/12) : sur sa touche, quand le joueur le décide — elle partait toute seule au relâché suivant.
// KeyQ = la touche A en AZERTY (Q en QWERTY), celle du sonar en exploration ; Y à la manette l'envoie aussi
// (player.js), LT en plus pour la garder sous le doigt en visant au stick droit.
function _super() {
  if (_phase !== 'play' || _paused) return;
  _useActive();
}
const _activeK = () => Math.min(1, (G.killed - _actFrom) * superSpeed() / ACTIVES[_active].charge);
function _useActive() {
  if (_activeK() < 1) { playTone(220, { dur: 0.08, vol: 0.06, type: 'square', cutoff: 900 }); return; }
  _actFrom = G.killed; _actUses++;
  const A = ACTIVES[_active];
  _bellT = A.dur; _bellIn = 0; _bellHitK = 0; _inv = Math.max(_inv, A.dur);
  if (!_bell) _buildBell(A.col);
  flashJudge(T.activeNames[_active].toUpperCase(), _css(A.col));
  playTone(440, { dur: 0.5, vol: 0.12, type: 'sine', to: 880 });
  playNoise(900, { dur: 0.4, vol: 0.06, to: 300, q: 0.8 });
}

// La bulle (retour du 23/12 : « quasiment impossible à voir ») : une sphère au bord lumineux (fresnel : le centre reste
// clair, on voit la sonde dedans), des reflets qui tournent, un anneau au sol ; elle gonfle en apparaissant, frémit
// quand un tir rebondit dessus, clignote sa dernière demi-seconde et éclate à la fin.
const BELL_R = 2.4;
let _bellIn = 0, _bellHitK = 0;
function _buildBell(col) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(col) }, uT: { value: 0 }, uHit: { value: 0 }, uA: { value: 1 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        vP = position; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uT, uHit, uA; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        float rim = pow(1.0 - abs(dot(vN, vV)), 2.2);
        float bands = 0.5 + 0.5 * sin(vP.y * 6.0 + vP.x * 3.0 - uT * 4.0);
        float a = (0.08 + rim * 0.95 + bands * rim * 0.35 + uHit * 0.5) * uA;
        gl_FragColor = vec4(mix(uCol, vec3(1.0), rim * 0.4 + uHit * 0.5), a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  _bell = new THREE.Group();
  _bell.add(new THREE.Mesh(new THREE.SphereGeometry(BELL_R, 32, 20), mat));
  const ring = new THREE.Mesh(new THREE.RingGeometry(BELL_R * 0.92, BELL_R * 1.05, 48), new THREE.MeshBasicMaterial({ color: col,
    transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
  ring.rotation.x = -Math.PI / 2;
  _bell.add(ring);
  _bell.visible = false;
  scene.add(_bell);
}
// Un tir ennemi stoppé par la bulle.
function _bellHit() {
  _bellHitK = 1;
  playTone(1200, { dur: 0.12, vol: 0.1, type: 'triangle', to: 600 });
}
// Endurance (25/12 : « trop facile de courir tout le temps, trop dur sans courir ») : courir vide la jauge en
// STAM_RUN s, elle remonte en STAM_REFILL s dès qu'on ne court plus (deux fois plus lentement, choix de l'utilisateur).
// À sec, on marche jusqu'à STAM_RESUME, même Maj tenue (sans ce seuil, la course hoquetait à chaque goutte).
// La jauge, un arc à côté de la sonde, ne se montre que quand elle n'est pas pleine.
// 5 s et 10 s jusqu’au 27/12 : trop de réserve au départ.
const STAM_RUN = 3.5, STAM_REFILL = 7, STAM_RESUME = 0.3, STAM_C = 2 * Math.PI * 13;
let _stam = 1, _winded = false, _stamEl = null, _stamArc = null;
function _updateStamina(dt, p) {
  const running = _phase === 'play' && isSprinting() && Math.hypot(_vel.x, _vel.z) > 1;
  _stam = running ? Math.max(0, _stam - dt / STAM_RUN) : Math.min(1, _stam + dt / STAM_REFILL);
  if (_stam <= 0) _winded = true;
  else if (_winded && _stam >= STAM_RESUME) _winded = false;
  setSprintBlocked(_winded);
  if (!_stamEl) {
    _stamEl = document.createElement('div');
    Object.assign(_stamEl.style, { position: 'fixed', zIndex: '57', pointerEvents: 'none', width: '32px', height: '32px',
      margin: '-16px 0 0 -16px', transition: 'opacity .3s' });
    _stamEl.innerHTML = `<svg width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="rgba(10,8,20,.45)"
      stroke="rgba(255,255,255,.15)" stroke-width="4"/><circle id="is-stam" cx="16" cy="16" r="13" fill="none" stroke-width="4"
      stroke-linecap="round" stroke-dasharray="${STAM_C}" transform="rotate(-90 16 16)"/></svg>`;
    document.body.appendChild(_stamEl);
    _stamArc = _stamEl.querySelector('#is-stam');
  }
  // Vue de haut : à droite de la sonde ; première personne : sous le réticule.
  if (_top) {
    _v.set(p.x, p.y + 1.2, p.z).project(camera);
    _stamEl.style.left = `${(_v.x + 1) / 2 * innerWidth + 46}px`; _stamEl.style.top = `${(1 - _v.y) / 2 * innerHeight}px`;
  } else { _stamEl.style.left = '50%'; _stamEl.style.top = '64%'; }
  const low = _winded || (_stam < 0.25 && Math.floor(_t * 6) % 2 === 0);
  _stamEl.style.opacity = _stam < 1 && _phase === 'play' ? '1' : '0';
  _stamArc.setAttribute('stroke', low ? '#FF5566' : '#7CFFB0');
  _stamArc.setAttribute('stroke-dashoffset', `${STAM_C * (1 - _stam)}`);
}

// En première personne, on est dans la bulle : la sphère ne se voit pas de l'intérieur, un liseré cyan borde l'écran.
let _bellEl = null;
function _updateBell(dt, p) {
  if (!_bell) return;
  const was = _bellT > 0;
  _bellT -= dt;
  _bellHitK = Math.max(0, _bellHitK - dt * 4);
  if (was && _bellT <= 0) {
    burst(_bell.position, ACTIVES[_active].col, 24, 10);
    playNoise(2400, { dur: 0.18, vol: 0.08, to: 600, q: 1.2 });
  }
  _bell.visible = _bellT > 0 && (_bellT > 0.5 || Math.floor(_bellT * 12) % 2 === 0);
  if (!_top) {
    if (!_bellEl) {
      _bellEl = document.createElement('div');
      Object.assign(_bellEl.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '57', borderRadius: '40px',
        boxShadow: `inset 0 0 60px 14px ${_css(ACTIVES[_active].col)}` });
      document.body.appendChild(_bellEl);
    }
    _bellEl.style.opacity = _bell.visible ? `${(0.55 + 0.15 * Math.sin(_t * 6)) * (1 + _bellHitK)}` : '0';
    _bell.visible = false;
    return;
  }
  if (!_bell.visible) return;
  _bellIn = Math.min(1, _bellIn + dt * 6);
  const [sphere, ring] = _bell.children, u = sphere.material.uniforms;
  u.uT.value = _t; u.uHit.value = _bellHitK;
  const grow = 1 - Math.pow(1 - _bellIn, 3) * 0.6;
  sphere.position.set(0, (_top ? 1.2 : 0.6), 0);
  sphere.scale.setScalar(grow * (1 + 0.03 * Math.sin(_t * 9) + 0.12 * _bellHitK));
  ring.position.y = G.H(p.x, p.z) - p.y + 0.06;
  ring.material.opacity = 0.35 + 0.25 * Math.sin(_t * 6);
  _bell.position.set(p.x, p.y, p.z);
}
// A : l'objet actif ; E (B à la manette) : prendre le socle d'offrande le plus proche.
function _onKey(e) {
  if (e.repeat) return;
  if (e.code === 'KeyQ') _super();
  else if (e.code === 'KeyE' && _phase === 'play' && !_paused) takeOffer();
  else if (_test && TEST_KEYS[e.code]) _toggleTest(TEST_KEYS[e.code]);
  else if (_test && (e.code === 'Digit6' || e.code === 'Digit7')) _stepReload(e.code === 'Digit7' ? 1 : -1);
  else if (_test && (e.code === 'Digit8' || e.code === 'Digit9')) _stepLocks(e.code === 'Digit9' ? 1 : -1);
}

// Échap rend la souris : sans elle on ne peut plus viser, la partie se met en pause.
function _onLockChange() {
  if (_top) return;
  if (_isLocked()) { _lockedOnce = true; _setPaused(false); return; }
  if (_phase === 'play' && _lockedOnce && !G.cinema) _setPaused(true);   // Échap passe une bobine de la station sans mettre en pause
}

function _resume() {
  _setPaused(false);
  if (!_padSeen && !_top) _requestLock();   // le clic sur « reprendre » est le geste qui autorise la capture
}

function _setPaused(on) {
  if (_paused === on) return;
  _paused = on;
  setPlayerFrozen(on);
  if (_pauseEl) _pauseEl.style.display = on ? 'flex' : 'none';
  if (on && _mouseHeld) { _mouseHeld = false; releaseFire(_now); }
}

// ── VUES ─────────────────────────────────────────────────────────────────────
// Vue de haut (caméra et visée de la sortie en ville) ou première personne, une par mission pour toute la partie
// (16/12 : les missions qui alternaient les vues, et les boucles paires qui les inversaient, faisaient des niveaux
// pensés pour aucune des deux). Vue de haut : pas de saut, ses attaques s'esquivent de côté.
function _applyView(top) {
  _top = top; G.top = top;
  setOrbTopDown(top); setAvatarHidden(top); showRadar(!top); setShooterView(!top); setJumpBlocked(top);
  if (top) {
    _topUsed = true;
    if (_isLocked()) document.exitPointerLock();
    setCamPhi(TOP_PHI); setPhiRangeOverride([TOP_PHI - 0.05, TOP_PHI + 0.05]); setCamDistOverride(_topDist);
    setCamYawLocked(true);
    _reticle.x = _mouseNdc.x = 0; _reticle.y = _mouseNdc.y = 0.25; _aimMouse = true;
    _canvas.style.cursor = 'none';
    window.addEventListener('mousemove', _onTopMouseMove);
  } else {
    setPhiRangeOverride(null); setCamDistOverride(null); setCamYawLocked(false);
    setCamPhi(0);
    _reticle.x = 0; _reticle.y = 0;
    _canvas.style.cursor = '';
    window.removeEventListener('mousemove', _onTopMouseMove);
  }
}
// En première personne à la souris, le navigateur ne rend la capture qu'à un clic : la vague l'attend
// (_aimReady) et un bandeau le demande.
const _aimReady = () => _top || _padSeen || _isLocked();

// A reste le saut (player.js) et B parler : le tir prend RT et RB.
function _pollPad(dt = 0) {
  const gp = _pad();
  if (!gp) return;
  const fire = !isGamepadMenuActive() && !!(gp.buttons[7]?.pressed || gp.buttons[5]?.pressed);
  if (fire || Math.abs(gp.axes[2] ?? 0) > 0.3 || Math.abs(gp.axes[3] ?? 0) > 0.3) _padSeen = true;
  if (_top && !_paused && padMoveReticle(_reticle, gp.axes[2] ?? 0, gp.axes[3] ?? 0, dt)) _aimMouse = false;
  if (fire && !_gpFireWas && _phase === 'play') pressFire();
  if (!fire && _gpFireWas) _release();
  _gpFireWas = fire;
  const sup = !isGamepadMenuActive() && (gp.buttons[6]?.value ?? 0) > 0.5;
  if (sup && !_gpSuperWas) _super();
  _gpSuperWas = sup;
}

// ── COUCHES ──────────────────────────────────────────────────────────────────
// Combien d'ennemis une escouade fait apparaître (formations comprises).
function _squadSize(squad) {
  let n = 0;
  for (const [type, k] of squad) n += type.startsWith('air:') ? FORMATION_N[type.slice(4)] * k : k;
  return n;
}

function _openWave(i) {
  _wave = i;
  _waveOpen = true;
  newWave();   // Essaim : on repart de zéro à chaque vague
  if (i >= _M.waves.length && !_test) {
    _setFloor(i);
    _boss = spawnBoss(_M.boss, getPlayer().position, _TM);
    _boss.hull = _boss.maxHull = Math.ceil(_boss.hull * _loopK(LOOP_BOSS));
    _say(_TM.boss, 4);
    return;
  }
  _setFloor(i);
  _M.waves[i % _M.waves.length].forEach((squad, k) => {   // banc d'essai : les vagues bouclent
    const sq = _scaleSquad(squad);
    _queue.push({ at: _t + k * (_M.squadGap ?? SQUAD_GAP) * Math.pow(LOOP_GAP, _loop - 1), squad: sq });
    _pending += _squadSize(sq);
  });
}

// Hors de l'île : le sol (arène) ou la météo (glacier) de la vague i (missions.js : floors), annoncé la première fois.
const _floorSaid = new Set();
function _setFloor(i) {
  if (!G.floor) return;
  const mode = _M.floors?.[i] ?? 'normal';
  G.floor(mode);
  const tip = _TM.floorTips?.[mode];
  if (tip && !_floorSaid.has(mode)) { _floorSaid.add(mode); setTimeout(() => _say(tip, 4), 1800); }
}

// Transition vers la vague `next` (0 = la première) ; l'analyzation passe de `from` à `to` vagues franchies.
function _waveFx(next, from, to) {
  const boss = next >= _M.waves.length && !_test;
  // Banc d'essai : la barre se remplit sur un tour de vagues, puis repart.
  const W = _M.waves.length, k = x => _test ? (x && x % W === 0 ? 1 : (x % W) / W) : x / _total;
  playWaveFx({
    label: T.analyzation, from: _test && to % W === 0 ? (W - 1) / W : k(from), to: k(to), origin: getPlayer().position,
    kicker: boss ? T.bossKicker : next === 0 && from === 0 && _loop > 1 ? T.loopLabel(_loop) : '',
    big: boss ? _TM.bossHud : _test ? `${next + 1}` : `${next + 1} / ${_total}`, size: boss ? 56 : 36,
    col: boss ? '#FF5577' : '#9FF4FF',
  });
}

// Renforts d'un boss : seulement s'il reste moins de maxGround ennemis au sol.
function _queueSquad(squad, maxGround) {
  if (_mercs.length >= maxGround) return;
  const sq = _scaleSquad(squad);
  _queue.push({ at: _t, squad: sq });
  _pending += _squadSize(sq);
}

function _clearWave() {
  _waveOpen = false;
  _wavesCleared++;
  _waveT = WAVE_PAUSE;
  _updateStems();
  _waveFx(_wavesCleared, _wavesCleared - 1, _wavesCleared);
  G.react('cheer');
  waveCleared();   // Glitch : un objet se change en un autre
  G.waveCleared?.(_wavesCleared);   // donjon : les portes s'ouvrent
  // Offrande, une fois la transition passée : le jeu se fige jusqu'au choix d'une carte.
  _offerIn = OFFER_DELAY;   // une offrande après chaque vague (22/10), la dernière avant le boss comprise
  // Calées sur la fin : la dernière interception annonce le boss.
  const lines = _TM.intercepts ?? [];
  const line = lines[_wavesCleared - 1 - (_M.waves.length - lines.length)];
  if (line) _say(line, WAVE_PAUSE + 1.5);
  playTone(660, { dur: 0.4, vol: 0.12, type: 'triangle', to: 1320 });
}

function _updateWaves(dt, p) {
  if (!_waveOpen) {
    if (_offerIn > 0) {
      if ((_offerIn -= dt) > 0) return;
      _say(spawnOffering(p) ? T.offering(_padSeen) : T.offerNone, 4);
    }
    if (offerActive()) return;   // la vague suivante attend qu'on ait pris un socle
    _waveT -= dt;
    if (_waveT <= 0 && _aimReady() && (!G.canOpenWave || G.canOpenWave(_wave + 1))) _openWave(_wave + 1);
    return;
  }
  for (let i = _queue.length - 1; i >= 0; i--) {
    if (_queue[i].at > _t || _mercs.length >= (_M.aliveMax ?? ALIVE_MAX) + LOOP_ALIVE * (_loop - 1)) continue;
    _deliver(_queue[i].squad, p);
    _queue.splice(i, 1);
  }
  if (_boss) return;
  if (!_queue.length && !_pending && !_mercs.some(m => !m.ally) && !(_useAir && airCount()) && !(_useSea && seaCount())) _clearWave();
}

// ── APPARITIONS ──────────────────────────────────────────────────────────────
// Le rivage le plus proche dans la direction du joueur (vu du centre de l'île),
// en évitant les falaises du nord. null si la mer est trop loin.
function _shoreNear(p) {
  const a0 = Math.atan2(p.x, p.z);
  for (const da of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8]) {
    const a = a0 + da + rr(-0.08, 0.08), sx = Math.sin(a), sz = Math.cos(a);
    let r = 40;
    while (r < 125 && G.H(sx * r, sz * r) > G.waterY) r += 1;
    if (r >= 125 || G.H(sx * (r - 4), sz * (r - 4)) > 4) continue;
    if (Math.hypot(sx * (r - 3) - p.x, sz * (r - 3) - p.z) > SHORE_MAX) continue;
    return { sx, sz, r };
  }
  return null;
}

// Les drones et la mer apparaissent directement ; le reste arrive au sol selon la mission.
function _deliver(squad, p) {
  const ground = [];
  for (const [type, n] of squad) {
    if (type.startsWith('air:')) {
      for (let k = 0; k < n; k++) spawnFormation(type.slice(4), p, { shooterK: _M.droneShooters ?? 0.35 });
      _pending = Math.max(0, _pending - FORMATION_N[type.slice(4)] * n);
    } else if (type === 'sub' || type === 'medusa') {
      for (let k = 0; k < n; k++) spawnSea(type, p);
      _pending = Math.max(0, _pending - n);
    } else ground.push([type, n]);
  }
  if (!ground.length) return;
  const shore = _M.delivery === 'boat' && _free.boat.length ? _shoreNear(p) : null;
  if (shore) {
    const slot = _free.boat.pop();
    const { sx, sz, r } = shore;
    const b = { kind: 'boat', col: BOAT_COL, hull: BOAT_HULL, value: BOAT_VALUE, alive: true, pos: new THREE.Vector3(), big: true,
      slot, squad: ground, sx, sz, r, d: r + BOAT_FAR, state: 'in', wait: 0, sinkT: 0, fireT: rr(...BOAT_FIRE) };
    b.onKill = () => _sinkBoat(b);
    _boats.push(b);
    _say(T.boatSeen, 2.5);
    playTone(70, { dur: 1.2, vol: 0.18, type: 'sawtooth', to: 90, cutoff: 300 });
    return;
  }
  if (_M.delivery === 'gate' && G.gates.length) { _gateSquad(ground, p); return; }
  if (_M.delivery === 'ridge') { _ridgeSquad(ground, p); return; }
  _flankSquad(ground, p, _M.delivery === 'sand');
}

// Glacier : l'escouade arrive de l'horizon, sur la crête de la cuvette, du côté où regarde le
// joueur (on la voit venir), pas trop près de lui.
function _ridgeSquad(squad, p) {
  camera.getWorldDirection(_fwd);
  const yaw = Math.atan2(_fwd.x, _fwd.z), R = G.bound - 3;
  let cx = 0, cz = R;
  for (let tries = 0; tries < 12; tries++) {
    const a = yaw + rr(-1.2, 1.2);
    cx = p.x + Math.sin(a) * 40; cz = p.z + Math.cos(a) * 40;
    const r = Math.hypot(cx, cz) || 1;
    cx *= R / r; cz *= R / r;
    if (Math.hypot(cx - p.x, cz - p.z) > 22) break;
  }
  _spawnSquad(squad, cx, cz, 3, 'snow');
}

// Arène : l'escouade entre par une porte du mur, pas trop près du joueur.
// Dispersée (23/12, du banc d'essai) : chaque ennemi sort par sa propre porte, au hasard.
function _gateSquad(squad, p) {
  const far = G.gates.filter(g => Math.hypot(g.x - p.x, g.z - p.z) > 16), pool = far.length ? far : G.gates;
  for (const [kind, n] of squad) for (let i = 0; i < n; i++) {
    const g = pool[Math.floor(Math.random() * pool.length)];
    g.open();
    _spawnSquad([[kind, 1]], g.x, g.z, 1.6);
  }
}

// Sur les flancs du regard : pas en plein champ (ils apparaîtraient sous le nez),
// pas dans le dos (on se ferait tirer dessus sans les voir venir). Les ennemis du
// sable surgissent plus près, dans une gerbe de sable.
function _flankSquad(squad, p, sand) {
  camera.getWorldDirection(_fwd);
  const yaw = Math.atan2(_fwd.x, _fwd.z);
  let cx = p.x, cz = p.z, ok = false;
  for (let tries = 0; tries < 14 && !ok; tries++) {
    const a = yaw + (Math.random() < 0.5 ? -1 : 1) * rr(1.0, 2.2), R = sand ? rr(12, 22) : rr(22, 32);
    cx = p.x + Math.sin(a) * R; cz = p.z + Math.cos(a) * R;
    const h = G.H(cx, cz);
    ok = h > G.waterY + 0.1 && h < p.y + 10 && Math.hypot(cx, cz) < G.bound - 10;
  }
  _spawnSquad(squad, cx, cz, sand ? 4 : 2.5, sand ? 'sand' : null);
}

// puff : 'sand' (ils surgissent du sable) ou 'snow' (ils débarquent de la crête dans la poudreuse).
// Les loups d'une même entrée d'escouade forment une meute.
function _spawnSquad(squad, cx, cz, spread, puff = null) {
  const pd = Math.hypot(getPlayer().position.x - cx, getPlayer().position.z - cz);
  if (puff === 'sand') sfxEmerge(pd);
  for (const [kind, n] of squad) {
    const pack = _K[kind].ability === 'pack' && n > 1 ? { size: n, n: 0, busy: false } : null;
    if (pack) sfxHowl(pd);
    for (let i = 0; i < n; i++) {
      _pending = Math.max(0, _pending - 1);
      const x = cx + rr(-spread, spread), z = cz + rr(-spread, spread);
      const m = _spawnMerc(kind, x, z);
      if (m && pack) { m.pack = pack; pack.n++; }
      if (puff) burst(_v.set(x, G.H(x, z) + 0.5, z), puff === 'sand' ? SAND_COL : SNOW_COL, 18, 8);
    }
    if (!puff) burst(_v.set(cx, G.H(cx, cz) + 1, cz), _K[kind].col, 14, 9);
  }
}

// y0 : hauteur de départ (une tête volante part d'où était le masque, puis monte à son altitude).
function _spawnMerc(kind, x, z, spawnIn = SPAWN_IN, y0 = null) {
  const K = _K[kind];
  const looks = K.looks.filter(l => _free.merc[l].length);
  if (!looks.length) return;
  const look = looks[Math.floor(Math.random() * looks.length)];
  // Champion : à partir de la boucle 2, de plus en plus souvent (pas les morceaux d'un marcheur).
  const L = _loop - 1;
  const champ = L > 0 && spawnIn === SPAWN_IN && Math.random() < Math.min(CHAMP_P[2], CHAMP_P[0] + CHAMP_P[1] * (L - 1))
    ? CHAMP_TRAITS[Math.floor(Math.random() * CHAMP_TRAITS.length)] : null;
  const m = {
    kind, col: K.col, hull: Math.ceil(K.hull * _loopK(LOOP_HULL)) * (champ === 'tough' ? 2 : 1), value: K.value * (champ ? 3 : 1),
    alive: true, K, look, champ, big: _heavy(K) || champ === 'tough',   // gros ennemi (Gros poisson)
    spd: K.speed * _loopK(LOOP_SPEED) * (champ === 'swift' ? 1.4 : 1), fireDiv: _loopK(LOOP_FIRE) * (champ === 'swift' ? 1.5 : 1),
    tint: K.paint ?? (look === 'wire' ? K.col : 0xFFFFFF), torso: TORSO_Y[look] * K.scale,
    pos: new THREE.Vector3(x, y0 ?? 0, z), slot: _free.merc[look].pop(), alt: K.alt ? rr(...K.alt) : 0, y0,
    spawn: spawnIn, flash: 0, walk: Math.random() * 6.28, stride: 0, yaw: 0,
    orbit: Math.random() < 0.5 ? 1 : -1, phase: Math.random() * 6.28,
    fireT: K.fire[0] > 100 ? Infinity : rr(...FIRST_SHOT), tele: 0, shots: 0, shotT: 0,
    immune: false, hidden: false, jump: 0, jx: 0, jz: 0, sink: 0,
    bur: 'up', burT: rr(...BURROW_UP), glT: rr(...GLITCH_EVERY), blink: 0,
    pack: null, flee: false, pounce: false, weak: 1, armor: false, stun: 0,
    ram: 0, rx: 0, rz: 0, lane: -1, laneYaw: 0, crackT: 0, rollS: 'walk', rollT: rr(...ROLL_WALK), spin: 0,
    engulf: 0, svx: 0, svz: 0,
    cast: 0, castT: K.ability === 'heal' ? rr(...HEAL_EVERY) : GROW_EVERY, grow: 0, size: 1,
  };
  m.hullMax = m.hull;
  m.onHit  = () => { m.flash = 0.1; };
  m.onKill = () => {
    tally(look);
    if (m.pack) { m.pack.n--; if (m.tele > 0 || m.pounce) m.pack.busy = false; }
    // Le marcheur se sépare : sa tête s'envole du haut du corps, le corps fonce.
    if (K.split) sfxSplit(m.pos.distanceTo(getPlayer().position));
    if (K.split) K.split.forEach((k, i) => _spawnMerc(k, m.pos.x + (i ? 0.9 : -0.9), m.pos.z, 0.25,
      _K[k].ability === 'fly' ? m.pos.y - m.torso + TIKI_HEAD_Y * K.scale : null));
    if (K.drop || m.champ) _dropItem(m.pos);
    else if (--_killsToItem <= 0) { _killsToItem = ITEM_EVERY; _dropItem(m.pos); }
    // Champion volatil : une couronne de tirs part de là où il tombe.
    if (m.champ === 'volatile' && _phase === 'play') {
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * Math.PI * 2;
        fireBolt(m.pos, _v.set(m.pos.x + Math.sin(a) * 10, m.pos.y, m.pos.z + Math.cos(a) * 10), _zero, CHAMP_COL, null, false, 14);
      }
    }
    if (Math.random() < VIAL_P) spawnVial(m.pos);
    dropLoot(m.pos, false, K.spores);
  };
  G.spawned++;
  _mercs.push(m);
  if (K.ability === 'fog') addFog(m);
  return m;
}

function _dropItem(pos) {
  if (!_free.item.length) return;
  _dropped++;
  // Cœur rouge (soigne) ou cœur bleu (bouclier) : le rouge est plus fréquent quand on est blessé.
  const red = Math.random() < (_hp < _hpMax ? 0.6 : 0.3);
  const it = { kind: 'item', col: red ? 0xF2545B : 0x5AB4FF, hull: 1, value: 20, alive: true,
    pos: new THREE.Vector3(pos.x, Math.max(G.H(pos.x, pos.z), G.waterY) + 1.4, pos.z), slot: _free.item.pop(), life: ITEM_LIFE, baseY: 0 };
  it.baseY = it.pos.y;
  colorItem(it.slot, it.col);
  it.onKill = () => {
    _taken++;
    if (red) { if (_hp < _hpMax) { _hp++; flashJudge('+♥', '#F2545B'); } }
    else { addShield(); flashJudge('+♥', '#5AB4FF'); }
    playTone(880, { dur: 0.3, vol: 0.13, type: 'triangle', to: 1760 });
  };
  _items.push(it);
}

// ── BATEAUX ──────────────────────────────────────────────────────────────────
// Un bateau est une cible tant qu'il n'a pas accosté : le couler emporte toute
// l'escouade à bord. Sa mitrailleuse tire pendant l'approche.
function _updateBoats(dt, p) {
  for (let i = _boats.length - 1; i >= 0; i--) {
    const b = _boats[i];
    if (b.state === 'in') {
      const left = b.d - (b.r + 2.5);
      b.d -= Math.min(left, BOAT_SPEED * Math.min(1, 0.25 + left / 12) * dt);
      if (_phase === 'play' && (b.fireT -= dt) <= 0) {
        b.fireT = rr(...BOAT_FIRE);
        if (b.pos.distanceTo(p) < BOAT_GUN_R && !b.doomed) fireBolt(_muzzle.set(b.pos.x, b.pos.y + 0.6, b.pos.z), p, _vel, BOAT_COL, null, false, 19);
      }
      if (left < 0.05) {
        b.state = 'wait'; b.wait = 1.4; b.alive = false;
        // Débarquement : l'escouade saute sur le sable.
        _spawnSquad(b.squad, b.sx * (b.r - 3), b.sz * (b.r - 3), 2.2);
        playTone(220, { dur: 0.6, vol: 0.12, type: 'square', to: 180, cutoff: 900 });
      }
    } else if (b.state === 'wait') {
      if ((b.wait -= dt) <= 0) b.state = 'out';
    } else if (b.state === 'sink') {
      b.sinkT += dt;
      if (b.sinkT > 2) { hideBoat(b.slot); _free.boat.push(b.slot); _boats.splice(i, 1); continue; }
    } else {
      b.d += BOAT_SPEED * 0.8 * dt;
      if (b.d > b.r + BOAT_FAR + 5) { hideBoat(b.slot); _free.boat.push(b.slot); _boats.splice(i, 1); continue; }
    }
    const out = b.state === 'out';
    const yaw = Math.atan2(out ? b.sx : -b.sx, out ? b.sz : -b.sz);
    b.pos.set(b.sx * b.d, G.waterY - 0.2 + Math.sin(_t * 2.3 + b.slot) * 0.08 - b.sinkT * 1.2, b.sz * b.d);
    drawBoat(b.slot, b.pos.x, b.pos.y, b.pos.z, yaw, Math.sin(_t * 1.7 + b.slot) * 0.05 + b.sinkT * 0.4);
  }
}

function _sinkBoat(b) {
  b.state = 'sink'; b.sinkT = 0;
  for (const [kind, n] of b.squad) {
    _pending = Math.max(0, _pending - n);
    G.spawned += n; tally(_K[kind].looks[0], n);
    if (_K[kind].drop) _dropItem(b.pos);
  }
  b.squad = [];
  burst(b.pos, 0xFFAA33, 50, 18);
  playTone(90, { dur: 0.9, vol: 0.25, type: 'sawtooth', to: 35, cutoff: 700 });
  addCameraShake(0.3);
}

// ── ENNEMIS AU SOL ───────────────────────────────────────────────────────────
// Tiki : planté ; après un moment il s'enfouit (intouchable), ressort ailleurs et tire.
// Renvoie true tant qu'il est en mouvement sous le sable (ni tir, ni marche).
function _burrow(m, dt, p) {
  m.burT -= dt;
  if (m.bur === 'up') {
    if (m.burT <= 0 && m.tele <= 0 && m.shots <= 0) {
      m.bur = 'sink'; m.burT = BURROW_MOVE; m.hidden = true;
      burst(_v.set(m.pos.x, m.pos.y - m.torso + 0.5, m.pos.z), SAND_COL, 20, 8);
      sfxSink(m.pos.distanceTo(p));
    }
    return false;
  }
  if (m.bur === 'sink') { m.sink = 1 - m.burT / BURROW_MOVE; if (m.burT <= 0) { m.bur = 'under'; m.burT = BURROW_UNDER; } }
  else if (m.bur === 'under') {
    m.sink = 1;
    if (m.burT <= 0) {
      const s = landSpot(p, m.K.range[0], m.K.range[1]);
      if (s) { m.pos.x = s.x; m.pos.z = s.z; }
      burst(_v.set(m.pos.x, G.H(m.pos.x, m.pos.z) + 0.5, m.pos.z), SAND_COL, 24, 9);
      sfxEmerge(m.pos.distanceTo(p));
      m.bur = 'rise'; m.burT = BURROW_MOVE;
    }
  } else {
    m.sink = m.burT / BURROW_MOVE;
    if (m.burT <= 0) { m.bur = 'up'; m.burT = rr(...BURROW_UP); m.sink = 0; m.hidden = false; m.fireT = rr(0.4, 0.9); }
  }
  return true;
}

// Filaire : saut de glitch sur le côté, intouchable le temps du saut.
function _glitch(m, dt, fx, fz) {
  if (m.blink > 0) {
    if ((m.blink -= dt) <= 0) {
      burst(m.pos, m.col, 12, 8);
      const side = Math.random() < 0.5 ? -1 : 1, j = rr(4, 7);
      const nx = m.pos.x - fz * side * j, nz = m.pos.z + fx * side * j;
      if (G.H(nx, nz) > DEEP) { m.pos.x = nx; m.pos.z = nz; }
      burst(m.pos, m.col, 12, 8);
      m.hidden = false; m.glT = rr(...GLITCH_EVERY);
      playTone(1800, { dur: 0.08, vol: 0.05, type: 'square', to: 300 });
      // Le gros filaire du grand large réapparaît dans une onde à sauter (K.ring : sa portée).
      if (m.K.ring && _phase === 'play') {
        _ring(m.pos.x, m.pos.z, m.col, RING_SPEED, m.K.ring);
        sayOnce('glitchTip');
      }
    }
    return true;
  }
  if ((m.glT -= dt) <= 0 && m.tele <= 0 && m.shots <= 0) { m.blink = GLITCH_T; m.hidden = true; return true; }
  return false;
}

// Glyptodonte : marche (touchable) → se roule en boule → dévale vers le joueur → se déroule.
// Intouchable tant qu'il est roulé (armor). Renvoie true tant qu'il n'est pas en marche.
function _roll(m, dt, p, d) {
  m.rollT -= dt;
  if (m.rollS === 'walk') {
    if (m.rollT <= 0 && _phase === 'play' && d < 30) {
      m.rollS = 'curl'; m.rollT = ROLL_CURL; m.armor = true;
      playTone(300, { dur: 0.4, vol: 0.1, type: 'triangle', to: 120 });
    }
    return false;
  }
  if (m.rollS === 'curl') {
    m.spin = (1 - m.rollT / ROLL_CURL) * 0.6;
    if (m.rollT <= 0) {
      m.rollS = 'roll'; m.rollT = ROLL_T;
      const tx = p.x + G.vel.x * 0.5 - m.pos.x, tz = p.z + G.vel.z * 0.5 - m.pos.z, l = Math.hypot(tx, tz) || 1;
      m.rx = tx / l; m.rz = tz / l;
      playNoise(260, { dur: ROLL_T, vol: 0.08, q: 0.8, to: 180 });
    }
    return true;
  }
  if (m.rollS === 'roll') {
    const nx = m.pos.x + m.rx * ROLL_SPEED * dt, nz = m.pos.z + m.rz * ROLL_SPEED * dt;
    // Un trou ne l'arrête pas : il y tombe (_updateMercs).
    const blocked = (G.H(nx, nz) <= DEEP && !G.hole?.(nx, nz)) || Math.hypot(nx, nz) > G.bound || G.rocks.some(r => Math.hypot(nx - r.x, nz - r.z) < r.r + 0.8);
    if (blocked || m.rollT <= 0) { m.rollS = 'uncurl'; m.rollT = ROLL_CURL; if (blocked) sfxCrash(d); return true; }
    m.pos.x = nx; m.pos.z = nz;
    m.yaw = Math.atan2(m.rx, m.rz);
    m.spin += ROLL_SPEED * dt / 0.85;
    if ((m.crackT -= dt) <= 0) { m.crackT = 0.3; G.impact?.(m.pos.x, m.pos.z, 1); }
    return true;
  }
  m.spin += (Math.round(m.spin / (Math.PI * 2)) * Math.PI * 2 - m.spin) * Math.min(1, dt * 8);
  if (m.rollT <= 0) { m.rollS = 'walk'; m.rollT = rr(...ROLL_WALK); m.armor = false; m.spin = 0; }
  return true;
}

// Rhinocéros en pleine charge, en ligne droite ; un rocher l'assomme (dégâts ×2 le temps qu'il reprenne ses esprits).
function _ram(m, dt, p, d) {
  if (m.stun > 0) {
    if ((m.stun -= dt) <= 0) m.weak = 1;
    return true;
  }
  if (m.ram <= 0) return false;
  m.ram -= dt;
  const nx = m.pos.x + m.rx * RAM_SPEED * dt, nz = m.pos.z + m.rz * RAM_SPEED * dt;
  const rock = G.rocks.find(r => Math.hypot(nx - r.x, nz - r.z) < r.r + 0.9 * m.K.scale);
  if (rock) {
    m.ram = 0; m.stun = STUN_T; m.weak = 2;
    burst(_v.set(m.pos.x, m.pos.y + 0.8, m.pos.z), SNOW_COL, 30, 10);
    sfxCrash(d); addCameraShake(d < 15 ? 0.3 : 0.1);
    flashJudge(_TM.stunned ?? '', '#FFE14D');
    return true;
  }
  if ((G.H(nx, nz) <= DEEP && !G.hole?.(nx, nz)) || Math.hypot(nx, nz) > G.bound) { m.ram = 0; return true; }
  m.pos.x = nx; m.pos.z = nz;
  if ((m.crackT -= dt) <= 0) { m.crackT = 0.3; G.impact?.(m.pos.x, m.pos.z, 1); }
  return true;
}

// Peut-il lancer son attaque maintenant ? (une seule bête de la meute à la fois, le smilodon de dos seulement)
function _canAttack(m, d, p) {
  const K = m.K;
  if (m.flee) return false;
  if (K.ability === 'pack') return d < PACK_LEAP && !m.pack?.busy;
  if (K.ability === 'stalk') return d < STALK_LEAP && (_fwd.x * (m.pos.x - p.x) + _fwd.z * (m.pos.z - p.z)) / d < STALK_BEHIND;
  return d < FIRE_RANGE;
}

// Coupe tout ce qu'il était en train de faire (gel, allié) : télégraphe, rafale, charge, bond, boule.
function _calm(m) {
  if (m.pack && (m.tele > 0 || m.pounce)) m.pack.busy = false;
  m.tele = 0; m.shots = 0; m.ram = 0; m.jump = 0; m.pounce = false;
  if (m.rollS && m.rollS !== 'walk') { m.rollS = 'walk'; m.armor = false; m.spin = 0; m.rollT = rr(...ROLL_WALK); }
  _freeLane(m);
}

// Allié 10 s : il reste à 4-5 u du joueur et tire sur l'ennemi le plus proche toutes les 1,2 s.
function _allyTick(m, dt, p, fly) {
  if (!m._allied) { m._allied = true; _calm(m); m.hidden = false; m.fireT = 0.6; }
  if ((m.ally -= dt) <= 0) {
    m.ally = 0; m._allied = false; m.fireT = rr(1, 2);
    burst(m.pos, m.col, 10, 8);
    return;
  }
  const a = m.phase + _t * 0.6, tx = p.x + Math.sin(a) * 4.5, tz = p.z + Math.cos(a) * 4.5;
  const dx = tx - m.pos.x, dz = tz - m.pos.z, d = Math.hypot(dx, dz);
  m.stride += ((d > 0.8 ? 1 : 0) - m.stride) * Math.min(1, dt * 8);
  if (d > 0.8) {
    const sp = Math.min(d * 2, m.spd * 1.8 + 2) * dt;
    const nx = m.pos.x + dx / d * sp, nz = m.pos.z + dz / d * sp;
    if (fly || (G.H(nx, nz) > DEEP && Math.hypot(nx, nz) < G.bound)) { m.pos.x = nx; m.pos.z = nz; }
  }
  m.walk += dt * (m.spd || 2) * 2.4 * m.stride;
  let best = null, bd = 28;
  for (const t of _targets) {
    if (t === m || !t.alive || t.immune || t.kind === 'bolt' || t.kind === 'item' || t.kind === 'crack') continue;
    const dd = t.pos.distanceTo(m.pos);
    if (dd < bd) { bd = dd; best = t; }
  }
  m.yaw = best ? Math.atan2(best.pos.x - m.pos.x, best.pos.z - m.pos.z) : Math.atan2(dx, dz);
  if (best && (m.fireT -= dt) <= 0) { m.fireT = 1.2; fireMissiles([best], 1); burst(m.pos, 0x7CFF8A, 5, 6); }
  m.pos.y = fly ? Math.max(G.H(m.pos.x, m.pos.z), G.waterY) + m.alt : Math.max(G.H(m.pos.x, m.pos.z), DEEP) + m.torso;
}

function _updateMercs(dt, p) {
  const jelly = ownedItems().includes('jelly');   // Méduse : un ennemi verrouillé avance moitié moins vite
  const grounded = p.y - G.H(p.x, p.z) < GROUNDED;
  const airborne = p.y - G.H(p.x, p.z) > AIRBORNE;
  // Regard du joueur à plat : le smilodon cherche son dos.
  camera.getWorldDirection(_fwd); _fwd.y = 0; _fwd.normalize();
  for (const m of _mercs) {
    if (!m.alive) continue;   // en train de mourir (voir DIE_T) : il ne fait plus rien
    const K = m.K;
    m.flash = Math.max(0, m.flash - dt);
    const ground = Math.max(G.H(m.pos.x, m.pos.z), DEEP);
    const fly = K.ability === 'fly';
    if (m.spawn > 0) {
      m.spawn -= dt;
      m.pos.y = fly ? (m.y0 ?? Math.max(ground, G.waterY) + m.alt) : ground + m.torso;
      continue;
    }
    // Gelé (Givre) ou retenu (trou noir, Ressort) : il ne fait plus rien, ni tir ni contact.
    if (m.frozen > 0 || m.hold > 0) {
      m.frozen = Math.max(0, (m.frozen ?? 0) - dt); m.hold = Math.max(0, (m.hold ?? 0) - dt);
      _calm(m);
      m.stride *= 0.8;
      if (!fly) m.pos.y = Math.max(G.H(m.pos.x, m.pos.z), DEEP) + m.torso;
      continue;
    }
    // Passé de ton côté (Collier de fleurs) : il te suit et tire sur les autres.
    if (m.ally > 0) { _allyTick(m, dt, p, fly); continue; }
    // Englouti par un trou dans la glace : il s'enfonce, puis compte comme abattu (×3).
    if (m.engulf > 0) {
      m.sink = Math.min(1, m.sink + dt / ENGULF_T);
      if ((m.engulf -= dt) <= 0) { m.hidden = false; killTarget(m, ENGULF_MUL); flashJudge(_TM.engulfed ?? '', '#9FE8FF'); }
      continue;
    }
    if (!fly && m.jump <= 0 && G.hole?.(m.pos.x, m.pos.z)) {
      // Avant la remise à zéro de tele : englouti pendant son télégraphe, il gardait la meute occupée.
      if (m.pack && (m.tele > 0 || m.pounce)) m.pack.busy = false;
      m.engulf = ENGULF_T; m.hidden = true; m.ram = 0; m.tele = 0; m.shots = 0;
      _freeLane(m);
      burst(_v.set(m.pos.x, 0.3, m.pos.z), 0xBFE4F0, 26, 9);
      sfxSplash(m.pos.distanceTo(p));
      continue;
    }
    const dx = p.x - m.pos.x, dz = p.z - m.pos.z, d = Math.hypot(dx, dz) || 0.001;
    const fx = dx / d, fz = dz / d;
    m.yaw = Math.atan2(fx, fz);

    // Capacités qui occupent l'ennemi (sous le sable, en plein glitch, en plein saut, roulé en boule, en pleine charge).
    let busy = false;
    if (K.ability === 'burrow') busy = _burrow(m, dt, p);
    if (K.ability === 'glitch') busy = _glitch(m, dt, fx, fz);
    if (K.ability === 'roll')   busy = _roll(m, dt, p, d);
    if (K.ability === 'ram')    busy = _ram(m, dt, p, d);
    if (busy && K.ability !== 'roll') m.yaw = m.ram > 0 ? Math.atan2(m.rx, m.rz) : m.yaw;
    // Meute décimée : le dernier loup s'enfuit vers la crête et disparaît (il ne compte pas comme abattu).
    if (m.pack && !m.flee && m.pack.size >= PACK_FLEE && m.pack.n === 1 && m.jump <= 0) { m.flee = true; m.tele = 0; }
    if (m.flee && Math.hypot(m.pos.x, m.pos.z) > G.bound - 1.5) { m.alive = false; burst(m.pos, SNOW_COL, 16, 8); continue; }
    if (m.jump > 0) {
      busy = true;
      m.jump -= dt;
      const nx = m.pos.x + m.jx * dt, nz = m.pos.z + m.jz * dt;
      if (G.H(nx, nz) > DEEP || G.hole?.(nx, nz)) { m.pos.x = nx; m.pos.z = nz; }   // un bond peut retomber dans un trou
      if (m.jump <= 0) _landing(m, p);
    }

    // Tir : il s'arrête, sa lumière clignote, puis la rafale part (le mou, lui, bondit).
    let moving = !busy && m.tele <= 0 && m.shots <= 0 && K.speed > 0;
    if (!busy) {
      if (m.shots > 0) {
        if ((m.shotT -= dt) <= 0) { _mercFire(m, p); m.shots--; m.shotT = 0.22; }
      } else if (m.tele > 0) {
        // Rhinocéros : le couloir suit le joueur, puis se fige avant la charge.
        if (K.ability === 'ram' && m.tele > 0.4) m.laneYaw = Math.atan2(fx, fz);
        if ((m.tele -= dt) <= 0) {
          // Condamné pendant son télégraphe (un contre) : son attaque n'a pas lieu, bond et charge compris.
          if (m.doomed) {
            if (K.ability === 'pack' && m.pack) m.pack.busy = false;
            _freeLane(m);
          } else if (K.ability === 'hop' || K.ability === 'stomp') {
            // L'ours se cabre sur place ; le mou bondit vers le joueur. Les deux retombent sur une onde.
            m.jump = JUMP_T;
            const reach = K.ability === 'stomp' ? 0 : Math.min(d - 1, 6) / JUMP_T;
            m.jx = fx * reach; m.jz = fz * reach;
          } else if (K.ability === 'pack' || K.ability === 'stalk') {
            // Bond vers là où sera le joueur, un peu au-delà : on l'esquive en s'écartant.
            const tx = p.x + G.vel.x * POUNCE_T - m.pos.x, tz = p.z + G.vel.z * POUNCE_T - m.pos.z, l = Math.hypot(tx, tz) || 1;
            m.jump = POUNCE_T; m.pounce = true;
            m.jx = tx / l * (l + POUNCE_OVER) / POUNCE_T; m.jz = tz / l * (l + POUNCE_OVER) / POUNCE_T;
            sfxPounce(d);
          } else if (K.ability === 'ram') {
            m.ram = RAM_T; m.rx = Math.sin(m.laneYaw); m.rz = Math.cos(m.laneYaw);
            _freeLane(m);
            sfxSnort(d);
          } else { m.shots = K.burst; m.shotT = 0; }
        }
      } else if (_phase === 'play' && (m.fireT -= dt) <= 0) {
        m.fireT = rr(...K.fire) / m.fireDiv;
        if (_canAttack(m, d, p)) {
          m.tele = K.tele ?? TELEGRAPH;
          if (K.ability === 'pack' && m.pack) m.pack.busy = true;
          if (K.ability === 'stalk') sfxGrowl(d);
          if (K.ability === 'stomp') sfxRoar(d);
          if (K.ability === 'ram') { m.laneYaw = Math.atan2(fx, fz); if (m.lane < 0 && _free.lane.length) m.lane = _free.lane.pop(); sfxSnort(d); }
          // Technicien éclair : trois lignes en éventail partent de lui vers le joueur (comme l'antenne du
          // Cœur, retour du 03/11) ; la foudre tombe à la fin du télégraphe.
          if (K.ability === 'zap') {
            const a0 = Math.atan2(fx, fz);
            for (const da of [-0.4, 0, 0.4]) zap(m.pos.x + Math.sin(a0 + da) * 0.8, m.pos.z + Math.cos(a0 + da) * 0.8, a0 + da, Math.min(32, d + 8), m.tele, da !== 0);
          }
        } else if (K.ability === 'stalk' || K.ability === 'pack') m.fireT = 0.4;   // il réessaie vite
      }
    }

    if (moving) {
      const toward = m.flee ? -1 : d > K.range[1] ? 1 : d < K.range[0] ? -1 : 0;
      const side = m.flee ? 0 : K.ability === 'zigzag' ? Math.sin(_t * 2.2 + m.phase)
        : K.ability === 'hop' || K.ability === 'charge' ? 0 : K.ability === 'pack' ? m.orbit * 1.4 : fly ? m.orbit : m.orbit * 0.7;
      let vx = fx * toward - fz * side, vz = fz * toward + fx * side;
      // Smilodon : il vise un point dans le dos du joueur (et s'écarte s'il est trop près).
      if (K.ability === 'stalk' && !m.flee) {
        vx = p.x - _fwd.x * STALK_R - m.pos.x; vz = p.z - _fwd.z * STALK_R - m.pos.z;
        if (d < K.range[0]) { vx -= fx * 6; vz -= fz * 6; }
        if (Math.hypot(vx, vz) < 1.5) { vx = 0; vz = 0; }
      }
      const vl = Math.hypot(vx, vz);
      if (vl > 0.05) {
        vx /= vl; vz /= vl;
        if (K.ability === 'stalk') m.yaw = Math.atan2(vx, vz);
        // Sur la glace : plus lent, et la vitesse ne suit la direction voulue qu'avec retard (il glisse).
        const ice = !fly && G.surface?.(m.pos.x, m.pos.z) === 'ice';
        const sp = m.spd * (m.flee ? 1.3 : 1) * (ice ? ICE_SLOW : 1) * (jelly && (m.inbound > 0 || isLocked(m)) ? JELLY_SLOW : 1);
        const k = ice ? Math.min(1, dt * ICE_GRIP) : 1;
        m.svx += (vx * sp - m.svx) * k; m.svz += (vz * sp - m.svz) * k;
        if (ice && !_lakeSaid && _TM.lakeTip) { _lakeSaid = true; _say(_TM.lakeTip, 4.5); }
        const nx = m.pos.x + m.svx * dt, nz = m.pos.z + m.svz * dt;
        // Au sol : ni trop profond, ni au-delà du terrain (mur de l'arène), et on contourne les blocs.
        if (fly || (G.H(nx, nz) > DEEP && Math.hypot(nx, nz) < G.bound)) {
          ({ x: m.pos.x, z: m.pos.z } = fly ? { x: nx, z: nz } : resolvePosition(nx, nz, 0.5 * K.scale, 0));
        } else m.orbit = -m.orbit;
      } else moving = false;
    }
    m.stride += ((moving ? 1 : 0) - m.stride) * Math.min(1, dt * 8);
    m.walk += dt * (K.speed || 2) * 2.4 * m.stride;
    if (!fly && G.drift) { const d = G.drift(m.pos.x, m.pos.z, dt); m.pos.x += d.x; m.pos.z += d.z; }
    if (fly) {
      // Les volants survolent aussi la mer ; ils rejoignent leur altitude en douceur.
      const ty = Math.max(G.H(m.pos.x, m.pos.z), G.waterY) + m.alt + Math.sin(_t * 2 + m.phase) * 0.5;
      m.pos.y += (ty - m.pos.y) * Math.min(1, dt * 2);
    } else m.pos.y = Math.max(G.H(m.pos.x, m.pos.z), DEEP) + m.torso;

    // Une boule ou une charge se saute.
    const leapt = airborne && (m.rollS === 'roll' || m.ram > 0);
    // Condamné (combat.js : la salve lâchée l'abattra) : plus de contact qui blesse.
    if (_phase === 'play' && _inv <= 0 && !m.hidden && !m.doomed && !fly && m.jump <= 0 && !leapt && d < CONTACT_R + 0.4 * K.scale) _hurt();
  }
  // Séparation : un groupe serré se verrouillerait d'un coup et se lit mal.
  for (let i = 0; i < _mercs.length; i++) {
    const a = _mercs[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < _mercs.length; j++) {
      const b = _mercs[j];
      if (!b.alive || (a.hold > 0 && b.hold > 0)) continue;   // deux retenus (trou noir) : il les tasse, on laisse faire
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz), min = SEP * (a.K.scale * a.size + b.K.scale * b.size);
      if (d >= min || d === 0) continue;
      const push = (min - d) / d * 0.5;
      a.pos.x -= dx * push; a.pos.z -= dz * push;
      b.pos.x += dx * push; b.pos.z += dz * push;
    }
  }
  // Intouchables : sous le sable, en plein glitch, roulés en boule, ou sous le bouclier d'un droïde bleu.
  let aura = 0;
  for (const m of _mercs) m.immune = m.hidden || m.armor;
  for (const s of _mercs) {
    if (s.K.ability !== 'shield' || s.spawn > 0 || !s.alive) continue;
    for (const m of _mercs) if (m !== s && m.pos.distanceTo(s.pos) < SHIELD_R) m.immune = true;
    if (aura < AURA_N) drawAura(aura++, s.pos, SHIELD_R, _t);
  }
  for (; aura < AURA_N; aura++) hideAura(aura);
  for (const m of _mercs) if ((m.K.ability === 'heal' || m.K.ability === 'grow') && m.alive && m.spawn <= 0) _support(m, dt);

  // Ondes au sol : elles s'élargissent ; on les franchit en sautant.
  for (let i = 0; i < RING_N; i++) {
    const r = _rings[i];
    if (!r?.alive) { hideRing(i); continue; }
    r.r += r.speed * dt;
    if (r.r > r.max) { r.alive = false; hideRing(i); continue; }
    const dist = Math.hypot(p.x - r.x, p.z - r.z);
    // Bande touchée = la largeur dessinée de l'anneau (10 % du rayon), au moins RING_BAND.
    const band = Math.max(RING_BAND, r.r * 0.05);
    if (!r.safe && !r.hit && _phase === 'play' && grounded && Math.abs(dist - r.r * 0.95) < band) { r.hit = true; G.hurt(); }
    drawRing(i, r.x, r.y ?? G.H(r.x, r.z) + 0.15, r.z, r.r, r.col);
  }
}

// Onde au sol qui s'élargit depuis (x, z) ; à franchir en sautant. Aussi lancée par le totem géant.
// y : hauteur où la dessiner, si son centre est sous l'eau (la décharge d'une méduse) ; sinon le sol au centre.
// safe : une onde qui ne blesse pas (le soin du soigneur).
function _ring(x, z, col, speed = RING_SPEED, max = RING_MAX, y = null, safe = false) {
  let i = 0;
  while (i < RING_N && _rings[i]?.alive) i++;
  if (i >= RING_N) return;
  _rings[i] = { alive: true, x, z, y, r: 0.5, hit: false, col, speed, max, safe };
}

// Soigneur et grossisseur : un compte à rebours, le clignotement (cast), puis l'effet.
function _support(m, dt) {
  if (m.frozen > 0 || m.hold > 0 || (m.K.ability === 'grow' && m.grow >= GROW_MAX)) return;
  if (m.cast > 0) {
    if ((m.cast -= dt) > 0) return;
    m.cast = 0;
    if (m.K.ability === 'heal') _healPulse(m); else _growUp(m);
  } else if ((m.castT -= dt) <= 0) {
    m.cast = CAST_T;
    m.castT = m.K.ability === 'heal' ? rr(...HEAL_EVERY) : GROW_EVERY;
  }
}
function _healPulse(m) {
  if (_phase !== 'play') return;
  _ring(m.pos.x, m.pos.z, HEAL_COL, HEAL_R * 2, HEAL_R, null, true);
  playTone(660, { dur: 0.35, vol: 0.08, type: 'triangle', to: 1320 });
  let n = 0;
  for (const o of _mercs) {
    if (o === m || !o.alive || o.spawn > 0 || o.hull >= o.hullMax || o.pos.distanceTo(m.pos) > HEAL_R) continue;
    o.hull = Math.min(o.hullMax, o.hull + (m.K.heal ?? HEAL_N)); o.hullSeen = o.hull;
    burst(o.pos, HEAL_COL, 10, 6);
    n++;
  }
  if (n) sayOnce('healTip', 4);
}
function _growUp(m) {
  m.grow++; m.size = 1 + GROW_SIZE * m.grow;
  m.hull += m.K.growHp ?? 1; m.hullMax += m.K.growHp ?? 1; m.value += m.K.value;
  m.torso = TORSO_Y[m.look] * m.K.scale * m.size;
  m.flash = 0.15;
  burst(m.pos, m.col, 14, 7);
  playTone(150 - 15 * m.grow, { dur: 0.3, vol: 0.14, type: 'sawtooth', to: 70, cutoff: 600 });
  sayOnce('growTip', 4);
}

// Marée haute (missions.js : tide) : un rouleau monte de la mer de temps en temps, de la vague tide.from
// au boss compris, seulement pendant qu'une vague est ouverte.
function _updateTideClock(dt, p) {
  const T = _M.tide;
  if (!T || _phase !== 'play' || !_waveOpen || _wave < T.from || (_tideT -= dt) > 0) return;
  _tideT = rr(...T.every);
  const s = seaSpot(p, 22, 34, 1);
  if (!s) return;
  spawnTide(s.x, s.z, p);
  sayOnce('tideTip');
}

function _freeLane(m) { if (m.lane >= 0) { hideLane(m.lane); _free.lane.push(m.lane); m.lane = -1; } }

// Le mou ou l'ours retombe : une onde part de son point d'impact (et la glace du lac se fend).
// Un loup ou un smilodon retombe de son bond : le contact fait le reste (_updateMercs).
function _landing(m, p) {
  if (m.pounce) { m.pounce = false; if (m.pack) m.pack.busy = false; return; }
  _ring(m.pos.x, m.pos.z, m.col, RING_SPEED, m.K.ring ?? RING_MAX);
  G.impact?.(m.pos.x, m.pos.z, 1);
  playTone(70, { dur: 0.35, vol: 0.2, type: 'sine', to: 40 });
  if (m.pos.distanceTo(p) < 12) addCameraShake(0.25);
}

function _mercFire(m, p) {
  if (_phase !== 'play' || m.doomed) return;
  const s = m.K.scale;
  if (m.K.ability === 'lob') {
    _muzzle.set(m.pos.x + Math.sin(m.yaw) * 0.9 * s, m.pos.y + 0.2 * s, m.pos.z + Math.cos(m.yaw) * 0.9 * s);
    lob(_muzzle, p, m.K.element);
    return;
  }
  if (m.K.ability === 'mortar') {
    burst(_v.set(m.pos.x, m.pos.y + 0.8 * s, m.pos.z), m.col, 10, 10);
    lobShell(p, m.col);
    playTone(160, { dur: 0.25, vol: 0.1, type: 'square', to: 300 });
    return;
  }
  _muzzle.set(m.pos.x + Math.sin(m.yaw) * 1.0 * s, m.pos.y + 0.15 * s, m.pos.z + Math.cos(m.yaw) * 1.0 * s);
  fireBolt(_muzzle, p, _vel, m.col, null, !!m.K.mark, m.K.bolt);
  if (m.look === 'tikiHead') sfxWhistle(m.pos.distanceTo(p));
  else if (m.look === 'tiki') sfxWoodShot(m.pos.distanceTo(p));
}

function _setEvo(stage) {
  _evo = stage;
  setEvolution(stage);
  setReticleTint(EVO_TINTS[stage]);
  setOrbTint(EVO_TINTS[stage]);
}

// Touche : croix sur la cible et un bruit d'impact sous la note de la salve, sec
// sur une touche, plus gros quand la cible tombe — la note seule est la même dans
// les deux cas (retour du 23/10).
function _onImpact(tgt, killed, salvoEnd) {
  const big = killed && tgt.kind !== 'bolt';
  if (big) {
    const heavy = tgt.K ? _heavy(tgt.K) : tgt.kind === 'sub';
    _stopT = Math.max(_stopT, tgt.kind === 'boss' ? STOP_BOSS : salvoEnd ? STOP_SALVO : heavy ? STOP_HEAVY : 0);
  }
  hitMarker(tgt.pos, camera, big);
  if (_opt('dmg') && tgt.hullMax) {
    const left = Math.max(0, tgt.hull), d = (tgt.hullSeen ?? tgt.hullMax) - left;
    tgt.hullSeen = left;
    if (d > 0) popScore(tgt.pos, camera, `${Math.round(d * _hpK())}`, killed ? '#FF3D5E' : '#FFFFFF');
  }
  addCameraShake(big ? 0.12 : 0.05);
  if (big) {
    playNoise(700, { dur: 0.2, vol: 0.2, to: 150, q: 1.5 });
    playTone(110, { dur: 0.2, vol: 0.25, type: 'sine', to: 40 });
  } else playNoise(2600, { dur: 0.05, vol: 0.14, q: 3 });
}

// ── JOUEUR TOUCHÉ ────────────────────────────────────────────────────────────
function _hurt() {
  _inv = INVULN; _hits++;
  onPlayerHit();   // Hérisson : un cœur perdu lance douze missiles
  // Un cœur bleu (bouclier) part avant un cœur rouge.
  if (absorbShield()) {
    flashJudge('BOUCLIER', '#88DDFF');
    playSfx('run-shield', 1.5);
    playTone(1400, { dur: 0.25, vol: 0.1, type: 'triangle', to: 500 });
    _flash('rgba(70,160,255,.55)');
    return;
  }
  const p = getPlayer().position;
  _hp--;
  if (_evo > 0) _setEvo(_evo - 1);
  _evoK = G.killed;
  G.react('boo');
  combatPlayerHit(p);
  addCameraShake(0.9);
  playSfx('run-hit', 1.5);
  playTone(90, { dur: 0.35, vol: 0.35, type: 'sine', to: 30 });
  audioManager.setMuffle(0.7, 0.04);
  setTimeout(() => audioManager.setMuffle(0, 0.5), MUFFLE_T * 1000);
  _stopT = HITSTOP;
  orbHurt();
  joltZone('tl');
  _flash('rgba(255,20,60,.75)', true);
  // Les ennemis au contact sont repoussés : sinon un coup en appelle un autre.
  for (const m of _mercs) {
    const dx = m.pos.x - p.x, dz = m.pos.z - p.z, d = Math.hypot(dx, dz);
    if (d < 5) { m.pos.x += dx / (d || 1) * (5 - d); m.pos.z += dz / (d || 1) * (5 - d); }
  }
  // Plume de phénix : la première fois à zéro, tous les cœurs reviennent.
  if (_hp <= 0 && tryRevive()) {
    _hp = _hpMax; _inv = 2;
    _flash('rgba(255,140,40,.7)');
    burst(_v.set(p.x, p.y + 1, p.z), 0xFF5A1E, 60, 18);
  }
  if (_hp <= 0) {
    _phase = 'dying'; _deadT = DEATH_T;
    setPlayerFrozen(true);
    playTone(220, { dur: 1.0, vol: 0.2, type: 'sawtooth', to: 40, cutoff: 1200 });
  }
}

// ── BOUCLE ───────────────────────────────────────────────────────────────────
export function updateIslandShooter(dt) {
  if (!_on) return;
  _pollPad(dt);
  if (_phase === 'end') return;   // bilan : manette par le registre des menus (player.js, shooter-end)
  if (_paused || dt <= 0) return;
  const p = getPlayer().position;
  _t += dt;
  // Horloge du morceau pour caler les impacts ; si l'audio s'arrête ou repart à
  // zéro, on continue sur la nôtre plutôt que de figer les missiles en vol.
  const at = audioManager.isPlaying() ? audioManager.getCurrentTime() : -1;
  _now = at >= _now ? at : _now + dt;
  _vel.subVectors(p, _lastPos).divideScalar(dt);
  _lastPos.copy(p);
  G.t = _t; G.phase = _phase;

  if (_phase === 'dying') {
    if ((_deadT -= dt) <= 0) { _finish(_won ? 'won' : 'lost'); return; }
  } else {
    _inv = Math.max(0, _inv - dt);
    _updateWaves(dt, p);
  }
  const sim = _stopT > 0 ? dt * 0.05 : dt;   // hitstop
  _stopT = Math.max(0, _stopT - dt);
  // Sablier : tout ce qui n'est pas la sonde ralentit (ennemis, boss, dangers, tirs ennemis).
  const foe = sim * foeTimeK();
  _updateBoats(foe, p);
  _updateMercs(foe, p);
  if (_useAir) updateAir(foe, p);
  if (_useSea) updateSea(foe, p);
  if (_useHaz) updateHazards(foe, p);
  if (_useTide) { _updateTideClock(foe, p); updateTide(foe, p); }
  if (_boss?.alive) _boss.update(foe, p);
  _updateItems(dt);
  updateWaveFx(dt);

  let yaw;
  if (_top) {
    if (_aimMouse) { _reticle.x = _mouseNdc.x; _reticle.y = _mouseNdc.y; }
    _ray.setFromCamera(_reticle, camera);
    yaw = 0;
    if (_ray.ray.intersectPlane(_plane, _aim)) {
      yaw = Math.atan2(_aim.x - p.x, _aim.z - p.z);
    }
  } else {
    camera.getWorldDirection(_fwd);
    yaw = Math.atan2(_fwd.x, _fwd.z);
  }
  const ph   = (_now - cueManager.getBeatOrigin()) * cueManager.getBPM() / 60;
  const beat = cueManager.isBeatCalibrated() ? Math.pow(1 - (ph - Math.floor(ph)), 3) : 0;
  G.beat = beat;   // les fioles battent la mesure
  // Bout du trait de la Visée laser : loin dans l'axe de visée (au sol vu de haut, droit devant sinon),
  // mais en deçà du plan lointain de la caméra (250 u) : au-delà, sa projection ne vaut plus rien.
  if (_top) _aimFar.set(p.x + Math.sin(yaw) * AIM_FAR, p.y + 1, p.z + Math.cos(yaw) * AIM_FAR);
  else _aimFar.copy(camera.position).addScaledVector(camera.getWorldDirection(_fwd), AIM_FAR);
  _targets.length = 0;
  // Dans le brouillard d'un souffleur, on ne verrouille pas (le souffleur lui-même, si).
  for (const m of _mercs) if (m.alive && m.spawn <= 0 && !m.hidden && !m.ally && !(_useHaz && inFog(m.pos.x, m.pos.z, m))) _targets.push(m);
  if (_phase === 'play') G.extraTargets?.(_targets);   // fêlures du lac gelé
  for (const it of _items) _targets.push(it);
  lootTargets(_targets);
  vialTargets(_targets);
  for (const b of _boats) if (b.alive) _targets.push(b);
  if (_useAir) airTargets(_targets);
  if (_useSea) seaTargets(_targets);
  if (_boss?.alive && !_boss.hidden) _targets.push(_boss);
  if (_boss?.alive) _boss.targets?.(_targets);   // plaques de givre du mamouth
  // Les tirs ennemis ne sont plus des cibles (27/10) : on les esquive, le Renvoi les rend au frôlement.
  // Boussole : le réticule qui verrouille glisse vers l'ennemi le plus proche (_reticle reste celui qu'on vise).
  const shot = updateCombat(sim, { now: _now, camera, origin: p, yaw, targets: _targets, beat, reticle: aimAssist(_reticle, dt), muzzle: orbMuzzle(), aim: _aimFar, foeK: foeTimeK() });
  if (_phase === 'play') {
    if (shot === 'hit' && _inv <= 0) _hurt();
    else if (shot === 'hit' && _bellT > 0) _bellHit();
    else if (shot === 'near') addCameraShake(0.15);
  }

  updateItems(dt, p, _targets);
  // Frénésie : le réticule passe au rouge le temps qu'elle dure.
  if (isFrenzy() !== _frenzyShown) {
    _frenzyShown = isFrenzy();
    setReticleTint(_frenzyShown ? '#FF3355' : EVO_TINTS[_evo]);
  }
  // Sève : un cœur tous les n abattus.
  if (ownedItems().includes('sap') && G.killed - _regenK >= ITEMS.sap.regen) {
    _regenK = G.killed;
    if (_hp < _hpMax) { _hp++; flashJudge('+♥', '#6FCF5A'); }
  } else if (!ownedItems().includes('sap')) _regenK = G.killed;
  if (_phase === 'play' && _evo < EVO_MAX && G.killed - _evoK >= EVO_KILLS) {
    _evoK = G.killed;
    _setEvo(_evo + 1);
    flashJudge(T.evolution(_evo + 1), EVO_TINTS[_evo]);
    [0, 4, 7, 12, 16].forEach((k, i) => setTimeout(() => playTone(523 * Math.pow(2, k / 12), { dur: 0.3, vol: 0.09, type: 'triangle' }), i * 70));
  }

  // Les morts (abattus pendant updateCombat, ou enfuis) rendent leur emplacement — les abattus
  // après leur animation de mort, les enfuis tout de suite.
  for (let i = _mercs.length - 1; i >= 0; i--) {
    const m = _mercs[i];
    if (m.alive) continue;
    if (!m.flee) {
      m.die ??= DIE_T;
      if ((m.die -= dt) > 0) continue;
      burst(m.pos, m.col, 18, 10);
    }
    _freeLane(m);
    hideMerc(m.look, m.slot); _free.merc[m.look].push(m.slot); _mercs.splice(i, 1);
  }
  // Boss abattu : la zone est libérée, tout ce qui reste saute avec lui (sans compter comme abattu).
  if (_boss && !_boss.alive && !_won) {
    _won = true;
    _wavesCleared++;
    G.react('roar');
    _updateStems();
    playWaveFx({ label: T.analyzation, from: (_total - 1) / _total, to: 1, origin: p, kicker: _TM.bossHud, big: T.endWin, col: '#FFE14D' });
    for (const m of _mercs) { burst(m.pos, m.col, 24, 14); _freeLane(m); hideMerc(m.look, m.slot); _free.merc[m.look].push(m.slot); }
    _mercs.length = 0; _queue.length = 0; _pending = 0;
    for (const b of _boats) if (b.state === 'in') { b.squad = []; b.state = 'out'; b.alive = false; }
    if (_useAir) clearAir();
    if (_useSea) clearSea();
    if (_useHaz) clearHazards();
    if (_useTide) clearTide();
    if (_phase === 'play') { _phase = 'dying'; _deadT = 2.5; }
  }

  for (const m of _mercs) {
    const K = m.K, s = m.spawn > 0 ? 1 - m.spawn / SPAWN_IN : 1;
    const blink = m.blink > 0 && Math.floor(m.blink * 30) % 2 === 0;
    const jumpU = m.jump > 0 ? 1 - m.jump / (m.pounce ? POUNCE_T : JUMP_T) : -1;
    const stomp = K.ability === 'stomp', rolled = K.ability === 'roll' && m.rollS !== 'walk';
    // L'ours se cabre (bascule vers l'arrière) au lieu de sauter ; le rhinocéros sonné tangue.
    const pitch = rolled ? m.spin : stomp && jumpU >= 0 ? -Math.sin(jumpU * Math.PI) * 0.75
      : stomp && m.tele > 0 ? -(1 - m.tele / (K.tele ?? TELEGRAPH)) * 0.3 : m.stun > 0 ? Math.sin(_t * 9) * 0.06 : 0;
    const hot = (m.tele > 0 && Math.floor(m.tele * 14) % 2 === 0) || (m.rollS === 'curl' && Math.floor(m.rollT * 14) % 2 === 0)
      || (m.cast > 0 && Math.floor(m.cast * 14) % 2 === 0);
    // Mort : il enfle (35 % du temps), puis rétrécit jusqu'à disparaître ; les gros basculent en plus.
    const dieU = m.alive ? -1 : 1 - Math.max(0, m.die ?? DIE_T) / DIE_T;
    const dieS = dieU < 0 ? 1 : dieU < 0.35 ? 1 + dieU / 0.35 * 0.25 : 1.25 * (1 - (dieU - 0.35) / 0.65);
    const fall = dieU >= 0 && _heavy(K) ? -dieU * 1.1 : 0;
    drawMerc({ look: m.look, slot: m.slot, x: m.pos.x, y: m.pos.y - m.torso - m.sink * 3 * K.scale, z: m.pos.z, yaw: m.yaw,
      // Touché : il enfle un instant (flash).
      scale: K.scale * m.size * (m.champ ? 1.15 : 1) * Math.max(0.0001, blink ? 0.0001 : s * dieS * (1 + m.flash * 2.5)),
      walk: m.walk, stride: dieU >= 0 || jumpU >= 0 || K.ability === 'fly' ? 0 : m.stride,
      flash: m.flash > 0 || dieU >= 0, tint: m.frozen > 0 ? 0xA9DCFF : m.tint,
      markCol: m.ally > 0 ? 0x7CFF8A : m.frozen > 0 ? 0xFFFFFF : m.weak > 1 && Math.floor(_t * 8) % 2 === 0 ? 0xFFE14D : m.immune && !m.hidden ? 0x66CCFF : m.champ ? CHAMP_COL : m.col,
      markHot: hot || dieU >= 0, pitch: pitch + fall, noLegs: rolled,
      lift: rolled ? 0.25 * K.scale : jumpU >= 0 && !stomp ? Math.sin(jumpU * Math.PI) * (m.pounce ? 1.3 : 2.2) * K.scale : 0,
      squash: K.ability === 'hop' && m.tele > 0 ? 1 - m.tele / TELEGRAPH : 0 });
    // Couloir de charge du rhinocéros : il clignote de plus en plus vite.
    if (m.lane >= 0 && m.tele > 0) {
      const k = 0.35 + 0.65 * (Math.floor(m.tele * (m.tele < 0.4 ? 14 : 5)) % 2);
      drawLane(m.lane, m.pos.x, G.H(m.pos.x, m.pos.z) + 0.1, m.pos.z, m.laneYaw, RAM_LEN, 2.6 * K.scale, m.col, k);
    }
  }
  flushUnits();
  _hintT -= dt;
  _sayT -= dt;
  if (_aimEl) _aimEl.style.display = !_aimReady() && _phase === 'play' && !_paused ? 'block' : 'none';
  _updateSuperGauge(dt);
  _updateStamina(dt, p);
  _updateBell(dt, p);
  _updateThreats(p);
  _drawHp();
  updateOffering(p, _t, _padSeen);
  _renderHud();
  if (!_top) _drawRadar(p);
}

// Arcs hors champ : les tirs ennemis qui vont toucher bientôt et qu'on ne voit pas, les plus pressants d'abord.
// En vue de haut, on voit déjà tout autour de soi.
const _threats = [];
function _updateThreats(p) {
  _threats.length = 0;
  if (!_top && _phase === 'play' && !_paused) {
    const py = p.y + 0.6;
    for (const b of enemyBolts) {
      if (!b.alive || b.doomed) continue;
      const v2 = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
      if (!v2) continue;
      const wx = p.x - b.pos.x, wy = py - b.pos.y, wz = p.z - b.pos.z;
      const u = (wx * b.vx + wy * b.vy + wz * b.vz) / v2;   // instant où il passe au plus près
      if (u <= 0 || u > THREAT_ETA) continue;
      if (Math.hypot(wx - b.vx * u, wy - b.vy * u, wz - b.vz * u) > THREAT_MISS) continue;
      _tc.copy(b.pos).applyMatrix4(camera.matrixWorldInverse);   // repère de la caméra : x à droite, y en haut, -z devant
      const onScreen = _tc.z < 0 && Math.abs(_tc.x / -_tc.z) < 0.9 * camera.aspect * Math.tan(camera.fov * Math.PI / 360)
        && Math.abs(_tc.y / -_tc.z) < 0.9 * Math.tan(camera.fov * Math.PI / 360);
      // Comme le radar : devant en haut, derrière en bas (un tir dans le dos s'annonce en bas de l'écran).
      if (!onScreen) _threats.push({ u, a: Math.atan2(_tc.x, -_tc.z) });
    }
    _threats.sort((a, b) => a.u - b.u);
  }
  const R = Math.min(innerWidth, innerHeight) * 0.36;
  _threatArcs.forEach((el, i) => {
    const t = _threats[i];
    el.style.display = t ? 'block' : 'none';
    if (!t) return;
    // L'arc (bord haut du cercle) tourné vers la menace et poussé vers le bord de l'écran ; plus vif quand elle approche.
    el.style.transform = `rotate(${t.a}rad) translateY(${-R}px)`;
    el.style.opacity = (0.45 + 0.55 * (1 - t.u / THREAT_ETA)).toFixed(2);
  });
}

// Surcharge (16/12) : un anneau autour du réticule (lockon.js) ; prête, un son et la touche à côté, la radio la
// première fois, puis un rappel toutes les SUPER_NUDGE s tant qu'elle attend. Une barre dans un coin passait inaperçue.
function _updateSuperGauge(dt) {
  const sup = _activeK(), ready = sup >= 1;
  setSuperGauge(sup, _css(ACTIVES[_active].col));
  if (ready && !_superWas && _phase === 'play') {
    _superIdle = 0;
    playTone(660, { dur: 0.12, vol: 0.12, type: 'triangle' });
    setTimeout(() => playTone(990, { dur: 0.25, vol: 0.12, type: 'triangle' }), 100);
    if (!G.said.has('activeReady')) { G.said.add('activeReady'); _say(T.activeReady(T.activeNames[_active], _padSeen), 4); }
  }
  if (ready && _phase === 'play' && !_paused && (_superIdle += dt) > SUPER_NUDGE) {
    _superIdle = 0;
    nudgeSuper();
    playTone(990, { dur: 0.15, vol: 0.07, type: 'triangle' });
  }
  _superWas = ready;
}

function _updateItems(dt) {
  updateLoot(dt, _t);
  for (let i = _items.length - 1; i >= 0; i--) {
    const it = _items[i];
    it.life -= dt;
    if (!it.alive || it.life <= 0) {
      if (it.alive) { it.alive = false; burst(it.pos, it.col, 8, 5); }
      hideItem(it.slot); _free.item.push(it.slot); _items.splice(i, 1);
      continue;
    }
    it.pos.y = it.baseY + Math.sin(_t * 2 + it.slot) * 0.25;
    // Clignote les 3 dernières secondes.
    drawItem(it.slot, it.pos, _t, it.life > 3 || Math.floor(it.life * 6) % 2 === 0);
  }
}

// ── HUD ──────────────────────────────────────────────────────────────────────
function _say(text, dur) { _sayText = text; _sayT = dur; }

// Cœurs du HUD : forme pleine et lisse, aplat de couleur, contour crème et ombre décalée
// façon impression rétro. Plein, vide ou bleu (bouclier). Les ♥ en texte étaient trop petits
// et sans caractère ; le pixel art essayé ensuite, trop « pixel » pour le jeu (retours du 17/10).
const HEART_D = 'M16 27C6 19 1.5 13.5 1.5 8.5 1.5 4.3 4.7 1.5 8.6 1.5c3.2 0 5.8 1.9 7.4 4.6 1.6-2.7 4.2-4.6 7.4-4.6 3.9 0 7.1 2.8 7.1 7 0 5-4.5 10.5-14.5 18.5Z';
const HEART_COL = { full: ['#F2545B', '#7A1E2E'], blue: ['#5AB4FF', '#1E4E8A'] };
const _heartCache = {};
function _heart(kind) {
  if (_heartCache[kind]) return _heartCache[kind];
  const body = kind === 'empty'
    ? `<path d="${HEART_D}" fill="rgba(255,244,230,.08)" stroke="rgba(255,244,230,.45)" stroke-width="1.6"/>`
    : `<path d="${HEART_D}" transform="translate(1.6 1.6)" fill="${HEART_COL[kind][1]}" opacity=".7"/>
       <path d="${HEART_D}" fill="${HEART_COL[kind][0]}" stroke="rgba(255,244,230,.9)" stroke-width="1.6"/>
       <ellipse cx="9" cy="8" rx="3.2" ry="2.2" fill="#fff" opacity=".35" transform="rotate(-30 9 8)"/>`;
  return (_heartCache[kind] = `<svg width="34" height="31" viewBox="0 0 34 31">${body}</svg>`);
}

const _css = c => '#' + (c ?? 0xFFFFFF).toString(16).padStart(6, '0');

// Encart de l'objet actif, sous les cœurs (comme dans Isaac) : son dessin, son nom, sa charge, la touche.
function _activeSlot() {
  const col = _css(ACTIVES[_active].col), k = _activeK();
  return `<div class="act${k >= 1 ? ' ready' : ''}" style="--c:${col}">
    <div class="act-tile">${activeIcon(_active, col)}<span class="act-key">${T.superKey(_padSeen)}</span></div>
    <div><div class="act-name">${T.activeNames[_active]}</div><div class="act-bar"><div style="width:${(k * 100).toFixed(0)}%"></div></div></div>
  </div>`;
}

function _renderHud() {
  const cs = combatStats();
  const pts = cs?.points ?? 0, blue = cs?.shield ?? 0;
  const wave = Math.max(1, Math.min(_total, _wave + 1));
  const hearts = _heart('full').repeat(Math.max(0, _hp)) + _heart('empty').repeat(Math.max(0, _hpMax - Math.max(0, _hp))) + _heart('blue').repeat(blue);
  setZone('tl', `<div style="display:flex;gap:4px">${hearts}</div>
    <div class="small" style="color:#7FB8FF;margin-top:6px">${T.shieldProgress(cs?.shieldKills ?? 0, SHIELD_EVERY)}${_evo
      ? ` · <span style="color:${EVO_TINTS[_evo]}">${T.evolution(_evo + 1)}</span>` : ''}</div>${_activeSlot()}`);
  setZone('tr', `<div class="small">${_loop > 1 ? `${T.loopLabel(_loop)} · ` : ''}${_test ? T.test.wave(_wave + 1) : T.wave(wave, _total)}</div><div class="pts">${fmtNumber(pts)}</div>
    ${(cs?.chain ?? 1) > 1 ? `<div class="small" style="color:#FFE14D">${T.chainLabel(cs.chain)}</div>` : ''}`);
  const bossCol = _boss?.immune ? '#88DDFF' : '#FF5577';
  setZone('tc', _boss?.alive ? `<div class="small" style="color:${bossCol}">${_TM.bossHud}</div>
    <div class="bar" style="color:${bossCol}"><div style="transform:scaleX(${(_boss.hull / _boss.maxHull).toFixed(3)})"></div></div>` : '');
  const say = _sayT > 0 ? _sayText : '';
  const hints = _hintT > 0 ? (_padSeen ? T.hintPad : T.hintMouse) : [];
  setZone('bc', hints.map(h => `<div class="hint">${h}</div>`).join('') + (say ? `<div class="sub">${_TM.speaker ?? '📻'} ${say}</div>` : ''));
  // Jusqu'à 6 objets : icône et nom ; au-delà (une offrande par vague), une grille d'icônes (le nom au survol).
  const owned = ownedItems();
  setZone('bl', (owned.length <= 6
    ? owned.map(id => `<div class="item" style="color:${_css(ITEMS[id].col)}">${itemIcon(ITEMS[id].icon, _css(ITEMS[id].col))}${T.items[id].name}</div>`).join('')
    : `<div style="display:flex;flex-wrap:wrap;gap:6px;max-width:300px;margin-top:5px">${owned.map(id =>
        `<span title="${T.items[id].name}">${itemIcon(ITEMS[id].icon, _css(ITEMS[id].col), 20)}</span>`).join('')}</div>`)
    + activeTemps().map(e => `<div class="item" style="color:${VIALS[e.id].good ? '#7CFF8A' : '#FF5C6C'}">${itemIcon('vial', _css(vialColor(e.id)))}${T.vials[e.id].name} · ${Math.ceil(e.t)} s</div>`).join(''));
}

// Minimap : tout ce qui compte autour du joueur, à chaque frame.
const _radar = [];
function _drawRadar(p) {
  _radar.length = 0;
  for (const m of _mercs) if (m.alive) _radar.push({ x: m.pos.x, z: m.pos.z, col: _css(m.ally > 0 ? 0x7CFF8A : m.col), shape: m.K.ability === 'fly' ? 'fly' : 'dot',
    hot: m.tele > 0 || m.shots > 0 || m.jump > 0 || m.ram > 0 || m.rollS === 'roll' || m.K.ability === 'charge', dim: m.hidden });
  for (const b of _boats) if (b.alive) _radar.push({ x: b.pos.x, z: b.pos.z, col: _css(b.col), shape: 'boat' });
  if (_boss?.alive) _radar.push({ x: _boss.pos.x, z: _boss.pos.z, col: _css(_boss.col), shape: 'boss', dim: _boss.hidden, hot: _boss.tele > 0 });
  const tmp = [];
  if (_useAir) airTargets(tmp);
  if (_useSea) seaTargets(tmp);
  for (const t of tmp) _radar.push({ x: t.pos.x, z: t.pos.z, col: _css(t.col), shape: t.kind === 'drone' ? 'drone' : t.kind === 'bird' ? 'fly' : 'dot',
    hot: t.charge > 0 || t.diving || t.armT > 0 });
  for (const it of _items) _radar.push({ x: it.pos.x, z: it.pos.z, col: _css(it.col), shape: 'item' });
  for (const s of offerSpots()) _radar.push({ x: s.x, z: s.z, col: _css(s.col), shape: 'item' });
  tmp.length = 0; vialTargets(tmp);
  for (const v of tmp) _radar.push({ x: v.pos.x, z: v.pos.z, col: _css(v.col), shape: 'vial' });
  for (const pad of G.pads) _radar.push({ x: pad.x, z: pad.z, col: pad.col ? '#' + pad.col.toString(16).padStart(6, '0') : '#7CFF8A', shape: pad.shape ?? 'pad' });
  for (const b of enemyBolts) if (b.alive) _radar.push({ x: b.pos.x, z: b.pos.z, col: _css(b.col), shape: 'bolt' });
  camera.getWorldDirection(_fwd);
  const l = Math.hypot(_fwd.x, _fwd.z) || 1;
  drawRadar(_radar, p, _fwd.x / l, _fwd.z / l, _t);
}

// ── BANC D'ESSAI ─────────────────────────────────────────────────────────────
// Panneau des variantes, en bas à droite (coin libre du HUD au banc, sans objets ; au-dessus des boutons de dev de main.js).
function _buildTest() {
  _testEl = document.createElement('div');
  Object.assign(_testEl.style, { position: 'fixed', right: '16px', bottom: '84px', zIndex: '57', pointerEvents: 'none', opacity: '0.75',
    padding: '8px 10px', background: 'rgba(10,8,20,.5)', borderRadius: '6px', color: '#9FF4FF', font: '10px/1.6 monospace', letterSpacing: '.06em' });
  document.body.append(_testEl);
  _renderTest();
}
function _renderTest() {
  _testEl.innerHTML = `<div style="color:#FFE14D;text-transform:uppercase;letter-spacing:.25em;margin-bottom:4px">${T.test.title}</div>`
    + Object.entries(TEST_KEYS).map(([code, k]) => `<div style="opacity:${TEST_OPTS[k] ? 1 : 0.45}">${code.slice(5)} · ${T.test.opts[k]} : ${
      k === 'hp' ? T.hpLabel(_hpMode).replace(/^.*: /, '') : !TEST_OPTS[k] ? T.test.off : k === 'reload' ? T.test.seconds(_reloadS) : T.test.on}</div>`).join('')
    + `<div style="opacity:${TEST_OPTS.reload ? 0.7 : 0.3}">${T.test.reloadKeys}</div>`
    + `<div>${T.test.locks(_locksS)}</div>`;
}
// Hors du banc, RELOAD_BASE ; au banc, la valeur réglée sur 6 / 7, ou rien (touche 5).
const _applyReload = () => setReload(!_test ? RELOAD_BASE : TEST_OPTS.reload ? _reloadS : 0);
function _stepLocks(d) {
  _locksS = Math.max(1, Math.min(LOCKS_MAX, _locksS + d));
  setLockBase(_locksS);
  _renderTest();
  playTone(d > 0 ? 520 : 780, { dur: 0.06, vol: 0.07, type: 'square', cutoff: 2500 });
}
function _stepReload(d) {
  if (!TEST_OPTS.reload) return;
  _reloadS = Math.max(RELOAD_STEP, Math.min(RELOAD_MAX, Math.round((_reloadS + d * RELOAD_STEP) * 10) / 10));
  _applyReload();
  _renderTest();
  playTone(d > 0 ? 520 : 780, { dur: 0.06, vol: 0.07, type: 'square', cutoff: 2500 });
}
function _toggleTest(k) {
  if (k === 'hp') cycleHpDisplay(); else TEST_OPTS[k] = !TEST_OPTS[k];
  if (k === 'cap') setLockUncapped(!TEST_OPTS[k]);
  if (k === 'reload') _applyReload();
  _renderTest();
  playTone(TEST_OPTS[k] ? 990 : 660, { dur: 0.08, vol: 0.08, type: 'square', cutoff: 2500 });
}
// PV sous les pieds (les marqueurs de verrou sont au centre de la cible).
function _drawHp() {
  let n = 0;
  if (_hpMode && _phase === 'play') for (const m of _mercs) {
    if (!m.alive || m.spawn > 0 || m.hidden) continue;
    _v.set(m.pos.x, m.pos.y - m.torso, m.pos.z).project(camera);
    if (_v.z > 1 || Math.abs(_v.x) > 1.05 || Math.abs(_v.y) > 1.05) continue;
    let el = _hpTags[n];
    if (!el) { el = document.createElement('div'); el.style.cssText = 'position:absolute;display:flex;gap:2px;transform:translate(-50%,6px)'; _hpEl.appendChild(el); _hpTags.push(el); }
    n++;
    el.style.display = 'flex';
    el.style.left = `${(_v.x + 1) / 2 * innerWidth}px`; el.style.top = `${(1 - _v.y) / 2 * innerHeight}px`;
    const mode = _hpMode, k = _hpK(), hp = Math.max(0, m.hull), key = `${mode}/${hp}/${m.hullMax}/${m.col}/${k}`;
    if (el._k === key) continue;
    el._k = key;
    const col = _css(m.col);
    el.innerHTML = mode === 'bar'
      ? `<i style="width:${10 + m.hullMax * k * 0.5}px;height:5px;border:1px solid ${col};background:linear-gradient(90deg,${col} ${hp / m.hullMax * 100}%,rgba(0,0,0,.5) 0)"></i>`
      : `<b style="font:bold 12px monospace;color:${col};text-shadow:0 0 3px #000,0 1px 2px #000">${Math.ceil(hp * k - 1e-6)}</b>`;
  }
  for (let i = n; i < _hpTags.length; i++) _hpTags[i].style.display = 'none';
}

function _buildOverlays() {
  _aimEl = document.createElement('div');
  Object.assign(_aimEl.style, { position: 'fixed', left: '50%', top: '58%', transform: 'translate(-50%,-50%)', zIndex: '58',
    pointerEvents: 'none', display: 'none', padding: '10px 22px', background: 'rgba(10,8,20,.7)', borderRadius: '6px',
    color: '#9FF4FF', font: '15px monospace', letterSpacing: '.2em' });
  _aimEl.textContent = T.clickToAim;
  _flashEl = document.createElement('div');
  Object.assign(_flashEl.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '58', opacity: '0',
    background: 'radial-gradient(ellipse at center, transparent 45%, rgba(255,20,60,.6) 100%)' });
  // Menu pause : reprendre ou quitter (Tab / Start, ou la souris perdue par Échap).
  _pauseEl = document.createElement('div');
  _pauseEl.id = 'shooter-pause';
  Object.assign(_pauseEl.style, { position: 'fixed', inset: '0', zIndex: '61', display: 'none', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center', gap: '12px', background: 'rgba(0,0,0,.55)', color: '#FFB347',
    font: '14px monospace', letterSpacing: '.25em' });
  const btn = `background:none;border:1px solid #FFB347;color:#FFB347;padding:10px 26px;min-width:240px;cursor:pointer;font:14px monospace;letter-spacing:.25em`;
  _pauseEl.innerHTML = `<div style="font-size:26px;margin-bottom:14px">${T.pauseTitle}</div>
    <button id="sp-resume" class="sp-nav" style="${btn}">${T.btnResume}</button>
    <button id="sp-quit" class="sp-nav" style="${btn};opacity:.75">${T.btnQuit}</button>`;
  _pauseEl.querySelector('#sp-resume').addEventListener('click', _resume);
  _pauseEl.querySelector('#sp-quit').addEventListener('click', () => _finish('quit'));
  _threatEl = document.createElement('div');
  Object.assign(_threatEl.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '57' });
  _threatArcs.length = 0;
  for (let i = 0; i < THREAT_N; i++) {
    const a = document.createElement('div');
    Object.assign(a.style, { position: 'absolute', left: '50%', top: '50%', width: '120px', height: '120px', margin: '-60px 0 0 -60px',
      borderRadius: '50%', borderTop: '5px solid #FF3355', filter: 'drop-shadow(0 0 6px #FF3355)', display: 'none' });
    _threatEl.appendChild(a); _threatArcs.push(a);
  }
  _hpEl = document.createElement('div');
  Object.assign(_hpEl.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '56' });
  document.body.append(_flashEl, _pauseEl, _aimEl, _threatEl, _hpEl);
  if (_test) _buildTest();
}

// Vue à la première personne, le joueur ne se voit pas encaisser : bord de l'écran rouge.
// hurt : un voile rouge sur tout l'écran en plus du bord, et un fondu plus long.
function _flash(col = 'rgba(255,20,60,.6)', hurt = false) {
  _flashEl.style.background = hurt
    ? `radial-gradient(ellipse at center, rgba(255,40,70,.22) 0%, rgba(255,20,60,.1) 40%, ${col} 100%)`
    : `radial-gradient(ellipse at center, transparent 45%, ${col} 100%)`;
  _flashEl.style.transition = 'none';
  _flashEl.style.opacity = '1';
  void _flashEl.offsetWidth;
  _flashEl.style.transition = `opacity ${hurt ? 1 : 0.7}s ease-out`;
  _flashEl.style.opacity = '0';
}

// ── FIN ──────────────────────────────────────────────────────────────────────
// Victoire : points × bonus. Défaite : les points sans bonus (pas de chrono ici,
// sinon seule une victoire paierait). Abandon : rien pour la boucle en cours. Jamais
// indexé sur la fortune. Chaque boucle compte ses propres points et paie davantage
// (LOOP_PAY) ; la data de la partie n'est versée qu'à la fin (_close).

// Titre honorifique du bilan (dialogues, honors) : le premier fait d'armes qui s'applique. Les seuils
// sont à caler en jeu.
function _honor(outcome, cs) {
  if (outcome === 'lost') return 'lost';
  if (outcome === 'quit') return null;
  if (!_hits) return 'untouchable';
  if (_loop >= 3) return 'marathon';
  if (_actUses >= 3) return 'bomber';   // objet actif utilisé 3 fois (la surcharge avant le 23/12)
  if (_hp === 1) return 'edge';
  if ((cs?.bestChain ?? 1) >= 4) return 'chain';
  if ((cs?.bestSalvo ?? 0) >= LOCK_MAX) return 'salvo';
  return 'tourist';
}

function _finish(outcome) {
  _phase = 'end'; G.phase = 'end';
  if (_mouseHeld) { _mouseHeld = false; releaseFire(_now); }
  _setPaused(false);
  setPlayerFrozen(true);
  if (_isLocked()) document.exitPointerLock();
  const pts  = combatStats()?.points ?? 0;
  let gain = 0;
  if (outcome !== 'quit' && !_test) {
    const perf = Math.min(PERF_CAP, (pts - _loopPts0) / PAR);
    gain = Math.round(perf * BASE_DATA_RATE * (outcome === 'won' ? WIN_BONUS : 1) * _loopK(LOOP_PAY));
    _runGain += gain;
  }
  disposeHud();
  if (RADIO_IDS.includes(_mission)) _played = true;
  const pct = (a, b) => b ? a / b : 0;
  const won = outcome === 'won';
  const stats = { pts, analyz: pct(_wavesCleared, _total), shot: pct(G.killed, G.spawned), support: pct(_taken, _dropped), won };
  // Un abandon ne fait pas de record. loops : boucles gagnées d'affilée, la meilleure partie.
  const prev = _records[_mission];
  const loops = Math.max(prev?.loops ?? (prev?.won ? 1 : 0), won ? _loop : _loop - 1);
  const isRecord = outcome !== 'quit' && !_test && pts > (prev?.pts ?? 0);
  if (outcome !== 'quit' && !_test) _records[_mission] = { ...(isRecord ? stats : prev), won: !!prev?.won || won, loops };
  // Chaîne et salve : le meilleur de la partie (toutes boucles) ; abattus, coups et victimes : de cette boucle.
  const cs = combatStats();
  const [fav, favN] = Object.entries(G.kills).sort((a, b) => b[1] - a[1])[0] ?? [];
  const report = { kills: G.killed, chain: cs?.bestChain ?? 1, salvo: cs?.bestSalvo ?? 0, honor: _honor(outcome, cs),
    victim: fav ? T.endVictimVal(favN, fav) : null };
  if (won && _storyWin) { _close(); return; }
  _showEnd(outcome, pts, gain, report, isRecord);
}

function _showEnd(outcome, pts, gain, report, isRecord) {
  const ORANGE = '#F0922B', GOLD = '#FFE14D';
  const canLoop = outcome === 'won';
  _endEl = document.createElement('div');
  _endEl.id = 'shooter-end';
  Object.assign(_endEl.style, { position: 'fixed', inset: '0', zIndex: '62', display: 'flex', alignItems: 'center',
    justifyContent: 'center', background: 'rgba(0,0,0,.78)', color: ORANGE, font: '15px monospace', letterSpacing: '.22em' });
  const title = outcome === 'won' ? T.endWin : outcome === 'lost' ? T.endLost : T.endQuit;
  let delay = 0;
  const rows = [
    [T.endKilled, '0', '', 'is-kills'],
    [T.endChain, T.endChainVal(report.chain, report.salvo)],
    ...(report.honor ? [[T.endHonor, `✦ ${T.honors[report.honor]} ✦`, `color:${GOLD};font-size:18px`]] : []),
    ...(report.victim ? [[T.endVictim, report.victim, 'font-size:12px;color:#F0922BCC']] : []),
    ...(lootPicked() ? [[T.endLoot, lootSummary(), 'color:#F0A14E']] : []),
  ];
  const btn = col => `background:none;border:1px solid ${col};color:${col};padding:10px 26px;cursor:pointer;font:14px monospace;letter-spacing:.25em`;
  _endEl.innerHTML = `<div style="width:min(560px,90vw)">
    <div style="font-size:13px;opacity:.7;margin-bottom:6px">${T.endTitle(_TM.name)}${_loop > 1 ? ` · ${T.loopLabel(_loop)}` : ''}</div>
    <div style="font-size:26px;margin-bottom:34px">${title}</div>
    ${rows.map(([label, val, css = '', id = '']) => `
      <div class="is-row" style="display:flex;justify-content:space-between;margin-top:18px;padding-bottom:8px;border-bottom:1px solid ${ORANGE}55;
           opacity:0;transition:opacity .6s ease-out ${(delay += 0.4).toFixed(1)}s;${css}"><span>${label}</span><span${id ? ` id="${id}"` : ''}>${val}</span></div>`).join('')}
    <div style="display:flex;justify-content:space-between;margin-top:34px;font-size:18px">
      <span>${T.points(fmtNumber(pts))}</span><span>${gain > 0 ? T.gain(fmtNumber(gain)) : ''}</span>
    </div>
    ${_loop > 1 || canLoop ? `<div style="display:flex;justify-content:flex-end;margin-top:8px;font-size:12px;opacity:.8">${T.runGain(fmtNumber(_runGain))}</div>` : ''}
    ${isRecord ? `<div style="margin-top:8px;font-size:12px;color:${GOLD}">${T.newRecord}</div>` : ''}
    <div style="display:flex;gap:14px;justify-content:center;margin-top:34px">
      ${canLoop ? `<button id="is-loop-btn" style="${btn(GOLD)}">${T.btnLoop(_loop + 1)}</button>` : ''}
      <button id="is-end-btn" style="${btn(ORANGE)}">${canLoop ? T.btnCashOut : T.btnEnd}</button>
    </div>
    ${canLoop ? `<div style="text-align:center;margin-top:14px;font-size:11px;opacity:.6;letter-spacing:.12em">${T.loopHint}</div>` : ''}
  </div>`;
  document.body.appendChild(_endEl);
  // Les abattus montent jusqu'à leur total pendant que les lignes apparaissent l'une après l'autre.
  const killsEl = _endEl.querySelector('#is-kills'), t0 = performance.now() + 400;
  const count = now => {
    const k = Math.min(1, Math.max(0, (now - t0) / 1200));
    killsEl.textContent = fmtNumber(Math.round(report.kills * (1 - (1 - k) ** 3)));
    if (k < 1 && killsEl.isConnected) requestAnimationFrame(count);
  };
  requestAnimationFrame(count);
  void _endEl.offsetWidth;
  _endEl.querySelectorAll('.is-row').forEach(r => { r.style.opacity = '1'; });
  _endEl.querySelector('#is-end-btn').addEventListener('click', _close);
  _endEl.querySelector('#is-loop-btn')?.addEventListener('click', _nextLoop);
  window.addEventListener('keydown', _onEndKey);
}

// Entrée / Espace : la boucle suivante s'il y en a une, sinon fermer. Échap / E : encaisser et fermer.
function _endPrimary() { if (_endEl?.querySelector('#is-loop-btn')) _nextLoop(); else _close(); }
function _onEndKey(e) {
  if (['Enter', 'Space'].includes(e.code)) _endPrimary();
  else if (['KeyE', 'Escape'].includes(e.code)) _close();
}

// Boucle suivante : même mission, plus dure ; on garde le build (objets, évolution, boucliers),
// les cœurs qui restent et les points. Le niveau ne change pas.
function _nextLoop() {
  if (!_on || _phase !== 'end') return;
  window.removeEventListener('keydown', _onEndKey);
  _endEl?.remove(); _endEl = null;
  _loop++;
  _loopPts0 = combatStats()?.points ?? 0;
  _phase = 'play'; G.phase = 'play'; _won = false; _boss = null;
  _wave = -1; _waveT = INTRO_T; _waveOpen = false; _queue = []; _pending = 0;
  _wavesCleared = _dropped = _taken = _hits = 0; _killsToItem = ITEM_EVERY;
  _actFrom -= G.killed;   // la jauge de l'objet actif garde sa charge d'une boucle à l'autre
  G.spawned = G.killed = 0; G.kills = {}; _evoK = 0; _regenK = 0;
  _mercs.length = 0; _boats.length = 0; _items.length = 0; _rings.length = 0;
  if (_useAir) clearAir();
  if (_useSea) clearSea();
  if (_useHaz) clearHazards();
  if (_useTide) clearTide();
  _tideT = TIDE_FIRST;
  _buildPools();
  _inv = 2;
  initHud();
  setPlayerFrozen(false);
  G.newLoop?.();
  if (!_padSeen && !_top) _requestLock();   // le clic sur « boucle suivante » autorise la capture
  _say(T.loopStart(_loop), 4);
  _waveFx(0, 0, 0);
  _updateStems();
  _renderHud();
}

// Fin de la partie (le bilan refermé) : la data de toutes les boucles est versée maintenant.
function _cashOut() {
  if (_runGain > 0) addDataFlat(_runGain);
  _runGain = 0;
}

function _close() {
  if (!_on) return;
  _cashOut();
  const cb = _onClose, own = _ownMusic && !_away;   // hors de l'île : le retour sur l'île recharge sa musique
  _teardown();
  if (own) _restoreMusic();
  cb?.();
}

// Tab (main.js, et Start à la manette) : pause / reprise en partie ; sur le bilan, le referme.
// Avant le 16/10, Tab quittait directement la mission.
export function islandShooterTab() {
  if (!_on) return false;
  if (_phase === 'end') _close();
  else if (_paused) _resume();
  else if (_phase === 'play') {
    _setPaused(true);
    if (_isLocked()) document.exitPointerLock();   // rend la souris pour cliquer dans le menu
  }
  return true;
}

// Déchargement du niveau : levelManager reprend la main sur l'audio.
export function disposeIslandShooter() {
  if (!_on) return;
  _cashOut();
  _musicGen++;
  _teardown();
}

function _teardown() {
  _on = false; _phase = 'off'; G.phase = 'off';
  _canvas.removeEventListener('mousedown', _onMouseDown);
  window.removeEventListener('keydown', _onKey);
  window.removeEventListener('mouseup', _onMouseUp);
  window.removeEventListener('keydown', _onEndKey);
  document.removeEventListener('pointerlockchange', _onLockChange);
  if (_isLocked()) document.exitPointerLock();
  disposeCombat();
  disposeWaveFx();
  disposeOrb();
  disposeItems();
  if (_boss?.alive) _boss.dispose();
  _boss = null;
  disposeUnits();
  disposeAir();
  disposeSea();
  disposeHazards();
  disposeTide();
  disposeLoot();
  for (const el of [_flashEl, _pauseEl, _endEl, _aimEl, _threatEl, _testEl, _hpEl]) el?.remove();
  _flashEl = _pauseEl = _endEl = _aimEl = _threatEl = _testEl = _hpEl = null;
  _hpTags.length = 0;
  setLockUncapped(false); _test = false;
  if (_bell) { scene.remove(_bell); for (const c of _bell.children) { c.geometry.dispose(); c.material.dispose(); } _bell = null; }
  _bellEl?.remove(); _bellEl = null;
  _stamEl?.remove(); _stamEl = _stamArc = null; _stam = 1; _winded = false;
  setSprintBlocked(false);
  _threatArcs.length = 0;
  _mercs.length = 0; _boats.length = 0; _items.length = 0; _rings.length = 0; _targets.length = 0; _queue.length = 0;
  _mouseHeld = false; _gpFireWas = _gpSuperWas = _superWas = false; _superIdle = 0; _paused = false; _ownMusic = false;
  disposeHud();
  for (const n of npcs) if ('_shooterWasVisible' in n) { n.visible = n._shooterWasVisible; delete n._shooterWasVisible; }
  for (const o of _hidden) o.visible = true;
  _hidden = [];
  setShooterView(false);
  setJumpBlocked(false);
  setPlayerFrozen(false);
  resetCamPhi();
  if (_topUsed) {
    _top = _topUsed = false; G.top = false;
    setPhiRangeOverride(null); setCamDistOverride(null); setCamYawLocked(false); setAvatarHidden(false);
    _canvas.style.cursor = '';
    window.removeEventListener('mousemove', _onTopMouseMove);
  }
  setToneGain(1);
}
