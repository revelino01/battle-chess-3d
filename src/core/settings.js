export const GAME_CHOICE_STORAGE_KEY = 'battle-chess-3d.gameChoice';
export const SOUND_MUTED_STORAGE_KEY = 'battle-chess-3d.soundMuted';
export const SOUND_VOLUME_STORAGE_KEY = 'battle-chess-3d.soundVolume';
export const MUSIC_ENABLED_STORAGE_KEY = 'battle-chess-3d.musicEnabled';
export const MUSIC_VOLUME_STORAGE_KEY = 'battle-chess-3d.musicVolume';
export const PIECE_SYMBOLS_STORAGE_KEY = 'battle-chess-3d.pieceSymbols';

export const DEFAULT_SOUND_VOLUME = 0.8;
export const DEFAULT_MUSIC_VOLUME = 0.35;

export const GRAPHICS_STORAGE_KEY = 'battle-chess-3d.graphics';
export const GRAPHICS_CHOICES = Object.freeze(['auto', 'high', 'low']);

const VALID_MODES = new Set(['two-player', 'computer']);
const VALID_LEVELS = new Set(['easy', 'medium', 'hard']);
const VALID_SIDES = new Set(['w', 'b', 'random']);

export const DEFAULT_GAME_CHOICE = Object.freeze({
  mode: 'computer',
  level: 'medium',
  side: 'w',
});

function getDefaultStorage() {
  try {
    return typeof globalThis !== 'undefined' ? globalThis.localStorage ?? null : null;
  } catch {
    return null;
  }
}

export function validateGameChoice(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ...DEFAULT_GAME_CHOICE };
  }
  const mode = VALID_MODES.has(value.mode) ? value.mode : DEFAULT_GAME_CHOICE.mode;
  const level = VALID_LEVELS.has(value.level) ? value.level : DEFAULT_GAME_CHOICE.level;
  const side = VALID_SIDES.has(value.side) ? value.side : DEFAULT_GAME_CHOICE.side;
  return { mode, level, side };
}

export function loadGameChoice(storage = getDefaultStorage()) {
  if (!storage) {
    return { ...DEFAULT_GAME_CHOICE };
  }
  try {
    const raw = storage.getItem(GAME_CHOICE_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_GAME_CHOICE };
    }
    return validateGameChoice(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_GAME_CHOICE };
  }
}

export function saveGameChoice(choice, storage = getDefaultStorage()) {
  if (!storage) return false;
  try {
    const normalized = validateGameChoice(choice);
    storage.setItem(GAME_CHOICE_STORAGE_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}

export function loadSoundMuted(storage = getDefaultStorage()) {
  if (!storage) return false;
  try {
    const raw = storage.getItem(SOUND_MUTED_STORAGE_KEY);
    return raw === 'true' || raw === '1';
  } catch {
    return false;
  }
}

export function saveSoundMuted(muted, storage = getDefaultStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(SOUND_MUTED_STORAGE_KEY, String(Boolean(muted)));
    return true;
  } catch {
    return false;
  }
}

function parseUnitVolume(raw, fallback) {
  if (typeof raw !== 'string' || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) return fallback;
  return parsed;
}

export function loadSoundVolume(storage = getDefaultStorage()) {
  if (!storage) return DEFAULT_SOUND_VOLUME;
  try {
    return parseUnitVolume(storage.getItem(SOUND_VOLUME_STORAGE_KEY), DEFAULT_SOUND_VOLUME);
  } catch {
    return DEFAULT_SOUND_VOLUME;
  }
}

export function saveSoundVolume(volume, storage = getDefaultStorage()) {
  if (!storage || typeof volume !== 'number' || !Number.isFinite(volume) || volume < 0 || volume > 1) {
    return false;
  }
  try {
    storage.setItem(SOUND_VOLUME_STORAGE_KEY, String(Math.round(volume * 100) / 100));
    return true;
  } catch {
    return false;
  }
}

export function loadMusicEnabled(storage = getDefaultStorage()) {
  if (!storage) return true;
  try {
    const raw = storage.getItem(MUSIC_ENABLED_STORAGE_KEY);
    if (raw === 'false' || raw === '0') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveMusicEnabled(enabled, storage = getDefaultStorage()) {
  if (!storage || typeof enabled !== 'boolean') return false;
  try {
    storage.setItem(MUSIC_ENABLED_STORAGE_KEY, String(enabled));
    return true;
  } catch {
    return false;
  }
}

export function loadMusicVolume(storage = getDefaultStorage()) {
  if (!storage) return DEFAULT_MUSIC_VOLUME;
  try {
    return parseUnitVolume(storage.getItem(MUSIC_VOLUME_STORAGE_KEY), DEFAULT_MUSIC_VOLUME);
  } catch {
    return DEFAULT_MUSIC_VOLUME;
  }
}

export function saveMusicVolume(volume, storage = getDefaultStorage()) {
  if (!storage || typeof volume !== 'number' || !Number.isFinite(volume) || volume < 0 || volume > 1) {
    return false;
  }
  try {
    storage.setItem(MUSIC_VOLUME_STORAGE_KEY, String(Math.round(volume * 100) / 100));
    return true;
  } catch {
    return false;
  }
}

export function loadPieceSymbols(storage = getDefaultStorage()) {
  if (!storage) return false;
  try {
    const raw = storage.getItem(PIECE_SYMBOLS_STORAGE_KEY);
    return raw === 'true' || raw === '1';
  } catch {
    return false;
  }
}

export function savePieceSymbols(enabled, storage = getDefaultStorage()) {
  if (!storage || typeof enabled !== 'boolean') return false;
  try {
    storage.setItem(PIECE_SYMBOLS_STORAGE_KEY, String(enabled));
    return true;
  } catch {
    return false;
  }
}

export function loadGraphics(storage = getDefaultStorage()) {
  if (!storage) return 'auto';
  try {
    const raw = storage.getItem(GRAPHICS_STORAGE_KEY);
    return GRAPHICS_CHOICES.includes(raw) ? raw : 'auto';
  } catch {
    return 'auto';
  }
}

export function saveGraphics(choice, storage = getDefaultStorage()) {
  if (!storage || !GRAPHICS_CHOICES.includes(choice)) return false;
  try {
    storage.setItem(GRAPHICS_STORAGE_KEY, choice);
    return true;
  } catch {
    return false;
  }
}

/** The choice that a press on the Graphics button leads to. */
export function nextGraphics(choice) {
  return GRAPHICS_CHOICES[(GRAPHICS_CHOICES.indexOf(choice) + 1) % GRAPHICS_CHOICES.length];
}
