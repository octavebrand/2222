// Mode photo — touche P (entrer/sortir). Vue FPS forcée (player.js setPhotoView),
// souris capturée (pointer lock) : bouger = viser, clic = déclencher. Tab = album.
// Un niveau peut déclarer une zone photo (initPhotoZone) : clichés demandés
// (targets/final — le Relevé de mountains, planche de fin comprise) et/ou sujets
// propres au niveau (update/onShot — le fantôme du Vicieux, vicieux.js). Une fois
// le Relevé terminé, le mode photo reste disponible partout (sans cibles).
// Textes : RELEVE dans dialogues.js.
import * as THREE from 'three';
import { renderer, camera } from '../world.js';
import { setPhotoView, setCamPhi, resetCamPhi, setPlayerFrozen } from '../player.js';
import { addData, getGauge, getGaugeMax, markSonarCollected, isSonarCollected } from '../idle.js';
import { triggerMonologue } from '../monologue.js';
import { playValidateClick, playConfirmClick } from '../audio/sfx.js';
import { RELEVE } from '../dialogues.js';

const PHOTO_KEY = 'softbody_photos';
const CAMERA_KEY = 'photo:appareil';  // module optique éveillé sur island (opticModule.js) = mode photo partout
const OLD_DONE_KEY = 'releve:panorama'; // saves d'avant : le Relevé de mountains débloquait le mode photo
const MAX_FREE  = 30;                // clichés libres gardés — les clichés du Relevé ne sont jamais évincés
const SHOT_W    = 480;

let _active = false, _albumOpen = false, _sheetOpen = false;
let _cfg = null;           // { heightFn, targets: [{ id, check }], final: { id, check, progress } | null, reward, onComplete, endLine, needsCamera, update(dt, lensOn), onShot() → tag | null }
let _zoneDone = false;      // le dernier cliché vient de compléter la zone → planche de fin
let _pendingShot = false;
let _album = _loadAlbum(); // [{ img, tag, t }] — tag = id de cible ou null

let _root = null, _list = null, _flash = null, _toast = null, _albumEl = null, _sheetEl = null;

// ── STOCKAGE ────────────────────────────────────────────────────────────────
function _loadAlbum() {
  try { return JSON.parse(localStorage.getItem(PHOTO_KEY)) ?? []; } catch { return []; }
}
function _saveAlbum() {
  // Quota localStorage partagé avec la save : on lâche les plus vieux clichés
  // libres jusqu'à ce que ça passe, jamais ceux du Relevé.
  for (;;) {
    try { localStorage.setItem(PHOTO_KEY, JSON.stringify(_album)); return; }
    catch {
      const i = _album.findIndex(p => !p.tag);
      if (i < 0) return;
      _album.splice(i, 1);
    }
  }
}
export function clearAlbum() {
  _album = [];
  try { localStorage.removeItem(PHOTO_KEY); } catch {}
}

export function isPhotoUnlocked() { return isSonarCollected(CAMERA_KEY) || isSonarCollected(OLD_DONE_KEY); }
export function grantCamera()     { markSonarCollected(CAMERA_KEY); }
export function isPhotoMode()     { return _active; }

// ── CADRAGE — utilisé par les checks de cibles du niveau ────────────────────
const _v = new THREE.Vector3(), _dir = new THREE.Vector3();

// pos dans le cadre (marge NDC), à moins de maxDist, pas cachée par le relief
// (occlude = false : silhouette d'ensemble, dont la face cachée l'est forcément).
export function inFrame(pos, maxDist, margin = 0.8, occlude = true) {
  if (camera.position.distanceTo(pos) > maxDist) return false;
  _v.copy(pos).project(camera);
  if (_v.z > 1 || Math.abs(_v.x) > margin || Math.abs(_v.y) > margin) return false;
  const hf = _cfg?.heightFn;
  if (hf && occlude) {
    for (let i = 1; i < 10; i++) {
      _v.lerpVectors(camera.position, pos, i / 10);
      if (hf(_v.x, _v.z) > _v.y + 0.3) return false;
    }
  }
  return true;
}
export function countInFrame(positions, maxDist) {
  let n = 0;
  for (const p of positions) if (inFrame(p, maxDist)) n++;
  return n;
}
export function viewPitch() { return camera.getWorldDirection(_dir).y; }

