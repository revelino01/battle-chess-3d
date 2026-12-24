import { findBestMove } from './engine.js';

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'search') return;

  const { id, initialFen = null, moves = [], level = 'medium', timeLimitMs } = data;

  try {
    const result = findBestMove(
      { initialFen, moves },
      {
        level,
        ...(typeof timeLimitMs === 'number' ? { timeLimitMs } : {}),
      },
    );
    self.postMessage({
      type: 'result',
      id,
      move: result.move,
      score: result.score,
      depth: result.depth,
      nodes: result.nodes,
      elapsedMs: result.elapsedMs,
      timedOut: result.timedOut,
    });
  } catch (err) {
    self.postMessage({
      type: 'error',
      id,
      message: err instanceof Error ? err.message : 'Engine search failed.',
    });
  }
});
