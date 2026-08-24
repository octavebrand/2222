// Casino · Blackjack · Machine à sous · Higher/Lower
import { getData, addData, addDataFlat, spendData, showFlash } from '../idle.js';
import { setPortalsBlocked } from '../portals.js';
import { triggerMonologue } from '../monologue.js';

const fmt = n => n>=1e6?(n/1e6).toFixed(1)+'M':n>=1e3?(n/1e3).toFixed(1)+'k':String(Math.round(n));
const S = `background:rgba(255,210,130,.08);color:rgba(255,248,235,.85);border:1px solid rgba(255,210,130,.25);padding:9px 20px;cursor:pointer;font:200 17px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em;border-radius:1px;transition:background .2s`;

let _dlg=null, _npc=null, _mise=0, _game=null, _slIv=null;

let _slHeat      = 0;  // pertes consécutives à la machine à sous
let _slTrioCount = 0;  // trios obtenus cette visite (naturels ou via pity)
const SL_MAX_HEAT      = 7;
const SL_MAX_PITY_TRIO = 2;    // boost trio désactivé après N trios dans la visite
const SL_PITY_TRIO     = 0.20; // 20% max de forcer un trio (si quota non atteint)
const SL_PITY_PAIR     = 0.55; // 55% max de forcer une paire (si trio pas déclenché)

export function init(npc)  { npc.pacteState='idle'; }
export function update()   {}

export function start(npc, _pos, dialogueFns) {
  if (npc.pacteState !== 'idle') return;
  _dlg = dialogueFns; _npc = npc;
  _showMenu();
}

export function dispose(npc) {
  if (!npc || npc.pacteState==='idle') return;
  if (npc.pacteState==='active') {
    addDataFlat(_game === 'higher' ? _hlStack : _mise);
  }
  _slHeat = 0; _slTrioCount = 0;
  _reset();
  if (_dlg) { _dlg.close(); _dlg=null; }
}

// ── HELPERS ───────────────────────────────────────────────────────────────────
function _reset() {
  if (_slIv) { clearInterval(_slIv); _slIv=null; }
  if (_npc) _npc.pacteState='idle';
  _mise=0; _game=null; _npc=null;
  setPortalsBlocked(false);
}

function _cancel() {
  if (_npc?.pacteState==='active' && _mise>0) showFlash(`abandon… -${fmt(_mise)}`, false);
  const d=_dlg; _dlg=null;
  _reset();
  if (d) d.close();
}

function _end() {
  const d=_dlg; _dlg=null;
  _reset();
  if (d) d.close();
}

function _at(ms, fn) { setTimeout(fn, ms); }

// ── MENU ──────────────────────────────────────────────────────────────────────
function _showMenu() {
  _npc.pacteState = 'betting';
  setPortalsBlocked(true);
  _dlg.openRaw(_npc.name,
    `<div style="margin-bottom:16px">Salut mon gaté, tié d'humeur joueuse on dirait</div>` +
    `<div style="display:flex;gap:10px;justify-content:center">` +
    `<button id="c-bj" style="${S}">Blackjack</button>` +
    `<button id="c-sl" style="${S}">Machine à sous</button>` +
    `<button id="c-hl" style="${S}">Higher / Lower</button></div>`,
    _cancel
  );
  _at(50, () => {
    [['bj','blackjack'],['sl','slots'],['hl','higher']].forEach(([id,g]) => {
      document.getElementById(`c-${id}`)?.addEventListener('click', () => {
        _game = g;
        _dlg.openRaw(_npc.name,
          `<div style="text-align:center;padding:14px 0;font-size:17px">tié fada</div>`,
          _cancel
        );
        _at(900, _showBet);
      });
    });
  });
}

