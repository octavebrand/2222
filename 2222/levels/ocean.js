import * as THREE from 'three';
import { rand, randStream, rr, isFreeSpot, occupiedPositions, scene, terrainMesh_, _dummy, registerExclusionZone } from '../world.js';
import { dressOcean, undressOcean, setOceanLookPast, filamentNight } from './oceanLook.js';
import { makeTemple, makeStairway } from '../objects.js';
import { makeSeaCreature, makeSporeWisp, makeRedBall, npcs, closeDialogue } from '../npc.js';
import * as pacte  from '../minigames/pacte.js';
import * as race   from '../minigames/race.js';
import { initSpores, disposeSpores, setSporesHidden, FIELD_CX, FIELD_CZ, FIELD_R } from '../minigames/spores.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { initSonar, disposeSonar, addSonarTextNodes } from '../minigames/sonar.js';
import { makeMonolith, removeVestige, readStele, setSteleHidden } from '../vestiges.js';
import { makeDirector } from '../director.js';
import { makeJukebox } from '../jukebox.js';
import { makeMecano } from '../mecano.js';
import { scatterRocks, scatterGrass,
         scatterAmphoras, scatterFilaments,
         scatterSeaweed, scatterBubbles, scatterPlankton } from '../vegetation.js';
import { MONOLOGUES, VESTIGES, SONAR_NODES, SONAR_FIXED, SONAR_COMPLETION, VISITE } from '../dialogues.js';
import { unlockLevel, isPrologueOver, endPrologue, isSonarCollected, getTransmissionCount } from '../idle.js';
import { queueOceanDive } from '../cinematics/oceanDive.js';
import { queueGlance } from '../cinematics/tour.js';
import { placeBarker, disposeBarker } from '../rabatteur.js';
import { queueOceanMonolith } from '../cinematics/monolithOcean.js';
import { isCinematicQueued } from '../cinematics/index.js';
import { setPlayerFrozen } from '../player.js';
import { findWreckSpot, placeWreck } from '../wreck.js';
import { clearColliders, addCircleCollider } from '../collision.js';
import { announceTravel } from '../worldMap.js';
import { currentLevel } from '../levelManager.js';
import { save, isExplorationMode } from '../saveManager.js';
import { LV, storyNext } from '../levelIds.js';

// Complétion sonar → débloque le niveau suivant de l'histoire (STORY_ORDER).
function _onSonarComplete() {
  unlockLevel(storyNext(LV.OCEAN));
  announceTravel(storyNext(LV.OCEAN));
  save(currentLevel);
}

// ── HAUTEUR LOCALE — ville engloutie ─────────────────────────────────────────
function H4(x, z) {
  return Math.sin(x * .05) * Math.cos(z * .045) * 4.5
       + Math.sin(x * .12 + 1.8) * Math.cos(z * .10 + 0.9) * 2.2
       + Math.sin(x * .28) * Math.cos(z * .25) * 0.8;
}

function slope4(x, z) {
  const e = 0.5;
  const dx = (H4(x+e, z) - H4(x-e, z)) / (2*e);
  const dz = (H4(x, z+e) - H4(x, z-e)) / (2*e);
  return Math.min(1, Math.sqrt(dx*dx + dz*dz) * 0.6);
}

export const atmosphere = {
  fogColor:     0x0A0A1A,
  fogNear:      25,
  fogFar:       95,
  dayTimeStart: 180,
  skyPreset:    'default',
};

// Décor fixe : le même tirage à chaque visite (N en dev, ou le Dock, en tirent un autre).
export const defaultSeed = 8;

// ── STATE ─────────────────────────────────────────────────────────────────────
let _terrainMesh    = null;
let _origTerrainMat = null;
let _unregFarm      = null;
const _decorObjects = [];
let _grassMesh      = null;
let _rocksMesh      = null;
let _amphoraMeshes  = [];
let _filamentMeshes = [];
let _bubblesResult  = null;
let _planktonResult = null;
const _ambientLights    = [];
let _seaCreatureNPC     = null;
let _director           = null;
let _mecano = null;
let _jukebox            = null;
let _monolithNPC        = null;
let _wreck              = null;
let _sporeWispNPC       = null;
let _redBallNPC         = null;

