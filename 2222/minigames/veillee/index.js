import { getPlayer, setCamPhi, getCamPhi, setPhiRangeOverride, setCamDistOverride,
         setJumpBlocked, setPlayerFrozen } from '../../player.js';
import { isShopOpen, showFlash, addDataFlat } from '../../idle.js';
import { playSfx, playSfxAt, playSfxAtDelayed, setListenerPosition } from '../../audio/sfx.js';
import { isAntennaOverlayOpen } from '../../antenna.js';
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
} from './defs.js';
import * as board   from './board.js';
import * as enemies from './enemies.js';
import * as towers  from './towers.js';
import * as hud     from './hud.js';
import * as sonar   from './sonar.js';
import * as loot    from './loot.js';

export { TOWER_DEFS } from './towers.js';         // antenna.js n'a qu'un module à connaître
export { getVeilleeRank, setVeilleeRank } from './defs.js'; // pour saveManager.js
export { waveCount, routeCount } from './defs.js'; // aperçu de difficulté dans le menu de sélection (antenna.js)
export { hasSeenEnemy, getSeenEnemies, setSeenEnemies, ENEMY_DEFS } from './defs.js';
export { getZone, ZONES } from './defs.js'; // case « Ennemis » (antenna.js)

const ANNOUNCE_LEAD = 1.6; // préavis de la porte avant qu'elle lâche un ennemi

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
const OVERVIEW_DIST  = 30;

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
let _baseHP   = 0;
let _baseMax  = 0;
let _waveEarned = 0;       // signal gagné dans la vague courante, pour le bonus base intacte
let _waveLeaks  = 0;
let _heldTower  = null;    // def de TOWER_DEFS en cours de transport
let _sensorTick = 0;       // accumulateur du tic sonore des Capteurs, remis à zéro chaque seconde
let _spaceHeld  = -1;      // durée de l'appui en cours sur espace, -1 = relâché
let _holdPause  = false;

export function isVeilleeMode() { return _veilleeMode; }

// Les libellés lisibles vivent dans dialogues.js, pas dans defs.js.
export function towerLabel(def) { return VEILLEE.towerLabel[def.id] ?? def.id; }
export function getSignal()     { return _signal; }

// Un menu ouvert met la partie en pause : rien ne doit avancer dans le dos du joueur.
function _paused() { return _holdPause || isShopOpen || isAntennaOverlayOpen() || hud.isBranchChoiceOpen(); }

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
  hud.setStatus(VEILLEE.statusHud(_signal, _waveIndex, waveCount(_rank), _baseHP, _baseMax));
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
  _baseMax  = baseMaxHP(_rank);
  _baseHP   = _baseMax;
  _waveIndex = 0;
  _waveTime = 0;
  _sensorTick = 0;
  _schedule.length = 0;
  enemies.resetEnemies();
  towers.clearBeams();
  sonar.reset(); // la mémoire des tronçons ne survit pas à une partie
  loot.clearLoot();
  board.clearGateAnnounces();
  board.setBoardVisible(true);
  hud.showFrame();
  hud.showPrompt(VEILLEE.startPrompt);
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
  hud.setAction(VEILLEE.carrying(towerLabel(def)));
  _refreshHud();
  return true;
}

function _applyUpgrade(t, price, branch) {
  _signal -= price;
  towers.upgradeTower(t, branch);
  showFlash(VEILLEE.upgraded(towerLabel(t.def), t.level), true);
  playSfx('obs-upgrade-ok');
  _refreshHud();
}

function _tryUpgrade(t) {
  if (t.level >= TOWER_MAX_LEVEL) { showFlash(VEILLEE.upgradeMaxed(towerLabel(t.def))); playSfx('obs-upgrade-max'); return; }
  const price = upgradePrice(t.def, t.level);
  if (_signal < price) { showFlash(VEILLEE.notEnough); playSfx('obs-refus'); return; }

  // Chaque amélioration rouvre le choix de voie (cf towers.js/needsBranchChoice) —
  // c'est lui qui fait la différence entre deux défenses de même coût, et on
  // peut s'y reprendre à chaque niveau plutôt que se figer une fois pour toutes.
  if (towers.needsBranchChoice(t)) {
    const options = t.def.branches.map(id => ({
      id,
      label:  VEILLEE.branchLabel[id],
      effect: VEILLEE.branchEffect[id],
    }));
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
    hud.setAction(board.freeNodeNear(pos)
      ? VEILLEE.placeHere(towerLabel(_heldTower))
      : VEILLEE.carrying(towerLabel(_heldTower)));
    return;
  }
  const t = towers.towerNear(pos);
  if (!t) { hud.clearAction(); return; }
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
        hp:      Math.max(1, Math.round(baseHP * def.hpMul)),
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
  if (_waveLeaks === 0 && _waveEarned > 0) {
    _signal += Math.round(_waveEarned * ECONOMY.intactBonus);
  }
  if (_waveIndex >= waveCount(_rank)) { _endParty('victory'); return; }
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
    // La progression n'avance que si c'est le rang courant qui vient d'être
    // battu — rejouer un rang déjà tenu (menu de sélection, antenna.js) est
    // gratuit pour s'entraîner, ni avance ni recule la difficulté.
    if (_rank === getVeilleeRank()) setVeilleeRank(_rank + 1);
    hud.showPrompt(VEILLEE.victory(gain, getVeilleeRank()));
    playSfx('obs-victoire');
  } else {
    hud.showPrompt(VEILLEE.defeat);
    playSfx('obs-defaite');
  }
  _refreshHud();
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
  if (drawn < 0) { showFlash(VEILLEE.sonarRecharging(sonar.cooldownLeft())); playSfx('obs-refus'); return; }
  playSfx('obs-sonar-emission'); // la pulsion part du joueur, qu'elle révèle ou non quelque chose
  if (drawn === 0) showFlash(VEILLEE.sonarNothing);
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
  if (e.code === 'KeyQ') { _triggerSonar(); return; }
  if (e.code === 'Space') { _spaceHeld = 0; return; } // l'action part au relâchement
  if (e.code === 'KeyE') _interact();
});

