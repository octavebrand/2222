// Inventaire des matériaux (ECONOMIE.md) : trois familles, affichées dans le menu Tab
// (tabMenu.js). Noms et provenances dans dialogues/common.js (INVENTORY).
// col : couleur de l'icône. Les organiques vont du froid au chaud pour marquer leur
// puissance ; stellaires et butin prennent la couleur de leur famille.
import { INVENTORY } from './dialogues.js';

export const FAMILIES = ['org', 'ste', 'but'];
export const MATERIALS = [
  { id: 'macrospore',       fam: 'org', col: '#4FA3F7' },
  { id: 'bacterie',         fam: 'org', col: '#3CC8A8' },
  { id: 'bacterieComplexe', fam: 'org', col: '#F5B83D' },
  { id: 'megabacterie',     fam: 'org', col: '#F2574A' },
  { id: 'neutrinos',        fam: 'ste', col: '#988DF2' },
  { id: 'matiereNoire',     fam: 'ste', col: '#988DF2' },
  { id: 'antimatiere',      fam: 'ste', col: '#988DF2' },
  { id: 'carbone',          fam: 'but', col: '#F0A14E' },
  { id: 'ferraille',        fam: 'but', col: '#F0A14E' },
  { id: 'pixel',            fam: 'but', col: '#F0A14E' },
  { id: 'circuit',          fam: 'but', col: '#F0A14E' },
  { id: 'ivoire',           fam: 'but', col: '#F0A14E' },
  { id: 'nacre',            fam: 'but', col: '#F0A14E' },
];

let _inv = {};
// Première rencontre du mécano : il offre alors le Jump module I et quelques spores.
let _met = false;
// Boules tirées à la machine à capsules (minigames/islandShooter/capsules.js) : objet ou ensemble.
let _drawn = [];
// Observatoire (observatory.js) : { aim: id de la source, start: début du cycle (ms), pile } ou null.
let _obs = null;
// Cosmétiques (cosmetics.js) : ceux fabriqués par le mécano et ceux portés, par sorte.
const LOOK_BASE = { paint: 'ivoire', trail: 'aucune', core: 'blanc' };
let _looks = { owned: [], ...LOOK_BASE };
// Temps de la montagne choisi au pupitre de la station (mountains.js), une fois le Cœur arrêté.
let _meteo = 'soleil';

export function getMaterial(id)    { return _inv[id] ?? 0; }
export function addMaterial(id, n) { _inv[id] = getMaterial(id) + n; }

// gift : { id: quantité } → ajouté à l'inventaire. Renvoie le libellé « 3 Macrospore · 2 Bactérie simple ».
export function giveGift(gift) {
  for (const [id, n] of Object.entries(gift)) addMaterial(id, n);
  return Object.entries(gift).map(([id, n]) => `${n} ${INVENTORY.materials[id].name}`).join(' · ');
}

// rec : { id: quantité }. Tout ou rien.
export function hasMaterials(rec) {
  return Object.entries(rec).every(([id, n]) => getMaterial(id) >= n);
}
export function spendMaterials(rec) {
  if (!hasMaterials(rec)) return false;
  for (const [id, n] of Object.entries(rec)) _inv[id] -= n;
  return true;
}

export function hasMetMecano()    { return _met; }
export function setMetMecano()    { _met = true; }

export function getDrawnBalls()   { return _drawn; }
export function addDrawnBall(id)  { if (!_drawn.includes(id)) _drawn.push(id); }

export function getObservatory()   { return _obs; }
export function setObservatory(o)  { _obs = o; }

// kind : 'paint' | 'trail' | 'core'. Ceux de base sont possédés d'office.
export function getLook(kind)         { return _looks[kind]; }
export function ownsLook(kind, id)    { return id === LOOK_BASE[kind] || _looks.owned.includes(`${kind}:${id}`); }
export function addLook(kind, id)     { if (!ownsLook(kind, id)) _looks.owned.push(`${kind}:${id}`); }
export function setLook(kind, id)     { if (ownsLook(kind, id)) _looks[kind] = id; }

export function getMeteo()  { return _meteo; }
export function setMeteo(w) { _meteo = w; }

export function getInventorySave()    { return { mats: { ..._inv }, met: _met, drawn: [..._drawn], obs: _obs && { ..._obs }, looks: { ..._looks, owned: [..._looks.owned] }, meteo: _meteo }; }
export function restoreInventory(obj) {
  _inv = { ...(obj?.mats ?? {}) }; _met = !!obj?.met; _drawn = [...(obj?.drawn ?? [])];
  _obs = obj?.obs ? { ...obj.obs } : null;
  _meteo = obj?.meteo ?? 'soleil';
  _looks = { ...LOOK_BASE, ...(obj?.looks ?? {}), owned: [...(obj?.looks?.owned ?? [])] };
}

