// Le fond de la fosse, où se bat la Méduse (planche « Dans le noir » du 09/11, https://claude.ai/artifact/BFgUDmucmRXvnfXH47wgwM) :
// le décor du niveau Océan en exploration, pour que le boss s'y raccorde (retour de la planche) — ses filaments-cristaux
// (vegetation.js, scatterFilaments : pointes à cinq pans en touffes d'une couleur, qui luisent), ses algues (scatterSeaweed)
// et ses vestiges (levels/ocean.js : colonnes toujours cassées, en rangées parfois, arches à linteau, colonnes enfouies),
// à l'échelle du rail. Noir tant qu'elle ne l'éclaire pas : les cristaux luisent un peu plus quand elle est allumée, et
// son onde, sur le drop (meduse.js, meduseWave), allume en passant cristaux et pierres jusqu'au bout de la fosse.
import * as THREE from 'three';
import { scene } from '../../world.js';

const TAU = Math.PI * 2;
const FIL_PAL = [[0x00FFAA, 0x00FFAA], [0x44AAFF, 0x2288FF], [0xCC66FF, 0xAA44EE]];   // ceux de scatterFilaments
const WEED_COLS = [0x1A5A3A, 0x0F4A2A, 0x2A6A4A, 0x0A4030, 0x156040, 0x0D3528];          // ceux de scatterSeaweed
const STONE = [0xD8D0C0, 0xC8C0B0, 0xDDD5C5, 0xC5BDB0];                                  // ceux de levels/ocean.js
const CLUSTERS = 420, CRYSTALS = 1300, WEEDS = 2400, SHAFTS = 900, CHIPS = 300;
const WIDE = 210, CLEAR = 16;   // u de part et d'autre du rail ; les vestiges laissent le rail libre
const K_VEST = 4;               // échelle des vestiges

let _meshes = [], _crystalMats = [], _range = [0, 0];
const _weedU = { value: 0 };
const _waveU = { uWaveC: { value: new THREE.Vector3() }, uWaveR: { value: 0 }, uWaveK: { value: 0 } };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _o = new THREE.Vector3(), _c = new THREE.Color(), _e = new THREE.Euler();

