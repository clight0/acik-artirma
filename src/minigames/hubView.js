import './styles/hub.css';
import { escapeHtml, ICONS } from '../ui/icons.js';
import {
  getMiniGameStats,
  getTotalMiniGameSummary,
  loadAllMiniGameStats,
  recordMiniGameResult,
} from './statsStore.js';

const CATEGORIES = [
  { id: 'all', label: 'Tümü' },
  { id: 'strategy', label: 'Strateji' },
  { id: 'casino', label: 'Casino' },
  { id: 'sports', label: 'Spor' },
];

let activeStageCleanup = null;

function disposeActiveStage() {
  if (typeof activeStageCleanup === 'function') {
    try {
      activeStageCleanup();
    } catch {
      // ignore cleanup error
    }
    activeStageCleanup = null;
  }
}

function formatCardStats(stats) {
  if (!stats || stats.played <= 0) {
    return 'Henüz oynanmadı — İlk maçına çık';
  }
  const parts = [`${stats.wins} Galibiyet`];
  if (stats.bestStreak > 1) parts.push(`En İyi Seri ${stats.bestStreak}`);
  else parts.push(`${stats.played} Maç`);
  if (stats.bestScore > 0) parts.push(`Rekor ${stats.bestScore}`);
  return parts.join(' · ');
}

