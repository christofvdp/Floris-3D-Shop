// Infopagina's: "Hoe werkt het?" met veelgestelde vragen (#/info) en de privacyverklaring (#/privacy).
import { esc } from '../../lib/util.js';
import { S, dagen } from '../data.js';
import { setTitle } from '../ui.js';
import { stepsHTML } from './home.js';

export function renderInfo(app) {
  setTitle('Hoe werkt het?');
  const faq = [
    ['Hoe lang duurt het?', `Je print is klaar binnen ±${dagen()} dagen nadat Floris je bestelling bevestigd heeft. Is het extra druk, dan laat hij het je meteen weten.`],
    ['Hoe betaal ik?', 'Pas bij de overhandiging: cash of met Payconiq. Op deze site betaal je niets en geef je geen bankgegevens in.'],
    ['Hoe krijg ik mijn print?', 'Floris geeft hem persoonlijk aan je af. Na je bestelling stuurt hij je een berichtje om een plek en moment af te spreken.'],
    ['Ziet de kleur er echt zo uit?', 'Het voorbeeld is een computerbeeld. Echte kleuren kunnen een tikje anders zijn, door je scherm of het licht. Silk glanst, glitter schittert en glow-in-the-dark licht op in het donker nadat hij wat licht "getankt" heeft.'],
    ['Waarom kan ik mijn lievelingskleur niet kiezen?', 'Je ziet alleen kleuren die Floris nu op voorraad heeft. Staat jouw kleur er niet bij? Zet het in de opmerking bij je bestelling: misschien komt hij binnenkort terug.'],
    ['Kan ik annuleren of terugsturen?', 'Annuleren kan zolang Floris nog niet begonnen is met printen: stuur hem gewoon een berichtje. Omdat elke print speciaal voor jou en in jouw kleuren gemaakt wordt, kan je hem achteraf niet terugsturen (de wet voorziet geen herroepingsrecht voor gepersonaliseerde producten). Is er iets mis door onze fout? Dan zoeken we samen een oplossing.'],
    ['Is het geschikt voor kleine kinderen?', 'De prints zijn decoratie en speelgoed om mee te friemelen, maar niet geschikt voor kinderen jonger dan 3 jaar: er kunnen kleine onderdelen afbreken.'],
  ];
  app.innerHTML = `
    <div class="wrap prose">
      <h1>Hoe werkt het?</h1>
      ${stepsHTML()}
      <h2 style="margin-top:36px">Veelgestelde vragen</h2>
      <div class="faq">${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><div><p>${esc(a)}</p></div></details>`).join('')}</div>
      <p style="margin-top:26px"><a class="btn" href="#/">Bekijk de prints</a></p>
    </div>`;
}

export function renderPrivacy(app) {
  setTitle('Privacy');
  const i = S.inst;
  const contact = i.contactEmail ? `<a href="mailto:${esc(i.contactEmail)}">${esc(i.contactEmail)}</a>` : 'een berichtje naar Floris';
  app.innerHTML = `
    <div class="wrap prose">
      <h1>Privacy</h1>
      <p><b>Kort:</b> we vragen alleen wat nodig is om je bestelling te maken en te overhandigen. Meer niet.</p>
      <h3>Wie?</h3><p>${esc(i.shopNaam)} wordt uitgebaat door ${esc(i.verkoper)} (particulier). Vragen? Stuur ${contact}.</p>
      <h3>Welke gegevens?</h3><p>Je voornaam, je gsm-nummer, je e-mailadres (als je het invult), je voorstel voor de overhandiging, je opmerking, je tips voor de site (als je die geeft) en wat je bestelt. Vraag je een offerte aan, dan ook de link naar het model, je vragen, je gsm-nummer en je e-mailadres.</p>
      <h3>Waarvoor?</h3><p>Alleen om je bestelling of offerte af te handelen en de overhandiging af te spreken. We gebruiken je gegevens nooit voor reclame en verkopen ze aan niemand.</p>
      <h3>Hoe?</h3><p>Bij het versturen gaat je bestelling via de dienst Web3Forms als e-mail naar ons. Je naam, contactgegevens en wat je kocht komen ook in onze eigen, afgeschermde klantenlijst (een privé Google Sheet die alleen wij kunnen openen). Vul je bij een bestelling je e-mailadres in, dan stuurt die klantenlijst je vanaf ons Google-account één bevestigingsmail met je bestelnummer en een foto van je print in jouw kleuren. Een offerteaanvraag komt enkel per mail binnen, niet in de klantenlijst. Je gegevens komen nooit op de website zelf. Andere partijen krijgen je gegevens niet.</p>
      <h3>Hoe lang?</h3><p>We bewaren je gegevens en aankopen tot 2 jaar na je laatste bestelling, zodat we je bij een volgende bestelling vlot verder kunnen helpen. Daarna wissen we ze. Wil je dat we ze eerder wissen? Laat het ons weten.</p>
      <h3>Cookies?</h3><p>Geen cookies en geen tracking. Je mandje wordt enkel in je eigen browser bewaard.</p>
      <h3>Jouw rechten</h3><p>Je mag je gegevens altijd inkijken, laten verbeteren of laten wissen: stuur ${contact}. Niet tevreden? Je kan terecht bij de Gegevensbeschermingsautoriteit (gegevensbeschermingsautoriteit.be).</p>
    </div>`;
}
