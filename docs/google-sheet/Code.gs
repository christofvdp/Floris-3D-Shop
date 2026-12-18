/**
 * Klantenlijst voor Floris' 3D-shop.
 * Ontvangt bestellingen van de website en verkopen uit het beheer, en zet ze in deze privé Google Sheet.
 * Instellen: zie HANDLEIDING.md (zelfde map in de repository).
 */

// ID van je Sheet: het stuk tussen /d/ en /edit in de link van de Sheet.
// Leeg laten mag als je dit script via "Extensies → Apps Script" vanuit de Sheet zelf geopend hebt.
var SHEET_ID = '';

var TAB_VERKOPEN = 'Verkopen';
var TAB_KLANTEN = 'Klanten';
var KOLOMMEN = ['Datum', 'Bestelnr', 'Bron', 'Naam', 'Telefoon', 'E-mail', 'Product', 'Kleuren / details',
  'Aantal', 'Verkoopprijs', 'Montage', 'Productieprijs', 'Winst', 'Effectief verkocht', 'Opmerking'];

/** De Sheet: via SHEET_ID, of de Sheet waaruit het script geopend werd. */
function boek() {
  return SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

/** Eén keer uitvoeren: maakt de tabbladen, kolommen, vinkjes en de klantenoverzicht-formule. */
function instellen() {
  var ss = boek();
  if (!ss) throw new Error('Geen Sheet gevonden: vul SHEET_ID bovenaan in.');
  ss.setSpreadsheetLocale('nl_BE');
  ss.setSpreadsheetTimeZone('Europe/Brussels');
  var sh = ss.getSheetByName(TAB_VERKOPEN) || ss.insertSheet(TAB_VERKOPEN, 0);
  sh.getRange(1, 1, 1, KOLOMMEN.length).setValues([KOLOMMEN]).setFontWeight('bold').setBackground('#DCE8FF');
  sh.setFrozenRows(1);
  sh.getRange('A:A').setNumberFormat('dd/mm/yyyy hh:mm');
  sh.getRange('E:E').setNumberFormat('@');               // telefoon als tekst (houdt de 0 vooraan)
  sh.getRange('J:M').setNumberFormat('€ #,##0.00');
  if (!sh.getFilter()) sh.getRange(1, 1, sh.getMaxRows(), KOLOMMEN.length).createFilter();
  sh.autoResizeColumns(1, KOLOMMEN.length);

  var kl = ss.getSheetByName(TAB_KLANTEN) || ss.insertSheet(TAB_KLANTEN, 1);
  kl.clear();
  kl.getRange('A1').setValue('Overzicht per klant (alleen regels met "Effectief verkocht" aangevinkt)').setFontWeight('bold');
  kl.getRange('A3').setFormula(
    "=QUERY(" + TAB_VERKOPEN + "!A1:O; \"select D, E, F, count(G), sum(I), sum(J), sum(K), sum(M), max(A) " +
    "where D is not null and N = true group by D, E, F order by sum(M) desc " +
    "label D 'Naam', E 'Telefoon', F 'E-mail', count(G) 'Aankopen', sum(I) 'Stuks', sum(J) 'Omzet prints', " +
    "sum(K) 'Omzet montage', sum(M) 'Winst', max(A) 'Laatste aankoop'\"; 1)");
  kl.setFrozenRows(3);

  var blad1 = ss.getSheetByName('Blad1') || ss.getSheetByName('Sheet1');
  if (blad1 && ss.getSheets().length > 2 && blad1.getLastRow() === 0) ss.deleteSheet(blad1);
}

/** Laatste rij met een datum in kolom A (lege vinkjes verderop tellen niet mee). */
function laatsteRij(sh) {
  var n = sh.getLastRow();
  if (n < 2) return 1;
  var a = sh.getRange(1, 1, n, 1).getValues();
  for (var i = a.length - 1; i >= 1; i--) if (a[i][0] !== '' && a[i][0] !== null) return i + 1;
  return 1;
}

/** Ontvangt een POST van de website of het beheer. */
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var d = JSON.parse(e.postData.contents);
    var regels = (d.regels || []).slice(0, 30);
    if (!regels.length || !tekst(d.naam)) return antwoord('leeg');
    var sh = boek().getSheetByName(TAB_VERKOPEN);
    if (!sh) { instellen(); sh = boek().getSheetByName(TAB_VERKOPEN); }
    var datum = d.datum ? new Date(d.datum + 'T12:00:00') : new Date();
    if (isNaN(datum)) datum = new Date();
    var bron = d.bron === 'manueel' ? 'manueel' : 'website';
    var rijen = regels.map(function (r) {
      return [datum, tekst(d.bestelnr, 30), bron, tekst(d.naam, 80), tekst(d.telefoon, 20), tekst(d.email, 120),
        tekst(r.product, 80), tekst(r.kleuren, 300), getal(r.aantal) || 1, getal(r.verkoopprijs), getal(r.montage) || 0,
        getal(r.productieprijs), '', d.verkocht === true, tekst(d.opmerking, 500)];
    });
    var start = laatsteRij(sh) + 1;
    sh.getRange(start, 1, rijen.length, KOLOMMEN.length).setValues(rijen);
    // Winst = verkoopprijs + montage − productieprijs (leeg zolang de verkoopprijs ontbreekt, bv. "op aanvraag")
    var formules = rijen.map(function (_, i) { var r = start + i; return ['=IF(J' + r + '="";"";J' + r + '+K' + r + '-N(L' + r + '))']; });
    sh.getRange(start, 13, rijen.length, 1).setFormulas(formules);
    sh.getRange(start, 14, rijen.length, 1).insertCheckboxes();
    for (var i = 0; i < rijen.length; i++) sh.getRange(start + i, 14).setValue(rijen[i][13]);
    // Bestelling van de website: Floris krijgt de foto's in de gekozen kleuren,
    // en met e-mailadres krijgt de klant een bevestiging (met foto's en bestelnummer).
    if (bron === 'website' && d.bevestiging) {
      var notities = [tekst(d.opmerking, 400)];
      notities.push(stuurVerkoper(d) ? "Foto's naar verkoper" : "Geen foto's naar verkoper");
      if (String(d.email || '').trim()) notities.push(stuurBevestiging(d) ? 'Bevestiging gemaild' : 'Geen bevestiging gemaild');
      sh.getRange(start, 15).setValue(tekst(notities.filter(String).join(' | '), 500));
    }
    return antwoord('ok');
  } catch (err) {
    return antwoord('fout: ' + err);
  } finally {
    lock.releaseLock();
  }
}

