import { getPlayer, setCamPhi, getCamPhi, setPhiRangeOverride, setCamDistOverride,
         setJumpBlocked, setPlayerFrozen, isGamepadMenuActive, addCameraShake,
         setPlayerTimeScale, setArrowsReserved } from '../../player.js';
import { isShopOpen, addDataFlat } from '../../idle.js';
import { playSfx, playSfxAt, playSfxAtDelayed, setListenerPosition } from '../../audio/sfx.js';
import { isAntennaOverlayOpen, openObservatoryMenu } from '../../antenna.js';
import { setPortalsBlocked, setReturnPortalVisible } from '../../portals.js';
import { setPlazaSeamColor, setPlazaGroundColor, setPlazaVortex,
         setStarsColor, setSkyOverride, setPlanetsVisible, setPlanetsWireframe, setBlackHoleVisible,
         setAntennaWireframe } from '../../levels/levelAntenna.js';
import { VEILLEE } from '../../dialogues.js';
import { generateRoutes } from './routes.js';
import {
  ECONOMY, TOWER_MAX_LEVEL, upgradePrice, enemyReward, towerStats,
  waveCount, routeCount, baseMaxHP, startSignal,
  waveEnemyHP, dataReward, waveGroups, ENEMY_DEFS,
  getVeilleeRank, setVeilleeRank, markEnemySeen, getZone,
  victoryStars, recordVictory, unlockedBranches,
  ABILITY_DEFS, abilityStats, getAbilityLevel, getLoadout,
  BOSS, grantFragments, recordWave, STAR_TIERS, COMBAT_SPEED, TIME_STEPS,
} from './defs.js';
import * as board   from './board.js';
import * as enemies from './enemies.js';
import * as towers  from './towers.js';
import * as hud     from './hud.js';
import * as sonar   from './sonar.js';
import * as loot    from './loot.js';
import * as fx      from './fx.js';

export { TOWER_DEFS } from './towers.js';         // antenna.js n'a qu'un module à connaître
export { getVeilleeRank, setVeilleeRank } from './defs.js'; // pour saveManager.js
export { waveCount, routeCount } from './defs.js'; // aperçu de difficulté dans le menu de sélection (antenna.js)
export { hasSeenEnemy, getSeenEnemies, setSeenEnemies, ENEMY_DEFS } from './defs.js';
export { getZone, ZONES, isChallengeRank } from './defs.js'; // case « Ennemis », épreuves (antenna.js)
export { getFragments, getBestStars, isBranchUnlocked, tryUnlockBranch, BRANCH_PRICE,
         getBestWave, starGoal } from './defs.js'; // menus Voies et rangs (antenna.js)
export { ABILITY_DEFS, ABILITY_MAX_LEVEL, abilityStats, getAbilityLevel, abilityUpgradePrice, tryUpgradeAbility,
         getSlots, nextSlotPrice, tryBuySlot, getLoadout, toggleEquip } from './defs.js'; // menu Capacités (antenna.js)

const ANNOUNCE_LEAD = 1.6; // préavis de la porte avant qu'elle lâche un ennemi

// Le combat est simulé par pas d'au plus 1/30 s, quelle que soit la vitesse de
// jeu : à ×5 une image dure 5 fois plus de temps de jeu, et un seul grand pas
// ferait sauter des tirs (une tourelle ne tire qu'une fois par pas) et traverser
// des segments entiers d'itinéraire. C'est le même pas que le simulateur.
const SIM_STEP = 1 / 30;

// Espace ne fait pas sauter pendant une Veillée : sauter n'y sert à rien, et la
// touche la plus large du clavier est mieux employée en pause. Appui bref =
// lancer ou appeler la vague, appui maintenu = tout se fige, personnage compris.
const PAUSE_HOLD = 0.22; // secondes avant qu'un appui devienne une pause

// Vue d'ensemble : touche MAINTENUE, le personnage continue de se déplacer. Le
// mini-jeu se joue au sol, mais depuis le sol on ne voit qu'un secteur de la
// plaza — sans ce coup d'œil, l'annonce des portes ne sert à rien.
const OVERVIEW_KEY   = 'KeyC';
const OVERVIEW_PHI   = 1.15;
const OVERVIEW_RANGE = [1.05, 1.25];
const OVERVIEW_DIST  = 38; // suit le rayon de la plaza (levelAntenna.js bound)

// Couleur des lignes de la plaza par tiers de partie : la tension se lit au sol,
// sans rien ajouter au HUD. Jamais de rouge ni de rose — ce sont les teintes des
// ennemis, un Parasite sur une ligne rouge disparaîtrait. Le premier acte vaut
// null : il prend la couleur de la ZONE du rang joué (cf _refreshActColor),
// pas une teinte fixe — c'est elle qui change de décor par palier de rang.
// Rappel général (import circulaire avec levelAntenna.js) : jamais lire un
// binding importé de là-bas au chargement du module, seulement dans une fonction.
const ACT_COLORS = [null, 0xE8F4FF, 0xFFD98A];
let _overview    = false;
let _phiBefore   = null;

// Mode Veillée : persiste tant qu'on n'a pas quitté (Tab). Il commande la
// visibilité du plateau et le menu que l'antenne affiche (cf antenna.js).
let _veilleeMode = false;
let _phase       = 'idle'; // 'idle' | 'armed' | 'break' | 'wave' | 'over'
let _partyResult = null;   // 'victory' | 'defeat' | null

