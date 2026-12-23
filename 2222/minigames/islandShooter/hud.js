// HUD du mode de tir, réparti aux coins (avant, tout s'empilait en haut au centre,
// au-dessus du réticule — retour du 17/10) :
//   haut gauche   — cœurs (rouges, vides, bleus), prochain cœur bleu, forme d'évolution
//   haut droite   — vague, points, chaîne
//   haut centre   — barre du boss, seulement pendant le combat final
//   bas centre    — aides de départ, puis la radio en sous-titres
//   bas gauche    — objets possédés (icônes) et fioles en cours
//   bas droite    — minimap : radar façon détecteur de mouvement, qui tourne avec le
//                   regard (devant = en haut). Les menaces hors de portée restent au bord.
// Chaque zone n'est réécrite que si son contenu change ; le radar est un canvas redessiné
// à chaque frame (quelques dizaines de points).
const RADAR_PX    = 180;
const RADAR_RANGE = 45;
const FOV_HALF    = 0.62;   // demi-angle du cône de vue dessiné sur le radar (rad)

let _root = null, _zones = {}, _keys = {}, _canvas = null, _ctx = null;

const CSS = `
  #is-hud { position:fixed; inset:0; pointer-events:none; z-index:55; font-family:monospace; color:#FFF4E6; }
  #is-hud .z { position:absolute; text-shadow:0 1px 3px rgba(0,0,0,.8); }
  #is-hud .tl { left:22px; top:18px; }
  #is-hud .tr { right:24px; top:18px; text-align:right; }
  #is-hud .tc { left:50%; top:20px; transform:translateX(-50%); width:min(460px,60vw); text-align:center; }
  #is-hud .bc { left:50%; bottom:28px; transform:translateX(-50%); width:min(720px,70vw); text-align:center; }
  #is-hud .bl { left:22px; bottom:22px; }
  #is-hud .br { right:20px; bottom:20px; }
  #is-hud .small { font-size:11px; letter-spacing:.14em; opacity:.85; }
  #is-hud .pts { font-size:24px; letter-spacing:.08em; line-height:1.3; margin-top:6px; }
  #is-hud .sub { display:inline-block; padding:6px 14px; background:rgba(10,8,20,.55); border-radius:6px;
    font-size:15px; line-height:1.5; color:#FFE0B0; font-style:italic; }
  #is-hud .hint { font-size:11px; letter-spacing:.14em; opacity:.7; margin-bottom:8px; }
  #is-hud .bar { height:8px; margin-top:6px; border:1px solid currentColor; border-radius:4px; overflow:hidden; }
  #is-hud .bar > div { height:100%; background:currentColor; transform-origin:left; }
  #is-hud .item { display:flex; align-items:center; gap:8px; margin-top:5px; font-size:11px; letter-spacing:.06em; }
  #is-hud .act { display:flex; align-items:center; gap:10px; margin-top:14px; }
  #is-hud .act-tile { position:relative; width:46px; height:46px; border-radius:11px; background:rgba(14,10,28,.82);
    border:2px solid var(--c); display:grid; place-items:center; }
  #is-hud .act.ready .act-tile { animation:is-act 1.2s ease-in-out infinite; }
  @keyframes is-act { 0%,100% { box-shadow:0 0 8px var(--c); } 50% { box-shadow:0 0 22px var(--c); transform:scale(1.06); } }
  #is-hud .act-key { position:absolute; right:-7px; bottom:-7px; font:bold 10px monospace; padding:0 4px; border-radius:4px;
    background:#14101F; border:1px solid var(--c); color:var(--c); text-shadow:none; }
  #is-hud .act-name { font-size:12px; letter-spacing:.08em; color:var(--c); }
  #is-hud .act-bar { width:110px; height:6px; margin-top:5px; border-radius:3px; background:rgba(255,255,255,.15); overflow:hidden; }
  #is-hud .act-bar > div { height:100%; background:var(--c); }
`;

