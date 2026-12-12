const $ = (s) => document.querySelector(s);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};

const LABELS = {
  service: 'Serviceheft', pickerl: 'Pickerl §57a', belt: 'Zahnriemen', dmf: 'ZMS', tyres: '8-fach',
  rust: 'kein Rost', dpf: 'DPF', egr: 'AGR', turbo: 'Turbo', arms: 'Querlenker',
};
const ICON = { ok: '✔', partial: '~', bad: '✘', unknown: '?', na: '–' };
const STATUS_TXT = { ok: 'belegt', partial: 'erwähnt / unklar', bad: 'Problem', unknown: 'nicht erwähnt', na: 'nicht relevant' };

const INSPECT = [
  'Serviceheft + Rechnungen gesichtet, Stempel lückenlos, km plausibel (auch Pickerl-Gutachten vergleichen)',
  '§57a-Gutachten ansehen: gültig bis? Mängel / leichte Mängel notiert?',
  'Zahnriemen-Rechnung (inkl. Wasserpumpe) bei km / Datum',
  'Kaltstart: kein Rasseln (Kette/ZMS), kein blauer Rauch',
  'Kupplung/ZMS: im 3./4. Gang bei 1.200 U/min Gas geben → kein Ruckeln/Klappern; Leerlauf ohne Schlagen',
  'Turbo: gleichmäßiger Ladedruck, kein Pfeifen, kein Öl im Ladeluftschlauch',
  'DPF/AGR: keine Kontrollleuchte, Fehlerspeicher auslesen (VCDS/OBD)',
  'Rost: Radläufe hinten, Heckklappe (Kennzeichenleiste), Schweller, Wagenheberaufnahmen, Unterboden',
  'Querlenker vorne: Knacken über Unebenheiten / beim Lenken, Spurtreue',
  'Reifen: 8-fach? Profil & DOT-Alter beider Sätze',
  'Wasser im Fußraum / Reserveradmulde (Wasserkasten-Abläufe)',
  'Elektrik: MMI, Klima, Fensterheber, Heckklappe, Standheizung',
  'Ölverbrauch fragen (v.a. 1.8/2.0 TFSI), Ölstand & Ölfarbe prüfen',
  'Ankaufstest ÖAMTC/ARBÖ vereinbart',
];

let data = store.get('lastResult', null);
let loc = store.get('loc', null);
const favs = new Set(store.get('favs', []));
const nopes = new Set(store.get('nopes', [])); // weggewischt
const history = []; // für Rückgängig: { id, action }
let mode = store.get('mode', 'swipe');
const notes = store.get('notes', {});
const checks = store.get('checks', {});
const seenIds = new Set(store.get('seenIds', []));

// ---------- Modus ----------
// Lokal mit server.js: Live-Suche über /api/search.
// Auf GitHub Pages (statisch): Ergebnisse kommen aus data/results.json (alle 6 h neu gebaut),
// die App filtert selbst nach Standort und Umkreis.
let plzTable = null;
let STATIC = false;

