import {
  DEFAULT_MUSIC_VOLUME,
  DEFAULT_SOUND_VOLUME,
  loadMusicEnabled,
  loadMusicVolume,
  loadSoundMuted,
  loadSoundVolume,
  saveMusicEnabled,
  saveMusicVolume,
  saveSoundMuted,
  saveSoundVolume,
} from './settings.js';

export const SOUND_FILES = Object.freeze({
  step: Object.freeze(['step-1.mp3', 'step-2.mp3', 'step-3.mp3', 'step-4.mp3']),
  swing: Object.freeze(['swing-1.mp3', 'swing-2.mp3', 'swing-3.mp3', 'swing-4.mp3']),
  clash: Object.freeze(['clash-1.mp3', 'clash-2.mp3', 'clash-3.mp3', 'clash-4.mp3']),
  hit: Object.freeze(['hit-1.mp3', 'hit-2.mp3', 'hit-3.mp3', 'hit-4.mp3']),
  heavy: Object.freeze(['heavy-1.mp3', 'heavy-2.mp3', 'heavy-3.mp3', 'heavy-4.mp3']),
  magic: Object.freeze(['magic.mp3']),
  blast: Object.freeze(['blast.mp3']),
  fall: Object.freeze(['fall.mp3']),
  rumble: Object.freeze(['rumble.mp3']),
  impact: Object.freeze(['impact.mp3']),
  move: Object.freeze(['move.mp3']),
  select: Object.freeze(['select.mp3']),
  check: Object.freeze(['check.mp3']),
  end: Object.freeze(['end.mp3']),
  draw: Object.freeze(['draw.mp3']),
  loose: Object.freeze(['loose.mp3']),
  bolt: Object.freeze(['bolt-1.mp3', 'bolt-2.mp3', 'bolt-3.mp3']),
  pierce: Object.freeze(['pierce.mp3']),
  cleave: Object.freeze(['cleave.mp3']),
  quake: Object.freeze(['quake.mp3']),
  erupt: Object.freeze(['erupt.mp3']),
  freeze: Object.freeze(['freeze.mp3']),
  shatter: Object.freeze(['shatter.mp3']),
});

export const MUSIC_FILE = 'ambient.mp3';
export const MUSIC_LOOP_START = 0.36;
export const MUSIC_LOOP_END = 115.56;

const SOUND_GAIN = Object.freeze({
  step: 0.62,
  swing: 0.78,
  clash: 0.92,
  hit: 0.95,
  heavy: 1.0,
  magic: 0.85,
  blast: 0.95,
  fall: 0.92,
  rumble: 0.78,
  impact: 1.0,
  move: 0.75,
  select: 0.62,
  check: 0.82,
  end: 0.86,
  draw: 0.78,
  loose: 0.90,
  bolt: 0.84,
  pierce: 0.92,
  cleave: 0.92,
  quake: 0.96,
  erupt: 0.95,
  freeze: 0.86,
  shatter: 0.94,
});

// Subtle parallel stereo room send per sound (dry path always has zero latency).
const SOUND_REVERB = Object.freeze({
  step: 0.14,
  swing: 0.12,
  clash: 0.18,
  hit: 0.14,
  heavy: 0.24,
  magic: 0.30,
  blast: 0.24,
  fall: 0.22,
  rumble: 0.26,
  impact: 0.28,
  move: 0.06,
  select: 0.0,
  check: 0.28,
  end: 0.32,
  draw: 0.10,
  loose: 0.10,
  bolt: 0.04,
  pierce: 0.10,
  cleave: 0.16,
  quake: 0.24,
  erupt: 0.22,
  freeze: 0.24,
  shatter: 0.26,
});

const PAN_WIDE_SOUNDS = new Set([
  'step',
  'swing',
  'clash',
  'hit',
  'heavy',
  'bolt',
  'pierce',
  'loose',
  'cleave',
]);

const DEFAULT_MASTER_VOLUME = 0.68;
const MUSIC_MAX_GAIN = 0.42;
const MUSIC_DUCK_LEVEL = 0.38;
const MUSIC_FADE_IN_S = 1.8;
const MUSIC_FADE_OUT_S = 0.55;
const MUSIC_DUCK_DOWN_S = 0.35;
const MUSIC_DUCK_UP_S = 1.3;
const DEFAULT_MAX_VOICES = 18;
const PITCH_JITTER = 0.05;
const VOLUME_JITTER = 0.08;
const PAN_JITTER = 0.18;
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

