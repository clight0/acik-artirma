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
  fetchAnnouncementsWithPolicy,
  getLatestUnseenPopupMessage,
  getUnreadCount,
} from './services/announcements.js';
import { buildDirectApkUrl, checkForAppUpdate, compareSemver } from './services/updater.js';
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
import { openAdminMessagePopup, openMessageBoardModal } from './ui/messageBoardModal.js';
import { openChatModal } from './ui/chatModal.js';
import { openRequestBoxModal } from './ui/requestBoxModal.js';
import { openLeaderboardModal, openUsernameGateModal } from './ui/leaderboardModal.js';
import {
  getPlayerOneDisplayName,
  getSavedPlayerProfile,
  startPlaytimeTracker,
  syncOwnPlayerProfile,
} from './services/leaderboard.js';
import {
  getMiniGameById,
  getVisibleMiniGames,
  isSecretCasinoUnlocked,
  unlockSecretCasino,
} from './minigames/index.js';
import { renderMiniGamesHub, renderMiniGameStage } from './minigames/hubView.js';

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
const savedPack = getPackById(saved.packId || 'football');
const config = {
  packId: savedPack.available ? savedPack.id : 'football',
  modeId: saved.modeId || 'bot-2',
  local2Layout: saved.local2Layout === 'portrait' ? 'portrait' : 'landscape',
  soundEnabled: saved.soundEnabled !== undefined ? saved.soundEnabled : true,
};
sound.setEnabled(config.soundEnabled);

const appEl = document.getElementById('app');

let screen = 'home'; // 'home' | 'auction' | 'squad' | 'live-match' | 'result' | 'minigames-hub' | 'minigames-stage'
let gameState = null;
let selectedSquadPlayerId = null;
let matchResult = null;
let tickInterval = null;
let lastTickMs = 0;
let lastWholeSecond = 10;
let settleTimeout = null;
let botTimeouts = [];
let announcementsList = [];
let currentUpdatePolicy = { enabled: false, version: '', mandatory: false, note: '' };
let latestReleaseVersion = '';
let latestKnownApkUrl = null;
let lastCheckAt = 0;
let pendingPopupCheck = false;
let mandatoryUpdateInfo = null;
let miniGameCleanup = null;
let lastMiniGameCategory = 'all';

function enforceMandatoryUpdate() {
  if (!mandatoryUpdateInfo) return false;
  document.getElementById('message-board-backdrop')?.remove();
  document.getElementById('admin-popup-backdrop')?.remove();
  document.getElementById('username-gate-backdrop')?.remove();
  showUpdateModal(mandatoryUpdateInfo, { mandatory: true });
  return true;
}

function openMandatoryUsernameGate() {
  if (mandatoryUpdateInfo) return;
  openUsernameGateModal({
    onClaimed() {
      refreshHomeBoard();
      if (screen === 'home') {
        showHome();
      }
      maybeShowAutoAnnouncement();
    },
  });
}

function requireUsername() {
  if (enforceMandatoryUpdate()) return false;
  if (getSavedPlayerProfile()?.displayName) return true;
  openMandatoryUsernameGate();
  return false;
}

function refreshHomeBoard() {
  if (screen !== 'home') return;
  updateHomeBoardUI(appEl, {
    unreadCount: getUnreadCount(announcementsList),
    latestMessage: announcementsList[0] || null,
    latestApkUrl: latestKnownApkUrl,
    playerName: getSavedPlayerProfile()?.displayName || '',
  });
}

function openBoard() {
  if (!requireUsername()) return;
  openMessageBoardModal({
    initialMessages: announcementsList.length > 0 ? announcementsList : null,
    initialUpdatePolicy: currentUpdatePolicy,
    latestReleaseVersion,
    onMessagesChanged(nextMessages) {
      announcementsList = nextMessages;
      refreshHomeBoard();
    },
    onPolicyChanged(nextPolicy) {
      currentUpdatePolicy = nextPolicy;
    },
  });
}

