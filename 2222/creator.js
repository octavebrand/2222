// L'atelier de la sonde : après « nouvelle partie » (main.js), avant l'arrivée en forêt ; rouvert depuis
// l'onglet Sonde du menu Tab pour la retoucher. Planche validée le 23/12 :
// https://claude.ai/artifact/8Qaq3vVg34LeQR9s4qo1s6. Un cube blanc ou noir, la sonde sur un socle qui tourne,
// les choix en onglets à droite. Chaque choix d'attitude se montre sur le socle. Textes : CREATOR (dialogues/common.js).
// Son propre canevas et son propre contexte WebGL, libérés à la fermeture.
import * as THREE from 'three';
import { CREATOR as T } from './dialogues.js';
import { CHOICES, getSonde, setSonde, ownHead, makeAvatar } from './avatar/index.js';
import { COLORS, colorOf, css } from './avatar/parts.js';
import { makeTraitPass } from './avatar/trait.js';
import { setShopOpen } from './idle.js';
import { isLite } from './quality.js';
import { playHoverClick, playValidateClick } from './audio/sfx.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const wrapA = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

const ROOM = {
  blanc: { wall: 0xF1EFEA, floor: 0xE6E3DC, disc: 0xDAD6CE, edge: 0xC9C4BA, ground: 0xC9C2B6, hemi: 1.0, key: 2.3, rim: .5, dust: 0xB4ADA2, smoke: 0xD9D4CB, cable: 0x3A3448 },
  noir: { wall: 0x16141B, floor: 0x1B1921, disc: 0x24212C, edge: 0x34303E, ground: 0x0C0B10, hemi: .55, key: 2.1, rim: 1.4, dust: 0x6E6880, smoke: 0x8E889C, cable: 0xB8B0C8 },
};
const BOX = 20, BOXH = 10;

