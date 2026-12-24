import { Vector3 } from 'three';
import { clamp01, easeOut, linear, smooth } from './timeline.js';

// Measured from the weapon paths in the clips (seconds into the clip, and
// lengths in model units before scaling).
//   contact: when the weapon meets its target
//   reach:   how far from the target's centre to stand
//   aim:     extra turn that brings an off-centre weapon onto the target
export const BLOWS = {
  diagonal: { clip: '1H_Melee_Attack_Slice_Diagonal', contact: 0.41, reach: 1.75, aim: 0 },
  horizontal: { clip: '1H_Melee_Attack_Slice_Horizontal', contact: 0.26, reach: 1.7, aim: 0 },
  chop: { clip: '1H_Melee_Attack_Chop', contact: 0.57, reach: 1.6, aim: 0.36 },
  stab: { clip: '1H_Melee_Attack_Stab', contact: 0.4, reach: 1.85, aim: 0.2 },
  bash: { clip: 'Block_Attack', contact: 0.45, reach: 1.5, aim: -0.3 }, // with the shield
  heavyChop: { clip: '2H_Melee_Attack_Chop', contact: 0.84, reach: 1.85, aim: 0, from: 0.4 },
  heavySlice: { clip: '2H_Melee_Attack_Slice', contact: 0.42, reach: 1.75, aim: 0 },
  spin: { clip: '2H_Melee_Attack_Spin', contact: 1.26, reach: 1.62, aim: 0 }, // second time round
  daggers: { clip: 'Dualwield_Melee_Attack_Slice', contact: 0.63, reach: 1.65, aim: 0, from: 0.2 },
  daggerRight: { clip: 'Dualwield_Melee_Attack_Chop', contact: 0.49, reach: 1.65, aim: 0 },
  lunge: { clip: 'Dualwield_Melee_Attack_Stab', contact: 0.44, reach: 1.95, aim: 0 },
  staff: { clip: '2H_Melee_Attack_Stab', contact: 0.45, reach: 1.95, aim: 0.17 },
  spell: { clip: 'Spellcast_Shoot', contact: 0.27, reach: 3.4, aim: 0, flight: 0.2 },
};

// The left dagger lands this long after the right one in the same clip.
export const SECOND_DAGGER = 0.38;

/** How each piece strikes when it is close enough to touch. */
const MELEE = { p: 'stab', n: 'diagonal', b: 'staff', r: 'heavySlice', q: 'daggers', k: 'heavySlice' };

// When the body meets the board, in seconds into the clip.
const FALLS = {
  Death_A: { land: 0.48, head: -1, follow: 1 }, // knocked over backwards
  Death_B: { land: 1.62, head: 1, follow: 0 }, // to the knees, then face down
};

const EDGE = 4.1; // fighters keep their feet on the board
const UP = new Vector3(0, 1, 0);

const angleTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
const shortest = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Shared staging: who stands where, and the moves every fight is made of. */
export class Stage {
  constructor({ timeline, camera, effects, attacker, victim, destination, play = () => {} }) {
    Object.assign(this, { timeline, camera, effects, attacker, victim, destination, playSound: play });
    this.forward = victim.position.clone().sub(attacker.position).setY(0);
    if (this.forward.lengthSq() < 1e-6) this.forward.set(0, 0, attacker.homeYaw ? -1 : 1);
    this.travel = this.forward.length();
    this.forward.normalize();
    this.right = new Vector3().crossVectors(this.forward, UP); // the attacker's right hand
    this.attackYaw = Math.atan2(this.forward.x, this.forward.z);
    this.defendYaw = this.attackYaw + Math.PI;
    this.clearance = 0.45; // how far behind the fight other pieces make room
    victim.tipAxis.crossVectors(UP, this.forward);
  }

  // ---------- Places ----------

  /** The point `gap` in front of the victim's square, and `aside` to the attacker's right. */
  before(gap, aside = 0) {
    const point = this.victim.home.position.clone()
      .addScaledVector(this.forward, -gap)
      .addScaledVector(this.right, aside);
    point.x = Math.min(EDGE, Math.max(-EDGE, point.x));
    point.z = Math.min(EDGE, Math.max(-EDGE, point.z));
    return point;
  }

  /**
   * Room for a fight that needs `gap` between the two. A neighbour cannot back
   * away from its own square, so then the victim gives ground instead.
   */
  room(gap) {
    const stand = Math.min(gap, this.travel);
    return { stand, back: Math.min(0.4, gap - stand) };
  }

