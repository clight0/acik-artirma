import { Capacitor } from '@capacitor/core';
import { AUCTION_PACKS } from '../data/packs.js';
import { GAME_MODES } from '../game/engine.js';
import { version } from '../../package.json';
import { escapeHtml, ICONS } from './icons.js';

import { getVisibleMiniGames } from '../minigames/index.js';

const APK_DOWNLOAD_URL = `https://github.com/clight0/acik-artirma/releases/download/v${version}/acik-artirma-v${version}.apk`;

function getPackIcon(id) {
  if (id === 'football') return ICONS.ball;
  if (id === 'basketball') return ICONS.basketball;
  if (id === 'cinema') return ICONS.film;
  if (id === 'esports') return ICONS.esports || ICONS.gamepad;
  return ICONS.gamepad;
}

export function updateHomeBoardUI(
  container,
  { unreadCount = 0, latestMessage = null, latestApkUrl = null, playerName } = {}
) {
  const badgeBtn = container.querySelector('#open-messages-btn');
  if (badgeBtn) {
    const existing = badgeBtn.querySelector('.notif-badge');
    if (unreadCount > 0) {
      const label = unreadCount > 9 ? '9+' : String(unreadCount);
      if (existing) {
        existing.textContent = label;
      } else {
        const span = document.createElement('span');
        span.className = 'notif-badge';
        span.textContent = label;
        badgeBtn.appendChild(span);
      }
    } else if (existing) {
      existing.remove();
    }
  }

  const stripText = container.querySelector('#home-board-strip-text');
  if (stripText) {
    stripText.textContent = latestMessage?.title
      ? latestMessage.title
      : 'Mesaj Panosu · Admin duyurularını görüntüle';
  }
  const stripDot = container.querySelector('#home-board-new-dot');
  if (stripDot) {
    stripDot.classList.toggle('hidden', unreadCount <= 0);
  }
  const stripPin = container.querySelector('#home-board-strip-icon');
  if (stripPin) {
    stripPin.innerHTML = latestMessage?.pinned ? ICONS.pin : ICONS.megaphone;
  }

  const apkLink = container.querySelector('#download-apk-link');
  if (apkLink && latestApkUrl) {
    apkLink.href = latestApkUrl;
  }

  if (playerName !== undefined) {
    const pillName = container.querySelector('#home-player-pill-name');
    if (pillName) {
      pillName.textContent = playerName ? playerName : 'İsim Seç';
    }
  }
}

