// Le donjon (mission 2 du mode de tir, 24/10) : vu de haut, salle par salle. Une vague par
// salle, le dragon dans la dernière. On y est aspiré par la radio (cartridge.js) et on retourne
// sur la plage au bilan. Pas d'accès par portail.
//
// Direction validée sur la board du donjon (claude.ai/artifact/DYK8xFzPEa12Skj1LitNAd) :
// HD-2D — textures en pixel art générées (dalles, briques, bois, lave), filtrage au plus proche,
// et autour une lumière moderne peinte (flaques chaudes sous les torches, ombres de contact,
// brume, poussière), sans post-traitement. La pierre prend les teintes de la spirale violette ;
// la spirale elle-même est incrustée dans le sol de chaque salle et pulse sur le tempo.
//
// Une seule salle existe à la fois, centrée sur l'origine : quand on passe la porte est, l'écran
// fond au noir, la salle suivante remplace la précédente et la sonde entre par l'ouest. Murs,
// piliers, croix et couloirs bloquent le joueur, les ennemis (colliders) et les tirs ennemis
// (setBoltWalls). La lave brûle (un cœur) ; les piques sortent sur le temps.
import * as THREE from 'three';
import { scene, renderer, terrainMesh_ } from '../world.js';
import { sun, ambLight, hemiLight, sunDisc, sunHalo, clouds, skyMat, starsMat } from '../sky.js';
import { addBoxCollider, clearColliders } from '../collision.js';
import { getPlayer } from '../player.js';
import { audioManager } from '../audio/AudioManager.js';
import { cueManager } from '../audio/CueManager.js';
import { playTone, playNoise } from '../audio/sfx.js';
import { burst, setBoltWalls } from '../minigames/railshooter/shots.js';
import { startIslandShooter, isIslandShooterActive, takePendingMission, disposeIslandShooter } from '../minigames/islandShooter/index.js';
import { returnToRadio } from '../minigames/islandShooter/radio.js';
import { playCartridge } from '../minigames/islandShooter/cartridge.js';
import { G } from '../minigames/islandShooter/state.js';
import { MISSIONS } from '../minigames/islandShooter/missions.js';
import { ISLAND_SHOOTER as T } from '../dialogues.js';
import { LV } from '../levelIds.js';

const MISSION = 2;
const RW = 76, RD = 42, BW = 96, BD = 54;   // salle, salle du dragon
const WALL = 1.6, WH = 2.2, DOOR = 7;
const LAVA_Y = -0.75;                        // sous DEEP (index.js) : les ennemis ne s'y aventurent pas
const ROOM_TYPES = ['piliers', 'couloirs', 'croix', 'lave', 'piques'];

export const bound      = 50;
export const boundShape = 'square';
export const spawnPoint = { x: -RW / 2 + 4, z: 0 };
export const spawnFacing = 0;
export const atmosphere = { fogColor: 0x0B0716, fogNear: 60, fogFar: 150 };
export function swapTrees() {}

let _room = null, _rooms = [], _roomI = 0, _started = false, _doorsOpen = false, _t = 0;
let _fade = null, _moving = false, _tipSaid = false, _light = null, _origTerrainMat = null;
const _gates = [], _rocks = [];
const _v = new THREE.Vector3();

// ── HAUTEUR ──────────────────────────────────────────────────────────────────
export function heightFn(x, z) {
  for (const l of _room?.lava ?? []) if (Math.abs(x - l.x) < l.hw && Math.abs(z - l.z) < l.hd && !_onBridge(x, z)) return LAVA_Y;
  return 0;
}
const _onBridge = (x, z) => (_room?.bridges ?? []).some(b => Math.abs(x - b.x) < b.hw && Math.abs(z - b.z) < b.hd);

