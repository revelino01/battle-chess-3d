// How good the picture may be. "Auto" starts from a guess about the device and follows the
// frame rate that is measured; "High" and "Low" are the player's own choice.
import { HalfFloatType, Vector2, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Governor, LEVELS, guessLevel } from '../duel/quality.js';

/**
 * On top of the levels of the arena pages: idle = poses a second for each skeleton at rest,
 * shadows = frames for one shadow picture, keep = detailed models in memory, size = their widest texture.
 */
export const GAME_LEVELS = [
  { ...LEVELS[0], idle: 12, shadows: 3, keep: 2, size: 512, sharp: 2 },
  { ...LEVELS[1], idle: 20, shadows: 2, keep: 4, size: 1024, sharp: 4 },
  { ...LEVELS[2], idle: 30, shadows: 1, keep: 4, size: 2048, sharp: 8 },
];

const GRACE = 4; // seconds

/** Steps down when frames are slow, and up again once if there is plenty of time. */
export class Pace extends Governor {
  constructor(level, options = {}) {
    super(level, options);
    this.fell = false;
    this.good = 0;
  }

  /** -1: the level has dropped, 1: it has risen, 0: nothing changed. */
  judge(delta) {
    if (this.frame(delta)) {
      this.fell = true;
      this.good = 0;
      return -1;
    }
    this.good = delta < 1 / 55 ? this.good + delta : Math.max(0, this.good - delta * 6);
    if (!this.fell && this.level < GAME_LEVELS.length - 1 && this.good > 8) {
      this.level++;
      this.fell = true; // one try; if it is too much, it stays down
      this.good = 0;
      this.reset();
      return 1;
    }
    return 0;
  }
}

export class Picture {
  /** onLevel(level): the rest of the game follows. */
  constructor({ renderer, scene, camera, setting = 'auto', onLevel = () => {}, device = {} }) {
    Object.assign(this, { renderer, scene, camera, onLevel });
    this.guess = guessLevel(device);
    this.size = [1, 1];
    this.frames = 0;
    this.grace = GRACE;
    renderer.shadowMap.autoUpdate = false;
    this.choose(setting);
  }

  get level() {
    return GAME_LEVELS[this.pace.level];
  }

  choose(setting) {
    this.setting = setting;
    this.pace = new Pace(setting === 'high' ? 2 : setting === 'low' ? 0 : this.guess);
    this.#apply();
  }

  #apply() {
    const { level, renderer } = this;
    this.composer?.passes.forEach((pass) => pass.dispose?.());
    this.composer?.dispose();
    this.composer = null;
    if (level.bloom) {
      this.composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: level.samples }));
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.22, 0.45, 1.0));
      this.composer.addPass(new OutputPass());
    }
    this.frames = 0; // a new shadow picture at once
    this.resize(...this.size);
    this.onLevel(level);
  }

  resize(w, h) {
    this.size = [w, h];
    const ratio = Math.min(globalThis.devicePixelRatio || 1, this.level.pixels);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(ratio);
    this.composer?.setSize(w, h);
    this.pixelHeight = h * ratio;
    return ratio;
  }

  /** Something heavy was just done: what is measured now says nothing about the device. */
  forgive() {
    this.pace.reset();
  }

  /** While models are unpacked slow frames are excused, but not for long: a slow device needs help. */
  excuse(unpacking, delta) {
    if (!unpacking) this.grace = GRACE;
    else if ((this.grace -= delta) > 0) this.forgive();
  }

  /** Compile shaders for the exact render target used when drawing (composer buffer or screen). */
  async prepare() {
    const prevTarget = this.renderer.getRenderTarget();
    try {
      if (this.composer) {
        this.renderer.setRenderTarget(this.composer.readBuffer);
      }
      if (typeof this.renderer.compileAsync === 'function') {
        try {
          await this.renderer.compileAsync(this.scene, this.camera);
          return;
        } catch (err) {
          console.warn('compileAsync failed; falling back to compile:', err);
        }
      }
      if (typeof this.renderer.compile === 'function') {
        this.renderer.compile(this.scene, this.camera);
      }
    } finally {
      this.renderer.setRenderTarget(prevTarget);
    }
  }

  draw(delta) {
    if (this.setting === 'auto' && this.pace.judge(delta)) this.#apply();
    this.renderer.shadowMap.needsUpdate = this.frames++ % this.level.shadows === 0;
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.composer?.passes.forEach((pass) => pass.dispose?.());
    this.composer?.dispose();
  }
}
