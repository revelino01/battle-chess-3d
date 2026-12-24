import { BoxGeometry, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { seeded } from '../duel/noise.js';
import { Actor } from './actor.js';
import { twin } from './library.js';
import { ARMIES } from './roster.js';

export const SQUARE = 0.64;
export const SIZE = 0.46; // of a fighter on the board
const TOP = 0.10;
// Knights and rooks do not exist yet, so pawns hold their places.
export const BACK_ROW = ['pawn', 'pawn', 'bishop', 'queen', 'king', 'bishop', 'pawn', 'pawn'];
/** Bodies that share a skeleton breathe together; a few of each keep the crowd alive. */
export const RHYTHMS = { king: 1, queen: 1, bishop: 2, pawn: 3 };

/** Where all 32 stand: [{ army, rank, file, row, rhythm }], file and row from 0. */
export function setUp() {
  const all = [];
  for (const army of ARMIES) {
    const [home, front] = army === 'ice' ? [0, 1] : [7, 6];
    const seen = {};
    for (const [row, ranks] of [[home, BACK_ROW], [front, Array(8).fill('pawn')]]) {
      ranks.forEach((rank, file) => {
        const n = (seen[rank] = (seen[rank] ?? -1) + 1);
        all.push({ army, rank, file, row, rhythm: n % RHYTHMS[rank] });
      });
    }
  }
  return all;
}

/** 32 light pieces in their first position, all breathing. */
export class Board {
  constructor(models) {
    this.group = new Group();
    this.#ground();
    this.actors = {};
    for (const { army, rank, file, row, rhythm } of setUp()) {
      const key = `${army}-${rank}-${rhythm}`;
      if (!this.actors[key]) {
        const actor = new Actor(army, rank, clone(models[`${army}-${rank}`].scene));
        actor.offset = rhythm * 1.9 + (army === 'ice' ? 0 : 0.8);
        actor.reset();
        this.actors[key] = actor;
      }
      const body = twin(this.actors[key].body.mesh);
      body.position.set((file - 3.5) * SQUARE, TOP, (3.5 - row) * SQUARE);
      body.scale.setScalar(SIZE);
      body.rotation.y = (army === 'ice' ? Math.PI : 0) + Math.sin(file * 7 + row * 3) * 0.06;
      this.group.add(body);
    }
    this.turn = 0;
    for (const actor of Object.values(this.actors)) this.#pose(actor, 1 / 30);
  }

  #ground() {
    const random = seeded(5);
    const tile = new InstancedMesh(new BoxGeometry(SQUARE * 0.985, 0.06, SQUARE * 0.985), new MeshStandardMaterial({ roughness: 0.62, metalness: 0 }), 64);
    const color = new Color();
    for (let i = 0; i < 64; i++) {
      const [file, row] = [i % 8, Math.floor(i / 8)];
      tile.setMatrixAt(i, new Matrix4().makeTranslation((file - 3.5) * SQUARE, TOP - 0.03, (3.5 - row) * SQUARE));
      const dark = (file + row) % 2 === 0;
      // The far half is warm and the near half is cold, like the arena round it.
      const warm = row / 7;
      if (dark) color.setRGB(0.030 + 0.030 * warm, 0.036, 0.060 - 0.030 * warm);
      else color.setRGB(0.200 + 0.080 * warm, 0.225, 0.270 - 0.070 * warm);
      tile.setColorAt(i, color.multiplyScalar(0.88 + 0.24 * random()));
    }
    tile.receiveShadow = true;
    const slab = new Mesh(new BoxGeometry(SQUARE * 8.5, 0.09, SQUARE * 8.5), new MeshStandardMaterial({ color: 0x15161b, roughness: 0.5, metalness: 0.4 }));
    slab.position.y = TOP - 0.056;
    slab.receiveShadow = true;
    const foot = new Mesh(new CylinderGeometry(0.05, 0.05, 0.12, 8), slab.material);
    this.group.add(tile, slab);
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const stud = foot.clone();
      stud.position.set(x * SQUARE * 4.13, TOP - 0.04, z * SQUARE * 4.13);
      this.group.add(stud);
    }
  }

  #pose(actor, delta) {
    actor.update(delta);
    // The posing body is not in the scene, so its bones are brought up to date here.
    actor.group.updateMatrixWorld(true);
  }

  /** Bodies take turns: half of them move on each frame, which saves a phone a lot of work. */
  update(delta) {
    this.turn ^= 1;
    Object.values(this.actors).forEach((actor, i) => {
      actor.owed = (actor.owed ?? 0) + delta;
      if (i % 2 !== this.turn) return;
      this.#pose(actor, actor.owed);
      actor.owed = 0;
    });
  }
}
