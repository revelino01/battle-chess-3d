// The queen: balance and speed. She waits on one leg, and strikes twice before the first blow is over.
import { Clip, finish, pose, REST } from '../clip.js';
import { makeWalk } from '../walk.js';

const FEET = { left: [0.13, 0.15, 0.30], right: [-0.13, -0.09, -0.55] };

// Weight on the back leg, one blade low and one across.
const POISE = {
  ...REST,
  hips: [-0.045, 0.972, -0.035], hipsTurn: [0, -14, -3.5], chest: [-1, -8, 2.5], head: [1, 4, -1],
  sword: [-0.375, 0.93, 0.10], blade: [-0.16, -0.72, 0.62], edge: [0.05, 0.62, 0.72],
  shield: [0.265, 1.085, 0.315], face: [-0.62, 0.40, 0.55], top: [0.35, -0.55, 0.75],
};

function idle(t) {
  const p = structuredClone(POISE);
  const breath = Math.sin(t * 1.55);
  const slow = Math.sin(t * 0.47);
  // Now and then she turns the left blade over, once, without looking at it.
  const beat = t % 6.4;
  const flick = beat > 3.4 && beat < 4.5 ? Math.sin(((beat - 3.4) / 1.1) * Math.PI) ** 2 : 0;
  p.hips = [-0.045 + 0.012 * slow, 0.972 + 0.004 * breath, -0.035];
  p.hipsTurn = [0, -14 + 2 * slow, -3.5 - slow];
  p.chest = [-1 - 1.3 * breath, -8 + 3 * slow, 2.5 + 0.8 * slow];
  p.head = [1 + 1.5 * Math.sin(t * 0.6), 4 + 15 * Math.tanh(2.6 * Math.sin(t * 0.63)), -1 + 2 * slow];
  p.sword = [-0.375 - 0.006 * breath, 0.93 + 0.006 * breath, 0.10 + 0.012 * slow];
  p.blade = [-0.16, -0.72 + 0.06 * breath, 0.62];
  p.shield = [0.265 + 0.02 * flick, 1.085 + 0.007 * breath + 0.03 * flick, 0.315 + 0.03 * flick];
  p.face = [-0.62 + 1.0 * flick, 0.40 + 0.03 * breath - 0.55 * flick, 0.55 + 0.25 * flick];
  p.top = [0.35 + 0.2 * flick, -0.55 + 0.1 * flick, 0.75];
  p.left = { x: FEET.left[0], z: FEET.left[1], yaw: FEET.left[2], lift: 0, pitch: 0, moving: false };
  p.right = { x: FEET.right[0], z: FEET.right[1], yaw: FEET.right[2], lift: 0, pitch: 0, moving: false };
  return finish(p);
}

const walk = makeWalk({
  time: 1.08, stride: 1.36, width: 0.062, turnout: 0.07, height: 0.980, bob: 0.017, sway: 0.030, twist: 10, counter: 9, roll: 4, lean: 2,
  base: {
    chest: [-1, 0, 0], head: [0, 0, 0],
    sword: [-0.345, 0.93, 0.03], blade: [-0.20, -0.45, -0.87], edge: [0, -0.88, 0.45],
    shield: [0.345, 0.93, 0.03], face: [0.20, -0.45, -0.87], top: [0, -0.88, 0.45],
  },
  arms(p, { late }) {
    p.sword[2] += 0.17 * late;
    p.sword[1] += 0.030 * late ** 2;
    p.shield[2] -= 0.17 * late;
    p.shield[1] += 0.030 * late ** 2;
    p.blade = [-0.20, -0.45 - 0.10 * late, -0.87 + 0.10 * late];
    p.face = [0.20, -0.45 + 0.10 * late, -0.87 - 0.10 * late];
  },
});

