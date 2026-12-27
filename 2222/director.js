import * as THREE from 'three';
import { rr, isFreeSpot, scene, enableShadows, occupiedPositions } from './world.js';
import { activeHeightFn } from './levelManager.js';
import { npcs, closeDialogue } from './npc.js';
import { getVisitedLevels } from './idle.js';
import { CIRCUITS } from './minigames/runner/circuits.js';
import { openRaceLobby, hasMetDirector, markDirectorMet } from './raceLobby.js';
import { LV } from './levelIds.js';

// LEVELS[] index → circuit id  (-1 = pas encore de course pour ce level)
export const LEVEL_CIRCUIT = [1, 2, 4, 5, 3, 0, 6];
//                             0  1  2  3  4  5  6
// 0=LEVELS[0]=forest(forêt)=Forêt, 1=LEVELS[1]=ocean(océan)=Océan,
// 2=LEVELS[2]=mountains=Montagne, 3=LEVELS[3]=space(espace)=Espace,
// 4=LEVELS[4]=desert(désert)=Désert, 5=LEVELS[5]=city(ville)=Neon,
// 6=LEVELS[6]=island=Lagon

function _discoveredCircuits() {
  const visited = new Set(getVisitedLevels());
  const ids     = new Set();
  LEVEL_CIRCUIT.forEach((cid, lvl) => { if (cid >= 0 && visited.has(lvl)) ids.add(cid); });
  return CIRCUITS.filter(d => ids.has(d.id));
}

// ── LOBBY ─────────────────────────────────────────────────────────────────────

// Première rencontre : le lobby s'ouvre sur la tuile TUTO, l'explication des circuits en rail
// (raceLobby.js, railTutoHtml ; 04/11 : un dialogue était trop étroit pour elle).
function _makeMenu(circuitId) {
  const lobby = _makeLobby(circuitId);
  return () => {
    const first = !hasMetDirector();
    markDirectorMet();
    lobby(first);
  };
}

// Retourne l'ouverture du lobby des courses pour ce level (raceLobby.js) : tous
// les circuits du catalogue, les non découverts verrouillés, celui du lieu
// présélectionné. Un nouveau niveau apporte une course, on peut toujours refaire
// les précédentes. Remplace le menu en dialogue (Circuits / Améliorations /
// Records) le 15/10 : les records sont dans le lobby. Les améliorations de course
// sont parties au mécano le 28/10 (ECONOMIE.md, en attente).
// circuitId : id du circuit de ce level (-1 = aucun, levelAntenna)
function _makeLobby(circuitId) {
  return (tuto = false) => {
    closeDialogue();
    const unlocked = new Set(_discoveredCircuits().map(c => c.id));
    if (circuitId >= 0) unlocked.add(circuitId);
    openRaceLobby({
      circuits: CIRCUITS,
      unlocked,
      first: circuitId,
      tuto,
      buildPortrait: _buildMesh,
      onLaunch: c => { window._runnerCircuit = c.id; window._loadLevel?.(LV.RUNNER); },
    });
  };
}

// ── MESH ──────────────────────────────────────────────────────────────────────
function _buildMesh() {
  const g           = new THREE.Group();
  const suitMat     = new THREE.MeshPhongMaterial({ color: 0x090B1C, shininess: 55,  flatShading: true });
  const metalMat    = new THREE.MeshPhongMaterial({ color: 0x141428, shininess: 120, flatShading: true });
  const cyanGlow    = new THREE.MeshBasicMaterial({ color: 0x00EEFF });
  const vioGlow     = new THREE.MeshBasicMaterial({ color: 0x8800FF });
  const outlineCyan = new THREE.MeshBasicMaterial({ color: 0x00FFFF, side: THREE.BackSide });
  const outlineVio  = new THREE.MeshBasicMaterial({ color: 0xAA00FF, side: THREE.BackSide });

  const addOutline = (geo, mat, pos, scl = 1.12) => {
    const m = new THREE.Mesh(geo, mat); m.position.copy(pos); m.scale.setScalar(scl); g.add(m);
  };

  const legGeo = new THREE.BoxGeometry(0.24, 0.72, 0.22);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, suitMat); leg.position.set(s * 0.18, 0.36, 0); g.add(leg);
    addOutline(legGeo, outlineCyan, leg.position);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.50, 0.24), cyanGlow);
    stripe.position.set(s * 0.305, 0.44, 0); g.add(stripe);
  }
  for (const s of [-1, 1]) {
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.13, 0.36),
      new THREE.MeshPhongMaterial({ color: 0x060611, shininess: 140 }));
    shoe.position.set(s * 0.18, 0.065, 0.07); g.add(shoe);
  }
  const torsoGeo = new THREE.BoxGeometry(0.58, 0.70, 0.34);
  const torso    = new THREE.Mesh(torsoGeo, suitMat); torso.position.y = 1.05; g.add(torso);
  addOutline(torsoGeo, outlineVio, torso.position, 1.10);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.04, 0.36), cyanGlow); chest.position.y = 1.26; g.add(chest);
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.07, 0.025), vioGlow); badge.position.set(0.20, 1.12, 0.18); g.add(badge);

  const shGeo  = new THREE.BoxGeometry(0.25, 0.20, 0.38);
  const armGeo = new THREE.BoxGeometry(0.18, 0.50, 0.18);
  for (const s of [-1, 1]) {
    const sh  = new THREE.Mesh(shGeo, metalMat); sh.position.set(s * 0.41, 1.36, 0); g.add(sh);
    addOutline(shGeo, outlineCyan, sh.position, 1.14);
    const arm = new THREE.Mesh(armGeo, suitMat); arm.position.set(s * 0.42, 1.00, 0); g.add(arm);
    addOutline(armGeo, outlineCyan, arm.position);
  }
  const helmetGeo = new THREE.BoxGeometry(0.50, 0.50, 0.46);
  const helmet    = new THREE.Mesh(helmetGeo, new THREE.MeshPhongMaterial({ color: 0x08091A, shininess: 160 }));
  helmet.position.y = 1.80; g.add(helmet);
  addOutline(helmetGeo, outlineCyan, helmet.position, 1.13);
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.48), metalMat); ridge.position.set(0, 2.06, 0); g.add(ridge);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.09, 0.025), cyanGlow); visor.position.set(0, 1.80, 0.24); g.add(visor);
  const rod   = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.1, 5),
    new THREE.MeshPhongMaterial({ color: 0x1A1A30, shininess: 60 }));
  rod.position.set(0.52, 1.08, 0); rod.rotation.z = -0.18; g.add(rod);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 4), cyanGlow); tip.position.set(0.72, 1.68, 0); g.add(tip);

  return g;
}