function rampParam(param, targetValue, seconds, ctx) {
  if (!param) return;
  try {
    const now = Number(ctx?.currentTime);
    if (
      Number.isFinite(now) &&
      typeof param.cancelScheduledValues === 'function' &&
      typeof param.setValueAtTime === 'function' &&
      typeof param.linearRampToValueAtTime === 'function'
    ) {
      const current = Number.isFinite(param.value) ? param.value : targetValue;
      param.cancelScheduledValues(now);
      param.setValueAtTime(current, now);
      if (seconds > 0) {
        param.linearRampToValueAtTime(targetValue, now + seconds);
      } else {
        param.setValueAtTime(targetValue, now);
      }
      return;
    }
  } catch {
    // Fall back to direct assignment for restricted/fake AudioParams
  }
  param.value = targetValue;
}

function buildRoomImpulse(ctx, seconds = 0.24) {
  if (typeof ctx.createBuffer !== 'function') return null;
  const sr = Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0 ? ctx.sampleRate : 44100;
  const length = Math.max(64, Math.floor(sr * seconds));
  const buffer = ctx.createBuffer(2, length, sr);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    // Deterministic LCG so room response is stable and zero-allocation
    let state = ch === 0 ? 0x2f6e2b1 : 0x5c19a3d;
    let lp = 0;
    for (let i = 0; i < length; i += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const white = (state / 0xffffffff) * 2 - 1;
      const decay = Math.exp((-i / length) * 4.8);
      lp += 0.28 * (white - lp);
      data[i] = lp * decay;
    }
    // Slight stereo early reflection tap
    const tap = Math.min(length - 1, Math.floor(sr * (ch === 0 ? 0.011 : 0.017)));
    data[tap] += 0.55;
  }
  return buffer;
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
  let soundVolume =
    Number.isFinite(options.initialSoundVolume) && options.initialSoundVolume >= 0 && options.initialSoundVolume <= 1
      ? options.initialSoundVolume
      : loadSoundVolume(storage);
  let musicEnabled =
    options.initialMusicEnabled !== undefined
      ? Boolean(options.initialMusicEnabled)
      : loadMusicEnabled(storage);
  let musicVolume =
    Number.isFinite(options.initialMusicVolume) && options.initialMusicVolume >= 0 && options.initialMusicVolume <= 1
      ? options.initialMusicVolume
      : loadMusicVolume(storage);

  let unlocked = false;
  let gameReady = Boolean(options.initialGameReady);
  let fightActive = false;
  let tabHidden = false;
  try {
    tabHidden = Boolean(doc && doc.visibilityState === 'hidden');
  } catch {
    tabHidden = false;
  }

  let audioCtx = null;
  let masterGain = null;
  let outputNode = null;
  let reverbNode = null;
  let reverbWetGain = null;
  let preloadStarted = false;

  let musicBuffer = null;
  let musicLoadPromise = null;
  let musicFailed = false;
  let musicSource = null;
  let musicFadeGain = null;
  let musicDuckGain = null;
  let musicVolGain = null;
  let musicStopTimer = null;
  let musicStartCtxTime = 0;
  let musicStartOffset = MUSIC_LOOP_START;
  let musicPausedOffset = MUSIC_LOOP_START;
  let musicPausedByHidden = false;
  let musicFadingOut = false;

  const bufferByFile = new Map();
  const loadPromiseByFile = new Map();
  const lastVariantByName = new Map();
  const activeVoices = new Set();

  function effectiveSfxGain() {
    return muted ? 0 : masterVolume * soundVolume;
  }

  function effectiveMusicGain() {
    return MUSIC_MAX_GAIN * musicVolume;
  }

  function getLoopBounds(buffer) {
    const dur = Number(buffer?.duration);
    if (!Number.isFinite(dur) || dur <= 0) {
      return { start: 0, end: 0 };
    }
    if (dur > MUSIC_LOOP_END + 0.01) {
      return { start: MUSIC_LOOP_START, end: MUSIC_LOOP_END };
    }
    // Fallback for short synthetic buffers in tests
    return { start: 0, end: dur };
  }

  function currentMusicOffset() {
    if (!musicSource || !audioCtx || !musicBuffer) return musicPausedOffset;
    const { start, end } = getLoopBounds(musicBuffer);
    const span = end - start;
    if (span <= 0) return start;
    const now = Number(audioCtx.currentTime);
    if (!Number.isFinite(now)) return musicStartOffset;
    const elapsed = Math.max(0, now - musicStartCtxTime);
    const rel = (musicStartOffset - start + elapsed) % span;
    return start + rel;
  }

  function clearMusicStopTimer() {
    if (musicStopTimer !== null) {
      globalThis.clearTimeout(musicStopTimer);
      musicStopTimer = null;
    }
  }

  function disconnectNode(node) {
    if (!node) return;
    try {
      node.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }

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
    disconnectNode(voice.source);
    disconnectNode(voice.gain);
    disconnectNode(voice.panner);
    disconnectNode(voice.send);
  }

  function stopAllVoices() {
    for (const voice of [...activeVoices]) {
      stopVoice(voice);
    }
  }

  function teardownMusicSource({ saveOffset = true } = {}) {
    clearMusicStopTimer();
    musicFadingOut = false;
    if (musicSource) {
      if (saveOffset) {
        musicPausedOffset = currentMusicOffset();
      }
      const src = musicSource;
      musicSource = null;
      try {
        src.onended = null;
      } catch {
        // Ignore cleanup failures
      }
      try {
        src.stop();
      } catch {
        // Source may already be stopped
      }
      disconnectNode(src);
    }
  }

  function ensureContext() {
    if (audioCtx) return audioCtx;
    if (!AudioContextClass) return null;
    try {
      const ctx = new AudioContextClass();

      // Optional gentle DynamicsCompressor on the combined SFX + music bus
      let destNode = ctx.destination;
      if (typeof ctx.createDynamicsCompressor === 'function') {
        try {
          const compressor = ctx.createDynamicsCompressor();
          if (compressor.threshold) compressor.threshold.value = -8;
          if (compressor.knee) compressor.knee.value = 12;
          if (compressor.ratio) compressor.ratio.value = 6;
          if (compressor.attack) compressor.attack.value = 0.003;
          if (compressor.release) compressor.release.value = 0.14;
          compressor.connect(ctx.destination);
          destNode = compressor;
        } catch {
          destNode = ctx.destination;
        }
      }

      const gain = ctx.createGain();
      gain.gain.value = effectiveSfxGain();
      gain.connect(destNode);

      // Optional parallel stereo early-reflection room (zero pre-delay on dry path)
      let conv = null;
      let wet = null;
      if (typeof ctx.createConvolver === 'function' && typeof ctx.createBuffer === 'function') {
        try {
          const ir = buildRoomImpulse(ctx, 0.24);
          if (ir) {
            conv = ctx.createConvolver();
            conv.buffer = ir;
            wet = ctx.createGain();
            wet.gain.value = 0.55;
            conv.connect(wet);
            wet.connect(gain);
          }
        } catch {
          conv = null;
          wet = null;
        }
      }

      // Dedicated quiet music bus (fade -> duck -> volume -> shared limiter/dest)
      const fadeG = ctx.createGain();
      const duckG = ctx.createGain();
      const volG = ctx.createGain();
      fadeG.gain.value = 0;
      duckG.gain.value = fightActive ? MUSIC_DUCK_LEVEL : 1;
      volG.gain.value = effectiveMusicGain();
      fadeG.connect(duckG);
      duckG.connect(volG);
      volG.connect(destNode);

      audioCtx = ctx;
      outputNode = destNode;
      masterGain = gain;
      reverbNode = conv;
      reverbWetGain = wet;
      musicFadeGain = fadeG;
      musicDuckGain = duckG;
      musicVolGain = volG;
      return audioCtx;
    } catch {
      return null;
    }
  }

  function resumeContext() {
    if (!audioCtx) return;
    if (tabHidden) return;
    if (muted && !(musicEnabled && gameReady && musicVolume > 0)) return;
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

  function startMusicIfReady() {
    if (!musicEnabled || !gameReady || !unlocked || tabHidden || musicFailed || musicVolume <= 0) {
      return;
    }
    if (!ensureContext() || !musicFadeGain || !musicVolGain || !musicDuckGain) return;
    resumeContext();

    // Already playing and fading out -> seamlessly cancel fade-out and bring volume back up
    if (musicSource) {
      if (musicFadingOut) {
        clearMusicStopTimer();
        musicFadingOut = false;
        rampParam(musicFadeGain.gain, 1, MUSIC_FADE_IN_S * 0.6, audioCtx);
      }
      return;
    }

    if (!musicBuffer) {
      loadMusic();
      return;
    }

    try {
      const { start, end } = getLoopBounds(musicBuffer);
      const offset = end > start ? clamp(musicPausedOffset, start, Math.max(start, end - 0.01)) : 0;
      const src = audioCtx.createBufferSource();
      src.buffer = musicBuffer;
      src.loop = true;
      if (end > start) {
        src.loopStart = start;
        src.loopEnd = end;
      }
      src.connect(musicFadeGain);

      musicFadeGain.gain.value = 0;
      musicDuckGain.gain.value = fightActive ? MUSIC_DUCK_LEVEL : 1;
      musicVolGain.gain.value = effectiveMusicGain();

      src.onended = () => {
        if (musicSource === src) {
          musicSource = null;
          musicFadingOut = false;
        }
        disconnectNode(src);
      };

      const now = Number(audioCtx.currentTime);
      musicStartCtxTime = Number.isFinite(now) ? now : 0;
      musicStartOffset = offset;
      musicSource = src;
      musicPausedByHidden = false;
      musicFadingOut = false;

      src.start(0, offset);
      rampParam(musicFadeGain.gain, 1, MUSIC_FADE_IN_S, audioCtx);
    } catch {
      teardownMusicSource({ saveOffset: false });
    }
  }

  function loadMusic() {
    if (musicBuffer || musicLoadPromise || musicFailed) return musicLoadPromise;
    if (!musicEnabled || !gameReady || !unlocked || musicVolume <= 0) return null;
    if (!AudioContextClass || !fetchImpl) return null;
    const ctx = ensureContext();
    if (!ctx) return null;

    const url = `${baseUrl}music/${MUSIC_FILE}`;
    const promise = Promise.resolve()
      .then(() => fetchImpl(url))
      .then((response) => {
        if (!response || !response.ok) {
          throw new Error(`Failed to fetch music: ${MUSIC_FILE}`);
        }
        return response.arrayBuffer();
      })
      .then((bytes) => decodeAudio(ctx, bytes))
      .then((decoded) => {
        musicLoadPromise = null;
        if (!decoded) {
          musicFailed = true;
          return null;
        }
        musicBuffer = decoded;
        const { start } = getLoopBounds(decoded);
        musicPausedOffset = start;
        startMusicIfReady();
        return decoded;
      })
      .catch(() => {
        musicLoadPromise = null;
        musicFailed = true;
        return null;
      });
    musicLoadPromise = promise;
    return promise;
  }

  function fadeOutAndStopMusic() {
    if (!musicSource) {
      clearMusicStopTimer();
      musicFadingOut = false;
      return;
    }
    musicFadingOut = true;
    rampParam(musicFadeGain.gain, 0, MUSIC_FADE_OUT_S, audioCtx);
    clearMusicStopTimer();
    const targetSource = musicSource;
    musicStopTimer = globalThis.setTimeout(() => {
      musicStopTimer = null;
      if (musicSource === targetSource && musicFadingOut) {
        teardownMusicSource({ saveOffset: true });
      }
    }, Math.round(MUSIC_FADE_OUT_S * 1000) + 40);
  }

  function handleUserGesture() {
    unlocked = true;
    if (tabHidden) return;
    if (!muted) {
      if (ensureContext()) {
        resumeContext();
        preloadAll();
      }
    }
    if (musicEnabled && gameReady && musicVolume > 0) {
      startMusicIfReady();
    }
  }

  function handleVisibilityChange() {
    try {
      if (!doc) return;
      if (doc.visibilityState === 'hidden') {
        tabHidden = true;
        if (musicSource) {
          const wasPlaying = !musicFadingOut;
          teardownMusicSource({ saveOffset: true });
          musicPausedByHidden = wasPlaying && musicEnabled;
        }
        if (audioCtx && typeof audioCtx.suspend === 'function') {
          try {
            const res = audioCtx.suspend();
            if (res && typeof res.catch === 'function') res.catch(() => {});
          } catch {
            // Ignore suspend errors
          }
        }
        return;
      }

      if (doc.visibilityState !== 'visible') return;
      tabHidden = false;
      if (!unlocked) return;
      if (!muted || (musicEnabled && gameReady && musicVolume > 0)) {
        resumeContext();
      }
      if (musicEnabled && gameReady && musicVolume > 0 && (musicPausedByHidden || musicBuffer)) {
        startMusicIfReady();
      }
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
      if (muted || !unlocked || tabHidden) return;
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

      let panner = null;
      let tailNode = gainNode;
      source.connect(gainNode);

      if (PAN_WIDE_SOUNDS.has(name) && typeof ctx.createStereoPanner === 'function') {
        try {
          panner = ctx.createStereoPanner();
          const panRand = Number(rng());
          const safePanRand = Number.isFinite(panRand) ? clamp(panRand, 0, 1) : 0.5;
          panner.pan.value = (safePanRand * 2 - 1) * PAN_JITTER;
          gainNode.connect(panner);
          tailNode = panner;
        } catch {
          panner = null;
          tailNode = gainNode;
        }
      }

      tailNode.connect(masterGain);

      let sendGain = null;
      const sendAmount = SOUND_REVERB[name] ?? 0;
      if (reverbNode && sendAmount > 0) {
        try {
          sendGain = ctx.createGain();
          sendGain.gain.value = sendAmount;
          tailNode.connect(sendGain);
          sendGain.connect(reverbNode);
        } catch {
          sendGain = null;
        }
      }

      const voice = { name, source, gain: gainNode, panner, send: sendGain };
      activeVoices.add(voice);
      source.onended = () => {
        activeVoices.delete(voice);
        disconnectNode(source);
        disconnectNode(gainNode);
        disconnectNode(panner);
        disconnectNode(sendGain);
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
        masterGain.gain.value = effectiveSfxGain();
      }
      if (muted) {
        stopAllVoices();
      } else if (unlocked && !tabHidden) {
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

  function setSoundVolume(nextVolume) {
    const numeric = Number(nextVolume);
    if (!Number.isFinite(numeric)) return;
    soundVolume = clamp(numeric, 0, 1);
    saveSoundVolume(soundVolume, storage);
    try {
      if (masterGain) {
        masterGain.gain.value = effectiveSfxGain();
      }
    } catch {
      // Ignore gain update errors
    }
  }

  function getSoundVolume() {
    return soundVolume;
  }

  function setMusicEnabled(nextEnabled) {
    musicEnabled = Boolean(nextEnabled);
    saveMusicEnabled(musicEnabled, storage);
    try {
      if (musicEnabled) {
        if (gameReady && unlocked && !tabHidden && musicVolume > 0) {
          startMusicIfReady();
        }
      } else {
        musicPausedByHidden = false;
        fadeOutAndStopMusic();
      }
    } catch {
      // Ignore music toggle errors
    }
  }

  function isMusicEnabled() {
    return musicEnabled;
  }

  function setMusicVolume(nextVolume) {
    const numeric = Number(nextVolume);
    if (!Number.isFinite(numeric)) return;
    musicVolume = clamp(numeric, 0, 1);
    saveMusicVolume(musicVolume, storage);
    try {
      if (musicVolGain) {
        rampParam(musicVolGain.gain, effectiveMusicGain(), 0.08, audioCtx);
      }
      if (musicVolume <= 0) {
        fadeOutAndStopMusic();
      } else if (musicEnabled && gameReady && unlocked && !tabHidden) {
        startMusicIfReady();
      }
    } catch {
      // Ignore music volume errors
    }
  }

  function getMusicVolume() {
    return musicVolume;
  }

  function setGameReady() {
    gameReady = true;
    try {
      if (musicEnabled && unlocked && !tabHidden && musicVolume > 0) {
        startMusicIfReady();
      }
    } catch {
      // Never affect the game if music fails
    }
  }

  function setFightActive(active) {
    fightActive = Boolean(active);
    try {
      if (musicDuckGain) {
        rampParam(
          musicDuckGain.gain,
          fightActive ? MUSIC_DUCK_LEVEL : 1,
          fightActive ? MUSIC_DUCK_DOWN_S : MUSIC_DUCK_UP_S,
          audioCtx,
        );
      }
    } catch {
      // Ignore ducking errors
    }
  }

  return {
    play,
    stop,
    setMuted,
    isMuted,
    setSoundVolume,
    getSoundVolume,
    setMusicEnabled,
    isMusicEnabled,
    setMusicVolume,
    getMusicVolume,
    setGameReady,
    setFightActive,
  };
}
