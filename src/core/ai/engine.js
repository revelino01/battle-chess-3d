import { Chess } from 'chess.js';

export const MATE_SCORE = 100000;
const INF = 1000000;
const MAX_Q_DEPTH = 6;
const MAX_PLY = 64;
const PHASE_MAX = 24;

export const LEVELS = {
  easy: {
    label: 'Easy',
    maxDepth: 2,
    timeLimitMs: 350,
    blunderChance: 0.35,
    maxDropCp: 180,
  },
  medium: {
    label: 'Medium',
    maxDepth: 3,
    timeLimitMs: 900,
    blunderChance: 0,
    maxDropCp: 0,
  },
  hard: {
    label: 'Hard',
    maxDepth: 6,
    timeLimitMs: 2000,
    blunderChance: 0,
    maxDropCp: 0,
  },
};

const PIECE_VALUE = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

const PHASE_WEIGHT = {
  p: 0,
  n: 1,
  b: 1,
  r: 2,
  q: 4,
  k: 0,
};

// Piece-square tables from White's perspective.
// Row 0 = rank 8, row 7 = rank 1; col 0 = file a, col 7 = file h.
// Matches chess.js board() layout directly.
const PST = {
  p: [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [50, 50, 50, 50, 50, 50, 50, 50],
    [10, 10, 20, 30, 30, 20, 10, 10],
    [5, 5, 10, 27, 27, 10, 5, 5],
    [0, 0, 0, 24, 24, 0, 0, 0],
    [5, -5, -10, 0, 0, -10, -5, 5],
    [5, 10, 10, -20, -20, 10, 10, 5],
    [0, 0, 0, 0, 0, 0, 0, 0],
  ],
  n: [
    [-50, -40, -30, -30, -30, -30, -40, -50],
    [-40, -20, 0, 0, 0, 0, -20, -40],
    [-30, 0, 10, 15, 15, 10, 0, -30],
    [-30, 5, 15, 20, 20, 15, 5, -30],
    [-30, 0, 15, 20, 20, 15, 0, -30],
    [-30, 5, 10, 15, 15, 10, 5, -30],
    [-40, -20, 0, 5, 5, 0, -20, -40],
    [-50, -40, -30, -30, -30, -30, -40, -50],
  ],
  b: [
    [-20, -10, -10, -10, -10, -10, -10, -20],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 5, 10, 10, 5, 0, -10],
    [-10, 5, 5, 10, 10, 5, 5, -10],
    [-10, 0, 10, 10, 10, 10, 0, -10],
    [-10, 10, 10, 10, 10, 10, 10, -10],
    [-10, 5, 0, 0, 0, 0, 5, -10],
    [-20, -10, -10, -10, -10, -10, -10, -20],
  ],
  r: [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [5, 10, 10, 10, 10, 10, 10, 5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [0, 0, 0, 5, 5, 0, 0, 0],
  ],
  q: [
    [-20, -10, -10, -5, -5, -10, -10, -20],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 5, 5, 5, 5, 0, -10],
    [-5, 0, 5, 5, 5, 5, 0, -5],
    [0, 0, 5, 5, 5, 5, 0, -5],
    [-10, 5, 5, 5, 5, 5, 0, -10],
    [-10, 0, 5, 0, 0, 0, 0, -10],
    [-20, -10, -10, -5, -5, -10, -10, -20],
  ],
};

const KING_MG = [
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-20, -30, -30, -40, -40, -30, -30, -20],
  [-10, -20, -20, -20, -20, -20, -20, -10],
  [20, 20, 0, 0, 0, 0, 20, 20],
  [20, 30, 10, 0, 0, 10, 30, 20],
];

const KING_EG = [
  [-50, -40, -30, -20, -20, -30, -40, -50],
  [-30, -20, -10, 0, 0, -10, -20, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -30, 0, 0, 0, 0, -30, -30],
  [-50, -30, -30, -30, -30, -30, -30, -50],
];

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function squareToBoardCoords(square) {
  const col = square.charCodeAt(0) - 97;
  const rank = square.charCodeAt(1) - 49;
  return { row: 7 - rank, col };
}

