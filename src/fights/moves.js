// Ordinary moves: people run, knights leap, and a dragon carries its tower.
import { Vector3 } from 'three';
import { V, X, Y, about, Q, RAD } from '../beasts/rig.js';
import { clamp01, mix, pulse, smooth } from '../duel/tracks.js';
import { HEIGHT, homeYaw } from './fighters.js';
import { Score, turnTo } from './score.js';

const TAU = Math.PI * 2;
const spot = (v) => ({ x: v.x, z: v.z });

/** Seconds for a way of `far` squares. */
export const PACE = {
  foot: (far) => Math.min(1.12, 0.62 + 0.072 * far),
  leap: () => 1.12,
  wing: (far, high) => Math.min(1.2, (high ? 0.98 : 0.84) + 0.045 * far),
};

class Walk {
  constructor(fighter, from, to, clock) {
    this.fighter = fighter;
    const far = from.distanceTo(to);
    this.end = PACE.foot(far) + 0.12;
    const home = homeYaw(fighter.color);
    this.score = new Score(fighter)
      .stand(0, 0, spot(from), home, clock)
      .run(0, 0.20, from, to, this.end - 0.12)
      .stand(this.end - 0.27, 0.27, spot(to), home, clock);
    this.events = [];
    const steps = Math.max(2, Math.round(far * 1.4));
    for (let i = 1; i <= steps; i++) this.events.push({ t: this.end * (0.15 + 0.75 * i / steps), kind: 'step' });
  }

  show(t) {
    this.score.show(t);
  }
}

/** Turns over its hind legs, jumps, and faces the enemy again when it lands. */
export class Leap {
  constructor(fighter, from, to, clock, { high = 0.45, yaw = homeYaw(fighter.color), end = homeYaw(fighter.color) } = {}) {
    Object.assign(this, { fighter, from: from.clone(), to: to.clone(), clock, high, yaw, home: end });
    this.end = PACE.leap();
    this.heading = Math.atan2(to.x - from.x, to.z - from.z);
    this.events = [{ t: 0.33, kind: 'hoof' }, { t: 0.86, kind: 'land' }];
  }

  show(t) {
    const { fighter, from, to } = this;
    const { rig, kind } = fighter;
    const up = 0.30;
    const down = 0.86;
    const k = clamp01((t - up) / (down - up));
    const air = pulse(t, up + 0.06, 0.08, down - up - 0.13, 0.08);
    const rear = pulse(t, 0.17, 0.16, 0.06, 0.18);
    const o = kind.standing(rig, this.clock());
    const land = pulse(t, down + 0.05, 0.06, 0, 0.18);
    const gather = pulse(t, 0.06, 0.06, 0, 0.10);
    o.rear = 0.80 * rear;
    o.body = { ...o.body, run: air, v: 6 * air, phase: 0.2 + 0.5 * k, lift: o.body.lift - 0.09 * land - 0.06 * gather, pitch: air * mix(-0.30, 0.24, smooth(k)), reach: 0.22 * air };
    for (const l of ['fl', 'fr']) {
      const late = l === 'fl' ? 0 : 0.04;
      o.hooves[l] = { ...o.hooves[l], tuck: Math.max(smooth(rear * 1.6), pulse(t, up + 0.05, 0.10, (down - up) * 0.45 + late, 0.16)), down: air === 0, lift: 0 };
    }
    for (const l of ['hl', 'hr']) {
      const late = l === 'hl' ? 0 : 0.03;
      const push = pulse(t, up + 0.09 + late, 0.12, 0.06, 0.24);
      o.hooves[l] = { ...o.hooves[l], z: o.hooves[l].z - 0.42 * push + 0.12 * air * smooth(k), lift: 0.20 * air * smooth(k * 1.4), pitch: 0.75 * push, down: air === 0 };
    }
    o.neck = { turn: 0, bend: 0.10 * air - 0.12 * rear };
    o.rider = { lean: 0.26 * rear + 0.18 * air * (1 - k) - 0.12 * land, twist: 0 };
    rig.pose(o);
    // It turns over its hind legs, so the middle swings round them.
    const yaw = t < up + 0.2 ? turnTo(this.yaw, this.heading, smooth(t / (up + 0.02))) : turnTo(this.heading, this.home, smooth((t - up - 0.2) / (this.end - up - 0.24)));
    const go = 0.35 * k + 0.65 * smooth(k);
    fighter.put(mix(from.x, to.x, go), mix(from.z, to.z, go), yaw);
    fighter.group.position.y = this.high * 4 * k * (1 - k);
    fighter.group.updateMatrixWorld(true);
  }
}

