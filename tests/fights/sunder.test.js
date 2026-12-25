// The kings' captures: the ground splits, or an icicle grows, and afterwards the board is as it was.
import { Vector3 } from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { squareToWorld } from '../../src/core/coords.js';
import { Clock } from '../../src/duel/tracks.js';
import { LEVELS } from '../../src/duel/quality.js';
import { makeFighter } from '../../src/fights/fighters.js';
import { sceneFor } from '../../src/fights/scenes.js';
import { MOUTH } from '../../src/pieces/fissure.js';
import { FIT } from '../../src/pieces/icicle.js';
import { OTHER, board } from './load.js';

const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];
const COLORS = ['w', 'b'];
const FILES = 'abcdefgh';
const place = (square) => { const { x, z } = squareToWorld(square); return new Vector3(x, 0, z); };
const clocks = { attacker: () => 0, victim: () => 0 };
const round = (square) => {
  const out = [];
  for (const f of [-1, 0, 1]) for (const r of [-1, 0, 1]) {
    const [file, rank] = [FILES.indexOf(square[0]) + f, Number(square[1]) + r];
    if ((f || r) && file >= 0 && file < 8 && rank > 0 && rank < 9) out.push(FILES[file] + rank);
  }
  return out;
};
/** All eight directions in the middle, and every step out of the corners and along an edge. */
const WAYS = ['d4', 'a1', 'h1', 'a8', 'h8', 'h5'].flatMap((from) => round(from).map((to) => [from, to]));

let world;
beforeAll(async () => { world = await board(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); world.director.setFastMode(false); });

const grounds = (scene) => scene.children.filter((c) => c.name === 'fissure' || c.name === 'icicle');
const pair = (color, other) => {
  const { store } = world;
  return { attacker: makeFighter('k', color, store.light.get(`${color}k`)), victim: makeFighter(other, OTHER[color], store.light.get(OTHER[color] + other)) };
};
const staged = (o, from, to, fast = false) => sceneFor({ ...o, from: place(from), at: place(to), to: place(to), clocks, fast });

describe('the blow', () => {
  it.each(COLORS.flatMap((c) => [false, true].map((fast) => [c, fast])))('of %s (fast %s) lands before the victim in all eight directions, and at edges and corners', (color, fast) => {
    const o = pair(color, 'p');
    for (const [from, to] of WAYS) {
      const name = `${from}-${to}`;
      const stage = staged(o, from, to, fast);
      const long = new Clock(stage.slow).duration(stage.end);
      if (!fast) expect(long, name).toBeGreaterThan(4);
      expect(long, name).toBeLessThan(fast ? 2.5 : 6);
      const { mark, way } = stage;
      const flat = mark.clone().sub(place(from));
      // On the line between the two, short of the victim.
      expect(flat.dot(way), name).toBeGreaterThan(0.3);
      expect(flat.dot(way), name).toBeLessThan(stage.far - 0.25);
      expect(flat.addScaledVector(way, -flat.dot(way)).length(), name).toBeLessThan(0.38);
      stage.show(0);
      stage.show(stage.hit);
      const tip = o.attacker.body.blade(1);
      expect(Math.abs(tip.y), name).toBeLessThan(0.10);
      expect(tip.setY(0).distanceTo(mark), name).toBeLessThan(0.04);
      // What comes out of the ground is where the victim stands.
      stage.show(stage.hit + 0.6);
      const { along, long: reach } = stage.ground;
      expect(new Vector3(0, 0, reach).applyMatrix4(along.matrixWorld).distanceTo(place(to)), name).toBeLessThan(0.001);
      stage.show(stage.end);
      expect(o.attacker.group.position.distanceTo(place(to)), name).toBeLessThan(0.01);
    }
  });

  it.each(COLORS)('of %s: both hands hold the sword from the first moment until he walks on', (color) => {
    const o = pair(color, 'k');
    const { body } = o.attacker;
    const inHand = (side) => new Vector3().copy(body.limbs[side].grip).applyQuaternion(body.q[`hand_${side}`]).add(body.p[`hand_${side}`]);
    for (const fast of [false, true]) {
      const stage = staged(o, 'd4', 'e5', fast);
      for (let t = 0; t < stage.leave; t += 0.02) {
        stage.show(t);
        for (const side of ['r', 'l']) {
          const axis = body.limbs.r.along.clone().applyQuaternion(body.q.weapon);
          const d = inHand(side).sub(body.p.weapon);
          expect(d.addScaledVector(axis, -d.dot(axis)).length(), `${side} ${t.toFixed(2)}`).toBeLessThan(0.02);
        }
      }
    }
  });

  it('never cuts the victim itself: the ground does the work', () => {
    for (const color of COLORS) for (const type of TYPES) for (const to of ['d5', 'e5']) {
      const o = pair(color, type);
      const stage = staged(o, 'd4', to);
      const goal = place(to);
      for (let t = 0; t < stage.hit + 0.25; t += 0.02) {
        stage.show(t);
        for (const k of [0.4, 0.6, 0.8, 1]) {
          const p = o.attacker.body.blade(k);
          if (p.y < o.victim.tall) expect(Math.hypot(p.x - goal.x, p.z - goal.z), `${color}${type} ${to} ${t.toFixed(2)}`).toBeGreaterThan(0.24);
        }
      }
    }
  });

  it('nor the neighbours: the sword stays out of their bodies', () => {
    for (const color of COLORS) for (const to of ['d5', 'e5']) {
      const o = pair(color, 'p');
      const stage = staged(o, 'd4', to);
      const others = round('d4').filter((s) => s !== to).map(place);
      for (let t = 0; t < stage.leave; t += 0.02) {
        stage.show(t);
        for (const k of [0.6, 0.8, 1]) {
          const p = o.attacker.body.blade(k);
          if (p.y < 1.2) for (const at of others) expect(Math.hypot(p.x - at.x, p.z - at.z), `${color} ${to} ${t.toFixed(2)}`).toBeGreaterThan(0.26);
        }
      }
    }
  });

  it('what comes out of the ground stays away from the neighbours', () => {
    expect(MOUTH).toBeLessThan(0.5);
    for (const { wide } of Object.values(FIT)) expect(wide).toBeLessThanOrEqual(0.6);
  });
});

