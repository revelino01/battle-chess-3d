// Key poses on a clock, joined by smooth curves. No Three.js here, so tests can run it alone.

export const clamp01 = (k) => Math.min(1, Math.max(0, k));
export const smooth = (k) => { const c = clamp01(k); return c * c * (3 - 2 * c); };
export const mix = (a, b, k) => a + (b - a) * k;

/**
 * A curve through keys [{ t, v: number[], stop? }]. `stop` makes the motion
 * arrive and rest there, as a blade does when it meets a shield.
 */
export class Track {
  constructor(keys) {
    this.keys = keys;
    for (let i = 1; i < keys.length; i++) {
      if (!(keys[i].t > keys[i - 1].t)) throw new Error(`Keys out of order at ${keys[i].t}`);
    }
    this.slopes = keys.map((key, i) => key.v.map((value, c) => {
      const before = keys[i - 1];
      const after = keys[i + 1];
      if (key.stop || !before || !after) return 0;
      const s0 = (value - before.v[c]) / (key.t - before.t);
      const s1 = (after.v[c] - value) / (after.t - key.t);
      if (s0 * s1 <= 0) return 0; // a turning point: no overshoot
      const w0 = after.t - key.t;
      const w1 = key.t - before.t;
      const mean = (s0 * w0 + s1 * w1) / (w0 + w1);
      return Math.sign(mean) * Math.min(Math.abs(mean), 3 * Math.min(Math.abs(s0), Math.abs(s1)));
    }));
  }

  at(t, out = []) {
    const { keys, slopes } = this;
    let i = 0;
    while (i < keys.length - 1 && keys[i + 1].t <= t) i++;
    const a = keys[i];
    const b = keys[i + 1];
    if (!b || t <= a.t) {
      a.v.forEach((value, c) => { out[c] = value; });
      return out;
    }
    const span = b.t - a.t;
    const k = (t - a.t) / span;
    const k2 = k * k;
    const k3 = k2 * k;
    for (let c = 0; c < a.v.length; c++) {
      out[c] = (2 * k3 - 3 * k2 + 1) * a.v[c] + (k3 - 2 * k2 + k) * span * slopes[i][c]
        + (3 * k2 - 2 * k3) * b.v[c] + (k3 - k2) * span * slopes[i + 1][c];
    }
    return out;
  }
}

const HEEL = 0.17; // from the ball of the foot back to the heel
const HEEL_OFF = 0.55;
const HEEL_ON = 0.28;
const LANDED = 0.84; // the heel is down; the rest of the step lowers the toes

function walking(from, { at, lift = 0.07, walk }, k) {
  const s = clamp01(k / LANDED);
  const go = 0.75 * smooth(s) + 0.25 * s;
  const pitch = walk * (s < 1 ? mix(HEEL_OFF, -HEEL_ON, smooth(s * 1.15)) : -HEEL_ON * (1 - smooth((k - LANDED) / (1 - LANDED))));
  return {
    x: mix(from[0], at[0], go),
    z: mix(from[1], at[1], go),
    yaw: mix(from[2], at[2], go),
    // With the toes up, the ball rides above the heel.
    lift: lift * Math.max(0, Math.sin(Math.PI * s)) ** 1.1 + HEEL * Math.sin(Math.max(0, -pitch)),
    pitch,
    moving: true,
  };
}

/**
 * Where a foot is. It stands perfectly still between steps.
 * start: [x, z, yaw]; steps: [{ from, to, at: [x, z, yaw], lift?, roll?, walk? }]
 * `walk` (0..1) makes it a walking step: the heel rises before the foot leaves, and lands first.
 */
export function footAt(start, steps, t) {
  let place = start;
  let free = -Infinity; // since when the foot has been down
  for (const step of steps) {
    if (t < step.from) {
      const since = Math.max(free, step.from - 0.2);
      if (!step.walk || t <= since) break;
      const pitch = HEEL_OFF * step.walk * smooth((t - since) / (step.from - since)) ** 1.4;
      return { x: place[0], z: place[1], yaw: place[2], lift: 0, pitch, moving: false };
    }
    if (t >= step.to) {
      place = step.at;
      free = step.to;
      continue;
    }
    if (step.walk) return walking(place, step, (t - step.from) / (step.to - step.from));
    const k = (t - step.from) / (step.to - step.from);
    const go = smooth(clamp01(k * 1.12 - 0.06));
    const lift = (step.lift ?? 0.09) * Math.sin(Math.PI * k) ** 1.2;
    return {
      x: mix(place[0], step.at[0], go),
      z: mix(place[1], step.at[1], go),
      yaw: mix(place[2], step.at[2], go),
      lift,
      // The heel leaves first and the toes come down last.
      pitch: (step.roll ?? 1) * (0.62 * Math.sin(Math.PI * clamp01(k * 1.7)) ** 2 * (1 - k) - 0.22 * Math.sin(Math.PI * clamp01((k - 0.45) / 0.55))),
      moving: true,
    };
  }
  return { x: place[0], z: place[1], yaw: place[2], lift: 0, pitch: 0, moving: false };
}

/** 0..1..0 around a moment, flat between `at` and `at + hold`. */
export function pulse(t, at, before, hold, after) {
  if (t < at) return smooth((t - at + before) / before);
  if (t <= at + hold) return 1;
  return 1 - smooth((t - at - hold) / after);
}

/** Slow motion: turns the viewer's clock into the fight's clock. */
export class Clock {
  /** slow: [{ from, to, rate, ease? }] in fight time, with soft edges of `ease` seconds. A short, hard one is a hit-stop. */
  constructor(slow = [], ease = 0.12) {
    this.slow = slow;
    this.ease = ease;
    this.time = 0;
    // A hit-stop is over before a coarse step would see it.
    this.step = Math.min(1 / 120, ...slow.map((s) => (s.ease ?? ease) / 8));
  }

  rateAt(t) {
    let rate = 1;
    for (const s of this.slow) {
      const ease = s.ease ?? this.ease;
      const k = smooth((t - s.from) / ease) * (1 - smooth((t - s.to) / ease));
      rate = Math.min(rate, mix(1, s.rate, k));
    }
    return rate;
  }

  advance(delta) {
    // Small steps, so a slow device still enters slow motion in the same place.
    let left = delta;
    while (left > 1e-9) {
      const step = Math.min(left, this.step);
      this.time += step * this.rateAt(this.time);
      left -= step;
    }
    return this.time;
  }

  /** How long the viewer watches until the fight reaches `end`. */
  duration(end) {
    const probe = new Clock(this.slow, this.ease);
    let seen = 0;
    while (probe.time < end && seen < 120) {
      probe.advance(1 / 120);
      seen += 1 / 120;
    }
    return seen;
  }
}
