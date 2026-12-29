import '../styles/classicGames.css';

const ROWS = 6;
const COLS = 7;
const CONNECT = 4;
const SEARCH_DEPTH = 4; // root ply + 4 negamax plies = 5-ply lookahead
const COLUMN_ORDER = [3, 2, 4, 1, 5, 0, 6];

const DIRECTIONS = [
  [0, 1],  // horizontal
  [1, 0],  // vertical
  [1, 1],  // diagonal down-right
  [1, -1], // diagonal down-left
];

const MODES = [
  { id: 'two_player', label: '2 Kişilik' },
  { id: 'ai_easy', label: 'Kolay AI' },
  { id: 'ai_hard', label: 'Zor AI' },
];

function nextPlayer(p) {
  return p === 'P1' ? 'P2' : 'P1';
}

function cellIndex(row, col) {
  return row * COLS + col;
}

function findDropRow(board, col) {
  if (col < 0 || col >= COLS) return -1;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[cellIndex(r, col)] === null) return r;
  }
  return -1;
}

function validColumns(board) {
  const cols = [];
  for (let c = 0; c < COLS; c++) {
    if (board[cellIndex(0, c)] === null) cols.push(c);
  }
  return cols;
}

function findWinningLine(board) {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const p = board[cellIndex(r, c)];
      if (!p) continue;
      for (const [dr, dc] of DIRECTIONS) {
        const endR = r + dr * (CONNECT - 1);
        const endC = c + dc * (CONNECT - 1);
        if (endR < 0 || endR >= ROWS || endC < 0 || endC >= COLS) continue;
        let ok = true;
        for (let k = 1; k < CONNECT; k++) {
          if (board[cellIndex(r + dr * k, c + dc * k)] !== p) {
            ok = false;
            break;
          }
        }
        if (ok) {
          const cells = [];
          let cr = r;
          let cc = c;
          while (cr >= 0 && cr < ROWS && cc >= 0 && cc < COLS && board[cellIndex(cr, cc)] === p) {
            cells.push([cr, cc]);
            cr += dr;
            cc += dc;
          }
          return { winner: p, cells };
        }
      }
    }
  }
  return null;
}

function dropRowFromHeights(heights, col) {
  const h = heights[col];
  return h >= ROWS ? -1 : ROWS - 1 - h;
}

function isWinningMove(grid, row, col, player) {
  for (const [dr, dc] of DIRECTIONS) {
    let count = 1;
    let r = row + dr;
    let c = col + dc;
    while (r >= 0 && r < ROWS && c >= 0 && c < COLS && grid[cellIndex(r, c)] === player) {
      count++;
      r += dr;
      c += dc;
    }
    r = row - dr;
    c = col - dc;
    while (r >= 0 && r < ROWS && c >= 0 && c < COLS && grid[cellIndex(r, c)] === player) {
      count++;
      r -= dr;
      c -= dc;
    }
    if (count >= CONNECT) return true;
  }
  return false;
}

function evaluateGrid(grid, active) {
  const opp = active === 1 ? 2 : 1;
  let score = 0;

  // Center column control is critical in Four in a Row
  for (let r = 0; r < ROWS; r++) {
    const center = grid[cellIndex(r, 3)];
    if (center === active) score += 4;
    else if (center === opp) score -= 4;
    const left = grid[cellIndex(r, 2)];
    if (left === active) score += 2;
    else if (left === opp) score -= 2;
    const right = grid[cellIndex(r, 4)];
    if (right === active) score += 2;
    else if (right === opp) score -= 2;
  }

  // Score all 4-cell windows
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      for (const [dr, dc] of DIRECTIONS) {
        const endR = r + dr * (CONNECT - 1);
        const endC = c + dc * (CONNECT - 1);
        if (endR < 0 || endR >= ROWS || endC < 0 || endC >= COLS) continue;
        let ownCount = 0;
        let oppCount = 0;
        for (let k = 0; k < CONNECT; k++) {
          const v = grid[cellIndex(r + dr * k, c + dc * k)];
          if (v === active) ownCount++;
          else if (v === opp) oppCount++;
        }
        if (ownCount > 0 && oppCount > 0) continue;
        if (ownCount === 3) score += 16;
        else if (ownCount === 2) score += 4;
        else if (oppCount === 3) score -= 22;
        else if (oppCount === 2) score -= 4;
      }
    }
  }
  return score;
}

