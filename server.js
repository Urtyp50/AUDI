// Kleiner Server: liefert die PWA aus und macht die Börsen-Abfragen
// (Browser dürfen willhaben/AutoScout24 wegen CORS nicht direkt abfragen).
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { runSearch } from './lib/search.js';
import { geocodePlz } from './lib/geo.js';

const PORT = +process.env.PORT || 8787;
const PUBLIC = path.resolve('public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json',
};

let running = null; // nur eine Suche gleichzeitig, damit die Börsen nicht überlastet werden

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/geocode') {
      return json(res, 200, await geocodePlz(url.searchParams.get('plz') || ''));
    }

    if (url.pathname === '/api/search') {
      // Antwort als NDJSON-Stream: Fortschrittszeilen, am Ende das Ergebnis.
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
      const send = (o) => res.write(JSON.stringify(o) + '\n');
      if (running) send({ type: 'progress', msg: 'Andere Suche läuft noch, warte…' });
      while (running) await running.catch(() => {});
      const q = Object.fromEntries(url.searchParams);
      const opts = {
        lat: q.lat, lon: q.lon,
        radius: Math.min(+q.radius || 150, 400),
        maxKm: +q.maxKm || 200000,
        includeAllroad: q.allroad === '1',
      };
      running = runSearch(opts, (msg) => send({ type: 'progress', msg }));
      try {
        send({ type: 'result', ...(await running) });
      } catch (e) {
        send({ type: 'error', msg: e.message });
      } finally {
        running = null;
      }
      return res.end();
    }

    // Statische Dateien
    let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
    if (p === '/' || p === '\\') p = '/index.html';
    const file = path.join(PUBLIC, p);
    if (!file.startsWith(PUBLIC)) return json(res, 403, { error: 'forbidden' });
    const body = await fs.readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': p.endsWith('sw.js') ? 'no-cache' : 'public, max-age=300',
    });
    res.end(body);
  } catch (e) {
    if (e.code === 'ENOENT') return json(res, 404, { error: 'not found' });
    if (!res.headersSent) json(res, 500, { error: e.message });
    else res.end();
  }
});

server.listen(PORT, () => {
  console.log(`A4 B8 Finder läuft auf http://localhost:${PORT}`);
});
