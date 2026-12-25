// Every kind of piece behind one set of words, so that a scene can be written once for all of them.
// Positions are in squares of the board; each rig works in metres in its own space.
import { Group, Matrix4, Quaternion, Vector3 } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ACTS } from '../beasts/acts.js';
import { resting } from '../beasts/flight.js';
import { thrown } from '../beasts/joust.js';
import { dress as dressBeast, fading } from '../beasts/look.js';
import { SQUARE } from '../beasts/rig.js';
import { poseAt } from '../duel/choreography.js';
import { dress as dressHuman } from '../duel/look.js';
import { Pawn } from '../duel/pawn.js';
import { clamp01, mix, smooth } from '../duel/tracks.js';
import { ARMY } from '../models/store.js';
import { REST } from '../pieces/clip.js';
import { motionsOf, ROSTER } from '../pieces/roster.js';
import { KING, SHARE, scaleOf } from '../pieces/sizes.js';
import { makeWalk } from '../pieces/walk.js';

export const RANK = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
/** How tall each piece stands from its feet to its crown, in squares. */
export const TALL = Object.fromEntries(Object.entries(RANK).map(([type, rank]) => [type, KING * SHARE[rank]]));
/** The same with the lance, the staff, the banner and the halo. */
export const HEIGHT = { p: 0.95, b: 1.46, q: 1.45, k: 1.66, n: 1.80, r: 1.31 };
/** From the middle of a person to what a weapon meets, in metres of the model. */
const FRONT = 0.158;

const UP = new Vector3(0, 1, 0);
export const homeYaw = (color) => (color === 'w' ? Math.PI : 0);

/** Poses that were written for the duel know fewer channels. */
export function full(p) {
  for (const [c, v] of Object.entries(REST)) p[c] ??= [...v];
  return p;
}

/** The same pose, `z` metres further ahead. */
export function shifted(p, z) {
  for (const c of ['hips', 'sword', 'shield']) p[c] = [p[c][0], p[c][1], p[c][2] + z];
  p.left = { ...p.left, z: p.left.z + z };
  p.right = { ...p.right, z: p.right.z + z };
  for (const c of ['legs', 'hands']) if (p[c]) p[c] = p[c].map((v, i) => (i === 3 || i === 6 ? v + z : v));
  return p;
}

/** Shared by all: a place on the board and a look. */
class Fighter {
  constructor(type, color) {
    Object.assign(this, { type, color, army: ARMY[color], scale: scaleOf(ARMY[color], RANK[type]), height: HEIGHT[type], tall: TALL[type] });
  }

  /** From its middle to its skin on the side of `from`, in squares. */
  front() {
    return FRONT * this.scale;
  }

  /** How high a lance strikes it, in squares. */
  get breast() {
    return 1.35 * this.scale;
  }

  /** Material of its own, so that only this body burns or freezes. */
  own(mesh) {
    mesh.material = mesh.material.clone();
    this.material = mesh.material;
  }

  put(x, z, yaw = this.group.rotation.y) {
    this.group.position.set(x, 0, z);
    this.group.rotation.set(0, yaw, 0);
    this.group.scale.setScalar(this.scale);
    this.group.updateMatrixWorld(true);
  }

  /** A point in the world, in the space of this fighter. */
  inside(point) {
    return this.group.worldToLocal(point.clone());
  }

  dispose() {
    this.group.removeFromParent();
    this.material?.dispose();
  }
}

// ---------- On foot ----------

/** The death of a pawn, cut out of the duel. */
export class Human extends Fighter {
  constructor(type, color, scene) {
    super(type, color);
    const { kit } = ROSTER[RANK[type]];
    this.motions = motionsOf(this.army, RANK[type]);
    this.body = new Pawn(this.army, scene, typeof kit === 'function' ? kit(this.army) : kit);
    this.group = this.body.group;
    this.mesh = this.body.mesh;
    this.was = new Matrix4();
    this.runs = new Map();
    this.group.scale.setScalar(this.scale);
  }

  dress(sharp, environment) {
    dressHuman(this.body, sharp, environment);
    fading(this.body);
    this.glow = this.body.glow;
  }

  idle(clock) {
    this.set(full(this.motions.idle(clock)));
  }

  idlePose(clock) {
    return full(this.motions.idle(clock));
  }

