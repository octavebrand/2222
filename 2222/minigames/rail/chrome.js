// La mer de chrome d'Espace : une mer de métal liquide, deux fois. Au drop 2 (m.53-68, retour du 22/11 : le second
// décollage ne ramène plus aux ondes), sous le ciel du couchant (palette du décor) et le soleil à rayures du boss qui
// approche (soleil.js, `soleilSky`) ; sur m.67-68 elle se fige en ondes, de l'horizon vers la sonde (le morphing :
// le relief des ondes et leurs traits, calculés comme dans spaceRoute.js), et les vraies ondes prennent sa place sur
// le kick de m.69. À m.132-140 (planche des décors v2, validée le 18/11), sous un ciel d'aube, Poséidon et ses
// anneaux à l'horizon, le soleil sans rayures (celui de la pub a éclaté). Le soleil et Poséidon sont dessinés dans
// la fonction du ciel, si bien qu'ils se reflètent nets dans la houle ; la houle est calculée au pixel. On y fait : passer par le creux des vagues qui se dressent sur les temps (liste `crests` des cues :
// { bar, nx, w } — la vague se dresse en travers du rail pendant la mesure d'avant, avec un creux de demi-largeur w
// au décalage nx ; hors du creux, elle touche la sonde), abattre les gouttes de mercure qui jaillissent du métal.
// La mer suit la caméra, alignée sur sa grille (pas de glissement des sommets) ; le tracé est droit (spaceRoute.js).
import * as THREE from 'three';
import { scene, camera } from '../../world.js';
import { isLite } from '../../quality.js';
import { soleilSky } from './soleil.js';

const SIZE = 700;
let SEG = 200, STEP = SIZE / SEG;   // mode léger : maillage deux fois moins dense
const CREST_N = 4, DROP_N = 10, DROP_PTS = 30;
const SP = 3.2;   // écart des rangées des ondes (spaceRoute.js)
const SKY_HD = `uniform vec3 uH, uM, uHi, uTop, uPD, uPR, uPU; uniform vec4 uSun; uniform float uStripes, uPos;
  vec3 skyHD(vec3 d){
    d = normalize(d);
    float y = max(d.y, 0.0); vec3 c = mix(uH, uM, smoothstep(0.0, 0.07, y)); c = mix(c, uHi, smoothstep(0.06, 0.22, y)); c = mix(c, uTop, smoothstep(0.2, 0.55, y));
    vec3 sd = uSun.xyz; float sdd = dot(d, sd), a = acos(clamp(sdd, -1.0, 1.0));
    if (uSun.w > 0.0 && sdd > 0.0) {
      // Coordonnées dans le disque (rayon 1), y vers le haut.
      vec3 sR = normalize(cross(sd, vec3(0.0, 1.0, 0.0))), sU = cross(sR, sd);
      vec2 sq = vec2(dot(d, sR), dot(d, sU)) / sdd / tan(uSun.w);
      float disc = 1.0 - smoothstep(0.97, 1.0, length(sq));
      vec3 sc;
      if (uStripes > 0.5) {
        // Le soleil du boss (soleil.js) : mêmes couleurs, mêmes rayures entre ses cinq bandes.
        sc = mix(vec3(1.0, 0.31, 0.545), vec3(1.0, 0.659, 0.361), smoothstep(-1.0, 0.1, sq.y));
        sc = mix(sc, vec3(1.0, 0.914, 0.659), smoothstep(0.1, 1.0, sq.y));
        float g = sq.y;
        if ((g > 0.2 && g < 0.25) || (g > -0.12 && g < -0.05) || (g > -0.44 && g < -0.35) || (g > -0.73 && g < -0.62)) disc = 0.0;
      } else sc = mix(vec3(1.0, 0.42, 0.66), vec3(1.0, 0.97, 0.88), clamp(sq.y * 0.5 + 0.55, 0.0, 1.0));
      c = mix(c, sc, disc);
      c += vec3(1.0, 0.5, 0.7) * exp(-a * 6.0) * 0.3;
    }
    float dp = dot(d, uPD);
    if (uPos > 0.5 && dp > 0.0) {
      vec2 q = vec2(dot(d, uPR), dot(d, uPU)) / dp; float pr = 0.17, pd = length(q);
      float ca = cos(0.32), sa = sin(0.32); vec2 qr = vec2(q.x * ca - q.y * sa, q.x * sa + q.y * ca);
      float er = length(vec2(qr.x / 2.15, qr.y / 0.5)) / pr;
      float ringA = smoothstep(1.32, 1.34, er) * (1.0 - smoothstep(2.08, 2.1, er)) * (0.55 + 0.25 * sin(er * 30.0)) * (1.0 - step(1.78, er) * step(er, 1.84));
      vec3 ringC = vec3(0.86, 0.9, 1.0);
      if (qr.y > 0.0) c = mix(c, ringC, ringA * 0.85);
      float m = 1.0 - smoothstep(pr - 0.0015, pr, pd);
      vec3 n = vec3(q / pr, sqrt(max(0.0, 1.0 - pd * pd / (pr * pr))));
      float sh = clamp(dot(n, normalize(vec3(0.7, 0.25, 0.65))), 0.0, 1.0);
      vec3 pc = mix(vec3(0.08, 0.12, 0.3), mix(vec3(0.45, 0.6, 0.95), vec3(0.75, 0.85, 1.0), sin(q.y / pr * 9.0) * 0.5 + 0.5), sh);
      pc += vec3(1.0, 0.45, 0.8) * pow(1.0 - n.z, 3.0) * 0.5;
      c = mix(c, pc, m);
      if (qr.y <= 0.0) c = mix(c, ringC * (m > 0.5 ? 0.8 : 1.0), ringA * 0.85);
    }
    return c;
  }`;
