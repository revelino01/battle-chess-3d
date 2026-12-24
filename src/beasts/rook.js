import { CatmullRomCurve3, Quaternion, Vector3 } from 'three';
import { reach, turnBetween } from '../duel/ik.js';
import { clamp01, mix, smooth } from '../duel/tracks.js';
import { Q, RAD, Rig, V, X, Y, Z, about, mirrored } from './rig.js';

const TAU = Math.PI * 2;
const around = (a, r, y) => V(Math.sin(a) * r, y, Math.cos(a) * r);

/**
 * How each dragon lies on its tower. Angles go round from the front (0) over
 * the left (90), or over the right where `hand` is -1; every key is [angle, height, room between stone and spine].
 */
const LAIR = {
  ice: {
    hand: -1,
    back: [[100, 1.17, 0.165], [130, 1.02, 0.14], [173, 0.82, 0.12], [220, 0.64, 0.10], [268, 0.50, 0.085], [313, 0.42, 0.065], [358, 0.385, 0.05], [408, 0.375, 0.04]],
    fore: [[100, 1.17, 0.165], [76, 1.45, 0.175], [54, 1.74, 0.20], [36, 2.02, 0.19], [20, 2.32, 0.15], [5, 2.62, 0.17]],
    neck: [[-0.02, 2.95, 0.84], [-0.10, 3.22, 0.72], [-0.10, 3.44, 0.62], [-0.05, 3.56, 0.70], [-0.02, 3.55, 1.0]],
    feet: { toe: { l: [-14, -0.40, 40], r: [6, 0.38, 10] }, nail: { l: [-22, -0.36, 25], r: [-2, 0.36, 0] } },
    wing: { roll: -34, side: [0.11, 0.25, 0.37, 0.49], lift: [0.20, 0.17, 0.12, 0.08] },
  },
  volcano: {
    hand: 1,
    back: [[92, 1.42, 0.21], [122, 1.20, 0.19], [163, 0.93, 0.16], [208, 0.68, 0.13], [256, 0.56, 0.10], [303, 0.50, 0.085], [348, 0.48, 0.08], [398, 0.47, 0.08]],
    fore: [[92, 1.42, 0.21], [72, 1.75, 0.195], [54, 2.08, 0.19], [36, 2.40, 0.19], [19, 2.68, 0.15], [5, 2.88, 0.12]],
    neck: [[-0.03, 3.05, 0.74], [-0.08, 3.30, 0.56], [-0.04, 3.45, 0.62], [0, 3.46, 0.90]],
    feet: { toe: { l: [-12, -0.44, 40], r: [8, 0.40, 10] } },
    wing: { roll: -26, side: [0.17, 0.34, 0.50], lift: [0.24, 0.19, 0.13] },
  },
};

/** What the wings do in the air: how far each part sweeps, and how it folds on the way up. */
const BEAT = {
  ice: { up: 50, down: -34, lag: 0.55, tip: 1.05, fold: 0.34 },
  volcano: { up: 46, down: -30, lag: 0.60, tip: 1.10, fold: 0.30 },
};

export class Rook extends Rig {
  constructor(army, model) {
    super('rook', army, model);
    this.lair = LAIR[army];
    this.hand = this.lair.hand;
    this.stone = this.bones.tower.userData;
    this.stones = Object.keys(this.bones).filter((n) => n.startsWith('stone_'));
    this.trunk = ['pelvis', 'spine_1', 'spine_2', 'spine_3'];
    this.neck = this.chain('neck');
    this.tails = this.chain('tail');
    this.fingers = { l: [], r: [] };
    for (const s of ['l', 'r']) {
      for (let i = 0; this.bones[`finger_${i}_0_${s}`]; i++) this.fingers[s].push([0, 1, 2].map((j) => `finger_${i}_${j}_${s}`));
    }
    this.legs = [['thigh', 'shin', 'foot', 'toe', 'pelvis']];
    if (this.bones.upper_l) this.legs.push(['upper', 'lower', 'hand', 'nail', 'spine_3']);
    this.span = [...this.trunk, ...this.neck].map((n) => this.length(n));
    this.gap = this.rest.pelvis.z - this.rest.tail_0.z;
    this.#measureStone();
    this.crown = V(0, this.stone.perch[1], 0);
  }

