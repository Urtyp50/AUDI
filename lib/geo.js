import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// PLZ-Mittelpunkte Österreich, Quelle: GeoNames (CC BY 4.0), https://www.geonames.org
const PLZ = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../public/data/plz-at.json', import.meta.url)), 'utf8'));

export function distanceKm(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

export function plzCoords(plz) {
  const hit = PLZ[String(plz || '').trim()];
  return hit ? { lat: hit[0], lon: hit[1], label: `${plz} ${hit[2]}` } : null;
}

export async function geocodePlz(plz) {
  if (!/^\d{4}$/.test(plz)) throw new Error('PLZ muss 4-stellig sein');
  const hit = plzCoords(plz);
  if (!hit) throw new Error(`PLZ ${plz} nicht gefunden`);
  return hit;
}
