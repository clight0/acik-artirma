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
    subtitle: 'Yatay · 4 Köşe Masa Düzeni',
    playersCount: 4,
    humans: 4,
    badge: 'Yatay · 4 Kişi',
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

/**
 * Dengeli deste üretici:
 * - Her dalgada paketin rollerini dengeli dağıtır
 * - Zorunlu KL varsa ilk 6 kart içinde en az 1 KL olmasını garanti eder
 * - Aynı rolün/mevkinin üst üste 2'den fazla gelmesini engeller
 */
export function buildBalancedDeck(items, pack = null) {
  const order =
    Array.isArray(pack?.positionOrder) && pack.positionOrder.length > 0
      ? pack.positionOrder
      : ['KL', 'DEF', 'ORT', 'FOR'];
  const waveTemplate =
    Array.isArray(pack?.deckWaveTemplate) && pack.deckWaveTemplate.length > 0
      ? pack.deckWaveTemplate
      : ['KL', 'DEF', 'DEF', 'DEF', 'ORT', 'ORT', 'ORT', 'FOR', 'FOR'];

  const orderSet = new Set(order);
  const buckets = { OTHER: shuffle(items.filter((p) => !orderSet.has(p.pos))) };
  for (const pos of order) {
    buckets[pos] = shuffle(items.filter((p) => p.pos === pos));
  }

  const result = [];

  const pushAntiStreak = (candidates) => {
    const pool = shuffle(candidates);
    while (pool.length > 0) {
      const len = result.length;
      const lastPos = len >= 1 ? result[len - 1].pos : null;
      const prevPos = len >= 2 ? result[len - 2].pos : null;
      const blockedPos = lastPos && lastPos === prevPos ? lastPos : null;

      let pickIdx = 0;
      if (blockedPos) {
        const altIdx = pool.findIndex((c) => c.pos !== blockedPos);
        if (altIdx !== -1) pickIdx = altIdx;
      }
      result.push(pool.splice(pickIdx, 1)[0]);
    }
  };

  const hasRemaining = () =>
    buckets.OTHER.length > 0 || order.some((pos) => buckets[pos].length > 0);

  while (hasRemaining()) {
    const wave = [];
    for (const pos of waveTemplate) {
      if (buckets[pos] && buckets[pos].length > 0) {
        wave.push(buckets[pos].pop());
      }
    }
    if (wave.length === 0) {
      const leftovers = [...buckets.OTHER.splice(0)];
      for (const pos of order) {
        leftovers.push(...buckets[pos].splice(0));
      }
      pushAntiStreak(leftovers);
      break;
    }
    pushAntiStreak(wave);
  }

  // Zorunlu kaleci paketi ise ilk 6 kart içinde en az 1 KL olmasını garanti et
  const requiresGK = pack ? Boolean(pack.requiredSlots?.KL) : true;
  if (requiresGK) {
    const firstGkIdx = result.findIndex((p) => p.pos === 'KL');
    if (firstGkIdx >= 6) {
      const targetIdx = 2 + Math.floor(Math.random() * 4); // 2..5 arası
      const [gk] = result.splice(firstGkIdx, 1);
      result.splice(targetIdx, 0, gk);
    }
  }

  // Dalga sınırlarında oluşabilecek 3+ ardışık aynı mevki/rol dizilerini temizle
  for (let i = 2; i < result.length; i += 1) {
    if (result[i].pos === result[i - 1].pos && result[i].pos === result[i - 2].pos) {
      const swapIdx = result.findIndex((item, idx) => idx > i && item.pos !== result[i].pos);
      if (swapIdx !== -1) {
        [result[i], result[swapIdx]] = [result[swapIdx], result[i]];
      }
    }
  }

  return result;
}

export function getModeById(modeId) {
  return GAME_MODES.find((m) => m.id === modeId) || GAME_MODES[0];
}

export function isDualLandscapeMode(mode) {
  return Boolean(mode && mode.playersCount === 2 && mode.humans === 2);
}

export function isQuadTabletopMode(mode) {
  return Boolean(mode && mode.playersCount === 4 && mode.humans === 4);
}

export const MAX_HUMAN_PASSES = 3;

