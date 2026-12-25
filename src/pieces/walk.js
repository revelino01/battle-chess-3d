import { clamp01, mix, smooth } from '../duel/tracks.js';
import { finish, REST } from './clip.js';

const HEEL = 0.17; // from the ball of the foot back to the heel
const STANCE = 0.62; // share of a cycle that a foot spends on the ground; less in a run
const STRIKE = 0.30; // how far the toes are up when the heel lands
const PUSH = 0.62; // and the heel when the toes push off

/**
 * One foot of an endless walk. The heel lands first and the foot rolls down over it;
 * the foot lies still; then the heel rises over the ball until the leg swings on.
 * `z` is measured along the path that is being walked.
 */
export function stepAt(cycle, { stride, width, turnout, lift = 0.05, down: DOWN = STANCE, step: ROLL = 1 }, sign) {
  const [strike, push] = [STRIKE * ROLL, PUSH * ROLL];
  const n = Math.floor(cycle);
  const k = cycle - n;
  const at = (i) => (i + DOWN / 2) * stride;
  const foot = { x: sign * width, yaw: sign * turnout, z: at(n), lift: 0, pitch: 0, moving: false };
  const land = DOWN * 0.177;
  if (k < land) {
    foot.pitch = -strike * (1 - smooth(k / land));
    foot.rolling = 'heel';
  } else if (k < DOWN) {
    foot.pitch = push * smooth((k - DOWN * 0.645) / (DOWN * 0.355)) ** 1.4;
    if (foot.pitch > 0) foot.rolling = 'toe';
  } else {
    const s = (k - DOWN) / (1 - DOWN);
    foot.z = mix(at(n), at(n + 1), smooth(s) * 0.75 + s * 0.25);
    foot.pitch = mix(push, -strike, smooth(s * 1.15));
    foot.lift = lift * Math.sin(Math.PI * s) ** 1.1;
    foot.moving = true;
  }
  // With the toes up, the ball rides above the heel.
  if (foot.pitch < 0) foot.lift += HEEL * Math.sin(-foot.pitch);
  return foot;
}

/**
 * A walk. style: { time (two steps), stride (length of two steps), width, turnout, height,
 * bob, sway, twist, counter, roll, lean, down, step (how much a foot rolls, 0..1), base (a pose),
 * arms(phase, pose) }.
 */
export function makeWalk(style) {
  const { time, stride, height = 0.985, bob = 0.018, sway = 0.028, twist = 7, counter = 6, roll = 2.5, lean = 3, down: DOWN = STANCE } = style;
  const speed = stride / time;
  return {
    speed, time, stride, style,
    at(t) {
      const cycle = t / time;
      const p = Object.fromEntries(Object.entries({ ...REST, ...style.base }).filter(([k]) => k in REST).map(([k, v]) => [k, [...v]]));
      const s = Math.sin(2 * Math.PI * (cycle - DOWN / 2 + 0.25)); // 1 over the left foot, -1 over the right
      const f = Math.cos(2 * Math.PI * cycle); // 1 when the left heel lands
      const two = Math.cos(4 * Math.PI * (cycle - DOWN / 2));
      p.travel = speed * t;
      p.hips = [sway * s, height + bob * two, 0.012 * Math.sin(4 * Math.PI * cycle)];
      p.hipsTurn = [lean * 0.5, -twist * f, -roll * s];
      p.chest = [p.chest[0] + lean + 0.8 * two, p.chest[1] + counter * f, p.chest[2] + roll * 0.5 * s];
      p.head = [p.head[0] - 0.4 * two, p.head[1] + counter * 0.2 * f, p.head[2]];
      p.left = stepAt(cycle, style, 1);
      p.right = stepAt(cycle - 0.5, { ...style }, -1);
      p.right.z += stride * 0.5;
      p.left.z -= p.travel;
      p.right.z -= p.travel;
      style.arms?.(p, { s, f, two, cycle, late: Math.cos(2 * Math.PI * (cycle - 0.06)) });
      return finish(p);
    },
  };
}

/** Bend a straight walk round a circle that turns to the left. Feet that stand still keep standing still. */
export function bend(p, radius) {
  for (const side of ['left', 'right']) {
    const foot = p[side];
    const a = foot.z / radius;
    const r = radius - foot.x;
    p[side] = { ...foot, x: radius - r * Math.cos(a), z: r * Math.sin(a), yaw: foot.yaw + a };
  }
  return p;
}

export { clamp01 };
