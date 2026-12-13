import { test } from 'node:test';
import assert from 'node:assert/strict';
import { berekenPrijs, rekensleutel, montagePrijs, winst, REKENSLEUTEL } from '../../js/lib/prijs.js';

const inst = { rekensleutel: { filamentPerKg: 25, filamentToeslag: 30, kostPerUur: 0.1, extraPlaat: 0.5, montage: 2, marge: 100 } };

test('productieprijs: filament + printtijd + extra platen', () => {
  // 100 g × 1,3 = 130 g → € 3,25; 10 u × 0,10 = € 1; 2 platen → 1 × 0,50
  const r = berekenPrijs({ gram: 100, printuren: 10, platen: 2 }, inst);
  assert.equal(r.gramMetMarge, 130);
  assert.equal(r.filament, 3.25);
  assert.equal(r.printtijd, 1);
  assert.equal(r.extraPlaten, 0.5);
  assert.equal(r.productie, 4.75);
  assert.equal(r.voorstel, 9.5); // +100%, afgerond op 50 cent naar boven
});

test('productieprijs: niets ingevuld = null, rare waarden worden genegeerd', () => {
  assert.equal(berekenPrijs({}, inst), null);
  assert.equal(berekenPrijs({ gram: -5, printuren: 0 }, inst), null);
  assert.equal(berekenPrijs({ gram: 10, platen: 0 }, inst).platen, 1);
});

test('rekensleutel: standaardwaarden als instellingen.json niets bevat', () => {
  assert.deepEqual(rekensleutel({}), REKENSLEUTEL);
  assert.equal(montagePrijs({ rekensleutel: { montage: 3 } }), 3);
});

test('winst in euro en % van de productieprijs', () => {
  assert.deepEqual(winst({ prijs: 15, productieprijs: 10 }), { winst: 5, opProductie: 50 });
  assert.equal(winst({ prijs: null, productieprijs: 10 }), null);
  assert.equal(winst({ prijs: 10, productieprijs: 0 }), null);
});