const WAVES = `
  uniform vec4 uCrest[${CREST_N}];   // z du creux, décalage du creux, demi-largeur, montée (0 → 1)
  uniform float uSwayA, uSwayK;
  const vec2 D1 = vec2(0.8, 0.6), D2 = vec2(-0.5, 0.86), D3 = vec2(0.2, -0.98);
  float swell(vec2 p, float t){ return 1.3 * sin(dot(p, D1) * 0.022 + t * 0.55) + 0.8 * sin(dot(p, D2) * 0.031 - t * 0.45) + 0.45 * sin(dot(p, D3) * 0.047 + t * 0.8); }
  vec2 swellGrad(vec2 p, float t){
    return D1 * 1.3 * 0.022 * cos(dot(p, D1) * 0.022 + t * 0.55) + D2 * 0.8 * 0.031 * cos(dot(p, D2) * 0.031 - t * 0.45) + D3 * 0.45 * 0.047 * cos(dot(p, D3) * 0.047 + t * 0.8); }
  // Les vagues qui se dressent : un mur en travers, plus bas dans son creux.
  float crests(vec2 p){
    float h = 0.0;
    for (int i = 0; i < ${CREST_N}; i++) {
      vec4 c = uCrest[i];
      if (c.w <= 0.0) continue;
      float dz = (p.y - c.x) / 1.6;
      float notch = smoothstep(c.z - 0.8, c.z + 0.8, abs(p.x - uSwayA * sin(p.y * uSwayK) - c.y));
      h = max(h, c.w * exp(-dz * dz) * mix(0.8, 8.5, notch));
    }
    return h;
  }`;

let _sky = null, _sea = null, _drops = null, _crestEv = [], _dropT = [], _swayX = null, _toT = null, _bar = 1, _skyU = null;
const U = {
  uH: { value: new THREE.Color() }, uM: { value: new THREE.Color() }, uHi: { value: new THREE.Color() }, uTop: { value: new THREE.Color() },
  uPD: { value: new THREE.Vector3() }, uPR: { value: new THREE.Vector3() }, uPU: { value: new THREE.Vector3() }, uT: { value: 0 },
  uSun: { value: new THREE.Vector4() }, uStripes: { value: 0 }, uPos: { value: 1 }, uMorphF: { value: 1e4 }, uMorphOn: { value: 0 },
  uCrest: { value: Array.from({ length: CREST_N }, () => new THREE.Vector4()) }, uSwayA: { value: 0 }, uSwayK: { value: 0 },
};
// Le ciel d'aube de m.132 (planche, en sRGB : la sortie n'est pas convertie, on les garde telles quelles).
const AUBE = { uH: new THREE.Color(0xFFC4DE), uM: new THREE.Color(0xD67AC8), uHi: new THREE.Color(0x4A2E92), uTop: new THREE.Color(0x0B0A2E) };
for (const k in AUBE) AUBE[k].convertLinearToSRGB();
const AUBE_SUN = new THREE.Vector4(0.38, 0.075, -1, 0).normalize().setW(0.1);
export const chromeTargets = [];
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const _ease = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const MORPH = [67, 69];   // le morphing vers les ondes : le front part de l'horizon et touche la sonde sur le kick

