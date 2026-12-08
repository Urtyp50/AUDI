import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../lib/analyze.js';

const NOW = new Date('2026-12-08');
const ad = (description, extra = {}) => ({ title: 'Audi A4 Avant 2.0 TDI', year: 2012, km: 150000, fuel: 'Diesel', description, ...extra });
const st = (a, k) => a.criteria[k].status;

test('lückenloses Serviceheft + Zahnriemen neu + 8-fach', () => {
  const a = analyze(ad('Lückenlos scheckheftgepflegt bei Audi. Zahnriemen inkl. Wasserpumpe bei 140.000 km gewechselt. 8-fach bereift auf Alufelgen. Rostfrei.'), NOW);
  assert.equal(st(a, 'service'), 'ok');
  assert.equal(st(a, 'belt'), 'ok');
  assert.equal(st(a, 'tyres'), 'ok');
  assert.equal(st(a, 'rust'), 'ok');
  assert.equal(a.engine.code, '2.0 TDI');
});

test('fehlendes Serviceheft ist negativ', () => {
  const a = analyze(ad('Serviceheft leider nicht vorhanden. Pickerl abgelaufen.'), NOW);
  assert.equal(st(a, 'service'), 'bad');
  assert.equal(st(a, 'pickerl'), 'bad');
});

test('Pickerl-Datum wird ausgewertet', () => {
  assert.equal(st(analyze(ad('Pickerl bis 09/2027'), NOW), 'pickerl'), 'ok');
  assert.equal(st(analyze(ad('§57a Pickerl gültig bis 01/2027'), NOW), 'pickerl'), 'partial');
  assert.equal(st(analyze(ad('Pickerl bis 05/2026'), NOW), 'pickerl'), 'bad');
  assert.equal(st(analyze(ad('', { structured: { pickerlUntil: '10/2027' } }), NOW), 'pickerl'), 'ok');
  assert.equal(st(analyze(ad('', { pickerlFlag: true }), NOW), 'pickerl'), 'partial');
});

test('neues ZMS und neuer Turbo, Querlenker erneuert', () => {
  const a = analyze(ad('Neues Zweimassenschwungrad samt Kupplung, Turbolader neu, Querlenker vorne erneuert, AGR Ventil getauscht.'), NOW);
  assert.equal(st(a, 'dmf'), 'ok');
  assert.equal(st(a, 'turbo'), 'ok');
  assert.equal(st(a, 'arms'), 'ok');
  assert.equal(st(a, 'egr'), 'ok');
});

test('DPF ausgeräumt und Rost sind Warnsignale', () => {
  const a = analyze(ad('DPF ausgeräumt, etwas Rost an der Heckklappe.'), NOW);
  assert.equal(st(a, 'dpf'), 'bad');
  assert.equal(st(a, 'rust'), 'bad');
});

test('TFSI: Steuerkette statt Zahnriemen, kein DPF', () => {
  const a = analyze({ title: 'Audi A4 Avant 1.8 TFSI', year: 2010, fuel: 'Benzin', description: 'Multitronic' }, NOW);
  assert.equal(a.engine.timing, 'chain');
  assert.equal(st(a, 'belt'), 'na');
  assert.equal(st(a, 'dpf'), 'na');
  assert.ok(a.warnings.some((w) => /Multitronic/.test(w.msg)));
});

test('Generation: B9-Bezeichnung wird erkannt', () => {
  assert.equal(analyze(ad('', { title: 'Audi A4 Avant 35 TDI', year: 2016 }), NOW).generation, 'B9');
  assert.equal(analyze(ad(''), NOW).generation, 'B8');
});

test('gutes Inserat bekommt mehr Punkte als leeres', () => {
  const good = analyze(ad('Lückenlos scheckheftgepflegt. Pickerl bis 10/2027. Zahnriemen neu. Kein Rost.'), NOW);
  const empty = analyze(ad('Verkaufe mein Auto.'), NOW);
  assert.ok(good.score > empty.score + 30, `${good.score} vs ${empty.score}`);
});
