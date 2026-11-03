import * as THREE from 'three';
import { isLite, pixelRatio } from './quality.js';

export const lerp = (a, b, t) => a + (b - a) * t;
// Hasard des niveaux. Pendant le load() d'un niveau qui exporte defaultSeed, levelManager
// pose sa graine : rand/rr/rp deviennent reproductibles (même forêt à chaque chargement).
// Hors chargement : Math.random. Le placement doit passer par eux, jamais par Math.random.
// randStream(nom) : un sous-flux par bloc de placement — sur un flux unique, un bloc dont
// le nombre de tirages varie (progression, mode léger) décalerait tout ce qui le suit.
let _rand = Math.random, _seed = null;
const _mulberry = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const _hash = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; };
export function seedRandom(seed) { _seed = seed; _rand = seed === null ? Math.random : _mulberry(_hash(`${seed}`)); }
export function randStream(name) { if (_seed !== null) _rand = _mulberry(_hash(`${_seed}:${name}`)); }
export const rand = () => _rand();
export const rr   = (a, b)    => a + _rand() * (b - a);
export const rp   = a         => a[Math.floor(_rand() * a.length)];

export function mat(color) {
  return new THREE.MeshPhongMaterial({ color, flatShading: true });
}

export function enableShadows(obj) {
  obj.traverse(child => {
    if (child.isMesh) { child.castShadow = true; child.receiveShadow = true; }
  });
}

// ── RENDERER — antialias natif, pas de post-processing ────────────────────────
export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(pixelRatio());
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0xFF9977);
renderer.shadowMap.enabled = !isLite();   // mode léger : pas d'ombres
renderer.shadowMap.type    = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
renderer.domElement.style.filter = 'contrast(1.10) saturate(1.0)';

export const scene  = new THREE.Scene();
scene.fog = new THREE.Fog(0xFF9977, 40, 140);
export const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 250);

export function H(x, z) {
  return Math.sin(x * .07)  * Math.cos(z * .06)  * 3.5
       + Math.sin(x * .18 + 2.1) * Math.cos(z * .15 + 1.3) * 1.4
       + Math.sin(x * .38 + 0.7) * Math.cos(z * .32 + 2.8) * .5;
}

function slope(x, z) {
  const e  = 0.5;
  const dx = (H(x+e, z) - H(x-e, z)) / (2*e);
  const dz = (H(x, z+e) - H(x, z-e)) / (2*e);
  return Math.min(1, Math.sqrt(dx*dx + dz*dz) * 1.0);
}

export const BOUND = 72;

export const occupiedPositions = [];

// Zones d'exclusion circulaires — déclarées par les mini-jeux ou systèmes qui réservent une aire.
// Retourne une fonction de nettoyage à appeler dans unload().
const _exclusionZones = [];
export function registerExclusionZone(x, z, radius) {
  const zone = { x, z, r: radius };
  _exclusionZones.push(zone);
  return () => { const i = _exclusionZones.indexOf(zone); if (i >= 0) _exclusionZones.splice(i, 1); };
}

// Zone dégagée autour du point d'apparition : posée par levelManager à chaque chargement
// (export spawnClearRadius du niveau), rien d'aléatoire n'y est semé. Distincte des
// exclusionZones : les scatter* (vegetation.js) la testent directement via inSpawnClear.
let _spawnClear = null;
export function setSpawnClear(x, z, r) { _spawnClear = r > 0 ? { x, z, r } : null; }
export function inSpawnClear(x, z) {
  return _spawnClear !== null && Math.hypot(x - _spawnClear.x, z - _spawnClear.z) < _spawnClear.r;
}

// Vérifie qu'un point (x,z) est libre : distance > minDist de tout occupiedPosition,
// et hors de toute exclusionZone (+ minDist de marge).
// minDist par défaut = 4u, convenable pour la plupart des NPC et décorations.
export function isFreeSpot(x, z, minDist = 4) {
  if (_spawnClear && Math.hypot(x - _spawnClear.x, z - _spawnClear.z) < _spawnClear.r + minDist) return false;
  for (const z_ of _exclusionZones) {
    const dx = x - z_.x, dz = z - z_.z;
    if (Math.sqrt(dx*dx + dz*dz) < z_.r + minDist) return false;
  }
  for (const p of occupiedPositions) {
    const dx = x - p.x, dz = z - p.z;
    if (Math.sqrt(dx*dx + dz*dz) < minDist) return false;
  }
  return true;
}