function maybeShowAutoAnnouncement() {
  if (mandatoryUpdateInfo || screen !== 'home') return;
  if (!getSavedPlayerProfile()?.displayName) return;
  if (document.getElementById('update-modal-backdrop') || document.getElementById('username-gate-backdrop')) {
    pendingPopupCheck = true;
    return;
  }
  const popupMsg = getLatestUnseenPopupMessage(announcementsList);
  if (
    popupMsg &&
    !document.getElementById('message-board-backdrop') &&
    !document.getElementById('admin-popup-backdrop')
  ) {
    pendingPopupCheck = false;
    openAdminMessagePopup(popupMsg, {
      onClose: refreshHomeBoard,
      onOpenBoard: openBoard,
    });
  }
}

function clearTimers() {
  stopLiveMatchView();
  if (typeof miniGameCleanup === 'function') {
    try {
      miniGameCleanup();
    } catch {
      // ignore
    }
    miniGameCleanup = null;
  }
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

function openMiniGamesHub(category = lastMiniGameCategory) {
  if (!requireUsername()) return;
  clearTimers();
  setScreenOrientation('portrait');
  screen = 'minigames-hub';
  lastMiniGameCategory = category || 'all';
  sound.ensureContext();

  renderMiniGamesHub(
    appEl,
    {
      games: getVisibleMiniGames(),
      soundEnabled: config.soundEnabled,
      activeCategory: lastMiniGameCategory,
    },
    {
      onBackToHome: showHome,
      onToggleSound() {
        config.soundEnabled = !config.soundEnabled;
        sound.setEnabled(config.soundEnabled);
        savePrefs(config);
      },
      onSelectGame(gameId, activeCat) {
        lastMiniGameCategory = activeCat || 'all';
        openMiniGame(gameId);
      },
      onUnlockSecretCasino: isSecretCasinoUnlocked()
        ? undefined
        : () => {
            unlockSecretCasino();
            sound.win?.();
            openMiniGamesHub('all');
          },
    }
  );
}

function openMiniGame(gameId) {
  if (!requireUsername()) return;
  const game = getMiniGameById(gameId);
  if (!game) {
    openMiniGamesHub();
    return;
  }
  clearTimers();
  setScreenOrientation('portrait');
  screen = 'minigames-stage';
  sound.ensureContext();

  miniGameCleanup = renderMiniGameStage(
    appEl,
    {
      game,
      sound,
      soundEnabled: config.soundEnabled,
      playerName: getPlayerOneDisplayName('Oyuncu 1'),
    },
    {
      onBackToHub: () => openMiniGamesHub(lastMiniGameCategory),
      onToggleSound() {
        config.soundEnabled = !config.soundEnabled;
        sound.setEnabled(config.soundEnabled);
        savePrefs(config);
      },
    }
  );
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
      playerName: getSavedPlayerProfile()?.displayName || '',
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
      onOpenChat() {
        if (!requireUsername()) return;
        openChatModal({ onRequireUsername: openMandatoryUsernameGate });
      },
      onOpenRequests() {
        if (!requireUsername()) return;
        openRequestBoxModal({ onRequireUsername: openMandatoryUsernameGate });
      },
      onOpenLeaderboard() {
        if (enforceMandatoryUpdate()) return;
        openLeaderboardModal({
          onProfileChanged() {
            refreshHomeBoard();
          },
        });
      },
      onOpenMiniGames: () => openMiniGamesHub('all'),
      onOpenMiniGame: (gameId) => openMiniGame(gameId),
      onStart() {
        if (!requireUsername()) return;
        sound.ensureContext();
        startNewGame();
      },
    }
  );
}

