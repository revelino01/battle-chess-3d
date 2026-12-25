import { BufferGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three';
import { existsSync, statSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIKELY, Store, fileOf } from '../../src/models/store.js';

const until = async (test) => { for (let i = 0; i < 300 && !test(); i++) await new Promise((r) => setTimeout(r, 2)); expect(test()).toBe(true); };

function shop(options = {}) {
  const log = { read: [], freed: [] };
  const store = new Store({
    base: '',
    read: async (url) => { log.read.push(url); return { size: 100, url }; },
    parse: async ({ url }) => {
      const material = new MeshStandardMaterial({ map: new Texture() });
      material.map.dispose = () => log.freed.push(url);
      return new Group().add(new Mesh(new BufferGeometry(), material));
    },
    ...options,
  });
  store.keep = 2;
  return { store, log };
}

afterEach(() => vi.restoreAllMocks());

it('every model exists, in both versions, and is small enough to host', () => {
  for (const key of LIKELY) {
    for (const light of [true, false]) {
      const file = `public/${fileOf(key[0], key[1], light)}`;
      expect(existsSync(file), file).toBe(true);
      expect(statSync(file).size).toBeLessThan(light ? 600e3 : 5e6);
    }
  }
});

describe('light models', () => {
  it('all twelve come first, with a bar that only grows', async () => {
    const { store, log } = shop();
    const seen = [];
    expect(await store.loadLight((k) => seen.push(k))).toEqual([]);
    expect(store.light.size).toBe(12);
    expect(log.read.every((url) => url.includes('-light'))).toBe(true);
    expect(seen.at(-1)).toBe(1);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });

  it('a file that arrives broken is fetched once more', async () => {
    let first = true;
    const { store, log } = shop({ parse: async () => { if (first) { first = false; throw new Error('cut off'); } return new Group(); } });
    expect(await store.loadLight()).toEqual([]);
    expect(log.read).toHaveLength(13);
  });

  it('tells which ones are missing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { store } = shop({ read: (url) => (url.includes('king') ? Promise.reject(new Error('gone')) : Promise.resolve({ url })) });
    expect((await store.loadLight()).sort()).toEqual(['bk', 'wk']);
  });
});

describe('detailed models', () => {
  const stocked = async (options) => { const s = shop(options); await s.store.loadLight(); s.log.read.length = 0; return s; };

  it('come in the background, the next fighters first, and only a few stay in memory', async () => {
    const { store, log } = await stocked();
    expect(store.detailed('w', 'q')).toBeNull();
    store.want(['wq', 'bn']);
    await until(() => log.read.length === 12 && !store.warming);
    expect(log.read.slice(0, 2)).toEqual([fileOf('w', 'q', false), fileOf('b', 'n', false)]);
    expect([...store.ready.keys()].sort()).toEqual(['bn', 'wq']);
    expect(store.detailed('w', 'q')).toBeTruthy();
  });

  it('are freed when others are needed, but never during a fight', async () => {
    const { store, log } = await stocked();
    store.want(['wq', 'bn']);
    await until(() => store.ready.size === 2 && !store.warming && !store.downloading);
    store.busy = true;
    store.want(['wr', 'bb']);
    await new Promise((r) => setTimeout(r, 20));
    expect([...store.ready.keys()].sort()).toEqual(['bn', 'wq']);
    store.busy = false;
    await until(() => store.ready.has('wr') && store.ready.has('bb') && !store.warming);
    expect(store.ready.size).toBe(2);
    expect(log.freed).toContain(fileOf('w', 'q', false));
    expect(log.read).toHaveLength(12); // opened again from memory, not downloaded again
  });

  it('that fail are left out, and the light ones fight', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { store } = await stocked();
    store.read = (url) => (url.includes('queen') ? Promise.reject(new Error('gone')) : Promise.resolve({ url }));
    store.want(['wq', 'bn']);
    await until(() => store.failed.has('wq') && !store.downloading && !store.warming);
    expect(store.detailed('w', 'q')).toBeNull();
    expect(store.detailed('b', 'n')).toBeTruthy();
  });

  it('are not fetched when the player asks to save data', async () => {
    vi.stubGlobal('navigator', { connection: { saveData: true } });
    const { store, log } = await stocked();
    store.want(['wq']);
    await new Promise((r) => setTimeout(r, 10));
    expect(log.read).toHaveLength(0);
    vi.unstubAllGlobals();
  });

  it('are opened again when textures may be larger', async () => {
    const { store, log } = await stocked();
    store.size = 512;
    store.want(['wq', 'bn']);
    await until(() => store.ready.size === 2 && !store.warming);
    store.setSize(2048);
    await until(() => store.ready.size === 2 && !store.warming);
    expect(log.freed).toHaveLength(2);
  });

  it('everything is given back at the end, also what was still on its way', async () => {
    const { store, log } = await stocked();
    store.want(['wq', 'bn']);
    await until(() => store.ready.size === 2);
    store.dispose();
    await new Promise((r) => setTimeout(r, 20));
    expect(store.ready.size + store.light.size).toBe(0);
    expect(log.freed.length).toBeGreaterThanOrEqual(14);
  });
});