const attack = new Clip({
  keys: [
    pose(0, POISE),
    // Folds together behind her blades.
    pose(0.30, POISE, {
      hips: [-0.05, 0.84, -0.12], hipsTurn: [8, -38, 0], chest: [16, -52, 0], head: [2, -6, 0],
      sword: [-0.40, 1.05, -0.14], blade: [-0.30, 0.25, 0.90], edge: [0, -0.95, 0.25],
      shield: [-0.10, 1.26, 0.36], face: [-0.80, 0.42, -0.10], top: [0.35, 0.10, 0.90],
    }),
    pose(0.42, POISE, {
      hips: [-0.03, 0.85, 0.02], hipsTurn: [8, -34, 0], chest: [16, -46, 0], head: [2, -4, 0],
      sword: [-0.40, 1.04, -0.10], blade: [-0.30, 0.22, 0.90], edge: [0, -0.95, 0.25],
      shield: [-0.10, 1.32, 0.42], face: [-0.72, 0.60, 0.10], top: [0.35, 0.10, 0.90],
    }),
    // One: the left blade opens outwards at the height of a throat.
    pose(0.54, POISE, {
      hips: [0.02, 0.82, 0.34], hipsTurn: [8, 4, 0], chest: [10, 6, 0], head: [2, 0, 0],
      sword: [-0.38, 1.05, 0.12], blade: [-0.20, 0.15, 0.95], edge: [0, -0.95, 0.15],
      shield: [0.16, 1.40, 0.86], face: [0.10, 0.10, 0.98], top: [0.98, 0, -0.10],
    }),
    pose(0.66, POISE, {
      hips: [0.04, 0.82, 0.42], hipsTurn: [6, 24, 0], chest: [8, 34, 0], head: [2, 4, 0],
      sword: [-0.30, 1.12, 0.24], blade: [-0.05, 0.12, 0.98], edge: [0, -0.95, 0.12],
      shield: [0.58, 1.34, 0.52], face: [0.90, 0.10, 0.30], top: [0.30, 0, -0.95],
    }),
    // Two: the right blade goes straight through the opening.
    pose(0.84, POISE, {
      hips: [0.02, 0.80, 0.66], hipsTurn: [10, 34, 0], chest: [16, 46, 0], head: [4, 2, 0],
      sword: [0.02, 1.32, 1.20], blade: [0.02, 0.05, 1.0], edge: [0, -1, 0.05],
      shield: [0.50, 1.12, 0.28], face: [0.60, -0.20, -0.60], top: [0.30, -0.9, 0.2],
    }, true),
    pose(1.02, POISE, {
      hips: [0.02, 0.80, 0.67], hipsTurn: [10, 35, 0], chest: [16, 47, 0], head: [4, 2, 0],
      sword: [0.02, 1.31, 1.21], blade: [0.02, 0.04, 1.0], edge: [0, -1, 0.05],
      shield: [0.49, 1.10, 0.28], face: [0.60, -0.20, -0.60], top: [0.30, -0.9, 0.2],
    }, true),
    // Draws it out and is back where she was.
    pose(1.30, POISE, {
      hips: [-0.02, 0.86, 0.40], hipsTurn: [4, 4, 0], chest: [8, 4, 0], head: [3, 4, 0],
      sword: [-0.34, 1.14, 0.52], blade: [-0.35, 0.10, 0.90], edge: [0, -0.95, 0.15],
      shield: [0.34, 1.12, 0.62], face: [-0.30, 0.45, 0.80], top: [0.35, -0.55, 0.75],
    }),
    pose(1.68, POISE, {
      hips: [-0.05, 0.935, 0.02], hipsTurn: [1, -16, -2], chest: [1, -12, 1], head: [2, 4, 0],
      sword: [-0.44, 1.02, 0.12], blade: [-0.42, -0.30, 0.80], edge: [0, 0.2, 0.9],
    }),
    pose(2.05, POISE),
  ],
  feet: {
    left: { start: FEET.left, steps: [{ from: 0.30, to: 0.54, at: [0.12, 0.70, 0.10], lift: 0.06 }, { from: 1.10, to: 1.42, at: FEET.left, lift: 0.06 }] },
    right: { start: FEET.right, steps: [{ from: 0.60, to: 0.84, at: [-0.10, 0.36, -0.50], lift: 0.05 }, { from: 1.44, to: 1.80, at: FEET.right, lift: 0.05 }] },
  },
  lead: { hips: 0.03, hipsTurn: 0.04, chest: 0.02 },
  events: [{ t: 0.44, type: 'swing', rate: 1.35 }, { t: 0.54, type: 'thrust', along: 1, hand: 'l' }, { t: 0.72, type: 'swing', rate: 1.5 }, { t: 0.84, type: 'thrust', along: 1 }],
});

