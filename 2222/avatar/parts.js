// Outils communs de la sonde (avatar/) : matières, textures, ressorts, foulée, saut, plané, poussière.
// Repris de la planche de l'atelier (https://claude.ai/artifact/8Qaq3vVg34LeQR9s4qo1s6, 23/12).
import * as THREE from 'three';
import { coreSpiralTex } from '../cosmetics.js';

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, k) => a + (b - a) * k;
export const easeOut = x => 1 - Math.pow(1 - x, 3);
export const easeIO = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
export const SMOOTH = s => s * s * (3 - 2 * s);
export const rs = () => Math.random() - .5;
export const qz = (x, q) => (q ? Math.round(x / q) * q : x);
export function spring(k = 160, d = 16, x = 0) {
  return { x, v: 0, step(t, dt) { this.v += ((t - this.x) * k - this.v * d) * dt; this.x += this.v * dt; return this.x; } };
}
export function vspring(k, d) {
  const x = new THREE.Vector3(), v = new THREE.Vector3(), f = new THREE.Vector3();
  let init = false;
  return {
    step(t, dt) {
      // Premier pas, ou saut de plus de 4 u (chargement, téléportation) : on se pose sans traverser le monde.
      if (!init || x.distanceToSquared(t) > 16) { x.copy(t); v.set(0, 0, 0); init = true; }
      f.subVectors(t, x).multiplyScalar(k).addScaledVector(v, -d); v.addScaledVector(f, dt); x.addScaledVector(v, dt); return x;
    },
  };
}
export function mesh(geo, mat, parent, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (parent) parent.add(m); return m; }
export function grp(parent, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); if (parent) parent.add(g); return g; }
export const basic = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, ...o });
export const css = h => '#' + h.toString(16).padStart(6, '0');
// Sphère percée d'un trou rond face à +Z (la visière).
export function cutSphere(r, ang, ws = 40, hs = 28) {
  const g = new THREE.SphereGeometry(r, ws, hs), pos = g.attributes.position, idx = g.index.array, keep = [], c = Math.cos(ang);
  for (let i = 0; i < idx.length; i += 3) {
    const z = (pos.getZ(idx[i]) + pos.getZ(idx[i + 1]) + pos.getZ(idx[i + 2])) / 3;
    if (z / r < c) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  }
  g.setIndex(keep); return g;
}
const _texCache = {};
// Textures dessinées une fois, partagées par toutes les sondes (jeu, atelier, aperçu du menu Tab).
export function canvasTex(key, w, h, draw, srgb = true) {
  if (_texCache[key]) return _texCache[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return _texCache[key] = t;
}
export const glowTex = () => canvasTex('glow', 128, 128, (g, w) => {
  const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, w);
});
export const spiralTex = coreSpiralTex;
export function glowSprite(size, color, opacity = .6) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  s.scale.setScalar(size); s.renderOrder = 4; return s;
}
export function backSpiralAt(parent, x, y, z, size = .22) {
  const sp = mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: spiralTex(), color: 0x8E5CFF, transparent: true, depthWrite: false }), parent, x, y, z);
  sp.rotation.y = Math.PI;
  return sp;
}

// ── Couleurs ──────────────────────────────────────────────────────────────────
// « Base » : les couleurs du Scaphandre (planche 6). Une couleur choisie = le liseré (tout ce qui était
// orange : ceinture, gants, bagues, cape, doudoune) et la lumière du cœur.
export const PAL = { suit: 0xF3EEE4, trim: 0xFF7A3D, grey: 0xC9C2B6, boots: 0x5B566A };
export const COLORS = [
  { id: 'orange', trim: 0xFF7A3D, hex: 0xFFE7B8 }, { id: 'menthe', trim: 0x2FBF7F, hex: 0x8CFFC0 },
  { id: 'bleu', trim: 0x4A7CE6, hex: 0xA3C4FF }, { id: 'citron', trim: 0xE9B91E, hex: 0xFFF0A0 },
  // Les cœurs rares du mécano (cosmetics.js, mêmes id) : portés, ils remplacent la couleur de l'atelier.
  { id: 'turquoise', trim: 0x14B5A8, hex: 0x5FF2E0, shop: true }, { id: 'rose', trim: 0xF2558F, hex: 0xFF9FC6, shop: true },
  { id: 'ambre', trim: 0xB8691C, hex: 0xFFB347, shop: true }, { id: 'violet', trim: 0x7442D6, hex: 0xB792FF, shop: true },
];
export const colorOf = id => COLORS.find(c => c.id === id) ?? COLORS[0];

