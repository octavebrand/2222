import * as THREE from 'three';
import { scene, renderer, rr, rp, mat, enableShadows, occupiedPositions, terrainMesh_ } from '../world.js';
import { npcs, openDialogueRaw, closeDialogue, scheduleAutoClose } from '../npc.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { sun, ambLight, hemiLight, sunDisc, sunHalo, clouds, skyMat } from '../sky.js';
import { setJumpBlocked, setOnJumpBlocked, getPlayer } from '../player.js';
import { enterGtaView, leaveRestaurant } from './city.js';
import { DIALOGUES, MONOLOGUES, MISC } from '../dialogues.js';
import { LV } from '../levelIds.js';
import { addBoxCollider } from '../collision.js';
import { playSfxOr, playGrumble } from '../audio/sfx.js';

// LV.RESTAURANT = ce fichier. LV.CITY = city.js (ville, point d'entrée — porte
// posée là-bas, et destination de l'Hôte : pas un niveau séparé, juste city
// rechargé avec la caméra basculée en vue de dessus, cf city.js/enterGtaView).

// Teinte ambre — même accent que la façade dans city.js, contraste chaud
// volontaire sur la salle bleu-violette (bars). Néons bleu/violet pour
// l'éclairage d'ambiance (lampadaires, cf buildNeonLamp) — teinte pâle pour la
// PointLight elle-même (plus de luminance perçue qu'un bleu/violet saturé),
// teinte saturée pour le fût visible.
const ACCENT_COL       = 0xFFAA33;
const NEON_BLUE        = 0x4477FF;
const NEON_VIOLET      = 0x9955FF;
const NEON_BLUE_LIGHT   = 0x99BBFF;
const NEON_VIOLET_LIGHT = 0xDDAAFF;

export function swapTrees() {}
export function heightFn() { return 0; }

export const atmosphere = {
  fogColor: 0x2E1E4E,
  fogNear:  16,
  fogFar:   68,
};

// Salle carrée, réduite de moitié — plus dense, rien n'a été retiré.
const HALF = 21;
const DOOR_X = HALF - 0.1, DOOR_Z = 5.5; // la porte, mur est, entre deux lampadaires
const DOOR_W = 1.7, DOOR_H = 4.05;       // demi-largeur et hauteur du passage
export const spawnPoint  = { x: 13, z: DOOR_Z }; // on vient d'entrer, dos à la porte
export const spawnFacing = Math.PI / 2;
export const bound       = HALF + 5;     // jusque dans la rue : les murs sont des colliders
export const boundCenter = { x: 0, z: 0 };
export const boundShape  = 'square';

// ── STATE ─────────────────────────────────────────────────────────────────────
const _decor    = [];
const _textures = [];
let _barmanNPC      = null;
let _chefNPC        = null;
let _chef2NPC       = null;
let _hostNPC        = null;
let _exitDoor       = null;
let _exitPanels     = null;
let _counterGlow    = null;
let _origTerrainMat = null;
let _waveTime       = null; // { value: number } — objet uniform partagé par les 4 murs
let _waiterNPC      = null;
let _tableSpots     = []; // [{x,z}] — remplie par scatterTables(), pour la ronde du serveur
let _exitCooldown   = 0;
const _sushiBelts   = []; // [{ beltGroup, plates: [{mesh, phase}] }]

function disposeObject(o) {
  if (o.geometry) o.geometry.dispose();
  if (o.material) { if (Array.isArray(o.material)) o.material.forEach(m => m.dispose()); else o.material.dispose(); }
}
function disposeGroup(o) { o.traverse(c => { if (c.isMesh) disposeObject(c); }); scene.remove(o); }
function track(o) { _decor.push(o); return o; }

// ── CANVAS KANJI ──────────────────────────────────────────────────────────────
function _kanjiCanvas(char, hexCol) {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S; canvas.height = S;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, S, S);
  const hex = '#' + hexCol.toString(16).padStart(6, '0');
  ctx.shadowColor = hex; ctx.shadowBlur = 26;
  ctx.fillStyle   = hex;
  ctx.font        = `bold ${Math.round(S * 0.72)}px serif`;
  ctx.textAlign   = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(char, S / 2, S / 2 + 4);
  const tex = new THREE.CanvasTexture(canvas);
  _textures.push(tex);
  return tex;
}

// ── DÉCOR ─────────────────────────────────────────────────────────────────────
function buildFloor() {
  const size = HALF * 2 + 20; // la caméra passe derrière les murs
  const geo  = new THREE.PlaneGeometry(size, size);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: 0x3E3670, shininess: 16 }));
  m.receiveShadow = true;
  scene.add(m);
  return m;
}