let _rank     = 1;
let _routes   = [];        // itinéraires de la partie — tirés une fois, jamais affichés
let _waveIndex = 0;        // 1-based pendant une vague
let _schedule = [];        // [{ at, hp, route, spawned }]
let _waveTime = 0;
let _breakLeft = 0;
let _signal   = 0;
let _shownSignal = 0;      // ce qu'affiche le HUD : rattrape _signal en quelques frames (compteur qui défile)
let _baseHP   = 0;
let _baseMax  = 0;
let _waveEarned = 0;       // signal gagné dans la vague courante, pour le bonus base intacte
let _waveLeaks  = 0;
let _heldTower  = null;    // def de TOWER_DEFS en cours de transport
let _sensorTick = 0;       // accumulateur du tic sonore des Capteurs, remis à zéro chaque seconde
let _spaceHeld  = -1;      // durée de l'appui en cours sur espace, -1 = relâché
let _holdPause  = false;
let _speedIdx   = 0;       // indice dans TIME_STEPS : ×1, ×2, ×3, ×5
let _hitStop    = 0;       // secondes réelles de temps de jeu figé (gros impact)
let _haloT      = 0;

// ── CAPACITÉS ────────────────────────────────────────────────────────────────
// Touches par position PHYSIQUE (e.code), pas par caractère : sur AZERTY la
// rangée du haut donne &é"' sans Maj, sur QWERTY 1234 — c'est la même touche
// dans les deux cas. Le pavé numérique double la rangée quand il existe.
const ABILITY_KEYS = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3,
                       Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 };
let _abilities    = []; // [{ def, st, left }] — loadout figé au lancement de la partie
let _cashflowLeft = 0;
let _cashflowMult = 1;
// Fragments ramassés sur les boss pendant la partie : versés seulement si
// l'observatoire tient — une défaite ne rapporte jamais rien.
let _fragmentsLooted = 0;
let _kills = 0, _bossKills = 0; // bilan affiché à l'écran de fin

export function isVeilleeMode() { return _veilleeMode; }

function _applySpeed() {
  const s = TIME_STEPS[_speedIdx];
  setPlayerTimeScale(s);
  fx.setFxSpeed(s);
  hud.setSpeed(s, _speedIdx > 0, _speedIdx < TIME_STEPS.length - 1);
}

// Un palier de plus (+1) ou de moins (-1). Sans effet aux extrémités.
function _stepSpeed(dir) {
  const next = Math.max(0, Math.min(TIME_STEPS.length - 1, _speedIdx + dir));
  if (next === _speedIdx) return;
  _speedIdx = next;
  _applySpeed();
  hud.toast(VEILLEE.speedOn(TIME_STEPS[_speedIdx]), '', 'speed');
  playSfx('obs-vitesse');
}

// Les libellés lisibles vivent dans dialogues.js, pas dans defs.js.
export function towerLabel(def) { return VEILLEE.towerLabel[def.id] ?? def.id; }
export function getSignal()     { return _signal; }

// Un menu ouvert met la partie en pause : rien ne doit avancer dans le dos du joueur.
function _paused() { return _holdPause || isShopOpen || isAntennaOverlayOpen() || hud.isBranchChoiceOpen() || hud.isEndScreenOpen(); }

function _setHoldPause(on) {
  if (_holdPause === on) return;
  _holdPause = on;
  setPlayerFrozen(on);
  if (on) { hud.showPrompt(VEILLEE.pausePrompt); return; }
  // Le répit réécrit son décompte à chaque frame, mais pas l'écran d'attente :
  // sans ça, une pause avant la première vague effacerait la consigne.
  if (_phase === 'armed') hud.showPrompt(VEILLEE.startPrompt);
  else                    hud.hidePrompt();
}

// Trois actes par partie, quel que soit le nombre de vagues du rang.
function _refreshActColor() {
  const total = waveCount(_rank);
  const act   = Math.min(ACT_COLORS.length - 1, Math.floor((_waveIndex - 1) / (total / 3)));
  // Acte 1 (au repos) porte la couleur de la ZONE du rang joué, pas une teinte
  // fixe — c'est elle qui change de décor par palier. Actes 2/3 (tension qui
  // monte, blanc puis or) restent universels, indépendants de la zone.
  setPlazaSeamColor(ACT_COLORS[Math.max(0, act)] ?? getZone(_rank).seam);
}

// Applique le décor d'une zone : lignes, pierre du sol, nœuds/portes, texte du
// HUD — un seul point d'entrée pour que ces quatre surfaces restent en phase.
function _applyZone(rank) {
  const z = getZone(rank);
  setPlazaSeamColor(z.seam);
  setPlazaGroundColor(z.ground);
  setPlazaVortex(z.vortex);
  board.setBoardColor(z.seam);
  hud.setHudTheme(z.rgb);
  setStarsColor(z.stars);
  setSkyOverride(z.sky);
  setPlanetsVisible(z.planets);
  setPlanetsWireframe(z.antennaWire, z.seam);
  setBlackHoleVisible(z.blackHole);
  setAntennaWireframe(z.antennaWire, z.seam);
}

function _refreshHud() {
  hud.setStatus(VEILLEE.statusHud(Math.round(_shownSignal), _waveIndex, waveCount(_rank), _baseHP, _baseMax));
  board.setBaseHP(_baseHP);
}

