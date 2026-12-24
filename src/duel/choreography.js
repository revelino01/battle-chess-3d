// The duel, written as key poses. Both fighters use the same space: z runs from
// their own side towards the enemy, x is their left, y is up, 0 is the centre of
// the arena. Turning the enemy's space by half a turn gives their own.
import { Track, footAt, pulse } from './tracks.js';

const rad = Math.PI / 180;

/** Moments when something touches. Sound, sparks and exact contact use this list. */
export const CONTACTS = [
  { t: 2.30, by: 'victor', with: 'blade', on: 'shield', along: 0.66, spot: [0.05, 0.13], power: 0.7 },
  { t: 3.12, by: 'fallen', with: 'blade', on: 'shield', along: 0.64, spot: [-0.10, 0.05], power: 0.75 },
  { t: 3.98, by: 'fallen', with: 'blade', on: 'shield', along: 0.62, spot: [-0.02, 0.17], power: 0.9 },
  { t: 4.66, by: 'victor', with: 'shield', on: 'shield', spot: [-0.06, 0.02], power: 1 },
  { t: 5.42, by: 'victor', with: 'point', on: 'chest', power: 1.4, final: true },
];
export const FINAL = CONTACTS[CONTACTS.length - 1].t;
export const SLOW = [{ from: 5.24, to: 5.62, rate: 0.24 }];
export const LANDS = 7.02; // the body meets the stone
export const KNEES = 6.36;
export const END = 8.2;
export const SWINGS = [2.12, 2.94, 3.76, 5.28];

const STAND = {
  base: [0], hips: [0, 1.0, 0], hipsTurn: [0, -10, 0], chest: [2, -4, 0], head: [2, 0, 0],
  sword: [-0.36, 0.98, 0.13], blade: [-0.10, -0.62, 0.78], edge: [0.1, 0.78, 0.62],
  shield: [0.40, 1.02, 0.15], face: [0.72, 0.05, 0.69], top: [0, 1, 0],
};
const GUARD = {
  hips: [-0.01, 0.945, -0.02], hipsTurn: [4, -30, 0], chest: [9, -14, 0], head: [3, 0, 0],
  sword: [-0.31, 1.24, 0.17], blade: [0.16, 0.80, 0.52], edge: [0.10, -0.52, 0.84],
  shield: [0.17, 1.24, 0.43], face: [0.16, 0.06, 0.98], top: [0.10, 1, 0],
};

const pose = (t, from, change = {}, stop = false) => ({ t, stop, ...from, ...change });

// ---------- The one who wins ----------

