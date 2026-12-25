// The ice queen and her longbow. The shot follows the old Japanese order: footing, the arrow on the
// string, both hands raised over the head, bow and string drawn apart on the way down, stillness,
// the release, and staying in it afterwards. She stands side-on; the grip is below the middle.
import { mix, smooth } from '../../duel/tracks.js';
import { finish, pose, rad, REST } from '../clip.js';
import { FEET, glide, Shot, sinking, standing } from './archer.js';

/** The string at rest and at full draw, metres behind the grip; the arrow on it, above the grip and beside the bow. */
export const BRACE = 0.150;
export const FULL = 0.86;
const [ABOVE, BESIDE] = [0.060, 0.022];

/** At rest: the bow upright in the left hand, the arrow low in the right one. */
const POISE = {
  ...REST,
  hips: [0, 0.985, 0], hipsTurn: [0, -5, 0], chest: [-3, -3, 0], head: [0, 2, 0],
  sword: [-0.425, 0.960, 0.110], blade: [-0.20, -0.88, 0.40], edge: [0.10, 0.42, 0.90],
  shield: [0.500, 1.000, 0.250], face: [0.03, 0.97, 0.22], top: [0.12, -0.22, 0.97],
  twist: [-38],
};

function idle(t) {
  const p = structuredClone(POISE);
  const breath = Math.sin(t * 1.25);
  const slow = Math.sin(t * 0.41);
  // Once in a while the right hand lifts the arrow a little, as if she weighed it.
  const beat = t % 9.0;
  const lift = beat > 4.0 && beat < 7.4 ? Math.sin(((beat - 4.0) / 3.4) * Math.PI) ** 2 : 0;
  p.hips = [0.010 * slow, 0.985 + 0.003 * breath, 0];
  p.hipsTurn = [0, -5 + 1.5 * slow, -0.8 * slow];
  p.chest = [-3 - 1.0 * breath, -3 + 2.0 * slow, 0.8 * slow];
  p.head = [3 * lift + 0.8 * Math.sin(t * 0.5), 2 + 9 * Math.sin(t * 0.33) - 9 * lift, 1.5 * lift + 0.8 * slow];
  p.sword = [-0.425 + 0.03 * lift, 0.960 + 0.005 * breath + 0.10 * lift, 0.110 + 0.10 * lift];
  p.blade = [-0.20 + 0.10 * lift, -0.88 + 0.22 * lift, 0.40 + 0.10 * lift];
  p.shield = [0.500 + 0.004 * slow, 1.000 + 0.004 * breath, 0.250];
  p.left = standing(FEET.left);
  p.right = standing(FEET.right);
  return finish(p);
}

const walk = glide({
  twist: POISE.twist,
  sword: [-0.440, 0.985, 0.02], blade: [-0.22, -0.90, -0.30], edge: [-0.10, 0.32, -0.95],
  shield: [0.505, 1.030, 0.170], face: [0.05, 0.97, 0.20], top: [0.12, -0.20, 0.97],
}, (p, { late, s }) => {
  p.sword[2] += 0.025 * late;
  p.sword[1] += 0.008 * s;
  p.shield[2] -= 0.012 * late;
  p.shield[1] -= 0.006 * s;
});

// ---------- The shot ----------

/** Her movement in seconds: arrow on the string, hands over the head, full draw, release, end of the stillness. */
export const SHOT = { nocked: 0.60, raised: 1.02, drawn: 1.72, loose: 2.30, stays: 3.10, end: 4.05 };

/** Where the string hand is at full draw: at her cheek, behind the ear. */
const ANCHOR = [-0.215, 1.575, 0.165];
const HEART = 1.20; // she leans up and down from here
/** How much higher than straight she aims, as a slope: a long way needs an arc. */
export const arc = (far) => 0.10 * smooth((far - 2.5) / 9);

/** Bow and string hand for an arrow whose end is at `nock`, drawn to d, rising by `lift` (radians). */
function on(nock, d, lift = 0) {
  const e = [Math.cos(lift), Math.sin(lift), 0];
  const up = [-Math.sin(lift), Math.cos(lift), 0];
  const a = Math.atan(BESIDE / d);
  const ahead = [e[0] * Math.cos(a), e[1] * Math.cos(a), -Math.sin(a)];
  return {
    sword: nock, blade: up, edge: e, pull: [d, 1], face: up, top: ahead, arrow: [1, 1], twist: [0],
    shield: nock.map((v, i) => v + ahead[i] * d - up[i] * ABOVE),
  };
}

