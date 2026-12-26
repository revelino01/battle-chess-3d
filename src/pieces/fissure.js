// The volcano king's blow: from his sword a rift tears across the board, under the victim and far beyond it.
// Slabs of the floor are pushed up along its edges, lava wells up inside and goes up in a tower that swallows
// the victim; then the rift closes from its far end and cools until nothing is left. The board itself is never
// touched: the rift is drawn on a thin sheet over it, and its shader looks down into a trench that is not
// there. As with the meteor, everything follows from the time alone.
import {
  BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, FrontSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, ShaderMaterial, Vector2, Vector3,
} from 'three';
import { seeded } from '../duel/noise.js';
import { clamp01, mix, smooth } from '../duel/tracks.js';
import { BOARD, DRAPED } from './drape.js';
import { BOTH, MIXED, Motes, NOISE } from './glsl.js';

/** Seconds after the blow: the rift has run to its end, stands open, lava bursts out, falls back, the rift closes, has cooled. */
export const SPLIT = {
  full: { runs: 0.42, opens: 0.66, bursts: 0.82, falls: 1.62, shuts: [1.66, 2.34], gone: 2.95 },
  fast: { runs: 0.14, opens: 0.23, bursts: 0.28, falls: 0.60, shuts: [0.62, 0.92], gone: 1.14 },
};
/** Half the width of the rift under the victim, and how far it goes on beyond it, in squares. */
export const MOUTH = 0.66;
export const BEYOND = 3.7;
/** How high the lava goes, in squares: two and a half kings. */
export const TOWER = 3.6;
/** Half the width of the tower at its foot. */
export const COLUMN = 0.60;
const SLABS = 38;
const ROCKS = 26;

const tri = (x) => Math.abs(x - Math.floor(x) - 0.5) * 4 - 1;
/** The side cracks: where on the rift they begin (0 the sword, 1 the victim, 2 the far end), which way they go, how long and how wide they are. */
const BRANCHES = [[0.42, 0.80, 0.60, 0.62, 0.050], [0.70, -0.86, 0.51, 0.95, 0.075], [1.04, 0.90, 0.44, 1.25, 0.095], [1.10, -0.78, 0.62, 1.15, 0.085], [1.34, 0.72, 0.69, 0.95, 0.070], [1.52, -0.84, 0.54, 0.80, 0.060]];
const start = (k, long, end) => (k < 1 ? k * long : long + (k - 1) * (end - long));

/** The shape of the rift, in squares from the sword. The same is written in the shader. */
export class Rift {
  constructor(long, end) {
    Object.assign(this, { long, end });
  }

  /** Its middle: jagged, but it goes straight through the victim. */
  middle(s) {
    const free = 1 - 0.85 * Math.exp(-(((s - this.long) / 0.45) ** 2));
    return (0.17 * tri(s * 0.71 + 0.30) + 0.06 * tri(s * 2.3)) * smooth(s / 0.6) * free;
  }

  /** From its middle to its edge, on the side where x has this sign. */
  half(s, side = 1) {
    const { long, end } = this;
    if (s < -0.12 || s > end) return 0;
    const wide = s < long ? mix(0.06, MOUTH, smooth((s / long - 0.05) / 0.90)) : MOUTH * (1 - (s - long) / (end - long)) ** 0.72;
    const torn = side > 0 ? 0.13 * tri(s * 1.45 + 0.1) + 0.07 * tri(s * 4.3) : 0.13 * tri(s * 1.65 + 0.6) + 0.07 * tri(s * 3.9 + 0.3);
    return wide * (0.92 + torn) * smooth((s + 0.12) / 0.2);
  }

  branches() {
    return BRANCHES.map(([k, x, z, far, wide]) => {
      const s = start(k, this.long, this.end);
      return { from: [this.middle(s), s], way: [x, z], far, wide };
    });
  }

  /** How far a place (x beside the blow, s ahead) is from the edge of the open ground: below 0 inside. */
  away(x, s) {
    let best = Infinity;
    for (let i = 0; i <= 60; i++) {
      const at = this.end * i / 60;
      const side = x > this.middle(at) ? 1 : -1;
      const beside = Math.max(0, Math.abs(x - this.middle(at)) - this.half(at, side));
      best = Math.min(best, Math.hypot(beside, s - at));
    }
    for (const { from, way, far } of this.branches()) {
      const [dx, ds] = [x - from[0], s - from[1]];
      const k = Math.min(far, Math.max(0, dx * way[0] + ds * way[1]));
      best = Math.min(best, Math.hypot(dx - way[0] * k, ds - way[1] * k));
    }
    return best;
  }
}