const VICTOR = (() => {
  const start = pose(0, STAND, { base: [-2.75] });
  const ready = pose(0.62, GUARD, { base: [-2.42], hips: [0, 0.965, 0] });
  const near = pose(1.55, GUARD, { base: [-1.06] });
  const wait = pose(1.80, GUARD, { base: [-1.00], hips: [0.0, 0.925, -0.05] });
  return [
    start, ready,
    pose(1.10, GUARD, { base: [-1.72], hips: [0.01, 0.955, 0], sword: [-0.32, 1.22, 0.16] }),
    near, wait,
    // 1: a falling cut from the right shoulder.
    pose(2.06, GUARD, { base: [-0.93], hips: [-0.03, 0.925, -0.06], hipsTurn: [0, -44, 2], chest: [-3, -44, -4], sword: [-0.36, 1.60, -0.06], blade: [-0.25, 0.72, -0.62], edge: [-0.10, 0.60, 0.76], shield: [0.26, 1.16, 0.36], face: [0.45, 0, 0.9] }),
    pose(2.30, GUARD, { base: [-0.71], hips: [0.03, 0.905, 0.04], hipsTurn: [7, -8, -2], chest: [15, 12, 4], sword: [-0.14, 1.36, 0.50], blade: [0.42, 0.44, 0.79], edge: [0.45, -0.85, 0.24], shield: [0.33, 1.10, 0.22], face: [0.72, 0, 0.7] }, true),
    pose(2.44, GUARD, { base: [-0.75], hips: [0.02, 0.915, 0.01], hipsTurn: [5, -12, -1], chest: [10, 4, 2], sword: [-0.20, 1.34, 0.40], blade: [0.26, 0.66, 0.70], edge: [0.40, -0.72, 0.52], shield: [0.30, 1.14, 0.28], face: [0.55, 0, 0.84] }),
    pose(2.74, GUARD, { base: [-0.92], shield: [0.18, 1.24, 0.43] }),
    // 2: takes the flat cut on the shield.
    pose(3.00, GUARD, { base: [-0.95], hips: [0, 0.925, -0.03], hipsTurn: [4, -34, 0], chest: [8, -22, 0], shield: [0.13, 1.20, 0.47], face: [0.20, 0.02, 0.98] }),
    pose(3.12, GUARD, { base: [-0.96], hips: [0, 0.92, -0.04], hipsTurn: [4, -35, 0], chest: [8, -24, 0], shield: [0.13, 1.20, 0.46], face: [0.24, 0.02, 0.97] }),
    pose(3.24, GUARD, { base: [-1.00], hips: [-0.02, 0.905, -0.08], hipsTurn: [2, -42, -2], chest: [3, -36, -3], shield: [0.13, 1.18, 0.36], face: [0.36, 0.0, 0.93] }),
    pose(3.50, GUARD, { base: [-1.03], hips: [0, 0.915, -0.05] }),
    // 3: catches the overhead chop high, and sinks under its weight.
    pose(3.82, GUARD, { base: [-1.00], hips: [0.01, 0.90, 0.00], hipsTurn: [2, -30, 0], chest: [2, -20, 0], shield: [0.08, 1.48, 0.38], face: [0.05, 0.42, 0.90], top: [0.06, 0.9, -0.42], sword: [-0.36, 1.08, 0.02], blade: [-0.02, 0.35, 0.93], edge: [0, -0.93, 0.35] }),
    pose(3.98, GUARD, { base: [-1.00], hips: [0.01, 0.89, 0.00], hipsTurn: [2, -30, 0], chest: [2, -20, 0], shield: [0.08, 1.49, 0.38], face: [0.05, 0.44, 0.89], top: [0.06, 0.88, -0.44], sword: [-0.36, 1.06, 0.00], blade: [-0.02, 0.32, 0.94], edge: [0, -0.94, 0.32] }),
    pose(4.12, GUARD, { base: [-1.00], hips: [0.0, 0.835, -0.03], hipsTurn: [4, -34, 0], chest: [7, -26, 0], shield: [0.10, 1.37, 0.32], face: [0.12, 0.40, 0.9], top: [0.06, 0.9, -0.40], sword: [-0.36, 1.00, -0.02], blade: [-0.02, 0.28, 0.95], edge: [0, -0.95, 0.28] }),
    // 4: up and through with the shield.
    pose(4.42, GUARD, { base: [-0.94], hips: [0.0, 0.875, 0.02], hipsTurn: [8, -44, 0], chest: [10, -36, 0], shield: [0.15, 1.22, 0.30], face: [0.14, 0.06, 0.98], sword: [-0.38, 1.02, -0.06], blade: [-0.04, 0.24, 0.96], edge: [0, -0.96, 0.24] }),
    pose(4.66, GUARD, { base: [-0.68], hips: [0.02, 0.925, 0.06], hipsTurn: [9, -46, 0], chest: [14, -40, 0], shield: [0.08, 1.27, 0.55], face: [0.10, 0.10, 0.98], sword: [-0.39, 1.04, -0.12], blade: [-0.05, 0.16, 0.98], edge: [0, -0.98, 0.16] }, true),
    pose(4.80, GUARD, { base: [-0.64], hips: [0.02, 0.925, 0.06], hipsTurn: [7, -48, 0], chest: [10, -42, 0], shield: [0.20, 1.24, 0.50], face: [0.40, 0.06, 0.9], sword: [-0.39, 1.10, -0.18], blade: [-0.02, 0.06, 1.0], edge: [0, -1, 0.06] }),
    // 5: draws back, holds a breath, and lunges.
    pose(5.10, GUARD, { base: [-0.72], hips: [-0.03, 0.895, -0.08], hipsTurn: [3, -58, 0], chest: [2, -58, 0], shield: [0.26, 1.20, 0.38], face: [0.42, 0.04, 0.9], sword: [-0.36, 1.28, -0.24], blade: [0.10, 0.02, 1.0], edge: [0.1, -1, 0.02] }),
    pose(5.42, GUARD, { base: [-0.52], hips: [0.04, 0.80, 0.13], hipsTurn: [12, -4, 0], chest: [20, 26, 2], head: [6, 0, 0], shield: [0.44, 1.02, -0.02], face: [0.95, 0, 0.3], sword: [-0.13, 1.36, 0.58], blade: [0.10, -0.03, 1.0], edge: [0.05, -1, -0.02] }, true),
    pose(5.74, GUARD, { base: [-0.51], hips: [0.04, 0.795, 0.13], hipsTurn: [12, -3, 0], chest: [20, 28, 2], head: [6, 0, 0], shield: [0.45, 1.00, -0.04], face: [0.95, 0, 0.3], sword: [-0.13, 1.36, 0.59], blade: [0.10, -0.03, 1.0], edge: [0.05, -1, -0.02] }),
    pose(6.05, GUARD, { base: [-0.66], hips: [0.0, 0.88, 0.02], hipsTurn: [6, -26, 0], chest: [10, -14, 0], head: [8, 0, 0], shield: [0.34, 1.10, 0.20], face: [0.75, 0, 0.66], sword: [-0.30, 1.22, 0.18], blade: [0.12, 0.10, 0.99], edge: [0.05, -0.99, 0.10] }),
    pose(6.70, GUARD, { base: [-0.80], hips: [0.0, 0.94, 0.0], hipsTurn: [2, -20, 0], chest: [5, -12, 0], head: [16, 0, 0], shield: [0.37, 1.06, 0.18], face: [0.72, 0.02, 0.69], sword: [-0.40, 1.04, 0.14], blade: [-0.12, -0.30, 0.94], edge: [0.05, -0.94, -0.30] }),
    pose(7.60, STAND, { base: [-0.86], hips: [0, 0.985, 0], chest: [0, -6, 0], head: [12, 0, 0] }),
    pose(8.60, STAND, { base: [-0.86], hips: [0, 0.99, 0], chest: [-2, -6, 0], head: [2, 0, 0] }),
  ];
})();
const VICTOR_FEET = {
  left: { start: [0.13, -2.70, 0.25], steps: [
    { from: 0.22, to: 0.62, at: [0.12, -2.16, 0.05], walk: 0.7 },
    { from: 1.02, to: 1.38, at: [0.11, -0.86, 0.02], lift: 0.07, walk: 1 },
    { from: 2.08, to: 2.28, at: [0.12, -0.60, 0.05], lift: 0.06 },
    { from: 3.16, to: 3.38, at: [0.13, -0.78, 0.05], lift: 0.05 },
    { from: 4.44, to: 4.64, at: [0.12, -0.42, 0.05], lift: 0.08 },
    { from: 5.20, to: 5.40, at: [0.13, -0.04, 0.04], lift: 0.07 },
    { from: 5.90, to: 6.24, at: [0.14, -0.62, 0.10], lift: 0.06 },
  ] },
  right: { start: [-0.13, -2.82, -0.35], steps: [
    { from: 0.60, to: 1.02, at: [-0.15, -1.58, -0.60], lift: 0.07, walk: 1 },
    { from: 1.38, to: 1.68, at: [-0.16, -1.24, -0.75], lift: 0.06, walk: 0.6 },
    { from: 3.26, to: 3.50, at: [-0.17, -1.30, -0.75], lift: 0.05 },
    { from: 4.62, to: 4.86, at: [-0.17, -0.98, -0.80], lift: 0.06 },
    { from: 6.24, to: 6.62, at: [-0.16, -1.04, -0.55], lift: 0.06 },
  ] },
};

