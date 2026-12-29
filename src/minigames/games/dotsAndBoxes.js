import '../styles/classicGames.css';

const EXACT_SOLVER_EDGE_LIMIT = 11;

const MODES = [
  { id: 'two_player', label: '2 Kişilik' },
  { id: 'ai_easy', label: 'Kolay AI' },
  { id: 'ai_master', label: 'Usta AI' },
];

const BOARD_SIZES = [3, 4, 5];

function nextPlayer(p) {
  return p === 'P1' ? 'P2' : 'P1';
}

function hIndex(n, row, col) {
  return row * n + col;
}

function vIndex(n, row, col) {
  return row * (n + 1) + col;
}

function bIndex(n, row, col) {
  return row * n + col;
}

function edgeKey(edge) {
  return `${edge.orientation}:${edge.row}:${edge.col}`;
}

function allEdges(n) {
  const result = [];
  for (let r = 0; r <= n; r++) {
    for (let c = 0; c < n; c++) {
      result.push({ orientation: 'H', row: r, col: c });
    }
  }
  for (let r = 0; r < n; r++) {
    for (let c = 0; c <= n; c++) {
      result.push({ orientation: 'V', row: r, col: c });
    }
  }
  return result;
}

function isEdgeTaken(state, edge) {
  const n = state.boxSize;
  if (edge.orientation === 'H') {
    if (edge.row < 0 || edge.row > n || edge.col < 0 || edge.col >= n) return true;
    return state.horizontalOwners[hIndex(n, edge.row, edge.col)] !== null;
  }
  if (edge.row < 0 || edge.row >= n || edge.col < 0 || edge.col > n) return true;
  return state.verticalOwners[vIndex(n, edge.row, edge.col)] !== null;
}

function availableEdges(state) {
  return allEdges(state.boxSize).filter((e) => !isEdgeTaken(state, e));
}

function adjacentBoxes(n, edge) {
  const out = [];
  if (edge.orientation === 'H') {
    if (edge.row > 0) out.push([edge.row - 1, edge.col]);
    if (edge.row < n) out.push([edge.row, edge.col]);
  } else {
    if (edge.col > 0) out.push([edge.row, edge.col - 1]);
    if (edge.col < n) out.push([edge.row, edge.col]);
  }
  return out;
}

function countBoxSides(n, h, v, br, bc) {
  let count = 0;
  if (h[hIndex(n, br, bc)] !== null) count++;
  if (h[hIndex(n, br + 1, bc)] !== null) count++;
  if (v[vIndex(n, br, bc)] !== null) count++;
  if (v[vIndex(n, br, bc + 1)] !== null) count++;
  return count;
}

function immediateCompletions(state, edge) {
  const n = state.boxSize;
  let count = 0;
  for (const [br, bc] of adjacentBoxes(n, edge)) {
    if (
      state.boxOwners[bIndex(n, br, bc)] === null &&
      countBoxSides(n, state.horizontalOwners, state.verticalOwners, br, bc) === 3
    ) {
      count++;
    }
  }
  return count;
}

function evaluateSafeMove(state, edge) {
  const n = state.boxSize;
  const adj = adjacentBoxes(n, edge);
  let score = 0;
  for (const [br, bc] of adj) {
    const sides = countBoxSides(n, state.horizontalOwners, state.verticalOwners, br, bc);
    if (sides === 0) score += 10;
    else if (sides === 1) score += 1;
    else score -= 100;
  }
  if (adj.length === 2) score += 2;
  return score;
}

function applyEdgeToSim(sim, edge) {
  const n = sim.boxSize;
  const newH = sim.horizontalOwners.slice();
  const newV = sim.verticalOwners.slice();
  const newBoxes = sim.boxOwners.slice();

  if (edge.orientation === 'H') {
    newH[hIndex(n, edge.row, edge.col)] = sim.currentPlayer;
  } else {
    newV[vIndex(n, edge.row, edge.col)] = sim.currentPlayer;
  }

  let completed = 0;
  for (const [br, bc] of adjacentBoxes(n, edge)) {
    const idx = bIndex(n, br, bc);
    if (newBoxes[idx] === null && countBoxSides(n, newH, newV, br, bc) === 4) {
      newBoxes[idx] = sim.currentPlayer;
      completed++;
    }
  }

  const allDone = newBoxes.every((b) => b !== null);
  return {
    boxSize: n,
    horizontalOwners: newH,
    verticalOwners: newV,
    boxOwners: newBoxes,
    currentPlayer: completed > 0 ? sim.currentPlayer : nextPlayer(sim.currentPlayer),
    isGameOver: allDone,
  };
}

