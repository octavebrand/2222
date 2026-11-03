// La radio échouée de l'île (clin d'œil à Far Cry) : un gros poste militaire au
// pied du volcan, dans l'axe de la vue de départ. Elle grésille et marmonne de
// plus en plus fort quand on s'approche ; E l'allume et lance le mode de tir.
// Le son est synthétisé (bruit filtré + « voix » en dents de scie hachée), sans fichier.
import * as THREE from 'three';
import { scene, enableShadows, occupiedPositions } from '../../world.js';
import { npcs, openDialogueRaw, closeDialogue } from '../../npc.js';
import { getSfxContext } from '../../audio/sfx.js';
import { ISLAND_SHOOTER as T } from '../../dialogues.js';
import { isIslandShooterActive, hasPlayedIslandShooter } from './index.js';
import { openRadioLobby, closeRadioLobby } from './lobby.js';
import { getPlayer, snapCamera } from '../../player.js';
import { LV } from '../../levelIds.js';

const HEAR_R   = 28;     // au-delà, silence
const VOL      = 0.22;
const OLIVE    = 0x4F5634, DARK = 0x23261C, METAL = 0x9A9C96;

let _npc = null, _g = null, _led = null, _dial = null, _antenna = null, _launch = null, _heightFn = null;
let _audio = null;   // { master, noise, noiseGain, osc, voiceGain, filter }
let _t = 0, _talkT = 0, _talking = false, _sylT = 0;

const rr = (a, b) => a + Math.random() * (b - a);
const _BTN   = `background:rgba(255,255,255,.05);color:rgba(255,248,235,.85);border:1px solid rgba(255,255,255,.18);padding:9px 20px;cursor:pointer;font:200 17px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em;border-radius:1px`;
const _GHOST = `background:none;border:none;color:rgba(255,255,255,.3);padding:6px 16px;cursor:pointer;font:200 14px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em`;

// Face avant (cadran, grille) = +Z local. Assez grosse pour qu'on ne la rate pas
// depuis le haut de la pente : ~3 u de large, antenne à 6 u avec un voyant rouge.
// Sert aussi de portrait dans le lobby (lobby.js).
export function buildRadioMesh() {
  const g = new THREE.Group();
  const box = (w, h, d, col, x, y, z, basic = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
      basic ? new THREE.MeshBasicMaterial({ color: col }) : new THREE.MeshLambertMaterial({ color: col, flatShading: true }));
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  box(2.6, 1.7, 1.1, OLIVE, 0, 0.85, 0);
  box(2.7, 0.12, 1.2, DARK, 0, 0.06, 0);
  box(2.7, 0.12, 1.2, DARK, 0, 1.68, 0);
  box(1.1, 1.0, 0.06, DARK, -0.6, 0.9, 0.56);
  for (let i = 0; i < 6; i++) box(1.0, 0.04, 0.08, METAL, -0.6, 0.5 + i * 0.16, 0.58);
  const dial = box(0.9, 0.45, 0.06, 0xFFAA44, 0.6, 1.15, 0.56, true);
  box(0.03, 0.4, 0.08, 0xCC2211, 0.45, 1.15, 0.58, true);
  for (const x of [0.35, 0.85]) {
    const k = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.14, 10),
      new THREE.MeshLambertMaterial({ color: DARK }));
    k.rotation.x = Math.PI / 2; k.position.set(x, 0.6, 0.6); g.add(k);
  }
  box(1.4, 0.1, 0.14, DARK, 0, 2.02, 0);
  box(0.1, 0.32, 0.14, DARK, -0.65, 1.86, 0);
  box(0.1, 0.32, 0.14, DARK, 0.65, 1.86, 0);
  const antenna = new THREE.Group();
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.045, 4.2, 6), new THREE.MeshLambertMaterial({ color: METAL }));
  rod.position.y = 2.1; antenna.add(rod);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: 0xFF2211 }));
  led.position.y = 4.25; antenna.add(led);
  antenna.position.set(1.05, 1.7, -0.3);
  antenna.rotation.z = -0.12;
  g.add(antenna);
  return { g, led, dial, antenna };
}