  set(pose, shift) {
    this.now = pose;
    this.body.apply(pose, shift);
  }

  /** Move the body; its clothes stay behind for a moment. */
  put(x, z, yaw) {
    this.was.copy(this.group.matrixWorld);
    super.put(x, z, yaw);
    const change = this.was.premultiply(this.group.matrixWorld.clone().invert());
    // Clothes that fly after a sprint must not be torn off.
    const e = change.elements;
    const far = Math.hypot(e[12], e[13], e[14]);
    if (far > 1e-5) {
      const most = 0.11;
      if (far > most) for (const i of [12, 13, 14]) e[i] *= most / far;
      this.body.carry(change);
    }
  }

  /** Let clothes hang as they are now. */
  settle(rounds) {
    this.body.resetCape(rounds);
  }

  /** The clothes of another body with the same cut, so that a change of model is not seen. */
  wear(other) {
    this.body.cloths.forEach((cloth, i) => {
      const from = other.body.cloths[i];
      if (!from || from.chains.length !== cloth.chains.length || from.rows !== cloth.rows) { cloth.reset(12); return; }
      cloth.time = from.time;
      cloth.chains.forEach((chain, c) => chain.forEach((node, r) => {
        node.now.copy(from.chains[c][r].now);
        node.before.copy(from.chains[c][r].before);
      }));
    });
    this.body.spin = other.body.spin;
  }

  /** Bring the clothes nearer to how they hang on another body: `share` 1 is all the way. */
  follow(other, share) {
    this.body.cloths.forEach((cloth, i) => {
      const from = other.body?.cloths[i];
      if (from?.chains.length !== cloth.chains.length || from.rows !== cloth.rows) return;
      cloth.chains.forEach((chain, c) => chain.forEach((node, r) => {
        node.now.lerp(from.chains[c][r].now, share);
        node.before.lerp(from.chains[c][r].before, share);
      }));
    });
  }

  write(delta) {
    this.body.spin += delta * (this.haste ?? 1.4);
    this.body.update(delta);
  }

  /**
   * Walking or running `far` squares in `time` seconds: a pose for every distance covered,
   * so a foot on the ground stays where it is whatever the speed.
   */
  stride(far, time) {
    const { walk } = this.motions;
    const metres = far / this.scale;
    const speed = metres / Math.max(0.1, time);
    const hurry = clamp01((speed - 2.2) / 4);
    // Faster means longer steps first, and only then quicker ones.
    const stride = walk.style.glide ? mix(Math.max(0.4, Math.min(walk.stride, metres)), 1.15, hurry) : mix(Math.max(0.5, Math.min(walk.stride * 1.12, metres)), Math.max(2.2, Math.min(5.2, speed / 3.0)), hurry);
    const key = `${stride.toFixed(2)} ${hurry.toFixed(2)}`;
    let run = this.runs.get(key);
    if (!run) {
      const { style } = walk;
      run = makeWalk({
        ...style, stride, time: 1, down: Math.min(0.62, 1.15 / stride), lift: style.glide ? 0.03 : mix(0.06, 0.20, hurry), lean: mix(style.lean ?? 3, style.glide ? 7 : 17, hurry),
        height: (style.height ?? 0.985) - 0.05 * hurry, bob: style.glide ? style.bob : mix(style.bob ?? 0.018, 0.045, hurry),
        arms: this.type === 'b' ? carryStaff : style.arms,
      });
      this.runs.set(key, run);
    }
    return (gone) => full(run.at(gone / this.scale / stride));
  }

  /** What a weapon should meet, in the world. */
  target() {
    return this.body.chest(0.165, 1.35);
  }

  /** The middle of the body, in the world. */
  get middle() {
    return this.body.p.pelvis.clone().applyMatrix4(this.group.matrixWorld);
  }

  // ---------- The end ----------

  /** When the body lies down, and from when to when it goes, in seconds after the blow. */
  get doom() {
    if (this.type === 'q') return { down: 1.75, from: 1.70, to: 2.35, stiff: 0 }; // she takes her time
    return { down: 1.30, from: 1.25, to: 1.85, stiff: 0 };
  }

