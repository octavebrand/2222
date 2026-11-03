// Flash du passé au monolithe de la forêt (« AN 2301 — BON POUR HABITATION »), v2
// du 20/10 — plus long, découpé en plans, décor plus riche, musique étouffée
// (retour : « décor pauvre, cadrage pauvre, pas vu le chien ») :
//   A. gros plan sur la stèle, l'image grésille, la musique s'étouffe, mélodie sinistre ;
//   B. le monde clignote entre présent et passé, puis bascule : sol nu, ciel rouille ;
//   C. plan large derrière la foule qui marche vers l'horizon : ville en silhouette,
//      cheminées qui fument, pylônes et câbles, souches, poussière qui souffle ;
//   D. travelling à côté de l'enfant et de son chien (« Le chien s'appelait Pluie »,
//      capsule de la même forêt) ;
//   E. les navettes décollent, la caméra suit la première ;
//   F. silence : gros plan sur la silhouette près de la stèle, qui se retourne vers
//      la sonde (deux yeux), glitch ;
//   G. retour au présent, la forêt repousse, la musique revient.
// Le niveau fournit setPast(on) (masque/réaffiche sa végétation) et trees (groupes
// d'arbres, qu'on fait regrandir). Sons : emplacements cine-monolithe-* (public/audio/sfx).
import * as THREE from 'three';
import { scene, camera, terrainMesh_, rr } from '../world.js';
// Relief du niveau courant (la forêt d'une autre graine n'a pas le relief commun de world.js).
import { activeHeightFn as H } from '../levelManager.js';
import { skyMat, ambLight } from '../sky.js';
import { getPlayer } from '../player.js';
import { makeFolkKit, animateWalk } from './pastFolk.js';
import { playTone, playNoise, playSfxOr } from '../audio/sfx.js';
import { audioManager } from '../audio/AudioManager.js';
import { triggerMonologue } from '../monologue.js';
import { MONOLOGUES } from '../dialogues.js';
import { queueCinematic, easeInOut, phase, placeCamera } from './index.js';

// TURN → BACK : le retournement (0,8 s) puis ~2 s de stupeur, face à face (réglage du 20/10).
const FLICKER = 1.6, PAST = 3.0, CHILD = 6.5, LAUNCH = 9.5, LAUNCH2 = 10.6, FREEZE = 12.0, TURN = 12.3,
      BACK = 15.4, END = 17.3;
// Instants où le monde bascule pendant le clignotement (passé sur les indices pairs).
const FLIPS = [1.6, 1.72, 1.95, 2.05, 2.35, 2.46, 2.8];
const CROWD_N = 24;
const PAST_SKY = { top: new THREE.Color(0x7A4A34), mid: new THREE.Color(0xA8683A), bot: new THREE.Color(0xD0905A) };
const PAST_FOG = new THREE.Color(0xB08060), PAST_GROUND = new THREE.Color(0xA08A70), PAST_AMB = new THREE.Color(0xFFB080);

function _shuttle() {
  const g = new THREE.Group();
  const hull = new THREE.MeshPhongMaterial({ color: 0x9A9590, flatShading: true });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.4, 14, 8), hull);
  body.position.y = 7;
  g.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.8, 5, 8), hull);
  nose.position.y = 16.5;
  g.add(nose);
  for (const a of [0, 2.1, 4.2]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4, 2.2), hull);
    fin.position.set(Math.cos(a) * 2.4, 2, Math.sin(a) * 2.4);
    fin.rotation.y = -a;
    g.add(fin);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(1.8, 9, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xFFAA44, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
  flame.rotation.x = Math.PI;
  flame.position.y = -4.5;
  flame.visible = false;
  g.add(flame);
  return { g, flame };
}

