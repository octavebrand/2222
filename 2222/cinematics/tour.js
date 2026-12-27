// Visites guidées (PLATEAU.md, chantier 6 ; idée tirée du village Waddle Dee de Kirby) : à la première arrivée
// dans un lieu clé, la caméra se pose sur chaque endroit ou PNJ utile, avec son nom et une ligne sur ce qu'il fait.
// Au rythme du joueur (décidé le 27/12) : E / Rond / Entrée / clic passe à l'arrêt suivant, Échap passe tout.
// Revoir : bouton de l'onglet Sonde du menu Tab (tabMenu.js).
// queueGlance : un seul arrêt, montré une fois au moment où il devient utile (le fil de la forêt, forest.js).
//
// Les arrêts viennent du niveau : export `tour()` → [{ obj | at, h, d, name, line }], lu au départ de la visite
// (`npc` : un PNJ qui erre, arrêté le temps de la visite). h = hauteur visée au-dessus de l'objet, d = recul,
// elev = plongée (rad).
import * as THREE from 'three';
import { currentLevel, getLevelTour } from '../levelManager.js';
import { isSonarCollected } from '../idle.js';
import { scene } from '../world.js';
import { queueCinematic, isCinematicQueued, easeInOut, phase, placeCamera } from './index.js';
import { playTone } from '../audio/sfx.js';
import { VISITE } from '../dialogues.js';

const MOVE = 1.4, BACK = 1.1, ELEV = 0.5;
// Angles essayés autour de l'arrêt, dans l'ordre, puis plus haut : le premier sans feuillage entre la caméra et lui.
const YAWS = [0.35, -0.35, 1, -1, 1.7, -1.7, 2.5, -2.5, Math.PI], LIFTS = [0, 0.45];
const _ray = new THREE.Raycaster();
const _key = lv => `visite-${lv}`;
const _hasPad = () => !!navigator.getGamepads?.().some(Boolean);
// Dernière pose donnée à la caméra : point de départ du glissé suivant.
const camera_ = { pos: new THREE.Vector3(), look: new THREE.Vector3() };

export const hasTour = lv => !!getLevelTour(lv);
export const isTourSeen = lv => isSonarCollected(`cine:${_key(lv)}`);

// replay : depuis le menu Tab, même déjà vue.
export function queueTour(lv = currentLevel, replay = false) {
  if (!hasTour(lv) || isCinematicQueued(_key(lv)) || (!replay && isTourSeen(lv))) return;
  _queueStops(_key(lv), lv, replay, getLevelTour(lv), false);
}

// Une fois par partie (clé `cine:<key>`). getStop() → { obj | at, … } ou null (rien à montrer).
export function queueGlance(key, getStop) {
  if (isCinematicQueued(key) || isSonarCollected(`cine:${key}`)) return;
  _queueStops(key, currentLevel, false, () => [getStop()].filter(Boolean), true);
}

