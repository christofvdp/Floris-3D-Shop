// Tabblad 🧩 Prints: lijst van prints (volgorde = volgorde in de shop), zichtbaar/verborgen,
// bewerken en wissen, plus de inbox met foto's van de iPhone-opdracht.
import { esc, euro, pct } from '../../lib/util.js';
import { winst } from '../../lib/prijs.js';
import { st, $$ } from '../state.js';
import { markDirty, drawDash, refreshSaveBar, dropFile, urlFor } from '../dashboard.js';
import { openEditor } from '../editor.js';

/** Blok "Nieuwe foto's" bovenaan (enkel als er foto's in de inbox staan). */
function inboxHTML() {
  const list = st.data.inbox.filter((path) => !st.data.deletes.has(path));
  if (!list.length) return '';
  return `<div class="panel inbox">
    <h3>📥 Nieuwe foto's (${list.length})</h3>
    <p class="muted small">Gemaakt met de Opdracht op je gsm. Maak er een print van (die staat eerst verborgen), of wis de foto.</p>
    <ul class="inbox-list">${list.map((path) => `<li data-path="${esc(path)}">
      <img data-thumb="${esc(path)}" alt="" width="120" height="120">
      <span class="muted small">${esc(inboxDate(path))}</span>
      <button class="btn small" data-act="inbox-use" type="button">Maak er een print van</button>
      <button class="linkbtn" data-act="inbox-del" type="button">Wissen</button>
    </li>`).join('')}</ul>
  </div>`;
}

/** Datum uit de bestandsnaam van de iPhone-opdracht, bv. 20261213-1405.jpg → 13/12/2026 14:05. */
function inboxDate(path) {
  const m = path.match(/(\d{4})(\d{2})(\d{2})[-_ ]?(\d{2})(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : path.split('/').pop();
}

/** HTML van het tabblad. */
export function html() {
  return `${inboxHTML()}
  <p class="muted">De volgorde hier is ook de volgorde in de shop.</p>
  <ul class="adm-prods">
    ${st.data.producten.map((p, i) => `
    <li class="adm-prod ${p.zichtbaar === false ? 'is-out' : ''}" data-i="${i}">
      <img data-thumb="${esc(p.foto)}" alt="" width="80" height="80">
      <div class="adm-prod-info"><b>${esc(p.naam)}</b><span class="muted">${p.prijs > 0 ? euro(p.prijs) : 'prijs op aanvraag'}${winst(p) ? ` · winst ${euro(winst(p).winst)} (${pct(winst(p).opProductie)})` : ''} · ${p.kleurkeuze === false ? 'kleur vast' : p.zones.length + ' zones'}${p.montage ? ' · 🔧 montage' : ''}${p.gram > 0 || p.printuren > 0 ? '' : ' · <span class="warn-inline">printgegevens ontbreken</span>'}</span></div>
      <label class="switch"><input type="checkbox" data-f="zichtbaar" ${p.zichtbaar !== false ? 'checked' : ''}><span class="slider" aria-hidden="true"></span><span class="switch-l">${p.zichtbaar !== false ? 'Zichtbaar' : 'Verborgen'}</span></label>
      <div class="adm-prod-btns">
        <button class="iconbtn" data-act="up" type="button" aria-label="Naar boven" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="iconbtn" data-act="down" type="button" aria-label="Naar beneden" ${i === st.data.producten.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="btn small" data-act="edit" type="button">Bewerken</button>
        <button class="iconbtn" data-act="del-prod" type="button" aria-label="Verwijder ${esc(p.naam)}">🗑️</button>
      </div>
    </li>`).join('')}
  </ul>
  <button class="btn big" data-act="new-prod" type="button">+ Nieuwe print</button>`;
}

/** Fotootjes in de lijst laden (na het tekenen). */
export async function afterDraw() {
  for (const img of $$('img[data-thumb]')) {
    try { img.src = await urlFor(img.dataset.thumb); } catch { /* geen thumbnail */ }
  }
}

/* ----- Gebeurtenissen (doorgegeven door dashboard.js) ----- */

/** Schuifje zichtbaar/verborgen. */
export function onChange(el) {
  const prow = el.closest('.adm-prod');
  if (!prow || el.dataset.f !== 'zichtbaar') return;
  st.data.producten[prow.dataset.i].zichtbaar = el.checked;
  markDirty('producten'); drawDash();
}

/** Knoppen met data-act; `i` = rij-index. */
export const acts = {
  up: (e, i) => move(i, i - 1),
  down: (e, i) => move(i, i + 1),
  'del-prod'(e, i) {
    const p = st.data.producten[i];
    if (!confirm(`"${p.naam}" definitief verwijderen? (Verbergen kan ook.)`)) return;
    dropFile(p.foto); dropFile(p.masker); (p.fotos || []).forEach(dropFile);
    st.data.producten.splice(i, 1); markDirty('producten'); drawDash();
  },
  'inbox-del'(e) {
    const path = e.target.closest('[data-path]').dataset.path;
    if (!confirm('Deze foto wissen?')) return;
    st.data.deletes.add(path); refreshSaveBar(); drawDash();
  },
  'inbox-use': (e) => openEditor(null, e.target.closest('[data-path]').dataset.path),
  edit: (e, i) => openEditor(st.data.producten[i]),
  'new-prod': () => openEditor(null),
};

function move(i, j) {
  const list = st.data.producten;
  [list[i], list[j]] = [list[j], list[i]];
  markDirty('producten'); drawDash();
}
