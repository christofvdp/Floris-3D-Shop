// Tabblad 🎨 Kleuren: kleurbibliotheek met voorraad (data/kleuren.json).
// Een kleur: { id, naam, hex, type: 'mat'|'silk'|'glitter'|'glow', voorraad: bool }. De id verandert nooit,
// want prints (fotokleur) en mandjes verwijzen ernaar.
import { esc, normalizeHex } from '../../lib/util.js';
import { toast } from '../../shop/ui.js';
import { isLight } from '../../lib/recolor.js';
import { st, $ } from '../state.js';
import { markDirty, drawDash, uniqueId } from '../dashboard.js';

export const TYPES = { mat: 'Mat', silk: 'Silk (glans)', glitter: 'Glitter', glow: 'Glow-in-the-dark' };

/** Op welke prints staat deze kleur op de foto? (zo'n kleur mag niet gewist worden) */
export function usedBy(colorId) {
  return st.data.producten.flatMap((p) => p.zones.filter((z) => z.fotokleur === colorId).map((z) => `${p.naam} (${z.naam})`));
}

/** HTML van het tabblad. */
export function html() {
  const n = st.data.kleuren.filter((k) => k.voorraad).length;
  return `
  <p class="muted">${n} van ${st.data.kleuren.length} kleuren op voorraad. Zet een kleur op <b>op</b>, dan kunnen kopers hem niet meer kiezen.</p>
  <ul class="adm-colors">
    ${st.data.kleuren.map((k, i) => `
    <li class="adm-color ${k.voorraad ? '' : 'is-out'}" data-i="${i}">
      <span class="sw t-${esc(k.type)} ${isLight(k.hex) ? 'light' : ''}" style="--c:${esc(k.hex)}" aria-hidden="true"></span>
      <input type="text" data-f="naam" value="${esc(k.naam)}" aria-label="Naam" maxlength="30">
      <span class="hexpick">
        <input type="color" data-f="hex" value="${esc(normalizeHex(k.hex) || '#000000')}" aria-label="Kleur kiezen">
        <input type="text" data-f="hexcode" class="hexcode" value="${esc(k.hex)}" aria-label="Hexcode van ${esc(k.naam)}" maxlength="7" spellcheck="false" autocomplete="off">
      </span>
      <select data-f="type" aria-label="Soort">${Object.entries(TYPES).map(([v, l]) => `<option value="${v}" ${k.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label class="switch"><input type="checkbox" data-f="voorraad" ${k.voorraad ? 'checked' : ''}><span class="slider" aria-hidden="true"></span><span class="switch-l">${k.voorraad ? 'Op voorraad' : 'Op'}</span></label>
      <button class="iconbtn" data-act="del-color" type="button" aria-label="Verwijder ${esc(k.naam)}" title="Verwijderen">🗑️</button>
    </li>`).join('')}
  </ul>
  <form class="panel adm-add" data-form="add-color">
    <h3>Nieuwe kleur</h3>
    <p class="muted small">Kies de kleur met het vakje, of typ of plak de hexcode, bv. <code>#E4BD68</code>.</p>
    <div class="adm-add-row">
      <input type="text" name="naam" placeholder="Naam, bv. Mintgroen" required maxlength="30">
      <span class="hexpick">
        <input type="color" name="hex" value="#4ADE80" aria-label="Kleur kiezen">
        <input type="text" name="hexcode" class="hexcode" value="#4ADE80" placeholder="#4ADE80" aria-label="Hexcode" maxlength="7" spellcheck="false" autocomplete="off">
      </span>
      <select name="type" aria-label="Soort">${Object.entries(TYPES).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
      <button class="btn small" type="submit">+ Toevoegen</button>
    </div>
  </form>`;
}

/* ----- Gebeurtenissen (doorgegeven door dashboard.js) ----- */

/** Kleurvakje en hexcode-veld naast elkaar gelijk houden. Geeft de geldige hexcode terug (of null). */
function syncHex(el) {
  const box = el.closest('.hexpick'); if (!box) return null;
  const picker = $('input[type=color]', box), code = $('.hexcode', box);
  if (el === picker) { code.value = picker.value.toUpperCase(); code.removeAttribute('aria-invalid'); return code.value; }
  const hex = normalizeHex(code.value);
  if (hex) { picker.value = hex; code.removeAttribute('aria-invalid'); } else code.setAttribute('aria-invalid', 'true');
  return hex;
}

/** Typen in naam, kleurvakje of hexcode (bestaande kleur of formulier "Nieuwe kleur"). */
export function onInput(el) {
  const hex = el.closest('.hexpick') ? syncHex(el) : null;
  const row = el.closest('.adm-color');
  if (!row) return;
  const k = st.data.kleuren[row.dataset.i];
  if (el.dataset.f === 'naam') k.naam = el.value;
  else if (el.dataset.f === 'hex' || el.dataset.f === 'hexcode') {
    if (!hex) return;
    k.hex = hex;
    const sw = $('.sw', row); sw.style.setProperty('--c', k.hex); sw.classList.toggle('light', isLight(k.hex));
  } else return;
  markDirty('kleuren');
}

/** Hexcode-veld verlaten: netjes schrijven (#fa0 → #FFAA00). Een foute code blijft rood staan (en wordt niet bewaard). */
function tidyHex(el) {
  const hex = normalizeHex(el.value);
  if (hex) el.value = hex;
}

/** Soort of voorraad van een kleur gewijzigd. */
export function onChange(el) {
  if (el.classList.contains('hexcode')) { tidyHex(el); return; }
  const row = el.closest('.adm-color');
  if (!row || (el.dataset.f !== 'type' && el.dataset.f !== 'voorraad')) return;
  const k = st.data.kleuren[row.dataset.i];
  if (el.dataset.f === 'type') k.type = el.value;
  else k.voorraad = el.checked;
  markDirty('kleuren'); drawDash();
}

/** Formulier "Nieuwe kleur". */
export const forms = {
  'add-color'(form) {
    const f = Object.fromEntries(new FormData(form));
    const naam = f.naam.trim(); if (!naam) return;
    const hex = normalizeHex(f.hexcode);
    if (!hex) { toast('Die hexcode klopt niet. Typ 6 tekens 0-9 en A-F, bv. #E4BD68.'); $('.hexcode', form).focus(); return; }
    const twin = st.data.kleuren.find((k) => normalizeHex(k.hex) === hex);
    st.data.kleuren.push({ id: uniqueId(naam, st.data.kleuren.map((k) => k.id)), naam, hex, type: f.type, voorraad: true });
    markDirty('kleuren'); drawDash();
    toast(`Kleur "${esc(naam)}" (${hex}) toegevoegd${twin ? `. Let op: "${esc(twin.naam)}" heeft dezelfde hexcode` : ''}`);
  },
};

/** Knoppen met data-act; `i` = rij-index. */
export const acts = {
  'del-color'(e, i) {
    const k = st.data.kleuren[i];
    const used = usedBy(k.id);
    if (used.length) { alert(`"${k.naam}" staat op een productfoto: ${used.join(', ')}.\nZet de kleur liever op "op", of kies bij die print eerst een andere fotokleur.`); return; }
    if (confirm(`Kleur "${k.naam}" verwijderen?`)) { st.data.kleuren.splice(i, 1); markDirty('kleuren'); drawDash(); }
  },
};
