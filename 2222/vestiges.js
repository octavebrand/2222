import * as THREE from 'three';
import { scene, rand, isFreeSpot, occupiedPositions } from './world.js';
import { npcs, openDialogue } from './npc.js';
import { isSonarCollected, markSonarCollected } from './idle.js';
import { playTone } from './audio/sfx.js';

// Stèles actives (updateVestiges) : elles s'éveillent à l'approche de la sonde —
// inscription qui s'allume en cyan, balayage, bourdonnement (choix du 20/10 : la
// dalle seule s'intégrait trop bien au décor, on passait à côté).
const _steles = [];
const WAKE_FAR = 12, WAKE_NEAR = 4;
const _CYAN = new THREE.Color(0x6FF0FF), _RED = new THREE.Color(0xFF2A1A), _DARK = new THREE.Color(0x0A1414);

// Texture de glyphes de l'écran, partagée par toutes les bornes (jamais libérée :
// material.dispose() ne touche pas à sa map).
let _glyphs = null;
function _glyphTexture() {
  if (_glyphs) return _glyphs;
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 128, 256); x.fillStyle = '#fff';
  for (let row = 0; row < 32; row++) {
    let px = 8;
    while (px < 116) { const w = 3 + Math.random() * 9; if (Math.random() < 0.8) x.fillRect(px, row * 8 + 2, w, 4); px += w + 2 + Math.random() * 4; }
  }
  _glyphs = new THREE.CanvasTexture(c);
  _glyphs.wrapT = THREE.RepeatWrapping;
  _glyphs.repeat.set(1, 0.5);
  return _glyphs;
}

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

  // Borne en veille (choix du 20/10 sur la planche « La stèle de la forêt ») :
  // obélisque d'obsidienne à toit plat, écran fêlé éteint sur chaque face et voyant
  // rouge qui clignote — un appareil en veille donne envie d'aller voir. À l'approche
  // de la sonde, le voyant passe au cyan, l'écran démarre et des glyphes défilent.
  const W = 1.25, H = 3.8, D = 0.55;
  const obsMat = new THREE.MeshPhongMaterial({ color: 0x15181C, shininess: 60, flatShading: true });
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), obsMat);
  body.position.y = H * 0.5;
  g.add(body);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(W + 0.12, 0.14, D + 0.12), obsMat);
  cap.position.y = H + 0.07;
  g.add(cap);

  const screenMat = new THREE.MeshBasicMaterial({ map: _glyphTexture(), color: 0x0A1414 });
  const ledMat  = new THREE.MeshBasicMaterial({ color: 0xFF2A1A });
  const haloMat = new THREE.MeshBasicMaterial({ color: 0xFF3A1A, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const crackMat = new THREE.MeshBasicMaterial({ color: 0x99AAAA });
  for (const side of [1, -1]) {
    const face = new THREE.Group();
    face.rotation.y = side < 0 ? Math.PI : 0;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.76, H * 0.45), screenMat);
    scr.position.set(0, H * 0.57, D * 0.5 + 0.004);
    face.add(scr);
    const crack = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.9), crackMat);
    crack.position.set(0.18, H * 0.63, D * 0.5 + 0.006);
    crack.rotation.z = 0.5;
    face.add(crack);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), ledMat);
    led.position.set(0, H * 0.9, D * 0.5 + 0.02);
    face.add(led);
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8), haloMat);
    halo.position.copy(led.position);
    face.add(halo);
    g.add(face);
  }

  // Coin ébréché au pied
  {
    const chip = new THREE.Mesh(new THREE.BoxGeometry(W * 0.36, 0.3, D + 0.04), obsMat);
    chip.position.set(W * 0.3, 0.12, 0);
    chip.rotation.z = 0.2;
    g.add(chip);
  }

  // Débris à la base
  const debrisMat = new THREE.MeshPhongMaterial({ color: 0x706858, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const s = 0.06 + rand() * 0.10;
    const d = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.38, s * 0.70), debrisMat);
    const a = rand() * Math.PI * 2, dr = 0.5 + rand() * 0.8;
    d.position.set(Math.cos(a) * dr, 0.04, Math.sin(a) * dr);
    d.rotation.y = rand() * Math.PI;
    g.add(d);
  }

  // Lumière du voyant : rouge et clignotante en veille, cyan quand elle est éveillée.
  const light = new THREE.PointLight(0xFF3A1A, 0, 7);
  light.position.y = H * 0.9;
  g.add(light);

  // Légère inclinaison — la dalle est ancienne, le sol a bougé
  g.rotation.z = (rand() - 0.5) * 0.12;
  g.rotation.y = rand() * Math.PI * 2;
  // Point le plus bas du pied : une dalle dressée doit s'enfoncer côté amont
  // plutôt que flotter côté aval (max = monolithe en lévitation sur les pentes).
  const r = 0.6;
  g.position.set(x, Math.min(heightFn(x, z), heightFn(x+r, z), heightFn(x-r, z), heightFn(x, z+r), heightFn(x, z-r)) - 0.18, z);
  scene.add(g);

  const npc = {
    mesh: g, name: 'monolithe antique', lines: [text], lineIndex: 0,
    type: 'immobile', visible: true, hitR: 0.7,
    gameModule: null, raceState: null, fogState: null, pacteState: null,
  };
  npc.onDialogueEnd = () => {};
  npc.customOpen = () => readStele(npc);
  npcs.push(npc);
  _steles.push({ npc, g, screenMat, ledMat, haloMat, light, wake: 0, awake: false, t: rand() * 10, read: isSonarCollected(`stele:${text}`) });
  return npc;
}

