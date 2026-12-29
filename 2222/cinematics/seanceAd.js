// L'ancienne pub HORIZONS de la séance (remplacée le 30/12 par seancePub.js), gardée pour les affiches du rail
// Espace (minigames/rail/affiches.js) : dessinée dans un canvas, plan par plan. Direction validée sur images de référence le
// 13/11 : synthwave dosée (couchant, néons, trois rayures au soleil), typo à empattements et fond
// crème du film d'accueil, données et orbites au trait du film de mission. L'effet vidéo (couleurs
// décalées, lignes, grain, tracking) est dans le shader de l'écran, pas ici.
// Repère de dessin : 860 × 400, mis à l'échelle du canvas.
const AW = 860, AH = 400, K = 1.5;
const SANS = '"Avenir Next", Futura, "Helvetica Neue", Arial, sans-serif';
const SERIF = 'Didot, "Bodoni 72", Baskerville, Georgia, serif';
const SCRIPT = '"Snell Roundhand", "Brush Script MT", "Segoe Script", cursive';
const PINK = '#FF4FB8', CYAN = '#3FE6FF', GOLD = '#FFC857', CREAM = '#F3EBDD', INK = '#241238';
const SUNSET = [[0, '#1B0B3A'], [0.5, '#6B1F7A'], [0.78, '#E2457A'], [1, '#FFA85C']];
// Couleurs des huit voisines, de la plus proche à la plus lointaine (même ordre que la maquette).
const LOOK = {
  diamant: ['#F2F6FF', '#8A97B5'], ophir: ['#F0D070', '#7A5A1A'], phenix: ['#FFB08A', '#8A2A10'], vesper: ['#E0905A', '#4A1A0A', 'b'],
  ys: ['#D3A8FF', '#4A2088', 'r'], poseidon: ['#8FB0F0', '#1E3470', 'r'], dormeuse: ['#A6E2EA', '#2A6470'], babylone: ['#8ED8A6', '#1E5A36', 'b'],
};

const ease = u => { u = Math.min(1, Math.max(0, u)); return 1 - Math.pow(1 - u, 3); };

