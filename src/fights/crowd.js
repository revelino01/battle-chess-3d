// The army at rest. Pieces of the same kind share a few breathing skeletons, so thirty-two
// bodies cost no more than about twenty poses, and far fewer on a slow device.
import { Box3, Group, Matrix4, SkinnedMesh, Sphere, Vector3 } from 'three';
import { HEIGHT, homeYaw, makeFighter } from './fighters.js';

/** How many different rhythms there are of each kind, for each army. */
const RHYTHMS = { p: 3, n: 2, b: 2, r: 2, q: 1, k: 1 };
const NONE = new Matrix4();

export class Crowd {
  constructor(store, look) {
    this.store = store;
    this.look = look; // (color) => { sharp, environment }
    this.rigs = new Map();
    this.pieces = new Map(); // object -> { type, color, key }
    this.clock = 0;
    this.rate = 30; // poses a second for each skeleton
    this.count = 0;
  }

  offset(type, color, n) {
    return n * 1.9 + (color === 'w' ? 0 : 0.8) + { p: 0, n: 1.1, b: 0.6, r: 2.3, q: 0.3, k: 1.7 }[type];
  }

  #rig(type, color, n) {
    const key = `${color}${type}${n}`;
    let entry = this.rigs.get(key);
    if (!entry) {
      const scene = this.store.light.get(color + type);
      if (!scene) return null;
      const first = this.rigs.get(`${color}${type}0`);
      const fighter = makeFighter(type, color, scene, { ...this.look(color) });
      if (first && first !== entry) { // one material for all of them
        fighter.material.dispose();
        fighter.mesh.material = fighter.material = first.fighter.material;
        fighter.glow = first.fighter.glow;
      }
      entry = { key, fighter, offset: this.offset(type, color, n), owed: 0, used: 0 };
      fighter.put(0, 0, 0);
      fighter.idle(this.clock + entry.offset);
      fighter.settle();
      fighter.write(0);
      fighter.group.updateMatrixWorld(true);
      this.rigs.set(key, entry);
    }
    return entry;
  }

  /** A new piece for the board, facing the enemy; null without a model. */
  create(type, color) {
    if (!RHYTHMS[type] || !homeYaw || (color !== 'w' && color !== 'b')) return null;
    // Neighbours should not breathe as one: take the rhythm with the fewest bodies.
    let best = null;
    for (let n = 0; n < RHYTHMS[type]; n++) {
      const entry = this.#rig(type, color, n);
      if (!entry) return null;
      const used = [...this.pieces].filter(([object, p]) => p.entry === entry && object.parent).length;
      if (!best || used < best.used) best = { entry, used };
    }
    const { entry } = best;
    const { mesh } = entry.fighter;
    const twin = new SkinnedMesh(mesh.geometry, mesh.material);
    twin.bindMode = 'detached';
    twin.bind(mesh.skeleton, NONE);
    twin.castShadow = true;
    twin.receiveShadow = true;
    const tall = HEIGHT[type];
    twin.boundingSphere = new Sphere(new Vector3(0, tall / 2, 0), tall * 0.72);
    twin.boundingBox = new Box3(new Vector3(-0.56, -0.05, -0.56), new Vector3(0.56, tall + 0.08, 0.56));
    const object = new Group();
    object.name = `piece-${color}${type}`;
    object.rotation.y = homeYaw(color);
    object.add(twin);
    this.pieces.set(object, { type, color, entry });
    return object;
  }

  /** The clock a piece breathes by. */
  clockOf(object) {
    const piece = this.pieces.get(object);
    return this.clock + (piece?.entry.offset ?? 0);
  }

  update(delta) {
    this.clock += delta;
    const alive = new Set();
    for (const [object, { entry }] of this.pieces) {
      if (!object.parent) this.pieces.delete(object); // core has taken it off the board
      else if (object.visible) alive.add(entry);
    }
    const now = [...alive];
    for (const entry of now) entry.owed += delta;
    // Whoever has waited longest goes first, and never everybody in one frame.
    const due = now.filter((e) => e.owed >= 1 / this.rate).sort((a, b) => b.owed - a.owed);
    const most = Math.max(1, Math.ceil(now.length * Math.min(1, this.rate * delta) * 1.2));
    for (const entry of due.slice(0, most)) {
      const { fighter } = entry;
      fighter.idle(this.clock + entry.offset);
      // One small step of the clothes is enough for someone who stands still.
      fighter.write(Math.min(entry.owed, 1 / 90));
      fighter.glow?.(this.clock);
      fighter.group.updateMatrixWorld(true);
      entry.owed = 0;
    }
  }

  dispose() {
    for (const { fighter } of this.rigs.values()) fighter.dispose();
    this.rigs.clear();
    this.pieces.clear();
  }
}