function distanceKm(a, b) {
  if (!a || !b) return null;
  const R = 6371, toRad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(toRad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lon - a.lon) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

function acceptResult(msg) {
  // "neu" = seit der letzten Suche hinzugekommen
  const prevSeen = new Set(seenIds);
  msg.results.forEach((r) => { r.isNew = prevSeen.size > 0 && !prevSeen.has(r.id); seenIds.add(r.id); });
  store.set('seenIds', [...seenIds].slice(-3000));
  data = msg;
  store.set('lastResult', data);
}

async function staticSearch(prog) {
  prog.textContent = 'Lade aktuelle Daten…';
  const all = await (await fetch('data/results.json', { cache: 'no-store' })).json();
  const radius = +$('#radius').value, maxKm = +$('#maxKm').value, allroad = $('#allroad').checked;
  const results = all.results.filter((r) => {
    r.distance = distanceKm(loc, r.coords);
    if (r.distance != null && r.distance > radius) return false;
    if (r.km && r.km > maxKm) return false;
    if (r.analysis.allroad && !allroad) return false;
    return true;
  });
  acceptResult({ ...all, results });
  const age = Math.round((Date.now() - new Date(all.searchedAt)) / 36e5);
  prog.textContent = `Datenstand: vor ${age < 1 ? '<1' : age} h (wird automatisch alle 6 h aktualisiert)` +
    (all.errors.length ? ' · ⚠ ' + all.errors.join(' | ') : '');
}

// ---------- Standort ----------
function setLoc(l) {
  loc = l;
  store.set('loc', l);
  $('#locLabel').textContent = l ? `📍 ${l.label}` : 'Kein Standort gesetzt';
  renderPortalLinks();
}

$('#plz').addEventListener('change', async (e) => {
  const plz = e.target.value.trim();
  if (!/^\d{4}$/.test(plz)) return;
  try {
    plzTable ??= await (await fetch('data/plz-at.json')).json();
    const hit = plzTable[plz];
    if (!hit) throw new Error(`PLZ ${plz} nicht gefunden`);
    setLoc({ lat: hit[0], lon: hit[1], label: `${plz} ${hit[2]}`, plz });
  } catch (err) {
    $('#locLabel').textContent = '⚠ ' + err.message;
  }
});

$('#gps').addEventListener('click', () => {
  if (!navigator.geolocation) return alert('GPS wird nicht unterstützt');
  $('#locLabel').textContent = 'Standort wird ermittelt…';
  navigator.geolocation.getCurrentPosition(
    (p) => setLoc({ lat: +p.coords.latitude.toFixed(4), lon: +p.coords.longitude.toFixed(4), label: 'aktueller GPS-Standort' }),
    (e) => ($('#locLabel').textContent = '⚠ GPS: ' + e.message),
    { enableHighAccuracy: false, timeout: 15000 }
  );
});

$('#radius').addEventListener('input', (e) => { $('#radiusVal').textContent = e.target.value; store.set('radius', e.target.value); });

// ---------- Suche ----------
$('#go').addEventListener('click', async () => {
  if (!loc) return alert('Bitte zuerst PLZ eingeben oder GPS verwenden.');
  const btn = $('#go');
  const prog = $('#progress');
  btn.disabled = true;
  prog.hidden = false;
  prog.textContent = 'Starte Suche…';
  if (STATIC) {
    try { await staticSearch(prog); }
    catch (err) { prog.textContent = '⚠ Daten konnten nicht geladen werden: ' + err.message; }
    btn.disabled = false;
    return render();
  }
  const q = new URLSearchParams({
    lat: loc.lat, lon: loc.lon, radius: $('#radius').value, maxKm: $('#maxKm').value,
    allroad: $('#allroad').checked ? '1' : '0',
  });
  try {
    const res = await fetch('/api/search?' + q);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const msg = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (msg.type === 'progress') prog.textContent = msg.msg;
        if (msg.type === 'error') throw new Error(msg.msg);
        if (msg.type === 'result') {
          acceptResult(msg);
          prog.textContent = msg.errors.length ? '⚠ ' + msg.errors.join(' | ') : '';
          prog.hidden = !msg.errors.length;
        }
      }
    }
  } catch (err) {
    prog.textContent = '⚠ Suche fehlgeschlagen: ' + err.message + (navigator.onLine ? '' : ' (offline – zeige letzte Ergebnisse)');
  } finally {
    btn.disabled = false;
    render();
  }
});

// ---------- Anzeige ----------
const filterIds = ['fService', 'fPickerl', 'fBelt', 'fNoWarn', 'fDiesel', 'fDup', 'fPrice', 'sort'];
const savedFilters = store.get('filters', {});
for (const id of filterIds) {
  const el = $('#' + id);
  if (id in savedFilters) el.type === 'checkbox' ? (el.checked = savedFilters[id]) : (el.value = savedFilters[id]);
  el.addEventListener('input', () => {
    store.set('filters', Object.fromEntries(filterIds.map((f) => { const e = $('#' + f); return [f, e.type === 'checkbox' ? e.checked : e.value]; })));
    render();
  });
}

function passes(r) {
  const c = r.analysis.criteria;
  if ($('#fService').checked && c.service.status !== 'ok') return false;
  if ($('#fPickerl').checked && c.pickerl.status !== 'ok') return false;
  if ($('#fBelt').checked && !['ok', 'na'].includes(c.belt.status)) return false;
  if ($('#fNoWarn').checked && r.analysis.warnings.length) return false;
  if ($('#fDiesel').checked && !/TDI/.test(r.analysis.engine.code)) return false;
  if ($('#fDup').checked && r.duplicateOf) return false;
  const maxP = +$('#fPrice').value;
  if (maxP && r.price && r.price > maxP) return false;
  return true;
}

const SORTS = {
  score: (a, b) => b.analysis.score - a.analysis.score,
  distance: (a, b) => (a.distance ?? 999) - (b.distance ?? 999),
  price: (a, b) => (a.price ?? 1e9) - (b.price ?? 1e9),
  km: (a, b) => (a.km ?? 1e9) - (b.km ?? 1e9),
  year: (a, b) => (b.year ?? 0) - (a.year ?? 0),
};