export function createGameState(basePack, modeId, extra = null) {
  const customNames = Array.isArray(extra) ? extra : null;
  const overrides = extra && !Array.isArray(extra) && typeof extra === 'object' ? extra : {};
  const pack = { ...basePack, ...overrides };
  if (pack.noTimeLimit === false) {
    pack.roundSeconds = pack.roundSeconds > 0 ? pack.roundSeconds : (basePack.roundSeconds > 0 ? basePack.roundSeconds : 10);
    pack.antiSnipeSeconds = pack.antiSnipeSeconds > 0 ? pack.antiSnipeSeconds : (basePack.antiSnipeSeconds > 0 ? basePack.antiSnipeSeconds : 3);
  }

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
      passesLeft: isHuman ? MAX_HUMAN_PASSES : null,
      botStyle: ['balanced', 'aggressive', 'value'][i % 3],
    });
  }

  return {
    pack,
    mode,
    players,
    pool: buildBalancedDeck(pack.items, pack),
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
 * Kalan kadro yeri ve kullanılabilir maksimum teklif bilgisini hesaplar.
 * Rezerv kilidi kaldırılmıştır: oyuncu kalan bakiyesinin tamamını teklif edebilir.
 */
export function canPlayerAffordAnyBid(player, pack) {
  if (pack.unlimitedBudget) return true;
  return (player.balance ?? 0) + 0.0001 >= (pack.minStep || 0.5);
}

export function isPlayerDone(player, pack) {
  return player.squad.length >= pack.squadSize;
}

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

  const maxBid = slotsLeft === 0 ? 0 : Math.max(0, roundMoney(player.balance ?? 0));

  return {
    slotsLeft,
    slotsAfter,
    reserveAmount: 0,
    maxBid,
    unlimited: false,
    needsGK,
    mustBuyGKNow: needsGK && slotsLeft === 1,
  };
}

