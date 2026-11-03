// Arrivée de la sonde (nouvelle partie, forêt), v3 du 20/10 :
//   1. depuis le sol, au bord de la clairière : une étoile s'allume dans le ciel et
//      fond sur la forêt, traînée derrière elle — longue chute (~6,5 s), la caméra la
//      suit du regard (la poursuite caméra embarquée de la v2 a été jugée moins forte) ;
//   2. impact : flash, triple onde de choc, les arbres ploient puis se redressent ;
//   3. un mur de poussière envahit l'image — brouillard total plutôt qu'un nuage de
//      bouffées (retour : « ridicule ») ; trois battements de la sonde le font luire ;
//   4. la poussière s'estompe lentement : la forêt réapparaît, puis la sonde, qui s'allume ;
//   5. la caméra se place derrière elle ; le monologue d'arrivée suit (end).
// Sons : emplacements nommés (public/audio/sfx/cine-arrivee-*.mp3), sinon placeholder.
import * as THREE from 'three';
import { scene, camera, renderer } from '../world.js';
// Relief du niveau (la forêt y ajoute le cratère) : celui de world.js n'en sait rien.
import { activeHeightFn as H, currentLevel } from '../levelManager.js';
import { setDayTime, CYCLE } from '../sky.js';
import { getPlayer, setProbeDim, setProbeHeat, snapCameraRestPose } from '../player.js';
import { npcs } from '../npc.js';
import { playTone, playNoise, playSfxOr } from '../audio/sfx.js';
import { audioManager } from '../audio/AudioManager.js';
import { triggerMonologue } from '../monologue.js';
import { MONOLOGUES } from '../dialogues.js';
import { LV } from '../levelIds.js';
import { getForestTrees, formCrater, CRATER } from '../levels/forest.js';
import { stashPortals } from '../portals.js';
import { queueCinematic, easeInOut, phase, placeCamera } from './index.js';

const STAR = 0.8, FALL = 1.5, IMPACT = 8.0, WALL = 8.25, THICK = 8.9, PULSES = [9.6, 10.15, 10.7],
      CLEAR = 11.5, WALL_GONE = 16.5, LIT = 13.4, BACK = 16.6, END = 18.5;
// La poussière ne retombe pas d'un coup : une brume reste quand on reprend la main (HAZE_END)
// et se lève pendant AFTER_FOG s ; la sonde sort incandescente (HEAT_END à la fin de la
// cinématique) et finit de refroidir en AFTER_HEAT s. Avant, on la retrouvait intacte dans
// une forêt dégagée et on cherchait encore « le truc tombé du ciel ».
const HAZE_END = 0.4, HEAT_END = 0.6, AFTER_FOG = 30, AFTER_HEAT = 22;
const SMOKE_N = 120, GROUND_EMBERS = 36;
const LEAN_R = 42, TRAIL_N = 48, TRAIL_T = 1.4, EMBER_N = 220, EMBER_LIFE = 1.1;
const DUST = new THREE.Color(0xD6C4A0);
// Matinée : le ciel défile aussi sous le menu principal, on pouvait commencer l'histoire en pleine nuit.
const ARRIVAL_DAY = 0.23 * CYCLE;

// Caméras au sol calées sur la forêt de la graine par défaut (forest.js defaultSeed = 1) :
// tirées au hasard dans une forêt aléatoire, elles finissaient parfois dans un temple.
// La lointaine reprend un point de vue choisi en jeu (sonde en 35.9, -11.2, θ 1.86 : caméra
// de jeu derrière elle) ; la proche, du même côté de la clairière, pour que la coupe à
// l'impact ne retourne pas le plan. Sur le côté de la trajectoire : de face, l'étoile fonçait
// droit sur l'objectif et cachait sa propre traînée. Changer la graine → recaler ces plans.
const FAR_CAM = { x: 42.3, z: -13.1, up: 4.1 }, GROUND_CAM = { x: 23.2, z: -6.2, up: 1.8 }; // up : au-dessus du relief
const SKY_PITCH = 0.28, SKY_RIGHT = 0.2; // visée du plan lointain : élévation (rad), décalage vers l'arrivée de l'étoile
const CRANE = 6; // montée de la caméra lointaine pendant la chute (u) — visée fixe, donc elle plonge en montant
const _groundCam = c => new THREE.Vector3(c.x, H(c.x, c.z) + c.up, c.z);

