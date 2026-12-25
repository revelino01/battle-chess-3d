import { describe, expect, it } from 'vitest';
import {
  formatLastMove,
  formatModeSubtitle,
  formatSideBadges,
  formatStartToast,
  formatStatus,
} from '../../src/core/status.js';

function baseStatus(overrides = {}) {
  return {
    turn: 'w',
    isCheck: false,
    isCheckmate: false,
    isStalemate: false,
    isDraw: false,
    isDrawByFiftyMoves: false,
    isInsufficientMaterial: false,
    isThreefoldRepetition: false,
    isGameOver: false,
    winner: null,
    reason: null,
    ...overrides,
  };
}

describe('status and result texts', () => {
  it('shows player-perspective turn and thinking text in Vs computer mode', () => {
    const yourTurn = formatStatus(baseStatus({ turn: 'w' }), {
      mode: 'computer',
      level: 'medium',
      playerColor: 'w',
      computerColor: 'b',
    });
    expect(yourTurn.turn).toBe('Your turn');
    expect(yourTurn.badge).toBe('');
    expect(yourTurn.tone).toBe('normal');

    const thinking = formatStatus(baseStatus({ turn: 'b' }), {
      mode: 'computer',
      level: 'medium',
      playerColor: 'w',
      computerColor: 'b',
      aiThinking: true,
    });
    expect(thinking.turn).toBe('Computer is thinking...');
    expect(thinking.message).toBe('Computer is thinking...');
    expect(thinking.badge).toBe('');
    expect(thinking.tone).toBe('thinking');

    const playingBlackYourTurn = formatStatus(baseStatus({ turn: 'b' }), {
      mode: 'computer',
      level: 'hard',
      playerColor: 'b',
      computerColor: 'w',
    });
    expect(playingBlackYourTurn.turn).toBe('Your turn');
    expect(playingBlackYourTurn.badge).toBe('');
  });

  it('shows clear check text for both player and computer', () => {
    const youInCheck = formatStatus(baseStatus({ turn: 'b', isCheck: true }), {
      mode: 'computer',
      playerColor: 'b',
      computerColor: 'w',
    });
    expect(youInCheck.turn).toBe('Your turn');
    expect(youInCheck.message).toBe('You are in check');
    expect(youInCheck.badge).toBe('You are in check');
    expect(youInCheck.tone).toBe('check');

    const cpuInCheckThinking = formatStatus(baseStatus({ turn: 'w', isCheck: true }), {
      mode: 'computer',
      playerColor: 'b',
      computerColor: 'w',
      aiThinking: true,
    });
    expect(cpuInCheckThinking.turn).toBe('Computer is thinking...');
    expect(cpuInCheckThinking.message).toBe('Computer is in check');
    expect(cpuInCheckThinking.badge).toBe('Computer is in check');
    expect(cpuInCheckThinking.tone).toBe('check');
  });

  it('shows AI failure state clearly when computer move fails', () => {
    const failed = formatStatus(baseStatus({ turn: 'b' }), {
      mode: 'computer',
      playerColor: 'w',
      computerColor: 'b',
      aiError: 'Worker crashed.',
    });
    expect(failed.badge).toBe('AI failed');
    expect(failed.tone).toBe('error');
    expect(failed.message).toContain('Worker crashed.');
  });

  it('shows You win, You lose, or Draw with the reason in Vs computer mode', () => {
    const win = formatStatus(
      baseStatus({ turn: 'b', isCheck: true, isCheckmate: true, isGameOver: true, winner: 'w' }),
      { mode: 'computer', playerColor: 'w', computerColor: 'b' },
    );
    expect(win.turn).toBe('You win');
    expect(win.message).toBe('You win — checkmate');
    expect(win.badge).toBe('You win · Checkmate');
    expect(win.tone).toBe('gameover');

    const lose = formatStatus(
      baseStatus({ turn: 'b', isCheck: true, isCheckmate: true, isGameOver: true, winner: 'w' }),
      { mode: 'computer', playerColor: 'b', computerColor: 'w' },
    );
    expect(lose.turn).toBe('You lose');
    expect(lose.message).toBe('You lose — checkmate');
    expect(lose.badge).toBe('You lose · Checkmate');
    expect(lose.tone).toBe('gameover');

    const drawCases = [
      [{ isStalemate: true, isDraw: true, isGameOver: true }, 'Draw — stalemate'],
      [
        { isInsufficientMaterial: true, isDraw: true, isGameOver: true },
        'Draw — insufficient material',
      ],
      [
        { isThreefoldRepetition: true, isDraw: true, isGameOver: true },
        'Draw — threefold repetition',
      ],
      [{ isDrawByFiftyMoves: true, isDraw: true, isGameOver: true }, 'Draw — fifty-move rule'],
      [{ isDraw: true, isGameOver: true }, 'Draw'],
    ];

    for (const [override, expectedMessage] of drawCases) {
      const res = formatStatus(baseStatus(override), {
        mode: 'computer',
        playerColor: 'w',
        computerColor: 'b',
      });
      expect(res.turn).toBe('Draw');
      expect(res.message).toBe(expectedMessage);
      expect(res.tone).toBe('gameover');
    }
  });

  it('keeps neutral text in two-player mode', () => {
    const whiteTurn = formatStatus(baseStatus({ turn: 'w' }), { mode: 'two-player' });
    expect(whiteTurn.turn).toBe('Ice (White) to move');
    expect(whiteTurn.badge).toBe('');

    const blackTurn = formatStatus(baseStatus({ turn: 'b' }), { mode: 'two-player' });
    expect(blackTurn.turn).toBe('Volcano (Black) to move');
    expect(blackTurn.badge).toBe('');

    const check = formatStatus(baseStatus({ turn: 'b', isCheck: true }), { mode: 'two-player' });
    expect(check.turn).toBe('Volcano (Black) to move');
    expect(check.message).toBe('Volcano (Black) is in check');
    expect(check.badge).toBe('Check');

    const mate = formatStatus(
      baseStatus({ turn: 'b', isCheck: true, isCheckmate: true, isGameOver: true, winner: 'w' }),
      { mode: 'two-player' },
    );
    expect(mate.turn).toBe('Game over');
    expect(mate.message).toBe('Ice (White) wins — checkmate');
  });
});