  /** The victim's own blow, and how far off it lands with `extra` room for a shield or a blade. */
  answer(extra) {
    const { type, scale } = this.victim;
    const blow = MELEE[type] ?? 'stab';
    return { blow, gap: BLOWS[blow].reach * scale + extra };
  }

  chest(actor) {
    return actor.position.clone().setY(actor.position.y + actor.scale * 0.95);
  }

  /** Where a blow from the other side opens up on this fighter. */
  wound(actor, from) {
    const towards = from.position.clone().sub(actor.position).setY(0).normalize();
    return this.chest(actor).addScaledVector(towards, 0.17);
  }

  /** Between two weapons that meet. */
  crossing(a, b) {
    return a.character.weaponPoint(0.65).add(b.character.weaponPoint(0.65)).multiplyScalar(0.5);
  }

  /** Just outside a raised shield. */
  shieldOf(actor, from) {
    const towards = from.position.clone().sub(actor.position).setY(0).normalize();
    return actor.character.bonePosition('handslot.l').addScaledVector(towards, 0.13);
  }

  // ---------- Sound and picture ----------

  say(name, at, options) {
    this.timeline.cue(at, () => this.playSound(name, options));
  }

  /** Side view of the fight, drifting slowly, with both fighters kept in view. */
  film({ centre = this.before(0.5), arrive = 0.7, until, orbit = 0.16, ...framing }) {
    const { camera, timeline } = this;
    camera.frame(centre, this.forward, framing);
    camera.watched = [{ actor: this.attacker, weight: 1 }, { actor: this.victim, weight: 1 }];
    timeline.tween(0, arrive, (k) => { camera.away = k; });
    timeline.tween(0, until, (k) => { camera.orbit = orbit * (1 - 2 * k); }, linear);
  }

  impact(at, { kind = 'hit', sound, volume, rate, shake = 0.02, freeze = 0, point }) {
    this.timeline.cue(at, () => {
      if (sound) this.playSound(sound, { volume, rate });
      this.effects.burst(kind, point(), kind === 'spark' ? {} : { count: 12, size: 0.034, speed: 1.3 });
      this.camera.shake = shake;
      if (freeze) this.timeline.freeze(freeze);
    });
  }

  // ---------- Moves ----------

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

  idle(actor, at, fade = 0.2) {
    this.timeline.cue(at, () => actor.play('Idle', { loop: true, fade }));
  }

  /** On guard with the weapon upright, out of the way of whoever steps in. */
  guard(actor, at, fade = 0.25) {
    this.timeline.cue(at, () => actor.play('Rest', { loop: true, fade }));
  }

  /** Travel on foot, with a sound for each footfall. */
  walk(actor, from, to, target, { clip = 'Running_A', rate = 1.2, volume = 0.4, ease = linear } = {}) {
    this.timeline.cue(from, () => actor.play(clip, { loop: true, rate, fade: 0.12 }));
    this.move(actor, from, to, target, { ease });
    if (!actor.character) return;
    const stride = Math.max(0.2, (clip === 'Running_A' ? 0.4 : 0.53) / rate);
    for (let at = from + stride / 2; at < to; at += stride) this.say('step', at, { volume });
  }

  /** The attacker comes from its square to `gap` from the victim. Returns when it is there. */
  approach(gap, { longest = 1.1, clip, rate } = {}) {
    const { attacker } = this;
    const distance = Math.max(0, this.travel - gap);
    this.turn(attacker, 0, 0.25, this.attackYaw);
    if (distance < 0.1) {
      this.idle(attacker, 0);
      return 0.3;
    }
    const arrive = Math.min(longest, 0.35 + distance * 0.2);
    this.walk(attacker, 0, arrive, this.before(gap), { clip, rate });
    return arrive;
  }

  /** The victim sees it coming: turns to face it, giving ground if there is no room. */
  brace(from, to, back = 0) {
    const { victim } = this;
    this.turn(victim, from, to, this.defendYaw);
    if (back > 0.05) {
      this.walk(victim, from, to, this.before(-back), { clip: 'Walking_Backwards', rate: 1.6, volume: 0.25, ease: smooth });
      this.guard(victim, to);
    }
  }

  /** Spring out of reach. The clip leans; the piece itself is moved here. */
  dodge(actor, at, target, { clip = 'Dodge_Backward', time = 0.32 } = {}) {
    this.timeline.cue(at, () => actor.play(clip, { fade: 0.06, rate: 0.4 / time }));
    this.move(actor, at, at + time, target, { ease: easeOut, hop: 0.05 });
    this.say('step', at + time, { volume: 0.5 });
  }

