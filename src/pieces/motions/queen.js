// The queen: calm, upright and light. She glides, and she strikes in a turn like a dancer:
// round on one foot, two cuts out of the same swing, and then perfectly still.
import { clamp01, mix, smooth, Track } from '../../duel/tracks.js';
import { Clip, finish, pose, rad, REST } from '../clip.js';
import { makeWalk } from '../walk.js';

const FEET = { left: [0.085, 0.055, 0.22], right: [-0.085, -0.045, -0.34] };

// Tall, with the arms a little open and both blades low beside the gown.
const POISE = {
  ...REST,
  hips: [0, 0.985, 0], hipsTurn: [0, -5, 0], chest: [-3, -3, 0], head: [0, 2, 0],
  sword: [-0.420, 0.955, 0.120], blade: [-0.46, -0.80, 0.38], edge: [0.10, 0.38, 0.92],
  shield: [0.420, 0.975, 0.150], face: [0.46, -0.80, 0.38], top: [-0.10, 0.38, 0.92],
};

function idle(t) {
  const p = structuredClone(POISE);
  const breath = Math.sin(t * 1.25);
  const slow = Math.sin(t * 0.41);
  // Once in a while the left hand rises and falls, as if it followed a tune.
  const beat = t % 9.0;
  const lift = beat > 4.0 && beat < 7.4 ? Math.sin(((beat - 4.0) / 3.4) * Math.PI) ** 2 : 0;
  p.hips = [0.010 * slow, 0.985 + 0.003 * breath, 0];
  p.hipsTurn = [0, -5 + 1.5 * slow, -0.8 * slow];
  p.chest = [-3 - 1.0 * breath, -3 + 2.0 * slow, 0.8 * slow];
  p.head = [-1 * lift + 0.8 * Math.sin(t * 0.5), 2 + 9 * Math.sin(t * 0.33) + 5 * lift, -1.5 * lift + 0.8 * slow];
  p.sword = [-0.420, 0.955 + 0.005 * breath, 0.120 + 0.008 * slow];
  p.shield = [0.420 + 0.020 * lift, 0.975 + 0.005 * breath + 0.095 * lift, 0.150 + 0.075 * lift];
  p.face = [0.46 + 0.10 * lift, -0.80 + 0.30 * lift, 0.38 + 0.12 * lift];
  p.left = { x: FEET.left[0], z: FEET.left[1], yaw: FEET.left[2], lift: 0, pitch: 0, moving: false };
  p.right = { x: FEET.right[0], z: FEET.right[1], yaw: FEET.right[2], lift: 0, pitch: 0, moving: false };
  return finish(p);
}

// Short, soft steps that the gown hides; nothing goes up and down.
const walk = makeWalk({
  glide: true,
  time: 0.86, stride: 0.80, width: 0.060, turnout: 0.10, lift: 0.022, step: 0.45, down: 0.60,
  height: 0.980, bob: 0.003, sway: 0.008, twist: 2.5, counter: 2, roll: 0.6, lean: 1.5,
  base: {
    chest: [-3, 0, 0], head: [0, 0, 0],
    sword: [-0.455, 0.985, -0.02], blade: [-0.50, -0.62, -0.60], edge: [-0.20, 0.70, -0.68],
    shield: [0.455, 0.985, -0.02], face: [0.50, -0.62, -0.60], top: [0.20, 0.70, -0.68],
  },
  arms(p, { late, s }) {
    p.sword[2] += 0.025 * late;
    p.shield[2] -= 0.025 * late;
    p.sword[1] += 0.008 * s;
    p.shield[1] -= 0.008 * s;
  },
});

// ---------- The turn ----------

const BALL = 0.135; // from the ankle to the ball of the foot she turns on
/** What belongs to her body, and turns with it. */
const PLACES = ['hips', 'sword', 'shield'];
const WAYS = ['blade', 'edge', 'face', 'top'];
const SPIN = { first: 0.88, hit: 1.09, still: 1.19 };

/**
 * The attack. Its poses are written as if she stood still; `turn` and `path` carry them round and ahead.
 * height: where the cuts have to land, in her own metres.
 */
