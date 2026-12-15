// Tracé de l'Océan en rail (planche du 05/11, v3 validée le 06/11 : « Vingt mille lieues, aller simple ») :
// une plongée qui dure le morceau. L'intro dans le noir, entre des méduses qui s'allument sur la musique
// (planche « Les lanternes » du 07/11, https://claude.ai/artifact/DvvisiNDfJFZ6cqm4b9wYc : elle remplace la
// mer d'estampe et la vague, « pas clair, pas joli », et la baleine, « pas un reportage télé ») ; au drop, les
// vestiges révélés au sonar (ruins.js, planche du 07/11 : ils remplacent la ville engloutie, « manque de peps »),
// la porte du break, et derrière elle le récif sur le thème principal, un plateau au-dessus des ruines ; le bord
// du récif, le tombant (la migration), la chute dans la fosse ; le rail file droit au fond de la fosse pendant que la Méduse tourne
// autour de la sonde (planche « Dans le noir » du 09/11) ; on remonte vers la lumière sans jamais sortir de l'eau. Les longueurs sont tirées de
// railSpeed (ocean-circuit.js), mesure par mesure : changer la vitesse garde les lieux calés sur la musique.
// Ici : le tracé, le fond (sable, caustiques), la surface de l'eau, les lanternes, l'épave, la lampe de la
// sonde. Les vestiges sont dans ruins.js, le récif et ses bancs de sardines dans reef.js, la falaise du tombant et la migration dans migration.js,
// le fond de la fosse dans fosse.js, le décor dans setpieces.js (champ `set` des cues), la Méduse dans meduse.js. Les lumières du ciel (sky.js) sont baissées avec la profondeur (atmosphereOceanRoute).
import * as THREE from 'three';
import { scene, camera, renderer } from '../../world.js';
import { sun, ambLight, hemiLight, sunSpriteMat, haloSpriteMat, skyMat } from '../../sky.js';
import { buildPath } from '../runner/path.js';
import { barToTime } from '../../audio/CueManager.js';
import { makeFishingBoat } from '../../wreck.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildRuins, updateRuins, disposeRuins, ruinsLight, ruinsBurst } from './ruins.js';
import { buildReef, updateReef, disposeReef, reefFlash } from './reef.js';
import { buildMigration, updateMigration, disposeMigration, migrationFlash } from './migration.js';
import { buildFosse, updateFosse, disposeFosse } from './fosse.js';
import { meduseGlow, meduseLit, meduseWave } from './meduse.js';
import { track as CUES } from '../../audio/cues/ocean-circuit.js';

export const ROAD_HALF_O = 5.3;
export let   oceanPath   = null;

const STEP = 2;
const D2R  = Math.PI / 180;
// [mesure de début, mesure de fin, virage en degrés (+ : à gauche), dénivelé] jusqu'à la remontée.
// Les vestiges vont droit (la nef et ses arcs sont posés en travers du tracé) ; le tombant descend en pente le long
// de la falaise (migration.js), la chute pique tout droit en accélérant (m.57-63, retour du 08/11 : plus longue).
const SEGS = [
  [1, 9, 20, 0], [9, 13, -14, 0], [13, 17, -6, -30],   // les lanternes, à 8 u sous la surface, puis la descente vers la façade
  [17, 33, 0, 0],                                       // les vestiges : la nef, la grande salle, la porte
  [33, 34.5, 0, 8], [34.5, 39, 30, 0], [39, 45, -30, 2],   // le récif, un plateau au-dessus des ruines
  [45, 46, 0, 0], [46, 49, 60, -60], [49, 57, 20, -120],   // le bord du récif, le tombant : la migration, le long de la falaise
  [57, 57.5, 0, -6], [57.5, 63, 0, -500], [63, 65, 0, 0],   // la chute, la lueur
  [65, 75, 8, 0], [75, 85, -8, 0],                          // au fond de la fosse : la Méduse tourne autour de la sonde (meduse.js)
];
const RISE    = [[89, 205], [97, 295], [101, 36]];          // la remontée, [mesure de fin, dénivelé]
const FOSSE_DEPTH = 18;                                  // le fond de la fosse, sous le rail du combat
const Y0 = -8;

