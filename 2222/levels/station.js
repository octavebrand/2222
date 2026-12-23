// La station météo de la montagne (mission 7 du mode de tir, Pluie infinie, 30/10) : l'intérieur de la
// tour, étage par étage, comme le donjon salle par salle. On y entre par la porte au pied de la tour
// (mountains.js) et on ressort devant elle au bilan. Pas d'accès par portail.
//
// Un seul étage existe à la fois, rond, centré sur l'origine. Deux vagues par étage (missions.js :
// la vague i se joue à l'étage floor(i / 2), le Cœur au sommet) ; l'étage vidé, le monte-charge
// s'allume : on monte sur la plateforme, fondu au noir, étage suivant. Chaque étage a la couleur de
// l'élément qu'il présente (board de la station : chaufferie, chambre froide, humidificateurs,
// salle des bobines, sommet). Les techniciens entrent par quatre trappes de maintenance du mur.
// Glace au sol : hazards.js (surfaceAt), lue par la sonde (setSurfaceFn) et par les ennemis.
import * as THREE from 'three';
import { scene, camera, renderer, terrainMesh_ } from '../world.js';
import { sun, ambLight, hemiLight, sunDisc, sunHalo, clouds, skyMesh, starsMat } from '../sky.js';
import { addBoxCollider, clearColliders } from '../collision.js';
import { getPlayer, setSurfaceFn, snapCamera, setPlayerFrozen } from '../player.js';
import { playTone, playNoise } from '../audio/sfx.js';
import { burst, setBoltWalls } from '../minigames/railshooter/shots.js';
import { startIslandShooter, isIslandShooterActive, takePendingMission, disposeIslandShooter, getIslandShooterRecord } from '../minigames/islandShooter/index.js';
import { surfaceAt } from '../minigames/islandShooter/hazards.js';
import { G } from '../minigames/islandShooter/state.js';
import { ISLAND_SHOOTER as T } from '../dialogues.js';
import { returnToStation } from './mountains.js';
import { playReel } from '../cinematics/stationReel.js';
import { LV } from '../levelIds.js';

const MISSION = 7;
const R = 27, WALL_H = 7;
const LIFT = { x: 0, z: 19 }, LIFT_R = 2.6, LIFT_HOLD = 0.5;
// Chaque étage a son caractère (retour du 03/11 : « trop générique ») : sol, mur, lumière et ciel à
// l'élément qu'il présente. floor : teinte de base du sol ; acc : liserés ; sun/amb/hemi : lumière ;
// sky : ce qu'on voit au-dessus du mur (et autour, aux étages sans mur).
const FLOORS = [
  { id: 'chaufferie',      floor: '#1C0E09', acc: 0xFF6A2A, sun: 0xFFB27A, amb: 0x7A3A26, hemi: [0xFFA070, 0x2A0A04], sky: 0x1A0703 },
  { id: 'froide',          floor: '#102434', acc: 0x8FE3FF, sun: 0xD8F2FF, amb: 0x4A6C88, hemi: [0xCFEFFF, 0x0A1A28], sky: 0x081624 },
  { id: 'humidificateurs', floor: '#1E1A2A', acc: 0xC9C2E0, sun: 0xE6E0F4, amb: 0x6A6088, hemi: [0xE0D8FF, 0x2A2438], sky: 0x3A3450 },
  { id: 'bobines',         floor: '#0C0D08', acc: 0xFFE14A, sun: 0xFFF2C8, amb: 0x3A3A48, hemi: [0xB8C0FF, 0x101018], sky: 0x05060A },
  { id: 'sommet',          floor: '#262A36', acc: 0xFF4D7A, sun: 0xE2E6FF, amb: 0x4A4A78, hemi: [0xB8B8FF, 0x141428], sky: 0x1C1C48 },
];
const floorOf = wave => Math.min(FLOORS.length - 1, Math.floor(wave / 2));

export const bound      = R - 1.2;
export const boundShape = 'circle';
export const spawnPoint = { x: LIFT.x, z: LIFT.z };
export const spawnFacing = 0;
export const atmosphere = { fogColor: 0x0C1018, fogNear: 50, fogFar: 140 };
export function swapTrees() {}
export function heightFn() { return 0; }

let _floor = null, _floorI = 0, _started = false, _liftOn = false, _liftT = 0, _moving = false, _t = 0;
let _fade = null, _light = null, _origTerrainMat = null, _liftSaid = false;
const _gates = [];
const _v = new THREE.Vector3(), _d = new THREE.Object3D();

