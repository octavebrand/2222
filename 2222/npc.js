import * as THREE from 'three';
import { scene, rr, enableShadows, occupiedPositions } from './world.js';
import { activeHeightFn, currentLevel } from './levelManager.js';
import { getPlayer } from './player.js';
import * as race  from './minigames/race.js';
import * as pacte from './minigames/pacte.js';
import { isShopOpen, markSphereLoreSeen, isSphereLoreSeen, markSonarCollected } from './idle.js';
import { SPHERE_GIFT } from './mecano.js';
import { giveGift } from './inventory.js';
import { toastMaterials } from './materialToast.js';
import { closeShop }  from './shop.js';
import { DIALOGUES, SPHERE_ROUGE_LINES, SPHERE_CADEAU, MISC } from './dialogues.js';
import { playHoverClick, playValidateClick } from './audio/sfx.js';
import { LV } from './levelIds.js';
import { isCinematicPlaying } from './cinematics/index.js';

// ── DIALOGUE UI ───────────────────────────────────────────────────────────────
const dialogueEl     = document.getElementById('dialogue');
const dialogueNameEl = document.getElementById('dialogue-name');
const dialogueTextEl = document.getElementById('dialogue-text');
const proximityHint  = document.getElementById('proximity-hint');
const dialogueCloseEl = document.getElementById('dialogue-close');
dialogueCloseEl.addEventListener('click', () => (_seq ? _seqNext() : closeDialogue()));

// Hover sur les boutons de menus (Directeur, pacte, sphère rouge) — un seul
// point de branchement puisque tous passent par openDialogueRaw().
let _lastHoverBtn = null;
dialogueTextEl.addEventListener('mouseover', e => {
  const btn = e.target.closest('button');
  if (btn && btn !== _lastHoverBtn) playHoverClick();
  _lastHoverBtn = btn;
});
dialogueTextEl.addEventListener('mouseleave', () => { _lastHoverBtn = null; });
dialogueTextEl.addEventListener('click', e => {
  if (e.target.closest('button')) playValidateClick();
});

let dialogueOpen           = false;
let nearbyNPC              = null;
let _dialogueCloseCallback = null;
let _typewriterIv          = null;   // intervalle courant — stopé si closeDialogue() est appelé manuellement
let _autoCloseTo           = null;   // fermeture différée — sinon un E manuel laisse un timer orphelin qui coupe le dialogue suivant
let _dialogueOpenTime      = 0;
let _seq                   = null;   // répliques enchaînées : { lines, i }
export const npcs = [];

// ── ÉTAT GLOBAL ───────────────────────────────────────────────────────────────
export let danceMode = false;
export function setDanceMode(v) { danceMode = v; }

export function setLevelCallbacks(_next, _prev) { }

export function openDialogue(npc) {
  if (dialogueOpen) return;
  _cancelAutoClose();
  dialogueOpen = true;
  _dialogueOpenTime = performance.now();
  dialogueNameEl.textContent = npc.name;
  dialogueTextEl.textContent = '';
  dialogueEl.classList.add('visible');
  proximityHint.classList.remove('visible');
  _type(npc.lines[npc.lineIndex++ % npc.lines.length], () => scheduleAutoClose(3000, npc.onDialogueEnd));
}

function _type(txt, onTyped) {
  let i = 0;
  dialogueTextEl.textContent = '';
  _typewriterIv = setInterval(() => {
    dialogueTextEl.textContent += txt[i++];
    if (i >= txt.length) {
      clearInterval(_typewriterIv);
      _typewriterIv = null;
      onTyped();
    }
  }, 38);
}

