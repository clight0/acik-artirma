import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';

import { getPackById } from './data/packs.js';
import {
  allPlayersComplete,
  applyBid,
  applyPass,
  createGameState,
  getEligibleBidders,
  isDualLandscapeMode,
  isQuadTabletopMode,
  pickNextLot,
  settleCurrentLot,
} from './game/engine.js';
import { decideBotAction } from './game/bot.js';
import { simulateTournament } from './game/simulator.js';
import { setScreenOrientation } from './services/orientation.js';
import { sound } from './services/sound.js';
import {
  fetchAnnouncements,
  getLatestUnseenPopupMessage,
  getUnreadCount,
} from './services/announcements.js';
import { checkForAppUpdate } from './services/updater.js';
import { renderHomeView, updateHomeBoardUI } from './ui/homeView.js';
import {
  renderAuctionView,
  resetAuctionViewCache,
  triggerAntiSnipeVisual,
  updateTimerUI,
} from './ui/auctionView.js';
import { renderSquadView } from './ui/squadView.js';
import { renderLiveMatchView, stopLiveMatchView } from './ui/liveMatchView.js';
import { renderResultView } from './ui/resultView.js';
import { showUpdateModal } from './ui/updateModal.js';
import { openMessageBoardModal } from './ui/messageBoardModal.js';

const PREFS_KEY = 'acik_artirma_prefs_v1';

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function savePrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // sessizce yoksay
  }
}

const saved = loadPrefs();
const config = {
  packId: saved.packId || 'football',
  modeId: saved.modeId || 'bot-2',
  local2Layout: saved.local2Layout === 'portrait' ? 'portrait' : 'landscape',
  soundEnabled: saved.soundEnabled !== undefined ? saved.soundEnabled : true,
};
sound.setEnabled(config.soundEnabled);

const appEl = document.getElementById('app');

let screen = 'home'; // 'home' | 'auction' | 'squad' | 'live-match' | 'result'
let gameState = null;
let selectedSquadPlayerId = null;
let matchResult = null;
let tickInterval = null;
let lastTickMs = 0;
let lastWholeSecond = 10;
let settleTimeout = null;
let botTimeouts = [];
let announcementsList = [];
let latestKnownApkUrl = null;
let lastCheckAt = 0;
let pendingPopupCheck = false;

function refreshHomeBoard() {
  if (screen !== 'home') return;
  updateHomeBoardUI(appEl, {
    unreadCount: getUnreadCount(announcementsList),
    latestMessage: announcementsList[0] || null,
    latestApkUrl: latestKnownApkUrl,
  });
}

function openBoard() {
  openMessageBoardModal({
    initialMessages: announcementsList.length > 0 ? announcementsList : null,
    onMessagesChanged(nextMessages) {
      announcementsList = nextMessages;
      refreshHomeBoard();
    },
  });
}

function maybeShowAutoAnnouncement() {
  if (screen !== 'home') return;
  if (document.getElementById('update-modal-backdrop')) {
    pendingPopupCheck = true;
    return;
  }
  const popupMsg = getLatestUnseenPopupMessage(announcementsList);
  if (popupMsg && !document.getElementById('message-board-backdrop')) {
    pendingPopupCheck = false;
    openBoard();
  }
}

function clearTimers() {
  stopLiveMatchView();
  if (tickInterval) {
    clearInterval(tickInterval);
    tickInterval = null;
  }
  if (settleTimeout) {
    clearTimeout(settleTimeout);
    settleTimeout = null;
  }
  botTimeouts.forEach((id) => clearTimeout(id));
  botTimeouts = [];
}

function clearBotTimeouts() {
  botTimeouts.forEach((id) => clearTimeout(id));
  botTimeouts = [];
}

function shouldUseLandscape(mode) {
  if (isQuadTabletopMode(mode)) return true;
  if (isDualLandscapeMode(mode)) return config.local2Layout !== 'portrait';
  return false;
}

function showHome() {
  clearTimers();
  setScreenOrientation('portrait');
  screen = 'home';
  gameState = null;
  matchResult = null;
  resetAuctionViewCache();

  renderHomeView(
    appEl,
    {
      ...config,
      unreadCount: getUnreadCount(announcementsList),
      latestMessage: announcementsList[0] || null,
      latestApkUrl: latestKnownApkUrl,
    },
    {
      onToggleSound() {
        config.soundEnabled = !config.soundEnabled;
        sound.setEnabled(config.soundEnabled);
        savePrefs(config);
      },
      onSelectMode(modeId) {
        config.modeId = modeId;
        savePrefs(config);
      },
      onSelectLocal2Layout(layout) {
        config.local2Layout = layout === 'portrait' ? 'portrait' : 'landscape';
        savePrefs(config);
      },
      onSelectPack(packId) {
        const pack = getPackById(packId);
        if (!pack.available) return;
        config.packId = packId;
        savePrefs(config);
      },
      onOpenMessageBoard: openBoard,
      onStart() {
        sound.ensureContext();
        startNewGame();
      },
    }
  );
}

