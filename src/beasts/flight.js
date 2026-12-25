// The rook's capture, written as a plan in metres and seconds: uncoil, take off
// with the tower, carry it over, drop it, land on it and coil up again.
// Everything is known in advance, so any moment can be shown on its own.
import { Quaternion } from 'three';
import { Clock, Track, clamp01, mix, pulse, smooth } from '../duel/tracks.js';
import { Q, RAD, SQUARE, V, X, Y, about } from './rig.js';

const TAU = Math.PI * 2;
/** The foot of the tower rises over the tallest piece (a lance of 1.8 squares) with room to spare. */
export const CLEAR = 1.8 * SQUARE + 0.26;
export const CARRY = CLEAR + 0.30;

/** How long each part takes. `road` is the time for the first square and for each one after it. */
const PACE = {
  full: { wake: 0.35, climb: 0.72, load: 0.36, rise: 1.10, road: [0.50, 0.12], hover: 0.24, fall: 0.50, soar: 0.22, land: 0.52, settle: 0.86, beats: 2.1, slow: 0.34 },
  fast: { wake: 0.04, climb: 0.24, load: 0.12, rise: 0.36, road: [0.20, 0.045], hover: 0.05, fall: 0.22, soar: 0.06, land: 0.20, settle: 0.30, beats: 4.4, slow: 1 },
};

/** Body over the battlements: hips above the claws. Longer legs when the weight pulls. */
const PERCH = { ice: 0.60, volcano: 0.60 };

export class Flight {
  /** dx, dz: where to, in squares, in the rook's own space (z ahead, x left). square: how many of its metres they are. */
  constructor(rook, dx, dz, { fast = false, square = SQUARE } = {}) {
    this.rook = rook;
    this.pace = fast ? PACE.fast : PACE.full;
    this.fast = fast;
    this.goal = V(dx * square, 0, dz * square);
    this.squares = Math.hypot(dx, dz);
    this.way = this.goal.clone().normalize();
    this.heading = Math.atan2(this.way.x, this.way.z);
    this.crown = rook.stone.perch[1];
    this.stance = PERCH[rook.army];
    const P = this.pace;
    const at = {};
    let t = 0;
    const next = (name, length) => { at[name] = t; t += length; };
    next('wake', P.wake);
    next('climb', P.climb);
    next('load', P.load);
    next('lift', P.rise);
    next('go', P.road[0] + P.road[1] * (this.squares - 1));
    next('hover', P.hover);
    next('drop', P.fall);
    next('hit', P.soar);
    next('land', P.land);
    next('perch', P.settle);
    at.end = t;
    this.at = at;
    this.slow = P.slow < 1 ? [{ from: at.drop - 0.06, to: at.drop + P.fall * 0.52, rate: P.slow }] : [];
    this.beatFrom = at.load;
    this.#plan();
  }

  /** How long the viewer watches. */
  get duration() {
    return new Clock(this.slow).duration(this.at.end);
  }

  clock() {
    return new Clock(this.slow);
  }

  /** The wing stroke: 0 is the top, half a turn is the bottom. */
  beat(t) {
    const { at, pace } = this;
    if (t < at.load) return 0;
    // The first stroke, which has to break the tower loose, is slower.
    const first = 0.72 * pace.beats;
    const loose = at.lift - at.load + 0.14 / pace.beats * 2;
    if (t < at.load + loose) return TAU * first * (t - at.load);
    return TAU * (first * loose + pace.beats * (t - at.load - loose));
  }

  power(t) {
    const { at } = this;
    const up = smooth((t - at.load + 0.10) / 0.16);
    const carried = 1 - 0.22 * smooth((t - at.hit) / 0.3);
    return up * carried * (1 - smooth((t - at.land - this.pace.land * 0.55) / (this.pace.land * 0.6)));
  }