// ---------- Mail met foto's aan de verkoper ----------
// Bij elke bestelling van de website: zo ziet Floris welk onderdeel welke kleur moet krijgen.
// Leeg = het Google-account van wie dit script beheert.
var VERKOPER_EMAIL = '';   // bv. 'floris@voorbeeld.be'

function stuurVerkoper(d) {
  try {
    var b = d.bevestiging || {};
    var nr = tekst(d.bestelnr, 30);
    if (!/^F\d{6}-[A-Z0-9]{3}$/.test(nr)) return false;
    var aan = VERKOPER_EMAIL || Session.getEffectiveUser().getEmail();
    if (!aan || MailApp.getRemainingDailyQuota() < 2) return false;
    var tabel = productTabel((b.regels || []).slice(0, 30), 300);
    var info = [['Bestelnummer', nr], ['Naam', platteTekst(d.naam, 80)], ['Gsm', platteTekst(d.telefoon, 20)],
      ['E-mail', platteTekst(d.email, 120) || '-'], ['Opmerking', platteTekst(d.opmerking, 500) || '-'],
      ['Tips voor de site', platteTekst(b.tips, 500) || '-']];
    var links = (b.regels || []).slice(0, 30).map(function (r) {
      var u = String(r.link || '').trim();
      return /^https:\/\/\S+$/.test(u) ? '<li>' + html(r.naam) + ': <a href="' + html(u) + '">Bambu Lab-bestand</a></li>' : '';
    }).join('');
    var htmlMail = '<div style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;max-width:600px;line-height:1.5">' +
      '<h2 style="color:#2450D8;margin:0 0 10px">🛒 Bestelling ' + html(nr) + ': zo moet je ze printen</h2>' +
      '<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:15px">' +
      info.map(function (x) { return '<tr><td style="padding:2px 12px 2px 0;color:#666">' + html(x[0]) + '</td><td><b>' + html(x[1]) + '</b></td></tr>'; }).join('') +
      '</table>' +
      '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin-top:10px">' + tabel.html + '</table>' +
      '<p style="font-size:16px;border-top:2px solid #e5e7eb;padding-top:10px"><b>Totaal: ' + html(b.totaal) + '</b></p>' +
      (links ? '<h3 style="margin:16px 0 4px">Printbestanden</h3><ul>' + links + '</ul>' : '') +
      '<p style="color:#666">Alles staat ook in de Google Sheet.</p></div>';
    var tekstMail = info.map(function (x) { return x[0] + ': ' + x[1]; }).join('\n') + '\n\n' +
      (b.regels || []).map(function (r) {
        return '- ' + (Number(r.aantal) || 1) + ' x ' + platteTekst(r.naam, 80) + ': ' +
          ((r.kleuren || []).map(function (k) { return platteTekst(k.zone, 40) + ' = ' + platteTekst(k.naam, 40); }).join(', ') || 'kleuren zoals op de foto');
      }).join('\n');
    MailApp.sendEmail({
      to: aan,
      subject: "📸 Foto's bij bestelling " + nr + ' – ' + platteTekst(d.naam, 40),
      body: tekstMail, htmlBody: htmlMail, inlineImages: tabel.fotos,
      name: platteTekst(b.shop, 60) || "Floris' 3D-shop",
    });
    return true;
  } catch (err) {
    console.error('Mail aan verkoper niet verstuurd: ' + err);
    return false;
  }
}

