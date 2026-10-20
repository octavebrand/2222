// Géométrie de la plaza et tirage des itinéraires.
//
// Aucun import : ni THREE, ni world.js. C'est volontaire — ce module est du
// calcul pur, donc testable directement en Node (scripts/veillee-routes.test.js)
// sans contexte WebGL. board.js vient y chercher ses positions.

// Rayons des cinq anneaux, calés sur levelAntenna.js/_buildPlaza RADII (et
// VIGIL_RADIUS/bound, qui suivent l'anneau des portes).
export const RING_RADII  = [5.75, 10.75, 15.75, 21.75, 27.75];
export const SPOKE_COUNT = 10;
export const GATE_RING   = RING_RADII.length - 1; // anneau extérieur : les portes
export const TOWER_RINGS = [1, 2, 3];             // les trois anneaux de pose

const DETOUR_CHANCE = 0.55; // proba de longer un anneau au lieu de plonger tout droit
const MAX_DETOUR    = 2;    // crans de rayon parcourus lors d'un détour

export function vertexPos(hub, spoke, ring) {
  const a = (spoke / SPOKE_COUNT) * Math.PI * 2;
  const r = RING_RADII[ring];
  return { x: hub.x + Math.cos(a) * r, z: hub.z + Math.sin(a) * r };
}

// Un itinéraire part d'une porte, descend anneau par anneau, et peut longer un
// anneau intermédiaire d'un ou deux crans avant de replonger. Le détour est ce
// qui donne son intérêt à l'anneau de pose extérieur : c'est le seul endroit où
// couper une route avant qu'elle ne converge vers le centre.
function _buildVerts(gateSpoke, rng) {
  const verts = [{ spoke: gateSpoke, ring: GATE_RING }];
  let spoke = gateSpoke;

  for (let ring = GATE_RING - 1; ring >= 0; ring--) {
    verts.push({ spoke, ring });               // descente radiale
    // Pas de détour sur l'anneau le plus intérieur : trop près de la base pour
    // laisser au joueur le temps d'en faire quoi que ce soit.
    if (ring > 0 && rng() < DETOUR_CHANCE) {
      const dir   = rng() < 0.5 ? 1 : -1;
      const steps = 1 + Math.floor(rng() * MAX_DETOUR);
      for (let k = 0; k < steps; k++) {
        spoke = (spoke + dir + SPOKE_COUNT) % SPOKE_COUNT;
        verts.push({ spoke, ring });           // un sommet par segment longé
      }
    }
  }
  return { verts, endSpoke: spoke };
}

// Longueurs de segments et distance restante à chaque sommet : les tourelles
// visent l'ennemi le plus avancé, il leur faut ce "reste à parcourir" sans
// avoir à re-parcourir la polyligne à chaque frame.
function _measure(hub, gateSpoke, endSpoke, verts) {
  const points = verts.map(v => vertexPos(hub, v.spoke, v.ring));
  points.push({ x: hub.x, z: hub.z }); // la base, terminus commun

  const segLen = [];
  for (let i = 0; i < points.length - 1; i++) {
    segLen.push(Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z));
  }

  const remainAt = new Array(points.length).fill(0);
  for (let i = points.length - 2; i >= 0; i--) remainAt[i] = remainAt[i + 1] + segLen[i];

  return { gateSpoke, endSpoke, verts, points, segLen, remainAt, length: remainAt[0] };
}

// Les itinéraires d'une partie sont tirés une fois et ne changent plus : c'est
// ce qui rend la mémorisation possible. Deux routes ne finissent jamais sur le
// même rayon, sinon une seule tourelle au carrefour intérieur couvrirait tout.
export function generateRoutes(hub, count, rng = Math.random) {
  const routes    = [];
  const usedGates = new Set();
  const usedEnds  = new Set();

  let guard = 0;
  while (routes.length < count && guard++ < 400) {
    const gate = Math.floor(rng() * SPOKE_COUNT);
    if (usedGates.has(gate)) continue;
    const { verts, endSpoke } = _buildVerts(gate, rng);
    if (usedEnds.has(endSpoke)) continue;
    usedGates.add(gate);
    usedEnds.add(endSpoke);
    routes.push(_measure(hub, gate, endSpoke, verts));
  }
  return routes;
}
