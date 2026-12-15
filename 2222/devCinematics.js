// Dev : rejouer les cinématiques sans recommencer une partie (bouton « cinématiques » de la
// barre de dev, main.js). Efface la marque « déjà vue » (cine:<clé>), charge le niveau si besoin
// et relance la cinématique par le même chemin qu'en jeu.
import { npcs } from './npc.js';
import { unmarkSonarCollected } from './idle.js';
import { currentLevel, loadLevel, isLevelLoading } from './levelManager.js';
import { skipCinematic } from './cinematics/index.js';
import { queueArrival } from './cinematics/arrival.js';
import { queueOceanDive } from './cinematics/oceanDive.js';
import { queuePortalGuide } from './cinematics/portalGuide.js';
import { queueSphereIntercept } from './cinematics/sphereIntercept.js';
import { LV, storyNext } from './levelIds.js';
import { CINEMATICS } from './dialogues.js';
import { playReel } from './cinematics/stationReel.js';
import { playOpticModule } from './minigames/opticModule.js';

// Les flashs du passé partent de la lecture de la stèle (elle fournit setPast, l'épave…).
const readStele = () => npcs.find(n => n.name === 'monolithe antique')?.customOpen?.();

// before : à mettre en file avant le chargement (le niveau en tient compte dans load) ;
// after : une fois le niveau prêt. reload : recharger même si on y est déjà.
const ENTRIES = [
  { key: 'arrivee',         label: 'Arrivée (forêt)',              level: LV.FOREST, reload: true, before: queueArrival },
  { key: 'monolithe-foret', label: 'Flash du passé (forêt)',       level: LV.FOREST, after: readStele },
  { key: 'sphere-forest',   label: 'Sphère rouge (forêt)',         level: LV.FOREST,
    after: () => queueSphereIntercept('sphere-forest', npcs.find(n => n.name === 'Sphère Rouge'), LV.FOREST) },
  { key: 'zone-forest',     label: 'Portail suivant (forêt)',      level: LV.FOREST,
    after: () => queuePortalGuide('zone-forest', storyNext(LV.FOREST), CINEMATICS.portalNext) },
  { key: 'jauge-antenne',   label: 'Portail de l\'antenne (forêt)', level: LV.FOREST,
    after: () => queuePortalGuide('jauge-antenne', LV.ANTENNA, CINEMATICS.portalAntenna) },
  { key: 'plongee-ocean',   label: 'Plongée (océan)',              level: LV.OCEAN, reload: true, before: queueOceanDive },
  { key: 'monolithe-ocean', label: 'Flash du passé (océan)',       level: LV.OCEAN, after: readStele },
  { key: 'monolithe-island', label: 'Flash du passé (île)',        level: LV.ISLAND, after: readStele },
  { key: 'monolithe-mountains', label: 'Flash du passé (montagne)', level: LV.MOUNTAINS, after: readStele },
  // Hors du socle et sans marque cine: — en jeu, elle ne part que sans appareil (isPhotoUnlocked) ; ici on la rejoue seule.
  { key: 'objectif',        label: 'Éveil de l\'objectif (montagne)', level: LV.MOUNTAINS, after: () => playOpticModule(() => {}) },
  // Mise en file par le load() du planétarium, qui fournit le décor (planètes, plancher, repère).
  { key: 'seance',          label: 'La séance (planétarium)',      level: LV.SPACE, reload: true },
  // Joue par-dessus n'importe quel niveau : la bobine a sa propre scène.
  { key: 'bobine-1',        label: 'Bobine 1 (station)',           after: () => playReel(0) },
  { key: 'bobine-2',        label: 'Bobine 2 (station)',           after: () => playReel(1) },
  { key: 'bobine-3',        label: 'Bobine 3 (station)',           after: () => playReel(2) },
  { key: 'bobine-4',        label: 'Bobine 4 (station)',           after: () => playReel(3) },
];

async function _replay(e) {
  if (isLevelLoading()) return;
  _panel.style.display = 'none';
  skipCinematic();
  unmarkSonarCollected(`cine:${e.key}`);
  if (e.level != null && (e.reload || currentLevel !== e.level)) { e.before?.(); await loadLevel(e.level); }
  e.after?.();
}

let _panel = null;
export function toggleDevCinematics() {
  if (!_panel) {
    _panel = document.createElement('div');
    Object.assign(_panel.style, { position: 'fixed', right: '6px', bottom: '100px', zIndex: '9999', display: 'none',
      flexDirection: 'column', gap: '2px', font: '11px monospace', userSelect: 'none' });
    for (const e of ENTRIES) {
      const b = document.createElement('div');
      Object.assign(b.style, { cursor: 'pointer', color: 'rgba(255,220,150,.95)', background: 'rgba(0,0,0,.6)', padding: '3px 8px', borderRadius: '3px' });
      b.textContent = e.label;
      b.addEventListener('click', () => _replay(e));
      _panel.appendChild(b);
    }
    document.body.appendChild(_panel);
  }
  _panel.style.display = _panel.style.display === 'none' ? 'flex' : 'none';
}
