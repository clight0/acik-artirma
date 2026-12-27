import { Capacitor } from '@capacitor/core';
import { AUCTION_PACKS } from '../data/packs.js';
import { GAME_MODES } from '../game/engine.js';
import { version } from '../../package.json';
import { ICONS } from './icons.js';

const APK_DOWNLOAD_URL = `https://github.com/clight0/acik-artirma/releases/download/v${version}/acik-artirma-v${version}.apk`;

function getPackIcon(id) {
  if (id === 'football') return ICONS.ball;
  if (id === 'basketball') return ICONS.basketball;
  if (id === 'cinema') return ICONS.film;
  return ICONS.gamepad;
}

export function renderHomeView(container, config, handlers) {
  const activePack = AUCTION_PACKS.find((p) => p.id === config.packId) || AUCTION_PACKS[0];
  const isNative = Capacitor.isNativePlatform();

  container.innerHTML = `
    <main class="screen screen-fixed home-screen" id="home-screen">
      <header class="home-topbar">
        <div class="brand-mark">
          <div class="brand-icon">${ICONS.gavel}</div>
          <div>
            <h1 class="brand-title">Açık Artırma</h1>
            <p class="brand-sub">Çok Kategorili Müzayede Oyunu</p>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          ${
            isNative
              ? ''
              : `
          <a
            id="download-apk-link"
            class="icon-btn"
            href="${APK_DOWNLOAD_URL}"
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
        <section class="hero-block" aria-label="Oyun kuralları özeti">
          <h2 class="hero-heading">${activePack.unlimitedBudget ? "Limitsiz Teklif Ver, 11'ini Kur, Sahada Kazan." : "Bütçeni Yönet, 11'ini Kur, Sahada Kazan."}</h2>
          <p class="hero-copy">
            ${activePack.unlimitedBudget ? 'Süre ve para sınırı yok.' : `${activePack.startingBudget.toFixed(0)} TL bütçe${activePack.noTimeLimit ? ', süresiz' : `, ${activePack.roundSeconds}sn tur`} · Bakiye bitince boş yerler bedelsiz tamamlanır.`}
          </p>
          <div class="hero-rules">
            <div class="rule-chip">
              <strong>${activePack.unlimitedBudget ? 'Limitsiz' : `${activePack.startingBudget.toFixed(0)} TL`}</strong>
              <span>Bütçe</span>
            </div>
            <div class="rule-chip">
              <strong>${activePack.squadSize} Kişi</strong>
              <span>En az 1 KL</span>
            </div>
            <div class="rule-chip">
              <strong>${activePack.noTimeLimit ? 'Sınırsız' : `${activePack.roundSeconds}sn`}</strong>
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
                    <span class="pack-badge">${pack.badge}</span>
                  </div>
                  <div class="pack-name">${pack.name}</div>
                  <div class="pack-desc">${pack.available ? `${pack.itemCount} oyuncu · Yerel JSON` : pack.subtitle}</div>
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
            ${GAME_MODES.map((mode) => `
              <button
                type="button"
                id="mode-${mode.id}"
                class="mode-card ${config.modeId === mode.id ? 'selected' : ''}"
                data-mode-id="${mode.id}"
              >
                <div class="mode-head">
                  <span class="mode-icon">${ICONS[mode.icon] || ICONS.users}</span>
                  <span class="mode-pill">${mode.badge}</span>
                </div>
                <div class="mode-title">${mode.title}</div>
                <div class="mode-sub">${mode.subtitle}</div>
              </button>
            `).join('')}
          </div>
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
  container.querySelector('#start-game-btn')?.addEventListener('click', handlers.onStart);

  container.querySelectorAll('[data-mode-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modeId = btn.dataset.modeId;
      handlers.onSelectMode(modeId);
      container.querySelectorAll('[data-mode-id]').forEach((card) => {
        card.classList.toggle('selected', card.dataset.modeId === modeId);
      });
    });
  });

  container.querySelectorAll('[data-pack-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const packId = btn.dataset.packId;
      handlers.onSelectPack(packId);
      container.querySelectorAll('[data-pack-id]').forEach((card) => {
        card.classList.toggle('active', card.dataset.packId === packId && !card.disabled);
      });
    });
  });
}
