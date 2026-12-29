import * as THREE from 'three';
import { scene, camera, currentAtmosphere, rr } from './world.js';
import { startAmbientLoop, stopAmbientLoop, setAmbientLoopVolume, playSfxOr, playNoise } from './audio/sfx.js';
import { ambLight, sun, skyMat, sunSpriteMat, haloSpriteMat, starsMat } from './sky.js';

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

// Orage (mountains, choisi au pupitre de la station) : ciel plus bas et plus sombre, éclairs
// rapprochés et visibles dans le ciel, tonnerre qui arrive après la lumière.
const STORM_TINT   = new THREE.Color(0x343C50);
const STORM_NEAR   = 0.4;
const STORM_FAR    = 0.45;
const STORM_VOLUME = 0.24;
const BOLT_SEGS    = 9;

let _points   = null;
let _texture  = null;
let _active   = false;
let _fogControl = true;
let _lightningTimer = 0;
let _flashT         = 0;
let _drizzle        = false;
let _storm          = false;
let _bolt           = null;
let _boltMat        = null;
const _dir          = new THREE.Vector3();
let _boltT          = 0;
let _light          = 1;
const _fogTint = new THREE.Color(), _stormTint = new THREE.Color();

const _volume = () => _drizzle ? DRIZZLE_VOLUME : _storm ? STORM_VOLUME : RAIN_VOLUME;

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
  _points.visible = !_bare;
  _active = true;
  _lightningTimer = _storm ? rr(1, 3) : rr(14, 28);
  _flashT = 0;
  setRainDensity(_drizzle ? DRIZZLE_DENSITY : 1);
  startAmbientLoop('pluie', _volume());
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
    startAmbientLoop('pluie', _volume());
  }
}

// Comme setDrizzle : chaque frame depuis main.js, n'agit qu'aux changements.
export function setStorm(on) {
  if (on === _storm) return;
  _storm = on;
  _lightningTimer = Math.min(_lightningTimer, on ? rr(1, 3) : rr(14, 28));
  if (_active) setAmbientLoopVolume('pluie', _volume());
}

export function stopRain() {
  if (_points) _points.visible = false;
  if (_bolt) _bolt.visible = false;
  _active = false;
  stopAmbientLoop('pluie', 1.2);
  if (currentAtmosphere) {
    scene.fog.near = currentAtmosphere.fogNear;
    scene.fog.far  = currentAtmosphere.fogFar;
  }
}

export function isRaining() { return _active; }
export function isStorming() { return _active && _storm; }

// 0 (nuit) → 1 (jour) : la teinte froide, une couleur fixe, s'assombrit avec la lumière. Seule la montagne s'en sert
// (levels/mountainsLook.js) : sous sa pluie permanente, elle rendait de nuit l'horizon plus clair que le ciel.
export function setRainLight(k) { _light = k; }

// Un circuit de course pilote son propre fog (camera.js, par frame) : rain.js
// ne doit alors ni resserrer near/far ni lancer d'éclair aléatoire. La teinte
// froide reste, elle ne gêne pas le fog du circuit.
export function setRainFogControl(on) { _fogControl = on; }

// k de 0 à 1 : fraction de gouttes visibles (pluie qui faiblit en altitude).
export function setRainDensity(k) {
  if (_points) _points.geometry.setDrawRange(0, Math.round(COUNT * Math.max(0, Math.min(1, k))));
}

// k de 0 à 1 : volume de la boucle sonore (la pluie de la montagne qui s'arrête, cinematics/stationSun.js).
export function setRainVolume(k) {
  setAmbientLoopVolume('pluie', _volume() * Math.max(0, Math.min(1, k)));
}