function countBoxes(boxOwners, player) {
  let c = 0;
  for (let i = 0; i < boxOwners.length; i++) {
    if (boxOwners[i] === player) c++;
  }
  return c;
}

function simulateForcedChainGiven(state, openingEdge) {
  let sim = applyEdgeToSim(state, openingEdge);
  const opponent = sim.currentPlayer;
  if (opponent === state.currentPlayer) return 0;
  const startOppBoxes = countBoxes(sim.boxOwners, opponent);

  while (!sim.isGameOver && sim.currentPlayer === opponent) {
    const avail = availableEdges(sim);
    const capture = avail.find((e) => immediateCompletions(sim, e) > 0);
    if (!capture) break;
    sim = applyEdgeToSim(sim, capture);
  }
  const endOppBoxes = countBoxes(sim.boxOwners, opponent);
  return endOppBoxes - startOppBoxes;
}

function bitToEdge(n, numH, bit) {
  if (bit < numH) {
    return { orientation: 'H', row: Math.floor(bit / n), col: bit % n };
  }
  const vi = bit - numH;
  return { orientation: 'V', row: Math.floor(vi / (n + 1)), col: vi % (n + 1) };
}

function solveExact(state) {
  const n = state.boxSize;
  const numH = (n + 1) * n;
  const numV = n * (n + 1);
  const totalEdges = numH + numV;
  const numBoxes = n * n;

  const boxMasks = new Int32Array(numBoxes);
  const adjBoxes = Array.from({ length: totalEdges }, () => []);

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const bi = r * n + c;
      const top = r * n + c;
      const bottom = (r + 1) * n + c;
      const left = numH + r * (n + 1) + c;
      const right = numH + r * (n + 1) + (c + 1);
      boxMasks[bi] = (1 << top) | (1 << bottom) | (1 << left) | (1 << right);
      adjBoxes[top].push(bi);
      adjBoxes[bottom].push(bi);
      adjBoxes[left].push(bi);
      adjBoxes[right].push(bi);
    }
  }

  let currentMask = 0;
  for (let i = 0; i < numH; i++) {
    if (state.horizontalOwners[i] !== null) currentMask |= 1 << i;
  }
  for (let i = 0; i < numV; i++) {
    if (state.verticalOwners[i] !== null) currentMask |= 1 << (numH + i);
  }

  const fullMask = (1 << totalEdges) - 1;
  const memo = new Map();

  function completedCount(mask, newMask, edgeBit) {
    let gained = 0;
    const boxes = adjBoxes[edgeBit];
    for (let i = 0; i < boxes.length; i++) {
      const bm = boxMasks[boxes[i]];
      if ((mask & bm) !== bm && (newMask & bm) === bm) {
        gained++;
      }
    }
    return gained;
  }

  function negamax(mask) {
    if (mask === fullMask) return 0;
    const cached = memo.get(mask);
    if (cached !== undefined) return cached;

    let best = -Infinity;
    let rem = fullMask ^ mask;
    while (rem !== 0) {
      const lsb = rem & -rem;
      const bit = 31 - Math.clz32(lsb);
      rem ^= lsb;

      const newMask = mask | lsb;
      const gained = completedCount(mask, newMask, bit);
      const value = gained > 0 ? gained + negamax(newMask) : -negamax(newMask);
      if (value > best) best = value;
    }
    memo.set(mask, best);
    return best;
  }

  let bestBits = [];
  let bestVal = -Infinity;
  let rem = fullMask ^ currentMask;
  while (rem !== 0) {
    const lsb = rem & -rem;
    const bit = 31 - Math.clz32(lsb);
    rem ^= lsb;

    const newMask = currentMask | lsb;
    const gained = completedCount(currentMask, newMask, bit);
    const value = gained > 0 ? gained + negamax(newMask) : -negamax(newMask);
    if (value > bestVal) {
      bestVal = value;
      bestBits = [bit];
    } else if (value === bestVal) {
      bestBits.push(bit);
    }
  }

  const chosenBit = bestBits[Math.floor(Math.random() * bestBits.length)];
  return bitToEdge(n, numH, chosenBit);
}