// L'onde de la Méduse sur un matériau instancié : un front qui allume ce qu'il touche, une lueur qui reste derrière.
function _waveLit(mat, col) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, _waveU, { uWaveCol: { value: new THREE.Color(col) } });
    sh.vertexShader = 'uniform vec3 uWaveC;\nvarying float vWaveD;\n' + sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n  vWaveD = distance((instanceMatrix * vec4(transformed, 1.0)).xyz, uWaveC);');
    sh.fragmentShader = 'uniform float uWaveR, uWaveK;\nuniform vec3 uWaveCol;\nvarying float vWaveD;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float wf = vWaveD - uWaveR;
      totalEmissiveRadiance += uWaveCol * uWaveK * (2.5 * exp(-wf * wf / 900.0) + 0.5 * step(wf, 0.0));`);
  };
  return mat;
}

// at : { d0, d1 (distances du tracé à couvrir), show: [d, d] (fenêtre où le décor est dans la scène), ground(x, z, lateral) → y }.
export function buildFosse(path, at) {
  disposeFosse();
  _range = at.show;
  let seed = 9;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Un point du fond : à distance d du tracé, décalé de lat sur le côté.
  const spot = (d, lat, out) => {
    const { pos, right } = path.getAt(d);
    out.set(pos.x + right.x * lat, 0, pos.z + right.z * lat);
    out.y = at.ground(out.x, out.z, Math.abs(lat));
    return out;
  };
  const rd = () => at.d0 + rnd() * (at.d1 - at.d0), side = () => (rnd() < 0.5 ? -1 : 1);
  const add = im => { scene.add(im); _meshes.push(im); };

  // Les filaments-cristaux : une touffe d'une couleur, quelques géants.
  _crystalMats = FIL_PAL.map(([color, emissive]) => _waveLit(new THREE.MeshPhongMaterial({ color, emissive, emissiveIntensity: 0.7, flatShading: true }), emissive));
  const cGeo = new THREE.CylinderGeometry(0.014, 0.05, 1, 5);
  const crystals = _crystalMats.map(mat => new THREE.InstancedMesh(cGeo, mat, CRYSTALS)), counts = [0, 0, 0];
  for (let c = 0; c < CLUSTERS; c++) {
    const giant = rnd() < 0.08, d = rd(), lat = side() * (giant ? 30 + rnd() * 80 : 10 + rnd() * 100), mi = Math.floor(rnd() * 3), n = 5 + Math.floor(rnd() * 5);
    for (let f = 0; f < n && counts[mi] < CRYSTALS; f++) {
      const h = (rnd() < 0.25 ? 2.5 + rnd() * 3.5 : 0.3 + rnd() * 1.5) * (giant ? 9 : 4), spread = (0.8 + h * 0.04) * (giant ? 3 : 2);
      const w = (giant ? 9 : 5) * (0.6 + rnd() * 0.9);
      spot(d + (rnd() - 0.5) * spread * 2, lat + (rnd() - 0.5) * spread * 2, _p).y += h * 0.5 - 0.5;
      crystals[mi].setMatrixAt(counts[mi]++, _m.compose(_p, _q.setFromEuler(_e.set(rnd() * 0.4 - 0.2, rnd() * TAU, rnd() * 0.4 - 0.2)), _s.set(w, h, w)));
    }
  }
  crystals.forEach((im, i) => { im.count = counts[i]; add(im); });

  // Les algues : le balancement est fait dans le shader (une lame = une instance, aucune boucle par image).
  const wMat = new THREE.MeshPhongMaterial({ side: THREE.DoubleSide, flatShading: true });
  wMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = _weedU;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
      float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.21, hg = mvPosition.y - instanceMatrix[3].y;
      mvPosition.x += sin(uTime * (0.5 + fract(ph) * 0.7) + ph) * 0.22 * hg;
      mvPosition.z += cos(uTime * 0.4 + ph * 1.3) * 0.1 * hg;
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;`);
  };
  const weeds = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), wMat, WEEDS);
  for (let i = 0; i < WEEDS; i++) {
    const h = (0.5 + rnd() * 2.3) * 6, w = (0.1 + rnd() * 0.32) * 6;
    spot(rd(), (rnd() * 2 - 1) * WIDE, _p).y -= 0.5;
    weeds.setMatrixAt(i, _m.compose(_p, _q.setFromEuler(_e.set(0, rnd() * TAU, 0)), _s.set(w, h, 1)));
    weeds.setColorAt(i, _c.setHex(WEED_COLS[i % WEED_COLS.length]));
  }
  add(weeds);

  // Les vestiges, en pierre pâle : elle les teinte de rose en passant.
  const shafts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.88, 1, 1, 8), _waveLit(new THREE.MeshPhongMaterial({ flatShading: true }), 0xFF8FC8), SHAFTS);
  const chips  = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshPhongMaterial({ flatShading: true }), CHIPS);
  let ns = 0, nc = 0;
  const shaft = (p, dy, r, h, rx = 0, ry = 0, rz = 0) => {
    if (ns >= SHAFTS) return;
    shafts.setMatrixAt(ns, _m.compose(_o.set(p.x, p.y + dy, p.z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(r, h, r)));
    shafts.setColorAt(ns++, _c.setHex(STONE[Math.floor(rnd() * 4)]));
  };
  const chip = (p, r) => {
    if (nc >= CHIPS) return;
    chips.setMatrixAt(nc, _m.compose(p, _q.setFromEuler(_e.set(rnd() * 3, rnd() * 3, rnd() * 3)), _s.setScalar(r)));
    chips.setColorAt(nc++, _c.setHex(STONE[Math.floor(rnd() * 4)]));
  };
  const lat = () => side() * (CLEAR + rnd() * (WIDE - CLEAR));
  const q = new THREE.Vector3();
  const broken = (d, l) => {
    const h = (3 + rnd() * 6) * K_VEST, r = (0.22 + rnd() * 0.33) * K_VEST, real = h * (0.15 + rnd() * 0.5);
    spot(d, l, q); shaft(q, real / 2, r, real);
    if (rnd() < 0.6) chip(spot(d + (rnd() * 4 - 2) * r, l + (rnd() * 4 - 2) * r, _p).setY(_p.y + 0.5), (0.15 + rnd() * 0.25) * K_VEST);
    if (rnd() < 0.35) shaft(spot(d + (rnd() * 4 - 2) * K_VEST, l + (rnd() * 4 - 2) * K_VEST, _p), r * 0.7, r * 0.85, h * (0.3 + rnd() * 0.4), 0, rnd() * TAU, Math.PI / 2 + (rnd() - 0.5) * 0.3);
  };
  for (let i = 0; i < 90; i++) broken(rd(), lat());
  for (let c = 0; c < 10; c++) {   // en rangées
    const d0 = rd(), l0 = lat(), a = rnd() * Math.PI, n = 4 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) { const s = i * (1.5 + rnd() * 1.5) * K_VEST; broken(d0 + Math.cos(a) * s, l0 + Math.sin(a) * s); }
  }
  for (let i = 0; i < 16; i++) {   // arches
    const d = rd(), l = lat(), sp = (2.2 + rnd() * 1.8) * K_VEST, h = (5 + rnd() * 3) * K_VEST, r = (0.22 + rnd() * 0.2) * K_VEST, ry = rnd() * TAU;
    for (const o of [-sp / 2, sp / 2]) shaft(spot(d + Math.sin(ry) * o, l + Math.cos(ry) * o, _p), h / 2, r, h);
    spot(d, l, q); shaft(q, h, 0.15 * K_VEST, sp + 0.3 * K_VEST, 0, ry, Math.PI / 2);
    if (rnd() < 0.5) chip(q.setY(q.y + 1), (0.2 + rnd() * 0.3) * K_VEST);
  }
  for (let i = 0; i < 50; i++) {   // enfouies : seul le sommet brisé émerge
    const r = (0.25 + rnd() * 0.3) * K_VEST, vis = (0.3 + rnd() * 0.9) * K_VEST;
    spot(rd(), lat(), q); shaft(q, vis / 2, r, vis); shaft(q, vis + r * 0.15, r * 0.7, r * 0.4);
  }
  shafts.count = ns; chips.count = nc;
  add(shafts); add(chips);
}

// glow : 0 → 1, la Méduse allumée ; wave : son onde { c, r, k } (meduse.js, meduseWave).
export function updateFosse(t, dist, glow, wave) {
  const on = dist > _range[0] && dist < _range[1];
  for (const im of _meshes) im.visible = on;
  if (!on) return;
  _weedU.value = t;
  _waveU.uWaveC.value.copy(wave.c); _waveU.uWaveR.value = wave.r; _waveU.uWaveK.value = wave.k;
  _crystalMats.forEach((m, i) => { m.emissiveIntensity = 0.35 + 0.45 * glow + 0.12 * Math.sin(t * 1.3 + i * 2); });
}

export function disposeFosse() {
  for (const im of _meshes) { scene.remove(im); im.geometry.dispose(); im.material.dispose(); }
  _meshes = []; _crystalMats = [];
}
