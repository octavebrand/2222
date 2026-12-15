// La station d'Espace (m.93-104, planche des décors v3 du 18/11) : après l'explosion du soleil, on file dans le noir
// vers la station de transit de l'exode. Un cuboctaèdre dont la coque est un écran : panneaux, arêtes néon et motifs
// calculés au pixel (Tunnels, Marée, Kaléidoscope, un par phrase), qui tourne sur l'axe du rail. Sept portes de lumière
// tournent avec elle : s'y aligner charge un peu la surcharge (rien si on les rate). On entre par la fente au bout de
// m.104 ; de l'autre côté, l'éclipse (spaceRoute.js).
// Repère du rail : le tracé est droit (spaceRoute.js), la station est posée dessus, la fente face à la sonde.
import * as THREE from 'three';
import { scene, camera } from '../../world.js';
import { chargeSuper } from '../railshooter/combat.js';
import { playTone } from '../../audio/sfx.js';
import { flashRailNear } from './hud.js';
import { makePlanet } from './orbits.js';

const SCALE = 50;            // demi-largeur de la coque
const CY = 3.4;              // la fente, à hauteur du milieu de la sonde
const SPIN = 0.35;           // rad/s
const GATE_W = 16, GATE_H = 6, GATE_TH = 0.5, GATE_SUPER = 0.05;

let _group = null, _hull = null, _slot = null, _gates = [], _planet = null, _flashEl = null;
let _gateD = [], _gateDone = [], _D = null, _swayX = null, _t93 = 0, _flash = 0, _sync = true;
const HU = { uT: { value: 0 }, uMode: { value: 0 }, uBeat: { value: 0 } };
const SUN_U = { value: new THREE.Vector3() };   // la lumière de la planète du fond, en haut à droite
const _ease = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };

