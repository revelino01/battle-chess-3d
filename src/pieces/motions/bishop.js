// The bishop: quiet. The staff does the work, and the ground answers.
import { Clip, finish, pose, REST } from '../clip.js';
import { makeWalk, stepAt } from '../walk.js';

const FOOT = 1.10; // from the hand down to the end of the staff
const FEET = { left: [0.12, 0.04, 0.22], right: [-0.12, -0.05, -0.30] };

const VIGIL = {
  ...REST,
  hips: [-0.01, 0.985, 0], hipsTurn: [0, 3, 0], chest: [3, 2, 0], head: [6, 0, 0],
  sword: [-0.335, FOOT + 0.01, 0.255], blade: [0.02, 1, 0.01], edge: [0.35, 0, 0.94],
  shield: [0.175, 1.085, 0.335], face: [-0.55, 0.05, 0.80], top: [0.30, 0.90, 0.10], open: [0.75, 0],
};

function idle(t) {
  const p = structuredClone(VIGIL);
  const breath = Math.sin(t * 1.1);
  const slow = Math.sin(t * 0.38);
  // He bows his head over his hand, then looks up as if he had heard something.
  const up = Math.tanh(2.4 * Math.sin(t * 0.45)) * 0.5 + 0.5;
  p.hips = [-0.01 + 0.010 * slow, 0.985 + 0.003 * breath, 0.004 * slow];
  p.hipsTurn = [0, 3 + 2 * slow, 0.6 * slow];
  p.chest = [5 - 3 * up - 1.2 * breath, 2 + 4 * slow, -0.5 * slow];
  p.head = [15 - 15 * up, -9 + 14 * up + 5 * slow, 3 - 3 * up];
  p.shield = [0.175 + 0.02 * Math.sin(t * 0.9), 1.085 + 0.012 * breath + 0.05 * up, 0.335 + 0.015 * Math.cos(t * 0.9)];
  p.left = { x: FEET.left[0], z: FEET.left[1], yaw: FEET.left[2], lift: 0, pitch: 0, moving: false };
  p.right = { x: FEET.right[0], z: FEET.right[1], yaw: FEET.right[2], lift: 0, pitch: 0, moving: false };
  return finish(p);
}

const STYLE = { time: 1.30, stride: 1.06, width: 0.095, turnout: 0.12, height: 0.980, bob: 0.012, sway: 0.024, twist: 5, counter: 4, roll: 1.8, lean: 5, lift: 0.04 };
const walk = makeWalk({
  ...STYLE,
  base: { ...VIGIL, hips: REST.hips, hipsTurn: REST.hipsTurn, chest: [2, 0, 0], head: [2, 0, 0] },
  arms(p, { cycle, late }) {
    // The staff walks too: it is set down with the left foot and stays there while he passes it.
    const n = stepAt(cycle, { ...STYLE, width: 0.36 }, -1);
    const end = [-0.36, n.lift * (n.moving ? 1.6 : 0), 0.24 + n.z - p.travel];
    const hand = [-0.335, 0, 0.24 + 0.42 * (n.z - p.travel)];
    const flat = Math.hypot(hand[0] - end[0], hand[2] - end[2]);
    hand[1] = end[1] + Math.sqrt(FOOT ** 2 - flat ** 2) + 0.005;
    p.sword = hand;
    p.blade = hand.map((v, i) => v - end[i]);
    p.edge = [0.35, 0, 0.94];
    p.shield = [0.185, 1.09 + 0.012 * late, 0.325 + 0.02 * late];
  },
});