/** The rift when the victim is `long` squares from the sword. */
export const riftOf = (long) => new Rift(long, long + BEYOND);

const f2 = (v) => v.toFixed(3);
const riftMaterial = () => new ShaderMaterial({
  ...BOTH,
  uniforms: {
    ...DRAPED.uniforms(), uTime: { value: 0 }, uLong: { value: 1 }, uEnd: { value: 4 }, uRun: { value: 0 }, uOpen: { value: 0 }, uShut: { value: 0 }, uLava: { value: 0.4 }, uHeat: { value: 0 }, uMark: { value: 0 },
    uFine: { value: 1 },
  },
  vertexShader: DRAPED.vertex,
  fragmentShader: `uniform float uTime, uLong, uEnd, uRun, uOpen, uShut, uLava, uHeat, uMark, uFine; varying vec2 vAt; varying vec3 vEye; ${NOISE}
    float tri(float x) { return abs(fract(x) - 0.5) * 4.0 - 1.0; }
    float soft(float x) { return smoothstep(0.0, 1.0, x); }
    float middle(float s) {
      float d = (s - uLong) / 0.45;
      return (0.17 * tri(s * 0.71 + 0.30) + 0.06 * tri(s * 2.3)) * soft(s / 0.6) * (1.0 - 0.85 * exp(-d * d));
    }
    // It closes from the far end towards the sword.
    float open(float s) { return uOpen * (1.0 - soft(uShut * 1.8 - 0.8 * (1.0 - s / uEnd))) * (1.0 - smoothstep(uRun - 0.35, uRun, s)); }
    // Above 0 inside the rift; how far below 0 is how far from its edge.
    float gash(vec2 p) {
      float s = p.y, x = p.x - middle(s);
      float wide = s < uLong ? mix(0.06, ${f2(MOUTH)}, soft((s / uLong - 0.05) / 0.90)) : ${f2(MOUTH)} * pow(max(0.0, 1.0 - (s - uLong) / (uEnd - uLong)), 0.72);
      float torn = x > 0.0 ? 0.13 * tri(s * 1.45 + 0.1) + 0.07 * tri(s * 4.3) : 0.13 * tri(s * 1.65 + 0.6) + 0.07 * tri(s * 3.9 + 0.3);
      return wide * (0.92 + torn) * soft((s + 0.12) / 0.2) * open(s) - abs(x) - 0.4 * max(0.0, max(-0.12 - s, s - uEnd));
    }
    // One side crack: crooked, and thinner towards its end.
    float branch(vec2 p, float s, vec2 way, float len, float wide) {
      vec2 d = p - vec2(middle(s), s);
      float grown = clamp((uRun - s) * 1.1, 0.0, 1.0);
      float k = clamp(dot(d, way), 0.0, len * grown);
      d -= way * k; d += vec2(way.y, -way.x) * (0.085 * tri(k * 2.1 + s) + 0.030 * tri(k * 6.3)) * smoothstep(0.0, 0.2, k);
      return wide * open(s) * grown * (1.0 - k / (len + 0.02)) - length(d);
    }
    float split(vec2 p) {
      float f = gash(p);
      ${BRANCHES.map(([k, x, z, far, wide]) => `f = max(f, branch(p, ${k < 1 ? `${f2(k)} * uLong` : `uLong + ${f2(k - 1)} * (uEnd - uLong)`}, vec2(${f2(x)}, ${f2(z)}), ${f2(far)}, ${f2(wide)}));`).join('\n      ')}
      return f;
    }
    vec3 lava(vec2 p) {
      vec2 q = p + 0.25 * vec2(noise(vec3(p * 1.7, uTime * 0.6)), noise(vec3(p * 1.7 + 7.0, uTime * 0.6)));
      float n = noise(vec3(q * 3.2 + vec2(0.0, uTime * 0.5), uTime * 0.7)) * 0.6 + noise(vec3(q * 9.0, uTime * 1.3)) * 0.4;
      // Dark skin floats on it and tears.
      float skin = smoothstep(0.30, 0.62, n);
      return mix(vec3(0.26, 0.014, 0.001), mix(vec3(1.1, 0.16, 0.012), vec3(2.3, 0.86, 0.15), smoothstep(0.50, 0.78, n)), skin) * uHeat;
    }
    void main() {
      if (vAt.y < -1.2 || vAt.y > uEnd + 1.2 || abs(vAt.x) > 2.6) discard;
      float f = split(vAt), sharp = max(fwidth(f), 0.0015);
      float inside = smoothstep(-sharp, sharp, f) * step(0.001, uOpen);
      vec3 c = vec3(0.0); float cover = 0.0;
      if (inside > 0.0) {
        vec3 way = normalize(vEye); vec2 slide = -way.xz / max(0.20, way.y);
        float deep = uLava; bool wall = false; vec2 q = vAt;
        float steps = mix(6.0, 12.0, uFine);
        for (int i = 1; i <= 12; i++) {
          float h = float(i) / steps * 0.95;
          if (h > uLava || float(i) > steps) break;
          q = vAt + slide * h;
          if (max(gash(q), f - h * 3.0) < 0.05 * h) { deep = h; wall = true; break; }
        }
        if (wall) {
          // Broken layers of stone, red from below.
          float rock = noise(vec3(q * 9.0, deep * 14.0)) * 0.6 + noise(vec3(q * 27.0, deep * 9.0)) * 0.4;
          float layer = 0.6 + 0.4 * step(0.5, fract(deep * 6.5 + 0.5 * rock));
          vec3 stone = vec3(0.060, 0.044, 0.040) * (0.25 + rock) * layer * (1.0 - 0.75 * deep);
          c = stone + vec3(1.45, 0.24, 0.018) * exp((deep - uLava) * 6.5) * uHeat * (0.20 + rock * 1.2);
        } else c = lava(vAt + slide * uLava);
        c += vec3(0.42, 0.08, 0.008) * uHeat * exp(-f * 26.0); // the edge glows
        cover = 1.0;
      }
      // The stone round it is hot, and scorched.
      float near = exp(min(f, 0.0) * 9.0) * (1.0 - inside);
      float grain = 0.45 + 0.75 * noise(vec3(vAt * 9.0, 2.0));
      c = c * inside + vec3(0.90, 0.18, 0.018) * near * near * uHeat * 0.50 * grain;
      cover = max(cover * inside, 0.80 * exp(min(f, 0.0) * 4.2) * uMark * grain * (1.0 - inside));
      gl_FragColor = vec4(c, clamp(cover, 0.0, 1.0));
      ${MIXED}
    }`,
});