  /** Its own death. `after` seconds since the blow, `mark` the place that was hit. */
  die(after, mark) {
    const { death } = this.motions;
    const lies = { p: 1.66, q: 2.45, b: 2.24, k: 1.52 }[this.type];
    const rate = lies / this.doom.down;
    this.body.mark(mark, 0.08 + 0.75 * smooth(after / 1.4));
    this.vanish((after - this.doom.from) / (this.doom.to - this.doom.from));
    return full(death.at(Math.min(after * rate, death.end)));
  }

  vanish(k, foreign = 0) {
    this.body.fade(clamp01(k), foreign);
    this.group.visible = k < 1;
  }

  /** It leans back and looks up at what is coming; `k` 0..1. */
  dread(clock, k) {
    const p = this.idlePose(clock);
    p.head = [mix(p.head[0], -0.72, k), p.head[1] * (1 - k), p.head[2]];
    p.chest = [p.chest[0] - 0.24 * k, p.chest[1], p.chest[2]];
    p.shield = [p.shield[0], p.shield[1] + 0.26 * k, p.shield[2] + 0.08 * k];
    return p;
  }

  /** A meteor: frozen or charred through in a moment, still for as long as `breaks`, then gone. `clock` is when it was hit. */
  smite(after, { breaks, pace = 1 }, clock) {
    this.set(this.dread(clock, 1));
    this.body.mark(this.group.position.clone().setY(this.tall * 0.55), 0.10 + 1.75 * smooth(after / (0.15 * pace)));
    this.vanish((after - breaks) / ((this.army === 'volcano' ? 0.22 : 0.50) * pace), 1);
  }

  /**
   * Hit where it stands, by something of the other army. clock: when it was hit first; jolt: how far it is
   * thrown back, 0..1; push: squares along `way`; wound, spread: how far frost or fire has come from there;
   * gone: 0..1 while it falls apart; sink: squares into the ground; fear: how far it looks up.
   */
  hold(clock, { way, jolt = 0, push = 0, wound, spread = 0, gone = 0, sink = 0, fear = 0 }) {
    const p = this.dread(clock, fear);
    p.chest = [p.chest[0] - 0.30 * jolt, p.chest[1] + 0.10 * jolt, p.chest[2]];
    p.head = [p.head[0] + 0.16 * jolt, p.head[1], p.head[2] + 0.10 * jolt];
    p.hips = [p.hips[0], p.hips[1] - 0.05 * jolt, p.hips[2] - 0.09 * jolt];
    p.hipsTurn = [p.hipsTurn[0] - 0.08 * jolt, p.hipsTurn[1], p.hipsTurn[2]];
    for (const hand of ['sword', 'shield']) p[hand] = [p[hand][0] * (1 + 0.14 * jolt), p[hand][1] + 0.05 * jolt, p[hand][2] + 0.05 * jolt];
    this.group.position.set(this.group.position.x + way.x * push, -sink, this.group.position.z + way.z * push);
    this.group.updateMatrixWorld(true);
    this.set(p);
    this.body.mark(wound, spread);
    this.vanish(gone, 1);
  }

  /** Thrown out of the saddle's way by a lance: `way` is the direction of the blow. */
  flung(after, way, clock, power = 1) {
    const f = thrown(after, power);
    const k = smooth(after / 0.10);
    const o = full(poseAt('fallen', 5.36));
    const own = this.idlePose(clock);
    o.hips = [0, 1, 0];
    o.hipsTurn = [0.1 * k, 0, 0];
    o.chest = [0.75 * k, 0.25 * k, 0];
    o.head = [0.6 * k, 0, 0];
    o.sword = own.sword; o.blade = own.blade; o.edge = own.edge;
    o.shield = own.shield; o.face = own.face; o.top = own.top;
    o.left = own.left; o.right = own.right;
    o.legs = [k, 0.20, 0.42, 0.62, -0.18, 0.30, 0.50];
    o.hands = [k, 0.52, 1.18, 0.62, -0.50, 1.28, 0.58];
    this.set(o);
    const yaw = Math.atan2(-way.x, -way.z);
    const side = new Vector3().crossVectors(UP, way);
    this.group.position.copy(this.from).addScaledVector(way, f.ahead / SQUARE).addScaledVector(side, f.side / SQUARE);
    this.group.rotation.set(0, yaw, 0);
    const middle = new Vector3(0, 1.0 * this.scale, 0);
    this.group.rotateX(f.spin * 0.5).rotateZ(f.spin * 0.10);
    this.group.position.add(middle).sub(middle.clone().applyQuaternion(this.group.quaternion));
    this.group.position.y += f.up / SQUARE;
    this.group.updateMatrixWorld(true);
    this.vanish(f.gone);
  }

