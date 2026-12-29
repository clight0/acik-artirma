import {
  canPlayerAffordAnyBid,
  evaluateBid,
  getNextBidAmounts,
  getReserveLock,
  isDualLandscapeMode,
  isMaxPositionReached,
  isPlayerDone,
  isQuadTabletopMode,
  MAX_HUMAN_PASSES,
} from '../game/engine.js';
import { fetchMarvelWikiFallback, fetchPlayerPortrait } from '../services/sportsdb.js';
import {
  escapeHtml,
  formatStepLabel,
  formatTL,
  getTierInfo,
  ICONS,
  renderItemArtwork,
} from './icons.js';

let currentRenderedLotRound = -1;
let currentLayoutKind = null; // 'quad' | 'dual-portrait' | 'dual' | 'standard'
let latestState = null;
let latestHandlers = null;

export function resetAuctionViewCache() {
  currentRenderedLotRound = -1;
  currentLayoutKind = null;
  latestState = null;
  latestHandlers = null;
}

function getPlayerSpent(player) {
  if (typeof player.spent === 'number') return player.spent;
  return player.squad.reduce((acc, p) => acc + (p.paid || 0), 0);
}

function isAllHumanGame(state) {
  return Boolean(state?.players?.length && state.players.every((p) => p.isHuman));
}

function getStatusInfo(state, player, lock) {
  const isLeading = state.highestBidderId === player.id;
  const isPassed = state.passedIds.includes(player.id);
  const isSquadFull = lock.slotsLeft === 0;
  const outOfFunds = !lock.unlimited && !canPlayerAffordAnyBid(player, state.pack);

  if (isSquadFull) {
    return { cls: 'ok', html: `${ICONS.check} Kadro Tamam` };
  }
  if (outOfFunds) {
    return { cls: '', html: 'Bedelsiz sıra' };
  }
  if (isLeading) {
    return { cls: 'lead', html: 'En yüksek pey' };
  }
  if (lock.mustBuyGKNow && state.currentLot?.pos !== 'KL') {
    return { cls: 'gk-warn', html: 'KL gerekli!' };
  }
  if (state.currentLot && isMaxPositionReached(player, state.currentLot.pos, state.pack)) {
    const cap = state.pack.maxSlots?.[state.currentLot.pos];
    return { cls: '', html: `Max ${cap} ${state.currentLot.pos}` };
  }
  if (isPassed) {
    return { cls: '', html: 'Pas geçti' };
  }
  if (lock.unlimited) {
    return { cls: 'unlimited', html: '∞ Limitsiz' };
  }
  if (state.highestBidderId && state.highestBidderId !== player.id) {
    const minRequired = getNextBidAmounts(state).small;
    if ((player.balance ?? 0) + 0.0001 < minRequired) {
      return { cls: '', html: `En az ${minRequired.toFixed(2)}` };
    }
  }
  return { cls: 'ok', html: 'Hazır' };
}

function getModePillText(pack) {
  if (pack.unlimitedBudget) {
    return pack.noTimeLimit
      ? 'Süre &amp; Bütçe Limitsiz'
      : `Bütçe Limitsiz · ${pack.roundSeconds}sn`;
  }
  return pack.noTimeLimit
    ? `${pack.startingBudget.toFixed(0)} TL Limit · Süresiz`
    : `${pack.startingBudget.toFixed(0)} TL · ${pack.roundSeconds}sn`;
}

export function resolveAuctionLayoutKind(mode, config) {
  if (isQuadTabletopMode(mode)) return 'quad';
  if (isDualLandscapeMode(mode)) {
    return config?.local2Layout === 'portrait' ? 'dual-portrait' : 'dual';
  }
  return 'standard';
}

export function renderAuctionView(container, state, config, handlers) {
  latestState = state;
  latestHandlers = handlers;

  const layoutKind = resolveAuctionLayoutKind(state.mode, config);

  if (layoutKind === 'quad') {
    ensureQuadShell(container, state, layoutKind);
    updateTabletopHeader(container, state);
    if (currentRenderedLotRound !== state.roundNumber && state.currentLot) {
      renderTabletopMirrorCard(container, state);
      currentRenderedLotRound = state.roundNumber;
    }
    updateLotStamp(container, state);
    updateBidDisplay(container, state);
    updateMultiPanels(container, state);
    return;
  }

  if (layoutKind === 'dual-portrait') {
    ensureDualPortraitShell(container, state, layoutKind);
    updateTabletopHeader(container, state);
    if (currentRenderedLotRound !== state.roundNumber && state.currentLot) {
      renderTabletopMirrorCard(container, state);
      currentRenderedLotRound = state.roundNumber;
    }
    updateLotStamp(container, state);
    updateBidDisplay(container, state);
    updateMultiPanels(container, state);
    return;
  }

  if (layoutKind === 'dual') {
    ensureDualShell(container, state, layoutKind);
    updateTabletopHeader(container, state);
    if (currentRenderedLotRound !== state.roundNumber && state.currentLot) {
      renderLotCard(container, state);
      currentRenderedLotRound = state.roundNumber;
    }
    updateLotStamp(container, state);
    updateBidDisplay(container, state);
    updateMultiPanels(container, state);
    return;
  }

  ensureStandardShell(container, state, layoutKind);
  updateStandardHeader(container, state);
  updatePlayersStrip(container, state);
  if (currentRenderedLotRound !== state.roundNumber && state.currentLot) {
    renderLotCard(container, state);
    currentRenderedLotRound = state.roundNumber;
  }
  updateLotStamp(container, state);
  updateTimerUI(container, state);
  updateBidDisplay(container, state);
  updateStandardDock(container, state);
}

/* ==========================================
   ORTAK ÇOKLU PANEL YAPICI (2'Lİ & 4'LÜ MASA)
   ========================================== */