const fmt = (n) => (n == null ? '?' : n.toLocaleString('de-AT'));
const scoreColor = (s) => (s >= 65 ? 'var(--ok)' : s >= 45 ? 'var(--partial)' : 'var(--bad)');

function render() {
  const list = $('#list');
  list.innerHTML = '';
  if (!data) return;
  $('#filterPanel').hidden = false;
  $('#modeBar').hidden = false;
  paintModes();
  // Merkliste & Weggewischt ignorieren die Filter, damit nichts "verschwindet"
  const pool = mode === 'favs' ? data.results.filter((r) => favs.has(r.id))
    : mode === 'trash' ? data.results.filter((r) => nopes.has(r.id))
    : data.results.filter((r) => passes(r) && !nopes.has(r.id) && (mode === 'list' || !favs.has(r.id)));
  const shown = pool.sort(SORTS[$('#sort').value]);
  $('#swipeBar').hidden = mode !== 'swipe';
  const when = new Date(data.searchedAt).toLocaleString('de-AT', { dateStyle: 'short', timeStyle: 'short' });
  const nNew = data.results.filter((r) => r.isNew).length;
  const what = { swipe: 'noch zu bewerten', list: 'angezeigt', favs: 'gemerkt', trash: 'weggewischt' }[mode];
  $('#meta').textContent = `${shown.length} ${what} · ${data.results.length} gesamt · Suche vom ${when}${nNew ? ` · ${nNew} neu` : ''}`;
  if (!shown.length) {
    list.innerHTML = `<p class="empty">${{
      swipe: 'Alles durchgeswiped! 🎉 Schau in die Merkliste ★ – oder lockere die Filter.',
      list: 'Keine Treffer mit diesen Filtern. Tipp: „nur Serviceheft belegt“ abschalten, viele Verkäufer schreiben es nicht dazu – dann nachfragen!',
      favs: 'Noch nichts gemerkt. Nach rechts wischen oder ★ tippen.',
      trash: 'Nichts weggewischt.',
    }[mode]}</p>`;
    return;
  }
  const tpl = $('#cardTpl');
  if (mode === 'swipe') {
    const c = card(tpl, shown[0]);
    c.classList.add('big');
    list.appendChild(c);
  } else {
    for (const r of shown) list.appendChild(card(tpl, r));
  }
}