// opts : { swayX, swayA, swayK, distAtBar, toT, skyU (ciel des ondes), ondesU et heightGLSL (relief et couleurs des ondes) }.
export function initChrome(cues, opts) {
  disposeChrome();
  SEG = isLite() ? 110 : 200; STEP = SIZE / SEG;
  _swayX = opts.swayX; _toT = opts.toT; _bar = _toT(2) - _toT(1); _skyU = opts.skyU;
  for (const k of ['uAmp', 'uPulse', 'uFlow', 'uA', 'uB', 'uGround', 'uFog']) U[k] = opts.ondesU[k];
  U.uSwayA.value = opts.swayA; U.uSwayK.value = opts.swayK;
  const PD = new THREE.Vector3(-0.55, 0.13, -1).normalize(), PR = new THREE.Vector3().crossVectors(PD, new THREE.Vector3(0, 1, 0)).normalize();
  U.uPD.value.copy(PD); U.uPR.value.copy(PR); U.uPU.value.crossVectors(PR, PD);
  _sky = new THREE.Mesh(new THREE.SphereGeometry(2200, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: U, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `${SKY_HD} varying vec3 vD; void main(){ gl_FragColor = vec4(skyHD(vD), 1.0); }`,
  }));
  _sky.renderOrder = -1;
  _sea = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: U, fog: false,
    extensions: { derivatives: true },
    vertexShader: `uniform float uT, uMorphF; varying vec3 vW; ${WAVES} ${opts.heightGLSL}
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        float mk = smoothstep(uMorphF - 15.0, uMorphF + 15.0, length(w.xz - cameraPosition.xz));
        w.y += mk > 0.0 ? mix(swell(w.xz, uT) + crests(w.xz), ondes(w.x, w.z), mk) : swell(w.xz, uT) + crests(w.xz);
        vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform float uT, uMorphF, uMorphOn; uniform vec3 uA, uB, uGround, uFog; varying vec3 vW; ${WAVES} ${SKY_HD}
      void main(){
        float dist = length(vW.xz - cameraPosition.xz);
        vec2 g = swellGrad(vW.xz, uT);
        // Rides fines au pixel, éteintes au loin pour ne pas scintiller ; la pente des vagues dressées, par différences.
        float k = 1.0 - smoothstep(25.0, 160.0, dist);
        vec2 p = vW.xz;
        g += k * (vec2(0.9, 0.2) * 0.05 * cos(p.x * 0.9 + p.y * 0.2 + uT * 2.1) + vec2(-0.3, 0.95) * 0.04 * cos(-p.x * 0.3 + p.y * 1.045 - uT * 1.7) + vec2(0.6, -0.8) * 0.03 * cos((p.x * 0.6 - p.y * 0.8) * 1.7 + uT * 2.9));
        g += vec2(crests(p + vec2(0.3, 0.0)) - crests(p - vec2(0.3, 0.0)), crests(p + vec2(0.0, 0.3)) - crests(p - vec2(0.0, 0.3))) / 0.6;
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 V = normalize(vW - cameraPosition), R = reflect(V, N); R.y = abs(R.y) + 0.002;
        float fres = 0.55 + 0.45 * pow(1.0 - max(dot(-V, N), 0.0), 5.0);
        vec3 col = skyHD(R) * fres;
        col = mix(col * col * 1.15, col, 0.55);
        col += vec3(1.0, 0.92, 0.85) * pow(max(dot(R, uSun.xyz), 0.0), 1400.0) * 4.0 * step(0.0, uSun.w);
        col = mix(col, skyHD(vec3(V.x, 0.0015, V.z)), smoothstep(220.0, 340.0, dist));
        // Morphing : au-delà du front, le métal devient les ondes (un trait par rangée, sol, brume ; couleurs linéaires
        // de la palette, converties ici), et une ligne de lumière court sur le front.
        float mk = smoothstep(uMorphF - 15.0, uMorphF + 15.0, dist);
        if (mk > 0.0) {
          float sp = ${SP.toFixed(1)}, rr = abs(fract(vW.z / sp + 0.5) - 0.5) * sp, fw = fwidth(vW.z);
          float ln = 1.0 - smoothstep(0.1 + fw * 0.6, 0.1 + fw * 1.6, rr);
          vec3 oc = mix(uGround, mod(floor(vW.z / sp + 0.5), 2.0) < 0.5 ? uA : uB, ln);
          oc = mix(oc, uFog, smoothstep(90.0, 270.0, dist));
          col = mix(col, sRGBTransferOETF(vec4(oc, 1.0)).rgb, mk);
        }
        col += vec3(1.0, 0.93, 0.8) * uMorphOn * exp(-pow((dist - uMorphF) / 5.0, 2.0)) * 0.9;
        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
  _sea.frustumCulled = false;
  // Gouttes de mercure : des billes de chrome qui reflètent le même ciel.
  _drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), new THREE.ShaderMaterial({
    uniforms: U, fog: false,
    vertexShader: 'varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vN; varying vec3 vW; ${SKY_HD}
      void main(){ vec3 V = normalize(vW - cameraPosition), R = reflect(V, normalize(vN)); vec3 c = skyHD(vec3(R.x, abs(R.y) * (R.y < 0.0 ? 0.4 : 1.0), R.z)); gl_FragColor = vec4(c * (R.y < 0.0 ? 0.6 : 1.0), 1.0); }`,
  }), DROP_N);
  _drops.frustumCulled = false;
  for (let i = 0; i < DROP_N; i++) {
    const tg = { kind: 'drone', alive: false, dead: false, pos: new THREE.Vector3(), col: 0xFFC4DE, value: DROP_PTS, t0: -1, x: 0, ahead: 0 };
    tg.onKill = () => { tg.dead = true; };
    chromeTargets.push(tg);
  }
  _crestEv = (cues ?? []).map(c => ({ ...c, tHit: _toT(c.bar, c.beat), zc: -opts.distAtBar(c.bar + ((c.beat ?? 1) - 1) / 4) }));
  // Une goutte toutes les deux temps, de m.55 à m.66 puis de m.133 à m.140.
  _dropT = [...Array.from({ length: 24 }, (_, i) => _toT(55) + i * _bar / 2), ...Array.from({ length: 30 }, (_, i) => _toT(133) + i * _bar / 2)];
  _sky.visible = _sea.visible = _drops.visible = false;
  scene.add(_sky, _sea, _drops);
}

