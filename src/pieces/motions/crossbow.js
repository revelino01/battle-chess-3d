// The volcano queen and her crossbow that loads itself. She does not take aim and stand: she turns
// half round in one sweep, the weapon always on the enemy, and shoots all the way through it.
import { mix } from '../../duel/tracks.js';
import { Clip, finish, pose, rad, REST } from '../clip.js';
import { glide, kick, sinking, standing } from './archer.js';

/** The mouth of the crossbow from the grip: ahead and above, in metres. */
export const MOUTH = [0.40, 0.112];

/** At rest the crossbow stands upright beside her shoulder, the other hand is open. */
const POISE = {
  ...REST,
  hips: [0, 0.985, 0], hipsTurn: [0, 5, 0], chest: [-3, 3, 0], head: [0, -4, 0],
  sword: [-0.440, 1.170, 0.250], blade: [-0.80, -0.12, -0.58], edge: [-0.14, 0.98, 0.02],
  shield: [0.400, 0.960, 0.200], face: [0.35, -0.70, 0.50], top: [0.10, 0.50, 0.80], open: [0.55, 0], fore: [0],
};

/** She stands the other way round than her sister. */
const STAND = { left: [0.085, -0.045, 0.34], right: [-0.085, 0.055, -0.22] };

function idle(t) {
  const p = structuredClone(POISE);
  const breath = Math.sin(t * 1.45);
  const slow = Math.sin(t * 0.47);
  // Now and then the free hand plays with the heat that rises from the weapon.
  const beat = t % 8.0;
  const lift = beat > 3.4 && beat < 6.6 ? Math.sin(((beat - 3.4) / 3.2) * Math.PI) ** 2 : 0;
  p.hips = [0.014 * slow, 0.985 + 0.003 * breath, 0];
  p.hipsTurn = [0, 5 + 2 * slow, 1.2 * slow];
  p.chest = [-3 - 1.2 * breath, 3 - 2.4 * slow, -1.0 * slow];
  p.head = [0.8 * Math.sin(t * 0.6), -4 - 8 * Math.sin(t * 0.37) - 8 * lift, 1.5 * lift - 0.8 * slow];
  p.sword = [-0.440, 1.170 + 0.006 * breath, 0.250 + 0.006 * slow];
  p.shield = [0.400 - 0.10 * lift, 0.960 + 0.005 * breath + 0.16 * lift, 0.200 + 0.12 * lift];
  p.open = [0.55 + 0.35 * lift, 0];
  p.left = standing(STAND.left);
  p.right = standing(STAND.right);
  return finish(p);
}

const walk = glide({
  sword: [-0.440, 1.150, 0.210], blade: [-0.80, -0.22, -0.55], edge: [-0.16, 0.97, -0.16],
  shield: [0.445, 0.985, -0.04], face: [0.45, -0.72, -0.40], top: [0.10, 0.60, -0.70], open: [0.45, 0],
}, (p, { late, s }) => {
  p.sword[1] += 0.008 * s;
  p.shield[2] -= 0.030 * late;
  p.shield[1] -= 0.008 * s;
});

// ---------- The barrage ----------

/** When each bolt leaves. The last one waits a breath longer. */
export const BOLTS = [0.56, 0.72, 0.88, 1.04, 1.20, 1.46];
export const VOLLEY = { first: BOLTS[0], last: BOLTS[BOLTS.length - 1], stays: 1.86, end: 2.75 };

