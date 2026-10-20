import * as THREE from 'three';
import { rr, isFreeSpot, scene, enableShadows, occupiedPositions } from './world.js';
import { activeHeightFn, getAudioSlug, CUE_MODULES } from './levelManager.js';
import { npcs, openDialogueRaw, closeDialogue } from './npc.js';
import { audioManager } from './audio/AudioManager.js';
import { getCircuit, hasRecord } from './minigames/runner/circuits.js';
import { LEVEL_CIRCUIT } from './director.js';
import { LV } from './levelIds.js';
import { MISC } from './dialogues.js';

// Bornes musicales — une par level principal (LEVELS[] 0-6), placées près du
// spawn (0,0). Mode "défaut" = piste ambiante du level, mode "club" = piste
// du circuit runner associé (LEVEL_CIRCUIT), quand il existe. Ne touche pas à
// cueManager : le toggle ne change que la piste de fond (cf CLAUDE.md).
// "Inédits" : morceaux en plus, par level (INEDITS) — libres d'accès pour
// l'instant, l'achat en data prévu au départ n'est pas câblé.

// slug = nom du mp3 (public/audio/) et du fichier de cues (audio/cues/), comme
// partout. Titre affiché : MISC.inedits[slug] (dialogues.js).
const INEDITS = {
  [LV.FOREST]: ['forest-dance-full'], // version longue du morceau du Danseur
};

const _BTN        = `background:rgba(255,255,255,.05);color:rgba(255,248,235,.85);border:1px solid rgba(255,255,255,.18);padding:9px 20px;cursor:pointer;font:200 17px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em;border-radius:1px;transition:background .2s`;
const _BTN_ACTIVE  = `background:rgba(255,51,136,.18);color:rgba(255,248,235,.95);border:1px solid rgba(255,51,136,.5);padding:9px 20px;cursor:default;font:200 17px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em;border-radius:1px`;
const _BTN_GHOST   = `background:none;border:none;color:rgba(255,255,255,.3);padding:6px 16px;cursor:default;font:200 14px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em`;
const _col = html => `<div style="display:flex;flex-direction:column;gap:9px;align-items:center;">${html}</div>`;
const _btn = (id, s, l) => `<button id="${id}" style="${s}">${l}</button>`;
const _sub = t => `<div style="font:200 15px/1.8 'Helvetica Neue',sans-serif;color:rgba(255,255,255,.45);letter-spacing:.06em;margin-bottom:14px;">${t}</div>`;

async function _playSlug(slug) {
  if (!slug) return;
  audioManager.fadeOut(0.5);
  await new Promise(r => setTimeout(r, 500));
  try {
    const { track } = await CUE_MODULES[`./audio/cues/${slug}.js`]();
    await audioManager.load(track.playlist ?? track.file);
    audioManager.setVolume(track.volume ?? 1);
    audioManager.play();
  } catch (e) {
    // Piste manquante — la borne reste silencieuse, pas de crash
  }
}

// ── MESH ──────────────────────────────────────────────────────────────────────
function _buildMesh() {
  const g       = new THREE.Group();
  const bodyMat = new THREE.MeshPhongMaterial({ color: 0x1A1A2E, shininess: 80, flatShading: true });
  const trimMat = new THREE.MeshPhongMaterial({ color: 0x2A2A44, shininess: 100, flatShading: true });
  const glow    = new THREE.MeshBasicMaterial({ color: 0xFF3388 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.18, 8), trimMat);
  base.position.y = 0.09; g.add(base);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.1, 0.4), bodyMat);
  body.position.y = 0.73; g.add(body);

  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.7, 0.05), glow);
  panel.position.set(0, 0.85, 0.21); g.add(panel);

  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.46), trimMat);
  cap.position.y = 1.34; g.add(cap);

  const disc = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.03, 6, 16), glow);
  disc.position.y = 1.34; disc.rotation.x = Math.PI / 2; g.add(disc);

  return g;
}