export function resetChrome() { for (const d of chromeTargets) { d.alive = false; d.dead = false; d.t0 = -1; } }

// Retourne true si une vague a touché la sonde.
export function updateChrome(dt, t, b, playerPos) {
  if (!_sky) return false;
  const drop2 = b >= 53 && b < MORPH[1], on = drop2 || (b >= 132 && b < 141);
  _sky.visible = _sea.visible = _drops.visible = on;
  if (!on) { for (const d of chromeTargets) d.alive = false; return false; }
  U.uT.value = t;
  // Au drop 2 : le ciel des ondes (couleurs linéaires de la palette, converties) et le soleil du boss ; à m.132, l'aube.
  for (const k in AUBE) drop2 ? U[k].value.copy(_skyU[k].value).convertLinearToSRGB() : U[k].value.copy(AUBE[k]);
  if (drop2) U.uSun.value.copy(soleilSky.dir).setW(soleilSky.on ? soleilSky.r : -1);
  else U.uSun.value.copy(AUBE_SUN);
  U.uStripes.value = drop2 ? 1 : 0; U.uPos.value = drop2 ? 0 : 1;
  const mu = (b - MORPH[0]) / (MORPH[1] - MORPH[0]);
  U.uMorphOn.value = drop2 && mu >= 0 ? 1 : 0;
  U.uMorphF.value = U.uMorphOn.value ? 380 * (1 - mu) ** 1.4 - 30 * mu : 1e4;
  _sky.position.copy(camera.position);
  _sea.position.set(Math.round(camera.position.x / STEP) * STEP, 0, Math.round(camera.position.z / STEP) * STEP);
  // Les vagues : elles montent pendant la mesure d'avant, retombent juste après le passage.
  // Un emplacement du shader pour quatre vagues qui se suivent : deux au plus se lèvent en même temps.
  let hit = false;
  for (const v of U.uCrest.value) v.w = 0;
  _crestEv.forEach((c, i) => {
    const rise = _ease((t - (c.tHit - _bar)) / (_bar * 0.6)) * (1 - _ease((t - c.tHit - _bar * 0.3) / (_bar * 0.5)));
    if (rise > 0) U.uCrest.value[i % CREST_N].set(c.zc, c.nx, c.w, rise);
    if (!c.done && t >= c.tHit) {
      c.done = true;
      if (Math.abs(playerPos.x - (_swayX(c.zc) + c.nx)) > c.w - 0.5) hit = true;
    }
    if (t < c.tHit - 0.5) c.done = false;
  });
  // Les gouttes : chacune jaillit à son temps, devant, et décrit un arc avant de replonger.
  chromeTargets.forEach((d, i) => {
    const k = _dropT.findLastIndex((x, j) => j % DROP_N === i && x <= t);
    const t0 = k < 0 ? -1 : _dropT[k];
    if (t0 !== d.t0) { d.t0 = t0; d.dead = false; d.x = (Math.random() - 0.5) * 22; d.ahead = 55 + Math.random() * 35; }
    const u = d.t0 < 0 ? 2 : (t - d.t0) / (_bar * 1.2);
    const up = u >= 0 && u < 1 && !d.dead;
    const y = Math.sin(Math.PI * Math.min(1, Math.max(0, u))) * 9 - 0.5;
    d.pos.set(_swayX(playerPos.z) + d.x + (u - 0.5) * 6, y, playerPos.z - d.ahead + u * 12);
    d.alive = up && y > 0.8;
    _drops.setMatrixAt(i, _m4.compose(d.pos, _q, _s.setScalar(up ? 1.3 : 0.0001)));
  });
  _drops.instanceMatrix.needsUpdate = true;
  return hit;
}

export function disposeChrome() {
  for (const o of [_sky, _sea, _drops]) { if (!o) continue; scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
  _sky = _sea = _drops = null; chromeTargets.length = 0; _crestEv = [];
}
