/**
 * Açık Artırma — Saf Oyun Motoru (Kategori Bağımsız)
 * Tüm kurallar, bakiye kilidi, zorunlu pozisyon (en az 1 KL), anti-sniping ve
 * kadro kimya hesaplamaları tek bir temiz modülde tutulur.
 */

export const GAME_MODES = [
  {
    id: 'bot-2',
    title: 'Bot Karşı',
    subtitle: 'Siz vs Akıllı Yapay Zeka',
    playersCount: 2,
    humans: 1,
    badge: '2 Kişi',
    icon: 'bot',
  },
  {
    id: 'local-2',
    title: 'Aynı Cihaz',
    subtitle: 'Yatay · Karşılıklı 2 Kişilik',
    playersCount: 2,
    humans: 2,
    badge: 'Yatay · 2 Kişi',
    icon: 'users',
  },
  {
    id: 'bot-4',
    title: "4'lü Masa",
    subtitle: 'Siz + 3 Rekabetçi Bot',
    playersCount: 4,
    humans: 1,
    badge: '4 Kişi',
    icon: 'zap',
  },
  {
    id: 'local-4',
    title: "4'lü Aynı Cihaz",
    subtitle: '4 Arkadaş Pass & Play',
    playersCount: 4,
    humans: 4,
    badge: '4 Kişi',
    icon: 'users',
  },
];

const PLAYER_COLORS = ['#e2ac49', '#3ec986', '#5aa9e6', '#ef6c57'];
const BOT_NAMES = ['Kartal AI', 'Maestro Bot', 'Taktisyen'];

