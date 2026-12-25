import { Euler, Group, Matrix3, Quaternion, Vector3 } from 'three';
import { Bow } from './bow.js';
import { Cloth, netsIn } from './cloth.js';
import { reach, turnBetween } from './ik.js';
import { clamp01 } from './tracks.js';

const V = () => new Vector3();
const Q = () => new Quaternion();
const vec = (a) => new Vector3(a[0], a[1], a[2]);
const euler = new Euler();
const AHEAD = new Vector3(0, 0, 1);
/** The hand holds the staff sideways on; the ring over it looks ahead. */
const RING_YAW = 1.2;
/** How far the loader of the crossbow goes back, and where its fore-grip is ahead of the other grip. */
const SLIDE = 0.075;
export const FORE = 0.262;
const FINGERS = ['index', 'middle', 'ring', 'pinky'];

/**
 * One fighter. All bones rest without rotation, so a bone's turn is simply how
 * far it is from the pose it was modelled in. Works in the space of `group`:
 * z ahead, x to the left, y up.
 *
 * kit: { offHand: 'shield' | 'blade', bladeLength, cloth: { <net>: options } }. With
 * 'blade' the left hand holds a second weapon as the right hand does: `face` is then
 * the way the blade points and `top` its edge.
 *
 * A model with a bone `nock` holds a bow in the left hand and an arrow in the right one; a model
 * with a bone `slide` holds a crossbow. See src/duel/bow.js for the channels that move them.
 */
