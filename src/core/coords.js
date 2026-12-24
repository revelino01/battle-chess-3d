export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
export const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'];
export const BOARD_SIZE = 8;
export const SQUARE_SIZE = 1;
export const HALF_BOARD = (BOARD_SIZE * SQUARE_SIZE) / 2;

const SQUARE_RE = /^[a-h][1-8]$/;

export function squareToIndices(square) {
  if (typeof square !== 'string' || !SQUARE_RE.test(square)) {
    throw new RangeError(`Invalid square: ${String(square)}`);
  }
  return {
    file: square.charCodeAt(0) - 97,
    rank: square.charCodeAt(1) - 49,
  };
}

export function indicesToSquare(file, rank) {
  if (
    !Number.isInteger(file) ||
    !Number.isInteger(rank) ||
    file < 0 ||
    file >= BOARD_SIZE ||
    rank < 0 ||
    rank >= BOARD_SIZE
  ) {
    return null;
  }
  return `${FILES[file]}${RANKS[rank]}`;
}

/**
 * Convert algebraic square (e.g. "a1") to world coordinates on y = 0.
 * File a..h maps to x = -3.5..3.5; rank 1..8 maps to z = 3.5..-3.5.
 */
export function squareToWorld(square) {
  const { file, rank } = squareToIndices(square);
  return {
    x: (file - 3.5) * SQUARE_SIZE,
    y: 0,
    z: (3.5 - rank) * SQUARE_SIZE,
  };
}

/**
 * Convert world (x, z) coordinates to algebraic square, or null if off-board.
 */
export function worldToSquare(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    return null;
  }
  if (x < -HALF_BOARD || x > HALF_BOARD || z < -HALF_BOARD || z > HALF_BOARD) {
    return null;
  }
  const file = Math.min(BOARD_SIZE - 1, Math.floor((x + HALF_BOARD) / SQUARE_SIZE));
  const rank = Math.min(BOARD_SIZE - 1, Math.floor((HALF_BOARD - z) / SQUARE_SIZE));
  return indicesToSquare(file, rank);
}

/**
 * Standard chessboard colouring: a1 is dark, h1 and a8 are light.
 */
export function isLightSquare(square) {
  const { file, rank } = squareToIndices(square);
  return (file + rank) % 2 === 1;
}