function negamax(grid, heights, filled, depth, active, alpha, beta) {
  if (filled >= ROWS * COLS) return 0;

  // Check if active player can win immediately
  for (let i = 0; i < COLUMN_ORDER.length; i++) {
    const c = COLUMN_ORDER[i];
    const r = dropRowFromHeights(heights, c);
    if (r < 0) continue;
    grid[cellIndex(r, c)] = active;
    const wins = isWinningMove(grid, r, c, active);
    grid[cellIndex(r, c)] = 0;
    if (wins) return 100000 + depth;
  }

  if (depth <= 0) return evaluateGrid(grid, active);

  const opp = active === 1 ? 2 : 1;
  let a = alpha;
  let best = -1000000;

  for (let i = 0; i < COLUMN_ORDER.length; i++) {
    const c = COLUMN_ORDER[i];
    const r = dropRowFromHeights(heights, c);
    if (r < 0) continue;
    grid[cellIndex(r, c)] = active;
    heights[c]++;
    const score = -negamax(grid, heights, filled + 1, depth - 1, opp, -beta, -a);
    heights[c]--;
    grid[cellIndex(r, c)] = 0;
    if (score > best) best = score;
    if (best > a) a = best;
    if (a >= beta) break;
  }
  return best;
}

function findBestMove(board, player, depth = SEARCH_DEPTH) {
  if (findWinningLine(board)) return null;
  const grid = new Int8Array(ROWS * COLS);
  const heights = new Int8Array(COLS);
  let filled = 0;

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = board[cellIndex(r, c)];
      if (!cell) continue;
      grid[cellIndex(r, c)] = cell === player ? 1 : 2;
      heights[c]++;
      filled++;
    }
  }
  if (filled >= ROWS * COLS) return null;

  // Step 1: Take immediate win if available
  for (const c of COLUMN_ORDER) {
    const r = dropRowFromHeights(heights, c);
    if (r < 0) continue;
    grid[cellIndex(r, c)] = 1;
    const wins = isWinningMove(grid, r, c, 1);
    grid[cellIndex(r, c)] = 0;
    if (wins) return c;
  }

  // Step 2: Block immediate opponent win if available
  for (const c of COLUMN_ORDER) {
    const r = dropRowFromHeights(heights, c);
    if (r < 0) continue;
    grid[cellIndex(r, c)] = 2;
    const oppWins = isWinningMove(grid, r, c, 2);
    grid[cellIndex(r, c)] = 0;
    if (oppWins) return c;
  }

  // Step 3: Alpha-beta negamax with center-first move ordering
  let bestCol = -1;
  let bestScore = -Infinity;
  for (const c of COLUMN_ORDER) {
    const r = dropRowFromHeights(heights, c);
    if (r < 0) continue;
    grid[cellIndex(r, c)] = 1;
    heights[c]++;
    const score = -negamax(grid, heights, filled + 1, depth, 2, -1000000, 1000000);
    heights[c]--;
    grid[cellIndex(r, c)] = 0;
    if (score > bestScore) {
      bestScore = score;
      bestCol = c;
    }
  }
  return bestCol >= 0 ? bestCol : null;
}

function pickAiMove(board, mode, aiPlayer) {
  const valid = validColumns(board);
  if (valid.length === 0) return null;

  if (mode === 'ai_easy') {
    for (const col of valid) {
      const row = findDropRow(board, col);
      const trial = board.slice();
      trial[cellIndex(row, col)] = aiPlayer;
      if (findWinningLine(trial)?.winner === aiPlayer) return col;
    }
    return valid[Math.floor(Math.random() * valid.length)];
  }

  if (mode === 'ai_hard') {
    return findBestMove(board, aiPlayer);
  }

  return null;
}