// ── HELPERS LOCAUX ────────────────────────────────────────────────────────────
function putL(obj, x, z, dy) {
  obj.position.set(x, H4(x, z) + (dy || 0), z);
  scene.add(obj);
  return obj;
}

function track(obj) { _decorObjects.push(obj); return obj; }

const _stoneMats = [0xD8D0C0, 0xC8C0B0, 0xDDD5C5, 0xC5BDB0];
function stoneMat() {
  return new THREE.MeshPhongMaterial({
    color: _stoneMats[Math.floor(rand() * _stoneMats.length)],
    flatShading: true
  });
}

// Colonne toujours cassée
function makeBrokenColumn(x, z) {
  const g    = new THREE.Group();
  const h    = rr(3, 9), r = rr(.22, .55);
  const realH = h * rr(.15, .65);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r * .88, r, realH, 8), stoneMat());
  shaft.position.y = realH * .5;
  g.add(shaft);
  // Débris au pied
  if (rand() < .6) {
    const chip = new THREE.Mesh(new THREE.IcosahedronGeometry(rr(.15, .4), 0), stoneMat());
    chip.position.set(rr(-r*2, r*2), rr(.1, .3), rr(-r*2, r*2));
    chip.rotation.set(rand()*Math.PI, rand()*Math.PI, rand()*Math.PI*.4);
    g.add(chip);
  }
  // Fût couché au sol parfois
  if (rand() < .35) {
    const fallen = new THREE.Mesh(new THREE.CylinderGeometry(r*.85, r*.85, h*rr(.3,.7), 8), stoneMat());
    fallen.rotation.z = Math.PI/2 + (rand()-.5)*.3;
    fallen.rotation.y = rand()*Math.PI*2;
    fallen.position.set(rr(-2,2), r*.7, rr(-2,2));
    g.add(fallen);
  }
  g.rotation.y = rand()*Math.PI*2;
  putL(g, x, z, 0);
  addCircleCollider(x, z, r, g.position.y + realH, g);
  return g;
}

// Arche : deux colonnes cassées + linteau
function makeArch(cx, cz) {
  const g       = new THREE.Group();
  const spacing = rr(2.2, 4.0);
  const h       = rr(5, 8), r = rr(.22, .42);

  [-spacing/2, spacing/2].forEach(ox => {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r*.88, r, h, 8), stoneMat());
    shaft.position.set(ox, h*.5, 0);
    g.add(shaft);
  });
  const lintel = new THREE.Mesh(
    new THREE.CylinderGeometry(.15, .15, spacing + .3, 7),
    stoneMat()
  );
  lintel.rotation.z = Math.PI/2;
  lintel.position.set(0, h, 0);
  g.add(lintel);
  // Clé de voûte tombée parfois
  if (rand() < .5) {
    const key = new THREE.Mesh(new THREE.IcosahedronGeometry(rr(.2,.5), 0), stoneMat());
    key.position.set(rr(-spacing*.3, spacing*.3), rr(.3,.8), rr(-.5,.5));
    g.add(key);
  }

  g.rotation.y = rand()*Math.PI*2;
  g.position.set(cx, H4(cx, cz), cz);
  scene.add(g);
  const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y);
  for (const ox of [-spacing/2, spacing/2]) addCircleCollider(cx + ox * c, cz - ox * s, r, g.position.y + h, g);
  return g;
}

// Colonne presque entièrement enfouie — seul le sommet brisé émerge
function makeBuriedColumn(x, z) {
  const g     = new THREE.Group();
  const r     = rr(.25, .55);
  const visH  = rr(0.3, 1.2);  // hauteur visible
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r * .88, r, visH, 8), stoneMat());
  shaft.position.y = visH * .5;
  g.add(shaft);
  // Tranche brisée au sommet
  const top = new THREE.Mesh(new THREE.CylinderGeometry(r * .5, r * .85, r * .4, 7), stoneMat());
  top.position.y = visH + r * .15;
  top.rotation.y = rand() * Math.PI;
  g.add(top);
  g.rotation.y = rand() * Math.PI * 2;
  putL(g, x, z, 0);
  addCircleCollider(x, z, r, g.position.y + visH, g);
  return g;
}

