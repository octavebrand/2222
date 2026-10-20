import * as THREE from 'three';
import { scene, rr, renderer } from '../world.js';
import { skyMesh, sun, ambLight, hemiLight, sunDisc, sunHalo } from '../sky.js';
import { upgrades, addDataFlat, getMultiplicateur, getTransmissionCount } from '../idle.js';
import { triggerMonologue } from '../monologue.js';
import { MONOLOGUES } from '../dialogues.js';
import { LV } from '../levelIds.js';

export function swapTrees() {}

export const atmosphere = {
  fogColor: 0x050200,
  fogNear:  8,
  fogFar:   28,
};

export function heightFn() { return 0; }

const _objects = [];
const _dummy   = new THREE.Object3D();
const RADIUS   = 24;
const WALL_R   = 22;
const CEILING  = 4.5;

// ── Mini-jeu ─────────────────────────────────────────────────────────────────
const MG_DURATION = 60;
// Même règle que les courses : gain = perf × taux de progression, jamais indexé sur la
// fortune, versé en data (la jauge plafonnée écrêtait tout). CAVE_PAR provisoire.
const CAVE_PAR       = 40;
const PERF_CAP       = 2.0;
const BASE_DATA_RATE = 3000;
const RATE_PER_TX    = 0.35;
const GEM_COUNT   = 9;

const GEM_TYPES = [
  { color: 0x88DDFF, emissive: 0x2266AA, pts: 4 },  // diamant
  { color: 0xFF2244, emissive: 0x990011, pts: 3 },   // rubis
  { color: 0x22DD55, emissive: 0x008822, pts: 2 },   // émeraude
  { color: 0x1155FF, emissive: 0x001188, pts: 1 },   // saphir
];

let _mgActive   = false;
let _mgExiting  = false;
let _mgTimeLeft = 0;
let _mgScore    = 0;   // points (diamant 4 … saphir 1) : base de la récompense
let _mgCount    = 0;   // gemmes ramassées : ce qu'on affiche
let _startTimer = 0, _exitTimer = 0;
const _mgGems   = [];

function _spawnGem() {
  const type = GEM_TYPES[Math.floor(Math.random() * GEM_TYPES.length)];
  const a = Math.random() * Math.PI * 2;
  const r = 3 + Math.random() * (WALL_R - 7);
  const mesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.46, 0),
    new THREE.MeshPhongMaterial({
      color: type.color, emissive: type.emissive, emissiveIntensity: 3.0,
      transparent: true, opacity: 0.95, flatShading: true, shininess: 260,
    }),
  );
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  mesh.position.set(x, 0.55, z);
  mesh.userData.phase = Math.random() * Math.PI * 2;
  mesh.userData.pts = type.pts;
  scene.add(mesh);
  _mgGems.push({ mesh, x, z });
}

function _clearGems() {
  for (const { mesh } of _mgGems) {
    mesh.geometry.dispose();
    mesh.material.dispose();
    scene.remove(mesh);
  }
  _mgGems.length = 0;
}

function _hudUpdate() {
  const t = document.getElementById('cave-timer');
  const s = document.getElementById('cave-score');
  if (t) t.textContent = Math.ceil(_mgTimeLeft) + 's';
  if (s) s.textContent = _mgCount + ' gemme' + (_mgCount !== 1 ? 's' : '');
}

function _startMinigame() {
  _mgActive   = true;
  _mgExiting  = false;
  _mgTimeLeft = MG_DURATION;
  _mgScore    = 0;
  _mgCount    = 0;
  _clearGems();
  for (let i = 0; i < GEM_COUNT; i++) _spawnGem();
  document.getElementById('cave-hud').style.display    = 'block';
  document.getElementById('cave-result').style.display = 'none';
  _hudUpdate();
}

