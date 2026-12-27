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

  // 1) Reytinge göre bütçeye ölçekli TL değeri
  const normalized = Math.max(0, (item.rating - 64) / 31); // 0..1
  const avgBudget =
    !state.pack.unlimitedBudget && state.pack.squadSize > 0
      ? state.pack.startingBudget / state.pack.squadSize
      : 0.92;
  const budgetScale = state.pack.unlimitedBudget ? 1 : Math.max(1, avgBudget / 0.92);

  let valuation = state.pack.unlimitedBudget
    ? 0.55 + Math.pow(normalized, 1.95) * 11.5
    : 0.45 + Math.pow(normalized, 1.88) * (2.25 * budgetScale);

  // 2) Bütçe limitli modlarda kalan ortalama bütçeye göre ölçekle
  if (!state.pack.unlimitedBudget && bot.balance !== null) {
    const avgPerSlot = lock.slotsLeft > 0 ? bot.balance / lock.slotsLeft : 0;
    const budgetFactor = Math.max(0.55, Math.min(1.5, avgPerSlot / avgBudget));
    valuation *= budgetFactor;
  }

  // 3) Pozisyon ihtiyacı
  const samePosCount = countPosition(bot.squad, item.pos);
  if (item.pos === 'KL') {
    if (lock.needsGK) {
      valuation += lock.slotsLeft <= 3
        ? (state.pack.unlimitedBudget ? 5.0 : 1.5 * budgetScale)
        : state.pack.unlimitedBudget
          ? 1.5
          : 0.5 * budgetScale;
    } else if (samePosCount === 1) {
      valuation *= 0.22; // Zaten KL var, ikinciyi çok ucuz değilse alma
    } else {
      valuation = 0; // 2 KL fazlasıyla yeterli
    }
  } else if (item.pos === 'DEF') {
    if (samePosCount < 3) valuation += state.pack.unlimitedBudget ? 0.9 : 0.25 * budgetScale;
    else if (samePosCount >= 5) valuation *= 0.6;
  } else if (item.pos === 'ORT') {
    if (samePosCount < 3) valuation += state.pack.unlimitedBudget ? 0.85 : 0.22 * budgetScale;
    else if (samePosCount >= 5) valuation *= 0.65;
  } else if (item.pos === 'FOR') {
    if (samePosCount < 2) valuation += state.pack.unlimitedBudget ? 1.2 : 0.32 * budgetScale;
    else if (samePosCount >= 4) valuation *= 0.62;
  }

  // 4) Kimya bonusu (aynı kulüp / ülke)
  const clubMatch = bot.squad.filter((p) => p.club === item.club).length;
  const countryMatch = bot.squad.filter((p) => p.country === item.country).length;
  const chemScale = state.pack.unlimitedBudget ? 2.5 : Math.max(1, budgetScale * 0.8);
  valuation += (clubMatch * 0.28 + countryMatch * 0.14) * chemScale;

  // 5) Bot kişiliği + ufak rastgelelik
  const styleMult =
    bot.botStyle === 'aggressive'
      ? item.rating >= 86
        ? 1.28
        : 1.02
      : bot.botStyle === 'value'
        ? 0.9
        : 1.06;
  valuation *= styleMult * (0.9 + Math.random() * 0.22);

  // Eğer zorunlu kaleci son slottaysa sınırlı modda maxBid'e, sınırsızda makul bir tavan değere çık
  if (lock.mustBuyGKNow && item.pos === 'KL') {
    if (!state.pack.unlimitedBudget) return lock.maxBid;
    return roundMoney(Math.max(valuation, 12));
  }

  const clean = roundMoney(valuation);
  return state.pack.unlimitedBudget ? clean : Math.min(lock.maxBid, clean);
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

  // Hiç pey yoksa ve ucuza alabiliyorsa yüksek ihtimalle açılış yap (gereksiz 3. KL hariç)
  if (
    state.currentBid === 0 &&
    maxWilling > 0 &&
    (maxWilling >= small || (lock.slotsLeft <= 2 && item.pos !== 'KL'))
  ) {
    const canBig = evaluateBid(state, bot, big);
    const useBig = canBig.allowed && maxWilling >= big + 0.55 && Math.random() < 0.35;
    return {
      type: 'bid',
      amount: useBig ? big : small,
      delayMs: fastMode ? 140 : 600 + Math.random() * 900,
    };
  }

  if (maxWilling >= small) {
    const canBig = evaluateBid(state, bot, big);
    const jumpBig = canBig.allowed && maxWilling >= big + 0.65 && Math.random() < 0.28;
    const willSnipe =
      !fastMode && !state.pack.noTimeLimit && state.timeLeft !== null && state.timeLeft > 4 && Math.random() < 0.14;
    return {
      type: 'bid',
      amount: jumpBig ? big : small,
      delayMs: fastMode
        ? 150
        : willSnipe
          ? Math.max(900, (state.timeLeft - 2.2) * 1000)
          : 600 + Math.random() * 1100,
    };
  }

  return {
    type: 'pass',
    delayMs: fastMode ? 110 : 450 + Math.random() * 650,
  };
}
