import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { read3mf, parseSliceInfo } from '../../js/lib/bambu.js';

const bestand = (n) => { const b = readFileSync(new URL(`../stresstest/bestanden/${n}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

test('geldige geslicede .3mf: platen, gram en printuren', async () => {
  const r = await read3mf(bestand('ok.gcode.3mf'));
  assert.equal(r.platen, 2);
  assert.equal(r.gram, 70.5);
  assert.equal(r.printuren, 3);
  assert.deepEqual(r.filament, ['PLA', 'PETG']);
});

test('kapotte, lege of niet-geslicede bestanden geven een duidelijke fout', async () => {
  for (const n of ['kapot.3mf', 'mini.3mf', 'leeg.3mf']) await assert.rejects(read3mf(bestand(n)), /geen geldig .3mf/);
  await assert.rejects(read3mf(bestand('niet-geslicet.3mf')), /nog niet geslicet/);
});

test('slice-info zonder gewicht per plaat telt het filament op', () => {
  const xml = '<plate><metadata key="prediction" value="3600"/><filament type="PLA" used_g="4.2"/><filament type="PLA" used_g="1"/></plate>';
  assert.deepEqual(parseSliceInfo(xml), { platen: 1, geslicedePlaten: 1, gram: 5.2, printuren: 1, filament: ['PLA'] });
});
