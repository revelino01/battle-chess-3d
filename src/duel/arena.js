import {
  BackSide, BoxGeometry, BufferGeometry, CylinderGeometry, DirectionalLight, DodecahedronGeometry, DoubleSide, Float32BufferAttribute, FogExp2, Group,
  HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PMREMGenerator, PlaneGeometry, PointLight, Scene, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { seeded, stoneTexture } from './noise.js';

const FOG = 0x0b0d14;
// The far land and the mist share these, so the ground melts into the horizon.
const HAZE = `vec3 haze(float x) { return mix(vec3(0.045, 0.10, 0.20), vec3(0.26, 0.062, 0.020), smoothstep(-0.45, 0.75, x)); }`;
export const RADIUS = 3.9;
/** The floor and its step: how far out each goes, and how high it is; then the land. */
export const DAIS = [[RADIUS + 0.06, 0], [RADIUS + 0.61, -0.27], [11, -0.58]];

/**
 * Stone whose colour, cracks, frost and lava depend on where it is in the arena. axis 'x': cold on
 * the left and hot on the right; 'z': cold in front and hot at the far end. fog and mist: how soon
 * the ground is lost in the haze. plain: a playing square, whose colour must stay easy to read.
 */
export function stone(texture, { scale, tint, board = false, rough = 0.86, glow = 1, axis = 'x', fog = 0.0042, mist = [4.2, 8.5], plain = false }) {
  const hot = axis === 'x' ? 'vPlace.x' : '-vPlace.z';
  const material = new MeshStandardMaterial({ color: tint, roughness: rough, metalness: 0 });
  const uniforms = { uStone: { value: texture }, uTime: { value: 0 }, uGlow: { value: glow } };
  material.userData.uniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;\nvarying vec3 vFlat;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vec4 place4 = vec4(transformed, 1.0);
        vec3 flat3 = objectNormal;
        #ifdef USE_INSTANCING
          place4 = instanceMatrix * place4;
          flat3 = mat3(instanceMatrix) * flat3;
        #endif
        vPlace = (modelMatrix * place4).xyz;
        vFlat = normalize(mat3(modelMatrix) * flat3);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPlace;
        varying vec3 vFlat;
        uniform sampler2D uStone;
        uniform float uTime;
        uniform float uGlow;
        ${HAZE}
        vec4 stoneAt(vec3 p, vec3 n, float s) {
          vec3 w = pow(abs(n), vec3(6.0));
          w /= w.x + w.y + w.z;
          return texture2D(uStone, p.zy * s) * w.x + texture2D(uStone, p.xz * s) * w.y + texture2D(uStone, p.xy * s) * w.z;
        }
        vec4 gStone; vec4 gFine; float gFire; float gFrost; float gGroove; float gWet;`)
      .replace('#include <map_fragment>', `
        vec3 flatN = normalize(vFlat);
        gStone = stoneAt(vPlace, flatN, ${scale.toFixed(3)});
        gFine = stoneAt(vPlace + 3.7, flatN, ${(scale * 3.7).toFixed(3)});
        float side = ${hot} + (gStone.b - 0.5) * 2.4;
        gGroove = 0.0;
        float shade = 0.72 + gStone.b * 0.42 + (gFine.b - 0.5) * 0.35;
        vec3 body = mix(vec3(0.80, 0.88, 1.0), vec3(1.0, 0.86, 0.78), smoothstep(-2.0, 2.0, side));
        ${board ? `
        vec2 cell = vPlace.xz / 1.3 + 0.5;
        float ring = length(vPlace.xz);
        float inside = smoothstep(3.30, 3.27, ring);
        vec2 f = abs(fract(cell) - 0.5);
        float check = mod(floor(cell.x) + floor(cell.y), 2.0);
        shade *= mix(0.62, mix(0.42, 1.55, check), inside);
        gGroove = smoothstep(0.478, 0.492, max(f.x, f.y)) * inside;
        gGroove = max(gGroove, smoothstep(0.045, 0.020, abs(ring - 3.30)));
        gGroove = max(gGroove, smoothstep(0.030, 0.012, abs(ring - 3.62)));
        float spoke = abs(fract(atan(vPlace.z, vPlace.x) / 6.28318 * 24.0) - 0.5);
        gGroove = max(gGroove, smoothstep(0.482, 0.494, spoke) * step(3.32, ring) * step(ring, 3.60));
        ` : ''}
        float crack = 1.0 - smoothstep(0.02, 0.10, gStone.a);
        shade *= 1.0 - 0.75 * max(gGroove, crack * ${plain ? '0.32' : board ? '0.45' : '0.8'});
        diffuseColor.rgb *= body * shade;
        float reachFire = smoothstep(0.6, 3.6, side);
        gFire = (crack * ${board ? 'smoothstep(1.6, 4.0, side)' : '1.0'} + gGroove * 0.30) * reachFire * smoothstep(0.35, 0.62, gStone.b * 0.6 + gFine.b * 0.4 + reachFire * 0.18);
        gFrost = smoothstep(-0.2, -3.2, side) * smoothstep(0.35, 1.0, flatN.y * 0.6 + gFine.b * 0.8);
        gFrost *= smoothstep(0.30, 0.65, gStone.b * 0.5 + gFine.b * 0.6);
        ${plain ? 'gFrost *= 0.25; gFire *= 0.6;' : ''}
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.28, 0.38), gFrost * 0.7);
        gWet = smoothstep(0.62, 0.40, gStone.b);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;
        roughnessFactor = clamp(roughnessFactor - gWet * 0.28 + (gFine.b - 0.5) * 0.35 + gGroove * 0.2 - gFrost * 0.22, 0.52, 1.0);`)
      .replace('#include <normal_fragment_maps>', `
        vec3 bend = vec3(0.0);
        vec2 b2 = (gStone.rg - 0.502) * 0.95 + (gFine.rg - 0.502) * 0.55;
        vec3 across = normalize(cross(flatN, abs(flatN.y) > 0.9 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0)));
        bend = across * b2.x + cross(flatN, across) * b2.y;
        normal = normalize(normal + (viewMatrix * vec4(bend, 0.0)).xyz * faceDirection);`)
      .replace('#include <emissivemap_fragment>', `
        float pulse = 0.75 + 0.25 * sin(uTime * 1.3 + vPlace.x * 2.0 + vPlace.z * 3.1);
        totalEmissiveRadiance += (vec3(1.0, 0.20, 0.03) * gFire + vec3(1.0, 0.55, 0.15) * gFire * gFire * 0.8) * 1.7 * uGlow * pulse;`)
      .replace('#include <tonemapping_fragment>', `
        vec3 off = vPlace - cameraPosition;
        float gone = 1.0 - exp(-dot(off, off) * ${fog.toFixed(5)});
        float mist = smoothstep(0.7, -0.6, vPlace.y) * smoothstep(${mist[0].toFixed(1)}, ${mist[1].toFixed(1)}, length(vPlace.xz));
        mist *= 0.35 + 0.65 * texture2D(uStone, vPlace.xz * 0.035 + uTime * 0.004).b;
        gone = max(gone, mist * 0.85);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, haze(normalize(off)${axis === 'x' ? '.x' : '.z * -1.0'}) * 0.22, gone);
        #include <tonemapping_fragment>`)
      .replace('#include <fog_fragment>', '');
  };
  // The text above is the same for every kind of stone; the finished shader is not.
  material.customProgramCacheKey = () => `duel-stone-${scale}-${board}-${axis}-${fog}-${mist}-${plain}`;
  return material;
}

