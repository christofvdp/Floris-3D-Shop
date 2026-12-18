// Startpagina (#/): welkom, raster met alle zichtbare prints en "Zo werkt het".
import { esc } from '../../lib/util.js';
import { S, hasPrice, priceText, colorOn, visibleProducts, dagen } from '../data.js';
import { setTitle, tileFor } from '../ui.js';
import { MAKERWORLD_URL } from '../offerte.js';

/** De vier stappen van bestellen tot overhandiging (ook gebruikt op de infopagina). */
export function stepsHTML() {
  return `<ol class="steps">
    <li class="step"><h3>Kies &amp; kleur in</h3><p>Kies een print en geef elk onderdeel jouw favoriete kleur.</p></li>
    <li class="step"><h3>Verstuur je bestelling</h3><p>Vul je voornaam en gsm-nummer in. Betalen hoeft nu nog niet.</p></li>
    <li class="step"><h3>Floris print</h3><p>Laagje per laagje, speciaal voor jou. Klaar binnen ±${dagen()} dagen.</p></li>
    <li class="step"><h3>Overhandiging</h3><p>Je krijgt je print persoonlijk. Betalen kan dan cash of met Payconiq.</p></li>
  </ol>`;
}

export function render(app) {
  setTitle('');
  const i = S.inst;
  let title = esc(i.welkomTitel || 'Welkom!');
  // de naam van de verkoper in de titel krijgt de accentkleur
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
    </section>
    <section class="section wrap offerte-cta" aria-labelledby="mw-h">
      <h2 id="mw-h" class="center">Iets anders in gedachten?</h2>
      <p class="center lead">Snuister rond op MakerWorld, kopieer de link van een model dat je leuk vindt en vraag Floris wat het kost.</p>
      <div class="cta-duo">
        <a class="btn big yellow" href="${MAKERWORLD_URL}" target="_blank" rel="noopener">🔎 Rondsnuisteren op MakerWorld</a>
        <a class="btn big" href="#/offerte">💬 Offerte aanvragen</a>
      </div>
    </section>`;
}

function cardHTML(p, idx) {
  const dots = p.zones.slice(0, 6).map((z) => `<i style="--c:${esc(S.byColor[z.fotokleur]?.hex || '#ccc')}"></i>`).join('');
  const n = p.zones.length;
  return `<a class="card" href="#/p/${encodeURIComponent(p.id)}" style="--tile:${tileFor(idx)};animation-delay:${Math.min(idx, 8) * 60}ms">
    <span class="price-tag ${hasPrice(p) ? '' : 'ask'}">${priceText(p)}</span>
    <div class="card-img"><img src="${esc(p.foto)}" alt="${esc(p.naam)}" loading="lazy" width="600" height="600"></div>
    <div class="card-body">
      <h3 class="card-title">${esc(p.naam)}</h3>
      <div class="card-meta"><span class="dots" aria-hidden="true">${dots}</span> ${colorOn(p) ? `${n} ${n === 1 ? 'onderdeel' : 'onderdelen'} om in te kleuren` : 'in de kleuren van de foto'}</div>
      <span class="card-cta">${colorOn(p) ? 'Kies je kleuren' : 'Bekijk'}</span>
    </div>
  </a>`;
}
