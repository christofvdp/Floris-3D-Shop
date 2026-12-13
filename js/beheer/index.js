// Beheer voor Floris (#/beheer): kleuren (voorraad), prints, verkoop en instellingen.
// Wijzigingen worden met één klik als commit in de GitHub-repository gezet; GitHub Pages zet ze daarna online.
//
// Opbouw van deze map:
//   index.js        dit bestand: mount() en welk scherm getoond wordt
//   state.js        gedeelde toestand (st) en kleine helpers
//   login.js        schermen "instellen" en "ontgrendelen", gegevens ophalen
//   kluis.js        GitHub-sleutel versleuteld bewaren op het toestel
//   github.js       GitHub-API: lezen en committen
//   dashboard.js    tabbladen, opslaan-balk, klikken doorgeven, opslaan
//   tabs/*.js       de vier tabbladen (kleuren, prints, verkoop, instellingen)
//   editor.js       een print maken of bewerken (gegevens, prijs, foto's)
//   zones-editor.js de foto met kleurzones: tekenen, penseel, automatisch herkennen
//   media.js        foto's en filmpjes inlezen en verkleinen
//
// Elk scherm tekent met innerHTML in st.root en zet zelf st.root.onclick/oninput/onchange/onsubmit.
import { st, isDirty } from './state.js';
import { drawSetup, drawUnlock, drawLoad } from './login.js';
import { hasVault } from './kluis.js';
import { drawDash } from './dashboard.js';

/** Start het beheer in `el`. Geeft een opruimfunctie terug (voor als je het beheer verlaat). */
export function mount(el) {
  st.root = el;
  window.addEventListener('beforeunload', onUnload);
  draw();
  return () => {
    window.removeEventListener('beforeunload', onUnload);
    st.root.onclick = st.root.oninput = st.root.onchange = st.root.onsubmit = null;
  };
}

/** Waarschuwen bij sluiten van het tabblad als er nog niet-opgeslagen wijzigingen zijn. */
function onUnload(e) { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } }

/** Het juiste scherm tonen: instellen → ontgrendelen → laden → dashboard (of editor). */
export function draw() {
  if (!st.token) return hasVault() ? drawUnlock() : drawSetup();
  if (!st.data) return drawLoad();
  drawDash();
}