/** The dragon uncoils, takes the tower in its claws and sets it down again. */
export class Carry {
  constructor(fighter, from, to, clock, { high = false } = {}) {
    Object.assign(this, { fighter, from: from.clone(), to: to.clone(), clock });
    const far = from.distanceTo(to);
    this.end = PACE.wing(far, high) + 0.12;
    this.height = high ? 4.9 : 1.15; // metres under the foot of the tower
    this.events = [{ t: 0.14, kind: 'beat' }, { t: this.end * 0.52, kind: 'beat' }, { t: this.end - 0.24, kind: 'set' }];
  }

  show(t) {
    const { fighter, from, to, end } = this;
    const { rig } = fighter;
    const stop = end - 0.24;
    const k = clamp01((t - 0.12) / (stop - 0.12));
    const go = smooth(k);
    const coil = 1 - smooth(t / 0.24) + smooth((t - stop + 0.02) / 0.26);
    const height = this.height * smooth((t - 0.10) / 0.26) * (1 - smooth((t - stop + 0.30) / 0.30) ** 1.2);
    const beat = TAU * 2.6 * t;
    const power = smooth((t - 0.06) / 0.14) * (1 - smooth((t - stop) / 0.12));
    const yaw = homeYaw(fighter.color);
    // The way in its own space: it always faces the enemy.
    const way = new Vector3(to.x - from.x, 0, to.z - from.z).applyAxisAngle(Y, -yaw);
    const far = Math.min(1, way.length());
    way.normalize();
    const speed = 6 * k * (1 - k) * far;
    const rush = 6 * (1 - 2 * k) * far * (k > 0 && k < 1 ? 1 : 0);
    const across = V().crossVectors(Y, way);
    const turn = about(across, -0.10 * speed + 0.035 * rush);
    const crown = rig.stone.perch[1];
    const grip = V(0, height + crown, 0);
    const lean = Q().setFromAxisAngle(across, 0.16 * speed);
    const still = clamp01(coil);
    if (t <= 0 || t >= end) {
      fighter.idle(this.clock());
    } else {
      rig.pose({
        t: this.clock(), tower: { at: grip.clone().add(V(0, -crown, 0).applyQuaternion(turn)), turn },
        body: { at: grip.clone().add(V(0, 0.68 - 0.05 * Math.cos(beat) * power, -0.10)), turn: lean.multiply(about(X, -(26 + 4 * Math.sin(beat)) * RAD)) },
        coil: still, open: smooth((1 - still) * 1.25), hold: 1, beat, power, gaze: null, jaw: 0, trail: -0.1, curl: 0.55, droop: -0.1,
      });
    }
    fighter.put(mix(from.x, to.x, go), mix(from.z, to.z, go), yaw);
  }
}

/** Simple shapes slide or hop. */
class Hop {
  constructor(fighter, from, to, clock, { high = 0.06 } = {}) {
    Object.assign(this, { fighter, from: from.clone(), to: to.clone(), high });
    this.end = 0.62;
    this.events = [];
  }

  show(t) {
    const k = clamp01(t / this.end);
    const go = smooth(k);
    this.fighter.put(mix(this.from.x, this.to.x, go), mix(this.from.z, this.to.z, go));
    this.fighter.group.position.y = this.high * 4 * k * (1 - k);
  }
}

/** above: the tallest piece that has to be passed over, in squares. */
export function moveOf(fighter, from, to, clock, { above = 0, castling = false } = {}) {
  if (fighter.simple) return new Hop(fighter, from, to, clock, { high: fighter.type === 'n' || castling ? 0.9 : 0.06 });
  if (fighter.type === 'n') return new Leap(fighter, from, to, clock, { high: Math.max(0.42, above ? above + 0.05 : 0) });
  if (fighter.type === 'r') return new Carry(fighter, from, to, clock, { high: castling });
  return new Walk(fighter, from, to, clock);
}

/** The tallest piece near the straight way between two squares. */
export function tallest(from, to, pieces) {
  const way = to.clone().sub(from).setY(0);
  const far = way.length();
  way.normalize();
  let most = 0;
  for (const { type, object } of pieces) {
    const at = object.position.clone().sub(from).setY(0);
    const s = at.dot(way);
    if (s < 0.3 || s > far - 0.3) continue;
    if (at.addScaledVector(way, -s).length() < 0.6) most = Math.max(most, HEIGHT[type]);
  }
  return most;
}
