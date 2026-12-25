// The kings' captures. A king only ever takes a neighbour, so he strikes the ground and lets it do the
// rest: the volcano king splits it and lava swallows the enemy, the ice king tears it open and an icicle
// grows round the enemy. The ground itself is in pieces/fissure.js and pieces/icicle.js.
import { Vector3 } from 'three';
import { clamp01, mix, smooth } from '../duel/tracks.js';
import { Fissure, SPLIT } from '../pieces/fissure.js';
import { FIT, Icicle, SPIRE } from '../pieces/icicle.js';
import { FELL, RISE } from '../pieces/motions/king.js';
import { Human, full, homeYaw } from './fighters.js';
import { paced, Score } from './score.js';

const spot = (v) => ({ x: v.x, z: v.z });
const yawOf = (way) => Math.atan2(way.x, way.z);
/** How far he steps back first, in squares: the blow lands between the two. */
const BACK = { ice: 0.18, volcano: 0.34 };
/** marks: his written movement on the clock of the scene; leave: seconds after the blow until he walks on. */
const PACE = {
  volcano: {
    full: { marks: [[0, 0], [0.02 + FELL.hit, FELL.hit]], leave: 1.96, walk: [0.56, 0.16] },
    fast: { marks: [[0, 0.30], [0.40, FELL.falls - 0.10], [0.56, FELL.hit], [1.16, FELL.stuck], [1.40, FELL.stuck + 0.62]], leave: 0.86, walk: [0.42, 0.08] },
  },
  ice: {
    full: { marks: [[0, 0], [0.02 + RISE.hit, RISE.hit]], leave: 2.02, walk: [0.56, 0.16] },
    fast: { marks: [[0, 0.24], [0.40, RISE.goes - 0.08], [0.55, RISE.hit], [0.72, RISE.high], [1.10, RISE.stays], [1.55, RISE.end - 0.2]], leave: 0.88, walk: [0.42, 0.08] },
  },
};

