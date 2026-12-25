// The sizes that docs/DESIGN.md promises, measured on the models as they stand on the board.
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { HEIGHT, RANK, TALL, homeYaw, makeFighter } from '../../src/fights/fighters.js';
import { Actor } from '../../src/pieces/actor.js';
import { RANKS } from '../../src/pieces/roster.js';
import { SHARE } from '../../src/pieces/sizes.js';
import { load } from '../pieces/load.js';
import { board } from './load.js';

const TYPES = ['k', 'q', 'r', 'n', 'b', 'p'];
const COLORS = ['w', 'b'];
/** Not part of a piece's height: weapons, what floats, and the wings of dragons. */
const EXTRA = /^(lance|weapon|shield|ring|banner|flag|halo|arm|fore|finger|thumb|palm|nail|limb|cord|nock|arrow|slide)/;

/** Height of the body, height of everything, and how far it reaches from the middle. */
function measure(group, mesh) {
  group.updateMatrixWorld(true);
  mesh.skeleton.update();
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const extra = mesh.skeleton.bones.map((bone) => EXTRA.test(bone.name));
  const v = new Vector3();
  const out = { tall: 0, high: 0, wide: 0, broad: 0, low: 9 };
  for (let i = 0; i < position.count; i++) {
    mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
    let main = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, main)) main = k;
    if (!extra[skinIndex.getComponent(i, main)]) {
      out.tall = Math.max(out.tall, v.y);
      out.broad = Math.max(out.broad, Math.abs(v.x));
    }
    out.high = Math.max(out.high, v.y);
    out.low = Math.min(out.low, v.y);
    out.wide = Math.max(out.wide, Math.abs(v.x), Math.abs(v.z));
  }
  return out;
}

const sizes = {};
beforeAll(async () => {
  const { store } = await board();
  for (const color of COLORS) for (const type of TYPES) {
    const fighter = makeFighter(type, color, store.light.get(color + type));
    const seen = [];
    for (let t = 0.3; t < 13; t += 1.6) {
      fighter.put(0, 0, homeYaw(color));
      fighter.idle(t);
      fighter.write(1 / 30);
      seen.push(measure(fighter.group, fighter.mesh));
    }
    sizes[color + type] = {
      tall: seen.reduce((sum, s) => sum + s.tall, 0) / seen.length, high: Math.max(...seen.map((s) => s.high)),
      wide: Math.max(...seen.map((s) => s.wide)), broad: Math.max(...seen.map((s) => s.broad)), low: Math.min(...seen.map((s) => s.low)),
    };
  }
});

describe.each(COLORS)('the army of %s', (color) => {
  it.each(TYPES)('%s has its share of the height of the king', (type) => {
    expect(sizes[color + type].tall / sizes[`${color}k`].tall).toBeCloseTo(SHARE[RANK[type]], 1.7);
    expect(Math.abs(sizes[color + type].tall - TALL[type])).toBeLessThan(0.02);
  });

  it('has the rook as its broadest piece, seen from the front', () => {
    for (const type of ['k', 'q', 'b', 'p', 'n']) expect(sizes[`${color}r`].broad, type).toBeGreaterThan(sizes[color + type].broad * 1.1);
  });

  it.each(TYPES)('%s stays inside its square and under the height the camera counts with', (type) => {
    const { wide, high, low } = sizes[color + type];
    expect(wide).toBeLessThanOrEqual(type === 'n' ? 0.53 : 0.51);
    expect(high).toBeLessThanOrEqual(HEIGHT[type] + 0.03);
    expect(low).toBeGreaterThan(-0.03);
  });
});

it('the pieces page shows them in the same proportions', async () => {
  for (const army of ['ice', 'volcano']) {
    const tall = {};
    for (const rank of RANKS) {
      const actor = await load(army, rank);
      expect(actor).toBeInstanceOf(Actor);
      actor.update(1 / 60);
      tall[rank] = measure(actor.group, actor.body.mesh).tall;
    }
    for (const rank of RANKS) expect(tall[rank] / tall.king, `${army} ${rank}`).toBeCloseTo(SHARE[rank], 1.7);
  }
});
