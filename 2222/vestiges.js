import * as THREE from 'three';
import { scene } from './world.js';
import { npcs } from './npc.js';

// Échantillonne 5 points et prend le max pour éviter que l'objet flotte
// au-dessus des triangles du mesh terrain interpolé
function _maxH(fn, x, z) {
  const r = 0.6;
  return Math.max(fn(x, z), fn(x+r, z), fn(x-r, z), fn(x, z+r), fn(x, z-r));
}

// ── MONOLITHE — dalle plate dressée ──────────────────────────────────────────
export function makeMonolith(x, z, heightFn, text) {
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

  // Bandes horizontales sombres gravées sur la face — suggèrent une inscription
  const groomMat = new THREE.MeshBasicMaterial({ color: 0x3A3428, depthWrite: false });
  for (let i = 0; i < 4; i++) {
    const band = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.72, 0.045), groomMat);
    band.position.set(0, H * 0.35 + i * 0.18, D * 0.5 + 0.003);
    g.add(band);
  }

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
  g.position.set(x, _maxH(heightFn, x, z) - 0.18, z);
  scene.add(g);

  const npc = {
    mesh: g, name: 'monolithe antique', lines: [text], lineIndex: 0,
    type: 'immobile', visible: true,
    gameModule: null, raceState: null, fogState: null, pacteState: null,
  };
  npc.onDialogueEnd = () => {};
  npcs.push(npc);
  return npc;
}

// ── CAPSULE — sphère dans un disque ──────────────────────────────────────────
export function makeBuriedSphere(x, z, heightFn, text) {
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
  scene.remove(npc.mesh);
  npc.mesh.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material) c.material.dispose();
  });
  const i = npcs.indexOf(npc);
  if (i >= 0) npcs.splice(i, 1);
}