// Plusieurs répliques d'affilée : chacune passe seule après un temps de lecture, ou avec E (qui finit d'abord d'écrire
// celle en cours). onClose : une fois la boîte fermée, quelle que soit la façon.
export function openDialogueSequence(name, lines, onClose) {
  openDialogueRaw(name, '', onClose);
  _seq = { lines, i: -1 };
  _seqNext();
}
function _seqNext() {
  _cancelAutoClose();
  const s = _seq, last = () => s.i === s.lines.length - 1;
  const typed = () => {
    _autoCloseTo = setTimeout(_seqNext, Math.max(2400, s.lines[s.i].length * 45));
  };
  if (_typewriterIv) {
    clearInterval(_typewriterIv); _typewriterIv = null;
    dialogueTextEl.textContent = s.lines[s.i];
    typed();
    return;
  }
  if (last()) { closeDialogue(); return; }
  s.i++;
  dialogueCloseEl.textContent = last() ? MISC.dialogueClose : MISC.dialogueNext;
  _type(s.lines[s.i], typed);
}

// Ouvre la boîte avec du HTML libre (pour les mini-jeux)
export function openDialogueRaw(name, html, onClose) {
  if (_typewriterIv) { clearInterval(_typewriterIv); _typewriterIv = null; }
  dialogueNameEl.textContent = name;
  dialogueTextEl.innerHTML   = html;
  _lastHoverBtn              = null;
  _dialogueCloseCallback     = onClose ?? null;
  _cancelAutoClose();
  _dialogueOpenTime = performance.now();
  if (!dialogueOpen) {
    dialogueOpen = true;
    dialogueEl.classList.add('visible');
    proximityHint.classList.remove('visible');
  }
}

function _cancelAutoClose() {
  if (_autoCloseTo) { clearTimeout(_autoCloseTo); _autoCloseTo = null; }
}

// Ferme le dialogue courant après `ms`. Annulé par toute ouverture/fermeture
// intermédiaire, donc ne peut jamais couper un dialogue ouvert plus tard.
export function scheduleAutoClose(ms, onEnd) {
  _cancelAutoClose();
  _autoCloseTo = setTimeout(() => {
    _autoCloseTo = null;
    closeDialogue();
    if (onEnd) onEnd();
  }, ms);
}

export function closeDialogue() {
  _cancelAutoClose();
  if (_typewriterIv) { clearInterval(_typewriterIv); _typewriterIv = null; }
  if (_seq) { _seq = null; dialogueCloseEl.textContent = MISC.dialogueClose; }
  dialogueEl.classList.remove('visible');
  dialogueOpen = false;
  const cb = _dialogueCloseCallback;
  _dialogueCloseCallback = null;
  if (cb) cb();
}

window.addEventListener('keydown', e => {
  if (e.code === 'KeyE' && !e.repeat) {
    if (isShopOpen) { closeShop(); return; }
    if (dialogueOpen) {
      if (performance.now() - _dialogueOpenTime > 250) { if (_seq) _seqNext(); else closeDialogue(); }
      return;
    }
    if (nearbyNPC && !isCinematicPlaying()) {
      // Rencontre notée par lieu : la fiche de la carte du voyage liste les personnages croisés (`who`).
      if (nearbyNPC.who) markSonarCollected(`met:${currentLevel}:${nearbyNPC.who}`);
      if (nearbyNPC.customOpen) nearbyNPC.customOpen();
      else openDialogue(nearbyNPC);
    }
  }
});

export function updateNPCProximity() {
  const player    = getPlayer();
  const TALK_DIST = 4.5;
  // Le plus proche, pas le premier de la liste : la machine à capsules est à 3,2 u de la radio.
  nearbyNPC = null;
  let best = Infinity;
  for (const npc of npcs) {
    if (!npc.visible) continue;
    if (npc.raceState  === 'racing')   continue;
    if (npc.pacteState === 'active')   continue;
    const dx = player.position.x - npc.mesh.position.x;
    const dz = player.position.z - npc.mesh.position.z;
    const d = Math.sqrt(dx*dx + dz*dz);
    if (d < best && d < (npc.talkR ?? TALK_DIST)) { best = d; nearbyNPC = npc; }
  }
  if (!dialogueOpen) {
    if (nearbyNPC) proximityHint.classList.add('visible');
    else           proximityHint.classList.remove('visible');
  }
}

