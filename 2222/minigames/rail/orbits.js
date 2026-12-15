// La route des orbites d'Espace (m.23-48, planche des décors v3 du 18/11) : on suit une orbite du système de la pub,
// entre les voisines. Deux tunnels d'anneaux concentriques à tenir, de part et d'autre du saut d'orbite (le kick coupé
// de m.38) : le premier se serre en accélérant, le second, à l'inverse, part serré et finit large, toujours plus vite.
//
// Deux couches. Le système (soleil à rayures au centre, orbites tracées, planètes, ceinture d'astéroïdes) est posé
// dans un repère « orbite » recalé à chaque image sur le rail : la sonde y avance sur un cercle au rythme du rail, la
// distance parcourue le long de l'orbite égale celle du rail ; le système tourne donc autour de nous, l'orbite se courbe
// à l'image. Les tunnels, eux, sont posés autour du rail (voir plus bas).
import * as THREE from 'three';
import { scene, camera } from '../../world.js';
import { isLite } from '../../quality.js';

const R1 = 900, R2 = 1180;    // l'orbite du premier tunnel, celle du second
const A0 = 0.02;              // angle sur l'orbite au début des anneaux (m.23, le kick qui revient)
const B0 = 23;                // ce temps, en mesures
const PLANE_Y = -20;          // le plan des orbites, sous le rail : vues de haut, elles se lisent en ellipses
const CY = 3.4;               // hauteur de l'axe des tunnels (le milieu de la sonde)
let NA = 900;                 // astéroïdes (mode léger : la moitié)

let _sys = null, _gates = null;
let _D = null, _swayX = null, _bar = 1, _toT = null, _sync = true;
let _sunPlanets = [];
const _q = new THREE.Quaternion(), _pv = new THREE.Vector3(), _ar = new THREE.Vector3(), _m4 = new THREE.Matrix4(), _v = new THREE.Vector3();
const _sunW = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();
const _ease = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };

