export const LEVEL_LABELS = Object.freeze({
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
});

export function armyLabel(color) {
  return color === 'w' ? 'Ice (White)' : 'Volcano (Black)';
}

export function armyName(color) {
  return color === 'w' ? 'Ice' : 'Volcano';
}

export function levelLabel(level) {
  return LEVEL_LABELS[level] ?? 'Medium';
}

export function resolvePlayerColor(options = {}) {
  if (options.playerColor === 'w' || options.playerColor === 'b') {
    return options.playerColor;
  }
  if (options.computerColor === 'w') return 'b';
  if (options.computerColor === 'b') return 'w';
  return 'w';
}

export function formatStartToast(playerColor) {
  return `You play as ${armyName(playerColor)}`;
}

export function formatModeSubtitle(options = {}) {
  if (options.mode === 'computer') {
    return `Vs computer · ${levelLabel(options.level)}`;
  }
  return 'Local two-player';
}

export function formatLastMove(moves = []) {
  if (!Array.isArray(moves) || moves.length === 0) {
    return 'No moves yet';
  }
  const index = moves.length - 1;
  const moveNumber = Math.floor(index / 2) + 1;
  const last = moves[index];
  const san = last?.san ?? '';
  if (index % 2 === 0) {
    return `Last: ${moveNumber}. ${san}`;
  }
  return `Last: ${moveNumber}... ${san}`;
}

export function formatSideBadges(status, options = {}) {
  if (options.mode !== 'computer') {
    return null;
  }
  const playerColor = resolvePlayerColor(options);
  const computerColor = options.computerColor ?? (playerColor === 'w' ? 'b' : 'w');
  const isGameOver = Boolean(status?.isGameOver);
  const turn = status?.turn ?? 'w';

  return {
    you: {
      text: `You: ${armyLabel(playerColor)}`,
      color: playerColor,
      active: !isGameOver && turn === playerColor,
    },
    computer: {
      text: `Computer: ${armyLabel(computerColor)} - ${levelLabel(options.level)}`,
      color: computerColor,
      active: !isGameOver && turn === computerColor,
    },
  };
}

export function formatStatus(status, options = {}) {
  const {
    mode = 'two-player',
    aiThinking = false,
    aiError = null,
  } = options;
  const isVsComputer = mode === 'computer';
  const playerColor = isVsComputer ? resolvePlayerColor(options) : null;
  const computerColor = isVsComputer
    ? (options.computerColor ?? (playerColor === 'w' ? 'b' : 'w'))
    : null;

  if (status.isCheckmate) {
    if (isVsComputer) {
      const playerWon = status.winner === playerColor;
      return {
        turn: playerWon ? 'You win' : 'You lose',
        message: playerWon ? 'You win — checkmate' : 'You lose — checkmate',
        badge: playerWon ? 'You win · Checkmate' : 'You lose · Checkmate',
        tone: 'gameover',
      };
    }
    return {
      turn: 'Game over',
      message: `${armyLabel(status.winner)} wins — checkmate`,
      badge: `Checkmate · ${armyLabel(status.winner)}`,
      tone: 'gameover',
    };
  }
  if (status.isStalemate) {
    return {
      turn: 'Draw',
      message: 'Draw — stalemate',
      badge: 'Draw · Stalemate',
      tone: 'gameover',
    };
  }
  if (status.isInsufficientMaterial) {
    return {
      turn: 'Draw',
      message: 'Draw — insufficient material',
      badge: 'Draw · Material',
      tone: 'gameover',
    };
  }
  if (status.isThreefoldRepetition) {
    return {
      turn: 'Draw',
      message: 'Draw — threefold repetition',
      badge: 'Draw · Repetition',
      tone: 'gameover',
    };
  }
  if (status.isDrawByFiftyMoves) {
    return {
      turn: 'Draw',
      message: 'Draw — fifty-move rule',
      badge: 'Draw · 50 moves',
      tone: 'gameover',
    };
  }
  if (status.isDraw) {
    return {
      turn: 'Draw',
      message: 'Draw',
      badge: 'Draw',
      tone: 'gameover',
    };
  }

  if (isVsComputer) {
    const isComputerTurn = status.turn === computerColor;
    if (aiError && isComputerTurn) {
      return {
        turn: 'Computer move failed',
        message: `${aiError} Retry or start a new game.`,
        badge: 'AI failed',
        tone: 'error',
      };
    }
    if (aiThinking && isComputerTurn) {
      return {
        turn: 'Computer is thinking...',
        message: status.isCheck ? 'Computer is in check' : 'Computer is thinking...',
        badge: status.isCheck ? 'Computer is in check' : '',
        tone: status.isCheck ? 'check' : 'thinking',
      };
    }
    if (status.isCheck) {
      const checkText = isComputerTurn ? 'Computer is in check' : 'You are in check';
      return {
        turn: isComputerTurn ? 'Computer is thinking...' : 'Your turn',
        message: checkText,
        badge: checkText,
        tone: 'check',
      };
    }
    return {
      turn: isComputerTurn ? 'Computer turn' : 'Your turn',
      message: isComputerTurn ? 'Waiting for computer' : 'Select a piece to move',
      badge: '',
      tone: 'normal',
    };
  }

  const turnText = `${armyLabel(status.turn)} to move`;
  if (status.isCheck) {
    return {
      turn: turnText,
      message: `${armyLabel(status.turn)} is in check`,
      badge: 'Check',
      tone: 'check',
    };
  }
  return {
    turn: turnText,
    message: 'Select a piece to move',
    badge: '',
    tone: 'normal',
  };
}
