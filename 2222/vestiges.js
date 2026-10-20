import * as THREE from 'three';
import { scene, isFreeSpot, occupiedPositions } from './world.js';
import { npcs, openDialogue } from './npc.js';
import { isSonarCollected, markSonarCollected } from './idle.js';
import { playTone } from './audio/sfx.js';

// Stèles actives (updateVestiges) : un filet de lumière les signale de loin tant
// qu'elles n'ont pas été lues, et elles s'éveillent à l'approche de la sonde —
// inscription qui s'allume en cyan, balayage, bourdonnement (choix du 20/10 : la
// dalle seule s'intégrait trop bien au décor, on passait à côté).
const _steles = [];
const WAKE_FAR = 12, WAKE_NEAR = 4;
const _COLD = new THREE.Color(0x3A3428), _CYAN = new THREE.Color(0x6FF0FF);
const _AMBER = new THREE.Color(0xDDCC88);

// Emplacement libre le plus proche du point voulu (spirale) : posées à des
// coordonnées fixes, la stèle et la capsule tombaient parfois dans un arbre ou un
// temple. Réserve l'emplacement trouvé.
function _freeNear(x, z, minDist) {
  let fx = x, fz = z;
  for (let r = 0, a = 0; !isFreeSpot(fx, fz, minDist) && r < 40; a += 0.9) {
    r += 0.35;
    fx = x + Math.cos(a) * r; fz = z + Math.sin(a) * r;
  }
  occupiedPositions.push({ x: fx, z: fz });
  return [fx, fz];
}

// Échantillonne 5 points et prend le max pour éviter que l'objet flotte
// au-dessus des triangles du mesh terrain interpolé
function _maxH(fn, x, z) {
  const r = 0.6;
  return Math.max(fn(x, z), fn(x+r, z), fn(x-r, z), fn(x, z+r), fn(x, z-r));
}

