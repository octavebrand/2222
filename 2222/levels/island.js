import * as THREE from 'three';
import { rr, isFreeSpot, occupiedPositions, scene, terrainMesh_, lerp, camera, renderer, _dummy, registerExclusionZone } from '../world.js';
import { makeTree, makeMedusa, makeSpiralPlant } from '../objects.js';
import { npcs, makeRedBall, makeMollusk, closeDialogue } from '../npc.js';
import { makeMonolith, removeVestige, readStele, setSteleHidden } from '../vestiges.js';
import * as race from '../minigames/race.js';
import { scatterPalms, scatterFerns, scatterFlowers, scatterRocks,
         scatterCorals, scatterAnemones, scatterSeaweed, scatterBubbles, scatterSeagrass,
         scatterFish, scatterPlankton } from '../vegetation.js';
import { triggerMonologue, clearAmbientPool } from '../monologue.js';
import { CYCLE, dayTime, sun, ambLight, hemiLight, sunDisc, sunHalo, sunSpriteMat,
         setSunAzimuthOffset } from '../sky.js';
import { audioManager } from '../audio/AudioManager.js';
import { makeDirector } from '../director.js';
import { makeJukebox } from '../jukebox.js';
import { makeMecano } from '../mecano.js';
import { getPlayer, setPlayerFrozen } from '../player.js';
import { MONOLOGUES, RELEVE, VESTIGES } from '../dialogues.js';
import { queueIslandMonolith } from '../cinematics/monolithIsland.js';
import { isCinematicQueued } from '../cinematics/index.js';
import { unlockLevel } from '../idle.js';
import { refreshPortalLocks } from '../portals.js';
import { getLastMainLevel, currentLevel } from '../levelManager.js';
import { save, isExplorationMode } from '../saveManager.js';
import { initPhotoZone, disposePhotoZone, inFrame, isPhotoUnlocked, grantCamera } from '../minigames/photo.js';
import { playOpticModule, stopOpticModule } from '../minigames/opticModule.js';
import { startIslandShooter, disposeIslandShooter, setPendingMission } from '../minigames/islandShooter/index.js';
import { MISSIONS } from '../minigames/islandShooter/missions.js';
import { playAbduction } from '../minigames/islandShooter/abduction.js';
import { playTimeTravel } from '../minigames/islandShooter/timeTravel.js';
import { playCartridge } from '../minigames/islandShooter/cartridge.js';
import { LV, storyNext } from '../levelIds.js';
import { makeRadio, disposeRadio } from '../minigames/islandShooter/radio.js';
import { makeCapsuleMachine, disposeCapsuleMachine } from '../minigames/islandShooter/capsules.js';

// Le cycle jour/nuit continue de tourner normalement (pas de lockDayTime) —
// animateIsland() se contente de doper la lumière quand la phase courante
// est proche du crépuscule, avec un fondu, pour un coucher de soleil "carte
// postale" sans figer le temps sur ce level.
const SUNSET_PHASE      = 0.70;
const SUNSET_HALF_WIDTH = 0.13;
// Sans décalage, l'azimut du cycle jour/nuit (identique pour tous les niveaux)
// place le coucher côté -Z à la phase 0.70 — pile dans la direction du volcan
// (VOLCANO_CZ = -45 plus bas), donc le soleil se couche "dans" la montagne au
// lieu de la mer. Décalé pour que le coucher tombe côté +Z (large ouvert, à
// l'opposé du volcan). Posé dans load()/retiré dans unload() — ce décalage
// est global (sky.js) et ne doit pas affecter les autres niveaux.
const SUN_AZ_OFFSET = Math.PI / 2 - SUNSET_PHASE * Math.PI * 2;

// hemiLight.intensity n'est réinitialisé par aucun système partagé (contrairement
// à sun/ambLight, remis à plat chaque frame par updateDayNight) — capturé une
// fois ici pour servir de base stable ; sinon toute modification relative
// (*=, lerp(courant, ...)) s'accumule frame après frame et ne se restaure jamais.
const HEMI_BASE = hemiLight.intensity;

// ── HAUTEUR LOCALE — île déserte ─────────────────────────────────────────────
// Le volcan est sculpté directement dans le relief marchable (pas un objet
// décoratif séparé) : un objet posé au sol ne peut jamais vraiment "coller" au
// terrain vu de près, et un volcan non-marchable n'a pas grand intérêt sur une
// île faite pour être explorée.
// Le joueur apparaît toujours à l'origine (0, heightFn(0,0), 0) — imposé par
// levelManager.js — le volcan reste donc décentré pour ne pas spawn dedans.
const BEACH_R           = 105; // rayon de l'île (centré à l'origine)
// Rayon marchable — le maillage terrain/eau fait déjà 460×460 (rayon 230),
// donc l'agrandir ne coûte rien (pas un vertex de plus) : juste plus d'océan
// exploitable dans un maillage déjà existant. Gardé sous 230 avec de la marge
// pour que le brouillard masque toujours le bord avant qu'il soit visible.
export const bound      = 180;
const VOLCANO_CX        = 0;
const VOLCANO_CZ        = -45; // décentré
const VOLCANO_TERRAIN_R = 95;  // rayon d'influence du relief du volcan — couvre presque
                                // tout le rayon de l'île, ne laisse qu'un mince liseré de plage
const PEAK_H            = 68;  // hauteur de la lèvre du cratère — empreinte au sol inchangée,
                                // pente bien plus raide
const CRATER_R          = 20;  // rayon du cratère
const CRATER_DEPTH      = 25;  // creux du cratère (doit excéder la pente naturelle du cône
                                // à ce rayon, sinon le centre reste plus haut que la lèvre)
// Roche nue seulement sur le dernier 1/6 de la hauteur, près du cratère — le
// reste (5/6) reste vert/jungle, même sur les pentes hautes.
// Calibré sur la hauteur RÉELLEMENT atteignable (la lèvre, pas PEAK_H) : le
// centre est creusé par le cratère, donc PEAK_H seul n'est jamais atteint —
// une bande calée sur PEAK_H*5/6 tombait au-delà du sommet réel et ne
// s'affichait jamais.
const RIM_H          = Math.pow(1 - CRATER_R / VOLCANO_TERRAIN_R, 1.25) * PEAK_H;
const ROCK_THRESHOLD = RIM_H * 5 / 6;

// Îlot rocheux au large (nord-ouest) : seul point hors de l'eau d'où l'île entière
// tient dans un cadre (cliché « L'île entière »). Plus loin, le fond est à -9 et
// la caméra serait sous l'eau ; plus près, l'île déborde du champ. À 145 u, la
// côte opposée (≈ 240 u) reste en deçà du plan lointain de la caméra (250).
// Piton (exposant > 1) et pas dôme : sur un sommet arrondi, la pente de l'îlot
// lui-même bouchait le bas du cadre.
const STACK_X = -102, STACK_Z = -102, STACK_R = 13, STACK_H = 18;