/** far, high: what she shoots at, in her own metres; back: how far she steps back first. */
export function volley({ far = 3.4, high = 1.35, back = 0 } = {}) {
  /** The crossbow at a place, pointing at the target whatever her body does. roll: tipped over, in degrees. */
  const at = (x, y, z, roll = 0) => {
    let edge = [0, 0, 1];
    let blade = [0, 1, 0];
    const r = roll * rad;
    for (let i = 0; i < 4; i++) {
      const mouth = [0, 1, 2].map((k) => [x, y, z - back][k] + blade[k] * MOUTH[1]);
      const d = [-mouth[0], high - mouth[1], far - mouth[2]];
      const long = Math.hypot(...d);
      edge = d.map((v) => v / long);
      const up = [Math.sin(r), Math.cos(r), 0];
      const along = up[0] * edge[0] + up[1] * edge[1] + up[2] * edge[2];
      blade = up.map((v, k) => v - along * edge[k]);
    }
    return { sword: [x, y, z - back], blade, edge };
  };
  const drop = Math.atan((1.45 - high) / (far + back)) / rad; // she looks down at what is small and near
  const low = Math.min(12, Math.max(0, drop)) / 12;
  const y = 1.36 - 0.05 * low;
  const body = (yaw, tilt, k, more = {}) => ({ // facing `yaw`; k: how far round the sweep is
    hips: [0.02 * Math.sin(k * Math.PI), 0.945 - 0.035 * Math.sin(k * Math.PI), -back + mix(-0.03, 0.03, k)], hipsTurn: [2, yaw * 0.92, 0], chest: [4 + 4 * low, yaw, tilt], head: [drop * 0.8, yaw * 0.12, 0], elbows: [0.25, 0.35], ...more,
  });
  const held = { fore: [1], open: [0, 0] };
  const free = (x, hy, z, more = {}) => ({ fore: [0], shield: [x, hy, z - back], ...more });
  const [b1, b2, b3, b4, b5, b6] = BOLTS;
  const { stays, end } = VOLLEY;
  const last = { ...body(82, -4, 1), ...at(-0.02, y + 0.07, 0.60, 0), elbows: [0.55, 0.45] };
  const clip = new Clip({
    keys: [
      pose(0, POISE),
      // Down and round, the weapon gathered to her far shoulder: a spring before it goes.
      pose(0.26, POISE, { ...body(-58, 5, 0), hips: [-0.01, 0.915, -back - 0.02], ...at(0.02, 1.27, 0.24, 24), ...held, fore: [0.75], shield: [0.16, 1.26, 0.42 - back], face: [0, 0.9, 0.3], top: [0, -0.3, 0.95] }),
      pose(b1 - 0.10, POISE, { ...body(-80, 4, 0), ...at(-0.03, y, 0.27, 12), ...held }),
      pose(b1, POISE, { ...body(-74, 3, 0.06), ...at(-0.03, y, 0.29, 10), ...held }),
      pose(b2, POISE, { ...body(-48, 1, 0.24), ...at(-0.09, y, 0.36, 5), ...held }),
      pose(b3, POISE, { ...body(-14, -1, 0.44), ...at(-0.12, y + 0.02, 0.45, 0), ...held, fore: [0.9], shield: [0.02, 1.40, 0.62 - back], face: [0.1, 0.95, 0.1], top: [0.1, -0.1, 0.95] }),
      // The left hand lets go and swings open; the right one carries on alone.
      pose(b4, POISE, { ...body(20, -2, 0.64), ...at(-0.13, y + 0.04, 0.54, -5), ...free(0.42, 1.34, 0.42, { face: [0.5, 0.3, 0.7], top: [0.7, 0.2, 0.5], open: [0.5, 0] }) }),
      pose(b5, POISE, { ...body(54, -3, 0.84), ...at(-0.08, y + 0.06, 0.59, -4), ...free(0.62, 1.42, -0.12, { face: [0.4, 0.8, -0.3], top: [0.9, 0.1, -0.3], open: [0.75, 0] }) }),
      pose(b6 - 0.07, POISE, { ...last, ...free(0.26, 1.54, -0.66, { face: [0.2, 0.85, -0.3], top: [0.35, 0.25, -0.9], open: [0.85, 0] }) }, true),
      pose(b6, POISE, { ...last, ...free(0.24, 1.55, -0.67, { face: [0.2, 0.85, -0.3], top: [0.32, 0.25, -0.9], open: [0.85, 0] }) }, true),
      // The gown comes to rest round her; the weapon smokes.
      pose(b6 + 0.14, POISE, { ...last, ...at(-0.02, y + 0.10, 0.54, 0), ...free(0.20, 1.57, -0.68, { face: [0.2, 0.85, -0.3], top: [0.28, 0.25, -0.9], open: [0.9, 0] }) }, true),
      pose(stays, POISE, { ...last, ...at(-0.02, y + 0.07, 0.56, 0), ...free(0.18, 1.55, -0.68, { face: [0.2, 0.85, -0.3], top: [0.28, 0.25, -0.9], open: [0.9, 0] }) }, true),
      pose(mix(stays, end, 0.5), POISE, { ...body(34, 0, 1), hips: [0, 0.970, -back * 0.5], elbows: [0.2, 0.2], sword: [-0.34, 1.28, 0.40], blade: [-0.55, 0.40, -0.40], edge: [-0.10, 0.80, 0.60], ...free(0.52, 1.16, -0.02, { face: [0.4, 0.2, 0.3], top: [0.6, 0.3, 0.5], open: [0.7, 0] }) }),
      pose(end, POISE),
    ],
    feet: {
      left: { start: STAND.left, steps: [{ from: 0.04, to: 0.28, at: [0.02, 0.17 - back, -0.95], lift: 0.03, roll: 0.4 }, { from: 1.10, to: 1.38, at: [0.06, -0.21 - back, 1.75], lift: 0.04, roll: 0.5 }, { from: end - 0.60, to: end - 0.32, at: STAND.left, lift: 0.03, roll: 0.4 }] },
      right: { start: STAND.right, steps: [{ from: 0.18, to: 0.42, at: [-0.02, -0.20 - back, -1.75], lift: 0.03, roll: 0.4 }, { from: 0.74, to: 1.08, at: [-0.05, 0.25 - back, 0.75], lift: 0.05, roll: 0.5 }, { from: end - 0.34, to: end - 0.06, at: STAND.right, lift: 0.03, roll: 0.4 }] },
    },
    lead: { hipsTurn: 0.03, head: 0.02 },
    events: [{ t: 0.10, type: 'swing', rate: 0.85 }, ...BOLTS.map((t, i) => ({ t, type: 'bolt', n: i }))],
    end,
  });
  const { at: plain } = Clip.prototype;
  clip.at = (t) => {
    const p = plain.call(clip, t);
    BOLTS.forEach((b, i) => {
      const k = kick(t, b, i === BOLTS.length - 1 ? 0.24 : 0.105);
      if (!k) return;
      const strong = i === BOLTS.length - 1 ? 1.7 : 1;
      p.slide = [Math.min(1, p.slide[0] + k)];
      p.sword = p.sword.map((v, c) => v - p.edge[c] * 0.026 * k * strong + (c === 1 ? 0.010 * k * strong : 0));
      p.edge = [p.edge[0], p.edge[1] + 0.035 * k * strong, p.edge[2]];
    });
    return p;
  };
  return clip;
}

