// La pub HORIZONS de la séance du planétarium (cinematics/seance.js), validée sur planche le 30/12/2026
// (https://claude.ai/artifact/WQzqicamxrwatfyABgf3c4) : une vraie publicité télé, façon affiche peinte des années 70
// (grands paysages, contre-jour, jungle dense). Le monde vendu est plein d'eau, celui qu'on quitte est de poussière :
// jamais d'eau ni de pluie dans la ville. Canvas de 860 × 400 à l'échelle k ; tout dépend du temps du plan (lt), on
// peut aller à n'importe quel instant. Décors fixes et plantes sont peints une seule fois (~0,3 s en tout, warm()
// pendant le chargement), puis réutilisés. L'effet vidéo est dans le shader de l'écran, pas ici.
// L'ancienne pub (seanceAd.js) ne sert plus qu'aux affiches du rail Espace (minigames/rail/affiches.js).
const AW = 860, AH = 400;
const SANS = '"Avenir Next", Futura, "Helvetica Neue", Arial, sans-serif';
const SERIF = 'Didot, "Bodoni 72", Baskerville, Georgia, serif';
const PINK = '#FF4FB8', CYAN = '#3FE6FF', GOLD = '#FFC857', CREAM = '#F3EBDD', INK = '#241238';
const TAU = Math.PI * 2;

const clamp = u => Math.min(1, Math.max(0, u));
const ease = u => 1 - Math.pow(1 - clamp(u), 3);
const smooth = u => { u = clamp(u); return u * u * (3 - 2 * u); };
const mix = (a, b, k) => a + (b - a) * k;
const hash = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const rgb = h => (h[0] === '#' ? [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) : h.match(/[\d.]+/g).slice(0, 3).map(Number));
const mixc = (a, b, k) => { a = rgb(a); b = rgb(b); k = clamp(k); return `rgb(${a.map((v, i) => Math.round(mix(v, b[i], k))).join(',')})`; };
const rgba = (c, a) => `rgba(${rgb(c).join(',')},${a})`;

// ── BRUIT (nuages, globe) ──
const PERM = new Float32Array(4096).map((_, i) => hash(i + 0.5));
const lat = (x, y, z) => PERM[((x * 374761 + y * 668265 + z * 214013) ^ (x * 1911 + z * 77)) & 4095];
function noise(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let u = x - X, v = y - Y, w = z - Z;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const f = Z0 => { const a = lat(X, Y, Z0), b = lat(X + 1, Y, Z0), c = lat(X, Y + 1, Z0), d = lat(X + 1, Y + 1, Z0); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
  const p = f(Z); return p + (f(Z + 1) - p) * w;
}
const fbm = (x, y, z, o = 5) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * noise(x, y, z); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 1.3; a *= 0.5; } return s; };

