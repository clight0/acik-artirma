import '../styles/blackjack.css';
import { escapeHtml } from '../../ui/icons.js';
import {
  RANKS,
  SUIT_LIST,
  renderCasinoChipSvg,
  renderPlayingCardHtml,
} from './playingCardsSvg.js';

const STORAGE_KEY = 'acik_artirma_blackjack_v1';
const STARTING_CHIPS = 1000;
const CHIP_DENOMS = [10, 25, 50, 100, 250];
const DECK_COUNT = 6;
const RESHUFFLE_THRESHOLD = 52;

const ICON_SVG = `
  <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <rect x="10" y="7" width="20" height="28" rx="4" stroke="currentColor" stroke-width="2.2" transform="rotate(-8 20 21)"/>
    <rect x="18" y="11" width="20" height="28" rx="4" fill="rgba(16,28,22,0.9)" stroke="currentColor" stroke-width="2.2" transform="rotate(6 28 25)"/>
    <path d="M28 19 C25.5 22 23 24 23 26.2 C23 28 24.4 29 25.8 29 C26.8 29 27.5 28.4 28 27.6 C28.5 28.4 29.2 29 30.2 29 C31.6 29 33 28 33 26.2 C33 24 30.5 22 28 19 Z" fill="currentColor"/>
    <path d="M28 28.2 L26.5 31.5 H29.5 Z" fill="currentColor"/>
  </svg>
`;

const RULES = [
  'Amaç 21 sayısını aşmadan kasanın elinden daha yüksek bir toplama ulaşmaktır.',
  'As (A) 1 veya 11 değerini alır; J, Q ve K kartları 10 puan sayılır.',
  'İlk iki kartta 21 (Blackjack) 3:2 oranında ödeme yapar. Kasa 17 ve üzerinde kalır.',
  'Aynı değerde iki kart gelirse elini Böl (Split) veya ilk hamlede bahsini 2x Katla (Double Down) yapabilirsin.',
  'Kasanın açık kartı As (A) ise Sigorta (Insurance) alabilirsin; kasa Blackjack yaparsa 2:1 öder.',
  '6 destelik adil kriptografik karıştırma kullanılır; hiçbir gizli strateji ipucu bulunmaz.',
];

function cryptoRandInt(max) {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / max) * max;
    let x = 0;
    do {
      crypto.getRandomValues(arr);
      x = arr[0];
    } while (x >= limit);
    return x % max;
  }
  return Math.floor(Math.random() * max);
}

function buildShoe() {
  const shoe = [];
  for (let d = 0; d < DECK_COUNT; d += 1) {
    for (const suit of SUIT_LIST) {
      for (const rank of RANKS) {
        shoe.push({ suit, rank, uid: `${d}-${suit.id}-${rank.id}` });
      }
    }
  }
  for (let i = shoe.length - 1; i > 0; i -= 1) {
    const j = cryptoRandInt(i + 1);
    [shoe[i], shoe[j]] = [shoe[j], shoe[i]];
  }
  return shoe;
}

function evaluateHand(cards) {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    total += c.rank.value;
    if (c.rank.id === 'ACE') aces += 1;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  const isSoft = aces > 0 && total <= 21;
  const isBlackjack = cards.length === 2 && total === 21;
  const isBust = total > 21;
  return { total, isSoft, isBlackjack, isBust };
}

function formatHandValue(cards, isSplitHand = false) {
  if (!cards.length) return '—';
  const ev = evaluateHand(cards);
  if (ev.isBust) return `${ev.total} · PATLADI`;
  if (ev.isBlackjack && !isSplitHand) return 'BLACKJACK!';
  if (ev.isSoft && ev.total < 21) return `${ev.total - 10} / ${ev.total}`;
  return String(ev.total);
}

function loadSavedBankroll() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return STARTING_CHIPS;
    const parsed = JSON.parse(raw);
    const val = Number(parsed?.bankroll);
    return Number.isFinite(val) && val >= 0 ? Math.floor(val) : STARTING_CHIPS;
  } catch {
    return STARTING_CHIPS;
  }
}

function saveBankroll(bankroll) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ bankroll: Math.floor(bankroll) }));
  } catch {
    // ignore storage errors
  }
}

function createPlayerSeat(id, name, chips) {
  return {
    id,
    name,
    chips,
    pendingBet: 0,
    lastBet: 50,
    insuranceBet: 0,
    hands: [],
  };
}

