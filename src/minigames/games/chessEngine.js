/**
 * Satranç Kulübü — Full Legal Chess Engine & Alpha-Beta AI
 * Supports castling, en passant, promotion, check/checkmate/stalemate,
 * 50-move rule, threefold repetition, insufficient material, SAN notation, and Undo.
 * ZERO secret hint computation.
 */

export const PIECE_VALUES = Object.freeze({
  P: 100,
  N: 320,
  B: 330,
  R: 500,
  Q: 900,
  K: 20000,
});

export const MATERIAL_DISPLAY = Object.freeze({
  P: 1,
  N: 3,
  B: 3,
  R: 5,
  Q: 9,
  K: 0,
});

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

// Piece-Square Tables (from White's perspective, index 0 = a8 .. 63 = h1)
const PST = {
  P: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 27, 27, 10, 5, 5,
    0, 0, 0, 24, 24, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  N: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  B: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  R: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  Q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  K: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ],
};

export function sqName(sq) {
  const r = Math.floor(sq / 8);
  const c = sq % 8;
  return `${FILES[c]}${8 - r}`;
}

export function opposite(color) {
  return color === 'w' ? 'b' : 'w';
}

function positionKey(board, turn, castling, enPassant) {
  let s = '';
  for (let i = 0; i < 64; i += 1) {
    const p = board[i];
    s += p ? p.color + p.type : '.';
  }
  return `${s}|${turn}|${castling.wK ? 1 : 0}${castling.wQ ? 1 : 0}${castling.bK ? 1 : 0}${castling.bQ ? 1 : 0}|${enPassant ?? '-'}`;
}

export function createInitialChessState() {
  const board = new Array(64).fill(null);
  const backRank = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
  for (let c = 0; c < 8; c += 1) {
    board[c] = { color: 'b', type: backRank[c] };
    board[8 + c] = { color: 'b', type: 'P' };
    board[48 + c] = { color: 'w', type: 'P' };
    board[56 + c] = { color: 'w', type: backRank[c] };
  }
  const castling = { wK: true, wQ: true, bK: true, bQ: true };
  const key = positionKey(board, 'w', castling, null);
  return {
    board,
    turn: 'w',
    castling,
    enPassant: null,
    halfMoveClock: 0,
    fullMoveNumber: 1,
    capturedByWhite: [],
    capturedByBlack: [],
    moveHistory: [],
    lastMove: null,
    status: 'playing', // 'playing' | 'check' | 'checkmate' | 'stalemate' | 'draw'
    drawReason: null,
    winner: null,
    positionCounts: { [key]: 1 },
    snapshots: [],
  };
}

export function findKing(board, color) {
  for (let i = 0; i < 64; i += 1) {
    const p = board[i];
    if (p && p.color === color && p.type === 'K') return i;
  }
  return -1;
}

