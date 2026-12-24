// The pawns already know how to fight: these are pieces of their duel, played alone.
import { poseAt, standAt } from '../../duel/choreography.js';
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

export default {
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
