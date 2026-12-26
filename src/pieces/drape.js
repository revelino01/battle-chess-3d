// A sheet that lies on everything round the board: the squares, the frame, its foot and the land. What is
// drawn on it can run over the edge of the board, down the side of the frame and on over the ground.
import { BufferAttribute, BufferGeometry } from 'three';

/** How far from the middle each step ends, and how high it is. As in core/land.js, a hair above the coordinates. */
const STEPS = [[4.66, 0], [4.91, -0.31], [10, -0.62]];

/** How high the ground is at a place, in squares. */
const ground = (x, z) => {
  const far = Math.max(Math.abs(x), Math.abs(z));
  return (STEPS.find(([end]) => far <= end) ?? STEPS[2])[1];
};
/** How near a place is to a step of the ground, in squares. */
const toStep = (x, z) => {
  const far = Math.max(Math.abs(x), Math.abs(z));
  return Math.min(...STEPS.slice(0, 2).map(([end]) => Math.abs(far - end)));
};

const sheet = (points, lines, across) => {
  const index = [];
  for (let a = 0; a + 1 < lines; a++) for (let b = 0; b + 1 < across; b++) {
    const [p, q, r, s] = [a * across + b, a * across + b + 1, (a + 1) * across + b, (a + 1) * across + b + 1];
    index.push(p, q, r, q, s, r);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  g.setIndex(index);
  return g;
};
/** Where the lines of a sheet run: [how far out, which step], twice where the ground steps down. */
const edges = (steps) => steps.flatMap(([end], i) => (i + 1 < steps.length ? [[end, i], [end, i + 1]] : [[end, i]]));

/** The sheet over the board, in its coordinates. Its sides are upright where the ground steps down. */
function boardSheet() {
  const lines = edges(STEPS);
  const all = [...lines.map(([at, i]) => [-at, i]).reverse(), ...lines];
  return sheet(all.flatMap(([x, i]) => all.flatMap(([z, j]) => [x, STEPS[Math.max(i, j)][1], z])), all.length, all.length);
}
/** What the kings' effects lie on: the board. */
export const BOARD = { ground, toStep, sheet: boardSheet };

/** A round floor with steps, as pieces.html has one: [[how far from the middle a step ends, how high it is], ...]. */
export function dais(steps) {
  const far = (x, z) => Math.hypot(x, z);
  return {
    ground: (x, z) => (steps.find(([end]) => far(x, z) <= end) ?? steps.at(-1))[1],
    toStep: (x, z) => Math.min(...steps.slice(0, -1).map(([end]) => Math.abs(far(x, z) - end))),
    sheet() {
      const lines = [[0, 0], ...edges(steps)];
      const round = 72;
      return sheet(lines.flatMap(([r, i]) => Array.from({ length: round + 1 }, (_, k) => {
        const a = k / round * Math.PI * 2;
        return [-Math.sin(a) * r, steps[i][1], Math.cos(a) * r];
      }).flat()), lines.length, round + 1);
    },
  };
}

/** Uniforms and vertex shader of such a sheet: vAt is where a point lies along the blow (x beside it, y ahead), vEye the way to the eye, vDown how far below the squares. */
export const DRAPED = {
  uniforms: () => ({ uFrom: { value: null }, uWay: { value: null }, uUnit: { value: 1 } }),
  vertex: `uniform vec2 uFrom, uWay; uniform float uUnit; varying vec2 vAt; varying vec3 vEye; varying float vDown;
    vec2 blow(vec2 v) { return vec2(v.x * uWay.y - v.y * uWay.x, dot(v, uWay)); }
    void main() {
      vec4 at = modelMatrix * vec4(position, 1.0);
      vDown = -position.y;
      vAt = blow(at.xz - uFrom) / uUnit;
      vec3 eye = (cameraPosition - at.xyz) / uUnit;
      vec2 flat2 = blow(eye.xz); vEye = vec3(flat2.x, eye.y, flat2.y);
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
};
