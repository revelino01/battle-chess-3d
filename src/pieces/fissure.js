// The volcano king's blow: the ground splits from his sword to the victim, lava wells up in the split and
// bursts out under it, then the crack closes and cools until nothing is left. The board itself is never
// touched: the split is a flat sheet just above it, and its shader looks down into a trench that is not
// there. As with the meteor, everything follows from the time alone.
import {
  Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion,
  ShaderMaterial, Vector3,
} from 'three';
import { seeded } from '../duel/noise.js';
import { clamp01, mix, smooth } from '../duel/tracks.js';
import { BOTH, MIXED, Motes, NOISE } from './glsl.js';

/** Seconds after the blow: the split has run to the victim, lava bursts out, falls back, the crack closes, has cooled. */
export const SPLIT = {
  full: { runs: 0.34, opens: 0.62, bursts: 0.76, falls: 1.36, shuts: [1.46, 1.98], gone: 2.55 },
  fast: { runs: 0.13, opens: 0.22, bursts: 0.27, falls: 0.54, shuts: [0.60, 0.85], gone: 1.06 },
};
/** How wide the mouth under the victim is, in squares. It stays inside the square. */
export const MOUTH = 0.42;
const SLABS = 30;

/** Where the split runs: the same jagged line in the shader and here. s: squares from the sword. */
const tri = (x) => Math.abs(x - Math.floor(x) - 0.5) * 4 - 1;
export const jag = (s) => (0.075 * tri(s * 2.1 + 0.3) + 0.035 * tri(s * 5.7)) * smooth(s / 0.12);

