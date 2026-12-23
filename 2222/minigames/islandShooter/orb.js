// L'orbe du joueur (la sonde), en bas au centre de la vue, sous le réticule : vue
// de derrière, comme le vaisseau de Rez — une première personne hybride. Les
// missiles en partent. Elle enfle à chaque verrou, s'éclaire quand la salve est
// pleine, recule au tir, et prend la couleur de la forme d'évolution. Chaque objet
// possédé l'habille (costumes.js) : on finit la partie en voyant son build.
//
// Dessinée dans sa propre scène, par-dessus le monde après un effacement de la
// profondeur (renderOrb, main.js). Le depthTest coupé d'avant la gardait devant le
// décor, mais les pièces d'un costume s'y dessinaient dans le désordre.
import * as THREE from 'three';
import { camera } from '../../world.js';
import { getPlayer } from '../../player.js';
import { cueManager } from '../../audio/CueManager.js';
import { lockCount, lockMax } from '../railshooter/lockon.js';
import { wornItems } from './items.js';
import { dress, disposeTree } from './costumes.js';
import { wornLooks, lookOf, paintTex, animLook, makeCoreSpiral } from '../../cosmetics.js';
import { getAvatar } from '../../scaphandre.js';

// Centrée et plus grande depuis le 23/10 (« étrange qu'elle soit décalée sur la
// droite, et un peu petite » ; ×1,5 était trop). Dans le coin à droite, à 0,1 de rayon et 1,3 devant,
// elle mangeait le bas de la vue. Plus bas que 0,48, elle tombait sur les aides et
// les sous-titres de la radio (en bas au centre).
const AHEAD = 1.4, RIGHT = 0, DOWN = 0.48, SIZE = 1.2;
const UNIT = 0.05;   // rayon de la coque : les costumes sont dessinés pour un rayon 1
// Vue de haut (le donjon) : la sonde habillée devient le personnage, posée sur le joueur,
// à taille de personnage (l'avatar habituel est masqué, player.js setAvatarHidden).
const TOP_UNIT = 0.8, TOP_Y = 1.2;
let _top = false;
export function setOrbTopDown(on) { _top = on; }
// Coup encaissé : recul, trois éclairs rouges et un gonflement bref. Rouge pendant
// toute l'invulnérabilité (1,5 s), c'était « too much » (23/10).
const HURT_T = 0.3;
// Teinte de repos : la peinture portée (cosmetics.js), blanche sous un motif.
const IVORY = new THREE.Color(0xFFF5E4), CORE = new THREE.Color(0xFFFFFF);

let _scene = null, _sun = null, _g = null, _d = null, _spiral = null, _key = '', _kick = 0, _tint = null, _hurt = 0;
const _muzzle = new THREE.Vector3(), _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3();
const _col = new THREE.Color();

export function initOrb() {
  disposeOrb();
  _scene = new THREE.Scene();
  _scene.add(new THREE.HemisphereLight(0xFFFFFF, 0x303060, 1.1));
  _sun = new THREE.DirectionalLight(0xFFFFFF, 1.3);
  _g = new THREE.Group();
  _sun.target = _g;
  _scene.add(_sun, _g);
  _key = null;
}

// css : couleur de la forme d'évolution (null = ivoire).
export function setOrbTint(css) { _tint = css ? new THREE.Color(css) : null; }

// Touché — en vue à la première personne, c'est le seul « corps » du joueur à l'écran.
export function orbHurt() { _hurt = HURT_T; }

// Recul et éclair au moment du tir.
export function orbFire() { _kick = 1; }

// Point de départ des missiles (là où l'orbe était dessinée à la frame précédente).
export function orbMuzzle() { return _g ? _muzzle.copy(_g.position) : null; }

