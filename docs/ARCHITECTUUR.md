# Hoe de webshop in elkaar zit (voor programmeurs)

Deze pagina is voor wie aan de code werkt. De handleiding voor Floris staat in de [README](../README.md).

## In één oogopslag

- **Statische site** op GitHub Pages: HTML, CSS en JavaScript-modules, **geen build-stap**, geen framework, geen npm-pakketten in de site zelf.
- **Gegevens** staan als JSON in `data/`. Het beheer (`#/beheer`) past ze aan door rechtstreeks te committen via de GitHub-API; GitHub Pages zet ze daarna online (±1 minuut).
- **Bestellingen** gaan als e-mail via [Web3Forms](https://web3forms.com) en (best effort) naar een privé Google Sheet via een Apps Script-web-app. Klantgegevens komen **nooit** in deze openbare repository.
- **Inkleuren** gebeurt in de browser op een `<canvas>`: per print is er een foto en een *zonemasker* dat zegt welke pixel bij welk onderdeel hoort.
- Alles is in het Nederlands (Vlaams): teksten, namen van bestanden, variabelen en commentaar. Code is ES2022, zonder transpiler; doelbrowsers zijn recente Safari (iPhone) en Chrome.

## Mappen en bestanden

```
index.html              de enige HTML-pagina; laadt css/style.css en js/app.js
css/style.css           alle vormgeving (winkel + beheer), variabelen in :root
fonts/                  lettertypes, lokaal (geen Google Fonts)
data/                   kleuren.json, producten.json, instellingen.json (zie "Gegevens")
img/producten/          productfoto's (.webp/.jpg), zonemaskers (-zones.png), extra foto's/filmpjes
img/inbox/              foto's van de iPhone-opdracht die nog geen print zijn (kan ontbreken)
docs/google-sheet/      Apps Script voor de klantenlijst + handleiding
tests/                  unit-tests en stresstests (zie tests/README.md)

js/app.js               start: mandje laden, data laden, router (#/…) → juiste pagina
js/config.js            vaste technische instellingen: Web3Forms-sleutel, Apps Script-URL, repository

js/lib/                 losse bouwstenen zonder kennis van de pagina's
  util.js               $, $$, esc (HTML-escaping), euro, todayISO, isVideo, …
  recolor.js            inkleurmotor (Recolorer) + zonemasker lezen/schrijven
  zones.js              automatische herkenning van kleurzones op een foto
  bambu.js              gram/printuren/platen uit een geslicede Bambu Studio .3mf (zip) halen
  prijs.js              rekensleutel: productieprijs, voorgestelde prijs, winst
  klantenlijst.js       POST naar de Apps Script-web-app (privé Google Sheet)

js/shop/                de winkel voor bezoekers
  data.js               gedeelde toestand S (kleuren, producten, instellingen) + vragen erover
  mandje.js             het mandje (localStorage), controle tegen voorraad, prijs per regel
  bestelling.js         gsm-controle, bestelnummer, overzicht en versturen van een bestelling
  offerte.js            offerte voor een MakerWorld-model: link controleren, mailtekst, versturen (enkel mail)
  ui.js                 toast, mandje-teller, paginatitel, confetti
  paginas/*.js          één bestand per pagina: home, product, mandje, bedankt, offerte, info (+privacy)

js/beheer/              het beheer voor Floris (wordt pas geladen op #/beheer)
  index.js              mount() en welk scherm getoond wordt
  state.js              gedeelde toestand st (sleutel, werkkopie, editor)
  login.js, kluis.js    sleutel instellen / ontgrendelen; sleutel versleuteld bewaren
  github.js             GitHub-API: lezen, committen, inbox
  dashboard.js          tabbladen, opslaan-balk, klikken doorgeven, opslaan
  tabs/*.js             kleuren, prints (+inbox), verkoop, instellingen
  editor.js             een print maken/bewerken
  zones-editor.js       foto met zones: tekenen, penseel, herkenning
  media.js              foto's/filmpjes inlezen en verkleinen
```

## Hoe een pagina werkt

`js/app.js` leest het stuk na `#` en roept `render(app, { params, isCurrent })` van de juiste pagina op.
Een pagina tekent met `innerHTML` in `<main id="app">` en mag een **opruimfunctie** teruggeven
(luisteraars weghalen, timers stoppen); de router roept die op vóór de volgende pagina.

Een pagina die iets moet laden (bv. de foto op de productpagina) controleert na elke `await`
met `isCurrent()` of de bezoeker intussen niet al naar een andere pagina ging. Doe dat ook in nieuwe pagina's:
anders blijven er klik-luisteraars hangen die op de verkeerde pagina reageren.

Klikken worden met **één luisteraar per pagina** opgevangen (event delegation): knoppen hebben
`data-act="…"`, `data-q`, `data-ci`, … en de luisteraar zoekt met `closest()` welke knop het was.

**Veiligheid:** alles wat uit de JSON-bestanden of uit invoer komt, gaat door `esc()` voordat het in HTML komt.

## Gegevens (`data/*.json`)

**kleuren.json** – `{ "kleuren": [Kleur] }`

| veld | betekenis |
|---|---|
| `id` | vaste sleutel (bv. `"goud"`); verandert nooit, want prints en mandjes verwijzen ernaar |
| `naam` | wat de koper ziet |
| `hex` | kleur voor de kleurstalen en het inkleuren |
| `type` | `mat`, `silk`, `glitter` of `glow` (beïnvloedt glans en effect bij het inkleuren) |
| `voorraad` | `false` = koper kan de kleur niet kiezen |

**producten.json** – `{ "producten": [Print] }`, in de volgorde van de shop

| veld | betekenis |
|---|---|
| `id`, `naam`, `beschrijving` | `id` wordt bij het aanmaken uit de naam gemaakt |
| `prijs` | verkoopprijs in euro; `null` = "Prijs op aanvraag" |
| `zichtbaar` | `false` = verborgen in de shop |
| `kleurkeuze` | `false` = koper kan geen kleuren kiezen (print zoals op de foto) |
| `foto`, `masker` | pad naar de foto en het zonemasker (zelfde afmetingen) |
| `fotos` | extra foto's/filmpjes (enkel tonen, niet inkleuren) |
| `zones` | `[{ id, naam, fotokleur, schaduw }]`: `id` = nummer in het masker, `fotokleur` = kleur-id die nu op de foto staat, `schaduw` = 0,3–1,6 |
| `afmetingen` | `{ hoogte, breedte, diepte }` in mm (lege maten weggelaten) |
| `formaat` | oud tekstveld van vóór `afmetingen`; wordt enkel nog getoond als er geen afmetingen zijn |
| `gram`, `printuren`, `platen` | printgegevens (uit een .3mf of zelf ingevuld) |
| `productieprijs` | berekend met de rekensleutel; enkel zichtbaar in het beheer en de klantenlijst |
| `montage` | `true` = koper kiest zelf monteren (gratis) of Floris monteert (+ rekensleutel.montage) |
| `link` | Bambu Lab-link om te printen; enkel in de bestelmail, nooit voor de koper |
| `opmerking` | tekst in een kader op de productpagina (enkel voor de koper) |
| `licentie` | licentie en ontwerper van het model (+ interne printnotities); enkel in het beheer, nooit in de shop |

**instellingen.json** – `shopNaam`, `welkomTitel`, `welkomTekst`, `levertijdDagen`, `verkoper`, `contactEmail`
en `rekensleutel` (`filamentPerKg`, `filamentToeslag` %, `kostPerUur`, `extraPlaat`, `montage`, `marge` %).
Standaardwaarden van de rekensleutel staan in `js/lib/prijs.js`.

**Zonemasker:** een PNG even groot als de foto. Het **rode kanaal** van elke pixel = zonenummer × 30
(0 = niet inkleurbaar, max. 8 zones). Lezen en schrijven: `decodeLabels` / `encodeLabels` in `recolor.js`.

## Belangrijke stromen

**Bestellen** (`shop/paginas/mandje.js` → `shop/bestelling.js`)
1. Formulier controleren (voornaam, gsm via `normalizePhone`, optioneel e-mail, akkoord privacy, honeypot `botcheck`).
2. `data/kleuren.json` opnieuw ophalen: is alles nog op voorraad? Zo niet: mandje opnieuw tonen.
3. Mail via Web3Forms (mislukt = foutmelding, mandje blijft). Daarna, zonder te wachten, naar de klantenlijst.
4. Overzicht in `sessionStorage` voor `#/bedankt`, mandje leegmaken.

**Opslaan in het beheer** (`beheer/dashboard.js` → `save()`)
1. Werkkopie (`st.data`) → gewijzigde JSON-bestanden + nieuwe bestanden (`pending`) + te wissen bestanden (`deletes`).
2. Eerst controleren of `data/*.json` intussen elders veranderd is (ander toestel/tabblad); zo ja, eerst vragen.
3. Eén commit via de Git Data API (blobs → tree → commit → ref). Was `main` intussen verder, dan weigert GitHub (422) en kan Floris opnieuw proberen.

**Sleutel:** een *fine-grained personal access token* met enkel "Contents: Read and write" op deze repository,
op het toestel bewaard met AES-GCM, sleutel afgeleid van Floris' code met PBKDF2 (`beheer/kluis.js`).

**Foto-inbox:** een Apple-Opdracht op de iPhone zet foto's via de GitHub contents-API in `img/inbox/`.
Het beheer toont ze bij Prints; "Maak er een print van" opent de editor (print eerst verborgen) en wist de inbox-foto bij het opslaan.

## Lokaal werken

```sh
python3 -m http.server 8000      # of: npm start
# open http://localhost:8000/
```

Een gewone webserver volstaat (ES-modules werken niet via `file://`). Bestellen en het beheer praten met
echte diensten: test die met de stresstests (die bootsen Web3Forms, Google en GitHub na).

Tests: zie [tests/README.md](../tests/README.md).

## Bekende beperkingen

- De Apps Script-web-app neemt POST's aan van iedereen die de URL kent (die staat in `js/config.js`).
  Formules worden geneutraliseerd, maar iemand zou valse regels kunnen toevoegen. Voor deze schaal aanvaardbaar.
- Web3Forms (gratis) stuurt geen bevestigingsmail naar de koper.
- Als twee toestellen tegelijk opslaan, krijgt het tweede een waarschuwing; samenvoegen gebeurt niet automatisch.
- `img/inbox/` met HEIC-foto's: enkel browsers die HEIC kunnen tonen (Safari) kunnen er een print van maken.
