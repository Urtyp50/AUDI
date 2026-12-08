// autoscout24.at — deckt auch gebrauchtwagen.at ab (gleiche Plattform / gleicher Bestand).
// Unterstützt echte Umkreissuche per lat/lon + zipr.
import { fetchText, nextData, pool, RateLimitError, stripHtml } from './net.js';

const DETAIL_TTL = 24 * 3600e3;

export function searchUrl({ lat, lon, radius = 150, maxKm = 200000, yearFrom = 2008, yearTo = 2016, page = 1 }) {
  const p = new URLSearchParams({
    atype: 'C', cy: 'A', body: '5', // 5 = Kombi
    kmto: maxKm, fregfrom: yearFrom, fregto: yearTo,
    size: 20, page, sort: 'age', desc: 1, ustate: 'N,U',
  });
  if (lat != null && lon != null) { p.set('lat', lat); p.set('lon', lon); p.set('zipr', radius); }
  return `https://www.autoscout24.at/lst/audi/a4?${p}`;
}

export async function search(opts, onProgress = () => {}) {
  const ads = [];
  for (let page = 1; page <= 20; page++) {
    const html = await fetchText(searchUrl({ ...opts, page }), { ttlMs: 10 * 60e3 });
    const p = nextData(html).props.pageProps;
    for (const l of p.listings || []) {
      if (l.searchResultSection && l.searchResultSection !== 'Main') continue; // keine "ähnlichen" Fremdtreffer
      const reg = l.tracking?.firstRegistration || ''; // "09-2011"
      ads.push({
        source: 'autoscout24',
        id: 'as-' + l.id,
        rawId: l.id,
        title: [l.vehicle.make, l.vehicle.model, l.vehicle.variant, l.vehicle.motorTypeName, l.vehicle.modelVersionInput]
          .filter(Boolean).join(' '),
        year: +reg.split('-')[1] || null,
        firstReg: reg.replace('-', '/'),
        km: +l.tracking?.mileage || null,
        price: l.price?.priceRaw ?? (+l.tracking?.price || null),
        zip: l.location?.zip,
        city: (l.location?.city || '').trim(),
        distance: l.location?.distanceToSearchLocationInKm ?? null,
        private: l.seller?.type === 'PrivateSeller',
        fuel: l.vehicle.fuel,
        transmission: l.vehicle.transmission,
        image: l.images?.[0] || null,
        url: 'https://www.autoscout24.at' + l.url,
        detailPath: l.url,
      });
    }
    onProgress(`AutoScout24: Seite ${page}/${p.numberOfPages}, ${ads.length} Inserate`);
    if (page >= (p.numberOfPages || 1)) break;
  }
  return ads;
}

// Bei Rate-Limit werden die restlichen Detailseiten übersprungen (Auto bleibt mit Basisdaten in der Liste).
export async function enrich(ads, onProgress = () => {}) {
  let done = 0;
  let blocked = null;
  await pool(ads, 4, async (ad) => {
    if (blocked) { ad.detailError = blocked; done++; return; }
    try {
      const html = await fetchText('https://www.autoscout24.at' + ad.detailPath, { ttlMs: DETAIL_TTL });
      const d = nextData(html).props.pageProps.listingDetails;
      const v = d.vehicle || {};
      ad.description = stripHtml(d.description || '');
      ad.variant = v.modelVersionInput || '';
      ad.kw = parseInt(v.powerInKw) || null;
      if (d.location?.latitude) ad.coords = { lat: d.location.latitude, lon: d.location.longitude };
      // Strukturierte Wartungsangaben des Händlers/Verkäufers
      ad.structured = {
        fullServiceHistory: v.hasFullServiceHistory ?? null,
        lastBeltService: v.lastBeltServiceDate || null,
        lastService: v.lastTechnicalServiceDate || null,
        pickerlUntil: v.nextVehicleSafetyInspection || null,
        owners: v.noOfPreviousOwners ?? null,
        hadAccident: v.hadAccident ?? null,
      };
    } catch (e) {
      ad.detailError = e.message;
      if (e instanceof RateLimitError) blocked = e.message;
    }
    if (++done % 10 === 0 || done === ads.length) onProgress(`AutoScout24: Details ${done}/${ads.length}`);
  });
  return blocked;
}
