// Beheer voor Floris: kleuren (voorraad), prints en instellingen.
// Wijzigingen worden met één klik in de GitHub-repository opgeslagen; GitHub Pages zet ze daarna online.
import { loadImage, imageData, decodeLabels, encodeLabels, Recolorer, choicesFor, hexToRgb, isLight, MAX_ZONES } from './recolor.js';
import { detectZones, toLab } from './zones.js';
import { read3mf } from './bambu.js';
import { berekenPrijs, rekensleutel, montagePrijs } from './prijs.js';
import { naarKlantenlijst, klantenlijstActief } from './klantenlijst.js';

const VAULT_KEY = 'f3d-beheer-sleutel';
const ZONE_COLORS = ['#EF4444', '#3B6CFF', '#FFC93C', '#22C7A9', '#8B5CF6', '#FF8A3D', '#00B3FF', '#9BE15D'];
const MAX_VIDEO_MB = 15;
const isVideo = (path) => /\.(mp4|webm|mov|m4v)$/i.test(path || '');
const TYPES = { mat: 'Mat', silk: 'Silk (glans)', glitter: 'Glitter', glow: 'Glow-in-the-dark' };

let C;            // context van de shop: { S, setData, esc, euro, toast, CONFIG }
let root;
let token = null; // ontgrendelde sleutel, enkel in het geheugen
let A = null;     // beheer-gegevens (werkkopie)
let ED = null;    // print die bewerkt wordt
const $ = (s, el = root) => el.querySelector(s);
const $$ = (s, el = root) => [...el.querySelectorAll(s)];
const clone = (o) => JSON.parse(JSON.stringify(o));

export function mount(el, ctx) {
  C = ctx; root = el;
  window.addEventListener('beforeunload', onUnload);
  draw();
  return () => {
    window.removeEventListener('beforeunload', onUnload);
    root.onclick = root.oninput = root.onchange = root.onsubmit = null;
  };
}
function onUnload(e) { if (A && isDirty()) { e.preventDefault(); e.returnValue = ''; } }
const isDirty = () => A.dirty.size > 0 || A.pending.size > 0 || A.deletes.size > 0;
const esc = (s) => C.esc(s);

function draw() {
  if (!token) return localStorage.getItem(VAULT_KEY) ? drawUnlock() : drawSetup();
  if (!A) return drawLoad();
  drawDash();
}

/* ================= Versleuteling van de sleutel ================= */
const enc = new TextEncoder();
const b64 = (buf) => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function deriveKey(code, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function lockToken(tok, code) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(code, salt);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(tok));
  localStorage.setItem(VAULT_KEY, JSON.stringify({ salt: b64(salt), iv: b64(iv), data: b64(data) }));
}
async function unlockToken(code) {
  const v = JSON.parse(localStorage.getItem(VAULT_KEY));
  const key = await deriveKey(code, unb64(v.salt));
  const out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(v.iv) }, key, unb64(v.data));
  return new TextDecoder().decode(out);
}

