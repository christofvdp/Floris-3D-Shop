// Editor voor één print (beheer → Prints → Bewerken / + Nieuwe print / Maak er een print van).
// Links de foto met kleurzones (zie zones-editor.js), rechts de gegevens: naam, printgegevens en prijs,
// afmetingen, links, extra foto's en de lijst met zones. "Klaar" zet alles in de werkkopie (st.data);
// pas "Opslaan & online zetten" stuurt het naar GitHub.
//
// st.edit = {
//   d: kopie van de print (wordt pas bij "Klaar" in st.data.producten gezet), orig: de originele print (of null),
//   isNew, inboxPath: foto uit de inbox waarvan deze print gemaakt wordt,
//   media: [{ path } | { video, ext, dataURL }]  extra foto's en filmpjes,
//   w, h, photo: ImageData, photoURL: nieuwe foto als dataURL, labels: Uint8Array met zonenummer per pixel,
//   photoChanged, maskChanged: moet de foto / het masker opnieuw geüpload worden?,
//   view: 'zones' | 'preview' | 'photo', brush: zone van het penseel (0 = gom), size: penseelgrootte,
//   undo: [labels], bgTol, mergeTol: schuifjes voor de herkenning, preview: testkleuren per zone }
import { esc, euro, pct, clone } from '../lib/util.js';
import { loadImage, imageData, decodeLabels, encodeLabels, MAX_ZONES } from '../lib/recolor.js';
import { read3mf } from '../lib/bambu.js';
import { berekenPrijs, rekensleutel, montagePrijs, winst } from '../lib/prijs.js';
import { toast } from '../shop/ui.js';
import { st, $ } from './state.js';
import { readRaw } from './github.js';
import { drawDash, saveBar, urlFor, dropFile, uniqueId } from './dashboard.js';
import { zoneColor, zoneCounts, paintCanvas, bindPainting, randomPreview, snapshot, renumber, newPhoto, runDetection } from './zones-editor.js';
import { MAX_VIDEO_MB, addMedia, loadMediaThumbs } from './media.js';
import { isVideo } from '../lib/util.js';


/** Editor openen voor print `p` (null = nieuwe print), eventueel met een foto uit de inbox. */
export async function openEditor(p, inboxPath = null) {
  st.edit = {
    inboxPath,
    isNew: !p,
    orig: p,
    d: p ? clone(p) : { id: '', naam: '', beschrijving: '', formaat: '', afmetingen: {}, prijs: null, productieprijs: null, gram: null, printuren: null, platen: 1, montage: false, zichtbaar: true, kleurkeuze: true, link: '', licentie: '', opmerking: '', foto: '', masker: '', fotos: [], zones: [] },
    media: (p?.fotos || []).map((path) => ({ path, video: isVideo(path) })),
    w: 0, h: 0, photo: null, photoURL: null, labels: null, photoChanged: false, maskChanged: false,
    view: 'zones', brush: 1, size: 18, undo: [], bgTol: 12, mergeTol: 12, preview: null,
  };
  if (!st.edit.d.afmetingen) st.edit.d.afmetingen = {};
  drawEditor();
  if (p) {
    try {
      const [ph, mk] = await Promise.all([urlFor(p.foto).then(loadImage), urlFor(p.masker).then(loadImage)]);
      st.edit.w = ph.naturalWidth; st.edit.h = ph.naturalHeight;
      st.edit.photo = imageData(ph, st.edit.w, st.edit.h);
      st.edit.labels = decodeLabels(mk, st.edit.w, st.edit.h);
      st.edit.brush = st.edit.d.zones[0]?.id ?? 0;
      drawEditor();
    } catch (e) { toast('Foto kon niet geladen worden: ' + esc(e.message)); }
  } else if (inboxPath) {
    st.edit.d.zichtbaar = false;
    drawEditor();
    try { await newPhoto(await (await readRaw(inboxPath)).blob()); }
    catch (e) { toast('Foto kon niet geladen worden: ' + esc(e.message)); }
  }
}

