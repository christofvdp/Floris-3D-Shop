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
  sh.getRange('N2:N').insertCheckboxes();
  if (!sh.getFilter()) sh.getRange(1, 1, sh.getMaxRows(), KOLOMMEN.length).createFilter();
  sh.autoResizeColumns(1, KOLOMMEN.length);

  var kl = ss.getSheetByName(TAB_KLANTEN) || ss.insertSheet(TAB_KLANTEN, 1);
  kl.clear();
  kl.getRange('A1').setValue('Overzicht per klant (alleen regels met "Effectief verkocht" aangevinkt)').setFontWeight('bold');
  kl.getRange('A3').setFormula(
    "=QUERY(" + TAB_VERKOPEN + "!A1:O, \"select D, E, F, count(G), sum(I), sum(J), sum(K), sum(M), max(A) " +
    "where D is not null and N = true group by D, E, F order by sum(M) desc " +
    "label D 'Naam', E 'Telefoon', F 'E-mail', count(G) 'Aankopen', sum(I) 'Stuks', sum(J) 'Omzet prints', " +
    "sum(K) 'Omzet montage', sum(M) 'Winst', max(A) 'Laatste aankoop'\", 1)");
  kl.setFrozenRows(3);

  var blad1 = ss.getSheetByName('Blad1') || ss.getSheetByName('Sheet1');
  if (blad1 && ss.getSheets().length > 2 && blad1.getLastRow() === 0) ss.deleteSheet(blad1);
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
    var start = sh.getLastRow() + 1;
    sh.getRange(start, 1, rijen.length, KOLOMMEN.length).setValues(rijen);
    // Winst = verkoopprijs + montage − productieprijs (leeg zolang de verkoopprijs ontbreekt, bv. "op aanvraag")
    sh.getRange(start, 13, rijen.length, 1).setFormulaR1C1('=IF(RC[-3]="","",RC[-3]+RC[-2]-N(RC[-1]))');
    sh.getRange(start, 14, rijen.length, 1).insertCheckboxes();
    for (var i = 0; i < rijen.length; i++) sh.getRange(start + i, 14).setValue(rijen[i][13]);
    return antwoord('ok');
  } catch (err) {
    return antwoord('fout: ' + err);
  } finally {
    lock.releaseLock();
  }
}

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