export function sky() {
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 vDir;
      uniform float uTime;
      ${HAZE}
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.07 + 3.1; a *= 0.5; } return s; }
      void main() {
        vec3 d = normalize(vDir);
        float fire = smoothstep(-0.45, 0.75, d.x);
        float up = max(d.y, 0.0);
        vec3 glow = haze(d.x);
        vec3 col = mix(glow * 0.9, vec3(0.006, 0.008, 0.016), pow(clamp(up * 2.3, 0.0, 1.0), 0.55));
        vec2 q = d.xz / (up + 0.22);
        float cloud = fbm(q * 1.4 + vec2(uTime * 0.012, 0.0));
        col += glow * smoothstep(0.45, 0.85, cloud) * 0.45 * smoothstep(0.02, 0.35, up);
        // Far peaks: sharp and cold on one side, a smoking cone on the other.
        float a = atan(d.x, -d.z);
        float peaks = 0.05 + 0.13 * fbm(vec2(a * 3.0 + 7.0, 1.0)) + 0.07 * abs(fract(a * 2.6) - 0.5) * (1.0 - fire);
        float cone = 0.30 - abs(a - 1.05) * 0.62;
        cone = min(cone, 0.215 + 0.012 * noise(vec2(a * 40.0, 2.0)));
        float ridge = max(peaks, cone);
        float mask = smoothstep(ridge + 0.004, ridge - 0.004, d.y);
        vec3 land = glow * 0.22;
        float vent = exp(-pow((a - 1.05) / 0.10, 2.0));
        col += vec3(1.0, 0.24, 0.04) * vent * exp(-max(0.0, d.y - 0.215) * 9.0) * 0.75 * step(ridge, d.y) * (0.6 + 0.6 * fbm(vec2(a * 14.0, d.y * 9.0 - uTime * 0.15)));
        float stream = smoothstep(0.018, 0.0, abs(a - 1.05 - 0.05 * sin(d.y * 34.0) - (0.21 - d.y) * 0.35)) * step(d.y, 0.21) * step(0.02, d.y);
        land += vec3(1.0, 0.20, 0.02) * stream * 0.9;
        col = mix(col, land, mask);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(60, 48, 32), material);
  mesh.renderOrder = -1;
  return mesh;
}