/** Regel "💰 Winst: …" onder de prijzen. */
function profitHTML(d) {
  const r = winst(d);
  if (!r) return `💰 Winst: vul een verkoopprijs én een productieprijs in.`;
  return `💰 Winst: ${euro(r.winst)} · ${pct(r.opProductie)} op de productieprijs`;
}
function updateProfit() {
  const el = $('[data-profit]');
  if (!el) return;
  el.innerHTML = profitHTML(st.edit.d);
  el.classList.toggle('neg', (winst(st.edit.d)?.winst ?? 0) < 0);
}

/** Berekening van de productieprijs volgens de rekensleutel, met knop om het voorstel over te nemen. */
function calcHTML(d) {
  const r = berekenPrijs(d, st.data.inst);
  if (!r) return `Vul gram en/of printuren in (of lees een .3mf-bestand in), dan rekent het beheer de productieprijs uit.`;
  const k = rekensleutel(st.data.inst);
  return `<div class="calc-lines">
      <span>Filament: ${r.gramMetMarge} g (incl. ${k.filamentToeslag}%) × ${euro(k.filamentPerKg)}/kg</span><b>${euro(r.filament)}</b>
      <span>Printtijd: ${(d.printuren || 0).toLocaleString('nl-BE')} u × ${euro(k.kostPerUur)}</span><b>${euro(r.printtijd)}</b>
      <span>Extra platen: ${r.platen - 1} × ${euro(k.extraPlaat)}</span><b>${euro(r.extraPlaten)}</b>
      <span><b>Productieprijs</b></span><b>${euro(r.productie)}</b>
      <span>Voorgestelde verkoopprijs (+${k.marge}%)</span><b>${euro(r.voorstel)}</b>
    </div>
    <button class="btn small mint" data-ed="use-voorstel" type="button">Voorstel als verkoopprijs gebruiken</button>`;
}
/** Specs gewijzigd: productieprijs herberekenen en tonen. */
function updateCalc() {
  const r = berekenPrijs(st.edit.d, st.data.inst);
  if (r) { st.edit.d.productieprijs = r.productie; const el = $('#e-prod'); if (el) el.value = r.productie; }
  const box = $('[data-calc]'); if (box) box.innerHTML = calcHTML(st.edit.d);
  updateProfit();
}