function startNewGame() {
  clearTimers();
  const pack = getPackById(config.packId);
  gameState = createGameState(pack, config.modeId);
  selectedSquadPlayerId = gameState.players[0].id;
  matchResult = null;
  resetAuctionViewCache();
  setScreenOrientation(shouldUseLandscape(gameState.mode) ? 'landscape' : 'portrait');
  screen = 'auction';
  startNextRound();
}

function auctionHandlers() {
  return {
    onExit: showHome,
    onOpenSquad: () => openSquadView(false),
    onSwitchHuman(playerId) {
      if (!gameState || gameState.phase !== 'bidding') return;
      gameState.activeHumanId = playerId;
      renderCurrentAuction();
    },
    onBid(playerId, amount, isBig) {
      if (!gameState || gameState.phase !== 'bidding') return;
      const res = applyBid(gameState, playerId, amount);
      if (!res.ok) return;

      sound.bid(isBig);
      if (res.antiSniped) {
        sound.antiSnipe();
        triggerAntiSnipeVisual(appEl);
      }

      if (res.roundFinished) {
        finishCurrentLot();
      } else {
        renderCurrentAuction();
        scheduleBotReactions();
      }
    },
    onPass(playerId) {
      if (!gameState || gameState.phase !== 'bidding') return;
      const res = applyPass(gameState, playerId);
      if (!res.ok) return;
      sound.pass();

      if (res.roundFinished) {
        finishCurrentLot();
      } else {
        renderCurrentAuction();
        scheduleBotReactions();
      }
    },
    onHammerSell() {
      if (
        !gameState ||
        gameState.phase !== 'bidding' ||
        !gameState.highestBidderId ||
        !gameState.players.every((p) => p.isHuman)
      ) {
        return;
      }
      finishCurrentLot();
    },
    onFastForward() {
      fastForwardRemainingRounds();
    },
  };
}

function renderCurrentAuction() {
  if (!gameState || screen !== 'auction') return;
  renderAuctionView(appEl, gameState, config, auctionHandlers());
}

function startNextRound() {
  clearBotTimeouts();
  if (!gameState) return;

  if (allPlayersComplete(gameState)) {
    clearTimers();
    sound.whistle();
    openSquadView(true);
    return;
  }

  const lot = pickNextLot(gameState);
  if (!lot) {
    clearTimers();
    openSquadView(true);
    return;
  }

  lastWholeSecond = gameState.timeLeft !== null ? Math.ceil(gameState.timeLeft) : 0;
  renderCurrentAuction();

  // Ücretli teklif verebilecek kimse kalmadıysa (ör. AI kadrosu doldu veya herkesin bakiyesi bitti),
  // kartı kısa bir beklemenin ardından bedelsiz (0.00 TL) olarak eksik kadroya ata.
  if (getEligibleBidders(gameState).length === 0) {
    settleTimeout = setTimeout(() => {
      finishCurrentLot();
    }, 450);
    return;
  }

  if (!gameState.pack.noTimeLimit) {
    startCountdownLoop();
  }
  scheduleBotReactions();
}

function startCountdownLoop() {
  if (tickInterval) clearInterval(tickInterval);
  if (!gameState || gameState.pack.noTimeLimit || gameState.timeLeft === null) return;
  lastTickMs = Date.now();

  tickInterval = setInterval(() => {
    if (!gameState || screen !== 'auction' || gameState.phase !== 'bidding') return;
    if (gameState.pack.noTimeLimit || gameState.timeLeft === null) {
      clearInterval(tickInterval);
      tickInterval = null;
      return;
    }

    const now = Date.now();
    const dt = (now - lastTickMs) / 1000;
    lastTickMs = now;

    gameState.timeLeft = Math.max(0, gameState.timeLeft - dt);
    updateTimerUI(appEl, gameState);

    const whole = Math.ceil(gameState.timeLeft);
    if (whole < lastWholeSecond && whole > 0 && whole <= 3) {
      sound.tick(true);
    }
    lastWholeSecond = whole;

    if (gameState.timeLeft <= 0) {
      finishCurrentLot();
    }
  }, 100);
}

function scheduleBotReactions() {
  clearBotTimeouts();
  if (!gameState || gameState.phase !== 'bidding' || screen !== 'auction') return;

  const humansActive = gameState.players.some(
    (p) =>
      p.isHuman &&
      p.squad.length < gameState.pack.squadSize &&
      !gameState.passedIds.includes(p.id)
  );
  const fastMode = !humansActive;

  const bots = gameState.players.filter((p) => !p.isHuman);
  bots.forEach((bot) => {
    const decision = decideBotAction(gameState, bot, fastMode);
    if (!decision) return;

    const tId = setTimeout(() => {
      if (!gameState || screen !== 'auction' || gameState.phase !== 'bidding') return;
      if (gameState.highestBidderId === bot.id || gameState.passedIds.includes(bot.id)) return;

      if (decision.type === 'bid') {
        const res = applyBid(gameState, bot.id, decision.amount);
        if (!res.ok) return;
        sound.bid(false);
        if (res.antiSniped) {
          sound.antiSnipe();
          triggerAntiSnipeVisual(appEl);
        }
        if (res.roundFinished) {
          finishCurrentLot();
        } else {
          renderCurrentAuction();
          scheduleBotReactions();
        }
      } else {
        const res = applyPass(gameState, bot.id);
        if (!res.ok) return;
        if (res.roundFinished) {
          finishCurrentLot();
        } else {
          renderCurrentAuction();
        }
      }
    }, decision.delayMs);

    botTimeouts.push(tId);
  });
}