// rank : par défaut le rang courant (la progression), mais antenna.js permet
// de relancer un rang déjà tenu depuis le menu de sélection — une partie
// rejouée ne doit ni avancer ni reculer la progression (cf _endParty).
export function enterVeillee(rank = getVeilleeRank()) {
  if (_veilleeMode) return;
  _veilleeMode = true;
  _rank        = Math.max(1, Math.min(rank, getVeilleeRank()));
  _applyZone(_rank); // le décor reflète le rang qu'on s'apprête à jouer, pas la frontière
  _phase       = 'armed';
  _partyResult = null;
  // Les itinéraires sont tirés une fois par partie et ne changent plus : c'est
  // ce qui rend leur mémorisation possible. Ils ne sont jamais affichés.
  _routes   = generateRoutes(board.getHub(), routeCount(_rank));
  _signal   = startSignal(_rank);
  _shownSignal = _signal;
  _baseMax  = baseMaxHP(_rank);
  _baseHP   = _baseMax;
  board.buildBaseRing(_baseMax);
  fx.warm();
  fx.clearFx();
  _waveIndex = 0;
  _waveTime = 0;
  _sensorTick = 0;
  _schedule.length = 0;
  enemies.resetEnemies();
  sonar.reset(); // la mémoire des tronçons ne survit pas à une partie
  loot.clearLoot();
  board.clearGateAnnounces();
  board.setBoardVisible(true);
  hud.showFrame();
  hud.showPrompt(VEILLEE.startPrompt);
  _hitStop = 0;
  setArrowsReserved(true); // ← → règlent la vitesse de jeu, ils ne font plus marcher
  _applySpeed();
  // Le loadout se choisit hors partie (menu Capacités) : on le fige ici, et
  // toutes les capacités démarrent prêtes.
  _abilities = getLoadout().map(id => {
    const def = ABILITY_DEFS.find(d => d.id === id);
    return { def, st: abilityStats(def, getAbilityLevel(id)), left: 0 };
  });
  _cashflowLeft = 0;
  _fragmentsLooted = 0;
  _kills = 0; _bossKills = 0;
  hud.showAbilityBar(_abilities.map((a, i) => ({ key: i + 1, name: VEILLEE.abilityLabel[a.def.id], color: a.def.color })));
  playSfx('obs-entree');
  setJumpBlocked(true);
  // Le portail de retour de l'antenne est planté entre deux anneaux du
  // plateau (cf portals.js/ANTENNA_PORTAL_POS). Le masquer suffit à empêcher
  // la traversée (updatePortals ignore tout portail non visible), mais on
  // garde aussi le blocage explicite en filet de sécurité.
  setReturnPortalVisible(false);
  setPortalsBlocked(true);
  _refreshHud();
}

// Quitte la partie : Tab, ou changement de niveau. Les tourelles ne survivent
// pas à une partie, comme dans n'importe quel tower defense.
export function exitVeillee() {
  _veilleeMode = false;
  _phase       = 'idle';
  _partyResult = null;
  _heldTower   = null;
  towers.clearCarry();
  _routes      = [];
  _schedule.length = 0;
  _setOverview(false); // relâcher la vue d'ensemble, même si la touche est tenue
  sonar.reset();
  loot.clearLoot();
  enemies.resetEnemies();
  towers.disposeTowers();
  board.releaseNodes();
  board.setBoardVisible(false);
  hud.hideFrame();
  hud.clearAction();
  hud.clearStatus();
  hud.hideBranchChoice(); // Tab pendant le choix de voie laisserait le panneau ouvert
  hud.hideAbilityBar();
  _speedIdx = 0; setPlayerTimeScale(1); setArrowsReserved(false); // la vitesse ne survit pas à la partie
  hud.setCashflowGlow(false);
  fx.disposeFx(); // recréé à la volée au prochain éclat : rien ne survit au déchargement du niveau
  board.disposeBaseRing();
  _abilities    = [];
  _cashflowLeft = 0;
  _fragmentsLooted = 0;
  _spaceHeld = -1;
  _setHoldPause(false);
  setJumpBlocked(false);
  setPortalsBlocked(false);
  setReturnPortalVisible(true);
  // Le repos reflète la progression réelle (la frontière), pas le rang qu'on
  // vient de rejouer — rejouer un vieux rang re-décore la partie, pas le repos.
  _applyZone(getVeilleeRank());
}

// ── ACHAT ────────────────────────────────────────────────────────────────────
// Appelé par le menu Veillée (antenna.js). La monnaie est le signal, jamais la
// data : un joueur fortuné ne doit pas pouvoir acheter sa victoire.
export function tryBuyTower(def) {
  if (!_veilleeMode || _signal < def.price) return false;
  _signal -= def.price;
  playSfx('obs-tour-achat');
  _heldTower = def;
  towers.setCarry(def);
  hud.setAction(VEILLEE.carrying(towerLabel(def)));
  _refreshHud();
  return true;
}

function _applyUpgrade(t, price, branch) {
  _signal -= price;
  towers.upgradeTower(t, branch);
  hud.toast(VEILLEE.upgraded(towerLabel(t.def), t.level), 'gold');
  playSfx('obs-upgrade-ok');
  addCameraShake(0.1);
  hud.pulseStatus('gain');
  _refreshHud();
}

function _tryUpgrade(t) {
  if (t.level >= TOWER_MAX_LEVEL) { hud.toast(VEILLEE.upgradeMaxed(towerLabel(t.def))); playSfx('obs-upgrade-max'); return; }
  const price = upgradePrice(t.def, t.level);
  if (_signal < price) { hud.toast(VEILLEE.notEnough); hud.pulseStatus('bad'); playSfx('obs-refus'); return; }

  // Chaque amélioration rouvre le choix de voie (cf towers.js/needsBranchChoice) —
  // c'est lui qui fait la différence entre deux défenses de même coût, et on
  // peut s'y reprendre à chaque niveau plutôt que se figer une fois pour toutes.
  // L'arbre s'affiche TOUJOURS en entier : les voies pas encore débloquées en
  // Fragments (menu Voies) y restent visibles mais grisées. Les cacher faisait
  // disparaître l'arbre du jeu tant qu'on n'avait rien acheté — on ne savait
  // plus qu'il existait. Sans aucune voie débloquée, un choix « monter sans
  // voie » permet quand même d'améliorer.
  if (towers.needsBranchChoice(t)) {
    const open    = unlockedBranches(t.def);
    const options = t.def.branches.map(id => ({
      id,
      label:  VEILLEE.branchLabel[id],
      effect: VEILLEE.branchEffect[id],
      locked: !open.includes(id),
    }));
    if (!open.length) options.push({ id: null, label: VEILLEE.branchNone, effect: VEILLEE.branchNoneEffect });
    hud.showBranchChoice(VEILLEE.branchTitle(towerLabel(t.def)), options,
                         branch => _applyUpgrade(t, price, branch));
    return;
  }
  _applyUpgrade(t, price, null);
}

