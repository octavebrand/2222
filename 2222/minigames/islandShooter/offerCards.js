// Offrande à l'écran (choisie le 25/10 sur la board des objets : « choix à l'écran ») : en fin de
// vague, le jeu se fige et deux ou trois cartes montent. Chacune montre la sonde habillée de
// l'objet (costumes.js), son nom et sa phrase ; la carte voilée ne montre qu'un « ? », le pacte
// affiche son prix. Remplace les socles, qu'on prenait sans le vouloir en courant dessus.
// Souris : clic. Clavier : 1/2/3, ou ←/→ puis Entrée/Espace. Manette : menu de player.js (id
// 'offer-cards' : croix ou stick, A).
import * as THREE from 'three';
import { dress, disposeTree } from './costumes.js';
import { playHoverClick } from '../../audio/sfx.js';
import { ISLAND_SHOOTER as T } from '../../dialogues.js';

const VIEW = 240;
let _el = null, _cards = [], _sel = 0, _raf = 0, _picked = false, _onPick = null;
let _r = null, _scene = null, _cam = null;

// Un seul contexte WebGL pour toutes les cartes, gardé d'une offrande à l'autre.
function _ensureRenderer() {
  if (_r) return;
  _r = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  _r.setPixelRatio(1); _r.setSize(VIEW, VIEW, false);
  _scene = new THREE.Scene();
  _scene.add(new THREE.HemisphereLight(0xFFFFFF, 0x303060, 1.1));
  const d = new THREE.DirectionalLight(0xFFFFFF, 1.3); d.position.set(2, 4, 3); _scene.add(d);
  // Vue de dos et d'un peu au-dessus, comme en jeu, plus serrée que la board : les cartes sont petites.
  _cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  _cam.position.set(0, Math.sin(0.33) * 6.2 + 0.45, Math.cos(0.33) * 6.2); _cam.lookAt(0, 0.45, 0);
}

function _style() {
  if (document.getElementById('offer-cards-style')) return;
  const st = document.createElement('style');
  st.id = 'offer-cards-style';
  st.textContent = `
    #offer-cards { position:fixed; inset:0; z-index:62; display:flex; flex-direction:column; align-items:center; justify-content:center;
      gap:48px; background:rgba(5,6,18,.6); font-family:monospace; color:#EEF0FF; opacity:0; transition:opacity .25s; }
    #offer-cards.on { opacity:1; }
    #offer-cards .oc-title { font-size:15px; letter-spacing:.4em; padding-left:.4em; color:#FFE14D; text-shadow:0 0 12px rgba(255,225,77,.5); }
    #offer-cards .oc-row { display:flex; gap:18px; flex-wrap:wrap; justify-content:center; padding:0 16px; }
    #offer-cards .oc-card { position:relative; width:230px; padding:12px 12px 16px; border-radius:12px; background:rgba(20,23,58,.94); color:inherit; font:inherit;
      border:2px solid var(--oc, #2C3170); cursor:pointer; display:flex; flex-direction:column; align-items:center; gap:8px; text-align:center;
      transform:translateY(60px); opacity:0; outline:none !important;
      transition:transform .35s cubic-bezier(.2,1.4,.4,1), opacity .25s, filter .2s, box-shadow .15s, background .15s; }
    /* Choix bien lisible (retour du 12/11, le liseré seul ne se voyait pas) : la carte choisie monte,
       grossit, s'éclaire et porte une flèche ; les autres s'éteignent. Les !important passent devant
       le liseré doré que la nav manette (player.js) pose en style inline. */
    #offer-cards.on .oc-card { transform:scale(.92); opacity:.6; filter:saturate(.5) brightness(.75); box-shadow:none !important; }
    #offer-cards.on .oc-card.sel { transform:translateY(-16px) scale(1.1); opacity:1; filter:none; border-width:3px; background:rgba(34,38,92,.98);
      box-shadow:0 0 0 3px #FFF, 0 0 0 7px var(--oc), 0 0 46px var(--oc), 0 0 90px var(--oc) !important; }
    #offer-cards .oc-card.sel::before { content:'▼'; position:absolute; top:-34px; left:50%; font-size:24px; color:#FFF;
      text-shadow:0 0 10px var(--oc), 0 0 22px var(--oc); animation:oc-bob .6s ease-in-out infinite alternate; }
    @keyframes oc-bob { from { transform:translate(-50%, -4px); } to { transform:translate(-50%, 4px); } }
    #offer-cards .oc-card.sel .oc-name { color:#FFF; text-shadow:0 0 10px var(--oc); }
    #offer-cards.on .oc-card.gone { opacity:0; transform:translateY(40px) scale(.9); }
    #offer-cards.on .oc-card.won { transform:translateY(-16px) scale(1.18); }
    #offer-cards canvas { width:200px; height:200px; border-radius:8px; background:radial-gradient(circle at 50% 45%, #232866, #0E1030 70%); }
    #offer-cards .oc-q { width:200px; height:200px; border-radius:8px; display:grid; place-items:center; font-size:96px; color:#E8D6FF;
      text-shadow:0 0 18px #B67CFF; background:radial-gradient(circle at 50% 45%, #3A2A5A, #120A22 70%); }
    #offer-cards .oc-name { font-size:15px; letter-spacing:.1em; color:var(--oc); }
    #offer-cards .oc-desc { font-size:11px; line-height:1.5; opacity:.9; }
    #offer-cards .oc-cost { font-size:11px; letter-spacing:.08em; color:#FF5577; }
    #offer-cards .oc-key { font-size:10px; opacity:.5; }
    #offer-cards .oc-hint { font-size:11px; letter-spacing:.15em; opacity:.6; }
  `;
  document.head.appendChild(st);
}

