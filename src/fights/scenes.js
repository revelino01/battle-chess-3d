// How each kind of piece takes another. A scene knows from the start when everything happens:
//   end, slow, events: [{ t, kind, at?() }], show(t) puts both bodies where they are, spots(t) tells
//   the camera what matters. One scene serves all victims; they know how to be hit themselves.
import { Vector3 } from 'three';
import { Charge } from '../beasts/charge.js';
import { Flight } from '../beasts/flight.js';
import { Y } from '../beasts/rig.js';
import { CONTACTS, FOOTFALLS, SWINGS, poseAt } from '../duel/choreography.js';
import { Duel } from '../duel/duel.js';
import { clamp01, mix, pulse, smooth } from '../duel/tracks.js';
import { Human, full, homeYaw, shifted } from './fighters.js';
import { Score, turnTo } from './score.js';

const spot = (v) => ({ x: v.x, z: v.z });
const yawOf = (way) => Math.atan2(way.x, way.z);

/** Bring a weapon to its target: `reached` tells where it is now. A shoulder follows its hand, so look a few times. */
function meet(human, pose, name, target, reached, weight, most = 0.45) {
  const shift = new Vector3();
  const undo = human.group.quaternion.clone().invert();
  for (let i = 0; i < 6; i++) {
    shift.add(target.clone().sub(reached()).applyQuaternion(undo).divideScalar(human.scale)).clampLength(0, most);
    human.set(pose, { [name]: shift });
  }
  if (weight < 1) human.set(pose, { [name]: shift.multiplyScalar(weight) });
}

/** The victim of a blow: it turns to the attacker, is hit at `hit` and dies its own death. */
class Victim {
  constructor(fighter, at, from, clock, hit, { shove = 0.20 } = {}) {
    Object.assign(this, { fighter, at: at.clone(), hit, clock });
    this.way = at.clone().sub(from).setY(0).normalize();
    this.shove = shove;
    const face = yawOf(this.way.clone().negate());
    fighter.put(at.x, at.z, homeYaw(fighter.color));
    fighter.from = at.clone();
    if (fighter instanceof Human) {
      this.wound = new Vector3();
      this.score = new Score(fighter)
        .stand(0, 0, spot(at), homeYaw(fighter.color), clock)
        .stand(Math.min(0.12, hit * 0.2), Math.min(0.42, hit * 0.6), spot(at), face, clock)
        .add(hit, 0.09, (s) => ({ pose: fighter.die(s, this.wound), ...this.place(s), yaw: face }));
    }
  }

  back(s) {
    return this.shove * (1 - Math.exp(-7 * Math.max(0, s)));
  }

  place(s) {
    const far = this.back(s);
    return { x: this.at.x + this.way.x * far, z: this.at.z + this.way.z * far };
  }

  show(t) {
    const { fighter, score, hit } = this;
    const after = t - hit;
    if (score) {
      if (after < 0) this.wound.copy(fighter.group.visible ? fighter.target() : this.wound);
      score.show(t);
    } else if (after < 0) {
      fighter.put(this.at.x, this.at.z);
      fighter.idle(this.clock());
    } else {
      const { x, z } = fighter.type === 'r' ? this.at : this.place(after);
      fighter.put(x, z);
      fighter.die(after);
    }
  }

  /** When it no longer matters to the camera. */
  get gone() {
    return this.hit + this.fighter.doom.to;
  }

  spot(t) {
    const k = clamp01((t - this.hit) / 1.2);
    const falls = this.score ? k : 0; // whoever falls, falls away from the blow
    const far = this.back(t - this.hit) + 0.34 * falls;
    return { x: this.at.x + this.way.x * far, z: this.at.z + this.way.z * far, y: 0, h: mix(this.fighter.tall, this.fighter.type === 'p' ? 0.25 : 0.45, k), r: 0.26 + 0.20 * falls };
  }
}

// ---------- King, queen, bishop, and a pawn against something bigger ----------

/**
 * skip: where in the written attack to begin; hit: when the deciding blow lands;
 * leave: when he may walk on; along: the part of the blade that lands; falls: the blade
 * comes down between these moments, and lands when it is as low as the victim's breast.
 * A piece whose motions have strike(height) gets an attack made for that height.
 */