function H9(x, z) {
  const distIsland = Math.hypot(x, z);
  if (distIsland >= BEACH_R) {
    const t2 = Math.min(1, (distIsland - BEACH_R) / 70);
    const stack = Math.max(0, 1 - Math.hypot(x - STACK_X, z - STACK_Z) / STACK_R);
    return -Math.pow(t2, .8) * 9 + Math.pow(stack, 1.3) * STACK_H;
  }
  const dv = Math.hypot(x - VOLCANO_CX, z - VOLCANO_CZ);
  const t  = Math.max(0, 1 - dv / VOLCANO_TERRAIN_R);
  let cone = Math.pow(t, 1.25) * PEAK_H;
  const craterT = Math.max(0, 1 - dv / CRATER_R);
  cone -= Math.pow(craterT, 1.5) * CRATER_DEPTH;
  const noise = (Math.sin(x * .07 + .7) * Math.cos(z * .065 + 1.4) * 1.8
               + Math.sin(x * .18 - .4) * Math.cos(z * .16 + 2.1) * .7);
  const shoreFalloff = Math.max(0, 1 - distIsland / BEACH_R);
  return cone + noise * Math.max(t, .2) + shoreFalloff * 1.8;
}

function slope9(x, z) {
  const e  = 0.5;
  const dx = (H9(x + e, z) - H9(x - e, z)) / (2 * e);
  const dz = (H9(x, z + e) - H9(x, z - e)) / (2 * e);
  return Math.min(1, Math.sqrt(dx * dx + dz * dz) * .45);
}

// Le rocher nu du sommet/cratère commence au-delà de ROCK_THRESHOLD (bande
// couleur dans buildTerrain) — pas la peine d'y semer arbres/fougères, ils
// seraient noyés dans la même teinte ou incohérents sur une pente aussi raide.
const inJungleBand = (x, z) => { const h = H9(x, z); return h > -.3 && h < ROCK_THRESHOLD; };
const inBeachBand  = (x, z) => { const h = H9(x, z); return h > -.5 && h < 4.5; };
// Bande dédiée aux arbres "normaux" — exclut la plage (réservée aux palmiers)
// pour ne pas les mélanger, dense sur le bas de la pente juste au-dessus.
const inForestBand = (x, z) => { const h = H9(x, z); return h >= 4.5 && h < ROCK_THRESHOLD; };
// Récif — juste sous la surface près du rivage, pas trop profond (le brouillard
// sous-marin masquerait tout au-delà de toute façon, pas la peine d'y peupler).
const inReefBand = (x, z) => { const h = H9(x, z); return h < -0.4 && h > -11; };
// Poissons — tout le lagon, pas seulement la bande de récif proche du rivage
// ("un peu partout" dans l'eau, contrairement au récif qui reste près du bord).
const inWaterBand = (x, z) => H9(x, z) < -0.2;
// Bulles — accepté avec une probabilité croissant avec la profondeur : en eau
// peu profonde (bord du lagon) la plupart des candidats sont rejetés, au
// large (proche du fond du dégradé, jusqu'à -9) ils passent presque toujours.
// Densité qui augmente avec la profondeur plutôt qu'uniforme sur tout le lagon.
const inBubbleZone = (x, z) => {
  const h = H9(x, z);
  if (h >= -0.2) return false;
  return Math.random() < Math.min(1, -h / 5);
};

const WATER_LEVEL = 0.25; // doit rester synchro avec buildWater() ci-dessous

// Apparition (lue par levelManager), choisie par l'utilisateur le 19/10 : dégagée
// pour la cinématique du module optique (au centre de l'île, les arbres
// noyaient la caméra). θ = orientation caméra (cf. coordonnées de dev, main.js).
export const spawnPoint  = { x: 32.8, z: 35.6 };
export const spawnFacing = -2.79;
// Rien d'aléatoire (arbres, palmiers, fougères, fleurs, rochers, PNJ, portails) à moins de 12 u
// du spawn : un arbre pousse jusqu'à ~5 u de couronne, 12 u laissent une clairière lisible.
export const spawnClearRadius = 12;
// Pas de portail sur la plage : ils vont dans la jungle (même bande que les arbres).
export const portalAllowed = inForestBand;

export const atmosphere = {
  fogColor:     0x66CCDD,
  fogNear:      70,
  fogFar:       240,
  dayTimeStart: 90,
  skyPreset:    'default',
};

// ── STATE ─────────────────────────────────────────────────────────────────────
let _terrainMesh    = null;
let _origTerrainMat = null;
let _director       = null;
let _mecano = null;
let _jukebox        = null;
let _redBallNPC     = null;
let _molluskNPC     = null;
let _waterMesh       = null;
let _waterUniforms   = null;
let _planktonResult  = null;
const _treeObjects   = [];
let _palmMeshes      = [];
let _fernsMeshes     = [];
let _flowerMeshes    = [];
let _rocksMesh        = null;
let _underwaterRocks  = null;
let _moonMesh         = null;
let _moonLight        = null;
let _origHaloScale    = null;
let _underwaterK      = 0; // recalculé chaque frame dans animateIsland() — cf isUnderwater()
let _sunLP            = null; // disque du soleil bas-poly local (remplace le sprite lisse global)
let _coralMeshes      = [];
let _anemoneMeshes    = [];
let _seaweedResult    = null;
let _bubblesResult    = null;
const _medusas         = [];
const _spiralPlants    = [];
let _seagrassResult   = null;
let _fishResult       = null;
let _ray              = null; // espèce inconnue (cliché du relevé)
let _plant            = null; // plante inconnue, au fond du cratère
let _introTimer       = null;
const _reefMaterials   = []; // [{ mat, baseOpacity }] — assombris hors de l'eau
let _wasUnderwater    = false;
let _baseFov          = null;
let _steleNPC         = null; // stèle de la plage : son flash du passé (cinematics/monolithIsland.js)
let _site             = null; // { x, z, hdg } où le flash pose le parc à containers
let _siteZones        = [];
let _radio            = null;
let _machine          = null;
let _pastNow          = false;
const _pastCols       = {};

// Rend une matière transparente et l'enregistre pour le fondu d'opacité
// hors-de-l'eau (cf animateIsland) — la matière garde sa vraie couleur/texture,
// seule l'opacité est pilotée chaque frame.
function trackReefMat(mat, baseOpacity = mat.opacity) {
  mat.transparent = true;
  _reefMaterials.push({ mat, baseOpacity });
}

// ── DISPOSE ───────────────────────────────────────────────────────────────────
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

