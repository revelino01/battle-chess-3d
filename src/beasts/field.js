import {
  BoxGeometry, Color, CylinderGeometry, DirectionalLight, DodecahedronGeometry, FogExp2, Group, HemisphereLight, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight,
} from 'three';
import { crystalShape, scatter, sky, stone, surroundings } from '../duel/arena.js';
import { seeded, stoneTexture } from '../duel/noise.js';

/** The same arena as the duel, with a whole chessboard in it. One unit is one square. */
export class Field {
  constructor(scene, renderer, level) {
    this.group = new Group();
    scene.add(this.group);
    scene.fog = new FogExp2(0x0b0d14, 0.040);
    scene.environment = surroundings(renderer, false);
    scene.environmentIntensity = 0.32;
    const texture = stoneTexture();
    const random = seeded(29);
    this.sky = sky();
    this.group.add(this.sky);

    const tile = stone(texture, { scale: 0.62, tint: 0xffffff, rough: 0.80, glow: 0.25 });
    const rough = stone(texture, { scale: 0.34, tint: 0x2b2b30 });
    const ground = stone(texture, { scale: 0.13, tint: 0x17171b, rough: 0.95, glow: 1.5 });
    this.stones = [tile, rough, ground];

    // Sixty-four slabs with a small gap between them.
    const slab = new CylinderGeometry(0.698 - 0.0125, 0.698, 0.05, 4, 1).rotateY(Math.PI / 4).translate(0, -0.025, 0);
    const flat = slab.toNonIndexed();
    flat.computeVertexNormals();
    const places = [];
    for (let i = 0; i < 64; i++) places.push({ at: [(i % 8) - 3.5, 0, Math.floor(i / 8) - 3.5], size: [1, 1, 1] });
    const board = scatter(flat, tile, places);
    const dark = new Color(0x17181d);
    const pale = new Color(0x62636b);
    for (let i = 0; i < 64; i++) board.setColorAt(i, ((i % 8) + Math.floor(i / 8)) % 2 ? dark : pale);
    board.receiveShadow = true;
    const frame = new Mesh(new BoxGeometry(8.7, 0.3, 8.7), rough);
    frame.position.y = -0.180;
    const step = new Mesh(new CylinderGeometry(7.0, 7.25, 0.34, 72, 1), rough);
    step.position.y = -0.44;
    const land = new Mesh(new PlaneGeometry(110, 110).rotateX(-Math.PI / 2), ground);
    land.position.y = -0.60;
    for (const mesh of [frame, step, land]) mesh.receiveShadow = true;
    this.group.add(board, frame, step, land);

    const block = new BoxGeometry(1, 1, 1, 2, 5, 2);
    const p = block.attributes.position;
    const grow = new Map();
    for (let i = 0; i < p.count; i++) {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => x.toFixed(2)).join();
      if (!grow.has(key)) grow.set(key, [0, 1, 2].map(() => (random() - 0.5) * 0.13));
      const [a, b, c] = grow.get(key);
      p.setXYZ(i, p.getX(i) + a, p.getY(i) + b * (p.getY(i) > 0.45 ? 1.6 : 0.25), p.getZ(i) + c);
    }
    const broken = block.toNonIndexed();
    broken.computeVertexNormals();
    const pillars = [];
    for (const [a, tall] of [[-2.75, 3.0], [-2.30, 1.8], [-1.80, 3.6], [-1.30, 2.4], [-0.85, 4.2], [-0.40, 1.6], [2.75, 1.4]]) {
      const r = 7.9 + random() * 0.6;
      pillars.push({ at: [Math.cos(a) * r, tall / 2 - 0.6, Math.sin(a) * r], turn: [(random() - 0.5) * 0.12, random() * 3, (random() - 0.5) * 0.12], size: [0.7, tall, 0.7] });
      pillars.push({ at: [Math.cos(a) * r, -0.42, Math.sin(a) * r], turn: [0, random() * 3, 0], size: [1.15, 0.45, 1.15] });
    }
    const posts = scatter(broken, rough, pillars);
    const rocks = [];
    for (let i = 0; i < 80; i++) {
      const a = random() * Math.PI * 2;
      const r = 7.6 + random() ** 1.6 * 13;
      const s = 0.14 + random() ** 2 * (r > 10 ? 1.9 : 0.5);
      if (Math.sin(a) > 0.2 && s > 0.3) continue; // keep the view open in front
      rocks.push({ at: [Math.cos(a) * r, -0.55 + s * 0.2, Math.sin(a) * r], turn: [random() * 3, random() * 3, random() * 3], size: [s * 1.3, s * (0.7 + random() * 0.9), s] });
    }
    const boulders = scatter(new DodecahedronGeometry(1, 0), rough, rocks);
    this.group.add(posts, boulders);