// ── DOM ─────────────────────────────────────────────────────────────────────
function _build() {
  if (_root) return;
  const style = document.createElement('style');
  style.textContent = `
    body.photo-mode #hud, body.photo-mode #sonar-hud { display: none !important; }
    #photo-ui { position: fixed; inset: 0; z-index: 60; pointer-events: none; display: none;
                font-family: 'Courier New', Courier, monospace; color: rgba(235,245,255,.9); }
    #photo-ui .pc { position: absolute; width: 38px; height: 38px; border: 0 solid rgba(255,255,255,.75); }
    #photo-ui .pc.tl { top: 9%;  left: 9%;  border-top-width: 2px;    border-left-width: 2px; }
    #photo-ui .pc.tr { top: 9%;  right: 9%; border-top-width: 2px;    border-right-width: 2px; }
    #photo-ui .pc.bl { bottom: 9%; left: 9%;  border-bottom-width: 2px; border-left-width: 2px; }
    #photo-ui .pc.br { bottom: 9%; right: 9%; border-bottom-width: 2px; border-right-width: 2px; }
    #photo-ui .pcenter { position: absolute; top: 50%; left: 50%; width: 14px; height: 14px;
                         transform: translate(-50%,-50%); border: 1px solid rgba(255,255,255,.6); border-radius: 50%; }
    #photo-list { position: absolute; top: calc(9% + 12px); left: calc(9% + 16px); font-size: 13px;
                  letter-spacing: .12em; line-height: 1.9; text-shadow: 0 0 6px rgba(0,0,0,.8); }
    #photo-list .done { opacity: .45; text-decoration: line-through; }
    #photo-hint { position: absolute; bottom: calc(9% + 12px); left: 0; right: 0; text-align: center;
                  font-size: 12px; letter-spacing: .2em; opacity: .6; text-shadow: 0 0 6px rgba(0,0,0,.8); }
    #photo-flash { position: fixed; inset: 0; z-index: 61; background: #fff; opacity: 0; pointer-events: none;
                   transition: opacity .35s ease-out; }
    #photo-toast { position: fixed; right: 24px; bottom: 24px; z-index: 61; width: 180px; pointer-events: none;
                   border: 3px solid #fff; box-shadow: 0 6px 24px rgba(0,0,0,.5); opacity: 0;
                   transform: translateY(10px) rotate(-2deg); transition: opacity .3s, transform .3s; }
    #photo-toast.show { opacity: 1; transform: translateY(0) rotate(-2deg); }
    #photo-toast img { display: block; width: 100%; }

    #photo-album, #releve-sheet { position: fixed; inset: 0; z-index: 150; overflow-y: auto; display: none;
      font-family: 'Courier New', Courier, monospace; color: rgba(235,245,255,.9);
      padding: 120px 16px 48px; box-sizing: border-box; } /* sous le monologue, qui passe au-dessus */
    #photo-album { background: rgba(0,0,0,.9); }
    #releve-sheet { background: #000; }
    .ph-title { text-align: center; font-size: 18px; letter-spacing: .5em; margin-bottom: 32px; } /* pas d'uppercase : la police pixel n'a pas les capitales accentuées */
    .ph-grid { display: grid; gap: 22px; max-width: 1200px; margin: 0 auto;
               grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
    .ph-card img { display: block; width: 100%; border: 1px solid rgba(255,255,255,.2); cursor: zoom-in; }
    .ph-sonde { margin-top: 10px; font-size: 13px; line-height: 1.5; color: rgba(235,245,255,.8); }
    .ph-proto { margin-top: 8px; font-size: 12px; letter-spacing: .1em; color: rgba(120,230,255,.9); }
    .ph-empty, .ph-foot { text-align: center; font-size: 13px; letter-spacing: .2em; opacity: .5; margin-top: 28px; }
    #photo-view { position: fixed; inset: 0; z-index: 151; background: rgba(0,0,0,.95); display: none;
                  align-items: center; justify-content: center; cursor: zoom-out; }
    #photo-view img { max-width: 92vw; max-height: 92vh; }
    #releve-sheet .ph-card { opacity: 0; animation: ph-in 1s ease forwards; }
    #releve-sheet .ph-final { opacity: 0; animation: ph-in 1.2s ease forwards; text-align: center;
                              max-width: 640px; margin: 40px auto 0; font-size: 15px; line-height: 1.6; }
    #releve-send { display: block; margin: 28px auto 0; padding: 14px 40px; cursor: pointer; opacity: 0;
                   animation: ph-in 1s ease forwards; font-family: inherit; font-size: 14px; letter-spacing: .3em;
                   text-transform: uppercase; color: rgba(240,225,255,.95); background: rgba(150,40,230,.22);
                   border: 1px solid rgba(200,140,255,.6); border-radius: 4px; }
    #releve-send:hover { background: rgba(150,40,230,.4); }
    @keyframes ph-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  `;
  document.head.appendChild(style);

  _root = document.createElement('div');
  _root.id = 'photo-ui';
  _root.innerHTML = `<div class="pc tl"></div><div class="pc tr"></div><div class="pc bl"></div><div class="pc br"></div>
    <div class="pcenter"></div><div id="photo-list"></div><div id="photo-hint"></div>`;
  document.body.appendChild(_root);
  _list = _root.querySelector('#photo-list');
  _root.querySelector('#photo-hint').textContent = RELEVE.ui.hint;

  _flash = document.createElement('div'); _flash.id = 'photo-flash';
  _toast = document.createElement('div'); _toast.id = 'photo-toast'; _toast.innerHTML = '<img>';
  _albumEl = document.createElement('div'); _albumEl.id = 'photo-album';
  _sheetEl = document.createElement('div'); _sheetEl.id = 'releve-sheet';
  const view = document.createElement('div'); view.id = 'photo-view'; view.innerHTML = '<img>';
  view.addEventListener('click', () => { view.style.display = 'none'; });
  document.body.append(_flash, _toast, _albumEl, _sheetEl, view);
}