// ---------- The one who falls ----------

const FALLEN = (() => [
  pose(0, STAND, { base: [-2.75] }),
  pose(0.70, GUARD, { base: [-2.50], hips: [0, 0.965, 0] }),
  pose(1.18, GUARD, { base: [-1.80], hips: [0.01, 0.955, 0], shield: [0.18, 1.22, 0.42] }),
  pose(1.68, GUARD, { base: [-1.08] }),
  pose(1.98, GUARD, { base: [-0.98], hips: [0, 0.925, -0.03] }),
  // 1: blocks.
  pose(2.20, GUARD, { base: [-0.96], hips: [0, 0.915, -0.02], chest: [7, -20, 0], shield: [0.12, 1.33, 0.45], face: [0.05, 0.16, 0.98], top: [0.08, 1, -0.16] }),
  pose(2.30, GUARD, { base: [-0.96], hips: [0, 0.915, -0.02], chest: [7, -20, 0], shield: [0.12, 1.33, 0.45], face: [0.05, 0.16, 0.98], top: [0.08, 1, -0.16] }),
  pose(2.42, GUARD, { base: [-1.00], hips: [-0.01, 0.895, -0.07], hipsTurn: [2, -34, -2], chest: [3, -28, -2], shield: [0.13, 1.27, 0.35], face: [0.14, 0.10, 0.98] }),
  // 2: winds up and cuts flat, from the right to the left.
  pose(2.86, GUARD, { base: [-0.94], hips: [-0.03, 0.915, -0.05], hipsTurn: [0, -52, 0], chest: [2, -56, 0], sword: [-0.50, 1.30, -0.02], blade: [-0.62, 0.30, -0.72], edge: [-0.76, 0.0, 0.65], shield: [0.24, 1.18, 0.36], face: [0.40, 0, 0.92] }),
  pose(3.12, GUARD, { base: [-0.76], hips: [0.03, 0.90, 0.04], hipsTurn: [5, -4, 0], chest: [11, 16, 0], sword: [-0.12, 1.24, 0.52], blade: [0.40, 0.10, 0.91], edge: [0.91, -0.05, -0.40], shield: [0.38, 1.10, 0.14], face: [0.85, 0, 0.52] }, true),
  pose(3.28, GUARD, { base: [-0.80], hips: [0.02, 0.91, 0.01], hipsTurn: [4, -14, 0], chest: [8, -2, 0], sword: [-0.24, 1.28, 0.40], blade: [0.12, 0.42, 0.90], edge: [0.80, -0.50, 0.12], shield: [0.32, 1.14, 0.24], face: [0.65, 0, 0.76] }),
  // 3: a heavy chop from high above.
  pose(3.70, GUARD, { base: [-0.90], hips: [-0.02, 0.955, -0.06], hipsTurn: [-4, -40, 0], chest: [-12, -36, 0], head: [6, 0, 0], sword: [-0.24, 1.80, -0.04], blade: [0.10, 0.50, -0.86], edge: [0.05, 0.86, 0.50], shield: [0.32, 1.22, 0.30], face: [0.60, 0, 0.8] }),
  pose(3.98, GUARD, { base: [-0.74], hips: [0.02, 0.885, 0.08], hipsTurn: [12, -10, 0], chest: [24, 2, 0], head: [-2, 0, 0], sword: [-0.12, 1.52, 0.54], blade: [0.12, 0.10, 0.98], edge: [0.02, -0.99, 0.10], shield: [0.38, 1.12, 0.10], face: [0.85, 0, 0.5] }, true),
  pose(4.14, GUARD, { base: [-0.75], hips: [0.02, 0.89, 0.07], hipsTurn: [11, -12, 0], chest: [20, -2, 0], head: [0, 0, 0], sword: [-0.18, 1.46, 0.48], blade: [0.02, 0.26, 0.96], edge: [0.0, -0.96, 0.26], shield: [0.34, 1.14, 0.18], face: [0.72, 0, 0.7] }),
  // 4: sees the shield coming too late.
  pose(4.50, GUARD, { base: [-0.86], hips: [0, 0.925, -0.02], hipsTurn: [2, -24, 0], chest: [4, -16, 0], shield: [0.13, 1.25, 0.41], face: [0.06, 0.04, 0.99], sword: [-0.34, 1.26, 0.18], blade: [-0.10, 0.80, 0.58], edge: [0.1, -0.58, 0.8] }),
  pose(4.66, GUARD, { base: [-0.90], hips: [0, 0.925, -0.03], hipsTurn: [0, -24, 0], chest: [1, -18, 0], shield: [0.13, 1.25, 0.37], face: [0.04, 0.04, 0.99], sword: [-0.36, 1.26, 0.14], blade: [-0.14, 0.82, 0.54], edge: [0.1, -0.54, 0.82] }),
  pose(4.88, GUARD, { base: [-1.10], hips: [-0.02, 0.945, -0.05], hipsTurn: [-8, 2, -3], chest: [-16, 22, -6], head: [-8, 6, 0], shield: [0.62, 1.30, 0.10], face: [0.94, 0.15, 0.30], top: [-0.1, 0.95, -0.3], sword: [-0.62, 1.30, 0.02], blade: [-0.62, 0.70, 0.34], edge: [-0.2, -0.55, 0.8] }),
  pose(5.16, GUARD, { base: [-1.20], hips: [0.0, 0.925, -0.02], hipsTurn: [-3, 4, 0], chest: [-6, 14, -2], head: [2, 0, 0], shield: [0.58, 1.12, 0.14], face: [0.92, 0.05, 0.38], sword: [-0.52, 1.08, 0.12], blade: [-0.40, 0.46, 0.79], edge: [-0.1, -0.86, 0.45] }),
  pose(5.42, GUARD, { base: [-1.20], hips: [0.0, 0.92, 0.0], hipsTurn: [0, 2, 0], chest: [0, 8, 0], head: [4, 0, 0], shield: [0.50, 1.10, 0.22], face: [0.80, 0.05, 0.60], sword: [-0.46, 1.10, 0.18], blade: [-0.32, 0.50, 0.80], edge: [-0.1, -0.84, 0.50] }, true),
  // The blow folds the body round the point; then the strength goes.
  pose(5.60, GUARD, { base: [-1.27], hips: [0.0, 0.91, -0.08], hipsTurn: [10, 2, 0], chest: [28, 2, 3], head: [26, 0, 4], shield: [0.52, 0.98, 0.26], face: [0.86, -0.1, 0.5], sword: [-0.50, 0.98, 0.24], blade: [-0.40, 0.10, 0.91], edge: [-0.1, -0.98, 0.08] }),
  pose(5.92, GUARD, { base: [-1.32], hips: [0.0, 0.84, -0.06], hipsTurn: [6, 0, 0], chest: [20, -2, 5], head: [30, -6, 8], shield: [0.50, 0.82, 0.18], face: [0.92, -0.1, 0.36], sword: [-0.46, 0.80, 0.18], blade: [-0.34, -0.42, 0.84], edge: [-0.1, -0.84, -0.46] }),
  pose(6.36, GUARD, { base: [-1.34], hips: [0.0, 0.545, -0.04], hipsTurn: [2, -4, 2], chest: [16, -8, 8], head: [34, -8, 12], shield: [0.46, 0.50, 0.12], face: [0.97, 0.02, 0.24], sword: [-0.44, 0.52, 0.14], blade: [-0.45, -0.34, 0.82], edge: [-0.2, -0.90, -0.40] }, true),
  pose(6.60, GUARD, { base: [-1.34], hips: [0.02, 0.52, -0.03], hipsTurn: [4, 6, 8], chest: [20, 4, 20], head: [36, 0, 22], shield: [0.52, 0.42, 0.22], face: [0.97, 0.16, 0.20], sword: [-0.40, 0.44, 0.24], blade: [-0.60, -0.28, 0.75], edge: [-0.2, -0.90, -0.40] }),
  // Topples forward onto the sword arm. Shield and sword have left the hands by now.
  pose(6.84, GUARD, { base: [-1.34], hips: [-0.04, 0.36, 0.0], hipsTurn: [8, 30, 40], chest: [16, 28, 54], head: [24, 22, 46], shield: [0.56, 0.20, 0.40], face: [0.35, 0.93, 0.05], top: [0.9, -0.35, 0.2], sword: [-0.72, 0.12, 0.62], blade: [-0.80, 0.08, 0.58], edge: [-0.5, 0.6, -0.4] }),
  pose(7.02, GUARD, { base: [-1.34], hips: [-0.10, 0.185, 0.03], hipsTurn: [6, 46, 70], chest: [10, 42, 80], head: [12, 30, 72], shield: [0.60, 0.045, 0.52], face: [0.02, 1, 0.03], top: [0.98, 0, 0.2], sword: [-0.80, 0.030, 0.74], blade: [-0.88, 0.0, 0.47], edge: [0.47, 0, 0.88] }, true),
  pose(7.16, GUARD, { base: [-1.34], hips: [-0.10, 0.195, 0.03], hipsTurn: [6, 46, 67], chest: [10, 42, 77], head: [14, 30, 68], shield: [0.61, 0.060, 0.53], face: [-0.10, 0.99, 0.06], top: [0.99, 0.1, 0.12], sword: [-0.81, 0.045, 0.75], blade: [-0.90, 0.02, 0.43], edge: [0.43, 0, 0.90] }),
  pose(7.40, GUARD, { base: [-1.34], hips: [-0.10, 0.18, 0.03], hipsTurn: [6, 46, 72], chest: [12, 42, 83], head: [18, 30, 78], shield: [0.615, 0.040, 0.535], face: [0, 1, 0], top: [0.995, 0, 0.1], sword: [-0.815, 0.030, 0.755], blade: [-0.905, 0.0, 0.42], edge: [0.42, 0, 0.905] }),
])();
const FALLEN_FEET = {
  left: { start: [0.13, -2.70, 0.25], steps: [
    { from: 0.30, to: 0.72, at: [0.12, -2.22, 0.05], walk: 0.7 },
    { from: 1.12, to: 1.48, at: [0.11, -0.90, 0.02], lift: 0.07, walk: 1 },
    { from: 2.32, to: 2.50, at: [0.12, -0.84, 0.05], lift: 0.03 },
    { from: 2.90, to: 3.10, at: [0.12, -0.60, 0.05], lift: 0.06 },
    { from: 3.74, to: 3.96, at: [0.12, -0.44, 0.05], lift: 0.08 },
    { from: 4.22, to: 4.44, at: [0.12, -0.64, 0.05], lift: 0.05 },
    { from: 4.82, to: 5.02, at: [0.17, -1.12, 0.25], lift: 0.08 },
    { from: 5.98, to: 6.34, at: [0.14, -1.56, 0.10], lift: 0.03, roll: 0 },
  ] },
  right: { start: [-0.13, -2.82, -0.35], steps: [
    { from: 0.70, to: 1.12, at: [-0.15, -1.66, -0.60], lift: 0.07, walk: 1 },
    { from: 1.48, to: 1.78, at: [-0.16, -1.24, -0.75], lift: 0.06, walk: 0.6 },
    { from: 3.96, to: 4.16, at: [-0.16, -1.10, -0.75], lift: 0.04 },
    { from: 4.66, to: 4.84, at: [-0.19, -1.46, -0.60], lift: 0.08 },
    { from: 5.56, to: 5.78, at: [-0.16, -1.58, -0.40], lift: 0.05 },
  ] },
};
// Kneeling and lying down: the legs leave the ground plan and follow the hips.
const FALLEN_LEGS = [
  { t: 0, v: [0, 0, 0, 0, 0, 0, 0] },
  { t: 5.95, v: [0, 0, 0, 0, 0, 0, 0] },
  // weight, then left ankle and right ankle in the fighter's space
  { t: 6.36, v: [1, 0.13, 0.10, -1.74, -0.15, 0.10, -1.78], stop: true },
  { t: 6.62, v: [1, 0.13, 0.10, -1.74, -0.15, 0.10, -1.78] },
  { t: 7.02, v: [1, 0.42, 0.10, -1.78, 0.02, 0.09, -1.98], stop: true },
  { t: 7.45, v: [1, 0.42, 0.10, -1.78, 0.02, 0.09, -1.98] },
];

