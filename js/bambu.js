// Leest een geslicede Bambu Studio-file (.gcode.3mf of .3mf) uit in de browser.
// Een .3mf is een zip-bestand; Bambu Studio zet na het slicen per plaat het gewicht en de printtijd
// in Metadata/slice_info.config. We hebben geen extra bibliotheek nodig: de browser kan zelf "deflate" uitpakken.

/** Zoekt één bestand in een zip en geeft de inhoud als tekst terug (of null). */
async function readZipEntry(buf, wanted) {
  const v = new DataView(buf);
  // Einde van de centrale map zoeken (staat in de laatste ±64 kB)
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Dit is geen geldig .3mf-bestand.');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nameLen));
    p += 46 + nameLen + extraLen + commLen;
    if (name.toLowerCase() !== wanted.toLowerCase()) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = new Uint8Array(buf, start, csize);
    if (method === 0) return dec.decode(data);
    if (method !== 8) throw new Error('Onbekende compressie in het .3mf-bestand.');
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return dec.decode(await new Response(stream).arrayBuffer());
  }
  return null;
}

const attr = (tag, key) => {
  const m = tag.match(new RegExp(`\\b${key}="([^"]*)"`));
  return m ? m[1] : null;
};

/** Haalt uit de slice-info: aantal platen, gram filament (zonder marge) en printuren. */
export function parseSliceInfo(xml) {
  const plates = xml.match(/<plate\b[\s\S]*?<\/plate>/g) || [];
  let gram = 0, sec = 0, sliced = 0;
  const filament = new Set();
  for (const pl of plates) {
    const meta = {};
    for (const m of pl.match(/<metadata\b[^>]*>/g) || []) meta[attr(m, 'key')] = attr(m, 'value');
    const w = parseFloat(meta.weight), t = parseFloat(meta.prediction);
    if (w > 0 || t > 0) sliced++;
    if (w > 0) gram += w;
    else for (const f of pl.match(/<filament\b[^>]*>/g) || []) gram += parseFloat(attr(f, 'used_g')) || 0;
    if (t > 0) sec += t;
    for (const f of pl.match(/<filament\b[^>]*>/g) || []) { const ty = attr(f, 'type'); if (ty) filament.add(ty); }
  }
  return {
    platen: plates.length,
    geslicedePlaten: sliced,
    gram: Math.round(gram * 10) / 10,
    printuren: Math.round((sec / 3600) * 100) / 100,
    filament: [...filament],
  };
}

/** Leest een .3mf-bestand (File of ArrayBuffer) en geeft de printgegevens terug. */
export async function read3mf(file) {
  const buf = file instanceof ArrayBuffer ? file : await file.arrayBuffer();
  const xml = await readZipEntry(buf, 'Metadata/slice_info.config');
  if (!xml) throw new Error('Dit bestand is nog niet geslicet. Slice eerst alle platen in Bambu Studio en kies dan "Bestand → Exporteren → Alle geslicede platen exporteren".');
  const r = parseSliceInfo(xml);
  if (!r.platen || !r.geslicedePlaten) throw new Error('Er staat geen gewicht of printtijd in dit bestand. Slice eerst alle platen in Bambu Studio.');
  return r;
}
