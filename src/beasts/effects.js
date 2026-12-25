import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DodecahedronGeometry, DoubleSide, DynamicDrawUsage, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  OctahedronGeometry, PlaneGeometry, PointLight, Points, ShaderMaterial, TetrahedronGeometry, Vector3,
} from 'three';
import { Bits, TINT, weather } from '../duel/effects.js';
import { seeded } from '../duel/noise.js';

/** Soft clouds of dust, lit a little by the arena. */
class Dust {
  constructor(count) {
    const g = new BufferGeometry();
    for (const [name, size] of [['position', 3], ['look', 4]]) g.setAttribute(name, new BufferAttribute(new Float32Array(count * size), size).setUsage(DynamicDrawUsage));
    this.points = new Points(g, new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uSize: { value: 800 } },
      vertexShader: `attribute vec4 look; uniform float uSize; varying vec3 vLook;
        void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = min(uSize * look.x / -v.z, uSize * 0.6); vLook = look.yzw; }`,
      fragmentShader: `varying vec3 vLook;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float n = noise(q * 5.0 + vLook.y * 40.0) * 0.6 + noise(q * 11.0 + vLook.y * 70.0) * 0.4;
          float a = smoothstep(0.5, 0.12, length(q) + (n - 0.5) * 0.22);
          vec3 c = mix(vec3(0.42, 0.47, 0.54), vec3(0.34, 0.28, 0.25), vLook.z) * (0.62 + 0.55 * n - q.y * 0.5);
          gl_FragColor = vec4(c, a * vLook.x);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.points.frustumCulled = false;
    this.items = Array.from({ length: count }, () => ({ at: new Vector3(0, -9, 0), v: new Vector3(), age: 9, life: 1, size: 0, thick: 0, seed: 0, warm: 0, rise: 0, drag: 1 }));
    this.next = 0;
  }

  add(at, v, look) {
    const item = this.items[this.next];
    this.next = (this.next + 1) % this.items.length;
    item.at.copy(at);
    item.v.copy(v);
    Object.assign(item, { age: 0, rise: 0.10, drag: 2.6 }, look);
  }

  update(delta) {
    const { position, look } = this.points.geometry.attributes;
    this.items.forEach((item, i) => {
      item.age += delta;
      const k = item.age / item.life;
      item.v.multiplyScalar(Math.exp(-item.drag * delta));
      item.at.addScaledVector(item.v, delta);
      item.at.y += item.rise * delta;
      position.setXYZ(i, item.at.x, item.at.y, item.at.z);
      look.setXYZW(i, item.size * (0.45 + 0.9 * Math.sqrt(Math.min(1, k))), k < 1 ? item.thick * (1 - k) ** 1.4 * Math.min(1, k * 12) : 0, item.seed, item.warm);
    });
    position.needsUpdate = true;
    look.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene, level) {
    this.group = new Group();
    scene.add(this.group);
    this.level = level;
    this.weather = [weather('snow', 340, seeded(1)), weather('embers', 260, seeded(2))];
    for (const w of this.weather) w.scale.set(1.5, 1.4, 1.5);
    const basic = (color, power) => new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) });
    const rock = (color) => new MeshStandardMaterial({ color, roughness: 0.9, flatShading: true });
    this.sparks = { ice: new Bits(new OctahedronGeometry(1, 0), basic(TINT.ice.spark, 2.6), 160), volcano: new Bits(new OctahedronGeometry(1, 0), basic(TINT.volcano.spark, 3.2), 160) };
    this.rubble = { ice: new Bits(new DodecahedronGeometry(0.8, 0), rock(0x8794a8), 90), volcano: new Bits(new DodecahedronGeometry(0.8, 0), rock(0x26221f), 90) };
    this.shards = {
      ice: new Bits(new TetrahedronGeometry(1, 0), new MeshStandardMaterial({ color: 0xa8d8ff, roughness: 0.08, emissive: 0x2a78c8, emissiveIntensity: 0.7, envMapIntensity: 2, flatShading: true }), 220),
      volcano: new Bits(new TetrahedronGeometry(1, 0), new MeshStandardMaterial({ color: 0x4a423d, roughness: 1, emissive: 0xff3a08, emissiveIntensity: 0.25, flatShading: true }), 220),
    };
    this.dust = new Dust(170);
    this.wave = this.#wave();
    this.wave.frustumCulled = false; // see warm
    this.scar = this.#scar();
    this.flash = new PointLight(0xffffff, 0, 6, 1.7);
    this.bits = [this.sparks, this.rubble, this.shards].flatMap((x) => [x.ice, x.volcano]);
    this.group.add(...this.weather, ...this.bits.map((b) => b.mesh), this.dust.points, this.wave, this.scar, this.flash);
    this.time = 0;
    this.setLevel(level);
    this.clear();
  }

  /** A ring of pressure that runs out over the board. */
  #wave() {
    const mesh = new Mesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      uniforms: { uColor: { value: new Color() }, uAge: { value: 1 } },
      vertexShader: 'varying vec2 vUv2; void main() { vUv2 = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uColor; uniform float uAge; varying vec2 vUv2;
        void main() {
          float r = length(vUv2);
          float a = atan(vUv2.y, vUv2.x);
          float front = 1.0 - pow(1.0 - uAge, 3.0);
          float ragged = front - 0.03 * sin(a * 13.0) * sin(a * 7.0 + 1.0);
          float ring = smoothstep(ragged - 0.20 * (1.0 - uAge * 0.5), ragged, r) * smoothstep(ragged + 0.015, ragged, r);
          gl_FragColor = vec4(uColor * ring * pow(1.0 - uAge, 1.3), 1.0);
        }`,
    }));
    mesh.renderOrder = 2;
    return mesh;
  }

  /** Cracks in the square that was hit. They cool and fade. */
  #scar() {
    const mesh = new Mesh(new PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2), new ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      uniforms: { uColor: { value: new Color() }, uHeat: { value: 0 }, uFade: { value: 0 } },
      vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uColor; uniform float uHeat; uniform float uFade; varying vec2 vAt;
        float hash(float x) { return fract(sin(x * 91.7) * 43758.5); }
        void main() {
          float r = length(vAt);
          float a = atan(vAt.y, vAt.x) / 6.28318 + 0.5;
          float k = 0.0;
          for (int i = 0; i < 11; i++) {
            float f = float(i);
            float at = (f + 0.7 * hash(f)) / 11.0 + 0.018 * sin(r * 17.0 + f * 4.0) + 0.010 * sin(r * 41.0 + f);
            float d = abs(fract(a - at + 0.5) - 0.5) * 6.28318 * r;
            float size = 0.65 + 0.6 * hash(f + 3.0);
            k = max(k, smoothstep(0.022 * (1.0 - r / size), 0.0, d) * step(r, size));
          }
          k *= smoothstep(0.28, 0.40, r);
          gl_FragColor = vec4(mix(vec3(0.004), uColor, uHeat), k * uFade);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    mesh.position.y = 0.006;
    return mesh;
  }

  setLevel(level) {
    this.level = level;
    for (const w of this.weather) w.geometry.setDrawRange(0, Math.round(w.geometry.attributes.position.count * level.particles));
  }

  resize(pixelHeight) {
    for (const w of this.weather) w.material.uniforms.uSize.value = pixelHeight / 850;
    this.dust.points.material.uniforms.uSize.value = pixelHeight;
  }

  burst(bits, at, count, speed, look, { up = 0.6, wide = 0.1 } = {}) {
    const n = Math.round(count * Math.max(0.45, this.level.particles));
    const r = this.random;
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const lift = up * (0.4 + r());
      const v = new Vector3(Math.cos(a), lift, Math.sin(a)).normalize().multiplyScalar(speed * (0.35 + r() * 0.9));
      const from = at.clone().add(new Vector3(Math.cos(a) * wide * (0.5 + r()), r() * 0.05, Math.sin(a) * wide * (0.5 + r())));
      bits.throw(from, v, { ...look, size: look.size * (0.4 + r() * 1.1), life: look.life * (0.6 + r() * 0.8) }, r);
    }
  }

  cloud(at, count, { speed = 1, size = 0.5, thick = 0.4, life = 1.4, wide = 0.2, rise = 0.10, warm = 0.4 } = {}) {
    const n = Math.round(count * Math.max(0.5, this.level.particles));
    const r = this.random;
    for (let i = 0; i < n; i++) {
      const a = (i + r()) / n * Math.PI * 2;
      const way = new Vector3(Math.cos(a), 0, Math.sin(a));
      this.dust.add(at.clone().addScaledVector(way, wide * (0.6 + r() * 0.6)).add(new Vector3(0, 0.04 + r() * 0.08, 0)), way.multiplyScalar(speed * (0.35 + r())).setY(0.2 * r()),
        { size: size * (0.6 + r() * 0.8), thick: thick * (0.6 + r() * 0.6), life: life * (0.6 + r() * 0.8), rise, seed: r(), warm });
    }
  }

  light(at, color, power) {
    this.flash.position.copy(at);
    this.flash.color.set(color);
    this.flash.intensity = power;
  }

  /** Draw the wave for a few frames far below the board, so that the first real one does not stall. */
  warm() {
    if (this.waveAge < 0.75) return;
    this.wave.position.y = -60;
    this.wave.visible = true; // at once: a board at rest may draw only the next frame
    this.warming = 3;
  }

  /** Pressure that runs out over the board, `wide` squares far. */
  shock(army, at, wide, power = 0.55) {
    this.wave.position.set(at.x, 0.02, at.z);
    this.wave.scale.setScalar(wide);
    this.wave.material.uniforms.uColor.value.set(TINT[army].flash).multiplyScalar(power);
    this.waveAge = 0;
  }

  /** Something very heavy lands. `other` is the army of what lay under it. */
  impact(army, other, at, power = 1) {
    const warm = army === 'volcano' ? 1 : 0.1;
    this.cloud(at, 34, { speed: 4.4 * power, size: 1.05, thick: 0.75, life: 1.9, wide: 0.34, warm });
    this.cloud(at, 26, { speed: 1.7 * power, size: 0.95, thick: 0.85, life: 1.5, wide: 0.34, rise: 0.55, warm: other === 'volcano' ? 0.9 : 0.2 });
    this.burst(this.rubble[army], at, 44, 3.6 * power, { size: 0.042, life: 1.7, gravity: 9, drag: 0.6 }, { up: 0.8, wide: 0.36 });
    this.burst(this.shards[other], at, 80, 3.6 * power, { size: 0.036, life: 1.6, gravity: 8, drag: 0.8 }, { up: 0.55, wide: 0.34 });
    this.burst(this.sparks[other], at, 70, 4.0 * power, { size: 0.010, life: 0.7, gravity: 6, drag: 1.8, stretch: 0.7 }, { up: 0.5, wide: 0.34 });
    this.burst(this.sparks[army], at, 40, 3.4 * power, { size: 0.010, life: 0.6, gravity: 6, drag: 1.8, stretch: 0.7 }, { up: 0.35, wide: 0.34 });
    this.shock(army, at, 2.7 * power);
    this.scar.position.set(at.x, 0.006, at.z);
    this.scar.rotation.y = this.random() * 6;
    this.scar.material.uniforms.uColor.value.set(TINT[army].trail).multiplyScalar(2.2);
    this.scarAge = 0;
    this.light(at.clone().add(new Vector3(0, 0.35, 0.55)), TINT[army].flash, 9 * power);
  }

  clear() {
    this.random = seeded(5);
    for (const b of this.bits) b.clear();
    for (const item of this.dust.items) item.age = item.life;
    this.flash.intensity = 0;
    this.waveAge = 9;
    this.scarAge = 99;
    this.update(0);
  }

  update(delta) {
    this.time += delta;
    for (const w of this.weather) w.material.uniforms.uTime.value = this.time;
    for (const b of this.bits) b.update(delta);
    this.dust.update(delta);
    this.flash.intensity *= Math.exp(-7 * delta);
    this.waveAge += delta;
    this.wave.visible = this.waveAge < 0.75 || this.warming > 0;
    if (this.warming > 0) this.warming--;
    this.wave.material.uniforms.uAge.value = Math.min(1, this.waveAge / 0.75);
    this.scarAge += delta;
    this.scar.visible = this.scarAge < 9;
    this.scar.material.uniforms.uHeat.value = Math.exp(-this.scarAge * 0.75);
    this.scar.material.uniforms.uFade.value = 0.9 * Math.max(0, 1 - (this.scarAge / 9) ** 3);
  }
}
