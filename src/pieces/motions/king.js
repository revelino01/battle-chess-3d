// The king: weight. Nothing starts fast, and everything he hits stays hit.
import { Clip, finish, pose, REST } from '../clip.js';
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
  time: 1.42, stride: 1.24, width: 0.135, turnout: 0.20, height: 0.978, bob: 0.016, sway: 0.034, twist: 6, counter: 5, roll: 2.6, lean: 3,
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

// Lifts the sword from the ground, carries it round and over, and lets it fall like a tree.
const HIGH = { gripR: [0, 0, 1], gripL: [-0.185, 0, 1] };
const attack = new Clip({
  reach: BLADE,
  keys: [
    pose(0, THRONE),
    pose(0.34, THRONE, { hips: [-0.02, 0.96, -0.02], hipsTurn: [2, -8, 0], chest: [6, -10, 0], sword: [-0.06, 1.12, 0.40], blade: [-0.22, -0.93, 0.22], edge: [0.9, -0.2, 0.2] }),
    pose(0.72, THRONE, { hips: [-0.05, 0.965, -0.06], hipsTurn: [0, -28, 0], chest: [2, -34, -3], head: [2, 12, 0], sword: [-0.30, 1.16, 0.26], blade: [-0.86, -0.20, -0.10], edge: [0.2, -0.8, 0.5], gripR: [-0.01, 1.5, 1], gripL: [-0.180, 1.5, 1] }),
    pose(1.12, THRONE, { ...HIGH, hips: [-0.05, 0.985, -0.10], hipsTurn: [-6, -34, 0], chest: [-12, -34, -4], head: [4, 18, 0], sword: [-0.20, 1.70, 0.06], blade: [-0.28, 0.66, -0.70], edge: [-0.1, 0.70, 0.70] }),
    pose(1.42, THRONE, { ...HIGH, hips: [-0.04, 1.0, -0.12], hipsTurn: [-8, -32, 0], chest: [-15, -30, -3], head: [6, 16, 0], sword: [-0.12, 1.80, 0.08], blade: [-0.14, 0.62, -0.78], edge: [-0.04, 0.78, 0.62] }),
    // Falls.
    pose(1.62, THRONE, { ...HIGH, hips: [0.0, 0.93, 0.10], hipsTurn: [6, -14, 0], chest: [10, -12, 0], head: [2, 6, 0], sword: [-0.06, 1.66, 0.46], blade: [-0.05, 0.60, 0.80], edge: [0.0, -0.80, 0.60] }),
    pose(1.78, THRONE, { ...HIGH, hips: [0.03, 0.79, 0.24], hipsTurn: [16, 0, 0], chest: [38, 2, 0], head: [10, 0, 0], sword: [0.0, 0.70, 0.86], blade: [0, -0.53, 0.848], edge: [0, -0.848, -0.53] }, true),
    pose(2.16, THRONE, { ...HIGH, hips: [0.03, 0.775, 0.24], hipsTurn: [17, 0, 0], chest: [40, 3, 0], head: [2, 0, 0], sword: [0.0, 0.69, 0.86], blade: [0, -0.53, 0.848], edge: [0, -0.848, -0.53] }, true),
    // Straightens up behind it and sets the point down again.
    pose(2.62, THRONE, { hips: [0.02, 0.89, 0.12], hipsTurn: [8, 0, 0], chest: [20, 2, 0], head: [0, 0, 0], sword: [-0.02, 0.98, 0.66], blade: [0.0, -0.62, 0.74], edge: [0.25, -0.70, -0.60], gripR: [-0.02, 0.9, 1], gripL: [-0.17, 0.9, 1] }),
    pose(3.10, THRONE, { hips: [0.015, 0.965, 0.03], hipsTurn: [2, 2, 0], chest: [6, 2, 0], sword: [0, 1.20, 0.44], blade: [0, -0.97, 0.20], edge: [0.9, -0.1, -0.1], gripR: [-0.04, 2.6, 1], gripL: [-0.155, 2.6, 1] }),
    pose(3.55, THRONE),
  ],
  feet: {
    left: { start: FEET.left, steps: [{ from: 0.78, to: 1.10, at: [0.17, 0.10, 0.20], lift: 0.05 }, { from: 1.46, to: 1.74, at: [0.17, 0.56, 0.08], lift: 0.09 }, { from: 2.44, to: 2.92, at: FEET.left, lift: 0.06 }] },
    right: { start: FEET.right, steps: [{ from: 0.40, to: 0.74, at: [-0.21, -0.22, -0.62], lift: 0.05 }, { from: 2.94, to: 3.32, at: FEET.right, lift: 0.05 }] },
  },
  lead: { hips: 0.05, hipsTurn: 0.06, chest: 0.03 },
  events: [{ t: 1.52, type: 'swing', rate: 0.62 }, { t: 1.78, type: 'slam', along: 1 }],
});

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

export default { idle, walk, attack, death };
