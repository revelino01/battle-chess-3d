// The bishop's capture: his ring opens a circle in the sky, and a meteor falls through it.
// The meteor itself is in pieces/meteor.js; here is who stands where, and what the camera needs.
import { Vector3 } from 'three';
import { clamp01, mix, smooth } from '../duel/tracks.js';
import { HIGH, Meteor, THICK, TIMES, WIDE } from '../pieces/meteor.js';
import { CAST } from '../pieces/motions/bishop.js';
import { Human, full, homeYaw } from './fighters.js';
import { Score, turnTo } from './score.js';

/** He walks up to this distance, in squares, so that both can be seen well. */
const NEAR = 2.7;
/** From the hand to the middle of the ring over the staff, in metres of the model. */
const RING = 0.93;
/** skip: where in his movement he begins; leave: when he walks on, after the blow. */
const PACE = {
  full: { skip: 0.22, turn: 0.30, lead: 0.76, leave: 1.10, times: TIMES.full, run: 0.13, walk: [0.54, 0.15] },
  fast: { skip: 0.58, turn: 0.18, lead: 0.26, leave: 0.42, times: TIMES.fast, run: 0.07, walk: [0.38, 0.08] },
};
/** How steeply it falls, in degrees; on a narrow screen there is more room above than beside. */
const STEEP = { wide: 54, narrow: 58 };

const spot = (v) => ({ x: v.x, z: v.z });
const yawOf = (way) => Math.atan2(way.x, way.z);

export class Summon {
  constructor({ attacker, victim, from, at, to, clocks, fast = false, meteor = null }) {
    const pace = fast ? PACE.fast : PACE.full;
    const { times } = pace;
    Object.assign(this, { attacker, victim, clocks, fast, times });
    this.at = at.clone();
    this.meteor = meteor ?? new Meteor(attacker.army);
    this.way = at.clone().sub(from).setY(0);
    const far = this.way.length();
    this.way.normalize();
    this.yaw = yawOf(this.way);

    // Where he stands, and when everything happens.
    const stand = Math.min(far, NEAR);
    const spotNow = at.clone().addScaledVector(this.way, -stand);
    const gap = far - stand;
    const run = gap < 0.03 ? 0 : fast ? 0.10 + pace.run * gap : Math.min(1.0, 0.26 + pace.run * gap);
    const begin = run ? Math.max(0, run - 0.14) : 0.02;
    this.stand = spotNow;
    this.cast = begin + pace.lead;
    this.hit = this.cast + times.hit;
    this.breaks = times.burst - times.hit;
    this.leave = this.hit + pace.leave;
    const last = stand + at.distanceTo(to);
    const walk = pace.walk[0] + pace.walk[1] * last;
    this.end = this.leave + walk + (fast ? 0.04 : 0.10);
    const home = homeYaw(attacker.color);
    const { attack } = attacker.motions;
    // His movement, stretched so that staff and stone land when they should.
    const marks = [[0, pace.skip], [pace.lead, CAST], [pace.lead + times.hit, CAST + TIMES.full.hit], [pace.lead + times.hit + pace.leave, CAST + TIMES.full.hit + 1.10]];
    const written = (s) => {
      let i = 0;
      while (i < marks.length - 2 && s > marks[i + 1][0]) i++;
      const [[a, u], [b, v]] = [marks[i], marks[i + 1]];
      return Math.min(attack.end, u + (s - a) * (v - u) / (b - a));
    };
    this.score = new Score(attacker).stand(0, 0, spot(from), home, clocks.attacker);
    if (run) this.score.run(0, 0.16, from, spotNow, run);
    this.score.add(begin, pace.turn, (s) => ({ pose: full(attack.at(written(s))), ...spot(spotNow), yaw: this.yaw }))
      .run(this.leave, fast ? 0.16 : 0.26, spotNow, to, walk).stand(this.leave + walk - (fast ? 0.14 : 0.24), fast ? 0.16 : 0.30, spot(to), home, clocks.attacker);

    // Slow for a moment while it hangs over the victim, then all the faster.
    this.slow = [{ from: this.hit - 0.30, to: this.hit - 0.16, rate: 0.28 }];
    /** How long the viewer watches in fast mode. */
    this.quick = 2.05;

    victim.put(at.x, at.z, homeYaw(victim.color));
    victim.from = at.clone();
    this.sight = this.cast + times.draw[0]; // when the victim sees what is coming
    this.aim(this.yaw + 2.0, false);
    this.start = { target: this.at, times };

    const { rise, draw, breach, burst, home: back } = times;
    this.events = [{ t: this.cast - pace.lead * 0.9, kind: 'gather' }, { t: this.cast - 0.16, kind: 'swing', rate: 0.75 }, { t: this.cast, kind: 'summon', quick: fast },
      { t: this.cast + breach, kind: 'breach', quick: fast }, { t: this.hit, kind: 'meteor', at: () => this.at.clone() },
      { t: this.cast + burst, kind: 'shatter', at: () => this.at.clone().setY(victim.tall * 0.5) }, { t: this.cast + back[1], kind: 'home', at: () => attacker.body?.ring?.at }];
    if (!fast) this.events.push({ t: this.cast + mix(rise[1], draw[1], 0.5), kind: 'seal' });
    for (let t = 0.16; t < run; t += 0.22) this.events.push({ t, kind: 'step' });
    for (let t = this.leave + 0.2; t < this.end - 0.1; t += 0.24) this.events.push({ t, kind: 'step' });
    this.events.sort((a, b) => a.t - b.t);
  }