const crackMaterial = () => new ShaderMaterial({
  ...BOTH,
  uniforms: { uTime: { value: 0 }, uLong: { value: 1 }, uRun: { value: 0 }, uOpen: { value: 0 }, uMouth: { value: 0 }, uLava: { value: 0.4 }, uHeat: { value: 0 }, uMark: { value: 0 } },
  vertexShader: `varying vec2 vAt; varying vec3 vEye;
    void main() {
      vAt = position.xz; vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `uniform float uTime, uLong, uRun, uOpen, uMouth, uLava, uHeat, uMark; varying vec2 vAt; varying vec3 vEye; ${NOISE}
    float tri(float x) { return abs(fract(x) - 0.5) * 4.0 - 1.0; }
    float middle(float s) { return (0.075 * tri(s * 2.1 + 0.3) + 0.035 * tri(s * 5.7)) * smoothstep(0.0, 0.12, s); }
    // One side crack: from a place on the split, going out and a little on.
    float branch(vec2 p, float s, vec2 way, float len) {
      if (uRun < s) return -1.0;
      vec2 d = p - vec2(middle(s), s);
      float k = clamp(dot(d, way), 0.0, len * clamp((uRun - s) * 3.0, 0.0, 1.0));
      d -= way * k; d += vec2(way.y, -way.x) * 0.018 * tri(k * 9.0 + s * 3.0);
      return 0.026 * uOpen * (1.0 - k / (len + 0.02)) - length(d);
    }
    // Above 0 inside the split; how far below 0 is how far from its edge.
    float split(vec2 p) {
      float s = p.y, there = (1.0 - smoothstep(uRun - 0.16, uRun, s)) * smoothstep(-0.13, 0.05, s);
      float wide = (0.062 + 0.018 * tri(s * 7.3) + 0.030 * smoothstep(0.0, uLong, s)) * (1.0 - smoothstep(uLong + 0.12, uLong + 0.46, s)) * uOpen * there;
      float f = wide - abs(p.x - middle(s)) - 0.05 * (1.0 - there) - 0.2 * smoothstep(uLong + 0.40, uLong + 0.47, s);
      vec2 m = p - vec2(0.0, uLong);
      float a = atan(m.x, m.y);
      f = max(f, (${MOUTH.toFixed(2)} * (0.80 + 0.13 * tri(a * 0.9549 + 0.2) + 0.07 * tri(a * 2.2282))) * uMouth - length(m) - 0.03 * (1.0 - uMouth));
      f = max(f, branch(p, 0.14, vec2(0.85, 0.53), 0.30)); f = max(f, branch(p, 0.30, vec2(-0.90, 0.44), 0.36));
      f = max(f, branch(p, uLong - 0.05, vec2(0.92, 0.39), 0.40)); f = max(f, branch(p, uLong + 0.05, vec2(-0.80, 0.60), 0.38));
      f = max(f, branch(p, 0.02, vec2(-0.75, -0.66), 0.20)); f = max(f, branch(p, 0.04, vec2(0.80, -0.60), 0.17));
      return f;
    }
    vec3 lava(vec2 p, float level) {
      float n = noise(vec3(p * 5.0 + vec2(0.0, uTime * 0.35), uTime * 0.7)) * 0.6 + noise(vec3(p * 13.0, uTime * 1.3)) * 0.4;
      return mix(vec3(0.36, 0.022, 0.002), vec3(2.0, 0.74, 0.13), smoothstep(0.30, 0.68, n)) * uHeat;
    }
    void main() {
      float f = split(vAt), sharp = max(fwidth(f), 0.0015);
      float inside = smoothstep(-sharp, sharp, f) * step(0.001, uOpen);
      vec3 c = vec3(0.0); float cover = 0.0;
      if (inside > 0.0) {
        vec3 way = normalize(vEye); vec2 slide = -way.xz / max(0.18, way.y);
        float deep = uLava; bool wall = false; vec2 q = vAt;
        for (int i = 1; i <= 12; i++) {
          float h = float(i) / 12.0 * 0.52;
          if (h > uLava) break;
          q = vAt + slide * h;
          if (split(q) < 0.02 * h) { deep = h; wall = true; break; }
        }
        if (wall) {
          float rock = noise(vec3(q * 24.0, deep * 30.0)) * 0.6 + noise(vec3(q * 60.0, deep * 14.0)) * 0.4;
          vec3 stone = vec3(0.085, 0.062, 0.055) * (0.4 + rock) * (1.0 - deep);
          c = stone + vec3(1.15, 0.23, 0.02) * exp((deep - uLava) * 9.0) * uHeat * (0.5 + rock * 0.8);
        } else c = lava(vAt + slide * uLava, uLava);
        c += vec3(0.5, 0.10, 0.01) * uHeat * exp(-f * 55.0); // the edge glows
        cover = 1.0;
      }
      // The stone round it is hot, and scorched.
      float near = exp(min(f, 0.0) * 26.0) * (1.0 - inside);
      float grain = 0.55 + 0.6 * noise(vec3(vAt * 21.0, 2.0));
      c = c * inside + vec3(0.95, 0.20, 0.02) * near * near * uHeat * 0.55 * grain;
      cover = max(cover * inside, 0.72 * exp(min(f, 0.0) * 15.0) * uMark * grain * (1.0 - inside));
      gl_FragColor = vec4(c, clamp(cover, 0.0, 1.0));
      ${MIXED}
    }`,
});

/** The lava that bursts out: a ragged wall of it round the victim, torn into tongues as it falls. */
const burstMaterial = () => new ShaderMaterial({
  ...BOTH, side: DoubleSide,
  uniforms: { uTime: { value: 0 }, uHigh: { value: 0 }, uTorn: { value: 0 } },
  vertexShader: `uniform float uTime, uHigh; varying vec3 vOwn; varying float vK, vFace; ${NOISE}
    void main() {
      float k = position.y, a = atan(position.x, position.z);
      vec2 round = vec2(sin(a), cos(a));
      float tongue = 0.25 + 1.25 * noise(vec3(round * 2.6, 4.0 + uTime * 1.6));
      float r = 0.36 - 0.24 * smoothstep(0.0, 0.45, k) + 0.26 * k * k + 0.20 * (noise(vec3(round * 2.2, k * 2.6 - uTime * 4.0)) - 0.5);
      vK = k; vOwn = vec3(round * 1.2, k * uHigh);
      vec4 at = modelMatrix * vec4(round.x * r, k * uHigh * tongue, round.y * r, 1.0);
      vFace = abs(dot(normalize(mat3(modelMatrix) * vec3(round.x, 0.0, round.y)), normalize(cameraPosition - at.xyz)));
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: `uniform float uTime, uHigh, uTorn; varying vec3 vOwn; varying float vK, vFace; ${NOISE}
    void main() {
      vec3 p = vec3(vOwn.xy * 2.6, vOwn.z * 3.4 - uTime * 4.6);
      float n = noise(p) * 0.6 + noise(p * 2.7) * 0.4;
      float full = smoothstep(uTorn - 0.10, uTorn + 0.10, n + 0.25 * (1.0 - vK)) * (1.0 - smoothstep(0.62, 1.0, vK + 0.7 * (n - 0.5)));
      full *= smoothstep(0.02, 0.62, vFace + 0.5 * (n - 0.5)); // no hard edge at the sides
      vec3 c = mix(vec3(0.50, 0.030, 0.003), vec3(1.55, 0.50, 0.07), smoothstep(0.42, 0.78, n + 0.20 * (1.0 - vK)));
      gl_FragColor = vec4(c * full, 0.80 * full);
      ${MIXED}
    }`,
});

/** A broken piece of floor: flat on top, uneven round the side. */
function slabGeometry() {
  const g = new CylinderGeometry(1, 0.8, 1, 6, 1).toNonIndexed();
  const at = g.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const a = Math.round((Math.atan2(at.getZ(i), at.getX(i)) / Math.PI) * 3);
    const r = Math.hypot(at.getX(i), at.getZ(i)) > 0.1 ? 0.75 + 0.4 * Math.abs(Math.sin(a * 2.1 + 1)) : 1;
    at.setXYZ(i, at.getX(i) * r, at.getY(i), at.getZ(i) * r * 0.72);
  }
  g.computeVertexNormals();
  return g;
}