function _openView(src) {
  const view = document.getElementById('photo-view');
  view.querySelector('img').src = src;
  view.style.display = 'flex';
}

function _card(src, tag) {
  const card = document.createElement('div');
  card.className = 'ph-card';
  const img = document.createElement('img');
  img.src = src;
  img.addEventListener('click', () => _openView(src));
  card.appendChild(img);
  const t = tag && RELEVE[tag];
  if (t) {
    for (const [cls, txt] of [['ph-sonde', t.sonde], ['ph-proto', t.protocole]]) {
      if (!txt) continue;
      const d = document.createElement('div');
      d.className = cls;
      d.textContent = txt;
      card.appendChild(d);
    }
  }
  return card;
}

function _refreshList() {
  _list.innerHTML = '';
  _altRow = null;
  if (!_cfg) return;
  const all = _cfg.final ? [..._cfg.targets, _cfg.final] : _cfg.targets;
  for (const tg of all) {
    if (tg === _cfg.final && !_cfg.targets.every(x => _isDone(x.id))) break;
    const row = document.createElement('div');
    row.textContent = `${_isDone(tg.id) ? '[x]' : '[ ]'} ${RELEVE[tg.id].consigne}`;
    if (_isDone(tg.id)) row.className = 'done';
    _list.appendChild(row);
    if (tg === _cfg.final && tg.progress && !_isDone(tg.id)) {
      _altRow = document.createElement('div');
      _list.appendChild(_altRow);
      _refreshAltitude();
    }
  }
}

let _altRow = null, _altT = 0;
function _refreshAltitude() {
  const pct = Math.round(Math.min(1, Math.max(0, _cfg.final.progress())) * 100);
  _altRow.textContent = `    ${RELEVE.ui.altitude(pct)}`;
}

// ── MODE PHOTO ──────────────────────────────────────────────────────────────
export function togglePhotoMode() {
  if (_sheetOpen) return;
  if (_active) { exitPhotoMode(); return; }
  if (!isPhotoUnlocked() && (!_cfg || _cfg.needsCamera)) return;
  _build();
  _active = true;
  _lock();
  setPhotoView(true);
  setCamPhi(0); // la vue 3e personne est penchée vers le joueur — en FPS ça regarderait le sol
  document.body.classList.add('photo-mode');
  _root.style.display = 'block';
  _refreshList();
}

export function exitPhotoMode() {
  if (!_active) return;
  if (_albumOpen) toggleAlbum();
  _active = false;
  _pendingShot = false;
  _unlock();
  setPhotoView(false);
  resetCamPhi();
  document.body.classList.remove('photo-mode');
  _root.style.display = 'none';
}

export function toggleAlbum() {
  if (!_active || _sheetOpen) return;
  _albumOpen = !_albumOpen;
  setPlayerFrozen(_albumOpen);
  if (!_albumOpen) { _albumEl.style.display = 'none'; _lock(); return; }
  _unlock(); // curseur rendu pour cliquer sur les vignettes
  _albumEl.innerHTML = `<div class="ph-title">${RELEVE.ui.albumTitle}</div>`;
  const grid = document.createElement('div');
  grid.className = 'ph-grid';
  for (let i = _album.length - 1; i >= 0; i--) grid.appendChild(_card(_album[i].img, _album[i].tag));
  _albumEl.appendChild(grid);
  if (!_album.length) _albumEl.insertAdjacentHTML('beforeend', `<div class="ph-empty">${RELEVE.ui.albumEmpty}</div>`);
  _albumEl.style.display = 'block';
}

// Pointer lock : la visée elle-même est dans player.js (mousemove). Perdre le
// verrou sans l'avoir demandé (Échap — seul geste que le navigateur laisse pour
// récupérer le curseur —, alt-tab) fait sortir du mode photo.
const _canvas = renderer.domElement;
const _isLocked = () => document.pointerLockElement === _canvas;
let _unlocking = false;
function _lock() {
  try { _canvas.requestPointerLock()?.catch?.(() => {}); } catch {}
}
function _unlock() {
  if (!_isLocked()) return;
  _unlocking = true;
  document.exitPointerLock();
}
document.addEventListener('pointerlockchange', () => {
  if (_isLocked()) return;
  if (_unlocking) { _unlocking = false; return; }
  if (_active && !_albumOpen) exitPhotoMode();
});