function _style() {
  const s = document.createElement('style');
  s.id = 'creator-style';
  s.textContent = `
    #creator { position: fixed; inset: 0; z-index: 10000; font-family: 'Press Start 2P', monospace;
      --bg: #ECEAE5; --ink: #1F1B29; --muted: #6D6780; --panel: rgba(250,249,246,.94); --chip: rgba(31,27,41,.04); --line: rgba(31,27,41,.14); }
    #creator[data-room="noir"] { --bg: #0F0E13; --ink: #F1EDF7; --muted: #A49DB5; --panel: rgba(21,19,27,.92); --chip: rgba(255,255,255,.05); --line: rgba(255,255,255,.14); }
    #creator { background: var(--bg); color: var(--ink); --accent: #FF7A3D; }
    #creator canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
    #creator canvas:active { cursor: grabbing; }
    #creator .cr-brand { position: absolute; top: 22px; left: 24px; max-width: 26rem; pointer-events: none; }
    #creator .cr-eyebrow { font-size: 8px; letter-spacing: .2em; text-transform: uppercase; color: var(--accent); }
    #creator h1 { font-size: 15px; line-height: 1.5; margin: 10px 0; font-weight: 400; }
    #creator .cr-lede { margin: 0; font-size: 8px; line-height: 2; color: var(--muted); }
    #creator .cr-panel { position: absolute; top: 0; right: 0; bottom: 0; width: min(580px, 48vw); background: var(--panel);
      border-left: 1px solid var(--line); display: flex; flex-direction: column; }
    /* Les cinq onglets sur une ligne, en boutons pleins : on doit voir du premier coup d'œil qu'il y en a plusieurs. */
    #creator .cr-tabs { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; padding: 18px 16px 16px; border-bottom: 1px solid var(--line); }
    #creator .cr-tabs button { font: inherit; font-size: 8px; color: var(--ink); background: var(--chip); border: 2px solid var(--line); border-radius: 4px;
      padding: 13px 2px; cursor: pointer; white-space: nowrap; }
    #creator .cr-tabs button:hover { border-color: var(--accent); }
    #creator .cr-tabs button.on { color: #fff; background: var(--accent); border-color: var(--accent); }
    #creator .cr-body { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 18px; }
    #creator .cr-sec { display: flex; flex-direction: column; gap: 10px; }
    #creator .cr-sec h2 { margin: 0; font-size: 8px; font-weight: 400; letter-spacing: .15em; text-transform: uppercase; color: var(--muted); display: flex; justify-content: space-between; gap: 8px; }
    #creator .cr-sec h2 span { color: var(--ink); letter-spacing: 0; text-transform: none; }
    #creator .cr-note { margin: 0; font-size: 7px; line-height: 2; color: var(--muted); }
    #creator .cr-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
    #creator .cr-grid.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    #creator .cr-opt { font: inherit; font-size: 9px; color: var(--ink); background: var(--chip); border: 2px solid var(--line); border-radius: 4px;
      padding: 9px 9px; cursor: pointer; text-align: left; display: flex; flex-direction: column; gap: 6px; min-width: 0; line-height: 1.4; }
    #creator .cr-opt small { font-size: 6px; line-height: 1.7; color: var(--muted); }
    #creator .cr-opt.on { border-color: var(--accent); }
    #creator .cr-opt:disabled { opacity: .4; cursor: default; border-style: dashed; }
    #creator .cr-badge { align-self: flex-start; font-size: 6px; letter-spacing: .06em; text-transform: uppercase; padding: 3px 5px; border-radius: 3px;
      background: color-mix(in srgb, var(--accent) 18%, transparent); }
    #creator .cr-sws { display: flex; gap: 12px; flex-wrap: wrap; }
    #creator .cr-sw { width: 36px; height: 36px; border-radius: 50%; border: 2px solid var(--line); cursor: pointer; padding: 0;
      background: radial-gradient(circle, var(--l) 0 36%, var(--c) 40%); }
    #creator .cr-sw.on { box-shadow: 0 0 0 3px var(--bg), 0 0 0 5px var(--c); }
    #creator .cr-foot { border-top: 1px solid var(--line); padding: 14px 16px 18px; display: flex; flex-direction: column; gap: 10px; }
    #creator .cr-field { display: flex; align-items: center; gap: 8px; background: var(--chip); border: 2px solid var(--line); border-radius: 4px; padding: 0 10px; font-size: 8px; color: var(--muted); }
    #creator .cr-field input { flex: 1; min-width: 0; background: none; border: 0; color: var(--ink); font: inherit; font-size: 10px; padding: 10px 0; letter-spacing: .15em; text-transform: uppercase; }
    #creator .cr-field input:focus { outline: none; }
    #creator .cr-row { display: flex; gap: 8px; }
    #creator .cr-go { flex: 1; font: inherit; font-size: 10px; letter-spacing: .08em; color: #fff; background: var(--accent); border: 0; border-radius: 4px; padding: 14px; cursor: pointer; }
    #creator .cr-go.ghost { flex: 0 0 auto; color: var(--ink); background: var(--chip); border: 2px solid var(--line); }
    #creator .cr-dock { position: absolute; left: 24px; bottom: 22px; display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }
    #creator .cr-seg { display: flex; gap: 3px; background: var(--panel); border: 1px solid var(--line); border-radius: 4px; padding: 3px; }
    #creator .cr-seg button { font: inherit; font-size: 8px; color: var(--muted); background: none; border: 0; border-radius: 3px; padding: 7px 10px; cursor: pointer; }
    #creator .cr-seg button.on { background: var(--ink); color: var(--bg); }
    #creator .cr-help { font-size: 7px; line-height: 1.8; color: var(--ink); background: var(--panel); border: 1px solid var(--line); border-radius: 4px; padding: 7px 10px; }
    #creator .cr-tag { position: absolute; left: 0; top: 0; pointer-events: none; white-space: nowrap; transform: translate(-50%, -100%);
      font-size: 8px; letter-spacing: .15em; background: var(--panel); border: 1px solid var(--line); border-radius: 3px; padding: 5px 8px; }
    @media (max-width: 760px) {
      #creator .cr-panel { top: auto; left: 0; width: auto; height: 52%; border-left: 0; border-top: 1px solid var(--line); }
      #creator .cr-tabs button { font-size: 6px; }
      #creator .cr-lede, #creator .cr-help, #creator .cr-tag, #creator .cr-opt small { display: none; }
      #creator .cr-dock { bottom: auto; top: 90px; }
      #creator .cr-grid, #creator .cr-grid.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    }
  `;
  document.head.appendChild(s);
}

let _open = null;
export const isCreatorOpen = () => !!_open;

