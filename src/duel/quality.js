// How much the device can take. Starts from a guess and only ever steps down.

export const LEVELS = [
  { name: 'low', pixels: 1, bloom: false, samples: 0, shadow: 1024, particles: 0.35, light: false },
  { name: 'medium', pixels: 1.5, bloom: true, samples: 2, shadow: 1024, particles: 0.7, light: true },
  { name: 'high', pixels: 2, bloom: true, samples: 4, shadow: 2048, particles: 1, light: true },
];

export function guessLevel({ cores = 4, memory = 4, touch = false, wanted = null } = {}) {
  const asked = LEVELS.findIndex((l) => l.name === wanted);
  if (asked >= 0) return asked;
  if (cores <= 2 || memory <= 2) return 0;
  if (touch || cores <= 4 || memory <= 4) return 1;
  return 2;
}

/** Watches frame times and says when to step down. */
export class Governor {
  constructor(level, { slow = 1 / 34, patience = 1.4 } = {}) {
    this.level = level;
    this.slow = slow;
    this.patience = patience;
    this.reset();
  }

  reset() {
    this.time = 0;
    this.frames = 0;
    this.warm = 0.8; // the first frames compile shaders
  }

  /** Returns true when the level has just dropped. */
  frame(delta) {
    if (this.level === 0) return false;
    // One long gap is a hidden tab; one after another is a very slow device.
    const gap = delta > 0.5;
    const again = gap && this.gap;
    this.gap = gap;
    if (gap && !again) return false;
    if (this.warm > 0) {
      this.warm -= delta;
      return false;
    }
    this.time += delta;
    this.frames++;
    if (this.time < this.patience) return false;
    const mean = this.time / this.frames;
    this.time = 0;
    this.frames = 0;
    if (mean <= this.slow) return false;
    this.level--;
    this.reset();
    return true;
  }
}
