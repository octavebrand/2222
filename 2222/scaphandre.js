// Le Scaphandre : l'avatar du joueur (board du héros, planche 6 du 16/12 :
// https://claude.ai/artifact/RHeNYoDrMsz2FfwVwUg9mb). Casque à visière, le cœur et sa spirale
// derrière ; bras attachés (sans eux, « trop manchot ») ; bottes sans jambes qui se posent au sol ; spirale du sac qui tourne
// comme une turbine ; jetpack au vol plané, au double saut et en vol (rail).
// La boule d'origine, « Sonde v1 », reste au choix dans le menu Tab (getAvatar/setAvatar).
// Animé par player.js (animateAvatar), essayé dans l'aperçu du menu Tab (cosmetics.js).
import * as THREE from 'three';
import { renderer, camera } from './world.js';
import { lookOf, paintTex, coreSpiralTex, makeCoreSpiral } from './cosmetics.js';
import { isLite } from './quality.js';

// Réglage de l'appareil, comme le mode léger : localStorage, pas la sauvegarde.
let _avatar = 'scaph';
try { if (localStorage.getItem('avatar') === 'sonde') _avatar = 'sonde'; } catch {}
export const AVATARS = ['scaph', 'sonde'];
export const getAvatar = () => _avatar;
export function setAvatar(id) {
  _avatar = id;
  try { localStorage.setItem('avatar', id); } catch {}
}

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const SMOOTH = s => s * s * (3 - 2 * s);
const easeOut = x => 1 - Math.pow(1 - x, 3);
const rs = () => Math.random() - 0.5;
function spring(k, d) {
  return { x: 0, v: 0, step(t, dt) { this.v += ((t - this.x) * k - this.v * d) * dt; this.x += this.v * dt; return this.x; } };
}
function mesh(geo, mat, parent, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m;
}
function grp(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g;
}
// Sphère percée d'un trou rond face à +Z (la visière).
function cutSphere(r, ang) {
  const g = new THREE.SphereGeometry(r, 40, 28), pos = g.attributes.position, idx = g.index.array, keep = [], c = Math.cos(ang);
  for (let i = 0; i < idx.length; i += 3) {
    const z = (pos.getZ(idx[i]) + pos.getZ(idx[i + 1]) + pos.getZ(idx[i + 2])) / 3;
    if (z / r < c) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  }
  g.setIndex(keep); return g;
}
let _glowTex = null;
function glowTex() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.4, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  return _glowTex = new THREE.CanvasTexture(c);
}
const glowSprite = (size, color, opacity) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size); return s;
};

