// The bishop's capture: a circle in the sky and a meteor that falls through it.
import { Quaternion, Vector3 } from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { squareToWorld } from '../../src/core/coords.js';
import { LEVELS } from '../../src/duel/quality.js';
import { makeFighter } from '../../src/fights/fighters.js';
import { sceneFor } from '../../src/fights/scenes.js';
import { HIGH, THICK, TIMES, WIDE } from '../../src/pieces/meteor.js';
import { OTHER, board } from './load.js';

const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];
const COLORS = ['w', 'b'];
const place = (square) => { const { x, z } = squareToWorld(square); return new Vector3(x, 0, z); };
const clocks = { attacker: () => 0, victim: () => 0 };
const FILES = 'abcdefgh';

/** Every way a bishop can go from the squares of one quarter, to the edge: 1 to 7 squares, all four directions. */
const ways = [];
for (const from of ['a1', 'h1', 'a8', 'h8', 'd4', 'e5', 'b3', 'g6']) {
  for (const [f, r] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    for (let n = 1; n < 8; n++) {
      const [file, rank] = [FILES.indexOf(from[0]) + f * n, Number(from[1]) + r * n];
      if (file >= 0 && file < 8 && rank > 0 && rank < 9) ways.push([from, FILES[file] + rank]);
    }
  }
}

let world;
beforeAll(async () => { world = await board(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); world.director.setFastMode(false); });

const meteors = (scene) => scene.children.filter((c) => c.name === 'meteor');
/** Nothing of a spell may be left. */
const clean = ({ scene }, attacker) => {
  for (const group of meteors(scene)) expect(group.visible).toBe(false);
  if (attacker) expect(attacker.object.children[0].visible).toBe(true);
};
const fightersOf = (color, other) => {
  const { store } = world;
  return { attacker: makeFighter('b', color, store.light.get(`${color}b`)), victim: makeFighter(other, OTHER[color], store.light.get(OTHER[color] + other)) };
};

describe('the way of the meteor', () => {
  it.each(COLORS.flatMap((c) => [false, true].map((fast) => [c, fast])))('%s (fast %s) strikes the middle of the square from every side, clear of the bishop, in time', (color, fast) => {
    const { attacker, victim } = fightersOf(color, 'p');
    for (const [from, to] of ways) {
      const stage = sceneFor({ attacker, victim, from: place(from), at: place(to), to: place(to), clocks, fast });
      const name = `${from}-${to}`;
      expect(stage.end, name).toBeLessThan(fast ? 2.7 : 5.75); // the slow moment adds a third of a second
      expect(stage.events.filter((e) => e.kind === 'meteor').map((e) => e.t)).toEqual([stage.hit]);
      for (const angle of [0.4, 2.1, 3.9, 5.5]) {
        for (const narrow of [false, true]) {
          stage.aim(stage.yaw + angle, narrow);
          stage.running = false;
          stage.show(stage.cast + stage.times.breach);
          const { meteor } = stage;
          const goal = place(to);
          expect(meteor.point(stage.times.hit).distanceTo(goal), name).toBeLessThan(1e-6);
          // At an angle, and fast.
          const start = meteor.point(stage.times.breach + 1e-3).sub(goal);
          const steep = Math.atan2(start.y, Math.hypot(start.x, start.z)) * 180 / Math.PI;
          expect(steep).toBeGreaterThan(45);
          expect(steep).toBeLessThan(65);
          expect(start.length() / (stage.times.hit - stage.times.breach)).toBeGreaterThan(6);
          // He stands beside it, however he holds his staff.
          for (let t = stage.times.breach; t <= stage.times.hit; t += 0.02) {
            const p = meteor.point(t);
            const beside = Math.hypot(p.x - stage.stand.x, p.z - stage.stand.z);
            if (p.y < attacker.height + THICK[attacker.army]) expect(beside, `${name} ${t.toFixed(2)}`).toBeGreaterThan(THICK[attacker.army] + 0.40);
          }
        }
      }
    }
  });

  it('hangs its circle high over the target, square to the path', () => {
    for (const color of COLORS) {
      const { attacker, victim } = fightersOf(color, 'q');
      const stage = sceneFor({ attacker, victim, from: place('b2'), at: place('e5'), to: place('e5'), clocks, fast: false });
      stage.show(stage.cast + 1.1);
      const { meteor } = stage;
      const way = meteor.gate.clone().sub(place('e5'));
      expect(way.length()).toBeCloseTo(HIGH);
      expect(meteor.gate.y - WIDE).toBeGreaterThan(victim.height);
      const face = new Vector3(0, 0, 1).applyQuaternion(meteor.facing);
      expect(Math.abs(face.dot(way.normalize()))).toBeCloseTo(1);
    }
  });

  it('goes through the steps in order, in both speeds', () => {
    for (const { rise, draw, breach, hit, burst, home, gone } of Object.values(TIMES)) {
      const steps = [rise[0], draw[0], draw[1], breach, hit, burst, home[1], gone];
      expect([...steps].sort((a, b) => a - b)).toEqual(steps);
      expect(rise[1]).toBeLessThanOrEqual(draw[1]);
      expect(home[0]).toBeGreaterThanOrEqual(burst);
    }
  });
});