// ── TEXTURES ─────────────────────────────────────────────────────────────────
function _tex(w, h, draw, repeat = null) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const _hex = n => '#' + n.toString(16).padStart(6, '0');
// Tirages fixes (pas de Math.random) : un étage est le même à chaque montée.
const _rnd = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// Anneaux peints à la couleur de l'étage autour du centre (repères en vue de haut).
function _rings(x, W, F) {
  x.strokeStyle = _hex(F.acc); x.globalAlpha = 0.55; x.lineWidth = 10;
  x.beginPath(); x.arc(W / 2, W / 2, W * 0.2, 0, 6.3); x.stroke();
  x.setLineDash([28, 22]); x.lineWidth = 6; x.beginPath(); x.arc(W / 2, W / 2, W * 0.44, 0, 6.3); x.stroke();
  x.globalAlpha = 1; x.setLineDash([]);
}
// Chaufferie : caillebotis noir posé sur des braises. Deux calques : la couleur, et la lueur seule
// (emissiveMap), pour que les braises brillent quelle que soit la lumière.
function _grateTex(F, glow) {
  const rnd = _rnd(7);
  return _tex(1024, 1024, (x, W) => {
    x.fillStyle = glow ? '#000' : F.floor; x.fillRect(0, 0, W, W);
    // Braises éparses et sombres : le feu des techniciens (orange vif) doit rester lisible dessus.
    for (let k = 0; k < 14; k++) {
      const cx = rnd() * W, cy = rnd() * W, r = 50 + rnd() * 90, g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, glow ? 'rgba(255,120,50,.7)' : 'rgba(200,70,20,.5)'); g.addColorStop(0.5, 'rgba(150,35,8,.3)'); g.addColorStop(1, 'rgba(100,15,0,0)');
      x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    x.fillStyle = glow ? '#000' : '#2A2220';
    for (let i = 0; i < W; i += 32) { x.fillRect(i, 0, 20, W); x.fillRect(0, i, W, 20); }
    if (!glow) _rings(x, W, F);
  });
}
function _brickTex() {
  return _tex(512, 128, (x, W, H) => {
    x.fillStyle = '#1E0E0A'; x.fillRect(0, 0, W, H);
    for (let r = 0; r < 8; r++) for (let c = -1; c < 9; c++) {
      const v = 50 + ((r * 7 + c * 13) % 5) * 9;
      x.fillStyle = `rgb(${v + 40},${v * 0.45 | 0},${v * 0.3 | 0})`;
      x.fillRect(c * 64 + (r % 2) * 32 + 2, r * 16 + 2, 60, 12);
    }
    const g = x.createLinearGradient(0, H, 0, H * 0.4); g.addColorStop(0, 'rgba(255,90,30,.45)'); g.addColorStop(1, 'rgba(255,90,30,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
  }, [12, 1]);
}
// Chambre froide : glace sombre et polie (le givre des techniciens doit rester lisible dessus),
// fêlures claires, plaques de givre blanc.
function _iceFloorTex(F) {
  const rnd = _rnd(11);
  return _tex(1024, 1024, (x, W) => {
    const g = x.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
    g.addColorStop(0, '#16344A'); g.addColorStop(1, F.floor);
    x.fillStyle = g; x.fillRect(0, 0, W, W);
    for (let k = 0; k < 18; k++) {
      const cx = rnd() * W, cy = rnd() * W, r = 40 + rnd() * 90, f = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      f.addColorStop(0, 'rgba(220,245,255,.22)'); f.addColorStop(1, 'rgba(220,245,255,0)');
      x.fillStyle = f; x.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    x.strokeStyle = 'rgba(190,235,255,.35)'; x.lineWidth = 2;
    for (let k = 0; k < 40; k++) {
      let px = rnd() * W, py = rnd() * W, a = rnd() * 6.3;
      x.beginPath(); x.moveTo(px, py);
      for (let s = 0; s < 6; s++) { a += (rnd() - 0.5) * 1.2; px += Math.cos(a) * 30; py += Math.sin(a) * 30; x.lineTo(px, py); }
      x.stroke();
    }
    _rings(x, W, F);
  });
}
function _frostWallTex() {
  return _tex(512, 128, (x, W, H) => {
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#DDF3FF'); g.addColorStop(0.35, '#7FA6C0'); g.addColorStop(1, '#3E5A70');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 8; i++) { x.fillStyle = 'rgba(10,30,50,.35)'; x.fillRect(i * 64, 0, 3, H); }
    x.fillStyle = 'rgba(255,255,255,.6)';
    for (let i = 0; i < 40; i++) x.fillRect((i * 53) % W, 8 + (i * 29) % 40, 2, 2);
  }, [10, 1]);
}
// Humidificateurs : dalles sombres (la nappe de brouillard passe dessus).
function _mistFloorTex(F) {
  return _tex(1024, 1024, (x, W) => {
    x.fillStyle = F.floor; x.fillRect(0, 0, W, W);
    x.strokeStyle = 'rgba(200,190,240,.12)'; x.lineWidth = 3;
    for (let i = 0; i < W; i += 128) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, W); x.moveTo(0, i); x.lineTo(W, i); x.stroke(); }
    _rings(x, W, F);
  });
}
// Bouffées de brouillard, tuilables : la nappe au sol défile en deux calques.
function _cloudTex() {
  const rnd = _rnd(5);
  return _tex(512, 512, (x, W) => {
    for (let k = 0; k < 70; k++) {
      const cx = rnd() * W, cy = rnd() * W, r = 30 + rnd() * 70;
      for (const [ox, oy] of [[0, 0], [W, 0], [-W, 0], [0, W], [0, -W]]) {
        const g = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, r);
        g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g; x.fillRect(cx + ox - r, cy + oy - r, r * 2, r * 2);
      }
    }
  }, [3, 3]);
}
const _puffTex = () => _tex(128, 128, (x, W) => {
  const g = x.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, W, W);
});
// Bobines : circuit imprimé. Couleur (pistes cuivre sombre) et lueur (pistes seules) : elle pulse.
function _pcbTex(F, glow) {
  const rnd = _rnd(3);
  return _tex(1024, 1024, (x, W) => {
    x.fillStyle = glow ? '#000' : F.floor; x.fillRect(0, 0, W, W);
    const s = 32;
    x.strokeStyle = glow ? '#FFE14A' : '#4A3E14'; x.fillStyle = x.strokeStyle; x.lineWidth = glow ? 4 : 6; x.lineCap = 'round';
    for (let k = 0; k < 70; k++) {
      let px = Math.floor(rnd() * W / s) * s, py = Math.floor(rnd() * W / s) * s, d = Math.floor(rnd() * 8);
      x.beginPath(); x.moveTo(px, py);
      for (let n = 0; n < 6 + rnd() * 8; n++) {
        if (rnd() < 0.3) d = (d + (rnd() < 0.5 ? 1 : 7)) % 8;
        const a = d * Math.PI / 4;
        px += Math.round(Math.cos(a)) * s; py += Math.round(Math.sin(a)) * s; x.lineTo(px, py);
      }
      x.stroke();
      x.beginPath(); x.arc(px, py, glow ? 6 : 9, 0, 6.3); x.fill();
    }
    if (!glow) _rings(x, W, F);
  });
}
function _panelTex() {
  return _tex(512, 128, (x, W, H) => {
    x.fillStyle = '#14161C'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 8; i++) {
      x.fillStyle = '#1E222A'; x.fillRect(i * 64 + 3, 6, 58, H - 12);
      for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) {
        x.fillStyle = (i + r * 3 + c) % 7 === 0 ? '#FF4D4D' : (i + r + c) % 3 ? '#FFE14A' : '#3A3A30';
        x.fillRect(i * 64 + 10 + c * 12, 20 + r * 14, 6, 4);
      }
    }
  }, [10, 1]);
}
// Sommet : plaques en anneaux autour de la trappe du Cœur, bandes de danger.
function _summitTex(F) {
  return _tex(1024, 1024, (x, W) => {
    x.fillStyle = F.floor; x.fillRect(0, 0, W, W);
    for (let k = 1; k < 9; k++) {
      x.strokeStyle = k % 2 ? 'rgba(0,0,0,.4)' : 'rgba(255,255,255,.08)'; x.lineWidth = 6;
      x.beginPath(); x.arc(W / 2, W / 2, k * W / 18, 0, 6.3); x.stroke();
    }
    for (let k = 0; k < 32; k++) {
      const a = k / 32 * 6.283;
      x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 3;
      x.beginPath(); x.moveTo(W / 2 + Math.cos(a) * W * 0.11, W / 2 + Math.sin(a) * W * 0.11); x.lineTo(W / 2 + Math.cos(a) * W / 2, W / 2 + Math.sin(a) * W / 2); x.stroke();
    }
    for (let k = 0; k < 24; k++) {
      x.fillStyle = k % 2 ? '#F0BE2C' : '#16181E';
      x.beginPath(); x.arc(W / 2, W / 2, W * 0.105, k / 24 * 6.283, (k + 1) / 24 * 6.283); x.arc(W / 2, W / 2, W * 0.095, (k + 1) / 24 * 6.283, k / 24 * 6.283, true); x.fill();
    }
    _rings(x, W, F);
  });
}
// Plateforme du monte-charge : bandes jaunes et noires, chevrons vers le centre.
function _liftTex() {
  return _tex(256, 256, (x, W) => {
    x.fillStyle = '#2A2E38'; x.beginPath(); x.arc(W / 2, W / 2, W / 2, 0, 6.3); x.fill();
    for (let k = 0; k < 24; k++) {
      x.fillStyle = k % 2 ? '#F0BE2C' : '#1A1C22';
      x.beginPath(); x.moveTo(W / 2, W / 2); x.arc(W / 2, W / 2, W / 2, k / 24 * 6.283, (k + 1) / 24 * 6.283); x.fill();
    }
    x.fillStyle = '#323846'; x.beginPath(); x.arc(W / 2, W / 2, W * 0.4, 0, 6.3); x.fill();
    x.strokeStyle = '#F0BE2C'; x.lineWidth = 8;
    for (const dy of [-30, 0, 30]) { x.beginPath(); x.moveTo(W / 2 - 34, W / 2 + dy + 16); x.lineTo(W / 2, W / 2 + dy - 14); x.lineTo(W / 2 + 34, W / 2 + dy + 16); x.stroke(); }
  });
}

