import { describe, expect, it } from 'vitest';
import { createGame } from '../../src/core/game.js';

describe('game', () => {
  it('handles a pawn two-step move and reports normalized move fields', () => {
    const game = createGame();
    expect(game.turn()).toBe('w');

    const moves = game.legalMoves('e2');
    expect(moves.map((m) => m.to).sort()).toEqual(['e3', 'e4']);

    const result = game.move({ from: 'e2', to: 'e4' });
    expect(result).toMatchObject({
      from: 'e2',
      to: 'e4',
      piece: 'p',
      color: 'w',
      captured: null,
      capturedSquare: null,
      isEnPassant: false,
      castle: null,
      promotion: null,
      san: 'e4',
    });
    expect(game.turn()).toBe('b');
    expect(game.get('e4')).toEqual({ type: 'p', color: 'w' });
    expect(game.get('e2')).toBeNull();
  });

  it('rejects illegal moves cleanly by returning null', () => {
    const game = createGame();
    expect(game.move({ from: 'e2', to: 'e5' })).toBeNull();
    expect(game.turn()).toBe('w');
  });

  it('reports rook from/to squares for kingside and queenside castling', () => {
    const game = createGame('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');

    const wk = game.move({ from: 'e1', to: 'g1' });
    expect(wk).toMatchObject({
      from: 'e1',
      to: 'g1',
      piece: 'k',
      color: 'w',
      captured: null,
      capturedSquare: null,
      castle: { side: 'k', rookFrom: 'h1', rookTo: 'f1' },
    });

    const bq = game.move({ from: 'e8', to: 'c8' });
    expect(bq).toMatchObject({
      from: 'e8',
      to: 'c8',
      piece: 'k',
      color: 'b',
      captured: null,
      capturedSquare: null,
      castle: { side: 'q', rookFrom: 'a8', rookTo: 'd8' },
    });
  });

  it('reports white queenside and black kingside castling rook squares', () => {
    const game = createGame('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');

    const wq = game.move({ from: 'e1', to: 'c1' });
    expect(wq.castle).toEqual({ side: 'q', rookFrom: 'a1', rookTo: 'd1' });

    const bk = game.move({ from: 'e8', to: 'g8' });
    expect(bk.castle).toEqual({ side: 'k', rookFrom: 'h8', rookTo: 'f8' });
  });

  it('reports the actual captured square for en passant (differs from to)', () => {
    const game = createGame();
    game.move({ from: 'e2', to: 'e4' });
    game.move({ from: 'a7', to: 'a6' });
    game.move({ from: 'e4', to: 'e5' });
    game.move({ from: 'd7', to: 'd5' });

    const epLegal = game.legalMoves('e5').find((m) => m.to === 'd6');
    expect(epLegal).toMatchObject({
      from: 'e5',
      to: 'd6',
      captured: 'p',
      capturedSquare: 'd5',
      isEnPassant: true,
    });

    const epResult = game.move({ from: 'e5', to: 'd6' });
    expect(epResult).toMatchObject({
      from: 'e5',
      to: 'd6',
      piece: 'p',
      color: 'w',
      captured: 'p',
      capturedSquare: 'd5',
      isEnPassant: true,
      castle: null,
      promotion: null,
    });
    expect(epResult.capturedSquare).not.toBe(epResult.to);
    expect(game.get('d5')).toBeNull();
    expect(game.get('d6')).toEqual({ type: 'p', color: 'w' });
  });

  it('handles black en passant captured square accurately', () => {
    const game = createGame('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1');
    game.move({ from: 'e2', to: 'e4' });

    const result = game.move({ from: 'd4', to: 'e3' });
    expect(result).toMatchObject({
      from: 'd4',
      to: 'e3',
      color: 'b',
      captured: 'p',
      capturedSquare: 'e4',
      isEnPassant: true,
    });
    expect(game.get('e4')).toBeNull();
    expect(game.get('e3')).toEqual({ type: 'p', color: 'b' });
  });

  it('handles pawn promotion (both quiet and capturing)', () => {
    const quiet = createGame('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const legal = quiet.legalMoves('a7');
    expect(legal.map((m) => m.promotion).sort()).toEqual(['b', 'n', 'q', 'r']);

    const promoted = quiet.move({ from: 'a7', to: 'a8', promotion: 'q' });
    expect(promoted).toMatchObject({
      from: 'a7',
      to: 'a8',
      piece: 'p',
      color: 'w',
      captured: null,
      capturedSquare: null,
      promotion: 'q',
    });
    expect(quiet.get('a8')).toEqual({ type: 'q', color: 'w' });

    const capturePromo = createGame('1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const capResult = capturePromo.move({ from: 'a7', to: 'b8', promotion: 'n' });
    expect(capResult).toMatchObject({
      from: 'a7',
      to: 'b8',
      piece: 'p',
      color: 'w',
      captured: 'n',
      capturedSquare: 'b8',
      promotion: 'n',
    });
    expect(capturePromo.get('b8')).toEqual({ type: 'n', color: 'w' });
  });

  it('detects check and checkmate', () => {
    const game = createGame();
    game.move({ from: 'f2', to: 'f3' });
    game.move({ from: 'e7', to: 'e5' });
    game.move({ from: 'g2', to: 'g4' });
    game.move({ from: 'd8', to: 'h4' });

    expect(game.status()).toMatchObject({
      turn: 'w',
      isCheck: true,
      isCheckmate: true,
      isStalemate: false,
      isDraw: false,
      isGameOver: true,
      winner: 'b',
      reason: 'checkmate',
    });
  });

  it('detects stalemate', () => {
    const game = createGame('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(game.status()).toMatchObject({
      turn: 'b',
      isCheck: false,
      isCheckmate: false,
      isStalemate: true,
      isDraw: true,
      isGameOver: true,
      winner: null,
      reason: 'stalemate',
    });
  });

  it('detects insufficient material, threefold repetition, and fifty-move draws', () => {
    const insuff = createGame('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(insuff.status()).toMatchObject({
      isDraw: true,
      isInsufficientMaterial: true,
      reason: 'insufficient-material',
      isGameOver: true,
    });

    const rep = createGame();
    for (let i = 0; i < 2; i += 1) {
      rep.move({ from: 'g1', to: 'f3' });
      rep.move({ from: 'g8', to: 'f6' });
      rep.move({ from: 'f3', to: 'g1' });
      rep.move({ from: 'f6', to: 'g8' });
    }
    expect(rep.status()).toMatchObject({
      isDraw: true,
      isThreefoldRepetition: true,
      reason: 'threefold-repetition',
      isGameOver: true,
    });

    const fifty = createGame('4k3/8/8/8/8/8/R7/4K2r w - - 100 60');
    expect(fifty.status()).toMatchObject({
      isDraw: true,
      isDrawByFiftyMoves: true,
      reason: 'fifty-move-rule',
      isGameOver: true,
    });
  });

  it('undoes normal moves, en passant, castling, and promotion, and resets cleanly', () => {
    const game = createGame();
    expect(game.undo()).toBeNull();

    // En passant undo restores captured pawn to its actual square
    game.move({ from: 'e2', to: 'e4' });
    game.move({ from: 'a7', to: 'a6' });
    game.move({ from: 'e4', to: 'e5' });
    game.move({ from: 'd7', to: 'd5' });
    game.move({ from: 'e5', to: 'd6' });

    const undoneEp = game.undo();
    expect(undoneEp).toMatchObject({
      from: 'e5',
      to: 'd6',
      capturedSquare: 'd5',
      isEnPassant: true,
    });
    expect(game.get('e5')).toEqual({ type: 'p', color: 'w' });
    expect(game.get('d5')).toEqual({ type: 'p', color: 'b' });
    expect(game.get('d6')).toBeNull();

    // Reset restores initial state
    game.reset();
    expect(game.turn()).toBe('w');
    expect(game.history()).toEqual([]);
    expect(game.get('e2')).toEqual({ type: 'p', color: 'w' });

    // Castling undo
    const castleGame = createGame('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
    castleGame.move({ from: 'e1', to: 'g1' });
    const undoneCastle = castleGame.undo();
    expect(undoneCastle.castle).toEqual({ side: 'k', rookFrom: 'h1', rookTo: 'f1' });
    expect(castleGame.get('e1')).toEqual({ type: 'k', color: 'w' });
    expect(castleGame.get('h1')).toEqual({ type: 'r', color: 'w' });
    expect(castleGame.get('f1')).toBeNull();
    expect(castleGame.get('g1')).toBeNull();

    // Promotion undo
    const promoGame = createGame('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    promoGame.move({ from: 'a7', to: 'a8', promotion: 'r' });
    const undonePromo = promoGame.undo();
    expect(undonePromo.promotion).toBe('r');
    expect(promoGame.get('a7')).toEqual({ type: 'p', color: 'w' });
    expect(promoGame.get('a8')).toBeNull();
  });
});
