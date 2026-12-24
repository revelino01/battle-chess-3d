import { ACESFilmicToneMapping, Color, HalfFloatType, PCFShadowMap, PerspectiveCamera, SRGBColorSpace, Scene, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { createSound } from '../core/sound.js';
import { Arena, surroundings } from './arena.js';
import { CONTACTS, END, FINAL, FOOTFALLS, KNEES, LANDS, SLOW, SWINGS } from './choreography.js';
import { Duel } from './duel.js';
import { Effects } from './effects.js';
import { dress } from './look.js';
import { Pawn } from './pawn.js';
import { Governor, LEVELS, guessLevel } from './quality.js';
import { Clock, smooth } from './tracks.js';
import { View } from './view.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const query = new URLSearchParams(location.search);
const REST = 3.2; // seconds of calm before a replay, when replay is on

class Page {
  constructor() {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.governor = new Governor(guessLevel({
      cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory, touch: matchMedia('(pointer: coarse)').matches, wanted: query.get('quality'),
    }));
    this.scene = new Scene();
    this.scene.background = new Color(0x05060a);
    this.camera = new PerspectiveCamera(34, 1, 0.05, 140);
    this.view = new View(this.camera);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, minDistance: 0.7, maxDistance: 9, maxPolarAngle: 1.62, enabled: false });
    this.arena = new Arena(this.scene, this.renderer, this.level);
    this.effects = new Effects(this.scene, this.level);
    this.sound = createSound();
    this.clock = new Clock(SLOW);
    this.mode = 'film';
    this.seen = 0;
    this.calm = 0;
    this.last = null;
  }

  get level() {
    return LEVELS[this.governor.level];
  }

  async load() {
    const loader = new GLTFLoader();
    const base = `${import.meta.env.BASE_URL}assets/duel/`;
    const [ice, volcano] = await Promise.all(['ice', 'volcano'].map((army) => loader.loadAsync(`${base}${army}.glb`)));
    this.pawns = { ice: new Pawn('ice', ice.scene), volcano: new Pawn('volcano', volcano.scene) };
    for (const pawn of Object.values(this.pawns)) {
      dress(pawn, Math.min(8, this.renderer.capabilities.getMaxAnisotropy()), surroundings(this.renderer, pawn.army === 'volcano'));
      this.scene.add(pawn.group);
    }
    this.duel = new Duel(this.pawns);
    this.setQuality();
    this.restart();
  }

  // ---------- Picture ----------

  setQuality() {
    const { level, renderer } = this;
    this.composer?.dispose();
    this.composer = null;
    if (level.bloom) {
      const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: level.samples });
      this.composer = new EffectComposer(renderer, target);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new Vector2(1, 1), 0.24, 0.45, 1.0);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
    this.arena.setShadow(level.shadow);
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
    this.view.frame(w / h);
    this.effects.resize(h * ratio);
  }

  // ---------- The fight ----------

  restart() {
    this.clock.slow = $('slow').checked ? [{ from: -1, to: 99, rate: 0.35 }, { ...SLOW[0], rate: 0.12 }] : SLOW;
    this.clock.time = 0;
    this.previous = 0;
    this.calm = 0;
    this.effects.clear();
    for (const pawn of Object.values(this.pawns)) pawn.mark(null, 0);
    this.#pose(0);
    for (const pawn of Object.values(this.pawns)) pawn.resetCape();
  }

  setWinner(army) {
    this.duel.setWinner(army);
    if (this.mode === 'ice' || this.mode === 'volcano') this.setMode('film');
    this.restart();
  }

  /** film, free (orbit during the duel), ice or volcano (look at one pawn). */
  setMode(mode, near = false) {
    const was = this.mode;
    this.mode = mode;
    this.controls.enabled = mode !== 'film';
    const single = mode === 'ice' || mode === 'volcano';
    this.arena.mood(single ? mode : null);
    if (single) {
      this.effects.clear();
      for (const pawn of Object.values(this.pawns)) pawn.mark(null, 0);
      this.duel.stand(this.seen, 1.6);
      if (was !== 'ice' && was !== 'volcano') for (const pawn of Object.values(this.pawns)) pawn.resetCape();
      const { target, position } = this.view.portrait(this.pawns[mode], near);
      this.controls.target.copy(target);
      this.camera.position.copy(position);
      this.controls.update();
    } else if (was === 'ice' || was === 'volcano') {
      this.restart();
    }
    if (mode === 'free') this.controls.target.set(0, 1.0, 0);
    for (const button of document.querySelectorAll('[data-mode]')) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode && (button.dataset.near === 'yes') === (single && near)));
    }
  }

  #pose(t) {
    this.duel.poseTo(Math.min(t, END + 0.3));
  }

  /** Everything that happens once, when the clock passes it. */
  #events(from, to) {
    const passed = (t) => t > from && t <= to;
    const slow = this.clock.rateAt(to) < 0.6 ? 0.72 : 1;
    const { effects, sound, duel, view } = this;
    for (const t of SWINGS) if (passed(t)) sound.play('swing', { rate: slow });
    for (const t of FOOTFALLS) {
      if (!passed(t)) continue;
      sound.play('step', { volume: 0.55, rate: 0.9 * slow });
    }
    for (const contact of CONTACTS) {
      if (!passed(contact.t)) continue;
      const attacker = duel[contact.by];
      const defender = contact.by === 'victor' ? duel.fallen : duel.victor;
      // Two shields meet halfway between their handles.
      const at = contact.with === 'shield' ? defender.shieldPoint(...contact.spot, 0.135) : duel.target(contact, defender);
      if (contact.final) {
        const normal = attacker.chest().sub(defender.chest()).setY(0.25).normalize();
        effects.finish(attacker.army, at, normal);
        this.wound = { at: defender.pointOn('spine_03', new Vector3(0, 1.35, 0.15)), time: contact.t };
        sound.play('hit', { volume: 1, rate: 0.8 });
        sound.play('heavy', { volume: 0.55, rate: 0.75 });
        sound.play(attacker.army === 'ice' ? 'magic' : 'blast', { volume: 0.5, rate: attacker.army === 'ice' ? 0.9 : 0.7 });
        view.shake = 0.030;
      } else {
        // Between two shields the sparks can only escape round the edges.
        effects.clash(at, contact.with === 'shield' ? new Vector3(0, 0.8, 0.7) : defender.shieldNormal(), contact.power);
        sound.play(contact.with === 'shield' ? 'heavy' : 'clash', { volume: 0.7 + contact.power * 0.3 });
        view.shake = 0.013 * contact.power;
      }
    }
    if (passed(KNEES)) {
      sound.play('step', { volume: 0.9, rate: 0.6 });
      effects.puff(duel.fallen.p.pelvis.clone().applyMatrix4(duel.fallen.group.matrixWorld).setY(0.03));
    }
    if (passed(LANDS)) {
      sound.play('fall', { volume: 1, rate: 0.9 });
      sound.play('clash', { volume: 0.25, rate: 0.7 });
      view.shake = 0.010;
      const { fallen } = duel;
      for (const bone of ['pelvis', 'spine_03', 'head']) effects.puff(fallen.p[bone].clone().applyMatrix4(fallen.group.matrixWorld).setY(0.03), { count: 7, speed: 1.1, size: 0.6 });
    }
  }

  step(delta) {
    this.seen += delta;
    this.view.update(delta);
    this.arena.update(this.seen);
    const { pawns, effects } = this;
    for (const pawn of Object.values(pawns)) pawn.glow(this.seen);
    if (this.mode === 'ice' || this.mode === 'volcano') {
      this.duel.stand(this.seen, 1.6);
      for (const pawn of Object.values(pawns)) pawn.update(delta);
      effects.update(delta);
      this.controls.update();
      return;
    }
    const before = this.clock.time;
    if (before < END) this.clock.advance(delta);
    else this.calm += delta;
    const t = this.clock.time;
    const passed = before < END ? t - before : delta;
    this.#pose(t);
    this.#events(before, t);
    for (const [army, pawn] of Object.entries(pawns)) {
      pawn.update(passed);
      if (t < END) effects.trails[army].add(pawn.blade(0.22), pawn.blade(1), t);
    }
    if (t > FINAL) {
      const { fallen } = this.duel;
      const at = fallen.pointOn('spine_03', new Vector3(0, 1.35, 0.15));
      fallen.mark(at, 0.12 + 1.13 * smooth((t - FINAL) / 2.4));
    }
    effects.update(passed);
    if (this.mode === 'film') this.view.film(t, this.duel.winner === 'ice' ? 1 : -1, Math.min(this.calm, 60) * 0.5);
    else this.controls.update();
    if (this.calm > REST && $('loop').checked) this.restart();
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
  const status = $('status');
  try {
    await page.load();
  } catch (error) {
    console.error(error);
    status.textContent = 'The fighters could not be loaded. Please reload the page.';
    return;
  }
  status.hidden = true;
  $('replay').onclick = () => { if (page.mode === 'ice' || page.mode === 'volcano') page.setMode('film'); else page.restart(); };
  for (const input of document.querySelectorAll('[name=winner]')) input.onchange = () => page.setWinner(input.value);
  $('slow').onchange = () => page.restart();
  $('sound').checked = !page.sound.isMuted();
  $('sound').onchange = () => page.sound.setMuted(!$('sound').checked);
  for (const button of document.querySelectorAll('[data-mode]')) button.onclick = () => page.setMode(button.dataset.mode, button.dataset.near === 'yes');
  addEventListener('resize', () => page.resize());
  page.setMode('film');
  if (query.has('still')) { // for taking pictures of exact moments
    window.duelPage = page;
    page.draw();
    return;
  }
  page.run();
}

start();