// ── UN ÉTAGE ─────────────────────────────────────────────────────────────────
// solids : blocs (colliders, tirs ennemis) ; ticks : animations (t, dt) ; lift : la plateforme et sa lueur.
function buildFloor(i) {
  const F = FLOORS[i], g = new THREE.Group(), solids = [], ticks = [];
  const lam = c => new THREE.MeshLambertMaterial({ color: c });
  const glow = (c, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, depthWrite: o >= 1 });
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  const solid = (x, z, hw, hd, h) => solids.push({ x, z, hw, hd, h });
  const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; g.add(m); return m; };
  const rnd = _rnd(31 + i);
  const disc = (mat, y = 0, r = R + 1) => { const m = add(new THREE.CircleGeometry(r, 64), mat, 0, y, 0); m.rotation.x = -Math.PI / 2; return m; };
  const wall = tex => add(new THREE.CylinderGeometry(R + 0.4, R + 0.4, WALL_H, 64, 1, true), new THREE.MeshLambertMaterial({ map: tex, side: THREE.BackSide }), 0, WALL_H / 2, 0);
  const pipes = c => { for (const [y, r] of [[1.1, 0.2], [1.6, 0.14], [4.6, 0.24]]) add(new THREE.TorusGeometry(R - 0.1, r, 6, 96), lam(c), 0, y, 0).rotation.x = Math.PI / 2; };
  const rim = () => add(new THREE.TorusGeometry(R - 0.05, 0.08, 6, 96), glow(F.acc), 0, WALL_H - 0.4, 0).rotation.x = Math.PI / 2;
  // Bouffées (brouillard, nuages) tournées vers la caméra, qui dérivent lentement autour du centre.
  const puffs = (n, col, opacity, place, spin) => {
    const P = Array.from({ length: n }, (_, k) => place(k));
    const m = inst(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: _puffTex(), color: col, transparent: true, opacity, depthWrite: false }), n);
    ticks.push(t => {
      for (let k = 0; k < n; k++) {
        const p = P[k], a = p.a + t * spin * (k % 2 ? 1 : 0.7);
        _d.position.set(Math.sin(a) * p.r, p.y + Math.sin(t * 0.5 + k) * 0.3, Math.cos(a) * p.r);
        _d.quaternion.copy(camera.quaternion); _d.scale.setScalar(p.s); _d.updateMatrix();
        m.setMatrixAt(k, _d.matrix);
      }
      m.instanceMatrix.needsUpdate = true;
    });
    return m;
  };
  // Particules qui montent (escarbilles) ou tombent (neige), recyclées dans la salle.
  const drift = (n, geo, col, rise, speed) => {
    const P = Array.from({ length: n }, () => ({ a: rnd() * 6.283, r: Math.sqrt(rnd()) * (R - 1), y: rnd() * WALL_H, v: speed * (0.6 + rnd() * 0.8), w: rnd() * 6 }));
    const m = inst(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthWrite: false, blending: rise ? THREE.AdditiveBlending : THREE.NormalBlending }), n);
    ticks.push((t, dt) => {
      for (let k = 0; k < n; k++) {
        const p = P[k];
        p.y += (rise ? 1 : -1) * p.v * dt;
        if (p.y > WALL_H + 1) p.y = 0; else if (p.y < 0) p.y = WALL_H + 1;
        _d.position.set(Math.sin(p.a) * p.r + Math.sin(t + p.w) * 0.4, p.y, Math.cos(p.a) * p.r + Math.cos(t * 0.8 + p.w) * 0.4);
        _d.rotation.set(t * 2 + p.w, t * 3, 0); _d.scale.setScalar(1); _d.updateMatrix();
        m.setMatrixAt(k, _d.matrix);
      }
      m.instanceMatrix.needsUpdate = true;
    });
  };

  // Décor de l'étage : de quoi se mettre à couvert, loin du monte-charge et du centre.
  const spots = n => Array.from({ length: n }, (_, k) => { const a = Math.PI + (k + 0.5) / n * Math.PI * 2; return [Math.sin(a) * 13, Math.cos(a) * 13]; })
    .filter(([x, z]) => Math.hypot(x - LIFT.x, z - LIFT.z) > 8);
  let hatchCol = 0x1A1E26;

  if (F.id === 'chaufferie') {
    // Caillebotis sur braises, mur de briques et gueules de four, escarbilles qui montent.
    const floorMat = new THREE.MeshLambertMaterial({ map: _grateTex(F, false), emissive: 0xFFFFFF, emissiveMap: _grateTex(F, true), emissiveIntensity: 0.35 });
    disc(floorMat);
    ticks.push(t => { floorMat.emissiveIntensity = 0.3 + 0.1 * Math.sin(t * 1.7) + 0.05 * Math.sin(t * 5.3); });
    wall(_brickTex()); pipes(0x6A3A2A); rim();
    const mouths = inst(new THREE.BoxGeometry(2.4, 1.4, 0.3), glow(0xFF7A2A), 8);
    for (let k = 0; k < 8; k++) {
      const a = (k + 0.5) / 8 * Math.PI * 2;
      _d.position.set(Math.sin(a) * (R + 0.1), 0.9, Math.cos(a) * (R + 0.1)); _d.rotation.set(0, a, 0); _d.scale.setScalar(1); _d.updateMatrix();
      mouths.setMatrixAt(k, _d.matrix);
    }
    ticks.push(t => { mouths.material.color.setHSL(0.06, 1, 0.5 + 0.12 * Math.sin(t * 6) * Math.sin(t * 2.3)); });
    drift(90, new THREE.BoxGeometry(0.09, 0.09, 0.09), 0xFF9A3A, true, 1.2);
    for (const [x, z] of spots(5)) {
      add(new THREE.CylinderGeometry(1.5, 1.6, 3.4, 18), lam(0x8A4A32), x, 1.7, z);
      for (const y of [0.6, 2.6]) add(new THREE.CylinderGeometry(1.62, 1.62, 0.22, 18), lam(0x3A2A24), x, y, z);
      add(new THREE.CylinderGeometry(0.22, 0.22, WALL_H - 3.4, 8), lam(0x5B6575), x, 3.4 + (WALL_H - 3.4) / 2, z);
      const fire = add(new THREE.CircleGeometry(0.55, 14), glow(0xFFB347), x, 1.4, z);
      fire.position.x += Math.sin(Math.atan2(-x, -z)) * 1.62; fire.position.z += Math.cos(Math.atan2(-x, -z)) * 1.62; fire.rotation.y = Math.atan2(-x, -z);
      const gauge = add(new THREE.CircleGeometry(0.28, 14), glow(0xF4E8D0), x, 2.9, z);
      gauge.position.x = fire.position.x; gauge.position.z = fire.position.z; gauge.rotation.y = fire.rotation.y;
      ticks.push(t => { fire.material.color.setHSL(0.07, 1, 0.5 + 0.15 * Math.sin(t * 9 + x)); });
      solid(x, z, 1.5, 1.5, 3.4);
    }
    hatchCol = 0x2A120A;
  }

  if (F.id === 'froide') {
    // Glace sombre, stalactites en haut du mur, congères au pied, caisses prises dans la glace, neige.
    disc(new THREE.MeshLambertMaterial({ map: _iceFloorTex(F) }));
    wall(_frostWallTex()); pipes(0x8FB0C8); rim();
    const N = 150, icicles = inst(new THREE.ConeGeometry(0.22, 1, 5).rotateX(Math.PI).translate(0, -0.5, 0), new THREE.MeshLambertMaterial({ color: 0xD8F4FF, emissive: 0x2A5A78 }), N);
    for (let k = 0; k < N; k++) {
      const a = k / N * Math.PI * 2 + rnd() * 0.02, h = 0.5 + rnd() * rnd() * 2.4;
      _d.position.set(Math.sin(a) * (R - 0.15), WALL_H, Math.cos(a) * (R - 0.15)); _d.rotation.set(0, 0, 0); _d.scale.set(1, h, 1); _d.updateMatrix();
      icicles.setMatrixAt(k, _d.matrix);
    }
    const D = 46, drifts = inst(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xEAF8FF }), D);
    for (let k = 0; k < D; k++) {
      const a = k / D * Math.PI * 2 + rnd() * 0.1;
      _d.position.set(Math.sin(a) * (R - 0.6), 0, Math.cos(a) * (R - 0.6)); _d.rotation.set(0, a, 0); _d.scale.set(1.6 + rnd() * 1.6, 0.5 + rnd() * 0.6, 1); _d.updateMatrix();
      drifts.setMatrixAt(k, _d.matrix);
    }
    drift(130, new THREE.OctahedronGeometry(0.07), 0xFFFFFF, false, 0.9);
    const iceMat = new THREE.MeshLambertMaterial({ color: 0x9FE6FF, emissive: 0x1A4A66, transparent: true, opacity: 0.55, depthWrite: false });
    for (const [x, z] of spots(6)) {
      const yaw = x * 0.3;
      add(new THREE.BoxGeometry(2.0, 1.7, 2.0), lam(0x6E5A44), x, 0.85, z).rotation.y = yaw;
      add(new THREE.BoxGeometry(2.8, 2.5, 2.8), iceMat, x, 1.25, z).rotation.y = yaw + 0.08;
      solid(x, z, 1.5, 1.5, 2.5);
    }
    hatchCol = 0x2A4A60;
  }

  if (F.id === 'humidificateurs') {
    // Pas de mur : un banc de brouillard épais tout autour, une nappe qui roule au sol. Les trappes
    // des techniciens se dressent seules dans la brume.
    disc(new THREE.MeshLambertMaterial({ map: _mistFloorTex(F) }), 0, R + 8);
    for (const [y, o, sp, rep] of [[0.25, 0.4, 0.012, 3], [0.7, 0.28, -0.018, 2]]) {
      const tex = _cloudTex(); tex.repeat.set(rep, rep);
      const layer = disc(new THREE.MeshBasicMaterial({ map: tex, color: 0xE6E0F4, transparent: true, opacity: o, depthWrite: false }), y, R + 6);
      layer.renderOrder = -1;   // sous les dangers au sol (transparents, dessinés après) : ils restent lisibles
      ticks.push(t => { tex.offset.set(t * sp, t * sp * 0.6); });
    }
    // Des bouffées petites et serrées : de grosses bouffées passaient devant la caméra de la vue de haut.
    puffs(170, 0xD8D2EC, 0.9, k => ({ a: k / 170 * Math.PI * 2 + rnd() * 0.1, r: R + 1.5 + rnd() * 7, y: rnd() * 7, s: 4 + rnd() * 3.5 }), 0.02);
    puffs(50, 0xE6E0F4, 0.6, k => ({ a: rnd() * 6.283, r: R - 0.5 + rnd() * 1.5, y: 0.4 + rnd() * 1.6, s: 2.5 + rnd() * 1.5 }), -0.03);
    for (const [x, z] of spots(4)) {
      add(new THREE.CylinderGeometry(1.8, 1.8, 4.4, 20), lam(0x8F88A8), x, 2.2, z);
      add(new THREE.SphereGeometry(1.8, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), lam(0x8F88A8), x, 4.4, z);
      for (const y of [1.2, 3.2]) add(new THREE.TorusGeometry(1.82, 0.1, 6, 28), glow(F.acc, 0.7), x, y, z).rotation.x = Math.PI / 2;
      const vent = add(new THREE.SphereGeometry(0.9, 12, 10), new THREE.MeshBasicMaterial({ color: 0xE6E2F2, transparent: true, opacity: 0.6, depthWrite: false }), x, 6.4, z);
      ticks.push(t => { const k = (t * 0.4 + x) % 1; vent.position.y = 6 + k * 3; vent.scale.setScalar(0.8 + k * 2.4); vent.material.opacity = 0.6 * (1 - k); });
      solid(x, z, 1.7, 1.7, 5);
    }
    hatchCol = 0x3A3450;
  }

  if (F.id === 'bobines') {
    // Circuit imprimé dont les pistes pulsent, arcs entre les bobines, mur de voyants.
    const floorMat = new THREE.MeshLambertMaterial({ map: _pcbTex(F, false), emissive: 0xFFFFFF, emissiveMap: _pcbTex(F, true), emissiveIntensity: 0.3 });
    disc(floorMat);
    ticks.push(t => { floorMat.emissiveIntensity = 0.15 + 0.5 * Math.max(0, Math.sin(t * 3)) ** 6; });
    const wallMat = wall(_panelTex()).material;
    wallMat.emissive = new THREE.Color(0xFFFFFF); wallMat.emissiveMap = wallMat.map; wallMat.emissiveIntensity = 0.35;
    pipes(0xB5562B); rim();
    const bars = inst(new THREE.CylinderGeometry(0.18, 0.18, WALL_H, 8), lam(0xC67A3A), 16);
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2;
      _d.position.set(Math.sin(a) * (R - 0.35), WALL_H / 2, Math.cos(a) * (R - 0.35)); _d.rotation.set(0, 0, 0); _d.scale.setScalar(1); _d.updateMatrix();
      bars.setMatrixAt(k, _d.matrix);
    }
    const tops = [];
    for (const [x, z] of spots(4)) {
      add(new THREE.CylinderGeometry(0.9, 1.1, 0.6, 16), lam(0x2C3340), x, 0.3, z);
      add(new THREE.CylinderGeometry(0.35, 0.35, 3.6, 12), lam(0x5B6575), x, 2.1, z);
      for (let k = 0; k < 6; k++) add(new THREE.TorusGeometry(0.55, 0.11, 6, 16), lam(k % 2 ? 0xC69A2A : 0xB5562B), x, 1 + k * 0.42, z).rotation.x = Math.PI / 2;
      add(new THREE.TorusGeometry(0.9, 0.28, 8, 24), lam(0x8E96A3), x, 4.0, z).rotation.x = Math.PI / 2;
      const top = add(new THREE.SphereGeometry(0.55, 16, 12), glow(0xFFE14A), x, 4.3, z);
      tops.push(top.position);
      solid(x, z, 1, 1, 4.5);
    }
    // Arcs d'une bobine à la suivante : une ligne brisée retirée au hasard, visible par à-coups.
    const SEG = 12;
    const arcs = tops.slice(1).map((b, k) => {
      const a = tops[k];
      const line = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 3), 3)),
        new THREE.LineBasicMaterial({ color: 0xFFF6B0 }));
      line.frustumCulled = false; g.add(line);
      return { a, b, line, next: 0 };
    });
    ticks.push(t => {
      for (const A of arcs) {
        A.line.visible = Math.sin(t * 4 + A.a.x) * Math.sin(t * 9.7 + A.b.z) > 0.2;
        if (!A.line.visible || t < A.next) continue;
        A.next = t + 0.06;
        const pos = A.line.geometry.attributes.position;
        for (let s = 0; s <= SEG; s++) {
          const u = s / SEG, j = s && s < SEG ? 0.6 : 0;
          pos.setXYZ(s, A.a.x + (A.b.x - A.a.x) * u + (Math.random() - 0.5) * j, 4.3 + Math.sin(u * Math.PI) * 1.5 + (Math.random() - 0.5) * j, A.a.z + (A.b.z - A.a.z) * u + (Math.random() - 0.5) * j);
        }
        pos.needsUpdate = true;
      }
    });
    hatchCol = 0x14161C;
  }

  if (F.id === 'sommet') {
    // À ciel ouvert : verrière et parapet, l'orage tout autour, des éclairs. Le Cœur (bosses.js) sort
    // du sol au centre ; sa trappe est déjà là.
    disc(new THREE.MeshLambertMaterial({ map: _summitTex(F) }));
    add(new THREE.CylinderGeometry(R + 0.4, R + 0.4, 1.1, 64, 1, true), new THREE.MeshLambertMaterial({ color: 0x3A4252, side: THREE.DoubleSide }), 0, 0.55, 0);
    add(new THREE.TorusGeometry(R + 0.4, 0.12, 6, 96), glow(F.acc), 0, 1.1, 0).rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(R + 0.4, R + 0.4, WALL_H * 1.6, 64, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x9AA8FF, transparent: true, opacity: 0.07, side: THREE.BackSide, depthWrite: false }), 0, WALL_H * 0.8, 0);
    const pillars = inst(new THREE.BoxGeometry(0.4, WALL_H * 1.6, 0.4), lam(0x56657A), 16);
    for (let k = 0; k < 16; k++) {
      const a = (k + 0.5) / 16 * Math.PI * 2;
      _d.position.set(Math.sin(a) * (R + 0.4), WALL_H * 0.8, Math.cos(a) * (R + 0.4)); _d.rotation.set(0, a, 0); _d.scale.setScalar(1); _d.updateMatrix();
      pillars.setMatrixAt(k, _d.matrix);
    }
    puffs(90, 0x7C80A6, 0.95, k => ({ a: rnd() * 6.283, r: R + 6 + rnd() * 16, y: -6 + rnd() * 14, s: 9 + rnd() * 8 }), 0.04);
    add(new THREE.RingGeometry(4.6, 5.2, 48), glow(F.acc, 0.6), 0, 0.03, 0).rotation.x = -Math.PI / 2;
    add(new THREE.CircleGeometry(4.6, 48), lam(0x161A22), 0, 0.02, 0).rotation.x = -Math.PI / 2;
    solid(0, 0, 3.9, 3.9, 9);
    for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + k * Math.PI / 2; solid(Math.sin(a) * 11, Math.cos(a) * 11, 0.6, 0.6, 7); }
    // L'orage : un éclair de temps en temps blanchit le ciel et la salle.
    const base = new THREE.Color(F.sky), white = new THREE.Color(0xE8ECFF), col = new THREE.Color();
    let flashAt = 3, flash = 0;
    ticks.push((t, dt) => {
      if (t > flashAt) { flash = 1; flashAt = t + 3 + Math.random() * 5; playNoise(160, { dur: 1.2, vol: 0.06, to: 60, q: 0.5 }); }
      flash = Math.max(0, flash - dt * 4);
      const f = flash * (0.6 + 0.4 * Math.sin(t * 60));
      renderer.setClearColor(col.copy(base).lerp(white, f * 0.6), 1);
      ambLight.intensity = 0.9 + f * 1.2;
    });
    hatchCol = 0x2C3340;
  }

  // Trappes de maintenance : entrée des techniciens, en diagonale (le monte-charge est au sud).
  const gates = [];
  for (const a of [Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4, -Math.PI / 4]) {
    const x = Math.sin(a) * (R - 0.1), z = Math.cos(a) * (R - 0.1);
    const hatch = add(new THREE.BoxGeometry(4, 3.4, 0.4), lam(hatchCol), x, 1.7, z); hatch.rotation.y = a;
    const frame = add(new THREE.BoxGeometry(4.6, 3.9, 0.3), glow(F.acc, 0.5), x * 1.003, 1.85, z * 1.003); frame.rotation.y = a;
    const ix = Math.sin(a) * (R - 3), iz = Math.cos(a) * (R - 3);
    gates.push({ x: ix, z: iz, open: () => {
      burst(_v.set(ix, 1.4, iz), F.acc, 26, 9);
      playNoise(420, { dur: 0.35, vol: 0.1, to: 1400, q: 0.8 });
      frame.material.opacity = 1; setTimeout(() => { frame.material.opacity = 0.5; }, 400);
    } });
  }
  // Monte-charge : la plateforme, et un anneau qui s'allume quand l'étage est vidé.
  const plate = add(new THREE.CylinderGeometry(LIFT_R, LIFT_R, 0.12, 40), new THREE.MeshLambertMaterial({ map: _liftTex() }), LIFT.x, 0.06, LIFT.z);
  plate.rotation.y = Math.PI;
  const ring = add(new THREE.RingGeometry(LIFT_R + 0.2, LIFT_R + 0.7, 48), new THREE.MeshBasicMaterial({ color: 0xF0BE2C, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }), LIFT.x, 0.08, LIFT.z);
  ring.rotation.x = -Math.PI / 2;
  const beam = add(new THREE.CylinderGeometry(LIFT_R, LIFT_R, WALL_H, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xF0BE2C, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), LIFT.x, WALL_H / 2, LIFT.z);
  scene.add(g);
  return { i, F, g, solids, ticks, gates, ring, beam };
}
function disposeFloor(S) {
  S.g.traverse(o => { o.geometry?.dispose(); [].concat(o.material ?? []).forEach(m => { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); }); });
  scene.remove(S.g);
}