// Empty hands: weight, then the left and the right wrist.
const FALLEN_HANDS = [
  { t: 0, v: [0, 0, 0, 0, 0, 0, 0] },
  { t: 6.34, v: [0, 0.44, 0.52, -1.20, -0.42, 0.54, -1.18] },
  { t: 6.52, v: [1, 0.42, 0.44, -1.12, -0.42, 0.40, -1.02] },
  { t: 6.84, v: [1, 0.06, 0.38, -0.72, -0.60, 0.16, -0.70] },
  { t: 7.02, v: [1, 0.00, 0.09, -0.66, -0.78, 0.07, -0.66], stop: true },
  { t: 7.40, v: [1, 0.01, 0.08, -0.64, -0.79, 0.06, -0.65] },
];

const CHANNELS = ['base', 'hips', 'hipsTurn', 'chest', 'head', 'sword', 'blade', 'edge', 'shield', 'face', 'top'];
// The hips lead, the chest follows, and the weapon arrives exactly on time.
const LEAD = { base: 0.02, hips: 0.035, hipsTurn: 0.045, chest: 0.02, head: 0.0 };

function tracksOf(keys) {
  return Object.fromEntries(CHANNELS.map((c) => [c, new Track(keys.map((k) => ({ t: k.t, v: k[c], stop: k.stop })))]));
}

