// Les pubs de l'écran géant de la ville (cityLook.js) : quatre petits films dessinés en aplats dans un canevas de 176 × 102,
// joués à la suite. Muettes, sauf au dernier plan (textes PUBS, dialogues/city.js).
import * as THREE from 'three';
import { PUBS } from '../dialogues.js';

const TAU = Math.PI * 2,
  mix = THREE.MathUtils.lerp;
const SW = 176,
  SH = 102;
const SCALE = 4,
  FPS = 12;
const FONT = '"M PLUS Rounded 1c","Hiragino Maru Gothic ProN",sans-serif';

let sx = null; // contexte du canevas, posé par makeAds
let _round = false; // vrai rond (visages) ; sinon les disques sont taillés à sept ou neuf côtés

function disc(x, y, r, c, ry = r) {
  sx.fillStyle = c;
  sx.beginPath();
  if (_round) sx.ellipse(x, y, r, ry, 0, 0, TAU);
  else {
    const n = r > 14 ? 9 : 7;
    for (let i = 0; i < n; i++) sx.lineTo(x + Math.cos((i / n) * TAU + r) * r, y + Math.sin((i / n) * TAU + r) * ry);
  }
  sx.fill();
}
const cl01 = v => Math.max(0, Math.min(1, v)),
  eo = v => 1 - Math.pow(1 - cl01(v), 3),
  pop = v => (v <= 0 ? 0 : v >= 1 ? 1 : 1 + 2.7 * Math.pow(v - 1, 3) + 1.7 * Math.pow(v - 1, 2));
const pg = (P, c) => {
    sx.fillStyle = c;
    sx.beginPath();
    P.forEach(p => sx.lineTo(p[0], p[1]));
    sx.closePath();
    sx.fill();
  },
  bx = (x, y, w, h, c) => {
    sx.fillStyle = c;
    sx.fillRect(x, y, w, h);
  };