describe('side badges, start toast, subtitle, and last move line', () => {
  it('returns null badges in two-player mode', () => {
    expect(formatSideBadges(baseStatus({ turn: 'w' }), { mode: 'two-player' })).toBeNull();
  });

  it('formats badges accurately for Ice (White) and Volcano (Black) with active side tracking', () => {
    const asWhite = formatSideBadges(baseStatus({ turn: 'w' }), {
      mode: 'computer',
      level: 'medium',
      playerColor: 'w',
      computerColor: 'b',
    });
    expect(asWhite).toEqual({
      you: { text: 'You: Ice (White)', color: 'w', active: true },
      computer: { text: 'Computer: Volcano (Black) - Medium', color: 'b', active: false },
    });

    const asWhiteCpuTurn = formatSideBadges(baseStatus({ turn: 'b' }), {
      mode: 'computer',
      level: 'medium',
      playerColor: 'w',
      computerColor: 'b',
    });
    expect(asWhiteCpuTurn.you.active).toBe(false);
    expect(asWhiteCpuTurn.computer.active).toBe(true);

    const asBlack = formatSideBadges(baseStatus({ turn: 'w' }), {
      mode: 'computer',
      level: 'hard',
      playerColor: 'b',
      computerColor: 'w',
    });
    expect(asBlack).toEqual({
      you: { text: 'You: Volcano (Black)', color: 'b', active: false },
      computer: { text: 'Computer: Ice (White) - Hard', color: 'w', active: true },
    });

    const asBlackOver = formatSideBadges(baseStatus({ turn: 'b', isGameOver: true }), {
      mode: 'computer',
      level: 'easy',
      playerColor: 'b',
      computerColor: 'w',
    });
    expect(asBlackOver.you.active).toBe(false);
    expect(asBlackOver.computer.text).toBe('Computer: Ice (White) - Easy');
    expect(asBlackOver.computer.active).toBe(false);
  });

  it('formats start toast and mode subtitle', () => {
    expect(formatStartToast('w')).toBe('You play as Ice');
    expect(formatStartToast('b')).toBe('You play as Volcano');
    expect(formatModeSubtitle({ mode: 'computer', level: 'medium' })).toBe('Vs computer · Medium');
    expect(formatModeSubtitle({ mode: 'two-player' })).toBe('Local two-player');
  });

  it('formats one short last-move line', () => {
    expect(formatLastMove([])).toBe('No moves yet');
    expect(formatLastMove([{ san: 'e4' }])).toBe('Last: 1. e4');
    expect(formatLastMove([{ san: 'e4' }, { san: 'e5' }])).toBe('Last: 1... e5');
    expect(formatLastMove([{ san: 'e4' }, { san: 'e5' }, { san: 'Nf3' }])).toBe('Last: 2. Nf3');
  });
});
