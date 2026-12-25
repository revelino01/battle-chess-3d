import { Vector3 } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Actor } from '../../src/pieces/actor.js';
import { BACK_ROW, setUp } from '../../src/pieces/board.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { ARMIES, motionsOf, RANKS } from '../../src/pieces/roster.js';
import { SHARE } from '../../src/pieces/sizes.js';
import { bonesOf, depth, load, open, pathOf, play, triangles } from './load.js';

const ALL = ARMIES.flatMap((army) => RANKS.map((rank) => [army, rank]));
const ACTIONS = ['idle', 'walk', 'attack', 'death'];
const lasts = (army, rank, action) => motionsOf(army, rank)[action].end ?? 3.2;

describe.each(ALL)('the files of the %s %s', (army, rank) => {
  it('detailed: at most 35,000 triangles and 4 MB', () => {
    const file = open(pathOf(army, rank, false));
    expect(triangles(file)).toBeGreaterThan(10000);
    expect(triangles(file)).toBeLessThanOrEqual(35000);
    expect(file.bytes).toBeLessThanOrEqual(4e6);
  });

  it('light: 3,000 to 5,000 triangles and at most 400 KB', () => {
    const file = open(pathOf(army, rank, true));
    expect(triangles(file)).toBeGreaterThanOrEqual(3000);
    expect(triangles(file)).toBeLessThanOrEqual(5000);
    expect(file.bytes).toBeLessThanOrEqual(400e3);
  });

  it('have the skeleton of the pawns, apart from cloth, emblems and the moving parts of a bow', () => {
    const plain = (path) => bonesOf(open(path)).filter((n) => !/_\d+_\d+$/.test(n) && !/^(ring|halo|halotwin|banner|limb(top|foot)|cord(top|foot)|nock|arrow|slide)$/.test(n)).sort();
    const pawn = plain('public/assets/duel/ice.glb');
    for (const light of [false, true]) expect(plain(pathOf(army, rank, light))).toEqual(pawn);
    expect(bonesOf(open(pathOf(army, rank, true)))).toEqual(bonesOf(open(pathOf(army, rank, false))));
  });
});

// A vertex that follows no bone of the body stays on the floor and pulls out a long spike.
it.each(ALL.flatMap(([army, rank]) => [[army, rank, 'detailed'], [army, rank, 'light']]))('%s %s, %s: all of it follows the body', async (army, rank, model) => {
  const { mesh } = (await load(army, rank, model === 'light')).body;
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const root = mesh.skeleton.bones.findIndex((bone) => bone.name === 'root');
  let lost = 0;
  for (let i = 0; i < skinIndex.count; i++) for (let k = 0; k < 4; k++) if (skinIndex.getComponent(i, k) === root && skinWeight.getComponent(i, k) > 0.01) lost++;
  expect(lost).toBe(0);
});