// Bar à cocktails — le bar tourne encore : bouteilles synthétisées à l'infini, recettes dérivées.
function buildCounter() {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(9, 0.3, 2.2), mat(0x5C548C));
  top.position.y = 1.05; g.add(top);
  const base = new THREE.Mesh(new THREE.BoxGeometry(8.8, 1.0, 2.0), mat(0x443C68));
  base.position.y = 0.5; g.add(base);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(9.1, 0.05, 2.3), new THREE.MeshBasicMaterial({ color: ACCENT_COL }));
  trim.position.y = 1.21; g.add(trim);

  const bottleCols = [0x33FF99, 0xFF3388, 0x33CCFF, 0xFFCC33, 0xAA66FF];
  for (let i = 0; i < 14; i++) {
    const bh  = rr(0.4, 0.75);
    const col = rp(bottleCols);
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.11, bh, 6),
      new THREE.MeshPhongMaterial({ color: col, emissive: col, emissiveIntensity: 0.5, flatShading: true })
    );
    bottle.position.set(-4 + i * 0.62, 1.65 + bh * 0.5, -0.7);
    g.add(bottle);
  }
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.08, 0.5), mat(0x443C68));
  shelf.position.set(0, 1.6, -0.7); g.add(shelf);

  _counterGlow = new THREE.PointLight(0xFFAA55, 3.0, 14);
  _counterGlow.position.set(0, 2.4, 0); g.add(_counterGlow);

  g.position.set(0, 0, -17);
  scene.add(g);
  enableShadows(g);
  return g;
}

// Bar à sushi — grand comptoir en bois clair (tranche volontairement avec la
// salle bleu-violette), vitrine réfrigérée, enseigne kanji suspendue, lanternes,
// et un vrai kaiten — plateaux qui tournent en boucle ovale sur toute sa longueur.
// cx/cz/rotY : deux exemplaires posés sur des murs différents (cf load()).
const SUSHI_PLATE_COUNT = 14;
const SUSHI_A = 5.4, SUSHI_B = 1.1; // demi-grand/demi-petit axe de la boucle ovale

function buildSushiBar(cx, cz, rotY) {
  const g = new THREE.Group();
  const woodMat  = mat(0x9A7248);
  const woodDark = mat(0x5A3E24);

  const top = new THREE.Mesh(new THREE.BoxGeometry(12, 0.3, 3.0), woodMat);
  top.position.y = 1.05; g.add(top);
  const base = new THREE.Mesh(new THREE.BoxGeometry(11.8, 1.0, 2.8), woodDark);
  base.position.y = 0.5; g.add(base);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(12.1, 0.05, 3.1), new THREE.MeshBasicMaterial({ color: ACCENT_COL }));
  trim.position.y = 1.21; g.add(trim);

  // Vitrine réfrigérée
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(11.2, 0.5, 2.4),
    new THREE.MeshPhongMaterial({ color: 0x88CCEE, transparent: true, opacity: 0.28, shininess: 140 })
  );
  glass.position.y = 1.55; g.add(glass);
  [-5.9, 5.9].forEach(x => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 2.4), mat(0x2A1E12));
    post.position.set(x, 1.55, 0); g.add(post);
  });

  // Kaiten — boucle ovale de plateaux, cf animate()
  const beltGroup = new THREE.Group();
  const plateCols = [0xFF6688, 0x88FFCC, 0xFFD966, 0xFF9955, 0x99DDFF];
  const plates = [];
  for (let i = 0; i < SUSHI_PLATE_COUNT; i++) {
    const phase = (i / SUSHI_PLATE_COUNT) * Math.PI * 2;
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.05, 10),
      new THREE.MeshBasicMaterial({ color: rp(plateCols) })
    );
    beltGroup.add(plate);
    plates.push({ mesh: plate, phase });
  }
  beltGroup.position.set(0, 1.35, 0.9);
  g.add(beltGroup);
  _sushiBelts.push({ beltGroup, plates });

  // Enseigne kanji "鮨" suspendue
  const signTex = _kanjiCanvas('鮨', ACCENT_COL);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 2.4),
    new THREE.MeshBasicMaterial({ map: signTex, transparent: true, side: THREE.DoubleSide })
  );
  sign.position.set(0, 3.6, -1.3); g.add(sign);

  // Lanternes rouges suspendues de chaque côté
  [-4.5, 4.5].forEach(x => {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 4), mat(0x1A1622));
    cord.position.set(x, 3.4, -1.2); g.add(cord);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshBasicMaterial({ color: 0xDD3322 }));
    lantern.position.set(x, 3.0, -1.2); g.add(lantern);
  });

  g.position.set(cx, 0, cz);
  g.rotation.y = rotY;
  scene.add(g);
  enableShadows(g);
  return g;
}

