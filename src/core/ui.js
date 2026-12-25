import { failed } from '../models/notice.js';
import {
  LEVEL_LABELS,
  formatLastMove,
  formatModeSubtitle,
  formatSideBadges,
  formatStartToast,
  formatStatus,
} from './status.js';

const WHITE_GLYPHS = { q: '♕', r: '♖', b: '♗', n: '♘' };
const BLACK_GLYPHS = { q: '♛', r: '♜', b: '♝', n: '♞' };

const GRAPHICS_LABELS = { auto: 'Auto', high: 'High', low: 'Low' };
const PHONE_MEDIA_QUERY = '(max-width: 899px), (max-height: 540px) and (orientation: landscape)';
const START_TOAST_MS = 2200;

function isFullscreenSupported(doc = document) {
  const root = doc?.documentElement;
  if (!doc || !root) return false;
  return Boolean(
    (doc.fullscreenEnabled || doc.webkitFullscreenEnabled) &&
      (typeof root.requestFullscreen === 'function' ||
        typeof root.webkitRequestFullscreen === 'function'),
  );
}

function isFullscreenActive(doc = document) {
  return Boolean(doc?.fullscreenElement || doc?.webkitFullscreenElement);
}

function applyBadgeElement(container, textEl, srEl, info) {
  if (!container || !textEl) return;
  textEl.textContent = info.text;
  container.classList.toggle('is-active', info.active);
  container.classList.toggle('is-ice', info.color === 'w');
  container.classList.toggle('is-volcano', info.color === 'b');
  if (info.active) {
    container.setAttribute('aria-current', 'true');
  } else {
    container.removeAttribute('aria-current');
  }
  if (srEl) {
    srEl.textContent = info.active ? ' (to move)' : '';
  }
}