class Turn {
  constructor(height) {
    const k = clamp01((height - 1.00) / 0.45); // 0 a pawn, 1 a king
    const cut = height + 0.03;
    const low = mix(0.10, 0, k);
    const lean = mix(16, 3, k);
    const open = { // both arms out, like a pair of wings
      hips: [0, 0.965 - low * 0.6, 0], hipsTurn: [0, 0, 0], chest: [mix(5, 0, k), 0, 0], head: [0, 0, 0],
      sword: [-0.62, mix(1.02, 1.24, k), 0.02], blade: [-0.98, mix(-0.24, 0.02, k), -0.10], edge: [0.10, 0, -0.99],
      shield: [0.62, mix(1.08, 1.34, k), 0.02], face: [0.98, mix(-0.10, 0.14, k), 0.10], top: [0.10, 0, -0.99],
    };
    const still = { // the right arm long before her, the left one long behind
      hips: [0.02, 0.940 - low, 0.06], hipsTurn: [lean * 0.4, 16, 0], chest: [lean, 30, 0], head: [4, -4, 0],
      sword: [-0.02, cut, 0.60], blade: [0.16, -0.02, 0.98], edge: [0.98, 0, -0.16],
      shield: [0.46, 1.16 - low, -0.42], face: [0.62, 0.22, -0.75], top: [0.60, -0.45, 0.60],
    };
    this.clip = new Clip({
      keys: [
        pose(0, POISE),
        // She gathers: down a little, blades folded before her breast.
        pose(0.34, POISE, {
          hips: [0, 0.930, -0.01], hipsTurn: [2, -10, 0], chest: [6, -22, 0], head: [2, 18, 0],
          sword: [-0.20, 1.10, 0.34], blade: [0.78, 0.55, 0.28], edge: [-0.55, 0.80, 0],
          shield: [0.18, 1.20, 0.36], face: [-0.78, 0.55, 0.28], top: [0.55, 0.80, 0],
        }),
        pose(0.59, POISE, { ...open, hips: [0, 0.975, 0], head: [0, 0, 0], sword: [-0.50, 1.12, 0.10], shield: [0.50, 1.20, 0.10] }),
        pose(0.75, POISE, open),
        // One: the left blade, on its way past.
        pose(SPIN.first, POISE, { ...open, shield: [0.60, cut + 0.02, 0.06], face: [0.99, mix(-0.12, 0.02, k), 0.05] }),
        // Two: the right blade, out of the same swing.
        pose(SPIN.hit, POISE, { ...still, sword: [-0.08, cut, 0.58], blade: [-0.10, -0.02, 0.99], edge: [0.99, 0, 0.10] }),
        // And still. Only the gown goes on.
        pose(1.27, POISE, { ...still, sword: [0.16, cut + 0.02, 0.54], blade: [0.56, 0.04, 0.82], edge: [0.82, 0, -0.56] }, true),
        pose(1.76, POISE, { ...still, hips: [0.02, 0.945 - low, 0.06], sword: [0.17, cut + 0.03, 0.53], blade: [0.58, 0.05, 0.81], edge: [0.81, 0, -0.58] }, true),
        // Both blades sink in a wide curve to where they were.
        pose(2.14, POISE, {
          hips: [0, 0.970, 0.02], hipsTurn: [0, 2, 0], chest: [0, 4, 0], head: [2, -2, 0],
          sword: [-0.40, 1.10, 0.34], blade: [-0.62, -0.20, 0.76], edge: [0.6, 0.3, 0.7],
          shield: [0.52, 1.06, -0.02], face: [0.78, -0.45, 0.10], top: [-0.10, 0.10, 0.98],
        }),
        pose(2.56, POISE),
      ],
      feet: { left: { start: FEET.left }, right: { start: FEET.right } },
      lead: { hips: 0.02, head: 0.05 },
      events: [
        { t: 0.66, type: 'swing', rate: 1.25 }, { t: 0.94, type: 'swing', rate: 1.5 },
      ],
    });
    // Once round, against the clock as seen from above.
    this.turn = new Track([
      { t: 0, v: [0] }, { t: 0.34, v: [-26], stop: true }, { t: 0.59, v: [86] }, { t: SPIN.first, v: [262] }, { t: SPIN.hit, v: [352] }, { t: SPIN.still + 0.04, v: [360], stop: true }, { t: 9, v: [360] },
    ]);
    // Where she turns: over the left foot, half a step ahead.
    this.path = new Track([{ t: 0, v: [0, 0] }, { t: 0.16, v: [0, 0.01] }, { t: 0.58, v: [0.05, 0.30] }, { t: 0.88, v: [0.05, 0.33] }, { t: 1.13, v: [0.0, 0.48], stop: true }, { t: 1.80, v: [0.0, 0.48], stop: true }, { t: 2.52, v: [0, 0], stop: true }]);
    this.events = this.clip.events;
    this.end = this.clip.end;
  }