const BLOWS = {
  k: { skip: 0.62, falls: [1.50, 1.77], leave: 2.45, along: 0.80, power: 1.3 },
  q: { skip: 0.10, along: 0.92, power: 1 },
  b: { skip: 0.50, hit: 2.04, leave: 2.95, power: 1.1, cast: 1.56 },
  p: { skip: 0, along: 0.97, power: 0.9 },
};
/** The nearest part of a blade that a blow may land with. */
const NEAREST = 0.42;

/** When a falling blade is at `height`. */
function lands(attacker, attack, { falls: [early, late], along }, height) {
  attacker.put(0, 0, 0);
  const at = (t) => {
    attacker.set(full(attack.at(t)));
    return attacker.body.blade(along).y / attacker.scale;
  };
  let [a, b] = [early, late];
  for (let i = 0; i < 14; i++) {
    const t = (a + b) / 2;
    if (at(t) > height) a = t; else b = t;
  }
  return (a + b) / 2;
}

/** How far a spell runs over the ground, in squares. */
const SPELL = [0.9, 1.75];

export class Strike {
  constructor({ attacker, victim, from, at, to, clocks }) {
    const blow = { ...BLOWS[attacker.type] };
    const way = at.clone().sub(from).setY(0);
    const far = way.length();
    way.normalize();
    const yaw = yawOf(way);
    Object.assign(this, { attacker, victim, blow, way, yaw });
    victim.put(at.x, at.z, homeYaw(victim.color));

    // How high the blow must land, in the attacker's own metres.
    const height = victim.target(from).y / attacker.scale;
    let { attack } = attacker.motions;
    if (attacker.motions.strike) {
      const { clip, ...made } = attacker.motions.strike(height);
      attack = clip;
      Object.assign(blow, made);
    }
    if (blow.falls) blow.hit = lands(attacker, attack, blow, height);
    // Where he has to stand so that the blow lands.
    let stand;
    if (blow.cast) stand = Math.max(SPELL[0], Math.min(SPELL[1], far));
    else {
      attacker.put(0, 0, 0);
      attacker.set(full(attack.at(blow.hit)));
      const needs = () => attacker.body.blade(blow.along).z + victim.front(from) - 0.02;
      stand = needs();
      // Too close to the long body of a horse: then the blade lands nearer to the hand.
      while (stand > far && blow.along > NEAREST) {
        blow.along -= 0.02;
        if (blow.falls) attacker.set(full(attack.at(blow.hit = lands(attacker, attack, blow, height))));
        stand = needs();
      }
    }
    this.stand = Math.min(far, stand);
    const spotNow = at.clone().addScaledVector(way, -this.stand);
    const gap = far - this.stand;
    const run = gap < 0.03 ? 0 : Math.min(1.25, 0.34 + 0.14 * gap + 0.12 * Math.min(1, gap * 2));
    const begin = run ? Math.max(0, run - 0.16) : 0.02;
    this.hit = begin + blow.hit - blow.skip;
    this.begin = begin;
    const home = homeYaw(attacker.color);
    const clock = clocks.attacker;
    this.score = new Score(attacker).stand(0, 0, spot(from), home, clock);
    if (run) this.score.run(0, 0.20, from, spotNow, run);
    this.score.act(begin, run ? 0.24 : 0.30, attack, spotNow, yaw, { skip: blow.skip });
    this.leave = this.hit + Math.max(blow.leave - blow.hit, victim.doom.to - 0.78);
    // He goes on from where the blow has carried him.
    const spotThen = spotNow.clone().addScaledVector(way, attack.at(Math.min(attack.end, blow.leave)).hips[2] * attacker.scale);
    const last = spotThen.distanceTo(to);
    const walk = 0.56 + 0.16 * last;
    this.score.run(this.leave, 0.26, spotThen, to, walk).stand(this.leave + walk - 0.24, 0.30, spot(to), home, clock);
    this.end = this.leave + walk + 0.10;
    this.body = new Victim(victim, at, from, clocks.victim, this.hit, { shove: attacker.type === 'k' ? 0.24 : 0.17 });
    this.slow = [{ from: this.hit - 0.07, to: this.hit + 0.10, rate: 0.30 }];

    this.events = [{ t: this.hit, kind: 'blow', at: () => victim.target(from), power: blow.power }];
    for (let t = 0.16; t < run; t += 0.22) this.events.push({ t, kind: 'step' });
    for (const e of attack.events) {
      const t = begin + e.t - blow.skip;
      if (t < 0) continue;
      if (e.type === 'swing') this.events.push({ t, kind: 'swing', rate: e.rate ?? 1 });
      if (e.type === 'slam') this.events.push({ t, kind: 'slam', at: () => attacker.body.blade(1).setY(0.02) });
      if (e.type === 'cast') this.events.push({ t, kind: 'cast', length: this.stand });
      if (e.type === 'gather') this.events.push({ t, kind: 'gather' });
    }
    if (blow.first) this.events.push({ t: begin + blow.first - blow.skip, kind: 'cut', at: () => victim.target(from) });
    this.events.push({ t: this.hit + victim.doom.down, kind: 'fall', at: () => this.body.at });
    for (let t = this.leave + 0.2; t < this.end - 0.1; t += 0.24) this.events.push({ t, kind: 'step' });
  }