// ── Fumée et poussière : un seul Points, taille et opacité par particule ─────────
function makePuffs(parent) {
  const N = 96, pos = new Float32Array(N * 3), size = new Float32Array(N), alpha = new Float32Array(N), col = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: glowTex() }, uScale: { value: 500 } },
    vertexShader: `attribute float aSize; attribute float aAlpha; attribute vec3 aCol; uniform float uScale;
      varying float vA; varying vec3 vC;
      void main() { vA = aAlpha; vC = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.);
        gl_PointSize = aSize * uScale / max(.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D uMap; varying float vA; varying vec3 vC;
      void main() { gl_FragColor = vec4(vC, texture2D(uMap, gl_PointCoord).a * vA);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; parent.add(pts);
  const P = Array.from({ length: N }, () => ({ life: 0, max: 0, v: new THREE.Vector3(), s0: 0, s1: 0, op: 0, rise: 0, c: new THREE.Color() }));
  let next = 0;
  return {
    emit(p, vx, vy, vz, life, s0, s1, hex, op, rise = .6) {
      const q = P[next], i = next; next = (next + 1) % N;
      Object.assign(q, { life: 0, max: life, s0, s1, op, rise }); q.v.set(vx, vy, vz); q.c.setHex(hex);
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      col[i * 3] = q.c.r; col[i * 3 + 1] = q.c.g; col[i * 3 + 2] = q.c.b;
    },
    update(dt) {
      mat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      P.forEach((q, i) => {
        if (q.life >= q.max) { alpha[i] = 0; return; }
        q.life += dt;
        const k = Math.min(1, q.life / q.max);
        q.v.multiplyScalar(1 - Math.min(1, dt * 2.5)); q.v.y += dt * q.rise;
        pos[i * 3] += q.v.x * dt; pos[i * 3 + 1] += q.v.y * dt; pos[i * 3 + 2] += q.v.z * dt;
        size[i] = lerp(q.s0, q.s1, Math.sqrt(k));
        alpha[i] = q.op * (1 - k) * Math.min(1, k * 8);
      });
      for (const n of ['position', 'aSize', 'aAlpha', 'aCol']) geo.attributes[n].needsUpdate = true;
    },
    dispose() { parent.remove(pts); geo.dispose(); mat.dispose(); },
  };
}

// fxParent : la scène, pour la fumée et la poussière (laissées dans le monde) ; null = sans (aperçu).
export function makeScaphandre(fxParent = null) {
  const root = new THREE.Group();
  const squash = grp(root), flip = grp(squash, 0, .75, 0), body = grp(flip, 0, -.75, 0);
  const Phong = (color, o = {}) => new THREE.MeshPhongMaterial({ color, shininess: 30, ...o });
  // La combinaison et la coque du casque prennent la peinture (cosmétique), le cœur sa couleur.
  const suit = Phong(0xF3EEE4, { specular: 0x222222 });
  const orange = Phong(0xFF7A3D, { shininess: 40 }), grey = Phong(0xC9C2B6), boots = Phong(0x5B566A);
  const core = Phong(0xFFF8EE, { emissive: 0xFFF8EE, emissiveIntensity: 2 });

  // Bassin bas : l'écart entre le corps et les bottes est celui de petites jambes.
  const hips = grp(body, 0, .44, 0), torso = grp(hips);
  mesh(new THREE.CapsuleGeometry(.27, .2, 8, 20), suit, torso, 0, .25, 0);
  mesh(new THREE.TorusGeometry(.272, .045, 10, 30), orange, torso, 0, .1, 0).rotation.x = Math.PI / 2;
  mesh(new THREE.BoxGeometry(.2, .13, .06), grey, torso, 0, .3, .25);
  const ledA = mesh(new THREE.SphereGeometry(.028, 10, 8), Phong(0x7CFFB2, { emissive: 0x7CFFB2, emissiveIntensity: .4 }), torso, .05, .31, .285);
  const ledB = mesh(new THREE.SphereGeometry(.028, 10, 8), Phong(0xFF7A3D, { emissive: 0xFF7A3D, emissiveIntensity: 1.5 }), torso, -.05, .31, .285);
  mesh(new THREE.BoxGeometry(.4, .42, .2), grey, torso, 0, .3, -.27);
  mesh(new THREE.CylinderGeometry(.05, .05, .08, 12), boots, torso, -.1, .53, -.27);
  mesh(new THREE.CylinderGeometry(.05, .05, .08, 12), boots, torso, .1, .53, -.27);
  mesh(new THREE.TorusGeometry(.2, .06, 10, 26), grey, torso, 0, .53, 0).rotation.x = Math.PI / 2;
  // Col fileté, caché dans le casque : on le voit quand le casque part au combat (helmetLaunch.js).
  mesh(new THREE.CylinderGeometry(.15, .15, .06, 24), Phong(0x8E8A82, { shininess: 80 }), torso, 0, .57, 0);
  const neckGlow = mesh(new THREE.CircleGeometry(.12, 24), Phong(0xFFE7B8, { emissive: 0xFFE7B8, emissiveIntensity: .6 }), torso, 0, .601, 0);
  neckGlow.rotation.x = -Math.PI / 2;

  // Le casque : coque percée, intérieur sombre, cœur et spirale, verre teinté par-dessus.
  const head = grp(torso, 0, .8, 0), HR = .4, HOLE = .92;
  head.name = 'helmet';
  mesh(cutSphere(HR, HOLE), suit, head);
  mesh(cutSphere(HR * .96, HOLE), Phong(0x23202F, { side: THREE.BackSide }), head);
  mesh(new THREE.TorusGeometry(HR * Math.sin(HOLE), .035, 10, 36), orange, head, 0, 0, HR * Math.cos(HOLE));
  const coreBall = mesh(new THREE.SphereGeometry(.13, 20, 14), core, head, 0, -.02, .1);
  const spiral = makeCoreSpiral(.26); spiral.visible = true; spiral.position.set(0, -.02, .25); head.add(spiral);
  const halo = glowSprite(.75, 0xFFD9A0, .45); halo.position.set(0, -.02, .12); head.add(halo);
  const glass = mesh(new THREE.SphereGeometry(HR * 1.006, 36, 10, 0, TAU, 0, HOLE + .02),
    Phong(0x1B2140, { shininess: 120, specular: 0xFFFFFF, transparent: true, opacity: .42, depthWrite: false }), head);
  glass.rotation.x = Math.PI / 2; glass.renderOrder = 2;
  mesh(new THREE.CapsuleGeometry(.022, .1, 4, 8), new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: .75 }), head, -.14, .13, .35).rotation.z = -.7;
  for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(.09, .09, .08, 18), orange, head, s * .39, 0, 0).rotation.z = Math.PI / 2;
  const ant = grp(head, .16, .33, -.12);
  mesh(new THREE.CylinderGeometry(.014, .014, .4, 6), boots, ant, 0, .2, 0);
  const antBall = mesh(new THREE.SphereGeometry(.055, 14, 10), Phong(0xFF7A3D, { emissive: 0xFF7A3D, emissiveIntensity: 1.2 }), ant, 0, .42, 0);

  // La spirale du sac.
  const backSpiral = mesh(new THREE.PlaneGeometry(.22, .22),
    new THREE.MeshBasicMaterial({ map: coreSpiralTex(), color: 0x8E5CFF, transparent: true, depthWrite: false }), torso, 0, .31, -.373);
  backSpiral.rotation.y = Math.PI;
  mesh(new THREE.CircleGeometry(.118, 32), Phong(0x2B2838), torso, 0, .31, -.371).rotation.y = Math.PI;
  mesh(new THREE.TorusGeometry(.12, .016, 8, 32), orange, torso, 0, .31, -.372);

  // Tuyères du jetpack, sous le sac : cônes pointés vers le bas (groupe retourné).
  const flameOut = new THREE.MeshBasicMaterial({ color: 0xFF8A3D, transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false });
  const flameIn = new THREE.MeshBasicMaterial({ color: 0xFFF0B0, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false });
  const jets = [-1, 1].map(s => {
    mesh(new THREE.CylinderGeometry(.05, .04, .07, 14), boots, torso, s * .1, .06, -.27);
    const jet = grp(torso, s * .1, .025, -.27), h = .34;
    jet.rotation.x = Math.PI; jet.name = 'jet';
    mesh(new THREE.ConeGeometry(.05, h, 14, 1, true), flameOut, jet, 0, h / 2, 0);
    mesh(new THREE.ConeGeometry(.026, h * .6, 10, 1, true), flameIn, jet, 0, h * .3, 0);
    const gl = glowSprite(.4, 0xFFA060, .6); gl.position.y = .04; jet.add(gl);
    const tip = new THREE.Object3D(); tip.position.y = h * .85; jet.add(tip);
    jet.visible = false;
    return { jet, gl, tip };
  });
  // Sous le casque : une couronne de tuyère, cachée dans le col tant qu'il est vissé.
  mesh(new THREE.TorusGeometry(.13, .03, 8, 24), boots, head, 0, -.36, 0).rotation.x = Math.PI / 2;
  const headJet = grp(head, 0, -.38, 0);
  headJet.rotation.x = Math.PI; headJet.visible = false;
  mesh(new THREE.ConeGeometry(.1, .5, 16, 1, true), flameOut, headJet, 0, .25, 0);
  mesh(new THREE.ConeGeometry(.05, .3, 12, 1, true), flameIn, headJet, 0, .15, 0);
  const headJetTip = new THREE.Object3D(); headJetTip.position.y = .45; headJet.add(headJetTip);

  const arms = [-1, 1].map(s => {
    const sh = grp(torso, s * .33, .42, 0);
    mesh(new THREE.CapsuleGeometry(.075, .17, 6, 12), suit, sh, 0, -.15, 0);
    mesh(new THREE.SphereGeometry(.095, 14, 10), orange, sh, 0, -.33, 0);
    return { s, sh };
  });
  const feet = [-1, 1].map(s => {
    const g = grp(body, s * .15, .11, 0);
    mesh(new THREE.SphereGeometry(.14, 18, 14), boots, g).scale.set(1, .72, 1.3);
    mesh(new THREE.TorusGeometry(.1, .025, 8, 22), orange, g, 0, .07, -.01).rotation.x = Math.PI / 2;
    return { s, g, lastU: 0 };
  });

  const puffs = fxParent ? makePuffs(fxParent) : null;
  let phase = 0, lastDist = 0, lw = 1, moving = 0, flipT = -1, glideS = 0, burst = 0, smokeAcc = 0, spin = 0, dim = 0;
  const lean = spring(45, 12), bank = spring(45, 12), headY = spring(60, 11), air = spring(140, 18), sq = spring(220, 12);
  const antX = spring(90, 5), antZ = spring(90, 5);
  const _p = new THREE.Vector3(), _b = new THREE.Vector3(), _hq = new THREE.Quaternion(), _tq = new THREE.Quaternion();
  // Couleurs de repos de la combinaison (peinture), vers lesquelles setHeat revient.
  const _col = suit.color.clone(), _em = suit.emissive.clone();
  let _emI = 0;
  // Décrochage du casque (helmetLaunch.js) : la pose est écrite de l'extérieur. null = pose normale.
  // { listen, armUp, armLift, twist, lift, slump, flame, wake, pop,
  //   head: null | { pos, quat, scale, w } — pose du casque dans le monde, mêlée à celle du col (w) }
  let ritual = null;
  function applyRitual(r, dt, t, fx) {
    hips.position.y = .44 - r.slump * .09 + Math.sin(t * 1.4) * .012 * (1 - r.slump);
    torso.rotation.set(r.slump * .38, 0, -r.listen * .06);
    arms.forEach(({ s: side, sh }) => {
      // Moufles contre les écouteurs du casque ; affaissé, les bras pendent en avant.
      sh.rotation.x = lerp(lerp(0, -2.8 - r.armLift * .35, r.armUp), -.35, r.slump * (1 - r.armUp));
      sh.rotation.z = side * lerp(.16, .22, r.armUp);
    });
    head.position.set(0, .8 + r.lift, 0);
    head.rotation.set(0, r.twist + r.listen * .45, 0);
    head.scale.setScalar(1);
    if (r.head && r.head.w > 0) {
      // Pose du monde ramenée dans le repère du torse, mêlée à la pose du col.
      root.updateWorldMatrix(true, true);
      head.getWorldPosition(_p); head.getWorldQuaternion(_hq);
      _p.lerp(r.head.pos, r.head.w); _hq.slerp(r.head.quat, r.head.w);
      torso.getWorldQuaternion(_tq);
      head.position.copy(torso.worldToLocal(_p));
      head.quaternion.copy(_tq.invert().multiply(_hq));
      head.scale.setScalar(lerp(1, r.head.scale, r.head.w));
    }
    headJet.visible = r.flame > .02;
    headJet.scale.set(.8 + r.flame * .3, r.flame * (.85 + .2 * Math.sin(t * 47)), .8 + r.flame * .3);
    neckGlow.material.emissiveIntensity = .3 + clamp((r.lift + (r.head?.w ?? 0)) * 4, 0, 1) * (r.slump > .5 ? .6 + .6 * Math.sin(t * 2) : 1.2);
    const standby = r.slump > .5;
    ledA.material.emissiveIntensity = standby ? (Math.sin(t * 2) > .7 ? 1.5 : .05) : .4 + r.wake * 5;
    ledB.material.emissiveIntensity = standby ? .05 : 1.8 + r.wake * 4;
    core.emissiveIntensity = 1.6 + r.wake * 3;
    if (fx) {
      root.updateWorldMatrix(true, true);
      if (r.flame > .3 && Math.random() < dt * 40) {
        headJetTip.getWorldPosition(_p);
        puffs.emit(_p, rs() * .4, -1.2 - Math.random() * .5, rs() * .4, .9, .1, .5, 0xEFEAE2, .45);
      }
      if (r.pop) {
        torso.localToWorld(_b.set(0, .6, 0));
        for (let n = 0; n < 14; n++) { const ang = n / 14 * TAU; puffs.emit(_b, Math.cos(ang) * 1.6, .3, Math.sin(ang) * 1.6, .7, .12, .45, 0xEFEAE2, .55); }
        r.pop = false;
      }
    }
  }

  return {
    group: root, suit, core,
    applyLook(look) {
      const P = lookOf('paint', look.paint), C = lookOf('core', look.core), tex = paintTex(P.id);
      suit.map = tex;
      suit.color.setHex(tex ? 0xFFFFFF : P.col);
      suit.emissiveMap = P.id === 'lave' ? tex : null;
      suit.emissive.setHex(P.id === 'lave' ? 0xFF7A2A : 0x000000);
      suit.emissiveIntensity = _emI = P.id === 'lave' ? .5 : 0;
      suit.shininess = P.shine ?? 30; suit.specular.setHex(P.shine ? 0xFFFFFF : 0x222222);
      suit.needsUpdate = true;
      _col.copy(suit.color); _em.copy(suit.emissive);
      core.color.setHex(C.col); core.emissive.setHex(C.col);
      halo.material.color.setHex(C.col).lerp(new THREE.Color(0xFFD9A0), .5);
    },
    // Chute incandescente de l'arrivée (player.js setProbeHeat) : w = 0 → 1, hot = teinte du moment.
    setHeat(w, hot) {
      suit.color.copy(_col).lerp(hot, w);
      suit.emissive.copy(_em).lerp(hot, w);
      suit.emissiveIntensity = Math.max(_emI, 1.1 * w);
    },
    // Cœur éteint (k = 1) puis rallumé (player.js setProbeDim).
    setDim(k) { dim = k; },

    // s : { dt, t, beat, speed, sprintT, onGround, vy, jumped (0, 1, 2), landed (0 → 1), gliding, flying, turn, accF, dist, still }
    update(s) {
      const { dt, t } = s, ground = s.onGround && !s.flying;
      const L = lerp(1, 1.35, s.sprintT);
      lw = lerp(lw, L * clamp(s.speed / 5, .3, 1), Math.min(1, dt * 6));
      phase += (s.dist - lastDist) * Math.PI / lw; lastDist = s.dist;
      moving = lerp(moving, ground && s.speed > .25 ? 1 : 0, Math.min(1, dt * 7));
      const a = clamp(air.step(ground ? 0 : 1, dt), 0, 1), lift = lerp(.13, .2, s.sprintT);
      glideS = lerp(glideS, s.gliding || s.flying ? 1 : 0, Math.min(1, dt * 8));
      if (s.jumped === 2) burst = 1;
      burst = Math.max(0, burst - dt * 2.5);
      const fl = Math.max(glideS, burst), fx = puffs && root.visible;
      if (fx) root.updateWorldMatrix(true, true);

      hips.position.y = .44 - Math.cos(phase * 2) * .035 * moving + Math.sin(t * 1.4) * .012;
      // Pieds posés : pendant l'appui, la botte recule dans le repère du corps exactement de la
      // distance parcourue (la phase avance avec la distance), donc elle reste fixe au sol.
      feet.forEach(f => {
        const i = f.s < 0 ? 0 : 1, u = (((phase + i * Math.PI) / Math.PI) % 2 + 2) % 2;
        let z, y = 0, pitch = 0;
        if (u < 1) z = lw / 2 - u * lw;
        else { const k = u - 1; z = -lw / 2 + SMOOTH(k) * lw; y = Math.sin(Math.PI * k) * lift; pitch = Math.sin(TAU * k) * .35; }
        z *= moving; y *= moving; pitch *= moving;
        // En l'air : un pied replié devant, l'autre derrière ; en vol plané, les deux pendent en arrière.
        const ty = lerp(.24, .15 + Math.sin(t * 3 + i) * .02, glideS), tz = lerp(i ? -.1 : .16, -.13, glideS);
        f.g.position.set(f.s * .15, lerp(.11 + y, ty, a), lerp(z, tz, a));
        f.g.rotation.x = lerp(pitch, lerp(i ? .4 : -.3, .5, glideS), a);
        if (fx && moving > .5 && s.speed > 2 && f.lastU > 1.5 && u < .5) {
          f.g.getWorldPosition(_p); _p.y -= .06;
          for (let n = 0; n < (isLite() ? 1 : 3); n++) puffs.emit(_p, rs() * .8, .3 + Math.random() * .3, rs() * .8, .55, .1, .32, 0xD9CDB4, .45, .3);
        }
        f.lastU = u;
      });
      if (fx && s.landed > .25) {
        root.getWorldPosition(_b);
        const n = isLite() ? 6 : 12;
        for (let i = 0; i < n; i++) {
          const ang = i / n * TAU, cx = Math.cos(ang), cz = Math.sin(ang);
          _p.set(_b.x + cx * .25, _b.y + .08, _b.z + cz * .25);
          puffs.emit(_p, cx * 2.4 * s.landed, .2, cz * 2.4 * s.landed, .6, .14, .42, 0xD9CDB4, .5, .3);
        }
      }

      // Bras à l'inverse des pieds ; écartés en l'air, en ailes au vol plané.
      const armA = (.6 + .25 * s.sprintT) * moving;
      arms.forEach(({ s: side, sh }, i) => {
        sh.rotation.x = lerp(lerp(armA * Math.cos(phase + i * Math.PI) + s.sprintT * .25 * moving, -.3, a), .35, glideS);
        sh.rotation.z = side * (.16 + a * 2.1 * (1 - glideS) + glideS * 1.25 + s.sprintT * .1 + Math.sin(t * 2.2 + i) * .08 * glideS);
      });
      const speedN = Math.min(1.2, s.speed / 9);
      torso.rotation.x = lean.step(speedN * .26 + clamp(s.accF * .015, -.12, .12) + glideS * .3, dt);
      torso.rotation.z = bank.step(clamp(-s.turn * .05 * (1 + glideS * 2), -.4, .4), dt) + Math.sin(phase) * .04 * moving;
      head.rotation.y = headY.step(s.still > 1.2 ? Math.sin(t * .8) * .6 : clamp(s.turn * .08, -.5, .5), dt);
      head.rotation.x = -torso.rotation.x * .6 + Math.sin(t * 1.7) * .02;
      if (s.beat > .9) antX.v -= 1.2;
      ant.rotation.x = antX.step(-speedN * .5 - clamp(s.accF * .03, -.4, .4) + clamp(s.vy * .02, -.3, .3), dt);
      ant.rotation.z = antZ.step(clamp(s.turn * .1, -.5, .5), dt);

      if (s.jumped) sq.v += s.jumped === 2 ? 3 : 5;
      if (s.landed) sq.v -= s.landed * 9;
      const k = sq.step(0, dt);
      squash.scale.set(1 - k * .45, 1 + k, 1 - k * .45);
      if (s.jumped === 2) flipT = 0;
      if (flipT >= 0) { flipT += dt / .55; flip.rotation.x = easeOut(Math.min(1, flipT)) * TAU; if (flipT >= 1) { flipT = -1; flip.rotation.x = 0; } }

      jets.forEach(({ jet, gl, tip }, i) => {
        jet.visible = fl > .02;
        const w = .75 + .45 * fl;
        jet.scale.set(w, fl * (.85 + .22 * Math.sin(t * 47 + i * 2.1) + burst * .8), w);
        gl.material.opacity = .65 * fl;
        if (fx && s.jumped === 2) {
          tip.getWorldPosition(_p);
          for (let n = 0; n < 6; n++) puffs.emit(_p, rs() * 1.2, -2.5 - Math.random(), rs() * 1.2, .7, .1, .5, 0xEFEAE2, .55);
        }
      });
      if (fx) {
        smokeAcc += dt * (isLite() ? 14 : 34) * glideS;
        while (smokeAcc >= 1) {
          smokeAcc -= 1;
          jets[(Math.random() * 2) | 0].tip.getWorldPosition(_p);
          puffs.emit(_p, rs() * .4, -1.3 - Math.random() * .6, rs() * .4, 1, .08, .5, 0xEFEAE2, .42);
        }
      }
      if (puffs) puffs.update(dt);
      spin += dt * (.6 + speedN * 3 + fl * 7);
      backSpiral.rotation.z = -spin;
      backSpiral.scale.setScalar(1 + s.beat * .1);

      const on = 1 - dim;
      core.emissiveIntensity = (1.6 + s.beat * 1.6) * on;
      coreBall.scale.setScalar((1 + s.beat * .12) * (1 - .6 * dim));
      halo.material.opacity = (.35 + s.beat * .4) * on;
      spiral.material.opacity = .8 * on;
      spiral.material.rotation = -t * 2.5;
      antBall.material.emissiveIntensity = .8 + s.beat * 1.6;
      ledA.material.emissiveIntensity = s.beat > .5 ? 2.5 : .4;
      ledB.material.emissiveIntensity = s.beat > .5 ? .4 : 1.8;
      if (ritual) applyRitual(ritual, dt, t, fx);
    },
    setRitual(r) {
      ritual = r;
      if (r) return;
      head.position.set(0, .8, 0); head.rotation.set(0, 0, 0); head.scale.setScalar(1);
      headJet.visible = false;
    },
    // Le corps resté près de la radio pendant la mission : une copie figée dans la pose du moment,
    // sans le casque, posée dans le monde à sa place. Géométries et matériaux partagés.
    dispose() { puffs?.dispose(); },
  };
}
