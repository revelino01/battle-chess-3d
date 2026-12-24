import { Euler, Group, Matrix3, Quaternion, Vector3 } from 'three';
import { reach, turnBetween } from './ik.js';
import { clamp01 } from './tracks.js';

const V = () => new Vector3();
const Q = () => new Quaternion();
const vec = (a) => new Vector3(a[0], a[1], a[2]);
const euler = new Euler();
const FINGERS = ['index', 'middle', 'ring', 'pinky'];
const CAPE = { columns: 3, rows: 4 };

/**
 * One fighter. All bones rest without rotation, so a bone's turn is simply how
 * far it is from the pose it was modelled in. Works in the space of `group`:
 * z ahead, x to the left, y up.
 */
export class Pawn {
  constructor(army, model) {
    this.army = army;
    this.group = new Group();
    this.group.name = `pawn-${army}`;
    this.group.add(model);
    this.bones = {};
    this.rest = {};
    this.tail = {};
    model.updateMatrixWorld(true);
    model.traverse((node) => {
      if (node.isSkinnedMesh) this.mesh = node;
      if (node.isBone) {
        this.bones[node.name] = node;
        this.rest[node.name] = node.getWorldPosition(V());
        if (node.userData.tail) this.tail[node.name] = vec(node.userData.tail);
      }
    });
    // Skinned bounds change with every pose; the fighters are always in view.
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.p = Object.fromEntries(Object.keys(this.bones).map((n) => [n, this.rest[n].clone()]));
    this.q = Object.fromEntries(Object.keys(this.bones).map((n) => [n, Q()]));
    this.#measure();
    this.#makeCape();
  }

