// The kings' captures. A king only ever takes a neighbour, so he strikes the ground and lets it do the
// rest: the volcano king tears a rift through the board and lava swallows the enemy, the ice king tears the
// floor open and a colossal icicle shoots up round the enemy. Both are far larger than a square, so he makes
// room first, and whoever stands where it happens sinks away. The ground itself is in pieces/fissure.js and
// pieces/icicle.js.
import { Vector3 } from 'three';
import { clamp01, mix, smooth } from '../duel/tracks.js';
import { COLUMN, Fissure, riftOf, SPLIT, TOWER } from '../pieces/fissure.js';
import { CLEAR, HIGH, Icicle, REACH, SPIRE } from '../pieces/icicle.js';
import { FELL, RISE } from '../pieces/motions/king.js';
import { Human, full, homeYaw } from './fighters.js';
import { paced, Score } from './score.js';

const spot = (v) => ({ x: v.x, z: v.z });
const yawOf = (way) => Math.atan2(way.x, way.z);
/** How far from the victim he strikes, and how far he steps back at least, in squares. */
const ROOM = { ice: 1.80, volcano: 1.60 };
const BACK = { ice: 0.18, volcano: 0.30 };
/** How much room somebody on a square needs, from the middle. */
const BODY = 0.38;
/** marks: his written movement on the clock of the scene; leave: seconds after the blow until he walks on. */
const PACE = {
  volcano: {
    full: { marks: [[0, 0], [0.02 + FELL.hit, FELL.hit]], leave: 2.26, walk: [0.56, 0.16] },
    fast: { marks: [[0, 0.30], [0.40, FELL.falls - 0.10], [0.56, FELL.hit], [1.16, FELL.stuck], [1.40, FELL.stuck + 0.62]], leave: 0.92, walk: [0.42, 0.08] },
  },
  ice: {
    full: { marks: [[0, 0], [0.02 + RISE.hit, RISE.hit]], leave: 2.50, walk: [0.56, 0.16] },
    fast: { marks: [[0, 0.24], [0.40, RISE.goes - 0.08], [0.55, RISE.hit], [0.72, RISE.high], [1.18, RISE.holds], [1.60, RISE.end - 0.2]], leave: 1.00, walk: [0.42, 0.08] },
  },
};

/** The floor where a slab breaks out of it: the squares, the frame, the land. As in core/land.js. */
const tiles = ({ x, z }, color) => {
  const far = Math.max(Math.abs(x), Math.abs(z));
  if (far > 4) return far > 4.91 ? color.setRGB(0.012, 0.012, 0.016) : color.setRGB(0.011, 0.0115, 0.015);
  const hot = Math.floor(4 - z) / 7;
  if ((Math.floor(x + 4) + Math.floor(4 - z)) % 2) color.setRGB(0.25 + 0.07 * hot, 0.275, 0.33 - 0.09 * hot);
  else color.setRGB(0.026 + 0.018 * hot, 0.032 - 0.008 * hot, 0.055 - 0.034 * hot);
  return color.multiplyScalar(0.62);
};