// Rhabille la sonde quand les objets possédés changent (ramassage, Glitch).
function _redress() {
  const owned = wornItems(), look = wornLooks(), helmet = getAvatar() === 'scaph';
  const key = owned.join(',') + '|' + look.paint + '|' + look.core + '|' + helmet;
  if (key === _key) return;
  _key = key;
  if (_d) { _g.remove(_d.g); disposeTree(_d.g); }
  // Avec le Scaphandre, la sonde est son casque, parti au combat (helmetLaunch.js).
  _d = dress(owned, helmet);
  _g.add(_d.g);
  const tex = paintTex(look.paint);
  _d.shell.material.map = tex;
  _d.shell.material.needsUpdate = true;
  IVORY.setHex(tex ? 0xFFFFFF : lookOf('paint', look.paint).col);
  CORE.setHex(look.core === 'blanc' ? 0xFFFFFF : lookOf('core', look.core).col);
  // L'orbe est tournée comme la caméra : +Z local regarde vers elle, la spirale passe devant le cœur.
  _spiral = makeCoreSpiral(0.9);
  _spiral.position.z = 0.55;
  _spiral.visible = !!lookOf('core', look.core).spiral;
  _d.core.add(_spiral);
}

// Appelée après la caméra (main.js) : placée avant, elle avait une frame de retard et
// tremblait en se déplaçant de côté.
export function placeOrb(dt, t) {
  if (!_g) return;
  _redress();
  camera.getWorldDirection(_fwd);
  _right.crossVectors(_fwd, camera.up).normalize();
  _up.crossVectors(_right, _fwd).normalize();
  _kick = Math.max(0, _kick - dt * 5);
  _hurt = Math.max(0, _hurt - dt);
  const red = _hurt > 0 && Math.floor(_hurt * 20) % 2 === 0;
  const hk = _hurt / HURT_T;                                      // 1 → 0
  const swell = 1 + 0.45 * Math.max(0, hk * 2 - 1);               // la première moitié seulement
  const k = lockCount() / lockMax();
  if (_top) {
    const p = getPlayer().position;
    _g.position.set(p.x, p.y + TOP_Y + Math.sin(t * 2) * 0.08 + hk * 0.4, p.z).addScaledVector(_fwd, -_kick * 0.3);
  } else {
    _g.position.copy(camera.position)
      .addScaledVector(_fwd, AHEAD - _kick * 0.15 - hk * 0.2)   // recul vers le joueur…
      .addScaledVector(_right, RIGHT)
      .addScaledVector(_up, -DOWN + Math.sin(t * 2) * 0.012 - hk * 0.06);   // …et vers le bas
  }
  // Orientée comme la caméra : on la voit toujours de dos, ses costumes tournés vers la visée.
  _g.quaternion.copy(camera.quaternion);
  _g.scale.setScalar((_top ? TOP_UNIT : UNIT * SIZE) * (1 + k * 0.6 + _kick * 0.4) * swell);
  _sun.position.copy(_g.position).addScaledVector(_up, 4).addScaledVector(_right, 2).addScaledVector(_fwd, -3);

  const beat = cueManager.isBeatCalibrated() ? Math.pow(1 - cueManager.getBeatPhase(), 3) : 0;
  _d.tick(t, beat);
  animLook(_d.shell.material, wornLooks().paint, t);
  _spiral.material.rotation = -t * 2.5;
  _col.copy(_tint ?? IVORY);
  if (red) _col.set(0xFF2244);
  _d.shell.material.color.copy(_col);
  if (red) _d.core.material.color.set(0xFF8899); else _d.core.material.color.copy(CORE);
  _d.core.scale.setScalar(1 + k * 0.8);
  // Le halo porte aussi le rouge : une coque de costume (pierre, lave…) ne le montre pas.
  _d.halo.material.color.copy(k >= 1 && !red ? _col.set(0xFFE14D) : _col);
  _d.halo.material.opacity = 0.08 + k * 0.2 + _kick * 0.35 + Math.sin(t * 6) * 0.03 * k + (red ? 0.3 : 0);
}

// Après le rendu du monde (main.js) : la sonde par-dessus, avec sa propre profondeur.
export function renderOrb(renderer) {
  if (!_g || !_d) return;
  const auto = renderer.autoClear;
  renderer.autoClear = false;
  renderer.clearDepth();
  renderer.render(_scene, camera);
  renderer.autoClear = auto;
}

export function disposeOrb() {
  if (!_g) return;
  if (_d) disposeTree(_d.g);
  _scene = _sun = _g = _d = null;
  _top = false;
  _key = '';
  _hurt = 0;
  _tint = null; // sinon la teinte d'évolution passait à la mission suivante
}
