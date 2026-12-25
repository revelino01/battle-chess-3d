// What tells king, queen and bishop apart from afar: a banner, a halo and a ring, each in its own place.
import { Box3, Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { ARMIES, ROSTER } from '../../src/pieces/roster.js';
import { KING, scaleOf } from '../../src/pieces/sizes.js';
import { Meteor, TIMES } from '../../src/pieces/meteor.js';
import { load, play } from './load.js';

/** The box round all that follows bones of this name, in the fighter's own metres. */
function box(actor, name) {
  const { mesh, group } = actor.body;
  group.updateMatrixWorld(true);
  mesh.skeleton.update();
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const ours = mesh.skeleton.bones.map((bone) => name.test(bone.name));
  const out = new Box3();
  const v = new Vector3();
  for (let i = 0; i < position.count; i++) {
    let weight = 0;
    for (let k = 0; k < 4; k++) if (ours[skinIndex.getComponent(i, k)]) weight += skinWeight.getComponent(i, k);
    if (weight > 0.5) out.expandByPoint(group.worldToLocal(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld)));
  }
  return out;
}

describe.each(ARMIES)('the %s royals', (army) => {
  let king, queen, bishop;
  beforeAll(async () => {
    [king, queen, bishop] = await Promise.all(['king', 'queen', 'bishop'].map((rank) => load(army, rank, true)));
    for (const actor of [king, queen, bishop]) play(actor, 'idle', 2, () => {});
  });

  it('carry their clue in different places: beside the head, round it, and on the other side', () => {
    const [banner, halo, ring] = [box(king, /^(banner|flag)/), box(queen, /^halo/), box(bishop, /^ring$/)];
    const middle = (b) => b.getCenter(new Vector3());
    expect(middle(banner).x).toBeGreaterThan(0.2);
    expect(Math.abs(middle(halo).x)).toBeLessThan(0.08);
    expect(middle(halo).z).toBeLessThan(-0.05);
    expect(middle(ring).x).toBeLessThan(-0.25);
    // They do not cover the face of their owner: the banner hangs behind his head, the ring floats above it.
    expect(banner.max.z).toBeLessThan(king.body.p.head.z);
    expect(ring.min.y).toBeGreaterThan(bishop.body.p.head.y);
  });

  it('keep it inside their own square, whatever they do on the spot', () => {
    for (const [actor, rank, name] of [[king, 'king', /^(banner|flag)/], [queen, 'queen', /^halo/], [bishop, 'bishop', /^ring$/]]) {
      let n = 0;
      play(actor, 'idle', 12, () => {
        if (n++ % 120) return;
        const { min, max } = box(actor, name);
        const s = scaleOf(army, rank);
        expect(Math.max(-min.x, max.x, -min.z, max.z) * s, rank).toBeLessThan(0.5);
        expect(max.y * s, rank).toBeLessThan(KING * 1.2);
      });
    }
  });

  it('the pole of the banner stays nearly upright, also in the blow and when he kneels', () => {
    for (const action of ['walk', 'attack', 'death']) {
      play(king, action, ROSTER.king.motions[action].end ?? 3, (t) => {
        const up = new Vector3(0, 1, 0).applyQuaternion(king.body.q.banner);
        expect(up.y, `${action} ${t.toFixed(2)}`).toBeGreaterThan(0.75);
      });
    }
  });

  it('the ring turns like a wheel and shows its face to the front', () => {
    const { along, ahead } = bishop.body.limbs.r;
    const face = along.clone().cross(ahead).normalize();
    const turns = [];
    play(bishop, 'idle', 6, () => {
      expect(Math.abs(face.clone().applyQuaternion(bishop.body.q.ring).z)).toBeGreaterThan(0.75);
      turns.push(new Quaternion().copy(bishop.body.q.ring));
    });
    expect(turns[0].angleTo(turns.at(-1))).toBeGreaterThan(0.3);
  });

  it('the bishop stoops, and the king and the queen do not', () => {
    for (const actor of [king, queen, bishop]) play(actor, 'idle', 1, () => {});
    const ahead = ({ body }) => body.p.head.z - body.p.pelvis.z;
    expect(ahead(bishop)).toBeGreaterThan(0.20);
    expect(ahead(king)).toBeLessThan(0.10);
    expect(ahead(queen)).toBeLessThan(0.10);
  });

  it('his ring leaves the staff, becomes the rim of a circle in the sky and comes home', () => {
    const meteor = new Meteor(army);
    const { body } = bishop;
    const { rise, breach, home, gone } = TIMES.full;
    play(bishop, 'idle', 1, () => {});
    const { ring } = body;
    const target = new Vector3(0, 0, 3);
    meteor.start({ target, way: new Vector3(1, 0, 1) });
    expect(meteor.show(rise[0], ring).at.distanceTo(ring.at)).toBeLessThan(1e-3);
    const away = meteor.show(breach, ring);
    expect(away.at.distanceTo(meteor.gate)).toBeLessThan(1e-3);
    expect(away.size).toBeGreaterThan(3);
    const back = meteor.show(home[1] - 1e-4, ring);
    expect(back.at.distanceTo(ring.at)).toBeLessThan(0.02);
    expect(back.size).toBeCloseTo(1, 1);
    expect(meteor.show(home[1], ring)).toBeNull();
    meteor.show(gone, ring);
    expect(meteor.group.visible).toBe(false);
    meteor.dispose();
  });
});
