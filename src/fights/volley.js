// The queens' captures. Both shoot from their own square, however far the enemy stands, and glide to
// its square afterwards. The ice queen looses one arrow after a long, perfect draw; the volcano queen
// empties her crossbow in one sweep. The shots themselves are in pieces/quiver.js.
import { Vector3 } from 'three';
import { mix, smooth } from '../duel/tracks.js';
import { SHOT } from '../pieces/motions/longbow.js';
import { BOLTS } from '../pieces/motions/crossbow.js';
import { leaves as leavesOf, Quiver } from '../pieces/quiver.js';
import { Human, full, homeYaw } from './fighters.js';
import { paced, Score } from './score.js';

const spot = (v) => ({ x: v.x, z: v.z });
const yawOf = (way) => Math.atan2(way.x, way.z);
/** How far she steps back first when the enemy stands next to her, in squares. */
const BACK = 0.20;
/** From here on, in squares, the camera cuts once from her to the enemy: on a wide screen and on a narrow one. */
const CUT = { wide: 3.3, narrow: 1.7 };

/**
 * marks: [scene time, time in her written movement]; flight(far): seconds in the air; breaks: from the
 * last hit until the victim falls apart, and gone: until nothing is left; leave: until she glides on.
 */
const PACE = {
  ice: {
    full: { marks: [[0, 0], [SHOT.loose, SHOT.loose]], flight: (far) => 0.15 + 0.044 * far, breaks: 0.86, gone: 1.36, leave: 1.02, walk: [0.60, 0.115] },
    fast: { marks: [[0, 0.24], [0.52, SHOT.drawn], [0.74, SHOT.loose]], flight: (far) => 0.10 + 0.024 * far, breaks: 0.42, gone: 0.72, leave: 0.44, walk: [0.46, 0.06] },
  },
  volcano: {
    full: { marks: [[0, 0], [BOLTS[0] + 0.24, BOLTS[0]]], flight: (far) => 0.10 + 0.066 * far, breaks: 0.50, gone: 1.30, leave: 1.36, walk: [0.60, 0.125] },
    fast: { marks: [[0, 0.16], [0.30, BOLTS[0]], [0.86, BOLTS[5]]], flight: (far) => 0.07 + 0.026 * far, breaks: 0.22, gone: 0.72, leave: 0.50, walk: [0.46, 0.06] },
  },
};
/** Where the bolts land round the breast: aside and up, in squares. */
const SPREAD = [[-0.07, 0.10], [0.08, 0.02], [-0.02, -0.12], [0.06, 0.15], [-0.08, -0.03], [0, 0.03]];