// Table basse, tabourets, assiette de sushi que personne ne viendra manger.
function buildTable(x, z) {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.08, 10), mat(0x5C548C));
  top.position.y = 0.62; g.add(top);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.6, 6), mat(0x443C68));
  foot.position.y = 0.3; g.add(foot);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.5, 8), mat(0x4A4278));
    stool.position.set(Math.cos(a) * 1.5, 0.25, Math.sin(a) * 1.5);
    g.add(stool);
  }
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 10), mat(0xE8E0D0));
  plate.position.y = 0.66; g.add(plate);
  for (let i = 0; i < 3; i++) {
    const piece = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.08, 0.2),
      new THREE.MeshPhongMaterial({ color: 0xFF6688, emissive: 0x441122, flatShading: true })
    );
    piece.position.set(Math.cos(i * 2.1) * 0.12, 0.71, Math.sin(i * 2.1) * 0.12);
    g.add(piece);
  }
  g.rotation.y = rr(0, Math.PI * 2);
  g.position.set(x, 0, z);
  scene.add(g);
  enableShadows(g);
  return g;
}

// Lampadaire néon — colonne lumineuse fine (pas un lampadaire de rue avec tête
// déportée : plus simple, se lit mieux comme "néon"). La moitié portent une
// vraie PointLight en teinte pâle (plus de luminance perçue qu'un bleu/violet
// saturé) — au-delà du ≤3/niveau habituel (cf CLAUDE.md), assumé ici : la
// salle est petite et fermée, et la lisibilité prime sur la règle par défaut.
function buildNeonLamp(cx, cz, col, lightCol, withLight) {
  const g = new THREE.Group();
  const h = rr(5, 7);
  const colMat = new THREE.MeshBasicMaterial({ color: col });
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, h, 10), colMat);
  pillar.position.y = h * 0.5; g.add(pillar);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 12), colMat);
  base.position.y = 0.04; g.add(base);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), colMat);
  cap.position.y = h; g.add(cap);
  if (withLight) {
    const pl = new THREE.PointLight(lightCol, 9, 24);
    pl.position.y = h * 0.55; g.add(pl);
  }
  g.position.set(cx, 0, cz);
  scene.add(g);
  return g;
}

const LAMP_POSITIONS = [
  { x:  11, z: -11, col: NEON_BLUE,   lightCol: NEON_BLUE_LIGHT,   light: true  },
  { x: -11, z: -11, col: NEON_VIOLET, lightCol: NEON_VIOLET_LIGHT, light: true  },
  { x:  11, z:  11, col: NEON_VIOLET, lightCol: NEON_VIOLET_LIGHT, light: true  },
  { x: -11, z:  11, col: NEON_BLUE,   lightCol: NEON_BLUE_LIGHT,   light: true  },
  { x:   0, z: -11, col: NEON_BLUE,   lightCol: null,              light: false },
  { x:   0, z:  11, col: NEON_VIOLET, lightCol: null,              light: false },
  { x:  11, z:   0, col: NEON_VIOLET, lightCol: null,              light: false },
  { x: -10, z:   0, col: NEON_BLUE,   lightCol: null,              light: false },
];

// Murs d'enceinte — même principe que buildMountainRing (mountains.js/city.js) :
// une bande qui referme le niveau sur son pourtour, adaptée à un plan carré
// plutôt que polaire. Pas un papier peint (motif qui se répète) mais un shader
// procédural — un seul environnement de vagues qui enveloppe les 4 murs,
// façon Ultraviolet (Paul Pairet) : la salle projetée plutôt que décorée.
// uOffset décale la phase par mur (0,1,2,3) pour que le motif continue d'un
// mur à l'autre au lieu de montrer 4 fois le même écran isolé.
const _WAVE_VERT = `
  varying vec2 vUv;
  varying vec3 vW;
  void main() {
    vUv = uv;
    vW = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const _WAVE_FRAG = `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uOffset;
  varying vec3 vW;
  void main() {
    if (vW.x > ${(HALF - 1).toFixed(1)} && abs(vW.z - ${DOOR_Z.toFixed(2)}) < ${DOOR_W.toFixed(2)} && vW.y < ${DOOR_H.toFixed(2)}) discard; // le passage de la porte
    float u = vUv.x + uOffset;
    float v = vUv.y;
    vec3 col = vec3(0.02, 0.012, 0.05);

    for (int i = 0; i < 6; i++) {
      float fi    = float(i);
      float speed = 0.05 + fi * 0.035;
      float freq  = 0.55 + fi * 0.32;
      float amp   = 0.14 - fi * 0.013;
      float yBase = 0.16 + fi * 0.13;
      float wave  = sin(u * freq * 6.2831 + uTime * speed * 6.2831 + fi * 2.3) * amp;
      float d     = abs(v - (yBase + wave));
      float line  = smoothstep(0.06, 0.0, d);

      float hueT    = fract(uTime * 0.02 + fi * 0.11 + u * 0.05);
      vec3  waveCol = mix(vec3(0.28, 0.5, 1.0), vec3(0.85, 0.28, 1.0), sin(hueT * 6.2831) * 0.5 + 0.5);
      col += line * waveCol * 1.6;
    }

    // respiration ambiante — lecture "environnement" plutôt que "motif fixe"
    float glow = 0.05 + 0.05 * sin(uTime * 0.15 + u * 1.4);
    col += glow * vec3(0.35, 0.2, 0.6);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function _makeWaveMaterial(offset, side) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: _waveTime, uOffset: { value: offset } },
    side, // seulement vers la salle : une caméra passée derrière un mur voit toujours la sonde
    vertexShader: _WAVE_VERT,
    fragmentShader: _WAVE_FRAG,
  });
}

