import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOAD_ERROR_MESSAGES,
  LOADING_STAGE_TEXT,
  LOADING_TIPS,
  MODEL_PROGRESS_WEIGHT,
  SHOW_DELAY_MS,
  STALL_TIMEOUT_MS,
  TIP_INTERVAL_MS,
  createLoadingController,
} from '../../src/core/loading.js';

describe('loading screen progress logic', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts indeterminate and never goes backwards even with decreasing or invalid values', () => {
    const states = [];
    const loader = createLoadingController({ onChange: (s) => states.push(s) });
    const initial = loader.start();

    expect(initial.phase).toBe('loading');
    expect(initial.statusText).toBe(LOADING_STAGE_TEXT.loading);
    expect(initial.indeterminate).toBe(true);
    expect(initial.progress).toBe(0);
    expect(initial.percent).toBe(0);

    loader.setModelProgress(0);
    expect(loader.getState().indeterminate).toBe(true);

    loader.setModelProgress(Number.NaN);
    loader.setModelProgress(-0.4);
    expect(loader.getState().indeterminate).toBe(true);
    expect(loader.getState().progress).toBe(0);

    loader.setModelProgress(0.6);
    const afterSixty = loader.getState();
    expect(afterSixty.indeterminate).toBe(false);
    expect(afterSixty.progress).toBeCloseTo(0.6 * MODEL_PROGRESS_WEIGHT, 6);

    loader.setModelProgress(0.2);
    loader.setModelProgress(0.59);
    expect(loader.getState().progress).toBe(afterSixty.progress);
    expect(loader.getState().percent).toBe(afterSixty.percent);

    loader.setStage('preparing', 0.4);
    expect(loader.getState().phase).toBe('preparing');
    expect(loader.getState().statusText).toBe(LOADING_STAGE_TEXT.preparing);
    expect(loader.getState().progress).toBeGreaterThanOrEqual(MODEL_PROGRESS_WEIGHT);

    loader.setStage('preparing', 0.96);
    expect(loader.getState().progress).toBeCloseTo(0.96, 6);

    loader.setStage('preparing', 0.5);
    expect(loader.getState().progress).toBeCloseTo(0.96, 6);

    for (let i = 1; i < states.length; i += 1) {
      expect(states[i].progress).toBeGreaterThanOrEqual(states[i - 1].progress);
    }

    loader.dispose();
  });

  it('never reports 100% before finish() is called', () => {
    const loader = createLoadingController();
    loader.start();

    loader.setModelProgress(1);
    expect(loader.getState().progress).toBeLessThan(1);
    expect(loader.getState().percent).toBeLessThan(100);

    loader.setModelProgress(5);
    expect(loader.getState().progress).toBeLessThan(1);
    expect(loader.getState().percent).toBeLessThan(100);

    loader.setStage('preparing', 1);
    expect(loader.getState().progress).toBe(0.99);
    expect(loader.getState().percent).toBe(99);

    loader.setStage('preparing', 1.5);
    expect(loader.getState().progress).toBe(0.99);
    expect(loader.getState().percent).toBe(99);

    const ready = loader.finish();
    expect(ready.phase).toBe('ready');
    expect(ready.progress).toBe(1);
    expect(ready.percent).toBe(100);

    loader.dispose();
  });

  it('handles failure immediately, reveals the error, and supports retry', () => {
    const loader = createLoadingController();
    loader.start();
    loader.setModelProgress(0.3);

    expect(loader.getState().revealed).toBe(false);

    const failed = loader.fail(LOAD_ERROR_MESSAGES.failed, { kind: 'error' });
    expect(failed.phase).toBe('error');
    expect(failed.revealed).toBe(true);
    expect(failed.indeterminate).toBe(false);
    expect(failed.error).toEqual({ kind: 'error', message: LOAD_ERROR_MESSAGES.failed });
    expect(failed.percent).toBeLessThan(100);

    // Progress updates after failure are ignored until retry.
    loader.setModelProgress(0.9);
    expect(loader.getState().phase).toBe('error');
    expect(loader.getState().progress).toBeCloseTo(0.3 * MODEL_PROGRESS_WEIGHT, 6);

    const retried = loader.retry();
    expect(retried.phase).toBe('loading');
    expect(retried.revealed).toBe(true);
    expect(retried.indeterminate).toBe(true);
    expect(retried.error).toBeNull();
    expect(retried.progress).toBe(0);

    // Stall timer does not fire from the old failed attempt.
    loader.setModelProgress(0.5);
    loader.finish();
    expect(loader.getState().phase).toBe('ready');
    expect(loader.getState().percent).toBe(100);

    loader.dispose();
  });

  it('detects a stall when no real progress arrives, and resets on forward progress', () => {
    const loader = createLoadingController({ stallTimeoutMs: STALL_TIMEOUT_MS });
    loader.start();

    vi.advanceTimersByTime(STALL_TIMEOUT_MS - 1000);
    expect(loader.getState().phase).toBe('loading');

    // Repeating zero or same value must NOT reset the stall timer.
    loader.setModelProgress(0);
    vi.advanceTimersByTime(500);
    loader.setModelProgress(0.2);
    vi.advanceTimersByTime(STALL_TIMEOUT_MS - 1000);
    expect(loader.getState().phase).toBe('loading');

    // Going backwards / repeating 0.2 must NOT reset the stall timer.
    loader.setModelProgress(0.2);
    loader.setModelProgress(0.1);
    vi.advanceTimersByTime(1100);

    const stalled = loader.getState();
    expect(stalled.phase).toBe('error');
    expect(stalled.revealed).toBe(true);
    expect(stalled.error).toEqual({ kind: 'stall', message: LOAD_ERROR_MESSAGES.stall });
    expect(stalled.percent).toBeLessThan(100);

    loader.dispose();
  });

  it('does not flash a quick cached load that finishes within 300 ms', () => {
    const states = [];
    const loader = createLoadingController({
      showDelayMs: SHOW_DELAY_MS,
      onChange: (s) => states.push(s),
    });
    loader.start();

    vi.advanceTimersByTime(120);
    loader.setModelProgress(0.8);
    expect(loader.getState().revealed).toBe(false);

    vi.advanceTimersByTime(100);
    const done = loader.finish();
    expect(done.phase).toBe('ready');
    expect(done.percent).toBe(100);
    expect(done.quietFinish).toBe(true);
    expect(done.revealed).toBe(false);
    expect(states.every((s) => !s.revealed)).toBe(true);

    // Advancing past the delay and stall timeout afterwards changes nothing.
    vi.advanceTimersByTime(STALL_TIMEOUT_MS + SHOW_DELAY_MS);
    expect(loader.getState().phase).toBe('ready');
    expect(loader.getState().error).toBeNull();

    loader.dispose();
  });

  it('reveals after 300 ms on a slow load and rotates gameplay tips', () => {
    const loader = createLoadingController({
      showDelayMs: SHOW_DELAY_MS,
      tipIntervalMs: TIP_INTERVAL_MS,
    });
    loader.start();

    vi.advanceTimersByTime(SHOW_DELAY_MS);
    expect(loader.getState().revealed).toBe(true);
    expect(loader.getState().tip).toBe(LOADING_TIPS[0]);

    vi.advanceTimersByTime(TIP_INTERVAL_MS);
    expect(loader.getState().tipIndex).toBe(1);
    expect(loader.getState().tip).toBe(LOADING_TIPS[1]);

    const done = loader.finish();
    expect(done.quietFinish).toBe(false);
    expect(done.revealed).toBe(true);
    expect(done.percent).toBe(100);

    loader.dispose();
  });
});
