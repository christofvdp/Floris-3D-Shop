// Het dashboard van het beheer: tabbladen, de opslaan-balk, het doorgeven van klikken en invoer
// aan het juiste tabblad, en het opslaan van alle wijzigingen in één commit.
import { esc, clone } from '../lib/util.js';
import { setData } from '../shop/data.js';
import { toast } from '../shop/ui.js';
import { st, isDirty } from './state.js';
import { readRaw, commitFiles, dataVersions } from './github.js';
import { draw } from './index.js';
import { drawEditor } from './editor.js';
import * as kleuren from './tabs/kleuren.js';
import * as prints from './tabs/prints.js';
import * as verkoop from './tabs/verkoop.js';
import * as instellingen from './tabs/instellingen.js';

/**
 * De tabbladen. Elk tabblad-module exporteert html() en eventueel afterDraw(), onInput(el), onChange(el),
 * forms ({ data-form: fn(form) }) en acts ({ data-act: fn(event, rij-index) }).
 */
const TABS = [
  { id: 'kleuren', label: '🎨 Kleuren', mod: kleuren },
  { id: 'prints', label: '🧩 Prints', mod: prints },
  { id: 'verkoop', label: '🧾 Verkoop', mod: verkoop },
  { id: 'instellingen', label: '⚙️ Instellingen', mod: instellingen },
];
const tabMod = () => (TABS.find((t) => t.id === st.data.tab) || TABS[3]).mod;

/** Algemene knoppen + de knoppen van alle tabbladen. */
const ACTS = {
  lock() { st.token = null; draw(); },
  save,
  ...kleuren.acts, ...prints.acts, ...instellingen.acts,
};

/** Dashboard tekenen (of de editor, als er een print openstaat). */
export function drawDash() {
  if (st.edit) return drawEditor();
  const t = st.data.tab;
  st.root.innerHTML = `
  <div class="wrap adm">
    <div class="adm-top">
      <h1>Hoi ${esc(st.data.inst.verkoper || 'Floris')}! 👋</h1>
      <div class="adm-top-btns"><a class="btn small alt" href="#/">Bekijk shop</a><button class="btn small alt" data-act="lock" type="button">🔒 Vergrendel</button></div>
    </div>
    <div class="tabs" role="tablist">
      ${TABS.map(({ id, label }) => `<button class="tab" role="tab" aria-selected="${t === id}" data-tab="${id}" type="button">${label}</button>`).join('')}
    </div>
    <div class="tabpanel">${tabMod().html()}</div>
  </div>
  ${saveBar()}`;
  tabMod().afterDraw?.();
  st.root.onsubmit = onSubmit; st.root.onclick = onClick; st.root.oninput = onInput; st.root.onchange = onChange;
}

function onClick(e) {
  const tab = e.target.closest('[data-tab]');
  if (tab) { st.data.tab = tab.dataset.tab; drawDash(); return; }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act || !ACTS[act]) return;
  const i = Number(e.target.closest('[data-i]')?.dataset.i);
  ACTS[act](e, i);
}
function onInput(e) { tabMod().onInput?.(e.target); }
function onChange(e) { tabMod().onChange?.(e.target); }
function onSubmit(e) {
  e.preventDefault();
  tabMod().forms?.[e.target.dataset.form]?.(e.target);
}


/** De balk onderaan "Opslaan & online zetten" (leeg als er niets gewijzigd is). */
export function saveBar() {
  if (!isDirty()) return '';
  return `<div class="savebar"><div class="wrap savebar-in"><span>✏️ Je hebt wijzigingen die nog niet online staan.</span>
    <button class="btn mint" data-act="save" type="button">Opslaan &amp; online zetten</button></div></div>`;
}
export function refreshSaveBar() {
  const old = document.querySelector('.savebar');
  const html = saveBar();
  if (old) old.remove();
  if (html) st.root.insertAdjacentHTML('beforeend', html);
}
/** Een JSON-bestand ('kleuren' | 'producten' | 'inst') als gewijzigd markeren. */
export function markDirty(what) { st.data.dirty.add(what); refreshSaveBar(); }

