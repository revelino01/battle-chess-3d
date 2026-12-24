import { Vector3 } from 'three';
import { easeOut, linear, smooth } from './timeline.js';

// Measured from the weapon paths in the clips (seconds into the clip, and
// lengths in model units before scaling).
//   contact: when the weapon meets its target
//   reach:   how far from the target's centre to stand
//   aim:     extra turn that brings an off-centre weapon onto the target
const BLOWS = {
  diagonal: { clip: '1H_Melee_Attack_Slice_Diagonal', contact: 0.41, reach: 1.75, aim: 0 },
  horizontal: { clip: '1H_Melee_Attack_Slice_Horizontal', contact: 0.26, reach: 1.7, aim: 0 },
  chop: { clip: '1H_Melee_Attack_Chop', contact: 0.57, reach: 1.6, aim: 0.36 },
  stab: { clip: '1H_Melee_Attack_Stab', contact: 0.4, reach: 1.85, aim: 0.2 },
  heavyChop: { clip: '2H_Melee_Attack_Chop', contact: 0.84, reach: 1.85, aim: 0, from: 0.4 },
  heavySlice: { clip: '2H_Melee_Attack_Slice', contact: 0.42, reach: 1.75, aim: 0 },
  daggers: { clip: 'Dualwield_Melee_Attack_Slice', contact: 0.63, reach: 1.65, aim: 0, from: 0.2 },
  spell: { clip: 'Spellcast_Shoot', contact: 0.27, reach: 3.4, aim: 0, flight: 0.2 },
};

const SIGNATURE = { p: 'stab', n: 'diagonal', b: 'spell', r: 'heavySlice', q: 'daggers', k: 'heavyChop' };

const DUEL_GAP = 2.2; // sword against raised shield

const angleTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
const shortest = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Shared staging: who stands where, and the moves every fight is made of. */
export class Stage {
  constructor({ timeline, camera, effects, attacker, victim, destination }) {
    Object.assign(this, { timeline, camera, effects, attacker, victim, destination });
    this.forward = victim.position.clone().sub(attacker.position).setY(0);
    if (this.forward.lengthSq() < 1e-6) this.forward.set(0, 0, attacker.homeYaw ? -1 : 1);
    this.forward.normalize();
    this.attackYaw = Math.atan2(this.forward.x, this.forward.z);
    victim.tipAxis.crossVectors(new Vector3(0, 1, 0), this.forward);
  }

  /** The point `gap` in front of the victim. */
  before(gap) {
    return this.victim.home.position.clone().addScaledVector(this.forward, -gap);
  }

  turn(actor, from, to, yaw) {
    let start;
    let change;
    this.timeline.tween(from, to, (k) => {
      if (start === undefined) {
        start = actor.yaw;
        change = shortest(yaw - start);
      }
      actor.yaw = start + change * k;
    });
  }

  move(actor, from, to, target, { ease = smooth, hop = 0 } = {}) {
    let start;
    this.timeline.tween(from, to, (k) => {
      start ??= actor.position.clone();
      actor.position.lerpVectors(start, target, k);
      actor.position.y += Math.sin(Math.PI * k) * hop;
    }, ease);
  }

  /** Start a blow so that it lands exactly at `at`. */
  strike(actor, blow, at, { rate = 1, yaw = this.attackYaw } = {}) {
    const { clip, contact, from = 0, aim, flight = 0 } = BLOWS[blow];
    const start = Math.max(0, at - flight - (contact - from) / rate);
    this.timeline.cue(start, () => actor.play(clip, { from, rate, fade: 0.1 }));
    if (aim) this.turn(actor, start, at, yaw + aim);
  }

  /** A blow that is stopped by the other fighter's shield. */
  clash(actor, blow, at, options = {}) {
    this.strike(actor, blow, at, options);
    this.timeline.cue(at, () => actor.character?.rebound());
    this.timeline.cue(at + 0.34, () => actor.play('Idle', { loop: true, fade: 0.22 }));
    this.turn(actor, at + 0.2, at + 0.45, options.yaw ?? this.attackYaw);
  }

