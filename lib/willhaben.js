// willhaben.at (car4you.at leitet inzwischen ebenfalls auf willhaben weiter).
// willhaben kennt keine Umkreissuche für Autos -> Entfernung berechnen wir aus den
// Koordinaten der Detailseite.
import { fetchText, nextData, pool, RateLimitError, sleep, stripHtml } from './net.js';

const BASE = 'https://www.willhaben.at/iad/gebrauchtwagen/auto/audi-gebrauchtwagen/a4';
const DETAIL_TTL = 24 * 3600e3;

export function searchUrl({ maxKm = 200000, yearFrom = 2008, yearTo = 2016, page = 1 } = {}) {
  // CAR_TYPE=5 = Kombi / Family Van
  return `${BASE}?CAR_TYPE=5&MILEAGE_TO=${maxKm}&YEAR_MODEL_FROM=${yearFrom}&YEAR_MODEL_TO=${yearTo}&rows=90&sort=1&page=${page}`;
}

function attrs(list) {
  const o = {};
  for (const a of list?.attribute || []) o[a.name] = a.values.length > 1 ? a.values : a.values[0];
  return o;
}

export async function search(opts, onProgress = () => {}) {
  const ads = [];
  for (let page = 1; page <= 10; page++) {
    const html = await fetchText(searchUrl({ ...opts, page }), { ttlMs: 10 * 60e3 });
    const sr = nextData(html).props.pageProps.searchResult;
    const list = sr.advertSummaryList?.advertSummary || [];
    for (const a of list) {
      const at = attrs(a.attributes);
      ads.push({
        source: 'willhaben',
        id: 'wh-' + a.id,
        rawId: a.id,
        title: at.HEADING || a.description,
        year: +at.YEAR_MODEL || null,
        km: +at.MILEAGE || null,
        price: at.PRICE ? Math.round(+at.PRICE) : null,
        zip: at.POSTCODE,
        city: at.LOCATION,
        private: at.ISPRIVATE === '1',
        pickerlFlag: at.CONDITION_REPORT === '1' ? true : null,
        image: at.MMO || null,
        url: at.SEO_URL ? `https://www.willhaben.at/iad/${at.SEO_URL}` : `https://www.willhaben.at/iad/object?adId=${a.id}`,
        published: at.PUBLISHED_String || null,
      });
    }
    onProgress(`willhaben: Seite ${page}, ${ads.length}/${sr.rowsFound} Inserate`);
    if (ads.length >= sr.rowsFound || list.length === 0) break;
  }
  return ads;
}

// Lädt Beschreibung, Koordinaten, Leistung usw. nach.
// Bei Rate-Limit werden die restlichen Detailseiten übersprungen (Auto bleibt mit Basisdaten in der Liste).
export async function enrich(ads, onProgress = () => {}) {
  let done = 0;
  let blocked = null;
  await pool(ads, 2, async (ad) => {
    if (blocked) { ad.detailError = blocked; done++; return; }
    try {
      const url = `https://www.willhaben.at/iad/object?adId=${ad.rawId}`;
      const html = await fetchText(url, { ttlMs: DETAIL_TTL });
      const d = nextData(html).props.pageProps.advertDetails;
      const at = attrs(d.attributes);
      const [lat, lon] = String(at.COORDINATES || '').split(',').map(Number);
      if (lat && lon) ad.coords = { lat, lon };
      ad.description = stripHtml(at.DESCRIPTION || d.description || '');
      ad.variant = at['CAR_MODEL/MODEL_SPECIFICATION'] || '';
      ad.kw = +at['ENGINE/EFFECT'] || null;
      ad.fuel = at['ENGINE/FUEL'] === '100003' ? 'Diesel' : at['ENGINE/FUEL'] === '100001' ? 'Benzin' : null;
      ad.transmission = at.TRANSMISSION_RESOLVED || null;
      ad.firstReg = at.YEAR_MODEL_MONTH ? `${String(at.YEAR_MODEL_MONTH).padStart(2, '0')}/${ad.year}` : String(ad.year);
      ad.equipment = (d.equipmentList?.equipments || []).map((e) => e.value).join(', ');
      if (!ad.image && d.advertImageList?.advertImage?.[0]) ad.image = d.advertImageList.advertImage[0].mainImageUrl;
    } catch (e) {
      ad.detailError = e.message;
      if (e instanceof RateLimitError) blocked = e.message;
    }
    await sleep(250); // willhaben drosselt bei zu vielen Abrufen (HTTP 429)
    if (++done % 10 === 0 || done === ads.length) onProgress(`willhaben: Details ${done}/${ads.length}`);
  });
  return blocked;
}
