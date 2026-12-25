// The ice king's blow: frost races over the floor to the victim and a great icicle shoots up round it,
// clear enough to see it inside. Then silence, cracks, and all of it bursts. Everything follows from the
// time alone, so any moment can be shown, and nothing is left when it stops.
import {
  BackSide, BufferAttribute, BufferGeometry, DynamicDrawUsage, FrontSide, Group, InstancedMesh, Matrix4, Mesh, OctahedronGeometry, PlaneGeometry, Quaternion, ShaderMaterial, Vector3,
} from 'three';
import { seeded } from '../duel/noise.js';
import { clamp01, mix, smooth } from '../duel/tracks.js';
import { BOTH, MIXED, Motes, NOISE } from './glsl.js';

/** Seconds after the point tears the floor: the frost arrives, the icicle stands, it cracks, it bursts, all is gone. */
export const SPIRE = {
  full: { runs: 0.10, grows: 0.13, cracks: 1.02, bursts: 1.50, gone: 2.55 },
  fast: { runs: 0.05, grows: 0.08, cracks: 0.38, bursts: 0.56, gone: 1.08 },
};
/** How it fits round each piece, in squares: wide at the foot, nearly straight up to `knee`, then a point at `high`. */
export const FIT = {
  p: { wide: 0.48, knee: 0.80, high: 1.90 }, n: { wide: 0.58, knee: 1.12, high: 2.25 }, b: { wide: 0.58, knee: 1.42, high: 2.40 },
  r: { wide: 0.60, knee: 1.46, high: 2.45 }, q: { wide: 0.56, knee: 1.46, high: 2.45 }, k: { wide: 0.57, knee: 1.52, high: 2.50 },
};
/** Where the knee is in the written shape, which is 1 high. */
const KNEE = 0.40;
const SHARDS = 96;
const SIDES = 9;

/** How thick it is k of the way up: nearly straight as high as the victim, then a point. */
const girth = (k) => (k < KNEE ? 1 - 0.09 * k / KNEE : 0.91 * ((1 - k) / (1 - KNEE)) ** 0.92);