/** De hele editor (opnieuw) tekenen. */
export function drawEditor() {
  const d = st.edit.d;
  const has = !!st.edit.photo;
  const counts = has ? zoneCounts() : [];
  const total = has ? st.edit.labels.length : 1;
  const colorOpts = (sel) => st.data.kleuren.map((k) => `<option value="${esc(k.id)}" ${k.id === sel ? 'selected' : ''}>${esc(k.naam)}${k.voorraad ? '' : ' (op)'}</option>`).join('');
  st.root.innerHTML = `
  <div class="wrap adm">
    <button class="back linkbtn" data-ed="cancel" type="button">← Terug naar prints</button>
    <h1>${st.edit.isNew ? 'Nieuwe print' : 'Print bewerken'}</h1>
    <div class="ed-grid">
      <div class="ed-left">
        <div class="ed-stage ${has ? '' : 'empty'}">
          ${has ? `<canvas id="ed-canvas" width="${st.edit.w}" height="${st.edit.h}"></canvas>`
            : `<label class="ed-upload"><span class="big-emoji">📷</span><b>Kies een foto van je print</b><span class="muted">Tip: effen witte of grijze achtergrond, goed licht, elk onderdeel duidelijk een andere kleur.</span><input type="file" accept="image/*" data-ed="file" hidden></label>`}
        </div>
        ${has ? `
        <div class="seg" role="radiogroup" aria-label="Weergave">
          ${[['zones', 'Zones'], ['preview', 'Test-kleuren'], ['photo', 'Originele foto']].map(([v, l]) => `<button type="button" role="radio" aria-checked="${st.edit.view === v}" data-view="${v}">${l}</button>`).join('')}
        </div>
        <div class="panel ed-tools">
          <h3>🖌️ Penseel</h3>
          <p class="muted small">Klopt een zone niet helemaal? Kies een zone en schilder over de foto.</p>
          <div class="ed-brushes">
            ${d.zones.map((z) => `<button type="button" class="brush ${st.edit.brush === z.id ? 'on' : ''}" data-brush="${z.id}" style="--zc:${zoneColor(z.id)}">${esc(z.naam || 'Zone ' + z.id)}</button>`).join('')}
            <button type="button" class="brush gum ${st.edit.brush === 0 ? 'on' : ''}" data-brush="0">Gom (niet inkleurbaar)</button>
          </div>
          <label class="range">Penseelgrootte <input type="range" min="3" max="60" value="${st.edit.size}" data-ed="size"></label>
          <button class="btn small alt" data-ed="undo" type="button" ${st.edit.undo.length ? '' : 'disabled'}>↶ Ongedaan maken</button>
        </div>
        <div class="panel ed-tools">
          <h3>🔍 Automatisch herkennen</h3>
          <label class="range">Achtergrond wegfilteren <span class="hint">hoger = meer wordt achtergrond</span><input type="range" min="4" max="40" value="${st.edit.bgTol}" data-ed="bgtol"></label>
          <label class="range">Kleuren samen- of apart houden <span class="hint">links = meer zones, rechts = minder</span><input type="range" min="3" max="30" value="${st.edit.mergeTol}" data-ed="mergetol"></label>
          <div class="ed-row">
            <button class="btn small blue" data-ed="detect" type="button">Zones opnieuw herkennen</button>
            <label class="btn small alt">📷 Andere foto<input type="file" accept="image/*" data-ed="file" hidden></label>
          </div>
        </div>` : ''}
      </div>
      <div class="ed-right">
        <div class="panel">
          <div class="field"><label for="e-naam">Naam</label><input id="e-naam" data-d="naam" value="${esc(d.naam)}" maxlength="60"></div>
          <div class="field"><label for="e-besch">Korte beschrijving</label><textarea id="e-besch" data-d="beschrijving" maxlength="300">${esc(d.beschrijving)}</textarea></div>
          <fieldset class="ed-specs">
            <legend>🧮 Printgegevens en prijsberekening</legend>
            <label class="btn small alt">📂 Geslicede Bambu-file inlezen (.3mf)<input type="file" accept=".3mf" data-ed="3mf" hidden></label>
            <p class="muted small" data-3mfinfo>Slice in Bambu Studio alle platen en exporteer ze ("Alle geslicede platen exporteren"). Gram, printuren en platen worden dan automatisch ingevuld.</p>
            <div class="ed-row3">
              <label class="small">Gram filament <span class="hint">zonder marge</span><input type="number" min="0" step="0.1" inputmode="decimal" data-d="gram" value="${d.gram > 0 ? d.gram : ''}"></label>
              <label class="small">Printuren<input type="number" min="0" step="0.01" inputmode="decimal" data-d="printuren" value="${d.printuren > 0 ? d.printuren : ''}"></label>
              <label class="small">Aantal platen<input type="number" min="1" step="1" inputmode="numeric" data-d="platen" value="${d.platen > 0 ? d.platen : ''}" placeholder="1"></label>
            </div>
            <label class="check"><input type="checkbox" data-d="montage" ${d.montage ? 'checked' : ''}> Moet gemonteerd worden</label>
            <p class="muted small" style="margin:-6px 0 0">Aangevinkt: de koper kiest zelf monteren (gratis) of Floris monteert (+${euro(montagePrijs(st.data.inst))} per stuk).</p>
            <div class="ed-calc" data-calc>${calcHTML(d)}</div>
          </fieldset>
          <div class="ed-row2" style="grid-template-columns:1fr 1fr">
            <div class="field"><label for="e-prijs">Verkoopprijs (€) <span class="hint">leeg = op aanvraag</span></label><input id="e-prijs" type="number" min="0" step="0.01" data-d="prijs" value="${d.prijs > 0 ? d.prijs : ''}"></div>
            <div class="field"><label for="e-prod">Productieprijs (€) <span class="hint">wordt berekend uit de printgegevens; koper ziet dit niet</span></label><input id="e-prod" type="number" min="0" step="0.01" data-d="productieprijs" value="${d.productieprijs > 0 ? d.productieprijs : ''}"></div>
          </div>
          <div class="ed-profit ${(winst(d)?.winst ?? 0) < 0 ? 'neg' : ''}" data-profit>${profitHTML(d)}</div>
          <fieldset class="field" style="border:0;padding:0;margin:0 0 14px"><legend style="font-weight:800;margin-bottom:6px">Afmetingen in mm <span class="hint">de koper ziet ze op de productpagina</span></legend>
            <div class="ed-row3">
              ${[['hoogte', 'Hoogte'], ['breedte', 'Breedte'], ['diepte', 'Diepte']].map(([k, l]) => `<label class="small">${l}<input type="number" min="0" step="1" inputmode="decimal" data-dim="${k}" value="${d.afmetingen?.[k] > 0 ? d.afmetingen[k] : ''}"></label>`).join('')}
            </div>
          </fieldset>
          <div class="field"><label for="e-link">Bambu Lab-link om te printen <span class="hint">komt alleen in de bestelmail, de koper ziet hem niet</span></label><input id="e-link" type="url" data-d="link" value="${esc(d.link || '')}" placeholder="https://makerworld.com/…" maxlength="300"></div>
          <div class="field"><label for="e-lic">Licentie en ontwerper <span class="hint">intern: enkel zichtbaar in het beheer, de koper ziet dit niet</span></label><textarea id="e-lic" data-d="licentie" maxlength="600" placeholder="Bv. Standard Digital File License (ontwerp: …)">${esc(d.licentie || '')}</textarea></div>
          <div class="field"><label for="e-opm">Opmerking voor de koper <span class="hint">staat op de productpagina</span></label><textarea id="e-opm" data-d="opmerking" maxlength="600" placeholder="Bv. ongeveer 70 cm lang. Geen speelgoed voor kleine kinderen.">${esc(d.opmerking || '')}</textarea></div>
          <label class="check"><input type="checkbox" data-d="kleurkeuze" ${d.kleurkeuze !== false ? 'checked' : ''}> Koper mag zelf de kleuren kiezen</label>
          <label class="check"><input type="checkbox" data-d="zichtbaar" ${d.zichtbaar !== false ? 'checked' : ''}> Zichtbaar in de shop</label>
        </div>
        <div class="panel" style="margin-top:20px">
          <h3>📸 Extra foto's en filmpje</h3>
          <p class="muted small">De koper ziet ze onder de hoofdfoto. Alleen de hoofdfoto kan de koper inkleuren. Een filmpje mag maximaal ${MAX_VIDEO_MB} MB zijn.</p>
          <div class="ed-media">
            ${st.edit.media.map((m, i) => `<div class="ed-media-item" data-m="${i}">
              ${m.video ? `<video muted playsinline preload="metadata" ${m.dataURL ? `src="${m.dataURL}"` : `data-msrc="${esc(m.path)}"`}></video>` : `<img alt="" ${m.dataURL ? `src="${m.dataURL}"` : `data-msrc="${esc(m.path)}"`}>`}
              <div class="ed-media-btns">
                <button class="iconbtn" data-ed="m-left" type="button" aria-label="Naar links" ${i === 0 ? 'disabled' : ''}>←</button>
                <button class="iconbtn" data-ed="m-del" type="button" aria-label="Verwijderen">🗑️</button>
                <button class="iconbtn" data-ed="m-right" type="button" aria-label="Naar rechts" ${i === st.edit.media.length - 1 ? 'disabled' : ''}>→</button>
              </div>
            </div>`).join('')}
          </div>
          <label class="btn small alt">+ Foto of filmpje toevoegen<input type="file" accept="image/*,video/mp4,video/webm,video/quicktime" multiple data-ed="media" hidden></label>
        </div>
        ${has ? `
        <h3 style="margin-top:22px">Kleurzones (${d.zones.length}/${MAX_ZONES})</h3>
        <p class="muted small">Elke zone is een onderdeel dat de koper zelf kan inkleuren. Geef ze een duidelijke naam en kies welke kleur nu op de foto staat.</p>
        <div class="ed-zones">
          ${d.zones.map((z) => `
          <div class="ed-zone" data-z="${z.id}" style="--zc:${zoneColor(z.id)}">
            <div class="ed-zone-top"><span class="zdot"></span><input data-zf="naam" value="${esc(z.naam)}" aria-label="Naam van de zone" maxlength="30"><span class="muted small">${((counts[z.id] || 0) / total * 100).toFixed(1)}%</span></div>
            <div class="ed-zone-row">
              <label>Kleur op de foto <select data-zf="fotokleur">${colorOpts(z.fotokleur)}</select></label>
              <label title="Meer of minder schaduw bij het inkleuren">Schaduw <input type="range" min="0.3" max="1.6" step="0.05" value="${z.schaduw ?? 1}" data-zf="schaduw"></label>
            </div>
            <div class="ed-zone-row small">
              <label>Samenvoegen met <select data-zf="merge"><option value="">—</option>${d.zones.filter((o) => o.id !== z.id).map((o) => `<option value="${o.id}">${esc(o.naam)}</option>`).join('')}</select></label>
              <button class="linkbtn" data-ed="del-zone" type="button">Niet inkleurbaar maken</button>
            </div>
          </div>`).join('')}
        </div>
        ${d.zones.length < MAX_ZONES ? `<button class="btn small alt" data-ed="add-zone" type="button">+ Lege zone (zelf schilderen)</button>` : ''}
        ` : ''}
        <div class="ed-actions">
          <p class="err" data-ederr hidden></p>
          <button class="btn big wide" data-ed="done" type="button">Klaar</button>
          <p class="muted small center">Daarna nog op "Opslaan &amp; online zetten" klikken.</p>
        </div>
      </div>
    </div>
  </div>
  ${saveBar()}`;
  st.root.onclick = edClick; st.root.oninput = edInput; st.root.onchange = edChange; st.root.onsubmit = (e) => e.preventDefault();
  if (has) { paintCanvas(); bindPainting(); }
  loadMediaThumbs();
}

