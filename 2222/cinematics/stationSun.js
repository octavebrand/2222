// Première victoire de Pluie infinie (mission 7, station de la montagne) : de retour devant la porte, la
// caméra prend du recul sur la tour ; les nuages accrochés à son sommet s'écartent, la turbine
// ralentit, la pluie s'amenuise puis s'arrête, et la montagne est au soleil pour la première fois
// (board de la station). onClear : la pluie s'arrête pour de bon (drapeau sauvegardé, mountains.js),
// appelé quand les nuages ont fini de s'ouvrir, ou à l'abandon de la cinématique.
import * as THREE from 'three';
import { getPlayer } from '../player.js';
import { setRainDensity, setRainVolume } from '../rain.js';
import { playTone } from '../audio/sfx.js';
import { triggerMonologue } from '../monologue.js';
import { queueCinematic, easeInOut, phase, placeCamera } from './index.js';

const BACK = 3.2, OPEN = 8, END = 10.6;

// tower : { base (pied de la tour), height, openClouds(u) } ; line : voix off à la fin.
export function queueStationSun(tower, line, onClear) {
  let rest, cleared = false, chord = false;
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), shot = new THREE.Vector3(), look = new THREE.Vector3();
  // Le trajet passe par-dessus les rochers et les arbres.
  const rise = (p, k) => { p.y += Math.sin(k * Math.PI) * 5; return p; };
  const clear = () => { if (cleared) return; cleared = true; tower.openClouds(1); onClear(); };

  queueCinematic({
    key: 'station-sun', duration: END,
    start(r) {
      rest = r;
      // Plan large de trois quarts, côté sonde : la tour entière et le ciel au-dessus d'elle.
      const p = getPlayer().position, d = new THREE.Vector3(p.x - tower.base.x, 0, p.z - tower.base.z).normalize();
      shot.copy(tower.base).addScaledVector(d, 52).add(new THREE.Vector3(-d.z * 22, tower.height * 0.3, d.x * 22));
      look.copy(tower.base).setY(tower.base.y + tower.height * 0.72);
    },
    update(t) {
      if (t < BACK) {
        const k = easeInOut(phase(t, 0, BACK));
        placeCamera(rise(pos.lerpVectors(rest.pos, shot, k), k), tgt.lerpVectors(rest.look, look, k));
      } else if (t < OPEN) {
        const u = phase(t, BACK, OPEN);
        if (!chord) { chord = true; [0, 4, 7, 12].forEach((k, i) => setTimeout(() => playTone(262 * Math.pow(2, k / 12), { dur: 2.4, vol: 0.06, type: 'sine' }), i * 260)); }
        tower.openClouds(easeInOut(u));
        // Le son suit les gouttes, un peu en avance : il n'en reste rien quand la pluie s'arrête.
        if (!cleared) { setRainDensity(1 - u); setRainVolume((1 - u) ** 1.6); }
        if (u >= 1) clear();
        placeCamera(pos.copy(shot).lerp(look, 0.1 * u), look);
      } else {
        clear();
        const k = easeInOut(phase(t, OPEN, END));
        placeCamera(rise(pos.lerpVectors(shot, rest.pos, k), k), tgt.lerpVectors(look, rest.look, k));
      }
    },
    end() {
      clear();
      triggerMonologue(line, 'l3_soleil');
    },
  });
}
