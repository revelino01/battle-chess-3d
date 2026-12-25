import { Color, CylinderGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { smooth } from '../duel/tracks.js';
import { Fissure, SPLIT } from './fissure.js';
import { Icicle, SPIRE } from './icicle.js';
import { Meteor } from './meteor.js';
import { leaves, Quiver } from './quiver.js';
import { ARENA } from './sizes.js';

const UP = new Vector3(0, 1, 0);
/** What the queens and the kings aim at here: a stone post, this far ahead for a queen and this tall in their own metres. A king's is one square ahead. */
const POST = { far: 3.4, high: 1.35, tall: 1.75, thick: 0.20 };
/** The icicle that fits round it. */
const ROUND = { wide: 0.42, knee: 1.05, high: 1.75 };
/** Seconds in the air, until the post falls apart, and until nothing is left. */
const FLIGHT = { ice: [0.24, 0.90, 1.35], volcano: [0.16, 0.50, 1.30] };
const STONE = new Color(0x57534f);
const AFTER = { ice: new Color(0xbfe2ff), volcano: new Color(0x120c0a) };

/** Sound, sparks and blade streaks for what a piece does. */
export class Show {
  constructor(scene, effects, sound) {
    Object.assign(this, { scene, effects, sound });
    this.time = 0;
    this.meteors = {};
    this.quivers = {};
    this.grounds = {};
    this.due = [];
  }

  clear() {
    for (const meteor of Object.values(this.meteors)) this.#rest(meteor);
    for (const quiver of Object.values(this.quivers)) quiver.stop();
    for (const ground of Object.values(this.grounds)) ground.stop();
    if (this.post) this.post.visible = false;
    this.range = null;
    for (const name of ['rumble', 'impact', 'draw', 'freeze', 'shatter', 'cleave', 'quake', 'erupt']) this.sound.stop?.(name);
    this.due = [];
    this.effects.clear();
  }

  follow(actor, happened, delta) {
    this.time += delta;
    const { effects, sound } = this;
    const { army, body } = actor;
    if (actor.action !== 'idle' && body.bladeLength) effects.trails[army].add(body.blade(0.25), body.blade(1), this.time);
    this.#spell(delta);
    if (actor.rank === 'queen') this.#shots(actor, delta);
    if (actor.rank === 'king') this.#breaks(actor, delta);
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

  /** Have a bishop's meteor, a queen's shots or a king's ground ready before they are needed. */
  prepare(army, rank) {
    if (rank === 'bishop') this.#meteor(army).warm();
    if (rank === 'queen' || rank === 'king') {
      (rank === 'queen' ? this.#quiver(army) : this.#ground(army)).warm();
      this.post.position.y = -60;
      this.post.visible = true;
    }
  }

  // ---------- The queens ----------

  #quiver(army) {
    if (!this.quivers[army]) {
      const quiver = (this.quivers[army] = new Quiver(army));
      quiver.particles = this.effects.level.particles;
      quiver.resize(this.pixels ?? 800);
      this.scene.add(quiver.group);
    }
    this.#stone();
    return this.quivers[army];
  }

  #stone() {
    if (!this.post) {
      const { thick, tall } = POST;
      this.post = new Mesh(new CylinderGeometry(thick, thick * 1.25, tall, 7, 5).translate(0, tall / 2, 0), new MeshStandardMaterial({ color: STONE, roughness: 0.85, flatShading: true }));
      this.post.castShadow = true;
      this.post.visible = false;
      this.scene.add(this.post);
    }
  }

  /** She begins: the post comes up in front of her, and her shots are worked out from her movement. */
  #range(actor) {
    const { army, body, scale, motions: { attack } } = actor;
    const quiver = this.#quiver(army);
    const { matrixWorld } = body.group;
    const foot = new Vector3(0, 0, POST.far).applyMatrix4(matrixWorld);
    const breast = new Vector3(0, POST.high, POST.far).applyMatrix4(matrixWorld);
    const way = foot.clone().sub(body.group.position).setY(0).normalize();
    const [flight, breaks, gone] = FLIGHT[army];
    const times = attack.events.filter((e) => e.type === 'loose' || e.type === 'bolt').map((e) => e.t);
    let nock = null;
    const shots = times.map((t, i) => {
      body.apply(actor.poseAt(t - 0.011));
      const { from, way: first, tail, long = i === times.length - 1 ? 0.42 : 0.32 } = leaves(body, matrixWorld);
      if (tail) nock = { tail, tip: from.clone() };
      const to = breast.clone().addScaledVector(way, -POST.thick * scale * 0.7);
      if (times.length > 1) to.add(new Vector3(way.z, 0, -way.x).multiplyScalar(0.10 * Math.sin(i * 2.4) * scale)).setY(to.y + 0.22 * Math.sin(i * 4.1) * scale);
      return { t, land: t + flight, long: tail ? long : long * ARENA, wide: 1.25, from, way: first, to };
    });
    body.apply(actor.now);
    const last = shots[shots.length - 1].land;
    this.range = { quiver, time: 0, last, foot, scale, breaks: last + breaks, gone: last + gone };
    quiver.start({ shots, unit: ARENA, victim: { foot, tall: POST.tall * scale / ARENA, breaks: last + breaks, gone: last + gone }, draw: nock && { ...nock, from: 1.25, to: times[0] } });
    this.post.scale.setScalar(scale);
  }

  #shots(actor, delta) {
    this.#quiver(actor.army).update();
    if (actor.action !== 'attack') {
      if (this.post.visible && !this.range && !this.quivers[actor.army].group.visible) this.post.visible = false;
      if (!this.range) return;
    } else if (!this.range) this.#range(actor);
    const { range, post } = this;
    range.time = actor.action === 'attack' ? actor.time : range.time + delta;
    const { time, last, breaks, gone, foot, scale, quiver } = range;
    quiver.show(time);
    const ice = actor.army === 'ice';
    const done = smooth((time - breaks) / (gone - breaks));
    post.visible = ice ? time < breaks : done < 1;
    post.position.copy(foot).setY(-POST.tall * scale * (1 - smooth(time / 0.45)));
    post.scale.set(scale, scale * (1 - done), scale);
    post.material.color.copy(STONE).lerp(AFTER[actor.army], smooth((time - last) / 0.45));
    post.material.roughness = ice ? 0.85 - 0.7 * smooth((time - last) / 0.45) : 0.85;
    if (time > gone + 1.5 && actor.action !== 'attack') {
      quiver.stop();
      post.visible = false;
      this.range = null;
    }
  }

  // ---------- The kings ----------

  #ground(army) {
    if (!this.grounds[army]) {
      const ground = (this.grounds[army] = army === 'ice' ? new Icicle() : new Fissure());
      ground.particles = this.effects.level.particles;
      ground.resize(this.pixels ?? 800);
      this.scene.add(ground.group);
    }
    this.#stone();
    return this.grounds[army];
  }

  /** The post stands one square ahead, and goes the way of any victim. */
  #breaks(actor, delta) {
    const { army, body, scale } = actor;
    const ground = this.#ground(army);
    ground.update();
    const { post } = this;
    if (actor.action === 'attack' && !this.range) {
      const foot = new Vector3(0, 0, ARENA / scale).applyMatrix4(body.group.matrixWorld);
      this.range = { ground, time: 0, foot, tall: army === 'ice' ? ROUND.high * ARENA : POST.tall * scale * 1.15, scale: scale * 0.92, hit: null, gone: Infinity };
    }
    const { range } = this;
    if (!range) {
      if (post.visible && !ground.group.visible) post.visible = false;
      return;
    }
    range.time = actor.action === 'attack' ? actor.time : range.time + delta;
    const { time, foot, hit } = range;
    const ice = army === 'ice';
    const s = hit === null ? -1 : time - hit;
    let low = POST.tall * (1 - smooth(time / 0.45));
    let hot = 0;
    post.visible = true;
    if (s >= 0) {
      ground.show(s);
      const { bursts, falls } = ground.times;
      if (ice) {
        low = -0.15 * ground.grown(s);
        post.visible = s < bursts;
      } else {
        const under = smooth((s - bursts - 0.16) / (falls - bursts));
        low = (POST.tall + 0.3) * under - 0.2 * smooth((s - bursts) / 0.12) * (1 - under);
        hot = smooth((s - bursts) / 0.4);
        post.visible = under < 1;
      }
    }
    post.position.copy(foot).setY(-low * range.scale);
    post.scale.setScalar(range.scale);
    post.material.color.copy(STONE).lerp(AFTER[army], hot);
    post.material.roughness = 0.85;
    if (time > range.gone + 1 && actor.action !== 'attack') {
      ground.stop();
      post.visible = false;
      this.range = null;
    }
  }

  cleave({ army }) {
    this.sound.play('cleave', { rate: army === 'ice' ? 1.12 : 0.92 });
  }

  /** His sword meets the floor: what comes out of it does the rest. */
  #strikes({ army, body }) {
    const { range } = this;
    const from = body.blade(1).setY(0);
    const { ground, foot } = range;
    range.hit = range.time;
    range.gone = range.time + ground.times.gone;
    ground.start({ from, to: foot, unit: ARENA, tall: POST.tall * range.scale / ARENA, fit: ROUND, times: (army === 'ice' ? SPIRE : SPLIT).full });
    body.gust(from.clone().sub(foot).setY(0.1 * ARENA), 0.10);
    return { from, foot, times: ground.times, later: (after, run) => this.due.push({ time: this.time + after, run }) };
  }

  quake(actor) {
    const { from, foot, times, later } = this.#strikes(actor);
    this.effects.finish('volcano', from, UP);
    this.effects.puff(from, { count: 18, speed: 2.4, size: 0.9, thick: 0.22 });
    this.sound.play('quake');
    this.sound.play('heavy', { volume: 0.9, rate: 0.5 });
    later(times.bursts, () => {
      this.effects.puff(foot, { count: 16, speed: 2.0, size: 1.0, thick: 0.2 });
      this.sound.play('erupt');
    });
    later(times.shuts[1] - 0.1, () => this.sound.play('heavy', { volume: 0.6, rate: 0.55 }));
  }

  rime(actor) {
    const { from, foot, times, later } = this.#strikes(actor);
    this.effects.puff(from, { count: 8, speed: 1.6, size: 0.6 });
    this.sound.play('heavy', { volume: 0.7, rate: 1.05 });
    later(times.runs, () => {
      this.effects.puff(foot, { count: 18, speed: 2.8, size: 0.9 });
      this.sound.play('quake', { volume: 0.9, rate: 1.45 });
      this.sound.play('freeze', { rate: 1.1 });
    });
    later(times.cracks, () => this.sound.play('clash', { volume: 0.35, rate: 1.9 }));
    later(times.bursts, () => {
      this.effects.finish('ice', foot.clone().setY(1.2), UP);
      this.sound.play('shatter', { rate: 0.92 });
    });
  }

  draw() {
    this.sound.play('draw', { volume: 0.9 });
  }

  loose({ army }) {
    const { breaks, last, quiver } = this.range;
    const later = (t, run) => this.due.push({ time: this.time + t - this.range.time, run });
    const at = quiver.shots[0].to;
    this.sound.play('loose');
    later(last, () => {
      this.effects.finish(army, at, UP);
      this.sound.play('pierce');
      this.sound.play('freeze', { volume: 0.8 });
    });
    later(breaks, () => { this.effects.finish(army, at, UP); this.sound.play('shatter'); });
  }

  bolt(actor, { n }) {
    const { shots } = this.range.quiver;
    const shot = shots[n];
    const last = n === shots.length - 1;
    this.sound.play('bolt', { volume: last ? 1 : 0.8, rate: (last ? 0.86 : 1) + 0.03 * (n % 3) });
    this.due.push({ time: this.time + shot.land - shot.t, run: () => {
      this.effects.clash(shot.to, UP, last ? 1 : 0.4);
      this.sound.play('pierce', { volume: last ? 1 : 0.65, rate: 0.92 + 0.05 * (n % 3) });
      if (last) this.sound.play('blast', { volume: 0.9, rate: 0.8 });
    } });
  }

  resize(pixels) {
    this.pixels = pixels;
    for (const meteor of Object.values(this.meteors)) {
      meteor.particles = this.effects.level.particles;
      meteor.resize(pixels);
    }
    for (const ground of Object.values(this.grounds)) {
      ground.particles = this.effects.level.particles;
      ground.resize(pixels);
    }
    for (const quiver of Object.values(this.quivers)) {
      quiver.particles = this.effects.level.particles;
      quiver.resize(pixels);
    }
  }

  /** The post that a queen or a king aims at, for as long as the camera should show it as well. */
  get target() {
    if (!this.range) return null;
    const { time, foot, scale, gone, tall = POST.tall * scale } = this.range;
    return { foot, top: foot.clone().setY(tall), share: smooth(time / 0.55) * (1 - smooth((time - gone + 0.3) / 0.9)) };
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