function buildPlayerPanelHtml(player, pack, { extraClass = '', flipped = false, compact = false } = {}) {
  const initialMetric = pack.unlimitedBudget
    ? 'Harcanan: <strong>0.00 TL</strong>'
    : `Bakiye: <strong>${formatTL(pack.startingBudget)}</strong>`;
  const initialStatus = pack.unlimitedBudget ? '∞ Limitsiz' : 'Hazır';

  return `
    <aside
      class="dual-panel ${extraClass} ${flipped ? 'is-flipped' : ''} ${compact ? 'is-compact' : ''}"
      data-dual-panel="${escapeHtml(player.id)}"
      aria-label="${escapeHtml(player.name)} teklif paneli"
    >
      <div class="dual-panel-head">
        <div class="dual-player-row">
          <span class="dual-player-name-wrap">
            <span class="chip-dot" style="background:${escapeHtml(player.color)}"></span>
            <span class="dual-player-name" data-dp-name>${escapeHtml(player.name)}</span>
          </span>
          <span class="dual-squad-count display-num" data-dp-squad>0/${pack.squadSize}</span>
        </div>
        <div class="dual-player-meta">
          <span class="dual-spent" data-dp-spent>${initialMetric}</span>
          <span class="chip-status" data-dp-status>${initialStatus}</span>
        </div>
      </div>

      <div class="dual-quick-grid" data-dp-quick-grid>
        ${[0, 1, 2, 3]
          .map(
            (idx) => `
          <button
            type="button"
            class="dual-quick-btn ${idx >= 2 ? 'is-major' : ''}"
            data-dual-bid-idx="${idx}"
            data-dual-player="${escapeHtml(player.id)}"
          >
            <span class="dq-step" data-dq-step>--</span>
            <span class="dq-total" data-dq-total></span>
          </button>
        `
          )
          .join('')}
      </div>

      <div class="dual-bottom-actions" data-dp-bottom-actions>
        <button
          type="button"
          class="bid-btn bid-btn-pass dual-pass-btn"
          data-dual-pass="${escapeHtml(player.id)}"
        >
          <span class="bid-btn-step">PAS</span>
          <span class="bid-btn-sub" data-dp-pass-sub>Turu bırak</span>
        </button>
        <button
          type="button"
          class="bid-btn bid-btn-sell dual-sell-btn"
          data-dual-sell="${escapeHtml(player.id)}"
        >
          <span class="bid-btn-step">${ICONS.gavel}<span>SAT</span></span>
          <span class="bid-btn-sub" data-dp-sell-sub>Teklif yok</span>
        </button>
      </div>
    </aside>
  `;
}

function bindMultiPanelListeners(container) {
  container.querySelector('#auction-back-btn')?.addEventListener('click', () => latestHandlers?.onExit());
  container.querySelector('#auction-squad-btn')?.addEventListener('click', () => latestHandlers?.onOpenSquad());
  container.querySelector('#hammer-sell-btn')?.addEventListener('click', () => latestHandlers?.onHammerSell?.());

  container.querySelectorAll('[data-dual-bid-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!latestState || !latestHandlers) return;
      const pid = btn.dataset.dualPlayer;
      const amount = Number(btn.dataset.bidAmount);
      const step = Number(btn.dataset.bidStep);
      if (!Number.isFinite(amount) || amount <= 0) return;
      latestHandlers.onBid(pid, amount, step >= 1);
    });
  });

  container.querySelectorAll('[data-dual-pass]').forEach((btn) => {
    btn.addEventListener('click', () => {
      latestHandlers?.onPass(btn.dataset.dualPass);
    });
  });

  container.querySelectorAll('[data-dual-sell]').forEach((btn) => {
    btn.addEventListener('click', () => {
      latestHandlers?.onHammerSell?.();
    });
  });
}

function updateTabletopHeader(container, state) {
  const title = container.querySelector('#auction-round-title');
  if (title) {
    title.textContent = state.phase === 'paused' ? 'Duraklatıldı' : `Tur #${state.roundNumber}`;
  }
  const hammerBtn = container.querySelector('#hammer-sell-btn');
  if (hammerBtn) {
    const canSell =
      isAllHumanGame(state) && state.phase === 'bidding' && Boolean(state.highestBidderId);
    hammerBtn.classList.toggle('hidden', !canSell);
  }
}