export function initHud() {
  disposeHud();
  if (!document.getElementById('is-hud-style')) {
    const st = document.createElement('style');
    st.id = 'is-hud-style'; st.textContent = CSS;
    document.head.appendChild(st);
  }
  _root = document.createElement('div');
  _root.id = 'is-hud';
  for (const z of ['tl', 'tr', 'tc', 'bc', 'bl', 'br']) {
    const el = document.createElement('div');
    el.className = `z ${z}`;
    _root.appendChild(el);
    _zones[z] = el;
  }
  _canvas = document.createElement('canvas');
  const dpr = Math.min(2, devicePixelRatio);
  _canvas.width = _canvas.height = RADAR_PX * dpr;
  Object.assign(_canvas.style, { width: `${RADAR_PX}px`, height: `${RADAR_PX}px`, display: 'block' });
  _ctx = _canvas.getContext('2d');
  _ctx.scale(dpr, dpr);
  _zones.br.appendChild(_canvas);
  document.body.appendChild(_root);
}

// Réécrit une zone seulement si son HTML a changé.
export function setZone(z, html) {
  if (!_root || _keys[z] === html) return;
  _keys[z] = html;
  _zones[z].innerHTML = html;
}

// Radar masqué en vue de haut (le donjon) : on y voit déjà toute la salle.
export function showRadar(on) { if (_canvas) _canvas.style.display = on ? 'block' : 'none'; }

// Secousse d'une zone (cœurs perdus) : Web Animations, rien à nettoyer.
export function joltZone(z) {
  _zones[z]?.animate([
    { transform: 'scale(1.25)', filter: 'drop-shadow(0 0 10px #FF2244)' },
    { transform: 'translate(-7px,2px) scale(1.1)' }, { transform: 'translate(6px,-2px)' },
    { transform: 'translate(-3px,1px)' }, { transform: 'none', filter: 'none' }], { duration: 500, easing: 'ease-out' });
}

// ── RADAR ────────────────────────────────────────────────────────────────────
// entries : { x, z, col (css), shape, hot, dim } ; shape : 'dot' | 'fly' | 'boss' | 'boat' | 'drone'
// | 'bolt' | 'item' | 'vial' | 'pad' | 'tele'. hot : il s'apprête à tirer ou fonce (clignote).
// p : joueur ; fx, fz : direction du regard à plat.
export function drawRadar(entries, p, fx, fz, t) {
  if (!_ctx) return;
  const c = _ctx, R = RADAR_PX / 2 - 4, cx = RADAR_PX / 2, cy = RADAR_PX / 2, k = R / RADAR_RANGE;
  c.clearRect(0, 0, RADAR_PX, RADAR_PX);
  // Fond, anneaux, cône de vue.
  c.fillStyle = 'rgba(12,10,26,.55)';
  c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgba(255,244,230,.16)'; c.lineWidth = 1;
  for (const f of [1 / 3, 2 / 3, 1]) { c.beginPath(); c.arc(cx, cy, R * f, 0, Math.PI * 2); c.stroke(); }
  c.fillStyle = 'rgba(255,244,230,.07)';
  c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R, -Math.PI / 2 - FOV_HALF, -Math.PI / 2 + FOV_HALF); c.closePath(); c.fill();
  const rx = -fz, rz = fx;   // droite du regard
  const blink = Math.floor(t * 8) % 2 === 0;
  for (const e of entries) {
    const dx = e.x - p.x, dz = e.z - p.z;
    let x = dx * rx + dz * rz, y = -(dx * fx + dz * fz);
    const d = Math.hypot(x, y);
    const out = d > RADAR_RANGE;
    // Hors de portée : seules les menaces restent, posées sur le bord.
    if (out && (e.shape === 'bolt' || e.shape === 'item' || e.shape === 'vial' || e.shape === 'pad' || e.shape === 'tele')) continue;
    if (out) { x *= RADAR_RANGE / d; y *= RADAR_RANGE / d; }
    const px = cx + x * k, py = cy + y * k;
    c.globalAlpha = e.dim ? 0.35 : 1;
    c.fillStyle = e.col; c.strokeStyle = e.col;
    if (out) {
      const a = Math.atan2(y, x);
      c.beginPath(); c.moveTo(px + Math.cos(a) * 4, py + Math.sin(a) * 4);
      c.lineTo(px + Math.cos(a + 2.4) * 4, py + Math.sin(a + 2.4) * 4); c.lineTo(px + Math.cos(a - 2.4) * 4, py + Math.sin(a - 2.4) * 4);
      c.fill(); continue;
    }
    switch (e.shape) {
      case 'fly': c.beginPath(); c.moveTo(px, py - 4); c.lineTo(px + 4, py + 3); c.lineTo(px - 4, py + 3); c.closePath(); c.stroke(); break;
      case 'boss': c.beginPath(); c.moveTo(px, py - 7); c.lineTo(px + 7, py); c.lineTo(px, py + 7); c.lineTo(px - 7, py); c.closePath(); c.fill(); break;
      case 'boat': c.fillRect(px - 5, py - 2.5, 10, 5); break;
      case 'drone': c.fillRect(px - 2.5, py - 2.5, 5, 5); break;
      case 'bolt': c.beginPath(); c.arc(px, py, 1.6, 0, Math.PI * 2); c.fill(); break;
      case 'item': c.fillRect(px - 1, py - 4, 2, 8); c.fillRect(px - 4, py - 1, 8, 2); break;
      case 'vial': c.beginPath(); c.arc(px, py, 3, 0, Math.PI * 2); c.stroke(); break;
      case 'tele': c.lineWidth = 2; c.strokeRect(px - 4, py - 4, 8, 8); c.lineWidth = 1; break;
      case 'pad': c.lineWidth = 1.5; c.beginPath(); c.arc(px, py, 4.5, 0, Math.PI * 2); c.stroke(); c.lineWidth = 1; break;
      default: c.beginPath(); c.arc(px, py, 3.2, 0, Math.PI * 2); c.fill();
    }
    if (e.hot && blink) { c.globalAlpha = 1; c.strokeStyle = '#FFFFFF'; c.beginPath(); c.arc(px, py, 6.5, 0, Math.PI * 2); c.stroke(); }
  }
  c.globalAlpha = 1;
  // Le joueur, au centre.
  c.fillStyle = '#FFF4E6';
  c.beginPath(); c.moveTo(cx, cy - 6); c.lineTo(cx + 4.5, cy + 4); c.lineTo(cx - 4.5, cy + 4); c.closePath(); c.fill();
}

