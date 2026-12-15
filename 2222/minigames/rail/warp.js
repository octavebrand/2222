// La vitesse lumière d'Espace (planche des décors du 18/11) : les étoiles s'étirent en traits autour de la caméra,
// un halo rose au point de fuite. Deux passages : le décollage (break de m.20-22, de plus en plus fort) et le retour vers le soleil (m.49-52), coupés net sur le drop.
// Les traits vivent dans le repère de la caméra, recyclés à l'arrière : rien ne dépend du tracé.
// Au bout de chaque passage, l'écran se remplit de lumière (les traits se fondent en un blanc plein), puis le blanc
// éclate sur le drop et s'efface sur le début de la section suivante (`fill`, voile plein écran).
import * as THREE from 'three';
import { scene, camera } from '../../world.js';
import { isLite } from '../../quality.js';

let N = 1200;   // mode léger : 600
const DEPTH = 400;
const PAL = [[1, 0.31, 0.72], [0.25, 0.9, 1], [1, 1, 1], [1, 0.78, 0.34]];

let _lines = null, _glow = null, _veil = null, _st = null, _pos = null;
const _dir = new THREE.Vector3();

export function initWarp() {
  disposeWarp();
  N = isLite() ? 600 : 1200;
  _pos = new Float32Array(N * 6);
  const col = new Float32Array(N * 6);
  _st = [];
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, r = 3 + Math.pow(Math.random(), 0.6) * 45;
    _st.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, z: -Math.random() * DEPTH });
    const c = PAL[i % 4];
    col.set([c[0], c[1], c[2], c[0] * 0.04, c[1] * 0.04, c[2] * 0.04], i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(_pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  _lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  _lines.frustumCulled = false; _lines.renderOrder = 6; _lines.visible = false;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const gx = c.getContext('2d'), gr = gx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  gx.fillStyle = gr; gx.fillRect(0, 0, 128, 128);
  _glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: 0xFF4FB8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  _glow.visible = false;
  // Le voile : un quad en coordonnées d'écran, blanc au centre, rose sur les bords, par-dessus tout.
  _veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, fog: false, uniforms: { uFill: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform float uFill; varying vec2 vP;
      void main(){ gl_FragColor = vec4(mix(vec3(1.0), vec3(1.0, 0.62, 0.88), smoothstep(0.15, 1.4, length(vP)) * (1.0 - uFill * 0.6)), uFill); }`,
  }));
  _veil.frustumCulled = false; _veil.renderOrder = 1000; _veil.visible = false;
  scene.add(_lines, _glow, _veil);
}

// k : 0 → 1, l'intensité du passage (longueur et vitesse des traits, halo) ; fill : 0 → 1, le voile blanc.
export function updateWarp(dt, k, fill = 0) {
  if (!_lines) return;
  _veil.visible = fill > 0.002; _veil.material.uniforms.uFill.value = fill;
  const on = k > 0.01;
  _lines.visible = _glow.visible = on;
  if (!on) return;
  const v = 25 + 1100 * k, len = 0.4 + k * 70;
  for (let i = 0; i < N; i++) {
    const s = _st[i];
    s.z += v * dt;
    if (s.z > 2) s.z -= DEPTH;
    _pos.set([s.x, s.y, s.z, s.x, s.y, s.z - len], i * 6);
  }
  _lines.geometry.attributes.position.needsUpdate = true;
  _lines.position.copy(camera.position); _lines.quaternion.copy(camera.quaternion);
  _lines.material.opacity = Math.min(1, k * 3);
  _glow.position.copy(camera.position).addScaledVector(camera.getWorldDirection(_dir), 300);
  _glow.scale.setScalar(60 + k * 280 + fill * 900);
  _glow.material.opacity = 0.25 + k * 0.6;
}

export function disposeWarp() {
  for (const o of [_lines, _glow, _veil]) { if (!o) continue; scene.remove(o); o.geometry?.dispose(); o.material.map?.dispose(); o.material.dispose(); }
  _lines = _glow = _veil = null; _st = null; _pos = null;
}