// ── TERRAIN LOCAL ─────────────────────────────────────────────────────────────
function buildTerrain() {
  const geo  = new THREE.PlaneGeometry(200, 200, 110, 110);
  geo.rotateX(-Math.PI/2);
  const pos  = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h  = H4(x, z);
    pos.setY(i, h);

    const ht   = Math.max(0, Math.min(1, (h + 5) / 8));
    const sl   = slope4(x, z);
    const noise = (rand() - .5) * 0.025;

    // Fond très sombre bleuté → zones hautes gris-bleu
    let r = 0.12 + ht * 0.10;
    let g = 0.14 + ht * 0.10;
    let b = 0.18 + ht * 0.10;

    // Zones pentues → brun rouille (sédiments)
    r += sl * 0.16;
    g -= sl * 0.04;
    b -= sl * 0.03;

    cols[i*3]   = Math.max(0, Math.min(1, r + noise));
    cols[i*3+1] = Math.max(0, Math.min(1, g + noise * .7));
    cols[i*3+2] = Math.max(0, Math.min(1, b + noise * .4));
  }

  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

  const mesh = new THREE.Mesh(geo,
    new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 2 })
  );
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// Flash du passé (monolithe) : la mer s'était retirée, le fond était à sec. Plus de vie marine,
// sable à la place du fond sombre ; les ruines, elles, étaient déjà là. Lumières mises à 0 sans
// être retirées (en changer le nombre recompilerait tous les shaders).
function _setPast(on) {
  setOceanLookPast(on);
  for (const m of [_grassMesh, _bubblesResult?.mesh, _planktonResult?.points, ..._filamentMeshes]) if (m) m.visible = !on;
  if (_terrainMesh) _terrainMesh.material.color.setRGB(...(on ? [4.2, 3.4, 2.1] : [1, 1, 1]));
  for (const pl of _ambientLights) {
    if (on) { pl.userData.pastI = pl.intensity; pl.intensity = 0; }
    else if (pl.userData.pastI !== undefined) { pl.intensity = pl.userData.pastI; delete pl.userData.pastI; }
  }
  for (const n of npcs) {
    if (n === _monolithNPC) continue;
    n.mesh.traverse(c => {
      if (c.isLight) {
        if (on) { c.userData.pastI = c.intensity; c.intensity = 0; }
        else if (c.userData.pastI !== undefined) { c.intensity = c.userData.pastI; delete c.userData.pastI; }
      } else if (c.isMesh || c.isPoints || c.isSprite || c.isLine) c.visible = !on;
    });
  }
  if (_wreck) _wreck.group.visible = !on;
  setSporesHidden(on);
  setSteleHidden(_monolithNPC, on);
}