// T : SEANCE.ad et SEANCE.pub (dialogues/space.js) réunis.
export function makeSeancePub(T, k = 2) {
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
  const canvas = mk(AW * k, AH * k), main = canvas.getContext('2d');
  let g = main;

  // ── OUTILS ──
  const cache = {};
  const paint = (w, h, s, draw) => { const c = mk(w * s, h * s), prev = g; g = c.getContext('2d'); g.scale(s, s); draw(); g = prev; return c; };
  const layer = (name, draw, w = AW, h = AH, s = k) => { cache[name] ??= paint(w, h, s, draw); g.drawImage(cache[name], 0, 0, w, h); };
  // Un sujet peint une fois (plante, maison) ; ox, oy = son point d'appui dans l'image.
  const sprite = (name, w, h, ox, oy, draw, s = k) => (cache[name] ??= Object.assign(paint(w, h, s, () => { g.translate(ox, oy); draw(); }), { w, h, ox, oy }));
  const put = (sp, x, y, s = 1, rot = 0, sy = s) => { g.save(); g.translate(x, y); if (rot) g.rotate(rot); g.scale(s, sy); g.drawImage(sp, -sp.ox, -sp.oy, sp.w, sp.h); g.restore(); };
  const pixels = (name, w, h, fn) => { if (!cache[name]) { const c = mk(w, h), x = c.getContext('2d'), im = x.createImageData(w, h), d = im.data; for (let j = 0, i = 0; j < h; j++) for (let q = 0; q < w; q++, i += 4) { const p = fn(q / w, j / h); d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = p[3]; } x.putImageData(im, 0, 0); cache[name] = c; } return cache[name]; };
  const at = (x, y, s, fn, sy = s) => { g.save(); g.translate(x, y); g.scale(s, sy); fn(); g.restore(); };
  const grad = (x0, y0, x1, y1, st) => { const s = g.createLinearGradient(x0, y0, x1, y1); st.forEach(([o, c]) => s.addColorStop(o, c)); return s; };
  const radial = (x, y, r, st, r0 = 0) => { const s = g.createRadialGradient(x, y, r0, x, y, r); st.forEach(([o, c]) => s.addColorStop(o, c)); return s; };
  const fill = (c, fn) => { g.fillStyle = c; g.beginPath(); fn(); g.fill(); };
  const rect = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const poly = (c, ...p) => fill(c, () => p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))));
  const ball = (x, y, r, c) => fill(c, () => g.arc(x, y, r, 0, TAU));
  const oval = (x, y, a, b, c, rot = 0) => fill(c, () => g.ellipse(x, y, a, b, rot, 0, TAU));
  const line = (c, w, fn, cap = 'round') => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = cap; g.lineJoin = 'round'; g.beginPath(); fn(); g.stroke(); };
  const limb = (c, w, ...p) => line(c, w, () => p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))));
  const screen = fn => { g.save(); g.globalCompositeOperation = 'screen'; fn(); g.restore(); };
  // Tache douce (brume, fumée, halo) : une image par couleur.
  const soft = (x, y, r, c, a = 1, ry = r) => {
    if (a <= 0.003) return;
    const id = 'soft' + c; cache[id] ??= paint(64, 64, 2, () => { g.fillStyle = radial(32, 32, 32, [[0, rgba(c, 1)], [0.35, rgba(c, 0.62)], [0.7, rgba(c, 0.16)], [1, rgba(c, 0)]]); g.fillRect(0, 0, 64, 64); });
    const o = g.globalAlpha; g.globalAlpha = o * Math.min(1, a); g.drawImage(cache[id], x - r, y - ry, r * 2, ry * 2); g.globalAlpha = o;
  };
  function txt(s, x, y, { font, color = '#fff', align = 'left', spacing = 0, alpha = 1, glow = 0, glowColor = color }) {
    if (alpha <= 0) return;
    g.save(); g.font = font; g.fillStyle = color; g.globalAlpha *= alpha; g.textAlign = align;
    if ('letterSpacing' in g) g.letterSpacing = spacing + 'px';
    if (glow) { g.shadowColor = glowColor; g.shadowBlur = glow * k; }
    g.fillText(s, x, y); g.restore();
  }
  function logo(x, y, s, alpha = 1) {
    if (alpha <= 0) return;
    g.save(); g.globalAlpha *= alpha;
    fill(grad(0, y - 16 * s, 0, y, [[0, GOLD], [1, PINK]]), () => g.arc(x, y, 15 * s, Math.PI, 0));
    [[0, 22], [6, 17], [11, 11]].forEach(([d, w]) => rect(x - w * s, y + d * s, w * 2 * s, 2.2 * s, d ? CYAN : '#fff'));
    g.restore();
  }
  function brand(x, y, size, alpha = 1, glowColor = '#1A2A4E') {
    logo(x, y - size * 1.36, size / 26, alpha);
    txt(T.brand, x + size * 0.22, y, { font: `400 ${size}px ${SANS}`, align: 'center', spacing: size * 0.45, alpha, glow: 10, glowColor });
  }
  const stars = (h, a, seed = 0, n = 170) => { const o = g.globalAlpha; for (let i = 0; i < n; i++) { const y = hash(i + seed + 300) * AH; if (y < h) { g.globalAlpha = o * a * (0.2 + 0.8 * hash(i + seed + 600)); const s = hash(i + 9) > 0.93 ? 1.5 : 0.8; rect(hash(i + seed) * AW, y, s, s, '#fff'); } } g.globalAlpha = o; };

  // Banc de nuages peint au bruit : c = ombre, l = lumière ; a (0-1) = couverture.
  const cloudBank = (name, seed, c, l, { cover = 0.5, fx = 5, fy = 9, soft: sf = 0.16, w = 600, h = 200 } = {}) => {
    c = rgb(c); l = rgb(l);
    return pixels(name, w, h, (u, v) => {
      const n = fbm(u * fx + seed, v * fy, seed * 0.37, 6), up = fbm(u * fx + seed + 0.09, v * fy - 0.22, seed * 0.37, 4);
      const edge = Math.min(1, v * 4, (1 - v) * 4, u * 6, (1 - u) * 6), d = clamp((n * edge - (1 - cover) * 0.62) / sf), li = clamp(0.5 + (n - up) * 4.6);
      return [mix(c[0], l[0], li), mix(c[1], l[1], li), mix(c[2], l[2], li), 255 * smooth(d)];
    });
  };
  // Limbe d'une planète vue de haut : relief au bruit, atmosphère, soleil rasant.
  const world = (name, R, cx, top, pal, seed) => pixels(name, 1100, 420, (u, v) => {
    const x = (u * AW - cx) / R, y = (v * 328 + top) / R - 1, r2 = x * x + y * y, r = Math.sqrt(r2);
    if (r2 >= 1) { const a = Math.exp(-(r - 1) * R / 9) * 0.95 + Math.exp(-(r - 1) * R / 34) * 0.3; const li = clamp(0.35 + (x * 0.75 - y * 0.3) * 0.9); return [...pal.air, 255 * clamp(a * li)]; }
    const z = Math.sqrt(1 - r2), n = fbm(x * 4.2 + seed, y * 4.2, z * 4.2, 6), dry = fbm(x * 9 + seed + 9, y * 9, z * 9, 4);
    let c, sea = 0;
    if (pal.sea && n < 0.5) { sea = 1; c = mix3(pal.deep, pal.sea, smooth((n - 0.36) / 0.14)); } else c = mix3(pal.low, pal.high, clamp((n - 0.46) * 4 + (dry - 0.5) * 1.6));
    const cl = clamp((fbm(x * 5 + seed + 30, y * 9 + n, z * 5, 6) - pal.cloud) * 7), li = Math.pow(clamp(0.1 + x * 0.42 - y * 0.42 + z * 0.3), 1.15);
    c = mix3(c, pal.cl, cl * pal.ca);
    const fr = Math.pow(1 - z, 2.4), gl = sea * (1 - cl) * Math.exp(-((x - 0.34) ** 2 * 30 + (y + 0.86) ** 2 * 60)) * 0.9;
    return [0, 1, 2].map(i => clamp((c[i] / 255) * (0.12 + 1.15 * li) + gl * [1, 0.86, 0.66][i] + fr * (pal.air[i] / 255) * (0.25 + li)) * 255).concat(255);
  });
  const mix3 = (a, b, u) => [mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u)];

  // ── VÉGÉTATION ──
  // Masse de feuillage : des centaines de coups de pinceau, sombres dessous, dorés vers la lumière.
  function leaves(x, y, rx, ry, n, pal, seed, { size = 3, L = [0.62, -0.78], hang = 0 } = {}) {
    for (let i = 0; i < n; i++) {
      const u = i / n, a = hash(seed + i) * TAU, d = Math.sqrt(hash(seed + i + 0.31)) * (1 - u * 0.12);
      const dx = Math.cos(a) * d, dy = Math.sin(a) * d, li = clamp(0.42 + (dx * L[0] + dy * L[1]) * 0.5 + (hash(seed + i + 0.7) - 0.5) * 0.5 + (u - 0.5) * 0.35);
      const c = li < 0.5 ? mixc(pal[0], pal[1], li * 2) : mixc(pal[1], pal[2], (li - 0.5) * 2), s = size * (0.6 + 0.8 * hash(seed + i + 0.13));
      const rot = Math.atan2(dy + 0.35 + hang, dx) + (hash(seed + i + 0.5) - 0.5) * 1.5;
      oval(x + dx * rx, y + dy * ry, s, s * 0.36, c, rot);
    }
  }
  // Palme : nervure qui retombe, folioles fines des deux côtés.
  function frond(x, y, len, ang, droop, c1, c2, w = 1) {
    const P = t => [x + Math.cos(ang) * len * t, y + Math.sin(ang) * len * t + droop * len * t * t];
    const N = Math.max(12, Math.round(len / 3.3));
    for (const side of [1, -1]) {
      g.strokeStyle = side > 0 ? c1 : c2; g.lineWidth = w; g.lineCap = 'round'; g.beginPath();
      for (let i = 1; i <= N; i++) {
        const t = i / N, [a, b] = P(t), [a0, b0] = P(t - 0.03), dir = Math.atan2(b - b0, a - a0), l = len * 0.27 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.88)), 0.7);
        const q = dir + side * (0.95 - t * 0.45); g.moveTo(a, b); g.quadraticCurveTo(a + Math.cos(q) * l * 0.6, b + Math.sin(q) * l * 0.6, a + Math.cos(q) * l * 0.95, b + Math.sin(q) * l * 0.95 + l * 0.28);
      }
      g.stroke();
    }
    line(c2, w * 1.5, () => { g.moveTo(x, y); for (let i = 1; i <= 8; i++) g.lineTo(...P(i / 8)); });
  }
  function palm(h, lean, len, pal, seed, n = 13) {
    const tx = lean, ty = -h;
    fill(grad(-4, 0, 5, 0, [[0, pal[0]], [1, mixc(pal[3] ?? '#8A6A4A', pal[2], 0.25)]]), () => { g.moveTo(-3.4, 0); g.quadraticCurveTo(lean * 0.15 - 2, -h * 0.6, tx - 1.5, ty); g.lineTo(tx + 1.5, ty); g.quadraticCurveTo(lean * 0.15 + 2.6, -h * 0.6, 3.6, 0); });
    for (let i = 0; i < n; i++) { const u = i / (n - 1), a = -Math.PI * (0.02 + 0.96 * u) + (hash(seed + i) - 0.5) * 0.25, lit = clamp(0.5 + Math.cos(a) * 0.5); frond(tx, ty, len * (0.82 + 0.3 * hash(seed + i + 0.4)), a, 0.42 + 0.3 * hash(seed + i + 0.8), mixc(pal[1], pal[2], lit), mixc(pal[0], pal[1], 0.35 + lit * 0.5), Math.max(0.7, len / 46)); }
  }
  // Grand arbre-parasol, l'espèce du pays : tronc en éventail, canopée plate, lianes.
  function parasol(h, w, pal, seed) {
    for (let i = 0; i < 9; i++) { const u = i / 8 - 0.5; line(i > 4 ? mixc(pal[0], '#B08A60', 0.5) : pal[0], 3.4 - Math.abs(u) * 3, () => { g.moveTo((hash(seed + i) - 0.5) * 4, 0); g.bezierCurveTo(0, -h * 0.45, u * w * 0.3, -h * 0.66, u * w * 0.86, -h * 0.92); }); }
    for (let i = 0; i < 16; i++) { const x = (hash(seed + i + 40) - 0.5) * w * 0.9, l = h * (0.1 + 0.32 * hash(seed + i + 50)); line(mixc(pal[0], pal[1], 0.6), 0.6, () => { g.moveTo(x, -h * 0.93); g.quadraticCurveTo(x + 2, -h * 0.93 + l * 0.6, x + 1, -h * 0.93 + l); }); }
    for (let j = 0; j < 7; j++) { const u = j / 6 - 0.5; leaves(u * w * 0.8, -h * (0.95 + 0.09 * Math.cos(u * 3)) + (hash(seed + j) - 0.5) * 6, w * 0.2, h * 0.075, 130, pal, seed + j * 131, { size: 2.4 }); }
  }
  // Grande feuille découpée du premier plan.
  function blade(len, wid, c1, c2, rib) {
    for (const s of [1, -1]) fill(s > 0 ? c1 : c2, () => { g.moveTo(0, 0); g.bezierCurveTo(len * 0.2, s * wid * 1.25, len * 0.72, s * wid, len, 0); g.quadraticCurveTo(len * 0.5, -wid * 0.12, 0, 0); });
    for (let i = 1; i < 12; i++) { const t = i / 12; line(rib, 0.7, () => { g.moveTo(len * t, -wid * 0.1 * Math.sin(t * 3)); g.quadraticCurveTo(len * (t + 0.09), wid * 0.4, len * (t + 0.13), wid * 0.82 * Math.sin(Math.PI * Math.min(1, t + 0.12))); g.moveTo(len * t, 0); g.quadraticCurveTo(len * (t + 0.09), -wid * 0.4, len * (t + 0.13), -wid * 0.82 * Math.sin(Math.PI * Math.min(1, t + 0.12))); }); }
    line(rib, 1.6, () => { g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, -wid * 0.12, len, 0); });
  }
  // Crosse de fougère géante, encore enroulée : ici tout pousse en spirale.
  function crosier(h, r, c, lit) {
    for (const [col, w, o] of [[c, 1, 0], [lit, 0.42, 0.9]]) {
      let px = 0, py = 0; const pts = [];
      for (let i = 0; i <= 20; i++) { const t = i / 20; pts.push([Math.sin(t * 1.3) * h * 0.1, -h * t, 5 - t * 1.4]); }
      const cx = pts[20][0] + r, cy = -h;
      for (let i = 1; i <= 56; i++) { const t = i / 56, a = Math.PI + t * TAU * 2.05, q = r * Math.pow(1 - t, 0.8); pts.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q, 3.6 * (1 - t * 0.75)]); }
      pts.forEach(([x, y, e], i) => { if (i) { limb(col, e * w, [px + o, py - o], [x + o, y - o]); if (!o && i > 5 && i % 2) limb(col, 0.9, [x, y], [x + (x - cx) * 0.16 - (i < 21 ? 5 : 0), y + (y - cy) * 0.16 * (i < 21 ? 0 : 1) - 1]); } px = x; py = y; });
    }
  }
  // Piton rocheux couvert de végétation ; f = cascade [x, départ] en fraction.
  function karst(x, base, w, h, seed, rock, pal, dens = 1) {
    const L = [], R = [], N = 18;
    for (let i = 0; i <= N; i++) { const t = i / N, q = w * 0.5 * (0.5 + 0.5 * Math.pow(1 - t, 0.55) + 0.1 * Math.sin(t * 7 + seed)); L.push([x - q * (0.9 + 0.22 * hash(seed + i)), base - h * t]); R.push([x + q * (0.9 + 0.22 * hash(seed + i + 40)), base - h * t]); }
    const path = () => { g.moveTo(...L[0]); L.forEach(p => g.lineTo(...p)); g.quadraticCurveTo(x, base - h * 1.09, ...R[N]); [...R].reverse().forEach(p => g.lineTo(...p)); };
    fill(grad(x - w / 2, 0, x + w / 2, 0, [[0, rock[0]], [0.52, rock[1]], [0.86, rock[2]], [1, rock[1]]]), path);
    g.save(); g.beginPath(); path(); g.clip();
    for (let i = 0; i < w * 0.9; i++) { const a = x + (hash(seed + i * 1.7) - 0.5) * w * 1.1, b = base - h * hash(seed + i * 2.3), l = h * (0.06 + 0.2 * hash(seed + i)); line(hash(seed + i * 3.1) > 0.5 ? rgba(rock[0], 0.5) : rgba(rock[2], 0.42), 0.5 + hash(i) * 1.1, () => { g.moveTo(a, b); g.lineTo(a + (hash(i + 5) - 0.5) * 3, b + l); }); }
    rect(x - w, base - h * 0.32, w * 2, h * 0.34, grad(0, base - h * 0.32, 0, base, [[0, rgba(rock[3], 0)], [1, rgba(rock[3], 0.85)]]));
    g.restore();
    leaves(x, base - h * 1.0, w * 0.42, h * 0.075 + 4, 190 * dens, pal, seed + 3, { size: Math.max(1.4, w * 0.035) });
    for (let i = 0; i < 6 * dens; i++) { const t = 0.2 + 0.7 * hash(seed + i * 5), s = hash(seed + i) > 0.5 ? 1 : -1; leaves(x + s * w * 0.4 * (1.1 - t * 0.4), base - h * t, w * 0.15, h * 0.05 + 2, 60, pal, seed + i * 77, { size: Math.max(1.2, w * 0.03), hang: 0.8 }); }
  }
  function fall(x, y0, y1, w, t, a = 1, mist = '#EAFBFF') {
    g.save(); g.globalAlpha *= a;
    fill(grad(0, y0, 0, y1, [[0, 'rgba(240,253,255,.95)'], [0.6, 'rgba(206,240,246,.8)'], [1, 'rgba(236,252,255,.35)']]), () => { g.moveTo(x - w * 0.4, y0); g.quadraticCurveTo(x - w * 0.55, mix(y0, y1, 0.4), x - w * 0.75, y1); g.lineTo(x + w * 0.75, y1); g.quadraticCurveTo(x + w * 0.55, mix(y0, y1, 0.4), x + w * 0.4, y0); });
    for (let i = 0; i < 5 + w * 1.6; i++) { const u = (hash(i + x) + t * (0.5 + 0.3 * hash(i + 3))) % 1, q = (hash(i + x + 9) - 0.5) * w * (0.8 + u * 0.6), l = (y1 - y0) * 0.16; limb(i % 3 ? 'rgba(255,255,255,.75)' : 'rgba(110,180,200,.45)', 0.5 + w * 0.03, [x + q, mix(y0, y1 - l, u)], [x + q * 1.05, mix(y0, y1 - l, u) + l]); }
    g.restore();
    for (let i = 0; i < 4; i++) soft(x + Math.sin(t * 0.6 + i * 2) * w * 0.8, y1 - 2 - i * 2, w * (1.5 + i * 0.5), mist, 0.32 * a, w * (0.8 + i * 0.25));
  }
  const LEAF = ['#0E3B34', '#2F8558', '#C6DE74', '#6A5038'], FAR = ['#3E8E8A', '#74BE9F', '#C9E6B0'], ROSE = ['#5E1E48', '#C2517E', '#FFC3A8', '#5A3A40'], TEAL = ['#0C3A44', '#1F8C84', '#9BE8C0', '#4A4A40'];
  const plant = {
    palmA: () => sprite('palmA', 190, 210, 90, 200, () => palm(128, 16, 66, LEAF, 3)),
    palmB: () => sprite('palmB', 190, 210, 100, 200, () => palm(106, -20, 62, TEAL, 17)),
    para: () => sprite('para', 230, 190, 115, 182, () => parasol(148, 190, LEAF, 5)),
    paraR: () => sprite('paraR', 210, 170, 105, 162, () => parasol(126, 168, ROSE, 25)),
    bush: () => sprite('bush', 150, 90, 75, 80, () => { leaves(0, -26, 62, 30, 520, LEAF, 60, { size: 4 }); leaves(-24, -34, 26, 18, 160, TEAL, 90, { size: 4 }); for (let i = 0; i < 40; i++) ball((hash(i + 5) - 0.5) * 100, -30 + (hash(i + 80) - 0.6) * 34, 1.1 + hash(i) * 1.3, ['#FF7FA0', '#FFE2A0', '#FFFFFF'][i % 3]); }),
    fern: () => sprite('fern', 170, 120, 85, 110, () => { for (let i = 0; i < 11; i++) { const a = -Math.PI * (0.08 + 0.84 * i / 10), l = clamp(0.5 + Math.cos(a) * 0.5); frond(0, 0, 74 + hash(i) * 14, a, 0.55, mixc(LEAF[1], LEAF[2], l), mixc(LEAF[0], LEAF[1], 0.4 + l * 0.5), 1.1); } }),
    cros: () => sprite('cros', 90, 170, 30, 164, () => crosier(116, 25, '#1D5A44', '#C6DE74')),
    leafD: () => sprite('leafD', 260, 130, 6, 65, () => blade(244, 52, '#0A3A34', '#062822', 'rgba(150,215,140,.35)')),
    leafL: () => sprite('leafL', 260, 130, 6, 65, () => blade(244, 46, '#5FA95A', '#1E6A4A', 'rgba(232,246,170,.6)')),
  };
  // Oiseaux au loin.
  const birds = (t, x, y, n, c, s = 1) => { for (let i = 0; i < n; i++) { const a = x + t * 9 + hash(i) * 70 * s, b = y + hash(i + 4) * 30 * s + Math.sin(t + i) * 2, f = Math.sin(t * 7 + i * 1.7) * 2.6 * s; line(c, 0.9 * s, () => { g.moveTo(a - 5 * s, b - f); g.quadraticCurveTo(a - 2 * s, b - 1.5 * s, a, b); g.quadraticCurveTo(a + 2 * s, b - 1.5 * s, a + 5 * s, b - f); }); } };
  // Grande planète annelée, pâle dans le ciel de jour.
  const ringed = (x, y, r, a) => { const sp = sprite('ringed', 420, 260, 210, 130, () => {
    const ring = (s, e) => { for (let i = 0; i < 9; i++) { g.strokeStyle = `rgba(255,240,220,${[0.5, 0.75, 0.3, 0.8, 0.65, 0.15, 0.55, 0.4, 0.2][i]})`; g.lineWidth = 3; g.beginPath(); g.ellipse(0, 0, 132 + i * 7, 30 + i * 1.7, -0.32, s, e); g.stroke(); } };
    ring(Math.PI, TAU); g.save(); g.beginPath(); g.arc(0, 0, 100, 0, TAU); g.clip();
    rect(-100, -100, 200, 200, grad(-90, 40, 100, -60, [[0, '#7FB3C8'], [0.5, '#D9C3C0'], [1, '#FFEBCB']]));
    g.rotate(-0.32); for (let i = 0; i < 26; i++) rect(-110, -100 + i * 8, 220, 3 + hash(i) * 7, i % 3 ? `rgba(196,128,120,${0.08 + 0.22 * hash(i + 3)})` : `rgba(255,250,235,${0.3 * hash(i + 8)})`);
    rect(-130, -130, 260, 260, radial(50, -30, 190, [[0.3, 'rgba(90,150,180,0)'], [1, 'rgba(90,158,186,.95)']])); g.restore(); ring(0, Math.PI); });
    g.save(); g.globalAlpha *= a; put(sp, x, y, r / 100); g.restore(); };
  // ── ARCHITECTURE : dalles en porte-à-faux, grandes baies, jardins qui débordent ──
  // light = true : seulement les baies éclairées (posées par-dessus, la nuit).
  function villa(w, lv, seed, light = false) {
    const fh = 17;
    for (let i = 0; i < lv; i++) {
      const y = -i * fh - 6, fw = w * [1.02, 0.86, 0.5][i], ox = w * [0, 0.17, -0.12][i] * (hash(seed) > 0.5 ? 1 : -1), x0 = ox - fw / 2 + 5, gw = fw - 10;
      const wood = hash(seed + i + 9) > 0.5 ? x0 : x0 + gw * 0.74;
      if (light) { rect(x0, y - fh + 4, gw, fh - 4, grad(0, y - fh, 0, y, [[0, '#FFC477'], [1, '#FFE9B4']])); for (let j = 0; j < gw / 9; j++) rect(x0 + j * 9 + 7.4, y - fh + 4, 0.9, fh - 4, 'rgba(60,24,40,.8)'); rect(wood, y - fh + 4, gw * 0.26, fh - 4, 'rgba(30,14,40,.92)'); continue; }
      rect(x0, y - fh + 4, gw, fh - 4, grad(x0, y - fh, x0 + gw, y, [[0, '#2A5868'], [0.45, '#6FB0B8'], [0.62, '#D8ECDC'], [0.7, '#5A9AA6'], [1, '#234A5C']]));
      for (let j = 0; j < gw / 9; j++) rect(x0 + j * 9 + 7.4, y - fh + 4, 0.9, fh - 4, 'rgba(250,244,232,.85)');
      rect(wood, y - fh + 4, gw * 0.26, fh - 4, '#8A5A38'); for (let j = 0; j < gw * 0.26; j += 2.2) rect(wood + j, y - fh + 4, 0.8, fh - 4, 'rgba(52,28,18,.5)');
      rect(x0 - 5, y - fh + 4, gw + 14, 3.2, 'rgba(12,38,48,.45)');                          // ombre sous la dalle
      const sx = ox - fw / 2 - 6, sw = fw + 16 + (i % 2) * 10;
      poly('#C8BCAA', [sx, y - fh + 1.6], [sx + sw, y - fh + 1.6], [sx + sw - 2, y - fh + 5], [sx + 3, y - fh + 5]); rect(sx, y - fh - 1.4, sw, 3.6, grad(sx, 0, sx + sw, 0, [[0, '#D9CFBE'], [0.7, '#FFF8E8'], [1, '#FFFDF4']]));
      for (let j = 0; j < 3; j++) leaves(sx + sw * (0.12 + 0.36 * j + 0.1 * hash(seed + j + i)), y - fh + 1, 8, 4.4, 42, LEAF, seed + i * 31 + j, { size: 1.8, hang: 1 });
    }
    if (!light) { rect(-w * 0.62, -6, w * 1.26, 5, grad(-w * 0.6, 0, w * 0.6, 0, [[0, '#CFC4B2'], [1, '#FFF9EC']])); rect(-w * 0.62, -1, w * 1.26, 7, '#8E8272'); rect(-w * 0.58, -7, w * 0.6, 2.2, '#7FE3E4'); fall(-w * 0.6, -5, 16, 3.4, 1, 0.7); }
  }

  // ── SILHOUETTES : proportions réelles, à contre-jour, un liseré de lumière ──
  // draw(c) reçoit une fonction couleur ; on dessine deux fois, le liseré d'abord.
  const figure = (x, y, s, rim, draw, dx = 1, dy = -0.7) => at(x, y, Math.abs(s), () => { g.save(); g.translate(dx, dy); draw(() => rim); g.restore(); draw(c => c); }, Math.abs(s));
  const head = (c, x, y, skin, hair, dir = 1, bun) => { fill(c(skin), () => { g.moveTo(x - 4.6 * dir, y - 3); g.bezierCurveTo(x - 4 * dir, y - 9, x + 5 * dir, y - 9, x + 5 * dir, y - 2.4); g.lineTo(x + 6.5 * dir, y + 0.6); g.lineTo(x + 5.1 * dir, y + 1.5); g.lineTo(x + 4.6 * dir, y + 5.4); g.lineTo(x + 0.6 * dir, y + 6.4); g.lineTo(x - 1.6 * dir, y + 10); g.lineTo(x - 5 * dir, y + 9); }); fill(c(hair), () => { g.moveTo(x + 5.2 * dir, y - 3.6); g.bezierCurveTo(x + 5 * dir, y - 11, x - 7.6 * dir, y - 11, x - 7 * dir, y - 1); g.lineTo(x - 5.6 * dir, y + 4.6); g.lineTo(x - 1.4 * dir, y + 1); g.quadraticCurveTo(x - 0.4 * dir, y - 5, x + 5.2 * dir, y - 3.6); }); if (bun) ball(x - 8 * dir, y - 4, 3.6, c(hair)); };
  // Assis de profil. dir = 1 : regarde à droite. hand = où va la main.
  function sitter(c, dir, col, hand, { bun, dress } = {}) {
    const X = v => v * dir;
    limb(c(col.leg), 8, [X(0), -2], [X(25), -4]); limb(c(col.leg), 6, [X(25), -4], [X(27), 25]); limb(c(col.shoe), 4.4, [X(26), 27], [X(34), 28]);
    if (dress) fill(c(col.top), () => { g.moveTo(X(-8), 4); g.lineTo(X(-6), -8); g.lineTo(X(26), -9); g.quadraticCurveTo(X(34), 4, X(31), 18); g.lineTo(X(18), 14); g.lineTo(X(6), 3); });
    fill(c(col.top), () => { g.moveTo(X(-8), 3); g.bezierCurveTo(X(-11), -16, X(-10), -34, X(-3), -41); g.quadraticCurveTo(X(4), -43, X(8), -36); g.bezierCurveTo(X(12), -22, X(9), -8, X(10), 3); });
    head(c, X(2.5), -52, col.skin, col.hair, dir, bun);
    const [hx, hy] = hand, el = [X(mix(4, hx, 0.42)), mix(-34, hy, 0.5) + 9];
    limb(c(col.top2), 5.6, [X(2), -35], el); limb(c(col.skin), 3.7, el, [X(hx), hy]); ball(X(hx), hy, 2.3, c(col.skin));
  }
  const chair = (x, y, dir) => { const c = '#5A3420', X = v => x + v * dir; limb(c, 2, [X(-11), y - 34], [X(-10), y + 28]); limb(c, 2, [X(14), y + 4], [X(15), y + 28]); limb('#7A4A2C', 3, [X(-12), y + 4], [X(16), y + 4]); for (let i = 0; i < 4; i++) limb(c, 1.3, [X(-12), y - 30 + i * 8], [X(-9), y - 30 + i * 8]); };

  // ── PLAN 1 : LA TERRASSE ──────────────────────────────────────────────────
  function terrasse(lt) {
    const z = 1.015 + lt * 0.011, sway = Math.sin(lt * 0.9), par = f => (lt - 4) * f;
    g.save(); g.translate(500, 230); g.scale(z, z); g.translate(-500, -230);
    layer('t-ciel', () => { rect(0, 0, AW, AH, grad(0, 0, 0, 250, [[0, '#1F7FA6'], [0.45, '#6CC0C6'], [0.8, '#F4DDB0'], [1, '#FFD9A0']])); rect(0, 0, AW, AH, radial(566, 70, 330, [[0, 'rgba(255,250,224,.95)'], [0.1, 'rgba(255,240,196,.6)'], [0.45, 'rgba(255,220,160,.2)'], [1, 'rgba(255,220,160,0)']])); });
    ringed(246, 88, 74, 0.72);
    g.drawImage(cloudBank('nua', 3, '#8FC4CC', '#FFF6E2', { cover: 0.62, fx: 4.5, fy: 3.4 }), -60 + par(3), 96, 620, 130); g.drawImage(cloudBank('nub', 11, '#C9C9BE', '#FFF3D6', { cover: 0.58, fx: 5, fy: 3 }), 430 + par(2), 104, 520, 116);
    ball(566, 70, 15, '#FFFBEA'); ball(612, 92, 6.5, '#FFF3D2');
    birds(lt, 330, 128, 7, 'rgba(40,80,90,.7)', 0.7);
    g.save(); g.translate(par(-0.7), 0);
    layer('t-pitons', () => {
      const r1 = ['#7DB6BE', '#A2CCC6', '#E6E0C2', '#D9E2CE'], r2 = ['#3F7F86', '#79A596', '#E8CFA0', '#B9DCCB'];
      [[70, 214, 40, 96, 1], [128, 214, 52, 132, 2], [352, 214, 44, 92, 3], [470, 214, 38, 74, 4], [690, 214, 60, 128, 5], [752, 214, 46, 96, 6], [836, 214, 62, 142, 7]].forEach(a => karst(...a, r1, ['#6FA9A0', '#9CCBA8', '#E2EBB8']));
      rect(0, 196, AW, 40, grad(0, 196, 0, 226, [[0, 'rgba(250,232,196,0)'], [1, 'rgba(250,236,206,.8)']]));
      [[196, 244, 78, 158, 21], [418, 238, 50, 98, 22], [776, 250, 104, 196, 24]].forEach(a => karst(...a, r2, FAR, 1.6));
    });
    fall(204, 98, 226, 7, lt); fall(212, 130, 226, 3, lt + 4); fall(766, 66, 232, 10, lt + 2); fall(790, 104, 232, 4, lt + 7); fall(128, 96, 206, 3, lt + 1, 0.7); fall(690, 100, 208, 4, lt + 3, 0.7); fall(420, 154, 222, 3, lt + 5, 0.9);
    layer('t-lagon', () => {
      rect(0, 218, AW, 100, grad(0, 218, 0, 300, [[0, '#BFEBDD'], [0.3, '#54C6C4'], [1, '#12808E']]));
      for (let i = 0; i < 150; i++) { const y = 222 + Math.pow(hash(i), 1.5) * 76; rect(hash(i + 7) * AW, y, 10 + hash(i + 3) * 44, 0.5 + (y - 220) * 0.012, i % 3 ? 'rgba(10,96,112,.22)' : 'rgba(255,246,214,.4)'); }
      for (let i = 0; i < 80; i++) { const y = 220 + i; rect(566 - 14 - hash(i) * i * 0.5, y, 20 + hash(i + 5) * i * 0.9, 0.8, `rgba(255,244,206,${0.55 * hash(i + 8)})`); }
      soft(200, 228, 60, '#F2FFFA', 0.7, 16); soft(772, 234, 76, '#F2FFFA', 0.75, 18);
    });
    for (let i = 0; i < 26; i++) { const x = 520 + hash(i + 2) * 100, y = 224 + hash(i + 6) * 64; g.globalAlpha = 0.5 + 0.5 * Math.sin(lt * 4 + i * 2.3); rect(x, y, 7 + hash(i) * 12, 1, '#FFFBE4'); } g.globalAlpha = 1;
    g.restore();
    g.save(); g.translate(par(-1.6), 0);
    layer('t-jungle', () => {
      for (let i = 0; i < 9; i++) leaves(-10 + i * 34, 272 - Math.sin(i * 1.3) * 7 - (i < 4 ? 16 : 0), 30, 24, 170, i % 3 === 1 ? TEAL : LEAF, 300 + i * 40, { size: 3.4 });
      for (let i = 0; i < 6; i++) leaves(690 + i * 34, 268 - i * 3, 30, 24, 170, i % 2 ? TEAL : LEAF, 700 + i * 40, { size: 3.4 });
    });
    put(plant.para(), 66, 276, 0.92, sway * 0.006); put(plant.palmA(), 196, 282, 0.74, sway * 0.014); put(plant.paraR(), 262, 284, 0.5, sway * 0.008); put(plant.palmB(), 700, 280, 0.72, -sway * 0.013); put(plant.palmA(), 836, 288, 1.0, sway * 0.012);
    g.restore();
    // la terrasse : pierre claire, bassin à débordement
    layer('t-terrasse', () => {
      rect(0, 284, AW, 14, grad(0, 284, 0, 298, [[0, '#E8FFF4'], [0.25, '#6FE0DA'], [1, '#1FA3AE']]));
      for (let i = 0; i < 50; i++) rect(hash(i) * AW, 286 + hash(i + 4) * 10, 14 + hash(i + 2) * 30, 0.8, 'rgba(255,255,246,.55)');
      rect(0, 297, AW, 5, '#FFF3DA'); rect(0, 302, AW, 100, grad(0, 300, 0, 400, [[0, '#EBCFA4'], [0.5, '#C4976C'], [1, '#7A5140']]));
      g.strokeStyle = 'rgba(88,50,36,.35)'; g.lineWidth = 0.9; [309, 320, 336, 358, 388].forEach(y => { g.beginPath(); g.moveTo(0, y); g.lineTo(AW, y); g.stroke(); });
      for (let i = -14; i < 15; i++) { g.beginPath(); g.moveTo(500 + i * 40, 302); g.lineTo(500 + i * 92, 400); g.stroke(); }
      screen(() => { poly(grad(0, 300, 0, 400, [[0, 'rgba(255,214,140,.65)'], [1, 'rgba(255,190,120,.05)']]), [500, 302], [640, 302], [760, 400], [340, 400]); });
      // ombres portées vers nous
      g.globalAlpha = 0.34; [[392, 72], [612, 72]].forEach(([x, w]) => oval(x, 374, w * 0.62, 6, '#3A1E2A')); oval(500, 372, 130, 9, '#3A1E2A'); g.globalAlpha = 1;
    });
    for (let i = 0; i < 16; i++) { g.globalAlpha = 0.4 + 0.4 * Math.sin(lt * 3 + i * 1.9); rect(hash(i + 11) * AW, 287 + hash(i + 40) * 8, 18, 0.9, '#fff'); } g.globalAlpha = 1;
    const rim = '#FFE3A0';
    // l'enfant au bord du bassin, le bras tendu vers la planète, et le chien
    const up = smooth((lt - 0.8) / 1.4);
    figure(262, 340, 1.06, rim, c => { limb(c('#4A3040'), 5, [-3, -26], [-4, -1]); limb(c('#4A3040'), 5, [4, -26], [5, -1]); fill(c('#D9694E'), () => { g.moveTo(-8, -20); g.quadraticCurveTo(-9, -44, -5, -50); g.lineTo(6, -50); g.quadraticCurveTo(10, -42, 9, -20); }); limb(c('#D9694E'), 4.4, [6, -47], [9, -34], [10, -26]); const a = mix(1.2, -2.28, up) + Math.sin(lt * 2.4) * 0.05; limb(c('#B9563F'), 4.2, [-5, -47], [-5 + Math.cos(a) * 11, -47 + Math.sin(a) * 11]); limb(c('#A86A4C'), 3, [-5 + Math.cos(a) * 11, -47 + Math.sin(a) * 11], [-5 + Math.cos(a) * 21, -47 + Math.sin(a) * 21]); limb(c('#8A5240'), 4, [0, -50], [0, -55]); oval(0, -60.5, 6, 7, c('#4A2A24')); });
    figure(306, 343, 1, rim, c => { fill(c('#6A4630'), () => { g.moveTo(-9, 0); g.bezierCurveTo(-13, -16, -7, -28, -3, -33); g.lineTo(5, -33); g.bezierCurveTo(9, -26, 13, -14, 10, 0); }); oval(1, -37, 6.4, 6.6, c('#6A4630')); poly(c('#3E281E'), [-5, -40], [-8, -31], [-3, -36]); poly(c('#3E281E'), [6, -40], [10, -31], [5, -36]); line(c('#6A4630'), 3, () => { g.moveTo(9, -3); g.quadraticCurveTo(20, -3, 22 + Math.sin(lt * 8) * 3, -11); }); });
    // la table
    const toast = smooth((lt - 3) / 1.2), pour = smooth((lt - 1) / 0.6) * (1 - smooth((lt - 4.6) / 0.6));
    g.save(); g.translate(500, 380); g.scale(1.3, 1.3); g.translate(-500, -378);
    chair(388, 342, 1); chair(616, 342, -1);
    // debout derrière la table, elle verse l'eau
    figure(506, 366, 1, rim, c => {
      fill(c('#E9DCC4'), () => { g.moveTo(-9, -78); g.bezierCurveTo(-7, -62, -14, -30, -18 + Math.sin(lt * 1.4) * 1.5, -2); g.lineTo(18 + Math.sin(lt * 1.4) * 2, -2); g.bezierCurveTo(13, -30, 7, -62, 9, -78); g.quadraticCurveTo(0, -84, -9, -78); }); limb(c('#A8694A'), 4.6, [0, -82], [0, -87]);
      head(c, 0, -94, '#A8694A', '#2E1C22', -1, true); limb(c('#A8694A'), 4, [8, -75], [12, -62], [2, -54]); limb(c('#B87A56'), 4, [-8, -75], [-17, -66], [-25, -70 + pour * 4]);
    });
    at(480, 296, 1, () => { g.save(); g.translate(0, -2); g.rotate(-pour * 0.95); fill('rgba(226,248,250,.8)', () => { g.moveTo(-4, -13); g.lineTo(5, -13); g.quadraticCurveTo(9, 2, 5, 6); g.lineTo(-5, 6); g.quadraticCurveTo(-8, 2, -4, -13); }); fill('rgba(96,200,214,.8)', () => { g.moveTo(-6, -4); g.lineTo(7, -4); g.lineTo(5, 5); g.lineTo(-5, 5); }); line('#fff', 1, () => g.arc(7, -3, 5, -1.4, 1.4)); g.restore(); });
    if (pour > 0.5) { line('rgba(235,255,255,.95)', 1.7, () => { g.moveTo(468, 291); g.quadraticCurveTo(461, 300, 460, 327); }); soft(460, 327, 7, '#FFFFFF', 0.7); }
    const col1 = { top: '#3F6C78', top2: '#4E8290', leg: '#3A3444', shoe: '#5A3420', skin: '#B87850', hair: '#38242A' }, col2 = { top: '#C24E58', top2: '#D8646A', leg: '#C24E58', shoe: '#6A2A34', skin: '#C08660', hair: '#5A2E22' };
    figure(392, 344, 1, rim, c => sitter(c, 1, col1, [mix(28, 33, toast), mix(-17, -52, toast)]));
    figure(612, 344, 1, rim, c => sitter(c, -1, col2, [mix(28, 32, toast), mix(-17, -48, toast)], { dress: true, bun: false }), 1);
    const glass = (x, y) => { fill('rgba(235,252,255,.85)', () => { g.moveTo(x - 3, y - 9); g.lineTo(x + 3, y - 9); g.lineTo(x + 2, y); g.lineTo(x - 2, y); }); rect(x - 2.4, y - 5.5, 4.8, 5, 'rgba(90,204,216,.85)'); rect(x + 1.4, y - 9, 0.9, 8, '#fff'); };
    glass(392 + mix(28, 33, toast), 344 + mix(-19, -53, toast)); glass(612 - mix(28, 32, toast), 344 + mix(-19, -49, toast));
    layer('t-table', () => {
      rect(418, 327, 170, 4.4, grad(418, 0, 588, 0, [[0, '#9A6238'], [0.6, '#F2C184'], [1, '#B9794A']])); rect(418, 331, 170, 2.4, '#5E3620'); [[432, 1], [574, -1]].forEach(([x, d]) => limb('#6A3E24', 3.4, [x, 333], [x - 6 * d, 372]));
      [[446, 0], [560, 0], [506, 0]].forEach(([x]) => { oval(x, 326.4, 13, 2, '#FFF9EA'); }); leaves(446, 323, 7, 3, 26, LEAF, 5, { size: 1.8 }); leaves(560, 323, 7, 3, 26, ROSE, 8, { size: 1.8 });
      fill('#2F6E7A', () => { g.moveTo(518, 318); g.lineTo(546, 318); g.quadraticCurveTo(543, 327, 532, 327); g.quadraticCurveTo(521, 327, 518, 318); }); [[523, '#F08A4A'], [530, '#E8504A'], [537, '#FFC05A'], [542, '#F08A4A'], [532, '#FFB04A']].forEach(([x, c], i) => { ball(x, 316 - (i === 4 ? 4 : 0), 3.8, c); ball(x + 1.2, 314.6 - (i === 4 ? 4 : 0), 1.1, '#FFEFC8'); });
      at(486, 327, 1, () => { fill('#F6EEDC', () => { g.moveTo(-3.4, 0); g.quadraticCurveTo(-6, -8, -2, -13); g.lineTo(2, -13); g.quadraticCurveTo(6, -8, 3.4, 0); }); for (let i = 0; i < 9; i++) { const a = -2.6 + i * 0.26; limb('#3E7A4A', 0.8, [0, -12], [Math.cos(a) * 15, -13 + Math.sin(a) * 17]); ball(Math.cos(a) * 15, -13 + Math.sin(a) * 17, 2.4, ['#FF7FA0', '#FFE3B0', '#FFFFFF'][i % 3]); } });
    }); glass(460, 327);
    g.restore();
    // la maison au-dessus de nous : dalle, sous-face en bois, colonne, lianes
    layer('t-toit', () => {
      poly('#6E452C', [300, 0], [AW, 0], [AW, 40], [380, 17]); for (let i = 0; i < 30; i++) limb('rgba(40,20,14,.5)', 0.9, [310 + i * 20, 0], [388 + i * 17, 17 + i * 0.75]);
      poly(grad(0, 17, 0, 52, [[0, '#FFF6E2'], [1, '#CBB89C']]), [380, 17], [AW, 40], [AW, 52], [380, 26]);
      rect(806, 44, 12, 262, grad(806, 0, 818, 0, [[0, '#8E7C68'], [0.7, '#F6E8CE'], [1, '#FFF8E8']]));
      for (let i = 0; i < 26; i++) { const x = 396 + i * 17 + hash(i) * 8, l = 8 + hash(i + 3) * 34, y0 = 26 + (x - 380) * 0.054; line('#2A5A40', 0.8, () => { g.moveTo(x, y0); g.quadraticCurveTo(x + 2, y0 + l * 0.6, x, y0 + l); }); leaves(x, y0 + l * 0.45, 5, l * 0.5, 26, i % 4 ? LEAF : ROSE, 900 + i * 19, { size: 2.2, hang: 1.2 }); }
    });
    // lumière
    screen(() => { rect(0, 0, AW, AH, radial(566, 70, 520, [[0, 'rgba(255,226,160,.5)'], [0.4, 'rgba(255,190,120,.16)'], [1, 'rgba(255,180,120,0)']])); for (let i = 0; i < 5; i++) { g.globalAlpha = 0.05 + 0.03 * Math.sin(lt * 0.7 + i * 2); poly('#FFEFC0', [560, 60], [180 + i * 130, 420], [240 + i * 136, 420]); } g.globalAlpha = 1; });
    // premier plan : crosse de fougère et grandes feuilles
    put(plant.cros(), 108, 408, 1.25, sway * 0.012); put(plant.fern(), 38, 412, 1.35, sway * 0.016);
    put(plant.leafD(), -30, 392, 0.95, -0.62 + sway * 0.02); put(plant.leafL(), -34, 330, 0.72, -0.28 + sway * 0.024); put(plant.leafD(), 892, 404, 0.95, Math.PI + 0.62 - sway * 0.02); put(plant.leafL(), 896, 350, 0.62, Math.PI + 0.3 - sway * 0.024);
    g.restore();
    const d = smooth((lt - 5.3) / 1);
    if (d > 0) { rect(0, 0, AW, AH, radial(430, 130, 480, [[0, `rgba(8,40,56,${0.5 * d})`], [1, `rgba(8,40,56,${0.12 * d})`]])); txt(T.dream, 430, 146, { font: `italic 56px ${SERIF}`, align: 'center', alpha: d, glow: 12, glowColor: 'rgba(6,40,56,.9)' }); }
    const w = 1 - smooth(lt / 0.7); if (w > 0) rect(0, 0, AW, AH, `rgba(255,248,226,${w})`);
  }

  // ── PLAN 2 : LE MONDE NEUF, EN ACCÉLÉRÉ ───────────────────────────────────
  const SKY = [ // heure, haut, milieu, horizon : 0 aube, 0,25 midi, 0,5 couchant, 0,75 minuit
    [0, '#3E5C98', '#C98AA0', '#FFC28A'], [0.08, '#2F86B4', '#8FCBD0', '#FFE6B8'], [0.25, '#1B78A8', '#67BDC8', '#E4F2DA'], [0.4, '#2A78A6', '#9CC6BE', '#FFE0A4'],
    [0.485, '#38276E', '#B24C78', '#FFA45C'], [0.56, '#1C1450', '#5A2A72', '#C2506E'], [0.68, '#060A26', '#10204A', '#244064'], [0.88, '#060A26', '#122450', '#2A4A6E'], [1.0001, '#3E5C98', '#C98AA0', '#FFC28A'],
  ];
  const skyAt = p => { let i = 0; while (i < SKY.length - 2 && SKY[i + 1][0] <= p) i++; const a = SKY[i], b = SKY[i + 1], u = (p - a[0]) / (b[0] - a[0]); return [1, 2, 3].map(j => mixc(a[j], b[j], u)); };
  const VILLAS = [ // x, y, échelle, étages, instant
    [572, 262, 0.6, 2, 3.6], [470, 251, 0.42, 2, 5.6], [306, 262, 0.54, 3, 4.8], [388, 246, 0.36, 2, 6.4], [668, 250, 0.42, 2, 6.0], [706, 312, 1.42, 3, 2.9], [176, 318, 1.5, 2, 2.3], [500, 322, 1.2, 2, 4.2],
  ];
  const dayAt = lt => 0.12 + 0.07 * Math.min(lt, 9.6) + 2.693 * smooth((lt - 2.1) / 7.5);
  const landC = mk(AW * k, AH * k), tintC = mk(AW * k, AH * k);
  function vallee(lt, final = false) {
    const d = dayAt(lt), p = d % 1, [a, m, b] = skyAt(p), alt = Math.sin(p * TAU), night = smooth((-alt - 0.05) / 0.38), dusk = clamp(clamp(1 - Math.abs(p - 0.49) / 0.09) + clamp(1 - Math.min(p, 1 - p) / 0.05) * 0.6);
    const z = 1.1 - 0.1 * smooth(lt / 11), t = lt;
    g.save(); g.translate(430, 240); g.scale(z, z); g.translate(-430, -240);
    rect(0, 0, AW, 260, grad(0, 0, 0, 232, [[0, a], [0.55, m], [1, b]]));
    if (night > 0) { stars(230, night, 40, 260); g.save(); g.globalAlpha = night * 0.5; screen(() => { for (let i = 0; i < 26; i++) soft(120 + i * 26, 150 - i * 5 + hash(i) * 26, 40, i % 2 ? '#3A5AA8' : '#6A4A9A', 0.3, 22); }); g.restore(); }
    ringed(188, 92, 62, mix(0.62, 0.95, night));
    for (const [off, r, dx] of [[0, 15, 0], [-0.03, 6.5, 40]]) {
      const q = (p + off + 1) % 1; if (q > 0.53) continue; const y = 214 - Math.sin(q * TAU) * 176, x = mix(210, 640, clamp(q * 2)) - dx * 0.3;
      soft(x, y, r * 9, dusk > 0.3 ? '#FF9A5A' : '#FFF0C4', 0.75); soft(x, y, r * 3.4, '#FFF4D0', 0.9); ball(x, y, r, dusk > 0.4 ? '#FFE0A0' : '#FFFCEE');
    }
    // nuages : même banc, trois lumières fondues
    const cl = (x, y, w, h, sd) => { const sets = [['j', '#8FBCC6', '#FFFFFF', (1 - dusk) * (1 - night)], ['s', '#8A3A6A', '#FFB87A', dusk * (1 - night * 0.6)], ['n', '#0E1A3E', '#33507E', night]]; for (const [n, c1, c2, al] of sets) if (al > 0.02) { g.globalAlpha = Math.min(1, al); g.drawImage(cloudBank('vc' + sd + n, sd, c1, c2, { cover: 0.58, fx: 5, fy: 3.2, w: 460, h: 130 }), x, y, w, h); } g.globalAlpha = 1; };
    for (let i = 0; i < 4; i++) cl(((hash(i + 70) * 1500 + d * 760 * (0.8 + 0.4 * hash(i))) % 1500) - 520, [118, 60, 138, 26][i], [520, 460, 380, 400][i], [112, 90, 80, 70][i], i % 2 ? 5 : 8);
    // la terre, peinte au grand jour puis teintée par l'heure
    const keep = g, keepC = landC.getContext('2d'); g = keepC; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, landC.width, landC.height); g.setTransform(k, 0, 0, k, 0, 0);
    layer('v-loin', () => {
      const r1 = ['#7DB2BC', '#9CC6C2', '#DCDCC2', '#CFE0D0'], r2 = ['#3A7880', '#6E9C90', '#DCC79C', '#A9D2C2'];
      [[40, 232, 60, 104, 31], [104, 232, 44, 80, 32], [262, 232, 50, 86, 33], [330, 232, 66, 122, 34], [404, 232, 40, 70, 35], [566, 232, 46, 82, 36], [626, 232, 70, 134, 37], [700, 232, 44, 92, 38], [832, 232, 70, 116, 39]].forEach(v => karst(...v, r1, ['#6FA9A0', '#9CCBA8', '#E2EBB8']));
      rect(0, 204, AW, 30, grad(0, 204, 0, 234, [[0, 'rgba(226,238,218,0)'], [1, 'rgba(226,240,222,.75)']]));
      [[116, 262, 92, 176, 41], [764, 262, 112, 206, 43], [486, 240, 52, 100, 44]].forEach(v => karst(...v, r2, FAR, 1.6));
      rect(0, 232, AW, 60, grad(0, 232, 0, 292, [[0, '#A9E2D6'], [0.35, '#46BABC'], [1, '#147E8E']]));
      for (let i = 0; i < 120; i++) rect(hash(i + 7) * AW, 234 + hash(i) * 52, 10 + hash(i + 3) * 40, 0.8, i % 3 ? 'rgba(10,96,112,.22)' : 'rgba(255,250,226,.42)');
      for (let i = 0; i < 26; i++) { const x = i * 36, y = 246 + Math.abs(x - 440) * -0.012 + hash(i) * 5; if (x < 250 || x > 560 || i % 4 === 0) leaves(x, y, 24, 11, 90, i % 5 ? ['#17544C', '#3F9468', '#BFDC84'] : ROSE, 1200 + i * 23, { size: 2 }); }
    });
    fall(122, 90, 246, 8, t * 1.6); fall(756, 62, 246, 11, t * 1.6 + 2); fall(778, 110, 246, 4, t * 1.6 + 5); fall(488, 146, 234, 3.4, t * 1.6 + 1, 0.9); fall(330, 114, 230, 3, t * 1.6 + 3, 0.7);
    layer('v-pres', () => {
      fill(grad(0, 280, 0, 400, [[0, '#17544C'], [0.4, '#0E3B34'], [1, '#06221F']]), () => { g.moveTo(0, 292); for (let x = 0; x <= AW; x += 20) g.lineTo(x, 292 + Math.sin(x * 0.022) * 7 - Math.abs(x - 430) * 0.025); g.lineTo(AW, 402); g.lineTo(0, 402); });
      for (let i = 0; i < 15; i++) leaves(i * 62, 296 + Math.sin(i * 1.4) * 8 - Math.abs(i - 7) * 1.6, 46, 22, 230, [LEAF, TEAL, LEAF, ROSE][i % 4 === 3 && i % 3 ? 3 : i % 3], 2000 + i * 37, { size: 3 });
      for (let i = 0; i < 16; i++) leaves(i * 58, 344 + Math.sin(i * 1.1 + 1) * 10, 54, 30, 300, i % 3 === 1 ? TEAL : LEAF, 3000 + i * 41, { size: 4.4 });
      rect(0, 330, AW, 80, grad(0, 330, 0, 400, [[0, 'rgba(6,34,36,0)'], [1, 'rgba(6,34,36,.7)']]));
    });
    const lights = [];
    const items = [...VILLAS.map((v, i) => ({ y: v[1], v, i })), ...[[60, 312, 0.86, 'para'], [348, 308, 0.66, 'palmB'], [262, 304, 0.6, 'paraR'], [430, 318, 0.78, 'palmA'], [628, 306, 0.64, 'para'], [810, 318, 0.84, 'paraR'], [588, 332, 0.8, 'palmB'], [116, 338, 0.86, 'palmA'], [776, 344, 0.95, 'palmA'], [404, 292, 0.44, 'para'], [650, 270, 0.32, 'palmA'], [546, 270, 0.3, 'palmB'], [246, 274, 0.34, 'para'], [842, 372, 1.15, 'para'], [16, 382, 1.2, 'palmB'], [320, 352, 0.7, 'fern'], [640, 356, 0.8, 'fern'], [420, 366, 0.9, 'bush'], [238, 364, 0.9, 'bush'], [560, 372, 1, 'bush'], [700, 372, 0.9, 'fern'], [120, 384, 1, 'fern']].map(q => ({ y: q[1], q }))].sort((c, e) => c.y - e.y);
    for (const it of items) {
      if (it.q) { const [x, y, s, n] = it.q; put(plant[n](), x, y, s, Math.sin(lt * 5 + x) * 0.006); continue; }
      const [x, y, s, lv, t0] = it.v, u = smooth((lt - t0) / 1.1); if (u <= 0) continue;
      const w = 74, H = lv * 17 + 26, sp = sprite('villa' + it.i, 130, 110, 65, 88, () => villa(w, lv, it.i * 17 + 3)), li = sprite('villaL' + it.i, 130, 110, 65, 88, () => villa(w, lv, it.i * 17 + 3, true));
      // elle monte étage par étage derrière un échafaudage de lumière
      g.save(); g.translate(x, y); g.scale(s, s); g.beginPath(); g.rect(-70, 24 - (H + 26) * u, 140, (H + 26) * u); g.clip(); g.drawImage(sp, -65, -88, 130, 110); g.restore();
      if (u < 1) limb(`rgba(255,240,190,${0.9 * Math.sin(u * Math.PI)})`, 1.2, [x - 48 * s, y + (24 - (H + 26) * u) * s], [x + 50 * s, y + (24 - (H + 26) * u) * s]);
      lights.push([x, y, s, li, u]);
    }
    // teinte de l'heure en produit, découpée sur la terre
    const X = tintC.getContext('2d'), WW = landC.width, HH = landC.height; X.globalCompositeOperation = 'copy'; X.drawImage(landC, 0, 0); X.globalCompositeOperation = 'multiply';
    if (dusk > 0.01) { const q = X.createLinearGradient(0, 60 * k, 0, HH); [[0, '#FFB48C'], [0.5, '#F08E86'], [0.75, '#A8608C'], [1, '#5E3A78']].forEach(([o, c]) => q.addColorStop(o, mixc('#FFFFFF', c, dusk))); X.fillStyle = q; X.fillRect(0, 0, WW, HH); }
    if (night > 0.01) { X.fillStyle = mixc('#FFFFFF', '#24407E', night); X.fillRect(0, 0, WW, HH); }
    X.globalCompositeOperation = 'destination-in'; X.drawImage(landC, 0, 0);
    g = keep; g.drawImage(tintC, 0, 0, AW, AH);
    // reflet du soleil sur le lagon, fenêtres, fleurs qui luisent
    if (dusk > 0.05) screen(() => { for (let i = 0; i < 34; i++) rect(608 - 12 - hash(i) * 22, 236 + i * 1.5, 26 + hash(i + 5) * 40, 1, `rgba(255,190,120,${dusk * 0.7 * hash(i + 2 + Math.floor(lt * 8))})`); soft(618, 214, 300, '#FF8A5A', 0.42 * dusk, 190); });
    const lit = Math.max(night, dusk * 0.8);
    if (lit > 0.02) { g.save(); g.globalAlpha = lit; for (const [x, y, s, li, u] of lights) if (u > 0.95) { put(li, x, y, s); screen(() => { soft(x, y - 18 * s, 62 * s, '#FFB060', 0.5); soft(x, y + 16 * s, 40 * s, '#FFB060', 0.3, 10 * s); }); } g.restore(); }
    if (night > 0.1) screen(() => { for (let i = 0; i < 60; i++) { const x = hash(i + 5) * AW, y = 292 + hash(i + 15) * 100; soft(x, y, 5 + hash(i) * 5, ['#5AF0D0', '#FF7AB8', '#8AB0FF'][i % 3], night * (0.35 + 0.35 * Math.sin(lt * 3 + i))); } });
    if (night < 0.3) birds(lt * 2.4, 260, 150, 9, 'rgba(30,60,80,.7)', 0.7);
    g.restore();
    const r = smooth(lt / 0.35) * (1 - smooth((lt - 2.3) / 0.7));
    if (!final && r > 0) { rect(0, 0, AW, AH, radial(430, 130, 420, [[0, `rgba(6,44,66,${0.42 * r})`], [1, 'rgba(6,44,66,0)']])); txt(T.reality, 430, 146, { font: `italic 56px ${SERIF}`, align: 'center', alpha: r, glow: 12, glowColor: 'rgba(6,40,60,.9)' }); }
    brand(430, 138, 50, final ? 1 : ease((lt - 5.2) / 1.4), '#2A1238');
  }

  // ── PLAN 3 : LA VILLE SANS EAU, LE GUICHET ────────────────────────────────
  const POSTER = [64, 30, 396, 184.2];
  // Passant de profil : long manteau, capuche, masque, bidon vide.
  function walker(c, i, st, col, ticket) {
    const s = Math.sin(st), q = Math.cos(st), h = hash(i + 3) * 5;
    limb(c(col[1]), 5, [0, -40], [-s * 7, -20], [-s * 9 - Math.max(0, q) * 4, -1]); limb(c(col[1]), 5, [0, -40], [s * 6, -20], [s * 9, -1]);
    fill(c(col[0]), () => { g.moveTo(-6, -76 - h); g.bezierCurveTo(-12, -58, -11, -36, -12 - s * 2, -20); g.lineTo(10 + s * 2, -19); g.bezierCurveTo(9, -40, 11, -60, 6, -76 - h); g.quadraticCurveTo(0, -80 - h, -6, -76 - h); });
    limb(c(col[2]), 4.6, [-1, -71 - h], [-4 + s * 2, -56], ticket ? [9, -58] : [1 - s * 4, -40]);
    fill(c(col[2]), () => { g.moveTo(-6, -76 - h); g.bezierCurveTo(-9, -93 - h, 6, -97 - h, 7, -86 - h); g.lineTo(6.4, -77 - h); }); oval(4.4, -83 - h, 2.8, 4.6, c(col[3]));
    if (!ticket) { fill(c('#2A221E'), () => { g.moveTo(3.4, -83 - h); g.lineTo(9.6, -81 - h); g.lineTo(9, -77 - h); g.lineTo(3.4, -77.6 - h); }); if (i % 3 !== 1) { rect(-6 - s * 4, -40, 11, 15, c(['#8A5A3A', '#6A7A7A', '#94683A'][i % 3])); rect(-3 - s * 4, -43, 5, 3, c('#3A2A22')); } }
  }
  function ville(lt) {
    const u = smooth((lt - 0.75) / 3), [px, py, pw, ph] = POSTER, z = mix(AW / pw, 1, u) * (1 + 0.01 * Math.max(0, lt - 3.6)), fx = mix(px + pw / 2, 430, u), fy = mix(py + ph / 2, 200, u);
    g.save(); g.translate(430, 200); g.scale(z, z); g.translate(-fx, -fy);
    layer('c-ciel', () => {
      rect(0, 0, AW, AH, grad(0, 0, 0, 330, [[0, '#5E3A28'], [0.4, '#A8683A'], [0.8, '#E0A460'], [1, '#EDBE80']])); soft(664, 118, 150, '#FFE0A8', 0.55); ball(664, 118, 21, '#FFF0CC');
      const row = (seed, y0, h, c, w0, w1) => { let x = -20; for (let i = 0; x < AW + 20; i++) { const w = mix(w0, w1, hash(seed + i)), hh = h * (0.42 + 0.8 * hash(seed + i + 40)); g.fillStyle = grad(0, y0 - hh, 0, y0, [[0, c], [1, mixc(c, '#EDBE80', 0.45)]]); g.fillRect(x, y0 - hh, w, hh + 60); g.fillRect(x + w * 0.18, y0 - hh - 9, w * 0.6, 10); if (hash(seed + i + 80) > 0.45) g.fillRect(x + w * 0.36, y0 - hh - 22, w * 0.26, 24); if (hash(seed + i + 90) > 0.55) g.fillRect(x + w * 0.47, y0 - hh - 52, 1.4, 52); x += w + hash(seed + i + 9) * 5 - 2; } };
      row(10, 330, 236, '#C68A54', 18, 44); row(60, 330, 196, '#A26C44', 24, 56);
      [[540, 128], [582, 108], [782, 120]].forEach(([x, y]) => poly('#7E5238', [x - 9, 340], [x - 5.5, y], [x + 5.5, y], [x + 9, 340])); row(120, 336, 130, '#6E4A36', 34, 76);
    });
    [[540, 126], [582, 106], [782, 118]].forEach(([x, y], j) => { for (let i = 0; i < 14; i++) { const q = (i / 14 + lt * 0.045 + j * 0.2) % 1; soft(x + q * 130 + Math.sin(q * 8 + i) * 6, y - q * 54, 7 + q * 34, '#4A2E22', 0.42 * (1 - q) * Math.min(1, q * 7)); } });
    g.drawImage(cloudBank('dust', 21, '#A8703E', '#F0C488', { cover: 0.74, fx: 4, fy: 2.4 }), -500 + ((lt * 34) % 500), 170, 1000, 190); g.drawImage(cache.dust, 400 + ((lt * 34) % 500), 170, 1000, 190);
    layer('c-rue', () => {
      const wall = (x, y, w, h, c1, c2) => { rect(x, y, w, h, grad(x, 0, x + w, 0, [[0, c1], [1, c2]])); for (let i = 0; i < w * h / 90; i++) rect(x + hash(i + x) * w, y + hash(i + 50 + x) * h, 1 + hash(i) * 7, 0.7 + hash(i + 3) * 1.4, i % 2 ? 'rgba(20,10,8,.16)' : 'rgba(220,160,110,.09)'); for (let i = 0; i < w / 16; i++) { const a = x + hash(i + x + 7) * w; rect(a, y, 1 + hash(i) * 3, h * (0.2 + 0.7 * hash(i + 2)), 'rgba(18,8,6,.16)'); } };
      wall(24, 8, 474, 324, '#3A261E', '#4A3226'); rect(24, 8, 474, 5, '#7A5238');
      for (let r = 0; r < 2; r++) for (let i = 0; i < 13; i++) { const x = 42 + i * 35, y = 230 + r * 33, on = hash(i + r * 20) > 0.84; if (r === 1 && i < 4) continue; rect(x, y, 21, 22, on ? '#C98A4A' : '#1E1310'); rect(x, y + 11, 21, 1, '#4A3226'); rect(x + 10, y, 1, 22, '#4A3226'); rect(x - 2, y + 22, 25, 2.4, '#5E4030'); if (hash(i * 3 + r) > 0.5) { rect(x + 3, y + 14, 15, 9, '#6A5040'); rect(x + 4.5, y + 15.5, 8, 6, '#2A1C16'); } }
      rect(px - 7, py - 7, pw + 14, ph + 14, '#140C0A'); [0.12, 0.37, 0.63, 0.88].forEach(a => { rect(px + pw * a - 1, py - 18, 2, 12, '#140C0A'); poly('#6A4A36', [px + pw * a - 9, py - 17], [px + pw * a + 9, py - 17], [px + pw * a + 6, py - 21], [px + pw * a - 6, py - 21]); });
      // la fontaine publique, à sec
      rect(44, 262, 124, 60, '#2C2A2A'); rect(44, 262, 124, 2, '#6E6660'); rect(50, 268, 70, 20, '#0E0A0A'); for (let i = 0; i < 4; i++) { const x = 58 + i * 28; limb('#8A8078', 2.4, [x, 294], [x, 300], [x + 6, 300], [x + 6, 304]); limb('#A8482E', 1.6, [x - 3, 294], [x + 3, 294]); } rect(44, 308, 124, 5, '#54504C'); poly('#1C1716', [48, 313], [164, 313], [158, 322], [54, 322]);
      // le guichet
      wall(516, 120, 330, 214, '#2E1E1C', '#3A2620'); rect(510, 116, 342, 6, '#8A5C3E');
      rect(534, 206, 294, 80, grad(0, 206, 0, 286, [[0, '#FFB07A'], [0.6, '#FF8E86'], [1, '#C8507A']]));
      for (let i = 0; i < 3; i++) { const x = 542 + i * 98; g.save(); g.beginPath(); g.rect(x, 212, 90, 42); g.clip(); g.drawImage(cache.poster, x - 4 - i * 3, 212, 98, 45.6); g.restore(); rect(x, 212, 90, 42, ['rgba(255,190,120,.12)', 'rgba(40,90,150,.3)', 'rgba(180,60,130,.22)'][i]); }
      [[570, 1], [668, 1], [770, -1]].forEach(([x, dd]) => { fill('#3A1428', () => { g.moveTo(x - 13, 287); g.quadraticCurveTo(x - 14, 268, x - 4, 265); g.lineTo(x + 4, 265); g.quadraticCurveTo(x + 14, 268, x + 13, 287); }); oval(x + dd, 257, 5.6, 7.2, '#3A1428'); });
      for (let i = 0; i <= 3; i++) rect(532 + i * 98, 204, 4, 84, '#241514'); rect(528, 200, 306, 5, '#241514');
      rect(522, 284, 318, 7, '#E9B88A'); rect(526, 291, 310, 40, '#26161A'); for (let i = 0; i < 10; i++) rect(532 + i * 31, 296, 24, 29, '#321D22');
      // sol craquelé
      rect(0, 330, AW, 72, grad(0, 330, 0, 400, [[0, '#8A5C3C'], [0.4, '#5E3C2A'], [1, '#2E1C16']]));
      for (let i = 0; i < 90; i++) { let x = hash(i) * AW, y = 334 + Math.pow(hash(i + 9), 1.3) * 64; g.strokeStyle = 'rgba(24,12,8,.5)'; g.lineWidth = 0.5 + (y - 330) * 0.014; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 4; j++) { x += (hash(i * 7 + j) - 0.5) * (y - 316) * 0.9; y += (hash(i * 5 + j) - 0.4) * 7; g.lineTo(x, y); } g.stroke(); }
      for (let i = 0; i < 7; i++) fill(rgba('#B07A4C', 0.55), () => { const x = hash(i + 70) * AW; g.ellipse(x, 333, 40 + hash(i) * 50, 4 + hash(i + 2) * 3, 0, Math.PI, 0); });
      screen(() => { rect(500, 326, 360, 76, radial(684, 322, 190, [[0, 'rgba(255,120,130,.62)'], [1, 'rgba(255,90,140,0)']])); rect(30, 326, 470, 76, radial(262, 322, 220, [[0, 'rgba(120,150,150,.3)'], [1, 'rgba(120,150,150,0)']])); });
    });
    txt(T.dry[0], 57, 283, { font: `700 13px ${SANS}`, color: '#FF7A4A', spacing: 2, alpha: 0.95 }); txt(T.dry[1], 121, 283, { font: `700 8.4px ${SANS}`, color: '#FF7A4A', spacing: 0.4, alpha: Math.floor(lt * 1.6) % 2 ? 0.25 : 1 });
    g.drawImage(cache.poster, px, py, pw, ph);
    if (u > 0.02) { rect(px, py, pw, ph, `rgba(70,34,16,${0.12 * u})`); g.globalAlpha = 0.1 * u; poly('#fff', [px + 60, py], [px + 130, py], [px + 40, py + ph], [px, py + ph], [px, py + 120]); g.globalAlpha = 1; screen(() => soft(px + pw / 2, py + ph / 2, 300, '#C86A5A', 0.16 * u, 200)); }
    const n = lt < 3.4 ? 0.14 : lt < 4.3 ? (hash(Math.floor(lt * 17)) > 0.45 ? 1 : 0.2) : 0.95;
    logo(564, 172, 0.95, n); txt(T.brand, 598, 170, { font: `500 25px ${SANS}`, color: '#FFE0EC', spacing: 6, alpha: n, glow: 9, glowColor: PINK }); txt(T.shop, 600, 189, { font: `600 11px ${SANS}`, color: '#C8F6FF', spacing: 9, alpha: n, glow: 6, glowColor: CYAN }); screen(() => soft(664, 170, 190, '#FF5A8A', 0.2 * n, 60));
    // la file : silhouettes de terre ; une seule repart éclairée par son billet
    const G = Math.max(0, lt - 3), adv = Math.floor(G / 2.3) + smooth(((G % 2.3) - 1.5) / 0.8), mv = lt > 3 && G % 2.3 > 1.5;
    const COL = [['#33221C', '#1C120F', '#2A1B16', '#8A6248'], ['#40291F', '#201410', '#35221A', '#93694C'], ['#2C2322', '#181211', '#241B1A', '#7E5B45'], ['#4A3022', '#24170F', '#3C271B', '#8A6248']];
    for (let i = 10; i >= 0; i--) { const x = 706 - i * 58 + adv * 58; if (x > 716) continue; const s = 0.86 + 0.12 * hash(i + 20); oval(x, 350 + (i % 3) * 2, 15, 2.6, 'rgba(14,6,4,.5)'); figure(x, 350 + (i % 3) * 2, s, x > 480 ? '#FFA58A' : '#D89A6A', c => walker(c, i, mv ? lt * 8 + i : 0.35 + i, COL[i % 4], false), x > 560 ? 0.2 : 0.9, -0.8); }
    const out = clamp((lt - 4.4) / 5.6);
    if (out > 0) { const x = mix(742, 822, out), y = 360; oval(x, y, 16, 2.8, 'rgba(14,6,4,.5)'); figure(x, y, 1, '#FFE0B0', c => walker(c, 1, lt * 5.4, ['#B8543E', '#4A2A2A', '#A04636', '#D89A70'], true), 0.8, -0.8); screen(() => soft(x + 11, y - 58, 34, '#FF9AC0', 0.7)); at(x + 10, y - 60, 1, () => { g.rotate(-0.16); rect(0, -5, 19, 10, CREAM); rect(0, -5, 3, 10, PINK); rect(5, -2, 9, 1.4, INK); rect(5, 1, 6, 1.2, '#8A6FA0'); }); }
    screen(() => soft(690, 268, 210, '#FF8A70', 0.2 * n, 90));
    // la poussière : elle passe d'abord sur le paradis, puis on comprend
    const gust = 0.55 + 0.45 * Math.sin(lt * 1.3 + 0.6), D = smooth((lt - 0.1) / 0.6);
    for (let i = 0; i < 9; i++) { const x = ((hash(i + 31) * 1200 + lt * (150 + hash(i) * 130)) % 1200) - 170; soft(x, 60 + hash(i + 12) * 330, 130 + hash(i) * 90, i % 2 ? '#D89A5C' : '#B87444', 0.17 * gust * D, 40 + hash(i + 5) * 30); }
    g.lineCap = 'round';
    for (let i = 0; i < 230; i++) { const v = 260 + hash(i + 4) * 520, x = ((hash(i) * 960 + lt * v) % 960) - 50, y = hash(i + 60) * AH + Math.sin(lt * 2 + i) * 7 + (x - 400) * 0.03, a = (0.22 + 0.5 * hash(i + 2)) * D; g.strokeStyle = `rgba(${i % 4 ? '250,206,146' : '92,48,26'},${a})`; g.lineWidth = (0.4 + hash(i + 8) * 0.9) / Math.sqrt(z); g.beginPath(); g.moveTo(x, y); g.lineTo(x - v * 0.016 / Math.sqrt(z), y - 0.4); g.stroke(); }
    g.restore();
    const b = ease((lt - 3.3) / 0.6); if (b > 0) { rect(0, 296, AW, 104, grad(0, 300, 0, 400, [[0, 'rgba(24,10,8,0)'], [1, `rgba(24,10,8,${0.86 * b})`]])); const c2 = smooth((lt - 5.2) / 0.5); txt(T.seats, 44, 372, { font: `italic 40px ${SERIF}`, alpha: b * (1 - c2), glow: 8, glowColor: '#1A0806' }); txt(T.buy, 44, 372, { font: `italic 40px ${SERIF}`, alpha: smooth((lt - 5.5) / 0.5), glow: 8, glowColor: '#1A0806' }); }
  }

  // ── LA FUSÉE ──
  const ship = () => sprite('ship', 120, 250, 60, 226, () => {
    const body = (x, w, y0, y1, dark) => { rect(x - w / 2, y0, w, y1 - y0, grad(x - w / 2, 0, x + w / 2, 0, dark ? [[0, '#0E0E16'], [0.6, '#33333E'], [0.85, '#8A7A78'], [1, '#4A4248']] : [[0, '#565464'], [0.35, '#B9B2B6'], [0.72, '#FFF7EA'], [0.9, '#FFE0B8'], [1, '#C29A86']])); };
    const nose = (x, w, y, h) => fill(grad(x - w / 2, 0, x + w / 2, 0, [[0, '#565464'], [0.35, '#B9B2B6'], [0.72, '#FFF7EA'], [1, '#D8A88C']]), () => { g.moveTo(x - w / 2, y + 0.5); g.bezierCurveTo(x - w / 2, y - h * 0.5, x - w * 0.16, y - h * 0.92, x, y - h); g.bezierCurveTo(x + w * 0.16, y - h * 0.92, x + w / 2, y - h * 0.5, x + w / 2, y + 0.5); });
    const bell = (x, w) => poly(grad(x - w, 0, x + w, 0, [[0, '#1A1820'], [0.7, '#8A7A74'], [1, '#3A3438']]), [x - w * 0.5, 0], [x + w * 0.5, 0], [x + w * 0.85, 8], [x - w * 0.85, 8]);
    [-20, 20].forEach(x => { bell(x, 5); body(x, 12, -104, 0); nose(x, 12, -104, 24); body(x, 12, -18, -14, true); body(x, 12, -92, -90, true); });
    [-6, 0, 6].forEach(x => bell(x, 5)); body(0, 25, -158, 0); nose(0, 25, -158, 54); body(0, 25, -66, -58, true); body(0, 25, -160, -157, true); body(0, 25, -8, 0, true); body(0, 25, -128, -126, true);
    for (let i = 0; i < 26; i++) rect(-12 + hash(i) * 22, -150 + hash(i + 5) * 140, 1 + hash(i + 2) * 5, 0.6, 'rgba(60,50,60,.35)');
    [-34, 34].forEach(x => poly(x < 0 ? '#6A2A4A' : '#E85A7E', [x * 0.76, -26], [x * 1.05, 2], [x * 0.76, 0]));
    for (let i = 0; i < 4; i++) { rect(-9 + i * 5, -176, 2.8, 3.6, '#1E2A3E'); rect(-9 + i * 5 + 1.6, -176, 1, 3.6, '#FFDFA0'); } logo(0, -140, 0.42);
    g.save(); g.translate(3.6, -72); g.rotate(-Math.PI / 2); txt(T.brand, 0, 0, { font: `600 9px ${SANS}`, color: '#3A2040', spacing: 1.6 }); g.restore();
  });
  function flame(s, p, t, thin = 0) {
    const f = p * (1 + 0.1 * Math.sin(t * 61) + 0.07 * Math.sin(t * 97));
    screen(() => { soft(0, 24 * s, 130 * s * p, '#FFA050', 0.7); soft(0, 12 * s, 52 * s * p, '#FFF0C8', 0.9); for (const [x, w, l] of [[0, 15, 150], [-20, 7, 100], [20, 7, 100]]) for (const [m, c] of [[1, 'rgba(255,96,60,.75)'], [0.7, 'rgba(255,176,86,.85)'], [0.36, 'rgba(255,252,230,1)']]) fill(grad(0, 0, 0, l * f * m * s, [[0, c], [0.6, c], [1, 'rgba(255,90,70,0)']]), () => { const q = w * m * s * (1 + thin); g.moveTo(x * s - q * 0.6, 4 * s); g.bezierCurveTo(x * s - q * 1.3, l * f * 0.3 * s, x * s - q * 0.7, l * f * 0.7 * m * s, x * s, l * f * m * s); g.bezierCurveTo(x * s + q * 0.7, l * f * 0.7 * m * s, x * s + q * 1.3, l * f * 0.3 * s, x * s + q * 0.6, 4 * s); }); });
  }
  // ── PLAN 4 : LE DÉPART, vu du sol ─────────────────────────────────────────
  // Caméra posée derrière ceux qui restent. La fusée s'allume devant le soleil voilé, monte, entre dans la
  // poussière et l'éclaire du dedans ; puis il n'y a plus que la colonne de fumée.
  // Volute peinte au bruit : bord en chou-fleur, lumière d'en haut à droite.
  const puff = (n, dark, lit) => pixels('puff' + n + dark, 150, 150, (u, v) => {
    const c = rgb(dark), l = rgb(lit), x = u * 2 - 1, y = v * 2 - 1, r = Math.hypot(x, y), q = fbm(x * 2.6 + n * 9, y * 2.6, n * 3.1, 6), q2 = fbm(x * 2.6 + n * 9 + 0.16, y * 2.6 - 0.2, n * 3.1, 5);
    const d = smooth((1.02 - r - (0.5 - q) * 1.5) / 0.34) * smooth((1 - r) / 0.16), li = clamp(0.42 + (q - q2) * 3.4 + (x * 0.34 - y * 0.42));
    return [mix(c[0], l[0], li), mix(c[1], l[1], li), mix(c[2], l[2], li), 255 * d];
  });
  const VOL = [['#5E3628', '#C98E66'], ['#9A5A38', '#FFD9A2'], ['#D87A3C', '#FFF3C8']];
  const vol = (x, y, r, i, heat, a, rot) => { if (a <= 0.01) return; g.save(); g.translate(x, y); g.rotate(rot); const o = g.globalAlpha, n = i % 3; g.globalAlpha = o * a; const h = clamp(heat) * 2, lo = Math.floor(Math.min(1.999, h)), f = h - lo; g.drawImage(puff(n, ...VOL[lo]), -r, -r, r * 2, r * 2); if (f > 0.03 && lo < 2) { g.globalAlpha = o * a * f; g.drawImage(puff(n, ...VOL[lo + 1]), -r, -r, r * 2, r * 2); } g.restore(); };
  // Ceux qui restent, de dos : k = capuche, tête nue, chignon, casquette ; w = largeur d'épaules.
  function back(c, k, w, i, t, wind) {
    const f = wind * (3 + 2 * Math.sin(t * 9 + i * 2)), b = Math.sin(t * 1.1 + i) * 0.5, S = w, hy = -84 + b;
    fill(c, () => { g.moveTo(-S, -58 + b); g.bezierCurveTo(-S - 2.5, -40, -S + 0.5, -22, -S - 2 - f * 0.4, 8); g.lineTo(S + 2 - f, 8); g.bezierCurveTo(S - 0.5 - f * 0.6, -22, S + 2.5, -40, S, -58 + b); g.bezierCurveTo(S - 1.5, -64.5, 7, -66, 4.4, -70 + b); g.lineTo(-4.4, -70 + b); g.bezierCurveTo(-7, -66, -S + 1.5, -64.5, -S, -58 + b); });
    if (k === 'capuche') fill(c, () => { g.moveTo(-11, -62 + b); g.bezierCurveTo(-13, -78, -9, -96 + b, 1, -96 + b); g.bezierCurveTo(10, -95 + b, 12, -78, 11, -62 + b); });
    else {
      oval(0, hy + 1, 7.4, 9.4, c); rect(-3.6, -78 + b, 7.2, 12, c); oval(-6.9, hy + 2, 1.3, 2.2, c); oval(6.9, hy + 2, 1.3, 2.2, c);
      if (k === 'chignon') { oval(0, hy - 1.5, 8.2, 9, c); ball(1, hy - 11.5, 4, c); }
      if (k === 'casquette') { fill(c, () => { g.moveTo(-8.4, hy - 1); g.bezierCurveTo(-8.6, hy - 12.5, 8.6, hy - 12.5, 8.4, hy - 1); }); }
      if (k === 'long') fill(c, () => { g.moveTo(-8, hy - 1); g.bezierCurveTo(-8.5, hy - 12, 8.5, hy - 12, 8, hy - 1); g.bezierCurveTo(9, hy + 10, 9.5 - f * 0.5, hy + 18, 8 - f, hy + 24); g.lineTo(-8.5 - f, hy + 23); g.bezierCurveTo(-9.5, hy + 14, -9, hy + 8, -8, hy - 1); });
      // le masque : l'élastique derrière la tête
      if (k !== 'long') fill(c, () => g.roundRect(-5, -71 + b, 10, 5, 2));
    }
  }
  function depart(lt) {
    const T0 = 1.15, RX = 548, GY = 322, SS = 0.72, alt = q => (q < T0 ? 0 : 13 * Math.pow(q - T0, 2.35)), h = alt(lt), ig = smooth((lt - 0.35) / 0.7), Y = GY - 8 - h;
    const inC = smooth((h - 170) / 130), gone = smooth((h - 330) / 420), glow = ig * (1 - gone), sh = ig * (1 - smooth((lt - 3.4) / 1.6)) * 1.1, wind = smooth((lt - 2.3) / 0.8) * (1 - smooth((lt - 6) / 2));
    const z = 1.09 - 0.07 * smooth(lt / 8);
    g.save(); g.translate(430 + (hash(Math.floor(lt * 40)) - 0.5) * sh * 2, 210 + (hash(Math.floor(lt * 40) + 9) - 0.5) * sh * 2); g.scale(z, z); g.translate(-430, -210);
    layer('dp-ciel', () => { rect(0, 0, AW, AH, grad(0, 0, 0, 330, [[0, '#3E241E'], [0.4, '#8A4E30'], [0.78, '#D98F4E'], [1, '#F3C07C']])); soft(520, 212, 340, '#FFC47A', 0.6); soft(520, 212, 150, '#FFE9BC', 0.75); ball(520, 212, 74, '#FFF0CC'); });
    // Couvercle de poussière : le bas s'effiloche, pour que la fusée s'y noie sans arête.
    const lid = (nm, sd, c, l, bite) => { const a = rgb(c), b = rgb(l); return pixels(nm, 760, 190, (u, v) => { const n = fbm(u * 6 + sd, v * 2.6, sd * 0.37, 6), up = fbm(u * 6 + sd + 0.08, v * 2.6 + 0.2, sd * 0.37, 4), li = clamp(0.34 + (n - up) * 3.6 + v * 0.3), d = smooth((n - mix(-0.3, bite, Math.pow(v, 0.8)) + 0.12) / 0.34) * smooth((1 - v) / 0.22); return [mix(a[0], b[0], li), mix(a[1], b[1], li), mix(a[2], b[2], li), 255 * d]; }); };
    const deck = (nm, sd, y, hh, sp, c, l, bite) => g.drawImage(lid(nm, sd, c, l, bite), -50 - lt * sp, y, 1060, hh);
    deck('dpa', 33, -40, 250, 3, '#A8623A', '#EDB678', 0.8);
    // deux traînées fines devant le soleil
    g.globalAlpha = 0.5; g.drawImage(cloudBank('dpf', 71, '#C07A48', '#F6CC90', { cover: 0.42, fx: 3, fy: 7, w: 600, h: 120 }), -40 - lt * 4, 178, 1000, 90); g.globalAlpha = 1;
    layer('dp-ville', () => { for (let r = 0; r < 3; r++) { let x = -10; for (let i = 0; x < AW; i++) { const w = 9 + hash(i + r * 60) * 22, q = [86, 58, 34][r] * (0.3 + 0.9 * hash(i + 33 + r * 50)), c = ['#CF9058', '#AC6C42', '#7E4A32'][r]; rect(x, GY - q, w, q + 4, grad(0, GY - q, 0, GY, [[0, c], [1, mixc(c, '#F0B878', 0.4)]])); if (hash(i + 3 + r) > 0.62) rect(x + w * 0.4, GY - q - 17, 1.2, 18, c); x += w + 0.6; } } soft(430, GY, 520, '#F6C68A', 0.5, 26); });
    // aire de lancement
    layer('dp-sol', () => { rect(-20, GY - 1, AW + 40, 90, grad(0, GY, 0, 400, [[0, '#A8683E'], [0.3, '#5E3826'], [1, '#1E1210']])); for (let i = 0; i < 80; i++) { let x = hash(i) * AW, y = GY + 3 + hash(i + 9) * 60; line('rgba(24,12,8,.42)', 0.7, () => { g.moveTo(x, y); for (let j = 0; j < 3; j++) { x += (hash(i * 7 + j) - 0.5) * 40; y += (hash(i * 5 + j) - 0.4) * 4; g.lineTo(x, y); } }); } });
    layer('dp-tour', () => { const c = '#3A211B'; for (const [x, w, y0] of [[584, 17, 158], [470, 7, 214], [642, 7, 204]]) { g.strokeStyle = c; g.lineWidth = 1.7; g.beginPath(); g.moveTo(x, GY); g.lineTo(x, y0); g.moveTo(x + w, GY); g.lineTo(x + w, y0); g.stroke(); g.lineWidth = 0.7; g.beginPath(); for (let y = GY; y > y0 + w; y -= w) { g.moveTo(x, y); g.lineTo(x + w, y - w); g.moveTo(x + w, y); g.lineTo(x, y - w); g.moveTo(x, y); g.lineTo(x + w, y); } g.stroke(); rect(x + w * 0.45, y0 - 20, 1, 22, c); } rect(RX - 34, GY - 7, 68, 9, c); rect(676, GY - 14, 44, 15, c); rect(684, GY - 20, 14, 8, c); });
    const arms = smooth((lt - 0.5) / 0.6); [178, 208, 242].forEach(y => { g.save(); g.translate(584, y); g.rotate(-arms * 1.15); rect(-22, -1.4, 22, 2.8, '#3A211B'); g.restore(); });
    // la colonne : chaque volute naît sous les moteurs, gonfle et s'arrête
    const N = 170;
    const smokeAt = i => { const t0 = 0.4 + i * 0.031, a = lt - t0; if (a < 0) return null; const hh = alt(t0), low = clamp(1 - hh / 34), sd = hash(i + 2) - 0.5, e = 1 - Math.exp(-a * 1.25); return { x: RX + sd * e * mix(26, 560, low) + e * a * (4 + 5 * hash(i)), y: mix(Math.min(GY - 8 - hh + 34, GY - 2), GY - 6 - hash(i + 5) * 40 * e, low), r: mix(9 + e * 20 + a * 3, 14 + e * 44 * (0.6 + hash(i + 8) * 0.7), low), heat: Math.max(0, 1 - a * 0.62) * 1.05 + glow * 0.32 * clamp(1 - Math.abs(GY - hh - Y) / 200), a: Math.min(1, a * 7) * (low > 0.5 ? 0.95 : 0.85) * (1 - smooth((lt - 7) / 8)), rot: hash(i + 4) * 6 + a * 0.12 * (sd > 0 ? 1 : -1), low }; };
    const S = []; for (let i = 0; i < N; i++) { const s = smokeAt(i); if (s) S.push([i, s]); }
    for (const [i, s] of S) if (s.low <= 0.5) vol(s.x, s.y, s.r, i, s.heat, s.a, s.rot);
    // la fusée et son feu
    if (h < 520) {
      g.save(); g.translate(RX, Y);
      if (ig > 0) screen(() => {
        const f = ig * (1 + 0.05 * Math.sin(lt * 71) + 0.04 * Math.sin(lt * 113)), L = mix(40, 190, smooth(h / 90)) * f;
        soft(0, 16, 190, '#FF9A48', 0.55 * f); soft(0, 10, 62, '#FFE2A4', 0.95 * f); soft(0, L * 0.4, 16, '#FFC070', 0.8 * f, L * 0.62);
        for (const [w, l, c] of [[13, 1, 'rgba(255,120,50,.55)'], [9, 0.8, 'rgba(255,186,96,.8)'], [5, 0.56, 'rgba(255,250,226,1)']]) fill(grad(0, 0, 0, L * l, [[0, c], [0.55, c], [1, 'rgba(255,120,60,0)']]), () => { g.moveTo(-w * 0.8, 2); g.bezierCurveTo(-w * 1.25, L * 0.3, -w * 0.5, L * l * 0.8, 0, L * l); g.bezierCurveTo(w * 0.5, L * l * 0.8, w * 1.25, L * 0.3, w * 0.8, 2); });
        for (let i = 0; i < 5; i++) oval(0, 14 + i * 15, 3.4 - i * 0.4, 5, `rgba(255,255,244,${(0.85 - i * 0.15) * f * smooth(h / 40)})`);
      });
      put(ship(), 0, 0, SS); g.restore();
    }
    for (const [i, s] of S) if (s.low > 0.5) vol(s.x, s.y, s.r, i, s.heat, s.a, s.rot);
    screen(() => { soft(RX, GY - 4, 420, '#FF9A48', 0.55 * ig * (1 - smooth(h / 240)), 60); });
    deck('dpb', 47, -44, 176, 6, '#6A3B2A', '#CC8A54', 0.78);
    screen(() => { const e = inC * (1 - gone); soft(RX + 4, Math.max(26, Y), 330, '#FF9A50', 0.95 * e, 120); soft(RX + 4, Math.max(36, Y), 110, '#FFF0C4', e, 54); });
    // ceux qui restent
    const PEOPLE = [[6, 414, 1.7, 'capuche', 16], [66, 410, 1.45, 'nue', 15], [140, 420, 1.72, 'casquette', 16.5, 'pere'], [201, 411, 1.16, 'nue', 12], [262, 408, 1.36, 'chignon', 13], [330, 416, 1.6, 'nue', 16, 'main'], [388, 408, 1.28, 'capuche', 14.5], [700, 408, 1.32, 'long', 13], [758, 418, 1.66, 'nue', 16, 'bidon'], [822, 410, 1.4, 'chignon', 13.5], [868, 418, 1.7, 'casquette', 16.5]], K2 = '#150B0A', rim = rgba(mixc('#E89A58', '#FFE2A0', glow), 0.35 + 0.65 * glow);
    PEOPLE.forEach(([x, y, s, k, w, a], i) => {
      const dx = clamp((RX - x) / 260) * 2 - (x > RX ? 1.6 : 0.2), body = c => {
        back(c, k, w, i, lt, wind);
        // le père tient l'enfant par la main ; l'enfant montre la fusée
        if (a === 'pere') limb(c, 5.4, [w - 1, -55], [w + 7, -43], [w + 13, -34]);
        if (i === 3) { limb(c, 5.4, [-w + 1, -54], [-w - 3, -47], [-w - 7, -40]); const u = smooth((lt - 1.9) / 0.9); limb(c, 5, [w - 2, -55], [w + mix(3, 9, u), mix(-40, -63, u)], [w + mix(4, 19, u), mix(-26, -76, u)]); }
        // main en visière : le coude part de l'épaule et remonte vers le front
        if (a === 'main') limb(c, 5.6, [w - 3, -58], [w + 7, -70], [w - 3, -83], [6, -88]);
        if (a === 'bidon') { limb(c, 5.4, [w - 1, -56], [w + 4, -36], [w + 4, -18]); fill(c, () => g.roundRect(w - 4, -17, 17, 22, 2)); }
      };
      at(x, y, s, () => { g.save(); g.translate(dx * 0.75, -0.9); body(rim); g.restore(); body(K2); });
    });
    // le souffle arrive jusqu'à eux
    for (let i = 0; i < 12; i++) { const e = (lt - 2.2 - hash(i) * 0.9) / 3.4; if (e > 0 && e < 1) vol(mix(RX, i % 2 ? -160 : 1020, Math.pow(e, 0.8)), 356 + hash(i + 4) * 50, 70 + e * 90, i, 0.12 + glow * 0.35, 0.15 * Math.sin(e * Math.PI), i + e); }
    g.lineCap = 'round'; for (let i = 0; i < 120; i++) { const v = 90 + hash(i + 4) * 200 + wind * 260, x = ((hash(i) * 960 + lt * v) % 960) - 50, y = hash(i + 60) * AH + Math.sin(lt * 2 + i) * 6; line(`rgba(255,206,146,${(0.16 + 0.3 * hash(i + 2)) * (0.5 + wind)})`, 0.5 + hash(i + 8) * 0.7, () => { g.moveTo(x, y); g.lineTo(x - v * 0.014, y - 0.3); }); }
    rect(-40, -40, AW + 80, AH + 80, `rgba(24,10,8,${0.34 * gone})`);
    g.restore();
  }

  // ── PLAN 5 : L'ARRIVÉE, LE BILLET, LES PETITES LIGNES ─────────────────────
  let mark = null;
  function arrivee(lt, freeze) {
    rect(0, 0, AW, AH, grad(0, 0, 0, AH, [[0, '#03060F'], [0.6, '#0A1A34'], [1, '#1A4458']])); stars(260, 0.9, 500, 260);
    ringed(92, 82, 36, 0.85);
    const rise = ease(lt / 5), y = mix(212, 184, rise);
    for (const [x, r, dy] of [[640, 15, 0], [688, 6.5, 13]]) { const sy = y + 34 - 34 * rise + dy; soft(x, sy, r * 13, '#FFC890', 0.6); soft(x, sy, r * 4, '#FFF2D0', 0.9); ball(x, sy, r, '#FFFCF0'); }
    g.drawImage(world('neuf', 560, 430, -44, { sea: [44, 176, 186], deep: [8, 74, 112], low: [24, 96, 62], high: [164, 196, 98], cloud: 0.55, cl: [246, 246, 242], ca: 0.85, air: [120, 224, 255] }, 5), 0, y - 14, AW, 328);
    screen(() => { soft(650, y + 24, 260, '#FFB87A', 0.4, 70); });
    const l = clamp((lt - 0.05) / 3.1), P = m => [mix(-60, 500, smooth(m)), mix(196, y + 62, Math.pow(m, 1.8))];
    if (l < 1) { for (let i = 0; i < 26; i++) { const [a, b] = P(clamp(l - i * 0.011)); soft(a, b, 5 * (1 - i / 26) + 1, '#FFD8A8', 0.35 * (1 - i / 26)); } const [a, b] = P(l); g.save(); g.translate(a, b); g.rotate(mix(1.75, 2.35, l)); flame(mix(0.3, 0.05, l), 0.7, lt); put(ship(), 0, 0, mix(0.3, 0.05, l)); g.restore(); }
    const nm = ease((lt - 0.4) / 0.9) * (1 - smooth((lt - 3.3) / 0.5)); txt(T.destName, 430, 150, { font: `300 66px ${SANS}`, align: 'center', alpha: nm, glow: 12, glowColor: '#04203A' });
    const p = ease((lt - 3.7) / 0.9);
    brand(430, 104, 40, p, '#04203A'); txt(T.wait, 430, 148, { font: `italic 31px ${SERIF}`, color: '#FFE9C8', align: 'center', alpha: ease((lt - 4.4) / 0.9), glow: 8, glowColor: '#04203A' });
    g.save(); g.translate(430, 226 + 70 * (1 - p)); g.rotate(-0.02); g.globalAlpha = p; g.translate(-260, -80);
    layer('billet', () => { g.translate(260, 80); g.save(); g.shadowColor = 'rgba(0,14,30,.6)'; g.shadowBlur = 20 * k; g.shadowOffsetY = 6 * k; fill(CREAM, () => g.roundRect(-230, -50, 460, 100, 5)); g.restore(); fill(grad(0, -50, 0, 50, [[0, GOLD], [1, PINK]]), () => g.roundRect(-230, -50, 12, 100, [5, 0, 0, 5]));
      g.setLineDash([4, 5]); g.lineWidth = 1.4; g.strokeStyle = '#B9A8C9'; g.beginPath(); g.moveTo(110, -50); g.lineTo(110, 50); g.stroke(); g.setLineDash([]);
      T.pass.forEach(([a, b], i) => { txt(a, -198 + i * 105, -14, { font: `600 9px ${SANS}`, color: '#8A6FA0', spacing: 2 }); txt(b, -198 + i * 105, 16, { font: `500 24px ${SANS}`, color: INK }); }); T.oneWay.forEach((w, i) => txt(w, 171, -5 + i * 18, { font: `700 12px ${SANS}`, color: '#C23A86', align: 'center', spacing: 3 })); }, 520, 180);
    g.restore();
    rect(0, 370, AW, 30, 'rgba(2,10,20,.68)');
    const F = 'bold 13px Courier, monospace', fx = AW - Math.max(0, lt - 3) * 110; g.font = F; txt(T.fine, fx, 390, { font: F, color: '#F4EEFF' });
    if (freeze) mark = { x: (fx + g.measureText(T.fine.slice(0, T.fine.indexOf(T.coords))).width) / AW, w: g.measureText(T.coords).width / AW, y: 385 / AH };
  }

  const SHOTS = { terrasse, vallee: lt => vallee(lt), ville, depart, arrivee };
  const reset = () => { g = main; g.setTransform(k, 0, 0, k, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; };
  const draw = (shot, lt, { freeze = false, osd = '' } = {}) => {
    reset();
    if (shot === 'ville' && !cache.poster) { vallee(12, true); cache.poster = mk(canvas.width, canvas.height); cache.poster.getContext('2d').drawImage(canvas, 0, 0); reset(); }
    SHOTS[shot](lt, freeze);
    if (osd) txt(osd, 22, 32, { font: `600 13px ${SANS}`, color: 'rgba(255,255,255,.85)', spacing: 2, glow: 3, glowColor: '#000' });
  };
  // Peint d'avance tous les décors, puis l'image arrêtée, qui fixe la place des coordonnées (mark).
  const warm = () => {
    for (const [shot, lt] of [['terrasse', 4], ['vallee', 1], ['vallee', 4.2], ['vallee', 7], ['ville', 6], ['depart', 1.5], ['depart', 5], ['arrivee', 2]]) draw(shot, lt);
    draw('arrivee', 10.5, { freeze: true });
  };
  return { canvas, draw, warm, get mark() { return mark; } }; // mark : { x, w, y } des coordonnées, en fraction de l'image
}
