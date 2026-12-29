import * as THREE from 'three';
import { scene, renderer, camera, lerp, rr } from './world.js';

// ── SKY GRADIENT — ShaderMaterial ─────────────────────────────────────────────
const skyGeo = new THREE.SphereGeometry(210, 24, 16);

export const skyMat = new THREE.ShaderMaterial({
  uniforms: {
    topColor: { value: new THREE.Color(0x0D33AA) },
    midColor: { value: new THREE.Color(0x3A1A6A) },
    botColor: { value: new THREE.Color(0xFF9977) },
  },
  vertexShader: `
    varying float vElev;
    void main() {
      vElev = normalize(position).y;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform vec3 topColor;
    uniform vec3 midColor;
    uniform vec3 botColor;
    varying float vElev;
    void main() {
      float t = clamp((vElev + 1.0) / 2.0, 0.0, 1.0);
      vec3 col;
      if (t < 0.15) {
        col = botColor;
      } else if (t < 0.40) {
        col = mix(botColor, midColor, (t - 0.15) / 0.25);
      } else {
        col = mix(midColor, topColor, (t - 0.40) / 0.60);
      }
      gl_FragColor = vec4(col, 1.0);
    }
  `,
  side: THREE.BackSide,
  depthWrite: false,
});

export const skyMesh = new THREE.Mesh(skyGeo, skyMat);
scene.add(skyMesh);

// ── LIGHTS ────────────────────────────────────────────────────────────────────
export const sun = new THREE.DirectionalLight(0xFFCC88, 1.6);
sun.position.set(60, 12, -40);
sun.castShadow            = true;
sun.shadow.mapSize.width  = 1024;
sun.shadow.mapSize.height = 1024;
sun.shadow.camera.near    = 1;
sun.shadow.camera.far     = 220;
sun.shadow.camera.left    = -90;
sun.shadow.camera.right   =  90;
sun.shadow.camera.top     =  90;
sun.shadow.camera.bottom  = -90;
sun.shadow.bias           = -0.0005;
scene.add(sun);

export const ambLight  = new THREE.AmbientLight(0x99AACC, .45); scene.add(ambLight);
export const hemiLight = new THREE.HemisphereLight(0xFFAA66, 0xAA7744, .25); scene.add(hemiLight);

// ── SUN SPRITE ────────────────────────────────────────────────────────────────
// SpriteMaterial sans .map = quad plein, donc carré — un dégradé radial en
// texture alpha donne un disque net (sunDisc) / un halo doux (sunHalo).
function makeRadialTexture(innerStop) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
  grad.addColorStop(0,          'rgba(255,255,255,1)');
  grad.addColorStop(innerStop,  'rgba(255,255,255,1)');
  grad.addColorStop(1,          'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export const sunSpriteMat  = new THREE.SpriteMaterial({
  color: 0xFFEE88, map: makeRadialTexture(.82), transparent: true, opacity: 1, depthWrite: false,
});
export const sunDisc       = new THREE.Sprite(sunSpriteMat);
sunDisc.scale.set(14, 14, 1);
scene.add(sunDisc);

export const haloSpriteMat = new THREE.SpriteMaterial({
  color: 0xFFCC44, map: makeRadialTexture(0), transparent: true, opacity: .18, depthWrite: false,
});
export const sunHalo       = new THREE.Sprite(haloSpriteMat);
sunHalo.scale.set(40, 40, 1);
scene.add(sunHalo);

