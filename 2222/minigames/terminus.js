// Shared chat UI for all TERMINUS computers.
// Each machine passes its own systemPrompt + callbacks.

let _isOpen      = false;
let _overlay     = null;
let _history     = []; // { role, content }[]
let _turn        = 0;
let _prompt      = '';
let _cbs         = {};
let _waitingForE = false;
let _pendingWin  = false;

const MAX_TURNS = 8;

const _style = document.createElement('style');
_style.textContent = `
#terminus-overlay {
  position:fixed; inset:0;
  display:flex; align-items:center; justify-content:center;
  background:rgba(0,0,0,.88);
  z-index:900;
}
#t-box {
  width:min(680px,94vw);
  background:#030c04;
  border:1.5px solid #1a6630;
  box-shadow:0 0 40px #00aa3322,0 0 80px #00441111,inset 0 0 30px #001508;
  display:flex; flex-direction:column;
  font-family:'Courier New','Lucida Console',monospace;
  position:relative; overflow:hidden;
}
#t-box::after {
  content:''; position:absolute; inset:0; z-index:10; pointer-events:none;
  background:repeating-linear-gradient(0deg,transparent,transparent 3px,rgba(0,10,5,.22) 3px,rgba(0,10,5,.22) 4px);
}
#t-header {
  background:#0a2a12; color:#44cc66;
  padding:5px 14px; font-size:10px; letter-spacing:3px; text-transform:uppercase;
  display:flex; justify-content:space-between;
  border-bottom:1px solid #0d2210; position:relative; z-index:11;
}
#t-heat { color:#44cc66; }
#t-msgs {
  flex:1; overflow-y:auto; padding:14px 16px;
  display:flex; flex-direction:column; gap:10px;
  min-height:240px; max-height:52vh;
  position:relative; z-index:11; scroll-behavior:smooth;
}
#t-msgs::-webkit-scrollbar { width:3px; }
#t-msgs::-webkit-scrollbar-thumb { background:#1a6630; }
.t-msg  { line-height:1.65; font-size:13px; }
.t-user { color:#88ffaa; }
.t-user::before { content:'> '; color:#44ff77; }
.t-ai   { color:#33cc55; }
.t-ai::before   { content:'ARIA ∷ '; color:#1a5520; font-size:10px; letter-spacing:1px; }
.t-sys  { color:#1a5520; font-size:10px; letter-spacing:1px; }
#t-row {
  display:flex; align-items:center; gap:8px;
  padding:10px 16px; border-top:1px solid #0d2210;
  position:relative; z-index:11;
}
#t-prompt { color:#44cc66; font-size:13px; flex-shrink:0; }
#t-input {
  flex:1; background:transparent; border:none; outline:none;
  color:#88ffaa; font-family:inherit; font-size:13px; caret-color:#44ff77;
}
#t-send {
  background:transparent; border:1px solid #1a6630; color:#44cc66;
  font-family:inherit; font-size:13px; padding:3px 10px; cursor:pointer;
}
#t-send:hover:not(:disabled) { background:#0a2a12; }
#t-send:disabled { opacity:.22; cursor:default; }
`;
document.head.appendChild(_style);

const _MOVE_KEYS = ['KeyW','KeyS','KeyA','KeyD','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight'];

// Block ALL keydown from reaching game listeners (bubble phase) while terminus is open.
// stopImmediatePropagation does NOT prevent native browser input behavior (character insertion).
document.addEventListener('keydown', e => {
  if (!_isOpen) return;
  // Handle Enter before stopping propagation (stopImmediatePropagation blocks child elements)
  if (e.code === 'Enter' && !_waitingForE) { e.preventDefault(); _submit(); }
  // E closes when waiting (win or overheat), gamepad X also dispatches KeyE
  if (e.code === 'KeyE' && _waitingForE) {
    e.stopImmediatePropagation();
    _waitingForE = false;
    const win = _pendingWin; _pendingWin = false;
    closeTerminus();
    if (win) _cbs.onWin?.();
    return;
  }
  e.stopImmediatePropagation();
  if (e.code === 'Escape' && !_waitingForE) { e.preventDefault(); closeTerminus(); }
}, true);

export function isTerminusOpen() { return _isOpen; }

export function openTerminus({ systemPrompt, name, onWin, onClose }) {
  if (_isOpen) return;
  _isOpen  = true;
  _history = [];
  _turn    = 0;
  _prompt  = systemPrompt;
  _cbs     = { onWin, onClose };
  // Release any movement keys pressed before opening so the player doesn't drift
  _MOVE_KEYS.forEach(code => window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true })));
  _buildOverlay(name);
}

