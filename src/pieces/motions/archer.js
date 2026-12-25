// What both queens share: the glide, the way they sink at the end, and turning side-on to shoot.
import { clamp01, smooth, Track } from '../../duel/tracks.js';
import { Clip, pose, rad } from '../clip.js';
import { makeWalk } from '../walk.js';

export const FEET = { left: [0.085, 0.055, 0.22], right: [-0.085, -0.045, -0.34] };

export const standing = ([x, z, yaw]) => ({ x, z, yaw, lift: 0, pitch: 0, moving: false });

/** Short, soft steps that the gown hides; nothing goes up and down. */
export const glide = (base, arms) => makeWalk({
  glide: true,
  time: 0.86, stride: 0.80, width: 0.060, turnout: 0.10, lift: 0.022, step: 0.45, down: 0.60,
  height: 0.980, bob: 0.003, sway: 0.008, twist: 2.5, counter: 2, roll: 0.6, lean: 1.5,
  base: { chest: [-3, 0, 0], head: [0, 0, 0], ...base }, arms,
});

/** What belongs to a body, and turns with it. */
const PLACES = ['hips', 'sword', 'shield'];
const WAYS = ['blade', 'edge', 'face', 'top'];

/** Turn a finished pose about the upright axis and set it down `z` metres further ahead. The feet stay. */
export function turned(p, angle, z = 0) {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  for (const n of PLACES) p[n] = [p[n][0] * c + p[n][2] * s, p[n][1], z - p[n][0] * s + p[n][2] * c];
  for (const n of WAYS) p[n] = [p[n][0] * c + p[n][2] * s, p[n][1], -p[n][0] * s + p[n][2] * c];
  for (const n of ['hipsTurn', 'chest', 'head']) p[n] = [p[n][0], p[n][1] + angle, p[n][2]];
  return p;
}

/** A shot, written as if she stood still: `turn` and `path` carry the poses round and back. */
export class Shot {
  constructor({ turn, path, ...clip }) {
    this.clip = new Clip(clip);
    this.turn = new Track(turn);
    this.path = new Track(path);
    this.events = this.clip.events;
    this.end = this.clip.end;
  }

  at(t) {
    return turned(this.clip.at(t), this.turn.at(t)[0] * rad, this.path.at(t)[0]);
  }
}

/** Her strength goes slowly: she sinks into her own gown, folds over it, and lies down on her side. arms: one entry for every key. */
export function sinking(poise, arms) {
  const [first, blow, stands, kneels, folds, over, lies] = arms;
  const lying = {
    ...poise, hips: [-0.04, 0.260, -0.06], hipsTurn: [-6, 14, 56], chest: [6, 20, 76], head: [12, 28, 92],
    legs: [1, 0.44, 0.190, -0.34, 0.34, 0.170, -0.20], halo: [0], ...lies,
  };
  return new Clip({
    keys: [
      pose(0, poise, first),
      // The blow: her head goes back, the arms float up.
      pose(0.22, poise, { hips: [0, 0.980, -0.03], hipsTurn: [-3, -4, 0], chest: [-17, 2, 3], head: [-20, 4, 4], ...blow }),
      // She stands a moment longer than she should.
      pose(0.62, poise, { hips: [0, 0.965, -0.02], hipsTurn: [0, -3, 0], chest: [2, 2, 4], head: [10, 4, 6], halo: [0.9], ...stands }),
      // Straight down, while the gown opens round her like a flower.
      pose(1.15, poise, { hips: [0, 0.58, -0.06], hipsTurn: [2, 0, 2], chest: [6, 4, 6], head: [16, 6, 8], legs: [0.75, 0.20, 0.25, -0.36, -0.02, 0.25, -0.34], halo: [0.55], ...kneels }),
      pose(1.60, poise, { hips: [0.0, 0.290, -0.08], hipsTurn: [0, 6, 12], chest: [16, 8, 20], head: [24, 10, 24], legs: [1, 0.36, 0.200, -0.32, 0.22, 0.190, -0.26], halo: [0.25], ...folds }),
      // And over on to her side.
      pose(2.20, lying, { hips: [-0.03, 0.270, -0.07], hipsTurn: [-5, 12, 46], chest: [10, 18, 62], head: [16, 24, 62], halo: [0.05], ...over }),
      pose(2.70, lying, {}, true),
      pose(3.40, lying, { head: [13, 32, 96] }, true),
      pose(3.60, lying, { head: [13, 32, 96] }),
    ],
    feet: { left: { start: FEET.left }, right: { start: FEET.right } },
    events: [{ t: 0.05, type: 'hurt' }, { t: 1.60, type: 'kneel' }, { t: 2.45, type: 'fall' }, { t: 3.3, type: 'still' }],
    alive: (t) => 1 - clamp01((t - 1.6) / 1.2),
  });
}

/** 1 at `at`, gone after `time` seconds; rises within a frame. */
export const kick = (t, at, time) => (t < at ? 0 : smooth((t - at) / 0.02) * (1 - smooth((t - at - 0.02) / time)));
