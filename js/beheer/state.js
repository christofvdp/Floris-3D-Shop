// Gedeelde toestand van het beheer. Alle beheer-modules lezen en schrijven dit ene object.
//
//   st.root   het <main>-element waarin het beheer tekent
//   st.token  ontgrendelde GitHub-sleutel (enkel in het geheugen, nooit onversleuteld bewaard)
//   st.data   werkkopie van de gegevens zolang er niet opgeslagen is (null = nog niet geladen):
//             { kleuren, producten, inst,             inhoud van data/*.json
//               dirty: Set('kleuren'|'producten'|'inst'),  welke JSON-bestanden gewijzigd zijn
//               pending: Map(pad → { dataURL }),     nieuwe foto's/maskers/filmpjes die nog geüpload moeten worden
//               deletes: Set(pad),                   bestanden die bij het opslaan gewist worden
//               saved: Set(pad),                     bestanden die al in de repository staan
//               blobs: Map(pad → objectURL),         voorbeelden van bestanden die nog niet op de site staan
//               inbox: [pad],                        foto's van de iPhone-opdracht in img/inbox/
//               versions: { pad: sha },              versie van data/*.json bij het laden (zie dashboard.js → save)
//               tab }                                gekozen tabblad
//   st.edit   de print die in de editor openstaat (null = geen), zie editor.js
export const st = { root: null, token: null, data: null, edit: null };

/** querySelector binnen het beheer. */
export const $ = (s, el = st.root) => el.querySelector(s);
export const $$ = (s, el = st.root) => [...el.querySelectorAll(s)];

/** Zijn er wijzigingen die nog niet online staan? */
export const isDirty = () => !!st.data && (st.data.dirty.size > 0 || st.data.pending.size > 0 || st.data.deletes.size > 0);