window.addEventListener('keydown', e => {
  if (e.code === 'Escape' && _active && !_albumOpen) exitPhotoMode();
});

_canvas.addEventListener('mousedown', e => {
  if (!_active || _albumOpen || _sheetOpen || e.button !== 0) return;
  if (!_isLocked()) { _lock(); return; } // verrou refusé à l'entrée : le clic le redemande
  _pendingShot = true;
});

// ── ZONE PHOTO ──────────────────────────────────────────────────────────────
const _isDone = id => isSonarCollected(`releve:${id}`);

export function initPhotoZone(cfg) {
  _cfg = { targets: [], final: null, ...cfg };
}

export function disposePhotoZone() {
  exitPhotoMode();
  _cfg = null;
}

// Appelé juste après renderer.render() : le buffer WebGL est encore valide dans
// la même tâche, pas besoin de preserveDrawingBuffer (coût permanent sinon).
export function afterRenderPhoto() {
  if (!_pendingShot) return;
  _pendingShot = false;

  const src = renderer.domElement;
  const c = document.createElement('canvas');
  c.width = SHOT_W;
  c.height = Math.round(SHOT_W * src.height / src.width);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  const img = c.toDataURL('image/jpeg', 0.82);

  const tag = _evaluate();
  _album.push({ img, tag, t: Date.now() });
  const free = _album.filter(p => !p.tag);
  if (free.length > MAX_FREE) _album.splice(_album.indexOf(free[0]), 1);
  _saveAlbum();

  playValidateClick();
  _flash.style.transition = 'none';
  _flash.style.opacity = '0.85';
  requestAnimationFrame(() => { _flash.style.transition = ''; _flash.style.opacity = '0'; });
  _toast.querySelector('img').src = img;
  _toast.classList.add('show');
  clearTimeout(_toast._t);
  _toast._t = setTimeout(() => _toast.classList.remove('show'), 1600);

  if (_zoneDone) { _zoneDone = false; setTimeout(_openSheet, 2200); }
}

function _evaluate() {
  if (!_cfg) return null;

  const subject = _cfg.onShot?.();
  if (subject) return subject;

  const pending = _cfg.targets.filter(tg => !_isDone(tg.id));
  const pool = pending.length || !_cfg.final || _isDone(_cfg.final.id) ? pending : [_cfg.final];
  const hit = pool.find(tg => tg.check());
  if (!hit) return null;
  // Même règle que le sonar : jauge pleine = mémoire saturée, il faut transmettre.
  if (getGauge() >= getGaugeMax()) { triggerMonologue(RELEVE.ui.gaugeFull); return null; }

  markSonarCollected(`releve:${hit.id}`);
  triggerMonologue(RELEVE[hit.id].sonde);
  addData(_cfg.reward);
  _refreshList();
  if (_cfg.targets.every(tg => _isDone(tg.id)) && (!_cfg.final || _isDone(_cfg.final.id))) {
    _zoneDone = true;
    _cfg.onComplete?.();
  }
  return hit.id;
}

function _openSheet() {
  const endLine = _cfg?.endLine;
  exitPhotoMode();
  _build();
  _sheetOpen = true;
  setPlayerFrozen(true);
  _sheetEl.innerHTML = `<div class="ph-title">${RELEVE.ui.sheetTitle}</div>`;
  const grid = document.createElement('div');
  grid.className = 'ph-grid';
  const ids = [..._cfg.targets, ...(_cfg.final ? [_cfg.final] : [])].map(t => t.id);
  ids.forEach((id, i) => {
    const shot = [..._album].reverse().find(p => p.tag === id);
    if (!shot) return;
    const card = _card(shot.img, id);
    card.style.animationDelay = `${0.6 + i * 0.9}s`;
    grid.appendChild(card);
  });
  _sheetEl.appendChild(grid);
  const end = 0.6 + ids.length * 0.9;
  const btn = document.createElement('button');
  btn.id = 'releve-send';
  btn.textContent = RELEVE.ui.send;
  btn.style.animationDelay = `${end}s`;
  btn.addEventListener('click', () => {
    playConfirmClick();
    _sheetEl.style.display = 'none';
    _sheetOpen = false;
    setPlayerFrozen(false);
    if (endLine) triggerMonologue(endLine);
  });
  _sheetEl.appendChild(btn);
  _sheetEl.style.display = 'block';
}

export function updatePhoto(dt) {
  if (_active && _altRow && (_altT -= dt) <= 0) { _altT = 0.25; _refreshAltitude(); }
  _cfg?.update?.(dt, _active);
}