export function roundMoney(val) {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

export function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getModeById(modeId) {
  return GAME_MODES.find((m) => m.id === modeId) || GAME_MODES[0];
}

export function isDualLandscapeMode(mode) {
  return Boolean(mode && mode.playersCount === 2 && mode.humans === 2);
}

export function createGameState(pack, modeId, customNames = null) {
  const mode = getModeById(modeId);
  const players = [];
  const unlimited = Boolean(pack.unlimitedBudget);

  for (let i = 0; i < mode.playersCount; i += 1) {
    const isHuman = i < mode.humans;
    let name;
    if (customNames && customNames[i]) {
      name = customNames[i];
    } else if (mode.humans === 1) {
      name = isHuman ? 'Sen' : BOT_NAMES[i - 1] || `Bot ${i}`;
    } else {
      name = `Oyuncu ${i + 1}`;
    }

    players.push({
      id: `p-${i + 1}`,
      index: i,
      name,
      isHuman,
      color: PLAYER_COLORS[i % PLAYER_COLORS.length],
      balance: unlimited ? null : roundMoney(pack.startingBudget),
      spent: 0,
      squad: [],
      botStyle: ['balanced', 'aggressive', 'value'][i % 3],
    });
  }

  return {
    pack,
    mode,
    players,
    pool: shuffle(pack.items),
    unsoldPool: [],
    roundNumber: 0,
    currentLot: null,
    currentBid: 0,
    highestBidderId: null,
    passedIds: [],
    timeLeft: pack.noTimeLimit ? null : pack.roundSeconds,
    phase: 'idle', // 'bidding' | 'sold' | 'unsold' | 'paused' | 'finished'
    antiSnipePulse: 0,
    feed: [],
    activeHumanId: players.find((p) => p.isHuman)?.id || players[0].id,
    lastSoldInfo: null,
    pausedFromPhase: null,
  };
}

export function countPosition(squad, pos) {
  return squad.reduce((acc, p) => acc + (p.pos === pos ? 1 : 0), 0);
}

/**
 * Kalan boş yer sayısı kadar minimum bakiye kilidini hesaplar.
 * Örn: 3 boş yer varsa, şu anki oyuncuyu kazanırsa 2 boş yer kalır -> min kilit = 2 * 0.50 = 1.00 TL.
 */
export function getReserveLock(player, pack) {
  const slotsLeft = Math.max(0, pack.squadSize - player.squad.length);
  const slotsAfter = Math.max(0, slotsLeft - 1);
  const gkCount = countPosition(player.squad, 'KL');
  const needsGK = Boolean(pack.requiredSlots?.KL) && gkCount < pack.requiredSlots.KL;

  if (pack.unlimitedBudget) {
    return {
      slotsLeft,
      slotsAfter,
      reserveAmount: 0,
      maxBid: slotsLeft === 0 ? 0 : Infinity,
      unlimited: true,
      needsGK,
      mustBuyGKNow: needsGK && slotsLeft === 1,
    };
  }

  const reserveAmount = roundMoney(slotsAfter * pack.minStep);
  const maxBid = slotsLeft === 0 ? 0 : Math.max(0, roundMoney((player.balance ?? 0) - reserveAmount));

  return {
    slotsLeft,
    slotsAfter,
    reserveAmount,
    maxBid,
    unlimited: false,
    needsGK,
    mustBuyGKNow: needsGK && slotsLeft === 1,
  };
}

export function getNextBidAmounts(state) {
  const minStep = state.pack.minStep || 0.5;
  const majorStep = state.pack.majorStep || 1.0;
  const steps = Array.isArray(state.pack.quickSteps) ? state.pack.quickSteps : [minStep, majorStep, 5, 10];
  const base = state.highestBidderId && state.currentBid > 0 ? state.currentBid : 0;

  return {
    small: roundMoney(base + minStep),
    big: roundMoney(base + majorStep),
    quickOptions: steps.map((step) => ({
      step,
      amount: roundMoney(base + step),
    })),
  };
}

export function canPlayerParticipateInLot(state, player) {
  if (!state.currentLot) return false;
  const lock = getReserveLock(player, state.pack);
  if (lock.slotsLeft === 0) return false;
  if (lock.mustBuyGKNow && state.currentLot.pos !== 'KL') return false;
  if (state.passedIds.includes(player.id)) return false;
  return true;
}

export function evaluateBid(state, player, amount) {
  const lock = getReserveLock(player, state.pack);
  if (state.phase !== 'bidding' || !state.currentLot) {
    return { allowed: false, reason: 'Müzayede kapalı', code: 'PHASE' };
  }
  if (lock.slotsLeft === 0) {
    return { allowed: false, reason: 'Kadro dolu (11/11)', code: 'FULL' };
  }
  if (lock.mustBuyGKNow && state.currentLot.pos !== 'KL') {
    return { allowed: false, reason: 'Son slot: KL zorunlu!', code: 'NEED_GK' };
  }
  if (state.highestBidderId === player.id) {
    return { allowed: false, reason: 'En yüksek pey sizde', code: 'LEADING' };
  }
  if (state.passedIds.includes(player.id)) {
    return { allowed: false, reason: 'Bu tur pas geçtiniz', code: 'PASSED' };
  }
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return { allowed: false, reason: 'Geçerli tutar girin', code: 'INVALID' };
  }
  const cleanAmount = roundMoney(numericAmount);

  if (state.pack.unlimitedBudget) {
    if (state.highestBidderId && state.currentBid > 0 && cleanAmount <= state.currentBid + 0.0001) {
      return {
        allowed: false,
        reason: `${state.currentBid.toFixed(2)} TL üzeri girin`,
        code: 'LOW',
      };
    }
    return { allowed: true, reason: '', code: 'OK' };
  }

  const minRequired =
    state.highestBidderId && state.currentBid > 0
      ? roundMoney(state.currentBid + state.pack.minStep)
      : roundMoney(state.pack.minStep);

  if (cleanAmount < minRequired) {
    return { allowed: false, reason: `En az ${minRequired.toFixed(2)} TL`, code: 'LOW' };
  }
  if (cleanAmount > (player.balance ?? 0) + 0.0001) {
    return { allowed: false, reason: 'Bakiye yetersiz', code: 'NO_FUNDS' };
  }
  if (cleanAmount > lock.maxBid + 0.0001) {
    return {
      allowed: false,
      reason: `Kilitli · Max ${lock.maxBid.toFixed(2)} TL`,
      code: 'LOCKED',
    };
  }
  return { allowed: true, reason: '', code: 'OK' };
}

