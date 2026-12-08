// Bewertet ein Inserat anhand Titel, Beschreibung und strukturierter Felder.
// Status je Kriterium: 'ok' (belegt), 'partial' (erwähnt, aber unklar),
// 'bad' (negativ / Warnsignal), 'unknown' (nicht erwähnt -> beim Verkäufer nachfragen),
// 'na' (für diesen Motor nicht relevant).

const WEIGHTS = {
  service: 35, pickerl: 12, belt: 12, dmf: 8, tyres: 4, rust: 8,
  dpf: 6, egr: 5, turbo: 6, arms: 4,
};

export const CRITERIA = [
  { key: 'service', label: 'Serviceheft lückenlos', ask: 'Ist das Serviceheft lückenlos (mit Rechnungen) und wo wurden die Services gemacht?' },
  { key: 'pickerl', label: 'Pickerl §57a', ask: 'Bis wann ist das §57a-Pickerl gültig, gab es Mängel im Gutachten?' },
  { key: 'belt', label: 'Zahnriemen', ask: 'Wann (km/Datum) wurde der Zahnriemen inkl. Wasserpumpe zuletzt gewechselt? Rechnung vorhanden?' },
  { key: 'dmf', label: 'Zweimassenschwungrad', ask: 'Wurde das Zweimassenschwungrad / die Kupplung schon getauscht?' },
  { key: 'tyres', label: '8-fach bereift', ask: 'Sind Sommer- und Winterreifen (8-fach) dabei, wie viel Profil?' },
  { key: 'rust', label: 'Kein Rost', ask: 'Gibt es Rost (Radläufe, Heckklappe, Schweller, Unterboden)?' },
  { key: 'dpf', label: 'DPF', ask: 'Ist der DPF original und funktionsfähig, wurde er getauscht/gereinigt?' },
  { key: 'egr', label: 'AGR', ask: 'Wurde das AGR-Ventil/Kühler gemacht, ist es original aktiv (nicht stillgelegt)?' },
  { key: 'turbo', label: 'Turbo', ask: 'Ist der Turbolader original oder getauscht, gibt es Leistungsverlust/Pfeifen?' },
  { key: 'arms', label: 'Querlenker', ask: 'Wurden die Querlenker vorne schon erneuert?' },
];

const POS = String.raw`(neu|erneuert|gewechselt|getauscht|ersetzt|gemacht|tausch|wechsel|komplett|frisch|ausgetauscht)`;

function lower(s) {
  return (s || '').toLowerCase().replace(/\s+/g, ' ');
}

function snippet(text, idx, len) {
  const a = Math.max(0, idx - 40);
  const b = Math.min(text.length, idx + len + 50);
  return (a > 0 ? '…' : '') + text.slice(a, b).trim() + (b < text.length ? '…' : '');
}

function find(text, re) {
  const m = re.exec(text);
  return m ? snippet(text, m.index, m[0].length) : null;
}

// Erkennt "neu/gewechselt" in der Nähe eines Bauteils (vor oder nach dem Wort).
function partReplaced(text, part) {
  return (
    // Punkt zwischen Ziffern (140.000 km) oder nach Abkürzungen (inkl.) ist kein Satzende
    find(text, new RegExp(`${part}(?:[^.!\\n]|\\d\\.\\d|\\b(?:inkl|incl|ca|bzw|lt|ggf|usw|tlw|zb|mit)\\.){0,60}?${POS}`)) ||
    find(text, new RegExp(`(neue[rsnm]?|erneuerte[rsnm]?|getauschte[rsnm]?)\\s+(\\S+\\s+){0,2}${part}`))
  );
}

export function detectEngine(t) {
  if (/(2[.,]7|3[.,]0)\s*tdi/.test(t))
    return { code: '2.7/3.0 TDI', fuel: 'Diesel', timing: 'chain', note: 'V6 TDI: Steuerkette hinten (teure Reparatur bei Kettenrasseln), Zahnriemen entfällt.' };
  if (/\btdi\b|2[.,]0\s*diesel|\bdiesel\b/.test(t))
    return { code: '2.0 TDI', fuel: 'Diesel', timing: 'belt', note: '2.0 TDI: Zahnriemen + Wasserpumpe alle ~180.000 km / 5 Jahre; frühe CAGA/CAGB auf Ölpumpen-Antrieb (Sechskant-Welle) achten.' };
  if (/1[.,]8\s*t?fsi|2[.,]0\s*t?fsi|\btfsi\b/.test(t))
    return { code: 'TFSI', fuel: 'Benzin', timing: 'chain', note: '1.8/2.0 TFSI (bis ~2011/12): bekannt für hohen Ölverbrauch (Kolbenringe) und Steuerkettenlängung – Nachweise prüfen!' };
  if (/3[.,]2\s*fsi/.test(t)) return { code: '3.2 FSI', fuel: 'Benzin', timing: 'chain', note: '3.2 FSI: Steuerkette.' };
  return { code: '?', fuel: null, timing: null, note: null };
}

