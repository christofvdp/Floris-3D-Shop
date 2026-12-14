// Productpagina (#/p/<id>, of #/p/<id>?item=<key> om een mandje-regel aan te passen):
// grote foto die live ingekleurd wordt, kleurstalen per zone, extra foto's, aantal en montagekeuze.
import { $, $$, esc, euro, isVideo, reduceMotion } from '../../lib/util.js';
import { choicesFor, isLight } from '../../lib/recolor.js';
import { montagePrijs } from '../../lib/prijs.js';
import { S, hasPrice, priceText, colorOn, inStock, visibleProducts, productById, dagen, extraMedia, sizeText, getRecolorer, defaultSelection } from '../data.js';
import { cart, MAX_AANTAL } from '../mandje.js';
import { toast, updateBadge, setTitle, tileFor } from '../ui.js';

export async function render(app, { params, isCurrent }) {
  const p = productById(params.id);
  if (!p || p.zichtbaar === false) {
    setTitle('Niet gevonden');
    app.innerHTML = `<div class="wrap empty"><span class="big-emoji">🔍</span><h2>Deze print vonden we niet</h2><a class="btn" href="#/">Bekijk alle prints</a></div>`;
    return;
  }
  setTitle(p.naam);
  const editing = params.item ? cart.items.find((i) => i.key === params.item) : null; // mandje-regel die aangepast wordt
  const stock = inStock();
  const sel = defaultSelection(p); // gekozen kleur per zone: { [zoneId]: kleurId }
  if (editing) for (const z of p.zones) { const k = S.byColor[editing.kleuren[z.id]]; if (k && k.voorraad) sel[z.id] = k.id; }
  let qty = editing ? editing.aantal : 1;
  let montage = editing ? !!editing.montage : false;
  const idx = visibleProducts().indexOf(p);
  const kiezen = colorOn(p);
  const available = !kiezen || stock.length > 0;

  app.innerHTML = `
    <div class="wrap">
      <a class="back" href="${editing ? '#/mandje' : '#/'}">← ${editing ? 'Terug naar je mandje' : 'Alle prints'}</a>
      <div class="pdp">
        <div class="stage-wrap">
          <div class="stage" style="--tile:${tileFor(idx)}">
            <canvas aria-label="Voorbeeld van ${esc(p.naam)} in jouw kleuren" role="img"></canvas>
            <div class="stage-media" hidden></div>
            <div class="stage-tools" ${kiezen ? '' : 'hidden'}>
              <button class="btn small alt" data-act="reset" type="button">↺ Origineel</button>
              <button class="btn small yellow" data-act="random" type="button">🎲 Verras me</button>
            </div>
          </div>
          ${galleryHTML(p, kiezen)}
          <p class="stage-hint" ${kiezen ? '' : 'hidden'}>Tik op een onderdeel van de print om het te kiezen. Het voorbeeld is een computerbeeld; echte kleuren kunnen een tikje afwijken.</p>
        </div>
        <div class="pdp-info">
          <h1>${esc(p.naam)}</h1>
          <div class="pdp-price ${hasPrice(p) ? '' : 'ask'}">${priceText(p)}</div>
          <p class="pdp-desc">${esc(p.beschrijving)}</p>
          ${p.opmerking?.trim() ? `<p class="pdp-note">${esc(p.opmerking.trim())}</p>` : ''}
          <div class="chips">
            ${sizeText(p) ? `<span class="chip">📏 ${esc(sizeText(p))}</span>` : ''}
            <span class="chip">🎨 ${kiezen ? `${p.zones.length} ${p.zones.length === 1 ? 'onderdeel' : 'onderdelen'} in te kleuren` : 'kleuren zoals op de foto'}</span>
            <span class="chip">⏱️ klaar binnen ±${dagen()} dagen</span>
            ${p.montage ? `<span class="chip">🔧 moet nog in elkaar gezet worden</span>` : ''}
          </div>
          ${!kiezen ? `<p class="sw-tip">Deze print maakt Floris in de kleuren die je op de foto ziet.</p>`
            : available ? p.zones.map((z) => zoneHTML(z, stock)).join('') + `<p class="sw-tip">Je ziet alleen kleuren die nu op voorraad zijn.</p>`
            : `<div class="warn">Er zijn momenteel geen kleuren op voorraad. Kom binnenkort terug!</div>`}
          <div class="buybox">
            ${p.montage ? `<fieldset class="montage" role="radiogroup">
              <legend>Deze print moet gemonteerd worden. Wie doet dat?</legend>
              <label class="check"><input type="radio" name="montage" value="0" ${montage ? '' : 'checked'}> Ik doe het zelf <span class="hint">gratis</span></label>
              <label class="check"><input type="radio" name="montage" value="1" ${montage ? 'checked' : ''}> Floris doet het voor mij <span class="hint">+${euro(montagePrijs(S.inst))} per stuk</span></label>
            </fieldset>` : ''}
            <div class="buyrow">
              <div class="qty" role="group" aria-label="Aantal">
                <button type="button" data-q="-1" aria-label="Eén minder">−</button>
                <output aria-live="polite">${qty}</output>
                <button type="button" data-q="1" aria-label="Eén meer">+</button>
              </div>
              <button class="btn big" data-act="add" type="button" ${available ? '' : 'disabled'}>${editing ? 'Wijzigingen bewaren' : 'In mijn mandje'}</button>
            </div>
            <ul class="reassure">
              <li>💶 Je betaalt pas bij de overhandiging: cash of Payconiq</li>
              <li>🤝 Floris overhandigt je print persoonlijk</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
    <canvas class="mini" aria-hidden="true" hidden></canvas>`;

  const canvas = $('.stage canvas', app);
  const stageEl = $('.stage', app);
  const mini = $('canvas.mini', app); // klein voorbeeld rechtsonder op gsm
  const ctx = canvas.getContext('2d');
  let rc;
  try { rc = await getRecolorer(p); } catch (e) { if (isCurrent()) stageEl.insertAdjacentHTML('beforeend', `<p class="warn">Foto kon niet laden.</p>`); return; }
  // Intussen naar een andere pagina gegaan? Dan niets meer vastkoppelen (anders blijven klikken hier op de achtergrond meetellen).
  if (!isCurrent()) return;
  canvas.width = rc.w; canvas.height = rc.h;
  mini.width = 220; mini.height = Math.round(220 * rc.h / rc.w);

  /* ----- Tekenen ----- */
  let spotT;
  /** Foto opnieuw inkleuren. `spot` = zone die even extra in de kijker staat (0 = geen). */
  const draw = (spot = 0) => {
    ctx.putImageData(rc.render(choicesFor(p, sel, S.byColor), spot), 0, 0);
    if (!spot) mini.getContext('2d').drawImage(canvas, 0, 0, mini.width, mini.height);
  };
  const wiggle = () => { if (reduceMotion) return; stageEl.classList.remove('wiggle'); void stageEl.offsetWidth; stageEl.classList.add('wiggle'); };
  /** Kleurstalen en "gekozen kleur"-tekst gelijkzetten met `sel`. */
  const syncUI = () => {
    for (const z of p.zones) {
      const fs = $(`.zone[data-zone="${z.id}"]`, app);
      if (!fs) continue;
      $$('.sw', fs).forEach((b) => b.setAttribute('aria-checked', String(b.dataset.color === sel[z.id])));
      $('.chosen', fs).textContent = S.byColor[sel[z.id]]?.naam || '';
    }
  };
  const recolored = () => { syncUI(); draw(); wiggle(); };
  syncUI(); draw(); // meteen tonen welke kleur gekozen is (ook bij "Kleuren aanpassen" vanuit het mandje)

  /* ----- Extra foto's: tonen in plaats van de inkleurbare hoofdfoto ----- */
  const mediaEl = $('.stage-media', app);
  const showMedia = (path) => {
    const main = !path;
    canvas.hidden = !main;
    mediaEl.hidden = main;
    $('.stage-tools', app).style.visibility = main ? '' : 'hidden';
    mediaEl.innerHTML = main ? '' : isVideo(path)
      ? `<video src="${esc(path)}" controls autoplay loop muted playsinline></video>`
      : `<img src="${esc(path)}" alt="${esc(p.naam)}">`;
    $$('.gal-thumb', app).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.media === (path || ''))));
  };

  /* ----- Klikken (één luisteraar voor de hele pagina) ----- */
  function onClick(e) {
    const g = e.target.closest('.gal-thumb');
    if (g) { showMedia(g.dataset.media); return; }
    const sw = e.target.closest('.sw');
    if (sw) {
      if (canvas.hidden) showMedia('');
      sel[sw.dataset.zone] = sw.dataset.color;
      recolored();
      return;
    }
    const mr = e.target.closest('input[name="montage"]');
    if (mr) { montage = mr.value === '1'; return; }
    const q = e.target.closest('[data-q]');
    if (q) { qty = Math.max(1, Math.min(MAX_AANTAL, qty + Number(q.dataset.q))); $('.qty output', app).textContent = qty; return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if ((act === 'random' || act === 'reset') && canvas.hidden) showMedia('');
    if (act === 'random') {
      if (!stock.length) return; // geen enkele kleur op voorraad
      for (const z of p.zones) sel[z.id] = stock[Math.floor(Math.random() * stock.length)].id;
      recolored();
    } else if (act === 'reset') {
      Object.assign(sel, defaultSelection(p)); recolored();
    } else if (act === 'add') {
      addToCart();
    }
  }

  function addToCart() {
    const kleuren = Object.fromEntries(p.zones.map((z) => [z.id, sel[z.id]]));
    const wil = !!(p.montage && montage);
    if (editing) {
      editing.kleuren = kleuren; editing.aantal = qty; editing.montage = wil; cart.save();
      location.hash = '#/mandje';
      toast('Je mandje is bijgewerkt ✨');
    } else {
      cart.add(p.id, kleuren, qty, wil);
      updateBadge(cart.count(), true);
      toast(`🎉 ${esc(p.naam)} zit in je mandje! <a href="#/mandje">Bekijk mandje →</a>`);
    }
  }

  // Tikken op de foto → bijhorende zone even in de kijker en de kleurstalen ervan tonen
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    const z = rc.zoneAt((e.clientX - r.left) * rc.w / r.width, (e.clientY - r.top) * rc.h / r.height);
    if (!z) return;
    const fs = $(`.zone[data-zone="${z}"]`, app);
    if (!fs) return;
    draw(z); clearTimeout(spotT); spotT = setTimeout(() => draw(), 650);
    fs.classList.add('flash'); setTimeout(() => fs.classList.remove('flash'), 900);
    if (matchMedia('(min-width: 821px)').matches) fs.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
    $('.sw[aria-checked="true"]', fs)?.focus({ preventScroll: true });
  });

  // Klein voorbeeld rechtsonder als de grote foto uit beeld is (gsm)
  const io = new IntersectionObserver(([en]) => { mini.hidden = en.isIntersecting; }, { threshold: 0.15 });
  io.observe(stageEl);
  mini.addEventListener('click', () => stageEl.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' }));

  // Pijltjestoetsen binnen een rij kleurstalen
  function onKey(e) {
    const sw = e.target.closest('.sw');
    if (!sw || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const all = $$('.sw', sw.parentElement);
    const next = all[(all.indexOf(sw) + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length];
    next.focus(); next.click();
  }

  app.addEventListener('click', onClick);
  app.addEventListener('keydown', onKey);
  return () => { app.removeEventListener('click', onClick); app.removeEventListener('keydown', onKey); io.disconnect(); clearTimeout(spotT); };
}

function galleryHTML(p, kiezen) {
  const media = extraMedia(p);
  if (!media.length) return '';
  return `<div class="gallery" role="group" aria-label="Foto's">
            <button type="button" class="gal-thumb" data-media="" aria-pressed="true" aria-label="Hoofdfoto${kiezen ? ' in jouw kleuren' : ''}"><img src="${esc(p.foto)}" alt="" loading="lazy">${kiezen ? '<span class="gal-tag">🎨</span>' : ''}</button>
            ${media.map((f, i) => `<button type="button" class="gal-thumb" data-media="${esc(f)}" aria-pressed="false" aria-label="${isVideo(f) ? 'Filmpje' : 'Foto ' + (i + 2)}">${isVideo(f)
              ? `<video src="${esc(f)}#t=0.1" muted playsinline preload="metadata"></video><span class="gal-tag">▶</span>`
              : `<img src="${esc(f)}" alt="" loading="lazy">`}</button>`).join('')}
          </div>`;
}

/** Eén rij kleurstalen (radiogroep) voor een zone. */
function zoneHTML(z, stock) {
  return `<fieldset class="zone" data-zone="${z.id}">
    <legend><span>${esc(z.naam)}</span> <span class="chosen"></span></legend>
    <div class="swatches" role="radiogroup" aria-label="Kleur voor ${esc(z.naam)}">
      ${stock.map((k) => `<button type="button" class="sw t-${esc(k.type)} ${isLight(k.hex) ? 'light' : ''}" role="radio" aria-checked="false"
        data-zone="${z.id}" data-color="${esc(k.id)}" style="--c:${esc(k.hex)}" title="${esc(k.naam)}${k.type !== 'mat' ? ' (' + esc(k.type) + ')' : ''}"
        aria-label="${esc(k.naam)}${k.type !== 'mat' ? ', ' + esc(k.type) : ''}"></button>`).join('')}
    </div>
  </fieldset>`;
}
