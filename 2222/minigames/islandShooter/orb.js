// L'orbe du joueur, en bas à droite de la vue : la sphère ivoire du personnage vue
// à la première personne. Les missiles en partent (avant, ils sortaient d'un point
// invisible du buste). Elle enfle à chaque verrou, s'éclaire quand la salve est
// pleine, recule au tir, et prend la couleur de la forme d'évolution.
import * as THREE from 'three';
import { scene, camera } from '../../world.js';
import { lockCount, lockMax } from '../railshooter/lockon.js';

// Petite et dans le coin : à 0,1 de rayon, 1,3 devant, elle mangeait le bas de la vue.
const AHEAD = 1.4, RIGHT = 0.62, DOWN = 0.5;
const IVORY = new THREE.Color(0xFFF5E4);

let _g = null, _core = null, _shell = null, _halo = null, _kick = 0, _tint = null;
const _muzzle = new THREE.Vector3(), _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3();
const _col = new THREE.Color();

export function initOrb() {
  disposeOrb();
  _g = new THREE.Group();
  _core = new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 12), new THREE.MeshBasicMaterial({ color: 0xFFFFFF }));
  _shell = new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 14), new THREE.MeshBasicMaterial({ color: IVORY,
    transparent: true, opacity: 0.6, depthWrite: false }));
  _halo = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: IVORY,
    transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending }));
  _g.add(_halo, _shell, _core);
  // Toujours devant le décor : elle est « dans les mains » du joueur.
  _g.traverse(o => { if (o.isMesh) { o.material.depthTest = false; o.renderOrder = 10; } });
  scene.add(_g);
}

// css : couleur de la forme d'évolution (null = ivoire).
export function setOrbTint(css) { _tint = css ? new THREE.Color(css) : null; }

// Recul et éclair au moment du tir.
export function orbFire() { _kick = 1; }

// Point de départ des missiles (là où l'orbe était dessinée à la frame précédente).
export function orbMuzzle() { return _g ? _muzzle.copy(_g.position) : null; }

// Appelée après la caméra (main.js) : placée avant, elle avait une frame de retard et
// tremblait en se déplaçant de côté.
export function placeOrb(dt, t) {
  if (!_g) return;
  camera.getWorldDirection(_fwd);
  _right.crossVectors(_fwd, camera.up).normalize();
  _up.crossVectors(_right, _fwd).normalize();
  _kick = Math.max(0, _kick - dt * 5);
  const k = lockCount() / lockMax();
  _g.position.copy(camera.position)
    .addScaledVector(_fwd, AHEAD - _kick * 0.15)
    .addScaledVector(_right, RIGHT)
    .addScaledVector(_up, -DOWN + Math.sin(t * 2) * 0.012);
  _g.scale.setScalar(1 + k * 0.6 + _kick * 0.4);
  _col.copy(_tint ?? IVORY);
  _shell.material.color.copy(_col);
  _halo.material.color.copy(k >= 1 ? _col.set(0xFFE14D) : _col);
  _halo.material.opacity = 0.08 + k * 0.2 + _kick * 0.35 + Math.sin(t * 6) * 0.03 * k;
  _core.scale.setScalar(1 + k * 0.8);
}

export function disposeOrb() {
  if (!_g) return;
  _g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  scene.remove(_g);
  _g = null;
  _tint = null; // sinon la teinte d'évolution passait à la mission suivante
}