  show(t) {
    const { attacker, victim, blow, hit } = this;
    this.body.show(t);
    const pose = this.score.show(t);
    if (blow.cast) return;
    const from = attacker.group.position;
    const weight = pulse(t, hit, 0.15, 0.05, 0.14);
    // He keeps aiming at the place, although the victim is already on its way down.
    if (t < hit) this.mark = victim.target(from);
    if (weight > 0 && this.mark) meet(attacker, pose, 'sword', this.mark, () => attacker.body.blade(blow.along), weight);
    else if (blow.first) {
      const first = pulse(t, this.begin + blow.first - blow.skip, 0.12, 0.02, 0.10);
      if (first > 0) meet(attacker, pose, 'shield', victim.target(from), () => attacker.body.offBlade(1), first);
    }
  }

  spots(t) {
    const { x, z } = this.score.at(t);
    const out = [{ x, z, y: 0, h: this.attacker.height, r: 0.3 }];
    if (t < this.body.gone - 0.5) out.push(this.body.spot(t));
    return out;
  }
}

// ---------- Pawn against pawn ----------

/** The end of the sword duel: they close in, trade blows, and the attacker's shield opens the way. */
export class Swords {
  constructor({ attacker, victim, from, at, to, clocks, fast }) {
    const S = attacker.scale;
    const way = at.clone().sub(from).setY(0);
    const half = way.length() / 2;
    way.normalize();
    const middle = from.clone().add(at).multiplyScalar(0.5);
    const yaw = yawOf(way);
    Object.assign(this, { attacker, victim, way });
    this.duel = new Duel({ ice: attacker.body, volcano: victim.body });
    // Begin where the written duel has them as far apart as they are now.
    let first = 0.7;
    while (first < 1.9 && -poseAt('victor', first).base[0] * S > half) first += 0.01;
    if (fast) first = Math.max(first, 4.05);
    this.first = first;
    const LAST = 6.62;
    // The exchange is brisk; the last blow gets its time.
    this.pace = [{ until: 5.16, rate: 1.55 }, { until: 99, rate: 1.12 }];
    const when = (u) => { let t = 0; let now = first; for (const { until, rate } of this.pace) { const end = Math.min(u, until); if (end > now) { t += (end - now) / rate; now = end; } } return t; };
    this.when = when;
    this.hit = when(CONTACTS[CONTACTS.length - 1].t);
    this.leave = when(LAST);
    const part = (role, sign) => (s) => {
      const u = this.time(s);
      const pose = full(poseAt(role, u));
      const base = pose.base[0];
      return { pose: shifted(pose, -base), x: middle.x + way.x * base * S * sign, z: middle.z + way.z * base * S * sign, yaw: sign > 0 ? yaw : yaw + Math.PI };
    };
    const home = homeYaw(attacker.color);
    const off = poseAt('victor', LAST).base[0] * S;
    const spotNow = middle.clone().addScaledVector(way, off);
    const walk = 0.62 + 0.14 * spotNow.distanceTo(to);
    this.end = this.leave + walk + 0.10;
    this.score = new Score(attacker).stand(0, 0, spot(from), home, clocks.attacker).add(0, 0.34, part('victor', 1))
      .run(this.leave, 0.28, spotNow, to, walk).stand(this.leave + walk - 0.24, 0.30, spot(to), home, clocks.attacker);
    this.fall = new Score(victim).stand(0, 0, spot(at), homeYaw(victim.color), clocks.victim).add(0, 0.34, part('fallen', -1));
    this.wound = new Vector3();
    this.slow = [{ from: when(5.27), to: when(5.56), rate: 0.30 }];

    this.events = CONTACTS.filter((c) => c.t > first + 0.1).map((c) => (c.final
      ? { t: when(c.t), kind: 'blow', at: () => victim.body.chest(0.165, 1.35), power: 1 }
      : { t: when(c.t), kind: 'clash', at: () => this.duel.target(c, c.by === 'victor' ? victim.body : attacker.body), power: c.power, heavy: c.with === 'shield' }));
    for (const u of SWINGS) if (u > first) this.events.push({ t: when(u), kind: 'swing', rate: 1 });
    for (const u of FOOTFALLS) if (u > first && u < LAST) this.events.push({ t: when(u), kind: 'step' });
    this.events.push({ t: when(7.02), kind: 'fall', at: () => victim.group.position });
  }