function _boltWall(x, y, z) {
  if (Math.hypot(x, z) > R) return true;
  for (const s of _floor?.solids ?? []) if (y < s.h && Math.abs(x - s.x) < s.hw && Math.abs(z - s.z) < s.hd) return true;
  return false;
}

function _enterFloor(i) {
  if (_floor) disposeFloor(_floor);
  _floorI = i;
  _floor = buildFloor(i);
  _gates.length = 0; _gates.push(..._floor.gates);
  _liftOn = false; _liftT = 0;
  clearColliders();
  for (const s of _floor.solids) addBoxCollider(s.x, s.z, s.hw, s.hd, s.h);
  const F = _floor.F;
  sun.color.setHex(F.sun);
  if (_light) _light.color.setHex(F.sun);
  ambLight.color.setHex(F.amb); ambLight.intensity = 0.9;
  hemiLight.color.setHex(F.hemi[0]); hemiLight.groundColor.setHex(F.hemi[1]);
  renderer.setClearColor(F.sky, 1);
  scene.fog?.color.setHex(F.sky);
}

// Fondu au noir, l'étage change, la sonde arrive sur la plateforme du monte-charge. Chaque
// montée vers l'étage i projette la bobine d'archive i (cinematics/stationReel.js) sous le noir :
// _moving reste levé jusqu'au bout, la vague suivante ne s'ouvre pas pendant le clip.
function _goToFloor(i, sound = true) {
  _moving = true;
  _fade.style.opacity = '1';
  if (sound) { playTone(90, { dur: 1.0, vol: 0.18, type: 'sawtooth', to: 180, cutoff: 600 }); playNoise(300, { dur: 0.9, vol: 0.08, to: 900, q: 0.7 }); }
  setTimeout(() => {
    _enterFloor(i);
    getPlayer().position.set(LIFT.x, 0, LIFT.z);
    snapCamera(0);
    const done = () => { G.cinema = false; setPlayerFrozen(false); if (_fade) _fade.style.opacity = '0'; _moving = false; };
    if (sound && i > 0) {
      G.cinema = true; setPlayerFrozen(true);
      if (playReel(i - 1, done)) return;
    }
    done();
  }, 420);
}