function _endMinigame() {
  _mgActive  = false;
  _mgExiting = true;
  _clearGems();

  const perf   = Math.min(PERF_CAP, _mgScore / CAVE_PAR);
  const rate   = BASE_DATA_RATE * Math.pow(1.5, upgrades.dataRateLevel) * (1 + RATE_PER_TX * getTransmissionCount());
  const earned = Math.round(perf * rate * getMultiplicateur());
  addDataFlat(earned);
  triggerMonologue(MONOLOGUES.l8_cave_win(_mgCount), 'cave_win_1');

  const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  document.getElementById('cave-hud').style.display       = 'none';
  document.getElementById('cave-result-score').textContent   = `${_mgCount} gemme${_mgCount !== 1 ? 's' : ''} collectée${_mgCount !== 1 ? 's' : ''}`;
  document.getElementById('cave-result-candies').textContent = `+ ${fmt(earned)} DATA`;
  document.getElementById('cave-result').style.display    = 'block';

  _exitTimer = setTimeout(() => {
    document.getElementById('cave-result').style.display = 'none';
    window._loadLevel?.(LV.CITY);
  }, 3500);
}

// ── CAVERNE D'ALI BABA ────────────────────────────────────────────────────────
export function load() {
  sun.intensity       = 0;
  ambLight.intensity  = 0;
  hemiLight.intensity = 0;
  skyMesh.visible  = false;
  sunDisc.visible  = false;
  sunHalo.visible  = false;
  renderer.setClearColor(0x050200, 1);

  const rockMat = new THREE.MeshPhongMaterial({ color: 0x1A0E05, flatShading: true, shininess: 2 });

  // Sol circulaire
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(RADIUS + 3, 40),
    new THREE.MeshPhongMaterial({ color: 0x120A04, flatShading: true })
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor); _objects.push(floor);

  // Plafond bas
  const ceil = new THREE.Mesh(
    new THREE.CircleGeometry(RADIUS + 3, 40),
    new THREE.MeshPhongMaterial({ color: 0x0B0603 })
  );
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 6;
  scene.add(ceil); _objects.push(ceil);

  // Paroi circulaire
  const wallIM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), rockMat, 56);
  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * Math.PI * 2 + rr(-0.04, 0.04);
    const r = RADIUS + rr(-1.0, 1.5);
    const sx = rr(3.0, 5.0), sy = rr(5.0, 7.5), sz = rr(3.0, 4.5);
    _dummy.position.set(Math.cos(a) * r, sy * 0.5, Math.sin(a) * r);
    _dummy.rotation.set(rr(0, Math.PI), rr(0, Math.PI), 0);
    _dummy.scale.set(sx, sy, sz);
    _dummy.updateMatrix();
    wallIM.setMatrixAt(i, _dummy.matrix);
  }
  wallIM.instanceMatrix.needsUpdate = true;
  scene.add(wallIM); _objects.push(wallIM);

  // Diamants décoratifs éparpillés
  const gemMat = new THREE.MeshPhongMaterial({
    color: 0x88DDFF, emissive: 0x2266AA, emissiveIntensity: 0.8,
    flatShading: true, shininess: 200, transparent: true, opacity: 0.85,
  });
  const gemIM = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), gemMat, 50);
  for (let i = 0; i < 50; i++) {
    const a = rr(0, Math.PI * 2), r = rr(1, RADIUS - 2);
    const s = rr(0.07, 0.38);
    _dummy.position.set(Math.cos(a) * r, s, Math.sin(a) * r);
    _dummy.rotation.set(rr(0, Math.PI), rr(0, Math.PI), 0);
    _dummy.scale.setScalar(s);
    _dummy.updateMatrix();
    gemIM.setMatrixAt(i, _dummy.matrix);
  }
  gemIM.instanceMatrix.needsUpdate = true;
  scene.add(gemIM); _objects.push(gemIM);

  // ── Matériaux coffres ─────────────────────────────────────────────────────
  const woodMat  = new THREE.MeshPhongMaterial({ color: 0x3D1F08, flatShading: true, shininess: 6 });
  const metalMat = new THREE.MeshPhongMaterial({ color: 0x7A5C10, flatShading: true, shininess: 50 });
  const lockMat  = new THREE.MeshPhongMaterial({
    color: 0xFFCC22, emissive: 0xAA7700, emissiveIntensity: 1.2, flatShading: true, shininess: 90,
  });
  const innerMat = new THREE.MeshPhongMaterial({
    color: 0xFFCC44, emissive: 0xFF9900, emissiveIntensity: 1.6, flatShading: true,
  });
  const coinMat  = new THREE.MeshPhongMaterial({
    color: 0xFFDD44, emissive: 0xCC8800, emissiveIntensity: 1.2, flatShading: true, shininess: 120,
  });

  function makeChest(cx, cz, ry) {
    const W = 1.8, H = 0.75, D = 1.1, LH = 0.42;
    const grp = new THREE.Group();
    grp.position.set(cx, 0, cz);
    grp.rotation.y = ry;

    function add(geo, mat, x, y, z) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      grp.add(m);
    }

    add(new THREE.BoxGeometry(W, H, D), woodMat, 0, H / 2, 0);
    add(new THREE.BoxGeometry(W - 0.12, 0.04, D - 0.12), innerMat, 0, H + 0.02, 0);
    for (const py of [H * 0.25, H * 0.75]) {
      add(new THREE.BoxGeometry(W + 0.06, 0.09, D + 0.06), metalMat, 0, py, 0);
    }
    const lidGrp = new THREE.Group();
    lidGrp.position.set(0, H, -D / 2);
    lidGrp.rotation.x = -0.55;
    const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(W, LH, D), woodMat);
    lidMesh.position.set(0, LH / 2, D / 2);
    lidGrp.add(lidMesh);
    const lidBand = new THREE.Mesh(new THREE.BoxGeometry(W + 0.06, 0.09, D + 0.06), metalMat);
    lidBand.position.set(0, LH / 2, D / 2);
    lidGrp.add(lidBand);
    grp.add(lidGrp);
    add(new THREE.BoxGeometry(0.2, 0.2, 0.09), lockMat, 0, H * 0.55, D / 2 + 0.05);

    scene.add(grp); _objects.push(grp);
  }

  // 9 coffres en 3 clusters — 1 PointLight par cluster
  const CLUSTERS = [
    {
      light: { x:  8.5, z:  2.0 },
      chests: [
        { cx:  8.5, cz:  3.0, ry:  0.9 },
        { cx: 10.5, cz: -1.5, ry:  0.3 },
        { cx:  6.0, cz:  7.5, ry: -0.7 },
      ],
    },
    {
      light: { x: -8.0, z: -7.0 },
      chests: [
        { cx: -7.0,  cz: -7.0,  ry: -2.0 },
        { cx: -11.5, cz: -3.5,  ry:  2.4 },
        { cx: -5.0,  cz: -13.0, ry: -1.1 },
      ],
    },
    {
      light: { x:  1.0, z: -11.5 },
      chests: [
        { cx:  1.5, cz: -12.0, ry:  2.6 },
        { cx: -3.5, cz:  10.5, ry:  1.8 },
        { cx: 13.0, cz:   7.0, ry: -0.5 },
      ],
    },
  ];
  for (const { light, chests } of CLUSTERS) {
    for (const { cx, cz, ry } of chests) makeChest(cx, cz, ry);
    const pl = new THREE.PointLight(0xFFCC44, 7, 40);
    pl.position.set(light.x, 1.8, light.z);
    scene.add(pl); _objects.push(pl);
  }

  // Pièces d'or
  const coinIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 0.1, 7), coinMat, 80);
  for (let i = 0; i < 80; i++) {
    const a = rr(0, Math.PI * 2), r = rr(0.5, RADIUS - 4);
    const s = rr(0.10, 0.36);
    _dummy.position.set(Math.cos(a) * r, 0.05, Math.sin(a) * r);
    _dummy.rotation.set(rr(-0.25, 0.25), rr(0, Math.PI * 2), rr(-0.25, 0.25));
    _dummy.scale.setScalar(s);
    _dummy.updateMatrix();
    coinIM.setMatrixAt(i, _dummy.matrix);
  }
  coinIM.instanceMatrix.needsUpdate = true;
  scene.add(coinIM); _objects.push(coinIM);

  // Joyaux décoratifs : rubis, saphirs, émeraudes, améthystes
  const JEWELS = [
    { color: 0xFF2244, emissive: 0x990011, count: 18 },
    { color: 0x1155FF, emissive: 0x001188, count: 18 },
    { color: 0x22DD55, emissive: 0x008822, count: 18 },
    { color: 0xCC22FF, emissive: 0x660099, count: 18 },
  ];
  for (const { color, emissive, count } of JEWELS) {
    const mat = new THREE.MeshPhongMaterial({
      color, emissive, emissiveIntensity: 1.0,
      transparent: true, opacity: 0.88, flatShading: true, shininess: 220,
    });
    const im = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), mat, count);
    for (let i = 0; i < count; i++) {
      const a = rr(0, Math.PI * 2), r = rr(0.5, RADIUS - 3);
      const s = rr(0.09, 0.30);
      _dummy.position.set(Math.cos(a) * r, s * 0.6, Math.sin(a) * r);
      _dummy.rotation.set(rr(0, Math.PI), rr(0, Math.PI), 0);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      im.setMatrixAt(i, _dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    scene.add(im); _objects.push(im);
  }

  // Démarrage du mini-jeu après le fade-in
  _startTimer = setTimeout(_startMinigame, 900);
}

