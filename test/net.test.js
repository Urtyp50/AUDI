import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripHtml } from '../lib/net.js';

test('stripHtml wandelt Entities nur einmal zurück', () => {
  assert.equal(stripHtml('Zahnriemen &amp; Wasserpumpe neu'), 'Zahnriemen & Wasserpumpe neu');
  assert.equal(stripHtml('&amp;lt;b&amp;gt;'), '&lt;b&gt;'); // nicht "<b>"
});
