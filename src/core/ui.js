import { failed } from '../models/notice.js';

const WHITE_GLYPHS = { q: '♕', r: '♖', b: '♗', n: '♘' };
const BLACK_GLYPHS = { q: '♛', r: '♜', b: '♝', n: '♞' };

const GRAPHICS_LABELS = { auto: 'Auto', high: 'High', low: 'Low' };

const LEVEL_LABELS = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

function colorLabel(color) {
  return color === 'w' ? 'White (Ice)' : 'Black (Volcano)';
}

function formatStatus(status, options = {}) {
  const {
    mode = 'two-player',
    computerColor = null,
    aiThinking = false,
    aiError = null,
  } = options;

  if (status.isCheckmate) {
    return {
      turn: 'Game over',
      message: `Checkmate — ${colorLabel(status.winner)} wins`,
      badge: `Checkmate · ${colorLabel(status.winner)}`,
      tone: 'gameover',
    };
  }
  if (status.isStalemate) {
    return {
      turn: 'Game over',
      message: 'Draw by stalemate',
      badge: 'Stalemate',
      tone: 'gameover',
    };
  }
  if (status.isInsufficientMaterial) {
    return {
      turn: 'Game over',
      message: 'Draw — insufficient material',
      badge: 'Draw · Material',
      tone: 'gameover',
    };
  }
  if (status.isThreefoldRepetition) {
    return {
      turn: 'Game over',
      message: 'Draw by threefold repetition',
      badge: 'Draw · Repetition',
      tone: 'gameover',
    };
  }
  if (status.isDrawByFiftyMoves) {
    return {
      turn: 'Game over',
      message: 'Draw by fifty-move rule',
      badge: 'Draw · 50 moves',
      tone: 'gameover',
    };
  }
  if (status.isDraw) {
    return {
      turn: 'Game over',
      message: 'Draw',
      badge: 'Draw',
      tone: 'gameover',
    };
  }

  const isComputerTurn = mode === 'computer' && status.turn === computerColor;

  if (aiError && isComputerTurn) {
    return {
      turn: `${colorLabel(status.turn)} to move`,
      message: `${aiError} Retry or start a new game.`,
      badge: 'AI failed',
      tone: 'error',
    };
  }

  if (aiThinking && isComputerTurn) {
    return {
      turn: 'Computer is thinking...',
      message: status.isCheck
        ? `${colorLabel(status.turn)} is in check · Computer is thinking...`
        : 'Computer is thinking...',
      badge: status.isCheck ? 'Check' : '',
      tone: 'thinking',
    };
  }

  const turnText = `${colorLabel(status.turn)} to move`;
  if (status.isCheck) {
    return {
      turn: turnText,
      message: `${colorLabel(status.turn)} is in check`,
      badge: 'Check',
      tone: 'check',
    };
  }
  return {
    turn: turnText,
    message: isComputerTurn ? 'Computer turn' : 'Click a piece to see legal moves',
    badge: '',
    tone: 'normal',
  };
}

