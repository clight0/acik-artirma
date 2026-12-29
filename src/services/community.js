/**
 * Topluluk Servisi: Genel Sohbet (Chat) & İstek Kutusu
 * Firebase Firestore Enterprise (gerçek zamanlı onSnapshot + kalıcı depolama)
 * + Firebase Anonymous Auth + localStorage çevrimdışı önbellek.
 */

import {
  addDoc,
  collection,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
} from 'firebase/firestore';
import { decodeUtf8Base64, encodeUtf8Base64, getAdminToken } from './announcements.js';
import { auth, db, ensureFirebaseAuth, handleFirestoreError, OperationType } from './firebase.js';
import { getSavedPlayerProfile } from './leaderboard.js';

const REPO_SLUG = 'clight0/acik-artirma';
const REQUESTS_FILE = 'requests.json';

const CHAT_COLLECTION = 'chat_messages';
const REQUEST_COLLECTION = 'player_requests';
const VALID_REQUEST_CATS = new Set(['karakter', 'ozellik', 'hata', 'diger']);

const NICK_KEY = 'acik_artirma_nickname_v1';
const CLIENT_ID_KEY = 'acik_artirma_client_id_v1';
const CHAT_CACHE_KEY = 'acik_artirma_chat_cache_v1';
const REQUEST_CACHE_KEY = 'acik_artirma_requests_cache_v1';
const REQUEST_STATUS_KEY = 'acik_artirma_requests_status_v1';

const MAX_CHAT_CACHE = 120;
const MAX_REQUEST_CACHE = 100;
const TIMEOUT_MS = 6000;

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

export function getCurrentAuthUid() {
  return auth.currentUser?.uid || null;
}

