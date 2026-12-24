// How each piece fights everyone it has no special match with.
import { Vector3 } from 'three';
import { BLOWS, SECOND_DAGGER } from './stage.js';
import { easeOut, linear } from './timeline.js';

const PIECE_HEIGHT = 1.7; // a flying body clears the tallest piece
const RIM = 5; // past the edge of the board

const hasShield = ({ type }) => type === 'p' || type === 'n';

/** King: lets the victim strike, turns it aside, and answers with one blow. */
export function royalExecution(stage) {
  const { timeline, attacker: king, victim, camera, defendYaw } = stage;
  const { stand, back } = stage.room(1.32); // his blade needs room to sweep past
  const parry = 1.3;
  const blow = 2.7;
  stage.film({ centre: stage.before(stand * 0.5), arrive: 0.8, until: blow + 0.7, orbit: 0.16, halfHeight: 1.05, lookHeight: 0.6 });

  // He draws himself up and waits.
  stage.approach(stand, { clip: 'Walking_A', rate: 0.9 });
  timeline.cue(0.4, () => king.play('2H_Melee_Idle', { loop: true, fade: 0.3, rate: 0.6 }));
  stage.brace(0.1, 0.55, back);

  // The victim rushes in, and is swept aside.
  const { blow: rush, gap } = stage.answer(0.3);
  stage.strike(king, 'heavySlice', parry, { rate: 0.9 });
  stage.move(victim, parry - 0.3, parry, stage.before(Math.min(-back, stand - gap)));
  stage.clash(victim, rush, parry, { yaw: defendYaw, swing: null });
  stage.impact(parry, { kind: 'spark', sound: 'clash', freeze: 0.1, shake: 0.03, point: () => stage.crossing(king, victim) });
  stage.stagger(victim, parry + 0.12, stage.before(-back - 0.12), { rate: 0.8 });

  stage.guard(victim, parry + 0.85);

  // No hurry at all.
  const near = Math.min(stand, BLOWS.heavyChop.reach * king.scale - back);
  stage.strike(king, 'heavyChop', blow, { rate: 0.62, fade: 0.3 });
  stage.move(king, blow - 0.35, blow, stage.before(near), { ease: (x) => x * x });
  timeline.tween(parry + 0.4, blow, (k) => { camera.push = k; });
  stage.impact(blow, { sound: 'heavy', shake: 0.07, freeze: 0.2, point: () => stage.wound(victim, king) });
  timeline.cue(blow, () => stage.effects.shockwave('dust', victim.position.clone(), { size: 0.7 }));
  stage.fall(blow, { sink: 1.0 });
  stage.settle(blow + 1.05, 0.9);
}

/** Queen: lets the blow miss, then steps in with one dagger after the other. */
export function evadeAndStrike(stage) {
  const { timeline, attacker: queen, victim, camera, attackYaw, defendYaw } = stage;
  const { blow, gap } = stage.answer(0);
  const { stand, back } = stage.room(gap);
  const miss = Math.max(0.95, stage.approach(stand, { longest: 0.9 }) + 0.3);
  const cut = miss + 0.8;
  const last = cut + SECOND_DAGGER;
  stage.film({ centre: stage.before(stand * 0.5 + 0.1), until: last + 0.6, orbit: 0.2, halfHeight: 0.98, lookHeight: 0.56 });
  stage.brace(0.1, 0.5, back);

  // She is not there any more.
  stage.strike(victim, blow, miss, { yaw: defendYaw });
  stage.dodge(queen, miss - 0.27, stage.before(stand + 0.6));
  stage.guard(victim, miss + 0.35);
  stage.turn(victim, miss + 0.2, miss + 0.45, defendYaw);

  // Right, left.
  stage.strike(queen, 'daggerRight', cut);
  stage.move(queen, cut - 0.3, cut - 0.02, stage.before(BLOWS.daggerRight.reach * queen.scale - back), { ease: easeOut });
  stage.impact(cut, { sound: 'hit', freeze: 0.05, volume: 0.8, rate: 1.15, point: () => stage.wound(victim, queen) });
  timeline.cue(cut, () => victim.play('Hit_A', { fade: 0.04 }));
  stage.say('swing', last - 0.12);
  stage.turn(queen, cut + 0.1, last, attackYaw - 0.22);
  timeline.tween(cut - 0.3, last, (k) => { camera.push = k; });
  stage.impact(last, { sound: 'hit', freeze: 0.14, shake: 0.03, point: () => stage.wound(victim, queen) });
  stage.fall(last, { sink: 0.85 });
  stage.settle(last + 0.95, 0.75);
}

