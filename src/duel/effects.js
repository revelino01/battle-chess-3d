import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Object3D, OctahedronGeometry, PointLight, Points, Quaternion, RingGeometry, ShaderMaterial, TetrahedronGeometry, Vector3,
} from 'three';
import { seeded } from './noise.js';

const UP = new Vector3(0, 1, 0);
export const TINT = {
  ice: { trail: 0x66b8ff, spark: 0xbfe4ff, flash: 0x7cc4ff },
  volcano: { trail: 0xff5a16, spark: 0xffa040, flash: 0xff7026 },
};

/** Snow on one side and embers on the other. The graphics card moves them. */
export function weather(kind, count, random) {
  const g = new BufferGeometry();
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = random();
  g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('seed', new BufferAttribute(seeds, 4));
  const embers = kind === 'embers';
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uSize: { value: 1 } },
    vertexShader: `
      attribute vec4 seed;
      uniform float uTime;
      uniform float uSize;
      varying float vGlow;
      void main() {
        float t = uTime * ${embers ? '(0.10 + 0.14 * seed.w)' : '(0.05 + 0.05 * seed.w)'} + seed.y;
        float k = fract(t);
        vec3 p;
        p.x = ${embers ? 'mix(-1.2, 7.0, sqrt(seed.x))' : '-mix(-1.2, 7.5, sqrt(seed.x))'};
        p.z = mix(-5.5, 4.5, seed.z);
        p.y = ${embers ? '-0.5 + 4.6 * k' : '5.0 - 5.6 * k'};
        p.x += sin(uTime * (0.5 + seed.w) + seed.z * 40.0) * 0.28 ${embers ? '- k * 1.3' : '+ k * 0.9'};
        p.z += cos(uTime * (0.4 + seed.x) + seed.w * 30.0) * 0.25;
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = uSize * (${embers ? '4.0 + 9.0 * seed.w * seed.w' : '5.0 + 9.0 * seed.w'}) / -view.z;
        vGlow = smoothstep(0.0, 0.08, k) * (1.0 - smoothstep(${embers ? '0.45' : '0.85'}, 1.0, k));
        ${embers ? 'vGlow *= 0.55 + 0.45 * sin(uTime * 7.0 * (0.5 + seed.w) + seed.x * 50.0);' : 'vGlow *= 0.30;'}
        vGlow *= smoothstep(0.7, 1.8, -view.z);
      }`,
    fragmentShader: `
      varying float vGlow;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d);
        ${embers ? 'vec3 c = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.65, 0.25), a * a) * 2.6;' : 'vec3 c = vec3(0.62, 0.80, 1.0);'}
        gl_FragColor = vec4(c * a * vGlow, a * vGlow);
      }`,
  });
  const points = new Points(g, material);
  points.frustumCulled = false;
  return points;
}