// ── TEXTURES EN PIXEL ART ────────────────────────────────────────────────────
// Palette validée : pierre dans les teintes de la spirale (fond #12042A, lueur #9429E6),
// lumière chaude réservée aux flammes et à la lave, mousse en accent.
const PAL = {
  floor: ['#24173D', '#201436', '#291B45'], floorHi: '#35244F', mortar: '#120A22', crack: '#180E2C',
  brick: ['#2F1F4A', '#2A1B43', '#362453'], brickHi: '#46316A', brickMortar: '#160D26',
  cap: ['#3E2A5E', '#46316A'], capHi: '#5A4282',
  moss: ['#3E5A48', '#4A6B54'], wood: ['#5A3A22', '#6E4A2C', '#3E2716'],
  metal: ['#6E7386', '#9096AC', '#474B5C'], lava: ['#C2361A', '#FF5A1F', '#FF8A2A', '#FFC24A'],
};
function rng(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function pixTex(w, h, draw, repeat = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const PPU = 8;   // pixels de texture par unité : ~2,4 pixels d'écran par pixel de texture, vu de haut
function floorTex(w, d, seed) {
  const r = rng(seed);
  return pixTex(w * PPU, d * PPU, (x, W, H) => {
    for (let ty = 0; ty < H; ty += 16) for (let tx = 0; tx < W; tx += 16) {
      x.fillStyle = PAL.floor[Math.floor(r() * 3)]; x.fillRect(tx, ty, 16, 16);
      x.fillStyle = PAL.mortar; x.fillRect(tx, ty, 16, 1); x.fillRect(tx, ty, 1, 16);
      x.fillStyle = PAL.floorHi; x.fillRect(tx + 1, ty + 1, 14, 1); x.fillRect(tx + 1, ty + 1, 1, 13);
      x.fillStyle = PAL.crack; x.fillRect(tx + 1, ty + 15, 15, 1); x.fillRect(tx + 15, ty + 1, 1, 15);
      if (r() < 0.22) { let cx = tx + 3 + Math.floor(r() * 9), cy = ty + 3 + Math.floor(r() * 9); for (let k = 0; k < 5; k++) { x.fillRect(cx, cy, 1, 1); cx += r() < 0.5 ? 1 : 0; cy += 1; } }
      if (r() < 0.35) { x.fillStyle = PAL.floorHi; x.fillRect(tx + 2 + Math.floor(r() * 12), ty + 2 + Math.floor(r() * 12), 1, 1); }
      const edge = Math.min(tx, ty, W - tx - 16, H - ty - 16) / 16;
      if (edge < 3 && r() < 0.45) { x.fillStyle = PAL.moss[Math.floor(r() * 2)]; const mx = tx + Math.floor(r() * 12), my = ty + Math.floor(r() * 12); for (let k = 0; k < 6; k++) x.fillRect(mx + Math.floor(r() * 4), my + Math.floor(r() * 4), 1, 1); }
    }
    // Ombre le long des murs (occlusion peinte).
    const band = 3 * PPU;
    for (const [gx0, gy0, gx1, gy1, rx, ry, rw, rh] of [[0, 0, 0, band, 0, 0, W, band], [0, H, 0, H - band, 0, H - band, W, band], [0, 0, band, 0, 0, 0, band, H], [W, 0, W - band, 0, W - band, 0, band, H]]) {
      const g = x.createLinearGradient(gx0, gy0, gx1, gy1); g.addColorStop(0, 'rgba(8,4,16,.6)'); g.addColorStop(1, 'rgba(8,4,16,0)');
      x.fillStyle = g; x.fillRect(rx, ry, rw, rh);
    }
  });
}
// Spirale à trois bras incrustée dans le dallage : même formule que le shader de la spirale
// (sin(r × 0,4 − 3a)), en coordonnées du monde, quantifiée sur deux tons. Calque additif séparé :
// sa lueur pulse sur le tempo.
function spiralTex(w, d) {
  return pixTex(w * PPU, d * PPU, (x, W, H) => {
    const img = x.createImageData(W, H), p = img.data, c1 = [148, 41, 230], c2 = [94, 28, 156];
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const u = px / PPU - w / 2, v = py / PPU - d / 2, r = Math.hypot(u, v);
      const sp = Math.sin(r * 0.4 - Math.atan2(v, u) * 3);
      const fade = Math.max(0, 1 - r / (Math.min(w, d) * 0.62));
      if (sp < 0.55 || fade <= 0) continue;
      const col = sp > 0.85 ? c1 : c2, i = (py * W + px) * 4;
      p[i] = col[0]; p[i + 1] = col[1]; p[i + 2] = col[2]; p[i + 3] = Math.round(255 * Math.min(1, fade * 1.6));
    }
    x.putImageData(img, 0, 0);
  });
}
let BRICK, CAP, WOOD, METAL, LAVA, GLYPH, FLAME, LIGHT, SHADOW, MIST;
function _buildTextures() {
  BRICK = pixTex(32, 16, (x) => {
    const r = rng(7);
    for (let row = 0; row < 4; row++) for (let col = -1; col < 5; col++) {
      const bx = col * 8 + (row & 1) * 4, by = row * 4;
      x.fillStyle = PAL.brick[Math.floor(r() * 3)]; x.fillRect(bx, by, 8, 4);
      x.fillStyle = PAL.brickHi; x.fillRect(bx + 1, by, 6, 1);
      x.fillStyle = PAL.brickMortar; x.fillRect(bx, by + 3, 8, 1); x.fillRect(bx + 7, by, 1, 4);
    }
  }, true);
  CAP = pixTex(16, 16, (x) => {
    const r = rng(11);
    for (let y = 0; y < 16; y += 8) for (let xx = 0; xx < 16; xx += 8) { x.fillStyle = PAL.cap[Math.floor(r() * 2)]; x.fillRect(xx, y, 8, 8); x.fillStyle = PAL.capHi; x.fillRect(xx, y, 8, 1); }
    x.fillStyle = PAL.moss[0]; for (let k = 0; k < 5; k++) x.fillRect(Math.floor(r() * 16), Math.floor(r() * 16), 1, 1);
  }, true);
  WOOD = pixTex(16, 16, (x) => { const r = rng(5); for (let k = 0; k < 4; k++) { x.fillStyle = PAL.wood[k % 2]; x.fillRect(0, k * 4, 16, 4); x.fillStyle = PAL.wood[2]; x.fillRect(0, k * 4 + 3, 16, 1); x.fillRect(Math.floor(r() * 16), k * 4 + 1, 1, 1); } }, true);
  METAL = pixTex(8, 8, (x) => { x.fillStyle = PAL.metal[0]; x.fillRect(0, 0, 8, 8); x.fillStyle = PAL.metal[1]; x.fillRect(0, 0, 8, 1); x.fillRect(0, 0, 1, 8); x.fillStyle = PAL.metal[2]; x.fillRect(0, 7, 8, 1); x.fillRect(7, 0, 1, 8); }, true);
  LAVA = pixTex(32, 32, (x) => {
    const r = rng(3); x.fillStyle = PAL.lava[1]; x.fillRect(0, 0, 32, 32);
    for (let k = 0; k < 40; k++) { x.fillStyle = PAL.lava[Math.floor(r() * 4)]; const s = 1 + Math.floor(r() * 4); x.fillRect(Math.floor(r() * 32), Math.floor(r() * 32), s, s); }
  }, true);
  GLYPH = pixTex(12, 12, (x) => {
    for (let py = 0; py < 12; py++) for (let px = 0; px < 12; px++) {
      const u = px - 5.5, v = py - 5.5, r = Math.hypot(u, v);
      if (r > 5.6 || r < 0.8) continue;
      const sp = Math.sin(r * 1.1 - Math.atan2(v, u) * 3);
      if (sp > 0.5) { x.fillStyle = sp > 0.85 ? '#C27BFF' : '#9429E6'; x.fillRect(px, py, 1, 1); }
    }
  });
  FLAME = pixTex(8, 12, (x) => {
    const rows = ['...44...', '..4334..', '..4334..', '.432234.', '.432234.', '43211234', '43211234', '43211234', '.432234.', '..4334..', '...33...', '........'];
    const col = { 1: '#FFF4C8', 2: '#FFC24A', 3: '#FF8A2A', 4: '#C2361A' };
    rows.forEach((row, yy) => [...row].forEach((ch, xx) => { if (col[ch]) { x.fillStyle = col[ch]; x.fillRect(xx, yy, 1, 1); } }));
  });
  const radial = stops => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([o, col]) => g.addColorStop(o, col));
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  LIGHT = radial([[0, 'rgba(255,190,110,1)'], [0.35, 'rgba(255,140,60,.45)'], [1, 'rgba(255,120,40,0)']]);
  SHADOW = radial([[0, 'rgba(0,0,0,.65)'], [0.6, 'rgba(0,0,0,.35)'], [1, 'rgba(0,0,0,0)']]);
  MIST = pixTex(128, 64, (x) => { const r = rng(21); for (let k = 0; k < 18; k++) { const cx = r() * 128, cy = r() * 64, rad = 10 + r() * 22; const gr = x.createRadialGradient(cx, cy, 0, cx, cy, rad); gr.addColorStop(0, 'rgba(170,140,230,.5)'); gr.addColorStop(1, 'rgba(170,140,230,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 64); } }, true);
  MIST.magFilter = MIST.minFilter = THREE.LinearFilter;
}
function _disposeTextures() {
  for (const t of [BRICK, CAP, WOOD, METAL, LAVA, GLYPH, FLAME, LIGHT, SHADOW, MIST]) t?.dispose();
  BRICK = CAP = WOOD = METAL = LAVA = GLYPH = FLAME = LIGHT = SHADOW = MIST = null;
}

// ── PIÈCES ───────────────────────────────────────────────────────────────────
const lam = (o = {}) => new THREE.MeshLambertMaterial({ color: 0xFFFFFF, ...o });
function texMat(base, rx, ry) { const t = base.clone(); t.needsUpdate = true; t.repeat.set(rx, ry); return lam({ map: t }); }
// Un bloc de pierre : briques sur les côtés, chaperon dessus ; boîte : [+x, -x, +y, -y, +z, -z].
function stoneBlock(sx, sz, h = WH) {
  const side = len => texMat(BRICK, len / 4, h / 2), top = texMat(CAP, sx / 2, sz / 2);
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), [side(sz), side(sz), top, top, side(sx), side(sx)]);
  m.position.y = h / 2; return m;
}
function decal(tex, size, additive = true, opacity = 1) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.03; m.renderOrder = 2; return m;
}
function flame(scale = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: FLAME, transparent: true, depthWrite: false })); s.scale.set(0.8 * scale, 1.2 * scale, 1);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: LIGHT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 })); glow.scale.setScalar(3 * scale);
  const g = new THREE.Group(); g.add(glow, s); return g;
}