/** Rook: winds up a full spin and bats the victim clean off the board. */
export function batOffBoard(stage) {
  const { timeline, attacker: rook, victim, effects } = stage;
  const { stand, back } = stage.room(1.4); // the first time round must miss
  const arrive = stage.approach(stand);
  const near = BLOWS.spin.reach * rook.scale - back;
  const hit = arrive - 0.1 + BLOWS.spin.contact;
  stage.film({ centre: stage.before(stand * 0.5), until: hit + 1.2, orbit: 0.14, halfHeight: 1.05, lookHeight: 0.6 });
  stage.brace(0.1, 0.5, back);

  stage.strike(rook, 'spin', hit);
  stage.say('swing', hit - 0.62, { rate: 0.8, volume: 0.8 });
  stage.move(rook, hit - 0.42, hit, stage.before(near), { ease: linear });
  if (hasShield(victim)) timeline.cue(hit - 0.7, () => victim.play('Block', { rate: 1.3 }));

  stage.impact(hit, { sound: 'heavy', shake: 0.09, freeze: 0.22, point: () => stage.wound(victim, rook) });
  timeline.cue(hit, () => effects.shockwave('dust', victim.position.clone(), { size: 0.8 }));
  const gone = launch(stage, hit);
  stage.settle(gone - 0.1, 0.8);
}

/** Sends the victim up, over the other pieces and past the edge. Returns when it is gone. */
function launch(stage, at) {
  const { victim, timeline, camera, forward } = stage;
  // Away from the viewer, so that it shrinks into the distance instead of filling the screen.
  const direction = forward.clone().multiplyScalar(0.55).addScaledVector(camera.side, -0.85).normalize();
  const start = victim.home.position;
  const distance = Math.min(...['x', 'z'].map((axis) => {
    const speed = direction[axis];
    return Math.abs(speed) < 1e-3 ? Infinity : (Math.sign(speed) * RIM - start[axis]) / speed;
  }));
  const time = 0.75 + distance * 0.05;
  const end = at + time + 0.3;
  const peak = PIECE_HEIGHT * Math.max(1, distance / 3.4);
  victim.pivot = victim.scale * 0.9;
  timeline.cue(at, () => {
    victim.play('Hit_B', { fade: 0.04, rate: 0.4 });
    victim.tipAxis.crossVectors(new Vector3(0, 1, 0), direction);
  });
  let from;
  timeline.tween(at, end, (k) => {
    from ??= victim.position.clone();
    const t = (k * (end - at)) / time; // 1 at the rim, then it drops out of sight
    victim.position.copy(from).addScaledVector(direction, distance * t);
    victim.position.y = from.y + 4 * peak * t * (1 - t);
    victim.tip = t * 9;
    victim.size = 1 - 0.6 * Math.max(0, t - 1) / (end - at) * time;
  }, linear);
  timeline.tween(at, at + time, (k) => {
    camera.drift.copy(direction).multiplyScalar(distance * 0.3 * k).setY(1.1 * k);
  });
  // Come back to the rook once the victim is out of the picture.
  timeline.tween(at + time, end + 0.5, (k) => { camera.watched[1].weight = 1 - k; });
  stage.say('fall', end - 0.05, { volume: 0.6 });
  return end;
}

