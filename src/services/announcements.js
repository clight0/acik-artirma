import seedAnnouncements from '../../announcements.json';

const REPO_SLUG = 'clight0/acik-artirma';
const FILE_PATH = 'announcements.json';
const CACHE_KEY = 'acik_artirma_announcements_cache_v1';
const SEEN_KEY = 'acik_artirma_seen_msgs_v1';
const ADMIN_TOKEN_KEY = 'acik_artirma_admin_token_v1';
const TIMEOUT_MS = 4500;

export function encodeUtf8Base64(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function decodeUtf8Base64(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function normalizeMessages(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object' && item.id && item.title)
    .map((item) => ({
      id: String(item.id),
      title: String(item.title),
      body: String(item.body || ''),
      category: String(item.category || 'duyuru'),
      pinned: Boolean(item.pinned),
      showPopup: Boolean(item.showPopup),
      author: String(item.author || 'Admin'),
      createdAt: String(item.createdAt || new Date().toISOString()),
    }))
    .sort((a, b) => {
      const pinDiff = Number(b.pinned) - Number(a.pinned);
      if (pinDiff !== 0) return pinDiff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
}

function loadCachedMessages() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return normalizeMessages(parsed?.messages || parsed);
    }
  } catch {
    // yoksay
  }
  return normalizeMessages(seedAnnouncements?.messages || []);
}

function saveCachedMessages(messages) {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ updatedAt: new Date().toISOString(), messages })
    );
  } catch {
    // yoksay
  }
}

export function getAdminToken() {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function clearAdminToken() {
  try {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // yoksay
  }
}

export function getSeenIds() {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list.map(String) : []);
  } catch {
    return new Set();
  }
}

export function markMessagesSeen(messages) {
  const seen = getSeenIds();
  for (const msg of messages || []) {
    if (msg?.id) seen.add(String(msg.id));
  }
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(seen).slice(-100)));
  } catch {
    // yoksay
  }
}

export function getUnreadCount(messages) {
  const seen = getSeenIds();
  return (messages || []).reduce(
    (count, msg) => count + (msg?.id && !seen.has(String(msg.id)) ? 1 : 0),
    0
  );
}