/** Two skins, one in the other: across, up, and which of them. The inner one is drawn first. */
function towerGeometry() {
  const [round, high] = [36, 22];
  const position = [];
  const index = [];
  for (const skin of [1, 0]) {
    const first = position.length / 3;
    for (let j = 0; j <= high; j++) for (let i = 0; i <= round; i++) position.push(i / round, j / high, skin);
    for (let j = 0; j < high; j++) for (let i = 0; i < round; i++) {
      const [a, b] = [first + j * (round + 1) + i, first + (j + 1) * (round + 1) + i];
      index.push(a, a + 1, b, a + 1, b + 1, b); // seen from outside only, so nothing behind is drawn over it
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setIndex(index);
  return g;
}

/** The lava that goes up: a torn tower round the victim whose crown bends over and falls. */
const towerMaterial = () => new ShaderMaterial({
  ...BOTH, side: FrontSide,
  uniforms: { uTime: { value: 0 }, uHigh: { value: 0 }, uTorn: { value: 0 }, uBend: { value: 0 } },
  vertexShader: `uniform float uTime, uHigh, uBend; varying vec3 vOwn; varying float vK, vFace, vSkin; ${NOISE}
    void main() {
      float k = position.y, a = position.x * 6.2831853, skin = position.z;
      vec2 round = vec2(sin(a), cos(a));
      // Some tongues go far higher than others.
      float tongue = 0.52 + 0.75 * noise(vec3(round * 1.9, 4.0 + uTime * 1.1)) + 0.10 * sin(a * 5.0 + uTime * 6.0) * k;
      float r = mix(${f2(COLUMN)}, 0.40, smoothstep(0.0, 0.42, k)) + 0.26 * k * k + 0.20 * (noise(vec3(round * 1.7, k * 3.4 - uTime * 3.6)) - 0.5) * (0.4 + k);
      r = (r + uBend * 0.45 * k * k * k) * mix(1.0, 0.55, skin);
      float y = k * uHigh * min(1.0, tongue) * mix(1.0, 0.86, skin);
      y -= uBend * uHigh * 0.30 * k * k * k;
      vK = k; vSkin = skin; vOwn = vec3(round * (1.2 - 0.4 * skin), k * uHigh);
      vec4 at = modelMatrix * vec4(round.x * r, y - 0.04, round.y * r, 1.0);
      vFace = abs(dot(normalize(mat3(modelMatrix) * vec3(round.x, 0.0, round.y)), normalize(cameraPosition - at.xyz)));
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: `uniform float uTime, uTorn; varying vec3 vOwn; varying float vK, vFace, vSkin; ${NOISE}
    void main() {
      vec3 p = vec3(vOwn.xy * 2.0, vOwn.z * 1.25 - uTime * 5.2);
      float n = noise(p) * 0.6 + noise(p * 2.9) * 0.4;
      float full = smoothstep(uTorn - 0.07, uTorn + 0.07, n + 0.30 * (1.0 - vK)) * (1.0 - smoothstep(0.70, 1.0, vK + 0.6 * (n - 0.5)));
      full *= smoothstep(0.02, 0.50, vFace + 0.6 * (n - 0.5)); // no hard edge at the sides
      float hot = smoothstep(0.40, 0.86, n + 0.20 * (1.0 - vK) + 0.10 * vSkin);
      vec3 c = mix(vec3(0.34, 0.016, 0.002), mix(vec3(0.95, 0.13, 0.010), vec3(1.65, 0.56, 0.08), hot * hot), hot);
      gl_FragColor = vec4(c * full, 0.92 * full);
      ${MIXED}
    }`,
});

/**
 * A slab of the floor. Its outer edge, x = 0, is where it still hangs on to the board; the broken edge is at x = -1.
 * It is 1 long and 1 thick. low: 1 underneath, where the lava lights it.
 */
function slabGeometry() {
  const rim = [[0, -0.40], [-0.38, -0.50], [-0.86, -0.36], [-1, 0.02], [-0.80, 0.42], [-0.34, 0.50], [0, 0.44]];
  const position = [];
  const color = [];
  const low = [];
  const add = (points, shade) => { for (const [x, y, z, l] of points) { position.push(x, y, z); color.push(shade, shade, shade); low.push(l); } };
  rim.forEach(([x, z], i) => {
    const [u, w] = rim[(i + 1) % rim.length];
    add([[-0.45, 0, 0, 0], [x, 0, z, 0], [u, 0, w, 0]], 1);
    // The side is rough stone, and narrower below.
    const under = (a, b) => [a * 0.90 - 0.03, -1, b * 0.84, 1];
    add([[x, 0, z, 0], under(x, z), under(u, w)], 0.42);
    add([[x, 0, z, 0], under(u, w), [u, 0, w, 0]], 0.42);
    add([[-0.45, -1, 0, 1], under(u, w), under(x, z)], 0.30);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
  g.setAttribute('low', new BufferAttribute(new Float32Array(low), 1));
  // Wound so that the faces look outwards.
  const at = g.attributes.position;
  const [a, b, c, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < at.count; i += 3) {
    [a, b, c].forEach((v, j) => v.fromBufferAttribute(at, i + j));
    n.crossVectors(b.clone().sub(a), c.clone().sub(a));
    if (n.dot(a.clone().add(b).add(c).divideScalar(3).sub(new Vector3(-0.48, -0.5, 0))) < 0) { at.setXYZ(i + 1, c.x, c.y, c.z); at.setXYZ(i + 2, b.x, b.y, b.z); const l = g.attributes.low; const k = l.getX(i + 1); l.setX(i + 1, l.getX(i + 2)); l.setX(i + 2, k); }
  }
  g.computeVertexNormals();
  return g;
}

function slabMaterial() {
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, envMapIntensity: 0.6, vertexColors: true });
  const heat = { value: 0 };
  material.userData.heat = heat;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uHeat = heat;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float low; varying float vLow; varying vec3 vGrain;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLow = low; vGrain = (instanceMatrix * vec4(position, 1.0)).xyz * 0.6 + position * 1.4;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vLow; varying vec3 vGrain; uniform float uHeat; ${NOISE}`)
      // Veins like those of the squares.
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat vein = noise(vGrain * 2.6 + noise(vGrain * 6.0)); diffuseColor.rgb *= 0.62 + 0.75 * vein - 0.45 * (1.0 - smoothstep(0.0, 0.045, abs(vein - 0.46)));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.10, 0.17, 0.014) * uHeat * vLow * vLow;');
  };
  material.customProgramCacheKey = () => 'fissure-slab';
  return material;
}

