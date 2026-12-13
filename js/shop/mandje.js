// Het mandje: wat de bezoeker gekozen heeft, bewaard in localStorage van de eigen browser.
// Een mandje-regel: { key, productId, kleuren: { [zoneId]: kleurId }, aantal (1–20), montage (bool) }
import { euro } from '../lib/util.js';
import { montagePrijs } from '../lib/prijs.js';
import { S, productById, colorOn, hasPrice } from './data.js';
import { updateBadge } from './ui.js';

const CART_KEY = 'f3d-mandje-v1';
export const MAX_AANTAL = 20;

const newKey = () => Math.random().toString(36).slice(2, 9);
const clampAantal = (n) => Math.max(1, Math.min(MAX_AANTAL, Math.round(Number(n)) || 1));

/** Een opgeslagen regel controleren en herstellen; onbruikbare regels vallen weg. */
function cleanItem(i) {
  if (!i || typeof i !== 'object' || typeof i.productId !== 'string') return null;
  return {
    key: typeof i.key === 'string' && i.key ? i.key : newKey(),
    productId: i.productId,
    kleuren: i.kleuren && typeof i.kleuren === 'object' ? i.kleuren : {},
    aantal: clampAantal(i.aantal),
    montage: !!i.montage,
  };
}

export const cart = {
  items: [],
  load() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(CART_KEY)); } catch { /* kapot of niet beschikbaar */ }
    this.items = Array.isArray(raw) ? raw.map(cleanItem).filter(Boolean) : [];
  },
  save() {
    try { localStorage.setItem(CART_KEY, JSON.stringify(this.items)); } catch { /* bv. opslag vol: mandje blijft in het geheugen */ }
    updateBadge(this.count());
  },
  count() { return this.items.reduce((a, i) => a + i.aantal, 0); },
  /** Toevoegen; dezelfde print met dezelfde kleuren en montagekeuze telt bij de bestaande regel op. */
  add(productId, kleuren, aantal, montage = false) {
    const same = this.items.find((i) => i.productId === productId && JSON.stringify(i.kleuren) === JSON.stringify(kleuren) && !!i.montage === !!montage);
    if (same) same.aantal = Math.min(MAX_AANTAL, same.aantal + aantal);
    else this.items.push({ key: newKey(), productId, kleuren, aantal, montage: !!montage });
    this.save();
  },
  clear() { this.items = []; this.save(); },
};

/**
 * Een mandje-regel controleren tegen de actuele prints en voorraad.
 * @returns {{p, ok:boolean, gone?:boolean, msg:string}} gone = print bestaat niet meer of is verborgen
 */
export function checkItem(item) {
  const p = productById(item.productId);
  if (!p || p.zichtbaar === false) return { p, ok: false, gone: true, msg: 'Deze print is niet meer beschikbaar.' };
  if (!colorOn(p)) return { p, ok: true, msg: '' };
  const problems = [];
  for (const z of p.zones) {
    const k = S.byColor[item.kleuren[z.id]];
    if (!k) problems.push(`kies opnieuw een kleur voor "${z.naam}"`);
    else if (!k.voorraad) problems.push(`${k.naam} (${z.naam}) is intussen op`);
  }
  return { p, ok: problems.length === 0, msg: problems.length ? 'Oei: ' + problems.join(', ') + '. Kies een andere kleur.' : '' };
}

/** Wil de koper dat Floris monteert, en moet deze print gemonteerd worden? */
export const wilMontage = (it, p) => !!(p?.montage && it.montage);

/** Prijs van een mandje-regel: print (null = op aanvraag) + montage door Floris (als gekozen en nodig). */
export function linePrice(it, p) {
  const print = hasPrice(p) ? p.prijs * it.aantal : null;
  const montage = wilMontage(it, p) ? montagePrijs(S.inst) * it.aantal : 0;
  return { print, montage, totaal: (print || 0) + montage };
}

/** Montagekeuze als tekst ('' als de print geen montage nodig heeft). */
export const montageText = (it, p) => (!p?.montage ? '' : wilMontage(it, p) ? `Floris monteert (+${euro(montagePrijs(S.inst))}/stuk)` : 'Zelf monteren');

/** Totaal als tekst: "€ 25,00", "Prijs op aanvraag" of "€ 25,00 + prijs op aanvraag". */
export const totalText = (total, askSome) => (askSome && !total ? 'Prijs op aanvraag' : euro(total) + (askSome ? ' + prijs op aanvraag' : ''));