// Touche E : poser la tourelle en main sur un nœud libre, sinon améliorer la
// tourelle à côté de laquelle on se trouve. Tout se fait à pied, jamais au clic.
function _interact() {
  const pos = getPlayer().position;
  if (_heldTower) {
    const node = board.freeNodeNear(pos);
    if (node) {
      towers.placeTower(node, _heldTower);
      board.occupyNode(node);
      playSfx('obs-tour-pose');
      _heldTower = null;
      towers.clearCarry();
      hud.clearAction();
      return;
    }
  }
  const t = towers.towerNear(pos);
  if (t) _tryUpgrade(t);
}

function _updateActionHint() {
  const pos = getPlayer().position;
  if (_heldTower) {
    const node = board.freeNodeNear(pos);
    hud.setAction(node
      ? VEILLEE.placeHere(towerLabel(_heldTower))
      : VEILLEE.carrying(towerLabel(_heldTower)));
    // La portée du niveau 1 : c'est ce que la tourelle aura en arrivant.
    if (node) towers.showRange(node, _heldTower.range, _heldTower.color);
    else      towers.hideRange();
    return;
  }
  const t = towers.towerNear(pos);
  if (!t) { hud.clearAction(); towers.hideRange(); return; }
  towers.showRange(t.mesh.position, towerStats(t.def, t.level, t.branch).range, t.def.color);
  hud.setAction(t.level >= TOWER_MAX_LEVEL
    ? VEILLEE.upgradeMaxed(towerLabel(t.def))
    : VEILLEE.upgradeHere(towerLabel(t.def), t.level, upgradePrice(t.def, t.level)));
}

// ── DÉROULÉ DE LA PARTIE ─────────────────────────────────────────────────────
// Calendrier de la vague : chaque apparition connaît son instant, sa route et
// ses PV. En tourniquet sur les itinéraires, les premiers ennemis les empruntent
// donc tous — la vague 1 est le tour d'observation qui rend la carte lisible.
function _startWave() {
  playSfx('obs-vague-appel');
  _waveIndex++;
  _phase      = 'wave';
  _waveTime   = 0;
  _waveEarned = 0;
  _waveLeaks  = 0;

  // Les groupes se chevauchent volontairement : un Bruit lent lâché en même
  // temps qu'un essaim de Parasites, c'est la question que pose la vague.
  const baseHP = waveEnemyHP(_rank, _waveIndex);
  _schedule = [];
  let slot = 0;
  for (const g of waveGroups(_rank, _waveIndex)) {
    const def = ENEMY_DEFS[g.type];
    for (let i = 0; i < g.count; i++) {
      _schedule.push({
        at:      (slot + i) * g.gap * 0.6,
        type:    g.type,
        boss:    !!g.boss,
        hp:      Math.max(1, Math.round(baseHP * def.hpMul * (g.boss ? BOSS.hpMul : 1))),
        route:    _routes[(slot + i) % _routes.length],
        spawned:  false,
        announced: false,
      });
    }
    slot += Math.ceil(g.count * 0.5); // décale le groupe suivant sans l'isoler
  }
  _schedule.sort((a, b) => a.at - b.at);

  hud.hidePrompt();
  _refreshActColor();
  _refreshHud();
}

function _endWave() {
  // Bonus si la base n'a rien pris : récompense le joueur qui tient vraiment sa
  // ligne, plutôt que celui qui laisse filtrer en comptant sur ses PV.
  let bonus = 0;
  if (_waveLeaks === 0 && _waveEarned > 0) {
    bonus = Math.round(_waveEarned * ECONOMY.intactBonus);
    _signal += bonus;
  }
  if (_waveIndex >= waveCount(_rank)) { _endParty('victory'); return; }
  fx.waveClear(board.getHub().x, board.getHub().z);
  addCameraShake(0.15);
  hud.toast(VEILLEE.waveCleared(_waveIndex), 'gold');
  if (bonus > 0) hud.toast(VEILLEE.intactBonus(bonus), 'gold');
  playSfx('obs-vague-tenue');
  _phase     = 'break';
  _breakLeft = ECONOMY.waveBreak;
  _refreshHud();
}

function _endParty(result) {
  _phase       = 'over';
  _partyResult = result;
  board.clearGateAnnounces();

  if (result === 'victory') {
    const gain = dataReward(_rank, _signal);
    addDataFlat(gain);
    const stars = victoryStars(_baseHP, _baseMax);
    const { fragments, bonus } = recordVictory(_rank, stars);
    grantFragments(_fragmentsLooted);
    // La progression n'avance que si c'est le rang courant qui vient d'être
    // battu — rejouer un rang déjà tenu (menu de sélection, antenna.js) est
    // gratuit pour s'entraîner, ni avance ni recule la difficulté.
    if (_rank === getVeilleeRank()) setVeilleeRank(_rank + 1);
    playSfx('obs-victoire');
    fx.victory(board.getHub().x, board.getHub().z);
    addCameraShake(0.3);
    _scheduleEndScreen({ win: true, stars, fragments, bonus, data: gain });
  } else {
    playSfx('obs-defaite');
    fx.defeat(board.getHub().x, board.getHub().z);
    addCameraShake(1.0);
    _hitStop = 0.25;
    _scheduleEndScreen({ win: false });
  }
  _refreshHud();
}

