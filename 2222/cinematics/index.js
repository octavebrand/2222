// Socle des cinématiques scénarisées : joueur figé, caméra pilotée par le script
// (player.js setCameraDirector), Échap pour passer, une seule fois par partie
// (clé `cine:<key>` dans sonarCollected, sauvegardée) sauf def.replay (stèles). Pas de bandes noires
// (choix du 19/10) : même facture que les cinématiques du mode de tir et du
// module optique, qui gardent leur propre boucle.
//
// queueCinematic() met en attente : la cinématique part dès que rien ne s'y
// oppose (dialogue, shop, mode photo…) — un événement (jauge pleine, zone
// terminée) tombe souvent pendant que le joueur fait autre chose. Abandonnée si
// le joueur change de niveau avant.
import * as THREE from 'three';
import { camera } from '../world.js';
import { setPlayerFrozen, setCameraDirector, getCameraRestPose } from '../player.js';
import { isSonarCollected, markSonarCollected, isShopOpen } from '../idle.js';
import { currentLevel, isLevelLoading } from '../levelManager.js';
import { isPhotoMode } from '../minigames/photo.js';
import { isIslandShooterActive } from '../minigames/islandShooter/index.js';
import { isVeilleeMode } from '../minigames/veillee/index.js';
import { stopRain } from '../rain.js';
import { LV } from '../levelIds.js';

let _queue = [];
let _cur = null; // { def, t }

export function isCinematicPlaying() { return !!_cur; }

// def : { key, duration, start(rest), update(t, dt), end(), done? } — rest = pose de
// repos de la caméra (pos, look), pour y revenir en fin de script. start() qui
// renvoie false = rien à montrer : abandon immédiat. done() qui renvoie true = fin, pour un script au
// rythme du joueur (duration: Infinity ; Échap appelle alors update(Infinity)) : visites, tour.js.
// def.level : niveau où la jouer (défaut : le niveau courant) — l'arrivée est mise
// en file avant que la forêt ne soit chargée.
export function queueCinematic(def) {
  if ((!def.replay && isSonarCollected(`cine:${def.key}`)) || _queue.some(d => d.key === def.key)) return;
  _queue.push({ ...def, level: def.level ?? currentLevel });
}
export function isCinematicQueued(key) { return _queue.some(d => d.key === key) || _cur?.def.key === key; }

function _canStart() {
  return !isLevelLoading() && !isShopOpen && !isPhotoMode() && !isIslandShooterActive() && !isVeilleeMode() &&
         !document.getElementById('dialogue')?.classList.contains('visible');
}

function _start(def) {
  if (currentLevel !== LV.MOUNTAINS) stopRain(); // avant start() : certains scripts mémorisent le brouillard
  if (def.start?.(getCameraRestPose()) === false) return;
  markSonarCollected(`cine:${def.key}`); // marquée dès le début : passée ou interrompue, elle ne revient pas
  _cur = { def, t: 0 };
  setPlayerFrozen(true);
  setCameraDirector(dt => {
    _cur.t += dt;
    def.update(Math.min(_cur.t, def.duration), dt);
    if (_cur.t >= def.duration || def.done?.()) _stop();
  });
}

function _stop() {
  const def = _cur.def;
  _cur = null;
  setCameraDirector(null);
  setPlayerFrozen(false);
  def.end?.();
}

// Appelé chaque image par main.js.
export function updateCinematics() {
  if (isLevelLoading()) return; // currentLevel change pendant le chargement : ne pas jeter la file trop tôt
  _queue = _queue.filter(d => d.level === currentLevel);
  if (_cur || !_queue.length || !_canStart()) return;
  _start(_queue.shift());
}

export function skipCinematic() {
  if (!_cur) return false;
  _cur.def.update(_cur.def.duration, 0);
  _stop();
  return true;
}

window.addEventListener('keydown', e => { if (e.code === 'Escape') skipCinematic(); });

// Outils de mise en scène.
export const easeInOut = u => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
export const phase = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const _look = new THREE.Vector3();
export function placeCamera(pos, look) {
  camera.position.copy(pos);
  camera.lookAt(_look.copy(look));
}
