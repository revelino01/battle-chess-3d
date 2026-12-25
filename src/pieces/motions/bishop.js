// The bishop: old, stooped and quiet. He leans on his staff; the ring over it does the work.
import { Clip, finish, pose, REST } from '../clip.js';
import { makeWalk, stepAt } from '../walk.js';

const FOOT = 0.98; // from the hand down to the end of the staff
const FEET = { left: [0.12, 0.04, 0.22], right: [-0.12, -0.05, -0.30] };

const VIGIL = {
  ...REST,
  hips: [-0.03, 0.950, -0.05], hipsTurn: [9, 3, -1], chest: [27, 2, -2], head: [9, 0, 0],
  sword: [-0.345, FOOT + 0.01, 0.330], blade: [-0.07, 1, 0.01], edge: [0.35, 0, 0.94],
  shield: [0.150, 0.985, 0.380], face: [-0.55, 0.05, 0.80], top: [0.30, 0.90, 0.10], open: [0.75, 0],
};

function idle(t) {
  const p = structuredClone(VIGIL);
  const breath = Math.sin(t * 1.1);
  const slow = Math.sin(t * 0.38);
  // He bows his head over his hand, then looks up as if he had heard something.
  const up = Math.tanh(2.4 * Math.sin(t * 0.45)) * 0.5 + 0.5;
  p.hips = [-0.03 + 0.010 * slow, 0.950 + 0.003 * breath, -0.05 + 0.004 * slow];
  p.hipsTurn = [9, 3 + 2 * slow, -1 + 0.6 * slow];
  p.chest = [28 - 3 * up - 1.4 * breath, 2 + 3 * slow, -2 - 0.5 * slow];
  p.head = [18 - 16 * up, -9 + 14 * up + 5 * slow, 3 - 3 * up];
  p.shield = [0.150 + 0.02 * Math.sin(t * 0.9), 0.985 + 0.012 * breath + 0.04 * up, 0.380 + 0.015 * Math.cos(t * 0.9)];
  p.left = { x: FEET.left[0], z: FEET.left[1], yaw: FEET.left[2], lift: 0, pitch: 0, moving: false };
  p.right = { x: FEET.right[0], z: FEET.right[1], yaw: FEET.right[2], lift: 0, pitch: 0, moving: false };
  return finish(p);
}

const STYLE = { time: 1.36, stride: 0.92, width: 0.105, turnout: 0.14, height: 0.948, bob: 0.014, sway: 0.030, twist: 4, counter: 3, roll: 2.6, lean: 9, lift: 0.04 };
const walk = makeWalk({
  ...STYLE,
  base: { ...VIGIL, hips: REST.hips, hipsTurn: REST.hipsTurn, chest: [26, 0, 0], head: [8, 0, 0] },
  arms(p, { cycle, late }) {
    // The staff walks too: it is set down with the left foot and stays there while he passes it.
    const n = stepAt(cycle, { ...STYLE, width: 0.42 }, -1);
    const end = [-0.30, n.lift * (n.moving ? 1.6 : 0), 0.32 + n.z - p.travel];
    const hand = [-0.355, 0, 0.32 + 0.42 * (n.z - p.travel)];
    const flat = Math.hypot(hand[0] - end[0], hand[2] - end[2]);
    hand[1] = end[1] + Math.sqrt(FOOT ** 2 - flat ** 2) + 0.005;
    p.sword = hand;
    p.blade = hand.map((v, i) => v - end[i]);
    p.edge = [0.35, 0, 0.94];
    p.shield = [0.160, 0.985 + 0.012 * late, 0.375 + 0.02 * late];
  },
});