/** The streak a fast blade leaves behind. */
export class Trail {
  constructor(color, length = 18) {
    this.length = length;
    this.marks = [];
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(length * 6), 3).setUsage(DynamicDrawUsage));
    g.setAttribute('fade', new BufferAttribute(new Float32Array(length * 4), 2).setUsage(DynamicDrawUsage));
    const index = [];
    for (let i = 0; i < length - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(index);
    this.mesh = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      uniforms: { uColor: { value: new Color(color) } },
      vertexShader: 'attribute vec2 fade; varying vec2 vFade; void main() { vFade = fade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uColor; varying vec2 vFade;
        void main() {
          float edge = pow(vFade.y, 3.0);
          float a = vFade.x * (0.04 + 0.55 * edge) * smoothstep(1.0, 0.97, vFade.y);
          gl_FragColor = vec4(mix(uColor, vec3(1.0), edge * 0.25) * a, a);
        }`,
    }));
    this.mesh.frustumCulled = false;
  }

  clear() {
    this.marks = [];
    this.#write();
  }

  /** time runs in fight seconds, so slow motion keeps the streak. */
  add(base, tip, time) {
    const last = this.marks[0];
    if (last && time <= last.time) return;
    const speed = last ? tip.distanceTo(last.tip) / (time - last.time) : 0;
    this.marks.unshift({ base, tip, time, power: Math.min(1, Math.max(0, (speed - 4) / 9)) });
    this.marks.length = Math.min(this.marks.length, this.length);
    this.#write(time);
  }

  #write(time = 0) {
    const { position, fade } = this.mesh.geometry.attributes;
    for (let i = 0; i < this.length; i++) {
      const mark = this.marks[Math.min(i, this.marks.length - 1)];
      if (!mark) {
        fade.setXY(i * 2, 0, 0);
        fade.setXY(i * 2 + 1, 0, 1);
        continue;
      }
      const age = Math.max(0, 1 - (time - mark.time) / 0.11);
      position.setXYZ(i * 2, mark.base.x, mark.base.y, mark.base.z);
      position.setXYZ(i * 2 + 1, mark.tip.x, mark.tip.y, mark.tip.z);
      fade.setXY(i * 2, age * mark.power, 0);
      fade.setXY(i * 2 + 1, age * mark.power, 1);
    }
    position.needsUpdate = true;
    fade.needsUpdate = true;
  }
}

/** A fixed number of small solid bits: sparks, ice splinters, glowing cinders. */
export class Bits {
  constructor(geometry, material, count) {
    this.mesh = new InstancedMesh(geometry, material, count);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.items = Array.from({ length: count }, () => ({ life: 0, age: 1, at: new Vector3(), v: new Vector3(), spin: new Vector3(), turn: new Vector3(), size: 0 }));
    this.next = 0;
    this.dummy = new Object3D();
    this.update(0);
  }

  throw(at, v, { size, life, gravity = 6, drag = 1.5, stretch = 0, spin = 6 }, random) {
    const item = this.items[this.next];
    this.next = (this.next + 1) % this.items.length;
    item.at.copy(at);
    item.v.copy(v);
    item.spin.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(spin * 2);
    item.turn.set(random() * 6, random() * 6, random() * 6);
    Object.assign(item, { size, life, age: 0, gravity, drag, stretch });
  }

  update(delta) {
    const { dummy } = this;
    const look = new Quaternion();
    const way = new Vector3();
    this.items.forEach((item, i) => {
      item.age += delta;
      if (item.age >= item.life) {
        dummy.scale.setScalar(0);
        dummy.position.set(0, -9, 0);
      } else {
        item.v.y -= item.gravity * delta;
        item.v.multiplyScalar(Math.exp(-item.drag * delta));
        item.at.addScaledVector(item.v, delta);
        if (item.at.y < 0.012 && item.v.y < 0) {
          item.at.y = 0.012;
          item.v.set(item.v.x * 0.6, item.v.y * -0.35, item.v.z * 0.6);
          item.spin.multiplyScalar(0.5);
        }
        const k = item.age / item.life;
        const size = item.size * (1 - k ** 3);
        dummy.position.copy(item.at);
        if (item.stretch) {
          const speed = item.v.length();
          dummy.quaternion.copy(look.setFromUnitVectors(UP, way.copy(item.v).normalize()));
          dummy.scale.set(size * 0.35, size * (1 + speed * item.stretch), size * 0.35);
        } else {
          item.turn.addScaledVector(item.spin, delta);
          dummy.rotation.set(item.turn.x, item.turn.y, item.turn.z);
          dummy.scale.set(size * 0.55, size * 1.5, size * 0.55);
        }
      }
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    for (const item of this.items) item.age = item.life;
    this.update(0);
  }
}

export class Effects {
  constructor(scene, level) {
    this.random = seeded(3);
    this.group = new Group();
    scene.add(this.group);
    this.level = level;
    this.weather = [weather('snow', 340, seeded(1)), weather('embers', 260, seeded(2))];
    this.trails = { ice: new Trail(TINT.ice.trail), volcano: new Trail(TINT.volcano.trail) };
    const basic = (color, power) => new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) });
    this.sparks = { ice: new Bits(new OctahedronGeometry(1, 0), basic(TINT.ice.spark, 3), 120), volcano: new Bits(new OctahedronGeometry(1, 0), basic(TINT.volcano.spark, 3.4), 160) };
    this.shards = new Bits(new TetrahedronGeometry(1, 0), new MeshStandardMaterial({ color: 0xa8d8ff, roughness: 0.08, metalness: 0, emissive: 0x2a78c8, emissiveIntensity: 0.7, envMapIntensity: 2, flatShading: true }), 90);
    this.cinders = new Bits(new TetrahedronGeometry(1, 0), basic(0xff4a10, 2.2), 90);
    this.dust = this.#dust(48);
    this.ring = new Mesh(new RingGeometry(0.86, 1, 64), new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      uniforms: { uColor: { value: new Color() }, uFade: { value: 0 } },
      vertexShader: 'varying float vR; void main() { vR = length(position.xy); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uColor; uniform float uFade; varying float vR; void main() { float a = smoothstep(0.86, 0.985, vR) * smoothstep(1.0, 0.99, vR) * uFade; gl_FragColor = vec4(uColor * a, a); }',
    }));
    this.ring.visible = false;
    this.flash = new PointLight(0xffffff, 0, 5, 1.8);
    this.group.add(...this.weather, this.trails.ice.mesh, this.trails.volcano.mesh, this.sparks.ice.mesh, this.sparks.volcano.mesh, this.shards.mesh, this.cinders.mesh, this.dust.points, this.ring, this.flash);
    this.time = 0;
    this.ringAge = 9;
    this.setLevel(level);
  }

  #dust(count) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage));
    g.setAttribute('look', new BufferAttribute(new Float32Array(count * 2), 2).setUsage(DynamicDrawUsage));
    const points = new Points(g, new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uSize: { value: 1 } },
      vertexShader: 'attribute vec2 look; uniform float uSize; varying float vA; void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = uSize * look.x / -v.z; vA = look.y; }',
      fragmentShader: 'varying float vA; void main() { float a = smoothstep(1.0, 0.0, length(gl_PointCoord - 0.5) * 2.0); gl_FragColor = vec4(vec3(0.30, 0.30, 0.33), a * a * vA); }',
    }));
    points.frustumCulled = false;
    return { points, next: 0, items: Array.from({ length: count }, () => ({ at: new Vector3(0, -5, 0), v: new Vector3(), age: 9, life: 1, size: 0, thick: 0 })) };
  }

  setLevel(level) {
    this.level = level;
    for (const w of this.weather) w.geometry.setDrawRange(0, Math.round(w.geometry.attributes.position.count * level.particles));
  }

  /** Point sprites are sized in pixels, so they need the height of the picture. */
  resize(pixelHeight) {
    for (const w of this.weather) w.material.uniforms.uSize.value = pixelHeight / 850;
    this.dust.points.material.uniforms.uSize.value = pixelHeight;
  }

  puff(at, { count = 6, speed = 0.7, size = 0.5, thick = 0.16, life = 1.1 } = {}) {
    for (let i = 0; i < count; i++) {
      const item = this.dust.items[this.dust.next];
      this.dust.next = (this.dust.next + 1) % this.dust.items.length;
      const a = this.random() * Math.PI * 2;
      item.at.copy(at).add(new Vector3(Math.cos(a) * 0.05, 0.04, Math.sin(a) * 0.05));
      item.v.set(Math.cos(a) * speed * this.random(), 0.15 + this.random() * 0.25, Math.sin(a) * speed * this.random());
      Object.assign(item, { age: 0, life: life * (0.7 + this.random() * 0.6), size: size * (0.6 + this.random() * 0.8), thick });
    }
  }

  #burst(bits, at, normal, count, speed, options, spread = 0.9) {
    const n = Math.round(count * Math.max(0.45, this.level.particles));
    for (let i = 0; i < n; i++) {
      const v = new Vector3(this.random() - 0.5, this.random() - 0.5, this.random() - 0.5).normalize().multiplyScalar(spread);
      v.add(normal).normalize().multiplyScalar(speed * (0.35 + this.random() * 0.9));
      bits.throw(at, v, { ...options, size: options.size * (0.5 + this.random()), life: options.life * (0.5 + this.random()) }, this.random);
    }
  }

  /** Blade on shield: a flash and a spray of sparks from both materials. */
  clash(at, normal, power) {
    const spark = { size: 0.0105, life: 0.42, gravity: 7, drag: 2.2, stretch: 1.1 };
    this.#burst(this.sparks.volcano, at, normal, 26 * power, 4.6, spark);
    this.#burst(this.sparks.ice, at, normal, 12 * power, 3.6, spark);
    this.#burst(this.shards, at, normal, 7 * power, 2.2, { size: 0.016, life: 0.9, gravity: 8, drag: 0.7 });
    this.#light(at, 0xffd9a8, 1.7 * power);
  }

  /** The last blow. Each army leaves its own mark. */
  finish(army, at, normal) {
    if (army === 'ice') {
      this.#burst(this.shards, at, normal, 64, 3.4, { size: 0.030, life: 1.9, gravity: 5.5, drag: 0.8 }, 1.2);
      this.#burst(this.sparks.ice, at, normal, 80, 4.4, { size: 0.011, life: 0.7, gravity: 3, drag: 2.4, stretch: 0.9 }, 1.3);
    } else {
      this.#burst(this.sparks.volcano, at, normal, 130, 4.8, { size: 0.012, life: 0.95, gravity: 2.2, drag: 2.0, stretch: 0.9 }, 1.3);
      this.#burst(this.cinders, at, normal, 60, 2.4, { size: 0.017, life: 2.0, gravity: 0.2, drag: 1.5 }, 1.3);
    }
    this.ring.position.copy(at);
    this.ring.lookAt(at.clone().add(normal));
    this.ring.material.uniforms.uColor.value.set(TINT[army].flash).multiplyScalar(0.8);
    this.ringAge = 0;
    this.#light(at, TINT[army].flash, 5);
  }

  #light(at, color, power) {
    this.flash.position.copy(at).add(new Vector3(0, 0.25, 0.45)); // not inside the metal, or it burns white
    this.flash.color.set(color);
    this.flash.intensity = power;
  }

  clear() {
    for (const b of [this.sparks.ice, this.sparks.volcano, this.shards, this.cinders]) b.clear();
    this.trails.ice.clear();
    this.trails.volcano.clear();
    for (const item of this.dust.items) item.age = item.life;
    this.flash.intensity = 0;
    this.ringAge = 9;
    this.ring.visible = false;
    this.random = seeded(3);
    this.update(0);
  }

  update(delta) {
    this.time += delta;
    for (const w of this.weather) w.material.uniforms.uTime.value = this.time;
    for (const b of [this.sparks.ice, this.sparks.volcano, this.shards, this.cinders]) b.update(delta);
    this.flash.intensity *= Math.exp(-11 * delta);
    this.ringAge += delta;
    const k = this.ringAge / 0.42;
    this.ring.visible = k < 1;
    if (k < 1) {
      this.ring.scale.setScalar(0.05 + 0.9 * (1 - (1 - k) ** 3));
      this.ring.material.uniforms.uFade.value = (1 - k) ** 1.5;
    }
    const { position, look } = this.dust.points.geometry.attributes;
    this.dust.items.forEach((item, i) => {
      item.age += delta;
      const part = item.age / item.life;
      item.v.multiplyScalar(Math.exp(-2.2 * delta));
      item.at.addScaledVector(item.v, delta);
      position.setXYZ(i, item.at.x, item.at.y, item.at.z);
      look.setXY(i, item.size * (0.5 + part), part < 1 ? item.thick * (1 - part) * Math.min(1, part * 8) : 0);
    });
    position.needsUpdate = true;
    look.needsUpdate = true;
  }
}