// ── HITBOX ────────────────────────────────────────────────────────────────────
// Relue à chaque pas de la sonde (player.js) autour de mesh.position, donc elle suit les PNJ
// qui errent ou pivotent vers le joueur. hitR = cercle ; hitBox = [demi-largeur, demi-profondeur]
// orientée par mesh.rotation.y. Sans l'un ni l'autre, traversable (capteurs invisibles, portes,
// essaim). Garder hitR + 0,62 (rayon de la sonde) sous TALK_DIST (ou sous le
// `talkR` du PNJ, sa propre portée de dialogue), sinon on ne peut plus lui parler.
// Le mécano a sa propre boîte (collision.js).
export function resolveNPCs(px, pz, radius) {
  for (const npc of npcs) {
    if (!npc.visible || npc.raceState === 'racing' || npc.pacteState === 'active') continue;
    const p = npc.mesh.position, dx = px - p.x, dz = pz - p.z;
    if (npc.hitR) {
      const min = npc.hitR + radius, d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      if (d2 === 0) { px = p.x + min; continue; }
      const d = Math.sqrt(d2);
      px = p.x + dx / d * min; pz = p.z + dz / d * min;
    } else if (npc.hitBox) {
      const [hw, hd] = npc.hitBox, c = Math.cos(npc.mesh.rotation.y), s = Math.sin(npc.mesh.rotation.y);
      let lx = dx * c - dz * s, lz = dx * s + dz * c;
      const qx = Math.max(-hw, Math.min(hw, lx)), qz = Math.max(-hd, Math.min(hd, lz));
      const ex = lx - qx, ez = lz - qz, e2 = ex * ex + ez * ez;
      if (e2 >= radius * radius) continue;
      if (e2 === 0) {
        if (hw - Math.abs(lx) < hd - Math.abs(lz)) lx = (lx < 0 ? -1 : 1) * (hw + radius);
        else lz = (lz < 0 ? -1 : 1) * (hd + radius);
      } else {
        const e = Math.sqrt(e2);
        lx = qx + ex / e * radius; lz = qz + ez / e * radius;
      }
      px = p.x + lx * c + lz * s; pz = p.z - lx * s + lz * c;
    }
  }
  return { x: px, z: pz };
}


// ── BOULE ROUGE ───────────────────────────────────────────────────────────────
// Sonde de reconnaissance envoyée avant la reviabilisation du monde, hors service
// depuis — elle erre de niveau en niveau. levelIndex sélectionne sa réplique
// (SPHERE_ROUGE_LINES, dialogues.js) et marque son fil narratif comme vu.
// Le mini-jeu de course-poursuite (race.js) ne se déclenche que sur ocean —
// ailleurs elle ne fait que parler (retirée du planétarium le 13/11).
const RACE_ENABLED_LEVELS = [LV.OCEAN];
export function makeRedBall(x, z, levelIndex) {
  const g       = new THREE.Group();
  const ballMat = new THREE.MeshPhongMaterial({
    color: 0xFF2200, emissive: 0xFF1100, emissiveIntensity: 1.2, flatShading: true,
  });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 1), ballMat);
  g.add(mesh);
  const ballLight = new THREE.PointLight(0xFF3300, 3, 15);
  g.add(ballLight);
  g.position.set(x, activeHeightFn(x, z) + 0.8, z);
  scene.add(g);
  occupiedPositions.push({ x, z });

  const npc = {
    mesh: g, ballMat, ballLight,
    name: 'Sphère Rouge', who: 'sphere',
    lines: SPHERE_ROUGE_LINES[levelIndex] ?? ['...'],
    lineIndex: 0,
    type: 'wanderer', hitR: 0.7,
    visible: true,
    targetX: rr(-60, 60),
    targetZ: rr(-60, 60),
    speed: rr(0.5, 4),
    nextDirChange: rr(2, 5),
    gameModule: null,
    raceState: null, fogState: null, pacteState: null,
  };
  race.init(npc);
  npc.gameModule    = race;
  // Rencontre comptée dès l'ouverture : onDialogueEnd ne part qu'à la fermeture
  // automatique, pas quand on ferme avec E (la forêt en dépend : cf. interception).
  // Première rencontre dans ce niveau : quelques spores pour le mécano (ECONOMIE.md).
  // Créditées dès l'ouverture (une partie quittée au milieu ne les perd pas), annoncées une fois qu'elle a fini de parler.
  npc.customOpen    = () => {
    if (dialogueOpen) return;
    if (isSphereLoreSeen(levelIndex)) { openDialogue(npc); return; }
    markSphereLoreSeen(levelIndex);
    giveGift(SPHERE_GIFT);
    const announce = () => { npc.paused = false; toastMaterials(SPHERE_GIFT); };
    npc.paused = true;
    if (SPHERE_CADEAU[levelIndex]) openDialogueSequence(npc.name, [...npc.lines, SPHERE_CADEAU[levelIndex]], announce);
    else { openDialogue(npc); _dialogueCloseCallback = announce; }
  };
  npc.onDialogueEnd = () => {
    markSphereLoreSeen(levelIndex);
    if (RACE_ENABLED_LEVELS.includes(levelIndex)) race.start(npc);
  };
  npcs.push(npc);
  return npc;
}