// Recommence le MÊME rang sans repasser par l'antenne : exit puis enter remettent
// à zéro tourelles, signal, PV, capacités et décor — comme un lancement neuf.
function _restart(rank) {
  const speed = _speedIdx; // rejouer ne doit pas ramener à ×1 : on vient souvent de passer à ×5
  exitVeillee();
  enterVeillee(rank);
  _speedIdx = speed;
  _applySpeed();
}

function _scheduleEndScreen(r) {
  const rank = _rank, total = waveCount(rank);
  const wave = r.win ? total : _waveIndex;
  const prevBest = recordWave(rank, wave);
  const S = VEILLEE.endStats;
  const stats = [
    [S.wave, `${wave}/${total}`],
    [S.kills, _kills],
    [S.hp, `${_baseHP}/${_baseMax}`],
    ..._bossKills ? [[S.boss, _bossKills]] : [],
    [S.signal, Math.round(_signal)],
  ];
  const rewards = [];
  let note;
  if (r.win) {
    if (r.fragments > 0)        rewards.push({ label: VEILLEE.endFragments, value: r.fragments });
    if (r.bonus > 0)            rewards.push({ label: VEILLEE.endBonus, value: r.bonus });
    if (_fragmentsLooted > 0)   rewards.push({ label: VEILLEE.endLooted, value: _fragmentsLooted });
    if (r.data > 0)             rewards.push({ label: VEILLEE.endData, value: r.data });
    note = r.fragments === 0 && r.bonus === 0 ? VEILLEE.endAlreadyBest : '';
  } else {
    const rec = wave > prevBest && prevBest > 0 ? ` · <span class="ve-record">${VEILLEE.endNewRecord}</span>`
              : prevBest ? ` · ${VEILLEE.endRecord(prevBest)}` : '';
    note = VEILLEE.endNoReward + rec;
  }
  const next = r.win && rank + 1 <= getVeilleeRank() ? rank + 1 : null;
  setTimeout(() => {
    // Quitté entre-temps (Tab) : rien à afficher.
    if (!_veilleeMode || _phase !== 'over') return;
    hud.showEndScreen({
      win: r.win, title: r.win ? VEILLEE.endWin : VEILLEE.endLose,
      rankLabel: VEILLEE.rankLabel(rank), stars: r.stars ?? 0,
      caption: VEILLEE.endStarsCaption(Math.round(STAR_TIERS[0].minHP * 100), Math.round(STAR_TIERS[1].minHP * 100)),
      stats, rewards, note,
      next, replayLabel: VEILLEE.endReplay(rank), nextLabel: next ? VEILLEE.endNext(next) : '', menuLabel: VEILLEE.endMenu,
      // Menu : on quitte la partie et on rouvre le menu de l'Observatoire — c'est
      // là qu'on dépense ses Fragments (voies, capacités) avant de relancer.
      onReplay: () => _restart(rank), onNext: () => _restart(next),
      onMenu: () => { exitVeillee(); openObservatoryMenu(); },
    });
  }, r.win ? 1300 : 1600);
}

// Toute mort d'ennemi passe par ici, qu'elle vienne d'une tourelle ou de la
// capacité impulse — même son, même loot, même scission de l'Écho, même gain.
function _onKill(e) {
  _kills++; if (e.boss) _bossKills++;
  playSfxAt('obs-mort', e.x, e.z);
  enemies.splitOnDeath(e); // l'Écho laisse deux fragments là où il tombe
  // Layers en plus du son de mort générique, pas à sa place : l'Écho qui se
  // scinde et le bouclier du Porteur qui tombe sont des événements distincts
  // de « cet ennemi est mort », qui se produisent au même instant. Décalés
  // de quelques dizaines de ms pour se lire comme une suite plutôt que comme
  // un seul bruit confus — sans ça la mort et le loot partaient pile ensemble.
  if (e.def.split && !e.isFragment) playSfxAtDelayed('obs-echo-scission', e.x, e.z, 120);
  if (e.def.shield) playSfxAtDelayed('obs-bouclier-chute', e.x, e.z, 120);
  if (loot.maybeDrop(e.x, e.z, e.def.alwaysDrops)) playSfxAtDelayed('obs-loot-drop', e.x, e.z, 160);
  if (e.boss && Math.random() < BOSS.fragmentChance) {
    loot.dropFragment(e.x, e.z);
    playSfxAtDelayed('obs-fragment-drop', e.x, e.z, 220);
  }
  // cashflow : TOUS les ennemis tués pendant l'effet rapportent double, où
  // qu'ils meurent — pas seulement autour du joueur.
  const gain = enemyReward(e.maxHP ?? 0, _rank) * (_cashflowLeft > 0 ? _cashflowMult : 1);
  _signal     += gain;
  _waveEarned += gain;
  // Retour visuel : éclats de la couleur de l'ennemi, et le gain là où il tombe.
  // Un boss éclate en grand et fait trembler l'écran ; cashflow grossit le chiffre.
  fx.deathPop(e.x, e.z, e.def.core, e.scale ?? 1, !!e.boss);
  if (e.boss) { addCameraShake(0.7); _hitStop = 0.14; } // le temps se fige une fraction de seconde : le coup « porte »
  if (gain > 0) hud.pulseStatus('gain');
  const sp = fx.screenPos(e.x, 1.2 * (e.scale ?? 1), e.z);
  if (sp.visible && gain > 0) hud.floatText(`+${gain}`, sp.x, sp.y, e.boss || _cashflowLeft > 0);
  _refreshHud();
}

