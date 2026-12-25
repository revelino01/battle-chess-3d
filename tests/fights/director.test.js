import { Box3, Vector3 } from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { squareToWorld } from '../../src/core/coords.js';
import { homeYaw, makeFighter } from '../../src/fights/fighters.js';
import { sceneFor } from '../../src/fights/scenes.js';
import { OTHER, board, parse, read } from './load.js';

const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];
const COLORS = ['w', 'b'];
const all = COLORS.flatMap((c) => TYPES.map((t) => [c, t]));
const place = (square) => { const { x, z } = squareToWorld(square); return new Vector3(x, 0, z); };
const clocks = { attacker: () => 0, victim: () => 0 };

let world;
beforeAll(async () => { world = await board(); });
afterEach(() => vi.restoreAllMocks());

/** The visible shape, bone for bone. */
const outline = (group) => {
  group.updateMatrixWorld(true);
  const box = new Box3();
  group.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    mesh.skeleton.update();
    const v = new Vector3();
    const { count } = mesh.geometry.attributes.position;
    for (let i = 0; i < count; i += 3) box.expandByPoint(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld));
  });
  return box;
};

describe('pieces on the board', () => {
  it.each(all)('%s%s stays inside its square, on the floor, and is as tall as promised', (color, type) => {
    const { store } = world;
    const fighter = makeFighter(type, color, store.light.get(color + type));
    let [wide, tall, low] = [0, 0, 1];
    for (let t = 0; t < 12; t += 1.7) {
      fighter.put(0, 0, homeYaw(color));
      fighter.idle(t);
      fighter.write(1 / 30);
      const { min, max } = outline(fighter.group);
      wide = Math.max(wide, -min.x, max.x, -min.z, max.z);
      tall = Math.max(tall, max.y);
      low = Math.min(low, min.y);
    }
    expect(wide).toBeLessThan(0.53);
    expect(tall).toBeLessThan(2.0);
    expect(tall).toBeGreaterThan(0.9);
    expect(low).toBeGreaterThan(-0.05);
    expect(low).toBeLessThan(0.03);
  });

  it('look at the enemy', () => {
    const ahead = (color) => new Vector3(0, 0, 1).applyQuaternion(world.director.createPiece('p', color).quaternion);
    expect(ahead('w').z).toBeCloseTo(-1);
    expect(ahead('b').z).toBeCloseTo(1);
  });

  it('are null for a type that does not exist', () => {
    expect(world.director.createPiece('x', 'w')).toBeNull();
  });
});

describe('ordinary moves', () => {
  const moves = [['p', 'e2', 'e4'], ['p', 'e2', 'e3'], ['n', 'g1', 'f3'], ['b', 'f1', 'a6'], ['r', 'a1', 'a8'], ['r', 'a1', 'b1'], ['q', 'd1', 'd8'], ['k', 'e1', 'f2']];
  it.each(moves)('%s goes from %s to %s in good time, and lands where core puts it', async (type, from, to) => {
    const { director, put, run, scene, calm } = world;
    for (const [fast, least, most] of [[false, 0.55, 1.4], [true, 0.3, 0.6]]) {
      director.setFastMode(fast);
      const piece = put(type, 'w', from);
      const { t } = await run(director.playMove({ pieces: [{ type, color: 'w', object: piece.object, from, to }] }));
      expect(t).toBeGreaterThan(least);
      expect(t).toBeLessThan(most);
      const at = place(to);
      const stand = scene.children.find((c) => c.isGroup && c !== piece.object && c.visible && c.position.distanceTo(at) < 0.02);
      expect(stand).toBeTruthy();
      piece.object.position.copy(at);
      await calm();
      expect(piece.object.children[0].visible).toBe(true);
      scene.remove(piece.object);
    }
    director.setFastMode(false);
  });

  it('castling moves both', async () => {
    const { director, put, run, scene, calm } = world;
    const [king, rook] = [put('k', 'w', 'e1'), put('r', 'w', 'h1')];
    const { t, done } = await run(director.playMove({ pieces: [{ ...king, from: 'e1', to: 'g1' }, { ...rook, from: 'h1', to: 'f1' }] }));
    expect(done).toBe(true);
    expect(t).toBeLessThan(1.6);
    for (const square of ['g1', 'f1']) expect(scene.children.some((c) => c.isGroup && c.visible && c.position.distanceTo(place(square)) < 0.02)).toBe(true);
    await calm();
    scene.remove(king.object, rook.object);
  });

  it('a move can be cut short', async () => {
    const { director, put, run, scene } = world;
    const piece = put('n', 'b', 'b8');
    const move = director.playMove({ pieces: [{ ...piece, from: 'b8', to: 'c6' }] });
    await run(move, { until: 0.3 });
    director.skip();
    await move;
    expect(director.busy).toBe(false);
    scene.remove(piece.object);
  });
});

