import { LEVELS } from './engine.js';

const WATCHDOG_GRACE_MS = 4000;

function defaultCreateWorker() {
  return new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
}

export function createAIClient({ createWorker = defaultCreateWorker } = {}) {
  let worker = null;
  let nextId = 0;
  let active = null;

  function clearWatchdog() {
    if (active?.watchdogId != null) {
      clearTimeout(active.watchdogId);
      active.watchdogId = null;
    }
  }

  function terminateWorker() {
    if (!worker) return;
    try {
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      worker.terminate();
    } catch {
      // Ignore cleanup errors on already-failed workers.
    }
    worker = null;
  }

  function handleWorkerFailure(message) {
    const pending = active;
    active = null;
    if (pending?.watchdogId != null) {
      clearTimeout(pending.watchdogId);
    }
    terminateWorker();
    if (pending) {
      pending.reject(new Error(message || 'Computer player failed.'));
    }
  }

  function ensureWorker() {
    if (worker) return worker;
    const instance = createWorker();
    instance.onmessage = (event) => {
      if (worker !== instance) return;
      const data = event.data;
      if (!data || !active || data.id !== active.id) {
        // Ignore stale replies from cancelled or superseded requests.
        return;
      }

      const pending = active;
      active = null;
      clearTimeout(pending.watchdogId);

      if (data.type === 'result') {
        pending.resolve({
          cancelled: false,
          move: data.move ?? null,
          score: data.score ?? 0,
          depth: data.depth ?? 0,
          nodes: data.nodes ?? 0,
          elapsedMs: data.elapsedMs ?? 0,
          timedOut: Boolean(data.timedOut),
        });
      } else if (data.type === 'error') {
        terminateWorker();
        pending.reject(new Error(data.message || 'Computer player failed.'));
      } else {
        terminateWorker();
        pending.reject(new Error('Invalid response from computer player.'));
      }
    };

    instance.onerror = (event) => {
      if (worker !== instance) return;
      event?.preventDefault?.();
      handleWorkerFailure(event?.message || 'Computer player crashed.');
    };

    instance.onmessageerror = () => {
      if (worker !== instance) return;
      handleWorkerFailure('Failed to read computer player response.');
    };

    worker = instance;
    return worker;
  }

  function cancel() {
    const pending = active;
    active = null;
    if (pending) {
      if (pending.watchdogId != null) {
        clearTimeout(pending.watchdogId);
      }
      // Terminate immediately so a cancelled hard search stops using CPU.
      terminateWorker();
      pending.resolve({ cancelled: true, move: null });
    }
  }

  function requestMove({ initialFen = null, moves = [], level = 'medium', timeLimitMs } = {}) {
    cancel();

    const id = ++nextId;
    const effectiveLimit =
      typeof timeLimitMs === 'number'
        ? timeLimitMs
        : (LEVELS[level]?.timeLimitMs ?? LEVELS.medium.timeLimitMs);

    return new Promise((resolve, reject) => {
      let instance;
      try {
        instance = ensureWorker();
      } catch (err) {
        reject(new Error(err?.message || 'Unable to start computer player.'));
        return;
      }

      const watchdogId = setTimeout(() => {
        if (!active || active.id !== id) return;
        handleWorkerFailure('Computer player took too long to respond.');
      }, effectiveLimit + WATCHDOG_GRACE_MS);

      active = { id, resolve, reject, watchdogId };

      try {
        instance.postMessage({
          type: 'search',
          id,
          initialFen,
          moves,
          level,
          ...(typeof timeLimitMs === 'number' ? { timeLimitMs } : {}),
        });
      } catch (err) {
        handleWorkerFailure(err?.message || 'Unable to message computer player.');
      }
    });
  }

  function dispose() {
    cancel();
    terminateWorker();
  }

  return {
    requestMove,
    cancel,
    dispose,
  };
}