// ── STARS ─────────────────────────────────────────────────────────────────────
export const starsMat = new THREE.PointsMaterial({
  color: 0xFFFFFF, size: .55, transparent: true, opacity: 0, sizeAttenuation: true
});
export let starsMesh;
{
  const pos = new Float32Array(1800 * 3);
  for (let i = 0; i < 1800; i++) {
    const r = 190, t2 = Math.random() * Math.PI * 2, p = Math.acos(2 * Math.random() - 1);
    pos[i*3]   = r * Math.sin(p) * Math.cos(t2);
    pos[i*3+1] = Math.abs(r * Math.cos(p)) + 10;
    pos[i*3+2] = r * Math.sin(p) * Math.sin(t2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  starsMesh = new THREE.Points(geo, starsMat);
  scene.add(starsMesh);
}

// ── CLOUDS ────────────────────────────────────────────────────────────────────
export const clouds = [];
{
  const cloudMat = new THREE.MeshBasicMaterial({
    color: 0xFFEEDD, transparent: true, opacity: .22, side: THREE.DoubleSide
  });
  for (let i = 0; i < 12; i++) {
    const w = rr(18, 45), d = rr(8, 18);
    const c = new THREE.Mesh(new THREE.PlaneGeometry(w, d), cloudMat.clone());
    c.rotation.x = -Math.PI / 2;
    c.position.set(rr(-130, 130), rr(28, 55), rr(-130, 130));
    c.userData.speed = rr(.4, 1.2);
    scene.add(c);
    clouds.push(c);
  }
}

// ── DAY / NIGHT CYCLE ─────────────────────────────────────────────────────────
// Keyframes exactement comme dans le fichier original
// [phase, fogHex, horizonHex, zenithHex, sunHex, sunIntensity, sunElevDeg, ambHex, ambIntensity]
export const CYCLE = 300;
export let   dayTime = 70;

// Fin du crépuscule → début de l'aube : le temps y passe deux fois moins vite (63 s → 126 s). Les phases, sur
// lesquelles tout est calé (images clés, lunes, filaments, calendrier), ne changent pas.
const NIGHT_START = 0.79, NIGHT_SLOW = 2;
export function cycleDt(time, dt) { return (time % CYCLE) / CYCLE >= NIGHT_START ? dt / NIGHT_SLOW : dt; }

let _lockedTime = null;
export function lockDayTime(t)  { _lockedTime = t; }
export function unlockDayTime() { _lockedTime = null; }
export function setDayTime(t)   { dayTime = t; }

// Décalage d'azimut — la trajectoire du soleil est la même pour tous les
// niveaux (azimut = phase × 2π), mais un niveau peut vouloir que le lever/
// coucher tombe dans une direction précise par rapport à son propre décor
// (ex. ne pas se coucher "dans" un relief). 0 = comportement par défaut.
let _sunAzOffset = 0;
export function setSunAzimuthOffset(rad) { _sunAzOffset = rad; }

const KF = [
  [0.00, 0xBB4422, 0xFF7744, 0x1A0535, 0xFF9944, 0.7,  -8, 0x442233, 0.20],
  [0.08, 0xFF8855, 0xFF9966, 0x2A0A4A, 0xFFAA55, 1.0,   3, 0x775544, 0.30],
  [0.18, 0xFFAA88, 0xFFCC99, 0x3A1A6A, 0xFFCC66, 1.4,  12, 0x998877, 0.38],
  [0.28, 0x88AACC, 0xCCDDEE, 0x1A44BB, 0xFFDDAA, 1.8,  30, 0x99AACC, 0.45],
  [0.47, 0x6699BB, 0x99BBDD, 0x0D33AA, 0xFFFFDD, 2.1,  55, 0xAABBDD, 0.52],
  [0.62, 0x7799BB, 0xAABBCC, 0x1A44BB, 0xFFCC99, 1.9,  38, 0x99AACC, 0.46],
  [0.72, 0xFF8833, 0xFF9944, 0x3A1122, 0xFF7733, 1.2,   8, 0x775544, 0.28],
  [0.79, 0x883333, 0xAA4433, 0x220A33, 0xFF4411, 0.5,   1, 0x442233, 0.16],
  [0.87, 0x110A22, 0x221133, 0x050410, 0x445577, 0.35, -6, 0x111133, 0.10],
  [0.94, 0x080510, 0x100820, 0x03030A, 0x334466, 0.28,-10, 0x0A0A22, 0.08],
  [1.00, 0xBB4422, 0xFF7744, 0x1A0535, 0xFF9944, 0.7,  -8, 0x442233, 0.20],
];

const _c1 = new THREE.Color(), _c2 = new THREE.Color();

function lerpHex(h1, h2, t) {
  _c1.set(h1); _c2.set(h2);
  return new THREE.Color(lerp(_c1.r, _c2.r, t), lerp(_c1.g, _c2.g, t), lerp(_c1.b, _c2.b, t));
}

export function updateDayNight(dt) {
  // Sky sphere + stars suivent la caméra : évite le far-clip (far=250) quand
  // le joueur est en bord de niveau et que l'extrémité opposée de la sphère
  // (r=210) dépasse 250 u de la caméra.
  skyMesh.position.copy(camera.position);
  starsMesh.position.copy(camera.position);

  dayTime = _lockedTime !== null ? _lockedTime : (dayTime + cycleDt(dayTime, dt)) % CYCLE;
  const phase = dayTime / CYCLE;

  let i = 0;
  while (i < KF.length - 1 && KF[i + 1][0] <= phase) i++;
  const kA = KF[i], kB = KF[Math.min(i + 1, KF.length - 1)];
  const span = kB[0] - kA[0];
  const t    = span > 0 ? (phase - kA[0]) / span : 0;

  const fogCol     = lerpHex(kA[1], kB[1], t);
  const horizonCol = lerpHex(kA[2], kB[2], t);
  const zenithCol  = lerpHex(kA[3], kB[3], t);
  const sunCol     = lerpHex(kA[4], kB[4], t);
  const sunInt     = lerp(kA[5], kB[5], t);
  const sunElev    = lerp(kA[6], kB[6], t);
  const ambCol     = lerpHex(kA[7], kB[7], t);
  const ambInt     = lerp(kA[8], kB[8], t);

  // Sky shader — horizon = botColor, zenith = topColor, milieu intermédiaire
  skyMat.uniforms.botColor.value.copy(horizonCol);
  skyMat.uniforms.midColor.value.copy(horizonCol).lerp(zenithCol, 0.4);
  skyMat.uniforms.topColor.value.copy(zenithCol);

  // Fog + background
  scene.fog.color.copy(fogCol);
  renderer.setClearColor(fogCol);

  // Soleil — l'azimut balaie tout le ciel sur un cycle complet, sinon (ancien
  // code) seule l'élévation variait avec un azimut fixe : lever et coucher,
  // ayant la même élévation à des instants symétriques du cycle, se
  // retrouvaient au même endroit du ciel au lieu de côtés opposés.
  const elevRad = sunElev * Math.PI / 180;
  const azRad   = phase * Math.PI * 2 + _sunAzOffset;
  const cosElev = Math.cos(elevRad);
  const sdx = cosElev * Math.cos(azRad) * 80;
  const sdy = Math.sin(elevRad) * 80;
  const sdz = cosElev * Math.sin(azRad) * 80;
  sun.position.set(sdx, sdy, sdz);
  sun.color.copy(sunCol);
  sun.intensity = sunInt;

  // Sprite du soleil recentrée sur la caméra à chaque frame — sinon, ancrée à
  // l'origine du monde, elle se rapproche visiblement du joueur en bord de niveau
  // (parallaxe : 185u fixes deviennent significatifs face à un déplacement de BOUND=72u).
  const sLen = Math.sqrt(sdx*sdx + sdy*sdy + sdz*sdz);
  sunDisc.position.set(
    camera.position.x + sdx/sLen*185,
    camera.position.y + sdy/sLen*185,
    camera.position.z + sdz/sLen*185
  );
  sunHalo.position.copy(sunDisc.position);
  const sunVisible = sunElev > -3;
  sunSpriteMat.opacity  = sunVisible ? Math.min(1,   (sunElev+3)/8)  : 0;
  haloSpriteMat.opacity = sunVisible ? Math.min(.22, (sunElev+3)/40) : 0;
  sunSpriteMat.color.copy(sunCol);
  haloSpriteMat.color.copy(sunCol);

  // Étoiles
  const nightness = phase > .75 ? (phase-.75)/.08 : phase < .08 ? (.08-phase)/.08 : 0;
  starsMat.opacity = Math.max(0, Math.min(.88, nightness * .88));

  // Nuages
  const cloudOp = sunElev > 5 ? .22 : sunElev > -2 ? lerp(.06,.22,(sunElev+2)/7) : .06;
  clouds.forEach(c => { c.material.opacity = cloudOp; c.material.color.copy(horizonCol); });

  // Ambient
  ambLight.color.copy(ambCol);
  ambLight.intensity = ambInt;

  // Hemi — couleurs mises à jour aussi (oubli dans la version précédente)
  hemiLight.color.copy(sunCol).lerp(horizonCol, 0.5);
  hemiLight.groundColor.copy(ambCol);
  hemiLight.intensity = ambInt * .5;
}

// ── OMBRES IMMOBILES ──────────────────────────────────────────────────────────
// Une lumière qui avance à chaque image fait pivoter la grille de sa carte d'ombre, et tous les bords grésillent. Quand un
// seul astre éclaire, `sun` et la lune du niveau (`moon`) gardent chacune une direction figée et se relaient en fondu :
// de jour, la « lune » est donc un second soleil. À l'aube et au crépuscule, où les deux astres éclairent à la fois,
// chacun reprend sa lampe et avance (ombres trop pâles pour que ça se voie).
// À appeler en dernier, une fois réglés sun et moon.intensity (pluie comprise). S : un objet vide gardé par le niveau.
const RELAY = 2.5, STILL = Math.cos(.4 * Math.PI / 180), LEAP = Math.cos(10 * Math.PI / 180), FAINT = .02;
const _astres = [0, 1].map(() => ({ dir: new THREE.Vector3(), col: new THREE.Color(), pow: 0 }));
export function relaySun(S, dt, moon, moonDir, moonColor, dist = 80) {
  const [day, night] = _astres;
  day.dir.copy(sun.position).normalize(); day.col.copy(sun.color); day.pow = sun.intensity;
  night.dir.copy(moonDir); night.col.copy(moonColor); night.pow = moon.intensity;
  S.lamps ??= [sun, moon].map(l => ({ l, dir: new THREE.Vector3(0, 1, 0), who: null }));
  S.cur ??= 0; S.k ??= 1; S.both ??= 0; // k : fondu du relais ; both : entrée de l'autre astre
  const main = night.pow > day.pow ? 1 : 0;
  let on = S.lamps[S.cur], off = S.lamps[S.cur ^ 1];
  if (on.who === null || on.who === main && on.dir.dot(_astres[main].dir) < LEAP) { // première image, ou heure changée d'un coup
    on.who = main; on.dir.copy(_astres[main].dir); S.k = 1; S.both = 0;
  } else if (S.k >= 1) {
    if (day.pow > FAINT && night.pow > FAINT) {
      off.who = on.who ^ 1;
      if (!S.both) off.dir.copy(_astres[off.who].dir);
      S.both = Math.min(1, S.both + dt / RELAY);
      for (const s of S.lamps) s.dir.lerp(_astres[s.who].dir, 1 - Math.exp(-dt * 1.5)).normalize();
    } else if (S.both) {
      S.both = 0;
      if (on.who !== main) S.cur ^= 1;
    } else if (on.who !== main || on.dir.dot(_astres[main].dir) < STILL) {
      S.cur ^= 1; S.k = 0;
      S.lamps[S.cur].who = main; S.lamps[S.cur].dir.copy(_astres[main].dir);
    }
  }
  S.k = Math.min(1, S.k + dt / RELAY);
  S.lamps.forEach((s, i) => {
    const a = _astres[s.who ?? main];
    s.l.position.copy(s.dir).multiplyScalar(dist); s.l.color.copy(a.col);
    s.l.intensity = a.pow * (i === S.cur ? S.k : S.both || 1 - S.k);
    s.l.shadow.autoUpdate = s.l.intensity > .005;
  });
}