// ── MONOLITHE — dalle plate dressée ──────────────────────────────────────────
export function makeMonolith(x, z, heightFn, text) {
  [x, z] = _freeNear(x, z, 4);
  const g = new THREE.Group();

  // Dalle unique large et mince — ratio 6:1 en largeur/profondeur = impossible naturellement
  const W = 1.35, H = 3.9, D = 0.22;
  const stoneMat = new THREE.MeshPhongMaterial({
    color: 0xCC5500,
    flatShading: true,
  });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), stoneMat);
  slab.position.y = H * 0.5;
  g.add(slab);

  // Inscription gravée sur les deux faces — sombre au repos, cyan quand la stèle s'éveille
  const groomMat = new THREE.MeshBasicMaterial({ color: 0x3A3428, depthWrite: false });
  const bandGeo = new THREE.PlaneGeometry(W * 0.72, 0.045);
  for (const side of [1, -1]) for (let i = 0; i < 4; i++) {
    const band = new THREE.Mesh(bandGeo, groomMat);
    band.position.set(0, H * 0.35 + i * 0.18, side * (D * 0.5 + 0.003));
    band.rotation.y = side < 0 ? Math.PI : 0;
    g.add(band);
  }
  // Ligne de balayage qui parcourt les faces, de haut en bas, quand elle est éveillée
  const scanMat = new THREE.MeshBasicMaterial({ color: 0x6FF0FF, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const scans = [1, -1].map(side => {
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.96, 0.06), scanMat);
    sc.position.z = side * (D * 0.5 + 0.006);
    sc.rotation.y = side < 0 ? Math.PI : 0;
    g.add(sc);
    return sc;
  });

  // Filet de lumière au-dessus de la canopée : la repère de loin. Hors brouillard
  // pour rester visible à l'autre bout de la carte ; s'efface vers le haut.
  const BEAM_H = 34;
  const beamGeo = new THREE.CylinderGeometry(0.04, 0.13, BEAM_H, 8, 6, true);
  const bp = beamGeo.attributes.position, bc = new Float32Array(bp.count * 3);
  for (let i = 0; i < bp.count; i++) {
    const k = Math.pow(1 - (bp.getY(i) / BEAM_H + 0.5), 1.6); // 1 en bas, 0 en haut
    bc.set([k, k, k], i * 3);
  }
  beamGeo.setAttribute('color', new THREE.BufferAttribute(bc, 3));
  const beamMat = new THREE.MeshBasicMaterial({ color: 0x8FF4FF, vertexColors: true, transparent: true, opacity: 0.45,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = H + BEAM_H / 2;
  g.add(beam);
  // Quelques éclats qui montent le long du filet
  const MOTES = 14, mp = new Float32Array(MOTES * 3);
  const motes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(mp, 3)),
    new THREE.PointsMaterial({ color: 0xBFF8FF, size: 0.18, transparent: true, opacity: 0.8, depthWrite: false,
      blending: THREE.AdditiveBlending, fog: false }));
  motes.userData.seeds = Array.from({ length: MOTES }, () => ({ y: Math.random() * 14, a: Math.random() * 6.3, s: 0.8 + Math.random() * 1.4 }));
  motes.frustumCulled = false;
  g.add(motes);

  // Moitié inférieure brisée / ébréchée — coin cassé
  {
    const chipMat = new THREE.MeshPhongMaterial({ color: 0x8C8070, flatShading: true });
    const chip = new THREE.Mesh(new THREE.BoxGeometry(W * 0.38, 0.30, D + 0.04), chipMat);
    chip.position.set(W * 0.28, 0.14, 0);
    chip.rotation.z = 0.18;
    g.add(chip);
  }

  // Débris à la base
  const debrisMat = new THREE.MeshPhongMaterial({ color: 0x706858, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const s = 0.06 + Math.random() * 0.10;
    const d = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.38, s * 0.70), debrisMat);
    const a = Math.random() * Math.PI * 2, dr = 0.5 + Math.random() * 0.8;
    d.position.set(Math.cos(a) * dr, 0.04, Math.sin(a) * dr);
    d.rotation.y = Math.random() * Math.PI;
    g.add(d);
  }

  // Lueur ambre très discrète — repérable de loin
  const light = new THREE.PointLight(0xDDCC88, 0.5, 12);
  light.position.y = H + 0.5;
  g.add(light);

  // Légère inclinaison — la dalle est ancienne, le sol a bougé
  g.rotation.z = (Math.random() - 0.5) * 0.12;
  g.rotation.y = Math.random() * Math.PI * 2;
  // Point le plus bas du pied : une dalle dressée doit s'enfoncer côté amont
  // plutôt que flotter côté aval (max = monolithe en lévitation sur les pentes).
  const r = 0.6;
  g.position.set(x, Math.min(heightFn(x, z), heightFn(x+r, z), heightFn(x-r, z), heightFn(x, z+r), heightFn(x, z-r)) - 0.18, z);
  scene.add(g);

  const npc = {
    mesh: g, name: 'monolithe antique', lines: [text], lineIndex: 0,
    type: 'immobile', visible: true,
    gameModule: null, raceState: null, fogState: null, pacteState: null,
  };
  npc.onDialogueEnd = () => {};
  npc.customOpen = () => readStele(npc);
  npcs.push(npc);
  const read = isSonarCollected(`stele:${text}`);
  beamMat.opacity = read ? 0 : 0.45;
  motes.visible = beam.visible = !read;
  _steles.push({ npc, g, groomMat, scanMat, scans, beam, beamMat, motes, light, H, wake: 0, awake: false, t: Math.random() * 10, read });
  return npc;
}

// Lire une stèle : dialogue + marquée lue (son filet de lumière s'éteint, pour de bon).
// Un niveau qui remplace customOpen (flash du passé de la forêt) passe par ici.
export function readStele(npc) {
  openDialogue(npc);
  const st = _steles.find(s => s.npc === npc);
  if (!st || st.read) return;
  st.read = true;
  markSonarCollected(`stele:${npc.lines[0]}`);
}