function edInput(e) {
  const el = e.target;
  if (el.dataset.d) {
    st.edit.d[el.dataset.d] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? (el.value.trim() === '' ? null : Number(el.value)) : el.value;
    if (el.dataset.d === 'prijs' || el.dataset.d === 'productieprijs') updateProfit();
    if (['gram', 'printuren', 'platen'].includes(el.dataset.d)) updateCalc();
  }
  if (el.dataset.dim) {
    const v = el.value.trim() === '' ? null : Number(el.value.replace(',', '.'));
    st.edit.d.afmetingen[el.dataset.dim] = v;
  }
  const zEl = el.closest('.ed-zone');
  if (zEl && el.dataset.zf === 'naam') st.edit.d.zones.find((z) => z.id === Number(zEl.dataset.z)).naam = el.value;
  if (zEl && el.dataset.zf === 'schaduw') { st.edit.d.zones.find((z) => z.id === Number(zEl.dataset.z)).schaduw = Number(el.value); if (st.edit.view === 'preview') paintCanvas(); }
  if (el.dataset.ed === 'size') st.edit.size = Number(el.value);
  if (el.dataset.ed === 'bgtol') st.edit.bgTol = Number(el.value);
  if (el.dataset.ed === 'mergetol') st.edit.mergeTol = Number(el.value);
}

