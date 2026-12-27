import {
  evaluateBid,
  getNextBidAmounts,
  getReserveLock,
} from '../game/engine.js';
import { fetchPlayerPortrait } from '../services/sportsdb.js';
import { formatTL, getTierInfo, ICONS, renderJerseySvg } from './icons.js';

let currentRenderedLotRound = -1;

export function resetAuctionViewCache() {
  currentRenderedLotRound = -1;
}

export function renderAuctionView(container, state, config, handlers) {
  const existingScreen = container.querySelector('#auction-screen');
  if (!existingScreen) {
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
          <button type="button" id="auction-squad-btn" class="icon-btn" aria-label="Kadroyu gör" title="Kadro">
            ${ICONS.pitch}
          </button>
        </header>

        <section class="players-strip cols-${state.players.length}" id="players-strip" aria-label="Oyuncu bütçeleri ve kadro sayacı"></section>

        <section class="stage-area" aria-label="Aktif açık artırma kartı">
          <div id="lot-card-slot" style="flex:1;min-height:0;display:flex;flex-direction:column;"></div>

          <div class="bid-timer-panel" id="bid-timer-panel">
            <div class="bid-summary-row">
              <div class="bid-current-wrap">
                <span class="bid-label">Güncel Pey</span>
                <span class="bid-value display-num" id="bid-value">0.00 TL</span>
                <span class="bid-leader-pill" id="bid-leader-pill">Teklif yok</span>
              </div>
              <div class="timer-number display-num" id="timer-number">10.0</div>
            </div>
            <div class="timer-track">
              <div class="timer-fill" id="timer-fill"></div>
            </div>
          </div>
        </section>

        <div class="feed-line" id="auction-feed"></div>

        <section class="action-dock" id="action-dock" aria-label="Teklif verme kontrolleri"></section>
      </main>
    `;

    container.querySelector('#auction-back-btn')?.addEventListener('click', handlers.onExit);
    container.querySelector('#auction-squad-btn')?.addEventListener('click', handlers.onOpenSquad);
  }

  updateAuctionHeader(container, state);
  updatePlayersStrip(container, state);
  if (currentRenderedLotRound !== state.roundNumber && state.currentLot) {
    renderLotCard(container, state, config);
    currentRenderedLotRound = state.roundNumber;
  }
  updateLotStamp(container, state);
  updateTimerUI(container, state);
  updateBidDisplay(container, state);
  updateActionDock(container, state, handlers);
}

function updateAuctionHeader(container, state) {
  const kicker = container.querySelector('#auction-kicker');
  const title = container.querySelector('#auction-round-title');
  if (kicker) kicker.textContent = `Açık Artırma · ${state.pack.name}`;
  if (title) {
    title.textContent =
      state.phase === 'paused' ? 'Duraklatıldı' : `Tur #${state.roundNumber}`;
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

      let statusHtml = `<span class="chip-status">${ICONS.lock} Kilit ${lock.reserveAmount.toFixed(2)}</span>`;
      if (isDone) {
        statusHtml = `<span class="chip-status ok">${ICONS.check} Kadro Tamam</span>`;
      } else if (isLeading) {
        statusHtml = `<span class="chip-status lead">En yüksek pey</span>`;
      } else if (lock.mustBuyGKNow) {
        statusHtml = `<span class="chip-status gk-warn">KL gerekli!</span>`;
      } else if (isPassed) {
        statusHtml = `<span class="chip-status">Pas geçti</span>`;
      }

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
            <span class="chip-balance">${p.balance.toFixed(2)} TL</span>
            ${statusHtml}
          </div>
        </div>
      `;
    })
    .join('');
}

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
  const numEl = container.querySelector('#timer-number');
  const fillEl = container.querySelector('#timer-fill');
  if (!numEl || !fillEl) return;

  const clamped = Math.max(0, state.timeLeft);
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

function updateActionDock(container, state, handlers) {
  const dock = container.querySelector('#action-dock');
  if (!dock) return;

  const humans = state.players.filter((p) => p.isHuman);
  const allHumansDone = humans.every((h) => h.squad.length >= state.pack.squadSize);

  if (allHumansDone && state.players.some((p) => p.squad.length < state.pack.squadSize)) {
    dock.innerHTML = `
      <div class="fast-forward-bar">
        <span>Kadron hazır! Botlar tamamlıyor...</span>
        <button type="button" id="fast-forward-btn" class="btn-mini-gold">
          ${ICONS.fastForward}
          <span>Kalanı Bitir</span>
        </button>
      </div>
    `;
    dock.querySelector('#fast-forward-btn')?.addEventListener('click', handlers.onFastForward);
    return;
  }

  const activePlayer =
    humans.find((h) => h.id === state.activeHumanId) || humans[0];
  const lock = getReserveLock(activePlayer, state.pack);
  const { small, big } = getNextBidAmounts(state);
  const smallCheck = evaluateBid(state, activePlayer, small);
  const bigCheck = evaluateBid(state, activePlayer, big);

  const canPass =
    state.phase === 'bidding' &&
    state.highestBidderId !== activePlayer.id &&
    !state.passedIds.includes(activePlayer.id) &&
    lock.slotsLeft > 0;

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

  const smallLabel = state.currentBid > 0 ? `+0.50 TL` : `0.50 TL`;
  const bigLabel = state.currentBid > 0 ? `+1.00 TL` : `1.00 TL`;

  const infoText = lock.mustBuyGKNow && state.currentLot?.pos !== 'KL'
    ? `<span class="gk-alert">Son boş yer! Sadece KL (Kaleci) alabilirsin.</span>`
    : `<span>Kalan yer: <strong>${lock.slotsLeft}</strong> · Min kilit: <strong>${lock.reserveAmount.toFixed(2)} TL</strong></span>
       <span>Max pey: <strong>${lock.maxBid.toFixed(2)} TL</strong></span>`;

  dock.innerHTML = `
    ${switcherHtml}
    <div class="lock-info-bar">${infoText}</div>
    <div class="bid-buttons">
      <button
        type="button"
        id="bid-small-btn"
        class="bid-btn bid-btn-small"
        ${smallCheck.allowed ? '' : 'disabled'}
      >
        <span class="bid-btn-step">${smallLabel}</span>
        <span class="bid-btn-sub">${smallCheck.allowed ? `→ ${small.toFixed(2)} TL` : smallCheck.reason}</span>
      </button>

      <button
        type="button"
        id="bid-big-btn"
        class="bid-btn bid-btn-big"
        ${bigCheck.allowed ? '' : 'disabled'}
      >
        <span class="bid-btn-step">${bigLabel}</span>
        <span class="bid-btn-sub">${bigCheck.allowed ? `→ ${big.toFixed(2)} TL` : bigCheck.reason}</span>
      </button>

      <button
        type="button"
        id="pass-btn"
        class="bid-btn bid-btn-pass"
        ${canPass ? '' : 'disabled'}
      >
        <span class="bid-btn-step">PAS</span>
        <span class="bid-btn-sub">${state.passedIds.includes(activePlayer.id) ? 'Geçildi' : 'Turu bırak'}</span>
      </button>
    </div>
  `;

  dock.querySelectorAll('[data-switch-human]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onSwitchHuman(btn.dataset.switchHuman));
  });
  dock.querySelector('#bid-small-btn')?.addEventListener('click', () =>
    handlers.onBid(activePlayer.id, small, false)
  );
  dock.querySelector('#bid-big-btn')?.addEventListener('click', () =>
    handlers.onBid(activePlayer.id, big, true)
  );
  dock.querySelector('#pass-btn')?.addEventListener('click', () =>
    handlers.onPass(activePlayer.id)
  );
}
