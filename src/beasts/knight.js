import { reach, turnBetween } from '../duel/ik.js';
import { clamp01, mix, smooth } from '../duel/tracks.js';
import { LEGS } from './gait.js';
import { Q, Rig, V, X, Y, Z, about } from './rig.js';

const FINGERS = ['index', 'middle', 'ring', 'pinky'];
const SIZE = 0.94; // the rider against a pawn
const HOOF = { toe: 0.050, heel: -0.080 }; // from the middle of the hoof to its edges
const SEAT = V(0, 1.592, -0.085); // between the hip joints of the rider
const TREAD = { l: V(0.392, 0.738, 0.095), r: V(-0.392, 0.738, 0.095) };

/** A rider in armour on an armoured horse. One skeleton, two animals. */
export class Knight extends Rig {
  constructor(army, model) {
    super('knight', army, model);
    this.neck = this.chain('neck').filter((n) => this.bones[n].parent.name !== 'spine_03');
    this.docks = this.chain('dock');
    this.middle = this.rest.trunk.clone();
    const { rest } = this;
    this.homes = {};
    for (const leg of LEGS) {
      const toe = this.end(leg[0] === 'f' ? `hoof_${leg[1]}` : `hoofh_${leg[1]}`);
      this.homes[leg] = [toe.x, toe.z];
    }
    // The stifle and the hock always bend together, so thigh and cannon turn as one.
    this.pair = rest.tibia_l.clone().sub(rest.femur_l).add(rest.pasternh_l.clone().sub(rest.metat_l));
    this.#measure();
    this.lanceTip = this.army === 'ice' ? 2.10 * SIZE : 2.10 * SIZE;
  }