  /** The victim falls away from the blow, then sinks out of sight. */
  fall(at, { rate = 1, sink = 0.95 } = {}) {
    const { victim, timeline, camera } = this;
    timeline.cue(at, () => victim.play('Death_A', { fade: 0.05, rate }));
    timeline.tween(at + 0.05, at + 0.6 / rate, (k) => { camera.follow = k; });
    if (!victim.character) timeline.tween(at, at + 0.45 / rate, (k) => { victim.tip = k * 1.45; }, (x) => x * x);
    const depth = victim.character ? 0.55 : 0.9;
    timeline.tween(at + sink, at + sink + 0.45 / rate, (k) => {
      victim.position.y = victim.home.position.y - depth * k;
      victim.size = 1 - 0.35 * k;
    }, (x) => x * x);
  }

  /** The attacker takes the square, and the camera goes home. */
  settle(at, duration) {
    const { attacker, timeline, camera } = this;
    const walk = duration * 0.62;
    timeline.cue(at, () => attacker.play('Walking_A', { loop: true, rate: 1.5, fade: 0.15 }));
    this.move(attacker, at, at + walk, this.destination, { ease: linear });
    timeline.cue(at + walk, () => attacker.play('Rest', { loop: true, fade: duration * 0.3 }));
    this.turn(attacker, at + walk * 0.8, at + duration, attacker.homeYaw);
    timeline.tween(at, at + duration, (k) => { camera.away = 1 - k; });
  }

  impact(at, { kind = 'hit', shake = 0.02, freeze = 0, point }) {
    this.timeline.cue(at, () => {
      this.effects.burst(kind, point(), kind === 'spark' ? {} : { count: 12, size: 0.034, speed: 1.3 });
      this.camera.shake = shake;
      if (freeze) this.timeline.freeze(freeze);
    });
  }
}

/** Pawn takes pawn: three clashes on the shields, then the thrust. About 5.5 s. */
export function pawnDuel(stage) {
  const { timeline, attacker, victim, camera, forward, attackYaw } = stage;
  const size = attacker.scale;
  const gap = DUEL_GAP * size;
  const faceAttacker = attackYaw + Math.PI;
  const guard = stage.before(gap);
  camera.frame(stage.before(gap * 0.5), forward);

  // Where sword meets shield: just outside the defender's shield.
  const onShield = (defender, towards) => () =>
    defender.character.bonePosition('handslot.l').addScaledVector(forward, towards * 0.13);

  timeline.tween(0, 0.85, (k) => { camera.away = k; });
  timeline.tween(0, 4.7, (k) => { camera.orbit = 0.22 - 0.44 * k; }, linear);

  // Close in.
  timeline.cue(0, () => attacker.play('Running_A', { loop: true, rate: 1.1 }));
  stage.turn(attacker, 0, 0.25, attackYaw);
  stage.move(attacker, 0.05, 0.6, guard, { ease: linear });
  timeline.cue(0.12, () => victim.play('Walking_A', { loop: true, rate: 1.4 }));
  stage.turn(victim, 0.1, 0.55, faceAttacker);

  // First clash: the attacker cuts, the defender blocks.
  stage.clash(attacker, 'diagonal', 1.05);
  timeline.cue(0.62, () => victim.play('Block', { rate: 1.2 }));
  timeline.cue(1.05, () => victim.play('Block_Hit', { fade: 0.04 }));
  stage.impact(1.05, { kind: 'spark', freeze: 0.06, point: onShield(victim, -1) });
  stage.move(victim, 1.05, 1.25, stage.before(-0.05), { ease: easeOut });

  // The defender answers.
  stage.clash(victim, 'horizontal', 1.95, { yaw: faceAttacker });
  stage.move(victim, 1.68, 1.95, stage.before(0.05));
  timeline.cue(1.55, () => attacker.play('Block', { rate: 1.3 }));
  timeline.cue(1.95, () => attacker.play('Block_Hit', { fade: 0.04 }));
  stage.impact(1.95, { kind: 'spark', freeze: 0.06, point: onShield(attacker, 1) });
  stage.move(attacker, 1.95, 2.15, stage.before(gap + 0.08), { ease: easeOut });

  // An overhead chop that breaks the guard.
  stage.clash(attacker, 'chop', 2.9);
  stage.move(attacker, 2.6, 2.9, stage.before(gap - 0.1));
  timeline.cue(2.45, () => victim.play('Block', { rate: 1.2 }));
  timeline.cue(2.9, () => victim.play('Hit_A', { fade: 0.05, rate: 0.85 }));
  stage.impact(2.9, { kind: 'spark', shake: 0.03, freeze: 0.08, point: onShield(victim, -1) });
  stage.move(victim, 2.9, 3.15, stage.before(-0.14), { ease: easeOut });

  // The thrust.
  const last = 3.75;
  timeline.tween(3.2, last, (k) => { camera.push = k; });
  stage.strike(attacker, 'stab', last);
  stage.move(attacker, last - 0.14, last + 0.02, stage.before(BLOWS.stab.reach * size - 0.14), { ease: easeOut });
  stage.impact(last, {
    shake: 0.035,
    freeze: 0.14,
    point: () => victim.position.clone().addScaledVector(forward, -0.17).setY(victim.position.y + 0.42),
  });
  stage.fall(last, { sink: 0.9 });
  stage.settle(last + 0.95, 0.8);
}