  /** Under the tower: `room` squares are left between the stone and the board. */
  crushed(room) {
    const k = clamp01(room / (this.tall * 0.96));
    this.group.visible = k > 0.05;
    this.group.scale.set(this.scale * (1 + 0.15 * (1 - k)), this.scale * Math.max(0.03, k), this.scale * (1 + 0.15 * (1 - k)));
    this.group.updateMatrixWorld(true);
  }

  restore() {
    this.body.loose = null;
    this.body.mark(null, 0);
    this.body.fade(0);
    this.haste = 1.4;
    this.group.visible = true;
  }
}

/** A bishop who runs carries his staff low beside him. */
function carryStaff(p, { late }) {
  p.sword = [-0.36, 0.98 + 0.02 * late, 0.10 + 0.08 * late];
  p.blade = [-0.10, 0.55, 0.83];
  p.edge = [0.9, 0.1, 0];
  p.shield = [0.22, 1.09, 0.30 + 0.03 * late];
}

// ---------- On four hooves and on a tower ----------

class Beast extends Fighter {
  constructor(type, color, scene) {
    super(type, color);
    this.kind = ACTS[RANK[type]];
    this.rig = this.kind.make(this.army, scene);
    this.group = this.rig.group;
    this.mesh = this.rig.mesh;
  }

  dress(sharp, environment) {
    dressBeast(this.rig, sharp, environment, this.kind.low);
    this.glow = this.rig.glow;
  }

  /** How much larger it is than the models were made for. */
  get grown() {
    return this.scale * SQUARE;
  }

  idle(clock) {
    this.kind.idle(this.rig, clock);
  }

  write() {
    this.rig.write();
  }

  settle() {}

  wear() {}

  mark() {}

  restore() {
    this.rig.fate();
    this.group.visible = true;
  }

  vanish(k) {
    this.group.visible = k < 1;
  }
}

export class Knight extends Beast {
  /** Turn the whole animal about its own middle; it stands at (x, z) metres in its own space. */
  turn(angle, x = 0, z = 0) {
    const { rig } = this;
    const about = new Vector3(x, 0, z);
    const q = new Group().quaternion.setFromAxisAngle(UP, angle);
    for (const n of Object.keys(rig.bones)) {
      if (n === 'root') continue;
      rig.p[n].sub(about).applyQuaternion(q).add(about);
      rig.q[n].premultiply(q);
    }
  }

  /** The horse is long and narrow. */
  front(from) {
    const at = this.inside(from).setY(0).normalize();
    return this.grown / Math.hypot(at.x / 0.13, at.z / 0.34);
  }

  get breast() {
    return 0.56 * this.grown;
  }

  target(from) {
    const at = this.group.position.clone();
    const way = from.clone().sub(at).setY(0).normalize();
    return at.addScaledVector(way, this.front(from)).setY(0.54 * this.grown);
  }

  get middle() {
    return this.rig.world(this.rig.p.trunk);
  }

  get doom() {
    return { down: 0.85, from: 0.95, to: 1.75, stiff: 0.75 };
  }

  die(after) {
    const fate = this.kind.die(this.rig, Math.min(after * 1.45, this.kind.dying.end));
    this.rig.fate(fate);
    this.group.visible = fate.gone < 1;
  }

  /** The horse shies and both look up. */
  dread(clock, k) {
    const { rig } = this;
    const o = this.kind.standing(rig, clock);
    o.rear = 0.42 * k;
    for (const l of ['fl', 'fr']) o.hooves[l] = { ...o.hooves[l], tuck: 0.8 * smooth(k * 2) };
    o.neck = { bend: -0.22 * k, turn: 0.10 * k };
    o.rider = { lean: -0.16 * k, look: new Vector3(0, 2.2 + 3.4 * k, 3) };
    rig.pose(o);
  }