// Halo doux (dégradé radial), pour la tête de l'étoile et les braises.
function _glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// Traînée : ruban face caméra. uv.x = 0 à la tête → 1 au bout de la queue, uv.y = ±1 aux bords.
// Cœur blanc, gaine orange, queue qui vire au rouge et s'éteint (additif : le noir ne se voit pas).
const TRAIL_MAT = () => new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float uTime; varying vec2 vUv;
    void main() {
      float a = vUv.x, r = abs(vUv.y);
      float body = pow(1.0 - a, 1.6) * pow(1.0 - r, 2.2);
      float core = pow(1.0 - a, 3.0) * pow(1.0 - r, 7.0);
      float shimmer = 0.85 + 0.15 * sin(a * 38.0 - uTime * 24.0);
      vec3 col = mix(vec3(1.0, 0.95, 0.8), vec3(1.0, 0.42, 0.08), smoothstep(0.0, 0.3, a));
      col = mix(col, vec3(0.8, 0.15, 0.1), smoothstep(0.3, 1.0, a));
      gl_FragColor = vec4(col * body * shimmer * 1.3 + vec3(core), 1.0);
    }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
});

// Fumée et vapeur : points à taille (monde) et couleur + alpha par particule, bords doux.
const SMOKE_MAT = () => new THREE.ShaderMaterial({
  uniforms: { uHalfH: { value: 400 } },
  vertexShader: `attribute float aSize; attribute vec4 aColor; uniform float uHalfH; varying vec4 vColor;
    void main() {
      vColor = aColor;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = aSize * projectionMatrix[1][1] * uHalfH / -mv.z;
    }`,
  fragmentShader: `varying vec4 vColor;
    void main() {
      float a = smoothstep(1.0, 0.0, length(gl_PointCoord - 0.5) * 2.0);
      gl_FragColor = vec4(vColor.rgb, vColor.a * a * a);
    }`,
  transparent: true, depthWrite: false,
});

