// Stresstest van het beheer (Playwright) met een nagebootste GitHub-API: er wordt niets echt opgeslagen.
// Starten: npm run stresstest (zie tests/README.md).
const { chromium } = require('playwright');
const fs = require('fs');
const crypto = require('crypto');
const gitSha = (buf) => crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${buf.length}\0`), Buffer.from(buf)])).digest('hex');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8765/';
const REPO = path.resolve(__dirname, '../..');
const HERE = path.join(__dirname, 'bestanden');
const results = [];
const log = (name, ok, info = '') => { results.push({ name, ok, info }); console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${info ? ' — ' + info : ''}`); };

/** Nagebootste GitHub: bestanden komen van schijf, commits blijven in het geheugen. */
function mockGitHub(page, opts = {}) {
  const gh = { files: {}, commits: [], blobs: {}, trees: {}, head: 'c0', calls: [], failPatch: 0, inbox: opts.inbox || [] };
  const read = (p) => gh.files[p] ?? (fs.existsSync(path.join(REPO, p)) ? fs.readFileSync(path.join(REPO, p)) : null);
  let n = 0;
  page.route('https://api.github.com/**', async (r) => {
    const req = r.request();
    const url = new URL(req.url());
    const auth = req.headers()['authorization'];
    const p = url.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, '');
    gh.calls.push(`${req.method()} ${p}`);
    if (auth !== 'Bearer github_pat_GOED') return r.fulfill({ status: 401, json: { message: 'Bad credentials' } });
    if (opts.delay) await new Promise((res) => setTimeout(res, opts.delay));
    if (req.method() === 'GET' && p === '') return r.fulfill({ json: { full_name: 'x/y' } });
    if (req.method() === 'GET' && p.startsWith('/contents/')) {
      const f = decodeURIComponent(p.slice(10));
      if (f === 'data') return r.fulfill({ json: ['kleuren.json', 'producten.json', 'instellingen.json'].map((n) => ({ type: 'file', name: n, path: 'data/' + n, sha: gitSha(read('data/' + n)) })) });
      if (f === 'img/inbox') return gh.inbox.length ? r.fulfill({ json: gh.inbox.map((x) => ({ type: 'file', name: path.basename(x), path: x })) }) : r.fulfill({ status: 404, json: { message: 'Not Found' } });
      const b = read(f) ?? (gh.inbox.includes(f) ? fs.readFileSync(path.join(HERE, 'foto.jpg')) : null);
      if (!b) return r.fulfill({ status: 404, json: { message: 'Not Found' } });
      if ((req.headers()['accept'] || '').includes('raw')) return r.fulfill({ body: b });
      return r.fulfill({ json: { content: Buffer.from(b).toString('base64') } });
    }
    if (p.startsWith('/git/ref/heads/')) return r.fulfill({ json: { object: { sha: gh.head } } });
    if (p.startsWith('/git/commits/') && req.method() === 'GET') return r.fulfill({ json: { tree: { sha: 't-' + p.split('/').pop() } } });
    if (p === '/git/blobs') { const bl = req.postDataJSON(); const sha = gitSha(bl.encoding === 'base64' ? Buffer.from(bl.content, 'base64') : Buffer.from(bl.content, 'utf8')); gh.blobs[sha] = bl; return r.fulfill({ status: 201, json: { sha } }); }
    if (p === '/git/trees') { const sha = 't' + n++; gh.trees[sha] = req.postDataJSON(); return r.fulfill({ status: 201, json: { sha } }); }
    if (p === '/git/commits') { const sha = 'c' + n++; gh.commits.push({ sha, ...req.postDataJSON() }); return r.fulfill({ status: 201, json: { sha } }); }
    if (p.startsWith('/git/refs/heads/') && req.method() === 'PATCH') {
      if (gh.failPatch > 0) { gh.failPatch--; return r.fulfill({ status: 422, json: { message: 'Update is not a fast forward' } }); }
      const c = gh.commits.find((x) => x.sha === req.postDataJSON().sha);
      for (const t of gh.trees[c.tree].tree) {
        if (t.sha === null) { gh.files[t.path] = null; continue; }
        const bl = gh.blobs[t.sha];
        gh.files[t.path] = bl.encoding === 'base64' ? Buffer.from(bl.content, 'base64') : Buffer.from(bl.content, 'utf8');
      }
      gh.head = c.sha; gh.lastTree = gh.trees[c.tree].tree; gh.lastMsg = c.message;
      return r.fulfill({ json: { object: { sha: c.sha } } });
    }
    return r.fulfill({ status: 404, json: { message: 'onbekend in mock: ' + p } });
  });
  return gh;
}