const tx = (s, x, y, z, c, a = 'left', sh, mw = 999) => {
  sx.font = `800 ${z}px ${FONT}`;
  sx.textAlign = a;
  sx.textBaseline = 'middle';
  if (sh) {
    sx.fillStyle = sh;
    sx.fillText(s, x + z * 0.07, y + z * 0.09, mw);
  }
  sx.fillStyle = c;
  sx.fillText(s, x, y, mw);
};
const at2 = (x, y, r, k, fn) => {
  sx.save();
  sx.translate(x, y);
  sx.rotate(r);
  sx.scale(k, k);
  fn();
  sx.restore();
};
const rays = (x, y, a, b, r, n = 11) => {
  bx(0, 0, SW, SH, a);
  for (let i = 0; i < n; i++) {
    const w = r + (i / n) * TAU,
      e = (TAU / n) * 0.5;
    pg(
      [
        [x, y],
        [x + Math.cos(w) * 190, y + Math.sin(w) * 190],
        [x + Math.cos(w + e) * 190, y + Math.sin(w + e) * 190],
      ],
      b,
    );
  }
};
// La créature, avec des humeurs : yeux (ouverts, fermes, contents), bouche ouverte de 0 à 1, pattes qui marchent ou non.
function mign(x, y, s, o = {}) {
  const { eye = 'ouverts', mouth = 0, sq = 0, t = 0, walk = 0, look = 0 } = o;
  _round = true;
  const w = s * (1 + sq * 0.2),
    h = s * 0.88 * (1 - sq * 0.22);
  y += s * 0.88 - h;
  for (let i = 0; i < 3; i++) disc(x + (i - 1) * s * 0.5 + Math.sin(t * 6 + i * 2) * s * 0.1 * walk, y + h + s * 0.06 + (i % 2) * s * 0.08, s * 0.32, '#e2cde8', s * 0.2);
  disc(x, y, w, '#fff6fb', h);
  const bl = eye === 'ouverts' && Math.sin(t * 0.9 + 1) > 0.985;
  for (const q of [-0.34, 0.34]) {
    const ex = x + (q + look * 0.14) * w,
      ey = y - h * 0.1;
    if (eye === 'ouverts' && !bl) {
      disc(ex, ey, s * 0.2, '#1b1530', s * 0.22);
      disc(ex + s * 0.06, ey - s * 0.08, s * 0.07, '#fff');
    } else {
      sx.strokeStyle = '#1b1530';
      sx.lineWidth = s * 0.09;
      sx.lineCap = 'round';
      sx.beginPath();
      if (eye === 'contents') sx.arc(ex, ey + s * 0.08, s * 0.17, Math.PI * 1.1, Math.PI * 1.9);
      else sx.arc(ex, ey - s * 0.08, s * 0.17, Math.PI * 0.1, Math.PI * 0.9);
      sx.stroke();
    }
  }
  for (const q of [-0.68, 0.68]) disc(x + (q + look * 0.08) * w, y + h * 0.2, s * 0.13, '#ff9fb6', s * 0.09);
  if (mouth > 0.02) {
    disc(x + look * 0.14 * w, y + h * 0.34, s * 0.24, '#5a1030', s * 0.3 * mouth);
    if (mouth > 0.4) disc(x + look * 0.14 * w, y + h * 0.34 + s * 0.15 * mouth, s * 0.13, '#ff6a8a', s * 0.1 * mouth);
  }
  _round = false;
}
const stick = (L, W) => {
  const a = L / 2,
    b = W / 2,
    c = W * 0.2;
  pg(
    [
      [-a + c, -b],
      [a - c, -b],
      [a, -b + c],
      [a, b - c],
      [a - c, b],
      [-a + c, b],
      [-a, b - c],
      [-a, -b + c],
    ],
    '#fff1e6',
  );
  pg(
    [
      [-a + c, -b],
      [a - c, -b],
      [a, -b + c],
      [a, -b * 0.1],
      [-a, -b * 0.1],
      [-a, -b + c],
    ],
    '#ff4a2a',
  );
  pg(
    [
      [-a + c, -b],
      [a - c, -b],
      [a - c * 0.5, -b + c * 0.5],
      [-a + c * 0.5, -b + c * 0.5],
    ],
    '#ff8a5e',
  );
  bx(-a, b * 0.28, L, W * 0.045, '#ffd3c0');
  bx(-a, b * 0.62, L, W * 0.045, '#ffd3c0');
};
const chops = L => {
  pg(
    [
      [-6, -L],
      [-3, -L],
      [-1, 4],
      [-2, 4],
    ],
    '#7a1f2e',
  );
  pg(
    [
      [4, -L],
      [7, -L],
      [3, 4],
      [2, 4],
    ],
    '#a02a3a',
  );
};
// Le Directeur de course, en pantin : on place les hanches, les mains et les pieds, les coudes et les genoux suivent.
const NOIR = '#0a0b1e',
  CY = '#00ffff',
  seg = (a, b, w, c) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      x = (b[0] - a[0]) / l,
      y = (b[1] - a[1]) / l,
      e = w * 0.35;
    pg(
      [
        [a[0] - x * e - y * w, a[1] - y * e + x * w],
        [b[0] + x * e - y * w, b[1] + y * e + x * w],
        [b[0] + x * e + y * w, b[1] + y * e - x * w],
        [a[0] - x * e + y * w, a[1] - y * e - x * w],
      ],
      c,
    );
  };
