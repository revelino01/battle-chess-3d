import { Chess } from 'chess.js';

function getCastleDetails(move) {
  const rank = move.color === 'w' ? '1' : '8';
  if (move.isKingsideCastle()) {
    return {
      side: 'k',
      rookFrom: `h${rank}`,
      rookTo: `f${rank}`,
    };
  }
  if (move.isQueensideCastle()) {
    return {
      side: 'q',
      rookFrom: `a${rank}`,
      rookTo: `d${rank}`,
    };
  }
  return null;
}

function normalizeMove(move) {
  const isEnPassant = move.isEnPassant();
  const captured = move.captured ?? null;
  const capturedSquare = captured
    ? isEnPassant
      ? `${move.to[0]}${move.from[1]}`
      : move.to
    : null;

  return {
    from: move.from,
    to: move.to,
    piece: move.piece,
    color: move.color,
    captured,
    capturedSquare,
    isEnPassant,
    castle: getCastleDetails(move),
    promotion: move.promotion ?? null,
    san: move.san,
  };
}

export function createGame(initialFen) {
  const startFen = initialFen ?? null;
  const chess = startFen ? new Chess(startFen) : new Chess();

  function turn() {
    return chess.turn();
  }

  function legalMoves(square) {
    const opts = square ? { square, verbose: true } : { verbose: true };
    return chess.moves(opts).map(normalizeMove);
  }

  function move(input) {
    try {
      const result = chess.move(input);
      return result ? normalizeMove(result) : null;
    } catch {
      return null;
    }
  }

  function undo() {
    const result = chess.undo();
    return result ? normalizeMove(result) : null;
  }

  function reset() {
    chess.reset();
  }

  function status() {
    const currentTurn = chess.turn();
    const isCheck = chess.isCheck();
    const isCheckmate = chess.isCheckmate();
    const isStalemate = chess.isStalemate();
    const isInsufficientMaterial = chess.isInsufficientMaterial();
    const isThreefoldRepetition = chess.isThreefoldRepetition();
    const isDrawByFiftyMoves = chess.isDrawByFiftyMoves();
    const isDraw = chess.isDraw();
    const isGameOver = chess.isGameOver();

    let reason = null;
    let winner = null;

    if (isCheckmate) {
      reason = 'checkmate';
      winner = currentTurn === 'w' ? 'b' : 'w';
    } else if (isStalemate) {
      reason = 'stalemate';
    } else if (isInsufficientMaterial) {
      reason = 'insufficient-material';
    } else if (isThreefoldRepetition) {
      reason = 'threefold-repetition';
    } else if (isDrawByFiftyMoves) {
      reason = 'fifty-move-rule';
    }

    return {
      turn: currentTurn,
      isCheck,
      isCheckmate,
      isStalemate,
      isDraw,
      isDrawByFiftyMoves,
      isInsufficientMaterial,
      isThreefoldRepetition,
      isGameOver,
      winner,
      reason,
    };
  }

  function history() {
    return chess.history({ verbose: true }).map(normalizeMove);
  }

  function lastMove() {
    const moves = chess.history({ verbose: true });
    return moves.length > 0 ? normalizeMove(moves[moves.length - 1]) : null;
  }

  function board() {
    return chess.board();
  }

  function get(square) {
    return chess.get(square) ?? null;
  }

  function findKing(color) {
    const squares = chess.findPiece({ type: 'k', color });
    return squares[0] ?? null;
  }

  function fen() {
    return chess.fen();
  }

  function getInitialFen() {
    return startFen;
  }

  return {
    turn,
    legalMoves,
    move,
    undo,
    reset,
    status,
    history,
    lastMove,
    board,
    get,
    findKing,
    fen,
    initialFen: getInitialFen,
  };
}
