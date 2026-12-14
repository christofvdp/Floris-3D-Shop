// Winkelgegevens: kleuren, prints en instellingen uit data/*.json, plus kleine vragen daarover
// ("heeft deze print een prijs?", "welke kleuren zijn op voorraad?").
import { $, $$, euro } from '../lib/util.js';
import { loadProduct } from '../lib/recolor.js';

/**
 * De gedeelde toestand van de winkel.
 * kleuren/producten/inst: inhoud van de JSON-bestanden; byColor: kleuren per id;
 * rc: per print-id een Promise<Recolorer> (zo wordt elke foto maar één keer geladen).
 */
export const S = { kleuren: [], producten: [], inst: {}, byColor: {}, rc: new Map() };

/** JSON ophalen zonder cache, zodat wijzigingen uit het beheer meteen zichtbaar zijn. */
export async function fetchJSON(path) {
  const r = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}

/** Nieuwe gegevens in de winkel zetten (bij het laden, of na opslaan in het beheer). */
export function setData({ kleuren, producten, inst }) {
  if (kleuren) { S.kleuren = kleuren; S.byColor = Object.fromEntries(kleuren.map((k) => [k.id, k])); }
  if (producten) { S.producten = producten; S.rc.clear(); }
  if (inst) S.inst = inst;
  applySettings();
}

export async function loadData() {
  const [k, p, i] = await Promise.all([fetchJSON('data/kleuren.json'), fetchJSON('data/producten.json'), fetchJSON('data/instellingen.json')]);
  setData({ kleuren: k.kleuren, producten: p.producten, inst: i });
}

/** Shopnaam, verkoper, jaartal en contact in de kop en voet van index.html invullen. */
function applySettings() {
  const i = S.inst;
  $$('[data-shopnaam]').forEach((el) => (el.textContent = i.shopNaam || '3D-shop'));
  $$('[data-verkoper]').forEach((el) => (el.textContent = i.verkoper || ''));
  $$('[data-jaar]').forEach((el) => (el.textContent = new Date().getFullYear()));
  const wrap = $('[data-contact-wrap]'), a = $('[data-contact]');
  if (wrap) {
    wrap.hidden = !i.contactEmail;
    if (i.contactEmail) { a.textContent = i.contactEmail; a.href = 'mailto:' + i.contactEmail; }
  }
}

/* ---------- Vragen over prints en kleuren ---------- */

/** Een print zonder (positieve) prijs is "op aanvraag". */
export const hasPrice = (p) => typeof p.prijs === 'number' && p.prijs > 0;
export const priceText = (p) => (hasPrice(p) ? euro(p.prijs) : 'Prijs op aanvraag');
/** Mag de koper de kleuren kiezen? (kleurkeuze: false = print zoals op de foto) */
export const colorOn = (p) => p.kleurkeuze !== false;
export const inStock = () => S.kleuren.filter((k) => k.voorraad);
export const visibleProducts = () => S.producten.filter((p) => p.zichtbaar !== false);
export const productById = (id) => S.producten.find((p) => p.id === id);
/** Levertijd in dagen. */
export const dagen = () => S.inst.levertijdDagen || 5;
/** Extra foto's en filmpjes van een print (veld `fotos`). */
export const extraMedia = (p) => (Array.isArray(p.fotos) ? p.fotos.filter((f) => typeof f === 'string' && f) : []);

const fmtMm = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
/** Afmetingen als tekst, bv. "120 × 80 × 35 mm (h × b × d)". Lege maten worden overgeslagen. */
export function sizeText(p) {
  const a = p.afmetingen || {};
  const parts = [['h', a.hoogte], ['b', a.breedte], ['d', a.diepte]].filter(([, v]) => typeof v === 'number' && v > 0);
  if (!parts.length) return p.formaat ? String(p.formaat) : ''; // `formaat`: oud tekstveld van vóór de afmetingen
  return `${parts.map(([, v]) => fmtMm(v)).join(' × ')} mm (${parts.map(([k]) => k).join(' × ')})`;
}

/** De inkleurmotor van een print (foto + zonemasker), één keer geladen en daarna hergebruikt. */
export function getRecolorer(p) {
  if (!S.rc.has(p.id)) {
    const job = loadProduct(p);
    job.catch(() => S.rc.delete(p.id)); // mislukt laden niet onthouden: later opnieuw proberen
    S.rc.set(p.id, job);
  }
  return S.rc.get(p.id);
}

/**
 * Beginkleuren voor een print: de kleur op de foto als die op voorraad is, anders de eerste kleur
 * op voorraad. Mag de koper niet kiezen, dan altijd de kleur op de foto.
 */
export function defaultSelection(p) {
  const stock = inStock();
  const sel = {};
  for (const z of p.zones) {
    const own = S.byColor[z.fotokleur];
    sel[z.id] = !colorOn(p) || (own && own.voorraad) ? z.fotokleur : stock[0]?.id;
  }
  return sel;
}
