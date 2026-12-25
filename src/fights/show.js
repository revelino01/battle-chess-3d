// Sound, sparks, dust and shaking for what happens in a scene.
import { Vector3 } from 'three';
import { ACTS } from '../beasts/acts.js';
import { Effects } from '../beasts/effects.js';
import { TINT, Trail } from '../duel/effects.js';
import { ARMY } from '../models/store.js';
import { Spell } from '../pieces/spells.js';

const warmth = (army) => (army === 'volcano' ? 1 : 0.1);

export class Show {
  constructor(scene, sound, level) {
    this.scene = scene;
    this.sound = sound ?? { play() {} };
    this.effects = new Effects(scene, level);
    // The cold side of the board is White's, the hot one Black's.
    for (const w of this.effects.weather) { w.rotation.y = Math.PI / 2; w.scale.set(1.35, 1.3, 1.7); }
    this.trails = [new Trail(TINT.ice.trail), new Trail(TINT.volcano.trail), new Trail(TINT.ice.trail, 14), new Trail(TINT.volcano.trail, 14)];
    for (const trail of this.trails) scene.add(trail.mesh);
    this.spells = { ice: new Spell('ice'), volcano: new Spell('volcano') };
    for (const spell of Object.values(this.spells)) scene.add(spell.group);
    this.shake = 0;
    this.time = 0;
  }

  play(name, volume = 1, rate = 1) {
    try {
      this.sound.play(name, { volume, rate });
    } catch { /* a fight goes on without sound */ }
  }

  /** The streaks of quick blades. */
  follow(fighter, time) {
    if (!fighter.body || fighter.type === 'b') return;
    const i = fighter.army === 'ice' ? 0 : 1;
    // Half as large as in the arena, so half as fast to the eye.
    this.trails[i].add(fighter.body.blade(0.25), fighter.body.blade(1), time * 0.55);
    if (fighter.type === 'q') this.trails[i + 2].add(fighter.body.offBlade(0.25), fighter.body.offBlade(1), time * 0.55);
  }

  /** One event of a scene. scene.attacker and scene.victim are the fighters. */
  run(event, scene, slow = 1) {
    const { effects } = this;
    const { attacker, victim } = scene;
    const by = attacker.army;
    const on = victim?.army ?? (by === 'ice' ? 'volcano' : 'ice');
    const at = event.at?.();
    const tone = (rate) => rate * (slow < 0.6 ? 0.8 : 1);
    const sharp = by === 'ice' ? 1.15 : 0.9;
    switch (event.kind) {
      case 'step': this.play('step', 0.4, attacker.type === 'k' ? 0.75 : 0.95); break;
      case 'swing': this.play('swing', 1, tone(event.rate ?? 1)); break;
      case 'cut':
        effects.burst(effects.sparks[by], at, 26, 2.2, { size: 0.007, life: 0.4, gravity: 4, drag: 2, stretch: 0.8 }, { up: 0.4, wide: 0.02 });
        this.play('clash', 0.6, 1.2);
        break;
      case 'clash':
        effects.burst(effects.sparks.volcano, at, 22 * event.power, 2.3, { size: 0.006, life: 0.38, gravity: 5, drag: 2.2, stretch: 1.1 }, { up: 0.5, wide: 0.01 });
        effects.burst(effects.sparks.ice, at, 12 * event.power, 1.9, { size: 0.006, life: 0.38, gravity: 5, drag: 2.2, stretch: 1.1 }, { up: 0.5, wide: 0.01 });
        effects.light(at.clone().add(new Vector3(0, 0.15, 0.2)), 0xffd9a8, 1.0 * event.power);
        this.shake = Math.max(this.shake, 0.006 * event.power);
        this.play(event.heavy ? 'heavy' : 'clash', 0.6 + 0.3 * event.power);
        break;
      case 'blow': {
        const p = event.power;
        effects.burst(effects.shards[on], at, 44 * p, 2.0 + 0.6 * p, { size: 0.020, life: 1.1, gravity: 6, drag: 1.0 }, { up: 0.5, wide: 0.04 });
        effects.burst(effects.sparks[by], at, 60 * p, 2.6 + 0.8 * p, { size: 0.008, life: 0.55, gravity: 4, drag: 2.0, stretch: 0.8 }, { up: 0.45, wide: 0.03 });
        effects.burst(effects.sparks[on], at, 26 * p, 2.2, { size: 0.008, life: 0.6, gravity: 4, drag: 1.8, stretch: 0.7 }, { up: 0.6, wide: 0.04 });
        effects.cloud(at, Math.round(7 * p), { speed: 0.9 * p, size: 0.32 * p, thick: 0.35, life: 0.8, wide: 0.05, warm: warmth(on) });
        effects.light(at.clone().add(new Vector3(0, 0.2, 0.25)), TINT[by].flash, 2.4 * p);
        this.shake = Math.max(this.shake, 0.020 * p);
        this.play('hit', 1, tone(0.95));
        this.play(p > 1.4 ? 'clash' : 'heavy', 0.6, tone(0.8));
        this.play(by === 'ice' ? 'magic' : 'blast', 0.45, tone(0.85));
        break;
      }
      case 'slam':
        effects.cloud(at, 12, { speed: 1.3, size: 0.40, thick: 0.45, life: 0.9, wide: 0.05, warm: warmth(by) });
        effects.burst(effects.rubble[by], at, 14, 1.6, { size: 0.014, life: 0.9, gravity: 8, drag: 0.8 }, { up: 0.9, wide: 0.04 });
        effects.burst(effects.sparks[by], at, 30, 2.0, { size: 0.008, life: 0.5, gravity: 4, drag: 1.8, stretch: 0.7 }, { up: 0.6, wide: 0.03 });
        this.shake = Math.max(this.shake, 0.026);
        this.play('heavy', 1, 0.62);
        break;
      case 'gather': this.play('magic', 0.45, sharp * 0.75); break;
      case 'cast': this.#cast(scene, event.length); break;
      case 'fall':
        effects.cloud(at.clone().setY(0.03), 9, { speed: 0.8, size: 0.32, thick: 0.35, life: 0.9, wide: 0.12, warm: warmth(on) });
        this.play('fall', 0.8, on === 'ice' ? 1 : 0.85);
        this.play(on === 'ice' ? 'magic' : 'blast', 0.3, 0.7);
        break;
      case 'hoof': {
        const hard = event.volume ** 2;
        if (at && hard > 0.2) {
          effects.cloud(at, Math.round(1 + 4 * hard), { speed: 0.8 * hard, size: 0.26, thick: 0.35 * hard, life: 0.7, wide: 0.03, warm: warmth(by) });
          effects.burst(effects.sparks[by], at, Math.round(6 * hard), 1.1 * hard, { size: 0.007, life: 0.35, gravity: 5, drag: 1.6 }, { up: 0.7, wide: 0.02 });
        }
        this.play('step', 0.9 * (event.volume ?? 0.8), 0.72);
        break;
      }
      case 'land': case 'stamp':
        effects.cloud(attacker.group.position.clone().setY(0.02), 8, { speed: 0.9, size: 0.28, thick: 0.34, life: 0.7, wide: 0.12, warm: warmth(by) });
        this.shake = Math.max(this.shake, 0.006);
        this.play('step', 1, 0.6);
        break;
      case 'crush':
        effects.impact(by, on, at, 0.9);
        this.shake = Math.max(this.shake, 0.055);
        this.#sounds('rook', 'impact', slow);
        break;
      case 'set':
        effects.cloud(attacker.group.position.clone().setY(0.02), 14, { speed: 1.2, size: 0.34, thick: 0.4, life: 0.8, wide: 0.32, warm: warmth(by) });
        this.shake = Math.max(this.shake, 0.012);
        this.play('heavy', 0.7, 0.75);
        break;
      case 'beat': {
        const foot = attacker.group.position.clone().setY(0.02);
        if (scene.plan) foot.copy(attacker.rig.world(attacker.rig.p.tower)).setY(0.02);
        effects.cloud(foot, 8, { speed: 1.7, size: 0.34, thick: 0.22, life: 0.8, wide: 0.45, warm: warmth(by) });
        this.#sounds('rook', 'beat', slow);
        break;
      }
      default: this.#sounds(attacker.type === 'n' ? 'knight' : 'rook', event.kind, slow);
    }
  }