export class Volley {
  constructor({ attacker, victim, from, at, to, clocks, fast = false, quiver = null }) {
    const { army, scale } = attacker;
    const ice = army === 'ice';
    const pace = PACE[army][fast ? 'fast' : 'full'];
    Object.assign(this, { attacker, victim, clocks, fast, ice, from: from.clone(), at: at.clone(), to: to.clone() });
    this.quiver = quiver ?? new Quiver(army);
    this.way = at.clone().sub(from).setY(0);
    const far = this.way.length();
    this.far = far;
    this.way.normalize();
    this.yaw = yawOf(this.way);
    this.side = new Vector3(this.way.z, 0, -this.way.x);

    // The victim turns to her, and she takes aim at its breast.
    this.face = this.yaw + Math.PI;
    victim.put(at.x, at.z, victim instanceof Human ? this.face : homeYaw(victim.color));
    victim.from = at.clone();
    victim.idle(clocks.victim());
    const aim = victim.target(from);
    const back = far < 1.6 ? BACK : 0;
    const o = { far: aim.clone().sub(from).setY(0).length() / scale, high: aim.y / scale, back: back / scale };
    const { shot, volley } = attacker.motions;
    this.clip = ice ? shot(o) : volley(o);

    // Her written movement, quicker in fast mode.
    const { written, when } = paced(pace.marks, this.clip.end);
    const flight = pace.flight(far);
    const leaves = (ice ? [SHOT.loose] : BOLTS).map(when);
    this.first = leaves[0] + flight;
    this.last = leaves[leaves.length - 1] + flight;
    this.hit = this.last;
    this.breaks = this.last + pace.breaks;
    this.gone = this.last + pace.gone;
    this.leave = this.last + pace.leave;
    const walk = pace.walk[0] + pace.walk[1] * from.distanceTo(to);
    this.end = this.leave + walk + (fast ? 0.04 : 0.12);
    const home = homeYaw(attacker.color);
    const clock = clocks.attacker;
    this.score = new Score(attacker).stand(0, 0, spot(from), home, clock)
      .add(0.01, fast ? 0.16 : 0.30, (s) => ({ pose: full(this.clip.at(written(s))), ...spot(from), yaw: this.yaw }))
      .run(this.leave, fast ? 0.18 : 0.34, from.clone().addScaledVector(this.way, -back * (ice && !fast ? 1 : 0.6)), to, walk)
      .stand(this.leave + walk - (fast ? 0.14 : 0.24), fast ? 0.16 : 0.30, spot(to), home, clock);
    if (victim instanceof Human) {
      this.stands = new Score(victim).stand(0, 0, spot(at), homeYaw(victim.color), clocks.victim)
        .stand(fast ? 0.04 : 0.16, fast ? 0.16 : 0.44, spot(at), this.face, clocks.victim);
    }

    // Where every shot begins: read it off her hands at the moment it leaves.
    const { body } = attacker;
    attacker.put(from.x, from.z, this.yaw);
    this.bases = ice ? [new Vector3()] : SPREAD.map(([x, y]) => this.side.clone().multiplyScalar(x * Math.min(1, victim.tall)).setY(y * victim.tall));
    const shots = leaves.map((t, i) => {
      attacker.set(full(this.clip.at(written(t - 0.011))));
      const { from: start, way, tail, long = i === leaves.length - 1 ? 0.42 : 0.32 } = leavesOf(body, attacker.group.matrixWorld);
      if (tail) this.nock = { tail, tip: start.clone() };
      const sink = ice ? 0.10 : 0.05; // the point goes in
      return { t, land: t + flight, long, wide: ice ? 1.25 : i === leaves.length - 1 ? 1.5 : 1.25, from: start, way, to: aim.clone().add(this.bases[i]).addScaledVector(this.way, sink), sink };
    });
    this.shots = shots;
    this.fill = {
      shots, victim: { foot: at.clone(), tall: victim.tall, breaks: this.breaks, gone: this.gone },
      drift: victim instanceof Human ? this.way.clone().multiplyScalar(0.12) : new Vector3(),
      draw: ice ? { ...this.nock, from: when(SHOT.raised + 0.25), to: when(SHOT.loose) } : null,
    };

    this.slow = fast ? [] : ice ? [{ from: this.last - 0.02, to: this.last + 0.05, rate: 0.35 }] : [{ from: this.last - 0.05, to: this.last + 0.07, rate: 0.35 }];
    this.quick = 2.0;
    const mark = (i) => () => this.quiver.shots[i]?.to ?? aim;
    this.events = [];
    if (ice) {
      this.events.push({ t: when(SHOT.raised - 0.05), kind: 'bow-draw', quick: fast }, { t: leaves[0], kind: 'bow-loose', at: () => shots[0].from }, { t: this.last, kind: 'bow-hit', at: mark(0) },
        { t: this.last + 0.05, kind: 'bow-freeze', at: () => this.at }, { t: this.breaks, kind: 'bow-break', at: () => this.at.clone().setY(victim.tall * 0.5) });
    } else {
      this.events.push({ t: when(0.20), kind: 'swing', rate: 0.8 });
      leaves.forEach((t, i) => {
        this.events.push({ t, kind: 'bolt-loose', last: i === 5, n: i, at: () => shots[i].from }, { t: t + flight, kind: 'bolt-hit', last: i === 5, n: i, at: mark(i) });
      });
      this.events.push({ t: this.last + 0.02, kind: 'bolt-fire', at: () => this.at.clone().setY(victim.tall * 0.5) }, { t: this.breaks + 0.35, kind: 'bolt-ash', at: () => this.at });
    }
    for (let t = this.leave + 0.26; t < this.end - 0.1; t += 0.24) this.events.push({ t, kind: 'step' });
    this.events.sort((a, b) => a.t - b.t);
  }

