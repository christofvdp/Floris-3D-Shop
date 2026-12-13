// Rekensleutel: hoe de productieprijs en een voorgestelde verkoopprijs berekend worden.
// De bedragen pas je aan in het beheer (Instellingen → Rekensleutel); ze staan in data/instellingen.json.

export const REKENSLEUTEL = {
  filamentPerKg: 25,     // € per kg filament
  filamentToeslag: 30,   // % extra filament voor filamentwissels en mislukte prints
  kostPerUur: 0.10,      // € per printuur (stroom + slijtage printer)
  extraPlaat: 0.5,       // € per plaat bovenop de eerste
  montage: 2,            // € als Floris de print monteert (keuze van de koper)
  marge: 100,            // % winst bovenop de productieprijs, voor de voorgestelde verkoopprijs
};

export const rekensleutel = (inst) => ({ ...REKENSLEUTEL, ...(inst?.rekensleutel || {}) });
export const montagePrijs = (inst) => rekensleutel(inst).montage;

const r2 = (n) => Math.round(n * 100) / 100;

/** Productieprijs en voorgestelde verkoopprijs op basis van gram, printuren en platen. Null als er niets ingevuld is. */
export function berekenPrijs(d, inst) {
  const k = rekensleutel(inst);
  const gram = d.gram > 0 ? d.gram : 0, uren = d.printuren > 0 ? d.printuren : 0;
  if (!gram && !uren) return null;
  const platen = Math.max(1, Math.round(d.platen || 1));
  const gramMetMarge = gram * (1 + k.filamentToeslag / 100);
  const filament = r2((gramMetMarge / 1000) * k.filamentPerKg);
  const printtijd = r2(uren * k.kostPerUur);
  const extraPlaten = r2((platen - 1) * k.extraPlaat);
  const productie = r2(filament + printtijd + extraPlaten);
  // voorstel afgerond op 50 cent naar boven
  const voorstel = Math.ceil(productie * (1 + k.marge / 100) * 2) / 2;
  return { gramMetMarge: Math.round(gramMetMarge * 10) / 10, filament, printtijd, extraPlaten, platen, productie, voorstel };
}
