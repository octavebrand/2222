// Cinématique de guidage : la caméra quitte la sonde, va cadrer un portail (qui
// pulse, une bulle le nomme), puis revient. Première jauge pleine → portail de
// l'antenne ; zone terminée → portail du niveau suivant.
import * as THREE from 'three';
import { getPortalTo } from '../portals.js';
import { getPlayer } from '../player.js';
import { playTone } from '../audio/sfx.js';
import { makeWorldHint } from '../worldHint.js';
import { queueCinematic, easeInOut, phase, placeCamera } from './index.js';

const GO = 2.4, HOLD = 4.4, END = 6.6;

export function queuePortalGuide(key, target, label) {
  let portal, rest, shot, look, hint, baseLight;
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3();

  queueCinematic({
    key, duration: END,
    start(r) {
      portal = getPortalTo(target);
      if (!portal) return false;
      rest = r;
      look = portal.plane.getWorldPosition(new THREE.Vector3());
      // Cadré de face, côté sonde : le portail regarde son +Z local.
      const n = new THREE.Vector3(0, 0, 1).applyQuaternion(portal.group.quaternion);
      n.y = 0; n.normalize();
      if (n.dot(getPlayer().position.clone().sub(look)) < 0) n.negate();
      shot = look.clone().addScaledVector(n, 9).add(new THREE.Vector3(0, 2.2, 0));
      baseLight = portal.pl.intensity;
      hint = makeWorldHint(() => tgt.copy(look).setY(look.y + portal.plane.geometry.parameters.height / 2 + 0.8));
      hint.setText(label);
    },
    update(t) {
      if (t < GO) {
        const u = easeInOut(phase(t, 0, GO));
        pos.lerpVectors(rest.pos, shot, u).y += Math.sin(Math.PI * u) * 8; // arc au-dessus du décor
        placeCamera(pos, tgt.lerpVectors(rest.look, look, easeInOut(phase(t, 0, GO * 0.7))));
      } else if (t < HOLD) {
        if (!hint.shown) { hint.shown = true; hint.show(); playTone(660, { dur: 0.6, vol: 0.08, type: 'sine', to: 990 }); }
        pos.copy(shot).lerp(look, 0.15 * phase(t, GO, HOLD)); // léger travelling avant
        portal.pl.intensity = baseLight + 4 * Math.abs(Math.sin(t * 5));
        placeCamera(pos, look);
      } else {
        if (hint.shown) { hint.shown = false; hint.hide(); portal.pl.intensity = baseLight; }
        const u = easeInOut(phase(t, HOLD, END));
        const from = shot.clone().lerp(look, 0.15);
        pos.lerpVectors(from, rest.pos, u).y += Math.sin(Math.PI * u) * 6;
        placeCamera(pos, tgt.lerpVectors(look, rest.look, u));
      }
    },
    end() {
      portal.pl.intensity = baseLight;
      hint.hide();
      setTimeout(() => hint.dispose(), 600);
    },
  });
}