// ── LA DÉESSE ─────────────────────────────────────────────────────────────────
export function makeGoddess(x, z, portalNpcRef) {
  const g     = new THREE.Group();
  const ivory = new THREE.MeshPhongMaterial({ color: 0xFFF6E8, emissive: 0xFFDDAA, emissiveIntensity: .18, flatShading: true, side: THREE.DoubleSide });
  const gold  = new THREE.MeshPhongMaterial({ color: 0xFFDD55, emissive: 0xFFAA00, emissiveIntensity: .8,  flatShading: true });

  [[.9, .07, .035], [.68, .07, .10], [.5, .07, .165]].forEach(([r, h, y]) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.04, h, 10), ivory.clone());
    m.position.y = y;
    g.add(m);
  });

  const robePoints = [
    new THREE.Vector2(.50, .22), new THREE.Vector2(.52, .60), new THREE.Vector2(.48, 1.10),
    new THREE.Vector2(.43, 1.70), new THREE.Vector2(.38, 2.30), new THREE.Vector2(.33, 2.80),
    new THREE.Vector2(.28, 3.15), new THREE.Vector2(.22, 3.40), new THREE.Vector2(.24, 3.62),
    new THREE.Vector2(.22, 3.82), new THREE.Vector2(.18, 3.98), new THREE.Vector2(.12, 4.12),
  ];
  g.add(new THREE.Mesh(new THREE.LatheGeometry(robePoints, 12), ivory.clone()));

  const neckPts = [
    new THREE.Vector2(.12, 4.12), new THREE.Vector2(.10, 4.20),
    new THREE.Vector2(.09, 4.34), new THREE.Vector2(.10, 4.44),
  ];
  g.add(new THREE.Mesh(new THREE.LatheGeometry(neckPts, 10), ivory.clone()));

  const headPts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, a = t * Math.PI;
    headPts.push(new THREE.Vector2(Math.sin(a) * .2, 4.44 + t * .52));
  }
  g.add(new THREE.Mesh(new THREE.LatheGeometry(headPts, 12), ivory.clone()));

  const aLU = new THREE.Mesh(new THREE.CylinderGeometry(.045, .06, .70, 6), ivory.clone());
  aLU.rotation.z = -Math.PI * .28; aLU.position.set(-.36, 4.05, 0); g.add(aLU);
  const aLD = new THREE.Mesh(new THREE.CylinderGeometry(.035, .045, .58, 6), ivory.clone());
  aLD.rotation.z = -Math.PI * .50; aLD.rotation.x = Math.PI * .06; aLD.position.set(-.60, 3.82, .05); g.add(aLD);
  const aRU = new THREE.Mesh(new THREE.CylinderGeometry(.045, .06, .72, 6), ivory.clone());
  aRU.rotation.z = Math.PI * .10; aRU.position.set(.30, 3.92, 0); g.add(aRU);
  const aRD = new THREE.Mesh(new THREE.CylinderGeometry(.035, .045, .60, 6), ivory.clone());
  aRD.rotation.z = Math.PI * .16; aRD.rotation.x = Math.PI * .05; aRD.position.set(.38, 3.50, .06); g.add(aRD);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(.235, .028, 6, 14), gold.clone());
  belt.rotation.x = Math.PI / 2; belt.position.y = 3.42; g.add(belt);

  const diadem = new THREE.Mesh(new THREE.TorusGeometry(.205, .022, 5, 16), gold.clone());
  diadem.rotation.x = Math.PI / 2; diadem.position.y = 4.90; g.add(diadem);
  for (let i = 0; i < 5; i++) {
    const a  = (i / 5) * Math.PI * 2;
    const h  = i % 2 === 0 ? .24 : .14;
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(.008, .028, h, 4), gold.clone());
    sp.position.set(Math.cos(a) * .205, 4.90 + h * .5, Math.sin(a) * .205);
    g.add(sp);
  }

  const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(.048, 0),
    new THREE.MeshPhongMaterial({ color: 0x99DDFF, emissive: 0x55AAFF, emissiveIntensity: 1.4 }));
  gem.position.set(.205, 5.06, 0); g.add(gem);

  const veilM = new THREE.MeshBasicMaterial({ color: 0xFFF4E8, transparent: true, opacity: .15, side: THREE.DoubleSide });
  const veil  = new THREE.Mesh(new THREE.PlaneGeometry(.55, 3.5), veilM);
  veil.position.set(0, 2.3, -.24); g.add(veil);

  const mainLight  = new THREE.PointLight(0xFFEEBB, 3.0, 18); mainLight.position.y = 3.0; g.add(mainLight);
  const crownLight = new THREE.PointLight(0x99CCFF, 1.2, 7);  crownLight.position.y = 5.2; g.add(crownLight);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(.01, .55, 7, 6, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xFFEECC, transparent: true, opacity: .04, side: THREE.DoubleSide })
  );
  beam.position.y = 3.8; g.add(beam);

  const orbData = [];
  const orbCols = [0xFFEE88, 0xAADDFF, 0xFFCCAA, 0xCCFFDD];
  for (let i = 0; i < 8; i++) {
    const col = orbCols[i % orbCols.length];
    const orb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(.048, 0),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .85 })
    );
    g.add(orb);
    orbData.push({ orb, phase: (i / 8) * Math.PI * 2, speed: .45 + (i % 3) * .12, radius: .55 + (i % 3) * .25, height: 1.0 + i * .45 });
  }

  g.position.set(x, activeHeightFn(x, z), z);
  scene.add(g);
  enableShadows(g);
  occupiedPositions.push({ x, z });

  const npc = {
    mesh: g, orbData, mainLight, crownLight,
    name: 'La Déesse', who: 'deesse',
    lines: DIALOGUES.deesse,
    lineIndex: 0,
    type: 'immobile', hitR: 0.9,
    visible: true,
    gameModule: null,
    raceState: null, pacteState: null,
  };
  npcs.push(npc);
  return npc;
}


