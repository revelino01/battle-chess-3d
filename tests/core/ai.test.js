import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { createAIClient } from '../../src/core/ai/client.js';
import { LEVELS, MATE_SCORE, findBestMove } from '../../src/core/ai/engine.js';
import { createGame } from '../../src/core/game.js';

function assertLegalMove(fenOrGame, move) {
  const chess =
    typeof fenOrGame === 'string'
      ? new Chess(fenOrGame)
      : (() => {
          const c = fenOrGame.initialFen ? new Chess(fenOrGame.initialFen) : new Chess();
          for (const m of fenOrGame.moves) c.move(m);
          return c;
        })();

  expect(move).not.toBeNull();
  const legal = chess.moves({ verbose: true });
  const match = legal.find(
    (m) =>
      m.from === move.from &&
      m.to === move.to &&
      (m.promotion ?? null) === (move.promotion ?? null),
  );
  expect(match).toBeDefined();
  return match;
}

describe('AI engine', () => {
  it('finds mate in 1 at every level', () => {
    const positions = [
      // White back-rank mate: Re8#
      '6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1',
      // Scholar's mate: Qxf7#
      'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
      // Black back-rank mate: Rd1#
      '6k1/5ppp/8/8/8/8/5PPP/3r2K1 b - - 0 1',
    ];

    for (const fen of positions) {
      for (const level of ['easy', 'medium', 'hard']) {
        const result = findBestMove(fen, {
          level,
          timeLimitMs: 500,
          rng: () => 0,
        });
        assertLegalMove(fen, result.move);
        const check = new Chess(fen);
        check.move({
          from: result.move.from,
          to: result.move.to,
          ...(result.move.promotion ? { promotion: result.move.promotion } : {}),
        });
        expect(check.isCheckmate()).toBe(true);
        expect(result.score).toBeGreaterThan(MATE_SCORE - 10);
      }
    }
  });

  it('prefers faster mate (mate in 1 over mate in 2)', () => {
    const fen = '6k1/5ppp/8/8/8/5Q2/8/4R1K1 w - - 0 1';
    const result = findBestMove(fen, { level: 'medium', timeLimitMs: 600 });
    const after = new Chess(fen);
    after.move(result.move.san);
    expect(after.isCheckmate()).toBe(true);
    expect(result.score).toBe(MATE_SCORE - 1);
  });

  it('takes a hanging queen', () => {
    const fen = '4k3/ppp2ppp/8/3q4/5N2/8/PPP2PPP/4R1K1 w - - 0 1';
    for (const level of ['easy', 'medium', 'hard']) {
      const result = findBestMove(fen, {
        level,
        timeLimitMs: 500,
        rng: () => 0,
      });
      assertLegalMove(fen, result.move);
      expect(result.move.to).toBe('d5');
      expect(result.move.from === 'f4' || result.move.from === 'e1').toBe(true);
    }
  });

  it('does not stalemate when winning', () => {
    // Winning K+Q vs K position where Kg6 is immediate stalemate.
    const stalemateTrap = '7k/5Q2/8/6K1/8/8/8/8 w - - 0 1';
    const verifyQueenTrap = new Chess(stalemateTrap);
    verifyQueenTrap.move({ from: 'g5', to: 'g6' });
    expect(verifyQueenTrap.isStalemate()).toBe(true);

    for (const level of ['easy', 'medium', 'hard']) {
      const result = findBestMove(stalemateTrap, {
        level,
        timeLimitMs: 500,
        rng: () => 0,
      });
      assertLegalMove(stalemateTrap, result.move);
      const after = new Chess(stalemateTrap);
      after.move(result.move.san);
      expect(after.isStalemate()).toBe(false);
    }

    // Winning K+R vs K position with NO mate in 1 where Kg6 stalemates immediately.
    const rookTrap = '7k/6R1/5K2/8/8/8/8/8 w - - 0 1';
    const verifyRookTrap = new Chess(rookTrap);
    verifyRookTrap.move({ from: 'f6', to: 'g6' });
    expect(verifyRookTrap.isStalemate()).toBe(true);

    // Ensure depth-1 searches also reject the stalemate trap across all levels.
    for (const level of ['easy', 'medium', 'hard']) {
      const result = findBestMove(rookTrap, {
        level,
        maxDepth: 1,
        timeLimitMs: 300,
        rng: () => 0,
      });
      assertLegalMove(rookTrap, result.move);
      const after = new Chess(rookTrap);
      after.move(result.move.san);
      expect(after.isStalemate()).toBe(false);
    }
  });

  it('always returns a legal move at every level including promotions', () => {
    const positions = [
      // Standard starting position
      new Chess().fen(),
      // Active middlegame
      'r2q1rk1/pp2bppp/2n1bn2/3pp3/4P3/1NN1B3/PPP2PPP/R2QKB1R w KQ - 2 9',
      // Quiet pawn promotion
      '4k3/P7/8/8/8/8/8/4K3 w - - 0 1',
      // Capture promotion
      '1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1',
      // Black pawn promotion
      '4k3/8/8/8/8/8/p7/4K3 b - - 0 1',
    ];

    for (const fen of positions) {
      for (const level of ['easy', 'medium', 'hard']) {
        const result = findBestMove(fen, {
          level,
          timeLimitMs: level === 'hard' ? 400 : 250,
          rng: () => 0.1,
        });
        assertLegalMove(fen, result.move);
      }
    }

    // Confirm promotion chooses a queen on clear quiet promotion.
    const promoFen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
    const promoResult = findBestMove(promoFen, { level: 'medium', timeLimitMs: 300 });
    expect(promoResult.move.from).toBe('a7');
    expect(promoResult.move.to).toBe('a8');
    expect(promoResult.move.promotion).toBe('q');
  });

  it(
    'chooses immediate queen promotion across fixed depths for White and Black',
    () => {
      const cases = [
        {
          fen: '4k3/P7/8/8/8/8/8/4K3 w - - 0 1',
          expected: { from: 'a7', to: 'a8', promotion: 'q' },
          depths: [1, 2, 3, 4],
        },
        {
          fen: '4k3/8/8/8/8/8/p7/4K3 b - - 0 1',
          expected: { from: 'a2', to: 'a1', promotion: 'q' },
          depths: [1, 2, 3, 4],
        },
        {
          fen: '6k1/P7/8/8/8/8/8/4K3 w - - 0 1',
          expected: { from: 'a7', to: 'a8', promotion: 'q' },
          depths: [2, 4],
        },
        {
          fen: '4k3/8/8/8/8/8/p7/6K1 b - - 0 1',
          expected: { from: 'a2', to: 'a1', promotion: 'q' },
          depths: [2, 4],
        },
      ];

      for (const { fen, expected, depths } of cases) {
        for (const maxDepth of depths) {
          const result = findBestMove(fen, {
            level: 'hard',
            maxDepth,
            timeLimitMs: 10000,
          });
          assertLegalMove(fen, result.move);
          expect(result.depth).toBe(maxDepth);
          expect(result.move).toMatchObject(expected);
        }
      }
    },
    15000,
  );

  it('chooses immediate queen promotion under tiny time limits and on Easy', () => {
    const cases = [
      {
        fen: '4k3/P7/8/8/8/8/8/4K3 w - - 0 1',
        expected: { from: 'a7', to: 'a8', promotion: 'q' },
      },
      {
        fen: '4k3/8/8/8/8/8/p7/4K3 b - - 0 1',
        expected: { from: 'a2', to: 'a1', promotion: 'q' },
      },
    ];

    const timeLimits = [0, 1, 2, 5, 15, 40, 100];
    for (const { fen, expected } of cases) {
      for (const level of ['medium', 'hard']) {
        for (const timeLimitMs of timeLimits) {
          const result = findBestMove(fen, { level, timeLimitMs });
          assertLegalMove(fen, result.move);
          expect(result.move).toMatchObject(expected);
        }
      }
      for (const rngValue of [0, 0.99]) {
        const result = findBestMove(fen, {
          level: 'easy',
          timeLimitMs: 500,
          rng: () => rngValue,
        });
        assertLegalMove(fen, result.move);
        expect(result.move).toMatchObject(expected);
      }
    }
  });

  it('respects the hard time limit', () => {
    const complexFen =
      'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P4/2PBPN2/PP1N1PPP/R1BQ1RK1 w - - 0 8';

    const tightLimit = 120;
    const t0 = performance.now();
    const tightResult = findBestMove(complexFen, {
      level: 'hard',
      timeLimitMs: tightLimit,
    });
    const tightWallMs = performance.now() - t0;
    assertLegalMove(complexFen, tightResult.move);
    expect(tightWallMs).toBeLessThan(tightLimit + 250);

    // Also test the real hard preset (~2000ms max).
    const h0 = performance.now();
    const hardResult = findBestMove(complexFen, { level: 'hard' });
    const hardWallMs = performance.now() - h0;
    assertLegalMove(complexFen, hardResult.move);
    expect(hardWallMs).toBeLessThan(LEVELS.hard.timeLimitMs + 350);
  });

  it('handles positions with no legal moves (checkmate and stalemate)', () => {
    // Checkmate (White mated)
    const mateFen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    const mateRes = findBestMove(mateFen, { level: 'medium' });
    expect(mateRes.move).toBeNull();
    expect(mateRes.score).toBe(-MATE_SCORE);

    // Stalemate (Black stalemated)
    const stalemateFen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    const stalemateRes = findBestMove(stalemateFen, { level: 'medium' });
    expect(stalemateRes.move).toBeNull();
    expect(stalemateRes.score).toBe(0);
  });

  it('sees threefold repetition from move history (not only FEN)', () => {
    // Black is down a queen, so claiming threefold repetition via Ng8 (score 0) is best.
    const initialFen = '4k1n1/8/8/8/8/8/Q7/4K1N1 w - - 0 1';
    const repGame = createGame(initialFen);
    const sequence = [
      { from: 'g1', to: 'f3' },
      { from: 'g8', to: 'f6' },
      { from: 'f3', to: 'g1' },
      { from: 'f6', to: 'g8' },
      { from: 'g1', to: 'f3' },
      { from: 'g8', to: 'f6' },
      { from: 'f3', to: 'g1' },
    ];
    for (const m of sequence) {
      expect(repGame.move(m)).not.toBeNull();
    }

    const moves = repGame.history().map((m) => ({ from: m.from, to: m.to }));
    const blackChoice = findBestMove(
      { initialFen, moves },
      { level: 'medium', timeLimitMs: 400 },
    );
    assertLegalMove({ initialFen, moves }, blackChoice.move);
    expect(blackChoice.move).toMatchObject({ from: 'f6', to: 'g8' });
    expect(blackChoice.score).toBe(0);

    // Without move history (FEN only), the same position cannot be recognized as a draw.
    const fenOnly = findBestMove(repGame.fen(), { level: 'medium', timeLimitMs: 400 });
    expect(fenOnly.score).toBeLessThan(-500);

    const verify = new Chess(initialFen);
    for (const m of moves) verify.move(m);
    verify.move(blackChoice.move.san);
    expect(verify.isThreefoldRepetition()).toBe(true);

    expect(repGame.initialFen()).toBe(initialFen);
    expect(createGame().initialFen()).toBeNull();
  });

  it('does not mutate a passed Chess instance', () => {
    const chess = new Chess();
    chess.move('e4');
    chess.move('e5');
    const beforeFen = chess.fen();
    const beforeLen = chess.history().length;

    const result = findBestMove(chess, { level: 'easy', timeLimitMs: 250 });
    assertLegalMove(beforeFen, result.move);
    expect(chess.fen()).toBe(beforeFen);
    expect(chess.history().length).toBe(beforeLen);
  });

  it('allows Easy mode to pick a weaker non-absurd alternative when rng triggers', () => {
    const fen = new Chess().fen();
    const baseline = findBestMove(fen, { level: 'easy', timeLimitMs: 400, rng: () => 0.99 });
    const varied = findBestMove(fen, { level: 'easy', timeLimitMs: 400, rng: () => 0.0 });
    assertLegalMove(fen, baseline.move);
    assertLegalMove(fen, varied.move);
    expect(varied.move.san).not.toBe(baseline.move.san);
  });
});

