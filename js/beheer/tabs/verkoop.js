// Tabblad 🧾 Verkoop: een verkoop buiten de website manueel in de privé klantenlijst (Google Sheet) zetten.
import { esc, euro, todayISO } from '../../lib/util.js';
import { montagePrijs } from '../../lib/prijs.js';
import { naarKlantenlijst, klantenlijstActief } from '../../lib/klantenlijst.js';
import { toast } from '../../shop/ui.js';
import { st, $ } from '../state.js';

/** HTML van het tabblad (of uitleg als de klantenlijst nog niet gekoppeld is). */
export function html() {
  if (!klantenlijstActief()) return `<div class="panel"><h3>Klantenlijst nog niet gekoppeld</h3>
    <p>Bestellingen via de site en verkopen die je hier toevoegt komen in een <b>privé Google Sheet</b>, niet op de openbare site.
    Die koppeling is nog niet ingesteld: volg de handleiding <code>docs/google-sheet/HANDLEIDING.md</code> in de repository en vul daarna <code>klantenlijstUrl</code> in <code>js/config.js</code> in.</p></div>`;
  const today = todayISO();
  return `
  <p class="muted">Verkocht buiten de website (op een feest, mondeling…)? Vul het hier in. Het komt in je privé Google Sheet, samen met de bestellingen van de site. Daar vink je ook aan wat effectief verkocht is.</p>
  <form class="panel adm-settings" data-form="sale" autocomplete="off">
    <div class="ed-row2" style="grid-template-columns:1fr 1fr">
      <div class="field"><label for="v-datum">Datum</label><input id="v-datum" name="datum" type="date" value="${today}" required></div>
      <div class="field"><label for="v-naam">Naam klant</label><input id="v-naam" name="naam" required maxlength="80"></div>
      <div class="field"><label for="v-tel">Telefoon <span class="hint">niet verplicht</span></label><input id="v-tel" name="telefoon" type="tel" maxlength="20"></div>
      <div class="field"><label for="v-mail">E-mail <span class="hint">niet verplicht</span></label><input id="v-mail" name="email" type="email" maxlength="120"></div>
    </div>
    <div class="field"><label for="v-prod">Print</label><select id="v-prod" name="product" data-sale="product">
      ${st.data.producten.map((p) => `<option value="${esc(p.id)}">${esc(p.naam)}</option>`).join('')}<option value="">Iets anders…</option></select></div>
    <div class="field" data-sale-other hidden><label for="v-anders">Wat?</label><input id="v-anders" name="anders" maxlength="80"></div>
    <div class="ed-row3">
      <label class="small">Aantal<input name="aantal" type="number" min="1" max="99" step="1" value="1" required></label>
      <label class="small">Verkoopprijs per stuk (€)<input name="prijs" type="number" min="0" step="0.01" data-sale="prijs"></label>
      <label class="small">Productieprijs per stuk (€)<input name="productie" type="number" min="0" step="0.01" data-sale="productie"></label>
    </div>
    <label class="check" data-sale-montage><input type="checkbox" name="montage"> Floris monteert (+${euro(montagePrijs(st.data.inst))} per stuk)</label>
    <div class="field"><label for="v-kleur">Kleuren <span class="hint">niet verplicht</span></label><input id="v-kleur" name="kleuren" maxlength="200"></div>
    <div class="field"><label for="v-opm">Opmerking <span class="hint">niet verplicht</span></label><input id="v-opm" name="opmerking" maxlength="300"></div>
    <label class="check"><input type="checkbox" name="verkocht" checked> Effectief verkocht</label>
    <button class="btn big wide" type="submit">Toevoegen aan klantenlijst</button>
  </form>`;
}

/** Prijs, productieprijs en montage invullen volgens de gekozen print. */
export function fillSale() {
  const f = $('[data-form="sale"]'); if (!f) return;
  const p = st.data.producten.find((x) => x.id === f.product.value);
  $('[data-sale-other]').hidden = !!p;
  $('[data-sale-montage]').hidden = !!p && !p.montage;
  if (!p?.montage && p) f.montage.checked = false;
  f.prijs.value = p?.prijs > 0 ? p.prijs : '';
  f.productie.value = p?.productieprijs > 0 ? p.productieprijs : '';
}

async function submitSale(form) {
  const f = Object.fromEntries(new FormData(form));
  const p = st.data.producten.find((x) => x.id === f.product);
  const naamProd = p ? p.naam : (f.anders || '').trim();
  if (!f.naam.trim() || !naamProd) { toast('Vul minstens de naam van de klant en de print in.'); return; }
  const n = Math.max(1, Math.round(Number(f.aantal) || 1));
  const num = (v) => (String(v).trim() === '' ? null : Math.round(Number(v) * n * 100) / 100);
  const btn = $('button[type=submit]', form);
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Versturen…';
  try {
    await naarKlantenlijst({
      bron: 'manueel', bestelnr: '', datum: f.datum, naam: f.naam.trim(), telefoon: (f.telefoon || '').trim(), email: (f.email || '').trim(),
      opmerking: (f.opmerking || '').trim(), verkocht: !!f.verkocht,
      regels: [{ product: naamProd, kleuren: (f.kleuren || '').trim(), aantal: n, verkoopprijs: num(f.prijs), montage: f.montage ? Math.round(montagePrijs(st.data.inst) * n * 100) / 100 : 0, productieprijs: num(f.productie) }],
    });
    toast('✅ Verstuurd naar je klantenlijst. Kijk even in je Google Sheet.', 5000);
    form.reset(); form.datum.value = todayISO(); fillSale();
  } catch (e) {
    toast('Versturen mislukt (geen internet?). Probeer opnieuw.');
  }
  btn.disabled = false; btn.textContent = 'Toevoegen aan klantenlijst';
}

export const afterDraw = fillSale;

/** Andere print gekozen in de keuzelijst. */
export function onChange(el) {
  if (el.dataset.sale === 'product') fillSale();
}

export const forms = { sale: submitSale };
