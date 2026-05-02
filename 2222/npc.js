import * as THREE from 'three';
import { scene, rr, enableShadows, occupiedPositions } from './world.js';
import { activeHeightFn } from './levelManager.js';
import { getPlayer } from './player.js';
import * as race  from './minigames/race.js';
import * as fog   from './minigames/fog.js';
import * as pacte from './minigames/pacte.js';

// ── DIALOGUE UI ───────────────────────────────────────────────────────────────
const dialogueEl     = document.getElementById('dialogue');
const dialogueNameEl = document.getElementById('dialogue-name');
const dialogueTextEl = document.getElementById('dialogue-text');
const proximityHint  = document.getElementById('proximity-hint');
document.getElementById('dialogue-close').addEventListener('click', closeDialogue);

let dialogueOpen          = false;
let nearbyNPC             = null;
let _dialogueCloseCallback = null;
export const npcs = [];

// ── ÉTAT GLOBAL ───────────────────────────────────────────────────────────────
export let danceMode = false;
export function setDanceMode(v) { danceMode = v; }

export function setLevelCallbacks(_next, _prev) { }

export function openDialogue(npc) {
  if (dialogueOpen) return;
  dialogueOpen = true;
  dialogueNameEl.textContent = npc.name;
  dialogueTextEl.textContent = '';
  dialogueEl.classList.add('visible');
  proximityHint.classList.remove('visible');
  let i = 0;
  const txt = npc.lines[npc.lineIndex % npc.lines.length];
  npc.lineIndex++;
  const iv = setInterval(() => {
    dialogueTextEl.textContent += txt[i++];
    if (i >= txt.length) {
      clearInterval(iv);
      setTimeout(() => {
        closeDialogue();
        if (npc.onDialogueEnd) npc.onDialogueEnd();
      }, 900);
    }
  }, 38);
}

// Ouvre la boîte avec du HTML libre (pour les mini-jeux)
export function openDialogueRaw(name, html, onClose) {
  dialogueNameEl.textContent = name;
  dialogueTextEl.innerHTML   = html;
  _dialogueCloseCallback     = onClose ?? null;
  if (!dialogueOpen) {
    dialogueOpen = true;
    dialogueEl.classList.add('visible');
    proximityHint.classList.remove('visible');
  }
}

export function closeDialogue() {
  dialogueEl.classList.remove('visible');
  dialogueOpen = false;
  const cb = _dialogueCloseCallback;
  _dialogueCloseCallback = null;
  if (cb) cb();
}

window.addEventListener('keydown', e => {
  if (e.code === 'KeyE') {
    if (dialogueOpen) { closeDialogue(); return; }
    if (nearbyNPC) {
      if (nearbyNPC.customOpen) nearbyNPC.customOpen();
      else openDialogue(nearbyNPC);
    }
  }
});

export function updateNPCProximity() {
  const player    = getPlayer();
  const TALK_DIST = 4.5;
  nearbyNPC = null;
  for (const npc of npcs) {
    if (!npc.visible) continue;
    if (npc.raceState  === 'racing')   continue;
    if (npc.fogState   === 'searching') continue;
    if (npc.pacteState === 'active')   continue;
    const dx = player.position.x - npc.mesh.position.x;
    const dz = player.position.z - npc.mesh.position.z;
    if (Math.sqrt(dx*dx + dz*dz) < TALK_DIST) { nearbyNPC = npc; break; }
  }
  if (!dialogueOpen) {
    if (nearbyNPC) proximityHint.classList.add('visible');
    else           proximityHint.classList.remove('visible');
  }
}


// ── BOULE ROUGE ───────────────────────────────────────────────────────────────
export function makeRedBall(x, z) {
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
    name: 'Sphère Rouge',
    lines: ['Suis moi si tu peux'],
    lineIndex: 0,
    type: 'wanderer',
    visible: true,
    targetX: rr(-60, 60),
    targetZ: rr(-60, 60),
    speed: rr(0.5, 4),
    nextDirChange: rr(2, 5),
    gameModule: null,
  };
  race.init(npc);
  npc.gameModule    = race;
  npc.onDialogueEnd = () => race.start(npc);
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
    name: 'La Déesse',
    lines: ['Je vois… La lumière ?', 'La lumière… tu la retrouveras ?'],
    lineIndex: 0,
    type: 'immobile',
    visible: true,
    gameModule: null,
  };
  fog.init(npc);
  npc.gameModule    = fog;
  npc.onDialogueEnd = () => {
    if (portalNpcRef && !portalNpcRef.revealed) {
      portalNpcRef.revealed     = true;
      portalNpcRef.visible      = true;
      portalNpcRef.mesh.visible = true;
    }
    fog.start(npc);
  };
  npcs.push(npc);
  return npc;
}