async function edChange(e) {
  const el = e.target;
  if (el.dataset.d === 'zichtbaar' || el.dataset.d === 'kleurkeuze' || el.dataset.d === 'montage') st.edit.d[el.dataset.d] = el.checked;
  if (el.dataset.ed === 'file' && el.files[0]) return newPhoto(el.files[0]);
  if (el.dataset.ed === '3mf' && el.files[0]) return load3mf(el.files[0], el);
  if (el.dataset.ed === 'media' && el.files.length) return addMedia([...el.files]);
  const zEl = el.closest('.ed-zone');
  if (!zEl) return;
  const id = Number(zEl.dataset.z);
  if (el.dataset.zf === 'fotokleur') { st.edit.d.zones.find((z) => z.id === id).fotokleur = el.value; if (st.edit.view === 'preview') paintCanvas(); }
  if (el.dataset.zf === 'merge' && el.value) {
    const into = Number(el.value);
    snapshot();
    for (let i = 0; i < st.edit.labels.length; i++) if (st.edit.labels[i] === id) st.edit.labels[i] = into;
    st.edit.d.zones = st.edit.d.zones.filter((z) => z.id !== id);
    renumber(); drawEditor();
  }
}

function edClick(e) {
  const v = e.target.closest('[data-view]');
  if (v) { st.edit.view = v.dataset.view; if (st.edit.view === 'preview') randomPreview(); drawEditor(); return; }
  const b = e.target.closest('[data-brush]');
  if (b) { st.edit.brush = Number(b.dataset.brush); st.edit.view = 'zones'; drawEditor(); return; }
  const act = e.target.closest('[data-ed]')?.dataset.ed;
  if (!act) return;
  if (act === 'cancel') {
    if (!confirm('Terug zonder deze print te bewaren?')) return;
    st.edit = null; drawDash();
  } else if (act === 'undo' && st.edit.undo.length) {
    st.edit.labels = st.edit.undo.pop(); drawEditor();
  } else if (act === 'detect') {
    snapshot(); runDetection(); drawEditor();
  } else if (act === 'add-zone') {
    const used = new Set(st.edit.d.zones.map((z) => z.id));
    let id = 1; while (used.has(id)) id++;
    st.edit.d.zones.push({ id, naam: `Onderdeel ${id}`, fotokleur: st.data.kleuren[0]?.id, schaduw: 1 });
    st.edit.brush = id; st.edit.view = 'zones'; drawEditor();
  } else if (act === 'del-zone') {
    const id = Number(e.target.closest('.ed-zone').dataset.z);
    snapshot();
    for (let i = 0; i < st.edit.labels.length; i++) if (st.edit.labels[i] === id) st.edit.labels[i] = 0;
    st.edit.d.zones = st.edit.d.zones.filter((z) => z.id !== id);
    renumber(); drawEditor();
  } else if (act === 'm-left' || act === 'm-right' || act === 'm-del') {
    const i = Number(e.target.closest('[data-m]').dataset.m);
    if (act === 'm-del') { if (!confirm('Deze foto of dit filmpje weghalen?')) return; st.edit.media.splice(i, 1); }
    else { const j = act === 'm-left' ? i - 1 : i + 1; [st.edit.media[i], st.edit.media[j]] = [st.edit.media[j], st.edit.media[i]]; }
    drawEditor();
  } else if (act === 'use-voorstel') {
    const r = berekenPrijs(st.edit.d, st.data.inst);
    if (!r) return;
    st.edit.d.prijs = r.voorstel; $('#e-prijs').value = r.voorstel; updateProfit();
    toast(`Verkoopprijs ingesteld op ${euro(r.voorstel)}`);
  } else if (act === 'done') finishEditor();
}