// Distance parcourue à une mesure : intégrale de railSpeed, comme rail/index.js.
const _kf = CUES.railSpeed.map(p => [barToTime(CUES, p.bar, p.beat), p.v]);
if (_kf[0][0] > 0) _kf.unshift([0, _kf[0][1]]);
function _distAtT(t) {
  let d = 0;
  for (let i = 0; i < _kf.length - 1; i++) {
    const [t0, v0] = _kf[i], [t1, v1] = _kf[i + 1];
    if (t <= t0) break;
    const u = Math.min(t, t1), vu = v0 + (v1 - v0) * (u - t0) / (t1 - t0);
    d += (v0 + vu) / 2 * (u - t0);
    if (t <= t1) return d;
  }
  return d + (t - _kf.at(-1)[0]) * _kf.at(-1)[1];
}
export const oceanDistAtBar = bar => _distAtT(barToTime(CUES, bar));

function _route() {
  const pts = [];
  let x = 0, y = Y0, z = 0, h = 0;
  const push = () => pts.push(new THREE.Vector3(x, y, z));
  push();
  // Longueur sur la pente (celle du tracé, en 3D) → longueur au sol.
  for (const [b0, b1, turn, dy] of SEGS) {
    const L3 = oceanDistAtBar(b1) - oceanDistAtBar(b0), L = Math.sqrt(Math.max(1, L3 * L3 - dy * dy)), n = Math.ceil(L3 / STEP);
    for (let i = 0; i < n; i++) { h += turn * D2R / n; x += Math.sin(h) * L / n; z += Math.cos(h) * L / n; y += dy / n; push(); }
  }
  let bar = SEGS.at(-1)[1];
  for (const [b1, dy] of RISE) {
    const L3 = oceanDistAtBar(b1) - oceanDistAtBar(bar), L = Math.sqrt(Math.max(1, L3 * L3 - dy * dy)), n = Math.ceil(L3 / STEP);
    for (let i = 0; i < n; i++) { x += Math.sin(h) * L / n; z += Math.cos(h) * L / n; y += dy / n; push(); }
    bar = b1;
  }
  return pts;
}

// Points du tracé, sans rien construire (vue de dessus du lobby des courses).
export const oceanRoutePts = () => _route();

const _objs = [];
let _surf = null, _lamp = null;
let _light = 1, _flash = 0;
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
// Bornes dans les deux sens (celui de three.js renvoie 1 dès que x dépasse e1, même si e1 < e0).
const _smooth = (e0, e1, x) => { const u = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return u * u * (3 - 2 * u); };
const T = (bar, beat) => barToTime(CUES, bar, beat);

// ── Le fond ─────────────────────────────────────────────────────────────────
// Hauteur du fond sous le point d du tracé : hors de vue sous les lanternes, sous le sol de ruins.js aux
// vestiges (de la descente à la porte), sous les coraux au récif, puis le fond de la fosse, du bord du récif
// (le vide du tombant) à la fin du combat ; il remonte avec le rail.
function _floor(d, y) {
  if (d < _D.descent) return y - 90;
  if (d < _D.reef + 24) return _D.ruinFloor - 0.5;   // un peu au-delà de la porte : le sable du récif ne perce pas le sol des ruines
  if (d < _D.tombant) return y - 3.5;
  if (d < _D.rise)    return _D.trench;
  return _D.trench + (-45 - _D.trench) * _smooth(_D.rise, _D.rise + 900, d);
}
let _D = null;