async function newPage(browser, opts) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.dialogs = [];
  page.on('dialog', (d) => { page.dialogs.push(d.message()); d.accept(); });
  page.gh = mockGitHub(page, opts);
  return page;
}
async function setup(page) {
  await page.goto(BASE + '#/beheer');
  await page.waitForSelector('#a-tok');
  await page.fill('#a-tok', 'github_pat_GOED'); await page.fill('#a-c1', 'geheim1'); await page.fill('#a-c2', 'geheim1');
  await page.click('button[type=submit]');
  await page.waitForSelector('.tabs', { timeout: 20000 });
}
const tab = (page, t) => page.click(`[data-tab="${t}"]`);
const save = async (page) => { await page.click('[data-act="save"]'); await page.waitForFunction(() => !document.querySelector('.savebar'), null, { timeout: 15000 }).catch(() => {}); };
const json = (page, f) => JSON.parse(page.gh.files[f].toString());

(async () => {
  const browser = await chromium.launch();

  // 1. Instellen: foute sleutel, verschillende codes, dan juist; ontgrendelen met foute en juiste code
  {
    const page = await newPage(browser);
    await page.goto(BASE + '#/beheer');
    await page.waitForSelector('#a-tok');
    await page.fill('#a-tok', 'github_pat_FOUT'); await page.fill('#a-c1', 'abcd'); await page.fill('#a-c2', 'abcd');
    await page.click('button[type=submit]'); await page.waitForTimeout(500);
    const e1 = await page.textContent('.err');
    await page.fill('#a-tok', 'github_pat_GOED'); await page.fill('#a-c2', 'abce');
    await page.click('button[type=submit]'); await page.waitForTimeout(300);
    const e2 = await page.textContent('.err');
    await page.fill('#a-c2', 'abcd'); await page.click('button[type=submit]');
    await page.waitForSelector('.tabs');
    const stored = await page.evaluate(() => localStorage.getItem('f3d-beheer-sleutel'));
    await page.click('[data-act="lock"]'); await page.waitForSelector('#a-code');
    await page.fill('#a-code', 'fout'); await page.click('button[type=submit]'); await page.waitForTimeout(1500);
    const e3 = await page.textContent('.err');
    await page.fill('#a-code', 'abcd'); await page.click('button[type=submit]'); await page.waitForSelector('.tabs');
    log('Sleutel: foute sleutel, foute code, juiste code', /werkt niet/.test(e1) && /niet hetzelfde/.test(e2) && /klopt niet/.test(e3) && !stored.includes('GOED'), `"${e1}" / "${e2}" / "${e3}"; sleutel versleuteld: ${!stored.includes('GOED')}`);
    // kapotte kluis
    await page.evaluate(() => localStorage.setItem('f3d-beheer-sleutel', '{kapot'));
    await page.click('[data-act="lock"]'); await page.fill('#a-code', 'abcd'); await page.click('button[type=submit]'); await page.waitForTimeout(1500);
    const e4 = await page.textContent('.err');
    log('Sleutel: beschadigde kluis geeft nette melding', page.errors.length === 0, `"${e4}" ${page.errors.join('|')}`);
    await page.context().close();
  }

  // 2. Kleuren: voorraad, naam, nieuwe kleur met rare naam, kleur in gebruik wissen, opslaan
  {
    const page = await newPage(browser);
    await setup(page);
    await page.click('.adm-color:nth-child(1) .switch');
    await page.fill('.adm-color:nth-child(2) input[data-f="naam"]', '<b>Vet</b> "rood"');
    await page.fill('[data-form="add-color"] input[name="naam"]', 'Ünïcödé 🎨 ' + 'x'.repeat(40));
    await page.click('[data-form="add-color"] button[type=submit]');
    await page.fill('[data-form="add-color"] input[name="naam"]', 'Ünïcödé 🎨 ' + 'x'.repeat(40));
    await page.click('[data-form="add-color"] button[type=submit]');
    const usedIdx = await page.evaluate(async () => { const p = await (await fetch('data/producten.json')).json(); const k = await (await fetch('data/kleuren.json')).json(); return k.kleuren.findIndex((c) => p.producten.some((x) => x.zones.some((z) => z.fotokleur === c.id))); });
    await page.click(`.adm-color:nth-child(${usedIdx + 1}) [data-act="del-color"]`);
    const blocked = page.dialogs.some((d) => d.includes('staat op een productfoto'));
    await save(page);
    const k = json(page, 'data/kleuren.json').kleuren;
    const ids = k.map((c) => c.id);
    log('Kleuren aanpassen en opslaan', !!page.gh.files['data/kleuren.json'] && new Set(ids).size === ids.length && blocked && k[1].naam === '<b>Vet</b> "rood"', `ids: ${ids.slice(-2).join(', ')}; kleur in gebruik niet gewist: ${blocked}; ${page.errors.join('|')}`);
    const html = await page.evaluate(() => document.querySelector('.adm-colors').innerHTML.includes('<b>Vet'));
    log('Kleurnaam met HTML wordt niet uitgevoerd', !html);
    await page.context().close();
  }

  // 2b. Kleuren via hexcode: nieuwe kleur met getypte code, foute code, bestaande kleur aanpassen
  {
    const page = await newPage(browser);
    await setup(page);
    const form = '[data-form="add-color"]';
    await page.fill(`${form} input[name="naam"]`, 'Mintgroen');
    await page.fill(`${form} .hexcode`, 'a1e3c5');
    const picker = await page.inputValue(`${form} input[type=color]`);
    await page.click(`${form} button[type=submit]`);
    await page.fill(`${form} input[name="naam"]`, 'Fout');
    await page.fill(`${form} .hexcode`, '#12ZZ');
    const invalid = await page.getAttribute(`${form} .hexcode`, 'aria-invalid');
    await page.click(`${form} button[type=submit]`);
    await page.fill('.adm-color:nth-child(1) .hexcode', '#fa0');
    await page.locator('.adm-color:nth-child(1) .hexcode').blur();
    const tidy = await page.inputValue('.adm-color:nth-child(1) .hexcode');
    const sw = await page.evaluate(() => document.querySelector('.adm-color:nth-child(1) .sw').style.getPropertyValue('--c'));
    await save(page);
    const k = json(page, 'data/kleuren.json').kleuren;
    const mint = k.find((c) => c.naam === 'Mintgroen');
    const ok = mint?.hex === '#A1E3C5' && picker === '#a1e3c5' && invalid === 'true' && !k.some((c) => c.naam === 'Fout') && k[0].hex === '#FFAA00' && tidy === '#FFAA00' && sw === '#FFAA00';
    log('Kleur toevoegen en aanpassen via hexcode', ok && page.errors.length === 0, `fout toegevoegd: ${k.some((c) => c.naam === 'Fout')}; nieuw: ${mint?.hex}; vakje: ${picker}; fout geweigerd: ${invalid}; eerste: ${k[0].hex} (${tidy}, staal ${sw}); ${page.errors.join('|')}`);
    await page.context().close();
  }

  // 3. Opslaan als iemand anders net iets opsloeg (conflict) → foutmelding, opnieuw lukt
  {
    const page = await newPage(browser);
    await setup(page);
    await page.click('.adm-color:nth-child(1) .switch');
    page.gh.failPatch = 1;
    await page.click('[data-act="save"]'); await page.waitForTimeout(1000);
    const msg = page.dialogs.at(-1) || '';
    const still = await page.isVisible('.savebar');
    await save(page);
    log('Opslaan-conflict: melding, wijzigingen blijven, tweede poging lukt', still && !!page.gh.files['data/kleuren.json'], `melding: "${msg.split('\n')[0]}"`);
    await page.context().close();
  }

  // 4. Nieuwe print: foto, zones herkennen, penseel, 3mf, opslaan
  {
    const page = await newPage(browser);
    await setup(page);
    await tab(page, 'prints');
    await page.click('[data-act="new-prod"]');
    await page.click('[data-ed="done"]');
    const e0 = await page.textContent('[data-ederr]');
    await page.setInputFiles('input[data-ed="file"]', path.join(HERE, 'foto.jpg'));
    await page.waitForSelector('#ed-canvas', { timeout: 20000 });
    const zones = await page.$$eval('.ed-zone', (z) => z.length);
    // schilderen
    await page.$eval('#ed-canvas', (e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(300);
    const box = await (await page.$('#ed-canvas')).boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5); await page.mouse.down();
    for (let i = 0; i < 30; i++) await page.mouse.move(box.x + box.width * (0.3 + i / 100), box.y + box.height * 0.5);
    await page.mouse.up();
    await page.click('[data-ed="undo"]');
    for (const [f, label] of [['mini.3mf', 'mini'], ['leeg.3mf', 'leeg'], ['kapot.3mf', 'kapot'], ['niet-geslicet.3mf', 'niet geslicet'], ['ok.gcode.3mf', 'ok']]) {
      await page.setInputFiles('input[data-ed="3mf"]', path.join(HERE, f));
      await page.waitForFunction(() => !/inlezen…/.test(document.querySelector('[data-3mfinfo]').textContent));
      page['3mf_' + label] = (await page.textContent('[data-3mfinfo]')).slice(0, 90);
    }
    const gram = await page.inputValue('[data-d="gram"]');
    await page.fill('#e-naam', 'Testvis');
    await page.fill('#e-prijs', '-5');
    await page.click('[data-ed="done"]');
    const e1 = await page.textContent('[data-ederr]');
    await page.fill('#e-prijs', '12.5');
    await page.fill('[data-dim="hoogte"]', '120');
    await page.click('[data-ed="use-voorstel"]');
    const prijs = await page.inputValue('#e-prijs');
    await page.click('[data-ed="done"]');
    await page.waitForSelector('.adm-prods');
    await save(page);
    const pr = json(page, 'data/producten.json').producten.at(-1);
    const files = (page.gh.lastTree || []).map((t) => t.path);
    log('Nieuwe print: zonder foto geweigerd', /Kies een foto/.test(e0), e0);
    log('Nieuwe print: zones automatisch herkend', zones >= 3, `${zones} zones (verwacht: lichaam, ogen, vin)`);
    log('3mf: kapotte/lege/niet-geslicete bestanden geven nette melding', Object.entries(page).filter(([k]) => k.startsWith('3mf_') && k !== '3mf_ok').every(([, v]) => !/RangeError|Offset|undefined/.test(v)),
      ['mini', 'leeg', 'kapot', 'niet geslicet'].map((l) => `${l}: "${page['3mf_' + l]}"`).join(' · '));
    log('3mf: geldig bestand ingelezen (2 platen, 70,5 g, 3 u)', gram === '70.5' && /2 platen/.test(page['3mf_ok']), page['3mf_ok']);
    log('Negatieve prijs geweigerd', /geldige prijs/.test(e1), e1);
    log('Nieuwe print opgeslagen met foto, masker en gegevens', pr.naam === 'Testvis' && files.some((f) => f.endsWith('.webp') || f.endsWith('.jpg')) && files.some((f) => f.endsWith('-zones.png')) && pr.afmetingen.hoogte === 120, `voorstelprijs ${prijs}; bestanden: ${files.join(', ')}; ${page.errors.join('|')}`);
    await page.context().close();
  }

  // 5. Heel grote foto (6000×4500) en lege foto
  {
    const page = await newPage(browser);
    await setup(page);
    await tab(page, 'prints');
    await page.click('[data-act="new-prod"]');
    const t0 = Date.now();
    // grote foto (6000×4500) maken in de browser, zodat hij niet in de repository moet
    const groot = await page.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/jpeg;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = 6000; c.height = 4500; c.getContext('2d').drawImage(img, 0, 0, 6000, 4500);
      return c.toDataURL('image/jpeg', 0.85).split(',')[1];
    }, fs.readFileSync(path.join(HERE, 'foto.jpg')).toString('base64'));
    await page.setInputFiles('input[data-ed="file"]', { name: 'groot.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(groot, 'base64') });
    await page.waitForSelector('#ed-canvas', { timeout: 60000 });
    const ms = Date.now() - t0;
    await page.click('label.btn.small.alt input[data-ed="file"] >> xpath=..').catch(() => {});
    await page.setInputFiles('input[data-ed="file"]', path.join(HERE, 'leeg.jpg'));
    await page.waitForTimeout(3000);
    await page.fill('#e-naam', 'Leeg');
    await page.click('[data-ed="done"]');
    const e = await page.textContent('[data-ederr]');
    log('Grote foto wordt verkleind en herkend', ms < 15000, `${ms} ms`);
    log('Foto zonder print (enkel achtergrond) geeft nette melding', /minstens één kleurzone/.test(e) && page.errors.length === 0, `"${e}" ${page.errors.join('|')}`);
    await page.context().close();
  }

  // 6. Bestaande print bewerken, volgorde, verbergen, wissen; instellingen met komma
  {
    const page = await newPage(browser);
    await setup(page);
    await tab(page, 'prints');
    await page.click('.adm-prod:nth-child(2) [data-act="up"]');
    await page.click('.adm-prod:nth-child(1) .switch');
    await page.click('.adm-prod:nth-child(1) [data-act="edit"]');
    await page.waitForSelector('#ed-canvas', { timeout: 15000 });
    await page.fill('#e-naam', 'Hernoemd');
    await page.click('[data-ed="done"]');
    await page.click('.adm-prod:last-child [data-act="del-prod"]');
    await tab(page, 'instellingen');
    await page.fill('#rk-kostPerUur', '0.25');
    await page.fill('#s-levertijdDagen', '');
    await save(page);
    const p = json(page, 'data/producten.json').producten;
    const inst = json(page, 'data/instellingen.json');
    const del = (page.gh.lastTree || []).filter((t) => t.sha === null).map((t) => t.path);
    log('Bewerken, volgorde, verbergen, wissen opgeslagen', p[0].naam === 'Hernoemd' && p[0].zichtbaar === false && del.length >= 2, `eerste: ${p[0].naam}; gewist: ${del.join(', ')}`);
    log('Rekensleutel: komma als decimaalteken', inst.rekensleutel.kostPerUur === 0.25, `kostPerUur = ${inst.rekensleutel.kostPerUur}; levertijd leeg → ${inst.levertijdDagen}`);
    await page.context().close();
  }

  // 7. Foto-inbox: print maken en foto wissen
  {
    const page = await newPage(browser, { inbox: ['img/inbox/20261213-1405.jpg', 'img/inbox/20261212-0900.jpg'] });
    await setup(page);
    await tab(page, 'prints');
    const n = await page.$$eval('.inbox-list li', (l) => l.length);
    await page.click('.inbox-list li:nth-child(2) [data-act="inbox-del"]');
    await page.click('.inbox-list li:nth-child(1) [data-act="inbox-use"]');
    await page.waitForSelector('#ed-canvas', { timeout: 20000 });
    await page.fill('#e-naam', 'Uit inbox');
    await page.click('[data-ed="done"]');
    await save(page);
    const del = (page.gh.lastTree || []).filter((t) => t.sha === null).map((t) => t.path);
    const pr = json(page, 'data/producten.json').producten.at(-1);
    log('Foto-inbox: print maken (verborgen) en foto wissen', n === 2 && del.length === 2 && pr.zichtbaar === false, `gewist: ${del.join(', ')}; ${page.errors.join('|')}`);
    await page.context().close();
  }

  // 8. Verkoop-tab: datum vandaag (Belgische tijd net na middernacht)
  {
    const ctx = await browser.newContext({ timezoneId: 'Europe/Brussels' });
    const page = await ctx.newPage();
    page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message)); page.on('dialog', (d) => d.accept());
    page.gh = mockGitHub(page);
    await page.clock.install({ time: new Date('2026-12-14T00:30:00+01:00') });
    await page.route('https://script.google.com/**', (r) => r.fulfill({ body: 'ok' }));
    await setup(page);
    await tab(page, 'verkoop');
    const d = await page.inputValue('#v-datum');
    log('Verkoop: datum is vandaag in Belgische tijd (00:30)', d === '2026-12-14', `ingevuld: ${d}`);
    await ctx.close();
  }

  // 9. Twee toestellen: oud tabblad slaat op nadat een ander toestel iets veranderde
  {
    const page = await newPage(browser);
    await setup(page);
    await page.click('.adm-color:nth-child(1) .switch');
    page.gh.files['data/kleuren.json'] = Buffer.from('{"kleuren":[]}\n'); // ander toestel sloeg intussen op
    page.dialogs.length = 0;
    page.removeAllListeners('dialog'); page.on('dialog', (d) => { page.dialogs.push(d.message()); d.dismiss(); });
    await page.click('[data-act="save"]'); await page.waitForTimeout(800);
    const warned = page.dialogs.some((d) => /ergens anders aangepast/.test(d));
    const notSaved = page.gh.files['data/kleuren.json'].toString() === '{"kleuren":[]}\n';
    // zonder conflict: tweede keer opslaan van eigen wijziging mag zonder vraag
    page.removeAllListeners('dialog'); page.on('dialog', (d) => { page.dialogs.push(d.message()); d.accept(); });
    await save(page);
    const n0 = page.dialogs.length;
    await page.click('.adm-color:nth-child(2) .switch');
    await save(page);
    log('Twee toestellen: waarschuwing vóór overschrijven, daarna gewoon verder', warned && notSaved && page.dialogs.length === n0, `gewaarschuwd: ${warned}, niet overschreven: ${notSaved}, extra vragen na eigen opslag: ${page.dialogs.length - n0}`);
    await page.context().close();
  }

  await browser.close();
  const fails = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - fails}/${results.length} geslaagd`);
  process.exitCode = fails ? 1 : 0;
})();
