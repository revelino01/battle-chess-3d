import { describe, expect, it } from 'vitest';
import { CONTACTS, END, FINAL, FOOTFALLS, KNEES, LANDS, SLOW, SWINGS, poseAt } from '../../src/duel/choreography.js';
import { Governor, guessLevel, LEVELS } from '../../src/duel/quality.js';
import { Clock, Track, footAt, pulse } from '../../src/duel/tracks.js';

describe('tracks', () => {
  const track = new Track([{ t: 0, v: [0] }, { t: 1, v: [1] }, { t: 2, v: [1] }, { t: 3, v: [4], stop: true }]);

  it('passes through its keys and holds the ends', () => {
    expect(track.at(-5)).toEqual([0]);
    expect(track.at(1)[0]).toBeCloseTo(1);
    expect(track.at(9)).toEqual([4]);
  });

  it('never overshoots a key', () => {
    for (let t = 1; t <= 2; t += 0.01) expect(track.at(t)[0]).toBeCloseTo(1, 6);
    for (let t = 2; t <= 3; t += 0.01) expect(track.at(t)[0]).toBeLessThanOrEqual(4 + 1e-9);
  });

  it('refuses keys that are out of order', () => {
    expect(() => new Track([{ t: 1, v: [0] }, { t: 1, v: [1] }])).toThrow();
  });

  it('keeps a foot still between steps', () => {
    const steps = [{ from: 1, to: 1.5, at: [0, 1, 0] }];
    expect(footAt([0, 0, 0], steps, 0.9)).toMatchObject({ z: 0, lift: 0, moving: false });
    expect(footAt([0, 0, 0], steps, 1.25).lift).toBeGreaterThan(0.05);
    expect(footAt([0, 0, 0], steps, 1.5)).toMatchObject({ z: 1, lift: 0, moving: false });
  });

  it('a walking step lifts the heel first and lands on it', () => {
    const steps = [{ from: 1, to: 1.5, at: [0, 1, 0], walk: 1 }];
    expect(footAt([0, 0, 0], steps, 0.95)).toMatchObject({ z: 0, lift: 0, moving: false });
    expect(footAt([0, 0, 0], steps, 0.95).pitch).toBeGreaterThan(0.2);
    expect(footAt([0, 0, 0], steps, 1.43).pitch).toBeLessThan(-0.1);
    let last = footAt([0, 0, 0], steps, 0);
    for (let t = 0; t < 2; t += 1 / 240) {
      const now = footAt([0, 0, 0], steps, t);
      for (const c of ['z', 'lift', 'pitch']) expect(Math.abs(now[c] - last[c]), `${c} at ${t.toFixed(3)}`).toBeLessThan(0.05);
      last = now;
    }
    expect(last).toMatchObject({ z: 1, lift: 0, pitch: 0, moving: false });
  });

  it('pulses around a moment', () => {
    expect(pulse(1, 1, 0.1, 0.2, 0.1)).toBe(1);
    expect(pulse(0.5, 1, 0.1, 0.2, 0.1)).toBe(0);
    expect(pulse(2, 1, 0.1, 0.2, 0.1)).toBe(0);
  });
});

describe('the duel on paper', () => {
  it('lasts about 6 to 8 seconds until the fall, and slows down for the last hit', () => {
    const clock = new Clock(SLOW);
    expect(clock.duration(LANDS)).toBeGreaterThan(6);
    expect(clock.duration(LANDS)).toBeLessThan(9);
    expect(clock.rateAt(FINAL)).toBeLessThan(0.4);
    expect(clock.rateAt(3)).toBe(1);
  });

  it('has three or four exchanges before one final blow', () => {
    expect(CONTACTS.filter((c) => !c.final).length).toBeGreaterThanOrEqual(3);
    expect(CONTACTS.filter((c) => c.final)).toHaveLength(1);
    const times = CONTACTS.map((c) => c.t);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    for (const t of SWINGS) expect(times.some((c) => c > t && c - t < 0.35)).toBe(true);
    expect(FINAL < KNEES && KNEES < LANDS && LANDS < END).toBe(true);
    expect(FOOTFALLS.length).toBeGreaterThan(10);
  });

  it('runs at the same speed on slow and fast devices', () => {
    const [slow, fast] = [new Clock(SLOW), new Clock(SLOW)];
    for (let i = 0; i < 70; i++) slow.advance(0.1);
    for (let i = 0; i < 700; i++) fast.advance(0.01);
    expect(slow.time).toBeCloseTo(fast.time, 1);
  });

  it('never jumps from one moment to the next', () => {
    for (const role of ['victor', 'fallen']) {
      let before = poseAt(role, 0);
      for (let t = 0.01; t <= END; t += 0.01) {
        const now = poseAt(role, t);
        for (const part of ['hips', 'sword', 'shield']) {
          expect(Math.hypot(...now[part].map((v, i) => v - before[part][i])), `${role} ${part} ${t.toFixed(2)}`).toBeLessThan(0.14);
        }
        before = now;
      }
    }
  });
});

describe('quality', () => {
  it('guesses a level and accepts a wish', () => {
    expect(LEVELS[guessLevel({ cores: 2 })].name).toBe('low');
    expect(LEVELS[guessLevel({ cores: 8, memory: 8, touch: true })].name).toBe('medium');
    expect(LEVELS[guessLevel({ cores: 12, memory: 8 })].name).toBe('high');
    expect(LEVELS[guessLevel({ cores: 12, memory: 8, wanted: 'low' })].name).toBe('low');
  });

  const run = (governor, delta, count) => {
    let drops = 0;
    for (let i = 0; i < count; i++) if (governor.frame(delta)) drops++;
    return drops;
  };

  it('steps down on a slow device, never below the lowest level', () => {
    const governor = new Governor(2);
    expect(run(governor, 0.05, 400)).toBe(2);
    expect(governor.level).toBe(0);
    expect(run(new Governor(2), 0.8, 20)).toBe(2);
  });

  it('leaves a fast device and a hidden tab alone', () => {
    const governor = new Governor(2);
    expect(run(governor, 1 / 60, 1000)).toBe(0);
    expect(governor.frame(30)).toBe(false);
    expect(run(governor, 1 / 60, 1000)).toBe(0);
  });
});