const bend = (a, h, l, s) => {
  let x = h[0] - a[0],
    y = h[1] - a[1],
    d = Math.hypot(x, y) || 1;
  const m = Math.min(d, l * 2 - 0.2);
  x /= d;
  y /= d;
  const o = Math.sqrt(l * l - (m * m) / 4) * s;
  return [
    [a[0] + (x * m) / 2 - y * o, a[1] + (y * m) / 2 + x * o],
    [a[0] + x * m, a[1] + y * m],
  ];
};
const membre = (a, h, l, s, w) => {
  const [j, e] = bend(a, h, l, s);
  seg(a, j, w + 1.1, CY);
  seg(j, e, w + 1.1, CY);
  seg(a, j, w, NOIR);
  seg(j, e, w, NOIR);
  return [j, e];
};
const ob = (x, y, w, h, c) => {
  bx(x - 1.1, y - 1.1, w + 2.2, h + 2.2, c);
  bx(x, y, w, h, NOIR);
};
// pose : hanches x, y, buste penché, tête, main gauche, main droite, pieds (x, levé)
function boss(x, y, k, p, turn) {
  at2(x, y, 0, k, () => {
    sx.scale(turn, 1);
    const [hx, hy, le, hd, lx, ly, rx, ry, fl, ul, fr, ur] = p,
      H = [hx, -21 + hy];
    for (const [s, f, u] of [
      [-1, fl, ul],
      [1, fr, ur],
    ]) {
      const [j, e] = membre([H[0] + s * 4.6, H[1]], [f, -3 - u], 10.6, s * -1, 3.1);
      seg([j[0] + s * 1.6, j[1] + 1], [e[0] + s * 1.6, e[1] - 1], 0.5, CY);
      ob(e[0] - 3.6 + s * 0.8, e[1] + 0.4, 7.4, 3, CY);
    }
    at2(H[0], H[1], le, 1, () => {
      ob(-8.6, -21, 17.2, 22, '#b030ff');
      bx(-8.6, -16.4, 17.2, 1.5, CY);
      bx(2.6, -12, 4.4, 2.6, '#a020ff');
      at2(0, -22.5, hd, 1, () => {
        ob(-8, -16.5, 16, 16, CY);
        bx(-1.6, -18.6, 3.2, 2, '#2a2a50');
        bx(-6.4, -10.2, 12.8, 3.4, CY);
      });
      for (const [s, mx, my] of [
        [-1, lx, ly],
        [1, rx, ry],
      ]) {
        const S0 = [s * 12.2, -18],
          [j, e] = membre(S0, [S0[0] + mx, S0[1] + my], 10.4, s * (my < 0 ? 1 : -1), 2.5);
        ob(S0[0] - 3.8, S0[1] - 3.6, 7.6, 6, CY);
        if (s > 0) {
          const l = Math.hypot(e[0] - j[0], e[1] - j[1]) || 1,
            d = [(e[0] - j[0]) / l, (e[1] - j[1]) / l],
            T1 = [e[0] + d[0] * 15, e[1] + d[1] * 15];
          seg(e, T1, 0.8, '#4a4a86');
          disc(T1[0], T1[1], 2.3, CY);
        }
      }
    });
  });
}
const PAS = [
  [-5, 2, -0.07, 0.14, -4, 17, 13, 3, -10, 0, 8, 4],
  [5, 2, 0.07, -0.14, -13, 3, 4, 17, -8, 4, 10, 0],
  [-5, 2, -0.07, 0.14, -4, 17, 13, 3, -10, 0, 8, 4],
  [5, 2, 0.07, -0.14, -13, 3, 4, 17, -8, 4, 10, 0],
  [4, 3, 0.12, -0.2, -1, 15, 13, -16, -12, 0, 11, 0],
  [-4, 4, -0.1, 0.22, -1, 15, -9, 13, -12, 0, 10, 0],
  [4, 3, 0.12, -0.2, -1, 15, 13, -16, -12, 0, 11, 0],
  [-4, 4, -0.1, 0.22, -1, 15, -9, 13, -12, 0, 10, 0],
  [0, 1, 0, 0, -11, -14, 11, 14, -7, 0, 7, 0],
  [0, 4, 0, 0.12, -11, 14, 11, -14, -9, 0, 9, 0],
  [0, 1, 0, 0, -11, -14, 11, 14, -7, 0, 7, 0],
  [0, 0, 0, 0, -9, 12, 9, 12, -4, 0, 4, 0],
  [0, 0, 0, 0, -9, 12, 9, 12, -4, 0, 4, 0],
  [0, 6, 0, 0, -13, -9, 13, -9, -14, 0, 14, 0],
  [-6, 3, -0.12, 0.1, -12, 12, 14, -12, -9, 0, 10, 5],
  [6, 3, 0.12, -0.1, -14, -12, 12, 12, -10, 5, 9, 0],
  [-6, 3, -0.12, 0.1, -12, 12, 14, -12, -9, 0, 10, 5],
  [2, 4, 0.1, -0.18, -1, 15, 11, -17, -14, 0, 13, 0],
];
const SALUT = [
  [-2, 1, -0.05, 0.1, -1, 15, 9, -17, -7, 0, 7, 0],
  [2, 2, 0.05, -0.1, -1, 15, 15, -12, -7, 0, 7, 0],
];
const dance = (b, end) => {
  const L0 = end ? SALUT : PAS,
    g = i => L0[end ? i % 2 : Math.min(i, L0.length - 1)],
    i = Math.floor(b),
    k = eo((b - i) * 1.7),
    a = g(Math.max(0, i - 1)),
    c = g(i);
  return c.map((v, n) => a[n] + (v - a[n]) * k);
};
const PUB = {
  surimi: [
    13.5,
    (q, t) => {
      const T0 = PUBS.surimi;
      if (q < 4) {
        bx(0, 0, SW, SH, '#0f8a8c');
        sx.save();
        sx.translate(0, 7);
        bx(82, -10, 12, 12, '#c9b8ff');
        pg(
          [
            [0, 0],
            [176, 0],
            [176, 26],
            [0, 38],
          ],
          '#0b7478',
        );
        bx(0, -8, SW, 9, '#0b7478');
        const per = 1,
          ph = q % per,
          dn = ph < 0.16 ? eo(ph / 0.16) : ph < 0.3 ? 1 : 1 - eo((ph - 0.3) / 0.4);
        for (let i = -1; i < 7; i++) {
          const x = 88 + (i - 3) * 40 + (ph < 0.3 ? 0 : eo((ph - 0.3) / 0.6) * 40);
          at2(x, 66, 0, 1, () => {
            if (x < 87) {
              bx(-9, -9, 18, 17, '#fff1e6');
              bx(-9, -9, 18, 3, '#ffffff');
            } else if (x > 89 || ph > 0.14) stick(28, 15);
            else bx(-9, -9, 18, 17, '#fff1e6');
          });
        }
        bx(0, 74, SW, 10, '#3a1a5e');
        for (let i = -1; i < 12; i++) bx(i * 18 + ((ph < 0.3 ? 0 : eo((ph - 0.3) / 0.6) * 40) % 18), 76, 9, 3, '#6a3aa0');
        bx(0, 84, SW, 18, '#26104a');
        bx(82, 0, 12, 24 + dn * 14, '#c9b8ff');
        bx(68, 22 + dn * 14, 40, 20, '#7a3cff');
        bx(68, 22 + dn * 14, 40, 5, '#9a6aff');
        bx(68, 40 + dn * 14, 40, 3, '#ff4a2a');
        if (ph > 0.14 && ph < 0.34)
          for (const s of [-1, 1])
            for (let k = 0; k < 3; k++) {
              const d = 24 + (ph - 0.14) * 50;
              pg(
                [
                  [88 + s * d, 60 - k * 7],
                  [88 + s * (d + 9), 58 - k * 10],
                  [88 + s * d, 63 - k * 7],
                ],
                '#ffe08a',
              );
            }
        sx.restore();
      } else if (q < 8.2) {
        const u = q - 4,
          bite = 1.9;
        rays(88, 66, '#ffc53d', '#ffb01f', t * 0.12);
        const eat = u > bite && u < 3.3,
          ch = eat ? Math.sin((u - bite) * 15) : 0;
        mign(88, 56, 27, {
          t,
          eye: u > bite ? 'contents' : 'ouverts',
          mouth: u < bite ? cl01((u - 0.7) * 2.2) : eat ? Math.abs(ch) * 0.28 : 0,
          sq: eat ? 0.25 * Math.abs(ch) : 0,
        });
        if (u < bite + 0.5) {
          const y = u < bite ? mix(-34, 52, eo(u / 1.7)) : 52 - (u - bite) * 170;
          at2(88, y, 0.1, 1, () => {
            chops(90);
            if (u < bite) at2(0, 3, -0.1 + 1.57, 1, () => stick(27, 11));
          });
        }
        if (u > bite)
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * TAU + 0.3,
              d = 32 + eo((u - bite) * 1.4) * 18,
              z = 5 * (1 - cl01((u - bite - 0.9) * 1.5));
            at2(88 + Math.cos(a) * d * 1.3, 54 + Math.sin(a) * d * 0.75, a, 1, () =>
              pg(
                [
                  [0, -z],
                  [z * 0.35, 0],
                  [0, z],
                  [-z * 0.35, 0],
                ],
                '#fff6e0',
              ),
            );
          }
        if (u > 2.2) tx(T0.delicieux, 88, 94, 9.5, '#7a1f2e', 'center');
      } else {
        const u = q - 8.2;
        rays(88, 48, '#ff4f8b', '#ff3a78', -t * 0.1);
        at2(88, 44, -0.3, 0.6 + 0.4 * pop(u * 2), () => stick(150, 50));
        for (const [s, y, d] of [
          [T0.nom[0], 30, 0],
          [T0.nom[1], 57, 0.18],
        ]) {
          const k = pop((u - 0.25 - d) * 2.6);
          if (k > 0) at2(88, y, 0, k, () => tx(s, 0, 0, 30, '#fff', 'center', '#5a1070'));
        }
        const n = Math.min(4, Math.floor((u - 1) / 0.33) + 1);
        if (n > 0) {
          bx(38, 77, 100, 15, '#5a1070');
          tx(T0.syllabes.slice(0, n).join(''), 47, 84.5, 11, '#ffe08a');
        }
        if (u > 3) {
          const k = 1 + 2.2 * (1 - eo((u - 3) * 5));
          at2(90, 47, -0.17, k, () => {
            bx(-62, -17, 124, 34, '#e01030');
            bx(-59, -14, 118, 28, '#fff6ee');
            tx(T0.tampon, 0, 1, 22, '#e01030', 'center', 0, 108);
          });
        }
      }
    },
  ],
  cocktail: [
    10.5,
    (q, t) => {
      const z = 1 + q * 0.022;
      at2(88, 50, 0, z, () => {
        sx.translate(-88, -50);
        bx(-20, -20, 220, 150, '#141040');
        for (let i = 0; i < 16; i++) bx(((i * 71) % 190) - 8, 4 + Math.floor((i * 7.3) % 6) * 12, 6, 7, ['#ffb45a', '#ff5a90', '#5ad0e0', '#3a2a80'][i % 4]);
        disc(104, 42, 37, '#ff9a3c');
        disc(104, 42, 29, '#ffb04e');
        const tl = q > 4.2 ? 0.1 * eo((q - 4.2) * 1.5) : 0;
        pg(
          [
            [72, 102],
            [78, 70],
            [92, 62],
            [118, 62],
            [132, 70],
            [138, 102],
          ],
          '#33296a',
        );
        pg(
          [
            [96, 62],
            [114, 62],
            [105, 88],
          ],
          '#fff1e6',
        );
        pg(
          [
            [105, 67],
            [96, 62],
            [96, 73],
          ],
          '#e01030',
        );
        pg(
          [
            [105, 67],
            [114, 62],
            [114, 73],
          ],
          '#e01030',
        );
        bx(103, 65, 4, 4, '#ff5a6a');
        at2(105, 60, tl, 1, () => {
          bx(-4, -6, 8, 8, '#4a4378');
          pg(
            [
              [-17, -35],
              [15, -35],
              [18, -32],
              [18, -8],
              [15, -5],
              [-17, -5],
              [-19, -8],
              [-19, -32],
            ],
            '#6a62a4',
          );
          pg(
            [
              [-17, -35],
              [15, -35],
              [18, -32],
              [-19, -32],
            ],
            '#8d86c8',
          );
          bx(-15, -26, 29, 11, '#120c2c');
          const wk = q > 5.5 && q < 5.95;
          bx(-10, wk ? -21 : -23, 6, wk ? 1.5 : 5, '#5af0ff');
          bx(3, -23, 6, 5, '#5af0ff');
          bx(-1, -41, 2, 6, '#8d86c8');
          disc(0, -42, 2.5, '#ff4a2a');
        });
        const up = eo((q - 0.8) * 0.9);
        at2(62, 74 - up * 16, 0.06 * Math.sin(t * 1.3), 1, () => {
          pg(
            [
              [20, 34],
              [6, 14],
              [10, 9],
              [27, 26],
            ],
            '#33296a',
          );
          disc(7, 11, 5, '#8d86c8');
          bx(1.2, 0, 1.8, 22, '#e8f4ff');
          pg(
            [
              [-12, -20],
              [16, -20],
              [2.6, 2],
              [1.4, 2],
            ],
            '#cfe6ff',
          );
          pg(
            [
              [-9, -15],
              [13, -15],
              [2.6, 0],
              [1.4, 0],
            ],
            '#ff5fa0',
          );
          bx(-4, 21, 12, 2, '#e8f4ff');
          disc(9, -21, 3.4, '#ff4a2a');
        });
      });
      if (q > 6.8) {
        const u = q - 6.8;
        rays(40, 60, '#e01030', '#c80d2c', t * 0.08);
        at2(40, 58, -0.12 + Math.sin(t * 1.6) * 0.05, 1.5 * pop(u * 2.4), () => {
          bx(-1, 0, 2, 22, '#e8f4ff');
          pg(
            [
              [-17, -24],
              [17, -24],
              [0.8, 2],
              [-0.8, 2],
            ],
            '#cfe6ff',
          );
          pg(
            [
              [-13.5, -18.5],
              [13.5, -18.5],
              [0.8, 0],
              [-0.8, 0],
            ],
            '#ff7ab8',
          );
          bx(-8, 21, 16, 2.4, '#e8f4ff');
          disc(9, -25, 4.4, '#ffd23f');
        });
        [
          [PUBS.cocktail[0], 23, 15, 0.3],
          [PUBS.cocktail[1], 46, 24, 0.5],
          [PUBS.cocktail[2], 71, 24, 0.62],
        ].forEach(([w, y, z, d], i) => {
          const k = pop((u - d) * 2.8);
          if (k > 0) at2(120, y, 0, k, () => tx(w, 0, 0, z, i ? '#fff' : '#ffd9a0', 'center', '#6a0618', 96));
        });
      }
    },
  ],
  plateau: [
    9,
    (q, t) => {
      sx.save();
      {
        const z = 1 + 9 * Math.pow(cl01((q - 4.9) / 0.7), 3),
          w = cl01((q - 4.9) / 0.5);
        sx.translate(88, 51);
        sx.scale(z, z);
        sx.translate(-88 + w * 4, -51 - w);
      }
      const B0 = ['#fff1e6', '#ffd23f', '#2ac8c0', '#4ad06a', '#ff5fa0', '#e01030', '#4a3cff'];
      B0.forEach((c, i) => bx(i * 25.2, 0, 25.4, SH, c));
      const k = eo(q * 1.6);
      pg(
        [
          [88 - 100 * k, 102],
          [88 - 52 * k, 0],
          [88 + 52 * k, 0],
          [88 + 100 * k, 102],
        ],
        '#4a1a9a',
      );
      disc(88, 100, 60 * k, '#7a3cff', 52 * k);
      const b = Math.sin(t * 5) * 1.5;
      pg(
        [
          [60, 102],
          [65, 80],
          [78, 74],
          [98, 74],
          [111, 80],
          [116, 102],
        ],
        '#ff3a78',
      );
      pg(
        [
          [80, 74],
          [96, 74],
          [88, 92],
        ],
        '#fff1e6',
      );
      bx(86.5, 76, 3, 14, '#1d1836');
      at2(88, 52 + b, Math.sin(t * 2.5) * 0.06, 1, () => {
        bx(-28, -21, 56, 40, '#c8622a');
        bx(-28, -21, 56, 5, '#e8843c');
        bx(-23, -14, 38, 28, '#120c2c');
        bx(-21, -12, 34, 24, '#5af0ff');
        const m = Math.abs(Math.sin(t * 8));
        _round = true;
        disc(-12, -4, 3, '#120c2c', 4);
        disc(4, -4, 3, '#120c2c', 4);
        disc(-4, 6, 7, '#120c2c', 1.4 + m * 3.4);
        _round = false;
        disc(21.5, -7, 3, '#ffd23f');
        disc(21.5, 2, 3, '#ffd23f');
        sx.strokeStyle = '#c9b8ff';
        sx.lineWidth = 1.6;
        sx.beginPath();
        sx.moveTo(-14, -34);
        sx.lineTo(-2, -21);
        sx.lineTo(12, -36);
        sx.stroke();
      });
      const h = Math.sin(t * 3) * 5;
      disc(50, 72 + h, 6, '#fff1e6');
      disc(126, 70 - h, 6, '#fff1e6');
      sx.restore();
      if (q > 5.6) {
        const u = q - 5.6;
        bx(0, 0, SW, SH, '#5af0ff');
        B0.forEach((c, i) => {
          const g = eo(u * 2 - i * 0.06);
          bx(i * 25.2, 0, 25.4, 13 * g, c);
          bx(i * 25.2, SH - 13 * g, 25.4, 13 * g + 1, c);
        });
        for (const [w, y, d] of [
          [PUBS.plateau[0], 37, 0.35],
          [PUBS.plateau[1], 66, 0.53],
        ]) {
          const k = pop((u - d) * 2.6);
          if (k > 0) at2(88, y, 0, k, () => tx(w, 0, 0, 33, '#2a1470', 'center', '#fff1e6'));
        }
      }
    },
  ],
  directeur: [
    12,
    (q, t) => {
      const b = q * 2.1,
        i = Math.floor(b),
        hit = 1 - eo((b - i) * 1.6);
      if (q < 8.6) {
        bx(0, 0, SW, SH, '#1c0a3e');
        disc(88, 46, 43 + hit * 3, '#ff3a78');
        disc(88, 46, 34 + hit * 5, '#ff6a5a');
        const Y = [74, 79, 86.5, 102],
          X = (c, y) => 88 + c * (13 + (y - 74) * 0.52);
        bx(0, 74, SW, 28, '#120628');
        for (let j = 0; j < 3; j++)
          for (let c = -7; c < 7; c++) {
            const h = (((c * 7 + j * 5 + i * 3) % 5) + 5) % 5,
              k = h === 0 ? '#00e5ff' : h === 1 ? '#a020ff' : (c + j) % 2 ? '#2e1466' : '#1e0c48';
            pg(
              [
                [X(c, Y[j]) + 0.5, Y[j] + 0.5],
                [X(c + 1, Y[j]) - 0.5, Y[j] + 0.5],
                [X(c + 1, Y[j + 1]) - 0.7, Y[j + 1] - 0.5],
                [X(c, Y[j + 1]) + 0.7, Y[j + 1] - 0.5],
              ],
              k,
            );
          }
        const spin = b > 11 && b < 13 ? Math.cos((b - 11) * TAU) : 1;
        boss(88, 92, 1.2, dance(b), Math.abs(spin) < 0.12 ? 0.12 : spin);
      } else {
        const u = q - 8.6;
        bx(0, 0, SW, SH, '#a020ff');
        pg(
          [
            [96, 0],
            [176, 0],
            [176, 102],
            [70, 102],
          ],
          '#ff3a78',
        );
        for (let c = -2; c < 24; c++)
          for (let r = 0; r < 2; r++) for (const y of [0, 90]) bx(c * 8 + ((y ? t * 14 : -t * 14) % 16), y + r * 6, 8, 6, (c + r + 40) % 2 ? '#fff6ee' : '#120c2c');
        boss(141, 87, 0.98, dance(b, 1), 1);
        for (const [w, y, d] of [
          [PUBS.directeur[0], 38, 0.25],
          [PUBS.directeur[1], 63, 0.45],
        ]) {
          const k = pop((u - d) * 2.8);
          if (k > 0) at2(60, y, -0.04, k, () => tx(w, 0, 0, 21, '#fff', 'center', '#3a0670', 104));
        }
      }
    },
  ],
};
const SUITE = ['surimi', 'directeur', 'cocktail', 'plateau'],
  TOTAL = SUITE.reduce((s, k) => s + PUB[k][0], 0);