// Le cratère qui fume : fumée qui monte du fond, vapeur qui monte de la sonde, braises au sol.
// update(dt, heat, sonde) : heat (0..1) règle débits et éclat.
function _craterFx(c) {
  const tex = _glowTexture();
  const P = new Float32Array(SMOKE_N * 3).fill(-9999), C = new Float32Array(SMOKE_N * 4), S = new Float32Array(SMOKE_N);
  const V = new Float32Array(SMOKE_N * 3), age = new Float32Array(SMOKE_N).fill(99), life = new Float32Array(SMOKE_N).fill(1);
  const size0 = new Float32Array(SMOKE_N), steam = new Uint8Array(SMOKE_N);
  const smoke = new THREE.Points(new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(P, 3)).setAttribute('aColor', new THREE.BufferAttribute(C, 4))
    .setAttribute('aSize', new THREE.BufferAttribute(S, 1)), SMOKE_MAT());
  smoke.frustumCulled = false;
  const EP = new Float32Array(GROUND_EMBERS * 3), EC = new Float32Array(GROUND_EMBERS * 3), ph = new Float32Array(GROUND_EMBERS);
  for (let i = 0; i < GROUND_EMBERS; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * CRATER.r * 0.65, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
    EP.set([x, H(x, z) + 0.06, z], i * 3);
    ph[i] = Math.random() * 6.3;
  }
  const embers = new THREE.Points(new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(EP, 3)).setAttribute('color', new THREE.BufferAttribute(EC, 3)),
    new THREE.PointsMaterial({ map: tex, size: 0.5, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(smoke, embers);
  let next = 0, accSmoke = 0, accSteam = 0, time = 0;
  const emit = (x, y, z, isSteam) => {
    const j = next++ % SMOKE_N;
    P.set([x, y, z], j * 3);
    V.set([0.25 + (Math.random() - 0.5) * 0.3, isSteam ? 1.2 + Math.random() * 0.6 : 0.6 + Math.random() * 0.5, 0.1 + (Math.random() - 0.5) * 0.3], j * 3);
    age[j] = 0; life[j] = isSteam ? 2.5 + Math.random() : 5 + Math.random() * 3;
    size0[j] = isSteam ? 0.6 + Math.random() * 0.5 : 1.6 + Math.random() * 1.4; steam[j] = isSteam ? 1 : 0;
  };
  return {
    update(dt, heat, probe) {
      time += dt;
      accSmoke += dt * 14 * Math.min(1, heat * 1.6);
      for (; accSmoke >= 1; accSmoke--) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * CRATER.r * 0.7, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
        emit(x, H(x, z) + 0.2, z, false);
      }
      accSteam += dt * 10 * heat;
      for (; accSteam >= 1; accSteam--) emit(probe.x + (Math.random() - 0.5) * 0.6, probe.y + 0.9 + (Math.random() - 0.5) * 0.4, probe.z + (Math.random() - 0.5) * 0.6, true);
      for (let j = 0; j < SMOKE_N; j++) {
        if (age[j] >= life[j]) { C[j * 4 + 3] = 0; continue; }
        age[j] += dt;
        for (let k = 0; k < 3; k++) P[j * 3 + k] += V[j * 3 + k] * dt;
        const u = Math.min(1, age[j] / life[j]), g = steam[j] ? 0.92 : 0.66;
        C.set([g, g * 0.97, g * 0.92, (steam[j] ? 0.5 : 0.22) * Math.min(1, age[j] / 0.5) * (1 - u)], j * 4);
        S[j] = size0[j] * (1 + age[j] * (steam[j] ? 0.9 : 0.45));
      }
      for (let i = 0; i < GROUND_EMBERS; i++) {
        const k = heat * (0.55 + 0.45 * Math.sin(time * 7 + ph[i]));
        EC.set([k, k * 0.45, k * 0.12], i * 3);
      }
      smoke.material.uniforms.uHalfH.value = renderer.domElement.height / 2;
      for (const a of ['position', 'aColor', 'aSize']) smoke.geometry.attributes[a].needsUpdate = true;
      embers.geometry.attributes.color.needsUpdate = true;
    },
    idle: () => age.every((a, j) => a >= life[j]),
    dispose() {
      scene.remove(smoke, embers);
      for (const o of [smoke, embers]) { o.geometry.dispose(); o.material.dispose(); }
      tex.dispose();
    },
  };
}

// Suite de la cinématique, une fois la main rendue : la brume se lève, la sonde finit de
// refroidir, le cratère cesse de fumer. Appelée chaque image par main.js, après le ciel.
let _after = null;
export function updateArrivalAftermath(dt) {
  const A = _after;
  if (!A) return;
  const done = () => { A.fx?.dispose(); setProbeHeat(0); _after = null; };
  if (currentLevel !== LV.FOREST) { done(); return; } // le niveau suivant pose son brouillard
  A.t += dt;
  const haze = A.haze0 * Math.pow(1 - Math.min(1, A.t / AFTER_FOG), 1.5);
  const heat = A.heat0 * Math.pow(1 - Math.min(1, A.t / AFTER_HEAT), 1.3);
  scene.fog.color.lerp(DUST, haze);
  scene.fog.near = A.fog0.near * (1 - haze);
  scene.fog.far  = 5 * Math.pow(A.fog0.far / 5, 1 - haze);
  setProbeHeat(heat);
  A.fx?.update(dt, heat, getPlayer().position);
  if (A.t >= AFTER_FOG && A.t >= AFTER_HEAT && (!A.fx || A.fx.idle())) {
    scene.fog.near = A.fog0.near; scene.fog.far = A.fog0.far;
    done();
  }
}

