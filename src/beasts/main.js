import { ACESFilmicToneMapping, Color, HalfFloatType, PCFShadowMap, PerspectiveCamera, SRGBColorSpace, Scene, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { createSound } from '../core/sound.js';
import { surroundings } from '../duel/arena.js';
import { standAt } from '../duel/choreography.js';
import { dress as dressPawn } from '../duel/look.js';
import { Pawn } from '../duel/pawn.js';
import { Governor, LEVELS, guessLevel } from '../duel/quality.js';
import { Clock, clamp01 } from '../duel/tracks.js';
import { ACTS } from './acts.js';
import { Effects } from './effects.js';
import { Field } from './field.js';
import { dress, fading } from './look.js';
import { SQUARE } from './rig.js';
import { View } from './view.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const query = new URLSearchParams(location.search);
const ROW = 0.5; // the rank where everything happens
const PAWN = 1.86; // metres

class Page {
  constructor() {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    Object.assign(this.renderer, { outputColorSpace: SRGBColorSpace, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1.12 });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.governor = new Governor(guessLevel({
      cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory, touch: matchMedia('(pointer: coarse)').matches, wanted: query.get('quality'),
    }));
    this.scene = new Scene();
    this.scene.background = new Color(0x05060a);
    this.camera = new PerspectiveCamera(34, 1, 0.05, 160);
    this.view = new View(this.camera);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, minDistance: 0.35, maxDistance: 14, maxPolarAngle: 1.60 });
    this.field = new Field(this.scene, this.renderer, this.level);
    this.effects = new Effects(this.scene, this.level);
    this.sound = createSound();
    this.loader = new GLTFLoader();
    this.loaded = new Map();
    this.choice = { piece: 'rook', army: 'ice', target: 'volcano', distance: 3, light: false };
    this.act = 'idle';
    this.shot = 'free';
    this.seen = 0;
    this.time = 0;
    this.last = null;
  }

  get level() {
    return LEVELS[this.governor.level];
  }

  get kind() {
    return ACTS[this.choice.piece];
  }

  // ---------- Models ----------

  model(path) {
    if (!this.loaded.has(path)) {
      const wait = this.loader.loadAsync(`${import.meta.env.BASE_URL}assets/${path}.glb`).then((gltf) => gltf.scene);
      wait.catch(() => this.loaded.delete(path));
      this.loaded.set(path, wait);
    }
    return this.loaded.get(path);
  }

  look(army) {
    this.looks ??= {};
    return this.looks[army] ??= surroundings(this.renderer, army === 'volcano');
  }

  get sharp() {
    return Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
  }

  async piece() {
    const { piece, army, light } = this.choice;
    const key = `${piece}-${army}${light ? '-light' : ''}`;
    this.pieces ??= {};
    if (!this.pieces[key]) {
      const scene = await this.model(`beasts/${key}`);
      const rig = ACTS[piece].make(army, scene);
      dress(rig, this.sharp, this.look(army), ACTS[piece].low);
      this.pieces[key] = rig;
    }
    return this.pieces[key];
  }

  async pawn(army) {
    this.pawns ??= {};
    if (!this.pawns[army]) {
      const pawn = new Pawn(army, await this.model(`duel/${army}`));
      dressPawn(pawn, this.sharp, this.look(army));
      fading(pawn);
      pawn.group.scale.setScalar(1 / SQUARE);
      this.pawns[army] = pawn;
    }
    return this.pawns[army];
  }

  /** Copies that stand in the way, to show that the rook flies over them. */
  async crowd(count) {
    this.others ??= [];
    while (this.others.length < count) {
      const army = this.others.length % 2 ? 'volcano' : 'ice';
      const pawn = await this.pawn(army);
      pawn.apply(standAt(1));
      pawn.resetCape();
      pawn.update(0);
      const copy = clone(pawn.group);
      copy.traverse((o) => { if (o.isSkinnedMesh) { o.frustumCulled = false; o.castShadow = true; } });
      this.others.push(copy);
    }
    return this.others.slice(0, count);
  }

  /** Put the chosen pieces on the board. */
  async cast() {
    const ticket = this.ticket = (this.ticket ?? 0) + 1;
    $('status').hidden = false;
    $('status').textContent = 'Loading the pieces';
    try {
      const [rig, pawn] = await Promise.all([this.piece(), this.pawn(this.choice.target)]);
      const between = this.kind.over && $('crowd').checked ? Math.min(3, this.choice.distance - 1) : 0;
      const others = await this.crowd(between);
      if (ticket !== this.ticket) return;
      for (const old of [this.rig, this.pawnNow, ...(this.crowdNow ?? [])]) if (old) this.scene.remove(old.group ?? old);
      Object.assign(this, { rig, pawnNow: pawn, crowdNow: others });
      this.scene.add(rig.group, pawn.group, ...others);
      $('status').hidden = true;
      this.start(this.act);
    } catch (error) {
      console.error(error);
      $('status').textContent = 'This piece could not be loaded. Please try again.';
    }
  }

  // ---------- Picture ----------

  setQuality() {
    const { level, renderer } = this;
    this.composer?.dispose();
    this.composer = null;
    if (level.bloom) {
      this.composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: level.samples }));
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.24, 0.45, 1.0));
      this.composer.addPass(new OutputPass());
    }
    this.field.setShadow(level.shadow);
    this.effects.setLevel(level);
    this.resize();
  }

  resize() {
    const { innerWidth: w, innerHeight: h } = window;
    const ratio = Math.min(window.devicePixelRatio || 1, this.level.pixels);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(w, h);
    }
    // The buttons cover the bottom, so the picture is composed above them.
    const cover = Math.min(0.34, ($('panel').offsetHeight + 16) / h);
    this.camera.setViewOffset(w, h, 0, h * cover * 0.42, w, h);
    this.view.frame(w / h);
    this.effects.resize(h * ratio);
    if (this.act === 'attack' && this.rig) this.#aim();
  }

  // ---------- Acts ----------

  start(act) {
    const { rig, kind, choice, effects } = this;
    if (!rig) return;
    this.act = act;
    this.seenAtStart = this.seen;
    effects.clear();
    rig.fate();
    this.pawnNow.fade(0);
    this.clock = new Clock($('slow').checked ? [{ from: -1, to: 99, rate: 0.3 }] : []);
    this.time = 0;
    this.calm = 0;
    this.previous = 0;
    // Ice comes from the left and looks right.
    const side = choice.army === 'ice' ? 1 : -1;
    const attack = act === 'attack';
    const first = attack ? Math.floor((7 - choice.distance) / 2) : 3;
    this.home = new Vector3(side * (first - 3.5), 0, ROW);
    this.goal = this.home.clone().add(new Vector3(side * choice.distance, 0, 0));
    rig.group.position.copy(this.home);
    rig.group.rotation.y = side * Math.PI / 2;
    const { pawnNow: pawn, crowdNow: crowd } = this;
    pawn.group.visible = attack;
    pawn.group.position.copy(this.goal);
    pawn.group.rotation.y = -side * Math.PI / 2;
    pawn.group.scale.setScalar(1 / SQUARE);
    pawn.apply(standAt(0));
    pawn.resetCape();
    crowd.forEach((o, i) => {
      o.visible = attack;
      const k = Math.round((i + 1) * choice.distance / (crowd.length + 1));
      o.position.set(this.home.x + side * k, 0, ROW);
      o.rotation.y = i % 2 ? -side * Math.PI / 2 : side * Math.PI / 2;
    });
    this.field.mood(attack ? null : choice.army);
    if (attack) {
      this.plan = kind.plan(rig, 0, choice.distance, { fast: $('fast').checked, room: (7.4 - first - choice.distance) * SQUARE, side: -side });
      this.clock = $('slow').checked ? new Clock([{ from: -1, to: 99, rate: 0.3 }, ...this.plan.slow.map((s) => ({ ...s, rate: 0.12 }))]) : this.plan.clock();
      this.field.focus((this.home.x + this.goal.x) / 2, ROW, Math.max(3.2, choice.distance / 2 + 2.0));
      this.#aim();
    } else {
      this.field.focus(this.home.x, ROW, 2.0);
    }
    this.pose(0);
    kind.reset?.(rig);
    this.setShot(attack && this.shot !== 'near' ? (this.wanted ?? 'film') : this.shot === 'film' ? 'free' : this.shot);
    for (const b of document.querySelectorAll('[data-act]')) b.setAttribute('aria-pressed', String(b.dataset.act === act));
  }

  /** Let the camera find its path for this capture. */
  #aim() {
    const { rig, kind, plan } = this;
    const samples = [];
    const end = plan.at.end;
    const stay = [this.goal.clone(), this.goal.clone().setY(PAWN / SQUARE)];
    for (let t = 0; t <= end + 0.05; t += end / 70) {
      kind.show(rig, plan, t, t);
      const points = kind.points(rig).map((p) => rig.world(p));
      samples.push({ t, points: t < plan.at.hit + 0.4 ? [...points, ...stay] : points });
    }
    const side = this.choice.army === 'ice' ? 1 : -1;
    const steep = this.view.narrow ? 52 : 0;
    const long = Math.min(1, this.choice.distance / 5);
    const turn = (v) => (v - steep * long) * side;
    const { at } = plan;
    this.view.plan(samples, [
      { t: 0, v: [turn(-30), 9] }, { t: at.lift ?? end * 0.3, v: [turn(-34), 5] }, { t: at.drop ?? end * 0.55, v: [turn(24), 6] },
      { t: at.hit, v: [turn(28), 9] }, { t: end, v: [turn(36), 13] },
    ]);
  }

  /** film (follows the capture), free (orbit) or near (close-up of the face). */
  setShot(shot) {
    const { rig, kind } = this;
    this.shot = shot === 'film' && this.act !== 'attack' ? 'free' : shot;
    this.controls.enabled = this.shot !== 'film';
    if (this.shot !== 'film' && rig) {
      const near = this.shot === 'near';
      const target = near ? rig.world(kind.face(rig)) : this.act === 'attack' ? this.home.clone().lerp(this.goal, 0.5).setY(0.9) : this.home.clone().setY((kind.middle + (this.act === 'move' ? kind.air ?? 0 : 0)) / SQUARE);
      const size = near ? 0.52 : this.act === 'attack' ? Math.max(3.4, this.choice.distance * 0.9 + 1.4) : kind.size * (this.act === 'move' ? kind.roam ?? 1 : 1) / SQUARE;
      const { position } = this.view.portrait(target, size, rig.group.rotation.y, (this.choice.army === 'ice' ? -1 : 1) * (near ? 0.75 : 0.62));
      this.controls.target.copy(target);
      this.camera.position.copy(position);
      this.controls.update();
    }
    for (const b of document.querySelectorAll('[data-shot]')) b.setAttribute('aria-pressed', String(b.dataset.shot === this.shot));
  }

  pose(t) {
    const { act, rig, kind, pawnNow: pawn } = this;
    if (act === 'attack') {
      kind.show(rig, this.plan, Math.min(t, this.plan.at.end), t);
      if (kind.strike) {
        kind.strike(this, t);
        return;
      }
      // What is under the tower goes down with it, out of sight.
      const foot = rig.p.tower.y;
      const over = rig.p.tower.clone().sub(this.plan.goal).setY(0).length() < 0.5;
      const left = t >= this.plan.at.hit ? 0 : over && t > this.plan.at.drop ? clamp01(foot / PAWN) : 1;
      pawn.group.visible = left > 0.04;
      pawn.group.scale.set(1 / SQUARE, Math.max(0.03, left) / SQUARE, 1 / SQUARE);
      if (pawn.group.visible) {
        const o = standAt(this.seen);
        o.head = [-0.75 * clamp01((t - this.plan.at.lift) / 0.5), 0, 0]; // it looks up
        pawn.apply(o);
      }
    } else if (act === 'death') rig.fate(kind.die(rig, Math.min(t, kind.dying.end)));
    else if (act === 'move') kind.go(rig, t);
    else kind.idle(rig, this.seen);
  }

  #events(from, to) {
    const { effects, sound, kind, rig, plan, choice } = this;
    const slow = this.clock.rateAt(to) < 0.6 ? 0.8 : 1;
    const list = this.act === 'attack' ? plan.events : kind.beats?.(rig, this.act, from, to) ?? [];
    for (const e of list) {
      if (!(e.t > from && e.t <= to)) continue;
      for (const [name, o] of kind.sounds[e.kind] ?? []) sound.play(name, { ...o, volume: o.volume * (e.volume ?? 1), rate: o.rate * slow });
      if (kind.effect) kind.effect(this, e);
      else this.#towerEffect(e);
    }
    if (this.act === 'death') {
      const passed = (t) => t > from && t <= to;
      if (passed(kind.dying.stiff)) sound.play(choice.army === 'ice' ? 'magic' : 'blast', { volume: 0.6, rate: 0.7 });
      if (passed(kind.dying.crumble + 0.35)) {
        sound.play('fall', { volume: 1, rate: 0.7 });
        sound.play('heavy', { volume: 0.7, rate: 0.6 });
        effects.cloud(this.home, 26, { speed: 1.5, size: 0.6, thick: 0.6, life: 1.8, warm: choice.army === 'volcano' ? 1 : 0.1 });
      }
      // Ice falls in splinters, ash drifts up.
      if (to > 1.3 && to < kind.dying.gone) {
        const spots = kind.points(rig);
        const at = rig.world(spots[Math.floor(effects.random() * 6)]);
        if (choice.army === 'ice') effects.burst(effects.shards.ice, at, 5, 0.6, { size: 0.016, life: 1.2, gravity: 4, drag: 0.6 }, { up: 0.6, wide: 0.08 });
        else effects.burst(effects.sparks.volcano, at, 6, 0.5, { size: 0.008, life: 1.3, gravity: -0.5, drag: 1.2 }, { up: 0.6, wide: 0.10 });
      }
    }
  }

  #towerEffect({ kind: what }) {
    const { effects, view, rig, choice, goal, home } = this;
    const warm = choice.army === 'volcano' ? 1 : 0.1;
    const foot = rig.world(rig.p.tower);
    if (what === 'impact') {
      effects.impact(choice.army, choice.target, goal);
      view.shake = 0.055;
    } else if (what === 'loose') {
      effects.cloud(home, 16, { speed: 1.4, size: 0.42, thick: 0.45, wide: 0.32, warm });
      effects.burst(effects.rubble[choice.army], home, 10, 1.1, { size: 0.016, life: 1.1, gravity: 8, drag: 0.8 }, { up: 0.6, wide: 0.34 });
      view.shake = 0.012;
    } else if (what === 'beat') {
      // The wings push the air down; near the ground it shows.
      const low = Math.max(0, 1 - foot.y / 2.4);
      if (low > 0.1) effects.cloud(foot.clone().setY(0), Math.round(12 * low), { speed: 2.6 * low + 0.6, size: 0.5, thick: 0.26 * low, wide: 0.55, warm });
    } else if (what === 'claws') {
      const top = rig.world(rig.p.tower.clone().add(rig.crown));
      effects.cloud(top, 6, { speed: 0.6, size: 0.22, thick: 0.30, wide: 0.24, warm });
      view.shake = 0.008;
    }
  }

  step(delta) {
    this.seen += delta;
    this.view.update(delta);
    this.field.update(this.seen);
    if (!this.rig) return;
    this.rig.glow(this.seen);
    this.pawnNow.glow(this.seen);
    const before = this.clock.time;
    const end = this.act === 'attack' ? this.plan.at.end : this.act === 'death' ? this.kind.dying.end : Infinity;
    if (before < end) this.clock.advance(delta);
    else this.calm += delta;
    const t = this.clock.time;
    const passed = before < end ? t - before : delta;
    this.pose(this.act === 'attack' && t >= end ? end + this.calm : t);
    this.kind.follow?.(this.rig, passed);
    this.rig.write();
    if (this.pawnNow.group.visible) this.pawnNow.update(passed);
    this.#events(before, Math.min(t, end + 0.001));
    this.effects.update(passed);
    if (this.shot === 'film') this.view.film(Math.min(t, end), Math.min(this.calm, 40));
    else {
      if (this.shot === 'near') {
        const face = this.rig.world(this.kind.face(this.rig));
        const by = face.clone().sub(this.controls.target).multiplyScalar(1 - Math.exp(-6 * delta));
        this.controls.target.add(by);
        this.camera.position.add(by);
      }
      this.controls.update();
    }
    if (this.calm > (this.act === 'death' ? 1.6 : 2.6) && $('loop').checked) this.start(this.act);
  }

  draw() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  run() {
    this.renderer.setAnimationLoop((now) => {
      const delta = this.last === null ? 0 : (now - this.last) / 1000;
      this.last = now;
      if (!query.has('quality') && this.governor.frame(delta)) this.setQuality();
      this.step(Math.min(delta, 0.1));
      this.draw();
    });
  }
}