// La recharge tourne en permanence (répits compris), seulement suspendue par
// la pause — comme tout le reste de la partie.
// Barre de vie des boss : une seule barre, cumulée s'il y en a plusieurs.
function _updateBossBar() {
  let hp = 0, max = 0, n = 0, type = null;
  for (const e of enemies.getEnemies()) {
    if (!e.boss || !e.alive) continue;
    hp += Math.max(0, e.hp); max += e.maxHP; n++; type ??= e.type;
  }
  if (!n) { hud.hideBossBar(); return; }
  hud.updateBossBar(VEILLEE.bossBarName(n, VEILLEE.enemyLabel[type]), hp / max);
}

function _tickAbilities(dt) {
  for (const a of _abilities) if (a.left > 0) a.left = Math.max(0, a.left - dt);
  if (_cashflowLeft > 0) {
    _cashflowLeft -= dt;
    if (_cashflowLeft <= 0) hud.setCashflowGlow(false);
  }
  hud.updateAbilityBar(_abilities.map(a => ({ left: a.left, max: a.st.cooldown })));
}

function _enemiesWithin(pos, radius) {
  const r2 = radius * radius;
  return enemies.getEnemies().filter(e => {
    if (!e.alive) return false;
    const dx = e.x - pos.x, dz = e.z - pos.z;
    return dx * dx + dz * dz <= r2;
  });
}

function _castAbility(slot) {
  const a = _abilities[slot];
  if (!a || _phase === 'over') return;
  const name = VEILLEE.abilityLabel[a.def.id];
  // Même refus que « signal insuffisant » : même famille de sens, pas de son de plus.
  if (a.left > 0) { hud.toast(VEILLEE.abilityRecharging(name, a.left)); playSfx('obs-refus'); return; }
  a.left = a.st.cooldown;
  const pos = getPlayer().position;
  const st  = a.st;

  if (a.def.id === 'impulse') {
    const dmg = st.damage * waveEnemyHP(_rank, Math.max(1, _waveIndex));
    let killed = 0;
    for (const e of _enemiesWithin(pos, st.radius)) {
      e.hp -= dmg * (1 - (e.shielded ?? 0)); // le bouclier du Porteur protège aussi de l'onde
      e.flash = 0.18;
      if (e.hp <= 0) { e.alive = false; _onKill(e); killed++; }
    }
    addCameraShake(0.3);
    if (killed >= 3) hud.toast(VEILLEE.multiKill(killed), 'gold'); // la salve qui nettoie un groupe se célèbre
  } else if (a.def.id === 'freeze') {
    for (const e of _enemiesWithin(pos, st.radius)) enemies.freezeEnemy(e, st.duration);
  } else if (a.def.id === 'overclock') {
    // Chaque tourelle touchée étincelle : on voit d'un coup d'œil qui est boostée.
    for (const t of towers.overclockTowers(pos, st.radius, st.boost, st.duration)) {
      fx.overclockSpark(t.mesh.position.x, t.mesh.position.z, a.def.color);
    }
    addCameraShake(0.12);
  } else if (a.def.id === 'cashflow') {
    _cashflowLeft = st.duration;
    _cashflowMult = st.mult;
    hud.toast(VEILLEE.cashflowOn(st.duration), 'gold');
    hud.setCashflowGlow(true); // le compteur de signal brille tant que tout rapporte double
    addCameraShake(0.1);
  } else if (a.def.id === 'freeze') {
    addCameraShake(0.15);
  }
  fx.abilityCast(a.def.id, pos.x, pos.z, a.def.color, st.radius);
  playSfx(`obs-${a.def.id}`);
}

// La caméra orbite autour du joueur : lui rendre son angle exact évite de lui
// replaquer la valeur par défaut en relâchant la touche.
function _setOverview(on) {
  if (on === _overview) return;
  _overview = on;
  if (on) {
    _phiBefore = getCamPhi();
    setCamPhi(OVERVIEW_PHI);
    setPhiRangeOverride(OVERVIEW_RANGE);
    setCamDistOverride(OVERVIEW_DIST);
  } else {
    setPhiRangeOverride(null);
    setCamDistOverride(null);
    if (_phiBefore !== null) setCamPhi(_phiBefore);
    _phiBefore = null;
  }
}

function _triggerSonar() {
  const drawn = sonar.trigger(_routes, getPlayer().position);
  // « en recharge » réutilise le refus des tourelles : même famille de sens.
  if (drawn < 0) { hud.toast(VEILLEE.sonarRecharging(sonar.cooldownLeft())); playSfx('obs-refus'); return; }
  playSfx('obs-sonar-emission'); // la pulsion part du joueur, qu'elle révèle ou non quelque chose
  if (drawn === 0) hud.toast(VEILLEE.sonarNothing);
}

window.addEventListener('keyup', e => {
  if (e.code === OVERVIEW_KEY) _setOverview(false);
  if (e.code !== 'Space' || !_veilleeMode) return;
  const brief = _spaceHeld >= 0 && _spaceHeld < PAUSE_HOLD;
  _spaceHeld = -1;
  _setHoldPause(false);
  if (!brief || isShopOpen || isAntennaOverlayOpen() || hud.isBranchChoiceOpen()) return;
  if (_phase === 'armed') _startWave();
  // Appeler la vague en avance paie le temps économisé : l'attente devient un pari.
  else if (_phase === 'break') {
    _signal += Math.round(_breakLeft * ECONOMY.earlyCall);
    _startWave();
  }
});

