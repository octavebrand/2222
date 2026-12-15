// Les vestiges de l'Océan, sur le drop 1 (planche « Les vestiges » du 07/11, https://claude.ai/artifact/8CUSJ2R4i2ZaDR2iVxcgEa) :
// une façade entrevue sur les éclairs de la descente, la nef (m.17-24 : deux rangs serrés, voûte à moitié effondrée,
// murs bas percés), la grande salle sans toit (m.25-28 : hauts fûts, tête colossale couchée), la porte du break
// (m.29-32 : la lumière derrière, on la passe sur le 1 de m.33, et c'est le récif). Dans le noir, la sonde lance
// un sonar sur les temps de la liste `sonar` des cues : l'anneau dessine la pierre qu'il touche, et derrière lui une
// mousse turquoise reste allumée, de plus en plus dense au fil des mesures ; au break, tout est révélé, et la porte est
// fermée (retour du 09/11 : les anneaux du buildup, « un peu facile, trop basique ») : chaque sonar file droit vers elle
// en allumant les colonnes rangée après rangée, et en la frappant l'allume un peu plus (des fissures, essayées, n'ont pas
// plu) ; des rayons sur la dernière mesure, et elle vole en éclats sur le kick de m.33, juste avant qu'on la passe. La Méduse
// y poursuit la sonde (meduse.js, la poursuite). La pierre est en assises (joints tous les 2,2 u), le sol en dalles,
// la mousse en pastilles de lichen nettes (planche « La poursuite » du 08/11 : le bruit d'avant faisait flou).
import * as THREE from 'three';
import { scene, camera } from '../../world.js';

const PV = 75, PMAX = 150, PW = 2.2, PFADE = 1.1;   // l'anneau : vitesse (u/s), portée (u), épaisseur (u), extinction (s)
const DOOR_BEAT = 0.12;                              // la porte qui bat sur les sonars du break : extinction (s)
const RUN_V = 150, RUN_N = 16, RUN_W = 1.6;          // les sonars du break, droit vers la porte : vitesse (u/s), à la fois, épaisseur de la bande
const SLAB_W = 16, SLAB_H = 30;                      // la porte fermée, qui bouche l'ouverture du mur
const CH_N = 48, CH_LIFE = 1.6;                      // ses éclats : nombre, durée (s)
const AFTER_T = 1.1;                                 // la lumière de l'explosion, qui décroît dans le récif : constante de temps (s)
const FLOOR_H = 5;                                  // le sol, sous le rail
const NAVE_X = 9.5, STEP = 13;

// Les quatre derniers sonars (centre, temps de départ) ; la mousse : sa densité, et 1 quand tout est révélé.
// Les sonars du break : centre de leur front, éclat (0 : éteint), et leur axe (celui de la nef, vers la porte).
const _U = { uPing: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, -100)) }, uNow: { value: 0 }, uMoss: { value: 0 }, uMossAll: { value: 0 }, uFloor: { value: 0 },
  uRun: { value: Array.from({ length: RUN_N }, () => new THREE.Vector4()) }, uRunDir: { value: new THREE.Vector3(0, 0, 1) } };
