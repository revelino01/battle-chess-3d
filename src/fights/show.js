// Sound, sparks, dust and shaking for what happens in a scene.
import { Vector3 } from 'three';
import { ACTS } from '../beasts/acts.js';
import { Effects } from '../beasts/effects.js';
import { TINT, Trail } from '../duel/effects.js';
import { ARMY } from '../models/store.js';
import { Fissure } from '../pieces/fissure.js';
import { Icicle } from '../pieces/icicle.js';
import { Meteor } from '../pieces/meteor.js';
import { Quiver } from '../pieces/quiver.js';

const warmth = (army) => (army === 'volcano' ? 1 : 0.1);

/** Sounds that may outlast a fight that is skipped. */
const LONG = ['rumble', 'impact', 'draw', 'freeze', 'shatter', 'cleave', 'quake', 'erupt'];

export class Show {
  constructor(scene, sound, level) {
    this.scene = scene;
    this.sound = sound ?? { play() {} };
    this.effects = new Effects(scene, level);
    // The cold side of the board is White's, the hot one Black's.
    for (const w of this.effects.weather) { w.rotation.y = Math.PI / 2; w.scale.set(1.35, 1.3, 1.7); }
    this.trails = [new Trail(TINT.ice.trail), new Trail(TINT.volcano.trail)];
    for (const trail of this.trails) scene.add(trail.mesh);
    // Both are built once and used again for every capture by a bishop.
    this.meteors = { ice: new Meteor('ice'), volcano: new Meteor('volcano') };
    // And what the queens shoot.
    this.quivers = { ice: new Quiver('ice'), volcano: new Quiver('volcano') };
    // And what the kings bring out of the ground.
    this.grounds = { ice: new Icicle(), volcano: new Fissure() };
    this.spells = [this.meteors, this.quivers, this.grounds].flatMap(Object.values);
    for (const spell of this.spells) scene.add(spell.group);
    this.calm = false; // the system asks for less movement
    this.setLevel(level);
    this.shake = 0;
    this.time = 0;
  }

  setLevel(level) {
    this.level = level;
    this.effects.setLevel(level);
    for (const spell of this.spells) spell.particles = level.particles;
    this.warm(); // another level draws with other shaders
  }

  resize(pixels) {
    this.effects.resize(pixels);
    for (const spell of this.spells) spell.resize(pixels);
  }

  warm() {
    this.effects.warm();
    for (const spell of this.spells) spell.warm();
  }

  play(name, volume = 1, rate = 1) {
    try {
      this.sound.play(name, { volume, rate });
    } catch { /* a fight goes on without sound */ }
  }