const PARTS = {
  victor: { tracks: tracksOf(VICTOR), feet: VICTOR_FEET },
  fallen: { tracks: tracksOf(FALLEN), feet: FALLEN_FEET, legs: new Track(FALLEN_LEGS), hands: new Track(FALLEN_HANDS) },
};

/** The pose of one fighter at a moment: plain numbers in the fighter's own space. */
export function poseAt(role, t) {
  const { tracks, feet, legs, hands } = PARTS[role];
  const out = { role };
  for (const c of CHANNELS) out[c] = tracks[c].at(t + (LEAD[c] ?? 0));
  const z = out.base[0];
  // Breath, and the small sway of someone keeping balance.
  const alive = role === 'fallen' ? 1 - pulse(t, 5.42, 0.1, 99, 1) : 1;
  const breath = Math.sin(t * 2.3) * alive;
  out.hips = [out.hips[0] + 0.006 * Math.sin(t * 1.3) * alive, out.hips[1] + 0.003 * breath, out.hips[2] + z];
  out.chest = [out.chest[0] - 0.7 * breath, out.chest[1], out.chest[2]];
  for (const c of ['sword', 'shield']) {
    out[c] = [out[c][0], out[c][1] + 0.005 * Math.sin(t * 2.3 + (c === 'sword' ? 0.6 : 0.2)) * alive, out[c][2] + z];
  }
  for (const c of ['hipsTurn', 'chest', 'head']) out[c] = out[c].map((d) => d * rad);
  out.left = footAt(feet.left.start, feet.left.steps, t);
  out.right = footAt(feet.right.start, feet.right.steps, t);
  // The body dips a little on each step and rises over the standing leg.
  for (const foot of [out.left, out.right]) if (foot.moving) out.hips[1] -= 0.10 * foot.lift;
  out.legs = legs ? legs.at(t) : null;
  out.hands = hands ? hands.at(t) : null;
  return out;
}