  time(t) {
    let u = this.first;
    let left = t;
    for (const { until, rate } of this.pace) {
      const step = Math.min(left, Math.max(0, (until - u) / rate));
      u += step * rate;
      left -= step;
    }
    return u;
  }

  show(t) {
    const { attacker, victim, duel } = this;
    const pose = { victor: this.score.show(t), fallen: this.fall.show(t) };
    const u = this.time(t);
    const touch = t < this.leave && t > 0.3 ? duel.contactAt(u) : null;
    if (touch) {
      const { contact, weight } = touch;
      const [by, on] = contact.by === 'victor' ? [attacker, victim] : [victim, attacker];
      meet(by, pose[contact.by], contact.with === 'shield' ? 'shield' : 'sword', duel.target(contact, on.body), () => duel.reached(contact, by.body), weight, 0.8);
    }
    const after = t - this.hit;
    if (after < 0) this.wound.copy(victim.body.chest(0.165, 1.35));
    victim.body.mark(this.wound, after < 0 ? 0 : 0.06 + 0.60 * smooth(after / 1.2));
    victim.vanish((u - 6.98) / 0.62);
  }

  spots(t) {
    const a = this.score.at(t);
    const b = this.fall.at(t);
    const out = [{ x: a.x, z: a.z, y: 0, h: 0.80, r: 0.2 }];
    if (this.time(t) < 6.9) out.push({ x: b.x, z: b.z, y: 0, h: mix(0.80, 0.3, smooth((this.time(t) - 5.9) / 0.9)), r: 0.26 });
    return out;
  }
}

// ---------- Knight ----------

/** He rears, lowers the lance, rides the enemy down and stops on its square. */
export class Joust {
  constructor({ attacker, victim, from, at, to, clocks }) {
    Object.assign(this, { attacker, victim, from: from.clone(), at: at.clone(), to: to.clone(), clocks });
    this.way = at.clone().sub(from).setY(0).normalize();
    this.home = homeYaw(attacker.color);
    const own = at.clone().sub(from).applyAxisAngle(Y, -this.home);
    victim.put(at.x, at.z, homeYaw(victim.color));
    attacker.put(from.x, from.z, this.home);
    this.plan = new Charge(attacker.rig, own.x, own.z, { loop: false, mark: victim.breast / attacker.scale, front: victim.front(from) / attacker.scale, square: 1 / attacker.scale });
    const { hit, end } = this.plan.at;
    this.hit = hit;
    this.stop = Math.max(end - 0.30, hit + 0.62);
    this.end = this.stop + 0.52;
    this.slow = [{ from: hit - 0.09, to: hit + 0.14, rate: 0.26 }];
    this.face = yawOf(this.way.clone().negate());
    victim.from = at.clone();
    if (victim instanceof Human) {
      this.stands = new Score(victim).stand(0, 0, spot(at), homeYaw(victim.color), clocks.victim).stand(0.2, 0.42, spot(at), this.face, clocks.victim);
    }
    this.events = this.plan.events.filter((e) => e.t < this.stop).map((e) => (e.kind === 'strike' ? { t: e.t, kind: 'blow', at: () => victim.target(from), power: 1.6 }
      : e.kind === 'hoof' ? { t: e.t, kind: 'hoof', volume: e.volume, at: () => attacker.rig.world(e.at) } : { t: e.t, kind: e.kind === 'land' ? 'stamp' : e.kind }));
    this.events.push({ t: this.stop + 0.40, kind: 'stamp' });
  }