// ── LOAD ──────────────────────────────────────────────────────────────────────
export function load(_scene) {
  if (!isPrologueOver()) {
    // La perte est appliquée ici, avant la plongée : elle doit être dans la save écrite à la fin
    // de loadLevel même si le joueur quitte pendant la cinématique.
    endPrologue();
    queueOceanDive();
  } else {
    triggerMonologue(MONOLOGUES.l4_arrival, 'l4_arrival');
  }
  randStream('stele');
  _monolithNPC = makeMonolith(28, -18, H4, VESTIGES.l4_monolith);
  // Chaque lecture : flash du passé, une fois la stèle refermée (même mécanique que la forêt).
  _monolithNPC.customOpen = () => {
    readStele(_monolithNPC);
    setPlayerFrozen(true);
    queueOceanMonolith({ monolith: _monolithNPC.mesh, setPast: _setPast, wreck: _wreck });
    setTimeout(closeDialogue, VESTIGES.l4_monolith.length * 38 + 1200);
  };
  // L'épave d'un chalutier, posée tôt : son emplacement est réservé avant le semis du décor.
  // Le flash du passé de la stèle la montre neuve, au même endroit.
  const mp = _monolithNPC.mesh.position;
  // Les deux PNJ posés à coordonnées fixes plus bas : ils ne passent pas par isFreeSpot, l'épave doit les éviter.
  occupiedPositions.push({ x: -30, z: -24 }, { x: 8, z: -6 });
  _wreck = placeWreck(findWreckSpot(mp, new THREE.Vector3(mp.x, 0, mp.z).normalize(), H4), H4, mp);

  randStream('sphere');
  let rbx, rbz;
  do { rbx = rr(-55, 55); rbz = rr(-55, 55); } while (!isFreeSpot(rbx, rbz, 8));
  _redBallNPC = makeRedBall(rbx, rbz, 1);
  _origTerrainMat        = terrainMesh_.material;
  terrainMesh_.material  = new THREE.MeshBasicMaterial({ visible: false });
  _terrainMesh           = buildTerrain();

  // Zone champ de spores — enregistrée en premier pour que tout le placement suivant l'évite
  _unregFarm = registerExclusionZone(FIELD_CX, FIELD_CZ, FIELD_R);

  randStream('ruines');
  // 25 colonnes isolées toujours cassées
  for (let i = 0; i < 25; i++) {
    const x = rr(-65, 65), z = rr(-65, 65);
    if (!isFreeSpot(x, z, 4)) continue;
    track(makeBrokenColumn(x, z));
    occupiedPositions.push({ x, z });
  }

  // 5 clusters de 4-6 colonnes serrées
  for (let c = 0; c < 5; c++) {
    const cx = rr(-58, 58), cz = rr(-58, 58);
    if (!isFreeSpot(cx, cz, 12)) continue;
    occupiedPositions.push({ x: cx, z: cz });
    const count = 4 + Math.floor(rand() * 3);
    const angle = rand() * Math.PI;
    for (let i = 0; i < count; i++) {
      const spacing = rr(1.5, 3.0);
      track(makeBrokenColumn(cx + Math.cos(angle) * i * spacing, cz + Math.sin(angle) * i * spacing));
    }
  }

  // 3 temples
  for (let i = 0; i < 3; i++) {
    const x = rr(-60, 60), z = rr(-60, 60);
    if (!isFreeSpot(x, z, 6)) continue;
    track(makeTemple(x, z, H4));
    occupiedPositions.push({ x, z });
  }

  // 8 arches
  for (let i = 0; i < 8; i++) {
    const x = rr(-65, 65), z = rr(-65, 65);
    if (!isFreeSpot(x, z, 6)) continue;
    track(makeArch(x, z));
    occupiedPositions.push({ x, z });
  }

  // 5 escaliers
  for (let i = 0; i < 5; i++) {
    const x = rr(-65, 65), z = rr(-65, 65);
    if (!isFreeSpot(x, z, 6)) continue;
    track(makeStairway(x, z, H4));
    occupiedPositions.push({ x, z });
  }

  // 15 colonnes enfouies — très courtes, comme si elles émergent à peine du sol
  for (let i = 0; i < 15; i++) {
    const x = rr(-65, 65), z = rr(-65, 65);
    if (!isFreeSpot(x, z, 4)) continue;
    track(makeBuriedColumn(x, z));
    occupiedPositions.push({ x, z });
  }

  // Les places de 10 méduses : leur forme et leur dérive sont dans oceanLook.js.
  randStream('meduses');
  const medusas = Array.from({ length: 10 }, () => {
    let x, z;
    do { x = rr(-65, 65); z = rr(-65, 65); } while (Math.hypot(x - mp.x, z - mp.z) < 14); // pas devant la stèle ni son flash
    return { x, z, bodyR: rr(0.8, 1.8), baseY: H4(x, z) + rr(5, 12), floatSpeed: rr(0.3, 0.7), a: rr(0, Math.PI * 2), d: rr(2.5, 5), v: rr(0.05, 0.09) };
  });

  const _avoidFarm = (x, z) => isFreeSpot(x, z, 2);

  randStream('semis');
  // Amphores enfouies — ruines aquatiques
  _amphoraMeshes = scatterAmphoras(25, H4, _avoidFarm);

  // Filaments bioluminescents — mystère
  _filamentMeshes = scatterFilaments(84, H4, _avoidFarm);

  // Végétation minimale
  _grassMesh      = scatterGrass(200, H4, _avoidFarm);
  _rocksMesh      = scatterRocks(60, H4, _avoidFarm);
  const weeds     = scatterSeaweed(220, H4, _avoidFarm);
  _bubblesResult  = scatterBubbles(22, H4);
  _planktonResult = scatterPlankton(700, H4);

  randStream('pnj');
  _seaCreatureNPC = makeSeaCreature(-30, -24); // quadrant opposé aux créatures-hôtes
  _sporeWispNPC   = makeSporeWisp(8, -6);
  _director       = makeDirector(2, { near: true }); // Directeur — Circuit Océan
  _jukebox        = makeJukebox(1, { far: true });
  randStream('mecano');
  _mecano         = makeMecano();
  initSpores(H4);

  randStream('lumieres');
  // 5 lumières bioluminescentes — les point lights sont coûteuses, on limite
  for (let i = 0; i < 5; i++) {
    const x = rr(-60, 60), z = rr(-60, 60);
    const pl = new THREE.PointLight(0x4466FF, 2, 22);
    pl.position.set(x, H4(x, z) + rr(0.5, 2.5), z);
    scene.add(pl);
    _ambientLights.push(pl);
  }
  randStream('rabatteur');
  // Le rabatteur, près de l'arrivée, devant la vue de la sonde (elle regarde vers -Z). Absent jusqu'au retour de la
  // deuxième transmission (30/12) ; sa place reste réservée.
  const barker = isExplorationMode() || getTransmissionCount() >= 2 || isSonarCollected('rabatteur');
  for (let i = 0; i < 60; i++) {
    const a = rr(-0.75, -0.25) * Math.PI, r = rr(9, 14), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!isFreeSpot(x, z, 3) && i < 59) continue;
    occupiedPositions.push({ x, z });
    if (barker) placeBarker(H4, x, z);
    break;
  }
  // Après tout le décor : les points du sonar sont tirés au hasard à chaque visite, avant lui ils le décaleraient.
  initSonar({
    heightFn: H4,
    color: 0x00DDFF,
    hardcore: 'sonar-hardcore-ocean',
    pitch: [1.28, 1.28, -3.1], // pings sur G (ocean.mp3 en G mineur, −8 cents)
    nodes: [
      { x:  20, z: -35, text: SONAR_FIXED.ocean[0], reward: 600 },
      { x: -30, z:  20, text: SONAR_FIXED.ocean[1], reward: 600 },
      { x:  40, z:  30, text: SONAR_FIXED.ocean[2], reward: 600 },
      { x: -25, z: -40, text: SONAR_FIXED.ocean[3], reward: 600 },
    ],
    completion: { text: SONAR_COMPLETION.ocean, reward: 600 },
    onComplete: _onSonarComplete,
  });
  addSonarTextNodes(SONAR_NODES.ocean);
  dressOcean({ H: H4, terrain: _terrainMesh, medusas, weeds, filaments: _filamentMeshes, rocks: _rocksMesh,
               props: [_grassMesh, ..._amphoraMeshes], decor: _decorObjects, wreck: _wreck });
  // Les algues de scatterSeaweed n'ont fourni que leurs places et leurs couleurs.
  disposeObject(weeds.mesh); scene.remove(weeds.mesh);
  // Le mécano appelle (mecano.js) ; son tuto fini, un regard sur le jardin dont il vient de parler.
  _mecano.npc.afterTuto = () => queueGlance('ocean-jardin', _gardenStop);
}