describe('captures', () => {
  const queenly = ['a1', 'a4', 'a7', 'd1', 'd7', 'g1', 'g4', 'g7', 'h8', 'd5', 'e4', 'c3'];
  it('work in every direction and at every distance', async () => {
    const { director, put, run, take, scene } = world;
    const errors = vi.spyOn(console, 'error');
    director.setFastMode(true);
    for (const from of queenly) {
      const [attacker, victim] = [put('q', 'b', from), put('n', 'w', 'd4')];
      expect((await run(take(attacker, victim), { step: 1 / 20 })).done).toBe(true);
      scene.remove(attacker.object, victim.object);
    }
    director.setFastMode(false);
    expect(errors).not.toHaveBeenCalled();
  });

  it.each(['k', 'p'].flatMap((a) => TYPES.filter((v) => a !== 'p' || v !== 'p').flatMap((v) => COLORS.map((c) => [c, a, v]))))('the weapon of %s%s lands on the breast of %s', (color, type, other) => {
    const { store } = world;
    const attacker = makeFighter(type, color, store.light.get(color + type));
    const victim = makeFighter(other, OTHER[color], store.light.get(OTHER[color] + other));
    for (const from of type === 'k' ? ['d4', 'e4', 'f5', 'f6'] : ['d4', 'f4', 'd6', 'f6']) {
      const stage = sceneFor({ attacker, victim, from: place(from), at: place('e5'), to: place('e5'), clocks, fast: false });
      stage.show(0);
      stage.show(stage.hit - 0.02);
      const goal = victim.target(place(from));
      stage.show(stage.hit - 0.001);
      const { along } = stage.blow;
      expect(attacker.body.blade(along).distanceTo(goal)).toBeLessThan(0.03);
      // No higher than the shoulders of the victim: a blow over the head of a pawn is a miss.
      expect(attacker.body.blade(along).y).toBeLessThan(victim.tall * 0.80);
    }
  });

  it.each([['w', 'e5', 'd5', 'd6'], ['b', 'd4', 'e4', 'e3']])('en passant by %s ends on the destination, not on the victim', async (color, from, on, to) => {
    const { put, run, take, scene, calm } = world;
    const [attacker, victim] = [put('p', color, from), put('p', OTHER[color], on)];
    await run(take(attacker, victim, { to }));
    const near = (square) => scene.children.some((c) => c.isGroup && c.visible && c !== attacker.object && c.position.distanceTo(place(square)) < 0.02);
    expect(near(to)).toBe(true);
    expect(near(on)).toBe(false);
    attacker.object.position.copy(place(to));
    await calm();
    scene.remove(attacker.object, victim.object);
  });

  it('a promotion leaves nobody behind, so that core can put the new piece there', async () => {
    const { put, run, take, scene, calm } = world;
    const [attacker, victim] = [put('p', 'w', 'b7'), put('r', 'b', 'a8')];
    const before = scene.children.length;
    await run(take(attacker, victim, { promotion: 'q' }));
    scene.remove(attacker.object, victim.object);
    expect(scene.children.length).toBe(before - 2);
    await calm();
  });

  it('pieces in the way go down for the fight and come back up', async () => {
    const { put, run, take, scene } = world;
    const [attacker, victim, blocker] = [put('n', 'w', 'e4'), put('p', 'b', 'f6'), put('p', 'w', 'e5')];
    let low = 0;
    await run(take(attacker, victim), { each: () => { low = Math.min(low, blocker.object.position.y); } });
    expect(low).toBeLessThan(-0.8);
    expect(blocker.object.position.y).toBe(0);
    scene.remove(attacker.object, victim.object, blocker.object);
  });

  it.each([[true, true], [true, false], [false, true]])('simple shapes can fight too (attacker %s, victim %s)', async (a, v) => {
    const { put, run, take, scene } = world;
    const errors = vi.spyOn(console, 'error');
    for (const type of TYPES) {
      const [attacker, victim] = [put(type, 'w', 'c3', a), put('r', 'b', 'd4', v)];
      const { t, done } = await run(take(attacker, victim), { step: 1 / 30 });
      expect(done).toBe(true);
      expect(t).toBeLessThan(6);
      scene.remove(attacker.object, victim.object);
    }
    expect(errors).not.toHaveBeenCalled();
  });

  it.each([['phone', 0.47], ['desktop', 1.19]])('both fighters stay in the picture, apart and on the floor (%s)', async (_, aspect) => {
    const { put, run, take, scene, camera, calm } = world;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    for (const [a, from, v, to] of [['p', 'e4', 'p', 'd5'], ['q', 'd1', 'n', 'd6'], ['b', 'h1', 'r', 'e4'], ['n', 'g1', 'q', 'h3'], ['k', 'a1', 'b', 'a2']]) {
      const [attacker, victim] = [put(a, 'w', from), put(v, 'b', to)];
      let shots = 0;
      await run(take(attacker, victim), { step: 1 / 30, each: (t) => {
        if (t < 0.9 || t > 1.5) return;
        const cast = scene.children.filter((c) => c.isGroup && c.visible && c !== attacker.object && c !== victim.object && c.position.y > -0.01 && c.getObjectByProperty('isSkinnedMesh', true));
        expect(cast).toHaveLength(2);
        expect(cast[0].position.distanceTo(cast[1].position)).toBeGreaterThan(0.3);
        camera.updateMatrixWorld(true);
        for (const { position } of cast) {
          // The enemy of a queen far away gets its own picture when the shot arrives.
          if (a === 'q' && position.distanceTo(place(from)) > 0.5) continue;
          expect(Math.abs(position.y)).toBeLessThan(0.05);
          for (const y of [0.05, 0.9]) {
            const p = new Vector3(position.x, y, position.z).project(camera);
            expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(1);
          }
        }
        shots++;
      } });
      expect(shots).toBeGreaterThan(10);
      scene.remove(attacker.object, victim.object);
      await calm();
    }
    camera.aspect = 1.4;
    camera.updateProjectionMatrix();
  });

  it('survives stalled frames', async () => {
    const { put, run, take, scene } = world;
    const [attacker, victim] = [put('r', 'b', 'a8'), put('q', 'w', 'a2')];
    expect((await run(take(attacker, victim), { step: 0.9 })).done).toBe(true);
    scene.remove(attacker.object, victim.object);
  });
});