export class Sunder {
  constructor({ attacker, victim, from, at, to, clocks, fast = false, ground = null }) {
    const { army, scale } = attacker;
    const ice = army === 'ice';
    const pace = PACE[army][fast ? 'fast' : 'full'];
    Object.assign(this, { attacker, victim, clocks, fast, ice, from: from.clone(), at: at.clone(), to: to.clone() });
    this.ground = ground ?? (ice ? new Icicle() : new Fissure());
    this.times = (ice ? SPIRE : SPLIT)[fast ? 'fast' : 'full'];
    this.way = at.clone().sub(from).setY(0);
    this.far = this.way.length();
    this.way.normalize();
    this.yaw = yawOf(this.way);
    this.face = this.yaw + Math.PI;
    victim.put(at.x, at.z, victim instanceof Human ? this.face : homeYaw(victim.color));
    victim.from = at.clone();

    // He makes room for what is coming.
    const back = this.back = Math.max(BACK[army], ROOM[army] - this.far);
    this.stand = from.clone().addScaledVector(this.way, -back);
    this.clip = attacker.motions[ice ? 'rise' : 'fell']({ back: back / scale, stays: true });
    const { written, when } = paced(pace.marks, this.clip.end);
    this.hit = when(ice ? RISE.hit : FELL.hit);
    this.leave = this.hit + pace.leave;
    // He goes on from where the movement has brought him by then.
    const walk = pace.walk[0] + pace.walk[1] * (this.far + back);
    this.end = this.leave + walk + (fast ? 0.04 : 0.12);
    const home = homeYaw(attacker.color);
    const clock = clocks.attacker;
    this.score = new Score(attacker).stand(0, 0, spot(from), home, clock)
      .add(0.01, fast ? 0.16 : 0.32, (s) => ({ pose: full(this.clip.at(written(s + 0.01))), ...spot(from), yaw: this.yaw }))
      .run(this.leave, fast ? 0.18 : 0.30, this.stand, to, walk)
      .stand(this.leave + walk - (fast ? 0.14 : 0.24), fast ? 0.16 : 0.30, spot(to), home, clock);
    if (victim instanceof Human) {
      this.stands = new Score(victim).stand(0, 0, spot(at), homeYaw(victim.color), clocks.victim)
        .stand(fast ? 0.04 : 0.14, fast ? 0.16 : 0.42, spot(at), this.face, clocks.victim);
    }
    // The blade grows hot while he heaves it up, and cools in the ground.
    this.forged = ice ? null : { from: when(0.55), to: when(FELL.falls), until: this.hit + this.times.shuts[1] };

    // Where the sword meets the ground.
    attacker.put(from.x, from.z, this.yaw);
    attacker.set(full(this.clip.at(ice ? RISE.hit : FELL.hit)));
    this.mark = attacker.body.blade(1).setY(0);
    this.high = ice ? HIGH : TOWER;
    this.fill = { from: this.mark, to: at, times: this.times, tall: victim.tall, tiles };

    // Everything stops for a moment when the sword lands, and once more when the ice stands.
    const { times, hit } = this;
    const stop = (t, hold) => ({ from: t, to: t + 0.010 + hold * 0.05, rate: 0.05, ease: 0.010 });
    this.slow = fast ? [] : ice ? [stop(hit, 0.03), stop(hit + times.runs + times.grows, 0.07)] : [stop(hit, 0.10)];
    this.quick = 2.05;

    // Whoever stands where it happens goes down just before the blow, and comes back when the ground is whole.
    const clear = hit + (ice ? times.gone - (fast ? 0.18 : 0.42) : times.shuts[1] - (fast ? 0.04 : 0.06));
    const [down, up] = fast ? [0.22, 0.28] : [0.42, 0.62];
    this.clearing = { from: hit - down - 0.05, down, back: Math.min(clear, this.end - up - 0.02), up };

    const { at: goal } = this;
    const { high } = this;
    this.events = [
      { t: when(ice ? RISE.goes : FELL.falls) - 0.04, kind: 'cleave', quick: fast },
      { t: hit, kind: ice ? 'rime' : 'quake', at: () => this.mark.clone(), quick: fast },
      ...(ice ? [
        { t: hit + times.runs, kind: 'spire', at: () => goal, quick: fast },
        { t: hit + times.cracks, kind: 'crack', at: () => goal.clone().setY(high * 0.2), power: 0.8 },
        { t: hit + mix(times.cracks, times.bursts, 0.38), kind: 'crack', at: () => goal.clone().setY(high * 0.35), power: 0.9 },
        { t: hit + mix(times.cracks, times.bursts, 0.70), kind: 'crack', at: () => goal.clone().setY(high * 0.5), power: 1.2 },
        { t: hit + times.bursts, kind: 'burst', at: () => goal.clone().setY(high * 0.30), quick: fast },
        { t: hit + mix(times.bursts, times.gone, 0.50), kind: 'crash', at: () => goal },
      ] : [
        { t: hit + times.bursts, kind: 'erupt', at: () => goal, quick: fast },
        { t: hit + times.shuts[1] - 0.10, kind: 'shut', at: () => goal },
      ]),
    ];
    for (let t = this.leave + 0.24; t < this.end - 0.1; t += 0.28) this.events.push({ t, kind: 'step' });
    this.events.sort((a, b) => a.t - b.t);
  }

