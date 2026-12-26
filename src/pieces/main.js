import { Box3, MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { failed } from '../models/notice.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createSound } from '../core/sound.js';
import { Arena, surroundings } from '../duel/arena.js';
import { Effects } from '../duel/effects.js';
import { dress } from '../duel/look.js';
import { Picture } from '../duel/picture.js';
import { Actor } from './actor.js';
import { Board } from './board.js';
import { Library } from './library.js';
import { ARMIES, RANKS } from './roster.js';
import { Show } from './show.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const query = new URLSearchParams(location.search);
const picked = (name) => document.querySelector(`[name=${name}]:checked`).value;
const name = (word) => word[0].toUpperCase() + word.slice(1);

class Page {
  constructor() {
    this.camera = new PerspectiveCamera(34, 1, 0.05, 140);
    this.picture = new Picture(canvas, this.camera, query.get('quality'));
    const { renderer, scene } = this.picture;
    renderer.info.autoReset = false; // count all the passes of one frame
    this.scene = scene;
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, minDistance: 0.7, maxDistance: 20, maxPolarAngle: 1.62 });
    this.arena = new Arena(scene, renderer, this.picture.level);
    this.effects = new Effects(scene, this.picture.level);
    this.sound = createSound();
    this.show = new Show(scene, this.effects, this.sound);
    this.library = new Library(import.meta.env.BASE_URL);
    this.light = {};
    this.view = null; // piece, lineup or board
    this.actors = [];
    this.seen = 0;
    this.wish = 0;
    this.frames = [];
    this.setQuality();
  }

  setQuality() {
    const { level } = this.picture;
    this.picture.setQuality();
    this.arena.setShadow(level.shadow);
    this.effects.setLevel(level);
    this.resize();
  }

  resize() {
    const { innerWidth: w, innerHeight: h } = window;
    const ratio = this.picture.resize(w, h);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.8 ? 46 : 34;
    this.camera.updateProjectionMatrix();
    this.effects.resize(h * ratio);
    this.show.resize(h * ratio);
    if (this.view) this.frame();
  }

  // ---------- Who is on stage ----------

  async model(army, rank, light) {
    const model = await this.library.get(army, rank, light);
    if (!model.dressed) {
      const { renderer } = this.picture;
      const environment = (this.light[army] ??= surroundings(renderer, army === 'volcano'));
      dress({ army, mesh: model.mesh }, Math.min(8, renderer.capabilities.getMaxAnisotropy()), environment);
      model.dressed = true;
    }
    return model;
  }

  clear() {
    for (const actor of this.actors) this.scene.remove(actor.group);
    if (this.board) this.scene.remove(this.board.group);
    this.actors = [];
    this.board = null;
    this.show.clear();
  }

  /** Bring on what the buttons ask for. Loads only what is not here yet. */
  async change() {
    const wish = ++this.wish;
    const view = picked('scene');
    if (view === 'lineup' && this.view !== 'lineup') document.querySelector('[name=model][value=light]').checked = true;
    const light = view === 'board' || picked('model') === 'light';
    const [army, rank] = [picked('army'), picked('rank')];
    const cast = view === 'piece' ? [[army, rank]] : ARMIES.flatMap((a) => RANKS.map((r) => [a, r]));
    $('status').textContent = view === 'piece' ? `Loading the ${name(army)} ${rank}` : 'Loading the pieces';
    $('status').hidden = false;
    let models;
    try {
      models = await Promise.all(cast.map(([a, r]) => this.model(a, r, light)));
    } catch (error) {
      console.error(error);
      if (wish === this.wish) failed($('status'), 'A piece could not be loaded. Check the connection, then reload or choose it again.');
      return;
    }
    if (wish !== this.wish) return; // something else was chosen meanwhile
    $('status').hidden = true;
    const action = this.actors[0]?.action;
    const same = view === 'piece' && this.view === 'piece';
    this.clear();
    if (view === 'board') {
      this.board = new Board(Object.fromEntries(cast.map(([a, r], i) => [`${a}-${r}`, models[i]])));
      this.scene.add(this.board.group);
    } else {
      this.actors = cast.map(([a, r], i) => new Actor(a, r, models[i].scene));
      if (view === 'lineup') this.#lineUp();
      for (const actor of this.actors) this.scene.add(actor.group);
    }
    this.library.tidy(new Set(models.map((m) => m.mesh)));
    this.arena.mood(view === 'piece' ? army : null);
    if (view === 'piece') this.show.prepare(army, rank);
    // Small and far away, dark armour needs more light to be told apart.
    this.picture.renderer.toneMappingExposure = { piece: 1.05, lineup: 1.25, board: 1.45 }[view];
    this.scene.fog.density = view === 'piece' ? 0.040 : 0.012; // these views stand far back
    this.stay = same && this.view === view;
    this.view = view;
    for (const item of document.querySelectorAll('[data-for]')) item.hidden = !item.dataset.for.split(' ').includes(view);
    $('reading').hidden = view !== 'board';
    this.frames = [];
    if (view === 'piece') this.play(same && action === 'walk' ? 'walk' : 'idle');
    if (!this.stay) this.near(false);
    else this.frame();
  }

  #lineUp() {
    const tall = this.camera.aspect < 0.8;
    this.actors.forEach((actor, i) => {
      const [army, rank] = [Math.floor(i / RANKS.length), i % RANKS.length];
      const step = 1.12;
      const wide = 1.05;
      // Side by side; a phone held upright gets one army behind the other.
      const place = tall ? rank - (RANKS.length - 1) / 2 : army === 0 ? rank - RANKS.length : rank + 1;
      const x = tall ? place * step : (place + (army === 0 ? 0.5 : -0.5)) * wide;
      actor.home = tall ? { x: x * (army ? 1 : 0.86), z: army ? -1.7 : 1.1, yaw: 0 } : { x, z: -0.08 * x * x + 0.9, yaw: -x * 0.09 };
      actor.offset = i * 1.37;
      actor.reset();
    });
  }

  // ---------- Camera ----------

  near(on) {
    this.closeUp = on;
    $('near').setAttribute('aria-pressed', String(on));
    $('above').setAttribute('aria-pressed', String(on));
    this.frame();
  }

  /** Step back while the sky opens over a bishop, and forward again; whoever turns the view keeps his angle. */
  #widen() {
    const { camera, controls } = this;
    this.#narrow();
    if (this.view !== 'piece') return;
    this.#beside();
    const { sky } = this.show;
    if (!sky || sky.share <= 0) return;
    const up = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const back = camera.position.clone().sub(controls.target);
    const [actor] = this.actors;
    // The piece, the square and the circle, seen from here; below them is room for the buttons.
    const spots = [actor.world(0, -1.2, 0), sky.target.clone().setY(sky.target.y - 1.2), actor.world(0, 2, 0), sky.target.clone(), sky.gate.clone().setY(sky.gate.y + 1.5), sky.gate.clone().setX(sky.gate.x + 1.9), sky.gate.clone().setX(sky.gate.x - 1.9)];
    const middle = new Box3().setFromPoints(spots).getCenter(new Vector3());
    const way = back.clone().normalize();
    const right = new Vector3().crossVectors(new Vector3(0, 1, 0), way).normalize();
    const over = new Vector3().crossVectors(way, right);
    let far = back.length();
    for (const spot of spots) {
      const d = spot.sub(middle);
      far = Math.max(far, d.dot(way) + 1.10 * Math.max(Math.abs(d.dot(right)) / (up * camera.aspect), Math.abs(d.dot(over)) / up));
    }
    const target = middle.sub(controls.target).multiplyScalar(sky.share);
    const move = target.clone().addScaledVector(way, (far - back.length()) * sky.share);
    controls.target.add(target);
    camera.position.add(move);
    camera.updateMatrixWorld();
    this.wider = { target, move };
  }

  /** A queen shoots at something far ahead, and what a king calls up stands far over him: look at it all from the side, then come back. */
  #beside() {
    const { target: post } = this.show;
    if (!post || post.share <= 0) return;
    const { camera, controls } = this;
    const [actor] = this.actors;
    const back = camera.position.clone().sub(controls.target);
    const shot = actor.world(0, 0, 1).sub(actor.world(0, 0, 0));
    const line = Math.atan2(shot.x, shot.z);
    const now = Math.atan2(back.x, back.z);
    const off = Math.atan2(Math.sin(now - line), Math.cos(now - line));
    // An archer turns her breast to one side: that is where to look from.
    const side = actor.army === 'ice' ? -1 : off < 0 ? -1 : 1;
    const turn = side * MathUtils.clamp(side * off, 1.05, 1.75) - off;
    const up = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const eyes = Math.max(actor.world(0, 0.95, 0).y, post.tall * 0.47);
    const middle = actor.world(0, 0.95, 0).lerp(post.foot, 0.5).setY(eyes);
    const wide = post.foot.distanceTo(actor.world(0, 0, 0)) * 0.95 + (post.tall ? 3.4 : 1.9);
    const far = Math.max(back.length(), wide / (2 * up * camera.aspect), 2.9 * actor.scale / (2 * up) + 0.8, post.tall * 1.16 / (2 * up) + 1.2);
    const target = middle.sub(controls.target).multiplyScalar(post.share);
    const place = back.clone().applyAxisAngle(new Vector3(0, 1, 0), turn * post.share).setLength(MathUtils.lerp(back.length(), far, post.share));
    const move = place.sub(back).add(target);
    controls.target.add(target);
    camera.position.add(move);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
    this.wider = { target, move };
  }

  #narrow() {
    if (!this.wider) return;
    this.controls.target.sub(this.wider.target);
    this.camera.position.sub(this.wider.move);
    this.wider = null;
  }

  /** Fit what is on stage into the window. */
  frame() {
    this.wider = null;
    const { camera, controls } = this;
    const up = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const fit = (wide, high) => Math.max(wide / (2 * up * camera.aspect), high / (2 * up));
    const narrow = camera.aspect < 0.8;
    let target;
    let way;
    let far;
    if (this.view === 'board') {
      const flat = this.closeUp;
      target = new Vector3(0, 0.25, narrow && !flat ? 0.2 : 0);
      way = flat ? new Vector3(0, 1, 0.001) : new Vector3(0.0, narrow ? 1.02 : 0.62, 1);
      far = fit(narrow && !flat ? 5.4 : narrow ? 5.6 : 5.9, flat ? (narrow ? 8 : 6.9) : 4.4) + (flat ? 0.6 : narrow ? 1.7 : 1.4);
    } else if (this.view === 'lineup') {
      target = new Vector3(0, narrow ? 1.0 : 1.12, 0);
      way = new Vector3(0, narrow ? 0.50 : 0.07, 1);
      far = narrow ? fit(RANKS.length * 1.22, 4) + 1.3 : fit(RANKS.length * 2 * 1.08 + 0.4, 3.6) + 0.6;
    } else {
      const [actor] = this.actors;
      const { scale, army } = actor;
      const turn = actor.group.rotation.y + (army === 'ice' ? -0.42 : 0.42);
      target = actor.middle.setY((this.closeUp ? 1.66 : 1.06) * scale);
      way = new Vector3(Math.sin(turn), this.closeUp ? 0.02 : 0.07, Math.cos(turn));
      far = (this.closeUp ? fit(0.95, 1.05) : fit(1.70, narrow ? 3.2 : 2.75)) * scale + 0.3;
    }
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(way.normalize(), far);
    controls.update();
  }

  // ---------- Movement ----------

  play(action) {
    for (const button of document.querySelectorAll('[data-action]')) button.setAttribute('aria-pressed', String(button.dataset.action === action));
    const [actor] = this.actors;
    if (!actor || this.view !== 'piece') return;
    this.show.clear();
    if (action === 'idle' && actor.action === 'idle') return;
    actor.play(action);
  }

  step(delta) {
    this.#narrow();
    this.seen += delta;
    this.arena.update(this.seen);
    for (const actor of this.actors) {
      const was = actor.middle;
      const action = actor.action;
      const happened = actor.update(delta);
      actor.body.mesh.material.userData.glow?.(this.seen);
      if (this.view !== 'piece') continue;
      this.show.follow(actor, happened, delta);
      // The camera goes with the piece, and keeps the angle that was chosen.
      if (actor.action === 'walk') {
        const moved = actor.middle.sub(was).setY(0);
        this.controls.target.add(moved);
        this.camera.position.add(moved);
      }
      if (action !== actor.action) for (const button of document.querySelectorAll('[data-action]')) button.setAttribute('aria-pressed', String(button.dataset.action === actor.action));
    }
    this.board?.update(delta);
    this.effects.update(delta);
    this.controls.update();
    this.#widen();
  }

  draw() {
    const { info } = this.picture.renderer;
    info.reset();
    this.picture.draw();
    this.triangles = info.render.triangles;
    this.calls = info.render.calls;
  }

  /** Frames per second over the last second or so, for the board. */
  read(delta) {
    if (this.view !== 'board') return;
    this.frames.push(delta);
    const time = this.frames.reduce((a, b) => a + b, 0);
    if (time < 1) return;
    const worst = Math.max(...this.frames);
    const { level } = this.picture;
    const { width, height } = canvas;
    $('reading').textContent = [
      `${(this.frames.length / time).toFixed(0).padStart(3)} frames per second`,
      `${(worst * 1000).toFixed(0).padStart(3)} ms slowest frame`,
      `${Math.round(this.triangles / 1000)}k triangles, ${this.calls} draws`,
      `${width} x ${height}, ${level.name} quality`,
    ].join('\n');
    this.frames = [];
  }

  run() {
    let last = null;
    this.picture.renderer.setAnimationLoop((now) => {
      const delta = last === null ? 0 : (now - last) / 1000;
      last = now;
      if (!this.view) return;
      if (this.picture.tooSlow(delta)) this.setQuality();
      this.step(Math.min(delta, 0.1));
      this.draw();
      this.read(delta);
    });
  }
}

function start() {
  $('ranks').insertAdjacentHTML('beforeend', RANKS.map((rank, i) => `<label class="choice"><input type="radio" name="rank" value="${rank}" ${i ? '' : 'checked'} /><span>${name(rank)}</span></label>`).join(''));
  const page = new Page();
  for (const input of document.querySelectorAll('[name=scene], [name=army], [name=rank], [name=model]')) input.onchange = () => page.change();
  for (const button of document.querySelectorAll('[data-action]')) button.onclick = () => page.play(button.dataset.action);
  $('near').onclick = () => page.near(!page.closeUp);
  $('above').onclick = () => page.near(!page.closeUp);
  const quiet = () => $('sound').setAttribute('aria-pressed', String(!page.sound.isMuted()));
  $('sound').onclick = () => { page.sound.setMuted(!page.sound.isMuted()); quiet(); };
  quiet();
  addEventListener('resize', () => page.resize());
  if (query.has('still')) window.piecesPage = page; // for taking pictures of exact moments
  else page.run();
  return page.change();
}

start();