  /** The tower before it swings: how high its foot is and how far along the road. */
  #height(t) {
    const { at, pace } = this;
    if (t <= at.lift) return 0;
    const k = (t - at.lift) / (pace.rise);
    const bob = -0.085 * Math.sin(this.beat(t)) * smooth((t - at.lift) / (pace.rise * 0.5)) / Math.max(1, pace.beats / 2.1);
    return Math.max(0, this.rise.at(k)[0] + bob);
  }

  #along(t) {
    // Starts to lean forward before it is quite up, and brakes over the target.
    const from = this.at.go - this.pace.rise * 0.20;
    const to = this.at.hover + this.pace.hover * 0.55;
    const k = clamp01((t - from) / (to - from));
    return k * k * k * (k * (6 * k - 15) + 10);
  }

  /** Swing and sag of the load, worked out once in small steps. */
  #plan() {
    const { at } = this;
    // Breaks loose, sags as the animal takes the weight, then climbs.
    this.rise = new Track([{ t: 0, v: [0] }, { t: 0.17, v: [0.36] }, { t: 0.33, v: [0.26] }, { t: 0.62, v: [2.40] }, { t: 0.90, v: [CARRY - 0.10] }, { t: 1.12, v: [CARRY], stop: true }]);
    this.step = 1 / 240;
    const count = Math.ceil(at.end / this.step) + 2;
    this.sway = new Float32Array(count);
    this.lurch = new Float32Array(count);
    const far = this.goal.length();
    const tempo = this.fast ? 2.4 : 1;
    let [a, va, b, vb] = [0, 0, 0, 0];
    const speed = (t) => (this.#along(t + 0.01) - this.#along(t - 0.01)) / 0.02 * far;
    for (let i = 0; i < count; i++) {
      const t = i * this.step;
      if (t > at.lift && t < at.drop) {
        const push = (speed(t + 0.01) - speed(t - 0.01)) / 0.02 / (tempo * tempo);
        const w = 4.4 * tempo;
        const calm = t > at.hover ? 0.75 : 0.30;
        va += (-w * w * a - 2 * calm * w * va - push * 0.55 * tempo * tempo) * this.step;
        vb += (-w * w * b - 2 * 0.22 * w * vb) * this.step;
        if (t - at.lift < this.step * 1.5) vb += 0.42 * tempo; // it never breaks loose evenly
        a += va * this.step;
        b += vb * this.step;
        const most = 0.30;
        a = Math.max(-most, Math.min(most, a));
      }
      this.sway[i] = a;
      this.lurch[i] = b;
    }
  }

  #swing(list, t) {
    const x = Math.max(0, t / this.step);
    const i = Math.min(list.length - 2, Math.floor(x));
    return mix(list[i], list[i + 1], x - i);
  }

  /** Everything the rook needs to know for one moment. `idle` keeps the breathing going. */
  state(t, idle = t) {
    const { at, pace, rook } = this;
    const held = t < at.drop;
    // The animal turns towards the road and back again before it lets go.
    const yaw = this.heading * smooth((t - at.lift - pace.rise * 0.35) / (pace.rise * 0.6)) * (1 - smooth((t - at.hover + pace.road[0] * 0.45) / (pace.road[0] * 0.45 + pace.hover * 0.8)));
    const turn = about(Y, yaw);
    const road = this.#along(Math.min(t, at.drop));
    const foot = this.goal.clone().multiplyScalar(road);
    const height = this.#height(Math.min(t, at.drop));
    const lean = this.#swing(this.sway, t);
    const list = this.#swing(this.lurch, t);
    const across = V().crossVectors(Y, this.way);
    const swing = about(across, lean).multiply(about(this.way, list));

    // The tower hangs from the claws, so it turns about its battlements.
    const tower = { at: V(), turn: Q() };
    const grip = foot.clone().add(V(0, height + this.crown, 0));
    if (held) {
      tower.turn.copy(swing).multiply(turn);
      tower.at.copy(grip).add(V(0, -this.crown, 0).applyQuaternion(tower.turn));
    } else {
      const k = clamp01((t - at.drop) / (at.hit - at.drop));
      const last = swing.multiply(turn);
      const from = grip.clone().add(V(0, -this.crown, 0).applyQuaternion(last));
      tower.turn.copy(last).slerp(new Quaternion(), smooth(k * 1.6));
      tower.at.copy(from).lerp(this.goal, smooth(k * 1.6));
      // Thrown down, not just let go.
      tower.at.y = from.y * (1 - (0.22 * k + 0.78 * k * k));
      if (t >= at.hit) {
        tower.at.copy(this.goal);
        tower.turn.identity();
      }
    }

    // The body.
    const beat = this.beat(t);
    const power = this.power(t);
    const ready = smooth((t - at.climb) / pace.climb);
    const crouch = pulse(t, at.load - 0.02, pace.climb * 0.3, 0.02, pace.load * 0.6);
    const taut = smooth((t - at.load - pace.load * 0.35) / (pace.load * 0.6));
    const sag = this.#dip(t);
    const pull = 0.24 * taut - 0.13 * crouch - sag * 0.10 + 0.045 * power * -Math.cos(beat - 0.5) * taut;
    const speed = (this.#along(t + 0.02) - this.#along(t - 0.02)) / 0.04 * this.goal.length();
    const brake = (this.#along(t + 0.06) - 2 * this.#along(t) + this.#along(t - 0.06)) / 0.0036 * this.goal.length();
    const nose = 24 + 16 * taut * (1 - smooth((t - at.lift - pace.rise * 0.7) / 0.3)) - clamp01(speed / 9) * 16 - Math.max(-16, Math.min(10, brake * 0.35)) + 3 * Math.sin(beat) * power;
    const bank = Math.max(-0.35, Math.min(0.35, -this.heading * 0.22 * pulse(t, at.lift + pace.rise * 0.6, pace.rise * 0.3, 0.05, pace.rise * 0.4)));
    const over = this.stance + pull;
    let hips;
    let hold = 1;
    if (held) {
      hips = grip.clone().add(V(0, over, -0.10).applyQuaternion(turn));
    } else {
      // Free of the weight it shoots up, then comes down on its tower.
      const free = clamp01((t - at.drop) / (at.land - at.drop));
      const down = smooth((t - at.land) / (pace.land * 0.92));
      const top = CARRY + this.crown + this.stance + 0.24;
      const leap = 0.62 * Math.sin(Math.min(1, free * 1.25) * Math.PI * 0.5);
      const y = mix(top + leap - 0.35 * free * free - 0.085 * Math.sin(beat) * power, this.crown + this.stance - 0.10 * pulse(t, at.perch, pace.land * 0.18, 0, pace.settle * 0.2), down ** 1.15);
      hips = V(this.goal.x, y, this.goal.z - 0.10 - 0.55 * Math.sin(down * Math.PI) * (1 - down * 0.4));
      hold = smooth((t - at.land - pace.land * 0.62) / (pace.land * 0.32));
      if (free < 1) hold = Math.max(0, 1 - smooth((t - at.drop) / 0.09));
    }
    const flare = pulse(t, at.land + pace.land * 0.55, pace.land * 0.5, pace.land * 0.1, pace.land * 0.4) * 20;
    const body = { at: hips, turn: turn.clone().multiply(about(V(0, 0, 1), bank)).multiply(about(X, -(nose + flare) * RAD)) };

    const back = smooth((t - at.perch) / pace.settle);
    const coil = t < at.perch ? 1 - ready : back;
    const open = t < at.land + pace.land ? smooth((t - at.climb - pace.climb * 0.30) / (pace.climb * 0.62)) : 1 - smooth((t - at.perch) / (pace.settle * 0.62));
    const target = this.goal.clone().add(V(0, 1.2, 0));
    const seek = smooth((t - at.wake) / 0.3) * (1 - smooth((t - at.hit) / 0.35));
    const home = hips.clone().add(V(0, 0.35, 4).applyQuaternion(turn));
    const roar = Math.max(pulse(t, at.climb + pace.climb * 0.55, 0.2, 0.18, 0.25) * 0.9, pulse(t, at.drop, 0.18, 0.12, 0.25), pulse(t, at.perch + 0.02, 0.2, 0.05, 0.3) * 0.6);
    const gaze = home.lerp(target, seek * 0.8);
    const heed = smooth((1 - coil) * 1.6);
    return {
      t: idle, tower, body, coil, open: Math.max(0, open), hold, beat, power, gaze, heed,
      jaw: this.fast ? roar * 0.6 : roar,
      glide: 12 + 12 * flare / 20, trail: mix(0.15, -0.35, clamp01(speed / 8)) + sag * 0.2, swing: -bank, curl: 0.55, droop: -0.35 * seek, look: 0,
    };
  }

  #dip(t) {
    const { at, pace } = this;
    return pulse(t, at.lift + pace.rise * 0.30, pace.rise * 0.14, 0, pace.rise * 0.18);
  }

  /** Once-only moments for sound, dust and shaking. */
  get events() {
    const { at, pace } = this;
    const list = [
      { t: at.wake + 0.02, kind: 'stir' }, { t: at.climb + pace.climb * 0.55, kind: 'roar' }, { t: at.lift, kind: 'loose' },
      { t: at.drop, kind: 'release' }, { t: at.hit, kind: 'impact' }, { t: at.land + pace.land * 0.92, kind: 'claws' }, { t: at.perch + pace.settle * 0.7, kind: 'coil' },
    ];
    // One gust for every stroke, as the wings start down.
    for (let t = at.load, turn = 0; t < at.land + pace.land * 0.6; t += 0.01) {
      const now = Math.floor(this.beat(t) / TAU + 0.80);
      if (now > turn) { list.push({ t, kind: 'beat' }); turn = now; }
    }
    return list.sort((a, b) => a.t - b.t);
  }
}