async function start() {
  const page = new Page();
  for (const name of ['piece', 'army', 'target', 'detail']) {
    for (const input of document.querySelectorAll(`[name=${name}]`)) {
      input.disabled = name === 'piece' && !ACTS[input.value];
      if (query.get(name) === input.value) input.checked = true;
      input.onchange = () => { read(); page.cast(); };
    }
  }
  if (query.has('distance')) $('distance').value = query.get('distance');
  const read = () => {
    const pick = (name) => document.querySelector(`[name=${name}]:checked`).value;
    Object.assign(page.choice, { piece: pick('piece'), army: pick('army'), target: pick('target'), light: pick('detail') === 'light', distance: Number($('distance').value) });
    $('far').textContent = $('distance').value;
    const { move, over } = page.kind;
    document.querySelector('[data-act=move]').textContent = move;
    $('crowd').closest('label').hidden = !over;
  };
  read();
  page.setQuality();
  await page.cast();
  for (const b of document.querySelectorAll('[data-act]')) b.onclick = () => page.start(b.dataset.act);
  for (const b of document.querySelectorAll('[data-shot]')) {
    b.onclick = () => {
      page.wanted = b.dataset.shot;
      if (b.dataset.shot === 'film' && page.act !== 'attack') page.start('attack');
      else page.setShot(b.dataset.shot);
    };
  }
  $('distance').oninput = () => { $('far').textContent = $('distance').value; };
  $('distance').onchange = () => { read(); page.act = 'attack'; page.cast(); };
  $('crowd').onchange = () => page.cast();
  for (const id of ['slow', 'fast']) $(id).onchange = () => page.start(page.act);
  $('sound').checked = !page.sound.isMuted();
  $('sound').onchange = () => page.sound.setMuted(!$('sound').checked);
  addEventListener('resize', () => page.resize());
  if (query.has('still')) { // for taking pictures of exact moments
    window.beastPage = page;
    return;
  }
  page.run();
}

start();
