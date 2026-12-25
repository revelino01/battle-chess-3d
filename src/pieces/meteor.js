// The bishop's spell. His ring leaves the staff and opens a circle in the sky; a meteor of ice or
// of burning rock falls through it. Everything follows from the time alone, so any moment can be
// shown on its own and nothing is left when it stops.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh,
  OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Points, Quaternion, ShaderMaterial, Vector2, Vector3, Vector4,
} from 'three';
import { seeded } from '../duel/noise.js';
import { clamp01, mix, smooth } from '../duel/tracks.js';
import { dartGeometry, lumpGeometry, shardGeometry } from './rocks.js';
import { RIM, sealGeometry } from './seal.js';

/**
 * Seconds after the staff has hit the ground. rise: the ring flies up; draw: the circle and the mark
 * appear; breach: the meteor comes through; hit: it lands; burst: the victim breaks;
 * home: the ring flies back; gone: nothing is left.
 */
export const TIMES = {
  full: { rise: [0.04, 0.80], draw: [0.62, 1.12], breach: 1.18, hit: 1.80, burst: 2.24, home: [2.30, 2.92], gone: 3.75 },
  fast: { rise: [0.02, 0.24], draw: [0.12, 0.30], breach: 0.34, hit: 0.62, burst: 0.76, home: [0.76, 1.02], gone: 1.50 },
};
/** From the square to the middle of the circle, in squares, and the size of the circle. */
export const HIGH = 4.3;
export const WIDE = 1.38;
/** Half the width of the falling body, in squares. */
export const THICK = { ice: 0.36, volcano: 0.42 };
/** Radius of the ring on the staff, in the metres of the model. */
const RING = 0.230;
const BEHIND = 1.25; // it starts this far beyond the circle, where nobody sees it
const TAU = Math.PI * 2;

const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, 1);
const HOT = { ice: 0x58b4ff, volcano: 0xff5310 };
const CORE = { ice: 0xd8f1ff, volcano: 0xffcf7a };

const NOISE = `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
const DONE = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';
/** The same where light and cover are mixed: the screen's curve is for the colour alone, not for how much of it there is. */
const MIXED = `float lid = clamp(max(gl_FragColor.a, 0.8 * max(gl_FragColor.r, gl_FragColor.g)), 0.2, 1.0);
      gl_FragColor.rgb /= lid;
      ${DONE}
      gl_FragColor.rgb *= lid;`;
/** Light that is added and dirt that covers, in one material: alpha says how much is covered. */
const BOTH = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor };
const GLOW = { transparent: true, depthWrite: false, blending: AdditiveBlending };

/** The lines of the circle. uDraw: how much is drawn; uOpen: the heart gives way. */
const sealMaterial = (army) => new ShaderMaterial({
  ...GLOW, side: DoubleSide,
  uniforms: { uDraw: { value: 0 }, uFade: { value: 0 }, uSpin: { value: 0 }, uOpen: { value: 0 }, uHot: { value: new Color(HOT[army]) }, uCore: { value: new Color(CORE[army]) } },
  vertexShader: `attribute float across; attribute vec4 look; uniform float uDraw, uSpin, uOpen; varying float vAcross, vOn, vNew;
    void main() {
      float a = uSpin * look.y, c = cos(a), s = sin(a);
      vec3 p = vec3(c * position.x - s * position.y, s * position.x + c * position.y, 0.0);
      p *= 1.0 + look.w * uOpen * 0.9;
      float since = uDraw * 1.25 - look.x;
      vOn = smoothstep(0.0, 0.10, since) * look.z * (1.0 - look.w * uOpen);
      vNew = 1.0 - smoothstep(0.05, 0.40, since);
      vAcross = across;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: `uniform vec3 uHot, uCore; uniform float uFade; varying float vAcross, vOn, vNew;
    void main() {
      float d = abs(vAcross);
      float core = smoothstep(0.62, 0.30, d), halo = pow(1.0 - d, 2.0);
      gl_FragColor = vec4((mix(uHot, uCore, 0.55 + 0.45 * vNew) * core * (1.5 + 1.6 * vNew) + uHot * halo * 0.9) * vOn * uFade, 1.0);
      ${DONE}
    }`,
});