// ── TERRAIN LOCAL ─────────────────────────────────────────────────────────────
function buildTerrain() {
  const geo  = new THREE.PlaneGeometry(460, 460, 130, 130);
  geo.rotateX(-Math.PI / 2);
  const pos  = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = H9(x, z);
    pos.setY(i, h);

    const sl    = slope9(x, z);
    const noise = (Math.random() - .5) * 0.03;
    let r, g, b;

    if (h < 0) {
      const t = Math.max(0, Math.min(1, -h / 9));
      r = lerp(0.05, 0.02, t); g = lerp(0.35, 0.15, t); b = lerp(0.38, 0.28, t);
    } else if (h < 2.5) {
      const t = Math.max(0, Math.min(1, h / 2.5));
      r = lerp(0.85, 0.80, t); g = lerp(0.78, 0.72, t); b = lerp(0.60, 0.52, t);
    } else if (h < ROCK_THRESHOLD) {
      const t = Math.max(0, Math.min(1, (h - 2.5) / (ROCK_THRESHOLD - 2.5)));
      r = lerp(0.20, 0.14, t); g = lerp(0.45, 0.32, t); b = lerp(0.16, 0.12, t);
    } else {
      const t = Math.max(0, Math.min(1, (h - ROCK_THRESHOLD) / (PEAK_H - ROCK_THRESHOLD + 8)));
      r = lerp(0.30, 0.22, t); g = lerp(0.24, 0.17, t); b = lerp(0.20, 0.15, t);
    }

    r = lerp(r, 0.28, sl * .5);
    g = lerp(g, 0.22, sl * .5);
    b = lerp(b, 0.18, sl * .5);

    cols[i*3]   = Math.max(0, Math.min(1, r + noise));
    cols[i*3+1] = Math.max(0, Math.min(1, g + noise * .7));
    cols[i*3+2] = Math.max(0, Math.min(1, b + noise * .4));
  }

  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

  const mesh = new THREE.Mesh(geo,
    new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 3 })
  );
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// ── LAGON ─────────────────────────────────────────────────────────────────────
function buildWater() {
  const geo = new THREE.PlaneGeometry(460, 460, 90, 90);
  geo.rotateX(-Math.PI / 2);
  const pos  = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const dist = Math.sqrt(x * x + z * z);
    const t    = Math.max(0, Math.min(1, (dist - BEACH_R) / 70));
    cols[i*3]   = lerp(0.10, 0.03, t);
    cols[i*3+1] = lerp(0.85, 0.35, t);
    cols[i*3+2] = lerp(0.77, 0.56, t);
  }

  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

  const mat = new THREE.MeshPhongMaterial({
    vertexColors: true, flatShading: true, shininess: 60,
    transparent: true, opacity: .52,
  });
  // Ondulation de surface + fresnel — même principe que le herbier/poissons :
  // calculé au shader à partir d'un seul uTime, coût nul par frame quel que
  // soit le nombre de vertices. Les normales restent statiques (pas
  // recalculées par frame) — négligeable vu la faible amplitude de houle.
  // uPlayerPos/uRippleStrength : sillage centré sur le joueur — un terme de
  // plus dans le même vertex shader (coût par vertex du même ordre que la
  // houle déjà là, donc toujours négligeable), piloté depuis animateIsland
  // avec deux uniforms mis à jour une fois par frame (lecture de
  // getPlayer().position, aucune boucle CPU).
  const waterUniforms = {
    uTime:           { value: 0 },
    uPlayerPos:      { value: new THREE.Vector2() },
    uRippleStrength: { value: 0 },
  };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime           = waterUniforms.uTime;
    shader.uniforms.uPlayerPos      = waterUniforms.uPlayerPos;
    shader.uniforms.uRippleStrength = waterUniforms.uRippleStrength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `
        #include <common>
        uniform float uTime;
        uniform vec2  uPlayerPos;
        uniform float uRippleStrength;
      `)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        transformed.y += sin(position.x * 0.15 + uTime * 0.25) * 0.10
                        + sin(position.z * 0.18 - uTime * 0.35) * 0.07;
        float dToPlayer = length(position.xz - uPlayerPos);
        transformed.y  += sin(dToPlayer * 2.2 - uTime * 4.0) * exp(-dToPlayer * 0.45) * uRippleStrength * 0.05;
      `);
    // Fresnel : plus opaque/clair en rasant (bord d'écran), plus transparent
    // vu de dessus — vViewPosition et normal sont déjà calculés à ce point de
    // la chaîne standard MeshPhongMaterial, pas besoin de les redéclarer.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        float fresnel = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), fresnel * 0.35);
        diffuseColor.a   = clamp(diffuseColor.a + fresnel * 0.4, 0.0, 1.0);
      `);
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_LEVEL;
  scene.add(mesh);
  return { mesh, waterUniforms };
}

