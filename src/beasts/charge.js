// The knight's capture: he rears, lowers the lance, gallops, strikes, rides through and
// comes round in a full circle to stand on the square he has taken.
import { Clock, clamp01, mix, pulse, smooth } from '../duel/tracks.js';
import { LEGS, Path, Ride } from './gait.js';
import { SQUARE, V, Y, about } from './rig.js';

const CIRCLE = 9.6; // metres round
const CHEST = 1.36; // where a pawn is hit
const ALWAYS = { x: 0, z: 0, yaw: 0, lift: 0, pitch: 0, roll: 0, flex: 0, reach: 0, bob: 0, run: 0, walk: 0, v: 0, phase: 0 };

const planted = (rig) => Object.fromEntries(LEGS.map((l) => [l, { x: rig.homes[l][0], z: rig.homes[l][1], yaw: 0, lift: 0, pitch: 0, load: 0, down: true }]));

/** Standing on his square. */
export function standing(rig, t) {
  const shift = Math.sin(t * 0.41);
  const body = { ...ALWAYS, x: 0.012 * shift, roll: 0.008 * shift, lift: 0.004 * Math.sin(t * 1.35) - 0.006 };
  return { t, body, hooves: planted(rig), neck: { turn: 0.10 * Math.sin(t * 0.23), bend: 0.02 * Math.sin(t * 0.31) }, lance: { level: 0 }, rider: { lean: 0.01 } };
}

export class Charge {
  /**
   * dx, dz: where to, in squares, in the knight's own space. room: how many metres are free
   * behind the target; side: which way the circle goes. loop: whether he rides a circle at all,
   * or stops on the square. mark: how high the lance strikes; front: from the middle of the
   * target to what the lance meets; square: metres of the model for a square of the board.
   */
  constructor(rig, dx, dz, { fast = false, room = 9, side = 1, loop: round = !fast, mark = CHEST, front = 0.12, square = SQUARE } = {}) {
    this.rig = rig;
    this.fast = fast;
    this.goal = V(dx * square, 0, dz * square);
    this.heading = Math.atan2(dx, dz);
    const far = this.goal.length();
    const wait = fast ? 0.10 : 1.02;
    let pieces = [{ length: far }];
    const top = 8.6 + 1.6 * smooth((far - 12) / 6); // a long run is a fast one
    let most = () => top;
    if (round) {
      const bend = { length: CIRCLE, turn: side * Math.PI * 2 };
      const loop = new Path([bend]);
      const slip = loop.spots[loop.spots.length - 1].z; // a circle with soft ends does not quite close
      const ahead = Math.max(...loop.spots.map((p) => p.z)) + 1.0;
      const start = Math.max(0.5, Math.min(far - slip - 0.25, far + room - ahead));
      pieces = [{ length: start }, bend, { length: Math.max(0.05, far - start - slip) }];
      const [a, b] = [start + CIRCLE * 0.22, start + CIRCLE * 0.86];
      most = (s) => (s < a ? top : s < b ? 4.3 : 3.2);
    }
    this.ride = new Ride(new Path(pieces), most, rig.homes, { wait, push: 9.5, brake: round ? 9 : 15 });
    this.turn = about(Y, this.heading);
    // The blow falls when the point of the lance reaches the target.
    this.mark = V(0, mark, far - front);
    const reach = rig.lanceTip;
    let hit = this.ride.when(Math.max(0.05, far - reach - 0.18 - front));
    for (let i = 0; i < 60; i++) {
      this.at = { hit: 1e9 };
      rig.pose(this.state(hit, 0, true));
      const gap = rig.p.lance.distanceTo(this.mark) - reach;
      if (Math.abs(gap) < 0.002) break;
      hit += Math.max(-0.05, Math.min(0.05, gap / Math.max(2.0, this.ride.at(hit).v)));
    }
    this.at = { rear: 0.12, go: wait, lift: mix(0, hit, 0.4), drop: mix(0, hit, 0.75), hit, end: Math.max(this.ride.end, hit + 0.9) + (fast ? 0.05 : 0.25) };
    this.slow = fast ? [] : [{ from: hit - 0.10, to: hit + 0.15, rate: 0.24 }];
    this.rate = fast ? Math.max(0.7, this.at.end / 2.0) : 1;
  }

  clock() {
    const clock = new Clock(this.slow);
    if (this.fast) clock.rateAt = () => this.rate;
    return clock;
  }

  get duration() {
    return this.fast ? this.at.end / this.rate : this.clock().duration(this.at.end);
  }