const RAISED = { gripL: [-0.20, 0, 1], open: [0, 0] };
/** The staff stands on the ground, the right hand holds it there. */
const PLANTED = { sword: [-0.21, FOOT + 0.01, 0.55], blade: [-0.05, 1, 0.05], edge: [0.35, 0, 0.94] };
/** When the staff hits the ground. pieces/meteor.js counts from there: it lands 1.80 seconds later. */
export const CAST = 0.98;
const attack = new Clip({
  keys: [
    pose(0, VIGIL),
    // The free hand draws something up out of the ground.
    pose(0.24, VIGIL, { hips: [-0.02, 0.925, -0.05], hipsTurn: [10, -6, 0], chest: [32, -8, 0], head: [16, 0, 0], shield: [0.22, 0.80, 0.44], face: [-0.30, 0.30, 0.90], top: [0.6, 0.7, 0.1] }),
    pose(0.52, VIGIL, { ...RAISED, hips: [-0.02, 0.955, -0.08], hipsTurn: [2, -14, 0], chest: [10, -20, 0], head: [2, 6, 0], sword: [-0.19, 1.22, 0.40], blade: [-0.12, 0.98, -0.10], edge: [0.2, 0.2, 0.96] }),
    pose(0.76, VIGIL, { ...RAISED, hips: [-0.02, 0.985, -0.10], hipsTurn: [-4, -14, 0], chest: [-4, -18, 0], head: [-12, 8, 0], sword: [-0.19, 1.46, 0.34], blade: [-0.14, 0.98, -0.08], edge: [0.35, 0.10, 0.93] }),
    // The staff comes down, and its ring lets go.
    pose(CAST, VIGIL, { ...RAISED, hips: [0.02, 0.86, 0.16], hipsTurn: [12, -2, 0], chest: [34, -4, 0], head: [-4, 0, 0], sword: [-0.21, FOOT + 0.015, 0.55], blade: [-0.05, 1, 0.06], edge: [0.35, 0, 0.94] }, true),
    // The open hand and the eyes follow the ring up.
    pose(1.34, VIGIL, { ...PLANTED, hips: [0.02, 0.88, 0.12], hipsTurn: [6, -8, 0], chest: [10, -14, 0], head: [-20, 4, 0], shield: [0.30, 1.44, 0.46], face: [0.05, 0.85, 0.50], top: [0.10, 0.45, -0.85], gripL: [-0.20, 0, 0], open: [1, 0] }),
    pose(1.92, VIGIL, { ...PLANTED, hips: [0.02, 0.90, 0.08], hipsTurn: [-1, -10, 0], chest: [-6, -14, 0], head: [-34, 4, 0], shield: [0.32, 1.72, 0.30], face: [0.05, 0.90, 0.40], top: [0.10, 0.35, -0.90], gripL: [-0.20, 0, 0], open: [1, 0] }),
    pose(2.24, VIGIL, { ...PLANTED, hips: [0.02, 0.90, 0.05], hipsTurn: [-3, -4, 0], chest: [-9, -4, 0], head: [-36, 2, 0], shield: [0.34, 1.76, 0.16], face: [0.05, 0.85, 0.50], top: [0.10, 0.45, -0.88], gripL: [-0.20, 0, 0], open: [0.6, 0] }),
    // He pulls it down.
    pose(2.70, VIGIL, { ...PLANTED, hips: [0.03, 0.84, 0.19], hipsTurn: [12, -14, 0], chest: [30, -26, 0], head: [-6, 0, 0], shield: [0.14, 1.06, 0.76], face: [0.05, -0.35, 0.93], top: [-0.10, 0.92, 0.36], gripL: [-0.20, 0, 0], open: [0.9, 0] }, true),
    // The shock: he leans into his staff.
    pose(2.90, VIGIL, { ...PLANTED, hips: [0.02, 0.83, 0.10], hipsTurn: [10, -8, 0], chest: [38, -14, 0], head: [22, 2, 0], shield: [0.10, 1.16, 0.62], face: [-0.15, 0.10, 0.98], top: [-0.10, 0.99, -0.10], gripL: [-0.20, 0, 0], open: [0.8, 0] }),
    // He looks up, and the ring comes home.
    pose(3.30, VIGIL, { ...PLANTED, hips: [0.02, 0.88, 0.09], hipsTurn: [6, -4, 0], chest: [16, -8, 0], head: [-16, -6, 0], shield: [0.20, 1.10, 0.52], face: [-0.30, 0.30, 0.85], top: [0.1, 0.9, -0.2], gripL: [-0.20, 0, 0], open: [0.8, 0] }),
    pose(3.74, VIGIL, { hips: [0.0, 0.920, 0.05], hipsTurn: [8, -2, 0], chest: [22, -5, 0], head: [2, 0, 0], sword: [-0.33, FOOT + 0.07, 0.46], blade: [-0.03, 1, 0.02], shield: [0.19, 1.04, 0.45], gripL: [-0.20, 0, 0] }),
    pose(4.25, VIGIL),
  ],
  feet: {
    left: { start: FEET.left, steps: [{ from: 0.74, to: 0.96, at: [0.13, 0.44, 0.08], lift: 0.07 }, { from: 3.36, to: 3.74, at: FEET.left, lift: 0.05 }] },
    right: { start: FEET.right, steps: [{ from: 0.22, to: 0.48, at: [-0.15, -0.20, -0.50], lift: 0.04 }, { from: 3.78, to: 4.12, at: FEET.right, lift: 0.04 }] },
  },
  lead: { hips: 0.03, hipsTurn: 0.04, chest: 0.02 },
  events: [{ t: 0.18, type: 'gather' }, { t: 0.82, type: 'swing', rate: 0.75 }, { t: CAST, type: 'cast' }],
});

