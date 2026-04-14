import * as THREE from 'three';
import { scene, H, rr, rp, enableShadows } from './world.js';
import { getPlayer } from './player.js';

// ── DIALOGUE UI ───────────────────────────────────────────────────────────────
const dialogueEl    = document.getElementById('dialogue');
const dialogueNameEl= document.getElementById('dialogue-name');
const dialogueTextEl= document.getElementById('dialogue-text');
const proximityHint = document.getElementById('proximity-hint');
document.getElementById('dialogue-close').addEventListener('click', closeDialogue);

let dialogueOpen = false;
let nearbyNPC    = null;
export const npcs = [];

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
    if (i >= txt.length) clearInterval(iv);
  }, 38);
}

export function closeDialogue() {
  dialogueEl.classList.remove('visible');
  dialogueOpen = false;
}

window.addEventListener('keydown', e => {
  if (e.code === 'KeyE') {
    if (dialogueOpen) { closeDialogue(); return; }
    if (nearbyNPC) openDialogue(nearbyNPC);
  }
});

export function updateNPCProximity() {
  const player   = getPlayer();
  const TALK_DIST = 4.5;
  nearbyNPC = null;
  for (const npc of npcs) {
    const dx = player.position.x - npc.mesh.position.x;
    const dz = player.position.z - npc.mesh.position.z;
    if (Math.sqrt(dx*dx + dz*dz) < TALK_DIST) { nearbyNPC = npc; break; }
  }
  if (!dialogueOpen) {
    if (nearbyNPC) proximityHint.classList.add('visible');
    else           proximityHint.classList.remove('visible');
  }
}

// ── LA DÉESSE ─────────────────────────────────────────────────────────────────
export function makeGoddess(x, z) {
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

  g.position.set(x, H(x, z), z);
  scene.add(g);
  enableShadows(g);

  const npc = {
    mesh: g, orbData, mainLight, crownLight,
    name: 'La Déesse',
    lines: ['Les songes étaient déjà là avant le reste.', '…'],
    lineIndex: 0,
    type: 'immobile',
    baseScale: 1,
  };
  npcs.push(npc);
  return npc;
}

// ── ANIMATION DES PNJ ─────────────────────────────────────────────────────────
const _lookTarget = new THREE.Vector3();

export function updateNPCs(dt, now, playerPos) {
  for (const npc of npcs) {
    // Particules orbitantes
    if (npc.orbData) {
      for (const o of npc.orbData) {
        const a = o.phase + now * o.speed;
        o.orb.position.set(Math.cos(a) * o.radius, o.height, Math.sin(a) * o.radius);
      }
    }

    // Pulse doux et continu — respiration lente indépendante du BPM
    if (npc.type === 'immobile') {
      const pulse = 1 + Math.sin(now * 1.1) * 0.025;
      npc.mesh.scale.setScalar(pulse);

      // Lumière qui pulse doucement
      if (npc.mainLight) {
        npc.mainLight.intensity = 3.0 + Math.sin(now * 1.4) * 0.5;
      }

      // Se tourne vers le joueur à l'approche
      const dx = playerPos.x - npc.mesh.position.x;
      const dz = playerPos.z - npc.mesh.position.z;
      const dist = Math.sqrt(dx*dx + dz*dz);

      if (dist < 12) {
        // Regarde le joueur — rotation Y seulement, doucement
        const targetAngle = Math.atan2(dx, dz);
        let df = targetAngle - npc.mesh.rotation.y;
        while (df >  Math.PI) df -= Math.PI * 2;
        while (df < -Math.PI) df += Math.PI * 2;
        npc.mesh.rotation.y += df * Math.min(1, dt * 1.8);
      }
    }
  }
}