// How a horse covers ground: a path, a speed for every place on it, and hooves that are
// planted where the body will pass over them. A hoof on the ground never slides.
import { Track, clamp01, mix, smooth } from '../duel/tracks.js';
import { V, Y, about } from './rig.js';

export const LEGS = ['hl', 'hr', 'fl', 'fr'];
const TAU = Math.PI * 2;
const G = 9.8;

const table = (xs, ys) => (x) => {
  let i = 0;
  while (i < xs.length - 2 && x > xs[i + 1]) i++;
  return mix(ys[i], ys[i + 1], clamp01((x - xs[i]) / (xs[i + 1] - xs[i])));
};
const SPEEDS = [0, 1.6, 3.6, 8.6];
/** Strides a second, the share of a stride on the ground, and how high a hoof is lifted. */
const rhythm = table(SPEEDS, [0.72, 0.95, 1.70, 2.35]);
const duty = table(SPEEDS, [0.72, 0.62, 0.40, 0.20]);
const height = table(SPEEDS, [0.09, 0.13, 0.22, 0.27]);
/** When each hoof lands in the stride: four even beats at a walk, bunched together at a gallop. */
const WALK = { hl: 0, fl: 0.25, hr: 0.5, fr: 0.75 };
const RUN = { hl: 0, hr: 0.15, fl: 0.43, fr: 0.57 };
export const running = (v) => smooth((v - 1.7) / 3.2);

/** A line of straight pieces and bends with soft ends: [{ length, turn? }] in metres and radians. */
export class Path {
  constructor(pieces, step = 0.02) {
    this.step = step;
    const spots = [{ x: 0, z: 0, yaw: 0, bend: 0 }];
    let [x, z, yaw] = [0, 0, 0];
    for (const { length, turn = 0 } of pieces) {
      const count = Math.max(1, Math.round(length / step));
      const h = length / count;
      const soft = 0.18; // the share of a bend that eases in, and out
      for (let i = 0; i < count; i++) {
        const k = (i + 0.5) / count;
        const bend = turn / length / (1 - soft) * smooth(k / soft) * smooth((1 - k) / soft);
        yaw += bend * h / 2;
        x += Math.sin(yaw) * h;
        z += Math.cos(yaw) * h;
        yaw += bend * h / 2;
        spots.push({ x, z, yaw, bend });
      }
      this.uneven = h;
    }
    this.spots = spots;
    this.lengths = [0];
    for (let i = 1; i < spots.length; i++) this.lengths.push(this.lengths[i - 1] + Math.hypot(spots[i].x - spots[i - 1].x, spots[i].z - spots[i - 1].z));
    this.length = this.lengths[this.lengths.length - 1];
  }

  at(s) {
    const { lengths, spots } = this;
    let [a, b] = [0, lengths.length - 1];
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (lengths[m] <= s) a = m;
      else b = m;
    }
    const k = clamp01((s - lengths[a]) / Math.max(1e-9, lengths[b] - lengths[a]));
    const [p, q] = [spots[a], spots[b]];
    return { x: mix(p.x, q.x, k), z: mix(p.z, q.z, k), yaw: mix(p.yaw, q.yaw, k), bend: mix(p.bend, q.bend, k) };
  }
}

