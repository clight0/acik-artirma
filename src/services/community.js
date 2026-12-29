/**
 * Topluluk Servisi: Genel Sohbet (Chat) & İstek Kutusu
 * Zero-auth gerçek zamanlı kanal (ntfy.sh CORS + SSE) + localStorage kalıcı önbellek.
 * Admin girişi olan cihazlarda istekler isteğe bağlı olarak GitHub requests.json dosyasına
 * kalıcı olarak yedeklenebilir.
 */

import { decodeUtf8Base64, encodeUtf8Base64, getAdminToken } from './announcements.js';

const REPO_SLUG = 'clight0/acik-artirma';
const REQUESTS_FILE = 'requests.json';

const NTFY_BASE = 'https://ntfy.sh';
const CHAT_TOPIC = 'acikartirma-chat-clight0-v1';
const REQUEST_TOPIC = 'acikartirma-istek-clight0-v1';

const NICK_KEY = 'acik_artirma_nickname_v1';
const CLIENT_ID_KEY = 'acik_artirma_client_id_v1';
const CHAT_CACHE_KEY = 'acik_artirma_chat_cache_v1';
const REQUEST_CACHE_KEY = 'acik_artirma_requests_cache_v1';
const REQUEST_STATUS_KEY = 'acik_artirma_requests_status_v1';

const MAX_CHAT_CACHE = 120;
const MAX_REQUEST_CACHE = 100;
const TIMEOUT_MS = 4500;

export function getClientId() {
  try {
    let id = localStorage.getItem(CLIENT_ID_KEY);
    if (!id) {
      id = `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    return 'u-local';
  }
}

export function getNickname() {
  try {
    return (localStorage.getItem(NICK_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setNickname(raw) {
  const clean = String(raw || '').trim().slice(0, 24);
  try {
    localStorage.setItem(NICK_KEY, clean);
  } catch {
    // ignore
  }
  return clean;
}

function readJsonCache(key, fallback = []) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : fallback;
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonCache(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore
  }
}

function readRequestStatuses() {
  try {
    const raw = localStorage.getItem(REQUEST_STATUS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function setLocalRequestStatus(id, status) {
  const map = readRequestStatuses();
  if (status) map[id] = status;
  else delete map[id];
  try {
    localStorage.setItem(REQUEST_STATUS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
  return map;
}

export function getLocalRequestStatuses() {
  return readRequestStatuses();
}

function parseNtfyLines(text) {
  const items = [];
  for (const line of String(text || '').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const evt = JSON.parse(trimmed);
      if (evt?.event !== 'message' || !evt.message) continue;
      const payload = JSON.parse(evt.message);
      if (payload && payload.id) {
        items.push({ ...payload, _ts: payload.createdAt || new Date((evt.time || 0) * 1000).toISOString() });
      }
    } catch {
      // malformed line ignored
    }
  }
  return items;
}

function mergeById(existing, incoming, sortAsc = true, limit = 120) {
  const map = new Map();
  for (const item of [...existing, ...incoming]) {
    if (item && item.id) {
      map.set(String(item.id), item);
    }
  }
  const merged = Array.from(map.values()).sort((a, b) => {
    const ta = new Date(a.createdAt || a._ts || 0).getTime();
    const tb = new Date(b.createdAt || b._ts || 0).getTime();
    return sortAsc ? ta - tb : tb - ta;
  });
  return sortAsc ? merged.slice(-limit) : merged.slice(0, limit);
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

/* ==================== GENEL SOHBET (CHAT) ==================== */

export function loadCachedChatMessages() {
  return readJsonCache(CHAT_CACHE_KEY, []);
}

export async function fetchChatHistory() {
  const cached = loadCachedChatMessages();
  try {
    const res = await fetchWithTimeout(`${NTFY_BASE}/${CHAT_TOPIC}/json?poll=1&since=all`);
    if (!res.ok) return { messages: cached, online: false };
    const text = await res.text();
    const incoming = parseNtfyLines(text).filter((m) => m.text);
    const merged = mergeById(cached, incoming, true, MAX_CHAT_CACHE);
    writeJsonCache(CHAT_CACHE_KEY, merged);
    return { messages: merged, online: true };
  } catch {
    return { messages: cached, online: false };
  }
}

export async function sendChatMessage({ text, nickname }) {
  const cleanText = String(text || '').trim().slice(0, 400);
  if (!cleanText) {
    return { ok: false, error: 'Boş mesaj gönderilemez.' };
  }
  const cleanNick = setNickname(nickname) || 'Oyuncu';
  const msg = {
    id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    clientId: getClientId(),
    author: cleanNick,
    text: cleanText,
    createdAt: new Date().toISOString(),
  };

  // Önce yerel önbelleğe ekle ki kullanıcı mesajını anında görsün
  const cached = mergeById(loadCachedChatMessages(), [msg], true, MAX_CHAT_CACHE);
  writeJsonCache(CHAT_CACHE_KEY, cached);

  try {
    const res = await fetchWithTimeout(`${NTFY_BASE}/${CHAT_TOPIC}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(msg),
    });
    if (!res.ok) {
      return { ok: true, message: msg, messages: cached, online: false };
    }
    return { ok: true, message: msg, messages: cached, online: true };
  } catch {
    return { ok: true, message: msg, messages: cached, online: false };
  }
}

