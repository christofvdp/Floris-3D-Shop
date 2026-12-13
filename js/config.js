// Vaste technische instellingen van de shop.
// Naam, welkomsttekst, levertijd en contact pas je aan via het beheer (data/instellingen.json).
export const CONFIG = {
  // Web3Forms: stuurt bestellingen door naar het e-mailadres dat bij deze sleutel hoort.
  // Deze sleutel mag publiek zichtbaar zijn.
  web3formsKey: '6d90c4b4-4db8-4b52-a27e-f6e8f493390d',

  // EmailJS: stuurt de klant een bestelbevestiging (enkel als die een e-mailadres invult).
  // Deze gegevens mogen publiek zichtbaar zijn. Leeg = geen bevestiging.
  emailjs: { serviceId: 'service_vhx8k8h', templateId: '', publicKey: '' },

  // GoatCounter: telt bezoeken zonder cookies (https://floris3dprintshop.goatcounter.com).
  goatcounter: 'floris3dprintshop',

  // Waar het beheer de wijzigingen opslaat.
  github: { owner: 'christofvdp', repo: 'Floris-3D-Shop', branch: 'main' },
};