export function getEligibleBidders(state) {
  return state.players.filter((p) => {
    if (p.id === state.highestBidderId) return false;
    if (!canPlayerParticipateInLot(state, p)) return false;
    const probe = state.pack.unlimitedBudget
      ? roundMoney((state.currentBid || 0) + 0.01)
      : getNextBidAmounts(state).small;
    return evaluateBid(state, p, probe).allowed;
  });
}

export function allPlayersComplete(state) {
  return state.players.every((p) => p.squad.length >= state.pack.squadSize);
}

export function pickNextLot(state) {
  if (allPlayersComplete(state)) {
    state.phase = 'finished';
    state.currentLot = null;
    return null;
  }

  // Havuz biterse satılmayanları karıştırıp geri koy; gerekirse yedek klonla
  if (state.pool.length === 0) {
    if (state.unsoldPool.length > 0) {
      state.pool = shuffle(state.unsoldPool);
      state.unsoldPool = [];
    } else {
      const takenIds = new Set(
        state.players.flatMap((p) => p.squad.map((s) => s.id))
      );
      const remaining = state.pack.items.filter((item) => !takenIds.has(item.id));
      state.pool = shuffle(remaining.length > 0 ? remaining : state.pack.items);
    }
  }

  // Zorunlu kaleci kilitlenmesini önlemek için akıllı çekiliş
  const criticalGK = state.players.some((p) => {
    const lock = getReserveLock(p, state.pack);
    return lock.needsGK && lock.slotsLeft > 0 && lock.slotsLeft <= 2;
  });
  const urgentGK = state.players.some((p) => {
    const lock = getReserveLock(p, state.pack);
    return lock.needsGK && lock.slotsLeft > 0 && lock.slotsLeft <= 4;
  });

  let pickedIndex = -1;
  if (criticalGK || (urgentGK && Math.random() < 0.58)) {
    pickedIndex = state.pool.findIndex((item) => item.pos === 'KL');
    if (pickedIndex === -1) {
      const fallbackGK = state.unsoldPool.findIndex((item) => item.pos === 'KL');
      if (fallbackGK !== -1) {
        const [gk] = state.unsoldPool.splice(fallbackGK, 1);
        state.pool.unshift(gk);
        pickedIndex = 0;
      }
    }
  }

  if (pickedIndex === -1) {
    pickedIndex = 0;
  }

  const [lot] = state.pool.splice(pickedIndex, 1);
  state.roundNumber += 1;
  state.currentLot = lot;
  state.currentBid = 0;
  state.highestBidderId = null;
  state.passedIds = [];
  state.timeLeft = state.pack.noTimeLimit ? null : state.pack.roundSeconds;
  state.phase = 'bidding';
  state.antiSnipePulse = 0;
  state.lastSoldInfo = null;
  state.feed = [{ type: 'lot', text: `Tur #${state.roundNumber}: ${lot.name} (${lot.pos}) sahnede!` }];

  // Kaleci zorunluluğu olan veya kadrosu dolu olan oyuncuları otomatik pas işaretle
  for (const p of state.players) {
    const lock = getReserveLock(p, state.pack);
    if (lock.slotsLeft === 0 || (lock.mustBuyGKNow && lot.pos !== 'KL')) {
      state.passedIds.push(p.id);
    }
  }

  ensureActiveHumanFocus(state);
  return lot;
}

export function ensureActiveHumanFocus(state) {
  const humans = state.players.filter((p) => p.isHuman);
  if (humans.length === 0) return;

  const current = humans.find((h) => h.id === state.activeHumanId);
  const { small } = getNextBidAmounts(state);
  if (current && evaluateBid(state, current, small).allowed) {
    return;
  }

  const nextValid = humans.find((h) => evaluateBid(state, h, small).allowed);
  if (nextValid) {
    state.activeHumanId = nextValid.id;
    return;
  }

  const anyNotPassed = humans.find((h) => canPlayerParticipateInLot(state, h));
  state.activeHumanId = anyNotPassed ? anyNotPassed.id : humans[0].id;
}

