// How tall everybody is. The king sets the measure; crowns, hoods, riders and dragons' heads
// count, but banners, haloes, weapons and wings do not. docs/DESIGN.md has the same table.

/** The king on the board, in squares. */
export const KING = 1.41;

/** Height of each piece, as a share of the king's. */
export const SHARE = { king: 1, queen: 0.94, rook: 0.90, knight: 0.88, bishop: 0.82, pawn: 0.65 };

/** How tall the models stand at rest, in their own metres. tests/fights/sizes.test.js measures them. */
export const STANDING = {
  ice: { king: 2.153, queen: 2.115, rook: 3.427, knight: 2.555, bishop: 2.207, pawn: 1.944 },
  volcano: { king: 2.148, queen: 2.173, rook: 3.180, knight: 2.603, bishop: 2.268, pawn: 1.930 },
};

/** Squares for each metre of the model. */
export const scaleOf = (army, rank) => (KING * SHARE[rank]) / STANDING[army][rank];

/** The arena shows everybody larger, in the same proportions: a king is 2.43 metres tall there. */
export const ARENA = 1.725;