function buildWaveWalls() {
  _waveTime = { value: 0 };

  const wallH   = 7;
  const trimMat = new THREE.MeshBasicMaterial({ color: ACCENT_COL, side: THREE.DoubleSide });
  const span    = HALF * 2 + 1;

  const walls = [
    { x: 0, z: -HALF, rotY: 0, side: THREE.FrontSide },
    { x: 0, z:  HALF, rotY: 0, side: THREE.BackSide },
    { x: -HALF, z: 0, rotY: Math.PI / 2, side: THREE.FrontSide },
    { x:  HALF, z: 0, rotY: Math.PI / 2, side: THREE.BackSide },
  ];
  walls.forEach(({ x, z, rotY, side }, i) => {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(span, wallH), _makeWaveMaterial(i, side));
    wall.position.set(x, wallH * 0.5, z);
    wall.rotation.y = rotY;
    scene.add(wall);
    track(wall);

    const trim = new THREE.Mesh(new THREE.PlaneGeometry(span, 0.16), trimMat);
    trim.position.set(x, wallH + 0.08, z);
    trim.rotation.y = rotY;
    scene.add(trim);
    track(trim);
  });
}

// ── TABLES — dispersion organique, pas de quadrillage ────────────────────────
const TABLE_COUNT    = 26;
const TABLE_MIN_DIST = 4;

function _isSpotFree(x, z, reservedZones, placed, minDist) {
  for (const zn of reservedZones) {
    const dx = x - zn.x, dz = z - zn.z;
    if (dx * dx + dz * dz < zn.r * zn.r) return false;
  }
  for (const p of placed) {
    const dx = x - p.x, dz = z - p.z;
    if (dx * dx + dz * dz < minDist * minDist) return false;
  }
  return true;
}

function scatterTables(reservedZones) {
  const placed = [];
  const RANGE  = HALF - 5;
  for (let i = 0; i < TABLE_COUNT; i++) {
    let tx, tz, tries = 0;
    do {
      tx = rr(-RANGE, RANGE); tz = rr(-RANGE, RANGE);
      tries++;
    } while (!_isSpotFree(tx, tz, reservedZones, placed, TABLE_MIN_DIST) && tries < 40);
    if (!_isSpotFree(tx, tz, reservedZones, placed, TABLE_MIN_DIST)) continue;
    placed.push({ x: tx, z: tz });
    track(buildTable(tx, tz));
  }
  _tableSpots = placed;
}

// ── DROIDS ────────────────────────────────────────────────────────────────────
function _droidBody(chestCol) {
  const g = new THREE.Group();
  [-0.2, 0.2].forEach(ox => {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, 0.22), mat(0x5A5880));
    l.position.set(ox, 0.45, 0); g.add(l);
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.0, 0.42), mat(0x5A5880));
  body.position.y = 1.4; g.add(body);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.44), new THREE.MeshBasicMaterial({ color: chestCol }));
  chest.position.y = 1.5; g.add(chest);
  [-0.5, 0.5].forEach(ox => {
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.75, 0.18), mat(0x5A5880));
    a.position.set(ox, 1.4, 0); g.add(a);
  });
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.42), mat(0x6A6898));
  head.position.y = 2.12; g.add(head);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.06), new THREE.MeshBasicMaterial({ color: chestCol }));
  visor.position.set(0, 2.12, 0.24); g.add(visor);
  return g;
}