const attack = volley();

// ---------- The end ----------

const death = sinking(POISE, [
  {},
  { sword: [-0.54, 1.14, 0.16], blade: [-0.70, 0.50, -0.40], edge: [-0.55, 0.40, 0.70], shield: [0.52, 1.14, 0.14], face: [0.80, -0.10, 0.55], open: [0.8, 0] },
  { sword: [-0.48, 1.00, 0.22], blade: [-0.40, 0.80, 0.10], edge: [-0.50, -0.20, 0.80], shield: [0.18, 1.16, 0.24], face: [-0.30, 0.10, 0.90], top: [0.6, 0.6, 0.2], open: [0.5, 0] },
  { sword: [-0.54, 0.66, 0.26], blade: [-0.30, 0.90, 0.10], edge: [-0.72, -0.12, 0.66], shield: [0.18, 0.86, 0.28], face: [-0.40, 0.05, 0.85], top: [0.6, 0.6, 0.2], open: [0.4, 0] },
  { sword: [-0.62, 0.24, 0.36], blade: [-0.30, 0.90, 0.20], edge: [-0.70, 0.02, 0.70], shield: [0.06, 0.52, 0.36], face: [-0.30, 0.02, 0.95], top: [0.8, 0.5, 0.2], open: [0.3, 0.1] },
  { elbows: [0, 0.25], sword: [-0.82, 0.200, 0.37], blade: [-0.32, 0.90, 0.20], edge: [-0.55, 0.05, 0.80], shield: [-0.22, 0.27, 0.44], face: [0.10, -0.10, 0.99], top: [0.95, 0.20, 0], open: [0.6, 0.2] },
  { elbows: [0, 0.35], sword: [-0.93, 0.150, 0.36], blade: [-0.30, 0.92, 0.15], edge: [-0.45, 0.05, 0.85], shield: [-0.34, 0.15, 0.46], face: [0.10, -0.10, 0.99], top: [0.95, 0.20, 0], open: [0.7, 0.35] },
]);

export default { idle, walk, attack, volley, death };