window.addEventListener('keydown', e => {
  if (e.code === OVERVIEW_KEY && _veilleeMode && !_paused()) { _setOverview(true); return; }
  if (e.repeat || !_veilleeMode || _paused()) return;
  if (e.code === 'ArrowRight') { _stepSpeed(1);  return; }
  if (e.code === 'ArrowLeft')  { _stepSpeed(-1); return; }
  if (e.code in ABILITY_KEYS) { _castAbility(ABILITY_KEYS[e.code]); return; }
  if (e.code === 'KeyQ') { _triggerSonar(); return; }
  if (e.code === 'Space') { _spaceHeld = 0; return; } // l'action part au relâchement
  if (e.code === 'KeyE') _interact();
});

// ── MANETTE ──────────────────────────────────────────────────────────────────
// Les boutons rejouent les touches du clavier plutôt que de dupliquer la
// logique : Croix = espace (appui bref : lancer/appeler la vague, maintenu :
// pause — Croix est déjà le saut, bloqué ici), R1 maintenu = vue d'ensemble
// (C), croix directionnelle = capacités (haut 1, droite 2, bas 3, gauche 4,
// dans le sens des aiguilles), R2/L2 = vitesse de jeu plus/moins (flèches droite/
// gauche au clavier). Rond = E, Triangle = Q et Start = Tab passent déjà par
// player.js. Un appui qui sert à un menu manette ouvert n'est pas
// relayé : sinon valider un choix avec Croix lançait aussi la vague.
const GP_PAD = [
  { button: 0,  code: 'Space',   hold: true },
  { button: 5,  code: 'KeyC',    hold: true },
  { button: 12, code: 'Digit1' },
  { button: 15, code: 'Digit2' },
  { button: 13, code: 'Digit3' },
  { button: 14, code: 'Digit4' },
  // hold : sans le keyup rejoué, une flèche resterait « enfoncée » pour player.js
  { button: 7,  code: 'ArrowRight', hold: true },
  { button: 6,  code: 'ArrowLeft',  hold: true },
];
const _gpDown = new Map(); // bouton → vrai s'il a été relayé au clavier

function _pollGamepad() {
  const gp = [...(navigator.getGamepads?.() ?? [])].find(g => g?.connected);
  if (!gp) return;
  if (gp.buttons.some(b => b.pressed)) hud.noteGamepadInput(); // la barre de capacités affiche alors les flèches
  for (const { button, code, hold } of GP_PAD) {
    const pressed = !!gp.buttons[button]?.pressed;
    if (pressed && !_gpDown.has(button)) {
      const relay = !isGamepadMenuActive();
      _gpDown.set(button, relay);
      if (relay) window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    } else if (!pressed && _gpDown.has(button)) {
      if (_gpDown.get(button) && hold) window.dispatchEvent(new KeyboardEvent('keyup', { code }));
      _gpDown.delete(button);
    }
  }
}

// Temps de jeu accéléré pour les retours qui doivent rester lisibles : un ennemi
// gelé, ralenti ou protégé porte un halo coloré, rafraîchi plusieurs fois par
// seconde (jamais une couleur d'instance : elle se multiplierait à celle de
// l'ennemi et le rendrait méconnaissable).
const HALO = { frozen: 0x8FE3FF, shielded: 0xFFC94D, slowed: 0xB07DFF };
function _statusHalos(dt) {
  _haloT += dt;
  if (_haloT < 0.05) return;
  _haloT = 0;
  for (const e of enemies.getEnemies()) {
    if (!e.alive) continue;
    const color = e.frozenLeft > 0 ? HALO.frozen : e.shielded > 0 ? HALO.shielded
                : e.slowLeft > 0 && e.slowMul < 1 ? HALO.slowed : 0;
    if (color) fx.flash(e.x, 0.7 * (e.scale ?? 1), e.z, color, e.def.size * (e.scale ?? 1) * 2.8, 0.11);
  }
}

