import {
  evaluateBid,
  getNextBidAmounts,
  getReserveLock,
  isDualLandscapeMode,
} from '../game/engine.js';
import { fetchPlayerPortrait } from '../services/sportsdb.js';
import {
  formatStepLabel,
  formatTL,
  getTierInfo,
  ICONS,
  renderJerseySvg,
} from './icons.js';

let currentRenderedLotRound = -1;
let currentLayoutKind = null; // 'dual' | 'standard'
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

function parseCustomAmount(rawValue) {
  const normalized = String(rawValue || '').trim().replace(',', '.');
  if (!normalized) return NaN;
  const num = Number(normalized);
  return Number.isFinite(num) ? Math.round((num + Number.EPSILON) * 100) / 100 : NaN;
}

function showInputFeedback(container, selector, message) {
  const el = container.querySelector(selector);
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(el._hideTimer);
  el._hideTimer = setTimeout(() => {
    el.classList.remove('show');
  }, 1800);
}

function submitCustomBid(container, playerId, inputEl, feedbackSelector) {
  if (!latestState || !latestHandlers || !inputEl) return;
  const player = latestState.players.find((p) => p.id === playerId);
  if (!player) return;

  const amount = parseCustomAmount(inputEl.value);
  if (!Number.isFinite(amount) || amount <= 0) {
    showInputFeedback(container, feedbackSelector, 'Geçerli bir tutar girin');
    inputEl.focus();
    return;
  }

  const check = evaluateBid(latestState, player, amount);
  if (!check.allowed) {
    showInputFeedback(container, feedbackSelector, check.reason);
    return;
  }

  inputEl.value = '';
  inputEl.blur();
  latestHandlers.onBid(playerId, amount, amount >= 5);
}

function getStatusInfo(state, player, lock) {
  const isLeading = state.highestBidderId === player.id;
  const isPassed = state.passedIds.includes(player.id);
  const isDone = lock.slotsLeft === 0;

  if (isDone) {
    return { cls: 'ok', html: `${ICONS.check} Kadro Tamam` };
  }
  if (isLeading) {
    return { cls: 'lead', html: 'En yüksek pey' };
  }
  if (lock.mustBuyGKNow && state.currentLot?.pos !== 'KL') {
    return { cls: 'gk-warn', html: 'KL gerekli!' };
  }
  if (isPassed) {
    return { cls: '', html: 'Pas geçti' };
  }
  if (lock.unlimited) {
    return { cls: 'unlimited', html: '∞ Limitsiz' };
  }
  return { cls: '', html: `${ICONS.lock} Kilit ${lock.reserveAmount.toFixed(2)}` };
}

export function renderAuctionView(container, state, config, handlers) {
  latestState = state;
  latestHandlers = handlers;

  const isDual = isDualLandscapeMode(state.mode);
  const layoutKind = isDual ? 'dual' : 'standard';

  if (isDual) {
    ensureDualShell(container, state, layoutKind);
    updateDualHeader(container, state);
    if (currentRenderedLotRound !== state.roundNumber && state.currentLot) {
      renderLotCard(container, state, config);
      currentRenderedLotRound = state.roundNumber;
      // Yeni turda özel tutar alanlarını temizle
      container.querySelectorAll('.custom-bid-input').forEach((inp) => {
        inp.value = '';
      });
    }
    updateLotStamp(container, state);
    updateBidDisplay(container, state);
    updateDualPanels(container, state);
  } else {
    ensureStandardShell(container, state, layoutKind);
    updateStandardHeader(container, state);
    updatePlayersStrip(container, state);
    if (currentRenderedLotRound !== state.roundNumber && state.currentLot) {
      renderLotCard(container, state, config);
      currentRenderedLotRound = state.roundNumber;
      const inp = container.querySelector('#std-custom-input');
      if (inp) inp.value = '';
    }
    updateLotStamp(container, state);
    updateTimerUI(container, state);
    updateBidDisplay(container, state);
    updateStandardDock(container, state);
  }
}

/* ==========================================
   2 KİŞİLİK YATAY (LANDSCAPE) DÜZENİ
   Sol: Oyuncu 1 | Orta: Kart & Fotoğraf | Sağ: Oyuncu 2
   ========================================== */