describe('AI worker client', () => {
  it('cancels active search, terminates worker, and ignores late replies', async () => {
    const workers = [];
    const client = createAIClient({
      createWorker: () => {
        const w = {
          onmessage: null,
          onerror: null,
          onmessageerror: null,
          posted: [],
          terminated: false,
          postMessage(msg) {
            this.posted.push(msg);
          },
          terminate() {
            this.terminated = true;
          },
        };
        workers.push(w);
        return w;
      },
    });

    const firstPromise = client.requestMove({ moves: [], level: 'hard' });
    const firstWorker = workers[0];
    const firstId = firstWorker.posted[0].id;

    client.cancel();
    const firstResult = await firstPromise;
    expect(firstResult).toEqual({ cancelled: true, move: null });
    expect(firstWorker.terminated).toBe(true);

    const secondPromise = client.requestMove({ moves: [], level: 'medium' });
    const secondWorker = workers[1];
    const secondId = secondWorker.posted[0].id;
    expect(secondId).toBeGreaterThan(firstId);

    // Late reply carrying old request id must be ignored.
    secondWorker.onmessage({
      data: {
        type: 'result',
        id: firstId,
        move: { from: 'a2', to: 'a4', promotion: null, san: 'a4' },
      },
    });

    secondWorker.onmessage({
      data: {
        type: 'result',
        id: secondId,
        move: { from: 'e2', to: 'e4', promotion: null, san: 'e4' },
      },
    });

    const secondResult = await secondPromise;
    expect(secondResult.cancelled).toBe(false);
    expect(secondResult.move.san).toBe('e4');
  });

  it('handles worker error and recovers on retry', async () => {
    const workers = [];
    const client = createAIClient({
      createWorker: () => {
        const w = {
          onmessage: null,
          onerror: null,
          onmessageerror: null,
          terminated: false,
          postMessage(msg) {
            this.lastId = msg.id;
          },
          terminate() {
            this.terminated = true;
          },
        };
        workers.push(w);
        return w;
      },
    });

    const p1 = client.requestMove({ moves: [], level: 'medium' });
    workers[0].onerror({ message: 'Worker failed to load', preventDefault: vi.fn() });
    await expect(p1).rejects.toThrow('Worker failed to load');
    expect(workers[0].terminated).toBe(true);

    const p2 = client.requestMove({ moves: [], level: 'medium' });
    expect(workers).toHaveLength(2);
    workers[1].onmessage({
      data: {
        type: 'result',
        id: workers[1].lastId,
        move: { from: 'd2', to: 'd4', promotion: null, san: 'd4' },
      },
    });
    const res = await p2;
    expect(res.move.san).toBe('d4');
  });

  it('handles worker error messages and messageerror cleanly', async () => {
    const workers = [];
    const client = createAIClient({
      createWorker: () => {
        const w = {
          onmessage: null,
          onerror: null,
          onmessageerror: null,
          terminated: false,
          postMessage(msg) {
            this.lastId = msg.id;
          },
          terminate() {
            this.terminated = true;
          },
        };
        workers.push(w);
        return w;
      },
    });

    const p1 = client.requestMove({ moves: [], level: 'easy' });
    workers[0].onmessage({
      data: { type: 'error', id: workers[0].lastId, message: 'Search boom' },
    });
    await expect(p1).rejects.toThrow('Search boom');
    expect(workers[0].terminated).toBe(true);

    const p2 = client.requestMove({ moves: [], level: 'easy' });
    workers[1].onmessageerror();
    await expect(p2).rejects.toThrow(/read computer player/i);
    expect(workers[1].terminated).toBe(true);
  });

  it('handles synchronous worker creation failure cleanly', async () => {
    const client = createAIClient({
      createWorker: () => {
        throw new Error('Blocked by policy');
      },
    });

    await expect(client.requestMove({ moves: [], level: 'easy' })).rejects.toThrow(
      'Blocked by policy',
    );
  });

  it('times out cleanly if the worker never replies', async () => {
    vi.useFakeTimers();
    try {
      let terminated = false;
      const client = createAIClient({
        createWorker: () => ({
          onmessage: null,
          onerror: null,
          onmessageerror: null,
          postMessage() {},
          terminate() {
            terminated = true;
          },
        }),
      });

      const pending = client.requestMove({ moves: [], level: 'easy', timeLimitMs: 100 });
      vi.advanceTimersByTime(4500);
      await expect(pending).rejects.toThrow(/took too long/i);
      expect(terminated).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
