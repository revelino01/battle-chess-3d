// The queen's gown and the bishop's robe: always round both legs, never through the floor, whatever they do.
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { squareToWorld } from '../../src/core/coords.js';
import { makeFighter } from '../../src/fights/fighters.js';
import { sceneFor } from '../../src/fights/scenes.js';
import { ARMIES, motionsOf, ROSTER } from '../../src/pieces/roster.js';
import { board } from '../fights/load.js';
import { depth, load, play } from './load.js';

/** Is a point inside a ring of points, seen from above? */
const inside = (x, z, ring) => ring.reduce((odd, a, i) => {
  const b = ring[(i + 1) % ring.length];
  return (a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x ? !odd : odd;
}, false);

/** Rows of the gown or robe that a shin has left. */
function escaped(body) {
  const { chains, rows } = body.cloths.find((c) => c.name === 'gown' || c.name === 'robe');
  const out = [];
  if (body.p.pelvis.y < 0.66) return out;
  for (let r = 1; r <= rows; r++) {
    const ring = chains.map((chain) => chain[r].now);
    const height = ring.reduce((sum, n) => sum + n.y, 0) / ring.length;
    for (const s of ['l', 'r']) {
      const [hip, knee, foot] = ['thigh', 'calf', 'foot'].map((n) => body.p[`${n}_${s}`]);
      const [a, b] = height > knee.y ? [hip, knee] : [knee, foot];
      const at = a.clone().lerp(b, Math.min(1, Math.max(0, (a.y - height) / Math.max(0.05, a.y - b.y))));
      if (!inside(at.x, at.z, ring)) out.push(`${s}${r}`);
    }
  }
  return out;
}

const lowest = (body) => {
  body.group.updateMatrixWorld(true);
  const { mesh } = body;
  mesh.skeleton.update();
  const v = new Vector3();
  let low = 9;
  for (let i = 0; i < mesh.geometry.attributes.position.count; i += 2) low = Math.min(low, mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).y);
  return low;
};

describe.each(ARMIES)('the gown of the %s queen', (army) => {
  let actor;
  beforeAll(async () => { actor = await load(army, 'queen', true); });

  it.each(['idle', 'walk', 'attack', 'death'])('%s: goes round both legs and stays above the floor', (action) => {
    let n = 0;
    play(actor, action, motionsOf(army, 'queen')[action].end ?? 3, (t) => {
      expect(escaped(actor.body), t.toFixed(2)).toEqual([]);
      expect(depth(actor), t.toFixed(2)).toBeLessThan(0.03);
      if (n++ % 6 === 0) expect(lowest(actor.body), t.toFixed(2)).toBeGreaterThan(-0.05);
    });
  });

  it('in the air it opens: the hem is wider in the turn than the hips', () => {
    let widest = 0;
    play(actor, 'attack', 1.1, () => {
      for (const chain of actor.body.cloths.find((c) => c.name === 'gown').chains) widest = Math.max(widest, chain.at(-1).now.clone().sub(actor.body.p.pelvis).setY(0).length());
    });
    expect(widest).toBeGreaterThan(0.5);
  });
});

it.each(ARMIES)('the robe of the %s bishop goes round both legs too', async (army) => {
  const actor = await load(army, 'bishop', true);
  for (const action of ['idle', 'walk', 'attack']) play(actor, action, ROSTER.bishop.motions[action].end ?? 3, (t) => expect(escaped(actor.body), `${action} ${t.toFixed(2)}`).toEqual([]));
});

it.each([['w', 'q', 'd1', 'd8'], ['b', 'q', 'a8', 'h1'], ['w', 'q', 'e4', 'e5'], ['b', 'q', 'h4', 'c4'], ['w', 'b', 'c1', 'h6'], ['b', 'b', 'd5', 'e4']])('it stays round %s%s in the whole fight from %s to %s, at 60 and at 25 pictures a second', async (color, type, from, to) => {
  const { store } = await board();
  const place = (square) => { const { x, z } = squareToWorld(square); return new Vector3(x, 0, z); };
  for (const step of [1 / 60, 1 / 25]) {
    const attacker = makeFighter(type, color, store.light.get(color + type));
    const other = color === 'w' ? 'b' : 'w';
    const victim = makeFighter('p', other, store.light.get(`${other}p`));
    const stage = sceneFor({ attacker, victim, from: place(from), at: place(to), to: place(to), clocks: { attacker: () => 0, victim: () => 0 }, fast: false });
    stage.show(0);
    attacker.settle(30);
    for (let t = 0; t <= stage.end; t += step) {
      stage.show(t);
      attacker.write(step);
      expect(escaped(attacker.body), t.toFixed(2)).toEqual([]);
    }
  }
});
