const STORAGE_KEY = 'acik_artirma_minigames_v1';

let memoryFallbackStore = {};

function createDefaultGameStats() {
  return {
    played: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    currentStreak: 0,
    bestStreak: 0,
    bestScore: 0,
    lastPlayedAt: 0,
  };
}

function toNonNegativeInt(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.floor(num);
}

function toSafeScore(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100) / 100;
}

function toTimestamp(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.floor(value);
  }
  if (typeof value === 'string' && value.trim()) {
    const asNum = Number(value);
    if (Number.isFinite(asNum) && asNum > 0) return Math.floor(asNum);
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

function normalizeGameStats(raw) {
  if (!raw || typeof raw !== 'object') {
    return createDefaultGameStats();
  }
  const wins = toNonNegativeInt(raw.wins);
  const losses = toNonNegativeInt(raw.losses);
  const draws = toNonNegativeInt(raw.draws);
  const played = Math.max(toNonNegativeInt(raw.played), wins + losses + draws);
  const currentStreak = toNonNegativeInt(raw.currentStreak);
  const bestStreak = Math.max(toNonNegativeInt(raw.bestStreak), currentStreak);
  const bestScore = toSafeScore(raw.bestScore);
  const lastPlayedAt = toTimestamp(raw.lastPlayedAt);

  const entry = {
    played,
    wins,
    losses,
    draws,
    currentStreak,
    bestStreak,
    bestScore,
    lastPlayedAt,
  };

  if (typeof raw.lastLabel === 'string' && raw.lastLabel.trim()) {
    entry.lastLabel = raw.lastLabel.trim();
  }

  return entry;
}

function readRawMap() {
  try {
    if (typeof localStorage === 'undefined') {
      return { ...memoryFallbackStore };
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return parsed;
  } catch {
    return { ...memoryFallbackStore };
  }
}

function writeRawMap(map) {
  const safeMap = map && typeof map === 'object' ? map : {};
  memoryFallbackStore = { ...safeMap };
  try {
    if (typeof localStorage !== 'undefined') {
      if (Object.keys(safeMap).length === 0) {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(safeMap));
      }
    }
  } catch {
    // Depolama kotası veya gizli sekme kısıtında bellek yedeği ile devam et
  }
}

function normalizeOutcome(outcome) {
  const key = String(outcome ?? '')
    .trim()
    .toLowerCase();
  if (key === 'win' || key === 'won' || key === 'victory') return 'win';
  if (key === 'loss' || key === 'lose' || key === 'lost' || key === 'defeat') return 'loss';
  if (key === 'draw' || key === 'tie' || key === 'push') return 'draw';
  return null;
}

export function loadAllMiniGameStats() {
  const rawMap = readRawMap();
  const normalized = {};
  for (const [gameId, entry] of Object.entries(rawMap)) {
    if (!gameId || typeof entry !== 'object' || entry === null) continue;
    normalized[gameId] = normalizeGameStats(entry);
  }
  return normalized;
}

export function getMiniGameStats(gameId) {
  if (!gameId || typeof gameId !== 'string') {
    return createDefaultGameStats();
  }
  const all = loadAllMiniGameStats();
  return all[gameId] ? { ...all[gameId] } : createDefaultGameStats();
}

export function recordMiniGameResult(gameId, { outcome, score, label } = {}) {
  if (!gameId || typeof gameId !== 'string') {
    return createDefaultGameStats();
  }

  const all = loadAllMiniGameStats();
  const prev = all[gameId] || createDefaultGameStats();
  const normalizedOutcome = normalizeOutcome(outcome);

  let wins = prev.wins;
  let losses = prev.losses;
  let draws = prev.draws;
  let currentStreak = prev.currentStreak;

  if (normalizedOutcome === 'win') {
    wins += 1;
    currentStreak += 1;
  } else if (normalizedOutcome === 'loss') {
    losses += 1;
    currentStreak = 0;
  } else if (normalizedOutcome === 'draw') {
    draws += 1;
    currentStreak = 0;
  }

  const played = prev.played + 1;
  const bestStreak = Math.max(prev.bestStreak, currentStreak);

  const numericScore = Number(score);
  const bestScore =
    Number.isFinite(numericScore) && numericScore >= 0
      ? Math.max(prev.bestScore, toSafeScore(numericScore))
      : prev.bestScore;

  const updated = {
    played,
    wins,
    losses,
    draws,
    currentStreak,
    bestStreak,
    bestScore,
    lastPlayedAt: Date.now(),
  };

  const trimmedLabel = typeof label === 'string' ? label.trim() : '';
  if (trimmedLabel) {
    updated.lastLabel = trimmedLabel;
  } else if (prev.lastLabel) {
    updated.lastLabel = prev.lastLabel;
  }

  all[gameId] = updated;
  writeRawMap(all);

  return { ...updated };
}

export function getTotalMiniGameSummary() {
  const all = loadAllMiniGameStats();
  let totalPlayed = 0;
  let totalWins = 0;
  let bestStreak = 0;
  let favoriteGameId = null;
  let favoritePlayed = 0;
  let favoriteWins = -1;
  let favoriteLastPlayed = -1;

  for (const [gameId, entry] of Object.entries(all)) {
    totalPlayed += entry.played;
    totalWins += entry.wins;
    if (entry.bestStreak > bestStreak) {
      bestStreak = entry.bestStreak;
    }

    if (entry.played > 0) {
      const isMorePlayed = entry.played > favoritePlayed;
      const isTieMoreWins = entry.played === favoritePlayed && entry.wins > favoriteWins;
      const isTieMoreRecent =
        entry.played === favoritePlayed &&
        entry.wins === favoriteWins &&
        entry.lastPlayedAt > favoriteLastPlayed;

      if (isMorePlayed || isTieMoreWins || isTieMoreRecent) {
        favoriteGameId = gameId;
        favoritePlayed = entry.played;
        favoriteWins = entry.wins;
        favoriteLastPlayed = entry.lastPlayedAt;
      }
    }
  }

  return {
    totalPlayed,
    totalWins,
    bestStreak,
    favoriteGameId,
  };
}

export function resetMiniGameStats(gameId = null) {
  if (typeof gameId === 'string' && gameId.trim()) {
    const all = loadAllMiniGameStats();
    delete all[gameId.trim()];
    writeRawMap(all);
    return all;
  }
  writeRawMap({});
  return {};
}