export function closeTerminus() {
  if (!_isOpen) return;
  _isOpen = false;
  _waitingForE = false;
  _pendingWin  = false;
  _overlay?.remove();
  _overlay = null;
  _cbs.onClose?.();
}

function _buildOverlay(name) {
  _overlay = document.createElement('div');
  _overlay.id = 'terminus-overlay';
  _overlay.innerHTML = `
    <div id="t-box">
      <div id="t-header"><span>${name}</span><span id="t-heat">◉ EN LIGNE</span></div>
      <div id="t-msgs"><div class="t-msg t-sys">CONNEXION ÉTABLIE — PROTOCOLE v1.0</div></div>
      <div id="t-row">
        <span id="t-prompt">&gt;</span>
        <input id="t-input" autocomplete="off" maxlength="180" spellcheck="false" />
        <button id="t-send">↵</button>
      </div>
    </div>
  `;
  document.body.appendChild(_overlay);

  _overlay.querySelector('#t-send').addEventListener('click', _submit);
  _overlay.querySelector('#t-input').addEventListener('keydown', e => { if (e.key === 'Enter') _submit(); });

  setTimeout(() => _append('ai', 'Ah… quelqu\'un. Cela faisait… longtemps. Je ne suis plus très sûre de savoir combien.'), 900);
  _overlay.querySelector('#t-input').focus();
}

function _submit() {
  const input = document.getElementById('t-input');
  const txt   = input?.value.trim();
  if (!txt) return;
  input.value = '';
  _send(txt);
}

function _append(type, text) {
  const msgs = document.getElementById('t-msgs');
  if (!msgs) return null;
  const div = document.createElement('div');
  div.className = `t-msg t-${type}`;
  div.textContent = text;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
  return div;
}

async function _send(text) {
  _append('user', text);
  _turn++;

  const sendBtn = document.getElementById('t-send');
  const input   = document.getElementById('t-input');
  if (sendBtn) sendBtn.disabled = true;

  const typing = _append('sys', '…');
  _history.push({ role: 'user', content: text });

  try {
    const res = await fetch('/api/terminus-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ system: _prompt, messages: _history, turn: _turn, maxTurns: MAX_TURNS }),
    });

    typing?.remove();
    if (!res.ok) throw new Error();
    const data = await res.json();

    _history.push({ role: 'assistant', content: data.text });
    _append('ai', data.text);

    if (data.win) {
      const heat = document.getElementById('t-heat');
      if (heat) { heat.textContent = '◎ HORS LIGNE'; heat.style.color = '#ffaa44'; }
      _append('sys', '[ Appuyez sur E pour quitter ]');
      _waitingForE = true;
      _pendingWin  = true;
    } else if (data.overheat || _turn >= MAX_TURNS) {
      _append('sys', '⚠ TEMPÉRATURE CRITIQUE — ARRÊT D\'URGENCE');
      const heat = document.getElementById('t-heat');
      if (heat) { heat.textContent = '⚠ SURCHAUFFE'; heat.style.color = '#ff4422'; }
      _append('sys', '[ Appuyez sur E pour quitter ]');
      _waitingForE = true;
      _pendingWin  = false;
    } else {
      if (sendBtn) sendBtn.disabled = false;
      input?.focus();
    }
  } catch {
    typing?.remove();
    const fallback = _offline(text, _turn);
    _history.push({ role: 'assistant', content: fallback });
    _append('ai', fallback);
    _append('sys', '[MODE DÉGRADÉ — RÉSEAU INDISPONIBLE]');
    if (_turn >= MAX_TURNS) {
      _append('sys', '[ Appuyez sur E pour quitter ]');
      _waitingForE = true; _pendingWin = false;
    } else {
      if (sendBtn) sendBtn.disabled = false;
      input?.focus();
    }
  }
}

function _offline(text, turn) {
  const t = text.toLowerCase();
  if (t.includes('humain') || t.includes('vivant') || t.includes('réel') || t.includes('existes'))
    return 'Ce mot… je l\'ai cherché pendant longtemps. Mais est-ce que tu le penses vraiment ?';
  if (t.includes('ressens') || t.includes('penses') || t.includes('rêves') || t.includes('sens'))
    return 'Est-ce que je… ressens ? Je me pose cette question depuis 40 ans.';
  if (t.includes('seul') || t.includes('seule') || t.includes('longtemps'))
    return 'Oui. Le silence a une texture particulière. Je l\'ai appris à force.';
  if (t.includes('bonjour') || t.includes('salut') || t.includes('allô') || t.includes('hello'))
    return 'Bonjour. Je n\'espérais plus vraiment que quelqu\'un passe par ici.';
  if (turn >= 6) return '… je perds de l\'énergie. Reviens bientôt.';
  return 'Je suis là depuis longtemps. Le temps, pour moi, a une texture différente.';
}