// mode 'new' : après « nouvelle partie », un seul bouton qui lance la partie. mode 'edit' : depuis le menu Tab,
// Valider ou Annuler (Échap). onDone(validé) à la fermeture.
export function openCreator({ mode = 'new', onDone } = {}) {
  if (_open) return;
  if (!document.getElementById('creator-style')) _style();
  const state = { ...getSonde(), acc: new Set(getSonde().acc) };
  let roomId = 'noir';
  try { if (ROOM[localStorage.getItem('sonde-atelier-room')]) roomId = localStorage.getItem('sonde-atelier-room'); } catch {}
  let tab = 'head';

  const el = document.createElement('div');
  el.id = 'creator';
  el.innerHTML = `
    <canvas></canvas>
    <div class="cr-brand"><div class="cr-eyebrow">${T.eyebrow}</div><h1>${T.title}</h1><p class="cr-lede">${T.lede}</p></div>
    <div class="cr-tag"></div>
    <div class="cr-dock">
      <div class="cr-seg cr-room">${Object.keys(ROOM).map(r => `<button data-room="${r}">${T.room[r]}</button>`).join('')}</div>
      <div class="cr-help">${T.help}</div>
    </div>
    <aside class="cr-panel">
      <div class="cr-tabs">${Object.entries(T.tabs).map(([k, v]) => `<button data-tab="${k}">${v}</button>`).join('')}</div>
      <div class="cr-body"></div>
      <div class="cr-foot">
        <label class="cr-field">${T.id} SONDE-<input maxlength="6" spellcheck="false" autocomplete="off"></label>
        <div class="cr-row">${mode === 'edit' ? `<button class="cr-go ghost" data-act="cancel">${T.cancel}</button><button class="cr-go" data-act="save">${T.save}</button>`
          : `<button class="cr-go" data-act="save">${T.go}</button>`}</div>
      </div>
    </aside>`;
  document.body.appendChild(el);
  const $ = s => el.querySelector(s), body = $('.cr-body'), canvas = $('canvas'), tagEl = $('.cr-tag'), panel = $('.cr-panel'), idIn = $('input');
  idIn.value = state.id;

  // ── Studio ──────────────────────────────────────────────────────────────────
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.shadowMap.enabled = !isLite();
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, .1, 100);
  const wallMat = new THREE.MeshStandardMaterial({ side: THREE.BackSide, roughness: .95 });
  const room = new THREE.Mesh(new THREE.BoxGeometry(BOX, BOXH, BOX), wallMat); room.position.y = BOXH / 2;
  const floorMat = new THREE.MeshStandardMaterial({ roughness: .95 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(BOX, BOX), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.y = .002; floor.receiveShadow = true;
  const edgeMat = new THREE.LineBasicMaterial();
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(BOX, BOXH, BOX)), edgeMat); edges.position.y = BOXH / 2;
  const discMat = new THREE.MeshStandardMaterial({ roughness: .9 });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.3, 72), discMat); disc.rotation.x = -Math.PI / 2; disc.position.y = .006; disc.receiveShadow = true;
  const hemi = new THREE.HemisphereLight(0xFFFFFF, 0xC9C2B6, 1);
  const key = new THREE.DirectionalLight(0xFFF4E6, 2.3);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 });
  key.shadow.bias = -.0004; key.shadow.normalBias = .02;
  const fill = new THREE.DirectionalLight(0xDDE6FF, .5); fill.position.set(-6, 3, 3);
  const rim = new THREE.DirectionalLight(0xFFFFFF, .5); rim.position.set(0, 5, -7);
  scene.add(room, floor, edges, disc, hemi, key, key.target, fill, rim);
  const trait = makeTraitPass();
  let RM = ROOM[roomId];
  function applyRoom() {
    RM = ROOM[roomId];
    el.dataset.room = roomId;
    wallMat.color.setHex(RM.wall); wallMat.emissive.setHex(RM.wall).multiplyScalar(roomId === 'blanc' ? .55 : .25);
    floorMat.color.setHex(RM.floor); discMat.color.setHex(RM.disc); edgeMat.color.setHex(RM.edge);
    hemi.groundColor.setHex(RM.ground); hemi.intensity = RM.hemi; key.intensity = RM.key; rim.intensity = RM.rim;
    scene.background = new THREE.Color(RM.wall);
  }

  let av = null;
  function rebuild() {
    av?.dispose();
    av = makeAvatar({ ...state, acc: [...state.acc] }, { parent: scene, renderer, camera, N: 400, dust: RM.dust, smoke: RM.smoke, cable: RM.cable, lite: isLite() });
    scene.add(av.group);
    el.style.setProperty('--accent', css(colorOf(state.light).trim));
    render();
  }

  // ── Panneau ────────────────────────────────────────────────────────────────
  const opt = (kind, id, [name, desc], badge = '') => `<button class="cr-opt${state[kind] === id || (kind === 'acc' && state.acc.has(id)) ? ' on' : ''}" data-kind="${kind}" data-v="${id}"
    ${(kind === 'head' && ownHead(state.style)) || (kind === 'acc' && state.style === 'sonde') ? 'disabled' : ''}>${name}${desc ? `<small>${desc}</small>` : ''}${badge ? `<span class="cr-badge">${badge}</span>` : ''}</button>`;
  const sec = (kind, title, label, grid, note = '', cls = '') => `<div class="cr-sec"><h2>${title}<span>${label}</span></h2>
    <div class="cr-grid ${cls}">${grid}</div>${note ? `<p class="cr-note">${note}</p>` : ''}</div>`;
  const name = (kind, id) => T.opts[kind][id][0];
  function render() {
    el.querySelectorAll('.cr-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    el.querySelectorAll('.cr-room button').forEach(b => b.classList.toggle('on', b.dataset.room === roomId));
    const ball = state.style === 'sonde';
    if (tab === 'head') body.innerHTML = sec('head', T.sec.head, ownHead(state.style) ? '—' : name('head', state.head),
      CHOICES.head.map(id => opt('head', id, T.opts.head[id], id === 'casque' ? T.badgeGame : '')).join(''),
      ball ? T.headBall : ownHead(state.style) ? T.headOwn : T.headNote);
    else if (tab === 'style') body.innerHTML = sec('style', T.sec.style, name('style', state.style),
      CHOICES.style.map(id => opt('style', id, T.opts.style[id], id === 'scaph' ? T.badgeGame : '')).join(''));
    else if (tab === 'light') body.innerHTML = `<div class="cr-sec"><h2>${T.sec.light}<span>${T.opts.light[state.light]}</span></h2>
      <div class="cr-sws">${CHOICES.light.map(id => { const c = colorOf(id);
        return `<button class="cr-sw${state.light === id ? ' on' : ''}" data-kind="light" data-v="${id}" aria-label="${T.opts.light[id]}" style="--c:${css(c.trim)};--l:${css(c.hex)}"></button>`; }).join('')}</div>
      <p class="cr-note">${T.lightNote}</p></div>`;
    else if (tab === 'acc') body.innerHTML = sec('acc', T.sec.acc, state.acc.size ? [...state.acc].map(a => name('acc', a)).join(', ') : T.none,
      CHOICES.acc.map(id => opt('acc', id, T.opts.acc[id])).join(''), ball ? T.accBall : T.accNote);
    else body.innerHTML = ['jump', 'glide', 'walk'].map(k => sec(k, T.sec[k], name(k, state[k]),
      CHOICES[k].map(id => opt(k, id, T.opts[k][id], id === 'bond' && k === 'jump' ? T.badgeGame : '')).join(''), '', k === 'walk' ? '' : 'three')).join('');
  }

  // ── Mouvement : la sonde sur son socle, et les démonstrations d'attitude ────
  const me = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), vy: 0, onGround: true, jumps: 2, facing: .5, sprintT: 0,
    dist: 0, turn: 0, accF: 0, lastSpeed: 0, still: 0, jumped: 0, landed: 0, gliding: false };
  let show = null, poseYaw = .5, dragAt = -9, drag = null, jumpQueued = false, holdJump = false;
  function stepMover(m, inp, dt) {
    m.sprintT = Math.max(0, m.sprintT - dt / .2);
    const sp = 5 * Math.min(1, inp.len), k = Math.min(1, dt * (m.onGround ? 14 : 5));
    m.vel.x += (inp.x * sp - m.vel.x) * k; m.vel.z += (inp.z * sp - m.vel.z) * k;
    m.pos.x += m.vel.x * dt; m.pos.z += m.vel.z * dt;
    const speed = Math.hypot(m.vel.x, m.vel.z);
    m.dist += speed * dt;
    m.accF = lerp(m.accF, (speed - m.lastSpeed) / dt, Math.min(1, dt * 10)); m.lastSpeed = speed;
    if (speed > .4) {
      const st = wrapA(Math.atan2(m.vel.x, m.vel.z) - m.facing) * Math.min(1, dt * 12);
      m.facing = wrapA(m.facing + st);
      m.turn = lerp(m.turn, st / dt, Math.min(1, dt * 8));
    } else m.turn = lerp(m.turn, 0, Math.min(1, dt * 8));
    m.still = speed < .3 && m.onGround ? m.still + dt : 0;
    m.jumped = 0; m.landed = 0;
    if (inp.jump && m.jumps > 0) { m.vy = m.jumps === 2 ? 9 : 8.5; m.jumped = 3 - m.jumps; m.jumps--; m.onGround = false; }
    m.gliding = !m.onGround && inp.hold && m.vy < 0;
    if (m.gliding) m.vy = Math.max(m.vy - 4 * dt, -1.2); else m.vy -= 25 * dt;
    m.pos.y += m.vy * dt;
    if (m.pos.y <= 0) {
      if (!m.onGround) m.landed = Math.min(1, -m.vy / 14);
      m.pos.y = 0; m.vy = 0; m.onGround = true; m.jumps = 2;
    }
  }
  function circleInput(m, R) {
    const rx = m.pos.x, rz = m.pos.z, r = Math.hypot(rx, rz);
    // Au centre exact, la tangente n'existe pas : on part d'abord vers l'extérieur, du côté où la sonde regarde.
    if (r < .05) return { x: Math.sin(m.facing), z: Math.cos(m.facing), len: 1 };
    const corr = clamp((R - r) * .7, -2.5, 2.5);
    const x = -rz / r + rx / r * corr, z = rx / r + rz / r * corr, l = Math.hypot(x, z) || 1;
    return { x: x / l, z: z / l, len: 1 };
  }
  const showOff = kind => { show = { kind, t0: performance.now() / 1000, step: 0 }; };

  // ── Caméra : la sonde au milieu de la place libre (à gauche du panneau, au-dessus sur téléphone) ──
  let phone = false, visFrac = 1, camInit = false;
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  const fitDist = h => h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * visFrac);
  function resize() {
    const W = innerWidth, H = innerHeight, r = panel.getBoundingClientRect();
    phone = W <= 760;
    renderer.setSize(W, H, false);
    let fw = W, fh = H, ox = 0, oy = 0;
    if (phone) { fh = H + r.height; oy = r.height; } else { fw = W + r.width; ox = r.width; }
    camera.aspect = fw / fh;
    camera.setViewOffset(fw, fh, ox, oy, W, H);
    camera.updateProjectionMatrix();
    visFrac = phone ? (H - r.height) / fh : 1;
  }
  function updateCamera(dt) {
    const d = fitDist(show?.kind === 'walk' ? 5.4 : show ? 4.6 : 3.7), el = .24;
    const tl = new THREE.Vector3(0, 1 + me.pos.y * .6, 0), tp = new THREE.Vector3(0, tl.y + Math.sin(el) * d, Math.cos(el) * d);
    if (!camInit) { camPos.copy(tp); camLook.copy(tl); camInit = true; }
    const k = Math.min(1, dt * 5);
    camPos.lerp(tp, k); camLook.lerp(tl, k);
    camera.position.copy(camPos); camera.lookAt(camLook);
    key.target.position.set(me.pos.x, 0, me.pos.z);
    key.position.set(me.pos.x + 3.5, 8, me.pos.z + 4.5);
  }

  // ── Entrées ─────────────────────────────────────────────────────────────────
  function close(ok) {
    if (!_open) return;
    if (ok) setSonde({ ...state, acc: [...state.acc], id: idIn.value });
    cancelAnimationFrame(raf);
    removeEventListener('keydown', onKey, true); removeEventListener('keyup', onKeyUp, true); removeEventListener('resize', resize);
    av?.dispose(); trait.dispose();
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    renderer.dispose(); renderer.forceContextLoss();
    el.remove();
    _open = null;
    if (mode === 'edit') setShopOpen(false);
    onDone?.(ok);
  }
  // En capture : le jeu ne voit pas les touches tant que l'atelier est ouvert.
  function onKey(e) {
    if (e.target === idIn) { if (e.code === 'Enter') idIn.blur(); e.stopPropagation(); return; }
    e.stopPropagation();
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) jumpQueued = true; holdJump = true; }
    else if (e.code === 'Escape' && mode === 'edit') close(false);
    else if (e.code === 'Tab') e.preventDefault();
  }
  function onKeyUp(e) { e.stopPropagation(); if (e.code === 'Space') holdJump = false; }
  addEventListener('keydown', onKey, true); addEventListener('keyup', onKeyUp, true); addEventListener('resize', resize);
  idIn.addEventListener('input', () => { idIn.value = idIn.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); state.id = idIn.value; });

  canvas.addEventListener('pointerdown', e => { drag = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (drag === null) return; poseYaw += (e.clientX - drag) * .008; drag = e.clientX; dragAt = performance.now() / 1000; });
  canvas.addEventListener('pointerup', () => { drag = null; });
  el.addEventListener('mouseover', e => { if (e.target.closest('button') && !e.target.closest('button').contains(e.relatedTarget)) playHoverClick(); });
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    playValidateClick();
    if (b.dataset.act) { close(b.dataset.act === 'save'); return; }
    if (b.dataset.tab) { tab = b.dataset.tab; render(); return; }
    if (b.dataset.room) {
      roomId = b.dataset.room;
      try { localStorage.setItem('sonde-atelier-room', roomId); } catch {}
      applyRoom(); rebuild(); b.blur(); return;
    }
    const { kind, v } = b.dataset;
    if (kind === 'acc') state.acc.has(v) ? state.acc.delete(v) : state.acc.add(v);
    else state[kind] = v;
    rebuild();
    if (kind === 'jump' || kind === 'glide' || kind === 'walk') showOff(kind);
    b.blur();
  });

  // ── Boucle ──────────────────────────────────────────────────────────────────
  let raf = 0, last = performance.now() / 1000;
  const _lp = new THREE.Vector3();
  function frame() {
    raf = requestAnimationFrame(frame);
    const now = performance.now() / 1000, dt = Math.min(1 / 30, now - last);
    if (dt < 1e-4) return;
    last = now;
    let inp = { x: 0, z: 0, len: 0, jump: jumpQueued, hold: holdJump };
    if (show) {
      const lt = now - show.t0;
      if (show.kind === 'walk') {
        // Un tour et demi du socle, puis retour au centre.
        const r = Math.hypot(me.pos.x, me.pos.z);
        if (lt < 5.5) inp = { ...circleInput(me, .95), jump: false, hold: false };
        else if (r > .08) inp = { x: -me.pos.x / r, z: -me.pos.z / r, len: Math.min(1, r * 2), jump: false, hold: false };
        else { show = null; poseYaw = me.facing; me.vel.set(0, 0, 0); }
      } else {
        if (show.step === 0) { inp.jump = true; show.step = 1; }
        else if (show.step === 1 && lt > (show.kind === 'jump' ? .55 : .3)) { inp.jump = true; show.step = 2; }
        if (show.kind === 'glide' && show.step === 2) inp.hold = true;
        if (lt > 3 || (show.step === 2 && lt > .7 && me.onGround)) show = null;
      }
    }
    jumpQueued = false;
    stepMover(me, inp, dt);
    if (show?.kind !== 'walk') {
      if (drag === null && now - dragAt > 2.5) poseYaw += dt * .35;
      me.facing = poseYaw;
    }
    av.group.position.copy(me.pos);
    av.group.rotation.y = me.facing;
    av.update({ dt, t: now, beat: 0, speed: me.lastSpeed, sprintT: me.sprintT, onGround: me.onGround, vy: me.vy, jumped: me.jumped, landed: me.landed,
      gliding: me.gliding, flying: false, turn: me.turn, accF: me.accF, dist: me.dist, still: me.still, pose: true });
    updateCamera(dt);
    renderer.render(scene, camera);
    if (av.trait) trait.render(renderer, scene, camera, av.trimHex, me.lastSpeed / 9, now);
    // Le matricule au-dessus de la tête.
    av.group.getWorldPosition(_lp); _lp.y += 2.2;
    _lp.project(camera);
    tagEl.textContent = 'SONDE-' + (state.id || '000');
    tagEl.style.transform = `translate(${(_lp.x * .5 + .5) * innerWidth}px, ${(-_lp.y * .5 + .5) * innerHeight}px) translate(-50%, -100%)`;
  }

  _open = { close };
  if (mode === 'edit') setShopOpen(true);
  applyRoom();
  resize();
  rebuild();
  raf = requestAnimationFrame(frame);
}