function makeBarman(x, z) {
  const g = _droidBody(0xFFAA33);
  g.rotation.y = Math.PI;
  g.position.set(x, 0, z);
  scene.add(g);
  enableShadows(g);
  occupiedPositions.push({ x, z });
  const npc = {
    mesh: g, name: 'Barman',
    lines: DIALOGUES.lr_barman,
    lineIndex: 0, type: 'immobile', visible: true, hitR: 0.5, gameModule: null,
    raceState: null, pacteState: null,
  };
  npcs.push(npc);
  return npc;
}

function makeChef(x, z, rotY, name) {
  const g = _droidBody(0xEEDDCC);
  g.rotation.y = rotY;
  g.position.set(x, 0, z);
  scene.add(g);
  enableShadows(g);
  occupiedPositions.push({ x, z });
  const npc = {
    mesh: g, name,
    lines: DIALOGUES.lr_chef,
    lineIndex: 0, type: 'immobile', visible: true, hitR: 0.5, gameModule: null,
    raceState: null, pacteState: null,
  };
  npcs.push(npc);
  return npc;
}

// ── SERVEUR — ronde de table en table, gronde si on saute ───────────────────
// gameModule suit le contrat attendu par npc.js pour type:'wanderer'
// (pickTarget/update, cf minigames/race.js) : ronde normale entre les tables
// réellement placées (_tableSpots, rempli par scatterTables) ; quand
// triggerWaiterScold() est appelé (saut bloqué, cf player.js/setOnJumpBlocked),
// il crie tout de suite, vire au rouge et accourt, reste planté devant le
// joueur, puis reprend sa ronde.
const WAITER_SHOUT = MISC.waiterShout;

const waiterModule = {
  pickTarget(npc) {
    if (npc.scolding) return;
    const spot = _tableSpots.length ? rp(_tableSpots) : { x: 0, z: 0 };
    npc.targetX       = spot.x + rr(-1, 1);
    npc.targetZ       = spot.z + rr(-1, 1);
    npc.speed         = rr(1.2, 2.0);
    npc.nextDirChange = rr(4, 9);
  },
  update(npc, dt, playerPos) {
    // Le marcheur générique (npc.js) flotte à 0,8 u et tourne sur lui-même, comme la Sphère rouge.
    npc.mesh.position.y = 0;
    npc.mesh.rotation.y = Math.atan2(npc.targetX - npc.mesh.position.x, npc.targetZ - npc.mesh.position.z);
    npc.anger += ((npc.scolding ? 1 : 0) - npc.anger) * Math.min(1, dt * (npc.scolding ? 12 : 1.5));
    for (const k of npc.skin) {
      k.m.color.lerpColors(k.color, k.glow ? ANGRY_GLOW : ANGRY, npc.anger);
      k.m.emissive?.setScalar(0).lerp(ANGRY, npc.anger * 0.45);
    }
    if (!npc.scolding) return;
    npc.targetX = playerPos.x;
    npc.targetZ = playerPos.z;
    const p = npc.mesh.position, dx = playerPos.x - p.x, dz = playerPos.z - p.z, d = Math.hypot(dx, dz);
    if (d > 1.9) { const k = Math.min(d - 1.8, 7.5 * dt) / d; p.x += dx * k; p.z += dz * k; }
    else npc.scoldCooldown -= dt;
    if (npc.scoldCooldown <= 0) {
      npc.scolding = npc.paused = false;
      this.pickTarget(npc);
    }
  },
};

const ANGRY = new THREE.Color(0xD01818), ANGRY_GLOW = new THREE.Color(0xFFE070);
let _lastShout = 0;

// À chaque saut. `paused` : npc.js ne le promène plus, update() ci-dessus le fait courir.
function triggerWaiterScold() {
  if (!_waiterNPC) return;
  _waiterNPC.scolding = _waiterNPC.paused = true;
  _waiterNPC.scoldCooldown = 2.2;
  openDialogueRaw('Serveur', `
    <div style="font:700 20px/1.4 'Helvetica Neue',sans-serif;color:rgba(255,90,90,.95);letter-spacing:.03em;text-align:center;text-transform:uppercase;">
      ${WAITER_SHOUT}
    </div>
  `, null);
  scheduleAutoClose(2200);
  if (performance.now() - _lastShout > 1200) { _lastShout = performance.now(); playSfxOr('serveur-grogne', playGrumble, 0.8); }
}