function card(tpl, r) {
  const n = tpl.content.firstElementChild.cloneNode(true);
  const a = r.analysis;
  if (r.isNew) n.classList.add('new');
  const img = n.querySelector('img');
  if (r.image) img.src = r.image; else img.remove();
  const link = n.querySelector('h3 a');
  link.href = r.url;
  link.textContent = r.title;
  const sc = n.querySelector('.score');
  sc.textContent = a.score;
  sc.style.color = scoreColor(a.score);
  n.querySelector('.facts').innerHTML =
    `<b>€ ${fmt(r.price)}</b> · ${fmt(r.km)} km · EZ ${r.firstReg || r.year} · ${r.kw ? r.kw + ' kW · ' : ''}` +
    `${r.distance != null ? r.distance + ' km entfernt' : 'Entfernung ?'} · ${esc(r.zip || '')} ${esc(r.city || '')}`;
  const tags = n.querySelector('.tags');
  const tag = (t, cls = '') => tags.insertAdjacentHTML('beforeend', `<span class="tag ${cls}">${esc(t)}</span>`);
  tag(r.source === 'autoscout24' ? 'AutoScout24' : 'willhaben', 'src');
  if (r.isNew) tag('NEU', 'newt');
  tag(r.private ? 'Privat' : 'Händler');
  tag(a.engine.code);
  if (a.generation !== 'B8') tag(a.generation === 'B8?' ? 'B8 oder B9? (2016)' : a.generation);
  if (r.transmission) tag(r.transmission);
  for (const p of a.plus.slice(0, 4)) tag('+ ' + p.msg);

  const crit = n.querySelector('.crit');
  for (const [k, v] of Object.entries(a.criteria)) {
    crit.insertAdjacentHTML('beforeend', `<li class="${v.status}" title="${STATUS_TXT[v.status]}">${ICON[v.status]} ${LABELS[k]}</li>`);
  }
  n.querySelector('.warn').innerHTML = a.warnings.map((w) => `⚠ ${esc(w.msg)}`).join('<br>');

  // Details
  n.querySelector('.engine').textContent = a.engine.note || '';
  n.querySelector('.evidence').innerHTML = Object.entries(a.criteria)
    .filter(([, v]) => v.evidence)
    .map(([k, v]) => `<div><b>${LABELS[k]} (${STATUS_TXT[v.status]}):</b> ${esc(v.evidence)}</div>`)
    .join('') + a.warnings.map((w) => `<div><b>⚠ ${esc(w.msg)}:</b> ${esc(w.evidence)}</div>`).join('');
  n.querySelector('.questions').innerHTML = a.questions.map((q) => `<li>${esc(q)}</li>`).join('') || '<li>Alles Wichtige ist im Inserat erwähnt, trotzdem Belege zeigen lassen.</li>';
  n.querySelector('.copyQ').addEventListener('click', async (e) => {
    const txt = `Hallo,\n\nich interessiere mich für Ihren Audi A4 Avant (${r.url}).\nKönnten Sie mir bitte folgende Fragen beantworten:\n\n` +
      a.questions.map((q, i) => `${i + 1}. ${q}`).join('\n') + `\n\nDanke und liebe Grüße`;
    await navigator.clipboard.writeText(txt).catch(() => prompt('Kopieren:', txt));
    e.target.textContent = 'Kopiert ✔';
  });
  const insp = n.querySelector('.inspect');
  const done = checks[r.id] || [];
  INSPECT.forEach((txt, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<label><input type="checkbox" ${done.includes(i) ? 'checked' : ''}> ${esc(txt)}</label>`;
    li.querySelector('input').addEventListener('change', (e) => {
      const s = new Set(checks[r.id] || []);
      e.target.checked ? s.add(i) : s.delete(i);
      checks[r.id] = [...s];
      store.set('checks', checks);
    });
    insp.appendChild(li);
  });
  const note = n.querySelector('.note');
  note.value = notes[r.id] || '';
  note.addEventListener('input', () => { notes[r.id] = note.value; store.set('notes', notes); });

  const fav = n.querySelector('.fav');
  const paintFav = () => (fav.textContent = favs.has(r.id) ? '★' : '☆');
  paintFav();
  fav.addEventListener('click', () => {
    favs.has(r.id) ? favs.delete(r.id) : favs.add(r.id);
    store.set('favs', [...favs]);
    paintFav();
    if (mode === 'swipe' && favs.has(r.id)) decide(r.id, 'like', n);
    else if (mode === 'favs') render();
  });
  if (mode === 'trash') {
    const b = document.createElement('button');
    b.className = 'restore';
    b.textContent = '↺ Wiederherstellen';
    b.addEventListener('click', () => { nopes.delete(r.id); store.set('nopes', [...nopes]); render(); });
    n.appendChild(b);
  } else {
    makeSwipeable(n, r.id);
  }
  return n;
}

// ---------- Swipen ----------
// Nach links = weg, nach rechts = merken. Funktioniert in "Swipen" und "Liste".
function decide(id, action, el) {
  if (action === 'nope') { nopes.add(id); favs.delete(id); }
  else { favs.add(id); nopes.delete(id); }
  store.set('nopes', [...nopes]);
  store.set('favs', [...favs]);
  history.push({ id, action });
  if (navigator.vibrate) navigator.vibrate(15);
  if (el) {
    el.classList.add('fly');
    const dir = action === 'nope' ? -1 : 1;
    el.style.transform = `translateX(${dir * (window.innerWidth + 200)}px) rotate(${dir * 25}deg)`;
    el.style.opacity = '0';
    setTimeout(render, 260);
  } else render();
}

function undo() {
  const last = history.pop();
  if (!last) return;
  if (last.action === 'nope') nopes.delete(last.id); else favs.delete(last.id);
  store.set('nopes', [...nopes]);
  store.set('favs', [...favs]);
  render();
}

function makeSwipeable(el, id) {
  const stamp = el.querySelector('.stamp');
  let x0 = null, y0 = 0, dx = 0, dragging = false;
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('input, textarea, button, select, summary, details[open] *')) return;
    x0 = e.clientX; y0 = e.clientY; dx = 0; dragging = false;
  });
  el.addEventListener('pointermove', (e) => {
    if (x0 == null) return;
    dx = e.clientX - x0;
    const dy = e.clientY - y0;
    if (!dragging) {
      if (Math.abs(dx) < 12) return;
      if (Math.abs(dy) > Math.abs(dx)) { x0 = null; return; } // vertikal = scrollen
      dragging = true;
      el.setPointerCapture(e.pointerId);
      el.classList.add('dragging');
    }
    el.style.transform = `translateX(${dx}px) rotate(${dx / 20}deg)`;
    stamp.className = 'stamp ' + (dx < 0 ? 'nope' : 'like');
    stamp.textContent = dx < 0 ? 'WEG' : 'MERKEN';
    stamp.style.opacity = Math.min(Math.abs(dx) / 100, 1);
  });
  const end = () => {
    if (x0 == null) return;
    x0 = null;
    el.classList.remove('dragging');
    if (!dragging) return;
    const limit = Math.min(120, el.offsetWidth * 0.3);
    if (Math.abs(dx) > limit) return decide(id, dx < 0 ? 'nope' : 'like', el);
    el.classList.add('back');
    el.style.transform = '';
    stamp.style.opacity = 0;
    setTimeout(() => el.classList.remove('back'), 220);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  // Nach einem Wisch keinen Link öffnen
  el.addEventListener('click', (e) => { if (dragging) { e.preventDefault(); e.stopPropagation(); dragging = false; } }, true);
}

const topCard = () => document.querySelector('#list .card');
const topId = () => {
  const shownTitle = topCard()?.querySelector('h3 a')?.href;
  return data?.results.find((r) => r.url === shownTitle)?.id;
};
$('#btnNope').addEventListener('click', () => { const id = topId(); if (id) decide(id, 'nope', topCard()); });
$('#btnLike').addEventListener('click', () => { const id = topId(); if (id) decide(id, 'like', topCard()); });
$('#btnUndo').addEventListener('click', undo);
document.addEventListener('keydown', (e) => {
  if (mode !== 'swipe' || e.target.closest('input, textarea, select')) return;
  if (e.key === 'ArrowLeft') $('#btnNope').click();
  if (e.key === 'ArrowRight') $('#btnLike').click();
  if (e.key === 'Backspace') { e.preventDefault(); undo(); }
});

function paintModes() {
  const count = {
    swipe: data.results.filter((r) => passes(r) && !nopes.has(r.id) && !favs.has(r.id)).length,
    list: data.results.filter((r) => passes(r) && !nopes.has(r.id)).length,
    favs: data.results.filter((r) => favs.has(r.id)).length,
    trash: data.results.filter((r) => nopes.has(r.id)).length,
  };
  for (const b of document.querySelectorAll('#modeBar .mode')) {
    b.classList.toggle('active', b.dataset.mode === mode);
    b.querySelector('.n')?.remove();
    b.insertAdjacentHTML('beforeend', `<span class="n">${count[b.dataset.mode]}</span>`);
  }
}
for (const b of document.querySelectorAll('#modeBar .mode')) {
  b.addEventListener('click', () => { mode = b.dataset.mode; store.set('mode', mode); render(); window.scrollTo({ top: $('#modeBar').offsetTop - 8, behavior: 'smooth' }); });
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Links zur manuellen Suche direkt auf den Börsen (mit vorausgefüllten Filtern)
function renderPortalLinks() {
  const km = Math.round(+$('#maxKm').value) || 200000; // nur eine Zahl in den Links
  const r = $('#radius').value || 150;
  const as = new URLSearchParams({ atype: 'C', cy: 'A', body: 5, kmto: km, fregfrom: 2008, fregto: 2016, zipr: r, sort: 'age', desc: 1 });
  if (loc) { as.set('lat', loc.lat); as.set('lon', loc.lon); }
  const links = [
    ['willhaben', `https://www.willhaben.at/iad/gebrauchtwagen/auto/audi-gebrauchtwagen/a4?CAR_TYPE=5&MILEAGE_TO=${km}&YEAR_MODEL_FROM=2008&YEAR_MODEL_TO=2016&sort=1`],
    ['AutoScout24', `https://www.autoscout24.at/lst/audi/a4?${as}`],
    ['gebrauchtwagen.at', `https://www.gebrauchtwagen.at/angebote/audi/a4`],
  ];
  $('#portalLinks').innerHTML = links.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)} ↗</a>`).join('');
}

// ---------- Init ----------
$('#radius').value = store.get('radius', 150);
$('#radiusVal').textContent = $('#radius').value;
if (loc) { setLoc(loc); if (loc.plz) $('#plz').value = loc.plz; } else renderPortalLinks();
$('#maxKm').addEventListener('change', renderPortalLinks);
render();

// Statischer Modus? (data/results.json existiert nur im GitHub-Pages-Build)
fetch('data/results.json', { method: 'HEAD', cache: 'no-store' }).then((r) => {
  STATIC = r.ok;
  if (STATIC) $('#go').textContent = 'Suchen (aktuelle Daten laden)';
}).catch(() => {});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
