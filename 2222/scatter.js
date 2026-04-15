import { rr, isFreeSpot, occupiedPositions }               from './world.js';
import { makeTree, makeColumn, makePortal, makeTemple,
         makeSpiralPlant, makeMirror, makeStairway, makeScreen } from './objects.js';
import { scatterGrass, scatterFerns, scatterFlowers, scatterRocks } from './vegetation.js';
import { makeGoddess, makePortalNPC }                           from './npc.js';

function findFreeSpot(min, max, minDist) {
  let x, z;
  do { x = rr(min, max); z = rr(min, max); } while (!isFreeSpot(x, z, minDist));
  occupiedPositions.push({ x, z });
  return { x, z };
}

export function populateWorld() {
  // Portail-PNJ créé en premier pour passer la ref à la Déesse
  const pnp = findFreeSpot(-60, 60, 8);
  const portalNpc = makePortalNPC(pnp.x, pnp.z);

  // Déesse — reçoit la ref du portail-PNJ pour le révéler après dialogue
  const gp = findFreeSpot(-60, 60, 8);
  makeGoddess(gp.x, gp.z, portalNpc);

  // Portals
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2 + Math.random() * .4;
    makePortal(Math.cos(a) * rr(18, 55), Math.sin(a) * rr(18, 55));
  }

  // Temples en ruine
  for (let i = 0; i < 4; i++) makeTemple(rr(-60, 60), rr(-60, 60));

  // Jungle clusters
  for (let c = 0; c < 8; c++) {
    const cx = rr(-58, 58), cz = rr(-58, 58);
    for (let i = 0; i < 14 + Math.floor(Math.random() * 14); i++) {
      const r = Math.random() * 16, a = Math.random() * Math.PI * 2;
      makeTree(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
    }
  }
  for (let i = 0; i < 40; i++) makeTree(rr(-68, 68), rr(-68, 68));

  // Ruin clusters
  for (let c = 0; c < 5; c++) {
    const cx = rr(-55, 55), cz = rr(-55, 55);
    for (let i = 0; i < 5 + Math.floor(Math.random() * 6); i++)
      makeColumn(cx + rr(-12, 12), cz + rr(-12, 12));
  }
  for (let i = 0; i < 22; i++) makeColumn(rr(-68, 68), rr(-68, 68));

  // Objets surréalistes
  for (let i = 0; i < 12; i++) makeMirror(rr(-65, 65), rr(-65, 65));
  for (let i = 0; i < 8;  i++) makeStairway(rr(-65, 65), rr(-65, 65));
  for (let i = 0; i < 10; i++) makeScreen(rr(-65, 65), rr(-65, 65));

  // Nature géométrique
  for (let i = 0; i < 30; i++) makeSpiralPlant(rr(-68, 68), rr(-68, 68));

  // Ground cover — instanced
  scatterRocks(50);
  scatterGrass(750);
  scatterFerns(400);
  scatterFlowers(400);
}