// ── LUNE ──────────────────────────────────────────────────────────────────────
// Même schéma que desert.js (buildMoon/animateDesert) : disque + lumière
// directionnelle dédiée, visible seulement en pleine nuit, décrit un arc.
function buildMoon() {
  const mat = new THREE.MeshBasicMaterial({ color: 0xCCDDFF, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  mat.fog   = false;
  _moonMesh = new THREE.Mesh(new THREE.CircleGeometry(30, 20), mat);
  _moonMesh.visible = false;
  scene.add(_moonMesh);

  _moonLight = new THREE.DirectionalLight(0x3355CC, 0);
  scene.add(_moonLight);
}

function _moonT(phase) {
  if (phase >= 0.79) return (phase - 0.79) / 0.29;
  if (phase <  0.08) return (phase + 0.21) / 0.29;
  return -1;
}

// ── LOAD ──────────────────────────────────────────────────────────────────────
// ── STÈLE DE LA PLAGE ET FLASH DU PASSÉ (cinematics/monolithIsland.js) ────────
// Un bout de rivage près du spawn : la stèle en retrait, le parc à containers du flash un peu plus
// loin sur la côte, la mer derrière lui, rien en travers de la vue. Cherché avant le semis : les
// palmiers évitent le couloir et le parc (zones d'exclusion). Le parc n'existe que dans le flash.
// Dernier rayon de sable sec sur l'azimut a (la plage est une table basse, entre 0,2 et 1 u, qui s'étend jusqu'à ~100 u).
const _shoreR = a => { for (let r = 125; r > 70; r--) if (H9(Math.cos(a) * r, Math.sin(a) * r) > 0.3) return r; return 0; };
function _pickBeachSite() {
  const a0 = Math.atan2(spawnPoint.z, spawnPoint.x);
  for (let k = 0; k <= 14; k++) for (const sgn of k ? [1, -1] : [1]) for (const dir of [1, -1]) {
    const a = a0 + sgn * k * 0.09, a2 = a + dir * 0.15, rs = _shoreR(a), rc = _shoreR(a2);
    if (rs < 76 || rc < 76) continue;
    const sx = Math.cos(a) * (rs - 13), sz = Math.sin(a) * (rs - 13), cx = Math.cos(a2) * (rc - 9), cz = Math.sin(a2) * (rc - 9);
    const hS = H9(sx, sz), hC = H9(cx, cz);
    if (hS < 0.4 || hS > 4 || hC < 0.4 || hC > 3 || !isFreeSpot(sx, sz, 5) || !isFreeSpot(cx, cz, 12)) continue;
    const tx = -Math.sin(a2), tz = Math.cos(a2);
    let lo = Infinity, hi = -Infinity;
    for (const [al, ra] of [[0, 0], [7, 0], [-7, 0], [0, 5], [0, -5], [7, 5], [-7, -5]]) {
      const y = H9(cx + tx * al + Math.cos(a2) * ra, cz + tz * al + Math.sin(a2) * ra);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    if (hi - lo > 1.4 || H9(cx + Math.cos(a2) * 27, cz + Math.sin(a2) * 27) > -0.3) continue;
    let seen = true;
    for (let f = 0.1; f < 0.9 && seen; f += 0.05) {
      const y = (hS + 6) + (hC + 1.5 - hS - 6) * f;
      if (H9(sx + (cx - sx) * f, sz + (cz - sz) * f) > y - 0.4) seen = false;
    }
    if (!seen) continue;
    return { stele: { x: sx, z: sz }, site: { x: cx, z: cz, hdg: new THREE.Vector3(tx, 0, tz) } };
  }
  return null;
}

// Le monde du flash : peu de végétation, mer jaune-vert et opaque, terrain terni, vie marine, sources
// de vie et PNJ masqués. Les couleurs du terrain et de l'eau sont réécrites dans leurs sommets (gardées
// pour revenir) ; les semis d'instances sont éclaircis en baissant leur `count`.
function _setPast(on) {
  _pastNow = on;
  for (const m of [..._palmMeshes, ..._fernsMeshes, ..._flowerMeshes]) {
    m.userData.full ??= m.count;
    m.count = on ? Math.floor(m.userData.full * 0.04) : m.userData.full;
  }
  _treeObjects.forEach((o, i) => { o.visible = !on || i % 14 === 0; });
  for (const m of [..._coralMeshes, ..._anemoneMeshes, ..._medusas, ..._spiralPlants, _seaweedResult?.mesh, _seagrassResult?.mesh,
                   _bubblesResult?.mesh, _planktonResult?.points, _fishResult?.bodyMesh, _fishResult?.tailMesh, _moonMesh,
                   _radio?.mesh, _machine?.g]) if (m) m.visible = !on;
  if (_waterMesh) {
    const wc = _waterMesh.geometry.attributes.color, wp = _waterMesh.geometry.attributes.position;
    _pastCols.water ??= wc.array.slice();
    if (on) {
      for (let i = 0; i < wc.count; i++) {
        const t = Math.max(0, Math.min(1, (Math.hypot(wp.getX(i), wp.getZ(i)) - BEACH_R) / 70));
        wc.setXYZ(i, lerp(0.62, 0.30, t), lerp(0.66, 0.36, t), lerp(0.14, 0.10, t));
      }
    } else wc.array.set(_pastCols.water);
    wc.needsUpdate = true;
    _waterMesh.material.opacity = on ? 0.9 : 0.52;
  }
  if (_terrainMesh) {
    const tc = _terrainMesh.geometry.attributes.color;
    _pastCols.terrain ??= tc.array.slice();
    if (on) {
      const o = _pastCols.terrain;
      for (let i = 0; i < tc.count; i++) {
        const r = o[i * 3], g = o[i * 3 + 1], b = o[i * 3 + 2], l = 0.3 * r + 0.59 * g + 0.11 * b;
        tc.setXYZ(i, r + (l * 1.05 + 0.06 - r) * 0.8, g + (l * 0.92 + 0.05 - g) * 0.8, b + (l * 0.62 + 0.03 - b) * 0.8);
      }
    } else tc.array.set(_pastCols.terrain);
    tc.needsUpdate = true;
  }
  for (const n of npcs) {
    if (n === _steleNPC) continue;
    n.mesh.traverse(c => {
      if (c.isLight) {
        if (on) { c.userData.pastI = c.intensity; c.intensity = 0; }
        else if (c.userData.pastI !== undefined) { c.intensity = c.userData.pastI; delete c.userData.pastI; }
      } else if (c.isMesh || c.isPoints || c.isSprite || c.isLine) c.visible = !on;
    });
  }
  setSteleHidden(_steleNPC, on);
}

export function load(_scene) {
  triggerMonologue(MONOLOGUES.l9_ile, 'l9_ile');
  setSunAzimuthOffset(SUN_AZ_OFFSET);
  _baseFov = camera.fov;

  _origTerrainMat = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });
  _terrainMesh = buildTerrain();
  const water = buildWater();
  _waterMesh     = water.mesh;
  _waterUniforms = water.waterUniforms;
  buildMoon();

  // Halo global gardé (glow doux, .scale non touché par updateDayNight donc
  // pas besoin de le réappliquer chaque frame) mais le disque lisse du sprite
  // global est caché : remplacé par un disque bas-poly local (24 côtés, plat
  // shading) plus dans l'esprit du reste du jeu qu'un dégradé sprite lisse.
  _origHaloScale = sunHalo.scale.clone();
  sunHalo.scale.set(95, 95, 1);
  sunDisc.visible = false;

  const sunGeo = new THREE.CircleGeometry(1, 24);
  _sunLP = new THREE.Mesh(sunGeo, new THREE.MeshBasicMaterial({
    color: 0xFFEE88, fog: false, transparent: true, depthWrite: false,
  }));
  _sunLP.scale.setScalar(46);
  scene.add(_sunLP);

  occupiedPositions.push({ ...spawnPoint }); // ni sphère rouge ni mollusque sur le point d'apparition
  const beach = _pickBeachSite();
  if (beach) {
    _site = beach.site;
    _steleNPC = makeMonolith(beach.stele.x, beach.stele.z, H9, VESTIGES.l9_monolith);
    // Chaque lecture : flash du passé, une fois la stèle refermée (même mécanique que la forêt et l'océan).
    _steleNPC.customOpen = () => {
      readStele(_steleNPC);
      setPlayerFrozen(true);
      queueIslandMonolith({ monolith: _steleNPC.mesh, site: _site, setPast: _setPast, waterY: WATER_LEVEL });
      setTimeout(closeDialogue, VESTIGES.l9_monolith.length * 38 + 1200);
    };
    const sp = _steleNPC.mesh.position, len = Math.hypot(_site.x - sp.x, _site.z - sp.z);
    _siteZones = [registerExclusionZone(_site.x, _site.z, 14)];
    for (let s = 4; s < len - 6; s += 4) _siteZones.push(registerExclusionZone(sp.x + (_site.x - sp.x) * s / len, sp.z + (_site.z - sp.z) * s / len, 2.5));
  }
  let treesPlaced = 0;
  for (let attempt = 0; attempt < 1600 && treesPlaced < 220; attempt++) {
    const x = rr(-BEACH_R + 2, BEACH_R - 2), z = rr(-BEACH_R + 2, BEACH_R - 2);
    if (!inForestBand(x, z)) continue;
    if (!isFreeSpot(x, z, 3)) continue;
    _treeObjects.push(makeTree(x, z, H9));
    treesPlaced++;
  }

  _palmMeshes   = scatterPalms(190, H9, (x, z) => inBeachBand(x, z) && isFreeSpot(x, z, 0));
  _fernsMeshes  = scatterFerns(700, H9, inJungleBand);
  _flowerMeshes = scatterFlowers(280, H9, inJungleBand);
  _rocksMesh    = scatterRocks(55, H9, (x, z) => H9(x, z) > -1);

  // ── RÉCIF (snorkeling) ────────────────────────────────────────────────────
  // Portée élargie (BEACH_R + marge) car ces fonctions échantillonnent par
  // défaut dans ±65/68 — bien plus petit que cette île, la plupart des tirages
  // tomberaient sur la terre ferme au lieu du lagon.
  const REEF_RANGE = BEACH_R + 75; // suit l'agrandissement du rayon marchable (bound)
  // Coût quasi nul : placé une fois au chargement (InstancedMesh), le seul
  // travail par frame est le fondu d'opacité hors-de-l'eau (une seule ligne,
  // partagée par matériau, indépendante du nombre d'instances) — peut monter
  // librement.
  _coralMeshes     = scatterCorals(250, H9, inReefBand, REEF_RANGE);
  _underwaterRocks = scatterRocks(70, H9, inReefBand, REEF_RANGE);
  _anemoneMeshes   = scatterAnemones(60, H9, inReefBand, REEF_RANGE);
  _seaweedResult = scatterSeaweed(90, H9, inReefBand, REEF_RANGE);
  // Tout le lagon plutôt que la seule bande de récif, densité croissante avec
  // la profondeur (inBubbleZone) — le nombre de tentatives est monté pour
  // compenser les candidats rejetés en eau peu profonde.
  _bubblesResult = scatterBubbles(90, H9, inBubbleZone, REEF_RANGE);
  // Herbier dense pour "tapisser" le fond et lier les éléments épars entre eux.
  // Balancement calculé au vertex shader (cf vegetation.js) — coût par frame
  // indépendant du nombre de brins, donc une touffe 15x plus dense reste
  // gratuite (aucune boucle CPU/ré-upload GPU, un seul uniform mis à jour).
  _seagrassResult = scatterSeagrass(230 * 15, H9, inReefBand, REEF_RANGE);
  // Bancs de poissons multicolores — orbite + battement de queue calculés au
  // vertex shader (cf vegetation.js), coût par frame indépendant du nombre de
  // poissons : un banc 3x plus dense reste gratuit (un seul uniform mis à jour).
  _fishResult = scatterFish(60, H9, inWaterBand, REEF_RANGE);
  // Plancton en suspension — dérive verticale déjà bon marché (ocean le fait
  // avec 700 particules), réutilisé tel quel pour l'ambiance sous-marine.
  _planktonResult = scatterPlankton(500, H9, inWaterBand, REEF_RANGE);

  for (let attempt = 0; attempt < 200 && _medusas.length < 10; attempt++) {
    const x = rr(-REEF_RANGE, REEF_RANGE), z = rr(-REEF_RANGE, REEF_RANGE);
    if (!inReefBand(x, z)) continue;
    _medusas.push(makeMedusa(x, z, H9));
  }

  // Plantes-spirales géométriques (forest) réutilisées sous l'eau — statiques,
  // pas d'animation par frame nécessaire.
  for (let attempt = 0; attempt < 500 && _spiralPlants.length < 80; attempt++) {
    const x = rr(-REEF_RANGE, REEF_RANGE), z = rr(-REEF_RANGE, REEF_RANGE);
    if (!inReefBand(x, z)) continue;
    _spiralPlants.push(makeSpiralPlant(x, z, H9));
  }

  // Assombri hors de l'eau (cf. animateIsland) — sinon le récif, très
  // clairsemé, se voit trop depuis la surface et fait un rendu peu soigné.
  trackReefMat(_coralMeshes[0].material);
  trackReefMat(_anemoneMeshes[0].material);
  trackReefMat(_anemoneMeshes[1].material);
  trackReefMat(_seaweedResult.mesh.material);
  trackReefMat(_seagrassResult.mesh.material);
  trackReefMat(_fishResult.bodyMesh.material);
  trackReefMat(_fishResult.tailMesh.material);
  for (const m of _medusas) {
    m.traverse(c => { if (c.isMesh) trackReefMat(c.material); });
  }
  for (const p of _spiralPlants) {
    p.traverse(c => { if (c.isMesh) trackReefMat(c.material); });
  }
  _director = makeDirector(6, { near: true }); // circuit Lagon
  _jukebox  = makeJukebox(6, { far: true });
  // Hors du sable mouillé et des rochers du volcan : la jungle seule (portalAllowed) n'a
  // presque pas de replat pour le comptoir.
  _mecano   = makeMecano({ cx: spawnPoint.x, cz: spawnPoint.z, minR: 14, maxR: 60,
                           allowed: (x, z) => { const h = H9(x, z); return h >= 2.5 && h < ROCK_THRESHOLD; } });

  let rbx, rbz;
  do { rbx = rr(-BEACH_R + 2, BEACH_R - 2); rbz = rr(-BEACH_R + 2, BEACH_R - 2); }
  while (!inBeachBand(rbx, rbz) || !isFreeSpot(rbx, rbz, 8));
  _redBallNPC = makeRedBall(rbx, rbz, 6);

  let mx, mz;
  do { mx = rr(-BEACH_R + 2, BEACH_R - 2); mz = rr(-BEACH_R + 2, BEACH_R - 2); }
  while (!inBeachBand(mx, mz) || !isFreeSpot(mx, mz, 8));
  _molluskNPC = makeMollusk(mx, mz, inBeachBand);

  // Radio du mode de tir : près du rivage sud (retour du 17/10), dans l'axe de la vue de
  // départ (spawnFacing). Elle est masquée le temps d'une partie, comme le Directeur de course
  // (on le confondait avec les droïdes).
  // Machine à capsules : place et cap choisis en jeu par l'utilisateur (29/10), près de la radio.
  // Posée avant le tirage de la radio (sans graine sur l'île), sinon la radio pouvait tomber dessus.
  const CAPS_X = -4.7, CAPS_Z = 83.2, CAPS_YAW = 2.33;
  const machine = _machine = makeCapsuleMachine(CAPS_X, CAPS_Z, H9(CAPS_X, CAPS_Z) - 0.05, CAPS_YAW);
  occupiedPositions.push({ x: CAPS_X, z: CAPS_Z });
  let rx = 0, rz = 88;
  for (let i = 0; i < 40; i++) {
    const x = rr(-8, 8), z = rr(84, 91), h = H9(x, z);
    if (h > WATER_LEVEL + 0.1 && h < 1.5 && isFreeSpot(x, z, 5)) { rx = x; rz = z; break; }
  }
  _initReleve();
  // Première venue : la sonde se découvre un module optique (cinématique), une
  // fois le fondu d'arrivée passé et le joueur posé à son point d'apparition.
  if (!isPhotoUnlocked() && !isExplorationMode()) {
    _introTimer = setTimeout(() => {
      _introTimer = null;
      playOpticModule(() => { grantCamera(); save(currentLevel); });
    }, 1400);
  }

  // Mission de l'arène : la soucoupe enlève le joueur, puis on charge l'arène (levels/arena.js),
  // qui lance la mission et nous ramène ici au bilan.
  // Missions hors de l'île : la cinématique (soucoupe, voyage dans le temps, cartouche) charge leur niveau.
  const radio = _radio = makeRadio(rx, rz, H9, (mission, onClose) => {
    const level = MISSIONS[mission].level;
    if (level === 'arena') playAbduction(() => { setPendingMission(mission); window._loadLevel(LV.ARENA); });
    else if (level === 'glacier') playTimeTravel(() => { setPendingMission(mission); window._loadLevel(LV.GLACIER); });
    else if (level === 'dungeon') playCartridge(() => { setPendingMission(mission); window._loadLevel(LV.DUNGEON); });
    else startIslandShooter({ heightFn: H9, waterY: WATER_LEVEL, mission, onClose, hide: [_director?.npc.mesh, radio.mesh, machine.g] });
  });
}

// ── RELEVÉ D'ISLAND — sujets uniques ──────────────────────────────────────────
// Raie lumineuse : tourne lentement en eau profonde, loin de l'îlot.
function makeRay() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhongMaterial({ color: 0x1B1F4A, emissive: 0x3322AA, emissiveIntensity: 0.7, flatShading: true });
  const spotMat = new THREE.MeshBasicMaterial({ color: 0x88FFEE });
  const body = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), bodyMat);
  body.scale.set(0.9, 0.22, 1.3);
  g.add(body);
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.7, 0, 0, 0.9, 2.4, 0, 0.1], 3));
  wingGeo.computeVertexNormals();
  const wingMat = new THREE.MeshPhongMaterial({ color: 0x1B1F4A, emissive: 0x3322AA, emissiveIntensity: 0.7, flatShading: true, side: THREE.DoubleSide });
  const wings = [-1, 1].map(side => {
    const pivot = new THREE.Group();
    pivot.position.x = side * 0.6;
    const w = new THREE.Mesh(wingGeo, wingMat);
    w.scale.x = side;
    pivot.add(w);
    g.add(pivot);
    return pivot;
  });
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.07, 2.4, 5), bodyMat);
  tail.rotation.x = Math.PI / 2;
  tail.position.z = -2.2;
  g.add(tail);
  for (let i = 0; i < 6; i++) {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), spotMat);
    spot.position.set((i % 2 ? 1 : -1) * (0.25 + (i >> 1) * 0.35), 0.2, 0.4 - (i >> 1) * 0.35);
    g.add(spot);
  }
  g.scale.setScalar(1.6);
  // Eau profonde (fond ≈ -6), à l'opposé de l'îlot pour ne pas tout trouver au même endroit.
  const a = Math.atan2(STACK_Z, STACK_X) + Math.PI + rr(-1, 1);
  const cx = Math.cos(a) * 150, cz = Math.sin(a) * 150;
  scene.add(g);
  for (const m of [bodyMat, wingMat, spotMat]) trackReefMat(m);
  return { g, wings, cx, cz, y: H9(cx, cz) + 2.6, angle: 0 };
}