  show(t) {
    const { attacker, victim, plan, clocks, home } = this;
    const { rig } = attacker;
    if (t < this.stop) {
      attacker.put(this.from.x, this.from.z, home);
      rig.pose(plan.state(t, clocks.attacker()));
      // He turns while he rears, so that no hoof has to slide.
      attacker.turn(turnTo(0, plan.heading, smooth((t - 0.14) / 0.62)));
    } else {
      const s = t - this.stop;
      const o = attacker.kind.standing(rig, clocks.attacker());
      const rear = pulse(s, 0.22, 0.18, 0.02, 0.24);
      const last = plan.state(this.stop, clocks.attacker());
      o.rear = 0.6 * rear * Math.min(1, Math.abs(turnTo(0, plan.heading, 1)) + 0.15);
      o.lance = { level: last.lance.level * (1 - smooth(s / 0.4)) };
      for (const l of ['fl', 'fr']) o.hooves[l] = { ...o.hooves[l], tuck: smooth(o.rear * 2) };
      rig.pose(o);
      // Whatever is still missing to the middle of the square is covered here.
      const { x, z } = last.body;
      const left = new Vector3(x, 0, z).applyAxisAngle(Y, plan.heading + home).multiplyScalar(attacker.scale).add(this.from);
      const k = smooth(s / 0.4);
      attacker.put(mix(left.x, this.to.x, k), mix(left.z, this.to.z, k), turnTo(home + plan.heading, home, smooth((s - 0.05) / 0.40)));
    }
    const after = t - this.hit;
    if (after >= 0) victim.flung(after, this.way, clocks.victim(), 0.62);
    else if (this.stands) this.stands.show(t);
    else {
      victim.put(this.at.x, this.at.z);
      victim.idle(clocks.victim());
    }
  }

  spots(t) {
    const { body } = this.plan.state(Math.min(t, this.stop), 0, false);
    const far = Math.min(1, body.z / Math.max(0.1, this.plan.goal.length()));
    const x = mix(this.from.x, this.at.x, far);
    const z = mix(this.from.z, this.at.z, far);
    const out = [{ x, z, y: 0, h: this.attacker.height + 0.12, r: 0.5 }];
    if (t < this.hit + 0.45) out.push({ x: this.at.x, z: this.at.z, y: 0, h: this.victim.height, r: 0.3 });
    return out;
  }
}

// ---------- Rook ----------

/** The dragon carries its tower over the enemy and drops it. */
export class Drop {
  constructor({ attacker, victim, from, at, to, clocks, fast }) {
    Object.assign(this, { attacker, victim, from: from.clone(), at: at.clone(), to: to.clone(), clocks });
    this.home = homeYaw(attacker.color);
    const own = at.clone().sub(from).applyAxisAngle(Y, -this.home);
    attacker.put(from.x, from.z, this.home);
    victim.put(at.x, at.z, homeYaw(victim.color));
    victim.from = at.clone();
    this.plan = new Flight(attacker.rig, own.x, own.z, { fast, square: 1 / attacker.scale });
    const { at: when } = this.plan;
    this.hit = when.hit;
    this.end = when.end;
    this.slow = this.plan.slow;
    this.rate = fast ? 1 : 1.28;
    const face = yawOf(from.clone().sub(at));
    if (victim instanceof Human) {
      this.stands = new Score(victim).stand(0, 0, spot(at), homeYaw(victim.color), clocks.victim).stand(when.climb, 0.5, spot(at), face, clocks.victim)
        .add(when.go, 0.7, () => { // looks up at what is coming
          const pose = victim.idlePose(clocks.victim());
          pose.head = [-0.62, 0, 0];
          pose.chest = [pose.chest[0] - 0.22, pose.chest[1], pose.chest[2]];
          return { pose, ...spot(at), yaw: face };
        });
    }
    this.events = this.plan.events.map((e) => (e.kind === 'impact' ? { t: e.t, kind: 'crush', at: () => this.at.clone() } : e));
  }