export function renderHomeView(container, config, handlers) {
  const activePack =
    AUCTION_PACKS.find((p) => p.id === config.packId && p.available) || AUCTION_PACKS[0];
  const isNative = Capacitor.isNativePlatform();
  const unreadCount = Number(config.unreadCount || 0);
  const latestMsg = config.latestMessage || null;
  const apkUrl = config.latestApkUrl || APK_DOWNLOAD_URL;
  const playerName = String(config.playerName || '').trim();

  container.innerHTML = `
    <main class="screen screen-fixed home-screen" id="home-screen">
      <header class="home-topbar">
        <div class="brand-mark">
          <div class="brand-icon"><img src="/icon.png" alt="Açık Artırma" class="brand-icon-img" /></div>
          <div>
            <h1 class="brand-title">Açık Artırma</h1>
            <p class="brand-sub">Çok Kategorili Müzayede Oyunu</p>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <button
            id="open-messages-btn"
            class="icon-btn notif-btn"
            type="button"
            aria-label="Mesaj Panosu"
            title="Mesaj Panosu"
          >
            ${ICONS.megaphone}
            ${unreadCount > 0 ? `<span class="notif-badge">${unreadCount > 9 ? '9+' : unreadCount}</span>` : ''}
          </button>
          ${
            isNative
              ? ''
              : `
          <a
            id="download-apk-link"
            class="icon-btn"
            href="${escapeHtml(apkUrl)}"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Android APK indir"
            title="Android APK İndir"
            style="color:var(--emerald-bright);border-color:rgba(59,196,125,0.4);"
          >
            ${ICONS.download}
          </a>
          `
          }
          <button
            id="toggle-sound-home"
            class="icon-btn"
            type="button"
            aria-label="${config.soundEnabled ? 'Sesi kapat' : 'Sesi aç'}"
            title="${config.soundEnabled ? 'Ses açık' : 'Ses kapalı'}"
          >
            ${config.soundEnabled ? ICONS.soundOn : ICONS.soundOff}
          </button>
        </div>
      </header>

      <div class="home-scroll-body">
        <button type="button" id="home-player-pill" class="home-player-pill" aria-label="Oyuncu profilini ve sıralamayı aç">
          <span class="home-player-pill-icon">${ICONS.crown}</span>
          <span class="home-player-pill-copy">
            <small>Oyuncu 1</small>
            <strong id="home-player-pill-name">${escapeHtml(playerName || 'İsim Seç')}</strong>
          </span>
          <span class="home-player-pill-action">Sıralama / Değiştir ›</span>
        </button>

        <button type="button" id="home-board-strip" class="board-preview-strip" aria-label="Mesaj panosunu aç">
          <span class="board-strip-icon" id="home-board-strip-icon">${latestMsg?.pinned ? ICONS.pin : ICONS.megaphone}</span>
          <span class="board-strip-text" id="home-board-strip-text">${escapeHtml(latestMsg?.title || 'Mesaj Panosu · Admin duyurularını görüntüle')}</span>
          <span class="board-strip-new ${unreadCount > 0 ? '' : 'hidden'}" id="home-board-new-dot">Yeni</span>
          <span class="board-strip-arrow" aria-hidden="true">›</span>
        </button>

        <div class="home-community-row">
          <button type="button" id="open-chat-btn" class="home-comm-btn is-chat" aria-label="Genel Sohbet">
            <span class="home-comm-icon">${ICONS.chat}</span>
            <span class="home-comm-copy">
              <strong>Sohbet</strong>
              <small>Anlık chat</small>
            </span>
          </button>
          <button type="button" id="open-requests-btn" class="home-comm-btn is-req" aria-label="İstek Kutusu">
            <span class="home-comm-icon">${ICONS.inbox}</span>
            <span class="home-comm-copy">
              <strong>İstek</strong>
              <small>Öneri yaz</small>
            </span>
          </button>
          <button type="button" id="open-leaderboard-btn" class="home-comm-btn is-lb" aria-label="Sıralama">
            <span class="home-comm-icon">${ICONS.trophy}</span>
            <span class="home-comm-copy">
              <strong>Sıralama</strong>
              <small>En aktifler</small>
            </span>
          </button>
        </div>

        <section class="hero-block" aria-label="Oyun kuralları özeti">
          <h2 class="hero-heading" id="hero-heading">${escapeHtml(
            activePack.unlimitedBudget
              ? activePack.heroTitleUnlimited || "Limitsiz Teklif Ver, Kadronu Kur, Kazan."
              : activePack.heroTitle || "Bütçeni Yönet, Kadronu Kur, Kazan."
          )}</h2>
          <p class="hero-copy" id="hero-copy">
            ${escapeHtml(
              activePack.unlimitedBudget
                ? 'Süre ve para sınırı yok.'
                : `${activePack.startingBudget.toFixed(0)} TL bütçe${activePack.noTimeLimit ? ', süresiz' : `, ${activePack.roundSeconds}sn tur`} · Bakiye bitince boş yerler bedelsiz tamamlanır.`
            )}
          </p>
          <div class="hero-rules">
            <div class="rule-chip">
              <strong id="hero-rule-budget">${activePack.unlimitedBudget ? 'Limitsiz' : `${activePack.startingBudget.toFixed(0)} TL`}</strong>
              <span>Bütçe</span>
            </div>
            <div class="rule-chip">
              <strong id="hero-rule-squad">${activePack.squadSize} Kişi</strong>
              <span id="hero-rule-squad-sub">${escapeHtml(activePack.squadRuleLabel || 'Kadro')}</span>
            </div>
            <div class="rule-chip">
              <strong id="hero-rule-time">${activePack.noTimeLimit ? 'Sınırsız' : `${activePack.roundSeconds}sn`}</strong>
              <span>Süre</span>
            </div>
          </div>
        </section>

        <section aria-label="Kategori paketleri">
          <div class="section-label">
            <span>Kategori Paketi</span>
            <span>Genişletilebilir Altyapı</span>
          </div>
          <div class="pack-strip">
            ${AUCTION_PACKS.map((pack) => {
              const isSelected = pack.id === config.packId && pack.available;
              return `
                <button
                  type="button"
                  class="pack-card ${isSelected ? 'active' : ''} ${pack.available ? '' : 'locked'}"
                  data-pack-id="${pack.id}"
                  ${pack.available ? '' : 'disabled'}
                >
                  <div class="pack-card-top">
                    <span class="pack-icon">${getPackIcon(pack.id)}</span>
                    <span class="pack-badge">${escapeHtml(pack.badge)}</span>
                  </div>
                  <div class="pack-name">${escapeHtml(pack.name)}</div>
                  <div class="pack-desc">${escapeHtml(
                    pack.available
                      ? `${pack.itemCount} ${pack.itemUnit || 'oyuncu'} · ${pack.packMetaTag || 'Yerel JSON'}`
                      : pack.subtitle
                  )}</div>
                </button>
              `;
            }).join('')}
          </div>
        </section>

        <section aria-label="Oyun modu seçimi">
          <div class="section-label">
            <span>Oyun Modu</span>
            <span>2 veya 4 Kişilik</span>
          </div>
          <div class="mode-grid">
            ${GAME_MODES.map((mode) => {
              const isLocal2 = mode.id === 'local-2';
              const isPortrait1v1 = isLocal2 && config.local2Layout === 'portrait';
              const badge = isPortrait1v1 ? 'Dikey · 2 Kişi' : mode.badge;
              const subtitle = isPortrait1v1 ? 'Dikey · Karşılıklı Masa' : mode.subtitle;
              return `
              <button
                type="button"
                id="mode-${mode.id}"
                class="mode-card ${config.modeId === mode.id ? 'selected' : ''}"
                data-mode-id="${mode.id}"
              >
                <div class="mode-head">
                  <span class="mode-icon">${ICONS[mode.icon] || ICONS.users}</span>
                  <span class="mode-pill" ${isLocal2 ? 'id="local2-mode-pill"' : ''}>${badge}</span>
                </div>
                <div class="mode-title">${mode.title}</div>
                <div class="mode-sub" ${isLocal2 ? 'id="local2-mode-sub"' : ''}>${subtitle}</div>
              </button>
            `;
            }).join('')}
          </div>

          <div id="local2-layout-bar" class="local2-layout-bar ${config.modeId === 'local-2' ? '' : 'hidden'}">
            <span class="local2-layout-label">1v1 Masa Yönü</span>
            <div class="local2-seg" role="group" aria-label="1v1 ekran yönü">
              <button
                type="button"
                class="local2-seg-btn ${config.local2Layout !== 'portrait' ? 'active' : ''}"
                data-local2-layout="landscape"
              >
                Yatay
              </button>
              <button
                type="button"
                class="local2-seg-btn ${config.local2Layout === 'portrait' ? 'active' : ''}"
                data-local2-layout="portrait"
              >
                Dikey (Karşılıklı)
              </button>
            </div>
          </div>
        </section>

        <section class="mini-games-home-section" aria-label="Mini Oyunlar Salonu">
          ${(() => {
            const visibleGames = getVisibleMiniGames();
            const shortTitles = visibleGames.map((g) => g.title.replace(/^VIP\s+/i, ''));
            const subLabel =
              shortTitles.length > 1
                ? `${shortTitles.slice(0, -1).join(', ')} ve ${shortTitles[shortTitles.length - 1]}`
                : shortTitles[0] || '';
            return `
          <div class="section-label">
            <span>Mini Oyunlar</span>
            <span>${visibleGames.length} Adil Masa Oyunu</span>
          </div>
          <div class="mini-games-banner" id="open-minigames-hub">
            <div class="mini-games-banner-top">
              <div class="mini-games-banner-icon">${ICONS.arcade || ICONS.gamepad}</div>
              <div class="mini-games-banner-copy">
                <div class="mini-games-banner-title">Mini Oyunlar Salonu</div>
                <div class="mini-games-banner-sub">${escapeHtml(subLabel)}</div>
              </div>
              <span class="mini-games-banner-arrow" aria-hidden="true">›</span>
            </div>
            <div class="mini-games-quick-row">
              ${visibleGames
                .map(
                  (mg) => `
                  <button
                    type="button"
                    class="mini-games-quick-pill"
                    data-quick-mg="${escapeHtml(mg.id)}"
                  >
                    ${escapeHtml(
                      mg.id === 'roulette'
                        ? 'Rulet'
                        : mg.id === 'four-in-a-row'
                          ? 'Hedef 4'
                          : mg.title.replace(/^VIP\s+/i, '').split(' ')[0]
                    )}
                  </button>
                `
                )
                .join('')}
            </div>
          </div>
            `;
          })()}
        </section>
      </div>

      <div class="home-cta-wrap">
        <button type="button" id="start-game-btn" class="btn-primary">
          ${ICONS.play}
          <span>Oyuna Başla</span>
        </button>
      </div>
    </main>
  `;

  const soundBtn = container.querySelector('#toggle-sound-home');
  soundBtn?.addEventListener('click', () => {
    handlers.onToggleSound();
    soundBtn.innerHTML = config.soundEnabled ? ICONS.soundOn : ICONS.soundOff;
    soundBtn.setAttribute('aria-label', config.soundEnabled ? 'Sesi kapat' : 'Sesi aç');
    soundBtn.setAttribute('title', config.soundEnabled ? 'Ses açık' : 'Ses kapalı');
  });
  container.querySelector('#home-player-pill')?.addEventListener('click', () => handlers.onOpenLeaderboard?.());
  container.querySelector('#open-messages-btn')?.addEventListener('click', () => handlers.onOpenMessageBoard?.());
  container.querySelector('#home-board-strip')?.addEventListener('click', () => handlers.onOpenMessageBoard?.());
  container.querySelector('#open-chat-btn')?.addEventListener('click', () => handlers.onOpenChat?.());
  container.querySelector('#open-requests-btn')?.addEventListener('click', () => handlers.onOpenRequests?.());
  container.querySelector('#open-leaderboard-btn')?.addEventListener('click', () => handlers.onOpenLeaderboard?.());
  container.querySelector('#open-minigames-hub')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-quick-mg]')) return;
    handlers.onOpenMiniGames?.();
  });
  container.querySelectorAll('[data-quick-mg]').forEach((pill) => {
    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onOpenMiniGame?.(pill.dataset.quickMg);
    });
  });
  container.querySelector('#start-game-btn')?.addEventListener('click', handlers.onStart);

  const layoutBar = container.querySelector('#local2-layout-bar');
  container.querySelectorAll('[data-mode-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modeId = btn.dataset.modeId;
      handlers.onSelectMode(modeId);
      container.querySelectorAll('[data-mode-id]').forEach((card) => {
        card.classList.toggle('selected', card.dataset.modeId === modeId);
      });
      layoutBar?.classList.toggle('hidden', modeId !== 'local-2');
    });
  });

  container.querySelectorAll('[data-local2-layout]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const layout = btn.dataset.local2Layout === 'portrait' ? 'portrait' : 'landscape';
      handlers.onSelectLocal2Layout?.(layout);
      container.querySelectorAll('[data-local2-layout]').forEach((b) => {
        b.classList.toggle('active', b.dataset.local2Layout === layout);
      });
      const pill = container.querySelector('#local2-mode-pill');
      const sub = container.querySelector('#local2-mode-sub');
      if (pill) pill.textContent = layout === 'portrait' ? 'Dikey · 2 Kişi' : 'Yatay · 2 Kişi';
      if (sub) sub.textContent = layout === 'portrait' ? 'Dikey · Karşılıklı Masa' : 'Yatay · Karşılıklı 2 Kişilik';
    });
  });

  container.querySelectorAll('[data-pack-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const packId = btn.dataset.packId;
      const nextPack = AUCTION_PACKS.find((p) => p.id === packId);
      if (!nextPack || !nextPack.available) return;
      handlers.onSelectPack(packId);
      container.querySelectorAll('[data-pack-id]').forEach((card) => {
        card.classList.toggle('active', card.dataset.packId === packId && !card.disabled);
      });

      const headingEl = container.querySelector('#hero-heading');
      const copyEl = container.querySelector('#hero-copy');
      const budgetEl = container.querySelector('#hero-rule-budget');
      const squadEl = container.querySelector('#hero-rule-squad');
      const squadSubEl = container.querySelector('#hero-rule-squad-sub');
      const timeEl = container.querySelector('#hero-rule-time');

      if (headingEl) {
        headingEl.textContent = nextPack.unlimitedBudget
          ? nextPack.heroTitleUnlimited || "Limitsiz Teklif Ver, Kadronu Kur, Kazan."
          : nextPack.heroTitle || "Bütçeni Yönet, Kadronu Kur, Kazan.";
      }
      if (copyEl) {
        copyEl.textContent = nextPack.unlimitedBudget
          ? 'Süre ve para sınırı yok.'
          : `${nextPack.startingBudget.toFixed(0)} TL bütçe${nextPack.noTimeLimit ? ', süresiz' : `, ${nextPack.roundSeconds}sn tur`} · Bakiye bitince boş yerler bedelsiz tamamlanır.`;
      }
      if (budgetEl) {
        budgetEl.textContent = nextPack.unlimitedBudget
          ? 'Limitsiz'
          : `${nextPack.startingBudget.toFixed(0)} TL`;
      }
      if (squadEl) squadEl.textContent = `${nextPack.squadSize} Kişi`;
      if (squadSubEl) squadSubEl.textContent = nextPack.squadRuleLabel || 'Kadro';
      if (timeEl) {
        timeEl.textContent = nextPack.noTimeLimit ? 'Sınırsız' : `${nextPack.roundSeconds}sn`;
      }
    });
  });
}
