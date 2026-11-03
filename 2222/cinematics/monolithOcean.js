// Flash du passé au monolithe de l'océan (« ALERTE SECHERESSE — NIVEAU -6M »), v3 : la mer
// s'était retirée, le fond était à sec. Ce que montre la stèle à l'image : le chalutier dont
// l'épave dort aujourd'hui dans le niveau (wreck.js), neuf, échoué de la veille, avec ce qu'on a
// laissé autour ; derrière lui, le port, qui n'existe que dans ce flash (harbor.js) ; personne. Plans :
//   A. gros plan sur la stèle, l'image grésille, la musique s'étouffe ;
//   B. la caméra se tourne vers l'épave d'aujourd'hui, toujours au présent : on comprend qu'on est
//      exactement au même endroit ;
//   C. un seul travelling latéral, lent, regard fixe, qui s'arrête quand le bateau est au centre de
//      l'image ; le monde clignote entre présent et passé l'épave dans le cadre, puis bascule (plus de
//      vie, sable, ciel blafard, bateau neuf, port) ;
//   D. à l'arrêt, un long dézoom dévoile le port derrière le bateau, dont la lanterne, seule lumière encore
//      allumée, vacille et s'éteint ; le plan s'attarde ;
//   E. le même clignotement qu'à l'aller ramène le présent, la caméra toujours sur l'épave, la musique
//      revient ; on s'y attarde encore, puis la caméra rentre doucement vers le joueur.
// L'épave est celle du niveau (même endroit, même sens) : le niveau fournit setPast(on) (masque sa
// vie marine et l'épave vieillie). Sons : emplacements cine-secheresse-* (+ ceux du flash de la forêt).
import * as THREE from 'three';
import { scene, camera, renderer } from '../world.js';
import { activeHeightFn as H } from '../levelManager.js';
import { skyMat, ambLight, clouds } from '../sky.js';
import { getPlayer } from '../player.js';
import { stashPortals } from '../portals.js';
import { playTone, playNoise, playSfxOr } from '../audio/sfx.js';
import { audioManager } from '../audio/AudioManager.js';
import { triggerMonologue } from '../monologue.js';
import { MONOLOGUES } from '../dialogues.js';
import { makeFishingBoat, poseBoat, makeSandMounds } from '../wreck.js';
import { makeHarbor } from '../harbor.js';
import { queueCinematic, easeInOut, phase, placeCamera } from './index.js';

const CLOSE = 1.3, TURN_END = 3.4, TRAVEL_STOP = 12.2, ZOOM_END = 18.4, FLIP1 = 19.6, GLIDE0 = 22.0, END = 24.6;
// Instants où le monde bascule pendant le clignotement (passé sur les indices pairs) : le
// travelling est déjà lancé, l'épave dans le cadre. À PAST_T le passé tient jusqu'au clignotement
// de retour (mêmes instants relatifs, à FLIP1), qui rend le présent à BACK.
const FLIP0 = 4.2;
const BLINK = [0, 0.12, 0.35, 0.45, 0.75, 0.86, 1.2];
const FLIPS = BLINK.map(f => FLIP0 + f), UNFLIPS = BLINK.map(f => FLIP1 + f);
const PAST_T = FLIPS[FLIPS.length - 1], BACK = UNFLIPS[UNFLIPS.length - 1];
const PAST_SKY = { top: new THREE.Color(0x8FB0C8), mid: new THREE.Color(0xD9CBA4), bot: new THREE.Color(0xF2E3BF) };
const PAST_FOG = new THREE.Color(0xE6D6B0), PAST_AMB = new THREE.Color(0xFFE8C0);
// Point de vue : à côté de la stèle, en plongée (au moins EYE_UP au-dessus de la base du bateau, plus haut si le
// relief le cache) ; focale longue (le bateau est à 15-30 u). Le travelling glisse vers la lanterne, qui est au
// centre de l'image quand elle passe. La caméra glisse de PRE u jusqu'à ce que le bateau soit au centre de l'image,
// s'arrête, puis dézoome (FOV_IN → FOV_OUT) : le port, derrière le bateau, apparaît peu à peu, et la lanterne s'éteint.
const EYE = 2.3, EYE_UP = 6, FOV_IN = 32, FOV_OUT = 54, PRE = 8;
const soft = u => u * u * (3 - 2 * u);   // départ et arrivée en douceur, vitesse presque constante entre les deux