  show(t) {
    const { attacker, victim, plan, clocks } = this;
    if (t < this.end) {
      attacker.put(this.from.x, this.from.z, this.home);
      attacker.rig.pose(plan.state(t, clocks.attacker()));
    } else {
      attacker.put(this.to.x, this.to.z, this.home);
      attacker.idle(clocks.attacker());
    }
    const room = t < plan.at.drop ? 9 : attacker.rig.p.tower.y * attacker.scale;
    if (room < victim.tall) victim.crushed(room, t - this.hit, clocks.victim());
    else if (this.stands) this.stands.show(t);
    else victim.idle(clocks.victim());
  }

  spots(t) {
    const { plan } = this;
    const { scale } = this.attacker;
    const o = plan.state(Math.min(t, this.end), 0);
    const tower = o.tower.at.clone().applyAxisAngle(Y, this.home).multiplyScalar(scale).add(this.from);
    const body = o.body.at.clone().applyAxisAngle(Y, this.home).multiplyScalar(scale).add(this.from);
    const wide = 0.42 + 0.45 * clamp01(o.open);
    const out = [{ x: tower.x, z: tower.z, y: tower.y, h: 1.36, r: 0.42 }];
    if (t > plan.at.climb && t < plan.at.perch + 0.3) out.push({ x: body.x, z: body.z, y: body.y - 0.2, h: 0.62, r: wide });
    if (t < this.hit) out.push({ x: this.at.x, z: this.at.z, y: 0, h: this.victim.height, r: 0.3 });
    return out;
  }
}

// ---------- Without a model ----------

/** A simple shape bumps into the enemy. */
export class Bump {
  constructor({ attacker, victim, from, at, to, clocks }) {
    Object.assign(this, { attacker, victim, from: from.clone(), at: at.clone(), to: to.clone() });
    victim.put(at.x, at.z, homeYaw(victim.color));
    this.way = at.clone().sub(from).setY(0);
    const near = Math.max(0.2, this.way.length() - 0.5);
    this.way.normalize();
    this.near = from.clone().addScaledVector(this.way, near);
    this.hit = 0.55;
    this.body = new Victim(victim, at, from, clocks.victim, this.hit);
    this.end = Math.max(1.5, this.hit + victim.doom.to);
    this.slow = [];
    this.events = [{ t: this.hit, kind: 'blow', at: () => victim.target(from), power: 0.8 }];
  }

  show(t) {
    const { attacker, from, near, to } = this;
    const k = smooth(t / this.hit) ** 1.5;
    const go = smooth((t - this.end + 0.6) / 0.55);
    attacker.put(mix(mix(from.x, near.x, k), to.x, go), mix(mix(from.z, near.z, k), to.z, go));
    attacker.group.position.y = 0.35 * Math.sin(Math.PI * clamp01(t / this.hit));
    this.body.show(t);
  }

  spots() {
    return [{ ...spot(this.from), y: 0, h: 1, r: 0.3 }, { ...spot(this.at), y: 0, h: 1.2, r: 0.3 }];
  }
}

export function sceneFor(o) {
  const { attacker, victim } = o;
  if (attacker.simple) return new Bump(o);
  if (attacker.type === 'r') return new Drop(o);
  if (attacker.type === 'n') return new Joust(o);
  if (attacker.type === 'p' && victim.type === 'p' && !victim.simple) return new Swords(o);
  return new Strike(o);
}

