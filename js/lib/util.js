// Kleine hulpfuncties die zowel de winkel als het beheer gebruiken. Geen afhankelijkheden.

/** querySelector / querySelectorAll (als echte array). */
export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

/** Tekst veilig in HTML zetten. Gebruik dit voor ALLES wat uit data of invoer komt. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Bedrag in euro, Belgische notatie (bv. "€ 12,50"). */
export const euro = (n) => new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR' }).format(n || 0);

/** Afronden op 2 decimalen (centen). */
export const r2 = (n) => Math.round(n * 100) / 100;

/** Diepe kopie van gewone JSON-gegevens. */
export const clone = (o) => JSON.parse(JSON.stringify(o));

/** Is dit pad een filmpje (en geen foto)? */
export const isVideo = (path) => /\.(mp4|webm|mov|m4v)$/i.test(path || '');

/** Geldige https-link (bv. de Bambu Lab-link van een print). */
export const isHttpsLink = (u) => typeof u === 'string' && /^https:\/\/\S+$/.test(u.trim());

/** Datum van vandaag als JJJJ-MM-DD in de tijdzone van het toestel (niet UTC). */
export function todayISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Wil de bezoeker zo weinig mogelijk beweging (systeeminstelling)? */
export const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Percentage in Belgische notatie, bv. "87,5%". */
export const pct = (n) => n.toLocaleString('nl-BE', { maximumFractionDigits: 1 }) + '%';

/** Hexcode van een kleur netjes maken: "e4bd68", "#E4BD68" of "#fa0" → "#E4BD68" / "#FFAA00". Ongeldig → null. */
export function normalizeHex(s) {
  const m = String(s ?? '').trim().replace(/^#/, '').match(/^([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return '#' + h.toUpperCase();
}