  /** Start a blow so that it lands exactly at `at`. */
  strike(actor, blow, at, { rate = 1, yaw = this.attackYaw, fade = 0.1, swing = {} } = {}) {
    const { clip, contact, from = 0, aim, flight = 0 } = BLOWS[blow];
    const start = Math.max(0, at - flight - (contact - from) / rate);
    this.timeline.cue(start, () => actor.play(clip, { from, rate, fade }));
    if (aim) this.turn(actor, start, at, yaw + aim);
    if (swing && !flight) this.say('swing', Math.max(start, at - 0.14 / rate), swing);
    return start;
  }

  /** A blow that is stopped by the other fighter's shield or blade. */
  clash(actor, blow, at, options = {}) {
    this.strike(actor, blow, at, options);
    this.timeline.cue(at, () => actor.character?.rebound());
    this.idle(actor, at + 0.34, 0.22);
    this.turn(actor, at + 0.2, at + 0.45, options.yaw ?? this.attackYaw);
  }

  /** An exclamation mark over the head, with room for it in the picture. */
  startle(actor, at) {
    const head = actor.scale * 2.5;
    const { height } = actor;
    this.timeline.tween(at - 0.3, at, (k) => { actor.height = height + 0.35 * k; });
    this.timeline.tween(at + 0.55, at + 0.85, (k) => { actor.height = height + 0.35 * (1 - k); });
    this.timeline.cue(at, () => this.effects.alert(() => actor.position.clone().setY(actor.position.y + head)));
  }

  /** Knocked off balance, back to `target`. */
  stagger(actor, at, target, { clip = 'Hit_B', rate = 1.1, time = 0.3 } = {}) {
    this.timeline.cue(at, () => actor.play(clip, { fade: 0.06, rate }));
    if (target) this.move(actor, at, at + time, target, { ease: easeOut });
  }

  /** The victim goes down, then sinks out of sight. Returns when it lies on the board. */
  fall(at, { clip = 'Death_A', from = 0, rate = 1, sink = 0.95, volume = 1 } = {}) {
    const { victim, timeline, camera } = this;
    const { land, head, follow } = FALLS[clip];
    const down = at + (land - from) / rate;
    timeline.cue(at, () => victim.play(clip, { from, fade: from ? 0.15 : 0.05, rate }));
    if (follow) timeline.tween(at + 0.05, at + 0.6 / rate, (k) => { camera.follow = k; });
    if (!victim.character) timeline.tween(at, at + 0.45 / rate, (k) => { victim.tip = k * 1.45; }, (x) => x * x);
    this.stretchOut(down - 0.4 / rate, down, head);
    this.say('fall', down, { volume });
    this.sink(at + sink, 0.45 / rate);
    return down;
  }

  /** Tells the camera that the victim is now long instead of tall. `head` is 1 ahead, -1 behind. */
  stretchOut(from, to, head = -1) {
    const { victim } = this;
    this.timeline.tween(from, to, (k) => {
      victim.lyingTo.set(Math.sin(victim.yaw) * head, 0, Math.cos(victim.yaw) * head);
      victim.lying = k;
    });
  }

  sink(at, time = 0.45) {
    const { victim, timeline } = this;
    const depth = victim.character ? 0.55 : 0.9;
    let level;
    timeline.tween(at, at + time, (k) => {
      level ??= victim.position.y;
      victim.position.y = level - depth * k;
      victim.size = 1 - 0.35 * k;
    }, (x) => x * x);
  }

  /** The attacker takes the square, and the camera goes home. */
  settle(at, duration, { clip = 'Walking_A' } = {}) {
    const { attacker, timeline, camera } = this;
    const walk = duration * 0.62;
    let heading;
    timeline.cue(at, () => { heading = angleTo(attacker.position, this.destination); });
    timeline.tween(at, at + walk * 0.4, (k) => {
      // Only a real walk needs a new heading; a nudge onto the square does not.
      if (k === 0 || attacker.position.distanceTo(this.destination) < 0.3) return;
      attacker.yaw += shortest(heading - attacker.yaw) * clamp01(k);
    });
    this.walk(attacker, at, at + walk, this.destination, { clip, rate: 1.5, volume: 0.3 });
    timeline.cue(at + walk, () => attacker.play('Rest', { loop: true, fade: duration * 0.3 }));
    this.turn(attacker, at + walk * 0.8, at + duration, attacker.homeYaw);
    let drift;
    timeline.tween(at, at + duration, (k) => {
      drift ??= camera.drift.clone();
      camera.away = 1 - k;
      camera.drift.copy(this.destination).sub(camera.target).setY(0).lerpVectors(drift, camera.drift.clone(), k);
    });
  }
}
