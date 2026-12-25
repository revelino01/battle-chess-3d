// What the queens shoot. One long arrow of ice that leaves a thread of frost in the air, or a string of
// burning bolts and the fire that the last one starts. As with the meteor, everything follows from the
// time alone: any moment can be shown, and nothing is left when it stops.
import {
  BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, OctahedronGeometry, PlaneGeometry, Quaternion,
  ShaderMaterial, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from '../duel/noise.js';
import { clamp01, mix, smooth } from '../duel/tracks.js';
import { MOUTH } from './motions/crossbow.js';
import { BOTH, DONE, GLOW, MIXED, Motes, NOISE } from './glsl.js';

export const MOST = 6; // shots in one attack
const PARTS = 18; // pieces of a trail
const UP = new Vector3(0, 1, 0);

/** Paint every corner of a shape: a colour and how much it shines by itself. */
function painted(geometry, color, shine) {
  const g = geometry.toNonIndexed();
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const n = g.attributes.position.count;
  g.setAttribute('paint', new BufferAttribute(new Float32Array(Array.from({ length: n }, () => [...color, shine]).flat()), 4));
  return g;
}

/** The arrow, 1 long, its point at 0 and its end at y = -1. */
function arrowGeometry() {
  const parts = [
    painted(new CylinderGeometry(0.0085, 0.0085, 0.88, 6).translate(0, -0.55, 0), [0.62, 0.78, 0.92], 0.25),
    painted(new OctahedronGeometry(1, 0).scale(0.026, 0.085, 0.015).translate(0, -0.085, 0), [0.70, 0.90, 1.0], 0.9),
  ];
  for (let k = 0; k < 3; k++) {
    const vane = new BufferGeometry();
    vane.setAttribute('position', new BufferAttribute(new Float32Array([0.006, -0.80, 0, 0.040, -0.945, 0, 0.006, -0.965, 0, 0.006, -0.80, 0, 0.006, -0.965, 0, 0.040, -0.945, 0]), 3));
    vane.setAttribute('uv', new BufferAttribute(new Float32Array(12), 2));
    vane.setIndex([0, 1, 2, 3, 4, 5]);
    parts.push(painted(vane.rotateY(k / 3 * Math.PI * 2), [0.75, 0.90, 1.0], 0.35));
  }
  return mergeGeometries(parts);
}

/** A short dart of basalt with fire in its cracks, 1 long. */
function boltGeometry() {
  return mergeGeometries([
    painted(new CylinderGeometry(0.030, 0.045, 0.66, 5).translate(0, -0.62, 0), [0.10, 0.075, 0.065], 0.0),
    painted(new ConeGeometry(0.075, 0.34, 5).translate(0, -0.17, 0), [1.0, 0.38, 0.06], 1.7),
    painted(new CylinderGeometry(0.056, 0.056, 0.05, 5).translate(0, -0.42, 0), [1.0, 0.28, 0.03], 1.5),
    painted(new ConeGeometry(0.062, 0.26, 4).rotateX(Math.PI).translate(0, -0.88, 0), [1.0, 0.25, 0.03], 1.4),
  ]);
}

const bodyMaterial = () => new ShaderMaterial({
  side: DoubleSide,
  vertexShader: `attribute vec4 paint; varying vec4 vPaint; varying vec3 vN, vAt;
    void main() {
      vec4 at = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vAt = at.xyz; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); vPaint = paint;
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: `varying vec4 vPaint; varying vec3 vN, vAt;
    void main() {
      vec3 n = normalize(vN), eye = normalize(cameraPosition - vAt), sun = normalize(vec3(0.35, 0.8, 0.5));
      float glint = pow(max(0.0, dot(reflect(-eye, n), sun)), 18.0);
      gl_FragColor = vec4(vPaint.rgb * (0.25 + 0.75 * max(0.0, dot(n, sun)) + vPaint.a) + glint * 0.6, 1.0);
      ${DONE}
    }`,
});

/** A band along the way of every shot that always shows its broad side. It is there from the moment the shot has passed. */
const trailMaterial = (ice) => new ShaderMaterial({
  ...GLOW, side: DoubleSide,
  uniforms: {
    uTime: { value: 0 }, uUnit: { value: 1 }, uFrom: { value: Array.from({ length: MOST }, () => new Vector3()) }, uOver: { value: Array.from({ length: MOST }, () => new Vector3()) },
    uTo: { value: Array.from({ length: MOST }, () => new Vector3()) }, uWhen: { value: new Float32Array(MOST * 2) },
  },
  vertexShader: `attribute vec3 seat; uniform float uTime, uUnit, uWhen[${MOST * 2}]; uniform vec3 uFrom[${MOST}], uOver[${MOST}], uTo[${MOST}];
    varying float vAge, vSide, vAlong;
    void main() {
      int i = int(seat.x + 0.5); float k = seat.y;
      vec3 a = uFrom[i], b = uOver[i], c = uTo[i];
      vec3 p = mix(mix(a, b, k), mix(b, c, k), k), way = normalize(mix(b - a, c - b, k));
      vAge = uTime - uWhen[i * 2] - uWhen[i * 2 + 1] * k; vSide = seat.z; vAlong = distance(p, a) / uUnit;
      float wide = ${ice ? '0.020 + 0.050 * sqrt(max(0.0, vAge))' : '0.050 * exp(-max(0.0, vAge) * 7.0)'};
      p += normalize(cross(way, cameraPosition - p)) * seat.z * wide * uUnit;
      ${ice ? 'p.y -= 0.05 * uUnit * vAge * vAge;' : ''}
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      if (uWhen[i * 2] > 90.0) gl_Position = vec4(0.0, 0.0, 9.0, 1.0);
    }`,
  fragmentShader: `varying float vAge, vSide, vAlong; ${NOISE}
    void main() {
      if (vAge < 0.0) discard;
      float d = abs(vSide);
      ${ice
    ? `float thread = noise(vec3(vAlong * 9.0, vSide * 2.0, vAge * 1.5));
         float a = exp(-vAge * 2.1) * (1.0 - smoothstep(0.0, 1.0, d)) * (0.45 + 0.9 * thread) + exp(-vAge * 14.0) * (1.0 - smoothstep(0.0, 0.55, d)) * 1.8;
         vec3 c = mix(vec3(0.20, 0.52, 1.0), vec3(0.86, 0.96, 1.0), clamp(a, 0.0, 1.0)) * a * 0.75;`
    : `float a = exp(-vAge * 13.0) * (1.0 - smoothstep(0.0, 1.0, d));
         vec3 c = mix(vec3(0.95, 0.12, 0.01), vec3(2.6, 1.2, 0.35), smoothstep(0.35, 0.95, a)) * a * 1.5;`}
      gl_FragColor = vec4(c, 1.0);
      ${DONE}
    }`,
});

function trailGeometry() {
  const seat = [];
  const index = [];
  for (let i = 0; i < MOST; i++) {
    for (let k = 0; k <= PARTS; k++) {
      const n = seat.length / 3;
      seat.push(i, k / PARTS, -1, i, k / PARTS, 1);
      if (k < PARTS) index.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(seat.length), 3));
  g.setAttribute('seat', new BufferAttribute(new Float32Array(seat), 3));
  g.setIndex(index);
  return g;
}

/** Fire that climbs a body: one upright picture that turns to the camera. uLevel: how high it burns, uLife: 1 when it goes out. */
export const fireMaterial = () => new ShaderMaterial({
  ...BOTH, side: DoubleSide,
  uniforms: { uTime: { value: 0 }, uLevel: { value: 0 }, uLife: { value: 0 } },
  vertexShader: `varying vec2 vUv2;
    void main() {
      vec3 foot = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - foot));
      vec2 size = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
      vUv2 = vec2(position.x * 2.0, position.y + 0.5);
      vec3 near = normalize(vec3(cameraPosition.x - foot.x, 0.0, cameraPosition.z - foot.z)) * size.x * 0.34;
      gl_Position = projectionMatrix * viewMatrix * vec4(foot + near + side * position.x * size.x + vec3(0.0, vUv2.y * size.y, 0.0), 1.0);
    }`,
  fragmentShader: `uniform float uTime, uLevel, uLife; varying vec2 vUv2; ${NOISE}
    void main() {
      float y = vUv2.y;
      float sway = (noise(vec3(0.0, y * 2.2 - uTime * 2.6, uTime)) - 0.5) * 0.55 * y;
      float x = vUv2.x + sway;
      float n = noise(vec3(x * 2.6, y * 3.2 - uTime * 4.2, uTime * 0.9)) * 0.55 + noise(vec3(x * 6.0, y * 6.6 - uTime * 7.5, 3.0)) * 0.30 + noise(vec3(x * 14.0, y * 14.0 - uTime * 11.0, 7.0)) * 0.15;
      float shape = 0.80 * (1.0 - 0.55 * y) * (0.55 + 0.45 * smoothstep(0.0, 0.25, y));
      float body = (1.0 - smoothstep(shape * 0.18, shape, abs(x) + (n - 0.5) * 0.75)) * (1.0 - smoothstep(uLevel * 0.45, uLevel + 0.01, y + (n - 0.5) * 0.55));
      body *= smoothstep(0.0, 0.14, y - 0.10 * vUv2.x * vUv2.x) * (1.0 - smoothstep(0.75, 1.0, abs(vUv2.x))) * (1.0 - smoothstep(0.85, 1.0, y));
      float tongue = smoothstep(0.28, 0.72, n);
      float heat = clamp(body * (0.16 + 0.95 * tongue) * (1.05 - 0.45 * y) - uLife * 0.9 * (0.5 + n), 0.0, 1.0);
      vec3 c = mix(vec3(0.62, 0.045, 0.004), vec3(1.35, 0.52, 0.09), smoothstep(0.30, 0.95, heat)) * smoothstep(0.06, 0.50, heat);
      float cover = smoothstep(0.10, 0.7, heat) * 0.45;
#ifdef TONE_MAPPING
      c *= vec3(1.0, 0.66, 0.45); // drawn straight to the screen, fire would turn yellow
#endif
      gl_FragColor = vec4(c, cover);
      ${MIXED}
    }`,
});

/** Where a shot leaves the hands of a queen who stands in the pose of that moment: the point, the way, and the arrow's end. */
export function leaves(body, matrix) {
  const world = (v) => v.applyMatrix4(matrix);
  if (body.bow) {
    const from = world(body.bow.point.clone());
    const tail = world(body.p.arrow.clone());
    const way = from.clone().sub(tail);
    return { from, tail, long: way.length() * 1.04, way: way.normalize() };
  }
  const { ahead, along } = body.limbs.r;
  const own = (x, y) => world(ahead.clone().multiplyScalar(x).addScaledVector(along, y).applyQuaternion(body.q.weapon).add(body.p.weapon));
  const from = own(...MOUTH);
  return { from, way: from.clone().sub(own(MOUTH[0] - 0.2, MOUTH[1])).normalize() };
}

const place = new Matrix4();
const spot = new Vector3();
const next = new Vector3();
const way = new Vector3();
const turn = new Quaternion();
const size = new Vector3();

export class Quiver {
  constructor(army) {
    const ice = army === 'ice';
    Object.assign(this, { army, particles: 1, shots: [], time: null, on: false, warming: 0, unit: 1 });
    this.group = new Group();
    this.group.name = 'shots';
    this.bodies = new InstancedMesh(ice ? arrowGeometry() : boltGeometry(), bodyMaterial(), ice ? 1 : MOST);
    this.bodies.instanceMatrix.setUsage(DynamicDrawUsage);
    this.trail = new Mesh(trailGeometry(), trailMaterial(ice));
    this.trail.renderOrder = 6;
    this.motes = new Motes(ice ? 260 : 330);
    this.motes.renderOrder = 8;
    this.group.add(this.bodies, this.trail, this.motes);
    if (!ice) {
      this.fire = new Mesh(new PlaneGeometry(1, 1), fireMaterial());
      this.fire.renderOrder = 7;
      this.group.add(this.fire);
    }
    this.group.traverse((o) => { o.frustumCulled = false; });
    this.stop();
  }

  /**
   * shots: [{ t, land, long, from, way, to }]: when it leaves and lands, how long it is, where its point
   * begins, which way it flies first, and where its point ends. tail: where the arrow's end is before.
   * victim: { foot, tall, breaks, gone }: where it stands, and when it breaks or has burnt away.
   */
  start({ shots, victim, unit = 1, draw = null, drift = null }) {
    Object.assign(this, { unit, victim, draw, drift, on: true, warming: 0 });
    this.shots = shots.map((s) => {
      const from = s.from.clone();
      return { ...s, from, to: s.to.clone(), first: s.to.clone(), over: from.clone().addScaledVector(s.way, from.distanceTo(s.to) * 0.5) };
    });
    this.group.visible = true;
    this.group.position.set(0, 0, 0); // it may still have been warming up out of sight
    this.#fill();
    this.show(0);
  }

  /** The victim breathes: the shots go where it is now. */
  aim(i, to) {
    const shot = this.shots[i];
    shot.to.copy(to);
    shot.over.copy(shot.from).addScaledVector(shot.way, shot.from.distanceTo(to) * 0.5);
  }

  /** Where the point of a shot is, in the world, k of the way. */
  point(i, t, out = new Vector3()) {
    const { t: leaves, land, from, over, to } = this.shots[i];
    const k = clamp01((t - leaves) / (land - leaves));
    return out.copy(from).multiplyScalar((1 - k) ** 2).addScaledVector(over, 2 * k * (1 - k)).addScaledVector(to, k * k);
  }

  #fill() {
    const { motes, shots, unit, victim, draw, army } = this;
    const ice = army === 'ice';
    const random = seeded(ice ? 41 : 77);
    const some = (wide) => new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(2 * wide);
    const u = unit;
    motes.share = this.particles;
    motes.begin(unit);
    if (ice) {
      const [shot] = shots;
      if (draw) { // frost is drawn out of the air on to the arrow
        const { tail, tip, from, to } = draw;
        for (let i = 0; i < 74; i++) {
          const k = random() ** 0.6;
          const off = some(0.30).add(new Vector3(0, 0.05, 0));
          const life = 0.45 + 0.35 * random();
          const reach = (1 - Math.exp(-3 * life)) / 3;
          motes.add(tail.clone().lerp(tip, k).addScaledVector(off, u), { t: mix(from, to - life, random()), life, size: 0.018 + 0.016 * random(), v: off.multiplyScalar(-0.96 / reach), color: 0xbfe6ff, power: 2.0 });
        }
        for (let i = 0; i < 12; i++) motes.add(tail.clone().lerp(tip, 0.35 + 0.65 * random()), { t: mix(from + 0.2, to - 0.1, i / 12), life: 0.6, size: 0.13, soft: 1, v: some(0.05), color: 0x8cc4ff, power: 0.5, cover: 0.10 });
      }
      for (let i = 0; i < 46; i++) { // what the arrow leaves behind it
        const k = random();
        this.point(0, mix(shot.t, shot.land, k), spot);
        motes.add(spot.clone(), { t: mix(shot.t, shot.land, k), life: 0.5 + 0.7 * random(), size: i % 5 ? 0.016 + 0.016 * random() : 0.20, soft: i % 5 ? 0 : 1, v: some(0.22), fall: -0.5, color: 0xb8e0ff, power: i % 5 ? 1.8 : 0.45, cover: i % 5 ? 0 : 0.12 });
      }
      for (let i = 0; i < 44; i++) { // the hit throws frost back
        const v = shot.way.clone().multiplyScalar(-1.6 * random()).add(some(1.1));
        const soft = i % 4 === 0;
        motes.add(shot.to, { t: shot.land, life: 0.35 + 0.5 * random(), size: soft ? 0.26 : 0.030, soft: soft ? 1 : 0, v: soft ? v.multiplyScalar(0.5) : v, fall: soft ? -0.2 : -3, color: 0xc6e8ff, power: soft ? 0.5 : 2.4, cover: soft ? 0.16 : 0 });
      }
      for (let i = 0; i < 26; i++) { // cold air sinks off a body that freezes
        const a = random() * 6.28;
        motes.add(victim.foot.clone().add(new Vector3(Math.cos(a) * 0.22, victim.tall * (0.15 + 0.8 * random()), Math.sin(a) * 0.22).multiplyScalar(u)), { t: mix(shot.land + 0.1, victim.breaks, random()), life: 0.7, size: 0.22, soft: 1, v: new Vector3(Math.cos(a) * 0.2, -0.45, Math.sin(a) * 0.2), color: 0xb5d9ff, power: 0.45, cover: 0.13 });
      }
      for (let i = 0; i < 56; i++) { // and when it breaks, ice dust stands in the air
        const a = random() * 6.28;
        const soft = i % 3 === 0;
        const out = new Vector3(Math.cos(a), 0.6 * random(), Math.sin(a));
        motes.add(victim.foot.clone().add(new Vector3(0, victim.tall * random(), 0).multiplyScalar(u)), { t: victim.breaks + 0.05 * random(), life: 0.7 + 0.5 * random(), size: soft ? 0.36 : 0.034, soft: soft ? 1 : 0, v: out.multiplyScalar(0.6 + 1.6 * random()), fall: soft ? -0.3 : -4, color: 0xc2e2ff, power: soft ? 0.5 : 2.0, cover: soft ? 0.18 : 0 });
      }
    } else {
      shots.forEach((shot, n) => {
        const last = n === shots.length - 1;
        motes.add(shot.from, { t: shot.t, life: 0.10, size: last ? 0.55 : 0.36, soft: 1, color: 0xff8a30, power: 2.2 });
        for (let i = 0; i < 7; i++) motes.add(shot.from, { t: shot.t, life: 0.2 + 0.25 * random(), size: 0.030, v: shot.way.clone().multiplyScalar(1.5 + 2 * random()).add(some(0.9)), fall: -1, color: 0xff7a22, power: 2.6 });
        motes.add(shot.from, { t: shot.t + 0.03, life: 0.7, size: 0.26, soft: 1, v: shot.way.clone().multiplyScalar(0.6).add(new Vector3(0, 0.25, 0)), fall: 0.3, color: 0x3a2f2a, power: 0.8, cover: 0.32 });
        motes.add(shot.to, { t: shot.land, life: 0.16, size: last ? 0.95 : 0.52, soft: 1, color: 0xff7a26, power: 2.0 });
        for (let i = 0; i < (last ? 26 : 13); i++) motes.add(shot.to, { t: shot.land, life: 0.25 + 0.4 * random(), size: 0.034, v: shot.way.clone().multiplyScalar(-1.4 * random()).add(some(last ? 1.9 : 1.3)), fall: -3.5, color: 0xff6a18, power: 2.8 });
        motes.add(shot.to, { t: shot.land + 0.02, life: 0.8, size: 0.34, soft: 1, v: new Vector3(0, 0.6, 0), fall: 0.2, color: 0x2e2522, power: 0.8, cover: 0.40 });
      });
      const from = shots[shots.length - 1].land;
      for (let i = 0; i < 120; i++) { // sparks and ash go up, and the ash comes down again
        const a = random() * 6.28;
        const kind = i % 3;
        const at = victim.foot.clone().add(new Vector3(Math.cos(a) * 0.2, victim.tall * random(), Math.sin(a) * 0.2).multiplyScalar(u));
        const t = mix(from + 0.06, victim.gone, random() ** 1.3);
        if (kind === 0) motes.add(at, { t, life: 0.6 + 0.6 * random(), size: 0.030, v: some(0.4).setY(0.8 + 1.3 * random()), fall: 0.6, color: 0xff5f14, power: 2.6 });
        else if (kind === 1) motes.add(at, { t: t + 0.12, life: 0.9 + 0.7 * random(), size: 0.040, v: some(0.7).setY(0.9), fall: -0.9, color: 0x4a4542, power: 0.45, cover: 0.9 });
        else motes.add(at.setY(at.y + 0.3 * u), { t: t + 0.05, life: 0.9 + 0.5 * random(), size: 0.34 + 0.2 * random(), soft: 1, v: some(0.2).setY(1.0), fall: 0.4, color: 0x1f1917, power: 0.8, cover: 0.34 });
      }
    }
    motes.end();
  }

  /** Everything at t, in the time of the shots. */
  show(t) {
    const { shots, bodies, trail, unit, fire, victim, army } = this;
    if (!this.on) return;
    this.time = t;
    const ice = army === 'ice';
    const { uniforms: u } = trail.material;
    u.uTime.value = t;
    u.uUnit.value = unit;
    for (let i = 0; i < MOST; i++) {
      const shot = shots[i];
      u.uWhen.value[i * 2] = shot ? shot.t : 99;
      u.uWhen.value[i * 2 + 1] = shot ? shot.land - shot.t : 1;
      if (!shot) continue;
      u.uFrom.value[i].copy(shot.from);
      u.uOver.value[i].copy(shot.over);
      u.uTo.value[i].copy(shot.to);
    }
    trail.visible = t >= shots[0].t;
    let any = false;
    for (let i = 0; i < bodies.count; i++) {
      const shot = shots[i];
      // An arrow stays in the ice until it breaks; a bolt burns out where it struck.
      const until = ice ? victim.breaks : shot ? shot.land + 0.16 : 0;
      const there = shot && t >= shot.t && t < until;
      size.setScalar(0);
      if (there) {
        any = true;
        this.point(i, t, spot);
        way.copy(t < shot.land ? this.point(i, t + 0.004, next).sub(this.point(i, t - 0.004, way)) : next.copy(shot.to).sub(shot.over)).normalize();
        turn.setFromUnitVectors(UP, way);
        size.set(shot.wide ?? 1, 1, shot.wide ?? 1).multiplyScalar(shot.long * (ice ? 1 : 1 - 0.7 * clamp01((t - shot.land) / 0.16)));
      }
      bodies.setMatrixAt(i, place.compose(spot, turn, size));
    }
    bodies.visible = any;
    bodies.instanceMatrix.needsUpdate = true;
    if (fire) {
      const last = shots[shots.length - 1].land;
      const burns = victim.gone - last;
      const k = (t - last) / burns;
      fire.visible = k > 0 && k < 1.35;
      fire.position.copy(victim.foot);
      if (this.drift) fire.position.addScaledVector(this.drift, smooth(k / 0.2)); // it staggers back
      fire.scale.set(0.95 * unit, victim.tall * 1.45 * unit, 1);
      Object.assign(fire.material.uniforms.uTime, { value: t });
      fire.material.uniforms.uLevel.value = smooth(k / 0.22) * 1.05;
      fire.material.uniforms.uLife.value = smooth((k - 0.62) / 0.65);
    }
    this.motes.show(t);
  }

  warm() {
    if (this.on) return;
    this.group.visible = true;
    for (const o of this.group.children) o.visible = true;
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