  #measure() {
    const { rest } = this;
    const between = (a, b) => rest[b].clone().sub(rest[a]);
    this.limbs = {};
    this.fingers = [];
    for (const s of ['l', 'r']) {
      const upper = between(`upperarm_${s}`, `lowerarm_${s}`);
      const lower = between(`lowerarm_${s}`, `hand_${s}`);
      const arm = upper.clone().add(lower);
      const elbow = upper.clone().addScaledVector(arm, -upper.dot(arm) / arm.lengthSq()).normalize();
      this.limbs[s] = { sign: s === 'l' ? 1 : -1, upper, lower, elbow, thigh: between(`thigh_${s}`, `calf_${s}`), calf: between(`calf_${s}`, `foot_${s}`), ball: between(`foot_${s}`, `ball_${s}`) };
    }
    // The frame of a closed hand. The lance shows it for the right; the left is its mirror.
    const along = this.tail.lance.clone().normalize();
    const grip = between('hand_r', 'lance');
    const fore = this.limbs.r.lower.clone().normalize();
    const ahead = fore.addScaledVector(along, -fore.dot(along)).normalize();
    const flip = (v) => v.clone().multiply(V(-1, 1, 1));
    Object.assign(this.limbs.r, { along, ahead, grip });
    Object.assign(this.limbs.l, { along: flip(along), ahead: flip(ahead), grip: flip(grip) });
    for (const s of ['l', 'r']) {
      const limb = this.limbs[s];
      if (!this.bones[`index_01_${s}`]) continue;
      const palm = V().crossVectors(limb.along, limb.ahead);
      if (palm.dot(between(`middle_01_${s}`, `middle_02_${s}`)) < 0) palm.negate();
      const curl = V().crossVectors(limb.ahead, palm).normalize();
      for (const f of FINGERS) [1.02, 1.42, 0.85].forEach((angle, k) => this.fingers.push([`${f}_0${k + 1}_${s}`, about(curl, angle)]));
      const thumb = V().crossVectors(between(`thumb_02_${s}`, `thumb_03_${s}`).normalize(), palm.multiplyScalar(0.55).addScaledVector(limb.ahead, 0.55).addScaledVector(limb.along, -0.35)).normalize();
      [0.35, 0.60, 0.55].forEach((angle, k) => this.fingers.push([`thumb_0${k + 1}_${s}`, about(thumb, angle)]));
    }
  }

  /** A point given in the space of the standing horse, carried by its body. */
  carried(point) {
    return point.clone().sub(this.rest.trunk).applyQuaternion(this.q.trunk).add(this.p.trunk);
  }

  /**
   * One moment. o.body: { x, z, yaw, lift, pitch, roll, flex, reach, bob, run, walk, v, phase }
   * o.hooves: { fl, fr, hl, hr } as Ride.hoof gives them, with `tuck` 0..1 to fold a leg up
   * o.rear 0..1; o.neck { bend, turn, nod }; o.lance { level 0..1, at?: point, kick }; o.rider { lean, twist, look }
   */
  pose(o) {
    const { p, q, rest } = this;
    const { body, t } = o;
    const breath = Math.sin(t * 1.35);
    q.root.identity();
    p.root.set(0, 0, 0);
    const yaw = about(Y, body.yaw);
    const flat = yaw.clone().multiply(about(Z, body.roll));
    const rear = o.rear ?? 0;
    const B = flat.clone().multiply(about(X, body.pitch - 0.62 * rear));
    // It rears about its hips, which sink under the weight.
    const hip = V(0, 1.18, -0.60);
    const pivot = rear > 0 ? hip : rest.trunk;
    const at = V(body.x, 0, body.z).add(pivot.clone().add(V(0, body.lift - 0.13 * rear, 0.10 * rear)).applyQuaternion(flat));
    this.place('trunk', B, at.add(rest.trunk.clone().sub(pivot).applyQuaternion(B)));
    this.place('rump', B.clone().multiply(about(X, body.flex + 0.20 * rear)));
    this.breath = breath;

    for (const leg of LEGS) this.#leg(leg, o.hooves[leg], o);
    this.#front(o, flat);
    this.#tail(o, flat);
    this.#cloth(o);
    this.#rider(o, flat);
    this.#reins(o);
  }

  // ---------- Horse ----------

  #leg(leg, foot, o) {
    const { p, q, rest } = this;
    const fore = leg[0] === 'f';
    const s = leg[1];
    const B = q[fore ? 'trunk' : 'rump'];
    const names = fore ? ['cannon', 'pastern', 'hoof'] : ['metat', 'pasternh', 'hoofh'];
    const [cannon, pastern, hoof] = names.map((n) => `${n}_${s}`);
    const side = X.clone().applyQuaternion(q.trunk);
    const front = Z.clone().applyQuaternion(q.trunk);

    // The hoof turns over its front edge as the heel comes up, or over its heel.
    const flat = about(Y, foot.yaw);
    const top = this.on(fore ? 'trunk' : 'rump', rest[fore ? `humer_${s}` : `femur_${s}`]);
    const longest = fore ? 1.02 * (this.length(`humer_${s}`) * 0.80 + this.length(`radius_${s}`) + this.length(`cannon_${s}`)) : (this.pair.length() + this.length(`tibia_${s}`)) * 0.996;
    const tuck = foot.tuck ?? 0;
    const H = Q();
    const P = Q();
    const fetlock = V();
    let { pitch, lift } = foot;
    for (let i = 0; i < 16; i++) {
      H.copy(flat).multiply(about(X, pitch));
      const edge = V(0, 0, pitch > 0 ? HOOF.toe : HOOF.heel);
      const toe = V(foot.x, lift, foot.z).add(edge.clone().applyQuaternion(flat)).sub(edge.clone().applyQuaternion(H));
      P.copy(flat).multiply(about(X, pitch * 0.85 - 0.30 * foot.load));
      if (tuck > 0) {
        // Folded under the chest while it rears.
        const up = rest[hoof].clone().add(this.tail[hoof]).add(V(0, 0.40 + (s === 'l' ? 0.08 : 0), 0.05 + (s === 'l' ? 0.10 : 0)));
        toe.lerp(this.carried(up), tuck);
        const loose = q.trunk.clone().multiply(about(X, 1.25));
        H.slerp(loose, tuck);
        P.slerp(loose, tuck);
      }
      fetlock.copy(toe).sub(this.tail[hoof].clone().applyQuaternion(H)).sub(this.tail[pastern].clone().applyQuaternion(P));
      const over = top.distanceTo(fetlock) - longest;
      if (over <= 0) break;
      // Out of reach: the heel comes off first, as it does when a horse pushes itself on.
      pitch = Math.min(1.15, pitch + over * 2.2 + 0.01);
      if (!foot.down) lift += over * 0.8;
    }

    if (fore) {
      const [scap, humer, radius] = ['scap', 'humer', 'radius'].map((n) => `${n}_${s}`);
      const local = fetlock.clone().sub(p.trunk).applyQuaternion(q.trunk.clone().invert()).add(rest.trunk);
      const ahead = Math.max(-0.6, Math.min(0.6, local.z - rest[pastern].z));
      const upper = this.length(radius);
      const lower = this.length(cannon);
      let open = -0.30 * ahead;
      const elbow = V();
      for (let i = 0; i < 14; i++) {
        this.place(scap, B.clone().multiply(about(X, -0.22 * ahead + open * 0.15)));
        this.place(humer, B.clone().multiply(about(X, open)));
        elbow.copy(this.end(humer));
        if (elbow.distanceTo(fetlock) < (upper + lower) * 0.9975) break;
        open -= 0.05;
      }
      const knee = V();
      const end = V();
      reach(elbow, fetlock, front.clone().addScaledVector(side, (s === 'l' ? 1 : -1) * 0.05), upper, lower, knee, end);
      this.place(radius, turnBetween(this.tail[radius], X, knee.clone().sub(elbow), side), elbow);
      this.place(cannon, turnBetween(this.tail[cannon], X, end.clone().sub(knee), side), knee);
    } else {
      const [femur, tibia] = [`femur_${s}`, `tibia_${s}`];
      const pair = this.pair.clone().multiply(V(s === 'l' ? 1 : -1, 1, 1));
      const start = this.place(femur).clone();
      const middle = V();
      const end = V();
      reach(start, fetlock, front, pair.length(), this.length(tibia), middle, end);
      const A = turnBetween(pair, X, middle.clone().sub(start), side);
      this.place(femur, A, start);
      this.place(tibia, turnBetween(this.tail[tibia], X, end.clone().sub(middle), side), this.end(femur));
      this.place(cannon, A, this.end(tibia));
    }
    this.place(pastern, P, this.end(cannon));
    this.place(hoof, H, this.end(pastern));
    (this.short ??= {})[leg] = this.p[pastern].distanceTo(fetlock);
  }

  #front(o, flat) {
    const { q } = this;
    const { body, t } = o;
    const { bend = 0, turn = 0, nod = 0 } = o.neck ?? {};
    const calm = 1 - clamp01(body.v / 2);
    const rear = o.rear ?? 0;
    // The neck balances the body: it follows only part of its pitch.
    const base = flat.clone().multiply(about(X, body.pitch * 0.45 - 0.42 * rear + body.reach * 0.55 + bend));
    const sway = calm * 0.05 * Math.sin(t * 0.47);
    this.neck.forEach((n, i) => {
      const k = (i + 1) / this.neck.length;
      const wave = calm * 0.022 * Math.sin(t * 0.9 - i * 0.5);
      this.place(n, q.trunk.clone().slerp(base, 0.35 + 0.65 * k).multiply(about(Y, (turn + sway) * k)).multiply(about(X, body.reach * 0.45 * k + wave * k - 0.10 * rear * k)));
    });
    const last = this.neck[this.neck.length - 1];
    const tilt = calm * (0.05 * Math.sin(t * 0.61) + 0.07 * Math.max(0, Math.sin(t * 0.37)) ** 6 * Math.sin(t * 7));
    this.place('skull', q[last].clone().multiply(about(Y, turn * 0.25)).multiply(about(X, -body.reach * 0.75 + nod + tilt + 0.30 * rear)));
    this.place('jaw', q.skull.clone().multiply(about(X, 0.02 + 0.20 * (o.jaw ?? 0))));
    for (const s of ['l', 'r']) {
      const sign = s === 'l' ? 1 : -1;
      const flick = calm * 0.5 * Math.max(0, Math.sin(t * 0.83 + sign * 1.4)) ** 14;
      this.place(`ear_${s}`, q.skull.clone().multiply(about(Y, sign * flick)).multiply(about(X, -0.10 - 0.55 * body.run - 0.7 * (o.pinned ?? 0))));
    }
  }

  #tail(o, flat) {
    const { body, t } = o;
    const fly = body.run;
    const tuck = 0.34 * (1 - fly) * (1 - clamp01(o.rear ?? 0)); // at rest it lies close to the legs
    const swish = (1 - fly) * 0.22 * Math.sin(t * 1.1) * (0.4 + 0.6 * Math.max(0, Math.sin(t * 0.29)));
    this.docks.forEach((n, i) => {
      const k = (i + 1) / this.docks.length;
      const lift = fly * (0.95 * (1 - 0.35 * k) + 0.14 * Math.sin(body.phase * 6.28 - i * 0.7)) + 0.25 * (o.rear ?? 0) + body.walk * 0.05 * Math.sin(body.phase * 12.5 - i) - tuck;
      const base = i === 0 ? this.q.rump.clone().slerp(flat, 0.5) : flat.clone();
      this.place(n, base.multiply(about(Y, 0)).multiply(about(Z, swish * k * Math.sin(1.2 + i * 0.5) + body.roll * -0.8 * k)).multiply(about(X, lift * Math.min(1, 0.45 + k))));
    });
  }

  /** The cloth hangs, is pushed out by the legs and is late when they turn back. */
  #cloth(o) {
    const { q, p, rest } = this;
    const { body, t } = o;
    const wind = clamp01(body.v / 9);
    for (const [top, low, joint, parent] of [['drape_f', 'hem_f', 'cannon', 'trunk'], ['drape_h', 'hem_h', 'metat', 'rump']]) {
      for (const s of ['l', 'r']) {
        const sign = s === 'l' ? 1 : -1;
        const name = `${top}_${s}`;
        const at = this.place(name);
        const back = q.trunk.clone().invert();
        const leg = p[`${joint}_${s}`].clone().sub(at).applyQuaternion(back);
        const was = rest[`${joint}_${s}`].clone().sub(rest[name]);
        const angle = Math.atan2(leg.z, -leg.y) - Math.atan2(was.z, -was.y);
        const flutter = Math.sin(t * 9 + sign + (parent === 'rump' ? 2 : 0)) * 0.05 * wind + Math.sin(t * 0.8 + sign) * 0.012;
        const push = parent === 'trunk' ? Math.max(-0.30, Math.min(1.0, angle * 0.92)) : Math.max(-0.75, Math.min(0.55, angle * 0.85));
        // It hangs down whatever the body does.
        const level = q.trunk.clone().slerp(about(Y, body.yaw), 0.55);
        q[name].copy(level).multiply(about(X, -push + 0.10 * wind + flutter)).multiply(about(Z, sign * (0.05 + 0.10 * wind + 0.06 * Math.abs(push))));
        this.place(`${low}_${s}`, q[name].clone().multiply(about(X, push * 0.35 + 0.38 * wind + flutter * 2.2)));
      }
    }
  }

  // ---------- Rider ----------

  #rider(o, flat) {
    const { p, q, rest, limbs } = this;
    const { body, t } = o;
    const { lean = 0, twist = 0, look = null, slump = 0 } = o.rider ?? {};
    const calm = 1 - clamp01(body.v / 2);
    const rear = o.rear ?? 0;
    const breath = Math.sin(t * 1.35) * calm;
    const hips = q.trunk.clone().slerp(flat, 0.45).multiply(about(X, -0.10 + lean * 0.35));
    const seat = this.carried(SEAT).add(V(0, 0.012 * body.run * Math.sin(body.phase * 6.28) + 0.010 * body.run, 0).applyQuaternion(q.trunk));
    const sockets = rest.thigh_l.clone().add(rest.thigh_r).multiplyScalar(0.5).sub(rest.pelvis);
    this.place('pelvis', hips, seat.sub(sockets.applyQuaternion(hips)));
    const chest = flat.clone().multiply(about(Y, twist)).multiply(about(X, lean + 0.012 * breath + 0.05 * body.run * Math.sin(body.phase * 6.28 + 0.8) + 0.10 * rear + slump * 0.55));
    this.place('spine_01', hips.clone().slerp(chest, 0.34));
    this.place('spine_02', hips.clone().slerp(chest, 0.70));
    this.place('spine_03', chest);
    const gaze = look ? turnBetween(Z, Y, look.clone().sub(p.spine_03).add(V(0, -0.35, 0)), Y) : flat.clone().multiply(about(Y, calm * 0.16 * Math.sin(t * 0.33))).multiply(about(X, 0.03 + slump * 0.9));
    this.place('neck_01', chest.clone().slerp(gaze, 0.45));
    this.place('head', gaze);

    // Feet rest in the stirrups, balls of the feet on the irons, heels a little lower.
    for (const s of ['l', 'r']) {
      const limb = limbs[s];
      const tread = this.carried(TREAD[s]);
      const iron = `stirrup_${s}`;
      const top = this.place(iron).clone();
      this.place(iron, turnBetween(this.tail[iron], X, tread.clone().sub(top), X.clone().applyQuaternion(q.trunk)), top);
      const foot = q.trunk.clone().multiply(about(Y, limb.sign * 0.24)).multiply(about(X, -0.16));
      const ball = tread.clone().add(V(0, 0.020 + rest[`ball_${s}`].y - 3, 0).applyQuaternion(q.trunk));
      const ankle = ball.sub(limb.ball.clone().applyQuaternion(foot));
      const hip = this.place(`thigh_${s}`).clone();
      const pole = V(limb.sign * 0.52, 0.30, 1).applyQuaternion(q.trunk);
      const knee = V();
      const end = V();
      reach(hip, ankle, pole, limb.thigh.length(), limb.calf.length(), knee, end);
      const line = end.clone().sub(hip);
      const bend = knee.clone().sub(hip).addScaledVector(line, -knee.clone().sub(hip).dot(line) / line.lengthSq());
      if (bend.lengthSq() < 1e-6) bend.copy(pole);
      const thigh = turnBetween(limb.thigh, Z, knee.clone().sub(hip), bend);
      const calf = turnBetween(limb.calf, Z, end.clone().sub(knee), bend);
      this.place(`thigh_${s}`, thigh, hip);
      this.place(`calf_${s}`, calf, knee);
      this.place(`foot_${s}`, foot, end);
      this.place(`ball_${s}`, foot);
      this.place(`knee_${s}`, thigh.clone().slerp(calf, 0.45), knee);
      this.place(`tasset_${s}`, hips.clone().slerp(thigh, 0.72));
      (this.missed ??= {})[`foot_${s}`] = end.distanceTo(ankle);
    }

    // The lance stands on the thigh, or lies under the arm and points at the enemy.
    const { level = 0, at = null, kick = 0, droop = 0 } = o.lance ?? {};
    const frame = q.trunk.clone().slerp(flat, 0.6);
    const upright = this.carried(V(-0.405, 1.70, 0.205)).add(V(0, 0.004 * breath, 0));
    const couched = p.spine_03.clone().add(V(-0.285, 0.13, 0.27).applyQuaternion(flat.clone().multiply(about(Y, twist * 0.5))));
    const k = smooth(level);
    const grip = upright.clone().lerp(couched, k).add(V(-0.10, 0.05, 0.10).multiplyScalar(Math.sin(k * Math.PI)).applyQuaternion(flat));
    const stand = V(-0.045 + 0.02 * Math.sin(t * 0.7) * calm, 1, -0.07 + 0.22 * droop * 3).applyQuaternion(frame).normalize();
    const reachOut = V(0.045, -0.055, 1).applyQuaternion(flat).normalize();
    if (at) reachOut.copy(at).sub(grip).normalize();
    const { along, ahead } = limbs.r;
    const a = turnBetween(along, ahead, stand, V(0.18, 0, 1).applyQuaternion(flat));
    const b = turnBetween(along, ahead, reachOut, V(1, -0.30, 0).applyQuaternion(flat));
    const item = a.slerp(b, k);
    if (kick) {
      item.premultiply(about(X.clone().applyQuaternion(flat), -kick * 0.34)).premultiply(about(Y, -kick * 0.12));
      grip.add(V(-0.03, 0.02, -0.13).multiplyScalar(kick).applyQuaternion(flat));
    }
    this.#arm('r', grip, item, chest, V(-1, -0.45 - 0.2 * k, -0.45).applyQuaternion(flat));
    this.place('lance', item, this.on('hand_r', rest.lance));
    this.hold = p.lance.distanceTo(grip);

    // The left hand carries the reins behind the shield.
    const rein = this.carried(V(0.060, 1.800, 0.235)).add(V(0, 0, 0.05 * body.reach * 2).applyQuaternion(q.trunk));
    rein.lerp(p.spine_03.clone().add(V(0.10, -0.05, 0.30).applyQuaternion(flat)), 0.35 + 0.3 * rear);
    const fist = turnBetween(limbs.l.along, limbs.l.ahead, V(-0.25, 1, 0.12).applyQuaternion(flat), V(-0.45, 0, 1).applyQuaternion(flat));
    this.#arm('l', rein, fist, chest, V(1, -0.75, -0.30).applyQuaternion(flat));
    this.rein = rein;
    const guard = clamp01(level);
    const face = V(mix(0.80, 0.42, guard), 0.06, mix(0.60, 0.92, guard)).applyQuaternion(chest);
    const spot = p.spine_03.clone().add(V(mix(0.330, 0.265, guard), mix(-0.03, 0.035, guard), mix(0.205, 0.315, guard)).applyQuaternion(chest));
    this.place('shield', turnBetween(Z, Y, face, V(0, 1, 0).applyQuaternion(chest)), spot);

    for (const [name, curl] of this.fingers) this.place(name, q[this.bones[name].parent.name].clone().multiply(curl));
  }

  /** Bring a closed hand to a handle. */
  #arm(s, grip, item, chest, pole) {
    const { q, p, rest } = this;
    const limb = this.limbs[s];
    const hand = grip.clone().sub(limb.grip.clone().applyQuaternion(item));
    const [clavicle, upperarm, lowerarm] = ['clavicle', 'upperarm', 'lowerarm'].map((n) => `${n}_${s}`);
    this.place(clavicle, chest);
    const socket = this.on(clavicle, rest[upperarm]);
    const want = hand.clone().sub(socket);
    const strain = clamp01((want.length() / (limb.upper.length() + limb.lower.length()) - 0.62) / 0.38);
    const now = socket.sub(p[clavicle]).normalize();
    this.place(clavicle, Q().setFromUnitVectors(now, now.clone().lerp(want.normalize(), clamp01(want.y) * 0.2 + strain * 0.2).normalize()).multiply(chest));
    const shoulder = this.on(clavicle, rest[upperarm]);
    const elbow = V();
    const wrist = V();
    reach(shoulder, hand, pole, limb.upper.length(), limb.lower.length(), elbow, wrist);
    const line = wrist.clone().sub(shoulder);
    const bend = elbow.clone().sub(shoulder).addScaledVector(line, -elbow.clone().sub(shoulder).dot(line) / line.lengthSq());
    const upper = turnBetween(limb.upper, limb.elbow, elbow.clone().sub(shoulder), bend);
    let lower = turnBetween(limb.lower, limb.elbow, wrist.clone().sub(elbow), bend);
    // The forearm takes most of the twist of the hand.
    const axis = wrist.clone().sub(elbow).normalize();
    const twist = item.clone().multiply(lower.clone().invert());
    let angle = 2 * Math.atan2(axis.x * twist.x + axis.y * twist.y + axis.z * twist.z, twist.w);
    angle = Math.atan2(Math.sin(angle), Math.cos(angle));
    lower = about(axis, angle * 0.62).multiply(lower);
    this.place(upperarm, about(elbow.clone().sub(shoulder).normalize(), angle * 0.12).multiply(upper));
    this.place(lowerarm, lower, elbow);
    this.place(`hand_${s}`, item, wrist);
    this.place(`pauldron_${s}`, q[clavicle].clone().slerp(q[upperarm], 0.42));
    this.place(`elbow_${s}`, upper.slerp(lower, 0.5), elbow);
    (this.missed ??= {})[`hand_${s}`] = wrist.distanceTo(hand);
  }

  /** Both straps from the bit to the fist, with a little slack. */
  #reins(o) {
    const { q, rest } = this;
    const slack = 0.055 * (1 - 0.8 * clamp01(o.body.v / 5)) * (1 - (o.rear ?? 0));
    for (const s of ['l', 'r']) {
      const names = this.chain('rein', `_${s}`);
      const from = this.on('skull', rest[names[0]]);
      const to = this.rein.clone().add(V(s === 'l' ? 0.012 : -0.012, -0.02, 0).applyQuaternion(q.trunk));
      const wide = V(s === 'l' ? 1 : -1, 0, 0).applyQuaternion(q.trunk);
      const knot = (k) => from.clone().lerp(to, k).addScaledVector(wide, 0.125 * Math.sin(k * Math.PI)).add(V(0, -slack * 4 * k * (1 - k), 0));
      names.forEach((n, i) => {
        const a = knot(i / names.length);
        const b = knot((i + 1) / names.length);
        this.place(n, turnBetween(this.tail[n], Y, b.clone().sub(a), Y), a);
      });
    }
  }

  // ---------- For tests, camera and effects ----------

  /** The end of the lance. */
  tip(far = this.lanceTip) {
    return this.tail.lance.clone().normalize().multiplyScalar(far).applyQuaternion(this.q.lance).add(this.p.lance);
  }

  /** The front edge of a hoof, which stays where it is until the hoof leaves the ground. */
  edge(leg) {
    const hoof = leg[0] === 'f' ? `hoof_${leg[1]}` : `hoofh_${leg[1]}`;
    return this.end(hoof).add(V(0, 0, HOOF.toe).applyQuaternion(this.q[hoof]));
  }

  /** How far the rider has left the saddle, and a boot its stirrup, in metres. */
  get off() {
    const { p } = this;
    const seat = p.thigh_l.clone().add(p.thigh_r).multiplyScalar(0.5).distanceTo(this.carried(SEAT));
    const boots = ['l', 'r'].map((s) => p[`ball_${s}`].distanceTo(this.end(`stirrup_${s}`)));
    return { seat, boots: Math.max(...boots) };
  }

  /** The middle of the sole of a hoof. */
  sole(leg) {
    return this.end(leg[0] === 'f' ? `hoof_${leg[1]}` : `hoofh_${leg[1]}`);
  }
}