function _queueStops(key, lv, replay, getStops, glance) {
  let rest, stops, i, t0, next, ended, shown, el, blockers;
  const from = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const shot = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), dir = new THREE.Vector3();

  // Du côté de la sonde d'abord : on garde le sens de la vue de jeu.
  function aim(s, t, yaw = s.yaw, lift = 0) {
    if (s.obj) s.obj.getWorldPosition(shot.look); else shot.look.copy(s.at);
    shot.look.y += s.h ?? 1.2;
    dir.set(rest.pos.x - shot.look.x, 0, rest.pos.z - shot.look.z);
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
    dir.normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw + Math.sin(t * 0.25) * 0.08);
    const d = s.d ?? 8, el = (s.elev ?? ELEV) + lift;
    shot.pos.copy(shot.look).addScaledVector(dir, d * Math.cos(el)).setY(shot.look.y + d * Math.sin(el));
  }
  // Arbres, décor, PNJ : tout ce qui porte une ombre peut boucher la vue (l'herbe et les fleurs, instanciées, non).
  function pickAngle(s, t) {
    s.yaw = YAWS[0]; s.lift = 0;
    const own = new Set(); s.obj?.traverse(o => own.add(o));
    for (const lift of LIFTS) for (const yaw of YAWS) {
      aim(s, t, yaw, lift);
      const d = shot.pos.distanceTo(shot.look);
      _ray.set(shot.look, dir.subVectors(shot.pos, shot.look).normalize());
      _ray.near = 1.2; _ray.far = d;
      if (!_ray.intersectObjects(blockers, false).some(h => !own.has(h.object))) { s.yaw = yaw; s.lift = lift; return; }
    }
  }

  function show() {
    const s = stops[i], last = i === stops.length - 1, ui = VISITE.ui;
    el.querySelector('.vt-k').textContent = glance ? ui.glance : `${ui.kicker} · ${i + 1}/${stops.length}`;
    el.querySelector('.vt-n').textContent = s.name;
    el.querySelector('.vt-l').textContent = s.line;
    el.querySelector('.vt-f').textContent = ui.keys(_hasPad(), glance ? 'go' : last ? 'end' : 'next');
    el.style.opacity = '1';
    shown = true;
  }
  function go() {
    if (!shown) return; // pas pendant un glissé : un double appui sauterait un arrêt
    shown = false;
    next = i + 1;
    playTone(next < stops.length ? 740 : 520, { dur: 0.12, vol: 0.05, type: 'sine', to: next < stops.length ? 880 : 440 });
  }
  const onKey = e => { if (!e.repeat && (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space')) go(); };
  const onClick = () => go();

  queueCinematic({
    key, level: lv, replay, duration: Infinity,
    start(r) {
      stops = getStops?.()?.filter(s => s.obj?.parent || s.at);
      if (!stops?.length) return false;
      rest = r; i = 0; t0 = 0; next = null; ended = shown = false;
      blockers = [];
      scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.castShadow && o.visible) blockers.push(o); });
      stops.forEach(s => { if (s.npc) s.npc.paused = true; });
      pickAngle(stops[0], 0);
      from.pos.copy(rest.pos); from.look.copy(rest.look);
      el = document.createElement('div');
      el.className = 'visite';
      Object.assign(el.style, {
        position: 'fixed', left: '50%', bottom: '7vh', transform: 'translateX(-50%)', zIndex: '60', pointerEvents: 'none',
        width: 'min(560px, calc(100vw - 32px))', boxSizing: 'border-box', padding: '14px 20px 12px',
        fontFamily: "'Courier New', Courier, monospace", color: 'rgba(200,248,255,.95)',
        textShadow: '0 0 10px rgba(102,232,255,.6), 0 0 3px rgba(0,0,0,.9)',
        border: '1px solid rgba(102,232,255,.55)', borderRadius: '4px', background: 'rgba(0,20,30,.62)',
        opacity: '0', transition: 'opacity .35s ease',
      });
      el.innerHTML = `<div class="vt-k" style="font-size:11px;letter-spacing:.24em;opacity:.65;text-transform:uppercase"></div>
        <div class="vt-n" style="font-size:20px;letter-spacing:.14em;margin:6px 0 6px;text-transform:uppercase"></div>
        <div class="vt-l" style="font-size:15px;line-height:1.45"></div>
        <div class="vt-f" style="font-size:11px;letter-spacing:.16em;opacity:.6;margin-top:10px;text-align:right"></div>`;
      document.body.appendChild(el);
      addEventListener('keydown', onKey);
      addEventListener('pointerdown', onClick);
    },
    update(t) {
      if (t === Infinity) return; // Échap : end() range tout
      if (next !== null) {
        el.style.opacity = '0';
        from.pos.copy(camera_.pos); from.look.copy(camera_.look);
        i = next; next = null; t0 = t;
        if (i < stops.length) pickAngle(stops[i], t);
      }
      const back = i >= stops.length, dur = back ? BACK : MOVE;
      const k = easeInOut(phase(t, t0, t0 + dur));
      if (back) { pos.lerpVectors(from.pos, rest.pos, k); look.lerpVectors(from.look, rest.look, k); }
      else { aim(stops[i], t, stops[i].yaw, stops[i].lift); pos.lerpVectors(from.pos, shot.pos, k); look.lerpVectors(from.look, shot.look, k); }
      placeCamera(pos, look);
      camera_.pos.copy(pos); camera_.look.copy(look);
      if (back) { if (k >= 1) ended = true; }
      else if (k >= 1 && !shown) show();
    },
    done: () => ended,
    end() {
      stops.forEach(s => { if (s.npc) s.npc.paused = false; });
      removeEventListener('keydown', onKey);
      removeEventListener('pointerdown', onClick);
      const e = el; el = null;
      if (e) { e.style.opacity = '0'; setTimeout(() => e.remove(), 400); }
    },
  });
}