  /** Everything the knight needs for one moment, still facing along z. */
  state(t, idle = t, aiming = false) {
    const { ride, at, fast, rig } = this;
    const body = ride.body(t);
    const rear = fast ? 0 : pulse(t, 0.55, 0.42, 0.06, 0.40);
    const hooves = Object.fromEntries(LEGS.map((l) => [l, ride.hoof(l, t)]));
    for (const l of ['fl', 'fr']) hooves[l].tuck = smooth((rear - (l === 'fl' ? 0.04 : 0.12)) * 2.2);
    const stop = ride.end;
    const lower = fast ? smooth((t + 0.12) / 0.32) : smooth((t - 0.50) / 0.62);
    const after = t - at.hit;
    const kick = aiming ? 0 : after < 0 ? 0 : after < 0.13 ? smooth(after / 0.13) : 1 - smooth((after - 0.13) / 0.45);
    const level = aiming ? 1 : lower * (1 - smooth((after - 0.30) / 0.75));
    const brace = pulse(t, at.hit, 0.35, 0.10, 0.45);
    const still = standing(rig, idle);
    const rest = clamp01(1 - body.v / 0.8) * (t < 1 ? 1 : smooth((t - stop + 0.5) / 0.5));
    return {
      t: idle, hooves, rear,
      body: { ...body, x: body.x + still.body.x * rest, roll: body.roll + still.body.roll * rest, lift: body.lift + still.body.lift * rest - 0.02 * brace },
      neck: { turn: 0.55 * body.bend * clamp01(body.v / 3) * 0.6 + still.neck.turn * rest, bend: still.neck.bend * rest + 0.10 * brace },
      jaw: rear, pinned: Math.max(rear * 0.6, brace),
      lance: { level, at: after < 0.02 || aiming ? this.mark : null, kick },
      rider: { lean: 0.01 + 0.30 * body.run * lower * (after < 0.4 ? 1 : 0.4) + 0.12 * rear - 0.34 * kick, twist: (0.16 * lower + 0.22 * kick) * (1 - smooth((after - 0.3) / 0.5)) + body.bend * 0.25, look: after < 0.05 && lower > 0.5 && !aiming ? this.mark.clone().setY(1.6) : null },
    };
  }

  get events() {
    const { at, ride, fast } = this;
    const list = ride.beats.map((b) => ({ ...b, at: V(b.x, 0, b.z).applyQuaternion(this.turn) }));
    if (!fast) list.push({ t: at.rear, kind: 'snort' }, { t: 0.93, kind: 'land' });
    list.push({ t: fast ? 0.02 : 0.70, kind: 'lower' }, { t: at.hit, kind: 'strike' });
    return list.sort((a, b) => a.t - b.t);
  }
}

/** Show a moment of a ride, turned into its direction. */
export function show(rig, plan, t, idle) {
  rig.pose(plan.state(t, idle));
  if (!plan.heading) return;
  for (const n of Object.keys(rig.bones)) {
    if (n === 'root') continue;
    rig.p[n].applyQuaternion(plan.turn);
    rig.q[n].premultiply(plan.turn);
  }
}

/** Riding in a circle: some rounds at a walk, then a canter, then a walk again. */
export class Round {
  constructor(rig) {
    const bend = { length: 13.2, turn: Math.PI * 2 };
    const path = new Path(Array.from({ length: 6 }, () => bend));
    const most = (s) => (s % 26.4 < 8 ? 1.55 : s % 26.4 < 23 ? 5.0 : 1.55);
    this.ride = new Ride(path, most, rig.homes, { push: 2.6, brake: 3.0 });
    this.length = this.ride.arrive - 0.5;
    this.rig = rig;
    this.events = this.ride.beats;
    // The circle lies round the middle of his square.
    const round = path.spots.slice(0, Math.floor(path.spots.length / 6));
    this.middle = round.reduce((sum, s) => sum.add(V(s.x, 0, s.z)), V()).divideScalar(round.length);
  }

  show(t) {
    this.rig.pose(this.state(t));
    for (const n of Object.keys(this.rig.bones)) if (n !== 'root') this.rig.p[n].sub(this.middle);
  }

  state(t) {
    const now = t % this.length;
    const body = this.ride.body(now);
    return {
      t, body, hooves: Object.fromEntries(LEGS.map((l) => [l, this.ride.hoof(l, now)])),
      neck: { turn: body.bend * 0.30, bend: 0 }, lance: { level: 0 }, rider: { lean: 0.02 + 0.10 * body.run, twist: body.bend * 0.2 },
    };
  }
}

export const FALL = { stiff: 1.15, gone: 2.5, crumble: 99, end: 2.9 };

/** The end of the knight: the horse goes down on its knees and both turn to ice or ash. */
export function falling(rig, t) {
  const now = Math.min(t, FALL.stiff + 0.1);
  const o = standing(rig, 0.4);
  const sink = smooth((now - 0.12) / 0.85);
  const toss = pulse(now, 0.20, 0.18, 0.02, 0.25);
  o.body = { ...o.body, lift: -0.34 * sink, pitch: 0.26 * sink - 0.10 * toss, roll: 0.05 * sink, v: 0 };
  o.body.z += 0.02 * sink;
  for (const l of ['fl', 'fr']) o.hooves[l] = { ...o.hooves[l], pitch: 0.95 * sink, z: o.hooves[l].z - (l === 'fl' ? 0.16 : 0.07) * sink };
  o.neck = { turn: 0.12 * sink, bend: 0.34 * sink - 0.30 * toss, nod: 0.12 * sink };
  o.rider = { lean: 0.30 * sink - 0.22 * toss, slump: 0.45 * sink, twist: -0.12 * sink };
  o.lance = { level: 0.30 * sink, droop: sink * 0.6 };
  rig.pose(o);
  return { stiff: smooth((t - 0.45) / (FALL.stiff - 0.45)), gone: clamp01((t - 1.35) / (FALL.gone - 1.35)) };
}
