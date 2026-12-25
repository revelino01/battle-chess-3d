// The queens' captures: one perfect arrow, or six burning bolts, from the square where she stands.
import { Vector3 } from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { squareToWorld } from '../../src/core/coords.js';
import { LEVELS } from '../../src/duel/quality.js';
import { makeFighter } from '../../src/fights/fighters.js';
import { sceneFor } from '../../src/fights/scenes.js';
import { OTHER, board } from './load.js';

const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];
const COLORS = ['w', 'b'];
const FILES = 'abcdefgh';
const place = (square) => { const { x, z } = squareToWorld(square); return new Vector3(x, 0, z); };
const clocks = { attacker: () => 0, victim: () => 0 };

/** Every line of a queen from these squares to the edge: 1 to 7 squares, all eight directions. */
const ways = [];
for (const from of ['a1', 'h1', 'a8', 'h8', 'd4']) {
  for (const f of [-1, 0, 1]) for (const r of [-1, 0, 1]) for (let n = 1; n < 8 && (f || r); n++) {
    const [file, rank] = [FILES.indexOf(from[0]) + f * n, Number(from[1]) + r * n];
    if (file >= 0 && file < 8 && rank > 0 && rank < 9) ways.push([from, FILES[file] + rank]);
  }
}

let world;
beforeAll(async () => { world = await board(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); world.director.setFastMode(false); });

const shotsIn = (scene) => scene.children.filter((c) => c.name === 'shots');
const fighters = (color, other) => {
  const { store } = world;
  return { attacker: makeFighter('q', color, store.light.get(`${color}q`)), victim: makeFighter(other, OTHER[color], store.light.get(OTHER[color] + other)) };
};
const staged = (color, other, from, to, fast = false) => {
  const pair = fighters(color, other);
  return { ...pair, stage: sceneFor({ ...pair, from: place(from), at: place(to), to: place(to), clocks, fast }) };
};

