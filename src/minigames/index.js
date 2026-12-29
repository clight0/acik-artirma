import { xoxGame } from './games/xox.js';
import { dotsAndBoxesGame } from './games/dotsAndBoxes.js';
import { fourInARowGame } from './games/fourInARow.js';
import { chessGame } from './games/chess.js';
import { blackjackGame } from './games/blackjack.js';
import { rouletteGame } from './games/roulette.js';
import { penaltyGame } from './games/penalty.js';

export const MINI_GAMES = [
  xoxGame,
  dotsAndBoxesGame,
  fourInARowGame,
  chessGame,
  blackjackGame,
  rouletteGame,
  penaltyGame,
];

export function getMiniGameById(id) {
  return MINI_GAMES.find((g) => g.id === id) || null;
}
