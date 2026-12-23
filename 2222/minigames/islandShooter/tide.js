// Rouleaux d'écume du mode de tir (16/12) : la marée de Marée haute (missions.js : tide) et le raz-de-marée
// de la méduse reine (bosses.js). Un front droit part de la mer vers le joueur et traverse la plage ; on le
// franchit en sautant. Le front est fait de segments instanciés posés sur le relief : un mesh droit
// traverserait les dunes. Il touche quand le joueur passe de l'autre côté du front les pieds au sol (et
// pas à la distance d'une bande, comme les ondes au sol : un front large se lit mal en épaisseur).
import * as THREE from 'three';
import { scene } from '../../world.js';
import { playNoise } from '../../audio/sfx.js';
import { G } from './state.js';

const SEG = 36, SEG_W = 3.2, MAX = 3;   // segments par front, largeur d'un segment, fronts à la fois
const SPEED = 9, BIG_SPEED = 11;        // u/s
const PAST = 24;                         // il s'éteint PAST u après avoir dépassé le joueur
const RISE = 4, FADE = 6;                // il sort de l'eau sur RISE u, s'aplatit sur les FADE derniers
const GROUNDED = 0.35;                   // au-dessus, le joueur saute par-dessus (même seuil que les ondes)
const HALF = SEG * SEG_W / 2;

let _mesh = null;
const _fronts = [];
const _d = new THREE.Object3D(), _c = new THREE.Color();

export function initTide() {
  if (_mesh) return;
  const geo = new THREE.CapsuleGeometry(0.55, SEG_W - 0.7, 4, 8).rotateZ(Math.PI / 2);
  _mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.88 }), SEG * MAX);
  _mesh.frustumCulled = false;
  _mesh.count = 0;
  scene.add(_mesh);
  for (let i = 0; i < MAX; i++) _fronts.push({ on: false });
}

// Depuis (x, z), vers le joueur. big : le raz-de-marée de la reine, plus haut et plus rapide.
export function spawnTide(x, z, p, big = false) {
  const f = _fronts.find(f => !f.on);
  if (!f) return;
  const dx = p.x - x, dz = p.z - z, l = Math.hypot(dx, dz) || 1;
  Object.assign(f, { on: true, ox: x, oz: z, dx: dx / l, dz: dz / l, f: 0, end: l + PAST, big, rel: l, hit: false });
  playNoise(300, { dur: big ? 3 : 2.2, vol: big ? 0.16 : 0.1, to: 1400, q: 0.6 });
}

export function updateTide(dt, p) {
  if (!_mesh) return;
  let n = 0;
  const grounded = p.y - G.H(p.x, p.z) < GROUNDED;
  for (const f of _fronts) {
    if (!f.on) continue;
    f.f += (f.big ? BIG_SPEED : SPEED) * dt;
    if (f.f > f.end) { f.on = false; continue; }
    // Côté du joueur par rapport au front : il touche au passage de devant à derrière.
    const px = p.x - f.ox, pz = p.z - f.oz;
    const rel = px * f.dx + pz * f.dz - f.f;
    const lat = px * f.dz - pz * f.dx;
    if (!f.hit && G.phase === 'play' && f.rel > 0 && rel <= 0 && Math.abs(lat) < HALF && grounded) { f.hit = true; G.hurt(); }
    f.rel = rel;
    const h = (f.big ? 1.5 : 1) * Math.min(1, f.f / RISE, (f.end - f.f) / FADE);
    const cx = f.ox + f.dx * f.f, cz = f.oz + f.dz * f.f;
    for (let k = 0; k < SEG; k++) {
      const o = (k - (SEG - 1) / 2) * SEG_W, u = Math.abs(o) / HALF;
      const x = cx + f.dz * o, z = cz - f.dx * o;
      const sy = h * (1 - u ** 4);   // les bouts s'effilent
      _d.position.set(x, Math.max(G.H(x, z), G.waterY) + 0.45 * sy, z);
      _d.rotation.set(0, Math.atan2(f.dx, f.dz), 0);
      _d.scale.set(1, Math.max(0.01, sy), Math.max(0.01, sy));
      _d.updateMatrix();
      _mesh.setMatrixAt(n, _d.matrix);
      _mesh.setColorAt(n, _c.setHex(f.big ? 0xFFC8E8 : 0xE8FFFB));
      n++;
    }
  }
  _mesh.count = n;
  _mesh.instanceMatrix.needsUpdate = true;
  if (_mesh.instanceColor) _mesh.instanceColor.needsUpdate = true;
}

export function clearTide() { for (const f of _fronts) f.on = false; if (_mesh) _mesh.count = 0; }

export function disposeTide() {
  if (!_mesh) return;
  scene.remove(_mesh);
  _mesh.geometry.dispose(); _mesh.material.dispose();
  _mesh = null; _fronts.length = 0;
}
