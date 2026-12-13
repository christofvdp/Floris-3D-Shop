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

## Goed om te weten

- De web-app-URL staat in de openbare code. Iemand die hem vindt, kan er in theorie regels naartoe sturen,
  maar kan **niets lezen**. Zie je rare regels, wis ze gewoon.
- Pas je later `Code.gs` aan, kies dan **Implementeren → Implementaties beheren → ✏️ → Versie: Nieuwe versie**,
  zodat de URL dezelfde blijft.
- Privacy: de site belooft klanten dat hun gegevens bewaard worden tot 2 jaar na hun laatste bestelling.
  Wis oudere klanten dus af en toe, en wis iemand meteen als die erom vraagt.