// ── ICÔNES D'OBJETS ──────────────────────────────────────────────────────────
// Version 2D des icônes 3D des offrandes (items.js), même famille et même couleur.
// Objets actifs (board « Icônes et objets actifs ») : même style que les nouvelles icônes de la board — formes rondes
// pleines dans la couleur de l'objet, blanc et violet très sombre pour les reflets et les traits, pas de visage.
export function activeIcon(id, col, size = 30) {
  const D = '#1E1A30', W = '#fff';
  const s = inner => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${col}" style="overflow:visible">${inner}</svg>`;
  switch (id) {
    case 'cloche': return s(`<circle cx="12" cy="3" r="1.6" fill="none" stroke="${col}" stroke-width="1.4"/><path d="M5 18v-7a7 7 0 0 1 14 0v7Z"/>
      <rect x="3.5" y="17.5" width="17" height="3" rx="1.5"/><circle cx="12" cy="11.5" r="3.2" fill="${D}"/><circle cx="11" cy="10.4" r="1" fill="${W}" opacity=".75"/>
      <circle cx="20.8" cy="6.5" r="1.3" opacity=".8"/><circle cx="22.3" cy="3" r=".9" opacity=".6"/>`);
    default: return s(`<circle cx="12" cy="12" r="9"/>`);
  }
}