describe('clean state', () => {
  const fights = [['p', 'e4', 'p', 'd5'], ['n', 'e4', 'r', 'd6'], ['r', 'a1', 'n', 'a7'], ['b', 'f1', 'k', 'b5'], ['q', 'd1', 'q', 'd8'], ['k', 'e1', 'b', 'f2']];
  it.each(fights)('%s on %s against %s on %s can be skipped at any moment', async (a, from, v, to) => {
    const { put, run, take, scene, director, view, calm } = world;
    const errors = vi.spyOn(console, 'error');
    for (const moment of [0, 0.2, 1.1, 1.8, 2.6, 3.3]) {
      await calm();
      const before = view();
      const [attacker, victim, near] = [put(a, 'w', from), put(v, 'b', to), put('p', 'b', 'c6')];
      const things = scene.children.length;
      const fight = take(attacker, victim);
      if (moment) await run(fight, { until: moment });
      director.skip();
      await fight;
      expect(director.busy).toBe(false);
      expect(view()).toEqual(before);
      expect(near.object.position.y).toBe(0);
      scene.remove(victim.object);
      attacker.object.position.copy(place(to));
      await calm();
      expect(scene.children.length).toBe(things - 1);
      expect(attacker.object.children[0].visible).toBe(true);
      scene.remove(attacker.object, near.object);
    }
    expect(errors).not.toHaveBeenCalled();
  });

  it('skip is safe when nothing happens', () => {
    expect(() => { world.director.skip(); world.director.skip(); }).not.toThrow();
  });

  it('a new game in the middle of the goodbye leaves nobody behind', async () => {
    const { put, run, take, scene, calm } = world;
    const [attacker, victim] = [put('q', 'w', 'd1'), put('p', 'b', 'd4')];
    const things = scene.children.length;
    await run(take(attacker, victim));
    scene.remove(attacker.object, victim.object); // core clears the board
    await calm();
    expect(scene.children.length).toBe(things - 2);
  });
});