function finishCurrentLot() {
  if (!gameState || gameState.phase !== 'bidding') return;
  clearBotTimeouts();
  if (tickInterval) {
    clearInterval(tickInterval);
    tickInterval = null;
  }

  const settled = settleCurrentLot(gameState);
  if (settled.outcome === 'sold') {
    sound.sold();
  } else {
    sound.unsold();
  }

  renderCurrentAuction();

  const waitMs = settled.outcome === 'sold' ? (settled.info?.isFree ? 750 : 1450) : 950;
  settleTimeout = setTimeout(() => {
    startNextRound();
  }, waitMs);
}

function fastForwardRemainingRounds() {
  if (!gameState) return;
  clearTimers();

  let safety = 200;
  while (!allPlayersComplete(gameState) && safety > 0) {
    safety -= 1;
    const lot = pickNextLot(gameState);
    if (!lot) break;

    let inner = 24;
    while (gameState.phase === 'bidding' && inner > 0) {
      inner -= 1;
      let acted = false;
      for (const bot of gameState.players.filter((p) => !p.isHuman)) {
        const decision = decideBotAction(gameState, bot, true);
        if (!decision) continue;
        if (decision.type === 'bid') {
          const res = applyBid(gameState, bot.id, decision.amount);
          if (res.ok) {
            acted = true;
            if (res.roundFinished) break;
          }
        } else {
          const res = applyPass(gameState, bot.id);
          if (res.ok) {
            acted = true;
            if (res.roundFinished) break;
          }
        }
      }
      if (!acted) break;
    }

    settleCurrentLot(gameState);
  }

  sound.whistle();
  openSquadView(true);
}

function openSquadView(isDraftFinished) {
  if (!gameState) return;
  clearBotTimeouts();
  if (tickInterval) {
    clearInterval(tickInterval);
    tickInterval = null;
  }
  if (!isDraftFinished && gameState.phase === 'bidding') {
    gameState.pausedFromPhase = 'bidding';
    gameState.phase = 'paused';
  }
  screen = 'squad';

  renderSquadView(appEl, gameState, selectedSquadPlayerId, isDraftFinished, {
    onSelectPlayer(playerId) {
      selectedSquadPlayerId = playerId;
      openSquadView(isDraftFinished);
    },
    onResume() {
      if (!gameState) return;
      const resumePhase = gameState.pausedFromPhase;
      gameState.pausedFromPhase = null;
      screen = 'auction';
      if (resumePhase === 'bidding') {
        gameState.phase = 'bidding';
        renderCurrentAuction();
        if (!gameState.pack.noTimeLimit) {
          startCountdownLoop();
        }
        scheduleBotReactions();
      } else {
        startNextRound();
      }
    },
    onSimulate() {
      runSimulation();
    },
    onHome: showHome,
  });
}

function openLiveMatchView() {
  if (!matchResult) return;
  clearTimers();
  screen = 'live-match';
  renderLiveMatchView(appEl, matchResult, {
    onFinish: openResultView,
  });
}

function openResultView() {
  if (!matchResult) return;
  clearTimers();
  screen = 'result';
  renderResultView(appEl, matchResult, {
    onReplayMatch() {
      openLiveMatchView();
    },
    onResimulate() {
      runSimulation();
    },
    onViewSquads() {
      openSquadView(true);
    },
    onPlayAgain() {
      startNewGame();
    },
    onHome: showHome,
  });
}

function runSimulation() {
  if (!gameState) return;
  clearTimers();
  matchResult = simulateTournament(gameState.players, gameState.pack);
  openLiveMatchView();
}

async function runStartupChecks() {
  lastCheckAt = Date.now();

  const updatePromise = checkForAppUpdate().then((info) => {
    latestKnownApkUrl = info.apkUrl;
    refreshHomeBoard();
    if (info.hasUpdate && screen === 'home') {
      showUpdateModal(info, {
        onClose() {
          if (pendingPopupCheck) {
            maybeShowAutoAnnouncement();
          }
        },
      });
    }
    return info;
  });

  const announcementsPromise = fetchAnnouncements().then((list) => {
    announcementsList = list;
    refreshHomeBoard();
    maybeShowAutoAnnouncement();
    return list;
  });

  await Promise.allSettled([updatePromise, announcementsPromise]);
}

function initApp() {
  showHome();
  runStartupChecks();

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (screen !== 'home') return;
    if (Date.now() - lastCheckAt < 60_000) return;
    runStartupChecks();
  });
}

// Uygulamayı başlat
initApp();