// ── CRÉATURE MARINE (Level 4) ─────────────────────────────────────────────────
export function makeSeaCreature(x, z) {
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshPhongMaterial({
    color: 0x111828, emissive: 0x080F1A, emissiveIntensity: 0.3, flatShading: true,
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), bodyMat);
  body.scale.set(1.5, 0.85, 1.0);
  body.position.y = 0.9;
  g.add(body);

  // Gros œil
  const eyeWhite = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 8, 8),
    new THREE.MeshPhongMaterial({ color: 0xEEEECC })
  );
  eyeWhite.position.set(0.35, 1.15, 0.6);
  g.add(eyeWhite);
  const pupil = new THREE.Mesh(
    new THREE.SphereGeometry(0.10, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x000011 })
  );
  pupil.position.set(0.37, 1.15, 0.67);
  g.add(pupil);

  // Leurre bioluminescent
  const lureStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.55, 5),
    new THREE.MeshBasicMaterial({ color: 0x336644 })
  );
  lureStem.position.set(0, 1.75, 0.3);
  lureStem.rotation.x = 0.4;
  g.add(lureStem);

  const lureBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.10, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x33FFAA })
  );
  lureBulb.position.set(0, 2.05, 0.58);
  g.add(lureBulb);

  const lureLight = new THREE.PointLight(0x33FFAA, 1.8, 7);
  lureLight.position.set(0, 2.05, 0.58);
  g.add(lureLight);

  // Nageoires
  const finMat = new THREE.MeshBasicMaterial({
    color: 0x1A2844, transparent: true, opacity: 0.55, side: THREE.DoubleSide,
  });
  const dorsal = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.55), finMat);
  dorsal.position.set(0, 1.55, 0);
  g.add(dorsal);
  [-1, 1].forEach(s => {
    const fin = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.28), finMat.clone());
    fin.rotation.y = Math.PI / 2;
    fin.position.set(s * 0.88, 0.85, 0);
    g.add(fin);
  });

  // Dents
  for (let i = 0; i < 5; i++) {
    const tooth = new THREE.Mesh(
      new THREE.ConeGeometry(0.038, 0.12, 4),
      new THREE.MeshPhongMaterial({ color: 0xDDDDCC })
    );
    tooth.position.set(-0.28 + i * 0.14, 0.62, 0.65);
    tooth.rotation.x = 0.3;
    g.add(tooth);
  }

  g.scale.setScalar(5);
  g.position.set(x, activeHeightFn(x, z), z);
  scene.add(g);
  occupiedPositions.push({ x, z });

  const npc = {
    mesh: g, lureLight,
    name: '???', who: 'creatureMarine',
    lines: [],
    lineIndex: 0,
    type: 'immobile',
    visible: true,
    baseScale: 3.5, hitR: 2.6,
    gameModule: null,
    raceState: null, fogState: null, pacteState: null,
  };
  pacte.init(npc);
  npc.gameModule  = pacte;
  npc.customOpen  = () => pacte.start(npc, getPlayer().position, { openRaw: openDialogueRaw, close: closeDialogue });
  npcs.push(npc);
  return npc;
}