describe('light and detailed models', () => {
  it('fights with the detailed ones when they are ready, and gives the light ones back', async () => {
    const real = await board({ renderer: null });
    const { store, director, put, run, take, scene, calm } = real;
    store.keep = 2;
    director.expect(['wq', 'bn']);
    for (let i = 0; i < 400 && !(store.ready.has('wq') && store.ready.has('bn')); i++) await new Promise((r) => setTimeout(r, 25));
    expect([...store.ready.keys()].sort()).toEqual(['bn', 'wq']);
    const [attacker, victim] = [put('q', 'w', 'd1'), put('n', 'b', 'd5')];
    const twin = attacker.object.children[0];
    const body = store.detailed('w', 'q');
    let [seen, twice] = [0, false];
    const triangles = (o) => { let n = 0; o.traverse((m) => { if (m.isMesh) n += m.geometry.index.count / 3; }); return n; };
    const { t } = await run(take(attacker, victim), { each: () => { if (body.group.parent === scene) seen++; twice ||= twin.visible; } });
    expect(seen).toBeGreaterThan(t * 50);
    expect(twice).toBe(false);
    expect(triangles(body.group)).toBeGreaterThan(4 * triangles(twin));
    attacker.object.position.copy(place('d5'));
    await calm();
    expect(twin.visible).toBe(true);
    expect(body.group.parent).toBeNull();
    // The two have the same size and stand alike, so nobody sees the change.
    const light = makeFighter('q', 'w', store.light.get('wq'));
    for (const f of [light, body]) { f.put(0, 0, 0); f.idle(2); f.settle(40); f.write(1 / 30); }
    const [a, b] = [outline(light.group), outline(body.group)];
    expect(a.max.distanceTo(b.max)).toBeLessThan(0.06);
    expect(a.min.distanceTo(b.min)).toBeLessThan(0.06);
    // A gown that still flies is brought to rest on the way.
    body.put(0.1, 0, 0);
    body.follow(light, 1);
    const hem = (f) => f.body.cloths[0].chains[0].at(-1).now;
    expect(hem(body).distanceTo(hem(light))).toBeLessThan(1e-9);
    director.dispose();
    expect(store.ready.size).toBe(0);
    expect(scene.children.filter((c) => c !== attacker.object && c !== victim.object)).toHaveLength(0);
    expect(() => { director.update(1 / 60); director.skip(); director.dispose(); }).not.toThrow();
  }, 30000);

  it('fights with the light ones while the detailed ones are on their way', async () => {
    const { store, put, run, take, scene } = world;
    expect(store.ready.size).toBe(0);
    const [attacker, victim] = [put('b', 'b', 'c8'), put('p', 'w', 'e6')];
    expect((await run(take(attacker, victim))).done).toBe(true);
    scene.remove(attacker.object, victim.object);
  });

  it('plays on when some or all models are missing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const some = await board({ read: (url) => (url.includes('rook') ? Promise.reject(new Error('gone')) : read(url)), parse });
    expect(some.director.createPiece('r', 'w')).toBeNull();
    expect(some.director.createPiece('q', 'w')).toBeTruthy();
    await expect(board({ read: () => Promise.reject(new Error('offline')) })).rejects.toThrow();
  });
});

describe('sound', () => {
  it('uses the names of the contract, and a broken one never stops a fight', async () => {
    const played = new Set();
    const loud = await board({ sound: { play: (name) => { played.add(name); throw new Error('no sound today'); } } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const type of TYPES) {
      const [attacker, victim] = [loud.put(type, 'w', 'e4'), loud.put('p', 'b', 'd5')];
      expect((await loud.run(loud.take(attacker, victim), { step: 1 / 30 })).done).toBe(true);
      loud.scene.remove(attacker.object, victim.object);
    }
    expect(played.size).toBeGreaterThan(4);
    for (const name of played) expect(['step', 'swing', 'clash', 'hit', 'heavy', 'magic', 'blast', 'fall', 'move', 'rumble', 'impact', 'select', 'draw', 'loose', 'bolt', 'pierce', 'freeze', 'shatter', 'cleave', 'quake', 'erupt']).toContain(name);
  });
});