export const blackjackGame = {
  id: 'blackjack',
  title: 'VIP Blackjack 21',
  subtitle: 'Kasaya Karşı veya 2 Kişilik Masa',
  category: 'casino',
  badge: 'Casino · 1-2 Kişi',
  accent: '#3bc47d',
  iconSvg: ICON_SVG,
  rules: RULES,

  mount(container, ctx = {}) {
    const sound = ctx.sound || null;
    const play = (fn) => {
      try {
        sound?.[fn]?.();
      } catch {
        // ignore audio error
      }
    };

    const timers = new Set();
    let disposed = false;

    const schedule = (fn, ms) => {
      const id = setTimeout(() => {
        timers.delete(id);
        if (!disposed) fn();
      }, ms);
      timers.add(id);
      return id;
    };

    const p1Name = String(ctx.playerName || 'Oyuncu 1').trim() || 'Oyuncu 1';

    const state = {
      mode: '1p', // '1p' | '2p'
      phase: 'betting', // 'betting' | 'insurance' | 'playing' | 'dealer' | 'settled'
      shoe: buildShoe(),
      dealerCards: [],
      dealerRevealed: false,
      players: [createPlayerSeat(0, p1Name, loadSavedBankroll())],
      activeBetSeat: 0,
      activePlayerIdx: 0,
      activeHandIdx: 0,
      statusText: 'Fiş seçerek bahsini yerleştir ve Dağıt düğmesine bas.',
      statusTone: 'neutral',
    };

    function drawCard() {
      if (state.shoe.length < RESHUFFLE_THRESHOLD) {
        state.shoe = buildShoe();
      }
      return state.shoe.pop();
    }

    function persistSoloBankroll() {
      if (state.mode === '1p') {
        saveBankroll(state.players[0].chips);
      }
    }

    function switchMode(nextMode) {
      if (state.mode === nextMode) return;
      play('click');
      state.mode = nextMode;
      state.phase = 'betting';
      state.dealerCards = [];
      state.dealerRevealed = false;
      state.activeBetSeat = 0;
      state.activePlayerIdx = 0;
      state.activeHandIdx = 0;
      if (nextMode === '1p') {
        state.players = [createPlayerSeat(0, p1Name, loadSavedBankroll())];
      } else {
        state.players = [
          createPlayerSeat(0, p1Name, STARTING_CHIPS),
          createPlayerSeat(1, 'Oyuncu 2', STARTING_CHIPS),
        ];
      }
      state.statusText =
        nextMode === '2p'
          ? `${p1Name} ve Oyuncu 2 bahislerini seçip Dağıt düğmesine basın.`
          : 'Fiş seçerek bahsini yerleştir ve Dağıt düğmesine bas.';
      state.statusTone = 'neutral';
      render();
    }

    function placeChip(amount) {
      if (state.phase !== 'betting') return;
      const seat = state.players[state.activeBetSeat];
      if (!seat || seat.chips < amount) return;
      play('chip');
      seat.chips -= amount;
      seat.pendingBet += amount;
      persistSoloBankroll();
      render();
    }

    function clearPendingBet() {
      if (state.phase !== 'betting') return;
      const seat = state.players[state.activeBetSeat];
      if (!seat || seat.pendingBet <= 0) return;
      play('click');
      seat.chips += seat.pendingBet;
      seat.pendingBet = 0;
      persistSoloBankroll();
      render();
    }

    function rebetAll() {
      if (state.phase !== 'betting') return;
      let placed = false;
      for (const seat of state.players) {
        if (seat.pendingBet === 0 && seat.lastBet > 0 && seat.chips >= seat.lastBet) {
          seat.chips -= seat.lastBet;
          seat.pendingBet = seat.lastBet;
          placed = true;
        }
      }
      if (placed) {
        play('chip');
        persistSoloBankroll();
        render();
      }
    }

    function refillBankroll() {
      play('chip');
      for (const seat of state.players) {
        if (seat.chips === 0 && seat.pendingBet === 0) {
          seat.chips = STARTING_CHIPS;
        }
      }
      persistSoloBankroll();
      state.statusText = '+1000 Fiş eklendi! Yeni el için bahis koy.';
      state.statusTone = 'neutral';
      render();
    }

    function startDeal() {
      if (state.phase !== 'betting') return;
      const activeSeats = state.players.filter((p) => p.pendingBet > 0);
      if (activeSeats.length === 0) return;

      play('cardFlip');
      state.dealerCards = [drawCard(), drawCard()];
      state.dealerRevealed = false;

      for (const p of state.players) {
        p.insuranceBet = 0;
        if (p.pendingBet > 0) {
          p.lastBet = p.pendingBet;
          p.hands = [
            {
              cards: [drawCard(), drawCard()],
              bet: p.pendingBet,
              isSplit: false,
              doubled: false,
              stood: false,
              outcome: null,
              payout: 0,
            },
          ];
          p.pendingBet = 0;
        } else {
          p.hands = [];
        }
      }

      const dealerUp = state.dealerCards[0];
      const anyCanInsure = state.players.some(
        (p) => p.hands.length > 0 && p.chips >= Math.floor(p.hands[0].bet / 2)
      );

      if (dealerUp.rank.id === 'ACE' && anyCanInsure) {
        state.phase = 'insurance';
        state.statusText = 'Kasa As (A) açtı! Sigorta (Insurance) almak ister misin?';
        state.statusTone = 'neutral';
        render();
        return;
      }

      beginPlayerTurns();
    }

    function handleInsurance(takeInsurance) {
      if (state.phase !== 'insurance') return;
      play(takeInsurance ? 'chip' : 'click');

      if (takeInsurance) {
        for (const p of state.players) {
          if (p.hands.length > 0) {
            const cost = Math.floor(p.hands[0].bet / 2);
            if (cost > 0 && p.chips >= cost) {
              p.chips -= cost;
              p.insuranceBet = cost;
            }
          }
        }
        persistSoloBankroll();
      }

      const dealerEval = evaluateHand(state.dealerCards);
      if (dealerEval.isBlackjack) {
        state.dealerRevealed = true;
        settleRound();
        return;
      }

      beginPlayerTurns();
    }

    function findNextPlayableHand(startP, startH) {
      for (let pi = startP; pi < state.players.length; pi += 1) {
        const hands = state.players[pi].hands;
        const hStart = pi === startP ? startH : 0;
        for (let hi = hStart; hi < hands.length; hi += 1) {
          const hand = hands[hi];
          const ev = evaluateHand(hand.cards);
          if (!hand.stood && !ev.isBust && ev.total < 21) {
            return { pi, hi };
          }
        }
      }
      return null;
    }

    function beginPlayerTurns() {
      const next = findNextPlayableHand(0, 0);
      if (!next) {
        startDealerTurn();
        return;
      }
      state.phase = 'playing';
      state.activePlayerIdx = next.pi;
      state.activeHandIdx = next.hi;
      const seat = state.players[next.pi];
      state.statusText =
        state.mode === '2p'
          ? `Sıra ${seat.name}'de — Kart Çek veya Kal.`
          : 'Sıra sende — Kart Çek, Kal, 2x Katla veya Böl.';
      state.statusTone = 'neutral';
      render();
    }

    function advanceTurn() {
      const next = findNextPlayableHand(state.activePlayerIdx, state.activeHandIdx + 1);
      if (next) {
        state.activePlayerIdx = next.pi;
        state.activeHandIdx = next.hi;
        const seat = state.players[next.pi];
        state.statusText =
          state.mode === '2p'
            ? `Sıra ${seat.name}'de.`
            : seat.hands.length > 1
              ? `El ${next.hi + 1} oynanıyor.`
              : 'Sıra sende.';
        render();
      } else {
        startDealerTurn();
      }
    }

    function getCurrentContext() {
      if (state.phase !== 'playing') return null;
      const seat = state.players[state.activePlayerIdx];
      if (!seat) return null;
      const hand = seat.hands[state.activeHandIdx];
      if (!hand) return null;
      return { seat, hand };
    }

    function canDouble(seat, hand) {
      return hand.cards.length === 2 && seat.chips >= hand.bet;
    }

    function canSplit(seat, hand) {
      return (
        hand.cards.length === 2 &&
        seat.hands.length < 2 &&
        seat.chips >= hand.bet &&
        hand.cards[0].rank.value === hand.cards[1].rank.value
      );
    }

    function onHit() {
      const cur = getCurrentContext();
      if (!cur) return;
      play('cardFlip');
      cur.hand.cards.push(drawCard());
      const ev = evaluateHand(cur.hand.cards);
      if (ev.isBust || ev.total === 21) {
        cur.hand.stood = true;
        render();
        schedule(() => advanceTurn(), 340);
      } else {
        render();
      }
    }

    function onStand() {
      const cur = getCurrentContext();
      if (!cur) return;
      play('click');
      cur.hand.stood = true;
      advanceTurn();
    }

    function onDouble() {
      const cur = getCurrentContext();
      if (!cur || !canDouble(cur.seat, cur.hand)) return;
      play('chip');
      cur.seat.chips -= cur.hand.bet;
      cur.hand.bet *= 2;
      cur.hand.doubled = true;
      cur.hand.cards.push(drawCard());
      cur.hand.stood = true;
      persistSoloBankroll();
      render();
      schedule(() => advanceTurn(), 420);
    }

    function onSplit() {
      const cur = getCurrentContext();
      if (!cur || !canSplit(cur.seat, cur.hand)) return;
      play('cardFlip');
      cur.seat.chips -= cur.hand.bet;
      const [c1, c2] = cur.hand.cards;
      const bet = cur.hand.bet;
      const hand1 = {
        cards: [c1, drawCard()],
        bet,
        isSplit: true,
        doubled: false,
        stood: false,
        outcome: null,
        payout: 0,
      };
      const hand2 = {
        cards: [c2, drawCard()],
        bet,
        isSplit: true,
        doubled: false,
        stood: false,
        outcome: null,
        payout: 0,
      };
      cur.seat.hands.splice(state.activeHandIdx, 1, hand1, hand2);
      persistSoloBankroll();

      const ev1 = evaluateHand(hand1.cards);
      if (ev1.total === 21) {
        hand1.stood = true;
        advanceTurn();
      } else {
        render();
      }
    }

    function startDealerTurn() {
      state.phase = 'dealer';
      state.dealerRevealed = true;
      play('cardFlip');
      state.statusText = 'Kasa kartını açıyor...';
      state.statusTone = 'neutral';
      render();

      const anyLiveHand = state.players.some((p) =>
        p.hands.some((h) => !evaluateHand(h.cards).isBust)
      );

      if (!anyLiveHand) {
        schedule(() => settleRound(), 420);
        return;
      }

      const drawStep = () => {
        const dEval = evaluateHand(state.dealerCards);
        if (dEval.total < 17) {
          play('cardFlip');
          state.dealerCards.push(drawCard());
          render();
          schedule(drawStep, 480);
        } else {
          schedule(() => settleRound(), 320);
        }
      };

      schedule(drawStep, 480);
    }

    function settleRound() {
      state.phase = 'settled';
      state.dealerRevealed = true;
      const dEval = evaluateHand(state.dealerCards);

      let soloNet = 0;
      let soloWins = 0;
      let soloLosses = 0;

      for (const p of state.players) {
        if (p.insuranceBet > 0) {
          if (dEval.isBlackjack) {
            p.chips += p.insuranceBet * 3;
            if (p.id === 0) soloNet += p.insuranceBet * 2;
          } else if (p.id === 0) {
            soloNet -= p.insuranceBet;
          }
        }

        for (const h of p.hands) {
          const pEval = evaluateHand(h.cards);
          const isNaturalBj = pEval.isBlackjack && !h.isSplit;

          if (pEval.isBust) {
            h.outcome = 'PATLADI';
            h.outcomeTone = 'lose';
            h.payout = 0;
            if (p.id === 0) {
              soloNet -= h.bet;
              soloLosses += 1;
            }
          } else if (isNaturalBj && !dEval.isBlackjack) {
            const winReturn = Math.floor(h.bet * 2.5);
            p.chips += winReturn;
            h.outcome = 'BLACKJACK!';
            h.outcomeTone = 'win';
            h.payout = winReturn - h.bet;
            if (p.id === 0) {
              soloNet += h.payout;
              soloWins += 1;
            }
          } else if (dEval.isBlackjack && !isNaturalBj) {
            h.outcome = 'KASA 21';
            h.outcomeTone = 'lose';
            h.payout = 0;
            if (p.id === 0) {
              soloNet -= h.bet;
              soloLosses += 1;
            }
          } else if (dEval.isBust || pEval.total > dEval.total) {
            p.chips += h.bet * 2;
            h.outcome = 'KAZANDI';
            h.outcomeTone = 'win';
            h.payout = h.bet;
            if (p.id === 0) {
              soloNet += h.bet;
              soloWins += 1;
            }
          } else if (pEval.total === dEval.total) {
            p.chips += h.bet;
            h.outcome = 'BERABERE';
            h.outcomeTone = 'push';
            h.payout = 0;
          } else {
            h.outcome = 'KAYBETTİ';
            h.outcomeTone = 'lose';
            h.payout = 0;
            if (p.id === 0) {
              soloNet -= h.bet;
              soloLosses += 1;
            }
          }
        }
      }

      persistSoloBankroll();

      if (state.mode === '1p') {
        if (soloNet > 0) {
          play('win');
          state.statusText = `Tebrikler! +${soloNet} Fiş kazandın.`;
          state.statusTone = 'win';
          ctx.recordResult?.({ outcome: 'win', score: state.players[0].chips, label: `+${soloNet} Fiş` });
        } else if (soloNet < 0) {
          play('lose');
          state.statusText = `Kasa kazandı (${soloNet} Fiş).`;
          state.statusTone = 'lose';
          ctx.recordResult?.({ outcome: 'loss', score: state.players[0].chips });
        } else {
          play('draw');
          state.statusText = 'Berabere! Bahsin iade edildi.';
          state.statusTone = 'neutral';
          ctx.recordResult?.({ outcome: 'draw', score: state.players[0].chips });
        }
      } else {
        const anyWin = state.players.some((p) => p.hands.some((h) => h.outcomeTone === 'win'));
        play(anyWin ? 'win' : 'draw');
        state.statusText = 'El tamamlandı! Yeni el için bahis koyabilirsiniz.';
        state.statusTone = anyWin ? 'win' : 'neutral';
        if (soloWins > soloLosses) {
          ctx.recordResult?.({ outcome: 'win', score: state.players[0].chips });
        } else if (soloLosses > soloWins) {
          ctx.recordResult?.({ outcome: 'loss', score: state.players[0].chips });
        } else {
          ctx.recordResult?.({ outcome: 'draw', score: state.players[0].chips });
        }
      }

      render();
    }

    function nextRound() {
      play('click');
      state.phase = 'betting';
      state.dealerCards = [];
      state.dealerRevealed = false;
      state.activeBetSeat = 0;
      for (const p of state.players) {
        p.hands = [];
        p.pendingBet = 0;
        p.insuranceBet = 0;
      }
      state.statusText = 'Yeni el için bahislerini yerleştir.';
      state.statusTone = 'neutral';
      render();
    }

    function render() {
      const is2p = state.mode === '2p';
      const dealerVisibleCards = state.dealerRevealed
        ? state.dealerCards
        : state.dealerCards.slice(0, 1);
      const dealerValText =
        state.dealerCards.length === 0
          ? '—'
          : state.dealerRevealed
            ? formatHandValue(state.dealerCards)
            : `${evaluateHand(dealerVisibleCards).total} + ?`;
      const dealerEval = state.dealerRevealed ? evaluateHand(state.dealerCards) : null;
      const dealerPillCls = dealerEval?.isBust
        ? 'is-bust'
        : dealerEval?.isBlackjack
          ? 'is-bj'
          : '';

      const dealerCardsHtml =
        state.dealerCards.length === 0
          ? `<div class="mg-bj-placeholder"></div><div class="mg-bj-placeholder"></div>`
          : state.dealerCards
              .map((c, idx) =>
                renderPlayingCardHtml(c, {
                  faceDown: idx === 1 && !state.dealerRevealed,
                  isNew: false,
                  compact: false,
                })
              )
              .join('');

      const seatsHtml = state.players
        .map((seat, pi) => {
          const isBetActive = state.phase === 'betting' && state.activeBetSeat === pi;
          const isPlayActive = state.phase === 'playing' && state.activePlayerIdx === pi;
          const activeHand =
            seat.hands.length > 0
              ? seat.hands[isPlayActive ? state.activeHandIdx : 0]
              : null;

          const handsHtml =
            seat.hands.length === 0
              ? `<div class="mg-bj-cards"><div class="mg-bj-placeholder"></div></div>`
              : `
                ${
                  seat.hands.length > 1
                    ? `<div class="mg-bj-hands-tabs">
                        ${seat.hands
                          .map(
                            (_, hi) =>
                              `<span class="mg-bj-hand-tab ${isPlayActive && state.activeHandIdx === hi ? 'is-active' : ''}">El ${hi + 1}</span>`
                          )
                          .join('')}
                       </div>`
                    : ''
                }
                ${seat.hands
                  .map((h, hi) => {
                    const ev = evaluateHand(h.cards);
                    const valCls = ev.isBust
                      ? 'is-bust'
                      : ev.isBlackjack && !h.isSplit
                        ? 'is-bj'
                        : h.outcomeTone === 'win'
                          ? 'is-win'
                          : '';
                    return `
                      <div class="mg-bj-cards">
                        ${h.cards
                          .map((c) =>
                            renderPlayingCardHtml(c, {
                              faceDown: false,
                              compact: is2p || seat.hands.length > 1,
                            })
                          )
                          .join('')}
                      </div>
                      <div class="mg-bj-bet-row">
                        <span>Bahis: <strong>${h.bet}</strong>${h.doubled ? ' (2x)' : ''}</span>
                        <span class="mg-bj-value-pill ${valCls}">${formatHandValue(h.cards, h.isSplit)}</span>
                      </div>
                      ${
                        h.outcome
                          ? `<div style="display:flex;justify-content:center;"><span class="mg-bj-outcome is-${h.outcomeTone}">${h.outcome}${h.payout > 0 ? ` +${h.payout}` : ''}</span></div>`
                          : ''
                      }
                    `;
                  })
                  .join('')}
              `;

          return `
            <div class="mg-bj-seat ${isBetActive || isPlayActive ? 'is-active' : ''}" data-seat="${pi}">
              <div class="mg-bj-seat-top">
                <span class="mg-bj-seat-name">${escapeHtml(seat.name)}</span>
                <span class="mg-bj-seat-bank">${seat.chips} Fiş</span>
              </div>
              ${handsHtml}
              ${
                state.phase === 'betting'
                  ? `<div class="mg-bj-bet-row">
                      <span>Masadaki Bahis</span>
                      <strong style="color:var(--gold-soft)">${seat.pendingBet} Fiş</strong>
                    </div>`
                  : ''
              }
            </div>
          `;
        })
        .join('');

      let controlsHtml = '';
      if (state.phase === 'betting') {
        const activeSeat = state.players[state.activeBetSeat];
        const totalPending = state.players.reduce((s, p) => s + p.pendingBet, 0);
        const needsRefill = state.players.some((p) => p.chips === 0 && p.pendingBet === 0);
        const canRebet = state.players.some(
          (p) => p.pendingBet === 0 && p.lastBet > 0 && p.chips >= p.lastBet
        );

        controlsHtml = `
          ${
            is2p
              ? `<div class="mg-bj-btn-row">
                  <button type="button" class="mg-bj-btn ${state.activeBetSeat === 0 ? 'is-warn' : ''}" data-act="seat" data-val="0">${escapeHtml(p1Name)} Bahis</button>
                  <button type="button" class="mg-bj-btn ${state.activeBetSeat === 1 ? 'is-warn' : ''}" data-act="seat" data-val="1">Oyuncu 2 Bahis</button>
                 </div>`
              : ''
          }
          <div class="mg-bj-chips">
            ${CHIP_DENOMS.map(
              (d) => `
                <button type="button" class="mg-bj-chip-btn" data-act="chip" data-val="${d}" ${activeSeat.chips < d ? 'disabled' : ''} aria-label="${d} Fiş">
                  ${renderCasinoChipSvg(d)}
                </button>
              `
            ).join('')}
          </div>
          <div class="mg-bj-btn-row ${needsRefill ? 'is-three' : ''}">
            <button type="button" class="mg-bj-btn" data-act="clear" ${activeSeat.pendingBet <= 0 ? 'disabled' : ''}>Temizle</button>
            <button type="button" class="mg-bj-btn" data-act="rebet" ${!canRebet ? 'disabled' : ''}>Son Bahis</button>
            ${needsRefill ? `<button type="button" class="mg-bj-btn is-warn" data-act="refill">+1000 Fiş</button>` : ''}
          </div>
          <button type="button" class="mg-bj-btn is-primary" data-act="deal" ${totalPending <= 0 ? 'disabled' : ''}>Kartları Dağıt</button>
        `;
      } else if (state.phase === 'insurance') {
        controlsHtml = `
          <div class="mg-bj-btn-row">
            <button type="button" class="mg-bj-btn is-warn" data-act="insure-yes">Sigorta Al</button>
            <button type="button" class="mg-bj-btn is-primary" data-act="insure-no">Sigortasız Devam</button>
          </div>
        `;
      } else if (state.phase === 'playing') {
        const cur = getCurrentContext();
        const allowDouble = cur ? canDouble(cur.seat, cur.hand) : false;
        const allowSplit = cur ? canSplit(cur.seat, cur.hand) : false;
        controlsHtml = `
          <div class="mg-bj-btn-row">
            <button type="button" class="mg-bj-btn is-emerald" data-act="hit">Kart Çek</button>
            <button type="button" class="mg-bj-btn is-primary" data-act="stand">Kal</button>
          </div>
          <div class="mg-bj-btn-row">
            <button type="button" class="mg-bj-btn is-warn" data-act="double" ${allowDouble ? '' : 'disabled'}>2x Katla</button>
            <button type="button" class="mg-bj-btn" data-act="split" ${allowSplit ? '' : 'disabled'}>Böl (Split)</button>
          </div>
        `;
      } else if (state.phase === 'dealer') {
        controlsHtml = `<button type="button" class="mg-bj-btn" disabled>Kasa oynuyor...</button>`;
      } else {
        const needsRefill = state.players.some((p) => p.chips === 0);
        controlsHtml = `
          <div class="mg-bj-btn-row ${needsRefill ? '' : ''}">
            ${needsRefill ? `<button type="button" class="mg-bj-btn is-warn" data-act="refill">+1000 Fiş Yenile</button>` : ''}
            <button type="button" class="mg-bj-btn is-primary" data-act="next" ${needsRefill ? '' : 'style="grid-column: 1 / -1;"'}>Yeni El</button>
          </div>
        `;
      }

      container.innerHTML = `
        <div class="mg-bj-root">
          <div class="mg-bj-top">
            <div class="mg-bj-modes" role="tablist">
              <button type="button" class="mg-bj-mode-btn ${state.mode === '1p' ? 'is-active' : ''}" data-mode="1p">1 Kişi</button>
              <button type="button" class="mg-bj-mode-btn ${state.mode === '2p' ? 'is-active' : ''}" data-mode="2p">2 Kişilik Masa</button>
            </div>
            <span class="mg-bj-shoe">Deste: ${state.shoe.length} kart</span>
          </div>

          <div class="mg-bj-table">
            <div class="mg-bj-zone">
              <div class="mg-bj-zone-head">
                <span class="mg-bj-zone-label">Kasa (Dealer)</span>
                <span class="mg-bj-value-pill ${dealerPillCls}">${dealerValText}</span>
              </div>
              <div class="mg-bj-cards">${dealerCardsHtml}</div>
            </div>

            <div class="mg-bj-table-arc">BLACKJACK 3:2 ÖDER · KASA 17'DE KALIR</div>

            <div class="mg-bj-seats ${is2p ? 'is-two' : ''}">
              ${seatsHtml}
            </div>
          </div>

          <div class="mg-bj-status ${state.statusTone === 'win' ? 'is-win' : state.statusTone === 'lose' ? 'is-lose' : ''}">
            ${state.statusText}
          </div>

          <div class="mg-bj-controls">
            ${controlsHtml}
          </div>
        </div>
      `;

      container.querySelectorAll('[data-mode]').forEach((btn) => {
        btn.addEventListener('click', () => switchMode(btn.dataset.mode));
      });
      container.querySelectorAll('[data-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const act = btn.dataset.act;
          if (act === 'chip') placeChip(Number(btn.dataset.val));
          else if (act === 'seat') {
            state.activeBetSeat = Number(btn.dataset.val);
            play('click');
            render();
          } else if (act === 'clear') clearPendingBet();
          else if (act === 'rebet') rebetAll();
          else if (act === 'refill') refillBankroll();
          else if (act === 'deal') startDeal();
          else if (act === 'insure-yes') handleInsurance(true);
          else if (act === 'insure-no') handleInsurance(false);
          else if (act === 'hit') onHit();
          else if (act === 'stand') onStand();
          else if (act === 'double') onDouble();
          else if (act === 'split') onSplit();
          else if (act === 'next') nextRound();
        });
      });
    }

    render();

    return () => {
      disposed = true;
      for (const id of timers) clearTimeout(id);
      timers.clear();
    };
  },
};