  /** Which sides the camera may take: from behind the bishop, so that the sky is over the victim. */
  view(narrow) {
    return narrow ? { turns: [146, 157], lifts: [11, 17], margin: 0.92, least: 3.0 } : { turns: [104, 120, 134], lifts: [11, 17], margin: 0.86, least: 3.0 };
  }

  /**
   * The camera looks from `angle`. The meteor comes from beyond the victim, as seen by the bishop, and
   * from the far side, as seen by the camera: so its circle shows its face and its path runs across the picture.
   */
  aim(angle, narrow) {
    const side = Math.sign(turnTo(this.yaw, angle, 1) - this.yaw) || 1;
    const aside = turnTo(this.yaw, angle + Math.PI, 1) - this.yaw; // straight away from the camera, seen from the way of the bishop
    const flat = this.yaw + (aside + side * (narrow ? 0.42 : 0.80));
    // Never nearer to the bishop than square across his way.
    const off = Math.max(-1.25, Math.min(1.25, turnTo(this.yaw, flat, 1) - this.yaw));
    this.sky = new Vector3(Math.sin(this.yaw + off), 0, Math.cos(this.yaw + off));
    this.steep = narrow ? STEEP.narrow : STEEP.wide;
    this.high = this.at.clone().addScaledVector(this.sky, HIGH * Math.cos(this.steep * Math.PI / 180)).setY(HIGH * Math.sin(this.steep * Math.PI / 180));
    // The victim turns half way from the camera to the sky, so that its face is seen.
    const face = turnTo(angle, yawOf(this.sky), 0.36);
    const { victim, clocks, at } = this;
    if (victim instanceof Human) {
      const turned = turnTo(homeYaw(victim.color), this.yaw + Math.PI, 0.8);
      this.fear = new Score(victim).stand(0, 0, spot(at), homeYaw(victim.color), clocks.victim).stand(this.cast * 0.3, this.cast * 0.5, spot(at), turned, clocks.victim)
        .add(this.sight, this.fast ? 0.16 : 0.42, () => ({ pose: victim.dread(clocks.victim(), 1), ...spot(at), yaw: face }));
      this.face = face;
    }
    if (this.running) this.meteor.aim(this.sky, this.steep);
  }

  /** Does a piece on the board stand where the meteor flies? */
  crosses({ x, z, h }) {
    const flat = new Vector3(x - this.at.x, 0, z - this.at.z);
    const out = flat.dot(this.sky);
    if (out < 0.1) return false;
    const beside = flat.addScaledVector(this.sky, -out).length();
    return beside < THICK[this.attacker.army] + 0.32 && (out - 0.35) * Math.tan(this.steep * Math.PI / 180) < h + THICK[this.attacker.army];
  }

