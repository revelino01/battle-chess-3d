const WHITE_GLYPHS = { q: '♕', r: '♖', b: '♗', n: '♘' };
const BLACK_GLYPHS = { q: '♛', r: '♜', b: '♝', n: '♞' };

function colorLabel(color) {
  return color === 'w' ? 'White' : 'Black';
}

function formatStatus(status) {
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
    message: 'Click a piece to see legal moves',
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
}) {
  const loadingBanner = document.getElementById('loading-banner');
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
  const btnFast = document.getElementById('btn-fast');

  const moveCount = document.getElementById('move-count');
  const moveList = document.getElementById('move-list');

  const promoModal = document.getElementById('promotion-modal');
  const promoCancel = document.getElementById('btn-promo-cancel');
  const promoButtons = [...promoModal.querySelectorAll('.promo-btn')];
  const promoGlyphs = [...promoModal.querySelectorAll('.promo-glyph')];

  btnNewGame.addEventListener('click', onNewGame);
  btnUndo.addEventListener('click', onUndo);
  btnFlip.addEventListener('click', onFlipBoard);
  btnSkip.addEventListener('click', onSkipFight);
  btnFast.addEventListener('click', onToggleFastMode);

  let pendingPromoResolve = null;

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
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && pendingPromoResolve) {
      closePromotion(null);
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

  function setLoading(visible) {
    loadingBanner.hidden = !visible;
  }

  function updateStatus(status) {
    const info = formatStatus(status);
    const isWhite = status.turn === 'w';

    turnDot.classList.toggle('is-white', isWhite);
    turnDot.classList.toggle('is-black', !isWhite);
    mobileTurnDot.classList.toggle('is-white', isWhite);
    mobileTurnDot.classList.toggle('is-black', !isWhite);

    turnText.textContent = info.turn;
    mobileTurnText.textContent = info.turn;
    statusText.textContent = info.message;

    statusCard.classList.toggle('is-check', info.tone === 'check');
    statusCard.classList.toggle('is-gameover', info.tone === 'gameover');

    mobileStatusBadge.textContent = info.badge;
    mobileStatusBadge.hidden = !info.badge;
    mobileStatusBadge.classList.toggle('is-check', info.tone === 'check');
    mobileStatusBadge.classList.toggle('is-gameover', info.tone === 'gameover');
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

  function updateControls({ animating, fightActive, canUndo, fastMode, loading }) {
    btnNewGame.disabled = animating || loading;
    btnUndo.disabled = animating || loading || !canUndo;
    btnFlip.disabled = fightActive;
    btnSkip.disabled = !fightActive;
    btnFast.setAttribute('aria-pressed', String(Boolean(fastMode)));
  }

  return {
    setLoading,
    updateStatus,
    updateMoveList,
    updateControls,
    choosePromotion,
    cancelPromotion,
  };
}