/** Relaxed, for looking at the costume. */
export function standAt(t, z = 0) {
  const out = { role: 'stand' };
  for (const c of CHANNELS) out[c] = [...STAND[c]];
  const breath = Math.sin(t * 1.5);
  out.hips = [0.012 * Math.sin(t * 0.5), 1.0 + 0.003 * breath, 0];
  out.chest = [(1 - 0.9 * breath) * rad, -4 * rad, 0];
  out.hipsTurn = [0, -10 * rad, 0.8 * Math.sin(t * 0.5) * rad];
  out.head = [2 * rad, 5 * Math.sin(t * 0.37) * rad, 0];
  for (const c of ['sword', 'shield']) out[c][1] += 0.005 * breath;
  out.left = { x: 0.13, z: 0.06, yaw: 0.25, lift: 0, pitch: 0 };
  out.right = { x: -0.13, z: -0.06, yaw: -0.35, lift: 0, pitch: 0 };
  for (const c of ['hips', 'sword', 'shield']) out[c][2] += z;
  out.left.z += z;
  out.right.z += z;
  out.legs = null;
  out.hands = null;
  return out;
}

/** Every foot that lands, for the sound of steps. */
export const FOOTFALLS = [VICTOR_FEET, FALLEN_FEET].flatMap((feet) => [...feet.left.steps, ...feet.right.steps].map((s) => s.to)).sort((a, b) => a - b);
