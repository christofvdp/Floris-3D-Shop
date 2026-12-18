// Een offerte aanvragen voor een model dat de bezoeker zelf op MakerWorld vond.
// De aanvraag gaat als e-mail via Web3Forms naar Floris (dezelfde sleutel als de bestellingen).
// De site haalt zelf niets op van MakerWorld (dat blokkeert MakerWorld vanaf een website):
// de prijsberekening met de rekensleutel gebeurt pas wanneer de link via /inputfloris3dshop verwerkt wordt.
import { CONFIG } from '../config.js';
import { orderNumber } from './bestelling.js';
import { S } from './data.js';

/** Waar bezoekers modellen kunnen zoeken. */
export const MAKERWORLD_URL = 'https://makerworld.com/';

/** Nummer van een aanvraag, zoals O261218-K7Q (zelfde opbouw als een bestelnummer, maar met O). */
export const quoteNumber = (d = new Date()) => 'O' + orderNumber(d).slice(1);

/** Is dit een bruikbare link naar een model? Moet een volledige https-link zijn. */
export function checkModelLink(v) {
  const s = String(v || '').trim();
  if (!s || /\s/.test(s)) return { ok: false };
  let u;
  try { u = new URL(s); } catch { return { ok: false }; }
  if (u.protocol !== 'https:' || !u.hostname.includes('.')) return { ok: false };
  return { ok: true, link: s };
}

/**
 * Tekst van de mail aan Floris.
 * `a` = { nr, link, vragen, gsm, email, naam? } (al gecontroleerd).
 */
export function quoteMessage(a) {
  return [
    `Nieuwe offerteaanvraag ${a.nr}`,
    '',
    `Voornaam: ${a.naam || '-'}`,
    `Gsm: ${a.gsm}`,
    `E-mail: ${a.email}`,
    '',
    `Link naar het model: ${a.link}`,
    '',
    '--- Vragen en opmerkingen van de klant ---',
    a.vragen || '-',
    '',
    '--- Prijsberekening ---',
    'Nog niet berekend: de site kan MakerWorld niet zelf uitlezen.',
    'Geef de link door via /inputfloris3dshop: dan komt er een prijsvoorstel volgens de rekensleutel',
    '(gewicht, printtijd en foto worden dan van MakerWorld gehaald).',
    'De klant kreeg nog geen prijs te zien: laat hem daarna zelf weten wat het kost.',
  ].join('\n');
}

/** Verstuurt de aanvraag. Gooit een fout als de mail niet vertrokken is. @returns {{nr}} */
export async function sendQuote(a) {
  const nr = quoteNumber();
  const res = await fetch('https://api.web3forms.com/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      access_key: CONFIG.web3formsKey,
      subject: `💬 Offerteaanvraag ${nr}${a.naam ? ` – ${a.naam}` : ''}`,
      from_name: S.inst?.shopNaam || '3D-shop',
      name: a.naam || 'Offerteaanvraag',
      email: a.email,
      phone: a.gsm,
      message: quoteMessage({ ...a, nr }),
      botcheck: false,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || 'Versturen mislukt');
  return { nr };
}