export class Pawn {
  constructor(army, model, kit = {}) {
    this.army = army;
    this.kit = { offHand: 'shield', bladeLength: army === 'ice' ? 0.90 : 0.865, cloth: {}, ...kit };
    this.group = new Group();
    this.group.name = `pawn-${army}`;
    this.group.add(model);
    this.bones = {};
    this.rest = {};
    this.tail = {};
    // A model that has been used before is still in its last pose: put it back first.
    model.traverse((node) => {
      if (!node.isBone) return;
      const { x, y, z } = (node.userData.home ??= node.position.clone());
      node.position.set(x, y, z);
      node.quaternion.identity();
    });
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
    this.spin = 0; // of the ring that floats over a staff
    this.loose = null; // where that ring is in the world while it is away: { at, turn, size }
    this.p = Object.fromEntries(Object.keys(this.bones).map((n) => [n, this.rest[n].clone()]));
    this.q = Object.fromEntries(Object.keys(this.bones).map((n) => [n, Q()]));
    this.#measure();
    this.bow = this.bones.nock ? new Bow(this) : null;
    this.cloths = Object.entries(netsIn(Object.keys(this.bones))).map(([name, size]) => new Cloth(this, name, size, this.kit.cloth[name]));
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

    // The right hand first: the left one may hold on to the same weapon. With a bow it is the other way round.
    for (const s of this.bow ? ['l', 'r'] : ['r', 'l']) this.#arm(s, pose, shift, chest);
    if (this.bow) this.bow.arrow(pose.arrow ?? [0, 1]);
    if (this.bones.slide) {
      this.#place('slide', q.weapon);
      p.slide.addScaledVector(V().copy(this.limbs.r.ahead).applyQuaternion(q.weapon), -SLIDE * (pose.slide?.[0] ?? 0));
    }
    for (const s of ['l', 'r']) this.#leg(s, ankles[s], hips);
    if (this.bones.halo) this.#halo(chest, pose.halo?.[0] ?? 1);
    if (this.bones.banner) this.#banner(chest);
    for (const [name, curl] of this.fingers) {
      const parent = this.bones[name].parent.name;
      let open = pose.hands ? 1 - 0.55 * clamp01(pose.hands[0]) : 1;
      if (pose.open) open *= 1 - 0.8 * clamp01(pose.open[name.endsWith('l') ? 0 : 1]);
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
    let item = right ? turnBetween(limb.along, limb.ahead, vec(pose.blade).normalize(), vec(pose.edge))
      : this.kit.offHand === 'blade' ? turnBetween(limb.along, limb.ahead, vec(pose.face).normalize(), vec(pose.top))
        : turnBetween(limb.ahead, limb.along, vec(pose.face).normalize(), vec(pose.top));
    if (right && this.bow) { // on the string
      const k = clamp01(pose.pull?.[1] ?? 0);
      if (k > 0) {
        grip.lerp(p.nock, k);
        item = item.slerp(this.bow.hook(limb), k);
      }
    }
    if (!right && this.bones.slide && pose.fore?.[0] > 0) {
      const k = clamp01(pose.fore[0]);
      grip.lerp(V().copy(this.limbs.r.ahead).multiplyScalar(FORE).applyQuaternion(q.weapon).add(p.weapon), k);
      item.slerp(turnBetween(limb.along, limb.ahead, V().copy(this.limbs.r.along).applyQuaternion(q.weapon), V().copy(this.limbs.r.ahead).applyQuaternion(q.weapon)), k);
    }
    const free = pose.hands ? clamp01(pose.hands[0]) : 0;
    // A long handle can be held anywhere along it, and either way up.
    const hold = right ? pose.gripR : pose.gripL;
    const held = hold ? clamp01(hold[2]) : 0;
    const turned = held > 0 ? item.clone().slerp(this.#onHaft(s, hold, right ? grip : p.weapon, right ? item : q.weapon, chest), held) : item;
    const hand = grip.clone();
    if (held > 0) hand.lerp(V().copy(this.limbs.r.along).multiplyScalar(hold[0]).applyQuaternion(right ? item : q.weapon).add(right ? grip : p.weapon), held);
    hand.sub(V().copy(limb.grip).applyQuaternion(turned));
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
    const high = pose.elbows?.[right ? 1 : 0] ?? 0; // up to the height of the shoulder and beyond
    if (high) pole.add(new Vector3(limb.sign * 0.3, 1.5, -0.55).multiplyScalar(high).applyQuaternion(Q().slerp(chest, 0.8)));
    const elbow = V();
    const wrist = V();
    this.inReach = reach(shoulder, hand, pole, limb.upperLength, limb.lowerLength, elbow, wrist);
    const line = wrist.clone().sub(shoulder);
    const bend = elbow.clone().sub(shoulder).addScaledVector(line, -elbow.clone().sub(shoulder).dot(line) / line.lengthSq());
    const upper = turnBetween(limb.upper, limb.elbow, elbow.clone().sub(shoulder), bend);
    let lower = turnBetween(limb.lower, limb.elbow, wrist.clone().sub(elbow), bend);
    const palm = turned.clone();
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
    this.#place(limb.item, item);
    if (right && hold) p[limb.item].lerp(grip, held);
    else if (hold) q[limb.item].copy(palm);
    if (free > 0) p[limb.item].lerp(grip, free);
    if (right && this.bones.ring) this.#ring(limb.along);
    if (!right && this.bow) this.bow.string(pose.pull?.[0] ?? 0, (pose.twist?.[0] ?? 0) * (Math.PI / 180));
  }

  /** It turns like a wheel over the end of the staff, its face to the front, and sways a little on nothing. */
  #ring(along) {
    const { ahead } = this.limbs.r;
    const wheel = Q().setFromAxisAngle(V().copy(along).cross(ahead).normalize(), this.spin * 0.45);
    const turn = Q().setFromAxisAngle(along, RING_YAW + 0.22 * Math.sin(this.spin * 0.6)).multiply(wheel);
    this.#place('ring', turn.premultiply(this.q.weapon));
    this.p.ring.addScaledVector(V().copy(along).applyQuaternion(this.q.weapon), 0.012 * Math.sin(this.spin * 0.9));
    this.held = { at: this.p.ring.clone(), turn: this.q.ring.clone(), face: V().copy(along).cross(ahead).normalize() };
  }

  /**
   * Where the staff holds its ring, or would hold it, in the world: { at, turn, scale }, and
   * `face`, the way it looks before it is turned. Null without a ring.
   */
  get ring() {
    if (!this.held) return null;
    const { group, held } = this;
    group.updateMatrixWorld(true);
    return { at: held.at.clone().applyMatrix4(group.matrixWorld), turn: group.quaternion.clone().multiply(held.turn), scale: group.scale.x, face: held.face };
  }

  /** Splinters that float behind the shoulders: they follow, but stay more upright. size: 1, or less when they go out. */
  #halo(chest, size) {
    const level = Q().setFromEuler(euler.set(0, euler.setFromQuaternion(chest, 'YXZ').y, 0, 'YXZ')).slerp(chest, 0.45);
    for (const [name, sign] of [['halo', 1], ['halotwin', -1]]) {
      const roll = Q().setFromAxisAngle(AHEAD, sign * 0.055 * Math.sin(this.spin * 0.55));
      const at = V().copy(this.rest[name]).sub(this.rest.spine_03).applyQuaternion(level).add(this.p.spine_03);
      at.y += 0.010 * Math.sin(this.spin * 0.8 + sign);
      this.#place(name, level.clone().multiply(roll), at);
      this.bones[name].scale.setScalar(Math.max(0.001, size));
    }
  }