// ---------- Bevestigingsmail aan de klant ----------
// Wordt verstuurd vanaf het Google-account van wie dit script beheert (MailApp, gratis tot ±100 mails per dag).
// Tegen misbruik: hoogstens MAX_MAILS_PER_DAG mails per dag en één mail per adres per 10 minuten.
var MAX_MAILS_PER_DAG = 20;

function stuurBevestiging(d) {
  try {
    var b = d.bevestiging || {};
    var adres = String(d.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(adres) || adres.length > 120) return false;
    var nr = tekst(d.bestelnr, 30);
    if (!/^F\d{6}-[A-Z0-9]{3}$/.test(nr)) return false;

    var cache = CacheService.getScriptCache();
    var sleutelAdres = 'mail:' + adres.toLowerCase();
    if (cache.get(sleutelAdres)) return false;
    var sleutelDag = 'mails:' + Utilities.formatDate(new Date(), 'Europe/Brussels', 'yyyyMMdd');
    var props = PropertiesService.getScriptProperties();
    var vandaag = Number(props.getProperty(sleutelDag) || 0);
    if (vandaag >= MAX_MAILS_PER_DAG || MailApp.getRemainingDailyQuota() < 5) return false;

    var mail = bevestigingsMail(d, b, nr);
    MailApp.sendEmail({
      to: adres,
      subject: 'Bedankt voor je bestelling ' + nr + ' bij ' + platteTekst(b.shop, 60) + '! 🎉',
      body: mail.tekst,
      htmlBody: mail.html,
      inlineImages: mail.fotos,
      name: platteTekst(b.shop, 60) || "Floris' 3D-shop",
    });
    cache.put(sleutelAdres, '1', 600);
    props.setProperty(sleutelDag, String(vandaag + 1));
    return true;
  } catch (err) {
    console.error('Bevestiging niet verstuurd: ' + err);
    return false;
  }
}

