# Floris' 3D-shop 🧡

Een vrolijke webshop waar bezoekers een 3D-print kiezen, hem **zelf inkleuren**
met de kleuren die op voorraad zijn, en een bestelling doorsturen.
Betalen gebeurt pas bij de overhandiging (cash of Payconiq).

---

## Handleiding voor Floris

### Het beheer openen
1. Scroll helemaal naar onderen op de site en klik op het kleine linkje **beheer**.
2. Geef je **code** in.

De eerste keer op een nieuw toestel moet je je **GitHub-sleutel** ingeven en een code kiezen
(zie "Sleutel maken" hieronder). Daarna is je code genoeg.

> 🔒 Je sleutel blijft alleen op jouw toestel, versleuteld met je code.
> Deel je sleutel nooit, met niemand.

### Een kleur is op (of terug op voorraad)
1. Beheer → tabblad **🎨 Kleuren**
2. Zet het schuifje bij die kleur om (groen = op voorraad).
3. Klik onderaan op **Opslaan & online zetten**.

Na ongeveer 1 minuut kunnen kopers die kleur niet meer (of weer wel) kiezen.

### Een nieuwe kleur toevoegen
Beheer → **🎨 Kleuren** → onderaan "Nieuwe kleur": naam, kleur en soort (mat, silk, glitter of glow)
→ **+ Toevoegen** → **Opslaan & online zetten**.

### Een nieuwe print toevoegen
1. Beheer → **🧩 Prints** → **+ Nieuwe print**
2. Kies een **foto**. Tips voor een goede foto:
   - effen achtergrond in een kleur die **niet** in je print zit (een vel papier werkt prima)
   - heeft je print **witte** onderdelen (stekels, hoorns, ogen …)? Gebruik dan **geen wit of grijs**
     papier maar bv. **lichtgeel** of lichtroze: anders denkt de site dat het wit bij de achtergrond hoort
   - goed, zacht licht (bv. bij een raam, geen felle flits), en liever iets te licht dan te donker
     zodat wit ook echt wit oogt
   - elk onderdeel heeft duidelijk een **andere kleur**
3. De site herkent automatisch de **kleurzones** (de onderdelen die kopers kunnen inkleuren).
   Controleer ze in de weergave **Zones**:
   - **Twee zones horen bij elkaar** (bv. linker- en rechtervin)? Kies bij de ene "Samenvoegen met" de andere.
   - **Een stukje zit in de verkeerde zone?** Kies bij **🖌️ Penseel** de juiste zone en schilder erover.
   - **Iets mag niet ingekleurd worden?** Gebruik de **Gom**, of klik "Niet inkleurbaar maken".
   - Nog niet goed? Verschuif de schuifjes bij **🔍 Automatisch herkennen** en klik "Zones opnieuw herkennen".
4. Geef elke zone een duidelijke **naam** (bv. "Lichaam", "Ogen") en kies bij "Kleur op de foto"
   welke kleur er nu op de foto staat.
5. Kijk bij **Test-kleuren** of het inkleuren er goed uitziet. Te veel of te weinig schaduw?
   Gebruik het schuifje **Schaduw** bij die zone.
6. Vul naam, beschrijving, prijs en afmetingen (hoogte, breedte, diepte in mm) in → **Klaar** → **Opslaan & online zetten**.
   - Laat je de **prijs leeg**, dan staat er "Prijs op aanvraag".
   - **Productieprijs**: alleen voor jou. Het beheer rekent meteen de winst uit (verkoopprijs min productieprijs), in euro en in procent van de productieprijs. De koper ziet dit niet.
   - **Bambu Lab-link om te printen**: komt alleen in de bestelmail, de koper ziet hem niet.
   - **Opmerking voor de koper**: staat in een kader op de productpagina.
   - **Extra foto's en filmpje**: komen als kleine fotootjes onder de hoofdfoto. Alleen de hoofdfoto kan de koper inkleuren. Filmpjes max. 15 MB.
   - **Koper mag zelf de kleuren kiezen** uitvinken: de print wordt dan getoond en verkocht in de kleuren van de foto.

### Een print tijdelijk verbergen
Beheer → **🧩 Prints** → schuifje op "Verborgen" → **Opslaan & online zetten**.