/* ================= GitHub ================= */
async function gh(path, opts = {}) {
  const { owner, repo } = C.CONFIG.github;
  const r = await fetch(`https://api.github.com/repos/${owner}/${repo}${path}`, {
    method: opts.method || 'GET',
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${opts.token || token}`,
      Accept: opts.accept || 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!r.ok) {
    let msg = ''; try { msg = (await r.json()).message; } catch {}
    const e = new Error(`GitHub ${r.status}: ${msg}`); e.status = r.status; throw e;
  }
  return opts.raw ? r : r.json();
}
const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
const readRaw = (p) => gh(`/contents/${encPath(p)}?ref=${C.CONFIG.github.branch}`, { accept: 'application/vnd.github.raw+json', raw: true });
const readJSON = async (p) => (await readRaw(p)).json();

async function commitFiles(files, deletes, message) {
  const br = C.CONFIG.github.branch;
  const ref = await gh(`/git/ref/heads/${br}`);
  const base = ref.object.sha;
  const baseCommit = await gh(`/git/commits/${base}`);
  const tree = [];
  for (const f of files) {
    const blob = await gh('/git/blobs', { method: 'POST', body: f.base64 ? { content: f.base64, encoding: 'base64' } : { content: f.text, encoding: 'utf-8' } });
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  for (const d of deletes) tree.push({ path: d, mode: '100644', type: 'blob', sha: null });
  const t = await gh('/git/trees', { method: 'POST', body: { base_tree: baseCommit.tree.sha, tree } });
  const c = await gh('/git/commits', { method: 'POST', body: { message, tree: t.sha, parents: [base] } });
  await gh(`/git/refs/heads/${br}`, { method: 'PATCH', body: { sha: c.sha } });
}

/** Foto's die de iPhone-opdracht in img/inbox/ zette (nog geen print). */
const INBOX = 'img/inbox';
async function readInbox() {
  try {
    const list = await gh(`/contents/${INBOX}?ref=${C.CONFIG.github.branch}`);
    return (Array.isArray(list) ? list : []).filter((f) => f.type === 'file' && /\.(jpe?g|png|webp|heic)$/i.test(f.name))
      .map((f) => f.path).sort().reverse();
  } catch { return []; }
}

/* ================= Schermen: instellen & ontgrendelen ================= */
function drawSetup() {
  root.innerHTML = `
  <div class="wrap adm adm-narrow">
    <h1>Beheer instellen</h1>
    <p>Dit doe je <b>één keer per toestel</b>. Je GitHub-sleutel blijft alleen op dit toestel bewaard, versleuteld met een code die je zelf kiest.</p>
    <form class="panel" data-form="setup" autocomplete="off">
      <div class="field"><label for="a-tok">GitHub-sleutel <span class="hint">begint met github_pat_…</span></label>
        <input id="a-tok" type="password" required spellcheck="false" autocomplete="off"></div>
      <div class="field"><label for="a-c1">Kies een code <span class="hint">minstens 4 tekens</span></label>
        <input id="a-c1" type="password" required minlength="4" autocomplete="new-password"></div>
      <div class="field"><label for="a-c2">Herhaal je code</label>
        <input id="a-c2" type="password" required minlength="4" autocomplete="new-password"></div>
      <p class="err" hidden></p>
      <button class="btn big wide" type="submit">Bewaar &amp; open beheer</button>
    </form>
    <p class="muted" style="margin-top:16px">Geen sleutel? Zie de handleiding (README) in de repository, stap "Sleutel maken".</p>
  </div>`;
  root.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('.err'), btn = $('button[type=submit]');
    const tok = $('#a-tok').value.trim(), c1 = $('#a-c1').value, c2 = $('#a-c2').value;
    const fail = (m) => { err.textContent = m; err.hidden = false; btn.disabled = false; btn.textContent = 'Bewaar & open beheer'; };
    if (c1.length < 4) return fail('Je code moet minstens 4 tekens hebben.');
    if (c1 !== c2) return fail('De twee codes zijn niet hetzelfde.');
    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Sleutel testen…';
    try {
      await gh('', { token: tok });
      await gh(`/contents/data/kleuren.json?ref=${C.CONFIG.github.branch}`, { token: tok });
    } catch (x) {
      return fail(x.status === 401 ? 'Deze sleutel werkt niet (verkeerd of verlopen).' : x.status === 404 ? 'De sleutel heeft geen toegang tot de shop-repository.' : 'Kon GitHub niet bereiken: ' + x.message);
    }
    await lockToken(tok, c1);
    token = tok;
    draw();
  };
}

function drawUnlock() {
  root.innerHTML = `
  <div class="wrap adm adm-narrow">
    <h1>🔒 Beheer</h1>
    <form class="panel" data-form="unlock" autocomplete="off">
      <div class="field"><label for="a-code">Je code</label><input id="a-code" type="password" required autocomplete="current-password" autofocus></div>
      <p class="err" hidden></p>
      <button class="btn big wide" type="submit">Open beheer</button>
    </form>
    <p style="margin-top:14px"><button class="linkbtn" data-act="reset-vault" type="button">Code vergeten of nieuwe sleutel? Opnieuw instellen</button></p>
  </div>`;
  root.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('.err'), btn = $('button[type=submit]');
    btn.disabled = true;
    try { token = await unlockToken($('#a-code').value); draw(); }
    catch { await new Promise((r) => setTimeout(r, 900)); err.textContent = 'Die code klopt niet.'; err.hidden = false; btn.disabled = false; $('#a-code').select(); }
  };
  root.onclick = (e) => {
    if (e.target.closest('[data-act="reset-vault"]') && confirm('De opgeslagen sleutel op dit toestel wissen? Je moet daarna je GitHub-sleutel opnieuw ingeven.')) {
      localStorage.removeItem(VAULT_KEY); draw();
    }
  };
}

async function drawLoad() {
  root.innerHTML = `<div class="loading" role="status"><span class="spinner"></span> Gegevens ophalen…</div>`;
  try {
    const [k, p, i, inbox] = await Promise.all([readJSON('data/kleuren.json'), readJSON('data/producten.json'), readJSON('data/instellingen.json'), readInbox()]);
    A = {
      kleuren: k.kleuren, producten: p.producten, inst: i,
      dirty: new Set(), pending: new Map(), deletes: new Set(), blobs: new Map(),
      saved: new Set(p.producten.flatMap((x) => [x.foto, x.masker, ...(x.fotos || [])])),
      tab: 'kleuren', inbox,
    };
    drawDash();
  } catch (e) {
    if (e.status === 401) { token = null; root.innerHTML = `<div class="wrap adm adm-narrow"><h1>Sleutel verlopen</h1><p>Je GitHub-sleutel werkt niet meer. Maak een nieuwe en stel het beheer opnieuw in.</p><button class="btn" data-act="reset-vault">Opnieuw instellen</button></div>`; root.onclick = (ev) => { if (ev.target.closest('[data-act]')) { localStorage.removeItem(VAULT_KEY); draw(); } }; return; }
    root.innerHTML = `<div class="wrap adm adm-narrow"><h1>Oeps</h1><p class="warn">${esc(e.message)}</p><button class="btn" onclick="location.reload()">Opnieuw proberen</button></div>`;
  }
}

/* ================= Dashboard ================= */
function drawDash() {
  if (ED) return drawEditor();
  const t = A.tab;
  root.innerHTML = `
  <div class="wrap adm">
    <div class="adm-top">
      <h1>Hoi ${esc(A.inst.verkoper || 'Floris')}! 👋</h1>
      <div class="adm-top-btns"><a class="btn small alt" href="#/">Bekijk shop</a><button class="btn small alt" data-act="lock" type="button">🔒 Vergrendel</button></div>
    </div>
    <div class="tabs" role="tablist">
      ${[['kleuren', '🎨 Kleuren'], ['prints', '🧩 Prints'], ['verkoop', '🧾 Verkoop'], ['instellingen', '⚙️ Instellingen']].map(([id, l]) =>
        `<button class="tab" role="tab" aria-selected="${t === id}" data-tab="${id}" type="button">${l}</button>`).join('')}
    </div>
    <div class="tabpanel">${t === 'kleuren' ? tabColors() : t === 'prints' ? tabPrints() : t === 'verkoop' ? tabSale() : tabSettings()}</div>
  </div>
  ${saveBar()}`;
  if (t === 'prints') loadThumbs();
  if (t === 'verkoop') fillSale();
  root.onsubmit = onSubmit; root.onclick = onClick; root.oninput = onInput; root.onchange = onChange;
}

function saveBar() {
  if (!isDirty()) return '';
  return `<div class="savebar"><div class="wrap savebar-in"><span>✏️ Je hebt wijzigingen die nog niet online staan.</span>
    <button class="btn mint" data-act="save" type="button">Opslaan &amp; online zetten</button></div></div>`;
}
function refreshSaveBar() {
  const old = document.querySelector('.savebar');
  const html = saveBar();
  if (old) old.remove();
  if (html) root.insertAdjacentHTML('beforeend', html);
}
function markDirty(what) { A.dirty.add(what); refreshSaveBar(); }

/* ----- Kleuren ----- */
function usedBy(colorId) {
  return A.producten.flatMap((p) => p.zones.filter((z) => z.fotokleur === colorId).map((z) => `${p.naam} (${z.naam})`));
}
function tabColors() {
  const n = A.kleuren.filter((k) => k.voorraad).length;
  return `
  <p class="muted">${n} van ${A.kleuren.length} kleuren op voorraad. Zet een kleur op <b>op</b>, dan kunnen kopers hem niet meer kiezen.</p>
  <ul class="adm-colors">
    ${A.kleuren.map((k, i) => `
    <li class="adm-color ${k.voorraad ? '' : 'is-out'}" data-i="${i}">
      <span class="sw t-${esc(k.type)} ${isLight(k.hex) ? 'light' : ''}" style="--c:${esc(k.hex)}" aria-hidden="true"></span>
      <input type="text" data-f="naam" value="${esc(k.naam)}" aria-label="Naam" maxlength="30">
      <input type="color" data-f="hex" value="${esc(k.hex)}" aria-label="Kleur">
      <select data-f="type" aria-label="Soort">${Object.entries(TYPES).map(([v, l]) => `<option value="${v}" ${k.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label class="switch"><input type="checkbox" data-f="voorraad" ${k.voorraad ? 'checked' : ''}><span class="slider" aria-hidden="true"></span><span class="switch-l">${k.voorraad ? 'Op voorraad' : 'Op'}</span></label>
      <button class="iconbtn" data-act="del-color" type="button" aria-label="Verwijder ${esc(k.naam)}" title="Verwijderen">🗑️</button>
    </li>`).join('')}
  </ul>
  <form class="panel adm-add" data-form="add-color">
    <h3>Nieuwe kleur</h3>
    <div class="adm-add-row">
      <input type="text" name="naam" placeholder="Naam, bv. Mintgroen" required maxlength="30">
      <input type="color" name="hex" value="#4ade80" aria-label="Kleur">
      <select name="type" aria-label="Soort">${Object.entries(TYPES).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
      <button class="btn small" type="submit">+ Toevoegen</button>
    </div>
  </form>`;
}

/* ----- Prints ----- */
function inboxHTML() {
  const list = A.inbox.filter((path) => !A.deletes.has(path));
  if (!list.length) return '';
  return `<div class="panel inbox">
    <h3>📥 Nieuwe foto's (${list.length})</h3>
    <p class="muted small">Gemaakt met de Opdracht op je gsm. Maak er een print van (die staat eerst verborgen), of wis de foto.</p>
    <ul class="inbox-list">${list.map((path) => `<li data-path="${esc(path)}">
      <img data-thumb="${esc(path)}" alt="" width="120" height="120">
      <span class="muted small">${esc(inboxDate(path))}</span>
      <button class="btn small" data-act="inbox-use" type="button">Maak er een print van</button>
      <button class="linkbtn" data-act="inbox-del" type="button">Wissen</button>
    </li>`).join('')}</ul>
  </div>`;
}
function inboxDate(path) {
  const m = path.match(/(\d{4})(\d{2})(\d{2})[-_ ]?(\d{2})(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : path.split('/').pop();
}

function tabPrints() {
  return `${inboxHTML()}
  <p class="muted">De volgorde hier is ook de volgorde in de shop.</p>
  <ul class="adm-prods">
    ${A.producten.map((p, i) => `
    <li class="adm-prod ${p.zichtbaar === false ? 'is-out' : ''}" data-i="${i}">
      <img data-thumb="${esc(p.foto)}" alt="" width="80" height="80">
      <div class="adm-prod-info"><b>${esc(p.naam)}</b><span class="muted">${p.prijs > 0 ? C.euro(p.prijs) : 'prijs op aanvraag'}${profit(p) ? ` · winst ${C.euro(profit(p).winst)} (${pct(profit(p).opProductie)})` : ''} · ${p.kleurkeuze === false ? 'kleur vast' : p.zones.length + ' zones'}${p.montage ? ' · 🔧 montage' : ''}${p.gram > 0 || p.printuren > 0 ? '' : ' · <span class="warn-inline">printgegevens ontbreken</span>'}</span></div>
      <label class="switch"><input type="checkbox" data-f="zichtbaar" ${p.zichtbaar !== false ? 'checked' : ''}><span class="slider" aria-hidden="true"></span><span class="switch-l">${p.zichtbaar !== false ? 'Zichtbaar' : 'Verborgen'}</span></label>
      <div class="adm-prod-btns">
        <button class="iconbtn" data-act="up" type="button" aria-label="Naar boven" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="iconbtn" data-act="down" type="button" aria-label="Naar beneden" ${i === A.producten.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="btn small" data-act="edit" type="button">Bewerken</button>
        <button class="iconbtn" data-act="del-prod" type="button" aria-label="Verwijder ${esc(p.naam)}">🗑️</button>
      </div>
    </li>`).join('')}
  </ul>
  <button class="btn big" data-act="new-prod" type="button">+ Nieuwe print</button>`;
}

async function urlFor(path) {
  if (A.pending.has(path)) return A.pending.get(path).dataURL;
  if (A.blobs.has(path)) return A.blobs.get(path);
  // eerst de gewone site proberen, anders rechtstreeks van GitHub (nieuwe bestanden staan nog niet online)
  const ok = await fetch(path, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok).catch(() => false);
  if (ok) return path;
  const url = URL.createObjectURL(await (await readRaw(path)).blob());
  A.blobs.set(path, url);
  return url;
}
async function loadThumbs() {
  for (const img of $$('img[data-thumb]')) {
    try { img.src = await urlFor(img.dataset.thumb); } catch { /* geen thumbnail */ }
  }
}

/* ----- Verkoop (manueel toevoegen aan de privé klantenlijst) ----- */
function tabSale() {
  if (!klantenlijstActief()) return `<div class="panel"><h3>Klantenlijst nog niet gekoppeld</h3>
    <p>Bestellingen via de site en verkopen die je hier toevoegt komen in een <b>privé Google Sheet</b>, niet op de openbare site.
    Die koppeling is nog niet ingesteld: volg de handleiding <code>docs/google-sheet/HANDLEIDING.md</code> in de repository en vul daarna <code>klantenlijstUrl</code> in <code>js/config.js</code> in.</p></div>`;
  const today = new Date().toISOString().slice(0, 10);
  return `
  <p class="muted">Verkocht buiten de website (op een feest, mondeling…)? Vul het hier in. Het komt in je privé Google Sheet, samen met de bestellingen van de site. Daar vink je ook aan wat effectief verkocht is.</p>
  <form class="panel adm-settings" data-form="sale" autocomplete="off">
    <div class="ed-row2" style="grid-template-columns:1fr 1fr">
      <div class="field"><label for="v-datum">Datum</label><input id="v-datum" name="datum" type="date" value="${today}" required></div>
      <div class="field"><label for="v-naam">Naam klant</label><input id="v-naam" name="naam" required maxlength="80"></div>
      <div class="field"><label for="v-tel">Telefoon <span class="hint">niet verplicht</span></label><input id="v-tel" name="telefoon" type="tel" maxlength="20"></div>
      <div class="field"><label for="v-mail">E-mail <span class="hint">niet verplicht</span></label><input id="v-mail" name="email" type="email" maxlength="120"></div>
    </div>
    <div class="field"><label for="v-prod">Print</label><select id="v-prod" name="product" data-sale="product">
      ${A.producten.map((p) => `<option value="${esc(p.id)}">${esc(p.naam)}</option>`).join('')}<option value="">Iets anders…</option></select></div>
    <div class="field" data-sale-other hidden><label for="v-anders">Wat?</label><input id="v-anders" name="anders" maxlength="80"></div>
    <div class="ed-row3">
      <label class="small">Aantal<input name="aantal" type="number" min="1" max="99" step="1" value="1" required></label>
      <label class="small">Verkoopprijs per stuk (€)<input name="prijs" type="number" min="0" step="0.01" data-sale="prijs"></label>
      <label class="small">Productieprijs per stuk (€)<input name="productie" type="number" min="0" step="0.01" data-sale="productie"></label>
    </div>
    <label class="check" data-sale-montage><input type="checkbox" name="montage"> Floris monteert (+${C.euro(montagePrijs(A.inst))} per stuk)</label>
    <div class="field"><label for="v-kleur">Kleuren <span class="hint">niet verplicht</span></label><input id="v-kleur" name="kleuren" maxlength="200"></div>
    <div class="field"><label for="v-opm">Opmerking <span class="hint">niet verplicht</span></label><input id="v-opm" name="opmerking" maxlength="300"></div>
    <label class="check"><input type="checkbox" name="verkocht" checked> Effectief verkocht</label>
    <button class="btn big wide" type="submit">Toevoegen aan klantenlijst</button>
  </form>`;
}
function fillSale() {
  const f = $('[data-form="sale"]'); if (!f) return;
  const p = A.producten.find((x) => x.id === f.product.value);
  $('[data-sale-other]').hidden = !!p;
  $('[data-sale-montage]').hidden = !!p && !p.montage;
  if (!p?.montage && p) f.montage.checked = false;
  f.prijs.value = p?.prijs > 0 ? p.prijs : '';
  f.productie.value = p?.productieprijs > 0 ? p.productieprijs : '';
}
async function submitSale(form) {
  const f = Object.fromEntries(new FormData(form));
  const p = A.producten.find((x) => x.id === f.product);
  const naamProd = p ? p.naam : (f.anders || '').trim();
  if (!f.naam.trim() || !naamProd) { C.toast('Vul minstens de naam van de klant en de print in.'); return; }
  const n = Math.max(1, Math.round(Number(f.aantal) || 1));
  const num = (v) => (String(v).trim() === '' ? null : Math.round(Number(v) * n * 100) / 100);
  const btn = $('button[type=submit]', form);
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Versturen…';
  try {
    await naarKlantenlijst({
      bron: 'manueel', bestelnr: '', datum: f.datum, naam: f.naam.trim(), telefoon: (f.telefoon || '').trim(), email: (f.email || '').trim(),
      opmerking: (f.opmerking || '').trim(), verkocht: !!f.verkocht,
      regels: [{ product: naamProd, kleuren: (f.kleuren || '').trim(), aantal: n, verkoopprijs: num(f.prijs), montage: f.montage ? Math.round(montagePrijs(A.inst) * n * 100) / 100 : 0, productieprijs: num(f.productie) }],
    });
    C.toast('✅ Verstuurd naar je klantenlijst. Kijk even in je Google Sheet.', 5000);
    form.reset(); form.datum.value = new Date().toISOString().slice(0, 10); fillSale();
  } catch (e) {
    C.toast('Versturen mislukt (geen internet?). Probeer opnieuw.');
  }
  btn.disabled = false; btn.textContent = 'Toevoegen aan klantenlijst';
}

/* ----- Instellingen ----- */
function tabSettings() {
  const i = A.inst;
  const f = (k, label, hint = '', type = 'text', extra = '') => `<div class="field"><label for="s-${k}">${label} ${hint ? `<span class="hint">${hint}</span>` : ''}</label>
    <input id="s-${k}" type="${type}" data-s="${k}" value="${esc(i[k] ?? '')}" ${extra}></div>`;
  return `
  <div class="panel adm-settings">
    ${f('shopNaam', 'Naam van de shop')}
    ${f('welkomTitel', 'Welkomsttitel', 'je naam erin wordt automatisch blauw')}
    <div class="field"><label for="s-welkomTekst">Welkomsttekst</label><textarea id="s-welkomTekst" data-s="welkomTekst">${esc(i.welkomTekst)}</textarea></div>
    ${f('levertijdDagen', 'Levertijd', 'aantal dagen', 'number', 'min="1" max="60"')}
    ${f('verkoper', 'Naam verkoper', 'staat onderaan bij de kleine lettertjes')}
    ${f('contactEmail', 'Contact-e-mail', 'verplicht volgens de wet: komt onderaan de site', 'email')}
  </div>
  <div class="panel adm-settings" style="margin-top:20px">
    <h3>🧮 Rekensleutel</h3>
    <p class="muted small">Hiermee rekent het beheer de productieprijs van elke print uit (gram, printuren en platen staan bij de print zelf). Pas je hier iets aan, dan worden alle productieprijzen meteen herberekend. Verkoopprijzen veranderen niet vanzelf.</p>
    ${rkField('filamentPerKg', 'Filamentprijs (€ per kg)', '0.01')}
    ${rkField('filamentToeslag', 'Extra filament (%)', '1', 'voor filamentwissels en mislukte prints')}
    ${rkField('kostPerUur', 'Kost per printuur (€)', '0.01', 'stroom en slijtage van de printer')}
    ${rkField('extraPlaat', 'Per extra plaat (€)', '0.01', 'de eerste plaat is gratis')}
    ${rkField('montage', 'Montage door Floris (€ per stuk)', '0.01', 'de koper kiest dit zelf bij het bestellen')}
    ${rkField('marge', 'Winstmarge voor de voorgestelde prijs (%)', '1', 'bovenop de productieprijs')}
  </div>
  <div class="panel" style="margin-top:20px">
    <h3>Beveiliging</h3>
    <p class="muted">De GitHub-sleutel staat versleuteld op dit toestel. Nieuwe sleutel of code? Wis hem hier en stel opnieuw in.</p>
    <button class="btn small alt" data-act="forget" type="button">Sleutel op dit toestel wissen</button>
  </div>`;
}

function rkField(k, label, step, hint = '') {
  const v = rekensleutel(A.inst)[k];
  return `<div class="field"><label for="rk-${k}">${label} ${hint ? `<span class="hint">${hint}</span>` : ''}</label>
    <input id="rk-${k}" type="number" min="0" step="${step}" inputmode="decimal" data-rk="${k}" value="${v}"></div>`;
}
/** Alle productieprijzen herberekenen na een wijziging in de rekensleutel. */
function recalcAll() {
  let changed = false;
  for (const p of A.producten) {
    const r = berekenPrijs(p, A.inst);
    if (r && r.productie !== p.productieprijs) { p.productieprijs = r.productie; changed = true; }
  }
  if (changed) markDirty('producten');
}

/* ----- Gebeurtenissen ----- */
function onInput(e) {
  const el = e.target;
  if (el.dataset.s) {
    A.inst[el.dataset.s] = el.type === 'number' ? Math.max(1, Number(el.value) || 1) : el.value;
    markDirty('inst');
  }
  if (el.dataset.rk) {
    const n = Number(String(el.value).replace(',', '.'));
    if (el.value.trim() === '' || !(n >= 0)) return;
    A.inst.rekensleutel = { ...rekensleutel(A.inst), [el.dataset.rk]: n };
    markDirty('inst'); recalcAll();
  }
  const row = el.closest('.adm-color');
  if (row && (el.dataset.f === 'naam' || el.dataset.f === 'hex')) {
    const k = A.kleuren[row.dataset.i];
    k[el.dataset.f] = el.dataset.f === 'naam' ? el.value : el.value.toUpperCase();
    if (el.dataset.f === 'hex') { const sw = $('.sw', row); sw.style.setProperty('--c', k.hex); sw.classList.toggle('light', isLight(k.hex)); }
    markDirty('kleuren');
  }
}

function onChange(e) {
  const el = e.target;
  if (el.dataset.sale === 'product') { fillSale(); return; }
  const row = el.closest('.adm-color');
  if (row && (el.dataset.f === 'type' || el.dataset.f === 'voorraad')) {
    const k = A.kleuren[row.dataset.i];
    if (el.dataset.f === 'type') k.type = el.value;
    else k.voorraad = el.checked;
    markDirty('kleuren'); drawDash();
  }
  const prow = el.closest('.adm-prod');
  if (prow && el.dataset.f === 'zichtbaar') {
    A.producten[prow.dataset.i].zichtbaar = el.checked;
    markDirty('producten'); drawDash();
  }
}

function onSubmit(e) {
  e.preventDefault();
  if (e.target.dataset.form === 'sale') { submitSale(e.target); return; }
  if (e.target.dataset.form === 'add-color') {
    const f = Object.fromEntries(new FormData(e.target));
    const naam = f.naam.trim(); if (!naam) return;
    A.kleuren.push({ id: uniqueId(naam, A.kleuren.map((k) => k.id)), naam, hex: f.hex.toUpperCase(), type: f.type, voorraad: true });
    markDirty('kleuren'); drawDash();
    C.toast(`Kleur "${esc(naam)}" toegevoegd`);
  }
}

function onClick(e) {
  const tab = e.target.closest('[data-tab]');
  if (tab) { A.tab = tab.dataset.tab; drawDash(); return; }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) return;
  const i = Number(e.target.closest('[data-i]')?.dataset.i);
  if (act === 'lock') { token = null; draw(); }
  else if (act === 'forget') {
    if (confirm('Sleutel op dit toestel wissen?')) { localStorage.removeItem(VAULT_KEY); token = null; draw(); }
  } else if (act === 'save') save();
  else if (act === 'del-color') {
    const k = A.kleuren[i];
    const used = usedBy(k.id);
    if (used.length) { alert(`"${k.naam}" staat op een productfoto: ${used.join(', ')}.\nZet de kleur liever op "op", of kies bij die print eerst een andere fotokleur.`); return; }
    if (confirm(`Kleur "${k.naam}" verwijderen?`)) { A.kleuren.splice(i, 1); markDirty('kleuren'); drawDash(); }
  } else if (act === 'up' || act === 'down') {
    const j = act === 'up' ? i - 1 : i + 1;
    [A.producten[i], A.producten[j]] = [A.producten[j], A.producten[i]];
    markDirty('producten'); drawDash();
  } else if (act === 'del-prod') {
    const p = A.producten[i];
    if (!confirm(`"${p.naam}" definitief verwijderen? (Verbergen kan ook.)`)) return;
    dropFile(p.foto); dropFile(p.masker); (p.fotos || []).forEach(dropFile);
    A.producten.splice(i, 1); markDirty('producten'); drawDash();
  } else if (act === 'inbox-use' || act === 'inbox-del') {
    const path = e.target.closest('[data-path]').dataset.path;
    if (act === 'inbox-del') { if (!confirm('Deze foto wissen?')) return; A.deletes.add(path); refreshSaveBar(); drawDash(); }
    else openEditor(null, path);
  } else if (act === 'edit') openEditor(A.producten[i]);
  else if (act === 'new-prod') openEditor(null);
}

function dropFile(path) {
  if (!path) return;
  if (A.pending.has(path)) A.pending.delete(path);
  if (A.saved.has(path)) A.deletes.add(path);
}

function uniqueId(name, taken) {
  const base = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
  let id = base, n = 2;
  while (taken.includes(id)) id = `${base}-${n++}`;
  return id;
}

/* ----- Opslaan ----- */
async function save() {
  const btn = document.querySelector('.savebar .btn');
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Opslaan…';
  const files = [];
  const json = (o) => JSON.stringify(o, null, 2) + '\n';
  if (A.dirty.has('kleuren')) files.push({ path: 'data/kleuren.json', text: json({ kleuren: A.kleuren }) });
  if (A.dirty.has('producten') || A.pending.size || A.deletes.size) files.push({ path: 'data/producten.json', text: json({ producten: A.producten }) });
  if (A.dirty.has('inst')) files.push({ path: 'data/instellingen.json', text: json(A.inst) });
  for (const [path, f] of A.pending) files.push({ path, base64: f.dataURL.split(',')[1] });
  const what = [A.dirty.has('kleuren') && 'kleuren', (A.dirty.has('producten') || A.pending.size) && 'prints', A.dirty.has('inst') && 'instellingen'].filter(Boolean).join(', ');
  try {
    await commitFiles(files, [...A.deletes], `Beheer: ${what || 'wijzigingen'} bijgewerkt`);
    for (const path of A.pending.keys()) A.saved.add(path);
    for (const path of A.deletes) A.saved.delete(path);
    A.inbox = A.inbox.filter((path) => !A.deletes.has(path));
    A.dirty.clear(); A.pending.clear(); A.deletes.clear();
    C.setData({ kleuren: clone(A.kleuren), producten: clone(A.producten), inst: clone(A.inst) });
    drawDash();
    C.toast('✅ Opgeslagen! Binnen ±1 minuut staat het online.', 6000);
  } catch (e) {
    console.error(e);
    btn.disabled = false; btn.textContent = 'Opnieuw proberen';
    alert(e.status === 401 ? 'Je sleutel werkt niet meer (verlopen?). Maak een nieuwe en stel het beheer opnieuw in via Instellingen.'
      : e.status === 403 || e.status === 404 ? 'Je sleutel mag niet schrijven. Controleer of hij "Contents: Read and write" heeft voor deze repository.'
        : 'Opslaan mislukt: ' + e.message + '\nJe wijzigingen zijn niet verloren; probeer opnieuw.');
  }
}

/* ================= Print-editor met kleurzones ================= */
async function openEditor(p, inboxPath = null) {
  ED = {
    inboxPath,
    isNew: !p,
    orig: p,
    d: p ? clone(p) : { id: '', naam: '', beschrijving: '', formaat: '', afmetingen: {}, prijs: null, productieprijs: null, gram: null, printuren: null, platen: 1, montage: false, zichtbaar: true, kleurkeuze: true, link: '', opmerking: '', foto: '', masker: '', fotos: [], zones: [] },
    media: (p?.fotos || []).map((path) => ({ path, video: isVideo(path) })),
    w: 0, h: 0, photo: null, photoURL: null, labels: null, photoChanged: false, maskChanged: false,
    view: 'zones', brush: 1, size: 18, undo: [], bgTol: 12, mergeTol: 12, preview: null,
  };
  if (!ED.d.afmetingen) ED.d.afmetingen = {};
  drawEditor();
  if (p) {
    try {
      const [ph, mk] = await Promise.all([urlFor(p.foto).then(loadImage), urlFor(p.masker).then(loadImage)]);
      ED.w = ph.naturalWidth; ED.h = ph.naturalHeight;
      ED.photo = imageData(ph, ED.w, ED.h);
      ED.labels = decodeLabels(mk, ED.w, ED.h);
      ED.brush = ED.d.zones[0]?.id ?? 0;
      drawEditor();
    } catch (e) { C.toast('Foto kon niet geladen worden: ' + esc(e.message)); }
  } else if (inboxPath) {
    ED.d.zichtbaar = false;
    drawEditor();
    try { await newPhoto(await (await readRaw(inboxPath)).blob()); }
    catch (e) { C.toast('Foto kon niet geladen worden: ' + esc(e.message)); }
  }
}

/** Winst = verkoopprijs − productieprijs, in euro en in procent. */
export function profit(d) {
  const v = d.prijs > 0 ? d.prijs : null, k = d.productieprijs > 0 ? d.productieprijs : null;
  if (v == null || k == null) return null;
  const w = Math.round((v - k) * 100) / 100;
  return { winst: w, opProductie: (w / k) * 100 };
}
const pct = (n) => n.toLocaleString('nl-BE', { maximumFractionDigits: 1 }) + '%';
function profitHTML(d) {
  const r = profit(d);
  if (!r) return `💰 Winst: vul een verkoopprijs én een productieprijs in.`;
  return `💰 Winst: ${C.euro(r.winst)} · ${pct(r.opProductie)} op de productieprijs`;
}
function updateProfit() {
  const el = $('[data-profit]');
  if (!el) return;
  el.innerHTML = profitHTML(ED.d);
  el.classList.toggle('neg', (profit(ED.d)?.winst ?? 0) < 0);
}

function calcHTML(d) {
  const r = berekenPrijs(d, A.inst);
  if (!r) return `Vul gram en/of printuren in (of lees een .3mf-bestand in), dan rekent het beheer de productieprijs uit.`;
  const k = rekensleutel(A.inst);
  return `<div class="calc-lines">
      <span>Filament: ${r.gramMetMarge} g (incl. ${k.filamentToeslag}%) × ${C.euro(k.filamentPerKg)}/kg</span><b>${C.euro(r.filament)}</b>
      <span>Printtijd: ${(d.printuren || 0).toLocaleString('nl-BE')} u × ${C.euro(k.kostPerUur)}</span><b>${C.euro(r.printtijd)}</b>
      <span>Extra platen: ${r.platen - 1} × ${C.euro(k.extraPlaat)}</span><b>${C.euro(r.extraPlaten)}</b>
      <span><b>Productieprijs</b></span><b>${C.euro(r.productie)}</b>
      <span>Voorgestelde verkoopprijs (+${k.marge}%)</span><b>${C.euro(r.voorstel)}</b>
    </div>
    <button class="btn small mint" data-ed="use-voorstel" type="button">Voorstel als verkoopprijs gebruiken</button>`;
}
/** Specs gewijzigd: productieprijs herberekenen en tonen. */
function updateCalc() {
  const r = berekenPrijs(ED.d, A.inst);
  if (r) { ED.d.productieprijs = r.productie; const el = $('#e-prod'); if (el) el.value = r.productie; }
  const box = $('[data-calc]'); if (box) box.innerHTML = calcHTML(ED.d);
  updateProfit();
}

function zoneColor(id) { return ZONE_COLORS[(id - 1) % ZONE_COLORS.length]; }

function drawEditor() {
  const d = ED.d;
  const has = !!ED.photo;
  const counts = has ? zoneCounts() : [];
  const total = has ? ED.labels.length : 1;
  const colorOpts = (sel) => A.kleuren.map((k) => `<option value="${esc(k.id)}" ${k.id === sel ? 'selected' : ''}>${esc(k.naam)}${k.voorraad ? '' : ' (op)'}</option>`).join('');
  root.innerHTML = `
  <div class="wrap adm">
    <button class="back linkbtn" data-ed="cancel" type="button">← Terug naar prints</button>
    <h1>${ED.isNew ? 'Nieuwe print' : 'Print bewerken'}</h1>
    <div class="ed-grid">
      <div class="ed-left">
        <div class="ed-stage ${has ? '' : 'empty'}">
          ${has ? `<canvas id="ed-canvas" width="${ED.w}" height="${ED.h}"></canvas>`
            : `<label class="ed-upload"><span class="big-emoji">📷</span><b>Kies een foto van je print</b><span class="muted">Tip: effen witte of grijze achtergrond, goed licht, elk onderdeel duidelijk een andere kleur.</span><input type="file" accept="image/*" data-ed="file" hidden></label>`}
        </div>
        ${has ? `
        <div class="seg" role="radiogroup" aria-label="Weergave">
          ${[['zones', 'Zones'], ['preview', 'Test-kleuren'], ['photo', 'Originele foto']].map(([v, l]) => `<button type="button" role="radio" aria-checked="${ED.view === v}" data-view="${v}">${l}</button>`).join('')}
        </div>
        <div class="panel ed-tools">
          <h3>🖌️ Penseel</h3>
          <p class="muted small">Klopt een zone niet helemaal? Kies een zone en schilder over de foto.</p>
          <div class="ed-brushes">
            ${d.zones.map((z) => `<button type="button" class="brush ${ED.brush === z.id ? 'on' : ''}" data-brush="${z.id}" style="--zc:${zoneColor(z.id)}">${esc(z.naam || 'Zone ' + z.id)}</button>`).join('')}
            <button type="button" class="brush gum ${ED.brush === 0 ? 'on' : ''}" data-brush="0">Gom (niet inkleurbaar)</button>
          </div>
          <label class="range">Penseelgrootte <input type="range" min="3" max="60" value="${ED.size}" data-ed="size"></label>
          <button class="btn small alt" data-ed="undo" type="button" ${ED.undo.length ? '' : 'disabled'}>↶ Ongedaan maken</button>
        </div>
        <div class="panel ed-tools">
          <h3>🔍 Automatisch herkennen</h3>
          <label class="range">Achtergrond wegfilteren <span class="hint">hoger = meer wordt achtergrond</span><input type="range" min="4" max="40" value="${ED.bgTol}" data-ed="bgtol"></label>
          <label class="range">Kleuren samen- of apart houden <span class="hint">links = meer zones, rechts = minder</span><input type="range" min="3" max="30" value="${ED.mergeTol}" data-ed="mergetol"></label>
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
            <p class="muted small" style="margin:-6px 0 0">Aangevinkt: de koper kiest zelf monteren (gratis) of Floris monteert (+${C.euro(montagePrijs(A.inst))} per stuk).</p>
            <div class="ed-calc" data-calc>${calcHTML(d)}</div>
          </fieldset>
          <div class="ed-row2" style="grid-template-columns:1fr 1fr">
            <div class="field"><label for="e-prijs">Verkoopprijs (€) <span class="hint">leeg = op aanvraag</span></label><input id="e-prijs" type="number" min="0" step="0.01" data-d="prijs" value="${d.prijs > 0 ? d.prijs : ''}"></div>
            <div class="field"><label for="e-prod">Productieprijs (€) <span class="hint">wordt berekend uit de printgegevens; koper ziet dit niet</span></label><input id="e-prod" type="number" min="0" step="0.01" data-d="productieprijs" value="${d.productieprijs > 0 ? d.productieprijs : ''}"></div>
          </div>
          <div class="ed-profit ${(profit(d)?.winst ?? 0) < 0 ? 'neg' : ''}" data-profit>${profitHTML(d)}</div>
          <fieldset class="field" style="border:0;padding:0;margin:0 0 14px"><legend style="font-weight:800;margin-bottom:6px">Afmetingen in mm <span class="hint">de koper ziet ze op de productpagina</span></legend>
            <div class="ed-row3">
              ${[['hoogte', 'Hoogte'], ['breedte', 'Breedte'], ['diepte', 'Diepte']].map(([k, l]) => `<label class="small">${l}<input type="number" min="0" step="1" inputmode="decimal" data-dim="${k}" value="${d.afmetingen?.[k] > 0 ? d.afmetingen[k] : ''}"></label>`).join('')}
            </div>
          </fieldset>
          <div class="field"><label for="e-link">Bambu Lab-link om te printen <span class="hint">komt alleen in de bestelmail, de koper ziet hem niet</span></label><input id="e-link" type="url" data-d="link" value="${esc(d.link || '')}" placeholder="https://makerworld.com/…" maxlength="300"></div>
          <div class="field"><label for="e-opm">Opmerking voor de koper <span class="hint">staat op de productpagina</span></label><textarea id="e-opm" data-d="opmerking" maxlength="600" placeholder="Bv. ongeveer 70 cm lang. Geen speelgoed voor kleine kinderen.">${esc(d.opmerking || '')}</textarea></div>
          <label class="check"><input type="checkbox" data-d="kleurkeuze" ${d.kleurkeuze !== false ? 'checked' : ''}> Koper mag zelf de kleuren kiezen</label>
          <label class="check"><input type="checkbox" data-d="zichtbaar" ${d.zichtbaar !== false ? 'checked' : ''}> Zichtbaar in de shop</label>
        </div>
        <div class="panel" style="margin-top:20px">
          <h3>📸 Extra foto's en filmpje</h3>
          <p class="muted small">De koper ziet ze onder de hoofdfoto. Alleen de hoofdfoto kan de koper inkleuren. Een filmpje mag maximaal ${MAX_VIDEO_MB} MB zijn.</p>
          <div class="ed-media">
            ${ED.media.map((m, i) => `<div class="ed-media-item" data-m="${i}">
              ${m.video ? `<video muted playsinline preload="metadata" ${m.dataURL ? `src="${m.dataURL}"` : `data-msrc="${esc(m.path)}"`}></video>` : `<img alt="" ${m.dataURL ? `src="${m.dataURL}"` : `data-msrc="${esc(m.path)}"`}>`}
              <div class="ed-media-btns">
                <button class="iconbtn" data-ed="m-left" type="button" aria-label="Naar links" ${i === 0 ? 'disabled' : ''}>←</button>
                <button class="iconbtn" data-ed="m-del" type="button" aria-label="Verwijderen">🗑️</button>
                <button class="iconbtn" data-ed="m-right" type="button" aria-label="Naar rechts" ${i === ED.media.length - 1 ? 'disabled' : ''}>→</button>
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
  root.onclick = edClick; root.oninput = edInput; root.onchange = edChange; root.onsubmit = (e) => e.preventDefault();
  if (has) { paintCanvas(); bindPainting(); }
  loadMediaThumbs();
}

async function loadMediaThumbs() {
  for (const el of $$('[data-msrc]')) {
    try { el.src = await urlFor(el.dataset.msrc); } catch { /* geen voorbeeld */ }
  }
}

const readAsDataURL = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });

async function addMedia(files) {
  for (const file of files) {
    const type = file.type || '';
    const video = type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
    try {
      if (video) {
        if (file.size > MAX_VIDEO_MB * 1024 * 1024) { alert(`"${file.name}" is te groot (${(file.size / 1048576).toFixed(1)} MB). Maximaal ${MAX_VIDEO_MB} MB: maak het filmpje korter.`); continue; }
        const ext = (file.name.match(/\.(mp4|webm|mov|m4v)$/i)?.[1] || (type.includes('webm') ? 'webm' : type.includes('quicktime') ? 'mov' : 'mp4')).toLowerCase();
        ED.media.push({ video: true, ext, dataURL: await readAsDataURL(file) });
      } else if (type === 'image/gif') {
        if (file.size > MAX_VIDEO_MB * 1024 * 1024) { alert(`"${file.name}" is te groot. Maximaal ${MAX_VIDEO_MB} MB.`); continue; }
        ED.media.push({ video: false, ext: 'gif', dataURL: await readAsDataURL(file) });
      } else {
        const { url, ext } = await shrinkImage(file, 1200);
        ED.media.push({ video: false, ext, dataURL: url });
      }
    } catch (e) { alert(`"${file.name}" kon niet geladen worden.`); }
  }
  drawEditor();
}

async function shrinkImage(file, max) {
  let bmp;
  try { bmp = await createImageBitmap(file); }
  catch { bmp = await loadImage(URL.createObjectURL(file)); }
  const sw = bmp.width || bmp.naturalWidth, sh = bmp.height || bmp.naturalHeight;
  const s = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas'); c.width = Math.round(sw * s); c.height = Math.round(sh * s);
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height);
  let url = c.toDataURL('image/webp', 0.86), ext = 'webp';
  if (!url.startsWith('data:image/webp')) { url = c.toDataURL('image/jpeg', 0.88); ext = 'jpg'; }
  return { url, ext };
}

function zoneCounts() {
  const c = new Array(MAX_ZONES + 1).fill(0);
  for (let i = 0; i < ED.labels.length; i++) c[ED.labels[i]]++;
  return c;
}

let raf = 0;
function paintCanvas() {
  const cv = document.getElementById('ed-canvas');
  if (!cv) return;
  const x = cv.getContext('2d');
  if (ED.view === 'photo') { x.putImageData(ED.photo, 0, 0); return; }
  if (ED.view === 'preview') {
    const rc = new Recolorer(ED.photo, ED.labels);
    if (!ED.preview) randomPreview();
    x.putImageData(rc.render(choicesFor(ED.d, ED.preview, Object.fromEntries(A.kleuren.map((k) => [k.id, k])))), 0, 0);
    return;
  }
  const { w, h, labels } = ED;
  const src = ED.photo.data;
  const out = new ImageData(w, h); const o = out.data;
  const zc = ZONE_COLORS.map(hexToRgb);
  for (let i = 0; i < labels.length; i++) {
    const p = i * 4, z = labels[i];
    let r = src[p], g = src[p + 1], b = src[p + 2];
    if (z) {
      const c = zc[(z - 1) % zc.length];
      const edge = (i % w > 0 && labels[i - 1] !== z) || (i % w < w - 1 && labels[i + 1] !== z) || (i >= w && labels[i - w] !== z) || (i < labels.length - w && labels[i + w] !== z);
      if (edge) { r = 30; g = 27; b = 46; }
      else { r = r * 0.45 + c[0] * 0.55; g = g * 0.45 + c[1] * 0.55; b = b * 0.45 + c[2] * 0.55; }
    } else {
      // niet inkleurbaar: licht geblokt
      const chk = ((((i % w) >> 3) + (((i / w) | 0) >> 3)) & 1) ? 235 : 250;
      r = r * 0.35 + chk * 0.65; g = g * 0.35 + chk * 0.65; b = b * 0.35 + chk * 0.65;
    }
    o[p] = r; o[p + 1] = g; o[p + 2] = b; o[p + 3] = 255;
  }
  x.putImageData(out, 0, 0);
}

function randomPreview() {
  const stock = A.kleuren.filter((k) => k.voorraad);
  ED.preview = Object.fromEntries(ED.d.zones.map((z) => [z.id, stock[Math.floor(Math.random() * stock.length)]?.id]));
}

function bindPainting() {
  const cv = document.getElementById('ed-canvas');
  let painting = false, last = null;
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * ED.w / r.width, (e.clientY - r.top) * ED.h / r.height]; };
  const dab = (x0, y0) => {
    const rad = ED.size * ED.w / 600;
    const r2 = rad * rad;
    for (let y = Math.max(0, Math.floor(y0 - rad)); y <= Math.min(ED.h - 1, Math.ceil(y0 + rad)); y++)
      for (let x = Math.max(0, Math.floor(x0 - rad)); x <= Math.min(ED.w - 1, Math.ceil(x0 + rad)); x++)
        if ((x - x0) ** 2 + (y - y0) ** 2 <= r2) ED.labels[y * ED.w + x] = ED.brush;
  };
  const stroke = (e) => {
    const [x, y] = pos(e);
    if (last) { const n = Math.ceil(Math.hypot(x - last[0], y - last[1]) / 3) || 1; for (let k = 1; k <= n; k++) dab(last[0] + (x - last[0]) * k / n, last[1] + (y - last[1]) * k / n); }
    else dab(x, y);
    last = [x, y];
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; paintCanvas(); });
  };
  cv.addEventListener('pointerdown', (e) => {
    if (ED.view !== 'zones') { ED.view = 'zones'; drawEditor(); return; }
    painting = true; last = null; cv.setPointerCapture(e.pointerId);
    ED.undo.push(ED.labels.slice()); if (ED.undo.length > 15) ED.undo.shift();
    ED.maskChanged = true;
    stroke(e);
  });
  cv.addEventListener('pointermove', (e) => { if (painting) stroke(e); });
  const end = () => { if (painting) { painting = false; drawEditor(); } };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
}

function edInput(e) {
  const el = e.target;
  if (el.dataset.d) {
    ED.d[el.dataset.d] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? (el.value.trim() === '' ? null : Number(el.value)) : el.value;
    if (el.dataset.d === 'prijs' || el.dataset.d === 'productieprijs') updateProfit();
    if (['gram', 'printuren', 'platen'].includes(el.dataset.d)) updateCalc();
  }
  if (el.dataset.dim) {
    const v = el.value.trim() === '' ? null : Number(el.value.replace(',', '.'));
    ED.d.afmetingen[el.dataset.dim] = v;
  }
  const zEl = el.closest('.ed-zone');
  if (zEl && el.dataset.zf === 'naam') ED.d.zones.find((z) => z.id === Number(zEl.dataset.z)).naam = el.value;
  if (zEl && el.dataset.zf === 'schaduw') { ED.d.zones.find((z) => z.id === Number(zEl.dataset.z)).schaduw = Number(el.value); if (ED.view === 'preview') paintCanvas(); }
  if (el.dataset.ed === 'size') ED.size = Number(el.value);
  if (el.dataset.ed === 'bgtol') ED.bgTol = Number(el.value);
  if (el.dataset.ed === 'mergetol') ED.mergeTol = Number(el.value);
}

async function edChange(e) {
  const el = e.target;
  if (el.dataset.d === 'zichtbaar' || el.dataset.d === 'kleurkeuze' || el.dataset.d === 'montage') ED.d[el.dataset.d] = el.checked;
  if (el.dataset.ed === 'file' && el.files[0]) return newPhoto(el.files[0]);
  if (el.dataset.ed === '3mf' && el.files[0]) return load3mf(el.files[0], el);
  if (el.dataset.ed === 'media' && el.files.length) return addMedia([...el.files]);
  const zEl = el.closest('.ed-zone');
  if (!zEl) return;
  const id = Number(zEl.dataset.z);
  if (el.dataset.zf === 'fotokleur') { ED.d.zones.find((z) => z.id === id).fotokleur = el.value; if (ED.view === 'preview') paintCanvas(); }
  if (el.dataset.zf === 'merge' && el.value) {
    const into = Number(el.value);
    snapshot();
    for (let i = 0; i < ED.labels.length; i++) if (ED.labels[i] === id) ED.labels[i] = into;
    ED.d.zones = ED.d.zones.filter((z) => z.id !== id);
    renumber(); drawEditor();
  }
}

function snapshot() { ED.undo.push(ED.labels.slice()); if (ED.undo.length > 15) ED.undo.shift(); ED.maskChanged = true; }

function edClick(e) {
  const v = e.target.closest('[data-view]');
  if (v) { ED.view = v.dataset.view; if (ED.view === 'preview') randomPreview(); drawEditor(); return; }
  const b = e.target.closest('[data-brush]');
  if (b) { ED.brush = Number(b.dataset.brush); ED.view = 'zones'; drawEditor(); return; }
  const act = e.target.closest('[data-ed]')?.dataset.ed;
  if (!act) return;
  if (act === 'cancel') {
    if (!confirm('Terug zonder deze print te bewaren?')) return;
    ED = null; drawDash();
  } else if (act === 'undo' && ED.undo.length) {
    ED.labels = ED.undo.pop(); drawEditor();
  } else if (act === 'detect') {
    snapshot(); runDetection(); drawEditor();
  } else if (act === 'add-zone') {
    const used = new Set(ED.d.zones.map((z) => z.id));
    let id = 1; while (used.has(id)) id++;
    ED.d.zones.push({ id, naam: `Onderdeel ${id}`, fotokleur: A.kleuren[0]?.id, schaduw: 1 });
    ED.brush = id; ED.view = 'zones'; drawEditor();
  } else if (act === 'del-zone') {
    const id = Number(e.target.closest('.ed-zone').dataset.z);
    snapshot();
    for (let i = 0; i < ED.labels.length; i++) if (ED.labels[i] === id) ED.labels[i] = 0;
    ED.d.zones = ED.d.zones.filter((z) => z.id !== id);
    renumber(); drawEditor();
  } else if (act === 'm-left' || act === 'm-right' || act === 'm-del') {
    const i = Number(e.target.closest('[data-m]').dataset.m);
    if (act === 'm-del') { if (!confirm('Deze foto of dit filmpje weghalen?')) return; ED.media.splice(i, 1); }
    else { const j = act === 'm-left' ? i - 1 : i + 1; [ED.media[i], ED.media[j]] = [ED.media[j], ED.media[i]]; }
    drawEditor();
  } else if (act === 'use-voorstel') {
    const r = berekenPrijs(ED.d, A.inst);
    if (!r) return;
    ED.d.prijs = r.voorstel; $('#e-prijs').value = r.voorstel; updateProfit();
    C.toast(`Verkoopprijs ingesteld op ${C.euro(r.voorstel)}`);
  } else if (act === 'done') finishEditor();
}

async function load3mf(file, input) {
  const info = $('[data-3mfinfo]');
  info.textContent = 'Bestand inlezen…';
  try {
    const r = await read3mf(file);
    Object.assign(ED.d, { gram: r.gram, printuren: r.printuren, platen: r.platen });
    for (const k of ['gram', 'printuren', 'platen']) { const el = $(`[data-d="${k}"]`); if (el) el.value = ED.d[k]; }
    info.innerHTML = `✅ Ingelezen uit <b>${esc(file.name)}</b>: ${r.platen} ${r.platen === 1 ? 'plaat' : 'platen'}, ${r.gram} g, ${r.printuren.toLocaleString('nl-BE')} u${r.filament.length ? ' · ' + esc(r.filament.join(', ')) : ''}.${r.geslicedePlaten < r.platen ? ` <b>Let op:</b> maar ${r.geslicedePlaten} van de ${r.platen} platen zijn geslicet.` : ''}`;
    updateCalc();
  } catch (e) {
    info.innerHTML = `<span class="err">${esc(e.message)}</span>`;
  }
  input.value = '';
}

/** Zones opnieuw nummeren 1..n (in volgorde van de lijst). */
function renumber() {
  const map = new Uint8Array(MAX_ZONES + 1);
  ED.d.zones.forEach((z, i) => { map[z.id] = i + 1; z.id = i + 1; });
  for (let i = 0; i < ED.labels.length; i++) ED.labels[i] = map[ED.labels[i]];
  ED.maskChanged = true;
  if (!ED.d.zones.some((z) => z.id === ED.brush)) ED.brush = ED.d.zones[0]?.id ?? 0;
}

async function newPhoto(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); }
  catch { bmp = await loadImage(URL.createObjectURL(file)); }
  const sw = bmp.width || bmp.naturalWidth, sh = bmp.height || bmp.naturalHeight;
  const s = Math.min(1, 900 / Math.max(sw, sh));
  const w = Math.round(sw * s), h = Math.round(sh * s);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, w, h);
  let url = c.toDataURL('image/webp', 0.86);
  if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/jpeg', 0.88);
  ED.w = w; ED.h = h; ED.photo = x.getImageData(0, 0, w, h); ED.photoURL = url;
  ED.photoChanged = true; ED.maskChanged = true; ED.undo = [];
  runDetection();
  ED.view = 'zones';
  drawEditor();
  C.toast('Zones herkend! Controleer ze even en geef ze een naam.');
}

/* ----- Automatische zone-herkenning (zie zones.js) ----- */
function nearestColor(rgb) {
  const t = toLab(...rgb);
  let best = A.kleuren[0]?.id, bd = Infinity;
  for (const k of A.kleuren) { const l = toLab(...hexToRgb(k.hex)); const d = Math.hypot(t[0] - l[0], t[1] - l[1], t[2] - l[2]); if (d < bd) { bd = d; best = k.id; } }
  return best;
}

function runDetection() {
  const { labels, zones } = detectZones(ED.photo, ED.bgTol, ED.mergeTol);
  ED.labels = labels;
  const oldNames = ED.d.zones.map((z) => z.naam);
  ED.d.zones = zones.map((z, i) => ({ id: z.id, naam: oldNames[i] || `Onderdeel ${i + 1}`, fotokleur: nearestColor(z.rgb), schaduw: 1 }));
  renumber();
  ED.maskChanged = true;
  ED.brush = ED.d.zones[0]?.id ?? 0;
  ED.preview = null;
}

function finishEditor() {
  const d = ED.d, err = $('[data-ederr]');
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
  for (const [k, l] of [['hoogte', 'hoogte'], ['breedte', 'breedte'], ['diepte', 'diepte']]) {
    const v = d.afmetingen[k];
    if (v == null) delete d.afmetingen[k];
    else if (!(v > 0) || v > 10000) problems.push(`Vul een geldige ${l} in (in mm), of laat het vak leeg.`);
    else d.afmetingen[k] = Math.round(v * 10) / 10;
  }
  if (!ED.photo) problems.push('Kies een foto.');
  const counts = ED.photo ? zoneCounts() : [];
  if (ED.photo && !d.zones.some((z) => counts[z.id] > 0)) problems.push('Er moet minstens één kleurzone zijn.');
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
  if (ED.isNew) d.id = uniqueId(d.naam, A.producten.map((p) => p.id));
  const stamp = Date.now().toString(36);
  if (ED.photoChanged) {
    dropFile(ED.orig?.foto);
    const ext = ED.photoURL.startsWith('data:image/webp') ? 'webp' : 'jpg';
    d.foto = `img/producten/${d.id}-${stamp}.${ext}`;
    A.pending.set(d.foto, { dataURL: ED.photoURL });
  }
  if (ED.maskChanged || ED.photoChanged) {
    dropFile(ED.orig?.masker);
    d.masker = `img/producten/${d.id}-${stamp}-zones.png`;
    A.pending.set(d.masker, { dataURL: encodeLabels(ED.labels, ED.w, ED.h) });
  }
  // extra foto's en filmpje
  const keep = new Set(ED.media.filter((m) => m.path).map((m) => m.path));
  (ED.orig?.fotos || []).filter((f) => !keep.has(f)).forEach(dropFile);
  d.fotos = ED.media.map((m, i) => {
    if (m.path) return m.path;
    const path = `img/producten/${d.id}-${stamp}-extra${i + 1}.${m.ext}`;
    A.pending.set(path, { dataURL: m.dataURL });
    return path;
  });
  if (ED.inboxPath) A.deletes.add(ED.inboxPath); // foto zit nu bij de print: uit de inbox halen
  if (ED.isNew) A.producten.push(d);
  else A.producten[A.producten.indexOf(ED.orig)] = d;
  A.dirty.add('producten');
  ED = null; A.tab = 'prints';
  drawDash();
  C.toast('👍 Print klaar. Vergeet niet op "Opslaan & online zetten" te klikken.', 5000);
}
