// Bedankpagina (#/bedankt): bestelnummer en overzicht van de bestelling die net verstuurd is.
// De gegevens komen uit sessionStorage; zonder bestelling ga je terug naar de start.
import { esc, euro } from '../../lib/util.js';
import { dagen } from '../data.js';
import { LAST_ORDER_KEY } from '../bestelling.js';
import { totalText } from '../mandje.js';
import { setTitle, confetti } from '../ui.js';

export function render(app) {
  setTitle('Bedankt!');
  let o = null;
  try { o = JSON.parse(sessionStorage.getItem(LAST_ORDER_KEY)); } catch { /* geen of kapotte gegevens */ }
  if (!o) { location.hash = '#/'; return; }
  app.innerHTML = `
    <div class="wrap thanks">
      <span class="big-emoji" style="font-size:64px">🎉</span>
      <h1>Joepie, bedankt ${esc(o.naam)}!</h1>
      <p class="lead">Je bestelling is goed aangekomen. Je bestelnummer:</p>
      <div class="ordernr">${esc(o.nr)}</div>
      ${o.mail ? '<p class="muted">Je krijgt ook een bevestigingsmail met een foto van je print in jouw kleuren. Niets gezien? Kijk even bij je spam.</p>' : ''}
      <div class="panel summary">
        <h2>Wat je bestelde</h2>
        <ul>${o.lines.map((l) => `<li><b>${l.aantal} × ${esc(l.naam)}</b> (${l.sub == null ? 'prijs op aanvraag' : euro(l.sub)})<br><span class="muted">${esc(l.cols)}</span></li>`).join('')}</ul>
        <div class="total"><span>Totaal</span><span>${totalText(o.total, o.lines.some((l) => l.sub == null))}</span></div>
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