/** On its tower, at rest. */
export function resting(t) {
  return { t, tower: { at: V(), turn: Q() }, body: { at: V(0, 3.4, -0.1), turn: about(X, -24 * RAD) }, coil: 1, open: 0, hold: 1, beat: 0, power: 0, gaze: null, jaw: 0 };
}

/** Circling low with the tower, for the demo button. */
export function cruising(rook, t) {
  const lift = smooth(t / 1.2);
  const beat = TAU * 1.35 * t;
  const bob = 0.10 * Math.sin(beat);
  const crown = rook.stone.perch[1];
  const height = 1.7 * lift - bob * lift;
  const turn = about(V(0, 0, 1), 0.05 * Math.sin(t * 1.3)).multiply(about(X, 0.06 * Math.sin(t * 1.9)));
  const grip = V(0.12 * Math.sin(t * 0.7), height + crown, 0.12 * Math.sin(t * 0.9));
  return {
    t, tower: { at: grip.clone().add(V(0, -crown, 0).applyQuaternion(turn)), turn },
    body: { at: grip.clone().add(V(0, PERCH[rook.army] + 0.22 - 0.04 * Math.cos(beat - 0.5), -0.10)), turn: about(X, -(24 + 3 * Math.sin(beat)) * RAD) },
    coil: 0, open: 1, hold: 1, beat, power: 1, gaze: V(Math.sin(t * 0.5) * 2, 4.6 + height * 0.6, 6), jaw: 0, trail: 0, curl: 0.55, droop: -0.1,
  };
}

/** The end of the rook: the animal stiffens, then it goes and the stones come down. */
export const DOOM = { stiff: 0.9, gone: 2.3, crumble: 1.55, end: 4.2 };

export function dying(rook, t) {
  const o = resting(Math.min(t, 0.25) + 0.75 * DOOM.stiff * smooth(t / DOOM.stiff));
  const rear = pulse(t, 0.45, 0.4, 0.1, 0.5);
  o.jaw = rear;
  o.nod = -0.45 * rear + 0.38 * smooth((t - 0.75) / 0.5);
  rook.pose(o);
  if (t > DOOM.crumble) rook.crumble(t - DOOM.crumble);
  return { stiff: smooth((t - 0.25) / DOOM.stiff), gone: clamp01((t - 1.30) / (DOOM.gone - 1.30)) };
}
