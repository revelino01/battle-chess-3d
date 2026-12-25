import { describe, expect, it } from 'vitest';
import { GAME_LEVELS, Pace } from '../../src/core/quality.js';

const play = (pace, seconds, fps) => { const seen = []; for (let t = 0; t < seconds; t += 1 / fps) { const change = pace.judge(1 / fps); if (change) seen.push(change); } return seen; };

describe('automatic quality', () => {
  it('goes down step by step while frames are slow', () => {
    const pace = new Pace(2);
    expect(play(pace, 10, 15)).toEqual([-1, -1]);
    expect(pace.level).toBe(0);
  });

  it('goes up once when there is plenty of time, and stays down when that was too much', () => {
    const pace = new Pace(1);
    expect(play(pace, 20, 60)).toEqual([1]);
    expect(play(pace, 4, 20)).toContain(-1);
    const { level } = pace;
    expect(play(pace, 60, 60)).toEqual([]);
    expect(pace.level).toBe(level);
  });

  it('stays where it is at a normal speed, and after a hidden tab', () => {
    const pace = new Pace(1);
    expect(play(pace, 30, 45)).toEqual([]);
    expect(pace.judge(40)).toBe(0);
    expect(play(pace, 5, 45)).toEqual([]);
  });

  it('every level costs more than the one below', () => {
    for (const key of ['pixels', 'idle', 'keep', 'size']) {
      const row = GAME_LEVELS.map((l) => l[key]);
      expect(row).toEqual([...row].sort((a, b) => a - b));
    }
  });
});