const RAISED = { gripL: [-0.24, 0, 1], open: [0, 0] };
const attack = new Clip({
  keys: [
    pose(0, VIGIL),
    // The free hand draws something up out of the ground.
    pose(0.40, VIGIL, { hips: [-0.01, 0.955, -0.04], hipsTurn: [3, -6, 0], chest: [12, -10, 0], head: [16, 0, 0], shield: [0.24, 0.84, 0.40], face: [-0.30, 0.30, 0.90], top: [0.6, 0.7, 0.1] }),
    pose(0.84, VIGIL, { ...RAISED, hips: [-0.02, 0.965, -0.08], hipsTurn: [-2, -14, 0], chest: [-3, -20, 0], head: [2, 6, 0], sword: [-0.13, 1.32, 0.34], blade: [0.10, 0.97, -0.20], edge: [0.2, 0.2, 0.96] }),
    pose(1.22, VIGIL, { ...RAISED, hips: [-0.02, 0.995, -0.10], hipsTurn: [-7, -14, 0], chest: [-15, -18, 0], head: [-6, 8, 0], sword: [-0.09, 1.64, 0.25], blade: [0.08, 0.95, -0.28], edge: [0.2, 0.28, 0.94] }),
    pose(1.36, VIGIL, { ...RAISED, hips: [-0.02, 0.998, -0.09], hipsTurn: [-7, -12, 0], chest: [-14, -16, 0], head: [-5, 8, 0], sword: [-0.08, 1.66, 0.27], blade: [0.08, 0.95, -0.25], edge: [0.2, 0.25, 0.94] }),
    // The staff comes down.
    pose(1.56, VIGIL, { ...RAISED, hips: [0.02, 0.86, 0.16], hipsTurn: [10, -2, 0], chest: [22, -4, 0], head: [6, 0, 0], sword: [-0.14, FOOT + 0.015, 0.60], blade: [0.04, 1, 0.06], edge: [0.35, 0, 0.94] }, true),
    // One hand holds it there, the other sends the cold or the fire ahead.
    pose(1.82, VIGIL, { hips: [0.03, 0.85, 0.18], hipsTurn: [9, -12, 0], chest: [15, -26, 0], head: [2, 0, 0], sword: [-0.14, FOOT + 0.01, 0.60], blade: [0.04, 1, 0.05], shield: [0.13, 1.36, 0.74], face: [0.02, 0.62, 0.78], top: [-0.15, 0.75, -0.60], gripL: [-0.24, 0, 0], open: [1, 0] }, true),
    pose(2.50, VIGIL, { hips: [0.03, 0.87, 0.16], hipsTurn: [7, -12, 0], chest: [10, -26, 0], head: [-3, 0, 0], sword: [-0.14, FOOT + 0.01, 0.60], blade: [0.04, 1, 0.04], shield: [0.14, 1.50, 0.70], face: [0.02, 0.72, 0.68], top: [-0.15, 0.65, -0.70], gripL: [-0.24, 0, 0], open: [1, 0] }),
    pose(2.95, VIGIL, { hips: [0.0, 0.935, 0.08], hipsTurn: [2, -2, 0], chest: [6, -6, 0], head: [4, 0, 0], sword: [-0.26, FOOT + 0.10, 0.44], blade: [0.03, 1, 0.02], shield: [0.22, 1.16, 0.46], face: [-0.30, 0.30, 0.85], top: [0.1, 0.9, -0.2], gripL: [-0.24, 0, 0] }),
    pose(3.45, VIGIL),
  ],
  feet: {
    left: { start: FEET.left, steps: [{ from: 1.30, to: 1.54, at: [0.13, 0.44, 0.08], lift: 0.07 }, { from: 2.60, to: 2.98, at: FEET.left, lift: 0.05 }] },
    right: { start: FEET.right, steps: [{ from: 0.36, to: 0.68, at: [-0.15, -0.20, -0.50], lift: 0.04 }, { from: 3.00, to: 3.34, at: FEET.right, lift: 0.04 }] },
  },
  lead: { hips: 0.04, hipsTurn: 0.05, chest: 0.02 },
  events: [{ t: 0.30, type: 'gather' }, { t: 1.42, type: 'swing', rate: 0.75 }, { t: 1.56, type: 'cast' }],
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
    pose(0.16, VIGIL, { hips: [-0.01, 0.965, -0.07], hipsTurn: [-4, 6, 0], chest: [-10, 10, 3], head: [-16, 8, 5], shield: [0.26, 1.22, 0.30], face: [-0.3, 0.5, 0.8] }),
    // Hangs on the staff with both hands.
    pose(0.62, VIGIL, { gripL: [0.17, 0, 1], open: [0, 0], hips: [-0.02, 0.90, -0.05], hipsTurn: [8, -4, 3], chest: [24, -8, 6], head: [30, -4, 6], sword: [-0.24, FOOT + 0.005, 0.36], blade: [0.02, 1, 0.03] }),
    pose(1.10, VIGIL, { gripL: [0.17, 0, 1], open: [0, 0], hips: [-0.03, 0.86, -0.05], hipsTurn: [9, -6, 5], chest: [27, -10, 9], head: [34, -6, 10], sword: [-0.24, FOOT + 0.005, 0.36], blade: [0.03, 1, 0.05], legs: [0, 0.15, 0.10, -0.34, -0.15, 0.10, -0.38] }),
    // Lets go: the staff tips over and he sinks straight down.
    pose(1.62, VIGIL, {
      legs: KNEEL, hips: [0.0, 0.50, -0.12], hipsTurn: [4, 2, 2], chest: [14, 2, 3], head: [22, 0, 6],
      sword: [-0.40, 0.92, 0.42], blade: [-0.16, 0.86, 0.48], edge: [0.95, 0, 0.3], gripL: [0.17, 0, 0], hands: [0.9, 0.31, 0.60, 0.22, -0.31, 0.62, 0.26], open: [0.8, 0.8],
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
