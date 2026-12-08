import * as willhaben from './willhaben.js';
import * as autoscout from './autoscout.js';
import { analyze } from './analyze.js';
import { distanceKm, plzCoords } from './geo.js';

export const DEFAULTS = { radius: 150, maxKm: 200000, yearFrom: 2008, yearTo: 2016 };

// Führt die komplette Suche aus. opts: { lat, lon, radius, maxKm, includeAllroad }
export async function runSearch(opts, onProgress = () => {}) {
  const o = { ...DEFAULTS, ...opts };
  const home = { lat: +o.lat, lon: +o.lon };
  if (!Number.isFinite(home.lat) || !Number.isFinite(home.lon)) throw new Error('Standort fehlt');

  const errors = [];
  const [wh, as] = await Promise.all([
    willhaben.search(o, onProgress).catch((e) => (errors.push(`willhaben: ${e.message}`), [])),
    autoscout.search(o, onProgress).catch((e) => (errors.push(`AutoScout24: ${e.message}`), [])),
  ]);

  const basic = (a) => (!a.km || a.km <= o.maxKm) && (!a.year || (a.year >= o.yearFrom && a.year <= o.yearTo));
  // willhaben hat keine Umkreissuche: über die PLZ vorfiltern (+15 km Toleranz),
  // damit nur Details von Autos in der Nähe geladen werden.
  const whCand = wh.filter(basic).filter((a) => {
    a.distance = distanceKm(home, plzCoords(a.zip));
    return a.distance == null || a.distance <= o.radius + 15;
  });
  const asCand = as.filter(basic);

  const blocked = await Promise.all([willhaben.enrich(whCand, onProgress), autoscout.enrich(asCand, onProgress)]);
  for (const b of blocked) if (b) errors.push(`${b} – einige Inserate nur mit Basisdaten bewertet, später erneut suchen.`);

  const results = [];
  for (const ad of [...whCand, ...asCand]) {
    if (ad.coords) ad.distance = distanceKm(home, ad.coords);
    else if (ad.distance == null) ad.distance = distanceKm(home, plzCoords(ad.zip));
    if (ad.distance != null && ad.distance > o.radius) continue;
    ad.analysis = analyze(ad);
    const g = ad.analysis.generation;
    if (g === 'B7' || g === 'B9') continue;
    if (ad.analysis.allroad && !o.includeAllroad) continue;
    // Variante/Modell muss nach A4 Avant aussehen (willhaben "Kombi" enthält auch Fehlklassifizierungen)
    if (/\b(a3|a5|a6|q5|sportback|limousine|cabrio)\b/i.test(`${ad.title} ${ad.variant}`) && !/avant/i.test(`${ad.title} ${ad.variant}`)) continue;
    delete ad.detailPath;
    results.push(ad);
  }

  markDuplicates(results);
  results.sort((a, b) => b.analysis.score - a.analysis.score);
  return { results, errors, searchedAt: new Date().toISOString(), params: o };
}

// Händler inserieren oft auf beiden Börsen: gleiche km + Preis + EZ-Jahr -> als Duplikat markieren.
function markDuplicates(list) {
  const seen = new Map();
  for (const ad of list) {
    if (!ad.km || !ad.price) continue;
    const k = `${ad.km}|${ad.price}|${ad.year}`;
    if (seen.has(k)) ad.duplicateOf = seen.get(k);
    else seen.set(k, ad.id);
  }
}
