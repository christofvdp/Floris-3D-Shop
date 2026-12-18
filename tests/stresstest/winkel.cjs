// Stresstest van de winkel (Playwright): elke pagina onder moeilijke omstandigheden.
// Externe diensten (Web3Forms, Google) worden nagebootst: er vertrekt niets echt.
// Starten: npm run stresstest (zie tests/README.md).
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/';
const results = [];
const log = (name, ok, info = '') => { results.push({ name, ok, info }); console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${info ? ' — ' + info : ''}`); };

async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext(opts.ctx || {});
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push('console: ' + m.text()); });
  page.w3 = [];
  page.sheet = [];
  await page.route('https://api.web3forms.com/**', async (r) => {
    page.w3.push(JSON.parse(r.request().postData()));
    const mode = page.w3mode || 'ok';
    if (mode === 'ok') return r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' });
    if (mode === 'fail') return r.fulfill({ status: 500, contentType: 'application/json', body: '{"success":false,"message":"boom"}' });
    if (mode === 'slow') { await new Promise((res) => setTimeout(res, 1500)); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }); }
    return r.abort();
  });
  await page.route('https://script.google.com/**', (r) => { page.sheet.push(r.request().postData()); return page.sheetFail ? r.abort() : r.fulfill({ status: 200, body: 'ok' }); });
  if (opts.slowImages) await page.route(/\.(webp|png)(\?.*)?$/, async (r) => { const url = r.request().url(); const d = opts.slowImages(url); if (d) await new Promise((res) => setTimeout(res, d)); return r.continue(); });
  return page;
}

(async () => {
  const browser = await chromium.launch();

  // 1. Alle pagina's laden zonder fouten
  {
    const page = await newPage(browser);
    await page.goto(BASE);
    await page.waitForSelector('.card');
    const n = await page.$$eval('.card', (c) => c.length);
    for (const h of ['#/info', '#/privacy', '#/mandje', '#/bedankt', '#/p/bestaatniet', '#/p/%E0%A4%A', '#/onzin/x/y']) {
      await page.evaluate((h) => (location.hash = h), h);
      await page.waitForTimeout(250);
    }
    log('Alle pagina\'s laden, rare adressen', page.errors.length === 0, `${n} kaarten; fouten: ${page.errors.join(' | ')}`);
    await page.context().close();
  }

  // 2. Elke productpagina openen, elke kleur aanklikken, "Verras me" 30x
  {
    const page = await newPage(browser);
    await page.goto(BASE);
    await page.waitForSelector('.card');
    const ids = await page.$$eval('.card', (c) => c.map((a) => a.getAttribute('href')));
    for (const href of ids) {
      await page.evaluate((h) => (location.hash = h), href);
      await page.waitForSelector('.pdp');
      await page.waitForTimeout(300);
      for (const sw of await page.$$('.sw')) await sw.click();
      const rnd = await page.$('[data-act="random"]');
      if (await rnd.isVisible()) for (let i = 0; i < 30; i++) await rnd.click();
      // spam + en − (max 20)
      for (let i = 0; i < 40; i++) await page.click('[data-q="1"]');
      const q = await page.textContent('.qty output');
      if (q !== '20') page.errors.push(`${href}: aantal ${q} i.p.v. 20`);
      await page.click('[data-act="add"]');
    }
    const cnt = await page.textContent('[data-cartcount]');
    log('Alle prints: kleuren, Verras me, aantal-limiet, in mandje', page.errors.length === 0, `badge ${cnt}; fouten: ${page.errors.join(' | ')}`);
    await page.context().close();
  }

  // 3. Race: print A laadt traag, intussen naar print B → klik "In mijn mandje" op B mag alleen B toevoegen
  {
    const page = await newPage(browser, { slowImages: (u) => (u.includes('gsm') ? 1500 : 0) });
    await page.goto(BASE);
    await page.waitForSelector('.card');
    await page.evaluate(() => (location.hash = '#/p/gsm'));
    await page.waitForTimeout(100);
    await page.evaluate(() => (location.hash = '#/p/tissue'));
    await page.waitForTimeout(2500);
    await page.click('[data-act="add"]');
    await page.waitForTimeout(200);
    const items = await page.evaluate(() => JSON.parse(localStorage.getItem('f3d-mandje-v1')).map((i) => i.productId));
    log('Snel wisselen tussen prints: enkel de juiste print in mandje', items.length === 1 && items[0] === 'tissue', `mandje: ${JSON.stringify(items)}`);
    await page.context().close();
  }

  // 4. Alle kleuren op: "Verras me" en "Origineel"
  {
    const page = await newPage(browser);
    await page.route('**/data/kleuren.json*', async (r) => {
      const res = await r.fetch(); const j = await res.json();
      j.kleuren.forEach((k) => (k.voorraad = false));
      r.fulfill({ response: res, json: j });
    });
    await page.goto(BASE + '#/p/gsm');
    await page.waitForSelector('.pdp');
    await page.waitForTimeout(500);
    const vis = await page.isVisible('[data-act="random"]');
    if (vis) { await page.click('[data-act="random"]'); await page.click('[data-act="reset"]'); }
    log('Geen enkele kleur op voorraad: knoppen crashen niet', page.errors.length === 0, `Verras-me zichtbaar: ${vis}; fouten: ${page.errors.join(' | ')}`);
    await page.context().close();
  }

  // 5. Kapot of oud mandje in localStorage
  for (const [label, val] of [['geen JSON', '{kapot'], ['object i.p.v. lijst', '{"a":1}'], ['item zonder kleuren', '[{"key":"x","productId":"gsm","aantal":1}]'], ['onbestaande print', '[{"key":"y","productId":"weg","kleuren":{},"aantal":2}]'], ['aantal als tekst', '[{"key":"z","productId":"tissue","kleuren":{},"aantal":"3"}]']]) {
    const page = await newPage(browser);
    await page.addInitScript((v) => { if (!sessionStorage.getItem('done')) { localStorage.setItem('f3d-mandje-v1', v); sessionStorage.setItem('done', 1); } }, val);
    await page.goto(BASE + '#/mandje');
    await page.waitForTimeout(800);
    const txt = (await page.textContent('#app')).slice(0, 80).replace(/\s+/g, ' ');
    const broken = /Oeps|liep iets mis/.test(txt);
    log(`Kapot mandje (${label}) blokkeert de shop niet`, page.errors.length === 0 && !broken, `${txt}; fouten: ${page.errors.join(' | ')}`);
    await page.context().close();
  }

  // 6. Bestellen: validatie gsm-nummers
  {
    const page = await newPage(browser);
    await page.goto(BASE + '#/p/tissue');
    await page.waitForSelector('[data-act="add"]');
    await page.click('[data-act="add"]');
    const cases = [['0470 12 34 56', true], ['+32 470/12.34.56', true], ['0032470123456', true], ['047012345', false], ['abc', false], ['+31612345678', true], ['', false], ['02 123 45 67', false]];
    const bad = [];
    for (const [v, ok] of cases) {
      const r = await page.evaluate(async (v) => (await import('./js/shop/bestelling.js')).normalizePhone(v), v);
      if (!!r !== ok) bad.push(`${v} → ${r}`);
    }
    log('Gsm-nummer controle', bad.length === 0, bad.join(', ') || 'Belgisch vast nummer wordt geweigerd (zo bedoeld)');
    await page.context().close();
  }

  // 7. Bestellen: dubbelklik, mislukte mail, geen internet, mislukte Sheet, extreme invoer
  {
    const page = await newPage(browser);
    await page.goto(BASE + '#/p/tissue');
    await page.waitForSelector('[data-act="add"]');
    await page.click('[data-act="add"]');
    await page.evaluate(() => (location.hash = '#/mandje'));
    await page.waitForSelector('form');
    const fill = async () => {
      await page.fill('#f-naam', '<img src=x onerror=alert(1)> "Jan" =SUM(A1)');
      await page.fill('#f-gsm', '0470 12 34 56');
      await page.fill('#f-opm', 'x'.repeat(5000));
      await page.check('input[name="privacy"]');
    };
    await fill();
    page.w3mode = 'fail';
    await page.click('button[type=submit]');
    await page.waitForTimeout(600);
    const err1 = await page.isVisible('[data-formerr]');
    page.w3mode = 'abort';
    await page.click('button[type=submit]');
    await page.waitForTimeout(600);
    const stillCart = await page.evaluate(() => JSON.parse(localStorage.getItem('f3d-mandje-v1')).length);
    page.w3mode = 'slow'; page.sheetFail = true;
    const before = page.w3.length;
    await page.click('button[type=submit]');
    await page.click('button[type=submit]', { force: true, timeout: 500 }).catch(() => {});
    await page.click('button[type=submit]', { force: true, timeout: 500 }).catch(() => {});
    await page.waitForTimeout(2500);
    const sent = page.w3.length - before;
    const onThanks = await page.evaluate(() => location.hash);
    const msg = page.w3[page.w3.length - 1].message;
    const alerts = page.errors.filter((e) => !/Klantenlijst|ERR_FAILED|Failed to load resource|boom|Failed to fetch/.test(e));
    log('Bestellen: foutmelding bij mislukte mail en zonder internet, mandje blijft', err1 && stillCart === 1, '');
    log('Bestellen: dubbelklik verstuurt maar één bestelling', sent === 1, `verstuurd: ${sent}`);
    log('Bestellen: mislukte klantenlijst houdt bedankpagina niet tegen', onThanks === '#/bedankt', onThanks);
    log('Bestellen: lange opmerking wordt ingekort (maxlength)', !msg.includes('x'.repeat(601)), `lengte bericht ${msg.length}`);
    const thanksTotal = await page.textContent('.thanks .total');
    log('Bedankpagina zonder JS-fouten (naam met HTML wordt veilig getoond)', alerts.length === 0, `${thanksTotal.replace(/\s+/g, ' ')}; ${alerts.join(' | ')}`);
    await page.context().close();
  }

  // 8. Bedankpagina met enkel "prijs op aanvraag"
  {
    const page = await newPage(browser);
    await page.goto(BASE + '#/p/gsm');
    await page.waitForSelector('[data-act="add"]');
    await page.click('[data-act="add"]');
    await page.evaluate(() => (location.hash = '#/mandje'));
    await page.waitForSelector('form');
    const cartTotal = await page.textContent('[data-total]');
    await page.fill('#f-naam', 'Test'); await page.fill('#f-gsm', '0470123456'); await page.check('input[name="privacy"]');
    await page.click('button[type=submit]');
    await page.waitForSelector('.thanks');
    const t = (await page.textContent('.thanks .total')).replace(/\s+/g, ' ');
    log('Bedankpagina toont "op aanvraag" i.p.v. € 0,00', !/0,00/.test(t), `mandje: "${cartTotal}", bedankt: "${t}"`);
    await page.context().close();
  }

  // 9. Kleur raakt op tussen mandje en versturen
  {
    const page = await newPage(browser);
    await page.goto(BASE + '#/p/gsm');
    await page.waitForSelector('[data-act="add"]');
    await page.click('[data-act="add"]');
    const kleur = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('f3d-mandje-v1'))[0].kleuren)[0]);
    await page.evaluate(() => (location.hash = '#/mandje'));
    await page.waitForSelector('form');
    await page.route('**/data/kleuren.json*', async (r) => { const res = await r.fetch(); const j = await res.json(); j.kleuren.forEach((k) => { if (k.id === kleur) k.voorraad = false; }); r.fulfill({ response: res, json: j }); });
    await page.fill('#f-naam', 'Test'); await page.fill('#f-gsm', '0470123456'); await page.check('input[name="privacy"]');
    await page.click('button[type=submit]');
    await page.waitForTimeout(800);
    const disabled = await page.isDisabled('button[type=submit]');
    log('Kleur net op bij versturen: bestelling tegengehouden', page.w3.length === 0 && disabled, `mails: ${page.w3.length}`);
    await page.context().close();
  }

  // 10. Gsm-scherm, mini-voorbeeld, geen horizontale scroll
  {
    const page = await newPage(browser, { ctx: { viewport: { width: 360, height: 740 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } });
    const over = [];
    for (const h of ['#/', '#/p/tissue', '#/mandje', '#/info', '#/privacy', '#/beheer']) {
      await page.goto(BASE + h); await page.waitForTimeout(700);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      if (sw > 361) over.push(`${h}: ${sw}px`);
    }
    log('Smal gsm-scherm (360 px): geen zijwaarts scrollen', over.length === 0, over.join(', '));
    await page.context().close();
  }

  // 11. Mandje: 20 regels, +/− spammen, verwijderen
  {
    const page = await newPage(browser);
    await page.goto(BASE);
    await page.waitForSelector('.card');
    await page.evaluate(async () => {
      const { cart } = await import('./js/shop/mandje.js');
      for (let i = 0; i < 20; i++) cart.add(i % 2 ? 'tissue' : 'gsm', { 1: 'x' + i }, 1);
    });
    await page.evaluate(() => (location.hash = '#/mandje'));
    await page.waitForSelector('.ci');
    const t0 = Date.now();
    for (let i = 0; i < 30; i++) await page.click('.ci [data-ci="plus"]');
    for (let i = 0; i < 10; i++) await page.click('.ci [data-ci="del"]');
    const left = await page.$$eval('.ci', (c) => c.length);
    log('Mandje met 20 regels: snel klikken en verwijderen', page.errors.length === 0 && left === 10, `${left} regels over, ${Date.now() - t0} ms`);
    await page.context().close();
  }

  // 12. Offerte aanvragen: knoppen onderaan, foute invoer, mislukte mail, dubbelklik, geen klantenlijst
  {
    const page = await newPage(browser);
    await page.goto(BASE);
    await page.waitForSelector('.card');
    const mw = await page.getAttribute('.cta-duo a[href^="https://makerworld.com"]', 'target');
    await page.click('.cta-duo a[href="#/offerte"]');
    await page.waitForSelector('#o-link');
    await page.click('button[type=submit]');
    const leeg = await page.$$eval('.field.invalid', (f) => f.length);
    await page.fill('#o-link', 'makerworld.com/nl/models/1');
    await page.fill('#o-gsm', '0470 12 34 56');
    await page.fill('#o-mail', 'klant@voorbeeld.be');
    await page.check('input[name=privacy]');
    await page.click('button[type=submit]');
    const linkFout = await page.$$eval('.field.invalid', (f) => f.map((x) => x.querySelector('input').id));
    await page.fill('#o-link', 'https://makerworld.com/nl/models/123-draak');
    await page.fill('#o-vragen', '<b>In het blauw?</b> & 2 stuks');
    page.w3mode = 'fail';
    await page.click('button[type=submit]');
    await page.waitForSelector('[data-formerr]:not([hidden])');
    page.w3mode = 'slow';
    await page.dblclick('button[type=submit]');
    await page.waitForSelector('.thanks .ordernr', { timeout: 5000 });
    const nr = await page.textContent('.ordernr');
    const last = page.w3[page.w3.length - 1];
    const ok = mw === '_blank' && leeg === 3 && linkFout.join() === 'o-link' && page.w3.length === 2 && page.sheet.length === 0
      && /^O\d{6}-/.test(nr) && last.email === 'klant@voorbeeld.be' && last.phone === '0470123456'
      && last.message.includes('https://makerworld.com/nl/models/123-draak') && last.message.includes('<b>In het blauw?</b> & 2 stuks')
      && !(await page.$('.thanks b')) && page.errors.filter((e) => !/500|boom/.test(e)).length === 0;
    log('Offerte aanvragen via MakerWorld-link', ok, `${nr}; ${page.w3.length} mails, ${page.sheet.length} naar Sheet; leeg=${leeg}, linkFout=${linkFout}; fouten: ${page.errors.join(' | ')}`);
    await page.context().close();
  }

  await browser.close();
  const fails = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - fails}/${results.length} geslaagd`);
  process.exitCode = fails ? 1 : 0;
})();