// Décor du passé, rangé dans un groupe affiché seulement quand on y est.
function _pastDecor(mono, d, side) {
  const g = new THREE.Group(), smokers = [];
  const dark = new THREE.MeshLambertMaterial({ color: 0x3A2E28, flatShading: true });
  const at = (along, lateral) => mono.clone().addScaledVector(d, along).addScaledVector(side, lateral);
  // Ville en silhouette : en arc autour de la stèle, sur toute la largeur du plan
  // large (en ligne droite, les bords sortaient du plan lointain de la caméra, 250 u).
  // Deux rangées : une proche et sombre, une lointaine plus haute, voilée par le brouillard.
  const ring = (angle, r) => mono.clone().addScaledVector(d.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, angle), r);
  const rows = [{ n: 70, r: [140, 165], h: [14, 55], spread: 1.35 }, { n: 60, r: [185, 215], h: [40, 95], spread: 1.25 }];
  const city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), dark, rows.reduce((a, r) => a + r.n, 0));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  let k = 0;
  for (const row of rows) for (let i = 0; i < row.n; i++) {
    const a = -row.spread + (2 * row.spread) * (i + Math.random() * 0.7) / row.n;
    const p = ring(a, rr(...row.r)), h = rr(...row.h);
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, a + rr(-0.1, 0.1));
    sc.set(rr(7, 18), h, rr(7, 16));
    m4.compose(new THREE.Vector3(p.x, H(p.x, p.z) + h / 2 - 2, p.z), q, sc);
    city.setMatrixAt(k++, m4);
  }
  city.frustumCulled = false;
  g.add(city);
  // Cheminées qui fument.
  for (const ang of [-1.0, -0.55, -0.15, 0.3, 0.7, 1.1]) {
    const h = rr(48, 72), p = ring(ang, rr(128, 140));
    const c = new THREE.Mesh(new THREE.CylinderGeometry(2, 3, h, 8), dark);
    c.position.set(p.x, H(p.x, p.z) + h / 2, p.z);
    g.add(c);
    smokers.push(new THREE.Vector3(p.x, H(p.x, p.z) + h, p.z));
  }
  // Pylônes et câbles, en ligne vers l'horizon.
  const tops = [];
  const steel = new THREE.MeshLambertMaterial({ color: 0x4A4440 });
  for (let i = 0; i < 6; i++) {
    const p = at(12 + i * 26, 22 - i * 3), y = H(p.x, p.z);
    const pylon = new THREE.Group();
    for (const [x, z] of [[-.9, -.9], [.9, -.9], [-.9, .9], [.9, .9]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(.18, 14, .18), steel);
      leg.position.set(x * 0.6, 7, z * 0.6);
      leg.rotation.set(-z * 0.06, 0, x * 0.06);
      pylon.add(leg);
    }
    const arm = new THREE.Mesh(new THREE.BoxGeometry(7, .25, .25), steel);
    arm.position.y = 13;
    pylon.add(arm);
    pylon.position.set(p.x, y, p.z);
    pylon.lookAt(p.x + side.x, y, p.z + side.z);
    g.add(pylon);
    tops.push(new THREE.Vector3(p.x, y + 13, p.z));
  }
  const wire = [];
  for (let i = 0; i < tops.length - 1; i++) {
    for (let s = 0; s < 8; s++) {
      const a = tops[i].clone().lerp(tops[i + 1], s / 8), b = tops[i].clone().lerp(tops[i + 1], (s + 1) / 8);
      a.y -= Math.sin(Math.PI * s / 8) * 2.2; b.y -= Math.sin(Math.PI * (s + 1) / 8) * 2.2; // caténaire
      wire.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)),
    new THREE.LineBasicMaterial({ color: 0x2A2420 })));
  // Souches : ce qui restait des arbres.
  const stumpMat = new THREE.MeshLambertMaterial({ color: 0x5A4A3C, flatShading: true });
  for (let i = 0; i < 40; i++) {
    const p = mono.clone().add(new THREE.Vector3(rr(-45, 45), 0, rr(-45, 45)));
    const h = rr(0.4, 1.6);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(rr(.2, .35), rr(.35, .6), h, 6), stumpMat);
    s.position.set(p.x, H(p.x, p.z) + h / 2 - 0.1, p.z);
    s.rotation.set(rr(-.15, .15), rr(0, 6), rr(-.15, .15));
    g.add(s);
  }
  // Tapis de brouillard au ras du sol : trois nappes qui épousent le relief et
  // dérivent avec le vent, à des hauteurs et vitesses différentes. Texture de taches
  // douces générée une fois (les nappes la partagent).
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const cx = c.getContext('2d');
  cx.fillStyle = 'rgba(255,255,255,0.55)'; cx.fillRect(0, 0, 256, 256); // fond uni : nappe continue, taches en relief léger
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 18 + Math.random() * 46;
    for (const [ox, oy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]]) { // raccord pour la répétition
      const gr = cx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      cx.fillStyle = gr; cx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const fogLayers = [];
  for (const [h, op, speed] of [[0.1, 0.95, 1.6], [0.4, 0.7, 2.4], [0.8, 0.4, 3.3]]) {
    const geo = new THREE.PlaneGeometry(140, 140, 56, 56).rotateX(-Math.PI / 2);
    const pa = geo.attributes.position;
    // Opacité par sommet : pleine près de la stèle, nulle au bord (pas d'arête nette à l'horizon).
    const al = new Float32Array(pa.count * 4);
    for (let i = 0; i < pa.count; i++) {
      const x = mono.x + pa.getX(i), z = mono.z + pa.getZ(i);
      const k = Math.min(1, Math.max(0, 2 - Math.hypot(x - mono.x, z - mono.z) / 35)); // plein sur 35 u, nul au bord
      pa.setXYZ(i, x, H(x, z) + h, z);
      al.set([1, 1, 1, k * k], i * 4);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(al, 4));
    const map = tex.clone(); map.needsUpdate = true; map.repeat.set(3, 3);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, color: 0xE0B890, vertexColors: true, transparent: true, opacity: op, depthWrite: false }));
    m.frustumCulled = false;
    g.add(m);
    fogLayers.push({ map, speed });
  }
  // Poussière qui souffle en travers.
  const N = 700, dp = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const p = mono.clone().add(new THREE.Vector3(rr(-60, 60), 0, rr(-60, 60)));
    dp.set([p.x, H(p.x, p.z) + rr(0.2, 7), p.z], i * 3);
  }
  const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dp, 3)),
    new THREE.PointsMaterial({ color: 0xC8A07A, size: 0.18, transparent: true, opacity: 0.7, depthWrite: false }));
  dust.frustumCulled = false;
  g.add(dust);
  return { g, smokers, dust, mono, fogLayers, fogDir: side };
}