export function getLatestUnseenPopupMessage(messages) {
  const seen = getSeenIds();
  const candidates = (messages || [])
    .filter((msg) => msg?.showPopup === true && msg?.id && !seen.has(String(msg.id)))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return candidates[0] || null;
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      cache: 'no-store',
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAnnouncements() {
  const token = getAdminToken();
  const headers = {
    Accept: 'application/vnd.github+json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  // 1) GitHub Contents API (gecikmesiz / güncel)
  try {
    const res = await fetchWithTimeout(
      `https://api.github.com/repos/${REPO_SLUG}/contents/${FILE_PATH}?ref=main`,
      { headers }
    );
    if (res.ok) {
      const json = await res.json();
      if (json?.content) {
        const decoded = decodeUtf8Base64(json.content);
        const parsed = JSON.parse(decoded);
        const messages = normalizeMessages(parsed?.messages || []);
        saveCachedMessages(messages);
        return messages;
      }
    }
  } catch {
    // raw fallback'e geç
  }

  // 2) raw.githubusercontent.com yedeği (CGNAT / hız limiti dostu)
  try {
    const res = await fetchWithTimeout(
      `https://raw.githubusercontent.com/${REPO_SLUG}/main/${FILE_PATH}?t=${Date.now()}`
    );
    if (res.ok) {
      const parsed = await res.json();
      const messages = normalizeMessages(parsed?.messages || []);
      saveCachedMessages(messages);
      return messages;
    }
  } catch {
    // çevrimdışı önbellek
  }

  return loadCachedMessages();
}

export async function verifyAndSaveAdminToken(rawToken) {
  const token = String(rawToken || '').trim();
  if (!token) {
    return { ok: false, error: 'Lütfen bir erişim anahtarı girin.' };
  }

  try {
    const res = await fetchWithTimeout(`https://api.github.com/repos/${REPO_SLUG}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) {
      return {
        ok: false,
        error: 'Bu anahtar repo yazma yetkisine sahip değil veya geçersiz.',
      };
    }
    const repo = await res.json();
    const canWrite = Boolean(repo?.permissions?.push === true || repo?.permissions?.admin === true);
    if (!canWrite) {
      return {
        ok: false,
        error: 'Bu anahtar repo yazma yetkisine sahip değil veya geçersiz.',
      };
    }
    try {
      localStorage.setItem(ADMIN_TOKEN_KEY, token);
    } catch {
      return { ok: false, error: 'Anahtar cihaza kaydedilemedi.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Bağlantı hatası. İnternetinizi kontrol edip tekrar deneyin.' };
  }
}

async function fetchRepoAnnouncementsForWrite(token) {
  const res = await fetchWithTimeout(
    `https://api.github.com/repos/${REPO_SLUG}/contents/${FILE_PATH}?ref=main`,
    {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
      },
    }
  );
  if (res.status === 404) {
    return { ok: true, sha: undefined, messages: [] };
  }
  if (!res.ok) {
    return { ok: false, error: `Dosya okunamadı (HTTP ${res.status}).` };
  }
  const json = await res.json();
  let messages = [];
  if (json?.content) {
    try {
      const parsed = JSON.parse(decodeUtf8Base64(json.content));
      messages = Array.isArray(parsed?.messages) ? parsed.messages : [];
    } catch {
      messages = [];
    }
  }
  return { ok: true, sha: json.sha, messages };
}

export async function publishAdminMessage({
  title,
  body,
  category = 'duyuru',
  pinned = false,
  showPopup = false,
}) {
  const token = getAdminToken();
  if (!token) {
    return { ok: false, error: 'Önce yönetici girişi yapın.' };
  }

  const cleanTitle = String(title || '').trim();
  const cleanBody = String(body || '').trim();
  if (!cleanTitle || !cleanBody) {
    return { ok: false, error: 'Başlık ve mesaj metni boş olamaz.' };
  }

  try {
    const current = await fetchRepoAnnouncementsForWrite(token);
    if (!current.ok) return current;

    const newMsg = {
      id: `msg-${Date.now()}`,
      title: cleanTitle,
      body: cleanBody,
      category: String(category || 'duyuru'),
      pinned: Boolean(pinned),
      showPopup: Boolean(showPopup),
      author: 'Admin',
      createdAt: new Date().toISOString(),
    };

    const nextMessages = [newMsg, ...current.messages];
    const payload = {
      updatedAt: new Date().toISOString(),
      messages: nextMessages,
    };
    const jsonText = `${JSON.stringify(payload, null, 2)}\n`;

    const putBody = {
      message: `chore(duyuru): ${cleanTitle.slice(0, 50)}`,
      content: encodeUtf8Base64(jsonText),
      branch: 'main',
    };
    if (current.sha) putBody.sha = current.sha;

    const putRes = await fetchWithTimeout(
      `https://api.github.com/repos/${REPO_SLUG}/contents/${FILE_PATH}`,
      {
        method: 'PUT',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(putBody),
      }
    );

    if (!putRes.ok) {
      return {
        ok: false,
        error: `Mesaj gönderilemedi (HTTP ${putRes.status}). Token yetkilerini kontrol edin.`,
      };
    }

    const normalized = normalizeMessages(nextMessages);
    saveCachedMessages(normalized);
    markMessagesSeen(normalized);
    return { ok: true, messages: normalized };
  } catch {
    return { ok: false, error: 'Bağlantı hatası nedeniyle mesaj gönderilemedi.' };
  }
}

export async function deleteAdminMessage(messageId) {
  const token = getAdminToken();
  if (!token) {
    return { ok: false, error: 'Önce yönetici girişi yapın.' };
  }

  try {
    const current = await fetchRepoAnnouncementsForWrite(token);
    if (!current.ok) return current;

    const nextMessages = current.messages.filter((m) => String(m?.id) !== String(messageId));
    const payload = {
      updatedAt: new Date().toISOString(),
      messages: nextMessages,
    };
    const jsonText = `${JSON.stringify(payload, null, 2)}\n`;

    const putBody = {
      message: `chore(duyuru): mesaj silindi (${String(messageId).slice(0, 24)})`,
      content: encodeUtf8Base64(jsonText),
      branch: 'main',
    };
    if (current.sha) putBody.sha = current.sha;

    const putRes = await fetchWithTimeout(
      `https://api.github.com/repos/${REPO_SLUG}/contents/${FILE_PATH}`,
      {
        method: 'PUT',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(putBody),
      }
    );

    if (!putRes.ok) {
      return { ok: false, error: `Mesaj silinemedi (HTTP ${putRes.status}).` };
    }

    const normalized = normalizeMessages(nextMessages);
    saveCachedMessages(normalized);
    return { ok: true, messages: normalized };
  } catch {
    return { ok: false, error: 'Bağlantı hatası nedeniyle mesaj silinemedi.' };
  }
}
