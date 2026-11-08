// Tracé de Forêt en rail (planche du 03/11 : « Une forêt poussa, poussa… ») : un aller simple
// qui dure le morceau, sans tours (RULES.md). Jungle, clairière, haie de dionées, crête au
// couchant, nuit le long d'un fleuve, puis le rail fait le tour de la fleur géante en montant
// (couronnes) et se resserre en spirale au-dessus de sa corolle (pistil) ; descente vers la
// prairie après l'explosion. Les longueurs sont calées sur les distances des sections
// (railSpeed de forest-circuit.js) : changer la courbe de vitesse décale tout.
// Ici : le tracé, le sol, le chemin (terre jonchée de feuilles, pas japonais, pierres qui luisent la nuit), le fleuve, le disque du soleil couchant et de la lune, et les lumières. Le décor est dans
// setpieces.js (champ `set` des cues), la fleur dans fleur.js, posée sur forestSite.
import * as THREE from 'three';
import { scene } from '../../world.js';
import { buildPath } from '../runner/path.js';

export const ROAD_HALF_F = 5.3;
export const forestSite  = new THREE.Vector3();   // pied de la fleur géante
export let   forestPath  = null;

const STEP = 2;
const D2R  = Math.PI / 180;
// [longueur, virage en degrés (+ : à gauche), dénivelé] jusqu'au pied de la fleur (m.73, 4 903 m).
// Les virages serrés tombent dans les calmes : suspension (m.21-24), clairière (m.41-48).
const SEGS = [
  [150, 0, 0], [250, 40, 0], [250, -40, 0], [248, 0, 0], [240, 20, 0],   // la forêt pousse
  [209, -110, 0],                                                       // suspension
  [322, 0, 0], [326, 0, 0], [663, 25, 0],                               // bal des fleurs, tunnel de branches
  [400, 120, 6], [129, 0, 2],                                           // clairière
  [351, 0, 4],                                                          // haie de dionées
  [166, -24, 8],                                                        // crête
  [300, 0, -16], [480, 12, 0], [299, -12, 6],                           // nuit, vers la fleur
  [120, 0, 0],                                                          // au pied
];
const R_ORBIT = 1200 / (2 * Math.PI);   // couronnes : un tour complet en 1 200 m (m.73-84)
// [longueur, rayon d'arrivée, dénivelé, plongée] autour de la fleur : la plongée rapproche le rail de la
// tige à mi-chemin (rayon diminué d'autant) puis l'en éloigne, pour que le cercle ne soit pas monotone.
const AROUND  = [[1200, R_ORBIT, 100, 80], [1272, 75, 88, 0]];   // la tête de la fleur est à 144 m : on la dépasse vers m.90
const DIVE    = 672, OUTRO = 336;
const AIR     = [4903, 8047];   // le rail quitte le sol : pas de route, le sol reste en bas
const RIVER   = [3704, 4783], RIVER_LAT = 32, RIVER_W = 16;
// Le chemin raconte les lieux (retour du 04/11 : la terre unie faisait pauvre) : terre de la jungle,
// pas japonais dans la clairière, l'allée et sur la crête, pierres qui luisent la nuit ; la terre revient à la fin.
const STONES = [2660, 3704], GLOW_STONES = [3704, AIR[0]], STONE_SP = 2.1, DIRT_TILE = 14;

const _objs = [];
let _amb = null, _sun = null, _disc = null, _glowStones = null, _light = 1;
// Soleil couchant puis lune : un disque plat à la Rousseau, derrière la fleur vue de la crête.
const DISC = { soir: 0xE8402A, nuit: 0xF4ECC8 }, DISC_R = 230, DISC_BEHIND = 500, DISC_H = 150;
const AMB_BASE = 1.4, SUN_BASE = 1.6;

function _route() {
  const pts = [];
  let x = 0, y = 2, z = 0, h = 0;
  const push = () => pts.push(new THREE.Vector3(x, y, z));
  push();
  for (const [L, turn, dy] of SEGS) {
    const n = Math.ceil(L / STEP);
    for (let i = 0; i < n; i++) { h += turn * D2R / n; x += Math.sin(h) * L / n; z += Math.cos(h) * L / n; y += dy / n; push(); }
  }
  // Autour de la fleur, en polaire autour d'elle : elle reste au centre du cercle puis de la spirale.
  const cx = x + Math.cos(h) * R_ORBIT, cz = z - Math.sin(h) * R_ORBIT;
  forestSite.set(cx, y, cz);
  const ground = y;
  let th = Math.atan2(z - cz, x - cx), r = R_ORBIT;
  const sgn = Math.sign(Math.cos(th) * Math.cos(h) - Math.sin(th) * Math.sin(h)) || 1;   // sens de la marche
  for (const [L, r1, dy, dip] of AROUND) {
    const n = Math.ceil(L / STEP), ds = L / n, r0 = r;
    for (let i = 1; i <= n; i++) {
      const u = i / n, rn = r0 + (r1 - r0) * u - dip * Math.sin(Math.PI * u) ** 2, dr = rn - r;
      r = rn; th += sgn * Math.sqrt(ds * ds - dr * dr) / r; y += dy / n;
      x = cx + r * Math.cos(th); z = cz + r * Math.sin(th); push();
    }
  }
  // Descente dans le prolongement de la spirale (longueur au sol réduite : DIVE est la longueur sur la pente).
  const a = pts.at(-1), b = pts.at(-2), l = Math.hypot(a.x - b.x, a.z - b.z);
  const dx = (a.x - b.x) / l, dz = (a.z - b.z) / l;
  for (const [L, dy] of [[Math.sqrt(DIVE * DIVE - (y - ground) ** 2), ground - y], [OUTRO, 0]]) {
    const n = Math.ceil(L / STEP);
    for (let i = 0; i < n; i++) { x += dx * L / n; z += dz * L / n; y += dy / n; push(); }
  }
  return pts;
}

