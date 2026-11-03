import * as THREE from 'three';
import { rr, isFreeSpot, scene, enableShadows, occupiedPositions } from './world.js';
import { activeHeightFn, getAudioSlug, CUE_MODULES, loadLevel, getLevelSeed, getDefaultLevelSeed, setLevelSeed,
         getMusicChoice, setMusicChoice, setWalkman } from './levelManager.js';
import { npcs } from './npc.js';
import { getData, spendData, getDiscoveredInedits, discoverInedit } from './idle.js';
import { openShop, closeShop } from './shop.js';
import { audioManager } from './audio/AudioManager.js';
import { getCircuit, hasRecord } from './minigames/runner/circuits.js';
import { LEVEL_CIRCUIT } from './director.js';
import { LV } from './levelIds.js';
import { MISC } from './dialogues.js';

// Docks — une borne par level principal (LEVELS[] 0-6). Elle ouvre son panneau
// (shop.js, l'ancienne boutique) sur deux onglets : Musique et Paysage.
// Musique : mode "défaut" = piste ambiante du level, mode "club" = piste du circuit
// runner associé (LEVEL_CIRCUIT), quand il existe. Ne touche pas à cueManager : le
// toggle ne change que la piste de fond (cf CLAUDE.md).
// Paysage : tirer une autre graine pour le level (levelManager setLevelSeed), payant,
// ou revenir à sa graine par défaut, gratuit. Seulement les levels qui ont une defaultSeed.
// "Inédits" : morceaux en plus, rattachés à un level (INEDITS) — libres d'accès,
// l'achat en data prévu au départ n'est pas câblé. Un inédit se découvre en
// l'écoutant au Dock de son level ; découvert, il est proposé dans tous les Docks.

// slug = nom du mp3 (public/audio/) et du fichier de cues (audio/cues/), comme
// partout. Titre affiché : MISC.inedits[slug] (dialogues.js).
export const INEDITS = {
  [LV.FOREST]: ['forest-dance-full'], // version longue du morceau du Danseur
};

// Nouveau paysage : prix des consommables, max(plancher, data × %) (cf CLAUDE.md).
const LAND_PRICE_FLOOR = 1000, LAND_PRICE_PCT = 0.05;
const _landPrice = () => Math.max(LAND_PRICE_FLOOR, Math.floor(getData() * LAND_PRICE_PCT));
const _fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

function _el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function _card({ name, sub, foot, active = false, disabled = false, eq = false, onClick }) {
  const b = _el('button', 'dock-card' + (active ? ' active' : ''));
  b.disabled = disabled;
  if (eq) { const q = _el('div', 'dock-eq'); for (let i = 0; i < 4; i++) q.append(_el('i')); b.append(q); }
  b.append(_el('div', 'dock-card-name', name));
  if (sub)  b.append(_el('div', 'dock-card-sub', sub));
  if (foot) b.append(_el('div', 'dock-card-foot', foot));
  if (onClick && !disabled) b.addEventListener('click', onClick);
  return b;
}

// Renvoie false si la piste manque (mp3 ou cues) : l'appelant revient alors au défaut.
// Aussi pour le Walkman (walkman.js).
export async function playSlug(slug) {
  if (!slug) return false;
  audioManager.fadeOut(0.5);
  await new Promise(r => setTimeout(r, 500));
  try {
    const { track } = await CUE_MODULES[`./audio/cues/${slug}.js`]();
    if (!(await audioManager.load(track.playlist ?? track.file))) return false;
    audioManager.setVolume(track.volume ?? 1);
    audioManager.play();
    return true;
  } catch (e) {
    return false;
  }
}

// ── MESH ──────────────────────────────────────────────────────────────────────
// Kiosque (choix du 20/10, planche de 4) : dalle et colonnes dans la pierre des temples,
// au centre l'hexagone du panneau du dock, qui tourne et flotte. L'ancienne borne (1,4 u,
// sombre) se confondait avec les écrans du décor. Lueurs en MeshBasic : pas de PointLight.
function _buildMesh() {
  const g     = new THREE.Group();
  const stone = new THREE.MeshPhongMaterial({ color: 0xD0C8B8, flatShading: true });
  const pink  = new THREE.MeshBasicMaterial({ color: 0xFF3388 });
  const cream = new THREE.MeshBasicMaterial({ color: 0xFFF0C8 });

  const dais = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.7, 0.3, 6), stone);
  dais.position.y = 0.15; g.add(dais);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3 + Math.PI / 6;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 2.6, 8), stone);
    col.position.set(Math.cos(a) * 1.25, 1.6, Math.sin(a) * 1.25); g.add(col);
  }
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.22, 6, 1, true),
    new THREE.MeshPhongMaterial({ color: 0xD0C8B8, flatShading: true, side: THREE.DoubleSide }));
  roof.position.y = 3.0; g.add(roof);
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.32, 0.5, 6),
    new THREE.MeshPhongMaterial({ color: 0x1A1A2E, shininess: 80, flatShading: true }));
  plinth.position.y = 0.55; g.add(plinth);

  const holo = new THREE.Group();
  holo.position.y = 1.75;
  for (const [r, w, m] of [[0.75, 0.04, pink], [0.45, 0.025, cream]]) {
    const hex = new THREE.Mesh(new THREE.TorusGeometry(r, w, 4, 6), m);
    hex.rotation.z = Math.PI / 6; holo.add(hex);
  }
  const veil = new THREE.Mesh(new THREE.CircleGeometry(0.75, 6),
    new THREE.MeshBasicMaterial({ color: 0xFF3388, transparent: true, opacity: 0.15, side: THREE.DoubleSide, depthWrite: false }));
  veil.rotation.z = Math.PI / 6; holo.add(veil);
  holo.add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), cream));
  // Pas de boucle d'update pour la borne : l'animation suit le rendu de l'hexagone.
  holo.children[0].onBeforeRender = () => {
    const t = performance.now() / 1000;
    holo.rotation.y = t * 0.6;
    holo.position.y = 1.75 + Math.sin(t * 1.3) * 0.08;
  };
  g.add(holo);
  return { g, holo };
}

