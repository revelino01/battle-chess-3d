// The king: weight. Nothing starts fast, and everything he hits stays hit.
import { mix, smooth, Track } from '../../duel/tracks.js';
import { Clip, finish, pose, REST } from '../clip.js';
import { turned } from './archer.js';
import { makeWalk } from '../walk.js';

const HALF = Math.PI;
const BLADE = 1.16;

// Both hands on the sword, whose point rests on the ground.
const THRONE = {
  ...REST,
  hips: [0.015, 0.985, 0], hipsTurn: [0, 4, 0], chest: [1, 2, 0], head: [3, 0, 0],
  sword: [0, 1.165, 0.375], blade: [0, -1, 0.015], edge: [1, 0, 0],
  gripR: [-0.045, HALF, 1], gripL: [-0.150, HALF, 1],
};
const FEET = { left: [0.20, 0.05, 0.42], right: [-0.20, -0.02, -0.42] };

function idle(t) {
  const p = structuredClone(THRONE);
  const breath = Math.sin(t * 1.25);
  const slow = Math.sin(t * 0.31);
  p.hips = [0.018 * slow, 0.985 + 0.003 * breath, 0];
  p.hipsTurn = [0, 4 * slow, 0.9 * slow];
  p.chest = [1 - 1.1 * breath, 2 + 2 * slow, -0.6 * slow];
  // He looks over the field, and holds each look.
  p.head = [3 + 1.5 * Math.sin(t * 0.43), 17 * Math.tanh(2.2 * Math.sin(t * 0.52)), 0];
  p.left = { x: FEET.left[0], z: FEET.left[1], yaw: FEET.left[2], lift: 0, pitch: 0, moving: false };
  p.right = { x: FEET.right[0], z: FEET.right[1], yaw: FEET.right[2], lift: 0, pitch: 0, moving: false };
  return finish(p);
}

const walk = makeWalk({
  time: 1.66, stride: 1.18, width: 0.150, turnout: 0.22, height: 0.972, bob: 0.020, sway: 0.044, twist: 5, counter: 4, roll: 3.4, lean: 4,
  base: {
    chest: [0, -4, 0], head: [2, 2, 0], sword: [-0.46, 0.90, 0.06], blade: [-0.30, -0.52, -0.80], edge: [-0.1, -0.82, 0.55],
    face: [0.05, -0.75, 0.65], top: [-0.15, 0.6, 0.75], open: [0.35, 0],
  },
  arms(p, { late, two }) {
    p.sword[2] += 0.035 * late;
    p.sword[1] += 0.008 * two;
    p.shield = [0.43 - 0.02 * late, 0.915 + 0.03 * late ** 2, 0.09 - 0.20 * late];
    p.face = [0.05, -0.75 - 0.1 * late, 0.62 - 0.30 * late];
  },
});

// ---------- The blows ----------

/** Both hands on the sword, the right one next to the guard. */
const HIGH = { gripR: [0, 0, 1], gripL: [-0.185, 0, 1] };
/** Backhand: thumbs to the end of the handle, as he stands at rest. */
const BACKHAND = { gripR: [-0.030, HALF, 1], gripL: [-0.150, HALF, 1] };

/** What is coming needs room: the farther he steps back, the more it becomes a heavy leap. */
const leap = (back) => smooth((back - 0.45) / 0.60);

/** Poses written round his own middle, carried back and home again by `path`. The feet are written where they stand. */
function blow({ path, ...clip }) {
  const made = new Clip(clip);
  const way = new Track(path);
  const { at } = Clip.prototype;
  made.at = (t) => turned(at.call(made, t), 0, way.at(t)[0]);
  return made;
}

/** The volcano king: when he has the sword up, when it lands, how long it stays in the ground. */
export const FELL = { up: 1.18, falls: 1.58, hit: 1.80, stuck: 3.00, end: 3.99 };

/**
 * He heaves the sword over his head, hangs there, and brings it down into the ground before him.
 * back: how far he steps back first, metres; stays: he does not come back afterwards. The point goes in about 0.8 metres before where he stood.
 */