// ── CYCLE DU NIVEAU ──────────────────────────────────────────────────────────
export function load() {
  _started = false; _t = 0; _moving = false; _liftSaid = false;
  _origTerrainMat = terrainMesh_.material;
  terrainMesh_.material = new THREE.MeshBasicMaterial({ visible: false });
  // Exclu du cycle jour/nuit (main.js) : chaque étage pose sa lumière et son ciel (_enterFloor).
  sun.intensity = 1.4; sun.position.set(-6, 40, 8);
  hemiLight.intensity = 1.2;
  starsMat.opacity = 0;
  // Sans cycle jour/nuit, la sphère du ciel resterait noire : le fond est la couleur de l'étage.
  skyMesh.visible = false;
  sunDisc.visible = false; sunHalo.visible = false;
  clouds.forEach(c => { c.visible = false; });
  // La seule vraie lumière : froide, elle suit la sonde (comme au donjon).
  _light = new THREE.PointLight(0xE2E6FF, 26, 18, 1.6);
  scene.add(_light);
  _enterFloor(0);
  setBoltWalls(_boltWall);
  setSurfaceFn(surfaceAt);
  _fade = document.createElement('div');
  Object.assign(_fade.style, { position: 'fixed', inset: '0', background: '#05070C', opacity: '0', zIndex: '57', pointerEvents: 'none', transition: 'opacity .4s' });
  document.body.appendChild(_fade);
}

