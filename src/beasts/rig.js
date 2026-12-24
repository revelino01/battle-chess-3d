import { Group, Quaternion, Vector3 } from 'three';
import { turnBetween } from '../duel/ik.js';

/** The models are built in metres; a square of the board is this wide. */
export const SQUARE = 2.6;
export const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const Q = () => new Quaternion();
export const RAD = Math.PI / 180;
export const about = (axis, angle) => Q().setFromAxisAngle(axis, angle);
export const X = V(1, 0, 0);
export const Y = V(0, 1, 0);
export const Z = V(0, 0, 1);

/** The same turn seen in a mirror that swaps left and right. */
export const mirrored = (q) => new Quaternion(q.x, -q.y, -q.z, q.w);

/**
 * A skeleton whose bones all rest without rotation, so a bone's turn is how far
 * it is from the pose it was modelled in. Works in metres in the space of
 * `group`: z ahead, x to the left, y up. The group scales it to the board.
 */
export class Rig {
  constructor(name, army, model) {
    this.army = army;
    this.group = new Group();
    this.group.name = `${name}-${army}`;
    this.group.scale.setScalar(1 / SQUARE);
    this.group.add(model);
    this.bones = {};
    this.rest = {};
    this.tail = {};
    this.group.updateMatrixWorld(true);
    const undo = this.group.matrixWorld.clone().invert();
    model.traverse((node) => {
      if (node.isSkinnedMesh) this.mesh = node;
      if (!node.isBone) return;
      this.bones[node.name] = node;
      this.rest[node.name] = node.getWorldPosition(V()).applyMatrix4(undo);
      if (node.userData.tail) this.tail[node.name] = V(...node.userData.tail);
    });
    // Skinned bounds change with every pose.
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.p = {};
    this.q = {};
    for (const n of Object.keys(this.bones)) {
      this.p[n] = this.rest[n].clone();
      this.q[n] = Q();
    }
  }

  /** The bones of a chain: base_0, base_1 and so on. */
  chain(base, end = '') {
    const out = [];
    for (let i = 0; this.bones[`${base}_${i}${end}`]; i++) out.push(`${base}_${i}${end}`);
    return out;
  }

  length(name) {
    return this.tail[name].length();
  }

  /** Put a bone where its parent carries it, unless told otherwise. */
  place(name, turn, at) {
    const parent = this.bones[name].parent.name;
    const p = this.p[name];
    if (at) p.copy(at);
    else p.copy(this.rest[name]).sub(this.rest[parent]).applyQuaternion(this.q[parent]).add(this.p[parent]);
    this.q[name].copy(turn ?? this.q[parent]);
    return p;
  }

  /** The turn that points a bone along `way`, with its resting `hint` towards `side`. */
  aim(name, way, side, hint = Y) {
    return turnBetween(this.tail[name], hint, way, side);
  }

  /** The far end of a bone. */
  end(name) {
    return this.tail[name].clone().applyQuaternion(this.q[name]).add(this.p[name]);
  }

  /** A point fixed to a bone, given where it was in the modelled pose; in metres. */
  on(name, restPoint) {
    return restPoint.clone().sub(this.rest[name]).applyQuaternion(this.q[name]).add(this.p[name]);
  }

  /** From the space of the model to the board. */
  world(point) {
    this.group.updateMatrixWorld(true);
    return point.clone().applyMatrix4(this.group.matrixWorld);
  }

  /** Hand the pose to the skeleton. */
  write() {
    const back = Q();
    for (const [name, bone] of Object.entries(this.bones)) {
      const parent = bone.parent.isBone ? bone.parent.name : null;
      if (!parent) {
        bone.position.copy(this.p[name]);
        bone.quaternion.copy(this.q[name]);
        continue;
      }
      back.copy(this.q[parent]).invert();
      bone.position.subVectors(this.p[name], this.p[parent]).applyQuaternion(back);
      bone.quaternion.copy(back).multiply(this.q[name]);
    }
  }
}