// Grobe Generationsprüfung: B8 Avant = EZ 2008 bis 2015 (Facelift ab 2012).
export function classifyGeneration(ad, t) {
  if (/\bb9\b|\b(30|35|40|45|50) (tdi|tfsi)\b|virtual cockpit|matrix[- ]?led/.test(t)) return 'B9';
  if (/\bb7\b/.test(t)) return 'B7';
  if (/\bb8(\.5)?\b/.test(t)) return 'B8';
  if (!ad.year) return '?';
  if (ad.year < 2008) return 'B7';
  if (ad.year <= 2015) return 'B8';
  return 'B8?'; // 2016: Überschneidung B8/B9
}

function parseMonthYear(s) {
  const m = /(\d{1,2})\s*[/.-]\s*(\d{4}|\d{2})\b/.exec(s || '');
  if (!m) return null;
  let y = +m[2];
  if (y < 100) y += 2000;
  return { m: +m[1], y };
}

export function analyze(ad, now = new Date()) {
  const raw = [ad.title, ad.variant, ad.description, ad.equipment].filter(Boolean).join(' \n ');
  const t = lower(raw);
  const s = ad.structured || {};
  const engine = detectEngine(lower(`${ad.title} ${ad.variant} ${ad.fuel || ''} ${t.slice(0, 400)}`));
  if (!engine.fuel && ad.fuel) engine.fuel = ad.fuel;
  const diesel = engine.fuel === 'Diesel' || /diesel|tdi/.test(lower(ad.fuel));
  const c = {};
  const set = (key, status, evidence = null) => (c[key] = { status, evidence });

  // --- Serviceheft (wichtigstes Kriterium) ---
  let ev;
  if ((ev = find(t, /(kein|ohne|fehlende?s?|nicht vorhanden)[^.\n]{0,20}(service ?heft|scheckheft|servicebuch)|(service ?heft|scheckheft|servicebuch)[^.\n]{0,25}(fehlt|nicht vorhanden|verloren|lücken(?!los)|unvollständig)/)))
    set('service', 'bad', ev);
  else if ((ev = find(t, /lückenlos|lueckenlos|scheckheft ?gepflegt|scheckheftgepflegt|vollständige[sr]? (service|scheckheft)|servicegepflegt|service ?gepflegt|alle services? (bei|in|lt\.?|laut)|digitale[sr]? service ?(heft|historie|nachweis)|service ?(heft|buch|nachweis)e? (lückenlos|vollständig|komplett|gepflegt)|(audi|markenwerkstatt|vertragswerkstatt)[- ]?(service|gewartet|gepflegt)/)))
    set('service', 'ok', ev);
  else if (s.fullServiceHistory === true) set('service', 'ok', 'AutoScout24-Angabe: „Scheckheftgepflegt“ = ja');
  else if ((ev = find(t, /service ?heft|scheckheft|servicebuch|service ?nachweis|service ?rechnungen|servicehistorie/)))
    set('service', 'partial', ev);
  else set('service', 'unknown');

  // --- Pickerl §57a ---
  const pickNeg = find(t, /(ohne|kein|abgelaufene?s?)[^.\n]{0,12}(pickerl|§ ?57|begutachtung)|pickerl[^.\n]{0,15}(abgelaufen|fehlt|nicht)/);
  const pickDateTxt = /(pickerl|§ ?57 ?a|begutachtung|überprüfung)[^.\n]{0,40}?(\d{1,2}\s*[/.-]\s*(\d{4}|\d{2}))/.exec(t);
  const until = parseMonthYear(s.pickerlUntil) || (pickDateTxt ? parseMonthYear(pickDateTxt[2]) : null);
  if (pickNeg) set('pickerl', 'bad', pickNeg);
  else if (until) {
    const monthsLeft = (until.y - now.getFullYear()) * 12 + (until.m - (now.getMonth() + 1));
    const label = `gültig bis ${String(until.m).padStart(2, '0')}/${until.y}`;
    if (monthsLeft < 0) set('pickerl', 'bad', `Pickerl abgelaufen (${label})`);
    else if (monthsLeft < 4) set('pickerl', 'partial', `${label} – läuft bald ab`);
    else set('pickerl', 'ok', label);
  } else if ((ev = find(t, /(pickerl|§ ?57 ?a?|begutachtung)[^.\n]{0,25}(neu|gültig|frisch|aktuell|bis)|neue[sm]? (pickerl|§ ?57)/)))
    set('pickerl', 'ok', ev);
  else if (ad.pickerlFlag) set('pickerl', 'partial', 'willhaben-Filter „Pickerl §57a: Ja“ – Ablaufdatum unbekannt');
  else if ((ev = find(t, /pickerl|§ ?57/))) set('pickerl', 'partial', ev);
  else set('pickerl', 'unknown');

  // --- Zahnriemen / Steuertrieb ---
  if (engine.timing === 'chain') {
    if ((ev = partReplaced(t, '(steuerkette|kette)'))) set('belt', 'ok', 'Steuerkette: ' + ev);
    else set('belt', 'na', 'Motor mit Steuerkette – Kettenzustand prüfen');
  } else if (s.lastBeltService) set('belt', 'ok', `Letzter Zahnriemenwechsel laut Inserat: ${s.lastBeltService}`);
  else if ((ev = partReplaced(t, '(zahnriemen|zahnriehmen|zahnriemensatz|steuerriemen)'))) set('belt', 'ok', ev);
  else if ((ev = find(t, /(zahnriemen|zahnriehmen)[^.\n]{0,30}(fällig|ansteht|nicht gemacht|machen)/))) set('belt', 'bad', ev);
  else if ((ev = find(t, /zahnriemen|zahnriehmen/))) set('belt', 'partial', ev);
  else set('belt', 'unknown');

  // --- Zweimassenschwungrad ---
  if ((ev = partReplaced(t, '(zweimassen\\S*|zms|schwungrad|zweimassenschwungrad)'))) set('dmf', 'ok', ev);
  else if ((ev = find(t, /(zms|schwungrad|kupplung)[^.\n]{0,25}(defekt|rasselt|klappert|rupft|kaputt)/))) set('dmf', 'bad', ev);
  else if ((ev = partReplaced(t, '(kupplung|kupplungssatz)'))) set('dmf', 'partial', 'Nur Kupplung erwähnt: ' + ev);
  else set('dmf', 'unknown');

  // --- 8-fach bereift ---
  if ((ev = find(t, /8[- ]?fach|acht ?fach|sommer-? (und|&|\+|u\.?) ?winter ?(reifen|räder|bereifung)?|winter-? (und|&|\+|u\.?) ?sommer|winterräder|winterreifen auf (alu|felge)|2 sätze|zwei sätze|satz winter/)))
    set('tyres', 'ok', ev);
  else if ((ev = find(t, /4[- ]?fach bereift/))) set('tyres', 'bad', ev);
  else if ((ev = find(t, /winterreifen|sommerreifen|ganzjahresreifen/))) set('tyres', 'partial', ev);
  else set('tyres', 'unknown');

  // --- Rost ---
  if ((ev = find(t, /rostfrei|kein(en)? rost|ohne rost|rost ?frei|keinerlei rost|nicht rostig/))) set('rust', 'ok', ev);
  else if ((ev = find(t, /rost|korrosion|durchgerostet|rostansatz|rostbläschen/))) set('rust', 'bad', ev);
  else set('rust', 'unknown');

  // --- Diesel-Abgasstrang ---
  if (!diesel) {
    set('dpf', 'na'); set('egr', 'na');
  } else {
    if ((ev = find(t, /(dpf|partikelfilter)[^.\n]{0,25}(entfernt|ausgeräumt|leer|delete|off|stillgelegt|defekt|verstopft)|(dpf|partikel)[- ]?(off|delete)/))) set('dpf', 'bad', ev);
    else if ((ev = partReplaced(t, '(dpf|partikelfilter|dieselpartikelfilter)') || find(t, /(dpf|partikelfilter)[^.\n]{0,25}(gereinigt|regeneriert|freigebrannt)/))) set('dpf', 'ok', ev);
    // "DPF" im Titel ist nur die Modellbezeichnung -> nur die Beschreibung zählt
    else if ((ev = find(lower(ad.description), /\bdpf\b[^.\n]{0,30}(ok|funktion|einwandfrei|original|frei)|partikelfilter[^.\n]{0,30}(ok|funktion|einwandfrei|original)/))) set('dpf', 'partial', ev);
    else set('dpf', 'unknown');

    if ((ev = find(t, /(agr|abgasrückführung)[^.\n]{0,25}(stillgelegt|deaktiviert|blind|abgeklemmt|off|defekt)|agr[- ]?(off|delete)/))) set('egr', 'bad', ev);
    else if ((ev = partReplaced(t, '(agr|agr-ventil|agr ventil|agr-kühler|abgasrückführung\\S*)'))) set('egr', 'ok', ev);
    else set('egr', 'unknown');
  }

  // --- Turbo ---
  if ((ev = find(t, /(turbo|lader)[^.\n]{0,25}(defekt|pfeift|kaputt|ölverlust|schaden)/))) set('turbo', 'bad', ev);
  else if ((ev = partReplaced(t, '(turbo|turbolader|lader)'))) set('turbo', 'ok', ev);
  else set('turbo', 'unknown');

  // --- Querlenker ---
  if ((ev = partReplaced(t, '(querlenker|lenker|fahrwerk|achse)'))) set('arms', 'ok', ev);
  else if ((ev = find(t, /(querlenker|fahrwerk)[^.\n]{0,25}(defekt|knackt|klappert|ausgeschlagen)/))) set('arms', 'bad', ev);
  else set('arms', 'unknown');

  // --- Warnsignale & Pluspunkte ---
  const warnings = [];
  const plus = [];
  const W = (re, msg) => { const e = find(t, re); if (e) warnings.push({ msg, evidence: e }); };
  const P = (re, msg) => { const e = find(t, re); if (e) plus.push({ msg, evidence: e }); };
  W(/motorschaden|getriebeschaden|motor defekt|motor kaputt/, 'Motor-/Getriebeschaden erwähnt');
  W(/bastler|für export|nur export|exportfahrzeug|händler ?export|ohne gewähr.*(motor|getriebe)/, 'Bastler-/Exportfahrzeug');
  W(/unfall(?!frei)|unfallschaden|hagelschaden|reparierter? schaden/, 'Unfall/Schaden erwähnt');
  W(/ölverbrauch|öl ?verbrauch|verbraucht öl/, 'Ölverbrauch erwähnt');
  W(/kontrollleuchte|motorkontroll|fehlerspeicher|notlauf/, 'Warn-/Kontrollleuchte erwähnt');
  if (/multitronic/.test(t)) warnings.push({ msg: 'Multitronic (CVT) – bekannt anfälliges Getriebe', evidence: 'Multitronic' });
  if (engine.code === 'TFSI') warnings.push({ msg: 'TFSI vor 2012: Ölverbrauch / Steuerkette prüfen', evidence: engine.code });
  if (s.hadAccident === true) warnings.push({ msg: 'AutoScout24: Unfallfahrzeug = ja', evidence: '' });
  P(/unfallfrei/, 'Unfallfrei');
  P(/1\.? ?besitz|erstbesitz|ein ?besitzer|1 vorbesitzer/, 'Erstbesitz');
  P(/nichtraucher/, 'Nichtraucher');
  P(/garage(n)?(gepflegt|wagen|fahrzeug)?|garagiert/, 'Garagenwagen');
  P(/garantie|gewährleistung/, 'Garantie/Gewährleistung');
  P(/ölwechsel neu|service neu|frisch serviciert|großes service/, 'Service frisch gemacht');
  if (s.owners) plus.push({ msg: `${s.owners} Vorbesitzer`, evidence: 'AutoScout24-Angabe' });

  // --- Punkte (0–100) ---
  let max = 0, got = 0;
  for (const [k, w] of Object.entries(WEIGHTS)) {
    const st = c[k]?.status;
    if (st === 'na') continue;
    max += w;
    if (st === 'ok') got += w;
    else if (st === 'partial') got += w * 0.4;
    else if (st === 'bad') got -= w * (k === 'service' || k === 'pickerl' ? 1.2 : 0.8);
  }
  let score = (got / max) * 100;
  score -= warnings.length * 8;
  score += Math.min(plus.length, 4) * 2;
  if (ad.km) score += Math.max(-6, Math.min(6, (160000 - ad.km) / 10000)); // weniger km = leicht besser
  score = Math.round(Math.max(0, Math.min(100, score)));

  const questions = CRITERIA.filter((k) => ['unknown', 'partial'].includes(c[k.key]?.status)).map((k) => k.ask);

  return {
    criteria: c,
    engine,
    generation: classifyGeneration(ad, t),
    allroad: /allroad/.test(t),
    warnings,
    plus,
    score,
    questions,
  };
}
