// Startpunt van de site (geladen door index.html): gegevens laden en de juiste pagina tonen.
//
// De site is één pagina; het stuk na # in het adres bepaalt wat je ziet:
//   #/                 startpagina met alle prints        → shop/paginas/home.js
//   #/p/<id>[?item=k]  productpagina (of mandje-regel k)  → shop/paginas/product.js
//   #/mandje           mandje en bestelformulier          → shop/paginas/mandje.js
//   #/bedankt          bevestiging na het bestellen       → shop/paginas/bedankt.js
//   #/offerte          offerte vragen voor een MakerWorld-model → shop/paginas/offerte.js
//   #/info, #/privacy  uitleg en privacyverklaring        → shop/paginas/info.js
//   #/beheer           beheer voor Floris (apart geladen) → beheer/index.js
//
// Elke pagina is een functie render(app, { params, isCurrent }) die de inhoud van <main id="app"> tekent.
// Ze mag een opruimfunctie teruggeven (luisteraars weghalen); die wordt opgeroepen bij de volgende pagina.
import { $, esc } from './lib/util.js';
import { loadData } from './shop/data.js';
import { cart } from './shop/mandje.js';
import { updateBadge, setTitle } from './shop/ui.js';
import * as home from './shop/paginas/home.js';
import * as product from './shop/paginas/product.js';
import * as mandje from './shop/paginas/mandje.js';
import * as bedankt from './shop/paginas/bedankt.js';
import * as offerte from './shop/paginas/offerte.js';
import { renderInfo, renderPrivacy } from './shop/paginas/info.js';

const app = $('#app');
let cleanup = null; // opruimfunctie van de huidige pagina
let navId = 0;      // telt elke navigatie, zodat een trage pagina weet dat er intussen een andere geopend is

/** Het beheer wordt pas geladen als iemand #/beheer opent (bezoekers downloaden het dus niet). */
async function beheer(el) {
  setTitle('Beheer');
  el.innerHTML = `<div class="loading" role="status"><span class="spinner"></span> Beheer laden…</div>`;
  return (await import('./beheer/index.js')).mount(el);
}

/** Pad uit het adres halen: '#/p/zwaard?item=x' → { parts: ['p','zwaard'], params: {item:'x'} } */
function parseHash() {
  const [path, query] = (location.hash.slice(1) || '/').split('?');
  const parts = path.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  return { parts, params: Object.fromEntries(new URLSearchParams(query || '')) };
}

function pageFor(parts) {
  switch (parts[0]) {
    case 'p': return parts[1] ? product.render : home.render;
    case 'mandje': return mandje.render;
    case 'bedankt': return bedankt.render;
    case 'offerte': return offerte.render;
    case 'info': return renderInfo;
    case 'privacy': return renderPrivacy;
    case 'beheer': return beheer;
    default: return home.render;
  }
}

async function route() {
  if (cleanup) { cleanup(); cleanup = null; }
  const id = ++navId;
  const isCurrent = () => id === navId;
  const { parts, params } = parseHash();
  if (parts[0] === 'p') params.id = parts[1];
  window.scrollTo({ top: 0 });
  try {
    const done = await pageFor(parts)(app, { params, isCurrent });
    if (typeof done === 'function') { if (isCurrent()) cleanup = done; else done(); }
  } catch (e) {
    console.error(e);
    if (isCurrent()) app.innerHTML = `<div class="wrap empty"><span class="big-emoji">🛠️</span><h2>Oeps, hier liep iets mis</h2><p class="muted">${esc(e.message)}</p><a class="btn" href="#/">Terug naar de prints</a></div>`;
  }
  if (parts[0] && isCurrent()) app.focus({ preventScroll: true });
}

async function start() {
  cart.load(); updateBadge(cart.count());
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