// Points du tracé, sans rien construire (vue de dessus du lobby des courses).
export const forestRoutePts = () => _route();

const _onGround = d => d < AIR[0] || d > AIR[1];

// Ruban le long du tracé, de d0 à d1, entre les latéraux l0 et l1 ; uv : v avance d'un tous les `tile` u.
function _ribbon(d0, d1, l0, l1, dy, mat, tile = 0) {
  const pos = [], idx = [], uv = [];
  const n = Math.ceil((d1 - d0) / STEP);
  for (let i = 0; i <= n; i++) {
    const { pos: p, right } = forestPath.getAt(d0 + (d1 - d0) * i / n);
    pos.push(p.x + right.x * l0, p.y + dy, p.z + right.z * l0, p.x + right.x * l1, p.y + dy, p.z + right.z * l1);
    if (tile) { const v = (d0 + (d1 - d0) * i / n) / tile; uv.push(0, v, 1, v); }
    if (i) { const k = (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }   // faces vers le haut
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (tile) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  scene.add(m); _objs.push(m);
}

// Sol : un champ de hauteur sous tout le trajet. Plat près de la route (à sa hauteur), des collines
// au-delà, sauf autour de la fleur ; jungle sombre jusqu'à la clairière, prairie ensuite.
// Terre de la jungle, peinte : ocres en aplats, feuilles et pétales tombés.
function _dirtTex() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512;
  const c = cv.getContext('2d');
  c.fillStyle = '#9A7046'; c.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 40; i++) {
    c.fillStyle = ['#8A6240', '#A87C50', '#7E5A3A'][i % 3];
    c.beginPath(); c.ellipse(Math.random() * 256, Math.random() * 512, 20 + Math.random() * 40, 8 + Math.random() * 16, Math.random() * 3, 0, 7); c.fill();
  }
  const leaf = (x, y, l, w, a, col) => {
    c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = col;
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l / 2, -w, l, 0); c.quadraticCurveTo(l / 2, w, 0, 0); c.fill(); c.restore();
  };
  for (let i = 0; i < 70; i++) leaf(Math.random() * 256, Math.random() * 512, 14 + Math.random() * 22, 4 + Math.random() * 6, Math.random() * 6.3,
    ['#4C7A2E', '#6E9A36', '#B89A3A', '#8A7A2A', '#3E6A2A'][i % 5]);
  for (let i = 0; i < 45; i++) leaf(Math.random() * 256, Math.random() * 512, 6 + Math.random() * 6, 3 + Math.random() * 2, Math.random() * 6.3,
    ['#FF77BB', '#FF5511', '#FFCC22', '#FFF4C8'][i % 4]);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Pas japonais : de grandes dalles rondes en quinconce sur l'herbe, de d0 à d1.
function _stones(d0, d1, mat) {
  const n = Math.floor((d1 - d0) / STONE_SP);
  const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.12, 0.25, 9), mat, n);
  const o = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const { pos, right } = forestPath.getAt(d0 + (i + Math.random() * 0.3) * STONE_SP);
    const lat = (i % 2 ? 1 : -1) * 1.7 + (Math.random() - 0.5) * 0.8, r = 1.0 + Math.random() * 0.5;
    o.position.set(pos.x + right.x * lat, pos.y + 0.02, pos.z + right.z * lat);
    o.rotation.set(0, Math.random() * 3, 0);
    o.scale.set(r, 1, r * (0.8 + Math.random() * 0.3));
    o.updateMatrix(); im.setMatrixAt(i, o.matrix);
    im.setColorAt(i, c.setHSL(0.1, 0.12, 0.62 + Math.random() * 0.16));
  }
  scene.add(im); _objs.push(im);
  return im;
}