function pickRandomBest(items, scoreFn, minimize = false) {
  let bestScore = minimize ? Infinity : -Infinity;
  let bestItems = [];
  for (const item of items) {
    const s = scoreFn(item);
    const better = minimize ? s < bestScore : s > bestScore;
    if (better) {
      bestScore = s;
      bestItems = [item];
    } else if (s === bestScore) {
      bestItems.push(item);
    }
  }
  return bestItems[Math.floor(Math.random() * bestItems.length)];
}

function findBestAiMove(state) {
  if (state.isGameOver) return null;
  const avail = availableEdges(state);
  if (avail.length === 0) return null;
  if (avail.length === 1) return avail[0];

  const n = state.boxSize;
  const totalEdges = 2 * n * (n + 1);
  if (totalEdges <= 30 && avail.length <= EXACT_SOLVER_EDGE_LIMIT) {
    return solveExact(state);
  }

  // Priority 1: Complete boxes immediately (prefer double boxes)
  const scoringMoves = avail
    .map((edge) => ({ edge, count: immediateCompletions(state, edge) }))
    .filter((x) => x.count > 0);
  if (scoringMoves.length > 0) {
    return pickRandomBest(scoringMoves, (x) => x.count, false).edge;
  }

  // Priority 2: Safe moves (never leave an adjacent box with 3 sides)
  const safeMoves = avail.filter((edge) =>
    adjacentBoxes(n, edge).every(
      ([br, bc]) =>
        countBoxSides(n, state.horizontalOwners, state.verticalOwners, br, bc) !== 2
    )
  );
  if (safeMoves.length > 0) {
    return pickRandomBest(safeMoves, (e) => evaluateSafeMove(state, e), false);
  }

  // Priority 3: Forced sacrifice — give away the smallest capturable chain
  return pickRandomBest(avail, (e) => simulateForcedChainGiven(state, e), true);
}

function pickAiMove(state) {
  if (state.isGameOver) return null;
  const avail = availableEdges(state);
  if (avail.length === 0) return null;

  if (state.mode === 'ai_easy') {
    const capture = avail.find((e) => immediateCompletions(state, e) > 0);
    if (capture) return capture;
    return avail[Math.floor(Math.random() * avail.length)];
  }
  if (state.mode === 'ai_master') {
    return findBestAiMove(state);
  }
  return null;
}

