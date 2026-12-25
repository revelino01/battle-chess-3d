// Movement for the higher ranks, written as key poses in each fighter's own space
// (z ahead, x to the left, y up, metres). No Three.js here, so tests can run it alone.
import { Track, footAt, mix, smooth } from '../duel/tracks.js';

export const rad = Math.PI / 180;

/** Everything a pose is made of. Angles are in degrees until the pose is finished. */
export const REST = {
  hips: [0, 1.0, 0], hipsTurn: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0],
  sword: [-0.36, 0.98, 0.13], blade: [0, 1, 0], edge: [0, 0, 1],
  shield: [0.36, 0.95, 0.10], face: [0.1, -0.6, 0.8], top: [0, 0.8, 0.6],
  gripR: [0, 0, 0], gripL: [0, 0, 0], open: [0, 0], halo: [1],
  // Empty hands (weight, left wrist, right wrist) and legs off the ground plan (weight, left ankle, right ankle).
  hands: [0, 0.3, 0.9, 0.1, -0.3, 0.9, 0.1], legs: [0, 0.13, 0.1, -0.4, -0.13, 0.1, -0.4],
};
const CHANNELS = Object.keys(REST);
const ANGLES = ['hipsTurn', 'chest', 'head'];

export const pose = (t, from, change = {}, stop = false) => ({ t, stop, ...from, ...change });

/** Degrees to radians, once everything has been added up. */
export function finish(p) {
  for (const c of ANGLES) p[c] = p[c].map((d) => d * rad);
  return p;
}

/** One movement: key poses, footsteps, and what happens on the way. */
export class Clip {
  /**
   * lead: how far each channel runs ahead of the clock, so that hips move before hands.
   * reach: the length of the blade, for a weapon whose point must not go through the floor.
   */
  constructor({ keys, feet, lead = {}, events = [], end = keys[keys.length - 1].t, alive = () => 1, reach = 0 }) {
    this.tracks = Object.fromEntries(CHANNELS.map((c) => [c, new Track(keys.map((k) => ({ t: k.t, v: k[c] ?? REST[c], stop: k.stop })))]));
    Object.assign(this, { feet, lead, events, end, alive, reach });
  }

  at(t) {
    const p = {};
    for (const c of CHANNELS) p[c] = this.tracks[c].at(t + (this.lead[c] ?? 0));
    p.left = footAt(this.feet.left.start, this.feet.left.steps ?? [], t);
    p.right = footAt(this.feet.right.start, this.feet.right.steps ?? [], t);
    const breath = Math.sin(t * 1.9) * this.alive(t);
    p.chest[0] -= 0.7 * breath;
    p.hips[1] += 0.003 * breath;
    for (const foot of [p.left, p.right]) if (foot.moving) p.hips[1] -= 0.10 * foot.lift;
    if (this.reach) p.sword[1] = Math.max(p.sword[1], (-p.blade[1] / Math.hypot(...p.blade)) * this.reach);
    return finish(p);
  }
}

/** Between two finished poses, for going from one movement to the next. */
export function blend(a, b, k) {
  const w = smooth(k);
  const p = {};
  for (const c of CHANNELS) p[c] = a[c].map((v, i) => mix(v, b[c][i], w));
  for (const side of ['left', 'right']) {
    const [f, g] = [a[side], b[side]];
    const far = Math.hypot(f.x - g.x, f.z - g.z);
    p[side] = { x: mix(f.x, g.x, w), z: mix(f.z, g.z, w), yaw: mix(f.yaw, g.yaw, w), pitch: mix(f.pitch, g.pitch, w),
      lift: mix(f.lift, g.lift, w) + Math.min(0.09, far * 0.5) * Math.sin(Math.PI * w), moving: far > 0.005 };
  }
  // Two opposite directions meet in nothing; keep some length.
  for (const c of ['blade', 'edge', 'face', 'top']) if (Math.hypot(...p[c]) < 0.05) p[c] = [...b[c]];
  return p;
}
