import '../styles/chess.css';
import {
  MATERIAL_DISPLAY,
  createInitialChessState,
  findKing,
  getLegalMoves,
  makeChessMove,
  pickAiChessMove,
  undoChessMove,
} from './chessEngine.js';
import { renderChessPieceSvg } from './chessPiecesSvg.js';

const ICON_SVG = `
  <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <path d="M15 39h18v-3.5H15V39z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/>
    <path d="M23 11c9 1 13.5 7 13 24.5H17c0-7.5 8-5.5 6.5-17.5" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/>
    <path d="M24.5 18c.3 2.3-4.6 5.8-6.6 7-2.4 1.6-2.3 3.4-4 3.1-.8-.7 1.1-2.4 0-2.4-.8 0 .1 1-.8 1.6-.8 0-3.1.8-3.1-3.1 0-1.6 4.8-9.5 4.8-9.5s1.5-1.5 1.6-2.8c-.6-.8-.4-1.6-.4-2.4.8-.8 2.4 2 2.4 2H20s.6-1.6 2-2.4c.8 0 .8 2.4.8 2.4" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/>
    <circle cx="17.5" cy="15.5" r="1.3" fill="currentColor"/>
  </svg>
`;

const RULES = [
  'Klasik uluslararası satranç kuralları geçerlidir: Rok (kısa/uzun), Geçerken Alma (En Passant) ve Piyon Terfisi desteklenir.',
  'Bir taşına dokunarak gidebileceği tüm yasal kareleri gör, ardından hedef kareye dokunarak hamleni yap.',
  '2 Kişilik modda siyah taşları karşılıklı oyun için 180° döndürebilir veya tahtayı çevirebilirsin.',
  'Üçlü tekrar, 50 hamle kuralı ve yetersiz materyal durumlarında oyun otomatik berabere biter.',
  'Tamamen adil oyun: 2 kişilik veya yapay zeka modlarında hiçbir gizli hamle ipucu bulunmaz.',
];

const MODES = [
  { id: 'hard', label: 'Usta AI' },
  { id: 'medium', label: 'Orta AI' },
  { id: 'easy', label: 'Kolay AI' },
  { id: '2p', label: '2 Kişilik' },
];

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function materialScore(capturedList) {
  return capturedList.reduce((sum, type) => sum + (MATERIAL_DISPLAY[type] || 0), 0);
}