describe('every victim', () => {
  it.each(TYPES.flatMap((t) => COLORS.map((c) => [OTHER[c], t, c])))('%s%s stands inside the ice, or sinks into the lava', (_, type, color) => {
    const o = pair(color, type);
    const { victim } = o;
    const stage = staged(o, 'g7', 'h8');
    const goal = place('h8');
    const { ground, times, hit } = stage;
    let kept = 0;
    let lowest = 0;
    for (let t = 0; t <= stage.end; t += 1 / 60) {
      stage.show(t);
      victim.write(1 / 60);
      const s = t - hit;
      const { position, visible } = victim.group;
      if (visible) expect(Math.hypot(position.x - goal.x, position.z - goal.z), t.toFixed(2)).toBeLessThan(0.05);
      lowest = Math.min(lowest, visible ? position.y : 0);
      if (color === 'w' && s > times.runs + times.grows && s < times.bursts) {
        kept++;
        expect(visible).toBe(true);
        expect(ground.spire.visible).toBe(true);
        expect(position.y).toBeGreaterThan(0.09);
      }
    }
    expect(victim.group.visible).toBe(false);
    if (color === 'b') expect(lowest).toBeLessThan(-0.5);
    else {
      expect(kept).toBeGreaterThan(60);
      // The body itself fits; only the end of a lance, a staff or a banner may touch the wall.
      stage.show(hit + times.cracks);
      victim.group.updateMatrixWorld(true);
      const v = new Vector3();
      let [all, out] = [0, 0];
      victim.group.traverseVisible((m) => {
        if (!m.isMesh) return;
        m.skeleton?.update();
        for (let i = 0; i < m.geometry.attributes.position.count; i += 3) {
          m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
          all++;
          if (v.y > ground.high || Math.hypot(v.x - goal.x, v.z - goal.z) > ground.wall(Math.max(0, v.y) / ground.high) * 0.95) out++;
        }
      });
      expect(all).toBeGreaterThan(300);
      expect(out / all).toBeLessThan(0.02);
    }
    victim.restore();
  });
});