// ── DOCK ──────────────────────────────────────────────────────────────────────
function _makeDock(levelIndex) {
  const D           = MISC.dock;
  const defaultSlug = getAudioSlug(levelIndex);
  const circuitId   = LEVEL_CIRCUIT[levelIndex] ?? -1;
  const clubSlug    = circuitId >= 0 ? getCircuit(circuitId).audio : null;
  let mode          = getMusicChoice(levelIndex)?.mode ?? 'default'; // choix gardé pour la session (levelManager)

  function renderMusic(el, rerender) {
    // Recalculé à chaque ouverture : le record peut avoir été posé pendant
    // cette même visite du level (course puis retour au lobby).
    const clubUnlocked = !!clubSlug && hasRecord(circuitId);
    // Ceux du level d'abord, puis les découverts ailleurs — relu à chaque ouverture
    const inedits = [...new Set([...(INEDITS[levelIndex] ?? []), ...getDiscoveredInedits()])];
    const pick = (id, slug) => () => {
      if (mode !== id) {
        mode = id;
        setWalkman(null); // choisir au Dock arrête le Walkman
        setMusicChoice(levelIndex, id === 'default' ? null : { mode: id, slug });
        playSlug(slug).then(ok => {
          if (ok && inedits.includes(id)) discoverInedit(id);
          if (!ok && id !== 'default') { mode = 'default'; setMusicChoice(levelIndex, null); playSlug(defaultSlug); }
        });
      }
      rerender();
    };
    const cards = _el('div', 'dock-cards');
    cards.append(
      _card({ name: D.musicDefault, sub: D.musicDefaultSub, eq: true, active: mode === 'default', onClick: pick('default', defaultSlug) }),
      _card({ name: D.musicClub, sub: !clubSlug ? D.musicClubSoon : clubUnlocked ? D.musicClubSub : D.musicClubLocked,
              eq: true, active: mode === 'club', disabled: !clubUnlocked, onClick: pick('club', clubSlug) }),
      ...inedits.map(slug => _card({ name: MISC.inedits[slug] ?? slug, sub: D.musicInedit, eq: true, active: mode === slug, onClick: pick(slug, slug) })),
    );
    if (!inedits.length) cards.append(_card({ name: D.musicIneditsSoon, sub: D.musicIneditsSoonSub, eq: true, disabled: true }));
    el.append(_el('div', 'dock-lead', D.musicLead), cards);
  }

  function renderLand(el, rerender) {
    const seed = getLevelSeed(levelIndex);
    if (seed === null) { el.append(_el('div', 'dock-lead', D.landNone)); return; }
    const isDefault = seed === getDefaultLevelSeed(levelIndex);
    const price     = _landPrice();
    const reload    = s => { setLevelSeed(levelIndex, s); closeShop(); loadLevel(levelIndex); };

    const box = _el('div', 'dock-seed');
    const num = _el('div');
    num.append(_el('div', 'dock-seed-tag', D.landTag), _el('div', 'dock-seed-value', String(seed).padStart(6, '0')),
               _el('div', 'dock-seed-tag', isDefault ? D.landOrigin : D.landOther));
    box.append(num, _el('div', 'dock-seed-text', D.landText));

    const cards = _el('div', 'dock-cards');
    cards.append(
      _card({ name: D.landNew, sub: D.landNewSub, foot: `${_fmt(price)} DATA`, disabled: getData() < price, onClick: () => {
        if (!spendData(price)) { rerender(); return; }
        let s;
        do { s = 1 + Math.floor(Math.random() * 999999); } while (s === seed || s === getDefaultLevelSeed(levelIndex));
        reload(s);
      } }),
      _card({ name: D.landBack, sub: D.landBackSub, foot: D.landFree, disabled: isDefault, onClick: () => reload(null) }),
    );
    el.append(_el('div', 'dock-lead', D.landLead), box, cards);
  }

  return () => openShop(null, {
    start: 'music',
    tabs: [{ id: 'music', label: D.tabMusic, render: renderMusic }, { id: 'land', label: D.tabLand, render: renderLand }],
  });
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
    } while ((!isFreeSpot(x, z, 4) || Math.hypot(x - cx, z - cz) < minR) && attempts < 60);
  }
  if (x == null) {
    const near = [[12, 7], [-12, 7], [12, -7], [-12, -7], [8, 13], [-8, 13]];
    for (const [dx, dz] of near) {
      if (isFreeSpot(cx + dx, cz + dz, 4)) { x = cx + dx; z = cz + dz; break; }
    }
    if (x == null) {
      let attempts = 0;
      do { x = cx + rr(-20, 20); z = cz + rr(-20, 20); attempts++; }
      while (!isFreeSpot(x, z, 4) && attempts < 40);
    }
  }

  const { g, holo } = _buildMesh();
  g.position.set(x, activeHeightFn(x, z), z);
  scene.add(g);
  enableShadows(g);
  holo.traverse(c => { c.castShadow = false; }); // lumière, pas matière
  occupiedPositions.push({ x, z });

  const openDock = _makeDock(levelIndex);
  const npc = {
    mesh: g, name: MISC.dock.name,
    lines: [], lineIndex: 0,
    type: 'immobile', visible: true, hitR: 1.6,
    gameModule: null, raceState: null, pacteState: null,
    customOpen: openDock,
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
