import { BLOWS } from './stage.js';
import { easeOut, linear, smooth } from './timeline.js';

const BLOW = { p: 'stab', n: 'diagonal', b: 'spell', r: 'heavySlice', q: 'daggers', k: 'heavyChop' };

/** Fast mode, and any fight with plain shapes: arrive, one blow, done. */
export function singleBlow(stage, { fast }) {
  const { timeline, attacker, victim, forward, travel } = stage;
  const blow = BLOW[attacker.type] ?? 'stab';
  const { reach, contact, from = 0, flight = 0 } = BLOWS[blow];
  const animated = Boolean(attacker.character);
  // Plain shapes have no weapon, so they have to bump into the victim.
  const gap = animated ? Math.min(reach * attacker.scale, Math.max(travel, 0.7)) : 0.75;
  const leaps = attacker.type === 'n';

  const rate = fast ? 1.5 : 1;
  const steps = Math.abs(travel - gap) > 0.1; // a bishop next to its victim casts from where it stands
  const arrive = fast ? 0.35 : steps ? Math.min(0.85, 0.35 + travel * 0.11) : 0.3;
  const windUp = (contact - from) / rate + flight;
  const hit = fast ? Math.max(0.5, windUp) : Math.max(arrive + 0.2, arrive * 0.75 + windUp);

  stage.film({
    centre: stage.before(gap * 0.5),
    arrive: fast ? 0.35 : 0.7,
    until: hit + 0.8,
    orbit: 0.12,
    halfWidth: Math.max(1.3, gap * 0.5 + 0.85),
    halfHeight: 0.98,
    lookHeight: 0.55,
  });

  if (!steps) stage.idle(attacker, 0);
  else if (leaps) timeline.cue(0, () => attacker.play('Jump_Full_Short', { rate: 0.8 / arrive }));
  else timeline.cue(0, () => attacker.play('Running_A', { loop: true, rate: 1.3 }));
  stage.turn(attacker, 0, Math.min(0.2, arrive), stage.attackYaw);
  stage.move(attacker, 0, arrive, stage.before(gap), { ease: leaps ? smooth : linear, hop: leaps ? 0.9 : 0 });
  if (hit - windUp > arrive + 0.05) stage.idle(attacker, arrive);
  stage.turn(victim, 0.05, Math.min(0.4, hit), stage.defendYaw);

  stage.strike(attacker, blow, hit, { rate });
  if (!animated) {
    stage.move(attacker, hit - 0.12, hit, stage.before(0.42), { ease: (x) => x * x });
    stage.move(attacker, hit, hit + 0.2, stage.before(gap), { ease: easeOut });
  }
  const casts = flight > 0 && animated;
  if (casts) bolt(stage, hit - flight, hit);
  stage.impact(hit, {
    kind: casts ? 'magic' : 'hit',
    sound: casts ? 'blast' : blow.startsWith('heavy') ? 'heavy' : 'hit',
    shake: 0.03,
    freeze: fast ? 0.03 : 0.1,
    point: () => chest(stage).addScaledVector(forward, -0.17),
  });
  stage.fall(hit, { rate: fast ? 1.7 : 1.1, sink: fast ? 0.42 : 0.8 });
  stage.settle(hit + (fast ? 0.47 : 0.85), fast ? 0.5 : 0.75);
}

const chest = ({ victim }) => victim.home.position.clone().setY(victim.home.position.y + 0.45);

/** A ball of light from the staff to the victim. */
function bolt(stage, from, to) {
  const { attacker, forward, effects, timeline } = stage;
  let orb;
  let start;
  stage.say('magic', from);
  timeline.tween(from, to, (k) => {
    if (!orb) {
      orb = effects.orb();
      start = attacker.position.clone().addScaledVector(forward, 0.75).setY(attacker.position.y + 0.65);
    }
    orb.position.lerpVectors(start, chest(stage), k);
    orb.visible = k < 1;
  }, linear);
}