/** Tabelrijen per print (foto + kleurbolletjes + prijs) en de foto's als inline-afbeeldingen. */
function productTabel(regels, breed) {
  breed = breed || 160;
  var fotos = {};
  var html_ = regels.map(function (r, i) {
    var foto = '';
    var b64 = String(r.foto || '');
    if (b64 && b64.length < 400000 && /^[A-Za-z0-9+\/=]+$/.test(b64)) {
      try {
        fotos['foto' + i] = Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg', 'print-' + (i + 1) + '.jpg');
        foto = '<img src="cid:foto' + i + '" width="' + breed + '" alt="" style="display:block;width:' + breed + 'px;max-width:100%;border-radius:12px;background:#fff">';
      } catch (e) { foto = ''; }
    }
    var kleuren = (r.kleuren || []).slice(0, 8).map(function (k) {
      var hex = /^#[0-9A-Fa-f]{6}$/.test(k.hex) ? k.hex : '#888888';
      return '<div style="margin:3px 0"><span style="display:inline-block;width:14px;height:14px;border-radius:50%;border:1px solid #ccc;vertical-align:-2px;background:' + hex + '"></span> ' +
        html(k.zone) + ': <b>' + html(k.naam) + '</b></div>';
    }).join('') || '<div style="margin:3px 0;color:#666">Kleuren zoals op de foto</div>';
    return '<tr><td style="padding:12px 12px 12px 0;vertical-align:top;width:' + breed + 'px">' + foto + '</td>' +
      '<td style="padding:12px 0;vertical-align:top;font-size:15px">' +
      '<div style="font-size:16px"><b>' + html(Number(r.aantal) || 1) + ' × ' + html(r.naam) + '</b></div>' + kleuren +
      (r.montage ? '<div style="margin:3px 0;color:#666">Montage: ' + html(r.montage) + '</div>' : '') +
      '<div style="margin-top:6px"><b>' + html(r.prijs) + '</b></div></td></tr>';
  }).join('');
  return { html: html_, fotos: fotos };
}

/** Maakt de mail als HTML (met foto's als inline-afbeeldingen) en als gewone tekst. */
function bevestigingsMail(d, b, nr) {
  var verkoper = platteTekst(b.verkoper, 40) || 'Floris';
  var shop = platteTekst(b.shop, 60) || "Floris' 3D-shop";
  var dagenTxt = Math.max(1, Math.min(60, Math.round(Number(b.levertijd) || 5)));
  var regels = (b.regels || []).slice(0, 30);
  var blauw = '#2450D8';

  var tabel = productTabel(regels);
  var htmlRegels = tabel.html;
  var fotos = tabel.fotos;

  var stappen = [
    'Ik kijk je bestelling na en stuur je een berichtje als er nog een vraag is.',
    'Daarna print ik alles speciaal voor jou. Reken op ongeveer ' + dagenTxt + ' dagen.',
    'Als het klaar is, spreken we af hoe je het krijgt: ik breng het zelf, of het gaat via via.',
    'Betalen doe je bij de levering, cash of met Payconiq. Vermeld dan je bestelnummer.',
  ];

  var htmlMail =
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;max-width:600px;margin:0 auto;line-height:1.5">' +
    '<h1 style="color:' + blauw + ';font-size:24px;margin:0 0 12px">Bedankt voor je bestelling! 🎉</h1>' +
    '<p>Hoi ' + html(platteTekst(d.naam, 80)) + ',</p>' +
    '<p>Super bedankt voor je bestelling! Ik heb ze goed ontvangen.</p>' +
    '<div style="background:#EEF4FF;border-radius:12px;padding:12px 16px;margin:16px 0;font-size:16px">Je bestelnummer: <b style="font-size:20px;letter-spacing:1px">' + html(nr) + '</b></div>' +
    '<h2 style="font-size:18px;margin:20px 0 4px">Wat je besteld hebt</h2>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">' + htmlRegels + '</table>' +
    '<p style="font-size:17px;border-top:2px solid #e5e7eb;padding-top:10px"><b>Totaal: ' + html(b.totaal) + '</b></p>' +
    '<h2 style="font-size:18px;margin:20px 0 4px">Hoe gaat het nu verder?</h2>' +
    '<ol style="padding-left:20px">' + stappen.map(function (s) { return '<li style="margin:4px 0">' + html(s) + '</li>'; }).join('') + '</ol>' +
    '<p>Wil je iets veranderen of heb je een vraag? Antwoord gewoon op deze mail.</p>' +
    '<p>Groetjes,<br>' + html(verkoper) + '<br><span style="color:#666">' + html(shop) + '</span></p>' +
    '</div>';

  var tekstMail = ['Hoi ' + platteTekst(d.naam, 80) + ',', '', 'Super bedankt voor je bestelling! Ik heb ze goed ontvangen.', '',
    'Je bestelnummer: ' + nr, '', 'Wat je besteld hebt:']
    .concat(regels.map(function (r) {
      var k = (r.kleuren || []).map(function (x) { return platteTekst(x.zone, 40) + ': ' + platteTekst(x.naam, 40); }).join(', ') || 'kleuren zoals op de foto';
      return '- ' + (Number(r.aantal) || 1) + ' x ' + platteTekst(r.naam, 80) + ' (' + k + (r.montage ? ', montage: ' + platteTekst(r.montage, 80) : '') + ') — ' + platteTekst(r.prijs, 60);
    }))
    .concat(['Totaal: ' + platteTekst(b.totaal, 60), '', 'Hoe gaat het nu verder?'])
    .concat(stappen.map(function (s, i) { return (i + 1) + '. ' + s; }))
    .concat(['', 'Wil je iets veranderen of heb je een vraag? Antwoord gewoon op deze mail.', '', 'Groetjes,', verkoper, shop])
    .join('\n');

  return { html: htmlMail, tekst: tekstMail, fotos: fotos };
}

