/**
 * Hibrit Ücretsiz Oyuncu Portresi Servisi (API anahtarı / kayıt gerektirmez)
 *
 * 1) TheSportsDB (v1 / test key: "123")
 *    - Öncelik: Şeffaf arka planlı PNG cutout (kart tasarımına en uygun).
 *    - Katı isim & aktiflik doğrulaması uygular; ücretsiz anahtarın döndürdüğü
 *      yanlış adaşları ("Rodri" -> "Gabino Rodríguez", "Fred" -> "Freddie Woodman",
 *      "Pedri" -> "Pedrinho", "Gavi" -> "Gavin Gunning") otomatik reddeder.
 *
 * 2) Wikipedia REST v1 + TR/EN Yedeği (CORS: *, ücretsiz ve yüksek kapsam)
 *    - TheSportsDB 429 hız limitine takıldığında, eşleşme reddedildiğinde
 *      veya görsel bulunamadığında devreye girer.
 *
 * Tüm sonuçlar localStorage üzerinde önbelleklenir; çevrimdışı veya iki servis
 * de başarısız olduğunda sessizce kulüp renkli vektör forma görünümüne düşer.
 */

const CACHE_KEY = 'acik_artirma_player_media_v3';
const SPORTSDB_BASE_URL = 'https://www.thesportsdb.com/api/v1/json/123';
const SUPERHERO_CDN_BASE = 'https://cdn.jsdelivr.net/gh/akabab/superhero-api@0.3.0/api/images/md';
const SUPERHERO_MIRROR_BASE = 'https://akabab.github.io/superhero-api/api/images/md';
const REQUEST_TIMEOUT_MS = 4000;
const RATE_LIMIT_COOLDOWN_MS = 60_000;

const FOOTBALL_DESC_RE =
  /football|soccer|goalkeeper|midfielder|forward|defender|striker|winger|futbol|kaleci|forvet|defans|orta saha/i;
const MARVEL_DESC_RE =
  /marvel|superhero|supervillain|comic|avenger|x-men|mutant|character|fictional|asgard|spider|fantastic four/i;

let memoryCache = null;
let sportsdbLimitedUntil = 0;
let wikiEnLimitedUntil = 0;
let wikiTrLimitedUntil = 0;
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
    // localStorage dolu/kapalı ise yalnızca bellek içi önbellek kullanılır
  }
}

export function normalizePlayerName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/ş/g, 's')
    .replace(/Ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/Ğ/g, 'g')
    .replace(/ö/g, 'o')
    .replace(/Ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/Ü/g, 'u')
    .replace(/ç/g, 'c')
    .replace(/Ç/g, 'c')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isMatchingSportsDbPlayer(candidate, item) {
  if (!candidate || candidate.strSport !== 'Soccer') return false;
  if (!candidate.strCutout && !candidate.strThumb) return false;
  const team = String(candidate.strTeam || '').toLowerCase();
  if (team.includes('retired')) return false;

  const candName = normalizePlayerName(candidate.strPlayer);
  if (!candName) return false;

  const accepted = [
    normalizePlayerName(item.name),
    normalizePlayerName(item.apiQuery),
  ].filter(Boolean);

  return accepted.includes(candName);
}

async function fetchJsonWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFromSportsDb(item) {
  if (!item?.apiQuery || Date.now() < sportsdbLimitedUntil) {
    return { data: null, transientError: false };
  }

  try {
    const res = await fetchJsonWithTimeout(
      `${SPORTSDB_BASE_URL}/searchplayers.php?p=${encodeURIComponent(item.apiQuery)}`
    );
    if (res.status === 429) {
      sportsdbLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
      return { data: null, transientError: true };
    }
    if (!res.ok) return { data: null, transientError: res.status >= 500 };

    const json = await res.json();
    const list = Array.isArray(json?.player) ? json.player : [];
    const match = list.find((p) => isMatchingSportsDbPlayer(p, item)) || null;
    if (!match) return { data: null, transientError: false };

    return {
      data: {
        cutout: match.strCutout || null,
        thumb: match.strThumb || null,
        born: match.dateBorn || null,
        positionEn: match.strPosition || null,
        source: 'TheSportsDB',
      },
      transientError: false,
    };
  } catch {
    return { data: null, transientError: true };
  }
}

