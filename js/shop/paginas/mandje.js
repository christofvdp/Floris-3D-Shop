// Mandje (#/mandje): de regels met aantallen en prijzen, en het formulier om de bestelling te versturen.
import { $, $$, esc, euro } from '../../lib/util.js';
import { choicesFor } from '../../lib/recolor.js';
import { S, hasPrice, colorOn, getRecolorer, setData, fetchJSON } from '../data.js';
import { cart, checkItem, linePrice, montageText, MAX_AANTAL } from '../mandje.js';
import { normalizePhone, sendOrder, LAST_ORDER_KEY } from '../bestelling.js';
import { toast, setTitle, tileFor } from '../ui.js';

export function render(app) {
  /** De hele pagina (opnieuw) tekenen, bv. na + of − of als een kleur net op is. */
  const draw = () => {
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
        ${formHTML(allOk)}
      </div>
    </div>`;

    renderThumbs(app, rows);
    const form = $('form', app);
    form.addEventListener('submit', (e) => { e.preventDefault(); submitOrder(form, draw); });
  };

  // + / − / verwijderen (één luisteraar, ook na opnieuw tekenen)
  const onClick = (e) => {
    const b = e.target.closest('[data-ci]');
    if (!b) return;
    const it = cart.items.find((i) => i.key === b.closest('.ci').dataset.key);
    if (!it) return;
    if (b.dataset.ci === 'min') it.aantal = Math.max(1, it.aantal - 1);
    if (b.dataset.ci === 'plus') it.aantal = Math.min(MAX_AANTAL, it.aantal + 1);
    if (b.dataset.ci === 'del') cart.items = cart.items.filter((i) => i !== it);
    cart.save();
    draw();
  };

  draw();
  app.addEventListener('click', onClick);
  return () => app.removeEventListener('click', onClick);
}

function formHTML(allOk) {
  return `<form class="panel" novalidate>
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
        </form>`;
}

function cartRowHTML({ it, p, ok, gone, msg }, i) {
  if (gone) return `<li class="ci" data-key="${it.key}"><div class="ph"></div><div><h3>Verdwenen print</h3><p class="warn">${esc(msg)}</p><div class="ci-actions"><button class="linkbtn" data-ci="del" type="button">Verwijderen</button></div></div></li>`;
  const cols = !colorOn(p) ? '<span>Kleuren zoals op de foto</span>' : p.zones.map((z) => { const k = S.byColor[it.kleuren[z.id]]; return `<span><i style="--c:${esc(k?.hex || '#ccc')}"></i>${esc(z.naam)}: ${esc(k?.naam || '?')}</span>`; }).join('');
  const lp = linePrice(it, p);
  const prijs = lp.print == null ? 'op aanvraag' + (lp.montage ? ' + ' + euro(lp.montage) : '') : euro(lp.totaal);
  return `<li class="ci" data-key="${it.key}" style="--tile:${tileFor(i)}">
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
        <span class="ci-price">${prijs}</span>
      </div>
      <div class="ci-actions"><a href="#/p/${encodeURIComponent(p.id)}?item=${it.key}">${p.montage ? 'Aanpassen' : 'Kleuren aanpassen'}</a><button class="linkbtn" data-ci="del" type="button">Verwijderen</button></div>
    </div>
  </li>`;
}

/** Kleine ingekleurde fotootjes bij elke regel (niet essentieel: fouten worden genegeerd). */
async function renderThumbs(app, rows) {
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

/** Formulier controleren en de bestelling versturen. `redraw` tekent het mandje opnieuw (bv. als een kleur net op is). */
async function submitOrder(form, redraw) {
  const err = $('[data-formerr]', form);
  const btn = $('button[type=submit]', form);
  const f = Object.fromEntries(new FormData(form));
  const invalid = (id) => $(id, form).closest('.field').classList.add('invalid');
  $$('.field', form).forEach((x) => x.classList.remove('invalid'));
  const problems = [];
  if (!f.naam?.trim()) { problems.push('Vul je voornaam in.'); invalid('#f-naam'); }
  const gsm = normalizePhone(f.gsm);
  if (!gsm) { problems.push('Vul een geldig gsm-nummer in, bv. 0470 12 34 56.'); invalid('#f-gsm'); }
  const email = (f.email || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { problems.push('Dat e-mailadres lijkt niet te kloppen (of laat het leeg).'); invalid('#f-mail'); }
  if (!f.privacy) problems.push('Vink het akkoord voor je gegevens aan.');
  if (problems.length) { err.textContent = problems.join(' '); err.hidden = false; $('.invalid input, .invalid textarea', form)?.focus(); return; }
  if (f.botcheck) return; // honeypot: een robot vulde het verborgen vakje in

  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Even versturen…';
  err.hidden = true;
  try {
    // Laatste controle: zijn alle kleuren nog op voorraad?
    try { const k = await fetchJSON('data/kleuren.json'); setData({ kleuren: k.kleuren }); } catch { /* offline: gebruik wat we hebben */ }
    if (!cart.items.every((it) => checkItem(it).ok)) {
      toast('Oei, een kleur is net op geraakt. Pas je mandje even aan.');
      redraw(); return;
    }
    const klant = {
      naam: f.naam.trim(), gsm, email,
      overhandiging: f.overhandiging?.trim() || '', opmerking: f.opmerking?.trim() || '', suggesties: f.suggesties?.trim() || '',
    };
    const { nr, total, lines } = await sendOrder(cart.items, klant);
    sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify({ nr, naam: klant.naam, total, lines: lines.map(({ naam, aantal, cols, sub }) => ({ naam, aantal, cols, sub })) }));
    cart.clear();
    location.hash = '#/bedankt';
  } catch (e) {
    console.error(e);
    err.textContent = 'Het versturen lukte niet (geen internet?). Probeer het nog eens. Je mandje blijft bewaard.';
    err.hidden = false;
    btn.disabled = false; btn.textContent = 'Opnieuw proberen';
  }
}
