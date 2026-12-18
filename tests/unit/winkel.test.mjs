import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc, todayISO, isHttpsLink, normalizeHex } from '../../js/lib/util.js';
import { setData, sizeText, hasPrice } from '../../js/shop/data.js';
import { cart, checkItem, linePrice, totalText } from '../../js/shop/mandje.js';
import { normalizePhone, orderNumber, orderSummary } from '../../js/shop/bestelling.js';
import { checkModelLink, quoteMessage, quoteNumber } from '../../js/shop/offerte.js';

// Winkelgegevens zonder browser: setData raakt het DOM enkel via $$ (hier een lege lijst).
globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
setData({
  kleuren: [{ id: 'rood', naam: 'Rood', hex: '#f00', voorraad: true }, { id: 'blauw', naam: 'Blauw', hex: '#00f', voorraad: false }],
  producten: [
    { id: 'vis', naam: 'Vis', prijs: 5, zones: [{ id: 1, naam: 'Lijf', fotokleur: 'rood' }], montage: true, link: 'https://x.be/vis' },
    { id: 'box', naam: 'Box', prijs: null, kleurkeuze: false, zones: [{ id: 1, naam: 'Kast', fotokleur: 'blauw' }] },
  ],
  inst: { rekensleutel: { montage: 2 } },
});

test('esc maakt HTML onschadelijk', () => {
  assert.equal(esc('<b a="1">\'&'), '&lt;b a=&quot;1&quot;&gt;&#39;&amp;');
  assert.equal(esc(null), '');
});

test('todayISO gebruikt de lokale datum', () => {
  assert.equal(todayISO(new Date(2026, 0, 5, 0, 30)), '2026-01-05');
});

test('gsm-nummers', () => {
  assert.equal(normalizePhone('0470 12 34 56'), '0470123456');
  assert.equal(normalizePhone('+32 470/12.34.56'), '0470123456');
  assert.equal(normalizePhone('0032470123456'), '0470123456');
  assert.equal(normalizePhone('+31612345678'), '+31612345678');
  for (const fout of ['', 'abc', '047012345', '02 123 45 67']) assert.equal(normalizePhone(fout), null);
});

test('bestelnummer: datum + 3 tekens zonder verwarrende letters', () => {
  assert.match(orderNumber(new Date(2026, 11, 13)), /^F261213-[A-HJ-NP-Z2-9]{3}$/);
});

test('afmetingen als tekst', () => {
  assert.equal(sizeText({ afmetingen: { hoogte: 120, breedte: 80.25, diepte: 0 } }), '120 × 80,3 mm (h × b)');
  assert.equal(sizeText({ formaat: 'groot' }), 'groot');
  assert.equal(sizeText({}), '');
});

test('mandje: kleur op, print verdwenen, kleur vast', () => {
  assert.equal(checkItem({ productId: 'vis', kleuren: { 1: 'rood' } }).ok, true);
  assert.match(checkItem({ productId: 'vis', kleuren: { 1: 'blauw' } }).msg, /intussen op/);
  assert.equal(checkItem({ productId: 'weg', kleuren: {} }).gone, true);
  assert.equal(checkItem({ productId: 'box', kleuren: {} }).ok, true);
  assert.equal(hasPrice({ prijs: 0 }), false);
});

test('mandje: prijs per regel met montage, totaal als tekst', () => {
  assert.deepEqual(linePrice({ aantal: 3, montage: true }, { prijs: 5, montage: true }), { print: 15, montage: 6, totaal: 21 });
  assert.deepEqual(linePrice({ aantal: 1, montage: true }, { prijs: null }), { print: null, montage: 0, totaal: 0 });
  assert.equal(totalText(0, true), 'Prijs op aanvraag');
  assert.match(totalText(21, true), /21,00 \+ prijs op aanvraag/);
});

test('mandje: kapotte gegevens in localStorage worden opgekuist', () => {
  const store = {};
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) };
  for (const [raw, n] of [['{kapot', 0], ['{"a":1}', 0], ['[null, 5, {"productId":"vis","aantal":"99"}]', 1]]) {
    store['f3d-mandje-v1'] = raw;
    cart.load();
    assert.equal(cart.items.length, n, raw);
  }
  assert.equal(cart.items[0].aantal, 20);
  assert.deepEqual(cart.items[0].kleuren, {});
});

test('bestelmail: regels met kleuren, montage en Bambu-link', () => {
  const { lines, total } = orderSummary([{ productId: 'vis', kleuren: { 1: 'rood' }, aantal: 2, montage: true }, { productId: 'box', kleuren: {}, aantal: 1 }]);
  assert.equal(total, 14);
  assert.match(lines[0].text, /2 x Vis — €\s14,00\n {3}Lijf: Rood\n {3}Montage: Floris monteert/);
  assert.match(lines[0].text, /Printen via Bambu Lab: https:\/\/x\.be\/vis/);
  assert.equal(lines[1].sub, null);
  assert.match(lines[1].text, /prijs op aanvraag/);
  assert.equal(isHttpsLink(' https://a.b '), true);
});

// ---- Offerte aanvragen (MakerWorld-link) ----

test('offerte: link controleren', () => {
  assert.equal(checkModelLink('https://makerworld.com/nl/models/123-draak').ok, true);
  assert.equal(checkModelLink('  https://makerworld.com/en/models/1  ').link, 'https://makerworld.com/en/models/1');
  for (const fout of ['', 'makerworld.com/models/1', 'http://makerworld.com/x', 'javascript:alert(1)', 'https://maker world.com', 'https://localhost']) {
    assert.equal(checkModelLink(fout).ok, false, fout);
  }
});

test('offerte: nummer en mailtekst', () => {
  assert.match(quoteNumber(new Date(2026, 11, 18)), /^O261218-[A-HJ-NP-Z2-9]{3}$/);
  const m = quoteMessage({ nr: 'O261218-ABC', link: 'https://makerworld.com/nl/models/1', vragen: 'In het blauw?', gsm: '0470123456', email: 'a@b.be' });
  assert.match(m, /Link naar het model: https:\/\/makerworld\.com\/nl\/models\/1/);
  assert.match(m, /In het blauw\?/);
  assert.match(m, /Gsm: 0470123456/);
  assert.match(m, /E-mail: a@b\.be/);
  assert.match(m, /\/inputfloris3dshop/);
});

test('normalizeHex maakt hexcodes netjes en weigert onzin', () => {
  assert.equal(normalizeHex('e4bd68'), '#E4BD68');
  assert.equal(normalizeHex(' #E4BD68 '), '#E4BD68');
  assert.equal(normalizeHex('#fa0'), '#FFAA00');
  assert.equal(normalizeHex('#12345'), null);
  assert.equal(normalizeHex('#GGGGGG'), null);
  assert.equal(normalizeHex(''), null);
});
