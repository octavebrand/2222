// Plongée d'arrivée dans l'océan (première venue), qui a remplacé la spirale « en attendant »
// de l'ancien powerLoss.js. La sonde perce la surface, coule, et perd un à un ses trois modules
// (saut, propulsion, planeur). Cause de la panne : non identifiée, voulu — rien dans les
// plans ne l'explique. Plans :
//   A. sous la surface, contre-plongée : la sonde crève le plafond lumineux ;
//   B. travelling autour d'elle pendant la chute : trois pannes, un module éjecté à chaque fois ;
//   C. la caméra attend près du fond, la sonde éteinte coule vers elle, nuage de sédiments ;
//   D. elle se rallume en trois battements, la caméra revient en vue de jeu.
// L'océan n'a pas de graine (décor tiré au hasard à chaque chargement) : rien n'est cadré sur
// le décor, tout est calculé depuis le point d'arrivée. Sons : emplacements cine-plongee-*.
import * as THREE from 'three';
import { scene, camera, renderer } from '../world.js';
import { skyMesh, sunDisc, sunHalo, starsMat, clouds } from '../sky.js';
import { activeHeightFn as H } from '../levelManager.js';
import { getPlayer, setProbeDim, snapCameraRestPose } from '../player.js';
import { npcs } from '../npc.js';
import { playTone, playNoise, playSfxOr } from '../audio/sfx.js';
import { triggerMonologue } from '../monologue.js';
import { MONOLOGUES } from '../dialogues.js';
import { LV } from '../levelIds.js';
import { queueCinematic, easeInOut, phase, placeCamera } from './index.js';

const SURF = 52; // épaisseur d'eau au-dessus du point d'arrivée (u)
// Une panne toutes les 3,6 s : c'est le temps qu'une ligne de voix off met à s'écrire et à s'effacer.
const IMPACT = 1.5, LOSS = [5.0, 8.6, 12.2], FIN = 15.6, TO_C = 13.0, LAND = 18.6,
      PULSES = [19.8, 20.4, 21.0], LIT = 21.6, BACK = 22.6, END = 25.0;
const SHALLOW = new THREE.Color(0x2FA6B8), DEEP = new THREE.Color(0x103A5C);
const SNOW_N = 150, SNOW_BOX = 16, SKY_BACK = LAND + 1.0; // le ciel du niveau revient quand la surface se dissout

const _tex = (draw, w = 64, h = w) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return new THREE.CanvasTexture(c);
};
const glowTex = () => _tex((x, w) => {
  const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, w, w);
});
const bubbleTex = () => _tex((x, w) => {
  x.beginPath(); x.arc(w / 2, w / 2, w / 2 - 4, 0, Math.PI * 2);
  x.fillStyle = 'rgba(255,255,255,0.12)'; x.fill();
  x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 3; x.stroke();
  x.beginPath(); x.arc(w * 0.36, w * 0.34, 4, 0, Math.PI * 2);
  x.fillStyle = 'rgba(255,255,255,0.9)'; x.fill();
});
// Faisceau : fondu en haut (sinon un bord net sous la surface), vers le bas et sur les côtés.
const shaftTex = () => _tex((x, w, h) => {
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.07, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = 'destination-in';
  const s = x.createLinearGradient(0, 0, w, 0);
  s.addColorStop(0, 'rgba(0,0,0,0)'); s.addColorStop(0.5, 'rgba(0,0,0,1)'); s.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = s; x.fillRect(0, 0, w, h);
}, 64, 256);