  at(t) {
    const p = this.clip.at(t);
    const [cx, cz] = this.path.at(t);
    const turned = this.turn.at(t)[0];
    // Round is round: afterwards the same angle is written without the full turn, so she need not unwind.
    const angle = (turned >= 359.9 ? turned - 360 : turned) * rad;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    for (const n of PLACES) p[n] = [cx + p[n][0] * c + p[n][2] * s, p[n][1], cz - p[n][0] * s + p[n][2] * c];
    for (const n of WAYS) p[n] = [p[n][0] * c + p[n][2] * s, p[n][1], -p[n][0] * s + p[n][2] * c];
    p.hipsTurn[1] += angle;
    p.chest[1] += angle;
    // Her eyes stay on the enemy as long as they can, and find him again before the body does.
    p.head[1] += angle - 62 * rad * Math.sin(angle);
    Object.assign(p, this.#feet(t, angle));
    return p;
  }

  #feet(t, angle) {
    const L = { x: 0.05, z: 0.33 };
    const [lx, lz, lyaw] = FEET.left;
    const left = { x: lx, z: lz, yaw: lyaw, lift: 0, pitch: 0, moving: false };
    const step = clamp01((t - 0.14) / 0.26);
    if (step > 0) { // forward on to the foot she turns on
      const k = smooth(step);
      Object.assign(left, { x: mix(lx, L.x, k), z: mix(lz, L.z - BALL, k), yaw: mix(lyaw, 0, k), lift: 0.03 * Math.sin(Math.PI * step), moving: step < 1 });
    }
    if (step >= 1) { // the ball stays, everything else goes round it
      const up = Math.min(smooth((t - 0.40) / 0.12), 1 - smooth((t - 1.05) / 0.14));
      const yaw = t < SPIN.still + 0.04 ? Math.max(0, angle) : 0;
      Object.assign(left, { yaw, pitch: 0.42 * up, x: L.x - BALL * Math.sin(yaw), z: L.z - BALL * Math.cos(yaw), rolling: 'toe' });
    }
    const [rx, rz, ryaw] = FEET.right;
    const right = { x: rx, z: rz, yaw: ryaw, lift: 0, pitch: 0, moving: false };
    const land = [-0.06, 0.56, -0.10];
    if (t > 0.38) {
      const off = smooth((t - 0.38) / 0.16);
      const on = smooth((t - 0.94) / 0.16);
      // Beside the other ankle while she turns.
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const near = [L.x - 0.12 * c - 0.06 * s, L.z + 0.12 * s - 0.06 * c];
      right.x = mix(mix(rx, near[0], off), land[0], on);
      right.z = mix(mix(rz, near[1], off), land[1], on);
      right.yaw = mix(mix(ryaw, angle, off), land[2] + (angle > 3 ? 2 * Math.PI : 0), on);
      right.lift = 0.10 * off * (1 - on);
      right.pitch = 0.5 * off * (1 - on);
      right.moving = t < 1.10;
      if (t >= 1.10) right.yaw = land[2];
    }
    // Back under her, one after the other.
    const home = (foot, [x, z, yaw], from, to) => {
      const k = clamp01((t - from) / (to - from));
      if (k <= 0) return;
      const w = smooth(k);
      Object.assign(foot, { x: mix(foot.x, x, w), z: mix(foot.z, z, w), yaw: mix(foot.yaw, yaw, w), lift: 0.03 * Math.sin(Math.PI * k), pitch: 0, moving: k < 1, rolling: undefined });
    };
    home(right, FEET.right, 1.78, 2.08);
    home(left, FEET.left, 2.12, 2.44);
    return { left, right };
  }
}