// ── UNE SALLE ────────────────────────────────────────────────────────────────
// solids : murs et blocs (colliders, tirs ennemis) ; lava / bridges : rectangles ; gates : les quatre portes.
function buildRoom(type, seed) {
  const big = type === 'boss', w = big ? BW : RW, d = big ? BD : RD;
  const g = new THREE.Group(), ticks = [], solids = [], lava = [], bridges = [], spikes = [];
  const R = { type, w, d, g, ticks, solids, lava, bridges, spikes, gates: [], bars: [] };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lam({ map: floorTex(w, d, seed) }));
  floor.rotation.x = -Math.PI / 2; g.add(floor);
  const spiral = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: spiralTex(w, d), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, opacity: 0.4 }));
  spiral.rotation.x = -Math.PI / 2; spiral.position.y = 0.015; spiral.renderOrder = 1; g.add(spiral);
  R.spiral = spiral;
  const glyph = (x, z, y) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshBasicMaterial({ map: GLYPH, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.02, z); g.add(m);
  };
  const solid = (sx, sz, x, z, h = WH, withShadow = true) => {
    const b = stoneBlock(sx, sz, h); b.position.x = x; b.position.z = z; g.add(b);
    solids.push({ x, z, hw: sx / 2, hd: sz / 2, h });
    if (withShadow) { const s = decal(SHADOW, Math.max(sx, sz) * 1.5, false); s.position.set(x, 0.02, z); s.scale.set(sx / Math.max(sx, sz) + 0.3, sz / Math.max(sx, sz) + 0.3, 1); g.add(s); }
    if (sx < 5 && sz < 5) glyph(x, z, h);
  };
  // Murs bas et fins, ouverts au milieu de chaque côté.
  for (const s of [-1, 1]) for (const h of [-1, 1]) {
    const lenX = (w - DOOR) / 2 + WALL, lenZ = (d - DOOR) / 2;
    solid(lenX, WALL, h * (DOOR / 2 + lenX / 2), s * (d / 2 + WALL / 2), WH, false);
    solid(WALL, lenZ, s * (w / 2 + WALL / 2), h * (DOOR / 2 + lenZ / 2), WH, false);
  }
  for (let x = -w / 2 + 6; x <= w / 2 - 6; x += 9) if (Math.abs(x) > 6) for (const s of [-1, 1]) glyph(x, s * (d / 2 + WALL / 2), WH);
  for (let z = -d / 2 + 6; z <= d / 2 - 6; z += 9) if (Math.abs(z) > 6) for (const s of [-1, 1]) glyph(s * (w / 2 + WALL / 2), z, WH);
  // Grilles en bois des portes (fermées pendant le combat) et points d'entrée des ennemis.
  const woodMat = lam({ map: WOOD });
  for (const [x, z, rot, name] of [[0, -d / 2 - WALL / 2, 0, 'n'], [0, d / 2 + WALL / 2, 0, 's'], [-w / 2 - WALL / 2, 0, 1, 'w'], [w / 2 + WALL / 2, 0, 1, 'e']]) {
    const gate = new THREE.Group();
    for (let k = -3; k <= 3; k++) { const bar = new THREE.Mesh(new THREE.BoxGeometry(0.32, WH, 0.32), woodMat); bar.position.set(k * 1.05, WH / 2, 0); gate.add(bar); }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(DOOR, 0.3, 0.36), woodMat); lintel.position.y = WH - 0.2; gate.add(lintel);
    gate.position.set(x, 0, z); if (rot) gate.rotation.y = Math.PI / 2;
    g.add(gate);
    R.bars.push({ gate, name, x, z, rot, down: true, y: 0 });
    // Entrée des ennemis : juste à l'intérieur de la porte.
    const ix = x - Math.sign(x) * 3, iz = z - Math.sign(z) * 3;
    R.gates.push({ x: ix, z: iz, open: () => { burst(_v.set(ix, 1.2, iz), 0x9429E6, 30, 10); playNoise(500, { dur: 0.4, vol: 0.1, to: 1500, q: 0.8 }); } });
  }
  // Torches : flamme en pixel art, lueur, flaque de lumière chaude au sol (pas de PointLight).
  const torch = (x, z) => {
    const f = flame(); f.position.set(x, WH + 0.7, z);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.5, 0.35), lam({ color: 0x2A2530 })); base.position.set(x, WH + 0.1, z);
    const pool = decal(LIGHT, 13, true, 0.5); pool.position.set(x, 0.04, z > 0 ? z - 1.5 : z + 1.5);
    g.add(f, base, pool);
    ticks.push(t => { const k = 0.85 + 0.15 * Math.sin(t * 11 + x) * Math.sin(t * 7 + z); f.scale.set(1, k, 1); pool.material.opacity = 0.42 + 0.12 * k; });
  };
  for (const sx of [-1, 1]) { torch(sx * w * 0.3, -d / 2 - WALL / 2); torch(sx * w * 0.3, d / 2 + WALL / 2); }
  if (type === 'piliers') for (const sx of [-1, 1]) for (const sz of [-1, 1]) solid(3.4, 3.4, sx * 15, sz * 9, 3);
  if (type === 'croix') { solid(18, 2.4, 0, 0); solid(2.4, 14, 0, 0); }
  if (type === 'couloirs') { solid(42, 2, 0, -6.5); solid(42, 2, 0, 6.5); }
  if (type === 'lave' || type === 'boss') {
    const lt = LAVA.clone(); lt.needsUpdate = true;
    const lavaMat = new THREE.MeshBasicMaterial({ map: lt });
    const strips = type === 'lave' ? [[9, d, 0, 0]] : [[w, 4.5, 0, -d / 2 + 2.25], [w, 4.5, 0, d / 2 - 2.25]];
    for (const [sx, sz, x, z] of strips) {
      lt.repeat.set(sx / 4, sz / 4);
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.2, sz), lavaMat); m.position.set(x, -0.05, z); g.add(m);
      const glow = decal(LIGHT, 1, true, 0.5); glow.scale.set(sx + 6, sz + 6, 1); glow.position.set(x, 0.05, z); g.add(glow);
      lava.push({ x, z, hw: sx / 2, hd: sz / 2 });
    }
    if (type === 'lave') for (const z of [-11, 0, 11]) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(10, 0.4, 2.6), lam({ map: WOOD })); br.position.set(0, 0.15, z); g.add(br);
      bridges.push({ x: 0, z, hw: 5, hd: 1.3 });
    }
    ticks.push(t => lt.offset.set(t * 0.03, t * 0.05));
  }
  if (type === 'piques') {
    const metal = lam({ map: METAL });
    // Une plaque sur trois, en diagonales, et une clairière au centre : la grille pleine
    // (120 plaques, la moitié levées à chaque temps) était bien trop dure (25/10).
    for (let ix = 0; ix <= 14; ix++) for (let iz = 0; iz <= 7; iz++) {
      const x = -28 + ix * 4, z = -14 + iz * 4;
      if ((ix + iz) % 3 || (Math.abs(x) < 7 && Math.abs(z) < 5)) continue;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 1.7), lam({ color: 0x2B2D3A })); plate.position.set(x, 0.03, z); g.add(plate);
      const s = new THREE.Group();
      for (const a of [-0.32, 0.32]) for (const b of [-0.32, 0.32]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1, 4), metal); c.position.set(a, 0.5, b); s.add(c); }
      s.position.set(x, -1.05, z); g.add(s);
      spikes.push({ s, x, z, phase: ix & 3, up: false });
    }
  }
  if (type === 'boss') for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 34, z = sz * 15;
    solid(2.4, 2.4, x, z, 1.6);
    const f = flame(1.8); f.position.set(x, 2.8, z); g.add(f);
    const pool = decal(LIGHT, 18, true, 0.6); pool.position.set(x, 0.04, z); g.add(pool);
    ticks.push(t => f.scale.set(1, 0.85 + 0.2 * Math.abs(Math.sin(t * 9 + x)), 1));
  }
  // Brume au ras du sol et poussière dans la lumière.
  const mt = MIST.clone(); mt.needsUpdate = true;
  const mist = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: mt, transparent: true, opacity: 0.16, depthWrite: false }));
  mist.rotation.x = -Math.PI / 2; mist.position.y = 0.8; mist.renderOrder = 3; g.add(mist);
  const N = 140, pos = new Float32Array(N * 3), seeds = [];
  for (let i = 0; i < N; i++) seeds.push([Math.random() * w - w / 2, Math.random() * 4, Math.random() * d - d / 2, Math.random() * 6]);
  // Grains ronds et doux : carrés, ils devenaient de gros pavés beiges devant la caméra en première
  // personne (boucles inversées, 27/10).
  const dc = document.createElement('canvas'); dc.width = dc.height = 32;
  const dx = dc.getContext('2d'), grad = dx.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.4, 'rgba(255,255,255,.5)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  dx.fillStyle = grad; dx.fillRect(0, 0, 32, 32);
  const dust = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xFFD8A0, size: 0.16, map: new THREE.CanvasTexture(dc),
    transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
  dust.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.add(dust);
  ticks.push(t => {
    mt.offset.set(t * 0.006, t * 0.003);
    seeds.forEach(([x, y, z, p], i) => { pos[i * 3] = x + Math.sin(t * 0.3 + p) * 0.8; pos[i * 3 + 1] = (y + t * 0.25 + p) % 4.5; pos[i * 3 + 2] = z + Math.cos(t * 0.25 + p) * 0.8; });
    dust.geometry.attributes.position.needsUpdate = true;
  });
  scene.add(g);
  return R;
}
function disposeRoom(R) {
  R.g.traverse(o => { o.geometry?.dispose(); [].concat(o.material ?? []).forEach(m => { m.map?.dispose(); m.dispose(); }); });
  scene.remove(R.g);
}

