import { CONFIG } from './config.js';
import { loadProduct, choicesFor, isLight } from './recolor.js';
import { montagePrijs } from './prijs.js';
import { naarKlantenlijst } from './klantenlijst.js';

/* ================= Hulpjes ================= */
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const euro = (n) => new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR' }).format(n || 0);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TILES = ['var(--tile1)', 'var(--tile2)', 'var(--tile3)', 'var(--tile4)', 'var(--tile5)'];

/* ================= Gegevens ================= */
export const S = { kleuren: [], producten: [], inst: {}, byColor: {}, rc: new Map() };

async function fetchJSON(path) {
  const r = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}

export function setData({ kleuren, producten, inst }) {
  if (kleuren) { S.kleuren = kleuren; S.byColor = Object.fromEntries(kleuren.map((k) => [k.id, k])); }
  if (producten) { S.producten = producten; S.rc.clear(); }
  if (inst) S.inst = inst;
  applySettings();
}

async function loadData() {
  const [k, p, i] = await Promise.all([fetchJSON('data/kleuren.json'), fetchJSON('data/producten.json'), fetchJSON('data/instellingen.json')]);
  setData({ kleuren: k.kleuren, producten: p.producten, inst: i });
}

function applySettings() {
  const i = S.inst;
  $$('[data-shopnaam]').forEach((el) => (el.textContent = i.shopNaam || '3D-shop'));
  $$('[data-verkoper]').forEach((el) => (el.textContent = i.verkoper || ''));
  $$('[data-jaar]').forEach((el) => (el.textContent = new Date().getFullYear()));
  const wrap = $('[data-contact-wrap]'), a = $('[data-contact]');
  if (wrap) {
    wrap.hidden = !i.contactEmail;
    if (i.contactEmail) { a.textContent = i.contactEmail; a.href = 'mailto:' + i.contactEmail; }
  }
}

export const hasPrice = (p) => typeof p.prijs === 'number' && p.prijs > 0;
const priceText = (p) => (hasPrice(p) ? euro(p.prijs) : 'Prijs op aanvraag');
const colorOn = (p) => p.kleurkeuze !== false;
const okLink = (u) => typeof u === 'string' && /^https:\/\/\S+$/.test(u.trim());
const inStock = () => S.kleuren.filter((k) => k.voorraad);
const visibleProducts = () => S.producten.filter((p) => p.zichtbaar !== false);
const productById = (id) => S.producten.find((p) => p.id === id);
const dagen = () => S.inst.levertijdDagen || 5;
const isVideo = (path) => /\.(mp4|webm|mov|m4v)$/i.test(path || '');
const extraMedia = (p) => (Array.isArray(p.fotos) ? p.fotos.filter((f) => typeof f === 'string' && f) : []);
const fmtMm = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
/** Afmetingen als tekst, bv. "120 × 80 × 35 mm (h × b × d)". Lege maten worden overgeslagen. */
export function sizeText(p) {
  const a = p.afmetingen || {};
  const parts = [['h', a.hoogte], ['b', a.breedte], ['d', a.diepte]].filter(([, v]) => typeof v === 'number' && v > 0);
  if (!parts.length) return p.formaat ? String(p.formaat) : '';
  return `${parts.map(([, v]) => fmtMm(v)).join(' × ')} mm (${parts.map(([k]) => k).join(' × ')})`;
}

async function getRecolorer(p) {
  if (!S.rc.has(p.id)) S.rc.set(p.id, loadProduct(p));
  return S.rc.get(p.id);
}

function defaultSelection(p) {
  const stock = inStock();
  const sel = {};
  for (const z of p.zones) {
    const own = S.byColor[z.fotokleur];
    sel[z.id] = !colorOn(p) || (own && own.voorraad) ? z.fotokleur : stock[0]?.id;
  }
  return sel;
}

