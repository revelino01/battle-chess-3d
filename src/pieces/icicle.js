// The ice king's blow: frost races over the floor to the victim and a colossal icicle shoots up round it,
// clear enough to see it inside, with a crown of spikes. Then silence, cracks, and all of it comes down in
// great pieces while a wave of frost runs over the board. Everything follows from the time alone, so any
// moment can be shown, and nothing is left when it stops.
import {
  BackSide, BufferAttribute, BufferGeometry, DynamicDrawUsage, FrontSide, Group, InstancedMesh, Matrix4, Mesh, Quaternion, ShaderMaterial, Vector2, Vector3,
} from 'three';
import { seeded } from '../duel/noise.js';
import { clamp01, mix, smooth } from '../duel/tracks.js';
import { BOARD, DRAPED } from './drape.js';
import { BOTH, MIXED, Motes, NOISE } from './glsl.js';
import { shardGeometry } from './rocks.js';

/** Seconds after the point tears the floor: the frost arrives, the icicle stands, it cracks, it bursts, all is gone. */
export const SPIRE = {
  full: { runs: 0.10, grows: 0.20, cracks: 1.06, bursts: 1.62, gone: 3.05 },
  fast: { runs: 0.05, grows: 0.10, cracks: 0.40, bursts: 0.60, gone: 1.20 },
};
/** The icicle, in squares: from its middle to its wall at the foot, how high it is, and how far the spikes round it reach. */
export const WIDE = 1.15;
export const HIGH = 4.7;
export const REACH = 1.62;
/** Towards the king there are no spikes: this far from the middle nothing but the wall is in his way. */
export const CLEAR = 1.22;
const SHARDS = 104;
const LARGE = 30; // the first of them are the great pieces
const SIDES = 9;
const DEEP = 0.66 / HIGH; // it goes down to the land, for where it stands over the edge of the board

const GIRTH = [[0, 1], [0.08, 0.90], [0.20, 0.82], [0.325, 0.76], [0.35, 0.64], [0.50, 0.52], [0.61, 0.44], [0.63, 0.345], [0.80, 0.23], [0.91, 0.13], [1, 0]];
/** How thick it is k of the way up, as a share of its foot: a broad base as high as the victim, then a long point with ledges where it broke while it grew. */
const girth = (k) => {
  let i = 0;
  while (i < GIRTH.length - 2 && k > GIRTH[i + 1][0]) i++;
  const [[a, u], [b, v]] = [GIRTH[i], GIRTH[i + 1]];
  return mix(u, v, clamp01((k - a) / (b - a)));
};

const UP = new Vector3(0, 1, 0);
/** A direction round the icicle: 0 is straight on, away from the king, half a turn is towards him. */
const round = (a) => new Vector3(Math.sin(a), 0, Math.cos(a));