// ── COLLISIONS ───────────────────────────────────────────────────────────────
// Portes fermées : la grille bloque aussi. Les blocs bas (piliers) servent de rochers au squelette.
function _rebuildColliders() {
  clearColliders();
  for (const s of _room.solids) addBoxCollider(s.x, s.z, s.hw, s.hd, s.h);
  for (const b of _room.bars) if (b.down) addBoxCollider(b.x, b.z, b.rot ? WALL / 2 : DOOR / 2, b.rot ? DOOR / 2 : WALL / 2, WH);
  _rocks.length = 0;
  for (const s of _room.solids) if (s.hw < 3 && s.hd < 3) _rocks.push({ x: s.x, z: s.z, r: Math.max(s.hw, s.hd) });
}
function _boltWall(x, y, z) {
  for (const s of _room?.solids ?? []) if (y < s.h && Math.abs(x - s.x) < s.hw && Math.abs(z - s.z) < s.hd) return true;
  return false;
}
function _setDoors(open) {
  _doorsOpen = open;
  // En combat toutes les portes sont fermées ; une fois la salle vidée, seule la porte est s'ouvre.
  for (const b of _room.bars) b.down = !(open && b.name === 'e');
  _rebuildColliders();
  playNoise(220, { dur: 0.5, vol: 0.14, to: 90, q: 1 });
  playTone(70, { dur: 0.4, vol: 0.18, type: 'square', to: 50, cutoff: 400 });
}