describe('the ring of the staff', () => {
  it.each(COLORS)('of %s leaves it, waits in the sky and comes back without a jump', (color) => {
    const { attacker, victim } = fightersOf(color, 'p');
    const stage = sceneFor({ attacker, victim, from: place('c1'), at: place('f4'), to: place('f4'), clocks, fast: false });
    let last = null;
    let high = 0;
    for (let t = 0; t <= stage.end; t += 1 / 240) {
      stage.show(t);
      attacker.write(1 / 240);
      const ring = attacker.body.loose?.at ?? attacker.body.ring.at;
      if (last) expect(ring.distanceTo(last), t.toFixed(2)).toBeLessThan(0.16);
      last = ring.clone();
      high = Math.max(high, ring.y);
    }
    expect(high).toBeGreaterThan(3);
    expect(attacker.body.loose).toBeNull();
  });
});

describe('every victim', () => {
  it.each(COLORS.flatMap((c) => TYPES.map((t) => [c, t])))('of the %s bishop stays on its square, sees it coming and is gone: %s', (color, type) => {
    const { attacker, victim } = fightersOf(color, type);
    const stage = sceneFor({ attacker, victim, from: place('a8'), at: place('h1'), to: place('h1'), clocks, fast: false });
    const goal = place('h1');
    let turned = 0;
    for (let t = 0; t <= stage.end; t += 1 / 60) {
      stage.show(t);
      victim.write(1 / 60);
      if (victim.group.visible) expect(Math.hypot(victim.group.position.x - goal.x, victim.group.position.z - goal.z), t.toFixed(2)).toBeLessThan(0.16);
      if (t > stage.hit && t < stage.hit + stage.breaks) turned++;
    }
    expect(turned).toBeGreaterThan(20); // it stands frozen or charred for a moment
    expect(victim.group.visible).toBe(false);
    victim.restore();
    attacker.restore();
  });
});

