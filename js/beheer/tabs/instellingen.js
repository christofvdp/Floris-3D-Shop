// Tabblad ⚙️ Instellingen: teksten van de shop, rekensleutel voor de productieprijs, sleutel wissen.
// Alles komt in data/instellingen.json.
import { esc } from '../../lib/util.js';
import { berekenPrijs, rekensleutel } from '../../lib/prijs.js';
import { st } from '../state.js';
import { forgetVault } from '../kluis.js';
import { markDirty } from '../dashboard.js';
import { draw } from '../index.js';

/** HTML van het tabblad. */
export function html() {
  const i = st.data.inst;
  const f = (k, label, hint = '', type = 'text', extra = '') => `<div class="field"><label for="s-${k}">${label} ${hint ? `<span class="hint">${hint}</span>` : ''}</label>
    <input id="s-${k}" type="${type}" data-s="${k}" value="${esc(i[k] ?? '')}" ${extra}></div>`;
  return `
  <div class="panel adm-settings">
    ${f('shopNaam', 'Naam van de shop')}
    ${f('welkomTitel', 'Welkomsttitel', 'je naam erin wordt automatisch blauw')}
    <div class="field"><label for="s-welkomTekst">Welkomsttekst</label><textarea id="s-welkomTekst" data-s="welkomTekst">${esc(i.welkomTekst)}</textarea></div>
    ${f('levertijdDagen', 'Levertijd', 'aantal dagen', 'number', 'min="1" max="60"')}
    ${f('verkoper', 'Naam verkoper', 'staat onderaan bij de kleine lettertjes')}
    ${f('contactEmail', 'Contact-e-mail', 'verplicht volgens de wet: komt onderaan de site', 'email')}
  </div>
  <div class="panel adm-settings" style="margin-top:20px">
    <h3>🧮 Rekensleutel</h3>
    <p class="muted small">Hiermee rekent het beheer de productieprijs van elke print uit (gram, printuren en platen staan bij de print zelf). Pas je hier iets aan, dan worden alle productieprijzen meteen herberekend. Verkoopprijzen veranderen niet vanzelf.</p>
    ${rkField('filamentPerKg', 'Filamentprijs (€ per kg)', '0.01')}
    ${rkField('filamentToeslag', 'Extra filament (%)', '1', 'voor filamentwissels en mislukte prints')}
    ${rkField('kostPerUur', 'Kost per printuur (€)', '0.01', 'stroom en slijtage van de printer')}
    ${rkField('extraPlaat', 'Per extra plaat (€)', '0.01', 'de eerste plaat is gratis')}
    ${rkField('montage', 'Montage door Floris (€ per stuk)', '0.01', 'de koper kiest dit zelf bij het bestellen')}
    ${rkField('marge', 'Winstmarge voor de voorgestelde prijs (%)', '1', 'bovenop de productieprijs')}
  </div>
  <div class="panel" style="margin-top:20px">
    <h3>Beveiliging</h3>
    <p class="muted">De GitHub-sleutel staat versleuteld op dit toestel. Nieuwe sleutel of code? Wis hem hier en stel opnieuw in.</p>
    <button class="btn small alt" data-act="forget" type="button">Sleutel op dit toestel wissen</button>
  </div>`;
}

/** Eén invulveld van de rekensleutel. */
function rkField(k, label, step, hint = '') {
  const v = rekensleutel(st.data.inst)[k];
  return `<div class="field"><label for="rk-${k}">${label} ${hint ? `<span class="hint">${hint}</span>` : ''}</label>
    <input id="rk-${k}" type="number" min="0" step="${step}" inputmode="decimal" data-rk="${k}" value="${v}"></div>`;
}

/** Alle productieprijzen herberekenen na een wijziging in de rekensleutel. */
function recalcAll() {
  let changed = false;
  for (const p of st.data.producten) {
    const r = berekenPrijs(p, st.data.inst);
    if (r && r.productie !== p.productieprijs) { p.productieprijs = r.productie; changed = true; }
  }
  if (changed) markDirty('producten');
}

/* ----- Gebeurtenissen (doorgegeven door dashboard.js) ----- */

export function onInput(el) {
  const i = st.data.inst;
  if (el.dataset.s) {
    i[el.dataset.s] = el.type === 'number' ? Math.max(1, Number(el.value) || 1) : el.value;
    markDirty('inst');
  }
  if (el.dataset.rk) {
    const n = Number(String(el.value).replace(',', '.'));
    if (el.value.trim() === '' || !(n >= 0)) return;
    i.rekensleutel = { ...rekensleutel(i), [el.dataset.rk]: n };
    markDirty('inst'); recalcAll();
  }
}

export const acts = {
  forget() {
    if (confirm('Sleutel op dit toestel wissen?')) { forgetVault(); st.token = null; draw(); }
  },
};
