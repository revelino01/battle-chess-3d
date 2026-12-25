import { AdditiveBlending, Color, ConeGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, ShaderMaterial, TorusGeometry, Vector3 } from 'three';
import { seeded } from '../duel/noise.js';
import { clamp01, smooth } from '../duel/tracks.js';

const START = 0.85; // metres ahead of the caster
const END = 3.0;
const RACE = 0.55; // seconds for the spell to reach its end
const LAST = 3.4;
const COUNT = 30;

const place = new Matrix4();
const turn = new Quaternion();
const size = new Vector3();
const at = new Vector3();
const way = new Vector3();
const UP = new Vector3(0, 1, 0);

/**
 * A ring of light leaves the runes over the staff, dives and runs ahead over the ground; where it
 * has been, ice grows in a line, or the ground cracks and stone and fire come out.
 */
export class Spell {
  constructor(army) {
    this.army = army;
    this.group = new Group();
    this.group.visible = false;
    const ice = army === 'ice';
    const random = seeded(ice ? 21 : 34);
    const shape = new ConeGeometry(0.5, 1, ice ? 6 : 5, 1).translate(0, 0.5, 0);
    this.stones = new InstancedMesh(shape, new MeshStandardMaterial(ice
      ? { color: 0x9fd4ff, emissive: 0x1c62b8, emissiveIntensity: 0.55, roughness: 0.12, metalness: 0.05, flatShading: true }
      : { color: 0x1a1615, emissive: 0x2a0600, emissiveIntensity: 0.6, roughness: 0.75, metalness: 0, flatShading: true }), COUNT);
    this.stones.instanceMatrix.setUsage(DynamicDrawUsage);
    this.stones.frustumCulled = false;
    this.stones.castShadow = true;
    this.spikes = Array.from({ length: COUNT }, (_, i) => {
      // A third of them stand together at the end.
      const last = i >= COUNT * 0.62;
      const k = last ? 1 : i / (COUNT * 0.62);
      const side = (random() - 0.5) * (last ? 0.75 : 0.16 + 0.24 * k);
      const z = last ? END + (random() - 0.5) * 0.65 : START + (END - START - 0.3) * k;
      const away = last ? Math.hypot(side, z - END) : 0;
      const tall = last ? (0.95 - 0.9 * away) * (0.7 + 0.5 * random()) : (0.14 + 0.34 * k) * (0.7 + 0.6 * random());
      return {
        at: new Vector3(side, -0.02, z), tall, wide: (ice ? 0.20 : 0.30) * (0.35 + 0.65 * tall) * (0.8 + 0.4 * random()),
        way: new Vector3(side * (last ? 1.1 : 1.6) + (random() - 0.5) * 0.25, 1, (last ? (z - END) * 1.1 : 0.45) + (random() - 0.5) * 0.2).normalize(),
        from: RACE * (last ? 0.92 + 0.35 * away : k * 0.9), spin: random() * 6,
      };
    });
    // Light on the ground: frost that spreads, or an open crack.
    this.trace = new Mesh(new PlaneGeometry(1.5, END - START + 1.3, 1, 1).rotateX(-Math.PI / 2).translate(0, 0.012, (START + END) / 2 + 0.25), new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uFront: { value: 0 }, uFade: { value: 1 }, uTime: { value: 0 }, uColor: { value: new Color(ice ? 0x3f9dff : 0xff4a0c) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uFront, uFade, uTime; uniform vec3 uColor; varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
        void main() {
          float along = 1.0 - vUv.y;
          float side = (vUv.x - 0.5) * 1.5;
          float n = noise(vec2(along * 26.0, 3.0)) - 0.5, fine = noise(vec2(vUv.x * 60.0, along * 130.0));
          float open = smoothstep(uFront, uFront - 0.10, along) * smoothstep(0.0, 0.05, along);
          float end = exp(-pow((along - 0.76) / 0.15, 2.0));
          ${ice
    ? `float wide = 0.10 + 0.16 * along + 0.34 * end;
             float a = smoothstep(wide, wide * 0.2, abs(side) + 0.10 * noise(vec2(vUv.x * 22.0, along * 48.0))) * (0.20 + 0.45 * smoothstep(0.55, 0.95, fine));`
    : `float d = abs(side + n * 0.12);
             float wide = (0.010 + 0.022 * along + 0.05 * end) * (0.6 + 0.8 * noise(vec2(along * 60.0, 9.0)));
             float a = smoothstep(wide, wide * 0.4, d) * (1.5 + 0.4 * sin(uTime * 9.0 + along * 30.0)) + 0.20 * exp(-d * (13.0 - 7.0 * end));`}
          a *= open * uFade * smoothstep(1.0, 0.92, along);
          gl_FragColor = vec4(uColor * a, a);
        }`,
    }));
    this.wave = new Mesh(new TorusGeometry(0.23, 0.020, 6, 40), new MeshBasicMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, color: ice ? 0x7cc4ff : 0xff7a2a }));
    this.source = new Vector3(0, 1.8, 0.4);
    this.group.add(this.stones, this.trace, this.wave);
  }

  /** `matrix`: where the caster stands and which way he looks; `from`: his ring, in his own space; `stretch`: for a longer or shorter way. */
  start(matrix, { from, stretch = 1 } = {}) {
    matrix.decompose(this.group.position, this.group.quaternion, this.group.scale);
    this.group.scale.z *= stretch;
    if (from) this.source.set(from.x, from.y, from.z / stretch);
    this.group.updateMatrixWorld(true);
    this.time = 0;
    this.group.visible = true;
    this.update(0);
  }

  stop() {
    this.group.visible = false;
  }

  /** Where the spell is now, in the world, from its start (0) to its end (1). */
  point(k, height = 0.1) {
    return new Vector3(0, height, START + (END - START) * k).applyMatrix4(this.group.matrixWorld);
  }

  update(delta) {
    if (!this.group.visible) return;
    this.time += delta;
    const t = this.time;
    if (t > LAST) {
      this.stop();
      return;
    }
    // The ring dives to the ground, lies down while it runs, and opens where the spell ends.
    const run = clamp01(t / (RACE * 0.95));
    const dive = smooth(clamp01(run * 2.2));
    const open = smooth(clamp01((t - RACE * 0.85) / 0.35));
    this.wave.position.set(this.source.x * (1 - dive), this.source.y + (0.14 - this.source.y) * dive, this.source.z + (END - this.source.z) * run ** 1.3);
    this.wave.rotation.x = (Math.PI / 2) * dive;
    this.wave.scale.setScalar(1 + 0.35 * dive + 1.9 * open);
    this.wave.material.opacity = 1 - open;
    this.wave.visible = open < 1;
    const gone = smooth(clamp01((t - 2.2) / 1.1));
    this.spikes.forEach((spike, i) => {
      const k = clamp01((t - spike.from) / 0.16);
      const grown = k * (1 + 0.22 * Math.sin(k * Math.PI)); // shoots up a little too far
      turn.setFromAxisAngle(UP, spike.spin).premultiply(new Quaternion().setFromUnitVectors(UP, way.copy(spike.way)));
      at.copy(spike.at).y -= gone * spike.tall * 1.05;
      size.set(spike.wide, Math.max(1e-4, spike.tall * grown), spike.wide).multiplyScalar(grown > 0 ? 1 : 0);
      this.stones.setMatrixAt(i, place.compose(at, turn, size));
    });
    this.stones.instanceMatrix.needsUpdate = true;
    const { uFront, uFade, uTime } = this.trace.material.uniforms;
    uFront.value = 0.08 + 1.0 * clamp01(t / (RACE * 1.25));
    uFade.value = 1 - gone;
    uTime.value = t;
  }
}
