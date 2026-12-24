import { SkinnedMesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fileOf } from './roster.js';

/** Fetches models when they are first needed, and lets go of detailed ones that nobody looks at. */
export class Library {
  constructor(base, keep = 2) {
    this.base = base;
    this.keep = keep;
    this.loader = new GLTFLoader();
    this.shelf = new Map();
  }

  /** A promise of { scene, mesh }. The same model is only fetched once. */
  get(army, rank, light) {
    const file = fileOf(army, rank, light);
    let entry = this.shelf.get(file);
    if (entry) this.shelf.delete(file); // put it back at the end: used last
    else {
      const ready = this.loader.loadAsync(this.base + file).then(({ scene }) => {
        let mesh;
        scene.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
        return { scene, mesh };
      });
      entry = { ready, light };
      ready.catch(() => this.shelf.delete(file));
    }
    this.shelf.set(file, entry);
    return entry.ready;
  }

  /** Free the memory of detailed models that are not in use, oldest first. */
  async tidy(inUse) {
    const old = [...this.shelf].filter(([, e]) => !e.light);
    for (const [file, entry] of old.slice(0, Math.max(0, old.length - this.keep))) {
      const { mesh } = await entry.ready.catch(() => ({}));
      if (!mesh || inUse.has(mesh)) continue;
      this.shelf.delete(file);
      const { material } = mesh;
      for (const value of Object.values(material)) if (value?.isTexture && !value.isRenderTargetTexture) value.dispose();
      material.dispose();
      mesh.geometry.dispose();
      mesh.skeleton.dispose();
    }
  }
}

/** Another body that moves with the same skeleton; it can stand anywhere. */
export function twin(mesh) {
  const copy = new SkinnedMesh(mesh.geometry, mesh.material);
  copy.bindMode = 'detached';
  copy.bind(mesh.skeleton, mesh.bindMatrix.clone().identity());
  copy.castShadow = true;
  copy.receiveShadow = true;
  copy.frustumCulled = false;
  return copy;
}
