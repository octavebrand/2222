// La sonde du joueur, composée dans l'atelier (creator.js) : une tête, un style, une couleur, des accessoires,
// une attitude (saut, plané, démarche). Planche de l'atelier validée le 23/12 :
// https://claude.ai/artifact/8Qaq3vVg34LeQR9s4qo1s6. Remplace l'ancien scaphandre.js : le Scaphandre et son
// Casque en sont le choix par défaut. Animée par player.js (animateAvatar), essayée dans le menu Tab (cosmetics.js).
// Choix sauvegardé avec la partie (saveManager.js) et gardé sur l'appareil pour l'exploration.
import * as THREE from 'three';
import { lookOf, paintTex } from '../cosmetics.js';
import { lerp, glowTex, makeKit, colorOf } from './parts.js';
import { HEADS, headFacettes } from './heads.js';
import { STYLES } from './styles.js';
import { makeAccessories } from './accessories.js';
import { traitify } from './trait.js';

export const CHOICES = {
  head: ['casque', 'visiere', 'capuche', 'ecran', 'tele', 'enceinte', 'bocal', 'lanterne', 'cristal', 'planete'],
  style: ['scaph', 'cire', 'doudoune', 'trait', 'facettes', 'boite', 'silhouette', 'instrument', 'flotteur', 'sonde'],
  light: ['orange', 'menthe', 'bleu', 'citron'],
  acc: ['audio', 'compagnon', 'ballon', 'fleur', 'nuage', 'orbite'],
  jump: ['bond', 'salto', 'pirouette'],
  glide: ['jetpack', 'helice', 'planeur'],
  walk: ['normale', 'chaloupee', 'lunaire', 'robot'],
};
// Styles qui viennent avec leur tête (le choix de tête ne s'applique pas).
export const OWN_HEADS = { facettes: headFacettes };
export const ownHead = style => style === 'sonde' || !!OWN_HEADS[style];
export const DEFAULT_SONDE = { head: 'casque', style: 'scaph', light: 'orange', acc: [], jump: 'bond', glide: 'jetpack', walk: 'normale', id: '847' };

function normalize(o) {
  const c = { ...DEFAULT_SONDE };
  for (const k of ['head', 'style', 'light', 'jump', 'glide', 'walk']) if (CHOICES[k].includes(o?.[k])) c[k] = o[k];
  c.acc = (o?.acc ?? []).filter(a => CHOICES.acc.includes(a));
  if (typeof o?.id === 'string') c.id = o.id.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || DEFAULT_SONDE.id;
  return c;
}
// Avant l'atelier, la boule se choisissait dans le menu Tab (localStorage 'avatar').
function _stored() {
  try {
    const s = JSON.parse(localStorage.getItem('sonde') || 'null');
    if (s) return normalize(s);
    if (localStorage.getItem('avatar') === 'sonde') return normalize({ style: 'sonde' });
  } catch {}
  return normalize(null);
}
let _cfg = _stored();
export const getSonde = () => _cfg;
export function setSonde(c) {
  _cfg = normalize(c);
  try { localStorage.setItem('sonde', JSON.stringify(_cfg)); } catch {}
}
export const getSondeSave = () => ({ ..._cfg, acc: [..._cfg.acc] });
// Partie sans sonde enregistrée (avant l'atelier) : celle de l'appareil.
export function restoreSondeSave(o) { _cfg = o ? normalize(o) : _stored(); }