function getBoardGeometry(n) {
  const size = 320;
  if (n === 3) {
    const pad = 28;
    const step = (size - pad * 2) / n;
    return { size, pad, step, dotR: 7.5, dotGap: 11.5, edgeW: 7.5, glowW: 15, hitW: 36, boxInset: 12, boxRadius: 12, fontSize: 28 };
  }
  if (n === 4) {
    const pad = 24;
    const step = (size - pad * 2) / n;
    return { size, pad, step, dotR: 6.2, dotGap: 9.8, edgeW: 6.4, glowW: 13, hitW: 30, boxInset: 10, boxRadius: 9, fontSize: 22 };
  }
  const pad = 20;
  const step = (size - pad * 2) / n;
  return { size, pad, step, dotR: 5.2, dotGap: 8.2, edgeW: 5.4, glowW: 11, hitW: 25, boxInset: 8, boxRadius: 7.5, fontSize: 17 };
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function findClosestEdge(state, vx, vy, geo) {
  const n = state.boxSize;
  const maxDist = geo.step * 0.44;
  let bestEdge = null;
  let bestDist = maxDist;

  for (let r = 0; r <= n; r++) {
    for (let c = 0; c < n; c++) {
      const edge = { orientation: 'H', row: r, col: c };
      if (isEdgeTaken(state, edge)) continue;
      const y = geo.pad + r * geo.step;
      const x0 = geo.pad + c * geo.step;
      const x1 = geo.pad + (c + 1) * geo.step;
      const dist = distanceToSegment(vx, vy, x0, y, x1, y);
      if (dist < bestDist) {
        bestDist = dist;
        bestEdge = edge;
      }
    }
  }
  for (let r = 0; r < n; r++) {
    for (let c = 0; c <= n; c++) {
      const edge = { orientation: 'V', row: r, col: c };
      if (isEdgeTaken(state, edge)) continue;
      const x = geo.pad + c * geo.step;
      const y0 = geo.pad + r * geo.step;
      const y1 = geo.pad + (r + 1) * geo.step;
      const dist = distanceToSegment(vx, vy, x, y0, x, y1);
      if (dist < bestDist) {
        bestDist = dist;
        bestEdge = edge;
      }
    }
  }
  return bestEdge;
}

export const dotsAndBoxesGame = {
  id: 'dots-and-boxes',
  title: 'Kutu Kapmaca',
  subtitle: 'Çizgileri Birleştir, Alanı Ele Geçir',
  category: 'strategy',
  badge: '1-2 Kişi · AI',
  accent: '#3bc47d',
  iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="5" r="1.8" fill="currentColor"/><circle cx="19" cy="5" r="1.8" fill="currentColor"/><circle cx="5" cy="19" r="1.8" fill="currentColor"/><circle cx="19" cy="19" r="1.8" fill="currentColor"/><line x1="8.5" y1="5" x2="15.5" y2="5"/><line x1="5" y1="8.5" x2="5" y2="15.5"/><line x1="19" y1="8.5" x2="19" y2="15.5"/><line x1="8.5" y1="19" x2="15.5" y2="19"/><rect x="8.5" y="8.5" width="7" height="7" rx="1.5" fill="currentColor" fill-opacity="0.28" stroke="none"/></svg>`,
  rules: [
    'Sırayla iki nokta arasına bir yatay veya dikey çizgi çek.',
    'Bir karenin 4. kenarını tamamlayan oyuncu o kutuyu ele geçirir ve anında ekstra hamle kazanır!',
    'Zincirleme kutular kaparak kombo yapabilir, rakipten alan çalabilirsin.',
    'Tüm kutular dolduğunda en çok kutuya sahip olan oyuncu turu kazanır. 3×3, 4×4 ve 5×5 tahta boyutlarını deneyebilirsin.',
  ],

  mount(container, ctx = {}) {
    let destroyed = false;
    let aiTimer = null;

    function createRoundState(boxSize, mode, prevScores = null) {
      return {
        boxSize,
        mode,
        horizontalOwners: Array((boxSize + 1) * boxSize).fill(null),
        verticalOwners: Array(boxSize * (boxSize + 1)).fill(null),
        boxOwners: Array(boxSize * boxSize).fill(null),
        currentPlayer: 'P1',
        isGameOver: false,
        winner: null,
        p1Wins: prevScores ? prevScores.p1Wins : 0,
        p2Wins: prevScores ? prevScores.p2Wins : 0,
        draws: prevScores ? prevScores.draws : 0,
        lastEdge: null,
        newlyCaptured: new Set(),
        comboPlayer: null,
        comboCount: 0,
      };
    }

    let state = createRoundState(3, 'ai_master');

    function clearAiTimer() {
      if (aiTimer !== null) {
        clearTimeout(aiTimer);
        aiTimer = null;
      }
    }

    function isAiTurn() {
      return state.mode !== 'two_player' && !state.isGameOver && state.currentPlayer === 'P2';
    }

    function getModeLabel() {
      return MODES.find((m) => m.id === state.mode)?.label || 'Kutu Kapmaca';
    }

    const p1Name = String(ctx.playerName || 'Oyuncu 1').trim() || 'Oyuncu 1';

    function getPlayerName(p) {
      if (state.mode === 'two_player') {
        return p === 'P1' ? p1Name : 'Oyuncu 2';
      }
      return p === 'P1' ? p1Name : 'AI';
    }

    function getBoxInitial(p) {
      if (state.mode === 'two_player') {
        return p === 'P1' ? p1Name.slice(0, 1).toUpperCase() : '2';
      }
      return p === 'P1' ? p1Name.slice(0, 1).toUpperCase() : 'AI';
    }

    container.innerHTML = `
      <div class="mg-dab-root">
        <div class="mg-dab-controls-bar">
          <div class="mg-dab-modes" role="tablist" aria-label="Oyun modu">
            ${MODES.map(
              (m) => `
              <button type="button" class="mg-dab-mode-btn" data-mode="${m.id}" role="tab">
                ${m.label}
              </button>
            `
            ).join('')}
          </div>
          <div class="mg-dab-size-row">
            <span class="mg-dab-size-label">Tahta Boyutu</span>
            <div class="mg-dab-size-pills" role="group" aria-label="Tahta boyutu">
              ${BOARD_SIZES.map(
                (sz) => `
                <button type="button" class="mg-dab-size-btn" data-size="${sz}">
                  ${sz}×${sz}
                </button>
              `
              ).join('')}
            </div>
          </div>
        </div>

        <div class="mg-dab-scoreboard">
          <div class="mg-dab-score-card is-p1" data-card="P1">
            <span class="mg-dab-score-label">
              <span class="mg-dab-swatch mg-dab-swatch-p1"></span>
              <span data-label="P1">Sen</span>
            </span>
            <span class="mg-dab-score-val" data-val="P1">0</span>
            <span class="mg-dab-score-sub" data-sub="P1">Tur: 0</span>
          </div>
          <div class="mg-dab-score-card" data-card="REM">
            <span class="mg-dab-score-label">Kalan</span>
            <span class="mg-dab-score-val" data-val="REM">9</span>
            <span class="mg-dab-score-sub" data-sub="REM">9 Kutu</span>
          </div>
          <div class="mg-dab-score-card is-p2" data-card="P2">
            <span class="mg-dab-score-label">
              <span class="mg-dab-swatch mg-dab-swatch-p2"></span>
              <span data-label="P2">AI</span>
            </span>
            <span class="mg-dab-score-val" data-val="P2">0</span>
            <span class="mg-dab-score-sub" data-sub="P2">Tur: 0</span>
          </div>
        </div>

        <div class="mg-dab-status-banner">
          <span class="mg-dab-status-text" data-status>Sıra: Sen</span>
          <span data-combo-slot></span>
        </div>

        <div class="mg-dab-board-wrap">
          <svg class="mg-dab-svg" viewBox="0 0 320 320" data-board-svg aria-label="Kutu Kapmaca Tahtası"></svg>
        </div>

        <div class="mg-dab-actions">
          <button type="button" class="mg-dab-btn-reset" data-reset>Skoru Sıfırla</button>
          <button type="button" class="mg-dab-btn-next" data-next>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M8 16H3v5"/></svg>
            <span data-next-label>Yeni Tur</span>
          </button>
        </div>
      </div>
    `;

    const modeBtns = Array.from(container.querySelectorAll('[data-mode]'));
    const sizeBtns = Array.from(container.querySelectorAll('[data-size]'));
    const cardP1 = container.querySelector('[data-card="P1"]');
    const cardP2 = container.querySelector('[data-card="P2"]');
    const labelP1 = container.querySelector('[data-label="P1"]');
    const labelP2 = container.querySelector('[data-label="P2"]');
    const valP1 = container.querySelector('[data-val="P1"]');
    const valP2 = container.querySelector('[data-val="P2"]');
    const valRem = container.querySelector('[data-val="REM"]');
    const subP1 = container.querySelector('[data-sub="P1"]');
    const subP2 = container.querySelector('[data-sub="P2"]');
    const subRem = container.querySelector('[data-sub="REM"]');
    const statusEl = container.querySelector('[data-status]');
    const comboSlot = container.querySelector('[data-combo-slot]');
    const svgEl = container.querySelector('[data-board-svg]');
    const resetBtn = container.querySelector('[data-reset]');
    const nextBtn = container.querySelector('[data-next]');
    const nextLabelEl = container.querySelector('[data-next-label]');

    function renderBoardSvg() {
      const n = state.boxSize;
      const geo = getBoardGeometry(n);
      const aiTurn = isAiTurn();
      const interactive = !state.isGameOver && !aiTurn;
      const turnHoverClass = interactive
        ? state.currentPlayer === 'P1'
          ? 'is-turn-p1'
          : 'is-turn-p2'
        : '';
      const lastKey = state.lastEdge ? edgeKey(state.lastEdge) : '';

      const parts = [];

      // 1. Boxes
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const bi = bIndex(n, r, c);
          const owner = state.boxOwners[bi];
          const x = geo.pad + c * geo.step + geo.boxInset;
          const y = geo.pad + r * geo.step + geo.boxInset;
          const w = geo.step - geo.boxInset * 2;
          if (!owner) {
            parts.push(
              `<rect class="mg-dab-box-empty" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${w.toFixed(1)}" rx="${geo.boxRadius}" />`
            );
          } else {
            const pCls = owner === 'P1' ? 'is-p1' : 'is-p2';
            const popCls = state.newlyCaptured.has(bi) ? 'is-pop' : '';
            const cx = x + w / 2;
            const cy = y + w / 2;
            parts.push(
              `<rect class="mg-dab-box-fill ${pCls} ${popCls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${w.toFixed(1)}" rx="${geo.boxRadius}" />`
            );
            parts.push(
              `<text class="mg-dab-box-text ${pCls} ${popCls}" x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" font-size="${geo.fontSize}">${getBoxInitial(owner)}</text>`
            );
          }
        }
      }

      // 2. Horizontal edges (100% uniform neutral tracks when untaken, zero hints)
      for (let r = 0; r <= n; r++) {
        for (let c = 0; c < n; c++) {
          const owner = state.horizontalOwners[hIndex(n, r, c)];
          const y = geo.pad + r * geo.step;
          const x1 = geo.pad + c * geo.step + geo.dotGap;
          const x2 = geo.pad + (c + 1) * geo.step - geo.dotGap;
          const key = `H:${r}:${c}`;

          if (owner) {
            const pCls = owner === 'P1' ? 'is-p1' : 'is-p2';
            if (key === lastKey) {
              parts.push(
                `<line class="mg-dab-edge-glow ${pCls}" x1="${x1.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y.toFixed(1)}" stroke-width="${geo.glowW}" />`
              );
            }
            parts.push(
              `<line class="mg-dab-edge-taken ${pCls}" x1="${x1.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y.toFixed(1)}" stroke-width="${geo.edgeW}" />`
            );
          } else {
            parts.push(`
              <g class="mg-dab-edge-group ${turnHoverClass}">
                <line class="mg-dab-edge-track ${interactive ? 'is-interactive' : ''}" x1="${x1.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y.toFixed(1)}" stroke-width="${(geo.edgeW * 0.72).toFixed(1)}" />
                ${
                  interactive
                    ? `<line class="mg-dab-hit" role="button" tabindex="0" aria-label="Yatay çizgi satır ${r + 1} sütun ${c + 1}" data-edge-o="H" data-edge-r="${r}" data-edge-c="${c}" x1="${x1.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y.toFixed(1)}" stroke-width="${geo.hitW}" />`
                    : ''
                }
              </g>
            `);
          }
        }
      }

      // 3. Vertical edges (100% uniform neutral tracks when untaken, zero hints)
      for (let r = 0; r < n; r++) {
        for (let c = 0; c <= n; c++) {
          const owner = state.verticalOwners[vIndex(n, r, c)];
          const x = geo.pad + c * geo.step;
          const y1 = geo.pad + r * geo.step + geo.dotGap;
          const y2 = geo.pad + (r + 1) * geo.step - geo.dotGap;
          const key = `V:${r}:${c}`;

          if (owner) {
            const pCls = owner === 'P1' ? 'is-p1' : 'is-p2';
            if (key === lastKey) {
              parts.push(
                `<line class="mg-dab-edge-glow ${pCls}" x1="${x.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y2.toFixed(1)}" stroke-width="${geo.glowW}" />`
              );
            }
            parts.push(
              `<line class="mg-dab-edge-taken ${pCls}" x1="${x.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y2.toFixed(1)}" stroke-width="${geo.edgeW}" />`
            );
          } else {
            parts.push(`
              <g class="mg-dab-edge-group ${turnHoverClass}">
                <line class="mg-dab-edge-track ${interactive ? 'is-interactive' : ''}" x1="${x.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y2.toFixed(1)}" stroke-width="${(geo.edgeW * 0.72).toFixed(1)}" />
                ${
                  interactive
                    ? `<line class="mg-dab-hit" role="button" tabindex="0" aria-label="Dikey çizgi satır ${r + 1} sütun ${c + 1}" data-edge-o="V" data-edge-r="${r}" data-edge-c="${c}" x1="${x.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y2.toFixed(1)}" stroke-width="${geo.hitW}" />`
                    : ''
                }
              </g>
            `);
          }
        }
      }

      // 4. Dots
      for (let r = 0; r <= n; r++) {
        for (let c = 0; c <= n; c++) {
          const cx = geo.pad + c * geo.step;
          const cy = geo.pad + r * geo.step;
          parts.push(
            `<circle class="mg-dab-dot" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${geo.dotR}" />`
          );
        }
      }

      svgEl.innerHTML = parts.join('');
    }

    function render() {
      const p1Boxes = countBoxes(state.boxOwners, 'P1');
      const p2Boxes = countBoxes(state.boxOwners, 'P2');
      const totalBoxes = state.boxSize * state.boxSize;
      const remBoxes = totalBoxes - p1Boxes - p2Boxes;
      const aiTurn = isAiTurn();

      modeBtns.forEach((btn) => {
        const active = btn.dataset.mode === state.mode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
      });

      sizeBtns.forEach((btn) => {
        const active = Number(btn.dataset.size) === state.boxSize;
        btn.classList.toggle('is-active', active);
      });

      labelP1.textContent = getPlayerName('P1');
      labelP2.textContent = getPlayerName('P2');
      valP1.textContent = String(p1Boxes);
      valP2.textContent = String(p2Boxes);
      valRem.textContent = String(remBoxes);
      subP1.textContent = `Tur: ${state.p1Wins}`;
      subP2.textContent = `Tur: ${state.p2Wins}`;
      subRem.textContent = state.draws > 0 ? `Berabere: ${state.draws}` : `${totalBoxes} Kutu`;

      cardP1.classList.toggle('is-active-p1', !state.isGameOver && state.currentPlayer === 'P1');
      cardP2.classList.toggle('is-active-p2', !state.isGameOver && state.currentPlayer === 'P2');

      statusEl.className = 'mg-dab-status-text';
      if (state.isGameOver) {
        if (state.winner === 'P1') {
          statusEl.classList.add('is-p1');
          statusEl.textContent =
            state.mode === 'two_player' ? 'Altın (1) Kazandı!' : `Kazandın! (${p1Boxes}-${p2Boxes})`;
        } else if (state.winner === 'P2') {
          statusEl.classList.add('is-p2');
          statusEl.textContent =
            state.mode === 'two_player'
              ? 'Zümrüt (2) Kazandı!'
              : `Yapay Zeka Kazandı (${p2Boxes}-${p1Boxes})`;
        } else {
          statusEl.textContent = `Berabere! (${p1Boxes}-${p2Boxes})`;
        }
      } else if (aiTurn) {
        statusEl.classList.add('is-p2');
        statusEl.textContent = 'Yapay zeka hamle yapıyor...';
      } else {
        statusEl.classList.add(state.currentPlayer === 'P1' ? 'is-p1' : 'is-p2');
        statusEl.textContent =
          state.mode === 'two_player'
            ? `Sıra: ${getPlayerName(state.currentPlayer)}`
            : 'Senin Sıran';
      }

      if (!state.isGameOver && state.comboCount > 0 && state.comboPlayer === state.currentPlayer) {
        const cls = state.comboPlayer === 'P1' ? 'is-p1' : 'is-p2';
        const txt =
          state.comboCount === 1
            ? '+1 Kutu · Ekstra Hamle!'
            : `×${state.comboCount} Seri · Ekstra Hamle!`;
        comboSlot.innerHTML = `<span class="mg-dab-combo-badge ${cls}">${txt}</span>`;
      } else {
        comboSlot.innerHTML = '';
      }

      nextLabelEl.textContent = state.isGameOver ? 'Tekrar Oyna' : 'Yeni Tur';
      renderBoardSvg();
    }

    function scheduleAiIfNeeded() {
      clearAiTimer();
      if (destroyed || !isAiTurn()) return;
      aiTimer = setTimeout(() => {
        aiTimer = null;
        if (destroyed || !isAiTurn()) return;
        const move = pickAiMove(state);
        if (move) {
          applyMove(move);
        }
      }, 320);
    }

    function applyMove(edge) {
      if (destroyed || state.isGameOver || isEdgeTaken(state, edge)) return;

      const n = state.boxSize;
      const actor = state.currentPlayer;

      if (edge.orientation === 'H') {
        state.horizontalOwners[hIndex(n, edge.row, edge.col)] = actor;
      } else {
        state.verticalOwners[vIndex(n, edge.row, edge.col)] = actor;
      }

      const newlyCaptured = new Set();
      for (const [br, bc] of adjacentBoxes(n, edge)) {
        const bi = bIndex(n, br, bc);
        if (
          state.boxOwners[bi] === null &&
          countBoxSides(n, state.horizontalOwners, state.verticalOwners, br, bc) === 4
        ) {
          state.boxOwners[bi] = actor;
          newlyCaptured.add(bi);
        }
      }

      state.lastEdge = edge;
      state.newlyCaptured = newlyCaptured;

      const completed = newlyCaptured.size;
      if (completed > 0) {
        state.comboCount = state.comboPlayer === actor ? state.comboCount + completed : completed;
        state.comboPlayer = actor;
        ctx.sound?.capture?.();
      } else {
        state.comboCount = 0;
        state.comboPlayer = null;
        ctx.sound?.move?.();
      }

      const allDone = state.boxOwners.every((b) => b !== null);
      if (allDone) {
        const p1 = countBoxes(state.boxOwners, 'P1');
        const p2 = countBoxes(state.boxOwners, 'P2');
        state.isGameOver = true;
        state.winner = p1 > p2 ? 'P1' : p2 > p1 ? 'P2' : null;
        if (state.winner === 'P1') state.p1Wins += 1;
        else if (state.winner === 'P2') state.p2Wins += 1;
        else state.draws += 1;

        render();
        const boardTag = `${n}×${n}`;
        if (state.winner === null) {
          ctx.sound?.draw?.();
          ctx.recordResult?.({
            outcome: 'draw',
            label: `${getModeLabel()} (${boardTag}) Berabere`,
          });
        } else if (state.mode === 'two_player') {
          ctx.sound?.win?.();
          ctx.recordResult?.({
            outcome: 'win',
            label: `2 Kişilik (${boardTag}) · ${getPlayerName(state.winner)}`,
          });
        } else if (state.winner === 'P1') {
          ctx.sound?.win?.();
          ctx.recordResult?.({
            outcome: 'win',
            label: `${getModeLabel()} (${boardTag}) ${p1}-${p2}`,
          });
        } else {
          ctx.sound?.lose?.();
          ctx.recordResult?.({
            outcome: 'loss',
            label: `${getModeLabel()} (${boardTag}) ${p1}-${p2}`,
          });
        }
        return;
      }

      if (completed === 0) {
        state.currentPlayer = nextPlayer(actor);
      }

      render();
      scheduleAiIfNeeded();
    }

    svgEl.addEventListener('click', (ev) => {
      if (state.isGameOver || isAiTurn()) return;
      const hitEl = ev.target.closest?.('[data-edge-o]');
      if (hitEl) {
        applyMove({
          orientation: hitEl.dataset.edgeO,
          row: Number(hitEl.dataset.edgeR),
          col: Number(hitEl.dataset.edgeC),
        });
        return;
      }
      // Fallback: snap to closest untaken edge for effortless thumb play
      const rect = svgEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const geo = getBoardGeometry(state.boxSize);
      const vx = ((ev.clientX - rect.left) / rect.width) * geo.size;
      const vy = ((ev.clientY - rect.top) / rect.height) * geo.size;
      const closest = findClosestEdge(state, vx, vy, geo);
      if (closest) {
        applyMove(closest);
      }
    });

    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.mode;
        if (!nextMode || nextMode === state.mode) return;
        ctx.sound?.click?.();
        clearAiTimer();
        state = createRoundState(state.boxSize, nextMode);
        render();
      });
    });

    sizeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSize = Number(btn.dataset.size);
        if (!nextSize || nextSize === state.boxSize) return;
        ctx.sound?.click?.();
        clearAiTimer();
        state = createRoundState(nextSize, state.mode, state);
        render();
      });
    });

    nextBtn.addEventListener('click', () => {
      ctx.sound?.click?.();
      clearAiTimer();
      state = createRoundState(state.boxSize, state.mode, state);
      render();
    });

    resetBtn.addEventListener('click', () => {
      ctx.sound?.click?.();
      clearAiTimer();
      state = createRoundState(state.boxSize, state.mode);
      render();
    });

    render();

    return () => {
      destroyed = true;
      clearAiTimer();
      container.innerHTML = '';
    };
  },
};
