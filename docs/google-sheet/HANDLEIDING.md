# Klantenlijst in een privé Google Sheet

De klantgegevens (naam, telefoon, e-mail, wat en wanneer gekocht, winst) mogen **niet** in deze openbare
repository staan. Daarom gaan ze naar een Google Sheet in je eigen Google-account. Alleen jij (en wie jij
uitnodigt, bv. Floris) kan die openen.

Wat er automatisch gebeurt:

- Elke bestelling via de website komt als nieuwe regel(s) in het tabblad **Verkopen** (één regel per print).
- In het beheer, tab **🧾 Verkoop**, kan je verkopen buiten de website toevoegen; die komen er ook in.
- Kolom **Effectief verkocht** is een vinkje. Bestellingen van de site staan eerst uit: vink aan zodra de
  verkoop echt doorging. Met de filterknoppen bovenaan kan je daarop filteren.
- Kolom **Winst** = verkoopprijs + montage − productieprijs. Bij "prijs op aanvraag" vul je de verkoopprijs
  zelf in, dan verschijnt de winst vanzelf.
- Het tabblad **Klanten** telt per klant de aankopen, omzet en winst (alleen aangevinkte regels).

## Eenmalig instellen (±10 minuten)

1. Ga naar <https://sheets.new> (aangemeld met je eigen Google-account) en noem de Sheet bv.
   "Floris 3D – klanten en verkopen". (Heeft Claude de Sheet al voor je gemaakt? Open die dan.)
2. Kies in het menu **Extensies → Apps Script**.
   (Begon je in plaats daarvan op script.google.com? Dan is het script niet aan een Sheet gekoppeld.
   Vul dan bovenaan in `Code.gs` bij `SHEET_ID` het ID van je Sheet in: het stuk tussen `/d/` en `/edit` in de link.)
3. Wis de voorbeeldcode en plak de volledige inhoud van [`Code.gs`](Code.gs). Klik op 💾 **Opslaan**.
4. Kies bovenaan de functie **instellen** en klik op **▶ Uitvoeren**.
   - Google vraagt toestemming: kies je account → **Geavanceerd** → **Ga naar … (onveilig)** → **Toestaan**.
     (Dat staat er omdat het jouw eigen script is en Google het niet nagekeken heeft.)
   - Ga terug naar de Sheet: de tabbladen **Verkopen** en **Klanten** staan er nu.
5. Klik in Apps Script rechtsboven op **Implementeren → Nieuwe implementatie**.
   - Type (tandwieltje): **Web-app**
   - Uitvoeren als: **Ik**
   - Wie heeft toegang: **Iedereen** (nodig zodat de website kan schrijven; lezen kan niemand)
   - Klik **Implementeren** en kopieer de **web-app-URL** (eindigt op `/exec`).
6. Geef die URL aan Claude, of zet hem zelf in `js/config.js` bij `klantenlijstUrl: '…'`.

Testen: plaats een proefbestelling op de site, of voeg in het beheer een verkoop toe. Binnen enkele
seconden staat ze in de Sheet.

## Bevestigingsmail aan de klant

Vult een klant bij het bestellen een e-mailadres in, dan stuurt dit script die klant een bevestigingsmail:
bestelnummer, een foto van elke print in de gekozen kleuren (met kleurbolletjes), de prijs, de levertijd uit
het beheer en hoe het verder gaat. De mail vertrekt vanaf het Google-account dat het script beheert, met als
afzendernaam de naam van de shop. Antwoordt de klant, dan komt dat in die mailbox terecht.

Bij **elke** bestelling van de website krijgt ook de verkoper een mail met dezelfde ingekleurde foto's en
per onderdeel de gekozen kleur, zodat hij weet hoe hij moet printen. Die mail gaat naar `VERKOPER_EMAIL`
bovenaan de verkopersmail-functie, of (leeg) naar het Google-account van het script.

Eenmalig nodig na het bijwerken van `Code.gs`:

1. Kies bovenaan in Apps Script de functie **testBevestiging** en klik **▶ Uitvoeren**. Google vraagt één keer
   toestemming om mail te versturen en de proeffoto op te halen: klik **Toestemming geven**. Je krijgt twee proefmails met een ingekleurde voorbeeldfoto in je eigen mailbox: die van de klant en die van de verkoper.
2. **Implementeren → Implementaties beheren → ✏️ → Versie: Nieuwe versie → Implementeren** (URL blijft dezelfde).

Tegen misbruik stuurt het script hoogstens 20 mails per dag (`MAX_MAILS_PER_DAG`) en één mail per adres per
10 minuten. In de kolom Opmerking zie je "Bevestiging gemaild" of "Geen bevestiging gemaild".

## Goed om te weten

- De web-app-URL staat in de openbare code. Iemand die hem vindt, kan er in theorie regels naartoe sturen,
  maar kan **niets lezen**. Zie je rare regels, wis ze gewoon.
- Pas je later `Code.gs` aan, kies dan **Implementeren → Implementaties beheren → ✏️ → Versie: Nieuwe versie**,
  zodat de URL dezelfde blijft.
- Privacy: de site belooft klanten dat hun gegevens bewaard worden tot 2 jaar na hun laatste bestelling.
  Wis oudere klanten dus af en toe, en wis iemand meteen als die erom vraagt.