// The staff slips away, and he goes down into his robe as if there were nobody in it.
const KNEEL = [1, 0.15, 0.10, -0.42, -0.15, 0.10, -0.46];
const HEAP = {
  ...VIGIL, legs: KNEEL,
  hips: [0.0, 0.375, -0.16], hipsTurn: [34, 6, 4], chest: [74, 10, 6], head: [66, 12, 10],
  sword: [-0.56, 0.095, 0.10], blade: [-0.25, 0.055, 0.97], edge: [0.97, 0, 0.25],
  hands: [1, 0.27, 0.075, 0.36, -0.24, 0.075, 0.40], open: [0.8, 0.8],
};
const FLAT = {
  ...HEAP, legs: [1, 0.16, 0.09, -0.80, -0.13, 0.09, -0.74],
  hips: [0.01, 0.185, 0.06], hipsTurn: [82, 6, 3], chest: [88, 8, 4], head: [86, 14, 10],
  hands: [1, 0.40, 0.065, 0.72, -0.36, 0.065, 0.84], open: [0.9, 0.9],
};
const death = new Clip({
  keys: [
    pose(0, VIGIL),
    pose(0.16, VIGIL, { hips: [-0.02, 0.950, -0.09], hipsTurn: [0, 6, 0], chest: [4, 10, 3], head: [-16, 8, 5], shield: [0.24, 1.16, 0.36], face: [-0.3, 0.5, 0.8] }),
    // Hangs on the staff with both hands.
    pose(0.62, VIGIL, { gripL: [0.17, 0, 1], open: [0, 0], hips: [-0.02, 0.90, -0.05], hipsTurn: [8, -4, 3], chest: [34, -8, 4], head: [30, -4, 6], sword: [-0.30, FOOT + 0.005, 0.40], blade: [0.02, 1, 0.03] }),
    pose(1.10, VIGIL, { gripL: [0.17, 0, 1], open: [0, 0], hips: [-0.03, 0.86, -0.05], hipsTurn: [9, -6, 5], chest: [38, -10, 6], head: [34, -6, 10], sword: [-0.30, FOOT + 0.005, 0.40], blade: [0.03, 1, 0.05], legs: [0, 0.15, 0.10, -0.34, -0.15, 0.10, -0.38] }),
    // Lets go: the staff tips over and he sinks straight down.
    pose(1.62, VIGIL, {
      legs: KNEEL, hips: [0.0, 0.50, -0.12], hipsTurn: [4, 2, 2], chest: [14, 2, 3], head: [22, 0, 6],
      sword: [-0.44, 0.84, 0.46], blade: [-0.16, 0.86, 0.48], edge: [0.95, 0, 0.3], gripL: [0.17, 0, 0], hands: [0.9, 0.31, 0.60, 0.22, -0.31, 0.62, 0.26], open: [0.8, 0.8],
    }),
    pose(2.02, VIGIL, { ...HEAP, hips: [0.0, 0.42, -0.14], hipsTurn: [16, 4, 3], chest: [40, 6, 4], head: [38, 6, 8], sword: [-0.52, 0.36, 0.26], blade: [-0.24, 0.30, 0.92], hands: [1, 0.29, 0.30, 0.32, -0.27, 0.30, 0.36] }),
    pose(2.24, HEAP, { chest: [62, 9, 5], head: [56, 10, 9], hips: [0.0, 0.39, -0.15], sword: [-0.56, 0.095, 0.12], blade: [-0.25, 0.055, 0.97], hands: [1, 0.27, 0.10, 0.36, -0.24, 0.10, 0.40] }, true),
    pose(2.70, HEAP),
    // For a moment he holds himself up; then the arms give way and he lies down on his face.
    pose(3.06, HEAP, { chest: [70, 10, 7], head: [60, 12, 12], hips: [0.0, 0.365, -0.13] }),
    pose(3.44, FLAT, { hips: [0.01, 0.200, 0.06], hipsTurn: [74, 6, 3], chest: [87, 8, 4], head: [84, 10, 8] }, true),
    pose(3.60, FLAT, { head: [80, 12, 9] }),
    pose(3.90, FLAT, {}, true),
    pose(4.30, FLAT),
  ],
  feet: {
    left: { start: FEET.left, steps: [] },
    right: { start: FEET.right, steps: [{ from: 0.10, to: 0.36, at: [-0.15, -0.18, -0.36], lift: 0.04 }] },
  },
  events: [{ t: 0.05, type: 'hurt' }, { t: 1.62, type: 'kneel' }, { t: 2.24, type: 'fall' }, { t: 3.44, type: 'fall' }, { t: 3.9, type: 'still' }],
  alive: (t) => 1 - Math.min(1, Math.max(0, (t - 1.4) / 1.0)),
});

export default { idle, walk, attack, death };
