import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { again, download } from '../../src/models/fetch.js';

const quick = { tries: 3, pause: 1, stall: 40 };
const answer = (parts, { ok = true, status = 200, type = 'model/gltf-binary', hang = false } = {}) => ({
  ok, status, headers: new Map([['content-type', type]]),
  body: { getReader: () => ({ read: () => (parts.length ? Promise.resolve({ done: false, value: parts.shift() }) : hang ? new Promise(() => {}) : Promise.resolve({ done: true })) }) },
});
const bytes = (n) => new Uint8Array(n);

beforeEach(() => vi.stubGlobal('fetch', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

describe('download', () => {
  it('gives the file and tells how far it is', async () => {
    fetch.mockResolvedValue(answer([bytes(10), bytes(5)]));
    const seen = [];
    const blob = await download('a.glb', { ...quick, onBytes: (n) => seen.push(n) });
    expect(blob.size).toBe(15);
    expect(seen).toEqual([10, 15]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('tries again after an error of the network or the server', async () => {
    fetch.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(answer([], { ok: false, status: 503 })).mockResolvedValueOnce(answer([bytes(3)]));
    expect((await download('a.glb', quick)).size).toBe(3);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('gives up a request that never answers, and tries again', async () => {
    fetch.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValueOnce(answer([bytes(3)]));
    expect((await download('a.glb', quick)).size).toBe(3);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it('gives up a file that stops half way, and tries again', async () => {
    fetch.mockResolvedValueOnce(answer([bytes(3)], { hang: true })).mockResolvedValueOnce(answer([bytes(4)]));
    expect((await download('a.glb', quick)).size).toBe(4);
  });

  it('does not take a web page for a model', async () => {
    fetch.mockImplementation(async () => answer([bytes(3)], { type: 'text/html; charset=utf-8' }));
    await expect(download('a.glb', quick)).rejects.toThrow(/not a model/);
  });

  it('fails in the end instead of waiting forever', async () => {
    fetch.mockImplementation(() => new Promise(() => {}));
    await expect(download('a.glb', quick)).rejects.toThrow(/stopped arriving/);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

it('again passes on the last error', async () => {
  let n = 0;
  await expect(again(() => Promise.reject(new Error(`no ${++n}`)), { tries: 2, pause: 1 })).rejects.toThrow('no 2');
});
