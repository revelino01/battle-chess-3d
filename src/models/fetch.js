// Downloads that do not hang: a request that goes quiet is given up and tried again.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const PATIENCE = { tries: 4, stall: 12000, decode: 25000, pause: 700 };

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Rejects when `work` takes longer than `ms`. */
function within(work, ms, what) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} took too long`)), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** One attempt. The clock starts again with every piece of data that arrives. */
async function attempt(url, { stall, onBytes }) {
  const control = new AbortController();
  let timer;
  let quiet;
  const silent = new Promise((_, reject) => { quiet = reject; });
  const wind = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      quiet(new Error(`${url} stopped arriving`));
      control.abort();
    }, stall);
  };
  silent.catch(() => {});
  wind();
  try {
    const answer = await Promise.race([fetch(url, { signal: control.signal }), silent]);
    if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
    // A site that serves its start page for everything has no model to give.
    if (/text\/html/.test(answer.headers?.get?.('content-type') ?? '')) throw new Error(`${url} is not a model`);
    if (!answer.body?.getReader) return new Blob([await Promise.race([answer.arrayBuffer(), silent])]);
    const reader = answer.body.getReader();
    const parts = [];
    let bytes = 0;
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), silent]);
      if (done) break;
      wind();
      parts.push(value);
      bytes += value.byteLength;
      onBytes?.(bytes);
    }
    return new Blob(parts);
  } finally {
    clearTimeout(timer);
  }
}

/** Runs `job` until it works, with a longer pause after every failure. */
export async function again(job, { tries = PATIENCE.tries, pause = PATIENCE.pause } = {}) {
  for (let round = 1; ; round++) {
    try {
      return await job(round);
    } catch (error) {
      if (round >= tries) throw error;
      await wait(pause * round);
    }
  }
}

/** The bytes of a file, as a Blob. onBytes: (bytes so far) => void. */
export function download(url, { stall = PATIENCE.stall, onBytes, ...rest } = {}) {
  return again(() => attempt(url, { stall, onBytes }), rest);
}

/** Bytes to a scene with textures. */
export async function open(blob, { decode = PATIENCE.decode } = {}) {
  const buffer = await blob.arrayBuffer();
  return (await within(new GLTFLoader().parseAsync(buffer, ''), decode, 'Opening a model')).scene;
}

/** Download and open a model; a file that arrives broken is fetched once more. */
export function loadModel(url, options = {}) {
  return again(async () => open(await download(url, options), options), { ...options, tries: 2 });
}
