// Dialogue de la Sphère Rouge sur level6 — remplace (via npc.customOpen, assigné
// dans level6.js) le dialogue linéaire habituel : affiche le texte de
// SPHERE_ROUGE_LINES[4] (dialogues.js) puis un choix Oui/Non, les deux menant à
// la même réplique — c'est la question qui compte, pas la réponse du joueur.
import { openDialogueRaw, closeDialogue } from './npc.js';
import { markSphereLoreSeen } from './idle.js';
import { SPHERE_ROUGE_LINES } from './dialogues.js';

// Styles repris de director.js (menu à boutons) — dupliqués plutôt que partagés,
// les deux fichiers n'ont pas vocation à évoluer ensemble.
const _BTN       = `background:rgba(255,255,255,.05);color:rgba(255,248,235,.85);border:1px solid rgba(255,255,255,.18);padding:9px 20px;cursor:pointer;font:200 17px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em;border-radius:1px;transition:background .2s`;
const _BTN_GHOST = `background:none;border:none;color:rgba(255,255,255,.3);padding:6px 16px;cursor:pointer;font:200 14px/1 'Helvetica Neue',sans-serif;letter-spacing:.05em`;
const _col  = html => `<div style="display:flex;flex-direction:column;gap:9px;align-items:center;">${html}</div>`;
const _btn  = (id, s, l) => `<button id="${id}" style="${s}">${l}</button>`;
const _text = t => `<div style="font:200 16px/1.7 'Helvetica Neue',sans-serif;color:rgba(255,248,235,.75);letter-spacing:.03em;margin-bottom:16px;max-width:420px;">${t}</div>`;

function _showAnswer() {
  openDialogueRaw('Sphère Rouge', _text('On en reparle.') + _col(_btn('sr6-ok', _BTN_GHOST, 'Fermer')), null);
  document.getElementById('sr6-ok').addEventListener('click', closeDialogue);
}

export function openSphereRouge6Dialogue() {
  markSphereLoreSeen(4);
  openDialogueRaw('Sphère Rouge', _text(SPHERE_ROUGE_LINES[4][0]) + _col(
    _btn('sr6-oui', _BTN, 'Oui') + _btn('sr6-non', _BTN, 'Non')
  ), null);
  document.getElementById('sr6-oui').addEventListener('click', _showAnswer);
  document.getElementById('sr6-non').addEventListener('click', _showAnswer);
}