// ── MISE ──────────────────────────────────────────────────────────────────────
function _showBet() {
  if (!_npc) return;
  const t = getData();
  if (t < 1) { showFlash('données insuffisantes…', false); _end(); return; }
  if (_game === 'higher') {
    const v = Math.max(1, Math.floor(t/100));
    _mise=v; spendData(v);
    _npc.pacteState = 'active';
    _hlStart();
    return;
  }
  const opts = [Math.max(1,Math.floor(t/16)), Math.max(1,Math.floor(t/8)), Math.max(1,Math.floor(t/3))];
  _dlg.openRaw(_npc.name,
    `<div style="margin-bottom:10px;opacity:.5;font-size:11px;letter-spacing:.1em">MISE</div>` +
    `<div style="display:flex;gap:10px;justify-content:center">` +
    opts.map((v,i) => `<button id="bt-${i}" style="${S}">${fmt(v)}</button>`).join('') + `</div>`,
    _cancel
  );
  _at(50, () => {
    opts.forEach((v,i) => {
      document.getElementById(`bt-${i}`)?.addEventListener('click', () => {
        _mise=v; spendData(v);
        _npc.pacteState = 'active';
        if (_game==='blackjack') _bjStart(); else _slStart();
      });
    });
  });
}

// ── BLACKJACK ─────────────────────────────────────────────────────────────────
let _bjDeck=[], _bjP=[], _bjD=[], _bjGen=0;

function _bjShuffle() {
  _bjDeck = [];
  for (let s=0; s<4; s++) {
    _bjDeck.push(11);
    for (let v=2; v<=10; v++) _bjDeck.push(v);
    _bjDeck.push(10,10,10);
  }
  for (let i=_bjDeck.length-1; i>0; i--) {
    const j=Math.floor(Math.random()*(i+1));
    [_bjDeck[i],_bjDeck[j]]=[_bjDeck[j],_bjDeck[i]];
  }
}

function _bjDraw() { if (!_bjDeck.length) _bjShuffle(); return _bjDeck.pop(); }

function _bjVal(h) {
  let s=h.reduce((a,b)=>a+b,0), a=h.filter(c=>c===11).length;
  while (s>21 && a--) s-=10;
  return s;
}

const _cStr = v => v===11?'A':String(v);

function _bjStart() {
  _bjShuffle(); _bjP=[_bjDraw(),_bjDraw()]; _bjD=[_bjDraw(),_bjDraw()];
  _bjRender();
}

function _bjRender(rev=false) {
  if (!_npc) return;
  const pv=_bjVal(_bjP), dv=_bjVal(_bjD);
  const pc=_bjP.map(_cStr).join(' · ');
  const dc=rev ? _bjD.map(_cStr).join(' · ') : _cStr(_bjD[0])+' · ?';
  const bust=pv>21, bj=pv===21&&_bjP.length===2;

  _dlg.openRaw(_npc.name,
    `<div style="margin-bottom:8px;opacity:.45;font-size:11px;letter-spacing:.1em">BLACKJACK · ${fmt(_mise)}</div>` +
    `<div style="display:flex;justify-content:space-between;gap:20px">` +
    `<div><div style="opacity:.45;font-size:10px;margin-bottom:4px">DEALER${rev?' · '+dv:''}</div>` +
    `<div style="font-size:18px;letter-spacing:.06em">${dc}</div></div>` +
    `<div style="text-align:right"><div style="opacity:.45;font-size:10px;margin-bottom:4px">TOI · ${pv}</div>` +
    `<div style="font-size:18px;letter-spacing:.06em">${pc}</div></div></div>` +
    (!rev && !bust && !bj
      ? `<div style="display:flex;gap:10px;justify-content:center;margin-top:14px">` +
        `<button id="bj-h" style="${S}">Tirer</button><button id="bj-s" style="${S}">Rester</button></div>`
      : ''),
    rev ? null : _cancel
  );

  if (!rev && !bust && !bj) {
    const gen = ++_bjGen;
    _at(50, () => {
      if (_bjGen !== gen) return;
      document.getElementById('bj-h')?.addEventListener('click', () => {
        if (_bjGen !== gen) return;
        _bjGen++;
        _bjP.push(_bjDraw());
        if (_bjVal(_bjP) >= 21) _bjResolve(); else _bjRender();
      });
      document.getElementById('bj-s')?.addEventListener('click', () => {
        if (_bjGen !== gen) return;
        _bjGen++;
        _bjResolve();
      });
    });
  } else if (!rev) {
    _at(700, _bjResolve);
  }
}