/** What can be seen in the circle: another sky, which tears when the meteor comes. */
const veilMaterial = (army) => new ShaderMaterial({
  ...BOTH, side: DoubleSide,
  uniforms: { uTime: { value: 0 }, uFade: { value: 0 }, uTear: { value: 0 }, uHot: { value: new Color(HOT[army]) } },
  vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float uTime, uFade, uTear; uniform vec3 uHot; varying vec2 vAt; ${NOISE}
    void main() {
      float r = length(vAt);
      float twist = 2.6 * (1.0 - r) + uTime * ${army === 'ice' ? '0.5' : '-0.7'};
      vec2 p = mat2(cos(twist), -sin(twist), sin(twist), cos(twist)) * vAt;
      float n = noise(vec3(p * ${army === 'ice' ? 'vec2(3.0, 9.0)' : '4.5'}, uTime * 0.8)) * 0.65 + noise(vec3(p * 13.0, uTime)) * 0.35;
      float inside = smoothstep(0.66, 0.50, r);
      float tear = smoothstep(0.0, 0.12, r - uTear * 0.60 + (n - 0.5) * 0.22);
      float rim = uTear > 0.0 ? tear * (1.0 - smoothstep(0.12, 0.30, r - uTear * 0.60 + (n - 0.5) * 0.22)) * (1.0 - uTear) : 0.0;
      float cover = inside * tear * 0.62;
      vec3 c = uHot * (pow(n, 2.4) * 1.5 * inside * tear + rim * 2.2) + uHot * 0.20 * smoothstep(1.25, 0.55, r) * smoothstep(0.40, 0.70, r);
      gl_FragColor = vec4(c * uFade, cover * uFade);
      ${MIXED}
    }`,
});

/** The falling body and its pieces. What is still beyond the circle is cut off. */
const bodyMaterial = (army) => new ShaderMaterial({
  uniforms: { uGate: { value: new Vector4() }, uWay: { value: new Vector3(0, 1, 0) }, uTime: { value: 0 }, uHeat: { value: 1 } },
  vertexShader: `attribute float deep; varying float vDeep; varying vec3 vN, vAt, vOwn;
    void main() {
      vec4 p = vec4(position, 1.0); vec3 n = normal;
      #ifdef USE_INSTANCING
        p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
      #endif
      vOwn = position; vDeep = deep;
      vec4 at = modelMatrix * p;
      vAt = at.xyz; vN = normalize(mat3(modelMatrix) * n);
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: `uniform vec4 uGate; uniform vec3 uWay; uniform float uTime, uHeat; varying float vDeep; varying vec3 vN, vAt, vOwn; ${NOISE}
    void main() {
      if (dot(vAt, uGate.xyz) > uGate.w) discard;
      vec3 n = normalize(vN), eye = normalize(cameraPosition - vAt);
      float sun = max(0.0, dot(n, normalize(vec3(0.35, 0.8, 0.5)))), edge = pow(1.0 - max(0.0, dot(n, eye)), 2.5);
      ${army === 'ice'
    ? `float vein = noise(vOwn * vec3(26.0, 5.0, 26.0));
         float glint = pow(max(0.0, dot(reflect(-eye, n), normalize(vec3(0.35, 0.8, 0.5)))), 24.0);
         vec3 c = mix(vec3(0.025, 0.12, 0.34), vec3(0.34, 0.68, 0.98), 0.20 + 0.80 * sun) * (0.65 + 0.6 * vein);
         c += vec3(0.30, 0.68, 1.0) * edge * 1.1 + vec3(1.0) * glint * 1.6 + vec3(0.02, 0.10, 0.26);`
    : `float grain = noise(vOwn * 9.0) * 0.6 + noise(vOwn * 27.0) * 0.4;
         float open = smoothstep(0.20 + 0.10 * grain, 0.02, vDeep);
         float front = smoothstep(0.35, 1.0, dot(n, -uWay)) * uHeat;
         vec3 c = vec3(0.060, 0.048, 0.044) * (0.35 + 1.3 * sun) * (0.5 + grain) + vec3(0.30, 0.07, 0.015) * edge;
         float hot = clamp(open * (0.75 + 0.25 * sin(uTime * 14.0 + vOwn.x * 9.0)) + front * (0.25 + 0.55 * grain), 0.0, 1.0) * mix(0.25, 1.0, uHeat);
         c = mix(c, mix(vec3(0.95, 0.09, 0.01), vec3(2.6, 1.25, 0.32), hot * hot), smoothstep(0.05, 0.6, hot));`}
      gl_FragColor = vec4(c, 1.0);
      ${DONE}
    }`,
});

/** A flat band behind the body that always shows its broad side: threads of frost, or rolling fire. */
const tailMaterial = (army) => new ShaderMaterial({
  ...BOTH, side: DoubleSide,
  uniforms: { uHead: { value: new Vector3() }, uWay: { value: new Vector3(0, 1, 0) }, uSize: { value: new Vector2(1, 1) }, uGate: { value: new Vector4() }, uTime: { value: 0 }, uFade: { value: 0 } },
  vertexShader: `uniform vec3 uHead, uWay; uniform vec2 uSize; varying vec2 vUv; varying vec3 vAt;
    void main() {
      vUv = vec2(position.x * 2.0, position.y + 0.5);
      vec3 p = uHead + uWay * uSize.y * vUv.y;
      vec3 side = normalize(cross(uWay, cameraPosition - p));
      p += side * vUv.x * uSize.x * ${army === 'ice' ? '(1.0 - 0.45 * vUv.y)' : '(0.62 + 0.75 * sqrt(vUv.y))'};
      vAt = p;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: `uniform vec4 uGate; uniform float uTime, uFade; varying vec2 vUv; varying vec3 vAt; ${NOISE}
    void main() {
      if (dot(vAt, uGate.xyz) > uGate.w) discard;
      float d = abs(vUv.x), y = vUv.y;
      ${army === 'ice'
    ? `float thread = noise(vec3(vUv.x * 9.0, y * 1.6 - uTime * 7.0, 2.0)) * 0.6 + noise(vec3(vUv.x * 26.0, y * 3.0 - uTime * 11.0, 5.0)) * 0.4;
         float a = pow(1.0 - d, 1.6) * pow(1.0 - y, 1.3) * smoothstep(0.0, 0.10, y);
         float bright = a * smoothstep(0.34, 0.78, thread) * 1.7 + a * a * 0.35;
         vec3 c = mix(vec3(0.16, 0.48, 1.0), vec3(0.85, 0.96, 1.0), clamp(bright * 1.1, 0.0, 1.0)) * bright;
         float cover = a * 0.22 * thread;`
    : `float roll = noise(vec3(vUv.x * 2.4, y * 3.6 - uTime * 6.5, uTime * 2.0)) * 0.62 + noise(vec3(vUv.x * 6.5, y * 8.5 - uTime * 12.0, 7.0)) * 0.38;
         float shape = smoothstep(1.0, 0.25, d + (roll - 0.5) * 1.1 + y * 0.25) * smoothstep(1.0, 0.55, y);
         float heat = clamp(shape * (1.35 - 1.35 * y) * (0.45 + 1.1 * roll), 0.0, 1.2);
         vec3 c = mix(vec3(0.75, 0.07, 0.01), vec3(2.0, 0.95, 0.24), heat * heat) * smoothstep(0.10, 0.55, heat) + vec3(0.016, 0.011, 0.010) * shape;
         float cover = shape * mix(0.35, 0.85, smoothstep(0.15, 0.75, y));
#ifdef TONE_MAPPING
 c *= vec3(1.0, 0.66, 0.45); // drawn straight to the screen, fire would turn yellow
#endif
`}
      gl_FragColor = vec4(c * uFade, cover * uFade);
      ${MIXED}
    }`,
});

/** A shadow that grows, and after the blow what is left on the ground: frost, or cracks that cool. */
const groundMaterial = (army) => new ShaderMaterial({
  ...BOTH, polygonOffset: true, polygonOffsetFactor: -2,
  uniforms: { uShade: { value: 0 }, uAge: { value: -1 }, uFade: { value: 0 }, uHeat: { value: 0 }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float uShade, uAge, uFade, uHeat, uTime; varying vec2 vAt; ${NOISE}
    void main() {
      float r = length(vAt);
      vec2 way = vAt / max(r, 1e-3);
      float rag = noise(vec3(way * ${army === 'ice' ? '4.5' : '2.6'}, 1.0)) - 0.5;
      float shade = 0.80 * uShade * smoothstep(0.10 + 0.52 * uShade, 0.52 * uShade * uShade - 0.02, r + rag * 0.10);
      vec3 c = vec3(0.0);
      if (uAge >= 0.0) {
        float reach = (1.0 - exp(-uAge * 11.0)) * ${army === 'ice' ? '1.10' : '0.98'};
        ${army === 'ice'
    ? `float needle = noise(vec3(way * 13.0, r * 2.2)) * 0.6 + noise(vec3(way * 34.0, r * 5.0)) * 0.4;
           float edge = reach * (0.52 + 0.75 * needle);
           float a = smoothstep(edge, edge * 0.55, r) * (0.35 + 0.65 * smoothstep(0.35, 0.75, needle + 0.25 * noise(vec3(vAt * 24.0, 3.0))));
           c = vec3(0.40, 0.70, 1.0) * a * 0.30 * uFade;
           shade = max(shade, a * 0.42 * uFade);`
    : `vec2 q = vAt * 3.4 + vec2(noise(vec3(vAt * 5.0, 0.0)), noise(vec3(vAt * 5.0, 9.0))) * 0.55;
           vec2 cell = floor(q), f = fract(q); float near = 9.0, next = 9.0;
           for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
             vec2 o = vec2(float(i), float(j));
             float d = length(o + vec2(hash(vec3(cell + o, 1.0)), hash(vec3(cell + o, 2.0))) - f);
             if (d < near) { next = near; near = d; } else if (d < next) next = d;
           }
           float reachAt = smoothstep(reach, reach * 0.45, r + rag * 0.35);
           float crack = smoothstep(0.115 * reachAt, 0.0, next - near) * step(0.02, reachAt);
           float glow = smoothstep(0.42, 0.0, next - near) * reachAt;
           c = (mix(vec3(0.55, 0.03, 0.0), vec3(2.8, 1.05, 0.20), uHeat) * crack * (0.12 + uHeat) + vec3(0.55, 0.09, 0.01) * glow * uHeat * uHeat) * uFade;
           shade = max(shade, uFade * max(crack * 0.9, reachAt * 0.62));`}
      }
      gl_FragColor = vec4(c, shade);
      ${MIXED}
    }`,
});

