import { describe, expect, it } from 'vitest';
import {
  FILES,
  RANKS,
  indicesToSquare,
  isLightSquare,
  squareToIndices,
  squareToWorld,
  worldToSquare,
} from '../../src/core/coords.js';

describe('coords', () => {
  it('maps a1 and h8 exactly to the design doc world coordinates', () => {
    expect(squareToWorld('a1')).toEqual({ x: -3.5, y: 0, z: 3.5 });
    expect(squareToWorld('h8')).toEqual({ x: 3.5, y: 0, z: -3.5 });
  });

  it('maps the other corners and center squares accurately', () => {
    expect(squareToWorld('h1')).toEqual({ x: 3.5, y: 0, z: 3.5 });
    expect(squareToWorld('a8')).toEqual({ x: -3.5, y: 0, z: -3.5 });
    expect(squareToWorld('e4')).toEqual({ x: 0.5, y: 0, z: 0.5 });
    expect(squareToWorld('d5')).toEqual({ x: -0.5, y: 0, z: -0.5 });
  });

  it('roundtrips every square between algebraic and world coordinates', () => {
    for (const file of FILES) {
      for (const rank of RANKS) {
        const sq = `${file}${rank}`;
        const world = squareToWorld(sq);
        expect(world.y).toBe(0);
        expect(worldToSquare(world.x, world.z)).toBe(sq);
      }
    }
  });

  it('maps exact board edges onto boundary squares and rejects out-of-bounds coordinates', () => {
    expect(worldToSquare(-4, 4)).toBe('a1');
    expect(worldToSquare(4, -4)).toBe('h8');
    expect(worldToSquare(-4.01, 0)).toBeNull();
    expect(worldToSquare(4.01, 0)).toBeNull();
    expect(worldToSquare(0, 4.01)).toBeNull();
    expect(worldToSquare(0, -4.01)).toBeNull();
    expect(worldToSquare(Number.NaN, 0)).toBeNull();
  });

  it('reports square colours matching a standard chessboard', () => {
    expect(isLightSquare('a1')).toBe(false);
    expect(isLightSquare('h1')).toBe(true);
    expect(isLightSquare('a8')).toBe(true);
    expect(isLightSquare('h8')).toBe(false);
  });

  it('validates algebraic squares and indices', () => {
    expect(squareToIndices('a1')).toEqual({ file: 0, rank: 0 });
    expect(squareToIndices('h8')).toEqual({ file: 7, rank: 7 });
    expect(indicesToSquare(0, 0)).toBe('a1');
    expect(indicesToSquare(8, 0)).toBeNull();
    expect(() => squareToIndices('i1')).toThrow(RangeError);
    expect(() => squareToIndices('a9')).toThrow(RangeError);
    expect(() => squareToIndices('')).toThrow(RangeError);
  });
});