  show(t) {
    const { attacker, victim, meteor, clocks } = this;
    const s = t - this.cast;
    this.score.show(t);
    if (s >= 0) {
      if (!this.running) {
        this.running = true;
        meteor.start({ ...this.start, way: this.sky, steep: this.steep });
      }
      attacker.body.loose = meteor.show(s, attacker.body.ring);
    }
    const after = t - this.hit;
    if (after < 0) {
      this.last = clocks.victim();
      if (this.fear) this.fear.show(t);
      else {
        victim.put(this.at.x, this.at.z);
        victim.idle(this.last);
        const k = smooth((t - this.sight) / (this.fast ? 0.2 : 0.5));
        if (k > 0) victim.dread(this.last, k);
      }
      return;
    }
    // Whatever it was doing, it does no more.
    this.last ??= clocks.victim();
    if (after > this.breaks + 1.2) { victim.vanish?.(1); return; }
    victim.put(this.at.x, this.at.z, this.face);
    victim.smite(after, { breaks: this.breaks, pace: this.fast ? 0.5 : 1 }, this.last);
  }

  /** The neighbours feel it: how far a piece at (x, z) tips over, and which way. Null when it stands still. */
  tremble({ x, z }, t) {
    const after = t - this.hit;
    const flat = new Vector3(x - this.at.x, 0, z - this.at.z);
    const far = flat.length();
    const since = after - far * 0.05;
    if (since <= 0 || since > 0.9 || far > 3.2 || far < 0.3) return null;
    return { way: flat.normalize(), tip: 0.085 * Math.exp(-0.55 * (far - 1)) * Math.exp(-5.5 * since) * Math.sin(Math.min(1, since * 9) * Math.PI / 2) * Math.cos(since * 13) };
  }

  /** Where the middle of his ring is while the staff holds it, from his pose alone. */
  #ring({ pose, x, z, yaw }) {
    const { scale } = this.attacker;
    const long = Math.hypot(...pose.blade);
    const [a, b, c] = pose.blade.map((v, i) => (pose.sword[i] + v / long * RING) * scale);
    return { x: x + a * Math.cos(yaw) + c * Math.sin(yaw), y: b - 0.20, z: z - a * Math.sin(yaw) + c * Math.cos(yaw), h: 0.40, r: 0.20 };
  }

  spots(t) {
    const { times, at, high } = this;
    const s = t - this.cast;
    const now = this.score.at(t);
    const out = [{ x: now.x, z: now.z, y: 0, h: this.attacker.tall, r: 0.30 }];
    if (s < times.rise[0] || s > times.home[1] - 0.12 || s < 0.2 * times.rise[1] || s > mix(times.home[0], times.home[1], 0.6)) out.push(this.#ring(now));
    if (s < times.burst) out.push({ x: at.x, z: at.z, y: 0, h: this.victim.height, r: 0.42 });
    // The sky opens, then the camera comes down with the meteor.
    const { breach, hit, draw } = times;
    if (s > draw[0] - 0.1 && s < breach + (hit - breach) * 0.36) {
      const left = new Vector3().crossVectors(this.sky, new Vector3(0, 1, 0)).multiplyScalar(WIDE);
      const top = WIDE * Math.cos(this.steep * Math.PI / 180);
      for (const k of [-1.12, 1.12]) out.push({ x: high.x + left.x * k, z: high.z + left.z * k, y: high.y, h: 0.01, r: 0.05 });
      out.push({ x: high.x, z: high.z, y: high.y - top, h: 2 * top, r: 0.05 });
    } else if (s >= breach && s < hit) {
      const p = at.clone().lerp(high, 1 - clamp01((s - breach) / (hit - breach)) ** 1.6);
      out.push({ x: p.x, z: p.z, y: p.y, h: 0.5, r: 0.4 });
    } else if (s >= hit && s < times.burst) out.push({ x: at.x, z: at.z, y: 0, h: 1.35, r: 0.90 });
    else if (s >= times.burst && s < times.home[1]) out.push({ x: at.x, z: at.z, y: 0, h: 0.8, r: 0.75 });
    return out;
  }
}
