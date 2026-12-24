export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const smooth = (x) => x * x * (3 - 2 * x);
export const easeOut = (x) => 1 - (1 - x) ** 3;
export const linear = (x) => x;

/** A fixed list of cues and tweens that is advanced by the game clock. */
export class Timeline {
  constructor() {
    this.time = 0;
    this.end = 0;
    this.items = [];
    this.hold = 0;
    this.stopped = false;
  }

  /** Run once when the clock passes `at`. */
  cue(at, run) {
    this.items.push({ at, run, done: false });
    this.end = Math.max(this.end, at);
    return this;
  }

  /** Call `run(k)` with k going 0..1 between two times. Always ends on exactly 1. */
  tween(from, to, run, ease = smooth) {
    this.items.push({ at: from, to, run, ease, done: false });
    this.end = Math.max(this.end, to);
    return this;
  }

  /** Nothing runs after this, not even the rest of the step in progress. */
  stop() {
    this.stopped = true;
  }

  /** Near-freeze for a moment, so a blow feels heavy. */
  freeze(seconds) {
    this.hold = seconds;
  }

  /** Returns the time step that really passed inside the fight. */
  advance(delta) {
    const held = Math.min(this.hold, delta);
    this.hold -= held;
    const step = delta - held * 0.9;
    this.time += step;
    // Items are visited in time order so one long frame cannot reorder them.
    if (!this.sorted) {
      this.items.sort((a, b) => a.at - b.at);
      this.sorted = true;
    }
    for (const item of this.items) {
      if (this.stopped || item.at > this.time) break;
      if (item.done) continue;
      if (item.to === undefined) {
        item.done = true;
        item.run();
      } else {
        const k = item.to > item.at ? clamp01((this.time - item.at) / (item.to - item.at)) : 1;
        item.done = k === 1;
        item.run(item.ease(k));
      }
    }
    return step;
  }

  get finished() {
    return this.time >= this.end;
  }
}
