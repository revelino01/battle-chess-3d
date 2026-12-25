// The board and the land round it: ice behind White, a volcano behind Black.
// The playing surface is at y = 0 and one unit is one square.
import {
  BoxGeometry, Color, DirectionalLight, DodecahedronGeometry, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight,
} from 'three';
import { crystalShape, scatter, sky, stone, surroundings } from '../duel/arena.js';
import { seeded, stoneTexture } from '../duel/noise.js';
import { BOARD_SIZE, HALF_BOARD, indicesToSquare, isLightSquare, squareToWorld } from './coords.js';

export const BORDER = 0.66;
const OUTER = BOARD_SIZE + BORDER * 2;
const GROUND = -0.62;

export class Land {
  constructor(scene, renderer, { shadow = 2048 } = {}) {
    this.scene = scene;
    this.group = new Group();
    this.group.name = 'land';
    scene.add(this.group);
    scene.background = new Color(0x07080d);
    scene.environment = surroundings(renderer, false);
    scene.environmentIntensity = 0.36;
    const texture = (this.texture = stoneTexture());
    const random = seeded(41);
    const z = { axis: 'z', fog: 0.0006, mist: [7.5, 15] };
    this.sky = sky();
    this.sky.rotation.y = Math.PI / 2; // the volcano stands behind Black
    const tile = stone(texture, { scale: 0.55, tint: 0xffffff, rough: 0.95, glow: 0.10, plain: true, ...z, fog: 0.00002, mist: [40, 50] });
    const frame = stone(texture, { scale: 0.42, tint: 0x1b1c21, rough: 0.9, glow: 0.25, ...z, fog: 0.0001, mist: [40, 50] });
    const rough = stone(texture, { scale: 0.30, tint: 0x34343b, ...z });
    const ground = stone(texture, { scale: 0.12, tint: 0x1c1c22, rough: 0.95, glow: 0.75, ...z, fog: 0.0012 });
    this.stones = [tile, frame, rough, ground];
    this.group.add(this.sky);
    this.#board(tile, frame, random);
    this.#outside(rough, ground, random);
    this.#lights(shadow);
  }