describe('a whole capture', () => {
  const cases = [['w', 'p', 'a1', 'b2'], ['w', 'n', 'h8', 'h7'], ['w', 'r', 'd4', 'c5'], ['b', 'q', 'a8', 'b8'], ['b', 'r', 'h1', 'g2'], ['b', 'n', 'd5', 'd4'], ['b', 'k', 'e5', 'd4']];
  it.each(cases)('%s takes %s from %s on %s: neighbours flinch and return, the board is as before', async (color, type, from, to) => {
    const { scene, director, put, run, take, calm, view } = world;
    const errors = vi.spyOn(console, 'error');
    for (const fast of [false, true]) {
      director.setFastMode(fast);
      await calm();
      const things = scene.children.length;
      const before = view();
      const [attacker, victim] = [put('k', color, from), put(type, OTHER[color], to)];
      const goal = place(to);
      const near = round(to).filter((s) => s !== from).map((s, i) => put('p', i % 2 ? 'w' : 'b', s));
      const was = near.map(({ object }) => [object.position.toArray(), object.quaternion.toArray()]);
      let most = 0;
      const { t } = await run(take(attacker, victim), { each: () => near.forEach(({ object }, i) => {
        expect([object.position.x, object.position.z]).toEqual([was[i][0][0], was[i][0][2]]);
        const tip = Math.abs(object.quaternion.x) + Math.abs(object.quaternion.z);
        most = Math.max(most, tip);
      }) });
      expect(most).toBeGreaterThan(0.01);
      expect(most).toBeLessThan(0.12);
      expect(t).toBeGreaterThan(fast ? 1.5 : 4);
      expect(t).toBeLessThan(fast ? 2.12 : 6.05);
      expect(near.map(({ object }) => [object.position.toArray(), object.quaternion.toArray()])).toEqual(was);
      expect(view()).toEqual(before);
      for (const g of grounds(scene)) expect(g.visible).toBe(false);
      attacker.object.position.copy(goal);
      await calm();
      expect(attacker.object.children[0].visible).toBe(true);
      scene.remove(attacker.object, victim.object, ...near.map((p) => p.object));
      expect(scene.children.length).toBe(things);
    }
    expect(errors).not.toHaveBeenCalled();
  });

  it.each([['w', false], ['b', false], ['w', true], ['b', true]])('of %s (fast %s) can be skipped at any moment', async (color, fast) => {
    const stopped = [];
    const { scene, director, put, run, take, calm, view } = await board({ sound: { play() {}, stop: (name) => stopped.push(name) } });
    const errors = vi.spyOn(console, 'error');
    director.setFastMode(fast);
    for (const moment of fast ? [0, 0.3, 0.6, 0.8, 1.1, 1.6] : [0, 0.6, 1.2, 1.52, 1.8, 2.0, 2.5, 3.0, 3.4, 4.1]) {
      await calm();
      const before = view();
      const [attacker, victim, near] = [put('k', color, 'e4'), put('r', OTHER[color], 'f4'), put('p', 'w', 'f5')];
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
      expect(near.object.position.y).toBe(0);
      for (const g of grounds(scene)) expect(g.visible).toBe(false);
      expect(stopped).toEqual(expect.arrayContaining(['cleave', 'quake', 'erupt', 'freeze', 'shatter']));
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

  it.each([['phone', 390 / 844], ['phone on its side', 915 / 412], ['desktop', 1280 / 800]])('keeps both in the picture and large (%s)', async (_, aspect) => {
    const { scene, camera, director, put, run, take, calm } = world;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const seen = (at, tall, what) => {
      const [foot, top] = [at.clone(), at.clone().setY(tall)].map((v) => v.project(camera));
      for (const p of [foot, top]) expect(Math.max(Math.abs(p.x), Math.abs(p.y)), `${what} at ${director.moment.t.toFixed(2)}`).toBeLessThan(1.0);
      return (top.y - foot.y) / 2;
    };
    for (const [color, from, type, to] of [['w', 'a1', 'p', 'b2'], ['w', 'd4', 'r', 'd5'], ['b', 'h8', 'n', 'g8'], ['b', 'e4', 'q', 'd3'], ['w', 'h5', 'k', 'g4']]) {
      const [attacker, victim] = [put('k', color, from), put(type, OTHER[color], to)];
      let [his, its] = [1, 1];
      await run(take(attacker, victim), { step: 1 / 30, each: (time) => {
        const { t, hit } = director.moment;
        if (time < 0.8 || t > hit + 1.3) return;
        camera.updateMatrixWorld(true);
        his = Math.min(his, seen(place(from), 1.3, 'the king'));
        its = Math.min(its, seen(place(to), color === 'w' && t > hit ? FIT[type].high * 0.9 : 0.9, 'the enemy'));
      } });
      expect(his, `${color} ${from}`).toBeGreaterThan(aspect < 0.8 ? 0.17 : 0.28);
      expect(its, `${type} ${to}`).toBeGreaterThan(aspect < 0.8 ? 0.12 : 0.18);
      scene.remove(attacker.object, victim.object);
      await calm();
    }
    camera.aspect = 1.4;
    camera.updateProjectionMatrix();
  });
});

describe('cost and comfort', () => {
  const low = LEVELS.find((level) => !level.light);

  it('stops for a moment when the sword lands, but only at full length', () => {
    for (const color of COLORS) {
      const o = pair(color, 'p');
      const stage = staged(o, 'd4', 'd5');
      expect(new Clock(stage.slow).rateAt(stage.hit + 0.008)).toBeLessThan(0.3);
      expect(new Clock(stage.slow).rateAt(stage.hit + 0.10)).toBe(1);
      expect(new Clock(stage.slow).duration(stage.end) - stage.end).toBeGreaterThan(0.08);
      expect(staged(o, 'd4', 'd5', true).slow).toEqual([]);
    }
  });

  it('shakes less when the system asks for less movement', async () => {
    const shaken = [];
    for (const calmer of [false, true]) {
      vi.stubGlobal('matchMedia', () => ({ matches: calmer }));
      const { scene, director, put, run, take, calm } = world;
      const [attacker, victim, near] = [put('k', 'b', 'd4'), put('p', 'w', 'd5'), put('p', 'w', 'e5')];
      let most = 0;
      await run(take(attacker, victim), { each: () => { most = Math.max(most, Math.hypot(near.object.quaternion.x, near.object.quaternion.z)); } });
      shaken.push(most);
      scene.remove(attacker.object, victim.object, near.object);
      await calm();
    }
    expect(shaken[1]).toBeLessThan(shaken[0] * 0.5);
  });

  it('Low has fewer particles and no extra light', async () => {
    const { scene, director, put, run, take, calm } = world;
    const lights = [];
    scene.traverse((o) => { if (o.isPointLight) lights.push(o); });
    for (const color of COLORS) {
      const counts = [];
      for (const level of [LEVELS[2], low]) {
        director.setQuality(level);
        let [bright, drawn] = [0, 0];
        const [attacker, victim] = [put('k', color, 'c5'), put('n', OTHER[color], 'c4')];
        await run(take(attacker, victim), { step: 1 / 30, each: () => {
          bright = Math.max(bright, ...lights.map((l) => l.intensity));
          for (const g of grounds(scene).filter((s) => s.position.y > -1 && s.visible)) g.traverseVisible((o) => { if (o.isPoints) drawn = Math.max(drawn, o.geometry.drawRange.count); });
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
    const groups = grounds(scene);
    expect(groups).toHaveLength(2);
    for (const g of groups) { expect(g.visible).toBe(true); expect(g.position.y).toBeLessThan(-20); }
    for (let i = 0; i < 4; i++) director.update(1 / 60);
    for (const g of groups) expect(g.visible).toBe(false);
    const parts = () => { const found = new Set(); for (const g of groups) g.traverse((o) => { if (o.geometry) { found.add(o.geometry); found.add(o.material); } }); return found; };
    const before = parts();
    for (const color of COLORS) {
      const [attacker, victim] = [put('k', color, 'c1'), put('p', OTHER[color], 'd2')];
      await run(take(attacker, victim), { step: 1 / 30 });
      scene.remove(attacker.object, victim.object);
      await calm();
    }
    expect([...parts()]).toEqual([...before]);
    const freed = new Set();
    for (const part of before) part.addEventListener('dispose', () => freed.add(part));
    director.dispose();
    expect(freed.size).toBe(before.size);
    expect(grounds(scene)).toHaveLength(0);
  });
});