// Icônes de la board du mécano (viewBox 24), en currentColor.
const ICON = {
  macrospore:       '<circle cx="12" cy="12" r="8.5" fill="currentColor"/><g fill="#fff" opacity=".45"><circle cx="9" cy="9" r="1.7"/><circle cx="14.5" cy="9.5" r="1.1"/><circle cx="10.5" cy="14.5" r="1.3"/><circle cx="15" cy="14.5" r=".9"/></g>',
  bacterie:         '<rect x="3.5" y="8" width="17" height="8" rx="4" fill="currentColor" transform="rotate(-30 12 12)"/><circle cx="9.5" cy="12.5" r="1.2" fill="#fff" opacity=".5"/>',
  bacterieComplexe: '<g transform="rotate(-30 12 12)"><rect x="7" y="8" width="14" height="8" rx="4" fill="currentColor"/><path d="M7 10c-2-1.6-3 1.6-5 0M7 14c-2-1.6-3 1.6-5 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="11" r="1.1" fill="#fff" opacity=".5"/><circle cx="16" cy="13" r="1.1" fill="#fff" opacity=".5"/></g>',
  megabacterie:     '<circle cx="12" cy="12" r="10.5" fill="currentColor" opacity=".18"/><circle cx="12" cy="12" r="7.5" fill="currentColor"/><circle cx="13.5" cy="11" r="3" fill="#fff" opacity=".35"/><circle cx="8.5" cy="14.5" r="1.2" fill="#fff" opacity=".4"/>',
  neutrinos:        '<g stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity=".45"><path d="M2 4l3 2M11 7l3 2M4 14l3 2"/></g><g fill="currentColor"><circle cx="7" cy="7" r="2.2"/><circle cx="16" cy="10" r="2.2"/><circle cx="10" cy="17" r="2.2"/></g>',
  matiereNoire:     '<ellipse cx="12" cy="12" rx="10.5" ry="3.6" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".55" transform="rotate(-20 12 12)"/><circle cx="12" cy="12" r="6.5" fill="currentColor"/><circle cx="12" cy="12" r="3" fill="#000" opacity=".35"/>',
  antimatiere:      '<circle cx="12" cy="12" r="11" fill="currentColor" opacity=".14"/><g fill="none" stroke="currentColor" stroke-width="1.7"><ellipse cx="12" cy="12" rx="10" ry="3.8" transform="rotate(45 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="3.8" transform="rotate(-45 12 12)"/></g><circle cx="12" cy="12" r="3.6" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="#fff" opacity=".85"/><circle cx="19" cy="5" r="1.4" fill="currentColor"/><circle cx="5" cy="19" r="1.4" fill="currentColor"/>',
  carbone:          '<path fill="currentColor" d="M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5Z"/><path fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.4" d="M12 7.5l4.3 2.5v5L12 17.5 7.7 15v-5Z"/>',
  ferraille:        '<path fill="currentColor" fill-rule="evenodd" d="M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5ZM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z"/>',
  pixel:            '<g fill="currentColor"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1" opacity=".55"/><rect x="3" y="13" width="8" height="8" rx="1" opacity=".55"/><rect x="13" y="13" width="8" height="8" rx="1"/></g>',
  circuit:          '<g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/></g><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/><rect x="9.5" y="9.5" width="5" height="5" rx="1" fill="#fff" opacity=".35"/>',
  ivoire:           '<path fill="currentColor" d="M5.5 4.5C7.5 3 9.6 3.6 12 4.8 14.4 3.6 16.5 3 18.5 4.5 21 6.4 20 10.4 18.9 12.9c-.9 2-1.1 4.6-1.7 6.7-.5 1.7-2.4 1.6-2.8-.1l-.8-3.4c-.3-1.3-2.9-1.3-3.2 0l-.8 3.4c-.4 1.7-2.3 1.8-2.8.1-.6-2.1-.8-4.7-1.7-6.7C4 10.4 3 6.4 5.5 4.5Z"/><path d="M7.5 6.6c1-.6 2.2-.4 3 .2" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.4" stroke-linecap="round"/>',
  nacre:            '<path fill="currentColor" d="M12 20L3.5 9.5C5.5 5 9 3.5 12 3.5S18.5 5 20.5 9.5Z"/><g stroke="#fff" stroke-opacity=".45" stroke-width="1.2" fill="none"><path d="M12 20V4"/><path d="M12 20L7 5.5"/><path d="M12 20l5-14.5"/></g>',
};
export const materialIcon = m => `<svg viewBox="0 0 24 24" style="color:${m.col}" aria-hidden="true">${ICON[m.id]}</svg>`;