export function put(obj, x, z, dy) {
  obj.position.set(x, H(x, z) + (dy || 0), z);
  scene.add(obj);
  occupiedPositions.push({ x, z });
}

// Colliders d'escaliers — permettent au joueur de monter marche par marche.
// Reset en bloc à chaque changement de niveau (comme occupiedPositions/npcs),
// pas de cycle add/remove individuel car les escaliers vivent le temps du niveau.
// obj caché ou retiré de la scène (flash du passé) : plus de marche sous les pieds.
const _stairColliders = [];
export function registerStairway(x, z, rotY, sw, sd, sh, steps, baseY, obj = null) {
  _stairColliders.push({ x, z, rotY, sw, sd, sh, steps, baseY, obj });
}
export function clearStairColliders() { _stairColliders.length = 0; }

// Hauteur de la marche sous (x,z), ou null si le point n'est au-dessus d'aucun escalier.
export function stairHeightAt(x, z) {
  let best = null;
  for (const s of _stairColliders) {
    if (s.obj && (!s.obj.visible || !s.obj.parent)) continue;
    const dx = x - s.x, dz = z - s.z;
    const c  = Math.cos(s.rotY), sn = Math.sin(s.rotY);
    const lx =  dx * c - dz * sn;
    const lz =  dx * sn + dz * c;
    if (Math.abs(lx) > s.sw * .5 + .4) continue;
    const rel = lz + s.sd * .5;
    if (rel < -.4 || rel > s.steps * s.sd + .4) continue;
    const i = Math.min(s.steps - 1, Math.max(0, Math.floor(rel / s.sd)));
    const h = s.baseY + (i + 1) * s.sh;
    if (best === null || h > best) best = h;
  }
  return best;
}

export const _dummy = new THREE.Object3D();

export let terrainMesh_ = null;

{
  const geo  = new THREE.PlaneGeometry(200, 200, 110, 110);
  geo.rotateX(-Math.PI / 2);
  const pos  = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = H(x, z);
    pos.setY(i, h);

    const ht    = Math.max(0, Math.min(1, (h + 4) / 8));
    const sl    = slope(x, z);
    const noise = (Math.random() - .5) * 0.05;

    let r = lerp(.55, .45, ht);
    let g = lerp(.78, .65, ht);
    let b = lerp(.35, .28, ht);

    r = lerp(r, r * .82, sl * .35);
    g = lerp(g, g * .88 + .02, sl * .28);
    b = lerp(b, b * .84, sl * .22);

    cols[i*3]   = Math.max(0, Math.min(1, r + noise));
    cols[i*3+1] = Math.max(0, Math.min(1, g + noise * .7));
    cols[i*3+2] = Math.max(0, Math.min(1, b + noise * .4));
  }

  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

  const terrainMesh = new THREE.Mesh(geo,
    new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 5 })
  );
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);
  terrainMesh_ = terrainMesh;
}

window.addEventListener('resize', () => {
  if (document.body.classList.contains('crt-mode')) return; // 320×240 fixé par _applyCRT (main.js)
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

export let currentAtmosphere = null;
export function setCurrentAtmosphere(atm) { currentAtmosphere = atm; }

const WIRE_BG = 0x080820;

export function setWireframe(enabled, restoreFogColor) {
  scene.traverse(obj => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach(m => { if ('wireframe' in m) m.wireframe = enabled; });
  });
  const bg = enabled ? WIRE_BG : (restoreFogColor ?? 0xFF9977);
  renderer.setClearColor(bg);
  scene.fog.color.setHex(bg);
  document.body.style.background = '#' + bg.toString(16).padStart(6, '0');
}

// Wireframe teinté d'un sous-arbre précis (contrairement à setWireframe
// ci-dessus, qui est volontairement global) — couleur d'origine mémorisée par
// matériau (userData, écrite une seule fois) pour repasser en mode normal
// sans rien reconstruire. Utilisé par les zones de la Veillée (antenne,
// planètes) : cf antenna.js/setAntennaWireframe, levels/levelAntenna.js/setPlanetsWireframe.
export function setGroupWireframe(group, on, hex) {
  if (!group) return;
  group.traverse(obj => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach(m => {
      if (!('wireframe' in m)) return;
      if (on) {
        if (m.userData._origColor === undefined) m.userData._origColor = m.color.getHex();
        m.wireframe = true;
        if (hex != null) m.color.setHex(hex);
      } else {
        m.wireframe = false;
        if (m.userData._origColor !== undefined) m.color.setHex(m.userData._origColor);
      }
    });
  });
}
