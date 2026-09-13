import * as THREE from 'three';
import { rr, isFreeSpot, scene, enableShadows, occupiedPositions } from './world.js';
import { activeHeightFn } from './levelManager.js';
import { npcs, openDialogueRaw, closeDialogue } from './npc.js';
import { openRunnerShop } from './minigames/runner/shop.js';
import { getVisitedLevels } from './idle.js';
import { CIRCUITS, getRecord, fmtLapTime, fmtScore } from './minigames/runner/circuits.js';

// ── CATALOGUE CIRCUITS ────────────────────────────────────────────────────────
const _BTN       = `background:rgba(255,255,255,.05);color:rgba(255,248,235,.85);border:1px solid rgba(255,255,255,.18);padding:9px 20px;cursor:pointer;font:200 17px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em;border-radius:1px;transition:background .2s`;
const _BTN_GHOST = `background:none;border:none;color:rgba(255,255,255,.3);padding:6px 16px;cursor:pointer;font:200 14px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em`;
const _col = html => `<div style="display:flex;flex-direction:column;gap:9px;align-items:center;">${html}</div>`;
const _btn = (id, s, l) => `<button id="${id}" style="${s}">${l}</button>`;
const _sub = t => `<div style="font:200 15px/1.8 'Helvetica Neue',sans-serif;color:rgba(255,255,255,.45);letter-spacing:.06em;margin-bottom:14px;">${t}</div>`;

// LEVELS[] index → circuit id  (-1 = pas encore de course pour ce level)
export const LEVEL_CIRCUIT = [1, -1, -1, 2, -1, 0, -1];
//                             0   1   2   3   4  5   6
// 0=LEVELS[0]=level1(forêt)=Forêt, 3=LEVELS[3]=level2/méduses=Océan, 5=LEVELS[5]=level5(ville)=Neon

function _discoveredCircuits() {
  const visited = new Set(getVisitedLevels());
  const ids     = new Set();
  LEVEL_CIRCUIT.forEach((cid, lvl) => { if (cid >= 0 && visited.has(lvl)) ids.add(cid); });
  return CIRCUITS.filter(d => ids.has(d.id));
}

// ── MENU FACTORY ──────────────────────────────────────────────────────────────
// Retourne openMain — une fonction qui ouvre le menu du Directeur pour ce level.
// circuitId : id du circuit de ce level (-1 = aucun)
// allDiscovered : true → affiche tous les circuits déjà découverts (levelAntenna)
function _makeMenu(circuitId, allDiscovered) {
  function openMain() {
    openDialogueRaw('DIRECTEUR DE COURSE', `
      ${_sub('Que veux-tu faire ?')}
      ${_col(
        _btn('m-circuits', _BTN,       'Circuits')      +
        _btn('m-upgrades', _BTN,       'Améliorations') +
        _btn('m-records',  _BTN,       'Records')       +
        _btn('m-close',    _BTN_GHOST, 'Retour')
      )}
    `, null);
    document.getElementById('m-circuits').addEventListener('click', openCircuits);
    document.getElementById('m-upgrades').addEventListener('click', () => { closeDialogue(); openRunnerShop(); });
    document.getElementById('m-records').addEventListener('click',  openRecords);
    document.getElementById('m-close').addEventListener('click',    closeDialogue);
  }

  function openCircuits() {
    const list = allDiscovered
      ? _discoveredCircuits()
      : circuitId >= 0 ? [CIRCUITS[circuitId]] : [];

    if (list.length === 0) {
      openDialogueRaw('DIRECTEUR DE COURSE', `
        ${_sub('Aucune course disponible ici pour l\'instant.')}
        ${_col(_btn('c-back', _BTN_GHOST, '← Retour'))}
      `, null);
      document.getElementById('c-back').addEventListener('click', openMain);
      return;
    }

    const buttons = list.map(c => _btn(`c-${c.id}`, _BTN, c.name)).join('') +
                    _btn('c-back', _BTN_GHOST, '← Retour');
    openDialogueRaw('DIRECTEUR DE COURSE', `
      ${_sub(allDiscovered ? 'Circuits découverts.' : 'Circuit de ce lieu.')}
      ${_col(buttons)}
    `, null);
    list.forEach(c => {
      document.getElementById(`c-${c.id}`).addEventListener('click', () => {
        closeDialogue(); window._runnerCircuit = c.id; window._loadLevel?.(7);
      });
    });
    document.getElementById('c-back').addEventListener('click', openMain);
  }

  function openRecords() {
    const list = _discoveredCircuits();
    const rows = list.map(c => {
      const r = getRecord(c.id);
      // Le meilleur tour n'a de sens que sur un circuit qui se joue aux tours.
      const lap = c.mode === 'laps'
        ? `<div style="font-size:.9em;opacity:.7">meilleur tour ${fmtLapTime(r.bestLap)}</div>` : '';
      return `<div style="margin-top:10px">${c.name}</div>
        <div style="font-size:1.4em;color:rgba(255,248,235,.9)">${fmtScore(c.id, r.score)}</div>${lap}`;
    }).join('');

    openDialogueRaw('DIRECTEUR DE COURSE', `
      ${_sub(rows ? 'Tes meilleurs scores.' : 'Aucun circuit découvert.')}
      <div style="font:200 14px/1.9 'Helvetica Neue',sans-serif;color:rgba(255,248,235,.5);
        letter-spacing:.05em;margin-bottom:16px;text-align:center;">${rows}</div>
      ${_col(_btn('r-back', _BTN_GHOST, '← Retour'))}
    `, null);
    document.getElementById('r-back').addEventListener('click', openMain);
  }

  return openMain;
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
// opts.allDiscovered : true → mode levelAntenna (tous circuits visités)
// opts.cx/cz/boundR  : contraintes de zone pour le placement aléatoire
// opts.x/z           : position fixe (skip le placement aléatoire)
export function makeDirector(circuitId, opts = {}) {
  let x = opts.x, z = opts.z;
  if (x == null) {
    const cx = opts.cx ?? 0, cz = opts.cz ?? 0, maxR = opts.boundR ?? 52;
    let attempts = 0;
    do {
      x = cx + rr(-maxR, maxR);
      z = cz + rr(-maxR, maxR);
      attempts++;
    } while (!isFreeSpot(x, z, 6) && attempts < 60);
  }

  const g = _buildMesh();
  g.position.set(x, activeHeightFn(x, z), z);
  g.rotation.y = Math.atan2(-x, -z);
  scene.add(g);
  enableShadows(g);
  occupiedPositions.push({ x, z });

  const openMain = _makeMenu(circuitId ?? -1, opts.allDiscovered ?? false);
  const npc = {
    mesh: g, name: 'DIRECTEUR DE COURSE',
    lines: [], lineIndex: 0,
    type: 'immobile', visible: true,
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