function makeWaiter(x, z) {
  const g = _droidBody(0x66FFCC);
  g.position.set(x, 0, z);
  scene.add(g);
  enableShadows(g);
  occupiedPositions.push({ x, z });

  const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 12), mat(0xE8E0D0));
  tray.position.set(0.5, 1.35, 0);
  g.add(tray);

  const npc = {
    mesh: g, name: 'Serveur',
    lines: DIALOGUES.lr_serveur,
    lineIndex: 0, type: 'wanderer', visible: true, hitR: 0.5, gameModule: waiterModule,
    targetX: x, targetZ: z, speed: rr(1.2, 2.0), nextDirChange: rr(2, 4),
    scolding: false, scoldCooldown: 0, anger: 0,
    skin: g.children.map(o => ({ m: o.material, color: o.material.color.clone(), glow: !o.material.emissive })),
    raceState: null, pacteState: null,
  };
  npcs.push(npc);
  return npc;
}

function makeHost(x, z) {
  const g = _droidBody(0x33CCFF);
  g.position.set(x, 0, z);
  scene.add(g);
  enableShadows(g);
  occupiedPositions.push({ x, z });

  const _BTN   = `background:rgba(255,255,255,.05);color:rgba(255,248,235,.85);border:1px solid rgba(255,255,255,.18);padding:9px 20px;cursor:pointer;font:200 17px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em;border-radius:1px`;
  const _GHOST = `background:none;border:none;color:rgba(255,255,255,.3);padding:6px 16px;cursor:pointer;font:200 14px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em`;

  function openMain() {
    openDialogueRaw('HÔTE', `
      <div style="font:200 15px/1.8 'Helvetica Neue',sans-serif;color:rgba(255,255,255,.5);letter-spacing:.06em;margin-bottom:14px;">
        Un client. Après tout ce temps. Que souhaitez-vous ?
      </div>
      <div style="display:flex;flex-direction:column;gap:9px;align-items:center;">
        ${`<button id="h-city" style="${_BTN}">Sortir dans la ville</button>`}
        ${`<button id="h-close" style="${_GHOST}">Rester</button>`}
      </div>
    `, null);
    document.getElementById('h-city').addEventListener('click', () => { closeDialogue(); enterGtaView(); window._loadLevel(LV.CITY); });
    document.getElementById('h-close').addEventListener('click', closeDialogue);
  }

  const npc = {
    mesh: g, name: 'Hôte',
    lines: [], lineIndex: 0, type: 'immobile', visible: true, hitR: 0.5, gameModule: null,
    raceState: null, pacteState: null,
    customOpen: openMain,
  };
  npcs.push(npc);
  return npc;
}

// La porte de la façade (cityLook.js) vue de l'intérieur : bois, papier ambre, rideau rouge. Les deux battants coulissent à
// l'approche et on la traverse : un bout de rue de nuit derrière, le temps du fondu.

// La rue derrière la porte : [x, y, z, largeur, hauteur, profondeur, couleur]. Sous 6,8 u, pour ne pas dépasser des murs.
function _street() {
  const L = [[0, -0.015, -4, 16, 0.06, 8, 0x1C1440], [0, 3.4, -8, 26, 6.8, 0.1, 0x3A1C78]];
  for (let i = 0; i < 5; i++) L.push([-3.2 + i * 1.6, 0.025, -3.6, 0.8, 0.02, 2.6, 0x6A62A0]);
  for (const s of [-1, 1]) L.push([s * 5.4, 3.4, -4, 4, 6.8, 7.6, 0x0E0828]);
  [[-7.5, 6.6], [-5.2, 5.2], [-3.1, 6.7], [-1.1, 4.4], [0.9, 6], [3, 4.9], [5.1, 6.6], [7.4, 5.8]].forEach(([x, h], i) => {
    L.push([x, h / 2, -7.6 + (i % 2) * 0.5, 1.9, h, 0.3, i % 2 ? 0x150C36 : 0x22124E]);
    for (let y = 0.9; y < h - 0.5; y += 0.8) for (const u of [-0.55, 0, 0.55])
      if ((i * 7 + Math.round(y * 5) + Math.round(u * 9)) % 3 === 0) L.push([x + u, y, -7.4 + (i % 2) * 0.5, 0.3, 0.38, 0.06, i % 3 ? 0xFFB858 : 0x7FD8E8]);
  });
  for (const [x, y, h, c] of [[-2.3, 3.4, 2.4, 0x2AE0C0], [2.1, 2.6, 1.8, 0xFF3A90]]) L.push([x, y, -6.7, 0.5, h, 0.1, c]);
  const o = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ fog: false }), L.length), m = new THREE.Matrix4(), c = new THREE.Color();
  L.forEach(([x, y, z, w, h, d, k], i) => { o.setMatrixAt(i, m.makeScale(w, h, d).setPosition(x, y, z)); o.setColorAt(i, c.setHex(k)); });
  o.frustumCulled = false;
  return o;
}

function leave() { leaveRestaurant(); window._loadLevel(LV.CITY); }