// ── ENCHAÎNEMENT DES SALLES ──────────────────────────────────────────────────
function _enterRoom(i) {
  if (_room) disposeRoom(_room);
  _roomI = i;
  _room = buildRoom(_rooms[i], 97 * (i + 1));
  _gates.length = 0; _gates.push(..._room.gates);
  for (const b of _room.bars) b.down = true;   // la grille retombe derrière la sonde
  _doorsOpen = false;
  _rebuildColliders();
}
// Huit salles de vagues (la première nue, puis chaque type au moins une fois) et la salle du dragon.
function _rollRooms() {
  const pool = [...ROOM_TYPES, ...[...ROOM_TYPES].sort(() => Math.random() - 0.5).slice(0, 2)].sort(() => Math.random() - 0.5);
  _rooms = ['nue', ...pool.slice(0, MISSIONS[MISSION].waves.length - 1), 'boss'];
}
// Boucle suivante (bilan du dragon) : nouvelles salles, et on repart de la première ; sans ça, on
// restait enfermé dans la salle du dragon vide (retour du 27/10).
function _newLoop() {
  _moving = true;
  _fade.style.opacity = '1';
  setTimeout(() => {
    _rollRooms();
    _enterRoom(0);
    getPlayer().position.set(-_room.w / 2 + 2.5, 0, 0);
    _fade.style.opacity = '0';
    _moving = false;
  }, 320);
}
// La porte est franchie : fondu au noir, salle suivante, on entre par l'ouest.
function _nextRoom() {
  if (_moving || _roomI >= _rooms.length - 1) return;
  _moving = true;
  _fade.style.opacity = '1';
  setTimeout(() => {
    _enterRoom(_roomI + 1);
    const p = getPlayer().position;
    p.set(-_room.w / 2 + 2.5, 0, 0);
    _fade.style.opacity = '0';
    _moving = false;
  }, 320);
}