function updateMultiPanels(container, state) {
  const isOpening = !state.highestBidderId || state.currentBid <= 0;
  const { quickOptions } = getNextBidAmounts(state);

  state.players.forEach((player) => {
    const panel = container.querySelector(`[data-dual-panel="${player.id}"]`);
    if (!panel) return;

    const lock = getReserveLock(player, state.pack);
    const isLeading = state.highestBidderId === player.id;
    const isPassed = state.passedIds.includes(player.id);
    const isDone = isPlayerDone(player, state.pack);

    panel.classList.toggle('is-leading', isLeading);
    panel.classList.toggle('is-passed', isPassed && !isDone);
    panel.classList.toggle('is-done', isDone);
    panel.style.setProperty('--player-accent', player.color);

    const nameEl = panel.querySelector('[data-dp-name]');
    const squadEl = panel.querySelector('[data-dp-squad]');
    const spentEl = panel.querySelector('[data-dp-spent]');
    const statusEl = panel.querySelector('[data-dp-status]');

    if (nameEl) nameEl.textContent = player.name;
    if (squadEl) squadEl.textContent = `${player.squad.length}/${state.pack.squadSize}`;
    if (spentEl) {
      const spent = getPlayerSpent(player);
      spentEl.innerHTML = state.pack.unlimitedBudget
        ? `Harcanan: <strong>${formatTL(spent)}</strong>`
        : `Bakiye: <strong>${formatTL(player.balance ?? 0)}</strong>`;
    }
    if (statusEl) {
      const info = getStatusInfo(state, player, lock);
      statusEl.className = `chip-status ${info.cls}`;
      statusEl.innerHTML = info.html;
    }

    panel.querySelectorAll('[data-dual-bid-idx]').forEach((btn) => {
      const idx = Number(btn.dataset.dualBidIdx);
      const opt = quickOptions[idx];
      if (!opt) return;
      const check = evaluateBid(state, player, opt.amount);
      btn.disabled = !check.allowed;
      btn.dataset.bidAmount = String(opt.amount);
      btn.dataset.bidStep = String(opt.step);

      const stepEl = btn.querySelector('[data-dq-step]');
      const totalEl = btn.querySelector('[data-dq-total]');
      if (stepEl) stepEl.textContent = formatStepLabel(opt.step, isOpening);
      if (totalEl) {
        totalEl.textContent = check.allowed
          ? isOpening
            ? 'Açılış'
            : `→ ${formatTL(opt.amount)}`
          : check.reason;
      }
    });

    const bottomActions = panel.querySelector('[data-dp-bottom-actions]');
    const passBtn = panel.querySelector(`[data-dual-pass="${player.id}"]`);
    const passStep = passBtn?.querySelector('.bid-btn-step');
    const passSub = panel.querySelector('[data-dp-pass-sub]');
    const sellBtn = panel.querySelector(`[data-dual-sell="${player.id}"]`);
    const sellSub = panel.querySelector('[data-dp-sell-sub]');
    const outOfFunds = !lock.unlimited && !canPlayerAffordAnyBid(player, state.pack);
    const maxPos = Boolean(
      state.currentLot && isMaxPositionReached(player, state.currentLot.pos, state.pack)
    );
    const passesLeft = typeof player.passesLeft === 'number' ? player.passesLeft : MAX_HUMAN_PASSES;
    const noPassesLeft = player.isHuman && passesLeft <= 0;
    const canSell = state.phase === 'bidding' && Boolean(state.highestBidderId);
    const canPass =
      state.phase === 'bidding' &&
      !isLeading &&
      !isPassed &&
      !isDone &&
      !outOfFunds &&
      !maxPos &&
      !noPassesLeft;

    if (bottomActions) {
      bottomActions.classList.toggle('is-single', noPassesLeft);
    }

    if (passBtn) {
      passBtn.classList.toggle('hidden', noPassesLeft);
      passBtn.disabled = !canPass;
    }
    if (passStep) {
      passStep.textContent = player.isHuman ? `PAS (${passesLeft}/${MAX_HUMAN_PASSES})` : 'PAS';
    }
    if (passSub) {
      passSub.textContent = isLeading
        ? 'Lider'
        : isDone
          ? 'Tamam'
          : outOfFunds
            ? 'Bedelsiz'
            : maxPos
              ? 'Dolu'
              : isPassed
                ? 'Geçildi'
                : 'Turu bırak';
    }

    if (sellBtn) {
      sellBtn.classList.toggle('is-big-sell', noPassesLeft);
      sellBtn.disabled = !canSell;
    }
    if (sellSub) {
      const leader = state.players.find((p) => p.id === state.highestBidderId);
      sellSub.textContent = canSell
        ? `${leader ? leader.name : 'Lider'} · ${formatTL(state.currentBid)}`
        : 'Teklif yok';
    }
  });
}

/* ==========================================
   4 KİŞİLİK YATAY MASA DÜZENİ (QUAD TABLETOP)
   Sol üst: Oyuncu 2 (180°) | Sol alt: Oyuncu 3
   Orta: Çift yönlü kart (Üst 180° + Alt 0°)
   Sağ üst: Oyuncu 1 (180°) | Sağ alt: Oyuncu 4
   ========================================== */
function ensureQuadShell(container, state, layoutKind) {
  if (currentLayoutKind === layoutKind && container.querySelector('#quad-auction-screen')) {
    return;
  }
  currentLayoutKind = layoutKind;
  currentRenderedLotRound = -1;

  const p1 = state.players[0]; // Sağ üst (180°)
  const p2 = state.players[1]; // Sol üst (180°)
  const p3 = state.players[2]; // Sol alt (0°)
  const p4 = state.players[3]; // Sağ alt (0°)

  container.innerHTML = `
    <main class="screen screen-fixed auction-screen quad-auction-screen" id="quad-auction-screen">
      <header class="dual-header quad-header">
        <button type="button" id="auction-back-btn" class="icon-btn icon-btn-sm" aria-label="Ana ekran">
          ${ICONS.back}
        </button>
        <div class="dual-header-center">
          <div class="dual-header-title">
            <span id="auction-round-title">Tur #1</span>
            <span class="dual-mode-pill">${getModePillText(state.pack)}</span>
          </div>
          <div class="dual-feed-line" id="auction-feed"></div>
        </div>
        <div class="dual-header-actions">
          <button type="button" id="hammer-sell-btn" class="btn-hammer hidden" aria-label="Mevcut peye sat" title="Sat">
            ${ICONS.gavel}
            <span>Sat</span>
          </button>
          <button type="button" id="auction-squad-btn" class="icon-btn icon-btn-sm" aria-label="Kadroyu gör" title="Kadro">
            ${ICONS.pitch}
          </button>
        </div>
      </header>

      <section class="quad-arena" aria-label="Dört kişilik masa üstü açık artırma sahnesi">
        <div class="quad-col quad-col-left">
          ${buildPlayerPanelHtml(p2, state.pack, { extraClass: 'quad-panel', flipped: true, compact: true })}
          ${buildPlayerPanelHtml(p3, state.pack, { extraClass: 'quad-panel', flipped: false, compact: true })}
        </div>

        <section class="quad-center" aria-label="Çift yönlü aktif oyuncu kartı ve güncel pey">
          <div id="lot-card-slot" class="tabletop-mirror-slot"></div>
          <div class="dual-bid-bar quad-bid-bar" id="bid-timer-panel">
            <span class="bid-label">Güncel Pey</span>
            <span class="bid-value display-num" id="bid-value">Açılış</span>
            <span class="bid-leader-pill" id="bid-leader-pill">Teklif yok</span>
          </div>
        </section>

        <div class="quad-col quad-col-right">
          ${buildPlayerPanelHtml(p1, state.pack, { extraClass: 'quad-panel', flipped: true, compact: true })}
          ${buildPlayerPanelHtml(p4, state.pack, { extraClass: 'quad-panel', flipped: false, compact: true })}
        </div>
      </section>

      <div class="quad-rotate-overlay" id="quad-rotate-overlay" role="dialog" aria-label="Yatay ekran önerisi">
        <div class="quad-rotate-card">
          <h3>Yatay Ekran Gerekli</h3>
          <p>4'lü Aynı Cihaz modu en iyi yatay ekranda oynanır. Telefonunu yan çevirerek tüm oyuncu panellerini rahatça görebilirsin.</p>
          <div class="quad-rotate-actions">
            <button type="button" id="quad-rotate-home-btn" class="btn-secondary">Ana Ekran</button>
            <button type="button" id="quad-rotate-continue-btn" class="btn-primary">Yine de Devam Et</button>
          </div>
        </div>
      </div>
    </main>
  `;

  bindMultiPanelListeners(container);
  container.querySelector('#quad-rotate-home-btn')?.addEventListener('click', () => latestHandlers?.onExit());
  container.querySelector('#quad-rotate-continue-btn')?.addEventListener('click', () => {
    container.querySelector('#quad-rotate-overlay')?.classList.add('is-dismissed');
  });
}