/** Een adres om een bestand uit de repository te tonen: nog niet opgeslagen, al online, of rechtstreeks van GitHub. */
export async function urlFor(path) {
  if (st.data.pending.has(path)) return st.data.pending.get(path).dataURL;
  if (st.data.blobs.has(path)) return st.data.blobs.get(path);
  // eerst de gewone site proberen, anders rechtstreeks van GitHub (nieuwe bestanden staan nog niet online)
  const ok = await fetch(path, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok).catch(() => false);
  if (ok) return path;
  const url = URL.createObjectURL(await (await readRaw(path)).blob());
  st.data.blobs.set(path, url);
  return url;
}

/** Een bestand laten wegvallen: niet meer uploaden, en wissen als het al in de repository staat. */
export function dropFile(path) {
  if (!path) return;
  if (st.data.pending.has(path)) st.data.pending.delete(path);
  if (st.data.saved.has(path)) st.data.deletes.add(path);
}

/** Id uit een naam: kleine letters, zonder accenten, met streepjes, uniek binnen `taken` (bv. "Groene vis" → groene-vis-2). */
export function uniqueId(name, taken) {
  const base = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
  let id = base, n = 2;
  while (taken.includes(id)) id = `${base}-${n++}`;
  return id;
}

/** Alle wijzigingen in één commit naar GitHub sturen. */
async function save() {
  const btn = document.querySelector('.savebar .btn');
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Opslaan…';
  const files = [];
  const json = (o) => JSON.stringify(o, null, 2) + '\n';
  if (st.data.dirty.has('kleuren')) files.push({ path: 'data/kleuren.json', text: json({ kleuren: st.data.kleuren }) });
  if (st.data.dirty.has('producten') || st.data.pending.size || st.data.deletes.size) files.push({ path: 'data/producten.json', text: json({ producten: st.data.producten }) });
  if (st.data.dirty.has('inst')) files.push({ path: 'data/instellingen.json', text: json(st.data.inst) });
  for (const [path, f] of st.data.pending) files.push({ path, base64: f.dataURL.split(',')[1] });
  const what = [st.data.dirty.has('kleuren') && 'kleuren', (st.data.dirty.has('producten') || st.data.pending.size) && 'prints', st.data.dirty.has('inst') && 'instellingen'].filter(Boolean).join(', ');
  try {
    if (!(await noOneElseChanged(files))) { btn.disabled = false; btn.textContent = 'Opslaan & online zetten'; return; }
    const shas = await commitFiles(files, [...st.data.deletes], `Beheer: ${what || 'wijzigingen'} bijgewerkt`);
    Object.assign(st.data.versions, shas);
    for (const path of st.data.pending.keys()) st.data.saved.add(path);
    for (const path of st.data.deletes) st.data.saved.delete(path);
    st.data.inbox = st.data.inbox.filter((path) => !st.data.deletes.has(path));
    st.data.dirty.clear(); st.data.pending.clear(); st.data.deletes.clear();
    setData({ kleuren: clone(st.data.kleuren), producten: clone(st.data.producten), inst: clone(st.data.inst) });
    drawDash();
    toast('✅ Opgeslagen! Binnen ±1 minuut staat het online.', 6000);
  } catch (e) {
    console.error(e);
    btn.disabled = false; btn.textContent = 'Opnieuw proberen';
    alert(e.status === 401 ? 'Je sleutel werkt niet meer (verlopen?). Maak een nieuwe en stel het beheer opnieuw in via Instellingen.'
      : e.status === 403 || e.status === 404 ? 'Je sleutel mag niet schrijven. Controleer of hij "Contents: Read and write" heeft voor deze repository.'
        : 'Opslaan mislukt: ' + e.message + '\nJe wijzigingen zijn niet verloren; probeer opnieuw.');
  }
}

/**
 * Werd een JSON-bestand dat we gaan overschrijven intussen elders aangepast (ander toestel of tabblad)?
 * Dan eerst vragen, want opslaan zou die andere wijzigingen wissen. true = doorgaan.
 */
async function noOneElseChanged(files) {
  const now = await dataVersions();
  const changed = files.filter((f) => f.path.startsWith('data/') && st.data.versions[f.path] && now[f.path] !== st.data.versions[f.path]);
  if (!changed.length) return true;
  const names = changed.map((f) => f.path.replace('data/', '')).join(', ');
  return confirm(`Let op: ${names} werd intussen ook ergens anders aangepast (op een ander toestel of in een ander tabblad).\n\n`
    + `Als je nu opslaat, gaan die andere wijzigingen verloren.\n\nOK = toch opslaan\nAnnuleren = niet opslaan (herlaad dan de pagina en doe je wijziging opnieuw)`);
}