const place = new Matrix4();
const spot = new Vector3();
const turn = new Quaternion();
const lean = new Quaternion();
const size = new Vector3();
const UP = new Vector3(0, 1, 0);
const SIDE = new Vector3(0, 0, 1);
const V = (x, y, z) => new Vector3(x, y, z);

export class Fissure {
  /** floor: what it lies on, in the world: the board, or something else that drape.js knows. */
  constructor(floor = BOARD) {
    Object.assign(this, { floor, army: 'volcano', particles: 1, calm: false, on: false, time: null, warming: 0, unit: 1, times: SPLIT.full, long: 1, rift: riftOf(1) });
    this.group = new Group();
    this.group.name = 'fissure';
    this.crack = new Mesh(floor.sheet(), riftMaterial());
    this.crack.name = 'rift';
    this.crack.renderOrder = 3;
    this.crack.material.uniforms.uFrom.value = new Vector2();
    this.crack.material.uniforms.uWay.value = new Vector2(0, 1);
    this.burst = new Mesh(towerGeometry(), towerMaterial());
    this.burst.name = 'tower';
    this.burst.renderOrder = 7;
    this.slabs = new InstancedMesh(slabGeometry(), slabMaterial(), SLABS + ROCKS);
    this.slabs.name = 'slabs';
    this.slabs.castShadow = true;
    this.slabs.receiveShadow = true;
    this.slabs.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < SLABS + ROCKS; i++) this.slabs.setColorAt(i, new Color(1, 1, 1));
    this.motes = new Motes(640);
    this.motes.renderOrder = 8;
    // What flies is written in the world; the rest lies along the blow.
    this.along = new Group();
    this.along.add(this.burst, this.slabs);
    this.group.add(this.crack, this.along, this.motes);
    this.group.traverse((o) => { o.frustumCulled = false; });
    this.stop();
  }

  /**
   * from: where the sword goes in; to: the middle of the victim's square; tall: how tall it is;
   * times: SPLIT.full or .fast; unit: how large a square is here; tiles(at, color): the colour of the floor.
   */
  start({ from, to, tall = 1, times = SPLIT.full, unit = 1, tiles = null }) {
    const way = to.clone().sub(from).setY(0);
    Object.assign(this, { times, unit, tall, on: true, warming: 0, long: way.length() / unit });
    way.normalize();
    this.rift = riftOf(this.long);
    this.group.position.set(0, 0, 0);
    this.along.position.copy(from).setY(0);
    this.along.rotation.set(0, Math.atan2(way.x, way.z), 0);
    this.along.scale.setScalar(unit);
    this.along.updateMatrixWorld(true);
    this.crack.position.y = 0.007;
    const { uniforms: u } = this.crack.material;
    u.uFrom.value.set(from.x, from.z);
    u.uWay.value.set(way.x, way.z);
    u.uUnit.value = unit;
    u.uLong.value = this.long;
    u.uEnd.value = this.rift.end;
    u.uFine.value = this.particles < 0.5 ? 0 : 1;
    this.group.visible = true;
    this.burst.position.set(0, 0, this.long);
    this.#shape(tiles);
    this.#fill();
    this.show(0);
  }

  /** Where the rift is, in the world, s squares from the sword; it lies on the ground, also beyond the board. */
  point(s, beside = 0) {
    const p = V(this.rift.middle(s) + beside, 0, s).applyMatrix4(this.along.matrixWorld);
    return p.setY(this.#floor(p));
  }

  #floor({ x, z }) {
    return this.floor.ground(x, z);
  }

  /** When the rift passes s squares from the sword, and when it has closed there again. */
  #when(s) {
    const { times: { runs, shuts }, rift: { end } } = this;
    const k = (0.5 + 0.8 * (1 - s / end)) / 1.8;
    return { opens: Math.min(1, s / end) * runs, shuts: mix(shuts[0], shuts[1], k) };
  }

  #shape(tiles) {
    const random = seeded(57);
    const { long, rift, slabs, along, unit } = this;
    const tint = new Color();
    const world = new Vector3();
    this.bits = [];
    // Slabs of the floor, side by side along both edges. They hang on by their outer edge and never leave the ground.
    const next = [0.16, 0.26];
    for (let i = 0; i < SLABS; i++) {
      const side = i % 2 ? -1 : 1;
      const k = i % 2;
      const near = Math.exp(-(((next[k] - long) / 1.3) ** 2)); // largest round the victim
      const wide = (0.22 + 0.34 * near) * (0.75 + 0.5 * random());
      const s = next[k] + wide / 2;
      next[k] += wide * 0.94;
      const edge = rift.half(s, side);
      const deep = wide * (0.72 + 0.30 * random()) * Math.min(1, 0.5 + edge / 0.4);
      const at = V(rift.middle(s) + side * (edge + deep * 0.80), 0, s);
      world.copy(at).applyMatrix4(along.matrixWorld);
      const gone = s > rift.end - 0.5 || this.floor.toStep(world.x, world.z) < 0.30 * unit;
      const over = this.floor === BOARD && Math.max(Math.abs(world.x), Math.abs(world.z)) > 4; // the frame breaks into smaller pieces
      const slope = (rift.half(s + 0.1, side) - rift.half(s - 0.1, side)) / 0.2; // along the torn edge
      slabs.setColorAt(i, (tiles ? tiles(world, tint) : tint.set(0x4a423e)).multiplyScalar(0.92 + 0.22 * random()));
      const { opens, shuts } = this.#when(s);
      this.bits.push({
        at: at.setY(this.#floor(world) / unit), yaw: (side > 0 ? 0 : Math.PI) + side * Math.atan(slope), size: V(gone ? 0 : deep, 0.11 + 0.09 * near, gone ? 0 : wide).multiplyScalar(over ? 0.62 : 1),
        when: opens + 0.03 + 0.08 * random(), shuts, tip: (0.42 + 0.36 * random()) * (0.65 + 0.5 * near), shake: random() * 6,
      });
    }
    // Rocks that the lava throws up. They come down beside the rift, never on the king.
    const few = Math.round(ROCKS * Math.max(0.4, this.particles));
    this.rocks = Array.from({ length: ROCKS }, (_, i) => {
      const a = i * 2.39996;
      const out = V(Math.sin(a), 0, Math.cos(a));
      if (out.z < 0) out.z *= 0.35;
      const far = 0.55 + 0.95 * random();
      const big = i % 4 === 0;
      slabs.setColorAt(SLABS + i, tint.setRGB(0.050, 0.040, 0.036).multiplyScalar(0.7 + 0.8 * random()));
      return { at: V(0, 0.1, long).addScaledVector(out, 0.22), out: out.multiplyScalar(far), up: 4.2 + 3.6 * random(), size: big ? 0.17 + 0.07 * random() : 0.06 + 0.06 * random(), axis: V(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), spin: 4 + 8 * random(), late: 0.16 * random(), hot: big };
    });
    slabs.count = SLABS + few;
    slabs.instanceColor.needsUpdate = true;
  }

  #fill() {
    const { motes, unit: u, long, times, along, rift, calm } = this;
    const random = seeded(91);
    const some = (w) => V(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(2 * w);
    const world = (v) => v.applyMatrix4(along.matrixWorld);
    const { runs, opens, bursts, falls, shuts } = times;
    const pace = times === SPLIT.full ? 1 : 0.55;
    motes.share = this.particles;
    motes.begin(u);
    for (let i = 0; i < 40; i++) { // the blow itself: dust rolls out over the floor, stones and sparks fly
      const a = i * 2.39996;
      const out = V(Math.sin(a), 0, Math.cos(a));
      const soft = i % 3 !== 2;
      motes.add(world(V(0, 0.03, 0).addScaledVector(out, 0.06)), soft
        ? { t: 0, life: (0.8 + 0.5 * random()) * pace, size: 0.38 + 0.25 * random(), soft: 1, v: out.multiplyScalar(2.0 + 2.2 * random()).setY(0.15 + 0.35 * random()), color: 0x5c5049, power: 0.8, cover: 0.32 }
        : { t: 0, life: 0.5 * pace, size: 0.035, v: out.multiplyScalar(1.4 + 1.2 * random()).setY(1.6 + 1.6 * random()), fall: -7, color: 0xff7a22, power: 2.4 });
    }
    for (let i = 0; i < 90; i++) { // stones, dust and glowing splinters jump out where the rift runs
      const s = ((i * 0.618) % 1) * (rift.end - 0.3);
      const at = this.point(s, rift.half(s) * 0.8 * (random() - 0.5) * 2).setY(0.03);
      const kind = i % 3;
      motes.add(at, { t: s / rift.end * runs, life: (0.5 + 0.45 * random()) * pace, size: kind === 0 ? 0.42 : 0.038, soft: kind === 0 ? 1 : 0, v: some(0.7).setY(kind === 0 ? 1.4 : 2.0 + 3.6 * random()), fall: kind === 0 ? 0 : -6, color: kind === 0 ? 0x4a3f3a : kind === 1 ? 0xff6a18 : 0x3a322e, power: kind === 1 ? 2.6 : 0.7, cover: kind === 0 ? 0.32 : kind === 1 ? 0 : 0.95 });
    }
    for (let i = 0; i < 70; i++) { // while it is open it spits all along its length
      const s = 0.4 + ((i * 0.7549) % 1) * (rift.end - 1.0);
      const at = this.point(s, rift.half(s) * 0.7 * (random() - 0.5) * 2).setY(0.03);
      motes.add(at, { t: mix(opens, falls, random()), life: (0.45 + 0.4 * random()) * pace, size: 0.036 + 0.02 * random(), v: some(0.6).setY(2.5 + 3.5 * random()), fall: -6.5, color: 0xff7a20, power: 2.4 });
    }
    for (let i = 0; i < 290; i++) { // the tower: thick drops that rise far above the king and rain down
      const a = i * 2.39996;
      const out = V(Math.sin(a), 0, Math.cos(a));
      const big = i % 4 === 0;
      const t = mix(bursts, falls, random() ** 1.5 * 0.80);
      if (out.z < 0) out.z *= 0.4; // not on the king
      motes.add(world(V(0, 0.04, long).addScaledVector(out, 0.40 * Math.sqrt(random()))), { t, life: (0.85 + 0.55 * random()) * mix(1, pace, 0.7), size: big ? 0.120 : 0.050, v: out.multiplyScalar(0.4 + 2.4 * random()).setY(5.5 + 9.0 * random()), fall: -5.5, color: big ? 0xff4d0c : 0xff8526, power: big ? 1.7 : 2.5, cover: big ? 0.9 : 0 });
    }
    motes.add(world(V(0, 0.9, long)), { t: bursts, life: 0.40 * pace, size: 3.2, soft: 1, color: 0xff6a1c, power: calm ? 0.35 : 1.1 });
    for (let i = 0; i < 26; i++) { // the blow of it rolls out over the board
      const a = i * 2.39996;
      const out = V(Math.sin(a), 0, Math.cos(a));
      motes.add(world(V(0, 0.08, long).addScaledVector(out, 0.7)), { t: bursts + 0.03 * random(), life: (0.8 + 0.4 * random()) * pace, size: 0.75, soft: 1, v: out.multiplyScalar(3.2 + 2.2 * random()).setY(0.25), color: 0x51433b, power: 0.8, cover: 0.24 });
    }
    for (let i = 0; i < 56; i++) { // smoke over it, and embers that climb
      const a = i * 2.39996;
      const at = world(V(Math.sin(a) * 0.4, 0.6 + 2.4 * random(), long + Math.cos(a) * 0.4));
      const t = mix(bursts + 0.15, shuts[0] + 0.2, random());
      if (i % 2) motes.add(at, { t, life: (1.0 + 0.5 * random()) * pace, size: 0.95, soft: 1, v: some(0.5).setY(1.5), fall: 0.3, color: 0x211b19, power: 0.8, cover: 0.28 });
      else motes.add(at, { t, life: (0.9 + 0.5 * random()) * pace, size: 0.038, v: some(1.0).setY(1.8), fall: 0.5, color: 0xff5a12, power: 2.5 });
    }
    for (let i = 0; i < 50; i++) { // when it shuts, dust and a last breath of steam along its whole length
      const s = random() * (rift.end - 0.4);
      motes.add(this.point(s, 0.25 * (random() - 0.5)).add(V(0, 0.03, 0)), { t: this.#when(s).shuts - 0.06 * pace, life: 0.7 * pace, size: 0.40, soft: 1, v: some(0.6).setY(0.6), color: 0x6b625e, power: 0.8, cover: 0.20 });
    }
    motes.end();
  }

  /** How strongly it shines on what stands round it, and from where: { at, power }, or null. */
  light(t) {
    const { bursts, falls, opens, shuts } = this.times;
    if (!this.on || t < 0 || t > shuts[1]) return null;
    const up = smooth((t - bursts) / 0.08) * (1 - 0.75 * smooth((t - bursts) / (falls - bursts)));
    const low = smooth(t / opens) * (1 - smooth((t - shuts[0]) / (shuts[1] - shuts[0])));
    return { at: V(0, 0.45 + 1.1 * up, this.long - 0.25).applyMatrix4(this.along.matrixWorld), power: 3.0 * low + 11 * up };
  }

  /** Everything at t seconds after the blow. */
  show(t) {
    if (!this.on) return;
    this.time = t;
    const { crack, burst, slabs, motes, times, bits, rocks, rift } = this;
    const { runs, opens, bursts, falls, shuts, gone } = times;
    const { uniforms: u } = crack.material;
    u.uTime.value = t;
    // It leaps ahead in jerks, as stone tears.
    const run = clamp01(t / runs);
    u.uRun.value = (run + 0.035 * Math.sin(run * 19) * (1 - run)) * (rift.end + 0.4);
    u.uOpen.value = smooth(t / 0.05) * (0.42 + 0.58 * smooth((t - runs * 0.45) / (opens - runs * 0.45)));
    u.uShut.value = clamp01((t - shuts[0]) / (shuts[1] - shuts[0]));
    // The lava comes up, almost over the edge, and sinks away again.
    u.uLava.value = mix(0.62, 0.08, smooth((t - runs * 0.3) / (bursts - runs * 0.3))) + 0.45 * smooth((t - falls) / (shuts[1] - falls));
    u.uHeat.value = smooth(t / 0.08) * (1 - smooth((t - shuts[1] + 0.1) / (gone - shuts[1])));
    u.uMark.value = 0.85 * smooth(t / 0.3) * (1 - smooth((t - shuts[1]) / (gone - shuts[1])));
    crack.visible = t >= 0 && t < gone;

    const b = (t - bursts) / (falls - bursts);
    burst.visible = b > 0 && b < 1.08;
    const tower = burst.material.uniforms;
    tower.uTime.value = t;
    tower.uHigh.value = Math.max(0.01, TOWER * 1.12 * (b < 0.22 ? 1 - (1 - clamp01(b / 0.22)) ** 2.4 : 1 - 0.85 * clamp01((b - 0.30) / 0.78) ** 2));
    tower.uTorn.value = mix(0.26, 0.98, clamp01((b - 0.12) / 0.92) ** 1.3);
    tower.uBend.value = smooth((b - 0.18) / 0.7);

    slabs.material.userData.heat.value = smooth(t / 0.2) * (1 - smooth((t - shuts[0]) / (shuts[1] - shuts[0])));
    const slow = times === SPLIT.full ? 1 : 0.5;
    bits.forEach((bit, i) => {
      const s = t - bit.when;
      const rise = 1 - (1 - clamp01(s / (0.16 * slow))) ** 3;
      const down = smooth((t - bit.shuts + 0.34 * slow) / (0.34 * slow));
      // Thrown up too far first, then it trembles while the lava pushes; at the end it falls shut.
      const jolt = s > 0 ? 0.30 * Math.exp(-6 * s / slow) * Math.sin(s * 17 / slow) + 0.05 * Math.sin(t * 31 + bit.shake) * smooth((t - opens) / 0.2) * (1 - smooth((t - falls) / 0.2)) : 0;
      const up = Math.max(0, rise + jolt) * (1 - down * down);
      size.copy(bit.size).multiplyScalar(up > 0.004 ? 1 : 0);
      spot.copy(bit.at);
      spot.y += 0.012 * Math.min(1, up * 4) - 0.004;
      turn.setFromAxisAngle(UP, bit.yaw).multiply(lean.setFromAxisAngle(SIDE, -bit.tip * up));
      slabs.setMatrixAt(i, place.compose(spot, turn, size));
    });
    for (let i = SLABS; i < slabs.count; i++) {
      const rock = rocks[i - SLABS];
      const s = (t - bursts) / slow - rock.late;
      const flight = 2 * rock.up / 8.5;
      const k = clamp01(s / flight);
      spot.copy(rock.at).addScaledVector(rock.out, k + 0.10 * (1 - Math.exp(-Math.max(0, s - flight) * 4)));
      spot.y = Math.max(0, rock.up * s - 4.25 * s * s) + rock.size * 0.3;
      if (s > flight * 0.7) spot.y += this.#floor(size.copy(spot).applyMatrix4(this.along.matrixWorld)) / this.unit * smooth((k - 0.7) / 0.3);
      turn.setFromAxisAngle(rock.axis, rock.spin * Math.min(Math.max(0, s), flight));
      size.set(1, 0.8, 0.9).multiplyScalar(s <= 0 ? 0 : rock.size * (1 - smooth((t - shuts[1] + 0.35 * slow) / (0.45 * slow))));
      slabs.setMatrixAt(i, place.compose(spot, turn, size));
    }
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
    this.warming = 5; // on Low a picture of the shadows is made only every third frame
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