export function advanceHumanFocusAfterAction(state, actedPlayerId) {
  const humans = state.players.filter((p) => p.isHuman);
  if (humans.length <= 1) return;

  const idx = humans.findIndex((h) => h.id === actedPlayerId);
  const { small } = getNextBidAmounts(state);

  for (let step = 1; step <= humans.length; step += 1) {
    const candidate = humans[(idx + step) % humans.length];
    if (candidate.id === state.highestBidderId) continue;
    if (evaluateBid(state, candidate, small).allowed) {
      state.activeHumanId = candidate.id;
      return;
    }
  }
  ensureActiveHumanFocus(state);
}

export function applyBid(state, playerId, amount) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, reason: 'Oyuncu bulunamadı' };

  const check = evaluateBid(state, player, amount);
  if (!check.allowed) {
    return { ok: false, reason: check.reason };
  }

  const cleanAmount = roundMoney(amount);
  const prevBid = state.currentBid;
  const delta = prevBid > 0 ? roundMoney(cleanAmount - prevBid) : cleanAmount;
  state.currentBid = cleanAmount;
  state.highestBidderId = player.id;

  // Anti-sniping: yalnızca süreli modda pey gelince süre uzar
  let antiSniped = false;
  if (!state.pack.noTimeLimit && state.timeLeft !== null && state.timeLeft < state.pack.antiSnipeSeconds) {
    state.timeLeft = state.pack.antiSnipeSeconds;
    state.antiSnipePulse = Date.now();
    antiSniped = true;
  }

  state.feed.unshift({
    type: 'bid',
    playerColor: player.color,
    text: prevBid > 0
      ? `${player.name} +${delta.toFixed(2)} → ${cleanAmount.toFixed(2)} TL${antiSniped ? ' (+3sn!)' : ''}`
      : `${player.name} açılış: ${cleanAmount.toFixed(2)} TL`,
  });
  state.feed = state.feed.slice(0, 6);

  // Diğer tüm uygun oyuncular kilitlendi/pas geçtiyse turu hemen bitir
  const remaining = getEligibleBidders(state);
  const roundFinished = remaining.length === 0;

  if (!roundFinished) {
    advanceHumanFocusAfterAction(state, playerId);
  }

  return { ok: true, antiSniped, roundFinished, amount: cleanAmount, delta };
}

export function applyPass(state, playerId) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || state.phase !== 'bidding') return { ok: false };
  if (state.highestBidderId === player.id) return { ok: false };
  if (state.passedIds.includes(playerId)) return { ok: false };

  state.passedIds.push(playerId);
  state.feed.unshift({
    type: 'pass',
    playerColor: player.color,
    text: `${player.name} pas geçti`,
  });
  state.feed = state.feed.slice(0, 6);

  const remaining = getEligibleBidders(state);
  const roundFinished = remaining.length === 0;

  if (!roundFinished) {
    advanceHumanFocusAfterAction(state, playerId);
  }

  return { ok: true, roundFinished };
}

export function settleCurrentLot(state) {
  if (!state.currentLot) return { outcome: 'none' };

  if (state.highestBidderId) {
    const winner = state.players.find((p) => p.id === state.highestBidderId);
    const paid = roundMoney(state.currentBid);
    winner.spent = roundMoney((winner.spent || 0) + paid);
    if (winner.balance !== null && winner.balance !== undefined) {
      winner.balance = Math.max(0, roundMoney(winner.balance - paid));
    }
    const acquired = { ...state.currentLot, paid };
    winner.squad.push(acquired);

    state.lastSoldInfo = {
      item: acquired,
      winnerId: winner.id,
      winnerName: winner.name,
      winnerColor: winner.color,
      paid,
    };
    state.phase = 'sold';
    state.feed.unshift({
      type: 'sold',
      playerColor: winner.color,
      text: `SATILDI! ${winner.name} → ${acquired.name} (${paid.toFixed(2)} TL)`,
    });
    state.feed = state.feed.slice(0, 6);

    return { outcome: 'sold', info: state.lastSoldInfo };
  }

  // Kimse pey vermediyse
  state.unsoldPool.push(state.currentLot);
  state.lastSoldInfo = {
    item: state.currentLot,
    winnerId: null,
  };
  state.phase = 'unsold';
  state.feed.unshift({
    type: 'unsold',
    text: `${state.currentLot.name} teklifsiz geçildi`,
  });
  state.feed = state.feed.slice(0, 6);

  return { outcome: 'unsold', info: state.lastSoldInfo };
}