// Lumière du fond : un réseau de caustiques qui ondule (coordonnées du monde), d'autant plus fort que l'eau est claire.
const _caustU = { uTime: { value: 0 }, uCaust: { value: 0 } };
function _causticMat() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, _caustU);
    sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n\tvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform float uTime;\nuniform float uCaust;\nvarying vec3 vWP;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
	vec2 p = vWP.xz * 0.16;
	float c1 = sin(p.x + sin(p.y * 0.9 + uTime * 0.8) * 1.7 + uTime * 0.6) * sin(p.y * 1.1 + sin(p.x * 0.8 - uTime * 0.7) * 1.5 - uTime * 0.5);
	float c2 = sin(p.x * 1.7 - uTime * 0.9 + sin(p.y * 1.3) * 2.0) * sin(p.y * 1.5 + uTime * 0.4);
	float net = pow(1.0 - abs(c1), 7.0) + 0.6 * pow(1.0 - abs(c2), 9.0);
	totalEmissiveRadiance += vec3(0.75, 0.95, 1.0) * net * uCaust;`);
  };
  return m;
}

// Hauteur du sol en (x, z), à lat u du tracé dont le fond est à f : des dunes au loin, des rides de sable.
function _groundY(x, z, f, lat) {
  const n = 3 * Math.sin(x * 0.021 + 0.5) * Math.sin(z * 0.017 + 1.2) + 2 * Math.sin(x * 0.053 + 1.8) * Math.cos(z * 0.047 + 0.7);
  return f + _smooth(25, 120, lat) * 3 * Math.max(0, n + 2) + Math.sin(x * 0.4) * Math.cos(z * 0.37) * 0.25;
}
const C_RUIN = new THREE.Color(0x2E3550), C_SAND = new THREE.Color(0xE8D6A8), C_DEEP = new THREE.Color(0x1A2A3A), C_DARK = new THREE.Color(0x05080C);
function _ground(pts) {
  const samples = [];
  for (let d = 0; d <= oceanPath.totalLen; d += 16) {
    const { pos } = oceanPath.getAt(d);
    samples.push({ x: pos.x, z: pos.z, f: _floor(d, pos.y), ruin: d >= _D.descent && d < _D.reef + 24 });
  }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const M = 320, W = x1 - x0 + 2 * M, D = z1 - z0 + 2 * M;
  const geo = new THREE.PlaneGeometry(W, D, Math.ceil(W / 22), Math.ceil(D / 22)).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    let best = samples[0], bd = Infinity;
    for (const s of samples) { const q = (s.x - x) ** 2 + (s.z - z) ** 2; if (q < bd) { bd = q; best = s; } }
    const y = _groundY(x, z, best.f, Math.sqrt(bd));
    pos.setY(i, y);
    if (best.ruin) c.copy(C_RUIN);   // autour des vestiges : de la pierre, pas du sable clair
    else c.copy(C_SAND).lerp(C_DEEP, _smooth(-25, -140, y)).lerp(C_DARK, _smooth(-140, -300, y));
    c.multiplyScalar(0.9 + 0.2 * (0.5 + 0.5 * Math.sin(x * 0.11) * Math.cos(z * 0.13)));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, _causticMat());
  scene.add(m); _objs.push(m);
}

// ── La surface ──────────────────────────────────────────────────────────────
// Vue de dessous seulement (on ne sort jamais de l'eau) : un plafond de lumière, nappe qui suit la caméra,
// ondulée aux coordonnées du monde (les vagues ne glissent pas avec elle). Masquée avant le récif : le noir.
const SURF = 1200, SURF_N = 60, SURF_STEP = SURF / SURF_N;
function _surface() {
  const geo = new THREE.PlaneGeometry(SURF, SURF, SURF_N, SURF_N).rotateX(-Math.PI / 2);
  _surf = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xBFF4F8, side: THREE.BackSide, transparent: true, opacity: 0.85 }));
  _surf.frustumCulled = false;
  scene.add(_surf); _objs.push(_surf);
}
const _waveH = (x, z, t) => 0.9 * Math.sin(x * 0.05 + t * 1.3) * Math.cos(z * 0.04 + t) + 0.5 * Math.sin((x + z) * 0.11 + t * 2.1);
function _updateSurface(t, dist) {
  _surf.visible = dist >= _D.reef && camera.position.y > -160;   // trop loin pour la voir
  if (!_surf.visible) return;
  // Calée sur la grille : les sommets restent aux mêmes points du monde quand la nappe suit.
  const cx = Math.round(camera.position.x / SURF_STEP) * SURF_STEP, cz = Math.round(camera.position.z / SURF_STEP) * SURF_STEP;
  _surf.position.set(cx, 0, cz);
  const p = _surf.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, _waveH(p.getX(i) + cx, p.getZ(i) + cz, t));
  p.needsUpdate = true;
}

// ── Les lanternes ───────────────────────────────────────────────────────────
// L'intro dans le noir : un essaim de méduses violettes, seule lumière avec la lampe de la sonde, qui s'allume
// sur les coups graves du morceau (liste `lanterns` des cues : le motif 3+3+2 de la 2e moitié de chaque mesure).
// Éparses autour du rail au début, elles se rangent en couloir de part et d'autre (m.5 → m.9) ; dans le couloir,
// chaque coup lance une onde qui file devant la sonde, de méduse en méduse, en alternant sur le motif : le rang
// de gauche (le 3), celui de droite (le 3¾), les deux (le 4½ et les levées). Entre deux éclairs, des géants :
// des méduses fantômes et une longue chaîne de perles (un siphonophore), sans brouillard, révélés par l'éclair.
// La nef les éteint au drop. Décor seulement : les cibles sont les petites méduses cyan de foes.js.
const LANT_N = 190, FLASH_T = 0.28, WAVE_V = 95, WAVE_LIFE = 2, WAVE_W = 7, WAVE_FADE = 1.1;
const C_MIG_FLASH = new THREE.Color(0x2A6FA0), C_ROSE = new THREE.Color(0x2A0E22), C_DOOR = new THREE.Color(0xBFF4FF);
const C_VIOLET = new THREE.Color(0x8844CC), C_HOT = new THREE.Color(0xD9B8FF), C_FLASH = new THREE.Color(0x2A1E62), C_FLASH_SKY = new THREE.Color(0x8A70E0);
const GHOSTS = [[4.5, -70, 14, 26], [8.5, 85, 6, 34], [12, -95, -4, 40], [15.5, 70, -30, 30]];   // mesure, latéral, hauteur, taille
let _lant = null, _ghosts = null, _chain = null, _ghostMat = null, _pearlMat = null;
const _lc = new THREE.Color();
function _lanternsBuild() {
  const hits = (CUES.lanterns ?? []).map(c => T(c.bar, c.beat)).sort((a, b) => a - b);
  if (!hits.length) return;
  const sides = (CUES.lanterns ?? []).map(c => ({ t: T(c.bar, c.beat), side: c.beat === 3 ? -1 : c.beat === 3.75 ? 1 : 0 })).sort((a, b) => a.t - b.t);
  const bellGeo = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.8, 1);
  const tentGeo = mergeGeometries([0, 1, 2, 3, 4, 5].map(k => { const a = k / 6 * Math.PI * 2;
    return new THREE.CylinderGeometry(0.03, 0.01, 3.2 + (k % 3) * 0.8, 3, 1, true).translate(Math.cos(a) * 0.55, -1.7 - (k % 3) * 0.4, Math.sin(a) * 0.55); }));
  const mat = op => new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending });
  const bells = new THREE.InstancedMesh(bellGeo, mat(0.9), LANT_N), tents = new THREE.InstancedMesh(tentGeo, mat(0.55), LANT_N);
  bells.frustumCulled = tents.frustumCulled = false;
  // Éparses (s : latéral, hauteur) → rangées (c), le long du tracé ; jamais dans l'axe de la caméra.
  const d0 = 30, d1 = oceanDistAtBar(17.4), jel = [];
  let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < LANT_N; i++) {
    let sx = (rnd() - 0.5) * 70; if (Math.abs(sx) < 8) sx = Math.sign(sx || 1) * (8 + rnd() * 4);
    jel.push({ d: d0 + (d1 - d0) * i / LANT_N, sx, sy: (rnd() - 0.5) * 34, cx: (i % 2 ? 1 : -1) * (9.5 + rnd() * 2),
      cy: 1 + rnd() * 2.5 + (i % 4 === 0 ? 4 : 0), s: 0.9 + rnd() * 0.7, ph: rnd() * 6.28 });
  }
  scene.add(bells, tents); _objs.push(bells, tents);
  _lant = { bells, tents, jel, hits, sides, kA: oceanDistAtBar(5), kB: oceanDistAtBar(9.2), tEnd: T(18), tReef: [T(17), T(17, 2)] };

  _ghostMat = new THREE.MeshBasicMaterial({ color: 0x6A4FB0, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const ghostGeo = mergeGeometries([bellGeo, tentGeo, ...Array.from({ length: 10 }, (_, k) =>
    new THREE.CylinderGeometry(0.012, 0.004, 9, 3, 1, true).translate(Math.cos(k * 0.63) * 0.7, -5.7, Math.sin(k * 0.63) * 0.7))]);
  _ghosts = GHOSTS.map(([bar, lat, h, sc]) => {
    const m = new THREE.Mesh(ghostGeo, _ghostMat);
    m.scale.setScalar(sc); m.userData = { d: oceanDistAtBar(bar), lat, h, ph: bar };
    scene.add(m); _objs.push(m); return m;
  });
  // Le siphonophore : au loin à droite, au-dessus du couloir.
  _pearlMat = _ghostMat.clone(); _pearlMat.color.set(0x4FB8D8);
  _chain = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6), _pearlMat, 70);
  const base = oceanDistAtBar(9.5) + 220;
  for (let i = 0; i < 70; i++) {
    const u = i / 69, { pos, right } = oceanPath.getAt(base + 120 * u + 50 * Math.sin(u * 3.3));
    _v.copy(pos).addScaledVector(right, 90 + 200 * u).setY(pos.y + 25 + 35 * Math.sin(u * 5));
    _chain.setMatrixAt(i, _m.compose(_v, _q.identity(), _s.setScalar(2.2 + 1.6 * Math.sin(u * 31) ** 2)));
  }
  _chain.frustumCulled = false;
  scene.add(_chain); _objs.push(_chain);
}
const _v = new THREE.Vector3();
function _updateLanterns(t, dist) {
  const L = _lant;
  if (!L) return;
  const on = t < L.tEnd;
  L.bells.visible = L.tents.visible = _chain.visible = on;
  for (const g of _ghosts) g.visible = on;
  _flash = 0;
  if (!on) return;
  // L'éclair : le dernier coup, qui retombe en FLASH_T s. Les ondes : celles des coups des WAVE_LIFE dernières s.
  const waves = [];
  for (const w of L.sides) {
    if (w.t > t) break;
    const age = t - w.t;
    if (age < 1) _flash = Math.max(_flash, Math.exp(-age / FLASH_T));
    if (age < WAVE_LIFE) waves.push({ front: _distAtT(w.t) + 6 + age * WAVE_V, age, side: w.side });
  }
  const reef = _smooth(L.tReef[0], L.tReef[1], t);
  _flash *= 1 - reef;
  for (let i = 0; i < LANT_N; i++) {
    const j = L.jel[i];
    if (Math.abs(j.d - dist) > 160) { L.bells.setMatrixAt(i, _m.makeScale(0, 0, 0)); L.tents.setMatrixAt(i, _m); continue; }
    const k = _smooth(L.kA, L.kB, j.d - 40);
    const { pos, right } = oceanPath.getAt(j.d);
    const lat = j.sx + (j.cx - j.sx) * k + Math.sin(t * 0.4 + j.ph) * 0.6, h = j.sy + (j.cy - j.sy) * k + Math.sin(t * 0.7 + j.ph) * 0.5;
    _v.copy(pos).addScaledVector(right, lat); _v.y += h;
    let wave = 0;
    for (const w of waves) if (!w.side || w.side === Math.sign(j.cx))
      wave = Math.max(wave, k * Math.exp(-Math.abs(j.d - w.front) / WAVE_W) * Math.exp(-w.age / WAVE_FADE));
    const pulse = Math.pow(1 - ((t * 135 / 60 + j.ph) % 1), 3);
    const sc = j.s * (1.5 - 0.3 * k) * (1 + wave * 0.4);   // elle gonfle quand l'onde passe : on la voit courir
    L.bells.setMatrixAt(i, _m.compose(_v, _q.identity(), _s.set(sc * (1 + pulse * 0.12), sc * (1 - pulse * 0.15), sc * (1 + pulse * 0.12))));
    L.tents.setMatrixAt(i, _m.compose(_v, _q, _s.set(sc, sc * (1 + pulse * 0.1), sc)));
    const lit = Math.min(1, 0.06 + _flash * (1 - 0.35 * k) + wave * 1.1);
    _lc.copy(C_VIOLET).lerp(C_HOT, Math.min(1, wave + _flash * 0.4)).multiplyScalar(lit * (1 - reef * 0.85));
    L.bells.setColorAt(i, _lc); L.tents.setColorAt(i, _lc.multiplyScalar(0.7));
  }
  for (const o of [L.bells, L.tents]) { o.instanceMatrix.needsUpdate = true; o.instanceColor.needsUpdate = true; }
  for (const g of _ghosts) {
    const { d, lat, h, ph } = g.userData, { pos, right } = oceanPath.getAt(d);
    g.position.copy(pos).addScaledVector(right, lat + Math.sin(t * 0.1 + ph) * 6); g.position.y += h + Math.sin(t * 0.15 + ph) * 3;
    g.rotation.z = Math.sin(t * 0.2 + ph) * 0.15;
  }
  _ghostMat.opacity = 0.015 + _flash * 0.3;
  _pearlMat.opacity = 0.01 + _flash * 0.26;
}

// ── L'épave ─────────────────────────────────────────────────────────────────
// Le chalutier du niveau (wreck.js), vieilli, couché sur un bloc de ruine à droite de la grande salle des
// vestiges, au-delà de son rang de fûts (la tête colossale est à gauche).
function _wreck() {
  const d = oceanDistAtBar(25.6), { pos, right, tan } = oceanPath.getAt(d);
  const g = new THREE.Group();
  const block = new THREE.Mesh(new THREE.BoxGeometry(24, 16, 30), new THREE.MeshLambertMaterial({ color: 0x3E6A5C, flatShading: true }));
  block.position.y = 8;
  const boat = makeFishingBoat({ aged: true }).g;
  boat.scale.setScalar(3.6);
  boat.position.set(1, 16 + 2, 0);
  boat.rotation.set(0.05, 0.25, 0.42);   // couché sur le flanc, l'étrave vers la route
  g.add(block, boat);
  g.position.set(pos.x + right.x * 38, _floor(d, pos.y) + 0.5, pos.z + right.z * 38);
  g.rotation.y = Math.atan2(tan.x, tan.z) + Math.PI + 0.35;
  scene.add(g); _objs.push(g);
}

export function initOceanRoute() {
  disposeOceanRoute();
  const pts = _route();
  oceanPath = buildPath(pts, false);
  // Le sol ne remonte qu'après l'explosion (m.89) : le rail remonte dès m.85, pendant le cœur, et la Méduse, sous la
  // sonde, s'enfonçait dans le sol qui le suivait.
  _D = { descent: oceanDistAtBar(13), reef: oceanDistAtBar(33), tombant: oceanDistAtBar(45), rise: oceanDistAtBar(89),
    ruinFloor: oceanPath.getAt(oceanDistAtBar(17)).pos.y - 5, trench: oceanPath.getAt(oceanDistAtBar(63)).pos.y - FOSSE_DEPTH };
  _ground(pts);
  _surface();
  _lanternsBuild();
  buildRuins(oceanPath, { d13: _D.descent, d17: oceanDistAtBar(17), d25: oceanDistAtBar(25), d29: oceanDistAtBar(29), d33: _D.reef,
    head: oceanDistAtBar(26.8), distAtT: _distAtT, pings: (CUES.sonar ?? []).map(c => T(c.bar, c.beat)).sort((a, b) => a - b),
    lit: [T(17), T(29)], full: [T(29), T(32, 3)], door: [T(28, 3), T(32, 3)], on: [T(12), T(34)], rush: T(29), rays: T(32), burst: T(33) });
  _wreck();
  buildReef(oceanPath, { d0: _D.reef, d1: _D.tombant, shoals: CUES.shoals, toT: T, on: [T(31), T(47)], stage: CUES.stage, spotsOff: [T(43), T(44, 3)] });
  buildMigration(oceanPath, { d0: _D.tombant, d1: oceanDistAtBar(63), groups: CUES.migration, toT: T, distAtT: _distAtT, on: [T(44, 3), T(63, 3)], fall: T(57) });
  buildFosse(oceanPath, { d0: oceanDistAtBar(61), d1: oceanDistAtBar(88), show: [oceanDistAtBar(57), oceanDistAtBar(92)],
    ground: (x, z, lat) => _groundY(x, z, _D.trench, lat) });
  // La lampe de la sonde : seule lumière dans le noir (la profondeur éteint celles du ciel).
  _lamp = new THREE.PointLight(0xCFF8FF, 0, 50, 1.2);
  scene.add(_lamp); _objs.push(_lamp);
}

export function paletteOceanRoute({ light }) {
  _light = light;
  _caustU.uCaust.value = 0.55 * _smooth(0.45, 1, light);
}

// Après le ciel du cycle (rail/index.js, applyRailAtmosphere) : la profondeur éteint le soleil et le ciel,
// et le disque du soleil n'existe plus sous l'eau (le brouillard ne cache pas les sprites au loin).
export function atmosphereOceanRoute({ light }) {
  const k = Math.min(1.2, Math.max(0, light));
  sun.intensity *= k; ambLight.intensity *= k; hemiLight.intensity *= k;
  if (camera.position.y < 0) sunSpriteMat.opacity = haloSpriteMat.opacity = 0;
  // L'éclair des lanternes : l'eau noire vire au violet et s'ouvre au loin, la sonde et la neige prennent le jour.
  // Le ciel suit le brouillard, sinon la ligne d'horizon revient le temps de l'éclair.
  if (_flash > 0) {
    scene.fog.color.lerp(C_FLASH, _flash * 0.85);
    scene.fog.far += _flash * 90;
    renderer.setClearColor(scene.fog.color);
    for (const u of ['botColor', 'midColor', 'topColor']) skyMat.uniforms[u].value.lerp(C_FLASH_SKY, _flash * 0.6);
    hemiLight.intensity += _flash * 0.9;
    ambLight.intensity += _flash * 0.3;
  }
  hemiLight.intensity += ruinsLight;   // les vestiges s'éclairent au fil du drop
  // Les projecteurs du récif éclatent sur les stabs : l'eau s'éclaircit un peu autour d'eux.
  if (reefFlash > 0.01) {
    scene.fog.color.lerp(C_DOOR, reefFlash * 0.18);
    scene.fog.far += reefFlash * 25;
    renderer.setClearColor(scene.fog.color);
    for (const u of ['botColor', 'midColor', 'topColor']) skyMat.uniforms[u].value.lerp(C_DOOR, reefFlash * 0.15);
    hemiLight.intensity += reefFlash * 0.35;
  }
  // La porte des vestiges a cédé : sa lumière inonde le récif, puis décroît.
  if (ruinsBurst > 0.01) {
    scene.fog.color.lerp(C_DOOR, ruinsBurst * 0.85);
    scene.fog.far += ruinsBurst * 120;
    renderer.setClearColor(scene.fog.color);
    for (const u of ['botColor', 'midColor', 'topColor']) skyMat.uniforms[u].value.lerp(C_DOOR, ruinsBurst * 0.7);
    hemiLight.intensity += ruinsBurst * 1.4;
  }
  // La migration : chaque bête abattue éclaire l'eau un instant.
  if (migrationFlash > 0) {
    scene.fog.color.lerp(C_MIG_FLASH, migrationFlash);
    scene.fog.far += migrationFlash * 60;
    renderer.setClearColor(scene.fog.color);
    for (const u of ['botColor', 'midColor', 'topColor']) skyMat.uniforms[u].value.lerp(C_MIG_FLASH, migrationFlash);
    hemiLight.intensity += migrationFlash * 1.2;
  }
  // La Méduse allumée teinte l'eau de rose et l'ouvre au loin ; son explosion l'éclaire.
  if (meduseGlow > 0 || meduseLit > 0) {
    scene.fog.color.lerp(C_ROSE, Math.min(1, meduseGlow));
    scene.fog.far += 60 * meduseLit;
    renderer.setClearColor(scene.fog.color);
    for (const u of ['botColor', 'midColor', 'topColor']) skyMat.uniforms[u].value.lerp(C_ROSE, Math.min(1, meduseGlow));
  }
}

// Retourne true si une bête de la migration est passée sur la sonde.
export function updateOceanRoute(dt, playerPos, beat, t = 0, dist = 0) {
  if (!_surf) return false;
  _caustU.uTime.value = t;
  _updateSurface(t, dist);
  _updateLanterns(t, dist);
  updateRuins(t, dist);
  updateReef(t, dist, beat);
  updateFosse(t, dist, meduseLit, meduseWave);
  _lamp.position.copy(playerPos).y += 1.5;
  _lamp.intensity = 60 * _smooth(0.45, 0.08, _light) * (1 + beat * 0.15) + _flash * 140;
  return updateMigration(dt, t, dist, playerPos);
}

export function disposeOceanRoute() {
  for (const o of _objs) {
    scene.remove(o);
    o.traverse?.(c => { if (c === o) return; c.geometry?.dispose(); c.material?.dispose(); });
    o.geometry?.dispose(); o.material?.dispose();
  }
  _objs.length = 0;
  disposeRuins();
  disposeReef();
  disposeMigration();
  disposeFosse();
  _surf = _lamp = _lant = _ghosts = _chain = _ghostMat = _pearlMat = null; _flash = 0; oceanPath = null; _D = null;
}