/* ==========================================
   2 KİŞİLİK DİKEY KARŞILIKLI MASA DÜZENİ (1v1 PORTRAIT)
   Üst: Oyuncu 2 (180°) | Orta: Çift yönlü kart | Alt: Oyuncu 1 (0°)
   ========================================== */
function ensureDualPortraitShell(container, state, layoutKind) {
  if (currentLayoutKind === layoutKind && container.querySelector('#dual-portrait-screen')) {
    return;
  }
  currentLayoutKind = layoutKind;
  currentRenderedLotRound = -1;

  const p1 = state.players[0]; // Alt (0°)
  const p2 = state.players[1]; // Üst (180°)

  container.innerHTML = `
    <main class="screen screen-fixed auction-screen dual-portrait-screen" id="dual-portrait-screen">
      <div class="dp-top-zone">
        ${buildPlayerPanelHtml(p2, state.pack, { extraClass: 'dp-panel', flipped: true, compact: true })}
      </div>

      <section class="dp-center-zone" aria-label="Çift yönlü oyuncu kartı ve kontroller">
        <div class="dp-utility-bar">
          <button type="button" id="auction-back-btn" class="icon-btn icon-btn-sm" aria-label="Ana ekran">
            ${ICONS.back}
          </button>
          <div class="dp-utility-meta">
            <span id="auction-round-title" class="dp-round-title">Tur #1</span>
            <span class="dp-feed-mini" id="auction-feed"></span>
          </div>
          <div class="dual-header-actions">
            <button type="button" id="hammer-sell-btn" class="btn-hammer hidden" aria-label="Mevcut peye sat" title="Sat">
              ${ICONS.gavel}
              <span>Sat</span>
            </button>
            <button type="button" id="auction-squad-btn" class="icon-btn icon-btn-sm" aria-label="Kadroyu gör" title="Kadro">
              ${ICONS.pitch}
            </button>
          </div>
        </div>

        <div id="lot-card-slot" class="tabletop-mirror-slot dp-mirror-slot"></div>
      </section>

      <div class="dp-bottom-zone">
        ${buildPlayerPanelHtml(p1, state.pack, { extraClass: 'dp-panel', flipped: false, compact: true })}
      </div>
    </main>
  `;

  bindMultiPanelListeners(container);
}

/* ==========================================
   2 KİŞİLİK YATAY (LANDSCAPE) DÜZENİ
   Sol: Oyuncu 1 | Orta: Kart & Fotoğraf | Sağ: Oyuncu 2
   ========================================== */
function ensureDualShell(container, state, layoutKind) {
  if (currentLayoutKind === layoutKind && container.querySelector('#dual-auction-screen')) {
    return;
  }
  currentLayoutKind = layoutKind;
  currentRenderedLotRound = -1;

  const p1 = state.players[0];
  const p2 = state.players[1];

  container.innerHTML = `
    <main class="screen screen-fixed auction-screen dual-auction-screen" id="dual-auction-screen">
      <header class="dual-header">
        <button type="button" id="auction-back-btn" class="icon-btn icon-btn-sm" aria-label="Ana ekran">
          ${ICONS.back}
        </button>
        <div class="dual-header-center">
          <div class="dual-header-title">
            <span id="auction-round-title">Tur #1</span>
            <span class="dual-mode-pill">${getModePillText(state.pack)}</span>
          </div>
          <div class="dual-feed-line" id="auction-feed"></div>
        </div>
        <div class="dual-header-actions">
          <button type="button" id="hammer-sell-btn" class="btn-hammer hidden" aria-label="Mevcut peye sat" title="Sat">
            ${ICONS.gavel}
            <span>Sat</span>
          </button>
          <button type="button" id="auction-squad-btn" class="icon-btn icon-btn-sm" aria-label="Kadroyu gör" title="Kadro">
            ${ICONS.pitch}
          </button>
        </div>
      </header>

      <section class="dual-arena" aria-label="İki kişilik yatay açık artırma sahnesi">
        ${buildPlayerPanelHtml(p1, state.pack, { extraClass: 'dual-panel-left' })}

        <section class="dual-center" aria-label="Aktif oyuncu kartı ve güncel pey">
          <div id="lot-card-slot" class="dual-lot-slot"></div>
          <div class="dual-bid-bar" id="bid-timer-panel">
            <span class="bid-label">Güncel Pey</span>
            <span class="bid-value display-num" id="bid-value">Açılış</span>
            <span class="bid-leader-pill" id="bid-leader-pill">Teklif yok</span>
          </div>
        </section>

        ${buildPlayerPanelHtml(p2, state.pack, { extraClass: 'dual-panel-right' })}
      </section>
    </main>
  `;

  bindMultiPanelListeners(container);
}

/* ==========================================
   STANDART / DİKEY DÜZEN (Bot Karşı & 4'lü Masa)
   ========================================== */
