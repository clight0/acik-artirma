import '../styles/classicGames.css';

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const MODES = [
  { id: 'two_player', label: '2 Kişilik' },
  { id: 'ai_easy', label: 'Kolay AI' },
  { id: 'ai_medium', label: 'Orta AI' },
  { id: 'ai_unbeatable', label: 'Yenilmez AI' },
];

const CELL_CENTERS = [47, 150, 253];

function nextPlayer(p) {
  return p === 'X' ? 'O' : 'X';
}

function findWinningLine(board) {
  for (const line of WIN_LINES) {
    const a = board[line[0]];
    if (a && a === board[line[1]] && a === board[line[2]]) {
      return { winner: a, line };
    }
  }
  return null;
}

function emptyIndices(board) {
  const out = [];
  for (let i = 0; i < 9; i++) {
    if (!board[i]) out.push(i);
  }
  return out;
}

function findImmediateWinningMove(board, player) {
  const empty = emptyIndices(board);
  for (const idx of empty) {
    board[idx] = player;
    const win = findWinningLine(board);
    board[idx] = null;
    if (win && win.winner === player) return idx;
  }
  return null;
}

function minimax(board, isMaximizing, targetPlayer, depth, alpha, beta) {
  const winInfo = findWinningLine(board);
  if (winInfo) {
    return winInfo.winner === targetPlayer ? 10 - depth : depth - 10;
  }
  const empty = emptyIndices(board);
  if (empty.length === 0) return 0;

  let a = alpha;
  let b = beta;
  const activePlayer = isMaximizing ? targetPlayer : nextPlayer(targetPlayer);

  if (isMaximizing) {
    let best = -Infinity;
    for (const idx of empty) {
      board[idx] = activePlayer;
      const score = minimax(board, false, targetPlayer, depth + 1, a, b);
      board[idx] = null;
      if (score > best) best = score;
      if (best > a) a = best;
      if (b <= a) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const idx of empty) {
      board[idx] = activePlayer;
      const score = minimax(board, true, targetPlayer, depth + 1, a, b);
      board[idx] = null;
      if (score < best) best = score;
      if (best < b) b = best;
      if (b <= a) break;
    }
    return best;
  }
}