export function update(dt) {
  if (!_veilleeMode) return;
  if (_spaceHeld >= 0) {
    _spaceHeld += dt;
    if (_spaceHeld >= PAUSE_HOLD && _phase !== 'over') _setHoldPause(true);
  }
  if (_paused()) return;
  const playerPos = getPlayer().position;
  setListenerPosition(playerPos.x, playerPos.z); // pour le volume des sons positionnés
  _updateActionHint();
  sonar.update(dt);
  // Le loot se ramasse hors combat aussi : il reste au sol entre deux vagues.
  loot.updateLoot(dt, playerPos, (kind, value) => {
    if (kind === 'signal') { _signal += value; showFlash(VEILLEE.lootSignal(value), true); playSfx('obs-loot-signal'); _refreshHud(); }
    else                   { addDataFlat(value); showFlash(VEILLEE.lootData(value), true); }
  });

  if (_phase === 'break') {
    // Les Capteurs ne défendent rien : ils financent la vague d'après. C'est le
    // pari économique, et il ne paie que si on survit jusque-là.
    const income = towers.signalYield() * dt;
    if (income > 0) {
      _signal += income;
      _refreshHud();
      // Un tic par seconde tant qu'un Capteur rapporte, pas un son par frame :
      // au delta-time du jeu ce serait un bourdonnement continu, pas un « tic ».
      _sensorTick += dt;
      if (_sensorTick >= 1) { _sensorTick -= 1; playSfx('obs-tic-capteur'); }
    } else {
      _sensorTick = 0;
    }
    _breakLeft -= dt;
    hud.showPrompt(VEILLEE.breakPrompt(Math.max(0, _breakLeft)));
    if (_breakLeft <= 0) _startWave();
  }

  if (_phase !== 'wave') { board.updateGates(dt); return; }

  _waveTime += dt;

  // Les drapeaux d'annonce se recalculent à chaque frame — une porte ne clignote
  // que pour l'apparition à venir, jamais après. updateGates() doit passer APRÈS,
  // sinon il écrirait l'opacité avant que les drapeaux de la frame soient posés.
  board.clearGateAnnounces();
  _schedule.forEach(s => {
    if (s.spawned) return;
    if (_waveTime >= s.at) {
      s.spawned = true;
      enemies.spawnEnemy(s.route, s.type, s.hp);
      markEnemySeen(s.type); // débloque sa fiche dans la case « Ennemis » de l'antenne
      playSfxAt('obs-spawn', s.route.points[0].x, s.route.points[0].z);
    } else if (_waveTime >= s.at - ANNOUNCE_LEAD) {
      board.announceGate(s.route.gateSpoke); // purement visuel, retriggeré chaque frame par design
      if (!s.announced) {
        s.announced = true; // le son, lui, ne part qu'une fois par apparition
        const pos = board.getGatePos(s.route.gateSpoke);
        if (pos) playSfxAt('obs-porte-annonce', pos.x, pos.z);
      }
    }
  });
  board.updateGates(dt);

  // Ces trois états se recalculent à chaque frame plutôt que d'être mémorisés :
  // tuer le Porteur retire aussitôt le bouclier, perdre le Brouilleur recache
  // aussitôt le Spectre. C'est ce qui rend les priorités de tir lisibles.
  enemies.updateReveal(playerPos, towers.getJammerZones());
  enemies.updateShields();
  towers.applySabotage(enemies.getSaboteurs());

  enemies.updateEnemies(dt, e => {
    _baseHP = Math.max(0, _baseHP - e.def.damage); // le Bruit coûte trois fois plus cher
    _waveLeaks++;
    playSfx('obs-base-touchee');
    _refreshHud();
    if (_baseHP <= 0) _endParty('defeat');
  });
  if (_phase === 'over') return;

  towers.updateTowers(dt, enemies.getEnemies(), e => {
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
    const gain = enemyReward(e.maxHP ?? 0, _rank);
    _signal     += gain;
    _waveEarned += gain;
    _refreshHud();
  });
  enemies.sweepDead();

  // Mémoire du sonar : un tronçon devient « connu » dès qu'un ennemi le parcourt.
  for (const e of enemies.getEnemies()) sonar.markSeen(e.route, e.seg);

  if (_schedule.every(s => s.spawned) && enemies.getEnemies().length === 0) _endWave();

  enemies.syncInstances();
}
