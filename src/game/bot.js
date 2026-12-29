import {
  countPosition,
  evaluateBid,
  getNextBidAmounts,
  getReserveLock,
  roundMoney,
} from './engine.js';

/**
 * Akıllı Bot Karar Motoru
 * Reyting, pozisyon ihtiyacı (özellikle KL), kulüp/ülke kimyası ve
 * bütçe kilidine saygı duyarak gerçekçi zamanlama ile pey verir veya pas geçer.
 */
export function computeBotValuation(state, bot, item) {
  const lock = getReserveLock(bot, state.pack);
  if (lock.slotsLeft === 0) return 0;

  // Bot zaten 1 kaleci aldıysa (Futbol paketinde) ikinci kaleciye kesinlikle teklif vermez
  const samePosCount = countPosition(bot.squad, item.pos);
  if (state.pack.requiredSlots?.KL && item.pos === 'KL' && samePosCount >= 1) {
    return 0;
  }

  // 1) Reytinge göre bütçeye ölçekli TL değeri (Futbol 50/11 ≈ 4.55 TL, Marvel 30/6 = 5.00 TL)
  const normalized = Math.max(0, (item.rating - 64) / 31); // 0..1
  const avgBudget =
    !state.pack.unlimitedBudget && state.pack.squadSize > 0
      ? state.pack.startingBudget / state.pack.squadSize
      : 4.55;

  let valuation = state.pack.unlimitedBudget
    ? 0.55 + Math.pow(normalized, 1.95) * 11.5
    : avgBudget * (0.28 + Math.pow(normalized, 1.85) * 2.05);

  // 2) Bütçe limitli modlarda kalan ortalama bütçeye göre ölçekle
  if (!state.pack.unlimitedBudget && bot.balance !== null) {
    const avgPerSlot = lock.slotsLeft > 0 ? bot.balance / lock.slotsLeft : 0;
    const budgetFactor = Math.max(0.45, Math.min(1.38, avgPerSlot / avgBudget));
    valuation *= budgetFactor;
  }

  // 3) Pozisyon / Rol ihtiyacı
  if (state.pack.matchType !== 'football') {
    if (samePosCount === 0) {
      valuation += state.pack.unlimitedBudget ? 1.25 : avgBudget * 0.28;
    } else if (samePosCount === 1) {
      valuation += state.pack.unlimitedBudget ? 0.2 : avgBudget * 0.04;
    } else if (samePosCount >= 2) {
      valuation *= 0.48;
    }
  } else if (item.pos === 'KL') {
    if (lock.needsGK) {
      valuation += lock.slotsLeft <= 3
        ? (state.pack.unlimitedBudget ? 5.0 : avgBudget * 0.9)
        : state.pack.unlimitedBudget
          ? 1.5
          : avgBudget * 0.3;
    }
  } else if (item.pos === 'DEF') {
    if (samePosCount < 3) valuation += state.pack.unlimitedBudget ? 0.9 : avgBudget * 0.22;
    else if (samePosCount >= 5) valuation *= 0.38;
  } else if (item.pos === 'ORT') {
    if (samePosCount < 3) valuation += state.pack.unlimitedBudget ? 0.85 : avgBudget * 0.2;
    else if (samePosCount >= 5) valuation *= 0.4;
  } else if (item.pos === 'FOR') {
    if (samePosCount < 2) valuation += state.pack.unlimitedBudget ? 1.2 : avgBudget * 0.26;
    else if (samePosCount >= 4) valuation *= 0.38;
  }

  // 4) Kimya bonusu (aynı kulüp / ülke)
  const clubMatch = bot.squad.filter((p) => p.club === item.club).length;
  const countryMatch = bot.squad.filter((p) => p.country === item.country).length;
  const chemUnit = state.pack.unlimitedBudget ? 1.0 : avgBudget * 0.16;
  valuation += (clubMatch * 0.7 + countryMatch * 0.35) * chemUnit;

  // 5) Bot kişiliği + ufak rastgelelik
  const styleMult =
    bot.botStyle === 'aggressive'
      ? item.rating >= 86
        ? 1.2
        : 0.98
      : bot.botStyle === 'value'
        ? 0.88
        : 1.02;
  valuation *= styleMult * (0.9 + Math.random() * 0.2);

  // Eğer zorunlu kaleci son slottaysa sınırlı modda maxBid'e, sınırsızda makul bir tavan değere çık
  if (lock.mustBuyGKNow && item.pos === 'KL') {
    if (!state.pack.unlimitedBudget) return lock.maxBid;
    return roundMoney(Math.max(valuation, 12));
  }

  // Bot bütçesini son slotlara bırakmak için tek oyuncuya kalan bakiyenin aşırı büyük kısmını basmasın
  const reservePerSlot = Math.max(1.0, avgBudget * 0.32);
  const softCap =
    !state.pack.unlimitedBudget && lock.slotsLeft >= 3
      ? roundMoney(Math.max(state.pack.minStep || 0.5, bot.balance - (lock.slotsLeft - 1) * reservePerSlot))
      : lock.maxBid;

  const minFloor = state.pack.minStep || 0.5;
  const clean = roundMoney(Math.max(minFloor, valuation));
  return state.pack.unlimitedBudget ? clean : Math.min(lock.maxBid, softCap, clean);
}

export function decideBotAction(state, bot, fastMode = false) {
  const item = state.currentLot;
  if (!item || state.phase !== 'bidding') return null;
  if (state.highestBidderId === bot.id) return null;
  if (state.passedIds.includes(bot.id)) return null;

  const { small, big } = getNextBidAmounts(state);
  const canSmall = evaluateBid(state, bot, small);
  if (!canSmall.allowed) {
    return { type: 'pass', delayMs: fastMode ? 120 : 450 };
  }

  const maxWilling = computeBotValuation(state, bot, item);
  const lock = getReserveLock(bot, state.pack);

  // Hiç pey yoksa minimum adımdan (0.50 TL) açılış yap; insanın kartı okuyabilmesi için açılış biraz daha sakin
  if (
    state.currentBid === 0 &&
    maxWilling > 0 &&
    (maxWilling >= small || (lock.slotsLeft <= 2 && item.pos !== 'KL'))
  ) {
    return {
      type: 'bid',
      amount: small,
      delayMs: fastMode ? 140 : 950 + Math.random() * 850,
    };
  }

  if (maxWilling >= small) {
    const canBig = evaluateBid(state, bot, big);
    const jumpBig = canBig.allowed && maxWilling >= big + 1.2 && Math.random() < 0.25;
    const willSnipe =
      !fastMode && !state.pack.noTimeLimit && state.timeLeft !== null && state.timeLeft > 4 && Math.random() < 0.14;
    return {
      type: 'bid',
      amount: jumpBig ? big : small,
      delayMs: fastMode
        ? 150
        : willSnipe
          ? Math.max(900, (state.timeLeft - 2.2) * 1000)
          : 600 + Math.random() * 950,
    };
  }

  return {
    type: 'pass',
    delayMs: fastMode ? 110 : 500 + Math.random() * 650,
  };
}