export function itemIcon(icon, col, size = 22) {
  const s = (inner) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${col}" stroke="${col}" stroke-width="0">${inner}</svg>`;
  switch (icon) {
    case 'mask':    return s(`<rect x="5" y="3" width="14" height="18" rx="2" fill="#8A6440"/><rect x="7" y="8" width="4" height="3" /><rect x="13" y="8" width="4" height="3"/><rect x="8" y="15" width="8" height="2.5"/>`);
    case 'eye':     return s(`<circle cx="12" cy="12" r="8" fill="none" stroke-width="2.5"/><circle cx="12" cy="12" r="3" fill="#fff"/>`);
    case 'gem':     return s(`<polygon points="12,2 21,8 18,20 6,20 3,8" fill="none" stroke-width="2"/><circle cx="12" cy="12" r="3"/>`);
    case 'pair':    return s(`<polygon points="6,4 11,13 1,13"/><polygon points="17,10 23,20 12,20"/>`);
    case 'heart':   return s(`<path d="M12 21C5 16 2 12.5 2 8.6 2 5.6 4.4 3.5 7 3.5c2.1 0 3.8 1.2 5 3 1.2-1.8 2.9-3 5-3 2.6 0 5 2.1 5 5.1 0 3.9-3 7.4-10 12.4Z"/>`);
    case 'teeth':   return s(`<path d="M3 6h18" stroke="#8A6440" stroke-width="2"/><polygon points="4,7 7,7 5.5,15"/><polygon points="8.5,7 11.5,7 10,17"/><polygon points="12.5,7 15.5,7 14,17"/><polygon points="17,7 20,7 18.5,15"/>`);
    case 'shield':  return s(`<polygon points="12,2 21,7 21,17 12,22 3,17 3,7"/><polygon points="12,7 16,9.5 16,14.5 12,17 8,14.5 8,9.5" fill="#fff"/>`);
    case 'feather': return s(`<ellipse cx="12" cy="12" rx="4" ry="10" transform="rotate(30 12 12)"/>`);
    case 'bolt':    return s(`<polygon points="13,2 5,14 11,14 9,22 19,9 13,9"/>`);
    case 'scope':   return s(`<rect x="2" y="9" width="16" height="6" rx="2"/><circle cx="20" cy="12" r="3" fill="none" stroke="#fff" stroke-width="1.5"/>`);
    case 'drop':    return s(`<path d="M12 2C8 9 6 12 6 15a6 6 0 0 0 12 0c0-3-2-6-6-13Z"/>`);
    case 'top':     return s(`<rect x="11" y="2" width="2" height="5"/><ellipse cx="12" cy="9" rx="9" ry="3"/><polygon points="3,9 21,9 12,22"/>`);
    case 'pearl':   return s(`<circle cx="12" cy="12" r="8"/><circle cx="9" cy="9" r="2.5" fill="#fff" opacity=".7"/>`);
    case 'vial':    return s(`<rect x="10" y="2" width="4" height="7"/><circle cx="12" cy="15" r="7"/>`);
    case 'orb':     return s(`<circle cx="12" cy="12" r="6"/><ellipse cx="12" cy="12" rx="10" ry="4" fill="none" stroke="#fff" stroke-width="1.5" transform="rotate(-25 12 12)"/>`);
    case 'arrow':   return s(`<rect x="2" y="11" width="14" height="2"/><polygon points="22,12 14,7 14,17"/><polygon points="2,8 6,12 2,16" fill="#fff"/>`);
    case 'arc':     return s(`<path d="M4 18A10 10 0 0 1 20 8" fill="none" stroke-width="4"/>`);
    case 'flake':   return s(`<polygon points="12,2 22,12 12,22 2,12" fill="none" stroke-width="2"/><polygon points="12,8 16,12 12,16 8,12" fill="#fff"/>`);
    case 'star':    return s(`<polygon points="12,1 15,9 23,12 15,15 12,23 9,15 1,12 9,9"/>`);
    case 'fist':    return s(`<rect x="4" y="6" width="16" height="13" rx="3"/><rect x="8" y="3" width="4" height="4" fill="#fff"/>`);
    case 'spiral':  return s(`<path d="M12 12m-2 0a2 2 0 1 1 4 0a4 4 0 1 1 -8 0a6 6 0 1 1 12 0a8 8 0 1 1 -16 0" fill="none" stroke-width="2"/>`);
    case 'flower':  return s(`<circle cx="12" cy="5" r="4"/><circle cx="19" cy="11" r="4"/><circle cx="16" cy="19" r="4"/><circle cx="8" cy="19" r="4"/><circle cx="5" cy="11" r="4"/><circle cx="12" cy="12" r="3" fill="#FFE14D"/>`);
    case 'snow':    return s(`<circle cx="12" cy="13" r="8"/><circle cx="9" cy="10" r="2.5" fill="#fff"/>`);
    case 'drum':    return s(`<ellipse cx="12" cy="8" rx="9" ry="3.5"/><rect x="3" y="8" width="18" height="9"/><ellipse cx="12" cy="17" rx="9" ry="3.5"/>`);
    case 'stone':   return s(`<polygon points="12,3 20,8 19,18 9,21 4,13"/>`);
    default:        return s(`<polygon points="12,2 21,9 17,21 7,21 3,9"/>`);
  }
}

export function disposeHud() {
  _root?.remove(); _root = null;
  _zones = {}; _keys = {}; _canvas = null; _ctx = null;
}
