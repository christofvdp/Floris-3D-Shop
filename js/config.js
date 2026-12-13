// Vaste technische instellingen van de shop.
// Naam, welkomsttekst, levertijd en contact pas je aan via het beheer (data/instellingen.json).
export const CONFIG = {
  // Web3Forms: stuurt bestellingen door naar het e-mailadres dat bij deze sleutel hoort.
  // Deze sleutel mag publiek zichtbaar zijn.
  web3formsKey: '6d90c4b4-4db8-4b52-a27e-f6e8f493390d',

  // Privé Google Sheet met klanten en verkopen: plak hier de web-app-URL van het Apps Script
  // (https://script.google.com/macros/s/…/exec). Zie docs/google-sheet/HANDLEIDING.md.
  // Leeg = bestellingen gaan alleen per mail.
  klantenlijstUrl: 'https://script.google.com/macros/s/AKfycbysbzfBzjaqftcL_GJudjHA9bVmYKFT8jHkkm2H5B_vy2VthA6OVIwoxotU1MFBXO9n/exec',

  // Waar het beheer de wijzigingen opslaat.
  github: { owner: 'christofvdp', repo: 'Floris-3D-Shop', branch: 'main' },
};
