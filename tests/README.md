# Tests

Eenmalig: [Node.js 22](https://nodejs.org) of nieuwer, en voor de stresstests ook Playwright:

```sh
npm install
npx playwright install chromium
```

## Unit-tests (`tests/unit/`)

```sh
npm test
```

Snelle tests zonder browser voor de rekenkundige en controlerende stukken: rekensleutel en winst,
.3mf inlezen, gsm-nummers, bestelnummer, afmetingen, mandje (ook met kapotte gegevens) en de tekst van de bestelmail.

## Stresstests (`tests/stresstest/`)

```sh
npm run stresstest
```

Start een kleine webserver op de repository en klikt met een echte (onzichtbare) Chromium door de site,
in moeilijke omstandigheden. Web3Forms, Google en de GitHub-API worden **nagebootst**: er vertrekt geen mail
en er wordt niets in de repository opgeslagen.

**Winkel** (`winkel.cjs`): alle pagina's en rare adressen, elke kleur en "Verras me" op elke print,
aantal-limiet, snel wisselen tussen prints terwijl een foto nog laadt, geen enkele kleur op voorraad,
kapotte mandjes in de browser, gsm-nummers, bestellen met mislukte mail / zonder internet / dubbelklik /
mislukte klantenlijst / heel lange tekst / HTML in de naam, kleur die op raakt net voor het versturen,
"prijs op aanvraag" op de bedankpagina, smal gsm-scherm, mandje met 20 regels, offerte aanvragen
via een MakerWorld-link (foute link, mislukte mail, dubbelklik, niets naar de klantenlijst).

**Beheer** (`beheer.cjs`): foute sleutel en code, beschadigde kluis, kleuren aanpassen met rare namen,
kleur die nog op een foto staat wissen, opslaan terwijl iemand anders net opsloeg, nieuwe print met
zoneherkenning, penseel en ongedaan maken, kapotte/lege/niet-geslicede .3mf, negatieve prijs, heel grote foto
(6000×4500), foto zonder print, bewerken/volgorde/verbergen/wissen, rekensleutel, foto-inbox,
datum net na middernacht, en twee toestellen die na elkaar opslaan.

Elke test print `OK` of `FAIL` met wat hij zag; het script eindigt met een foutcode als er één faalt.
Testbestanden (foto's, .3mf) staan in `tests/stresstest/bestanden/`.
