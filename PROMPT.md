# Prompt: webshop voor de 3D-prints van Floris (versie 1)

Dit is de opdracht waarmee versie 1 gebouwd werd. Vul ze aan als jullie verder bouwen.

## Doel
Een vrolijke, overzichtelijke webshop waarop Floris (tiener) zijn 3D-prints verkoopt.
Bezoekers kiezen een object, kleuren het zelf in met de kleuren die Floris op voorraad heeft,
leggen het in een mandje en sturen een bestelaanvraag. Er wordt NIET online betaald:
betaling gebeurt cash of via Payconiq bij de persoonlijke overhandiging.

## Doelpubliek en toon
- Kopers: jongeren (kiezen) én hun ouders/familie (betalen vaak). Speels voor jongeren,
  betrouwbaar en duidelijk voor volwassenen.
- Nederlands (Vlaams), kort, warm, met humor; spreek de bezoeker aan met "je".
- Welkomsttekst zeer summier: "Welkom in de 3D-printshop van Floris! … Veel snuisterplezier!"
  Geen uitgebreid "over mij", geen foto van Floris.
- Uitnodigend, nooit opdringerig. Verboden: afteltimers, nep-schaarste, pop-ups,
  verborgen kosten, vooraf aangevinkte extra's, schuldgevoel-teksten.

## Vormgeving
- Mobile-first, daarna tablet en desktop.
- Felle, vrolijke kleuren op een rustige achtergrond, dikke donkere randen en "sticker"-schaduwen,
  afgeronde vormen, speels maar leesbaar lettertype (Fredoka + Nunito, lokaal gehost).
- Micro-animaties (object wiebelt bij kleurkeuze, mandje-badge springt op), met respect
  voor `prefers-reduced-motion`.
- Toegankelijk: contrast, toetsenbord, alt-teksten, kleurnamen ook als tekst.
- Tijdelijke naam "Floris' 3D-shop", aanpasbaar in het beheer.

## Pagina's
1. Home: korte welkom, raster met productkaarten (foto, naam, prijs, "Kies je kleuren"),
   blok "Zo werkt het" in 4 stappen.
2. Productpagina met kleurconfigurator.
3. Mandje + bestelformulier.
4. Bedankpagina met bestelnummer, samenvatting en "zo gaat het nu verder".
5. Info: "Hoe werkt het?" + FAQ.
6. Privacy.
7. Beheer (verborgen achter een klein linkje "beheer" in de footer + code).
8. Footer met de wettelijke kleine lettertjes.

## Kleurconfigurator
- Eén basisfoto per product. Alles wat op de foto een kleur heeft, is een kleurzone die de
  koper kan wijzigen naar een kleur uit de bibliotheek.
- De foto kleurt live mee (canvas), met behoud van schaduw, glans en printlaagjes.
  Silk glanst extra, glitter krijgt schittering, glow oogt lichter.
- Alleen kleuren die op voorraad zijn, zijn zichtbaar en selecteerbaar.
- Tik op een onderdeel van de foto → bijhorende kleurenrij licht op.
- Knoppen "Verras me" en "Origineel". Op gsm een klein zwevend voorbeeld als de grote foto uit beeld is.
- Eén vaste prijs per product, geen meerprijzen.

## Mandje en bestelling
- Mandje in localStorage; meerdere items en kleurcombinaties; aantal wijzigen, verwijderen,
  kleuren achteraf aanpassen; voorraadcontrole met vriendelijke melding.
- Formulier: voornaam, gsm-nummer (verplicht, gecontroleerd), voorstel plaats/moment
  overhandiging, opmerking, akkoord privacy, onzichtbaar anti-spamveld.
- Verzenden via Web3Forms naar e-mail, met leesbare samenvatting en bestelnummer (F-jjmmdd-XXX).
- Vlak voor verzenden nog eens voorraad controleren.

## Beheer (dashboard voor Floris)
- Klein linkje "beheer" in de footer, beveiligd met een zelfgekozen code.
- Opslaan rechtstreeks in de GitHub-repository via de GitHub-API (één commit per opslag),
  met een fine-grained token (enkel deze repo, Contents: read & write), eenmalig ingegeven,
  lokaal bewaard en versleuteld met de code (PBKDF2 + AES-GCM). Nooit in de code of repository.
- Kleuren: toevoegen, naam/kleur/soort wijzigen, voorraad aan/uit, verwijderen (niet als de
  kleur op een productfoto staat).
- Prints: toevoegen, bewerken, verbergen, volgorde, verwijderen. Foto opladen →
  automatische zone-herkenning → controleren met zone-weergave, penseel/gom, samenvoegen,
  "niet inkleurbaar", naam en fotokleur per zone, schaduwschuif, test-kleuren.
- Instellingen: shopnaam, welkomsttitel en -tekst, levertijd, verkoper, contact-e-mail.

## Juridisch (minimum)
- Footer: verkoper (particulier), contact-e-mail, prijzen in euro alles inbegrepen,
  geen verzendkosten, geen herroepingsrecht voor gepersonaliseerde prints, link privacy.
- Korte privacyverklaring (wie, welke gegevens, waarvoor, hoe, hoe lang, cookies, rechten, GBA).
- Geen cookies of tracking → geen cookiebanner.
- FAQ vermeldt: niet geschikt voor kinderen jonger dan 3 jaar.

## Technisch
- Statische site op GitHub Pages, geen build-stap, geen frameworks.
- Data in JSON (`data/`), foto's als WebP, zonemaskers als PNG.

## Niet in versie 1 (later)
"Zo maak ik het"-galerij met timelapses, aanvraagformulier eigen idee, categorieën,
3D-viewer, eigen domeinnaam, definitieve naam en logo.