function isValidFootballSummary(summary) {
  if (!summary || summary.type !== 'standard') return false;
  if (!summary.thumbnail?.source) return false;
  const desc = String(summary.description || '');
  const extract = String(summary.extract || '').slice(0, 180);
  if (!desc && !extract) return true;
  return FOOTBALL_DESC_RE.test(`${desc} ${extract}`);
}

async function fetchWikiSummary(lang, title) {
  if (!title) return { data: null, transientError: false };
  const isTr = lang === 'tr';
  if (Date.now() < (isTr ? wikiTrLimitedUntil : wikiEnLimitedUntil)) {
    return { data: null, transientError: true };
  }

  try {
    const slug = title.trim().replace(/\s+/g, '_');
    const res = await fetchJsonWithTimeout(
      `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(slug)}`
    );
    if (res.status === 429) {
      if (isTr) wikiTrLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
      else wikiEnLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
      return { data: null, transientError: true };
    }
    if (res.status === 404) return { data: null, transientError: false };
    if (!res.ok) return { data: null, transientError: res.status >= 500 };

    const json = await res.json();
    if (!isValidFootballSummary(json)) return { data: null, transientError: false };

    return {
      data: {
        cutout: null,
        thumb: json.thumbnail.source,
        born: null,
        positionEn: null,
        source: isTr ? 'Wikipedia TR' : 'Wikipedia',
      },
      transientError: false,
    };
  } catch {
    return { data: null, transientError: true };
  }
}

async function fetchWikiSearch(lang, query) {
  const isTr = lang === 'tr';
  if (Date.now() < (isTr ? wikiTrLimitedUntil : wikiEnLimitedUntil)) {
    return { data: null, transientError: true };
  }

  const suffix = isTr ? 'futbolcu' : 'footballer';
  try {
    const url =
      `https://${lang}.wikipedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(`${query} ${suffix}`)}` +
      `&gsrlimit=2&prop=pageimages|description&piprop=thumbnail&pithumbsize=500` +
      `&format=json&origin=*`;
    const res = await fetchJsonWithTimeout(url);
    if (res.status === 429) {
      if (isTr) wikiTrLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
      else wikiEnLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
      return { data: null, transientError: true };
    }
    if (!res.ok) return { data: null, transientError: res.status >= 500 };

    const json = await res.json();
    const pages = Object.values(json?.query?.pages || {}).sort((a, b) => (a.index || 99) - (b.index || 99));
    const match = pages.find((page) => {
      if (!page?.thumbnail?.source) return false;
      const desc = String(page.description || '');
      return !desc || FOOTBALL_DESC_RE.test(desc);
    });
    if (!match) return { data: null, transientError: false };

    return {
      data: {
        cutout: null,
        thumb: match.thumbnail.source,
        born: null,
        positionEn: null,
        source: isTr ? 'Wikipedia TR' : 'Wikipedia',
      },
      transientError: false,
    };
  } catch {
    return { data: null, transientError: true };
  }
}

function buildSuperheroPortrait(item) {
  if (!item?.heroSlug) return null;
  const slug = encodeURIComponent(item.heroSlug);
  return {
    cutout: null,
    thumb: `${SUPERHERO_CDN_BASE}/${slug}.jpg`,
    fallbackThumb: `${SUPERHERO_MIRROR_BASE}/${slug}.jpg`,
    born: null,
    positionEn: null,
    source: 'Superhero API',
  };
}

function getMcuBackupUrl(item) {
  if (item?.fallbackImage) return item.fallbackImage;
  if (item?.heroSlug) return `${SUPERHERO_CDN_BASE}/${encodeURIComponent(item.heroSlug)}.jpg`;
  return null;
}

async function fetchWikiFileThumb(fileTitle) {
  if (!fileTitle || Date.now() < wikiEnLimitedUntil) return null;
  try {
    const url =
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(fileTitle)}` +
      `&prop=imageinfo&iiprop=url&iiurlwidth=600&format=json&origin=*`;
    const res = await fetchJsonWithTimeout(url);
    if (res.status === 429) {
      wikiEnLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
      return null;
    }
    if (!res.ok) return null;
    const json = await res.json();
    const pages = Object.values(json?.query?.pages || {});
    const info = pages[0]?.imageinfo?.[0];
    const thumb = info?.thumburl || info?.url || null;
    return thumb;
  } catch {
    return null;
  }
}

async function fetchMcuWikiSummary(title) {
  if (!title || Date.now() < wikiEnLimitedUntil) return null;
  try {
    const slug = title.trim().replace(/\s+/g, '_');
    const res = await fetchJsonWithTimeout(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(slug)}`
    );
    if (res.status === 429) {
      wikiEnLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
      return null;
    }
    if (!res.ok) return null;
    const json = await res.json();
    if (!json || json.type !== 'standard') return null;
    return json.thumbnail?.source || json.originalimage?.source || null;
  } catch {
    return null;
  }
}