export function subscribeChatStream(onMessage, onStatus) {
  if (typeof EventSource === 'undefined') {
    onStatus?.(false);
    return () => {};
  }
  let es = null;
  try {
    es = new EventSource(`${NTFY_BASE}/${CHAT_TOPIC}/sse`);
    es.onopen = () => onStatus?.(true);
    es.onerror = () => onStatus?.(false);
    es.onmessage = (ev) => {
      try {
        const evt = JSON.parse(ev.data);
        if (evt?.event !== 'message' || !evt.message) return;
        const payload = JSON.parse(evt.message);
        if (!payload?.id || !payload?.text) return;
        const merged = mergeById(loadCachedChatMessages(), [payload], true, MAX_CHAT_CACHE);
        writeJsonCache(CHAT_CACHE_KEY, merged);
        onMessage?.(payload, merged);
      } catch {
        // ignore
      }
    };
  } catch {
    onStatus?.(false);
  }
  return () => {
    try {
      es?.close();
    } catch {
      // ignore
    }
  };
}

/* ==================== İSTEK KUTUSU (REQUEST BOX) ==================== */

export function loadCachedRequests() {
  return readJsonCache(REQUEST_CACHE_KEY, []);
}

async function fetchArchivedRequestsFromGitHub() {
  try {
    const res = await fetchWithTimeout(
      `https://raw.githubusercontent.com/${REPO_SLUG}/main/${REQUESTS_FILE}?t=${Date.now()}`
    );
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.requests) ? json.requests : [];
  } catch {
    return [];
  }
}

export async function fetchAllRequests() {
  const cached = loadCachedRequests();
  let incoming = [];
  let online = false;

  const [ntfyRes, ghList] = await Promise.allSettled([
    fetchWithTimeout(`${NTFY_BASE}/${REQUEST_TOPIC}/json?poll=1&since=all`),
    fetchArchivedRequestsFromGitHub(),
  ]);

  if (ntfyRes.status === 'fulfilled' && ntfyRes.value.ok) {
    online = true;
    const text = await ntfyRes.value.text();
    incoming.push(...parseNtfyLines(text).filter((r) => r.title || r.body));
  }
  if (ghList.status === 'fulfilled' && Array.isArray(ghList.value)) {
    incoming.push(...ghList.value);
  }

  const merged = mergeById(cached, incoming, false, MAX_REQUEST_CACHE);
  writeJsonCache(REQUEST_CACHE_KEY, merged);
  return { requests: merged, online };
}

export async function submitPlayerRequest({ category = 'karakter', title, body, nickname }) {
  const cleanTitle = String(title || '').trim().slice(0, 80);
  const cleanBody = String(body || '').trim().slice(0, 500);
  if (!cleanTitle) {
    return { ok: false, error: 'Lütfen istek başlığını veya karakter/oyuncu adını yazın.' };
  }
  const cleanNick = setNickname(nickname) || 'Anonim Oyuncu';
  const req = {
    id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    clientId: getClientId(),
    author: cleanNick,
    category: String(category || 'karakter'),
    title: cleanTitle,
    body: cleanBody,
    createdAt: new Date().toISOString(),
  };

  const cached = mergeById(loadCachedRequests(), [req], false, MAX_REQUEST_CACHE);
  writeJsonCache(REQUEST_CACHE_KEY, cached);

  try {
    const res = await fetchWithTimeout(`${NTFY_BASE}/${REQUEST_TOPIC}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(req),
    });
    if (!res.ok) {
      return { ok: true, request: req, requests: cached, online: false };
    }
    return { ok: true, request: req, requests: cached, online: true };
  } catch {
    return { ok: true, request: req, requests: cached, online: false };
  }
}

export async function backupRequestsToGitHub(requests) {
  const token = getAdminToken();
  if (!token) {
    return { ok: false, error: 'Kalıcı yedekleme için Mesaj Panosundan Yönetici girişi yapın.' };
  }
  try {
    let sha;
    let existing = [];
    const getRes = await fetchWithTimeout(
      `https://api.github.com/repos/${REPO_SLUG}/contents/${REQUESTS_FILE}?ref=main`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
        },
      }
    );
    if (getRes.ok) {
      const json = await getRes.json();
      sha = json.sha;
      if (json.content) {
        try {
          const parsed = JSON.parse(decodeUtf8Base64(json.content));
          if (Array.isArray(parsed?.requests)) existing = parsed.requests;
        } catch {
          existing = [];
        }
      }
    }

    const merged = mergeById(existing, requests || [], false, MAX_REQUEST_CACHE);
    const payload = {
      updatedAt: new Date().toISOString(),
      requests: merged,
    };
    const body = {
      message: `chore(istek): ${merged.length} istek yedeklendi`,
      content: encodeUtf8Base64(`${JSON.stringify(payload, null, 2)}\n`),
      branch: 'main',
    };
    if (sha) body.sha = sha;

    const putRes = await fetchWithTimeout(
      `https://api.github.com/repos/${REPO_SLUG}/contents/${REQUESTS_FILE}`,
      {
        method: 'PUT',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }
    );
    if (!putRes.ok) {
      return { ok: false, error: `Yedeklenemedi (HTTP ${putRes.status}).` };
    }
    writeJsonCache(REQUEST_CACHE_KEY, merged);
    return { ok: true, requests: merged };
  } catch {
    return { ok: false, error: 'Bağlantı hatası nedeniyle yedeklenemedi.' };
  }
}