/** The great spire and those that grew with it, in squares, the king on the side of -z. */
function spireGeometry() {
  const random = seeded(23);
  const corners = [];
  const face = (...points) => { for (const p of points) corners.push(p.x, p.y, p.z); };
  const spike = (base, along, wide, high, sides, levels, shape, rough = 0.12, bend = 0) => {
    const x = new Vector3().crossVectors(Math.abs(along.y) > 0.9 ? new Vector3(1, 0, 0) : UP, along).normalize();
    const z = new Vector3().crossVectors(along, x);
    const edge = Array.from({ length: sides }, () => 1 - 2.2 * rough * random());
    // It did not grow quite straight: every ring is pushed a little aside.
    const aside = levels.map((k) => (k > 0 && k < 1 ? [bend * (random() - 0.5), bend * (random() - 0.5)] : [0, 0]));
    const rings = levels.map((k, i) => Array.from({ length: sides }, (_, s) => {
      const a = ((s + 0.35 * Math.sin(i * 1.7)) / sides) * Math.PI * 2;
      const r = wide * shape(Math.max(0, k)) * edge[s] * (1 - rough * 0.8 * random());
      return base.clone().addScaledVector(along, high * (k + (i && k < 1 ? 0.050 * (random() - 0.5) : 0))).addScaledVector(x, Math.cos(a) * r + aside[i][0]).addScaledVector(z, -Math.sin(a) * r + aside[i][1]);
    }));
    for (let i = 0; i + 1 < rings.length; i++) for (let s = 0; s < sides; s++) {
      const [a, b, c, d] = [rings[i][s], rings[i][(s + 1) % sides], rings[i + 1][s], rings[i + 1][(s + 1) % sides]];
      if (random() < 0.5) { face(a, b, c); face(b, d, c); } else { face(a, b, d); face(a, d, c); }
    }
  };
  spike(new Vector3(), UP, WIDE, HIGH, SIDES, [-DEEP, 0.0, 0.10, 0.25, 0.33, 0.345, 0.50, 0.61, 0.625, 0.78, 0.90, 1], girth, 0.09, 0.11);
  // Great ones lean on it behind the victim, so that they never hide it and it never looks turned on a lathe.
  for (const [a, tall, thick, far] of [[0.06, 3.35, 0.50, 0.66], [-0.58, 2.60, 0.42, 0.78], [0.64, 2.20, 0.38, 0.82], [-1.05, 1.30, 0.26, 1.02], [1.12, 1.05, 0.24, 1.04]]) {
    const out = round(a);
    spike(out.clone().multiplyScalar(far).setY(-0.02), UP.clone().multiplyScalar(5.5).addScaledVector(out, 0.55).normalize(), thick, tall, 6, [-0.66 / tall, 0, 0.35, 0.7, 1], (k) => (k < 0.35 ? 1 - 0.5 * k : 0.825 * (1 - k) / 0.65));
  }
  // Spikes burst out all round it, but not towards the king.
  for (let i = 0; i < 17; i++) {
    const a = (i / 16 - 0.5) * 2 * 2.30 + 0.10 * (random() - 0.5);
    const out = round(a);
    const outer = i % 2;
    const lean = outer ? 0.62 + 0.25 * random() : 0.30 + 0.2 * random();
    const tall = (outer ? 0.55 : 0.72) * (0.8 + 0.5 * random());
    const far = Math.min(0.98, REACH - tall * Math.sin(lean) - 0.12);
    spike(out.clone().multiplyScalar(far).setY(-0.02), UP.clone().multiplyScalar(Math.cos(lean)).addScaledVector(out, Math.sin(lean)), 0.115 + 0.05 * random(), tall, 5, [-0.14 / tall, 0.45, 1], (k) => 1 - k ** 1.25);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
  g.computeVertexNormals();
  return g;
}

/** Clear ice. back: the far walls, seen through the near ones; loose: the pieces of it. */
const iceMaterial = (back, loose = false) => new ShaderMaterial({
  ...BOTH, side: back ? BackSide : FrontSide,
  uniforms: { uUnit: { value: 1 }, uGrow: { value: 1 }, uCrack: { value: 0 }, uFade: { value: 1 }, uTall: { value: 1 }, uFine: { value: 1 }, uLight: { value: 0 } },
  vertexShader: `uniform float uGrow; varying vec3 vN, vAt, vOwn; varying float vBehind;
    void main() {
      vec4 own = vec4(position, 1.0);
      ${loose ? 'own = instanceMatrix * own;' : 'own.y *= own.y > 0.0 ? uGrow : 1.0; own.xz *= 0.30 + 0.70 * uGrow;'}
      vec3 n = ${loose ? 'mat3(instanceMatrix) * normal' : 'normal'};
      vOwn = ${loose ? 'own.xyz' : 'position'}; vN = normalize(mat3(modelMatrix) * n);
      vec4 at = modelMatrix * own; vAt = at.xyz;
      // Is it behind the middle, seen from here?
      vec2 off = at.xz - modelMatrix[3].xz; vBehind = smoothstep(-0.05, 0.45, -dot(off, normalize(cameraPosition.xz - modelMatrix[3].xz)) / length(modelMatrix[0].xyz));
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: `uniform float uCrack, uFade, uTall, uFine, uLight; varying vec3 vN, vAt, vOwn; varying float vBehind; ${NOISE}
    void main() {
      vec3 at = vOwn; // it looks the same at any size
      vec3 n = normalize(vN) * ${back ? '-1.0' : '1.0'}, eye = normalize(cameraPosition - vAt), sun = normalize(vec3(-0.4, 0.75, 0.55));
      // Uneven inside, so the light never lies flat on a facet.
      float n1 = noise(at * 4.2), n2 = noise(at * 4.2 + 9.0);
      n = normalize(n + vec3(n1 - 0.5, n2 - 0.5, n1 - n2) * 0.34);
      float edge = pow(1.0 - abs(dot(n, eye)), 2.0);
      float streak = 0.0;
      ${back ? '' : 'if (uFine > 0.5) streak = smoothstep(0.58, 0.90, noise(vec3(at.xz * 15.0, at.y * 1.3))) * 0.5 + smoothstep(0.70, 0.95, noise(at * 9.0)) * 0.45;'}
      // Whole facets are light or dark.
      float facet = pow(0.5 + 0.5 * dot(normalize(vN), normalize(vec3(-0.6, 0.2, 0.75))), 2.0);
      vec3 r = reflect(-eye, n);
      float glint = pow(max(0.0, dot(r, sun)), 34.0) + 0.35 * pow(max(0.0, dot(r, normalize(vec3(0.7, 0.35, -0.4)))), 20.0);
      float up = clamp(at.y / ${f1(HIGH)}, 0.0, 1.0);
      // As high as the victim it is a window; above it the ice is thick.
      float window = 1.0 - smoothstep(uTall * 0.95, uTall * 1.7, at.y);
      streak *= 1.0 - 0.6 * window;
      float a = ${loose ? '0.46 + 0.42 * edge' : back ? '(0.13 + 0.30 * edge) * mix(1.0, 0.45, window * (1.0 - vBehind)) + 0.26 * window * vBehind' : '(0.030 + 0.50 * edge) * (1.0 - 0.62 * window) + (0.10 + 0.30 * facet) * (1.0 - window) * (0.5 + n1)'} + 0.13 * streak;
      vec3 deep = ${back ? 'mix(vec3(0.10, 0.34, 0.60), vec3(0.05, 0.17, 0.40), up)' : 'vec3(0.045, 0.17, 0.38)'};
      vec3 c = mix(deep, vec3(0.62, 0.86, 1.0), clamp(edge * 0.9 + streak * 0.5 + ${back ? '0.0' : '0.45 * facet * (1.0 - window)'}, 0.0, 1.0)) * a + vec3(0.8, 0.94, 1.0) * glint * ${back ? '0.25' : '0.85'};
      ${back ? '// Lit from behind, so that the victim stands dark or bright before it.\n      c += vec3(0.075, 0.18, 0.26) * window * vBehind * (0.6 + 0.8 * n1);' : ''}
      c += vec3(0.20, 0.50, 0.85) * uLight * (0.25 + edge) * (0.4 + 0.6 * a);
      ${loose || back ? '' : `// Frost thickens at the foot; cracks run from the foot upwards.
      float foot = 1.0 - smoothstep(0.02, 0.26, at.y);
      if (foot > 0.0) { foot *= 0.35 + 0.45 * noise(at * 11.0); c += vec3(0.62, 0.80, 0.95) * foot * 0.42; a += foot * 0.42; }
      if (uCrack > 0.0) {
        float reach = smoothstep(up - 0.10, up + 0.02, uCrack * 1.12);
        // A few great ones across all of it, and a net of small ones when it is about to go.
        float l1 = abs(noise(at * vec3(1.5, 1.05, 1.5) + 0.22 * vec3(n1, n2, n1)) - 0.5), l2 = abs(noise(at * vec3(3.6, 2.7, 3.6) + 4.0) - 0.5);
        float line = 1.0 - smoothstep(0.004, 0.017, l1) + 0.35 * exp(-l1 * 34.0) + (0.75 * (1.0 - smoothstep(0.005, 0.018, l2)) + 0.15 * exp(-l2 * 24.0)) * smoothstep(0.42, 1.0, uCrack);
        c += vec3(0.86, 0.96, 1.0) * line * reach * 0.95; a += line * reach * 0.75;
      }`}
      gl_FragColor = vec4(c, clamp(a, 0.0, 1.0)) * uFade;
      ${MIXED}
    }`,
});
function f1(v) { return v.toFixed(2); }

/** Rime on the floor: a track of needles to the victim, a star of them round it, and the wave that runs out when it bursts. */
const rimeMaterial = () => new ShaderMaterial({
  ...BOTH,
  uniforms: { ...DRAPED.uniforms(), uLong: { value: 1 }, uRun: { value: 0 }, uStar: { value: 0 }, uFade: { value: 1 }, uWave: { value: 0 } },
  vertexShader: DRAPED.vertex,
  fragmentShader: `uniform float uLong, uRun, uStar, uFade, uWave; varying vec2 vAt; varying vec3 vEye; varying float vDown; ${NOISE}
    void main() {
      float s = vAt.y;
      vec2 m = vAt - vec2(0.0, uLong);
      // Down the side of the frame it goes on as if that lay flat, thinner and broken up.
      float wall = smoothstep(0.004, 0.02, vDown) * smoothstep(0.004, 0.02, abs(vDown - 0.31)) * smoothstep(0.004, 0.02, abs(vDown - 0.62));
      float far = length(m) + vDown * 1.6;
      if (far > 4.4) discard;
      float n = noise(vec3(vAt * 13.0, 1.0 + vDown * 13.0)) * 0.6 + noise(vec3(vAt * 38.0, 5.0 + vDown * 38.0)) * 0.4;
      // Needles that lean forward on both sides of the track.
      float needle = abs(fract((s - abs(vAt.x) * 1.5) * 8.0) - 0.5) * 2.0;
      float wide = 0.26 * (0.55 + 0.45 * needle) * smoothstep(-0.08, 0.10, s) * (1.0 - smoothstep(uRun - 0.15, uRun, s));
      float track = (1.0 - smoothstep(wide * 0.45, wide + 0.001, abs(vAt.x) + 0.05 * (n - 0.5))) * step(0.004, wide) * step(s, uLong);
      float a = atan(m.x, m.y);
      float ray = abs(fract(a * 2.8648 + 0.10 * sin(far * 5.0)) - 0.5) * 2.0, fine = abs(fract(a * 9.0718 + 0.2 * n) - 0.5) * 2.0;
      float out1 = uStar * (1.32 + 0.78 * ray * ray + 0.26 * fine * fine + 0.30 * (n - 0.5));
      float star = (1.0 - smoothstep(out1 * 0.62, out1 + 0.001, far)) * step(0.01, uStar);
      float k = clamp(max(track, star), 0.0, 1.0) * uFade;
      k *= smoothstep(1.0 - uFade, 1.25 - uFade, n + 0.25);
      // It weighs on the floor: dark and blue close to its foot.
      float shade = 0.55 * uStar * uFade * (1.0 - smoothstep(0.75, 1.75, far));
      vec3 c = vec3(0.60, 0.80, 0.96) * (0.40 + 0.65 * n) * k * 0.52;
      float cover = max(k * 0.46, shade);
      // The wave: a front of frost, and what it leaves behind for a moment.
      if (uWave > 0.0 && uWave < 1.0) {
        // Drawn out in threads, away from the middle.
        vec2 dir = m / max(length(m), 0.01);
        float thread = noise(vec3(dir * 17.0, far * 1.3)) * 0.6 + noise(vec3(dir * 46.0, far * 2.6)) * 0.4;
        thread = mix(thread, n * 0.85, wall);
        float front = 0.9 + 3.3 * (1.0 - (1.0 - uWave) * (1.0 - uWave)) - 0.75 * thread;
        float ring = smoothstep(front - 1.5, front, far) * (1.0 - smoothstep(front, front + 0.12, far));
        float w = ring * ring * smoothstep(0.22, 0.80, thread + 0.18 * n) * (1.0 - uWave) * 1.15;
        c += vec3(0.55, 0.80, 1.0) * w * 0.85; cover = max(cover, w * 0.45);
      }
      float thin = 1.0 - 0.55 * wall;
      gl_FragColor = vec4(c, clamp(cover, 0.0, 1.0)) * thin;
      ${MIXED}
    }`,
});

const place = new Matrix4();
const spot = new Vector3();
const turn = new Quaternion();
const spin = new Quaternion();
const size = new Vector3();
const HID = new Matrix4().makeScale(0, 0, 0);

export class Icicle {
  /** floor: what it stands on, in the world: the board, or something else that drape.js knows. */
  constructor(floor = BOARD) {
    Object.assign(this, { floor, army: 'ice', particles: 1, calm: false, on: false, time: null, warming: 0, unit: 1, times: SPIRE.full, long: 1, high: HIGH });
    this.group = new Group();
    this.group.name = 'icicle';
    const shape = spireGeometry();
    this.spire = new Group();
    this.far = new Mesh(shape, iceMaterial(true));
    this.near = new Mesh(shape, iceMaterial(false));
    this.far.renderOrder = 4;
    this.near.renderOrder = 5;
    this.spire.add(this.far, this.near);
    this.rime = new Mesh(floor.sheet(), rimeMaterial());
    this.rime.name = 'rime';
    this.rime.material.uniforms.uFrom.value = new Vector2();
    this.rime.material.uniforms.uWay.value = new Vector2(0, 1);
    this.rime.renderOrder = 3;
    this.shards = new InstancedMesh(shardGeometry(), iceMaterial(false, true), SHARDS);
    this.shards.instanceMatrix.setUsage(DynamicDrawUsage);
    this.shards.renderOrder = 6;
    this.motes = new Motes(520);
    this.motes.renderOrder = 8;
    // What flies is written in the world; the rest lies along the blow.
    this.along = new Group();
    this.along.add(this.spire, this.shards);
    this.group.add(this.rime, this.along, this.motes);
    this.group.traverse((o) => { o.frustumCulled = false; });
    this.stop();
  }

  /**
   * from: where the point tears the floor; to: the middle of the victim's square; tall: how tall the victim is;
   * unit: how large a square is here.
   */
  start({ from, to, tall = 1, times = SPIRE.full, unit = 1 }) {
    const way = to.clone().sub(from).setY(0);
    Object.assign(this, { times, unit, tall, on: true, warming: 0, long: way.length() / unit });
    way.normalize();
    this.group.position.set(0, 0, 0);
    this.along.position.copy(from).setY(0);
    this.along.rotation.set(0, Math.atan2(way.x, way.z), 0);
    this.along.scale.setScalar(unit);
    this.along.updateMatrixWorld(true);
    this.rime.position.y = 0.008;
    const { uniforms: r } = this.rime.material;
    r.uFrom.value.set(from.x, from.z);
    r.uWay.value.set(way.x, way.z);
    r.uUnit.value = unit;
    r.uLong.value = this.long;
    this.group.visible = true;
    this.spire.position.set(0, 0, this.long);
    for (const { material: { uniforms: u } } of [this.far, this.near, this.shards]) {
      u.uTall.value = tall;
      u.uFine.value = this.particles < 0.5 ? 0 : 1;
    }
    this.#shape();
    this.#fill();
    this.show(0);
  }

  /** How far from the middle its wall is, k of the way up. */
  wall(k) {
    return WIDE * girth(k);
  }

  /** The great pieces are the icicle itself, cut up; they come down close to it. The small ones fly. */
  #shape() {
    const random = seeded(61);
    const { long } = this;
    this.shards.count = LARGE + Math.round((SHARDS - LARGE) * Math.max(0.35, this.particles));
    this.bits = Array.from({ length: SHARDS }, (_, i) => {
      const large = i < LARGE;
      const k = large ? 0.05 + 0.86 * ((i + 0.5) / LARGE) ** 1.1 : ((i - LARGE + random()) / (SHARDS - LARGE)) ** 1.2 * 0.95;
      const a = i * 2.39996;
      const out = round(a);
      const king = out.z < -0.3; // what flies towards him stays short
      const wall = this.wall(k);
      const tall = large ? (0.50 + 0.95 * random() ** 1.6) * (0.55 + 0.75 * wall / WIDE) : 0.16 + 0.17 * random();
      const wide = large ? tall * (1.10 + 0.75 * random()) : tall * (1.1 + 0.6 * random());
      const at = out.clone().multiplyScalar(wall * (large ? 0.50 : 0.55 + 0.4 * random())).setY(k * HIGH);
      // Where it lies in the end, from the middle.
      const lands = large ? Math.min(king ? 0.95 : 1.40, Math.hypot(at.x, at.z) + 0.30 + 0.65 * random()) : Math.min(king ? 1.05 : 9, 0.8 + 1.9 * random());
      return {
        at: at.add(new Vector3(0, 0, long)), out, travel: lands - Math.hypot(at.x, at.z - long), up: large ? 0.5 * random() : 0.6 + 2.6 * random(), size: new Vector3(wide, tall, wide * (0.75 + 0.4 * random())),
        // The great ones begin upright, as they stood, and topple.
        lean: large ? 0 : random() * 6, axis: large ? new Vector3(out.z + 1.3 * (random() - 0.5), 0.5 * (random() - 0.5), -out.x + 1.3 * (random() - 0.5)).normalize() : new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(),
        spin: large ? 0.5 + 2.6 * random() ** 1.5 : (3 + 8 * random()) * (random() < 0.5 ? -1 : 1), late: large ? 0.10 * k + 0.05 * random() : 0.05 * random(), yaw: random() * 6, large,
      };
    });
    for (const bit of this.bits) {
      // How long it falls, from its height and its start upwards.
      const g = 9.5;
      bit.flight = (bit.up + Math.sqrt(bit.up ** 2 + 2 * g * Math.max(0.05, bit.at.y - 0.1))) / g;
      spot.copy(bit.at).addScaledVector(bit.out, bit.travel).applyMatrix4(this.along.matrixWorld);
      bit.floor = this.floor.ground(spot.x, spot.z) / this.unit;
    }
  }

  #fill() {
    const { motes, unit: u, long, times, along } = this;
    const random = seeded(83);
    const some = (w) => new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(2 * w);
    const world = (x, y, z) => new Vector3(x, y, z).applyMatrix4(along.matrixWorld);
    const { runs, grows, cracks, bursts } = times;
    const pace = times === SPIRE.full ? 1 : 0.55;
    motes.share = this.particles;
    motes.begin(u);
    for (let i = 0; i < 44; i++) { // the point tears the floor, and frost sprays up along the way
      const s = random() ** 1.5 * long;
      const soft = i % 4 === 0;
      motes.add(world(0.05 * (random() - 0.5), 0.02, s), { t: s / long * runs, life: (0.45 + 0.4 * random()) * pace, size: soft ? 0.36 : 0.032, soft: soft ? 1 : 0, v: some(0.9).setY(soft ? 0.5 : 1.4 + 2.4 * random()), fall: soft ? -0.2 : -5, color: 0xc4e6ff, power: soft ? 0.5 : 2.0, cover: soft ? 0.18 : 0 });
    }
    for (let i = 0; i < 120; i++) { // cold air is pushed outwards when it shoots up, low over the board
      const a = i * 2.39996;
      const out = round(a);
      const soft = i % 2 === 0;
      motes.add(world(out.x * WIDE * 0.95, 0.05 + (soft ? 0 : 1.6 * random()), long + out.z * WIDE * 0.95), { t: runs + 0.02 + 0.10 * random(), life: (soft ? 1.0 + 0.6 * random() : 0.6) * pace, size: soft ? 0.62 : 0.036, soft: soft ? 1 : 0, v: out.multiplyScalar(soft ? 3.0 + 2.4 * random() : 1.8 + 2.6 * random()).setY(soft ? 0.16 : 2.4 * random()), fall: soft ? 0 : -4, color: 0xbfe0ff, power: soft ? 0.5 : 2.0, cover: soft ? 0.18 : 0 });
    }
    for (let i = 0; i < 48; i++) { // it breathes cold while nothing moves
      const a = i * 2.39996;
      const k = 0.55 * random();
      const r = this.wall(k) + 0.03;
      motes.add(world(Math.sin(a) * r, 0.1 + k * HIGH, long + Math.cos(a) * r), { t: mix(runs + grows, bursts - 0.3 * pace, random()), life: 0.9 * pace, size: i % 3 ? 0.020 : 0.40, soft: i % 3 ? 0 : 1, v: new Vector3(Math.sin(a) * 0.2, -0.55, Math.cos(a) * 0.2), color: 0xb5d9ff, power: i % 3 ? 1.8 : 0.4, cover: i % 3 ? 0 : 0.10 });
    }
    for (let i = 0; i < 34; i++) { // splinters jump off
      const a = i * 2.39996;
      const k = 0.65 * random();
      motes.add(world(Math.sin(a) * this.wall(k), k * HIGH, long + Math.cos(a) * this.wall(k)), { t: mix(cracks, bursts, random()), life: 0.45 * pace, size: 0.036, v: round(a).multiplyScalar(1.3).add(some(0.5)), fall: -5, color: 0xe2f4ff, power: 2.2 });
    }
    for (let i = 0; i < 180; i++) { // and it bursts: glitter and ice dust from its whole height
      const a = i * 2.39996;
      const out = round(a);
      const k = (i * 0.7549) % 1;
      const soft = i % 4 === 0;
      const r = this.wall(k) * 0.7;
      motes.add(world(out.x * r, k * HIGH, long + out.z * r), { t: bursts + 0.05 * random(), life: (0.7 + 0.7 * random()) * pace, size: soft ? 0.85 : 0.030, soft: soft ? 1 : 0, v: out.multiplyScalar(1.2 + 3.4 * random()).setY(0.2 + 1.6 * random()), fall: soft ? -0.8 : -4.5, color: 0xcbe8ff, power: soft ? 0.5 : 2.3, cover: soft ? 0.17 : 0 });
    }
    for (let i = 0; i < 54; i++) { // the wave of frost
      const a = i * 2.39996;
      const out = round(a);
      motes.add(world(out.x * 0.9, 0.07, long + out.z * 0.9), { t: bursts + 0.04 * random(), life: (0.9 + 0.5 * random()) * pace, size: 0.75, soft: 1, v: out.multiplyScalar(5.0 + 3.6 * random()).setY(0.22), color: 0xc6e4ff, power: 0.5, cover: 0.20 });
    }
    motes.end();
  }

  /** How far it has grown, 0..1 and a little over: the victim is lifted with it. */
  grown(t) {
    const { runs, grows } = this.times;
    const s = t - runs;
    if (s <= 0) return 0;
    return s < grows ? 1.04 * (1 - (1 - s / grows) ** 2.2) : 1 + 0.04 * Math.exp(-(s - grows) * 16);
  }

  /** How strongly it shines on what stands round it, and from where: { at, power }, or null. */
  light(t) {
    const { runs, bursts, gone } = this.times;
    if (!this.on || t < runs || t > gone) return null;
    const k = (s, slow) => (s < 0 ? 0 : Math.exp(-s * slow));
    const power = 9 * k(t - runs, 7) + (t < bursts ? 2.6 * smooth((t - runs) / 0.3) : 0) + 9 * k(t - bursts, 5);
    return { at: new Vector3(0, 1.5, this.long - WIDE * 0.7).applyMatrix4(this.along.matrixWorld), power };
  }

  /** Everything at t seconds after the point tears the floor. */
  show(t) {
    if (!this.on) return;
    this.time = t;
    const { times, spire, far, near, rime, shards, motes, bits, long } = this;
    const { runs, cracks, bursts, gone } = times;
    const slow = times === SPIRE.full ? 1 : 0.5;
    const grown = this.grown(t);
    spire.visible = grown > 0 && t < bursts;
    for (const { material: { uniforms: u } } of [far, near]) {
      u.uGrow.value = Math.max(0.001, grown);
      // In three starts, as ice does.
      const c = (t - cracks) / (bursts - cracks);
      u.uCrack.value = c <= 0 ? 0 : 0.34 * smooth(c / 0.10) + 0.26 * smooth((c - 0.38) / 0.10) + 0.40 * smooth((c - 0.70) / 0.25);
      u.uLight.value = (this.calm ? 0.3 : 1) * (0.9 * Math.exp(-Math.max(0, t - runs) * 8) + 0.5 * smooth((c - 0.70) / 0.3));
    }
    const { uniforms: r } = rime.material;
    r.uRun.value = clamp01(t / runs) * (long + 0.2);
    r.uStar.value = smooth((t - runs * 0.8) / 0.22);
    r.uFade.value = 1 - smooth((t - bursts - 0.30 * (gone - bursts)) / (0.68 * (gone - bursts)));
    r.uWave.value = clamp01((t - bursts) / (0.85 * slow));
    rime.visible = t >= 0 && t < gone;

    const s0 = (t - bursts) / slow;
    shards.visible = s0 >= 0 && t < gone;
    if (shards.visible) {
      const life = (gone - bursts) / slow;
      for (let i = 0; i < shards.count; i++) {
        const bit = bits[i];
        const s = Math.max(0, s0 - bit.late);
        const k = Math.min(1, s / bit.flight);
        const lies = (bit.large ? 0.16 : 0.12) * bit.size.x + bit.floor;
        spot.copy(bit.at).addScaledVector(bit.out, bit.travel * k);
        spot.y = Math.max(lies, bit.at.y + bit.up * s - 4.75 * s * s);
        // The great ones hit the floor, jump once, and lie.
        const after = s - bit.flight;
        if (bit.large && after > 0 && after < 0.22) spot.y += 0.10 * Math.sin(after / 0.22 * Math.PI);
        turn.setFromAxisAngle(bit.axis, bit.lean + bit.spin * k).multiply(spin.setFromAxisAngle(UP, bit.yaw));
        // Then it melts away.
        size.copy(bit.size).multiplyScalar(1 - smooth((s0 - life * (bit.large ? 0.66 : 0.50)) / (life * 0.32)));
        // Its middle is where it turns.
        spot.addScaledVector(UP.clone().applyQuaternion(turn), -size.y * 0.5);
        spot.y = Math.max(bit.floor - 0.05, spot.y);
        shards.setMatrixAt(i, size.x > 1e-4 ? place.compose(spot, turn, size) : HID);
      }
      shards.instanceMatrix.needsUpdate = true;
    }
    motes.show(t);
    this.group.visible = t < gone + 0.4;
  }

  warm() {
    if (this.on) return;
    this.group.visible = true;
    this.group.traverse((o) => { o.visible = true; });
    this.group.position.set(0, -60, 0);
    this.warming = 3;
  }

  update() {
    if (!this.warming || this.on) return;
    if (--this.warming === 0) this.stop();
  }

  stop() {
    this.on = false;
    this.warming = 0;
    this.time = null;
    this.group.visible = false;
    this.group.position.set(0, 0, 0);
  }

  resize(pixels) {
    this.motes.resize(pixels);
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
  }
}