function _hullGeo() {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), faces = [];
  for (const ax of [0, 1, 2]) for (const s of [-1, 1]) {
    const qd = []; for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const v = [0, 0, 0]; v[ax] = s; v[(ax + 1) % 3] = a; v[(ax + 2) % 3] = b; qd.push(V(...v)); }
    faces.push({ v: qd, sq: true });
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) faces.push({ v: [V(sx, sy, 0), V(sx, 0, sz), V(0, sy, sz)], sq: false });
  const P = [], UVA = [], K = [], RD = [], SQ = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  faces.forEach((f, fi) => {
    const ctr = f.v.reduce((a, b) => a.clone().add(b)).divideScalar(f.v.length);
    const nrm = new THREE.Vector3().crossVectors(f.v[1].clone().sub(f.v[0]), f.v[2].clone().sub(f.v[0]));
    const order = f.v.map((_, i) => i); if (nrm.dot(ctr) < 0) order.reverse();
    const rid = (fi * 0.618034) % 1;
    for (const tri of f.sq ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 2]]) tri.forEach((k, j) => {
      const p = f.v[order[k]]; P.push(p.x, p.y, p.z);
      if (f.sq) UVA.push(SQ[k][0], SQ[k][1], 0); else UVA.push(j === 0 ? 1 : 0, j === 1 ? 1 : 0, j === 2 ? 1 : 0);
      K.push(f.sq ? 0 : 1); RD.push(rid);
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aUV', new THREE.Float32BufferAttribute(UVA, 3));
  g.setAttribute('aK', new THREE.Float32BufferAttribute(K, 1)); g.setAttribute('aR', new THREE.Float32BufferAttribute(RD, 1));
  g.computeVertexNormals();
  return g;
}

// Pas de conversion de sortie : les couleurs de la planche, en sRGB, telles quelles.
const HULL_FRAG = `uniform float uT, uMode, uBeat; varying vec3 vUV; varying float vK; varying float vR; varying vec3 vN; varying vec3 vW; varying vec3 vO;
      // Les quatre couleurs de la pub, parcourues en boucle.
      vec3 P4(float x){ x = mod(x, 4.); vec3 a = vec3(1., .31, .72), b = vec3(.25, .9, 1.), c = vec3(1., .78, .34), d = vec3(.5, .32, 1.);
        return x < 1. ? mix(a, b, smoothstep(0., 1., x)) : x < 2. ? mix(b, c, smoothstep(1., 2., x)) : x < 3. ? mix(c, d, smoothstep(2., 3., x)) : mix(d, a, smoothstep(3., 4., x)); }
      // Bandes alternées à bord net, qui se fondent en gris moyen quand elles deviennent plus fines qu'un pixel.
      float bands(float x){ float s = sin(x * 6.2832), w = fwidth(s); return mix(smoothstep(-w, w, s), .5, smoothstep(.25, .6, fwidth(x))); }
      void main(){
        float ed = vK < .5 ? 1. - max(abs(vUV.x), abs(vUV.y)) : min(min(vUV.x, vUV.y), vUV.z) * 3.;
        float w = fwidth(ed);
        vec3 N = normalize(vN), L = normalize(vec3(.8, .45, -.6)), Vd = normalize(cameraPosition - vW);
        float dif = max(dot(N, L), 0.) * .35 + .7;
        // Coordonnées propres à la face : carré (x, y) ou triangle équilatéral, centrées.
        vec2 q = vK < .5 ? vUV.xy : vUV.x * vec2(0., 1.) + vUV.y * vec2(-.866, -.5) + vUV.z * vec2(.866, -.5);
        float d = clamp(1. - ed, .002, 1.), ang = atan(q.y, q.x);
        float hue = uT * .35 + vR * 4.;
        vec3 col;
        if (uMode < .5) {
          // Tunnels : un zoom sans fin dans chaque face carrée, une spirale dans chaque triangle.
          float x = -log(d) * 2.4 + uT * 1.2 + (vK < .5 ? 0. : ang / 6.2832 * 3.);
          float b = bands(x);
          col = mix(P4(hue + 2.) * .35, P4(hue - log(d) * .25), b);
          col = mix(col, vec3(1.), (1. - smoothstep(0., .09, d)) * .8);
        } else if (uMode < 1.5) {
          // Marée : des rayures qui coulent sur toute la coque, d'une face à l'autre, en ondulant.
          vec3 o = vO;
          float x = o.y * 3.2 + sin(o.x * 3. + uT * 1.1) * .45 + sin(o.z * 2.6 - uT * 1.4) * .45 - uT * .7;
          float y = length(o.xz - vec2(sin(uT * .3), cos(uT * .3)) * .6) * 4. - uT * .5;
          float b = bands(x), b2 = bands(y);
          col = mix(P4(o.x + o.z + uT * .3), mix(vec3(.1, .03, .2), P4(o.x + o.z + uT * .3 + 2.), .3), b);
          col = mix(col, col.gbr, b2 * .35);
        } else {
          // Kaléidoscope : un plasma replié en symétrie dans chaque face, cerné de lignes de niveau.
          float n = vK < .5 ? 4. : 3.;
          float sa = 3.14159 / n, fa = abs(mod(ang + uT * .25, 2. * sa) - sa);
          vec2 k = vec2(cos(fa), sin(fa)) * length(q);
          float pl = sin(k.x * 7. + uT) + sin(k.y * 9. - uT * 1.3) + sin((k.x + k.y) * 6. + uT * .7) + sin(length(k) * 11. - uT * 2.);
          col = P4(pl * .55 + hue);
          float iso = pl * 2.2, iw = fwidth(iso);
          col *= .45 + .55 * smoothstep(0., iw * 1.5, abs(fract(iso) - .5) * 2. - .12);
        }
        col *= dif * (1. + uBeat * .35);
        float inset = 1. - smoothstep(0., w * 1.5, abs(ed - .1) - .006);
        col = mix(col, vec3(.04, .02, .08), inset * .85);
        float edge = 1. - smoothstep(.03, .03 + w * 1.5, ed);
        col = mix(col, vec3(.06, .03, .12), edge);
        float glow = 1. - smoothstep(.0, .012 + w * 1.5, abs(ed - .015));
        col += P4(hue + 1.) * glow * 1.4;
        col += vec3(1., .31, .72) * pow(1. - max(dot(N, Vd), 0.), 3.) * .3;
        gl_FragColor = vec4(col, 1.);
      }`;

// opts : { distAtBar, swayX, toT }.
export function initStation(opts) {
  disposeStation();
  _swayX = opts.swayX;
  const dB = opts.distAtBar;
  _D = { d105: dB(105) };
  _t93 = opts.toT(93);
  _group = new THREE.Group();
  _hull = new THREE.Mesh(_hullGeo(), new THREE.ShaderMaterial({
    extensions: { derivatives: true }, uniforms: HU,
    vertexShader: `attribute vec3 aUV; attribute float aK; attribute float aR; varying vec3 vUV; varying float vK; varying float vR; varying vec3 vN; varying vec3 vW; varying vec3 vO;
      void main(){ vO = position; vUV = aUV; vK = aK; vR = aR; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: HULL_FRAG,
  }));
  // La fente : fond chaud, feux qui courent vers l'intérieur.
  _slot = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.24), new THREE.ShaderMaterial({
    uniforms: HU,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uT; varying vec2 vUv;
      void main(){
        vec2 c = abs(vUv - 0.5) * 2.0; float frame = step(0.88, max(c.x, c.y * 0.97));
        vec3 col = mix(vec3(0.02, 0.01, 0.04), vec3(1.0, 0.55, 0.35), pow(1.0 - max(c.x * 0.8, c.y), 2.0) * 0.9);
        float chase = step(0.6, fract(abs(vUv.x - 0.5) * 7.0 - uT * 3.0));
        col = mix(col, mix(vec3(0.3, 0.25, 0.4), vec3(1.0, 0.85, 0.4), chase), frame);
        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
  _slot.position.z = 1.004;
  _group.add(_hull, _slot);
  _group.scale.setScalar(SCALE);
  // La caméra (à une dizaine d'u derrière la sonde) arrive sur la fente au premier temps de m.105.
  _group.position.set(_swayX(-_D.d105), CY, -_D.d105 + 10 - SCALE);
  _group.visible = false;

  // Les portes : une par mesure de m.97 à m.103, rectangles qui tournent avec la station.
  _gateD = Array.from({ length: 7 }, (_, i) => dB(97.5 + i));
  _gates = _gateD.map((d, i) => {
    const gr = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: i % 2 ? 0x3FE6FF : 0xFF4FB8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    for (const [x, y, w, h] of [[0, GATE_H / 2, GATE_W, GATE_TH], [0, -GATE_H / 2, GATE_W, GATE_TH], [GATE_W / 2, 0, GATE_TH, GATE_H], [-GATE_W / 2, 0, GATE_TH, GATE_H]]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); b.position.set(x, y, 0); gr.add(b);
    }
    gr.position.set(_swayX(-d), CY, -d); gr.visible = false;
    scene.add(gr);
    return gr;
  });
  _planet = makePlanet(0x8FB0F0, 0x1E3470, true, null, SUN_U);
  _planet.scale.setScalar(620);
  _planet.visible = false;
  _flashEl = document.createElement('div');
  _flashEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;background:#FFE9C8;opacity:0;z-index:20';
  document.body.appendChild(_flashEl);
  scene.add(_group, _planet);
  resetStation();
}

export function resetStation() { _sync = true; _flash = 0; }

export function updateStation(dt, t, b, dist, playerPos, beat) {
  if (!_group) return;
  _flash = Math.max(0, _flash - dt * 1.4);
  _flashEl.style.opacity = _flash.toFixed(3);
  const on = b >= 93 && b < 105;
  _group.visible = _planet.visible = on;
  for (const g of _gates) g.visible = on;
  if (!on) return;
  if (_sync) { _gateDone = _gateD.map(d => d < dist); _sync = false; }
  const rot = (t - _t93) * SPIN;
  _group.rotation.z = rot;
  HU.uT.value = t; HU.uBeat.value = beat;
  HU.uMode.value = b < 97 ? 0 : b < 101 ? 1 : 2;
  // Une planète bleue au fond, fixe dans le cadre.
  _planet.position.set(camera.position.x - 700, -380, camera.position.z - 1500);
  SUN_U.value.set(camera.position.x + 2600, 900, camera.position.z - 2600);
  // Les portes : on les franchit quand la sonde passe leur plan, alignée sur leur rectangle tourné.
  const c = Math.cos(-rot), s = Math.sin(-rot);
  _gates.forEach((g, i) => {
    g.rotation.z = rot;
    g.children[0].material.opacity = 0.35 + 0.65 * beat;
    if (_gateDone[i] || playerPos.z > -_gateD[i]) return;
    _gateDone[i] = true;
    const dx = playerPos.x - g.position.x, dy = playerPos.y - CY;
    const rx = dx * c - dy * s, ry = dx * s + dy * c;
    if (Math.abs(rx) < GATE_W / 2 && Math.abs(ry) < GATE_H / 2) {
      chargeSuper(GATE_SUPER);
      flashRailNear();
      playTone(660 * Math.pow(2, i / 12 * 2), { dur: 0.3, vol: 0.12, type: 'triangle', to: 1320 });
    }
  });
  // Dans la fente : la lumière de l'intérieur inonde l'écran, puis l'éclipse.
  if (b >= 104.6 && _flash < 0.9) _flash = Math.min(1, _ease((b - 104.6) / 0.35));
}

export function disposeStation() {
  for (const o of [_group, _planet, ..._gates]) {
    if (!o) continue;
    scene.remove(o);
    o.traverse(c => { c.geometry?.dispose(); c.material?.map?.dispose(); c.material?.dispose(); });
  }
  _flashEl?.remove();
  _group = _hull = _slot = _planet = _flashEl = null; _gates = []; _D = null;
}
