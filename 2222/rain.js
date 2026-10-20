import * as THREE from 'three';
import { scene, currentAtmosphere, rr } from './world.js';
import { startAmbientLoop, stopAmbientLoop, playSfx } from './audio/sfx.js';
import { ambLight } from './sky.js';

const COUNT      = 1200;
const RADIUS     = 45;   // rayon autour du joueur où les gouttes existent
const HEIGHT     = 30;   // hauteur de spawn au-dessus du joueur
const FALL_SPEED = 28;

// Fog resserré + teinte froide pendant la pluie — facteurs appliqués au fog
// de l'atmosphère du niveau courant (currentAtmosphere), pas des valeurs
// absolues : reste correct quel que soit le niveau qui active la pluie.
const FOG_NEAR_FACTOR = 0.5;
const FOG_FAR_FACTOR  = 0.55;
// Plancher absolu sur fogFar : un facteur multiplicatif resserre *proportionnellement*,
// donc un niveau déjà brumeux (ville/désert, fogFar ~90) s'effondre à ~50u sous
// la pluie — presque moitié moins que la forêt (140 -> 77). Le plancher ne
// change rien pour les niveaux déjà au-dessus (forêt, île déserte).
const FOG_FAR_FLOOR = 70;
const RAIN_TINT       = new THREE.Color(0x66788C);

// Bruine (forêt, entrée/sortie du morceau de pluie) : moins de gouttes, fog
// à peine resserré, son plus bas, pas d'éclair — une pluie qui passe, pas un orage.
const DRIZZLE_DENSITY    = 0.3;
const DRIZZLE_NEAR       = 0.85;
const DRIZZLE_FAR        = 0.8;
const RAIN_VOLUME        = 0.175;
const DRIZZLE_VOLUME     = 0.07;

// Éclair occasionnel
const FLASH_COLOR    = new THREE.Color(0xE8EEFF);
const FLASH_DURATION = 0.18;

let _points   = null;
let _texture  = null;
let _active   = false;
let _fogControl = true;
let _lightningTimer = 0;
let _flashT         = 0;
let _drizzle        = false;

// Texture générée (pas d'asset externe) — dégradé vertical → strie de pluie plutôt qu'un point rond.
function _makeStreakTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 32;
  const ctx = c.getContext('2d');
  // Barre fine + flou : dégradé doux sur les 4 côtés (un fillRect brut donnerait
  // un bloc aux bords nets une fois étiré sur le sprite carré de PointsMaterial).
  ctx.filter = 'blur(3px)';
  ctx.fillStyle = 'rgba(210,225,255,0.95)';
  ctx.fillRect(14, 3, 4, 26);
  return new THREE.CanvasTexture(c);
}

function _build() {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    positions[i*3]   = (Math.random() - 0.5) * RADIUS * 2;
    positions[i*3+1] = Math.random() * HEIGHT;
    positions[i*3+2] = (Math.random() - 0.5) * RADIUS * 2;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  _texture = _makeStreakTexture();
  const mat = new THREE.PointsMaterial({
    map: _texture,
    color: 0xAAC8E0,
    size: 0.6,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });

  _points = new THREE.Points(geo, mat);
  _points.frustumCulled = false; // recentré en permanence sur le joueur, jamais hors champ
  _points.visible = false;
  scene.add(_points);
}

export function startRain() {
  if (!_points) _build();
  _points.visible = true;
  _active = true;
  _lightningTimer = rr(14, 28);
  _flashT = 0;
  setRainDensity(_drizzle ? DRIZZLE_DENSITY : 1);
  startAmbientLoop('pluie', _drizzle ? DRIZZLE_VOLUME : RAIN_VOLUME);
}

// Appelé chaque frame par main.js AVANT startRain/stopRain — n'agit qu'aux
// changements. Pluie déjà active (bruine → niveau sous averse, ou l'inverse) :
// la boucle sonore est relancée au bon volume.
export function setDrizzle(on) {
  if (on === _drizzle) return;
  _drizzle = on;
  setRainDensity(on ? DRIZZLE_DENSITY : 1);
  if (_active) {
    stopAmbientLoop('pluie');
    startAmbientLoop('pluie', on ? DRIZZLE_VOLUME : RAIN_VOLUME);
  }
}