export function renderMiniGamesHub(
  container,
  { games = [], soundEnabled = true, activeCategory = 'all' } = {},
  handlers = {}
) {
  disposeActiveStage();

  let currentCategory = activeCategory || 'all';
  const allStats = loadAllMiniGameStats();
  const summary = getTotalMiniGameSummary();

  const bestOverallStreak = Object.values(allStats).reduce(
    (max, s) => Math.max(max, Number(s?.bestStreak) || 0),
    0
  );
  const favGame = summary.favoriteGameId
    ? games.find((g) => g.id === summary.favoriteGameId)
    : null;

  const countFor = (catId) =>
    catId === 'all' ? games.length : games.filter((g) => g.category === catId).length;
  const visibleCategories = CATEGORIES.filter((c) => c.id === 'all' || countFor(c.id) > 0);
  if (!visibleCategories.some((c) => c.id === currentCategory)) {
    currentCategory = 'all';
  }

  function renderCardsHtml(catId) {
    const filtered =
      catId === 'all' ? games : games.filter((g) => g.category === catId);

    if (filtered.length === 0) {
      return `<div class="mg-hub-empty">Bu kategoride henüz oyun bulunmuyor.</div>`;
    }

    return filtered
      .map((game) => {
        const stats = allStats[game.id] || getMiniGameStats(game.id);
        const accent = escapeHtml(game.accent || '#e2ac49');
        return `
          <button
            type="button"
            class="mg-hub-card"
            data-mg-id="${escapeHtml(game.id)}"
            style="--mg-accent: ${accent};"
          >
            <div class="mg-hub-card-top">
              <div class="mg-hub-card-emblem">${game.iconSvg || ICONS.gamepad}</div>
              <div class="mg-hub-card-body">
                <div class="mg-hub-card-meta">
                  <span class="mg-hub-card-badge">${escapeHtml(game.badge || 'Mini Oyun')}</span>
                </div>
                <div class="mg-hub-card-title">${escapeHtml(game.title)}</div>
                <div class="mg-hub-card-subtitle">${escapeHtml(game.subtitle)}</div>
              </div>
            </div>
            <div class="mg-hub-card-footer">
              <span class="mg-hub-card-stats">${escapeHtml(formatCardStats(stats))}</span>
              <span class="mg-hub-card-cta">Oyna <span class="mg-hub-card-cta-arrow">›</span></span>
            </div>
          </button>
        `;
      })
      .join('');
  }

  container.innerHTML = `
    <main class="screen screen-fixed mg-hub-screen" id="mg-hub-screen">
      <header class="mg-hub-topbar">
        <button type="button" class="mg-hub-icon-btn" id="mg-hub-back" aria-label="Ana ekrana dön">
          ${ICONS.back}
        </button>
        <div class="mg-hub-brand">
          <h1 class="mg-hub-title">Mini Oyunlar Salonu</h1>
          <p class="mg-hub-subtitle">${games.length} Adil &amp; Klasik Masa Oyunu</p>
        </div>
        <button
          type="button"
          class="mg-hub-icon-btn"
          id="mg-hub-sound"
          aria-label="${soundEnabled ? 'Sesi kapat' : 'Sesi aç'}"
        >
          ${soundEnabled ? ICONS.soundOn : ICONS.soundOff}
        </button>
      </header>

      <div class="mg-hub-scroll">
        <section class="mg-hub-hero" aria-label="Mini oyunlar özeti">
          <div class="mg-hub-hero-top">
            <span class="mg-hub-trust-badge" id="mg-hub-secret-trigger">
              ${ICONS.shield}
              <span>Adil Oyun · Sıfır Gizli İpucu</span>
            </span>
            ${
              favGame
                ? `<span class="mg-hub-fav-pill">Favori: ${escapeHtml(favGame.title)}</span>`
                : ''
            }
          </div>
          <div class="mg-hub-stats-grid">
            <div class="mg-hub-stat-box">
              <strong class="mg-hub-stat-val">${summary.totalPlayed}</strong>
              <span class="mg-hub-stat-lbl">Oynanan</span>
            </div>
            <div class="mg-hub-stat-box">
              <strong class="mg-hub-stat-val mg-hub-stat-val--emerald">${summary.totalWins}</strong>
              <span class="mg-hub-stat-lbl">Galibiyet</span>
            </div>
            <div class="mg-hub-stat-box">
              <strong class="mg-hub-stat-val mg-hub-stat-val--gold">${bestOverallStreak}</strong>
              <span class="mg-hub-stat-lbl">En İyi Seri</span>
            </div>
          </div>
        </section>

        <nav class="mg-hub-filters" aria-label="Oyun kategorileri">
          ${visibleCategories
            .map(
              (c) => `
              <button
                type="button"
                class="mg-hub-filter-pill ${currentCategory === c.id ? 'is-active' : ''}"
                data-mg-cat="${c.id}"
              >
                <span>${c.label}</span>
                <span class="mg-hub-filter-count">${countFor(c.id)}</span>
              </button>
            `
            )
            .join('')}
        </nav>

        <section class="mg-hub-list" id="mg-hub-list" aria-label="Mini oyun listesi">
          ${renderCardsHtml(currentCategory)}
        </section>
      </div>
    </main>
  `;

  function bindCardClicks() {
    container.querySelectorAll('[data-mg-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        handlers.onSelectGame?.(btn.dataset.mgId, currentCategory);
      });
    });
  }

  bindCardClicks();

  const secretTrigger = container.querySelector('#mg-hub-secret-trigger');
  if (secretTrigger && typeof handlers.onUnlockSecretCasino === 'function') {
    let secretTapCount = 0;
    let secretLastTapAt = 0;
    secretTrigger.addEventListener('click', () => {
      const now = Date.now();
      if (now - secretLastTapAt > 2000) {
        secretTapCount = 0;
      }
      secretLastTapAt = now;
      secretTapCount += 1;
      if (secretTapCount >= 5) {
        secretTapCount = 0;
        handlers.onUnlockSecretCasino();
      }
    });
  }

  container.querySelector('#mg-hub-back')?.addEventListener('click', () => {
    handlers.onBackToHome?.();
  });

  const soundBtn = container.querySelector('#mg-hub-sound');
  let isSoundOn = Boolean(soundEnabled);
  soundBtn?.addEventListener('click', () => {
    isSoundOn = !isSoundOn;
    handlers.onToggleSound?.();
    soundBtn.innerHTML = isSoundOn ? ICONS.soundOn : ICONS.soundOff;
    soundBtn.setAttribute('aria-label', isSoundOn ? 'Sesi kapat' : 'Sesi aç');
  });

  container.querySelectorAll('[data-mg-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentCategory = btn.dataset.mgCat || 'all';
      container.querySelectorAll('[data-mg-cat]').forEach((b) => {
        b.classList.toggle('is-active', b.dataset.mgCat === currentCategory);
      });
      const listEl = container.querySelector('#mg-hub-list');
      if (listEl) {
        listEl.innerHTML = renderCardsHtml(currentCategory);
        bindCardClicks();
      }
    });
  });
}

