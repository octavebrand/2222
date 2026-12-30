// Matériau ou spore reçu, récolté, ramassé : une bulle par sorte, qui saute à l'écran avec son icône, ce qu'on gagne et
// ce qu'on a maintenant. Le même objet repris pendant que sa bulle est là s'y ajoute. Appelé là où le gain se voit
// (pas dans addMaterial : les crédits de l'exploration et du développement n'ont rien à annoncer).
// compact : sur le bord droit et plus petit, pour ne pas gêner la visée en plein combat.
import { MATERIALS, getMaterial, materialIcon } from './inventory.js';
import { playTone } from './audio/sfx.js';
import { INVENTORY } from './dialogues.js';

const LIFE = 3400, GAP = 190;
const NOTES = [523.25, 659.25, 783.99, 987.77, 1174.66];
let _root = null, _compact = null, _nextAt = 0;
const _live = new Map(); // clé → { el, n, timer }
export const isToastShowing = () => _live.size > 0;

function _box(css) {
  const el = document.createElement('div');
  el.className = 'mt-box';
  el.style.cssText = css;
  document.body.appendChild(el);
  return el;
}
function _build() {
  const s = document.createElement('style');
  s.textContent = `
    .mt-box { position: fixed; z-index: 9200; pointer-events: none; display: flex; gap: 14px; }
    .mt { --c: #fff; position: relative; display: flex; align-items: center; gap: 14px; padding: 12px 22px 12px 14px; border-radius: 40px;
      background: rgba(16,20,38,.92); border: 3px solid var(--c); box-shadow: 0 8px 26px rgba(0,0,0,.4); color: #FFF6E0;
      animation: mt-in .55s cubic-bezier(.2,1.7,.4,1) both; transition: opacity .3s, transform .3s; }
    .mt.bye { opacity: 0; transform: translateY(-26px); }
    .mt-ic { position: relative; width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; background: rgba(255,246,224,.12); }
    .mt-ic svg { width: 38px; height: 38px; animation: mt-spin .7s cubic-bezier(.2,1.6,.4,1) both; }
    .mt-ic::after { content: ''; position: absolute; inset: 0; border-radius: 50%; border: 4px solid var(--c); animation: mt-ring .7s ease-out both; }
    .mt-ic i { position: absolute; left: 50%; top: 50%; width: 8px; height: 8px; margin: -4px; border-radius: 50%; background: var(--c); animation: mt-dot .7s ease-out both; }
    .mt b { display: block; font: 700 14px 'Courier New', monospace; white-space: nowrap; }
    .mt small { display: block; margin-top: 7px; font: 10px 'Courier New', monospace; opacity: .6; white-space: nowrap; }
    .mt-n { font: 700 24px 'Courier New', monospace; color: var(--c); white-space: nowrap; }
    .mt.again .mt-n { animation: mt-bump .35s ease-out; }
    .mt-box.compact .mt { transform-origin: right; zoom: .72; }
    @keyframes mt-in { from { opacity: 0; transform: translateY(46px) scale(.4); } to { opacity: 1; transform: none; } }
    @keyframes mt-spin { from { transform: rotate(-160deg) scale(.1); } to { transform: none; } }
    @keyframes mt-ring { from { transform: scale(.6); opacity: 1; } to { transform: scale(2.1); opacity: 0; } }
    @keyframes mt-dot { from { transform: rotate(var(--a)) translateX(10px); } to { transform: rotate(var(--a)) translateX(58px) scale(.1); opacity: 0; } }
    @keyframes mt-bump { 40% { transform: scale(1.5); } }`;
  document.head.appendChild(s);
  _root = _box('left:50%;bottom:25vh;transform:translateX(-50%);flex-wrap:wrap;justify-content:center;width:max-content;max-width:92vw');
  _compact = _box('right:18px;top:38vh;flex-direction:column;align-items:flex-end');
  _compact.classList.add('compact');
}

function _arm(key, t) {
  clearTimeout(t.timer);
  t.timer = setTimeout(() => {
    _live.delete(key);
    t.el.classList.add('bye');
    setTimeout(() => t.el.remove(), 320);
  }, LIFE);
}

// { key, icon (HTML), col, name, n, total? (ce qu'on a maintenant) }
export function toastItem(item, compact = false) {
  if (!_root) _build();
  const now = performance.now(), wait = Math.max(0, _nextAt - now);
  _nextAt = now + wait + GAP;
  setTimeout(() => _show(item, compact), wait);
}
function _show({ key, icon, col, name, n, total }, compact) {
  const note = NOTES[Math.min(NOTES.length - 1, _live.size)];
  playTone(note, { dur: 0.16, vol: 0.09, type: 'triangle' });
  setTimeout(() => playTone(note * 1.5, { dur: 0.32, vol: 0.07, type: 'sine' }), 80);
  const sub = total == null ? '' : INVENTORY.stock(total);
  const old = _live.get(key);
  if (old) {
    old.n += n;
    old.el.querySelector('.mt-n').textContent = `+${old.n}`;
    old.el.querySelector('small').textContent = sub;
    old.el.classList.remove('again'); void old.el.offsetWidth; old.el.classList.add('again');
    _arm(key, old);
    return;
  }
  const el = document.createElement('div');
  el.className = 'mt';
  el.style.setProperty('--c', col);
  el.innerHTML = `<div class="mt-ic">${icon}${[0, 60, 120, 180, 240, 300].map(a => `<i style="--a:${a}deg"></i>`).join('')}</div>
    <div><b>${name}</b><small>${sub}</small></div><span class="mt-n">+${n}</span>`;
  // Chez le mécano : tout en bas, sinon elles couvrent ses cartes.
  _root.style.bottom = document.getElementById('mecano-screen')?.style.display === 'block' ? '2vh' : '25vh';
  (compact ? _compact : _root).appendChild(el);
  const t = { el, n };
  _live.set(key, t);
  _arm(key, t);
}

// mats : { id: quantité }, déjà crédités.
export function toastMaterials(mats, compact = false) {
  for (const [id, n] of Object.entries(mats)) {
    const m = MATERIALS.find(k => k.id === id);
    toastItem({ key: id, icon: materialIcon(m), col: m.col, name: INVENTORY.materials[id].name, n, total: getMaterial(id) }, compact);
  }
}
