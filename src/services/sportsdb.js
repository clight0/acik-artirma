/**
 * Opsiyonel Ücretsiz API Servisi — TheSportsDB (v1 / test key: "123")
 * API anahtarı veya kayıt gerektirmez. Başarısız olursa ya da hız limitine takılırsa
 * sessizce yerel vektör forma/avatar görünümüne düşer.
 */

const CACHE_KEY = 'acik_artirma_sportsdb_cache_v1';
const BASE_URL = 'https://www.thesportsdb.com/api/v1/json/123';
const REQUEST_TIMEOUT_MS = 4000;

let memoryCache = null;
let rateLimitedUntil = 0;
const inflight = new Map();

function loadCache() {
  if (memoryCache) return memoryCache;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    memoryCache = raw ? JSON.parse(raw) : {};
  } catch {
    memoryCache = {};
  }
  return memoryCache;
}

function saveCache() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(memoryCache || {}));
  } catch {
    // localStorage dolu/kapalı ise sadece bellek içi önbellek kullanılır
  }
}

export async function fetchPlayerPortrait(item) {
  if (!item?.apiQuery) return null;

  const cache = loadCache();
  const key = item.apiQuery.toLowerCase().trim();

  if (Object.prototype.hasOwnProperty.call(cache, key)) {
    return cache[key];
  }

  if (Date.now() < rateLimitedUntil) {
    return null;
  }

  if (inflight.has(key)) {
    return inflight.get(key);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const promise = fetch(
    `${BASE_URL}/searchplayers.php?p=${encodeURIComponent(item.apiQuery)}`,
    { signal: controller.signal }
  )
    .then(async (res) => {
      if (res.status === 429) {
        rateLimitedUntil = Date.now() + 60_000;
        return null;
      }
      if (!res.ok) return null;
      const data = await res.json();
      const list = Array.isArray(data?.player) ? data.player : [];
      const match =
        list.find((p) => p.strSport === 'Soccer' && (p.strCutout || p.strThumb)) ||
        list.find((p) => p.strSport === 'Soccer') ||
        null;

      if (!match) {
        cache[key] = null;
        saveCache();
        return null;
      }

      const result = {
        cutout: match.strCutout || null,
        thumb: match.strThumb || null,
        born: match.dateBorn || null,
        positionEn: match.strPosition || null,
        source: 'TheSportsDB',
      };

      cache[key] = result;
      saveCache();
      return result;
    })
    .catch(() => null)
    .finally(() => {
      clearTimeout(timer);
      inflight.delete(key);
    });

  inflight.set(key, promise);
  return promise;
}