// ── MENU ──────────────────────────────────────────────────────────────────────
function _makeMenu(levelIndex) {
  const defaultSlug = getAudioSlug(levelIndex);
  const circuitId   = LEVEL_CIRCUIT[levelIndex] ?? -1;
  const clubSlug    = circuitId >= 0 ? getCircuit(circuitId).audio : null;
  let mode          = 'default'; // repart de "défaut" à chaque entrée dans le level
  const inedits     = INEDITS[levelIndex] ?? [];

  function openInedits() {
    openDialogueRaw('BORNE MUSICALE', `
      ${_sub('Inédits')}
      ${_col(
        inedits.map((slug, i) => _btn(`jb-ined-${i}`, mode === slug ? _BTN_ACTIVE : _BTN, MISC.inedits[slug] ?? slug)).join('') +
        _btn('jb-back', _BTN_GHOST, 'Retour')
      )}
    `, null);
    inedits.forEach((slug, i) => document.getElementById(`jb-ined-${i}`).addEventListener('click', () => {
      if (mode !== slug) { mode = slug; _playSlug(slug); }
      openInedits();
    }));
    document.getElementById('jb-back').addEventListener('click', openMain);
  }

  function openMain() {
    // Recalculé à chaque ouverture : le record peut avoir été posé pendant
    // cette même visite du level (course puis retour au lobby).
    const clubUnlocked = clubSlug && hasRecord(circuitId);
    const clubLabel = !clubSlug ? 'Mode Club (bientôt)'
      : clubUnlocked ? 'Mode Club'
      : 'Mode Club (terminer le circuit)';

    openDialogueRaw('BORNE MUSICALE', `
      ${_sub('Quelle ambiance ?')}
      ${_col(
        _btn('jb-default', mode === 'default' ? _BTN_ACTIVE : _BTN, 'Par défaut') +
        _btn('jb-club', !clubUnlocked ? _BTN_GHOST : (mode === 'club' ? _BTN_ACTIVE : _BTN), clubLabel) +
        (inedits.length
          ? _btn('jb-inedits', inedits.includes(mode) ? _BTN_ACTIVE : _BTN, 'Inédits')
          : _btn('jb-inedits', _BTN_GHOST, 'Inédits (bientôt)')) +
        _btn('jb-close', _BTN_GHOST, 'Fermer')
      )}
    `, null);
    document.getElementById('jb-default').addEventListener('click', () => {
      if (mode !== 'default') { mode = 'default'; _playSlug(defaultSlug); }
      openMain();
    });
    if (clubUnlocked) {
      document.getElementById('jb-club').addEventListener('click', () => {
        if (mode !== 'club') { mode = 'club'; _playSlug(clubSlug); }
        openMain();
      });
    }
    if (inedits.length) document.getElementById('jb-inedits').addEventListener('click', openInedits);
    document.getElementById('jb-close').addEventListener('click', closeDialogue);
  }

  return openMain;
}

// ── FACTORY ───────────────────────────────────────────────────────────────────
// levelIndex : index dans LEVELS[] (levelManager.js) — sert à retrouver la
// piste par défaut et le circuit "club" associé (director.LEVEL_CIRCUIT).
// opts.cx/cz : centre de recherche du placement (spawn = 0,0 par défaut).
// opts.far   : true → loin du spawn (règle du 28/09 : le jukebox doit être
//              loin, le directeur proche — cf makeDirector opts.near). Même
//              stratégie que makeDirector par défaut (rayon large + isFreeSpot),
//              avec un plancher de distance pour ne pas retomber près du
//              centre par malchance du tirage aléatoire.
export function makeJukebox(levelIndex, opts = {}) {
  const cx = opts.cx ?? 0, cz = opts.cz ?? 0;
  let x = opts.x, z = opts.z;
  if (x == null && opts.far) {
    const maxR = opts.boundR ?? 52, minR = opts.minR ?? 25;
    let attempts = 0;
    do {
      x = cx + rr(-maxR, maxR);
      z = cz + rr(-maxR, maxR);
      attempts++;
    } while ((!isFreeSpot(x, z, 3) || Math.hypot(x - cx, z - cz) < minR) && attempts < 60);
  }
  if (x == null) {
    const near = [[12, 7], [-12, 7], [12, -7], [-12, -7], [8, 13], [-8, 13]];
    for (const [dx, dz] of near) {
      if (isFreeSpot(cx + dx, cz + dz, 3)) { x = cx + dx; z = cz + dz; break; }
    }
    if (x == null) {
      let attempts = 0;
      do { x = cx + rr(-20, 20); z = cz + rr(-20, 20); attempts++; }
      while (!isFreeSpot(x, z, 3) && attempts < 40);
    }
  }

  const g = _buildMesh();
  g.position.set(x, activeHeightFn(x, z), z);
  scene.add(g);
  enableShadows(g);
  occupiedPositions.push({ x, z });

  const openMain = _makeMenu(levelIndex);
  const npc = {
    mesh: g, name: 'BORNE MUSICALE',
    lines: [], lineIndex: 0,
    type: 'immobile', visible: true,
    gameModule: null, raceState: null, pacteState: null,
    customOpen: openMain,
  };
  npcs.push(npc);

  return {
    npc,
    dispose() {
      g.traverse(c => {
        if (!c.isMesh) return;
        if (c.geometry) c.geometry.dispose();
        [].concat(c.material).forEach(m => m.dispose());
      });
      scene.remove(g);
      const i = npcs.indexOf(npc);
      if (i >= 0) npcs.splice(i, 1);
    },
  };
}