/** Gram, printuren en platen uit een geslicede Bambu-file halen. */
async function load3mf(file, input) {
  const info = $('[data-3mfinfo]');
  info.textContent = 'Bestand inlezen…';
  try {
    const r = await read3mf(file);
    Object.assign(st.edit.d, { gram: r.gram, printuren: r.printuren, platen: r.platen });
    for (const k of ['gram', 'printuren', 'platen']) { const el = $(`[data-d="${k}"]`); if (el) el.value = st.edit.d[k]; }
    info.innerHTML = `✅ Ingelezen uit <b>${esc(file.name)}</b>: ${r.platen} ${r.platen === 1 ? 'plaat' : 'platen'}, ${r.gram} g, ${r.printuren.toLocaleString('nl-BE')} u${r.filament.length ? ' · ' + esc(r.filament.join(', ')) : ''}.${r.geslicedePlaten < r.platen ? ` <b>Let op:</b> maar ${r.geslicedePlaten} van de ${r.platen} platen zijn geslicet.` : ''}`;
    updateCalc();
  } catch (e) {
    info.innerHTML = `<span class="err">${esc(e.message)}</span>`;
  }
  input.value = '';
}

/** "Klaar": controleren, nieuwe bestanden klaarzetten en de print in de werkkopie zetten. */
function finishEditor() {
  const d = st.edit.d, err = $('[data-ederr]');
  const problems = [];
  if (!d.naam.trim()) problems.push('Geef de print een naam.');
  if (d.prijs != null && !(d.prijs >= 0)) problems.push('Vul een geldige prijs in, of laat het vak leeg voor "op aanvraag".');
  if (d.productieprijs != null && !(d.productieprijs >= 0)) problems.push('Vul een geldige productieprijs in, of laat het vak leeg.');
  if (d.gram != null && !(d.gram >= 0)) problems.push('Vul een geldig aantal gram in.');
  if (d.printuren != null && !(d.printuren >= 0)) problems.push('Vul geldige printuren in.');
  if (d.platen != null && !(d.platen >= 1)) problems.push('Het aantal platen moet minstens 1 zijn.');
  d.link = (d.link || '').trim();
  if (d.link && !/^https:\/\/\S+$/.test(d.link)) problems.push('De Bambu Lab-link moet met https:// beginnen.');
  d.opmerking = (d.opmerking || '').trim();
  d.licentie = (d.licentie || '').trim();
  for (const [k, l] of [['hoogte', 'hoogte'], ['breedte', 'breedte'], ['diepte', 'diepte']]) {
    const v = d.afmetingen[k];
    if (v == null) delete d.afmetingen[k];
    else if (!(v > 0) || v > 10000) problems.push(`Vul een geldige ${l} in (in mm), of laat het vak leeg.`);
    else d.afmetingen[k] = Math.round(v * 10) / 10;
  }
  if (!st.edit.photo) problems.push('Kies een foto.');
  const counts = st.edit.photo ? zoneCounts() : [];
  if (st.edit.photo && !d.zones.some((z) => counts[z.id] > 0)) problems.push('Er moet minstens één kleurzone zijn.');
  const emptyZ = d.zones.filter((z) => !counts[z.id]);
  if (emptyZ.length) problems.push(`Zone "${emptyZ[0].naam}" is leeg: schilder ze in of maak ze niet inkleurbaar.`);
  if (d.zones.some((z) => !z.naam.trim())) problems.push('Geef elke zone een naam.');
  if (problems.length) { err.textContent = problems.join(' '); err.hidden = false; return; }

  d.naam = d.naam.trim(); d.prijs = d.prijs > 0 ? Math.round(d.prijs * 100) / 100 : null;
  d.productieprijs = d.productieprijs > 0 ? Math.round(d.productieprijs * 100) / 100 : null;
  d.gram = d.gram > 0 ? Math.round(d.gram * 10) / 10 : null;
  d.printuren = d.printuren > 0 ? Math.round(d.printuren * 100) / 100 : null;
  d.platen = d.platen >= 1 ? Math.round(d.platen) : 1;
  d.montage = !!d.montage;
  if (st.edit.isNew) d.id = uniqueId(d.naam, st.data.producten.map((p) => p.id));
  const stamp = Date.now().toString(36);
  if (st.edit.photoChanged) {
    dropFile(st.edit.orig?.foto);
    const ext = st.edit.photoURL.startsWith('data:image/webp') ? 'webp' : 'jpg';
    d.foto = `img/producten/${d.id}-${stamp}.${ext}`;
    st.data.pending.set(d.foto, { dataURL: st.edit.photoURL });
  }
  if (st.edit.maskChanged || st.edit.photoChanged) {
    dropFile(st.edit.orig?.masker);
    d.masker = `img/producten/${d.id}-${stamp}-zones.png`;
    st.data.pending.set(d.masker, { dataURL: encodeLabels(st.edit.labels, st.edit.w, st.edit.h) });
  }
  // extra foto's en filmpje
  const keep = new Set(st.edit.media.filter((m) => m.path).map((m) => m.path));
  (st.edit.orig?.fotos || []).filter((f) => !keep.has(f)).forEach(dropFile);
  d.fotos = st.edit.media.map((m, i) => {
    if (m.path) return m.path;
    const path = `img/producten/${d.id}-${stamp}-extra${i + 1}.${m.ext}`;
    st.data.pending.set(path, { dataURL: m.dataURL });
    return path;
  });
  if (st.edit.inboxPath) st.data.deletes.add(st.edit.inboxPath); // foto zit nu bij de print: uit de inbox halen
  if (st.edit.isNew) st.data.producten.push(d);
  else st.data.producten[st.data.producten.indexOf(st.edit.orig)] = d;
  st.data.dirty.add('producten');
  st.edit = null; st.data.tab = 'prints';
  drawDash();
  toast('👍 Print klaar. Vergeet niet op "Opslaan & online zetten" te klikken.', 5000);
}
