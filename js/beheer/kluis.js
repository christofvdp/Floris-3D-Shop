// De GitHub-sleutel versleuteld bewaren op dit toestel (localStorage), met een code die Floris zelf kiest.
// PBKDF2 (250 000 rondes) maakt van de code een AES-GCM-sleutel; zonder code is de opgeslagen sleutel onleesbaar.
const VAULT_KEY = 'f3d-beheer-sleutel';

const enc = new TextEncoder();
const b64 = (buf) => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(code, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Staat er op dit toestel al een (versleutelde) sleutel? */
export const hasVault = () => !!localStorage.getItem(VAULT_KEY);
/** Opgeslagen sleutel wissen. */
export const forgetVault = () => localStorage.removeItem(VAULT_KEY);

/** Sleutel versleutelen met `code` en bewaren. */
export async function lockToken(tok, code) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(code, salt);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(tok));
  localStorage.setItem(VAULT_KEY, JSON.stringify({ salt: b64(salt), iv: b64(iv), data: b64(data) }));
}

/** Sleutel ontsleutelen. Gooit een fout bij een foute code (of een beschadigde kluis). */
export async function unlockToken(code) {
  const v = JSON.parse(localStorage.getItem(VAULT_KEY));
  const key = await deriveKey(code, unb64(v.salt));
  const out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(v.iv) }, key, unb64(v.data));
  return new TextDecoder().decode(out);
}
