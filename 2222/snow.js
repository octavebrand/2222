// Neige qui tombe autour du joueur (levels/glacier.js), sur le modèle de rain.js : un
// nuage de Points recentré en permanence sur le joueur, texture générée, aucun asset.
// Contrairement à la pluie, chaque flocon a sa vitesse de chute et se balance ; le vent
// les pousse de côté (blizzard). Le fog du niveau, lui, reste à la charge du niveau.
import * as THREE from 'three';
import { scene } from './world.js';
import { isLite } from './quality.js';

const COUNT  = 3200;
const RADIUS = 38;
const HEIGHT = 22;

let _points = null, _tex = null, _speed = null, _phase = null, _t = 0;
let _density = 1, _windX = 0, _windZ = 0, _fall = 2.5;

// Flocon : un disque flou, plus doux qu'un carré de PointsMaterial.
function _flakeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 15);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export function startSnow(p) {
  stopSnow();
  const pos = new Float32Array(COUNT * 3);
  _speed = new Float32Array(COUNT); _phase = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    pos[i * 3]     = p.x + (Math.random() - 0.5) * RADIUS * 2;
    pos[i * 3 + 1] = p.y - 2 + Math.random() * HEIGHT;
    pos[i * 3 + 2] = p.z + (Math.random() - 0.5) * RADIUS * 2;
    _speed[i] = 0.6 + Math.random() * 0.8;
    _phase[i] = Math.random() * 6.28;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  _tex = _flakeTexture();
  _points = new THREE.Points(geo, new THREE.PointsMaterial({ map: _tex, color: 0xFFFFFF, size: 0.32, transparent: true,
    opacity: 0.9, depthWrite: false }));
  _points.frustumCulled = false;
  scene.add(_points);
  setSnow({});
}

// density : part des flocons visibles (0-1) ; wind : u/s ; fall : vitesse de chute moyenne ; size : taille d'un flocon.
// Mode léger : 40 % des flocons.
function _visible() { return Math.round(COUNT * (isLite() ? 0.4 : 1) * Math.max(0, Math.min(1, _density))); }

export function setSnow({ density = 0.4, windX = 1.2, windZ = 0.4, fall = 2.5, size = 0.32 }) {
  _density = density; _windX = windX; _windZ = windZ; _fall = fall;
  if (!_points) return;
  _points.material.size = size;
  _points.geometry.setDrawRange(0, _visible());
}

export function updateSnow(dt, p) {
  if (!_points) return;
  _t += dt;
  const arr = _points.geometry.attributes.position.array;
  const n = _visible();
  for (let i = 0; i < n; i++) {
    const ix = i * 3, s = _speed[i];
    let x = arr[ix] + (_windX * s + Math.sin(_t * 1.3 + _phase[i]) * 0.7) * dt;
    let y = arr[ix + 1] - _fall * s * dt;
    let z = arr[ix + 2] + (_windZ * s + Math.cos(_t * 1.1 + _phase[i]) * 0.7) * dt;
    const dx = x - p.x, dz = z - p.z;
    if (y < p.y - 3) {
      x = p.x + (Math.random() - 0.5) * RADIUS * 2; z = p.z + (Math.random() - 0.5) * RADIUS * 2;
      y = p.y + HEIGHT * (0.6 + Math.random() * 0.4);
    } else if (Math.abs(dx) > RADIUS || Math.abs(dz) > RADIUS) {
      // Sorti par le côté (le vent) : il revient par le côté opposé, à la même hauteur,
      // sinon le blizzard laissait un trou au vent du joueur.
      if (Math.abs(dx) > RADIUS) x = p.x - Math.sign(dx) * (RADIUS - 0.5);
      if (Math.abs(dz) > RADIUS) z = p.z - Math.sign(dz) * (RADIUS - 0.5);
    }
    arr[ix] = x; arr[ix + 1] = y; arr[ix + 2] = z;
  }
  _points.geometry.attributes.position.needsUpdate = true;
}

export function stopSnow() {
  if (!_points) return;
  scene.remove(_points);
  _points.geometry.dispose(); _points.material.dispose(); _tex.dispose();
  _points = _tex = null;
}