export function stopRain() {
  if (_points) _points.visible = false;
  _active = false;
  stopAmbientLoop('pluie');
  if (currentAtmosphere) {
    scene.fog.near = currentAtmosphere.fogNear;
    scene.fog.far  = currentAtmosphere.fogFar;
  }
}

export function isRaining() { return _active; }

// Un circuit de course pilote son propre fog (camera.js, par frame) : rain.js
// ne doit alors ni resserrer near/far ni lancer d'éclair aléatoire. La teinte
// froide reste, elle ne gêne pas le fog du circuit.
export function setRainFogControl(on) { _fogControl = on; }

// k de 0 à 1 : fraction de gouttes visibles (pluie qui faiblit en altitude).
export function setRainDensity(k) {
  if (_points) _points.geometry.setDrawRange(0, Math.round(COUNT * Math.max(0, Math.min(1, k))));
}

// ── FORÇAGE (parapluie magique) ────────────────────────────────────────────────
// Un joueur qui possède le parapluie peut défier le calendrier localement, sans
// le réécrire : `_override` prime sur isEventActive() dans la boucle de main.js
// tant qu'il est posé. Effacé au changement de niveau (main.js) — l'effet est
// lié au lieu où on l'utilise, pas une réécriture permanente de la météo.
let _override = null; // null | 'on' | 'off'

export function toggleRainOverride() { _override = _active ? 'off' : 'on'; }
export function getRainOverride()    { return _override; }
export function clearRainOverride()  { _override = null; }

// Recyclage autour du joueur — pas de rebuild, les gouttes hors rayon/sous le sol
// sont juste replacées au-dessus, à une position aléatoire proche du joueur.
export function updateRain(dt, playerPos) {
  if (!_active || !_points) return;
  const arr = _points.geometry.attributes.position.array;
  const cx = playerPos.x, cy = playerPos.y, cz = playerPos.z;
  const fall = FALL_SPEED * dt;

  for (let i = 0; i < COUNT; i++) {
    const ix = i * 3;
    let x = arr[ix], y = arr[ix + 1] - fall, z = arr[ix + 2];
    const dx = x - cx, dz = z - cz;

    if (y < cy - 2 || dx * dx + dz * dz > RADIUS * RADIUS) {
      x = cx + (Math.random() - 0.5) * RADIUS * 2;
      z = cz + (Math.random() - 0.5) * RADIUS * 2;
      y = cy + HEIGHT * (0.5 + Math.random() * 0.5);
    }

    arr[ix] = x; arr[ix + 1] = y; arr[ix + 2] = z;
  }
  _points.geometry.attributes.position.needsUpdate = true;
}

// Fog + éclair — à appeler APRÈS updateDayNight() dans la boucle principale :
// celle-ci réécrit scene.fog.color en entier chaque frame (cycle jour/nuit),
// donc une teinte posée avant serait aussitôt effacée.
export function updateRainAtmosphere(dt) {
  if (!_active) return;

  if (_fogControl && currentAtmosphere) {
    scene.fog.near = currentAtmosphere.fogNear * (_drizzle ? DRIZZLE_NEAR : FOG_NEAR_FACTOR);
    scene.fog.far  = Math.max(currentAtmosphere.fogFar * (_drizzle ? DRIZZLE_FAR : FOG_FAR_FACTOR), FOG_FAR_FLOOR);
  }
  scene.fog.color.lerp(RAIN_TINT, _drizzle ? 0.2 : 0.5);
  if (!_fogControl || _drizzle) return;

  _lightningTimer -= dt;
  if (_lightningTimer <= 0) {
    _lightningTimer = rr(14, 30);
    _flashT = FLASH_DURATION;
    playSfx('tonnerre', 0.5); // silencieux tant que le fichier n'existe pas
  }
  if (_flashT > 0) {
    _flashT -= dt;
    const k = Math.max(0, _flashT / FLASH_DURATION);
    ambLight.intensity += k * 2.2;
    scene.fog.color.lerp(FLASH_COLOR, k * 0.8);
  }
}
