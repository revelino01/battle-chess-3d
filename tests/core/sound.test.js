import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MUSIC_FILE,
  MUSIC_LOOP_END,
  MUSIC_LOOP_START,
  SOUND_FILES,
  createSound,
} from '../../src/core/sound.js';
import {
  MUSIC_ENABLED_STORAGE_KEY,
  MUSIC_VOLUME_STORAGE_KEY,
  SOUND_MUTED_STORAGE_KEY,
  SOUND_VOLUME_STORAGE_KEY,
} from '../../src/core/settings.js';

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

function makeGainParam(initial = 1) {
  return {
    value: initial,
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn(function setValue(v) {
      this.value = v;
    }),
    linearRampToValueAtTime: vi.fn(function ramp(v) {
      this.value = v;
    }),
  };
}

function createFakeAudioContextClass({
  initialState = 'suspended',
  withExtras = true,
  musicDuration = 115.92,
} = {}) {
  const instances = [];

  class FakeAudioContext {
    constructor() {
      this.state = initialState;
      this.currentTime = 0;
      this.sampleRate = 44100;
      this.destination = { id: 'dest' };
      this.sources = [];
      this.gains = [];
      this.compressors = [];
      this.convolvers = [];
      this.panners = [];
      this.decodeCalls = 0;
      this.resumeCalls = 0;
      this.suspendCalls = 0;
      instances.push(this);
    }

    createGain() {
      const node = {
        gain: makeGainParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      this.gains.push(node);
      return node;
    }

    createBufferSource() {
      const src = {
        buffer: null,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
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
      const isMusic = buffer && buffer.byteLength === 999;
      return Promise.resolve({
        id: this.decodeCalls,
        byteLength: buffer?.byteLength ?? 0,
        duration: isMusic ? musicDuration : 0.4,
      });
    }

    resume() {
      this.resumeCalls += 1;
      this.state = 'running';
      return Promise.resolve();
    }

    suspend() {
      this.suspendCalls += 1;
      this.state = 'suspended';
      return Promise.resolve();
    }
  }

  if (withExtras) {
    FakeAudioContext.prototype.createDynamicsCompressor = function createCompressor() {
      const node = {
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 1 },
        attack: { value: 0 },
        release: { value: 0 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      this.compressors.push(node);
      return node;
    };

    FakeAudioContext.prototype.createBuffer = function createBuffer(channels, length, sampleRate) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData: (ch) => data[ch],
      };
    };

    FakeAudioContext.prototype.createConvolver = function createConvolver() {
      const node = {
        buffer: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      this.convolvers.push(node);
      return node;
    };

    FakeAudioContext.prototype.createStereoPanner = function createStereoPanner() {
      const node = {
        pan: { value: 0 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      this.panners.push(node);
      return node;
    };
  }

  return { FakeAudioContext, instances };
}

function makeMockFetch({ musicOk = true, musicReject = false } = {}) {
  return vi.fn((url) => {
    if (String(url).includes('/music/')) {
      if (musicReject) return Promise.reject(new Error('network down'));
      if (!musicOk) return Promise.resolve({ ok: false, status: 404 });
      return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(999)) });
    }
    return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(12)) });
  });
}