export function createUI({
  onNewGame,
  onUndo,
  onFlipBoard,
  onSkipFight,
  onToggleFastMode,
  onToggleSound,
  onChangeSoundVolume,
  onToggleMusic,
  onChangeMusicVolume,
  onChangeGraphics,
  onResetView,
  onTogglePieceSymbols,
  onRetryAI,
  onRetryLoad,
  onPlayWithShapes,
  onMenuOpenChange,
}) {
  const appRoot = document.getElementById('app');
  const loadingScreen = document.getElementById('loading-screen');
  const lsProgressbar = document.getElementById('ls-progressbar');
  const lsFill = document.getElementById('ls-fill');
  const lsStatus = document.getElementById('ls-status');
  const lsTip = document.getElementById('ls-tip');
  const lsAnnounce = document.getElementById('ls-announce');
  const lsError = document.getElementById('ls-error');
  const lsErrorText = document.getElementById('ls-error-text');
  const lsRetry = document.getElementById('ls-retry');
  const lsShapes = document.getElementById('ls-shapes');
  const lsReload = document.getElementById('ls-reload');
  const loadNotice = document.getElementById('load-notice');
  const sideToast = document.getElementById('side-toast');

  const panelTitle = document.getElementById('panel-title');
  const modeSubtitle = document.getElementById('mode-subtitle');
  const statusCard = document.querySelector('.status-card');
  const turnDot = document.getElementById('turn-dot');
  const turnText = document.getElementById('turn-text');
  const statusText = document.getElementById('status-text');

  const desktopSideBadges = document.getElementById('desktop-side-badges');
  const desktopBadgeYou = document.getElementById('desktop-badge-you');
  const desktopBadgeYouText = document.getElementById('desktop-badge-you-text');
  const desktopBadgeYouSr = document.getElementById('desktop-badge-you-sr');
  const desktopBadgeComputer = document.getElementById('desktop-badge-computer');
  const desktopBadgeComputerText = document.getElementById('desktop-badge-computer-text');
  const desktopBadgeComputerSr = document.getElementById('desktop-badge-computer-sr');

  const mobileSideBadges = document.getElementById('mobile-side-badges');
  const mobileBadgeYou = document.getElementById('mobile-badge-you');
  const mobileBadgeYouText = document.getElementById('mobile-badge-you-text');
  const mobileBadgeYouSr = document.getElementById('mobile-badge-you-sr');
  const mobileBadgeComputer = document.getElementById('mobile-badge-computer');
  const mobileBadgeComputerText = document.getElementById('mobile-badge-computer-text');
  const mobileBadgeComputerSr = document.getElementById('mobile-badge-computer-sr');

  const mobileTurnDot = document.getElementById('mobile-turn-dot');
  const mobileTurnText = document.getElementById('mobile-turn-text');
  const mobileStatusBadge = document.getElementById('mobile-status-badge');
  const btnMobileRetry = document.getElementById('btn-mobile-retry');

  const btnLastMove = document.getElementById('btn-last-move');
  const lastMoveText = document.getElementById('last-move-text');
  const btnMobileUndo = document.getElementById('btn-mobile-undo');
  const btnMobileFlip = document.getElementById('btn-mobile-flip');
  const btnMobileSkip = document.getElementById('btn-mobile-skip');
  const btnMenu = document.getElementById('btn-menu');
  const btnMenuClose = document.getElementById('btn-menu-close');
  const menuSheet = document.getElementById('menu-sheet');
  const sheetBackdrop = document.getElementById('sheet-backdrop');

  const btnNewGame = document.getElementById('btn-new-game');
  const btnUndo = document.getElementById('btn-undo');
  const btnFlip = document.getElementById('btn-flip');
  const btnSkip = document.getElementById('btn-skip');
  const btnRetry = document.getElementById('btn-retry');
  const btnFast = document.getElementById('btn-fast');
  const btnSound = document.getElementById('btn-sound');
  const rangeSound = document.getElementById('range-sound');
  const outSound = document.getElementById('out-sound');
  const btnMusic = document.getElementById('btn-music');
  const rangeMusic = document.getElementById('range-music');
  const outMusic = document.getElementById('out-music');
  const btnGraphics = document.getElementById('btn-graphics');
  const btnResetView = document.getElementById('btn-reset-view');
  const btnSymbols = document.getElementById('btn-symbols');
  const btnFullscreen = document.getElementById('btn-fullscreen');
  const fullscreenLabel = document.getElementById('fullscreen-label');

  const moveCount = document.getElementById('move-count');
  const moveList = document.getElementById('move-list');

  const newGameModal = document.getElementById('new-game-modal');
  const newGameTitle = document.getElementById('new-game-title');
  const computerOptions = document.getElementById('computer-options');
  const btnNewGameStart = document.getElementById('btn-new-game-start');
  const btnNewGameCancel = document.getElementById('btn-new-game-cancel');
  const modeButtons = [...newGameModal.querySelectorAll('[data-mode]')];
  const levelButtons = [...newGameModal.querySelectorAll('[data-level]')];
  const sideButtons = [...newGameModal.querySelectorAll('[data-side]')];

  const promoModal = document.getElementById('promotion-modal');
  const promoCancel = document.getElementById('btn-promo-cancel');
  const promoButtons = [...promoModal.querySelectorAll('.promo-btn')];
  const promoGlyphs = [...promoModal.querySelectorAll('.promo-glyph')];

  const phoneMql = window.matchMedia?.(PHONE_MEDIA_QUERY) ?? null;
  const fullscreenSupported = isFullscreenSupported(document);

  let pendingPromoResolve = null;
  let pendingNewGameResolve = null;
  let newGameAllowDismiss = true;
  let draftMode = 'computer';
  let draftLevel = 'medium';
  let draftSide = 'w';

  let menuOpen = false;
  let menuTrigger = null;
  let menuTokenCounter = 0;
  let activeMenuToken = null;
  let toastTimer = null;
  let loadingHideTimer = null;
  let tipSwapTimer = null;
  let lastTipText = lsTip?.textContent ?? '';
  let lastAnnounceText = '';
  let lastLoadingPhase = 'loading';
  const reducedMotionMql = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;

  function prefersReducedMotion() {
    return Boolean(reducedMotionMql?.matches);
  }

  function isPhoneLayout() {
    if (phoneMql) return phoneMql.matches;
    return (
      window.innerWidth <= 899 ||
      (window.innerHeight <= 540 && window.innerWidth > window.innerHeight)
    );
  }

  function syncFullscreenButton() {
    if (!btnFullscreen) return;
    btnFullscreen.hidden = !fullscreenSupported;
    if (!fullscreenSupported) return;
    const active = isFullscreenActive(document);
    btnFullscreen.setAttribute('aria-pressed', String(active));
    if (fullscreenLabel) {
      fullscreenLabel.textContent = active ? 'Exit fullscreen' : 'Fullscreen';
    }
    btnFullscreen.setAttribute(
      'aria-label',
      active ? 'Exit fullscreen' : 'Enter fullscreen',
    );
  }

  async function handleFullscreenToggle() {
    if (!fullscreenSupported) return;
    try {
      if (isFullscreenActive(document)) {
        if (typeof document.exitFullscreen === 'function') {
          await document.exitFullscreen();
        } else if (typeof document.webkitExitFullscreen === 'function') {
          await document.webkitExitFullscreen();
        }
      } else {
        const root = document.documentElement;
        if (typeof root.requestFullscreen === 'function') {
          await root.requestFullscreen();
        } else if (typeof root.webkitRequestFullscreen === 'function') {
          await root.webkitRequestFullscreen();
        }
      }
    } catch (err) {
      console.warn('Fullscreen request failed:', err);
    } finally {
      syncFullscreenButton();
    }
  }

  function applyLayoutMode() {
    const phone = isPhoneLayout();
    if (phone) {
      if (panelTitle) panelTitle.textContent = 'Menu';
      if (!menuOpen) {
        menuSheet.hidden = true;
        sheetBackdrop.hidden = true;
        menuSheet.removeAttribute('role');
        menuSheet.removeAttribute('aria-modal');
        menuSheet.removeAttribute('aria-labelledby');
        menuSheet.setAttribute('aria-label', 'Game menu');
        btnMenu?.setAttribute('aria-expanded', 'false');
      }
    } else {
      if (menuOpen) {
        closeMenu({ restoreFocus: false });
      }
      if (panelTitle) panelTitle.textContent = 'Battle Chess 3D';
      menuSheet.hidden = false;
      sheetBackdrop.hidden = true;
      menuSheet.removeAttribute('role');
      menuSheet.removeAttribute('aria-modal');
      menuSheet.removeAttribute('aria-labelledby');
      menuSheet.setAttribute('aria-label', 'Game controls and moves');
      btnMenu?.setAttribute('aria-expanded', 'false');
    }
  }

  function openMenu({ trigger = btnMenu, focusMoves = false } = {}) {
    if (!isPhoneLayout() || menuOpen) return;
    menuOpen = true;
    menuTrigger = trigger ?? btnMenu;
    menuTokenCounter += 1;
    activeMenuToken = menuTokenCounter;

    try {
      window.history?.pushState({ ...(window.history.state ?? {}), battleChessSheet: activeMenuToken }, '');
    } catch {
      activeMenuToken = null;
    }

    menuSheet.hidden = false;
    sheetBackdrop.hidden = false;
    menuSheet.setAttribute('role', 'dialog');
    menuSheet.setAttribute('aria-modal', 'true');
    menuSheet.setAttribute('aria-labelledby', 'panel-title');
    menuSheet.removeAttribute('aria-label');
    btnMenu?.setAttribute('aria-expanded', 'true');
    onMenuOpenChange?.(true);

    if (focusMoves && moveList) {
      moveList.scrollTop = moveList.scrollHeight;
      moveList.focus({ preventScroll: false });
      moveList.scrollIntoView?.({ block: 'nearest' });
    } else {
      btnMenuClose?.focus();
    }
  }

  function closeMenu({ fromHistory = false, restoreFocus = true } = {}) {
    if (!menuOpen) return;
    const token = activeMenuToken;
    const trigger = menuTrigger;

    menuOpen = false;
    activeMenuToken = null;
    menuTrigger = null;

    menuSheet.hidden = true;
    sheetBackdrop.hidden = true;
    menuSheet.removeAttribute('role');
    menuSheet.removeAttribute('aria-modal');
    menuSheet.removeAttribute('aria-labelledby');
    menuSheet.setAttribute('aria-label', 'Game menu');
    btnMenu?.setAttribute('aria-expanded', 'false');
    onMenuOpenChange?.(false);

    if (!fromHistory && token !== null) {
      try {
        if (window.history?.state?.battleChessSheet === token) {
          window.history.back();
        }
      } catch {
        // Ignore history errors in restricted contexts
      }
    }

    if (restoreFocus && trigger && trigger.isConnected && isPhoneLayout()) {
      trigger.focus();
    }
  }

  // Stop closing taps on the backdrop from leaking through to the canvas.
  const stopBackdropPointer = (event) => {
    event.stopPropagation();
  };
  sheetBackdrop?.addEventListener('pointerdown', stopBackdropPointer);
  sheetBackdrop?.addEventListener('pointerup', stopBackdropPointer);
  sheetBackdrop?.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    closeMenu();
  });

  btnMenu?.addEventListener('click', () => {
    if (menuOpen) closeMenu();
    else openMenu({ trigger: btnMenu, focusMoves: false });
  });
  btnMenuClose?.addEventListener('click', () => closeMenu());
  btnLastMove?.addEventListener('click', () => openMenu({ trigger: btnLastMove, focusMoves: true }));

  lsRetry?.addEventListener('click', () => onRetryLoad?.());
  lsShapes?.addEventListener('click', () => onPlayWithShapes?.());

  btnNewGame.addEventListener('click', () => {
    if (menuOpen) closeMenu({ restoreFocus: false });
    onNewGame();
  });
  btnUndo.addEventListener('click', onUndo);
  btnMobileUndo?.addEventListener('click', onUndo);
  btnFlip.addEventListener('click', onFlipBoard);
  btnMobileFlip?.addEventListener('click', onFlipBoard);
  btnSkip.addEventListener('click', onSkipFight);
  btnMobileSkip?.addEventListener('click', onSkipFight);
  btnRetry.addEventListener('click', onRetryAI);
  btnMobileRetry?.addEventListener('click', onRetryAI);
  btnFast.addEventListener('click', onToggleFastMode);
  btnSound?.addEventListener('click', onToggleSound);
  rangeSound?.addEventListener('input', () => {
    const pct = Number(rangeSound.value);
    if (!Number.isFinite(pct)) return;
    const clamped = Math.min(100, Math.max(0, Math.round(pct)));
    if (outSound) outSound.textContent = `${clamped}%`;
    rangeSound.setAttribute('aria-valuetext', `${clamped}%`);
    onChangeSoundVolume?.(clamped / 100);
  });
  btnMusic?.addEventListener('click', onToggleMusic);
  rangeMusic?.addEventListener('input', () => {
    const pct = Number(rangeMusic.value);
    if (!Number.isFinite(pct)) return;
    const clamped = Math.min(100, Math.max(0, Math.round(pct)));
    if (outMusic) outMusic.textContent = `${clamped}%`;
    rangeMusic.setAttribute('aria-valuetext', `${clamped}%`);
    onChangeMusicVolume?.(clamped / 100);
  });
  btnGraphics?.addEventListener('click', onChangeGraphics);
  btnResetView?.addEventListener('click', () => {
    if (menuOpen) closeMenu({ restoreFocus: true });
    onResetView?.();
  });
  btnSymbols?.addEventListener('click', onTogglePieceSymbols);
  btnFullscreen?.addEventListener('click', handleFullscreenToggle);

  document.addEventListener('fullscreenchange', syncFullscreenButton);
  document.addEventListener('webkitfullscreenchange', syncFullscreenButton);

  window.addEventListener('popstate', () => {
    if (menuOpen && window.history?.state?.battleChessSheet !== activeMenuToken) {
      closeMenu({ fromHistory: true, restoreFocus: true });
    }
  });

  if (phoneMql) {
    if (typeof phoneMql.addEventListener === 'function') {
      phoneMql.addEventListener('change', applyLayoutMode);
    } else if (typeof phoneMql.addListener === 'function') {
      phoneMql.addListener(applyLayoutMode);
    }
  } else {
    window.addEventListener('resize', applyLayoutMode);
  }

  function syncNewGameDialog() {
    for (const btn of modeButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.mode === draftMode));
    }
    for (const btn of levelButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.level === draftLevel));
    }
    for (const btn of sideButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.side === draftSide));
    }
    computerOptions.hidden = draftMode !== 'computer';
  }

  function closeNewGame(choice) {
    if (!pendingNewGameResolve) return;
    const resolve = pendingNewGameResolve;
    pendingNewGameResolve = null;
    newGameAllowDismiss = true;
    newGameModal.hidden = true;
    newGameModal.classList.remove('is-start-screen');
    newGameTitle.textContent = 'New game';
    btnNewGameCancel.hidden = false;
    resolve(choice);
  }

  for (const btn of modeButtons) {
    btn.addEventListener('click', () => {
      draftMode = btn.dataset.mode;
      syncNewGameDialog();
    });
  }
  for (const btn of levelButtons) {
    btn.addEventListener('click', () => {
      draftLevel = btn.dataset.level;
      syncNewGameDialog();
    });
  }
  for (const btn of sideButtons) {
    btn.addEventListener('click', () => {
      draftSide = btn.dataset.side;
      syncNewGameDialog();
    });
  }
  btnNewGameStart.addEventListener('click', () => {
    closeNewGame({
      mode: draftMode,
      level: draftLevel,
      side: draftSide,
    });
  });
  btnNewGameCancel.addEventListener('click', () => {
    if (newGameAllowDismiss) {
      closeNewGame(null);
    }
  });
  newGameModal.addEventListener('click', (event) => {
    if (newGameAllowDismiss && event.target === newGameModal) {
      closeNewGame(null);
    }
  });

  function chooseNewGame({
    mode = 'computer',
    level = 'medium',
    side = 'w',
    isStartScreen = false,
  } = {}) {
    if (menuOpen) closeMenu({ restoreFocus: false });
    if (pendingNewGameResolve) {
      closeNewGame(null);
    }
    draftMode = mode === 'two-player' ? 'two-player' : 'computer';
    draftLevel = LEVEL_LABELS[level] ? level : 'medium';
    draftSide = side === 'b' || side === 'random' ? side : 'w';
    newGameAllowDismiss = !isStartScreen;
    newGameTitle.textContent = isStartScreen ? 'Battle Chess 3D' : 'New game';
    btnNewGameCancel.hidden = isStartScreen;
    newGameModal.classList.toggle('is-start-screen', isStartScreen);
    syncNewGameDialog();
    newGameModal.hidden = false;
    btnNewGameStart.focus();
    return new Promise((resolve) => {
      pendingNewGameResolve = resolve;
    });
  }

  function closePromotion(choice) {
    if (!pendingPromoResolve) return;
    const resolve = pendingPromoResolve;
    pendingPromoResolve = null;
    promoModal.hidden = true;
    resolve(choice);
  }

  for (const btn of promoButtons) {
    btn.addEventListener('click', () => {
      closePromotion(btn.dataset.piece);
    });
  }
  promoCancel.addEventListener('click', () => closePromotion(null));
  promoModal.addEventListener('click', (event) => {
    if (event.target === promoModal) {
      closePromotion(null);
    }
  });

  function trapFocus(container, event) {
    const focusable = [
      ...container.querySelectorAll('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    ].filter((el) => !el.closest('[hidden]') && el.offsetParent !== null);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !container.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !container.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (pendingNewGameResolve) {
        if (newGameAllowDismiss) {
          closeNewGame(null);
        } else {
          event.preventDefault();
        }
      } else if (pendingPromoResolve) {
        closePromotion(null);
      } else if (menuOpen) {
        event.preventDefault();
        closeMenu();
      }
    } else if (event.key === 'Tab') {
      if (pendingNewGameResolve) {
        trapFocus(newGameModal, event);
      } else if (pendingPromoResolve) {
        trapFocus(promoModal, event);
      } else if (menuOpen) {
        trapFocus(menuSheet, event);
      }
    }
  });

  function choosePromotion(color) {
    if (pendingPromoResolve) {
      closePromotion(null);
    }
    const glyphs = color === 'w' ? WHITE_GLYPHS : BLACK_GLYPHS;
    for (const el of promoGlyphs) {
      el.textContent = glyphs[el.dataset.glyph] ?? '';
    }
    promoModal.hidden = false;
    promoButtons[0]?.focus();
    return new Promise((resolve) => {
      pendingPromoResolve = resolve;
    });
  }

  function cancelPromotion() {
    closePromotion(null);
  }

  function hideStartToast() {
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    if (sideToast) {
      sideToast.hidden = true;
      sideToast.textContent = '';
      sideToast.classList.remove('is-ice', 'is-volcano');
    }
  }

  function showStartToast(playerColor) {
    if (!sideToast) return;
    hideStartToast();
    sideToast.textContent = formatStartToast(playerColor);
    sideToast.classList.toggle('is-ice', playerColor === 'w');
    sideToast.classList.toggle('is-volcano', playerColor === 'b');
    sideToast.hidden = false;
    toastTimer = window.setTimeout(() => {
      hideStartToast();
    }, START_TOAST_MS);
  }

  function clearLoadingTimers() {
    if (loadingHideTimer !== null) {
      window.clearTimeout(loadingHideTimer);
      loadingHideTimer = null;
    }
    if (tipSwapTimer !== null) {
      window.clearTimeout(tipSwapTimer);
      tipSwapTimer = null;
    }
  }

  function setAppInert(inert) {
    if (!appRoot) return;
    if (inert) {
      appRoot.setAttribute('inert', '');
      appRoot.inert = true;
    } else {
      appRoot.removeAttribute('inert');
      appRoot.inert = false;
    }
  }

  function updateTipText(nextTip) {
    if (!lsTip || !nextTip || nextTip === lastTipText) return;
    lastTipText = nextTip;
    if (tipSwapTimer !== null) {
      window.clearTimeout(tipSwapTimer);
      tipSwapTimer = null;
    }
    if (prefersReducedMotion()) {
      lsTip.classList.remove('is-swapping');
      lsTip.textContent = nextTip;
      return;
    }
    lsTip.classList.add('is-swapping');
    tipSwapTimer = window.setTimeout(() => {
      tipSwapTimer = null;
      lsTip.textContent = nextTip;
      lsTip.classList.remove('is-swapping');
    }, 180);
  }

  function hideLoadingOverlay({ quiet = false } = {}) {
    if (!loadingScreen) return;
    clearLoadingTimers();
    setAppInert(false);
    loadingScreen.setAttribute('aria-busy', 'false');
    loadingScreen.setAttribute('aria-hidden', 'true');

    if (prefersReducedMotion()) {
      loadingScreen.hidden = true;
      loadingScreen.classList.remove('is-leaving', 'is-quiet-done', 'is-error', 'is-indeterminate', 'is-instant');
      return;
    }

    loadingScreen.classList.remove('is-error', 'is-indeterminate');
    loadingScreen.classList.toggle('is-quiet-done', quiet);
    loadingScreen.classList.toggle('is-leaving', !quiet);

    const finishHide = () => {
      if (loadingHideTimer !== null) {
        window.clearTimeout(loadingHideTimer);
        loadingHideTimer = null;
      }
      loadingScreen.removeEventListener('transitionend', onTransitionEnd);
      loadingScreen.hidden = true;
      loadingScreen.classList.remove('is-leaving', 'is-quiet-done');
    };
    const onTransitionEnd = (event) => {
      if (event.target === loadingScreen && event.propertyName === 'opacity') {
        finishHide();
      }
    };
    loadingScreen.addEventListener('transitionend', onTransitionEnd);
    loadingHideTimer = window.setTimeout(finishHide, quiet ? 220 : 380);
  }

  function renderLoading(state) {
    if (!loadingScreen || !state) return;
    const prevPhase = lastLoadingPhase;
    lastLoadingPhase = state.phase;

    if (state.phase === 'dismissed') {
      hideLoadingOverlay({ quiet: state.quietFinish });
      return;
    }

    if (state.phase === 'ready') {
      if (lsFill) {
        lsFill.style.transform = 'scaleX(1)';
      }
      if (lsProgressbar) {
        lsProgressbar.setAttribute('aria-valuenow', '100');
        lsProgressbar.setAttribute('aria-valuetext', 'Ready');
      }
      if (lsStatus) lsStatus.textContent = 'Ready';
      if (lsAnnounce && state.announce !== lastAnnounceText) {
        lastAnnounceText = state.announce;
        lsAnnounce.textContent = state.announce;
      }
      hideLoadingOverlay({ quiet: state.quietFinish });
      return;
    }

    if (loadingHideTimer !== null) {
      window.clearTimeout(loadingHideTimer);
      loadingHideTimer = null;
    }

    loadingScreen.hidden = false;
    loadingScreen.removeAttribute('aria-hidden');
    loadingScreen.classList.remove('is-leaving', 'is-quiet-done');
    setAppInert(true);

    if (state.phase === 'error') {
      loadingScreen.classList.remove('is-indeterminate');
      loadingScreen.classList.add('is-error', 'is-instant');
      loadingScreen.setAttribute('aria-busy', 'false');
      if (lsError) lsError.hidden = false;
      if (lsErrorText) lsErrorText.textContent = state.error?.message ?? state.statusText;
      const isBootError = state.error?.kind === 'boot';
      if (lsRetry) lsRetry.hidden = isBootError;
      if (lsShapes) lsShapes.hidden = isBootError;
      if (lsReload) lsReload.classList.toggle('ls-btn-primary', isBootError);
      if (lsAnnounce && state.announce !== lastAnnounceText) {
        lastAnnounceText = state.announce;
        lsAnnounce.textContent = state.announce;
      }
      if (prevPhase !== 'error') {
        const focusTarget = isBootError ? lsReload : lsRetry;
        focusTarget?.focus();
      }
      return;
    }

    // loading or preparing
    loadingScreen.classList.remove('is-error');
    loadingScreen.setAttribute('aria-busy', 'true');
    if (prevPhase === 'error') {
      loadingScreen.classList.add('is-instant');
    } else if (!state.revealed) {
      loadingScreen.classList.remove('is-instant');
    }
    if (lsError) lsError.hidden = true;

    loadingScreen.classList.toggle('is-indeterminate', state.indeterminate);
    if (lsFill) {
      if (state.indeterminate) {
        lsFill.style.transform = '';
      } else {
        lsFill.style.transform = `scaleX(${Math.max(0, Math.min(1, state.progress))})`;
      }
    }
    if (lsProgressbar) {
      if (state.indeterminate) {
        lsProgressbar.removeAttribute('aria-valuenow');
        lsProgressbar.setAttribute('aria-valuetext', state.statusText);
      } else {
        lsProgressbar.setAttribute('aria-valuenow', String(state.percent));
        lsProgressbar.setAttribute('aria-valuetext', `${state.statusText}, ${state.percent}%`);
      }
    }
    if (lsStatus) {
      lsStatus.textContent = state.indeterminate
        ? state.statusText
        : `${state.statusText} · ${state.percent}%`;
    }
    updateTipText(state.tip);
    if (lsAnnounce && state.announce !== lastAnnounceText) {
      lastAnnounceText = state.announce;
      lsAnnounce.textContent = state.announce;
    }
  }

  /** Something could not be loaded; the game goes on, and a button loads the page again. */
  function showLoadError(text) {
    if (!loadNotice) return;
    failed(loadNotice, text);
  }

  function hideLoadError() {
    if (!loadNotice) return;
    loadNotice.hidden = true;
    loadNotice.replaceChildren();
  }

  function updateStatus(status, options = {}) {
    const info = formatStatus(status, options);
    const badges = formatSideBadges(status, options);
    const isWhite = status.turn === 'w';
    const isThinking = info.tone === 'thinking';

    if (modeSubtitle) {
      modeSubtitle.textContent = formatModeSubtitle(options);
    }

    if (badges) {
      if (desktopSideBadges) desktopSideBadges.hidden = false;
      if (mobileSideBadges) mobileSideBadges.hidden = false;
      applyBadgeElement(desktopBadgeYou, desktopBadgeYouText, desktopBadgeYouSr, badges.you);
      applyBadgeElement(
        desktopBadgeComputer,
        desktopBadgeComputerText,
        desktopBadgeComputerSr,
        badges.computer,
      );
      applyBadgeElement(mobileBadgeYou, mobileBadgeYouText, mobileBadgeYouSr, badges.you);
      applyBadgeElement(
        mobileBadgeComputer,
        mobileBadgeComputerText,
        mobileBadgeComputerSr,
        badges.computer,
      );
    } else {
      if (desktopSideBadges) desktopSideBadges.hidden = true;
      if (mobileSideBadges) mobileSideBadges.hidden = true;
    }

    turnDot.classList.toggle('is-white', isWhite);
    turnDot.classList.toggle('is-black', !isWhite);
    turnDot.classList.toggle('is-thinking', isThinking);
    mobileTurnDot.classList.toggle('is-white', isWhite);
    mobileTurnDot.classList.toggle('is-black', !isWhite);
    mobileTurnDot.classList.toggle('is-thinking', isThinking);

    turnText.textContent = info.turn;
    mobileTurnText.textContent = info.turn;
    statusText.textContent = info.message;

    statusCard.classList.toggle('is-check', info.tone === 'check');
    statusCard.classList.toggle('is-gameover', info.tone === 'gameover');
    statusCard.classList.toggle('is-thinking', isThinking);
    statusCard.classList.toggle('is-error', info.tone === 'error');

    mobileStatusBadge.textContent = info.badge;
    mobileStatusBadge.hidden = !info.badge;
    mobileStatusBadge.classList.toggle('is-check', info.tone === 'check');
    mobileStatusBadge.classList.toggle('is-gameover', info.tone === 'gameover');
    mobileStatusBadge.classList.toggle('is-thinking', isThinking);
    mobileStatusBadge.classList.toggle('is-error', info.tone === 'error');
  }

  function updateMoveList(moves) {
    moveCount.textContent = String(moves.length);
    moveList.innerHTML = '';

    const summary = formatLastMove(moves);
    if (lastMoveText) lastMoveText.textContent = summary;
    if (btnLastMove) {
      btnLastMove.setAttribute('aria-label', `${summary}. Open move list`);
    }

    if (moves.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'moves-empty';
      empty.textContent = 'No moves yet';
      moveList.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    for (let i = 0; i < moves.length; i += 2) {
      const row = document.createElement('div');
      row.className = 'move-row';

      const num = document.createElement('span');
      num.className = 'move-num';
      num.textContent = `${i / 2 + 1}.`;
      row.appendChild(num);

      const whiteCell = document.createElement('span');
      whiteCell.className = 'move-san';
      whiteCell.textContent = moves[i].san;
      if (i === moves.length - 1) whiteCell.classList.add('is-latest');
      row.appendChild(whiteCell);

      const blackCell = document.createElement('span');
      blackCell.className = 'move-san';
      if (moves[i + 1]) {
        blackCell.textContent = moves[i + 1].san;
        if (i + 1 === moves.length - 1) blackCell.classList.add('is-latest');
      }
      row.appendChild(blackCell);

      fragment.appendChild(row);
    }

    moveList.appendChild(fragment);
    moveList.scrollTop = moveList.scrollHeight;
  }

  function updateControls({
    animating,
    fightActive,
    canUndo,
    fastMode,
    soundMuted = false,
    soundVolume = 0.8,
    musicEnabled = true,
    musicVolume = 0.35,
    graphics = 'auto',
    pieceSymbols = false,
    loading,
    aiError = null,
  }) {
    const newGameDisabled = animating || loading;
    const undoDisabled = animating || loading || !canUndo;

    btnNewGame.disabled = newGameDisabled;
    btnUndo.disabled = undoDisabled;
    if (btnMobileUndo) btnMobileUndo.disabled = undoDisabled;
    btnFlip.disabled = fightActive;
    if (btnMobileFlip) btnMobileFlip.disabled = fightActive;
    btnSkip.disabled = !fightActive;
    if (btnMobileSkip) {
      btnMobileSkip.hidden = !fightActive;
      btnMobileSkip.disabled = !fightActive;
    }
    btnRetry.hidden = !aiError;
    btnRetry.disabled = animating || loading;
    if (btnMobileRetry) {
      btnMobileRetry.hidden = !aiError;
      btnMobileRetry.disabled = animating || loading;
    }
    const soundOn = !soundMuted;
    const soundPct = Math.round(Math.min(1, Math.max(0, soundVolume)) * 100);
    const musicOn = Boolean(musicEnabled);
    const musicPct = Math.round(Math.min(1, Math.max(0, musicVolume)) * 100);

    btnFast.setAttribute('aria-pressed', String(Boolean(fastMode)));
    btnSound?.setAttribute('aria-pressed', String(soundOn));
    if (rangeSound) {
      rangeSound.value = String(soundPct);
      rangeSound.setAttribute('aria-valuetext', `${soundPct}%`);
      rangeSound.classList.toggle('is-off', !soundOn);
    }
    if (outSound) {
      outSound.textContent = `${soundPct}%`;
      outSound.classList.toggle('is-off', !soundOn);
    }

    btnMusic?.setAttribute('aria-pressed', String(musicOn));
    if (rangeMusic) {
      rangeMusic.value = String(musicPct);
      rangeMusic.setAttribute('aria-valuetext', `${musicPct}%`);
      rangeMusic.classList.toggle('is-off', !musicOn);
    }
    if (outMusic) {
      outMusic.textContent = `${musicPct}%`;
      outMusic.classList.toggle('is-off', !musicOn);
    }

    btnSymbols?.setAttribute('aria-pressed', String(Boolean(pieceSymbols)));
    if (btnGraphics) btnGraphics.textContent = `Graphics: ${GRAPHICS_LABELS[graphics]}`;
  }

  applyLayoutMode();
  syncFullscreenButton();

  return {
    renderLoading,
    showLoadError,
    hideLoadError,
    showStartToast,
    hideStartToast,
    updateStatus,
    updateMoveList,
    updateControls,
    chooseNewGame,
    choosePromotion,
    cancelPromotion,
    isMenuOpen: () => menuOpen,
    isPhoneLayout,
  };
}