const place = new Matrix4();
const spot = new Vector3();
const turn = new Quaternion();
const size = new Vector3();
const euler = new Euler();
const yaw = new Quaternion();
const axis = new Vector3();
const V = (x, y, z) => new Vector3(x, y, z);

export class Fissure {
  constructor() {
    Object.assign(this, { army: 'volcano', particles: 1, on: false, time: null, warming: 0, unit: 1, times: SPLIT.full, long: 0.6 });
    this.group = new Group();
    this.group.name = 'fissure';
    this.crack = new Mesh(new PlaneGeometry(1.3, 2.4).rotateX(-Math.PI / 2).translate(0, 0, 0.62), crackMaterial());
    this.crack.position.y = 0.007;
    this.crack.renderOrder = 3;
    this.burst = new Mesh(new CylinderGeometry(1, 1, 1, 32, 14, true).translate(0, 0.5, 0), burstMaterial());
    this.burst.renderOrder = 7;
    this.slabs = new InstancedMesh(slabGeometry(), new MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, flatShading: true }), SLABS);
    this.slabs.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < SLABS; i++) this.slabs.setColorAt(i, new Color(1, 1, 1));
    this.motes = new Motes(420);
    this.motes.renderOrder = 8;
    // What flies is written in the world; the rest lies along the blow.
    this.along = new Group();
    this.along.add(this.crack, this.burst, this.slabs);
    this.group.add(this.along, this.motes);
    this.group.traverse((o) => { o.frustumCulled = false; });
    this.stop();
  }

  /**
   * from: where the sword goes in; to: the middle of the victim's square; tall: how tall it is;
   * times: SPLIT.full or .fast; unit: how large a square is here; tiles(at): the colour of the floor.
   */
  start({ from, to, tall = 1, times = SPLIT.full, unit = 1, tiles = null }) {
    const way = to.clone().sub(from).setY(0);
    Object.assign(this, { times, unit, tall, on: true, warming: 0, long: way.length() / unit });
    this.group.position.set(0, 0, 0);
    this.along.position.copy(from).setY(0);
    this.along.rotation.set(0, Math.atan2(way.x, way.z), 0);
    this.along.scale.setScalar(unit);
    this.along.updateMatrixWorld(true);
    this.group.visible = true;
    this.burst.position.set(0, 0, this.long);
    this.#shape(tiles);
    this.#fill();
    this.show(0);
  }

  /** Where the split is, in the world, s squares from the sword. */
  point(s) {
    return V(jag(s), 0, s).applyMatrix4(this.along.matrixWorld);
  }

  #shape(tiles) {
    const random = seeded(57);
    const { long, times, slabs } = this;
    this.bits = Array.from({ length: SLABS }, (_, i) => {
      const round = i >= 14; // the later ones lie round the mouth
      let at; let out; let when;
      if (round) {
        const a = (i - 14) / (SLABS - 14) * Math.PI * 2 + 0.25 * random();
        out = V(Math.sin(a), 0, Math.cos(a));
        at = V(0, 0, long).addScaledVector(out, MOUTH * (0.97 + 0.10 * random()));
        when = mix(times.runs, times.opens, 0.3 + 0.6 * random());
      } else {
        const s = (Math.floor(i / 2) + 0.3 + 0.5 * random()) / 7 * Math.max(0.1, long - MOUTH * 0.85);
        const side = i % 2 ? 1 : -1;
        out = V(side, 0, 0.2);
        at = V(jag(s) + side * (0.085 + 0.03 * random()), 0, s);
        when = s / (long + 0.4) * times.runs;
      }
      const wide = (round ? 0.090 : 0.065) * (0.55 + 0.8 * random());
      const tint = tiles ? new Color(tiles(at.clone().applyMatrix4(this.along.matrixWorld))) : new Color(0x4a423e);
      slabs.setColorAt(i, tint.multiplyScalar(0.75 + 0.35 * random()));
      return { at, out, when, wide, thick: 0.030 + 0.022 * random(), tip: (round ? 0.55 : 0.38) + 0.35 * random(), yaw: random() * 6.28, up: round ? 0.035 : 0.022 };
    });
    slabs.instanceColor.needsUpdate = true;
  }

  #fill() {
    const { motes, unit: u, long, tall, times, along } = this;
    const random = seeded(91);
    const some = (w) => V(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(2 * w);
    const world = (v) => v.applyMatrix4(along.matrixWorld);
    const { runs, bursts, falls, shuts } = times;
    const pace = times === SPLIT.full ? 1 : 0.55;
    motes.share = this.particles;
    motes.begin(u);
    for (let i = 0; i < 34; i++) { // the blow itself: dust rolls out over the floor, stones and sparks fly
      const a = i * 2.39996;
      const out = V(Math.sin(a), 0, Math.cos(a));
      const soft = i % 3 !== 2;
      motes.add(world(V(0, 0.03, 0).addScaledVector(out, 0.06)), soft
        ? { t: 0, life: (0.8 + 0.5 * random()) * pace, size: 0.34 + 0.2 * random(), soft: 1, v: out.multiplyScalar(1.6 + 1.6 * random()).setY(0.15 + 0.35 * random()), color: 0x5c5049, power: 0.8, cover: 0.34 }
        : { t: 0, life: 0.5 * pace, size: 0.035, v: out.multiplyScalar(1.4 + 1.2 * random()).setY(1.6 + 1.6 * random()), fall: -7, color: 0xff7a22, power: 2.4 });
    }
    for (let i = 0; i < 46; i++) { // stones and glowing dust jump out where the split runs
      const s = ((i * 0.618) % 1) * (long + 0.3);
      const at = V(jag(s) + 0.03 * (random() - 0.5), 0.02, s);
      const kind = i % 3;
      motes.add(world(at), { t: s / (long + 0.4) * runs, life: (0.4 + 0.4 * random()) * pace, size: kind === 0 ? 0.24 : 0.030, soft: kind === 0 ? 1 : 0, v: some(0.5).setY(1.0 + 1.6 * random()), fall: kind === 0 ? 0 : -6, color: kind === 0 ? 0x4a3f3a : kind === 1 ? 0xff6a18 : 0x3a322e, power: kind === 1 ? 2.6 : 0.7, cover: kind === 0 ? 0.35 : kind === 1 ? 0 : 0.95 });
    }
    for (let i = 0; i < 170; i++) { // the eruption: thick drops that rise and fall back
      const a = i * 2.39996;
      const out = V(Math.sin(a), 0, Math.cos(a));
      const big = i % 4 === 0;
      const t = mix(bursts, falls, random() ** 1.6 * 0.75);
      motes.add(world(V(0, 0.04, long).addScaledVector(out, 0.30 * Math.sqrt(random()))), { t, life: (0.75 + 0.45 * random()) * mix(1, pace, 0.7), size: big ? 0.060 : 0.030, v: out.multiplyScalar(0.25 + 0.75 * random()).setY((3.0 + 2.6 * random()) * (big ? 0.85 : 1)), fall: -5.5, color: big ? 0xff5a10 : 0xff8a28, power: big ? 2.0 : 2.7, cover: big ? 0.9 : 0 });
    }
    motes.add(world(V(0, 0.45, long)), { t: bursts, life: 0.45 * pace, size: 1.5, soft: 1, color: 0xff6a1c, power: 1.4 });
    for (let i = 0; i < 40; i++) { // smoke over it, and embers that climb
      const a = i * 2.39996;
      const at = world(V(Math.sin(a) * 0.25, 0.2 + tall * 0.6 * random(), long + Math.cos(a) * 0.25));
      const t = mix(bursts + 0.05, shuts[0], random());
      if (i % 2) motes.add(at, { t, life: (1.0 + 0.5 * random()) * pace, size: 0.50, soft: 1, v: some(0.25).setY(1.1), fall: 0.3, color: 0x211b19, power: 0.8, cover: 0.36 });
      else motes.add(at, { t, life: (0.9 + 0.5 * random()) * pace, size: 0.030, v: some(0.5).setY(1.5), fall: 0.5, color: 0xff5a12, power: 2.5 });
    }
    for (let i = 0; i < 26; i++) { // when it shuts, dust and a last breath of steam
      const s = random() * (long + 0.3);
      const at = world(V(jag(s) + (s > long - 0.3 ? 0.35 : 0.04) * (random() - 0.5), 0.02, s));
      motes.add(at, { t: mix(...shuts, 0.5 + 0.5 * random()), life: 0.7 * pace, size: 0.22, soft: 1, v: some(0.18).setY(0.45), color: 0x6b625e, power: 0.8, cover: 0.22 });
    }
    motes.end();
  }

  /** Everything at t seconds after the blow. */
  show(t) {
    if (!this.on) return;
    this.time = t;
    const { crack, burst, slabs, motes, times, long, bits } = this;
    const { runs, opens, bursts, falls, shuts, gone } = times;
    const { uniforms: u } = crack.material;
    const shut = smooth((t - shuts[0]) / (shuts[1] - shuts[0]));
    u.uTime.value = t;
    u.uLong.value = long;
    u.uRun.value = clamp01(t / runs) * (long + 0.4);
    u.uOpen.value = smooth(t / 0.05) * (0.55 + 0.45 * smooth((t - runs) / 0.2)) * (1 - shut);
    u.uMouth.value = smooth((t - runs) / (opens - runs)) * (1 - shut);
    // The lava comes up, almost over the edge, and sinks away again.
    u.uLava.value = mix(0.46, 0.035, smooth((t - runs * 0.6) / (bursts - runs * 0.6))) + 0.25 * smooth((t - falls) / (shuts[1] - falls));
    u.uHeat.value = smooth(t / 0.08) * (1 - smooth((t - shuts[0] - 0.1) / (gone - shuts[0] - 0.2)));
    u.uMark.value = 0.8 * smooth(t / 0.3) * (1 - smooth((t - shuts[1] + 0.1) / (gone - shuts[1])));
    crack.visible = t >= 0 && t < gone;

    const b = (t - bursts) / (falls - bursts);
    burst.visible = b > 0 && b < 1.2;
    burst.material.uniforms.uTime.value = t;
    burst.material.uniforms.uHigh.value = Math.max(0.01, 1.35 * Math.max(0.55, this.tall) * (b < 0.35 ? smooth(b / 0.35) : 1 - ((b - 0.35) / 0.85) ** 2));
    burst.material.uniforms.uTorn.value = mix(0.22, 0.85, clamp01(b / 1.15));

    bits.forEach((bit, i) => {
      const k = clamp01((t - bit.when) / 0.10);
      const back = smooth((t - shuts[0] - 0.12) / (shuts[1] - shuts[0]));
      const s = Math.max(0, t - bit.when);
      const jolt = Math.exp(-7 * s) * Math.sin(s * 34) * 0.12;
      const up = smooth(k) * (1 - back);
      size.set(bit.wide, bit.thick, bit.wide).multiplyScalar(up > 0.001 ? 1 : 0);
      spot.copy(bit.at).setY(bit.up * up + 0.05 * Math.sin(Math.min(1, s / 0.22) * Math.PI) * (1 - back) - bit.thick * 0.7 * (1 - up) - bit.thick * 0.3);
      turn.setFromAxisAngle(axis.set(bit.out.z, 0, -bit.out.x).normalize(), -(bit.tip * up + jolt)).multiply(yaw.setFromEuler(euler.set(0, bit.yaw, 0)));
      slabs.setMatrixAt(i, place.compose(spot, turn, size));
    });
    slabs.visible = t > 0 && t < shuts[1] + 0.2;
    slabs.instanceMatrix.needsUpdate = true;
    motes.show(t);
    this.group.visible = t < gone + 0.6;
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