export function createUI({
  onNewGame,
  onUndo,
  onFlipBoard,
  onSkipFight,
  onToggleFastMode,
  onToggleSound,
  onChangeGraphics,
  onRetryAI,
}) {
  const loadingBanner = document.getElementById('loading-banner');
  const loadingText = document.getElementById('loading-text');
  const loadingFill = document.getElementById('loading-fill');
  const modeSubtitle = document.getElementById('mode-subtitle');
  const statusCard = document.querySelector('.status-card');
  const turnDot = document.getElementById('turn-dot');
  const turnText = document.getElementById('turn-text');
  const statusText = document.getElementById('status-text');

  const mobileTurnDot = document.getElementById('mobile-turn-dot');
  const mobileTurnText = document.getElementById('mobile-turn-text');
  const mobileStatusBadge = document.getElementById('mobile-status-badge');

  const btnNewGame = document.getElementById('btn-new-game');
  const btnUndo = document.getElementById('btn-undo');
  const btnFlip = document.getElementById('btn-flip');
  const btnSkip = document.getElementById('btn-skip');
  const btnRetry = document.getElementById('btn-retry');
  const btnFast = document.getElementById('btn-fast');
  const btnSound = document.getElementById('btn-sound');
  const btnGraphics = document.getElementById('btn-graphics');

  const moveCount = document.getElementById('move-count');
  const moveList = document.getElementById('move-list');

  const newGameModal = document.getElementById('new-game-modal');
  const newGameTitle = document.getElementById('new-game-title');
  const computerOptions = document.getElementById('computer-options');
  const btnNewGameStart = document.getElementById('btn-new-game-start');
  const btnNewGameCancel = document.getElementById('btn-new-game-cancel');
  const modeButtons = [...newGameModal.querySelectorAll('[data-mode]')];
  const levelButtons = [...newGameModal.querySelectorAll('[data-level]')];
  const sideButtons = [...newGameModal.querySelectorAll('[data-side]')];

  const promoModal = document.getElementById('promotion-modal');
  const promoCancel = document.getElementById('btn-promo-cancel');
  const promoButtons = [...promoModal.querySelectorAll('.promo-btn')];
  const promoGlyphs = [...promoModal.querySelectorAll('.promo-glyph')];

  btnNewGame.addEventListener('click', onNewGame);
  btnUndo.addEventListener('click', onUndo);
  btnFlip.addEventListener('click', onFlipBoard);
  btnSkip.addEventListener('click', onSkipFight);
  btnRetry.addEventListener('click', onRetryAI);
  btnFast.addEventListener('click', onToggleFastMode);
  btnSound?.addEventListener('click', onToggleSound);
  btnGraphics?.addEventListener('click', onChangeGraphics);

  let pendingPromoResolve = null;
  let pendingNewGameResolve = null;
  let newGameAllowDismiss = true;
  let draftMode = 'computer';
  let draftLevel = 'medium';
  let draftSide = 'w';

  function syncNewGameDialog() {
    for (const btn of modeButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.mode === draftMode));
    }
    for (const btn of levelButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.level === draftLevel));
    }
    for (const btn of sideButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.side === draftSide));
    }
    computerOptions.hidden = draftMode !== 'computer';
  }

  function closeNewGame(choice) {
    if (!pendingNewGameResolve) return;
    const resolve = pendingNewGameResolve;
    pendingNewGameResolve = null;
    newGameAllowDismiss = true;
    newGameModal.hidden = true;
    newGameModal.classList.remove('is-start-screen');
    newGameTitle.textContent = 'New game';
    btnNewGameCancel.hidden = false;
    resolve(choice);
  }

  for (const btn of modeButtons) {
    btn.addEventListener('click', () => {
      draftMode = btn.dataset.mode;
      syncNewGameDialog();
    });
  }
  for (const btn of levelButtons) {
    btn.addEventListener('click', () => {
      draftLevel = btn.dataset.level;
      syncNewGameDialog();
    });
  }
  for (const btn of sideButtons) {
    btn.addEventListener('click', () => {
      draftSide = btn.dataset.side;
      syncNewGameDialog();
    });
  }
  btnNewGameStart.addEventListener('click', () => {
    closeNewGame({
      mode: draftMode,
      level: draftLevel,
      side: draftSide,
    });
  });
  btnNewGameCancel.addEventListener('click', () => {
    if (newGameAllowDismiss) {
      closeNewGame(null);
    }
  });
  newGameModal.addEventListener('click', (event) => {
    if (newGameAllowDismiss && event.target === newGameModal) {
      closeNewGame(null);
    }
  });

  function chooseNewGame({
    mode = 'computer',
    level = 'medium',
    side = 'w',
    isStartScreen = false,
  } = {}) {
    if (pendingNewGameResolve) {
      closeNewGame(null);
    }
    draftMode = mode === 'two-player' ? 'two-player' : 'computer';
    draftLevel = LEVEL_LABELS[level] ? level : 'medium';
    draftSide = side === 'b' || side === 'random' ? side : 'w';
    newGameAllowDismiss = !isStartScreen;
    newGameTitle.textContent = isStartScreen ? 'Battle Chess 3D' : 'New game';
    btnNewGameCancel.hidden = isStartScreen;
    newGameModal.classList.toggle('is-start-screen', isStartScreen);
    syncNewGameDialog();
    newGameModal.hidden = false;
    btnNewGameStart.focus();
    return new Promise((resolve) => {
      pendingNewGameResolve = resolve;
    });
  }

  function closePromotion(choice) {
    if (!pendingPromoResolve) return;
    const resolve = pendingPromoResolve;
    pendingPromoResolve = null;
    promoModal.hidden = true;
    resolve(choice);
  }

  for (const btn of promoButtons) {
    btn.addEventListener('click', () => {
      closePromotion(btn.dataset.piece);
    });
  }
  promoCancel.addEventListener('click', () => closePromotion(null));
  promoModal.addEventListener('click', (event) => {
    if (event.target === promoModal) {
      closePromotion(null);
    }
  });
  function trapFocus(container, event) {
    const focusable = [
      ...container.querySelectorAll('button:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    ].filter((el) => !el.closest('[hidden]'));
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !container.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !container.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (pendingNewGameResolve) {
        if (newGameAllowDismiss) {
          closeNewGame(null);
        } else {
          event.preventDefault();
        }
      } else if (pendingPromoResolve) {
        closePromotion(null);
      }
    } else if (event.key === 'Tab' && pendingNewGameResolve) {
      trapFocus(newGameModal, event);
    }
  });

  function choosePromotion(color) {
    if (pendingPromoResolve) {
      closePromotion(null);
    }
    const glyphs = color === 'w' ? WHITE_GLYPHS : BLACK_GLYPHS;
    for (const el of promoGlyphs) {
      el.textContent = glyphs[el.dataset.glyph] ?? '';
    }
    promoModal.hidden = false;
    promoButtons[0]?.focus();
    return new Promise((resolve) => {
      pendingPromoResolve = resolve;
    });
  }

  function cancelPromotion() {
    closePromotion(null);
  }

  /** progress: 0..1, or null to leave the bar as it is. */
  function setLoading(visible, progress = null) {
    loadingBanner.hidden = !visible;
    if (progress !== null) {
      loadingFill.style.transform = `scaleX(${progress})`;
      loadingText.textContent = `Loading the armies… ${Math.round(progress * 100)}%`;
    }
  }

  /** Something could not be loaded; the game goes on, and a button loads the page again. */
  function showLoadError(text) {
    failed(loadingBanner, text);
  }

  function updateStatus(status, options = {}) {
    const info = formatStatus(status, options);
    const isWhite = status.turn === 'w';
    const isThinking = info.tone === 'thinking';

    if (modeSubtitle) {
      if (options.mode === 'computer') {
        const levelLabel = LEVEL_LABELS[options.level] ?? 'Medium';
        modeSubtitle.textContent = `Vs computer · ${levelLabel}`;
      } else {
        modeSubtitle.textContent = 'Local two-player';
      }
    }

    turnDot.classList.toggle('is-white', isWhite);
    turnDot.classList.toggle('is-black', !isWhite);
    turnDot.classList.toggle('is-thinking', isThinking);
    mobileTurnDot.classList.toggle('is-white', isWhite);
    mobileTurnDot.classList.toggle('is-black', !isWhite);
    mobileTurnDot.classList.toggle('is-thinking', isThinking);

    turnText.textContent = info.turn;
    mobileTurnText.textContent = info.turn;
    statusText.textContent = info.message;

    statusCard.classList.toggle('is-check', info.tone === 'check');
    statusCard.classList.toggle('is-gameover', info.tone === 'gameover');
    statusCard.classList.toggle('is-thinking', isThinking);
    statusCard.classList.toggle('is-error', info.tone === 'error');

    mobileStatusBadge.textContent = info.badge;
    mobileStatusBadge.hidden = !info.badge;
    mobileStatusBadge.classList.toggle('is-check', info.tone === 'check');
    mobileStatusBadge.classList.toggle('is-gameover', info.tone === 'gameover');
    mobileStatusBadge.classList.toggle('is-thinking', isThinking);
    mobileStatusBadge.classList.toggle('is-error', info.tone === 'error');
  }

  function updateMoveList(moves) {
    moveCount.textContent = String(moves.length);
    moveList.innerHTML = '';

    if (moves.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'moves-empty';
      empty.textContent = 'No moves yet';
      moveList.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    for (let i = 0; i < moves.length; i += 2) {
      const row = document.createElement('div');
      row.className = 'move-row';

      const num = document.createElement('span');
      num.className = 'move-num';
      num.textContent = `${i / 2 + 1}.`;
      row.appendChild(num);

      const whiteCell = document.createElement('span');
      whiteCell.className = 'move-san';
      whiteCell.textContent = moves[i].san;
      if (i === moves.length - 1) whiteCell.classList.add('is-latest');
      row.appendChild(whiteCell);

      const blackCell = document.createElement('span');
      blackCell.className = 'move-san';
      if (moves[i + 1]) {
        blackCell.textContent = moves[i + 1].san;
        if (i + 1 === moves.length - 1) blackCell.classList.add('is-latest');
      }
      row.appendChild(blackCell);

      fragment.appendChild(row);
    }

    moveList.appendChild(fragment);
    moveList.scrollTop = moveList.scrollHeight;
  }

  function updateControls({
    animating,
    fightActive,
    canUndo,
    fastMode,
    soundMuted = false,
    graphics = 'auto',
    loading,
    aiError = null,
  }) {
    btnNewGame.disabled = animating || loading;
    btnUndo.disabled = animating || loading || !canUndo;
    btnFlip.disabled = fightActive;
    btnSkip.disabled = !fightActive;
    btnRetry.hidden = !aiError;
    btnRetry.disabled = animating || loading;
    btnFast.setAttribute('aria-pressed', String(Boolean(fastMode)));
    btnSound?.setAttribute('aria-pressed', String(!soundMuted));
    if (btnGraphics) btnGraphics.textContent = `Graphics: ${GRAPHICS_LABELS[graphics]}`;
  }

  return {
    setLoading,
    showLoadError,
    updateStatus,
    updateMoveList,
    updateControls,
    chooseNewGame,
    choosePromotion,
    cancelPromotion,
  };
}