export function queueArrival() {
  // Avant le chargement de la forêt : fog0, lu dans start(), doit déjà être celui du matin.
  setDayTime(ARRIVAL_DAY);
  let rest, p0, ground, from, groundCam, farCam, skyLook, fov0, fog0;
  let black, dust, heart, meteor, halo, glowTex, trail, embers, emberI = 0, waves = [], leans = [], fx = [], shake = 0;
  let impacted = false, cfx = null, lastHaze = 0, lastHeat = 1;
  const scr = new THREE.Vector3();
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), mpos = new THREE.Vector3();
  const add = o => { scene.add(o); fx.push(o); return o; };
  const glow = (geo, color, opacity) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  const pathAt = (t, out) => out.lerpVectors(from, p0.clone().setY(ground + 0.9), Math.pow(phase(t, FALL, IMPACT), 1.35));
  const meteorAt = t => pathAt(t, mpos);
  const tp = Array.from({ length: TRAIL_N + 1 }, () => new THREE.Vector3());
  const td = new THREE.Vector3(), tv = new THREE.Vector3(), ts = new THREE.Vector3();

  queueCinematic({
    key: 'arrivee', level: LV.FOREST, duration: END,
    start() {
      // Rejouée (bouton de dev) pendant la suite d'une précédente : sa fumée ne doit pas rester.
      if (_after) { _after.fx?.dispose(); _after = null; }
      rest = snapCameraRestPose();
      fov0 = camera.fov;
      fog0 = { color: scene.fog.color.clone(), near: scene.fog.near, far: scene.fog.far };
      const pl = getPlayer();
      ground = H(pl.position.x, pl.position.z);
      p0 = new THREE.Vector3(pl.position.x, ground, pl.position.z);
      pl.visible = false;
      setProbeDim(1);
      // Les portails se placent après la forêt, autour de ce qui y est posé : tout changement
      // du niveau les déplace, et l'un d'eux finissait dans le premier plan. Pas encore
      // découverts à l'arrivée : masqués le temps de la cinématique.
      stashPortals(true);
      // Deux caméras au sol : une lointaine pour la chute, une proche pour l'impact.
      // Près du point d'impact, l'étoile arrivait forcément droit sur l'objectif et ne
      // traversait le cadre que dans la dernière seconde ; de loin, elle décrit un long
      // arc dans le ciel, par le travers du champ.
      farCam = _groundCam(FAR_CAM);
      groundCam = _groundCam(GROUND_CAM);
      const view = p0.clone().sub(farCam).setY(0).normalize();
      const right = new THREE.Vector3(-view.z, 0, view.x);
      from = p0.clone().addScaledVector(right, 120).addScaledVector(view, 60).add(new THREE.Vector3(0, 150, 0));
      // Plan fixe, légèrement levé : la clairière dans le bas du cadre, l'arc de l'étoile
      // au-dessus (une caméra qui suivait l'étoile la gardait au centre ; visée au milieu de
      // l'arc, le paysage ne tenait plus qu'en bas de l'image).
      skyLook = p0.clone().addScaledVector(right, SKY_RIGHT * farCam.distanceTo(p0));
      skyLook.y = farCam.y + Math.tan(SKY_PITCH) * farCam.distanceTo(skyLook.clone().setY(farCam.y));
      // La Sphère rouge erre au hasard : on l'écarte du plan (pas de teaser à l'arrivée, choix du 19/10).
      for (const n of npcs) if (n.name === 'Sphère Rouge') {
        n.mesh.position.set(p0.x + (p0.x - groundCam.x) * 2.5, n.mesh.position.y, p0.z + (p0.z - groundCam.z) * 2.5);
        n.targetX = n.mesh.position.x; n.targetZ = n.mesh.position.z;
      }

      // L'étoile est dans le ciel, bien au-delà du brouillard : sans fog: false, elle virait au lilas.
      // Tête : petit noyau blanc et deux halos doux (une sphère pleine faisait une pastille).
      glowTex = _glowTexture();
      meteor = add(glow(new THREE.IcosahedronGeometry(0.55, 1), 0xFFFFFF, 1));
      meteor.material.fog = false;
      const haloMat = (color, opacity) => new THREE.SpriteMaterial({ map: glowTex, color, opacity, transparent: true,
        depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      halo = new THREE.Sprite(haloMat(0xFFD8A0, 1)); halo.scale.setScalar(5.5); meteor.add(halo);
      const aura = new THREE.Sprite(haloMat(0xFFA040, 0.28)); aura.scale.setScalar(12); meteor.add(aura);
      meteor.visible = false;
      // Traînée : ruban reconstruit à chaque image le long de la trajectoire, qui est calculée et
      // non simulée — la position à t − Δ se retrouve exactement (des étincelles semées une à une
      // faisaient un pointillé de carrés).
      const tPos = new Float32Array((TRAIL_N + 1) * 6), tUv = new Float32Array((TRAIL_N + 1) * 4), tIdx = [];
      for (let i = 0; i <= TRAIL_N; i++) {
        tUv.set([i / TRAIL_N, -1, i / TRAIL_N, 1], i * 4);
        if (i < TRAIL_N) tIdx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      trail = add(new THREE.Mesh(new THREE.BufferGeometry()
        .setAttribute('position', new THREE.BufferAttribute(tPos, 3)).setAttribute('uv', new THREE.BufferAttribute(tUv, 2))
        .setIndex(tIdx), TRAIL_MAT()));
      trail.frustumCulled = false;
      trail.visible = false;
      // Braises : quelques points ronds qui se détachent de la tête et retombent.
      const ep = new Float32Array(EMBER_N * 3).fill(-9999), ec = new Float32Array(EMBER_N * 3);
      embers = add(new THREE.Points(new THREE.BufferGeometry()
        .setAttribute('position', new THREE.BufferAttribute(ep, 3)).setAttribute('color', new THREE.BufferAttribute(ec, 3)),
        new THREE.PointsMaterial({ map: glowTex, size: 4.5, sizeAttenuation: false, vertexColors: true, transparent: true,
          blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
      embers.frustumCulled = false;
      embers.userData.born = new Float32Array(EMBER_N).fill(-99);
      embers.userData.vel = new Float32Array(EMBER_N * 3);

      black = document.createElement('div');
      Object.assign(black.style, { position: 'fixed', inset: '0', background: '#000', zIndex: '9000', pointerEvents: 'none',
        opacity: '1', transition: 'opacity 1.2s ease' });
      // Mur de poussière : plein écran (le ciel ignore le brouillard de la scène), plus dense au centre.
      dust = document.createElement('div');
      Object.assign(dust.style, { position: 'fixed', inset: '0', zIndex: '8999', pointerEvents: 'none', opacity: '0',
        background: 'radial-gradient(ellipse at 50% 58%, rgb(236,224,198) 0%, rgb(214,196,160) 55%, rgb(176,156,122) 100%)' });
      // Cœur de l'impact à travers la poussière : une lueur chaude, de la couleur de la tête de
      // l'étoile, qui bat avec la sonde — le lien entre ce qui est tombé et ce qu'on retrouve.
      heart = document.createElement('div');
      Object.assign(heart.style, { position: 'fixed', inset: '0', zIndex: '8999', pointerEvents: 'none', opacity: '0' });
      dust.style.zIndex = '8998';
      document.body.append(dust, heart, black);
      requestAnimationFrame(() => requestAnimationFrame(() => { black.style.opacity = '0'; }));
      audioManager.hold(); // la musique n'arrive qu'à la fin
    },
    update(t, dt) {
      const pl = getPlayer();
      const crossed = at => t - dt < at && t >= at;

      // 1. La chute, vue du sol : l'étoile apparaît, grossit, fond sur la clairière.
      if (t < IMPACT) {
        meteorAt(t);
        meteor.visible = t >= STAR;
        meteor.position.copy(mpos);
        // Taille apparente tenue tant qu'elle est loin : vue du sol à 300 u, la vraie taille
        // n'était qu'un pixel. Elle reprend sa taille réelle en approchant.
        const far = Math.max(1, farCam.distanceTo(mpos) / 45);
        meteor.scale.setScalar((t < FALL ? phase(t, STAR, FALL) : 1) * far);
        const u = phase(t, FALL, IMPACT);
        halo.scale.setScalar(5.5 * (1 + Math.sin(t * 25) * 0.08));
        if (t >= FALL) {
          const E = embers.geometry.attributes.position.array, V = embers.userData.vel, born = embers.userData.born;
          for (let k = 0; k < 2; k++) {
            const j = emberI++ % EMBER_N, sp = 2.5 * far;
            E.set([mpos.x, mpos.y, mpos.z], j * 3);
            V.set([(Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp], j * 3);
            born[j] = t;
          }
        }
        // Grue sur l'arc : la caméra s'élève lentement en gardant la même visée (elle plonge
        // en montant) ; à la fin, le regard accompagne la descente vers la clairière.
        pos.copy(farCam).y += CRANE * easeInOut(phase(t, 0, IMPACT - 0.2));
        tgt.lerpVectors(skyLook, p0.clone().setY(ground + 4), easeInOut(phase(t, IMPACT - 2.2, IMPACT - 0.2)));
        camera.fov = 74;
        shake = 0.25 * Math.pow(u, 3);
        // Ruban : échantillons de la trajectoire sur les TRAIL_T dernières secondes, élargis
        // perpendiculairement à la fois à la trajectoire et au regard ; largeur suivant la
        // taille apparente de la tête, effilée vers la queue.
        trail.visible = t > FALL;
        if (trail.visible) {
          for (let i = 0; i <= TRAIL_N; i++) pathAt(Math.max(FALL, t - TRAIL_T * i / TRAIL_N), tp[i]);
          const P = trail.geometry.attributes.position.array;
          for (let i = 0; i <= TRAIL_N; i++) {
            td.subVectors(tp[Math.max(0, i - 1)], tp[Math.min(TRAIL_N, i + 1)]);
            tv.subVectors(tp[i], pos);
            if (td.lengthSq() > 1e-8) ts.crossVectors(td, tv).normalize();
            const w = 2.6 * Math.max(1, tv.length() / 45) * (1 - 0.8 * i / TRAIL_N);
            P.set([tp[i].x - ts.x * w, tp[i].y - ts.y * w, tp[i].z - ts.z * w, tp[i].x + ts.x * w, tp[i].y + ts.y * w, tp[i].z + ts.z * w], i * 6);
          }
          trail.geometry.attributes.position.needsUpdate = true;
          trail.material.uniforms.uTime.value = t;
        }
        if (crossed(STAR)) playSfxOr('cine-arrivee-approche', () => playTone(45, { dur: 2, vol: 0.15, type: 'sawtooth', to: 70, cutoff: 300 }));
        if (crossed(FALL)) playSfxOr('cine-arrivee-chute', () => {
          playTone(60, { dur: IMPACT - FALL, vol: 0.13, type: 'sawtooth', to: 380, cutoff: 1500 });
          playNoise(250, { dur: IMPACT - FALL, vol: 0.12, to: 3500, q: 0.8 });
        });
      }

      // 2. Impact.
      if (crossed(IMPACT)) {
        meteor.visible = false;
        trail.visible = false;
        impacted = true;
        formCrater(); // sous le flash et la poussière : il ne devait pas se voir avant
        ground = H(p0.x, p0.z); p0.y = ground;
        cfx = _craterFx(p0);
        pl.visible = true;
        pl.position.y = ground;
        shake = 2.4;
        camera.fov = 92;
        black.style.transition = 'none'; black.style.background = '#FFFBF2'; black.style.opacity = '1';
        requestAnimationFrame(() => { black.style.transition = 'opacity .5s ease-out'; black.style.opacity = '0'; });
        playSfxOr('cine-arrivee-impact', () => {
          playNoise(110, { dur: 1.4, vol: 0.4, q: 0.6 });
          playTone(60, { dur: 1.6, vol: 0.35, type: 'sine', to: 22 });
          playTone(140, { dur: 0.5, vol: 0.2, type: 'square', to: 40, cutoff: 600 });
        });
        playSfxOr('cine-arrivee-poussiere', () => playNoise(260, { dur: 5, vol: 0.08, to: 120, q: 0.8, delay: 0.3 }));
        for (let i = 0; i < 3; i++) {
          const w = add(glow(new THREE.RingGeometry(0.85, 1, 72), 0xFFF0D8, 0));
          w.rotation.x = -Math.PI / 2;
          w.position.copy(p0).setY(ground + 0.15 + i * 0.05);
          waves.push({ w, t0: IMPACT + i * 0.12 });
        }
        for (const tr of getForestTrees()) {
          const off = tr.position.clone().sub(p0); off.y = 0;
          const dist = off.length();
          if (dist < 2 || dist > LEAN_R) continue;
          const axis = new THREE.Vector3(off.z, 0, -off.x).normalize(); // perpendiculaire : couche vers l'extérieur
          leans.push({ tr, axis, amp: 0.55 * (1 - dist / LEAN_R), delay: dist / 60, q0: tr.quaternion.clone() });
        }
      }
      if (t >= IMPACT) {
        for (const { w, t0 } of waves) {
          const u = phase(t, t0, t0 + 0.9);
          w.scale.setScalar(1 + 36 * (1 - Math.pow(1 - u, 2)));
          w.material.opacity = t >= t0 && u < 1 ? 0.85 * (1 - u) : 0;
        }
        for (const l of leans) {
          const k = t - IMPACT - l.delay;
          const a = k < 0 ? 0 : l.amp * Math.exp(-k * 1.6) * Math.cos(k * 7);
          l.tr.quaternion.copy(l.q0).premultiply(new THREE.Quaternion().setFromAxisAngle(l.axis, a));
        }

        // 3–4. Le mur de poussière arrive sur la caméra, tient, puis s'estompe lentement ;
        // le brouillard suit en retard, pour que le paysage réapparaisse par plans. Fin en
        // pente douce (1 - u)² : un easeInOut finissait par une coupe trop nette.
        const settle = (a, b) => Math.pow(1 - phase(t, a, b), 2);
        const wall = easeInOut(phase(t, WALL, THICK)) * settle(CLEAR, WALL_GONE);
        const haze = easeInOut(phase(t, WALL, THICK)) * (HAZE_END + (1 - HAZE_END) * settle(CLEAR + 0.4, END));
        const heat = 1 - (1 - HEAT_END) * phase(t, CLEAR, END);
        lastHaze = haze; lastHeat = heat;
        const beat = PULSES.find(b => t >= b && t < b + 0.35);
        const glowK = beat !== undefined ? 1 - phase(t, beat, beat + 0.35) : 0;
        dust.style.opacity = String(0.96 * wall); // une ombre de la forêt reste devinable
        dust.style.filter = `brightness(${1 + 0.45 * glowK}) sepia(${0.3 * glowK})`;
        heart.style.opacity = String(wall * (0.5 + 0.5 * glowK));
        cfx?.update(dt, heat, p0);
        if (crossed(CLEAR)) playSfxOr('cine-arrivee-refroidissement', () => playNoise(3200, { dur: 7, vol: 0.035, to: 1800, q: 0.6 }));
        scene.fog.color.copy(fog0.color).lerp(DUST, haze);
        // Distance de visibilité interpolée en géométrique : en linéaire, tout le paysage
        // revenait d'un coup dans les derniers instants.
        scene.fog.near = fog0.near * (1 - haze);
        scene.fog.far  = 5 * Math.pow(fog0.far / 5, 1 - haze);
        setProbeDim(1 - phase(t, LIT - 0.4, LIT + 0.3), 9 * glowK);
        setProbeHeat(heat);
        for (const b of PULSES) if (crossed(b)) playSfxOr('cine-arrivee-battement', () => {
          playTone(110, { dur: 0.3, vol: 0.18, type: 'sine', to: 70 });
          playTone(880, { dur: 0.08, vol: 0.06, type: 'sine' });
        });
        if (crossed(LIT - 0.4)) playSfxOr('cine-arrivee-eveil', () => playTone(330, { dur: 1.2, vol: 0.1, type: 'sine', to: 990 }));
        if (crossed(BACK - 2)) audioManager.release(3); // 2 s avant le retour caméra (réglage du 20/10)

        // Caméra : reste au bord de la clairière, avance doucement pendant que la poussière tombe, puis derrière la sonde.
        camera.fov = THREE.MathUtils.lerp(camera.fov, t < BACK ? 70 : fov0, 1 - Math.exp(-dt * 3));
        const near = p0.clone().add(groundCam.clone().sub(p0).setY(0).setLength(9));
        near.y = Math.max(H(near.x, near.z), ground) + 2;
        if (t < BACK) {
          pos.lerpVectors(groundCam, near, easeInOut(phase(t, IMPACT + 0.5, BACK)));
          tgt.copy(p0).setY(ground + 1.4 + 1.6 * (1 - phase(t, IMPACT, CLEAR)));
        } else {
          const k = easeInOut(phase(t, BACK, END));
          pos.lerpVectors(near, rest.pos, k);
          tgt.lerpVectors(p0.clone().setY(ground + 1.4), rest.look, k);
        }
      }

      // Braises : blanches à la naissance, virent à l'orange en retombant et s'éteignent.
      if (embers) {
        const E = embers.geometry.attributes.position.array, C = embers.geometry.attributes.color.array;
        const V = embers.userData.vel, born = embers.userData.born;
        for (let j = 0; j < EMBER_N; j++) {
          const k = Math.max(0, 1 - (t - born[j]) / EMBER_LIFE);
          if (k > 0) { V[j * 3 + 1] -= 6 * dt; for (let a = 0; a < 3; a++) E[j * 3 + a] += V[j * 3 + a] * dt; }
          C[j * 3] = k; C[j * 3 + 1] = k * (0.5 + 0.5 * k); C[j * 3 + 2] = k * k * 0.7;
        }
        embers.geometry.attributes.position.needsUpdate = true;
        embers.geometry.attributes.color.needsUpdate = true;
      }

      if (shake > 0.005) {
        pos.x += (Math.random() - 0.5) * shake; pos.y += (Math.random() - 0.5) * shake * 0.6; pos.z += (Math.random() - 0.5) * shake;
        if (t >= IMPACT) shake *= Math.exp(-dt * 2.2);
      }
      // Jamais sous le relief : sur une pente, une hauteur prise au point d'impact passait sous le sol.
      pos.y = Math.max(pos.y, H(pos.x, pos.z) + 0.8);
      placeCamera(pos, tgt);
      camera.updateProjectionMatrix();
      if (heart && t >= IMPACT) {
        scr.copy(p0).setY(ground + 0.9).project(camera);
        const x = (scr.x * 0.5 + 0.5) * 100, y = (0.5 - scr.y * 0.5) * 100;
        heart.style.background = scr.z > 1 ? 'none' : `radial-gradient(circle at ${x}% ${y}%, rgba(255,224,170,1) 0, rgba(255,160,70,.7) 6%, rgba(255,110,40,.25) 16%, transparent 34%)`;
      }
    },
    end() {
      stashPortals(false);
      const pl = getPlayer();
      if (!impacted) { // Échap avant l'impact
        formCrater();
        ground = H(p0.x, p0.z); p0.y = ground;
        cfx = _craterFx(p0);
      }
      pl.visible = true;
      pl.position.y = ground;
      setProbeDim(0);
      setProbeHeat(lastHeat);
      camera.fov = fov0;
      camera.updateProjectionMatrix();
      // Brouillard pas rendu tel quel : la suite (updateArrivalAftermath) le lève peu à peu.
      _after = { t: 0, fog0, haze0: lastHaze, heat0: lastHeat, fx: cfx };
      audioManager.release(2); // Échap : la musique arrive quand même
      for (const l of leans) l.tr.quaternion.copy(l.q0);
      for (const o of fx) { scene.remove(o); o.traverse(c => { c.geometry?.dispose(); c.material?.dispose(); }); }
      glowTex?.dispose();
      fx = []; waves = []; leans = [];
      black?.remove(); dust?.remove(); heart?.remove();
      triggerMonologue(MONOLOGUES.l1_arrival, 'l1_arrival');
    },
  });
}
