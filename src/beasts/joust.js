// What a charging knight does to the arena: hoof beats, the blow, and the pawn that takes it.
import { standAt } from '../duel/choreography.js';
import { clamp01, mix, smooth } from '../duel/tracks.js';
import { SQUARE, V, Y, Z, about } from './rig.js';

const FLIGHT = { ahead: 9.4, side: 1.5, up: 2.6, spin: -3.4, gone: 0.62 };

/** Where a pawn that was hit is after `t` seconds, in metres along the blow: { ahead, side, up, spin, gone }. */
export function thrown(t, power = 1) {
  const k = Math.max(0, t);
  return {
    ahead: FLIGHT.ahead * power * k, side: FLIGHT.side * k, up: Math.max(-0.2, FLIGHT.up * k - 4.9 * k * k),
    spin: FLIGHT.spin * k * Math.min(1, 0.4 + k * 2), gone: clamp01((k - 0.10) / (FLIGHT.gone - 0.10)),
  };
}

export const ride = {
  beats(rig, act, from, to) {
    if (act !== 'move' || !rig.round) return [];
    const { events, length, middle } = rig.round;
    const turn = Math.floor(from / length) * length;
    return events.map((e) => ({ ...e, t: e.t + turn, at: V(e.x, 0, e.z).sub(middle) })).filter((e) => e.t <= to);
  },

  /** The pawn of the attack: it sees him come, raises its shield and is flung away. */
  strike(page, t) {
    const { pawnNow: pawn, plan, goal, rig, seen } = page;
    const after = t - plan.at.hit;
    const o = standAt(seen);
    const fear = smooth((t - plan.at.hit + 0.9) / 0.5);
    o.shield = [mix(o.shield[0], 0.36, fear), mix(o.shield[1], 1.22, fear), mix(o.shield[2], 0.27, fear)];
    o.hipsTurn = [0, o.hipsTurn[1], 0];
    o.chest = [o.chest[0] - 0.16 * fear, o.chest[1] * (1 - fear), 0];
    if (after > 0) {
      // Folded round the blow, arms and legs trailing.
      const k = smooth(after / 0.10);
      o.chest = [0.75 * k, 0.25 * k, 0];
      o.head = [0.6 * k, 0, 0];
      o.legs = [k, 0.20, 0.42, 0.62, -0.18, 0.30, 0.50];
      o.hands = [k, 0.52, 1.18, 0.62, -0.50, 1.28, 0.58];
    }
    const way = V(0, 0, 1).applyAxisAngle(Y, plan.heading + rig.group.rotation.y);
    const left = V(1, 0, 0).applyAxisAngle(Y, plan.heading + rig.group.rotation.y);
    const f = thrown(after, plan.fast ? 1.1 : 1);
    pawn.group.visible = f.gone < 1;
    if (!pawn.group.visible) return;
    pawn.group.position.copy(goal).addScaledVector(way, f.ahead / SQUARE).addScaledVector(left, -f.side / SQUARE);
    // It turns over about its middle.
    const facing = about(Y, plan.heading + rig.group.rotation.y + Math.PI);
    const turn = facing.clone().multiply(about(V(1, 0, 0), f.spin * 0.5)).multiply(about(Z, f.spin * 0.10));
    const middle = V(0, 1.0 / SQUARE, 0);
    pawn.group.quaternion.copy(turn);
    pawn.group.position.add(middle).sub(middle.clone().applyQuaternion(turn)).add(V(0, f.up / SQUARE, 0));
    pawn.fade(f.gone);
    pawn.apply(o);
  },

  effect(page, e) {
    const { effects, view, rig, choice, goal, act } = page;
    const warm = choice.army === 'volcano' ? 1 : 0.1;
    if (e.kind === 'hoof') {
      const at = rig.world(e.at);
      const hard = e.volume ** 2;
      if (hard > 0.2) {
        effects.cloud(at, Math.round(1 + 4 * hard), { speed: 0.8 * hard, size: 0.26, thick: 0.40 * hard, life: 0.8, wide: 0.03, warm });
        effects.burst(effects.sparks[choice.army], at, Math.round(7 * hard), 1.1 * hard, { size: 0.007, life: 0.35, gravity: 5, drag: 1.6 }, { up: 0.7, wide: 0.02 });
        effects.burst(effects.rubble[choice.army], at, Math.round(4 * hard), 1.0 * hard, { size: 0.010, life: 0.6, gravity: 7, drag: 0.8 }, { up: 0.9, wide: 0.02 });
        if (act === 'attack') view.shake = Math.max(view.shake, 0.004 * hard);
      }
    } else if (e.kind === 'land') {
      effects.cloud(rig.world(V(0, 0, 0.55)), 10, { speed: 1.2, size: 0.36, thick: 0.45, wide: 0.10, warm });
      view.shake = 0.010;
    } else if (e.kind === 'strike') {
      const at = goal.clone().setY(1.36 / SQUARE);
      const other = choice.target;
      effects.burst(effects.shards[other], at, 80, 3.4, { size: 0.030, life: 1.3, gravity: 6, drag: 0.9 }, { up: 0.5, wide: 0.05 });
      effects.burst(effects.sparks[choice.army], at, 80, 4.2, { size: 0.011, life: 0.6, gravity: 4, drag: 1.9, stretch: 0.8 }, { up: 0.45, wide: 0.04 });
      effects.burst(effects.sparks[other], at, 40, 3.0, { size: 0.010, life: 0.7, gravity: 4, drag: 1.8, stretch: 0.7 }, { up: 0.6, wide: 0.05 });
      effects.cloud(at, 14, { speed: 1.6, size: 0.55, thick: 0.45, life: 1.0, wide: 0.08, warm: other === 'volcano' ? 1 : 0.1 });
      effects.light(at.clone().add(V(0, 0.2, 0.3)), choice.army === 'volcano' ? 0xff8a40 : 0x9fd4ff, 3.5);
      view.shake = 0.045;
    }
  },
};