// Le jardin vu de haut et de loin : le champ fait 14 u de rayon.
const _gardenStop = () => ({ at: new THREE.Vector3(FIELD_CX, H4(FIELD_CX, FIELD_CZ), FIELD_CZ), h: 0.5, d: 20, elev: 0.75, ...VISITE.ocean.jardin });

// Visite guidée (cinematics/tour.js) : depuis le menu Tab seulement (30/12), c'est le mécano qui appelle à l'arrivée.
export function tour() {
  const V = VISITE.ocean;
  return [
    _mecano      && { obj: _mecano.npc.mesh, h: 1.4, ...V.mecano },
    _gardenStop(),
    _monolithNPC && { obj: _monolithNPC.mesh, h: 1.8, ...V.stele },
    _director    && { obj: _director.npc.mesh, h: 1.4, ...V.directeur },
    _jukebox     && { obj: _jukebox.npc.mesh, h: 1.2, ...V.dock },
  ].filter(Boolean);
}

// ── DISPOSE HELPERS ───────────────────────────────────────────────────────────
function disposeObject(obj) {
  if (obj.geometry) obj.geometry.dispose();
  if (obj.material) {
    if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
    else obj.material.dispose();
  }
}

function disposeGroup(obj) {
  obj.traverse(child => { if (child.isMesh) disposeObject(child); });
  scene.remove(obj);
}