function findBestMove(board, player) {
  const empty = emptyIndices(board);
  if (empty.length === 0 || findWinningLine(board)) return null;

  // Empty board fast opening: center or any corner are equally optimal
  if (empty.length === 9) {
    const openings = [0, 2, 4, 6, 8];
    return openings[Math.floor(Math.random() * openings.length)];
  }

  const trial = board.slice();
  let bestScore = -Infinity;
  let bestMoves = [];

  for (const idx of empty) {
    trial[idx] = player;
    const score = minimax(trial, false, player, 0, -Infinity, Infinity);
    trial[idx] = null;
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [idx];
    } else if (score === bestScore) {
      bestMoves.push(idx);
    }
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

function pickAiMove(board, mode, aiPlayer = 'O') {
  const empty = emptyIndices(board);
  if (empty.length === 0) return null;

  const trial = board.slice();
  if (mode === 'ai_easy') {
    const winMove = findImmediateWinningMove(trial, aiPlayer);
    if (winMove !== null) return winMove;
    return empty[Math.floor(Math.random() * empty.length)];
  }

  if (mode === 'ai_medium') {
    const winMove = findImmediateWinningMove(trial, aiPlayer);
    if (winMove !== null) return winMove;
    const blockMove = findImmediateWinningMove(trial, nextPlayer(aiPlayer));
    if (blockMove !== null) return blockMove;
    if (Math.random() < 0.55) {
      return findBestMove(trial, aiPlayer);
    }
    return empty[Math.floor(Math.random() * empty.length)];
  }

  if (mode === 'ai_unbeatable') {
    return findBestMove(trial, aiPlayer);
  }

  return null;
}

function createMarkSvg(symbol, animate) {
  if (symbol === 'X') {
    return `
      <svg class="mg-xox-mark-svg" viewBox="0 0 100 100" aria-hidden="true">
        <line class="mg-xox-stroke-x ${animate ? 'is-anim' : ''}" x1="20" y1="20" x2="80" y2="80" />
        <line class="mg-xox-stroke-x ${animate ? 'is-anim-2' : ''}" x1="80" y1="20" x2="20" y2="80" />
      </svg>
    `;
  }
  return `
    <svg class="mg-xox-mark-svg" viewBox="0 0 100 100" aria-hidden="true">
      <circle class="mg-xox-stroke-o ${animate ? 'is-anim' : ''}" cx="50" cy="50" r="32" />
    </svg>
  `;
}

function createStrikeLineCoords(line) {
  const startIdx = line[0];
  const endIdx = line[2];
  const x1 = CELL_CENTERS[startIdx % 3];
  const y1 = CELL_CENTERS[Math.floor(startIdx / 3)];
  const x2 = CELL_CENTERS[endIdx % 3];
  const y2 = CELL_CENTERS[Math.floor(endIdx / 3)];

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ext = 18;
  return {
    x1: x1 - (dx / len) * ext,
    y1: y1 - (dy / len) * ext,
    x2: x2 + (dx / len) * ext,
    y2: y2 + (dy / len) * ext,
  };
}

export const xoxGame = {
  id: 'xox',
  title: 'XOX Arena',
  subtitle: 'Klasik 3x3 Strateji Düellosu',
  category: 'strategy',
  badge: '1-2 Kişi · AI',
  accent: '#e2ac49',
  iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="4" x2="10" y2="10"/><line x1="10" y1="4" x2="4" y2="10"/><circle cx="17" cy="7" r="3.2"/><circle cx="7" cy="17" r="3.2"/><line x1="14" y1="14" x2="20" y2="20"/><line x1="20" y1="14" x2="14" y2="20"/></svg>`,
  rules: [
    '3x3 tahtada sırayla X ve O işaretlerini boş karelere yerleştir.',
    'Yatay, dikey veya çapraz olarak 3 sembolü ilk hizalayan turu kazanır.',
    'Her yeni turda başlayan oyuncu otomatik değişir; dilersen başlangıç sırasını manuel değiştirebilirsin.',
    'Yenilmez AI modunda yapay zeka kusursuz minimax stratejisiyle oynar — en iyi sonuç beraberliktir!',
  ],

  mount(container, ctx = {}) {
    let destroyed = false;
    let aiTimer = null;

    const state = {
      board: Array(9).fill(null),
      starter: 'X',
      currentPlayer: 'X',
      winner: null,
      winningLine: [],
      isDraw: false,
      mode: 'ai_unbeatable',
      xWins: 0,
      oWins: 0,
      draws: 0,
    };

    const renderedBoard = Array(9).fill(null);

    function clearAiTimer() {
      if (aiTimer !== null) {
        clearTimeout(aiTimer);
        aiTimer = null;
      }
    }

    function isGameOver() {
      return Boolean(state.winner || state.isDraw);
    }

    function isAiTurn() {
      return state.mode !== 'two_player' && !isGameOver() && state.currentPlayer === 'O';
    }

    function getModeLabel() {
      return MODES.find((m) => m.id === state.mode)?.label || 'XOX';
    }

    container.innerHTML = `
      <div class="mg-xox-root">
        <div class="mg-xox-modes" role="tablist" aria-label="Oyun modu">
          ${MODES.map(
            (m) => `
            <button type="button" class="mg-xox-mode-btn" data-mode="${m.id}" role="tab">
              ${m.label}
            </button>
          `
          ).join('')}
        </div>

        <div class="mg-xox-scoreboard">
          <div class="mg-xox-score-card is-x" data-score-card="X">
            <span class="mg-xox-score-label">
              <span class="mg-xox-dot mg-xox-dot-x"></span>
              <span data-label="X">Sen (X)</span>
            </span>
            <span class="mg-xox-score-val" data-val="X">0</span>
          </div>
          <div class="mg-xox-score-card" data-score-card="D">
            <span class="mg-xox-score-label">Berabere</span>
            <span class="mg-xox-score-val" data-val="D">0</span>
          </div>
          <div class="mg-xox-score-card is-o" data-score-card="O">
            <span class="mg-xox-score-label">
              <span class="mg-xox-dot mg-xox-dot-o"></span>
              <span data-label="O">AI (O)</span>
            </span>
            <span class="mg-xox-score-val" data-val="O">0</span>
          </div>
        </div>

        <div class="mg-xox-status-row">
          <span class="mg-xox-status-text" data-status>Sıra: X</span>
          <button type="button" class="mg-xox-starter-btn" data-swap-starter title="Başlayan oyuncuyu değiştir">
            <span data-starter-label>Başlayan: X ⇄</span>
          </button>
        </div>

        <div class="mg-xox-board-wrap">
          <div class="mg-xox-grid" data-grid>
            ${Array.from({ length: 9 })
              .map(
                (_, i) => `
              <button type="button" class="mg-xox-cell" data-cell="${i}" aria-label="Kare ${i + 1}"></button>
            `
              )
              .join('')}
            <svg class="mg-xox-strike-overlay" viewBox="0 0 300 300" data-strike aria-hidden="true"></svg>
          </div>
        </div>

        <div class="mg-xox-actions">
          <button type="button" class="mg-xox-btn-reset" data-reset-score>Skoru Sıfırla</button>
          <button type="button" class="mg-xox-btn-next" data-next-round>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M8 16H3v5"/></svg>
            <span data-next-label>Yeni Tur</span>
          </button>
        </div>
      </div>
    `;

    const modeBtns = Array.from(container.querySelectorAll('[data-mode]'));
    const cardX = container.querySelector('[data-score-card="X"]');
    const cardO = container.querySelector('[data-score-card="O"]');
    const labelX = container.querySelector('[data-label="X"]');
    const labelO = container.querySelector('[data-label="O"]');
    const valX = container.querySelector('[data-val="X"]');
    const valD = container.querySelector('[data-val="D"]');
    const valO = container.querySelector('[data-val="O"]');
    const statusEl = container.querySelector('[data-status]');
    const starterBtn = container.querySelector('[data-swap-starter]');
    const starterLabelEl = container.querySelector('[data-starter-label]');
    const cellBtns = Array.from(container.querySelectorAll('[data-cell]'));
    const strikeSvg = container.querySelector('[data-strike]');
    const resetScoreBtn = container.querySelector('[data-reset-score]');
    const nextRoundBtn = container.querySelector('[data-next-round]');
    const nextLabelEl = container.querySelector('[data-next-label]');

    function render(animatedIndex = -1) {
      const twoP = state.mode === 'two_player';
      const over = isGameOver();
      const aiTurn = isAiTurn();

      modeBtns.forEach((btn) => {
        const active = btn.dataset.mode === state.mode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
      });

      const p1Name = String(ctx.playerName || 'Oyuncu 1').trim() || 'Oyuncu 1';
      labelX.textContent = `${p1Name} (X)`;
      labelO.textContent = twoP ? 'Oyuncu O' : 'AI (O)';
      valX.textContent = String(state.xWins);
      valD.textContent = String(state.draws);
      valO.textContent = String(state.oWins);

      cardX.classList.toggle('is-active-x', !over && state.currentPlayer === 'X');
      cardO.classList.toggle('is-active-o', !over && state.currentPlayer === 'O');

      statusEl.className = 'mg-xox-status-text';
      if (state.winner === 'X') {
        statusEl.classList.add('is-win-x');
        statusEl.textContent = `${p1Name} Kazandı! (X)`;
      } else if (state.winner === 'O') {
        statusEl.classList.add('is-win-o');
        statusEl.textContent = twoP ? 'Oyuncu O Kazandı!' : 'Yapay Zeka Kazandı!';
      } else if (state.isDraw) {
        statusEl.classList.add('is-draw');
        statusEl.textContent = 'Berabere!';
      } else if (aiTurn) {
        statusEl.textContent = 'Yapay zeka düşünüyor...';
      } else {
        statusEl.textContent = twoP
          ? `Sıra: ${state.currentPlayer === 'X' ? p1Name : 'Oyuncu O'}`
          : `Sıra: ${p1Name} (X)`;
      }

      starterLabelEl.textContent = `Başlayan: ${state.starter} ⇄`;
      nextLabelEl.textContent = over ? 'Tekrar Oyna' : 'Yeni Tur';

      const winSet = new Set(state.winningLine);

      cellBtns.forEach((btn, i) => {
        const mark = state.board[i];
        const prevMark = renderedBoard[i];

        if (mark !== prevMark) {
          btn.innerHTML = mark ? createMarkSvg(mark, i === animatedIndex) : '';
          renderedBoard[i] = mark;
        }

        const isWin = winSet.has(i);
        btn.classList.toggle('is-filled', Boolean(mark));
        btn.classList.toggle('is-win-x', isWin && state.winner === 'X');
        btn.classList.toggle('is-win-o', isWin && state.winner === 'O');
        btn.classList.toggle('is-dimmed', Boolean(state.winner && !isWin));
        btn.disabled = Boolean(mark) || over || aiTurn;
      });

      if (state.winner && state.winningLine.length === 3) {
        if (!strikeSvg.dataset.drawn) {
          const coords = createStrikeLineCoords(state.winningLine);
          const cls = state.winner === 'X' ? 'is-x' : 'is-o';
          strikeSvg.innerHTML = `
            <line class="mg-xox-strike-line ${cls}"
                  x1="${coords.x1.toFixed(1)}" y1="${coords.y1.toFixed(1)}"
                  x2="${coords.x2.toFixed(1)}" y2="${coords.y2.toFixed(1)}" />
          `;
          strikeSvg.dataset.drawn = '1';
        }
      } else {
        strikeSvg.innerHTML = '';
        delete strikeSvg.dataset.drawn;
      }
    }

    function scheduleAiIfNeeded() {
      clearAiTimer();
      if (destroyed || !isAiTurn()) return;
      aiTimer = setTimeout(() => {
        aiTimer = null;
        if (destroyed || !isAiTurn()) return;
        const move = pickAiMove(state.board, state.mode, 'O');
        if (move !== null) {
          applyMove(move);
        }
      }, 300);
    }

    function applyMove(index) {
      if (destroyed || isGameOver() || state.board[index] !== null) return;

      const player = state.currentPlayer;
      state.board[index] = player;
      ctx.sound?.move?.();

      const winInfo = findWinningLine(state.board);
      if (winInfo) {
        state.winner = winInfo.winner;
        state.winningLine = winInfo.line;
        state.isDraw = false;
        if (winInfo.winner === 'X') state.xWins += 1;
        else state.oWins += 1;

        render(index);
        if (state.mode === 'two_player') {
          ctx.sound?.win?.();
          ctx.recordResult?.({
            outcome: 'win',
            label: `2 Kişilik · ${winInfo.winner} Kazandı`,
          });
        } else if (winInfo.winner === 'X') {
          ctx.sound?.win?.();
          ctx.recordResult?.({
            outcome: 'win',
            label: `${getModeLabel()} Galibiyet`,
          });
        } else {
          ctx.sound?.lose?.();
          ctx.recordResult?.({
            outcome: 'loss',
            label: `${getModeLabel()} Mağlubiyet`,
          });
        }
        return;
      }

      if (state.board.every((cell) => cell !== null)) {
        state.isDraw = true;
        state.draws += 1;
        render(index);
        ctx.sound?.draw?.();
        ctx.recordResult?.({
          outcome: 'draw',
          label: `${getModeLabel()} Berabere`,
        });
        return;
      }

      state.currentPlayer = nextPlayer(player);
      render(index);
      scheduleAiIfNeeded();
    }

    function startRound(nextStarter) {
      clearAiTimer();
      state.board = Array(9).fill(null);
      state.starter = nextStarter;
      state.currentPlayer = nextStarter;
      state.winner = null;
      state.winningLine = [];
      state.isDraw = false;
      render(-1);
      scheduleAiIfNeeded();
    }

    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.mode;
        if (!nextMode || nextMode === state.mode) return;
        ctx.sound?.click?.();
        state.mode = nextMode;
        state.xWins = 0;
        state.oWins = 0;
        state.draws = 0;
        startRound('X');
      });
    });

    cellBtns.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        if (isAiTurn() || isGameOver() || state.board[idx] !== null) return;
        applyMove(idx);
      });
    });

    starterBtn.addEventListener('click', () => {
      ctx.sound?.click?.();
      startRound(nextPlayer(state.starter));
    });

    nextRoundBtn.addEventListener('click', () => {
      ctx.sound?.click?.();
      startRound(nextPlayer(state.starter));
    });

    resetScoreBtn.addEventListener('click', () => {
      ctx.sound?.click?.();
      state.xWins = 0;
      state.oWins = 0;
      state.draws = 0;
      startRound('X');
    });

    render(-1);

    return () => {
      destroyed = true;
      clearAiTimer();
      container.innerHTML = '';
    };
  },
};