/** Fire that swells up over the square, or a cold cloud that is blown apart. */
const burstMaterial = (army) => new ShaderMaterial({
  ...BOTH,
  uniforms: { uAge: { value: 0 }, uTime: { value: 0 } },
  vertexShader: `uniform float uAge; varying vec3 vOwn, vN, vAt; ${NOISE}
    void main() {
      vOwn = position;
      vec3 p = position * (0.72 + 0.55 * noise(position * 3.1 + vec3(0.0, -uAge * 2.2, 0.0)));
      vec4 at = modelMatrix * vec4(p, 1.0); vAt = at.xyz; vN = normalize(mat3(modelMatrix) * position);
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: `uniform float uAge; varying vec3 vOwn, vN, vAt; ${NOISE}
    void main() {
      float n = noise(vOwn * 3.4 + vec3(0.0, -uAge * 2.6, 0.0)) * 0.50 + noise(vOwn * 8.0 - uAge) * 0.30 + noise(vOwn * 19.0 + uAge) * 0.20;
      float left = smoothstep(uAge * 1.30 - 0.34, uAge * 1.30 + 0.16, n);
      float face = max(0.0, dot(normalize(vN), normalize(cameraPosition - vAt)));
      float heat = clamp((1.20 - uAge * 1.05) * (0.35 + n), 0.0, 1.0);
      ${army === 'ice'
    ? 'float cover = left * (0.10 + 0.34 * pow(1.0 - face, 1.5)) * (1.0 - uAge); vec3 c = vec3(0.50, 0.76, 1.0) * cover;'
    : `vec3 c = mix(vec3(0.045, 0.034, 0.032), mix(vec3(0.80, 0.07, 0.008), vec3(1.7, 0.62, 0.10), heat * heat * (0.35 + 0.75 * face)), smoothstep(0.10, 0.60, heat));
         float cover = left * smoothstep(0.0, 0.45, face) * pow(1.0 - uAge, 0.8) * 0.90; c *= cover;
#ifdef TONE_MAPPING
 c *= vec3(1.0, 0.66, 0.45); // drawn straight to the screen, fire would turn yellow
#endif
`}
      gl_FragColor = vec4(c, cover);
      ${MIXED}
    }`,
});

/** Small things in the air. Each knows when it begins, where, and how it moves; the graphics card does the rest. */
const moteMaterial = () => new ShaderMaterial({
  ...BOTH,
  uniforms: { uTime: { value: 0 }, uPixels: { value: 800 }, uUnit: { value: 1 } },
  vertexShader: `attribute vec4 birth; attribute vec4 move; attribute vec4 paint; uniform float uTime, uPixels, uUnit; varying vec4 vPaint; varying float vSoft;
    void main() {
      float age = uTime - birth.x, k = age / birth.y;
      if (k < 0.0 || k > 1.0) { gl_Position = vec4(0.0, 0.0, 9.0, 1.0); gl_PointSize = 0.0; return; }
      float drag = (1.0 - exp(-3.0 * age)) / 3.0;
      vec3 p = position + move.xyz * drag + vec3(0.0, move.w * age * age * 0.5, 0.0);
      p.y = max(p.y, 0.015);
      vec4 v = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * v;
      vSoft = birth.w;
      float size = birth.z * uUnit * (birth.w > 0.5 ? 0.45 + 1.1 * sqrt(k) : 1.0 - 0.7 * k);
      gl_PointSize = min(size * uPixels * projectionMatrix[1][1] * 0.5 / max(0.2, -v.z), uPixels * 0.4);
      vPaint = vec4(paint.rgb * smoothstep(1.0, 0.5, k), paint.a * (birth.w > 0.5 ? (1.0 - k) * smoothstep(0.0, 0.12, k) : smoothstep(1.0, 0.7, k)));
    }`,
  fragmentShader: `varying vec4 vPaint; varying float vSoft;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = vSoft > 0.5 ? smoothstep(1.0, 0.1, d) : smoothstep(1.0, 0.35, d);
      // A spark only adds light; smoke and ash also cover what is behind them.
      gl_FragColor = vec4(vPaint.rgb * a * (vSoft > 0.5 ? vPaint.a : 1.0), vSoft > 0.5 ? a * vPaint.a : a * vPaint.a);
      ${MIXED}
    }`,
});

const MOTES = 520;
const PIECES = 34;
const SPIKES = 20; // the first of them stand round the victim for a moment

const place = new Matrix4();
const at = new Vector3();
const size = new Vector3();
const turn = new Quaternion();
const lean = new Quaternion();
const axis = new Vector3();

export class Meteor {
  constructor(army) {
    this.army = army;
    const ice = army === 'ice';
    this.group = new Group();
    this.group.visible = false;
    this.times = TIMES.full;
    this.way = new Vector3(0, 0.83, 0.56); // from the square to the circle
    this.particles = 1;

    this.seal = sealGeometry(army);
    this.circle = new Group();
    this.lines = new Mesh(this.seal, sealMaterial(army));
    this.veil = new Mesh(new PlaneGeometry(2.6, 2.6), veilMaterial(army));
    this.veil.renderOrder = 4;
    this.lines.renderOrder = 5;
    this.circle.add(this.veil, this.lines);
    this.mark = new Mesh(this.seal, sealMaterial(army));
    this.mark.rotation.x = -Math.PI / 2;
    this.mark.position.y = 0.016;
    this.mark.scale.setScalar(0.52);
    this.mark.renderOrder = 4;
    this.ground = new Mesh(new PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2), groundMaterial(army));
    this.ground.position.y = 0.009;
    this.ground.renderOrder = 3;

    this.body = bodyMaterial(army);
    this.rock = new Mesh(ice ? dartGeometry() : lumpGeometry(), this.body);
    this.tail = new Mesh(new PlaneGeometry(1, 1, 1, 18), tailMaterial(army));
    this.tail.renderOrder = 6;
    this.pieces = new InstancedMesh(ice ? shardGeometry() : lumpGeometry(3, 19), this.body, PIECES);
    this.pieces.instanceMatrix.setUsage(DynamicDrawUsage);
    this.burst = new Mesh(new IcosahedronGeometry(1, 5), burstMaterial(army));
    this.burst.position.y = 0.30;
    this.burst.renderOrder = 7;
    this.motes = this.#motes();
    this.motes.renderOrder = 8;
    this.group.add(this.circle, this.mark, this.ground, this.rock, this.tail, this.pieces, this.burst, this.motes);
    for (const [name, part] of Object.entries({ meteor: this.group, circle: this.circle, rock: this.rock })) part.name = name;
    this.group.traverse((o) => { o.frustumCulled = false; });
    this.#shape(seeded(ice ? 21 : 34));
    this.stop();
  }

  #motes() {
    const g = new BufferGeometry();
    for (const [name, n] of [['position', 3], ['birth', 4], ['move', 4], ['paint', 4]]) g.setAttribute(name, new BufferAttribute(new Float32Array(MOTES * n), n));
    return new Points(g, moteMaterial());
  }

  /** How the crown of spikes stands and where the pieces fly. */
  #shape(random) {
    const ice = this.army === 'ice';
    this.bits = Array.from({ length: PIECES }, (_, i) => {
      const a = i * 2.39996 + random() * 0.5;
      const out = new Vector3(Math.cos(a), 0, Math.sin(a));
      if (ice && i < SPIKES) {
        const k = i / SPIKES;
        const outer = i % 2;
        const slope = outer ? 0.62 + 0.25 * random() : 0.24 + 0.16 * random();
        return {
          spike: true, at: out.clone().multiplyScalar(outer ? 0.30 : 0.23), way: UP.clone().multiplyScalar(Math.cos(slope)).addScaledVector(out, Math.sin(slope)),
          tall: outer ? 0.34 + 0.22 * random() : 0.52 + 0.40 * random(), wide: 0.62 + 0.4 * random(), from: 0.02 + 0.07 * k, spin: random() * 6,
        };
      }
      const far = 0.45 + 0.75 * random();
      return {
        out, far, up: (ice ? 1.3 : 2.2) + (ice ? 1.6 : 2.0) * random(), size: ice ? 0.16 + 0.24 * random() : 0.045 + 0.085 * random() ** 2, spin: 3 + 9 * random(),
        axis: new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), from: ice && i % 2 ? 1 : 0,
      };
    });
  }

  /**
   * target: the middle of the square; way: the flat direction from there to the circle; steep: how
   * far the path rises, in degrees; unit: how large a square is here; times: TIMES.full or .fast.
   */
  start({ target, way, steep = 56, unit = 1, times = TIMES.full }) {
    this.times = times;
    this.unit = unit;
    this.group.position.copy(target);
    this.group.scale.setScalar(unit);
    this.aim(way, steep);
    this.warming = 0;
    this.on = true;
    this.group.visible = true;
    this.#fill();
    this.show(0);
  }

  /** Choose where in the sky it comes from. */
  aim(way, steep = 56) {
    const a = steep * Math.PI / 180;
    this.way.copy(way).setY(0).normalize().multiplyScalar(Math.cos(a)).setY(Math.sin(a));
    this.group.updateMatrixWorld(true);
    this.circle.position.copy(this.way).multiplyScalar(HIGH);
    // The face of the circle looks along the path.
    const left = new Vector3().crossVectors(UP, this.way).normalize();
    const up = new Vector3().crossVectors(this.way, left);
    this.facing = new Quaternion().setFromRotationMatrix(place.makeBasis(left, up, this.way));
    this.fall = new Quaternion().setFromUnitVectors(UP, this.way);
    this.circle.quaternion.copy(this.facing);
    const gate = this.group.localToWorld(this.circle.position.clone());
    for (const { uniforms } of [this.body, this.tail.material]) {
      uniforms.uGate.value.set(this.way.x, this.way.y, this.way.z, this.way.dot(gate));
      uniforms.uWay.value.copy(this.way);
    }
    if (this.on) this.#fill();
  }

  /** The middle of the circle, in the world. */
  get gate() {
    return this.group.position.clone().addScaledVector(this.way, HIGH * this.unit);
  }

  /** How far the point of the meteor is from the ground along its path, in squares. Null when it is not there. */
  #far(t) {
    const { breach, hit } = this.times;
    if (t < breach) return null;
    const k = clamp01((t - breach) / (hit - breach));
    // The ice falls like a spear, faster and faster; the rock is heavy and comes at one great pace.
    return (HIGH + BEHIND) * (1 - (this.army === 'ice' ? k ** 1.9 : 0.45 * k + 0.55 * k * k));
  }

  /** Where the point of the meteor is, in the world: exactly on the middle of the square when it hits. */
  point(t) {
    const far = this.#far(Math.min(t, this.times.hit)) ?? HIGH + BEHIND;
    return this.group.position.clone().addScaledVector(this.way, far * this.unit);
  }

  /** Small things: what rises with the ring, what the meteor sheds, and what the blow throws up. */
  #fill() {
    const { position, birth, move, paint } = this.motes.geometry.attributes;
    const { rise, breach, hit, burst, home } = this.times;
    const ice = this.army === 'ice';
    const random = seeded(ice ? 5 : 8);
    const pace = this.times === TIMES.fast ? 0.55 : 1;
    const c = new Color();
    const some = (wide) => at.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(wide * 2);
    let n = 0;
    const add = (p, when, life, wide, soft, v, fall, color, power, cover) => {
      c.set(color).multiplyScalar(power);
      position.setXYZ(n, p.x, p.y, p.z);
      birth.setXYZW(n, when, life * pace, wide, soft);
      move.setXYZW(n, v.x / pace, v.y / pace, v.z / pace, fall / pace);
      paint.setXYZW(n, c.r, c.g, c.b, cover);
      n++;
    };
    // Every fourth of them goes first when there is room for fewer, so no kind is ever missing.
    for (let i = 0; i < MOTES; i++) {
      const kind = i % 10;
      const p = new Vector3();
      const v = new Vector3();
      const u = random();
      const a = random() * TAU;
      if (kind === 0) { // round the circle while it is drawn
        p.set(Math.cos(a), Math.sin(a), 0).multiplyScalar(WIDE * (0.7 + 0.35 * u)).applyQuaternion(this.facing).add(this.circle.position);
        v.copy(some(0.25)).addScaledVector(this.way, -0.5);
        add(p, mix(rise[1] - 0.1, breach + 0.2, u), 0.5 + 0.5 * random(), 0.05, 0, v, ice ? -0.6 : 0.9, HOT[this.army], 1.6, 0);
      } else if (kind < 4) { // shed on the way
        const when = mix(breach + 0.02, hit, 0.08 + 0.92 * u);
        p.copy(this.way).multiplyScalar(Math.min(HIGH, this.#far(when) + (ice ? 0.9 : 0.7) * random())).add(some(ice ? 0.13 : 0.22));
        if (kind === 1) {
          if (ice) add(p, when, 0.7 + 0.5 * random(), 0.30 + 0.2 * random(), 1, v.copy(some(0.25)), -0.15, 0xa9d4ff, 0.55, 0.16);
          else add(p, when, 0.8 + 0.7 * random(), 0.42 + 0.4 * random(), 1, v.copy(some(0.4)).setY(0.35), 0.3, 0x2a211e, 0.9, 0.55);
        } else {
          v.copy(some(ice ? 0.35 : 0.9)).addScaledVector(this.way, ice ? 0.3 : 0.9);
          add(p, when, 0.45 + 0.6 * random(), ice ? 0.026 + 0.03 * random() : 0.035 + 0.045 * random(), 0, v, ice ? -1.4 : 0.8, ice ? 0xbfe4ff : 0xff7a22, 2.2, 0);
        }
      } else if (kind < 8) { // the blow
        const slope = ice ? 0.25 + 0.6 * random() : 0.5 + 1.2 * random();
        v.set(Math.cos(a), slope, Math.sin(a)).normalize().multiplyScalar((ice ? 3.6 : 3.0) * (0.3 + 0.9 * random()));
        p.set(Math.cos(a) * 0.2, 0.05 + 0.25 * random(), Math.sin(a) * 0.2);
        if (kind === 4) {
          if (ice) add(p, hit, 0.9 + 0.7 * random(), 0.45 + 0.45 * random(), 1, v.multiplyScalar(0.62), -0.1, 0xb5d9ff, 0.60, 0.20);
          else add(p, hit + 0.05 * random(), 1.0 + 0.8 * random(), 0.40 + 0.45 * random(), 1, v.multiplyScalar(0.80).setY(0.7 + 1.3 * random()), 0.5, 0x4a3d37, 0.9, 0.34);
        } else add(p, hit, ice ? 0.5 + 0.7 * random() : 0.8 + 1.0 * random(), ice ? 0.035 : 0.030 + 0.045 * random(), 0, v, ice ? -5 : -0.6 + 1.6 * random(), ice ? 0xc9e8ff : 0xff6a18, 2.4, 0);
      } else { // the end of the victim: ice dust that sinks, ash that is carried off
        const high = random();
        p.set(Math.cos(a) * 0.2 * u, 0.1 + 1.0 * high, Math.sin(a) * 0.2 * u);
        const when = burst + (ice ? 0.03 : 0.34 * (1 - high)) * pace;
        if (ice) add(p, when, 0.7 + 0.5 * random(), kind === 8 ? 0.032 : 0.28, kind === 8 ? 0 : 1, v.set(Math.cos(a), 0.5 * random(), Math.sin(a)).multiplyScalar(1.5 * random()), kind === 8 ? -5 : -0.4, 0xb9dcff, kind === 8 ? 1.8 : 0.5, kind === 8 ? 0 : 0.18);
        else add(p, when, 0.8 + 0.6 * random(), kind === 8 ? 0.055 : 0.032, 0, v.copy(this.way).setY(0).multiplyScalar(-0.9 * random()).add(some(0.5)).setY(0.5 + 0.7 * random()), 0.5, kind === 8 ? 0x4a4542 : 0xff5a14, kind === 8 ? 0.5 : 2.0, kind === 8 ? 0.9 : 0);
      }
    }
    for (const attribute of [position, birth, move, paint]) attribute.needsUpdate = true;
    this.home = home;
  }

  /**
   * Everything at `t` seconds after the staff hit the ground. ring: where the staff would hold its
   * ring now, { at, turn, scale, face } in the world. Returns where the ring is instead, or null when it is at home.
   */
  show(t, ring = null) {
    const { times, army } = this;
    const { rise, draw, breach, hit, burst, home, gone } = times;
    const ice = army === 'ice';
    const fast = times === TIMES.fast ? 0.5 : 1;
    if (t >= gone) { this.group.visible = false; return null; }
    this.group.visible = true;
    this.time = t;
    const after = t - hit;

    // The circle.
    const away = smooth((t - home[0]) / ((home[1] - home[0]) * 0.55));
    const drawn = clamp01((t - draw[0]) / (draw[1] - draw[0]));
    const open = smooth((t - breach) / (0.22 * fast));
    const shock = Math.exp(-Math.max(0, t - breach) / (0.12 * fast)) * open;
    const spin = 0.55 * t / fast + 1.6 * smooth((t - rise[0]) / (breach - rise[0]));
    this.circle.visible = drawn > 0 && away < 1;
    this.circle.scale.setScalar(WIDE * (0.72 + 0.28 * smooth(drawn * 1.3) + 0.16 * shock) * (1 - 0.75 * away));
    const line = this.lines.material.uniforms;
    line.uDraw.value = drawn;
    line.uOpen.value = open;
    line.uSpin.value = spin;
    line.uFade.value = (1 - away) * (1 + 0.5 * shock) * (1 - 0.45 * smooth((t - breach - 0.1) / 0.4));
    const veil = this.veil.material.uniforms;
    veil.uTime.value = t / fast;
    veil.uFade.value = smooth(drawn * 1.2) * (1 - away);
    veil.uTear.value = open;

    // Its mark on the ground, and the shadow.
    const mark = this.mark.material.uniforms;
    const marked = clamp01((t - draw[0] - 0.02) / (draw[1] - draw[0]));
    this.mark.visible = marked > 0 && after < 0.12;
    this.mark.scale.setScalar(0.52 * (1 + 0.10 * (1 - smooth(marked))));
    mark.uDraw.value = marked;
    mark.uSpin.value = -spin;
    mark.uFade.value = 0.85 * (1 - clamp01(after / 0.12));
    const ground = this.ground.material.uniforms;
    const near = clamp01((t - draw[1] + 0.15 * fast) / (hit - draw[1] + 0.15 * fast));
    ground.uShade.value = after < 0 ? near : Math.max(0, 1 - after / (0.10 * fast));
    ground.uAge.value = after < 0 ? -1 : after / fast;
    ground.uFade.value = 1 - smooth((t - mix(burst, gone, 0.35)) / ((gone - burst) * 0.60));
    ground.uHeat.value = Math.exp(-Math.max(0, after - 0.12) * 1.7 / fast);
    ground.uTime.value = t;
    this.ground.visible = near > 0;

    // The meteor.
    const far = this.#far(t);
    const falling = far !== null && after < 0;
    const { uTime, uHeat } = this.body.uniforms;
    uTime.value = t;
    uHeat.value = after < 0 ? 1 : Math.exp(-after * 1.5 / fast);
    this.rock.visible = falling;
    if (falling) {
      this.rock.position.copy(this.way).multiplyScalar(far);
      if (ice) this.rock.quaternion.copy(this.fall).multiply(turn.setFromAxisAngle(UP, t * 5.5 / fast));
      else {
        // The rock tumbles round its own middle and does not fly quite straight.
        const free = clamp01(far / (HIGH + BEHIND));
        axis.crossVectors(this.way, UP).normalize();
        this.rock.position.addScaledVector(this.way, THICK.volcano * 0.9).addScaledVector(axis, 0.11 * Math.sin(free * 9) * free);
        this.rock.quaternion.setFromAxisAngle(axis, -t * 6.5 / fast).multiply(turn.setFromAxisAngle(UP, t * 2.6 / fast));
        this.rock.scale.set(0.88, 1.18, 0.96).multiplyScalar(THICK.volcano);
      }
    }
    const tail = this.tail.material.uniforms;
    this.tail.visible = far !== null && after < 0.22;
    tail.uHead.value.copy(this.rock.position).addScaledVector(this.way, ice ? 0.35 : -0.05).applyMatrix4(this.group.matrixWorld);
    tail.uSize.value.set(ice ? 0.40 : 0.74, ice ? 3.3 : 2.5).multiplyScalar(this.unit);
    tail.uTime.value = t / fast;
    tail.uFade.value = clamp01((t - breach) / 0.10) * (1 - clamp01(after / 0.22));

    // The blow.
    const swell = after / ((ice ? 0.42 : 0.46) * fast);
    this.burst.visible = swell >= 0 && swell < 1;
    this.burst.scale.setScalar((ice ? 0.95 : 0.88) * (0.25 + 0.75 * (1 - (1 - clamp01(swell)) ** 3)));
    if (!ice) this.burst.position.y = 0.30 + 0.45 * clamp01(swell);
    this.burst.material.uniforms.uAge.value = clamp01(swell);
    this.#pieces(after / fast, (burst - hit) / fast);
    this.motes.geometry.setDrawRange(0, Math.round(MOTES * Math.max(0.35, this.particles)));
    this.motes.material.uniforms.uTime.value = t;
    this.motes.material.uniforms.uUnit.value = this.unit;

    return ring && this.#ring(t, ring, spin);
  }

  #pieces(after, breaks) {
    this.pieces.visible = after >= 0 && after < 1.45;
    if (!this.pieces.visible) return;
    const ice = this.army === 'ice';
    this.bits.forEach((bit, i) => {
      if (bit.spike) {
        const k = clamp01((after - bit.from) / 0.09);
        const grown = k * (1 + 0.25 * Math.sin(k * Math.PI)); // shoots up a little too far
        const whole = after < breaks + 0.02 + 0.05 * (i % 3) ? 1 : 0;
        turn.setFromUnitVectors(UP, bit.way).multiply(lean.setFromAxisAngle(UP, bit.spin));
        // The crystal stands on its blunt end: its point goes up.
        lean.setFromAxisAngle(AHEAD, Math.PI);
        at.copy(bit.at).addScaledVector(bit.way, bit.tall * grown);
        size.set(bit.wide, Math.max(1e-4, bit.tall * grown * 1.15), bit.wide).multiplyScalar(whole * (grown > 0 ? 1 : 0));
        place.compose(at, turn.multiply(lean), size);
      } else {
        const s = after - (bit.from ? breaks : 0);
        const flight = 2 * bit.up / 8.5; // seconds until it is down again
        const k = Math.max(0, s) / flight;
        const slide = k > 1 ? 0.12 * (1 - Math.exp(-(k - 1) * 3)) : 0;
        at.copy(bit.out).multiplyScalar(0.12 + bit.far * (Math.min(1, k) + slide));
        at.y = (ice && bit.from ? 0.35 : 0.10) * Math.max(0, 1 - k) + 0.03 + Math.max(0, bit.up * s - 4.25 * s * s);
        turn.setFromAxisAngle(bit.axis, bit.spin * Math.min(s, flight * 1.05));
        size.setScalar(s < 0 ? 0 : bit.size * (1 - smooth((s - flight * 0.95) / 0.5)));
        place.compose(at, turn, size);
      }
      this.pieces.setMatrixAt(i, place);
    });
    this.pieces.instanceMatrix.needsUpdate = true;
  }

  /** The real ring of the staff goes up, becomes the rim of the gate, and comes back. */
  #ring(t, ring, spin) {
    const { rise, home, breach } = this.times;
    if (t < rise[0] || t >= home[1]) return null;
    const gate = this.gate;
    const out = clamp01((t - rise[0]) / (rise[1] - rise[0]));
    const back = clamp01((t - home[0]) / (home[1] - home[0]));
    const k = t < home[0] ? smooth(out) : 1 - smooth(back) ** 0.8;
    // Straight up from the staff first, then over to its place; on the way back in one curve.
    const over = t < home[0] ? smooth((out - 0.15) / 0.85) : k;
    const spot = new Vector3(mix(ring.at.x, gate.x, over), mix(ring.at.y, gate.y, k) + 0.25 * this.unit * Math.sin(Math.PI * k), mix(ring.at.z, gate.z, over));
    const facing = this.facing.clone().multiply(turn.setFromAxisAngle(AHEAD, spin * 1.4 + 9 * k)).multiply(lean.setFromUnitVectors(ring.face, AHEAD));
    const large = RIM * WIDE * this.unit / (RING * ring.scale) * (1 + 0.10 * Math.exp(-(((t - breach - 0.06) / 0.09) ** 2)));
    return { at: spot, turn: ring.turn.clone().slerp(facing, smooth(k * 1.2)), size: mix(1, large, k * k) };
  }

  /** Draw it for three frames where nobody can see it, so that the first real one does not stall. */
  warm() {
    if (this.on) return;
    this.group.position.set(0, -60, 0);
    this.group.scale.setScalar(0.01);
    this.group.visible = true;
    for (const o of this.group.children) o.visible = true;
    this.warming = 3;
  }

  /** Once for every frame, before it is drawn. */
  update() {
    if (!this.warming || this.on) return;
    if (--this.warming === 0) this.stop();
  }

  stop() {
    this.on = false;
    this.warming = 0;
    this.time = null;
    this.group.visible = false;
  }

  resize(pixels) {
    this.motes.material.uniforms.uPixels.value = pixels;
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