/** One great spire, 1 wide and 1 high, with a crown of small ones leaning out round its foot. */
function spireGeometry() {
  const random = seeded(23);
  const corners = [];
  const face = (...points) => { for (const p of points) corners.push(p.x, p.y, p.z); };
  const spike = (base, along, wide, high, sides, levels, shape) => {
    const x = new Vector3().crossVectors(Math.abs(along.y) > 0.9 ? new Vector3(1, 0, 0) : UP, along).normalize();
    const z = new Vector3().crossVectors(along, x);
    const edge = Array.from({ length: sides }, () => 0.80 + 0.32 * random());
    const rings = levels.map((k, i) => Array.from({ length: sides }, (_, s) => {
      const a = ((s + 0.35 * Math.sin(i * 1.7)) / sides) * Math.PI * 2;
      const r = wide * shape(k) * edge[s] * (0.94 + 0.12 * random());
      return base.clone().addScaledVector(along, high * (k + (i && k < 1 ? 0.060 * (random() - 0.5) : 0))).addScaledVector(x, Math.cos(a) * r).addScaledVector(z, -Math.sin(a) * r);
    }));
    for (let i = 0; i + 1 < rings.length; i++) for (let s = 0; s < sides; s++) {
      const [a, b, c, d] = [rings[i][s], rings[i][(s + 1) % sides], rings[i + 1][s], rings[i + 1][(s + 1) % sides]];
      if (random() < 0.5) { face(a, b, c); face(b, d, c); } else { face(a, b, d); face(a, d, c); }
    }
  };
  spike(new Vector3(0, -0.01, 0), UP, 0.93, 1, SIDES, [0, 0.12, 0.30, 0.52, 0.68, 0.82, 0.92, 1], girth);
  // Lesser ones lean on it at different heights, so it never looks turned on a lathe.
  for (const [a, tall, thick] of [[0.5, 0.60, 0.22], [2.2, 0.42, 0.20], [3.5, 0.70, 0.20], [5.1, 0.50, 0.24]]) {
    const out = new Vector3(Math.cos(a), 0, Math.sin(a));
    spike(out.clone().multiplyScalar(0.80).setY(-0.02), UP.clone().multiplyScalar(6).addScaledVector(out, -0.5).normalize(), thick, tall, 6, [0, 0.4, 0.75, 1], (k) => (k < 0.4 ? 1 - 0.2 * k : 0.92 * (1 - k) / 0.6));
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3 * random();
    const out = new Vector3(Math.cos(a), 0, Math.sin(a));
    spike(out.clone().multiplyScalar(0.80).setY(-0.02), UP.clone().multiplyScalar(4.2).add(out).normalize(), 0.13 + 0.07 * random(), 0.13 + 0.17 * random(), 5, [0, 0.55, 1], (k) => 1 - k ** 1.2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
  g.computeVertexNormals();
  return g;
}

/** Clear ice. back: the far walls, seen through the near ones. */
const iceMaterial = (back, loose = false) => new ShaderMaterial({
  ...BOTH, side: back ? BackSide : FrontSide,
  uniforms: { uTime: { value: 0 }, uUnit: { value: 1 }, uGrow: { value: 1 }, uKnee: { value: 0.4 }, uCrack: { value: 0 }, uFade: { value: 1 } },
  vertexShader: `uniform float uGrow, uKnee; varying vec3 vN, vAt, vOwn;
    void main() {
      vec4 own = vec4(position, 1.0);
      ${loose ? 'own = instanceMatrix * own;' : `own.y = own.y < ${KNEE} ? own.y * uKnee / ${KNEE} : mix(uKnee, 1.0, (own.y - ${KNEE}) / (1.0 - ${KNEE})); own.y *= uGrow; own.xz *= 0.35 + 0.65 * uGrow;`}
      vec3 n = ${loose ? 'mat3(instanceMatrix) * normal' : 'normal'};
      vOwn = position; vN = normalize(transpose(inverse(mat3(modelMatrix))) * n);
      vec4 at = modelMatrix * own; vAt = at.xyz;
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: `uniform float uTime, uCrack, uFade, uUnit; varying vec3 vN, vAt, vOwn; ${NOISE}
    void main() {
      vec3 at = vAt / uUnit; // so that it looks the same at any size
      vec3 n = normalize(vN) * ${back ? '-1.0' : '1.0'}, eye = normalize(cameraPosition - vAt), sun = normalize(vec3(-0.4, 0.75, 0.55));
      // Uneven inside, so the light never lies flat on a facet.
      vec3 uneven = vec3(noise(at * 7.0), noise(at * 7.0 + 9.0), noise(at * 7.0 + 21.0)) - 0.5;
      n = normalize(n + uneven * 0.30);
      float edge = pow(1.0 - abs(dot(n, eye)), 2.0);
      float streak = smoothstep(0.58, 0.90, noise(vec3(at.xz * 26.0, at.y * 2.4))) * 0.5 + smoothstep(0.70, 0.95, noise(at * 15.0)) * 0.45;
      float glint = pow(max(0.0, dot(reflect(-eye, n), sun)), 34.0) + 0.35 * pow(max(0.0, dot(reflect(-eye, n), normalize(vec3(0.7, 0.35, -0.4)))), 20.0);
      float a = ${loose ? '0.42 + 0.45 * edge' : back ? '0.05 + 0.32 * edge' : '0.055 + 0.60 * edge'} + 0.13 * streak;
      vec3 c = mix(vec3(0.045, 0.17, 0.36), vec3(0.62, 0.86, 1.0), clamp(edge * 0.9 + streak * 0.5, 0.0, 1.0)) * a + vec3(0.8, 0.94, 1.0) * glint * ${back ? '0.25' : '0.85'};
      ${loose || back ? '' : `// Frost thickens at the foot; cracks run from the foot upwards.
      float foot = (1.0 - smoothstep(0.0, 0.30, vOwn.y)) * (0.30 + 0.4 * noise(at * 18.0));
      c += vec3(0.62, 0.80, 0.95) * foot * 0.55; a += foot * 0.55;
      float reach = smoothstep(vOwn.y - 0.12, vOwn.y + 0.02, uCrack * 1.15);
      float l1 = abs(noise(at * vec3(5.2, 3.6, 5.2)) - 0.5), l2 = abs(noise(at * vec3(10.0, 7.5, 10.0) + 4.0) - 0.5);
      float line = (1.0 - smoothstep(0.004, 0.016, l1)) + 0.6 * (1.0 - smoothstep(0.006, 0.022, l2)) * smoothstep(0.4, 1.0, uCrack);
      c += vec3(0.88, 0.97, 1.0) * line * reach * step(0.001, uCrack) * 0.95; a += line * reach * step(0.001, uCrack) * 0.8;`}
      gl_FragColor = vec4(c, clamp(a, 0.0, 1.0)) * uFade;
      ${MIXED}
    }`,
});

/** Rime on the floor: a track of needles to the victim, then a star of them round it. */
const rimeMaterial = () => new ShaderMaterial({
  ...BOTH,
  uniforms: { uLong: { value: 1 }, uRun: { value: 0 }, uStar: { value: 0 }, uFade: { value: 1 } },
  vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float uLong, uRun, uStar, uFade; varying vec2 vAt; ${NOISE}
    void main() {
      float s = vAt.y;
      float n = noise(vec3(vAt * 26.0, 1.0)) * 0.6 + noise(vec3(vAt * 70.0, 5.0)) * 0.4;
      // Needles that lean forward on both sides of the track.
      float needle = abs(fract((s - abs(vAt.x) * 1.5) * 13.0) - 0.5) * 2.0;
      float wide = 0.17 * (0.55 + 0.45 * needle) * smoothstep(-0.08, 0.10, s) * (1.0 - smoothstep(uRun - 0.15, uRun, s));
      float track = (1.0 - smoothstep(wide * 0.45, wide + 0.001, abs(vAt.x) + 0.05 * (n - 0.5))) * step(0.004, wide) * step(s, uLong);
      vec2 m = vAt - vec2(0.0, uLong);
      float far = length(m), a = atan(m.x, m.y);
      float ray = abs(fract(a * 2.5465 + 0.12 * sin(far * 9.0)) - 0.5) * 2.0;
      float out1 = uStar * (0.44 + 0.27 * ray * ray + 0.10 * (n - 0.5));
      float star = (1.0 - smoothstep(out1 * 0.70, out1 + 0.001, far)) * step(0.01, uStar);
      float k = clamp(max(track, star), 0.0, 1.0) * uFade;
      k *= smoothstep(1.0 - uFade, 1.25 - uFade, n + 0.25);
      gl_FragColor = vec4(vec3(0.60, 0.80, 0.96) * (0.45 + 0.65 * n) * k * 0.85, k * 0.62);
      ${MIXED}
    }`,
});

const UP = new Vector3(0, 1, 0);
const place = new Matrix4();
const spot = new Vector3();
const turn = new Quaternion();
const size = new Vector3();
const HID = new Matrix4().makeScale(0, 0, 0);

export class Icicle {
  constructor() {
    Object.assign(this, { army: 'ice', particles: 1, on: false, time: null, warming: 0, unit: 1, times: SPIRE.full, long: 0.6, ...FIT.k });
    this.group = new Group();
    this.group.name = 'icicle';
    const shape = spireGeometry();
    this.spire = new Group();
    this.far = new Mesh(shape, iceMaterial(true));
    this.near = new Mesh(shape, iceMaterial(false));
    this.far.renderOrder = 4;
    this.near.renderOrder = 5;
    this.spire.add(this.far, this.near);
    this.rime = new Mesh(new PlaneGeometry(1.9, 2.7).rotateX(-Math.PI / 2).translate(0, 0, 0.80), rimeMaterial());
    this.rime.position.y = 0.008;
    this.rime.renderOrder = 3;
    this.shards = new InstancedMesh(new OctahedronGeometry(1, 0), iceMaterial(false, true), SHARDS);
    this.shards.instanceMatrix.setUsage(DynamicDrawUsage);
    this.shards.renderOrder = 6;
    this.motes = new Motes(300);
    this.motes.renderOrder = 8;
    // What flies is written in the world; the rest lies along the blow.
    this.along = new Group();
    this.along.add(this.rime, this.spire, this.shards);
    this.group.add(this.along, this.motes);
    this.group.traverse((o) => { o.frustumCulled = false; });
    this.stop();
  }

  /** from: where the point tears the floor; to: the middle of the victim's square; fit: one of FIT. */
  start({ from, to, fit = FIT.k, times = SPIRE.full, unit = 1 }) {
    const way = to.clone().sub(from).setY(0);
    const { high, wide, knee } = fit;
    Object.assign(this, { times, unit, ...fit, on: true, warming: 0, long: way.length() / unit });
    this.group.position.set(0, 0, 0);
    this.along.position.copy(from).setY(0);
    this.along.rotation.set(0, Math.atan2(way.x, way.z), 0);
    this.along.scale.setScalar(unit);
    this.along.updateMatrixWorld(true);
    this.group.visible = true;
    this.spire.position.set(0, 0, this.long);
    this.spire.scale.set(wide, high, wide);
    for (const { material } of [this.far, this.near]) material.uniforms.uKnee.value = knee / high;
    for (const { material } of [this.far, this.near, this.shards]) material.uniforms.uUnit.value = unit;
    this.#shape();
    this.#fill();
    this.show(0);
  }

  /** How far from the middle its wall is, k of the way up. */
  wall(k) {
    const at = this.knee / this.high;
    return this.wide * girth(k < at ? k * KNEE / at : KNEE + (k - at) / (1 - at) * (1 - KNEE));
  }

  /** Every shard begins on or in the icicle, and flies out from its middle. */
  #shape() {
    const random = seeded(61);
    const { high, long } = this;
    const drawn = Math.round(SHARDS * Math.max(0.4, this.particles));
    this.shards.count = drawn;
    this.bits = Array.from({ length: SHARDS }, (_, i) => {
      const k = ((i + random()) / SHARDS) ** 1.15 * 0.95;
      const a = i * 2.39996;
      const out = new Vector3(Math.cos(a), 0, Math.sin(a));
      const large = i % 3 === 0;
      const tall = (large ? 0.17 : 0.085) * (0.7 + 0.7 * random());
      return {
        at: out.clone().multiplyScalar(this.wall(k) * (0.55 + 0.4 * random())).add(new Vector3(0, k * high, long)),
        v: out.clone().multiplyScalar(0.55 + 1.45 * random()).setY(0.5 + 1.5 * random() - 0.4 * k), size: new Vector3(tall * (0.22 + 0.16 * random()), tall, tall * (0.20 + 0.14 * random())),
        axis: new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), spin: (3 + 8 * random()) * (random() < 0.5 ? -1 : 1), from: random() * 6, late: 0.05 * random(),
      };
    });
  }

  #fill() {
    const { motes, unit: u, long, high, wide, times, along } = this;
    const random = seeded(83);
    const some = (w) => new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(2 * w);
    const world = (x, y, z) => new Vector3(x, y, z).applyMatrix4(along.matrixWorld);
    const { runs, grows, cracks, bursts } = times;
    const pace = times === SPIRE.full ? 1 : 0.55;
    motes.share = this.particles;
    motes.begin(u);
    for (let i = 0; i < 40; i++) { // the point tears the floor, and frost sprays up along the way
      const s = random() ** 1.5 * long;
      const soft = i % 4 === 0;
      motes.add(world(0.05 * (random() - 0.5), 0.02, s), { t: s / long * runs, life: (0.45 + 0.4 * random()) * pace, size: soft ? 0.26 : 0.026, soft: soft ? 1 : 0, v: some(0.7).setY(soft ? 0.4 : 1.0 + 1.8 * random()), fall: soft ? -0.2 : -5, color: 0xc4e6ff, power: soft ? 0.5 : 2.0, cover: soft ? 0.18 : 0 });
    }
    for (let i = 0; i < 70; i++) { // cold air is pushed outwards when it shoots up
      const a = i * 2.39996;
      const out = new Vector3(Math.sin(a), 0, Math.cos(a));
      const soft = i % 2 === 0;
      motes.add(world(out.x * wide * 0.9, 0.04 + (soft ? 0 : 0.5 * random()), long + out.z * wide * 0.9), { t: runs + 0.02 + 0.06 * random(), life: (soft ? 0.9 + 0.5 * random() : 0.5) * pace, size: soft ? 0.34 : 0.030, soft: soft ? 1 : 0, v: out.multiplyScalar(soft ? 1.3 + random() : 1.4 + 1.6 * random()).setY(soft ? 0.10 : 1.4 * random()), fall: soft ? 0 : -4, color: 0xbfe0ff, power: soft ? 0.5 : 2.0, cover: soft ? 0.20 : 0 });
    }
    for (let i = 0; i < 36; i++) { // it breathes cold while nothing moves
      const a = i * 2.39996;
      motes.add(world(Math.sin(a) * wide, 0.1 + 0.7 * high * random(), long + Math.cos(a) * wide), { t: mix(runs + grows, bursts - 0.3 * pace, random()), life: 0.9 * pace, size: i % 3 ? 0.016 : 0.24, soft: i % 3 ? 0 : 1, v: new Vector3(Math.sin(a) * 0.12, -0.40, Math.cos(a) * 0.12), color: 0xb5d9ff, power: i % 3 ? 1.8 : 0.4, cover: i % 3 ? 0 : 0.10 });
    }
    for (let i = 0; i < 18; i++) motes.add(world(some(wide).x, high * 0.6 * random(), long + some(wide).z), { t: mix(cracks, bursts, random()), life: 0.4 * pace, size: 0.028, v: some(0.8), fall: -4, color: 0xe2f4ff, power: 2.2 }); // splinters jump off
    for (let i = 0; i < 120; i++) { // and it bursts: glitter and ice dust
      const a = i * 2.39996;
      const out = new Vector3(Math.sin(a), 0, Math.cos(a));
      const k = (i * 0.7549) % 1;
      const soft = i % 4 === 0;
      motes.add(world(out.x * this.wall(k) * 0.7, k * high, long + out.z * this.wall(k) * 0.7), { t: bursts + 0.04 * random(), life: (0.6 + 0.6 * random()) * pace, size: soft ? 0.42 : 0.022, soft: soft ? 1 : 0, v: out.multiplyScalar(0.8 + 2.2 * random()).setY(0.2 + 1.2 * random()), fall: soft ? -0.4 : -4.5, color: 0xcbe8ff, power: soft ? 0.5 : 2.3, cover: soft ? 0.20 : 0 });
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

  /** Everything at t seconds after the point tears the floor. */
  show(t) {
    if (!this.on) return;
    this.time = t;
    const { times, spire, far, near, rime, shards, motes, bits, long } = this;
    const { runs, cracks, bursts, gone } = times;
    const grown = this.grown(t);
    spire.visible = grown > 0 && t < bursts;
    for (const { material: { uniforms: u } } of [far, near]) {
      u.uTime.value = t;
      u.uGrow.value = Math.max(0.001, grown);
      // In two starts, as ice does.
      const c = (t - cracks) / (bursts - cracks);
      u.uCrack.value = c <= 0 ? 0 : 0.42 * smooth(c / 0.12) + 0.58 * smooth((c - 0.55) / 0.35);
    }
    const { uniforms: r } = rime.material;
    r.uLong.value = long;
    r.uRun.value = clamp01(t / runs) * (long + 0.2);
    r.uStar.value = smooth((t - runs * 0.8) / 0.22);
    r.uFade.value = 1 - smooth((t - bursts - 0.25 * (gone - bursts)) / (0.72 * (gone - bursts)));
    rime.visible = t >= 0 && t < gone;

    const s0 = t - bursts;
    shards.visible = s0 >= 0 && t < gone;
    if (shards.visible) {
      const life = gone - bursts;
      for (let i = 0; i < shards.count; i++) {
        const bit = bits[i];
        const s = s0 - bit.late;
        const flown = (1 - Math.exp(-1.6 * Math.max(0, s))) / 1.6;
        spot.copy(bit.at).addScaledVector(bit.v, flown);
        const fall = 3.6 * Math.max(0, s) ** 2;
        const lies = bit.size.x * 0.8;
        const y = spot.y - fall;
        spot.y = Math.max(lies, y);
        // On the floor it stops turning and melts away.
        turn.setFromAxisAngle(bit.axis, bit.from + bit.spin * Math.min(Math.max(0, s), Math.sqrt(Math.max(0, y + fall - lies) / 3.6)));
        size.copy(bit.size).multiplyScalar(1 - smooth((s0 - life * 0.45) / (life * 0.55)));
        shards.setMatrixAt(i, size.x > 0 ? place.compose(spot, turn, size) : HID);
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
