import { loadSoundMuted, saveSoundMuted } from './settings.js';

export const SOUND_FILES = Object.freeze({
  step: Object.freeze(['step-1.mp3', 'step-2.mp3', 'step-3.mp3']),
  swing: Object.freeze(['swing.mp3']),
  clash: Object.freeze(['clash-1.mp3', 'clash-2.mp3', 'clash-3.mp3']),
  hit: Object.freeze(['hit-1.mp3', 'hit-2.mp3', 'hit-3.mp3']),
  heavy: Object.freeze(['heavy.mp3']),
  magic: Object.freeze(['magic.mp3']),
  blast: Object.freeze(['blast.mp3']),
  fall: Object.freeze(['fall.mp3']),
  rumble: Object.freeze(['rumble.mp3']),
  impact: Object.freeze(['impact.mp3']),
  move: Object.freeze(['move.mp3']),
  select: Object.freeze(['select.mp3']),
  check: Object.freeze(['check.mp3']),
  end: Object.freeze(['end.mp3']),
});

const SOUND_GAIN = Object.freeze({
  step: 0.45,
  swing: 0.65,
  clash: 0.85,
  hit: 0.9,
  heavy: 1.0,
  magic: 0.75,
  blast: 0.95,
  fall: 0.85,
  rumble: 0.7,
  impact: 1.0,
  move: 0.7,
  select: 0.45,
  check: 0.75,
  end: 0.8,
});

const DEFAULT_MASTER_VOLUME = 0.55;
const DEFAULT_MAX_VOICES = 12;
const PITCH_JITTER = 0.05;
const VOLUME_JITTER = 0.08;
const GESTURE_EVENTS = ['pointerdown', 'touchend', 'keydown', 'click'];

function getDefaultAudioContextClass() {
  try {
    return globalThis.AudioContext || globalThis.webkitAudioContext || null;
  } catch {
    return null;
  }
}

function getDefaultFetch() {
  try {
    return typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null;
  } catch {
    return null;
  }
}

function getDefaultTarget() {
  try {
    return typeof globalThis.window !== 'undefined' ? globalThis.window : null;
  } catch {
    return null;
  }
}

function getDefaultDocument() {
  try {
    return typeof globalThis.document !== 'undefined' ? globalThis.document : null;
  } catch {
    return null;
  }
}

