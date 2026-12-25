// The queens and what they shoot with: hands that really hold it, a string that bends the bow, and arrows that leave on time.
import { Box3, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { FORE } from '../../src/duel/pawn.js';
import { BRACE, FULL, SHOT, shot } from '../../src/pieces/motions/longbow.js';
import { BOLTS, MOUTH, volley } from '../../src/pieces/motions/crossbow.js';
import { motionsOf } from '../../src/pieces/roster.js';
import { scaleOf } from '../../src/pieces/sizes.js';
import { load, play } from './load.js';

const ACTIONS = ['idle', 'walk', 'attack', 'death'];
const lasts = (army, action) => motionsOf(army, 'queen')[action].end ?? 9;
/** Where a hand closes round what it holds. */
const fist = (body, s) => new Vector3().copy(body.limbs[s].grip).applyQuaternion(body.q[`hand_${s}`]).add(body.p[`hand_${s}`]);
/** How far a point is from the segment a-b. */
const beside = (p, a, b) => {
  const ab = b.clone().sub(a);
  const k = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / ab.lengthSq()));
  return p.distanceTo(a.clone().addScaledVector(ab, k));
};
/** Every corner that follows the bones of this name, in her own metres. */
function corners(actor, name) {
  const { mesh, group } = actor.body;
  actor.body.group.updateMatrixWorld(true);
  mesh.skeleton.update();
  const { position, skinIndex } = mesh.geometry.attributes;
  const ours = mesh.skeleton.bones.map((bone) => name.test(bone.name));
  const out = [];
  for (let i = 0; i < position.count; i++) if (ours[skinIndex.getX(i)]) out.push(group.worldToLocal(mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld)));
  return out;
}

describe('the ice queen', () => {
  let actor;
  beforeAll(async () => { actor = await load('ice', 'queen'); });

  it('has a tall bow whose grip is below the middle', () => {
    const { bow, p } = actor.body;
    play(actor, 'idle', 0.5, () => {});
    const [up, down] = [p.cordtop.distanceTo(p.shield), p.cordfoot.distanceTo(p.shield)];
    expect(up + down).toBeGreaterThan(1.9);
    expect(up / down).toBeGreaterThan(1.3);
    expect(bow.brace).toBeCloseTo(BRACE, 2);
  });

  it('bends it as she draws: the string never gets longer or shorter', () => {
    const { bow } = actor.body;
    let last = -1;
    for (let d = BRACE; d <= FULL + 1e-6; d += (FULL - BRACE) / 12) {
      const angle = bow.bend(d);
      expect(angle).toBeGreaterThan(last);
      last = angle;
    }
    expect(last).toBeGreaterThan(0.2);
    let shortest = 9;
    let longest = 0;
    play(actor, 'attack', SHOT.loose - 0.02, () => {
      const { p } = actor.body;
      const long = p.cordtop.distanceTo(p.nock) + p.nock.distanceTo(p.cordfoot);
      if (actor.now.pull[0] >= BRACE) { shortest = Math.min(shortest, long); longest = Math.max(longest, long); }
    });
    expect(longest - shortest).toBeLessThan(0.01);
  });

  it.each(ACTIONS)('%s: the left hand never leaves the grip, and the right one holds the arrow or the string', (action) => {
    const { body } = actor;
    play(actor, action, lasts('ice', action), (t) => {
      expect(fist(body, 'l').distanceTo(body.p.shield), `bow ${t.toFixed(2)}`).toBeLessThan(0.02);
      const [, weight] = actor.now.pull;
      const [on, size] = actor.now.arrow;
      if (weight >= 1) expect(fist(body, 'r').distanceTo(body.p.nock), `string ${t.toFixed(2)}`).toBeLessThan(0.02);
      else if (size > 0.5 && on === 0) expect(beside(fist(body, 'r'), body.p.arrow, body.bow.point), `arrow ${t.toFixed(2)}`).toBeLessThan(0.025);
    });
  });

  it('keeps string and arrow together until the release, and lies the arrow on the bow', () => {
    let drawn = 0;
    play(actor, 'attack', SHOT.end, (t) => {
      const { p, bow } = actor.body;
      if (t > SHOT.nocked + 0.02 && t < SHOT.loose - 0.02) {
        expect(p.arrow.distanceTo(p.nock), t.toFixed(2)).toBeLessThan(0.01);
        expect(beside(bow.at([0, bow.nock[1], 0.022]), p.arrow, bow.point), t.toFixed(2)).toBeLessThan(0.02);
        drawn = Math.max(drawn, p.nock.distanceTo(bow.at([0, bow.nock[1]])));
      }
      // It is gone the moment the string is let go, and the string is back at its rest at once.
      if (t > SHOT.loose + 0.02 && t < SHOT.loose + 0.55) expect(actor.now.arrow[1]).toBe(0);
      if (t > SHOT.loose + 0.05 && t < SHOT.end - 0.02) expect(Math.abs(actor.now.pull[0] - BRACE)).toBeLessThan(0.045);
    });
    expect(drawn).toBeCloseTo(FULL, 1);
  });

  it('is perfectly still before she lets go', () => {
    const { attack } = motionsOf('ice', 'queen');
    const at = (t) => ['sword', 'shield', 'hips', 'chest'].flatMap((c) => attack.at(t)[c]);
    const a = at(SHOT.drawn + 0.06);
    for (let t = SHOT.drawn + 0.06; t < SHOT.loose; t += 0.02) at(t).forEach((v, i) => expect(Math.abs(v - a[i]), t.toFixed(2)).toBeLessThan(0.004));
  });

  it('raises both hands over her head first', () => {
    let high = 0;
    play(actor, 'attack', SHOT.drawn, () => { const { p } = actor.body; high = Math.max(high, Math.min(p.hand_l.y, p.hand_r.y) - p.head.y); });
    expect(high).toBeGreaterThan(0.10);
  });

  it('points the arrow at what she shoots at, near and far, high and low', () => {
    for (const [far, high, back] of [[1.6, 1.0, 0.3], [1.6, 1.8, 0.3], [3.4, 1.35, 0], [7, 1.2, 0], [15, 1.5, 0]]) {
      const clip = shot({ far, high, back });
      const p = clip.at(SHOT.loose - 0.01);
      const way = p.shield.map((v, i) => v - p.sword[i]);
      const line = Math.atan2(way[0], way[2]);
      const goal = Math.atan2(-p.sword[0], far - p.sword[2]);
      expect(Math.abs(line - goal), `${far}`).toBeLessThan(0.06);
      expect(way[2]).toBeGreaterThan(0.7);
    }
  });

  it.each(['idle', 'walk'])('%s: the bow stays in her square and out of her gown', (action) => {
    const s = scaleOf('ice', 'queen');
    let n = 0;
    play(actor, action, 9, () => {
      if (n++ % 30) return;
      const { p, cloths } = actor.body;
      const box = new Box3().setFromPoints(corners(actor, /^(shield|limb|cord|nock|arrow)/));
      if (action === 'idle') expect(Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) * s).toBeLessThan(0.5);
      expect(box.min.y).toBeGreaterThan(-0.02);
      // The lower limb passes outside the gown all the way down.
      const gown = cloths.find((c) => c.name === 'gown').chains.flat().map((c) => c.now);
      const middle = p.pelvis;
      for (let k = 0; k <= 10; k++) {
        const at = p.shield.clone().lerp(p.cordfoot, k / 10);
        const away = at.clone().sub(middle).setY(0);
        const ring = gown.filter((g) => Math.abs(g.y - at.y) < 0.08 && g.clone().sub(middle).setY(0).angleTo(away) < 0.3);
        for (const g of ring) expect(away.length(), `${k}`).toBeGreaterThan(g.clone().sub(middle).setY(0).length() + 0.005);
      }
    });
  });
});