function makeExitDoor() {
  const g = new THREE.Group(), wood = mat(0x5A3228), paper = new THREE.MeshBasicMaterial({ color: ACCENT_COL }), red = new THREE.MeshBasicMaterial({ color: 0x9A2438 });
  const box = (parent, x, y, z, w, h, d, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); parent.add(b); };
  for (const s of [-1, 1]) box(g, s * 1.85, 2.05, 0, 0.3, 4.1, 0.4, wood);
  box(g, 0, 4.2, 0, 4.6, 0.3, 0.5, wood);
  for (let i = 0; i < 4; i++) box(g, (i - 1.5) * 0.82, 3.45, 0.26, 0.76, 1.1, 0.04, red);
  const panels = [-1, 1].map(s => {
    const q = new THREE.Group();
    box(q, 0, 1.95, 0, 1.6, 3.7, 0.05, paper);
    for (const x of [-0.76, 0, 0.76]) box(q, x, 1.95, 0.04, 0.08, 3.7, 0.06, wood);
    for (const y of [0.15, 1.4, 2.6]) box(q, 0, y, 0.04, 1.6, 0.08, 0.06, wood);
    q.position.set(s * 0.82, 0, 0.08);
    g.add(q);
    return q;
  });
  g.add(_street());
  g.position.set(DOOR_X, 0, DOOR_Z);
  g.rotation.y = -Math.PI / 2;
  scene.add(g);
  _exitPanels = { panels, open: 0 };
  track(g);

  // Repère à part : un PNJ immobile tourne vers la sonde.
  const anchor = new THREE.Object3D();
  anchor.position.set(DOOR_X - 1, 0, DOOR_Z);
  scene.add(anchor);
  const npc = {
    mesh: anchor, name: 'Sortie',
    lines: [], lineIndex: 0, type: 'immobile', visible: true, gameModule: null,
    raceState: null, pacteState: null,
    customOpen: leave,
  };
  npcs.push(npc);
  return npc;
}

// ── LOAD ──────────────────────────────────────────────────────────────────────
export function load(_scene) {
  triggerMonologue(MONOLOGUES.lr_arrival, 'lr_arrival');

  // Ce niveau est exclu du cycle jour/nuit (main.js) — sinon updateDayNight()
  // réécrase fog/lumières à chaque frame et notre ambiance ne tient jamais.
  // Contrôle manuel complet, façon levelAntenna.js/cave.js.
  // L'ambiant (AmbientLight) éclaire chaque surface de façon identique quelle
  // que soit sa normale : poussé trop haut, il écrase le dégradé de l'ombrage
  // et "aplatit" tout — gardé bas, en simple fill. Le sun (directionnel) porte
  // maintenant l'essentiel du volume/contraste, en teinte chaude neutre plutôt
  // que bleu-violet comme le reste : sans ce contraste de température, tout —
  // personnages compris — vire au mauve uniforme.
  sun.color.setHex(0xFFEEDD);
  sun.intensity = 3.4;
  sun.position.set(14, 30, 8);
  ambLight.color.setHex(0x362A5C);
  ambLight.intensity = 1.6;
  hemiLight.color.setHex(0x6A58B0);
  hemiLight.groundColor.setHex(0x201936);
  hemiLight.intensity = 1.5;
  skyMat.uniforms.topColor.value.setHex(0x18103A);
  skyMat.uniforms.midColor.value.setHex(0x241A44);
  skyMat.uniforms.botColor.value.setHex(0x2E1E4E);
  sunDisc.visible = false;
  sunHalo.visible = false;
  clouds.forEach(c => { c.visible = false; });
  renderer.setClearColor(0x2E1E4E, 1);

  // Terrain partagé (world.js) caché — il porte de vrais reliefs (collines),
  // incompatibles avec cet intérieur plat. Même pattern que city.js/island.js.
  _origTerrainMat       = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });

  track(buildFloor());
  buildWaveWalls();
  track(buildCounter());
  track(buildSushiBar(0, 17, Math.PI));        // mur nord
  track(buildSushiBar(-17, 0, Math.PI / 2));   // mur ouest
  LAMP_POSITIONS.forEach(l => track(buildNeonLamp(l.x, l.z, l.col, l.lightCol, l.light)));

  _barmanNPC = makeBarman(0, -15.5);
  _chefNPC   = makeChef(0, 15.5, 0, 'Chef Sushi');
  _chef2NPC  = makeChef(-15.5, 0, -Math.PI / 2, 'Chef Sushi');
  _hostNPC   = makeHost(15, -7);
  _exitDoor  = makeExitDoor();
  for (const [x, z, w, d] of [[0, -HALF - 3, HALF + 6, 3], [0, HALF + 3, HALF + 6, 3], [-HALF - 3, 0, 3, HALF + 6]]) addBoxCollider(x, z, w, d);
  for (const [a, b] of [[-HALF, DOOR_Z - DOOR_W], [DOOR_Z + DOOR_W, HALF]]) addBoxCollider(HALF + 3, (a + b) / 2, 3, (b - a) / 2);

  // Réservé avant la dispersion des tables — bars, PNJ fixes et lampadaires.
  const reservedZones = [
    { x: 0, z: -17, r: 9 },
    { x: 0, z: 17, r: 9 },
    { x: -17, z: 0, r: 9 },
    { x: 15, z: -7, r: 4 },
    { x: 18, z: DOOR_Z, r: 4 },
    { x: spawnPoint.x, z: spawnPoint.z, r: 3 },
    ...LAMP_POSITIONS.map(l => ({ x: l.x, z: l.z, r: 2 })),
  ];
  scatterTables(reservedZones);

  // Le serveur démarre sur une table réelle plutôt qu'à une position fixe —
  // doit être créé après scatterTables() pour que _tableSpots soit rempli.
  const startSpot = _tableSpots.length ? rp(_tableSpots) : { x: 0, z: 5 };
  _waiterNPC = makeWaiter(startSpot.x, startSpot.z);

  // Pas de saut dans le restaurant — le serveur accourt et gronde à la place.
  setJumpBlocked(true);
  setOnJumpBlocked(triggerWaiterScold);
}