// heightFn : celle de l'île. onStart(id, onClose) lance la mission id ; onClose est appelé
// quand le bilan se referme, et rouvre le lobby. Le joueur apparaît en (0, 0) face à +Z.
export function makeRadio(x, z, heightFn, onStart) {
  disposeRadio();
  ({ g: _g, led: _led, dial: _dial, antenna: _antenna } = buildRadioMesh());
  _g.scale.setScalar(1.2);
  enableShadows(_g);
  _g.position.set(x, heightFn(x, z) - 0.1, z);
  _g.rotation.set(0, Math.atan2(-x, -z), 0.05);   // face au spawn, un peu de travers dans le sable
  scene.add(_g);
  occupiedPositions.push({ x, z });

  // Le bilan ramène au lobby, d'où l'on rejoue ou revient sur l'île.
  const launch = id => onStart(id, () => openRadioLobby(launch));
  _launch = launch; _heightFn = heightFn;
  // La première fois, la radio parle et propose la mission ; ensuite, elle ouvre le lobby.
  const open = () => {
    if (hasPlayedIslandShooter()) { openRadioLobby(launch); return; }
    const line = T.radioLines[Math.floor(Math.random() * T.radioLines.length)];
    openDialogueRaw(T.radioName.toUpperCase(), `
      <div style="font:200 15px/1.8 'Helvetica Neue',sans-serif;color:rgba(255,255,255,.5);letter-spacing:.06em;margin-bottom:14px;">${line}</div>
      <div style="display:flex;flex-direction:column;gap:9px;align-items:center;">
        <button id="radio-start" style="${_BTN}">${T.btnStart}</button>
        <button id="radio-close" style="${_GHOST}">${T.btnLater}</button>
      </div>`, null);
    // Le clic sur « Répondre » est le geste qui autorise la capture de la souris.
    document.getElementById('radio-start').addEventListener('click', () => { closeDialogue(); launch(1); });
    document.getElementById('radio-close').addEventListener('click', closeDialogue);
  };
  _npc = { mesh: _g, name: T.radioName, lines: [], lineIndex: 0, type: 'static', visible: true, hitBox: [1.62, 0.72],
    gameModule: null, raceState: null, pacteState: null, customOpen: open };
  npcs.push(_npc);
  return _npc;
}

function _startAudio() {
  const ctx = getSfxContext();
  const master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
  // Bruit blanc en boucle, passé dans un passe-bande : le souffle d'une radio mal réglée.
  const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
  const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 1800; band.Q.value = 0.7;
  const noiseGain = ctx.createGain(); noiseGain.gain.value = 0.35;
  noise.connect(band).connect(noiseGain).connect(master);
  // « Voix » : dent de scie hachée en syllabes, filtrée comme un haut-parleur de poche.
  const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 150;
  const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = 1100; filter.Q.value = 3;
  const voiceGain = ctx.createGain(); voiceGain.gain.value = 0;
  osc.connect(filter).connect(voiceGain).connect(master);
  noise.start(); osc.start();
  _audio = { ctx, master, noise, noiseGain, osc, voiceGain, filter };
}

export function updateRadio(dt, playerPos) {
  if (!_g) return;
  _t += dt;
  _led.visible = Math.floor(_t * 1.6) % 2 === 0;
  _antenna.rotation.z = -0.12 + Math.sin(_t * 1.3) * 0.03;

  const d = Math.hypot(playerPos.x - _g.position.x, playerPos.z - _g.position.z);
  const near = isIslandShooterActive() ? 0 : Math.max(0, 1 - d / HEAR_R);
  if (near > 0 && !_audio) _startAudio();
  if (!_audio) return;
  const { ctx, master, noiseGain, osc, voiceGain, filter } = _audio;
  const now = ctx.currentTime;
  master.gain.setTargetAtTime(near * near * VOL, now, 0.15);
  if (near <= 0) return;

  // Phrases de 1,5 à 4 s, silences de 1 à 2,5 s ; dans une phrase, syllabes de 70 à 180 ms.
  if ((_talkT -= dt) <= 0) { _talking = !_talking; _talkT = _talking ? rr(1.5, 4) : rr(1, 2.5); }
  if (_talking && (_sylT -= dt) <= 0) {
    _sylT = rr(0.07, 0.18);
    const on = Math.random() < 0.7;
    osc.frequency.setTargetAtTime(rr(110, 210), now, 0.02);
    filter.frequency.setTargetAtTime(rr(800, 1500), now, 0.03);
    voiceGain.gain.setTargetAtTime(on ? 0.5 : 0.04, now, 0.015);
  } else if (!_talking) voiceGain.gain.setTargetAtTime(0, now, 0.05);
  // Craquements : des pointes au hasard dans le souffle.
  noiseGain.gain.setTargetAtTime(Math.random() < 0.06 ? 1.1 : 0.3, now, 0.01);
  _dial.material.color.setHex(_talking && voiceGain.gain.value > 0.2 ? 0xFFD07A : 0xFFAA44);
}

export function disposeRadio() {
  closeRadioLobby();
  if (_audio) {
    try { _audio.noise.stop(); _audio.osc.stop(); } catch (_) {}
    _audio.master.disconnect();
    _audio = null;
  }
  if (_g) {
    _g.traverse(c => { if (c.isMesh) { c.geometry.dispose(); c.material.dispose(); } });
    scene.remove(_g);
    _g = null;
  }
  if (_npc) { const i = npcs.indexOf(_npc); if (i >= 0) npcs.splice(i, 1); _npc = null; }
}

// Retour d'une mission jouée hors de l'île (arène, glacier) : on recharge l'île, on dépose
// le joueur devant la radio et on rouvre son lobby, comme après une mission jouée sur l'île.
export async function returnToRadio() {
  await window._loadLevel(LV.ISLAND);
  if (!_g || !_launch) return;
  const x = _g.position.x, z = _g.position.z - 5;
  getPlayer().position.set(x, _heightFn(x, z), z);
  snapCamera(Math.PI);
  openRadioLobby(_launch);
}