export function renderMiniGameStage(
  container,
  { game, sound = null, soundEnabled = true, playerName = 'Oyuncu 1' } = {},
  handlers = {}
) {
  disposeActiveStage();
  if (!game) return () => {};

  const accent = escapeHtml(game.accent || '#e2ac49');
  const rulesList = Array.isArray(game.rules) ? game.rules : [];

  container.innerHTML = `
    <main class="screen screen-fixed mg-stage-screen" id="mg-stage-screen" style="--mg-accent: ${accent};">
      <header class="mg-stage-topbar">
        <button type="button" class="mg-stage-icon-btn" id="mg-stage-back" aria-label="Mini oyunlara dön">
          ${ICONS.back}
        </button>
        <div class="mg-stage-title-group">
          <div class="mg-stage-game-emblem">${game.iconSvg || ICONS.gamepad}</div>
          <h1 class="mg-stage-title">${escapeHtml(game.title)}</h1>
        </div>
        <div class="mg-stage-actions">
          <button type="button" class="mg-stage-icon-btn mg-stage-rules-btn" id="mg-stage-rules" aria-label="Oyun kuralları" title="Kurallar">?</button>
          <button
            type="button"
            class="mg-stage-icon-btn"
            id="mg-stage-sound"
            aria-label="${soundEnabled ? 'Sesi kapat' : 'Sesi aç'}"
          >
            ${soundEnabled ? ICONS.soundOn : ICONS.soundOff}
          </button>
        </div>
      </header>

      <div class="mg-stage-mount" id="mg-stage-mount"></div>

      <div class="mg-stage-modal-backdrop hidden" id="mg-stage-rules-modal" role="dialog" aria-modal="true">
        <div class="mg-stage-modal">
          <div class="mg-stage-modal-head">
            <div class="mg-stage-modal-brand">
              <div class="mg-stage-modal-icon">${game.iconSvg || ICONS.gamepad}</div>
              <div class="mg-stage-modal-titles">
                <h2 class="mg-stage-modal-title">${escapeHtml(game.title)}</h2>
                <p class="mg-stage-modal-sub">${escapeHtml(game.subtitle || '')}</p>
              </div>
            </div>
            <button type="button" class="mg-stage-icon-btn" id="mg-stage-rules-close" aria-label="Kapat">
              ${ICONS.close}
            </button>
          </div>
          <div class="mg-stage-modal-body">
            <div class="mg-stage-fair-strip">
              ${ICONS.shield}
              <span>Tamamen Adil Oyun · Gizli İpucu Yok</span>
            </div>
            <ul class="mg-stage-rules-list">
              ${rulesList
                .map(
                  (r, idx) => `
                    <li class="mg-stage-rule-item">
                      <span class="mg-stage-rule-bullet">${idx + 1}</span>
                      <span>${escapeHtml(r)}</span>
                    </li>
                  `
                )
                .join('')}
            </ul>
            <div class="mg-stage-modal-stats" id="mg-stage-modal-stats"></div>
          </div>
          <div class="mg-stage-modal-foot">
            <button type="button" class="mg-stage-modal-ok" id="mg-stage-rules-ok">Anladım</button>
          </div>
        </div>
      </div>
    </main>
  `;

  const mountEl = container.querySelector('#mg-stage-mount');
  const rulesModal = container.querySelector('#mg-stage-rules-modal');
  const modalStatsEl = container.querySelector('#mg-stage-modal-stats');

  function toggleRulesModal(show) {
    if (!rulesModal) return;
    if (show && modalStatsEl) {
      const s = getMiniGameStats(game.id);
      modalStatsEl.textContent =
        s.played > 0
          ? `Senin İstatistiğin: ${s.played} Maç · ${s.wins} Galibiyet · En İyi Seri ${s.bestStreak}`
          : 'Bu oyunda henüz kayıtlı maçın yok.';
    }
    rulesModal.classList.toggle('hidden', !show);
  }

  container.querySelector('#mg-stage-back')?.addEventListener('click', () => {
    disposeActiveStage();
    handlers.onBackToHub?.();
  });

  container.querySelector('#mg-stage-rules')?.addEventListener('click', () => toggleRulesModal(true));
  container.querySelector('#mg-stage-rules-close')?.addEventListener('click', () => toggleRulesModal(false));
  container.querySelector('#mg-stage-rules-ok')?.addEventListener('click', () => toggleRulesModal(false));
  rulesModal?.addEventListener('click', (e) => {
    if (e.target === rulesModal) toggleRulesModal(false);
  });

  const soundBtn = container.querySelector('#mg-stage-sound');
  let isSoundOn = Boolean(soundEnabled);
  soundBtn?.addEventListener('click', () => {
    isSoundOn = !isSoundOn;
    handlers.onToggleSound?.();
    soundBtn.innerHTML = isSoundOn ? ICONS.soundOn : ICONS.soundOff;
    soundBtn.setAttribute('aria-label', isSoundOn ? 'Sesi kapat' : 'Sesi aç');
  });

  let gameCleanup = null;
  if (mountEl && typeof game.mount === 'function') {
    gameCleanup = game.mount(mountEl, {
      sound,
      playerName: String(playerName || 'Oyuncu 1').trim() || 'Oyuncu 1',
      recordResult: (ev) => recordMiniGameResult(game.id, ev),
      getStats: () => getMiniGameStats(game.id),
    });
  }

  activeStageCleanup = () => {
    if (typeof gameCleanup === 'function') {
      gameCleanup();
    }
  };

  return disposeActiveStage;
}