export const chessGame = {
  id: 'chess',
  title: 'Satranç Kulübü',
  subtitle: 'Tam Kurallı Strateji & Ustalar Masası',
  category: 'strategy',
  badge: '1-2 Kişi · AI',
  accent: '#e2ac49',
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

    let state = createInitialChessState();
    let mode = 'medium'; // 'easy' | 'medium' | 'hard' | '2p'
    let theme = 'emerald'; // 'emerald' | 'walnut'
    let flipped = false;
    let faceToFace = false;
    let selectedSq = null;
    let legalForSelected = [];
    let pendingPromotion = null; // { from, to, color }
    let aiThinking = false;
    let aiTimer = null;
    let disposed = false;

    const isGameOver = () =>
      state.status === 'checkmate' ||
      state.status === 'stalemate' ||
      state.status === 'draw';

    function clearAiTimer() {
      if (aiTimer) {
        clearTimeout(aiTimer);
        aiTimer = null;
      }
      aiThinking = false;
    }

    function recordOutcomeIfOver() {
      if (!isGameOver()) return;
      if (state.status === 'checkmate') {
        if (mode === '2p') {
          play('win');
          ctx.recordResult?.({ outcome: 'win', label: state.winner === 'w' ? 'Beyaz Kazandı' : 'Siyah Kazandı' });
        } else if (state.winner === 'w') {
          play('win');
          ctx.recordResult?.({ outcome: 'win', label: 'Şah Mat!' });
        } else {
          play('lose');
          ctx.recordResult?.({ outcome: 'loss', label: 'AI Mat Etti' });
        }
      } else {
        play('draw');
        ctx.recordResult?.({ outcome: 'draw', label: state.drawReason || 'Berabere' });
      }
    }

    function triggerAiIfNeeded() {
      if (disposed || mode === '2p' || isGameOver() || state.turn !== 'b') return;
      clearAiTimer();
      aiThinking = true;
      render();
      aiTimer = setTimeout(() => {
        aiTimer = null;
        if (disposed) return;
        const aiMove = pickAiChessMove(state, mode);
        aiThinking = false;
        if (aiMove) {
          const isCap = Boolean(aiMove.capture || aiMove.isEnPassant);
          state = makeChessMove(state, aiMove);
          play(isCap ? 'capture' : 'move');
          recordOutcomeIfOver();
        }
        render();
      }, 240);
    }

    function resetGame(nextMode = mode) {
      clearAiTimer();
      mode = nextMode;
      state = createInitialChessState();
      selectedSq = null;
      legalForSelected = [];
      pendingPromotion = null;
      play('click');
      render();
    }

    function commitMove(move) {
      const isCap = Boolean(move.capture || move.isEnPassant);
      state = makeChessMove(state, move);
      selectedSq = null;
      legalForSelected = [];
      pendingPromotion = null;
      play(isCap ? 'capture' : 'move');
      recordOutcomeIfOver();
      render();
      triggerAiIfNeeded();
    }

    function onSquareClick(sq) {
      if (aiThinking || isGameOver() || pendingPromotion) return;
      if (mode !== '2p' && state.turn === 'b') return;

      const matchingMoves = legalForSelected.filter((m) => m.to === sq);
      if (matchingMoves.length > 0) {
        if (matchingMoves.some((m) => m.promotion)) {
          pendingPromotion = {
            from: matchingMoves[0].from,
            to: sq,
            color: state.turn,
            options: matchingMoves,
          };
          play('click');
          render();
          return;
        }
        commitMove(matchingMoves[0]);
        return;
      }

      const piece = state.board[sq];
      if (piece && piece.color === state.turn) {
        if (selectedSq === sq) {
          selectedSq = null;
          legalForSelected = [];
        } else {
          selectedSq = sq;
          legalForSelected = getLegalMoves(state, state.turn).filter((m) => m.from === sq);
          play('click');
        }
        render();
      } else {
        selectedSq = null;
        legalForSelected = [];
        render();
      }
    }

    function onUndo() {
      if (aiThinking || state.snapshots.length === 0) return;
      play('click');
      const plies = mode === '2p' ? 1 : state.turn === 'w' && state.snapshots.length >= 2 ? 2 : 1;
      state = undoChessMove(state, plies);
      selectedSq = null;
      legalForSelected = [];
      pendingPromotion = null;
      render();
    }

    function renderPlayerStrip(color) {
      const isWhite = color === 'w';
      const name = isWhite
        ? mode === '2p'
          ? 'Beyaz Oyuncu'
          : 'Sen (Beyaz)'
        : mode === '2p'
          ? 'Siyah Oyuncu'
          : `Satranç AI (${MODES.find((m) => m.id === mode)?.label || 'AI'})`;
      const captured = isWhite ? state.capturedByWhite : state.capturedByBlack;
      const oppCaptured = isWhite ? state.capturedByBlack : state.capturedByWhite;
      const adv = materialScore(captured) - materialScore(oppCaptured);
      const isTurn = !isGameOver() && state.turn === color;

      const sortedCaps = captured
        .slice()
        .sort((a, b) => (MATERIAL_DISPLAY[b] || 0) - (MATERIAL_DISPLAY[a] || 0));

      return `
        <div class="mg-chess-strip ${isTurn ? 'is-turn' : ''}">
          <div class="mg-chess-player-meta">
            <span class="mg-chess-dot is-${color}"></span>
            <span class="mg-chess-pname">${name}</span>
          </div>
          <div class="mg-chess-cap-tray">
            ${sortedCaps
              .map((t) =>
                renderChessPieceSvg(
                  { color: isWhite ? 'b' : 'w', type: t },
                  { sizeClass: 'is-mini' }
                )
              )
              .join('')}
            ${adv > 0 ? `<span class="mg-chess-adv">+${adv}</span>` : ''}
          </div>
        </div>
      `;
    }

    function getStatusBanner() {
      if (aiThinking) return { text: 'Satranç AI düşünüyor...', cls: '' };
      if (state.status === 'checkmate') {
        const who = state.winner === 'w' ? 'Beyaz' : 'Siyah';
        return { text: `Şah Mat! ${who} kazandı.`, cls: 'is-over' };
      }
      if (state.status === 'stalemate') {
        return { text: 'Pat! Oyun berabere bitti.', cls: 'is-over' };
      }
      if (state.status === 'draw') {
        return { text: `Berabere (${state.drawReason || 'Kural'}).`, cls: 'is-over' };
      }
      if (state.status === 'check') {
        return {
          text: `ŞAH! Sıra ${state.turn === 'w' ? 'Beyaz' : 'Siyah'} taşlarda.`,
          cls: 'is-check',
        };
      }
      return {
        text: `Sıra ${state.turn === 'w' ? 'Beyaz' : 'Siyah'} taşlarda · Hamle ${state.fullMoveNumber}`,
        cls: '',
      };
    }

    function render() {
      const topColor = flipped ? 'w' : 'b';
      const bottomColor = flipped ? 'b' : 'w';
      const banner = getStatusBanner();
      const checkedKingSq =
        state.status === 'check' || state.status === 'checkmate'
          ? findKing(state.board, state.turn)
          : -1;
      const legalTargets = new Map();
      for (const m of legalForSelected) {
        legalTargets.set(m.to, Boolean(m.capture || m.isEnPassant));
      }

      const squaresHtml = [];
      for (let viewIdx = 0; viewIdx < 64; viewIdx += 1) {
        const sq = flipped ? 63 - viewIdx : viewIdx;
        const r = Math.floor(sq / 8);
        const c = sq % 8;
        const isLight = (r + c) % 2 === 0;
        const piece = state.board[sq];
        const isSelected = selectedSq === sq;
        const isLast = state.lastMove && (state.lastMove.from === sq || state.lastMove.to === sq);
        const isCheckedKing = sq === checkedKingSq;
        const isLegal = legalTargets.has(sq);
        const isLegalCapture = legalTargets.get(sq) === true;

        const viewR = Math.floor(viewIdx / 8);
        const viewC = viewIdx % 8;
        const rankLabel = viewC === 0 ? `<span class="mg-chess-coord mg-chess-coord-rank">${8 - r}</span>` : '';
        const fileLabel = viewR === 7 ? `<span class="mg-chess-coord mg-chess-coord-file">${FILES[c]}</span>` : '';

        const rotatedPiece = mode === '2p' && faceToFace && piece?.color === 'b';

        squaresHtml.push(`
          <button
            type="button"
            class="mg-chess-sq ${isLight ? 'is-light' : 'is-dark'} ${isLast ? 'is-last' : ''} ${isSelected ? 'is-selected' : ''} ${isCheckedKing ? 'is-check-king' : ''}"
            data-sq="${sq}"
            aria-label="${FILES[c]}${8 - r}"
          >
            ${rankLabel}
            ${fileLabel}
            ${piece ? renderChessPieceSvg(piece, { rotated: rotatedPiece }) : ''}
            ${isLegal && !isLegalCapture ? '<span class="mg-chess-legal-dot"></span>' : ''}
            ${isLegal && isLegalCapture ? '<span class="mg-chess-legal-ring"></span>' : ''}
          </button>
        `);
      }

      const promoHtml = pendingPromotion
        ? `
          <div class="mg-chess-promo-overlay">
            <div class="mg-chess-promo-title">Piyon Terfisi Seç</div>
            <div class="mg-chess-promo-row">
              ${['Q', 'R', 'B', 'N']
                .map(
                  (t) => `
                    <button type="button" class="mg-chess-promo-btn" data-promo="${t}" aria-label="${t}">
                      ${renderChessPieceSvg({ color: pendingPromotion.color, type: t })}
                    </button>
                  `
                )
                .join('')}
            </div>
          </div>
        `
        : '';

      const movesRibbonHtml =
        state.moveHistory.length === 0
          ? '<span>İlk hamleni yaparak oyuna başla.</span>'
          : state.moveHistory
              .slice(-14)
              .map(
                (m) =>
                  `<span class="mg-chess-move-chip">${m.color === 'w' ? `${m.moveNumber}. ` : ''}${m.san}</span>`
              )
              .join('');

      container.innerHTML = `
        <div class="mg-chess-root">
          <div class="mg-chess-modes" role="tablist">
            ${MODES.map(
              (m) =>
                `<button type="button" class="mg-chess-mode-btn ${mode === m.id ? 'is-active' : ''}" data-mode="${m.id}">${m.label}</button>`
            ).join('')}
          </div>

          ${renderPlayerStrip(topColor)}

          <div class="mg-chess-board-wrap">
            <div class="mg-chess-board theme-${theme}">
              ${squaresHtml.join('')}
            </div>
            ${promoHtml}
          </div>

          ${renderPlayerStrip(bottomColor)}

          <div class="mg-chess-banner ${banner.cls}">${banner.text}</div>

          <div class="mg-chess-moves" id="mg-chess-moves">${movesRibbonHtml}</div>

          <div class="mg-chess-toolbar">
            <button type="button" class="mg-chess-tool" data-act="undo" ${state.snapshots.length === 0 || aiThinking ? 'disabled' : ''}>Geri Al</button>
            <button type="button" class="mg-chess-tool ${flipped ? 'is-on' : ''}" data-act="flip">Çevir</button>
            <button type="button" class="mg-chess-tool ${mode === '2p' && faceToFace ? 'is-on' : ''}" data-act="${mode === '2p' ? 'face' : 'theme'}">
              ${mode === '2p' ? '180° Masa' : theme === 'emerald' ? 'Ceviz' : 'Zümrüt'}
            </button>
            <button type="button" class="mg-chess-tool" data-act="reset">Yeni Oyun</button>
          </div>
        </div>
      `;

      const movesEl = container.querySelector('#mg-chess-moves');
      if (movesEl) movesEl.scrollLeft = movesEl.scrollWidth;

      container.querySelectorAll('[data-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.mode !== mode) resetGame(btn.dataset.mode);
        });
      });

      container.querySelectorAll('[data-sq]').forEach((btn) => {
        btn.addEventListener('click', () => onSquareClick(Number(btn.dataset.sq)));
      });

      container.querySelectorAll('[data-promo]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!pendingPromotion) return;
          const chosen = pendingPromotion.options.find((m) => m.promotion === btn.dataset.promo);
          if (chosen) commitMove(chosen);
        });
      });

      container.querySelectorAll('[data-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const act = btn.dataset.act;
          if (act === 'undo') onUndo();
          else if (act === 'flip') {
            flipped = !flipped;
            play('click');
            render();
          } else if (act === 'face') {
            faceToFace = !faceToFace;
            play('click');
            render();
          } else if (act === 'theme') {
            theme = theme === 'emerald' ? 'walnut' : 'emerald';
            play('click');
            render();
          } else if (act === 'reset') {
            resetGame(mode);
          }
        });
      });
    }

    render();

    return () => {
      disposed = true;
      clearAiTimer();
    };
  },
};