// slots : [{ id, kind ('normal' | 'veiled' | 'pact'), col (css) }]. onPick(i) au choix.
export function openCards(slots, onPick) {
  closeCards();
  _style(); _ensureRenderer();
  _onPick = onPick; _picked = false; _sel = 0;
  _el = document.createElement('div');
  _el.id = 'offer-cards';
  _el.innerHTML = `<div class="oc-title">${T.offerTitle}</div><div class="oc-row"></div><div class="oc-hint">${T.offerHint}</div>`;
  const row = _el.querySelector('.oc-row');
  _cards = slots.map((s, i) => {
    const veiled = s.kind === 'veiled', b = document.createElement('button');
    b.className = 'oc-card'; b.type = 'button';
    b.style.setProperty('--oc', veiled ? '#B67CFF' : s.kind === 'pact' ? '#FF5577' : s.col);
    b.style.transitionDelay = `${i * 0.08}s`;
    b.innerHTML = `${veiled ? '<div class="oc-q">?</div>' : `<canvas width="${VIEW}" height="${VIEW}"></canvas>`}
      <div class="oc-name">${veiled ? T.veiledName : T.items[s.id].name}</div>
      <div class="oc-desc">${veiled ? T.veiledDesc : T.items[s.id].desc}</div>
      ${s.kind === 'pact' ? `<div class="oc-cost">${T.pactCost}</div>` : ''}
      <div class="oc-key">${i + 1}</div>`;
    b.addEventListener('mouseenter', () => _select(i));
    b.addEventListener('gp-focus', () => _select(i));
    b.addEventListener('click', () => _pick(i));
    row.appendChild(b);
    return { b, ctx: veiled ? null : b.querySelector('canvas').getContext('2d'), d: veiled ? null : dress([s.id]) };
  });
  document.body.appendChild(_el);
  _select(0, true);
  window.addEventListener('keydown', _onKey, true);
  requestAnimationFrame(() => _el?.classList.add('on'));
  // Le décalage de la montée ne doit pas retarder les changements de choix ensuite.
  const cards = _cards;
  setTimeout(() => cards.forEach(c => { c.b.style.transitionDelay = ''; }), 600);
  const t0 = performance.now();
  const frame = now => {
    if (!_el) return;
    const t = (now - t0) / 1000, beat = Math.pow(1 - ((t * 2) % 1), 3);
    _cards.forEach((c, k) => {
      if (!c.d) return;
      c.d.tick(t, beat);
      c.d.g.rotation.y = Math.sin(t * 0.6 + k) * 0.5;
      _scene.add(c.d.g); _r.render(_scene, _cam); _scene.remove(c.d.g);
      c.ctx.clearRect(0, 0, VIEW, VIEW); c.ctx.drawImage(_r.domElement, 0, 0);
    });
    _raf = requestAnimationFrame(frame);
  };
  _raf = requestAnimationFrame(frame);
}

export function cardsOpen() { return !!_el; }

function _select(i, quiet = false) {
  if (!_cards[i] || _picked) return;
  if (i !== _sel && !quiet) playHoverClick();
  _sel = i;
  _cards.forEach((c, k) => c.b.classList.toggle('sel', k === i));
}

function _pick(i) {
  if (_picked || !_cards[i]) return;
  _picked = true;
  _cards.forEach((c, k) => c.b.classList.add(k === i ? 'won' : 'gone'));
  // Appelé tout de suite, dans le geste du joueur : le mode de tir peut y redemander la souris.
  const cb = _onPick;
  _onPick = null;
  cb?.(i);
  setTimeout(closeCards, 260);
}

function _onKey(e) {
  if (!_el) return;
  const n = _cards.length, k = e.code;
  if (/^Digit[1-3]$/.test(k) && +k.slice(5) <= n) _pick(+k.slice(5) - 1);
  else if (k === 'ArrowLeft' || k === 'KeyA' || k === 'KeyQ') _select((_sel - 1 + n) % n);
  else if (k === 'ArrowRight' || k === 'KeyD') _select((_sel + 1) % n);
  else if (k === 'Enter' || k === 'Space') _pick(_sel);
  else return;
  e.preventDefault(); e.stopPropagation();
}

export function closeCards() {
  if (!_el) return;
  cancelAnimationFrame(_raf);
  window.removeEventListener('keydown', _onKey, true);
  for (const c of _cards) if (c.d) disposeTree(c.d.g);
  _cards = [];
  _el.remove(); _el = null;
}