// ── UNLOAD ────────────────────────────────────────────────────────────────────
export function unload(_scene) {
  // Gelée à la lecture de la stèle, la sonde n'est dégelée que par la fin du flash : parti avant
  // qu'il démarre, la file le jette et personne ne la libère.
  if (isCinematicQueued('monolithe-ocean')) setPlayerFrozen(false);
  clearAmbientPool();
  disposeSonar();
  undressOcean();
  if (_unregFarm) { _unregFarm(); _unregFarm = null; }
  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }
  if (_terrainMesh) { disposeObject(_terrainMesh); scene.remove(_terrainMesh); _terrainMesh = null; }

  _decorObjects.forEach(o => disposeGroup(o));
  _decorObjects.length = 0;

  if (_rocksMesh)  { disposeObject(_rocksMesh);  scene.remove(_rocksMesh);  _rocksMesh  = null; }
  if (_grassMesh)  { disposeObject(_grassMesh);  scene.remove(_grassMesh);  _grassMesh  = null; }
  if (_bubblesResult)  { disposeObject(_bubblesResult.mesh);  scene.remove(_bubblesResult.mesh);  _bubblesResult  = null; }
  if (_planktonResult) {
    _planktonResult.points.geometry.dispose();
    _planktonResult.points.material.dispose();
    scene.remove(_planktonResult.points);
    _planktonResult = null;
  }

  _amphoraMeshes.forEach(m => { disposeObject(m); scene.remove(m); });
  _amphoraMeshes = [];
  _filamentMeshes.forEach(m => { disposeObject(m); scene.remove(m); });
  _filamentMeshes = [];

  _ambientLights.forEach(pl => scene.remove(pl));
  _ambientLights.length = 0;

  disposeSpores();

  if (_seaCreatureNPC) {
    pacte.dispose(_seaCreatureNPC);
    _seaCreatureNPC.mesh.traverse(child => {
      if (!child.isMesh) return;
      child.geometry.dispose();
      if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
      else child.material.dispose();
    });
    scene.remove(_seaCreatureNPC.mesh);
    _seaCreatureNPC = null;
  }

  if (_sporeWispNPC) {
    _sporeWispNPC.mesh.traverse(child => {
      if (!child.isMesh) return;
      child.geometry.dispose();
      if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
      else child.material.dispose();
    });
    scene.remove(_sporeWispNPC.mesh);
    _sporeWispNPC = null;
  }

  removeVestige(_monolithNPC); _monolithNPC = null;
  if (_wreck) { _wreck.dispose(); _wreck = null; }
  clearColliders();

  if (_redBallNPC) {
    race.dispose(_redBallNPC);
    _redBallNPC.mesh.traverse(child => {
      if (!child.isMesh) return;
      child.geometry.dispose();
      if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
      else child.material.dispose();
    });
    scene.remove(_redBallNPC.mesh);
    _redBallNPC = null;
  }

  if (_director) { _director.dispose(); _director = null; }
  if (_jukebox)  { _jukebox.dispose();  _jukebox  = null; }
  if (_mecano)   { _mecano.dispose();   _mecano   = null; }
  disposeBarker();
  occupiedPositions.length = 0;
}

export function animateOceanFloor(now) {
  // Bulles montantes
  if (_bubblesResult) {
    const { mesh, data } = _bubblesResult;
    for (let i = 0; i < data.length; i++) {
      const b  = data[i];
      const t  = (now * b.speed + b.phase) % 1;
      const dx = Math.sin(now * 0.5 + b.phase * 7) * 0.12;
      const dz = Math.cos(now * 0.4 + b.phase * 5) * 0.12;
      _dummy.position.set(b.sx + dx, b.sy + t * b.riseH, b.sz + dz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(b.size);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  // Plancton — dérive douce
  if (_planktonResult) {
    const { points, baseY, phases, speeds } = _planktonResult;
    const pos = points.geometry.attributes.position.array;
    for (let i = 0; i < phases.length; i++) {
      pos[i * 3 + 1] = baseY[i] + Math.sin(now * speeds[i] + phases[i]) * 0.45;
    }
    points.geometry.attributes.position.needsUpdate = true;
  }
}

export function animateFilaments() {
  if (!_filamentMeshes.length) return;
  const intensity = 0.05 + filamentNight() * 2.5;
  _filamentMeshes.forEach(m => { m.material.emissiveIntensity = intensity; });
}

export function swapTrees() {}
export { H4 as heightFn };