/* ================= Mandje ================= */
const CART_KEY = 'f3d-mandje-v1';
export const cart = {
  items: [],
  load() { try { this.items = JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { this.items = []; } },
  save() { localStorage.setItem(CART_KEY, JSON.stringify(this.items)); updateBadge(); },
  count() { return this.items.reduce((a, i) => a + i.aantal, 0); },
  add(productId, kleuren, aantal, montage = false) {
    const same = this.items.find((i) => i.productId === productId && JSON.stringify(i.kleuren) === JSON.stringify(kleuren) && !!i.montage === !!montage);
    if (same) same.aantal = Math.min(20, same.aantal + aantal);
    else this.items.push({ key: Math.random().toString(36).slice(2, 9), productId, kleuren, aantal, montage: !!montage });
    this.save();
  },
  clear() { this.items = []; this.save(); },
};

function updateBadge(pop = false) {
  const b = $('[data-cartcount]');
  const n = cart.count();
  b.textContent = n; b.hidden = n === 0;
  if (pop && !reduceMotion) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
}

/** Controleert een mandje-item tegen de actuele producten en voorraad. */
function checkItem(item) {
  const p = productById(item.productId);
  if (!p || p.zichtbaar === false) return { p, ok: false, gone: true, msg: 'Deze print is niet meer beschikbaar.' };
  if (!colorOn(p)) return { p, ok: true, msg: '' };
  const problems = [];
  for (const z of p.zones) {
    const k = S.byColor[item.kleuren[z.id]];
    if (!k) problems.push(`kies opnieuw een kleur voor "${z.naam}"`);
    else if (!k.voorraad) problems.push(`${k.naam} (${z.naam}) is intussen op`);
  }
  return { p, ok: problems.length === 0, msg: problems.length ? 'Oei: ' + problems.join(', ') + '. Kies een andere kleur.' : '' };
}

/** Prijs van een mandje-regel: print (null = op aanvraag) + montage door Floris (als gekozen en nodig). */
const wilMontage = (it, p) => !!(p?.montage && it.montage);
function linePrice(it, p) {
  const print = hasPrice(p) ? p.prijs * it.aantal : null;
  const montage = wilMontage(it, p) ? montagePrijs(S.inst) * it.aantal : 0;
  return { print, montage, totaal: (print || 0) + montage };
}
const montageText = (it, p) => (!p?.montage ? '' : wilMontage(it, p) ? `Floris monteert (+${euro(montagePrijs(S.inst))}/stuk)` : 'Zelf monteren');

/* ================= Toast ================= */
let toastT;
function toast(html, ms = 3800) {
  const t = $('.toast');
  t.innerHTML = html; t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.hidden = true), ms);
}

/* ================= Router ================= */
const app = $('#app');
let cleanup = null;

function setTitle(t) { document.title = t ? `${t} · ${S.inst.shopNaam}` : S.inst.shopNaam; }

async function route() {
  if (cleanup) { cleanup(); cleanup = null; }
  const [path, query] = (location.hash.slice(1) || '/').split('?');
  const params = new URLSearchParams(query || '');
  const parts = path.split('/').filter(Boolean);
  window.scrollTo({ top: 0 });
  try {
    if (parts[0] === 'p' && parts[1]) await viewProduct(decodeURIComponent(parts[1]), params.get('item'));
    else if (parts[0] === 'mandje') viewCart();
    else if (parts[0] === 'bedankt') viewThanks();
    else if (parts[0] === 'info') viewInfo();
    else if (parts[0] === 'privacy') viewPrivacy();
    else if (parts[0] === 'beheer') await viewAdmin();
    else viewHome();
  } catch (e) {
    console.error(e);
    app.innerHTML = `<div class="wrap empty"><span class="big-emoji">🛠️</span><h2>Oeps, hier liep iets mis</h2><p class="muted">${esc(e.message)}</p><a class="btn" href="#/">Terug naar de prints</a></div>`;
  }
  if (parts[0]) app.focus({ preventScroll: true });
}

/* ================= Home ================= */
function stepsHTML() {
  return `<ol class="steps">
    <li class="step"><h3>Kies &amp; kleur in</h3><p>Kies een print en geef elk onderdeel jouw favoriete kleur.</p></li>
    <li class="step"><h3>Verstuur je bestelling</h3><p>Vul je voornaam en gsm-nummer in. Betalen hoeft nu nog niet.</p></li>
    <li class="step"><h3>Floris print</h3><p>Laagje per laagje, speciaal voor jou. Klaar binnen ±${dagen()} dagen.</p></li>
    <li class="step"><h3>Overhandiging</h3><p>Je krijgt je print persoonlijk. Betalen kan dan cash of met Payconiq.</p></li>
  </ol>`;
}

function viewHome() {
  setTitle('');
  const i = S.inst;
  let title = esc(i.welkomTitel || 'Welkom!');
  if (i.verkoper) title = title.replace(esc(i.verkoper), `<span class="hl">${esc(i.verkoper)}</span>`);
  const prods = visibleProducts();
  app.innerHTML = `
    <section class="hero">
      <div class="hero-deco d1"></div><div class="hero-deco d2"></div><div class="hero-deco d3"></div><div class="hero-deco d4"></div>
      <div class="wrap">
        <h1>${title}</h1>
        <p class="lead">${esc(i.welkomTekst || '')}</p>
      </div>
    </section>
    <section class="wrap" aria-labelledby="prints-h">
      <h2 id="prints-h" class="sr">Alle prints</h2>
      ${prods.length ? `<div class="grid">${prods.map(cardHTML).join('')}</div>`
        : `<div class="empty"><span class="big-emoji">🧪</span><h2>Floris is nieuwe prints aan het uitvinden…</h2><p class="muted">Kom snel terug!</p></div>`}
    </section>
    <section class="section wrap" aria-labelledby="zo-h">
      <h2 id="zo-h" class="center">Zo werkt het</h2>
      ${stepsHTML()}
    </section>`;
}