// ── PORTAIL-PNJ (L'Attentiste) ────────────────────────────────────────────────
export function makePortalNPC(x, z) {
  const g   = new THREE.Group();
  const col = 0xFF2255;
  const W   = 3.2, H2 = 5.5;
  const sm  = new THREE.MeshPhongMaterial({ color: 0xDDD5C5, flatShading: true });

  [-W/2, W/2].forEach(px => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(.18, .22, H2 + .3, 8), sm.clone());
    p.position.set(px, H2 / 2, 0);
    g.add(p);
  });
  const lintel = new THREE.Mesh(new THREE.CylinderGeometry(.15, .15, W + .3, 8), sm.clone());
  lintel.rotation.z = Math.PI / 2;
  lintel.position.set(0, H2, 0);
  g.add(lintel);
  const slab = new THREE.Mesh(new THREE.CylinderGeometry(W * .65, W * .7, .18, 8), sm.clone());
  slab.position.y = .09;
  g.add(slab);

  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(W - .1, H2 - .05),
    new THREE.MeshPhongMaterial({ color: col, emissive: 0xFF2255, emissiveIntensity: 1.5, side: THREE.DoubleSide })
  );
  plane.position.set(0, H2 / 2, .05);
  g.add(plane);

  const pl = new THREE.PointLight(col, 6, 40);
  pl.position.set(0, H2 / 2, 1.8);
  g.add(pl);

  const pl2 = new THREE.PointLight(col, 3, 20);
  pl2.position.set(0, H2 / 2, -1.8);
  g.add(pl2);

  const haloMat  = new THREE.MeshPhongMaterial({ color: col, emissive: 0xFF2255, emissiveIntensity: 2, transparent: true, opacity: 1.0 });
  const haloRing  = new THREE.Mesh(new THREE.TorusGeometry(W * 1.2, .06, 5, 20), haloMat);
  haloRing.position.y = H2 / 2;
  g.add(haloRing);

  const haloRing2 = new THREE.Mesh(new THREE.TorusGeometry(W * 1.5, .06, 5, 20), haloMat.clone());
  haloRing2.position.y = H2 / 2;
  haloRing2.rotation.x = Math.PI / 2;
  g.add(haloRing2);

  g.rotation.y = Math.random() * Math.PI * 2;
  g.position.set(x, activeHeightFn(x, z), z);
  occupiedPositions.push({ x, z });

  g.visible = false;
  scene.add(g);
  enableShadows(g);

  const npc = {
    mesh: g, pl, haloRing, haloRing2,
    name: '',
    lines: ['accroche toi bb', 'décroche toi bb'],
    lineIndex: 0,
    type: 'attentiste',
    visible: false,
    revealed: false,
    onDialogueEnd: () => { danceMode = !danceMode; },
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
    name: '???',
    lines: ['tié fada !', '...'],
    lineIndex: 0,
    type: 'immobile',
    visible: true,
    baseScale: 3.5,
    gameModule: null,
  };
  pacte.init(npc);
  npc.gameModule    = pacte;
  npc.onDialogueEnd = () => pacte.start(npc, getPlayer().position, { openRaw: openDialogueRaw, close: closeDialogue });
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
      npc.nextDirChange -= dt;
      const dx   = npc.targetX - npc.mesh.position.x;
      const dz   = npc.targetZ - npc.mesh.position.z;
      const dist = Math.sqrt(dx*dx + dz*dz);

      if (dist < 1 || npc.nextDirChange <= 0) {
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

    if (npc.type === 'attentiste' && npc.revealed) {
      if (npc.haloRing)  npc.haloRing.rotation.y  += dt * 1.2;
      if (npc.haloRing2) npc.haloRing2.rotation.y -= dt * 1.2;
      if (npc.pl) npc.pl.intensity = 6 + Math.sin(now * 2.2) * 1.5;
      if (danceMode && npc.pl) {
        npc.pl.intensity = 7 + Math.sin(now * 8) * 2.5;
        if (npc.haloRing)  npc.haloRing.rotation.y  += dt * 2.5;
        if (npc.haloRing2) npc.haloRing2.rotation.y -= dt * 2.5;
      }
    }
  }
}