export function queueMonolithFlashback({ monolith, setPast, trees }) {
  let rest, mono, d, side, n, saved, overlay, decor, fov0;
  let fx = [], walkers = [], child, dog, turner, shuttles = [], smoke = [], past = false, nextChimney = 0;
  let camA, camB, camC, camD, look;
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3();
  const add = o => { scene.add(o); fx.push(o); return o; };
  let folk, turnerVisor;

  function setPastState(on) {
    if (past === on) return;
    past = on;
    setPast(on);
    decor.g.visible = on;
    for (const w of [...walkers, turner, dog]) w.g.visible = on;
    for (const sh of shuttles) sh.g.visible = on;
    for (const s of smoke) s.puff.visible = on;
  }

  function glitch(level) {
    overlay.style.opacity = level ? String(Math.min(1, level * (0.5 + Math.random() * 0.5))) : '0';
    overlay.style.transform = level ? `translate(${(Math.random() - 0.5) * 30 * level}px, ${(Math.random() - 0.5) * 8 * level}px)` : 'none';
    overlay.style.filter = level ? `hue-rotate(${Math.random() * 360}deg)` : 'none';
  }

  function puff(p, color, size) {
    const m = add(new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6),
      new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false })));
    m.position.copy(p);
    m.visible = past;
    return m;
  }

  function sinisterMelody() {
    playSfxOr('cine-monolithe-melodie', () => {
      playTone(55, { dur: 10, vol: 0.07, type: 'sawtooth', to: 52, cutoff: 260 }); // bourdon
      // Descente chromatique sur un triton, notes doublées légèrement fausses.
      [220, 207.7, 196, 155.6, 185, 174.6, 146.8, 138.6].forEach((f, i) => setTimeout(() => {
        playTone(f, { dur: 1.3, vol: 0.06, type: 'triangle' });
        playTone(f * 1.012, { dur: 1.3, vol: 0.04, type: 'sine' });
      }, 400 + i * 1250));
    });
  }

  queueCinematic({
    key: 'monolithe-foret', duration: END, replay: true,
    start(r) {
      rest = r;
      fov0 = camera.fov;
      const p = getPlayer().position;
      mono = monolith.position.clone();
      d = new THREE.Vector3(mono.x - p.x, 0, mono.z - p.z);
      if (d.lengthSq() < 0.01) d.set(0, 0, -1);
      d.normalize();
      n = d.clone().negate();
      side = new THREE.Vector3(-d.z, 0, d.x);
      const up = y => new THREE.Vector3(0, y, 0);
      // Hauteur prise sur le sol réel : sur une pente, la base de la stèle ne suffit
      // pas et la caméra passait sous le terrain (on voyait le ciel par en dessous).
      const onGround = (v, h) => v.setY(H(v.x, v.z) + h);
      camA = onGround(mono.clone().addScaledVector(n, 2.6).addScaledVector(side, 0.7), 1.6);
      camB = onGround(mono.clone().addScaledVector(d, -8).addScaledVector(side, 5), 1.4);
      camC = onGround(mono.clone().addScaledVector(side, -7).addScaledVector(d, -2), 1.3);
      look = mono.clone().add(up(1.6));
      saved = { fogColor: scene.fog.color.clone(), near: scene.fog.near, far: scene.fog.far, ground: terrainMesh_.material.color.clone() };

      decor = _pastDecor(mono, d, side);
      add(decor.g).visible = false;
      folk = makeFolkKit();
      for (let i = 0; i < CROWD_N; i++) {
        const w = folk.person({ scale: i % 6 === 5 ? rr(0.55, 0.7) : rr(0.9, 1.1), bag: Math.random() < 0.5 });
        w.at = mono.clone().addScaledVector(d, rr(-12, 26)).addScaledVector(side, rr(-20, 20));
        w.speed = rr(1.1, 1.8);
        add(w.g).visible = false;
        walkers.push(w);
      }
      // L'enfant et son chien : devant la caméra du travelling.
      child = folk.person({ scale: 0.58 });
      child.at = mono.clone().addScaledVector(side, -4).addScaledVector(d, 1);
      child.speed = 1.3;
      add(child.g).visible = false;
      walkers.push(child);
      dog = folk.dog();
      add(dog.g).visible = false;
      // Celle qui se retournera : immobile près de la stèle, regard vers l'horizon ; sa
      // visière, éteinte, s'allume quand elle regarde la sonde.
      turnerVisor = new THREE.MeshBasicMaterial({ color: 0x1A3A42 });
      turner = folk.person({ visorMat: turnerVisor });
      turner.g.position.copy(mono).addScaledVector(side, 1.6).setY(H(mono.x + side.x * 1.6, mono.z + side.z * 1.6));
      turner.g.lookAt(turner.g.position.clone().add(d));
      add(turner.g).visible = false;
      camD = onGround(turner.g.position.clone().addScaledVector(n, 3.4).addScaledVector(side, 0.3), 2.2);

      for (const [k, at] of [[-1, LAUNCH], [1, LAUNCH2]]) {
        const sh = _shuttle();
        const sp = mono.clone().addScaledVector(d, 82).addScaledVector(side, k * 22);
        sh.g.scale.setScalar(1.6);
        sh.g.position.set(sp.x, H(sp.x, sp.z), sp.z);
        sh.y0 = sh.g.position.y; sh.at = at;
        add(sh.g).visible = false;
        shuttles.push(sh);
      }

      overlay = document.createElement('div');
      Object.assign(overlay.style, { position: 'fixed', inset: '0', zIndex: '9000', pointerEvents: 'none', opacity: '0',
        mixBlendMode: 'screen',
        background: 'repeating-linear-gradient(0deg, rgba(255,255,255,.09) 0 1px, transparent 1px 3px), linear-gradient(90deg, rgba(255,0,60,.22), transparent 25%, transparent 75%, rgba(0,200,255,.22))' });
      document.body.appendChild(overlay);
      triggerMonologue(MONOLOGUES.l1_archive_debut);
      audioManager.setMuffle(1, 2.5);
      playSfxOr('cine-monolithe-glitch', () => playNoise(2500, { dur: 1.2, vol: 0.09, q: 3 }));
      sinisterMelody();
    },
    update(t, dt) {
      const crossed = at => t - dt < at && t >= at;
      const frozen = t >= FREEZE;

      // Bascule : clignotements, puis le passé tient jusqu'au retour.
      if (t < PAST) {
        const i = FLIPS.filter(f => t >= f).length;
        setPastState(i > 0 && i % 2 === 1 || t >= FLIPS[FLIPS.length - 1]);
        if (FLIPS.some(f => crossed(f))) playNoise(1800, { dur: 0.08, vol: 0.08, q: 2 });
      }
      if (crossed(BACK)) {
        setPastState(false);
        for (const tr of trees) tr.userData.regrow = Math.random() * 0.6;
        playSfxOr('cine-monolithe-retour', () => playNoise(600, { dur: 1.4, vol: 0.08, to: 200, q: 1 }));
        audioManager.setMuffle(0, 2.5);
      }
      if (t >= BACK) for (const tr of trees) tr.scale.setScalar(Math.max(0.02, easeInOut(phase(t, BACK + (tr.userData.regrow ?? 0), BACK + 1.2))));

      // Ambiance du passé : ciel, brouillard, sol, lumière (réécrits chaque image par sky.js).
      if (past) {
        skyMat.uniforms.topColor.value.copy(PAST_SKY.top);
        skyMat.uniforms.midColor.value.copy(PAST_SKY.mid);
        skyMat.uniforms.botColor.value.copy(PAST_SKY.bot);
        scene.fog.color.copy(PAST_FOG);
        scene.fog.near = 15; scene.fog.far = 230;
        terrainMesh_.material.color.copy(PAST_GROUND);
        ambLight.color.lerp(PAST_AMB, 0.6);
      } else {
        scene.fog.color.copy(saved.fogColor);
        scene.fog.near = saved.near; scene.fog.far = saved.far;
        terrainMesh_.material.color.copy(saved.ground);
      }

      // Foule : marche vers l'horizon jusqu'au gel (tout se fige, en pleine foulée).
      const walkT = Math.min(t, FREEZE);
      walkers.forEach((w, i) => {
        const walked = (walkT - FLICKER) * w.speed;
        const x = w.at.x + d.x * walked, z = w.at.z + d.z * walked;
        const ph = walkT * 4.2 * w.speed + i;
        w.g.position.set(x, H(x, z) + Math.abs(Math.sin(ph)) * 0.05, z);
        w.g.lookAt(x + d.x, w.g.position.y, z + d.z);
        animateWalk(w, ph);
      });
      const c = child.g.position;
      const dx = c.x + side.x * 1.1, dz = c.z + side.z * 1.1;
      const dph = walkT * 9;
      dog.g.position.set(dx, H(dx, dz) + Math.abs(Math.sin(dph)) * 0.08, dz);
      // Le chien trottine à côté de l'enfant, puis tourne la tête vers la caméra.
      const dogLook = t > 8.6 && t < 9.4 ? camera.position : new THREE.Vector3(dx + d.x, 0, dz + d.z);
      dog.g.lookAt(dogLook.x, dog.g.position.y, dogLook.z);
      animateWalk(dog, dph);
      // Le retournement : son inquiétant (sub qui s'effondre, grappe dissonante à un
      // demi-ton, souffle filtré, sifflement aigu).
      if (crossed(TURN)) playSfxOr('cine-monolithe-retournement', () => {
        playTone(55, { dur: 2.6, vol: 0.28, type: 'sine', to: 31 });
        playTone(311.1, { dur: 2.2, vol: 0.05, type: 'sawtooth', to: 293.7, cutoff: 900 });
        playTone(329.6, { dur: 2.2, vol: 0.05, type: 'sawtooth', to: 311.1, cutoff: 900 });
        playTone(466.2, { dur: 2.0, vol: 0.035, type: 'triangle', to: 440 });
        playNoise(700, { dur: 1.8, vol: 0.09, to: 160, q: 5 });
        playTone(2400, { dur: 1.7, vol: 0.012, type: 'sine', to: 2750 });
      });
      if (t >= TURN) {
        const u = easeInOut(phase(t, TURN, TURN + 0.8)), tp = turner.g.position;
        const dir = d.clone().lerp(new THREE.Vector3(camera.position.x - tp.x, 0, camera.position.z - tp.z).normalize(), u);
        turner.g.lookAt(tp.x + dir.x, tp.y, tp.z + dir.z);
        turnerVisor.color.setHex(0x1A3A42).lerp(new THREE.Color(0x6FF0FF), phase(t, TURN + 0.5, TURN + 0.9));
      }

      // Décor vivant : poussière qui souffle, cheminées qui fument, navettes.
      if (past && !frozen) {
        for (const f of decor.fogLayers) { f.map.offset.x += decor.fogDir.x * dt * f.speed * 0.004; f.map.offset.y -= decor.fogDir.z * dt * f.speed * 0.004; }
        const arr = decor.dust.geometry.attributes.position.array;
        for (let i = 0; i < arr.length; i += 3) {
          arr[i] += side.x * dt * 9; arr[i + 2] += side.z * dt * 9;
          if ((arr[i] - decor.mono.x) * side.x + (arr[i + 2] - decor.mono.z) * side.z > 60) { arr[i] -= side.x * 120; arr[i + 2] -= side.z * 120; }
        }
        decor.dust.geometry.attributes.position.needsUpdate = true;
        if (t >= nextChimney) { // une bouffée par cheminée toutes les 0,3 s
          nextChimney = t + 0.3;
          for (const s of decor.smokers) smoke.push({ puff: puff(s, 0x4A4038, 3), born: t, drift: 3 });
        }
      }
      for (const sh of shuttles) {
        if (crossed(sh.at)) {
          sh.flame.visible = true;
          playSfxOr('cine-monolithe-decollage', () => playNoise(90, { dur: 3.5, vol: 0.22, q: 0.6 }));
        }
        if (t >= sh.at && !frozen) {
          const u = t - sh.at;
          sh.g.position.y = sh.y0 + u * u * 7;
          sh.flame.scale.y = 1 + Math.sin(t * 30) * 0.15;
          if (t >= (sh.nextPuff ?? 0)) {
            sh.nextPuff = t + 0.08;
            smoke.push({ puff: puff(sh.g.position.clone().add(new THREE.Vector3(rr(-1, 1), -3, rr(-1, 1))), 0x8A8078, 2.2), born: t, drift: 0.5 });
          }
        }
      }
      smoke = smoke.filter(s => {
        if (t - s.born < 5) return true;
        scene.remove(s.puff); s.puff.geometry.dispose(); s.puff.material.dispose();
        fx.splice(fx.indexOf(s.puff), 1);
        return false;
      });
      for (const s of smoke) {
        const age = t - s.born;
        s.puff.scale.setScalar(1 + age * 1.2);
        s.puff.material.opacity = Math.max(0, 0.55 * (1 - age / 5));
        if (!frozen) { s.puff.position.y += dt * 2; s.puff.position.addScaledVector(side, dt * s.drift); }
      }

      // Grésillement : au début, aux clignotements, au regard (fort).
      // Pendant la stupeur : un coup fort quand la visière s'allume, un grain léger qui tient,
      // puis une montée juste avant la coupure.
      glitch(t < FLICKER ? 0.5 : t < PAST ? 0.9
           : t >= TURN + 0.6 && t < TURN + 0.9 ? 1
           : t >= TURN + 0.9 && t < BACK - 0.4 ? 0.18
           : t >= BACK - 0.4 && t < BACK ? 1
           : t >= BACK && t < BACK + 0.3 ? 0.6 : 0);
      if (crossed(FREEZE)) { audioManager.fadeOut(0.4); playSfxOr('cine-monolithe-regard', () => playNoise(3200, { dur: 1.6, vol: 0.05, q: 6 })); }

      // Plans.
      let shake = 0;
      if (t < PAST) {                                   // A–B : vers la stèle
        const k = easeInOut(phase(t, 0, FLICKER));
        pos.lerpVectors(rest.pos, camA, k);
        tgt.lerpVectors(rest.look, look, k);
      } else if (t < CHILD) {                           // C : plan large, grue qui monte
        const k = easeInOut(phase(t, PAST, CHILD));
        pos.copy(camB).add(new THREE.Vector3(0, 5 * k, 0)).addScaledVector(d, 3 * k);
        tgt.copy(mono).addScaledVector(d, 100).add(new THREE.Vector3(0, 10 - 4 * k, 0));
      } else if (t < LAUNCH) {                          // D : travelling avec l'enfant et le chien
        const cp = child.g.position;
        pos.copy(cp).addScaledVector(side, 3.2).addScaledVector(d, -0.8).add(new THREE.Vector3(0, 1.1, 0));
        tgt.copy(cp).addScaledVector(side, 0.5).addScaledVector(d, 1.2).add(new THREE.Vector3(0, 0.7, 0));
      } else if (t < FREEZE) {                          // E : décollage, on lève les yeux
        const sh = shuttles[0].g.position;
        pos.copy(camC);
        tgt.copy(sh).add(new THREE.Vector3(0, 8, 0));
        shake = 0.18 * (1 - phase(t, LAUNCH + 1.5, FREEZE));
      } else if (t < BACK) {                            // F : la silhouette se retourne
        // Lente avancée, puis approche presque imperceptible pendant la stupeur.
        const k = easeInOut(phase(t, FREEZE, TURN + 0.8)) + 0.5 * phase(t, TURN + 0.8, BACK);
        pos.copy(camD).addScaledVector(n, -1.0 * k);
        tgt.copy(turner.g.position).add(new THREE.Vector3(0, 1.95, 0)); // la visière
      } else {                                          // G : retour
        const k = easeInOut(phase(t, BACK + 0.2, END));
        pos.lerpVectors(camA, rest.pos, k);
        tgt.lerpVectors(look, rest.look, k);
      }
      if (shake) { pos.x += (Math.random() - 0.5) * shake; pos.y += (Math.random() - 0.5) * shake; }
      camera.fov = THREE.MathUtils.lerp(camera.fov, t >= FREEZE && t < BACK ? 52 : t >= PAST && t < CHILD ? 85 : fov0, 1 - Math.exp(-dt * 2.5));
      camera.updateProjectionMatrix();
      placeCamera(pos, tgt);
    },
    end() {
      setPastState(false);
      for (const tr of trees) tr.scale.setScalar(1);
      scene.fog.color.copy(saved.fogColor);
      scene.fog.near = saved.near;
      scene.fog.far = saved.far;
      terrainMesh_.material.color.copy(saved.ground);
      camera.fov = fov0;
      camera.updateProjectionMatrix();
      audioManager.setMuffle(0, 1.5);
      for (const f of decor.fogLayers) f.map.dispose(); // material.dispose() ne libère pas ses textures
      for (const o of fx) { scene.remove(o); o.traverse(c => { c.geometry?.dispose(); c.material?.dispose(); }); }
      fx = []; walkers = []; shuttles = []; smoke = [];
      overlay?.remove();
      triggerMonologue(MONOLOGUES.l1_archive_fin);
    },
  });
}
