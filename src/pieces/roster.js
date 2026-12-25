// Who there is, and how their clothes and weapons behave.
import bishop from './motions/bishop.js';
import crossbow from './motions/crossbow.js';
import king from './motions/king.js';
import longbow from './motions/longbow.js';
import pawn from './motions/pawn.js';

export const ARMIES = ['ice', 'volcano'];
/** From the shoulders of the crowd: king, queen, bishop, pawn. */
export const RANKS = ['king', 'queen', 'bishop', 'pawn'];

const ROBE = [
  ['thigh_l', 'calf_l', 0.128], ['thigh_r', 'calf_r', 0.128], ['calf_l', 'foot_l', 0.118], ['calf_r', 'foot_r', 0.118], ['foot_l', 'ball_l', 0.075], ['foot_r', 'ball_r', 0.075],
];
/** A narrower cut, for a robe that reaches the ground. */
const LONG = ROBE.map(([from, to, radius]) => [from, to, radius - 0.016]);
/** Under a gown the legs need room, so that no knee shows through between two bones. */
const GOWN = [
  ['thigh_l', 'calf_l', 0.122], ['thigh_r', 'calf_r', 0.122], ['calf_l', 'foot_l', 0.110], ['calf_r', 'foot_r', 0.110], ['foot_l', 'ball_l', 0.110], ['foot_r', 'ball_r', 0.110],
];
/** A veil lies over the collar and the gown. */
const VEIL = [['pelvis', 'spine_03', 0.215], ['spine_03', 'neck_01', 0.240], ['neck_01', 'head', 0.150]];
/** The banner of a king hangs behind his shoulder and head. */
const FLAG = [['spine_03', 'neck_01', 0.240], ['neck_01', 'head', 0.170]];
const BACK = (legs) => [
  ['pelvis', 'spine_03', 0.205], ['spine_03', 'neck_01', 0.185], ['thigh_l', 'calf_l', legs], ['thigh_r', 'calf_r', legs], ['calf_l', 'foot_l', legs], ['calf_r', 'foot_r', legs],
];

export const ROSTER = {
  king: {
    motions: king,
    kit: { bladeLength: 1.16, cloth: { skirt: { dense: true, bodies: ROBE, wind: 0.3, pull: 0.1, memory: 0.05 }, cape: { dense: true, bodies: BACK(0.190), wind: 0.4, pull: 0.3, memory: 0.030 }, flag: { bodies: FLAG, wind: 0.7, pull: 0.5, memory: 0.05 } } },
  },
  queen: {
    motions: { ice: longbow, volcano: crossbow },
    kit: {
      offHand: 'blade', bladeLength: 0, // she shoots
      cloth: { gown: { dense: true, round: 0.10, floor: 0.045, bodies: GOWN, wind: 0.25, pull: 0.1, memory: 0.030, drag: 0.955 }, veil: { bodies: VEIL, wind: 0.4, pull: 0.3, memory: 0.11, drag: 0.93 } },
    },
  },
  bishop: {
    motions: bishop,
    kit: { bladeLength: 0.72, cloth: { robe: { dense: true, round: 0.10, bodies: LONG, wind: 0.25, pull: 0.1, memory: 0.085 } } },
  },
  pawn: { motions: pawn, kit: {} },
};

/** How a piece moves; the two queens have different weapons, and the two kings different blows. */
export const motionsOf = (army, rank) => ROSTER[rank].motions[army] ?? ROSTER[rank].motions;

/** Where a model lives, from the site's base folder. */
export function fileOf(army, rank, light) {
  if (rank === 'pawn' && !light) return `assets/duel/${army}.glb`;
  return `assets/pieces/${army}-${rank}${light ? '-light' : ''}.glb`;
}