// Un pas de combat de `cdt` secondes de jeu (déjà multiplié par COMBAT_SPEED et la
// vitesse choisie). Appelé plusieurs fois par image à grande vitesse.
function _stepCombat(cdt, playerPos) {
  _waveTime += cdt;

  _schedule.forEach(s => {
    if (s.spawned) return;
    if (_waveTime >= s.at) {
      s.spawned = true;
      enemies.spawnEnemy(s.route, s.type, s.hp, s.boss);
      fx.spawnPop(s.route.points[0].x, s.route.points[0].z, ENEMY_DEFS[s.type].core); // la porte « crache » l'ennemi
      if (s.boss) { hud.toast(VEILLEE.bossIncoming(VEILLEE.enemyLabel[s.type]), 'boss'); addCameraShake(0.25); }
      markEnemySeen(s.type); // débloque sa fiche dans la case « Ennemis » de l'antenne
      playSfxAt('obs-spawn', s.route.points[0].x, s.route.points[0].z);
    } else if (_waveTime >= s.at - ANNOUNCE_LEAD) {
      board.announceGate(s.route.gateSpoke); // purement visuel
      if (!s.announced) {
        s.announced = true; // le son, lui, ne part qu'une fois par apparition
        const pos = board.getGatePos(s.route.gateSpoke);
        if (pos) playSfxAt(s.boss ? 'obs-boss-annonce' : 'obs-porte-annonce', pos.x, pos.z);
      }
    }
  });

  // Ces trois états se recalculent à chaque pas plutôt que d'être mémorisés :
  // tuer le Porteur retire aussitôt le bouclier, perdre le Brouilleur recache
  // aussitôt le Spectre. C'est ce qui rend les priorités de tir lisibles.
  enemies.updateReveal(playerPos, towers.getJammerZones());
  enemies.updateShields();
  towers.applySabotage(enemies.getSaboteurs());

  enemies.updateEnemies(cdt, e => {
    _baseHP = Math.max(0, _baseHP - e.damage); // le Bruit coûte trois fois plus cher, un boss encore ×3
    _waveLeaks++;
    playSfx('obs-base-touchee');
    // Plus le coup est lourd (un Bruit = 3, un boss = 9), plus l'écran encaisse.
    const hit = Math.min(1, e.damage / 6);
    addCameraShake(0.25 + hit * 0.9);
    hud.hurtFlash(0.35 + hit * 0.65);
    hud.pulseStatus('bad');
    board.flashBase();
    fx.burst(board.getHub().x, board.getHub().z, 0xFF6B5A, 10 + Math.round(hit * 14), 5, 0.16);
    fx.ring(board.getHub().x, board.getHub().z, 0xFF6B5A, 1, 7 + hit * 8, 0.5);
    if (hit > 0.4) _hitStop = 0.1;
    _refreshHud();
    if (_baseHP <= 0) _endParty('defeat');
  });
  if (_phase === 'over') return;

  towers.updateTowers(cdt, enemies.getEnemies(), _onKill);
  enemies.sweepDead();

  // Mémoire du sonar : un tronçon devient « connu » dès qu'un ennemi le parcourt.
  for (const e of enemies.getEnemies()) sonar.markSeen(e.route, e.seg);

  if (_schedule.every(s => s.spawned) && enemies.getEnemies().length === 0) _endWave();
}

// Deux temps. Temps RÉEL : interface, caméra, effets visuels, halos — ce qu'on
// regarde doit rester fluide et lisible quelle que soit la vitesse. Temps de JEU
// (× la vitesse choisie) : recharges, butin, répit, combat.
export function update(dt) {
  if (!_veilleeMode) return;
  _pollGamepad();
  if (_spaceHeld >= 0) {
    _spaceHeld += dt;
    if (_spaceHeld >= PAUSE_HOLD && _phase !== 'over') _setHoldPause(true);
  }
  // Les effets continuent derrière un menu ou l'écran de fin (les éclats d'une
  // victoire retombent derrière le bilan) ; seule la pause maintenue les fige.
  if (!_holdPause) { fx.updateFx(dt); board.updateBaseRing(dt); }
  if (_paused()) return;

  const playerPos = getPlayer().position;
  let sdt = dt * TIME_STEPS[_speedIdx];
  if (_hitStop > 0) { _hitStop -= dt; sdt = 0; }

  // ── temps réel
  _updateBossBar();
  if (_shownSignal !== _signal) {
    const d = _signal - _shownSignal;
    _shownSignal = Math.abs(d) < 1 ? _signal : _shownSignal + d * Math.min(1, dt * 9);
    _refreshHud();
  }
  setListenerPosition(playerPos.x, playerPos.z); // pour le volume des sons positionnés
  _updateActionHint();
  if (towers.updateVisuals(dt) > 0) addCameraShake(0.12); // une tourelle qui touche le sol
  towers.updateCarry(playerPos, dt);
  _statusHalos(dt);
  enemies.tickFlash(dt);

  // ── temps de jeu
  _tickAbilities(sdt);
  sonar.update(sdt);
  // Le loot se ramasse hors combat aussi : il reste au sol entre deux vagues.
  loot.updateLoot(sdt, playerPos, (kind, value) => {
    if (kind === 'signal') { _signal += value; hud.toast(VEILLEE.lootSignal(value), 'gold'); playSfx('obs-loot-signal'); _refreshHud(); }
    else if (kind === 'fragment') { _fragmentsLooted += value; hud.toast(VEILLEE.lootFragment(_fragmentsLooted), 'gold'); playSfx('obs-loot-fragment'); }
    else                   { addDataFlat(value); hud.toast(VEILLEE.lootData(value), 'gold'); }
  });

  if (_phase === 'break') {
    // Les Capteurs ne défendent rien : ils financent la vague d'après. C'est le
    // pari économique, et il ne paie que si on survit jusque-là.
    const income = towers.signalYield() * sdt;
    if (income > 0) {
      _signal += income;
      _refreshHud();
      // Un tic par seconde tant qu'un Capteur rapporte, pas un son par frame :
      // au delta-time du jeu ce serait un bourdonnement continu, pas un « tic ».
      _sensorTick += sdt;
      if (_sensorTick >= 1) { _sensorTick -= 1; playSfx('obs-tic-capteur'); }
    } else {
      _sensorTick = 0;
    }
    _breakLeft -= sdt;
    hud.showPrompt(VEILLEE.breakPrompt(Math.max(0, _breakLeft)));
    if (_breakLeft <= 0) _startWave();
  }

  if (_phase !== 'wave') { board.updateGates(dt); return; }

  // Les drapeaux d'annonce se recalculent à chaque image — une porte ne clignote
  // que pour l'apparition à venir, jamais après. updateGates() passe APRÈS les
  // pas, sinon il écrirait l'opacité avant que les drapeaux soient posés.
  board.clearGateAnnounces();
  const total = sdt * COMBAT_SPEED;
  if (total > 0) {
    const steps = Math.ceil(total / SIM_STEP);
    for (let i = 0; i < steps && _phase === 'wave'; i++) _stepCombat(total / steps, playerPos);
  }
  board.updateGates(dt);
  if (_phase === 'wave') enemies.syncInstances();
}