  smite(after, { breaks, pace = 1 }, clock) {
    this.dread(clock, 1);
    const gone = clamp01((after - breaks) / ((this.army === 'volcano' ? 0.26 : 0.52) * pace));
    this.rig.fate({ stiff: smooth(after / (0.13 * pace)), gone, foreign: 1 });
    this.group.visible = gone < 1;
  }

  hold(clock, { way, jolt = 0, push = 0, wound, spread = 0, gone = 0, sink = 0, fear = 0 }) {
    this.dread(clock, Math.max(fear, 0.55 * jolt));
    this.group.position.addScaledVector(way, push).setY(-sink);
    this.group.updateMatrixWorld(true);
    this.rig.fate({ stiff: spread > 0 ? 1 : 0, gone: clamp01(gone), foreign: 1, wound, reach: spread });
    this.group.visible = gone < 1;
  }

  /** Bowled over: it rears and is thrown back while it turns to ice or ash. */
  flung(after, way, clock, power = 1) {
    const { rig } = this;
    const o = this.kind.standing(rig, clock);
    const k = smooth(after / 0.22);
    o.rear = 0.9 * k;
    for (const l of ['fl', 'fr']) o.hooves[l] = { ...o.hooves[l], tuck: k };
    o.rider = { lean: -0.35 * k, twist: 0.3 * k };
    o.neck = { bend: -0.25 * k, turn: 0.2 * k };
    rig.pose(o);
    const s = Math.max(0, after);
    this.group.position.copy(this.from).addScaledVector(way, Math.min(1.15, 3.7 * power * s * (1 - 0.35 * s)));
    this.group.rotation.set(0, Math.atan2(-way.x, -way.z), 0);
    this.group.rotateX(-0.45 * smooth(after / 0.5)).rotateZ(0.35 * smooth(after / 0.6));
    this.group.position.y = 0.10 * Math.sin(clamp01(after / 0.55) * Math.PI);
    this.group.updateMatrixWorld(true);
    const gone = clamp01((after - 0.12) / 0.42);
    rig.fate({ stiff: smooth(after / 0.14), gone });
    this.group.visible = gone < 1;
  }

  crushed(room) {
    const k = clamp01(room / (this.tall * 0.96));
    this.group.visible = k > 0.06;
    this.rig.fate({ stiff: 1 - k, gone: 0.5 * (1 - k) });
    this.group.scale.set(this.scale, this.scale * Math.max(0.03, k), this.scale);
    this.group.updateMatrixWorld(true);
  }
}

export class Rook extends Beast {
  front(from) {
    const at = this.inside(from);
    return this.rig.radius(Math.atan2(at.x, at.z), 1.6) * this.scale;
  }

  get breast() {
    return 0.61 * this.grown;
  }

  target(from) {
    const at = this.group.position.clone();
    const way = from.clone().sub(at).setY(0).normalize();
    return at.addScaledVector(way, this.front(from)).setY(0.61 * this.grown);
  }

  get middle() {
    return this.rig.world(new Vector3(0, 1.5, 0));
  }

  get doom() {
    return { down: 1.45, from: 1.25, to: 1.95, stiff: 0.4 };
  }

  /** The animal stiffens, then the tower comes down and its stones sink away. */
  die(after) {
    const { rig, kind } = this;
    const fate = kind.die(rig, Math.min(after * 1.75, kind.dying.end));
    rig.fate(fate);
    this.#sink((after - 1.45) / 0.5);
  }

  /** The dragon lifts its head and roars at the sky. */
  dread(clock, k) {
    this.rig.pose({ ...resting(clock), nod: -0.55 * k, jaw: 0.9 * k });
  }

  /** The beast and its tower, both. */
  smite(after, { breaks, pace = 1 }, clock) {
    const { rig } = this;
    this.dread(clock, 1);
    const s = (after - breaks) / pace;
    if (s > 0) rig.crumble(s * 1.9);
    rig.fate({ stiff: smooth(after / (0.13 * pace)), gone: clamp01((s - 0.10) / 0.42), foreign: 1 });
    this.#sink((s - 0.40) / 0.34);
  }