export function unload() {
  disposeIslandShooter(); // quitté sans passer par le bilan : le mode restait actif
  setBoltWalls(null);
  setSurfaceFn(null);
  if (_floor) disposeFloor(_floor);
  _floor = null; _gates.length = 0;
  if (_light) { scene.remove(_light); _light.dispose(); _light = null; }
  _fade?.remove(); _fade = null;
  clearColliders();
  if (_origTerrainMat) { terrainMesh_.material = _origTerrainMat; _origTerrainMat = null; }
  starsMat.opacity = 0.8;
  skyMesh.visible = true;
  sunDisc.visible = true; sunHalo.visible = true;
  clouds.forEach(c => { c.visible = true; });
}

// main.js, chaque frame dans la station : l'étage, le monte-charge, et le lancement de la mission une
// fois le niveau chargé (la porte de la tour en a déposé l'ordre).
export function updateStation(dt) {
  _t += dt;
  if (!_floor) return;
  const p = getPlayer().position;
  _floor.ticks.forEach(f => f(_t, dt));
  if (_light) _light.position.set(p.x, p.y + 2.5, p.z);
  const pulse = 0.5 + 0.5 * Math.sin(_t * 5);
  _floor.ring.material.opacity = _liftOn ? 0.35 + 0.5 * pulse : 0;
  _floor.beam.material.opacity = _liftOn ? 0.06 + 0.06 * pulse : 0;

  if (!_started) {
    _started = true;
    const mission = takePendingMission();
    if (mission != null) {
      // Vue de haut pour toute la mission (16/12 ; elle alternait avec la première personne d'une vague à l'autre).
      startIslandShooter({ heightFn, waterY: -50, mission, away: true, bound: R - 1.5, gates: _gates, surface: surfaceAt, topDown: true,
        newLoop: () => _goToFloor(0, false),
        // Une vague s'ouvre quand on est à son étage.
        canOpenWave: i => floorOf(i) === _floorI && !_moving,
        floor: () => {},
        // Deux vagues franchies : l'étage est vidé, le monte-charge s'allume (sauf au sommet).
        waveCleared: n => {
          if (n % 2 || floorOf(n) === _floorI) return;
          _liftOn = true;
          playTone(440, { dur: 0.5, vol: 0.1, type: 'triangle', to: 880 });
          if (!_liftSaid && T.missions[MISSION].liftTip) { _liftSaid = true; G.say(T.missions[MISSION].liftTip, 4); }
        },
        // Première victoire : pas de bilan, on ressort pour la cinématique du soleil (mountains.js).
        storyWin: !getIslandShooterRecord(MISSION)?.won,
        onClose: () => returnToStation() });
    } else if (!isIslandShooterActive()) {
      // Arrivé ici sans mission (sauvegarde, touches de debug) : retour à la montagne.
      window._loadLevel(LV.MOUNTAINS);
    }
    return;
  }
  if (!isIslandShooterActive() || !_liftOn || _moving) return;
  // Monte-charge : rester un instant sur la plateforme allumée.
  if (Math.hypot(p.x - LIFT.x, p.z - LIFT.z) < LIFT_R && p.y < 0.5) {
    if ((_liftT += dt) >= LIFT_HOLD) { _liftOn = false; burst(_v.set(LIFT.x, 0.5, LIFT.z), 0xF0BE2C, 30, 10); _goToFloor(_floorI + 1); }
  } else _liftT = 0;
}