describe('the shots', () => {
  it.each(COLORS.flatMap((c) => [false, true].map((fast) => [c, fast])))('of %s (fast %s) hit the breast from every direction and distance', (color, fast) => {
    const { attacker, victim } = fighters(color, 'p');
    const seen = new Set();
    for (const [from, to] of ways) {
      const name = `${from}-${to}`;
      const stage = sceneFor({ attacker, victim, from: place(from), at: place(to), to: place(to), clocks, fast });
      seen.add(`${Math.round(stage.far * 10)}`);
      expect(stage.end, name).toBeLessThan(6);
      if (!fast) expect(stage.end, name).toBeGreaterThan(4);
      const { quiver, shots } = stage;
      expect(shots).toHaveLength(color === 'w' ? 1 : 6);
      stage.show(0);
      for (let i = 0; i < shots.length; i++) {
        stage.show(shots[i].land);
        const breast = victim.target(place(from));
        const point = quiver.point(i, shots[i].land);
        // Round the breast, never over the head or into the floor.
        expect(point.distanceTo(breast), `${name} ${i}`).toBeLessThan(0.24);
        expect(point.y, name).toBeLessThan(victim.tall * 0.95);
        expect(point.y, name).toBeGreaterThan(victim.tall * 0.35);
        // It leaves the weapon in the direction that the weapon has, and never turns sharply.
        const start = shots[i].from;
        const straight = point.clone().sub(start).normalize();
        expect(shots[i].way.angleTo(straight) * 180 / Math.PI, `${name} ${i}`).toBeLessThan(stage.far < 1.6 ? 16 : 13);
        expect(Math.hypot(start.x - place(from).x, start.z - place(from).z), name).toBeLessThan(0.75);
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(14);
  });

  it('begin where the arrow was: nothing jumps at the release', () => {
    for (const to of ['d5', 'g7', 'd8']) {
      const { attacker, stage } = staged('w', 'k', 'd4', to);
      const [shot] = stage.shots;
      stage.show(0);
      stage.show(shot.t - 0.012);
      const point = attacker.body.bow.point.applyMatrix4(attacker.group.matrixWorld);
      expect(point.distanceTo(stage.quiver.point(0, shot.t))).toBeLessThan(0.03);
      expect(stage.quiver.bodies.visible).toBe(false);
      stage.show(shot.t + 0.02);
      expect(stage.quiver.bodies.visible).toBe(true);
    }
  });

  it.each(COLORS)('of %s keep clear of the neighbours of the line', (color) => {
    for (const [from, to] of [['d1', 'd8'], ['a1', 'h8'], ['h4', 'a4']]) {
      const { stage } = staged(color, 'r', from, to);
      stage.show(0);
      const others = [];
      for (const f of FILES) for (const r of '12345678') {
        const at = place(f + r);
        const flat = at.clone().sub(stage.from);
        if (flat.addScaledVector(stage.way, -flat.dot(stage.way)).length() > 0.5) others.push(at);
      }
      stage.shots.forEach((shot, i) => {
        for (let k = 0; k <= 1; k += 0.05) {
          const p = stage.quiver.point(i, shot.t + (shot.land - shot.t) * k);
          for (const o of others) expect(Math.hypot(p.x - o.x, p.z - o.z)).toBeGreaterThan(0.45);
        }
      });
    }
  });

  it('she steps back when the enemy stands next to her, and her weapon stays out of it', () => {
    for (const color of COLORS) for (const type of TYPES) for (const [from, to] of [['d4', 'd5'], ['d4', 'e5'], ['h1', 'g1']]) {
      const { attacker, stage } = staged(color, type, from, to);
      const goal = place(to);
      const room = type === 'n' ? 0.30 : type === 'r' ? 0.34 : 0.20;
      for (let t = 0; t < stage.hit; t += 0.04) {
        stage.show(t);
        const at = attacker.group.position;
        expect(Math.hypot(at.x - place(from).x, at.z - place(from).z)).toBeLessThan(0.02);
        const { body } = attacker;
        const front = color === 'w' ? body.p.shield.clone() : body.p.weapon.clone().addScaledVector(new Vector3().copy(body.limbs.r.ahead).applyQuaternion(body.q.weapon), 0.40);
        front.applyMatrix4(attacker.group.matrixWorld);
        expect(Math.hypot(front.x - goal.x, front.z - goal.z), `${color}${type} ${from}-${to} ${t.toFixed(2)}`).toBeGreaterThan(room);
      }
    }
  });
});

describe('every victim', () => {
  it.each(COLORS.flatMap((c) => TYPES.map((t) => [c, t])))('of the %s queen stays on its square, is changed from the hit outward, and is gone: %s', (color, type) => {
    const { attacker, victim, stage } = staged(color, type, 'a8', 'h1');
    const goal = place('h1');
    let changed = 0;
    for (let t = 0; t <= stage.end; t += 1 / 60) {
      stage.show(t);
      victim.write(1 / 60);
      if (victim.group.visible && t < stage.gone) expect(Math.hypot(victim.group.position.x - goal.x, victim.group.position.z - goal.z), t.toFixed(2)).toBeLessThan(0.20);
      if (t > stage.hit && t < stage.breaks) changed++;
    }
    expect(changed).toBeGreaterThan(20);
    expect(victim.group.visible).toBe(false);
    victim.restore();
    attacker.restore();
  });
});

describe('a whole capture', () => {
  const cases = [['w', 'p', 'e2', 'd3'], ['w', 'n', 'a1', 'h8'], ['w', 'r', 'h1', 'a1'], ['b', 'q', 'c8', 'c1'], ['b', 'r', 'a8', 'h1'], ['b', 'n', 'd4', 'd3']];
  it.each(cases)('%s takes %s from %s on %s: length, neighbours, and nothing is left', async (color, type, from, to) => {
    const { scene, director, put, run, take, calm, view } = world;
    const errors = vi.spyOn(console, 'error');
    for (const fast of [false, true]) {
      director.setFastMode(fast);
      await calm();
      const before = view();
      const [attacker, victim] = [put('q', color, from), put(type, OTHER[color], to)];
      const goal = place(to);
      const near = [];
      for (const f of FILES) for (const r of '12345678') {
        const far = place(f + r).distanceTo(goal);
        if (f + r !== from && far > 0 && far < 1.6) near.push(put('p', near.length % 2 ? 'w' : 'b', f + r));
      }
      const was = near.map(({ object }) => [object.position.toArray(), object.quaternion.toArray()]);
      const { t } = await run(take(attacker, victim), { each: () => near.forEach(({ object }, i) => expect([object.position.x, object.position.z]).toEqual([was[i][0][0], was[i][0][2]])) });
      expect(t).toBeGreaterThan(fast ? 1.5 : 4);
      expect(t).toBeLessThan(fast ? 2.12 : 6.05);
      expect(near.map(({ object }) => [object.position.toArray(), object.quaternion.toArray()])).toEqual(was);
      expect(view()).toEqual(before);
      for (const g of shotsIn(scene)) expect(g.visible).toBe(false);
      attacker.object.position.copy(goal);
      await calm();
      expect(attacker.object.children[0].visible).toBe(true);
      scene.remove(attacker.object, victim.object, ...near.map((p) => p.object));
    }
    expect(errors).not.toHaveBeenCalled();
  });

  it.each([['w', false], ['b', false], ['w', true], ['b', true]])('of %s (fast %s) can be skipped at any moment', async (color, fast) => {
    const stopped = [];
    const { scene, director, put, run, take, calm, view } = await board({ sound: { play() {}, stop: (name) => stopped.push(name) } });
    const errors = vi.spyOn(console, 'error');
    director.setFastMode(fast);
    for (const moment of fast ? [0, 0.3, 0.6, 0.8, 1.1, 1.6] : [0, 0.6, 0.9, 1.3, 1.8, 2.4, 2.7, 3.2, 3.8, 4.2]) {
      await calm();
      const before = view();
      const [attacker, victim, near] = [put('q', color, 'c1'), put('r', OTHER[color], 'f4'), put('p', 'w', 'f5')];
      const things = scene.children.length;
      const turn = near.object.quaternion.toArray();
      stopped.length = 0;
      const fight = take(attacker, victim);
      if (moment) await run(fight, { until: moment });
      director.skip();
      await fight;
      expect(director.busy).toBe(false);
      expect(director.moment).toBeNull();
      expect(view()).toEqual(before);
      expect(near.object.quaternion.toArray()).toEqual(turn);
      for (const g of shotsIn(scene)) expect(g.visible).toBe(false);
      expect(stopped).toEqual(expect.arrayContaining(['draw', 'freeze']));
      attacker.object.position.copy(place('f4'));
      await calm();
      expect(attacker.object.children[0].visible).toBe(true);
      scene.remove(victim.object);
      expect(scene.children.length).toBe(things - 1);
      scene.remove(attacker.object, near.object);
    }
    expect(errors).not.toHaveBeenCalled();
    director.dispose();
  });

  it.each([['phone', 390 / 844], ['phone on its side', 915 / 412], ['desktop', 1280 / 800]])('keeps the queen until the shot, and the enemy when it lands, in the picture and large (%s)', async (_, aspect) => {
    const { scene, camera, director, put, run, take, calm } = world;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const seen = (at, tall, what) => {
      const [foot, top] = [at.clone(), at.clone().setY(tall)].map((v) => v.project(camera));
      for (const p of [foot, top]) expect(Math.max(Math.abs(p.x), Math.abs(p.y)), `${what} at ${director.moment.t.toFixed(2)}`).toBeLessThan(1.0);
      return (top.y - foot.y) / 2;
    };
    for (const [color, from, type, to] of [['w', 'c1', 'p', 'd2'], ['w', 'a1', 'b', 'h8'], ['b', 'c8', 'r', 'c1'], ['b', 'f8', 'n', 'f6'], ['w', 'h1', 'q', 'a1'], ['b', 'd4', 'k', 'c3']]) {
      const [attacker, victim] = [put('q', color, from), put(type, OTHER[color], to)];
      let [her, him, cuts, last, was] = [1, 1, 0, null, null];
      await run(take(attacker, victim), { step: 1 / 30, each: (time) => {
        const { t, hit, end } = director.moment;
        camera.updateMatrixWorld(true);
        const at = camera.position.clone();
        if (last && time > 0.8 && t < end - 0.8 && at.distanceTo(last) > 0.8 + 3 * was) cuts++;
        was = last ? Math.min(0.3, at.distanceTo(last)) : 0;
        last = at;
        if (time > 0.75 && t < hit - 1.4 + (color === 'w' ? 1.0 : 0.2)) her = Math.min(her, seen(place(from), 1.3, 'the queen'));
        if (t > hit && t < hit + 0.4) him = Math.min(him, seen(place(to), 0.9, 'the enemy'));
      } });
      expect(cuts).toBeLessThanOrEqual(1);
      expect(her, `${color} ${from}`).toBeGreaterThan(aspect < 0.8 ? 0.15 : 0.28);
      expect(him, `${type} ${to}`).toBeGreaterThan(aspect < 0.8 ? 0.10 : 0.20);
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
    const lights = [];
    scene.traverse((o) => { if (o.isPointLight) lights.push(o); });
    for (const color of COLORS) {
      const counts = [];
      for (const level of [LEVELS[2], low]) {
        director.setQuality(level);
        let [bright, drawn] = [0, 0];
        const [attacker, victim] = [put('q', color, 'c8'), put('n', OTHER[color], 'c4')];
        await run(take(attacker, victim), { step: 1 / 30, each: () => {
          bright = Math.max(bright, ...lights.map((l) => l.intensity));
          for (const g of shotsIn(scene).filter((s) => s.position.y > -1)) g.traverseVisible((o) => { if (o.isPoints) drawn = Math.max(drawn, o.geometry.drawRange.count); });
        } });
        counts.push([bright, drawn]);
        scene.remove(attacker.object, victim.object);
        await calm();
      }
      expect(counts[1][1]).toBeLessThan(counts[0][1] * 0.7);
      expect(counts[1][0]).toBe(0);
      expect(counts[0][0]).toBeGreaterThan(0);
    }
    director.setQuality(LEVELS[2]);
  });

  it('is built once, shown to the graphics card before the first capture, and freed at the end', async () => {
    const { scene, director, put, run, take, calm } = await board();
    const groups = shotsIn(scene);
    expect(groups).toHaveLength(2);
    for (const g of groups) { expect(g.visible).toBe(true); expect(g.position.y).toBeLessThan(-20); }
    for (let i = 0; i < 4; i++) director.update(1 / 60);
    for (const g of groups) expect(g.visible).toBe(false);
    const parts = () => { const found = new Set(); for (const g of groups) g.traverse((o) => { if (o.geometry) { found.add(o.geometry); found.add(o.material); } }); return found; };
    const before = parts();
    for (const color of COLORS) {
      const [attacker, victim] = [put('q', color, 'c1'), put('p', OTHER[color], 'd2')];
      await run(take(attacker, victim), { step: 1 / 30 });
      scene.remove(attacker.object, victim.object);
      await calm();
    }
    expect([...parts()]).toEqual([...before]);
    const freed = new Set();
    for (const part of before) part.addEventListener('dispose', () => freed.add(part));
    director.dispose();
    expect(freed.size).toBe(before.size);
    expect(shotsIn(scene)).toHaveLength(0);
  });
});