  /** The streaks of quick blades. */
  follow(fighter, time) {
    if (!fighter.body?.bladeLength || fighter.type === 'b') return;
    const i = fighter.army === 'ice' ? 0 : 1;
    // Half as large as in the arena, so half as fast to the eye.
    this.trails[i].add(fighter.body.blade(0.25), fighter.body.blade(1), time * 0.55);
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
      case 'summon':
        effects.cloud(attacker.body.blade(0).setY(0.03), 9, { speed: 0.9, size: 0.30, thick: 0.35, life: 0.8, wide: 0.06, warm: warmth(by) });
        effects.burst(effects.sparks[by], attacker.body.ring.at, 24, 1.3, { size: 0.008, life: 0.5, gravity: -1.0, drag: 1.8, stretch: 0.8 }, { up: 1.0, wide: 0.12 });
        this.shake = Math.max(this.shake, 0.014);
        this.play('heavy', 0.75, by === 'ice' ? 0.95 : 0.7);
        this.play('magic', 0.6, by === 'ice' ? 1.0 : 0.62);
        this.play('rumble', by === 'ice' ? 0.75 : 1, event.quick ? 2.6 : by === 'ice' ? 1.08 : 0.96);
        break;
      case 'seal': this.play('magic', 0.5, by === 'ice' ? 1.35 : 0.5); break;
      case 'breach':
        this.play(by === 'ice' ? 'blast' : 'heavy', 0.55, by === 'ice' ? 1.5 : 0.5);
        this.play('swing', 0.9, by === 'ice' ? 0.75 : 0.45);
        break;
      case 'meteor': this.#lands(by, on, at); break;
      case 'shatter': {
        const cold = by === 'ice';
        // It broke as ice or ash, so nothing in its own colours flies.
        if (cold) effects.burst(effects.shards.ice, at, 90, 2.9, { size: 0.027, life: 0.95, gravity: 7, drag: 0.8 }, { up: 0.6, wide: 0.20 });
        else effects.burst(effects.sparks.volcano, at, 26, 1.0, { size: 0.008, life: 0.9, gravity: 1.2, drag: 1.4 }, { up: 0.5, wide: 0.20 });
        this.shake = Math.max(this.shake, cold ? 0.012 : 0.004);
        this.play(cold ? 'blast' : 'fall', cold ? 0.9 : 0.6, cold ? 1.3 : 0.7);
        this.play(cold ? 'clash' : 'swing', 0.45, cold ? 1.5 : 0.4);
        break;
      }
      // ---------- The queens ----------
      case 'bow-draw': this.play('draw', 0.9, event.quick ? 2.2 : 1); break;
      case 'bow-loose':
        this.glow(at, by, 1.6);
        this.play('loose', 1, 1);
        break;
      case 'bow-hit':
        effects.burst(effects.shards[on], at, 26, 1.7, { size: 0.016, life: 0.8, gravity: 6, drag: 1.0 }, { up: 0.5, wide: 0.03 });
        this.glow(at, by, 2.6);
        this.shake = Math.max(this.shake, 0.020);
        this.play('pierce', 1, tone(1));
        this.play('hit', 0.6, tone(1.1));
        break;
      case 'bow-freeze': this.play('freeze', 0.8, event.quick ? 1.8 : 1.15); break;
      case 'bow-break':
        // It breaks as ice, so nothing in its own colours flies.
        effects.burst(effects.shards.ice, at, 120, 2.5, { size: 0.030, life: 1.1, gravity: 7, drag: 0.8 }, { up: 0.6, wide: 0.22 });
        this.shake = Math.max(this.shake, 0.014);
        this.play('shatter', 1, 1.1);
        break;
      case 'bolt-loose':
        this.glow(at, by, event.last ? 2.6 : 1.6);
        this.play('bolt', event.last ? 1 : 0.8, (event.last ? 0.86 : 1) + 0.03 * (event.n % 3));
        break;
      case 'bolt-hit':
        effects.burst(effects.shards[on], at, event.last ? 22 : 9, 1.6, { size: 0.014, life: 0.7, gravity: 6, drag: 1.0 }, { up: 0.5, wide: 0.03 });
        this.shake = Math.max(this.shake, event.last ? 0.030 : 0.009);
        this.play('pierce', event.last ? 1 : 0.65, 0.92 + 0.05 * (event.n % 3));
        break;
      case 'bolt-fire':
        effects.cloud(at, 10, { speed: 1.6, size: 0.46, thick: 0.35, life: 0.9, wide: 0.2, warm: 1 });
        this.glow(at.clone().add(new Vector3(0, 0.3, 0.3)), by, 6);
        this.play('blast', 0.9, 0.8);
        break;
      case 'bolt-ash':
        effects.cloud(at.clone().setY(0.04), 9, { speed: 0.7, size: 0.34, thick: 0.35, life: 1.0, wide: 0.18, warm: 1 });
        this.play('fall', 0.45, 0.7);
        break;
      // ---------- The kings ----------
      case 'cleave': this.play('cleave', 1, event.quick ? 1.5 : by === 'ice' ? 1.12 : 0.92); break;
      case 'quake':
        // Everything on the floor is blown outwards.
        effects.burst(effects.rubble.volcano, at, 40, 3.4, { size: 0.034, life: 1.2, gravity: 8, drag: 0.7 }, { up: 0.9, wide: 0.10 });
        effects.burst(effects.sparks.volcano, at, 46, 3.0, { size: 0.010, life: 0.5, gravity: 5, drag: 2.0, stretch: 0.9 }, { up: 0.5, wide: 0.05 });
        effects.cloud(at, 18, { speed: 3.6, size: 0.60, thick: 0.44, life: 1.0, wide: 0.12, warm: 0.6 });
        effects.shock(by, at, 1.9, 0.12);
        attacker.body?.gust(new Vector3(attacker.group.position.x - at.x, 0.05, attacker.group.position.z - at.z).setY(0.10), 0.10);
        this.shake = Math.max(this.shake, 0.13);
        this.play('quake', 1, event.quick ? 1.5 : 0.94);
        this.play('heavy', 0.9, 0.5);
        break;
      case 'erupt':
        effects.burst(effects.rubble.volcano, at, 50, 4.6, { size: 0.040, life: 1.4, gravity: 7, drag: 0.6 }, { up: 1.9, wide: 0.40 });
        effects.cloud(at, 22, { speed: 4.2, size: 0.85, thick: 0.42, life: 1.2, wide: 0.70, warm: 1 });
        effects.shock(by, at, 3.0, 0.12);
        attacker.body?.gust(new Vector3(attacker.group.position.x - at.x, 0, attacker.group.position.z - at.z).setY(0.12), 0.10);
        this.shake = Math.max(this.shake, 0.17);
        this.play('erupt', 1, event.quick ? 1.5 : 0.9);
        this.play('impact', 0.7, 0.75);
        break;
      case 'shut':
        effects.cloud(at, 12, { speed: 1.6, size: 0.45, thick: 0.30, life: 0.8, wide: 0.45, warm: 0.7 });
        this.shake = Math.max(this.shake, 0.035);
        this.play('heavy', 0.8, 0.5);
        break;
      case 'rime':
        effects.burst(effects.shards.ice, at, 30, 2.4, { size: 0.022, life: 0.8, gravity: 7, drag: 0.8 }, { up: 0.8, wide: 0.06 });
        effects.cloud(at, 8, { speed: 1.8, size: 0.36, thick: 0.32, life: 0.7, wide: 0.06, warm: 0 });
        this.shake = Math.max(this.shake, 0.035);
        this.play('heavy', 0.7, 1.05);
        break;
      case 'spire':
        effects.cloud(at.clone().setY(0.05), 26, { speed: 5.0, size: 0.85, thick: 0.40, life: 1.1, wide: 1.0, warm: 0 });
        effects.burst(effects.shards.ice, at, 60, 4.2, { size: 0.036, life: 1.0, gravity: 8, drag: 0.8 }, { up: 0.9, wide: 1.0 });
        effects.shock(by, at, 3.0, 0.14);
        attacker.body?.gust(new Vector3(attacker.group.position.x - at.x, 0, attacker.group.position.z - at.z).setY(0.08), 0.10);
        this.shake = Math.max(this.shake, 0.16);
        this.play('quake', 1, event.quick ? 2 : 1.35);
        this.play('freeze', 1, event.quick ? 1.8 : 1.0);
        break;
      case 'crack':
        effects.burst(effects.shards.ice, at, 14, 1.8, { size: 0.018, life: 0.6, gravity: 7, drag: 1 }, { up: 0.3, wide: 0.75 });
        this.shake = Math.max(this.shake, 0.014 * event.power);
        this.play('clash', 0.35 * event.power, tone(2.1 - 0.4 * event.power));
        break;
      case 'burst':
        effects.burst(effects.shards.ice, at, 170, 4.8, { size: 0.042, life: 1.2, gravity: 7, drag: 0.8 }, { up: 0.7, wide: 0.70 });
        effects.cloud(at.clone().setY(0.1), 26, { speed: 5.4, size: 0.85, thick: 0.34, life: 1.1, wide: 0.90, warm: 0 });
        attacker.body?.gust(new Vector3(attacker.group.position.x - at.x, 0, attacker.group.position.z - at.z).setY(0.08), 0.08);
        this.shake = Math.max(this.shake, 0.11);
        this.play('shatter', 1, event.quick ? 1.3 : 0.85);
        this.play('impact', 0.5, 1.3);
        break;
      case 'crash': // the last great pieces are down
        effects.cloud(at.clone().setY(0.05), 12, { speed: 2.4, size: 0.55, thick: 0.28, life: 0.8, wide: 0.9, warm: 0 });
        this.shake = Math.max(this.shake, 0.05);
        this.play('heavy', 0.6, 0.8);
        break;
      case 'home':
        if (at) effects.burst(effects.sparks[by], at, 14, 0.8, { size: 0.007, life: 0.4, gravity: 1, drag: 2 }, { up: 0.3, wide: 0.10 });
        this.play('select', 0.7, by === 'ice' ? 1.2 : 0.7);
        break;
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

  /** The meteor has struck: what the ground and the air answer. */
  #lands(by, on, at) {
    const { effects } = this;
    const cold = by === 'ice';
    if (cold) {
      // Hard and dry: everything flies low and far.
      effects.burst(effects.shards.ice, at, 90, 4.2, { size: 0.034, life: 1.1, gravity: 8, drag: 0.8 }, { up: 0.45, wide: 0.24 });
      effects.cloud(at, 16, { speed: 3.4, size: 0.62, thick: 0.40, life: 1.0, wide: 0.30, warm: 0 });
    } else {
      // Heavy: smoke rolls out, stones go up.
      effects.burst(effects.rubble.volcano, at, 46, 3.4, { size: 0.036, life: 1.5, gravity: 7, drag: 0.6 }, { up: 1.3, wide: 0.26 });
      effects.cloud(at, 24, { speed: 3.0, size: 0.70, thick: 0.55, life: 1.2, wide: 0.42, warm: 1 });
    }
    effects.shock(by, at, cold ? 1.7 : 2.1, 0.24);
    this.glow(at.clone().add(new Vector3(0, 0.5, 0.4)), by, cold ? 5 : 8);
    this.shake = Math.max(this.shake, cold ? 0.042 : 0.060);
    this.play('impact', cold ? 0.85 : 1, cold ? 1.22 : 0.9);
    this.play('blast', cold ? 0.9 : 0.4, cold ? 0.85 : 0.5);
    this.play(cold ? 'clash' : 'heavy', cold ? 0.5 : 0.9, cold ? 1.3 : 0.55);
  }

