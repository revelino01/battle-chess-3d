// Which models there are, and which of them are in memory. Light ones stay; detailed ones are
// downloaded in the background and only a few at a time are kept on the graphics card.
import { download, open } from './fetch.js';

export const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];
export const ARMY = { w: 'ice', b: 'volcano' };
const RANK = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** Detailed models in the order in which they are likely to fight. */
export const LIKELY = ['p', 'n', 'b', 'q', 'r', 'k'].flatMap((type) => [`w${type}`, `b${type}`]);

export function fileOf(color, type, light) {
  const [army, rank] = [ARMY[color], RANK[type]];
  if (type === 'n' || type === 'r') return `assets/beasts/${rank}-${army}${light ? '-light' : ''}.glb`;
  if (type === 'p' && !light) return `assets/duel/${army}.glb`;
  return `assets/pieces/${army}-${rank}${light ? '-light' : ''}.glb`;
}

/** Give back everything a model holds on the graphics card. */
export function release(scene) {
  scene.traverse((node) => {
    if (!node.isMesh) return;
    node.geometry.dispose();
    node.skeleton?.dispose();
    for (const value of Object.values(node.material)) if (value?.isTexture && !value.isRenderTargetTexture) { value.dispose(); value.image?.close?.(); }
    node.material.dispose();
  });
}

const nextFrame = () => new Promise((resolve) => { (globalThis.requestAnimationFrame ?? ((f) => setTimeout(f, 0)))(resolve); });

export class Store {
  /**
   * make(color, type, scene): what a finished detailed model becomes; it may have dispose().
   * read(url, options) and parse(blob) can be replaced in tests.
   */
  constructor({ base = '/', read = download, parse = open, renderer = null, make = (color, type, scene) => ({ scene }) } = {}) {
    Object.assign(this, { base, read, parse, renderer, make });
    this.light = new Map(); // 'wp' -> scene
    this.blobs = new Map(); // downloaded, not opened
    this.ready = new Map(); // 'wp' -> { scene, body }, last used at the end
    this.failed = new Set();
    this.wanted = [];
    this.keep = 4;
    this.size = 2048; // widest texture of a detailed model
    this.busy = false; // a fight is on: nothing heavy now
    this.bytes = { light: 0, detailed: 0 };
  }

  /** All twelve light models. onProgress(0..1). Resolves with the keys that could not be loaded. */
  async loadLight(onProgress = () => {}) {
    const keys = LIKELY.filter((key) => !this.light.has(key));
    const share = new Map(keys.map((key) => [key, 0]));
    const typical = 370e3; // bytes, for a bar that moves before the sizes are known
    const tell = () => onProgress([...share.values()].reduce((a, b) => a + b, 0) / Math.max(1, keys.length));
    const missing = [];
    await Promise.all(keys.map(async (key) => {
      try {
        const get = () => this.read(this.base + fileOf(key[0], key[1], true), { tries: 3, onBytes: (n) => { share.set(key, Math.min(0.9, n / typical * 0.9)); tell(); } });
        let blob = await get();
        const scene = await this.parse(blob).catch(async () => this.parse(blob = await get())); // arrived broken: once more
        this.bytes.light += blob.size ?? 0;
        this.light.set(key, scene);
      } catch (error) {
        console.warn(`The light model ${key} could not be loaded.`, error);
        missing.push(key);
      }
      share.set(key, 1);
      tell();
    }));
    return missing;
  }

  /** Say which models may fight soon, most likely first, and work on them in the background. */
  want(keys = []) {
    if (this.closed || globalThis.navigator?.connection?.saveData) return; // the light ones will do
    this.wanted = [...new Set([...keys, ...LIKELY])].filter((key) => this.light.has(key));
    this.downloading ??= this.#downloads().finally(() => { this.downloading = null; });
    this.#warm();
  }

  async #downloads() {
    const worker = async () => {
      for (;;) {
        const key = this.wanted.find((k) => !this.blobs.has(k) && !this.failed.has(k) && !(this.loading ??= new Set()).has(k));
        if (!key || this.closed) return;
        this.loading.add(key);
        try {
          const blob = await this.read(this.base + fileOf(key[0], key[1], false));
          this.blobs.set(key, blob);
          this.bytes.detailed += blob.size ?? 0;
          this.#warm();
        } catch (error) {
          console.warn(`The detailed model ${key} could not be loaded; the light one fights.`, error);
          this.failed.add(key);
        } finally {
          this.loading.delete(key);
        }
      }
    };
    await Promise.all([worker(), worker()]);
  }

  /** The detailed models that should be in memory now. */
  get #targets() {
    return this.wanted.filter((k) => !this.failed.has(k)).slice(0, this.keep);
  }

  /** Open one model after the other, so that the game never stops for long. */
  #warm() {
    this.warming ??= (async () => {
      for (;;) {
        while (this.busy) await nextFrame();
        const key = this.#targets.find((k) => !this.ready.has(k) && this.blobs.has(k));
        if (!key || this.closed) return;
        try {
          const scene = await this.parse(this.blobs.get(key));
          await this.#prepare(scene);
          if (this.closed) release(scene);
          else {
            this.ready.set(key, { scene, body: this.make(key[0], key[1], scene) });
            this.tidy();
          }
        } catch (error) {
          console.warn(`The detailed model ${key} could not be opened.`, error);
          this.failed.add(key);
          this.blobs.delete(key);
        }
      }
    })().finally(() => { this.warming = null; });
  }

  /** Shrink textures for small devices, and hand them to the graphics card one per frame. */
  async #prepare(scene) {
    const maps = new Set();
    scene.traverse((node) => { if (node.isMesh) for (const value of Object.values(node.material)) if (value?.isTexture) maps.add(value); });
    for (const map of maps) {
      if (map.image?.width > this.size && globalThis.createImageBitmap) {
        const big = map.image;
        map.image = await createImageBitmap(big, { resizeWidth: this.size, resizeHeight: Math.round(big.height * this.size / big.width), resizeQuality: 'high' });
        map.needsUpdate = true;
        big.close?.();
      }
      if (!this.renderer) continue;
      await nextFrame();
      while (this.busy) await nextFrame();
      this.renderer.initTexture(map);
    }
  }

  /** Textures may be wider now: open the models again that were made smaller. */
  setSize(size) {
    const wider = size > this.size;
    this.size = size;
    if (!wider || this.busy || !this.ready.size) return;
    for (const key of [...this.ready.keys()]) this.#free(key);
    this.#warm();
  }

  /** The body of a detailed model, or null when it is not in memory yet. */
  detailed(color, type) {
    const key = color + type;
    const entry = this.ready.get(key);
    if (!entry) return null;
    this.ready.delete(key);
    this.ready.set(key, entry);
    return entry.body;
  }

  /** Let go of detailed models that nobody is likely to need, oldest first. */
  tidy() {
    if (this.busy) return;
    const hold = new Set(this.#targets);
    for (const key of [...this.ready.keys()]) {
      if (this.ready.size <= this.keep) return;
      if (!hold.has(key)) this.#free(key);
    }
  }

  #free(key) {
    const { scene, body } = this.ready.get(key);
    this.ready.delete(key);
    body.dispose?.();
    release(scene);
  }

  dispose() {
    this.closed = true;
    for (const key of [...this.ready.keys()]) this.#free(key);
    for (const scene of this.light.values()) release(scene);
    this.light.clear();
    this.blobs.clear();
  }
}