// ── PHYSIQUE + MINI-JEU ───────────────────────────────────────────────────────
export function animateCave8(player, setVelocityY, dt) {
  const px = player.position.x, pz = player.position.z;

  // Mur circulaire
  const distSq = px * px + pz * pz;
  if (distSq > WALL_R * WALL_R) {
    const dist = Math.sqrt(distSq);
    player.position.x = (px / dist) * WALL_R;
    player.position.z = (pz / dist) * WALL_R;
  }

  // Plafond
  if (player.position.y > CEILING) {
    player.position.y = CEILING;
    setVelocityY(0);
  }

  if (!_mgActive) return;

  // Chrono
  _mgTimeLeft -= dt;
  _hudUpdate();
  if (_mgTimeLeft <= 0) { _endMinigame(); return; }

  // Animation flottement + rotation
  const now = performance.now() * 0.001;
  for (const g of _mgGems) {
    g.mesh.rotation.y += dt * 2.2;
    g.mesh.position.y  = 0.55 + Math.sin(now * 1.8 + g.mesh.userData.phase) * 0.14;
  }

  // Collecte — proximité 1.0u
  for (let i = _mgGems.length - 1; i >= 0; i--) {
    const g = _mgGems[i];
    const dx = px - g.x, dz = pz - g.z;
    if (dx * dx + dz * dz < 1.0 * 1.0) {
      _mgScore += g.mesh.userData.pts;
      _mgCount++;
      g.mesh.geometry.dispose();
      g.mesh.material.dispose();
      scene.remove(g.mesh);
      _mgGems.splice(i, 1);
      _spawnGem();
    }
  }
}

export function unload() {
  // Quitté avant le départ ou pendant le bilan : le mini-jeu démarrait dans le niveau
  // suivant, ou le bilan renvoyait de force vers la ville.
  clearTimeout(_startTimer); clearTimeout(_exitTimer);
  _mgActive  = false;
  _mgExiting = false;
  _clearGems();
  document.getElementById('cave-hud').style.display    = 'none';
  document.getElementById('cave-result').style.display = 'none';

  skyMesh.visible  = true;
  sunDisc.visible  = true;
  sunHalo.visible  = true;
  renderer.setClearColor(0xFF9977, 1);

  for (const o of _objects) {
    if (o.isLight) { scene.remove(o); continue; }
    o.traverse(c => {
      if (c.geometry) c.geometry.dispose();
      if (c.material) [].concat(c.material).forEach(m => { m.map?.dispose(); m.dispose(); });
    });
    scene.remove(o);
  }
  _objects.length = 0;
}
