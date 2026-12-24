import { beforeAll, describe, expect, it } from 'vitest';
import { ACTS } from '../../src/beasts/acts.js';
import { CLEAR, DOOM, Flight, dying, resting } from '../../src/beasts/flight.js';
import { SQUARE } from '../../src/beasts/rig.js';
import { ARMIES, FOLDER, load, open, skin, spread, triangles } from './load.js';

const WAYS = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const steps = (from, to, count) => Array.from({ length: count + 1 }, (_, i) => from + (to - from) * i / count);

describe.each(ARMIES)('the %s rook', (army) => {
  let rook;
  beforeAll(async () => { rook = await load('rook', army); });

  it('keeps to its budgets', () => {
    const [full, light] = ['', '-light'].map((v) => open(`${FOLDER}/rook-${army}${v}.glb`));
    expect(triangles(full.json)).toBeLessThanOrEqual(55000);
    expect(full.bytes).toBeLessThanOrEqual(6e6);
    expect(triangles(light.json)).toBeLessThanOrEqual(6000);
    expect(light.bytes).toBeLessThanOrEqual(500e3);
  });

  it('stays inside its square and stands on it', () => {
    for (const t of steps(0, 24, 8)) {
      ACTS.rook.idle(rook, t);
      const points = skin(rook, 3);
      expect(spread(points)).toBeLessThan(SQUARE / 2);
      expect(Math.min(...points.map((p) => p.y))).toBeGreaterThan(-0.02);
    }
  });

  it('holds the wall with every claw and looks out over the battlements', () => {
    for (const t of steps(0, 20, 10)) {
      ACTS.rook.idle(rook, t);
      for (const claw of rook.claws()) expect(Math.abs(rook.offStone(claw))).toBeLessThan(0.03);
      expect(rook.p.head.y).toBeGreaterThan(rook.stone.perch[1]);
    }
  });

  it('keeps its spine out of the stone', () => {
    const plan = new Flight(rook, 0, 3);
    for (const t of steps(0, plan.at.end, 90)) {
      rook.pose(plan.state(t));
      for (const n of [...rook.trunk, ...rook.neck, ...rook.tails]) {
        const v = rook.end(n).sub(rook.p.tower).applyQuaternion(rook.q.tower.clone().invert());
        if (v.y > 0 && v.y < rook.stone.perch[1] - 0.1) expect(rook.offStone(rook.end(n)), `${n} at ${t}`).toBeGreaterThan(0);
      }
    }
  });

  it.each([false, true])('carries the tower in its claws and sets it down exactly, near and far (fast: %s)', (fast) => {
    for (const [x, z] of WAYS) {
      for (let far = 1; far <= 7; far++) {
        const plan = new Flight(rook, x * far, z * far, { fast });
        const { at } = plan;
        const [low, high] = fast ? [1.4, 2.6] : [5, 7];
        expect(plan.duration).toBeGreaterThan(low);
        expect(plan.duration).toBeLessThan(high);
        for (const t of steps(at.lift, at.drop - 0.001, 24)) {
          rook.pose(plan.state(t));
          expect(Math.max(rook.missed.l, rook.missed.r), `claws at ${t}`).toBeLessThan(0.03);
          expect(Math.max(rook.short.foot_l, rook.short.foot_r), `feet at ${t}`).toBeLessThan(0.03);
          // Over the pieces in between, with the whole foot of the tower.
          const { tower } = plan.state(t);
          const gone = Math.hypot(tower.at.x, tower.at.z);
          if (gone > SQUARE * 0.35) {
            const lean = Math.hypot(tower.turn.x, tower.turn.z) * 2;
            expect(tower.at.y - lean * rook.stone.foot).toBeGreaterThan(CLEAR - 0.35);
          }
        }
        for (const t of [at.hit, at.land, at.end]) {
          rook.pose(plan.state(t));
          expect(rook.p.tower.distanceTo(plan.goal)).toBeLessThan(1e-6);
          expect(rook.q.tower.w).toBeCloseTo(1, 6);
        }
        // It ends as it stands on any square.
        const now = Object.fromEntries(Object.entries(rook.p).map(([n, p]) => [n, p.clone().sub(plan.goal)]));
        rook.pose(resting(at.end));
        for (const n of [...rook.trunk, ...rook.tails, 'head']) expect(now[n].distanceTo(rook.p[n]), n).toBeLessThan(0.05);
      }
    }
  });

  it('never jumps from one moment to the next', () => {
    const plan = new Flight(rook, 0, 4);
    let last = null;
    for (const t of steps(0, plan.at.end, Math.round(plan.at.end * 120))) {
      rook.pose(plan.state(t));
      const now = ['pelvis', 'head', 'palm_l', 'foot_r', rook.tails.at(-1)].map((n) => rook.p[n].clone());
      if (last) now.forEach((p, i) => expect(p.distanceTo(last[i]), `${i} at ${t}`).toBeLessThan(0.40));
      last = now;
    }
  });

  it('falls to pieces on its own square', () => {
    dying(rook, DOOM.end);
    for (const n of rook.stones) {
      expect(Math.hypot(rook.p[n].x, rook.p[n].z)).toBeLessThan(SQUARE / 2);
      if (!rook.bones[n].userData.core) expect(rook.p[n].y).toBeLessThan(0.8);
    }
    expect(dying(rook, DOOM.end)).toEqual({ stiff: 1, gone: 1 });
  });
});

it('gives the two dragons different bodies', async () => {
  const [ice, volcano] = await Promise.all(ARMIES.map((a) => load('rook', a)));
  expect(ice.legs.length).toBe(2);
  expect(volcano.legs.length).toBe(1);
  expect(ice.fingers.l.length).not.toBe(volcano.fingers.l.length);
  expect(ice.tails.length).not.toBe(volcano.tails.length);
});
