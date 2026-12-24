import { daggerDuel, joust, pawnAmbush, pawnDuel, shieldBash } from './matchups.js';
import { batOffBoard, evadeAndStrike, leapAttack, liftAndDrop, royalExecution } from './signatures.js';
import { singleBlow } from './singleBlow.js';

/** Attacker, then victim. */
const MATCHUPS = {
  p: { p: pawnDuel, q: pawnAmbush, n: shieldBash, b: shieldBash, r: shieldBash },
  q: { q: daggerDuel },
  n: { n: joust },
};

const SIGNATURES = { k: royalExecution, q: evadeAndStrike, r: batOffBoard, b: liftAndDrop, n: leapAttack };

/** The scene for a capture. Fast mode and plain shapes always get the short one. */
export function chooseFight(attacker, victim, fast) {
  if (fast || !attacker.character || !victim.character) return singleBlow;
  return MATCHUPS[attacker.type]?.[victim.type] ?? SIGNATURES[attacker.type] ?? singleBlow;
}