// ── Fumée et poussière : un seul Points, taille et opacité par particule ─────────
function makePuffs(parent, N, renderer, camera) {
  const pos = new Float32Array(N * 3), size = new Float32Array(N), alpha = new Float32Array(N), col = new Float32Array(N * 3);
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

// cfg : la sonde (getSonde()) ; core : le cœur porté (cosmétique du mécano), qui remplace la couleur s'il est rare.
// o : { parent (le monde, pour la poussière et ce qui flotte à part), renderer, camera, N, dust, smoke, cable, lite }.
export function makeAvatar(cfg, o) {
  const color = colorOf(o.core && o.core !== 'blanc' ? o.core : cfg.light);
  const puffs = makePuffs(o.parent, o.N ?? 96, o.renderer, o.camera);
  const fx = {
    parent: o.parent, emit: puffs.emit, dust: o.dust ?? 0xD9CDB4, smoke: o.smoke ?? 0xEFEAE2, cable: o.cable ?? 0x3A3448,
    dustN: o.lite ? 1 : 3, smokeRate: o.lite ? 14 : 34,
  };
  const kit = makeKit(color, fx);
  const sonde = cfg.style === 'sonde';
  const head = sonde ? null : (OWN_HEADS[cfg.style] ?? HEADS[cfg.head])(kit);
  const att = { jump: cfg.jump, glide: cfg.glide, walk: cfg.walk };
  const body = STYLES[cfg.style](kit, head, att);
  const group = new THREE.Group(); group.add(body.root);
  const accs = sonde ? null : makeAccessories(kit, body, new Set(cfg.acc));
  const trait = cfg.style === 'trait';
  if (trait) traitify(group);
  const paint = [kit.M.suit, kit.M.cloth], rest = paint.map(m => ({ c: m.color.clone(), e: m.emissive.clone(), i: 0 }));
  const wp = new THREE.Vector3(), hp = new THREE.Vector3();
  let beatI = 0, wasBeat = false;
  return {
    group, world: accs?.world ?? null, suit: kit.M.suit, trait, trimHex: color.trim, lightHex: color.hex,
    canLaunch: !!body.canLaunch, ball: sonde,
    // Hauteur du cœur (la lumière du joueur en sort) : le centre de la tête, dans le repère de la sonde.
    get lightY() { return head ? group.worldToLocal(head.g.getWorldPosition(hp)).y : .9; },
    applyLook(look) {
      const P = lookOf('paint', look.paint), tex = paintTex(P.id);
      paint.forEach((m, i) => {
        m.map = tex;
        m.color.setHex(tex ? 0xFFFFFF : P.col);
        m.emissiveMap = P.id === 'lave' ? tex : null;
        m.emissive.setHex(P.id === 'lave' ? 0xFF7A2A : 0x000000);
        m.emissiveIntensity = rest[i].i = P.id === 'lave' ? .5 : 0;
        m.shininess = P.shine ?? 30; m.specular.setHex(P.shine ? 0xFFFFFF : 0x222222);
        m.needsUpdate = true;
        rest[i].c.copy(m.color); rest[i].e.copy(m.emissive);
      });
    },
    // Chute incandescente de l'arrivée (player.js setProbeHeat) : w = 0 → 1, hot = teinte du moment.
    setHeat(w, hot) {
      paint.forEach((m, i) => {
        m.color.copy(rest[i].c).lerp(hot, w);
        m.emissive.copy(rest[i].e).lerp(hot, w);
        m.emissiveIntensity = Math.max(rest[i].i, 1.1 * w);
      });
    },
    // Cœur éteint (k = 1) puis rallumé (player.js setProbeDim).
    setDim(k) { kit.setDim(k); },
    setRitual(r) { body.setRitual?.(r); },
    // s : { dt, t, beat, speed, sprintT, onGround, vy, jumped (0, 1, 2), landed (0 → 1), gliding, flying, turn, accF, dist, still, pose? }
    update(s) {
      const beatHit = s.beat > .9 && !wasBeat;
      wasBeat = s.beat > .9;
      if (beatHit) beatI++;
      group.getWorldPosition(wp);
      const c = {
        ...s, onGround: s.onGround && !s.flying, gliding: s.gliding || s.flying, speedN: Math.min(1.2, s.speed / 9),
        off: 0, clap: 0, beatN: 0, beatI, beatHit, pos: wp, pose: !!s.pose, moving: 0, helice: false,
      };
      body.update(c);
      accs?.update(c);
      kit.pulse(s.beat, s.t);
      puffs.update(s.dt);
    },
    dispose() {
      accs?.dispose();
      puffs.dispose();
      group.parent?.remove(group);
      group.traverse(n => { if (n.geometry) n.geometry.dispose(); });
    },
  };
}