function startNewGame() {
  if (!requireUsername()) return;
  clearTimers();
  const pack = getPackById(config.packId);
  const playerOneName = getPlayerOneDisplayName('Oyuncu 1');
  gameState = createGameState(pack, config.modeId, [playerOneName]);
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
        !gameState.highestBidderId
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

  let safety = 240;
  while (!allPlayersComplete(gameState) && safety > 0) {
    safety -= 1;
    if (gameState.phase !== 'bidding' || !gameState.currentLot) {
      const lot = pickNextLot(gameState);
      if (!lot) break;
    }

    let inner = 48;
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
  if (gameState.players[0]) {
    selectedSquadPlayerId = gameState.players[0].id;
  }
  openSquadView(true);
}

function openSquadView(isDraftFinished, { returnToResult = false } = {}) {
  if (!gameState) return;
  clearBotTimeouts();
  if (tickInterval) {
    clearInterval(tickInterval);
    tickInterval = null;
  }
  if (settleTimeout) {
    clearTimeout(settleTimeout);
    settleTimeout = null;
  }
  if (!isDraftFinished && gameState.phase === 'bidding') {
    gameState.pausedFromPhase = 'bidding';
    gameState.phase = 'paused';
  }
  screen = 'squad';

  renderSquadView(appEl, gameState, selectedSquadPlayerId, isDraftFinished, {
    onSelectPlayer(playerId) {
      selectedSquadPlayerId = playerId;
      openSquadView(isDraftFinished, { returnToResult });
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
    onHome: returnToResult && matchResult ? openResultView : showHome,
    backLabel: returnToResult && matchResult ? 'Sonuç ekranına dön' : undefined,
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
      openSquadView(true, { returnToResult: true });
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

  const [updateRes, bundleRes] = await Promise.allSettled([
    checkForAppUpdate(),
    fetchAnnouncementsWithPolicy(),
  ]);

  const info = updateRes.status === 'fulfilled' ? updateRes.value : null;
  if (info) {
    latestKnownApkUrl = info.apkUrl;
    latestReleaseVersion = info.latestVersion || info.currentVersion || '';
  }

  if (bundleRes.status === 'fulfilled' && bundleRes.value) {
    announcementsList = bundleRes.value.messages || [];
    currentUpdatePolicy = bundleRes.value.updatePolicy || currentUpdatePolicy;
  }

  refreshHomeBoard();

  const currentVer = info?.currentVersion || '1.0.0';
  const targetVer = currentUpdatePolicy?.enabled ? currentUpdatePolicy.version : '';
  const shouldNotifyUpdate =
    Boolean(currentUpdatePolicy?.enabled && targetVer) &&
    compareSemver(targetVer, currentVer) > 0;

  if (shouldNotifyUpdate) {
    const modalInfo = {
      currentVersion: currentVer,
      latestVersion: targetVer,
      apkUrl:
        info && compareSemver(info.latestVersion, targetVer) === 0
          ? info.apkUrl
          : buildDirectApkUrl(targetVer),
      note: currentUpdatePolicy.note || '',
    };

    if (currentUpdatePolicy.mandatory) {
      mandatoryUpdateInfo = modalInfo;
      clearTimers();
      enforceMandatoryUpdate();
    } else {
      mandatoryUpdateInfo = null;
      if (screen === 'home') {
        showUpdateModal(modalInfo, {
          mandatory: false,
          onClose() {
            if (pendingPopupCheck) {
              maybeShowAutoAnnouncement();
            }
          },
        });
      }
    }
  } else {
    mandatoryUpdateInfo = null;
    maybeShowAutoAnnouncement();
  }
}

function initApp() {
  showHome();
  startPlaytimeTracker();

  if (!getSavedPlayerProfile()?.displayName) {
    openMandatoryUsernameGate();
  }
  syncOwnPlayerProfile().then((synced) => {
    refreshHomeBoard();
    if (!synced?.displayName && !mandatoryUpdateInfo) {
      openMandatoryUsernameGate();
    }
  });

  runStartupChecks();

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (mandatoryUpdateInfo) {
      enforceMandatoryUpdate();
      return;
    }
    if (!getSavedPlayerProfile()?.displayName) {
      openMandatoryUsernameGate();
    }
    if (Date.now() - lastCheckAt < 60_000) return;
    runStartupChecks();
  });
}

// Uygulamayı başlat
initApp();
