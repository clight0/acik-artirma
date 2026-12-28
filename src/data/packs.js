import footballPlayers from './football.json';

/**
 * Açık Artırma — Çok Kategorili Paket Kayıt Sistemi
 * Yeni bir tür (Basketbol, Sinema, Espor, Tarih, vb.) eklemek için
 * buraya yeni bir paket objesi ve karşılık gelen JSON havuzu eklemeniz yeterlidir.
 */
export const AUCTION_PACKS = [
  {
    id: 'football',
    name: 'Futbol',
    subtitle: 'Süper Lig & Dünya Yıldızları',
    badge: 'Aktif Paket',
    available: true,
    itemCount: footballPlayers.length,
    squadSize: 11,
    startingBudget: 50,
    unlimitedBudget: false,
    noTimeLimit: true,
    minStep: 0.5,
    majorStep: 1.0,
    quickSteps: [0.5, 1.0, 2.0, 5.0],
    roundSeconds: 0,
    antiSnipeSeconds: 0,
    currencySymbol: 'TL',
    supportsLiveApi: true,
    apiLabel: 'TheSportsDB + Wikipedia',
    requiredSlots: {
      KL: 1,
    },
    maxSlots: {
      KL: 2,
    },
    positionLabels: {
      KL: 'Kaleci',
      DEF: 'Defans',
      ORT: 'Orta Saha',
      FOR: 'Forvet',
    },
    positionOrder: ['KL', 'DEF', 'ORT', 'FOR'],
    items: footballPlayers,
  },
  {
    id: 'basketball',
    name: 'Basketbol',
    subtitle: 'İlk 5 + Bench Müzayedesi',
    badge: 'Yakında',
    available: false,
    itemCount: 0,
    squadSize: 5,
    startingBudget: 20,
    unlimitedBudget: false,
    noTimeLimit: true,
    currencySymbol: 'TL',
  },
  {
    id: 'cinema',
    name: 'Sinema',
    subtitle: 'Film & Yönetmen Kadrosu',
    badge: 'Yakında',
    available: false,
    itemCount: 0,
    squadSize: 5,
    startingBudget: 20,
    unlimitedBudget: false,
    noTimeLimit: true,
    currencySymbol: 'TL',
  },
  {
    id: 'esports',
    name: 'Espor',
    subtitle: 'Takım & Rol Açık Artırması',
    badge: 'Yakında',
    available: false,
    itemCount: 0,
    squadSize: 5,
    startingBudget: 20,
    unlimitedBudget: false,
    noTimeLimit: true,
    currencySymbol: 'TL',
  },
];

export function getPackById(id) {
  return AUCTION_PACKS.find((p) => p.id === id) || AUCTION_PACKS[0];
}