export function getNickname() {
  const permanent = getSavedPlayerProfile()?.displayName;
  if (permanent) return permanent;
  try {
    return (localStorage.getItem(NICK_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setNickname(raw) {
  const permanent = getSavedPlayerProfile()?.displayName;
  if (permanent) return permanent;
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

function timestampToIso(val) {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val.toDate === 'function') {
    try {
      return val.toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  if (typeof val.seconds === 'number') {
    return new Date(val.seconds * 1000).toISOString();
  }
  return new Date().toISOString();
}

function mapChatDoc(docSnap) {
  const d = docSnap.data() || {};
  return {
    id: docSnap.id,
    uid: String(d.uid || ''),
    clientId: String(d.clientId || ''),
    author: String(d.author || 'Oyuncu'),
    text: String(d.text || ''),
    createdAt: timestampToIso(d.createdAt),
  };
}

function mapRequestDoc(docSnap) {
  const d = docSnap.data() || {};
  return {
    id: docSnap.id,
    uid: String(d.uid || ''),
    clientId: String(d.clientId || ''),
    author: String(d.author || 'Anonim Oyuncu'),
    category: VALID_REQUEST_CATS.has(d.category) ? d.category : 'diger',
    title: String(d.title || ''),
    body: String(d.body || ''),
    status: d.status === 'done' ? 'done' : 'open',
    createdAt: timestampToIso(d.createdAt),
  };
}

function mergeById(existing, incoming, sortAsc = true, limitCount = 120) {
  const map = new Map();
  for (const item of [...existing, ...incoming]) {
    if (item && item.id) {
      map.set(String(item.id), item);
    }
  }
  const merged = Array.from(map.values()).sort((a, b) => {
    const ta = new Date(a.createdAt || 0).getTime();
    const tb = new Date(b.createdAt || 0).getTime();
    return sortAsc ? ta - tb : tb - ta;
  });
  return sortAsc ? merged.slice(-limitCount) : merged.slice(0, limitCount);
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
    await ensureFirebaseAuth();
    const q = query(
      collection(db, CHAT_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(MAX_CHAT_CACHE)
    );
    const snap = await getDocs(q);
    const incoming = snap.docs
      .map(mapChatDoc)
      .filter((m) => m.text)
      .reverse();
    writeJsonCache(CHAT_CACHE_KEY, incoming);
    return { messages: incoming, online: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, CHAT_COLLECTION);
    return { messages: cached, online: false };
  }
}

export async function sendChatMessage({ text }) {
  const cleanText = String(text || '').trim().slice(0, 400);
  if (!cleanText) {
    return { ok: false, error: 'Boş mesaj gönderilemez.' };
  }
  const permanent = getSavedPlayerProfile()?.displayName;
  if (!permanent) {
    return {
      ok: false,
      code: 'USERNAME_REQUIRED',
      error: 'Mesaj göndermek için önce kalıcı bir kullanıcı adı almalısın.',
    };
  }
  const cleanNick = permanent.slice(0, 24);
  const clientId = getClientId().slice(0, 64);

  try {
    const user = await ensureFirebaseAuth();
    const payload = {
      uid: user.uid,
      clientId,
      author: cleanNick,
      text: cleanText,
      createdAt: serverTimestamp(),
    };
    const docRef = await addDoc(collection(db, CHAT_COLLECTION), payload);
    const localMsg = {
      id: docRef.id,
      uid: user.uid,
      clientId,
      author: cleanNick,
      text: cleanText,
      createdAt: new Date().toISOString(),
    };
    const merged = mergeById(loadCachedChatMessages(), [localMsg], true, MAX_CHAT_CACHE);
    writeJsonCache(CHAT_CACHE_KEY, merged);
    return { ok: true, message: localMsg, messages: merged, online: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, CHAT_COLLECTION);
    return {
      ok: false,
      error: 'Mesaj sunucuya gönderilemedi. İnternet bağlantını kontrol edip tekrar dene.',
      online: false,
    };
  }
}

export function subscribeChatStream(onMessage, onStatus) {
  let active = true;
  let unsubSnapshot = null;

  ensureFirebaseAuth()
    .then(() => {
      if (!active) return;
      const q = query(
        collection(db, CHAT_COLLECTION),
        orderBy('createdAt', 'desc'),
        limit(MAX_CHAT_CACHE)
      );
      unsubSnapshot = onSnapshot(
        q,
        (snap) => {
          if (!active) return;
          const items = snap.docs
            .map(mapChatDoc)
            .filter((m) => m.text)
            .reverse();
          writeJsonCache(CHAT_CACHE_KEY, items);
          onStatus?.(true);
          onMessage?.(items[items.length - 1] || null, items);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, CHAT_COLLECTION);
          if (active) onStatus?.(false);
        }
      );
    })
    .catch((err) => {
      handleFirestoreError(err, OperationType.LIST, CHAT_COLLECTION);
      if (active) onStatus?.(false);
    });

  return () => {
    active = false;
    try {
      unsubSnapshot?.();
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

  const [fsRes, ghList] = await Promise.allSettled([
    (async () => {
      await ensureFirebaseAuth();
      const q = query(
        collection(db, REQUEST_COLLECTION),
        orderBy('createdAt', 'desc'),
        limit(MAX_REQUEST_CACHE)
      );
      const snap = await getDocs(q);
      return snap.docs.map(mapRequestDoc).filter((r) => r.title || r.body);
    })(),
    fetchArchivedRequestsFromGitHub(),
  ]);

  if (fsRes.status === 'fulfilled' && Array.isArray(fsRes.value)) {
    online = true;
    incoming.push(...fsRes.value);
  } else if (fsRes.status === 'rejected') {
    handleFirestoreError(fsRes.reason, OperationType.LIST, REQUEST_COLLECTION);
  }

  if (ghList.status === 'fulfilled' && Array.isArray(ghList.value)) {
    incoming.push(...ghList.value);
  }

  const merged = online
    ? mergeById([], incoming, false, MAX_REQUEST_CACHE)
    : mergeById(cached, incoming, false, MAX_REQUEST_CACHE);
  writeJsonCache(REQUEST_CACHE_KEY, merged);
  return { requests: merged, online };
}

export async function submitPlayerRequest({ category = 'karakter', title, body }) {
  const cleanTitle = String(title || '').trim().slice(0, 80);
  const cleanBody = String(body || '').trim().slice(0, 500);
  if (!cleanTitle) {
    return { ok: false, error: 'Lütfen istek başlığını veya karakter/oyuncu adını yazın.' };
  }
  const permanent = getSavedPlayerProfile()?.displayName;
  if (!permanent) {
    return {
      ok: false,
      code: 'USERNAME_REQUIRED',
      error: 'İstek göndermek için önce kalıcı bir kullanıcı adı almalısın.',
    };
  }
  const cleanNick = permanent.slice(0, 24);
  const cleanCat = VALID_REQUEST_CATS.has(category) ? category : 'diger';
  const clientId = getClientId().slice(0, 64);

  try {
    const user = await ensureFirebaseAuth();
    const payload = {
      uid: user.uid,
      clientId,
      author: cleanNick,
      category: cleanCat,
      title: cleanTitle,
      body: cleanBody,
      status: 'open',
      createdAt: serverTimestamp(),
    };
    const docRef = await addDoc(collection(db, REQUEST_COLLECTION), payload);
    const localReq = {
      id: docRef.id,
      uid: user.uid,
      clientId,
      author: cleanNick,
      category: cleanCat,
      title: cleanTitle,
      body: cleanBody,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    const merged = mergeById(loadCachedRequests(), [localReq], false, MAX_REQUEST_CACHE);
    writeJsonCache(REQUEST_CACHE_KEY, merged);
    return { ok: true, request: localReq, requests: merged, online: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, REQUEST_COLLECTION);
    return {
      ok: false,
      error: 'İstek sunucuya gönderilemedi. İnternet bağlantını kontrol edip tekrar dene.',
      online: false,
    };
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
