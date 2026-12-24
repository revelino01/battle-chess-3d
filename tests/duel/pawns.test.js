import { readdirSync, statSync } from 'node:fs';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONTACTS, FINAL, poseAt } from '../../src/duel/choreography.js';
import { Duel } from '../../src/duel/duel.js';
import { ARMIES, FOLDER, load, open } from './load.js';

describe('model files', () => {
  it('stay inside the budget', () => {
    const sizes = readdirSync(FOLDER).map((name) => statSync(`${FOLDER}/${name}`).size);
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThan(8 * 1024 * 1024);
    for (const army of ARMIES) {
      const { json } = open(army);
      const triangles = json.meshes.flatMap((m) => m.primitives).reduce((sum, p) => sum + json.accessors[p.indices].count / 3, 0);
      expect(triangles).toBeGreaterThan(10000);
      expect(triangles).toBeLessThan(30000);
    }
  });

  it('share one skeleton', () => {
    const [ice, volcano] = ARMIES.map((army) => {
      const { json } = open(army);
      return json.skins[0].joints.map((i) => json.nodes[i].name).filter((n) => !n.startsWith('cape')).sort();
    });
    expect(ice).toEqual(volcano);
  });
});

describe.each(ARMIES)('when %s wins', (winner) => {
  let duel;
  beforeAll(async () => {
    const [ice, volcano] = await Promise.all(ARMIES.map(load));
    duel = new Duel({ ice, volcano });
    duel.setWinner(winner);
  });

  it('every blow really touches', () => {
    for (const contact of CONTACTS) expect(duel.missBy(contact), `at ${contact.t}`).toBeLessThan(0.02);
  });

  it('a standing foot does not slide or leave the ground', () => {
    for (const role of ['victor', 'fallen']) {
      const pawn = duel[role];
      const last = {};
      for (let t = 0; t < 5.9; t += 1 / 60) {
        duel.poseTo(t);
        const pose = poseAt(role, t);
        for (const [s, side] of [['l', 'left'], ['r', 'right']]) {
          const at = pawn.p[`ball_${s}`].clone();
          if (!pose[side].moving && last[s]) {
            expect(at.distanceTo(last[s]), `${role} ${side} ${t.toFixed(2)}`).toBeLessThan(0.006);
          }
          last[s] = pose[side].moving ? null : at;
        }
      }
    }
  });

  it('weapons stay in the hands until the fall', () => {
    for (const pawn of [duel.victor, duel.fallen]) {
      const gap = () => ['r', 'l'].map((s) => pawn.p[s === 'r' ? 'weapon' : 'shield'].distanceTo(pawn.p[`hand_${s}`]));
      duel.poseTo(0);
      const start = gap();
      for (let t = 0; t < 6.3; t += 0.05) {
        duel.poseTo(t);
        gap().forEach((g, i) => expect(g).toBeCloseTo(start[i], 3));
      }
    }
  });

  it('nobody sinks into the floor', () => {
    for (let t = 0; t < 8.2; t += 0.1) {
      duel.poseTo(t);
      for (const pawn of [duel.victor, duel.fallen]) {
        for (const bone of ['head', 'pelvis', 'hand_l', 'hand_r', 'foot_l', 'foot_r']) expect(pawn.p[bone].y, `${bone} ${t.toFixed(1)}`).toBeGreaterThan(0.02);
        const tip = pawn.blade(1);
        expect(tip.y, `blade ${t.toFixed(1)}`).toBeGreaterThan(-0.01);
      }
    }
  });

  it('the last blow meets the chest and the loser ends on the ground', () => {
    duel.poseTo(FINAL);
    expect(duel.victor.blade(1).distanceTo(duel.fallen.chest())).toBeLessThan(0.08);
    duel.poseTo(8.2);
    const lie = (name) => new Vector3().copy(duel.fallen.p[name]).y;
    expect(lie('head')).toBeLessThan(0.45);
    expect(lie('pelvis')).toBeLessThan(0.3);
    expect(duel.victor.p.head.y).toBeGreaterThan(1.4);
  });
});