// ── MOLLUSQUE (plage, island) ─────────────────────────────────────────────────
// Déteste les mollusques, ignore qu'il en est un lui-même — toute la blague
// tient dans le dialogue (DIALOGUES.mollusque). wanderBandFn(x,z) optionnel :
// restreint sa dérive à une zone (ex. la bande de plage du niveau appelant,
// npc.js n'a pas accès à la heightFn locale de island pour le savoir lui-même).
export function makeMollusk(x, z, wanderBandFn = null) {
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshPhongMaterial({ color: 0xE5876A, flatShading: true });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), bodyMat);
  body.scale.set(1.6, 0.7, 1.0);
  body.position.y = 0.35;
  g.add(body);

  // Coquille — chaîne de sphères qui se resserre en montant, décalée en
  // spirale (même principe que makeSpiralPlant : primitives simples le long
  // d'une hélice) mais PLEINE et qui se chevauche, façon bulot/turbo, plutôt
  // que des anneaux ouverts — beaucoup plus lisible comme vrai coquillage.
  // Lèvre d'ouverture (tore large) à la base pour vendre le "creux habité".
  const shellMat = new THREE.MeshPhongMaterial({ color: 0x9C968C, flatShading: true });
  const shellGroup = new THREE.Group();
  const SEGS = 24, COILS = 2.3;
  for (let i = 0; i < SEGS; i++) {
    const t     = i / SEGS;
    const ang   = t * Math.PI * 2 * COILS;
    const rad   = 0.08 + (1 - t) * 0.34;
    const h     = t * 0.95;
    const segR  = 0.12 + (1 - t) * 0.20;
    const seg   = new THREE.Mesh(new THREE.SphereGeometry(segR, 7, 6), shellMat);
    seg.position.set(Math.cos(ang) * rad, h, Math.sin(ang) * rad - 0.12);
    seg.scale.set(1, 0.88, 1.15);
    shellGroup.add(seg);
  }
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.40, 0.09, 6, 14), shellMat);
  lip.position.set(0.30, 0.05, -0.12);
  lip.rotation.x = Math.PI / 2;
  shellGroup.add(lip);
  shellGroup.position.set(-0.10, 0.35, -0.10);
  shellGroup.rotation.z = -0.35; // penchée sur le dos, comme portée
  g.add(shellGroup);

  // Yeux sur tentacules
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
  [-0.18, 0.18].forEach(sx => {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.4, 5), bodyMat);
    stalk.position.set(sx, 0.55, 0.55);
    stalk.rotation.x = -0.5;
    g.add(stalk);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), eyeMat);
    eye.position.set(sx, 0.75, 0.72);
    g.add(eye);
  });

  g.scale.setScalar(2.6);
  g.position.set(x, activeHeightFn(x, z), z);
  scene.add(g);
  occupiedPositions.push({ x, z });

  const npc = {
    mesh: g,
    name: 'Mollusque', who: 'mollusque',
    lines: DIALOGUES.mollusque,
    lineIndex: 0,
    type: 'wanderer', hitR: 1.5,
    visible: true,
    targetX: x, targetZ: z,
    speed: 0.5,
    nextDirChange: rr(3, 6),
    gameModule: {
      // Dérive lente autour du point de spawn plutôt que sur toute la carte
      // (rr(-60,60) par défaut du wanderer générique irait dans la jungle/l'eau).
      pickTarget(npc) {
        let tx, tz, tries = 0;
        do {
          tx = x + rr(-35, 35); tz = z + rr(-35, 35); tries++;
        } while (wanderBandFn && !wanderBandFn(tx, tz) && tries < 20);
        npc.targetX       = tx;
        npc.targetZ       = tz;
        npc.speed         = rr(0.35, 0.9); // lent — c'est un mollusque, pas un sprinter
        npc.nextDirChange = rr(4, 8);
      },
      // Le wanderer générique fait tourner mesh.rotation.y en continu et pose
      // le mesh à heightFn+0.8 (calibré pour la sonde rouge, dont l'origine
      // du mesh est plus basse) — les deux sont corrigés ici juste après :
      // orientation réelle du déplacement, et pieds au sol (l'origine du
      // groupe du mollusque EST déjà le niveau du sol).
      update(npc) {
        const dx = npc.targetX - npc.mesh.position.x;
        const dz = npc.targetZ - npc.mesh.position.z;
        if (Math.abs(dx) > 0.01 || Math.abs(dz) > 0.01) {
          npc.mesh.rotation.y = Math.atan2(dx, dz);
        }
        npc.mesh.position.y = activeHeightFn(npc.mesh.position.x, npc.mesh.position.z);
      },
    },
    raceState: null, pacteState: null,
  };
  npcs.push(npc);
  return npc;
}