// Anneau de points dont la couleur s'éteint avec la vie restante (bulles, étincelles). Non additif
// (sédiments : un nuage additif près de la caméra se saturait en blanc), la vie ne fait que les déplacer.
function emitter({ n, size, map, color, life, drag = 0, rise = 0, additive = true }) {
  const pos = new Float32Array(n * 3).fill(-9999), col = new Float32Array(n * 3);
  const vel = new Float32Array(n * 3), born = new Float32Array(n).fill(-99);
  const points = new THREE.Points(new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(pos, 3)).setAttribute('color', new THREE.BufferAttribute(col, 3)),
    new THREE.PointsMaterial({ map, size, sizeAttenuation: true, vertexColors: true, transparent: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, fog: false }));
  points.frustumCulled = false;
  let next = 0;
  return {
    points,
    emit(t, p, vx, vy, vz) {
      const j = next++ % n;
      pos.set([p.x, p.y, p.z], j * 3); vel.set([vx, vy, vz], j * 3); born[j] = t;
    },
    step(t, dt) {
      const d = Math.exp(-drag * dt);
      for (let j = 0; j < n; j++) {
        const k = Math.max(0, 1 - (t - born[j]) / life);
        if (k > 0) {
          vel[j * 3] *= d; vel[j * 3 + 1] = vel[j * 3 + 1] * d + rise * dt; vel[j * 3 + 2] *= d;
          for (let a = 0; a < 3; a++) pos[j * 3 + a] += vel[j * 3 + a] * dt;
        }
        const c = additive ? k : (t - born[j] < life ? 1 : 0);
        col[j * 3] = c * color.r; col[j * 3 + 1] = c * color.g; col[j * 3 + 2] = c * color.b;
      }
      points.geometry.attributes.position.needsUpdate = true;
      points.geometry.attributes.color.needsUpdate = true;
    },
  };
}