// ── FACTORY ───────────────────────────────────────────────────────────────────
// circuitId : id du circuit de ce level, -1 = aucun, ou null pour levelAntenna
// opts.near           : true → proche du spawn (règle du 28/09 : le directeur
//                        doit être proche, le jukebox loin — cf makeJukebox
//                        opts.far). Poignée de points proches d'abord (comme
//                        le jukebox par défaut), pas un rayon aléatoire serré
//                        seul — celui-ci peut épuiser ses tentatives et finir
//                        sur une position pas vraiment libre si le spawn est
//                        encombré (1er essai, purement boundR, "n'a pas eu
//                        l'air de marcher").
// opts.cx/cz/boundR  : contraintes de zone pour le placement aléatoire large
// opts.x/z           : position fixe (skip le placement aléatoire)
const _NEAR_SPOTS = [[13, -12], [-13, -12], [13, 12], [-13, 12], [18, 0], [-18, 0]];
const _NEAR_MIN_R  = 12; // le repli aléatoire ne doit pas retomber collé au spawn

export function makeDirector(circuitId, opts = {}) {
  let x = opts.x, z = opts.z;
  const cx = opts.cx ?? 0, cz = opts.cz ?? 0;
  if (x == null && opts.near) {
    for (const [dx, dz] of _NEAR_SPOTS) {
      if (isFreeSpot(cx + dx, cz + dz, 6)) { x = cx + dx; z = cz + dz; break; }
    }
  }
  if (x == null) {
    // Repli si aucun des points proches n'était libre : encore relativement
    // proche (20) plutôt que le grand rayon par défaut (52), sinon "near"
    // perdrait tout son sens dans le pire cas.
    const maxR = opts.boundR ?? (opts.near ? 20 : 52);
    let attempts = 0;
    do {
      x = cx + rr(-maxR, maxR);
      z = cz + rr(-maxR, maxR);
      attempts++;
    } while ((!isFreeSpot(x, z, 6) || (opts.near && Math.hypot(x - cx, z - cz) < _NEAR_MIN_R)) && attempts < 60);
  }

  const g = _buildMesh();
  g.position.set(x, activeHeightFn(x, z), z);
  g.rotation.y = Math.atan2(-x, -z);
  scene.add(g);
  enableShadows(g);
  occupiedPositions.push({ x, z });

  const openMain = _makeMenu(circuitId ?? -1);
  const npc = {
    mesh: g, name: 'DIRECTEUR DE COURSE', who: 'directeur',
    lines: [], lineIndex: 0,
    type: 'immobile', visible: true, hitR: 0.5,
    gameModule: null, raceState: null, pacteState: null,
    customOpen: openMain,
  };
  npcs.push(npc);

  return {
    npc,
    dispose() {
      g.traverse(c => {
        if (!c.isMesh) return;
        if (c.geometry) c.geometry.dispose();
        [].concat(c.material).forEach(m => m.dispose());
      });
      scene.remove(g);
      const i = npcs.indexOf(npc);
      if (i >= 0) npcs.splice(i, 1);
    },
  };
}