function _radialTex(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const _glowStops = [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']];

function _stripedSunTex() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'), cx = 256, cy = 256, r = 120;
  const halo = g.createRadialGradient(cx, cy, r, cx, cy, r * 2.1); halo.addColorStop(0, 'rgba(255,140,120,.4)'); halo.addColorStop(1, 'rgba(255,140,120,0)');
  g.fillStyle = halo; g.fillRect(0, 0, 512, 512);
  g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
  const sg = g.createLinearGradient(0, cy - r, 0, cy + r); sg.addColorStop(0, '#FFE9A8'); sg.addColorStop(0.55, '#FFA85C'); sg.addColorStop(1, '#FF4F8B');
  g.fillStyle = sg; g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 4; i++) g.fillRect(cx - r, cy + r * (0.2 + i * 0.2), 2 * r, 4 + i * 4);
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Planète éclairée par le soleil du système (uSun, dans le monde), bandes facultatives, liseré d'atmosphère à contre-jour.
const PLANET_U = { uSun: { value: _sunW } };
// sunU : uniforme { value: Vector3 } de la lumière (le soleil du système par défaut) ; la station a la sienne.
export function makePlanet(c1, c2, bands, ring, sunU = PLANET_U.uSun) {
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
    fog: false,
    uniforms: { c1: { value: new THREE.Color(c1) }, c2: { value: new THREE.Color(c2) }, uSun: sunU, uBands: { value: bands ? 1 : 0 } },
    vertexShader: 'varying vec3 vN; varying vec3 vW; varying vec3 vP; void main(){ vP = position; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform vec3 c1, c2, uSun; uniform float uBands; varying vec3 vN; varying vec3 vW; varying vec3 vP;
      void main(){
        vec3 N = normalize(vN), L = normalize(uSun - vW), V = normalize(cameraPosition - vW);
        float dif = smoothstep(-0.15, 0.7, dot(N, L));
        vec3 c = c1;
        if (uBands > 0.5) { float b = sin(vP.y * 18.0 + sin(vP.x * 5.0 + vP.z * 3.0) * 0.8); c = mix(c1, c2 * 1.6, smoothstep(0.2, 0.6, b) * 0.45); }
        c = mix(c * 0.38 + c2 * 0.18, c, dif);
        float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5), back = pow(max(dot(L, -V), 0.0), 2.0);
        c += mix(vec3(1.0, 0.1, 0.48), c1, 0.5) * rim * (0.3 + 0.9 * dif + 1.6 * back);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  })));
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: _radialTex(_glowStops), color: c1, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  glow.scale.setScalar(3.1); grp.add(glow);
  if (ring) {
    const r = new THREE.Mesh(new THREE.RingGeometry(1.4, 2.3, 160, 1), new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false, extensions: { derivatives: true },
      uniforms: { uC: { value: new THREE.Color(ring) } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uC; varying vec2 vP;
        void main(){ float r = length(vP), w = fwidth(r);
          float a = 0.35 + 0.3 * sin(r * 40.0) + 0.2 * sin(r * 97.0);
          a *= 1.0 - smoothstep(1.86 - w, 1.86, r) * (1.0 - smoothstep(1.92, 1.92 + w, r));
          a *= smoothstep(1.4, 1.4 + w * 2.0, r) * (1.0 - smoothstep(2.3 - w * 2.0, 2.3, r));
          gl_FragColor = vec4(uC, clamp(a, 0.0, 1.0) * 0.8);
          #include <colorspace_fragment>
        }`,
    }));
    r.rotation.set(1.3, 0.15, -0.3); grp.add(r);
  }
  return grp;
}

const PLANETS = [
  { r: 1060, a: 0.32, s: 72,  c1: 0xF0D070, c2: 0x7A5A1A, bands: true },            // Ophir, la dorée, la première
  { r: 700,  a: 0.62, s: 40,  c1: 0xFFB08A, c2: 0x8A2A10 },
  { r: 2150, a: 0.55, s: 220, c1: 0x8FB0F0, c2: 0x1E3470, ring: 0xCFE0FF },
  { r: 420,  a: 0.9,  s: 26,  c1: 0xA6E2EA, c2: 0x2A6470 },
  { r: 600,  a: 1.05, s: 34,  c1: 0xF2F6FF, c2: 0x8A97B5 },
  { r: 1750, a: 1.08, s: 150, c1: 0x8ED8A6, c2: 0x1E5A36, bands: true },
  { r: 1480, a: 1.34, s: 85,  c1: 0xD3A8FF, c2: 0x4A2088, ring: 0xE7D7FF, bands: true },   // la géante annelée, au second tunnel : assez loin pour ne pas cacher les anneaux
];

function _buildSystem() {
  const g = new THREE.Group();
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: _stripedSunTex(), transparent: true, depthWrite: false, fog: false }));
  sun.scale.setScalar(560);
  const corona = new THREE.Sprite(new THREE.SpriteMaterial({ map: _radialTex(_glowStops), color: 0xFF6A9A, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  corona.scale.setScalar(1800);
  g.add(sun, corona);
  // Les autres orbites, en traits fins comme le schéma des voisines dans la pub (pas la nôtre : le rail est droit).
  [260, 420, 600, 760, 1060, 1500, 1800, 2150].forEach((r, i) => {
    const p = []; for (let k = 0; k < 720; k++) { const a = k / 720 * Math.PI * 2; p.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.add(new THREE.LineLoop(lg, new THREE.LineBasicMaterial({ color: i % 2 ? 0x3FE6FF : 0xFF4FB8, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
  });
  for (const o of PLANETS) {
    const p = makePlanet(o.c1, o.c2, o.bands, o.ring);
    p.scale.setScalar(o.s); p.position.set(Math.cos(o.a) * o.r, 0, Math.sin(o.a) * o.r);
    g.add(p); _sunPlanets.push(p);
  }
  // La ceinture d'astéroïdes, juste à l'extérieur de l'orbite des anneaux : on la traverse au saut d'orbite.
  const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x8A7A9A, emissive: 0x3A2A55, flatShading: true, fog: false }), NA);
  for (let i = 0; i < NA; i++) {
    const a = -0.1 + Math.random() * 1.5, r = 935 + Math.random() * 70;
    rocks.setMatrixAt(i, _m4.compose(_v.set(Math.cos(a) * r, (Math.random() - 0.5) * 22, Math.sin(a) * r),
      _q.setFromEuler(_e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)), _s.setScalar(0.4 + Math.pow(Math.random(), 3) * 4)));
  }
  _s.set(1, 1, 1); rocks.frustumCulled = false;
  g.add(rocks);
  g.visible = false;
  return g;
}

// Les tunnels d'anneaux concentriques (à la place de la tresse et du courant, 22/11) : des portes qu'il faut tenir, sans
// ennemis. Le premier (m.23-37) : des portes espacées (temps 1 et 3, puis chaque temps), puis on accélère et elles se
// serrent en tube (des anneaux simples entre deux portes). Le second (m.39-48), à l'inverse : le tube d'abord, puis une
// porte par temps, puis sur les temps 1 et 3, de plus en plus larges, et toujours plus vite. Une porte, trois cercles (le bord du tunnel, des tirets, des graduations), une
// couronne d'arcs sur le premier temps ; elle éclate quand la sonde la passe sur le kick. Sortir du bord touche la sonde.
//
// Les virages, montées et descentes (liste `tunnel` des cues, en degrés par mesure, pour les deux tunnels) : le rail reste droit — tout ce qui
// suit se pose dessus —, c'est le monde qui pivote autour de la sonde. Le tunnel est tracé dans un espace courbe ; à
// chaque image, le point du tracé où l'on est est ramené sur le rail, sa tangente sur l'avant (comme le système, plus
// bas, et le même pivot lui est appliqué : les planètes et le ciel tournent avec les virages). Le centre du tunnel se
// déporte aussi vers l'intérieur des virages et vers le haut des montées : il faut le suivre (ZQSD).
// Au drop (m.23) comme au retour du kick (m.39), la première porte est géante et le couloir s'allume en cascade.
const GU = { uT: { value: 0 }, uBeat: { value: 0 }, uVis: { value: 0 }, uDanger: { value: 0 } };
// rayon au-delà du bord (le bord : TUN_R), épaisseur, nombre de tirets, part allumée, rotation (rad/s), couleur
const RING_STYLE = [
  [0, 0.26, 1, 1, 0, 1],
  [2.2, 0.24, 8, 0.62, 0.4, 0],
  [5.3, 0.55, 64, 0.22, -0.25, 2],
  [9.8, 0.32, 3, 0.78, 0.7, 3],
];
// Les deux tunnels : [début, fin) en mesures, et pour chaque mesure la disposition (2 : temps 1 et 3, 4 : chaque temps,
// 0 : le tube) et le rayon du bord (au début et à la fin de la mesure).
const TUNNELS = [
  { b0: 23, b1: 38, mode: bar => bar < 27 ? 2 : bar < 31 ? 4 : 0, R: bb => bb < 31 ? 5.6 : 4.3 - 0.6 * _ease((bb - 31) / 6) },
  { b0: 39, b1: 49, mode: bar => bar < 43 ? 0 : bar < 46 ? 4 : 2, R: bb => bb < 43 ? 3.7 + 0.8 * _ease((bb - 39) / 4) : bb < 46 ? 5.2 + 1.6 * _ease((bb - 43) / 3) : 7 + 2.5 * _ease((bb - 46) / 3) },
];
const TUN_MARGIN = 0.6;                           // la sonde touche le bord à ce rayon près
const TUN_SHIFT_X = 4, TUN_SHIFT_Y = 1.2;         // déport du centre au plus fort d'un virage, d'une montée
const TUBE_STEP = 4;                              // écart des anneaux du tube (u)
export const tunnelSkyQ = new THREE.Quaternion();   // le pivot du monde (spaceRoute.js l'applique au ciel et aux étoiles)
let _tun = [], _ring = [], _ringIdx = 0;
const _tq = new THREE.Quaternion(), _tq2 = new THREE.Quaternion(), _tv = new THREE.Vector3(), _tv2 = new THREE.Vector3(), _te = new THREE.Euler(0, 0, 0, 'YXZ');

// Le tracé courbe : échantillonné au temps (vitesse et virages sont des fonctions du temps), puis relu au mètre.
function _buildTunnel(keys, dB, b0, b1) {
  const D2R = Math.PI / 180, t0 = _toT(b0), t1 = _toT(b1), t1b = _toT(1);
  const barAt = t => 1 + (t - t1b) / _bar;
  const rate = (b, k) => {
    let i = 0; while (i < keys.length - 1 && keys[i + 1].bar <= b) i++;
    const a = keys[i], z = keys[Math.min(i + 1, keys.length - 1)];
    const u = z.bar > a.bar ? Math.min(1, Math.max(0, (b - a.bar) / (z.bar - a.bar))) : 0;
    return (a[k] + (z[k] - a[k]) * u * u * (3 - 2 * u)) * D2R / _bar;   // rad/s
  };
  const N = Math.ceil((t1 - t0) * 120), ts = [], ds = [], ys = [], ps = [];
  let y = 0, pt = 0;
  for (let i = 0; i <= N; i++) {
    const t = t0 + (t1 - t0) * i / N, b = barAt(t);
    ts.push(t); ds.push(dB(b)); ys.push(y); ps.push(pt);
    y += rate(b, 'yaw') * (t1 - t0) / N; pt += rate(b, 'pitch') * (t1 - t0) / N;
  }
  // On ressort du tunnel dans l'axe : la dérive des angles est retirée en ligne droite.
  const yE = ys[N], pE = ps[N];
  const d0 = ds[0], L = Math.ceil(ds[N] - d0), P = new Float32Array((L + 1) * 3), A = new Float32Array((L + 1) * 4);
  let j = 0, x = 0, yy = 0, z = 0;
  for (let m = 0; m <= L; m++) {
    const d = d0 + m;
    while (j < N - 1 && ds[j + 1] < d) j++;
    const f = Math.min(1, Math.max(0, (d - ds[j]) / Math.max(1e-6, ds[j + 1] - ds[j])));
    const fi = (j + f) / N;
    const yw = ys[j] + (ys[j + 1] - ys[j]) * f - yE * fi, pi = ps[j] + (ps[j + 1] - ps[j]) * f - pE * fi;
    const b = barAt(ts[j] + (ts[j + 1] - ts[j]) * f);
    P.set([x, yy, z], m * 3);
    // Déport du centre : vers l'intérieur du virage (à gauche quand on tourne à gauche), vers le haut d'une montée.
    const ry = rate(b, 'yaw') * _bar / D2R, rp = rate(b, 'pitch') * _bar / D2R;
    A.set([yw, pi, -TUN_SHIFT_X * Math.max(-1, Math.min(1, ry / 60)), TUN_SHIFT_Y * Math.max(-1, Math.min(1, rp / 40))], m * 4);
    x -= Math.sin(yw) * Math.cos(pi); yy += Math.sin(pi); z -= Math.cos(yw) * Math.cos(pi);
  }
  return { d0, L, P, A };
}
// Point, repère et déport du tracé à la distance d du rail ; hors des tunnels, le rail lui-même. → le tunnel, ou null.
function _tunAt(d, pos, q, off) {
  const T = _tun.find(o => d >= o.d0 - 1 && d <= o.d0 + o.L + 1);
  if (!T) { pos?.set(0, 0, 0); q?.identity(); off?.set(0, 0); return null; }
  const m = Math.min(T.L, Math.max(0, Math.round(d - T.d0))), a = T.A;
  if (pos) pos.fromArray(T.P, m * 3);
  if (q) q.setFromEuler(_te.set(a[m * 4 + 1], a[m * 4], 0, 'YXZ'));
  if (off) off.set(a[m * 4 + 2], a[m * 4 + 3]);
  return T;
}

function _buildGates(dB, keys) {
  _tun = TUNNELS.map(T => _buildTunnel(keys, dB, T.b0, T.b1));
  const seg = isLite() ? 96 : 192, pos = [], idx = [];
  for (let i = 0; i <= seg; i++) for (const v of [-0.5, 0.5]) pos.push(i / seg * Math.PI * 2, v, 0);
  for (let i = 0; i < seg; i++) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  // Les anneaux, dans l'ordre du tracé : portes sur les temps, anneaux simples du tube entre deux.
  _ring = [];
  const inst = [];
  for (const T of TUNNELS) {
    const tStart = _toT(T.b0);
    let tubeK = 0;
    for (let bar = T.b0; bar < T.b1; bar++) for (let beat = 1; beat <= 4; beat++) {
      const mode = T.mode(bar);
      if (mode === 2 && beat % 2 === 0) continue;
      const bb = bar + (beat - 1) / 4, R = T.R(bb), tube = mode === 0;
      const first = bar === T.b0 && beat === 1, alt = (bar * 4 + beat) % 2 ? 1 : -1;
      const twist = tube ? tubeK++ * 0.42 : 0;
      _ring.push({ d: dB(bb), t: _toT(bar, beat), R });
      for (let k = 0; k < (beat === 1 ? 4 : 3); k++) inst.push({ ring: _ring.length - 1, k, twist, alt, burst: 1, first, tStart });
      if (!tube) continue;
      // Le tube : des anneaux simples tous les TUBE_STEP u jusqu'au temps suivant.
      const dn = dB(bb + 0.25), n = Math.max(1, Math.round((dn - dB(bb)) / TUBE_STEP));
      for (let i = 1; i < n; i++) {
        const bi = bb + 0.25 * i / n;
        _ring.push({ d: dB(bi), t: _toT(1) + (bi - 1) * _bar, R: T.R(bi) });
        inst.push({ ring: _ring.length - 1, k: 0, twist, alt, burst: 0, fill: i % 2, tStart });
      }
    }
  }
  const n = inst.length, g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const aP = new Float32Array(n * 4), aQ = new Float32Array(n * 4), aS = new Float32Array(n * 4), aR = new Float32Array(n * 4), aT0 = new Float32Array(n);
  inst.forEach((o, i) => {
    const st = RING_STYLE[o.k], R = _ring[o.ring].R * (o.first ? 2.2 : 1);
    aP[i * 4 + 3] = _ring[o.ring].t; aT0[i] = o.tStart;
    aS.set([R + st[0] * (o.first ? 2.2 : 1), st[1] * (o.first ? 2 : o.fill !== undefined ? 0.6 : 1), st[2], st[3]], i * 4);
    aR.set([st[4] * o.alt, o.twist + o.k * 0.7, o.fill !== undefined ? o.fill : st[5], o.burst], i * 4);
  });
  for (const [name, arr] of [['aP', aP], ['aQ', aQ], ['aS', aS], ['aR', aR]]) g.setAttribute(name, new THREE.InstancedBufferAttribute(arr, 4));
  g.setAttribute('aT0', new THREE.InstancedBufferAttribute(aT0, 1));
  g.attributes.aP.setUsage(THREE.DynamicDrawUsage); g.attributes.aQ.setUsage(THREE.DynamicDrawUsage);
  g.instanceCount = n;
  g.userData.ringOf = Int32Array.from(inst, o => o.ring);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: GU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, extensions: { derivatives: true },
    vertexShader: `uniform float uT; attribute vec4 aP, aQ, aS, aR; attribute float aT0; varying float vA, vV, vU, vDist, vC, vN, vDuty, vLit, vB;
      vec3 qrot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
      void main(){
        float u = uT - aP.w;                       // depuis le passage de la sonde (s)
        float e = clamp(u / 0.4, 0.0, 1.0) * aR.w;
        // Le trait s'épaissit au loin : le couloir se lit jusqu'à l'horizon au lieu de grouiller sous le pixel.
        float far = 1.0 + length(aP.xyz - cameraPosition) * 0.008;
        float r = aS.x * (1.0 + 2.2 * e * e) + position.y * aS.y * far * (1.0 + 3.0 * e);
        float a = position.x + aR.y + uT * aR.x;
        vec3 p = aP.xyz + qrot(aQ, vec3(cos(a) * r, sin(a) * r, 0.0));
        vA = a; vV = position.y; vU = u; vC = aR.z; vN = aS.z; vDuty = aS.w; vB = aR.w;
        // Au début de chaque tunnel, le couloir s'allume en cascade de la sonde vers l'horizon.
        vLit = step(aP.w - aT0, (uT - aT0) * 14.0 + 0.01);
        vec4 mv = viewMatrix * vec4(p, 1.0); vDist = -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uBeat, uVis, uDanger; varying float vA, vV, vU, vDist, vC, vN, vDuty, vLit, vB;
      // Additif, sans conversion de sortie : couleurs en sRGB, celles de la planche (rose, cyan, or, crème).
      vec3 col4(float k){ return k < 0.5 ? vec3(1.0, 0.31, 0.72) : k < 1.5 ? vec3(0.25, 0.9, 1.0) : k < 2.5 ? vec3(1.0, 0.78, 0.34) : vec3(1.0, 0.93, 0.8); }
      void main(){
        if (vU > (vB > 0.5 ? 0.4 : 0.05) || vLit < 0.5) discard;
        float f = fract(vA / 6.2831853 * vN), w = fwidth(f);
        float dash = vN < 1.5 ? 1.0 : smoothstep(0.0, w * 1.5, f) * (1.0 - smoothstep(vDuty - w * 1.5, vDuty, f));
        float ww = fwidth(vV);
        float edge = 1.0 - smoothstep(0.5 - ww * 1.5, 0.5, abs(vV));
        vec3 c = col4(vC);
        // Avant le passage, la porte s'avive ; au passage, elle blanchit et s'efface en s'élargissant.
        float pre = exp(min(vU, 0.0) / 0.18) * vB;
        float e = clamp(vU / 0.4, 0.0, 1.0);
        c = mix(c, vec3(1.0), vU > 0.0 ? 1.0 - e : pre * 0.4);
        // Le bord approche : les anneaux de la prochaine seconde virent au rouge.
        c = mix(c, vec3(1.0, 0.12, 0.18) * 1.6, uDanger * exp(min(vU, 0.0) / 0.6));
        float k = (1.05 + 0.35 * uBeat + pre * 0.9) * (vU > 0.0 ? (1.0 - e) * 1.8 : 1.0);
        k *= (1.0 - smoothstep(170.0, 300.0, vDist)) * smoothstep(1.0, 5.0, vDist);
        gl_FragColor = vec4(c * dash * edge * k * uVis, 1.0);
      }`,
  }));
  m.frustumCulled = false; m.visible = false;
  return m;
}

// Chaque image : les anneaux ramenés dans le repère de la sonde ; le bord touche la sonde au passage. → true si touché.
const _tOff = new THREE.Vector2(), _tOff2 = new THREE.Vector2(), _tP0 = new THREE.Vector3(), _tPiv = new THREE.Vector3();
function _updateGates(dist, playerPos, vis) {
  tunnelSkyQ.identity();
  if (!vis) return false;
  const cur = _tunAt(dist, _tP0, _tq, null);   // entre deux tunnels : le rail, sans pivot
  const inv = tunnelSkyQ.copy(_tq).invert();
  _tPiv.set(_swayX(-dist), CY, -dist);
  const g = _gates.geometry, P = g.attributes.aP.array, Q = g.attributes.aQ.array, ringOf = g.userData.ringOf;
  let last = -1;
  for (let i = 0; i < ringOf.length; i++) {
    const r = ringOf[i];
    if (r !== last) {
      last = r;
      const d = _ring[r].d;
      if (_tunAt(d, _tv, _tq2, _tOff) !== cur) {
        // L'autre tunnel (encore éteint, ou déjà passé) : posé droit sur le rail.
        _tv.set(_swayX(-d) + _tOff.x, CY + _tOff.y, -d); _tq2.identity();
      } else {
        // Centre dans l'espace courbe : le point du tracé plus le déport, dans le repère de l'anneau.
        _tv.add(_tv2.set(_tOff.x, _tOff.y, 0).applyQuaternion(_tq2)).sub(_tP0).applyQuaternion(inv).add(_tPiv);
        _tq2.premultiply(inv);
      }
    }
    P[i * 4] = _tv.x; P[i * 4 + 1] = _tv.y; P[i * 4 + 2] = _tv.z;
    Q[i * 4] = _tq2.x; Q[i * 4 + 1] = _tq2.y; Q[i * 4 + 2] = _tq2.z; Q[i * 4 + 3] = _tq2.w;
  }
  g.attributes.aP.needsUpdate = true; g.attributes.aQ.needsUpdate = true;
  // Hors du bord, la sonde est touchée tant qu'elle y reste (rail/index.js espace les coups) ; en approchant du bord,
  // les anneaux qui arrivent rougissent.
  while (_ringIdx < _ring.length && _ring[_ringIdx].d <= dist) _ringIdx++;
  const prev = _ring[_ringIdx - 1], next = _ring[_ringIdx];
  GU.uDanger.value = 0;
  if (!cur || !prev || !next || _tunAt(prev.d) !== cur || _tunAt(next.d) !== cur) return false;
  _tunAt(dist, null, null, _tOff2);
  const R = prev.R + (next.R - prev.R) * (dist - prev.d) / Math.max(1e-6, next.d - prev.d);
  const r = Math.hypot(playerPos.x - _swayX(playerPos.z) - _tOff2.x, playerPos.y - CY - _tOff2.y);
  GU.uDanger.value = Math.min(1, Math.max(0, (r - (R - TUN_MARGIN - 1.6)) / 1.6));
  return r > R - TUN_MARGIN;
}

// opts : { tunnel, distAtBar, swayX, toT }.
export function initOrbits(opts) {
  disposeOrbits();
  NA = isLite() ? 450 : 900;
  _swayX = opts.swayX; _toT = opts.toT;
  const dB = opts.distAtBar;
  _D = { d0: dB(B0), d38: dB(38), d39: dB(39), d49: dB(49) };
  _D.a38 = A0 + (_D.d38 - _D.d0) / R1;
  _D.a39 = _D.a38 + (_D.d39 - _D.d38) / ((R1 + R2) / 2);
  _bar = _toT(2) - _toT(1);
  _sys = _buildSystem();
  _gates = _buildGates(dB, opts.tunnel);
  scene.add(_sys, _gates);
  resetOrbits();
}

export function resetOrbits() { _sync = true; }

// Angle et rayon sur l'orbite à la distance d du rail (l'arc parcouru égale la distance).
function _orbitAt(d) {
  if (d < _D.d38) return [A0 + (d - _D.d0) / R1, R1];
  if (d < _D.d39) {
    const u = (d - _D.d38) / (_D.d39 - _D.d38);
    return [_D.a38 + (d - _D.d38) / ((R1 + R2) / 2), R1 + (R2 - R1) * _ease(u)];
  }
  return [_D.a39 + (d - _D.d39) / R2, R2];
}

// Le système descend et s'efface pendant le retour (m.49-51.5) : on décolle du plan des orbites vers le soleil.
const SYS_OFF = 51.5;

// Retourne true si la sonde a touché le bord d'un tunnel.
export function updateOrbits(dt, t, b, dist, playerPos, beat) {
  if (!_sys) return false;
  const on = b >= B0 && b < SYS_OFF;
  _sys.visible = on;
  const gateVis = on && b < 49 ? 1 - _ease((b - 48.75) / 0.25) : 0;
  _gates.visible = gateVis > 0;
  GU.uT.value = t; GU.uBeat.value = beat; GU.uVis.value = gateVis;
  if (!on) { tunnelSkyQ.identity(); return false; }
  if (_sync) {
    _ringIdx = 0; while (_ringIdx < _ring.length && _ring[_ringIdx].d <= dist) _ringIdx++;
    _sync = false;
  }

  // Le système, recalé sur le rail : le point de l'orbite où l'on est tombe sur le rail, sa tangente sur l'avant.
  const [a, r] = _orbitAt(dist);
  _q.setFromAxisAngle(_Y, Math.PI + a);
  _pv.set(Math.cos(a) * r, -PLANE_Y, Math.sin(a) * r);
  _ar.set(_swayX(-dist), 0, -dist);
  _sys.quaternion.copy(_q);
  _sys.position.copy(_ar).sub(_pv.applyQuaternion(_q));
  _sys.position.y -= 520 * _ease((b - 49) / (SYS_OFF - 49)) ** 2;
  // Les tunnels : le monde pivote autour de la sonde avec les virages (identité hors des tunnels).
  const hit = _updateGates(dist, playerPos, b < 49);
  _sys.position.sub(_tPiv).applyQuaternion(tunnelSkyQ).add(_tPiv);
  _sys.quaternion.premultiply(tunnelSkyQ);
  _sys.updateMatrixWorld();
  _sunW.setFromMatrixPosition(_sys.matrixWorld);
  _sunPlanets.forEach((p, i) => { p.children[0].rotation.y = t * 0.05 * (i % 2 ? 1 : -1); });
  return hit;
}

export function disposeOrbits() {
  for (const o of [_sys, _gates]) {
    if (!o) continue;
    scene.remove(o);
    o.traverse(c => { c.geometry?.dispose(); c.material?.map?.dispose(); c.material?.dispose(); });
  }
  _sys = _gates = null; _sunPlanets = []; _D = null; _tun = []; _ring = [];
}