/**
 * Soft boxes of light: this is what the metal reflects. Each army gets its own
 * mood, so pale steel stays cold even when it faces the lava.
 */
export function surroundings(renderer, warm) {
  const room = new Scene();
  const panel = (color, strength, size, at) => {
    const mesh = new Mesh(new PlaneGeometry(...size), new MeshBasicMaterial({ color, side: DoubleSide }));
    mesh.material.color.multiplyScalar(strength);
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  const shell = new Mesh(new SphereGeometry(20, 24, 16), new ShaderMaterial({
    side: BackSide,
    vertexShader: 'varying vec3 v; void main() { v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 v; void main() {
      vec3 rim = ${warm ? 'vec3(0.16, 0.065, 0.035)' : 'vec3(0.060, 0.105, 0.170)'};
      vec3 c = mix(rim, vec3(0.035, 0.045, 0.065), smoothstep(0.0, 0.8, v.y));
      c = mix(c, vec3(0.022, 0.020, 0.020), smoothstep(0.02, -0.25, v.y));
      gl_FragColor = vec4(c, 1.0); }`,
  }));
  room.add(shell);
  panel(warm ? 0xffe2c4 : 0xe6f0ff, 4.2, [3, 6], [2, 9, 9]);
  panel(0xc4dcff, warm ? 0.8 : 2.0, [2, 9], [-9, 4, 5]);
  panel(0x6fb0ff, warm ? 1.6 : 5.0, [1.8, 10], [-9, 4, -7]);
  panel(warm ? 0xff7a35 : 0x9cc4ff, warm ? 1.7 : 0.9, [1.8, 10], [9, 4, -7]);
  panel(warm ? 0xffb27a : 0xbcd2f0, warm ? 1.3 : 1.5, [2, 8], [10, 3, 4]);
  const maker = new PMREMGenerator(renderer);
  const target = maker.fromScene(room, 0.025);
  maker.dispose();
  room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return target.texture;
}

/** A long crystal with six sides, one unit tall. */
export function crystalShape() {
  const points = [];
  const index = [];
  for (const [y, r] of [[0, 0.13], [0.68, 0.17]]) {
    for (let i = 0; i < 6; i++) points.push(Math.cos(i / 6 * Math.PI * 2) * r, y, Math.sin(i / 6 * Math.PI * 2) * r);
  }
  points.push(0.03, 1, 0.01);
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    index.push(i, i + 6, j, j, i + 6, j + 6, i + 6, 12, j + 6);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(points, 3));
  g.setIndex(index);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

export function scatter(geometry, material, places) {
  const mesh = new InstancedMesh(geometry, material, places.length);
  const o = new Object3D();
  places.forEach(({ at, turn = [0, 0, 0], size }, i) => {
    o.position.set(...at);
    o.rotation.set(...turn);
    o.scale.set(...size);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  });
  mesh.frustumCulled = false;
  return mesh;
}

export class Arena {
  constructor(scene, renderer, level) {
    this.group = new Group();
    scene.add(this.group);
    scene.fog = new FogExp2(FOG, 0.040);
    scene.environment = surroundings(renderer, false);
    scene.environmentIntensity = 0.30;
    const texture = stoneTexture();
    const random = seeded(17);
    this.sky = sky();
    this.group.add(this.sky);

    const floor = stone(texture, { scale: 0.42, tint: 0x3a3a40, board: true, rough: 0.84, glow: 0.8 });
    const rough = stone(texture, { scale: 0.34, tint: 0x2b2b30 });
    const ground = stone(texture, { scale: 0.13, tint: 0x17171b, rough: 0.95, glow: 1.5 });
    this.stones = [floor, rough, ground];

    const top = new Mesh(new CylinderGeometry(RADIUS, RADIUS + 0.10, 0.30, 72, 1), [rough, floor, rough]);
    top.position.y = -0.15;
    top.receiveShadow = true;
    const step = new Mesh(new CylinderGeometry(RADIUS + 0.55, RADIUS + 0.70, 0.30, 60, 1), rough);
    step.position.y = -0.42;
    step.receiveShadow = true;
    const land = new Mesh(new PlaneGeometry(90, 90).rotateX(-Math.PI / 2), ground);
    land.position.y = -0.58;
    land.receiveShadow = true;
    this.group.add(top, step, land);

    // Broken pillars round the edge.
    const block = new BoxGeometry(1, 1, 1, 3, 6, 3);
    const p = block.attributes.position;
    const grow = new Map();
    for (let i = 0; i < p.count; i++) {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => x.toFixed(2)).join();
      if (!grow.has(key)) grow.set(key, [0, 1, 2].map(() => (random() - 0.5) * 0.13));
      const [a, b, c] = grow.get(key);
      const up = p.getY(i) > 0.45 ? 1.6 : 0.25;
      p.setXYZ(i, p.getX(i) + a, p.getY(i) + b * up, p.getZ(i) + c);
    }
    const broken = block.toNonIndexed();
    broken.computeVertexNormals();
    const pillars = [];
    for (const [a, tall] of [[-2.62, 3.3], [-2.15, 1.7], [-1.62, 2.7], [-1.12, 4.0], [-0.60, 1.5], [-0.12, 2.6], [2.72, 1.3], [3.35, 2.2]]) {
      const r = RADIUS + 1.35 + random() * 0.5;
      pillars.push({ at: [Math.cos(a) * r, tall / 2 - 0.6, Math.sin(a) * r], turn: [(random() - 0.5) * 0.12, random() * 3, (random() - 0.5) * 0.12], size: [0.62, tall, 0.62] });
      pillars.push({ at: [Math.cos(a) * r, -0.42, Math.sin(a) * r], turn: [0, random() * 3, 0], size: [1.0, 0.45, 1.0] });
    }
    const posts = scatter(broken, rough, pillars);
    posts.castShadow = true;
    posts.receiveShadow = true;
    this.group.add(posts);

    const rocks = [];
    for (let i = 0; i < 70; i++) {
      const a = random() * Math.PI * 2;
      const r = RADIUS + 1.0 + random() ** 1.6 * 11;
      const s = 0.12 + random() ** 2 * (r > 7 ? 1.7 : 0.5);
      if (Math.sin(a) > 0.25 && s > 0.3) continue; // keep the view open in front
      rocks.push({ at: [Math.cos(a) * r, -0.55 + s * 0.2, Math.sin(a) * r], turn: [random() * 3, random() * 3, random() * 3], size: [s * 1.3, s * (0.7 + random() * 0.9), s] });
    }
    const boulders = scatter(new DodecahedronGeometry(1, 0), rough, rocks);
    boulders.receiveShadow = true;
    this.group.add(boulders);

    // Ice crystals grow on the left; black spikes stand on the right.
    const ice = new MeshStandardMaterial({ color: 0x6fb4e6, roughness: 0.10, metalness: 0.0, emissive: 0x0a3a78, emissiveIntensity: 0.40, envMapIntensity: 1.6, transparent: true, opacity: 0.92 });
    const crystals = [];
    for (const [x, z, n, size] of [[-5.1, -1.6, 7, 1.7], [-4.1, -3.7, 6, 1.2], [-5.7, 0.9, 5, 1.1], [-2.6, -5.2, 5, 1.0], [-7.4, -3.4, 7, 2.6], [-4.35, 0.25, 4, 0.45], [-3.6, -2.35, 4, 0.40]]) {
      for (let i = 0; i < n; i++) {
        const a = random() * Math.PI * 2;
        const lean = i ? 0.25 + random() * 0.45 : 0.06;
        const s = size * (i ? 0.35 + random() * 0.5 : 1);
        crystals.push({ at: [x + Math.cos(a) * 0.22 * size * (i ? 1 : 0), -0.6, z + Math.sin(a) * 0.22 * size * (i ? 1 : 0)], turn: [Math.sin(a) * lean, random() * 3, -Math.cos(a) * lean], size: [s * 0.95, s * 1.35, s * 0.95] });
      }
    }
    const garden = scatter(crystalShape(), ice, crystals);
    garden.castShadow = true;
    this.group.add(garden);
    const spikes = [];
    for (const [x, z, n, size] of [[5.2, -1.8, 6, 1.7], [4.2, -3.9, 6, 1.3], [5.9, 1.0, 4, 1.0], [2.7, -5.4, 5, 1.1], [7.6, -3.6, 6, 2.7]]) {
      for (let i = 0; i < n; i++) {
        const a = random() * Math.PI * 2;
        const lean = i ? 0.2 + random() * 0.5 : 0.1;
        const s = size * (i ? 0.35 + random() * 0.55 : 1);
        spikes.push({ at: [x + Math.cos(a) * 0.35 * size * (i ? 1 : 0), -0.6, z + Math.sin(a) * 0.35 * size * (i ? 1 : 0)], turn: [Math.sin(a) * lean, random() * 3, -Math.cos(a) * lean], size: [s * 1.7, s * 1.2, s * 1.5] });
      }
    }
    const thorns = scatter(crystalShape(), rough, spikes);
    thorns.castShadow = true;
    this.group.add(thorns);

    this.#light(scene, level);
    this.mood(null);
  }

  #light(scene, level) {
    const key = new DirectionalLight(0xfff0e2, 2.2);
    key.position.set(2.2, 5.6, 5.0);
    key.target.position.set(0, 0.8, 0);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(level.shadow);
    Object.assign(key.shadow.camera, { left: -4.4, right: 4.4, top: 3.6, bottom: -3.2, near: 1, far: 16 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.018;
    key.shadow.radius = 3;
    const cold = new DirectionalLight(0x6fb0ff, 2.3);
    cold.position.set(-5, 3.2, -4.6);
    const warm = new DirectionalLight(0xff7a35, 1.2);
    warm.position.set(5, 2.8, -4.6);
    this.key = key;
    this.cold = cold;
    this.warm = warm;
    this.lights = [key, key.target, cold, warm, new HemisphereLight(0x8ea4c8, 0x2a1a14, 0.26)];
    scene.add(...this.lights);
    if (level.light) {
      const lava = new PointLight(0xff5a1c, 2.6, 6, 1.9);
      lava.position.set(4.6, 0.6, -0.6);
      const frost = new PointLight(0x4d9dff, 1.8, 6, 1.9);
      frost.position.set(-4.6, 0.9, -0.6);
      this.lava = lava;
      scene.add(lava, frost);
    }
  }

  /** Both colours of light for the duel; mostly their own when one pawn is on show. */
  mood(army) {
    this.heat = army === 'ice' ? 0.12 : 1;
    this.warm.intensity = { ice: 0.12, volcano: 0.6 }[army] ?? 1.2;
    this.cold.intensity = { ice: 2.6, volcano: 1.1 }[army] ?? 2.3;
    this.key.intensity = army ? 2.7 : 2.2;
  }

  setShadow(size) {
    this.key.shadow.mapSize.setScalar(size);
    this.key.shadow.map?.dispose();
    this.key.shadow.map = null;
  }

  update(time) {
    this.sky.material.uniforms.uTime.value = time;
    for (const s of this.stones) s.userData.uniforms.uTime.value = time;
    if (this.lava) this.lava.intensity = this.heat * (2.6 + 0.6 * Math.sin(time * 5.1) * Math.sin(time * 2.3));
  }

  static get centre() {
    return new Vector3(0, 1, 0);
  }
}
