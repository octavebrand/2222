// Aller-retour des textes de 2222/dialogues/ avec l'éditeur mobile (artifact
// « Dialogues SOFTBODY » sur claude.ai, base de données de la page).
//
// extract : chaque export de chaque fichier devient un document JSON (une entrée
// par chaîne, repérée par son chemin dans l'export : VEILLEE/abilityDesc/freeze).
// apply : réécrit dans les .js les modifications faites sur le téléphone, en ne
// touchant QUE la chaîne visée (commentaires et mise en forme intacts). Une
// chaîne modifiée entre-temps dans le fichier (texte actuel ≠ `base` de
// l'édition) n'est pas écrasée : elle sort en conflit.
//
// Chemins : clé d'objet ou indice de tableau ; dans une fonction (textes à
// trous comme `Rang ${rank}`), « ƒ » puis le rang de la chaîne dans la
// fonction. Les répliques [locuteur, texte] gardent le locuteur à part (sp).
//
// Usage :
//   node scripts/dialogues-sync.mjs extract <dossier>          → <dossier>/<fichier>~<EXPORT>.json
//   node scripts/dialogues-sync.mjs apply <dossier|edits.json> [--dry]

import fs from 'node:fs';
import path from 'node:path';
import { parseAst } from 'rolldown/parseAst';

// DIALOGUES_DIR : pour essayer apply sur une copie.
const DIR = process.env.DIALOGUES_DIR ?? new URL('../2222/dialogues/', import.meta.url).pathname;
const FILES = ['forest', 'ocean', 'island', 'mountains', 'space', 'desert', 'city', 'antenna', 'common'];
const TAG = /^[a-z_]+$/;

function isStr(n) {
  return n && ((n.type === 'Literal' && typeof n.value === 'string') || n.type === 'TemplateLiteral');
}

// Texte affiché : la valeur pour une chaîne, le source entre backticks pour un gabarit.
function textOf(src, n) {
  if (n.type === 'Literal') return n.value;
  return src.slice(n.start + 1, n.end - 1);
}

function collect(src) {
  const ast = parseAst(src);
  const exports = [];
  for (const st of ast.body) {
    if (st.type !== 'ExportNamedDeclaration' || st.declaration?.type !== 'VariableDeclaration') continue;
    for (const d of st.declaration.declarations) {
      const entries = [];
      const add = (node, p, extra) => {
        const t = textOf(src, node);
        if (t === '') return;
        entries.push({ p: p.join('/'), node, t, k: node.type === 'Literal' ? 's' : 't', ...extra });
      };
      const walk = (node, p, inArray) => {
        if (!node) return;
        if (isStr(node)) return add(node, p, inArray ? { a: 1 } : null);
        if (node.type === 'ObjectExpression') {
          for (const prop of node.properties) {
            if (prop.type !== 'Property') continue;
            const key = prop.key.type === 'Identifier' ? prop.key.name : String(prop.key.value);
            walk(prop.value, [...p, key], false);
          }
        } else if (node.type === 'ArrayExpression') {
          node.elements.forEach((el, i) => {
            const tuple = el?.type === 'ArrayExpression' && el.elements[0]?.type === 'Literal'
              && TAG.test(el.elements[0].value) && isStr(el.elements[1]);
            if (!tuple) return walk(el, [...p, i], true);
            add(el.elements[1], [...p, i, 1], { a: 1, sp: el.elements[0].value });
            el.elements.slice(2).forEach((x, j) => {
              if (!(x?.type === 'Literal' && TAG.test(x.value))) walk(x, [...p, i, j + 2], false);
            });
          });
        } else if (node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression') {
          let i = 0;
          const deep = (n, parent) => {
            if (!n || typeof n !== 'object') return;
            if (Array.isArray(n)) return n.forEach(x => deep(x, parent));
            if (isStr(n)) {
              // 'jump' dans id === 'jump' : une clé, pas un texte.
              const cmp = parent?.type === 'BinaryExpression' && /[=!]=/.test(parent.operator);
              if (!cmp) add(n, [...p, 'ƒ' + i++]);
              return;
            }
            for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') deep(n[k], n);
          };
          deep(node.body, null);
        }
      };
      walk(d.init, [d.id.name], false);
      exports.push({ name: d.id.name, start: st.start, entries });
    }
  }
  return exports;
}