// Entre deux pubs, un rideau de triangles se ferme puis s'ouvre.
function curtain(k) {
  if (k <= 0) return;
  const S = 22;
  for (let j = 0; j < 5; j++)
    for (let i = 0; i < 8; i++)
      for (const s of [0, 1]) {
        const z = cl01(k * 2 - (i + j * 0.6 + s * 0.4) / 11);
        if (z <= 0) continue;
        const x = i * S,
          y = j * S,
          P = s
            ? [
                [x + S, y],
                [x + S, y + S],
                [x, y + S],
              ]
            : [
                [x, y],
                [x + S, y],
                [x, y + S],
              ];
        const mx = (P[0][0] + P[1][0] + P[2][0]) / 3,
          my = (P[0][1] + P[1][1] + P[2][1]) / 3;
        pg(
          P.map(p => [mx + (p[0] - mx) * z * 1.04, my + (p[1] - my) * z * 1.04]),
          (i + j + s) % 2 ? '#2a1470' : '#3c1c90',
        );
      }
}

export function makeAds() {
  const cv = document.createElement('canvas'),
    ctx = cv.getContext('2d');
  cv.width = SW * SCALE;
  cv.height = SH * SCALE;
  ctx.scale(SCALE, SCALE);
  const texture = new THREE.CanvasTexture(cv);
  texture.colorSpace = THREE.SRGBColorSpace;
  let last = -1;
  return {
    texture,
    draw(t) {
      if (t - last < 1 / FPS) return;
      last = t;
      sx = ctx;
      sx.lineCap = 'butt';
      let q = t % TOTAL,
        i = 0;
      while (q >= PUB[SUITE[i]][0]) q -= PUB[SUITE[i++]][0];
      const d = PUB[SUITE[i]][0];
      PUB[SUITE[i]][1](q, t);
      curtain(Math.max(1 - q / 0.5, 1 - (d - q) / 0.5));
      texture.needsUpdate = true;
    },
    dispose() {
      texture.dispose();
    },
  };
}