function buildDualPanelHtml(player, side) {
  return `
    <aside class="dual-panel dual-panel-${side}" data-dual-panel="${player.id}" aria-label="${player.name} teklif paneli">
      <div class="dual-panel-head">
        <div class="dual-player-row">
          <span class="dual-player-name-wrap">
            <span class="chip-dot" style="background:${player.color}"></span>
            <span class="dual-player-name" data-dp-name>${player.name}</span>
          </span>
          <span class="dual-squad-count display-num" data-dp-squad>0/11</span>
        </div>
        <div class="dual-player-meta">
          <span class="dual-spent" data-dp-spent>Harcanan: <strong>0.00 TL</strong></span>
          <span class="chip-status" data-dp-status>∞ Limitsiz</span>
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
            data-dual-player="${player.id}"
          >
            <span class="dq-step" data-dq-step>--</span>
            <span class="dq-total" data-dq-total></span>
          </button>
        `
          )
          .join('')}
      </div>

      <form class="dual-custom-form" data-dual-custom-form="${player.id}" autocomplete="off">
        <input
          type="number"
          inputmode="decimal"
          step="any"
          min="0.01"
          class="custom-bid-input"
          data-custom-input="${player.id}"
          placeholder="Örn: 10"
          aria-label="${player.name} özel teklif tutarı"
        />
        <button type="submit" class="custom-bid-submit" data-custom-submit="${player.id}">
          VER
        </button>
      </form>
      <div class="custom-feedback" data-custom-feedback="${player.id}" role="alert"></div>

      <button
        type="button"
        class="bid-btn bid-btn-pass dual-pass-btn"
        data-dual-pass="${player.id}"
      >
        <span class="bid-btn-step">PAS</span>
        <span class="bid-btn-sub" data-dp-pass-sub>Turu bırak</span>
      </button>
    </aside>
  `;
}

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
            <span class="dual-mode-pill">Süre &amp; Bütçe Limitsiz</span>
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
        ${buildDualPanelHtml(p1, 'left')}

        <section class="dual-center" aria-label="Aktif oyuncu kartı ve güncel pey">
          <div id="lot-card-slot" class="dual-lot-slot"></div>
          <div class="dual-bid-bar" id="bid-timer-panel">
            <span class="bid-label">Güncel Pey</span>
            <span class="bid-value display-num" id="bid-value">Açılış</span>
            <span class="bid-leader-pill" id="bid-leader-pill">Teklif yok</span>
          </div>
        </section>

        ${buildDualPanelHtml(p2, 'right')}
      </section>
    </main>
  `;

  container.querySelector('#auction-back-btn')?.addEventListener('click', () => latestHandlers?.onExit());
  container.querySelector('#auction-squad-btn')?.addEventListener('click', () => latestHandlers?.onOpenSquad());
  container.querySelector('#hammer-sell-btn')?.addEventListener('click', () => latestHandlers?.onHammerSell?.());

  container.querySelectorAll('[data-dual-bid-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!latestState || !latestHandlers) return;
      const idx = Number(btn.dataset.dualBidIdx);
      const pid = btn.dataset.dualPlayer;
      const { quickOptions } = getNextBidAmounts(latestState);
      const opt = quickOptions[idx];
      if (!opt) return;
      latestHandlers.onBid(pid, opt.amount, opt.step >= 1);
    });
  });

  container.querySelectorAll('[data-dual-custom-form]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const pid = form.dataset.dualCustomForm;
      const inputEl = form.querySelector(`[data-custom-input="${pid}"]`);
      submitCustomBid(container, pid, inputEl, `[data-custom-feedback="${pid}"]`);
    });
  });

  container.querySelectorAll('[data-dual-pass]').forEach((btn) => {
    btn.addEventListener('click', () => {
      latestHandlers?.onPass(btn.dataset.dualPass);
    });
  });
}

function updateDualHeader(container, state) {
  const title = container.querySelector('#auction-round-title');
  if (title) {
    title.textContent = state.phase === 'paused' ? 'Duraklatıldı' : `Tur #${state.roundNumber}`;
  }
  const hammerBtn = container.querySelector('#hammer-sell-btn');
  if (hammerBtn) {
    const canSell = state.phase === 'bidding' && Boolean(state.highestBidderId);
    hammerBtn.classList.toggle('hidden', !canSell);
  }
}