function _bjResolve() {
  while (_bjVal(_bjD) < 17) _bjD.push(_bjDraw());
  const pv=_bjVal(_bjP), dv=_bjVal(_bjD);
  const bj=pv===21&&_bjP.length===2, djBj=dv===21&&_bjD.length===2;
  _bjRender(true);
  _at(1000, () => {
    if      (pv>21)          showFlash(`bust ! -${fmt(_mise)}`, false);
    else if (bj && djBj)   { addDataFlat(_mise);              showFlash('double blackjack — égalité', false); }
    else if (bj)           { const g=Math.floor(_mise*2.5); addDataFlat(g); showFlash(`blackjack ! +${fmt(g-_mise)}`, true); triggerMonologue("Protocole d'échange conclu avec entité non-classifiée. Type : inconnu. Résultat : données obtenues.", 'pacte_win_1'); }
    else if (dv>21||pv>dv) { addDataFlat(_mise*2);            showFlash(`gagné ! +${fmt(_mise)}`, true); triggerMonologue("Protocole d'échange conclu avec entité non-classifiée. Type : inconnu. Résultat : données obtenues.", 'pacte_win_1'); }
    else if (pv===dv)      { addDataFlat(_mise);              showFlash('égalité', false); }
    else                     showFlash(`perdu… -${fmt(_mise)}`, false);
    _at(300, _end);
  });
}

// ── MACHINE À SOUS ────────────────────────────────────────────────────────────
const SL_SYMS = ['🌊','🐟','🦑','⚓','💎'];
const SL_W    = [40, 30, 16, 9, 5];
const SL_PAY3 = {'🌊':3,'🐟':4,'🦑':6,'⚓':12,'💎':25};

function _slPick() {
  let r=Math.random()*100;
  for (let i=0; i<SL_SYMS.length; i++) { r-=SL_W[i]; if (r<=0) return SL_SYMS[i]; }
  return SL_SYMS[0];
}

function _slStart() {
  if (!_npc) return;

  // Résultat final pré-calculé avant l'animation
  let f0 = _slPick(), f1 = _slPick(), f2 = _slPick();
  const isLoss = f0 !== f1 && f0 !== f2 && f1 !== f2;
  if (isLoss && _slHeat > 0) {
    const ratio = _slHeat / SL_MAX_HEAT;
    if (_slTrioCount < SL_MAX_PITY_TRIO && Math.random() < ratio * SL_PITY_TRIO) {
      // Force un trio
      const sym = _slPick();
      f0 = f1 = f2 = sym;
    } else if (Math.random() < ratio * SL_PITY_PAIR) {
      // Force une paire
      const sym  = _slPick();
      const diff = Math.floor(Math.random() * 3);
      if      (diff === 0) { f0 = sym; f1 = sym; }
      else if (diff === 1) { f0 = sym; f2 = sym; }
      else                  { f1 = sym; f2 = sym; }
    }
  }
  const final = [f0, f1, f2];

  const rand   = () => SL_SYMS[Math.floor(Math.random()*SL_SYMS.length)];
  const reels  = [rand(), rand(), rand()];
  const frozen = [false, false, false];

  _dlg.openRaw(_npc.name,
    `<div style="text-align:center;padding:8px 0">` +
    `<div style="font-size:11px;opacity:.45;letter-spacing:.1em;margin-bottom:16px">MACHINE À SOUS · ${fmt(_mise)}</div>` +
    `<div style="display:flex;justify-content:center;gap:4px">` +
    `<div id="sl0" style="font-size:46px;width:60px;text-align:center">${reels[0]}</div>` +
    `<div id="sl1" style="font-size:46px;width:60px;text-align:center">${reels[1]}</div>` +
    `<div id="sl2" style="font-size:46px;width:60px;text-align:center">${reels[2]}</div>` +
    `</div></div>`,
    null
  );

  _slIv = setInterval(() => {
    for (let i=0; i<3; i++) {
      if (frozen[i]) continue;
      reels[i] = rand();
      const el = document.getElementById(`sl${i}`);
      if (el) el.textContent = reels[i];
    }
  }, 80);

  const stopReel = (i, delay) => _at(delay, () => {
    frozen[i] = true;
    reels[i]  = final[i];
    const el  = document.getElementById(`sl${i}`);
    if (el) el.textContent = reels[i];
  });

  stopReel(0, 900);
  stopReel(1, 1500);
  _at(2100, () => {
    frozen[2]=true; reels[2]=final[2];
    clearInterval(_slIv); _slIv=null;
    const el=document.getElementById('sl2');
    if (el) el.textContent=reels[2];
    _at(400, () => _slResult(final));
  });
}