// ── ESSAIM (guide spores, level 4) ───────────────────────────────────────────
export function makeSporeWisp(x, z) {
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshPhongMaterial({
    color: 0x44CCBB, emissive: 0x22BBAA, emissiveIntensity: 1.6,
    transparent: true, opacity: 0.6, flatShading: true,
  });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 1), bodyMat);
  body.position.y = 0.9;
  g.add(body);

  const sporeMat = new THREE.MeshBasicMaterial({ color: 0xAAFFEE });
  const sporeGeo = new THREE.SphereGeometry(0.07, 4, 4);
  const orbData  = [];
  for (let i = 0; i < 6; i++) {
    const orb = new THREE.Mesh(sporeGeo, sporeMat);
    g.add(orb);
    orbData.push({
      orb,
      phase:  (i / 6) * Math.PI * 2,
      speed:  0.38 + i * 0.09,
      radius: 0.48 + (i % 3) * 0.22,
      height: 0.9 + (i % 3 - 1) * 0.28,
    });
  }

  g.position.set(x, activeHeightFn(x, z), z);
  scene.add(g);
  occupiedPositions.push({ x, z });

  const npc = {
    mesh: g,
    name: 'Essaim', who: 'essaim',
    lines: DIALOGUES.essaim,
    lineIndex: 0,
    type: 'wanderer', hitR: 0.45,
    visible: true,
    orbData,
    targetX: rr(-40, 40),
    targetZ: rr(-40, 40),
    speed: rr(1.5, 2.5),
    nextDirChange: rr(5, 10),
    gameModule: null,
    raceState: null, fogState: null, pacteState: null,
  };
  npcs.push(npc);
  return npc;
}