export function queueOceanMonolith({ monolith, setPast, wreck }) {
  let rest, mono, d, side, saved, overlay, decor, fov0, boat, harbor, past = false, boatC, hdg, flank, lanternT;
  let camA, camV, look, aim, R, S, pEnd, tEnd, fx = [];
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3();
  const add = o => { scene.add(o); fx.push(o); return o; };
  const travel = t => soft(phase(t, TURN_END, TRAVEL_STOP));
  const zoom = t => easeInOut(phase(t, TRAVEL_STOP, ZOOM_END));
  // Un portail en travers de la vue ruinerait le plan (ils ne respectent pas le couloir réservé). Ils
  // disparaissent pendant le gros plan de la stèle et reviennent avec le présent.
  let stashed = false;
  const stash = on => { if (stashed !== on) { stashed = on; stashPortals(on); } };

  function setPastState(on) {
    if (past === on) return;
    past = on;
    setPast(on);
    decor.visible = on;
    harbor.group.visible = on;
    getPlayer().visible = !on; // l'observatrice n'était pas là
    for (const c of clouds) c.visible = !on;
  }
  function glitch(level) {
    overlay.style.opacity = level ? String(Math.min(1, level * (0.5 + Math.random() * 0.5))) : '0';
    overlay.style.transform = level ? `translate(${(Math.random() - 0.5) * 30 * level}px, ${(Math.random() - 0.5) * 8 * level}px)` : 'none';
    overlay.style.filter = level ? `hue-rotate(${Math.random() * 360}deg)` : 'none';
  }

  queueCinematic({
    key: 'monolithe-ocean', duration: END, replay: true,
    start(r) {
      rest = r;
      fov0 = camera.fov;
      const pp = getPlayer().position;
      mono = monolith.position.clone();
      d = new THREE.Vector3(mono.x - pp.x, 0, mono.z - pp.z);
      if (d.lengthSq() < 0.01) d.set(0, 0, -1);
      d.normalize();
      side = new THREE.Vector3(-d.z, 0, d.x);
      saved = { near: scene.fog.near, far: scene.fog.far };

      const { spot } = wreck;
      hdg = spot.hdg;
      decor = new THREE.Group();
      add(decor).visible = false;
      // Le chalutier d'avant : même endroit, même sens que l'épave du niveau, mais neuf.
      boat = makeFishingBoat();
      const by = poseBoat(boat.g, spot, H);
      boatC = new THREE.Vector3(spot.x, by, spot.z);
      decor.add(boat.g, makeSandMounds(spot, H, 0xA89068, 7, 1.2));
      // Le port n'existe que dans le flash du passé : construit ici, à la fin du chemin il est libéré.
      harbor = makeHarbor({ from: mono, to: boatC, H });
      harbor.setPast(true);
      harbor.group.visible = false;
      const toMono = new THREE.Vector3(mono.x - spot.x, 0, mono.z - spot.z).normalize();
      // Le travelling longe le flanc tourné vers la stèle (d'où l'on vient).
      flank = new THREE.Vector3(-hdg.z, 0, hdg.x);
      if (flank.dot(toMono) < 0) flank.negate();

      // Filets en tas, tonneaux, caisses, bouées : ce qu'on a laissé sur place.
      const net = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.SphereGeometry(1.4, 9, 6)),
        new THREE.LineBasicMaterial({ color: 0x6E6450 }));
      net.scale.set(1.8, 0.45, 1.3);
      const nx = spot.x + hdg.x + flank.x * 4.4, nz = spot.z + hdg.z + flank.z * 4.4;
      net.position.set(nx, H(nx, nz) + 0.15, nz); net.rotation.y = 0.6;
      decor.add(net);
      const props = [[0x3E6E8E, 'barrel', -2.5, 5.2], [0xA8442E, 'barrel', -3.3, 6.1], [0x8A7A5E, 'crate', 3.2, 5.6],
                     [0x8A7A5E, 'crate', 4.2, 6.4], [0xD04A32, 'buoy', 0.5, 7.2], [0xE8E2D2, 'buoy', 6.5, 4.3], [0xD04A32, 'buoy', -6.5, 3.8]];
      for (const [color, kind, alongB, out] of props) {
        const x = spot.x + hdg.x * alongB + flank.x * out, z = spot.z + hdg.z * alongB + flank.z * out;
        const geom = kind === 'barrel' ? new THREE.CylinderGeometry(0.4, 0.4, 0.9, 9) : kind === 'crate' ? new THREE.BoxGeometry(0.9, 0.7, 0.9)
          : new THREE.SphereGeometry(0.42, 8, 6);
        const m = new THREE.Mesh(geom, new THREE.MeshLambertMaterial({ color, flatShading: true }));
        m.position.set(x, H(x, z) + (kind === 'buoy' ? 0.12 : 0.4), z);
        m.rotation.set(kind === 'barrel' ? Math.PI / 2 * (alongB < -3 ? 1 : 0) : 0, alongB * 2, kind === 'crate' ? 0.15 : 0);
        decor.add(m);
      }
      // Poissons échoués : un InstancedMesh pour les corps, un pour les queues.
      const FISH = 30, fb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 6, 4), new THREE.MeshLambertMaterial({ color: 0xB9BDB8, flatShading: true }), FISH);
      const ft = new THREE.InstancedMesh(new THREE.ConeGeometry(0.22, 0.5, 4), new THREE.MeshLambertMaterial({ color: 0x9AA09C, flatShading: true }), FISH);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), s3 = new THREE.Vector3();
      for (let i = 0; i < FISH; i++) {
        const a = Math.random() * Math.PI * 2, rr2 = 3 + Math.random() * 12;
        const x = spot.x + Math.cos(a) * rr2, z = spot.z + Math.sin(a) * rr2, ang = Math.random() * Math.PI * 2, len = 0.5 + Math.random() * 0.5;
        const y = H(x, z) + 0.07;
        q.setFromEuler(new THREE.Euler(0, ang, Math.PI / 2 * (Math.random() < 0.5 ? 1 : 0.15)));
        m4.compose(new THREE.Vector3(x, y, z), q, s3.set(len, 0.22 * len + 0.04, 0.2 * len + 0.04));
        fb.setMatrixAt(i, m4);
        qy.setFromEuler(new THREE.Euler(Math.PI / 2, ang, 0));
        m4.compose(new THREE.Vector3(x - Math.sin(ang) * len * 0.62, y, z - Math.cos(ang) * len * 0.62), qy, s3.set(len, len, len));
        ft.setMatrixAt(i, m4);
      }
      decor.add(fb, ft);
      // Poussière qui souffle en travers.
      const N = 600, dp = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        const x = mono.x + (Math.random() - 0.5) * 120, z = mono.z + (Math.random() - 0.5) * 120;
        dp.set([x, H(x, z) + 0.2 + Math.random() * 6, z], i * 3);
      }
      const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dp, 3)),
        new THREE.PointsMaterial({ color: 0xD8C49A, size: 0.16, transparent: true, opacity: 0.7, depthWrite: false }));
      dust.frustumCulled = false;
      decor.add(dust);
      decor.userData.dust = dust;

      camA = mono.clone().addScaledVector(d, -2.6).addScaledVector(side, 0.7);
      camA.y = H(camA.x, camA.z) + 1.6;
      look = mono.clone().setY(H(mono.x, mono.z) + 1.6);
      // B : on se tourne vers l'épave depuis la stèle (camV, un peu en retrait). C : même regard, la caméra
      // glisse de côté vers la lanterne ; le sens est celui qui l'y mène, la course s'arrête à la lanterne.
      const w = new THREE.Vector3(boatC.x - mono.x, 0, boatC.z - mono.z).normalize();   // stèle → épave
      const pw = new THREE.Vector3(w.z, 0, -w.x);
      if (pw.dot(camA.clone().sub(mono)) < 0) pw.negate();                                // du côté d'où l'on vient
      camV = mono.clone().addScaledVector(w, -3.5).addScaledVector(pw, 2.8);              // à côté de la stèle, pas derrière : elle ne barre pas le regard
      camV.y = H(camV.x, camV.z) + EYE;
      aim = boatC.clone().setY(boatC.y + 1.4);
      boat.g.updateMatrixWorld(true);
      const lanternW = boat.lantern.clone().applyMatrix4(boat.g.matrixWorld);
      const toBoat = new THREE.Vector3(boatC.x - camV.x, 0, boatC.z - camV.z).normalize();
      R = new THREE.Vector3(toBoat.z, 0, -toBoat.x);
      if (R.dot(lanternW.clone().sub(camV)) < 0) R.negate();
      S = PRE;                                         // la course s'arrête quand le bateau est au centre de l'image
      camV.addScaledVector(R, -PRE);                   // elle commence PRE u avant ; le regard suit (aim)
      aim.addScaledVector(R, -PRE);
      // Hauteur du travelling : en plongée sur le bateau, et assez haut pour que le relief ne le cache jamais
      // (essayé au départ, au milieu et à la fin de la course) ; les dunes de l'océan montent à ±7 u.
      const seen = h => [0, 0.5, 1].every(k => {
        const ex = camV.x + R.x * S * k, ez = camV.z + R.z * S * k, ty = boatC.y + 0.8;
        const len = Math.hypot(boatC.x - ex, boatC.z - ez);
        for (let f = 1 / 16; f * len < len - 7; f += 1 / 16) {   // jusqu'au tertre du bateau, exclu
          if (H(ex + (boatC.x - ex) * f, ez + (boatC.z - ez) * f) > h + (ty - h) * f - 0.5) return false;
        }
        return true;
      });
      let camH = Math.max(boatC.y + EYE_UP, camV.y);
      while (camH < boatC.y + 18 && !seen(camH)) camH += 0.5;
      camV.y = camH;
      lanternT = TRAVEL_STOP + 3.2;                    // la lanterne s'éteint à mi-dézoom, la caméra à l'arrêt
      pEnd = camV.clone().addScaledVector(R, S);       // le plan large où l'on s'attarde, puis d'où la caméra rentre
      tEnd = aim.clone().addScaledVector(R, S);

      overlay = document.createElement('div');
      Object.assign(overlay.style, { position: 'fixed', inset: '0', zIndex: '9000', pointerEvents: 'none', opacity: '0',
        mixBlendMode: 'screen',
        background: 'repeating-linear-gradient(0deg, rgba(255,255,255,.09) 0 1px, transparent 1px 3px), linear-gradient(90deg, rgba(255,0,60,.22), transparent 25%, transparent 75%, rgba(0,200,255,.22))' });
      document.body.appendChild(overlay);
      triggerMonologue(MONOLOGUES.l4_archive_debut);
      audioManager.setMuffle(1, 2.5);
      playSfxOr('cine-monolithe-glitch', () => playNoise(2500, { dur: 1.2, vol: 0.09, q: 3 }));
      playSfxOr('cine-secheresse-melodie', () => {
        playTone(49, { dur: 9, vol: 0.07, type: 'sawtooth', to: 46, cutoff: 240 });  // bourdon
        [196, 185, 164.8, 146.8].forEach((f, i) => setTimeout(() => playTone(f, { dur: 2.2, vol: 0.05, type: 'triangle' }), 500 + i * 2200));
      });
    },
    update(t, dt) {
      const crossed = at => t - dt < at && t >= at;

      stash(t >= CLOSE - 0.2 && t < END - 0.5);
      // Bascule : 7 clignotements à l'aller (le passé tient après), les mêmes au retour (le présent tient après).
      // Sans mémoire de l'instant d'avant : Échap saute à la fin et retombe au présent.
      setPastState(FLIPS.filter(f => t >= f).length % 2 === 1 && UNFLIPS.filter(f => t >= f).length % 2 === 0);
      if ([...FLIPS, ...UNFLIPS].some(f => crossed(f))) playNoise(1800, { dur: 0.08, vol: 0.08, q: 2 });
      if (crossed(PAST_T)) playSfxOr('cine-secheresse-vent', () => playNoise(500, { dur: 16, vol: 0.05, to: 900, q: 0.6 }));
      if (crossed(PAST_T + 2.5) || crossed(lanternT + 1.2)) playSfxOr('cine-secheresse-craquement', () => {
        playTone(95, { dur: 1.1, vol: 0.09, type: 'sawtooth', to: 70, cutoff: 400 });
        playNoise(300, { dur: 0.9, vol: 0.05, to: 160, q: 4 });
      });
      if (crossed(FLIP1)) playSfxOr('cine-monolithe-glitch', () => playNoise(2500, { dur: 1.2, vol: 0.09, q: 3 }));
      if (crossed(BACK)) {
        playSfxOr('cine-monolithe-retour', () => playNoise(600, { dur: 1.4, vol: 0.08, to: 200, q: 1 }));
        audioManager.setMuffle(0, 2.5);
      }

      // Ambiance du passé : ciel, brouillard, lumière (réécrits chaque image par sky.js).
      if (past) {
        skyMat.uniforms.topColor.value.copy(PAST_SKY.top);
        skyMat.uniforms.midColor.value.copy(PAST_SKY.mid);
        skyMat.uniforms.botColor.value.copy(PAST_SKY.bot);
        scene.fog.color.copy(PAST_FOG);
        scene.fog.near = 22; scene.fog.far = 150;
        renderer.setClearColor(PAST_FOG);
        ambLight.color.lerp(PAST_AMB, 0.6);
      } else {
        scene.fog.near = saved.near; scene.fog.far = saved.far;
      }

      // Décor vivant : poussière, lanterne qui vacille puis s'éteint pour de bon.
      if (past) {
        const arr = decor.userData.dust.geometry.attributes.position.array;
        for (let i = 0; i < arr.length; i += 3) {
          arr[i] += side.x * dt * 8; arr[i + 2] += side.z * dt * 8;
          if ((arr[i] - mono.x) * side.x + (arr[i + 2] - mono.z) * side.z > 60) { arr[i] -= side.x * 120; arr[i + 2] -= side.z * 120; }
        }
        decor.userData.dust.geometry.attributes.position.needsUpdate = true;
        const k = t - lanternT, on = k < 0 || (k < 0.55 && Math.sin(k * 38) > 0);
        boat.bulbMat.color.setHex(on ? 0xFFC070 : 0x2A2420);
        boat.halo.visible = on;
        boat.halo.material.opacity = 0.55 + 0.25 * Math.sin(t * 3.1) + (k > -0.4 && k < 0 ? (Math.random() - 0.5) * 0.5 : 0);
      }
      if (crossed(lanternT)) playSfxOr('cine-secheresse-lanterne', () => {
        [0, 0.12, 0.3].forEach(dl => setTimeout(() => playTone(1800, { dur: 0.04, vol: 0.05, type: 'square' }), dl * 1000));
        setTimeout(() => playTone(120, { dur: 1.2, vol: 0.08, type: 'sine', to: 55 }), 500);
      });

      glitch(t < CLOSE ? 0.5 : t >= FLIP0 && t < PAST_T || t >= FLIP1 && t < BACK ? 0.9 : t >= FLIP1 - 0.4 && t < FLIP1 ? 0.5 : 0);

      // Plans.
      let fov = fov0;
      if (t < CLOSE) {                                  // A : vers la stèle
        const k = easeInOut(phase(t, 0, CLOSE));
        pos.lerpVectors(rest.pos, camA, k);
        tgt.lerpVectors(rest.look, look, k);
      } else if (t < TURN_END) {                        // B : on se tourne vers l'épave, au présent
        const k = easeInOut(phase(t, CLOSE, TURN_END));
        pos.lerpVectors(camA, camV, k);
        tgt.lerpVectors(look, aim, k);
        fov = FOV_IN;
      } else if (t < GLIDE0) {                          // C : travelling latéral, regard fixe, puis long dézoom à l'arrêt ; le plan large dure
        const s = S * travel(t);
        pos.copy(camV).addScaledVector(R, s);
        tgt.copy(aim).addScaledVector(R, s);
        fov = THREE.MathUtils.lerp(FOV_IN, FOV_OUT, zoom(t));
      } else {                                          // D : la caméra rentre doucement du plan large vers le joueur
        const k = easeInOut(phase(t, GLIDE0, END));
        pos.lerpVectors(pEnd, rest.pos, k);
        tgt.lerpVectors(tEnd, rest.look, k);
        fov = THREE.MathUtils.lerp(FOV_OUT, fov0, k);
      }
      camera.fov = THREE.MathUtils.lerp(camera.fov, fov, 1 - Math.exp(-dt * 2.5));
      camera.updateProjectionMatrix();
      pos.y = Math.max(pos.y, H(pos.x, pos.z) + 0.7);   // jamais sous le relief
      placeCamera(pos, tgt);
    },
    end() {
      harbor.dispose();
      stash(false);
      setPastState(false);
      getPlayer().visible = true;
      scene.fog.near = saved.near;
      scene.fog.far = saved.far;
      camera.fov = fov0;
      camera.updateProjectionMatrix();
      audioManager.setMuffle(0, 1.5);
      for (const o of fx) { scene.remove(o); o.traverse(c => { c.geometry?.dispose(); c.material?.map?.dispose(); c.material?.dispose(); }); }
      fx = [];
      overlay?.remove();
      triggerMonologue(MONOLOGUES.l4_archive_fin);
    },
  });
}
