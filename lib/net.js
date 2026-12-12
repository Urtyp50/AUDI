// HTTP-Helfer: Browser-ähnlicher Abruf, Datei-Cache, Parallelitäts-Limit.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const CACHE_DIR = path.resolve(process.env.CACHE_DIR || '.cache');

async function cacheGet(key, ttlMs) {
  const file = path.join(CACHE_DIR, key);
  try {
    const st = await fs.stat(file);
    if (Date.now() - st.mtimeMs > ttlMs) return null;
    return await fs.readFile(file, 'utf8');
  } catch {
    return null;
  }
}

async function cachePut(key, body) {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.writeFile(path.join(CACHE_DIR, key), body);
}

export async function fetchText(url, { ttlMs = 0, headers = {}, retries = 4 } = {}) {
  const key = crypto.createHash('sha1').update(url).digest('hex');
  if (ttlMs) {
    const hit = await cacheGet(key, ttlMs);
    if (hit) return hit;
  }
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'de-AT,de;q=0.9', ...headers },
        signal: AbortSignal.timeout(20000),
      });
      if (res.status === 429 || res.status === 503) {
        // Rate-Limit: kurz warten und erneut versuchen; bei langer Sperre sofort abbrechen
        const retryAfter = +res.headers.get('retry-after') || 0;
        if (retryAfter > 30 || i === retries) {
          // Lieber ältere Daten aus dem Cache als gar keine
          const stale = ttlMs ? await cacheGet(key, Infinity) : null;
          if (stale) return stale;
          throw new RateLimitError(url, retryAfter);
        }
        await sleep(retryAfter * 1000 || 3000 * (i + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} für ${url}`);
      const body = await res.text();
      if (ttlMs) await cachePut(key, body);
      return body;
    } catch (e) {
      if (e instanceof RateLimitError) throw e;
      lastErr = e;
      await sleep(600 * (i + 1));
    }
  }
  throw lastErr;
}

export class RateLimitError extends Error {
  constructor(url, retryAfter) {
    const min = Math.ceil(retryAfter / 60);
    super(`${new URL(url).hostname} drosselt die Abfragen${retryAfter ? ` (wieder in ca. ${min} min)` : ''}`);
    this.retryAfter = retryAfter;
  }
}

export function nextData(html) {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('Keine __NEXT_DATA__ gefunden (Seitenaufbau geändert?)');
  return JSON.parse(m[1]);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Führt fn für alle Elemente mit begrenzter Parallelität aus.
export async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      try {
        out[idx] = await fn(items[idx], idx);
      } catch (e) {
        out[idx] = { error: e.message };
      }
    }
  });
  await Promise.all(workers);
  return out;
}

export function stripHtml(s = '') {
  return s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|div)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&') // zuletzt: sonst würde aus "&amp;lt;" ein "<"
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}