// Surface vue d'en dessous : ondulations qui s'estompent au loin, puis fondu dans le brouillard
// (sortie convertie comme le fond de scène, sinon la bordure du plan se voit).
const SURFACE_MAT = () => new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uFog: { value: new THREE.Color() }, uFlash: { value: 0 }, uAlpha: { value: 1 } },
  vertexShader: `varying vec3 vW;
    void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `uniform float uTime, uFlash, uAlpha; uniform vec3 uFog; varying vec3 vW;
    void main() {
      vec2 p = vW.xz;
      float d = length(p - cameraPosition.xz);
      float w = sin(p.x * 0.55 + uTime * 1.1 + sin(p.y * 0.31 + uTime * 0.4) * 1.5) * sin(p.y * 0.47 - uTime * 0.9 + sin(p.x * 0.27 - uTime * 0.3) * 1.5)
              + 0.6 * sin(p.x * 1.3 - p.y * 0.8 + uTime * 1.7);
      float c = mix(pow(0.5 + 0.5 * w, 2.0), 0.3, smoothstep(15.0, 90.0, d));
      vec3 col = mix(vec3(0.04, 0.3, 0.42), vec3(0.6, 0.95, 1.0), c);
      col = mix(col, uFog, smoothstep(25.0, 130.0, d));
      gl_FragColor = vec4(mix(col, vec3(1.0), uFlash), uAlpha);
      #include <colorspace_fragment>
    }`,
  side: THREE.DoubleSide, fog: false, transparent: true, depthWrite: false,
});

// Les trois modules perdus : anneau (saut), capsule (propulsion), voilure en dôme (planeur).
// Ils sortent de la sonde (sa coque est translucide), d'où l'absence de pièces visibles en jeu.
function makePieces() {
  const mat = c => new THREE.MeshPhongMaterial({ color: c, emissive: c, emissiveIntensity: 0.5, flatShading: true, side: THREE.DoubleSide });
  const canopy = new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  canopy.scale(1, 0.5, 1);
  return [
    { geo: new THREE.TorusGeometry(0.3, 0.08, 10, 24), color: 0xFFC24A, dir: [-1, 0.4, 0.5], spin: [2.4, 1.1, 0.4] },
    { geo: new THREE.CapsuleGeometry(0.13, 0.36, 4, 10), color: 0xFF5A4A, dir: [0.9, 0.2, 0.8], spin: [1.5, 0.6, 3] },
    { geo: canopy, color: 0x7AD9FF, dir: [0.2, 1, -0.9], spin: [0.8, 1.6, 0.5] },
  ].map(p => ({ mesh: new THREE.Mesh(p.geo, mat(p.color)), dir: new THREE.Vector3(...p.dir).normalize(), spin: p.spin }));
}

export function queueOceanDive() {
  let rest, fov0, fog0, ground, p0, ysurf, C0, C1, shake = 0, hid;
  let fx = [], texs = [], pieces, surface, shafts, snow, bubbles, sparks, dust, foam;
  const snowOff = new Float32Array(SNOW_N * 3);
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), P = new THREE.Vector3(), PC = new THREE.Vector3(),
        posB = new THREE.Vector3(), posC = new THREE.Vector3(), tgtA = new THREE.Vector3(), tmp = new THREE.Vector3();
  const add = o => { scene.add(o); fx.push(o); return o; };

  const probeAt = (t, out) => {
    const u = phase(t, IMPACT, LAND), s = 1 - Math.pow(1 - u, 1.5), calm = 1 - u;
    out.set(p0.x + Math.sin(t * 0.6) * 0.9 * calm,
            t < IMPACT ? ysurf + 16 * (IMPACT - t) : ysurf - (ysurf - ground) * s,
            p0.z + Math.cos(t * 0.5) * 0.7 * calm);
    for (const L of LOSS) if (t > L) out.y -= 0.7 * Math.exp(-3.5 * (t - L)) * Math.sin(9 * (t - L)); // à-coup de l'éjection
    return out;
  };

  queueCinematic({
    key: 'plongee-ocean', level: LV.OCEAN, duration: END,
    start() {
      rest = snapCameraRestPose();
      fov0 = camera.fov;
      fog0 = { color: scene.fog.color.clone(), near: scene.fog.near, far: scene.fog.far };
      const pl = getPlayer();
      ground = H(pl.position.x, pl.position.z);
      p0 = new THREE.Vector3(pl.position.x, ground, pl.position.z);
      ysurf = ground + SURF;
      pl.visible = false;
      // Le ciel n'existe pas sous l'eau : le fond de scène prend la couleur du brouillard.
      hid = [skyMesh, sunDisc, sunHalo, ...clouds].map(o => [o, o.visible]);
      for (const [o] of hid) o.visible = false;
      starsMat.visible = false;
      // Caméra d'attente au fond : à ras du relief, côté opposé au champ de spores (+x, +z de l'arrivée).
      const at = (dx, dz, up) => { const x = p0.x + dx, z = p0.z + dz; return new THREE.Vector3(x, Math.max(H(x, z), ground) + up, z); };
      C0 = at(-3.6, -4.2, 2.2); C1 = at(-2.4, -2.8, 1.3);
      // La Sphère rouge erre au hasard : derrière la caméra d'attente, hors champ (pas de teaser, cf. arrival.js).
      for (const n of npcs) if (n.name === 'Sphère Rouge') {
        n.mesh.position.set(p0.x + (C0.x - p0.x) * 8, n.mesh.position.y, p0.z + (C0.z - p0.z) * 8);
        n.targetX = n.mesh.position.x; n.targetZ = n.mesh.position.z;
      }

      const glow = glowTex(), bubble = bubbleTex(), shaft = shaftTex();
      texs = [glow, bubble, shaft];
      surface = add(new THREE.Mesh(new THREE.PlaneGeometry(320, 320).rotateX(-Math.PI / 2), SURFACE_MAT()));
      surface.position.set(p0.x, ysurf, p0.z);
      shafts = Array.from({ length: 5 }, () => {
        const m = add(new THREE.Mesh(new THREE.PlaneGeometry(5 + Math.random() * 9, SURF * 1.1),
          new THREE.MeshBasicMaterial({ map: shaft, color: 0xBFF3FF, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
            depthWrite: false, side: THREE.DoubleSide, fog: false })));
        const a = Math.random() * Math.PI * 2, r = 14 + Math.random() * 22; // loin de la trajectoire de la caméra
        m.position.set(p0.x + Math.cos(a) * r, ysurf - SURF * 0.55, p0.z + Math.sin(a) * r);
        m.rotation.set(0, Math.random() * Math.PI, (Math.random() - 0.5) * 0.25);
        m.userData.phase = Math.random() * 6;
        return m;
      });
      foam = add(new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 96).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
          depthWrite: false, side: THREE.DoubleSide, fog: false })));
      foam.position.set(p0.x, ysurf - 0.08, p0.z);
      pieces = makePieces();
      for (const pc of pieces) { pc.mesh.visible = false; add(pc.mesh); }

      bubbles = emitter({ n: 220, size: 0.32, map: bubble, color: new THREE.Color(0.85, 0.95, 1), life: 6, drag: 1.2, rise: 1.8 });
      sparks = emitter({ n: 90, size: 0.22, map: glow, color: new THREE.Color(1, 0.82, 0.45), life: 0.9, drag: 2.5 });
      dust = emitter({ n: 40, size: 3.2, map: glow, color: new THREE.Color(0.55, 0.5, 0.45), life: 4, drag: 1.4, rise: 0.15, additive: false });
      add(bubbles.points); add(sparks.points); add(dust.points);

      for (let i = 0; i < SNOW_N * 3; i++) snowOff[i] = (Math.random() - 0.5) * 2 * SNOW_BOX;
      snow = add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(SNOW_N * 3), 3)),
        new THREE.PointsMaterial({ map: glow, size: 0.1, sizeAttenuation: true, color: 0xBFE6EE, transparent: true, opacity: 0.45,
          blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
      snow.frustumCulled = false;
    },
    update(t, dt) {
      const pl = getPlayer();
      const crossed = at => t - dt < at && t >= at;
      const w = (a, b) => easeInOut(phase(t, a, b));

      // Sonde : tombe de haut, perce la surface, coule en ralentissant jusqu'au fond.
      probeAt(t, P);
      pl.position.copy(P);
      pl.visible = t >= IMPACT;
      PC.copy(P).y += 0.9;

      // Surface, faisceaux, écume.
      surface.material.uniforms.uTime.value = t;
      surface.material.uniforms.uFlash.value = t >= IMPACT ? 0.9 * Math.exp(-(t - IMPACT) * 5) : 0;
      const fade = 1 - phase(t, 4, 11);
      for (const s of shafts) s.material.opacity = 0.32 * fade * (0.7 + 0.3 * Math.sin(t * 0.8 + s.userData.phase));
      const fu = phase(t, IMPACT, IMPACT + 1.6);
      foam.scale.setScalar(1 + 24 * (1 - Math.pow(1 - fu, 2)));
      foam.material.opacity = t >= IMPACT ? 0.4 * (1 - fu) : 0;

      // Impact : gerbe de bulles, puis un sillage tant que la sonde est rapide.
      if (crossed(IMPACT)) {
        shake = 1.3;
        playSfxOr('cine-plongee-impact', () => {
          playNoise(900, { dur: 0.9, vol: 0.35, to: 200, q: 0.7 });
          playTone(70, { dur: 1.2, vol: 0.3, type: 'sine', to: 28 });
        });
        playSfxOr('cine-plongee-immersion', () => playNoise(180, { dur: 9, vol: 0.07, to: 90, q: 1, delay: 0.3 }));
        for (let i = 0; i < 70; i++) {
          tmp.set(P.x + (Math.random() - 0.5) * 1.4, ysurf - 0.3, P.z + (Math.random() - 0.5) * 1.4);
          bubbles.emit(t, tmp, (Math.random() - 0.5) * 3, -2 - Math.random() * 4, (Math.random() - 0.5) * 3);
        }
      }
      if (t > IMPACT && t < IMPACT + 5) {
        const n = Math.round(dt * 40 * (1 - phase(t, IMPACT, IMPACT + 5)));
        for (let i = 0; i < n; i++) bubbles.emit(t, tmp.copy(PC).add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)),
          (Math.random() - 0.5) * 0.6, Math.random() * 0.5, (Math.random() - 0.5) * 0.6);
      }

      // Pannes : étincelles, secousse, un module éjecté ; la sonde faiblit à chaque fois.
      LOSS.forEach((L, i) => {
        if (crossed(L)) {
          shake = Math.max(shake, 1);
          playSfxOr('cine-plongee-panne', () => {
            playTone(440, { dur: 0.7, vol: 0.14, type: 'square', to: 60, cutoff: 900 });
            playNoise(1800, { dur: 0.4, vol: 0.2, to: 300, q: 1.2 });
          });
          for (let j = 0; j < 30; j++) {
            const sp = 3 + Math.random() * 5, a = Math.random() * Math.PI * 2, e = Math.random() * 2 - 1, r = Math.sqrt(1 - e * e);
            sparks.emit(t, probeAt(L, tmp).setY(tmp.y + 0.9), Math.cos(a) * r * sp, e * sp, Math.sin(a) * r * sp);
          }
        }
        const pc = pieces[i], k = t - L;
        pc.mesh.visible = k >= 0;
        if (k < 0) return;
        probeAt(L, tmp).y += 0.9;
        pc.mesh.position.copy(tmp).addScaledVector(pc.dir, 3.2 * (1 - Math.exp(-1.8 * k)));
        pc.mesh.position.y = Math.max(pc.mesh.position.y - 3 * k, H(pc.mesh.position.x, pc.mesh.position.z) + 0.25);
        const sp = 2 * (1 - Math.exp(-1.2 * k));
        pc.mesh.rotation.set(pc.spin[0] * sp, pc.spin[1] * sp, pc.spin[2] * sp);
        pc.mesh.scale.setScalar(Math.min(1, k / 0.15) * (1 - phase(t, BACK, END))); // posés au fond, ils s'effacent à la fin
      });

      // Atterrissage : la sonde touche le fond, nuage de sédiments.
      if (crossed(LAND)) {
        shake = Math.max(shake, 1.2);
        playSfxOr('cine-plongee-atterrissage', () => {
          playNoise(120, { dur: 1.4, vol: 0.2, q: 0.6 });
          playTone(55, { dur: 1.4, vol: 0.25, type: 'sine', to: 32 });
        });
        for (let j = 0; j < 36; j++) {
          const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 1.6;
          dust.emit(t, tmp.set(p0.x + Math.cos(a) * 0.5, ground + 0.3, p0.z + Math.sin(a) * 0.5), Math.cos(a) * sp, 0.3 + Math.random() * 0.7, Math.sin(a) * sp);
        }
      }
      bubbles.step(t, dt); sparks.step(t, dt); dust.step(t, dt);
      dust.points.material.opacity = 0.6 * (1 - phase(t, LAND + 0.4, LAND + 3.6));

      // Voix off : les trois lignes de pannes suivent les trois éjections, la reprise vient ensuite.
      if (crossed(LOSS[0])) triggerMonologue(MONOLOGUES.l4_perte_saut, 'l4_perte_saut');
      if (crossed(LOSS[1])) triggerMonologue(MONOLOGUES.l4_perte_vitesse, 'l4_perte_vitesse');
      if (crossed(LOSS[2])) triggerMonologue(MONOLOGUES.l4_perte_planeur, 'l4_perte_planeur');
      if (crossed(FIN)) triggerMonologue(MONOLOGUES.l4_perte_fin, 'l4_perte_fin');
      if (crossed(BACK)) triggerMonologue(MONOLOGUES.l4_arrival, 'l4_arrival');

      // Sonde : s'éteint par paliers (avec un clignotement à chaque panne), puis se rallume en trois battements.
      let dim = 0.35 * phase(t, LOSS[0], LOSS[0] + 0.25) + 0.3 * phase(t, LOSS[1], LOSS[1] + 0.25) + 0.35 * phase(t, LOSS[2], LOSS[2] + 0.25);
      for (const L of LOSS) if (t >= L && t < L + 0.7) dim = Math.max(dim, Math.sin((t - L) * 55) > 0 ? 1 : 0);
      dim *= 1 - phase(t, LIT - 0.4, LIT + 0.3);
      const beat = PULSES.find(b => t >= b && t < b + 0.35);
      const glowK = beat !== undefined ? 1 - phase(t, beat, beat + 0.35) : 0;
      setProbeDim(dim, 4.5 * glowK);
      for (const b of PULSES) if (crossed(b)) playSfxOr('cine-plongee-battement', () => {
        playTone(110, { dur: 0.3, vol: 0.18, type: 'sine', to: 70 });
        playTone(880, { dur: 0.08, vol: 0.06, type: 'sine' });
      });
      if (crossed(LIT - 0.4)) playSfxOr('cine-plongee-eveil', () => playTone(330, { dur: 1.2, vol: 0.1, type: 'sine', to: 990 }));

      // Caméra. A : sous la surface, regarde le plafond puis suit la sonde. B : autour d'elle.
      // C : attend près du fond. D : retour en vue de jeu.
      pos.set(p0.x + 4.5, ysurf - 7 - 10 * w(IMPACT, 5.0), p0.z + 6.5);
      tgtA.set(p0.x, ysurf - 1.5, p0.z).lerp(PC, w(IMPACT - 0.3, IMPACT + 1.2));
      const a = 0.5 + 0.11 * (t - 3.4);
      posB.set(P.x + Math.cos(a) * 4.4, P.y + 1.5, P.z + Math.sin(a) * 4.4);
      posC.lerpVectors(C0, C1, w(14, LAND + 1));
      pos.lerp(posB, w(3.4, 4.8)).lerp(posC, w(TO_C, TO_C + 2));
      tgt.copy(tgtA).lerp(PC, w(3.4, 4.8));
      const back = w(BACK, END);
      pos.lerp(rest.pos, back); tgt.lerp(rest.look, back);
      camera.fov = THREE.MathUtils.lerp(72, fov0, back);

      // Eau : turquoise près de la surface, bleu profond au fond ; à l'atterrissage elle se lève et
      // le brouillard du niveau reprend (en jeu l'océan n'est pas sous l'eau : ciel et brume du cycle jour/nuit).
      const kd = Math.min(1, Math.max(0, (ysurf - pos.y) / (SURF * 0.85))), lift = w(LAND, LAND + 2.4);
      scene.fog.color.copy(SHALLOW).lerp(DEEP, Math.pow(kd, 0.7)).lerp(fog0.color, lift);
      scene.fog.near = THREE.MathUtils.lerp(THREE.MathUtils.lerp(4, 8, kd), fog0.near, lift);
      scene.fog.far = THREE.MathUtils.lerp(THREE.MathUtils.lerp(150, 75, kd), fog0.far, lift);
      renderer.setClearColor(scene.fog.color);
      const veil = 1 - phase(t, SKY_BACK, SKY_BACK + 1.6);
      surface.visible = veil > 0.01;
      surface.material.uniforms.uAlpha.value = veil;
      surface.material.uniforms.uFog.value.copy(scene.fog.color);
      if (crossed(SKY_BACK)) { for (const [o, v] of hid) o.visible = v; starsMat.visible = true; }

      if (shake > 0.005) {
        pos.x += (Math.random() - 0.5) * shake * 0.5; pos.y += (Math.random() - 0.5) * shake * 0.3; pos.z += (Math.random() - 0.5) * shake * 0.5;
        shake *= Math.exp(-dt * 3.5);
      }
      pos.y = Math.max(pos.y, H(pos.x, pos.z) + 0.9); // jamais sous le relief
      placeCamera(pos, tgt);
      camera.updateProjectionMatrix();

      // Neige marine : un volume autour de la caméra, qui remonte doucement.
      const sp = snow.geometry.attributes.position.array;
      for (let i = 0; i < SNOW_N; i++) {
        snowOff[i * 3 + 1] = ((snowOff[i * 3 + 1] + SNOW_BOX + 0.35 * dt) % (2 * SNOW_BOX)) - SNOW_BOX;
        sp[i * 3] = pos.x + snowOff[i * 3]; sp[i * 3 + 1] = pos.y + snowOff[i * 3 + 1]; sp[i * 3 + 2] = pos.z + snowOff[i * 3 + 2];
      }
      snow.geometry.attributes.position.needsUpdate = true;
    },
    end() {
      const pl = getPlayer();
      pl.visible = true;
      pl.position.set(p0.x, ground, p0.z);
      setProbeDim(0);
      camera.fov = fov0;
      camera.updateProjectionMatrix();
      scene.fog.color.copy(fog0.color);
      scene.fog.near = fog0.near;
      scene.fog.far = fog0.far;
      for (const [o, v] of hid) o.visible = v;
      starsMat.visible = true;
      for (const o of fx) { scene.remove(o); o.traverse(c => { c.geometry?.dispose(); c.material?.dispose(); }); }
      for (const t of texs) t.dispose();
      fx = [];
      // Échap : les lignes de pannes déjà passées ne reviennent pas, mais la reprise et l'arrivée oui.
      triggerMonologue(MONOLOGUES.l4_perte_fin, 'l4_perte_fin');
      triggerMonologue(MONOLOGUES.l4_arrival, 'l4_arrival');
    },
  });
}