/** Any other capture, and every capture in fast mode: arrive, one blow, done. */
export function singleBlow(stage, { attackerType, fast }) {
  const { timeline, attacker, victim, camera, forward, attackYaw } = stage;
  const blow = SIGNATURE[attackerType] ?? 'stab';
  const { reach, flight = 0 } = BLOWS[blow];
  const animated = Boolean(attacker.character);
  const travel = attacker.position.distanceTo(victim.position);
  // Plain shapes have no weapon, so they have to bump into the victim.
  const gap = animated ? Math.min(reach * attacker.scale, Math.max(travel, 0.7)) : 0.75;
  const leaps = attackerType === 'n';

  const rate = fast ? 1.5 : 1;
  const steps = Math.abs(travel - gap) > 0.1; // a bishop next to its victim casts from where it stands
  const arrive = fast ? 0.35 : steps ? Math.min(0.85, 0.35 + travel * 0.11) : 0.3;
  const windUp = (BLOWS[blow].contact - (BLOWS[blow].from ?? 0)) / rate + flight;
  const hit = fast ? Math.max(0.5, windUp) : Math.max(arrive + 0.2, arrive * 0.75 + windUp);

  const width = Math.max(1.3, gap * 0.5 + 0.85);
  camera.frame(stage.before(gap * 0.5), forward, { halfWidth: width, halfHeight: 0.98, lookHeight: 0.55 });
  timeline.tween(0, fast ? 0.35 : 0.7, (k) => { camera.away = k; });
  timeline.tween(0, hit + 0.8, (k) => { camera.orbit = 0.12 - 0.24 * k; }, linear);

  if (!steps) timeline.cue(0, () => attacker.play('Idle', { loop: true }));
  else if (leaps) timeline.cue(0, () => attacker.play('Jump_Full_Short', { rate: 0.8 / arrive }));
  else timeline.cue(0, () => attacker.play('Running_A', { loop: true, rate: 1.3 }));
  stage.turn(attacker, 0, Math.min(0.2, arrive), attackYaw);
  stage.move(attacker, 0, arrive, stage.before(gap), { ease: leaps ? smooth : linear, hop: leaps ? 0.9 : 0 });
  if (hit - windUp > arrive + 0.05) timeline.cue(arrive, () => attacker.play('Idle', { loop: true }));
  stage.turn(victim, 0.05, Math.min(0.4, hit), attackYaw + Math.PI);

  stage.strike(attacker, blow, hit, { rate });
  if (!animated) {
    stage.move(attacker, hit - 0.12, hit, stage.before(0.42), { ease: (x) => x * x });
    stage.move(attacker, hit, hit + 0.2, stage.before(gap), { ease: easeOut });
  }
  const chest = () => victim.home.position.clone().setY(victim.home.position.y + 0.45);
  if (flight && animated) {
    let orb;
    let from;
    timeline.tween(hit - flight, hit, (k) => {
      if (!orb) {
        orb = stage.effects.orb();
        from = attacker.position.clone().addScaledVector(forward, 0.75).setY(attacker.position.y + 0.65);
      }
      orb.position.lerpVectors(from, chest(), k);
      orb.visible = k < 1;
    }, linear);
  }
  stage.impact(hit, {
    kind: flight && animated ? 'magic' : 'hit',
    shake: 0.03,
    freeze: fast ? 0.03 : 0.1,
    point: () => chest().addScaledVector(forward, -0.17),
  });
  stage.fall(hit, { rate: fast ? 1.7 : 1.1, sink: fast ? 0.42 : 0.8 });
  stage.settle(hit + (fast ? 0.47 : 0.85), fast ? 0.5 : 0.75);
}
