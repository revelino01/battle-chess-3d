import { Vector3 } from 'three';
import { Trail } from '../duel/effects.js';
import { smooth } from '../duel/tracks.js';
import { Meteor } from './meteor.js';
import { ARENA } from './sizes.js';

const UP = new Vector3(0, 1, 0);

/** Sound, sparks and blade streaks for what a piece does. */
export class Show {
  constructor(scene, effects, sound) {
    Object.assign(this, { scene, effects, sound });
    this.time = 0;
    // Streaks for a second blade.
    this.second = { ice: new Trail(0x8fd2ff, 14), volcano: new Trail(0xff7a2a, 14) };
    for (const trail of Object.values(this.second)) scene.add(trail.mesh);
    this.meteors = {};
    this.due = [];
  }

  clear() {
    for (const meteor of Object.values(this.meteors)) this.#rest(meteor);
    for (const name of ['rumble', 'impact']) this.sound.stop?.(name);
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
    this.#spell(delta);
    for (const event of happened) this[event.type]?.(actor, event);
    const now = this.due.filter((d) => d.time <= this.time);
    this.due = this.due.filter((d) => d.time > this.time);
    for (const d of now) d.run();
  }

  gather({ body, army }) {
    this.effects.puff(body.p.shield.clone().applyMatrix4(body.group.matrixWorld).setY(0.05), { count: 8, speed: 0.5, size: 0.5 });
    this.sound.play('swing', { volume: 0.4, rate: army === 'ice' ? 0.7 : 0.5 });
  }

  /** The staff strikes the ground; its ring goes up, and a meteor comes down in front of him. */
  cast({ army, body, scale }) {
    const meteor = this.#meteor(army);
    const { effects, sound } = this;
    const { quaternion, position } = body.group;
    const ahead = new Vector3(0, 0, 1).applyQuaternion(quaternion);
    const aside = new Vector3(army === 'ice' ? 1 : -1, 0, 0).applyQuaternion(quaternion);
    // Down past his side and a little from behind him, so that the page sees all of it.
    meteor.start({ target: position.clone().addScaledVector(ahead, 1.35 * ARENA), way: aside.addScaledVector(ahead, -0.50), steep: 56, unit: ARENA });
    this.caster = body;
    const cold = army === 'ice';
    const { times } = meteor;
    const later = (after, run) => this.due.push({ time: this.time + after, run });
    effects.puff(position.clone().addScaledVector(ahead, 0.45 * scale), { count: 10, speed: 1.4, size: 0.6 });
    sound.play('heavy', { volume: 0.75, rate: cold ? 0.95 : 0.7 });
    sound.play('magic', { volume: 0.6, rate: cold ? 1 : 0.62 });
    sound.play('rumble', { volume: cold ? 0.75 : 1, rate: cold ? 1.36 : 1.2 }); // no slow motion here
    later(times.breach, () => sound.play(cold ? 'blast' : 'heavy', { volume: 0.55, rate: cold ? 1.5 : 0.5 }));
    later(times.hit, () => {
      const at = meteor.point(times.hit).setY(0.06);
      effects.finish(army, at, UP);
      effects.puff(at, { count: 22, speed: cold ? 3.4 : 2.2, size: cold ? 0.8 : 1.2, thick: 0.22 });
      sound.play('impact', { volume: cold ? 0.85 : 1, rate: cold ? 1.22 : 0.9 });
      sound.play('blast', { volume: cold ? 0.9 : 0.4, rate: cold ? 0.85 : 0.5 });
    });
    if (cold) later(times.burst, () => { effects.finish(army, meteor.point(times.hit).setY(0.5), UP); sound.play('blast', { volume: 0.8, rate: 1.3 }); });
    later(times.home[1], () => sound.play('select', { volume: 0.7, rate: cold ? 1.2 : 0.7 }));
  }

  #meteor(army) {
    if (!this.meteors[army]) {
      const meteor = (this.meteors[army] = new Meteor(army));
      meteor.particles = this.effects.level.particles;
      meteor.resize(this.pixels ?? 800);
      this.scene.add(meteor.group);
    }
    return this.meteors[army];
  }

  /** Have a bishop's meteor ready before he needs it. */
  prepare(army) {
    this.#meteor(army).warm();
  }

  resize(pixels) {
    this.pixels = pixels;
    for (const meteor of Object.values(this.meteors)) {
      meteor.particles = this.effects.level.particles;
      meteor.resize(pixels);
    }
  }

  /** What the camera should have in the picture besides the piece: the circle, for as long as `share` is above 0. */
  get sky() {
    const meteor = Object.values(this.meteors).find((m) => m.on);
    if (!meteor) return null;
    const { time, times } = meteor;
    return { gate: meteor.gate, target: meteor.group.position, share: smooth((time + 0.25) / 0.8) * (1 - smooth((time - times.burst - 0.1) / 1.1)) };
  }

  /** Moves the spell on with the fight's own time. */
  #spell(delta) {
    for (const meteor of Object.values(this.meteors)) {
      meteor.update();
      if (!meteor.on) continue;
      this.caster.loose = meteor.show(meteor.time + delta, this.caster.ring);
      if (!meteor.group.visible) this.#rest(meteor);
    }
  }

  #rest(meteor) {
    meteor.stop();
    if (this.caster) this.caster.loose = null;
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