  /** One cut at most, and only when both would be small in one picture: just before the first shot lands. */
  cut(narrow) {
    if (this.fast ? this.far < 4 : this.far < CUT[narrow ? 'narrow' : 'wide']) return null;
    return this.ice ? mix(this.shots[0].t, this.shots[0].land, 0.42) : this.first - 0.07;
  }

  /** From the side that an archer turns her breast to; on a narrow screen more along the shot. */
  view(narrow) {
    const side = this.ice ? -1 : 0;
    return narrow ? { turns: [38, 52, 66], lifts: [14, 22], margin: 0.88, least: 2.0, side } : { turns: [58, 72, 86, 100], lifts: [12, 20], margin: 0.86, least: 2.0, side };
  }

  /** Does a piece stand where the shots pass? They fly between the squares, so hardly ever. */
  crosses({ x, z, h }) {
    const flat = new Vector3(x - this.from.x, 0, z - this.from.z);
    const along = flat.dot(this.way);
    if (along < 0.3 || along > this.far - 0.3) return false;
    return flat.addScaledVector(this.way, -along).length() < 0.40 && h > 0.5;
  }

  show(t) {
    const { victim, quiver, clocks, shots, fast } = this;
    if (!this.running) {
      this.running = true;
      quiver.start(this.fill);
    }
    this.score.show(t);
    const pace = fast ? 0.5 : 1;
    // The victim: it waits, every hit throws it back, and the last one is its end.
    if (t < this.first) {
      this.last0 = clocks.victim();
      if (this.stands) this.stands.show(t);
      else {
        victim.put(this.at.x, this.at.z);
        victim.idle(this.last0);
      }
    } else {
      this.last0 ??= clocks.victim();
      let push = 0;
      let jolt = 0;
      for (const { land } of shots) {
        const s = t - land;
        if (s < 0) continue;
        push += smooth(s / 0.07);
        jolt = Math.max(jolt, this.ice ? smooth(s / 0.07) : Math.exp(-s * 7) * smooth(s / 0.03));
      }
      const after = t - this.last;
      if (!this.ice && after > 0) jolt = Math.max(jolt, 1.25 * smooth(after / 0.18));
      victim.put(this.at.x, this.at.z, this.face);
      const gone = (t - this.breaks) / (this.gone - this.breaks);
      const spread = after < 0 ? 0.05 + 0.030 * push : (this.ice ? 0.08 + 1.75 * smooth(after / (0.62 * pace)) : 0.24 + 1.6 * smooth(after / (0.55 * pace)));
      victim.hold(this.last0, { way: this.way, jolt, push: this.ice ? 0.05 * push : 0.018 * push, wound: this.wound ?? shots[0].to, spread, gone });
    }
    // The shots go where its breast is now. Once it is still, they are still.
    if (t < this.last + 0.09) {
      const breast = victim.target(this.from);
      shots.forEach((shot, i) => {
        if (t < shot.land + 0.09) quiver.aim(i, breast.clone().add(this.bases[i]).addScaledVector(this.way, shot.sink));
      });
      this.wound = quiver.shots[0].to.clone();
    }
    quiver.show(t);
  }

  spots(t) {
    const { attacker, victim, at } = this;
    const now = this.score.at(t);
    const tall = attacker.tall * (this.ice ? 1.42 : 1.06);
    const drawn = t < this.leave + 0.2;
    const her = { x: now.x, z: now.z, y: 0, h: drawn ? tall : attacker.height, r: drawn ? 0.40 : 0.30 };
    const him = { x: at.x, z: at.z, y: 0, h: Math.max(victim.tall, 0.9) * (this.ice ? 1.05 : 1.2), r: 0.36 };
    const { split } = this;
    if (split != null) {
      if (t < split) {
        // Her own picture, with room for what flies away.
        const room = Math.min(0.95, this.far * 0.3);
        return [her, { x: now.x + this.way.x * room, z: now.z + this.way.z * room, y: 0.55, h: 0.2, r: 0.05 }];
      }
      const near = Math.hypot(now.x - at.x, now.z - at.z);
      const out = [him];
      if (t > this.leave && near < 1.5) out.push(her);
      else out.push({ x: at.x - this.way.x * 0.7, z: at.z - this.way.z * 0.7, y: 0.4, h: 0.3, r: 0.05 });
      return out;
    }
    return t < this.gone + 0.1 ? [her, him] : [her];
  }
}