function _slResult([a,b,c]) {
  const triple = a===b && b===c;
  const pair   = !triple && (a===b || b===c || a===c);
  if (triple) {
    _slHeat = 0; _slTrioCount++;
    const g=Math.floor(_mise*SL_PAY3[a]);
    addDataFlat(g);
    showFlash(SL_PAY3[a]>=10 ? `JACKPOT ! +${fmt(g-_mise)}` : `trois ${a} ! +${fmt(g-_mise)}`, true);
  } else if (pair) {
    _slHeat = 0;
    const g=Math.floor(_mise*1.5);
    addDataFlat(g);
    showFlash(`paire ! +${fmt(g-_mise)}`, true);
  } else {
    _slHeat = Math.min(SL_MAX_HEAT, _slHeat + 1);
    showFlash(`rien… -${fmt(_mise)}`, false);
  }
  _at(300, _end);
}

// ── HIGHER / LOWER ────────────────────────────────────────────────────────────
let _hlCur=0, _hlStack=0, _hlWins=0, _hlBusy=false;
const _face = v => v===1?'A':v===11?'J':v===12?'Q':v===13?'K':String(v);
function _hlNext() { let n; do { n=Math.ceil(Math.random()*13); } while(n===_hlCur); return n; }

function _hlStart() {
  _hlCur=Math.ceil(Math.random()*13); _hlStack=_mise; _hlWins=0; _hlBusy=false;
  _hlRender();
}

function _hlRender() {
  if (!_npc) return;
  _dlg.openRaw(_npc.name,
    `<div style="opacity:.45;font-size:11px;letter-spacing:.1em;margin-bottom:10px">HIGHER / LOWER · en jeu ${fmt(_hlStack)}</div>` +
    `<div style="text-align:center;font-size:54px;margin:8px 0;font-weight:200">${_face(_hlCur)}</div>` +
    `<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:12px">` +
    `<button id="hl-l" style="${S}">◀ Bas</button>` +
    (_hlWins>0 ? `<button id="hl-c" style="${S}">Encaisser (${fmt(_hlStack)})</button>` : '') +
    `<button id="hl-h" style="${S}">Haut ▶</button></div>`,
    _cancel
  );
  _at(50, () => {
    const guess = dir => {
      if (_hlBusy) return;
      _hlBusy = true;
      const next=_hlNext(), won=dir==='h' ? next>_hlCur : next<_hlCur;
      _hlCur=next;
      if (won) { _hlStack=Math.floor(_hlStack*2); _hlWins++; _hlBusy=false; _hlRender(); }
      else {
        if (!_npc) return;
        _dlg.openRaw(_npc.name,
          `<div style="text-align:center;padding:14px 0;font-size:54px;font-weight:200">${_face(next)}</div>`,
          null
        );
        _at(900, () => { showFlash(`${_face(next)}… -${fmt(_mise)}`, false); _at(200, _end); });
      }
    };
    document.getElementById('hl-h')?.addEventListener('click', ()=>guess('h'));
    document.getElementById('hl-l')?.addEventListener('click', ()=>guess('l'));
    document.getElementById('hl-c')?.addEventListener('click', () => {
      if (_hlBusy) return;
      _hlBusy = true;
      addDataFlat(_hlStack);
      showFlash(`encaissé ! +${fmt(_hlStack-_mise)}`, true);
      _at(100, _end);
    });
  });
}