export const fourInARowGame = {
  id: 'four-in-a-row',
  title: 'Hedef 4',
  subtitle: 'Dikey Tahtada 4 Pul Diz',
  category: 'strategy',
  badge: '1-2 Kişi · AI',
  accent: '#5aa9e6',
  iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4" width="19" height="16" rx="3"/><circle cx="7.5" cy="9.5" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="9.5" r="2" opacity="0.45"/><circle cx="16.5" cy="9.5" r="2" opacity="0.45"/><circle cx="7.5" cy="14.5" r="2" opacity="0.45"/><circle cx="12" cy="14.5" r="2" fill="currentColor" stroke="none"/><circle cx="16.5" cy="14.5" r="2" fill="currentColor" stroke="none"/></svg>`,
  rules: [
    '7 sütunlu, 6 satırlı dikey tahtaya sırayla pul bırak; her pul yerçekimiyle sütunun en alt boş gözüne düşer.',
    'Yatay, dikey veya çapraz olarak 4 pulunu arka arkaya ilk dizen oyuncu kazanır.',
    'Merkez sütunu kontrol etmek çapraz ve yatay tehditler kurmak için büyük avantaj sağlar.',
    'Zor AI modu 5 hamle derinliğinde alfa-beta stratejisiyle oynar!',
  ],

  mount(container, ctx = {}) {
    let destroyed = false;
    let aiTimer = null;
    let hoverCol = -1;

    const state = {
      board: Array(ROWS * COLS).fill(null),
      currentPlayer: 'P1',
      winner: null,
      winningCells: [],
      isDraw: false,
      mode: 'ai_hard',
      p1Wins: 0,
      p2Wins: 0,
      draws: 0,
    };

    const renderedBoard = Array(ROWS * COLS).fill(null);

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
      return state.mode !== 'two_player' && !isGameOver() && state.currentPlayer === 'P2';
    }

    function getModeLabel() {
      return MODES.find((m) => m.id === state.mode)?.label || 'Hedef 4';
    }

    const p1Name = String(ctx.playerName || 'Oyuncu 1').trim() || 'Oyuncu 1';

    function getPlayerLabel(p) {
      if (state.mode === 'two_player') {
        return p === 'P1' ? p1Name : 'Oyuncu 2';
      }
      return p === 'P1' ? p1Name : 'AI';
    }

    container.innerHTML = `
      <div class="mg-fiar-root">
        <div class="mg-fiar-modes" role="tablist" aria-label="Oyun modu">
          ${MODES.map(
            (m) => `
            <button type="button" class="mg-fiar-mode-btn" data-mode="${m.id}" role="tab">
              ${m.label}
            </button>
          `
          ).join('')}
        </div>

        <div class="mg-fiar-scoreboard">
          <div class="mg-fiar-score-card is-p1" data-card="P1">
            <span class="mg-fiar-score-label">
              <span class="mg-fiar-chip-dot is-p1"></span>
              <span data-label="P1">Sen</span>
            </span>
            <span class="mg-fiar-score-val" data-val="P1">0</span>
          </div>
          <div class="mg-fiar-score-card" data-card="D">
            <span class="mg-fiar-score-label">Berabere</span>
            <span class="mg-fiar-score-val" data-val="D">0</span>
          </div>
          <div class="mg-fiar-score-card is-p2" data-card="P2">
            <span class="mg-fiar-score-label">
              <span class="mg-fiar-chip-dot is-p2"></span>
              <span data-label="P2">AI</span>
            </span>
            <span class="mg-fiar-score-val" data-val="P2">0</span>
          </div>
        </div>

        <div class="mg-fiar-status-row">
          <span class="mg-fiar-status-text" data-status>Senin Sıran</span>
        </div>

        <div class="mg-fiar-stage" data-stage>
          <div class="mg-fiar-preview-row" aria-hidden="true">
            ${Array.from({ length: COLS })
              .map(
                (_, c) => `
              <div class="mg-fiar-preview-slot" data-preview-col="${c}">
                <span class="mg-fiar-preview-disc is-p1" data-preview-disc="${c}"></span>
              </div>
            `
              )
              .join('')}
          </div>

          <div class="mg-fiar-rack">
            <div class="mg-fiar-grid" data-grid>
              ${Array.from({ length: ROWS * COLS })
                .map((_, idx) => {
                  const r = Math.floor(idx / COLS);
                  const c = idx % COLS;
                  return `<button type="button" class="mg-fiar-slot" data-row="${r}" data-col="${c}" aria-label="Sütun ${c + 1}"></button>`;
                })
                .join('')}
            </div>
          </div>

          <div class="mg-fiar-stand" aria-hidden="true">
            <div class="mg-fiar-foot"></div>
            <div class="mg-fiar-foot"></div>
          </div>
        </div>

        <div class="mg-fiar-actions">
          <button type="button" class="mg-fiar-btn-reset" data-reset>Skoru Sıfırla</button>
          <button type="button" class="mg-fiar-btn-next" data-next>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M8 16H3v5"/></svg>
            <span data-next-label>Yeni Tur</span>
          </button>
        </div>
      </div>
    `;

    const modeBtns = Array.from(container.querySelectorAll('[data-mode]'));
    const cardP1 = container.querySelector('[data-card="P1"]');
    const cardP2 = container.querySelector('[data-card="P2"]');
    const labelP1 = container.querySelector('[data-label="P1"]');
    const labelP2 = container.querySelector('[data-label="P2"]');
    const valP1 = container.querySelector('[data-val="P1"]');
    const valD = container.querySelector('[data-val="D"]');
    const valP2 = container.querySelector('[data-val="P2"]');
    const statusEl = container.querySelector('[data-status]');
    const stageEl = container.querySelector('[data-stage]');
    const previewSlots = Array.from(container.querySelectorAll('[data-preview-col]'));
    const previewDiscs = Array.from(container.querySelectorAll('[data-preview-disc]'));
    const slotBtns = Array.from(container.querySelectorAll('.mg-fiar-slot'));
    const resetBtn = container.querySelector('[data-reset]');
    const nextBtn = container.querySelector('[data-next]');
    const nextLabelEl = container.querySelector('[data-next-label]');

    function updatePreview() {
      const canInteract = !isGameOver() && !isAiTurn();
      const targetRow = canInteract && hoverCol >= 0 ? findDropRow(state.board, hoverCol) : -1;
      const pCls = state.currentPlayer === 'P1' ? 'is-p1' : 'is-p2';
      const targetCls = state.currentPlayer === 'P1' ? 'is-target-p1' : 'is-target-p2';

      previewSlots.forEach((slot, c) => {
        const show = canInteract && c === hoverCol && targetRow >= 0;
        slot.classList.toggle('is-visible', show);
        const disc = previewDiscs[c];
        disc.classList.toggle('is-p1', pCls === 'is-p1');
        disc.classList.toggle('is-p2', pCls === 'is-p2');
      });

      slotBtns.forEach((btn, idx) => {
        const r = Math.floor(idx / COLS);
        const c = idx % COLS;
        const isColHovered = canInteract && c === hoverCol && targetRow >= 0 && state.board[idx] === null;
        btn.classList.toggle('is-col-hover', isColHovered);
        btn.classList.toggle('is-target-p1', isColHovered && r === targetRow && targetCls === 'is-target-p1');
        btn.classList.toggle('is-target-p2', isColHovered && r === targetRow && targetCls === 'is-target-p2');
      });
    }

    function render(droppedIndex = -1) {
      const over = isGameOver();
      const aiTurn = isAiTurn();
      const twoP = state.mode === 'two_player';

      modeBtns.forEach((btn) => {
        const active = btn.dataset.mode === state.mode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
      });

      labelP1.textContent = getPlayerLabel('P1');
      labelP2.textContent = getPlayerLabel('P2');
      valP1.textContent = String(state.p1Wins);
      valD.textContent = String(state.draws);
      valP2.textContent = String(state.p2Wins);

      cardP1.classList.toggle('is-active-p1', !over && state.currentPlayer === 'P1');
      cardP2.classList.toggle('is-active-p2', !over && state.currentPlayer === 'P2');

      statusEl.className = 'mg-fiar-status-text';
      if (state.winner === 'P1') {
        statusEl.classList.add('is-p1');
        statusEl.textContent = twoP ? 'Altın 4\'ledi ve Kazandı!' : 'Kazandın! (4\'lü Seri)';
      } else if (state.winner === 'P2') {
        statusEl.classList.add('is-p2');
        statusEl.textContent = twoP ? 'Kızıl 4\'ledi ve Kazandı!' : 'Yapay Zeka Kazandı!';
      } else if (state.isDraw) {
        statusEl.textContent = 'Tahta Doldu — Berabere!';
      } else if (aiTurn) {
        statusEl.classList.add('is-p2');
        statusEl.textContent = 'Yapay zeka düşünüyor...';
      } else {
        statusEl.classList.add(state.currentPlayer === 'P1' ? 'is-p1' : 'is-p2');
        statusEl.textContent = twoP
          ? `Sıra: ${getPlayerLabel(state.currentPlayer)}`
          : 'Senin Sıran (Altın)';
      }

      nextLabelEl.textContent = over ? 'Tekrar Oyna' : 'Yeni Tur';

      const winSet = new Set(state.winningCells.map(([r, c]) => cellIndex(r, c)));

      slotBtns.forEach((btn, idx) => {
        const owner = state.board[idx];
        const prevOwner = renderedBoard[idx];
        const r = Math.floor(idx / COLS);
        const c = idx % COLS;

        if (owner !== prevOwner) {
          if (owner) {
            const pCls = owner === 'P1' ? 'is-p1' : 'is-p2';
            const isDropped = idx === droppedIndex;
            const dropPct = Math.round((r + 1.35) * 116);
            const dropDur = Math.round(205 + r * 46);
            btn.innerHTML = `<span class="mg-fiar-disc ${pCls} ${isDropped ? 'is-dropping' : ''}" style="--mg-fiar-drop:-${dropPct}%;--mg-fiar-dur:${dropDur}ms"></span>`;
          } else {
            btn.innerHTML = '';
          }
          renderedBoard[idx] = owner;
        }

        const discEl = btn.firstElementChild;
        if (discEl) {
          const isWin = winSet.has(idx);
          discEl.classList.toggle('is-win', isWin);
          discEl.classList.toggle('is-dimmed', Boolean(state.winner && !isWin));
        }

        const colFull = state.board[cellIndex(0, c)] !== null;
        btn.disabled = over || aiTurn || colFull;
      });

      updatePreview();
    }

    function scheduleAiIfNeeded() {
      clearAiTimer();
      if (destroyed || !isAiTurn()) return;
      aiTimer = setTimeout(() => {
        aiTimer = null;
        if (destroyed || !isAiTurn()) return;
        const col = pickAiMove(state.board, state.mode, 'P2');
        if (col !== null) {
          applyDrop(col);
        }
      }, 360);
    }

    function applyDrop(col) {
      if (destroyed || isGameOver()) return;
      const row = findDropRow(state.board, col);
      if (row < 0) return;

      const idx = cellIndex(row, col);
      const actor = state.currentPlayer;
      state.board[idx] = actor;
      ctx.sound?.move?.();

      const winInfo = findWinningLine(state.board);
      if (winInfo) {
        state.winner = winInfo.winner;
        state.winningCells = winInfo.cells;
        state.isDraw = false;
        if (winInfo.winner === 'P1') state.p1Wins += 1;
        else state.p2Wins += 1;

        hoverCol = -1;
        render(idx);
        if (state.mode === 'two_player') {
          ctx.sound?.win?.();
          ctx.recordResult?.({
            outcome: 'win',
            label: `2 Kişilik · ${getPlayerLabel(winInfo.winner)} Kazandı`,
          });
        } else if (winInfo.winner === 'P1') {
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

      if (validColumns(state.board).length === 0) {
        state.isDraw = true;
        state.draws += 1;
        hoverCol = -1;
        render(idx);
        ctx.sound?.draw?.();
        ctx.recordResult?.({
          outcome: 'draw',
          label: `${getModeLabel()} Berabere`,
        });
        return;
      }

      state.currentPlayer = nextPlayer(actor);
      render(idx);
      scheduleAiIfNeeded();
    }

    function resetBoard(resetScores = false) {
      clearAiTimer();
      state.board = Array(ROWS * COLS).fill(null);
      state.currentPlayer = 'P1';
      state.winner = null;
      state.winningCells = [];
      state.isDraw = false;
      if (resetScores) {
        state.p1Wins = 0;
        state.p2Wins = 0;
        state.draws = 0;
      }
      hoverCol = -1;
      render(-1);
    }

    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.mode;
        if (!nextMode || nextMode === state.mode) return;
        ctx.sound?.click?.();
        state.mode = nextMode;
        resetBoard(true);
      });
    });

    slotBtns.forEach((btn) => {
      const col = Number(btn.dataset.col);
      btn.addEventListener('pointerenter', () => {
        if (isGameOver() || isAiTurn()) return;
        if (hoverCol !== col) {
          hoverCol = col;
          updatePreview();
        }
      });
      btn.addEventListener('click', () => {
        if (isGameOver() || isAiTurn()) return;
        applyDrop(col);
      });
    });

    previewSlots.forEach((slot) => {
      const col = Number(slot.dataset.previewCol);
      slot.addEventListener('pointerenter', () => {
        if (isGameOver() || isAiTurn()) return;
        if (hoverCol !== col) {
          hoverCol = col;
          updatePreview();
        }
      });
      slot.addEventListener('click', () => {
        if (isGameOver() || isAiTurn()) return;
        applyDrop(col);
      });
    });

    stageEl.addEventListener('pointerleave', () => {
      if (hoverCol !== -1) {
        hoverCol = -1;
        updatePreview();
      }
    });

    nextBtn.addEventListener('click', () => {
      ctx.sound?.click?.();
      resetBoard(false);
    });

    resetBtn.addEventListener('click', () => {
      ctx.sound?.click?.();
      resetBoard(true);
    });

    render(-1);

    return () => {
      destroyed = true;
      clearAiTimer();
      container.innerHTML = '';
    };
  },
};
