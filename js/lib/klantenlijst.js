// Stuurt een verkoop naar de privé Google Sheet (klantenlijst) via een Google Apps Script-web-app.
// De klantgegevens komen zo NIET in de openbare GitHub-repository terecht.
// Instellen: zie docs/google-sheet/HANDLEIDING.md en vul klantenlijstUrl in js/config.js in.
import { CONFIG } from '../config.js';

export const klantenlijstActief = () => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(CONFIG.klantenlijstUrl || '');

/**
 * payload: { bron, bestelnr, datum?, naam, telefoon, email, opmerking, verkocht,
 *            regels: [{ product, kleuren, aantal, verkoopprijs, montage, productieprijs }] }
 * Bedragen per regel zijn totalen (al vermenigvuldigd met het aantal). verkoopprijs null = op aanvraag.
 */
export async function naarKlantenlijst(payload) {
  if (!klantenlijstActief()) return false;
  // "no-cors" + text/plain: zo kan een statische site naar Apps Script posten zonder extra serverwerk.
  // Het antwoord kunnen we dan niet lezen; controleer de Sheet bij twijfel.
  await fetch(CONFIG.klantenlijstUrl, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, versie: 1 }),
  });
  return true;
}