// Two steps back, and her legs give way: she sits down hard and falls on her back.
const DOWN = {
  ...POISE,
  hips: [-0.02, 0.165, -0.62], hipsTurn: [-86, -2, 0], chest: [-91, -4, 2], head: [-80, 6, 0],
  sword: [-0.56, 0.075, -0.92], blade: [-0.75, 0.0, 0.45], edge: [0.45, 0.02, 0.75],
  shield: [0.60, 0.075, -1.10], face: [0.80, 0.0, -0.30], top: [0.3, 0.02, 0.8], open: [0.5, 0.35],
};
const death = new Clip({
  keys: [
    pose(0, POISE),
    pose(0.14, POISE, {
      hips: [-0.04, 0.945, -0.13], hipsTurn: [-6, -4, 0], chest: [-20, 8, 5], head: [-22, 6, 6],
      sword: [-0.52, 1.10, 0.10], blade: [-0.70, 0.30, 0.55], shield: [0.48, 1.22, 0.24], face: [0.40, 0.70, 0.45], top: [0.6, -0.5, 0.5],
    }),
    pose(0.42, POISE, {
      hips: [-0.05, 0.90, -0.26], hipsTurn: [6, -4, 2], chest: [16, 2, 4], head: [22, 2, 3],
      sword: [-0.44, 0.92, 0.10], blade: [-0.50, -0.45, 0.65], shield: [0.20, 1.12, 0.06], face: [-0.50, 0.70, 0.35], top: [0.5, -0.1, 0.8],
    }),
    pose(0.80, POISE, {
      hips: [-0.03, 0.80, -0.42], hipsTurn: [2, -6, 0], chest: [6, -4, -4], head: [2, -6, -6],
      sword: [-0.50, 0.86, -0.12], blade: [-0.72, -0.30, 0.50], shield: [0.36, 1.02, -0.04], face: [0.10, 0.75, 0.55], top: [0.6, -0.3, 0.6],
    }),
    pose(1.14, POISE, {
      hips: [-0.02, 0.36, -0.60], hipsTurn: [-24, -4, 0], chest: [-18, -4, -2], head: [2, -4, -3],
      sword: [-0.60, 0.42, -0.62], blade: [-0.80, 0.05, 0.40], shield: [0.56, 0.66, -0.42], face: [0.60, 0.50, 0.30], top: [0.4, -0.3, 0.7], open: [0.2, 0.1],
    }),
    pose(1.24, POISE, {
      hips: [-0.02, 0.190, -0.62], hipsTurn: [-36, -4, 0], chest: [-34, -4, -1], head: [-14, -4, -3],
      sword: [-0.62, 0.20, -0.74], blade: [-0.80, 0.03, 0.40], edge: [0.45, 0.02, 0.75], shield: [0.62, 0.46, -0.62], face: [0.72, 0.30, 0.10], top: [0.3, -0.2, 0.8], open: [0.3, 0.2],
    }),
    pose(1.52, DOWN, { chest: [-91, -4, 1], head: [-92, 0, 0], shield: [0.62, 0.090, -1.08] }, true),
    pose(1.64, DOWN, { chest: [-86, -4, 1], head: [-74, 2, 0], hips: [-0.02, 0.178, -0.62] }),
    pose(1.80, DOWN, { head: [-82, 3, 0] }, true),
    pose(2.35, DOWN, { head: [-82, 5, 0] }),
    // The last breath goes, and her head rolls to the side.
    pose(3.00, DOWN, { chest: [-92, -4, 2], head: [-86, 30, -8], open: [0.7, 0.5] }, true),
    pose(3.40, DOWN, { chest: [-92, -4, 2], head: [-86, 31, -8], open: [0.7, 0.5] }),
  ],
  feet: {
    left: { start: FEET.left, steps: [{ from: 0.48, to: 0.74, at: [0.15, -0.06, 0.22], lift: 0.05 }, { from: 1.86, to: 2.34, at: [0.18, 0.17, 0.42], lift: 0.015 }] },
    right: { start: FEET.right, steps: [{ from: 0.10, to: 0.36, at: [-0.14, -0.34, -0.40], lift: 0.05 }, { from: 0.86, to: 1.10, at: [-0.17, -0.02, -0.30], lift: 0.04 }] },
  },
  events: [{ t: 0.05, type: 'hurt' }, { t: 1.24, type: 'kneel' }, { t: 1.52, type: 'fall' }, { t: 3.0, type: 'still' }],
  alive: (t) => 1 - Math.min(1, Math.max(0, (t - 1.2) / 1.0)),
});

export default { idle, walk, attack, death };
