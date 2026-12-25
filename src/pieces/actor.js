import { Matrix4, Vector3 } from 'three';
import { Pawn } from '../duel/pawn.js';
import { blend, REST } from './clip.js';
import { motionsOf, ROSTER } from './roster.js';
import { ARENA, scaleOf } from './sizes.js';
import { bend } from './walk.js';

export const CIRCLE = 1.55; // metres; the walk goes round the arena
const JOIN = 0.38; // seconds to go from one movement to the next

/** Poses that were written for the duel know fewer channels. */
function full(p) {
  for (const [c, v] of Object.entries(REST)) p[c] ??= [...v];
  return p;
}

/** One piece that can stand, walk, attack and die. */
export class Actor {
  constructor(army, rank, model) {
    const { kit } = ROSTER[rank];
    const motions = motionsOf(army, rank);
    const scale = ARENA * scaleOf(army, rank);
    Object.assign(this, { army, rank, scale, motions });
    this.body = new Pawn(army, model, typeof kit === 'function' ? kit(army) : kit);
    this.group = this.body.group;
    this.group.scale.setScalar(scale);
    this.home = { x: 0, z: 0, yaw: 0 };
    this.offset = 0; // so that a crowd does not breathe as one
    this.was = new Matrix4();
    this.reset();
  }

  get radius() {
    return CIRCLE / this.scale;
  }

  reset() {
    this.travel = 0;
    this.stop();
    this.#stand();
    this.body.apply(this.now);
    this.body.resetCape();
  }

  stop() {
    this.action = 'idle';
    this.time = 0;
    this.from = null;
    this.now = this.#poseAt('idle', 0);
  }

  play(action) {
    this.from = this.now;
    this.joined = 0;
    this.action = action;
    this.time = 0;
  }

  /** Seconds that a movement lasts; endless ones have none. */
  get length() {
    return this.motions[this.action].end ?? Infinity;
  }

  #poseAt(action, t) {
    const motion = this.motions[action];
    if (action === 'idle') return full(motion(t + this.offset));
    if (action === 'walk') return full(bend(motion.at(t), this.radius));
    return full(motion.at(Math.min(t, motion.end)));
  }

  /** The attack at t, for whoever has to know where a shot will leave. */
  poseAt(t) {
    return this.#poseAt('attack', t);
  }

  /** The circle turns to the left and starts at home. */
  #stand() {
    const { x, z, yaw } = this.home;
    const a = this.travel / this.radius;
    const r = CIRCLE;
    this.group.rotation.y = yaw + a;
    const lx = r - r * Math.cos(a);
    const lz = r * Math.sin(a);
    this.group.position.set(x + lx * Math.cos(yaw) + lz * Math.sin(yaw), 0, z - lx * Math.sin(yaw) + lz * Math.cos(yaw));
    this.group.updateMatrixWorld(true);
  }

  /** Moves on and returns what happened on the way: [{ type, ... }]. */
  update(delta) {
    const { motions } = this;
    const before = this.time;
    this.time += delta;
    const happened = (motions[this.action].events ?? []).filter((e) => e.t > before && e.t <= this.time);
    let next = this.#poseAt(this.action, this.time);
    if (this.from) {
      this.joined += delta;
      if (this.joined >= JOIN) this.from = null;
      else next = blend(this.from, next, this.joined / JOIN);
    }
    this.now = next;
    // The ring over a staff races while a spell is cast, and stops with its owner.
    const { action, time } = this;
    this.body.spin += delta * (action === 'attack' ? 1.4 + 9 * Math.exp(-(((time - 0.80) / 0.45) ** 2)) : action === 'death' ? Math.max(0, 1.4 - time) : 1.4);
    if (this.action === 'walk') {
      this.was.copy(this.group.matrixWorld);
      this.travel += motions.walk.speed * delta;
      this.#stand();
      this.body.carry(this.was.premultiply(this.group.matrixWorld.clone().invert()));
      // Heels that land, for the sound of steps.
      const { time } = motions.walk;
      if (Math.floor((before / time) * 2) !== Math.floor((this.time / time) * 2)) happened.push({ type: 'step' });
    }
    this.body.apply(next);
    this.body.update(delta);
    if (this.action === 'attack' && this.time >= this.length) this.play('idle');
    return happened;
  }

  /** A point in the piece's own space, in the world. */
  world(x, y, z) {
    return new Vector3(x, y, z).applyMatrix4(this.group.matrixWorld);
  }

  get middle() {
    return this.body.p.pelvis.clone().applyMatrix4(this.group.matrixWorld);
  }
}