// ── ANIMATION DES PNJ ─────────────────────────────────────────────────────────
export function updateNPCs(dt, now, playerPos) {
  for (const npc of npcs) {
    if (!npc.visible) continue;

    if (npc.orbData) {
      for (const o of npc.orbData) {
        const a = o.phase + now * o.speed;
        o.orb.position.set(Math.cos(a) * o.radius, o.height, Math.sin(a) * o.radius);
      }
    }

    if (npc.type === 'immobile') {
      if (npc.fogState !== 'searching') {
        const base  = npc.baseScale ?? 1;
        const pulse = base + Math.sin(now * 1.1) * 0.025 * base;
        npc.mesh.scale.setScalar(pulse);
        if (npc.mainLight) npc.mainLight.intensity = 3.0 + Math.sin(now * 1.4) * 0.5;
        const dx   = playerPos.x - npc.mesh.position.x;
        const dz   = playerPos.z - npc.mesh.position.z;
        const dist = Math.sqrt(dx*dx + dz*dz);
        if (dist < 12) {
          const target = Math.atan2(dx, dz);
          let df = target - npc.mesh.rotation.y;
          while (df >  Math.PI) df -= Math.PI * 2;
          while (df < -Math.PI) df += Math.PI * 2;
          npc.mesh.rotation.y += df * Math.min(1, dt * 1.8);
        }
      }
      if (npc.gameModule) npc.gameModule.update(npc, dt, playerPos);
    }

    if (npc.type === 'wanderer') {
      // Immobile le temps qu'on lui parle (sinon la Sphère rouge repartait en plein dialogue), ou qu'une visite la montre.
      const talking = (dialogueOpen && nearbyNPC === npc) || npc.paused;
      if (!talking) npc.nextDirChange -= dt;
      const dx   = npc.targetX - npc.mesh.position.x;
      const dz   = npc.targetZ - npc.mesh.position.z;
      const dist = Math.sqrt(dx*dx + dz*dz);

      if (talking) {
        // rien : ni nouveau but, ni déplacement
      } else if (dist < 1 || npc.nextDirChange <= 0) {
        if (npc.gameModule) npc.gameModule.pickTarget(npc);
        else {
          npc.targetX       = rr(-60, 60);
          npc.targetZ       = rr(-60, 60);
          npc.speed         = rr(0.5, 4);
          npc.nextDirChange = rr(2, 5);
        }
      } else {
        npc.mesh.position.x += (dx / dist) * npc.speed * dt;
        npc.mesh.position.z += (dz / dist) * npc.speed * dt;
      }
      npc.mesh.position.y  = activeHeightFn(npc.mesh.position.x, npc.mesh.position.z) + 0.8;
      npc.mesh.rotation.y += dt * 1.5;

      if (npc.gameModule) npc.gameModule.update(npc, dt, playerPos);
    }

  }
}