// k : échelle du canvas (les affiches du rail Espace, redessinées en jeu, se contentent de 1).
export function makeSeanceAd(T, neighbors, k = K) {
  const canvas = document.createElement('canvas');
  canvas.width = AW * k; canvas.height = AH * k;
  const g = canvas.getContext('2d');
  // Étoiles tirées une fois : redessinées à l'identique à chaque image.
  const starPts = Array.from({ length: 140 }, () => [Math.random() * AW, Math.random() * AH, 0.2 + Math.random() * 0.6]);

  function txt(s, px, py, { font, color = '#000', align = 'left', spacing = 0, alpha = 1, glow = 0 }) {
    if (alpha <= 0) return;
    g.save(); g.font = font; g.fillStyle = color; g.globalAlpha = alpha; g.textAlign = align;
    if ('letterSpacing' in g) g.letterSpacing = spacing + 'px';
    if (glow) { g.shadowColor = color; g.shadowBlur = glow; }
    g.fillText(s, px, py); g.restore();
  }
  const grad = (x0, y0, x1, y1, stops) => { const s = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, c]) => s.addColorStop(o, c)); return s; };
  const stars = (h = AH, k = 1) => { for (const [sx, sy, al] of starPts) if (sy < h) { g.fillStyle = `rgba(255,255,255,${al * k})`; g.fillRect(sx, sy, 1, 1); } };
  function sun(cx, cy, r, stripes = 3) {
    const h = g.createRadialGradient(cx, cy, r, cx, cy, r * 2.2); h.addColorStop(0, 'rgba(255,140,120,.35)'); h.addColorStop(1, 'rgba(255,140,120,0)');
    g.fillStyle = h; g.fillRect(cx - r * 2.2, cy - r * 2.2, r * 4.4, r * 4.4);
    g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    g.fillStyle = grad(0, cy - r, 0, cy + r, [[0, '#FFE9A8'], [0.55, '#FFA85C'], [1, '#FF4F8B']]); g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < stripes; i++) g.fillRect(cx - r, cy + r * (0.35 + i * 0.2), 2 * r, 2 + i * 2);
    g.restore();
  }
  // Relief en lignes de niveau, qui défile vers nous (à la place de la grille néon, jugée trop cliché).
  function contours(top, phase) {
    g.fillStyle = '#140726'; g.fillRect(0, top, AW, AH - top);
    for (let k = 0; k < 11; k++) {
      const yb = top + 6 + Math.pow(k / 10, 1.6) * (AH - top - 6);
      g.strokeStyle = k % 2 ? CYAN : PINK; g.globalAlpha = 0.35 + 0.6 * (k / 10); g.lineWidth = 1 + k * 0.12;
      g.beginPath();
      for (let px = 0; px <= AW; px += 6) {
        const yy = yb - (18 + k * 3) * Math.max(0, Math.sin(px / 140 + k * 0.7 + phase) * Math.sin(px / 61 + k - phase * 0.6));
        px ? g.lineTo(px, yy) : g.moveTo(px, yy);
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  function logo(cx, cy, s, alpha = 1) {   // un soleil posé sur trois lignes d'horizon
    if (alpha <= 0) return;
    g.save(); g.globalAlpha = alpha;
    g.fillStyle = grad(0, cy - 16 * s, 0, cy, [[0, GOLD], [1, PINK]]);
    g.beginPath(); g.arc(cx, cy, 15 * s, Math.PI, 0); g.fill();
    [[0, 22], [6, 17], [11, 11]].forEach(([dy, w]) => { g.fillStyle = dy ? CYAN : '#FFFFFF'; g.fillRect(cx - w * s, cy + dy * s, w * 2 * s, 2.2 * s); });
    g.restore();
  }
  function brand(cx, cy, size, alpha = 1, color = '#FFFFFF') {
    logo(cx, cy - size * 1.15, size / 26, alpha);
    txt(T.brand, cx + size * 0.18, cy, { font: `300 ${size}px ${SANS}`, color, align: 'center', spacing: size * 0.45, alpha });
  }
  function disc(cx, cy, r, c1, c2, f) {
    const s = g.createRadialGradient(cx - r * 0.45, cy - r * 0.45, r * 0.05, cx, cy, r * 1.05); s.addColorStop(0, c1); s.addColorStop(1, c2);
    g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = s; g.fill(); g.clip();
    if (f === 'b') for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(0,0,0,${0.05 + (i % 2) * 0.07})`; g.fillRect(cx - r, cy - r + i * r * 0.3, r * 2, r * 0.15); }
    g.restore();
    if (f === 'r') { g.save(); g.strokeStyle = '#E7D7FF'; g.lineWidth = Math.max(1.5, r * 0.1); g.globalAlpha = 0.75; g.beginPath(); g.ellipse(cx, cy, r * 1.75, r * 0.42, -0.25, 0, Math.PI * 2); g.stroke(); g.restore(); }
  }
  function rows(list, px, py, w, step, lt, t0, valueColor = '#FFFFFF') {
    list.forEach(([k, v], i) => {
      const al = ease((lt - t0 - i * 0.35) / 0.6), yy = py + i * step;
      g.globalAlpha = al * 0.18; g.fillStyle = CREAM; g.fillRect(px, yy + 9, w * al, 1); g.globalAlpha = 1;
      txt(k, px, yy, { font: `500 9px ${SANS}`, color: CREAM, spacing: 1.5, alpha: al * 0.75 });
      txt(v, px + w, yy, { font: `600 12px ${SANS}`, color: valueColor, align: 'right', alpha: al });
    });
  }

  const SHOTS = {
    ouverture(lt) {
      g.fillStyle = grad(0, 0, 0, 250, SUNSET); g.fillRect(0, 0, AW, 250);
      stars(120);
      sun(430, 236 + 40 * (1 - ease(lt / 5)), 92);
      contours(236, lt * 0.35);
      brand(430, 128, 40, ease((lt - 1.2) / 1.4));
      txt(T.tagline, 430, 176, { font: `italic 22px ${SERIF}`, color: CREAM, align: 'center', alpha: ease((lt - 3) / 1.2) });
    },
    voisines(lt) {
      g.fillStyle = grad(0, 0, 0, AH, [[0, '#120626'], [1, '#2A0C3E']]); g.fillRect(0, 0, AW, AH);
      stars();
      const cx = 255, cy = 215, tilt = -0.12, ct = Math.cos(tilt), st = Math.sin(tilt);
      sun(cx, cy, 14, 0);
      let shown = 0;
      neighbors.forEach((id, i) => {
        const rx = 44 + i * 24, ry = rx * 0.36;
        g.save(); g.strokeStyle = i % 2 ? 'rgba(63,230,255,.35)' : 'rgba(255,79,184,.35)'; g.lineWidth = 1;
        g.beginPath(); g.ellipse(cx, cy, rx, ry, tilt, 0, Math.PI * 2); g.stroke(); g.restore();
        const t0 = 0.5 + i * 1.3;
        if (lt < t0) return;
        shown++;
        const ang = 0.5 + i * 0.83 + lt * 0.12 * (1.4 - i / 8);
        const px = cx + Math.cos(ang) * rx * ct - Math.sin(ang) * ry * st, py = cy + Math.cos(ang) * rx * st + Math.sin(ang) * ry * ct;
        const [c1, c2, f] = LOOK[id], pop = ease((lt - t0) / 0.4);
        disc(px, py, (6 + (i % 3) * 2.5) * pop, c1, c2, f);
        const al = ease((lt - t0 - 0.15) / 0.5);
        g.save(); g.globalAlpha = al; g.strokeStyle = GOLD; g.lineWidth = 1;
        g.beginPath(); g.moveTo(px + 8, py - 6); g.lineTo(px + 22, py - 22); g.lineTo(px + 78, py - 22); g.stroke(); g.restore();
        txt(T.names[id].toUpperCase(), px + 24, py - 27, { font: `600 9px ${SANS}`, color: GOLD, spacing: 1.5, alpha: al });
        txt(T.exploited, px + 24, py - 12, { font: `500 8px ${SANS}`, color: CREAM, spacing: 1, alpha: al * 0.7 });
      });
      txt(T.thanks, 560, 96, { font: `italic 30px ${SERIF}`, color: CREAM, alpha: ease((lt - 0.2) / 1) });
      g.save(); g.font = `200 76px ${SANS}`; g.fillStyle = grad(0, 120, 0, 190, [[0, GOLD], [1, PINK]]); g.shadowColor = PINK; g.shadowBlur = 14;
      g.globalAlpha = ease(lt / 0.8); g.fillText(`${shown} / 8`, 556, 186); g.restore();
      txt(T.exploitedCount, 560, 212, { font: `600 10px ${SANS}`, color: CYAN, spacing: 2.5, alpha: ease((lt - 1) / 1) });
      rows(T.systemRows, 560, 252, 240, 32, lt, 9.6);
      logo(572, 362, 0.55); txt(T.brand, 588, 366, { font: `400 10px ${SANS}`, color: CREAM, spacing: 5 });
    },
    eldorado(lt) {
      g.fillStyle = CREAM; g.fillRect(0, 0, AW, AH);
      g.fillStyle = grad(0, 0, AW, 0, [[0, 'rgba(255,79,184,.10)'], [1, 'rgba(255,200,87,.10)']]); g.fillRect(0, 0, AW, AH);
      const cx = 575, cy = 198, R = 158, z = 1 + lt * 0.012; // la fenêtre approche doucement
      g.save(); g.translate(cx, cy); g.scale(z, z); g.translate(-cx, -cy);
      g.save(); g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
      g.fillStyle = grad(0, cy - R, 0, cy + 40, [[0, '#7EC8F2'], [0.6, '#FFC9B8'], [1, '#FFE2A8']]); g.fillRect(cx - R, cy - R, 2 * R, 2 * R);
      sun(cx + 52, cy - 22 - lt * 1.2, 30, 0); sun(cx + 96, cy + 2 - lt * 0.8, 15, 0);
      disc(cx - 70, cy - 92, 20, '#FFFFFF', '#D8CFE8');
      g.fillStyle = '#3FA3C7'; g.fillRect(cx - R, cy + 22, 2 * R, 26);
      g.fillStyle = 'rgba(255,255,255,.5)';
      for (let i = 0; i < 7; i++) g.fillRect(cx - 120 + ((i * 40 + lt * 6) % 260), cy + 30 + (i % 2) * 8, 22, 2);
      g.fillStyle = '#6FC28C'; g.beginPath(); g.moveTo(cx - R, cy + 60); g.quadraticCurveTo(cx - 20, cy + 26, cx + R, cy + 70); g.lineTo(cx + R, cy + R); g.lineTo(cx - R, cy + R); g.fill();
      g.fillStyle = '#4FA874'; g.beginPath(); g.moveTo(cx - R, cy + 100); g.quadraticCurveTo(cx + 40, cy + 70, cx + R, cy + 110); g.lineTo(cx + R, cy + R); g.lineTo(cx - R, cy + R); g.fill();
      // Une famille et son chien, à contre-jour, sans scaphandre (le flash de la forêt les montrait en combinaison).
      g.fillStyle = '#21402F';
      const fig = (fx, fy, s) => {
        g.beginPath(); g.arc(fx, fy - 31 * s, 6 * s, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.moveTo(fx - 6 * s, fy - 24 * s); g.quadraticCurveTo(fx, fy - 27 * s, fx + 6 * s, fy - 24 * s); g.lineTo(fx + 8 * s, fy - 6 * s); g.lineTo(fx - 8 * s, fy - 6 * s); g.fill();
        g.fillRect(fx - 5 * s, fy - 7 * s, 3.5 * s, 7 * s); g.fillRect(fx + 1.5 * s, fy - 7 * s, 3.5 * s, 7 * s);
      };
      fig(cx - 40, cy + 72, 1); fig(cx - 21, cy + 71, 0.92); fig(cx - 5, cy + 72, 0.6);
      const wag = Math.sin(lt * 9) * 2;
      g.beginPath(); g.ellipse(cx + 13, cy + 67, 9, 4.5, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(cx + 22, cy + 61, 3.6, 0, Math.PI * 2); g.fill();
      g.fillRect(cx + 7, cy + 69, 2.4, 5); g.fillRect(cx + 17, cy + 69, 2.4, 5);
      g.save(); g.strokeStyle = '#21402F'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx + 4, cy + 65); g.lineTo(cx - 1, cy + 59 + wag); g.stroke(); g.restore();
      g.restore();
      g.lineWidth = 14; g.strokeStyle = grad(cx - R, 0, cx + R, 0, [[0, PINK], [1, GOLD]]); g.beginPath(); g.arc(cx, cy, R + 7, 0, Math.PI * 2); g.stroke();
      g.restore();
      txt(T.breathe, 60, 140, { font: `italic 56px ${SERIF}`, color: INK, alpha: ease((lt - 0.4) / 1) });
      txt(T.breatheSub, 63, 180, { font: `22px ${SERIF}`, color: INK, alpha: ease((lt - 1.8) / 1) });
      txt(T.breatheData, 63, 222, { font: `600 10px ${SANS}`, color: '#C23A86', spacing: 2.2, alpha: ease((lt - 3.2) / 1) });
      txt(T.forKids, 70, 280, { font: `38px ${SCRIPT}`, color: PINK, glow: 10, alpha: ease((lt - 4.6) / 1.2) });
      logo(78, 352, 0.8, ease((lt - 6) / 1)); txt(T.brand, 102, 357, { font: `400 15px ${SANS}`, color: INK, spacing: 6, alpha: ease((lt - 6) / 1) });
    },
    destination(lt) {
      g.fillStyle = grad(0, 0, 0, AH, [[0, '#0B0420'], [1, '#22082E']]); g.fillRect(0, 0, AW, AH);
      stars();
      const cx = 300, cy = 200, r = 130 * (0.92 + 0.08 * ease(lt / 3));
      const s = g.createRadialGradient(cx - 50, cy - 50, 10, cx, cy, r);
      s.addColorStop(0, '#9FE0D2'); s.addColorStop(0.55, '#2F7F8C'); s.addColorStop(1, '#0C2230');
      g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = s; g.fill(); g.clip();
      const sh = lt * 9; // le globe tourne : terres et nuages glissent
      g.fillStyle = 'rgba(120,190,110,.8)';
      for (const [ex, ey, ew, eh, rot] of [[-40, -20, 60, 34, 0.4], [40, 40, 46, 22, -0.3], [-10, 70, 30, 14, 0.1], [-150, 10, 50, 26, 0.2]]) {
        const xx = ((ex + sh + 200) % 400) - 200; g.beginPath(); g.ellipse(cx + xx, cy + ey, ew, eh, rot, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,.4)';
      for (let i = 0; i < 7; i++) { const xx = ((i * 57 + sh * 1.4) % 340) - 170; g.beginPath(); g.ellipse(cx + xx, cy - 90 + i * 27, 34, 5, -0.2, 0, Math.PI * 2); g.fill(); }
      const sd = g.createLinearGradient(cx - r, 0, cx + r, 0); sd.addColorStop(0.65, 'rgba(0,0,0,0)'); sd.addColorStop(1, 'rgba(0,0,0,.75)');
      g.fillStyle = sd; g.fillRect(cx - r, cy - r, r * 2, r * 2); g.restore();
      // Réseau de synthèse par-dessus, au trait
      g.save(); g.strokeStyle = 'rgba(63,230,255,.28)'; g.lineWidth = 1;
      for (let i = 1; i < 6; i++) { const yy = cy - r + (i / 6) * 2 * r, rr = Math.sqrt(r * r - (yy - cy) ** 2); g.beginPath(); g.ellipse(cx, yy, rr, rr * 0.18, 0, 0, Math.PI * 2); g.stroke(); }
      for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(cx, cy, Math.abs(Math.cos(i / 6 * Math.PI + lt * 0.15)) * r, r, 0, 0, Math.PI * 2); g.stroke(); }
      g.restore();
      g.strokeStyle = 'rgba(255,140,200,.55)'; g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, r + 4, 0, Math.PI * 2); g.stroke();
      txt(T.destination, 520, 92, { font: `300 12px ${SANS}`, color: CREAM, spacing: 4, alpha: ease(lt / 0.8) });
      g.font = `200 60px ${SANS}`;
      const ds = Math.min(60, 60 * 290 / g.measureText(T.destName).width); // le nom tient dans la fiche, quelle que soit sa longueur
      txt(T.destName, 518, 152, { font: `200 ${ds}px ${SANS}`, color: '#FFFFFF', alpha: ease((lt - 0.5) / 1) });
      rows(T.destRows, 520, 196, 280, 30, lt, 1.4, GOLD);
      txt(T.destLine, 520, 336, { font: `300 15px ${SANS}`, color: CREAM, alpha: ease((lt - 4.5) / 1) });
      logo(540, 372, 0.6); txt(T.brand, 560, 376, { font: `400 10px ${SANS}`, color: CREAM, spacing: 4 });
    },
    // freeze : l'image arrêtée de la fissure, les coordonnées encadrées dans les petites lignes.
    packshot(lt, freeze = false) {
      g.fillStyle = grad(0, 0, 0, AH, [[0, '#120626'], [0.55, '#5A1A6E'], [0.85, '#E2457A'], [1, '#FFA85C']]); g.fillRect(0, 0, AW, AH);
      stars(200);
      sun(430, 330 + 30 * (1 - ease(lt / 3)), 120, 3);
      brand(430, 112, 44, ease(lt / 1.2));
      const pass = ease((lt - 1) / 1.1);
      g.save(); g.translate(430, 222 + 60 * (1 - pass)); g.globalAlpha = pass;
      g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 18; g.fillStyle = CREAM; g.fillRect(-230, -50, 460, 100); g.shadowBlur = 0;
      g.fillStyle = grad(-230, 0, 230, 0, [[0, PINK], [1, GOLD]]); g.fillRect(-230, -50, 8, 100);
      g.setLineDash([4, 5]); g.strokeStyle = '#B9A8C9'; g.beginPath(); g.moveTo(110, -50); g.lineTo(110, 50); g.stroke(); g.setLineDash([]);
      T.pass.forEach(([k, v], i) => {
        txt(k, -200 + i * 105, -14, { font: `600 9px ${SANS}`, color: '#8A6FA0', spacing: 2, alpha: pass });
        txt(v, -200 + i * 105, 16, { font: `500 24px ${SANS}`, color: INK, alpha: pass });
      });
      T.oneWay.forEach((w, i) => txt(w, 170, -6 + i * 18, { font: `600 11px ${SANS}`, color: '#C23A86', align: 'center', spacing: 3, alpha: pass }));
      g.restore();
      // Petites lignes qui défilent : la destination réelle, en tout petit.
      g.fillStyle = 'rgba(10,4,20,.6)'; g.fillRect(0, 370, AW, 30);
      const FINE = 'bold 13px Courier, monospace';
      g.font = FINE;
      const fx = AW - Math.max(0, lt - 3) * 110;
      txt(T.fine, fx, 390, { font: FINE, color: '#F4EEFF' });
      if (freeze) {
        const x0 = fx + g.measureText(T.fine.slice(0, T.fine.indexOf(T.coords))).width, w = g.measureText(T.coords).width;
        g.strokeStyle = CYAN; g.lineWidth = 1.5; g.shadowColor = CYAN; g.shadowBlur = 8;
        g.strokeRect(x0 - 4, 374, w + 8, 22); g.shadowBlur = 0;
      }
    },
  };

  return {
    canvas,
    // osd : 'play' | 'pause' | null
    draw(shot, lt, { freeze = false, osd = 'play' } = {}) {
      g.setTransform(k, 0, 0, k, 0, 0);
      g.clearRect(0, 0, AW, AH);
      SHOTS[shot](lt, freeze);
      if (osd) txt(osd === 'pause' ? T.pause : T.play, 22, 32, { font: `600 13px ${SANS}`, color: 'rgba(255,255,255,.8)', spacing: 2 });
    },
  };
}