export function getNextBidAmounts(state) {
  const minStep = state.pack.minStep || 0.5;
  const majorStep = state.pack.majorStep || 1.0;
  const steps = Array.isArray(state.pack.quickSteps) ? state.pack.quickSteps : [minStep, majorStep, 3, 5];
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

export function isMaxPositionReached(player, pos, pack) {
  const cap = pack.maxSlots?.[pos];
  if (!cap) return false;
  return countPosition(player.squad, pos) >= cap;
}

export function isFreeFillPhase(state) {
  if (allPlayersComplete(state)) return false;
  const incomplete = state.players.filter((p) => !isPlayerDone(p, state.pack));
  if (incomplete.length === 0) return false;
  return incomplete.every((p) => !canPlayerAffordAnyBid(p, state.pack));
}

export function canPlayerParticipateInLot(state, player) {
  if (!state.currentLot) return false;
  const lock = getReserveLock(player, state.pack);
  if (lock.slotsLeft === 0) return false;
  if (!canPlayerAffordAnyBid(player, state.pack)) return false;
  if (lock.mustBuyGKNow && state.currentLot.pos !== 'KL') return false;
  if (isMaxPositionReached(player, state.currentLot.pos, state.pack)) return false;
  if (state.passedIds.includes(player.id)) return false;
  return true;
}

export function evaluateBid(state, player, amount) {
  const lock = getReserveLock(player, state.pack);
  if (state.phase !== 'bidding' || !state.currentLot) {
    return { allowed: false, reason: 'Kapalı', code: 'PHASE' };
  }
  if (lock.slotsLeft === 0) {
    return { allowed: false, reason: `Kadro dolu (${state.pack.squadSize}/${state.pack.squadSize})`, code: 'FULL' };
  }
  if (!canPlayerAffordAnyBid(player, state.pack)) {
    return { allowed: false, reason: 'Bakiye bitti', code: 'NO_FUNDS' };
  }
  if (lock.mustBuyGKNow && state.currentLot.pos !== 'KL') {
    return { allowed: false, reason: 'Son slot: KL zorunlu!', code: 'NEED_GK' };
  }
  if (isMaxPositionReached(player, state.currentLot.pos, state.pack)) {
    const cap = state.pack.maxSlots?.[state.currentLot.pos];
    return {
      allowed: false,
      reason: `En fazla ${cap} ${state.currentLot.pos}`,
      code: 'MAX_POS',
    };
  }
  if (state.highestBidderId === player.id) {
    return { allowed: false, reason: 'Sizde', code: 'LEADING' };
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
  return state.players.every((p) => isPlayerDone(p, state.pack));
}

function getPreferredFreePositions(player, pack) {
  if (pack.matchType !== 'football') {
    const order =
      Array.isArray(pack.positionOrder) && pack.positionOrder.length > 0
        ? pack.positionOrder
        : ['TNK', 'ATK', 'MYS', 'TEK'];
    return order
      .filter((pos) => !isMaxPositionReached(player, pos, pack))
      .map((pos) => ({ pos, c: countPosition(player.squad, pos) }))
      .sort((a, b) => a.c - b.c)
      .map((entry) => entry.pos);
  }

  const gk = countPosition(player.squad, 'KL');
  const def = countPosition(player.squad, 'DEF');
  const ort = countPosition(player.squad, 'ORT');
  const fwd = countPosition(player.squad, 'FOR');
  const lock = getReserveLock(player, pack);

  if (lock.needsGK) return ['KL'];

  // Zaten kaleci varsa asla 2. kaleciye öncelik verme; eksik mevkileri tamamla
  const needs = [];
  if (def < 3) needs.push({ pos: 'DEF', gap: 3 - def });
  if (ort < 3) needs.push({ pos: 'ORT', gap: 3 - ort });
  if (fwd < 1) needs.push({ pos: 'FOR', gap: 2 - fwd });
  if (needs.length > 0) {
    needs.sort((a, b) => b.gap - a.gap);
    return needs.map((n) => n.pos);
  }
  const order = [
    { pos: 'DEF', c: def },
    { pos: 'ORT', c: ort },
    { pos: 'FOR', c: fwd },
  ].sort((a, b) => a.c - b.c);
  if (gk === 0) return ['KL', ...order.map((o) => o.pos)];
  return order.map((o) => o.pos);
}

function pickReserveLotForFreeFill(state) {
  const incomplete = state.players
    .filter((p) => !isPlayerDone(p, state.pack) && !canPlayerAffordAnyBid(p, state.pack))
    .sort((a, b) => {
      const diff = a.squad.length - b.squad.length;
      if (diff !== 0) return diff;
      return (b.isHuman ? 1 : 0) - (a.isHuman ? 1 : 0);
    });
  const target = incomplete[0];
  if (!target) return -1;

  // Bedelsiz tamamlamada unsoldPool'u da birleştir ki alt kademe oyuncular her zaman bulunabilsin
  if (state.unsoldPool.length > 0) {
    state.pool.push(...state.unsoldPool);
    state.unsoldPool = [];
  }

  const preferredPos = getPreferredFreePositions(target, state.pack);
  const lowThreshold = state.pack.matchType === 'battle' ? 81 : 77;

  for (const pos of preferredPos) {
    const indices = [];
    for (let i = 0; i < state.pool.length; i += 1) {
      if (state.pool[i].pos === pos) indices.push(i);
    }
    if (indices.length === 0) continue;

    // Alt/yedek reytingli kartları önceliklendir; en düşük 4 aday arasından rastgele seç
    indices.sort((a, b) => state.pool[a].rating - state.pool[b].rating);
    const lowTier = indices.filter((i) => state.pool[i].rating <= lowThreshold);
    const shortList = lowTier.length > 0 ? lowTier.slice(0, 4) : indices.slice(0, 4);
    return shortList[Math.floor(Math.random() * shortList.length)];
  }

  // Son çare: hedef oyuncunun maxSlots sınırına takılmayan (ve gerekirse KL olmayan) en düşük reytingli kart
  const requiresGK = Boolean(state.pack.requiredSlots?.KL);
  const fallbackIndices = [];
  for (let i = 0; i < state.pool.length; i += 1) {
    const candidate = state.pool[i];
    if (requiresGK && candidate.pos === 'KL') continue;
    if (isMaxPositionReached(target, candidate.pos, state.pack)) continue;
    fallbackIndices.push(i);
  }
  if (fallbackIndices.length > 0) {
    fallbackIndices.sort((a, b) => state.pool[a].rating - state.pool[b].rating);
    return fallbackIndices[0];
  }
  return 0;
}

export function pickNextLot(state) {
  if (allPlayersComplete(state)) {
    state.phase = 'finished';
    state.currentLot = null;
    return null;
  }

  // Havuz biterse satılmayanları dengeli karıştırıp geri koy; gerekirse kalanları ekle
  if (state.pool.length === 0) {
    if (state.unsoldPool.length > 0) {
      state.pool = buildBalancedDeck(state.unsoldPool, state.pack);
      state.unsoldPool = [];
    } else {
      const takenIds = new Set(
        state.players.flatMap((p) => p.squad.map((s) => s.id))
      );
      const remaining = state.pack.items.filter((item) => !takenIds.has(item.id));
      state.pool = buildBalancedDeck(
        remaining.length > 0 ? remaining : state.pack.items,
        state.pack
      );
    }
  }

  let pickedIndex = -1;

  // Tüm eksik kadrolu oyuncuların bakiyesi bittiyse: bedelsiz yedek + eksik mevki/rol tamamlama fazı
  if (isFreeFillPhase(state)) {
    pickedIndex = pickReserveLotForFreeFill(state);
  } else if (state.pack.requiredSlots?.KL) {
    // Ücretli faz (Futbol): yalnızca hâlâ teklif verebilen oyuncuların kaleci ihtiyacına göre acil KL çek
    const activePaying = state.players.filter(
      (p) => !isPlayerDone(p, state.pack) && canPlayerAffordAnyBid(p, state.pack)
    );
    const criticalGK = activePaying.some((p) => {
      const lock = getReserveLock(p, state.pack);
      return lock.needsGK && lock.slotsLeft > 0 && lock.slotsLeft <= 2;
    });
    const urgentGK = activePaying.some((p) => {
      const lock = getReserveLock(p, state.pack);
      return lock.needsGK && lock.slotsLeft > 0 && lock.slotsLeft <= 4;
    });

    if (criticalGK || (urgentGK && Math.random() < 0.5)) {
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

    // Hâlâ teklif verebilen herkes zaten kaleci limitine (veya en az 1 KL + bot) ulaştıysa gereksiz KL atla
    if (pickedIndex === -1 && state.pool.length > 0 && state.pool[0].pos === 'KL') {
      const anyoneCanBuyGK = activePaying.some((p) => {
        if (isMaxPositionReached(p, 'KL', state.pack)) return false;
        if (!p.isHuman && countPosition(p.squad, 'KL') >= 1) return false;
        return true;
      });
      if (!anyoneCanBuyGK) {
        const nonGkIdx = state.pool.findIndex((item) => item.pos !== 'KL');
        if (nonGkIdx !== -1) pickedIndex = nonGkIdx;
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

  // Kaleci zorunluluğu olan, mevki sınırına ulaşan, kadrosu dolu olan veya bakiyesi yetersiz oyuncuları otomatik pas işaretle
  for (const p of state.players) {
    const lock = getReserveLock(p, state.pack);
    if (
      isPlayerDone(p, state.pack) ||
      !canPlayerAffordAnyBid(p, state.pack) ||
      (lock.mustBuyGKNow && lot.pos !== 'KL') ||
      isMaxPositionReached(p, lot.pos, state.pack)
    ) {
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
      ? `${player.name} +${delta.toFixed(2)} → ${cleanAmount.toFixed(2)} TL${antiSniped ? ` (+${state.pack.antiSnipeSeconds || 3}sn!)` : ''}`
      : `${player.name} açılış: ${cleanAmount.toFixed(2)} TL`,
  });
  state.feed = state.feed.slice(0, 6);

  // Diğer tüm uygun oyuncular kilitlendi/pas geçtiyse turu hemen bitir
  const remaining = getEligibleBidders(state);
  const roundFinished = remaining.length === 0;

  if (roundFinished && !state.pack.unlimitedBudget) {
    const minReq = roundMoney(cleanAmount + (state.pack.minStep || 0.5));
    const outpriced = state.players.filter(
      (p) =>
        p.id !== playerId &&
        !state.passedIds.includes(p.id) &&
        !isPlayerDone(p, state.pack) &&
        canPlayerAffordAnyBid(p, state.pack) &&
        (p.balance ?? 0) + 0.0001 < minReq
    );
    if (outpriced.length > 0) {
      const names = outpriced.map((p) => p.name).join(', ');
      state.feed.unshift({
        type: 'pass',
        text: `${names}: en az ${minReq.toFixed(2)} TL gerekli`,
      });
      state.feed = state.feed.slice(0, 6);
    }
  } else if (!roundFinished) {
    advanceHumanFocusAfterAction(state, playerId);
  }

  return { ok: true, antiSniped, roundFinished, amount: cleanAmount, delta };
}

export function applyPass(state, playerId) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || state.phase !== 'bidding') return { ok: false };
  if (state.highestBidderId === player.id) return { ok: false };
  if (state.passedIds.includes(playerId)) return { ok: false };
  if (player.isHuman && typeof player.passesLeft === 'number') {
    if (player.passesLeft <= 0) {
      return { ok: false, reason: 'Pas hakkın bitti' };
    }
    player.passesLeft -= 1;
  }

  state.passedIds.push(playerId);
  state.feed.unshift({
    type: 'pass',
    playerColor: player.color,
    text:
      player.isHuman && typeof player.passesLeft === 'number'
        ? `${player.name} pas geçti (${player.passesLeft}/${MAX_HUMAN_PASSES} hak)`
        : `${player.name} pas geçti`,
  });
  state.feed = state.feed.slice(0, 6);

  const remaining = getEligibleBidders(state);
  const roundFinished = remaining.length === 0;

  if (!roundFinished) {
    advanceHumanFocusAfterAction(state, playerId);
  }

  return { ok: true, roundFinished };
}

function pickFreeRecipient(state, lot) {
  if (!isFreeFillPhase(state)) return null;
  const requiresGK = Boolean(state.pack.requiredSlots?.KL);

  const candidates = state.players.filter((p) => {
    if (p.squad.length >= state.pack.squadSize) return false;
    if (canPlayerAffordAnyBid(p, state.pack)) return false;
    const lock = getReserveLock(p, state.pack);
    if (lock.mustBuyGKNow && lot.pos !== 'KL') return false;
    if (requiresGK && lot.pos === 'KL' && countPosition(p.squad, 'KL') >= 1) return false;
    if (isMaxPositionReached(p, lot.pos, state.pack)) return false;
    return true;
  });
  if (candidates.length === 0) {
    // Yalnızca KL geldi ve herkesin 1 KL'si varsa (son çare maxSlots sınırı dahilinde)
    const fallback = state.players.filter((p) => {
      if (p.squad.length >= state.pack.squadSize) return false;
      if (canPlayerAffordAnyBid(p, state.pack)) return false;
      const lock = getReserveLock(p, state.pack);
      if (lock.mustBuyGKNow && lot.pos !== 'KL') return false;
      if (isMaxPositionReached(p, lot.pos, state.pack)) return false;
      return true;
    });
    if (fallback.length === 0) return null;
    fallback.sort((a, b) => a.squad.length - b.squad.length);
    return fallback[0];
  }

  candidates.sort((a, b) => {
    if (requiresGK && lot.pos === 'KL') {
      const aNeeds = getReserveLock(a, state.pack).needsGK ? 1 : 0;
      const bNeeds = getReserveLock(b, state.pack).needsGK ? 1 : 0;
      if (aNeeds !== bNeeds) return bNeeds - aNeeds;
    }
    // En az oyuncusu olan önce tamamlanır; eşitlikte insan oyuncu önceliklidir.
    const diff = a.squad.length - b.squad.length;
    if (diff !== 0) return diff;
    return (b.isHuman ? 1 : 0) - (a.isHuman ? 1 : 0);
  });

  return candidates[0];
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
      isFree: false,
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

  // Kimse pey vermediyse: yalnızca tüm ücretli teklifler bittiğinde (isFreeFillPhase) bedelsiz tamamla
  const freeWinner = pickFreeRecipient(state, state.currentLot);
  if (freeWinner) {
    const acquired = { ...state.currentLot, paid: 0 };
    freeWinner.squad.push(acquired);
    state.lastSoldInfo = {
      item: acquired,
      winnerId: freeWinner.id,
      winnerName: freeWinner.name,
      winnerColor: freeWinner.color,
      paid: 0,
      isFree: true,
    };
    state.phase = 'sold';
    state.feed.unshift({
      type: 'sold',
      playerColor: freeWinner.color,
      text: `BEDELSİZ! ${freeWinner.name} → ${acquired.name} (0.00 TL)`,
    });
    state.feed = state.feed.slice(0, 6);

    return { outcome: 'sold', info: state.lastSoldInfo };
  }

  // Kimse pey vermediyse ve bedelsiz alıcı da yoksa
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
 * Kadro istatistikleri: Ortalama reyting, Kimya (kulüp/ekip & ülke/taraf uyumu),
 * Pozisyon/Rol Dengesi ve Toplam Güç.
 */
export function computeSquadStats(squad, pack) {
  const matchType = pack?.matchType || 'football';
  const isBattle = matchType === 'battle';
  const isFiveRole = matchType === 'basketball' || matchType === 'esports';
  const roleOrder =
    Array.isArray(pack?.positionOrder) && pack.positionOrder.length > 0
      ? pack.positionOrder
      : isBattle
        ? ['TNK', 'ATK', 'MYS', 'TEK']
        : ['KL', 'DEF', 'ORT', 'FOR'];

  const posCounts = {};
  for (const pos of roleOrder) posCounts[pos] = 0;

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

  // Kimya puanı: aynı kulüp/ekip + aynı ülke/taraf
  let clubLinks = 0;
  let countryLinks = 0;
  Object.values(clubCounts).forEach((count) => {
    if (count >= 2) clubLinks += (count * (count - 1)) / 2;
  });
  Object.values(countryCounts).forEach((count) => {
    if (count >= 2) countryLinks += (count * (count - 1)) / 2;
  });

  const rawChem = isBattle || isFiveRole
    ? 28 + clubLinks * 13 + countryLinks * 5
    : 25 + clubLinks * 11 + countryLinks * 5;
  const chemistry = squad.length === 0 ? 0 : Math.min(100, Math.round(rawChem));

  // Pozisyon / Rol dengesi (100 üzerinden)
  let balanceScore = 0;
  if (squad.length > 0) {
    if (isBattle) {
      const roleCounts = roleOrder.map((r) => posCounts[r] || 0);
      const distinctRoles = roleCounts.filter((c) => c > 0).length;
      const maxRole = Math.max(...roleCounts);

      if (distinctRoles >= 4) balanceScore = maxRole <= 2 ? 100 : 92;
      else if (distinctRoles === 3) balanceScore = maxRole <= 2 ? 86 : 78;
      else if (distinctRoles === 2) balanceScore = 62;
      else balanceScore = 38;

      balanceScore = Math.max(20, Math.min(100, balanceScore));
    } else if (isFiveRole) {
      const roleCounts = roleOrder.map((r) => posCounts[r] || 0);
      const distinctRoles = roleCounts.filter((c) => c > 0).length;
      const maxRole = Math.max(...roleCounts);

      if (distinctRoles >= 5) balanceScore = 100;
      else if (distinctRoles === 4) balanceScore = maxRole <= 2 ? 90 : 82;
      else if (distinctRoles === 3) balanceScore = 74;
      else if (distinctRoles === 2) balanceScore = 54;
      else balanceScore = 34;

      balanceScore = Math.max(20, Math.min(100, balanceScore));
    } else {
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
  }

  // Birleşik maç/arena gücü (simülasyon için)
  const overallPower =
    squad.length === 0
      ? 0
      : roundMoney(avgRating + (chemistry - 45) * 0.085 + (balanceScore - 60) * 0.075);

  // En iyi kulüp/ekip & ülke/taraf bağları
  const topClub = Object.entries(clubCounts).sort((a, b) => b[1] - a[1])[0];
  const topCountry = Object.entries(countryCounts).sort((a, b) => b[1] - a[1])[0];

  // Formasyon / rol dağılımı özeti
  let formation;
  if (isBattle) {
    const roleSummary = `${posCounts.TNK || 0}T-${posCounts.ATK || 0}A-${posCounts.MYS || 0}M-${posCounts.TEK || 0}K`;
    formation =
      squad.length >= pack.squadSize
        ? roleSummary
        : `${roleSummary} (${squad.length}/${pack.squadSize})`;
  } else if (isFiveRole) {
    const distinct = roleOrder.filter((r) => (posCounts[r] || 0) > 0).length;
    const roleSummary = `${distinct}/${roleOrder.length} Rol`;
    formation =
      squad.length >= pack.squadSize
        ? roleSummary
        : `${roleSummary} (${squad.length}/${pack.squadSize})`;
  } else {
    const def = posCounts.DEF || 0;
    const ort = posCounts.ORT || 0;
    const fwd = posCounts.FOR || 0;
    formation =
      squad.length >= pack.squadSize
        ? `${def}-${ort}-${fwd}`
        : `${def}-${ort}-${fwd} (${squad.length}/${pack.squadSize})`;
  }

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