  // ---------- The stone ----------

  #measureStone() {
    const { turns, steps, reach: table } = this.stone;
    this.hull = Array.from({ length: steps }, (_, i) => Math.max(...table.slice(i * turns, (i + 1) * turns)));
    // The spine needs an even line, so ledges are rounded off.
    this.even = this.hull.map((_, i) => {
      let sum = 0;
      let count = 0;
      for (let k = -4; k <= 4; k++) if (this.hull[i + k] > 0) { sum += this.hull[i + k]; count++; }
      return Math.max(this.hull[i], sum / Math.max(1, count)) * 0.6 + 0.4 * sum / Math.max(1, count);
    });
  }

  /** Distance from the middle of the tower to the stone, in one direction. */
  radius(angle, y) {
    const { turns, steps, low, top, reach: table } = this.stone;
    const row = clamp01((y - low) / (top - low)) * (steps - 1);
    const col = ((angle / TAU) % 1 + 1) % 1 * turns;
    const i = Math.min(steps - 2, Math.floor(row));
    const j = Math.floor(col);
    const at = (a, b) => table[a * turns + (b % turns)];
    const [fi, fj] = [row - i, col - j];
    return (at(i, j) * (1 - fj) + at(i, j + 1) * fj) * (1 - fi) + (at(i + 1, j) * (1 - fj) + at(i + 1, j + 1) * fj) * fi;
  }

  #even(y) {
    const { steps, low, top } = this.stone;
    const row = clamp01((y - low) / (top - low)) * (steps - 1);
    const i = Math.min(steps - 2, Math.floor(row));
    return mix(this.even[i], this.even[i + 1], row - i);
  }

  // ---------- Coiled round the tower ----------

  /** Joints of the coiled spine in the space of the tower, with the way out of the stone. */
  #coil(t, loose = 0) {
    const { lair } = this;
    const breath = Math.sin(t * 1.25);
    const spot = ([a, y, room], k) => around(a * RAD * this.hand, this.#even(y) + room + 0.010 * breath * k, y);
    const sway = V(0.05 * Math.sin(t * 0.43), 0.028 * Math.sin(t * 1.25 - 0.8), 0.035 * Math.sin(t * 0.31 + 1));
    const fore = lair.fore.map((k, i) => spot(k, i > 0 && i < 4 ? 1 : 0.3));
    lair.neck.forEach(([x, y, z], i) => fore.push(V(x * this.hand, y, z).addScaledVector(sway, (i + 1) / 3)));
    const back = lair.back.map(([a, y, room], i) => {
      const k = clamp01((i - 3) / 4);
      const lift = 1 + Math.sin(t * 0.9 - i * 0.8);
      // Unwinding goes round the tower, never through it: the coil opens into a line behind the hips.
      const s = i / (lair.back.length - 1);
      const free = smooth(loose * 1.5 - 0.5 * s);
      const first = lair.back[0];
      return spot([mix(a, first[0] + 42 * s, free), mix(y + 0.05 * k * k * lift, first[1] - 0.25 * s, free), mix(room + 0.03 * k * k * lift, first[2] + 2.3 * s, free)], 0.3);
    });
    const walk = (points, lengths) => {
      const curve = new CatmullRomCurve3(points, false, 'centripetal');
      const dense = curve.getPoints(150);
      const out = [dense[0].clone()];
      let i = 0;
      for (const length of lengths) {
        const from = out[out.length - 1];
        while (i < dense.length - 2 && dense[i + 1].distanceTo(from) < length) i++;
        // The point on this stretch exactly one bone away.
        const a = dense[i];
        const d = V().subVectors(dense[i + 1], a);
        const f = V().subVectors(a, from);
        const [qa, qb, qc] = [d.lengthSq(), 2 * f.dot(d), f.lengthSq() - length * length];
        const k = (-qb + Math.sqrt(Math.max(0, qb * qb - 4 * qa * qc))) / (2 * qa);
        out.push(a.clone().addScaledVector(d, k));
      }
      return out;
    };
    return {
      fore: walk(fore, this.span),
      back: walk(back, [this.gap, ...this.tails.map((n) => this.length(n))]),
      // One line through the whole animal, for the folded wings to lie along.
      curve: new CatmullRomCurve3([...back.slice().reverse(), ...fore.slice(1)], false, 'centripetal').getPoints(260),
    };
  }

  #outOf(p, up = 0) {
    const n = V(p.x, 0, p.z);
    const far = n.length();
    n.divideScalar(Math.max(far, 1e-6));
    // Above the battlements "out of the stone" becomes "up".
    const k = Math.max(up, smooth((p.y - 2.55) / 0.55));
    return n.multiplyScalar(1 - k).add(V(0, k, 0)).normalize();
  }

  /**
   * One moment of the dragon.
   * tower: { at, turn } in metres. body: { at (hips), turn }. coil 1..0, open 0..1 (wings),
   * hold 1..0 (hind feet on the battlements), beat: phase of the wing stroke, power 0..1,
   * gaze: a point to look at, jaw 0..1, still 0..1 (frozen in death).
   */
  pose(o) {
    this.#pose(o);
    if (o.coil > 0 || o.hold < 1) return;
    // The feet do not let go of the tower: if a leg is too short, the body follows.
    for (let i = 0; i < 4 && Math.max(this.short.foot_l, this.short.foot_r) > 0.003; i++) {
      const pull = o.tower.at.clone().add(this.crown.clone().applyQuaternion(o.tower.turn)).sub(o.body.at).normalize();
      o = { ...o, body: { ...o.body, at: o.body.at.clone().addScaledVector(pull, Math.max(this.short.foot_l, this.short.foot_r) * 1.15) } };
      this.#pose(o);
    }
  }

  #pose(o) {
    const { p, q } = this;
    const t = o.t;
    const T = o.tower.turn;
    const toRig = (v) => v.clone().applyQuaternion(T).add(o.tower.at);
    const turnRig = (v) => v.clone().applyQuaternion(T);
    q.root.identity();
    p.root.set(0, 0, 0);
    q.tower.copy(T);
    p.tower.copy(o.tower.at);
    for (const n of this.stones) this.place(n);

    const w = smooth(o.coil); // 1 on the tower, 0 in the air
    const lie = this.#coil(t, clamp01((1 - o.coil) * 1.35));

    // The trunk: from the hips forwards.
    const names = [...this.trunk, ...this.neck];
    const flying = this.#airSpine(o);
    const hips = toRig(this.#path(lie, o)); // ends exactly at the flying body
    names.forEach((n, i) => {
      const from = lie.fore[i];
      const way = turnRig(V().subVectors(lie.fore[i + 1], from));
      const out = turnRig(this.#outOf(V().addVectors(from, lie.fore[i + 1]).multiplyScalar(0.5)));
      const coiled = turnBetween(Z, Y, way, out);
      // The front lets go first and comes back last.
      const k = smooth(clamp01(o.coil * 1.5 - 0.5 * (i / names.length)));
      const turn = flying[n].clone().slerp(coiled, k);
      if (i === 0) this.place(n, turn, hips);
      else this.place(n, turn);
      this.#clear(n, o, 0.10, w);
    });

    // The tail: from the hips backwards.
    this.tails.forEach((n, i) => {
      const from = lie.back[i + 1];
      const way = turnRig(V().subVectors(from, lie.back[i + 2]));
      const out = turnRig(this.#outOf(from));
      const coiled = turnBetween(Z, Y, way, out);
      const k = smooth(clamp01(o.coil * 2.0 - 0.3 * (1 - i / this.tails.length)));
      this.place(n, flying[n].clone().slerp(coiled, k));
      this.#clear(n, o, 0.07, Math.min(1, (1 - o.coil) * 16), true);
    });

    this.#head(o, w);
    for (const s of ['l', 'r']) this.#wing(s, o, lie, toRig, turnRig);
    for (const leg of this.legs) for (const s of ['l', 'r']) this.#leg(leg, s, o, lie, toRig, turnRig);
  }

  /** Where the hips are while the animal climbs from its coil to the battlements. */
  #path(lie, o) {
    if (o.coil >= 1) return lie.fore[0].clone();
    const a = lie.fore[0];
    const inverse = o.tower.turn.clone().invert();
    const end = o.body.at.clone().sub(o.tower.at).applyQuaternion(inverse);
    const line = new CatmullRomCurve3([a, around(108 * RAD * this.hand, 1.16, 1.95), around(70 * RAD * this.hand, 1.12, 2.75), V(0.28 * this.hand, Math.max(3.25, end.y + 0.08), 0.12), end], false, 'centripetal');
    return line.getPoint(clamp01(1 - o.coil));
  }

  /** Keep the spine out of the stone while it moves. */
  #clear(name, o, room, weight, back = false) {
    if (weight <= 0) return;
    const inverse = o.tower.turn.clone().invert();
    const from = this.p[name];
    const length = this.length(name);
    const way = V(0, 0, back ? -1 : 1).applyQuaternion(this.q[name]);
    const tip = from.clone().addScaledVector(way, length);
    const inner = tip.clone().sub(o.tower.at).applyQuaternion(inverse);
    const top = this.stone.perch[1];
    if (inner.y > top + room || inner.y < -0.2) return;
    const need = this.#even(Math.max(0.03, inner.y)) + room;
    const far = Math.hypot(inner.x, inner.z);
    if (far >= need) return;
    const over = top + room - inner.y;
    if (over < need - far) inner.y += over * weight;
    else if (far > 1e-4) {
      inner.x *= mix(1, need / far, weight);
      inner.z *= mix(1, need / far, weight);
    }
    const moved = inner.applyQuaternion(o.tower.turn).add(o.tower.at).sub(from).normalize();
    this.q[name].premultiply(Q().setFromUnitVectors(way, moved));
  }

  /** The spine in the air: chest up, neck in a swan's curve, tail trailing behind. */
  #airSpine(o) {
    const out = {};
    const B = o.body.turn;
    const phase = o.beat ?? 0;
    const power = o.power ?? 0;
    const flex = Math.sin(phase) * 5 * power;
    this.trunk.forEach((n, i) => { out[n] = B.clone().multiply(about(X, -(i * 4 + flex * i / 3) * RAD)); });
    const level = new Vector3(0, 0, 1).applyQuaternion(B);
    const yaw = Math.atan2(level.x, level.z);
    const pitch = Math.asin(Math.max(-1, Math.min(1, level.y)));
    const heading = about(Y, yaw);
    const count = this.neck.length;
    this.neck.forEach((n, i) => {
      const k = (i + 0.5) / count;
      const rise = mix(pitch + 0.35, -0.10 + (o.droop ?? 0), smooth(k * 1.05)) + 0.38 * Math.sin(k * Math.PI) - 0.05 * Math.sin(phase - k * 2) * power;
      out[n] = heading.clone().multiply(about(Y, (o.look ?? 0) * k * 0.6)).multiply(about(X, -rise));
    });
    this.tails.forEach((n, i) => {
      const k = (i + 1) / this.tails.length;
      const wave = (0.05 + 0.17 * k) * power * Math.sin(phase - 1.0 - i * 0.42);
      const drop = mix(pitch, (o.trail ?? 0.30), smooth(k * 1.4)) + 0.25 * (o.trail ?? 0.3) * k * k - 0.55 * k * k * (o.curl ?? 0.5) + wave;
      const side = (0.03 + 0.16 * k) * Math.sin(o.t * 2.1 - i * 0.40) + (o.swing ?? 0) * k;
      out[n] = heading.clone().multiply(about(Y, side)).multiply(about(X, -drop));
    });
    return out;
  }

  #head(o, w) {
    const { p, q } = this;
    const last = this.neck[this.neck.length - 1];
    const at = this.place('head', q[last]);
    const rest = q[last].clone();
    const way = V(Math.sin(o.t * 0.43 + 0.5) * 0.30 + 0.10 * this.hand, -0.16 + 0.05 * Math.sin(o.t * 0.6), 1).normalize();
    if (o.gaze) way.lerp(V().subVectors(o.gaze, at).normalize(), o.heed ?? 1).normalize();
    const aim = turnBetween(Z, Y, way, V(0.06 * Math.sin(o.t * 0.5), 1, 0));
    // A neck cannot twist without end.
    const angle = rest.angleTo(aim);
    const most = 1.35;
    q.head.copy(angle > most ? rest.slerp(aim, most / angle) : aim);
    if (o.nod) q.head.multiply(about(X, o.nod));
    this.place('jaw', q.head.clone().multiply(about(X, 0.05 + 0.55 * clamp01(o.jaw ?? 0) + 0.012 * Math.sin(o.t * 1.25) * w)));
  }

  // ---------- Wings ----------

  #wing(s, o, lie, toRig, turnRig) {
    const { p, q } = this;
    const sign = s === 'l' ? 1 : -1;
    const look = (e) => (s === 'l' ? e : mirrored(e));
    const names = [`arm_${s}`, `fore_${s}`, `palm_${s}`];
    const { up, down, lag, tip, fold } = BEAT[this.army];
    const chest = q.spine_3;
    const phase = o.beat ?? 0;
    const power = o.power ?? 0;
    const glide = o.glide ?? 10;
    // The stroke runs from the shoulder outwards, so the tips arrive late.
    const height = (delay) => mix(glide, mix(down, up, 0.5 + 0.5 * Math.cos(phase - delay)), power) * RAD;
    // The wrist gives way on the way up and is straight on the way down.
    const lifting = Math.max(0, -Math.sin(phase - 0.35)) * power;
    const tuck = clamp01(fold * lifting + (1 - (o.open ?? 0)) * 0.92);
    const spread = (e, yaw, twist = 0) => chest.clone().multiply(look(about(Z, e).multiply(about(Y, yaw * RAD)).multiply(about(X, twist))));
    const strain = 0.16 * Math.max(0, Math.sin(phase)) * power;
    const air = {
      [names[0]]: spread(height(0), 48 * tuck, 0.05),
      [names[1]]: spread(height(lag * 0.6), -42 * tuck, strain * 0.5),
      [names[2]]: spread(height(lag), 20 * tuck, strain),
    };
    const count = this.fingers[s].length;
    this.fingers[s].forEach((bones, i) => {
      const rest = Math.atan2(-this.tail[bones[0]].z, Math.abs(this.tail[bones[0]].x)) / RAD;
      bones.forEach((n, j) => {
        const bend = (height(lag + (tip - lag) * (j + 1) / 3) - height(lag)) * (i === 0 ? 1 : 0.85);
        air[n] = spread(height(lag) + bend, (90 - rest) * tuck, strain * (1 + i / count));
      });
    });

    const k = smooth(clamp01(1 - (o.open ?? 0) * 1.15)) * smooth(o.coil * 2);
    // Folded: the arm lies on the shoulder and the long fingers follow the coil.
    const { wing } = this.lair;
    const lying = {
      [names[0]]: chest.clone().multiply(look(about(Z, wing.roll * RAD).multiply(about(Y, 50 * RAD)))),
      [names[1]]: chest.clone().multiply(look(about(Z, (wing.roll + 12) * RAD).multiply(about(Y, -46 * RAD)))),
    };
    lying[names[2]] = lying[names[1]];
    for (const n of names) this.place(n, air[n].slerp(lying[n], k));
    let start = 0;
    if (k > 0) {
      const wrist = p[names[2]].clone().sub(o.tower.at).applyQuaternion(o.tower.turn.clone().invert());
      let best = 9;
      lie.curve.forEach((c, i) => { const d = c.distanceTo(wrist); if (d < best) { best = d; start = i; } });
    }
    this.fingers[s].forEach((bones, i) => {
      let far = 0.10;
      bones.forEach((n, j) => {
        const turn = air[n];
        if (k > 0) {
          const a = this.#beside(lie.curve, start, far, sign * wing.side[i], wing.lift[i] + 0.012 * Math.sin(o.t * 1.25));
          far += this.length(n);
          const b = this.#beside(lie.curve, start, far, sign * wing.side[i] * (1 - 0.18 * (j + 1)), wing.lift[i] * (1 - 0.12 * (j + 1)) + 0.012 * Math.sin(o.t * 1.25));
          const from = this.place(n).clone();
          const way = j === 0 ? toRig(b.at).sub(from) : toRig(b.at).sub(from).normalize().lerp(turnRig(V().subVectors(b.at, a.at)).normalize(), 0.3);
          const lay = turnBetween(this.tail[n], Y, way, turnRig(b.out));
          turn.slerp(lay, k);
        }
        this.place(n, turn);
      });
    });
    if (this.bones[`thumb_${s}`]) this.place(`thumb_${s}`);
  }

  /** A point beside the coiled spine, `back` metres behind a place on it. */
  #beside(line, start, back, side, lift) {
    let i = start;
    let left = back;
    while (i > 1 && left > 0) {
      left -= line[i].distanceTo(line[i - 1]);
      i--;
    }
    const at = line[i];
    const ahead = V().subVectors(line[Math.min(i + 1, line.length - 1)], line[i - 1]).normalize();
    const out = V(at.x, 0, at.z).normalize();
    const left_ = V().crossVectors(out, ahead).normalize();
    const p = at.clone().addScaledVector(left_, side);
    // Follow the round of the wall instead of sticking out from it.
    const y = Math.max(0.12, p.y);
    const a = Math.atan2(p.x, p.z);
    return { at: around(a, this.#even(y) + lift, y), out: around(a, 1, 0) };
  }

  // ---------- Legs and claws ----------

  /** Where a foot sits on the wall, with a resting place for each claw. */
  #wallGrip(digit, s, foot, near) {
    // The feet were laid out for a coil over the left.
    const [da, dy, lean] = this.lair.feet[digit][this.hand > 0 ? s : s === 'l' ? 'r' : 'l'];
    const base = Math.atan2(near.x, near.z) + da * RAD * this.hand;
    const y = near.y + dy;
    const thick = this.army === 'ice' ? 0.030 : 0.044;
    const at = around(base, this.radius(base, y) + thick, y);
    const normal = around(base, 1, 0);
    const ahead = V(0, 1, 0).applyAxisAngle(normal, lean * RAD * (s === 'l' ? 1 : -1));
    const turn = turnBetween(Z, Y, ahead, normal);
    const tips = this.#digits(digit, s).map((bones) => {
      const rest = this.end0(bones[1]).sub(this.rest[`${digit}_0_0_${s}`].clone().add(this.end0(foot)).multiplyScalar(0.5)).setY(0).multiplyScalar(0.94);
      const q = rest.applyQuaternion(turn).add(at);
      const a = Math.atan2(q.x, q.z);
      return around(a, this.radius(a, q.y) + 0.002, q.y);
    });
    return { at, turn, tips, normal, tilt: 0.95 };
  }

  /** Both hind feet on the battlements, three claws outside and one inside. */
  #crownGrip(digit, s) {
    const [r, top, half] = this.stone.perch;
    const sign = s === 'l' ? 1 : -1;
    const thick = this.army === 'ice' ? 0.030 : 0.046;
    const at = V(sign * r, top + thick, 0);
    const turn = turnBetween(Z, Y, V(sign, 0, 0.12).normalize(), Y);
    const wide = this.army === 'ice' ? 0.105 : 0.12;
    const tips = this.#digits(digit, s).map((_, i) => {
      if (i === 3) return V(sign * (r - half - 0.006), top - 0.055, 0);
      const z = (i - 1) * wide * -sign;
      const y = top - 0.075;
      return V(sign * (this.radius(Math.atan2(sign, z / r), y) * Math.cos(Math.atan2(z, r)) + 0.003), y, z);
    });
    return { at, turn, tips, normal: Y.clone(), tilt: 0.35 };
  }

  #digits(digit, s) {
    const out = [];
    for (let i = 0; this.bones[`${digit}_${i}_0_${s}`]; i++) out.push([`${digit}_${i}_0_${s}`, `${digit}_${i}_1_${s}`]);
    return out;
  }

  /** The far end of a bone in the modelled pose. */
  end0(name) {
    return this.rest[name].clone().add(this.tail[name]);
  }

  #leg([upper, lower, foot, digit, parent], s, o, lie, toRig, turnRig) {
    const { p, q } = this;
    const names = [`${upper}_${s}`, `${lower}_${s}`, `${foot}_${s}`];
    const hind = parent === 'pelvis';
    const sign = s === 'l' ? 1 : -1;
    const onWall = this.#wallGrip(digit, s, names[2], hind ? lie.fore[0].clone().lerp(lie.fore[1], 0.1) : lie.fore[3]);
    const B = q[parent];

    // In the air: hind legs hang, front legs fold against the chest.
    const loose = {
      at: this.end0(names[2]).sub(this.rest[names[0]]).add(hind ? V(sign * -0.02, 0.10, -0.12) : V(sign * -0.05, 0.27, -0.10)).applyQuaternion(B)
        .add(this.rest[names[0]].clone().sub(this.rest[parent]).applyQuaternion(B).add(p[parent])),
      turn: B.clone().multiply(about(X, (hind ? 55 : 75) * RAD)),
      tilt: 0.4,
    };
    loose.normal = Y.clone().applyQuaternion(loose.turn);
    loose.tips = this.#digits(digit, s).map((bones) => this.end0(bones[1]).sub(this.end0(names[2])).multiplyScalar(0.80).add(V(0, -0.05, 0)).applyQuaternion(loose.turn).add(loose.at));

    const wall = { at: toRig(onWall.at), turn: o.tower.turn.clone().multiply(onWall.turn), normal: turnRig(onWall.normal), tips: onWall.tips.map(toRig), tilt: onWall.tilt };
    let high = loose;
    if (hind) {
      const c = this.#crownGrip(digit, s);
      const crown = { at: toRig(c.at), turn: o.tower.turn.clone().multiply(c.turn), normal: turnRig(c.normal), tips: c.tips.map(toRig), tilt: c.tilt };
      high = blendGrip(loose, crown, smooth(o.hold ?? 1));
    }
    // The feet step one after the other while the animal climbs.
    const early = (hind ? 0.18 : 0.02) + (s === 'l' ? 0.14 : 0);
    const k = smooth(clamp01((1 - o.coil - early) / 0.46));
    const grip = k <= 0 ? wall : k >= 1 ? high : blendGrip(wall, high, k);
    if (k > 0 && k < 1) {
      const off = toRig(V()).setY(0);
      const push = V(grip.at.x - off.x, 0.5, grip.at.z - off.z).normalize().multiplyScalar(0.22 * Math.sin(k * Math.PI) * (hind ? 1 : 0.6));
      grip.at.add(push);
      grip.tips = grip.tips.map((x) => x.clone().add(push));
    }

    const hip = this.place(names[0]).clone();
    // The foot stands on its toes: its long bone rises from the grip towards the hip.
    const ahead = V(0, 0, 1).applyQuaternion(grip.turn);
    const rise = grip.normal.clone().multiplyScalar(grip.tilt).addScaledVector(ahead, -0.75).add(V().subVectors(hip, grip.at).normalize().multiplyScalar(0.7)).normalize();
    const ankle = grip.at.clone().addScaledVector(rise, this.length(names[2]));
    const knee = V();
    const end = V();
    const pole = V(sign * 0.45, 0.25, hind ? 1 : -1).applyQuaternion(B).addScaledVector(grip.normal, 0.5 * (1 - k));
    reach(hip, ankle, pole, this.length(names[0]), this.length(names[1]), knee, end);
    const bend = knee.clone().sub(hip).cross(end.clone().sub(knee));
    const axis = this.tail[names[0]].clone().cross(this.tail[names[1]]);
    this.place(names[0], turnBetween(this.tail[names[0]], axis, knee.clone().sub(hip), bend), hip);
    this.place(names[1], turnBetween(this.tail[names[1]], axis, end.clone().sub(knee), bend), knee);
    this.place(names[2], turnBetween(this.tail[names[2]], X, grip.at.clone().sub(end), X.clone().applyQuaternion(grip.turn)), end);
    (this.short ??= {})[names[2]] = this.end(names[2]).distanceTo(grip.at);
    this.#digits(digit, s).forEach(([a, b], i) => {
      const from = this.rest[a].clone().sub(this.end0(names[2])).applyQuaternion(grip.turn).add(this.end(names[2]));
      const middle = V();
      const tip = V();
      reach(from, grip.tips[i], grip.normal, this.length(a), this.length(b), middle, tip);
      const flat = X.clone().applyQuaternion(grip.turn).multiplyScalar(i === 3 ? -1 : 1);
      const hint = i === 3 ? X.clone().negate() : X;
      this.place(a, turnBetween(this.tail[a], hint, middle.clone().sub(from), flat), from);
      this.place(b, turnBetween(this.tail[b], hint, tip.clone().sub(middle), flat), middle);
    });
    if (hind) (this.missed ??= {})[s] = Math.max(...this.#digits(digit, s).map(([, b], i) => this.end(b).distanceTo(grip.tips[i])));
  }

  /** The tower comes apart, `t` seconds after it began to. */
  crumble(t) {
    const { p, q } = this;
    this.stones.forEach((n, i) => {
      const c = this.rest[n];
      const [a, b, d] = [Math.sin(i * 12.99) * 43758.5, Math.sin(i * 78.23) * 12543.1, Math.sin(i * 39.43) * 9871.7].map((x) => x - Math.floor(x));
      const late = 0.05 + 0.10 * a + 0.13 * c.y;
      const s = Math.max(0, t - late);
      if (this.bones[n].userData.core) {
        p[n].copy(c).setY(c.y - 2.6 * smooth(s / 0.9));
        q[n].identity();
        return;
      }
      const far = Math.hypot(c.x, c.z);
      const angle = far > 0.05 ? Math.atan2(c.x, c.z) + (b - 0.5) * 0.7 : b * TAU;
      const rest = 0.10 + 0.34 * d * (1 - far * 0.45) + 0.04 * c.y;
      const drop = Math.sqrt(2 * Math.max(0.05, c.y - rest) / 11);
      const k = clamp01(s / drop);
      const settle = clamp01((s - drop) / 0.35);
      const y = s <= 0 ? c.y : k < 1 ? c.y - 5.5 * s * s : rest + 0.10 * Math.sin(settle * Math.PI) * (1 - settle);
      const out = Math.min(far + (0.18 + 0.42 * a) * (0.3 + 0.5 * c.y), 1.06);
      const go = clamp01(k * 0.85 + settle * 0.15);
      p[n].copy(around(s <= 0 ? Math.atan2(c.x, c.z) : mix(Math.atan2(c.x, c.z), angle, go), mix(far, out, go), Math.max(y, Math.min(c.y, rest))));
      if (far < 0.05) p[n].copy(V(Math.sin(angle) * out * go, y, Math.cos(angle) * out * go));
      q[n].setFromAxisAngle(V(b - 0.5, (a - 0.5) * 0.5, d - 0.5).normalize(), (0.5 + 1.6 * a) * go);
    });
  }

  // ---------- For tests, camera and effects ----------

  /** Claw tips of the feet, in metres. */
  claws(hindOnly = false) {
    const out = [];
    for (const [, , , digit, parent] of this.legs) {
      if (hindOnly && parent !== 'pelvis') continue;
      for (const s of ['l', 'r']) for (const [, b] of this.#digits(digit, s)) out.push(this.end(b));
    }
    return out;
  }

  /** How far a point is from the stone: positive outside. Points in metres. */
  offStone(point) {
    const v = point.clone().sub(this.p.tower).applyQuaternion(this.q.tower.clone().invert());
    return Math.hypot(v.x, v.z) - this.radius(Math.atan2(v.x, v.z), v.y);
  }
}

function blendGrip(a, b, k) {
  return {
    at: a.at.clone().lerp(b.at, k),
    turn: new Quaternion().copy(a.turn).slerp(b.turn, k),
    normal: a.normal.clone().lerp(b.normal, k).normalize(),
    tips: a.tips.map((x, i) => x.clone().lerp(b.tips[i], k)),
    tilt: mix(a.tilt, b.tilt, k),
  };
}