/** The floor of the board where a slab breaks out of it. */
const tiles = ({ x, z }) => ((Math.floor(x + 4) + Math.floor(4 - z)) % 2 ? 0x9d938f : 0x2d2227);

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

    const back = BACK[army];
    this.clip = attacker.motions[ice ? 'rise' : 'fell']({ back: back / scale });
    const { written, when } = paced(pace.marks, this.clip.end);
    this.hit = when(ice ? RISE.hit : FELL.hit);
    this.leave = this.hit + pace.leave;
    // He goes on from where the movement has brought him by then.
    const walk = pace.walk[0] + pace.walk[1] * this.far;
    this.end = this.leave + walk + (fast ? 0.04 : 0.12);
    const home = homeYaw(attacker.color);
    const clock = clocks.attacker;
    this.score = new Score(attacker).stand(0, 0, spot(from), home, clock)
      .add(0.01, fast ? 0.16 : 0.32, (s) => ({ pose: full(this.clip.at(written(s + 0.01))), ...spot(from), yaw: this.yaw }))
      .run(this.leave, fast ? 0.18 : 0.30, from, to, walk)
      .stand(this.leave + walk - (fast ? 0.14 : 0.24), fast ? 0.16 : 0.30, spot(to), home, clock);
    if (victim instanceof Human) {
      this.stands = new Score(victim).stand(0, 0, spot(at), homeYaw(victim.color), clocks.victim)
        .stand(fast ? 0.04 : 0.14, fast ? 0.16 : 0.42, spot(at), this.face, clocks.victim);
    }

    // Where the sword meets the ground.
    attacker.put(from.x, from.z, this.yaw);
    attacker.set(full(this.clip.at(ice ? RISE.hit : FELL.hit)));
    this.mark = attacker.body.blade(1).setY(0);
    const fit = FIT[victim.type] ?? FIT.p;
    this.high = fit.high;
    this.fill = {
      from: this.mark, to: at, times: this.times, tall: victim.tall, tiles,
      ...(ice ? { fit } : {}),
    };

    // Everything stops for a moment when the sword lands, and once more when the ice stands.
    const { times, hit } = this;
    const stop = (t, hold) => ({ from: t, to: t + 0.010 + hold * 0.05, rate: 0.05, ease: 0.010 });
    this.slow = fast ? [] : ice ? [stop(hit, 0.03), stop(hit + times.runs + times.grows, 0.05)] : [stop(hit, 0.09)];
    this.quick = 2.0;
    const { at: goal } = this;
    this.events = [
      { t: when(ice ? RISE.goes : FELL.falls) - 0.04, kind: 'cleave', quick: fast },
      { t: hit, kind: ice ? 'rime' : 'quake', at: () => this.mark, quick: fast },
      ...(ice ? [
        { t: hit + times.runs, kind: 'spire', at: () => goal, quick: fast },
        { t: hit + times.cracks, kind: 'crack', at: () => goal.clone().setY(this.high * 0.4) },
        { t: hit + mix(times.cracks, times.bursts, 0.6), kind: 'crack', at: () => goal.clone().setY(this.high * 0.6) },
        { t: hit + times.bursts, kind: 'burst', at: () => goal.clone().setY(this.high * 0.45), quick: fast },
      ] : [
        { t: hit + times.bursts, kind: 'erupt', at: () => goal, quick: fast },
        { t: hit + times.shuts[1] - 0.10, kind: 'shut', at: () => goal },
      ]),
    ];
    for (let t = this.leave + 0.24; t < this.end - 0.1; t += 0.28) this.events.push({ t, kind: 'step' });
    this.events.sort((a, b) => a.t - b.t);
  }

  /** Both stand close together: look at them from the side and a little into his face, more so on a narrow screen. */
  view(narrow) {
    return narrow ? { turns: [40, 52, 64], lifts: [18, 26], margin: 0.84, least: 2.2 } : { turns: [56, 66, 76, 88], lifts: [13, 21], margin: 0.92, least: 2.2 };
  }

  /** The neighbours feel the blow, and what comes out of the ground. They tip over a little, and stand as before. */
  tremble({ x, z }, t) {
    const { hit, times, at, mark, ice } = this;
    const second = ice ? times.runs : times.bursts;
    let best = null;
    for (const [where, when, strong] of [[mark, hit, 0.7], [at, hit + second, 1], ...(ice ? [[at, hit + times.bursts, 0.6]] : [])]) {
      const flat = new Vector3(x - where.x, 0, z - where.z);
      const far = flat.length();
      const since = t - when - far * 0.045;
      if (since <= 0 || since > 0.9 || far > 3.4 || far < 0.3) continue;
      const tip = strong * 0.095 * Math.exp(-0.6 * Math.max(0, far - 1)) * Math.exp(-5.5 * since) * Math.sin(Math.min(1, since * 10) * Math.PI / 2) * Math.cos(since * 14);
      if (!best || Math.abs(tip) > Math.abs(best.tip)) best = { way: flat.normalize(), tip };
    }
    return best;
  }

  show(t) {
    const { ground, hit, victim, clocks, ice, times, at, way } = this;
    if (!this.running) {
      this.running = true;
      ground.start(this.fill);
    }
    this.score.show(t);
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
      const lift = 0.11 * ground.grown(s);
      victim.hold(this.clock, {
        way, fear: 0.65 * smooth(caught), jolt: 0.6 * smooth((s - runs * 0.6) / 0.08), sink: -lift, wound: foot,
        spread: after < 0 ? (s > runs ? lift + 0.30 * smooth((s - runs) / (bursts - runs)) : 0) : 3, gone: after < 0 ? 0 : 0.35 + after / (this.fast ? 0.12 : 0.20),
      });
    } else {
      const { falls } = times;
      const b = s - bursts;
      const pace = this.fast ? 0.55 : 1;
      // It staggers as the floor gives way, is thrown up a little, burns from the feet up, and goes under.
      const under = smooth((b - 0.16 * pace) / (falls - bursts + 0.12 * pace));
      victim.hold(this.clock, {
        way, fear: 0.4 * smooth(s / 0.25) * (1 - under), jolt: 0.45 * smooth(s / 0.12) * Math.exp(-3 * s) + 0.9 * smooth(b / 0.1),
        sink: 0.05 * smooth((s - runs) / 0.15) - 0.17 * smooth(b / 0.12) + under * (victim.tall + 0.30), wound: foot,
        spread: b > 0 ? 0.10 + 1.9 * smooth(b / (0.42 * pace)) : 0, gone: 1.05 * clamp01((b - 0.30 * pace) / (falls - bursts)),
      });
    }
  }

  spots(t) {
    const { attacker, victim, at, ice, hit, times, high } = this;
    const now = this.score.at(t);
    const swings = t < hit + (ice ? times.bursts + 0.3 : 0.1);
    const his = { x: now.x - (t < this.leave ? this.way.x * 0.12 : 0), z: now.z - (t < this.leave ? this.way.z * 0.12 : 0), y: 0, h: swings ? 1.86 : attacker.height, r: 0.40 };
    const grown = ice && t > hit - 0.2;
    const other = { x: at.x, z: at.z, y: 0, h: grown ? high - 0.05 : Math.max(victim.tall, 0.9) * (ice ? 1.05 : 1.25), r: 0.52 };
    return t < hit + times.gone * 0.8 ? [his, other] : [his];
  }
}
