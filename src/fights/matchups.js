// Fights that belong to one pair of pieces.
import { BLOWS, SECOND_DAGGER } from './stage.js';
import { easeOut, linear } from './timeline.js';

const DUEL_GAP = 2.2; // sword against raised shield

/** Pawn takes pawn: three clashes on the shields, then the thrust. About 5.5 s. */
export function pawnDuel(stage) {
  const { timeline, attacker, victim, camera, attackYaw, defendYaw } = stage;
  const size = attacker.scale;
  const gap = DUEL_GAP * size;
  stage.film({ centre: stage.before(gap * 0.5), arrive: 0.85, until: 4.7, orbit: 0.22 });

  // Close in.
  stage.turn(attacker, 0, 0.25, attackYaw);
  stage.walk(attacker, 0.05, 0.6, stage.before(gap), { rate: 1.1 });
  timeline.cue(0.12, () => victim.play('Walking_A', { loop: true, rate: 1.4 }));
  stage.turn(victim, 0.1, 0.55, defendYaw);

  // First clash: the attacker cuts, the defender blocks.
  stage.clash(attacker, 'diagonal', 1.05);
  timeline.cue(0.62, () => victim.play('Block', { rate: 1.2 }));
  timeline.cue(1.05, () => victim.play('Block_Hit', { fade: 0.04 }));
  stage.impact(1.05, { kind: 'spark', sound: 'clash', freeze: 0.06, point: () => stage.shieldOf(victim, attacker) });
  stage.move(victim, 1.05, 1.25, stage.before(-0.05), { ease: easeOut });

  // The defender answers.
  stage.clash(victim, 'horizontal', 1.95, { yaw: defendYaw });
  stage.move(victim, 1.68, 1.95, stage.before(0.05));
  timeline.cue(1.55, () => attacker.play('Block', { rate: 1.3 }));
  timeline.cue(1.95, () => attacker.play('Block_Hit', { fade: 0.04 }));
  stage.impact(1.95, { kind: 'spark', sound: 'clash', freeze: 0.06, point: () => stage.shieldOf(attacker, victim) });
  stage.move(attacker, 1.95, 2.15, stage.before(gap + 0.08), { ease: easeOut });

  // An overhead chop that breaks the guard.
  stage.clash(attacker, 'chop', 2.9);
  stage.move(attacker, 2.6, 2.9, stage.before(gap - 0.1));
  timeline.cue(2.45, () => victim.play('Block', { rate: 1.2 }));
  timeline.cue(2.9, () => victim.play('Hit_A', { fade: 0.05, rate: 0.85 }));
  stage.impact(2.9, { kind: 'spark', sound: 'clash', shake: 0.03, freeze: 0.08, point: () => stage.shieldOf(victim, attacker) });
  stage.move(victim, 2.9, 3.15, stage.before(-0.14), { ease: easeOut });

  // The thrust.
  const last = 3.75;
  timeline.tween(3.2, last, (k) => { camera.push = k; });
  stage.strike(attacker, 'stab', last);
  stage.move(attacker, last - 0.14, last + 0.02, stage.before(BLOWS.stab.reach * size - 0.14), { ease: easeOut });
  stage.impact(last, { sound: 'hit', shake: 0.035, freeze: 0.14, point: () => stage.wound(victim, attacker) });
  stage.fall(last, { sink: 0.9 });
  stage.settle(last + 0.95, 0.8);
}

/** Pawn takes queen: she looks away, it tiptoes up, she notices too late. */
export function pawnAmbush(stage) {
  const { timeline, attacker: pawn, victim: queen, camera, attackYaw, defendYaw } = stage;
  const reach = BLOWS.stab.reach * pawn.scale;
  const notices = 1.5;
  const stab = 2.0;
  stage.film({ centre: stage.before(reach * 0.5), arrive: 0.7, until: stab + 1.6, orbit: 0.2, halfHeight: 1.05, lookHeight: 0.68 });

  // The queen enjoys her applause, with her back to the trouble.
  stage.turn(queen, 0, 0.4, attackYaw + 0.35);
  timeline.cue(0.1, () => queen.play('Cheer', { rate: 0.9, fade: 0.2 }));

  // Two short dashes on tiptoe, freezing in between.
  stage.turn(pawn, 0, 0.25, attackYaw);
  const near = reach + 0.27; // the sword must not touch her yet
  const half = stage.before((stage.travel + near) / 2);
  const tiptoe = { clip: 'Walking_C', rate: 1.7, volume: 0.15 };
  stage.walk(pawn, 0.2, 0.65, half, tiptoe);
  stage.idle(pawn, 0.65, 0.1);
  stage.walk(pawn, 0.95, 1.4, stage.before(near), tiptoe);
  stage.idle(pawn, 1.4, 0.1);

  // She turns round just in time to see it.
  stage.startle(queen, notices);
  stage.idle(queen, notices, 0.12);
  stage.turn(queen, notices, stab - 0.12, defendYaw);
  timeline.tween(notices, stab, (k) => { camera.push = k; });

  stage.strike(pawn, 'stab', stab, { rate: 1.15 });
  stage.move(pawn, stab - 0.14, stab, stage.before(reach), { ease: easeOut });
  stage.impact(stab, { sound: 'hit', shake: 0.03, freeze: 0.22, point: () => stage.wound(queen, pawn) });

  // A long, theatrical death, forwards. The pawn backs off to give her the floor.
  const down = stage.fall(stab, { clip: 'Death_B', rate: 1.25, sink: 1.65 });
  stage.turn(pawn, stab + 0.4, stab + 0.7, attackYaw);
  stage.walk(pawn, stab + 0.4, stab + 0.85, stage.before(1.62), { clip: 'Walking_Backwards', rate: 1.6, volume: 0.2 });
  stage.idle(pawn, stab + 0.85);
  timeline.tween(stab + 0.4, down, (k) => { camera.push = 1 - k; });
  stage.settle(down + 0.45, 0.8);
}

