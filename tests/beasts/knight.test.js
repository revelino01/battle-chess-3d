import { beforeAll, describe, expect, it } from 'vitest';
import { ACTS } from '../../src/beasts/acts.js';
import { Charge, FALL, Round, falling, show } from '../../src/beasts/charge.js';
import { LEGS } from '../../src/beasts/gait.js';
import { thrown } from '../../src/beasts/joust.js';
import { SQUARE, V } from '../../src/beasts/rig.js';
import { ARMIES, FOLDER, load, open, skin, spread, triangles } from './load.js';

const steps = (from, to, count) => Array.from({ length: count + 1 }, (_, i) => from + (to - from) * i / count);
const WAYS = [[0, 1], [0, -1], [1, 0], [-1, 0]];

/** Hooves that should stand do stand: on the stone and without sliding. */
function checkHooves(rig, ride, t, shift = V()) {
  for (const leg of LEGS) {
    const foot = ride.hoof(leg, t);
    const sole = rig.sole(leg);
    expect(sole.y, `${leg} at ${t}`).toBeGreaterThan(-0.015);
    if (!foot.down || foot.tuck) continue;
    const edge = rig.edge(leg).add(shift);
    const at = V(0, 0, 0.05).applyAxisAngle(V(0, 1, 0), foot.yaw).add(V(foot.x, 0, foot.z));
    expect(edge.distanceTo(at), `${leg} at ${t}`).toBeLessThan(0.04);
  }
}

describe.each(ARMIES)('the %s knight', (army) => {
  let knight;
  beforeAll(async () => { knight = await load('knight', army); });

  it('keeps to its budgets', () => {
    const [full, light] = ['', '-light'].map((v) => open(`${FOLDER}/knight-${army}${v}.glb`));
    expect(triangles(full.json)).toBeLessThanOrEqual(50000);
    expect(full.bytes).toBeLessThanOrEqual(6e6);
    expect(triangles(light.json)).toBeLessThanOrEqual(6000);
    expect(light.bytes).toBeLessThanOrEqual(500e3);
  });

  it('stays inside its square with the lance upright, all hooves on the ground', () => {
    for (const t of steps(0, 24, 8)) {
      ACTS.knight.idle(knight, t);
      const points = skin(knight, 3);
      expect(spread(points)).toBeLessThan(SQUARE / 2);
      expect(Math.min(...points.map((p) => p.y))).toBeGreaterThan(-0.02);
      for (const leg of LEGS) expect(Math.abs(knight.sole(leg).y)).toBeLessThan(0.01);
      expect(knight.tip().y).toBeGreaterThan(3);
    }
  });

  it.each([false, true])('charges, strikes and stops exactly on its target, near and far (fast: %s)', (fast) => {
    for (const [x, z] of WAYS) {
      for (let far = 1; far <= 7; far++) {
        const plan = new Charge(knight, x * far, z * far, { fast, room: (7.4 - far) * SQUARE });
        const { at } = plan;
        const [low, high] = fast ? [1.4, 2.6] : [4.5, 7.5];
        expect(plan.duration).toBeGreaterThan(low);
        expect(plan.duration).toBeLessThan(high);
        for (const t of steps(0, at.end, 60)) {
          show(knight, plan, t, t);
          expect(knight.off.seat, `saddle at ${t}`).toBeLessThan(0.05);
          expect(knight.off.boots, `stirrups at ${t}`).toBeLessThan(0.07);
          expect(Math.max(...Object.values(knight.missed)), `limbs at ${t}`).toBeLessThan(0.04);
          expect(knight.hold, `lance at ${t}`).toBeLessThan(0.04);
        }
        // The point of the lance meets the pawn at the moment of the blow.
        show(knight, plan, at.hit, at.hit);
        const mark = plan.mark.clone().applyQuaternion(plan.turn);
        expect(knight.tip().distanceTo(mark)).toBeLessThan(0.03);
        // At the end he stands as on any square.
        show(knight, plan, at.end, 0);
        const now = Object.fromEntries(Object.entries(knight.p).map(([n, p]) => [n, p.clone().sub(plan.goal).applyQuaternion(plan.turn.clone().invert())]));
        ACTS.knight.idle(knight, 0);
        for (const n of ['trunk', 'rump', 'skull', 'pelvis', 'head', 'lance', 'hoof_l', 'hoof_r', 'hoofh_l', 'hoofh_r']) expect(now[n].distanceTo(knight.p[n]), n).toBeLessThan(0.02);
      }
    }
  });

  it('plants every hoof and never slides in the charge', () => {
    for (const far of [1, 3, 7]) {
      const plan = new Charge(knight, 0, far);
      for (const t of steps(1.2, plan.at.end, 200)) {
        knight.pose(plan.state(t));
        checkHooves(knight, plan.ride, t);
      }
    }
  });

  it('plants every hoof at a walk and at a gallop', () => {
    const round = new Round(knight);
    const speeds = [];
    for (const t of steps(0.1, Math.min(round.length, 14), 300)) {
      round.show(t);
      speeds.push(round.ride.at(t).v);
      checkHooves(knight, round.ride, t, round.middle);
    }
    expect(Math.max(...speeds)).toBeGreaterThan(4);
    expect(Math.min(...speeds.slice(30))).toBeLessThan(2);
  });

  it('never jumps from one moment to the next', () => {
    for (const plan of [new Charge(knight, 0, 1), new Charge(knight, 0, 4)]) {
      let last = null;
      for (const t of steps(0, plan.at.end, Math.round(plan.at.end * 120))) {
        show(knight, plan, t, t);
        const now = ['trunk', 'skull', 'head', 'hand_r', 'lance', 'cannon_l', 'cannon_r', 'metat_l', 'metat_r', 'hoof_l', 'hoofh_r', 'dock_5'].map((n) => knight.p[n].clone());
        if (last) now.forEach((p, i) => expect(p.distanceTo(last[i]), `${i} at ${t}`).toBeLessThan(0.30));
        last = now;
      }
    }
  });

  it('goes down inside its own square', () => {
    for (const t of steps(0, FALL.end, 6)) {
      falling(knight, t);
      const points = skin(knight, 5);
      expect(Math.min(...points.map((p) => p.y))).toBeGreaterThan(-0.06);
      expect(Math.max(...points.map((p) => Math.max(Math.abs(p.x), Math.abs(p.z))))).toBeLessThan(SQUARE * 0.75);
    }
    expect(falling(knight, FALL.end)).toEqual({ stiff: 1, gone: 1 });
  });
});

it('throws the pawn out of the way before the horse gets there', () => {
  expect(thrown(0)).toMatchObject({ ahead: 0, up: 0, gone: 0 });
  expect(thrown(0.8).gone).toBe(1);
  for (const t of steps(0.05, 0.6, 8)) expect(thrown(t).ahead).toBeGreaterThan(8.6 * t);
});
