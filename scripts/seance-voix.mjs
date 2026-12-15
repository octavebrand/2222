// Voix off de la pub HORIZONS (séance du planétarium) avec une voix du Mac : une réplique par fichier,
// lue dans SEANCE.voice (2222/dialogues/space.js), écrite dans public/audio/voix/. Le jeu les joue
// sous les sous-titres (cinematics/seance.js). À relancer après avoir modifié les textes.
// Un enregistrement fait à la main remplace le fichier du même nom (.mp3, .m4a ou .wav).
//
// Usage :
//   node scripts/seance-voix.mjs                       → voix « Flo (French (France)) »
//   node scripts/seance-voix.mjs "Audrey (Premium)"    → une autre voix (liste : say -v '?')
//   node scripts/seance-voix.mjs "Flo (French (France))" 160   → débit en mots par minute

import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { SEANCE } from '../2222/dialogues/space.js';

const voice = process.argv[2] ?? 'Flo (French (France))';
const rate = process.argv[3] ?? '170';
const out = new URL('../public/audio/voix/', import.meta.url).pathname;
// Ce que la synthèse lirait mal (« home tiret X B tiret bas… »).
const SAY_AS = { 'home-XB_089': 'Home X B, zéro huit neuf', HORIZONS: 'Horizons' };

fs.mkdirSync(out, { recursive: true });
for (const [shot, lines] of Object.entries(SEANCE.voice)) {
  [].concat(lines).forEach((line, i) => {
    let text = line.replace(/[«»]/g, '').trim();
    for (const [k, v] of Object.entries(SAY_AS)) text = text.replaceAll(k, v);
    const file = `${out}seance-${shot}-${i + 1}.m4a`;
    execFileSync('say', ['-v', voice, '-r', rate, '-o', file, '--file-format=m4af', '--data-format=aac', text]);
    const secs = execFileSync('afinfo', [file]).toString().match(/estimated duration: ([\d.]+)/)?.[1];
    console.log(`seance-${shot}-${i + 1}.m4a  ${Number(secs).toFixed(1)} s  ${text}`);
  });
}