function ensureStandardShell(container, state, layoutKind) {
  if (currentLayoutKind === layoutKind && container.querySelector('#auction-screen')) {
    return;
  }
  currentLayoutKind = layoutKind;
  currentRenderedLotRound = -1;

  container.innerHTML = `
    <main class="screen screen-fixed auction-screen" id="auction-screen">
      <header class="auction-header">
        <button type="button" id="auction-back-btn" class="icon-btn" aria-label="Ana ekran">
          ${ICONS.back}
        </button>
        <div class="auction-round-meta">
          <div class="auction-round-kicker" id="auction-kicker">Açık Artırma · Futbol</div>
          <div class="auction-round-title" id="auction-round-title">Tur #1</div>
        </div>
        <button type="button" id="hammer-sell-btn" class="btn-hammer hidden" aria-label="Mevcut peye sat" title="Sat">
          ${ICONS.gavel}
          <span>Sat</span>
        </button>
        <button type="button" id="auction-squad-btn" class="icon-btn" aria-label="Kadroyu gör" title="Kadro">
          ${ICONS.pitch}
        </button>
      </header>

      <section class="players-strip cols-${state.players.length}" id="players-strip" aria-label="Oyuncu durumları ve kadro sayacı"></section>

      <section class="stage-area" aria-label="Aktif açık artırma kartı">
        <div id="lot-card-slot" style="flex:1;min-height:0;display:flex;flex-direction:column;"></div>

        <div class="bid-timer-panel" id="bid-timer-panel">
          <div class="bid-summary-row">
            <div class="bid-current-wrap">
              <span class="bid-label">Güncel Pey</span>
              <span class="bid-value display-num" id="bid-value">Açılış</span>
              <span class="bid-leader-pill" id="bid-leader-pill">Teklif yok</span>
            </div>
            <div class="timer-number display-num" id="timer-number">${state.pack.noTimeLimit ? '∞' : '10.0'}</div>
          </div>
          ${
            state.pack.noTimeLimit
              ? `<div class="unlimited-meta-bar">${state.pack.unlimitedBudget ? 'Süre &amp; bütçe kısıtlaması yok' : `Süre kısıtlaması yok · ${state.pack.startingBudget.toFixed(0)} TL bütçe limiti`}</div>`
              : `<div class="timer-track"><div class="timer-fill" id="timer-fill"></div></div>`
          }
        </div>
      </section>

      <div class="feed-line" id="auction-feed"></div>

      <section class="action-dock" id="action-dock" aria-label="Teklif verme kontrolleri">
        <div id="dock-dynamic-top"></div>
        <div id="dock-controls" class="std-controls-wrap">
          <div class="std-quick-grid" id="std-quick-grid">
            ${[0, 1, 2, 3]
              .map(
                (idx) => `
              <button
                type="button"
                class="bid-btn std-quick-btn ${idx >= 2 ? 'bid-btn-big' : 'bid-btn-small'}"
                data-std-bid-idx="${idx}"
              >
                <span class="bid-btn-step" data-sq-step>--</span>
                <span class="bid-btn-sub" data-sq-total></span>
              </button>
            `
              )
              .join('')}
          </div>

          <div class="std-bottom-actions" id="std-bottom-actions">
            <button type="button" id="pass-btn" class="bid-btn bid-btn-pass">
              <span class="bid-btn-step" id="pass-btn-step">PAS (${MAX_HUMAN_PASSES}/${MAX_HUMAN_PASSES})</span>
              <span class="bid-btn-sub" id="pass-btn-sub">Turu bırak</span>
            </button>
            <button type="button" id="sell-btn" class="bid-btn bid-btn-sell">
              <span class="bid-btn-step">${ICONS.gavel}<span>SAT</span></span>
              <span class="bid-btn-sub" id="sell-btn-sub">Teklif yok</span>
            </button>
          </div>
        </div>
        <div id="dock-fast-forward" class="hidden"></div>
      </section>
    </main>
  `;

  container.querySelector('#auction-back-btn')?.addEventListener('click', () => latestHandlers?.onExit());
  container.querySelector('#auction-squad-btn')?.addEventListener('click', () => latestHandlers?.onOpenSquad());
  container.querySelector('#hammer-sell-btn')?.addEventListener('click', () => latestHandlers?.onHammerSell?.());
  container.querySelector('#sell-btn')?.addEventListener('click', () => latestHandlers?.onHammerSell?.());

  container.querySelectorAll('[data-std-bid-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!latestState || !latestHandlers) return;
      const activePlayer = getActiveHuman(latestState);
      const amount = Number(btn.dataset.bidAmount);
      const step = Number(btn.dataset.bidStep);
      if (!Number.isFinite(amount) || amount <= 0) return;
      latestHandlers.onBid(activePlayer.id, amount, step >= 1);
    });
  });

  container.querySelector('#pass-btn')?.addEventListener('click', () => {
    if (!latestState || !latestHandlers) return;
    const activePlayer = getActiveHuman(latestState);
    latestHandlers.onPass(activePlayer.id);
  });
}

function getActiveHuman(state) {
  const humans = state.players.filter((p) => p.isHuman);
  return humans.find((h) => h.id === state.activeHumanId) || humans[0] || state.players[0];
}

function updateStandardHeader(container, state) {
  const kicker = container.querySelector('#auction-kicker');
  const title = container.querySelector('#auction-round-title');
  const hammerBtn = container.querySelector('#hammer-sell-btn');
  if (kicker) {
    kicker.textContent =
      state.pack.matchType === 'battle'
        ? `Açık Artırma · ${state.pack.name} (Marvel)`
        : `Açık Artırma · ${state.pack.name}`;
  }
  if (title) {
    title.textContent =
      state.phase === 'paused' ? 'Duraklatıldı' : `Tur #${state.roundNumber}`;
  }
  if (hammerBtn) {
    const canSell = state.phase === 'bidding' && Boolean(state.highestBidderId);
    hammerBtn.classList.toggle('hidden', !canSell);
  }
}

function updatePlayersStrip(container, state) {
  const strip = container.querySelector('#players-strip');
  if (!strip) return;

  strip.innerHTML = state.players
    .map((p) => {
      const lock = getReserveLock(p, state.pack);
      const isLeading = state.highestBidderId === p.id;
      const isPassed = state.passedIds.includes(p.id);
      const isDone = isPlayerDone(p, state.pack);
      const isFocused = state.mode.humans > 1 && p.id === state.activeHumanId;
      const status = getStatusInfo(state, p, lock);
      const spent = getPlayerSpent(p);
      const metricLabel = state.pack.unlimitedBudget
        ? `Harcanan ${spent.toFixed(2)}`
        : `${(p.balance ?? 0).toFixed(2)} TL`;

      return `
        <div
          class="player-chip ${isLeading ? 'leading' : ''} ${isPassed && !isDone ? 'passed' : ''} ${isDone ? 'done' : ''} ${isFocused ? 'active-focus' : ''}"
          data-player-id="${escapeHtml(p.id)}"
        >
          <div class="chip-top">
            <span class="chip-name-wrap">
              <span class="chip-dot" style="background:${escapeHtml(p.color)}"></span>
              <span class="chip-name">${escapeHtml(p.name)}</span>
            </span>
            <span class="chip-squad">${p.squad.length}/${state.pack.squadSize}</span>
          </div>
          <div class="chip-bottom">
            <span class="chip-balance">${metricLabel}</span>
            <span class="chip-status ${status.cls}">${status.html}</span>
          </div>
        </div>
      `;
    })
    .join('');
}