// Appelé chaque image par main.js.
export function updateVestiges(dt, playerPos) {
  for (const st of _steles) {
    st.t += dt;
    const p = st.g.position;
    const dist = Math.hypot(playerPos.x - p.x, playerPos.z - p.z);
    const target = Math.min(1, Math.max(0, (WAKE_FAR - dist) / (WAKE_FAR - WAKE_NEAR)));
    st.wake += (target - st.wake) * (1 - Math.exp(-dt * 4));
    const w = st.wake;
    const pulse = 0.85 + 0.15 * Math.sin(st.t * 3);
    st.groomMat.color.copy(_COLD).lerp(_CYAN, w * pulse);
    st.light.color.copy(_AMBER).lerp(_CYAN, w);
    st.light.intensity = 0.5 + 1.3 * w;
    // Balayage : descend la face en 1,6 s, en boucle
    const u = (st.t % 1.6) / 1.6;
    for (const sc of st.scans) sc.position.y = st.H * (0.95 - 0.9 * u);
    st.scanMat.opacity = 0.75 * w * Math.sin(Math.PI * u);
    // Bourdonnement à l'éveil (une fois par approche)
    if (!st.awake && w > 0.5) { st.awake = true; playTone(98, { dur: 1.2, vol: 0.07, type: 'sine', to: 147 }); playTone(1470, { dur: 0.5, vol: 0.02, type: 'sine', to: 1960 }); }
    if (st.awake && w < 0.15) st.awake = false;
    // Filet de lumière : s'éteint une fois la stèle lue
    if (st.read && st.beamMat.opacity > 0) {
      st.beamMat.opacity = Math.max(0, st.beamMat.opacity - dt * 0.4);
      if (st.beamMat.opacity === 0) st.beam.visible = st.motes.visible = false;
    }
    if (st.motes.visible) {
      const P = st.motes.geometry.attributes.position.array;
      st.motes.userData.seeds.forEach((m, i) => {
        m.y = (m.y + dt * m.s) % 14;
        P.set([Math.cos(m.a + m.y) * 0.3, st.H + 0.3 + m.y * 2.2, Math.sin(m.a + m.y) * 0.3], i * 3);
      });
      st.motes.geometry.attributes.position.needsUpdate = true;
      st.motes.material.opacity = 0.8 * (st.beamMat.opacity / 0.45);
    }
  }
}

// ── CAPSULE — sphère dans un disque ──────────────────────────────────────────
export function makeBuriedSphere(x, z, heightFn, text) {
  [x, z] = _freeNear(x, z, 3);
  const g = new THREE.Group();

  // Disque (torus) bleu — légèrement incliné, posé au sol
  const discMat = new THREE.MeshPhongMaterial({
    color: 0x2A559E,
    emissive: 0x060E22,
    emissiveIntensity: 0.3,
    flatShading: true,
    shininess: 12,
  });
  const disc = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.15, 18, 48), discMat);
  // TorusGeometry est dans le plan XY par défaut — on le couche à l'horizontal
  disc.rotation.x = Math.PI * 0.5 + (Math.random() - 0.5) * 0.22;
  disc.rotation.z = (Math.random() - 0.5) * 0.18;
  g.add(disc);

  // Sphère jaune — posée dans l'anneau, centre légèrement au-dessus du plan du disque
  const sphereMat = new THREE.MeshPhongMaterial({
    color: 0xD4A824,
    emissive: 0x1E0E00,
    emissiveIntensity: 0.3,
    flatShading: true,
    shininess: 10,
  });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.52, 28, 20), sphereMat);
  sphere.position.y = 0.08;
  g.add(sphere);

  // Lueur ambre au-dessus — repérable de loin
  const glow = new THREE.PointLight(0xCC9922, 0.55, 11);
  glow.position.y = 1.1;
  g.add(glow);

  g.position.set(x, _maxH(heightFn, x, z) + 0.12, z);
  scene.add(g);

  const npc = {
    mesh: g, name: 'capsule antique', lines: [text], lineIndex: 0,
    type: 'immobile', visible: true,
    gameModule: null, raceState: null, fogState: null, pacteState: null,
  };
  npc.onDialogueEnd = () => {};
  npcs.push(npc);
  return npc;
}

// ── CLEANUP ───────────────────────────────────────────────────────────────────
export function removeVestige(npc) {
  if (!npc) return;
  const si = _steles.findIndex(s => s.npc === npc);
  if (si >= 0) _steles.splice(si, 1);
  scene.remove(npc.mesh);
  npc.mesh.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material) c.material.dispose();
  });
  const i = npcs.indexOf(npc);
  if (i >= 0) npcs.splice(i, 1);
}