export function fell({ back = 0.85, stays = false } = {}) {
  const { up, falls, hit, stuck, end } = FELL;
  const down = { ...HIGH, hips: [0.02, 0.735, 0.03], hipsTurn: [20, 0, 0], chest: [40, 2, 0], head: [4, 0, 0], sword: [0, 0.800, 0.400], blade: [0, -0.785, 0.62], edge: [0, -0.62, -0.785] };
  const over = { ...HIGH, hips: [-0.02, 1.0, -0.08], hipsTurn: [-9, -8, 0], chest: [-20, -8, -1], head: [10, 6, 0], sword: [-0.05, 1.87, 0.03], blade: [-0.10, 0.22, -0.95], edge: [0, 0.95, 0.22] };
  const far = leap(back);
  const home = ([x, z, yaw]) => [x, z - (stays ? back : 0), yaw];
  const heave = (t) => 0.10 * smooth((t - hit + 0.02) / 0.03) * (1 - smooth((t - stuck - 0.10) / 0.18));
  const clip = blow({
    reach: BLADE, dig: heave, // the point goes into the ground, and has to be pulled out
    path: [{ t: 0, v: [0] }, { t: 0.95, v: [-back], stop: true }, { t: stuck + 0.2, v: [-back], stop: true }, { t: end - 0.1, v: [stays ? -back : 0], stop: true }],
    keys: [
      pose(0, THRONE),
      pose(0.36, THRONE, { hips: [-0.02, 0.94, -0.02], hipsTurn: [3, -8, 0], chest: [10, -10, 0], sword: [-0.07, 1.10, 0.38], blade: [-0.24, -0.93, 0.20], edge: [0.9, -0.2, 0.2] }),
      // It is heavy: his whole body goes round before the sword does.
      pose(0.76, THRONE, { hips: [-0.06, 0.93, -0.04], hipsTurn: [2, -30, 0], chest: [4, -36, -4], head: [2, 14, 0], sword: [-0.21, 1.17, 0.26], blade: [-0.26, -0.82, -0.40], edge: [0.2, -0.8, 0.5], gripR: [-0.01, 1.5, 1], gripL: [-0.180, 1.5, 1] }),
      pose(up, THRONE, { ...over, hips: [-0.03, 0.98, -0.08], chest: [-14, -14, -2], sword: [-0.10, 1.80, 0.04], blade: [-0.20, 0.50, -0.84], edge: [0, 0.84, 0.50] }),
      // There it hangs, and he stretches a little more.
      pose(falls - 0.14, THRONE, over),
      pose(falls, THRONE, { ...over, hips: [-0.01, 1.005, -0.05], chest: [-22, -6, 0] }),
      pose(mix(falls, hit, 0.50), THRONE, { ...HIGH, hips: [0.01, 0.95, 0.03], hipsTurn: [5, -4, 0], chest: [2, -3, 0], head: [2, 2, 0], sword: [-0.01, 1.60, 0.40], blade: [0, 0.76, 0.65], edge: [0, -0.65, 0.76] }),
      // He pulls it down close to himself, so the point goes past the enemy and not into it.
      pose(mix(falls, hit, 0.78), THRONE, { ...HIGH, hips: [0.02, 0.84, 0.02], hipsTurn: [13, -2, 0], chest: [22, 0, 0], head: [4, 0, 0], sword: [0, 1.18, 0.36], blade: [0, 0.02, 1], edge: [0, -1, 0.02] }),
      pose(hit, THRONE, down, true),
      pose(hit + 0.30, THRONE, { ...down, hips: [0.02, 0.715, 0.03], hipsTurn: [21, 0, 0], chest: [43, 3, 0], head: [10, 0, 0] }),
      // He looks up at what he has done.
      pose(stuck - 0.35, THRONE, { ...down, hips: [0.02, 0.73, 0.03], chest: [36, 2, 0], head: [-16, 0, 0] }),
      // It has to be torn out.
      pose(stuck, THRONE, { ...down, hips: [0.02, 0.70, 0.0], chest: [44, 2, 0], head: [6, 0, 0], sword: [0, 0.790, 0.39] }),
      pose(stuck + 0.28, THRONE, { hips: [0.02, 0.90, -0.03], hipsTurn: [4, 0, 0], chest: [8, 2, 0], head: [0, 0, 0], sword: [-0.02, 1.16, 0.42], blade: [0, -0.86, 0.50], edge: [0.3, -0.5, -0.80], gripR: [-0.02, 0.9, 1], gripL: [-0.17, 0.9, 1] }),
      pose(stuck + 0.62, THRONE, { hips: [0.015, 0.965, 0], hipsTurn: [2, 2, 0], chest: [4, 2, 0], sword: [0, 1.20, 0.41], blade: [0, -0.98, 0.14], edge: [0.9, -0.1, -0.1], gripR: [-0.04, 2.6, 1], gripL: [-0.155, 2.6, 1] }),
      pose(end, THRONE),
    ],
    feet: {
      left: { start: FEET.left, steps: [{ from: 0.62 - 0.12 * far, to: 0.94, at: [0.22, 0.02 - back, 0.30], lift: 0.05 + 0.10 * far }, { from: falls - 0.06, to: hit - 0.02, at: [0.23, 0.34 - back, 0.12], lift: 0.13 }, { from: stuck + 0.36, to: end - 0.16, at: home(FEET.left), lift: 0.06 }] },
      right: { start: FEET.right, steps: [{ from: 0.24 - 0.04 * far, to: 0.60, at: [-0.24, -0.30 - back, -0.66], lift: 0.06 + 0.12 * far }, { from: stuck + 0.18, to: stuck + 0.62, at: home(FEET.right), lift: 0.06 }] },
    },
    lead: { hips: 0.05, hipsTurn: 0.06, chest: 0.03 },
    events: [{ t: falls - 0.05, type: 'cleave' }, { t: hit, type: 'quake' }],
    end,
  });
  return shaken(clip, hit, 0.016);
}