/**
 * far, high: what she aims at, in her own metres; back: how far she steps back first.
 * She stands at the origin and shoots along +z.
 */
export function shot({ far = 3.4, high = 1.35, back = 0 } = {}) {
  const way = far + back;
  // The line of the arrow runs beside her middle, so she turns a little less than a quarter.
  const face = -90 + Math.asin(Math.min(0.5, ANCHOR[2] / way)) / rad;
  // She leans the whole upper body, never the arms alone.
  let lift = 0;
  let nock = ANCHOR;
  for (let i = 0; i < 12; i++) {
    nock = [ANCHOR[0] * Math.cos(lift) - (ANCHOR[1] - HEART) * Math.sin(lift), HEART + ANCHOR[0] * Math.sin(lift) + (ANCHOR[1] - HEART) * Math.cos(lift), ANCHOR[2]];
    lift = Math.atan((high - nock[1]) / (way - nock[0]) + arc(way));
  }
  const lean = lift / rad;
  const upright = { hips: [0, 0.965, 0], hipsTurn: [0, 0, 0], chest: [-2, 4, 0], head: [0, 72, 0], halo: [1], elbows: [0.15, 0.35] };
  const full = { ...upright, hips: [0.01, 0.955, 0], chest: [-3, 7, lean], head: [-lean * 0.8, 78, 0], ...on(nock, FULL, lift), elbows: [0.10, 0.75] };
  const { nocked, raised, drawn, loose, stays, end } = SHOT;
  const open = { // the string hand has flown back, the bow has turned in the other one
    ...full, pull: [BRACE, 0], arrow: [0, 0], open: [0.12, 0.85],
    sword: [nock[0] - 0.42 * Math.cos(lift), nock[1] - 0.06 - 0.42 * Math.sin(lift), nock[2] - 0.10], blade: [-0.15, 0.95, 0.10], edge: [-0.95, -0.12, -0.10], elbows: [0.10, 0.55],
  };
  const step = (foot, [x, z, yaw], from, to) => ({ start: FEET[foot], steps: [{ from, to, at: [x, z - back, yaw], lift: 0.035, roll: 0.4 }, { from: end - (foot === 'left' ? 0.42 : 0.62), to: end - (foot === 'left' ? 0.10 : 0.30), at: FEET[foot], lift: 0.03, roll: 0.4 }] });
  const clip = new Shot({
    keys: [
      pose(0, POISE),
      // She turns side-on; the bow comes before her, the arrow swings over to it.
      pose(0.34, POISE, { ...upright, chest: [2, 4, 0], head: [8, 40, 0], sword: [-0.16, 1.20, 0.42], blade: [0.72, -0.30, 0.62], edge: [0.55, 0.75, 0.1], shield: [0.40, 1.15, 0.38], face: [0.02, 0.99, 0.10], top: [0.96, 0, -0.18], twist: [-26], arrow: [0.10, 1], pull: [BRACE, 0] }),
      pose(nocked, POISE, { ...upright, chest: [2, 4, 0], ...on([0.16, 1.24, 0.36], 0.17), twist: [-16] }),
      // Both hands up, over the crown.
      pose(raised, POISE, { ...upright, chest: [-6, 2, 0], head: [-6, 76, 0], ...on([0.03, 1.89, 0.28], 0.27, 0.05), twist: [-6], elbows: [0.15, 0.30] }),
      // Down and apart, as if she opened something heavy.
      pose(mix(raised, drawn, 0.52), POISE, { ...upright, chest: [-5, 5, lean * 0.4], head: [-3, 78, 0], ...on([-0.06, 1.77, 0.21], 0.58, lift * 0.5), twist: [0], elbows: [0.12, 0.60] }),
      pose(drawn, POISE, full, true),
      // Nothing moves.
      pose(loose, POISE, { ...full, hips: [0.01, 0.956, 0] }, true),
      pose(loose + 0.12, POISE, { ...open, twist: [-50] }),
      pose(loose + 0.30, POISE, { ...open, hips: [0.012, 0.957, 0], twist: [-165] }, true),
      pose(stays, POISE, { ...open, hips: [0.01, 0.958, 0], twist: [-172] }, true),
      // The bow comes down; out of frost a new arrow grows in her hand.
      pose(mix(stays, end, 0.45), POISE, { ...upright, head: [2, 40, 0], sword: [-0.44, 1.14, 0.16], blade: [-0.30, -0.70, 0.60], edge: [0.10, 0.60, 0.70], shield: [0.52, 1.16, 0.24], face: [0.06, 0.98, 0.16], top: [0.70, -0.12, 0.60], twist: [-80], arrow: [0, 0.35], pull: [BRACE, 0], open: [0, 0.2] }),
      pose(end - 0.05, POISE, {}),
      pose(end, POISE),
    ],
    feet: { left: step('left', [-0.01, 0.235, -1.12], 0.04, 0.34), right: step('right', [0.01, -0.225, -1.95], 0.20, 0.52) },
    turn: [{ t: 0, v: [0] }, { t: 0.46, v: [face], stop: true }, { t: stays + 0.05, v: [face], stop: true }, { t: end - 0.05, v: [0] }, { t: end, v: [0] }],
    path: [{ t: 0, v: [0] }, { t: 0.42, v: [-back], stop: true }, { t: stays, v: [-back], stop: true }, { t: end - 0.08, v: [0], stop: true }],
    alive: (t) => 1 - smooth((t - drawn + 0.2) / 0.2) + smooth((t - loose - 0.2) / 0.4),
    events: [{ t: raised - 0.12, type: 'draw' }, { t: loose, type: 'loose' }],
    end,
  });
  const { at } = Shot.prototype;
  clip.at = (t) => {
    const p = at.call(clip, t);
    const s = t - loose;
    // The string lets go in a moment, runs past its rest and trembles until it is still.
    if (s > 0) p.pull = [BRACE + (FULL - BRACE) * Math.max(0, 1 - s / 0.028) + 0.042 * Math.exp(-8 * s) * Math.sin(s * 95), 0];
    // One shiver runs through everything, and dies away.
    if (s > 0) p.shield = p.shield.map((v, i) => v + [0, 0.006, 0.010][i] * Math.exp(-11 * s) * Math.sin(s * 70));
    if (s > 0.012 && s < 0.6) p.arrow = [0, 0];
    else if (t <= loose) p.arrow = [Math.min(1, p.arrow[0]), 1];
    return p;
  };
  return clip;
}