describe.each(ALL)('the %s %s in motion', (army, rank) => {
  let actor;
  beforeAll(async () => { actor = await load(army, rank); });
  const world = (name) => actor.body.p[name].clone().applyMatrix4(actor.group.matrixWorld);

  it.each(ACTIONS)('%s: a standing foot does not slide', (action) => {
    const last = {};
    play(actor, action, lasts(army, rank, action), (t) => {
      const free = (actor.now.legs?.[0] ?? 0) > 0;
      for (const [s, side] of [['l', 'left'], ['r', 'right']]) {
        const foot = actor.now[side];
        const still = !foot.moving && !free && foot.rolling !== 'heel';
        const at = world(`ball_${s}`);
        if (still && last[s]) expect(at.distanceTo(last[s]), `${side} ${t.toFixed(2)}`).toBeLessThan(0.006);
        last[s] = still ? at : null;
      }
    });
  });

  it.each(ACTIONS)('%s: hands stay on the weapons', (action) => {
    const { body } = actor;
    const along = body.limbs.r.along;
    const inHand = (s) => new Vector3().copy(body.limbs[s].grip).applyQuaternion(body.q[`hand_${s}`]).add(body.p[`hand_${s}`]);
    play(actor, action, lasts(army, rank, action), (t) => {
      const { gripR, gripL, hands } = actor.now;
      if (hands[0] > 0) return;
      const haft = along.clone().applyQuaternion(body.q.weapon);
      // Held anywhere along the handle: the fist closes round its middle line.
      const off = (s) => {
        const d = inHand(s).sub(body.p.weapon);
        const l = d.dot(haft);
        return [d.addScaledVector(haft, -l).length(), l];
      };
      const [right, place] = off('r');
      expect(right, `right ${t.toFixed(2)}`).toBeLessThan(0.02);
      if (gripR[2] >= 1) expect(place, `right along ${t.toFixed(2)}`).toBeCloseTo(gripR[0], 1);
      else if (gripR[2] === 0) expect(place).toBeCloseTo(0, 1);
      if (gripL[2] >= 1) expect(off('l')[0], `left ${t.toFixed(2)}`).toBeLessThan(0.02);
    });
  });

  it.each(ACTIONS)('%s: nothing sinks into the floor', (action) => {
    play(actor, action, lasts(army, rank, action), (t) => {
      for (const bone of ['head', 'pelvis', 'hand_l', 'hand_r', 'foot_l', 'foot_r']) expect(world(bone).y, `${bone} ${t.toFixed(2)}`).toBeGreaterThan(0.02);
      // Only the sword of a king that splits the ground may go in, and only as deep as was written.
      const dug = actor.motions[action]?.dig?.(t) ?? 0;
      expect(dug).toBeLessThanOrEqual(0.101);
      for (const end of actor.body.ends()) expect(end.y, `tip ${t.toFixed(2)}`).toBeGreaterThan(-0.03 - dug);
    });
  });

  it.each(ACTIONS)('%s: moves without jumps', (action) => {
    let last;
    play(actor, action, lasts(army, rank, action), (t) => {
      const now = ['hand_l', 'hand_r', 'head', 'pelvis'].map(world);
      last?.forEach((p, i) => expect(p.distanceTo(now[i]), `${i} ${t.toFixed(2)}`).toBeLessThan(0.22));
      last = now;
    });
  });

  it.each(['idle', 'walk', 'attack'])('%s: cloth stays outside the legs', (action) => {
    play(actor, action, lasts(army, rank, action), (t) => expect(depth(actor), t.toFixed(2)).toBeLessThan(0.03));
  });
});

describe('a model that is used again', () => {
  it('stands exactly as it did the first time', async () => {
    const first = await load('ice', 'king');
    first.play('attack');
    for (let t = 0; t < 1.5; t += 1 / 60) first.update(1 / 60);
    const model = first.group.children[0];
    for (const again of [new Actor('ice', 'king', clone(model)), new Actor('ice', 'king', model)]) {
      const fresh = await load('ice', 'king');
      for (const name of Object.keys(fresh.body.rest)) expect(again.body.rest[name].distanceTo(fresh.body.rest[name]), name).toBeLessThan(1e-6);
    }
  });
});

describe('the board', () => {
  const all = setUp();

  it('has 32 pieces on 32 squares', () => {
    expect(all).toHaveLength(32);
    expect(new Set(all.map((p) => `${p.file},${p.row}`)).size).toBe(32);
  });

  it('puts kings and queens on their own files, and pawns where knights and rooks belong', () => {
    expect(BACK_ROW[3]).toBe('queen');
    expect(BACK_ROW[4]).toBe('king');
    for (const file of [0, 1, 6, 7]) expect(BACK_ROW[file]).toBe('pawn');
  });

  it('ranks by height: king, queen, bishop, pawn', () => {
    const heights = RANKS.map((rank) => SHARE[rank]);
    expect(RANKS).toEqual(['king', 'queen', 'bishop', 'pawn']);
    expect([...heights].sort((a, b) => b - a)).toEqual(heights);
  });
});
