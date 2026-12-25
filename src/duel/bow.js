import { Quaternion, Vector3 } from 'three';
import { turnBetween } from './ik.js';

const V = (v) => new Vector3().copy(v ?? { x: 0, y: 0, z: 0 });
const Q = () => new Quaternion();
/** The arrow lies beside the bow, on the side that she faces. */
const BESIDE = 0.022;

/**
 * The longbow of the ice queen. The string never stretches: how far it is drawn decides how far
 * both limbs bend. Its own space: x towards the target, y up along the bow, z to the front.
 */
export class Bow {
  constructor(body) {
    this.body = body;
    const { along, ahead } = body.limbs.l;
    this.axes = [ahead, along, V().crossVectors(ahead, along)];
    const { rest } = body;
    const local = (name) => {
      const p = V(rest[name]).sub(rest.shield);
      return this.axes.map((a) => p.dot(a));
    };
    this.hinge = { top: local('limbtop'), foot: local('limbfoot') };
    this.tip = { top: local('cordtop'), foot: local('cordfoot') };
    this.nock = local('nock');
    this.brace = -this.nock[0];
    this.length = this.#length(this.brace, 0);
    this.reach = V(body.tail.arrow).length();
  }

  /** The end of a limb that has bent by an angle. */
  #end(name, angle) {
    const [hx, hy] = this.hinge[name];
    const [x, y] = [this.tip[name][0] - hx, this.tip[name][1] - hy];
    const a = name === 'top' ? angle : -angle;
    return [hx + x * Math.cos(a) - y * Math.sin(a), hy + x * Math.sin(a) + y * Math.cos(a)];
  }

  #length(d, angle) {
    return ['top', 'foot'].reduce((sum, name) => {
      const [x, y] = this.#end(name, angle);
      return sum + Math.hypot(x + d, y - this.nock[1]);
    }, 0);
  }

  /** How far both limbs bend for a string drawn to `d`. */
  bend(d) {
    let [low, high] = [-0.25, 0.9];
    for (let i = 0; i < 22; i++) {
      const middle = (low + high) / 2;
      // Drawn, a string that is still too long means that the limbs must come in further.
      if (this.#length(Math.max(d, this.brace), middle) > this.length) low = middle;
      else high = middle;
    }
    // Past its rest the string only swings; the limbs stay.
    return d < this.brace ? 0 : (low + high) / 2;
  }

  /** A point of the bow in the space of the fighter. */
  at([x, y, z = 0]) {
    const { p, q } = this.body;
    return V().addScaledVector(this.axes[0], x).addScaledVector(this.axes[1], y).addScaledVector(this.axes[2], z).applyQuaternion(q.shield).add(p.shield);
  }

  way(k) {
    return V(this.axes[k]).applyQuaternion(this.body.q.shield);
  }

  /** Called as soon as the left hand is where it should be. */
  string(d, twist) {
    const { p, q } = this.body;
    q.shield.multiply(Q().setFromAxisAngle(this.axes[1], twist));
    const angle = this.bend(d);
    for (const name of ['top', 'foot']) {
      q[`limb${name}`].copy(q.shield).multiply(Q().setFromAxisAngle(this.axes[2], name === 'top' ? angle : -angle));
      p[`limb${name}`].copy(this.at(this.hinge[name]));
      q[`cord${name}`].copy(q[`limb${name}`]);
      p[`cord${name}`].copy(this.at(this.#end(name, angle)));
    }
    q.nock.copy(q.shield);
    p.nock.copy(this.at([-d, this.nock[1]]));
  }

  /** From the string to the place on the bow where the arrow lies. */
  line() {
    return this.at([0, this.nock[1], BESIDE]).sub(this.body.p.nock).normalize();
  }

  /** How the right hand sits on the string: the fingers round it, the knuckles towards the bow. */
  hook(limb) {
    return turnBetween(limb.along, limb.ahead, this.way(1), this.line());
  }

  /** on: 0 in the hand, 1 on the string. size: an arrow that is not there yet has none. */
  arrow([on, size]) {
    const { p, q, rest, bones, limbs: { r } } = this.body;
    q.arrow.copy(q.weapon);
    p.arrow.copy(rest.arrow).sub(rest.weapon).applyQuaternion(q.weapon).add(p.weapon);
    if (on > 0) {
      const line = this.line();
      q.arrow.slerp(turnBetween(r.along, r.ahead, line, this.way(1)), Math.min(1, on));
      p.arrow.lerp(p.nock, Math.min(1, on));
    }
    bones.arrow.scale.setScalar(Math.max(0.001, size));
  }

  /** The point of the arrow, in the space of the fighter. */
  get point() {
    const { p, q, limbs } = this.body;
    return V(limbs.r.along).multiplyScalar(this.reach).applyQuaternion(q.arrow).add(p.arrow);
  }

  /** Both ends of the bow and of the arrow, in the world. */
  ends() {
    const { p, group, bones } = this.body;
    const list = [p.cordtop, p.cordfoot];
    if (bones.arrow.scale.x > 0.5) list.push(p.arrow, this.point);
    return list.map((v) => V(v).applyMatrix4(group.matrixWorld));
  }
}
