// Interception par la Sphère rouge (décision du 19/10) : la zone est terminée
// mais le joueur ne l'a jamais rencontrée — elle fonce devant la sonde et lui
// parle. Garantit la rencontre avant le niveau suivant.
import * as THREE from 'three';
import { getPlayer } from '../player.js';
import { isSphereLoreSeen } from '../idle.js';
import { playTone, playNoise } from '../audio/sfx.js';
import { queueCinematic, easeInOut, phase, placeCamera } from './index.js';

const ARRIVE = 1.3, HOLD = 2.4, END = 3.4;

// talk : ce qu'elle dit une fois là, à la place de la première rencontre (la forêt, en fin de zone : forest.js).
export function queueSphereIntercept(key, npc, levelIndex, talk = null) {
  let rest, from, stop, shot, look;
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3();

  queueCinematic({
    key, duration: END,
    start(r) {
      if ((!talk && isSphereLoreSeen(levelIndex)) || !npc?.mesh.parent) return false;
      rest = r;
      const p = getPlayer().position;
      // Devant la sonde = dans l'axe caméra → sonde : elle reste dans le cadre au retour en vue de jeu.
      const fwd = new THREE.Vector3(p.x - rest.pos.x, 0, p.z - rest.pos.z).normalize();
      const side = new THREE.Vector3(-fwd.z, 0, fwd.x);
      stop = p.clone().addScaledVector(fwd, 3.2).setY(p.y + 1.2);
      from = p.clone().addScaledVector(side, 30).addScaledVector(fwd, 18).setY(p.y + 12);
      shot = p.clone().addScaledVector(fwd, -4.5).addScaledVector(side, 2.6).setY(p.y + 2.2);
      look = p.clone().setY(p.y + 1).lerp(stop, 0.5);
      npc.mesh.position.copy(from);
      playNoise(500, { dur: ARRIVE, vol: 0.12, to: 2500, q: 2 });
      playTone(180, { dur: ARRIVE, vol: 0.08, type: 'sawtooth', to: 520, cutoff: 1500 });
    },
    update(t) {
      // Arrivée en piqué, petit dépassement puis retour : elle « freine » devant la sonde.
      const u = phase(t, 0, ARRIVE), e = 1 - Math.pow(1 - u, 3);
      npc.mesh.position.lerpVectors(from, stop, e);
      if (u >= 1) npc.mesh.position.y = stop.y + Math.sin((t - ARRIVE) * 9) * 0.25 * Math.exp(-(t - ARRIVE) * 3);
      const stretch = 1 + 1.6 * (1 - e);
      npc.mesh.scale.set(1 / Math.sqrt(stretch), 1 / Math.sqrt(stretch), stretch);
      npc.mesh.lookAt(stop);

      if (t < HOLD) {
        const k = easeInOut(phase(t, 0.3, ARRIVE + 0.4));
        placeCamera(pos.lerpVectors(rest.pos, shot, k), tgt.lerpVectors(rest.look, look, k));
      } else {
        const k = easeInOut(phase(t, HOLD, END));
        placeCamera(pos.lerpVectors(shot, rest.pos, k), tgt.lerpVectors(look, rest.look, k));
      }
    },
    end() {
      npc.mesh.scale.set(1, 1, 1);
      npc.mesh.position.copy(stop);
      npc.targetX = stop.x; npc.targetZ = stop.z; // reste là le temps de parler
      if (talk) talk(); else npc.customOpen();    // customOpen : ouvre le dialogue et compte la rencontre
    },
  });
}