// ── UNLOAD ────────────────────────────────────────────────────────────────────
export function unload(_scene) {
  clearAmbientPool();
  setJumpBlocked(false);
  setOnJumpBlocked(null);

  sunDisc.visible = true;
  sunHalo.visible = true;
  clouds.forEach(c => { c.visible = true; });

  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }

  _decor.forEach(o => disposeGroup(o));
  _decor.length = 0;
  _textures.forEach(t => t.dispose());
  _textures.length = 0;

  if (_barmanNPC) { disposeGroup(_barmanNPC.mesh); const i = npcs.indexOf(_barmanNPC); if (i >= 0) npcs.splice(i, 1); _barmanNPC = null; }
  if (_chefNPC)   { disposeGroup(_chefNPC.mesh);   const i = npcs.indexOf(_chefNPC);   if (i >= 0) npcs.splice(i, 1); _chefNPC   = null; }
  if (_chef2NPC)  { disposeGroup(_chef2NPC.mesh);  const i = npcs.indexOf(_chef2NPC);  if (i >= 0) npcs.splice(i, 1); _chef2NPC  = null; }
  if (_hostNPC)   { disposeGroup(_hostNPC.mesh);   const i = npcs.indexOf(_hostNPC);   if (i >= 0) npcs.splice(i, 1); _hostNPC   = null; }
  if (_exitDoor)  { disposeGroup(_exitDoor.mesh);  const i = npcs.indexOf(_exitDoor);  if (i >= 0) npcs.splice(i, 1); _exitDoor  = null; }
  if (_waiterNPC) { disposeGroup(_waiterNPC.mesh); const i = npcs.indexOf(_waiterNPC); if (i >= 0) npcs.splice(i, 1); _waiterNPC = null; }

  _counterGlow = null;
  _waveTime    = null;
  _tableSpots  = [];
  _exitCooldown = 0;
  _sushiBelts.length = 0;
  occupiedPositions.length = 0;
}

// ── ANIMATE ───────────────────────────────────────────────────────────────────
export function animate(dt, now) {
  if (_counterGlow) _counterGlow.intensity = 3.0 + Math.sin(now * 1.6) * 0.3;
  if (_waveTime) _waveTime.value = now;
  for (const belt of _sushiBelts) {
    for (const p of belt.plates) {
      const a = p.phase + now * 0.5;
      p.mesh.position.set(Math.cos(a) * SUSHI_A, 0, Math.sin(a) * SUSHI_B);
    }
  }

  if (_exitDoor) {
    const p = getPlayer().position, dx = DOOR_X - p.x, dz = p.z - DOOR_Z, near = Math.hypot(dx, dz);
    _exitPanels.open += ((near < 6 ? 1 : 0) - _exitPanels.open) * Math.min(1, dt * 6);
    _exitPanels.panels.forEach((q, i) => { q.position.x = (i ? 1 : -1) * (0.82 + 1.5 * _exitPanels.open); });
    // Sortie au contact, sans appuyer sur E.
    if (_exitCooldown > 0) _exitCooldown -= dt;
    else if (dx < 1.2 && Math.abs(dz) < DOOR_W) { _exitCooldown = 2; leave(); }
  }
}
