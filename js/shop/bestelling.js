// Een bestelling versturen: als e-mail via Web3Forms, en (als dat lukt) ook naar de privé klantenlijst.
// Er wordt niets online betaald; de mail bevat alles wat Floris nodig heeft.
import { CONFIG } from '../config.js';
import { euro, isHttpsLink } from '../lib/util.js';
import { naarKlantenlijst } from '../lib/klantenlijst.js';
import { S, productById, colorOn, getRecolorer, dagen, sizeText } from './data.js';
import { choicesFor, loadImage } from '../lib/recolor.js';
import { linePrice, montageText } from './mandje.js';

/** sessionStorage-sleutel: de laatste bestelling, voor de bedankpagina. */
export const LAST_ORDER_KEY = 'f3d-laatste-bestelling';

/**
 * Gsm-nummer opkuisen. Belgische gsm (04…, +32 4…, 0032 4…) wordt 04xxxxxxxx;
 * een buitenlands nummer met + blijft staan. Ongeldig → null.
 */
export function normalizePhone(v) {
  const s = String(v || '').replace(/[\s./()-]/g, '');
  if (/^(\+32|0032)4\d{8}$/.test(s)) return '0' + s.replace(/^(\+32|0032)/, '');
  if (/^04\d{8}$/.test(s)) return s;
  if (/^\+\d{8,15}$/.test(s)) return s;
  return null;
}

/** Bestelnummer zoals F261213-K7Q: datum + 3 tekens zonder verwarrende letters (geen I, O, 0, 1). */
export function orderNumber(d = new Date()) {
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let r = ''; for (let i = 0; i < 3; i++) r += abc[Math.floor(Math.random() * abc.length)];
  return `F${ymd}-${r}`;
}

/**
 * Overzicht van de mandje-regels voor mail, klantenlijst en bedankpagina.
 * Per regel: text (voor de mail), naam, aantal, cols (kleuren + montage), sub (regeltotaal of null = op aanvraag),
 * montage, print (bedragen × aantal) en productie (productieprijs × aantal of null).
 */
export function orderSummary(items) {
  let total = 0;
  const lines = items.map((it, i) => {
    const p = productById(it.productId);
    const lp = linePrice(it, p); total += lp.totaal;
    const sub = lp.print == null ? null : lp.totaal;
    const cols = !colorOn(p) ? 'kleuren zoals op de foto' : p.zones.map((z) => `${z.naam}: ${S.byColor[it.kleuren[z.id]]?.naam || '?'}`).join(' | ');
    const mont = montageText(it, p);
    const link = `\n   Printen via Bambu Lab: ${isHttpsLink(p.link) ? p.link.trim() : '(geen link ingevuld bij deze print)'}`;
    const prijsTxt = sub == null ? 'prijs op aanvraag' + (lp.montage ? ` + ${euro(lp.montage)} montage` : '') : euro(sub);
    return {
      kleuren: colorOn(p) ? p.zones.map((z) => { const k = S.byColor[it.kleuren[z.id]]; return { zone: z.naam, naam: k?.naam || '?', hex: k?.hex || '#888888' }; }) : [],
      montageTxt: mont, prijsTxt, bambu: isHttpsLink(p.link) ? p.link.trim() : '',
      // Afdrukinstructies voor Floris (komen enkel in zijn mail, niet in die van de klant).
      printInfo: { afmetingen: sizeText(p), gram: p.gram || 0, printuren: p.printuren || 0, platen: p.platen || 0, opmerking: p.opmerking || '' },
      text: `${i + 1}) ${it.aantal} x ${p.naam} — ${prijsTxt}\n   ${cols}${mont ? `\n   Montage: ${mont}` : ''}${link}`,
      naam: p.naam, aantal: it.aantal, cols: cols + (mont ? ` | ${mont}` : ''), sub, montage: lp.montage, print: lp.print,
      productie: p.productieprijs > 0 ? Math.round(p.productieprijs * it.aantal * 100) / 100 : null,
    };
  });
  return { lines, total };
}

/**
 * Verstuurt de bestelling. `klant` = { naam, gsm, email, overhandiging, opmerking, suggesties } (al gecontroleerd).
 * Gooit een fout als de mail niet vertrokken is; de klantenlijst is "best effort".
 * @returns {{nr, total, lines}}
 */
