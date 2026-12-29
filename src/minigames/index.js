import { xoxGame } from './games/xox.js';
import { dotsAndBoxesGame } from './games/dotsAndBoxes.js';
import { fourInARowGame } from './games/fourInARow.js';
import { blackjackGame } from './games/blackjack.js';
import { rouletteGame } from './games/roulette.js';

export const CORE_MINI_GAMES = [
  xoxGame,
  dotsAndBoxesGame,
  fourInARowGame,
];

export const SECRET_MINI_GAMES = [
  blackjackGame,
  rouletteGame,
];

export const MINI_GAMES = CORE_MINI_GAMES;

let secretCasinoUnlocked = false;

export function isSecretCasinoUnlocked() {
  return secretCasinoUnlocked;
}

export function unlockSecretCasino() {
  secretCasinoUnlocked = true;
}

export function getVisibleMiniGames() {
  return secretCasinoUnlocked
    ? [...CORE_MINI_GAMES, ...SECRET_MINI_GAMES]
    : CORE_MINI_GAMES;
}

export function getMiniGameById(id) {
  return getVisibleMiniGames().find((g) => g.id === id) || null;
}