function moveKey(move) {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

function toOutputMove(move) {
  return {
    from: move.from,
    to: move.to,
    promotion: move.promotion ?? null,
    san: move.san,
  };
}

function replayMoves(initialFen, moves) {
  const chess = initialFen ? new Chess(initialFen) : new Chess();
  if (Array.isArray(moves)) {
    for (const m of moves) {
      if (typeof m === 'string') {
        chess.move(m);
      } else if (m && typeof m === 'object') {
        const input = { from: m.from, to: m.to };
        if (m.promotion) input.promotion = m.promotion;
        chess.move(input);
      }
    }
  }
  return chess;
}

/**
 * Create an isolated Chess instance preserving full move history when available,
 * so threefold repetition and the fifty-move clock work accurately inside search.
 */
export function loadPosition(source) {
  if (typeof source === 'string') {
    return new Chess(source);
  }
  if (source && typeof source.moves === 'function' && typeof source.history === 'function') {
    const verboseHistory = source.history({ verbose: true });
    if (verboseHistory.length === 0) {
      return new Chess(source.fen());
    }
    const startFen = verboseHistory[0].before;
    return replayMoves(startFen, verboseHistory);
  }
  if (source && typeof source === 'object') {
    return replayMoves(source.initialFen ?? null, source.moves);
  }
  return new Chess();
}

/**
 * Static evaluation in centipawns from the side-to-move's perspective.
 * Combines material, piece-square tables (tapered king phase), bishop pair,
 * and a light endgame mop-up term when one side is far ahead.
 */
export function evaluatePosition(chess) {
  const board = chess.board();
  let materialWhite = 0;
  let materialBlack = 0;
  let pstWhite = 0;
  let pstBlack = 0;
  let phase = 0;
  let whiteBishops = 0;
  let blackBishops = 0;
  let whiteKing = null;
  let blackKing = null;

  for (let row = 0; row < 8; row += 1) {
    const rank = board[row];
    for (let col = 0; col < 8; col += 1) {
      const cell = rank[col];
      if (!cell) continue;
      const { type, color } = cell;
      phase += PHASE_WEIGHT[type];

      if (type === 'k') {
        if (color === 'w') {
          whiteKing = { row, col };
        } else {
          blackKing = { row, col };
        }
        continue;
      }

      const val = PIECE_VALUE[type];
      if (color === 'w') {
        materialWhite += val;
        pstWhite += PST[type][row][col];
        if (type === 'b') whiteBishops += 1;
      } else {
        materialBlack += val;
        pstBlack += PST[type][7 - row][col];
        if (type === 'b') blackBishops += 1;
      }
    }
  }

  const clampedPhase = Math.min(phase, PHASE_MAX);
  const egPhase = PHASE_MAX - clampedPhase;

  if (whiteKing) {
    const mg = KING_MG[whiteKing.row][whiteKing.col];
    const eg = KING_EG[whiteKing.row][whiteKing.col];
    pstWhite += (mg * clampedPhase + eg * egPhase) / PHASE_MAX;
  }
  if (blackKing) {
    const br = 7 - blackKing.row;
    const mg = KING_MG[br][blackKing.col];
    const eg = KING_EG[br][blackKing.col];
    pstBlack += (mg * clampedPhase + eg * egPhase) / PHASE_MAX;
  }

  let score = materialWhite - materialBlack + (pstWhite - pstBlack);
  if (whiteBishops >= 2) score += 30;
  if (blackBishops >= 2) score -= 30;

  // Light mop-up bonus in decisive endgames so winning side pushes enemy king
  // to the edge and brings its own king closer to force mate cleanly.
  if (clampedPhase <= 10 && whiteKing && blackKing) {
    const matDiff = materialWhite - materialBlack;
    if (Math.abs(matDiff) >= 450) {
      const winnerKing = matDiff > 0 ? whiteKing : blackKing;
      const loserKing = matDiff > 0 ? blackKing : whiteKing;
      const loserCenterDist =
        Math.abs(loserKing.row - 3.5) + Math.abs(loserKing.col - 3.5);
      const kingDist =
        Math.abs(winnerKing.row - loserKing.row) +
        Math.abs(winnerKing.col - loserKing.col);
      const mopUp = loserCenterDist * 10 + (14 - kingDist) * 4;
      score += matDiff > 0 ? mopUp : -mopUp;
    }
  }

  const rounded = Math.round(score);
  return chess.turn() === 'w' ? rounded : -rounded;
}

function getMoveOrderScore(move, pvMoveKey, killers) {
  const key = moveKey(move);
  if (pvMoveKey && key === pvMoveKey) return 1000000;
  if (move.san.endsWith('#')) return 900000;

  if (move.captured) {
    const victimVal = PIECE_VALUE[move.captured] ?? 0;
    const attackerVal = PIECE_VALUE[move.piece] ?? 0;
    const promoBonus = move.promotion ? 90000 + (PIECE_VALUE[move.promotion] ?? 0) : 0;
    return 100000 + promoBonus + victimVal * 10 - attackerVal;
  }

  if (move.promotion) {
    return 80000 + (PIECE_VALUE[move.promotion] ?? 0);
  }

  if (killers) {
    if (killers[0] === key) return 50000;
    if (killers[1] === key) return 40000;
  }

  let score = 0;
  if (move.san.endsWith('+')) score += 30000;
  if (move.flags.includes('k') || move.flags.includes('q')) score += 2000;

  const table = PST[move.piece];
  if (table) {
    const fromCoords = squareToBoardCoords(move.from);
    const toCoords = squareToBoardCoords(move.to);
    const fromRow = move.color === 'w' ? fromCoords.row : 7 - fromCoords.row;
    const toRow = move.color === 'w' ? toCoords.row : 7 - toCoords.row;
    score += table[toRow][toCoords.col] - table[fromRow][fromCoords.col];
  }

  return score;
}

function orderMoves(moves, pvMoveKey, killers) {
  if (moves.length <= 1) return moves;
  const scored = moves.map((move) => ({
    move,
    order: getMoveOrderScore(move, pvMoveKey, killers),
  }));
  scored.sort((a, b) => b.order - a.order);
  return scored.map((entry) => entry.move);
}

function recordKiller(killerTable, ply, key) {
  if (ply >= MAX_PLY) return;
  let slot = killerTable[ply];
  if (!slot) {
    slot = [null, null];
    killerTable[ply] = slot;
  }
  if (slot[0] !== key) {
    slot[1] = slot[0];
    slot[0] = key;
  }
}

/**
 * Find the best move using iterative deepening negamax with alpha-beta pruning,
 * capture-first move ordering, quiescence search on captures (including
 * capture-promotions), material + piece-square evaluation, and a hard time limit.
 */
export function findBestMove(source, options = {}) {
  const levelName = options.level && LEVELS[options.level] ? options.level : 'medium';
  const preset = LEVELS[levelName];
  const maxDepth = Math.max(1, options.maxDepth ?? preset.maxDepth);
  const timeLimitMs = Math.max(0, options.timeLimitMs ?? preset.timeLimitMs);
  const blunderChance = options.blunderChance ?? preset.blunderChance;
  const maxDropCp = options.maxDropCp ?? preset.maxDropCp;
  const rng = options.rng ?? Math.random;
  const shouldStop = options.shouldStop ?? null;

  const startTime = nowMs();
  const deadline = startTime + timeLimitMs;

  const chess = loadPosition(source);
  const rootMoves = chess.moves({ verbose: true });

  if (rootMoves.length === 0) {
    return {
      move: null,
      score: chess.isCheck() ? -MATE_SCORE : 0,
      depth: 0,
      nodes: 0,
      elapsedMs: nowMs() - startTime,
      timedOut: false,
    };
  }

  if (rootMoves.length === 1) {
    return {
      move: toOutputMove(rootMoves[0]),
      score: 0,
      depth: 0,
      nodes: 1,
      elapsedMs: nowMs() - startTime,
      timedOut: false,
    };
  }

  let nodes = 0;
  let aborted = false;
  const killerTable = [];

  function checkTime(force = false) {
    if (aborted) return true;
    if (force || (nodes & 15) === 0) {
      if (nowMs() >= deadline || (shouldStop && shouldStop())) {
        aborted = true;
        return true;
      }
    }
    return false;
  }

  function quiescence(alpha, beta, ply, qDepth) {
    if (checkTime()) return 0;
    nodes += 1;

    if (
      chess.isThreefoldRepetition() ||
      chess.isDrawByFiftyMoves() ||
      chess.isInsufficientMaterial()
    ) {
      return 0;
    }

    const inCheck = chess.isCheck();
    let preGeneratedMoves = null;

    if (inCheck) {
      const evasions = chess.moves({ verbose: true });
      if (evasions.length === 0) {
        return -MATE_SCORE + ply;
      }
      if (qDepth >= MAX_Q_DEPTH + 2) {
        return evaluatePosition(chess);
      }
      const orderedEvasions = orderMoves(evasions, null, null);
      for (let i = 0; i < orderedEvasions.length; i += 1) {
        chess.move(orderedEvasions[i]);
        const score = -quiescence(-beta, -alpha, ply + 1, qDepth + 1);
        chess.undo();
        if (aborted) return 0;
        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      }
      return alpha;
    }

    // At ply 1 (shallow searches like depth 1), detect stalemate immediately
    // so a 1-ply search never prefers a stalemate over a winning move.
    if (ply === 1) {
      preGeneratedMoves = chess.moves({ verbose: true });
      if (preGeneratedMoves.length === 0) {
        return 0;
      }
    }

    const standPat = evaluatePosition(chess);
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
    if (qDepth >= MAX_Q_DEPTH) return standPat;

    const allMoves = preGeneratedMoves ?? chess.moves({ verbose: true });
    // Search only captures (which already includes capture-promotions) in
    // quiescence. Quiet promotions grant a free extra tempo at the horizon,
    // allowing a delayed promotion after a positional king move to outscore
    // promoting immediately at even depths.
    const tacticalMoves = allMoves.filter((m) => m.captured);
    const ordered = orderMoves(tacticalMoves, null, null);

    for (let i = 0; i < ordered.length; i += 1) {
      chess.move(ordered[i]);
      const score = -quiescence(-beta, -alpha, ply + 1, qDepth + 1);
      chess.undo();
      if (aborted) return 0;
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }

    return alpha;
  }

  function negamax(depth, alpha, beta, ply) {
    if (checkTime()) return 0;

    if (
      ply > 0 &&
      (chess.isThreefoldRepetition() ||
        chess.isDrawByFiftyMoves() ||
        chess.isInsufficientMaterial())
    ) {
      return 0;
    }

    if (depth <= 0) {
      return quiescence(alpha, beta, ply, 0);
    }

    nodes += 1;
    const moves = chess.moves({ verbose: true });
    if (moves.length === 0) {
      return chess.isCheck() ? -MATE_SCORE + ply : 0;
    }

    const ordered = orderMoves(moves, null, killerTable[ply]);
    let bestScore = -INF;

    for (let i = 0; i < ordered.length; i += 1) {
      const m = ordered[i];
      chess.move(m);
      const score = -negamax(depth - 1, -beta, -alpha, ply + 1);
      chess.undo();

      if (aborted) return 0;
      if (score > bestScore) {
        bestScore = score;
      }
      if (score > alpha) {
        alpha = score;
        if (alpha >= beta) {
          if (!m.captured && !m.promotion) {
            recordKiller(killerTable, ply, moveKey(m));
          }
          break;
        }
      }
    }

    return bestScore;
  }

  // Safe initial fallback before searching (always legal).
  const initialOrdered = orderMoves(rootMoves, null, null);
  let bestMove = initialOrdered[0];
  let bestScore = -INF;
  let completedDepth = 0;
  let pvKey = moveKey(bestMove);

  for (let depth = 1; depth <= maxDepth; depth += 1) {
    if (depth > 1 && checkTime(true)) break;

    const ordered = orderMoves(rootMoves, pvKey, killerTable[0]);
    let iterBestMove = ordered[0];
    let iterBestScore = -INF;
    let alpha = -INF;
    const beta = INF;
    let iterAborted = false;
    let searchedAtLeastOne = false;

    for (let i = 0; i < ordered.length; i += 1) {
      if (depth > 1 && checkTime(true)) {
        iterAborted = true;
        break;
      }
      if (depth === 1 && searchedAtLeastOne && checkTime(true)) {
        iterAborted = true;
        break;
      }

      const m = ordered[i];
      chess.move(m);
      const score = -negamax(depth - 1, -beta, -alpha, 1);
      chess.undo();

      if (aborted) {
        iterAborted = true;
        break;
      }

      searchedAtLeastOne = true;
      if (score > iterBestScore) {
        iterBestScore = score;
        iterBestMove = m;
      }
      if (score > alpha) {
        alpha = score;
      }
    }

    if (!iterAborted) {
      bestMove = iterBestMove;
      bestScore = iterBestScore;
      pvKey = moveKey(bestMove);
      completedDepth = depth;

      // Stop early once we have a forced checkmate at or faster than this depth.
      if (bestScore >= MATE_SCORE - depth) {
        break;
      }
    } else if (completedDepth === 0 && searchedAtLeastOne) {
      bestMove = iterBestMove;
      bestScore = iterBestScore;
      pvKey = moveKey(bestMove);
      break;
    } else {
      break;
    }
  }

  // Easy mode: occasionally pick a slightly weaker but still reasonable move.
  // Never gives up a forced mate, allows mate-in-1, or throws away a win to a draw.
  if (
    blunderChance > 0 &&
    maxDropCp > 0 &&
    completedDepth >= 1 &&
    !aborted &&
    bestScore < MATE_SCORE - 100 &&
    bestScore > -MATE_SCORE + 100 &&
    nowMs() < deadline - 40 &&
    rng() < blunderChance
  ) {
    const minScore = bestScore - maxDropCp;
    const altDepth = Math.max(0, completedDepth - 1);
    const bestKey = moveKey(bestMove);
    const alternatives = [];

    for (let i = 0; i < rootMoves.length; i += 1) {
      if (checkTime(true)) break;
      const m = rootMoves[i];
      if (moveKey(m) === bestKey) continue;

      chess.move(m);
      // Child beta = -(minScore - 1) so moves worse than minScore fail out cleanly.
      const score = -negamax(altDepth, -INF, -(minScore - 1), 1);
      chess.undo();

      if (aborted) break;
      if (score >= minScore) {
        // Never volunteer a draw (stalemate/repetition/etc.) when clearly winning.
        if (bestScore >= 150 && score === 0) continue;
        alternatives.push({ move: m, score });
      }
    }

    if (!aborted && alternatives.length > 0) {
      alternatives.sort((a, b) => b.score - a.score);
      // Prefer reasonably close alternatives rather than always picking the worst.
      const pickPool = alternatives.slice(0, Math.min(4, alternatives.length));
      const idx = Math.floor(rng() * pickPool.length);
      const chosen = pickPool[Math.min(idx, pickPool.length - 1)];
      bestMove = chosen.move;
      bestScore = chosen.score;
    }
  }

  return {
    move: toOutputMove(bestMove),
    score: bestScore === 0 ? 0 : bestScore,
    depth: completedDepth,
    nodes,
    elapsedMs: nowMs() - startTime,
    timedOut: aborted,
  };
}