describe('a whole capture', () => {
  const cases = [['w', 'p', 'e2', 'd3'], ['w', 'n', 'a1', 'h8'], ['w', 'r', 'h1', 'a8'], ['b', 'q', 'c8', 'h3'], ['b', 'r', 'a8', 'h1'], ['b', 'n', 'd4', 'c3']];

  it.each(cases)('%s takes %s from %s on %s: length, neighbours, and nothing is left', async (color, type, from, to) => {
    const { scene, director, put, run, take, calm, view } = world;
    const errors = vi.spyOn(console, 'error');
    for (const fast of [false, true]) {
      director.setFastMode(fast);
      await calm();
      const before = view();
      const [attacker, victim] = [put('b', color, from), put(type, OTHER[color], to)];
      const near = [];
      const { x, z } = squareToWorld(to);
      for (const f of FILES) for (const r of '12345678') {
        const at = squareToWorld(f + r);
        const far = Math.hypot(at.x - x, at.z - z);
        if (f + r !== from && far > 0 && far < 2.1) near.push(put('p', near.length % 2 ? 'w' : 'b', f + r));
      }
      const was = near.map(({ object }) => [object.position.toArray(), object.quaternion.toArray()]);
      let moved = 0;
      const { t } = await run(take(attacker, victim), { each: () => {
        near.forEach(({ object }, i) => {
          expect([object.position.x, object.position.z]).toEqual([was[i][0][0], was[i][0][2]]);
          moved = Math.max(moved, object.quaternion.angleTo(new Quaternion().fromArray(was[i][1])));
        });
      } });
      expect(t).toBeGreaterThan(fast ? 1.6 : 4.4);
      expect(t).toBeLessThan(fast ? 2.12 : 6);
      expect(moved).toBeGreaterThan(0.01);
      expect(moved).toBeLessThan(0.12); // less than 7 degrees
      expect(near.map(({ object }) => [object.position.toArray(), object.quaternion.toArray()])).toEqual(was);
      expect(view()).toEqual(before);
      attacker.object.position.copy(place(to));
      await calm();
      clean(world, attacker);
      scene.remove(attacker.object, victim.object, ...near.map((p) => p.object));
    }
    expect(errors).not.toHaveBeenCalled();
  });

  it.each([['w', false], ['b', false], ['w', true], ['b', true]])('of %s (fast %s) can be skipped at any moment', async (color, fast) => {
    const stopped = [];
    const { scene, director, put, run, take, calm, view } = await board({ sound: { play() {}, stop: (name) => stopped.push(name) } });
    const errors = vi.spyOn(console, 'error');
    director.setFastMode(fast);
    for (const moment of fast ? [0, 0.2, 0.4, 0.7, 0.9, 1.1, 1.4, 1.8] : [0, 0.5, 1.0, 1.6, 2.1, 2.6, 2.9, 3.1, 3.5, 4.2, 4.7]) {
      await calm();
      const before = view();
      const [attacker, victim, near] = [put('b', color, 'c1'), put('r', OTHER[color], 'e3'), put('p', 'w', 'e4')];
      const things = scene.children.length;
      const turn = near.object.quaternion.toArray();
      stopped.length = 0;
      const fight = take(attacker, victim);
      if (moment) await run(fight, { until: moment });
      director.skip();
      await fight;
      // At once, not after the next picture.
      expect(director.busy).toBe(false);
      expect(director.moment).toBeNull();
      expect(view()).toEqual(before);
      expect(near.object.quaternion.toArray()).toEqual(turn);
      expect(near.object.position.y).toBe(0);
      for (const group of meteors(scene)) expect(group.visible).toBe(false);
      expect(stopped).toEqual(expect.arrayContaining(['rumble', 'impact']));
      attacker.object.position.copy(place('e3'));
      await calm();
      clean({ scene }, attacker);
      scene.remove(victim.object);
      expect(scene.children.length).toBe(things - 1);
      scene.remove(attacker.object, near.object);
    }
    expect(errors).not.toHaveBeenCalled();
    director.dispose();
  });

  it('the ring is on the staff again after a skip', async () => {
    const { scene, director, put, run, take, store } = world;
    const [attacker, victim] = [put('b', 'w', 'c1'), put('p', 'b', 'e3')];
    const fight = take(attacker, victim);
    await run(fight, { until: 1.9 });
    const stand = scene.children.find((c) => c.isGroup && c.visible && c !== attacker.object && c !== victim.object && c.getObjectByName('ring'));
    const ring = () => { stand.updateMatrixWorld(true); return stand.getObjectByName('ring').getWorldPosition(new Vector3()); };
    expect(ring().y).toBeGreaterThan(2.2);
    director.skip();
    await fight;
    attacker.object.position.copy(place('e3'));
    director.update(1 / 60);
    expect(ring().y).toBeLessThan(2.2);
    expect(store.busy).toBe(false);
    for (let i = 0; i < 40; i++) director.update(1 / 30);
    scene.remove(attacker.object, victim.object);
  });

  it.each([['phone', 390 / 844], ['phone on its side', 915 / 412], ['desktop', 1280 / 800]])('keeps circle, ring, meteor and both fighters in the picture (%s)', async (_, aspect) => {
    const { scene, camera, director, put, run, take, calm } = world;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const seen = (v, room, what) => {
      const p = v.clone().project(camera);
      expect(Math.max(Math.abs(p.x), Math.abs(p.y)), `${what} at ${director.moment.t.toFixed(2)}`).toBeLessThan(room);
    };
    for (const [color, from, type, to] of [['w', 'c1', 'p', 'd2'], ['w', 'a1', 'b', 'h8'], ['b', 'c8', 'r', 'h3'], ['b', 'f8', 'n', 'a3'], ['w', 'h1', 'q', 'a8'], ['b', 'd4', 'b', 'c3']]) {
      const [attacker, victim] = [put('b', color, from), put(type, OTHER[color], to)];
      const goal = place(to);
      let [circles, rings] = [0, 0];
      await run(take(attacker, victim), { step: 1 / 30, each: (time) => {
        if (time < 0.75) return; // the camera is still on its way
        const { t, cast, end } = director.moment;
        const s = t - cast;
        const times = TIMES.full;
        camera.updateMatrixWorld(true);
        const group = meteors(scene).find((g) => g.visible);
        const stand = scene.children.find((c) => c.isGroup && c.visible && c !== attacker.object && c !== victim.object && c.position.y > -0.01 && c.getObjectByName('ring') && (type !== 'b' || c.position.distanceTo(goal) > 0.4));
        if (s < times.hit) seen(goal, 0.98, 'the target');
        if (s > times.draw[1] && s < times.breach + 0.1) {
          group.updateMatrixWorld(true);
          const circle = group.getObjectByName('circle');
          for (let i = 0; i < 8; i++) seen(new Vector3(Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4), 0).multiplyScalar(0.95).applyMatrix4(circle.matrixWorld), 1.02, 'the circle');
          circles++;
        }
        if (s > times.breach + 0.2 && s < times.hit) seen(group.getObjectByName('rock').getWorldPosition(new Vector3()), 1, 'the meteor');
        if (stand && (s < 0.1 || s > times.home[1]) && t < end - 0.75) {
          stand.updateMatrixWorld(true);
          seen(stand.getObjectByName('ring').getWorldPosition(new Vector3()), 1, 'the ring');
          rings++;
        }
      } });
      expect(circles).toBeGreaterThan(2);
      expect(rings).toBeGreaterThan(2);
      scene.remove(attacker.object, victim.object);
      await calm();
    }
    camera.aspect = 1.4;
    camera.updateProjectionMatrix();
  });
});