// Plante lumineuse au fond du cratère du volcan.
function makeCraterPlant() {
  const g = new THREE.Group();
  const stemMat = new THREE.MeshPhongMaterial({ color: 0x3A5A2A, flatShading: true });
  const leafMat = new THREE.MeshPhongMaterial({ color: 0x2E7A4A, flatShading: true, side: THREE.DoubleSide });
  const bulbMat = new THREE.MeshPhongMaterial({ color: 0xFF77DD, emissive: 0xFF33AA, emissiveIntensity: 1.1, flatShading: true });
  const haloMat = new THREE.MeshBasicMaterial({ color: 0xFF66CC, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.22, 3.4, 6), stemMat);
  stem.position.y = 1.7;
  stem.rotation.z = 0.08;
  g.add(stem);
  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), leafMat);
    leaf.scale.set(0.25, 0.06, 1.3);
    const a = (i / 6) * Math.PI * 2;
    leaf.position.set(Math.sin(a) * 0.9, 0.25, Math.cos(a) * 0.9);
    leaf.rotation.set(-0.35, a, 0);
    g.add(leaf);
  }
  const bulb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 1), bulbMat);
  bulb.position.y = 3.8;
  g.add(bulb);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.3, 12, 8), haloMat);
  halo.position.y = 3.8;
  g.add(halo);
  g.scale.setScalar(1.5);
  g.position.set(VOLCANO_CX, H9(VOLCANO_CX, VOLCANO_CZ) - 0.1, VOLCANO_CZ);
  scene.add(g);
  return { g, bulb, halo };
}

