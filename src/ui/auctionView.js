import {
  canPlayerAffordAnyBid,
  evaluateBid,
  getNextBidAmounts,
  getReserveLock,
  isDualLandscapeMode,
  isPlayerDone,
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
function buildDualPanelHtml(player, side, pack) {
  const initialMetric = pack.unlimitedBudget
    ? 'Harcanan: <strong>0.00 TL</strong>'
    : `Bakiye: <strong>${formatTL(pack.startingBudget)}</strong>`;
  const initialStatus = pack.unlimitedBudget ? '∞ Limitsiz' : 'Hazır';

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
            data-dual-player="${player.id}"
          >
            <span class="dq-step" data-dq-step>--</span>
            <span class="dq-total" data-dq-total></span>
          </button>
        `
          )
          .join('')}
      </div>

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
  const modePillText = state.pack.unlimitedBudget
    ? state.pack.noTimeLimit
      ? 'Süre &amp; Bütçe Limitsiz'
      : `Bütçe Limitsiz · ${state.pack.roundSeconds}sn`
    : state.pack.noTimeLimit
      ? `${state.pack.startingBudget.toFixed(0)} TL Limit · Süresiz`
      : `${state.pack.startingBudget.toFixed(0)} TL · ${state.pack.roundSeconds}sn`;

  container.innerHTML = `
    <main class="screen screen-fixed auction-screen dual-auction-screen" id="dual-auction-screen">
      <header class="dual-header">
        <button type="button" id="auction-back-btn" class="icon-btn icon-btn-sm" aria-label="Ana ekran">
          ${ICONS.back}
        </button>
        <div class="dual-header-center">
          <div class="dual-header-title">
            <span id="auction-round-title">Tur #1</span>
            <span class="dual-mode-pill">${modePillText}</span>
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
        ${buildDualPanelHtml(p1, 'left', state.pack)}

        <section class="dual-center" aria-label="Aktif oyuncu kartı ve güncel pey">
          <div id="lot-card-slot" class="dual-lot-slot"></div>
          <div class="dual-bid-bar" id="bid-timer-panel">
            <span class="bid-label">Güncel Pey</span>
            <span class="bid-value display-num" id="bid-value">Açılış</span>
            <span class="bid-leader-pill" id="bid-leader-pill">Teklif yok</span>
          </div>
        </section>

        ${buildDualPanelHtml(p2, 'right', state.pack)}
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

    // 4 hızlı teklif butonu (0.50 / 1 / 3 / 5 TL)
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

    // PAS butonu
    const passBtn = panel.querySelector(`[data-dual-pass="${player.id}"]`);
    const passSub = panel.querySelector('[data-dp-pass-sub]');
    const outOfFunds = !lock.unlimited && !canPlayerAffordAnyBid(player, state.pack);
    const canPass =
      state.phase === 'bidding' &&
      !isLeading &&
      !isPassed &&
      !isDone &&
      !outOfFunds;

    if (passBtn) passBtn.disabled = !canPass;
    if (passSub) {
      passSub.textContent = isLeading
        ? 'Lider'
        : isDone
          ? 'Tamam'
          : outOfFunds
            ? 'Bedelsiz'
            : isPassed
              ? 'Geçildi'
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

          <button type="button" id="pass-btn" class="bid-btn bid-btn-pass std-pass-btn-full">
            <span class="bid-btn-step">PAS</span>
            <span class="bid-btn-sub" id="pass-btn-sub">Turu bırak</span>
          </button>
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
        <span>${finishedSquad ? 'Kadron hazır! Botlar tamamlıyor...' : 'Bakiyen bitti! Kalanlar bedelsiz eklenecek...'}</span>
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

  const canPass =
    state.phase === 'bidding' &&
    state.highestBidderId !== activePlayer.id &&
    !state.passedIds.includes(activePlayer.id) &&
    !isPlayerDone(activePlayer, state.pack);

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
        if (sourceDot) sourceDot.textContent = portrait.source || 'Canlı Foto';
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
        ${info.isFree ? 'BEDELSİZ!' : 'SATILDI!'}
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
