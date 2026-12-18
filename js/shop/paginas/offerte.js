// Offerte aanvragen (#/offerte): de bezoeker plakt de link van een model dat hij op MakerWorld vond,
// stelt zijn vragen en laat gsm-nummer en e-mailadres achter. Floris krijgt alles per mail (geen prijs voor de klant).
import { $, $$, esc } from '../../lib/util.js';
import { normalizePhone } from '../bestelling.js';
import { checkModelLink, sendQuote, MAKERWORLD_URL } from '../offerte.js';
import { setTitle } from '../ui.js';

export function render(app, { isCurrent = () => true } = {}) {
  setTitle('Offerte aanvragen');
  app.innerHTML = `
    <div class="wrap offerte">
      <h1>Offerte aanvragen</h1>
      <p class="lead">Iets leuks gevonden op MakerWorld? Plak hier de link. Floris bekijkt het model en laat je weten wat het kost.</p>
      <p><a class="btn alt small" href="${MAKERWORLD_URL}" target="_blank" rel="noopener">🔎 Rondsnuisteren op MakerWorld</a></p>
      <form class="panel" novalidate>
        <div class="field"><label for="o-link">Link naar het model <span class="hint">kopieer het adres van de pagina op MakerWorld</span></label>
          <input id="o-link" name="link" type="url" inputmode="url" autocomplete="off" placeholder="https://makerworld.com/nl/models/…" required maxlength="500"></div>
        <div class="field"><label for="o-vragen">Je vragen en opmerkingen <span class="hint">(niet verplicht) Bv. welke kleur, hoe groot, hoeveel stuks?</span></label>
          <textarea id="o-vragen" name="vragen" maxlength="1500"></textarea></div>
        <div class="field"><label for="o-naam">Je voornaam <span class="hint">(niet verplicht)</span></label>
          <input id="o-naam" name="naam" type="text" autocomplete="given-name" maxlength="60"></div>
        <div class="field"><label for="o-gsm">Je gsm-nummer</label>
          <input id="o-gsm" name="gsm" type="tel" inputmode="tel" autocomplete="tel" placeholder="0470 12 34 56" required maxlength="20"></div>
        <div class="field"><label for="o-mail">Je e-mailadres</label>
          <input id="o-mail" name="email" type="email" inputmode="email" autocomplete="email" required maxlength="120"></div>
        <label class="hp" aria-hidden="true">Niet invullen <input type="checkbox" name="botcheck" tabindex="-1"></label>
        <label class="check"><input type="checkbox" name="privacy" required> <span>Ik ga akkoord dat mijn gsm-nummer en e-mailadres gebruikt worden om mij een prijs te bezorgen (<a href="#/privacy" target="_blank">privacy</a>).</span></label>
        <p class="err" data-formerr hidden></p>
        <button class="btn big wide" type="submit">Offerte aanvragen</button>
        <p class="note" style="margin:14px 0 0">💶 Een offerte is gratis en verplicht je tot niets.</p>
      </form>
    </div>`;
  const form = $('form', app);
  const onSubmit = (e) => { e.preventDefault(); submitQuote(form, app, isCurrent); };
  form.addEventListener('submit', onSubmit);
  return () => form.removeEventListener('submit', onSubmit);
}

async function submitQuote(form, app, isCurrent) {
  const err = $('[data-formerr]', form);
  const btn = $('button[type=submit]', form);
  if (btn.disabled) return; // al bezig met versturen
  const f = Object.fromEntries(new FormData(form));
  const invalid = (id) => $(id, form).closest('.field').classList.add('invalid');
  $$('.field', form).forEach((x) => x.classList.remove('invalid'));
  const problems = [];
  const link = checkModelLink(f.link);
  if (!link.ok) { problems.push('Plak de volledige link naar het model (die begint met https://).'); invalid('#o-link'); }
  const gsm = normalizePhone(f.gsm);
  if (!gsm) { problems.push('Vul een geldig gsm-nummer in, bv. 0470 12 34 56.'); invalid('#o-gsm'); }
  const email = (f.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { problems.push('Vul een geldig e-mailadres in.'); invalid('#o-mail'); }
  if (!f.privacy) problems.push('Vink het akkoord voor je gegevens aan.');
  if (problems.length) { err.textContent = problems.join(' '); err.hidden = false; $('.invalid input, .invalid textarea', form)?.focus(); return; }
  if (f.botcheck) return; // honeypot: een robot vulde het verborgen vakje in

  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Even versturen…';
  err.hidden = true;
  try {
    const { nr } = await sendQuote({ link: link.link, vragen: (f.vragen || '').trim(), naam: (f.naam || '').trim(), gsm, email });
    if (!isCurrent()) return; // intussen naar een andere pagina gegaan
    app.innerHTML = `
      <div class="wrap thanks">
        <span class="big-emoji" style="font-size:64px">📬</span>
        <h1>Je aanvraag is verstuurd!</h1>
        <p class="lead">Floris bekijkt het model en laat je zo snel mogelijk weten wat het kost. Je aanvraagnummer:</p>
        <div class="ordernr">${esc(nr)}</div>
        <p class="muted" style="word-break:break-all">${esc(link.link)}</p>
        <p style="margin-top:26px"><a class="btn alt" href="#/">Terug naar de prints</a></p>
      </div>`;
    window.scrollTo({ top: 0 });
  } catch (e) {
    console.error(e);
    if (!isCurrent()) return;
    err.textContent = 'Het versturen lukte niet (geen internet?). Probeer het nog eens.';
    err.hidden = false;
    btn.disabled = false; btn.textContent = 'Opnieuw proberen';
  }
}
