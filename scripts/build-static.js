// Baut die statische PWA für GitHub Pages:
// sucht ganz Österreich ab und schreibt die bewerteten Inserate nach dist/data/results.json.
// Die App filtert dann am Handy selbst nach Standort und Umkreis.
//   node scripts/build-static.js [--out dist]
import fs from 'node:fs/promises';
import path from 'node:path';
import { runSearch } from '../lib/search.js';

const outIdx = process.argv.indexOf('--out');
const OUT = path.resolve(outIdx > 0 ? process.argv[outIdx + 1] : 'dist');
const VERSION = process.env.APP_VERSION || new Date().toISOString().slice(0, 16);

const t0 = Date.now();
const res = await runSearch(
  { nationwide: true, maxKm: 250000, includeAllroad: true },
  (m) => console.log(m)
);

// Volltexte nicht veröffentlichen, die Belegstellen (evidence) reichen für die App.
for (const r of res.results) {
  delete r.description;
  delete r.equipment;
  delete r.rawId;
}

const sources = new Set(res.results.map((r) => r.source));
console.log(`\n${res.results.length} Inserate (${[...sources].join(', ')}) in ${Math.round((Date.now() - t0) / 1000)} s`);
if (res.errors.length) console.warn('Hinweise:', res.errors);
if (!res.results.length) {
  console.error('Keine Inserate gefunden – Build abgebrochen, alte Seite bleibt online.');
  process.exit(1);
}

await fs.rm(OUT, { recursive: true, force: true });
await fs.cp(path.resolve('public'), OUT, { recursive: true });
await fs.writeFile(
  path.join(OUT, 'data', 'results.json'),
  JSON.stringify({ ...res, static: true, version: VERSION })
);
// Service-Worker-Cache je Build erneuern
const swFile = path.join(OUT, 'sw.js');
const sw = await fs.readFile(swFile, 'utf8');
await fs.writeFile(swFile, sw.replace(/const CACHE = '[^']*'/, `const CACHE = 'a4b8-${VERSION.replace(/[^\w.-]/g, '')}'`));
await fs.writeFile(path.join(OUT, '.nojekyll'), '');
console.log(`Fertig: ${OUT}`);
