export const SHOW_DELAY_MS = 300;
export const STALL_TIMEOUT_MS = 20000;
export const TIP_INTERVAL_MS = 4200;
export const MODEL_PROGRESS_WEIGHT = 0.85;
export const MAX_PROGRESS_BEFORE_READY = 0.99;

export const LOADING_TIPS = Object.freeze([
  'Fast mode shortens every fight.',
  'You can skip any fight while it plays.',
  'Ice always moves first as White.',
  'Drag to orbit the board and zoom in closer.',
  'Turn on Piece symbols in the menu for quick reading.',
  'Switch Graphics in the menu if frames feel slow.',
]);

export const LOADING_STAGE_TEXT = Object.freeze({
  loading: 'Loading the armies',
  preparing: 'Preparing the battlefield',
});

export const LOAD_ERROR_MESSAGES = Object.freeze({
  failed: 'The models could not be loaded. You can retry, reload, or play with simple shapes.',
  stall: 'Loading seems stuck. You can retry, reload, or play with simple shapes.',
  partial: 'Some models could not be loaded; simple shapes take their place.',
  shapes: 'Playing with simple shapes because the models could not be loaded.',
});

function clampUnit(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function progressPercent(phase, progress) {
  if (phase === 'ready') return 100;
  return Math.min(99, Math.max(0, Math.floor(progress * 100 + 1e-9)));
}

/**
 * Pure state machine for the main game loading screen.
 * Tracks monotonic progress (never backwards, never 100% before ready),
 * a quiet delay for fast cached visits, stall detection, errors, and rotating tips.
 */
export function createLoadingController({
  onChange = () => {},
  tips = LOADING_TIPS,
  showDelayMs = SHOW_DELAY_MS,
  stallTimeoutMs = STALL_TIMEOUT_MS,
  tipIntervalMs = TIP_INTERVAL_MS,
  modelWeight = MODEL_PROGRESS_WEIGHT,
  maxProgressBeforeReady = MAX_PROGRESS_BEFORE_READY,
  now = () => Date.now(),
  setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimer = (id) => globalThis.clearTimeout(id),
} = {}) {
  const safeTips = Array.isArray(tips) && tips.length > 0 ? tips : LOADING_TIPS;

  let phase = 'loading';
  let statusText = LOADING_STAGE_TEXT.loading;
  let progress = 0;
  let indeterminate = true;
  let revealed = false;
  let quietFinish = false;
  let tipIndex = 0;
  let error = null;
  let announce = LOADING_STAGE_TEXT.loading;
  let lastMilestone = 0;
  let startMs = now();
  let disposed = false;

  let showTimer = null;
  let stallTimer = null;
  let tipTimer = null;

  function clearAllTimers() {
    if (showTimer !== null) {
      clearTimer(showTimer);
      showTimer = null;
    }
    if (stallTimer !== null) {
      clearTimer(stallTimer);
      stallTimer = null;
    }
    if (tipTimer !== null) {
      clearTimer(tipTimer);
      tipTimer = null;
    }
  }

  function snapshot() {
    return {
      phase,
      statusText,
      progress,
      percent: progressPercent(phase, progress),
      indeterminate,
      revealed,
      quietFinish,
      tipIndex,
      tip: safeTips[tipIndex] ?? '',
      error: error ? { ...error } : null,
      announce,
    };
  }

  function emit() {
    if (disposed) return;
    onChange(snapshot());
  }

  function armStallTimer() {
    if (stallTimer !== null) {
      clearTimer(stallTimer);
      stallTimer = null;
    }
    if (stallTimeoutMs <= 0 || (phase !== 'loading' && phase !== 'preparing')) return;
    stallTimer = setTimer(() => {
      stallTimer = null;
      if (phase === 'loading' || phase === 'preparing') {
        fail(LOAD_ERROR_MESSAGES.stall, { kind: 'stall' });
      }
    }, stallTimeoutMs);
  }

  function scheduleNextTip() {
    if (tipTimer !== null) {
      clearTimer(tipTimer);
      tipTimer = null;
    }
    if (safeTips.length <= 1 || tipIntervalMs <= 0) return;
    if (phase !== 'loading' && phase !== 'preparing') return;
    tipTimer = setTimer(() => {
      tipTimer = null;
      if (phase !== 'loading' && phase !== 'preparing') return;
      if (revealed) {
        tipIndex = (tipIndex + 1) % safeTips.length;
        emit();
      }
      scheduleNextTip();
    }, tipIntervalMs);
  }

  function start({ immediateReveal = false } = {}) {
    if (disposed) return snapshot();
    clearAllTimers();
    phase = 'loading';
    statusText = LOADING_STAGE_TEXT.loading;
    progress = 0;
    indeterminate = true;
    revealed = Boolean(immediateReveal);
    quietFinish = false;
    tipIndex = 0;
    error = null;
    announce = LOADING_STAGE_TEXT.loading;
    lastMilestone = 0;
    startMs = now();

    if (!revealed) {
      if (showDelayMs <= 0) {
        revealed = true;
      } else {
        showTimer = setTimer(() => {
          showTimer = null;
          if (phase === 'loading' || phase === 'preparing') {
            revealed = true;
            emit();
          }
        }, showDelayMs);
      }
    }

    armStallTimer();
    scheduleNextTip();
    emit();
    return snapshot();
  }

  function setModelProgress(rawShare) {
    if (disposed || phase !== 'loading') return snapshot();
    const share = clampUnit(rawShare);
    if (share === null || share === 0) return snapshot();

    const mapped = Math.min(maxProgressBeforeReady, share * modelWeight);
    if (mapped <= progress) {
      return snapshot();
    }

    progress = mapped;
    indeterminate = false;
    armStallTimer();

    const pct = progressPercent(phase, progress);
    const milestone = pct >= 75 ? 75 : pct >= 50 ? 50 : pct >= 25 ? 25 : 0;
    if (milestone > lastMilestone) {
      lastMilestone = milestone;
      announce = `${LOADING_STAGE_TEXT.loading}, ${pct}%`;
    }

    emit();
    return snapshot();
  }

  function setStage(stage, stageProgress = null) {
    if (disposed || (phase !== 'loading' && phase !== 'preparing')) return snapshot();
    const nextPhase = stage === 'preparing' ? 'preparing' : 'loading';
    const nextText = LOADING_STAGE_TEXT[nextPhase];
    let changed = false;

    if (phase !== nextPhase) {
      phase = nextPhase;
      statusText = nextText;
      indeterminate = false;
      announce = nextText;
      changed = true;
    }

    const clamped = stageProgress === null ? null : clampUnit(stageProgress);
    const floorTarget = nextPhase === 'preparing' ? modelWeight : 0;
    const requested = clamped === null ? floorTarget : Math.max(floorTarget, clamped);
    const capped = Math.min(maxProgressBeforeReady, requested);

    if (capped > progress) {
      progress = capped;
      indeterminate = false;
      changed = true;
    }

    if (changed) {
      armStallTimer();
      emit();
    }
    return snapshot();
  }

  function fail(message = LOAD_ERROR_MESSAGES.failed, { kind = 'error' } = {}) {
    if (disposed || phase === 'ready' || phase === 'dismissed') return snapshot();
    clearAllTimers();
    phase = 'error';
    revealed = true;
    indeterminate = false;
    error = { kind, message };
    statusText = message;
    announce = message;
    emit();
    return snapshot();
  }

  function finish() {
    if (disposed || phase === 'dismissed') return snapshot();
    clearAllTimers();
    const elapsed = Math.max(0, now() - startMs);
    if (!revealed && elapsed < showDelayMs) {
      quietFinish = true;
    } else {
      revealed = true;
      quietFinish = false;
    }
    phase = 'ready';
    progress = 1;
    indeterminate = false;
    error = null;
    statusText = 'Ready';
    announce = 'Game ready';
    emit();
    return snapshot();
  }

  function dismiss() {
    if (disposed || phase === 'dismissed') return snapshot();
    clearAllTimers();
    phase = 'dismissed';
    emit();
    return snapshot();
  }

  function retry() {
    return start({ immediateReveal: true });
  }

  function dispose() {
    disposed = true;
    clearAllTimers();
  }

  return {
    start,
    setModelProgress,
    setStage,
    fail,
    finish,
    dismiss,
    retry,
    dispose,
    getState: snapshot,
  };
}