/** Queen takes queen: parry, dodge, dodge, and a lunge with both daggers. */
export function daggerDuel(stage) {
  const { timeline, attacker, victim, camera, attackYaw, defendYaw } = stage;
  const close = BLOWS.daggers.reach * attacker.scale + 0.28; // blades meet, bodies do not
  const { stand, back } = stage.room(close);
  const arrive = stage.approach(stand, { longest: 0.9 });
  stage.brace(0.05, 0.45, back);
  const parry = Math.max(arrive + 0.2, 0.75);
  const answer = parry + 0.85;
  const press = answer + 0.75;
  const last = press + 0.62;
  stage.film({ centre: stage.before(stand * 0.5 - back * 0.5), arrive: 0.7, until: last + 0.6, orbit: 0.25, halfHeight: 0.98, lookHeight: 0.56 });

  // Both slash at once and the blades lock.
  stage.clash(attacker, 'daggers', parry);
  stage.clash(victim, 'daggers', parry, { yaw: defendYaw, swing: null });
  stage.impact(parry, { kind: 'spark', sound: 'clash', freeze: 0.06, point: () => stage.crossing(attacker, victim) });

  // The victim answers with one dagger, and the attacker is already gone.
  stage.strike(victim, 'daggerRight', answer, { yaw: defendYaw });
  stage.dodge(attacker, answer - 0.26, stage.before(stand + 0.42));
  // The second dagger follows through and is beaten aside.
  const second = answer + SECOND_DAGGER;
  stage.move(victim, answer + 0.05, second, stage.before(-back + 0.3));
  stage.say('swing', second - 0.12, { rate: 1.1 });
  stage.strike(attacker, 'daggers', second, { rate: 1.5, swing: null });
  stage.impact(second, { kind: 'spark', sound: 'clash', rate: 1.1, freeze: 0.05, point: () => stage.crossing(attacker, victim) });
  stage.stagger(victim, second, stage.before(0.05 - back), { rate: 1.4 });

  // The attacker presses, the victim springs back out of reach.
  stage.strike(attacker, 'daggerRight', press, { rate: 1.3 });
  stage.move(attacker, press - 0.3, press, stage.before(stand + 0.1));
  stage.dodge(victim, press - 0.24, stage.before(-0.35));

  // Landing off balance is one mistake too many.
  stage.strike(attacker, 'lunge', last, { rate: 1.1 });
  stage.idle(victim, press + 0.2);
  stage.move(attacker, last - 0.16, last + 0.02, stage.before(BLOWS.lunge.reach * attacker.scale - 0.35), { ease: easeOut });
  timeline.tween(press, last, (k) => { camera.push = k; });
  stage.turn(attacker, press, last, attackYaw);
  stage.impact(last, { sound: 'hit', shake: 0.035, freeze: 0.16, point: () => stage.wound(victim, attacker) });
  stage.fall(last, { sink: 0.85 });
  stage.settle(last + 0.95, 0.75);
}