// Commentaires // juste au-dessus de l'export : la notice du bloc (locuteurs, rôle).
function leadingComment(src, start) {
  const lines = src.slice(0, start).split('\n');
  lines.pop();
  const out = [];
  while (lines.length && /^\s*\/\//.test(lines[lines.length - 1])) out.unshift(lines.pop().replace(/^\s*\/\/\s?/, ''));
  return out.join('\n').replace(/^[─\s]+|[─\s]+$/g, '').replace(/─{2,}/g, '').trim();
}

function extract(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  let ord = 0, total = 0;
  for (const file of FILES) {
    const src = fs.readFileSync(DIR + file + '.js', 'utf8');
    for (const ex of collect(src)) {
      if (!ex.entries.length) continue;
      const doc = {
        file, name: ex.name, ord: ord++,
        note: leadingComment(src, ex.start),
        entries: ex.entries.map(({ node, ...e }) => e),
      };
      total += doc.entries.length;
      fs.writeFileSync(path.join(outDir, `${file}~${ex.name}.json`), JSON.stringify(doc));
    }
  }
  console.log(`${ord} exports, ${total} textes → ${outDir}`);
}

function quote(text, q) {
  const esc = text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').split(q).join('\\' + q);
  return q + esc + q;
}

function literalFor(src, node, text) {
  if (node.type === 'TemplateLiteral') return '`' + text.replace(/(^|[^\\])`/g, '$1\\`') + '`';
  return quote(text, src[node.start]);
}

// Les documents lus par ArtifactData (out_dir) enveloppent parfois le corps dans `data`.
function readEdits(arg) {
  const files = fs.statSync(arg).isDirectory()
    ? fs.readdirSync(arg, { recursive: true }).filter(f => f.endsWith('.json')).map(f => path.join(arg, f))
    : [arg];
  const out = [];
  for (const f of files) {
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    for (const x of Array.isArray(j) ? j : [j]) {
      const body = x.data && typeof x.data === 'object' ? x.data : x;
      out.push({ id: x.id ?? x.doc_id ?? path.basename(f, '.json'), ...body });
    }
  }
  return out;
}

function apply(arg, dry) {
  const edits = readEdits(arg);
  const report = { applied: [], already: [], inserted: [], deleted: [], conflicts: [], missing: [], notes: [] };
  const byFile = {};
  for (const e of edits) (byFile[e.file] ??= []).push(e);

  for (const [file, list] of Object.entries(byFile)) {
    const fp = DIR + file + '.js';
    const src = fs.readFileSync(fp, 'utf8');
    const ast = parseAst(src);
    const nodes = new Map();
    for (const ex of collect(src)) for (const e of ex.entries) nodes.set(e.p, e);
    // Élément de tableau qui porte un chemin (la réplique entière pour [locuteur, texte]).
    const elementAt = p => {
      const segs = p.split('/');
      const name = segs.shift();
      const decl = ast.body.flatMap(s => s.declaration?.declarations ?? []).find(d => d.id.name === name);
      let node = decl?.init, el = null, parent = null;
      for (const s of segs) {
        if (!node) return null;
        if (node.type === 'ObjectExpression') node = node.properties.find(pr => (pr.key.name ?? String(pr.key.value)) === s)?.value;
        else if (node.type === 'ArrayExpression') { parent = node; el = node = node.elements[+s]; }
        else return null;
      }
      return el && { el, parent, idx: parent.elements.indexOf(el) };
    };
    // Une réplique [locuteur, texte] s'insère ou se supprime en entier.
    const owner = p => nodes.get(p)?.sp ? p.split('/').slice(0, -1).join('/') : p;

    const ops = [];
    const deleted = new Set();
    for (const e of list.filter(e => e.del)) {
      const loc = elementAt(owner(e.p));
      const cur = nodes.get(e.p);
      if (!loc || !cur) { report.missing.push(e); continue; }
      if (cur.t !== e.base) { report.conflicts.push({ ...e, current: cur.t, why: 'supprimée, mais modifiée dans le fichier' }); continue; }
      const next = loc.parent.elements[loc.idx + 1];
      const prev = loc.parent.elements[loc.idx - 1];
      // Ligne entière, retour à la ligne compris, quand l'élément est seul sur sa ligne.
      let start = loc.el.start, end = next ? next.start : loc.el.end;
      if (next) {
        const lineStart = src.lastIndexOf('\n', loc.el.start) + 1;
        const nextLine = src.lastIndexOf('\n', next.start) + 1;
        if (/^\s*$/.test(src.slice(lineStart, loc.el.start)) && nextLine > lineStart) { start = lineStart; end = nextLine; }
      } else if (prev) start = prev.end;
      ops.push({ start, end, text: '' });
      deleted.add(owner(e.p));
      report.deleted.push({ file, p: e.p, base: e.base });
    }

    for (const e of list.filter(e => !e.del && !e.ins && typeof e.text === 'string' && e.text !== e.base)) {
      const cur = nodes.get(e.p);
      if (!cur) { report.missing.push(e); continue; }
      if ([...deleted].some(d => e.p === d || e.p.startsWith(d + '/'))) continue;
      if (cur.t === e.text) { report.already.push({ file, p: e.p }); continue; }
      if (cur.t !== e.base) { report.conflicts.push({ ...e, current: cur.t, why: 'modifiée des deux côtés' }); continue; }
      if (cur.k === 't') {
        const holes = s => (s.match(/\$\{[^}]*\}/g) ?? []).sort().join('|');
        if (holes(e.text) !== holes(e.base)) { report.conflicts.push({ ...e, current: cur.t, why: 'trous ${…} changés' }); continue; }
      }
      ops.push({ start: cur.node.start, end: cur.node.end, text: literalFor(src, cur.node, e.text) });
      report.applied.push({ file, p: e.p, base: e.base, text: e.text });
    }

    const ins = list.filter(e => e.ins && e.text).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
    for (const e of ins) {
      const loc = elementAt(owner(e.after));
      if (!loc) { report.missing.push(e); continue; }
      const q = /'/.test(src.slice(loc.el.start, loc.el.end)) ? "'" : '"';
      const lineStart = src.lastIndexOf('\n', loc.el.start) + 1;
      const indent = src.slice(lineStart, loc.el.start).match(/^\s*/)[0];
      let el;
      if (e.sp) {
        // Aligne le texte comme les répliques voisines (['sonde',  '…']).
        const pad = src.slice(loc.el.elements[0].end, loc.el.elements[1].start).length;
        const sp = quote(e.sp, q) + ',';
        el = '[' + sp.padEnd(sp.length + Math.max(1, pad - 1 - (e.sp.length - loc.el.elements[0].value.length))) + quote(e.text, q) + ']';
      } else el = quote(e.text, q);
      ops.push({ start: loc.el.end, end: loc.el.end, text: ',\n' + indent + el, seq: e.at ?? 0 });
      report.inserted.push({ file, after: e.after, sp: e.sp, text: e.text });
    }

    for (const e of list.filter(e => e.note)) report.notes.push({ file, p: e.p ?? e.after, note: e.note, text: e.text ?? e.base });

    // De la fin vers le début ; à offset égal (insertions à la suite), dans l'ordre d'écriture.
    ops.sort((a, b) => b.start - a.start || (b.seq ?? 0) - (a.seq ?? 0));
    let out = src;
    for (const o of ops) out = out.slice(0, o.start) + o.text + out.slice(o.end);
    if (out !== src) {
      try { parseAst(out); } catch (err) { console.error(`${file}.js ne se relit plus, rien d'écrit : ${err.message}`); continue; }
      if (!dry) fs.writeFileSync(fp, out);
    }
  }
  console.log(JSON.stringify(report, null, 2));
}

const [cmd, arg, flag] = process.argv.slice(2);
if (cmd === 'extract' && arg) extract(arg);
else if (cmd === 'apply' && arg) apply(arg, flag === '--dry');
else console.log('node scripts/dialogues-sync.mjs extract <dossier> | apply <dossier|edits.json> [--dry]');