/** Bishop: lifts the victim into the air on a pillar of light, and lets go. */
export function liftAndDrop(stage) {
  const { timeline, attacker: bishop, victim, camera, effects } = stage;
  const { stand, back } = stage.room(BLOWS.spell.reach * bishop.scale);
  const cast = stage.approach(stand, { longest: 0.9 }) + 0.1;
  const lift = cast + 0.4;
  const drop = lift + 1.15;
  const land = drop + 0.24;
  const height = 1.05;
  stage.film({ centre: stage.before(stand * 0.5), until: land + 0.7, orbit: 0.18, halfWidth: stand * 0.5 + 0.7, halfHeight: 1.1, lookHeight: 0.75 });
  stage.brace(0.1, 0.5, back);

  // The staff goes up, and so does the victim.
  timeline.cue(cast, () => bishop.play('Spellcast_Raise', { fade: 0.12 }));
  stage.say('magic', cast + 0.25);
  stage.impact(lift, { kind: 'magic', shake: 0, point: () => bishop.character.weaponPoint(1) });
  timeline.cue(lift - 0.1, () => effects.swirl(() => victim.position.clone(), { life: land - lift + 0.1 }));
  timeline.cue(lift, () => {
    effects.shockwave('magic', victim.home.position.clone(), { size: 0.7, life: 0.5 });
    victim.play('Jump_Idle', { loop: true, fade: 0.2, rate: 2.2 });
  });
  victim.pivot = victim.scale * 0.9;
  timeline.tween(lift, lift + 0.75, (k) => { victim.position.y = victim.home.position.y + height * k; });
  timeline.tween(lift, drop, (k) => { victim.tip = 0.35 * k + 0.12 * Math.sin(k * 9); }, linear);
  timeline.tween(lift + 0.2, land, (k) => { camera.push = 0.5 * k; });

  // Down comes the staff.
  const slam = 1.55;
  timeline.cue(land - (slam - 1.3), () => bishop.play('Spellcast_Long', { from: 1.3, fade: 0.1 }));
  stage.say('swing', drop, { rate: 0.8 });
  timeline.tween(drop, land, (k) => { victim.position.y = victim.home.position.y + height * (1 - k); }, (x) => x * x);
  timeline.tween(drop, land, (k) => { victim.tip = 0.35 * (1 - k); });
  timeline.cue(drop, () => victim.play('Death_A', { fade: 0.1, rate: 2 }));
  stage.impact(land, { kind: 'magic', sound: 'blast', shake: 0.07, freeze: 0.12, point: () => stage.chest(victim).setY(0.15) });
  timeline.cue(land, () => effects.shockwave('magic', victim.home.position.clone(), { size: 1.1, life: 0.5 }));
  stage.say('fall', land + 0.02);
  timeline.tween(drop, land + 0.3, (k) => { camera.follow = k; });
  stage.stretchOut(drop, land);
  stage.sink(land + 0.55);
  stage.settle(land + 0.7, 0.9);
}

/** Knight: crouches, jumps over everything, and comes down sword first. */
export function leapAttack(stage) {
  const { timeline, attacker: knight, victim, camera, effects, attackYaw, defendYaw } = stage;
  const gap = BLOWS.chop.reach * knight.scale;
  const jump = 0.6;
  const land = 1.4;
  stage.film({ centre: stage.before(gap), arrive: 0.65, until: land + 0.9, orbit: 0.2, halfHeight: 1.1, lookHeight: 0.7 });

  stage.turn(knight, 0, 0.3, attackYaw);
  timeline.cue(0.25, () => knight.play('Jump_Start', { fade: 0.1 }));
  stage.say('step', jump, { volume: 0.8 });
  stage.move(knight, jump, land, stage.before(gap), { ease: linear, hop: 1.5 });
  stage.strike(knight, 'chop', land, { fade: 0.15 });

  // The victim has time to look up, and to give a little ground.
  stage.turn(victim, 0.3, 0.65, defendYaw);
  stage.startle(victim, jump + 0.1);
  if (hasShield(victim)) timeline.cue(0.8, () => victim.play('Block', { rate: 1.1 }));
  else stage.stagger(victim, land - 0.45, stage.before(-0.08), { rate: 1.6 });
  timeline.tween(jump, land, (k) => { camera.push = k; });

  stage.impact(land, { sound: 'heavy', shake: 0.08, freeze: 0.16, point: () => stage.wound(victim, knight) });
  timeline.cue(land, () => effects.shockwave('dust', stage.before(gap * 0.45), { size: 1.25, life: 0.5 }));
  stage.fall(land, { rate: 1.15, sink: 1.0 });
  // A moment to enjoy it.
  stage.turn(knight, land + 0.35, land + 0.6, attackYaw);
  stage.idle(knight, land + 0.6, 0.25);
  stage.settle(land + 1.15, 0.8);
}