const JUNGLE_END = 2700;
const C_JUNGLE = new THREE.Color(0x3A6A34), C_MEADOW = new THREE.Color(0x7FB04A);
function _ground(pts) {
  const samples = [];
  for (let d = 0; d <= forestPath.totalLen; d += 16) {
    if (!_onGround(d)) continue;
    const { pos } = forestPath.getAt(d);
    samples.push({ x: pos.x, y: pos.y, z: pos.z, d });
  }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const M = 450, W = x1 - x0 + 2 * M, D = z1 - z0 + 2 * M;
  const geo = new THREE.PlaneGeometry(W, D, Math.ceil(W / 24), Math.ceil(D / 24)).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    let best = samples[0], bd = Infinity;
    for (const s of samples) { const q = (s.x - x) ** 2 + (s.z - z) ** 2; if (q < bd) { bd = q; best = s; } }
    const dl = Math.sqrt(bd), ds = Math.hypot(x - forestSite.x, z - forestSite.z);
    const n = 6 * Math.sin(x * 0.011 + 0.5) * Math.sin(z * 0.009 + 1.2) + 4 * Math.sin(x * 0.027 + 1.8) * Math.cos(z * 0.021 + 0.7)
            + 2.5 * Math.cos(x * 0.043 + 0.3) * Math.sin(z * 0.037 + 2.3);
    const k = THREE.MathUtils.smoothstep(dl, 60, 170) * THREE.MathUtils.smoothstep(ds, 260, 420);
    pos.setY(i, best.y - 0.15 + k * 1.6 * Math.max(0, n + 5));
    c.copy(C_JUNGLE).lerp(C_MEADOW, THREE.MathUtils.smoothstep(best.d, JUNGLE_END - 250, JUNGLE_END + 150));
    c.multiplyScalar(0.92 + 0.16 * (0.5 + 0.5 * Math.sin(x * 0.13) * Math.cos(z * 0.11)));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  scene.add(m); _objs.push(m);
}

export function initForestRoute() {
  disposeForestRoute();
  const pts = _route();
  forestPath = buildPath(pts, false);
  _ground(pts);
  const road = new THREE.MeshLambertMaterial({ map: _dirtTex() });
  _ribbon(-60, STONES[0], -ROAD_HALF_F - 0.7, ROAD_HALF_F + 0.7, 0.05, road, DIRT_TILE);
  _ribbon(AIR[1] - 30, forestPath.totalLen + 400, -ROAD_HALF_F - 0.7, ROAD_HALF_F + 0.7, 0.05, road, DIRT_TILE);
  _stones(STONES[0], STONES[1], new THREE.MeshLambertMaterial());
  _glowStones = _stones(GLOW_STONES[0], GLOW_STONES[1], new THREE.MeshLambertMaterial({ emissive: 0x3A7A9A }));
  _ribbon(RIVER[0], RIVER[1], RIVER_LAT - RIVER_W / 2, RIVER_LAT + RIVER_W / 2, 0.02,
    new THREE.MeshLambertMaterial({ color: 0x173E4A, emissive: 0x0A2A34 }));
  const crest = forestPath.getAt(SEGS.slice(0, 13).reduce((d, s) => d + s[0], 0)).pos.clone();
  const dir = forestSite.clone().sub(crest).setY(0).normalize();
  _disc = new THREE.Mesh(new THREE.CircleGeometry(DISC_R, 48), new THREE.MeshBasicMaterial({ fog: false, depthWrite: false }));
  _disc.position.copy(forestSite).addScaledVector(dir, DISC_BEHIND).setY(forestSite.y + DISC_H);
  _disc.lookAt(crest.x, _disc.position.y, crest.z);
  _disc.visible = false;
  scene.add(_disc); _objs.push(_disc);
  _amb = new THREE.AmbientLight(0x3A2808, AMB_BASE);
  _sun = new THREE.DirectionalLight(0xFFCC66, SUN_BASE);
  _sun.position.set(8, 12, -20);
  scene.add(_amb, _sun); _objs.push(_amb, _sun);
}

// Les lumières du circuit suivent la palette du décor (la nuit les éteint presque) et le temps.
export function paletteForestRoute({ light, name }) {
  _light = light;
  if (!_disc) return;
  _disc.visible = name in DISC;
  if (_disc.visible) _disc.material.color.setHex(DISC[name]);
}
export function updateForestRoute(dt, playerPos, beat) {
  if (!_amb) return;
  _amb.intensity = AMB_BASE * _light * (1 + beat * 0.35);
  _glowStones.material.emissiveIntensity = 0.7 + beat * 0.6;   // la nuit, elles battent la mesure
  _sun.intensity = SUN_BASE * _light * (1 + beat * 0.35);
}

export function disposeForestRoute() {
  for (const o of _objs) {
    scene.remove(o);
    o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose();
  }
  _objs.length = 0;
  _amb = _sun = _disc = _glowStones = null; forestPath = null;
}