const _underwaterCam = () => camera.position.y < WATER_LEVEL - 0.2;

// Côte (16 points) + sommet du volcan : tous dans le cadre, vu d'au-dessus de l'eau.
const _coast = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2;
  return new THREE.Vector3(Math.cos(a) * 95, 1, Math.sin(a) * 95);
});
function _checkIsland() {
  if (_underwaterCam()) return false;
  // La lèvre du cratère côté photographe doit être réellement visible (pas
  // cachée par la pente de l'îlot) ; la côte, elle, a forcément une face cachée
  // par l'île elle-même.
  const a = Math.atan2(camera.position.z - VOLCANO_CZ, camera.position.x - VOLCANO_CX);
  const rx = VOLCANO_CX + Math.cos(a) * (CRATER_R + 2), rz = VOLCANO_CZ + Math.sin(a) * (CRATER_R + 2);
  const rim = new THREE.Vector3(rx, H9(rx, rz) + 1, rz);
  return inFrame(rim, 260, 0.97) && _coast.every(p => inFrame(p, 260, 0.97, false));
}

function _initReleve() {
  _ray   = makeRay();
  _plant = makeCraterPlant();
  initPhotoZone({
    heightFn: H9,
    reward:   800,
    endLine:  RELEVE.ui.unlocked,
    needsCamera: true, // pas de P avant l'éveil du module optique
    targets: [
      { id: 'ile',    check: _checkIsland },
      { id: 'banc',   check: () => _underwaterCam() && _fishResult.schools.some(c => inFrame(c, 16, 0.85)) },
      { id: 'espece', check: () => _underwaterCam() && inFrame(_ray.g.position, 28, 0.85) },
      { id: 'plante', check: () => inFrame(_plant.g.localToWorld(_plant.bulb.position.clone()), 30, 0.85) },
    ],
    onComplete: () => {
      unlockLevel(storyNext(LV.ISLAND));
      refreshPortalLocks(getLastMainLevel());
      save(currentLevel);
    },
  });
}