  #sounds(kind, what, slow) {
    for (const [name, o] of ACTS[kind].sounds[what] ?? []) this.play(name, o.volume, o.rate * (slow < 0.6 ? 0.8 : 1));
  }

  /** A ring of light leaves the runes; ice or fire follows it over the ground and ends exactly under the victim. */
  #cast({ attacker }, length) {
    const { army, group } = attacker;
    const spell = this.spells[army];
    const { ring } = attacker.body.p;
    spell.start(group.matrixWorld, { from: ring, stretch: length / 3.0 / group.matrixWorld.getMaxScaleOnAxis() });
    if (ring) this.effects.burst(this.effects.sparks[army], ring.clone().applyMatrix4(group.matrixWorld), 26, 1.6, { size: 0.008, life: 0.5, gravity: 1.5, drag: 1.8, stretch: 0.8 }, { up: 0.2, wide: 0.12 });
    this.effects.cloud(spell.point(-0.1), 9, { speed: 0.9, size: 0.30, thick: 0.35, life: 0.8, wide: 0.06, warm: warmth(army) });
    this.shake = Math.max(this.shake, 0.012);
    this.play('heavy', 0.7, army === 'ice' ? 0.95 : 0.7);
    this.play(army === 'ice' ? 'magic' : 'blast', 0.8, 0.9);
  }

  /** A pawn becomes something greater. */
  crown(color, at) {
    const army = ARMY[color];
    const { effects } = this;
    effects.burst(effects.sparks[army], at.clone().setY(0.1), 90, 2.2, { size: 0.009, life: 0.9, gravity: 1.2, drag: 1.6, stretch: 0.7 }, { up: 2.2, wide: 0.22 });
    effects.cloud(at.clone().setY(0.05), 14, { speed: 0.8, size: 0.5, thick: 0.4, life: 1.0, wide: 0.2, rise: 0.8, warm: warmth(army) });
    effects.light(at.clone().add(new Vector3(0, 0.7, 0.3)), TINT[army].flash, 4);
    this.play('magic', 0.8, army === 'ice' ? 1.1 : 0.8);
  }

  clear() {
    for (const spell of Object.values(this.spells)) spell.stop();
    this.effects.clear();
    for (const trail of this.trails) trail.clear();
    this.shake = 0;
  }

  update(delta, fight = delta) {
    this.time += delta;
    this.effects.update(delta);
    for (const spell of Object.values(this.spells)) spell.update(fight * 1.55);
    this.shake *= Math.exp(-7 * delta);
  }

  dispose() {
    this.clear();
    const drop = (object) => object.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); o.dispose?.(); });
    for (const object of [this.effects.group, ...this.trails.map((t) => t.mesh), ...Object.values(this.spells).map((s) => s.group)]) {
      object.removeFromParent();
      drop(object);
    }
  }
}