  /**
   * On a wide screen from the side; on a narrow one from behind him, past his shoulder, so that he stands small
   * and dark before it. reach: how far from the middle of the board the camera may go, where nothing stands tall.
   */
  view(narrow) {
    const wide = this.ice ? [82, 94, 106, 118] : [70, 82, 94, 106];
    return { turns: narrow ? [128, 138, 148] : wide, lifts: this.ice ? [9] : [13], margin: narrow ? 0.94 : 0.92, least: 2.4, reach: 9.4 };
  }

  /** The camera comes down to look up at what stands there, and rises again: keys [seconds, degrees more]. */
  tilt() {
    const { hit, times, end, ice, fast } = this;
    const soon = fast ? 0.10 : 0.30;
    return ice
      ? [[0, 7], [hit - soon, 3], [hit + times.runs + times.grows + soon * 0.5, -15], [hit + times.cracks, -11], [hit + times.bursts, -8], [hit + mix(times.bursts, times.gone, 0.7), 6], [end, 11]]
      : [[0, 4], [hit - soon, 7], [hit + times.runs * 0.8, 9], [hit + times.bursts + soon, -6], [hit + times.falls, -1], [hit + times.shuts[1], 11], [end, 10]];
  }

  /** Where a place is along the blow: beside it, and ahead of the sword. */
  #along({ x, z }) {
    const { mark, way } = this;
    const [dx, dz] = [x - mark.x, z - mark.z];
    return [dx * way.z - dz * way.x, dx * way.x + dz * way.z];
  }

  /** Would a piece here stand in the effect? Then it goes away for a while. */
  touches({ x, z }) {
    if (this.ice) return Math.hypot(x - this.at.x, z - this.at.z) < REACH + BODY - 0.12;
    this.rift ??= riftOf(this.mark.distanceTo(this.at));
    const [beside, ahead] = this.#along({ x, z });
    return Math.hypot(beside, ahead - this.mark.distanceTo(this.at)) < COLUMN + 0.55 + BODY || this.rift.away(beside, ahead) < BODY + 0.20;
  }

  /** Behind him, where he steps back, nobody can stay. */
  crosses({ x, z }) {
    const { from, way, back } = this;
    const [dx, dz] = [x - from.x, z - from.z];
    const k = Math.min(0, Math.max(-back - 0.12, dx * way.x + dz * way.z));
    return Math.hypot(dx - way.x * k, dz - way.z * k) < 0.66;
  }

  /** Those who stay feel the blow, and what comes out of the ground. They tip over a little, and stand as before. */
  tremble({ x, z }, t) {
    const { hit, times, at, mark, ice } = this;
    const second = ice ? times.runs : times.bursts;
    let best = null;
    for (const [where, when, strong] of [[mark, hit, 0.8], [at, hit + second, 1.2], ...(ice ? [[at, hit + times.bursts, 0.9]] : [])]) {
      const flat = new Vector3(x - where.x, 0, z - where.z);
      const far = flat.length();
      const since = t - when - far * 0.045;
      if (since <= 0 || since > 0.9 || far > 5.2 || far < 0.3) continue;
      const tip = strong * 0.095 * Math.exp(-0.42 * Math.max(0, far - 1)) * Math.exp(-5.5 * since) * Math.sin(Math.min(1, since * 10) * Math.PI / 2) * Math.cos(since * 14);
      if (!best || Math.abs(tip) > Math.abs(best.tip)) best = { way: flat.normalize(), tip };
    }
    return best;
  }

  show(t) {
    const { ground, hit, victim, clocks, ice, times, at, way, attacker, forged } = this;
    if (!this.running) {
      this.running = true;
      ground.start(this.fill);
    }
    this.score.show(t);
    if (forged) attacker.body.forge?.(smooth((t - forged.from) / (forged.to - forged.from)) * (1 - smooth((t - hit - 0.5) / (forged.until - hit - 0.5))));
    const s = t - hit;
    ground.show(s);
    if (s < 0) {
      this.clock = clocks.victim();
      if (this.stands) this.stands.show(t);
      else {
        victim.put(at.x, at.z);
        victim.idle(this.clock);
      }
      return;
    }
    this.clock ??= clocks.victim();
    victim.put(at.x, at.z, this.face);
    const { runs, bursts } = times;
    const foot = this.foot ??= new Vector3();
    foot.copy(at);
    if (ice) {
      // Caught as it looks up, and lifted with the ice. Its own colours stay; only frost creeps up the legs.
      const caught = clamp01(s / runs);
      const after = s - bursts;
      const lift = 0.14 * ground.grown(s);
      victim.hold(this.clock, {
        way, fear: 0.65 * smooth(caught), jolt: 0.6 * smooth((s - runs * 0.6) / 0.08), sink: -lift, wound: foot,
        spread: after < 0 ? (s > runs ? lift + 0.30 * smooth((s - runs) / (bursts - runs)) : 0) : 3, gone: after < 0 ? 0 : 0.35 + after / (this.fast ? 0.12 : 0.20),
      });
    } else {
      const { opens, falls } = times;
      const b = s - bursts;
      const pace = this.fast ? 0.5 : 1;
      // The floor goes from under it and it sinks to its knees, then the lava throws it up, burns it from the
      // feet and takes it down.
      const reached = runs * 0.35;
      const under = smooth((b - 0.22 * pace) / (0.42 * pace));
      victim.hold(this.clock, {
        way, fear: 0.5 * smooth(s / 0.25) * (1 - under), jolt: 0.6 * smooth((s - reached) / 0.10) * Math.exp(-3 * Math.max(0, s - reached)) + 0.9 * smooth(b / 0.1),
        sink: 0.20 * victim.tall * smooth((s - reached) / (opens - reached)) - 0.45 * smooth(b / (0.16 * pace)) + under * (victim.tall + 0.70), wound: foot,
        spread: b > -0.1 ? 0.10 + 1.9 * smooth((b + 0.1) / (0.42 * pace)) : 0, gone: 1.05 * clamp01((b - 0.30 * pace) / ((falls - bursts) * 0.6)),
      });
    }
  }

  spots(t) {
    const { attacker, victim, at, ice, hit, times, way, back, leave, mark, fast } = this;
    const now = this.score.at(t);
    const s = t - hit;
    const soon = fast ? 0.06 : 0.16;
    const away = t < leave ? back * smooth(t / (fast ? 0.35 : 0.9)) : 0;
    const swings = s < (ice ? times.bursts + 0.3 : 0.1);
    const out = [{ x: now.x - way.x * away, z: now.z - way.z * away, y: 0, h: swings && t > (fast ? 0 : 0.5) ? (ice && s > -0.1 ? 2.05 : 1.86) : attacker.height, r: 0.40 }];
    if (s < times.gone * 0.8) out.push({ x: at.x, z: at.z, y: 0, h: Math.max(victim.tall, 0.9), r: 0.52 });
    if (ice) {
      if (s > -soon && s < times.bursts + soon * 0.5) out.push({ x: at.x, z: at.z, y: 0, h: HIGH, r: CLEAR });
      // It comes down again from its whole height.
      else if (s > 0 && s < times.gone * 0.86) out.push({ x: at.x, z: at.z, y: 0, h: mix(HIGH * 0.95, 1.5, smooth((s - times.bursts - 0.1) / (fast ? 0.25 : 0.55))), r: 1.6 });
      return out;
    }
    // As far as the rift goes.
    if (s > -soon && s < times.shuts[0]) {
      const end = mark.clone().addScaledVector(way, mark.distanceTo(at) + 3.0);
      out.push({ x: end.x, z: end.z, y: 0, h: 0.1, r: 0.25 });
    }
    if (s > times.opens - soon && s < mix(times.bursts, times.falls, 0.70)) out.push({ x: at.x, z: at.z, y: 0, h: TOWER * 1.14, r: COLUMN + 0.12 });
    else if (s > 0 && s < times.shuts[1]) out.push({ x: at.x, z: at.z, y: 0, h: 1.4, r: 1.1 });
    return out;
  }
}