// Kit : chaque pièce a un rôle (suit, trim, grey, boots, cloth, coat). fx : où laisser la poussière et la fumée.
// Phong comme l'ancien Scaphandre (scaphandre.js) : la sonde garde le même rendu sous les lumières du jeu.
export function makeKit(color, fx) {
  const lights = [], trimHex = color.trim, lightHex = color.hex;
  const ph = (c, o = {}) => new THREE.MeshPhongMaterial({ color: c, shininess: 30, ...o });
  const M = {
    suit: ph(PAL.suit, { specular: 0x222222 }), trim: ph(trimHex, { shininess: 40 }), grey: ph(PAL.grey), boots: ph(PAL.boots),
    cloth: ph(PAL.suit, { shininess: 8, side: THREE.DoubleSide }), coat: ph(trimHex, { shininess: 60, side: THREE.DoubleSide }),
  };
  function part(geo, role, parent, x = 0, y = 0, z = 0) {
    const m = mesh(geo, M[role], parent, x, y, z);
    m.castShadow = true;
    return m;
  }
  function light(i = 1.6, hex = lightHex) { const m = ph(hex, { emissive: hex, emissiveIntensity: i }); m.userData.i = i; lights.push(m); return m; }
  let dim = 0, wake = 0, standby = 0;
  return {
    lightHex, trimHex, light, part, M, fx, lights,
    // Cœur éteint (dim 1) pendant l'arrivée ; corps en veille (standby) ou qui se rallume (wake) au décrochage.
    setDim(k) { dim = k; },
    setRitualLights(w, s) { wake = w; standby = s; },
    pulse(beat, t) {
      const blink = standby > .5 ? (Math.sin(t * 2) > .7 ? .6 : .03) : 1;
      lights.forEach(m => { m.emissiveIntensity = m.userData.i * (1 + beat * .8 + wake * 2) * (1 - dim) * blink; });
    },
  };
}

