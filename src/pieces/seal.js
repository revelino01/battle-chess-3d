// The bishop's great circle: lines and signs of our own, drawn as flat ribbons so that they stay
// sharp at any size. One geometry serves the circle in the sky and the mark on the ground.
import { BufferAttribute, BufferGeometry } from 'three';
import { seeded } from '../duel/noise.js';

const TAU = Math.PI * 2;
/** The signs on the staffs (tools/duel/bishop.py): a stem and one to three strokes, [x0, y0, x1, y1]. */
const SIGNS = [
  [[0, -1, 0, 1], [0, 0.9, 0.7, 0.2]], [[0, -1, 0, 1], [-0.6, -0.4, 0.6, 0.4]], [[-0.5, -1, 0.1, 1], [0.1, 1, 0.6, -0.3], [-0.3, -0.3, 0.4, -0.3]],
  [[0, -1, 0, 1], [0, 0, 0.7, 0.8], [0, 0, -0.7, 0.8]], [[-0.4, -1, -0.4, 1], [0.4, -0.5, 0.4, 0.6], [-0.4, 0, 0.4, 0]], [[0, -1, 0, 0.2], [0, 0.2, 0.6, 1], [0, 0.2, -0.6, 1]],
];

/** How far out the staff's own ring lies in the circle, as a share of its radius. */
export const RIM = 0.62;

/** Collects ribbons. look: when it is drawn (0..1), which way it turns, how bright, 1 for the heart that opens. */
class Pen {
  constructor() {
    this.at = [];
    this.across = [];
    this.look = [];
  }

  line(points, wide, { from = 0, to = from, turn = 0, power = 1, heart = 0 } = {}) {
    const n = points.length;
    const side = points.map((_, i) => {
      const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(n - 1, i + 1)]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l * wide, (b[0] - a[0]) / l * wide];
    });
    for (let i = 0; i < n - 1; i++) {
      const corner = (j, s) => {
        this.at.push(points[j][0] + side[j][0] * s, points[j][1] + side[j][1] * s, 0);
        this.across.push(s);
        this.look.push(from + (to - from) * j / (n - 1), turn, power, heart);
      };
      for (const [j, s] of [[i, -1], [i + 1, -1], [i + 1, 1], [i, -1], [i + 1, 1], [i, 1]]) corner(j, s);
    }
  }

  sign(angle, radius, size, wide, sign, look) {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const at = (x, y) => [c * (radius + y * size) - s * x * size * 0.72, s * (radius + y * size) + c * x * size * 0.72];
    for (const [x0, y0, x1, y1] of SIGNS[sign % SIGNS.length]) this.line([at(x0, y0), at(x1, y1)], wide, look);
  }

  get geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.at), 3));
    g.setAttribute('across', new BufferAttribute(new Float32Array(this.across), 1));
    g.setAttribute('look', new BufferAttribute(new Float32Array(this.look), 4));
    return g;
  }
}

const spot = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];

/** Straight edges and splinters of frost that grow towards the middle. */
function frozen(pen, random) {
  const facets = (r, count, wide, look, gap = 0) => {
    for (let i = 0; i < count; i++) {
      const [a, b] = [(i + gap) / count * TAU, (i + 1 - gap) / count * TAU];
      pen.line([spot(a, r), spot(b, r)], wide, { ...look, from: i / count * 0.6, to: (i + 1) / count * 0.6 });
    }
  };
  facets(1.0, 14, 0.020, { turn: 0.5 });
  facets(0.945, 14, 0.010, { turn: 0.5, power: 0.7 }, 0.12);
  facets(0.735, 28, 0.012, { turn: -0.8, power: 0.8 }, 0.10);
  for (let i = 0; i < 14; i++) pen.sign((i + 0.5) / 14 * TAU, 0.842, 0.064, 0.013, i * 5 + (i % 3), { from: 0.25 + i / 14 * 0.5, turn: 0.5, power: 1.25 });
  for (let i = 0; i < 28; i++) {
    const a = i / 28 * TAU;
    pen.line([spot(a, 1.03), spot(a, 1.03 + (i % 4 === 0 ? 0.13 : 0.045))], 0.010, { from: 0.55 + 0.2 * random(), turn: 0.5, power: 0.8 });
  }
  for (let i = 0; i < 11; i++) {
    const a = (i + 0.35 * random()) / 11 * TAU;
    const deep = 0.12 + 0.26 * random();
    pen.line([spot(a, 0.55), spot(a + 0.05, deep)], 0.013, { from: 0.6, to: 1, turn: -0.8, power: 0.9, heart: 1 });
    for (const [k, s] of [[0.35, 1], [0.6, -1]]) {
      const r = 0.55 + (deep - 0.55) * k;
      pen.line([spot(a + 0.05 * k, r), spot(a + 0.05 * k + s * 0.17, r - 0.07)], 0.008, { from: 0.8, to: 1, turn: -0.8, power: 0.7, heart: 1 });
    }
  }
}

/** Five uneven pieces that hang together by a thread, and cracks that run to the middle. */
function burning(pen, random) {
  const rough = (a, b, r, wide, look, shake = 0.012) => {
    const n = Math.max(3, Math.round((b - a) * 11));
    pen.line(Array.from({ length: n + 1 }, (_, i) => spot(a + (b - a) * i / n, r + (random() - 0.5) * shake * 2)), wide, look);
  };
  const cuts = [0, 0.86, 2.35, 3.30, 4.75, TAU];
  for (let i = 0; i < 5; i++) {
    const [a, b] = [cuts[i] + 0.07, cuts[i + 1] - 0.07];
    const from = i * 0.13;
    rough(a, b, 1.0, 0.030, { from, to: from + 0.16, turn: -0.35 }, 0.014);
    rough(a, b, 0.72, 0.017, { from: from + 0.1, to: from + 0.3, turn: -0.35, power: 0.8 }, 0.010);
    for (const end of [a, b]) pen.line([spot(end, 0.72), spot(end + (random() - 0.5) * 0.05, 0.86), spot(end, 1.0)], 0.017, { from: from + 0.2, turn: -0.35, power: 0.8 });
    const signs = Math.max(1, Math.round((b - a) / 0.62));
    for (let j = 0; j < signs; j++) pen.sign(a + (j + 0.5) / signs * (b - a), 0.862, 0.078, 0.019, i * 3 + j * 5 + 1, { from: from + 0.25 + 0.05 * j, turn: -0.35, power: 1.3 });
  }
  rough(0, TAU, 1.085, 0.010, { from: 0.2, to: 0.9, turn: 0.9, power: 0.7 }, 0.012);
  for (let i = 0; i < 8; i++) {
    let a = (i + 0.4 * random()) / 8 * TAU;
    const points = [];
    for (let r = 0.56; r > 0.10 + 0.16 * (i % 3); r -= 0.085) {
      points.push(spot(a, r));
      a += (random() - 0.5) * 0.55;
    }
    pen.line(points, 0.018, { from: 0.55, to: 1, turn: 0.9, heart: 1 });
  }
}

export function sealGeometry(army) {
  const pen = new Pen();
  (army === 'ice' ? frozen : burning)(pen, seeded(army === 'ice' ? 61 : 87));
  return pen.geometry;
}