// Flash du passé de la montagne (cinematics/monolithMountains.js) : la pluie disparaît sans s'arrêter
// (main.js la relancerait aussitôt, la pluie de la montagne tient pendant les cinématiques).
let _suspended = false;
export function suspendRain(on) {
  _suspended = on;
  if (_points) _points.visible = _active && !on;
  if (_active) setAmbientLoopVolume('pluie', on ? 0 : _volume());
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

// Un niveau qui dessine lui-même sa pluie, son ciel et son brouillard (levels/desertLook.js) : ici, il ne reste que le son.
let _bare = false;
export function setRainBare(on) { _bare = on; }

// Recyclage autour du joueur — pas de rebuild, les gouttes hors rayon/sous le sol
// sont juste replacées au-dessus, à une position aléatoire proche du joueur.
export function updateRain(dt, playerPos) {
  if (!_active || !_points || _bare) return;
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
export function updateRainAtmosphere(dt, playerPos) {
  if (!_active || _suspended || _bare) return;

  if (_fogControl && currentAtmosphere) {
    scene.fog.near = currentAtmosphere.fogNear * (_drizzle ? DRIZZLE_NEAR : _storm ? STORM_NEAR : FOG_NEAR_FACTOR);
    scene.fog.far  = Math.max(currentAtmosphere.fogFar * (_drizzle ? DRIZZLE_FAR : _storm ? STORM_FAR : FOG_FAR_FACTOR), FOG_FAR_FLOOR);
  }
  _fogTint.copy(_storm ? STORM_TINT : RAIN_TINT).multiplyScalar(THREE.MathUtils.lerp(0.14, 1, _light));
  scene.fog.color.lerp(_fogTint, _drizzle ? 0.2 : _storm ? 0.7 : 0.5);
  const sky = skyMat.uniforms;
  if (_storm) {
    sun.intensity *= 0.4; ambLight.intensity *= 0.75;
    sunSpriteMat.opacity *= 0.1; haloSpriteMat.opacity *= 0.1; starsMat.opacity *= 0.15;
    _stormTint.copy(STORM_TINT).multiplyScalar(THREE.MathUtils.lerp(0.35, 1, _light));
    sky.botColor.value.lerp(_stormTint, 0.85); sky.midColor.value.lerp(_stormTint, 0.8); sky.topColor.value.lerp(_stormTint, 0.75);
  }
  if (!_fogControl || _drizzle) return;

  _lightningTimer -= dt;
  if (_lightningTimer <= 0) {
    _lightningTimer = _storm ? rr(3, 9) : rr(14, 30);
    _flashT = FLASH_DURATION * (_storm ? 1.6 : 1);
    // Plus l'éclair est loin, plus le tonnerre tarde et s'assourdit.
    const far = _storm && playerPos ? _strike(playerPos) : 0.6;
    setTimeout(() => playSfxOr('tonnerre', () => {
      playNoise(500, { dur: 0.4, vol: 0.12 * (1.3 - far), to: 120, type: 'lowpass', q: 0.7 });
      playNoise(110, { dur: 3.2, vol: 0.26 * (1.2 - far * 0.5), to: 35, type: 'lowpass', q: 0.6, delay: 0.1 });
    }, 0.5), 200 + far * 1600);
  }
  if (_flashT > 0) {
    _flashT -= dt;
    const k = Math.max(0, _flashT / (FLASH_DURATION * (_storm ? 1.6 : 1)));
    // Double éclat : la lumière retombe puis repart une fois, comme un vrai éclair.
    const kk = _storm ? k * (0.55 + 0.45 * Math.abs(Math.sin(k * 9))) : k;
    ambLight.intensity += kk * (_storm ? 3.2 : 2.2);
    scene.fog.color.lerp(FLASH_COLOR, kk * 0.8);
    if (_storm) for (const u of [sky.botColor, sky.midColor, sky.topColor]) u.value.lerp(FLASH_COLOR, kk * 0.6);
  }
  if (_bolt) {
    _boltT -= dt;
    _bolt.visible = _boltT > 0;
    if (_bolt.visible) _boltMat.opacity = Math.min(1, _boltT / 0.12) * (0.7 + 0.3 * Math.random());
  }
}

// Éclair dessiné : une ligne brisée de cylindres fins, du ciel au sol, à distance du joueur et
// devant la caméra (au hasard, on n'en voyait presque aucun).
// Hors brouillard (fog: false) : sinon l'orage, qui resserre le brouillard, l'effacerait.
// Rend la distance relative (0 proche → 1 loin) pour le délai du tonnerre.
function _strike(p) {
  if (!_bolt) {
    _bolt = new THREE.Group();
    _boltMat = new THREE.MeshBasicMaterial({ color: 0xEEF2FF, transparent: true, fog: false, depthWrite: false, blending: THREE.AdditiveBlending });
    const geo = new THREE.CylinderGeometry(0.35, 0.35, 1, 5);
    for (let i = 0; i < BOLT_SEGS * 2; i++) _bolt.add(new THREE.Mesh(geo, _boltMat));
    scene.add(_bolt);
  }
  camera.getWorldDirection(_dir);
  const a = Math.atan2(_dir.x, _dir.z) + rr(-0.6, 0.6), d = rr(55, 120);
  const x0 = p.x + Math.sin(a) * d, z0 = p.z + Math.cos(a) * d, top = p.y + 75, bottom = p.y - 4;
  const pts = [];
  for (let i = 0; i <= BOLT_SEGS; i++) {
    const u = i / BOLT_SEGS, j = i === 0 ? 0 : 6;
    pts.push(new THREE.Vector3(x0 + rr(-j, j), THREE.MathUtils.lerp(top, bottom, u), z0 + rr(-j, j)));
  }
  // Une branche qui part du tiers supérieur.
  const side = Math.random() < 0.5 ? -1 : 1, branch = [pts[3]];
  for (let i = 1; i < BOLT_SEGS; i++) {
    const prev = branch[i - 1];
    branch.push(new THREE.Vector3(prev.x + rr(1, 5) * side, prev.y - rr(4, 7), prev.z + rr(-4, 4)));
  }
  const up = new THREE.Vector3(0, 1, 0);
  const place = (m, p0, p1, w) => {
    const dir = p1.clone().sub(p0), len = dir.length();
    m.position.copy(p0).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(up, dir.normalize());
    m.scale.set(w, len, w);
  };
  for (let i = 0; i < BOLT_SEGS; i++) place(_bolt.children[i], pts[i], pts[i + 1], 1);
  for (let i = 0; i < BOLT_SEGS; i++) {
    const m = _bolt.children[BOLT_SEGS + i];
    m.visible = i < BOLT_SEGS - 3;
    if (m.visible) place(m, branch[i], branch[i + 1], 0.5);
  }
  _bolt.visible = true;
  _boltT = 0.28;
  return (d - 55) / 65;
}
