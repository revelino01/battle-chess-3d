import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SOUND_FILES, createSound } from '../../src/core/sound.js';

function createMemoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
  };
}

function createFakeTarget() {
  const listeners = new Map();
  return {
    visibilityState: 'visible',
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    emit(type) {
      for (const fn of listeners.get(type) ?? []) {
        fn();
      }
    },
  };
}

function createFakeAudioContextClass({ initialState = 'suspended' } = {}) {
  const instances = [];

  class FakeAudioContext {
    constructor() {
      this.state = initialState;
      this.destination = { id: 'dest' };
      this.sources = [];
      this.gains = [];
      this.decodeCalls = 0;
      this.resumeCalls = 0;
      instances.push(this);
    }

    createGain() {
      const node = {
        gain: { value: 1 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      this.gains.push(node);
      return node;
    }

    createBufferSource() {
      const src = {
        buffer: null,
        playbackRate: { value: 1 },
        onended: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      this.sources.push(src);
      return src;
    }

    decodeAudioData(buffer) {
      this.decodeCalls += 1;
      return Promise.resolve({ id: this.decodeCalls, byteLength: buffer.byteLength });
    }

    resume() {
      this.resumeCalls += 1;
      this.state = 'running';
      return Promise.resolve();
    }
  }

  return { FakeAudioContext, instances };
}

async function flushMicrotasks() {
  for (let i = 0; i < 3; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe('sound', () => {
  it('is safe with no AudioContext', () => {
    const target = createFakeTarget();
    const sound = createSound({
      storage: createMemoryStorage(),
      AudioContextClass: null,
      fetchImpl: null,
      target,
      doc: null,
    });

    expect(sound.isMuted()).toBe(false);
    expect(() => sound.play('select')).not.toThrow();
    target.emit('pointerdown');
    expect(() => sound.play('move')).not.toThrow();
    expect(() => sound.play('unknown-name')).not.toThrow();
  });

  it('remembers mute state across instances and does not play when muted', async () => {
    const storage = createMemoryStorage();
    const target1 = createFakeTarget();
    const fake1 = createFakeAudioContextClass();
    const fetch1 = vi.fn(() =>
      Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
    );

    const sound1 = createSound({
      storage,
      AudioContextClass: fake1.FakeAudioContext,
      fetchImpl: fetch1,
      target: target1,
      doc: null,
    });

    expect(sound1.isMuted()).toBe(false);
    sound1.setMuted(true);
    expect(sound1.isMuted()).toBe(true);

    target1.emit('pointerdown');
    await flushMicrotasks();
    sound1.play('move');
    expect(fake1.instances).toHaveLength(0);
    expect(fetch1).not.toHaveBeenCalled();

    const target2 = createFakeTarget();
    const fake2 = createFakeAudioContextClass();
    const sound2 = createSound({
      storage,
      AudioContextClass: fake2.FakeAudioContext,
      fetchImpl: fetch1,
      target: target2,
      doc: null,
    });
    expect(sound2.isMuted()).toBe(true);
    target2.emit('pointerdown');
    sound2.play('select');
    expect(fake2.instances).toHaveLength(0);

    sound2.setMuted(false);
    expect(sound2.isMuted()).toBe(false);
    await flushMicrotasks();
    expect(fake2.instances).toHaveLength(1);
    sound2.play('select');
    expect(fake2.instances[0].sources).toHaveLength(1);
  });

  it('does nothing before user gesture or for unknown names, and never throws', async () => {
    const target = createFakeTarget();
    const { FakeAudioContext, instances } = createFakeAudioContextClass();
    const fetchImpl = vi.fn(() =>
      Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(12)) }),
    );

    const sound = createSound({
      storage: createMemoryStorage(),
      AudioContextClass: FakeAudioContext,
      fetchImpl,
      target,
      doc: null,
    });

    sound.play('move');
    expect(instances).toHaveLength(0);
    expect(fetchImpl).not.toHaveBeenCalled();

    target.emit('pointerdown');
    await flushMicrotasks();
    const ctx = instances[0];

    expect(() => sound.play('does-not-exist')).not.toThrow();
    expect(() => sound.play(null)).not.toThrow();
    expect(() => sound.play('move', { volume: -1 })).not.toThrow();
    expect(ctx.sources).toHaveLength(0);

    const totalFiles = Object.values(SOUND_FILES).flat().length;
    expect(fetchImpl).toHaveBeenCalledTimes(totalFiles);
    expect(ctx.decodeCalls).toBe(totalFiles);

    // Repeating plays reuses decoded buffers instead of re-fetching/re-decoding
    sound.play('step');
    sound.play('step');
    sound.play('clash');
    expect(fetchImpl).toHaveBeenCalledTimes(totalFiles);
    expect(ctx.decodeCalls).toBe(totalFiles);
    expect(ctx.sources).toHaveLength(3);

    // If AudioContext throws on start, play remains silent and never throws
    ctx.createBufferSource = () => {
      throw new Error('Audio hardware failed');
    };
    expect(() => sound.play('hit')).not.toThrow();
  });

  it('varies pitch and volume slightly, enforces voice limit, and resumes on tab focus', async () => {
    const target = createFakeTarget();
    const doc = createFakeTarget();
    const { FakeAudioContext, instances } = createFakeAudioContextClass({
      initialState: 'suspended',
    });
    const fetchImpl = vi.fn(() =>
      Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)) }),
    );

    const seq = [0, 0, 1, 1, 0.5, 0.5];
    let idx = 0;
    const sound = createSound({
      storage: createMemoryStorage(),
      AudioContextClass: FakeAudioContext,
      fetchImpl,
      target,
      doc,
      maxVoices: 2,
      rng: () => seq[idx++ % seq.length],
    });

    target.emit('pointerdown');
    await flushMicrotasks();
    const ctx = instances[0];
    expect(ctx.resumeCalls).toBe(1);

    sound.play('move');
    sound.play('move');
    expect(ctx.sources[0].playbackRate.value).not.toBe(ctx.sources[1].playbackRate.value);
    expect(ctx.gains[1].gain.value).not.toBe(ctx.gains[2].gain.value);

    // Third overlapping voice stops the oldest voice (index 0)
    sound.play('move');
    expect(ctx.sources[0].stop).toHaveBeenCalledTimes(1);
    expect(ctx.sources[1].stop).not.toHaveBeenCalled();

    // Tab switch back to visible resumes a suspended context
    ctx.state = 'suspended';
    doc.visibilityState = 'hidden';
    doc.emit('visibilitychange');
    expect(ctx.resumeCalls).toBe(1);

    doc.visibilityState = 'visible';
    doc.emit('visibilitychange');
    expect(ctx.resumeCalls).toBe(2);
  });

  it('stops one sound and leaves the others alone', async () => {
    const target = createFakeTarget();
    const { FakeAudioContext, instances } = createFakeAudioContextClass();
    const fetchImpl = vi.fn(() => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)) }));
    const sound = createSound({ storage: createMemoryStorage(), AudioContextClass: FakeAudioContext, fetchImpl, target, doc: null });
    expect(() => sound.stop('rumble')).not.toThrow();
    target.emit('pointerdown');
    await flushMicrotasks();
    sound.play('rumble');
    sound.play('step');
    sound.stop('rumble');
    const [rumble, step] = instances[0].sources;
    expect(rumble.stop).toHaveBeenCalledTimes(1);
    expect(step.stop).not.toHaveBeenCalled();
    expect(() => sound.stop('does-not-exist')).not.toThrow();
  });

  it('keeps the sounds of the meteor small', () => {
    const size = ['rumble', 'impact'].flatMap((name) => SOUND_FILES[name]).reduce((sum, file) => sum + statSync(join(process.cwd(), 'public', 'sounds', file)).size, 0);
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThan(80 * 1024);
  });

  it('ships all mapped sound files under 600 KB total', () => {
    const dir = join(process.cwd(), 'public', 'sounds');
    const files = Object.values(SOUND_FILES).flat();
    for (const file of files) {
      expect(existsSync(join(dir, file))).toBe(true);
    }

    const totalBytes = readdirSync(dir)
      .filter((name) => name.endsWith('.mp3'))
      .reduce((sum, name) => sum + statSync(join(dir, name)).size, 0);
    expect(totalBytes).toBeGreaterThan(0);
    expect(totalBytes).toBeLessThan(600 * 1024);
  });
});
