// The pawns already know how to fight: these are pieces of their duel, played alone.
import { poseAt, standAt } from '../../duel/choreography.js';
import { clamp01, mix } from '../../duel/tracks.js';
import { Clip, pose, REST } from '../clip.js';
import { makeWalk } from '../walk.js';

/** Part of the duel, moved so that it starts on the spot. */
function excerpt(role, from, to, events) {
  const start = poseAt(role, from);
  const z = (start.left.z + start.right.z) / 2;
  return {
    end: to - from, events,
    at(t) {
      const p = poseAt(role, from + t);
      for (const c of ['hips', 'sword', 'shield']) p[c][2] -= z;
      p.left.z -= z;
      p.right.z -= z;
      if (p.legs) for (const i of [3, 6]) p.legs[i] -= z;
      if (p.hands) for (const i of [3, 6]) p.hands[i] -= z;
      return p;
    },
  };
}

const LOW = {
  ...REST,
  hips: [0, 0.90, 0], hipsTurn: [6, -30, 0], chest: [14, -24, 0], head: [-12, 0, 0],
  sword: [-0.35, 1.06, -0.02], blade: [0.02, 0.24, 0.97], edge: [0, -0.97, 0.24],
  shield: [0.14, 1.27, 0.43], face: [0.10, 0.24, 0.96], top: [0.06, 0.97, -0.24],
};

/**
 * Against somebody bigger: he ducks behind his shield, jumps, and thrusts upwards at the top of the jump.
 * height: where the point has to land, in his own metres. `hit` tells when it does.
 */
export function leap(height) {
  const k = clamp01((height - 1.25) / 0.6);
  const up = mix(0.12, 0.33, k); // how high he jumps
  const rise = mix(0.10, 0.46, k); // how steep the thrust is
  const grip = height - 0.86 * Math.sin(rise);
  const blade = [0.06, Math.sin(rise), Math.cos(rise)];
  const edge = [0, -Math.cos(rise), Math.sin(rise)];
  const hit = 0.60;
  const clip = new Clip({
    keys: [
      pose(0, LOW),
      pose(0.27, LOW, { hips: [0, 0.71, -0.05], hipsTurn: [14, -40, 0], chest: [28, -44, 0], head: [-14, 0, 0], sword: [-0.37, 0.84, -0.22], blade: [0.04, 0.34, 0.94], edge: [0, -0.94, 0.34], shield: [0.15, 1.10, 0.38] }),
      pose(0.43, LOW, { hips: [0.01, 0.98 + 0.4 * up, 0.20], hipsTurn: [6, -34, 0], chest: [8, -38, 0], head: [-18, 0, 0], sword: [-0.35, grip - 0.16, 0.06], blade: [0.03, Math.sin(rise * 0.9), Math.cos(rise * 0.9)], edge, shield: [0.20, 1.30 + 0.5 * up, 0.55] }),
      pose(hit, LOW, { hips: [0.03, 1.0 + up, 0.46], hipsTurn: [4, -4, 0], chest: [4, 26, 0], head: [-20, 0, 0], sword: [-0.10, grip, 1.02], blade, edge, shield: [0.46, 1.14 + up, 0.26], face: [0.90, 0.10, 0.42] }, true),
      pose(0.72, LOW, { hips: [0.03, 0.98 + 0.7 * up, 0.53], hipsTurn: [6, -4, 0], chest: [8, 26, 0], head: [-18, 0, 0], sword: [-0.10, grip - 0.25 * up, 1.06], blade, edge, shield: [0.46, 1.12 + 0.7 * up, 0.32], face: [0.90, 0.10, 0.42] }),
      // Lands low, draws the blade out and is behind his shield again.
      pose(0.92, LOW, { hips: [0.02, 0.76, 0.58], hipsTurn: [12, -20, 0], chest: [22, -8, 0], head: [-12, 0, 0], sword: [-0.33, 0.96, 0.62], blade: [0.04, 0.30, 0.95], edge: [0, -0.95, 0.30], shield: [0.26, 1.12, 0.94], face: [0.40, 0.10, 0.90] }),
      pose(1.22, LOW, { hips: [0, 0.91, 0.55], hipsTurn: [4, -24, 0], chest: [6, -18, 0], head: [-6, 0, 0], sword: [-0.37, 1.08, 0.58], shield: [0.20, 1.20, 0.96] }),
      // And looks up at what he has done, sword in the air.
      pose(1.52, LOW, { hips: [0, 0.975, 0.54], hipsTurn: [-2, -14, 0], chest: [-8, -8, 0], head: [-14, 0, 0], sword: [-0.36, 1.52, 0.62], blade: [-0.10, 0.98, 0.14], edge: [0, -0.14, 0.98], shield: [0.36, 1.04, 0.78], face: [0.62, 0.05, 0.78] }),
      pose(1.80, LOW, { hips: [0, 0.975, 0.54], hipsTurn: [-2, -14, 0], chest: [-7, -8, 0], head: [-12, 0, 0], sword: [-0.36, 1.50, 0.62], blade: [-0.10, 0.98, 0.14], edge: [0, -0.14, 0.98], shield: [0.36, 1.04, 0.78], face: [0.62, 0.05, 0.78] }),
    ],
    feet: {
      left: { start: [0.13, 0.17, 0.10], steps: [{ from: 0.38, to: 0.86, at: [0.13, 0.76, 0.06], lift: 0.20 + up }] },
      right: { start: [-0.14, -0.20, -0.45], steps: [{ from: 0.42, to: 0.92, at: [-0.14, 0.34, -0.45], lift: 0.08 + up }] },
    },
    lead: { hips: 0.02, hipsTurn: 0.03, chest: 0.02 },
    events: [{ t: 0.46, type: 'swing', rate: 1.1 }],
  });
  return { clip, hit, leave: 1.50 };
}

export default {
  strike: leap,
  idle: (t) => standAt(t),
  walk: makeWalk({
    time: 1.12, stride: 1.26, width: 0.10, turnout: 0.10, height: 0.985, bob: 0.018, sway: 0.024, twist: 8, counter: 7, lean: 3,
    base: { sword: [-0.38, 0.99, 0.12], blade: [-0.12, 0.30, 0.95], edge: [0, -0.95, 0.30], shield: [0.36, 1.08, 0.22], face: [0.62, 0.04, 0.78], top: [0, 1, 0] },
    arms(p, { late }) {
      p.sword[2] += 0.10 * late;
      p.sword[1] += 0.02 * late;
      p.shield[2] -= 0.05 * late;
    },
  }),
  attack: excerpt('victor', 4.86, 7.3, [{ t: 0.42, type: 'swing' }, { t: 0.56, type: 'thrust', along: 1 }]),
  death: excerpt('fallen', 5.36, 7.5, [{ t: 0.06, type: 'hurt' }, { t: 1.0, type: 'kneel' }, { t: 1.66, type: 'fall' }]),
};