/** The two cuts, made for a height. `first` and `hit` tell when they land. */
export function strike(height) {
  return { clip: new Turn(height), first: SPIN.first, hit: SPIN.hit, leave: 1.80 };
}

const attack = new Turn(1.32);

// ---------- The end ----------

// Her strength goes slowly. She sinks into her own gown, folds over it, and lies down on her side.
const LYING = {
  ...POISE,
  hips: [-0.04, 0.260, -0.06], hipsTurn: [-6, 14, 56], chest: [6, 20, 76], head: [12, 28, 92],
  sword: [-0.96, 0.090, 0.36], blade: [-0.60, 0, 0.80], edge: [0.80, 0.05, 0.60],
  shield: [-0.34, 0.15, 0.46], face: [0.10, -0.10, 0.99], top: [0.95, 0.20, 0],
  legs: [1, 0.44, 0.190, -0.34, 0.34, 0.170, -0.20], open: [0.7, 0.55], halo: [0],
};
const death = new Clip({
  keys: [
    pose(0, POISE),
    // The blow: her head goes back, the arms float up.
    pose(0.22, POISE, {
      hips: [0, 0.980, -0.03], hipsTurn: [-3, -4, 0], chest: [-17, 2, 3], head: [-20, 4, 4],
      sword: [-0.52, 1.08, 0.12], blade: [-0.80, -0.20, 0.55], shield: [0.52, 1.14, 0.14], face: [0.80, -0.10, 0.55],
    }),
    // She stands a moment longer than she should.
    pose(0.62, POISE, {
      hips: [0, 0.965, -0.02], hipsTurn: [0, -3, 0], chest: [2, 2, 4], head: [10, 4, 6],
      sword: [-0.46, 0.96, 0.18], blade: [-0.60, -0.62, 0.48], shield: [0.20, 1.14, 0.24], face: [-0.30, 0.10, 0.90], top: [0.6, 0.6, 0.2], halo: [0.9],
    }),
    // Straight down, while the gown opens round her like a flower.
    pose(1.15, POISE, {
      hips: [0, 0.58, -0.06], hipsTurn: [2, 0, 2], chest: [6, 4, 6], head: [16, 6, 8],
      sword: [-0.52, 0.66, 0.22], blade: [-0.78, -0.30, 0.52], shield: [0.18, 0.86, 0.28], face: [-0.40, 0.05, 0.85], top: [0.6, 0.6, 0.2],
      legs: [0.75, 0.20, 0.25, -0.36, -0.02, 0.25, -0.34], halo: [0.55],
    }),
    pose(1.60, POISE, {
      hips: [0.0, 0.290, -0.08], hipsTurn: [0, 6, 12], chest: [16, 8, 20], head: [24, 10, 24],
      sword: [-0.62, 0.20, 0.36], blade: [-0.74, -0.02, 0.66], edge: [0.66, 0.1, 0.74], shield: [0.06, 0.52, 0.36], face: [-0.30, 0.02, 0.95], top: [0.8, 0.5, 0.2],
      legs: [1, 0.36, 0.200, -0.32, 0.22, 0.190, -0.26], open: [0.2, 0.1], halo: [0.25],
    }),
    // And over on to her side, one arm under her head.
    pose(2.20, LYING, { hips: [-0.03, 0.270, -0.07], hipsTurn: [-5, 12, 46], chest: [10, 18, 62], head: [16, 24, 62], sword: [-0.86, 0.100, 0.37], shield: [-0.22, 0.27, 0.44], halo: [0.05] }),
    pose(2.70, LYING, {}, true),
    pose(3.40, LYING, { head: [13, 32, 96], open: [0.8, 0.7] }, true),
    pose(3.60, LYING, { head: [13, 32, 96], open: [0.8, 0.7] }),
  ],
  feet: { left: { start: FEET.left }, right: { start: FEET.right } },
  events: [{ t: 0.05, type: 'hurt' }, { t: 1.60, type: 'kneel' }, { t: 2.45, type: 'fall' }, { t: 3.3, type: 'still' }],
  alive: (t) => 1 - clamp01((t - 1.6) / 1.2),
});

export default { idle, walk, attack, strike, death };