/** Knight takes knight: a joust. One clashing pass, a turn, and a pass that ends it. */
export function joust(stage) {
  const { timeline, attacker, victim, camera, travel, attackYaw, defendYaw } = stage;
  const side = 0.27; // each passes the other on its sword side
  const half = travel / 2;
  const first = 1.1;
  const second = 2.45;
  const early = 0.16; // the swords meet just before the riders are level
  // Run down one lane past the middle, and pull up at `end`.
  const charge = (actor, from, level, until, end, lane) => {
    stage.walk(actor, from, level, stage.before(half, lane), { rate: 1.35, volume: 0.6 });
    stage.move(actor, level, until, stage.before(end, lane * 0.2), { ease: easeOut });
  };
  stage.clearance = 0.85;
  stage.film({ centre: stage.before(half), arrive: 0.7, until: second + 0.9, orbit: 0.3, halfWidth: 1.6, halfHeight: 1, lookHeight: 0.5 });

  // Face each other and charge.
  stage.turn(attacker, 0, 0.3, attackYaw);
  stage.turn(victim, 0.05, 0.35, defendYaw);
  for (const actor of [attacker, victim]) timeline.cue(0, () => actor.play('Block', { rate: 1.6 }));
  charge(attacker, 0.45, first, 1.5, 0.12, -side);
  charge(victim, 0.45, first, 1.5, travel - 0.12, side);
  stage.strike(attacker, 'horizontal', first - early);
  stage.strike(victim, 'horizontal', first - early, { yaw: defendYaw, swing: null });
  stage.impact(first - early, { kind: 'spark', sound: 'clash', freeze: 0.1, shake: 0.03, point: () => stage.crossing(attacker, victim) });

  // Wheel round.
  stage.turn(attacker, 1.45, 1.8, defendYaw);
  stage.turn(victim, 1.45, 1.8, attackYaw);
  stage.idle(attacker, 1.5, 0.15);
  stage.idle(victim, 1.5, 0.15);

  // The second pass: one clean cut, and both stop with their backs to each other.
  charge(attacker, 1.85, second, 2.85, half + 0.6, side);
  charge(victim, 1.85, second, 2.85, half - 0.5, -side);
  stage.strike(attacker, 'diagonal', second - early, { yaw: defendYaw });
  stage.strike(victim, 'horizontal', second + 0.02, { yaw: attackYaw, swing: null });
  timeline.tween(second - 0.4, second, (k) => { camera.push = k; });
  stage.impact(second - early, { sound: 'hit', shake: 0.035, freeze: 0.2, point: () => stage.wound(victim, attacker) });
  stage.idle(attacker, 2.85, 0.2);
  const down = stage.fall(3.0, { clip: 'Death_B', from: 0.85, rate: 1.5, sink: 1.0 });
  timeline.tween(second + 0.2, down, (k) => { camera.push = 1 - k; });
  stage.settle(down + 0.35, 0.95, { clip: 'Running_A' });
}

/** Pawn takes a knight, bishop or rook: block the big blow, shield in the face, then chop. */
export function shieldBash(stage) {
  const { timeline, attacker: pawn, victim, attackYaw, defendYaw } = stage;
  const { blow, gap } = stage.answer(0.36);
  const { stand, back } = stage.room(gap);
  const block = Math.max(1.0, stage.approach(stand) + 0.35);
  const bash = block + 0.75;
  const chop = bash + 0.9;
  stage.film({ centre: stage.before(stand * 0.5), until: chop + 0.5, orbit: 0.18, halfHeight: 0.98, lookHeight: 0.52 });
  stage.brace(0.1, 0.5, back);

  // The big one swings first. The little one hides behind its shield.
  timeline.cue(block - 0.42, () => pawn.play('Block', { rate: 1.3 }));
  stage.clash(victim, blow, block, { yaw: defendYaw });
  timeline.cue(block, () => pawn.play('Block_Hit', { fade: 0.04 }));
  stage.impact(block, { kind: 'spark', sound: 'clash', freeze: 0.06, shake: 0.03, point: () => stage.shieldOf(pawn, victim) });
  stage.move(pawn, block, block + 0.2, stage.before(stand + 0.1), { ease: easeOut });

  // Shield first, straight into the opening.
  const near = BLOWS.bash.reach * pawn.scale;
  stage.strike(pawn, 'bash', bash, { yaw: attackYaw });
  stage.move(pawn, bash - 0.25, bash, stage.before(near - back), { ease: (x) => x * x });
  stage.impact(bash, { sound: 'clash', rate: 0.75, freeze: 0.08, shake: 0.03, point: () => stage.wound(victim, pawn) });
  stage.stagger(victim, bash, stage.before(-0.38), { rate: 1.3 });
  stage.guard(victim, bash + 0.45);
  stage.move(pawn, bash + 0.08, bash + 0.35, stage.before(0.75), { ease: easeOut });

  // One hop, one chop.
  stage.strike(pawn, 'chop', chop);
  stage.move(pawn, chop - 0.36, chop, stage.before(BLOWS.chop.reach * pawn.scale - 0.36), { hop: 0.42 });
  stage.impact(chop, { sound: 'hit', freeze: 0.14, shake: 0.03, point: () => stage.wound(victim, pawn) });
  stage.fall(chop, { sink: 0.85 });
  stage.settle(chop + 0.95, 0.75);
}
