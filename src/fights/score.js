// What a fighter on foot does, one part after the other: stand, run, strike, fall.
// Every part gives a pose and a place for any moment, so a scene can be shown from anywhere.
import { mix, smooth } from '../duel/tracks.js';
import { blend } from '../pieces/clip.js';
import { full } from './fighters.js';

/** The shorter way round from one heading to another. */
export const turnTo = (a, b, k) => {
  const d = b - a;
  return a + Math.atan2(Math.sin(d), Math.cos(d)) * k;
};

/**
 * A written movement on the clock of a scene. marks: [scene time, time in the movement]; after the last
 * one both run on together. written(t): where the movement is; when(u): the other way round.
 */
export function paced(marks, end) {
  const [last, stop] = marks[marks.length - 1];
  const find = (v, side) => {
    let i = 0;
    while (i < marks.length - 2 && v > marks[i + 1][side]) i++;
    return [marks[i], marks[i + 1]];
  };
  return {
    written(t) {
      if (t > last) return Math.min(end, stop + t - last);
      const [[a, u], [b, v]] = find(t, 0);
      return u + (t - a) * (v - u) / (b - a);
    },
    when(u) {
      if (u > stop) return last + u - stop;
      const [[a, p], [b, q]] = find(u, 1);
      return a + (u - p) * (b - a) / (q - p);
    },
  };
}

export class Score {
  constructor(fighter) {
    this.fighter = fighter;
    this.parts = [];
  }

  /** part(s, t): { pose, x, z, yaw } for `s` seconds after its start. It fades in over `join`. */
  add(start, join, part) {
    this.parts.push({ start, join, part });
    return this;
  }

  /** Standing on a spot. clock(): the time his breath follows. */
  stand(start, join, { x, z }, yaw, clock) {
    return this.add(start, join, () => ({ pose: this.fighter.idlePose(clock()), x, z, yaw }));
  }

  /** From one spot to another in `time` seconds. */
  run(start, join, from, to, time) {
    const far = Math.hypot(to.x - from.x, to.z - from.z);
    const yaw = Math.atan2(to.x - from.x, to.z - from.z);
    const pose = this.fighter.stride(far, time);
    return this.add(start, join, (s) => {
      const k = smooth(s / time);
      return { pose: pose(far * k), x: mix(from.x, to.x, k), z: mix(from.z, to.z, k), yaw };
    });
  }

  /** A written movement from `skip` seconds on. back(s): how far he is pushed along `way`. */
  act(start, join, clip, { x, z }, yaw, { skip = 0, rate = 1, way = null, back = () => 0 } = {}) {
    return this.add(start, join, (s) => {
      const far = way ? back(s) : 0;
      return { pose: full(clip.at(Math.min(clip.end, skip + s * rate))), x: x + (way?.x ?? 0) * far, z: z + (way?.z ?? 0) * far, yaw };
    });
  }

  at(t) {
    const { parts } = this;
    let i = parts.length - 1;
    while (i > 0 && parts[i].start > t) i--;
    // The part before it is still fading out; no more than two at a time matter.
    const now = this.#show(parts[i], t);
    const { start, join } = parts[i];
    const k = join > 0 ? (t - start) / join : 1;
    if (i === 0 || k >= 1) return now;
    const last = this.#show(parts[i - 1], t);
    const before = parts[i - 1];
    if (i > 1 && t < before.start + before.join) {
      const older = this.#show(parts[i - 2], t);
      this.#mix(older, last, (t - before.start) / before.join, last);
    }
    return this.#mix(last, now, k, now);
  }

  #show({ start, part }, t) {
    return part(t - start, t);
  }

  #mix(a, b, k, out) {
    const w = smooth(k);
    const pose = blend(a.pose, b.pose, k);
    const turn = Math.abs(turnTo(a.yaw, b.yaw, 1) - a.yaw);
    if (turn > 0.3) { // small steps while he turns on the spot
      const up = Math.min(0.07, turn * 0.04);
      pose.left = { ...pose.left, lift: pose.left.lift + up * Math.max(0, Math.sin(k * Math.PI * 2)) };
      pose.right = { ...pose.right, lift: pose.right.lift + up * Math.max(0, -Math.sin(k * Math.PI * 2)) };
    }
    return Object.assign(out, { pose, x: mix(a.x, b.x, w), z: mix(a.z, b.z, w), yaw: turnTo(a.yaw, b.yaw, w) });
  }

  /** Put him where he should be; the clothes follow with fighter.write(). */
  show(t) {
    const { pose, x, z, yaw } = this.at(t);
    this.fighter.put(x, z, yaw);
    this.fighter.set(pose);
    return pose;
  }
}
