/**
 * Kalıcı İsim & Süre Sıralaması (Leaderboard) Servisi
 * Hesapsız, cihaza bağlı (Firebase Anonymous Auth UID) tekil isim rezervasyonu
 * + 1 kerelik isim değiştirme hakkı
 * + Tüm Zamanlar / Haftalık aktif süre sayacı (AFK sınırı yok; yalnızca ekran açıkken sayar)
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, ensureFirebaseAuth, handleFirestoreError, OperationType } from './firebase.js';

const LEADERBOARD_COLLECTION = 'leaderboard';
const USERNAMES_COLLECTION = 'usernames';
const PROFILE_CACHE_KEY = 'acik_artirma_player_profile_v1';
const PENDING_SECONDS_KEY = 'acik_artirma_pending_playtime_v1';

const MONDAY_EPOCH_MS = 345_600_000; // 1970-01-05T00:00:00Z
const WEEK_MS = 604_800_000;
const TICK_INTERVAL_MS = 15_000;
const HEARTBEAT_INTERVAL_SEC = 120;
const MIN_HEARTBEAT_GAP_MS = 100_000; // firestore.rules minimum is 90s
const MAX_HEARTBEAT_DELTA_SEC = 180; // firestore.rules max is 180s
const TOP_LIMIT = 30;
const USERNAME_KEY_RE = /^[a-z0-9][a-z0-9_]{1,22}[a-z0-9]$/;

const TR_MAP = {
  ç: 'c',
  Ç: 'c',
  ğ: 'g',
  Ğ: 'g',
  ı: 'i',
  İ: 'i',
  ö: 'o',
  Ö: 'o',
  ş: 's',
  Ş: 's',
  ü: 'u',
  Ü: 'u',
};

let cachedProfile = readCachedProfile();
let trackerTimer = null;
let lastTickMs = Date.now();
let lastHeartbeatSentMs = 0;
let pendingSeconds = readPendingSeconds();
let flushInFlight = false;
let syncPromise = null;
let visibilityBound = false;

function readCachedProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_CACHE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return p && typeof p === 'object' && p.displayName ? p : null;
  } catch {
    return null;
  }
}

function writeCachedProfile(profile) {
  cachedProfile = profile || null;
  try {
    if (profile) {
      localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
    } else {
      localStorage.removeItem(PROFILE_CACHE_KEY);
    }
  } catch {
    // ignore
  }
}

function readPendingSeconds() {
  try {
    const n = Number(localStorage.getItem(PENDING_SECONDS_KEY));
    return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_HEARTBEAT_DELTA_SEC) : 0;
  } catch {
    return 0;
  }
}

function writePendingSeconds(sec) {
  pendingSeconds = Math.max(0, Math.min(sec, MAX_HEARTBEAT_DELTA_SEC));
  try {
    localStorage.setItem(PENDING_SECONDS_KEY, String(Math.round(pendingSeconds)));
  } catch {
    // ignore
  }
}

export function getUtcWeekIndex(nowMs = Date.now()) {
  return Math.floor((nowMs - MONDAY_EPOCH_MS) / WEEK_MS);
}

export function getIsoWeekKey(date = new Date()) {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc - yearStart) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function formatPlayDuration(totalSec) {
  const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
  if (sec < 60) return '< 1dk';
  const totalMin = Math.floor(sec / 60);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours <= 0) return `${mins}dk`;
  if (mins <= 0) return `${hours}sa`;
  return `${hours}sa ${mins}dk`;
}

export function formatWeekLabel(weekIndex = getUtcWeekIndex()) {
  const monday = new Date(MONDAY_EPOCH_MS + Number(weekIndex) * WEEK_MS);
  const match = /^(\d{4})-W(\d{2})$/.exec(getIsoWeekKey(monday));
  if (!match) return 'Bu Hafta';
  return `${match[1]} · ${Number(match[2])}. Hafta`;
}

export function normalizeDisplayName(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');
  return [...cleaned].slice(0, 16).join('');
}

export function toUsernameKey(raw) {
  const translit = normalizeDisplayName(raw)
    .split('')
    .map((ch) => TR_MAP[ch] ?? ch)
    .join('')
    .toLowerCase();
  return translit
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24);
}

const UNSAFE_NAME_CHARS_RE = /[<>"'`&]/;

export function validatePlayerName(raw) {
  const displayName = normalizeDisplayName(raw);
  const codePointLen = [...displayName].length;
  if (codePointLen < 3) {
    return { ok: false, error: 'İsim en az 3 karakter olmalıdır.' };
  }
  if (codePointLen > 16) {
    return { ok: false, error: 'İsim en fazla 16 karakter olabilir.' };
  }
  if (UNSAFE_NAME_CHARS_RE.test(displayName)) {
    return { ok: false, error: 'İsimde < > " \' ` & karakterleri kullanılamaz.' };
  }
  const usernameKey = toUsernameKey(displayName);
  if (!USERNAME_KEY_RE.test(usernameKey)) {
    return { ok: false, error: 'İsim en az 3 harf veya rakam içermelidir.' };
  }
  return { ok: true, displayName, usernameKey };
}

function mapLeaderboardDoc(docSnap) {
  const d = docSnap.data() || {};
  const lastHbMs =
    d.lastHeartbeatAt && typeof d.lastHeartbeatAt.toMillis === 'function'
      ? d.lastHeartbeatAt.toMillis()
      : 0;
  return {
    uid: String(d.uid || docSnap.id),
    displayName: String(d.displayName || 'Oyuncu'),
    usernameKey: String(d.usernameKey || ''),
    nameChangesLeft: Number(d.nameChangesLeft ?? 0),
    totalSeconds: Math.max(0, Math.floor(Number(d.totalSeconds) || 0)),
    weeklySeconds: Math.max(0, Math.floor(Number(d.weeklySeconds) || 0)),
    weekIndex: Number.isInteger(d.weekIndex) ? d.weekIndex : getUtcWeekIndex(),
    lastHeartbeatMs: lastHbMs,
  };
}

export function getSavedPlayerProfile() {
  return cachedProfile;
}

export function getPlayerOneDisplayName(fallback = 'Oyuncu 1') {
  return cachedProfile?.displayName || fallback;
}

export function getLivePendingSeconds() {
  return Math.max(0, Math.floor(pendingSeconds));
}

export async function syncOwnPlayerProfile({ force = false } = {}) {
  if (syncPromise && !force) return syncPromise;
  syncPromise = (async () => {
    try {
      const user = await ensureFirebaseAuth();
      const snap = await getDoc(doc(db, LEADERBOARD_COLLECTION, user.uid));
      if (!snap.exists()) {
        writeCachedProfile(null);
        return null;
      }
      const profile = mapLeaderboardDoc(snap);
      if (profile.lastHeartbeatMs > lastHeartbeatSentMs) {
        lastHeartbeatSentMs = profile.lastHeartbeatMs;
      }
      writeCachedProfile(profile);
      return profile;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, LEADERBOARD_COLLECTION);
      return cachedProfile;
    } finally {
      syncPromise = null;
    }
  })();
  return syncPromise;
}

export async function claimPermanentName(rawName) {
  const check = validatePlayerName(rawName);
  if (!check.ok) return check;
  const { displayName, usernameKey } = check;
  const weekIndex = getUtcWeekIndex();

  try {
    const user = await ensureFirebaseAuth();
    const uid = user.uid;
    const entryRef = doc(db, LEADERBOARD_COLLECTION, uid);
    const usernameRef = doc(db, USERNAMES_COLLECTION, usernameKey);

    await runTransaction(db, async (tx) => {
      const existingEntry = await tx.get(entryRef);
      if (existingEntry.exists()) {
        const err = new Error('ALREADY_REGISTERED');
        err.code = 'ALREADY_REGISTERED';
        throw err;
      }
      const existingUsername = await tx.get(usernameRef);
      if (existingUsername.exists()) {
        const err = new Error('NAME_TAKEN');
        err.code = 'NAME_TAKEN';
        throw err;
      }
      tx.set(usernameRef, {
        uid,
        displayName,
        createdAt: serverTimestamp(),
      });
      tx.set(entryRef, {
        uid,
        displayName,
        usernameKey,
        nameChangesLeft: 1,
        totalSeconds: 0,
        weeklySeconds: 0,
        weekIndex,
        lastHeartbeatAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const profile = {
      uid,
      displayName,
      usernameKey,
      nameChangesLeft: 1,
      totalSeconds: 0,
      weeklySeconds: 0,
      weekIndex,
      lastHeartbeatMs: Date.now(),
    };
    lastHeartbeatSentMs = Date.now();
    lastTickMs = Date.now();
    writePendingSeconds(0);
    writeCachedProfile(profile);
    return { ok: true, profile };
  } catch (err) {
    if (err?.code === 'NAME_TAKEN') {
      return { ok: false, error: 'Bu isim zaten alınmış. Başka bir isim dene.' };
    }
    if (err?.code === 'ALREADY_REGISTERED') {
      const existing = await syncOwnPlayerProfile({ force: true });
      return { ok: true, profile: existing };
    }
    handleFirestoreError(err, OperationType.WRITE, `${LEADERBOARD_COLLECTION}/${USERNAMES_COLLECTION}`);
    return { ok: false, error: 'İsim kaydedilemedi. Bağlantını kontrol edip tekrar dene.' };
  }
}

export async function renamePermanentName(rawName) {
  const check = validatePlayerName(rawName);
  if (!check.ok) return check;
  const { displayName, usernameKey: newKey } = check;

  try {
    const user = await ensureFirebaseAuth();
    const uid = user.uid;
    const entryRef = doc(db, LEADERBOARD_COLLECTION, uid);
    let updatedProfile = null;

    await runTransaction(db, async (tx) => {
      const entrySnap = await tx.get(entryRef);
      if (!entrySnap.exists()) {
        const err = new Error('NOT_REGISTERED');
        err.code = 'NOT_REGISTERED';
        throw err;
      }
      const cur = mapLeaderboardDoc(entrySnap);
      if (cur.nameChangesLeft <= 0) {
        const err = new Error('NO_RENAME_LEFT');
        err.code = 'NO_RENAME_LEFT';
        throw err;
      }
      if (cur.usernameKey === newKey) {
        const err = new Error('SAME_NAME');
        err.code = 'SAME_NAME';
        throw err;
      }
      const newUsernameRef = doc(db, USERNAMES_COLLECTION, newKey);
      const newUsernameSnap = await tx.get(newUsernameRef);
      if (newUsernameSnap.exists()) {
        const err = new Error('NAME_TAKEN');
        err.code = 'NAME_TAKEN';
        throw err;
      }
      const oldUsernameRef = doc(db, USERNAMES_COLLECTION, cur.usernameKey);
      tx.delete(oldUsernameRef);
      tx.set(newUsernameRef, {
        uid,
        displayName,
        createdAt: serverTimestamp(),
      });
      tx.update(entryRef, {
        displayName,
        usernameKey: newKey,
        nameChangesLeft: 0,
        updatedAt: serverTimestamp(),
      });

      updatedProfile = {
        ...cur,
        displayName,
        usernameKey: newKey,
        nameChangesLeft: 0,
      };
    });

    writeCachedProfile(updatedProfile);
    return { ok: true, profile: updatedProfile };
  } catch (err) {
    if (err?.code === 'NAME_TAKEN') {
      return { ok: false, error: 'Bu isim zaten alınmış. Başka bir isim dene.' };
    }
    if (err?.code === 'NO_RENAME_LEFT') {
      return { ok: false, error: 'İsim değiştirme hakkını zaten kullandın.' };
    }
    if (err?.code === 'SAME_NAME') {
      return { ok: false, error: 'Mevcut isminle aynı bir isim seçemezsin.' };
    }
    handleFirestoreError(err, OperationType.UPDATE, LEADERBOARD_COLLECTION);
    return { ok: false, error: 'İsim değiştirilemedi. Bağlantını kontrol edip tekrar dene.' };
  }
}

export async function flushPlaytimeHeartbeat({ minSeconds = HEARTBEAT_INTERVAL_SEC } = {}) {
  if (flushInFlight) return false;
  if (!cachedProfile) return false;
  const now = Date.now();
  if (pendingSeconds < minSeconds) return false;
  if (now - lastHeartbeatSentMs < MIN_HEARTBEAT_GAP_MS) return false;

  flushInFlight = true;
  try {
    const profile = (await syncOwnPlayerProfile()) || cachedProfile;
    if (!profile) return false;
    const elapsedServerSec = profile.lastHeartbeatMs
      ? Math.floor((Date.now() - profile.lastHeartbeatMs) / 1000)
      : MAX_HEARTBEAT_DELTA_SEC;
    if (elapsedServerSec < 95) {
      lastHeartbeatSentMs = profile.lastHeartbeatMs;
      return false;
    }

    // Clamp delta to elapsed server wall-clock time (minus 2s clock skew buffer) and 180s max
    const maxSafeDelta = Math.max(0, Math.min(MAX_HEARTBEAT_DELTA_SEC, elapsedServerSec - 2));
    const delta = Math.floor(Math.min(pendingSeconds, maxSafeDelta));
    if (delta < 1) return false;

    const weekIndex = getUtcWeekIndex();
    const nextTotal = profile.totalSeconds + delta;
    const nextWeekly = weekIndex === profile.weekIndex ? profile.weeklySeconds + delta : delta;

    await updateDoc(doc(db, LEADERBOARD_COLLECTION, profile.uid), {
      totalSeconds: nextTotal,
      weeklySeconds: nextWeekly,
      weekIndex,
      lastHeartbeatAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    lastHeartbeatSentMs = Date.now();
    writePendingSeconds(pendingSeconds - delta);
    writeCachedProfile({
      ...profile,
      totalSeconds: nextTotal,
      weeklySeconds: nextWeekly,
      weekIndex,
      lastHeartbeatMs: lastHeartbeatSentMs,
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, LEADERBOARD_COLLECTION);
    return false;
  } finally {
    flushInFlight = false;
  }
}

function tickPlaytime() {
  const now = Date.now();
  const elapsedSec = Math.max(0, (now - lastTickMs) / 1000);
  lastTickMs = now;

  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
    return;
  }
  if (!cachedProfile) return;

  const safeAdd = Math.min(30, elapsedSec);
  writePendingSeconds(pendingSeconds + safeAdd);

  if (pendingSeconds >= HEARTBEAT_INTERVAL_SEC) {
    flushPlaytimeHeartbeat();
  }
}

export function startPlaytimeTracker() {
  if (trackerTimer) return;
  lastTickMs = Date.now();

  if (!visibilityBound && typeof document !== 'undefined') {
    visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      lastTickMs = Date.now();
      if (document.visibilityState === 'visible') {
        syncOwnPlayerProfile();
      }
    });
  }

  syncOwnPlayerProfile();
  trackerTimer = setInterval(tickPlaytime, TICK_INTERVAL_MS);
}

export async function fetchLeaderboard(period = 'all') {
  try {
    await ensureFirebaseAuth();
    if (cachedProfile && pendingSeconds >= 95 && Date.now() - lastHeartbeatSentMs >= MIN_HEARTBEAT_GAP_MS) {
      await flushPlaytimeHeartbeat({ minSeconds: 95 });
    }

    const weekIndex = getUtcWeekIndex();
    const colRef = collection(db, LEADERBOARD_COLLECTION);
    const q =
      period === 'weekly'
        ? query(
            colRef,
            where('weekIndex', '==', weekIndex),
            orderBy('weeklySeconds', 'desc'),
            limit(TOP_LIMIT)
          )
        : query(colRef, orderBy('totalSeconds', 'desc'), limit(TOP_LIMIT));

    const snap = await getDocs(q);
    const entries = snap.docs.map(mapLeaderboardDoc);
    return {
      ok: true,
      period,
      weekIndex,
      entries,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, LEADERBOARD_COLLECTION);
    return {
      ok: false,
      period,
      weekIndex: getUtcWeekIndex(),
      entries: [],
      error: 'Sıralama yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.',
    };
  }
}