async function flushMicrotasks(rounds = 5) {
  for (let i = 0; i < rounds; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

afterEach(() => {
  vi.useRealTimers();
});

describe('sound assets', () => {
  it('includes every contract sound name and gives key combat sounds 3-4 variants', () => {
    const required = [
      'step',
      'swing',
      'clash',
      'hit',
      'heavy',
      'magic',
      'blast',
      'fall',
      'rumble',
      'impact',
      'move',
      'select',
      'check',
      'end',
      'draw',
      'loose',
      'bolt',
      'pierce',
      'cleave',
      'quake',
      'erupt',
      'freeze',
      'shatter',
    ];
    for (const name of required) {
      expect(SOUND_FILES[name]?.length ?? 0).toBeGreaterThanOrEqual(1);
    }
    for (const name of ['step', 'swing', 'clash', 'hit', 'heavy']) {
      expect(SOUND_FILES[name].length).toBeGreaterThanOrEqual(3);
      expect(SOUND_FILES[name].length).toBeLessThanOrEqual(4);
    }
    expect(SOUND_FILES.bolt.length).toBeGreaterThanOrEqual(3);
  });

  it('ships all mapped sound files under 900 KB total and ambient music under 1.5 MB', () => {
    const dir = join(process.cwd(), 'public', 'sounds');
    const files = Object.values(SOUND_FILES).flat();
    for (const file of files) {
      expect(existsSync(join(dir, file))).toBe(true);
    }

    const totalBytes = readdirSync(dir)
      .filter((name) => name.endsWith('.mp3'))
      .reduce((sum, name) => sum + statSync(join(dir, name)).size, 0);
    expect(totalBytes).toBeGreaterThan(0);
    expect(totalBytes).toBeLessThan(900 * 1024);

    const meteorSize = ['rumble', 'impact']
      .flatMap((name) => SOUND_FILES[name])
      .reduce((sum, file) => sum + statSync(join(dir, file)).size, 0);
    expect(meteorSize).toBeGreaterThan(0);
    expect(meteorSize).toBeLessThan(80 * 1024);

    const musicPath = join(process.cwd(), 'public', 'music', MUSIC_FILE);
    expect(existsSync(musicPath)).toBe(true);
    const musicSize = statSync(musicPath).size;
    expect(musicSize).toBeGreaterThan(0);
    expect(musicSize).toBeLessThan(1.5 * 1024 * 1024);

    const loopLen = MUSIC_LOOP_END - MUSIC_LOOP_START;
    expect(loopLen).toBeGreaterThanOrEqual(90);
    expect(loopLen).toBeLessThanOrEqual(150);
  });
});

describe('sound effects engine', () => {
  it('is safe with no AudioContext and with minimal AudioContext lacking extras', async () => {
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
    expect(() => sound.setGameReady()).not.toThrow();
    expect(() => sound.setFightActive(true)).not.toThrow();
    target.emit('pointerdown');
    expect(() => sound.play('move')).not.toThrow();
    expect(() => sound.play('unknown-name')).not.toThrow();

    const target2 = createFakeTarget();
    const minimal = createFakeAudioContextClass({ withExtras: false });
    const s2 = createSound({
      storage: createMemoryStorage(),
      AudioContextClass: minimal.FakeAudioContext,
      fetchImpl: makeMockFetch(),
      target: target2,
      doc: null,
    });
    target2.emit('pointerdown');
    await flushMicrotasks();
    expect(() => s2.play('clash')).not.toThrow();
    expect(minimal.instances[0].sources).toHaveLength(1);
  });

  it('wires limiter and room reverb when supported', async () => {
    const target = createFakeTarget();
    const fake = createFakeAudioContextClass({ withExtras: true });
    const sound = createSound({
      storage: createMemoryStorage(),
      AudioContextClass: fake.FakeAudioContext,
      fetchImpl: makeMockFetch(),
      target,
      doc: null,
    });

    target.emit('pointerdown');
    await flushMicrotasks();
    const ctx = fake.instances[0];
    expect(ctx.compressors).toHaveLength(1);
    expect(ctx.convolvers).toHaveLength(1);
    expect(ctx.convolvers[0].buffer.numberOfChannels).toBe(2);

    sound.play('clash');
    expect(ctx.panners).toHaveLength(1);
  });

  it('remembers mute state across instances and does not play when muted', async () => {
    const storage = createMemoryStorage();
    const target1 = createFakeTarget();
    const fake1 = createFakeAudioContextClass();
    const fetch1 = makeMockFetch();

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
    const fetchImpl = makeMockFetch();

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

    sound.play('step');
    sound.play('step');
    sound.play('clash');
    expect(fetchImpl).toHaveBeenCalledTimes(totalFiles);
    expect(ctx.decodeCalls).toBe(totalFiles);
    expect(ctx.sources).toHaveLength(3);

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
    const fetchImpl = makeMockFetch();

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

    sound.play('move');
    expect(ctx.sources[0].stop).toHaveBeenCalledTimes(1);
    expect(ctx.sources[1].stop).not.toHaveBeenCalled();

    ctx.state = 'suspended';
    doc.visibilityState = 'hidden';
    doc.emit('visibilitychange');
    expect(ctx.suspendCalls).toBe(1);
    expect(ctx.resumeCalls).toBe(1);

    doc.visibilityState = 'visible';
    doc.emit('visibilitychange');
    expect(ctx.resumeCalls).toBe(2);
  });

  it('stops one sound and leaves the others alone', async () => {
    const target = createFakeTarget();
    const { FakeAudioContext, instances } = createFakeAudioContextClass();
    const sound = createSound({
      storage: createMemoryStorage(),
      AudioContextClass: FakeAudioContext,
      fetchImpl: makeMockFetch(),
      target,
      doc: null,
    });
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

  it('persists sound and music volumes separately', async () => {
    const storage = createMemoryStorage();
    const target = createFakeTarget();
    const fake = createFakeAudioContextClass();
    const sound = createSound({
      storage,
      AudioContextClass: fake.FakeAudioContext,
      fetchImpl: makeMockFetch(),
      target,
      doc: null,
    });

    sound.setSoundVolume(0.5);
    sound.setMusicVolume(0.25);
    expect(sound.getSoundVolume()).toBe(0.5);
    expect(sound.getMusicVolume()).toBe(0.25);
    expect(storage.getItem(SOUND_VOLUME_STORAGE_KEY)).toBe('0.5');
    expect(storage.getItem(MUSIC_VOLUME_STORAGE_KEY)).toBe('0.25');

    target.emit('pointerdown');
    await flushMicrotasks();
    // masterGain is gains[0], musicVolGain is gains[4]
    const sfxMaster = fake.instances[0].gains[0];
    const musicVol = fake.instances[0].gains[4];
    expect(sfxMaster.gain.value).toBeCloseTo(0.68 * 0.5, 4);
    expect(musicVol.gain.value).toBeCloseTo(0.42 * 0.25, 4);

    sound.setSoundVolume(1);
    expect(sfxMaster.gain.value).toBeCloseTo(0.68, 4);
    sound.setMusicVolume(0.6);
    expect(musicVol.gain.value).toBeCloseTo(0.42 * 0.6, 4);
  });
});

describe('background music lifecycle', () => {
  it('loads music only after gameReady and gesture, and never when music is off', async () => {
    const storageOff = createMemoryStorage({ [MUSIC_ENABLED_STORAGE_KEY]: 'false' });
    const targetOff = createFakeTarget();
    const fakeOff = createFakeAudioContextClass();
    const fetchOff = makeMockFetch();
    const soundOff = createSound({
      storage: storageOff,
      AudioContextClass: fakeOff.FakeAudioContext,
      fetchImpl: fetchOff,
      target: targetOff,
      doc: null,
    });

    soundOff.setGameReady();
    targetOff.emit('pointerdown');
    await flushMicrotasks();
    expect(fetchOff.mock.calls.some(([u]) => String(u).includes('/music/'))).toBe(false);

    // Music ON: must wait until both setGameReady() AND user gesture have occurred
    const target = createFakeTarget();
    const fake = createFakeAudioContextClass();
    const fetchImpl = makeMockFetch();
    const sound = createSound({
      storage: createMemoryStorage(),
      AudioContextClass: fake.FakeAudioContext,
      fetchImpl,
      target,
      doc: null,
    });

    sound.setGameReady();
    await flushMicrotasks();
    expect(fetchImpl.mock.calls.some(([u]) => String(u).includes('/music/'))).toBe(false);

    target.emit('pointerdown');
    await flushMicrotasks();
    const musicCalls = fetchImpl.mock.calls.filter(([u]) => String(u).includes('/music/'));
    expect(musicCalls).toHaveLength(1);

    const ctx = fake.instances[0];
    const musicSrc = ctx.sources.find((s) => s.loop === true);
    expect(musicSrc).toBeTruthy();
    expect(musicSrc.loopStart).toBeCloseTo(MUSIC_LOOP_START, 3);
    expect(musicSrc.loopEnd).toBeCloseTo(MUSIC_LOOP_END, 3);
    expect(musicSrc.start).toHaveBeenCalledWith(0, MUSIC_LOOP_START);
  });

  it('fades out and stops music when turned off, pauses when hidden, and avoids overlapping sources', async () => {
    vi.useFakeTimers();
    const storage = createMemoryStorage();
    const target = createFakeTarget();
    const doc = createFakeTarget();
    const fake = createFakeAudioContextClass();
    const fetchImpl = makeMockFetch();

    const sound = createSound({
      storage,
      AudioContextClass: fake.FakeAudioContext,
      fetchImpl,
      target,
      doc,
    });

    target.emit('pointerdown');
    sound.setGameReady();
    // Flush async fetch/decode under fake timers
    await vi.runAllTimersAsync();

    const ctx = fake.instances[0];
    const activeMusic = () => ctx.sources.filter((s) => s.loop === true);
    expect(activeMusic()).toHaveLength(1);
    const first = activeMusic()[0];

    // Repeated gestures / gameReady never spawn a second overlapping music source
    target.emit('pointerdown');
    target.emit('click');
    sound.setGameReady();
    expect(activeMusic()).toHaveLength(1);

    // Fight ducking lowers music duck gain and restores afterwards
    const duckGain = ctx.gains[3];
    sound.setFightActive(true);
    expect(duckGain.gain.value).toBeLessThan(0.5);
    sound.setFightActive(false);
    expect(duckGain.gain.value).toBeCloseTo(1, 3);

    // Tab hidden stops current music source; visible resumes cleanly without overlap
    ctx.currentTime = 12.5;
    doc.visibilityState = 'hidden';
    doc.emit('visibilitychange');
    expect(first.stop).toHaveBeenCalledTimes(1);

    doc.visibilityState = 'visible';
    doc.emit('visibilitychange');
    expect(activeMusic()).toHaveLength(2);
    const second = activeMusic()[1];
    expect(second.start).toHaveBeenCalledWith(0, expect.closeTo(MUSIC_LOOP_START + 12.5, 2));

    // Turning music off fades out and stops after timer
    sound.setMusicEnabled(false);
    expect(sound.isMusicEnabled()).toBe(false);
    expect(second.stop).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(700);
    expect(second.stop).toHaveBeenCalledTimes(1);

    // Returning to visible while music is OFF does not restart music
    doc.visibilityState = 'hidden';
    doc.emit('visibilitychange');
    doc.visibilityState = 'visible';
    doc.emit('visibilitychange');
    expect(activeMusic()).toHaveLength(2);

    // Turning music back ON during/after off resumes with a single source
    sound.setMusicEnabled(true);
    expect(activeMusic()).toHaveLength(3);
  });

  it('survives music load failure without throwing or breaking SFX', async () => {
    const target = createFakeTarget();
    const fake = createFakeAudioContextClass();
    const fetchImpl = makeMockFetch({ musicOk: false });
    const sound = createSound({
      storage: createMemoryStorage({ [SOUND_MUTED_STORAGE_KEY]: 'false' }),
      AudioContextClass: fake.FakeAudioContext,
      fetchImpl,
      target,
      doc: null,
    });

    sound.setGameReady();
    target.emit('pointerdown');
    await flushMicrotasks();

    // SFX still work normally even after music 404
    expect(() => sound.play('select')).not.toThrow();
    expect(fake.instances[0].sources.some((s) => s.loop === false)).toBe(true);
    expect(fake.instances[0].sources.some((s) => s.loop === true)).toBe(false);

    // Rejecting fetch also fails silently
    const t2 = createFakeTarget();
    const f2 = createFakeAudioContextClass();
    const s2 = createSound({
      storage: createMemoryStorage(),
      AudioContextClass: f2.FakeAudioContext,
      fetchImpl: makeMockFetch({ musicReject: true }),
      target: t2,
      doc: null,
    });
    s2.setGameReady();
    t2.emit('pointerdown');
    await flushMicrotasks();
    expect(() => s2.play('move')).not.toThrow();
  });
});
