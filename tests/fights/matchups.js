// Every attacker of one army against every victim of the other, with the real light models.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { squareToWorld } from '../../src/core/coords.js';
import { OTHER, board } from './load.js';

const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];
// A way for each piece: towards every edge, near and far.
const WAYS = {
  p: { w: ['d4', 'e5'], b: ['h2', 'g1'] },
  n: { w: ['b8', 'a6'], b: ['g1', 'h3'] },
  b: { w: ['h1', 'a8'], b: ['c1', 'b2'] },
  r: { w: ['a1', 'a8'], b: ['h4', 'g4'] },
  q: { w: ['d1', 'h5'], b: ['e8', 'e1'] },
  k: { w: ['a1', 'b2'], b: ['h8', 'h7'] },
};
// Seconds for one capture.
const LENGTH = { p: [2.6, 4.2], n: [3, 5], b: [3, 6], r: [4, 6], q: [3, 6], k: [3, 6] };

export function matchups(color) {
  let world;
  beforeAll(async () => { world = await board(); });
  afterEach(() => vi.restoreAllMocks());

  describe.each(TYPES)(`${color}%s takes`, (type) => {
    it.each(TYPES)('%s', async (other) => {
      const { scene, director, put, run, take, view, calm } = world;
      const errors = vi.spyOn(console, 'error');
      const [from, to] = WAYS[type][color];
      for (const fast of [false, true]) {
        await calm();
        const before = view();
        const attacker = put(type, color, from);
        const victim = put(other, OTHER[color], to);
        const near = put('p', OTHER[color], 'c6');
        const things = scene.children.length;
        director.setFastMode(fast);
        let low = 0;
        const { t, done } = await run(take(attacker, victim), { step: 1 / 30, each: () => { low = Math.min(low, attacker.object.position.y); } });
        expect(done).toBe(true);
        const [least, most] = fast ? [1.4, 2.1] : type === 'p' && other === 'p' ? [4.8, 6] : LENGTH[type];
        expect(t).toBeGreaterThan(least);
        expect(t).toBeLessThan(most);
        expect(view()).toEqual(before);
        expect(near.object.position.y).toBe(0);
        expect(victim.object.visible).toBe(false);
        // Whoever stands in for the attacker stands on the square where core will put it.
        const at = squareToWorld(to);
        const stand = scene.children.find((c) => c.visible && c !== near.object && c !== attacker.object && Math.hypot(c.position.x - at.x, c.position.z - at.z) < 0.02 && c.isGroup);
        expect(stand, 'the attacker on its new square').toBeTruthy();
        attacker.object.position.set(at.x, 0, at.z);
        await calm();
        expect(attacker.object.children[0].visible).toBe(true);
        scene.remove(victim.object);
        expect(scene.children.length).toBe(things - 1);
        scene.remove(attacker.object, near.object);
      }
      expect(errors).not.toHaveBeenCalled();
    });
  });
}