function cardHTML(p, idx) {
  const dots = p.zones.slice(0, 6).map((z) => `<i style="--c:${esc(S.byColor[z.fotokleur]?.hex || '#ccc')}"></i>`).join('');
  const n = p.zones.length;
  return `<a class="card" href="#/p/${encodeURIComponent(p.id)}" style="--tile:${TILES[idx % TILES.length]};animation-delay:${Math.min(idx, 8) * 60}ms">
    <span class="price-tag ${hasPrice(p) ? '' : 'ask'}">${priceText(p)}</span>
    <div class="card-img"><img src="${esc(p.foto)}" alt="${esc(p.naam)}" loading="lazy" width="600" height="600"></div>
    <div class="card-body">
      <h3 class="card-title">${esc(p.naam)}</h3>
      <div class="card-meta"><span class="dots" aria-hidden="true">${dots}</span> ${colorOn(p) ? `${n} ${n === 1 ? 'onderdeel' : 'onderdelen'} om in te kleuren` : 'in de kleuren van de foto'}</div>
      <span class="card-cta">${colorOn(p) ? 'Kies je kleuren' : 'Bekijk'}</span>
    </div>
  </a>`;
}

/* ================= Productpagina ================= */
async function viewProduct(id, itemKey) {
  const p = productById(id);
  if (!p || p.zichtbaar === false) {
    setTitle('Niet gevonden');
    app.innerHTML = `<div class="wrap empty"><span class="big-emoji">🔍</span><h2>Deze print vonden we niet</h2><a class="btn" href="#/">Bekijk alle prints</a></div>`;
    return;
  }
  setTitle(p.naam);
  const editing = itemKey ? cart.items.find((i) => i.key === itemKey) : null;
  const stock = inStock();
  const sel = defaultSelection(p);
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
          <div class="stage" style="--tile:${TILES[Math.max(0, idx) % TILES.length]}">
            <canvas aria-label="Voorbeeld van ${esc(p.naam)} in jouw kleuren" role="img"></canvas>
            <div class="stage-media" hidden></div>
            <div class="stage-tools" ${kiezen ? '' : 'hidden'}>
              <button class="btn small alt" data-act="reset" type="button">↺ Origineel</button>
              <button class="btn small yellow" data-act="random" type="button">🎲 Verras me</button>
            </div>
          </div>
          ${extraMedia(p).length ? `<div class="gallery" role="group" aria-label="Foto's">
            <button type="button" class="gal-thumb" data-media="" aria-pressed="true" aria-label="Hoofdfoto${kiezen ? ' in jouw kleuren' : ''}"><img src="${esc(p.foto)}" alt="" loading="lazy">${kiezen ? '<span class="gal-tag">🎨</span>' : ''}</button>
            ${extraMedia(p).map((f, i) => `<button type="button" class="gal-thumb" data-media="${esc(f)}" aria-pressed="false" aria-label="${isVideo(f) ? 'Filmpje' : 'Foto ' + (i + 2)}">${isVideo(f)
              ? `<video src="${esc(f)}#t=0.1" muted playsinline preload="metadata"></video><span class="gal-tag">▶</span>`
              : `<img src="${esc(f)}" alt="" loading="lazy">`}</button>`).join('')}
          </div>` : ''}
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
  const mini = $('canvas.mini', app);
  const ctx = canvas.getContext('2d');
  let rc;
  try { rc = await getRecolorer(p); } catch (e) { $('.stage', app).insertAdjacentHTML('beforeend', `<p class="warn">Foto kon niet laden.</p>`); return; }
  canvas.width = rc.w; canvas.height = rc.h;
  mini.width = 220; mini.height = Math.round(220 * rc.h / rc.w);

  let spotT;
  const draw = (spot = 0) => {
    ctx.putImageData(rc.render(choicesFor(p, sel, S.byColor), spot), 0, 0);
    if (!spot) mini.getContext('2d').drawImage(canvas, 0, 0, mini.width, mini.height);
  };
  const wiggle = () => { if (reduceMotion) return; stageEl.classList.remove('wiggle'); void stageEl.offsetWidth; stageEl.classList.add('wiggle'); };
  const syncUI = () => {
    for (const z of p.zones) {
      const fs = $(`.zone[data-zone="${z.id}"]`, app);
      if (!fs) continue;
      $$('.sw', fs).forEach((b) => b.setAttribute('aria-checked', String(b.dataset.color === sel[z.id])));
      $('.chosen', fs).textContent = S.byColor[sel[z.id]]?.naam || '';
    }
  };
  draw();

  app.addEventListener('click', onClick);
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

  function onClick(e) {
    const g = e.target.closest('.gal-thumb');
    if (g) { showMedia(g.dataset.media); return; }
    const sw = e.target.closest('.sw');
    if (sw) {
      if (canvas.hidden) showMedia('');
      sel[sw.dataset.zone] = sw.dataset.color;
      syncUI(); draw(); wiggle();
      return;
    }
    const mr = e.target.closest('input[name="montage"]');
    if (mr) { montage = mr.value === '1'; return; }
    const q = e.target.closest('[data-q]');
    if (q) { qty = Math.max(1, Math.min(20, qty + Number(q.dataset.q))); $('.qty output', app).textContent = qty; return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if ((act === 'random' || act === 'reset') && canvas.hidden) showMedia('');
    if (act === 'random') {
      for (const z of p.zones) sel[z.id] = stock[Math.floor(Math.random() * stock.length)].id;
      syncUI(); draw(); wiggle();
    } else if (act === 'reset') {
      Object.assign(sel, defaultSelection(p)); syncUI(); draw(); wiggle();
    } else if (act === 'add') {
      const kleuren = Object.fromEntries(p.zones.map((z) => [z.id, sel[z.id]]));
      if (editing) {
        editing.kleuren = kleuren; editing.aantal = qty; editing.montage = !!(p.montage && montage); cart.save();
        location.hash = '#/mandje';
        toast('Je mandje is bijgewerkt ✨');
      } else {
        cart.add(p.id, kleuren, qty, !!(p.montage && montage));
        updateBadge(true);
        toast(`🎉 ${esc(p.naam)} zit in je mandje! <a href="#/mandje">Bekijk mandje →</a>`);
      }
    }
  }

  // Tikken op de foto → bijhorende zone kiezen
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

  // Pijltjestoetsen binnen een kleurenrij
  app.addEventListener('keydown', onKey);
  function onKey(e) {
    const sw = e.target.closest('.sw');
    if (!sw || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const all = $$('.sw', sw.parentElement);
    const next = all[(all.indexOf(sw) + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length];
    next.focus(); next.click();
  }

  cleanup = () => { app.removeEventListener('click', onClick); app.removeEventListener('keydown', onKey); io.disconnect(); clearTimeout(spotT); };
}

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

/* ================= Mandje ================= */
function viewCart() {
  // Opnieuw tekenen (na +/−) mag geen tweede klik-luisteraar bijzetten: anders telt één klik dubbel.
  if (cleanup) { cleanup(); cleanup = null; }
  setTitle('Mandje');
  if (!cart.items.length) {
    app.innerHTML = `<div class="wrap empty"><span class="big-emoji">🛒</span><h1>Je mandje is nog leeg</h1><p class="muted">Tijd om iets moois uit te kiezen!</p><a class="btn big" href="#/">Bekijk de prints</a></div>`;
    return;
  }
  const rows = cart.items.map((it) => ({ it, ...checkItem(it) }));
  const total = rows.reduce((a, r) => a + (r.p && !r.gone ? linePrice(r.it, r.p).totaal : 0), 0);
  const askSome = rows.some((r) => r.p && !r.gone && !hasPrice(r.p));
  const allOk = rows.every((r) => r.ok);

  app.innerHTML = `
    <div class="wrap">
      <a class="back" href="#/">← Verder winkelen</a>
      <h1>Je mandje</h1>
      <div class="cart-layout">
        <div>
          <ul class="cart-list">${rows.map(cartRowHTML).join('')}</ul>
          <div class="total"><span>Totaal</span><span data-total>${askSome && !total ? 'Prijs op aanvraag' : euro(total) + (askSome ? ' + prijs op aanvraag' : '')}</span></div>
          <p class="muted" style="margin:0 4px">Alles inbegrepen. Je betaalt pas bij de overhandiging.</p>
        </div>
        <form class="panel" novalidate>
          <h2>Bestelling versturen</h2>
          <div class="field"><label for="f-naam">Je voornaam</label><input id="f-naam" name="naam" type="text" autocomplete="given-name" required maxlength="60"></div>
          <div class="field"><label for="f-gsm">Je gsm-nummer <span class="hint">zodat Floris je een berichtje kan sturen</span></label>
            <input id="f-gsm" name="gsm" type="tel" inputmode="tel" autocomplete="tel" placeholder="0470 12 34 56" required maxlength="20"></div>
          <div class="field"><label for="f-mail">Je e-mailadres <span class="hint">(niet verplicht)</span></label>
            <input id="f-mail" name="email" type="email" inputmode="email" autocomplete="email" maxlength="120"></div>
          <div class="field"><label for="f-waar">Waar en wanneer past de overhandiging? <span class="hint">(mag ook later via berichtje)</span></label>
            <textarea id="f-waar" name="overhandiging" maxlength="400" placeholder="Bv. op school tijdens de middagpauze, of in de buurt van …"></textarea></div>
          <div class="field"><label for="f-opm">Opmerking <span class="hint">(niet verplicht)</span></label>
            <textarea id="f-opm" name="opmerking" maxlength="600"></textarea></div>
          <div class="field"><label for="f-sugg">Tips of ideeën voor de site? <span class="hint">(niet verplicht) Wat kan beter, welke print wil je nog zien?</span></label>
            <textarea id="f-sugg" name="suggesties" maxlength="800"></textarea></div>
          <label class="hp" aria-hidden="true">Niet invullen <input type="checkbox" name="botcheck" tabindex="-1"></label>
          <label class="check"><input type="checkbox" name="privacy" required> <span>Ik ga akkoord dat mijn voornaam, gsm-nummer en (als ik het invul) e-mailadres gebruikt en bewaard worden om deze bestelling af te handelen (<a href="#/privacy" target="_blank">privacy</a>).</span></label>
          <p class="err" data-formerr hidden></p>
          <button class="btn big wide" type="submit" ${allOk ? '' : 'disabled'}>Bestelling versturen</button>
          <p class="note" style="margin:14px 0 0">💶 Je betaalt nu nog niets. Floris stuurt je een berichtje om de overhandiging af te spreken. Betalen doe je dan cash of met Payconiq.</p>
        </form>
      </div>
    </div>`;

  renderThumbs(rows);

  const onClick = (e) => {
    const b = e.target.closest('[data-ci]');
    if (!b) return;
    const it = cart.items.find((i) => i.key === b.closest('.ci').dataset.key);
    if (!it) return;
    if (b.dataset.ci === 'min') it.aantal = Math.max(1, it.aantal - 1);
    if (b.dataset.ci === 'plus') it.aantal = Math.min(20, it.aantal + 1);
    if (b.dataset.ci === 'del') cart.items = cart.items.filter((i) => i !== it);
    cart.save();
    viewCart();
  };
  app.addEventListener('click', onClick);
  const form = $('form', app);
  form.addEventListener('submit', (e) => { e.preventDefault(); submitOrder(form); });
  cleanup = () => app.removeEventListener('click', onClick);
}

function cartRowHTML({ it, p, ok, gone, msg }, i) {
  if (gone) return `<li class="ci" data-key="${it.key}"><div class="ph"></div><div><h3>Verdwenen print</h3><p class="warn">${esc(msg)}</p><div class="ci-actions"><button class="linkbtn" data-ci="del" type="button">Verwijderen</button></div></div></li>`;
  const cols = !colorOn(p) ? '<span>Kleuren zoals op de foto</span>' : p.zones.map((z) => { const k = S.byColor[it.kleuren[z.id]]; return `<span><i style="--c:${esc(k?.hex || '#ccc')}"></i>${esc(z.naam)}: ${esc(k?.naam || '?')}</span>`; }).join('');
  return `<li class="ci" data-key="${it.key}" style="--tile:${TILES[i % TILES.length]}">
    <canvas width="192" height="192" aria-hidden="true"></canvas>
    <div>
      <h3>${esc(p.naam)}</h3>
      <p class="cols">${cols}</p>
      ${p.montage ? `<p class="cols"><span>🔧 ${esc(montageText(it, p))}</span></p>` : ''}
      ${ok ? '' : `<p class="warn">${esc(msg)}</p>`}
      <div class="ci-row">
        <div class="qty" role="group" aria-label="Aantal">
          <button type="button" data-ci="min" aria-label="Eén minder">−</button><span>${it.aantal}</span><button type="button" data-ci="plus" aria-label="Eén meer">+</button>
        </div>
        <span class="ci-price">${(() => { const lp = linePrice(it, p); return lp.print == null ? 'op aanvraag' + (lp.montage ? ' + ' + euro(lp.montage) : '') : euro(lp.totaal); })()}</span>
      </div>
      <div class="ci-actions"><a href="#/p/${encodeURIComponent(p.id)}?item=${it.key}">${p.montage ? 'Aanpassen' : 'Kleuren aanpassen'}</a><button class="linkbtn" data-ci="del" type="button">Verwijderen</button></div>
    </div>
  </li>`;
}

async function renderThumbs(rows) {
  const tmp = document.createElement('canvas');
  for (const r of rows) {
    if (r.gone) continue;
    const cv = $(`.ci[data-key="${r.it.key}"] canvas`, app);
    if (!cv) continue;
    try {
      const rc = await getRecolorer(r.p);
      tmp.width = rc.w; tmp.height = rc.h;
      tmp.getContext('2d').putImageData(rc.render(choicesFor(r.p, r.it.kleuren, S.byColor)), 0, 0);
      const c = cv.getContext('2d');
      c.clearRect(0, 0, cv.width, cv.height);
      const s = Math.min(cv.width / rc.w, cv.height / rc.h);
      c.drawImage(tmp, (cv.width - rc.w * s) / 2, (cv.height - rc.h * s) / 2, rc.w * s, rc.h * s);
    } catch { /* thumbnail is niet essentieel */ }
  }
}

/* ================= Bestelling versturen ================= */
export function normalizePhone(v) {
  const s = String(v || '').replace(/[\s./()-]/g, '');
  if (/^(\+32|0032)4\d{8}$/.test(s)) return '0' + s.replace(/^(\+32|0032)/, '');
  if (/^04\d{8}$/.test(s)) return s;
  if (/^\+\d{8,15}$/.test(s)) return s;
  return null;
}

function orderNumber() {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let r = ''; for (let i = 0; i < 3; i++) r += abc[Math.floor(Math.random() * abc.length)];
  return `F${ymd}-${r}`;
}

export function orderSummary(items) {
  let total = 0;
  const lines = items.map((it, i) => {
    const p = productById(it.productId);
    const lp = linePrice(it, p); total += lp.totaal;
    const sub = lp.print == null ? null : lp.totaal;
    const cols = !colorOn(p) ? 'kleuren zoals op de foto' : p.zones.map((z) => `${z.naam}: ${S.byColor[it.kleuren[z.id]]?.naam || '?'}`).join(' | ');
    const mont = montageText(it, p);
    const link = `\n   Printen via Bambu Lab: ${okLink(p.link) ? p.link.trim() : '(geen link ingevuld bij deze print)'}`;
    const prijsTxt = sub == null ? 'prijs op aanvraag' + (lp.montage ? ` + ${euro(lp.montage)} montage` : '') : euro(sub);
    return {
      text: `${i + 1}) ${it.aantal} x ${p.naam} — ${prijsTxt}\n   ${cols}${mont ? `\n   Montage: ${mont}` : ''}${link}`,
      naam: p.naam, aantal: it.aantal, cols: cols + (mont ? ` | ${mont}` : ''), sub, montage: lp.montage, print: lp.print,
      productie: p.productieprijs > 0 ? Math.round(p.productieprijs * it.aantal * 100) / 100 : null,
    };
  });
  return { lines, total };
}

async function submitOrder(form) {
  const err = $('[data-formerr]', form);
  const btn = $('button[type=submit]', form);
  const f = Object.fromEntries(new FormData(form));
  $$('.field', form).forEach((x) => x.classList.remove('invalid'));
  const problems = [];
  if (!f.naam?.trim()) { problems.push('Vul je voornaam in.'); $('#f-naam').closest('.field').classList.add('invalid'); }
  const gsm = normalizePhone(f.gsm);
  if (!gsm) { problems.push('Vul een geldig gsm-nummer in, bv. 0470 12 34 56.'); $('#f-gsm').closest('.field').classList.add('invalid'); }
  const email = (f.email || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { problems.push('Dat e-mailadres lijkt niet te kloppen (of laat het leeg).'); $('#f-mail').closest('.field').classList.add('invalid'); }
  if (!f.privacy) problems.push('Vink het akkoord voor je gegevens aan.');
  if (problems.length) { err.textContent = problems.join(' '); err.hidden = false; $('.invalid input, .invalid textarea', form)?.focus(); return; }
  if (f.botcheck) return;

  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Even versturen…';
  err.hidden = true;
  try {
    // Laatste controle: zijn alle kleuren nog op voorraad?
    try { const k = await fetchJSON('data/kleuren.json'); setData({ kleuren: k.kleuren }); } catch { /* offline: gebruik wat we hebben */ }
    if (!cart.items.every((it) => checkItem(it).ok)) {
      toast('Oei, een kleur is net op geraakt. Pas je mandje even aan.');
      viewCart(); return;
    }
    const nr = orderNumber();
    const { lines, total } = orderSummary(cart.items);
    const message = [
      `Nieuwe bestelling ${nr}`,
      '',
      `Voornaam: ${f.naam.trim()}`,
      `Gsm: ${gsm}`,
      `E-mail: ${email || '-'}`,
      `Overhandiging: ${f.overhandiging?.trim() || '(nog af te spreken)'}`,
      `Opmerking: ${f.opmerking?.trim() || '-'}`,
      '',
      ...lines.map((l) => l.text),
      '',
      `TOTAAL: ${euro(total)}${lines.some((l) => l.sub == null) ? ' + prijs op aanvraag (zelf nog doorgeven)' : ''} (te betalen bij overhandiging: cash of Payconiq)`,
      '',
      '--- Tips en ideeën voor de site ---',
      f.suggesties?.trim() || '-',
    ].join('\n');
    const res = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        access_key: CONFIG.web3formsKey,
        subject: `🛒 Nieuwe bestelling ${nr} – ${total ? euro(total) : 'prijs op aanvraag'} – ${f.naam.trim()}`,
        from_name: S.inst.shopNaam || '3D-shop',
        name: f.naam.trim(),
        phone: gsm,
        message,
        botcheck: false,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) throw new Error(data.message || 'Versturen mislukt');
    // Ook in de privé klantenlijst (Google Sheet) zetten. Mislukt dat, dan staat alles nog in de mail.
    naarKlantenlijst({
      bron: 'website', bestelnr: nr, naam: f.naam.trim(), telefoon: gsm, email,
      opmerking: [f.overhandiging?.trim() && `Overhandiging: ${f.overhandiging.trim()}`, f.opmerking?.trim()].filter(Boolean).join(' | '),
      verkocht: false,
      regels: lines.map((l) => ({ product: l.naam, kleuren: l.cols, aantal: l.aantal, verkoopprijs: l.print, montage: l.montage, productieprijs: l.productie })),
    }).catch((e) => console.warn('Klantenlijst niet bereikt', e));
    sessionStorage.setItem('f3d-laatste-bestelling', JSON.stringify({ nr, naam: f.naam.trim(), total, lines: lines.map(({ naam, aantal, cols, sub }) => ({ naam, aantal, cols, sub })) }));
    cart.clear();
    location.hash = '#/bedankt';
  } catch (e) {
    console.error(e);
    err.textContent = 'Het versturen lukte niet (geen internet?). Probeer het nog eens. Je mandje blijft bewaard.';
    err.hidden = false;
    btn.disabled = false; btn.textContent = 'Opnieuw proberen';
  }
}

/* ================= Bedankt ================= */
function viewThanks() {
  setTitle('Bedankt!');
  let o = null;
  try { o = JSON.parse(sessionStorage.getItem('f3d-laatste-bestelling')); } catch {}
  if (!o) { location.hash = '#/'; return; }
  app.innerHTML = `
    <div class="wrap thanks">
      <span class="big-emoji" style="font-size:64px">🎉</span>
      <h1>Joepie, bedankt ${esc(o.naam)}!</h1>
      <p class="lead">Je bestelling is goed aangekomen. Je bestelnummer:</p>
      <div class="ordernr">${esc(o.nr)}</div>
      <div class="panel summary">
        <h2>Wat je bestelde</h2>
        <ul>${o.lines.map((l) => `<li><b>${l.aantal} × ${esc(l.naam)}</b> (${l.sub == null ? 'prijs op aanvraag' : euro(l.sub)})<br><span class="muted">${esc(l.cols)}</span></li>`).join('')}</ul>
        <div class="total"><span>Totaal</span><span>${euro(o.total)}</span></div>
      </div>
      <h2 style="margin-top:34px">Zo gaat het nu verder</h2>
      <ol class="steps">
        <li class="step"><h3>Berichtje</h3><p>Floris stuurt je een berichtje om je bestelling te bevestigen.</p></li>
        <li class="step"><h3>Printen</h3><p>Je print is klaar binnen ±${dagen()} dagen.</p></li>
        <li class="step"><h3>Afspreken</h3><p>Samen spreken jullie een plek en moment af.</p></li>
        <li class="step"><h3>Betalen</h3><p>Bij de overhandiging: cash of Payconiq. Vermeld je bestelnummer.</p></li>
      </ol>
      <a class="btn alt" href="#/">Terug naar de prints</a>
    </div>`;
  confetti();
}

function confetti() {
  if (reduceMotion) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  const cols = ['#00B3FF', '#FFC93C', '#3B6CFF', '#22C7A9', '#8B5CF6', '#FF8A3D'];
  for (let i = 0; i < 70; i++) {
    const c = document.createElement('i');
    c.style.left = Math.random() * 100 + 'vw';
    c.style.background = cols[i % cols.length];
    c.style.animationDuration = 1.8 + Math.random() * 2 + 's';
    c.style.animationDelay = Math.random() * 0.6 + 's';
    c.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.appendChild(c);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 5000);
}

/* ================= Info & privacy ================= */
function viewInfo() {
  setTitle('Hoe werkt het?');
  const faq = [
    ['Hoe lang duurt het?', `Je print is klaar binnen ±${dagen()} dagen nadat Floris je bestelling bevestigd heeft. Is het extra druk, dan laat hij het je meteen weten.`],
    ['Hoe betaal ik?', 'Pas bij de overhandiging: cash of met Payconiq. Op deze site betaal je niets en geef je geen bankgegevens in.'],
    ['Hoe krijg ik mijn print?', 'Floris geeft hem persoonlijk aan je af. Na je bestelling stuurt hij je een berichtje om een plek en moment af te spreken.'],
    ['Ziet de kleur er echt zo uit?', 'Het voorbeeld is een computerbeeld. Echte kleuren kunnen een tikje anders zijn, door je scherm of het licht. Silk glanst, glitter schittert en glow-in-the-dark licht op in het donker nadat hij wat licht "getankt" heeft.'],
    ['Waarom kan ik mijn lievelingskleur niet kiezen?', 'Je ziet alleen kleuren die Floris nu op voorraad heeft. Staat jouw kleur er niet bij? Zet het in de opmerking bij je bestelling: misschien komt hij binnenkort terug.'],
    ['Kan ik annuleren of terugsturen?', 'Annuleren kan zolang Floris nog niet begonnen is met printen: stuur hem gewoon een berichtje. Omdat elke print speciaal voor jou en in jouw kleuren gemaakt wordt, kan je hem achteraf niet terugsturen (de wet voorziet geen herroepingsrecht voor gepersonaliseerde producten). Is er iets mis door onze fout? Dan zoeken we samen een oplossing.'],
    ['Is het geschikt voor kleine kinderen?', 'De prints zijn decoratie en speelgoed om mee te friemelen, maar niet geschikt voor kinderen jonger dan 3 jaar: er kunnen kleine onderdelen afbreken.'],
  ];
  app.innerHTML = `
    <div class="wrap prose">
      <h1>Hoe werkt het?</h1>
      ${stepsHTML()}
      <h2 style="margin-top:36px">Veelgestelde vragen</h2>
      <div class="faq">${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><div><p>${esc(a)}</p></div></details>`).join('')}</div>
      <p style="margin-top:26px"><a class="btn" href="#/">Bekijk de prints</a></p>
    </div>`;
}

function viewPrivacy() {
  setTitle('Privacy');
  const i = S.inst;
  const contact = i.contactEmail ? `<a href="mailto:${esc(i.contactEmail)}">${esc(i.contactEmail)}</a>` : 'een berichtje naar Floris';
  app.innerHTML = `
    <div class="wrap prose">
      <h1>Privacy</h1>
      <p><b>Kort:</b> we vragen alleen wat nodig is om je bestelling te maken en te overhandigen. Meer niet.</p>
      <h3>Wie?</h3><p>${esc(i.shopNaam)} wordt uitgebaat door ${esc(i.verkoper)} (particulier). Vragen? Stuur ${contact}.</p>
      <h3>Welke gegevens?</h3><p>Je voornaam, je gsm-nummer, je e-mailadres (als je het invult), je voorstel voor de overhandiging, je opmerking, je tips voor de site (als je die geeft) en wat je bestelt.</p>
      <h3>Waarvoor?</h3><p>Alleen om je bestelling af te handelen en de overhandiging af te spreken. We gebruiken je gegevens nooit voor reclame en verkopen ze aan niemand.</p>
      <h3>Hoe?</h3><p>Bij het versturen gaat je bestelling via de dienst Web3Forms als e-mail naar ons. Je naam, contactgegevens en wat je kocht komen ook in onze eigen, afgeschermde klantenlijst (een privé Google Sheet die alleen wij kunnen openen). Ze komen nooit op de website zelf. Andere partijen krijgen je gegevens niet.</p>
      <h3>Hoe lang?</h3><p>We bewaren je gegevens en aankopen tot 2 jaar na je laatste bestelling, zodat we je bij een volgende bestelling vlot verder kunnen helpen. Daarna wissen we ze. Wil je dat we ze eerder wissen? Laat het ons weten.</p>
      <h3>Cookies?</h3><p>Geen cookies en geen tracking. Je mandje wordt enkel in je eigen browser bewaard.</p>
      <h3>Jouw rechten</h3><p>Je mag je gegevens altijd inkijken, laten verbeteren of laten wissen: stuur ${contact}. Niet tevreden? Je kan terecht bij de Gegevensbeschermingsautoriteit (gegevensbeschermingsautoriteit.be).</p>
    </div>`;
}

/* ================= Beheer ================= */
async function viewAdmin() {
  setTitle('Beheer');
  app.innerHTML = `<div class="loading" role="status"><span class="spinner"></span> Beheer laden…</div>`;
  const m = await import('./admin.js');
  cleanup = m.mount(app, { S, setData, esc, euro, toast, CONFIG });
}

/* ================= Start ================= */
async function start() {
  cart.load(); updateBadge();
  try { await loadData(); }
  catch (e) {
    console.error(e);
    app.innerHTML = `<div class="wrap empty"><span class="big-emoji">📡</span><h2>De shop kon niet laden</h2><p class="muted">Controleer je internet en probeer opnieuw.</p><button class="btn" onclick="location.reload()">Opnieuw laden</button></div>`;
    return;
  }
  window.addEventListener('hashchange', route);
  route();
}
start();