function updateStandardDock(container, state) {
  const topEl = container.querySelector('#dock-dynamic-top');
  const controlsEl = container.querySelector('#dock-controls');
  const ffEl = container.querySelector('#dock-fast-forward');
  if (!topEl || !controlsEl || !ffEl) return;

  const humans = state.players.filter((p) => p.isHuman);
  const allHumansOutOfPaidPlay = humans.every(
    (h) => isPlayerDone(h, state.pack) || !canPlayerAffordAnyBid(h, state.pack)
  );

  if (allHumansOutOfPaidPlay && state.players.some((p) => !isPlayerDone(p, state.pack))) {
    topEl.innerHTML = '';
    controlsEl.classList.add('hidden');
    ffEl.classList.remove('hidden');
    const finishedSquad = humans.every((h) => h.squad.length >= state.pack.squadSize);
    ffEl.innerHTML = `
      <div class="fast-forward-bar">
        <span>${finishedSquad ? 'Kadron hazır! Botlar tamamlıyor...' : 'Bakiyen bitti! Kalanlar yedeklerden tamamlanacak...'}</span>
        <button type="button" id="fast-forward-btn" class="btn-mini-gold">
          ${ICONS.fastForward}
          <span>Kalanı Bitir</span>
        </button>
      </div>
    `;
    ffEl.querySelector('#fast-forward-btn')?.addEventListener('click', () => latestHandlers?.onFastForward());
    return;
  }

  controlsEl.classList.remove('hidden');
  ffEl.classList.add('hidden');

  const activePlayer = getActiveHuman(state);
  const lock = getReserveLock(activePlayer, state.pack);
  const { quickOptions } = getNextBidAmounts(state);
  const isOpening = !state.highestBidderId || state.currentBid <= 0;

  const switcherHtml =
    humans.length > 1
      ? `
        <div class="human-switcher" role="tablist" aria-label="Sıradaki oyuncu">
          ${humans
            .map((h) => {
              const isAct = h.id === activePlayer.id;
              return `
                <button
                  type="button"
                  class="human-tab ${isAct ? 'active' : ''}"
                  data-switch-human="${escapeHtml(h.id)}"
                >
                  <span class="tab-dot" style="background:${escapeHtml(h.color)}"></span>
                  <span>${escapeHtml(h.name)}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      `
      : '';

  const maxPos = Boolean(
    state.currentLot && isMaxPositionReached(activePlayer, state.currentLot.pos, state.pack)
  );
  const lotPos = state.currentLot?.pos || '';
  const lotPosLabel = state.pack.positionLabels?.[lotPos] || lotPos;
  const lotPosCap = state.pack.maxSlots?.[lotPos] || 2;
  const infoText =
    lock.mustBuyGKNow && lotPos !== 'KL'
      ? `<span class="gk-alert">Son boş yer! Sadece KL (Kaleci) alabilirsin.</span>`
      : maxPos
        ? `<span class="gk-alert">${escapeHtml(lotPosLabel)} limiti doldu (En fazla ${lotPosCap} ${escapeHtml(lotPos)}).</span>`
        : lock.unlimited
          ? `<span>Kalan yer: <strong>${lock.slotsLeft}</strong></span><span>Bütçe: <strong>Limitsiz (∞)</strong></span>`
          : `<span>Kalan yer: <strong>${lock.slotsLeft}</strong></span><span>Bakiye: <strong>${formatTL(activePlayer.balance ?? 0)}</strong></span>`;

  topEl.innerHTML = `${switcherHtml}<div class="lock-info-bar">${infoText}</div>`;
  topEl.querySelectorAll('[data-switch-human]').forEach((btn) => {
    btn.addEventListener('click', () => latestHandlers?.onSwitchHuman(btn.dataset.switchHuman));
  });

  controlsEl.querySelectorAll('[data-std-bid-idx]').forEach((btn) => {
    const idx = Number(btn.dataset.stdBidIdx);
    const opt = quickOptions[idx];
    if (!opt) return;
    const check = evaluateBid(state, activePlayer, opt.amount);
    btn.disabled = !check.allowed;
    btn.dataset.bidAmount = String(opt.amount);
    btn.dataset.bidStep = String(opt.step);

    const stepEl = btn.querySelector('[data-sq-step]');
    const totalEl = btn.querySelector('[data-sq-total]');
    if (stepEl) stepEl.textContent = formatStepLabel(opt.step, isOpening);
    if (totalEl) {
      totalEl.textContent = check.allowed
        ? isOpening
          ? 'Açılış'
          : `→ ${opt.amount.toFixed(2)}`
        : check.reason;
    }
  });

  const passesLeft =
    typeof activePlayer.passesLeft === 'number' ? activePlayer.passesLeft : MAX_HUMAN_PASSES;
  const noPassesLeft = activePlayer.isHuman && passesLeft <= 0;

  const canPass =
    state.phase === 'bidding' &&
    state.highestBidderId !== activePlayer.id &&
    !state.passedIds.includes(activePlayer.id) &&
    !isPlayerDone(activePlayer, state.pack) &&
    !maxPos &&
    !noPassesLeft;

  const bottomActions = controlsEl.querySelector('#std-bottom-actions');
  if (bottomActions) {
    bottomActions.classList.toggle('is-single', noPassesLeft);
  }

  const passBtn = controlsEl.querySelector('#pass-btn');
  const passStep = controlsEl.querySelector('#pass-btn-step');
  const passSub = controlsEl.querySelector('#pass-btn-sub');
  if (passBtn) {
    passBtn.classList.toggle('hidden', noPassesLeft);
    passBtn.disabled = !canPass;
  }
  if (passStep) {
    passStep.textContent = `PAS (${passesLeft}/${MAX_HUMAN_PASSES})`;
  }
  if (passSub) {
    passSub.textContent = maxPos
      ? 'Limit dolu'
      : state.passedIds.includes(activePlayer.id)
        ? 'Geçildi'
        : `${passesLeft} hak kaldı`;
  }

  const canSell = state.phase === 'bidding' && Boolean(state.highestBidderId);
  const sellBtn = controlsEl.querySelector('#sell-btn');
  const sellSub = controlsEl.querySelector('#sell-btn-sub');
  if (sellBtn) {
    sellBtn.classList.toggle('is-big-sell', noPassesLeft);
    sellBtn.disabled = !canSell;
  }
  if (sellSub) {
    const leader = state.players.find((p) => p.id === state.highestBidderId);
    sellSub.textContent = canSell
      ? `${leader ? leader.name : 'Lider'} · ${formatTL(state.currentBid)}`
      : 'Teklif yok';
  }
}

function attachPortraitWithFallback(img, lot, portrait, isStillValid, onLoaded) {
  const primarySrc = portrait?.cutout || portrait?.thumb;
  if (!primarySrc) return;
  let stage = 0;

  img.onload = () => {
    if (!isStillValid()) return;
    onLoaded(stage === 0 ? portrait.source : stage === 1 ? 'Superhero Mirror' : 'Wikipedia', Boolean(portrait.cutout && stage === 0));
  };

  img.onerror = () => {
    if (!isStillValid()) return;
    if (stage === 0 && portrait.fallbackThumb) {
      stage = 1;
      img.src = portrait.fallbackThumb;
      return;
    }
    if (stage < 2 && lot.heroSlug) {
      stage = 2;
      fetchMarvelWikiFallback(lot).then((wiki) => {
        if (!isStillValid()) return;
        if (wiki?.thumb) {
          img.src = wiki.thumb;
        } else {
          img.remove();
        }
      });
      return;
    }
    img.remove();
  };

  img.src = primarySrc;
}

/* ==========================================
   ÇİFT YÖNLÜ MASA KARTI (ÜST 180° + ALT 0°)
   4'lü Masa ve 1v1 Dikey Karşılıklı Modlar İçin
   ========================================== */
function buildMirrorHalfHtml(lot, pack, tier, lotKey, flipped) {
  const isBattle = pack?.matchType === 'battle';
  return `
    <article class="tabletop-card tier-${tier.id} ${flipped ? 'is-flipped' : ''}" data-lot-key="${escapeHtml(lotKey)}">
      <div class="tt-visual-wrap" data-tt-visual>
        ${renderItemArtwork(lot, pack)}
        <img
          class="tt-portrait-img"
          data-tt-img
          alt="${escapeHtml(lot.name)}"
          loading="eager"
          decoding="async"
        />
      </div>

      <div class="tt-card-info">
        ${
          isBattle
            ? lot.tag
              ? `<div class="tt-top-line"><span class="tt-tier-tag">${escapeHtml(lot.tag)}</span></div>`
              : ''
            : `
        <div class="tt-top-line">
          <span class="tt-rating display-num">${lot.rating}</span>
          <span class="lot-pos-pill tt-pos pos-${escapeHtml(lot.pos)}">${escapeHtml(lot.pos)}</span>
          <span class="tt-tier-tag">${escapeHtml(tier.label)}</span>
        </div>
        `
        }
        <div class="tt-name">${escapeHtml(lot.name)}</div>
        <div class="tt-club">${escapeHtml(lot.club)} • ${escapeHtml(lot.flag)} ${escapeHtml(lot.country)}</div>
        <div class="tt-bid-row">
          <span class="tt-bid-val display-num" data-mirror-bid>Açılış</span>
          <span class="tt-bid-leader" data-mirror-leader>Teklif yok</span>
        </div>
      </div>

      <div class="tt-stamp-anchor" data-stamp-anchor></div>
    </article>
  `;
}

function prefetchUpcomingPortraits(state) {
  if (!state?.pack?.supportsLiveApi || !Array.isArray(state.pool)) return;
  state.pool.slice(0, 2).forEach((nextLot) => {
    if (nextLot) fetchPlayerPortrait(nextLot).catch(() => {});
  });
}

function renderTabletopMirrorCard(container, state) {
  const slot = container.querySelector('#lot-card-slot');
  const lot = state.currentLot;
  if (!slot || !lot) return;

  const tier = getTierInfo(lot.rating);
  const lotKey = `${state.roundNumber}-${lot.id}`;

  slot.innerHTML = `
    <div class="tabletop-mirror-wrap" id="active-lot-card" data-lot-key="${escapeHtml(lotKey)}">
      ${buildMirrorHalfHtml(lot, state.pack, tier, lotKey, true)}
      <div class="tabletop-mirror-divider" aria-hidden="true"></div>
      ${buildMirrorHalfHtml(lot, state.pack, tier, lotKey, false)}
    </div>
  `;

  if (state.pack.supportsLiveApi) {
    fetchPlayerPortrait(lot).then((portrait) => {
      const wrap = container.querySelector('#active-lot-card');
      if (!wrap || wrap.dataset.lotKey !== lotKey || !portrait) return;

      wrap.querySelectorAll('[data-tt-img]').forEach((img) => {
        const vWrap = img.closest('[data-tt-visual]');
        attachPortraitWithFallback(
          img,
          lot,
          portrait,
          () => wrap.dataset.lotKey === lotKey,
          (_source, isCutout) => {
            img.classList.add('loaded');
            if (!isCutout) img.classList.add('is-thumb');
            vWrap?.classList.add('has-portrait');
          }
        );
      });
    });
    prefetchUpcomingPortraits(state);
  }
}

/* ==========================================
   STANDART / YATAY TEK KART, DAMGA VE PEY GÖSTERGESİ
   ========================================== */
function renderLotCard(container, state) {
  const slot = container.querySelector('#lot-card-slot');
  const lot = state.currentLot;
  if (!slot || !lot) return;

  const isBattle = state.pack?.matchType === 'battle';
  const tier = getTierInfo(lot.rating);
  const lotKey = `${state.roundNumber}-${lot.id}`;

  slot.innerHTML = `
    <article class="lot-card tier-${tier.id}" id="active-lot-card" data-lot-key="${escapeHtml(lotKey)}">
      ${
        isBattle
          ? `
      <div class="lot-top-row">
        <div class="lot-meta-right" style="margin-left:auto;">
          ${lot.tag ? `<span class="lot-trait">${escapeHtml(lot.tag)}</span>` : ''}
        </div>
      </div>
      `
          : `
      <div class="lot-top-row">
        <div class="lot-rating-block">
          <div class="lot-rating">${lot.rating}</div>
          <span class="lot-pos-pill pos-${escapeHtml(lot.pos)}">${escapeHtml(lot.pos)}</span>
        </div>
        <div class="lot-meta-right">
          <span class="tier-pill">${escapeHtml(tier.label)}</span>
          <span class="lot-trait">${escapeHtml(lot.tag || '')}</span>
        </div>
      </div>
      `
      }

      <div class="lot-visual-wrap" id="lot-visual-wrap">
        ${renderItemArtwork(lot, state.pack)}
        <img
          id="lot-portrait-img"
          class="lot-portrait-img"
          alt="${escapeHtml(lot.name)}"
          loading="eager"
          decoding="async"
        />
      </div>

      <div class="lot-footer-info">
        <h2 class="lot-name">${escapeHtml(lot.name)}</h2>
        <div class="lot-club-line">
          <span>${escapeHtml(lot.club)}</span>
          <span class="lot-club-sep">•</span>
          <span>${escapeHtml(lot.flag)} ${escapeHtml(lot.country)}</span>
        </div>
      </div>
      <div id="lot-stamp-anchor" data-stamp-anchor></div>
      <div class="api-source-dot" id="api-source-dot"></div>
    </article>
  `;

  if (state.pack.supportsLiveApi) {
    fetchPlayerPortrait(lot).then((portrait) => {
      const card = container.querySelector('#active-lot-card');
      if (!card || card.dataset.lotKey !== lotKey || !portrait) return;

      const img = card.querySelector('#lot-portrait-img');
      const wrap = card.querySelector('#lot-visual-wrap');
      const sourceDot = card.querySelector('#api-source-dot');
      if (!img || !wrap) return;

      attachPortraitWithFallback(
        img,
        lot,
        portrait,
        () => card.dataset.lotKey === lotKey,
        (source, isCutout) => {
          img.classList.add('loaded');
          if (!isCutout) img.classList.add('is-thumb');
          wrap.classList.add('has-portrait');
          if (sourceDot) sourceDot.textContent = source || 'Canlı Foto';
        }
      );
    });
    prefetchUpcomingPortraits(state);
  }
}

function updateLotStamp(container, state) {
  const anchors = container.querySelectorAll('[data-stamp-anchor]');
  if (!anchors.length) return;

  let html = '';
  if (state.phase === 'sold' && state.lastSoldInfo?.winnerId) {
    const info = state.lastSoldInfo;
    html = `
      <div class="lot-stamp" style="border-color:${escapeHtml(info.winnerColor)};color:${escapeHtml(info.winnerColor)}">
        ${info.isFree ? 'BEDELSİZ!' : 'SATILDI!'}
        <small>${escapeHtml(info.winnerName)} · ${formatTL(info.paid)}</small>
      </div>
    `;
  } else if (state.phase === 'unsold') {
    html = `
      <div class="lot-stamp unsold">
        GEÇİLDİ
        <small>Teklif gelmedi</small>
      </div>
    `;
  }

  anchors.forEach((anchor) => {
    anchor.innerHTML = html;
  });
}

export function updateTimerUI(container, state) {
  if (state.pack.noTimeLimit) {
    const numEl = container.querySelector('#timer-number');
    if (numEl) {
      numEl.textContent = '∞';
      numEl.classList.remove('urgent');
    }
    return;
  }

  const numEl = container.querySelector('#timer-number');
  const fillEl = container.querySelector('#timer-fill');
  if (!numEl || !fillEl) return;

  const clamped = Math.max(0, state.timeLeft ?? 0);
  const pct = Math.max(0, Math.min(100, (clamped / state.pack.roundSeconds) * 100));
  const isUrgent = clamped <= 3.05;
  const isMid = !isUrgent && clamped <= 5.5;

  numEl.textContent = `${clamped.toFixed(1)}`;
  numEl.classList.toggle('urgent', isUrgent && state.phase === 'bidding');

  fillEl.style.width = `${pct}%`;
  fillEl.classList.toggle('urgent', isUrgent);
  fillEl.classList.toggle('mid', isMid);
}

export function triggerAntiSnipeVisual(container) {
  const panel = container.querySelector('#bid-timer-panel');
  if (!panel) return;
  panel.classList.remove('snipe-flash');
  void panel.offsetWidth;
  panel.classList.add('snipe-flash');

  const oldToast = panel.querySelector('.snipe-toast');
  if (oldToast) oldToast.remove();
  const toast = document.createElement('div');
  toast.className = 'snipe-toast';
  const extSec = latestState?.pack?.antiSnipeSeconds || 3;
  toast.textContent = `+${extSec}sn UZADI!`;
  panel.appendChild(toast);
  setTimeout(() => toast.remove(), 1050);
}

function updateBidDisplay(container, state) {
  const bidText = state.currentBid > 0 ? formatTL(state.currentBid) : 'Açılış';
  const leader = state.highestBidderId
    ? state.players.find((p) => p.id === state.highestBidderId)
    : null;
  const leaderText = leader ? leader.name : 'Teklif yok';
  const leaderColor = leader?.color || 'var(--ink-muted)';

  const valEl = container.querySelector('#bid-value');
  const leaderEl = container.querySelector('#bid-leader-pill');
  const feedEl = container.querySelector('#auction-feed');

  if (valEl) valEl.textContent = bidText;
  if (leaderEl) {
    leaderEl.textContent = leaderText;
    leaderEl.style.color = leaderColor;
  }

  container.querySelectorAll('[data-mirror-bid]').forEach((el) => {
    el.textContent = bidText;
  });
  container.querySelectorAll('[data-mirror-leader]').forEach((el) => {
    el.textContent = leaderText;
    el.style.color = leaderColor;
  });

  if (feedEl && state.feed[0]) {
    feedEl.textContent = state.feed[0].text;
    feedEl.style.color =
      state.feed[0].type === 'sold'
        ? 'var(--gold-soft)'
        : state.feed[0].type === 'bid'
          ? 'var(--ink-primary)'
          : 'var(--ink-muted)';
  }
}
