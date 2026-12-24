import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping } from 'three';

export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth noise that repeats after `size` cells. */
function layer(cells, random) {
  const grid = Float32Array.from({ length: cells * cells }, random);
  const soft = (k) => k * k * (3 - 2 * k);
  return (x, y) => {
    const fx = x * cells;
    const fy = y * cells;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const kx = soft(fx - x0);
    const ky = soft(fy - y0);
    const at = (i, j) => grid[((j % cells) + cells) % cells * cells + ((i % cells) + cells) % cells];
    return (at(x0, y0) * (1 - kx) + at(x0 + 1, y0) * kx) * (1 - ky) + (at(x0, y0 + 1) * (1 - kx) + at(x0 + 1, y0 + 1) * kx) * ky;
  };
}

/**
 * One picture with everything the stone needs: a normal in red and green,
 * height in blue, and distance to the nearest crack in alpha.
 */
export function stoneTexture(size = 256, seed = 5) {
  const random = seeded(seed);
  const layers = [4, 9, 19, 41, 83].map((cells, i) => ({ f: layer(cells, random), w: 0.5 ** i }));
  const seeds = Array.from({ length: 16 }, () => [random(), random()]);
  const height = new Float32Array(size * size);
  const crack = new Float32Array(size * size);
  const wrap = (d) => Math.abs(d - Math.round(d));
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = i / size;
      const y = j / size;
      let h = 0;
      for (const { f, w } of layers) h += f(x, y) * w;
      const wx = x + (layers[1].f(x, y) - 0.5) * 0.10 + (layers[3].f(x, y) - 0.5) * 0.02;
      const wy = y + (layers[1].f(y, x) - 0.5) * 0.10 + (layers[3].f(y, x) - 0.5) * 0.02;
      let a = 9;
      let b = 9;
      for (const [sx, sy] of seeds) {
        const d = Math.hypot(wrap(wx - sx), wrap(wy - sy));
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      crack[j * size + i] = Math.min(1, (b - a) * 7);
      height[j * size + i] = h / 1.94 - 0.22 * Math.max(0, 1 - (b - a) * 22);
    }
  }
  const data = new Uint8Array(size * size * 4);
  const h = (i, j) => height[((j + size) % size) * size + ((i + size) % size)];
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const k = (j * size + i) * 4;
      data[k] = Math.max(0, Math.min(255, 128 + (h(i - 1, j) - h(i + 1, j)) * 420));
      data[k + 1] = Math.max(0, Math.min(255, 128 + (h(i, j - 1) - h(i, j + 1)) * 420));
      data[k + 2] = Math.max(0, Math.min(255, h(i, j) * 255));
      data[k + 3] = crack[j * size + i] * 255;
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = NoColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
