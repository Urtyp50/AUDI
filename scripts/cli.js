// Suche im Terminal: npm run search -- 1010            (PLZ)
//                    npm run search -- 48.2,16.37        (Koordinaten)
//                    npm run search -- 1010 --radius 100 --json
import { runSearch } from '../lib/search.js';
import { geocodePlz } from '../lib/geo.js';

const args = process.argv.slice(2);
const where = args.find((a) => !a.startsWith('--')) || '1010';
const flag = (n) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : undefined; };

let lat, lon;
if (where.includes(',')) [lat, lon] = where.split(',').map(Number);
else ({ lat, lon } = await geocodePlz(where));

const { results, errors } = await runSearch(
  { lat, lon, radius: +flag('radius') || 150, maxKm: +flag('km') || 200000 },
  (m) => process.stderr.write(`\r${m.padEnd(60)}`)
);
process.stderr.write('\n');
if (errors.length) console.error('Fehler:', errors);

if (args.includes('--json')) {
  console.log(JSON.stringify(results, null, 2));
} else {
  const sym = { ok: '✔', partial: '~', bad: '✘', unknown: '?', na: '–' };
  for (const r of results.slice(0, +flag('top') || 25)) {
    const a = r.analysis;
    const crit = Object.entries(a.criteria).map(([k, v]) => `${k}:${sym[v.status]}`).join(' ');
    console.log(
      `${String(a.score).padStart(3)}  ${r.source.padEnd(11)} ${String(r.distance ?? '?').padStart(3)}km  EZ ${r.firstReg || r.year}  ${String(r.km).padStart(6)}km  €${String(r.price).padStart(6)}  ${a.engine.code.padEnd(11)} ${r.title.slice(0, 50)}`
    );
    console.log(`      ${crit}${a.warnings.length ? '  ⚠ ' + a.warnings.map((w) => w.msg).join('; ') : ''}`);
    console.log(`      ${r.url}`);
  }
  console.log(`\n${results.length} passende Inserate.`);
}