// ── UNLOAD ────────────────────────────────────────────────────────────────────
export function unload(_scene) {
  clearTimeout(_introTimer); _introTimer = null;
  if (isCinematicQueued('monolithe-island')) setPlayerFrozen(false);
  if (_pastNow) _setPast(false);
  removeVestige(_steleNPC); _steleNPC = null;
  _siteZones.forEach(u => u()); _siteZones = []; _site = null;
  _radio = _machine = null;
  for (const k of Object.keys(_pastCols)) delete _pastCols[k];
  stopOpticModule();
  disposePhotoZone();
  for (const o of [_ray?.g, _plant?.g]) {
    if (!o) continue;
    scene.remove(o);
    o.traverse(c => { c.geometry?.dispose(); c.material?.dispose(); });
  }
  _ray = _plant = null;
  clearAmbientPool();
  disposeIslandShooter();
  disposeRadio();
  disposeCapsuleMachine();
  setSunAzimuthOffset(0);

  if (_origTerrainMat) {
    terrainMesh_.material = _origTerrainMat;
    _origTerrainMat = null;
  }
  if (_terrainMesh) { disposeObject(_terrainMesh); scene.remove(_terrainMesh); _terrainMesh = null; }
  if (_waterMesh)   { disposeObject(_waterMesh);   scene.remove(_waterMesh);   _waterMesh   = null; }
  _waterUniforms = null;
  if (_moonMesh)    { disposeObject(_moonMesh); scene.remove(_moonMesh); _moonMesh = null; }
  if (_moonLight)   { scene.remove(_moonLight); _moonLight = null; }
  if (_origHaloScale) { sunHalo.scale.copy(_origHaloScale);  _origHaloScale = null; }
  if (_sunLP)       { disposeObject(_sunLP); scene.remove(_sunLP); _sunLP = null; }
  sunDisc.visible = true;

  _treeObjects.forEach(o => disposeGroup(o));
  _treeObjects.length = 0;

  _palmMeshes.forEach(m => { disposeObject(m); scene.remove(m); });
  _palmMeshes = [];
  _fernsMeshes.forEach(m => { disposeObject(m); scene.remove(m); });
  _fernsMeshes = [];
  _flowerMeshes.forEach(m => { disposeObject(m); scene.remove(m); });
  _flowerMeshes = [];
  if (_rocksMesh) { disposeObject(_rocksMesh); scene.remove(_rocksMesh); _rocksMesh = null; }
  if (_underwaterRocks) { disposeObject(_underwaterRocks); scene.remove(_underwaterRocks); _underwaterRocks = null; }

  _coralMeshes.forEach(m => { disposeObject(m); scene.remove(m); });
  _coralMeshes = [];
  _anemoneMeshes.forEach(m => { disposeObject(m); scene.remove(m); });
  _anemoneMeshes = [];
  if (_seaweedResult) { disposeObject(_seaweedResult.mesh); scene.remove(_seaweedResult.mesh); _seaweedResult = null; }
  if (_bubblesResult) { disposeObject(_bubblesResult.mesh); scene.remove(_bubblesResult.mesh); _bubblesResult = null; }
  if (_seagrassResult) { disposeObject(_seagrassResult.mesh); scene.remove(_seagrassResult.mesh); _seagrassResult = null; }
  if (_planktonResult) { disposeObject(_planktonResult.points); scene.remove(_planktonResult.points); _planktonResult = null; }
  if (_fishResult) {
    disposeObject(_fishResult.bodyMesh); scene.remove(_fishResult.bodyMesh);
    disposeObject(_fishResult.tailMesh); scene.remove(_fishResult.tailMesh);
    _fishResult = null;
  }
  _medusas.forEach(m => disposeGroup(m));
  _medusas.length = 0;
  _spiralPlants.forEach(p => disposeGroup(p));
  _spiralPlants.length = 0;
  _reefMaterials.length = 0;

  if (_baseFov !== null) { camera.fov = _baseFov; camera.updateProjectionMatrix(); _baseFov = null; }
  _wasUnderwater = false;
  audioManager.setLowpassFrequency(20000); // au cas où on quitte le niveau sous l'eau

  if (_director) { _director.dispose(); _director = null; }
  if (_jukebox)  { _jukebox.dispose();  _jukebox  = null; }
  if (_mecano)   { _mecano.dispose();   _mecano   = null; }
  if (_redBallNPC) {
    race.dispose(_redBallNPC);
    disposeGroup(_redBallNPC.mesh);
    const i = npcs.indexOf(_redBallNPC); if (i >= 0) npcs.splice(i, 1);
    _redBallNPC = null;
  }
  if (_molluskNPC) { disposeGroup(_molluskNPC.mesh); _molluskNPC = null; }
  occupiedPositions.length = 0;
}

// ── COUCHER DE SOLEIL "CARTE POSTALE" ─────────────────────────────────────────
// updateDayNight() (sky.js) réécrit sun/ambLight/hemiLight chaque frame à partir
// du cycle jour/nuit — un boost posé une fois dans load() serait donc écrasé
// dès la frame suivante. Appelé depuis main.js APRÈS updateDayNight, pour de
// vrai à chaque frame. Le cycle n'est plus verrouillé (le temps continue de
// tourner normalement) : le boost ne s'applique qu'en fondu autour de la
// phase crépusculaire, pas en permanence.
const _warmSun = new THREE.Color(0xFFB566);
const _warmAmb = new THREE.Color(0xFFCC99);
const _underwaterFog = new THREE.Color(0x0A3A45);
const _underwaterAmb = new THREE.Color(0x1A5566);
// Pour main.js : la pluie n'a pas de sens visuel une fois la caméra sous
// l'eau, et écrirait de toute façon sur le même scene.fog que l'effet
// sous-marin ci-dessous — le plus simple est de couper la pluie plutôt que
// de fusionner les deux (son + particules + fog, tout s'arrête d'un coup).
export function isUnderwater() { return _underwaterK > 0; }