export function isSquareAttacked(board, sq, byColor) {
  const r = Math.floor(sq / 8);
  const c = sq % 8;

  // Pawn attacks
  const pawnDir = byColor === 'w' ? 1 : -1;
  const pr = r + pawnDir;
  if (pr >= 0 && pr < 8) {
    for (const dc of [-1, 1]) {
      const pc = c + dc;
      if (pc >= 0 && pc < 8) {
        const p = board[pr * 8 + pc];
        if (p && p.color === byColor && p.type === 'P') return true;
      }
    }
  }

  // Knight attacks
  const kOffsets = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of kOffsets) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[nr * 8 + nc];
      if (p && p.color === byColor && p.type === 'N') return true;
    }
  }

  // King attacks
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = board[nr * 8 + nc];
        if (p && p.color === byColor && p.type === 'K') return true;
      }
    }
  }

  // Orthogonal sliders (R, Q)
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[nr * 8 + nc];
      if (p) {
        if (p.color === byColor && (p.type === 'R' || p.type === 'Q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // Diagonal sliders (B, Q)
  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[nr * 8 + nc];
      if (p) {
        if (p.color === byColor && (p.type === 'B' || p.type === 'Q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
}

export function isInCheck(board, color) {
  const kSq = findKing(board, color);
  if (kSq === -1) return false;
  return isSquareAttacked(board, kSq, opposite(color));
}

function generatePseudoMoves(state, color) {
  const { board, castling, enPassant } = state;
  const moves = [];
  const enemy = opposite(color);

  for (let sq = 0; sq < 64; sq += 1) {
    const p = board[sq];
    if (!p || p.color !== color) continue;
    const r = Math.floor(sq / 8);
    const c = sq % 8;

    if (p.type === 'P') {
      const dir = color === 'w' ? -1 : 1;
      const startRow = color === 'w' ? 6 : 1;
      const promoRow = color === 'w' ? 0 : 7;

      const oneR = r + dir;
      if (oneR >= 0 && oneR < 8) {
        const oneSq = oneR * 8 + c;
        if (!board[oneSq]) {
          if (oneR === promoRow) {
            for (const promo of ['Q', 'R', 'B', 'N']) {
              moves.push({ from: sq, to: oneSq, promotion: promo });
            }
          } else {
            moves.push({ from: sq, to: oneSq });
            if (r === startRow) {
              const twoSq = (r + dir * 2) * 8 + c;
              if (!board[twoSq]) {
                moves.push({ from: sq, to: twoSq, isDoublePawn: true });
              }
            }
          }
        }

        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (nc < 0 || nc >= 8) continue;
          const capSq = oneR * 8 + nc;
          const target = board[capSq];
          if (target && target.color === enemy) {
            if (oneR === promoRow) {
              for (const promo of ['Q', 'R', 'B', 'N']) {
                moves.push({ from: sq, to: capSq, promotion: promo, capture: target.type });
              }
            } else {
              moves.push({ from: sq, to: capSq, capture: target.type });
            }
          } else if (enPassant !== null && capSq === enPassant) {
            moves.push({ from: sq, to: capSq, isEnPassant: true, capture: 'P' });
          }
        }
      }
    } else if (p.type === 'N') {
      for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
        const to = nr * 8 + nc;
        const target = board[to];
        if (!target || target.color === enemy) {
          moves.push({ from: sq, to, capture: target?.type || null });
        }
      }
    } else if (p.type === 'B' || p.type === 'R' || p.type === 'Q') {
      const dirs = [];
      if (p.type === 'B' || p.type === 'Q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
      if (p.type === 'R' || p.type === 'Q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
      for (const [dr, dc] of dirs) {
        let nr = r + dr;
        let nc = c + dc;
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const to = nr * 8 + nc;
          const target = board[to];
          if (!target) {
            moves.push({ from: sq, to });
          } else {
            if (target.color === enemy) {
              moves.push({ from: sq, to, capture: target.type });
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
    } else if (p.type === 'K') {
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
          const to = nr * 8 + nc;
          const target = board[to];
          if (!target || target.color === enemy) {
            moves.push({ from: sq, to, capture: target?.type || null });
          }
        }
      }
      // Castling
      if (color === 'w' && sq === 60) {
        if (
          castling.wK &&
          !board[61] && !board[62] &&
          board[63]?.color === 'w' && board[63]?.type === 'R' &&
          !isSquareAttacked(board, 60, 'b') &&
          !isSquareAttacked(board, 61, 'b') &&
          !isSquareAttacked(board, 62, 'b')
        ) {
          moves.push({ from: 60, to: 62, isCastle: 'K' });
        }
        if (
          castling.wQ &&
          !board[59] && !board[58] && !board[57] &&
          board[56]?.color === 'w' && board[56]?.type === 'R' &&
          !isSquareAttacked(board, 60, 'b') &&
          !isSquareAttacked(board, 59, 'b') &&
          !isSquareAttacked(board, 58, 'b')
        ) {
          moves.push({ from: 60, to: 58, isCastle: 'Q' });
        }
      } else if (color === 'b' && sq === 4) {
        if (
          castling.bK &&
          !board[5] && !board[6] &&
          board[7]?.color === 'b' && board[7]?.type === 'R' &&
          !isSquareAttacked(board, 4, 'w') &&
          !isSquareAttacked(board, 5, 'w') &&
          !isSquareAttacked(board, 6, 'w')
        ) {
          moves.push({ from: 4, to: 6, isCastle: 'K' });
        }
        if (
          castling.bQ &&
          !board[3] && !board[2] && !board[1] &&
          board[0]?.color === 'b' && board[0]?.type === 'R' &&
          !isSquareAttacked(board, 4, 'w') &&
          !isSquareAttacked(board, 3, 'w') &&
          !isSquareAttacked(board, 2, 'w')
        ) {
          moves.push({ from: 4, to: 2, isCastle: 'Q' });
        }
      }
    }
  }

  return moves;
}

function applyMoveOnBoard(board, move) {
  const next = board.slice();
  const moving = next[move.from];
  next[move.from] = null;
  if (move.isEnPassant) {
    const capSq = moving.color === 'w' ? move.to + 8 : move.to - 8;
    next[capSq] = null;
  }
  next[move.to] = move.promotion
    ? { color: moving.color, type: move.promotion }
    : moving;
  if (move.isCastle === 'K') {
    const rFrom = moving.color === 'w' ? 63 : 7;
    const rTo = moving.color === 'w' ? 61 : 5;
    next[rTo] = next[rFrom];
    next[rFrom] = null;
  } else if (move.isCastle === 'Q') {
    const rFrom = moving.color === 'w' ? 56 : 0;
    const rTo = moving.color === 'w' ? 59 : 3;
    next[rTo] = next[rFrom];
    next[rFrom] = null;
  }
  return next;
}

export function getLegalMoves(state, color = state.turn) {
  const pseudo = generatePseudoMoves(state, color);
  const legal = [];
  for (const m of pseudo) {
    const nextBoard = applyMoveOnBoard(state.board, m);
    if (!isInCheck(nextBoard, color)) {
      legal.push(m);
    }
  }
  return legal;
}

function isInsufficientMaterial(board) {
  const pieces = [];
  for (let i = 0; i < 64; i += 1) {
    const p = board[i];
    if (p && p.type !== 'K') pieces.push({ ...p, sq: i });
  }
  if (pieces.length === 0) return true;
  if (pieces.length === 1 && (pieces[0].type === 'B' || pieces[0].type === 'N')) return true;
  if (
    pieces.length === 2 &&
    pieces[0].type === 'B' &&
    pieces[1].type === 'B' &&
    pieces[0].color !== pieces[1].color
  ) {
    const c0 = (Math.floor(pieces[0].sq / 8) + (pieces[0].sq % 8)) % 2;
    const c1 = (Math.floor(pieces[1].sq / 8) + (pieces[1].sq % 8)) % 2;
    if (c0 === c1) return true;
  }
  return false;
}

function formatSan(prevBoard, move, nextStatus) {
  const moving = prevBoard[move.from];
  let san = '';
  if (move.isCastle === 'K') {
    san = 'O-O';
  } else if (move.isCastle === 'Q') {
    san = 'O-O-O';
  } else {
    const isCapture = Boolean(move.capture || move.isEnPassant);
    if (moving.type === 'P') {
      if (isCapture) san += FILES[move.from % 8];
    } else {
      san += moving.type;
    }
    if (isCapture) san += 'x';
    san += sqName(move.to);
    if (move.promotion) san += `=${move.promotion}`;
  }
  if (nextStatus === 'checkmate') san += '#';
  else if (nextStatus === 'check') san += '+';
  return san;
}

export function makeChessMove(state, move, { recordSnapshot = true } = {}) {
  const moving = state.board[move.from];
  if (!moving) return state;

  const snapshot = recordSnapshot
    ? {
        board: state.board.slice(),
        turn: state.turn,
        castling: { ...state.castling },
        enPassant: state.enPassant,
        halfMoveClock: state.halfMoveClock,
        fullMoveNumber: state.fullMoveNumber,
        capturedByWhite: state.capturedByWhite.slice(),
        capturedByBlack: state.capturedByBlack.slice(),
        moveHistory: state.moveHistory.slice(),
        lastMove: state.lastMove,
        status: state.status,
        drawReason: state.drawReason,
        winner: state.winner,
        positionCounts: { ...state.positionCounts },
      }
    : null;

  const nextBoard = applyMoveOnBoard(state.board, move);
  const nextCastling = { ...state.castling };

  if (moving.type === 'K') {
    if (moving.color === 'w') {
      nextCastling.wK = false;
      nextCastling.wQ = false;
    } else {
      nextCastling.bK = false;
      nextCastling.bQ = false;
    }
  }
  if (move.from === 63 || move.to === 63) nextCastling.wK = false;
  if (move.from === 56 || move.to === 56) nextCastling.wQ = false;
  if (move.from === 7 || move.to === 7) nextCastling.bK = false;
  if (move.from === 0 || move.to === 0) nextCastling.bQ = false;

  const nextEnPassant = move.isDoublePawn
    ? (move.from + move.to) / 2
    : null;

  const nextTurn = opposite(state.turn);
  const capturedType = move.capture || (move.isEnPassant ? 'P' : null);
  const capturedByWhite = state.capturedByWhite.slice();
  const capturedByBlack = state.capturedByBlack.slice();
  if (capturedType) {
    if (moving.color === 'w') capturedByWhite.push(capturedType);
    else capturedByBlack.push(capturedType);
  }

  const nextHalfMove =
    moving.type === 'P' || capturedType ? 0 : state.halfMoveClock + 1;
  const nextFullMove =
    state.turn === 'b' ? state.fullMoveNumber + 1 : state.fullMoveNumber;

  const nextCounts = { ...state.positionCounts };
  const key = positionKey(nextBoard, nextTurn, nextCastling, nextEnPassant);
  nextCounts[key] = (nextCounts[key] || 0) + 1;

  const nextState = {
    board: nextBoard,
    turn: nextTurn,
    castling: nextCastling,
    enPassant: nextEnPassant,
    halfMoveClock: nextHalfMove,
    fullMoveNumber: nextFullMove,
    capturedByWhite,
    capturedByBlack,
    moveHistory: state.moveHistory.slice(),
    lastMove: { from: move.from, to: move.to, capture: Boolean(capturedType) },
    status: 'playing',
    drawReason: null,
    winner: null,
    positionCounts: nextCounts,
    snapshots: recordSnapshot ? [...state.snapshots, snapshot] : state.snapshots,
  };

  const inCheck = isInCheck(nextBoard, nextTurn);
  const oppMoves = getLegalMoves(nextState, nextTurn);

  if (oppMoves.length === 0) {
    if (inCheck) {
      nextState.status = 'checkmate';
      nextState.winner = state.turn;
    } else {
      nextState.status = 'stalemate';
      nextState.drawReason = 'Pat';
    }
  } else if (nextHalfMove >= 100) {
    nextState.status = 'draw';
    nextState.drawReason = '50 Hamle Kuralı';
  } else if (nextCounts[key] >= 3) {
    nextState.status = 'draw';
    nextState.drawReason = 'Üçlü Tekrar';
  } else if (isInsufficientMaterial(nextBoard)) {
    nextState.status = 'draw';
    nextState.drawReason = 'Yetersiz Materyal';
  } else if (inCheck) {
    nextState.status = 'check';
  }

  if (recordSnapshot) {
    const san = formatSan(state.board, move, nextState.status);
    nextState.moveHistory.push({
      moveNumber: state.fullMoveNumber,
      color: state.turn,
      san,
    });
  }

  return nextState;
}

export function undoChessMove(state, plies = 1) {
  let cur = state;
  for (let i = 0; i < plies; i += 1) {
    if (!cur.snapshots || cur.snapshots.length === 0) break;
    const prev = cur.snapshots[cur.snapshots.length - 1];
    cur = {
      ...prev,
      snapshots: cur.snapshots.slice(0, -1),
    };
  }
  return cur;
}

function evaluateBoard(board) {
  let score = 0;
  for (let sq = 0; sq < 64; sq += 1) {
    const p = board[sq];
    if (!p) continue;
    const pstSq = p.color === 'w' ? sq : (7 - Math.floor(sq / 8)) * 8 + (sq % 8);
    const val = PIECE_VALUES[p.type] + (PST[p.type]?.[pstSq] || 0);
    score += p.color === 'w' ? val : -val;
  }
  return score;
}

function orderMoves(moves, board) {
  return moves.slice().sort((a, b) => {
    const scoreOf = (m) => {
      let s = 0;
      if (m.capture) {
        const attacker = board[m.from]?.type || 'P';
        s += 10 * (PIECE_VALUES[m.capture] || 100) - (PIECE_VALUES[attacker] || 100);
      }
      if (m.promotion) s += 800;
      if (m.isCastle) s += 60;
      return s;
    };
    return scoreOf(b) - scoreOf(a);
  });
}

function alphabeta(state, depth, alpha, beta, maximizing) {
  if (state.status === 'checkmate') {
    return state.winner === 'w' ? 50000 + depth : -50000 - depth;
  }
  if (state.status === 'stalemate' || state.status === 'draw') {
    return 0;
  }
  if (depth <= 0) {
    return evaluateBoard(state.board);
  }

  const moves = orderMoves(getLegalMoves(state, state.turn), state.board);
  if (moves.length === 0) return evaluateBoard(state.board);

  if (maximizing) {
    let best = -Infinity;
    for (const m of moves) {
      const child = makeChessMove(state, m, { recordSnapshot: false });
      const val = alphabeta(child, depth - 1, alpha, beta, false);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  }

  let best = Infinity;
  for (const m of moves) {
    const child = makeChessMove(state, m, { recordSnapshot: false });
    const val = alphabeta(child, depth - 1, alpha, beta, true);
    if (val < best) best = val;
    if (best < beta) beta = best;
    if (beta <= alpha) break;
  }
  return best;
}

export function pickAiChessMove(state, difficulty = 'medium') {
  const moves = orderMoves(getLegalMoves(state, state.turn), state.board);
  if (moves.length === 0) return null;

  if (difficulty === 'easy') {
    // 45% random move, 55% shallow 1-ply pick
    if (Math.random() < 0.45) {
      return moves[Math.floor(Math.random() * moves.length)];
    }
    const maximizing = state.turn === 'w';
    let bestMove = moves[0];
    let bestScore = maximizing ? -Infinity : Infinity;
    for (const m of moves) {
      const child = makeChessMove(state, m, { recordSnapshot: false });
      const score = evaluateBoard(child.board) + (Math.random() - 0.5) * 35;
      if ((maximizing && score > bestScore) || (!maximizing && score < bestScore)) {
        bestScore = score;
        bestMove = m;
      }
    }
    return bestMove;
  }

  const depth = difficulty === 'hard' ? 3 : 2;
  const maximizing = state.turn === 'w';
  let bestMove = moves[0];
  let bestScore = maximizing ? -Infinity : Infinity;

  for (const m of moves) {
    const child = makeChessMove(state, m, { recordSnapshot: false });
    const score = alphabeta(child, depth - 1, -Infinity, Infinity, !maximizing);
    const jitter = difficulty === 'medium' ? (Math.random() - 0.5) * 14 : 0;
    const adj = score + jitter;
    if ((maximizing && adj > bestScore) || (!maximizing && adj < bestScore)) {
      bestScore = adj;
      bestMove = m;
    }
  }
  return bestMove;
}
