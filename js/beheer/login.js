// Eerste schermen van het beheer: sleutel instellen (één keer per toestel), ontgrendelen met de code,
// en daarna alle gegevens ophalen uit de repository.
import { CONFIG } from '../config.js';
import { esc } from '../lib/util.js';
import { st, $ } from './state.js';
import { lockToken, unlockToken, forgetVault } from './kluis.js';
import { gh, readJSON, readInbox, dataVersions } from './github.js';
import { draw } from './index.js';
import { drawDash } from './dashboard.js';

export function drawSetup() {
  st.root.innerHTML = `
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
  st.root.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('.err'), btn = $('button[type=submit]');
    const tok = $('#a-tok').value.trim(), c1 = $('#a-c1').value, c2 = $('#a-c2').value;
    const fail = (m) => { err.textContent = m; err.hidden = false; btn.disabled = false; btn.textContent = 'Bewaar & open beheer'; };
    if (c1.length < 4) return fail('Je code moet minstens 4 tekens hebben.');
    if (c1 !== c2) return fail('De twee codes zijn niet hetzelfde.');
    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Sleutel testen…';
    try {
      await gh('', { token: tok });
      await gh(`/contents/data/kleuren.json?ref=${CONFIG.github.branch}`, { token: tok });
    } catch (x) {
      return fail(x.status === 401 ? 'Deze sleutel werkt niet (verkeerd of verlopen).' : x.status === 404 ? 'De sleutel heeft geen toegang tot de shop-repository.' : 'Kon GitHub niet bereiken: ' + x.message);
    }
    await lockToken(tok, c1);
    st.token = tok;
    draw();
  };
}

export function drawUnlock() {
  st.root.innerHTML = `
  <div class="wrap adm adm-narrow">
    <h1>🔒 Beheer</h1>
    <form class="panel" data-form="unlock" autocomplete="off">
      <div class="field"><label for="a-code">Je code</label><input id="a-code" type="password" required autocomplete="current-password" autofocus></div>
      <p class="err" hidden></p>
      <button class="btn big wide" type="submit">Open beheer</button>
    </form>
    <p style="margin-top:14px"><button class="linkbtn" data-act="reset-vault" type="button">Code vergeten of nieuwe sleutel? Opnieuw instellen</button></p>
  </div>`;
  st.root.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('.err'), btn = $('button[type=submit]');
    btn.disabled = true;
    try { st.token = await unlockToken($('#a-code').value); draw(); }
    catch { await new Promise((r) => setTimeout(r, 900)); err.textContent = 'Die code klopt niet.'; err.hidden = false; btn.disabled = false; $('#a-code').select(); }
  };
  st.root.onclick = (e) => {
    if (e.target.closest('[data-act="reset-vault"]') && confirm('De opgeslagen sleutel op dit toestel wissen? Je moet daarna je GitHub-sleutel opnieuw ingeven.')) {
      forgetVault(); draw();
    }
  };
}

export async function drawLoad() {
  st.root.innerHTML = `<div class="loading" role="status"><span class="spinner"></span> Gegevens ophalen…</div>`;
  try {
    const [versions, k, p, i, inbox] = await Promise.all([dataVersions(), readJSON('data/kleuren.json'), readJSON('data/producten.json'), readJSON('data/instellingen.json'), readInbox()]);
    st.data = {
      kleuren: k.kleuren, producten: p.producten, inst: i,
      dirty: new Set(), pending: new Map(), deletes: new Set(), blobs: new Map(),
      saved: new Set(p.producten.flatMap((x) => [x.foto, x.masker, ...(x.fotos || [])])),
      tab: 'kleuren', inbox, versions,
    };
    drawDash();
  } catch (e) {
    if (e.status === 401) { st.token = null; st.root.innerHTML = `<div class="wrap adm adm-narrow"><h1>Sleutel verlopen</h1><p>Je GitHub-sleutel werkt niet meer. Maak een nieuwe en stel het beheer opnieuw in.</p><button class="btn" data-act="reset-vault">Opnieuw instellen</button></div>`; st.root.onclick = (ev) => { if (ev.target.closest('[data-act]')) { forgetVault(); draw(); } }; return; }
    st.root.innerHTML = `<div class="wrap adm adm-narrow"><h1>Oeps</h1><p class="warn">${esc(e.message)}</p><button class="btn" onclick="location.reload()">Opnieuw proberen</button></div>`;
  }
}