export class Ride {
  /**
   * most(s): the highest speed allowed at a place, in metres a second.
   * wait: seconds before it sets off. homes: where each hoof stands under a resting body.
   */
  constructor(path, most, homes, { wait = 0, push = 8, brake = 8, from = 0, to = 0 } = {}) {
    this.path = path;
    this.homes = homes;
    this.wait = wait;
    // The speed that keeps every limit ahead and behind.
    const n = Math.max(40, Math.ceil(path.length / 0.02));
    const h = path.length / n;
    const v = Array.from({ length: n + 1 }, (_, i) => most(i * h));
    v[0] = Math.min(v[0], from);
    v[n] = Math.min(v[n], to);
    for (let i = 1; i <= n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * push * h));
    for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * brake * h));
    this.times = [wait];
    for (let i = 1; i <= n; i++) this.times.push(this.times[i - 1] + 2 * h / Math.max(0.02, v[i] + v[i - 1]));
    this.speeds = v;
    this.h = h;
    this.arrive = this.times[n];
    this.#walk();
  }

  #find(t) {
    const { times } = this;
    let [a, b] = [0, times.length - 1];
    if (t <= times[0]) return [0, 0];
    if (t >= times[b]) return [b - 1, 1];
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (times[m] <= t) a = m;
      else b = m;
    }
    return [a, (t - times[a]) / (times[b] - times[a])];
  }

  /** When the horse reaches a place on the path. */
  when(s) {
    const i = Math.min(this.times.length - 2, Math.floor(s / this.h));
    return mix(this.times[i], this.times[i + 1], clamp01(s / this.h - i));
  }

  /** Where the horse is: position, heading, speed and the bend of the road. */
  at(t) {
    const [i, k] = this.#find(t);
    // Even acceleration between two places.
    const [v0, v1] = [this.speeds[i], this.speeds[i + 1]];
    const run = this.h * (v0 + v1 > 1e-6 ? (2 * v0 * k + (v1 - v0) * k * k) / (v0 + v1) : k);
    const s = i * this.h + run;
    const v = t <= this.wait || t >= this.arrive ? 0 : mix(v0, v1, k);
    return { ...this.path.at(s), s, v };
  }

  stand(leg, t) {
    const body = this.at(t);
    const [hx, hz] = this.homes[leg];
    const narrow = 1 - 0.45 * running(body.v);
    const [c, s] = [Math.cos(body.yaw), Math.sin(body.yaw)];
    const x = hx * narrow;
    return { x: body.x + x * c + hz * s, z: body.z - x * s + hz * c, yaw: body.yaw };
  }

  #walk() {
    const dt = 1 / 240;
    const end = this.arrive;
    const state = Object.fromEntries(LEGS.map((l) => [l, { down: true, since: -9, turn: null }]));
    this.phases = [];
    this.plants = Object.fromEntries(LEGS.map((l) => [l, []]));
    let phase = 0.60;
    for (let t = 0; t <= end + dt; t += dt) {
      const { v, s: gone } = this.at(t);
      this.phases.push(phase);
      const moving = t > this.wait && t < end;
      const k = running(v);
      for (const leg of LEGS) {
        const s = state[leg];
        const own = phase - mix(WALK[leg], RUN[leg], k);
        const part = own - Math.floor(own);
        if (s.turn === null) s.turn = Math.floor(own);
        // A leg cannot stay behind for ever, whatever the beat says.
        const far = s.down && gone - this.at(Math.max(0, s.since)).s > (s.since < 0 ? 0.36 : 0.74);
        if (s.down && moving && (far || (part >= duty(v) && part < 0.97 && t - s.since > 0.04))) {
          this.plants[leg].push({ from: s.since, to: t });
          s.down = false;
          s.turn = Math.floor(own + (far && part > 0.8 ? 0.2 : 0));
        } else if (!s.down && Math.floor(own) > s.turn) {
          s.down = true;
          s.since = t;
        }
      }
      if (moving) phase += rhythm(v) * dt;
    }
    // Everything still on the ground stays there; what is in the air comes home.
    LEGS.forEach((leg, i) => {
      const list = this.plants[leg];
      for (const p of list) Object.assign(p, this.stand(leg, p.from < 0 ? 0 : this.when((this.at(p.from).s + this.at(p.to).s) / 2)));
      const home = this.stand(leg, end + 1);
      const s = state[leg];
      if (s.down) {
        const last = { from: s.since, to: end + 0.05 + i * 0.11, ...this.stand(leg, s.since < 0 ? 0 : Math.min(end, s.since + 0.12)) };
        if (Math.hypot(last.x - home.x, last.z - home.z) < 0.03) {
          list.push({ ...last, ...home, to: 1e9 });
          return;
        }
        list.push(last);
        list.push({ from: last.to + 0.24, to: 1e9, ...home });
      } else {
        list.push({ from: Math.max(list[list.length - 1].to + 0.16, end), to: 1e9, ...home });
      }
    });
    this.end = Math.max(end, ...LEGS.map((l) => this.plants[l][this.plants[l].length - 1].from)) + 0.1;
  }

  phase(t) {
    const x = clamp01(t / ((this.phases.length - 1) / 240)) * (this.phases.length - 1);
    const i = Math.min(this.phases.length - 2, Math.floor(x));
    return mix(this.phases[i], this.phases[i + 1], x - i);
  }

  /** One hoof: where it stands, how high it is and how far its heel has come up. */
  hoof(leg, t) {
    const list = this.plants[leg];
    let i = 0;
    while (i < list.length - 1 && t >= list[i + 1].from) i++;
    const a = list[i];
    const fore = leg[0] === 'f';
    if (t <= a.to || i === list.length - 1) {
      const { v } = this.at(t);
      const push = a.to < 1e8 ? smooth((t - mix(Math.max(a.from, a.to - 0.6), a.to, 0.60)) / ((a.to - Math.max(a.from, a.to - 0.6)) * 0.4)) : 0;
      return { x: a.x, z: a.z, yaw: a.yaw, lift: 0, pitch: (fore ? 0.42 : 0.50) * push * clamp01(0.35 + v / 4), down: true, load: clamp01(v / 8) * Math.sin(clamp01((t - a.from) / Math.min(1, a.to - a.from)) * Math.PI), age: t - a.from };
    }
    const b = list[i + 1];
    const k = (t - a.to) / (b.from - a.to);
    const { v } = this.at((a.to + b.from) / 2);
    const go = mix(k, smooth(k), 0.75);
    const start = (fore ? 0.42 : 0.50) * clamp01(0.35 + this.at(a.to).v / 4);
    const curl = (fore ? 1.05 : 0.80) * clamp01(0.35 + v / 5);
    const pitch = CURL.at(k)[0] * curl + start * (1 - smooth(k / 0.25)) - 0.16 * Math.sin(smooth((k - 0.65) / 0.35) * Math.PI) * clamp01(v / 3);
    const lift = height(v) * (fore ? 1.12 : 0.85) * Math.sin(Math.PI * k ** 0.85) ** 1.15;
    return { x: mix(a.x, b.x, go), z: mix(a.z, b.z, go), yaw: mix(a.yaw, b.yaw, go), lift, pitch, down: false, load: 0, air: k };
  }

  /** How the body moves above the hooves. Angles: `pitch` up is negative, as a turn about x. */
  body(t) {
    const now = this.at(t);
    const p = this.phase(t);
    const { v } = now;
    const run = running(v);
    const walk = clamp01(v / 1.2) * (1 - run);
    const wave = (shift, times = 1) => Math.cos(TAU * times * (p - shift));
    const lean = Math.max(-0.30, Math.min(0.30, Math.atan(v * v * now.bend / G) * 0.55));
    return {
      ...now, phase: p, run, walk,
      lift: walk * 0.010 * wave(0.1, 2) + run * (0.052 * wave(0.90) - 0.045) - 0.02 * walk,
      pitch: walk * 0.012 * wave(0.3, 2) - run * 0.095 * wave(0.16),
      roll: -lean + walk * 0.012 * wave(0.0),
      flex: -run * (0.075 + 0.17 * wave(0.02)),
      reach: walk * 0.055 * wave(0.35, 2) - run * (0.09 * wave(0.18)) + run * 0.24,
      bob: run * 0.035 * wave(0.80) + walk * 0.008 * wave(0.4, 2),
    };
  }

  /** Every hoof that lands, for sound and dust. */
  get beats() {
    return LEGS.flatMap((leg) => this.plants[leg].filter((p) => p.from > 0 && p.from < this.end).map((p) => ({ t: p.from, kind: 'hoof', leg, x: p.x, z: p.z, volume: clamp01(0.35 + this.at(p.from).v / 9) }))).sort((a, b) => a.t - b.t);
  }
}

const CURL = new Track([{ t: 0, v: [0] }, { t: 0.32, v: [1] }, { t: 0.60, v: [0.62] }, { t: 0.92, v: [0] }, { t: 1, v: [0], stop: true }]);

/** The turn of the whole body for one moment of a ride. */
export function bodyTurn({ yaw, roll, pitch }) {
  return about(Y, yaw).multiply(about(V(0, 0, 1), roll)).multiply(about(V(1, 0, 0), pitch));
}
