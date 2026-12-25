import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GAME_CHOICE,
  GAME_CHOICE_STORAGE_KEY,
  SOUND_MUTED_STORAGE_KEY,
  PIECE_SYMBOLS_STORAGE_KEY,
  GRAPHICS_STORAGE_KEY,
  loadGameChoice,
  loadGraphics,
  loadPieceSymbols,
  loadSoundMuted,
  nextGraphics,
  saveGameChoice,
  saveGraphics,
  savePieceSymbols,
  saveSoundMuted,
  validateGameChoice,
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

function createThrowingStorage() {
  return {
    getItem() {
      throw new Error('Storage denied');
    },
    setItem() {
      throw new Error('Storage full');
    },
  };
}

describe('settings', () => {
  it('defaults to Vs computer, Medium, White when storage is empty or unavailable', () => {
    expect(loadGameChoice(null)).toEqual(DEFAULT_GAME_CHOICE);
    expect(loadGameChoice(createMemoryStorage())).toEqual({
      mode: 'computer',
      level: 'medium',
      side: 'w',
    });
  });

  it('validates stored game choice and rejects malformed or unknown values', () => {
    const valid = createMemoryStorage({
      [GAME_CHOICE_STORAGE_KEY]: JSON.stringify({
        mode: 'two-player',
        level: 'hard',
        side: 'random',
      }),
    });
    expect(loadGameChoice(valid)).toEqual({
      mode: 'two-player',
      level: 'hard',
      side: 'random',
    });

    const partialInvalid = createMemoryStorage({
      [GAME_CHOICE_STORAGE_KEY]: JSON.stringify({
        mode: 'online',
        level: 'impossible',
        side: 'green',
      }),
    });
    expect(loadGameChoice(partialInvalid)).toEqual(DEFAULT_GAME_CHOICE);

    const mixed = createMemoryStorage({
      [GAME_CHOICE_STORAGE_KEY]: JSON.stringify({
        mode: 'computer',
        level: 'hard',
        side: 'invalid',
      }),
    });
    expect(loadGameChoice(mixed)).toEqual({
      mode: 'computer',
      level: 'hard',
      side: 'w',
    });

    for (const raw of ['{bad json', 'null', '42', '"computer"', '[]']) {
      const storage = createMemoryStorage({ [GAME_CHOICE_STORAGE_KEY]: raw });
      expect(loadGameChoice(storage)).toEqual(DEFAULT_GAME_CHOICE);
    }

    expect(validateGameChoice(undefined)).toEqual(DEFAULT_GAME_CHOICE);
  });

  it('saves normalized choices and tolerates throwing storage', () => {
    const storage = createMemoryStorage();
    expect(
      saveGameChoice({ mode: 'computer', level: 'easy', side: 'b' }, storage),
    ).toBe(true);
    expect(loadGameChoice(storage)).toEqual({
      mode: 'computer',
      level: 'easy',
      side: 'b',
    });

    expect(
      saveGameChoice({ mode: 'bad', level: 'bad', side: 'bad' }, storage),
    ).toBe(true);
    expect(loadGameChoice(storage)).toEqual(DEFAULT_GAME_CHOICE);

    const broken = createThrowingStorage();
    expect(saveGameChoice({ mode: 'two-player', level: 'easy', side: 'w' }, broken)).toBe(false);
    expect(loadGameChoice(broken)).toEqual(DEFAULT_GAME_CHOICE);
  });

  it('defaults sound mute to false and validates saved mute flags safely', () => {
    expect(loadSoundMuted(null)).toBe(false);
    expect(loadSoundMuted(createMemoryStorage())).toBe(false);

    const storage = createMemoryStorage();
    expect(saveSoundMuted(true, storage)).toBe(true);
    expect(loadSoundMuted(storage)).toBe(true);
    expect(saveSoundMuted(false, storage)).toBe(true);
    expect(loadSoundMuted(storage)).toBe(false);

    expect(loadSoundMuted(createMemoryStorage({ [SOUND_MUTED_STORAGE_KEY]: '1' }))).toBe(true);
    expect(loadSoundMuted(createMemoryStorage({ [SOUND_MUTED_STORAGE_KEY]: 'garbage' }))).toBe(false);

    const broken = createThrowingStorage();
    expect(saveSoundMuted(true, broken)).toBe(false);
    expect(loadSoundMuted(broken)).toBe(false);
  });
});

describe('graphics setting', () => {
  it('is Auto at first, and is remembered', () => {
    const storage = createMemoryStorage();
    expect(loadGraphics(storage)).toBe('auto');
    expect(saveGraphics('low', storage)).toBe(true);
    expect(loadGraphics(storage)).toBe('low');
  });

  it('ignores nonsense and a browser that stores nothing', () => {
    expect(loadGraphics(createMemoryStorage({ [GRAPHICS_STORAGE_KEY]: 'ultra' }))).toBe('auto');
    expect(saveGraphics('ultra', createMemoryStorage())).toBe(false);
    expect(loadGraphics(createThrowingStorage())).toBe('auto');
    expect(saveGraphics('high', createThrowingStorage())).toBe(false);
    expect(loadGraphics(null)).toBe('auto');
  });

  it('the button goes round all three', () => {
    expect(['auto', 'high', 'low'].map(nextGraphics)).toEqual(['high', 'low', 'auto']);
  });
});

describe('piece symbols setting', () => {
  it('defaults to false and saves/loads validated booleans', () => {
    expect(loadPieceSymbols(null)).toBe(false);
    expect(loadPieceSymbols(createMemoryStorage())).toBe(false);

    const storage = createMemoryStorage();
    expect(savePieceSymbols(true, storage)).toBe(true);
    expect(loadPieceSymbols(storage)).toBe(true);
    expect(savePieceSymbols(false, storage)).toBe(true);
    expect(loadPieceSymbols(storage)).toBe(false);

    expect(loadPieceSymbols(createMemoryStorage({ [PIECE_SYMBOLS_STORAGE_KEY]: '1' }))).toBe(true);
    expect(loadPieceSymbols(createMemoryStorage({ [PIECE_SYMBOLS_STORAGE_KEY]: '0' }))).toBe(false);
    expect(loadPieceSymbols(createMemoryStorage({ [PIECE_SYMBOLS_STORAGE_KEY]: 'yes' }))).toBe(false);
    expect(loadPieceSymbols(createMemoryStorage({ [PIECE_SYMBOLS_STORAGE_KEY]: 'garbage' }))).toBe(false);

    expect(savePieceSymbols('true', storage)).toBe(false);
    expect(savePieceSymbols(1, storage)).toBe(false);
    expect(savePieceSymbols(null, storage)).toBe(false);

    const broken = createThrowingStorage();
    expect(savePieceSymbols(true, broken)).toBe(false);
    expect(loadPieceSymbols(broken)).toBe(false);
  });
});