describe('cost and comfort', () => {
  const low = LEVELS.find((level) => !level.light);

  it('Low has fewer particles and no extra light', async () => {
    const { scene, director, put, run, take, calm } = world;
    expect(low.particles).toBeLessThan(LEVELS[2].particles);
    const lights = [];
    scene.traverse((o) => { if (o.isPointLight) lights.push(o); });
    const counts = {};
    for (const level of [LEVELS[2], low]) {
      director.setQuality(level);
      let [bright, drawn] = [0, 0];
      const [attacker, victim] = [put('b', 'b', 'c8'), put('q', 'w', 'e6')];
      expect((await run(take(attacker, victim), { step: 1 / 30, each: () => {
        bright = Math.max(bright, ...lights.map((l) => l.intensity));
        for (const g of meteors(scene).filter((m) => m.position.y > -1)) g.traverseVisible((o) => { if (o.isPoints) drawn = Math.max(drawn, o.geometry.drawRange.count); });
      } })).done).toBe(true);
      counts[level.name] = [bright, drawn];
      scene.remove(attacker.object, victim.object);
      await calm();
    }
    director.setQuality(LEVELS[2]);
    const [rich, poor] = [counts[LEVELS[2].name], counts[low.name]];
    expect(poor[1]).toBeLessThan(rich[1] * 0.7);
    expect(poor[0]).toBe(0);
    expect(rich[0]).toBeGreaterThan(0);
  });

  it('shakes and lights less when the system asks for calm', async () => {
    const seen = {};
    for (const calmly of [false, true]) {
      const { scene, camera, director, put, run, take } = await board();
      vi.stubGlobal('matchMedia', (query) => ({ matches: calmly && query.includes('reduced-motion') }));
      const lights = [];
      scene.traverse((o) => { if (o.isPointLight) lights.push(o); });
      const [attacker, victim] = [put('b', 'b', 'c8'), put('p', 'w', 'e6')];
      let [bright, jump, last] = [0, 0, null];
      await run(take(attacker, victim), { each: () => {
        bright = Math.max(bright, ...lights.map((l) => l.intensity));
        const { t, hit } = director.moment;
        const y = camera.position.y;
        if (last !== null && t > hit && t < hit + 0.15) jump = Math.max(jump, Math.abs(y - last));
        last = y;
      } });
      seen[calmly] = { bright, jump };
      director.dispose();
    }
    expect(seen.true.bright).toBeLessThan(seen.false.bright * 0.5);
    expect(seen.true.jump).toBeLessThan(seen.false.jump * 0.6);
  });

  it('is built once, shown to the graphics card before the first capture, and used again', async () => {
    const { scene, director, put, run, take, calm } = await board();
    const groups = meteors(scene);
    expect(groups).toHaveLength(2);
    // Far below the board, for a few pictures.
    for (const g of groups) { expect(g.visible).toBe(true); expect(g.position.y).toBeLessThan(-20); }
    for (let i = 0; i < 4; i++) director.update(1 / 60);
    for (const g of groups) expect(g.visible).toBe(false);
    const parts = () => { const found = new Set(); for (const g of groups) g.traverse((o) => { if (o.geometry) { found.add(o.geometry); found.add(o.material); } }); return found; };
    const before = parts();
    for (let i = 0; i < 2; i++) {
      const [attacker, victim] = [put('b', 'w', 'c1'), put('p', 'b', 'd2')];
      await run(take(attacker, victim), { step: 1 / 30 });
      scene.remove(attacker.object, victim.object);
      await calm();
    }
    expect([...parts()]).toEqual([...before]);
    const freed = new Set();
    for (const part of before) part.addEventListener('dispose', () => freed.add(part));
    director.dispose();
    expect(freed.size).toBe(before.size);
    expect(meteors(scene)).toHaveLength(0);
  });
});