function _reveal(sh) {
  Object.assign(sh.uniforms, _U);
  sh.vertexShader = 'varying vec3 vRP;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
	vec4 rp = vec4(transformed, 1.0);
	#ifdef USE_INSTANCING
		rp = instanceMatrix * rp;
	#endif
	vRP = (modelMatrix * rp).xyz;`);
  sh.fragmentShader = `varying vec3 vRP;
uniform vec4 uPing[4]; uniform float uNow, uMoss, uMossAll, uFloor; uniform vec4 uRun[${RUN_N}]; uniform vec3 uRunDir;
float rh3(vec3 p) { p = fract(mod(p, 289.0) * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
` + sh.fragmentShader.replace('#include <fog_fragment>', `
	vec3 rev = vec3(0.0); float passed = 0.0;
	for (int i = 0; i < 4; i++) {
		float age = uNow - uPing[i].w;
		if (age < 0.0 || age > 9.0) continue;
		float r = min(age * ${PV.toFixed(1)}, ${PMAX.toFixed(1)}), d = distance(vRP, uPing[i].xyz);
		float fade = exp(-age / ${PFADE}) * (1.0 - smoothstep(${(PMAX * 0.75).toFixed(1)}, ${PMAX.toFixed(1)}, r));
		rev += vec3(0.62, 0.95, 1.0) * exp(-abs(d - r) / ${PW}) * fade * 1.5;
		passed = max(passed, smoothstep(r + 3.0, r - 3.0, d));
	}
	for (int i = 0; i < ${RUN_N}; i++) {
		if (uRun[i].w <= 0.0) continue;
		vec3 o = vRP - uRun[i].xyz; float pd = dot(o, uRunDir);
		rev += vec3(0.62, 0.95, 1.0) * exp(-abs(pd) / ${RUN_W}) * smoothstep(34.0, 20.0, length(o - pd * uRunDir)) * uRun[i].w * 2.0;
	}
	float up = step(uFloor + 1.0, vRP.y);
	float joint = up * smoothstep(0.45, 0.49, abs(fract(vRP.y / 2.2) - 0.5))
		+ (1.0 - up) * max(smoothstep(0.46, 0.49, abs(fract(vRP.x / 4.0) - 0.5)), smoothstep(0.46, 0.49, abs(fract(vRP.z / 4.0) - 0.5)));
	gl_FragColor.rgb *= 1.0 - 0.45 * min(1.0, joint);
	// Une pastille par cellule, à deux échelles ; de plus en plus de cellules en ont une.
	float moss = 0.0;
	for (int k = 0; k < 2; k++) {
		vec3 cp = vRP * (k == 0 ? 0.45 : 1.1) + float(k) * 17.0, ci = floor(cp), cf = fract(cp);
		vec3 c = 0.5 + (vec3(rh3(ci), rh3(ci + 5.1), rh3(ci + 9.7)) - 0.5) * 0.5;
		float r = 0.16 + 0.2 * rh3(ci + 2.3), on = step(rh3(ci + 3.3), 0.15 + 0.55 * uMoss);
		moss = max(moss, on * (1.0 - smoothstep(r - 0.02, r + 0.02, length(cf - c))));
	}
	rev += vec3(0.16, 0.85, 0.66) * moss * uMoss * max(passed, uMossAll) * 0.6;
	gl_FragColor.rgb += rev;
	#include <fog_fragment>`);
}

let _R = null;
const _objs = [];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const _smooth = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

function _glowTex() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(210,240,255,.55)'); gr.addColorStop(1, 'rgba(210,240,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

// path : le tracé ; at : distances des lieux (d13, d17, d25, d29, d33, head, wreck) et temps (pings, lit, full, door, on ;
// rush : à partir de là, les sonars filent vers la porte ; rays : les rayons ; burst : elle vole en éclats).
export function buildRuins(path, at) {
  disposeRuins();
  const floor = path.getAt(at.d17).pos.y - FLOOR_H;
  _U.uFloor.value = floor;
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Matrice d'un objet posé à la distance d du tracé, lat u à côté, h u au-dessus du sol, tourné avec le tracé.
  const M = (d, lat, h, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
    const { pos, right, tan } = path.getAt(d);
    _p.set(pos.x + right.x * lat, floor + h, pos.z + right.z * lat);
    _e.set(rx, Math.atan2(tan.x, tan.z) + ry, rz);
    return new THREE.Matrix4().compose(_p, _q.setFromEuler(_e), _s.set(sx, sy, sz));
  };
  const cols = [], caps = [], arches = [], blocks = [];
  const column = (d, lat, h, r, broken) => {
    cols.push(M(d, lat, 0, r, broken ? h * (0.3 + rnd() * 0.4) : h, r, broken ? (rnd() - 0.5) * 0.25 : 0, rnd() * 6));
    if (!broken) caps.push(M(d, lat, h, r * 2.6, r * 0.8, r * 2.6));
    return !broken;
  };
  // La porte est passée juste après le kick de m.33, où elle vole en éclats (le récif ne commence qu'après elle, reef.js).
  const door = at.d33 + 6, facade = at.d17 - 8, hall = at.d25 - 24, corr = at.d29 + 10;
  // Dehors, devant la façade : quelques fûts, entrevus sur les éclairs des lanternes.
  for (let i = 0; i < 16; i++) column(at.d13 + 90 + rnd() * (facade - at.d13 - 110), (rnd() < 0.5 ? -1 : 1) * (14 + rnd() * 45), 14 + rnd() * 10, 1.1, rnd() < 0.6);
  // La façade : deux grands piliers, des pans de mur de part et d'autre, un fronton cassé.
  column(facade, -12.5, 30, 1.8, false); column(facade, 12.5, 30, 1.8, false);
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) { const h = 22 + rnd() * 22; blocks.push(M(facade, s * (21 + k * 12), h / 2, 12, h, 4)); }
  blocks.push(M(facade, -6, 33, 16, 3, 4.5, 0, 0, 0.32), M(facade, 8, 31.5, 10, 3, 4.5, 0, 0, -0.5));
  // La nef.
  for (let d = at.d17 + 4; d < hall; d += STEP) {
    let both = true;
    for (const s of [-1, 1]) { if (rnd() < 0.08) { both = false; continue; } if (!column(d, s * NAVE_X, 20, 1.1, rnd() < 0.22)) both = false; }
    if (both && rnd() < 0.62) arches.push(M(d, 0, 20.6, NAVE_X, NAVE_X, NAVE_X));
    for (const s of [-1, 1]) if (rnd() > 0.2) { const h = 8 + rnd() * 16; blocks.push(M(d, s * 16.5, h / 2, 2, h, STEP - 0.6)); }
  }
  // La grande salle : de hauts fûts écartés, une colonne géante renversée.
  for (let d = hall; d < corr; d += 22) for (const s of [-1, 1]) column(d + rnd() * 4, s * (24 + rnd() * 3), 32 + rnd() * 6, 1.8, rnd() < 0.3);
  cols.push(M(at.d25 + 230, 30, 3.4, 3.4, 70, 3.4, 0, 0.3, Math.PI / 2));
  // Vers la porte : la salle se resserre.
  for (let d = corr; d < door - 8; d += STEP) for (const s of [-1, 1]) column(d, s * 8.5, 24, 1.2, rnd() < 0.15);
  // Les blocs tombés, hors de l'axe (sous la sonde, ils restent au ras du sol).
  for (let i = 0; i < 150; i++) {
    const s = 0.8 + rnd() * 3;
    blocks.push(M(at.d13 + 120 + rnd() * (door - at.d13 - 130), (rnd() < 0.5 ? -1 : 1) * (3 + rnd() * 40), s * 0.4, s * (1 + rnd()), s, s * (1 + rnd()), rnd() * 0.4, rnd() * 6, rnd() * 0.4));
  }
  // Le mur de la porte, et la porte.
  blocks.push(M(door, -49, 35, 82, 70, 6), M(door, 49, 35, 82, 70, 6), M(door, 0, 50, 18, 40, 6));
  column(door - 3.4, -8.6, 22, 1.6, false); column(door - 3.4, 8.6, 22, 1.6, false);
  arches.push(M(door - 3.4, 0, 22, 8.6, 8.6, 8.6));

  const stone = new THREE.MeshLambertMaterial({ color: 0x5A6482 });
  stone.onBeforeCompile = _reveal;
  const inst = (geo, list) => { const im = new THREE.InstancedMesh(geo, stone, list.length); list.forEach((m, i) => im.setMatrixAt(i, m)); return im; };
  _objs.push(inst(new THREE.CylinderGeometry(1, 1.08, 1, 12, 1).translate(0, 0.5, 0), cols),
    inst(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), caps),
    inst(new THREE.TorusGeometry(1, 0.075, 6, 18, Math.PI), arches),
    inst(new THREE.BoxGeometry(1, 1, 1), blocks));

  // Le sol des ruines : un ruban le long du tracé, juste au-dessus du fond (oceanRoute.js le creuse d'autant).
  { const lats = [], W = 17;
    for (let j = 0; j < W; j++) lats.push(-64 + j * 8);
    const pos = [], idx = [];
    let rows = 0;
    for (let d = at.d13 - 40; d < door + 4; d += 8, rows++) {
      const f = path.getAt(d);
      for (const l of lats) { const x = f.pos.x + f.right.x * l, z = f.pos.z + f.right.z * l; pos.push(x, floor + 0.15 + 0.6 * Math.sin(x * 0.3) * Math.cos(z * 0.23), z); }
    }
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < W - 1; j++) { const a = i * W + j; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ color: 0x3C4562, side: THREE.DoubleSide });
    mat.onBeforeCompile = _reveal;
    _objs.push(new THREE.Mesh(geo, mat)); }

  // La tête colossale, couchée sur le flanc, à demi enfouie, le visage tourné vers le rail.
  { const g = new THREE.Group(), sph = new THREE.SphereGeometry(1, 24, 16), box = new THREE.BoxGeometry(1, 1, 1);
    const add = (geo, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(geo, stone); m.position.set(x, y, z); m.scale.set(sx, sy, sz); g.add(m); };
    add(sph, 0, 0, 0, 1, 1.2, 1.02);                // le crâne
    add(box, 0, -0.05, 0.98, 0.34, 0.62, 0.5);      // le nez
    add(box, 0, 0.36, 0.9, 1.05, 0.16, 0.3);        // le front
    add(sph, -0.36, 0.18, 0.86, 0.28, 0.1, 0.16);   // les paupières, closes
    add(sph, 0.36, 0.18, 0.86, 0.28, 0.1, 0.16);
    add(box, 0, -0.55, 0.86, 0.5, 0.1, 0.25);       // la bouche
    g.scale.setScalar(13);
    const { pos, right } = path.getAt(at.head), toward = path.getAt(at.head - 40).pos;
    g.position.set(pos.x - right.x * 27, floor + 8, pos.z - right.z * 27);
    g.lookAt(toward.x, floor + 8, toward.z);
    g.rotateZ(0.5);
    _objs.push(g); }

  // La lumière derrière la porte : une nappe et un halo, qui montent sur le break.
  const tex = _glowTex(), df = path.getAt(door);
  const doorMat = new THREE.MeshBasicMaterial({ color: 0x5FC8F0, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(17, 30), doorMat);
  plane.position.set(df.pos.x + df.tan.x, floor + 14, df.pos.z + df.tan.z);
  plane.rotation.y = Math.atan2(df.tan.x, df.tan.z);
  const haloMat = new THREE.SpriteMaterial({ map: tex, color: 0x6FD0FF, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.setScalar(50); halo.position.set(df.pos.x - df.tan.x * 2, floor + 14, df.pos.z - df.tan.z * 2);
  _objs.push(plane, halo);

  // L'anneau dans l'eau : une coquille à peine visible, qui grandit avec le sonar.
  const shells = [0, 1, 2, 3].map(() => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), new THREE.ShaderMaterial({ uniforms: { uA: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 vN, vV; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uA; varying vec3 vN, vV; void main() { float f = pow(1.0 - abs(dot(vN, vV)), 3.0); gl_FragColor = vec4(vec3(0.55, 0.92, 1.0) * f * uA, 1.0); }' }));
    m.frustumCulled = false;
    return m;
  });
  _objs.push(...shells);
  // La porte fermée : un battant de pierre dans l'ouverture du mur, que la lumière derrière traverse de plus en plus.
  const axis = new THREE.Vector3(df.tan.x, 0, df.tan.z).normalize(), yaw = Math.atan2(axis.x, axis.z);
  _U.uRunDir.value.copy(axis);
  const slabMat = new THREE.MeshLambertMaterial({ color: 0x5A6482, emissive: 0x9FEFFF, emissiveIntensity: 0 });
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(SLAB_W, SLAB_H), slabMat);
  slab.position.set(df.pos.x - axis.x * 2.6, floor + SLAB_H / 2, df.pos.z - axis.z * 2.6);
  slab.rotation.y = yaw + Math.PI;   // face à la sonde
  // Les rayons : un cône ouvert, étroit à la porte, qui s'évase vers la sonde, en raies.
  const RAY_L = 60;
  const rays = new THREE.Mesh(new THREE.CylinderGeometry(24, 5, RAY_L, 48, 1, true), new THREE.ShaderMaterial({ uniforms: { uK: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK; varying vec2 vUv;
      void main() {
        float a = vUv.x * 6.2832, r = pow(abs(sin(a * 7.0 + 1.3)), 14.0) + 0.7 * pow(abs(sin(a * 11.0 + 0.4)), 20.0);
        gl_FragColor = vec4(vec3(0.62, 0.95, 1.0) * r * pow(1.0 - vUv.y, 1.6) * uK, 1.0);
      }` }));
  rays.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().negate());   // le bout large (vUv.y = 1) vers la sonde
  rays.position.set(df.pos.x - axis.x * (3 + RAY_L / 2), floor + 13, df.pos.z - axis.z * (3 + RAY_L / 2));
  rays.frustumCulled = false;
  // Ses éclats, quand elle cède : vers la sonde et en dehors, en tournant.
  const chunks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0x5A6482, emissive: 0x2A6A80 }), CH_N);
  chunks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  chunks.frustumCulled = false;
  chunks.visible = false;
  const right = new THREE.Vector3(-axis.z, 0, axis.x), ch = [];
  for (let i = 0; i < CH_N; i++) {
    const x = (rnd() - 0.5) * (SLAB_W - 2), y = 1 + rnd() * (SLAB_H - 2);
    ch.push({ p: new THREE.Vector3().copy(slab.position).addScaledVector(right, x).setY(floor + y),
      v: new THREE.Vector3().copy(axis).multiplyScalar(-(18 + rnd() * 30)).addScaledVector(right, x * (1.5 + rnd() * 2)).setY((y - SLAB_H * 0.4) * (0.8 + rnd()) + rnd() * 6),
      s: new THREE.Vector3(1.2 + rnd() * 2.5, 1.2 + rnd() * 2.5, 0.8 + rnd() * 1.4), r: new THREE.Vector3(rnd() * 6 - 3, rnd() * 6 - 3, rnd() * 6 - 3) });
  }
  _objs.push(slab, rays, chunks);
  for (const o of _objs) scene.add(o);

  const pings = at.pings.filter(t => t < at.rush).map(t => ({ t, c: path.getAt(at.distAtT(t)).pos.clone().setY(path.getAt(at.distAtT(t)).pos.y + 1.2) }));
  // Les sonars du break : partis de la sonde, ils frappent la porte quand leur front l'atteint.
  const runs = at.pings.filter(t => t >= at.rush).map(t => { const d = at.distAtT(t); return { t, d, hit: t + (door - 2.6 - d) / RUN_V }; });
  _R = { pings, shells, doorMat, haloMat, tex, doorAt: new THREE.Vector3(df.pos.x, floor + 14, df.pos.z), doorD: door,
    lit: at.lit, full: at.full, doorT: at.door, on: at.on, now: -1, path, runs, slab, rays, chunks, ch, raysT: at.rays, burst: at.burst };
}

// Lumière ambiante en plus (hémisphère), à ajouter après les lumières du ciel (oceanRoute.js, atmosphereOceanRoute).
export let ruinsLight = 0;
// La lumière de la porte qui a cédé : 1 à l'explosion, puis elle décroît dans le récif (retour du 09/11 : l'explosion
// « s'arrête net », sans suite) ; oceanRoute.js en éclaircit l'eau.
export let ruinsBurst = 0;

export function updateRuins(t, dist) {
  ruinsLight = 0;
  if (!_R) return;
  _R.now = t;
  ruinsBurst = t >= _R.burst ? Math.exp(-(t - _R.burst) / AFTER_T) : 0;
  const on = t > _R.on[0] && t < _R.on[1];
  for (const o of _objs) o.visible = on;
  if (!on) return;
  let i = _R.pings.length;
  while (i > 0 && _R.pings[i - 1].t > t) i--;
  const last = _R.pings.slice(Math.max(0, i - 4), i);
  _U.uPing.value.forEach((v, k) => { const p = last[k]; if (p) v.set(p.c.x, p.c.y, p.c.z, p.t); else v.set(0, 0, 0, -100); });
  _R.shells.forEach((sh, k) => {
    const p = last[k], age = p ? t - p.t : 99, r = Math.min(age * PV, PMAX);
    sh.visible = age < 3;
    if (!sh.visible) return;
    sh.position.copy(p.c); sh.scale.setScalar(Math.max(0.1, r));
    sh.material.uniforms.uA.value = 0.5 * Math.exp(-age / PFADE) * (1 - _smooth(PMAX * 0.7, PMAX, r));
  });
  const lit = _smooth(_R.lit[0], _R.lit[1], t), full = _smooth(_R.full[0], _R.full[1], t);
  _U.uNow.value = t; _U.uMoss.value = 0.15 + 0.85 * lit; _U.uMossAll.value = full;
  // Les sonars du break : chaque front file vers la porte en allumant les colonnes, et la fissure en la frappant.
  let n = 0, hits = 0, lastHit = -100;
  for (const r of _R.runs) {
    const age = t - r.t;
    if (age < 0) break;
    if (t >= r.hit) { hits++; lastHit = r.hit; continue; }
    if (n >= RUN_N) continue;
    const g = _R.path.getAt(r.d + RUN_V * age).pos;
    _U.uRun.value[n++].set(g.x, g.y, g.z, Math.min(1, age * 6));
  }
  for (let k = n; k < RUN_N; k++) _U.uRun.value[k].w = 0;
  const hitK = Math.exp(-(t - lastHit) / DOOR_BEAT), burst = t - _R.burst;
  const glow = hits / _R.runs.length;
  _R.slab.material.emissiveIntensity = 0.05 + 0.9 * glow * glow + 0.6 * hitK * (0.3 + glow);
  _R.slab.visible = burst < 0;
  _R.rays.material.uniforms.uK.value = _smooth(_R.raysT, _R.burst, t) * (0.5 + 0.5 * hitK) * (burst < 0 ? 1 : Math.max(0, 1 - burst * 3));
  _R.chunks.visible = burst >= 0 && burst < CH_LIFE;
  if (_R.chunks.visible) {
    const k = (1 - Math.exp(-burst * 1.8)) / 1.8;   // freinés par l'eau
    _R.ch.forEach((c, i) => {
      _p.copy(c.p).addScaledVector(c.v, k);
      _R.chunks.setMatrixAt(i, _m.compose(_p, _q.setFromEuler(_e.set(c.r.x * burst, c.r.y * burst, c.r.z * burst)), _s.copy(c.s).multiplyScalar(1 - _smooth(CH_LIFE * 0.6, CH_LIFE, burst))));
    });
    _R.chunks.instanceMatrix.needsUpdate = true;
  }
  // La lumière de la porte : elle s'efface quand la caméra arrive dessus, et n'existe plus passée. Fermée, elle traverse
  // la pierre (le halo devant grandit avec elle) ; elle éclate quand la porte cède.
  const door = dist > _R.doorD + 4 ? 0 : _smooth(_R.doorT[0], _R.doorT[1], t) * _smooth(8, 40, camera.position.distanceTo(_R.doorAt));
  const boom = burst >= 0 ? Math.exp(-burst / 0.35) : 0;
  _R.doorMat.opacity = door * (0.45 + 0.55 * Math.max(hitK, boom)); _R.haloMat.opacity = door * (burst < 0 ? 0.1 + 0.5 * glow + 0.4 * hitK : 0.6 + 0.4 * boom);
  ruinsLight = (0.2 * lit + 0.35 * full + 0.2 * glow + 0.15 * hitK + 0.6 * boom) * (dist > _R.doorD ? 0 : 1);
}

export function disposeRuins() {
  for (const o of _objs) {
    scene.remove(o);
    o.traverse(c => { c.geometry?.dispose(); c.material?.dispose(); });
  }
  _objs.length = 0;
  _R?.tex.dispose();
  _R = null; ruinsLight = ruinsBurst = 0;
}