/** The ice king: how low he has it, when the point tears the ground, when it is up, when he lowers it. */
export const RISE = { low: 0.92, goes: 1.33, hit: 1.49, high: 1.70, holds: 3.50, end: 4.50 };

/**
 * Backhand, low behind his hip; then a cut that comes up out of the ground and ends over his head.
 * The point tears the ground beside the victim's square, never the victim itself.
 */
export function rise({ back = 1.10, stays = false } = {}) {
  const { low, goes, hit, high, holds, end } = RISE;
  const far = leap(back);
  const home = ([x, z, yaw]) => [x, z - (stays ? back : 0), yaw];
  const coil = { ...BACKHAND, hips: [-0.07, 0.80, -0.08], hipsTurn: [12, -40, 0], chest: [26, -44, -6], head: [-18, 34, 0], sword: [-0.34, 0.86, -0.04], blade: [-0.16, -0.42, -0.88], edge: [0.1, -0.86, 0.40] };
  const top = { ...BACKHAND, hips: [0.03, 1.0, 0.05], hipsTurn: [-4, 8, 0], chest: [-12, 8, 4], head: [6, -8, 0], sword: [-0.14, 1.72, 0.40], blade: [-0.22, 0.95, 0.10], edge: [0.9, 0.2, -0.3] };
  const clip = blow({
    reach: BLADE, dig: (t) => 0.03 * smooth((t - goes) / 0.06) * (1 - smooth((t - hit - 0.02) / 0.05)),
    path: [{ t: 0, v: [0] }, { t: 0.80, v: [-back], stop: true }, { t: holds, v: [-back], stop: true }, { t: end - 0.1, v: [stays ? -back : 0], stop: true }],
    keys: [
      pose(0, THRONE),
      pose(0.36, THRONE, { ...BACKHAND, hips: [-0.03, 0.93, -0.03], hipsTurn: [4, -16, 0], chest: [10, -18, -2], head: [0, 12, 0], sword: [-0.18, 1.10, 0.26], blade: [-0.30, -0.92, -0.10], edge: [0.8, -0.2, 0.4] }),
      pose(low, THRONE, coil),
      // Lower still, and quite still.
      pose(goes - 0.12, THRONE, { ...coil, hips: [-0.08, 0.765, -0.10], hipsTurn: [13, -44, 0], chest: [29, -48, -7] }),
      pose(goes, THRONE, { ...coil, hips: [-0.06, 0.770, -0.06], hipsTurn: [13, -40, 0], chest: [29, -46, -7] }),
      pose(hit, THRONE, { ...BACKHAND, hips: [0.0, 0.80, 0.04], hipsTurn: [10, -8, 0], chest: [22, -10, -3], head: [-10, 6, 0], sword: [-0.20, 0.86, 0.40], blade: [-0.22, -0.78, 0.55], edge: [0, 0.6, 0.8] }),
      pose(mix(hit, high, 0.45), THRONE, { ...BACKHAND, hips: [0.02, 0.92, 0.07], hipsTurn: [2, 12, 0], chest: [4, 14, 1], head: [-2, -12, 0], sword: [-0.17, 1.30, 0.44], blade: [-0.25, 0.60, 0.72], edge: [0.1, 0.76, -0.62] }),
      pose(high, THRONE, top),
      pose(high + 0.16, THRONE, { ...top, hips: [0.03, 1.01, 0.05], chest: [-16, 10, 5], sword: [-0.13, 1.77, 0.36], blade: [-0.14, 0.98, -0.08] }, true),
      // He does not move until it is over.
      pose(holds, THRONE, { ...top, hips: [0.03, 1.0, 0.05], chest: [-14, 9, 5], sword: [-0.13, 1.755, 0.37], blade: [-0.14, 0.98, -0.06] }, true),
      pose(mix(holds, end, 0.42), THRONE, { ...BACKHAND, hips: [0.02, 0.97, 0.02], hipsTurn: [0, 6, 0], chest: [2, 6, 0], sword: [-0.22, 1.36, 0.44], blade: [-0.32, 0.10, 0.94], edge: [0.3, -0.2, -0.9] }),
      pose(mix(holds, end, 0.76), THRONE, { ...BACKHAND, hips: [0.015, 0.975, 0], chest: [5, 2, 0], sword: [-0.03, 1.21, 0.40], blade: [-0.16, -0.98, 0.10], edge: [0.95, -0.1, -0.1] }),
      pose(end, THRONE),
    ],
    feet: {
      left: { start: FEET.left, steps: [{ from: 0.56 - 0.10 * far, to: 0.84, at: [0.24, 0.20 - back, 0.10], lift: 0.05 + 0.10 * far }, { from: holds + 0.40, to: end - 0.12, at: home(FEET.left), lift: 0.06 }] },
      right: { start: FEET.right, steps: [{ from: 0.18 - 0.03 * far, to: 0.52, at: [-0.26, -0.34 - back, -0.80], lift: 0.06 + 0.12 * far }, { from: hit + 0.02, to: high + 0.12, at: [-0.22, -0.12 - back, -0.50], lift: 0.06 }, { from: holds + 0.12, to: holds + 0.48, at: home(FEET.right), lift: 0.05 }] },
    },
    lead: { hips: 0.05, hipsTurn: 0.06, chest: 0.03 },
    events: [{ t: goes - 0.02, type: 'cleave' }, { t: hit, type: 'rime' }],
    end,
  });
  return clip;
}