function normalizeBaseUrl(baseUrl) {
  const raw = typeof baseUrl === 'string' && baseUrl.length > 0 ? baseUrl : '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

function decodeAudio(audioCtx, arrayBuffer) {
  return new Promise((resolve, reject) => {
    try {
      const maybePromise = audioCtx.decodeAudioData(
        arrayBuffer,
        (decoded) => resolve(decoded),
        (err) => reject(err ?? new Error('Audio decode failed')),
      );
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve, reject);
      }
    } catch (err) {
      reject(err);
    }
  });
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function createSound(options = {}) {
  const hasExplicitStorage = Object.prototype.hasOwnProperty.call(options, 'storage');
  const storage = hasExplicitStorage ? options.storage : undefined;
  const AudioContextClass =
    options.AudioContextClass !== undefined
      ? options.AudioContextClass
      : getDefaultAudioContextClass();
  const fetchImpl = options.fetchImpl !== undefined ? options.fetchImpl : getDefaultFetch();
  const target = options.target !== undefined ? options.target : getDefaultTarget();
  const doc = options.doc !== undefined ? options.doc : getDefaultDocument();
  const baseUrl = normalizeBaseUrl(options.baseUrl ?? import.meta.env?.BASE_URL ?? '/');
  const masterVolume =
    Number.isFinite(options.masterVolume) && options.masterVolume >= 0
      ? options.masterVolume
      : DEFAULT_MASTER_VOLUME;
  const maxVoices =
    Number.isInteger(options.maxVoices) && options.maxVoices > 0
      ? options.maxVoices
      : DEFAULT_MAX_VOICES;
  const rng = typeof options.rng === 'function' ? options.rng : Math.random;

  let muted =
    options.initialMuted !== undefined ? Boolean(options.initialMuted) : loadSoundMuted(storage);
  let unlocked = false;
  let audioCtx = null;
  let masterGain = null;
  let preloadStarted = false;

  const bufferByFile = new Map();
  const loadPromiseByFile = new Map();
  const lastVariantByName = new Map();
  const activeVoices = new Set();

  function stopVoice(voice) {
    activeVoices.delete(voice);
    try {
      voice.source.onended = null;
    } catch {
      // Ignore cleanup failures
    }
    try {
      voice.source.stop();
    } catch {
      // Voice may have already stopped
    }
    try {
      voice.source.disconnect();
    } catch {
      // Ignore disconnect failures
    }
    try {
      voice.gain.disconnect();
    } catch {
      // Ignore disconnect failures
    }
  }

  function stopAllVoices() {
    for (const voice of [...activeVoices]) {
      stopVoice(voice);
    }
  }

  function ensureContext() {
    if (audioCtx) return audioCtx;
    if (!AudioContextClass) return null;
    try {
      const ctx = new AudioContextClass();
      const gain = ctx.createGain();
      gain.gain.value = muted ? 0 : masterVolume;
      gain.connect(ctx.destination);
      audioCtx = ctx;
      masterGain = gain;
      return audioCtx;
    } catch {
      return null;
    }
  }

  function resumeContext() {
    if (!audioCtx || muted) return;
    try {
      if (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted') {
        const res = audioCtx.resume?.();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
    } catch {
      // Never throw on resume
    }
  }

  function loadFile(filename) {
    if (loadPromiseByFile.has(filename)) {
      return loadPromiseByFile.get(filename);
    }
    const ctx = ensureContext();
    if (!ctx || !fetchImpl) {
      return null;
    }
    const url = `${baseUrl}sounds/${filename}`;
    const promise = Promise.resolve()
      .then(() => fetchImpl(url))
      .then((response) => {
        if (!response || !response.ok) {
          throw new Error(`Failed to fetch sound: ${filename}`);
        }
        return response.arrayBuffer();
      })
      .then((bytes) => decodeAudio(ctx, bytes))
      .then((decoded) => {
        if (decoded) {
          bufferByFile.set(filename, decoded);
        }
        return decoded ?? null;
      })
      .catch(() => {
        // Mark as unavailable so we never spam failed requests on every move.
        bufferByFile.set(filename, null);
        return null;
      });
    loadPromiseByFile.set(filename, promise);
    return promise;
  }

  function preloadAll() {
    if (preloadStarted || muted || !AudioContextClass || !fetchImpl) return;
    if (!ensureContext()) return;
    preloadStarted = true;
    for (const files of Object.values(SOUND_FILES)) {
      for (const file of files) {
        loadFile(file);
      }
    }
  }

  function handleUserGesture() {
    unlocked = true;
    if (muted) return;
    if (!ensureContext()) return;
    resumeContext();
    preloadAll();
  }

  function handleVisibilityChange() {
    try {
      if (!doc || doc.visibilityState !== 'visible') return;
      if (!unlocked || muted) return;
      resumeContext();
    } catch {
      // Ignore visibility resume errors
    }
  }

  try {
    if (target && typeof target.addEventListener === 'function') {
      for (const eventName of GESTURE_EVENTS) {
        target.addEventListener(eventName, handleUserGesture, {
          capture: true,
          passive: true,
        });
      }
    }
    if (doc && typeof doc.addEventListener === 'function') {
      doc.addEventListener('visibilitychange', handleVisibilityChange);
    }
  } catch {
    // Ignore listener attachment errors in restricted environments
  }

  function pickBuffer(name, files) {
    const ready = [];
    for (let i = 0; i < files.length; i += 1) {
      const buf = bufferByFile.get(files[i]);
      if (buf) ready.push({ index: i, buffer: buf });
    }
    if (ready.length === 0) return null;
    if (ready.length === 1) {
      lastVariantByName.set(name, ready[0].index);
      return ready[0].buffer;
    }

    const lastIdx = lastVariantByName.get(name);
    const pool = ready.filter((entry) => entry.index !== lastIdx);
    const choices = pool.length > 0 ? pool : ready;
    const raw = Number(rng());
    const rand = Number.isFinite(raw) ? clamp(raw, 0, 0.999999) : 0;
    const picked = choices[Math.floor(rand * choices.length)];
    lastVariantByName.set(name, picked.index);
    return picked.buffer;
  }

  function play(name, opts) {
    try {
      if (muted || !unlocked) return;
      if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(SOUND_FILES, name)) {
        return;
      }

      const safeOpts = opts && typeof opts === 'object' ? opts : {};
      const requestedVolume = safeOpts.volume === undefined ? 1 : Number(safeOpts.volume);
      const requestedRate = safeOpts.rate === undefined ? 1 : Number(safeOpts.rate);
      if (!Number.isFinite(requestedVolume) || requestedVolume <= 0) return;

      const ctx = ensureContext();
      if (!ctx || !masterGain) return;
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        resumeContext();
      }
      preloadAll();

      const files = SOUND_FILES[name];
      const buffer = pickBuffer(name, files);
      if (!buffer) return;

      while (activeVoices.size >= maxVoices) {
        const oldest = activeVoices.values().next().value;
        if (!oldest) break;
        stopVoice(oldest);
      }

      const source = ctx.createBufferSource();
      const gainNode = ctx.createGain();
      source.buffer = buffer;

      const rateRand = Number(rng());
      const volRand = Number(rng());
      const safeRateRand = Number.isFinite(rateRand) ? clamp(rateRand, 0, 1) : 0.5;
      const safeVolRand = Number.isFinite(volRand) ? clamp(volRand, 0, 1) : 0.5;

      const baseRate =
        Number.isFinite(requestedRate) && requestedRate > 0 ? clamp(requestedRate, 0.25, 4) : 1;
      const rateFactor = 1 + (safeRateRand * 2 - 1) * PITCH_JITTER;
      const volFactor = 1 + (safeVolRand * 2 - 1) * VOLUME_JITTER;
      const baseGain = SOUND_GAIN[name] ?? 1;

      source.playbackRate.value = clamp(baseRate * rateFactor, 0.25, 4);
      gainNode.gain.value = clamp(baseGain * requestedVolume * volFactor, 0, 2);

      source.connect(gainNode);
      gainNode.connect(masterGain);

      const voice = { name, source, gain: gainNode };
      activeVoices.add(voice);
      source.onended = () => {
        activeVoices.delete(voice);
        try {
          source.disconnect();
        } catch {
          // Ignore disconnect errors
        }
        try {
          gainNode.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      };

      source.start(0);
    } catch {
      // Sound problems must never throw or delay gameplay
    }
  }

  /** Ends every voice of this name, for a long sound whose fight is over. */
  function stop(name) {
    for (const voice of [...activeVoices]) {
      if (voice.name === name) stopVoice(voice);
    }
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    saveSoundMuted(muted, storage);
    try {
      if (masterGain) {
        masterGain.gain.value = muted ? 0 : masterVolume;
      }
      if (muted) {
        stopAllVoices();
      } else if (unlocked) {
        if (ensureContext()) {
          resumeContext();
          preloadAll();
        }
      }
    } catch {
      // Ignore mute audio node errors
    }
  }

  function isMuted() {
    return muted;
  }

  return {
    play,
    stop,
    setMuted,
    isMuted,
  };
}