// Lire une stèle : dialogue + marquée lue (sauvegardé).
// Un niveau qui remplace customOpen (flash du passé de la forêt) passe par ici.
export function readStele(npc) {
  openDialogue(npc);
  const st = _steles.find(s => s.npc === npc);
  if (!st || st.read) return;
  st.read = true;
  markSonarCollected(`stele:${npc.lines[0]}`);
}

// Flash du passé : la borne n'existait pas sous cette forme (« dénote trop »).
// Maillages masqués, lumière à 0 sans la retirer (en changer le nombre recompilerait
// tous les shaders) ; updateVestiges la laisse tranquille tant qu'elle est masquée.
export function setSteleHidden(npc, on) {
  const st = _steles.find(s => s.npc === npc);
  if (!st) return;
  st.hidden = on;
  st.g.traverse(c => { if (c.isMesh) c.visible = !on; });
  if (on) st.light.intensity = 0;
}

// Appelé chaque image par main.js.
export function updateVestiges(dt, playerPos) {
  for (const st of _steles) {
    if (st.hidden) continue;
    st.t += dt;
    const p = st.g.position;
    const dist = Math.hypot(playerPos.x - p.x, playerPos.z - p.z);
    const target = Math.min(1, Math.max(0, (WAKE_FAR - dist) / (WAKE_FAR - WAKE_NEAR)));
    st.wake += (target - st.wake) * (1 - Math.exp(-dt * 4));
    const w = st.wake;
    // Veille : le voyant rouge clignote (0,18 s toutes les 1,4 s). Éveillée : voyant
    // cyan fixe, écran qui démarre en vacillant puis fait défiler ses glyphes.
    const on = w > 0.2;
    const blink = (st.t % 1.4) < 0.18 ? 1 : 0;
    const k = on ? 1 : blink;
    st.ledMat.color.copy(on ? _CYAN : _RED).multiplyScalar(on ? 1 : 0.25 + 0.75 * blink);
    st.haloMat.color.copy(on ? _CYAN : _RED);
    st.haloMat.opacity = 0.45 * k;
    st.light.color.copy(on ? _CYAN : _RED);
    st.light.intensity = on ? 0.8 + 1.4 * w : 0.9 * blink;
    const flick = w > 0.05 && w < 0.4 && Math.random() < 0.3 ? 0.4 : 0;
    st.screenMat.color.copy(_DARK).lerp(_CYAN, Math.min(1, w + flick));
    st.screenMat.map.offset.y = -st.t * 0.25;
    // Bourdonnement à l'éveil (une fois par approche)
    if (!st.awake && w > 0.5) { st.awake = true; playTone(98, { dur: 1.2, vol: 0.07, type: 'sine', to: 147 }); playTone(1470, { dur: 0.5, vol: 0.02, type: 'sine', to: 1960 }); }
    if (st.awake && w < 0.15) st.awake = false;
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
  disc.rotation.x = Math.PI * 0.5 + (rand() - 0.5) * 0.22;
  disc.rotation.z = (rand() - 0.5) * 0.18;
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
    type: 'immobile', visible: true, hitR: 0.9,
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