function updateDualPanels(container, state) {
  const isOpening = !state.highestBidderId || state.currentBid <= 0;
  const { quickOptions } = getNextBidAmounts(state);

  state.players.forEach((player) => {
    const panel = container.querySelector(`[data-dual-panel="${player.id}"]`);
    if (!panel) return;

    const lock = getReserveLock(player, state.pack);
    const isLeading = state.highestBidderId === player.id;
    const isPassed = state.passedIds.includes(player.id);
    const isDone = lock.slotsLeft === 0;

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

    // 4 hızlı teklif butonu
    panel.querySelectorAll('[data-dual-bid-idx]').forEach((btn) => {
      const idx = Number(btn.dataset.dualBidIdx);
      const opt = quickOptions[idx];
      if (!opt) return;
      const check = evaluateBid(state, player, opt.amount);
      btn.disabled = !check.allowed;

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

    // Özel teklif input / buton disabled durumu (focus bozmadan)
    const customInput = panel.querySelector(`[data-custom-input="${player.id}"]`);
    const customSubmit = panel.querySelector(`[data-custom-submit="${player.id}"]`);
    const canCustomBid =
      state.phase === 'bidding' &&
      !isLeading &&
      !isPassed &&
      !isDone &&
      !(lock.mustBuyGKNow && state.currentLot?.pos !== 'KL');

    if (customInput) customInput.disabled = !canCustomBid;
    if (customSubmit) customSubmit.disabled = !canCustomBid;

    // PAS butonu
    const passBtn = panel.querySelector(`[data-dual-pass="${player.id}"]`);
    const passSub = panel.querySelector('[data-dp-pass-sub]');
    const canPass =
      state.phase === 'bidding' &&
      !isLeading &&
      !isPassed &&
      lock.slotsLeft > 0;

    if (passBtn) passBtn.disabled = !canPass;
    if (passSub) {
      passSub.textContent = isLeading
        ? 'Lider'
        : isPassed
          ? 'Geçildi'
          : isDone
            ? 'Tamam'
            : 'Turu bırak';
    }
  });
}

/* ==========================================
   STANDART / DİKEY DÜZEN (Bot & 4'lü Modlar)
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
              ? `<div class="unlimited-meta-bar">Süre kısıtlaması yok · İstediğin tutarı teklif et</div>`
              : `<div class="timer-track"><div class="timer-fill" id="timer-fill"></div></div>`
          }
        </div>
      </section>

      <div class="feed-line" id="auction-feed"></div>

      <section class="action-dock" id="action-dock" aria-label="Teklif verme kontrolleri">
        <div id="dock-dynamic-top"></div>
        <div id="dock-controls">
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

          <div class="std-bottom-row">
            <form class="std-custom-form" id="std-custom-form" autocomplete="off">
              <input
                type="number"
                inputmode="decimal"
                step="any"
                min="0.01"
                id="std-custom-input"
                class="custom-bid-input"
                placeholder="Örn: 10 TL"
                aria-label="Özel teklif tutarı"
              />
              <button type="submit" id="std-custom-submit" class="custom-bid-submit">VER</button>
            </form>

            <button type="button" id="pass-btn" class="bid-btn bid-btn-pass std-pass-btn">
              <span class="bid-btn-step">PAS</span>
              <span class="bid-btn-sub" id="pass-btn-sub">Turu bırak</span>
            </button>
          </div>
          <div class="custom-feedback" id="std-custom-feedback" role="alert"></div>
        </div>
        <div id="dock-fast-forward" class="hidden"></div>
      </section>
    </main>
  `;

  container.querySelector('#auction-back-btn')?.addEventListener('click', () => latestHandlers?.onExit());
  container.querySelector('#auction-squad-btn')?.addEventListener('click', () => latestHandlers?.onOpenSquad());
  container.querySelector('#hammer-sell-btn')?.addEventListener('click', () => latestHandlers?.onHammerSell?.());

  container.querySelectorAll('[data-std-bid-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!latestState || !latestHandlers) return;
      const activePlayer = getActiveHuman(latestState);
      const idx = Number(btn.dataset.stdBidIdx);
      const { quickOptions } = getNextBidAmounts(latestState);
      const opt = quickOptions[idx];
      if (!opt) return;
      latestHandlers.onBid(activePlayer.id, opt.amount, opt.step >= 1);
    });
  });

  container.querySelector('#std-custom-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!latestState) return;
    const activePlayer = getActiveHuman(latestState);
    const inputEl = container.querySelector('#std-custom-input');
    submitCustomBid(container, activePlayer.id, inputEl, '#std-custom-feedback');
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
  if (kicker) kicker.textContent = `Açık Artırma · ${state.pack.name}`;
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
      const isDone = lock.slotsLeft === 0;
      const isFocused = state.mode.humans > 1 && p.id === state.activeHumanId;
      const status = getStatusInfo(state, p, lock);
      const spent = getPlayerSpent(p);
      const metricLabel = state.pack.unlimitedBudget
        ? `Harcanan ${spent.toFixed(2)}`
        : `${(p.balance ?? 0).toFixed(2)} TL`;

      return `
        <div
          class="player-chip ${isLeading ? 'leading' : ''} ${isPassed && !isDone ? 'passed' : ''} ${isDone ? 'done' : ''} ${isFocused ? 'active-focus' : ''}"
          data-player-id="${p.id}"
        >
          <div class="chip-top">
            <span class="chip-name-wrap">
              <span class="chip-dot" style="background:${p.color}"></span>
              <span class="chip-name">${p.name}</span>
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
  const allHumansDone = humans.every((h) => h.squad.length >= state.pack.squadSize);

  if (allHumansDone && state.players.some((p) => p.squad.length < state.pack.squadSize)) {
    topEl.innerHTML = '';
    controlsEl.classList.add('hidden');
    ffEl.classList.remove('hidden');
    ffEl.innerHTML = `
      <div class="fast-forward-bar">
        <span>Kadron hazır! Botlar tamamlıyor...</span>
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
                  data-switch-human="${h.id}"
                >
                  <span class="tab-dot" style="background:${h.color}"></span>
                  <span>${h.name}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      `
      : '';

  const infoText =
    lock.mustBuyGKNow && state.currentLot?.pos !== 'KL'
      ? `<span class="gk-alert">Son boş yer! Sadece KL (Kaleci) alabilirsin.</span>`
      : lock.unlimited
        ? `<span>Kalan yer: <strong>${lock.slotsLeft}</strong></span><span>Bütçe: <strong>Limitsiz (∞)</strong></span>`
        : `<span>Kalan yer: <strong>${lock.slotsLeft}</strong> · Min kilit: <strong>${lock.reserveAmount.toFixed(2)} TL</strong></span><span>Max pey: <strong>${lock.maxBid.toFixed(2)} TL</strong></span>`;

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

  const canCustomBid =
    state.phase === 'bidding' &&
    state.highestBidderId !== activePlayer.id &&
    !state.passedIds.includes(activePlayer.id) &&
    lock.slotsLeft > 0 &&
    !(lock.mustBuyGKNow && state.currentLot?.pos !== 'KL');

  const inputEl = controlsEl.querySelector('#std-custom-input');
  const submitEl = controlsEl.querySelector('#std-custom-submit');
  if (inputEl) inputEl.disabled = !canCustomBid;
  if (submitEl) submitEl.disabled = !canCustomBid;

  const canPass =
    state.phase === 'bidding' &&
    state.highestBidderId !== activePlayer.id &&
    !state.passedIds.includes(activePlayer.id) &&
    lock.slotsLeft > 0;

  const passBtn = controlsEl.querySelector('#pass-btn');
  const passSub = controlsEl.querySelector('#pass-btn-sub');
  if (passBtn) passBtn.disabled = !canPass;
  if (passSub) {
    passSub.textContent = state.passedIds.includes(activePlayer.id) ? 'Geçildi' : 'Turu bırak';
  }
}

/* ==========================================
   ORTAK KART, DAMGA VE PEY GÖSTERGESİ
   ========================================== */
function renderLotCard(container, state, config) {
  const slot = container.querySelector('#lot-card-slot');
  const lot = state.currentLot;
  if (!slot || !lot) return;

  const tier = getTierInfo(lot.rating);
  const lotKey = `${state.roundNumber}-${lot.id}`;

  slot.innerHTML = `
    <article class="lot-card tier-${tier.id}" id="active-lot-card" data-lot-key="${lotKey}">
      <div class="lot-top-row">
        <div class="lot-rating-block">
          <div class="lot-rating">${lot.rating}</div>
          <span class="lot-pos-pill pos-${lot.pos}">${lot.pos}</span>
        </div>
        <div class="lot-meta-right">
          <span class="tier-pill">${tier.label}</span>
          <span class="lot-trait">${lot.tag || ''}</span>
        </div>
      </div>

      <div class="lot-visual-wrap" id="lot-visual-wrap">
        ${renderJerseySvg(lot)}
        <img
          id="lot-portrait-img"
          class="lot-portrait-img"
          alt="${lot.name}"
          loading="eager"
          decoding="async"
        />
      </div>

      <div class="lot-footer-info">
        <h2 class="lot-name">${lot.name}</h2>
        <div class="lot-club-line">
          <span>${lot.club}</span>
          <span class="lot-club-sep">•</span>
          <span>${lot.flag} ${lot.country}</span>
        </div>
      </div>
      <div id="lot-stamp-anchor"></div>
      <div class="api-source-dot" id="api-source-dot"></div>
    </article>
  `;

  if (config.liveApiEnabled && state.pack.supportsLiveApi) {
    fetchPlayerPortrait(lot).then((portrait) => {
      const card = container.querySelector('#active-lot-card');
      if (!card || card.dataset.lotKey !== lotKey) return;
      const src = portrait?.cutout || portrait?.thumb;
      if (!src) return;

      const img = card.querySelector('#lot-portrait-img');
      const wrap = card.querySelector('#lot-visual-wrap');
      const sourceDot = card.querySelector('#api-source-dot');
      if (!img || !wrap) return;

      img.onload = () => {
        if (card.dataset.lotKey !== lotKey) return;
        img.classList.add('loaded');
        if (!portrait.cutout) img.classList.add('is-thumb');
        wrap.classList.add('has-portrait');
        if (sourceDot) sourceDot.textContent = 'TheSportsDB';
      };
      img.onerror = () => {
        img.remove();
      };
      img.src = src;
    });
  }
}

function updateLotStamp(container, state) {
  const anchor = container.querySelector('#lot-stamp-anchor');
  if (!anchor) return;

  if (state.phase === 'sold' && state.lastSoldInfo?.winnerId) {
    const info = state.lastSoldInfo;
    anchor.innerHTML = `
      <div class="lot-stamp" style="border-color:${info.winnerColor};color:${info.winnerColor}">
        SATILDI!
        <small>${info.winnerName} · ${formatTL(info.paid)}</small>
      </div>
    `;
  } else if (state.phase === 'unsold') {
    anchor.innerHTML = `
      <div class="lot-stamp unsold">
        GEÇİLDİ
        <small>Teklif gelmedi</small>
      </div>
    `;
  } else {
    anchor.innerHTML = '';
  }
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
  toast.textContent = '+3sn UZADI!';
  panel.appendChild(toast);
  setTimeout(() => toast.remove(), 1050);
}

function updateBidDisplay(container, state) {
  const valEl = container.querySelector('#bid-value');
  const leaderEl = container.querySelector('#bid-leader-pill');
  const feedEl = container.querySelector('#auction-feed');

  if (valEl) {
    valEl.textContent = state.currentBid > 0 ? formatTL(state.currentBid) : 'Açılış';
  }
  if (leaderEl) {
    if (state.highestBidderId) {
      const leader = state.players.find((p) => p.id === state.highestBidderId);
      leaderEl.textContent = leader ? leader.name : '';
      leaderEl.style.color = leader?.color || 'var(--ink-primary)';
    } else {
      leaderEl.textContent = 'Teklif yok';
      leaderEl.style.color = 'var(--ink-muted)';
    }
  }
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