  /** The pole on a king's back: strapped to him, but the straps give, so it leans less than he does. */
  #banner(chest) {
    const level = Q().setFromEuler(euler.set(0, euler.setFromQuaternion(chest, 'YXZ').y, 0, 'YXZ')).slerp(chest, 0.7);
    this.#place('banner', level, V().copy(this.rest.banner).sub(this.rest.spine_03).applyQuaternion(chest).add(this.p.spine_03));
  }

  /** How a hand turns when it holds a handle: hold = [place along it, turn over the handle, weight]. */
  #onHaft(s, [offset, over], at, turn, chest) {
    const limb = this.limbs[s];
    const blade = V().copy(this.limbs.r.along).applyQuaternion(turn);
    const target = at.clone().addScaledVector(blade, offset);
    const socket = V().copy(this.rest[`upperarm_${s}`]).sub(this.rest.spine_03).applyQuaternion(chest).add(this.p.spine_03);
    // The knuckles go on in the line of the forearm, which comes in from a low elbow.
    const elbow = socket.lerp(target, 0.45).add(new Vector3(limb.sign * 0.10, -0.16, -0.06).applyQuaternion(chest));
    const ahead = target.sub(elbow);
    ahead.addScaledVector(blade, -ahead.dot(blade)).normalize();
    const thumb = blade.applyAxisAngle(ahead, over * limb.sign);
    return turnBetween(limb.along, limb.ahead, thumb, ahead);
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

  // ---------- Cloth ----------

  /** Let the cloth hang from where the body is now. */
  resetCape(rounds) {
    for (const cloth of this.cloths) cloth.reset(rounds);
  }

  /** The group has moved: `matrix` takes a point from the old space to the new one. */
  carry(matrix) {
    for (const cloth of this.cloths) cloth.carry(matrix);
  }

  /** A sudden wind: way in the world, how far a free hem is thrown in one step, in metres. */
  gust(way, strong) {
    const own = V().copy(way).applyQuaternion(this.group.quaternion.clone().invert()).normalize().multiplyScalar(strong);
    for (const { chains, rows } of this.cloths) for (const chain of chains) chain.forEach((node, r) => { if (r) node.before.addScaledVector(own, -r / rows); });
  }

  /** Move the cloth on, then hand everything to the skeleton. */
  update(delta) {
    for (const cloth of this.cloths) cloth.update(delta, (name, turn, at) => this.#place(name, turn, at));
    this.#write();
  }

  #write() {
    const back = Q();
    if (this.bones.ring) {
      const { loose, group } = this;
      this.bones.ring.scale.setScalar(loose?.size ?? 1);
      if (loose) {
        this.p.ring.copy(group.worldToLocal(loose.at.clone()));
        this.q.ring.copy(group.quaternion).invert().multiply(loose.turn);
      }
    }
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

  /** The same for a blade in the left hand. */
  offBlade(along) {
    return V().copy(this.limbs.l.along).multiplyScalar(along * this.bladeLength)
      .applyQuaternion(this.q.shield).add(this.p.shield).applyMatrix4(this.group.matrixWorld);
  }

  /** The ends of whatever is held, for everything that must stay off the floor and off the neighbours. */
  ends() {
    const at = (name, side, x, y) => V().copy(this.limbs[side].ahead).multiplyScalar(x).addScaledVector(this.limbs[side].along, y).applyQuaternion(this.q[name]).add(this.p[name]).applyMatrix4(this.group.matrixWorld);
    if (this.bow) return this.bow.ends();
    if (this.bones.slide) return [at('weapon', 'r', 0.39, 0.11), at('weapon', 'r', -0.20, 0.09), at('weapon', 'r', 0, -0.10)];
    return this.kit.offHand === 'blade' ? [this.blade(1), this.offBlade(1)] : [this.blade(1)];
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
    return this.kit.bladeLength;
  }
}