  /** The dragon and its tower: the whole of it burns or freezes, and the stones come down last. */
  hold(clock, { way, jolt = 0, push = 0, wound, spread = 0, gone = 0, sink = 0, fear = 0 }) {
    const { rig } = this;
    this.dread(clock, Math.max(fear, 0.6 * jolt));
    this.group.position.addScaledVector(way, push * 0.4);
    if (gone > 0) rig.crumble(gone * 1.5);
    rig.fate({ stiff: spread > 0 ? 1 : 0, gone: clamp01((gone - 0.08) / 0.75), foreign: 1, wound, reach: spread });
    this.#sink((gone - 0.35) / 0.65);
    this.group.position.y -= sink;
    this.group.updateMatrixWorld(true);
  }

  /** The tower bursts at once. */
  flung(after, way, clock) {
    const { rig } = this;
    this.kind.idle(rig, clock);
    if (after > 0) rig.crumble(after * 1.9);
    rig.fate({ stiff: smooth(after / 0.12), gone: clamp01((after - 0.06) / 0.36) });
    this.#sink((after - 0.42) / 0.38);
  }

  crushed(room, after, clock) {
    const near = clamp01(1 - room / this.tall);
    this.kind.idle(this.rig, clock);
    if (near > 0) this.rig.crumble(near * 0.35 + Math.max(0, after) * 1.6);
    this.rig.fate({ stiff: near, gone: near });
    this.#sink(after / 0.45);
  }

  #sink(k) {
    this.group.position.y = -0.66 * smooth(k);
    this.group.visible = k < 1;
    this.group.updateMatrixWorld(true);
  }
}

/** A simple shape without joints, used when a model is missing. The object itself moves. */
export class Shape {
  constructor(type, color, object) {
    Object.assign(this, { type, color, army: ARMY[color], group: object, simple: true, height: 0.9, tall: 0.9 });
    this.size = object.scale.clone();
    this.turn = object.quaternion.clone();
  }

  put(x, z) {
    this.group.position.set(x, 0, z);
  }

  front() {
    return 0.24;
  }

  get breast() {
    return 0.45;
  }

  target(from) {
    const at = this.group.position.clone();
    return at.addScaledVector(from.clone().sub(at).setY(0).normalize(), 0.24).setY(0.45);
  }

  get middle() {
    return this.group.position.clone().setY(this.group.position.y + 0.45);
  }

  get doom() {
    return { down: 0.7, from: 0.5, to: 1.1 };
  }

  die(after) {
    const k = smooth(after / 1.1);
    this.group.scale.copy(this.size).multiplyScalar(Math.max(0.001, 1 - k));
    this.group.quaternion.copy(this.turn).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -1.2 * k));
    this.group.visible = k < 1;
  }

  flung(after, way) {
    this.die(after * 1.6);
    this.group.position.copy(this.from).addScaledVector(way, 1.6 * smooth(after / 0.7));
  }

  dread() {}

  hold(clock, { way, jolt = 0, push = 0, gone = 0, sink = 0 }) {
    this.die(Math.max(0, gone) * 1.1);
    this.group.position.addScaledVector(way, push + 0.04 * jolt).setY(-sink);
  }

  smite(after, { breaks, pace = 1 }) {
    this.die(Math.max(0, after - breaks) * 1.6 / pace);
  }

  crushed(room) {
    const k = clamp01(room / this.height);
    this.group.scale.set(this.size.x, this.size.y * Math.max(0.02, k), this.size.z);
    this.group.visible = k > 0.05;
  }

  idle() {}
  settle() {}
  write() {}

  restore() {
    this.group.scale.copy(this.size);
    this.group.quaternion.copy(this.turn);
    this.group.visible = true;
  }

  dispose() {}
}

const KIND = { p: Human, b: Human, q: Human, k: Human, n: Knight, r: Rook };

/**
 * A body for a piece. shared: use the scene and its material as they are; otherwise the
 * skeleton is copied and the material is the body's own.
 */
export function makeFighter(type, color, scene, { shared = false, sharp = 1, environment = null } = {}) {
  const fighter = new KIND[type](type, color, shared ? scene : clone(scene));
  if (!shared) fighter.own(fighter.mesh);
  fighter.dress(sharp, environment);
  // The volcano is dark stone on dark squares: lift it a little. Snow on a tower must not glare.
  const { material } = fighter.mesh;
  if (material?.color) material.color.setScalar(type === 'r' && color === 'w' ? 0.72 : color === 'b' ? (type === 'n' ? 1.75 : 1.4) : 1);
  return fighter;
}