  /** Light from the spell. The lamp is always there, so nothing has to be compiled; Low does without it. */
  glow(at, army, power) {
    if (!this.level.light) return;
    this.effects.light(at, TINT[army].flash, power * (this.calm ? 0.3 : 1));
  }

  #sounds(kind, what, slow) {
    for (const [name, o] of ACTS[kind].sounds[what] ?? []) this.play(name, o.volume, o.rate * (slow < 0.6 ? 0.8 : 1));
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
    for (const spell of this.spells) spell.stop();
    try {
      for (const name of LONG) this.sound.stop?.(name);
    } catch { /* silence will come by itself */ }
    this.effects.clear();
    for (const trail of this.trails) trail.clear();
    this.shake = 0;
  }

  update(delta) {
    this.time += delta;
    this.effects.update(delta);
    for (const spell of this.spells) spell.update();
    for (const [army, meteor] of Object.entries(this.meteors)) {
      const { time, times } = meteor;
      // It lights what it flies over.
      if (time === null || time < times.breach || time > times.hit) continue;
      const at = meteor.point(time);
      this.glow(at.add(new Vector3(0, 0.3, 0)), army, 4 * Math.max(0, 1 - at.y / 3.2));
    }
    // What the kings bring out of the ground shines on them.
    for (const [army, ground] of Object.entries(this.grounds)) {
      const light = ground.on && ground.time !== null ? ground.light(ground.time) : null;
      if (light) this.glow(light.at, army, light.power);
    }
    this.shake *= Math.exp(-7 * delta);
  }

  dispose() {
    this.clear();
    const drop = (object) => object.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); o.dispose?.(); });
    for (const spell of this.spells) spell.dispose();
    for (const object of [this.effects.group, ...this.trails.map((t) => t.mesh)]) {
      object.removeFromParent();
      drop(object);
    }
  }
}