  #board(tile, frame, random) {
    const tiles = new InstancedMesh(new BoxGeometry(0.985, 0.12, 0.985), tile, 64);
    const color = new Color();
    for (let i = 0; i < 64; i++) {
      const square = indicesToSquare(i % 8, Math.floor(i / 8));
      const at = squareToWorld(square);
      tiles.setMatrixAt(i, new Matrix4().makeTranslation(at.x, -0.06, at.z));
      // The far half leans towards ember and the near half towards frost; light and dark stay far apart.
      const hot = Math.floor(i / 8) / 7;
      if (isLightSquare(square)) color.setRGB(0.25 + 0.07 * hot, 0.275, 0.33 - 0.09 * hot);
      else color.setRGB(0.026 + 0.018 * hot, 0.032 - 0.008 * hot, 0.055 - 0.034 * hot);
      tiles.setColorAt(i, color.multiplyScalar(0.94 + 0.12 * random()));
    }
    tiles.receiveShadow = true;
    const rim = new Mesh(new BoxGeometry(OUTER, 0.30, OUTER), frame);
    rim.position.y = -0.165;
    const foot = new Mesh(new BoxGeometry(OUTER + 0.5, 0.26, OUTER + 0.5), frame);
    foot.position.y = -0.44;
    for (const mesh of [rim, foot]) mesh.receiveShadow = true;
    // A thin line of metal round the field.
    const metal = new MeshStandardMaterial({ color: 0xb9a06a, roughness: 0.36, metalness: 0.85 });
    for (const [w, d, x, y] of [[8.07, 0.03, 0, HALF_BOARD + 0.02], [8.07, 0.03, 0, -HALF_BOARD - 0.02], [0.03, 8.07, HALF_BOARD + 0.02, 0], [0.03, 8.07, -HALF_BOARD - 0.02, 0]]) {
      const line = new Mesh(new BoxGeometry(w, 0.02, d), metal);
      line.position.set(x, -0.012, y);
      this.group.add(line);
    }
    this.group.add(tiles, rim, foot);
  }

  #outside(rough, ground, random) {
    const land = new Mesh(new PlaneGeometry(130, 130).rotateX(-Math.PI / 2), ground);
    land.position.y = GROUND;
    land.receiveShadow = true;
    const rocks = [];
    for (let i = 0; i < 110; i++) {
      const a = random() * Math.PI * 2;
      const r = 7.6 + random() ** 1.5 * 17;
      const s = 0.12 + random() ** 2 * (r > 12 ? 2.2 : 0.36);
      rocks.push({ at: [Math.cos(a) * r, GROUND + s * 0.2, Math.sin(a) * r], turn: [random() * 3, random() * 3, random() * 3], size: [s * 1.3, s * (0.7 + random() * 0.9), s] });
    }
    // What stands tall stays far out, so that a camera close to the board is never inside it.
    const cluster = (list, wide) => list.flatMap(([x, z, n, size]) => Array.from({ length: n }, (_, i) => {
      const a = random() * Math.PI * 2;
      const lean = i ? 0.25 + random() * 0.45 : 0.06;
      const s = size * (i ? 0.35 + random() * 0.5 : 1);
      const off = i ? 0.26 * size : 0;
      return { at: [x + Math.cos(a) * off, GROUND, z + Math.sin(a) * off], turn: [Math.sin(a) * lean, random() * 3, -Math.cos(a) * lean], size: [s * wide, s * 1.35, s * wide] };
    }));
    const ice = new MeshStandardMaterial({ color: 0x6fb4e6, roughness: 0.24, metalness: 0, emissive: 0x0a3a78, emissiveIntensity: 0.45, envMapIntensity: 1.6, transparent: true, opacity: 0.92 });
    const small = [[-5.9, 3.4, 5, 0.55], [5.9, 4.6, 5, 0.6], [-6.1, 5.9, 6, 0.75], [6.3, 2.2, 4, 0.4], [2.2, 6.0, 4, 0.35], [-2.6, 6.2, 4, 0.4]];
    const big = [[-11.6, 5.5, 7, 2.4], [11.8, 6.5, 7, 2.6], [-8.6, 11.5, 7, 2.2], [8.2, 12.0, 6, 2.0], [0.5, 14.5, 7, 2.8], [-15, 1.0, 6, 3.0], [15.5, 0.8, 5, 2.6]];
    const mirror = (list) => list.map(([x, z, n, s]) => [-x, -z, n, s]);
    this.group.add(
      land, scatter(new DodecahedronGeometry(1, 0), rough, rocks),
      scatter(crystalShape(), ice, cluster([...small, ...big], 0.95)),
      scatter(crystalShape(), rough, cluster(mirror([...small, ...big]), 1.6)),
    );
  }

  #lights(shadow) {
    const key = new DirectionalLight(0xfff0e0, 2.5);
    key.position.set(5.2, 10.5, 3.6);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(shadow);
    Object.assign(key.shadow.camera, { left: -6.4, right: 6.4, top: 6.4, bottom: -6.4, near: 1, far: 24 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.022;
    key.shadow.radius = 2.5;
    // Each army has its own light behind it, which draws a bright line round heads and shoulders.
    const cold = new DirectionalLight(0x7db8ff, 1.9);
    cold.position.set(-4.5, 5.5, 8);
    const warm = new DirectionalLight(0xff8040, 1.5);
    warm.position.set(4.0, 5.0, -8);
    this.key = key;
    // And one that comes from where the player looks, so that the far army is never a dark crowd.
    const eye = new DirectionalLight(0xfff4ea, 1.1);
    this.eye = eye;
    this.lights = [key, key.target, cold, warm, eye, new HemisphereLight(0xa9bddf, 0x3a2a22, 0.75)];
    const lava = new PointLight(0xff5a1c, 7, 9, 1.8);
    lava.position.set(0, 0.7, -7.4);
    const frost = new PointLight(0x4d9dff, 6, 9, 1.8);
    frost.position.set(0, 0.9, 7.4);
    this.lava = lava;
    this.glows = [lava, frost];
    this.lights.push(lava, frost);
    this.scene.add(...this.lights);
  }

  setLevel({ shadow: size, light }) {
    for (const glow of this.glows) glow.visible = light;
    const { shadow } = this.key;
    if (shadow.mapSize.x === size) return;
    shadow.mapSize.setScalar(size);
    shadow.map?.dispose();
    shadow.map = null;
  }

  update(time, camera) {
    if (camera) this.eye.position.copy(camera.position).setY(camera.position.y * 0.45);
    this.sky.material.uniforms.uTime.value = time;
    for (const s of this.stones) s.userData.uniforms.uTime.value = time;
    this.lava.intensity = 7 + 1.4 * Math.sin(time * 5.1) * Math.sin(time * 2.3);
  }

  dispose() {
    this.group.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) m?.dispose(); o.dispose?.(); });
    this.texture.dispose();
    this.scene.environment?.dispose();
    this.key.shadow.map?.dispose();
    this.scene.remove(this.group, ...this.lights);
  }
}
