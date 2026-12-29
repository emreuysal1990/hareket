// iddaa lig adı ↔ football-data.co.uk lig kodu eşlemesi (ortak: toplayıcı, sonuçlar, sayfa).
// Bir iddaa lig adı listedeki adlardan biriyle aynıysa ya da "ad, ..." diye başlıyorsa eşleşir
// (ör. "İskoçya Premiership, Şampiyona Turu"). Kadın, genç, yedek ve özel bahis ligleri hariç.
export const LIGLER = {
  E0: ['İngiltere Premier Lig'],
  E1: ['İngiltere Championship'],
  E2: ['İngiltere 1. Lig', 'İngiltere League One'],
  E3: ['İngiltere 2. Lig', 'İngiltere League Two'],
  EC: ['İngiltere Ulusal Lig', 'İngiltere National League'],
  SC0: ['İskoçya Premiership', 'İskoçya Premier Ligi', 'İskoçya Premier Lig'],
  SC1: ['İskoçya Championship'],
  SC2: ['İskoçya 1. Lig', 'İskoçya League One'],
  SC3: ['İskoçya 2. Lig', 'İskoçya League Two'],
  D1: ['Almanya Bundesliga'],
  D2: ['Almanya 2. Bundesliga'],
  I1: ['İtalya Serie A'],
  I2: ['İtalya Serie B'],
  SP1: ['İspanya La Liga'],
  SP2: ['İspanya La Liga 2', 'İspanya 2. Lig', 'İspanya Segunda Division'],
  F1: ['Fransa Ligue 1'],
  F2: ['Fransa Ligue 2'],
  N1: ['Hollanda Eredivisie'],
  B1: ['Belçika Pro Lig', 'Belçika Birinci Lig', 'Belçika Pro League'],
  P1: ['Portekiz Premier Lig', 'Portekiz Liga'],
  T1: ['Türkiye Süper Lig'],
  G1: ['Yunanistan Süper Lig'],
};
export const HARIC = /Women|Kadın|Kadınlar|\bU\s?\d{2}\b|Genç|Ümit|Rezerv|Reserve|Youth|Futsal|Plaj|Haftalık|Günlük|Kim Olur|Özel/i;

export function ligKodu(ln) {
  if (!ln || HARIC.test(ln)) return null;
  for (const [kod, adlar] of Object.entries(LIGLER)) {
    for (const ad of adlar) if (ln === ad || ln.startsWith(ad + ',')) return kod;
  }
  return null;
}
