import { Capacitor, registerPlugin } from '@capacitor/core';
import pkg from '../../package.json';

const CURRENT_VERSION = pkg.version;
const NativeAppSystem = registerPlugin('AppSystem');
const REPO_SLUG = 'clight0/acik-artirma';
const TIMEOUT_MS = 3800;

function parseSemver(value) {
  const clean = String(value || '')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0];
  const parts = clean.split('.').map((p) => {
    const n = parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

export function buildDirectApkUrl(ver) {
  const clean = String(ver || CURRENT_VERSION)
    .trim()
    .replace(/^v/i, '');
  return `https://github.com/${REPO_SLUG}/releases/download/v${clean}/acik-artirma-v${clean}.apk`;
}

async function fetchJsonWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function checkForAppUpdate() {
  const fallbackInfo = {
    hasUpdate: false,
    currentVersion: CURRENT_VERSION,
    latestVersion: CURRENT_VERSION,
    apkUrl: buildDirectApkUrl(CURRENT_VERSION),
    notes: '',
  };

  // 1) Öncelik: GitHub Releases API (sıfır gecikmeli sürüm ve varlık bilgisi)
  try {
    const res = await fetchJsonWithTimeout(
      `https://api.github.com/repos/${REPO_SLUG}/releases/latest`
    );
    if (res.ok) {
      const json = await res.json();
      const latestVersion = String(json?.tag_name || '')
        .trim()
        .replace(/^v/i, '');
      if (latestVersion) {
        const assets = Array.isArray(json?.assets) ? json.assets : [];
        const expectedName = `acik-artirma-v${latestVersion}.apk`;
        const apkAsset =
          assets.find((a) => a?.name === expectedName) ||
          assets.find((a) => String(a?.name || '').endsWith('.apk'));
        const apkUrl = apkAsset?.browser_download_url || buildDirectApkUrl(latestVersion);
        return {
          hasUpdate: compareSemver(latestVersion, CURRENT_VERSION) > 0,
          currentVersion: CURRENT_VERSION,
          latestVersion,
          apkUrl,
          notes: String(json?.body || '').trim(),
        };
      }
    }
  } catch {
    // 403 / ağ hatasında raw fallback'e geç
  }

  // 2) Yedek: raw.githubusercontent.com (60/saat hız limiti yok, CGNAT uyumlu)
  try {
    const res = await fetchJsonWithTimeout(
      `https://raw.githubusercontent.com/${REPO_SLUG}/main/package.json?t=${Date.now()}`
    );
    if (res.ok) {
      const json = await res.json();
      const latestVersion = String(json?.version || '').trim().replace(/^v/i, '');
      if (latestVersion) {
        return {
          hasUpdate: compareSemver(latestVersion, CURRENT_VERSION) > 0,
          currentVersion: CURRENT_VERSION,
          latestVersion,
          apkUrl: buildDirectApkUrl(latestVersion),
          notes: '',
        };
      }
    }
  } catch {
    // çevrimdışıysa sessizce yoksay
  }

  return fallbackInfo;
}

export async function triggerDirectApkDownload(apkUrl) {
  const targetUrl = apkUrl || buildDirectApkUrl(CURRENT_VERSION);

  if (Capacitor.isNativePlatform()) {
    try {
      await NativeAppSystem.openExternalUrl({ url: targetUrl });
      return;
    } catch {
      try {
        const a = document.createElement('a');
        a.href = targetUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      } catch {
        window.location.href = targetUrl;
        return;
      }
    }
  }

  // Web tarayıcısı: doğrudan indirme başlar (Content-Disposition: attachment)
  window.location.assign(targetUrl);
}