/** Gewone tekst, ingekort (zonder het formule-veiligheidsteken van tekst()). */
function platteTekst(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 200); }
/** Tekst veilig in HTML zetten. */
function html(v) {
  return String(v == null ? '' : v).slice(0, 300).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/**
 * Proefmail naar jezelf: kies deze functie bovenaan in Apps Script en klik ▶ Uitvoeren.
 * Google vraagt één keer toestemming om mail te sturen en om de proeffoto van GitHub op te halen.
 * De proeffoto is een aansteker in cyaan en oranje, zoals de website die bij een echte bestelling inkleurt.
 */
function testBevestiging() {
  var foto = '';
  try {
    foto = Utilities.base64Encode(UrlFetchApp.fetch(PROEFFOTO_URL).getBlob().getBytes());
  } catch (e) { Logger.log('Proeffoto niet gevonden: ' + e); }
  var d = { naam: 'Test', email: Session.getActiveUser().getEmail(), bestelnr: 'F261218-TST',
    bevestiging: { shop: "Floris' 3D-shop", verkoper: 'Floris', levertijd: 5, totaal: '€ 6,50',
      regels: [{ naam: 'Aansteker in pistoolvorm', aantal: 1, prijs: '€ 6,50', montage: 'Zelf monteren',
        kleuren: [{ zone: 'Body', naam: 'Cyaan', hex: '#0086D6' }, { zone: 'Trekker', naam: 'Pompoenoranje', hex: '#FF9016' }], foto: foto }] } };
  CacheService.getScriptCache().remove('mail:' + String(d.email).toLowerCase()); // proefmails niet afremmen
  d.telefoon = '0470 00 00 00';
  Logger.log(stuurBevestiging(d) ? 'Proefmail klant verstuurd naar ' + d.email : 'Proefmail klant niet verstuurd (zie logboek)');
  Logger.log(stuurVerkoper(d) ? 'Proefmail verkoper verstuurd' : 'Proefmail verkoper niet verstuurd (zie logboek)');
  CacheService.getScriptCache().remove('mail:' + String(d.email).toLowerCase()); // een echte proefbestelling mag meteen daarna
}
var PROEFFOTO_URL = 'https://raw.githubusercontent.com/christofvdp/Floris-3D-Shop/main/docs/google-sheet/proeffoto.jpg';

/** Openen in de browser toont alleen dat het script werkt (geen gegevens). */
function doGet() { return antwoord('Klantenlijst Floris: script werkt.'); }

function tekst(v, max) {
  var s = String(v == null ? '' : v).trim();
  if (/^[=+\-@]/.test(s)) s = "'" + s;   // geen formules laten binnensmokkelen
  return s.slice(0, max || 200);
}
function getal(v) {
  var n = Number(v);
  return v === null || v === '' || isNaN(n) ? '' : Math.round(n * 100) / 100;
}
function antwoord(s) { return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.TEXT); }
