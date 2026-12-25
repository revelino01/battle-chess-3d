// What each kind of piece can do. The page and the tests only use this list.
import { DOOM, Flight, cruising, dying, resting } from './flight.js';
import { Rook } from './rook.js';
import { Charge, FALL, Round, falling, show, standing } from './charge.js';
import { Knight } from './knight.js';
import { ride } from './joust.js';
import { V } from './rig.js';

export const ACTS = {
  rook: {
    make: (army, model) => new Rook(army, model),
    low: 3.5, // the tower itself neither freezes nor burns
    move: 'Fly',
    over: true, // passes over pieces in between
    idle: (rig, t) => rig.pose(resting(t)),
    go: (rig, t) => rig.pose(cruising(rig, t)),
    die: (rig, t) => dying(rig, t),
    dying: DOOM,
    plan: (rig, dx, dz, options) => new Flight(rig, dx, dz, options),
    show: (rig, plan, t, idle) => rig.pose(plan.state(t, idle)),
    /** What the camera must keep in the picture, in metres. */
    points(rig) {
      const { p, q } = rig;
      const out = [rig.end('head'), p.head, p.pelvis, p[rig.tails[Math.floor(rig.tails.length / 2)]]];
      for (const s of ['l', 'r']) for (const [, b] of rig.fingers[s].slice(0, 2)) out.push(rig.end(b));
      for (const [x, y] of [[1, 0], [-1, 0], [1, 2.8], [-1, 2.8]]) for (const z of [-1, 1]) out.push(V(x * 0.85, y, z * 0.6).applyQuaternion(q.tower).add(p.tower));
      return out.map((v) => v.clone());
    },
    middle: 1.62, // height of the middle of the piece, metres
    size: 3.9,
    air: 2.5, // how much higher it is when it moves
    roam: 1.75, // how much more room it needs then
    face: (rig) => rig.on('head', rig.rest.head.clone().add(V(0, 0, 0.12))),
    sounds: {
      stir: [['step', { volume: 0.4, rate: 0.6 }]], roar: [['blast', { volume: 0.35, rate: 0.55 }], ['magic', { volume: 0.2, rate: 0.5 }]],
      loose: [['heavy', { volume: 0.6, rate: 0.6 }]], beat: [['swing', { volume: 0.8, rate: 0.42 }]], release: [['swing', { volume: 1, rate: 0.6 }]],
      impact: [['heavy', { volume: 1, rate: 0.62 }], ['blast', { volume: 0.9, rate: 0.7 }], ['fall', { volume: 1, rate: 0.7 }]],
      claws: [['clash', { volume: 0.35, rate: 0.6 }], ['step', { volume: 0.8, rate: 0.6 }]], coil: [['step', { volume: 0.4, rate: 0.7 }]],
    },
  },
  knight: {
    make: (army, model) => new Knight(army, model),
    move: 'Ride',
    standing,
    idle: (rig, t) => rig.pose(standing(rig, t)),
    go: (rig, t) => {
      rig.round ??= new Round(rig);
      rig.round.show(t);
    },
    die: (rig, t) => falling(rig, t),
    dying: FALL,
    plan: (rig, dx, dz, options) => new Charge(rig, dx, dz, options),
    show,
    points(rig) {
      const { p } = rig;
      return [rig.end('head').add(V(0, 0.22, 0)), rig.end('skull'), p.rump, p.dock_5, p.hoof_l, p.hoof_r, p.hoofh_l, p.hoofh_r, rig.tip(), p.trunk].map((v) => v.clone());
    },
    middle: 1.45,
    size: 3.5,
    roam: 2.0,
    face: (rig) => rig.on('head', rig.rest.head.clone().add(V(0, 0.08, 0.10))),
    sounds: {
      hoof: [['step', { volume: 0.9, rate: 0.72 }]], land: [['heavy', { volume: 0.4, rate: 0.9 }], ['step', { volume: 1, rate: 0.6 }]],
      snort: [['swing', { volume: 0.5, rate: 0.5 }]], lower: [['swing', { volume: 0.5, rate: 0.75 }]],
      strike: [['clash', { volume: 1, rate: 0.75 }], ['heavy', { volume: 1, rate: 0.85 }], ['blast', { volume: 0.5, rate: 1 }]],
    },
    ...ride,
  },
};