    const ice = new MeshStandardMaterial({ color: 0x6fb4e6, roughness: 0.10, metalness: 0, emissive: 0x0a3a78, emissiveIntensity: 0.40, envMapIntensity: 1.6, transparent: true, opacity: 0.92 });
    const cluster = (list, wide) => list.flatMap(([x, z, n, size]) => Array.from({ length: n }, (_, i) => {
      const a = random() * Math.PI * 2;
      const lean = i ? 0.25 + random() * 0.45 : 0.06;
      const s = size * (i ? 0.35 + random() * 0.5 : 1);
      const off = i ? 0.26 * size : 0;
      return { at: [x + Math.cos(a) * off, -0.6, z + Math.sin(a) * off], turn: [Math.sin(a) * lean, random() * 3, -Math.cos(a) * lean], size: [s * wide, s * 1.35, s * wide] };
    }));
    this.group.add(
      scatter(crystalShape(), ice, cluster([[-8.6, -2.2, 7, 2.0], [-7.2, -5.4, 6, 1.5], [-9.0, 1.2, 5, 1.2], [-5.0, -7.8, 5, 1.2], [-12, -5.0, 7, 3.0], [-7.4, 2.8, 4, 0.6]], 0.95)),
      scatter(crystalShape(), rough, cluster([[8.8, -2.4, 6, 2.0], [7.4, -5.6, 6, 1.6], [9.4, 1.2, 4, 1.2], [5.0, -7.9, 5, 1.3], [12.2, -5.2, 6, 3.2]], 1.6)),
    );
    this.#light(scene, level);
  }

  #light(scene, level) {
    const key = new DirectionalLight(0xfff0e2, 2.5);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(level.shadow);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.012;
    key.shadow.radius = 3;
    const cold = new DirectionalLight(0x8fbfff, 1.7);
    cold.position.set(-5, 3.2, -4.6);
    const warm = new DirectionalLight(0xff7a35, 1.3);
    warm.position.set(5, 2.8, -4.6);
    Object.assign(this, { key, cold, warm });
    scene.add(key, key.target, cold, warm, new HemisphereLight(0x8ea4c8, 0x2a1a14, 0.34));
    this.focus(0, 0, 3);
    if (level.light) {
      const lava = new PointLight(0xff5a1c, 4, 9, 1.8);
      lava.position.set(7.2, 0.7, -0.8);
      const frost = new PointLight(0x4d9dff, 3, 9, 1.8);
      frost.position.set(-7.2, 1.0, -0.8);
      this.lava = lava;
      scene.add(lava, frost);
    }
  }

  /** Point the shadow at what matters, so it stays sharp. */
  focus(x, z, size) {
    const { key } = this;
    key.target.position.set(x, 0.6, z);
    key.position.set(x + 2.4, 6.6, z + 5.2);
    key.target.updateMatrixWorld();
    Object.assign(key.shadow.camera, { left: -size, right: size, top: size * 0.9, bottom: -size * 0.8, near: 0.5, far: 18 });
    key.shadow.camera.updateProjectionMatrix();
  }

  /** Mostly its own colour of light when one piece is on show. */
  mood(army) {
    this.warm.intensity = { ice: 0.25, volcano: 0.9 }[army] ?? 1.3;
    this.key.intensity = army ? 2.6 : 3.3;
    this.cold.intensity = { ice: 1.7, volcano: 1.2 }[army] ?? 1.7;
  }

  setShadow(size) {
    this.key.shadow.mapSize.setScalar(size);
    this.key.shadow.map?.dispose();
    this.key.shadow.map = null;
  }

  update(time) {
    this.sky.material.uniforms.uTime.value = time;
    for (const s of this.stones) s.userData.uniforms.uTime.value = time;
    if (this.lava) this.lava.intensity = 4 + 0.9 * Math.sin(time * 5.1) * Math.sin(time * 2.3);
  }
}