export async function sendOrder(items, klant) {
  const nr = orderNumber();
  const { lines, total } = orderSummary(items);
  const message = [
    `Nieuwe bestelling ${nr}`,
    '',
    `Voornaam: ${klant.naam}`,
    `Gsm: ${klant.gsm}`,
    `E-mail: ${klant.email || '-'}`,
    `Overhandiging: ${klant.overhandiging || '(nog af te spreken)'}`,
    `Opmerking: ${klant.opmerking || '-'}`,
    '',
    ...lines.map((l) => l.text),
    '',
    `TOTAAL: ${euro(total)}${lines.some((l) => l.sub == null) ? ' + prijs op aanvraag (zelf nog doorgeven)' : ''} (te betalen bij overhandiging: cash of Payconiq)`,
    '',
    '--- Tips en ideeën voor de site ---',
    klant.suggesties || '-',
  ].join('\n');
  const res = await fetch('https://api.web3forms.com/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      access_key: CONFIG.web3formsKey,
      subject: `🛒 Nieuwe bestelling ${nr} – ${total ? euro(total) : 'prijs op aanvraag'} – ${klant.naam}`,
      from_name: S.inst.shopNaam || '3D-shop',
      name: klant.naam,
      phone: klant.gsm,
      message,
      botcheck: false,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || 'Versturen mislukt');

  // Ook in de privé klantenlijst (Google Sheet). Mislukt dat, dan staat alles nog in de mail.
  // Foto's in de gekozen kleuren mee: de Sheet-app mailt ze naar Floris (en, met e-mailadres, naar de klant).
  const fotos = await orderPhotos(items).catch(() => []);
  naarKlantenlijst({
    bron: 'website', bestelnr: nr, naam: klant.naam, telefoon: klant.gsm, email: klant.email,
    bevestiging: { ...confirmationData(lines, total, fotos), tips: klant.suggesties || '' },
    opmerking: [klant.overhandiging && `Overhandiging: ${klant.overhandiging}`, klant.opmerking].filter(Boolean).join(' | '),
    verkocht: false,
    regels: lines.map((l) => ({ product: l.naam, kleuren: l.cols, aantal: l.aantal, verkoopprijs: l.print, montage: l.montage, productieprijs: l.productie })),
  }).catch((e) => console.warn('Klantenlijst niet bereikt', e));

  return { nr, total, lines };
}

/**
 * Gegevens voor de bevestigingsmail aan de klant (verstuurd door het Google Apps Script, zie docs/google-sheet/Code.gs).
 * Alle tekst is hier al opgemaakt; het script zet ze ge-escaped in de mail.
 */
export function confirmationData(lines, total, fotos = []) {
  const opAanvraag = lines.some((l) => l.sub == null);
  return {
    shop: S.inst.shopNaam || "Floris' 3D-shop",
    verkoper: S.inst.verkoper || 'Floris',
    levertijd: dagen(),
    totaal: opAanvraag ? (total ? `${euro(total)} + prijs op aanvraag` : 'prijs op aanvraag') : euro(total),
    regels: lines.map((l, i) => ({
      naam: l.naam, aantal: l.aantal, prijs: l.prijsTxt, montage: l.montageTxt || '', link: l.bambu || '', print: l.printInfo,
      kleuren: l.kleuren, zoalsFoto: !l.kleuren.length, foto: fotos[i] || '',
    })),
  };
}

const FOTO_BREED = 480;   // px: scherp genoeg in een mail, klein genoeg om te versturen
const MAX_FOTOS = 8;

/**
 * Per mandje-regel een JPEG (base64, zonder "data:"-voorvoegsel) van de print in de gekozen kleuren,
 * op een witte achtergrond. Lukt een foto niet, dan staat er een lege tekst: de mail werkt dan zonder.
 */
export async function orderPhotos(items) {
  const out = [];
  for (const [i, it] of items.entries()) {
    if (i >= MAX_FOTOS) { out.push(''); continue; }
    out.push(await orderPhoto(it).catch(() => ''));
  }
  return out;
}

async function orderPhoto(it) {
  const p = productById(it.productId);
  if (!p) return '';
  let src;
  try {
    const rc = await getRecolorer(p);
    src = document.createElement('canvas');
    src.width = rc.w; src.height = rc.h;
    src.getContext('2d').putImageData(rc.render(choicesFor(p, it.kleuren, S.byColor), 0), 0, 0);
  } catch {
    src = await loadImage(p.foto); // geen zonemasker: dan de gewone foto
  }
  const w = Math.min(FOTO_BREED, src.width);
  const h = Math.round(src.height * (w / src.width));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); // doorzichtige delen worden wit in JPEG
  x.drawImage(src, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.82).split(',')[1] || '';
}