/** The blow goes back up the blade into his arms, and dies away. */
function shaken(clip, hit, strong) {
  const { at } = clip;
  clip.at = (t) => {
    const p = at(t);
    const s = t - hit;
    if (s > 0 && s < 0.8) {
      const k = strong * Math.exp(-8 * s) * Math.sin(s * 78);
      p.sword = [p.sword[0] + k, p.sword[1] + 0.6 * k, p.sword[2]];
      p.blade = [p.blade[0] + 1.6 * k, p.blade[1], p.blade[2]];
      p.head = [p.head[0] + 1.5 * k, p.head[1], p.head[2]];
    }
    return p;
  };
  return clip;
}

// He will not lie down: he sinks to his knees behind his sword, and stays there.
const KNEEL = [1, 0.17, 0.10, -0.50, -0.17, 0.10, -0.52];
const LEAN = { ...THRONE, sword: [0, 0.83, 0.42], blade: [0, -0.715, 0.70], gripR: [-0.030, HALF, 1], gripL: [-0.135, HALF, 1], legs: KNEEL };
const FALLEN = {
  hips: [0.01, 0.485, -0.05], hipsTurn: [9, -4, 2], chest: [34, -8, 5], head: [40, -4, 10], sword: [0.0, 0.75, 0.45], blade: [0, -0.648, 0.762],
  gripL: [-0.10, HALF, 0], shield: [0.35, 0.42, 0.26], face: [0.1, -0.95, 0.2], top: [-0.3, 0.2, 0.9], open: [0.6, 0],
};
const death = new Clip({
  reach: BLADE,
  keys: [
    pose(0, THRONE),
    pose(0.16, THRONE, { hips: [0, 0.965, -0.07], hipsTurn: [-4, 6, 0], chest: [-13, 10, 4], head: [-14, 8, 4], sword: [0.0, 1.17, 0.33], blade: [0, -0.995, 0.04] }),
    pose(0.55, THRONE, { hips: [0.02, 0.93, -0.06], hipsTurn: [6, 6, 2], chest: [22, 8, 3], head: [26, 4, 2] }),
    pose(1.00, THRONE, { hips: [0.05, 0.90, -0.04], hipsTurn: [8, 8, 4], chest: [24, 10, 6], head: [20, 6, 5], legs: [0, 0.17, 0.10, -0.42, -0.17, 0.10, -0.46] }),
    // The point slides away over the stone and the hilt comes down with him.
    pose(1.52, LEAN, { hips: [0.0, 0.535, -0.05], hipsTurn: [4, 4, 0], chest: [16, 6, 2], head: [20, 4, 2] }, true),
    pose(1.74, LEAN, { hips: [0.0, 0.52, -0.05], hipsTurn: [6, 4, 0], chest: [25, 6, 2], head: [30, 4, 3], sword: [0.0, 0.80, 0.43], blade: [0, -0.69, 0.724] }),
    // One last look up.
    pose(2.40, LEAN, { hips: [0.0, 0.53, -0.04], hipsTurn: [3, 2, 0], chest: [8, 3, 0], head: [-10, 2, 0] }),
    pose(3.05, LEAN, { hips: [0.0, 0.50, -0.05], hipsTurn: [8, 3, 1], chest: [28, 4, 3], head: [34, 4, 7], sword: [0.0, 0.77, 0.45], blade: [0, -0.665, 0.747] }),
    // The left hand lets go.
    pose(3.55, LEAN, FALLEN),
    pose(3.95, LEAN, { ...FALLEN, hipsTurn: [9, -6, 2], chest: [36, -11, 6], head: [44, -5, 11], shield: [0.36, 0.30, 0.14] }, true),
    pose(4.40, LEAN, { ...FALLEN, hipsTurn: [9, -6, 2], chest: [36, -11, 6], head: [44, -5, 11], shield: [0.36, 0.31, 0.13] }),
  ],
  feet: {
    left: { start: FEET.left, steps: [] },
    right: { start: FEET.right, steps: [{ from: 0.10, to: 0.36, at: [-0.21, -0.20, -0.45], lift: 0.04 }] },
  },
  events: [{ t: 0.06, type: 'hurt' }, { t: 1.50, type: 'kneel' }, { t: 3.95, type: 'still' }],
  alive: (t) => 1 - Math.min(1, Math.max(0, (t - 2.6) / 0.8)),
});

/** Both stand, walk and die alike; only their blows differ. */
export default { ice: { idle, walk, attack: rise(), rise, death }, volcano: { idle, walk, attack: fell(), fell, death } };