### Tekst, levertijd en contact aanpassen
Beheer → **⚙️ Instellingen**. Vul zeker een **contact-e-mailadres** in: dat is wettelijk verplicht
en komt onderaan de site te staan.

### Als er een bestelling binnenkomt
Je krijgt een e-mail met het bestelnummer, de voornaam, het gsm-nummer, de gekozen kleuren en het totaal.
Stuur de koper een berichtje om de bestelling te bevestigen en de overhandiging af te spreken.
Vraag bij betaling met Payconiq om het **bestelnummer** te vermelden.

---

## Eenmalige installatie (voor ouder of beheerder)

### Site online zetten (GitHub Pages)
1. In deze repository: **Settings → Pages**
2. **Source**: "Deploy from a branch", **Branch**: `main`, map **/ (root)** → **Save**
3. Na 1 à 2 minuten staat de site op `https://christofvdp.github.io/Floris-3D-Shop/`

### Sleutel maken (voor het beheer)
1. Ga naar **github.com/settings/personal-access-tokens/new**
2. **Repository access**: "Only select repositories" → `Floris-3D-Shop`
3. **Permissions → Repository permissions → Contents**: **Read and write**
4. **Expiration**: bv. 1 jaar (daarna een nieuwe maken)
5. **Generate token** en plak hem meteen in het beheer van de site.

### Bestellingen per e-mail
Bestellingen gaan via [Web3Forms](https://web3forms.com) naar het e-mailadres dat bij de sleutel in
`js/config.js` hoort. Ander e-mailadres? Maak op web3forms.com een nieuwe sleutel en vervang die in `js/config.js`.

---

## Hoe zit het in elkaar?

Een statische site zonder build-stap: `index.html` laadt `css/style.css` en `js/app.js`.
Programmeurs vinden de volledige uitleg (mappen, gegevens, stromen, tests) in
**[docs/ARCHITECTUUR.md](docs/ARCHITECTUUR.md)**.

| Map / bestand | Wat |
|---|---|
| `js/app.js` | start van de site en de router (`#/…` → juiste pagina) |
| `js/config.js` | Web3Forms-sleutel, klantenlijst-URL en repository-gegevens |
| `js/shop/` | de winkel: gegevens, mandje, bestellen en één bestand per pagina |
| `js/beheer/` | het beheer: sleutel, GitHub, tabbladen, print-editor |
| `js/lib/` | bouwstenen: inkleurmotor, zoneherkenning, .3mf inlezen, rekensleutel, klantenlijst |
| `data/` | kleuren (met voorraad), prints en instellingen |
| `img/producten/` | productfoto's en zonemaskers (`-zones.png`) |
| `img/inbox/` | nieuwe foto's van de iPhone-opdracht |
| `docs/` | handleiding klantenlijst (Google Sheet) en de uitleg voor programmeurs |
| `tests/` | unit-tests en stresstests (`npm test`, `npm run stresstest`) |

- Geen cookies, geen tracking, geen externe lettertypes (alles staat lokaal).
- De prints zijn echte foto's van Floris; de zonemaskers van de eerste 7 zijn met een achtergrond-verwijderaar gemaakt.

## Ideeën voor later
- "Zo maak ik het": galerij met timelapse-video's van de printer
- Aanvraagformulier "Iets anders in gedachten?"
- Categorieën (fidgets, sleutelhangers, figuurtjes, …)
- Definitieve naam en logo
- Eigen domeinnaam
- 3D-viewer om prints rond te draaien

## Prijsberekening en klantenlijst

- **Rekensleutel** (beheer → Instellingen): filamentprijs, extra filament (%), kost per printuur, prijs per extra plaat, montage en winstmarge. Hiermee rekent het beheer de productieprijs van elke print uit.
- **Printgegevens** (beheer → print bewerken): lees een geslicede Bambu Studio-file (`.3mf`) in, dan worden gram, printuren en aantal platen automatisch ingevuld. Vink "Moet gemonteerd worden" aan als de koper moet kunnen kiezen tussen zelf monteren (gratis) of Floris laten monteren.
- **Klantenlijst**: klantgegevens horen niet in deze openbare repository. Bestellingen en manuele verkopen (beheer → 🧾 Verkoop) gaan naar een privé Google Sheet. Instellen: [docs/google-sheet/HANDLEIDING.md](docs/google-sheet/HANDLEIDING.md).