  #measure() {
    const { rest } = this;
    const between = (a, b) => rest[b].clone().sub(rest[a]);
    this.limbs = {};
    for (const s of ['l', 'r']) {
      const sign = s === 'l' ? 1 : -1;
      const arm = between(`upperarm_${s}`, `hand_${s}`);
      const upper = between(`upperarm_${s}`, `lowerarm_${s}`);
      const lower = between(`lowerarm_${s}`, `hand_${s}`);
      const elbow = upper.clone().addScaledVector(arm, -upper.dot(arm) / arm.lengthSq()).normalize();
      const leg = between(`thigh_${s}`, `foot_${s}`);
      const thigh = between(`thigh_${s}`, `calf_${s}`);
      const calf = between(`calf_${s}`, `foot_${s}`);
      const index = rest[`index_01_${s}`];
      const pinky = rest[`pinky_01_${s}`];
      const along = index.clone().sub(pinky).normalize(); // along the handle, towards the thumb
      const knuckles = V();
      for (const f of FINGERS) knuckles.add(rest[`${f}_01_${s}`]);
      const ahead = knuckles.multiplyScalar(0.25).sub(rest[`hand_${s}`]).normalize();
      ahead.addScaledVector(along, -ahead.dot(along)).normalize();
      const palm = V().crossVectors(along, ahead);
      if (palm.dot(rest[`middle_02_${s}`].clone().sub(rest[`middle_01_${s}`])) < 0) palm.negate();
      const kneeHint = thigh.clone().addScaledVector(leg, -thigh.dot(leg) / leg.lengthSq());
      kneeHint.z = Math.max(kneeHint.z, 0.02);
      this.limbs[s] = {
        sign, elbow, along, ahead, palm,
        upper, lower, upperLength: upper.length(), lowerLength: lower.length(),
        thigh, calf, thighLength: thigh.length(), calfLength: calf.length(),
        knee: new Vector3(0, 0, 1),
        curl: V().crossVectors(ahead, palm).normalize(),
        item: s === 'r' ? 'weapon' : 'shield',
        grip: rest[s === 'r' ? 'weapon' : 'shield'].clone().sub(rest[`hand_${s}`]),
        ball: between(`foot_${s}`, `ball_${s}`),
        ankle: rest[`foot_${s}`].y,
      };
    }
    // Hands stay closed round a handle.
    this.fingers = [];
    for (const s of ['l', 'r']) {
      const { curl, along, palm, ahead } = this.limbs[s];
      for (const f of FINGERS) {
        [1.02, 1.42, 0.85].forEach((angle, k) => this.fingers.push([`${f}_0${k + 1}_${s}`, Q().setFromAxisAngle(curl, angle), angle]));
      }
      const thumbAxis = V().crossVectors(this.rest[`thumb_03_${s}`].clone().sub(this.rest[`thumb_02_${s}`]).normalize(), palm.clone().multiplyScalar(0.55).addScaledVector(ahead, 0.55).addScaledVector(along, -0.35)).normalize();
      [0.35, 0.60, 0.55].forEach((angle, k) => this.fingers.push([`thumb_0${k + 1}_${s}`, Q().setFromAxisAngle(thumbAxis, angle), angle]));
    }
  }

  /** Put a bone where its parent carries it, unless told otherwise. */
  #place(name, turn, at) {
    const bone = this.bones[name];
    const parent = bone.parent.name;
    const p = this.p[name];
    if (at) p.copy(at);
    else p.copy(this.rest[name]).sub(this.rest[parent]).applyQuaternion(this.q[parent]).add(this.p[parent]);
    if (turn) this.q[name].copy(turn);
    else this.q[name].copy(this.q[parent]);
  }

  /** `shift` moves a weapon so that it meets its target: { sword?: Vector3, shield?: Vector3 }. */
  apply(pose, shift = {}) {
    const { q, p, rest } = this;
    const turn = (e) => Q().setFromEuler(euler.set(e[0], e[1], e[2], 'YXZ'));
    const hips = turn(pose.hipsTurn);
    const chest = turn(pose.chest);
    const head = turn(pose.head); // the head turns on its own, so the eyes stay on the enemy

    // Legs decide how high the hips can be.
    const ankles = {};
    const at = vec(pose.hips);
    for (const s of ['l', 'r']) {
      const foot = s === 'l' ? pose.left : pose.right;
      const limb = this.limbs[s];
      const flat = Q().setFromAxisAngle(new Vector3(0, 1, 0), foot.yaw - (s === 'l' ? 0.06 : -0.06));
      const tip = flat.clone().multiply(Q().setFromAxisAngle(new Vector3(1, 0, 0), foot.pitch));
      const ball = new Vector3(foot.x, 0.012 + foot.lift, foot.z).add(V().copy(limb.ball).setY(0).applyQuaternion(flat));
      const ankle = ball.clone().sub(V().copy(limb.ball).applyQuaternion(tip));
      ankle.y = Math.max(ankle.y, limb.ankle * 0.9);
      let bent = 0;
      if (pose.legs?.[0] > 0) {
        const k = s === 'l' ? 1 : 4;
        bent = clamp01(pose.legs[0]);
        ankle.lerp(new Vector3(pose.legs[k], pose.legs[k + 1], pose.legs[k + 2]), bent);
      }
      ankles[s] = { ankle, tip, bent };
    }
    for (const s of ['l', 'r']) {
      const limb = this.limbs[s];
      const socket = V().copy(rest[`thigh_${s}`]).sub(rest.pelvis).applyQuaternion(hips);
      const { ankle, bent } = ankles[s];
      const longest = (limb.thighLength + limb.calfLength) * 0.992;
      const flat = Math.hypot(at.x + socket.x - ankle.x, at.z + socket.z - ankle.z);
      const top = ankle.y + Math.sqrt(Math.max(0.01, longest ** 2 - flat ** 2)) - socket.y;
      if (!bent && at.y > top) at.y = top;
    }

    q.root.identity();
    p.root.set(0, 0, 0);
    this.#place('pelvis', hips, at);
    this.#place('spine_01', hips.clone().slerp(chest, 0.34));
    this.#place('spine_02', hips.clone().slerp(chest, 0.70));
    this.#place('spine_03', chest);
    this.#place('neck_01', chest.clone().slerp(head, 0.45));
    this.#place('head', head);

    for (const s of ['l', 'r']) this.#arm(s, pose, shift, chest);
    for (const s of ['l', 'r']) this.#leg(s, ankles[s], hips);
    for (const [name, curl] of this.fingers) {
      const parent = this.bones[name].parent.name;
      const open = pose.hands ? 1 - 0.55 * clamp01(pose.hands[0]) : 1;
      this.#place(name, q[parent].clone().multiply(open < 1 ? Q().slerp(curl, open) : curl));
    }
  }

  #arm(s, pose, shift, chest) {
    const { q, p, rest } = this;
    const limb = this.limbs[s];
    const right = s === 'r';
    const holder = right ? 'sword' : 'shield';
    const grip = vec(pose[holder]);
    if (shift[holder]) grip.add(shift[holder]);
    // The item fixes the hand, not the other way round.
    const item = right ? turnBetween(limb.along, limb.ahead, vec(pose.blade).normalize(), vec(pose.edge))
      : turnBetween(limb.ahead, limb.along, vec(pose.face).normalize(), vec(pose.top));
    const free = pose.hands ? clamp01(pose.hands[0]) : 0;
    const hand = grip.clone().sub(V().copy(limb.grip).applyQuaternion(item));
    if (free > 0) hand.lerp(new Vector3(...pose.hands.slice(right ? 4 : 1, right ? 7 : 4)), free);

    // The collar bone helps with a long or high reach.
    this.#place(`clavicle_${s}`, chest);
    const socket = V().copy(rest[`upperarm_${s}`]).sub(rest[`clavicle_${s}`]).applyQuaternion(chest).add(p[`clavicle_${s}`]);
    const want = hand.clone().sub(socket);
    const strain = clamp01((want.length() / (limb.upperLength + limb.lowerLength) - 0.62) / 0.38);
    const now = socket.clone().sub(p[`clavicle_${s}`]).normalize();
    const lift = clamp01(want.y / 0.5) * 0.30 + strain * 0.20;
    const pull = Q().setFromUnitVectors(now, now.clone().lerp(want.clone().normalize(), lift).normalize());
    this.#place(`clavicle_${s}`, pull.multiply(chest));
    const shoulder = V().copy(rest[`upperarm_${s}`]).sub(rest[`clavicle_${s}`]).applyQuaternion(q[`clavicle_${s}`]).add(p[`clavicle_${s}`]);

    // Elbows hang down and out, and swing back when the hand is high.
    const pole = new Vector3(limb.sign * 0.75, -0.85, -0.35).applyQuaternion(Q().slerp(chest, 0.8));
    if (want.y > 0) pole.add(new Vector3(limb.sign * 0.5 * want.y / 0.4, 0, 0));
    const elbow = V();
    const wrist = V();
    this.inReach = reach(shoulder, hand, pole, limb.upperLength, limb.lowerLength, elbow, wrist);
    const line = wrist.clone().sub(shoulder);
    const bend = elbow.clone().sub(shoulder).addScaledVector(line, -elbow.clone().sub(shoulder).dot(line) / line.lengthSq());
    const upper = turnBetween(limb.upper, limb.elbow, elbow.clone().sub(shoulder), bend);
    let lower = turnBetween(limb.lower, limb.elbow, wrist.clone().sub(elbow), bend);
    const palm = item.clone();
    if (free > 0) palm.slerp(lower, free);
    // Half of the hand's twist is taken by the forearm, as in a real arm.
    const axis = wrist.clone().sub(elbow).normalize();
    const twist = palm.clone().multiply(lower.clone().invert());
    const along = axis.x * twist.x + axis.y * twist.y + axis.z * twist.z;
    let angle = 2 * Math.atan2(along, twist.w);
    angle = Math.atan2(Math.sin(angle), Math.cos(angle));
    lower = Q().setFromAxisAngle(axis, angle * 0.62).multiply(lower);
    this.#place(`upperarm_${s}`, Q().setFromAxisAngle(elbow.clone().sub(shoulder).normalize(), angle * 0.12).multiply(upper));
    this.#place(`lowerarm_${s}`, lower, elbow);
    this.#place(`hand_${s}`, palm, wrist);
    this.#place(`pauldron_${s}`, q[`clavicle_${s}`].clone().slerp(q[`upperarm_${s}`], 0.42));
    this.#place(`elbow_${s}`, upper.slerp(lower, 0.5), elbow);
    const drop = grip.clone();
    this.#place(limb.item, item);
    if (free > 0) p[limb.item].lerp(drop, free);
  }

  #leg(s, { ankle, tip, bent }, hips) {
    const { q, p, rest } = this;
    const limb = this.limbs[s];
    const socket = V().copy(rest[`thigh_${s}`]).sub(rest.pelvis).applyQuaternion(hips).add(p.pelvis);
    const ahead = new Vector3(0, 0, 1).applyQuaternion(tip).setY(0).normalize();
    const front = new Vector3(limb.sign * 0.12, 0, 1).applyQuaternion(hips);
    const pole = ahead.multiplyScalar(1 - bent).addScaledVector(front, 0.6 + bent);
    const knee = V();
    const end = V();
    reach(socket, ankle, pole, limb.thighLength, limb.calfLength, knee, end);
    const line = end.clone().sub(socket);
    const bend = knee.clone().sub(socket).addScaledVector(line, -knee.clone().sub(socket).dot(line) / line.lengthSq());
    if (bend.lengthSq() < 1e-6) bend.copy(pole);
    const thigh = turnBetween(limb.thigh, limb.knee, knee.clone().sub(socket), bend);
    const calf = turnBetween(limb.calf, limb.knee, end.clone().sub(knee), bend);
    this.#place(`thigh_${s}`, thigh, socket);
    this.#place(`calf_${s}`, calf, knee);
    const down = calf.clone().multiply(Q().setFromAxisAngle(new Vector3(1, 0, 0), 0.75));
    this.#place(`foot_${s}`, tip.clone().slerp(down, bent), end);
    // Toes stay flat while the heel is up.
    const flat = Q().setFromEuler(euler.setFromQuaternion(tip, 'YXZ').set(Math.min(0, euler.x), euler.y, 0, 'YXZ'));
    this.#place(`ball_${s}`, flat.slerp(q[`foot_${s}`], bent));
    this.#place(`knee_${s}`, thigh.clone().slerp(calf, 0.45), knee);
    this.#place(`tasset_${s}`, hips.clone().slerp(thigh, 0.62));
  }

  // ---------- Cape ----------

  #makeCape() {
    const { columns, rows } = CAPE;
    this.cape = [];
    for (let c = 0; c < columns; c++) {
      const chain = [];
      for (let r = 0; r <= rows; r++) {
        const name = r < rows ? `cape_${c}_${r}` : null;
        const at = name ? this.rest[name].clone() : this.rest[`cape_${c}_${rows - 1}`].clone().add(this.tail[`cape_${c}_${rows - 1}`]);
        chain.push({ name, rest: at, now: at.clone(), before: at.clone() });
      }
      this.cape.push(chain);
    }
    this.links = [];
    const link = (a, b, stiff) => this.links.push({ a, b, length: a.rest.distanceTo(b.rest), stiff });
    for (let c = 0; c < columns; c++) {
      for (let r = 0; r <= rows; r++) {
        if (r < rows) link(this.cape[c][r], this.cape[c][r + 1], 1);
        if (c < columns - 1) link(this.cape[c][r], this.cape[c + 1][r], 0.8);
        if (r < rows - 1) link(this.cape[c][r], this.cape[c][r + 2], 0.25);
      }
    }
    this.capeTime = 0;
  }

  /** Let the cloth hang from where the shoulders are now. */
  resetCape() {
    const turn = this.q.spine_03;
    for (const chain of this.cape) {
      for (const node of chain) {
        node.now.copy(node.rest).sub(this.rest.spine_03).applyQuaternion(turn).add(this.p.spine_03);
        node.now.y = Math.max(node.now.y, 0.03);
        node.before.copy(node.now);
      }
    }
    for (let i = 0; i < 40; i++) this.#stepCape(1 / 60, 0.8);
  }

  #stepCape(dt, drag = 0.965) {
    const { p, q } = this;
    this.capeTime += dt;
    const gust = Math.sin(this.capeTime * 1.7) * 0.5 + Math.sin(this.capeTime * 3.1 + 1) * 0.3;
    const move = V();
    for (const [c, chain] of this.cape.entries()) {
      chain.forEach((node, r) => {
        if (r === 0) {
          node.before.copy(node.now);
          node.now.copy(node.rest).sub(this.rest.spine_03).applyQuaternion(q.spine_03).add(p.spine_03);
          return;
        }
        move.subVectors(node.now, node.before).multiplyScalar(drag).clampLength(0, 0.12);
        node.before.copy(node.now);
        node.now.add(move);
        node.now.y -= 9.8 * dt * dt;
        node.now.z -= (0.5 + gust * 0.6 + 0.2 * Math.sin(c * 2 + this.capeTime * 2.3)) * dt * dt;
      });
    }
    const bodies = [
      ['pelvis', 'spine_03', 0.165], ['spine_03', 'neck_01', 0.150], ['thigh_l', 'calf_l', 0.115], ['thigh_r', 'calf_r', 0.115],
      ['calf_l', 'foot_l', 0.095], ['calf_r', 'foot_r', 0.095],
    ];
    const line = V();
    const near = V();
    for (let round = 0; round < 4; round++) {
      for (const { a, b, length, stiff } of this.links) {
        line.subVectors(b.now, a.now);
        const d = line.length() || 1e-6;
        const fix = ((d - length) / d) * stiff;
        const pinned = a === this.cape[0][0] || a === this.cape[1][0] || a === this.cape[2][0];
        const bothPinned = pinned && (b === this.cape[1][0] || b === this.cape[2][0]);
        if (bothPinned) continue;
        if (pinned) b.now.addScaledVector(line, -fix);
        else {
          a.now.addScaledVector(line, fix * 0.5);
          b.now.addScaledVector(line, -fix * 0.5);
        }
      }
      for (const chain of this.cape) {
        for (let r = 1; r < chain.length; r++) {
          const { now } = chain[r];
          for (const [from, to, radius] of bodies) {
            line.subVectors(p[to], p[from]);
            const k = clamp01(near.subVectors(now, p[from]).dot(line) / line.lengthSq());
            near.copy(p[from]).addScaledVector(line, k).sub(now).negate();
            const d = near.length();
            if (d < radius && d > 1e-5) now.addScaledVector(near, (radius - d) / d);
          }
          now.y = Math.max(now.y, 0.025);
        }
      }
    }
  }

  /** Move the cloth on, then hand everything to the skeleton. */
  update(delta) {
    const steps = Math.min(4, Math.ceil(delta * 90));
    for (let i = 0; i < steps; i++) this.#stepCape(Math.min(delta / steps, 1 / 60));
    const { columns, rows } = CAPE;
    for (let c = 0; c < columns; c++) {
      const other = c < columns - 1 ? c + 1 : c - 1;
      const sign = other > c ? 1 : -1;
      for (let r = 0; r < rows; r++) {
        const a = this.cape[c][r];
        const b = this.cape[c][r + 1];
        const along0 = b.rest.clone().sub(a.rest);
        const along = b.now.clone().sub(a.now);
        const side0 = this.cape[other][r + 1].rest.clone().sub(b.rest).multiplyScalar(sign);
        const side = this.cape[other][r + 1].now.clone().sub(b.now).multiplyScalar(sign);
        this.#place(a.name, turnBetween(along0, side0, along, side), a.now);
      }
    }
    this.#write();
  }

  #write() {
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

  // ---------- Points the fight needs, in world space ----------

  /** A point fixed to a bone, given where it was in the modelled pose. */
  pointOn(name, restPoint) {
    return restPoint.clone().sub(this.rest[name]).applyQuaternion(this.q[name]).add(this.p[name]).applyMatrix4(this.group.matrixWorld);
  }

  /** `along` 0 at the grip, 1 at the tip. */
  blade(along) {
    return new Vector3(0, 0, 0).copy(this.limbs.r.along).multiplyScalar(along * this.bladeLength)
      .applyQuaternion(this.q.weapon).add(this.p.weapon).applyMatrix4(this.group.matrixWorld);
  }

  shieldPoint(x, y, out = 0.10) {
    const { ahead, along } = this.limbs.l;
    const left = V().crossVectors(along, ahead);
    return V().addScaledVector(left, x).addScaledVector(along, y).addScaledVector(ahead, out)
      .applyQuaternion(this.q.shield).add(this.p.shield).applyMatrix4(this.group.matrixWorld);
  }

  shieldNormal() {
    return V().copy(this.limbs.l.ahead).applyQuaternion(this.q.shield).applyMatrix3(new Matrix3().setFromMatrix4(this.group.matrixWorld));
  }

  chest(out = 0.17, height = 1.36) {
    return this.pointOn('spine_03', new Vector3(0, height, out));
  }

  get bladeLength() {
    return this.army === 'ice' ? 0.90 : 0.865;
  }
}