// ── CYCLE DU NIVEAU ──────────────────────────────────────────────────────────
export function load() {
  _started = false; _t = 0; _tipSaid = false; _moving = false;
  _origTerrainMat = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });
  // Exclu du cycle jour/nuit (main.js) : lumière froide et violette, la chaleur vient des flammes.
  sun.color.setHex(0xD8C8FF); sun.intensity = 1.2; sun.position.set(-8, 40, 6);
  ambLight.color.setHex(0x6A4A80); ambLight.intensity = 0.9;
  hemiLight.color.setHex(0xA894D8); hemiLight.groundColor.setHex(0x150F22); hemiLight.intensity = 1.4;
  skyMat.uniforms.topColor.value.setHex(0x07050E);
  skyMat.uniforms.midColor.value.setHex(0x0B0716);
  skyMat.uniforms.botColor.value.setHex(0x120A22);
  starsMat.opacity = 0;
  sunDisc.visible = false; sunHalo.visible = false;
  clouds.forEach(c => { c.visible = false; });
  renderer.setClearColor(0x07050E, 1);
  _buildTextures();
  _rollRooms();
  _enterRoom(0);
  // La seule vraie lumière de la salle : froide, elle suit la sonde.
  _light = new THREE.PointLight(0xBFD8FF, 30, 18, 1.6);
  scene.add(_light);
  setBoltWalls(_boltWall);
  _fade = document.createElement('div');
  Object.assign(_fade.style, { position: 'fixed', inset: '0', background: '#07050E', opacity: '0', zIndex: '57', pointerEvents: 'none', transition: 'opacity .3s' });
  document.body.appendChild(_fade);
}