describe('the volcano queen', () => {
  let actor;
  beforeAll(async () => { actor = await load('volcano', 'queen'); });

  it.each(ACTIONS)('%s: the right hand never leaves the crossbow, and the left one really holds it when it helps', (action) => {
    const { body } = actor;
    const { ahead } = body.limbs.r;
    let helped = 0;
    play(actor, action, lasts('volcano', action), (t) => {
      expect(fist(body, 'r').distanceTo(body.p.weapon), t.toFixed(2)).toBeLessThan(0.02);
      if (actor.now.fore[0] < 1) return;
      helped++;
      const front = new Vector3().copy(ahead).multiplyScalar(FORE).applyQuaternion(body.q.weapon).add(body.p.weapon);
      expect(fist(body, 'l').distanceTo(front), t.toFixed(2)).toBeLessThan(0.02);
    });
    if (action === 'attack') expect(helped).toBeGreaterThan(8);
  });

  it('looses five to seven bolts, faster than one can count, and the loader moves with every one', () => {
    expect(BOLTS.length).toBeGreaterThanOrEqual(5);
    expect(BOLTS.length).toBeLessThanOrEqual(7);
    expect(BOLTS.at(-1) - BOLTS[0]).toBeLessThan(1);
    const { attack } = motionsOf('volcano', 'queen');
    expect(attack.events.filter((e) => e.type === 'bolt').map((e) => e.t)).toEqual(BOLTS);
    for (const t of BOLTS) {
      expect(attack.at(t - 0.005).slide[0]).toBeLessThan(0.1);
      expect(attack.at(t + 0.03).slide[0]).toBeGreaterThan(0.7);
    }
  });

  it('turns half round while she shoots, the weapon always on the target', () => {
    for (const [far, high, back] of [[1.6, 1.0, 0.3], [3.4, 1.35, 0], [9, 1.2, 0]]) {
      const clip = volley({ far, high, back });
      const { body } = actor;
      const turns = [];
      for (const t of BOLTS) {
        body.apply(clip.at(t - 0.01));
        const { ahead, along } = body.limbs.r;
        const own = (x, y) => new Vector3().copy(ahead).multiplyScalar(x).addScaledVector(along, y).applyQuaternion(body.q.weapon).add(body.p.weapon);
        const mouth = own(...MOUTH);
        const way = mouth.clone().sub(own(0, MOUTH[1])).normalize();
        const goal = new Vector3(0, high, far).sub(mouth).normalize();
        expect(way.angleTo(goal) * 180 / Math.PI, `${far} ${t}`).toBeLessThan(4);
        const across = body.p.upperarm_l.clone().sub(body.p.upperarm_r);
        turns.push(Math.atan2(-across.z, across.x));
      }
      expect(Math.abs(turns.at(-1) - turns[0]) * 180 / Math.PI).toBeGreaterThan(130);
    }
  });
});

it('neither queen carries a blade any more', async () => {
  for (const army of ['ice', 'volcano']) {
    const { body } = await load(army, 'queen', true);
    expect(body.kit.bladeLength).toBe(0);
    expect(Boolean(body.bow)).toBe(army === 'ice');
    expect(Boolean(body.bones.slide)).toBe(army === 'volcano');
  }
});