export function animateIsland() {
  const phase = dayTime / CYCLE;

  // Disque du soleil bas-poly — suit la position déjà calculée par
  // updateDayNight() sur le sprite global (recentré caméra), copie sa couleur/
  // opacité pour rester synchro avec le cycle, et se billboard vers la caméra
  // (un CircleGeometry non-sprite ne fait pas ça tout seul).
  if (_sunLP) {
    _sunLP.position.copy(sunDisc.position);
    _sunLP.quaternion.copy(camera.quaternion);
    _sunLP.material.color.copy(sunSpriteMat.color);
    _sunLP.material.opacity = sunSpriteMat.opacity;
    _sunLP.visible = !_pastNow && sunSpriteMat.opacity > 0.01;
  }

  // Lune — visible seulement en pleine nuit, décrit un arc (repris de desert).
  if (_moonMesh) {
    const nightness = phase > 0.75 ? Math.min(1, (phase - 0.75) / 0.08)
                     : phase < 0.08 ? Math.min(1, (0.08 - phase) / 0.08) : 0;
    _moonLight.intensity = nightness * 2.2;
    _moonMesh.visible    = nightness > 0.01;
    _moonMesh.material.opacity = nightness;
    const t = _moonT(phase);
    if (t >= 0) {
      const mx = 140 * Math.cos(t * Math.PI);
      const my = 18  + 85 * Math.sin(t * Math.PI);
      const mz = -150;
      _moonMesh.position.set(mx, my, mz);
      _moonMesh.lookAt(0, 10, 0);
      _moonLight.position.set(mx, my, mz);
    }
  }

  // ── SOUS L'EAU ────────────────────────────────────────────────────────────
  // Pas de post-processing (coûteux) : juste le fog/clair-écran + lumière
  // qu'on modifie déjà chaque frame, plus un léger flottement du FOV pour
  // un effet de "houle" — coût quasi nul (une matrice de projection).
  // IMPORTANT : fog.near/far et hemiLight.intensity ne sont réinitialisés par
  // AUCUN système partagé (contrairement à fog.color/sun/ambLight, remis à
  // plat chaque frame par updateDayNight) — les recalculer intégralement à
  // partir de k ci-dessous, jamais en cumulant (`+=`/`lerp(courant, …)`),
  // sinon ils dérivent vers le brouillard sous-marin et n'en ressortent
  // jamais une fois qu'on a mis un pied dans l'eau.
  // Transition volontairement quasi instantanée (0.35u) — pas un fondu étalé
  // sur plusieurs unités de profondeur, ça doit se déclencher net en passant
  // la surface, pas progressivement en s'enfonçant.
  const depth = WATER_LEVEL - camera.position.y;
  const k = Math.max(0, Math.min(1, depth / 0.35));
  _underwaterK = k;
  if (k > 0) {
    scene.fog.color.lerp(_underwaterFog, k * .9);
    ambLight.color.lerp(_underwaterAmb, k * .6);
  }
  scene.fog.near = lerp(atmosphere.fogNear, 3, k);
  scene.fog.far  = lerp(atmosphere.fogFar, 42, k);
  renderer.setClearColor(scene.fog.color);
  hemiLight.intensity = lerp(HEMI_BASE, HEMI_BASE * .55, k);
  audioManager.setLowpassFrequency(lerp(20000, 650, k));
  if (k > 0) {
    const t = performance.now() * .001;
    camera.fov = _baseFov + Math.sin(t * 1.7) * 1.8 * k;
    camera.updateProjectionMatrix();
    _wasUnderwater = true;
  } else if (_wasUnderwater) {
    camera.fov = _baseFov;
    camera.updateProjectionMatrix();
    _wasUnderwater = false;
  }

  // Récif assombri hors de l'eau — sinon trop visible/clairsemé depuis la
  // surface (cf trackReefMat dans load()).
  const reefOpacity = lerp(0.15, 1, k);
  for (const { mat, baseOpacity } of _reefMaterials) mat.opacity = reefOpacity * baseOpacity;

  // Faune/flore du récif — balancement des algues, bulles montantes, méduses
  const now = performance.now() * .001;
  if (_waterUniforms) {
    _waterUniforms.uTime.value = now;
    // Sillage centré sur le joueur — visible seulement près de la surface
    // (fondu selon l'écart vertical), pas quand il est loin en profondeur ou
    // sur la terre ferme.
    const p = getPlayer().position;
    _waterUniforms.uPlayerPos.value.set(p.x, p.z);
    // dy<=0 : à/sous la surface, plein effet. dy>0 : sur la plage — coupe
    // sur une marge très courte pour ne se déclencher qu'au contact réel de
    // l'eau, pas dès qu'on s'approche du rivage.
    const dy = p.y - WATER_LEVEL;
    _waterUniforms.uRippleStrength.value = dy <= 0 ? 1 : Math.max(0, 1 - dy / 0.25);
  }
  if (_seagrassResult) _seagrassResult.swayUniforms.uTime.value = now;
  if (_seaweedResult) {
    const { mesh, data } = _seaweedResult;
    for (let i = 0; i < data.length; i++) {
      const s    = data[i];
      const sway = Math.sin(now * s.speed + s.phase) * .18;
      _dummy.position.set(s.px, s.py, s.pz);
      _dummy.rotation.set(sway, s.ry, sway * .5);
      _dummy.scale.set(s.w, s.h, 1);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  if (_bubblesResult) {
    const { mesh, data } = _bubblesResult;
    for (let i = 0; i < data.length; i++) {
      const b = data[i];
      const bt = (now * b.speed + b.phase) % 1;
      _dummy.position.set(b.sx, b.sy + bt * b.riseH, b.sz);
      _dummy.scale.setScalar(b.size);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  for (const m of _medusas) {
    m.position.y = m.userData.baseY + Math.sin(now * m.userData.floatSpeed + m.userData.floatPhase) * m.userData.floatAmp;
  }
  if (_planktonResult) {
    const { points, baseY, phases, speeds } = _planktonResult;
    const pos = points.geometry.attributes.position.array;
    for (let i = 0; i < phases.length; i++) {
      pos[i * 3 + 1] = baseY[i] + Math.sin(now * speeds[i] + phases[i]) * 0.45;
    }
    points.geometry.attributes.position.needsUpdate = true;
  }
  if (_ray) {
    _ray.angle = now * 0.12;
    const a = _ray.angle;
    _ray.g.position.set(_ray.cx + Math.cos(a) * 7, _ray.y + Math.sin(now * 0.7) * 0.3, _ray.cz + Math.sin(a) * 7);
    _ray.g.lookAt(_ray.cx + Math.cos(a + 0.1) * 7, _ray.g.position.y, _ray.cz + Math.sin(a + 0.1) * 7);
    const flap = Math.sin(now * 1.6) * 0.45;
    _ray.wings[0].rotation.z = -flap;
    _ray.wings[1].rotation.z = flap;
  }
  if (_plant) {
    const k = 1 + Math.sin(now * 1.3) * 0.08;
    _plant.halo.scale.setScalar(k);
    _plant.bulb.rotation.y = now * 0.3;
  }
  if (_fishResult) {
    _fishResult.swimUniforms.uTime.value = now;
    // Lueur nocturne — même formule "night" que les moutons fluos de mountains.
    let night;
    if      (phase >= 0.28 && phase <= 0.58) night = 0;
    else if (phase >= 0.84 || phase <= 0.08) night = 1;
    else if (phase > 0.08 && phase < 0.28)   night = 1 - (phase - 0.08) / 0.20;
    else                                      night = (phase - 0.58) / 0.26;
    _fishResult.glowUniforms.uNightGlow.value = Math.max(0, Math.min(1, night)) * 1.8;
  }

  // Boost crépusculaire "carte postale" — fondu autour de la phase crépuscule.
  let d = Math.abs(phase - SUNSET_PHASE);
  d = Math.min(d, 1 - d); // distance circulaire — le cycle boucle
  const w = Math.max(0, 1 - d / SUNSET_HALF_WIDTH); // 1 au cœur du crépuscule, 0 ailleurs
  if (w <= 0.001) return;

  sun.intensity = lerp(sun.intensity, Math.max(sun.intensity * 1.5, 3.2), w);
  sun.color.lerp(_warmSun, .4 * w);
  ambLight.intensity = lerp(ambLight.intensity, Math.max(ambLight.intensity * 1.7, 0.9), w);
  ambLight.color.lerp(_warmAmb, .4 * w);
  hemiLight.intensity = lerp(hemiLight.intensity, Math.max(hemiLight.intensity * 1.5, 0.8), w);
}

export const heightFn = H9;
export function swapTrees() {}