export function unload() {
  disposeIslandShooter(); // quitté sans passer par le bilan : le mode restait actif
  setBoltWalls(null);
  if (_room) disposeRoom(_room);
  _room = null; _rooms = []; _gates.length = 0; _rocks.length = 0;
  _disposeTextures();
  if (_light) { scene.remove(_light); _light.dispose(); _light = null; }
  _fade?.remove(); _fade = null;
  clearColliders();
  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }
  starsMat.opacity = 0.8;
  sunDisc.visible = true; sunHalo.visible = true;
  clouds.forEach(c => { c.visible = true; });
}

// main.js, chaque frame dans le donjon : la salle, ses pièges, les portes, et le lancement de la
// mission une fois le niveau chargé (la cartouche en a déposé l'ordre).
export function updateDungeon(dt) {
  _t += dt;
  if (!_room) return;
  const p = getPlayer().position;
  _room.ticks.forEach(f => f(_t));
  // Battement du morceau : la spirale pulse ; les piques sortent un temps sur quatre, par colonnes qui
  // balaient la salle, et pointent le temps d'avant (on voit lesquelles vont sortir).
  const beatLen = 60 / cueManager.getBPM(), at = audioManager.isPlaying() ? audioManager.getCurrentTime() : _t;
  const beats = (at - cueManager.getBeatOrigin()) / beatLen, pulse = Math.pow(1 - (beats - Math.floor(beats)), 3);
  _room.spiral.material.opacity = 0.3 + 0.4 * pulse;
  const beatN = Math.floor(beats);
  for (const s of _room.spikes) {
    const k = (beatN - s.phase) & 3;
    s.up = k === 0;
    s.s.position.y += ((s.up ? 0 : k === 3 ? -0.8 : -1.05) - s.s.position.y) * Math.min(1, dt * 18);
  }
  // Grilles qui montent et descendent.
  for (const b of _room.bars) { b.y += ((b.down ? 0 : -WH - 0.3) - b.y) * Math.min(1, dt * 8); b.gate.position.y = b.y; }
  if (_light) _light.position.set(p.x, p.y + 2.5, p.z);

  if (!_started) {
    _started = true;
    const mission = takePendingMission();
    if (mission != null) {
      startIslandShooter({ heightFn, waterY: -50, mission, away: true, bound, gates: _gates, rocks: _rocks,
        topDown: true, newLoop: _newLoop,
        // Une vague s'ouvre quand on est dans sa salle, un peu après la porte.
        canOpenWave: i => i === _roomI && !_moving && getPlayer().position.x > -_room.w / 2 + 3,
        floor: () => { if (_doorsOpen || _room.bars.some(b => !b.down)) _setDoors(false); },
        waveCleared: () => {
          if (_roomI >= _rooms.length - 1) return;
          _setDoors(true);
          if (!_tipSaid && T.missions[MISSION].roomTip) { _tipSaid = true; G.say(T.missions[MISSION].roomTip, 4); }
        },
        onClose: () => playCartridge(() => returnToRadio(), { back: true }) });
    } else if (!isIslandShooterActive()) {
      // Arrivé ici sans mission (sauvegarde, touches de debug) : retour sur l'île.
      window._loadLevel(LV.ISLAND);
    }
    return;
  }
  if (!isIslandShooterActive()) return;
  const onGround = p.y < 0.4;
  // La lave brûle (un cœur, avec l'invulnérabilité habituelle) ; les piques levées aussi.
  if (onGround && heightFn(p.x, p.z) === LAVA_Y) { G.hurt?.(); if (Math.random() < 0.3) burst(_v.set(p.x, 0.2, p.z), 0xFF6A2A, 6, 5); }
  if (onGround) for (const s of _room.spikes) if (s.up && Math.abs(p.x - s.x) < 0.9 && Math.abs(p.z - s.z) < 0.9) { G.hurt?.(); break; }
  // Porte est ouverte et franchie : salle suivante.
  if (_doorsOpen && !_moving && p.x > _room.w / 2 - 0.5 && Math.abs(p.z) < DOOR / 2) _nextRoom();
}
