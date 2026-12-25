import { Vector3 } from 'three';
import { Trail } from '../duel/effects.js';
import { Spell } from './spells.js';

const UP = new Vector3(0, 1, 0);

/** Sound, sparks and blade streaks for what a piece does. */
export class Show {
  constructor(scene, effects, sound) {
    Object.assign(this, { scene, effects, sound });
    this.time = 0;
    // Streaks for a second blade.
    this.second = { ice: new Trail(0x8fd2ff, 14), volcano: new Trail(0xff7a2a, 14) };
    for (const trail of Object.values(this.second)) scene.add(trail.mesh);
    this.spells = {};
    this.due = [];
  }

  clear() {
    for (const spell of Object.values(this.spells)) spell.stop();
    this.due = [];
    this.effects.clear();
    for (const trail of Object.values(this.second)) trail.clear();
  }

  follow(actor, happened, delta) {
    this.time += delta;
    const { effects, sound } = this;
    const { army, body } = actor;
    if (actor.action !== 'idle') {
      effects.trails[army].add(body.blade(0.25), body.blade(1), this.time);
      if (body.kit.offHand === 'blade') this.second[army].add(body.offBlade(0.25), body.offBlade(1), this.time);
    }
    for (const event of happened) this[event.type]?.(actor, event);
    for (const spell of Object.values(this.spells)) spell.update(delta);
    const now = this.due.filter((d) => d.time <= this.time);
    this.due = this.due.filter((d) => d.time > this.time);
    for (const d of now) d.run();
  }

  gather({ body, army }) {
    this.effects.puff(body.p.shield.clone().applyMatrix4(body.group.matrixWorld).setY(0.05), { count: 8, speed: 0.5, size: 0.5 });
    this.sound.play('swing', { volume: 0.4, rate: army === 'ice' ? 0.7 : 0.5 });
  }

  /** The staff strikes the ground, and the ground answers in a line ahead. */
  cast({ army, body }) {
    if (!this.spells[army]) this.scene.add((this.spells[army] = new Spell(army)).group);
    const spell = this.spells[army];
    spell.start(body.group.matrixWorld, { from: body.p.ring });
    const { effects, sound } = this;
    effects.puff(spell.point(-0.12), { count: 10, speed: 1.4, size: 0.6 });
    sound.play('heavy', { volume: 0.7, rate: army === 'ice' ? 0.95 : 0.7 });
    for (const k of [0.3, 0.65]) this.due.push({ time: this.time + 0.5 * k, run: () => effects.clash(spell.point(k), UP, 0.7) });
    this.due.push({
      time: this.time + 0.52,
      run: () => {
        effects.finish(army, spell.point(1, 0.15), UP);
        effects.puff(spell.point(1), { count: 14, speed: 1.6, size: 0.8, thick: 0.2 });
        sound.play('clash', { volume: 0.7, rate: army === 'ice' ? 1.35 : 0.6 });
      },
    });
  }

  step(actor) {
    this.sound.play('step', { volume: 0.5, rate: actor.rank === 'king' ? 0.72 : 0.9 });
  }

  swing(actor, { rate = 1 }) {
    this.sound.play('swing', { rate });
  }

  /** A heavy blade meets the ground. */
  slam({ army, body }, { along = 1 }) {
    const at = body.blade(along).setY(0.03);
    this.effects.finish(army, at, UP);
    this.effects.puff(at, { count: 14, speed: 1.9, size: 0.8, thick: 0.22 });
    this.sound.play('heavy', { volume: 1, rate: 0.62 });
    this.sound.play('clash', { volume: 0.35, rate: 0.6 });
  }

  /** hand: which blade lands. */
  thrust({ army, body }, { along = 1, hand = 'r' }) {
    this.effects.clash(hand === 'l' ? body.offBlade(along) : body.blade(along), UP, 0.5);
    this.sound.play('clash', { volume: 0.4, rate: army === 'ice' ? 1.2 : 0.9 });
  }

  hurt({ army, body }) {
    this.effects.clash(body.chest(0.22), new Vector3(0, 0.4, 1).applyQuaternion(body.group.quaternion), 0.9);
    this.sound.play('hit', { volume: 0.8, rate: 0.85 });
  }

  kneel({ body }) {
    for (const s of ['l', 'r']) this.effects.puff(body.p[`calf_${s}`].clone().applyMatrix4(body.group.matrixWorld).setY(0.03));
    this.sound.play('step', { volume: 1, rate: 0.55 });
  }

  fall({ body }) {
    for (const bone of ['pelvis', 'spine_03', 'head']) this.effects.puff(body.p[bone].clone().applyMatrix4(body.group.matrixWorld).setY(0.03), { count: 7, speed: 1.1, size: 0.6 });
    this.sound.play('fall', { volume: 1, rate: 0.9 });
  }

  still() {}
}
