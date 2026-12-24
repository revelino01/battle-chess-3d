// Who there is, how tall they stand, and how their clothes and weapons behave.
import bishop from './motions/bishop.js';
import king from './motions/king.js';
import pawn from './motions/pawn.js';
import queen from './motions/queen.js';

export const ARMIES = ['ice', 'volcano'];
/** From the shoulders of the crowd: king, queen, bishop, pawn. */
export const RANKS = ['king', 'queen', 'bishop', 'pawn'];

const ROBE = [
  ['thigh_l', 'calf_l', 0.128], ['thigh_r', 'calf_r', 0.128], ['calf_l', 'foot_l', 0.118], ['calf_r', 'foot_r', 0.118], ['foot_l', 'ball_l', 0.075], ['foot_r', 'ball_r', 0.075],
];
/** A narrower cut, for a robe that reaches the ground. */
const LONG = ROBE.map(([from, to, radius]) => [from, to, radius - 0.016]);
const BACK = (legs) => [
  ['pelvis', 'spine_03', 0.205], ['spine_03', 'neck_01', 0.185], ['thigh_l', 'calf_l', legs], ['thigh_r', 'calf_r', legs], ['calf_l', 'foot_l', legs], ['calf_r', 'foot_r', legs],
];

export const ROSTER = {
  king: {
    scale: 1.13, motions: king,
    kit: { bladeLength: 1.16, cloth: { skirt: { dense: true, bodies: ROBE, wind: 0.3, pull: 0.1, memory: 0.05 }, cape: { dense: true, bodies: BACK(0.175), wind: 0.5, pull: 0.4, memory: 0.012 } } },
  },
  queen: {
    scale: 1.06, motions: queen,
    kit: { offHand: 'blade', bladeLength: 0.50, cloth: { skirt: { dense: true, bodies: ROBE, wind: 0.4, pull: 0.2, memory: 0.035 } } },
  },
  bishop: {
    scale: 1.02, motions: bishop,
    kit: { bladeLength: 0.84, cloth: { robe: { dense: true, bodies: LONG, wind: 0.25, pull: 0.1, memory: 0.045 } } },
  },
  pawn: { scale: 0.96, motions: pawn, kit: {} },
};

/** Where a model lives, from the site's base folder. */
export function fileOf(army, rank, light) {
  if (rank === 'pawn' && !light) return `assets/duel/${army}.glb`;
  return `assets/pieces/${army}-${rank}${light ? '-light' : ''}.glb`;
}