/**
 * Kadro istatistikleri: Ortalama reyting, Kimya (kulüp & ülke uyumu), Pozisyon Dengesi ve Toplam Güç.
 */
export function computeSquadStats(squad, pack) {
  const posCounts = { KL: 0, DEF: 0, ORT: 0, FOR: 0 };
  const clubCounts = {};
  const countryCounts = {};
  let ratingSum = 0;
  let totalSpent = 0;

  for (const p of squad) {
    ratingSum += p.rating;
    totalSpent += p.paid || 0;
    posCounts[p.pos] = (posCounts[p.pos] || 0) + 1;
    if (p.club) clubCounts[p.club] = (clubCounts[p.club] || 0) + 1;
    if (p.country) countryCounts[p.country] = (countryCounts[p.country] || 0) + 1;
  }

  const avgRating = squad.length > 0 ? roundMoney(ratingSum / squad.length) : 0;

  // Kimya puanı: aynı kulüp (12 puan/çift) + aynı ülke (6 puan/çift)
  let clubLinks = 0;
  let countryLinks = 0;
  Object.values(clubCounts).forEach((count) => {
    if (count >= 2) clubLinks += (count * (count - 1)) / 2;
  });
  Object.values(countryCounts).forEach((count) => {
    if (count >= 2) countryLinks += (count * (count - 1)) / 2;
  });

  const rawChem = 25 + clubLinks * 11 + countryLinks * 5;
  const chemistry = squad.length === 0 ? 0 : Math.min(100, Math.round(rawChem));

  // Pozisyon dengesi (100 üzerinden)
  let balanceScore = 0;
  if (squad.length > 0) {
    balanceScore = 40;
    if (posCounts.KL >= 1) balanceScore += 22;
    else balanceScore -= 25;

    if (posCounts.KL > 2) balanceScore -= (posCounts.KL - 2) * 10;

    if (posCounts.DEF >= 3 && posCounts.DEF <= 5) balanceScore += 14;
    else if (posCounts.DEF >= 2) balanceScore += 6;
    else balanceScore -= 8;

    if (posCounts.ORT >= 2 && posCounts.ORT <= 5) balanceScore += 14;
    else if (posCounts.ORT >= 1) balanceScore += 6;
    else balanceScore -= 8;

    if (posCounts.FOR >= 1 && posCounts.FOR <= 4) balanceScore += 10;
    else balanceScore -= 6;

    balanceScore = Math.max(15, Math.min(100, balanceScore));
  }

  // Birleşik maç gücü (simülasyon için)
  const overallPower =
    squad.length === 0
      ? 0
      : roundMoney(avgRating + (chemistry - 45) * 0.085 + (balanceScore - 60) * 0.075);

  // En iyi kulüp & ülke bağları
  const topClub = Object.entries(clubCounts).sort((a, b) => b[1] - a[1])[0];
  const topCountry = Object.entries(countryCounts).sort((a, b) => b[1] - a[1])[0];

  // Formasyon tahmini (KL hariç)
  const def = posCounts.DEF;
  const ort = posCounts.ORT;
  const fwd = posCounts.FOR;
  const formation =
    squad.length >= pack.squadSize
      ? `${def}-${ort}-${fwd}`
      : `${def}-${ort}-${fwd} (${squad.length}/${pack.squadSize})`;

  return {
    count: squad.length,
    avgRating,
    chemistry,
    clubLinks,
    countryLinks,
    posCounts,
    balanceScore,
    totalSpent: roundMoney(totalSpent),
    overallPower,
    formation,
    topClub: topClub && topClub[1] >= 2 ? { name: topClub[0], count: topClub[1] } : null,
    topCountry: topCountry && topCountry[1] >= 2 ? { name: topCountry[0], count: topCountry[1] } : null,
  };
}
