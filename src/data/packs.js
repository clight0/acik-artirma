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
    startingBudget: 10.0,
    minStep: 0.5,
    majorStep: 1.0,
    roundSeconds: 10,
    antiSnipeSeconds: 3,
    currencySymbol: 'TL',
    supportsLiveApi: true,
    apiLabel: 'TheSportsDB',
    requiredSlots: {
      KL: 1,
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
    startingBudget: 10.0,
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
    startingBudget: 10.0,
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
    startingBudget: 10.0,
    currencySymbol: 'TL',
  },
];

export function getPackById(id) {
  return AUCTION_PACKS.find((p) => p.id === id) || AUCTION_PACKS[0];
}