// ── Foulée, saut, plané ───────────────────────────────────────────────────────
export const WALKS = {
  normale: { lw: 1, lift: .13, bob: .035, arm: .6, quant: 0, float: 0, chalo: 0, footX: 1 },
  chaloupee: { lw: .95, lift: .11, bob: .055, arm: .75, quant: 0, float: 0, chalo: 1, footX: .7 },
  lunaire: { lw: 1.6, lift: .32, bob: .012, arm: .3, quant: 0, float: .06, chalo: 0, footX: 1 },
  robot: { lw: .75, lift: .08, bob: .03, arm: .5, quant: .24, float: 0, chalo: 0, footX: 1 },
};
// Chaloupé : le poids passe sur le pied d'appui (le bassin glisse de ce côté et la hanche libre descend),
// le bassin tourne avec la jambe qui avance, les épaules à contre-sens, le buste un peu en arrière ; la tête reste droite.
export function chalo(W, phase, m) {
  const k = W.chalo * m, s = Math.sin(phase);
  return { x: -s * .065 * k, roll: -s * .12 * k, troll: s * .07 * k, twist: -s * .18 * k, counter: s * .28 * k, back: .1 * k };
}
// Pieds posés : la phase avance avec la distance parcourue, la botte reste fixe au sol pendant l'appui.
export function makeGait(base) {
  return {
    phase: 0, last: 0, lw: base, moving: 0,
    step(c) {
      const L = lerp(base, base * 1.35, c.sprintT);
      this.lw = lerp(this.lw, L * clamp(c.speed / 5, .3, 1), Math.min(1, c.dt * 6));
      this.phase += (c.dist - this.last) * Math.PI / this.lw; this.last = c.dist;
      this.moving = lerp(this.moving, c.onGround && c.speed > .25 ? 1 : 0, Math.min(1, c.dt * 7));
    },
    foot(i, lift) {
      const u = (((this.phase + i * Math.PI) / Math.PI) % 2 + 2) % 2;
      let z, y = 0, p = 0;
      if (u < 1) z = this.lw / 2 - u * this.lw;
      else { const k = u - 1; z = -this.lw / 2 + SMOOTH(k) * this.lw; y = Math.sin(Math.PI * k) * lift; p = Math.sin(TAU * k) * .35; }
      return { u, z: z * this.moving, y: y * this.moving, p: p * this.moving };
    },
  };
}
// Saut v1 : ressorts vifs ; glideS = vol plané, burst = double saut.
export function makeAir() {
  return {
    air: spring(140, 18), sq: spring(220, 12), a: 0, k: 0, glideS: 0, burst: 0, fl: 0,
    step(c) {
      this.a = clamp(this.air.step(c.onGround ? 0 : 1, c.dt), 0, 1);
      this.glideS = lerp(this.glideS, c.gliding ? 1 : 0, Math.min(1, c.dt * 8));
      if (c.jumped === 2) this.burst = 1;
      this.burst = Math.max(0, this.burst - c.dt * 2.5);
      if (c.jumped) this.sq.v += c.jumped === 2 ? 3 : 5;
      if (c.landed) this.sq.v -= c.landed * 9;
      this.k = this.sq.step(0, c.dt);
      this.fl = Math.max(this.glideS, this.burst);
    },
  };
}
// Double saut : salto (celui de la v1), pirouette, ou rien (bond, ramassé).
export function makeFlip(att) {
  let t = -1;
  return function (c, flip) {
    if (c.jumped === 2 && att.jump !== 'bond') t = 0;
    if (t < 0) return;
    t += c.dt / (att.jump === 'salto' ? .55 : .7);
    const k = Math.min(1, t);
    if (att.jump === 'salto') flip.rotation.x = easeOut(k) * TAU; else flip.rotation.y = easeIO(k) * TAU;
    if (t >= 1) { t = -1; flip.rotation.set(0, 0, 0); }
  };
}
export const _p = new THREE.Vector3();
export function stepFeet(feet, gait, air, c, o) {
  feet.forEach(f => {
    const i = f.s < 0 ? 0 : 1, fp = gait.foot(i, o.lift * lerp(1, 1.5, c.sprintT));
    const ty = lerp(o.y0 + .13, o.y0 + .04 + Math.sin(c.t * 3 + i) * .02, air.glideS), tz = lerp(i ? -.1 : .16, -.13, air.glideS);
    f.g.position.set(f.s * o.x, lerp(o.y0 + fp.y, ty, air.a), lerp(fp.z, tz, air.a));
    f.g.rotation.x = lerp(fp.p, lerp(i ? .4 : -.3, .5, air.glideS), air.a);
    if (o.puff && gait.moving > .5 && c.speed > 2 && f.lastU > 1.5 && fp.u < .5) { f.g.getWorldPosition(_p); _p.y = c.pos.y + .06; o.puff(_p); }
    f.lastU = fp.u;
  });
}
export const dustFn = kit => p => { for (let n = 0; n < kit.fx.dustN; n++) kit.fx.emit(p, rs() * .8, .3 + Math.random() * .3, rs() * .8, .55, .1, .32, kit.fx.dust, .45, .3); };
export function landRing(kit, c) {
  if (c.landed <= .25) return;
  const n = kit.fx.dustN * 4;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    _p.set(c.pos.x + Math.cos(a) * .25, c.pos.y + .06, c.pos.z + Math.sin(a) * .25);
    kit.fx.emit(_p, Math.cos(a) * 2.6 * c.landed, .15, Math.sin(a) * 2.6 * c.landed, .6, .1, .3, kit.fx.dust, .6, .1);
  }
}
// Plané : jetpack (flammes et fumée), hélice au sommet de la tête, ou rien (planeur, bras en croix).
function makeFireJet(parent, x, y, z) {
  const jet = grp(parent, x, y, z); jet.rotation.x = Math.PI;
  const h = .34;
  mesh(new THREE.ConeGeometry(.05, h, 14, 1, true), basic(0xFF8A3D, { transparent: true, opacity: .8, depthWrite: false, blending: THREE.AdditiveBlending }), jet, 0, h / 2, 0);
  mesh(new THREE.ConeGeometry(.026, h * .6, 10, 1, true), basic(0xFFF0B0, { transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending }), jet, 0, h * .3, 0);
  const gl = glowSprite(.4, 0xFFA060, .6); gl.position.y = .04; jet.add(gl);
  const tip = new THREE.Object3D(); tip.position.y = h * .85; jet.add(tip);
  jet.visible = false;
  return { jet, gl, tip };
}
export function makeGlide(kit, att, jetsAt, crown, hands) {
  const jets = att.glide === 'jetpack' ? jetsAt.map(([p, x, y, z]) => makeFireJet(p, x, y, z)) : [];
  let prop = null, blades = null;
  if (att.glide === 'helice') {
    prop = grp(crown, 0, .1, 0);
    kit.part(new THREE.CylinderGeometry(.012, .012, .16, 6), 'boots', prop, 0, .06, 0);
    blades = grp(prop, 0, .15, 0);
    kit.part(new THREE.SphereGeometry(.035, 10, 8), 'trim', blades);
    for (const s of [-1, 1]) kit.part(new THREE.BoxGeometry(.34, .012, .07), 'trim', blades, s * .18, 0, 0).rotation.x = s * .25;
  }
  let acc = 0, spin = 0;
  const fx = kit.fx;
  return {
    update(c, air) {
      const fl = air.fl;
      jets.forEach(({ jet, gl, tip }, i) => {
        jet.visible = fl > .02;
        const w = .75 + .45 * fl;
        jet.scale.set(w, fl * (.85 + .22 * Math.sin(c.t * 47 + i * 2.1) + air.burst * .8), w);
        gl.material.opacity = .65 * fl;
        if (c.jumped === 2) { tip.getWorldPosition(_p); for (let n = 0; n < 6; n++) fx.emit(_p, rs() * 1.2, -2.5 - Math.random(), rs() * 1.2, .7, .1, .5, fx.smoke, .55); }
      });
      if (jets.length) {
        acc += c.dt * fx.smokeRate * air.glideS;
        while (acc >= 1) { acc -= 1; jets[(Math.random() * 2) | 0].tip.getWorldPosition(_p); fx.emit(_p, rs() * .4, -1.3 - Math.random() * .6, rs() * .4, 1, .08, .5, fx.smoke, .42); }
      }
      if (prop) {
        const k = Math.max(air.glideS, air.burst * .6);
        prop.scale.setScalar(Math.max(.001, SMOOTH(clamp(k * 1.5, 0, 1))));
        prop.visible = k > .01;
        spin += c.dt * (6 + 30 * k); blades.rotation.y = spin;
      }
      if (att.glide === 'planeur' && air.glideS > .5 && hands.length) {
        acc += c.dt * fx.smokeRate;
        while (acc >= 1) { acc -= 1; hands[(Math.random() * hands.length) | 0].getWorldPosition(_p); fx.emit(_p, rs() * .2, -.1, rs() * .2, .8, .05, .02, kit.lightHex, .9, -.1); }
      }
    },
  };
}
// Les bras selon l'attitude : en l'air, en vol plané (planeur : en croix ; hélice : levés), au repos.
export function poseArms(arms, c, gait, air, att, W, idle) {
  const m = gait.moving, armA = (W.arm + .25 * c.sprintT) * m;
  const gx = att.glide === 'planeur' ? 0 : att.glide === 'helice' ? -.2 : .35;
  const gz = att.glide === 'planeur' ? 1.5 : att.glide === 'helice' ? 2.6 : 1.25;
  arms.forEach(({ s, sh }, i) => {
    const swing = qz(armA * Math.cos(gait.phase + i * Math.PI), W.quant);
    sh.rotation.x = lerp(lerp(swing + c.sprintT * .25 * m, -.3, air.a), gx, air.glideS) - c.beat * .12 * idle;
    sh.rotation.z = s * (.16 + W.chalo * .2 * m + air.a * 2.1 * (1 - air.glideS) + air.glideS * gz);
  });
}
// Pose du cou, partagée : la tête suit le virage, regarde autour d'elle à l'arrêt, hoche sur le temps.
export function poseNeck(neck, headY, c, lean, idle, W, levelZ = 0, levelY = 0) {
  const look = c.still > 2.5 && !c.pose ? Math.sin(c.t * .6) * .5 : clamp(c.turn * .08, -.5, .5);
  neck.rotation.y = headY.step(qz(look, W.quant), c.dt) + levelY;
  neck.rotation.x = -lean * .6 + c.beat * (.06 + .12 * idle);
  neck.rotation.z = levelZ;
}
export function mountHead(neck, head) { head.g.position.y = head.r * .68; neck.add(head.g); head.front = grp(head.g, 0, head.r * .45, head.r * .9); }
