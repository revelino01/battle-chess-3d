import { ACESFilmicToneMapping, Color, HalfFloatType, PCFShadowMap, SRGBColorSpace, Scene, Vector2, WebGLRenderTarget, WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Governor, LEVELS, guessLevel } from './quality.js';

/** The renderer, its quality level and the glow on top. Shared by the arena pages. */
export class Picture {
  constructor(canvas, camera, wanted) {
    this.camera = camera;
    this.fixed = Boolean(wanted);
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.governor = new Governor(guessLevel({
      cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory, touch: matchMedia('(pointer: coarse)').matches, wanted,
    }));
    this.scene = new Scene();
    this.scene.background = new Color(0x05060a);
  }

  get level() {
    return LEVELS[this.governor.level];
  }

  setQuality() {
    const { level, renderer } = this;
    this.composer?.dispose();
    this.composer = null;
    if (!level.bloom) return;
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: level.samples });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.24, 0.45, 1.0));
    this.composer.addPass(new OutputPass());
  }

  /** Fits the window and returns the number of real pixels for each page pixel. */
  resize(w, h) {
    const ratio = Math.min(window.devicePixelRatio || 1, this.level.pixels);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(w, h);
    }
    return ratio;
  }

  /** True when the device was too slow and the level has just dropped. */
  tooSlow(delta) {
    return !this.fixed && this.governor.frame(delta);
  }

  draw() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
