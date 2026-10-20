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
import { scene, camera, H } from '../world.js';
import { setDayTime, CYCLE } from '../sky.js';
import { getPlayer, setProbeDim, snapCameraRestPose } from '../player.js';
import { npcs } from '../npc.js';
import { playTone, playNoise, playSfxOr } from '../audio/sfx.js';
import { audioManager } from '../audio/AudioManager.js';
import { triggerMonologue } from '../monologue.js';
import { MONOLOGUES } from '../dialogues.js';
import { LV } from '../levelIds.js';
import { getForestTrees } from '../levels/forest.js';
import { stashPortals } from '../portals.js';
import { queueCinematic, easeInOut, phase, placeCamera } from './index.js';

const STAR = 0.8, FALL = 1.5, IMPACT = 8.0, WALL = 8.25, THICK = 8.9, PULSES = [9.6, 10.15, 10.7],
      CLEAR = 11.0, CLEARED = 16.5, LIT = 13.4, BACK = 16.6, END = 18.5;
const LEAN_R = 42, SPARK_N = 600, SPARK_LIFE = 1.6;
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

export function queueArrival() {
  // Avant le chargement de la forêt : fog0, lu dans start(), doit déjà être celui du matin.
  setDayTime(ARRIVAL_DAY);
  let rest, p0, ground, from, groundCam, farCam, skyLook, fov0, fog0;
  let black, dust, meteor, plasma, sparks, sparkI = 0, waves = [], leans = [], fx = [], shake = 0;
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), mpos = new THREE.Vector3();
  const add = o => { scene.add(o); fx.push(o); return o; };
  const glow = (geo, color, opacity) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  const meteorAt = t => mpos.lerpVectors(from, p0.clone().setY(ground + 0.9), Math.pow(phase(t, FALL, IMPACT), 1.35));

  queueCinematic({
    key: 'arrivee', level: LV.FOREST, duration: END,
    start() {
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

      meteor = add(glow(new THREE.IcosahedronGeometry(0.9, 1), 0xFFFFFF, 1));
      plasma = glow(new THREE.SphereGeometry(2.4, 16, 12), 0xFFAA55, 0.35);
      meteor.add(plasma);
      meteor.visible = false;
      // Traînée : étincelles semées à chaque image derrière l'étoile, qui s'éteignent
      // (additif : une couleur ramenée vers le noir disparaît). Taille en pixels, lisible
      // de loin comme de près.
      const sp = new Float32Array(SPARK_N * 3).fill(-9999), sc = new Float32Array(SPARK_N * 3);
      sparks = add(new THREE.Points(new THREE.BufferGeometry()
        .setAttribute('position', new THREE.BufferAttribute(sp, 3)).setAttribute('color', new THREE.BufferAttribute(sc, 3)),
        new THREE.PointsMaterial({ size: 7, sizeAttenuation: false, vertexColors: true, transparent: true,
          blending: THREE.AdditiveBlending, depthWrite: false })));
      sparks.frustumCulled = false;
      sparks.userData.born = new Float32Array(SPARK_N).fill(-99);

      black = document.createElement('div');
      Object.assign(black.style, { position: 'fixed', inset: '0', background: '#000', zIndex: '9000', pointerEvents: 'none',
        opacity: '1', transition: 'opacity 1.2s ease' });
      // Mur de poussière : plein écran (le ciel ignore le brouillard de la scène), plus dense au centre.
      dust = document.createElement('div');
      Object.assign(dust.style, { position: 'fixed', inset: '0', zIndex: '8999', pointerEvents: 'none', opacity: '0',
        background: 'radial-gradient(ellipse at 50% 58%, rgb(236,224,198) 0%, rgb(214,196,160) 55%, rgb(176,156,122) 100%)' });
      document.body.append(dust, black);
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
        if (t >= FALL) {
          const P = sparks.geometry.attributes.position.array, born = sparks.userData.born;
          for (let k = 0; k < 6; k++) {
            const j = sparkI++ % SPARK_N;
            P.set([mpos.x + (Math.random() - 0.5) * 1.5, mpos.y + (Math.random() - 0.5) * 1.5, mpos.z + (Math.random() - 0.5) * 1.5], j * 3);
            born[j] = t;
          }
          sparks.geometry.attributes.position.needsUpdate = true;
        }
        // Taille apparente tenue tant qu'elle est loin : vue du sol à 300 u, la vraie taille
        // n'était qu'un pixel. Elle reprend sa taille réelle en approchant.
        const far = Math.max(1, farCam.distanceTo(mpos) / 45);
        meteor.scale.setScalar((t < FALL ? phase(t, STAR, FALL) : 1) * far);
        const u = phase(t, FALL, IMPACT);
        plasma.scale.setScalar(1 + Math.sin(t * 25) * 0.1);
        // Grue sur l'arc : la caméra s'élève lentement en gardant la même visée (elle plonge
        // en montant) ; à la fin, le regard accompagne la descente vers la clairière.
        pos.copy(farCam).y += CRANE * easeInOut(phase(t, 0, IMPACT - 0.2));
        tgt.lerpVectors(skyLook, p0.clone().setY(ground + 4), easeInOut(phase(t, IMPACT - 2.2, IMPACT - 0.2)));
        camera.fov = 74;
        shake = 0.25 * Math.pow(u, 3);
        if (crossed(STAR)) playSfxOr('cine-arrivee-approche', () => playTone(45, { dur: 2, vol: 0.15, type: 'sawtooth', to: 70, cutoff: 300 }));
        if (crossed(FALL)) playSfxOr('cine-arrivee-chute', () => {
          playTone(60, { dur: IMPACT - FALL, vol: 0.13, type: 'sawtooth', to: 380, cutoff: 1500 });
          playNoise(250, { dur: IMPACT - FALL, vol: 0.12, to: 3500, q: 0.8 });
        });
      }

      // 2. Impact.
      if (crossed(IMPACT)) {
        meteor.visible = false;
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
        const wall = easeInOut(phase(t, WALL, THICK)) * settle(CLEAR, CLEARED - 1.5);
        const haze = easeInOut(phase(t, WALL, THICK)) * settle(CLEAR + 0.4, CLEARED);
        const beat = PULSES.find(b => t >= b && t < b + 0.35);
        const glowK = beat !== undefined ? 1 - phase(t, beat, beat + 0.35) : 0;
        dust.style.opacity = String(0.96 * wall); // une ombre de la forêt reste devinable
        dust.style.filter = `brightness(${1 + 0.45 * glowK})`;
        scene.fog.color.copy(fog0.color).lerp(DUST, haze);
        // Distance de visibilité interpolée en géométrique : en linéaire, tout le paysage
        // revenait d'un coup dans les derniers instants.
        scene.fog.near = fog0.near * (1 - haze);
        scene.fog.far  = 5 * Math.pow(fog0.far / 5, 1 - haze);
        setProbeDim(1 - phase(t, LIT - 0.4, LIT + 0.3), 9 * glowK);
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

      // Étincelles : blanches à la naissance, virent à l'orange et s'éteignent.
      if (sparks) {
        const C = sparks.geometry.attributes.color.array, born = sparks.userData.born;
        for (let j = 0; j < SPARK_N; j++) {
          const k = Math.max(0, 1 - (t - born[j]) / SPARK_LIFE);
          C[j * 3] = k; C[j * 3 + 1] = k * (0.55 + 0.45 * k); C[j * 3 + 2] = k * k * 0.8;
        }
        sparks.geometry.attributes.color.needsUpdate = true;
      }

      if (shake > 0.005) {
        pos.x += (Math.random() - 0.5) * shake; pos.y += (Math.random() - 0.5) * shake * 0.6; pos.z += (Math.random() - 0.5) * shake;
        if (t >= IMPACT) shake *= Math.exp(-dt * 2.2);
      }
      // Jamais sous le relief : sur une pente, une hauteur prise au point d'impact passait sous le sol.
      pos.y = Math.max(pos.y, H(pos.x, pos.z) + 0.8);
      placeCamera(pos, tgt);
      camera.updateProjectionMatrix();
    },
    end() {
      stashPortals(false);
      const pl = getPlayer();
      pl.visible = true;
      pl.position.y = ground;
      setProbeDim(0);
      camera.fov = fov0;
      camera.updateProjectionMatrix();
      scene.fog.color.copy(fog0.color);
      scene.fog.near = fog0.near;
      scene.fog.far = fog0.far;
      audioManager.release(2); // Échap : la musique arrive quand même
      for (const l of leans) l.tr.quaternion.copy(l.q0);
      for (const o of fx) { scene.remove(o); o.traverse(c => { c.geometry?.dispose(); c.material?.dispose(); }); }
      fx = []; waves = []; leans = [];
      black?.remove(); dust?.remove();
      triggerMonologue(MONOLOGUES.l1_arrival, 'l1_arrival');
    },
  });
}