const attack = shot();

// ---------- The end ----------

// She holds on to the bow like a staff while she sinks, and it goes down with her.
const death = sinking(POISE, [
  {},
  { sword: [-0.50, 1.08, 0.12], blade: [-0.45, -0.60, 0.62], shield: [0.52, 1.06, 0.24], face: [0.10, 0.98, 0.14] },
  { sword: [-0.44, 0.98, 0.20], blade: [-0.30, -0.70, 0.62], shield: [0.46, 0.86, 0.34], face: [-0.10, 0.99, 0.02] },
  { sword: [-0.52, 0.66, 0.24], blade: [-0.62, -0.18, 0.72], shield: [0.40, 0.80, 0.40], face: [-0.10, 0.99, 0.06] },
  { sword: [-0.62, 0.22, 0.34], blade: [-0.60, -0.03, 0.78], edge: [0.66, 0.1, 0.60], shield: [0.28, 0.66, 0.50], face: [0.46, 0.86, 0.16], top: [0.80, -0.44, 0.40], open: [0, 0.1] },
  { sword: [-0.84, 0.110, 0.34], blade: [-0.32, 0, 0.94], edge: [0.80, 0.05, 0.40], shield: [0.02, 0.32, 0.56], face: [0.93, 0.32, 0.14], top: [0.10, -0.20, 0.97], open: [0.1, 0.2] },
  { sword: [-0.90, 0.090, 0.30], blade: [-0.25, 0, 0.97], edge: [0.90, 0.05, 0.30], shield: [-0.06, 0.110, 0.57], face: [0.99, 0.02, 0.12], top: [0.12, 0.05, -0.99], twist: [0], open: [0.3, 0.3] },
]);

export default { idle, walk, attack, shot, death };