function isValidMarvelSummary(summary) {
  if (!summary || summary.type !== 'standard') return false;
  if (!summary.thumbnail?.source) return false;
  const desc = String(summary.description || '');
  const extract = String(summary.extract || '').slice(0, 220);
  if (!desc && !extract) return true;
  return MARVEL_DESC_RE.test(`${desc} ${extract}`);
}

export async function fetchMarvelWikiFallback(item) {
  const mcuTitle = item?.mcuWikiTitle;
  if (mcuTitle) {
    const mcuThumb = await fetchMcuWikiSummary(mcuTitle);
    if (mcuThumb) {
      return {
        cutout: null,
        thumb: mcuThumb,
        fallbackThumb: getMcuBackupUrl(item),
        born: null,
        positionEn: null,
        source: 'Wikipedia MCU',
      };
    }
  }
  const title = item?.wikiTitle || item?.apiQuery || item?.name;
  if (!title || Date.now() < wikiEnLimitedUntil) {
    const backup = getMcuBackupUrl(item);
    return backup
      ? { cutout: null, thumb: backup, fallbackThumb: null, born: null, positionEn: null, source: 'TMDB' }
      : null;
  }
  try {
    const slug = title.trim().replace(/\s+/g, '_');
    const res = await fetchJsonWithTimeout(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(slug)}`
    );
    if (res.status === 429) {
      wikiEnLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
      return null;
    }
    if (!res.ok) return null;
    const json = await res.json();
    if (!isValidMarvelSummary(json)) return null;
    return {
      cutout: null,
      thumb: json.thumbnail.source,
      fallbackThumb: getMcuBackupUrl(item),
      born: null,
      positionEn: null,
      source: 'Wikipedia',
    };
  } catch {
    return null;
  }
}

async function fetchMcuPortrait(item) {
  const cache = loadCache();
  const key = `mcu:${normalizePlayerName(item.id || item.name)}`;

  if (Object.prototype.hasOwnProperty.call(cache, key) && cache[key]) {
    return cache[key];
  }
  if (inflight.has(key)) {
    return inflight.get(key);
  }

  const promise = (async () => {
    const backup = getMcuBackupUrl(item);

    // 1) Öncelik: Doğrulanmış MCU sinema kostümlü Wikipedia dosyası (600px, CORS: *)
    if (item.wikiFile) {
      const fileUrl = await fetchWikiFileThumb(item.wikiFile);
      if (fileUrl) {
        const result = {
          cutout: null,
          thumb: fileUrl,
          fallbackThumb: backup,
          born: null,
          positionEn: null,
          source: 'MCU Sinema',
        };
        cache[key] = result;
        saveCache();
        return result;
      }
    }

    // 2) İkincil: Wikipedia EN MCU karakter sayfası özeti (film karesi)
    if (item.mcuWikiTitle) {
      const summaryUrl = await fetchMcuWikiSummary(item.mcuWikiTitle);
      if (summaryUrl) {
        const result = {
          cutout: null,
          thumb: summaryUrl,
          fallbackThumb: backup,
          born: null,
          positionEn: null,
          source: 'MCU Wiki',
        };
        cache[key] = result;
        saveCache();
        return result;
      }
    }

    // 3) Üçüncül: Doğrulanmış TMDB canlı aksiyon oyuncu portresi
    if (item.fallbackImage) {
      const result = {
        cutout: null,
        thumb: item.fallbackImage,
        fallbackThumb: item.heroSlug
          ? `${SUPERHERO_CDN_BASE}/${encodeURIComponent(item.heroSlug)}.jpg`
          : null,
        born: null,
        positionEn: null,
        source: 'TMDB MCU',
      };
      cache[key] = result;
      saveCache();
      return result;
    }

    // 4) Son çare: Superhero API
    return buildSuperheroPortrait(item);
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, promise);
  return promise;
}

export async function fetchPlayerPortrait(item) {
  if (item?.localPhoto) {
    return {
      cutout: null,
      thumb: item.localPhoto,
      fallbackThumb: item.localPhoto,
      source: 'Özel Fotoğraf',
    };
  }
  if (item?.mediaType === 'mcu' || item?.wikiFile || item?.mcuWikiTitle) {
    return fetchMcuPortrait(item);
  }
  if (item?.heroSlug) {
    return buildSuperheroPortrait(item);
  }
  if (!item?.name && !item?.apiQuery) return null;

  const cache = loadCache();
  const key = normalizePlayerName(item.apiQuery || item.name);

  if (Object.prototype.hasOwnProperty.call(cache, key) && cache[key]) {
    return cache[key];
  }

  if (inflight.has(key)) {
    return inflight.get(key);
  }

  const promise = (async () => {
    // 1) Önce TheSportsDB (şeffaf PNG cutout için), katı isim doğrulamasıyla
    const sdb = await fetchFromSportsDb(item);
    if (sdb.data) {
      cache[key] = sdb.data;
      saveCache();
      return sdb.data;
    }

    // 2) Wikipedia EN doğrudan özet (yüksek hız, CORS: *, tam eşleşme)
    const primaryWikiTitle = item.wikiTitle || item.name || item.apiQuery;
    const wikiEn = await fetchWikiSummary('en', primaryWikiTitle);
    if (wikiEn.data) {
      cache[key] = wikiEn.data;
      saveCache();
      return wikiEn.data;
    }

    // 3) Wikipedia TR yedeği (özellikle Süper Lig / Türk oyuncular için)
    const wikiTr = await fetchWikiSummary('tr', item.name || item.apiQuery);
    if (wikiTr.data) {
      cache[key] = wikiTr.data;
      saveCache();
      return wikiTr.data;
    }

    // 4) Son çare: Wikipedia EN arama + pageimages
    const wikiSearch = await fetchWikiSearch('en', item.name || item.apiQuery);
    if (wikiSearch.data) {
      cache[key] = wikiSearch.data;
      saveCache();
      return wikiSearch.data;
    }

    return null;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, promise);
  return promise;
}

export function getCachedPlayerPortrait(item) {
  if (item?.localPhoto) {
    return {
      cutout: null,
      thumb: item.localPhoto,
      fallbackThumb: item.localPhoto,
      source: 'Özel Fotoğraf',
    };
  }
  if (item?.mediaType === 'mcu' || item?.wikiFile || item?.mcuWikiTitle) {
    const cache = loadCache();
    const key = `mcu:${normalizePlayerName(item.id || item.name)}`;
    if (Object.prototype.hasOwnProperty.call(cache, key) && cache[key]) {
      return cache[key];
    }
    return null;
  }
  if (item?.heroSlug) {
    return buildSuperheroPortrait(item);
  }
  if (!item?.name && !item?.apiQuery) return null;
  const cache = loadCache();
  const key = normalizePlayerName(item.apiQuery || item.name);
  if (Object.prototype.hasOwnProperty.call(cache, key) && cache[key]) {
    return cache[key];
  }
  return null;
}

export function fetchPortraitsBatch(items, onPortrait, concurrency = 3) {
  let cancelled = false;
  const seenKeys = new Set();
  const queue = [];

  for (const item of items || []) {
    if (!item?.name && !item?.apiQuery && !item?.localPhoto) continue;
    const key = normalizePlayerName(item.apiQuery || item.name);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);

    const cached = getCachedPlayerPortrait(item);
    if (cached) {
      queueMicrotask(() => {
        if (!cancelled && typeof onPortrait === 'function') {
          onPortrait(item, cached);
        }
      });
    } else {
      queue.push(item);
    }
  }

  const workerCount = Math.min(Math.max(1, concurrency), queue.length);
  for (let i = 0; i < workerCount; i += 1) {
    (async () => {
      while (!cancelled && queue.length > 0) {
        const nextItem = queue.shift();
        if (!nextItem) break;
        try {
          const portrait = await fetchPlayerPortrait(nextItem);
          if (!cancelled && portrait && typeof onPortrait === 'function') {
            onPortrait(nextItem, portrait);
          }
        } catch {
          // sessizce atla
        }
      }
    })();
  }

  return {
    cancel() {
      cancelled = true;
    },
  };
}

